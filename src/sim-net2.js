/* ===================== Academy simulator: networking and containers, deeper =====================
   Slow endpoints (so proxies can time out), an app that depends on Redis, the Redis image and redis-cli,
   docker network connect/disconnect/inspect, ipcalc, and ufw insert / status numbered. */

/* ---------- the app: slow paths and a Redis dependency ---------- */
Sim.apps.depCheck = (w, h, url) => {
  const m = String(url).match(/^redis:\/\/(?:[^@/]*@)?([^:/]+)(?::(\d+))?/); if (!m) return { ok: false, err: `Invalid URL: ${url}` };
  const host = m[1], port = Number(m[2] || 6379);
  const r = Net.resolve(w, h, host); if (r.err) return { ok: false, err: `getaddrinfo ENOTFOUND ${host}` };
  const c = Net.connect(w, h, r.ip, port);
  if (c.err) return { ok: false, err: c.err === "refused" ? `connect ECONNREFUSED ${r.ip}:${port}` : `connect ETIMEDOUT ${r.ip}:${port}` };
  if (!c.listener || c.listener.kind !== "redis") return { ok: false, err: `Protocol error, got "H" as reply type byte` };
  return { ok: true };
};
{
  const app0 = Net.handlers.app;
  Net.handlers.app = (w, h, p, req) => {
    const a = p.app, path = req.path.split("?")[0], env = a.env || {};
    if ((path === "/health" || path === "/healthz") && env.REDIS_URL) {
      const dep = Sim.apps.depCheck(w, h, env.REDIS_URL);
      if (!dep.ok) { p.reqs = (p.reqs || 0) + 1; Sim.appLog && Sim.appLog(w, h, p, "error", "redis connection failed", { err: dep.err }); return Net.resp(503, JSON.stringify({ status: "fail", redis: dep.err }), "application/json"); }
      const r = app0(w, h, p, req); try { const j = JSON.parse(r.body); j.redis = "up"; r.body = JSON.stringify(j); } catch (e) { /* not JSON */ }
      return r;
    }
    const slow = a.slowPaths && Object.entries(a.slowPaths).find(([k]) => path.startsWith(k));
    if (slow) { p.reqs = (p.reqs || 0) + 1; Sim.appLog && Sim.appLog(w, h, p, "info", "request", { method: req.method, path, status: 200, ms: slow[1] }); return { ...Net.resp(200, JSON.stringify({ report: path.split("/").pop(), rows: 18234, took_ms: slow[1] }), "application/json"), ms: slow[1] }; }
    return app0(w, h, p, req);
  };
}

/* ---------- Redis: an image, the server, and redis-cli ---------- */
Object.assign(Sim.docker.bases, {
  "redis:7-alpine": { size: 41, distro: "alpine", users: ["root", "redis"], tools: ["sh", "redis-cli", "wget"], vulns: [0, 0, 1, 2], digest: "r7a1", kind: "redis", expose: [6379] },
  "redis:7": { size: 117, distro: "debian", users: ["root", "redis"], tools: ["sh", "bash", "redis-cli"], vulns: [0, 2, 9, 20], digest: "r7d1", kind: "redis", expose: [6379] },
  redis: { alias: "redis:7-alpine" }, "redis:alpine": { alias: "redis:7-alpine" }
});
{
  const mp0 = Sim.docker.mainProc;
  Sim.docker.mainProc = (w, h, c, img) => (img.kind === "redis" && !c.cmdOverride) ? { proc: { cmd: "redis-server *:6379", kind: "redis", user: "redis", listen: [{ port: 6379, addr: "0.0.0.0" }], store: {} }, logs: ["1:C 02 Dec 2026 09:00:00.000 * oO0OoO0OoO0Oo Redis is starting oO0OoO0OoO0Oo", "1:M 02 Dec 2026 09:00:00.001 * Server initialized", "1:M 02 Dec 2026 09:00:00.001 * Ready to accept connections tcp"] } : mp0(w, h, c, img);
}
Net.handlers.redis = () => ({ err: "curl: (52) Empty reply from server", code: 52 });
Sim.ctrCmds.push("redis-cli");
Sim.needPkg["redis-cli"] = "redis-tools";
Sim.pkgs["redis-tools"] = Sim.pkgs["redis-tools"] || { v: "5:7.0.15-1build2", size: "1,180 kB", install: () => {} };
Sim.pkgs.ipcalc = Sim.pkgs.ipcalc || { v: "0.51-1", size: "28.9 kB", install: () => {} };
Sim.needPkg.ipcalc = "ipcalc";
Sim.cmds["redis-cli"] = (x, a) => {
  if (x.h.kind === "ctr" && !(x.h.tools || []).includes("redis-cli")) { x.error("sh: redis-cli: not found"); return 127; }
  let host = "127.0.0.1", port = 6379; const rest = [];
  for (let i = 0; i < a.length; i++) { if (a[i] === "-h") host = a[++i]; else if (a[i] === "-p") port = Number(a[++i]); else if (a[i] === "-u") { const m = String(a[++i]).match(/^redis:\/\/([^:/]+)(?::(\d+))?/); if (m) { host = m[1]; port = Number(m[2] || 6379); } } else rest.push(a[i]); }
  const r = Net.resolve(x.w, x.h, host);
  const fail = msg => { x.error(`Could not connect to Redis at ${host}:${port}: ${msg}`); return 1; };
  if (r.err) return fail("Name or service not known");
  const c = Net.connect(x.w, x.h, r.ip, port); if (c.err) { if (c.err === "timeout") Sim.tick(x.w, 3); return fail(c.err === "refused" ? "Connection refused" : "Connection timed out"); }
  if (!c.listener || c.listener.kind !== "redis") { x.error("Error: Protocol error, got \"H\" as reply type byte"); return 1; }
  const st = c.listener.proc.store = c.listener.proc.store || {};
  if (!rest.length) { x.print(C.dim(`[sim] connected to ${host}:${port}. Run one command at a time: redis-cli -h ${host} ping`)); return 0; }
  const [cmd, ...args] = rest; const k = String(cmd).toLowerCase();
  if (k === "ping") x.print("PONG"); else if (k === "set") { st[args[0]] = args.slice(1).join(" "); x.print("OK"); } else if (k === "get") x.print(st[args[0]] !== undefined ? `"${st[args[0]]}"` : "(nil)");
  else if (k === "dbsize") x.print(`(integer) ${Object.keys(st).length}`); else if (k === "keys") { const ks = Object.keys(st); x.print(ks.length ? ks.map((q, i) => `${i + 1}) "${q}"`).join("\n") : "(empty array)"); }
  else if (k === "info") x.print("# Server\nredis_version:7.4.1\nredis_mode:standalone\ntcp_port:6379\n\n# Clients\nconnected_clients:1\n\n# Memory\nused_memory_human:1.02M");
  else { x.error(`(error) ERR unknown command '${cmd}', with args beginning with: ${args.map(v => `'${v}'`).join(" ")}`); return 1; }
  return 0;
};

