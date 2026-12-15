/* ===================== Academy simulator: everyday ops tools =====================
   Shell builtins for real scripts (set -euo pipefail, test/[ ], read, exit, functions), cron and crontab,
   tar/gzip, logrotate, the kernel log (dmesg, the OOM killer), process priority (nice/renice), vmstat,
   xargs, logger, date +FORMAT, and a [sim] clock you can fast-forward (timewarp). */

/* ---------- file times: every write stamps the simulated clock (find -mtime, ls -l, logrotate) ---------- */
Sim._now = SIM_BASE;
{
  const write0 = FS.write;
  FS.write = (h, p, c, o = {}) => { const n = write0(h, p, c, o); n.mt = o.mt ?? Sim._now; return n; };
  const tick0 = Sim.tick;
  Sim.tick = (w, n = 1) => { tick0(w, n); Sim._now = Sim.now(w); };
  const exec0 = Sim.exec;
  Sim.exec = (w, line) => { Sim._now = Sim.now(w); return exec0(w, line); };
  const nw0 = Sim.newWorld;
  Sim.newWorld = (...args) => { Sim._now = SIM_BASE; const w = nw0(...args); Sim._now = Sim.now(w); return w; };
  const start0 = Sim.startMission;
  Sim.startMission = (w, id, o) => { Sim._now = Sim.now(w); return start0(w, id, o); };
}
Sim.fileAgeDays = (w, n) => (Sim.now(w) - (n.mt ?? SIM_BASE)) / 86400000;
Sim.lsDate = ms => { const d = new Date(ms); return `${MON[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2)} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };

/* ---------- shell builtins ---------- */
Sim.testExpr = (x, t, dbl) => {
  const fileT = (op, f) => {
    const p = Sim.resolvePath(x.f, f), n = FS.get(x.h, p);
    switch (op) {
      case "-e": case "-a": return !!n; case "-f": return !!n && n.t === "f"; case "-d": return !!n && n.t === "d";
      case "-s": return !!n && n.t === "f" && FS.size(x.h, FS.resolve(x.h, p)) > 0; case "-L": case "-h": return !!FS.get(x.h, p, false) && FS.get(x.h, p, false).t === "l";
      case "-x": return !!n && !!FS.can(x.h, x.user, p, 1); case "-r": return !!n && FS.can(x.h, x.user, p, 4); case "-w": return !!n && FS.can(x.h, x.user, p, 2);
      default: return undefined;
    }
  };
  const glob = (s, pat) => new RegExp("^" + pat.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$").test(s);
  const isInt = v => /^-?\d+$/.test(String(v).trim());
  const bad = m => { const e = new Error(m); e.testErr = true; throw e; };
  const name = dbl ? "[[" : "[";
  const ev = a => {
    if (!a.length) return false;
    if (a[0] === "!") return !ev(a.slice(1));
    if (a[0] === "(" && a[a.length - 1] === ")") return ev(a.slice(1, -1));
    const oi = a.indexOf("-o"); if (oi > 0 && a.length > 3) return ev(a.slice(0, oi)) || ev(a.slice(oi + 1));
    const ai = a.indexOf("-a"); if (ai > 0 && a.length > 3) return ev(a.slice(0, ai)) && ev(a.slice(ai + 1));
    if (a.length === 1) return a[0] !== "";
    if (a.length === 2) {
      if (a[0] === "-z") return a[1] === ""; if (a[0] === "-n") return a[1] !== "";
      const r = fileT(a[0], a[1]); if (r === undefined) bad(`${name}: ${a[0]}: unary operator expected`); return r;
    }
    if (a.length === 3) {
      const [l, op, r] = a;
      switch (op) {
        case "=": case "==": return dbl ? glob(l, r) : l === r;
        case "!=": return dbl ? !glob(l, r) : l !== r;
        case "=~": try { return new RegExp(r).test(l); } catch (e) { return false; }
        case "-eq": case "-ne": case "-lt": case "-le": case "-gt": case "-ge": {
          if (!isInt(l)) bad(`${name}: ${l}: integer expression expected`); if (!isInt(r)) bad(`${name}: ${r}: integer expression expected`);
          const L = Number(l), R = Number(r); return { "-eq": L === R, "-ne": L !== R, "-lt": L < R, "-le": L <= R, "-gt": L > R, "-ge": L >= R }[op];
        }
        case "-nt": case "-ot": { const A = FS.get(x.h, Sim.resolvePath(x.f, l)), B = FS.get(x.h, Sim.resolvePath(x.f, r)); if (!A || !B) return false; return op === "-nt" ? (A.mt || 0) > (B.mt || 0) : (A.mt || 0) < (B.mt || 0); }
      }
      if (a[0] === "!") return !ev(a.slice(1));
      bad(`${name}: ${op}: binary operator expected`);
    }
    bad(`${name}: too many arguments`);
  };
  return ev(t);
};
const testCmd = dbl => (x, a) => {
  let t = a;
  if (x.cmdName === "[" || dbl) { const close = dbl ? "]]" : "]"; if (t[t.length - 1] !== close) { x.error(`bash: ${dbl ? "[[" : "["}: missing \`${close}'`); return 2; } t = t.slice(0, -1); }
  try { return Sim.testExpr(x, t, dbl) ? 0 : 1; } catch (e) { if (e.testErr) { x.error("bash: " + e.message); return 2; } throw e; }
};
const exit0 = Sim.cmds.exit;
const DATE_FMT = (ms, fmt) => { const d = new Date(ms); const Y = d.getUTCFullYear(), m = p2(d.getUTCMonth() + 1), D = p2(d.getUTCDate()), H = p2(d.getUTCHours()), M = p2(d.getUTCMinutes()), S = p2(d.getUTCSeconds());
  return fmt.replace(/%([YmdHMSFTsaAbBejuyZz%])/g, (_, c) => ({ Y, m, d: D, H, M, S, F: `${Y}-${m}-${D}`, T: `${H}:${M}:${S}`, s: String(Math.floor(ms / 1000)), a: DAYS[d.getUTCDay()], A: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][d.getUTCDay()], b: MON[d.getUTCMonth()], B: MON[d.getUTCMonth()], e: String(d.getUTCDate()).padStart(2), j: String(Math.floor((ms - Date.UTC(Y, 0, 1)) / 86400000) + 1).padStart(3, "0"), u: String(d.getUTCDay() || 7), y: String(Y).slice(2), Z: "UTC", z: "+0000", "%": "%" }[c])); };
