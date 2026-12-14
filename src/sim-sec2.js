/* ===================== Academy simulator: security tools =====================
   nmap (scan your own servers: which ports answer, which are filtered, which software answers),
   last / lastb / who (who logged in, who failed, who is on right now: read from auth.log and live sessions),
   ufw extras (deny a whole IP, insert a rule at the top, numbered status: rule ORDER matters, first match wins),
   find -perm (world-writable files, SUID files), and fake "binaries" (a crypto-miner and a backdoor) for the
   security exercises, so an intruder's cron job can really start them again after you kill them. */

/* ---------- ufw: deny from an IP, insert at a position, numbered status ---------- */
Sim.fw.allows = (h, port, srcIp) => {
  if (!h.ufw.on) return true;
  const rules = h.ufw.rules.filter(r => (r.ports.includes(String(port)) || r.ports.includes("any")) && (r.from === "any" || Net.inCidr(srcIp || "", r.from)));
  if (rules.length) return rules[0].action !== "deny" && rules[0].action !== "reject";
  return h.ufw.in === "allow";
};
{
  const ufw0 = Sim.cmds.ufw;
  Sim.cmds.ufw = (x, a) => {
    const h = x.h;
    if (a[0] === "status" && a[1] === "numbered") {
      if (!x.root) Sim.die(1, "ERROR: You need to be root to run this script");
      if (!h.ufw.on) { x.print("Status: inactive"); return 0; }
      x.print("Status: active\n\n" + Sim.table([["    ", "To", "Action", "From"], ["    ", "--", "------", "----"], ...h.ufw.rules.map((r, i) => [`[${String(i + 1).padStart(2)}]`, r.label, r.action.toUpperCase() + " IN", r.from === "any" ? "Anywhere" : r.from])]));
      return 0;
    }
    let at = 0, args = a;
    if (a[0] === "insert") { at = Number(a[1]); args = a.slice(2); if (!at || at < 1) { x.error("ERROR: Invalid position '" + (a[1] || "") + "'"); return 1; } if (at > h.ufw.rules.length + 1 && h.ufw.rules.length) { x.error(`ERROR: Invalid position '${at}'`); return 1; } }
    const place = r => { if (at) h.ufw.rules.splice(at - 1, 0, r); else h.ufw.rules.push(r); };
    // "ufw deny from 203.0.113.66": every port, from that address
    if (["allow", "deny", "reject", "limit"].includes(args[0]) && args[1] === "from" && !args.includes("port")) {
      if (!x.root) Sim.die(1, "ERROR: You need to be root to run this script");
      const from = args[2]; if (!from || !/^\d+\.\d+\.\d+\.\d+(\/\d+)?$/.test(from)) { x.error(`ERROR: Bad source address`); return 1; }
      const have = h.ufw.rules.findIndex(q => q.action === args[0] && q.from === from && q.ports.includes("any"));
      if (have >= 0) { x.print(at ? "Skipping inserting existing rule" : "Skipping adding existing rule"); if (at && have + 1 !== at) x.print(C.dim(`[sim] It already exists as rule ${have + 1}, so it wasn't moved. Delete it first (sudo ufw delete ${have + 1}), then insert it again.`)); return 0; }
      place({ action: args[0], ports: ["any"], label: "Anywhere", from });
      x.print(at ? "Rule inserted" : h.ufw.on ? "Rule added" : "Rules updated"); return 0;
    }
    // "ufw delete deny from 203.0.113.66"
    if (a[0] === "delete" && ["allow", "deny", "reject", "limit"].includes(a[1]) && a[2] === "from" && !a.includes("port")) {
      if (!x.root) Sim.die(1, "ERROR: You need to be root to run this script");
      const i = h.ufw.rules.findIndex(q => q.action === a[1] && q.from === a[3] && q.ports.includes("any"));
      if (i < 0) { x.print("Could not delete non-existent rule"); return 1; }
      h.ufw.rules.splice(i, 1); x.print("Rule deleted"); return 0;
    }
    if (at) {
      const n0 = h.ufw.rules.length, code = ufw0(x, args);
      if (h.ufw.rules.length > n0) { const r = h.ufw.rules.pop(); h.ufw.rules.splice(at - 1, 0, r); }
      return code;
    }
    return ufw0(x, a);
  };
}

/* ---------- find -perm ---------- */
// -perm MODE (exactly), -perm -MODE (all these bits), -perm /MODE (any of these bits); MODE is octal (002, 4000) or symbolic (o+w, u+s)
Sim.permMatch = (m, spec) => {
  const kind = spec[0] === "-" ? "all" : spec[0] === "/" || spec[0] === "+" ? "any" : "exact";
  const s = kind === "exact" ? spec : spec.slice(1);
  let bits = 0;
  if (/^[0-7]+$/.test(s)) bits = parseInt(s, 8);
  else for (const part of s.split(",")) {
    const pm = part.match(/^([ugoa]*)[+=]([rwxst]+)$/); if (!pm) return false;
    const who = pm[1] || "a", what = pm[2];
    const per = { r: 4, w: 2, x: 1 };
    for (const c of what) {
      if (c === "s") { if (/[ua]/.test(who)) bits |= 0o4000; if (/[ga]/.test(who)) bits |= 0o2000; continue; }
      if (c === "t") { bits |= 0o1000; continue; }
      if (/[ua]/.test(who)) bits |= per[c] << 6; if (/[ga]/.test(who)) bits |= per[c] << 3; if (/[oa]/.test(who)) bits |= per[c];
    }
  }
  const mode = m & 0o7777;
  return kind === "all" ? (mode & bits) === bits : kind === "any" ? (bits === 0 || (mode & bits) !== 0) : mode === bits;
};