/* ---------- docker network connect / disconnect / inspect ---------- */
{
  const dk0 = Sim.cmds.docker;
  Sim.cmds.docker = (x, a) => {
    if (a[0] !== "network" || !["connect", "disconnect", "inspect"].includes(a[1])) return dk0(x, a);
    const d = Sim.docker.init(x.w, x.h); const ops = a.slice(2).filter(s => !s.startsWith("--")); const alias = a.includes("--alias") ? a[a.indexOf("--alias") + 1] : null;
    const net = d.nets[ops[0]]; if (!net) { x.error(`Error response from daemon: network ${ops[0]} not found`); return 1; }
    if (a[1] === "inspect") {
      const members = Object.values(d.ctrs).filter(c => (c.nets || []).includes(net.name));
      x.print(JSON.stringify([{ Name: net.name, Driver: net.name === "host" ? "host" : "bridge", IPAM: { Config: [{ Subnet: `${net.subnet}.0/16`, Gateway: `${net.subnet}.1` }] }, Containers: Object.fromEntries(members.map(c => [c.id, { Name: c.cname, IPv4Address: `${(c.ips || {})[net.name]}/16` }])), Options: net.builtin ? { "com.docker.network.bridge.default_bridge": "true" } : {} }], null, 4));
      return 0;
    }
    const cref = ops[1]; const c = Object.values(d.ctrs).find(q => q.cname === cref || q.id.startsWith(cref || "-"));
    if (!c) { x.error(`Error response from daemon: No such container: ${cref}`); return 1; }
    c.nets = c.nets || []; c.ips = c.ips || {};
    if (a[1] === "connect") {
      if (c.nets.includes(net.name)) { x.error(`Error response from daemon: endpoint with name ${c.cname} already exists in network ${net.name}`); return 1; }
      c.nets.push(net.name); c.ips[net.name] = Sim.docker.alloc(d, net.name); if (alias) (c.aliases = c.aliases || []).push(alias); return 0;
    }
    if (!c.nets.includes(net.name)) { x.error(`Error response from daemon: container ${c.id.slice(0, 12)} is not connected to network ${net.name}`); return 1; }
    c.nets = c.nets.filter(n => n !== net.name); delete c.ips[net.name]; if (c.ip && !Object.values(c.ips).includes(c.ip)) c.ip = Object.values(c.ips)[0] || null; return 0;
  };
}