Object.assign(Sim.cmds, {
  test: testCmd(false), "[": testCmd(false), "[[": testCmd(true),
  set(x, a) {
    if (!a.length) { Object.keys(x.f.env).filter(k => !/^[\d#@]$/.test(k)).sort().forEach(k => x.print(`${k}=${x.f.env[k]}`)); return 0; }
    const o = x.f.opts = { ...(x.f.opts || {}) };
    for (let i = 0; i < a.length; i++) {
      const s = a[i]; if (!/^[-+]/.test(s)) continue; const on = s[0] === "-";
      for (const c of s.slice(1)) { if (c === "o") { const v = a[++i]; if (v === "pipefail") o.pipefail = on; else if (v === "errexit") o.e = on; else if (v === "nounset") o.u = on; else if (v === "xtrace") o.x = on; else { x.error(`bash: set: ${v}: invalid option name`); return 2; } } else if ("euxv".includes(c)) o[c] = on; else { x.error(`bash: set: -${c}: invalid option`); return 2; } }
    }
    return 0;
  },
  break() { const e = new Error("break"); e.loopBreak = true; throw e; },
  continue() { const e = new Error("continue"); e.loopCont = true; throw e; },
  return(x, a) { const e = new Error("return"); e.fnReturn = true; e.code = a[0] != null ? Number(a[0]) & 255 : x.f.last ?? 0; throw e; },
  local(x, a) { for (const s of a) { const i = s.indexOf("="); if (i > 0) x.f.env[s.slice(0, i)] = s.slice(i + 1); else if (!(s in x.f.env)) x.f.env[s] = ""; } return 0; },
  read(x, a) {
    const [f, vars] = flags(a, "p:t:n:"); const names = vars.length ? vars : ["REPLY"];
    const src = x.f.rd || (x.stdin ? (x._rd = x._rd || { s: x.stdin }) : null);
    if (!src) {
      if (x.f.script) { x.error(C.dim("[sim] read: no input (scripts can't ask questions in the simulator; pass values as arguments instead)")); return 1; }
      x.ask(f.p || "", "readVar", { names }); return 0;
    }
    if (!src.s) return 1;
    const i = src.s.indexOf("\n"); const line = i < 0 ? src.s : src.s.slice(0, i); src.s = i < 0 ? "" : src.s.slice(i + 1);
    const parts = (f.r ? line : line.replace(/\\(.)/g, "$1")).trim().split(/\s+/);
    names.forEach((n, k) => (x.f.env[n] = k === names.length - 1 ? parts.slice(k).join(" ") : parts[k] || ""));
    return 0;
  },
  exit(x, a) {
    if (x.f.script) { const e = new Error("exit"); e.scriptExit = a[0] != null ? (parseInt(a[0], 10) & 255) : x.f.last ?? 0; throw e; }
    return exit0(x, a);
  },
  basename(x, a) { if (!a[0]) { x.error("basename: missing operand"); return 1; } let b = a[0].replace(/\/+$/, "").split("/").pop() || "/"; if (a[1] && b.endsWith(a[1])) b = b.slice(0, -a[1].length); x.print(b); },
  dirname(x, a) { if (!a[0]) { x.error("dirname: missing operand"); return 1; } x.print(a[0].includes("/") ? (a[0].replace(/\/+$/, "").replace(/\/[^/]*$/, "") || "/") : "."); },
  date(x, a) {
    const [f, ops] = flags(a, "d:"); let ms = Sim.now(x.w);
    if (f.d) { const m = String(f.d).match(/^(\d+)\s*(day|hour|minute)s?\s*ago$|^yesterday$|^tomorrow$/); if (m) ms -= m[0] === "yesterday" ? 86400000 : m[0] === "tomorrow" ? -86400000 : Number(m[1]) * { day: 86400000, hour: 3600000, minute: 60000 }[m[2]]; }
    const fmt = ops.find(s => s.startsWith("+")); x.print(fmt ? DATE_FMT(ms, fmt.slice(1)) : Sim.fmtDate(ms));
  },
  nproc(x) { x.print(String(x.h.cpus || 1)); },
  nice(x, a) { let i = 0, n = 10; if (a[0] === "-n") { n = Number(a[1]); i = 2; } else if (/^-\d+$/.test(a[0] || "")) { n = Number(a[0].slice(1)); i = 1; } if (!a[i]) { x.print("0"); return 0; } if (n < 0 && !x.root) { x.error("nice: cannot set niceness: Permission denied"); } x.niceNext = n; return Sim.runCommand(x, a.slice(i)); },
  renice(x, a) {
    let n = null; const pids = [];
    for (let i = 0; i < a.length; i++) { const s = a[i]; if (s === "-n") n = Number(a[++i]); else if (s === "-p") continue; else if (/^[+-]?\d+$/.test(s) && n === null) n = Number(s); else if (/^\d+$/.test(s)) pids.push(Number(s)); }
    if (n === null || !pids.length) { x.error("Usage:\n renice [-n] <priority> [-p|--pid] <pid>..."); return 1; }
    let code = 0;
    for (const pid of pids) {
      const p = x.h.procs.find(q => q.pid === pid); if (!p) { x.error(`renice: failed to get priority for ${pid} (process ID): No such process`); code = 1; continue; }
      if (!x.root && (p.user !== x.user || n < (p.nice || 0))) { x.error(`renice: failed to set priority for ${pid} (process ID): Permission denied`); code = 1; continue; }
      const old = p.nice || 0; p.nice = Math.max(-20, Math.min(19, n)); x.print(`${pid} (process ID) old priority ${old}, new priority ${p.nice}`);
    }
    return code;
  },
  xargs(x, a) {
    let i = 0; const opts = {}; while (i < a.length && a[i].startsWith("-")) { const s = a[i]; if (s === "-n" || s === "-I" || s === "-P" || s === "-d") { opts[s[1]] = a[i + 1]; i += 2; } else if (/^-n\d+$/.test(s)) { opts.n = s.slice(2); i++; } else { opts[s.slice(1)] = true; i++; } }
    const base = a.slice(i).length ? a.slice(i) : ["echo"];
    const raw = x.stdin.replace(/\n$/, "");
    const items = opts.I || opts["0"] === true ? raw.split(opts["0"] === true ? "\0" : "\n").filter(Boolean) : raw.split(/\s+/).filter(Boolean);
    if (!items.length && !opts.r) { if (opts.I) return 0; }
    const runs = opts.I ? items.map(it => base.map(wd => wd.split(opts.I).join(it))) : (() => { const n = Number(opts.n) || items.length || 1; const out = []; for (let k = 0; k < Math.max(items.length, 1); k += n) out.push([...base, ...items.slice(k, k + n)]); return items.length ? out : [base]; })();
    let code = 0;
    for (const words of runs.slice(0, 500)) { const sub = Sim.ctx(x.w, x.f, { user: x.user }); const c = Sim.runCommand(sub, words); x.outBuf.push(...sub.outBuf); x.errBuf.push(...sub.errBuf); if (c !== 0) code = 123; }
    return code;
  },
  logger(x, a) { const [f, ops] = flags(a, "t:p:"); const prio = /err/.test(f.p || "") ? 3 : /warn/.test(f.p || "") ? 4 : 5; Sim.jlog(x.w, x.h, f.t || x.user, ops.join(" "), prio); return 0; },
  sha256sum(x, a) { for (const t of a) { const c = FS.read(x.h, Sim.resolvePath(x.f, t)); if (c == null) { x.error(`sha256sum: ${t}: No such file or directory`); return 1; } x.print(`${[0, 1, 2, 3, 4, 5, 6, 7].map(i => Sim.hash(i + c)).join("")}  ${t}`); } },
  // [sim] fast-forward the simulated clock: timewarp +2h | +30m | 02:00
  timewarp(x, a) {
    const s = a[0] || ""; const now = Sim.now(x.w); let ms;
    let m = s.match(/^\+?(\d+)(m|h|d)$/); if (m) ms = Number(m[1]) * { m: 60000, h: 3600000, d: 86400000 }[m[2]];
    m = s.match(/^(\d{1,2}):(\d{2})$/); if (m) { const d = new Date(now); let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), Number(m[1]), Number(m[2])); if (t <= now) t += 86400000; ms = t - now; }
    if (!ms) { x.print("usage: timewarp +30m | +2h | +1d | HH:MM   [sim] fast-forwards the simulated clock (cron jobs and timers run on the way)"); return 1; }
    if (ms > 2 * 86400000) { x.error("timewarp: [sim] at most 2 days at a time"); return 1; }
    Sim.warp(x.w, ms); x.print(C.dim(`[sim] the clock moved forward to ${Sim.fmtDate(Sim.now(x.w))}`)); return 0;
  }
});
Sim.cont.readVar = (x, ans, d) => { const f = Sim.frame(x.w); const parts = String(ans).trim().split(/\s+/); d.names.forEach((n, k) => (f.env[n] = k === d.names.length - 1 ? parts.slice(k).join(" ") : parts[k] || "")); return 0; };
Sim.man.timewarp = "timewarp - [sim] fast-forward the simulated clock\n\n  timewarp +30m     30 minutes later\n  timewarp +2h      2 hours later\n  timewarp 02:00    the next 02:00\n\nCron jobs, timers and health checks run on the way, as if the time really passed.";
// fast-forward: run every tick, but skip the busy tickers' work in big jumps by running cron at minute boundaries
Sim.warp = (w, ms) => { const ticks = Math.round(ms / SIM_TICK_MS); for (let i = 0; i < ticks; i++) Sim.tick(w, 1); };

/* ---------- /var/log/syslog: rsyslog writes the journal here on Ubuntu ---------- */
Sim.journalLine = (h, e) => `${Sim.fmtSyslog(SIM_BASE + e.t * SIM_TICK_MS)} ${h.name} ${e.unit === "systemd" ? "systemd[1]" : e.unit === "kernel" ? "kernel:" : e.unit + "[" + (1000 + parseInt(Sim.hash(e.unit).slice(0, 3), 16) % 9000) + "]"}${e.unit === "kernel" ? "" : ":"} ${e.msg}`;
Sim.vfiles["/var/log/syslog"] = (w, h) => h.journal.slice(-400).map(e => Sim.journalLine(h, e)).join("\n") + "\n";

/* ---------- the kernel log ---------- */
Sim.kmsg = (w, h, msg) => { (h.kmsg = h.kmsg || []).push({ t: w.tick, msg }); if (h.kmsg.length > 300) h.kmsg.splice(0, h.kmsg.length - 300); Sim.jlog(w, h, "kernel", msg, msg.includes("Out of memory") || msg.includes("oom-kill") ? 3 : 6); };
Sim.cmds.dmesg = (x, a) => {
  const [f] = flags(a, "l:");
  if (!x.root) { x.error("dmesg: read kernel buffer failed: Operation not permitted"); return 1; }
  const up = SIM_BASE - 3 * 86400000 - 7860000;
  const es = [{ t: -1, msg: "Linux version 6.8.0-49-generic (buildd@lcy02-amd64-103) #49-Ubuntu SMP" }, ...(x.h.kmsg || [])].filter(e => !f.l || (/err/.test(f.l) ? /Out of memory|oom|error/i.test(e.msg) : true));
  x.print(es.map(e => { const ms = e.t < 0 ? up : SIM_BASE + e.t * SIM_TICK_MS; const line = f.T ? `[${Sim.fmtDate(ms).replace(" UTC", "")}]` : `[${((ms - up) / 1000).toFixed(6).padStart(12)}]`; return `${line} ${/Out of memory|Killed process|oom-kill/.test(e.msg) ? C.red(e.msg) : e.msg}`; }).join("\n"));
};
{
  const jc0 = Sim.cmds.journalctl;
  Sim.cmds.journalctl = (x, a) => {
    const ti = a.findIndex(s => s === "-t" || s === "--identifier"); if (ti >= 0) { const id = a[ti + 1]; const h = x.h, saved = h.journal; h.journal = saved.filter(e => e.unit === id); try { return Sim.cmds.journalctl(x, a.filter((_, i) => i !== ti && i !== ti + 1)); } finally { h.journal = saved; } }
    if (a.includes("-k") || a.includes("--dmesg")) { const h = x.h; const es = h.journal.filter(e => e.unit === "kernel"); if (!es.length) { x.print("-- No entries --"); return 0; } x.print(es.map(e => Sim.journalLine(h, e)).join("\n")); return 0; }
    // --since "1 hour ago" / "10 min ago" / today / HH:MM
    const si = a.findIndex(s => s === "--since" || s.startsWith("--since=") || s === "-S");
    if (si >= 0) {
      const v = a[si].includes("=") ? a[si].split("=")[1] : a[si + 1] || ""; const rest = a.filter((_, i) => i !== si && !(i === si + 1 && !a[si].includes("=")));
      const now = Sim.now(x.w); let t0 = 0; const m = v.match(/^(\d+)\s*(min|minute|hour|day|h|m|d)s?\s+ago$/);
      if (m) t0 = now - Number(m[1]) * ({ min: 60000, minute: 60000, m: 60000, hour: 3600000, h: 3600000, day: 86400000, d: 86400000 }[m[2]]); else if (v === "today") { const d = new Date(now); t0 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); } else if (/^\d{1,2}:\d{2}$/.test(v)) { const d = new Date(now); const [hh, mm] = v.split(":").map(Number); t0 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hh, mm); } else if (v === "yesterday") t0 = now - 86400000;
      const h = x.h, saved = h.journal; h.journal = saved.filter(e => SIM_BASE + e.t * SIM_TICK_MS >= t0);
      try { return jc0(x, rest); } finally { h.journal = saved; }
    }
    return jc0(x, a);
  };
}

/* ---------- vmstat ---------- */
Sim.cmds.vmstat = (x, a) => {
  const h = x.h, n = Math.min(10, Number(a[1]) || 1), cpu = h.procs.reduce((t, p) => t + p.cpu, 0) / (h.cpus || 1), run = h.procs.filter(p => p.cpu > 5).length;
  const free = Math.max(0, h.mem.total - Sim.memUsed(h)) / 1024;
  x.print("procs -----------memory---------- ---swap-- -----io---- -system-- ------cpu-----\n r  b   swpd   free   buff  cache   si   so    bi    bo   in   cs us sy id wa st");
  for (let i = 0; i < n; i++) { const us = Math.min(99, Math.round(cpu * 0.92)), sy = Math.min(100 - us, Math.round(cpu * 0.08)); x.print(` ${String(run).padStart(1)}  0      0 ${String(Math.round(free)).padStart(6)}  ${String(Math.round(h.mem.total / 1024 * 0.03)).padStart(5)} ${String(Math.round(h.mem.total / 1024 * 0.09)).padStart(6)}    0    0     3    12  ${150 + Sim.int(x.w, 0, 40)}  ${300 + Sim.int(x.w, 0, 90)} ${String(us).padStart(2)} ${String(sy).padStart(2)} ${String(Math.max(0, 100 - us - sy)).padStart(2)}  0  0`); }
};

/* ---------- ps: --sort and -o ---------- */
{
  const ps0 = Sim.cmds.ps;
  const val = (h, p, k) => ({ pid: p.pid, user: p.user, ni: p.nice || 0, nice: p.nice || 0, "%cpu": p.cpu, pcpu: p.cpu, "%mem": p.rss ? p.rss / h.mem.total * 100 : p.mem, pmem: p.rss ? p.rss / h.mem.total * 100 : p.mem, rss: Math.round((p.rss || p.mem * h.mem.total / 100) / 1024), cmd: p.cmd, args: p.cmd, comm: p.cmd.split(/\s+/)[0].split("/").pop(), stat: p.cpu > 5 ? "R" : "S" }[k]);
  Sim.cmds.ps = (x, a) => {
    const so = a.find(s => s.startsWith("--sort")); const sortKey = so ? (so.includes("=") ? so.split("=")[1] : a[a.indexOf(so) + 1]) : null;
    const oi = a.findIndex(s => s === "-o" || s === "-eo" || /^-\w*o$/.test(s) || s.startsWith("-o"));
    const h = x.h;
    if (!sortKey && oi < 0) return ps0(x, a);
    let procs = h.procs.slice();
    if (sortKey) { const desc = sortKey.startsWith("-"), k = sortKey.replace(/^[-+]/, "").toLowerCase(); procs.sort((p, q) => { const A = val(h, p, k), B = val(h, q, k); return (typeof A === "number" ? A - B : String(A).localeCompare(String(B))) * (desc ? -1 : 1); }); }
    if (oi < 0) { const saved = h.procs; h.procs = procs; try { /* keep the order we sorted */ const r = psOrdered(x, a.filter(s => s !== so && s !== sortKey), procs); return r; } finally { h.procs = saved; } }
    const cols = (a[oi] === "-o" || a[oi] === "-eo" || /^-\w*o$/.test(a[oi]) ? a[oi + 1] : a[oi].slice(2)) || "pid,cmd";
    const ks = cols.split(",").map(s => s.trim().toLowerCase());
    const head = ks.map(k => ({ pid: "PID", user: "USER", ni: "NI", nice: "NI", "%cpu": "%CPU", pcpu: "%CPU", "%mem": "%MEM", pmem: "%MEM", rss: "RSS", cmd: "CMD", args: "COMMAND", comm: "COMMAND", stat: "STAT" }[k] || k.toUpperCase()));
    x.print(Sim.table([head, ...procs.map(p => ks.map(k => { const v = val(h, p, k); return typeof v === "number" && /cpu|mem/.test(k) ? v.toFixed(1) : String(v ?? "-"); }))], 1));
  };
  // run the original ps but with our order (it sorts by pid, so print it ourselves for aux)
  const psOrdered = (x, a, procs) => {
    const h = x.h; const memPct = p => p.rss ? (p.rss / h.mem.total * 100) : p.mem;
    x.print(Sim.table([["USER", "PID", "%CPU", "%MEM", "VSZ", "RSS", "TTY", "STAT", "START", "TIME", "COMMAND"], ...procs.map(p => [p.user.slice(0, 8), p.pid, p.cpu.toFixed(1), memPct(p).toFixed(1), Math.round(memPct(p) * h.mem.total / 100 / 1024 * 1.6 + 8000), Math.round(memPct(p) * h.mem.total / 100 / 1024), "?", p.cpu > 5 ? "R" + ((p.nice || 0) > 0 ? "N" : "") : "S" + ((p.nice || 0) > 0 ? "N" : ""), "09:00", "0:" + p2(Math.round(p.cpu / 10)), p.cmd])], 1));
    return 0;
  };
}