/* ---------- last / lastb / who ---------- */
{
  const authLines = h => (FS.read(h, "/var/log/auth.log") || "").split("\n").filter(Boolean);
  const when = l => l.slice(0, 15);
  const day = s => { const m = s.match(/^(\w{3})\s+(\d+)\s+(\d\d:\d\d)/); if (!m) return s; const d = new Date(Date.UTC(2026, ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].indexOf(m[1]), Number(m[2]))); return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d.getUTCDay()]} ${m[1]} ${m[2].padStart(2)} ${m[3]}`; };
  const sessions = (w, h) => h.procs.map(p => { const m = /^sshd: (\S+)@(pts\/\d+)/.exec(p.cmd || ""); return m ? { user: m[1], tty: m[2], from: p.from || "", t: p.since || "" } : null; }).filter(Boolean);
  Object.assign(Sim.cmds, {
    last(x, a) {
      const h = x.h, [f, ops] = flags(a, "n:"); const n = Number(f.n || (a.find(v => /^-\d+$/.test(v)) || "").slice(1)) || 0;
      let rows = authLines(h).map(l => { const m = /sshd\[\d+\]: Accepted \w+ for (\S+) from (\S+)/.exec(l); return m ? { user: m[1], from: m[2], t: when(l) } : null; }).filter(Boolean).reverse();
      const live = new Set(sessions(x.w, h).map(s => s.user + "@" + s.from));
      if (ops[0]) rows = rows.filter(r => r.user === ops[0]);
      if (n) rows = rows.slice(0, n);
      rows.forEach((r, i) => x.print(`${r.user.padEnd(9)}pts/${String(i % 4).padEnd(7)}${r.from.padEnd(17)}${day(r.t)}   ${live.has(r.user + "@" + r.from) ? "still logged in" : "gone - no logout"}`));
      x.print(`\nwtmp begins ${day(authLines(h)[0] || "Dec  1 00:00:01")}:01 2026`); return 0;
    },
    lastb(x, a) {
      if (!x.root) { x.error("lastb: cannot open /var/log/btmp: Permission denied"); return 1; }
      const h = x.h, [f, ops] = flags(a, "n:"); const n = Number(f.n || (a.find(v => /^-\d+$/.test(v)) || "").slice(1)) || 0;
      let rows = authLines(h).map(l => { const m = /sshd\[\d+\]: Failed password for (?:invalid user )?(\S+) from (\S+)/.exec(l); return m ? { user: m[1], from: m[2], t: when(l) } : null; }).filter(Boolean).reverse();
      if (ops[0]) rows = rows.filter(r => r.user === ops[0]);
      if (n) rows = rows.slice(0, n);
      rows.forEach(r => x.print(`${r.user.slice(0, 8).padEnd(9)}ssh:notty    ${r.from.padEnd(17)}${day(r.t)} - ${day(r.t).slice(-5)}  (00:00)`));
      x.print(`\nbtmp begins ${day(authLines(h)[0] || "Dec  1 00:00:01")}:01 2026`); return 0;
    },
    who(x, a) {
      const h = x.h; const me = { user: x.user, tty: "pts/0", from: h.kind === "laptop" ? "" : "198.51.100.7", t: "2026-12-02 09:12" };
      const rows = [me, ...sessions(x.w, h).filter(s => s.user !== x.user)];
      rows.forEach(r => x.print(`${r.user.padEnd(9)}${r.tty.padEnd(13)}${r.t || "2026-12-02 03:41"}${r.from ? ` (${r.from})` : ""}`)); return 0;
    }
  });
  Sim.cmds.w = (x, a) => { x.print(" 09:12:31 up 14 days,  2:03,  " + (1 + sessions(x.w, x.h).length) + " users,  load average: " + (x.h.procs.some(p => p.cpu > 50) ? "1.02, 0.98, 0.95" : "0.03, 0.05, 0.01") + "\nUSER     TTY      FROM             LOGIN@   IDLE   WHAT"); x.print(`${x.user.padEnd(9)}pts/0    ${(x.h.kind === "laptop" ? "-" : "198.51.100.7").padEnd(17)}09:12    0.00s  w`); sessions(x.w, x.h).filter(s => s.user !== x.user).forEach(s => x.print(`${s.user.slice(0, 8).padEnd(9)}${s.tty.padEnd(9)}${s.from.padEnd(17)}03:41    5:31m  -bash`)); return 0; };
}

/* ---------- nmap ---------- */
{
  const SVC = { 21: "ftp", 22: "ssh", 23: "telnet", 25: "smtp", 53: "domain", 80: "http", 110: "pop3", 111: "rpcbind", 143: "imap", 443: "https", 445: "microsoft-ds", 873: "rsync", 2049: "nfs", 2375: "docker", 3000: "ppp", 3100: "unknown", 3306: "mysql", 3389: "ms-wbt-server", 4444: "krb524", 5000: "upnp", 5432: "postgresql", 5900: "vnc", 6379: "redis", 6443: "sun-sr-https", 8000: "http-alt", 8080: "http-proxy", 8443: "https-alt", 9090: "zeus-admin", 9093: "copycat", 9100: "jetdirect", 9200: "wap-wsp", 10250: "unknown", 11211: "memcache", 27017: "mongod", 31337: "Elite" };
  // nmap's default scan is the 1,000 most common ports: all of these are in that list
  const TOP = new Set([...Object.keys(SVC).map(Number), 8888, 9000, 1433, 1521, 5672, 15672, 9091]);
  const banner = l => {
    const p = l.proc || {}, cmd = p.cmd || "";
    if (p.banner) return p.banner;
    if (/sshd/.test(cmd)) return { svc: "ssh", ver: "OpenSSH 9.6p1 Ubuntu 3ubuntu13.5 (Ubuntu Linux; protocol 2.0)" };
    if (/nginx/.test(cmd)) return { svc: l.port === 443 ? "ssl/http" : "http", ver: "nginx 1.24.0 (Ubuntu)" };
    if (/caddy/.test(cmd)) return { svc: l.port === 443 ? "ssl/http" : "http", ver: "Caddy httpd" };
    if (/postgres/.test(cmd)) return { svc: "postgresql", ver: "PostgreSQL DB 16.3 - 16.6" };
    if (/redis/.test(cmd)) return { svc: "redis", ver: "Redis key-value store 7.0.15" };
    if (/node|npm/.test(cmd)) return { svc: "http", ver: "Node.js Express framework" };
    if (/docker-proxy/.test(cmd)) return { svc: SVC[l.port] || "unknown", ver: "" };
    return { svc: SVC[l.port] || "unknown", ver: "" };
  };
  const parsePorts = s => { if (s === "-") return "all"; const out = []; for (const part of String(s).split(",")) { const m = part.replace(/^[TU]:/, "").match(/^(\d+)(?:-(\d+))?$/); if (!m) return null; const a = Number(m[1]), b = Number(m[2] || m[1]); for (let p = a; p <= Math.min(b, 65535); p++) out.push(p); } return out; };
  const ipNum = ip => ip.split(".").reduce((t, o) => t * 256 + Number(o), 0);
  Sim.cmds.nmap = (x, a) => {
    const w = x.w, from = x.h;
    if (!a.length) { x.print("Nmap 7.94SVN ( https://nmap.org )\nUsage: nmap [Scan Type(s)] [Options] {target specification}\n  -sn: Ping scan (find hosts, no port scan)    -p <ports>: e.g. -p22,80 or -p- (all ports)\n  -sV: Detect service versions               -F: Fast mode (fewer ports)\n  -Pn: Treat all hosts as online             --open: Only show open ports\nEXAMPLES:\n  nmap -sV web1\n  nmap -sn 10.0.0.0/24\n  nmap -p- 203.0.113.10\n" + C.dim("[sim] Only scan machines you own or have written permission to test. Scanning other people's servers can be illegal.")); return 0; }
    let ports = null, sV = false, sn = false, open = false, Pn = false, fast = false; const targets = [];
    for (let i = 0; i < a.length; i++) {
      const v = a[i];
      if (v === "-p") { ports = parsePorts(a[++i]); if (!ports) { x.error("Error #485: Your port specifications are illegal.  Example of proper form: \"-100,200-1024,T:3000-4000,U:60000-\"\nQUITTING!"); return 1; } }
      else if (/^-p./.test(v)) { ports = parsePorts(v.slice(2)); if (!ports) { x.error("Error #485: Your port specifications are illegal.\nQUITTING!"); return 1; } }
      else if (v === "-sV" || v === "-A") sV = true;
      else if (v === "-sn" || v === "-sP") sn = true;
      else if (v === "--open") open = true;
      else if (v === "-Pn") Pn = true;
      else if (v === "-F") fast = true;
      else if (v === "-sS" || v === "-O") { if (!x.root) { x.error("You requested a scan type which requires root privileges.\nQUITTING!"); return 1; } }
      else if (v.startsWith("-")) continue; // -v, -T4, -sT, -n ...
      else targets.push(v);
    }
    if (!targets.length) { x.error("WARNING: No targets were specified, so 0 hosts scanned."); return 1; }
    x.slow();
    x.print(`Starting Nmap 7.94SVN ( https://nmap.org ) at ${new Date(Sim.now(w)).toISOString().slice(0, 16).replace("T", " ")} UTC`);
    // expand targets into { label, ip }
    const list = []; let nIps = 0;
    for (const t of targets) {
      const cm = t.match(/^(\d+\.\d+\.\d+)\.(\d+)\/(\d+)$/);
      if (cm) {
        const bitsN = Number(cm[3]); const size = 2 ** (32 - bitsN); nIps += size;
        const seen = new Set();
        const cands = Object.values(w.hosts).flatMap(h => [h.ip, h.priv].filter(Boolean).map(ip => ({ h, ip })));
        for (const c of cands.filter(c => Net.inCidr(c.ip, t)).sort((p, q) => ipNum(p.ip) - ipNum(q.ip))) if (!seen.has(c.ip)) { seen.add(c.ip); list.push({ label: `${c.h.name} (${c.ip})`, ip: c.ip, sweep: true }); }
        continue;
      }
      nIps++;
      const r = Net.resolve(w, from, t);
      if (r.err) { x.print(`Failed to resolve "${t}".`); continue; }
      list.push({ label: r.ip === t ? t : `${t} (${r.ip})`, ip: r.ip });
    }
    let up = 0;
    for (const t of list) {
      const loop = t.ip.startsWith("127.") || t.ip === from.ip || t.ip === from.priv;
      const node = loop ? { kind: "host", host: from } : Net.find(w, t.ip);
      const dest = node && node.host;
      const reachable = !!node && (loop || Net.routable(w, from, t.ip, node)) && (!dest || (dest.up !== false && !dest.stopped));
      if (!reachable) { if (!t.sweep) x.print(`Note: Host seems down. If it is really up, but blocking our ping probes, try -Pn`); continue; }
      up++;
      x.print(`Nmap scan report for ${t.label}\nHost is up (0.0${Sim.int ? Sim.int(w, 11, 89) : 42}s latency).`);
      if (sn) continue;
      const lst = dest ? Net.listeners(w, dest).filter(l => loop || l.addr !== "127.0.0.1") : [];
      let cands = ports === "all" ? [...new Set(lst.map(l => l.port))] : ports ? ports : [...new Set(lst.map(l => l.port))].filter(p => (fast ? p < 1024 || [3306, 5432, 6379, 8080, 8443].includes(p) : p < 1024 || TOP.has(p)));
      const filteredHost = dest && dest.ufw && dest.ufw.on && dest.ufw.in !== "allow" && !loop;
      if (filteredHost && (ports === null || ports === "all")) {
        // a default-deny firewall: also show the well-known ports it lets through (they answer "closed" when nothing listens)
        cands = [...new Set([...cands, ...[22, 80, 443].filter(p => Sim.fw.allows(dest, p, Net.srcIp ? Net.srcIp(from, t.ip) : from.ip))])];
      }
      const rows = [];
      for (const p of cands.sort((m, n) => m - n)) {
        const r = Net.connect(w, from, t.ip, p);
        const st = !r.err || r.err === "reset" ? "open" : r.err === "refused" ? "closed" : "filtered";
        if (open && st !== "open") continue;
        if (st === "filtered" && filteredHost && !(ports && ports !== "all")) continue;
        const l = st === "open" ? (r.listener && r.listener.proc ? r.listener : lst.find(z => z.port === p) || { port: p }) : { port: p };
        const b = st === "open" ? banner(l) : { svc: SVC[p] || "unknown", ver: "" };
        rows.push([`${p}/tcp`, st, sV && st === "open" ? b.svc : SVC[p] || "unknown", sV && st === "open" ? b.ver : ""]);
      }
      const scanned = ports === "all" ? 65535 : ports ? ports.length : fast ? 100 : 1000;
      const hidden = scanned - rows.length;
      if (hidden > 0 && !(ports && ports !== "all" && !open)) x.print(`Not shown: ${hidden} ${filteredHost ? "filtered tcp ports (no-response)" : "closed tcp ports (conn-refused)"}`);
      if (!rows.length) { x.print(filteredHost ? `All ${scanned} scanned ports on ${t.label} are in ignored states.` : ""); }
      else x.print(Sim.table([sV ? ["PORT", "STATE", "SERVICE", "VERSION"] : ["PORT", "STATE", "SERVICE"], ...rows.map(r => sV ? r : r.slice(0, 3))]));
      if (sV && rows.some(r => r[2] === "ssh" && r[1] === "open")) x.print("Service Info: OS: Linux; CPE: cpe:/o:linux:linux_kernel");
      x.print("");
    }
    if (sV) x.print("Service detection performed. Please report any incorrect results at https://nmap.org/submit/ .");
    x.print(`Nmap done: ${nIps} IP address${nIps === 1 ? "" : "es"} (${up} host${up === 1 ? "" : "s"} up) scanned in ${(1.2 + list.length * (sn ? 0.3 : 2.1) + (ports === "all" ? 9 : 0)).toFixed(2)} seconds`);
    return 0;
  };
  if (Sim.manPages) Sim.manPages.nmap = "nmap - network exploration tool and security / port scanner";
}

