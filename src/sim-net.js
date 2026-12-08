/* ===================== Academy simulator: networking =====================
   Every request really travels through the world: DNS (hosts file → resolver cache → authoritative zone)
   → route (public vs private networks) → firewall / security group → listener → proxy / load balancer → app.
   Errors come out the way curl, ssh and friends really print them. */
const Net = Sim.net = { finders: [], resolvers: [], sg: [] };
Net.isPrivate = ip => /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|127\.)/.test(ip);
Net.inCidr = (ip, cidr) => {
  if (cidr === "any" || cidr === "0.0.0.0/0") return true;
  const [base, bits] = cidr.split("/"); const n = s => s.split(".").reduce((a, b) => (a << 8) + Number(b), 0) >>> 0;
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip) || !/^\d+\.\d+\.\d+\.\d+$/.test(base)) return false;
  const b = Number(bits ?? 32), mask = b === 0 ? 0 : (~0 << (32 - b)) >>> 0;
  return ((n(ip) & mask) >>> 0) === ((n(base) & mask) >>> 0);
};
// Find what owns an IP: a host, a container, a load balancer... Modules push finders: (w, ip) => node | null
Net.finders.push((w, ip) => { for (const h of Object.values(w.hosts)) if (h.ip === ip || h.priv === ip) return { kind: "host", host: h, id: h.name }; return null; });
Net.find = (w, ip) => { for (const f of Net.finders) { const r = f(w, ip); if (r) return r; } return null; };
Net.srcIp = (h, destIp) => (destIp && Net.isPrivate(destIp) ? h.priv : h.ip || h.priv) || "127.0.0.1";

