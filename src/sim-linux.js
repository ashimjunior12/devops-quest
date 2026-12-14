/* ===================== Academy simulator: Linux =====================
   Files, text tools, processes, users, systemd + journal, apt, ufw, SSH (keys, known_hosts, sshd_config). */
const readIn = (x, files, cmd) => {
  // read named files (or stdin) the way cat/grep/wc do; returns [{ name, text }]
  if (!files.length) return [{ name: "(standard input)", text: x.stdin || "" }];
  const out = [];
  for (const f of files) {
    if (f === "-") { out.push({ name: "-", text: x.stdin || "" }); continue; }
    const p = Sim.resolvePath(x.f, f), vf = Sim.vfiles[p], n = FS.get(x.h, p);
    if (vf) { out.push({ name: f, text: vf(x.w, x.h) }); continue; }
    if (!n) { x.error(`${cmd}: ${f}: No such file or directory`); continue; }
    if (n.t === "d") { x.error(`${cmd}: ${f}: Is a directory`); continue; }
    if (!FS.can(x.h, x.user, p, 4)) { x.error(`${cmd}: ${f}: Permission denied`); continue; }
    out.push({ name: f, text: n.sz && !n.c ? Sim.bigFile(x.w, p, n) : n.c });
  }
  return out;
};
Sim.bigFile = (w, p, n) => Array.from({ length: 30 }, (_, i) => `${Sim.iso(Sim.now(w) - (30 - i) * 1000)} DEBUG cart: recomputing totals for session ${1000 + i} (this file is ${Sim.human(n.sz)}; showing a sample)`).join("\n") + "\n";
const lines = t => { const a = String(t).split("\n"); if (a[a.length - 1] === "") a.pop(); return a; };
const flags = (args, spec = "") => {
  // split "-la" style flags from operands; values for flags listed in spec (e.g. "n:" means -n takes a value)
  const f = {}, ops = []; const takes = new Set((spec.match(/[\w-]+(?=:)/g) || []));
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--") { ops.push(...args.slice(i + 1)); break; }
    if (/^--[\w-]+=/.test(a)) { const [k, v] = a.slice(2).split(/=(.*)/); f[k] = v; continue; }
    if (/^--[\w-]+$/.test(a)) { const k = a.slice(2); f[k] = takes.has(k) && i + 1 < args.length ? args[++i] : true; continue; }
    if (/^-\w/.test(a) && !/^-\d+$/.test(a)) {
      for (let j = 1; j < a.length; j++) { const c = a[j]; if (takes.has(c)) { f[c] = a.slice(j + 1) || args[++i]; break; } f[c] = true; }
      continue;
    }
    ops.push(a);
  }
  return [f, ops];
};
Sim.flags = flags; Sim.lines = lines; Sim.readIn = readIn;
const colorName = (h, p, name) => { const n = FS.get(h, p, false); if (!n) return name; if (n.t === "d") return C.bold(C.blue(name)); if (n.t === "l") return C.cyan(name); if (n.m & 0o111) return C.bold(C.green(name)); return name; };