/* ---------- fake binaries for the security drills ---------- */
// A file with .elf set runs this handler instead of being read as a script (like a real compiled program).
Sim.elf = {
  // a crypto-miner: burns all the CPU it can get
  miner(x, args, path) {
    const pool = /(\d+\.\d+\.\d+\.\d+):(\d+)/.exec(args.join(" "));
    if (!x.h.procs.some(p => p.sec === "miner")) Sim.spawn(x.w, x.h, { user: x.user, cmd: `${path} ${args.join(" ") || "-B -o pool.minexmr.example:4444 --donate-level 1"}`.trim(), cpu: 97.3, mem: 6.2, sec: "miner", conns: pool ? [{ to: pool[1], port: Number(pool[2]) }] : [] });
    return 0;
  },
  // a backdoor: a hidden program that waits for the attacker to connect
  backdoor(x, args, path) {
    if (!x.h.procs.some(p => p.sec === "backdoor")) Sim.spawn(x.w, x.h, { user: x.user, cmd: `${path} -l 31337`, cpu: 0.1, mem: 0.4, sec: "backdoor", listen: [{ port: 31337, addr: "0.0.0.0" }], banner: { svc: "Elite", ver: "" } });
    return 0;
  }
};
{
  const run0 = Sim.runScript;
  Sim.runScript = (x, path, args, needExec) => {
    const p = Sim.resolvePath(x.f, path); const n = FS.get(x.h, p);
    if (n && n.elf && Sim.elf[n.elf]) { if (needExec && !FS.can(x.h, x.user, p, 1)) { x.error(`bash: ${path}: Permission denied`); return 126; } return Sim.elf[n.elf](x, args, p); }
    return run0(x, path, args, needExec);
  };
}
Sim.writeElf = (h, p, kind, o = {}) => { FS.write(h, p, "\u007fELF\u0002\u0001\u0001\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0000\u0002\u0000>\u0000 (binary data)\n", { m: 0o755, ...o }); h.fs[Sim.norm(p)].elf = kind; h.fs[Sim.norm(p)].sz = 2.8 * MB; };

