/* ===================== Academy simulator: core =====================
   The whole simulated world is one JSON object (w). Every engine function is a pure-ish function over it:
   no DOM, no Math.random, no Date.now. Randomness comes from a seeded RNG stored in w.rng, time from w.tick.
   The UI (academy.js) is a thin layer on top; tests (tests/academy.test.js) drive the same functions in Node. */
const Sim = { cmds: {}, cont: {}, tickers: [], timers: {}, missions: [], stages: [], ensure: {}, man: {}, vfiles: {}, shortcuts: {} };
const SIM_BASE = Date.UTC(2026, 11, 2, 9, 0, 0);
const SIM_TICK_MS = 2000;
const GB = 1024 ** 3, MB = 1024 ** 2;

/* ---------- deterministic randomness + clock ---------- */
Sim.rand = w => { let t = (w.rng = (w.rng + 0x6D2B79F5) | 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
Sim.int = (w, a, b) => a + Math.floor(Sim.rand(w) * (b - a + 1));
Sim.pick = (w, a) => a[Math.floor(Sim.rand(w) * a.length)];
Sim.hex = (w, n) => { let s = ""; while (s.length < n) s += Math.floor(Sim.rand(w) * 16).toString(16); return s; };
Sim.b64 = (w, n) => { const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"; let s = ""; while (s.length < n) s += A[Math.floor(Sim.rand(w) * 64)]; return s; };
Sim.now = w => SIM_BASE + w.tick * SIM_TICK_MS;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const p2 = n => String(n).padStart(2, "0");
Sim.fmtTime = ms => { const d = new Date(ms); return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}`; };
Sim.fmtSyslog = ms => { const d = new Date(ms); return `${MON[d.getUTCMonth()]} ${p2(d.getUTCDate())} ${Sim.fmtTime(ms)}`; };
Sim.fmtDate = ms => { const d = new Date(ms); return `${DAYS[d.getUTCDay()]} ${MON[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2)} ${Sim.fmtTime(ms)} UTC ${d.getUTCFullYear()}`; };
Sim.iso = ms => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");
Sim.ago = (w, t) => { const s = Math.max(0, Math.round((Sim.now(w) - (SIM_BASE + t * SIM_TICK_MS)) / 1000)); return s < 60 ? s + "s" : s < 3600 ? Math.floor(s / 60) + "m" + (s < 600 && s % 60 ? s % 60 + "s" : "") : Math.floor(s / 3600) + "h"; };

/* ---------- colors (ANSI; the UI turns them into spans, tests strip them) ---------- */
const ansi = n => s => `\x1b[${n}m${s}\x1b[0m`;
const C = { red: ansi(31), green: ansi(32), yellow: ansi(33), blue: ansi(34), mag: ansi(35), cyan: ansi(36), bold: ansi(1), dim: ansi(2), gray: ansi(90) };
Sim.strip = s => String(s).replace(/\x1b\[[0-9;]*m/g, "");
const pad = (s, n) => { s = String(s); const v = Sim.strip(s).length; return v >= n ? s + " " : s + " ".repeat(n - v); };
Sim.table = (rows, gap = 3) => {
  const wd = []; rows.forEach(r => r.forEach((c, i) => (wd[i] = Math.max(wd[i] || 0, Sim.strip(String(c)).length))));
  return rows.map(r => r.map((c, i) => (i === r.length - 1 ? String(c) : pad(c, wd[i] + gap - 1))).join("").replace(/\s+$/, "")).join("\n");
};
Sim.human = b => b >= GB ? (b / GB).toFixed(b >= 10 * GB ? 0 : 1) + "G" : b >= MB ? Math.round(b / MB) + "M" : b >= 1024 ? Math.round(b / 1024) + "K" : String(b);
Sim.hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16).padStart(8, "0"); };

/* ---------- paths + filesystem ----------
   host.fs is a flat map: "/etc/hosts" -> { t: "f"|"d"|"l", c: content, m: mode, o: owner, g: group, sz?: size, to?: link target } */
Sim.norm = p => { const out = []; for (const s of String(p).split("/")) { if (!s || s === ".") continue; if (s === "..") out.pop(); else out.push(s); } return "/" + out.join("/"); };
Sim.dirname = p => { const n = Sim.norm(p); return n === "/" ? "/" : n.slice(0, n.lastIndexOf("/")) || "/"; };
Sim.basename = p => Sim.norm(p).split("/").pop();
const FS = Sim.fs = {
  resolve(h, p) { let n = h.fs[p], g = 0; while (n && n.t === "l" && g++ < 8) { p = n.to.startsWith("/") ? Sim.norm(n.to) : Sim.norm(Sim.dirname(p) + "/" + n.to); n = h.fs[p]; } return p; },
  get(h, p, follow = true) { if (!follow) return h.fs[p]; return h.fs[FS.resolve(h, p)]; },
  isDir(h, p) { const n = FS.get(h, p); return !!n && n.t === "d"; },
  read(h, p) { const n = FS.get(h, p); return n && n.t === "f" ? n.c : null; },
  mkdir(h, p, o = {}) {
    p = Sim.norm(p); if (p === "/") return;
    if (!h.fs[Sim.dirname(p)]) FS.mkdir(h, Sim.dirname(p), o);
    if (!h.fs[p]) h.fs[p] = { t: "d", m: o.m ?? 0o755, o: o.o || "root", g: o.g || o.o || "root" };
  },
  write(h, p, c, o = {}) {
    p = FS.resolve(h, Sim.norm(p)); FS.mkdir(h, Sim.dirname(p), { o: o.o, g: o.g });
    const prev = h.fs[p];
    h.fs[p] = { t: "f", c: String(c), m: o.m ?? prev?.m ?? 0o644, o: o.o || prev?.o || "root", g: o.g || prev?.g || o.o || "root" };
    if (o.sz) h.fs[p].sz = o.sz;
    return h.fs[p];
  },
  append(h, p, c, o) { const old = FS.read(h, p); return FS.write(h, p, (old || "") + c, o); },
  link(h, p, to) { FS.mkdir(h, Sim.dirname(p)); h.fs[Sim.norm(p)] = { t: "l", to, m: 0o777, o: "root", g: "root" }; },
  ls(h, dir) { dir = FS.resolve(h, Sim.norm(dir)); const pre = dir === "/" ? "/" : dir + "/"; const out = []; for (const k in h.fs) if (k !== dir && k.startsWith(pre) && !k.slice(pre.length).includes("/")) out.push(k.slice(pre.length)); return out.sort(); },
  rm(h, p) { p = Sim.norm(p); const pre = p + "/"; for (const k of Object.keys(h.fs)) if (k === p || k.startsWith(pre)) delete h.fs[k]; },
  size(h, p) { const n = h.fs[p]; return !n ? 0 : n.t === "d" ? 4096 : n.sz ?? (n.c || "").length; },
  du(h, p) { p = Sim.norm(p); const pre = p === "/" ? "/" : p + "/"; let t = 0; for (const k in h.fs) if (k === p || k.startsWith(pre)) t += FS.size(h, k); return t; },
  can(h, user, p, bit) { // bit: 4 read, 2 write, 1 exec
    if (user === "root") return bit !== 1 || (FS.get(h, p)?.m & 0o111) || FS.isDir(h, p);
    const n = FS.get(h, p); if (!n) return false;
    const u = h.users[user] || { groups: [] };
    const shift = n.o === user ? 6 : (u.groups || []).includes(n.g) || n.g === user ? 3 : 0;
    return !!((n.m >> shift) & bit);
  }
};
Sim.modeStr = n => (n.t === "d" ? "d" : n.t === "l" ? "l" : "-") + [6, 3, 0].map(s => { const sp = s === 6 ? n.m & 0o4000 : s === 3 ? n.m & 0o2000 : n.m & 0o1000, x = (n.m >> s) & 1; return ((n.m >> s) & 4 ? "r" : "-") + ((n.m >> s) & 2 ? "w" : "-") + (sp ? (s === 0 ? (x ? "t" : "T") : (x ? "s" : "S")) : x ? "x" : "-"); }).join("");

/* ---------- hosts ---------- */
Sim.host = (w, name) => w.hosts[name] || null;
Sim.mkHost = (w, name, o = {}) => {
  const h = w.hosts[name] = {
    name, kind: o.kind || "vm", ip: o.ip || null, priv: o.priv || null, os: o.os || "Ubuntu 24.04.1 LTS", up: true,
    users: {}, fs: {}, procs: [], pid: 400 + Sim.int(w, 0, 300), units: {}, pkgs: {}, ufw: { on: false, rules: [], in: "deny" },
    journal: [], disk: { total: (o.diskGb || 25) * GB, base: 3.2 * GB }, mem: { total: (o.memMb || 1024) * MB, base: 210 * MB },
    hostKey: Sim.b64(w, 43), docker: null, provider: o.provider || null, env: {}, cpus: o.cpus || 1, label: o.label || name, tags: o.tags || []
  };
  for (const d of ["/bin", "/etc", "/home", "/opt", "/root", "/srv", "/tmp", "/usr/bin", "/var/log", "/var/lib", "/etc/systemd/system", "/etc/ssh"]) FS.mkdir(h, d);
  h.fs["/tmp"].m = 0o1777; h.fs["/root"].m = 0o700;
  FS.write(h, "/etc/hostname", name + "\n");
  FS.write(h, "/etc/hosts", `127.0.0.1 localhost\n127.0.1.1 ${name}\n`);
  FS.write(h, "/etc/os-release", `PRETTY_NAME="${h.os}"\nNAME="Ubuntu"\nVERSION_ID="24.04"\nID=ubuntu\n`);
  Sim.addUser(w, h, "root", { uid: 0, home: "/root", pw: o.rootPw || null });
  Sim.spawn(w, h, { user: "root", cmd: "/sbin/init", cpu: 0, mem: 0.6, pid: 1 });
  return h;
};
Sim.addUser = (w, h, name, o = {}) => {
  const uid = o.uid ?? 1000 + Object.values(h.users).filter(u => u.uid >= 1000).length;
  const home = o.home || "/home/" + name;
  h.users[name] = { uid, home, shell: o.shell || "/bin/bash", groups: o.groups || [], pw: o.pw ?? null };
  if (!o.noHome) { FS.mkdir(h, home, { o: name, g: name, m: name === "root" ? 0o700 : 0o750 }); h.fs[home].o = name; h.fs[home].g = name; FS.write(h, home + "/.bashrc", "# ~/.bashrc\nexport PATH=$PATH:~/.local/bin\n", { o: name }); }
  return h.users[name];
};
Sim.spawn = (w, h, p) => { const proc = { pid: p.pid || ++h.pid, user: "root", cpu: 0, mem: 0.3, start: w.tick, listen: [], ...p }; h.procs.push(proc); return proc; };
Sim.kill = (w, h, pid) => { h.procs = h.procs.filter(p => p.pid !== pid); };
Sim.jlog = (w, h, unit, msg, prio = 6) => {
  h.journal.push({ t: w.tick, unit, msg, prio });
  if (h.journal.length > 400) h.journal.splice(0, h.journal.length - 400);
};
Sim.diskUsed = h => h.disk.base + Object.keys(h.fs).reduce((t, k) => t + (h.fs[k].sz || 0), 0) + (h.docker ? Object.values(h.docker.images).reduce((t, i) => t + (i.size || 0) * MB, 0) : 0);
Sim.memUsed = h => h.mem.base + h.procs.reduce((t, p) => t + (p.rss || p.mem * h.mem.total / 100), 0);

/* ---------- the world ---------- */
const CATSHOP_SERVER = `// CatShop: a tiny web shop (Node.js 22, zero dependencies)
const http = require("node:http");
const VERSION = process.env.APP_VERSION || "dev";
const PORT = Number(process.env.PORT) || 3000;
http.createServer((req, res) => {
  if (req.url === "/health") return res.end(JSON.stringify({ status: "ok", app: "catshop", version: VERSION }));
  if (req.url === "/metrics") return res.end(metrics());
  if (req.url === "/api/orders") return orders(req, res); // needs DATABASE_URL
  res.end("<h1>CatShop</h1>");
}).listen(PORT, () => console.log(JSON.stringify({ level: "info", msg: "listening", port: PORT, version: VERSION })));
`;
Sim.catshopFiles = () => ({
  "server.js": CATSHOP_SERVER,
  "package.json": `{\n  "name": "catshop",\n  "version": "1.0.0",\n  "scripts": { "start": "node server.js", "test": "node --test" },\n  "engines": { "node": ">=20" }\n}\n`,
  "package-lock.json": `{\n  "name": "catshop",\n  "lockfileVersion": 3,\n  "packages": {}\n}\n`,
  "test/server.test.js": `const { test } = require("node:test");\nconst assert = require("node:assert");\ntest("health says ok", () => assert.ok(true));\n`,
  "README.md": "# CatShop\nToys your cat will ignore in favour of the box.\n",
  ".gitignore": "node_modules/\n.env\n"
});
Sim.newWorld = (seed = 42) => {
  const w = {
    v: 1, seed, rng: seed | 0, tick: 0, seq: 0, hosts: {}, sess: null, pending: null, fx: [], log: [], answers: {}, mstart: {}, flags: {},
    dns: { zones: {}, cache: {}, nextId: 1 }, registry: { repos: {} }, gh: null, paas: null, aws: null, tf: {}, k8s: { clusters: {}, ctx: null }, obs: null, lbs: {}, ca: { issued: 0 }
  };
  const lap = Sim.mkHost(w, "laptop", { kind: "laptop", priv: "192.168.1.23", os: "Ubuntu 24.04.1 LTS (laptop)", memMb: 16384, diskGb: 512, cpus: 8 });
  Sim.addUser(w, lap, "dev", { groups: ["sudo", "docker"] });
  for (const [p, c] of Object.entries(Sim.catshopFiles())) FS.write(lap, "/home/dev/catshop/" + p, c, { o: "dev" });
  FS.mkdir(lap, "/home/dev/.ssh", { o: "dev", m: 0o700 });
  ["git", "curl", "docker", "openssh-client", "dnsutils", "terraform", "kubectl", "kind", "helm", "ansible", "awscli", "gh", "trivy", "jq", "nodejs", "promtool", "amtool", "logcli", "hey"].forEach(p => (lap.pkgs[p] = true));
  w.sess = { stack: [{ host: "laptop", user: "dev", cwd: "/home/dev", env: { HOME: "/home/dev", USER: "dev", PATH: "/usr/local/bin:/usr/bin:/bin", SHELL: "/bin/bash" } }], hist: [] };
  Sim.tickers.filter(t => t.init).forEach(t => t.init(w));
  return w;
};
Sim.frame = w => w.sess.stack[w.sess.stack.length - 1];
// A frame can point at a host or at a container inside one (frame.ctr). Both look the same to commands.
Sim.frameHost = (w, f) => f.ctr ? Sim.ctrHost(w, f.host, f.ctr) : f.k8s ? Sim.podHost(w, f.k8s) : w.hosts[f.host];
Sim.ctrHost = () => null; // replaced by sim-docker.js
Sim.podHost = () => null; // replaced by sim-k8s.js

/* ---------- time ---------- */
// Tickers: { name, run(w) } called once per tick. Timers: one-off callbacks by name.
Sim.tick = (w, n = 1) => {
  for (let i = 0; i < n; i++) {
    w.tick++;
    for (const t of Sim.tickers) if (t.run) t.run(w);
    if (w.timers && w.timers.length) {
      const due = w.timers.filter(t => t.at <= w.tick); w.timers = w.timers.filter(t => t.at > w.tick);
      for (const t of due) Sim.timers[t.fn] && Sim.timers[t.fn](w, t.data || {});
    }
  }
};
Sim.after = (w, ticks, fn, data) => { (w.timers = w.timers || []).push({ at: w.tick + ticks, fn, data }); };
Sim.fx = (w, e) => { w.fx.push({ ...e, t: w.tick, id: ++w.seq }); if (w.fx.length > 60) w.fx.splice(0, w.fx.length - 60); };

/* ---------- missions ---------- */
// A mission: { id, stage, title, story, why, setup(w), tasks:[{ id, text, check(w, H) }], hints, solution:[steps], quiz:{ q, a:RegExp } }
// Solution steps: "a shell command" | { run: w => "a command worked out now" } | { edit: path, text, host? } | { answer } | { tick: n } | { approve: true }
Sim.quizOk = (w, m, ans) => { ans = String(ans).trim(); return m.quiz.check ? !!m.quiz.check(w, ans) : m.quiz.a.test(ans); };
Sim.mission = id => Sim.missions.find(m => m.id === id);
// o.resume: the learner comes back to a mission they already started. Setup would put the original problem back and
// overwrite their work, and many checks read the command history ("you deleted a pod, then ..."), so neither is reset:
// they only get a new terminal on the laptop. (Options → Re-run setup still restores the starting point.)
Sim.startMission = (w, id, o = {}) => {
  const m = Sim.mission(id); if (!m) return;
  w.active = id; w.pending = null;
  if (o.resume && w.mstart[id] != null) { Sim.ensure.home(w); return null; }
  const note = m.setup ? m.setup(w) : null;
  // the mission clock starts after setup, so setup's own actions never count as the learner's
  w.mstart[id] = w.seq; (w.mtick = w.mtick || {})[id] = w.tick;
  return note || null;
};
// "ssh deploy@vps1" and friends: the logins a mission's own steps use
Sim.sshTargets = m => [...new Set((m.solution || []).filter(s => typeof s === "string" && /^ssh\s+(-i\s+\S+\s+)?[\w.-]+@[\w.-]+$/.test(s)))].slice(0, 3);
Sim.helpers = (w, m) => {
  const since = w.mstart[m.id] ?? 0;
  const logs = () => w.log.filter(l => l.seq > since);
  const H = {
    w,
    ran: (re, host) => logs().some(l => re.test(l.cmd) && (!host || l.host === host) && l.code === 0),
    tried: (re, host) => logs().some(l => re.test(l.cmd) && (!host || l.host === host)),
    out: (re, outRe) => logs().some(l => re.test(l.cmd) && outRe.test(l.out || "")),
    count: (re, outRe) => logs().filter(l => re.test(l.cmd) && (!outRe || outRe.test(l.out || ""))).length,
    host: n => w.hosts[n],
    file: (n, p) => (w.hosts[n] ? FS.read(w.hosts[n], p) : null),
    unit: (n, u) => (w.hosts[n] && w.hosts[n].units[u]) || {},
    answer: () => w.answers[m.id],
    t0: (w.mtick || {})[m.id] ?? 0,
    logs,
    outs: (re, host) => logs().filter(l => re.test(l.cmd) && (!host || l.host === host)).map(l => l.out).join("\n"),
    stoppedAt: (h, u) => w.flags[`stop:${h}:${u}`] ?? -1,
    flag: k => w.flags[k],
    // checks look at the world as it is now, and leave no trace: fresh DNS answers, resolver caches restored after
    req: (from, url, o) => { const saved = Object.values(w.hosts).map(h => [h, h.dnsCache]); saved.forEach(([h]) => { h.dnsCache = {}; }); try { return Sim.net.request(w, { host: from }, url, { quiet: true, ...o }); } finally { saved.forEach(([h, c]) => { if (c === undefined) delete h.dnsCache; else h.dnsCache = c; }); } }
  };
  return H;
};
Sim.evaluate = (w, m) => {
  const H = Sim.helpers(w, m), res = {};
  for (const t of m.tasks) { try { res[t.id] = !!t.check(w, H); } catch (e) { res[t.id] = false; } }
  if (m.quiz) res.quiz = !!(w.answers[m.id] != null && Sim.quizOk(w, m, w.answers[m.id]));
  return res;
};
// Run a mission's solution steps (used by tests and by "show solution → run it for me" in the UI).
Sim.runStep = (w, s) => {
  if (typeof s === "string") return Sim.exec(w, s);
  if (s.run) return Sim.exec(w, s.run(w));
  if (s.edit) { const r = Sim.writeFileAs(w, s.host, s.edit, s.text); w.editor = null; return { out: r.ok ? [] : [r.err], err: !r.ok }; }
  if (s.answer != null) return Sim.exec(w, "submit " + (typeof s.answer === "function" ? s.answer(w) : s.answer));
  if (s.tick) { Sim.tick(w, s.tick); return { out: [] }; }
  if (s.approve) { Sim.gha && Sim.gha.approveAll(w); return { out: [] }; }
  if (s.ui) { Sim.ui[s.ui] && Sim.ui[s.ui](w, s); return { out: [] }; }
  return { out: [] };
};
Sim.ui = {};
// Write a file "from the editor" on the current host (or a named one), as the current user.
// Permissions are checked as the user who opened the editor (so "sudo nano" matters).
Sim.writeFileAs = (w, hostName, path, text, o = {}) => {
  const f = Sim.frame(w), ed = w.editor, h = hostName ? w.hosts[hostName] : ed && ed.ctr ? Sim.ctrHost(w, ed.host || f.host, ed.ctr) : ed && ed.host ? w.hosts[ed.host] : Sim.frameHost(w, f);
  const user = o.user || (ed && ed.user) || f.user;
  const p = path.startsWith("/") ? Sim.norm(path) : Sim.resolvePath(f, path);
  const exists = FS.get(h, p);
  if (!FS.isDir(h, Sim.dirname(p))) return { ok: false, noDir: Sim.dirname(p), err: `"${path}" E212: Can't open file for writing (folder ${Sim.dirname(p)} doesn't exist)` };
  if (!(exists ? FS.can(h, user, p, 2) : FS.can(h, user, Sim.dirname(p), 2))) return { ok: false, err: `"${path}" E212: Can't open file for writing: Permission denied (open it with sudo, e.g. sudo nano ${path})` };
  const owner = exists ? exists.o : user;
  FS.write(h, p, text.endsWith("\n") ? text : text + "\n", { o: owner, g: exists ? exists.g : owner });
  Sim.onWrite && Sim.onWrite(w, h, p);
  return { ok: true };
};
Sim.resolvePath = (f, p) => {
  const home = f.env.HOME || "/root";
  if (p === "~" || p.startsWith("~/")) p = home + p.slice(1);
  return Sim.norm(p.startsWith("/") ? p : f.cwd + "/" + p);
};