/* ---------- tar and gzip (archives are stored as a marked JSON payload) ---------- */
const TAR_MAGIC = "\u001f\u008bTAR\n", GZ_MAGIC = "\u001f\u008bGZ\n";
Sim.archive = {
  isTar: c => typeof c === "string" && (c.startsWith(TAR_MAGIC) || (c.startsWith(GZ_MAGIC) && c.slice(GZ_MAGIC.length).startsWith(TAR_MAGIC))),
  readTar(c) { let s = c; if (s.startsWith(GZ_MAGIC)) s = s.slice(GZ_MAGIC.length); if (!s.startsWith(TAR_MAGIC)) return null; try { return JSON.parse(s.slice(TAR_MAGIC.length)); } catch (e) { return null; } },
  gz: c => GZ_MAGIC + c, gunzip: c => (c.startsWith(GZ_MAGIC) ? c.slice(GZ_MAGIC.length) : null)
};
Sim.cmds.tar = (x, a) => {
  const args = a.slice(); let modes = "", file = null, dir = null; const ops = [], excl = [];
  if (args[0] && !args[0].startsWith("-") && /^[ctxzvfjpC]+$/.test(args[0])) args[0] = "-" + args[0];
  for (let i = 0; i < args.length; i++) {
    const s = args[i];
    if (s.startsWith("--exclude=")) { excl.push(s.slice(10)); continue; }
    if (s === "--exclude") { excl.push(args[++i]); continue; }
    if (s === "-C" || s === "--directory") { dir = args[++i]; continue; }
    if (s.startsWith("--file=")) { file = s.slice(7); continue; }
    if (s === "--create") { modes += "c"; continue; } if (s === "--list") { modes += "t"; continue; } if (s === "--extract") { modes += "x"; continue; } if (s === "--gzip") { modes += "z"; continue; } if (s === "--verbose") { modes += "v"; continue; }
    if (/^-[a-zA-Z]+$/.test(s)) { for (const c of s.slice(1)) { if (c === "f") file = args[++i]; else if (c === "C") dir = args[++i]; else modes += c; } continue; }
    ops.push(s);
  }
  const op = ["c", "t", "x"].filter(c => modes.includes(c));
  if (op.length !== 1) { x.error("tar: You must specify one of the '-Acdtrux', '--delete' or '--test-label' options\nTry 'tar --help' or 'tar --usage' for more information."); return 2; }
  const v = modes.includes("v"), z = modes.includes("z") || modes.includes("j");
  if (!file) { x.error("tar: Refusing to read archive contents from terminal (missing -f option?)\ntar: Error is not recoverable: exiting now"); return 2; }
  const fp = Sim.resolvePath(x.f, file);
  const glob = pat => new RegExp("^" + pat.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$");
  if (op[0] === "c") {
    if (!ops.length) { x.error("tar: Cowardly refusing to create an empty archive\nTry 'tar --help' or 'tar --usage' for more information."); return 2; }
    const base = dir ? Sim.resolvePath(x.f, dir) : x.f.cwd; const files = []; let err = false, stripped = false;
    for (const o of ops) {
      const abs = o.startsWith("/") ? Sim.norm(o) : Sim.norm(base + "/" + o); const n = FS.get(x.h, abs);
      if (!n) { x.error(`tar: ${o}: Cannot stat: No such file or directory`); err = true; continue; }
      let name = o.replace(/\/+$/, ""); if (name.startsWith("/")) { name = name.replace(/^\/+/, ""); stripped = true; }
      const keys = Object.keys(x.h.fs).filter(k => k === abs || k.startsWith(abs + "/")).sort();
      for (const k of keys) {
        const rel = name + k.slice(abs.length); const node = x.h.fs[k]; if (excl.some(e => glob(e).test(Sim.basename(k)) || glob(e).test(rel))) continue;
        if (node.t === "f" && !FS.can(x.h, x.user, k, 4)) { x.error(`tar: ${rel}: Cannot open: Permission denied`); err = true; continue; }
        files.push({ n: rel + (node.t === "d" ? "/" : ""), t: node.t, c: node.t === "f" ? node.c : undefined, m: node.m, o: node.o, g: node.g, sz: node.sz, mt: node.mt });
        if (v) x.print(rel + (node.t === "d" ? "/" : ""));
      }
    }
    if (stripped) x.errBuf.unshift("tar: Removing leading `/' from member names");
    const exists = FS.get(x.h, fp);
    if (!FS.isDir(x.h, Sim.dirname(fp))) { x.error(`tar: ${file}: Cannot open: No such file or directory\ntar: Error is not recoverable: exiting now`); return 2; }
    if (exists ? !FS.can(x.h, x.user, fp, 2) : !FS.can(x.h, x.user, Sim.dirname(fp), 2)) { x.error(`tar: ${file}: Cannot open: Permission denied\ntar: Error is not recoverable: exiting now`); return 2; }
    const total = files.reduce((t, f) => t + (f.t === "f" ? (f.sz ?? (f.c || "").length) : 0), 0);
    const body = TAR_MAGIC + JSON.stringify({ files });
    FS.write(x.h, fp, z ? GZ_MAGIC + body : body, { o: x.user, g: x.user, sz: Math.max(z ? 120 : 10240, Math.round(z ? total * 0.28 + 120 : total + 10240)) });
    Sim.onWrite && Sim.onWrite(x.w, x.h, fp);
    if (err) { x.error("tar: Exiting with failure status due to previous errors"); return 2; }
    return 0;
  }
  const n = FS.get(x.h, fp);
  if (!n) { x.error(`tar: ${file}: Cannot open: No such file or directory\ntar: Error is not recoverable: exiting now`); return 2; }
  if (!FS.can(x.h, x.user, fp, 4)) { x.error(`tar: ${file}: Cannot open: Permission denied\ntar: Error is not recoverable: exiting now`); return 2; }
  const ar = Sim.archive.readTar(n.c || "");
  if (!ar) { x.error("tar: This does not look like a tar archive\ntar: Exiting with failure status due to previous errors"); return 2; }
  if (op[0] === "t") {
    x.print(ar.files.filter(f => !ops.length || ops.some(o => f.n.startsWith(o))).map(f => v ? `${Sim.modeStr(f)} ${f.o}/${f.g} ${String(f.t === "f" ? (f.sz ?? (f.c || "").length) : 0).padStart(8)} ${DATE_FMT(f.mt || SIM_BASE, "%F %H:%M")} ${f.n}` : f.n).join("\n"));
    return 0;
  }
  const dest = dir ? Sim.resolvePath(x.f, dir) : x.f.cwd;
  if (!FS.isDir(x.h, dest)) { x.error(`tar: ${dir}: Cannot open: No such file or directory`); return 2; }
  for (const f of ar.files) {
    if (ops.length && !ops.some(o => f.n.startsWith(o))) continue;
    const p = Sim.norm(dest + "/" + f.n);
    const parent = f.t === "d" ? Sim.dirname(p) : Sim.dirname(p);
    if (!FS.get(x.h, parent) ? !FS.can(x.h, x.user, dest, 2) : !FS.can(x.h, x.user, parent, 2)) { x.error(`tar: ${f.n}: Cannot open: Permission denied`); continue; }
    if (f.t === "d") FS.mkdir(x.h, p, { o: x.root ? f.o : x.user }); else FS.write(x.h, p, f.c || "", { o: x.root ? f.o : x.user, g: x.root ? f.g : x.user, m: f.m, sz: f.sz, mt: f.mt });
    if (v) x.print(f.n);
  }
  return 0;
};
{
  const gz = (x, a, mode) => {
    const [f, ops] = flags(a); const dec = mode === "d" || f.d || f.decompress, keep = f.k || f.keep, toOut = mode === "c" || f.c || f.stdout;
    if (!ops.length) { x.error(`${dec ? "gzip" : "gzip"}: compressed data not written to a terminal. Use -f to force compression.`); return 1; }
    let code = 0;
    for (const t of ops) {
      const p = Sim.resolvePath(x.f, t), n = FS.get(x.h, p);
      if (!n || n.t !== "f") { x.error(`gzip: ${t}: No such file or directory`); code = 1; continue; }
      if (!FS.can(x.h, x.user, p, 4)) { x.error(`gzip: ${t}: Permission denied`); code = 1; continue; }
      if (dec) {
        const c = Sim.archive.gunzip(n.c || ""); if (c == null) { x.error(`gzip: ${t}: not in gzip format`); code = 1; continue; }
        if (toOut) { x.print(Sim.archive.isTar(c) ? "[sim] (binary tar data)" : c.replace(/\n$/, "")); continue; }
        if (!/\.gz$/.test(p)) { x.error(`gzip: ${t}: unknown suffix -- ignored`); code = 1; continue; }
        if (!FS.can(x.h, x.user, Sim.dirname(p), 2)) { x.error(`gzip: ${t.replace(/\.gz$/, "")}: Permission denied`); code = 1; continue; }
        FS.write(x.h, p.replace(/\.gz$/, ""), c, { o: n.o, g: n.g, m: n.m, sz: n.sz ? Math.round(n.sz / 0.25) : undefined, mt: n.mt }); if (!keep) FS.rm(x.h, p);
      } else {
        if (/\.gz$/.test(p)) { x.error(`gzip: ${t} already has .gz suffix -- unchanged`); code = 1; continue; }
        if (toOut) { x.print("[sim] (compressed data)"); continue; }
        if (!FS.can(x.h, x.user, Sim.dirname(p), 2)) { x.error(`gzip: ${t}.gz: Permission denied`); code = 1; continue; }
        const size = FS.size(x.h, FS.resolve(x.h, p));
        FS.write(x.h, p + ".gz", GZ_MAGIC + (n.c || ""), { o: n.o, g: n.g, m: n.m, sz: Math.max(30, Math.round(size * 0.25)), mt: n.mt }); if (!keep) FS.rm(x.h, p);
        Sim.onDelete && !keep && Sim.onDelete(x.w, x.h, p);
      }
    }
    return code;
  };
  Object.assign(Sim.cmds, { gzip: (x, a) => gz(x, a), gunzip: (x, a) => gz(x, a, "d"), zcat: (x, a) => gz(x, ["-d", "-c", ...a], "c") });
  // reading .gz files directly shows binary noise, like the real thing
  const cat0 = Sim.cmds.cat;
  Sim.cmds.cat = (x, a) => { const gzf = a.filter(t => !t.startsWith("-")).find(t => { const c = FS.read(x.h, Sim.resolvePath(x.f, t)); return c != null && c.startsWith("\u001f\u008b"); }); if (gzf) { x.print(`\u001f\u008b\b\u0000${C.dim("[sim] binary data: this file is compressed. Read it with zcat, or list a tarball with tar -tzf")}`); return 0; } return cat0(x, a); };
}

/* ---------- find -mtime and ls -l dates ---------- */
{
  const find0 = Sim.cmds.find;
  Sim.cmds.find = (x, a) => {
    const i = a.indexOf("-mtime"); if (i < 0) return find0(x, a);
    const spec = a[i + 1] || "0"; const n = Number(spec.replace(/^[+-]/, "")); const cmp = spec[0] === "+" ? (d => Math.floor(d) > n) : spec[0] === "-" ? (d => d < n) : (d => Math.floor(d) === n);
    const h = x.h, saved = h.fs; const keep = {}; for (const [k, node] of Object.entries(saved)) if (node.t !== "f" || cmp(Sim.fileAgeDays(x.w, node))) keep[k] = node;
    const before = Object.keys(keep);
    h.fs = keep; let r; try { r = find0(x, a.filter((_, j) => j !== i && j !== i + 1)); } finally { const deleted = before.filter(k => !(k in h.fs)); h.fs = saved; deleted.forEach(k => delete h.fs[k]); }
    return r;
  };
}

/* ---------- cron ---------- */
Sim.cron = {
  RANGES: [["minute", 0, 59], ["hour", 0, 23], ["day-of-month", 1, 31], ["month", 1, 12], ["day-of-week", 0, 7]],
  NAMES: { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12, sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 },
  SPECIAL: { "@yearly": "0 0 1 1 *", "@annually": "0 0 1 1 *", "@monthly": "0 0 1 * *", "@weekly": "0 0 * * 0", "@daily": "0 0 * * *", "@midnight": "0 0 * * *", "@hourly": "0 * * * *" },
  field(spec, lo, hi) {
    const out = new Set();
    for (const part of spec.split(",")) {
      const m = part.toLowerCase().match(/^(\*|(\w+)(?:-(\w+))?)(?:\/(\d+))?$/); if (!m) return null;
      const num = v => (v in Sim.cron.NAMES ? Sim.cron.NAMES[v] : /^\d+$/.test(v) ? Number(v) : NaN);
      let a = lo, b = hi; if (m[2] !== undefined) { a = num(m[2]); b = m[3] !== undefined ? num(m[3]) : m[4] ? hi : a; }
      const step = m[4] ? Number(m[4]) : 1; if ([a, b].some(v => isNaN(v) || v < lo || v > hi) || a > b || step < 1) return null;
      for (let v = a; v <= b; v += step) out.add(v);
    }
    return out;
  },
  parse(text, system) {
    const jobs = [], env = {}; const errors = [];
    String(text || "").split("\n").forEach((raw, i) => {
      const line = raw.trim(); if (!line || line.startsWith("#")) return;
      const em = line.match(/^([A-Za-z_]\w*)\s*=\s*(.*)$/); if (em) { env[em[1]] = em[2].replace(/^["']|["']$/g, ""); return; }
      let parts = line.split(/\s+/); let when;
      if (parts[0] === "@reboot") { when = null; parts = parts.slice(1); }
      else if (Sim.cron.SPECIAL[parts[0]]) { when = Sim.cron.SPECIAL[parts[0]].split(" "); parts = parts.slice(1); }
      else if (parts[0].startsWith("@")) { errors.push([i + 1, "bad time specifier"]); return; }
      else { when = parts.slice(0, 5); parts = parts.slice(5); if (when.length < 5) { errors.push([i + 1, ["bad minute", "bad hour", "bad day-of-month", "bad month", "bad day-of-week"][when.length]]); return; } }
      const sets = [];
      if (when) for (let k = 0; k < 5; k++) { const [nm, lo, hi] = Sim.cron.RANGES[k]; const s = Sim.cron.field(when[k], lo, hi); if (!s) { errors.push([i + 1, "bad " + nm]); return; } sets.push(s); }
      let user = null; if (system) { user = parts.shift(); }
      const cmd = parts.join(" "); if (!cmd) { errors.push([i + 1, "bad command"]); return; }
      jobs.push({ when, sets, user, cmd, raw: line, line: i + 1, env: { ...env } });
    });
    return { jobs, env, errors };
  },
  due(job, ms) {
    if (!job.when) return false; const d = new Date(ms); const [mi, ho, dom, mon, dow] = job.sets;
    const dowOk = dow.has(d.getUTCDay()) || (d.getUTCDay() === 0 && dow.has(7)); const domOk = dom.has(d.getUTCDate());
    const domStar = job.when[2] === "*", dowStar = job.when[4] === "*";
    const dayOk = domStar || dowStar ? domOk && dowOk : domOk || dowOk;
    return mi.has(d.getUTCMinutes()) && ho.has(d.getUTCHours()) && mon.has(d.getUTCMonth() + 1) && dayOk;
  },
  // every crontab on a host: per-user ones (crontab -e) and the system ones (/etc/crontab, /etc/cron.d)
  all(h) {
    const out = [];
    for (const [user, text] of Object.entries(h.crontabs || {})) out.push(...Sim.cron.parse(text, false).jobs.map(j => ({ ...j, user, src: "crontab:" + user })));
    for (const p of ["/etc/crontab", ...FS.ls(h, "/etc/cron.d").map(n => "/etc/cron.d/" + n)]) { const t = FS.read(h, p); if (t) out.push(...Sim.cron.parse(t, true).jobs.filter(j => j.user && h.users[j.user]).map(j => ({ ...j, src: p }))); }
    return out;
  },
  run(w, h, job) {
    const u = h.users[job.user]; if (!u) return;
    const env = { HOME: u.home, LOGNAME: job.user, USER: job.user, PATH: "/usr/bin:/bin", SHELL: "/bin/sh", ...job.env };
    const frame = { host: h.name, user: job.user, cwd: env.HOME, env, sh: true };
    const cmd = job.cmd.replace(/(^|[^\\])%.*$/, "$1").replace(/\\%/g, "%");
    const x = Sim.ctx(w, frame, { user: job.user });
    const pid = ++h.pid, now0 = Sim._now; Sim._now = Sim.now(w); // files the job writes carry the job's own time
    Sim.jlog(w, h, "CRON", `(${job.user}) CMD (${job.cmd})`);
    let code = 0;
    try { code = Sim.runList(x, Sim.parseLine(cmd)); } catch (e) { if (e && e.scriptExit != null) code = e.scriptExit; else { x.error(`/bin/sh: 1: Syntax error: ${e.message}`); code = 2; } }
    w.pending = null; Sim._now = now0;
    const out = Sim.strip(Sim.joinOut([...x.outBuf, ...x.errBuf.map(l => l.replace(/^bash: (.+?): command not found$/, "/bin/sh: 1: $1: not found"))]));
    (w.cronRuns = w.cronRuns || []).push({ t: w.tick, host: h.name, user: job.user, cmd: job.cmd, code, out: out.slice(0, 2000), pid });
    if (w.cronRuns.length > 80) w.cronRuns.splice(0, w.cronRuns.length - 80);
    if (out.trim() && job.env.MAILTO !== "") Sim.jlog(w, h, "CRON", `(CRON) info (No MTA installed, discarding output)`);
  }
};
Sim.daemons["/usr/sbin/cron"] = (w, h) => ({ procs: [{ cmd: "/usr/sbin/cron -f -P", kind: "cron" }], log: ["(CRON) INFO (pidfile fd = 3)", "(CRON) INFO (Running @reboot jobs)"] });
Sim.tickers.push({
  name: "cron",
  run(w) {
    const ms = Sim.now(w), minute = Math.floor(ms / 60000);
    if (w.cronMin === undefined) { w.cronMin = minute; return; }
    if (minute === w.cronMin) return; w.cronMin = minute;
    for (const h of Object.values(w.hosts)) {
      if (!h.units || !h.units.cron || h.units.cron.active !== "active" || !h.up) continue;
      for (const job of Sim.cron.all(h)) if (Sim.cron.due(job, minute * 60000)) Sim.cron.run(w, h, job);
    }
  }
});
Sim.ensure.cron = (w, h) => {
  if (!FS.get(h, "/lib/systemd/system/cron.service")) Sim.systemd.install(w, h, "cron", "[Unit]\nDescription=Regular background program processing daemon\nAfter=network.target\n\n[Service]\nEnvironmentFile=-/etc/default/cron\nExecStart=/usr/sbin/cron -f -P\nKillMode=process\nRestart=on-failure\n\n[Install]\nWantedBy=multi-user.target\n");
  h.procs = h.procs.filter(p => !(p.cmd === "/usr/sbin/cron -f" && !p.unit)); h.pkgs.cron = true; FS.mkdir(h, "/etc/cron.d"); ["hourly", "daily", "weekly", "monthly"].forEach(p => FS.mkdir(h, "/etc/cron." + p)); FS.mkdir(h, "/var/spool/cron/crontabs", { m: 0o730 });
  if (!FS.get(h, "/etc/crontab")) FS.write(h, "/etc/crontab", "# /etc/crontab: system-wide crontab\n# Unlike any other crontab you don't have to run the `crontab'\n# command to install the new version when you edit this file\n# and files in /etc/cron.d. These files also have username fields.\n\nSHELL=/bin/sh\nPATH=/usr/local/sbin:/usr/local/bin:/sbin:/bin:/usr/sbin:/usr/bin\n\n# Example of job definition:\n# .---------------- minute (0 - 59)\n# |  .------------- hour (0 - 23)\n# |  |  .---------- day of month (1 - 31)\n# |  |  |  .------- month (1 - 12) OR jan,feb,mar,apr ...\n# |  |  |  |  .---- day of week (0 - 6) (Sunday=0 or 7) OR sun,mon,tue,wed,thu,fri,sat\n# |  |  |  |  |\n# *  *  *  *  * user-name command to be executed\n17 *\t* * *\troot\tcd / && run-parts --report /etc/cron.hourly\n");
  return h;
};
Sim.cron.install = (w, h, user, text) => { (h.crontabs = h.crontabs || {})[user] = text; FS.write(h, `/var/spool/cron/crontabs/${user}`, `# DO NOT EDIT THIS FILE - edit the master and reinstall.\n${text}`, { o: user, g: "crontab", m: 0o600 }); };
Sim.cron.check = (text, path) => { const r = Sim.cron.parse(text, false); return r.errors.length ? r.errors.map(([n, m]) => `"${path}":${n}: ${m}`).concat(["errors in crontab file, can't install."]) : null; };
const CRONTAB_HELP = "# Edit this file to introduce tasks to be run by cron.\n#\n# Each task to run has to be defined through a single line\n# indicating with different fields when the task will be run\n# and what command to run for the task\n#\n# To define the time you can provide concrete values for\n# minute (m), hour (h), day of month (dom), month (mon),\n# and day of week (dow) or use '*' in these fields (for 'any').\n#\n# Notice that tasks will be started based on the cron's system\n# daemon's notion of time and timezones.\n#\n# Output of the crontab jobs (including errors) is sent through\n# email to the user the crontab file belongs to (unless redirected).\n#\n# For example, you can run a backup of all your user accounts\n# at 5 a.m every week with:\n# 0 5 * * 1 tar -zcf /var/backups/home.tgz /home/\n#\n# For more information see the manual pages of crontab(5) and cron(8)\n#\n# m h  dom mon dow   command\n";
Sim.cmds.crontab = (x, a) => {
  const [f, ops] = flags(a, "u:"); const h = x.h;
  if (f.u && !x.root && f.u !== x.user) { x.error("must be privileged to use -u"); return 1; }
  const user = f.u || x.user; const cur = (h.crontabs || {})[user];
  if (f.l) { if (cur == null) { x.error(`no crontab for ${user}`); return 1; } x.print(cur.replace(/\n$/, "")); return 0; }
  if (f.r) { if (cur == null) { x.error(`no crontab for ${user}`); return 1; } delete h.crontabs[user]; FS.rm(h, `/var/spool/cron/crontabs/${user}`); return 0; }
  if (f.e) {
    const tmp = `/tmp/crontab.${Sim.hex(x.w, 6).toUpperCase()}`; FS.mkdir(h, tmp, { o: user, m: 0o700 }); const path = tmp + "/crontab";
    FS.write(h, path, cur ?? CRONTAB_HELP, { o: user, g: user, m: 0o600 });
    x.w.cronEdit = { host: h.name, path, user };
    if (cur == null) x.print(`no crontab for ${user} - using an empty one`);
    x.edit(path); return 0;
  }
  if (ops[0]) {
    const p = ops[0] === "-" ? null : Sim.resolvePath(x.f, ops[0]); const text = p ? FS.read(h, p) : x.stdin;
    if (text == null) { x.error(`${ops[0]}: No such file or directory`); return 1; }
    const errs = Sim.cron.check(text, ops[0]); if (errs) { x.error(errs.join("\n")); return 1; }
    Sim.cron.install(x.w, h, user, text); return 0;
  }
  x.error(`usage:\tcrontab [-u user] file\n\tcrontab [-u user] [ -e | -l | -r ]\n\t\t-e\t(edit user's crontab)\n\t\t-l\t(list user's crontab)\n\t\t-r\t(delete user's crontab)`); return 1;
};
{
  const prev = Sim.onWrite;
  Sim.onWrite = (w, h, p) => {
    if (prev) prev(w, h, p);
    const e = w.cronEdit; if (!e || e.path !== p || e.host !== h.name) return;
    const text = FS.read(h, p) || ""; const errs = Sim.cron.check(text, p);
    (w.say = w.say || []).push(...(errs ? [`\x1b[31m${errs.join("\n")}\x1b[0m`, "\x1b[2m[sim] nothing was installed (your old crontab is still active). Fix the line and save again, or run crontab -e again\x1b[0m"] : ["crontab: installing new crontab"]));
    if (!errs) Sim.cron.install(w, h, e.user, text);
  };
}
Sim.man.crontab = "crontab - maintain crontab files for individual users\n\n  crontab -e      edit your crontab (it's installed when you save)\n  crontab -l      list it\n  crontab -r      remove it\n  crontab file    install a file as your crontab\n\nLine format:  m h dom mon dow command\n  */5 * * * *   every 5 minutes\n  0 2 * * *     every day at 02:00\n  30 6 * * 1-5  06:30 on weekdays\n\nJobs run with /bin/sh, in your home directory, with PATH=/usr/bin:/bin.\nOutput is mailed; with no mail system it is DISCARDED, so redirect it: >> /var/log/x.log 2>&1";
Sim.man.cron = Sim.man.crontab;

/* ---------- logrotate ---------- */
Sim.logrotate = {
  parse(text, h) {
    const blocks = []; const toks = String(text).replace(/#.*$/gm, "").split("\n"); let cur = null, script = null, global = {};
    for (let raw of toks) {
      const line = raw.trim(); if (!line) continue;
      if (script) { if (line === "endscript") { cur[script] = (cur[script] || "") ; script = null; } else cur[script] = (cur[script] ? cur[script] + "\n" : "") + line; continue; }
      if (!cur && /\{\s*$/.test(line)) { cur = { paths: line.replace(/\{\s*$/, "").trim().split(/\s+/).filter(Boolean), ...global }; continue; }
      if (cur && line === "}") { blocks.push(cur); cur = null; continue; }
      const [k, ...v] = line.split(/\s+/); const tgt = cur || global;
      if (k === "include" && !cur) { const d = v[0]; for (const n of FS.isDir(h, d) ? FS.ls(h, d) : [d]) { const t = FS.read(h, FS.isDir(h, d) ? d + "/" + n : n); if (t) blocks.push(...Sim.logrotate.parse(t, h).blocks.map(b => ({ ...global, ...b }))); } continue; }
      if (["postrotate", "prerotate", "firstaction", "lastaction"].includes(k)) { if (!cur) return { error: `${k} outside a log block` }; script = k; continue; }
      if (["daily", "weekly", "monthly", "yearly", "hourly"].includes(k)) tgt.freq = k;
      else if (k === "rotate") tgt.rotate = Number(v[0]);
      else if (["size", "maxsize", "minsize"].includes(k)) { const m = String(v[0] || "").match(/^(\d+)([kMG]?)$/i); if (!m) return { error: `unknown unit in '${line}'` }; tgt[k] = Number(m[1]) * ({ "": 1, k: 1024, m: MB, g: GB }[m[2].toLowerCase()]); }
      else if (["compress", "nocompress", "delaycompress", "missingok", "notifempty", "ifempty", "copytruncate", "sharedscripts", "dateext", "nocreate"].includes(k)) tgt[k.replace(/^no(compress|create)$/, "no_$1")] = true;
      else if (k === "create") tgt.create = v.length ? v : true;
      else if (k === "su") tgt.su = v;
      else if (cur) return { error: `unknown option '${k}' -- ignoring line` , line };
    }
    if (cur) return { error: "missing '}'" };
    return { blocks };
  },
  stateFile: "/var/lib/logrotate/status",
  run(x, conf, o) {
    const h = x.h, w = x.w; const text = FS.read(h, conf);
    if (text == null) { x.error(`error: cannot stat ${conf}: No such file or directory`); return 1; }
    const r = Sim.logrotate.parse(text, h); if (r.error) { x.error(`error: ${conf}: ${r.error}`); return 1; }
    if (!x.root && !o.debug) { x.error(`error: error creating output file ${Sim.logrotate.stateFile}.tmp: Permission denied`); return 1; }
    const state = h.lrState = h.lrState || {}; const now = Sim.now(w); const say = s => (o.debug || o.verbose) && x.print(s);
    if (o.debug) x.print("warning: logrotate in debug mode does nothing except printing debug messages!  Consider using verbose mode (-v) instead if this is not what you want.\n");
    say(`reading config file ${conf}`);
    let rotatedAny = false;
    for (const b of r.blocks) {
      say(`\nrotating pattern: ${b.paths.join(" ")}  ${b.size ? b.size + " bytes" : b.freq || "weekly"} (${b.rotate ?? 0} rotations)\nempty log files are ${b.notifempty ? "not " : ""}rotated, old logs are removed`);
      const files = b.paths.flatMap(pt => /[*?]/.test(pt) ? Object.keys(h.fs).filter(k => h.fs[k].t === "f" && new RegExp("^" + pt.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, ".") + "$").test(k)) : [pt]);
      for (const p of files) {
        say(`considering log ${p}`);
        const n = FS.get(h, p); if (!n) { if (b.missingok) { say("  log does not exist -- skipping"); continue; } x.error(`error: stat of ${p} failed: No such file or directory`); continue; }
        const size = FS.size(h, FS.resolve(h, p));
        if (b.notifempty && size === 0) { say("  log does not need rotating (log is empty)"); continue; }
        const last = state[p]; const period = { hourly: 3600000, daily: 86400000, weekly: 7 * 86400000, monthly: 30 * 86400000, yearly: 365 * 86400000 }[b.freq || "weekly"];
        let need = o.force; let why = "";
        if (!need && b.size) { need = size > b.size; why = need ? "" : `  log does not need rotating ('size' directive used and log size is smaller than the size)`; }
        else if (!need) { if (last == null) { if (!o.debug) state[p] = now; why = "  log does not need rotating (log has been already rotated)"; } else { need = now - last >= period; why = need ? "" : "  log does not need rotating (log has been rotated at " + DATE_FMT(last, "%Y-%m-%d %H:%M") + ", which is less than a " + (b.freq || "week").replace(/ly$/, "") + " ago)"; } }
        if (b.maxsize && size > b.maxsize) need = true;
        if (!need) { say(why); continue; }
        say(`  log needs rotating\nrotating log ${p}, log->rotateCount is ${b.rotate ?? 0}`);
        if (o.debug) { say(`renaming ${p} to ${p}.1${b.copytruncate ? " (copytruncate)" : ""}`); continue; }
        rotatedAny = true;
        const N = b.rotate ?? 0; const comp = b.compress && !b.no_compress;
        const nm = k => `${p}.${k}${comp && !(b.delaycompress && k === 1) ? ".gz" : ""}`;
        if (FS.get(h, nm(N))) FS.rm(h, nm(N)); if (FS.get(h, `${p}.${N}`)) FS.rm(h, `${p}.${N}`);
        for (let k = N - 1; k >= 1; k--) { for (const cand of [`${p}.${k}.gz`, `${p}.${k}`]) { const c = h.fs[cand]; if (!c) continue; const to = cand.endsWith(".gz") ? `${p}.${k + 1}.gz` : `${p}.${k + 1}`; h.fs[to] = c; delete h.fs[cand]; Sim.onRename && Sim.onRename(w, h, cand, to); } }
        if (N === 0) { FS.rm(h, p); } else if (b.copytruncate) { FS.write(h, `${p}.1`, n.c, { o: n.o, g: n.g, m: n.m, sz: n.sz }); n.c = ""; delete n.sz; n.mt = now; }
        else { h.fs[`${p}.1`] = n; delete h.fs[p]; Sim.onRename && Sim.onRename(w, h, p, `${p}.1`); if (!b.nocreate) { const cr = Array.isArray(b.create) ? b.create : null; FS.write(h, p, "", { o: cr ? cr[1] : n.o, g: cr ? cr[2] : n.g, m: cr ? parseInt(cr[0], 8) : n.m }); } }
        if (comp) { const target = b.delaycompress ? `${p}.2` : `${p}.1`; const t = h.fs[target]; if (t && t.t === "f") { h.fs[target + ".gz"] = { ...t, c: GZ_MAGIC + (t.c || ""), sz: Math.max(30, Math.round(FS.size(h, target) * 0.25)) }; delete h.fs[target]; Sim.onRename && Sim.onRename(w, h, target, target + ".gz"); } }
        for (const k of Object.keys(h.fs)) { const m = k.match(new RegExp("^" + p.replace(/[.+^${}()|[\]\\]/g, "\\$&") + "\\.(\\d+)(\\.gz)?$")); if (m && Number(m[1]) > N) delete h.fs[k]; }
        state[p] = now;
        if (b.postrotate) { say("running postrotate script"); const sub = Sim.ctx(w, { ...x.f, env: { ...x.f.env } }, { user: "root" }); try { Sim.runList(sub, Sim.parseLine(b.postrotate)); } catch (e) { /* ignore */ } x.errBuf.push(...sub.errBuf); }
      }
    }
    FS.write(h, Sim.logrotate.stateFile, "logrotate state -- version 2\n" + Object.entries(state).map(([p, t]) => `"${p}" ${DATE_FMT(t, "%Y-%-m-%-d-%H:%M:%S").replace(/%-?/g, "")}`).join("\n") + "\n");
    void rotatedAny; return 0;
  }
};
Sim.cmds.logrotate = (x, a) => {
  const [f, ops] = flags(a, "s:"); if (!ops[0]) { x.error("logrotate 3.21.0 - Copyright (C) 1995-2001 Red Hat, Inc.\nUsage: logrotate [-dfv?] [-d|--debug] [-f|--force] [-v|--verbose] <configfile>"); return 1; }
  return Sim.logrotate.run(x, Sim.resolvePath(x.f, ops[0]), { debug: f.d || f.debug, force: f.f || f.force, verbose: f.v || f.verbose });
};
Sim.man.logrotate = "logrotate - rotates, compresses, and removes old log files\n\n  logrotate -d /etc/logrotate.d/app    dry run: show what would happen\n  logrotate -f /etc/logrotate.d/app    force a rotation now\n  logrotate -v /etc/logrotate.conf     run, explaining each step\n\nA config block:\n  /var/log/app/*.log {\n      daily\n      rotate 7\n      compress\n      delaycompress\n      missingok\n      notifempty\n      copytruncate        # or: postrotate / systemctl reload app / endscript\n  }\nIt normally runs once a day from a systemd timer (logrotate.timer).";

/* ---------- git: local merges (with real conflicts), full log, blame ---------- */
{
  const Git = Sim.git;
  Git.ancestors = (store, sha) => { const out = new Set(), q = [sha]; while (q.length) { const s = q.shift(); if (!s || !store[s] || out.has(s)) continue; out.add(s); q.push(store[s].parent, store[s].parent2); } return out; };
  const commit0 = Git.commit;
  Git.commit = (w, r, files, msg, author, parent2) => { r.nseq = (r.nseq || 0) + 1; const sha = commit0(w, r, files, msg, author); r.commits[sha].n = r.nseq; if (parent2) r.commits[sha].parent2 = parent2; return sha; };
  const mergeBase = (store, a, b) => { const A = Git.ancestors(store, a); const q = [b], seen = new Set(); while (q.length) { const s = q.shift(); if (!s || seen.has(s) || !store[s]) continue; seen.add(s); if (A.has(s)) return s; q.push(store[s].parent, store[s].parent2); } return null; };
  const lines = t => (t == null ? null : t.replace(/\n$/, "").split("\n"));
  // three-way merge of one file: returns { text, conflict }
  // line-level three-way merge (diff3): changes on different lines combine; the same lines changed on both sides conflict
  const lcsMap = (B, X) => {
    const n = B.length, m = X.length, d = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) d[i][j] = B[i] === X[j] ? d[i + 1][j + 1] + 1 : Math.max(d[i + 1][j], d[i][j + 1]);
    const map = new Array(n).fill(-1); let i = 0, j = 0;
    while (i < n && j < m) { if (B[i] === X[j]) { map[i] = j; i++; j++; } else if (d[i + 1][j] >= d[i][j + 1]) i++; else j++; }
    return map;
  };
  Git.merge3 = (b, o, t, oursName, theirsName) => {
    if (o === t) return { text: o }; if (o === b) return { text: t }; if (t === b) return { text: o };
    if (o == null || t == null) return { text: o ?? t, conflict: "modify/delete" };
    const B = lines(b) || [], O = lines(o), T = lines(t);
    const mo = lcsMap(B, O), mt = lcsMap(B, T);
    const out = []; let conflict = false, i = 0, j = 0, k = 0;
    const same = (p, q) => p.length === q.length && p.every((v, n) => v === q[n]);
    const chunk = (cb, co, ct) => {
      if (same(co, ct)) out.push(...co); else if (same(co, cb)) out.push(...ct); else if (same(ct, cb)) out.push(...co);
      else { conflict = true; out.push(`<<<<<<< ${oursName}`, ...co, "=======", ...ct, `>>>>>>> ${theirsName}`); }
    };
    for (let k2 = 0; k2 <= B.length; k2++) {
      const stable = k2 === B.length || (mo[k2] >= i && mt[k2] >= j);
      if (!stable) continue;
      const oi = k2 === B.length ? O.length : mo[k2], tj = k2 === B.length ? T.length : mt[k2];
      chunk(B.slice(k, k2), O.slice(i, oi), T.slice(j, tj));
      if (k2 < B.length) out.push(B[k2]);
      i = oi + 1; j = tj + 1; k = k2 + 1;
    }
    return { text: out.join("\n") + "\n", conflict: conflict ? "content" : null };
  };
  const git0 = Sim.cmds.git;
  Sim.cmds.git = (x, a) => {
    const [cmd, ...r] = a; const found = cmd && Git.repoAt(x.h, x.f.cwd);
    if (!found || !["merge", "log", "status", "commit", "add", "blame"].includes(cmd)) return git0(x, a);
    const { dir, r: repo } = found, store = repo.commits, h = x.h, w = x.w, head = () => Git.head(repo);
    const snap = s => Git.snap(store, s); const relOf = p => Sim.resolvePath(x.f, p).slice(dir.length + 1);
    const M = repo.merging;
    switch (cmd) {
      case "merge": {
        if (r.includes("--abort")) { if (!M) { x.error("fatal: There is no merge to abort (MERGE_HEAD missing)."); return 128; } Git.checkoutFiles(h, dir, Git.tree(h, dir), snap(head())); repo.staged = {}; repo.merging = null; return 0; }
        if (r.includes("--continue")) return Sim.cmds.git(x, ["commit"]);
        if (M) { x.error("error: Merging is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict."); return 128; }
        const [f, ops] = flags(r, "m:"); const name = ops[0]; if (!name) { x.error("fatal: No remote for the current branch."); return 128; }
        const other = Git.resolve(repo, name) || (repo.up && repo.up[name.replace(/^origin\//, "")]);
        if (!other || !store[other]) { x.error(`merge: ${name} - not something we can merge`); return 1; }
        const cur = head(); const wf = Git.tree(h, dir), hf = snap(cur);
        const dirty = Object.keys({ ...wf, ...hf }).filter(p => wf[p] !== hf[p] && p in hf);
        if (dirty.length || Object.keys(repo.staged).length) { x.error(`error: Your local changes to the following files would be overwritten by merge:\n\t${(dirty.length ? dirty : Object.keys(repo.staged)).join("\n\t")}\nPlease commit your changes or stash them before you merge.\nAborting`); return 1; }
        if (Git.ancestors(store, cur).has(other)) { x.print("Already up to date."); return 0; }
        const of = snap(other);
        const stat = (A, B) => { const ch = [...new Set([...Object.keys(A), ...Object.keys(B)])].filter(p => A[p] !== B[p]); return ch.map(p => ` ${p} | ${Math.max(1, Math.abs((lines(B[p]) || []).length - (lines(A[p]) || []).length) || 2)} ${"+-"}`).join("\n") + `\n ${ch.length} file${ch.length === 1 ? "" : "s"} changed`; };
        if (!cur || (Git.ancestors(store, other).has(cur) && !f["no-ff"])) {
          Git.checkoutFiles(h, dir, hf, of); repo.branches[repo.branch] = other;
          x.print(`Updating ${(cur || "0000000").slice(0, 7)}..${other.slice(0, 7)}\nFast-forward\n${stat(hf, of)}`); return 0;
        }
        const base = mergeBase(store, cur, other), bf = snap(base);
        const result = {}, conflicts = [];
        for (const p of new Set([...Object.keys(bf), ...Object.keys(hf), ...Object.keys(of)])) {
          const m = Git.merge3(bf[p] ?? null, hf[p] ?? null, of[p] ?? null, "HEAD", name);
          if (m.text != null) result[p] = m.text;
          if (m.conflict) { conflicts.push([p, m.conflict]); if (hf[p] !== of[p] && hf[p] !== bf[p] && of[p] !== bf[p]) x.print(`Auto-merging ${p}`); }
          else if (hf[p] !== of[p] && hf[p] != null && of[p] != null && hf[p] !== bf[p] && of[p] !== bf[p]) x.print(`Auto-merging ${p}`);
        }
        Git.checkoutFiles(h, dir, hf, result);
        const msg = f.m || `Merge branch '${name}'${repo.branch === "main" ? "" : ` into ${repo.branch}`}`;
        if (conflicts.length) {
          repo.merging = { other, name, msg, conflicts: conflicts.map(c => c[0]) };
          for (const [p] of Object.entries(result)) if (!conflicts.some(c => c[0] === p) && result[p] !== hf[p]) repo.staged[p] = result[p];
          for (const p of Object.keys(hf)) if (!(p in result)) repo.staged[p] = null;
          x.print(conflicts.map(([p, k]) => `CONFLICT (${k}): Merge conflict in ${p}`).join("\n") + "\nAutomatic merge failed; fix conflicts and then commit the result.");
          return 1;
        }
        const sha = Git.commit(w, repo, result, msg, "dev", other);
        x.print(`Merge made by the 'ort' strategy.\n${stat(hf, result)}`); void sha; return 0;
      }
      case "add": {
        const code = git0(x, a); if (M && code === 0) { const all = r.some(s => s === "." || s === "-A" || s === "--all"); M.conflicts = M.conflicts.filter(p => !(all || r.filter(s => !s.startsWith("-")).some(s => { const rel = relOf(s); return rel === p || rel === "" || p.startsWith(rel + "/"); }))); }
        return code;
      }
      case "commit": {
        if (!M) return git0(x, a);
        if (M.conflicts.length) { x.error(`error: Committing is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.\nU\t${M.conflicts.join("\nU\t")}`); return 128; }
        const [f] = flags(r, "m:"); const files = { ...snap(head()) }; for (const [p, c] of Object.entries(repo.staged)) { if (c === null) delete files[p]; else files[p] = c; }
        repo.staged = {}; const sha = Git.commit(w, repo, files, f.m || M.msg, "dev", M.other); repo.merging = null;
        x.print(`[${repo.branch} ${sha.slice(0, 7)}] ${f.m || M.msg}`); return 0;
      }
      case "status": {
        if (!M) return git0(x, a);
        const unresolved = M.conflicts; const staged = Object.keys(repo.staged).filter(p => !unresolved.includes(p));
        x.print(`On branch ${repo.branch}\n${unresolved.length ? "You have unmerged paths.\n  (fix conflicts and run \"git commit\")\n  (use \"git merge --abort\" to abort the merge)" : "All conflicts fixed but you are still merging.\n  (use \"git commit\" to conclude merge)"}`);
        if (staged.length) x.print("\nChanges to be committed:\n" + staged.map(p => C.green(`\tmodified:   ${p}`)).join("\n"));
        if (unresolved.length) x.print("\nUnmerged paths:\n  (use \"git add <file>...\" to mark resolution)\n" + unresolved.map(p => C.red(`\tboth modified:   ${p}`)).join("\n"));
        return 0;
      }
      case "log": {
        const one = r.includes("--oneline"), graph = r.includes("--graph"), all = r.includes("--all");
        const nArg = r.find(s => /^-\d+$/.test(s)); const n = nArg ? Number(nArg.slice(1)) : r.includes("-n") ? Number(r[r.indexOf("-n") + 1]) : 30;
        const refArg = r.find(s => !s.startsWith("-") && !/^\d+$/.test(s)); const start = refArg ? Git.resolve(repo, refArg) : head();
        if (!start) { x.error(refArg ? `fatal: ambiguous argument '${refArg}': unknown revision or path not in the working tree.` : `fatal: your current branch '${repo.branch}' does not have any commits yet`); return 128; }
        const set = new Set(Git.ancestors(store, start)); if (all) for (const b of Object.values(repo.branches)) Git.ancestors(store, b).forEach(s => set.add(s));
        const depth = {}; for (const sh of set) depth[sh] = Git.ancestors(store, sh).size; // same time? the one further down the history is newer
        const list = [...set].map(s => store[s]).sort((p, q) => (q.t - p.t) || (depth[q.sha] - depth[p.sha]) || ((q.n || 0) - (p.n || 0))).slice(0, n);
        const deco = sha => { const d = []; if (sha === head()) d.push(`HEAD -> ${repo.branch}`); for (const [b, s] of Object.entries(repo.branches)) if (s === sha && b !== repo.branch) d.push(b); if (repo.up) for (const [b, s] of Object.entries(repo.up)) if (s === sha) d.push(`origin/${b}`); return d.length ? C.yellow(" (") + d.map(z => C.cyan(z)).join(C.yellow(", ")) + C.yellow(")") : ""; };
        const fmtT = t => Sim.fmtDate(SIM_BASE + t * SIM_TICK_MS).replace(" UTC", " +0000");
        for (const c of list) {
          const g = graph ? (c.parent2 ? "*   " : "* ") : "";
          if (one) x.print(`${g}${C.yellow(c.sha.slice(0, 7))}${deco(c.sha)} ${c.msg}`);
          else { x.print(`${g}${C.yellow("commit " + c.sha)}${deco(c.sha)}`); if (c.parent2) x.print(`${graph ? "| " : ""}Merge: ${c.parent.slice(0, 7)} ${c.parent2.slice(0, 7)}`); x.print(`${graph ? "| " : ""}Author: ${c.author} <${c.author}@catshop.example>\n${graph ? "| " : ""}Date:   ${fmtT(c.t)}\n${graph ? "|" : ""}\n${graph ? "| " : ""}    ${c.msg}\n${graph ? "|" : ""}`); }
        }
        return 0;
      }
      case "blame": {
        const file = r.filter(s => !s.startsWith("-"))[0]; if (!file) { x.error("usage: git blame <file>"); return 129; }
        const rel = relOf(file); const chain = [...Git.ancestors(store, head())].map(s => store[s]).sort((p, q) => (p.t - q.t) || ((p.n || 0) - (q.n || 0)));
        let owners = []; let prev = null;
        for (const c of chain) { const t = c.files[rel]; if (t == null) { owners = []; prev = null; continue; } const L = lines(t); const prevL = prev ? lines(prev) : []; owners = L.map((ln, i) => { const j = prevL.indexOf(ln); return j >= 0 && owners[j] ? owners[j] : c; }); prev = t; }
        if (!prev) { x.error(`fatal: no such path '${rel}' in HEAD`); return 128; }
        lines(prev).forEach((ln, i) => { const c = owners[i]; x.print(`${C.yellow(c.sha.slice(0, 8))} (${c.author.padEnd(6)} ${DATE_FMT(SIM_BASE + c.t * SIM_TICK_MS, "%F %T")} +0000 ${String(i + 1).padStart(3)}) ${ln}`); });
        return 0;
      }
    }
    return git0(x, a);
  };
}

/* ---------- awk: a real (small) awk ----------
   rules `pattern { action }`, BEGIN/END, /regex/, comparisons, && || !, ~ !~, fields ($1, $NF), NR NF FS OFS,
   variables, associative arrays, ++ += etc, print/printf, if/else, for (k in arr), for(;;), next,
   length() substr() tolower() toupper() int() index() split() sub() gsub() sprintf() */
Sim.awk = (() => {
  const lex = src => {
    const t = []; let i = 0; let lastSig = null;
    const regexOk = () => !lastSig || /^(op:[^)\]]|kw|nl|;|\{|\(|,)/.test(lastSig.k === "op" ? "op:" + lastSig.v : lastSig.k === "punct" ? lastSig.v : lastSig.k);
    while (i < src.length) {
      const c = src[i];
      if (c === " " || c === "\t") { i++; continue; }
      if (c === "\\" && src[i + 1] === "\n") { i += 2; continue; }
      if (c === "#") { while (i < src.length && src[i] !== "\n") i++; continue; }
      if (c === "\n" || c === ";") { t.push(lastSig = { k: c === ";" ? ";" : "nl" }); i++; continue; }
      if (c === '"') { let j = i + 1, s = ""; while (j < src.length && src[j] !== '"') { if (src[j] === "\\") { const n = src[++j]; s += n === "n" ? "\n" : n === "t" ? "\t" : n; } else s += src[j]; j++; } t.push(lastSig = { k: "str", v: s }); i = j + 1; continue; }
      if (c === "/" && regexOk()) { let j = i + 1, s = ""; while (j < src.length && src[j] !== "/") { if (src[j] === "\\" && src[j + 1] === "/") { s += "/"; j += 2; continue; } s += src[j++]; } t.push(lastSig = { k: "re", v: s }); i = j + 1; continue; }
      const num = src.slice(i).match(/^\d+(\.\d+)?([eE][-+]?\d+)?/); if (num) { t.push(lastSig = { k: "num", v: Number(num[0]) }); i += num[0].length; continue; }
      const id = src.slice(i).match(/^[A-Za-z_]\w*/); if (id) { const w = id[0]; t.push(lastSig = ["BEGIN", "END", "if", "else", "for", "in", "while", "print", "printf", "next", "exit", "delete", "getline"].includes(w) ? { k: "kw", v: w } : { k: "id", v: w }); i += w.length; continue; }
      const op = src.slice(i).match(/^(\+\+|--|\+=|-=|\*=|\/=|%=|==|!=|<=|>=|&&|\|\||!~|[-+*/%<>!~=?:$(){}[\],|])/);
      if (op) { const v = op[0]; t.push(lastSig = "{}(),".includes(v) && v.length === 1 && "{}".includes(v) ? { k: "punct", v } : { k: "op", v }); i += v.length; continue; }
      throw new Error(`awk: syntax error at source line 1: unexpected character '${c}'`);
    }
    t.push({ k: "eof" }); return t;
  };
  const parse = src => {
    const T = lex(src); let p = 0;
    const peek = () => T[p], next = () => T[p++];
    const is = (k, v) => T[p].k === k && (v === undefined || T[p].v === v);
    const isOp = v => T[p].k === "op" && T[p].v === v;
    const eat = (k, v) => { if (!is(k, v)) throw new Error(`awk: syntax error at source line 1 near '${T[p].v ?? T[p].k}'`); return next(); };
    const skipNl = () => { while (is("nl") || is(";")) p++; };
    const skipNlOnly = () => { while (is("nl")) p++; };
    // expressions
    const primary = () => {
      const t = peek();
      if (t.k === "num") { p++; return { n: "num", v: t.v }; }
      if (t.k === "str") { p++; return { n: "str", v: t.v }; }
      if (t.k === "re") { p++; return { n: "match", l: { n: "field", e: { n: "num", v: 0 } }, re: { n: "str", v: t.v }, neg: false, bare: true }; }
      if (t.k === "op" && t.v === "$") { p++; return { n: "field", e: unaryLevel(true) }; }
      if (t.k === "op" && t.v === "(") { p++; const e = expr(); eat("op", ")"); return { n: "group", e }; }
      if (t.k === "op" && (t.v === "!" || t.v === "-" || t.v === "+")) { p++; return { n: "un", op: t.v, e: unaryLevel() }; }
      if (t.k === "op" && (t.v === "++" || t.v === "--")) { p++; const lv = primary(); return { n: "preinc", op: t.v, lv }; }
      if (t.k === "id") {
        p++;
        if (isOp("(") ) { p++; const args = []; if (!isOp(")")) { args.push(expr()); while (isOp(",")) { p++; args.push(expr()); } } eat("op", ")"); return { n: "call", f: t.v, args }; }
        if (isOp("[")) { p++; const ks = [expr()]; while (isOp(",")) { p++; ks.push(expr()); } eat("op", "]"); return { n: "idx", a: t.v, k: ks }; }
        return { n: "var", v: t.v };
      }
      throw new Error(`awk: syntax error at source line 1 near '${t.v ?? t.k}'`);
    };
    const postfix = () => { const e = primary(); if (isOp("++") || isOp("--")) { const op = next().v; return { n: "postinc", op, lv: e }; } return e; };
    const unaryLevel = (fieldOnly) => fieldOnly ? (isOp("(") ? primary() : (is("num") || is("id") || isOp("$")) ? primary() : primary()) : postfix();
    const mul = () => { let e = unaryLevel(); while (isOp("*") || isOp("/") || isOp("%")) { const op = next().v; e = { n: "bin", op, l: e, r: unaryLevel() }; } return e; };
    const add = () => { let e = mul(); while (isOp("+") || isOp("-")) { const op = next().v; e = { n: "bin", op, l: e, r: mul() }; } return e; };
    const startsValue = () => { const t = peek(); return t.k === "num" || t.k === "str" || t.k === "id" || (t.k === "op" && (t.v === "$" || t.v === "(" || t.v === "!" || t.v === "-" || t.v === "++" || t.v === "--")); };
    const concat = (noIn) => { let e = add(); while (startsValue() && !(noIn && is("kw", "in"))) { if (isOp("-") || isOp("!")) break; e = { n: "cat", l: e, r: add() }; } return e; };
    const cmp = (noGt) => { let e = concat(); while (isOp("<") || isOp("<=") || isOp("==") || isOp("!=") || isOp(">=") || (isOp(">") && !noGt)) { const op = next().v; e = { n: "bin", op, l: e, r: concat() }; } return e; };
    const matchE = (noGt) => { let e = cmp(noGt); while (isOp("~") || isOp("!~")) { const neg = next().v === "!~"; const r = cmp(noGt); e = { n: "match", l: e, re: r.bare ? r.re : r, neg }; } return e; };
    const inE = (noGt) => { let e = matchE(noGt); while (is("kw", "in")) { p++; e = { n: "in", k: e, a: next().v }; } return e; };
    const andE = (noGt) => { let e = inE(noGt); while (isOp("&&")) { p++; skipNlOnly(); e = { n: "and", l: e, r: inE(noGt) }; } return e; };
    const orE = (noGt) => { let e = andE(noGt); while (isOp("||")) { p++; skipNlOnly(); e = { n: "or", l: e, r: andE(noGt) }; } return e; };
    const tern = (noGt) => { const c = orE(noGt); if (isOp("?")) { p++; const a = tern(noGt); eat("op", ":"); return { n: "tern", c, a, b: tern(noGt) }; } return c; };
    const expr = (noGt) => { const e = tern(noGt); if (["=", "+=", "-=", "*=", "/=", "%="].some(o => isOp(o)) && ["var", "idx", "field"].includes(e.n)) { const op = next().v; return { n: "assign", op, lv: e, r: expr(noGt) }; } return e; };
    // statements
    const simpleEnd = () => { if (is(";") || is("nl")) { p++; return; } if (is("punct", "}") || is("eof")) return; throw new Error(`awk: syntax error at source line 1 near '${T[p].v ?? T[p].k}'`); };
    const stmt = () => {
      skipNl();
      if (is("punct", "{")) return block();
      if (is("kw", "if")) { p++; eat("op", "("); const c = expr(); eat("op", ")"); skipNlOnly(); const a = stmt(); let b = null; const save = p; skipNl(); if (is("kw", "else")) { p++; b = stmt(); } else p = save; return { n: "if", c, a, b }; }
      if (is("kw", "while")) { p++; eat("op", "("); const c = expr(); eat("op", ")"); skipNlOnly(); return { n: "while", c, body: stmt() }; }
      if (is("kw", "for")) {
        p++; eat("op", "(");
        if (T[p].k === "id" && T[p + 1].k === "kw" && T[p + 1].v === "in" && T[p + 2].k === "id" && T[p + 3].k === "op" && T[p + 3].v === ")") { const v = next().v; p++; const a = next().v; p++; skipNlOnly(); return { n: "forin", v, a, body: stmt() }; }
        const init = is(";") ? null : expr(); eat(";"); const c = is(";") ? null : expr(); eat(";"); const inc = isOp(")") ? null : expr(); eat("op", ")"); skipNlOnly();
        return { n: "for", init, c, inc, body: stmt() };
      }
      if (is("kw", "print") || is("kw", "printf")) { const kind = next().v; const args = []; const paren = isOp("(") && (() => { let d = 0, q = p; for (; q < T.length; q++) { if (T[q].k === "op" && T[q].v === "(") d++; else if (T[q].k === "op" && T[q].v === ")") { if (--d === 0) break; } } const after = T[q + 1]; return after && (after.k === ";" || after.k === "nl" || (after.k === "punct" && after.v === "}") || after.k === "eof" || (after.k === "op" && (after.v === ">" || after.v === "|"))); })();
        if (paren) { p++; if (!isOp(")")) { args.push(expr()); while (isOp(",")) { p++; args.push(expr()); } } eat("op", ")"); }
        else if (!(is(";") || is("nl") || is("punct", "}") || is("eof") || isOp(">"))) { args.push(expr(true)); while (isOp(",")) { p++; args.push(expr(true)); } }
        let to = null; if (isOp(">") || isOp(">>")) { next(); to = concat(); }
        simpleEnd(); return { n: kind, args, to };
      }
      if (is("kw", "next")) { p++; simpleEnd(); return { n: "next" }; }
      if (is("kw", "exit")) { p++; const e = (is(";") || is("nl") || is("punct", "}") || is("eof")) ? null : expr(); simpleEnd(); return { n: "exit", e }; }
      if (is("kw", "delete")) { p++; const a = next().v; let k = null; if (isOp("[")) { p++; k = expr(); eat("op", "]"); } simpleEnd(); return { n: "delete", a, k }; }
      if (is(";")) { p++; return { n: "nop" }; }
      const e = expr(); simpleEnd(); return { n: "expr", e };
    };
    const block = () => { eat("punct", "{"); const body = []; skipNl(); while (!is("punct", "}")) { if (is("eof")) throw new Error("awk: syntax error: missing }"); body.push(stmt()); skipNl(); } eat("punct", "}"); return { n: "block", body }; };
    const rules = [];
    skipNl();
    while (!is("eof")) {
      let pat = null, kind = "main";
      if (is("kw", "BEGIN")) { p++; kind = "begin"; } else if (is("kw", "END")) { p++; kind = "end"; } else if (!is("punct", "{")) { pat = expr(); if (isOp(",")) { p++; pat = { n: "range", a: pat, b: expr(), on: false }; } }
      skipNlOnly();
      const action = is("punct", "{") ? block() : null;
      rules.push({ kind, pat, action }); skipNl();
    }
    return rules;
  };
  const run = (src, input, o) => {
    const rules = parse(src); let buf = ""; const out = { push: t => { buf += t.endsWith("\u0001") ? t.slice(0, -1) : t + V.ORS; } }; const V = { NR: 0, NF: 0, FS: o.FS ?? " ", OFS: " ", ORS: "\n", ...o.vars }; const A = {}; let fields = [""];
    const num = v => { if (typeof v === "number") return v; const m = String(v ?? "").trim().match(/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?/); return m ? Number(m[0]) : 0; };
    const str = v => typeof v === "number" ? (Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(6)))) : String(v ?? "");
    const looksNum = v => typeof v === "number" || /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(String(v));
    const split = (line, fs) => fs === " " ? line.trim().split(/\s+/).filter(Boolean) : line.split(fs.length === 1 && fs !== "\\" ? fs : new RegExp(fs));
    const setRecord = line => { fields = [line, ...split(line, V.FS)]; V.NF = fields.length - 1; };
    const rebuild = () => { fields[0] = fields.slice(1).join(V.OFS); };
    let steps = 0; const NEXT = {}, EXIT = {};
    const ev = e => {
      if (++steps > 200000) throw new Error("awk: [sim] program ran too long");
      switch (e.n) {
        case "num": case "str": return e.v;
        case "group": return ev(e.e);
        case "field": { const i = num(ev(e.e)); return i === 0 ? fields[0] : fields[i] ?? ""; }
        case "var": return e.v === "NF" ? V.NF : V[e.v] ?? "";
        case "idx": { const k = e.k.map(x => str(ev(x))).join("\u001c"); const a = A[e.a] || (A[e.a] = {}); return a[k] ?? ""; }
        case "un": { const v = ev(e.e); return e.op === "!" ? (truthy(v) ? 0 : 1) : e.op === "-" ? -num(v) : num(v); }
        case "bin": {
          const l = ev(e.l), r = ev(e.r);
          if (["+", "-", "*", "/", "%"].includes(e.op)) { const a = num(l), b = num(r); if ((e.op === "/" || e.op === "%") && b === 0) throw new Error("awk: division by zero"); return { "+": a + b, "-": a - b, "*": a * b, "/": a / b, "%": a % b }[e.op]; }
          const both = looksNum(l) && looksNum(r); const a = both ? num(l) : str(l), b = both ? num(r) : str(r);
          return ({ "<": a < b, "<=": a <= b, ">": a > b, ">=": a >= b, "==": a === b, "!=": a !== b }[e.op]) ? 1 : 0;
        }
        case "cat": return str(ev(e.l)) + str(ev(e.r));
        case "match": { const reSrc = str(ev(e.re)); let ok; try { ok = new RegExp(reSrc).test(str(ev(e.l))); } catch (er) { throw new Error(`awk: bad regex: ${reSrc}`); } return (e.neg ? !ok : ok) ? 1 : 0; }
        case "in": { const a = A[e.a] || {}; return str(ev(e.k)) in a ? 1 : 0; }
        case "and": return truthy(ev(e.l)) && truthy(ev(e.r)) ? 1 : 0;
        case "or": return truthy(ev(e.l)) || truthy(ev(e.r)) ? 1 : 0;
        case "tern": return truthy(ev(e.c)) ? ev(e.a) : ev(e.b);
        case "assign": { const r = ev(e.r); const cur = e.op === "=" ? null : num(get(e.lv)); const v = e.op === "=" ? r : { "+=": cur + num(r), "-=": cur - num(r), "*=": cur * num(r), "/=": cur / num(r), "%=": cur % num(r) }[e.op]; set(e.lv, v); return v; }
        case "postinc": { const v = num(get(e.lv)); set(e.lv, e.op === "++" ? v + 1 : v - 1); return v; }
        case "preinc": { const v = num(get(e.lv)) + (e.op === "++" ? 1 : -1); set(e.lv, v); return v; }
        case "call": return call(e.f, e.args);
        case "range": { if (!e.on) { if (truthy(ev(e.a))) { e.on = !truthy(ev(e.b)); return 1; } return 0; } if (truthy(ev(e.b))) e.on = false; return 1; }
      }
      throw new Error("awk: unsupported expression");
    };
    const truthy = v => typeof v === "number" ? v !== 0 : looksNum(v) && String(v).trim() !== "" ? num(v) !== 0 : String(v) !== "";
    const get = lv => ev(lv);
    const set = (lv, v) => {
      if (lv.n === "var") { if (lv.v === "NF") { V.NF = num(v); fields = fields.slice(0, V.NF + 1); rebuild(); } else V[lv.v] = v; }
      else if (lv.n === "idx") { const k = lv.k.map(x => str(ev(x))).join("\u001c"); (A[lv.a] || (A[lv.a] = {}))[k] = v; }
      else if (lv.n === "field") { const i = num(ev(lv.e)); if (i === 0) setRecord(str(v)); else { while (fields.length <= i) fields.push(""); fields[i] = str(v); V.NF = Math.max(V.NF, i); rebuild(); } }
    };
    const fmt = (f, args) => { let k = 0; return str(f).replace(/%(-?)(\d*)(?:\.(\d+))?([sdifgxc%])/g, (m, left, wid, prec, c) => { if (c === "%") return "%"; const v = args[k++]; let s = c === "d" || c === "i" ? String(Math.trunc(num(v))) : c === "f" ? num(v).toFixed(prec ?? 6) : c === "g" ? String(Number(num(v).toPrecision(prec || 6))) : c === "x" ? Math.trunc(num(v)).toString(16) : c === "c" ? (typeof v === "number" ? String.fromCharCode(v) : str(v)[0] || "") : (prec ? str(v).slice(0, Number(prec)) : str(v)); if (wid) s = left ? s.padEnd(Number(wid)) : s.padStart(Number(wid)); return s; }); };
    const call = (f, args) => {
      const a = i => ev(args[i]);
      switch (f) {
        case "length": return args.length ? (args[0].n === "var" && A[args[0].v] ? Object.keys(A[args[0].v]).length : str(a(0)).length) : fields[0].length;
        case "substr": { const s = str(a(0)), st = Math.max(1, Math.round(num(a(1)))); return args.length > 2 ? s.substr(st - 1, Math.max(0, Math.round(num(a(2))) - Math.max(0, 1 - Math.round(num(a(1)))))) : s.slice(st - 1); }
        case "tolower": return str(a(0)).toLowerCase(); case "toupper": return str(a(0)).toUpperCase();
        case "int": return Math.trunc(num(a(0))); case "sqrt": return Math.sqrt(num(a(0))); case "index": return str(a(0)).indexOf(str(a(1))) + 1;
        case "sprintf": return fmt(a(0), args.slice(1).map(ev));
        case "split": { const parts = split(str(a(0)), args[2] ? str(a(2)) : V.FS); const name = args[1].v; A[name] = {}; parts.forEach((v, i) => (A[name][String(i + 1)] = v)); return parts.length; }
        case "sub": case "gsub": { const re = args[0].n === "match" ? new RegExp(args[0].re.v, f === "gsub" ? "g" : "") : new RegExp(str(a(0)), f === "gsub" ? "g" : ""); const tgt = args[2] || { n: "field", e: { n: "num", v: 0 } }; const s = str(get(tgt)); let count = 0; const rep = str(a(1)); const r = s.replace(re, m => { count++; return rep.replace(/&/g, m); }); set(tgt, r); return count; }
        case "match": { const m = str(a(0)).match(new RegExp(args[1].n === "match" ? args[1].re.v : str(a(1)))); V.RSTART = m ? m.index + 1 : 0; V.RLENGTH = m ? m[0].length : -1; return V.RSTART; }
        case "system": return 0;
      }
      throw new Error(`awk: calling undefined function ${f}`);
    };
    const exec = s => {
      switch (s.n) {
        case "block": for (const t of s.body) exec(t); return;
        case "expr": ev(s.e); return;
        case "print": { const parts = s.args.length ? s.args.map(e => str(ev(e))) : [fields[0]]; out.push(parts.join(V.OFS)); return; }
        case "printf": { if (!s.args.length) return; const t = fmt(ev(s.args[0]), s.args.slice(1).map(ev)); out.push(t + "\u0001"); return; }
        case "if": if (truthy(ev(s.c))) exec(s.a); else if (s.b) exec(s.b); return;
        case "while": { let n = 0; while (truthy(ev(s.c))) { if (++n > 100000) throw new Error("awk: [sim] loop ran too long"); exec(s.body); } return; }
        case "for": { if (s.init) ev(s.init); let n = 0; while (!s.c || truthy(ev(s.c))) { if (++n > 100000) throw new Error("awk: [sim] loop ran too long"); exec(s.body); if (s.inc) ev(s.inc); } return; }
        case "forin": { for (const k of Object.keys(A[s.a] || {})) { V[s.v] = k; exec(s.body); } return; }
        case "next": throw NEXT;
        case "exit": throw EXIT;
        case "delete": if (s.k) delete (A[s.a] || {})[str(ev(s.k))]; else A[s.a] = {}; return;
        case "nop": return;
      }
    };
    try {
      for (const r of rules.filter(r => r.kind === "begin")) exec(r.action);
      const main = rules.filter(r => r.kind === "main");
      if (main.length || rules.some(r => r.kind === "end")) {
        for (const line of input) {
          V.NR++; setRecord(line);
          try { for (const r of main) { if (!r.pat || truthy(ev(r.pat))) { if (r.action) exec(r.action); else out.push(fields[0]); } } } catch (e) { if (e !== NEXT) throw e; }
        }
      }
    } catch (e) { if (e !== EXIT) throw e; }
    try { for (const r of rules.filter(r => r.kind === "end")) exec(r.action); } catch (e) { if (e !== EXIT) throw e; }
    const res = buf.split("\n"); if (res[res.length - 1] === "") res.pop(); return res;
  };
  return { run, parse };
})();
Sim.cmds.awk = (x, a) => {
  let FS = null; const vars = {}; let i = 0; let prog = null; const files = [];
  for (; i < a.length; i++) {
    const s = a[i];
    if (prog === null && s === "-F") { FS = a[++i]; continue; }
    if (prog === null && s.startsWith("-F")) { FS = s.slice(2); continue; }
    if (prog === null && s === "-v") { const [k, ...v] = a[++i].split("="); vars[k] = v.join("="); continue; }
    if (prog === null) { prog = s; continue; }
    files.push(s);
  }
  if (prog === null) { x.error("usage: awk [-F fs][-v var=value][prog | -f progfile][file ...]"); return 2; }
  if (FS === "\\t" || FS === "t") FS = "\t";
  const input = (files.length ? readIn(x, files, "awk") : readIn(x, [], "awk")).flatMap(r => lines(r.text));
  try { const out = Sim.awk.run(prog, input, { FS: FS ?? " ", vars }); if (out.length) x.print(out.join("\n")); return 0; }
  catch (e) { x.error(String(e.message || e)); return 2; }
};

/* ---------- sort -h (human sizes like 1.5G, 200M, 3K) ---------- */
{
  const sort0 = Sim.cmds.sort;
  const hum = v => { const m = String(v).trim().match(/^([\d.]+)\s*([KMGTP]?)/i); return m ? Number(m[1]) * Math.pow(1024, " KMGTP".indexOf((m[2] || " ").toUpperCase())) : 0; };
  Sim.cmds.sort = (x, a) => {
    const f = a.filter(s => /^-[a-zA-Z]+$/.test(s)).join("");
    if (!/h/.test(f)) return sort0(x, a);
    const rev = /r/.test(f); const files = a.filter(s => !s.startsWith("-"));
    const L = (files.length ? readIn(x, files, "sort") : readIn(x, [], "sort")).flatMap(r => lines(r.text));
    L.sort((p, q) => (hum(p) - hum(q)) * (rev ? -1 : 1)); if (L.length) x.print(L.join("\n")); return 0;
  };
}

/* ---------- "/" is always a directory; run-parts (used by /etc/crontab) ---------- */
{
  const isDir0 = FS.isDir; FS.isDir = (h, p) => Sim.norm(p) === "/" || isDir0(h, p);
  const get0 = FS.get; FS.get = (h, p, follow = true) => (p === "/" ? (h.fs["/"] || { t: "d", m: 0o755, o: "root", g: "root" }) : get0(h, p, follow));
}
Sim.cmds["run-parts"] = (x, a) => {
  const dir = a.filter(s => !s.startsWith("-"))[0]; if (!dir) { x.error("run-parts: missing operand"); return 1; }
  const p = Sim.resolvePath(x.f, dir); if (!FS.isDir(x.h, p)) { x.error(`run-parts: failed to open directory ${dir}: No such file or directory`); return 1; }
  let code = 0;
  for (const n of FS.ls(x.h, p)) { if (!/^[\w-]+$/.test(n)) continue; const f = p + "/" + n; if (!FS.can(x.h, x.user, f, 1)) continue; if (a.includes("--report")) x.print(`${f}:`); const c = Sim.runScript(x, f, [], true); if (c) code = c; }
  return code;
};

/* ---------- code: open a folder (or a file) in the VS Code-style editor ---------- */
Sim.cmds.code = (x, a) => {
  const t = a.filter(s => !s.startsWith("-"))[0] || ".";
  if (x.f.ctr || x.f.k8s) { x.error("[sim] the code editor works on hosts; inside a container use vi or nano"); return 1; }
  const p = Sim.resolvePath(x.f, t);
  let dir = p, file = null;
  if (!FS.isDir(x.h, p)) { dir = Sim.dirname(p); file = p; if (!FS.isDir(x.h, dir)) { x.error(`code: ${t}: No such file or directory (create the folder first: mkdir -p ${Sim.dirname(t)})`); return 1; } if (FS.get(x.h, p) && !FS.can(x.h, x.user, p, 4)) { x.error(`code: ${t}: Permission denied`); return 1; } }
  if (!FS.can(x.h, x.user, dir, 4)) { x.error(`code: ${dir}: Permission denied`); return 1; }
  x.w.editor = { host: x.f.host, path: file || dir, dir, file, workspace: true, user: x.user };
  if (x.h.name !== "laptop") x.print(C.dim(`[sim] opening ${x.h.name}:${dir} in the editor (like VS Code's Remote SSH)`));
  return 0;
};
Sim.man.code = "code - open a folder or file in the VS Code-style editor\n\n  code .            open the current folder (explorer, tabs, IntelliSense)\n  code file.yaml    open one file (its folder appears in the explorer)\n\nKeys: Ctrl+Space suggestions · Tab/Enter accept · Ctrl+S save · Ctrl+P open file · Ctrl+/ comment · Esc close a popup";