// an attacker who keeps guessing passwords: new "Failed password" lines appear in auth.log until the IP is blocked
Sim.tickers.push({ name: "sec-brute", run(w) {
  for (const h of Object.values(w.hosts)) {
    const b = h.secBrute; if (!b || h.up === false) continue;
    b.n = (b.n || 0) + 1; if (b.n % 2) continue;
    if (!Sim.fw.allows(h, 22, b.ip)) continue;
    const pw = !/^no$/i.test((Sim.sshd.eff(h) || {}).passwordauthentication || "yes");
    const user = ["root", "admin", "oracle", "ubuntu", "test", "postgres"][b.n % 6];
    const t = new Date(Sim.now(w)); const ts = t.toUTCString().slice(8, 11) + " " + String(t.getUTCDate()).padStart(2) + " " + t.toUTCString().slice(17, 25);
    const port = 30000 + (b.n * 7919) % 30000;
    FS.append(h, "/var/log/auth.log", pw ? `${ts} ${h.name} sshd[${4000 + b.n}]: Failed password for ${user === "root" ? "" : "invalid user "}${user} from ${b.ip} port ${port} ssh2\n` : `${ts} ${h.name} sshd[${4000 + b.n}]: Connection closed by authenticating user ${user} ${b.ip} port ${port} [preauth]\n`);
  }
} });

/* ---------- getent: look up accounts and groups ---------- */
Sim.cmds.getent = (x, a) => {
  const [db, key] = a; const src = db === "passwd" ? "/etc/passwd" : db === "group" ? "/etc/group" : null;
  if (!src) { x.error(`Unknown database: ${db || ""}\nTry \`getent --help' for more information.`); return 1; }
  const lines = (Sim.vfiles[src](x.w, x.h) || "").split("\n").filter(Boolean);
  const hit = key ? lines.filter(l => l.split(":")[0] === key) : lines;
  if (!hit.length) return 2;
  x.print(hit.join("\n")); return 0;
};

/* ---------- sed '/pattern/d', gpasswd -d, deluser USER GROUP, pkill -u USER ---------- */
{
  const sed0 = Sim.cmds.sed;
  Sim.cmds.sed = (x, a) => {
    const [f, ops] = flags(a); const prog = ops[0] || "";
    const m = prog.match(/^\/(.+)\/(!?)d$/) || prog.match(/^\\(.)(.+)\1(!?)d$/) && null;
    if (!m) return sed0(x, a);
    let re; try { re = new RegExp(m[1].replace(/\\\(/g, "(").replace(/\\\)/g, ")").replace(/\\\|/g, "|")); } catch (e) { x.error(`sed: -e expression #1, char ${prog.length}: unterminated address regex`); return 1; }
    const keep = l => (m[2] ? re.test(l) : !re.test(l));
    const files = ops.slice(1);
    if (f.i) {
      for (const t of files) {
        const p = Sim.resolvePath(x.f, t), c = FS.read(x.h, p);
        if (c == null) { x.error(`sed: can't read ${t}: No such file or directory`); return 2; }
        if (!FS.can(x.h, x.user, p, 2)) { x.error(`sed: couldn't open temporary file ${Sim.dirname(p)}/sedXXXXXX: Permission denied`); return 4; }
        const body = c.replace(/\n$/, "").split("\n").filter(keep);
        FS.write(x.h, p, body.length ? body.join("\n") + "\n" : ""); Sim.onWrite && Sim.onWrite(x.w, x.h, p);
      }
      return 0;
    }
    const text = files.length ? files.map(t => { const c = FS.read(x.h, Sim.resolvePath(x.f, t)); if (c == null) { x.error(`sed: can't read ${t}: No such file or directory`); return ""; } return c; }).join("") : (x.stdin || "");
    const body = text.replace(/\n$/, "").split("\n").filter(keep); if (body.length && text) x.print(body.join("\n")); return 0;
  };
  const gp0 = Sim.cmds.gpasswd;
  Sim.cmds.gpasswd = (x, a) => {
    if (a[0] === "-d") { if (!x.root) { x.error("gpasswd: Permission denied."); return 1; } const u = x.h.users[a[1]]; if (!u) { x.error(`gpasswd: user '${a[1]}' does not exist`); return 3; } if (!u.groups.includes(a[2])) { x.error(`gpasswd: user '${a[1]}' is not a member of '${a[2]}'`); return 3; } u.groups = u.groups.filter(g => g !== a[2]); x.print(`Removing user ${a[1]} from group ${a[2]}`); return 0; }
    return gp0(x, a);
  };
  const del0 = Sim.cmds.deluser;
  Sim.cmds.deluser = (x, a) => {
    const ops = a.filter(s => !s.startsWith("-"));
    if (ops.length === 2) { if (!x.root) Sim.die(1, "deluser: Only root may remove a user or group from the system."); const u = x.h.users[ops[0]]; if (!u) { x.error(`deluser: The user \`${ops[0]}' does not exist.`); return 2; } if (!u.groups.includes(ops[1])) { x.error(`deluser: The user \`${ops[0]}' is not a member of group \`${ops[1]}'.`); return 6; } u.groups = u.groups.filter(g => g !== ops[1]); x.print(`info: Removing user \`${ops[0]}' from group \`${ops[1]}' ...`); return 0; }
    if (ops.length === 1 && x.root && x.h.procs.some(p => p.user === ops[0])) { x.error(`fatal: The user \`${ops[0]}' is still logged in or running processes. Stop them first (pkill -KILL -u ${ops[0]}).`); return 8; }
    return del0(x, a);
  };
  const pk0 = Sim.cmds.pkill;
  Sim.cmds.pkill = (x, a) => {
    const i = a.indexOf("-u"); if (i < 0) return pk0(x, a);
    const user = a[i + 1], rest = a.filter((s, k) => k !== i && k !== i + 1);
    const sig = rest.find(s => /^-(9|KILL|SIGKILL|15|TERM|HUP)$/.test(s)); const [f, ops] = flags(rest.filter(s => s !== sig));
    const re = ops[0] ? new RegExp(ops[0]) : null;
    const hit = x.h.procs.filter(p => p.pid !== 1 && p.user === user && (!re || re.test(f.f ? p.cmd : p.cmd.split(" ")[0].split("/").pop())));
    // a user's SSH session is run by root ("sshd: USER@pts/1"); killing the user's shell ends it too
    const sess = x.h.procs.filter(p => new RegExp(`^sshd: ${user}@`).test(p.cmd || ""));
    if (!hit.length && !sess.length) return 1;
    if (!x.root && user !== x.user) { x.error(`pkill: killing pid ${(hit[0] || sess[0]).pid} failed: Operation not permitted`); return 1; }
    for (const p of [...hit, ...(sig && /9|KILL/.test(sig) || !sig ? sess : [])]) Sim.procExit(x.w, x.h, p, "killed");
    return 0;
  };
}

