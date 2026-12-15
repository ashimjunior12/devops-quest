/* ===================== Academy simulator: world setup =====================
   Missions can be played in any order, so each mission's setup calls these "ensure" helpers:
   they quietly create whatever the mission needs and leave alone anything the learner already built. */
const E = Sim.ensure;
const LAP = w => w.hosts.laptop;
E.home = w => { w.pending = null; w.sess.stack = [w.sess.stack[0]]; const f = w.sess.stack[0]; f.cwd = "/home/dev"; f.user = "dev"; };
E.cd = (w, dir) => { Sim.frame(w).cwd = dir; };
E.etcHosts = (w, h, name, ip) => { const t = FS.read(h, "/etc/hosts") || ""; if (!new RegExp(`\\s${name.replace(/\./g, "\\.")}(\\s|$)`, "m").test(t)) FS.append(h, "/etc/hosts", `${ip} ${name}\n`); };
E.devKey = w => {
  const lap = LAP(w); const p = "/home/dev/.ssh/id_ed25519";
  if (!FS.read(lap, p + ".pub")) { const x = Sim.ctx(w, { host: "laptop", user: "dev", cwd: "/home/dev", env: { HOME: "/home/dev" } }); Sim.sshKeyWrite(x, { type: "ed25519", comment: "dev@laptop", path: p }, ""); }
  return FS.read(lap, p + ".pub").trim();
};
E.authorize = (w, h, user, pub) => {
  pub = pub || E.devKey(w); const u = h.users[user]; if (!u) return;
  const ak = u.home + "/.ssh/authorized_keys";
  FS.mkdir(h, u.home + "/.ssh", { o: user, g: user, m: 0o700 });
  if (!(FS.read(h, ak) || "").includes(pub.split(" ")[1])) FS.append(h, ak, pub + "\n", { o: user, g: user, m: 0o600 });
};
E.known = (w, name, from = "laptop", user = "dev") => {
  const fh = w.hosts[from], dh = Object.values(w.hosts).find(h => h.name === name || h.ip === name); if (!dh) return;
  const home = fh.users[user].home, kh = home + "/.ssh/known_hosts", t = FS.read(fh, kh) || "";
  if (!t.split("\n").some(l => l.split(" ")[0].split(",").includes(name))) { FS.mkdir(fh, home + "/.ssh", { o: user, m: 0o700 }); FS.append(fh, kh, `${name},${dh.ip || dh.priv} ssh-ed25519 ${dh.hostKey}\n`, { o: user, g: user }); }
};
E.user = (w, h, name, o = {}) => { if (!h.users[name]) Sim.addUser(w, h, name, { groups: o.groups || [], pw: o.pw ?? null }); else if (o.groups) h.users[name].groups = [...new Set([...h.users[name].groups, ...o.groups])]; return h.users[name]; };
E.pkg = (w, h, name) => { if (h.pkgs[name]) return; h.pkgs[name] = true; Sim.pkgs[name] && Sim.pkgs[name].install && Sim.pkgs[name].install(w, h, { print() {} }); };
E.vm = (w, name, o) => {
  if (w.hosts[name]) return w.hosts[name];
  const h = Sim.mkHost(w, name, { ip: o.ip, priv: o.priv, provider: "nimbus", memMb: o.memMb || 1024, diskGb: o.diskGb || 25, rootPw: o.rootPw, label: o.label, tags: o.tags });
  h.vnet = o.vnet || "nimbus-fra1";
  Sim.sshd.install(w, h);
  E.pkg(w, h, "ufw"); E.pkg(w, h, "curl"); E.pkg(w, h, "dnsutils"); // Ubuntu Server ships dig (bind9-dnsutils)
  ["/usr/sbin/sshd", "/usr/sbin/cron"].forEach(b => FS.write(h, b, "ELF", { m: 0o755 }));
  Sim.spawn(w, h, { user: "root", cmd: "/usr/sbin/cron -f", mem: 0.2 });
  Sim.spawn(w, h, { user: "root", cmd: "/lib/systemd/systemd-journald", mem: 0.8 });
  Sim.jlog(w, h, "systemd", "Reached target multi-user.target - Multi-User System.");
  if (E.cron) E.cron(w, h); // Ubuntu servers run cron out of the box, so crontabs work on every server
  return h;
};
// saved worlds from older versions: bring their servers up to what new ones get
Sim.upgradeWorld = w => { Object.values(w.hosts || {}).forEach(h => { if (h.kind !== "laptop" && h.pkgs) h.pkgs.dnsutils = true; }); Sim.relink(w); return w; };
// Saving the world as JSON turns one shared object into two copies: a running database and its volume would drift apart,
// and the data would be gone after the next restart. After loading, join them again (the running process has the newest data).
Sim.relink = w => {
  for (const h of Object.values(w.hosts || {})) {
    for (const c of Object.values((h.docker && h.docker.ctrs) || {})) for (const p of c.procs || []) if (p.kind === "pg" && p.pg && p.pg.vol) {
      const v = Sim.db.vol(w, h, c) || (c.anonVol = c.anonVol || p.pg.vol); v.data = p.pg.vol.data; p.pg.vol = v;
    }
    if (h.redisData) for (const p of h.procs || []) if (p.kind === "redis" && p.store) h.redisData = p.store;
  }
  for (const c of Object.values((w.k8s && w.k8s.clusters) || {})) for (const p of K.list(c, "Pod", "*")) {
    const pr = p.status && p.status.proc; if (!pr || pr.kind !== "redis" || !pr.persisted) continue;
    const v = K.mountedVol(c, p, "/data"); if (v) v.redis = pr.store;
  }
};
// web1: a fresh VPS from the (fictional) provider Nimbus, exactly as their welcome email describes it
E.web1 = w => {
  const fresh = !w.hosts.web1;
  const h = E.vm(w, "web1", { ip: "203.0.113.10", priv: "10.0.0.10", rootPw: "kitten-rocket-42", label: "web1 (VPS)" });
  if (fresh) {
    E.etcHosts(w, LAP(w), "web1", "203.0.113.10");
    FS.write(LAP(w), "/home/dev/nimbus-welcome.txt", "Welcome to Nimbus Cloud!\n\nYour new server is ready.\n  Name:      web1\n  Region:    fra1\n  Public IP: 203.0.113.10\n  Image:     Ubuntu 24.04 LTS\n  Login:     root\n  Password:  kitten-rocket-42\n\nPlease change this password or, better, switch to SSH keys.\n", { o: "dev" });
  }
  return h;
};
E.deployUser = (w, h) => { E.user(w, h, "deploy", { groups: ["sudo"] }); E.authorize(w, h, "deploy"); E.known(w, h.name); return h; };
E.catshopCode = (w, h, dir = "/opt/catshop") => { if (!FS.get(h, dir + "/server.js")) for (const [p, c] of Object.entries(Sim.catshopFiles())) FS.write(h, `${dir}/${p}`, c, { o: "deploy", g: "deploy" }); };
E.catshopUnit = (w, h, o = {}) => {
  E.pkg(w, h, "nodejs"); E.user(w, h, "deploy", { groups: ["sudo"] }); E.catshopCode(w, h);
  const env = [`PORT=3000`, ...(o.host ? [`HOST=${o.host}`] : []), ...(o.version ? [`APP_VERSION=${o.version}`] : []), ...(o.extraEnv || [])];
  if (!FS.read(h, "/etc/systemd/system/catshop.service") || o.force) FS.write(h, "/etc/systemd/system/catshop.service", `[Unit]\nDescription=CatShop web app\nAfter=network.target\n\n[Service]\nUser=deploy\nWorkingDirectory=/opt/catshop\nExecStart=/usr/bin/node /opt/catshop/server.js\n${env.map(e => "Environment=" + e).join("\n")}\nRestart=always\n\n[Install]\nWantedBy=multi-user.target\n`);
  const u = Sim.systemd.unit(h, "catshop"); const t = FS.read(h, "/etc/systemd/system/catshop.service"); u.loaded = Sim.hash(t); u.loadedText = t; u.enabled = true;
  if (u.active !== "active" || o.force) { Sim.systemd.stop(w, h, "catshop"); Sim.systemd.start(w, h, "catshop"); }
  return h;
};
E.zone = w => { if (!w.dns.zones["catshop.example"]) w.dns.zones["catshop.example"] = { records: [{ name: "@", type: "NS", ttl: 86400, value: "ns1.simdns.example." }, { name: "@", type: "NS", ttl: 86400, value: "ns2.simdns.example." }] }; return w.dns.zones["catshop.example"]; };
E.record = (w, name, type, value, ttl = 300) => { const z = E.zone(w); if (!z.records.some(r => r.name === name && r.type === type)) z.records.push({ name, type, ttl, value }); };
E.fwOpen = (w, h, ports) => { if (!h.ufw.on) return; for (const p of ports) if (!Sim.fw.allows(h, p, "198.51.100.7")) h.ufw.rules.push({ action: "allow", ports: [String(p)], label: `${p}/tcp`, from: "any" }); };
E.nginxSite = (w, h, name, text) => {
  E.pkg(w, h, "nginx");
  FS.write(h, `/etc/nginx/sites-available/${name}`, text); FS.link(h, `/etc/nginx/sites-enabled/${name}`, `/etc/nginx/sites-available/${name}`);
  if (h.units.nginx.active === "active") Sim.reloaders.nginx(w, h); else Sim.systemd.start(w, h, "nginx");
};
// the Docker project on the laptop
E.dockerfile = (w, text) => { const lap = LAP(w); if (!FS.read(lap, "/home/dev/catshop/Dockerfile")) FS.write(lap, "/home/dev/catshop/Dockerfile", text || "FROM node:22\nWORKDIR /app\nCOPY . .\nEXPOSE 3000\nCMD [\"node\", \"server.js\"]\n", { o: "dev" }); };
E.composeStack = w => {
  const lap = LAP(w);
  E.dockerfile(w, "FROM node:22-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci --omit=dev\nCOPY . .\nUSER node\nEXPOSE 3000\nHEALTHCHECK --interval=10s CMD wget -qO- http://localhost:3000/health || exit 1\nCMD [\"node\", \"server.js\"]\n");
  if (!FS.read(lap, "/home/dev/catshop/compose.yaml")) FS.write(lap, "/home/dev/catshop/compose.yaml", Sim.composeExample, { o: "dev" });
  const d = lap.docker; const up = Object.values(d.ctrs).filter(c => c.project === "catshop" && c.state === "running");
  if (up.length < 2) { const x = Sim.ctx(w, { host: "laptop", user: "dev", cwd: "/home/dev/catshop", env: { HOME: "/home/dev" } }); Sim.docker.compose(x, ["up", "-d"]); }
  // make sure the app has run its migration (creates + seeds the orders table)
  Net.request(w, lap, "http://localhost:8080/api/orders", { inner: true });
};
Sim.composeExample = `services:
  web:
    build: .
    ports:
      - "8080:3000"
    environment:
      DATABASE_URL: postgres://postgres:meow@db:5432/catshop
    depends_on:
      db:
        condition: service_healthy
  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_PASSWORD: meow
      POSTGRES_DB: catshop
    volumes:
      - dbdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      retries: 5

volumes:
  dbdata:
`;
// mark when services stop (missions use it: "keep serving while app2 is down")
Sim.onStop = (w, h, unit) => { w.flags[`stop:${h.name}:${unit}`] = w.tick; };