/* ---------- ipcalc ---------- */
Sim.cidr = {
  toInt: ip => ip.split(".").reduce((t, o) => t * 256 + Number(o), 0),
  toIp: n => [24, 16, 8, 0].map(s => Math.floor(n / Math.pow(2, s)) % 256).join("."),
  parse(s) { const m = String(s).match(/^(\d+\.\d+\.\d+\.\d+)(?:\/(\d+))?(?:\s+(\d+\.\d+\.\d+\.\d+))?$/); if (!m) return null; let bits = m[2] != null ? Number(m[2]) : 24; if (m[3]) bits = Sim.cidr.toInt(m[3]).toString(2).replace(/0+$/, "").length; if (bits > 32 || m[1].split(".").some(o => Number(o) > 255)) return null; const ip = Sim.cidr.toInt(m[1]); const size = Math.pow(2, 32 - bits); const net = Math.floor(ip / size) * size; return { ip, bits, net, bcast: net + size - 1, size }; }
};
Sim.cmds.ipcalc = (x, a) => {
  const arg = a.filter(s => !s.startsWith("-")).join(" "); const c = Sim.cidr.parse(arg);
  if (!c) { x.error(`INVALID ADDRESS: ${arg || "(none)"}\nUsage: ipcalc [options] <ADDRESS>[[/]<NETMASK>] [NETMASK]`); return 1; }
  const bin = n => Sim.cidr.toIp(n).split(".").map(o => Number(o).toString(2).padStart(8, "0")).join(".");
  const mask = c.bits === 0 ? 0 : (Math.pow(2, 32) - Math.pow(2, 32 - c.bits));
  const row = (k, v, n, color) => `${(k + ":").padEnd(11)}${v.padEnd(21)}${color ? color(bin(n)) : bin(n)}`;
  const first = Sim.cidr.toIp(c.ip).split(".")[0]; const cls = Number(first) < 128 ? "A" : Number(first) < 192 ? "B" : "C";
  const priv = Net.isPrivate(Sim.cidr.toIp(c.net)) ? ", Private Internet" : "";
  x.print([row("Address", Sim.cidr.toIp(c.ip), c.ip, C.blue), row("Netmask", `${Sim.cidr.toIp(mask)} = ${c.bits}`, mask, C.red), row("Wildcard", Sim.cidr.toIp(Math.pow(2, 32) - 1 - mask), Math.pow(2, 32) - 1 - mask), "=>",
    row("Network", `${Sim.cidr.toIp(c.net)}/${c.bits}`, c.net, C.blue), row("HostMin", Sim.cidr.toIp(c.size > 2 ? c.net + 1 : c.net), c.size > 2 ? c.net + 1 : c.net, C.blue), row("HostMax", Sim.cidr.toIp(c.size > 2 ? c.bcast - 1 : c.bcast), c.size > 2 ? c.bcast - 1 : c.bcast, C.blue), row("Broadcast", Sim.cidr.toIp(c.bcast), c.bcast, C.blue),
    `${"Hosts/Net:".padEnd(11)}${String(c.size > 2 ? c.size - 2 : c.size).padEnd(21)}${C.dim(`Class ${cls}${priv}`)}`].join("\n"));
  return 0;
};
Sim.man.ipcalc = "ipcalc - calculate IP network settings\n\n  ipcalc 10.0.1.0/24     network, first and last host, broadcast, how many hosts\n  ipcalc 10.0.1.37/26    which /26 block an address is in\n\nA /N prefix keeps the first N bits as the network part: /24 = 256 addresses (254 usable),\n/16 = 65,536, /32 = exactly one address.";

/* ---------- ufw: insert, status numbered, and change tracking ---------- */
{
  const ufw0 = Sim.cmds.ufw;
  Sim.cmds.ufw = (x, a) => {
    const h = x.h;
    if (a[0] === "status" && a[1] === "numbered") {
      if (!x.root) Sim.die(1, "ERROR: You need to be root to run this script");
      if (!h.ufw.on) { x.print("Status: inactive"); return 0; }
      x.print("Status: active\n\n" + Sim.table([["     To", "Action", "From"], ["     --", "------", "----"], ...h.ufw.rules.map((r, i) => [`[${String(i + 1).padStart(2)}] ${r.label}`, r.action.toUpperCase() + " IN", r.from === "any" ? "Anywhere" : r.from])], 3));
      return 0;
    }
    if (a[0] === "insert") {
      const n = Number(a[1]); if (!n) { x.error("ERROR: Invalid position"); return 1; }
      const before = h.ufw.rules.length; const code = ufw0(x, a.slice(2));
      if (code === 0 && h.ufw.rules.length > before) { const r = h.ufw.rules.pop(); h.ufw.rules.splice(Math.min(n - 1, h.ufw.rules.length), 0, r); x.w.flags[`ufw:${h.name}`] = x.w.tick; }
      return code;
    }
    const before = JSON.stringify(h.ufw.rules) + h.ufw.on; const code = ufw0(x, a);
    if (JSON.stringify(h.ufw.rules) + h.ufw.on !== before) x.w.flags[`ufw:${h.name}`] = x.w.tick;
    return code;
  };
}

/* ---------- container IPs are only unique per Docker host: look in the caller's own host first ---------- */
{
  const conn0 = Net.connect;
  Net.connect = (w, from, ip, port) => { const prev = Net._preferDocker; Net._preferDocker = from && from.kind === "ctr" ? from.dockerHost : from && from.docker ? from.name : null; try { return conn0(w, from, ip, port); } finally { Net._preferDocker = prev; } };
  Net.finders.unshift((w, ip) => { const hn = Net._preferDocker; const h = hn && w.hosts[hn]; if (!h || !h.docker) return null; for (const c of Object.values(h.docker.ctrs)) if (c.state === "running" && Object.values(c.ips || {}).includes(ip)) return { kind: "ctr", host: c, id: Sim.mapId(w, c) }; return null; });
}