/* ---------- ss: established connections (not just listening ports) ---------- */
// A process can hold open connections: p.conns = [{ to: "198.51.100.66", port: 4444, lport? }]. Your own SSH session is one too.
{
  const ss0 = Sim.cmds.ss;
  Sim.cmds.ss = (x, a) => {
    const [f] = flags(a); if (f.l || x.cmdName === "netstat") return ss0(x, a);
    const h = x.h, local = h.priv || h.ip || "127.0.0.1";
    const rows = [];
    if (h.kind !== "laptop" && h.kind !== "ctr") rows.push({ l: `${local}:22`, r: `198.51.100.7:${50000 + (h.name.length * 97) % 9000}`, p: h.procs.find(p => /sshd/.test(p.cmd || "")), name: "sshd" });
    for (const p of h.procs) for (const c of p.conns || []) rows.push({ l: `${local}:${c.lport || 40000 + (p.pid * 37) % 20000}`, r: `${c.to}:${c.port}`, p, name: (p.cmd || "").split(" ")[0].split("/").pop() });
    const shown = rows.map(r => [f.u && !f.t ? "udp" : "tcp", "ESTAB", "0", "0", r.l, r.r, f.p ? (x.root || (r.p && r.p.user === x.user) ? `users:(("${r.name}",pid=${r.p ? r.p.pid : 1},fd=${3 + ((r.p ? r.p.pid : 1) % 5)}))` : "") : ""]);
    if (f.a) { ss0(x, a.map(v => v.startsWith("-") && !v.startsWith("--") ? v.replace("a", "l") : v)); if (shown.length) x.print(Sim.table(shown, 1)); return 0; }
    x.print(Sim.table([["Netid", "State", "Recv-Q", "Send-Q", "Local Address:Port", "Peer Address:Port", "Process"], ...shown], 1));
    if (f.p && !x.root) x.print(C.dim("(run with sudo to see which process owns each connection)"));
    return 0;
  };
}

/* ---------- ufw: outgoing rules (stop a hacked machine phoning home) ---------- */
{
  const ufw1 = Sim.cmds.ufw;
  Sim.cmds.ufw = (x, a) => {
    const h = x.h;
    // ufw deny out to 203.0.113.200   /   ufw deny out 53
    if (["allow", "deny", "reject"].includes(a[0]) && a[1] === "out") {
      if (!x.root) Sim.die(1, "ERROR: You need to be root to run this script");
      const to = a[2] === "to" ? a[3] : "any", port = a[2] === "to" ? (a.indexOf("port") > 0 ? a[a.indexOf("port") + 1] : "any") : a[2];
      if (to !== "any" && !/^\d+\.\d+\.\d+\.\d+(\/\d+)?$/.test(to)) { x.error("ERROR: Bad destination address"); return 1; }
      h.ufw.out = h.ufw.out || [];
      if (h.ufw.out.some(r => r.action === a[0] && r.to === to && r.port === String(port))) { x.print("Skipping adding existing rule"); return 0; }
      h.ufw.out.push({ action: a[0], to, port: String(port) }); x.print(h.ufw.on ? "Rule added" : "Rules updated"); return 0;
    }
    if (a[0] === "status" && h.ufw.on && (h.ufw.out || []).length && x.root) {
      const code = ufw1(x, a);
      x.print(Sim.table(h.ufw.out.map(r => [r.to === "any" ? (r.port === "any" ? "Anywhere" : r.port) : r.to + (r.port !== "any" ? " " + r.port : ""), r.action.toUpperCase() + " OUT", "Anywhere"])));
      return code;
    }
    return ufw1(x, a);
  };
  Sim.fw.blocksOut = (h, ip, port) => !!(h && h.ufw && h.ufw.on && (h.ufw.out || []).some(r => r.action !== "allow" && (r.to === "any" || Net.inCidr(ip, r.to)) && (r.port === "any" || r.port === String(port))));
  const conn0 = Net.connect;
  Net.connect = (w, from, ip, port) => Sim.fw.blocksOut(from, ip, port) ? { err: "timeout", fw: true } : conn0(w, from, ip, port);
}

/* ---------- the Docker API over TCP (the classic "someone exposed port 2375") ---------- */
{
  const dockerd0 = Sim.daemons["/usr/bin/dockerd"];
  // drop-in files (docker.service.d/*.conf) can add "-H tcp://0.0.0.0:2375": the API on the network, with no password
  Sim.dockerTcp = h => FS.ls(h, "/etc/systemd/system/docker.service.d").some(n => /\.conf$/.test(n) && /-H\s+tcp:\/\/(0\.0\.0\.0|\[::\]|)(:2375)?/.test(FS.read(h, "/etc/systemd/system/docker.service.d/" + n) || ""));
  Sim.daemons["/usr/bin/dockerd"] = (w, h, u) => {
    const r = dockerd0(w, h, u);
    if (Sim.dockerTcp(h) && r.procs && r.procs[0]) { r.procs[0].cmd = "/usr/bin/dockerd -H fd:// -H tcp://0.0.0.0:2375"; r.procs[0].kind = "docker-api"; r.procs[0].listen = [{ port: 2375, addr: "0.0.0.0" }]; r.procs[0].banner = { svc: "docker", ver: "Docker 27.3.1 (API 1.47)" }; Sim.jlog(w, h, "docker", 'level=warning msg="Binding to IP address without --tlsverify is insecure and gives root access on this machine to everyone who has access to your network."'); Sim.jlog(w, h, "docker", 'level=info msg="API listen on [::]:2375"'); }
    return r;
  };
  const json = (o, st = 200) => ({ status: st, headers: { "Content-Type": "application/json", Server: "Docker/27.3.1 (linux)", "Api-Version": "1.47" }, body: JSON.stringify(o) });
  Net.handlers["docker-api"] = (w, h, p, req) => {
    const path = req.path.replace(/^\/v1\.\d+/, ""), d = h && h.docker;
    if (path === "/_ping") return { status: 200, headers: { "Content-Type": "text/plain", "Api-Version": "1.47" }, body: "OK" };
    if (path === "/version") return json({ Platform: { Name: "Docker Engine - Community" }, Version: "27.3.1", ApiVersion: "1.47", MinAPIVersion: "1.24", Os: "linux", Arch: "amd64", KernelVersion: "6.8.0-49-generic" });
    if (path === "/info") return json({ Containers: d ? Object.keys(d.ctrs).length : 0, Name: h.name, OperatingSystem: "Ubuntu 24.04.1 LTS", NCPU: h.cpus, MemTotal: h.mem.total, DockerRootDir: "/var/lib/docker" });
    if (path.startsWith("/containers/json")) return json(d ? Object.values(d.ctrs).filter(c => c.state === "running" || /all=(1|true)/.test(req.path)).map(c => ({ Id: c.id, Names: ["/" + c.cname], Image: c.imageRef, Command: (c.cmd || []).join(" "), State: c.state, HostConfig: { Privileged: !!c.privileged }, Mounts: (c.mounts || []).filter(m => m.bind).map(m => ({ Type: "bind", Source: m.bind, Destination: m.target })) })) : []);
    if (path === "/images/json") return json(d ? Object.values(d.images).map(i => ({ Id: "sha256:" + i.id, RepoTags: Sim.docker && Sim.docker.tagsOf ? Sim.docker.tagsOf(d, i.id) : [] })) : []);
    return json({ message: "page not found" }, 404);
  };
}