Object.assign(Sim.cmds, {
  ls(x, a) {
    const [f, ops] = flags(a);
    const targets = ops.length ? ops : ["."];
    const one = (t, multi) => {
      const p = Sim.resolvePath(x.f, t), n = FS.get(x.h, p, false);
      if (!n) { x.error(`ls: cannot access '${t}': No such file or directory`); return 2; }
      if (n.t === "d" || (n.t === "l" && FS.isDir(x.h, p) && !f.l)) {
        if (!FS.can(x.h, x.user, p, 4)) { x.error(`ls: cannot open directory '${t}': Permission denied`); return 2; }
        let names = FS.ls(x.h, p); if (!f.a && !f.A) names = names.filter(s => !s.startsWith("."));
        if (f.a) names = [".", "..", ...names];
        if (f.t) { const mt = nm => { const q = x.h.fs[Sim.norm(p + "/" + nm)]; return (q && q.mt) || 0; }; names.sort((u, v) => mt(v) - mt(u) || u.localeCompare(v)); if (f.r) names.reverse(); }
        else if (f.S) { names.sort((u, v) => FS.size(x.h, Sim.norm(p + "/" + v)) - FS.size(x.h, Sim.norm(p + "/" + u))); if (f.r) names.reverse(); }
        else if (f.r) names.reverse();
        if (multi) x.print(t + ":");
        if (f.l) { x.print(`total ${Math.max(4, names.length * 4)}`); names.forEach(nm => x.print(lsLong(x, nm === "." ? p : nm === ".." ? Sim.dirname(p) : p + "/" + nm, nm, f.h))); }
        else if (names.length) x.print(f[1] ? names.map(nm => colorName(x.h, Sim.norm(p + "/" + nm), nm)).join("\n") : names.map(nm => colorName(x.h, Sim.norm(p + "/" + nm), nm)).join("  "));
      } else x.print(f.l ? lsLong(x, p, t, f.h) : t);
      return 0;
    };
    const isD = t => FS.isDir(x.h, Sim.resolvePath(x.f, t));
    const filesFirst = targets.filter(t => !isD(t)), dirs = targets.filter(isD);
    let code = 0;
    if (filesFirst.length) { if (f.l) filesFirst.forEach(t => (code = one(t, false) || code)); else { const ok = filesFirst.filter(t => FS.get(x.h, Sim.resolvePath(x.f, t), false)); filesFirst.filter(t => !ok.includes(t)).forEach(t => (code = one(t, false) || code)); if (ok.length) x.print(ok.map(t => colorName(x.h, Sim.resolvePath(x.f, t), t)).join("  ")); } }
    dirs.forEach((t, i) => { if (filesFirst.length || i) x.print(""); code = one(t, targets.length > 1) || code; });
    return code;
  },
  cat(x, a) { const [f, ops] = flags(a); let i = 0; for (const r of readIn(x, ops, "cat")) { if (f.n) lines(r.text).forEach(l => x.print(`${String(++i).padStart(6)}\t${l}`)); else x.print(r.text.replace(/\n$/, "")); } return x.errBuf.length ? 1 : 0; },
  less(x, a) { return Sim.cmds.cat(x, a); },
  head(x, a) { const n = takeN(a); for (const r of readIn(x, a.filter(s => !/^-n$|^-\d+$/.test(s) && s !== String(n)), "head")) x.print(lines(r.text).slice(0, n).join("\n")); },
  tail(x, a) {
    const n = takeN(a); const fflag = a.includes("-f") || a.includes("-F");
    for (const r of readIn(x, a.filter(s => !/^-[nfF]$|^-\d+$/.test(s) && s !== String(n)), "tail")) x.print(lines(r.text).slice(-n).join("\n"));
    if (fflag) x.print(C.dim("[sim] tail -f would keep following the file. Showing what's there now."));
  },
  tee(x, a) { const [f, ops] = flags(a); for (const t of ops) { const p = Sim.resolvePath(x.f, t); if (!FS.can(x.h, x.user, FS.get(x.h, p) ? p : Sim.dirname(p), 2)) { x.error(`tee: ${t}: Permission denied`); continue; } f.a ? FS.append(x.h, p, x.stdin, { o: x.user }) : FS.write(x.h, p, x.stdin, { o: x.user }); Sim.onWrite && Sim.onWrite(x.w, x.h, p); } x.print(x.stdin.replace(/\n$/, "")); },
  touch(x, a) { for (const t of a.filter(s => !s.startsWith("-"))) { const p = Sim.resolvePath(x.f, t); if (FS.get(x.h, p)) continue; if (!FS.can(x.h, x.user, Sim.dirname(p), 2)) { x.error(`touch: cannot touch '${t}': Permission denied`); return 1; } if (!FS.isDir(x.h, Sim.dirname(p))) { x.error(`touch: cannot touch '${t}': No such file or directory`); return 1; } FS.write(x.h, p, "", { o: x.user, g: x.user }); } },
  mkdir(x, a) { const [f, ops] = flags(a, "m:"); for (const t of ops) { const p = Sim.resolvePath(x.f, t); if (FS.get(x.h, p)) { if (!f.p) { x.error(`mkdir: cannot create directory '${t}': File exists`); return 1; } continue; } if (!f.p && !FS.isDir(x.h, Sim.dirname(p))) { x.error(`mkdir: cannot create directory '${t}': No such file or directory`); return 1; } let d = Sim.dirname(p); while (!FS.get(x.h, d)) d = Sim.dirname(d); if (!FS.can(x.h, x.user, d, 2)) { x.error(`mkdir: cannot create directory '${t}': Permission denied`); return 1; } FS.mkdir(x.h, p, { o: x.user, g: x.user, m: f.m ? parseInt(f.m, 8) : 0o755 }); } },
  rm(x, a) {
    const [f, ops] = flags(a); let code = 0;
    for (const t of ops) {
      const p = Sim.resolvePath(x.f, t), n = FS.get(x.h, p, false);
      if (!n) { if (!f.f) { x.error(`rm: cannot remove '${t}': No such file or directory`); code = 1; } continue; }
      if (n.t === "d" && !f.r && !f.R) { x.error(`rm: cannot remove '${t}': Is a directory`); code = 1; continue; }
      if (p === "/" || p === "/etc" || p === "/usr") { x.error(`rm: it is dangerous to operate recursively on '${p}'\nrm: use --no-preserve-root to override this failsafe`); code = 1; continue; }
      if (!FS.can(x.h, x.user, Sim.dirname(p), 2)) { x.error(`rm: cannot remove '${t}': Permission denied`); code = 1; continue; }
      FS.rm(x.h, p); Sim.onDelete && Sim.onDelete(x.w, x.h, p);
    }
    return code;
  },
  cp(x, a) {
    const [f, ops] = flags(a); if (ops.length < 2) { x.error("cp: missing destination file operand"); return 1; }
    const dst = ops.pop();
    for (const s of ops) {
      const sp = Sim.resolvePath(x.f, s), n = FS.get(x.h, sp);
      if (!n) { x.error(`cp: cannot stat '${s}': No such file or directory`); return 1; }
      let dp = Sim.resolvePath(x.f, dst); if (FS.isDir(x.h, dp)) dp = Sim.norm(dp + "/" + Sim.basename(sp));
      if (!FS.can(x.h, x.user, FS.get(x.h, dp) ? dp : Sim.dirname(dp), 2)) { x.error(`cp: cannot create regular file '${dst}': Permission denied`); return 1; }
      if (n.t === "d") { if (!f.r && !f.R && !f.a) { x.error(`cp: -r not specified; omitting directory '${s}'`); return 1; } const pre = sp + "/"; FS.mkdir(x.h, dp, { o: x.user }); for (const k of Object.keys(x.h.fs)) if (k.startsWith(pre)) x.h.fs[dp + "/" + k.slice(pre.length)] = { ...x.h.fs[k], o: x.root ? x.h.fs[k].o : x.user }; }
      else { FS.write(x.h, dp, n.c, { o: x.root ? undefined : x.user, m: n.m, sz: n.sz }); Sim.onWrite && Sim.onWrite(x.w, x.h, dp); }
    }
  },
  mv(x, a) {
    const [, ops] = flags(a); if (ops.length < 2) { x.error("mv: missing destination file operand"); return 1; }
    const dst = ops.pop();
    for (const s of ops) {
      const sp = Sim.resolvePath(x.f, s); if (!FS.get(x.h, sp, false)) { x.error(`mv: cannot stat '${s}': No such file or directory`); return 1; }
      let dp = Sim.resolvePath(x.f, dst); if (FS.isDir(x.h, dp)) dp = Sim.norm(dp + "/" + Sim.basename(sp));
      if (!FS.can(x.h, x.user, Sim.dirname(sp), 2) || !FS.can(x.h, x.user, Sim.dirname(dp), 2)) { x.error(`mv: cannot move '${s}' to '${dst}': Permission denied`); return 1; }
      const pre = sp + "/";
      for (const k of Object.keys(x.h.fs)) { if (k === sp) { x.h.fs[dp] = x.h.fs[k]; delete x.h.fs[k]; } else if (k.startsWith(pre)) { x.h.fs[dp + "/" + k.slice(pre.length)] = x.h.fs[k]; delete x.h.fs[k]; } }
      Sim.onWrite && Sim.onWrite(x.w, x.h, dp); Sim.onDelete && Sim.onDelete(x.w, x.h, sp);
    }
  },
  ln(x, a) { const [f, ops] = flags(a); if (!f.s) { x.error("ln: hard links aren't simulated; use ln -s"); return 1; } let [to, at] = ops; let p = Sim.resolvePath(x.f, at || Sim.basename(to)); if (FS.isDir(x.h, p) && !FS.get(x.h, p, false)?.to) p = Sim.norm(p + "/" + Sim.basename(to)); if (FS.get(x.h, p, false) && !f.f) { x.error(`ln: failed to create symbolic link '${at}': File exists`); return 1; } if (!FS.can(x.h, x.user, Sim.dirname(p), 2)) { x.error(`ln: failed to create symbolic link '${at}': Permission denied`); return 1; } FS.link(x.h, p, to.startsWith("/") ? to : to); Sim.onWrite && Sim.onWrite(x.w, x.h, p); },
  readlink(x, a) { const p = Sim.resolvePath(x.f, a.filter(s => !s.startsWith("-"))[0] || ""); const n = FS.get(x.h, p, false); if (n?.t === "l") x.print(a.includes("-f") ? FS.resolve(x.h, p) : n.to); else return 1; },
  chmod(x, a) {
    const [f, ops] = flags(a.map(s => /^[ugoa]*[+-=][rwxXst]+$/.test(s) ? "\0" + s : s));
    const mode = (ops.shift() || "").replace("\0", "");
    if (!mode) { x.error("chmod: missing operand"); return 1; }
    for (const t of ops) {
      const p = Sim.resolvePath(x.f, t), n = FS.get(x.h, p);
      if (!n) { x.error(`chmod: cannot access '${t}': No such file or directory`); return 1; }
      if (!x.root && n.o !== x.user) { x.error(`chmod: changing permissions of '${t}': Operation not permitted`); return 1; }
      const apply = node => { node.m = Sim.applyMode(node.m, mode); };
      apply(n);
      if (f.R) { const pre = FS.resolve(x.h, p) + "/"; for (const k in x.h.fs) if (k.startsWith(pre)) apply(x.h.fs[k]); }
    }
  },
  chown(x, a) {
    const [f, ops] = flags(a); const spec = ops.shift() || ""; const [u, g] = spec.split(":");
    if (!x.root) { x.error(`chown: changing ownership of '${ops[0]}': Operation not permitted`); return 1; }
    if (u && !x.h.users[u]) { x.error(`chown: invalid user: '${spec}'`); return 1; }
    for (const t of ops) {
      const p = Sim.resolvePath(x.f, t), n = FS.get(x.h, p); if (!n) { x.error(`chown: cannot access '${t}': No such file or directory`); return 1; }
      const apply = node => { if (u) node.o = u; if (g !== undefined) node.g = g || u; };
      apply(n); if (f.R) { const pre = FS.resolve(x.h, p) + "/"; for (const k in x.h.fs) if (k.startsWith(pre)) apply(x.h.fs[k]); }
    }
  },
  grep(x, a) {
    const [f, ops] = flags(a, "e:A:B:C:m:");
    const pat = f.e || ops.shift(); if (pat == null) { x.error("Usage: grep [OPTION]... PATTERNS [FILE]..."); return 2; }
    let re; try { re = new RegExp(f.F ? pat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : f.E || f.P ? pat : pat.replace(/\\\|/g, "|").replace(/\\([(){}+?])/g, "$1"), f.i ? "i" : ""); } catch (e) { x.error(`grep: Invalid regular expression`); return 2; }
    if (f.w) re = new RegExp(`\\b(?:${re.source})\\b`, re.flags);
    let files = ops;
    if ((f.r || f.R) && files.length) files = files.flatMap(t => { const p = Sim.resolvePath(x.f, t); if (!FS.isDir(x.h, p)) return [t]; return Object.keys(x.h.fs).filter(k => k.startsWith(p + "/") && x.h.fs[k].t === "f").map(k => k); });
    const src = readIn(x, files, "grep"); let any = false; const multi = src.length > 1;
    for (const r of src) {
      let n = 0;
      const L = lines(r.text);
      L.forEach((l, i) => {
        const hit = re.test(l) !== !!f.v; if (!hit) return; any = true; n++;
        if (f.c || f.l || f.q) return;
        const shown = f.o ? (l.match(new RegExp(re.source, re.flags + "g")) || []).join("\n") : f.v ? l : l.replace(new RegExp(re.source, re.flags + "g"), m => C.red(C.bold(m)));
        x.print((multi && !f.h ? C.mag(r.name) + ":" : "") + (f.n ? C.green(i + 1) + ":" : "") + shown);
      });
      if (f.c) x.print((multi ? r.name + ":" : "") + n);
      if (f.l && n) x.print(r.name);
    }
    return any ? 0 : 1;
  },
  wc(x, a) {
    const [f, ops] = flags(a); const src = readIn(x, ops, "wc"); const only = f.l || f.w || f.c;
    src.forEach(r => { const l = (r.text.match(/\n/g) || []).length, wd = (r.text.match(/\S+/g) || []).length, c = r.text.length; const cols = only ? [f.l && l, f.w && wd, f.c && c].filter(v => v !== false && v !== undefined) : [l, wd, c]; x.print(cols.map(v => String(v).padStart(ops.length || !only ? 7 : 0)).join(" ").trim() + (ops.length ? " " + r.name : "")); });
  },
  sort(x, a) { const [f, ops] = flags(a, "k:t:"); let L = readIn(x, ops, "sort").flatMap(r => lines(r.text)); const key = l => { if (!f.k) return l; const parts = l.trim().split(f.t || /\s+/); return parts[parseInt(f.k) - 1] || ""; }; L.sort((p, q) => f.n || f.h ? parseFloat(key(p)) - parseFloat(key(q)) : key(p).localeCompare(key(q))); if (f.r) L.reverse(); if (f.u) L = [...new Set(L)]; if (L.length) x.print(L.join("\n")); },
  uniq(x, a) { const [f, ops] = flags(a); const L = readIn(x, ops, "uniq").flatMap(r => lines(r.text)); const out = []; for (const l of L) { const last = out[out.length - 1]; if (last && last[0] === l) last[1]++; else out.push([l, 1]); } x.print(out.filter(([, n]) => !f.d || n > 1).map(([l, n]) => f.c ? `${String(n).padStart(7)} ${l}` : l).join("\n")); },
  cut(x, a) { const [f, ops] = flags(a, "d:f:c:"); const d = f.d ?? "\t"; const fields = String(f.f || "1").split(",").flatMap(s => s.includes("-") ? (() => { const [p, q] = s.split("-").map(Number); return Array.from({ length: (q || 20) - p + 1 }, (_, i) => p + i); })() : [Number(s)]); x.print(readIn(x, ops, "cut").flatMap(r => lines(r.text)).map(l => f.c ? l.slice(Number(f.c.split("-")[0]) - 1, Number(f.c.split("-")[1] || f.c)) : l.split(d).filter((_, i) => fields.includes(i + 1)).join(d)).join("\n")); },
  awk(x, a) {
    const [f, ops] = flags(a, "F:"); const prog = ops.shift() || ""; const sep = f.F ? new RegExp(f.F.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) : /\s+/;
    const m = prog.match(/^\s*(?:\/(.+?)\/\s*)?(?:\$(\d+)\s*([=!]=|~)\s*"?([^"\s{]+)"?\s*)?\{\s*print\s*(.*?)\s*;?\s*\}\s*$/);
    if (!m) { x.error("awk: [sim] only simple programs are supported, like '{print $1}' or '/error/ {print $2}'"); return 2; }
    const [, rx, fld, op, val, what] = m;
    const out = [];
    readIn(x, ops, "awk").flatMap(r => lines(r.text)).forEach((l, i) => {
      const cols = l.trim().split(sep); const get = n => n === "0" ? l : n === "NF" ? cols[cols.length - 1] : cols[Number(n) - 1] ?? "";
      if (rx && !new RegExp(rx).test(l)) return;
      if (fld) { const v = get(fld); if (op === "==" && v !== val) return; if (op === "!=" && v === val) return; if (op === "~" && !new RegExp(val).test(v)) return; }
      out.push(what ? what.split(/\s*,\s*/).map(t => t.startsWith("$") ? get(t.slice(1)) : t === "NR" ? String(i + 1) : t.replace(/^"|"$/g, "")).join(" ") : l);
    });
    if (out.length) x.print(out.join("\n"));
  },
  sed(x, a) {
    const [f, ops] = flags(a); const prog = ops.shift() || "";
    const m = prog.match(/^s(.)(.*?)\1(.*?)\1(g?)$/);
    if (!m) { x.error("sed: [sim] only s/old/new/ (with an optional g) is supported"); return 1; }
    const re = new RegExp(m[2].replace(/\\\(/g, "(").replace(/\\\)/g, ")"), m[4] ? "g" : "");
    const rep = m[3].replace(/\\(\d)/g, "$$$1").replace(/&/g, "$&");
    if (f.i) { for (const t of ops) { const p = Sim.resolvePath(x.f, t), c = FS.read(x.h, p); if (c == null) { x.error(`sed: can't read ${t}: No such file or directory`); return 2; } if (!FS.can(x.h, x.user, p, 2)) { x.error(`sed: couldn't open temporary file: Permission denied`); return 4; } FS.write(x.h, p, lines(c).map(l => l.replace(re, rep)).join("\n") + "\n"); Sim.onWrite && Sim.onWrite(x.w, x.h, p); } return 0; }
    x.print(readIn(x, ops, "sed").flatMap(r => lines(r.text)).map(l => l.replace(re, rep)).join("\n"));
  },
  tr(x, a) { const [f, ops] = flags(a); const s = x.stdin.replace(/\n$/, ""); if (f.d) x.print(s.split("").filter(c => !ops[0].includes(c)).join("")); else if (ops[0] === "a-z" && ops[1] === "A-Z") x.print(s.toUpperCase()); else if (ops[0] === "A-Z" && ops[1] === "a-z") x.print(s.toLowerCase()); else x.print(s.split("").map(c => { const i = (ops[0] || "").indexOf(c); return i >= 0 ? (ops[1] || "")[Math.min(i, (ops[1] || "").length - 1)] : c; }).join("")); },
  base64(x, a) { const [f, ops] = flags(a); const t = ops.length ? readIn(x, ops, "base64")[0]?.text || "" : x.stdin; try { x.print(f.d || f.decode ? decodeURIComponent(escape(atob(t.trim()))) : btoa(unescape(encodeURIComponent(t)))); } catch (e) { x.error("base64: invalid input"); return 1; } },
  find(x, a) {
    const start = a[0] && !a[0].startsWith("-") ? a[0] : "."; const rest = a[0] && !a[0].startsWith("-") ? a.slice(1) : a;
    const o = {}; for (let i = 0; i < rest.length; i++) { const k = rest[i]; if (["-name", "-iname", "-type", "-size", "-user", "-perm", "-maxdepth", "-mtime"].includes(k)) o[k] = rest[++i]; else if (k === "-delete") o.del = true; }
    const base = Sim.resolvePath(x.f, start); if (!FS.get(x.h, base)) { x.error(`find: '${start}': No such file or directory`); return 1; }
    const re = o["-name"] || o["-iname"] ? new RegExp("^" + (o["-name"] || o["-iname"]).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", o["-iname"] ? "i" : "") : null;
    const size = o["-size"] && o["-size"].match(/^([+-]?)(\d+)([kMG]?)$/);
    const keys = Object.keys(x.h.fs).filter(k => k === base || k.startsWith(base === "/" ? "/" : base + "/")).sort();
    let denied = false;
    for (const k of keys) {
      const n = x.h.fs[k], depth = k === base ? 0 : k.slice(base.length).split("/").filter(Boolean).length;
      if (o["-maxdepth"] && depth > Number(o["-maxdepth"])) continue;
      if (!x.root && !FS.can(x.h, x.user, Sim.dirname(k), 4)) { denied = true; continue; }
      if (re && !re.test(Sim.basename(k))) continue;
      if (o["-type"] && ((o["-type"] === "f") !== (n.t === "f") || (o["-type"] === "d") !== (n.t === "d"))) continue;
      if (o["-user"] && n.o !== o["-user"]) continue;
      if (o["-perm"] && !(Sim.permMatch && Sim.permMatch(n.m || 0, o["-perm"]))) continue;
      if (size) { const mult = { k: 1024, M: MB, G: GB, "": 512 }[size[3]]; const lim = Number(size[2]) * mult, s = FS.size(x.h, k); if (size[1] === "+" ? s <= lim : size[1] === "-" ? s >= lim : Math.ceil(s / mult) !== Number(size[2])) continue; }
      const shown = start === "." ? "." + k.slice(base.length) || "." : start.endsWith("/") ? start + k.slice(base.length + 1) : start + k.slice(base.length);
      if (o.del) { FS.rm(x.h, k); continue; }
      x.print(shown || ".");
    }
    if (denied) x.error("find: some directories: Permission denied");
  },
  tree(x, a) { const p = Sim.resolvePath(x.f, a[0] || "."); const walk = (d, pre) => { const names = FS.ls(x.h, d).filter(n => !n.startsWith(".")); names.forEach((n, i) => { const last = i === names.length - 1; x.print(pre + (last ? "└── " : "├── ") + colorName(x.h, d + "/" + n, n)); if (FS.isDir(x.h, Sim.norm(d + "/" + n))) walk(Sim.norm(d + "/" + n), pre + (last ? "    " : "│   ")); }); }; x.print(C.bold(C.blue(a[0] || "."))); walk(p, ""); },
  du(x, a) {
    const [f, ops] = flags(a); const md = f["max-depth"] != null ? Number(f["max-depth"]) : f.d ? Number(f.d) : null;
    const fmt = b => f.h ? Sim.human(b) : String(Math.ceil(b / 1024));
    for (const t of ops.length ? ops : ["."]) {
      const p = Sim.resolvePath(x.f, t);
      if (!FS.get(x.h, p)) { x.error(`du: cannot access '${t}': No such file or directory`); return 1; }
      if (md === 1) FS.ls(x.h, p).forEach(n => { const q = Sim.norm(p + "/" + n); if (FS.isDir(x.h, q)) x.print(`${fmt(FS.du(x.h, q))}\t${t === "." ? "./" + n : Sim.norm(t + "/" + n)}`); });
      x.print(`${fmt(FS.du(x.h, p))}\t${t}`);
    }
  },
  df(x, a) {
    const [f] = flags(a); const h = x.h, used = Sim.diskUsed(h), tot = h.disk.total, hm = f.h ? Sim.human : b => String(Math.round(b / 1024));
    x.print(Sim.table([["Filesystem", f.h ? "Size" : "1K-blocks", "Used", "Avail", "Use%", "Mounted on"], ["/dev/vda1", hm(tot), hm(Math.min(used, tot)), hm(Math.max(0, tot - used)), Math.min(100, Math.round(used / tot * 100)) + "%", "/"], ["tmpfs", hm(h.mem.total / 2), "0", hm(h.mem.total / 2), "0%", "/dev/shm"]], 1));
  },
  free(x, a) {
    const [f] = flags(a); const h = x.h, u = Sim.memUsed(h), t = h.mem.total, div = f.m ? MB : f.g ? GB : f.h ? 1 : 1024;
    const v = b => f.h ? Sim.human(b) : String(Math.round(b / div));
    x.print(Sim.table([["", "total", "used", "free", "shared", "buff/cache", "available"], ["Mem:", v(t), v(u), v(Math.max(0, t - u - t * 0.1)), v(t * 0.01), v(t * 0.1), v(Math.max(0, t - u))], ["Swap:", "0", "0", "0"]], 4));
  },
  uptime(x) { const h = x.h, load = Math.min(9, h.procs.reduce((t, p) => t + p.cpu, 0) / 100); x.print(` ${Sim.fmtTime(Sim.now(x.w))} up 3 days,  2:11,  1 user,  load average: ${load.toFixed(2)}, ${(load * 0.8).toFixed(2)}, ${(load * 0.5).toFixed(2)}`); },
  uname(x, a) { x.print(a.includes("-a") ? `Linux ${x.h.name} 6.8.0-49-generic #49-Ubuntu SMP x86_64 GNU/Linux` : a.includes("-r") ? "6.8.0-49-generic" : "Linux"); },
  id(x, a) { const n = a[0] || x.user, u = x.h.users[n]; if (!u) { x.error(`id: '${n}': no such user`); return 1; } const gs = [n, ...u.groups.filter(g => g !== n)]; x.print(`uid=${u.uid}(${n}) gid=${u.uid}(${n}) groups=${gs.map((g, i) => `${i ? 1000 + i * 7 : u.uid}(${g})`).join(",")}`); },
  groups(x, a) { const n = a[0] || x.user, u = x.h.users[n]; if (!u) return 1; x.print((a[0] ? n + " : " : "") + [n, ...u.groups.filter(g => g !== n)].join(" ")); },
  ps(x, a) {
    const h = x.h; const wide = a.some(s => /a|e|x/.test(s));
    const procs = (wide ? h.procs : h.procs.filter(p => p.user === x.user)).slice().sort((p, q) => p.pid - q.pid);
    const memPct = p => p.rss ? (p.rss / h.mem.total * 100) : p.mem;
    if (a.some(s => s.includes("u"))) x.print(Sim.table([["USER", "PID", "%CPU", "%MEM", "VSZ", "RSS", "TTY", "STAT", "START", "TIME", "COMMAND"], ...procs.map(p => [p.user.slice(0, 8), p.pid, p.cpu.toFixed(1), memPct(p).toFixed(1), Math.round(memPct(p) * h.mem.total / 100 / 1024 * 1.6 + 8000), Math.round(memPct(p) * h.mem.total / 100 / 1024), "?", p.cpu > 50 ? "R" : "Ss", Sim.fmtTime(SIM_BASE + p.start * SIM_TICK_MS).slice(0, 5), p.cpu > 50 ? "41:07" : "0:00", p.cmd])], 1));
    else if (a.includes("-ef")) x.print(Sim.table([["UID", "PID", "PPID", "C", "STIME", "TTY", "TIME", "CMD"], ...procs.map(p => [p.user, p.pid, p.pid === 1 ? 0 : 1, Math.round(p.cpu), "09:00", "?", "00:00:00", p.cmd])], 1));
    else x.print(Sim.table([["PID", "TTY", "TIME", "CMD"], [x.h.pid + 1, "pts/0", "00:00:00", "bash"], [x.h.pid + 2, "pts/0", "00:00:00", "ps"]], 1));
  },
  top(x) {
    const h = x.h, load = h.procs.reduce((t, p) => t + p.cpu, 0) / 100, mt = h.mem.total / MB, mu = Sim.memUsed(h) / MB;
    const cpu = Math.min(100, h.procs.reduce((t, p) => t + p.cpu, 0) / h.cpus);
    x.print([`top - ${Sim.fmtTime(Sim.now(x.w))} up 3 days,  2:11,  1 user,  load average: ${load.toFixed(2)}, ${(load * .8).toFixed(2)}, ${(load * .5).toFixed(2)}`,
      `Tasks: ${String(h.procs.length + 90).padStart(3)} total,   ${h.procs.filter(p => p.cpu > 50).length + 1} running, ${h.procs.length + 89} sleeping,   0 stopped,   0 zombie`,
      `%Cpu(s): ${cpu.toFixed(1).padStart(4)} us,  0.7 sy,  0.0 ni, ${Math.max(0, 99.3 - cpu).toFixed(1).padStart(4)} id,  0.0 wa,  0.0 hi,  0.0 si,  0.0 st`,
      `MiB Mem : ${mt.toFixed(1).padStart(8)} total, ${(mt - mu).toFixed(1).padStart(8)} free, ${mu.toFixed(1).padStart(8)} used,    120.0 buff/cache`, "",
      C.bold(Sim.table([["    PID", "USER", "%CPU", "%MEM", "COMMAND"], ...h.procs.slice().sort((p, q) => q.cpu - p.cpu || q.mem - p.mem).slice(0, 10).map(p => [String(p.pid).padStart(7), p.user.slice(0, 8), p.cpu.toFixed(1), (p.rss ? p.rss / h.mem.total * 100 : p.mem).toFixed(1), p.cmd.split(" ")[0].split("/").pop()])]).split("\n")[0]),
      ...Sim.table([["    PID", "USER", "%CPU", "%MEM", "COMMAND"], ...h.procs.slice().sort((p, q) => q.cpu - p.cpu || q.mem - p.mem).slice(0, 10).map(p => [String(p.pid).padStart(7), p.user.slice(0, 8), p.cpu.toFixed(1), (p.rss ? p.rss / h.mem.total * 100 : p.mem).toFixed(1), p.cmd.split(" ")[0].split("/").pop()])]).split("\n").slice(1),
      C.dim("[sim] top normally refreshes until you press q. Here you get one snapshot.")].join("\n"));
  },
  htop(x) { return Sim.cmds.top(x); },
  kill(x, a) {
    if (a[0] === "-l") { x.print(" 1) SIGHUP  2) SIGINT  9) SIGKILL 15) SIGTERM"); return 0; }
    const sig = a.find(s => /^-/.test(s)) || "-15"; let code = 0;
    for (const s of a.filter(s => !/^-/.test(s))) {
      const pid = Number(s), p = x.h.procs.find(q => q.pid === pid);
      if (!p) { x.error(`bash: kill: (${s}) - No such process`); code = 1; continue; }
      if (!x.root && p.user !== x.user) { x.error(`bash: kill: (${s}) - Operation not permitted`); code = 1; continue; }
      if (p.pid === 1) { x.error(`bash: kill: (1) - Operation not permitted`); code = 1; continue; }
      if (p.stubborn && !/9|KILL/.test(sig)) { p.ignoredTerm = (p.ignoredTerm || 0) + 1; continue; } // ignores SIGTERM
      Sim.procExit(x.w, x.h, p, /9|KILL/.test(sig) ? "SIGKILL" : "SIGTERM");
    }
    return code;
  },
  pkill(x, a) { const sig = a.find(s => /^-(9|KILL|SIGKILL|15|TERM)$/.test(s)); const [f, ops] = flags(a.filter(s => s !== sig)); const kill9 = sig && /9|KILL/.test(sig); const re = new RegExp(ops[0] || "^$"); const hit = x.h.procs.filter(p => p.pid !== 1 && re.test(f.f ? p.cmd : p.cmd.split(" ")[0].split("/").pop())); if (!hit.length) return 1; for (const p of hit) { if (!x.root && p.user !== x.user) { x.error(`pkill: killing pid ${p.pid} failed: Operation not permitted`); continue; } if (p.stubborn && !kill9) { p.ignoredTerm = (p.ignoredTerm || 0) + 1; continue; } Sim.procExit(x.w, x.h, p, kill9 ? "SIGKILL" : "SIGTERM"); } },
  pgrep(x, a) { const [f, ops] = flags(a); const re = new RegExp(ops[0] || "^$"); const hit = x.h.procs.filter(p => re.test(f.f ? p.cmd : p.cmd.split(" ")[0].split("/").pop())); hit.forEach(p => x.print(f.a || f.l ? `${p.pid} ${p.cmd}` : p.pid)); return hit.length ? 0 : 1; },
  lsof(x, a) {
    const i = a.indexOf("-i"); const spec = i >= 0 ? a[i + 1] || "" : ""; const port = Number((spec.match(/:(\d+)/) || [])[1]);
    if (!x.root) { x.print(C.dim("(run with sudo to see processes owned by other users)")); }
    const rows = [];
    for (const p of x.h.procs) for (const l of p.listen || []) if (!port || l.port === port) rows.push([p.cmd.split(" ")[0].split("/").pop().slice(0, 9), p.pid, p.user, "6u", "IPv4", 20000 + p.pid, "0t0", "TCP", `${l.addr === "0.0.0.0" ? "*" : l.addr}:${l.port} (LISTEN)`]);
    if (!rows.length) return 1;
    x.print(Sim.table([["COMMAND", "PID", "USER", "FD", "TYPE", "DEVICE", "SIZE/OFF", "NODE", "NAME"], ...rows], 1));
  },
  // ---- users ----
  adduser(x, a) {
    if (!x.root) Sim.die(1, `${x.cmdName === "useradd" ? "useradd" : "adduser"}: Only root may add a user or group to the system.`);
    const [f, ops] = flags(a, "s:G:g:c:d:"); const name = ops[0];
    if (!name) { x.error("adduser: Only one or two names allowed."); return 1; }
    if (x.h.users[name]) { x.error(`adduser: The user \`${name}' already exists.`); return 1; }
    const groups = f.G ? f.G.split(",") : [];
    if (x.cmdName === "useradd") { Sim.addUser(x.w, x.h, name, { groups, noHome: !f.m, shell: f.s }); return 0; }
    if (f["disabled-password"]) { Sim.addUser(x.w, x.h, name, { groups }); x.print(`info: Adding user \`${name}' ...\ninfo: Creating home directory \`/home/${name}' ...`); return 0; }
    x.print(`info: Adding user \`${name}' ...\ninfo: Selecting UID/GID from range 1000 to 59999 ...\ninfo: Adding new group \`${name}' (${1000 + Object.keys(x.h.users).length}) ...\ninfo: Creating home directory \`/home/${name}' ...\ninfo: Copying files from \`/etc/skel' ...`);
    x.ask("New password: ", "passwd1", { user: name, create: true, groups, cmd: "adduser " + name }, { secret: true });
  },
  usermod(x, a) {
    if (!x.root) Sim.die(1, "usermod: Permission denied.");
    const [f, ops] = flags(a, "G:s:L"); const u = x.h.users[ops[0]];
    if (!u) { x.error(`usermod: user '${ops[0]}' does not exist`); return 6; }
    if (f.G) { const gs = f.G.split(","); u.groups = f.a ? [...new Set([...u.groups, ...gs])] : gs; }
    if (f.L) u.pw = null;
    if (f.s) u.shell = f.s;
  },
  gpasswd(x, a) { if (a[0] === "-a" && x.root && x.h.users[a[1]]) { x.h.users[a[1]].groups.push(a[2]); x.print(`Adding user ${a[1]} to group ${a[2]}`); return 0; } return 1; },
  deluser(x, a) { if (!x.root) Sim.die(1, "deluser: Only root may remove a user or group from the system."); const n = a.filter(s => !s.startsWith("-"))[0]; if (!x.h.users[n]) { x.error(`deluser: The user \`${n}' does not exist.`); return 2; } delete x.h.users[n]; if (a.includes("--remove-home")) FS.rm(x.h, "/home/" + n); x.print(`info: Removing user \`${n}' ...\ninfo: Done.`); },
  passwd(x, a) {
    const [f, ops] = flags(a); const who = ops[0] || x.user;
    if (who !== x.user && !x.root) Sim.die(1, `passwd: You may not view or modify password information for ${who}.`);
    if (f.l) { x.h.users[who].pw = null; x.print("passwd: password changed."); return 0; }
    x.ask("New password: ", "passwd1", { user: who, cmd: "passwd " + who }, { secret: true });
  },
  // ---- editor ----
  vim(x, a) {
    const t = a.filter(s => !s.startsWith("-") && !s.startsWith("+"))[0];
    if (!t) { x.print(C.dim("[sim] Give the editor a file name, e.g. nano Dockerfile")); return 1; }
    const p = Sim.resolvePath(x.f, t);
    if (!FS.isDir(x.h, Sim.dirname(p))) { x.error(`"${t}" [New DIRECTORY] (the folder ${Sim.dirname(p)} doesn't exist yet: mkdir -p it first)`); return 1; }
    if (FS.isDir(x.h, p)) { x.error(`"${t}" is a directory`); return 1; }
    if (FS.get(x.h, p) && !FS.can(x.h, x.user, p, 4)) { x.error(`"${t}" [Permission Denied]`); return 1; }
    x.edit(p); w_editorUser(x);
  }
});
const w_editorUser = x => { if (x.w.editor) { x.w.editor.user = x.user; x.w.editor.prog = x.cmdName; } };
const takeN = a => { const i = a.indexOf("-n"); if (i >= 0) return Number(a[i + 1]); const d = a.find(s => /^-\d+$/.test(s)); return d ? Number(d.slice(1)) : 10; };
Sim.applyMode = (m, mode) => {
  if (/^[0-7]{3,4}$/.test(mode)) return parseInt(mode, 8);
  for (const part of mode.split(",")) {
    const mm = part.match(/^([ugoa]*)([+\-=])([rwxXst]*)$/); if (!mm) continue;
    const who = mm[1] || "a", bits = { r: 4, w: 2, x: 1, X: 1, s: 0, t: 0 };
    let v = 0; for (const c of mm[3]) v |= bits[c];
    let mask = 0; for (const c of who) mask |= c === "u" ? v << 6 : c === "g" ? v << 3 : c === "o" ? v : (v << 6) | (v << 3) | v;
    // s: setuid (u) / setgid (g); t: sticky
    if (mm[3].includes("s")) { if (/[ua]/.test(who)) mask |= 0o4000; if (/[ga]/.test(who)) mask |= 0o2000; }
    if (mm[3].includes("t")) mask |= 0o1000;
    if (mm[2] === "+") m |= mask; else if (mm[2] === "-") m &= ~mask; else { let clear = 0; for (const c of who) clear |= c === "u" ? 0o700 : c === "g" ? 0o070 : c === "o" ? 0o007 : 0o777; m = (m & ~clear) | mask; }
  }
  return m;
};
function lsLong(x, p, name, human) {
  const n = FS.get(x.h, p, false) || { t: "d", m: 0o755, o: "root", g: "root" };
  const sz = n.t === "d" ? 4096 : n.t === "l" ? n.to.length : n.sz ?? (n.c || "").length;
  return `${Sim.modeStr(n)} 1 ${pad(n.o, 6)}${pad(n.g, 6)}${String(human ? Sim.human(sz) : sz).padStart(6)} ${Sim.lsDate ? Sim.lsDate(n.mt || 1796202000000) : "Dec  2 09:00"} ${colorName(x.h, p, name)}${n.t === "l" ? " -> " + n.to : ""}`;
}
// /etc/passwd and /etc/group are generated from host.users
Sim.vfiles["/etc/passwd"] = (w, h) => Object.entries(h.users).map(([n, u]) => `${n}:x:${u.uid}:${u.uid}::${u.home}:${u.shell}`).join("\n") + "\n";
Sim.vfiles["/etc/group"] = (w, h) => { const g = {}; Object.entries(h.users).forEach(([n, u]) => { g[n] = g[n] || []; u.groups.forEach(x => (g[x] = g[x] || []).push(n)); }); return Object.entries(g).map(([n, m], i) => `${n}:x:${1000 + i}:${m.filter(v => v !== n).join(",")}`).join("\n") + "\n"; };
Sim.vfiles["/etc/shadow"] = null;
delete Sim.vfiles["/etc/shadow"];

// password prompts (adduser, passwd)
Sim.cont.passwd1 = (x, pw, d) => { if (!pw) { x.print("No password has been supplied."); x.ask("New password: ", "passwd1", d, { secret: true }); return 0; } x.ask("Retype new password: ", "passwd2", { ...d, pw }, { secret: true }); };
Sim.cont.passwd2 = (x, pw, d) => {
  if (pw !== d.pw) { x.print("Sorry, passwords do not match.\npasswd: Authentication token manipulation error\npasswd: password unchanged"); if (d.create) Sim.addUser(x.w, x.h, d.user, { groups: d.groups }); return 10; }
  if (d.create) { Sim.addUser(x.w, x.h, d.user, { groups: d.groups, pw: d.pw }); x.print(`passwd: password updated successfully\nChanging the user information for ${d.user}\nEnter the new value, or press ENTER for the default\n\tFull Name []: \n\tRoom Number []: \n\tWork Phone []: \n\tHome Phone []: \n\tOther []: \n${C.dim("[sim] the details questions were skipped with their defaults")}\ninfo: Adding new user \`${d.user}' to supplemental / extra groups \`users' ...`); }
  else { x.h.users[d.user].pw = d.pw; x.print("passwd: password updated successfully"); }
};

/* ---------- processes exiting (hooks let other modules react) ---------- */
Sim.procExit = (w, h, p, why) => {
  Sim.kill(w, h, p.pid);
  const unit = p.unit && h.units[p.unit];
  if (unit && unit.active === "active") {
    if (unit.restart && why !== "stop") { Sim.jlog(w, h, p.unit, `${p.unit}.service: Main process exited, code=killed, status=${why === "SIGKILL" ? "9/KILL" : "15/TERM"}`); Sim.after(w, 2, "unitRestart", { host: h.name, unit: p.unit }); unit.active = "activating"; }
    else { unit.active = why === "SIGKILL" || why === "crash" ? "failed" : "inactive"; Sim.jlog(w, h, p.unit, `${p.unit}.service: ${why === "crash" ? "Main process exited, code=exited, status=1/FAILURE" : "Deactivated successfully."}`); }
  }
};
Sim.timers.unitRestart = (w, d) => { const h = w.hosts[d.host]; if (!h || !h.units[d.unit]) return; Sim.jlog(w, h, d.unit, `${d.unit}.service: Scheduled restart job, restart counter is at 1.`); Sim.systemd.start(w, h, d.unit, true); };

/* ---------- systemd ---------- */
// Daemons know how to start a binary named in ExecStart. Other modules add theirs (nginx, caddy, node...).
Sim.daemons = {
  "/usr/sbin/sshd": (w, h, u) => { const cfg = Sim.sshd.load(h); if (!cfg.ok) return { err: cfg.error }; h.sshdActive = cfg.value; return { procs: [{ user: "root", cmd: "sshd: /usr/sbin/sshd -D [listener] 0 of 10-100 startups", listen: [{ port: Number(cfg.value.port || 22), addr: "0.0.0.0" }], kind: "sshd" }], log: `Server listening on 0.0.0.0 port ${cfg.value.port || 22}.` }; },
  "/usr/bin/sleep": () => ({ procs: [{ cmd: "/usr/bin/sleep infinity" }] }),
  "/usr/sbin/cron": () => ({ procs: [{ cmd: "/usr/sbin/cron -f" }] }),
  "/usr/bin/fail2ban-server": () => ({ procs: [{ cmd: "/usr/bin/python3 /usr/bin/fail2ban-server -xf start", mem: 2.1 }], log: "Server ready" })
};
Sim.systemd = {
  path(h, name) { for (const d of ["/etc/systemd/system", "/lib/systemd/system"]) if (FS.get(h, `${d}/${name}.service`)) return `${d}/${name}.service`; return null; },
  read(h, name) { const p = Sim.systemd.path(h, name); return p ? { p, text: FS.read(h, p) } : null; },
  unit(h, name) { return h.units[name] || (h.units[name] = { active: "inactive", enabled: false, loaded: null }); },
  start(w, h, name, auto) {
    const f = Sim.systemd.read(h, name); if (!f) return { err: `Failed to start ${name}.service: Unit ${name}.service not found.` };
    const u = Sim.systemd.unit(h, name);
    if (u.loaded !== null && u.loaded !== Sim.hash(f.text) && !auto) u.stale = true;
    const parsed = Parse.unit(u.loadedText ?? f.text);
    if (!parsed.ok) { u.active = "failed"; Sim.jlog(w, h, name, `/etc/systemd/system/${name}.service: ${parsed.error}`, 3); return { err: `Failed to start ${name}.service: Unit ${name}.service has a bad unit file setting.\nSee system logs and 'systemctl status ${name}.service' for details.` }; }
    if (u.active === "active") return { ok: true };
    const svc = parsed.value.service, exec = svc.ExecStart.replace(/^[-@+!]+/, ""), bin = exec.split(/\s+/)[0];
    const d = Sim.daemons[bin];
    const fail = (msg, code = "1/FAILURE") => {
      u.active = "failed"; Sim.jlog(w, h, name, msg, 3); Sim.jlog(w, h, name, `${name}.service: Main process exited, code=exited, status=${code}`, 3); Sim.jlog(w, h, "systemd", `${name}.service: Failed with result 'exit-code'.`, 3);
      if (svc.Restart === "always" || svc.Restart === "on-failure") { u.restartCount = (u.restartCount || 0) + 1; if (u.restartCount < 5) { Sim.after(w, 3, "unitRestart", { host: h.name, unit: name }); u.active = "activating"; } }
      return { err: `Job for ${name}.service failed because the control process exited with error code.\nSee "systemctl status ${name}.service" and "journalctl -xeu ${name}.service" for details.` };
    };
    if (!FS.get(h, bin) && !d) return fail(`${name}.service: Failed to locate executable ${bin}: No such file or directory`, "203/EXEC");
    if (!d) return fail(`${name}.service: Failed to execute ${bin}: Exec format error`, "203/EXEC");
    const r = d(w, h, { name, exec, svc, env: parsed.value.env, user: svc.User || "root", cwd: svc.WorkingDirectory || "/" });
    if (r.err) return fail(r.err);
    for (const p of r.procs) {
      for (const l of p.listen || []) {
        const clash = Sim.net.listeners(w, h).find(q => q.port === l.port && (q.addr === "0.0.0.0" || l.addr === "0.0.0.0" || q.addr === l.addr));
        if (clash) return fail(r.bindErr ? r.bindErr(l.port) : `Error: listen tcp ${l.addr}:${l.port}: bind: address already in use`);
      }
    }
    h.procs = h.procs.filter(p => p.unit !== name);
    r.procs.forEach(p => Sim.spawn(w, h, { user: svc.User || "root", unit: name, ...p }));
    u.active = "active"; u.since = w.tick; u.restart = svc.Restart === "always" || svc.Restart === "on-failure"; u.desc = parsed.value.unit.Description || name; u.restartCount = auto ? u.restartCount : 0;
    Sim.jlog(w, h, "systemd", `Started ${name}.service - ${u.desc}.`);
    if (r.log) [].concat(r.log).forEach(m => Sim.jlog(w, h, name, m));
    if (r.after) r.after();
    return { ok: true };
  },
  stop(w, h, name) {
    const u = h.units[name]; if (!u) return;
    const was = u.active;
    for (const p of h.procs.filter(p => p.unit === name)) Sim.kill(w, h, p.pid);
    if (was !== "inactive") Sim.jlog(w, h, "systemd", `Stopped ${name}.service - ${u.desc || name}.`);
    u.active = "inactive";
    if (was === "active") Sim.onStop && Sim.onStop(w, h, name);
  },
  install(w, h, name, text, o = {}) {
    FS.write(h, `/lib/systemd/system/${name}.service`, text);
    const u = Sim.systemd.unit(h, name); u.loaded = Sim.hash(text); u.loadedText = text;
    if (o.enable !== false) u.enabled = true;
    if (o.start !== false) Sim.systemd.start(w, h, name);
  }
};
Sim.unitAlias = { sshd: "ssh" };
Sim.svc = name => { const n = name.replace(/\.service$/, ""); return Sim.unitAlias[n] || n; };
Object.assign(Sim.cmds, {
  systemctl(x, a) {
    const [f, ops] = flags(a); const [verb, ...names0] = ops; const names = names0.map(Sim.svc); const h = x.h;
    const needRoot = ["start", "stop", "restart", "reload", "enable", "disable", "daemon-reload", "mask", "kill", "reload-or-restart"];
    if (needRoot.includes(verb) && !x.root) Sim.die(1, `Failed to ${verb} ${names[0] || ""}.service: Access denied\nSee system logs and 'systemctl status ${names[0]}.service' for details.`.replace(/ \.service/, "").replace(/: Access denied\nSee.*$/s, verb === "daemon-reload" ? ": Access denied" : ": Interactive authentication required.\nSee system logs and 'systemctl status " + names[0] + ".service' for details."));
    const notFound = n => { x.error(`Failed to ${verb} ${n}.service: Unit ${n}.service not found.`); return 5; };
    const stale = n => { const u = h.units[n], file = Sim.systemd.read(h, n); return u && file && u.loaded != null && u.loaded !== Sim.hash(file.text); };
    const warnStale = n => { if (stale(n)) x.print(C.yellow(`Warning: The unit file, source configuration file or drop-ins of ${n}.service changed on disk. Run 'systemctl daemon-reload' to reload units.`)); };
    switch (verb) {
      case "daemon-reload":
        for (const n of Object.keys(h.units)) { const file = Sim.systemd.read(h, n); if (file) { h.units[n].loaded = Sim.hash(file.text); h.units[n].loadedText = file.text; } }
        for (const p of FS.ls(h, "/etc/systemd/system").filter(n => n.endsWith(".service"))) { const n = p.replace(/\.service$/, ""); const u = Sim.systemd.unit(h, n); const t = FS.read(h, "/etc/systemd/system/" + p); u.loaded = Sim.hash(t); u.loadedText = t; }
        return 0;
      case "start": case "restart": case "reload-or-restart": {
        let code = 0;
        for (const n of names) {
          const file = Sim.systemd.read(h, n); if (!file) { code = notFound(n); continue; }
          const u = Sim.systemd.unit(h, n);
          if (u.loaded === null) { u.loaded = Sim.hash(file.text); u.loadedText = file.text; }
          warnStale(n);
          if (verb !== "start") Sim.systemd.stop(x.w, h, n);
          const r = Sim.systemd.start(x.w, h, n); if (r.err) { x.error(r.err); code = 1; }
          else if (n === "ssh") { const note = Sim.sshd.shadowed(Sim.sshd.load(h).text, h); if (note) x.print(C.cyan(note)); }
        }
        return code;
      }
      case "stop": for (const n of names) { if (!Sim.systemd.read(h, n)) return notFound(n); Sim.systemd.stop(x.w, h, n); } return 0;
      case "reload": {
        for (const n of names) {
          const u = h.units[n]; if (!Sim.systemd.read(h, n)) return notFound(n);
          if (!u || u.active !== "active") { x.error(`${n}.service is not active, cannot reload.`); return 1; }
          const r = Sim.reloaders[n] ? Sim.reloaders[n](x.w, h) : { ok: true };
          if (r && r.err) { Sim.jlog(x.w, h, n, r.err, 3); x.error(`Job for ${n}.service failed because the control process exited with error code.\nSee "systemctl status ${n}.service" and "journalctl -xeu ${n}.service" for details.`); return 1; }
          Sim.jlog(x.w, h, "systemd", `Reloaded ${n}.service - ${u.desc || n}.`);
          if (r && r.note) x.print(C.cyan(r.note));
        }
        return 0;
      }
      case "enable": case "disable": {
        for (const n of names) { const file = Sim.systemd.read(h, n); if (!file) return notFound(n); const u = Sim.systemd.unit(h, n); if (u.loaded === null) { u.loaded = Sim.hash(file.text); u.loadedText = file.text; }
          u.enabled = verb === "enable";
          x.print(verb === "enable" ? `Created symlink /etc/systemd/system/multi-user.target.wants/${n}.service → ${file.p}.` : `Removed "/etc/systemd/system/multi-user.target.wants/${n}.service".`);
          if (f.now) { const r = verb === "enable" ? Sim.systemd.start(x.w, h, n) : Sim.systemd.stop(x.w, h, n); if (r && r.err) { x.error(r.err); return 1; } } }
        return 0;
      }
      case "is-active": { const u = h.units[names[0]]; const s = u ? u.active : "inactive"; if (!f.quiet && !f.q) x.print(s); return s === "active" ? 0 : 3; }
      case "is-enabled": { const u = h.units[names[0]]; const s = u && u.enabled ? "enabled" : Sim.systemd.read(h, names[0]) ? "disabled" : "not-found"; x.print(s); return s === "enabled" ? 0 : 1; }
      case "cat": { const file = Sim.systemd.read(h, names[0]); if (!file) return notFound(names[0]); x.print(C.dim("# " + file.p) + "\n" + file.text.replace(/\n$/, "")); return 0; }
      case "list-units": case undefined: {
        const rows = Object.entries(h.units).filter(([n]) => !names0.length || n.includes(names0[0]?.replace(/\*/g, ""))).filter(([, u]) => f.all || u.active !== "inactive" || f.state).map(([n, u]) => [`${u.active === "failed" ? C.red("●") : " "} ${n}.service`, "loaded", u.active === "activating" ? "activating" : u.active, u.active === "active" ? "running" : u.active === "failed" ? "failed" : "dead", u.desc || n]);
        x.print(Sim.table([["  UNIT", "LOAD", "ACTIVE", "SUB", "DESCRIPTION"], ...rows], 1)); x.print(`\n${rows.length} loaded units listed.`); return 0;
      }
      case "list-unit-files": x.print(Sim.table([["UNIT FILE", "STATE"], ...Object.entries(h.units).map(([n, u]) => [n + ".service", u.enabled ? "enabled" : "disabled"])])); return 0;
      case "status": {
        let code = 0;
        for (const n of names.length ? names : []) {
          const file = Sim.systemd.read(h, n); if (!file) { x.error(`Unit ${n}.service could not be found.`); code = 4; continue; }
          const u = Sim.systemd.unit(h, n), ps = h.procs.filter(p => p.unit === n);
          const dot = u.active === "active" ? C.green("●") : u.active === "failed" ? C.red("×") : "○";
          const st = u.active === "active" ? C.green(C.bold("active (running)")) + ` since ${Sim.fmtDate(SIM_BASE + (u.since || 0) * SIM_TICK_MS)}; ${Sim.ago(x.w, u.since || 0)} ago` : u.active === "failed" ? C.red(C.bold("failed")) + " (Result: exit-code)" : u.active === "activating" ? C.yellow("activating (auto-restart)") : "inactive (dead)";
          x.print(`${dot} ${n}.service - ${u.desc || Parse.unit(file.text).value.unit.Description || n}\n     Loaded: loaded (${file.p}; ${u.enabled ? "enabled" : "disabled"}; preset: enabled)\n     Active: ${st}`);
          if (ps.length) x.print(`   Main PID: ${ps[0].pid} (${ps[0].cmd.split(" ")[0].split("/").pop()})\n      Tasks: ${ps.length + 1}\n     Memory: ${Math.round(ps.reduce((t, p) => t + (p.rss || p.mem * h.mem.total / 100), 0) / MB)}.0M\n     CGroup: /system.slice/${n}.service\n             └─${ps.map(p => `${p.pid} ${p.cmd}`).join("\n             └─")}`);
          const j = h.journal.filter(e => e.unit === n || (e.unit === "systemd" && e.msg.includes(n + ".service"))).slice(-6);
          if (j.length) x.print("\n" + j.map(e => `${Sim.fmtSyslog(SIM_BASE + e.t * SIM_TICK_MS)} ${h.name} ${e.unit === "systemd" ? "systemd[1]" : n + "[" + (ps[0]?.pid || 1234) + "]"}: ${e.prio <= 3 ? C.red(e.msg) : e.msg}`).join("\n"));
          warnStale(n);
          if (u.active !== "active") code = 3;
        }
        return code;
      }
      default: x.error(`Unknown command verb '${verb}'.`); return 1;
    }
  },
  service(x, a) { return Sim.cmds.systemctl(x, [a[1], a[0]]); },
  journalctl(x, a) {
    const [f, ops] = flags(a, "u:n:p:"); const h = x.h;
    if (!x.root && !(h.users[x.user]?.groups || []).some(g => ["adm", "sudo", "systemd-journal"].includes(g))) x.print(C.dim("Hint: You are currently not seeing messages from other users and the system.\n      Users in groups 'adm', 'systemd-journal' can see all messages."));
    const unit = f.u ? Sim.svc(f.u) : null;
    let es = h.journal.filter(e => !unit || e.unit === unit || (e.unit === "systemd" && e.msg.includes(unit + ".service")));
    if (f.p) { const lim = { emerg: 0, alert: 1, crit: 2, err: 3, warning: 4, notice: 5, info: 6 }[f.p] ?? Number(f.p); es = es.filter(e => e.prio <= lim); }
    const n = f.n ? Number(f.n) : f.e || f.f || f.x ? 30 : 200;
    if (f.r) es = es.slice().reverse();
    es = f.r ? es.slice(0, n) : es.slice(-n);
    if (!es.length) { x.print("-- No entries --"); return 0; }
    x.print(es.map(e => `${Sim.fmtSyslog(SIM_BASE + e.t * SIM_TICK_MS)} ${h.name} ${e.unit === "systemd" ? "systemd[1]" : e.unit + "[" + (1000 + Sim.hash(e.unit).charCodeAt(0)) + "]"}: ${e.prio <= 3 ? C.red(C.bold(e.msg)) : e.prio === 4 ? C.yellow(e.msg) : e.msg}`).join("\n"));
    if (f.f) x.print(C.dim("[sim] -f keeps following new lines. Run the command again to see more."));
  }
});
Sim.reloaders = {
  ssh: (w, h) => { const c = Sim.sshd.load(h); if (!c.ok) return { err: c.error }; h.sshdActive = c.value; return { ok: true, note: Sim.sshd.shadowed(c.text, h) }; }
};
Sim.reloaders.sshd = Sim.reloaders.ssh;

/* ---------- apt ---------- */
// Each package can install files and units. Other modules register theirs in Sim.pkgs.
Sim.pkgs = {
  nodejs: { v: "22.11.0-1nodesource1", size: "31.4 MB", install: (w, h) => FS.write(h, "/usr/bin/node", "ELF", { m: 0o755 }) },
  curl: { v: "8.5.0-2ubuntu10.5", size: "227 kB" }, git: { v: "1:2.43.0-1ubuntu7.1", size: "3,679 kB" }, htop: { v: "3.3.0-4build1", size: "171 kB" },
  tree: { v: "2.1.1-2ubuntu3", size: "47.9 kB" }, jq: { v: "1.7.1-3build1", size: "65.7 kB" },
  "postgresql-client": { v: "16+257build1", size: "1,320 kB" },
  "unattended-upgrades": { v: "2.9.1+nmu4ubuntu1", size: "55.6 kB" },
  fail2ban: { v: "1.0.2-3ubuntu0.1", size: "424 kB", install: (w, h) => { FS.write(h, "/etc/fail2ban/jail.local", "[sshd]\nenabled = true\nmaxretry = 5\nbantime = 1h\n"); Sim.systemd.install(w, h, "fail2ban", "[Unit]\nDescription=Fail2Ban Service\n[Service]\nExecStart=/usr/bin/fail2ban-server -xf start\n[Install]\nWantedBy=multi-user.target\n"); } },
  ufw: { v: "0.36.2-6", size: "169 kB" }
};
Sim.pkgAlias = { "docker.io": "docker", "docker-ce": "docker", "docker-compose-plugin": "docker", node: "nodejs", "nginx-full": "nginx", "openssh-server": "openssh-server" };
Object.assign(Sim.cmds, {
  apt(x, a) {
    const [f, ops] = flags(a); const [verb, ...names] = ops; const h = x.h;
    if (["install", "remove", "update", "upgrade", "purge", "autoremove"].includes(verb) && !x.root) Sim.die(100, `E: Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied)\nE: Unable to acquire the dpkg frontend lock (/var/lib/dpkg/lock-frontend), are you root?`);
    x.slow();
    if (verb === "update") { x.print(["Hit:1 http://archive.ubuntu.com/ubuntu noble InRelease", "Get:2 http://archive.ubuntu.com/ubuntu noble-updates InRelease [126 kB]", "Get:3 http://security.ubuntu.com/ubuntu noble-security InRelease [126 kB]", "Fetched 252 kB in 1s (311 kB/s)", "Reading package lists... Done", "Building dependency tree... Done", "Reading state information... Done", `${Sim.int(x.w, 3, 40)} packages can be upgraded. Run 'apt list --upgradable' to see them.`].join("\n")); h.aptUpdated = true; return 0; }
    if (verb === "upgrade") { x.print("Reading package lists... Done\nCalculating upgrade... Done\nThe following packages will be upgraded:\n  libssl3t64 openssl openssh-server openssh-client\n4 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.\nSetting up openssl (3.0.13-0ubuntu3.4) ...\nSetting up openssh-server (1:9.6p1-3ubuntu13.5) ..."); h.upgraded = true; return 0; }
    if (verb === "list") { x.print("Listing... Done\n" + Object.keys(h.pkgs).map(p => `${p}/noble,now ${Sim.pkgs[p]?.v || "1.0"} amd64 [installed]`).join("\n")); return 0; }
    if (verb === "install" || verb === "remove" || verb === "purge") {
      if (!names.length) { x.print("0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded."); return 0; }
      const real = names.map(n => Sim.pkgAlias[n] || n.replace(/=.*$/, ""));
      const unknown = names.filter((n, i) => !Sim.pkgs[real[i]] && !h.pkgs[real[i]]);
      if (unknown.length) { x.print("Reading package lists... Done\nBuilding dependency tree... Done\nReading state information... Done"); x.error(`E: Unable to locate package ${unknown[0]}`); return 100; }
      if (verb !== "install") { for (const p of real) { delete h.pkgs[p]; Sim.pkgs[p]?.remove && Sim.pkgs[p].remove(x.w, h); } x.print(`Removing ${names.join(", ")} ...`); return 0; }
      const todo = real.filter(p => !h.pkgs[p]);
      x.print("Reading package lists... Done\nBuilding dependency tree... Done\nReading state information... Done");
      if (!todo.length) { names.forEach(n => x.print(`${n} is already the newest version (${Sim.pkgs[Sim.pkgAlias[n] || n]?.v || "1.0"}).`)); x.print("0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded."); return 0; }
      x.print(`The following NEW packages will be installed:\n  ${todo.join(" ")}\n0 upgraded, ${todo.length} newly installed, 0 to remove and 0 not upgraded.\nNeed to get ${Sim.pkgs[todo[0]].size} of archives.`);
      if (!f.y && !f.yes) { x.ask("Do you want to continue? [Y/n] ", "aptYes", { todo, cmd: "apt install " + names.join(" ") }); return 0; }
      return Sim.aptDo(x, todo);
    }
    if (verb === "search" || verb === "show") { const n = names[0]; if (Sim.pkgs[n]) x.print(`${n}/noble ${Sim.pkgs[n].v} amd64`); return 0; }
    x.error(`E: Invalid operation ${verb}`); return 100;
  }
});
Sim.cont.aptYes = (x, ans, d) => { if (/^n/i.test(ans)) { x.print("Abort."); return 1; } x.slow(); return Sim.aptDo(x, d.todo); };
Sim.aptDo = (x, todo) => {
  todo.forEach((p, i) => x.print(`Get:${i + 1} http://archive.ubuntu.com/ubuntu noble/main amd64 ${p} amd64 ${Sim.pkgs[p].v} [${Sim.pkgs[p].size}]`));
  todo.forEach(p => x.print(`Selecting previously unselected package ${p}.\nUnpacking ${p} (${Sim.pkgs[p].v}) ...`));
  for (const p of todo) { x.h.pkgs[p] = true; x.print(`Setting up ${p} (${Sim.pkgs[p].v}) ...`); const r = Sim.pkgs[p].install && Sim.pkgs[p].install(x.w, x.h, x); if (r && r.msg) x.print(r.msg); }
  x.print("Processing triggers for man-db (2.12.0-4build2) ...");
  Sim.tick(x.w, 2);
  return 0;
};

/* ---------- ufw ---------- */
Sim.ufwApps = { OpenSSH: ["22"], "Nginx Full": ["80", "443"], "Nginx HTTP": ["80"], "Nginx HTTPS": ["443"], ssh: ["22"], http: ["80"], https: ["443"], WWW: ["80"], "WWW Full": ["80", "443"], Caddy: ["80", "443"] };
Sim.fw = {
  // true if host's firewall lets a TCP connection to port in (from srcIp)
  allows(h, port, srcIp) {
    if (!h.ufw.on) return true;
    const rules = h.ufw.rules.filter(r => r.ports.includes(String(port)) && (r.from === "any" || Sim.net.inCidr(srcIp || "", r.from)));
    if (rules.length) return rules[0].action !== "deny" && rules[0].action !== "reject";
    return h.ufw.in === "allow";
  }
};
Object.assign(Sim.cmds, {
  ufw(x, a) {
    const h = x.h; if (!x.root) Sim.die(1, "ERROR: You need to be root to run this script");
    if (!h.pkgs.ufw && h.kind !== "laptop") h.pkgs.ufw = true;
    const [verb, ...rest] = a;
    const parseRule = (action, r) => {
      let from = "any", spec = r[0];
      if (r[0] === "from") { from = r[1]; const i = r.indexOf("port"); spec = i >= 0 ? r[i + 1] + (r[i + 2] === "proto" ? "/" + r[i + 3] : "") : "any"; }
      if (r[0] === "in" || r[0] === "proto") spec = r[r.length - 1];
      spec = (spec || "").replace(/^['"]|['"]$/g, "");
      const app = Object.keys(Sim.ufwApps).find(k => k.toLowerCase() === spec.toLowerCase());
      if (app) return { action, ports: Sim.ufwApps[app], label: app, from };
      const m = spec.match(/^([\d,:]+)(?:\/(tcp|udp))?$/); if (!m) return null;
      return { action, ports: m[1].split(","), label: spec, from };
    };
    if (verb === "status") {
      if (!h.ufw.on) { x.print("Status: inactive"); return 0; }
      x.print("Status: active" + (rest[0] === "verbose" ? `\nLogging: on (low)\nDefault: ${h.ufw.in} (incoming), allow (outgoing), disabled (routed)\nNew profiles: skip` : ""));
      if (h.ufw.rules.length) x.print("\n" + Sim.table([["To", "Action", "From"], ["--", "------", "----"], ...h.ufw.rules.map(r => [r.label, r.action.toUpperCase() + (rest[0] === "verbose" ? " IN" : ""), r.from === "any" ? "Anywhere" : r.from]), ...h.ufw.rules.filter(r => r.from === "any").map(r => [r.label + " (v6)", r.action.toUpperCase() + (rest[0] === "verbose" ? " IN" : ""), "Anywhere (v6)"])], 1).replace(/^(To\s+)/, "$1"));
      return 0;
    }
    if (verb === "enable") {
      if (h.ufw.on) { x.print("Firewall is active and enabled on system startup"); return 0; }
      x.ask("Command may disrupt existing ssh connections. Proceed with operation (y|n)? ", "ufwEnable", { cmd: "ufw enable" }); return 0;
    }
    if (verb === "disable") { h.ufw.on = false; x.print("Firewall stopped and disabled on system startup"); return 0; }
    if (verb === "reload") { x.print(h.ufw.on ? "Firewall reloaded" : "Firewall not enabled (skipping reload)"); return 0; }
    if (verb === "default") { const pol = rest[0], dir = rest[1] || "incoming"; if (dir === "incoming") h.ufw.in = pol; x.print(`Default ${dir} policy changed to '${pol}'\n(be sure to update your rules accordingly)`); return 0; }
    if (verb === "app" && rest[0] === "list") { x.print("Available applications:\n" + Object.keys(Sim.ufwApps).filter(k => k[0] === k[0].toUpperCase()).map(k => "  " + k).join("\n")); return 0; }
    if (["allow", "deny", "limit", "reject"].includes(verb)) {
      const r = parseRule(verb, rest); if (!r) { x.error("ERROR: Bad port"); return 1; }
      if (h.ufw.rules.some(q => q.label === r.label && q.from === r.from && q.action === r.action)) { x.print("Skipping adding existing rule\nSkipping adding existing rule (v6)"); return 0; }
      h.ufw.rules.push(r); x.print(h.ufw.on ? "Rule added\nRule added (v6)" : "Rules updated\nRules updated (v6)"); return 0;
    }
    if (verb === "delete") {
      const n = Number(rest[0]); if (n) { h.ufw.rules.splice(n - 1, 1); x.print("Rule deleted"); return 0; }
      const r = parseRule(rest[0], rest.slice(1)); const i = r ? h.ufw.rules.findIndex(q => q.label === r.label && q.action === r.action && q.from === r.from) : -1;
      if (i < 0) { x.print("Could not delete non-existent rule"); return 1; }
      h.ufw.rules.splice(i, 1); x.print("Rule deleted\nRule deleted (v6)"); return 0;
    }
    x.error(`ERROR: Invalid syntax\n\nUsage: ufw COMMAND\n  enable | disable | status | allow ARGS | deny ARGS | delete RULE | default ARG`); return 1;
  }
});
Sim.cont.ufwEnable = (x, ans) => { if (!/^y/i.test(ans)) { x.print("Aborted"); return 1; } x.h.ufw.on = true; x.print("Firewall is active and enabled on system startup"); return 0; };

/* ---------- SSH ---------- */
Sim.sshd = {
  // sshd reads sshd_config, inlining "Include" files; the first value for a keyword wins
  load(h) {
    const main = FS.read(h, "/etc/ssh/sshd_config"); if (main == null) return { ok: true, value: { port: "22" } };
    const text = main.split("\n").map(l => { const m = l.match(/^\s*Include\s+(\S+)/i); if (!m) return l; const dir = Sim.dirname(m[1]), re = new RegExp("^" + Sim.basename(m[1]).replace(/\./g, "\\.").replace(/\*/g, ".*") + "$"); return FS.ls(h, dir).filter(n => re.test(n)).map(n => FS.read(h, dir + "/" + n) || "").join("\n"); }).join("\n");
    const r = Parse.sshd(text); r.text = text; return r;
  },
  // settings that appear more than once: sshd keeps the FIRST one, which surprises people who append to the file
  // which file (and line) holds the first value sshd reads for a setting
  where(h, key, value) {
    if (!h) return null; const re = new RegExp(`^\\s*${key}\\s+${value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "im");
    const files = [...FS.ls(h, "/etc/ssh/sshd_config.d").filter(n => n.endsWith(".conf")).sort().map(n => "/etc/ssh/sshd_config.d/" + n), "/etc/ssh/sshd_config"];
    for (const f of files) { const t = FS.read(h, f); if (t && re.test(t)) { const line = t.split("\n").findIndex(l => re.test(l)) + 1; return `${f}${line ? " line " + line : ""}`; } }
    return null;
  },
  shadowed(text, h) {
    const seen = {}, out = [];
    for (const l of String(text || "").split("\n")) { const m = l.replace(/#.*$/, "").trim().match(/^(\S+)\s+(.*)$/); if (!m) continue; const k = m[1].toLowerCase(); if (!/^(permitrootlogin|passwordauthentication|pubkeyauthentication|port)$/.test(k)) continue; if (!(k in seen)) seen[k] = { first: m[2], name: m[1] }; else if (m[2].toLowerCase() !== seen[k].first.toLowerCase()) out.push(`${seen[k].name} ${m[2]} is ignored: sshd already read "${seen[k].name} ${seen[k].first}" earlier${(w0 => w0 ? ` in ${w0}. Change it there (or delete that line)` : "")(Sim.sshd.where(h, seen[k].name, seen[k].first))}`); }
    return out.length ? `[academy] Heads-up: sshd uses the FIRST value it finds for each setting (including files in /etc/ssh/sshd_config.d/, which are read where the Include line is).\n  - ${[...new Set(out)].join("\n  - ")}\n  Check what sshd is really using: sshd -T | grep -i -E 'permitrootlogin|passwordauthentication'` : null;
  },
  defaults: { port: "22", permitrootlogin: "prohibit-password", passwordauthentication: "yes", pubkeyauthentication: "yes" },
  eff(h) { return { ...Sim.sshd.defaults, ...(h.sshdActive || {}) }; },
  install(w, h) {
    FS.write(h, "/etc/ssh/sshd_config", `# This is the sshd server system-wide configuration file.  See\n# sshd_config(5) for more information.\n\nInclude /etc/ssh/sshd_config.d/*.conf\n\n#Port 22\n#ListenAddress 0.0.0.0\n\n# Authentication:\n#LoginGraceTime 2m\nPermitRootLogin yes\n#MaxAuthTries 6\n\n#PubkeyAuthentication yes\n\n# To disable tunneled clear text passwords, change to no here!\n#PasswordAuthentication yes\n#PermitEmptyPasswords no\n\nKbdInteractiveAuthentication no\nUsePAM yes\nX11Forwarding yes\nPrintMotd no\nAcceptEnv LANG LC_*\nSubsystem sftp /usr/lib/openssh/sftp-server\n`);
    FS.write(h, "/etc/ssh/sshd_config.d/50-cloud-init.conf", "PasswordAuthentication yes\n");
    h.pkgs["openssh-server"] = true;
    Sim.systemd.install(w, h, "ssh", "[Unit]\nDescription=OpenBSD Secure Shell server\nAfter=network.target\n\n[Service]\nExecStartPre=/usr/sbin/sshd -t\nExecStart=/usr/sbin/sshd -D\nExecReload=/bin/kill -HUP $MAINPID\nRestart=on-failure\n\n[Install]\nWantedBy=multi-user.target\n");
  }
};
const sshKeyFiles = ["id_ed25519", "id_ecdsa", "id_rsa"];
Sim.knownHosts = (x) => (x.h.users[x.user]?.home || "/root") + "/.ssh/known_hosts";
Object.assign(Sim.cmds, {
  "ssh-keygen"(x, a) {
    const [f] = flags(a, "t:C:f:N:b:R:l"); const home = x.h.users[x.user]?.home || "/root";
    if (f.R) { const p = Sim.knownHosts(x), c = FS.read(x.h, p) || ""; const keep = lines(c).filter(l => !l.split(" ")[0].split(",").includes(f.R)); FS.write(x.h, p, keep.join("\n") + (keep.length ? "\n" : ""), { o: x.user }); x.print(`# Host ${f.R} found: line 1\n${p} updated.\nOriginal contents retained as ${p}.old`); return 0; }
    if (f.l) { const p = Sim.resolvePath(x.f, f.f || home + "/.ssh/id_ed25519.pub"); const c = FS.read(x.h, p.endsWith(".pub") ? p : p + ".pub"); if (!c) { x.error(`${f.f}: No such file or directory`); return 1; } x.print(`256 SHA256:${Sim.hash(c)}${Sim.hash(c + "x")}${Sim.hash(c + "y")} ${c.trim().split(" ")[2] || ""} (ED25519)`); return 0; }
    const type = f.t || "rsa";
    if (!["ed25519", "rsa", "ecdsa"].includes(type)) { x.error(`unknown key type ${type}`); return 1; }
    x.print(`Generating public/private ${type} key pair.`);
    const d = { type, comment: f.C || `${x.user}@${x.h.name}`, home, cmd: "ssh-keygen" };
    if (f.f) { d.path = Sim.resolvePath(x.f, f.f); if (f.N !== undefined) return Sim.sshKeyWrite(x, d, f.N); x.ask("Enter passphrase (empty for no passphrase): ", "keygenPass1", d, { secret: true }); return 0; }
    d.N = f.N; x.ask(`Enter file in which to save the key (${home}/.ssh/id_${type}): `, "keygenFile", d);
  },
  "ssh-copy-id"(x, a) {
    const [f, ops] = flags(a, "i:p:"); const tgt = ops[0];
    if (!tgt) { x.error("Usage: /usr/bin/ssh-copy-id [-i [identity_file]] [-p port] [user@]hostname"); return 1; }
    const home = x.h.users[x.user]?.home || "/root";
    const pubPath = f.i ? Sim.resolvePath(x.f, f.i.endsWith(".pub") ? f.i : f.i + ".pub") : sshKeyFiles.map(k => `${home}/.ssh/${k}.pub`).find(p => FS.get(x.h, p));
    if (!pubPath || !FS.read(x.h, pubPath)) { x.error(`/usr/bin/ssh-copy-id: ERROR: No identities found${f.i ? " in " + f.i : ""}. Make a key first: ssh-keygen -t ed25519`); return 1; }
    x.print(`/usr/bin/ssh-copy-id: INFO: Source of key(s) to be installed: "${pubPath}"\n/usr/bin/ssh-copy-id: INFO: attempting to log in with the new key(s), to filter out any that are already installed`);
    return Sim.ssh.connect(x, tgt, { port: f.p, copyKey: FS.read(x.h, pubPath).trim(), cmd: null });
  },
  ssh(x, a) {
    const [f, ops] = flags(a, "i:p:o:l:J:");
    const tgt = ops[0]; if (!tgt) { x.error("usage: ssh [-i identity_file] [-p port] [user@]hostname [command]"); return 255; }
    const cmd = ops.slice(1).join(" ") || null;
    return Sim.ssh.connect(x, f.l ? `${f.l}@${tgt}` : tgt, { port: f.p, key: f.i, opt: f.o, cmd });
  },
  scp(x, a) {
    const [f, ops] = flags(a, "i:P:"); const [src, dst] = ops; if (!dst) { x.error("usage: scp [-i identity_file] source ... target"); return 1; }
    const remote = s => s.match(/^(?:([\w.-]+)@)?([\w.-]+):(.*)$/);
    const r = remote(dst), l = remote(src);
    if (!r && !l) return Sim.cmds.cp(x, [src, dst]);
    const spec = r || l, user = spec[1] || x.user;
    const auth = Sim.ssh.authCheck(x, spec[2], user, { key: f.i, port: f.P });
    if (auth.err) { x.error(auth.err); return 1; }
    const dh = auth.host;
    if (r) { const c = FS.read(x.h, Sim.resolvePath(x.f, src)); if (c == null) { x.error(`scp: ${src}: No such file or directory`); return 1; } const hp = Sim.resolvePath({ cwd: dh.users[user].home, env: { HOME: dh.users[user].home } }, r[3] || "."); const to = FS.isDir(dh, hp) ? Sim.norm(hp + "/" + Sim.basename(src)) : hp; FS.write(dh, to, c, { o: user }); x.print(`${Sim.basename(src)}                                  100%  ${c.length}     1.2MB/s   00:00`); Sim.onWrite && Sim.onWrite(x.w, dh, to); }
    else { const hp = Sim.resolvePath({ cwd: dh.users[user].home, env: { HOME: dh.users[user].home } }, l[3]); const c = FS.read(dh, hp); if (c == null) { x.error(`scp: ${l[3]}: No such file or directory`); return 1; } const lp = Sim.resolvePath(x.f, dst); FS.write(x.h, FS.isDir(x.h, lp) ? Sim.norm(lp + "/" + Sim.basename(hp)) : lp, c, { o: x.user }); x.print(`${Sim.basename(hp)}                                  100%  ${c.length}     1.2MB/s   00:00`); }
  },
  "ssh-keyscan"(x, a) {
    const [f, ops] = flags(a, "p: t: T:"); let code = 0;
    for (const name of ops) { const r = Sim.net.resolve(x.w, x.h, name); if (r.err) { x.error(`getaddrinfo ${name}: Name or service not known`); code = 1; continue; } const c = Sim.net.connect(x.w, x.h, r.ip, Number(f.p || 22)); if (c.err || !c.listener || c.listener.kind !== "sshd") { code = 1; continue; } x.error(`# ${name}:${f.p || 22} SSH-2.0-OpenSSH_9.6p1 Ubuntu-3ubuntu13.5`); x.print(`${name}${name !== r.ip ? "," + r.ip : ""} ssh-ed25519 ${c.host.hostKey}`); }
    return code;
  },
  sshd(x, a) {
    if (!x.root) Sim.die(1, "sshd: must be run as root (try: sudo sshd -t)");
    const c = Sim.sshd.load(x.h);
    if (a.includes("-t")) { if (!c.ok) { x.error(c.error); return 255; } return 0; }
    if (a.includes("-T")) { if (!c.ok) { x.error(c.error); return 255; } const e = { ...Sim.sshd.defaults, ...c.value }; x.print(Object.entries(e).map(([k, v]) => `${k} ${v}`).join("\n")); return 0; }
    x.error("sshd: [sim] use systemctl to run sshd; sshd -t tests the config, sshd -T prints the effective config"); return 1;
  }
});
Sim.cont.keygenFile = (x, ans, d) => { d.path = Sim.resolvePath(x.f, ans || `${d.home}/.ssh/id_${d.type}`); if (FS.get(x.h, d.path)) { x.ask(`${d.path} already exists.\nOverwrite (y/n)? `, "keygenOverwrite", d); return 0; } if (d.N !== undefined) return Sim.sshKeyWrite(x, d, d.N); x.ask("Enter passphrase (empty for no passphrase): ", "keygenPass1", d, { secret: true }); };
Sim.cont.keygenOverwrite = (x, ans, d) => { if (!/^y/i.test(ans)) return 1; if (d.N !== undefined) return Sim.sshKeyWrite(x, d, d.N); x.ask("Enter passphrase (empty for no passphrase): ", "keygenPass1", d, { secret: true }); };
Sim.cont.keygenPass1 = (x, ans, d) => { x.ask("Enter same passphrase again: ", "keygenPass2", { ...d, p1: ans }, { secret: true }); };
Sim.cont.keygenPass2 = (x, ans, d) => { if (ans !== d.p1) { x.print("Passphrases do not match.  Try again."); x.ask("Enter passphrase (empty for no passphrase): ", "keygenPass1", d, { secret: true }); return 0; } return Sim.sshKeyWrite(x, d, ans); };
Sim.sshKeyWrite = (x, d, pass) => {
  FS.mkdir(x.h, Sim.dirname(d.path), { o: x.user, m: 0o700 });
  const body = Sim.b64(x.w, 68);
  const pub = `ssh-${d.type === "rsa" ? "rsa" : d.type === "ecdsa" ? "ecdsa-sha2-nistp256" : "ed25519"} AAAAC3NzaC1lZDI1NTE5AAAAI${body} ${d.comment}`;
  FS.write(x.h, d.path, `-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA${Sim.b64(x.w, 46)}\n${Sim.b64(x.w, 70)}\n${pass ? "(encrypted with your passphrase)\n" : ""}-----END OPENSSH PRIVATE KEY-----\n`, { o: x.user, g: x.user, m: 0o600 });
  FS.write(x.h, d.path + ".pub", pub + "\n", { o: x.user, g: x.user, m: 0o644 });
  const fp = `SHA256:${Sim.b64(x.w, 43)}`;
  x.print(`Your identification has been saved in ${d.path}\nYour public key has been saved in ${d.path}.pub\nThe key fingerprint is:\n${fp} ${d.comment}\nThe key's randomart image is:\n+--[${d.type.toUpperCase()} 256]--+\n|      .o+*=o.    |\n|     . .+=*o .   |\n|      o.o*+ o    |\n|       ..oo+ .   |\n|        S.o.o    |\n|       . . +     |\n+----[SHA256]-----+`);
  return 0;
};
Sim.ssh = {
  parse(x, tgt) { const m = tgt.match(/^(?:([\w.-]+)@)?(.+)$/); return { user: m[1] || x.user, hostName: m[2] }; },
  // find the destination and check network reachability; returns { host } or { err }
  reach(x, hostName, port) {
    const r = Sim.net.resolve(x.w, x.h, hostName);
    if (r.err) return { err: `ssh: Could not resolve hostname ${hostName}: Name or service not known`, code: 255 };
    const c = Sim.net.connect(x.w, x.h, r.ip, Number(port || 22));
    if (c.err === "refused") return { err: `ssh: connect to host ${hostName} port ${port || 22}: Connection refused`, code: 255 };
    if (c.err) return { err: `ssh: connect to host ${hostName} port ${port || 22}: Connection timed out`, code: 255 };
    if (!c.host || !c.listener || c.listener.kind !== "sshd") return { err: `kex_exchange_identification: Connection closed by remote host\nConnection closed by ${r.ip} port ${port || 22}`, code: 255 };
    return { host: c.host, ip: r.ip };
  },
  localKeys(x, keyOpt) {
    const home = x.h.users[x.user]?.home || "/root";
    const paths = keyOpt ? [Sim.resolvePath(x.f, keyOpt)] : sshKeyFiles.map(k => `${home}/.ssh/${k}`);
    // real ssh only needs the private key; the sim finds its public half (it may come from a pasted CI secret)
    return paths.filter(p => FS.read(x.h, p)).map(p => ({ path: p, pub: (FS.read(x.h, p + ".pub") || Sim.keyPubFromPriv(x.w, FS.read(x.h, p)) || "").trim(), mode: FS.get(x.h, p).m })).filter(k => k.pub);
  },
  keyAccepted(dh, user, keys) {
    const u = dh.users[user]; if (!u) return false;
    const ak = FS.read(dh, u.home + "/.ssh/authorized_keys") || "";
    const body = k => k.split(/\s+/).slice(0, 2).join(" ");
    return keys.some(k => ak.split("\n").some(l => l.trim() && body(l) === body(k.pub)));
  },
  connect(x, tgt, o) {
    const { user, hostName } = Sim.ssh.parse(x, tgt);
    const r = Sim.ssh.reach(x, hostName, o.port); if (r.err) { x.error(r.err); return r.code; }
    const kh = Sim.knownHosts(x), khText = FS.read(x.h, kh) || "";
    const entry = lines(khText).find(l => l.split(" ")[0].split(",").some(n => n === hostName || n === r.ip));
    const d = { user, hostName, dest: r.host.name, ip: r.ip, o, cmd: "ssh " + tgt };
    if (entry && entry.split(" ")[2] !== r.host.hostKey) {
      x.error(`@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\n@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @\n@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\nIT IS POSSIBLE THAT SOMEONE IS DOING SOMETHING NASTY!\nSomeone could be eavesdropping on you right now (man-in-the-middle attack)!\nIt is also possible that a host key has just been changed.\nThe fingerprint for the ED25519 key sent by the remote host is\nSHA256:${r.host.hostKey.slice(0, 43)}.\nPlease contact your system administrator.\nAdd correct host key in ${kh} to get rid of this message.\nOffending ED25519 key in ${kh}:1\n  remove with:\n  ssh-keygen -f '${kh}' -R '${hostName}'\nHost key for ${hostName} has changed and you have requested strict checking.\nHost key verification failed.`);
      return 255;
    }
    if (!entry) {
      if (o.opt && /StrictHostKeyChecking=(no|accept-new)/i.test(o.opt)) { Sim.ssh.trust(x, d); x.print(`Warning: Permanently added '${hostName}' (ED25519) to the list of known hosts.`); return Sim.ssh.auth(x, d); }
      if (o.opt && /BatchMode=yes/i.test(o.opt)) { x.error("Host key verification failed."); return 255; }
      x.ask(`The authenticity of host '${hostName} (${r.ip})' can't be established.\nED25519 key fingerprint is SHA256:${r.host.hostKey.slice(0, 43)}.\nThis key is not known by any other names.\nAre you sure you want to continue connecting (yes/no/[fingerprint])? `, "sshHostKey", d);
      return 0;
    }
    return Sim.ssh.auth(x, d);
  },
  trust(x, d) { const kh = Sim.knownHosts(x); FS.mkdir(x.h, Sim.dirname(kh), { o: x.user, m: 0o700 }); FS.append(x.h, kh, `${d.hostName}${d.hostName !== d.ip ? "," + d.ip : ""} ssh-ed25519 ${x.w.hosts[d.dest].hostKey}\n`, { o: x.user, g: x.user }); },
  authCheck(x, hostName, user, o = {}) {
    const r = Sim.ssh.reach(x, hostName, o.port); if (r.err) return { err: r.err };
    const dh = r.host, keys = Sim.ssh.localKeys(x, o.key), cfg = Sim.sshd.eff(dh);
    if (Sim.ssh.allowed(dh, user, cfg) && Sim.ssh.keyAccepted(dh, user, keys)) return { host: dh };
    return { err: `${user}@${hostName}: Permission denied (publickey).` };
  },
  allowed(dh, user, cfg) {
    if (!dh.users[user]) return false;
    if (user === "root" && /^no$/i.test(cfg.permitrootlogin)) return false;
    if (cfg.allowusers && !cfg.allowusers.split(/\s+/).includes(user)) return false;
    return true;
  },
  auth(x, d) {
    const dh = x.w.hosts[d.dest], cfg = Sim.sshd.eff(dh), keys = Sim.ssh.localKeys(x, d.o.key);
    const tooOpen = keys.find(k => (k.mode & 0o077));
    if (tooOpen) { x.error(`@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\n@         WARNING: UNPROTECTED PRIVATE KEY FILE!          @\n@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@@\nPermissions 0${(tooOpen.mode & 0o777).toString(8)} for '${tooOpen.path}' are too open.\nIt is required that your private key files are NOT accessible by others.\nThis private key will be ignored.\nLoad key "${tooOpen.path}": bad permissions`); }
    const okKeys = keys.filter(k => !(k.mode & 0o077));
    const allowed = Sim.ssh.allowed(dh, d.user, cfg);
    if (d.o.copyKey && allowed && Sim.ssh.keyAccepted(dh, d.user, [{ pub: d.o.copyKey }])) { x.print(`\n/usr/bin/ssh-copy-id: WARNING: All keys were skipped because they already exist on the remote system.\n\t\t(if you think this is a mistake, you may want to use -f option)`); return 0; }
    if (allowed && /yes/i.test(cfg.pubkeyauthentication) && Sim.ssh.keyAccepted(dh, d.user, okKeys)) return Sim.ssh.login(x, d);
    const pwOk = /^yes$/i.test(cfg.passwordauthentication) && !(d.user === "root" && /prohibit-password|without-password/i.test(cfg.permitrootlogin));
    if (pwOk) { x.ask(`${d.user}@${d.hostName}'s password: `, "sshPassword", { ...d, tries: (d.tries || 0) }, { secret: true }); return 0; }
    x.error(`${d.user}@${d.hostName}: Permission denied (publickey).`);
    Sim.jlog(x.w, dh, "ssh", `Connection closed by authenticating user ${d.user} ${x.h.ip || x.h.priv} port ${Sim.int(x.w, 40000, 60000)} [preauth]`);
    return 255;
  },
  login(x, d) {
    const dh = x.w.hosts[d.dest], u = dh.users[d.user];
    Sim.jlog(x.w, dh, "ssh", `Accepted ${d.viaPw ? "password" : "publickey"} for ${d.user} from ${x.h.ip || x.h.priv} port ${Sim.int(x.w, 40000, 60000)} ssh2`);
    if (d.o.copyKey) {
      FS.mkdir(dh, u.home + "/.ssh", { o: d.user, g: d.user, m: 0o700 }); dh.fs[u.home + "/.ssh"].o = d.user;
      FS.append(dh, u.home + "/.ssh/authorized_keys", d.o.copyKey + "\n", { o: d.user, g: d.user, m: 0o600 });
      x.print(`/usr/bin/ssh-copy-id: INFO: 1 key(s) remain to be installed -- if you are prompted now it is to install the new keys\n\nNumber of key(s) added: 1\n\nNow try logging into the machine, with:   "ssh '${d.user}@${d.hostName}'"\nand check to make sure that only the key(s) you wanted were added.`);
      return 0;
    }
    const f = { host: dh.name, user: d.user, cwd: u.home, env: { HOME: u.home, USER: d.user, PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", SHELL: "/bin/bash" }, ssh: true, sshName: d.hostName };
    if (d.o.cmd) { const sub = Sim.ctx(x.w, f); try { Sim.runList(sub, Sim.parseLine(d.o.cmd)); } catch (e) { sub.error(e.message); } x.outBuf.push(...sub.outBuf); x.errBuf.push(...sub.errBuf); if (sub.slowLines) x.slowLines = true; return f.last ?? 0; }
    x.w.sess.stack.push(f);
    Sim.fx(x.w, { type: "packet", path: [Sim.mapId(x.w, x.h), Sim.mapId(x.w, dh)], ok: true, label: "ssh" });
    x.print(`Welcome to ${dh.os} (GNU/Linux 6.8.0-49-generic x86_64)\n\n * Documentation:  https://help.ubuntu.com\n\n  System information as of ${Sim.fmtDate(Sim.now(x.w))}\n\n  System load:  ${(dh.procs.reduce((t, p) => t + p.cpu, 0) / 100).toFixed(2)}     Processes: ${dh.procs.length + 90}\n  Usage of /:   ${Math.round(Sim.diskUsed(dh) / dh.disk.total * 100)}% of ${Sim.human(dh.disk.total)}   Users logged in: 0\n  IPv4 address: ${dh.priv || dh.ip}\n\nLast login: ${Sim.fmtDate(Sim.now(x.w) - 86400000).replace(" UTC", "")} from 198.51.100.7`);
    return 0;
  }
};
Sim.mapId = (w, h) => h ? h.name : "?";
Sim.cont.sshHostKey = (x, ans, d) => {
  if (/^no$/i.test(ans)) { x.print("Host key verification failed."); return 255; }
  if (!/^yes$/i.test(ans) && ans !== `SHA256:${x.w.hosts[d.dest].hostKey.slice(0, 43)}`) { x.ask("Please type 'yes', 'no' or the fingerprint: ", "sshHostKey", d); return 0; }
  Sim.ssh.trust(x, d); x.print(`Warning: Permanently added '${d.hostName}' (ED25519) to the list of known hosts.`);
  return Sim.ssh.auth(x, d);
};
Sim.cont.sshPassword = (x, ans, d) => {
  const dh = x.w.hosts[d.dest], u = dh.users[d.user], cfg = Sim.sshd.eff(dh);
  const ok = u && u.pw && ans === u.pw && Sim.ssh.allowed(dh, d.user, cfg);
  if (ok) return Sim.ssh.login(x, { ...d, viaPw: true });
  Sim.jlog(x.w, dh, "ssh", `Failed password for ${u ? "" : "invalid user "}${d.user} from ${x.h.ip || x.h.priv} port ${Sim.int(x.w, 40000, 60000)} ssh2`, 4);
  if (d.tries >= 2) { x.print(`${d.user}@${d.hostName}: Permission denied (publickey,password).`); return 255; }
  x.print("Permission denied, please try again.");
  x.ask(`${d.user}@${d.hostName}'s password: `, "sshPassword", { ...d, tries: d.tries + 1 }, { secret: true });
};

/* ---------- man pages (short, plain English) ---------- */
Object.assign(Sim.man, {
  ls: "ls [-la] [dir]   list files. -l long format (permissions, owner, size), -a include hidden .files, -h human sizes",
  cd: "cd [dir]   change directory. cd .. goes up, cd ~ goes home, cd - goes back",
  grep: "grep [-i -v -c -n -r] PATTERN [FILE]   print lines matching PATTERN. -c count, -v invert, -i ignore case",
  chmod: "chmod MODE FILE   change permissions. chmod +x run.sh makes it executable; chmod 600 key makes it owner-only",
  chown: "chown USER[:GROUP] FILE   change owner (needs root). -R for a whole folder",
  ps: "ps aux   list every process with its user, PID, %CPU and %MEM",
  kill: "kill [-9] PID   ask a process to stop (SIGTERM). -9 forces it (SIGKILL)",
  ssh: "ssh [-i key] user@host [command]   log in to another machine securely",
  "ssh-keygen": "ssh-keygen -t ed25519 -C comment   make a key pair: a private key (keep secret) and a .pub key (share it)",
  "ssh-copy-id": "ssh-copy-id user@host   append your public key to the server's ~/.ssh/authorized_keys",
  systemctl: "systemctl start|stop|restart|reload|enable|status NAME   control systemd services. daemon-reload after editing unit files",
  journalctl: "journalctl -u NAME [-n 50] [-f]   read a service's logs",
  ufw: "ufw allow OpenSSH | ufw allow 80,443/tcp | ufw enable | ufw status   the simple firewall",
  df: "df -h   free disk space per filesystem", free: "free -h   memory in use", du: "du -sh DIR   how big a folder is. du -h --max-depth=1 /var to find big folders",
  curl: "curl [-v -I -s -k] URL   make an HTTP request. -v shows DNS, TCP, TLS and headers",
  dig: "dig [+short] NAME [A|CNAME|MX|TXT] [@server]   ask DNS for records",
  docker: "docker build|run|ps|logs|exec|stop|rm|images|compose ...   build and run containers",
  kubectl: "kubectl get|describe|apply|logs|rollout|scale ...   talk to a Kubernetes cluster",
  terraform: "terraform init|fmt|validate|plan|apply|destroy   build infrastructure from .tf files",
  git: "git add|commit|push|switch|revert ...   version control"
});