/* ---------- DNS ---------- */
Net.zoneFor = (w, name) => { name = name.replace(/\.$/, "").toLowerCase(); let best = null; for (const z of Object.keys(w.dns.zones)) if ((name === z || name.endsWith("." + z)) && (!best || z.length > best.length)) best = z; return best; };
Net.rel = (name, zone) => { name = name.replace(/\.$/, "").toLowerCase(); return name === zone ? "@" : name.slice(0, -(zone.length + 1)); };
// Authoritative answer straight from the zone (what the DNS provider's servers say)
Net.authoritative = (w, name, type = "A", depth = 0) => {
  const zone = Net.zoneFor(w, name); if (!zone) return { status: "NXDOMAIN", answers: [] };
  const z = w.dns.zones[zone], rel = Net.rel(name, zone);
  const recs = z.records.filter(r => r.name === rel || (rel !== "@" && r.name === "*" && !z.records.some(q => q.name === rel)) || (r.name.startsWith("*.") && rel.endsWith(r.name.slice(1))));
  const cname = recs.find(r => r.type === "CNAME");
  if (cname && type !== "CNAME") {
    const target = cname.value.replace(/\.$/, "");
    const rest = depth < 5 ? Net.authoritative(w, target, type, depth + 1) : { answers: [] };
    return { status: "NOERROR", answers: [{ name: name.replace(/\.$/, ""), type: "CNAME", ttl: cname.ttl, value: target + "." }, ...rest.answers] };
  }
  const hits = recs.filter(r => r.type === type);
  if (!hits.length) return { status: recs.length || z.records.some(r => r.name.endsWith("." + rel)) ? "NOERROR" : "NXDOMAIN", answers: [] };
  return { status: "NOERROR", answers: hits.map(r => ({ name: name.replace(/\.$/, ""), type, ttl: r.ttl, value: r.value })) };
};
// A host's resolver: caches answers for their TTL (that's why DNS changes "take time")
Net.lookup = (w, h, name, type = "A") => {
  const key = name.toLowerCase().replace(/\.$/, "") + "/" + type, cache = (h.dnsCache = h.dnsCache || {});
  const c = cache[key];
  if (c && c.exp > w.tick) return { ...c.r, answers: c.r.answers.map(a => ({ ...a, ttl: Math.max(1, Math.round((c.exp - w.tick) * 2)) })), cached: true };
  const r = Net.authoritative(w, name, type);
  const ttl = r.answers.length ? Math.min(...r.answers.map(a => a.ttl)) : 10; // negative answers are cached briefly
  cache[key] = { r, exp: w.tick + Math.max(1, Math.round(ttl / 2)) };
  return r;
};
Net.resolve = (w, h, name) => {
  name = String(name).toLowerCase();
  if (/^\d+\.\d+\.\d+\.\d+$/.test(name)) return { ip: name };
  if (name === "localhost" || name === h.name) return { ip: "127.0.0.1" };
  const hosts = FS.read(h, "/etc/hosts") || "";
  for (const l of hosts.split("\n")) { const p = l.replace(/#.*/, "").trim().split(/\s+/); if (p.length > 1 && p.slice(1).includes(name)) return { ip: p[0], via: "hosts" }; }
  for (const r of Net.resolvers) { const ip = r(w, h, name); if (ip) return { ip, via: "internal" }; }
  const r = Net.lookup(w, h, name, "A");
  const a = r.answers.filter(x => x.type === "A");
  if (!a.length) return { err: "nxdomain" };
  return { ip: a[0].value, via: "dns", cached: r.cached };
};

/* ---------- connecting ---------- */
Net.listeners = (w, h) => { const out = []; for (const p of h.procs || []) for (const l of p.listen || []) out.push({ ...l, proc: p, kind: p.kind }); return out; };
// Can a TCP connection from host `from` reach ip:port? Returns { host?, node, listener } or { err: "timeout"|"refused"|"unreach" }
Net.connect = (w, from, ip, port) => {
  let node;
  const loop = ip.startsWith("127.") || ip === from.ip || ip === from.priv;
  if (loop) node = { kind: from.kind === "ctr" ? "ctr" : "host", host: from, id: from.name };
  else node = Net.find(w, ip);
  if (!node) return { err: "timeout" };
  if (node.kind === "lb" || node.kind === "edge") return { node, listener: { kind: node.kind, port }, lb: node };
  const dest = node.host;
  if (!loop && !Net.routable(w, from, ip, node)) return { err: "timeout" };
  if (dest.up === false || dest.stopped) return { err: "timeout" };
  if (!loop) {
    const src = Net.srcIp(from.kind === "ctr" ? w.hosts[from.dockerHost] || from : from, ip);
    if (dest.ufw && !Sim.fw.allows(dest, port, src)) return { err: "timeout", fw: true };
    for (const g of Net.sg) { const r = g(w, dest, port, src, from); if (r === false) return { err: "timeout", sg: true }; }
  }
  const ls = Net.listeners(w, dest).filter(l => l.port === port && (loop || l.addr !== "127.0.0.1"));
  if (!ls.length) return { err: "refused", host: dest, node };
  // published container ports behave like DNAT: the connection lands on the container's own listener
  if (ls[0].kind === "docker-proxy" && dest.docker) {
    const fwd = ls[0].proc.fwd, ctr = Object.values(dest.docker.ctrs).find(c => c.state === "running" && Object.values(c.ips || {}).includes(fwd.ip));
    const cl = ctr && Net.listeners(w, ctr).find(l => l.port === fwd.port);
    if (!cl) return { err: "reset", host: dest, node };
    return { host: ctr, node: { kind: "ctr", host: ctr, id: Sim.mapId(w, ctr) }, listener: cl, via: dest };
  }
  return { host: dest, node, listener: ls[0] };
};
// Public IPs are reachable from anywhere; private ones only inside the same network (VPC / docker network)
Net.routable = (w, from, ip, node) => {
  if (!Net.isPrivate(ip)) return true;
  const a = from.kind === "ctr" ? from : from, b = node.host;
  if (node.kind === "ctr") { if (from.kind === "ctr") return (from.nets || []).some(n => (b.nets || []).includes(n)) || from.dockerHost === b.dockerHost && false; return b.dockerHost === from.name; }
  const fh = from.kind === "ctr" ? w.hosts[from.dockerHost] : from;
  return !!fh && !!b.vnet && fh.vnet === b.vnet;
};

/* ---------- HTTP requests ---------- */
Net.parseUrl = u => {
  let s = String(u); if (!/^\w+:\/\//.test(s)) s = "http://" + s;
  const m = s.match(/^(\w+):\/\/([^/:?#]+)(?::(\d+))?([^?#]*)(\?[^#]*)?/); if (!m) return null;
  return { scheme: m[1].toLowerCase(), host: m[2], port: Number(m[3] || (m[1].toLowerCase() === "https" ? 443 : 80)), path: (m[4] || "/") + (m[5] || "") };
};
const STATUS = { 200: "OK", 201: "Created", 204: "No Content", 301: "Moved Permanently", 302: "Found", 308: "Permanent Redirect", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 500: "Internal Server Error", 502: "Bad Gateway", 503: "Service Unavailable", 504: "Gateway Timeout" };
Net.STATUS = STATUS;
const resp = (status, body, type = "text/plain; charset=utf-8", extra = {}) => ({ status, headers: { "Content-Type": type, ...extra }, body: String(body) });
Net.resp = resp;
// The main entry point. from: { host } (or a host object). Returns { ok, status, headers, body, code, err, hops, verbose }
Net.request = (w, from, url, o = {}) => {
  const fh = from.name ? from : (from.ctr ? Sim.ctrHost(w, from.host, from.ctr) : from.k8s ? Sim.podHost(w, from.k8s) : w.hosts[from.host]);
  const u = Net.parseUrl(url); const V = []; const hops = [Sim.mapId(w, fh)];
  if (!u) return { code: 3, err: `curl: (3) URL rejected: Malformed input to a URL function`, hops, verbose: V };
  const fail = (code, err, extra = {}) => { const r = { code, err, hops, verbose: V, ...extra }; if (!o.inner) Sim.fx(w, { type: "packet", path: hops, ok: false, label: "✗" }); return r; };
  let ip;
  const forced = (o.resolve || []).find(r => r.startsWith(u.host + ":" + u.port + ":"));
  if (forced) ip = forced.split(":")[2];
  else { const r = Net.resolve(w, fh, u.host); if (r.err) { V.push(`* Could not resolve host: ${u.host}`); return fail(6, `curl: (6) Could not resolve host: ${u.host}`); } ip = r.ip; if (r.via === "dns") hops.push("dns"); }
  V.push(`* Host ${u.host}:${u.port} was resolved.`, `* IPv4: ${ip}`, `*   Trying ${ip}:${u.port}...`);
  const c = Net.connect(w, fh, ip, u.port);
  if (c.err === "timeout") { if (!o.inner) Sim.tick(w, o.maxTime ? Math.round(o.maxTime / 2) : 5); const ms = o.maxTime ? o.maxTime * 1000 + 2 : 10002; V.push(`* Connection timed out after ${ms} milliseconds`); if (c.node && c.node.host) hops.push(Sim.mapId(w, c.node.host)); return fail(28, `curl: (28) Failed to connect to ${u.host} port ${u.port} after ${ms} ms: Timeout was reached`, { timeout: true }); }
  if (c.err === "refused") { hops.push(Sim.mapId(w, c.host)); V.push(`* connect to ${ip} port ${u.port} from ${Net.srcIp(fh, ip)} port ${Sim.int(w, 40000, 60000)} failed: Connection refused`); return fail(7, `curl: (7) Failed to connect to ${u.host} port ${u.port} after 0 ms: Couldn't connect to server`, { refused: true }); }
  if (c.err === "reset") { hops.push(Sim.mapId(w, c.host)); return fail(56, "curl: (56) Recv failure: Connection reset by peer"); }
  const dest = c.host;
  if (c.via) hops.push(Sim.mapId(w, c.via));
  if (dest) hops.push(Sim.mapId(w, dest)); else if (c.lb) hops.push(c.lb.id);
  V.push(`* Connected to ${u.host} (${ip}) port ${u.port}`);
  const req = { method: o.method || (o.head ? "HEAD" : "GET"), host: (o.headers && o.headers.host) || u.host, port: u.port, path: u.path, scheme: u.scheme, ip, headers: o.headers || {}, src: Net.srcIp(fh, ip), from: fh, hops, V, body: o.data, inner: o.inner };
  // TLS
  if (u.scheme === "https") {
    const tls = Net.tlsFor(w, c, req);
    if (!tls || tls.plain) { V.push("* TLSv1.3 (OUT), TLS handshake, Client hello (1):"); return fail(35, `curl: (35) OpenSSL/3.0.13: error:0A00010B:SSL routines::wrong version number`); }
    if (tls.alert) { V.push("* TLSv1.3 (OUT), TLS handshake, Client hello (1):", "* TLSv1.3 (IN), TLS alert, internal error (592):"); return fail(35, `curl: (35) OpenSSL/3.0.13: error:0A000438:SSL routines::tlsv1 alert internal error`); }
    const cert = tls.cert, now = Sim.now(w);
    V.push("* ALPN: curl offers h2,http/1.1", "* TLSv1.3 (OUT), TLS handshake, Client hello (1):", "* TLSv1.3 (IN), TLS handshake, Server hello (2):", "* TLSv1.3 (IN), TLS handshake, Certificate (11):", "* SSL connection using TLSv1.3 / TLS_AES_256_GCM_SHA384 / X25519 / id-ecPublicKey", "* Server certificate:",
      `*  subject: CN=${cert.cn}`, `*  start date: ${Sim.certDate(cert.nb)}`, `*  expire date: ${Sim.certDate(cert.na)}`, `*  subjectAltName: ${cert.sans.includes(req.host) || cert.sans.some(s => s.startsWith("*.") && req.host.endsWith(s.slice(1))) ? `host "${req.host}" matched cert's "${req.host}"` : "no match"}`, `*  issuer: ${cert.issuer}`);
    if (!o.insecure) {
      if (now > cert.na) { V.push("* SSL certificate problem: certificate has expired"); req.tlsErr = true; return fail(60, `curl: (60) SSL certificate problem: certificate has expired\nMore details here: https://curl.se/docs/sslcerts.html\n\ncurl failed to verify the legitimacy of the server and therefore could not\nestablish a secure connection to it.`); }
      if (!cert.sans.some(s => s === req.host || (s.startsWith("*.") && req.host.endsWith(s.slice(1))))) return fail(60, `curl: (60) SSL: no alternative certificate subject name matches target host name '${req.host}'\nMore details here: https://curl.se/docs/sslcerts.html`);
      if (!cert.trusted) return fail(60, `curl: (60) SSL certificate problem: unable to get local issuer certificate\nMore details here: https://curl.se/docs/sslcerts.html`);
      V.push("*  SSL certificate verify ok.");
    }
    req.tls = cert;
  }
  V.push(`> ${req.method} ${u.path} HTTP/1.1`, `> Host: ${req.host}${u.port !== 80 && u.port !== 443 ? ":" + u.port : ""}`, "> User-Agent: curl/8.5.0", "> Accept: */*", ">");
  let r;
  try { r = Net.serve(w, c, req); } catch (e) { if (e.simNet) r = e.r; else throw e; }
  if (r.err) return fail(r.code || 56, r.err);
  V.push(`< HTTP/1.1 ${r.status} ${STATUS[r.status] || ""}`, ...Object.entries(r.headers || {}).map(([k, v]) => `< ${k}: ${v}`), "<");
  if (!o.inner) Sim.fx(w, { type: "packet", path: hops, ok: r.status < 500, label: String(r.status) });
  Sim.obs && Sim.obs.http && !o.inner && Sim.obs.http(w, req, r);
  if (!o.inner && o.maxTime && r.ms && r.ms > o.maxTime * 1000) { Sim.tick(w, Math.max(1, Math.round(o.maxTime / 2))); return { code: 28, err: `curl: (28) Operation timed out after ${Math.round(o.maxTime * 1000) + 1} milliseconds with 0 bytes received`, hops, verbose: V }; }
  if (!o.inner && r.ms && r.ms > 2000) Sim.tick(w, Math.round(r.ms / 2000));
  return { ok: true, code: 0, status: r.status, headers: r.headers, body: r.body, hops, verbose: V, ip, tls: req.tls, ms: r.ms };
};
// What answers on this listener?
Net.handlers = {
  sshd: () => ({ err: "curl: (1) Received HTTP/0.9 when not allowed", code: 1 }),
  pg: () => ({ err: "curl: (52) Empty reply from server", code: 52 })
};
Net.serve = (w, c, req) => {
  if (c.lb) return Net.handlers[c.lb.kind](w, c.lb, req);
  const l = c.listener, fn = Net.handlers[l.kind];
  if (!fn) return { err: "curl: (56) Recv failure: Connection reset by peer", code: 56 };
  return fn(w, c.host, l.proc, req, l);
};
// Forward a request from host h to a URL (proxies use this); returns the response or a gateway error
Net.forward = (w, h, target, req, o = {}) => {
  const r = Net.request(w, h, target, { inner: true, method: req.method, headers: { ...req.headers, host: o.host || Net.parseUrl(target).host }, insecure: true });
  r.hops.slice(1).forEach(x => { if (req.hops[req.hops.length - 1] !== x) req.hops.push(x); });
  return r;
};
Sim.certDate = ms => { const d = new Date(ms); return `${MON[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2)} ${Sim.fmtTime(ms)} ${d.getUTCFullYear()} GMT`; };
// Which certificate does the listener present for this SNI name?
Net.tlsProviders = {};
Net.tlsFor = (w, c, req) => {
  if (c.lb) return Net.tlsProviders[c.lb.kind] ? Net.tlsProviders[c.lb.kind](w, c.lb, req) : { plain: true };
  const p = Net.tlsProviders[c.listener.kind]; return p ? p(w, c.host, c.listener, req) : { plain: true };
};
Sim.mkCert = (w, cn, o = {}) => ({ cn, sans: o.sans || [cn], issuer: o.issuer || "C=US; O=Sim Encrypt; CN=R11", nb: o.nb ?? Sim.now(w), na: o.na ?? Sim.now(w) + 90 * 86400000, trusted: o.trusted !== false, serial: Sim.hex(w, 16) });
Sim.certPem = cert => `-----BEGIN CERTIFICATE-----\n${btoa(JSON.stringify(cert)).replace(/(.{64})/g, "$1\n")}\n-----END CERTIFICATE-----\n`;
Sim.pemCert = text => { const m = String(text || "").match(/-----BEGIN CERTIFICATE-----\s*([\s\S]+?)\s*-----END CERTIFICATE-----/); if (!m) return null; try { return JSON.parse(atob(m[1].replace(/\s/g, ""))); } catch (e) { return null; } };

/* ---------- apps (the code that answers HTTP) ---------- */
Sim.apps = {
  // Decide whether an app process can start with this environment (shared by systemd, Docker, Kubernetes, PaaS)
  check(app, env) {
    if (env.DATABASE_URL !== undefined && !/^postgres(ql)?:\/\/[^\s]+$/.test(env.DATABASE_URL)) return { crash: [`node:internal/url:816`, `    href = bindingUrl.parse(input, base, true);`, `TypeError: Invalid URL`, `    at new URL (node:internal/url:816:25)`, `    at Object.<anonymous> (/app/server.js:4:15) {`, `  code: 'ERR_INVALID_URL',`, `  input: '${env.DATABASE_URL}'`, `}`, ``, `Node.js v22.11.0`] };
    if (env.PORT !== undefined && !/^\d+$/.test(env.PORT)) return { crash: [`RangeError [ERR_SOCKET_BAD_PORT]: options.port should be >= 0 and < 65536. Received type string ('${env.PORT}').`, `    at Server.listen (node:net:2044:5)`, ``, `Node.js v22.11.0`] };
    if (app && app.bug === "crash") return { crash: [`/app/server.js:12`, `  const total = cart.items.reduce((s, i) => s + i.price, 0);`, `                         ^`, `TypeError: Cannot read properties of undefined (reading 'items')`, `    at Object.<anonymous> (/app/server.js:12:26)`, ``, `Node.js v22.11.0`] };
    return { ok: true };
  },
  logLine(level, msg, extra = {}) { return JSON.stringify({ level, msg, ...extra }); },
  // build the app process description from env + the app's code properties
  proc(w, appInfo, env, instance) {
    const port = Number(env.PORT || appInfo.port || 3000), addr = env.HOST === "127.0.0.1" || env.HOST === "localhost" ? "127.0.0.1" : "0.0.0.0";
    return { kind: "app", app: { name: appInfo.name || "catshop", version: env.APP_VERSION || appInfo.version || "dev", env: { ...env }, instance: instance || appInfo.instance || null, bug: appInfo.bug || null, slow: appInfo.slow || 0, metrics: !!appInfo.metrics }, listen: [{ port, addr }], cpu: 0.3, mem: 2.5, cmd: appInfo.cmd || "node server.js", reqs: 0, errs: 0 };
  }
};
Net.handlers.app = (w, h, p, req) => {
  const a = p.app, path = req.path.split("?")[0];
  p.reqs = (p.reqs || 0) + 1;
  const json = (s, o) => resp(s, JSON.stringify(o), "application/json");
  let r;
  if (a.bug === "500" && path !== "/health") r = json(500, { error: "Internal Server Error", detail: "TypeError: Cannot read properties of undefined (reading 'price')" });
  else if (path === "/health" || path === "/healthz") r = a.bug === "health" ? json(503, { status: "fail" }) : json(200, { status: "ok", app: a.name, version: a.version, ...(a.instance ? { instance: a.instance } : {}) });
  else if (path === "/") r = resp(200, `<h1>🐱 CatShop</h1><p>version ${a.version}${a.instance ? " · served by " + a.instance : ""}</p>`, "text/html; charset=utf-8");
  else if (path === "/api/toys") r = json(200, [{ id: 1, name: "Laser Pointer 3000" }, { id: 2, name: "Feather Wand" }, { id: 3, name: "Cardboard Castle" }]);
  else if (path === "/api/orders") {
    const url = a.env.DATABASE_URL;
    if (!url) r = json(500, { error: "DATABASE_URL is not set" });
    else { const db = Sim.db && Sim.db.connect(w, h, url); r = db && db.ok ? (db.db.tables.orders ? json(200, { orders: db.db.tables.orders.rows.map(rw => ({ id: rw[0], item: rw[1], qty: rw[2] })) }) : json(500, { error: 'relation "orders" does not exist' })) : json(500, { error: db ? db.err : "database unreachable" }); if (db && !db.ok && Sim.appLog) Sim.appLog(w, h, p, "error", "db connect failed", { err: db ? db.err : "?" }); }
  }
  else if (path === "/metrics") r = resp(200, Sim.obs ? Sim.obs.metricsText(w, p) : "# no metrics\n", "text/plain; version=0.0.4");
  else r = resp(404, "Not found");
  if (r.status >= 500) p.errs = (p.errs || 0) + 1;
  Sim.appLog && Sim.appLog(w, h, p, r.status >= 500 ? "error" : "info", "request", { method: req.method, path, status: r.status, ms: 4 + (a.slow || 0) + Sim.int(w, 0, 8) });
  return r;
};
// node as a systemd service: ExecStart=/usr/bin/node /opt/catshop/server.js
Sim.daemons["/usr/bin/node"] = (w, h, u) => {
  if (!h.pkgs.nodejs) return { err: `${u.name}.service: Failed to locate executable /usr/bin/node: No such file or directory` };
  const parts = u.exec.split(/\s+/); const script = parts[1] && Sim.resolvePath({ cwd: u.cwd, env: {} }, parts[1]);
  if (!script || !FS.get(h, script)) return { err: [`node:internal/modules/cjs/loader:1228`, `  throw err;`, `Error: Cannot find module '${script || ""}'`, `    at Module._resolveFilename (node:internal/modules/cjs/loader:1225:15)`, `Node.js v22.11.0`].join("\n") };
  if (u.user !== "root" && !h.users[u.user]) return { err: `${u.name}.service: Failed to determine user credentials: No such process\n${u.name}.service: Failed at step USER spawning /usr/bin/node: No such process` };
  const env = { ...u.env };
  const chk = Sim.apps.check(null, env); if (chk.crash) return { err: chk.crash.join("\n") };
  const proc = Sim.apps.proc(w, { name: "catshop", cmd: u.exec, instance: h.name }, env, h.name);
  return { procs: [proc], log: Sim.apps.logLine("info", "listening", { port: proc.listen[0].port, version: proc.app.version }), bindErr: port => `Error: listen EADDRINUSE: address already in use :::${port}` };
};

/* ---------- nginx ---------- */
Sim.nginx = {
  // read nginx.conf with includes; returns { ok, servers, upstreams } or { ok:false, error }
  load(w, h) {
    const files = [];
    const expand = (path, depth) => {
      const text = FS.read(h, path); if (text == null) return { error: `nginx: [emerg] open() "${path}" failed (2: No such file or directory)` };
      const r = Parse.nginx(text, path); if (!r.ok) return { error: r.error };
      const out = [];
      for (const d of r.value) {
        if (d.name === "include") {
          const pat = d.args[0], dir = Sim.dirname(pat), re = new RegExp("^" + Sim.basename(pat).replace(/\./g, "\\.").replace(/\*/g, ".*") + "$");
          if (pat.includes("*")) { for (const n of FS.ls(h, dir).filter(n => re.test(n))) { if (n === "mime.types") continue; const sub = expand(dir + "/" + n, depth + 1); if (sub.error) return sub; out.push(...sub.items); } }
          else if (!pat.endsWith("mime.types")) { const sub = expand(pat, depth + 1); if (sub.error) return sub; out.push(...sub.items); }
        } else if (d.block) { const inner = { ...d, file: path }; const sub = []; for (const x of d.block) { if (x.name === "include" && !x.args[0].endsWith("mime.types")) { const pat = x.args[0], dir = Sim.dirname(pat), re = new RegExp("^" + Sim.basename(pat).replace(/\./g, "\\.").replace(/\*/g, ".*") + "$"); const names = pat.includes("*") ? FS.ls(h, dir).filter(n => re.test(n)).map(n => dir + "/" + n) : [pat]; for (const fp of names) { const e = expand(fp, depth + 1); if (e.error) return e; sub.push(...e.items); } } else sub.push({ ...x, file: path }); } inner.block = sub; out.push(inner); }
        else out.push({ ...d, file: path });
      }
      return { items: out };
    };
    const top = expand("/etc/nginx/nginx.conf", 0); if (top.error) return { ok: false, error: top.error };
    const http = top.items.find(d => d.name === "http"); const items = http ? http.block : top.items;
    const servers = [], upstreams = {};
    const walk = list => { for (const d of list) { if (d.name === "server" && d.block) servers.push(d); else if (d.name === "upstream" && d.block) upstreams[d.args[0]] = d; else if (d.block && d.name !== "events" && d.name !== "location") walk(d.block); } };
    walk(items);
    const model = { servers: [], upstreams: {} };
    for (const [n, u] of Object.entries(upstreams)) {
      const sv = u.block.filter(d => d.name === "server").map(d => { const o = { addr: d.args[0], weight: 1, max_fails: 1, fail_timeout: 10 }; d.args.slice(1).forEach(a => { const [k, v] = a.split("="); if (k === "backup" || k === "down") o[k] = true; else o[k] = isNaN(Number(v)) ? parseInt(v) : Number(v); }); return o; });
      if (!sv.length) return { ok: false, error: `nginx: [emerg] no servers are inside upstream in ${u.file}:${u.line}` };
      model.upstreams[n] = { servers: sv, policy: u.block.find(d => ["least_conn", "ip_hash", "random", "hash"].includes(d.name))?.name || "round_robin" };
    }
    for (const s of servers) {
      const b = s.block, listen = b.filter(d => d.name === "listen").map(d => ({ port: Number((d.args[0].match(/(\d+)$/) || [])[1] || 80), ssl: d.args.includes("ssl"), def: d.args.includes("default_server"), line: d.line, file: d.file }));
      if (!listen.length) listen.push({ port: 80 });
      const locs = b.filter(d => d.name === "location").map(d => ({ path: d.args[d.args.length - 1], exact: d.args[0] === "=", ds: d.block || [] }));
      const cert = b.find(d => d.name === "ssl_certificate"), key = b.find(d => d.name === "ssl_certificate_key");
      const ret = b.find(d => d.name === "return");
      for (const l of locs) {
        const pp = l.ds.find(d => d.name === "proxy_pass");
        if (pp) { const pu = Net.parseUrl(pp.args[0]); if (!pu || !/^https?:\/\//.test(pp.args[0])) return { ok: false, error: `nginx: [emerg] invalid URL prefix in ${pp.file}:${pp.line}` }; if (!model.upstreams[pu.host] && !/^\d+\.\d+\.\d+\.\d+$/.test(pu.host) && pu.host !== "localhost" && Net.resolve(w, h, pu.host).err) return { ok: false, error: `nginx: [emerg] host not found in upstream "${pu.host}${/:\d+/.test(pp.args[0]) ? ":" + pu.port : ""}" in ${pp.file}:${pp.line}` }; l.proxy = pp.args[0]; }
        const r = l.ds.find(d => d.name === "return"); if (r) l.ret = r.args;
        const prt = l.ds.find(d => d.name === "proxy_read_timeout") || b.find(d => d.name === "proxy_read_timeout") || items.find(d => d.name === "proxy_read_timeout");
        l.readTimeout = 60; if (prt) { const m = String(prt.args[0] || "").match(/^(\d+)(ms|s|m|h)?$/); if (!m) return { ok: false, error: `nginx: [emerg] "proxy_read_timeout" directive invalid value in ${prt.file}:${prt.line}` }; l.readTimeout = Number(m[1]) * ({ ms: 0.001, s: 1, m: 60, h: 3600 }[m[2] || "s"]); }
        const root = l.ds.find(d => d.name === "root"); if (root) l.root = root.args[0];
        if (l.ds.some(d => d.name === "stub_status")) l.stub = true;
      }
      if (listen.some(l => l.ssl)) {
        if (!cert) return { ok: false, error: `nginx: [emerg] no "ssl_certificate" is defined for the "listen ... ssl" directive in ${listen[0].file}:${listen[0].line}` };
        if (!FS.get(h, cert.args[0])) return { ok: false, error: `nginx: [emerg] cannot load certificate "${cert.args[0]}": BIO_new_file() failed (SSL: error:80000002:system library::No such file or directory:calling fopen(${cert.args[0]}, r))` };
        if (!key || !FS.get(h, key.args[0])) return { ok: false, error: `nginx: [emerg] cannot load certificate key "${key ? key.args[0] : "?"}": BIO_new_file() failed` };
      }
      model.servers.push({ listen, names: (b.find(d => d.name === "server_name")?.args) || [""], locs, ret: ret && ret.args, root: b.find(d => d.name === "root")?.args[0], cert: cert && FS.read(h, cert.args[0]), file: s.file });
    }
    return { ok: true, ...model };
  },
  test(w, h) { const m = Sim.nginx.load(w, h); return m.ok ? { ok: true, out: "nginx: the configuration file /etc/nginx/nginx.conf syntax is ok\nnginx: configuration file /etc/nginx/nginx.conf test is successful" } : { ok: false, out: m.error + "\nnginx: configuration file /etc/nginx/nginx.conf test failed" }; },
  procsFor(m) { const ports = [...new Set(m.servers.flatMap(s => s.listen.map(l => l.port)))]; return [{ user: "root", cmd: "nginx: master process /usr/sbin/nginx -g daemon on; master_process on;", kind: "nginx", listen: ports.map(port => ({ port, addr: "0.0.0.0" })), mem: 0.4 }, { user: "www-data", cmd: "nginx: worker process", mem: 0.6 }]; },
  apply(w, h, m) { h.nginx = { servers: m.servers, upstreams: m.upstreams, rr: (h.nginx && h.nginx.rr) || {}, fails: (h.nginx && h.nginx.fails) || {} }; const master = h.procs.find(p => p.kind === "nginx"); if (master) master.listen = Sim.nginx.procsFor(m)[0].listen; }
};
Sim.daemons["/usr/sbin/nginx"] = (w, h) => { const m = Sim.nginx.load(w, h); if (!m.ok) return { err: m.error + "\nnginx: configuration file /etc/nginx/nginx.conf test failed" }; return { procs: Sim.nginx.procsFor(m), after: () => Sim.nginx.apply(w, h, m), bindErr: port => `nginx: [emerg] bind() to 0.0.0.0:${port} failed (98: Address already in use)\nnginx: [emerg] still could not bind()` }; };
// What a learner would want to know about a running nginx: a saved config that isn't live yet, a broken one,
// or a site sitting in sites-available that was never enabled. Returns { key, text } or null.
Sim.nginx.tip = (w, h) => {
  if (!h || !h.nginx || !h.procs.some(p => p.kind === "nginx")) return null;
  const m = Sim.nginx.load(w, h), sig = x => JSON.stringify({ s: x.servers, u: x.upstreams });
  if (!m.ok) return { key: "err:" + m.error, text: `nginx on ${h.name}: your saved config has an error, so nginx keeps running the old one. Run \`sudo nginx -t\` to see it.` };
  if (sig(m) !== sig(h.nginx)) return { key: "stale:" + sig(m).length + ":" + sig(m).slice(-80), text: `nginx on ${h.name} is still running the old config. Your saved changes take effect after a reload: \`sudo nginx -t && sudo systemctl reload nginx\`` };
  const avail = FS.ls(h, "/etc/nginx/sites-available") || [], enabled = new Set((FS.ls(h, "/etc/nginx/sites-enabled") || []));
  const off = avail.filter(n => n !== "default" && !enabled.has(n) && /server\s*\{/.test(FS.read(h, "/etc/nginx/sites-available/" + n) || ""));
  if (off.length) return { key: "off:" + off.join(","), text: `nginx on ${h.name}: \`sites-available/${off[0]}\` isn't enabled, so nginx ignores it. Enable it with \`sudo ln -s /etc/nginx/sites-available/${off[0]} /etc/nginx/sites-enabled/\`, then reload nginx.` };
  return null;
};
Sim.reloaders.nginx = (w, h) => { const m = Sim.nginx.load(w, h); if (!m.ok) return { err: m.error }; for (const port of [...new Set(m.servers.flatMap(s => s.listen.map(l => l.port)))]) { const clash = Net.listeners(w, h).find(l => l.port === port && l.proc.kind !== "nginx"); if (clash) return { err: `nginx: [emerg] bind() to 0.0.0.0:${port} failed (98: Address already in use)` }; } Sim.nginx.apply(w, h, m); return { ok: true }; };
Sim.pkgs.nginx = { v: "1.24.0-2ubuntu7.1", size: "552 kB", install: (w, h) => {
  FS.write(h, "/etc/nginx/nginx.conf", "user www-data;\nworker_processes auto;\npid /run/nginx.pid;\n\nevents {\n    worker_connections 768;\n}\n\nhttp {\n    sendfile on;\n    include /etc/nginx/mime.types;\n    default_type application/octet-stream;\n    access_log /var/log/nginx/access.log;\n    error_log /var/log/nginx/error.log;\n    include /etc/nginx/conf.d/*.conf;\n    include /etc/nginx/sites-enabled/*;\n}\n");
  FS.write(h, "/etc/nginx/mime.types", "types {\n    text/html html;\n}\n");
  FS.mkdir(h, "/etc/nginx/conf.d");
  FS.write(h, "/etc/nginx/sites-available/default", "server {\n    listen 80 default_server;\n    root /var/www/html;\n    index index.html index.nginx-debian.html;\n    server_name _;\n\n    location / {\n        try_files $uri $uri/ =404;\n    }\n}\n");
  FS.link(h, "/etc/nginx/sites-enabled/default", "/etc/nginx/sites-available/default");
  FS.write(h, "/var/www/html/index.nginx-debian.html", "<!DOCTYPE html>\n<html><head><title>Welcome to nginx!</title></head>\n<body><h1>Welcome to nginx!</h1>\n<p>If you see this page, the nginx web server is successfully installed and working.</p></body></html>\n");
  FS.write(h, "/var/log/nginx/access.log", "", { o: "www-data", g: "adm" }); FS.write(h, "/var/log/nginx/error.log", "", { o: "www-data", g: "adm" });
  FS.write(h, "/usr/sbin/nginx", "ELF", { m: 0o755 });
  Sim.systemd.install(w, h, "nginx", "[Unit]\nDescription=A high performance web server and a reverse proxy server\nAfter=network-online.target\n\n[Service]\nType=forking\nExecStartPre=/usr/sbin/nginx -t -q -g 'daemon on; master_process on;'\nExecStart=/usr/sbin/nginx -g 'daemon on; master_process on;'\nExecReload=/usr/sbin/nginx -g 'daemon on; master_process on;' -s reload\n\n[Install]\nWantedBy=multi-user.target\n");
  if (h.units.nginx.active !== "active") return { msg: C.yellow("Job for nginx.service failed because the control process exited with error code.\nSee \"systemctl status nginx.service\" and \"journalctl -xeu nginx.service\" for details.\ninvoke-rc.d: initscript nginx, action \"start\" failed.") };
}, remove: (w, h) => Sim.systemd.stop(w, h, "nginx") };
const accessLog = (w, h, file, req, status, size) => { const p = file; const d = new Date(Sim.now(w)); FS.append(h, p, `${req.src} - - [${p2(d.getUTCDate())}/${MON[d.getUTCMonth()]}/${d.getUTCFullYear()}:${Sim.fmtTime(Sim.now(w))} +0000] "${req.method} ${req.path} HTTP/1.1" ${status} ${size} "-" "curl/8.5.0"\n`); const n = h.fs[p]; if (n && n.c.length > 20000) n.c = n.c.slice(-15000).replace(/^[^\n]*\n/, ""); };
Net.handlers.nginx = (w, h, p, req) => {
  const ng = h.nginx; if (!ng) return resp(502, "Bad Gateway");
  const cand = ng.servers.filter(s => s.listen.some(l => l.port === req.port));
  const host = req.host.toLowerCase();
  const srv = cand.find(s => s.names.some(n => n === host || (n.startsWith("*.") && host.endsWith(n.slice(1))))) || cand.find(s => s.listen.some(l => l.port === req.port && l.def)) || cand[0];
  if (!srv) return resp(404, "Not found");
  const done = r => { accessLog(w, h, "/var/log/nginx/access.log", req, r.status, (r.body || "").length); return r; };
  const page = (s, t) => resp(s, `<html>\r\n<head><title>${s} ${t}</title></head>\r\n<body>\r\n<center><h1>${s} ${t}</h1></center>\r\n<hr><center>nginx/1.24.0 (Ubuntu)</center>\r\n</body>\r\n</html>`, "text/html", { Server: "nginx/1.24.0 (Ubuntu)" });
  if (srv.ret && !srv.locs.length) { const [code, ...rest] = srv.ret; const target = rest.join(" ").replace("$host", req.host).replace("$request_uri", req.path).replace("$server_name", srv.names[0]); return done(Number(code) >= 300 && Number(code) < 400 ? resp(Number(code), "", "text/html", { Location: target, Server: "nginx/1.24.0 (Ubuntu)" }) : resp(Number(code), target)); }
  const loc = srv.locs.filter(l => l.exact ? req.path === l.path : req.path.startsWith(l.path)).sort((a, b) => b.path.length - a.path.length)[0];
  if (!loc) return done(srv.root ? resp(200, FS.read(h, srv.root + "/index.html") ?? FS.read(h, srv.root + "/index.nginx-debian.html") ?? page(404, "Not Found").body, "text/html") : page(404, "Not Found"));
  if (loc.ret) { const [code, ...rest] = loc.ret; return done(resp(Number(code), rest.join(" ").replace(/^"|"$/g, ""))); }
  if (loc.stub) return done(resp(200, `Active connections: 1\nserver accepts handled requests\n ${ng.total || 1} ${ng.total || 1} ${ng.total || 1}\nReading: 0 Writing: 1 Waiting: 0`));
  if (loc.proxy) {
    ng.total = (ng.total || 0) + 1;
    const pu = Net.parseUrl(loc.proxy), up = ng.upstreams[pu.host];
    const rest = req.path; // proxy_pass without URI: pass the path through
    const timedOut = (r, target) => { if (!(r && r.ok && r.ms && r.ms > loc.readTimeout * 1000)) return null; Sim.tick(w, Math.max(1, Math.round(loc.readTimeout / 2))); FS.append(h, "/var/log/nginx/error.log", `${Sim.iso(Sim.now(w))} [error] upstream timed out (110: Connection timed out) while reading response header from upstream, client: ${req.src}, server: ${srv.names[0]}, request: "${req.method} ${req.path} HTTP/1.1", upstream: "${target}"\n`); return done({ ...page(504, "Gateway Time-out"), ms: loc.readTimeout * 1000 + 2 }); };
    if (!up) { const r0 = Net.forward(w, h, `http://${pu.host}:${pu.port}${rest}`, req, { host: req.host }); const to = timedOut(r0, `http://${pu.host}:${pu.port}${rest}`); if (to) return to; const r = r0; if (!r.ok) { FS.append(h, "/var/log/nginx/error.log", `${Sim.iso(Sim.now(w))} [error] connect() failed (111: Connection refused) while connecting to upstream, client: ${req.src}, server: ${srv.names[0]}, request: "${req.method} ${req.path} HTTP/1.1", upstream: "${loc.proxy}${rest}"\n`); return done(page(r.timeout ? 504 : 502, r.timeout ? "Gateway Time-out" : "Bad Gateway")); } return done({ ...r, headers: { ...r.headers, Server: "nginx/1.24.0 (Ubuntu)" } }); }
    // load balancing: round robin over servers not marked failed (passive health checks)
    const live = up.servers.filter(s => !s.down && !s.backup);
    const fails = ng.fails;
    const usable = s => !(fails[s.addr] && fails[s.addr].until > w.tick);
    let order = live.filter(usable); if (!order.length) order = live.length ? live : up.servers.filter(s => s.backup);
    if (!order.length) order = up.servers.filter(s => s.backup);
    const start = (ng.rr[pu.host] = ((ng.rr[pu.host] ?? -1) + 1)) % Math.max(1, order.length);
    const seq = [...order.slice(start), ...order.slice(0, start)];
    for (const s of seq) {
      const r = Net.forward(w, h, `http://${s.addr}${rest}`, req, { host: req.host });
      { const to = timedOut(r, `http://${s.addr}${rest}`); if (to) return to; }
      if (r.ok && r.status < 500) { if (fails[s.addr]) fails[s.addr].n = 0; return done({ ...r, headers: { ...r.headers, Server: "nginx/1.24.0 (Ubuntu)" } }); }
      if (r.ok) return done(r); // 5xx from the app is passed through (proxy_next_upstream doesn't retry http_500 by default)
      const f = fails[s.addr] = fails[s.addr] || { n: 0, until: 0 }; f.n++;
      if (f.n >= (s.max_fails || 1)) { f.until = w.tick + Math.max(1, Math.round((s.fail_timeout || 10) / 2)); f.n = 0; }
      FS.append(h, "/var/log/nginx/error.log", `${Sim.iso(Sim.now(w))} [error] connect() failed (111: Connection refused) while connecting to upstream, client: ${req.src}, server: ${srv.names[0]}, upstream: "http://${s.addr}${rest}"\n`);
    }
    return done(page(502, "Bad Gateway"));
  }
  const root = loc.root || srv.root || "/var/www/html";
  return done(resp(200, FS.read(h, root + "/index.html") ?? FS.read(h, root + "/index.nginx-debian.html") ?? "Welcome to nginx!", "text/html"));
};
Net.tlsProviders.nginx = (w, h, l, req) => {
  const ng = h.nginx; if (!ng) return { plain: true };
  const cand = ng.servers.filter(s => s.listen.some(x => x.port === req.port && x.ssl)); if (!cand.length) return { plain: true };
  const srv = cand.find(s => s.names.includes(req.host)) || cand[0]; const cert = Sim.pemCert(srv.cert);
  return cert ? { cert } : { alert: true };
};
Object.assign(Sim.cmds, {
  nginx(x, a) {
    const h = x.h;
    if (a.includes("-t") || a.includes("-T")) { if (!x.root) x.print(`nginx: [alert] could not open error log file: open() "/var/log/nginx/error.log" failed (13: Permission denied)`); const r = Sim.nginx.test(x.w, h); x.error(r.out); if (r.ok && a.includes("-T")) x.print(FS.read(h, "/etc/nginx/nginx.conf")); return r.ok ? 0 : 1; }
    if (a[0] === "-s" && a[1] === "reload") { if (!x.root) Sim.die(1, `nginx: [alert] kill(${h.procs.find(p => p.kind === "nginx")?.pid || 0}, 1) failed (1: Operation not permitted)`); if (!h.units.nginx || h.units.nginx.active !== "active") Sim.die(1, `nginx: [error] invalid PID number "" in "/run/nginx.pid"`); const r = Sim.reloaders.nginx(x.w, h); if (r.err) { x.error(r.err); return 1; } return 0; }
    if (a[0] === "-v" || a[0] === "-V") { x.error("nginx version: nginx/1.24.0 (Ubuntu)"); return 0; }
    x.print(C.dim("[sim] nginx is run by systemd here: sudo systemctl start nginx. Test config with sudo nginx -t, reload with sudo systemctl reload nginx.")); return 1;
  }
});

/* ---------- Caddy (automatic HTTPS) ---------- */
Sim.caddy = {
  load(w, h, path = "/etc/caddy/Caddyfile") {
    let t = FS.read(h, path);
    if (h.kind === "ctr") { const m = (h.mounts || []).find(mm => mm.bind && (mm.target === path || path.startsWith(mm.target + "/"))); const dh = w.hosts[h.dockerHost]; if (m && dh) { const src = m.target === path ? m.bind : Sim.norm(m.bind + path.slice(m.target.length)); const live = FS.read(dh, src); if (live != null) t = live; } }
    if (t == null) return { ok: false, error: `Error: reading config from file: open ${path}: no such file or directory` };
    const r = Parse.caddy(t); if (!r.ok) return r;
    const sites = r.value.sites.map(s => {
      const addrs = s.addrs.map(a => { const m = a.match(/^(?:(https?):\/\/)?([^:/]*)(?::(\d+))?$/) || []; return { scheme: m[1] || null, host: m[2] || "", port: m[3] ? Number(m[3]) : null }; });
      const rp = s.ds.find(d => d.name === "reverse_proxy");
      let proxy = null;
      if (rp) { const ups = rp.args.filter(a => !a.startsWith("/") && a !== "*"); const sub = rp.block || []; const opt = k => sub.find(d => d.name === k)?.args.join(" "); proxy = { upstreams: ups.map(u => u.replace(/^https?:\/\//, "")), policy: opt("lb_policy") || "random", healthUri: opt("health_uri"), healthInterval: opt("health_interval"), retries: opt("lb_try_duration") || opt("lb_retries") }; if (!proxy.upstreams.length) return { error: `Error: adapting config using caddyfile: parsing caddyfile tokens for 'reverse_proxy': no upstreams specified, at Caddyfile:${rp.line}` }; }
      const tls = s.ds.find(d => d.name === "tls"), respond = s.ds.find(d => d.name === "respond"), fileServer = s.ds.some(d => d.name === "file_server");
      return { addrs, proxy, tls: tls ? tls.args.join(" ") : null, respond: respond && respond.args, fileServer, line: s.line };
    });
    const bad = sites.find(s => s.error); if (bad) return { ok: false, error: bad.error };
    return { ok: true, sites, email: r.value.global.email };
  },
  managed(s) { return s.addrs.filter(a => a.host && !/^\d+\.\d+\.\d+\.\d+$/.test(a.host) && a.host !== "localhost" && a.scheme !== "http" && !(a.port && a.port !== 443)).map(a => a.host); },
  ports(m) { const ps = new Set(); for (const s of m.sites) for (const a of s.addrs) { if (a.port) ps.add(a.port); else if (a.scheme === "http") ps.add(80); else if (Sim.caddy.managed(s).includes(a.host) || a.host === "localhost") { ps.add(80); ps.add(443); } else ps.add(80); } return [...ps]; },
  apply(w, h, m) {
    h.caddy = { sites: m.sites, certs: (h.caddy && h.caddy.certs) || {}, rr: {}, health: (h.caddy && h.caddy.health) || {} };
    const p = h.procs.find(q => q.kind === "caddy"); if (p) p.listen = Sim.caddy.ports(m).map(port => ({ port, addr: "0.0.0.0" }));
    Sim.caddy.obtain(w, h);
  },
  // ACME HTTP-01: the CA looks up the domain in public DNS and connects to port 80 from the internet
  obtain(w, h) {
    if (!h.caddy) return;
    for (const s of h.caddy.sites) for (const d of Sim.caddy.managed(s)) {
      if (s.tls === "internal") { if (!h.caddy.certs[d]) h.caddy.certs[d] = Sim.mkCert(w, d, { issuer: "CN=Caddy Local Authority - ECC Intermediate", trusted: false, na: Sim.now(w) + 7 * 86400000 }); continue; }
      const have = h.caddy.certs[d]; if (have && have.na - Sim.now(w) > 30 * 86400000) continue;
      const a = Net.authoritative(w, d, "A"), ips = a.answers.filter(r => r.type === "A").map(r => r.value);
      const tag = `{"level":"error","logger":"tls.obtain","msg":"could not get certificate from issuer","identifier":"${d}","issuer":"acme-v02.api.simencrypt.example-directory","error":"HTTP 400 urn:ietf:params:acme:error:`;
      if (!ips.length) { if (!h.caddy.warned?.[d + "dns"]) Sim.jlog(w, h, "caddy", tag + `dns - DNS problem: NXDOMAIN looking up A for ${d} - check that a DNS record exists for this domain"}`, 3); (h.caddy.warned = h.caddy.warned || {})[d + "dns"] = 1; continue; }
      const pubIp = h.kind === "ctr" ? (w.hosts[h.dockerHost] || {}).ip : h.ip;
      if (!ips.includes(pubIp)) { Sim.jlog(w, h, "caddy", tag + `unauthorized - ${ips[0]}: Invalid response from http://${d}/.well-known/acme-challenge/: 404"}`, 3); continue; }
      const ca = { name: "acme-ca", kind: "host", ip: "192.0.2.250", priv: null, procs: [], fs: {}, users: {} };
      const c = Net.connect(w, ca, pubIp, 80);
      if (c.err) { Sim.jlog(w, h, "caddy", tag + `connection - ${h.ip}: Fetching http://${d}/.well-known/acme-challenge/: Timeout during connect (likely firewall problem)"}`, 3); continue; }
      h.caddy.certs[d] = Sim.mkCert(w, d); w.ca.issued++;
      Sim.jlog(w, h, "caddy", `{"level":"info","logger":"tls.obtain","msg":"certificate obtained successfully","identifier":"${d}","issuer":"acme-v02.api.simencrypt.example-directory"}`);
      if (h.kind !== "ctr") FS.write(h, `/var/lib/caddy/.local/share/caddy/certificates/acme-v02.api.simencrypt.example-directory/${d}/${d}.crt`, Sim.certPem(h.caddy.certs[d]), { o: "caddy" });
    }
  }
};
Sim.daemons["/usr/bin/caddy"] = (w, h, u) => {
  const cfgPath = (u.exec.match(/--config\s+(\S+)/) || [])[1] || "/etc/caddy/Caddyfile";
  const m = Sim.caddy.load(w, h, cfgPath); if (!m.ok) return { err: m.error };
  return { procs: [{ user: "caddy", cmd: `/usr/bin/caddy run --environ --config ${cfgPath}`, kind: "caddy", listen: Sim.caddy.ports(m).map(port => ({ port, addr: "0.0.0.0" })), mem: 1.9 }], after: () => Sim.caddy.apply(w, h, m), bindErr: port => `Error: loading initial config: loading new config: http app module: start: listening on :${port}: listen tcp :${port}: bind: address already in use`, log: '{"level":"info","msg":"serving initial configuration"}' };
};
Sim.reloaders.caddy = (w, h) => { const m = Sim.caddy.load(w, h); if (!m.ok) return { err: m.error }; for (const port of Sim.caddy.ports(m)) { const clash = Net.listeners(w, h).find(l => l.port === port && l.proc.kind !== "caddy"); if (clash) return { err: `Error: loading new config: http app module: start: listening on :${port}: listen tcp :${port}: bind: address already in use` }; } Sim.caddy.apply(w, h, m); return { ok: true }; };
Sim.pkgs.caddy = { v: "2.8.4", size: "14.1 MB", install: (w, h) => {
  Sim.addUser(w, h, "caddy", { home: "/var/lib/caddy", shell: "/usr/sbin/nologin" });
  FS.write(h, "/etc/caddy/Caddyfile", "# The Caddyfile is an easy way to configure your Caddy web server.\n#\n# Unless the file starts with a global options block, the first\n# uncommented line is always the address of your site.\n#\n# To use your own domain name (with automatic HTTPS), first make\n# sure your domain's A/AAAA DNS records are properly pointed to\n# this machine's public IP, then replace \":80\" below with your\n# domain name.\n\n:80 {\n\troot * /usr/share/caddy\n\tfile_server\n}\n");
  FS.write(h, "/usr/share/caddy/index.html", "<h1>Caddy works!</h1>\n"); FS.write(h, "/usr/bin/caddy", "ELF", { m: 0o755 });
  Sim.systemd.install(w, h, "caddy", "[Unit]\nDescription=Caddy\nAfter=network.target network-online.target\n\n[Service]\nUser=caddy\nExecStart=/usr/bin/caddy run --environ --config /etc/caddy/Caddyfile\nExecReload=/usr/bin/caddy reload --config /etc/caddy/Caddyfile --force\nRestart=on-failure\n\n[Install]\nWantedBy=multi-user.target\n");
  if (h.units.caddy.active !== "active") return { msg: C.yellow("Job for caddy.service failed because the control process exited with error code.\nSee \"systemctl status caddy.service\" and \"journalctl -xeu caddy.service\" for details.") };
}, remove: (w, h) => Sim.systemd.stop(w, h, "caddy") };
Net.handlers.caddy = (w, h, p, req) => {
  const cd = h.caddy; if (!cd) return resp(502, "");
  const host = req.host.toLowerCase();
  const match = s => s.addrs.some(a => (!a.host || a.host === host) && (!a.port || a.port === req.port) && (a.port || (req.port === 80 || req.port === 443) || !a.host));
  const site = cd.sites.find(s => match(s) && s.addrs.some(a => a.host === host)) || cd.sites.find(match);
  if (!site) return resp(200, "", "text/plain", { Server: "Caddy" });
  const managed = Sim.caddy.managed(site).includes(host);
  if (managed && req.scheme === "http" && req.port === 80) return resp(308, "", "text/plain", { Location: `https://${host}${req.path}`, Server: "Caddy" });
  if (site.respond) return resp(Number(site.respond[1]) || 200, (site.respond[0] || "").replace(/^"|"$/g, ""), "text/plain", { Server: "Caddy" });
  if (site.proxy) {
    const ups = site.proxy.upstreams, healthy = ups.filter(u => cd.health[u] !== false);
    const pool = healthy.length ? healthy : [];
    if (!pool.length) return resp(503, "", "text/plain", { Server: "Caddy" });
    const i = site.proxy.policy === "round_robin" ? ((cd.rr[site.line] = ((cd.rr[site.line] ?? -1) + 1)) % pool.length) : site.proxy.policy === "first" ? 0 : Sim.int(w, 0, pool.length - 1);
    const order = [...pool.slice(i), ...pool.slice(0, i)];
    for (const u of order.slice(0, site.proxy.retries ? order.length : 1)) {
      const r = Net.forward(w, h, `http://${u}${req.path}`, req, { host: req.host });
      if (r.ok) return { ...r, headers: { ...r.headers, Server: "Caddy", Via: "1.1 Caddy" } };
      Sim.jlog(w, h, "caddy", `{"level":"error","logger":"http.log.error","msg":"dial tcp ${u}: connect: connection refused","request":{"host":"${host}","uri":"${req.path}"},"status":502}`, 3);
    }
    return resp(502, "", "text/plain", { Server: "Caddy" });
  }
  if (site.fileServer) return resp(200, FS.read(h, "/usr/share/caddy/index.html") || "", "text/html", { Server: "Caddy" });
  return resp(200, "", "text/plain", { Server: "Caddy" });
};
Net.tlsProviders.caddy = (w, h, l, req) => { const cd = h.caddy; if (!cd || req.port === 80) return { plain: true }; const c = cd.certs[req.host]; return c ? { cert: c } : { alert: true }; };
Sim.tickers.push({ name: "caddy", run(w) {
  if (w.tick % 10) return;
  const all = [...Object.values(w.hosts).filter(h => h.caddy && h.units.caddy && h.units.caddy.active === "active"), ...Object.values(w.hosts).flatMap(h => h.docker ? Object.values(h.docker.ctrs).filter(c => c.caddy && c.state === "running") : [])];
  for (const h of all) {
    Sim.caddy.obtain(w, h);
    for (const s of h.caddy.sites) if (s.proxy && s.proxy.healthUri) for (const u of s.proxy.upstreams) { const r = Net.request(w, h, `http://${u}${s.proxy.healthUri}`, { inner: true }); const ok = r.ok && r.status < 400; if (h.caddy.health[u] !== ok) Sim.jlog(w, h, "caddy", `{"level":"${ok ? "info" : "warn"}","logger":"http.handlers.reverse_proxy.health_checker.active","msg":"${ok ? "host is up" : "host is down"}","host":"${u}"}`, ok ? 6 : 4); h.caddy.health[u] = ok; }
  }
} });
Object.assign(Sim.cmds, {
  caddy(x, a) {
    const h = x.h, [f, ops] = flags(a, "c: config: adapter:"); const cfg = f.config || f.c || "/etc/caddy/Caddyfile";
    switch (ops[0]) {
      case "validate": { const m = Sim.caddy.load(x.w, h, cfg); if (!m.ok) { x.error(m.error); return 1; } x.print(`{"level":"info","msg":"using config from file","file":"${cfg}"}\nValid configuration`); return 0; }
      case "reload": { if (h.kind === "ctr") { const m = Sim.caddy.load(x.w, h, cfg); if (!m.ok) { x.error(m.error); return 1; } Sim.caddy.apply(x.w, h, m); x.print(`{"level":"info","msg":"using config from file","file":"${cfg}"}`); return 0; } if (!h.units.caddy || h.units.caddy.active !== "active") Sim.die(1, "Error: sending configuration to instance: performing request: Post \"http://localhost:2019/load\": dial tcp [::1]:2019: connect: connection refused"); const r = Sim.reloaders.caddy(x.w, h); if (r.err) { x.error(r.err); return 1; } x.print(`{"level":"info","msg":"using config from file","file":"${cfg}"}`); return 0; }
      case "fmt": { const t = FS.read(h, cfg); if (t == null) return 1; const out = t.split("\n").map(l => l.trim()).reduce((acc, l) => { if (l.startsWith("}")) acc.d--; acc.lines.push(l ? "\t".repeat(Math.max(0, acc.d)) + l : ""); if (l.endsWith("{")) acc.d++; return acc; }, { d: 0, lines: [] }).lines.join("\n"); if (f.overwrite) { FS.write(h, cfg, out); return 0; } x.print(out); return 0; }
      case "version": x.print("v2.8.4 h1:q3pe0wpBj1OcHFZ3n/1nl4V4bxBrYoSoab7rL9BMYNk="); return 0;
      default: x.print("Caddy is an extensible server platform.\n\nusage:\n  caddy <command> [<args...>]\n\ncommands:\n  validate    Tests whether a configuration file is valid\n  reload      Changes the config of the running Caddy instance\n  fmt         Formats a Caddyfile\n  version     Prints the version"); return 0;
    }
  }
});

/* ---------- client commands ---------- */
Object.assign(Sim.cmds, {
  curl(x, a) {
    const o = { headers: {}, resolve: [] }; let url = null, out = null, wfmt = null, inc = false, verbose = false, silent = false, showErr = false, failFlag = false, follow = false;
    a = a.flatMap(s => /^-[svkLiIfS4N]{2,}$/.test(s) ? s.slice(1).split("").map(c => "-" + c) : [s]);
    for (let i = 0; i < a.length; i++) {
      const s = a[i];
      if (s === "-v" || s === "--verbose") verbose = true;
      else if (s === "-s" || s === "--silent") silent = true;
      else if (s === "-S" || s === "--show-error") showErr = true;
      else if (s === "-sS" || s === "-Ss") { silent = true; showErr = true; }
      else if (s === "-i" || s === "--include") inc = true;
      else if (s === "-I" || s === "--head") { o.head = true; inc = true; }
      else if (s === "-k" || s === "--insecure") o.insecure = true;
      else if (s === "-L" || s === "--location") follow = true;
      else if (s === "-f" || s === "--fail") failFlag = true;
      else if (s === "-fsS" || s === "-sf" || s === "-fs" || s === "-sSf" || s === "-fsSL" || s === "-sSL") { silent = true; showErr = s.includes("S"); failFlag = s.includes("f"); follow = s.includes("L"); }
      else if (s === "-o" || s === "--output") out = a[++i];
      else if (s === "-w" || s === "--write-out") wfmt = a[++i];
      else if (s === "-H" || s === "--header") { const [k, ...v] = a[++i].split(":"); o.headers[k.trim().toLowerCase()] = v.join(":").trim(); }
      else if (s === "-X" || s === "--request") o.method = a[++i];
      else if (s === "-d" || s === "--data") { o.data = a[++i]; o.method = o.method || "POST"; }
      else if (s === "-m" || s === "--max-time" || s === "--connect-timeout") o.maxTime = Number(a[++i]);
      else if (s === "--resolve") o.resolve.push(a[++i]);
      else if (s === "-4" || s === "--compressed" || s === "-N") continue;
      else if (s.startsWith("-") && s.length > 1) { x.error(`curl: option ${s}: is unknown\ncurl: try 'curl --help' or 'curl --manual' for more information`); return 2; }
      else url = s;
    }
    if (!url) { x.error("curl: no URL specified!\ncurl: try 'curl --help' or 'curl --manual' for more information"); return 2; }
    let r = Net.request(x.w, x.h, url, o), hops = 0;
    while (follow && r.ok && [301, 302, 307, 308].includes(r.status) && r.headers.Location && hops++ < 5) { if (verbose) r.verbose.forEach(l => x.error(l)); r = Net.request(x.w, x.h, r.headers.Location, o); }
    if (verbose) x.error(r.verbose.join("\n"));
    if (!r.ok) { if (!silent || showErr) x.error(r.err); if (wfmt) x.print(wfmt.replace(/%\{http_code\}/g, "000").replace(/%\{remote_ip\}/g, "").replace(/%\{time_total\}/g, "10.002").replace(/\\n/g, "\n").replace(/\n$/, "")); return r.code; }
    if (failFlag && r.status >= 400) { if (!silent || showErr) x.error(`curl: (22) The requested URL returned error: ${r.status}`); return 22; }
    let text = "";
    if (inc) text += `HTTP/1.1 ${r.status} ${STATUS[r.status] || ""}\n` + Object.entries(r.headers).map(([k, v]) => `${k}: ${v}`).join("\n") + "\n\n";
    if (!o.head) text += r.body;
    if (out && out !== "/dev/null") { FS.write(x.h, Sim.resolvePath(x.f, out), r.body, { o: x.user }); if (!silent) x.error(`  % Total    % Received % Xferd  Average Speed   Time\n100  ${String(r.body.length).padStart(5)}  100  ${String(r.body.length).padStart(5)}    0     0  51200      0 --:--:--`); }
    else if (!out) x.print(text.replace(/\n$/, ""));
    if (wfmt) x.print(wfmt.replace(/%\{http_code\}/g, String(r.status)).replace(/%\{remote_ip\}/g, r.ip || "").replace(/%\{time_total\}/g, (r.ms ? r.ms / 1000 + 0.004 : 0.01 + Sim.rand(x.w) * 0.05).toFixed(6)).replace(/%\{ssl_verify_result\}/g, "0").replace(/\\n/g, "\n").replace(/\n$/, ""));
    return 0;
  },
  wget(x, a) {
    const url = a.filter(s => !s.startsWith("-"))[0]; if (!url) { x.error("wget: missing URL"); return 1; }
    const quiet = a.some(s => /^-q/.test(s)), toStdout = a.some(s => /O-$|^-O$/.test(s)) || a.includes("-qO-");
    const r = Net.request(x.w, x.h, url, { insecure: a.includes("--no-check-certificate") });
    if (!r.ok) { const u = Net.parseUrl(url) || {}; x.error(r.code === 6 ? `wget: unable to resolve host address '${u.host}'` : r.code === 7 ? `Connecting to ${u.host}... failed: Connection refused.` : r.code === 60 ? `ERROR: cannot verify ${u.host}'s certificate: Issued certificate has expired.` : `Connecting to ${u.host}... failed: Connection timed out.`); return 4; }
    if (r.status >= 400) { if (!quiet) x.error(`ERROR ${r.status}: ${STATUS[r.status]}.`); return 8; }
    if (toStdout) x.print(r.body); else { FS.write(x.h, Sim.resolvePath(x.f, "index.html"), r.body, { o: x.user }); if (!quiet) x.error(`HTTP request sent, awaiting response... ${r.status} ${STATUS[r.status]}\nSaving to: 'index.html'`); }
  },
  ping(x, a) {
    const [f, ops] = flags(a, "c:W:i:"); const n = Math.min(Number(f.c) || 4, 10); const tgt = ops[0];
    if (!tgt) { x.error("ping: usage error: Destination address required"); return 1; }
    const r = Net.resolve(x.w, x.h, tgt); if (r.err) { x.error(`ping: ${tgt}: Temporary failure in name resolution`); return 2; }
    const loop = r.ip.startsWith("127.") || r.ip === x.h.ip || r.ip === x.h.priv;
    const node = loop ? { host: x.h } : Net.find(x.w, r.ip);
    let ok = !!node && (loop || Net.routable(x.w, x.h, r.ip, node)) && (!node.host || node.host.up !== false);
    if (ok && node.host && !loop) for (const g of Net.sg) if (g(x.w, node.host, "icmp", Net.srcIp(x.h, r.ip), x.h) === false) ok = false;
    x.print(`PING ${tgt} (${r.ip}) 56(84) bytes of data.`);
    const base = loop ? 0.04 : Net.isPrivate(r.ip) ? 0.6 : 18;
    if (ok) for (let i = 1; i <= n; i++) x.print(`64 bytes from ${tgt === r.ip ? r.ip : tgt + " (" + r.ip + ")"}: icmp_seq=${i} ttl=${loop ? 64 : 54} time=${(base + Sim.rand(x.w) * base * 0.3).toFixed(base < 1 ? 3 : 1)} ms`);
    x.print(`\n--- ${tgt} ping statistics ---\n${n} packets transmitted, ${ok ? n : 0} received, ${ok ? 0 : 100}% packet loss, time ${(n - 1) * 1001}ms`);
    if (!f.c) x.print(C.dim("[sim] ping runs until Ctrl+C on a real machine; here it stops after 4. Use -c to choose."));
    Sim.fx(x.w, { type: "packet", path: [Sim.mapId(x.w, x.h), node && node.host ? Sim.mapId(x.w, node.host) : node ? node.id : "?"], ok, label: "ping" });
    if (!ok) Sim.tick(x.w, n);
    return ok ? 0 : 1;
  },
  traceroute(x, a) {
    const tgt = a.filter(s => !s.startsWith("-"))[0]; if (!tgt) { x.error("Usage: traceroute host"); return 1; }
    const r = Net.resolve(x.w, x.h, tgt); if (r.err) { x.error(`${tgt}: Name or service not known\nCannot handle "host" cmdline arg \`${tgt}' on position 1 (argc 1)`); return 2; }
    const node = Net.find(x.w, r.ip), reach = !!node && Net.routable(x.w, x.h, r.ip, node) && node.host?.up !== false;
    x.print(`traceroute to ${tgt} (${r.ip}), 30 hops max, 60 byte packets`);
    const path = Net.isPrivate(r.ip) ? [] : x.h.kind === "laptop" ? [["_gateway", "192.168.1.1", 1.1], ["isp-core-1.example.net", "100.64.0.1", 8.2], ["transit.example.net", "198.51.100.1", 14.7], ["edge-1.nimbus.example", "203.0.113.1", 17.9]] : [["10.0.0.1", "10.0.0.1", 0.4], ["edge-1.nimbus.example", "203.0.113.1", 1.2]];
    path.forEach(([n, ip, ms], i) => x.print(` ${i + 1}  ${n} (${ip})  ${ms.toFixed(3)} ms  ${(ms * 1.05).toFixed(3)} ms  ${(ms * 0.97).toFixed(3)} ms`));
    if (reach) x.print(` ${path.length + 1}  ${tgt} (${r.ip})  ${(path.length ? path[path.length - 1][2] + 1 : 0.5).toFixed(3)} ms  ${(path.length ? path[path.length - 1][2] + 1.2 : 0.6).toFixed(3)} ms  ${(path.length ? path[path.length - 1][2] + 0.9 : 0.5).toFixed(3)} ms`);
    else { for (let i = path.length + 1; i <= path.length + 3; i++) x.print(` ${i}  * * *`); x.print(C.dim("[sim] … stopped after a few silent hops (a real traceroute keeps going to 30)")); }
  },
  ip(x, a) {
    const h = x.h, sub = (a[0] || "").replace(/^-\w+$/, "");
    if (/^a(ddr(ess)?)?$/.test(sub) || a[0] === "-br" && a[1] === "a" || a[0] === "-4") {
      const ifs = [["lo", "127.0.0.1/8", "UNKNOWN", "00:00:00:00:00:00"], ["eth0", (h.priv || h.ip) + "/24", "UP", "52:54:00:" + Sim.hash(h.name).slice(0, 6).replace(/(..)(?=.)/g, "$1:")]];
      if (h.ip && h.priv) ifs[1][1] = h.priv + "/24";
      if (h.ip && !h.priv) ifs[1][1] = h.ip + "/24";
      if (h.docker) ifs.push(["docker0", "172.17.0.1/16", "UP", "02:42:ac:11:00:01"]);
      if (a.includes("-br")) { x.print(ifs.map(i => `${i[0].padEnd(16)} ${i[2].padEnd(14)} ${i[1]}`).join("\n")); return 0; }
      ifs.forEach((i, k) => x.print(`${k + 1}: ${i[0]}: <${i[0] === "lo" ? "LOOPBACK" : "BROADCAST,MULTICAST"},UP,LOWER_UP> mtu ${i[0] === "lo" ? 65536 : 1500} state ${i[2]}\n    link/${i[0] === "lo" ? "loopback" : "ether"} ${i[3]}\n    inet ${C.mag(i[1].split("/")[0])}/${i[1].split("/")[1]} scope ${i[0] === "lo" ? "host" : "global"} ${i[0]}`));
      if (h.ip && h.priv && h.kind !== "laptop") x.print(C.dim(`    (this VM's public IP ${h.ip} lives on the provider's edge (1:1 NAT), so it isn't listed here)`));
      return 0;
    }
    if (/^r(oute)?$/.test(sub)) { const gw = h.kind === "laptop" ? "192.168.1.1" : (h.priv || "10.0.0.5").replace(/\.\d+$/, ".1"); x.print(`default via ${gw} dev eth0 proto dhcp src ${h.priv || h.ip} metric 100\n${(h.priv || h.ip || "").replace(/\.\d+$/, ".0")}/24 dev eth0 proto kernel scope link src ${h.priv || h.ip}${h.docker ? "\n172.17.0.0/16 dev docker0 proto kernel scope link src 172.17.0.1" : ""}`); return 0; }
    if (/^l(ink)?$/.test(sub)) { x.print(`1: lo: <LOOPBACK,UP,LOWER_UP> mtu 65536 state UNKNOWN\n2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 state UP`); return 0; }
    x.print("Usage: ip [ OPTIONS ] OBJECT { COMMAND | help }\nwhere  OBJECT := { address | route | link | ... }"); return 255;
  },
  ss(x, a) {
    const [f] = flags(a); const h = x.h;
    const ls = Net.listeners(x.w, h);
    const rows = ls.map(l => [f.u && !f.t ? "udp" : "tcp", "LISTEN", "0", "4096", `${l.addr}:${l.port}`, "0.0.0.0:*", f.p ? (x.root || l.proc.user === x.user ? `users:(("${l.proc.cmd.split(" ")[0].split("/").pop().replace(/:$/, "")}",pid=${l.proc.pid},fd=${6 + l.port % 7}))` : "") : ""]);
    if (x.cmdName === "netstat") { x.print("Active Internet connections (only servers)\n" + Sim.table([["Proto", "Recv-Q", "Send-Q", "Local Address", "Foreign Address", "State", "PID/Program name"], ...ls.map(l => ["tcp", "0", "0", `${l.addr}:${l.port}`, "0.0.0.0:*", "LISTEN", f.p && (x.root || l.proc.user === x.user) ? `${l.proc.pid}/${l.proc.cmd.split(" ")[0].split("/").pop()}` : "-"])])); return 0; }
    x.print(Sim.table([["Netid", "State", "Recv-Q", "Send-Q", "Local Address:Port", "Peer Address:Port", "Process"], ...rows.sort((p, q) => Number(p[4].split(":")[1]) - Number(q[4].split(":")[1]))], 1));
    if (f.p && !x.root && ls.some(l => l.proc.user !== x.user)) x.print(C.dim("(run with sudo to see which process owns each port)"));
  },
  nc(x, a) {
    const [f, ops] = flags(a, "w:"); const [host, port] = ops; if (!port) { x.error("usage: nc [-zv] host port"); return 1; }
    const r = Net.resolve(x.w, x.h, host); if (r.err) { x.error(`nc: getaddrinfo for host "${host}" port ${port}: Name or service not known`); return 1; }
    const c = Net.connect(x.w, x.h, r.ip, Number(port));
    if (c.err === "refused") { x.error(`nc: connect to ${host} (${r.ip}) port ${port} (tcp) failed: Connection refused`); return 1; }
    if (c.err) { Sim.tick(x.w, 3); x.error(`nc: connect to ${host} (${r.ip}) port ${port} (tcp) timed out: Operation now in progress`); return 1; }
    x.error(`Connection to ${host} (${r.ip}) ${port} port [tcp/*] succeeded!`);
  },
  telnet(x, a) { return Sim.cmds.nc(x, ["-zv", ...a]); },
  resolvectl(x, a) { if (a[0] === "flush-caches") { if (!x.root) Sim.die(1, "Failed to flush caches: Access denied"); x.h.dnsCache = {}; return 0; } if (a[0] === "query") { const r = Net.resolve(x.w, x.h, a[1]); if (r.err) { x.error(`${a[1]}: resolve call failed: '${a[1]}' not found`); return 1; } x.print(`${a[1]}: ${r.ip}\n\n-- Information acquired via protocol DNS in 12.1ms.\n-- Data is authenticated: no; Data was acquired via local or encrypted transport: no\n-- Data from: ${r.cached ? "cache" : "network"}`); return 0; } if (a[0] === "statistics") { x.print(`Cache\n  Current Cache Size: ${Object.keys(x.h.dnsCache || {}).length}`); return 0; } x.print("Global\n       Protocols: +LLMNR +mDNS -DNSOverTLS DNSSEC=no/unsupported\nresolv.conf mode: stub\nCurrent DNS Server: 192.168.1.1"); },
  dig(x, a) {
    let name = null, type = "A", short = false, server = null, trace = false;
    for (const s of a) { if (s === "+short") short = true; else if (s === "+trace") trace = true; else if (s.startsWith("+")) continue; else if (s.startsWith("@")) server = s.slice(1); else if (/^(A|AAAA|CNAME|MX|TXT|NS|SOA|CAA|ANY)$/i.test(s)) type = s.toUpperCase(); else if (s === "-x") continue; else name = s; }
    if (!name) { x.print("; <<>> DiG 9.18.28 <<>>\n;; global options: +cmd\n;; Got answer:\n;; ->>HEADER<<- opcode: QUERY, status: NOERROR\n\n;; ANSWER SECTION:\n.\t\t\t518400\tIN\tNS\ta.root-servers.net."); return 0; }
    const auth = server && /ns\d?\.|simdns/.test(server);
    const r = auth || trace ? Net.authoritative(x.w, name, type) : Net.lookup(x.w, x.h, name, type);
    Sim.fx(x.w, { type: "packet", path: [Sim.mapId(x.w, x.h), "dns"], ok: r.status === "NOERROR", label: "DNS" });
    if (short) { r.answers.forEach(an => x.print(an.value)); return 0; }
    const fq = n => n.replace(/\.?$/, ".");
    x.print(`\n; <<>> DiG 9.18.28-0ubuntu0.24.04.1-Ubuntu <<>> ${a.join(" ")}\n;; global options: +cmd\n;; Got answer:\n;; ->>HEADER<<- opcode: QUERY, status: ${r.status === "NOERROR" ? r.status : C.red(r.status)}, id: ${Sim.int(x.w, 1000, 65000)}\n;; flags: qr ${auth ? "aa " : ""}rd ra; QUERY: 1, ANSWER: ${r.answers.length}, AUTHORITY: ${r.answers.length ? 0 : 1}, ADDITIONAL: 1\n\n;; QUESTION SECTION:\n;${fq(name)}\t\t\tIN\t${type}`);
    if (r.answers.length) x.print("\n;; ANSWER SECTION:\n" + r.answers.map(an => `${fq(an.name)}\t\t${an.ttl}\tIN\t${an.type}\t${C.green(an.value)}`).join("\n"));
    else { const z = Net.zoneFor(x.w, name); x.print(`\n;; AUTHORITY SECTION:\n${z ? fq(z) : "."}\t\t\t300\tIN\tSOA\t${z ? "ns1.simdns.example. hostmaster.simdns.example." : "a.root-servers.net. nstld.verisign-grs.com."} 2026120201 7200 900 1209600 300`); }
    x.print(`\n;; Query time: ${r.cached ? 0 : Sim.int(x.w, 8, 40)} msec\n;; SERVER: ${server ? server + "#53(" + server + ")" : "127.0.0.53#53(127.0.0.53)"} (UDP)\n;; WHEN: ${Sim.fmtDate(Sim.now(x.w))}\n;; MSG SIZE  rcvd: ${40 + r.answers.length * 16}\n`);
  },
  host(x, a) {
    const name = a.filter(s => !s.startsWith("-"))[0]; if (!name) { x.error("Usage: host [-t type] name"); return 1; }
    const res = Net.resolve(x.w, x.h, name);
    if (res.err) { x.print(x.cmdName === "nslookup" ? `Server:\t\t127.0.0.53\nAddress:\t127.0.0.53#53\n\n** server can't find ${name}: NXDOMAIN` : `Host ${name} not found: 3(NXDOMAIN)`); return 1; }
    if (x.cmdName === "nslookup") x.print(`Server:\t\t127.0.0.53\nAddress:\t127.0.0.53#53\n\nNon-authoritative answer:\nName:\t${name}\nAddress: ${res.ip}`);
    else { const r = Net.lookup(x.w, x.h, name, "A"); r.answers.filter(an => an.type === "CNAME").forEach(an => x.print(`${an.name} is an alias for ${an.value.replace(/\.$/, "")}.`)); x.print(`${name} has address ${res.ip}`); }
  },
  dnsctl(x, a) {
    // [sim] Your DNS provider's dashboard as a CLI ("SimDNS"). Real providers have similar CLIs/APIs.
    const [f, ops] = flags(a, "t: ttl:"); const [verb, zone, type, name, value] = ops; const ttl = Number(f.ttl || f.t || 300);
    const head = C.dim("[sim] SimDNS: your DNS provider's dashboard, as a command");
    const z = zone && w_zone(x.w, zone);
    const show = () => x.print(Sim.table([["NAME", "TYPE", "TTL", "VALUE"], ...z.records.map(r => [r.name, r.type, r.ttl, r.value])]));
    switch (verb) {
      case "zones": x.print(head + "\n" + Object.keys(x.w.dns.zones).join("\n")); return 0;
      case "list": case "records": if (!z) { x.error("dnsctl: no such zone: " + zone); return 1; } x.print(head); show(); return 0;
      case "add": case "set": case "create": {
        if (!z) { x.error(`dnsctl: no such zone: ${zone} (you own: ${Object.keys(x.w.dns.zones).join(", ")})`); return 1; }
        const T = (type || "").toUpperCase(); if (!/^(A|AAAA|CNAME|MX|TXT|CAA|NS)$/.test(T) || !name || !value) { x.error("usage: dnsctl add <zone> <A|CNAME|TXT|MX> <name|@> <value> [--ttl 300]"); return 1; }
        if (T === "A" && !/^\d+\.\d+\.\d+\.\d+$/.test(value)) { x.error(`dnsctl: an A record needs an IPv4 address, got "${value}"`); return 1; }
        const rel = name === zone || name === zone + "." ? "@" : name.replace(new RegExp("\\." + zone.replace(/\./g, "\\.") + "\\.?$"), "");
        if (T === "CNAME" && rel === "@") { x.error("dnsctl: a CNAME can't live at the zone apex (@). Use an A record."); return 1; }
        if (T === "CNAME" && z.records.some(r => r.name === rel && r.type !== "CNAME")) { x.error(`dnsctl: ${rel} already has other records; a CNAME must be the only record for a name`); return 1; }
        if (verb === "set" || T === "CNAME") z.records = z.records.filter(r => !(r.name === rel && r.type === T));
        else if (z.records.some(r => r.name === rel && r.type === T && r.value === value)) { x.print(head + "\nrecord already exists"); return 0; }
        z.records.push({ name: rel, type: T, ttl, value: T === "CNAME" && !value.endsWith(".") ? value + "." : value });
        x.print(`${head}\n${C.green("✓")} ${verb === "set" ? "updated" : "created"} ${rel === "@" ? zone : rel + "." + zone} ${T} ${value} (TTL ${ttl}s)\n${C.dim("Resolvers that cached the old answer keep it until its TTL runs out.")}`);
        return 0;
      }
      case "rm": case "delete": { if (!z) return 1; const T = (type || "").toUpperCase(); const rel = name === "@" || name === zone ? "@" : name; const n0 = z.records.length; z.records = z.records.filter(r => !(r.name === rel && r.type === T && (!value || r.value === value))); x.print(`${head}\n${n0 - z.records.length} record(s) deleted`); return n0 === z.records.length ? 1 : 0; }
      default: x.print(`${head}\nusage:\n  dnsctl zones\n  dnsctl list <zone>\n  dnsctl add <zone> <A|CNAME|TXT> <name|@> <value> [--ttl 300]\n  dnsctl set <zone> <type> <name> <value>   (replace)\n  dnsctl rm <zone> <type> <name>`); return verb ? 1 : 0;
    }
  },
  openssl(x, a) {
    if (a[0] === "s_client") {
      const i = a.indexOf("-connect"); const [host, port] = (a[i + 1] || "").split(":"); const sni = a[a.indexOf("-servername") + 1] || host;
      const r = Net.resolve(x.w, x.h, host); if (r.err) { x.error(`BIO_lookup_ex: system lib\nconnect:errno=0`); return 1; }
      const c = Net.connect(x.w, x.h, r.ip, Number(port || 443)); if (c.err) { x.error(`40F7E1A1B07F0000:error:8000006F:system library:BIO_connect:Connection ${c.err === "refused" ? "refused" : "timed out"}\nconnect:errno=111`); return 1; }
      const t = Net.tlsFor(x.w, c, { host: sni, port: Number(port || 443) }); if (!t || !t.cert) { x.error("40F7E1A1B07F0000:error:0A000438:SSL routines:ssl3_read_bytes:tlsv1 alert internal error"); return 1; }
      const exp = Sim.now(x.w) > t.cert.na;
      x.print(`CONNECTED(00000003)\ndepth=0 CN = ${t.cert.cn}\n${exp ? "verify error:num=10:certificate has expired\n" : t.cert.trusted ? "verify return:1\n" : "verify error:num=20:unable to get local issuer certificate\n"}---\nCertificate chain\n 0 s:CN = ${t.cert.cn}\n   i:${t.cert.issuer.replace(/; /g, ", ").replace(/=/g, " = ")}\n---\nServer certificate\n${Sim.certPem(t.cert).trim()}\nsubject=CN = ${t.cert.cn}\nissuer=${t.cert.issuer.replace(/; /g, ", ")}\n---\nVerify return code: ${exp ? "10 (certificate has expired)" : t.cert.trusted ? "0 (ok)" : "20 (unable to get local issuer certificate)"}\n---`);
      return 0;
    }
    if (a[0] === "x509") {
      const ii = a.indexOf("-in"); const text = ii >= 0 ? FS.read(x.h, Sim.resolvePath(x.f, a[ii + 1])) : x.stdin;
      const cert = Sim.pemCert(text); if (!cert) { x.error("Could not read certificate from <stdin>\nUnable to load certificate"); return 1; }
      if (a.includes("-dates")) x.print(`notBefore=${Sim.certDate(cert.nb)}\nnotAfter=${Sim.certDate(cert.na)}`);
      if (a.includes("-subject")) x.print(`subject=CN = ${cert.cn}`);
      if (a.includes("-issuer")) x.print(`issuer=${cert.issuer.replace(/; /g, ", ")}`);
      if (a.includes("-enddate")) x.print(`notAfter=${Sim.certDate(cert.na)}`);
      if (a.includes("-checkend")) { const s = Number(a[a.indexOf("-checkend") + 1]); const ok = cert.na > Sim.now(x.w) + s * 1000; x.print(ok ? "Certificate will not expire" : "Certificate will expire"); return ok ? 0 : 1; }
      if (a.includes("-text")) x.print(`Certificate:\n    Data:\n        Serial Number: ${cert.serial}\n        Issuer: ${cert.issuer}\n        Validity\n            Not Before: ${Sim.certDate(cert.nb)}\n            Not After : ${Sim.certDate(cert.na)}\n        Subject: CN = ${cert.cn}\n        X509v3 Subject Alternative Name:\n            ${cert.sans.map(s => "DNS:" + s).join(", ")}`);
      return 0;
    }
    if (a[0] === "rand") { x.print(a.includes("-hex") ? Sim.hex(x.w, Number(a[a.length - 1]) * 2) : Sim.b64(x.w, Math.ceil(Number(a[a.length - 1]) * 4 / 3))); return 0; }
    x.print("OpenSSL 3.0.13 30 Jan 2024 (Library: OpenSSL 3.0.13 30 Jan 2024)\n" + C.dim("[sim] supported: openssl s_client -connect host:443, openssl x509 -noout -dates, openssl rand -hex 32")); return 0;
  }
});
const w_zone = (w, zone) => w.dns.zones[String(zone).replace(/\.$/, "")];
Sim.cmdAlias.nslookup = "host";