/* ---------- tcpdump: read a capture file, or watch live traffic ---------- */
// A capture is a list of packets: { t, src, sport, dst, dport, proto: "tcp"|"udp"|"icmp", flags?, len, info?, data? }
{
  const fmtPkt = (p, nn) => {
    const ep = (ip, port) => port != null ? `${ip}.${port}` : ip;
    if (p.proto === "icmp") return `${p.t} IP ${p.src} > ${p.dst}: ICMP ${p.info || "echo request"}, length ${p.len || 64}`;
    if (p.proto === "udp") return `${p.t} IP ${ep(p.src, p.sport)} > ${ep(p.dst, p.dport)}: ${p.info || "UDP, length " + (p.len || 0)}${p.info && p.dport === 53 ? ` (${p.len || 40})` : ""}`;
    return `${p.t} IP ${ep(p.src, p.sport)} > ${ep(p.dst, p.dport)}: Flags [${p.flags || "P."}], ${p.flags === "S" || p.flags === "S." ? `seq ${p.seq || 1000}, win 64240, ` : p.flags === "R." ? "seq 0, ack 1, win 0, " : `seq 1:${(p.len || 0) + 1}, ack 1, win 501, `}length ${p.len || 0}${p.info ? ": " + p.info : ""}`;
  };
  // the filter language: tcp, udp, icmp, [src|dst] host IP, [src|dst] port N, net CIDR, joined with and / or / not
  const compile = words => {
    const toks = words.join(" ").replace(/[()]/g, " ").replace(/&&/g, " and ").replace(/\|\|/g, " or ").replace(/!/g, " not ").split(/\s+/).filter(Boolean);
    if (!toks.length) return () => true;
    let i = 0;
    const prim = () => {
      const t = toks[i++];
      if (t === "not") { const f = prim(); return p => !f(p); }
      if (["tcp", "udp", "icmp"].includes(t)) return p => p.proto === t;
      if (t === "ip") return () => true;
      let dir = null, k = t; if (t === "src" || t === "dst") { dir = t; k = toks[i++]; }
      if (k === "host") { const v = toks[i++]; return p => (dir !== "dst" && p.src === v) || (dir !== "src" && p.dst === v); }
      if (k === "net") { const v = toks[i++]; return p => (dir !== "dst" && Net.inCidr(p.src, v)) || (dir !== "src" && Net.inCidr(p.dst, v)); }
      if (k === "port") { const v = Number(toks[i++]); return p => (dir !== "dst" && p.sport === v) || (dir !== "src" && p.dport === v); }
      if (/^\d+\.\d+\.\d+\.\d+$/.test(k)) return p => (dir !== "dst" && p.src === k) || (dir !== "src" && p.dst === k);
      throw new Error(`syntax error in filter expression: syntax error`);
    };
    // "udp port 53" = "udp and port 53": a word that starts a new primitive joins with an implicit and
    const andE = () => { let f = prim(); while (toks[i] === "and" || (i < toks.length && toks[i] !== "or")) { if (toks[i] === "and") i++; const g = prim(), a = f; f = p => a(p) && g(p); } return f; };
    const orE = () => { let f = andE(); while (toks[i] === "or") { i++; const g = andE(), a = f; f = p => a(p) || g(p); } return f; };
    const f = orE(); if (i < toks.length) throw new Error("syntax error in filter expression: syntax error"); return f;
  };
  Sim.cmds.tcpdump = (x, a) => {
    const [f, ops] = flags(a, "r: i: c: w: s:");
    const live = !f.r;
    if (live && !x.root) { x.error(`tcpdump: ${f.i || "eth0"}: You don't have permission to perform this capture on that device\n(socket: Operation not permitted)`); return 1; }
    let pkts;
    if (f.r) {
      const p = Sim.resolvePath(x.f, f.r), n = FS.get(x.h, p);
      if (!n) { x.error(`tcpdump: ${f.r}: No such file or directory`); return 1; }
      if (!FS.can(x.h, x.user, p, 4)) { x.error(`tcpdump: ${f.r}: Permission denied`); return 1; }
      if (!n.pcap) { x.error(`tcpdump: bad dump file format`); return 1; }
      pkts = n.pcap;
      x.error(`reading from file ${f.r}, link-type EN10MB (Ethernet), snapshot length 262144`);
    } else {
      pkts = (Sim.liveTraffic && Sim.liveTraffic(x.w, x.h)) || [];
      x.error(`tcpdump: verbose output suppressed, use -v[v]... for full protocol decode\nlistening on ${f.i || "eth0"}, link-type EN10MB (Ethernet), snapshot length 262144 bytes`);
    }
    let match; try { match = compile(ops); } catch (e) { x.error("tcpdump: " + e.message); return 1; }
    let hits = pkts.filter(match); const limit = Number(f.c) || 0; if (limit) hits = hits.slice(0, limit);
    for (const p of hits) { x.print(fmtPkt(p, f.n || f.nn)); if (f.A && p.data) x.print(p.data.split("\n").map(l => "\t" + l).join("\n")); }
    if (live) x.error(`${hits.length} packets captured\n${hits.length} packets received by filter\n0 packets dropped by kernel`);
    return 0;
  };
}

/* ---------- systemctl cat: show drop-in files too (they override the unit) ---------- */
{
  const sc0 = Sim.cmds.systemctl;
  Sim.cmds.systemctl = (x, a) => {
    const code = sc0(x, a);
    if (a[0] === "cat" && a[1]) {
      const name = a[1].replace(/\.service$/, ""), dir = `/etc/systemd/system/${name}.service.d`;
      for (const n of FS.ls(x.h, dir).filter(n => n.endsWith(".conf"))) x.print(`\n# ${dir}/${n}\n${(FS.read(x.h, dir + "/" + n) || "").replace(/\n$/, "")}`);
    }
    return code;
  };
}