/* ---------- simulator shortcuts ---------- */
Object.assign(Sim.cmds, {
  // [sim] The provider's web console: a root shell that doesn't need the network (for when you lock yourself out)
  nimbus(x, a) {
    const [verb, name] = a; const head = C.dim("[sim] Nimbus Cloud dashboard, as a command (real providers have a web console like this)");
    if (verb === "list" || verb === "ls") { x.print(head + "\n" + Sim.table([["NAME", "STATUS", "PUBLIC IP", "PRIVATE IP", "SIZE"], ...Object.values(x.w.hosts).filter(h => h.provider === "nimbus").map(h => [h.name, h.up === false ? "off" : "running", h.ip || "-", h.priv || "-", `${h.cpus} vCPU / ${Math.round(h.mem.total / GB) || 1} GB`])])); return 0; }
    if (verb === "console") {
      const h = x.w.hosts[name]; if (!h || h.provider !== "nimbus") { x.error(`nimbus: no server named ${name}`); return 1; }
      x.print(`${head}\nOpening the out-of-band console for ${name}... (this bypasses SSH and the firewall)`);
      x.w.sess.stack.push({ host: name, user: "root", cwd: "/root", env: { HOME: "/root", USER: "root", PATH: "/usr/sbin:/usr/bin:/sbin:/bin" }, ssh: true, sshName: name + " (console)" });
      return 0;
    }
    if (verb === "reboot") { const h = x.w.hosts[name]; if (!h) return 1; x.print(head + `\nRebooting ${name}...`); Sim.reboot(x.w, h); return 0; }
    x.print(head + "\nusage:\n  nimbus list\n  nimbus console <server>   root shell without SSH (for lock-outs)\n  nimbus reboot <server>"); return verb ? 1 : 0;
  },
  // [sim] Break things on purpose (game days, load-balancer drills)
  chaos(x, a) {
    const [verb, target, arg] = a; const head = C.dim("[sim] chaos: break things on purpose to practise");
    const h = x.w.hosts[target];
    if (verb === "stop" && h) { Sim.systemd.stop(x.w, h, arg || "catshop"); x.print(`${head}\nstopped ${arg || "catshop"} on ${target}`); return 0; }
    if (verb === "start" && h) { const r = Sim.systemd.start(x.w, h, arg || "catshop"); x.print(`${head}\n${r.err || "started " + (arg || "catshop") + " on " + target}`); return r.err ? 1 : 0; }
    if (verb === "poweroff" && h) { h.up = false; x.print(`${head}\n${target} is powered off`); return 0; }
    if (verb === "poweron" && h) { Sim.reboot(x.w, h); x.print(`${head}\n${target} is booting`); return 0; }
    if (Sim.chaosExtra && Sim.chaosExtra[verb]) return Sim.chaosExtra[verb](x, a.slice(1), head);
    x.print(`${head}\nusage:\n  chaos stop <host> [service]     stop a service\n  chaos start <host> [service]\n  chaos poweroff <host>           pull the plug\n  chaos poweron <host>${Sim.chaosExtra ? "\n" + Object.values(Sim.chaosHelp || {}).join("\n") : ""}`); return verb ? 1 : 0;
  }
});
Sim.reboot = (w, h) => {
  h.up = true;
  h.procs = h.procs.filter(p => !p.unit && !p.ctr);
  for (const [n, u] of Object.entries(h.units)) { if (n === "docker") continue; u.active = "inactive"; if (u.enabled) Sim.systemd.start(w, h, n); }
  if (h.docker) for (const c of Object.values(h.docker.ctrs)) { if (c.state === "running") { c.state = "exited"; c.exitCode = 0; } if (c.restart === "always" || c.restart === "unless-stopped" && !c.stoppedByUser) Sim.docker.start(w, h, c); }
  Sim.jlog(w, h, "systemd", "Reached target multi-user.target - Multi-User System.");
};
Sim.cmds.reboot = (x) => { if (!x.root) Sim.die(1, "Call to Reboot failed: Interactive authentication required."); const h = x.h; x.print("Broadcast message from root: The system will reboot now!"); while (Sim.frame(x.w).host === h.name && x.w.sess.stack.length > 1) x.w.sess.stack.pop(); x.print(`Connection to ${h.name} closed by remote host.`); Sim.reboot(x.w, h); };

/* ---------- traffic recorder (feeds the Metrics view; Stage 9 builds Prometheus on top) ---------- */
Sim.obs = Sim.obs || {};
Sim.obs.http = (w, req, r) => {
  const o = (w.traffic = w.traffic || { pts: [] }); let p = o.pts[o.pts.length - 1];
  if (!p || p.t !== w.tick) { p = { t: w.tick, req: 0, err: 0, ms: [] }; o.pts.push(p); if (o.pts.length > 120) o.pts.shift(); }
  p.req++; if (r.status >= 500) p.err++; p.ms.push(6 + Sim.int(w, 0, 20) + (r.status >= 500 ? 30 : 0));
};
Sim.obs.series = w => {
  const o = w.traffic; if (!o || !o.pts.length) return { points: [] };
  const pts = []; for (let t = Math.max(o.pts[0].t, w.tick - 59); t <= w.tick; t++) { const p = o.pts.find(q => q.t === t); pts.push({ t, req: p ? p.req : 0, err: p ? p.err : 0 }); }
  const all = o.pts.slice(-20).flatMap(p => p.ms).sort((a, b) => a - b);
  return { points: pts, p95: all.length ? all[Math.floor(all.length * 0.95) - (all.length > 1 ? 1 : 0)] : null };
};