/* ---------- Redis as a server service: bind, protected-mode, requirepass (read from /etc/redis/redis.conf) ---------- */
{
  const conf = h => { const t = FS.read(h, "/etc/redis/redis.conf") || ""; const get = k => { const m = new RegExp(`^\\s*${k}\\s+(.+?)\\s*$`, "mi").exec(t); return m ? m[1] : null; }; return { bind: (get("bind") || "127.0.0.1 -::1").split(/\s+/).filter(b => !b.startsWith("-") || b === "-::1").map(b => b.replace(/^-/, "")), port: Number(get("port") || 6379), pass: get("requirepass"), protectedMode: !/^no$/i.test(get("protected-mode") || "yes"), dir: get("dir") || "/var/lib/redis", dbfile: get("dbfilename") || "dump.rdb" }; };
  Sim.redisConf = conf;
  Sim.daemons["/usr/bin/redis-server"] = (w, h) => {
    const c = conf(h); h.redisData = h.redisData || {};
    const addrs = c.bind.filter(b => /^\d/.test(b)); const listen = (addrs.length ? addrs : ["127.0.0.1"]).map(a => ({ port: c.port, addr: a === "*" ? "0.0.0.0" : a }));
    return { procs: [{ cmd: `/usr/bin/redis-server ${addrs.includes("0.0.0.0") || addrs.includes("*") ? "*" : addrs[0] || "127.0.0.1"}:${c.port}`, kind: "redis", user: "redis", listen, store: h.redisData, requirepass: c.pass, protectedMode: c.protectedMode, cfg: { dir: h.redisDir || c.dir, dbfilename: h.redisDbfile || c.dbfile, bind: c.bind.join(" "), "protected-mode": c.protectedMode ? "yes" : "no", requirepass: c.pass || "" }, banner: { svc: "redis", ver: "Redis key-value store 7.0.15" } }], log: [`Server initialized`, `Ready to accept connections tcp`] };
  };
  const cli0 = Sim.cmds["redis-cli"];
  Sim.cmds["redis-cli"] = (x, a) => {
    let host = "127.0.0.1", port = 6379, pass = null; const rest = [];
    for (let i = 0; i < a.length; i++) { if (a[i] === "-h") host = a[++i]; else if (a[i] === "-p") port = Number(a[++i]); else if (a[i] === "-a") pass = a[++i]; else if (a[i] === "--no-auth-warning") continue; else rest.push(a[i]); }
    const r = Net.resolve(x.w, x.h, host); const c = r.err ? null : Net.connect(x.w, x.h, r.ip, port);
    const p = c && !c.err && c.listener && c.listener.kind === "redis" ? c.listener.proc : null;
    if (!p) return cli0(x, a.filter((v, i) => v !== "-a" && a[i - 1] !== "-a" && v !== "--no-auth-warning"));
    if (pass && !a.includes("--no-auth-warning")) x.error("Warning: Using a password with '-a' or '-u' option on the command line interface may not be safe.");
    const local = r.ip.startsWith("127.") || r.ip === x.h.ip || r.ip === x.h.priv;
    if (p.protectedMode && !p.requirepass && !local) { x.print("(error) DENIED Redis is running in protected mode because protected mode is enabled and no password is set for the default user. In this mode connections are only accepted from the loopback interface."); return 1; }
    if (p.requirepass && pass !== p.requirepass) { x.print(pass ? "(error) WRONGPASS invalid username-password pair or user is disabled." : "(error) NOAUTH Authentication required."); return 1; }
    const [cmd, ...args] = rest; const k = String(cmd || "").toLowerCase();
    if (k === "config" && /^get$/i.test(args[0] || "")) { const key = String(args[1] || "").toLowerCase(); const keys = Object.keys(p.cfg || {}).filter(n => key === "*" || n === key); x.print(keys.length ? keys.flatMap((n, i) => [`${2 * i + 1}) "${n}"`, `${2 * i + 2}) "${p.cfg[n]}"`]).join("\n") : "(empty array)"); return 0; }
    if (k === "config" && /^set$/i.test(args[0] || "")) { p.cfg = p.cfg || {}; p.cfg[String(args[1]).toLowerCase()] = args[2]; x.print("OK"); return 0; }
    if (k === "info") { x.print(`# Server\nredis_version:7.0.15\nredis_mode:standalone\nos:Linux 6.8.0-49-generic x86_64\ntcp_port:${port}\nconfig_file:/etc/redis/redis.conf\n\n# Clients\nconnected_clients:2\n\n# Keyspace\ndb0:keys=${Object.keys(p.store || {}).length},expires=0`); return 0; }
    return cli0(x, ["-h", host, "-p", String(port), ...rest]);
  };
  Sim.pkgs["redis-server"] = Sim.pkgs["redis-server"] || { v: "5:7.0.15-1build2", size: "1,710 kB" };
}

/* ---------- Elasticsearch: network.host and xpack security (read from elasticsearch.yml) ---------- */
{
  const yml = h => { const t = FS.read(h, "/etc/elasticsearch/elasticsearch.yml") || ""; const get = k => { const m = new RegExp(`^\\s*${k.replace(/\./g, "\\.")}\\s*:\\s*"?([^"\\n#]+?)"?\\s*$`, "mi").exec(t); return m ? m[1] : null; }; return { host: get("network.host") || "localhost", sec: /^true$/i.test(get("xpack.security.enabled") || "false") }; };
  Sim.esConf = yml;
  Sim.daemons["/usr/share/elasticsearch/bin/elasticsearch"] = (w, h) => {
    const c = yml(h), addr = /^(localhost|127\.0\.0\.1|_local_)$/.test(c.host) ? "127.0.0.1" : "0.0.0.0";
    return { procs: [{ cmd: "/usr/share/elasticsearch/jdk/bin/java -Xms1g -Xmx1g org.elasticsearch.bootstrap.Elasticsearch", kind: "elastic", user: "elasticsearch", listen: [{ port: 9200, addr }], esSec: c.sec, mem: 22, banner: { svc: "http", ver: "Elasticsearch REST API 8.15.3 (name: ledger-cache; cluster: pawbank; Lucene 9.11.1)" } }] };
  };
  const json = (o, st = 200) => ({ status: st, headers: { "Content-Type": "application/json", "X-elastic-product": "Elasticsearch" }, body: JSON.stringify(o, null, 2) });
  Net.handlers.elastic = (w, h, p, req) => {
    if (p.esSec) return json({ error: { type: "security_exception", reason: "missing authentication credentials for REST request [" + req.path + "]" }, status: 401 }, 401);
    const idx = (h && h.esIndices) || {}, path = req.path.replace(/\?.*$/, "");
    if (path === "/") return json({ name: h.name, cluster_name: "pawbank", version: { number: "8.15.3" }, tagline: "You Know, for Search" });
    if (path === "/_cat/indices") return { status: 200, headers: { "Content-Type": "text/plain" }, body: (/v/.test(req.path.split("?")[1] || "") ? "health status index    docs.count store.size\n" : "") + Object.entries(idx).map(([n, d]) => `yellow open   ${n.padEnd(9)}${String(d.length).padStart(10)} ${(d.length * 2.1).toFixed(1)}kb`).join("\n") + "\n" };
    const m = path.match(/^\/([\w-]+)\/_search$/); if (m) { const d = idx[m[1]]; if (!d) return json({ error: { type: "index_not_found_exception", reason: `no such index [${m[1]}]` }, status: 404 }, 404); return json({ hits: { total: { value: d.length }, hits: d.map((s, i) => ({ _index: m[1], _id: String(i + 1), _source: s })) } }); }
    return json({ error: "Incorrect HTTP method or path", status: 405 }, 405);
  };
}

/* ---------- fail2ban: ban IPs that keep failing SSH logins ---------- */
{
  const jail = h => {
    const t = FS.read(h, "/etc/fail2ban/jail.local") || ""; let sec = null; const out = {};
    for (const raw of t.split("\n")) { const l = raw.replace(/[#;].*$/, "").trim(); if (!l) continue; const s = l.match(/^\[(.+)\]$/); if (s) { sec = s[1]; out[sec] = out[sec] || {}; continue; } const kv = l.match(/^([\w.-]+)\s*=\s*(.*)$/); if (kv && sec) out[sec][kv[1]] = kv[2]; }
    const d = out.DEFAULT || {}, s = out.sshd || {};
    const pick = k => s[k] ?? d[k];
    return { on: /^(true|yes|1)$/i.test(pick("enabled") || "false"), maxretry: Number(pick("maxretry") || 5), bantime: pick("bantime") || "10m", findtime: pick("findtime") || "10m", ignore: String(pick("ignoreip") || "127.0.0.1/8 ::1").split(/[\s,]+/).filter(Boolean) };
  };
  Sim.f2bJail = jail;
  Sim.pkgs.fail2ban = { v: "1.0.2-3ubuntu0.1", size: "394 kB", install: (w, h) => {
    FS.write(h, "/etc/fail2ban/jail.conf", "# Do not edit this file: put your changes in jail.local\n[DEFAULT]\nbantime  = 10m\nfindtime = 10m\nmaxretry = 5\n\n[sshd]\nport    = ssh\nlogpath = %(sshd_log)s\nbackend = %(sshd_backend)s\n");
    FS.write(h, "/usr/bin/fail2ban-server", "ELF", { m: 0o755 });
    FS.write(h, "/etc/systemd/system/fail2ban.service", "[Unit]\nDescription=Fail2Ban Service\nAfter=network.target\n\n[Service]\nExecStart=/usr/bin/fail2ban-server -xf start\nRestart=on-failure\n\n[Install]\nWantedBy=multi-user.target\n");
  } };
  Sim.daemons["/usr/bin/fail2ban-server"] = (w, h) => { h.f2b = h.f2b || { banned: [], reset: {}, total: 0 }; return { procs: [{ cmd: "/usr/bin/python3 /usr/bin/fail2ban-server -xf start", kind: "fail2ban", mem: 1.1 }], log: ["Server ready"] }; };
  const failsByIp = h => { const n = {}; for (const l of (FS.read(h, "/var/log/auth.log") || "").split("\n")) { const m = /(?:Failed password for (?:invalid user )?\S+|Invalid user \S+) from (\d+\.\d+\.\d+\.\d+)/.exec(l); if (m) n[m[1]] = (n[m[1]] || 0) + 1; } return n; };
  const running = h => !!(h.units && h.units.fail2ban && h.units.fail2ban.active === "active");
  Sim.f2bScan = (w, h) => {
    if (!running(h) || !h.f2b) return; const j = jail(h); if (!j.on) return;
    const n = failsByIp(h);
    for (const [ip, c] of Object.entries(n)) {
      if (j.ignore.some(r => r === ip || (r.includes("/") && Net.inCidr(ip, r)))) continue;
      if (h.f2b.banned.includes(ip)) continue;
      if (c - (h.f2b.reset[ip] || 0) >= j.maxretry) { h.f2b.banned.push(ip); h.f2b.total++; Sim.jlog(w, h, "fail2ban", `fail2ban.actions [${900 + h.f2b.total}]: NOTICE  [sshd] Ban ${ip}`); }
    }
  };
  Sim.tickers.push({ name: "fail2ban", run(w) { for (const h of Object.values(w.hosts)) if (h.f2b) Sim.f2bScan(w, h); } });
  // a banned address can't reach SSH (fail2ban adds a firewall rule in front of everything else)
  const allows1 = Sim.fw.allows;
  Sim.fw.allows = (h, port, src) => (h.f2b && running(h) && port === 22 && h.f2b.banned.includes(src)) ? false : allows1(h, port, src);
  Sim.cmds["fail2ban-client"] = (x, a) => {
    const h = x.h;
    if (!h.pkgs.fail2ban) { x.error("Command 'fail2ban-client' not found, but can be installed with:\nsudo apt install fail2ban"); return 127; }
    if (!x.root) { x.error("ERROR  Permission denied to socket: /var/run/fail2ban/fail2ban.sock, (you must be root)"); return 255; }
    if (!running(h)) { x.error("ERROR  Failed to access socket path: /var/run/fail2ban/fail2ban.sock. Is fail2ban running?"); return 255; }
    Sim.f2bScan(x.w, h);
    const j = jail(h), f = h.f2b;
    if (a[0] === "ping") { x.print("Server replied: pong"); return 0; }
    if (a[0] === "status" && !a[1]) { x.print(`Status\n|- Number of jail:\t${j.on ? 1 : 0}\n\`- Jail list:\t${j.on ? "sshd" : ""}`); return 0; }
    if (a[0] === "status" && a[1] === "sshd") {
      if (!j.on) { x.error("Sorry but the jail 'sshd' does not exist"); return 255; }
      const n = failsByIp(h), cur = Object.entries(n).filter(([ip]) => !f.banned.includes(ip)).length, tot = Object.values(n).reduce((t, v) => t + v, 0);
      x.print(`Status for the jail: sshd\n|- Filter\n|  |- Currently failed:\t${cur}\n|  |- Total failed:\t${tot}\n|  \`- File list:\t/var/log/auth.log\n\`- Actions\n   |- Currently banned:\t${f.banned.length}\n   |- Total banned:\t${f.total}\n   \`- Banned IP list:\t${f.banned.join(" ")}`); return 0;
    }
    if (a[0] === "set" && a[1] === "sshd" && (a[2] === "unbanip" || a[2] === "banip")) {
      const ip = a[3]; if (!ip) { x.error("ERROR  Wrong number of parameters"); return 255; }
      if (a[2] === "unbanip") { if (!f.banned.includes(ip)) { x.error(`ERROR  IP ${ip} is not banned`); return 255; } f.banned = f.banned.filter(b => b !== ip); f.reset[ip] = (failsByIp(h)[ip] || 0); x.print("1"); return 0; }
      if (!f.banned.includes(ip)) { f.banned.push(ip); f.total++; } x.print("1"); return 0;
    }
    if (a[0] === "unban" && a[1]) { const ips = a.slice(1).filter(v => f.banned.includes(v)); f.banned = f.banned.filter(b => !ips.includes(b)); ips.forEach(ip => (f.reset[ip] = failsByIp(h)[ip] || 0)); x.print(String(ips.length)); return 0; }
    if (a[0] === "banned") { x.print(JSON.stringify([{ sshd: f.banned }])); return 0; }
    x.error("ERROR  Invalid command"); return 255;
  };
}

/* ---------- ufw default deny outgoing: only the traffic you allow may leave ---------- */
{
  const ufw2 = Sim.cmds.ufw;
  Sim.cmds.ufw = (x, a) => {
    if (a[0] === "default" && a[2] === "outgoing") { if (!x.root) Sim.die(1, "ERROR: You need to be root to run this script"); x.h.ufw.outDefault = a[1]; x.print(`Default outgoing policy changed to '${a[1]}'\n(be sure to update your rules accordingly)`); return 0; }
    if (["allow", "deny", "reject"].includes(a[0]) && a[1] === "out" && a[2] && a[2] !== "to") return ufw2(x, [a[0], "out", String(a[2]).split("/")[0], ...a.slice(3)]);
    return ufw2(x, a);
  };
  const bo = Sim.fw.blocksOut;
  Sim.fw.blocksOut = (h, ip, port) => {
    if (bo(h, ip, port)) return true;
    if (!h || !h.ufw || !h.ufw.on || h.ufw.outDefault !== "deny") return false;
    if (ip.startsWith("127.")) return false;
    return !(h.ufw.out || []).some(r => r.action === "allow" && (r.to === "any" || Net.inCidr(ip, r.to)) && (r.port === "any" || r.port === String(port)));
  };
}

// an attacker with several addresses: auth.log keeps filling until each one is blocked
Sim.tickers.push({ name: "sec-brute-many", run(w) {
  for (const h of Object.values(w.hosts)) {
    const b = h.secBruteMany; if (!b || h.up === false) continue;
    b.n = (b.n || 0) + 1; const ip = b.ips[b.n % b.ips.length];
    if (!Sim.fw.allows(h, 22, ip)) continue;
    const t = new Date(Sim.now(w)); const ts = t.toUTCString().slice(8, 11) + " " + String(t.getUTCDate()).padStart(2) + " " + t.toUTCString().slice(17, 25);
    const user = ["root", "admin", "ubuntu", "test", "user"][b.n % 5];
    const pw = !/^no$/i.test((Sim.sshd.eff(h) || {}).passwordauthentication || "yes");
    FS.append(h, "/var/log/auth.log", pw ? `${ts} ${h.name} sshd[${5000 + b.n}]: Failed password for ${user === "root" ? "" : "invalid user "}${user} from ${ip} port ${30000 + (b.n * 7919) % 30000} ssh2\n` : `${ts} ${h.name} sshd[${5000 + b.n}]: Connection closed by authenticating user ${user} ${ip} port ${30000 + (b.n * 7919) % 30000} [preauth]\n`);
  }
} });
