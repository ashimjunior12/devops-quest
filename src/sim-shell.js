/* ===================== Academy simulator: the shell =====================
   A small bash: quotes, $VAR / ${VAR} / $? / $(cmd), globs, pipes, && || ;, > >> < 2> 2>&1, VAR=x cmd,
   for-loops, sudo, y/n and password prompts (w.pending), and tab completion. */

/* ---------- tokenizer: finds word boundaries; quotes stay in the raw word and are removed on expansion ---------- */
Sim.tokenize = line => {
  const toks = []; let i = 0, cur = null;
  const push = () => { if (cur !== null) { toks.push({ w: cur }); cur = null; } };
  while (i < line.length) {
    const c = line[i];
    if (c === "'" || c === '"') { const j = Sim.closeQuote(line, i); cur = (cur || "") + line.slice(i, j + 1); i = j + 1; continue; }
    if (c === "\\" && i + 1 < line.length) { cur = (cur || "") + line.slice(i, i + 2); i += 2; continue; }
    if (c === "$" && line[i + 1] === "(") { let d = 0, j = i + 1; for (; j < line.length; j++) { if (line[j] === "(") d++; else if (line[j] === ")" && --d === 0) break; else if (line[j] === "'" || line[j] === '"') j = Sim.closeQuote(line, j); } cur = (cur || "") + line.slice(i, j + 1); i = j + 1; continue; }
    if (c === "#" && cur === null) { while (i < line.length && line[i] !== "\n") i++; continue; }
    if (c === "\n") { push(); toks.push({ op: ";", nl: true }); i++; continue; }
    if (/\s/.test(c)) { push(); i++; continue; }
    const two = line.slice(i, i + 2), four = line.slice(i, i + 4);
    if (four === "2>&1") { push(); toks.push({ op: "2>&1" }); i += 4; continue; }
    if (four === "1>&2" || line.slice(i, i + 3) === ">&2") { push(); toks.push({ op: ">&2" }); i += four === "1>&2" ? 4 : 3; continue; }
    if (two === "&&" || two === "||" || two === ">>" || two === "&>" || (two === "2>" && cur === null)) {
      push(); if (two === "2>" && line[i + 2] === ">") { toks.push({ op: "2>>" }); i += 3; } else { toks.push({ op: two }); i += 2; } continue;
    }
    if (c === "|" || c === ";" || c === ">" || c === "<" || c === "&") { push(); toks.push({ op: c }); i++; continue; }
    cur = (cur || "") + c; i++;
  }
  push();
  return toks;
};
// "\u0001" at the end of a printed chunk means "no newline after this" (echo -n, printf)
Sim.NONL = "\u0001";
Sim.joinOut = buf => buf.join("\n").replace(/\u0001\n/g, "").replace(/\u0001/g, "");
Sim.closeQuote = (s, i) => { const q = s[i]; let j = i + 1; while (j < s.length && s[j] !== q) { if (q === '"' && s[j] === "\\") j++; j++; } return Math.min(j, s.length - 1); };

/* ---------- parser: list of { op, pipeline:[{ words, redirs }] } and for-loops ---------- */
Sim.parseLine = line => {
  const toks = Sim.tokenize(line); let p = 0;
  const err = m => { throw new Error(m); };
  const isW = (t, v) => t && t.w === v;
  const list = (stops = []) => {
    const items = []; let op = null;
    while (p < toks.length) {
      const t = toks[p];
      if (t.w && stops.includes(t.w)) break;
      if (t.op === ";" || t.op === "&") { p++; op = ";"; continue; }
      if (t.op === "&&" || t.op === "||") { if (!items.length) err(`bash: syntax error near unexpected token \`${t.op}'`); p++; op = t.op; continue; }
      if (isW(t, "for")) { items.push({ op: op || ";", loop: forLoop() }); op = null; continue; }
      if (isW(t, "while") || isW(t, "until")) { items.push({ op: op || ";", wloop: whileLoop() }); op = null; continue; }
      if (isW(t, "if")) { items.push({ op: op || ";", cond: ifStmt() }); op = null; continue; }
      if (t.w && /^[A-Za-z_][\w-]*\(\)$/.test(t.w) || isW(t, "function")) { items.push({ op: op || ";", fn: funcDef() }); op = null; continue; }
      let neg = false; if (isW(t, "!")) { neg = true; p++; }
      items.push({ op: op || ";", pipeline: pipeline(stops), neg }); op = null;
    }
    return items;
  };
  const skipSemis = () => { while (toks[p] && toks[p].op === ";") p++; };
  const expect = (word, msg) => { skipSemis(); if (!isW(toks[p], word)) err(msg || `bash: syntax error: expected \`${word}'`); p++; };
  const ifStmt = () => {
    p++; const clauses = []; let otherwise = null;
    for (;;) {
      const cond = list(["then"]); expect("then", "bash: syntax error: expected `then'");
      const body = list(["elif", "else", "fi"]); clauses.push({ cond, body });
      if (isW(toks[p], "elif")) { p++; continue; }
      if (isW(toks[p], "else")) { p++; otherwise = list(["fi"]); }
      expect("fi", "bash: syntax error: unexpected end of file (missing `fi')"); break;
    }
    return { clauses, otherwise };
  };
  const whileLoop = () => {
    const until = toks[p].w === "until"; p++;
    const cond = list(["do"]); expect("do", "bash: syntax error: expected `do'");
    const body = list(["done"]); expect("done", "bash: syntax error: unexpected end of file (missing `done')");
    let from = null; if (toks[p] && toks[p].op === "<" && toks[p + 1] && toks[p + 1].w !== undefined) { from = toks[p + 1].w; p += 2; }
    return { cond, body, until, from };
  };
  const funcDef = () => {
    let name; if (isW(toks[p], "function")) { p++; name = toks[p++].w.replace(/\(\)$/, ""); if (isW(toks[p], "()")) p++; } else name = toks[p++].w.replace(/\(\)$/, "");
    skipSemis(); if (!isW(toks[p], "{")) err("bash: syntax error near unexpected token: expected `{' after the function name"); p++;
    const body = list(["}"]); expect("}", "bash: syntax error: unexpected end of file (missing `}')");
    return { name, body };
  };
  const forLoop = () => {
    p++; const v = toks[p++]?.w; if (!v || !/^\w+$/.test(v)) err("bash: syntax error near `for'");
    const items = [];
    if (isW(toks[p], "in")) { p++; while (p < toks.length && toks[p].op !== ";" && !isW(toks[p], "do")) items.push(toks[p++].w); }
    skipSemis();
    if (!isW(toks[p], "do")) err("bash: syntax error: expected `do'");
    p++;
    const body = list(["done"]);
    if (!isW(toks[p], "done")) err("bash: syntax error: unexpected end of file (missing `done')");
    p++;
    return { v, items, body };
  };
  const pipeline = stops => {
    const cmds = [];
    for (;;) {
      const words = [], redirs = [];
      while (p < toks.length) {
        const t = toks[p];
        if (t.w !== undefined) { if (stops.includes(t.w) && !words.length) break; words.push(t.w); p++; continue; }
        if ([">", ">>", "<", "2>", "2>>", "&>"].includes(t.op)) { const tgt = toks[p + 1]; if (!tgt || tgt.w === undefined) err(`bash: syntax error near unexpected token \`${tgt ? tgt.op : "newline"}'`); redirs.push({ op: t.op, to: tgt.w }); p += 2; continue; }
        if (t.op === "2>&1" || t.op === ">&2") { redirs.push({ op: t.op }); p++; continue; }
        break;
      }
      if (!words.length && !redirs.length) err(`bash: syntax error near unexpected token \`${toks[p]?.op || toks[p]?.w || "newline"}'`);
      cmds.push({ words, redirs });
      if (toks[p]?.op === "|") { p++; continue; }
      return cmds;
    }
  };
  return list();
};

/* ---------- expansion ---------- */
Sim.expandWord = (x, raw, split = true) => {
  // returns an array of words (unquoted $VAR and $(...) results are split on whitespace; globs expand)
  const out = []; let cur = "", had = false, glob = false;
  const env = x.f.env;
  const getVar = n => {
    if (n === "?") return String(x.f.last ?? 0); if (n === "HOSTNAME") return x.h.name; if (n === "PWD") return x.f.cwd; if (n === "RANDOM") return String(Sim.int(x.w, 0, 32767)); if (n === "$") return String(4000 + (x.h.pid % 1000));
    if (n === "#") return env["#"] ?? "0"; if (n === "@" || n === "*") return env["@"] ?? "";
    if (!(n in env) && x.f.opts && x.f.opts.u && !/^\d+$/.test(n) || (x.f.opts && x.f.opts.u && /^[1-9]$/.test(n) && !(n in env))) throw new Error(`bash: ${n}: unbound variable`);
    return env[n] ?? "";
  };
  const subst = cmd => { const r = Sim.runCapture(x, cmd); return r.replace(/\n+$/, ""); };
  const dollar = (s, i, quoted) => {
    if (s[i + 1] === "(" && s[i + 2] === "(") { let d = 0, j = i + 1; for (; j < s.length; j++) { if (s[j] === "(") d++; else if (s[j] === ")" && --d === 0) break; } return [String(Sim.arith(x, s.slice(i + 3, j - 1))), j + 1]; }
    if (s[i + 1] === "(") { let d = 0, j = i + 1; for (; j < s.length; j++) { if (s[j] === "(") d++; else if (s[j] === ")" && --d === 0) break; } return [subst(s.slice(i + 2, j)), j + 1]; }
    if (s[i + 1] === "{") {
      let d = 0, j = i + 1; for (; j < s.length; j++) { if (s[j] === "{") d++; else if (s[j] === "}" && --d === 0) break; }
      const inner = s.slice(i + 2, j);
      if (/^#\w+$/.test(inner)) return [String(getVar(inner.slice(1)).length), j + 1]; // ${#var}: length
      const m = inner.match(/^(\w+|[?#@*$])(:?[-=?+])?([\s\S]*)$/); if (!m) throw new Error(`bash: \${${inner}}: bad substitution`);
      const [, n, op, arg] = m;
      if (!op) { if (arg) throw new Error(`bash: \${${inner}}: bad substitution`); return [getVar(n), j + 1]; }
      // with a default operator, set -u doesn't apply: an unset variable is what the operator is for
      const special = /^[?#@*$]$/.test(n) || ["HOSTNAME", "PWD", "RANDOM"].includes(n);
      const val = special ? getVar(n) : (n in env ? String(env[n]) : undefined);
      const missing = val === undefined || (op[0] === ":" && val === "");
      const word = () => /[$`~"'\\]/.test(arg) ? Sim.expandWord(x, arg, false).join(" ") : arg;
      const kind = op.slice(-1);
      if (kind === "-") return [missing ? word() : val, j + 1];
      if (kind === "=") { if (!missing) return [val, j + 1]; const v = word(); env[n] = v; return [v, j + 1]; }
      if (kind === "+") return [missing ? "" : word(), j + 1];
      if (missing) throw new Error(`bash: ${n}: ${arg ? word() : "parameter null or not set"}`);
      return [val, j + 1];
    }
    const m = s.slice(i + 1).match(/^(\d|\w+|[?#@*$])/); if (!m) return ["$", i + 1];
    return [getVar(m[1]), i + 1 + m[1].length];
  };
  let i = 0; const s = raw;
  if (s === "~" || s.startsWith("~/")) { cur = (env.HOME || "/root"); i = 1; had = true; }
  while (i < s.length) {
    const c = s[i];
    if (c === "'") { const j = Sim.closeQuote(s, i); cur += s.slice(i + 1, j); i = j + 1; had = true; continue; }
    if (c === '"') {
      const j = Sim.closeQuote(s, i); let k = i + 1; had = true;
      while (k < j) { if (s[k] === "\\" && /["\\$`]/.test(s[k + 1])) { cur += s[k + 1]; k += 2; } else if (s[k] === "$") { const [v, n] = dollar(s.slice(0, j), k, true); cur += v; k = n; } else cur += s[k++]; }
      i = j + 1; continue;
    }
    if (c === "\\") { cur += s[i + 1] || ""; i += 2; had = true; continue; }
    if (c === "$") {
      const [v, n] = dollar(s, i, false); i = n;
      if (split && /\s/.test(v)) { const parts = v.split(/\s+/); parts.forEach((pt, k) => { if (k === 0) cur += pt; else { if (cur || had) out.push(cur); cur = pt; } }); had = !!cur; }
      else { cur += v; if (v) had = true; }
      continue;
    }
    if (c === "*" || c === "?") glob = true;
    cur += c; had = true; i++;
  }
  if (had || cur) out.push(cur);
  if (glob && out.length === 1 && !/['"]/.test(raw)) {
    const g = Sim.glob(x, out[0]); if (g.length) return g;
  }
  return out;
};
Sim.glob = (x, pat) => {
  const abs = Sim.resolvePath(x.f, pat); const dir = Sim.dirname(abs), base = Sim.basename(abs);
  if (/[*?]/.test(dir)) return [];
  const re = new RegExp("^" + base.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$");
  const names = FS.ls(x.h, dir).filter(n => re.test(n) && (base.startsWith(".") || !n.startsWith(".")));
  const prefix = pat.includes("/") ? pat.slice(0, pat.lastIndexOf("/") + 1) : "";
  return names.map(n => prefix + n);
};

/* ---------- running ---------- */
Sim.ctx = (w, f, o = {}) => {
  const x = {
    w, f, h: Sim.frameHost(w, f), user: o.user || f.user, stdin: o.stdin ?? "", outBuf: [], errBuf: [], slowLines: false,
    print(s = "") { this.outBuf.push(String(s)); },
    error(s) { this.errBuf.push(String(s)); },
    ask(prompt, cont, data = {}, o2 = {}) { w.pending = { prompt, cont, data, secret: !!o2.secret, user: this.user }; },
    edit(path) { w.editor = { host: f.ctr ? null : f.host, path, ctr: f.ctr || null }; },
    slow() { this.slowLines = true; }
  };
  x.root = x.user === "root";
  return x;
};
Sim.runCapture = (x, line) => {
  const sub = Sim.ctx(x.w, x.f, { user: x.user });
  try { Sim.runList(sub, Sim.parseLine(line)); } catch (e) { return ""; }
  return Sim.joinOut(sub.outBuf);
};
// a bash arithmetic expression: variables and numbers with + - * / % and comparisons
Sim.arith = (x, expr) => {
  const env = x.f.env;
  const e = expr.replace(/\$?\{?([A-Za-z_]\w*)\}?/g, (m, n) => String(parseInt(env[n], 10) || 0)).replace(/\$(\d)/g, (m, n) => String(parseInt(env[n], 10) || 0));
  if (!/^[\d\s+\-*/%()<>=!&|]*$/.test(e)) throw new Error(`bash: ${expr}: syntax error in expression`);
  try { const v = Function(`"use strict"; return (${e.replace(/\//g, "/") || 0});`)(); return typeof v === "boolean" ? (v ? 1 : 0) : Math.trunc(v); } catch (er) { throw new Error(`bash: ${expr}: syntax error in expression`); }
};
Sim.LOOP_CAP = 500;
Sim.runList = (x, list) => {
  let code = x.f.last ?? 0;
  for (let k = 0; k < list.length; k++) {
    const it = list[k];
    if (x.w.pending) break;
    if (it.op === "&&" && code !== 0) continue;
    if (it.op === "||" && code === 0) continue;
    const guarded = x.inCond || it.op === "&&" || it.op === "||" || (list[k + 1] && (list[k + 1].op === "&&" || list[k + 1].op === "||")) || it.neg;
    if (it.loop) {
      const items = it.loop.items.flatMap(raw => Sim.expandWord(x, raw));
      code = 0;
      try { for (const v of items.slice(0, Sim.LOOP_CAP)) { x.f.env[it.loop.v] = v; try { code = Sim.runList(x, it.loop.body); } catch (e) { if (e && e.loopCont) continue; throw e; } } } catch (e) { if (!(e && e.loopBreak)) throw e; }
    } else if (it.wloop) {
      const L = it.wloop; code = 0; let n = 0; const saved = x.f.rd;
      if (L.from) { const pth = Sim.resolvePath(x.f, Sim.expandWord(x, L.from)[0] || ""); const c = FS.read(x.h, pth); if (c == null) { x.error(`bash: ${L.from}: No such file or directory`); code = 1; x.f.last = code; continue; } x.f.rd = { s: c }; }
      try {
        for (;;) {
          if (++n > Sim.LOOP_CAP) { x.error(C.yellow(`[sim] stopped this loop after ${Sim.LOOP_CAP} rounds so it can't run forever`)); break; }
          const c0 = x.inCond; x.inCond = true; const cc = Sim.runList(x, L.cond); x.inCond = c0;
          if (L.until ? cc === 0 : cc !== 0) break;
          try { code = Sim.runList(x, L.body); } catch (e) { if (e && e.loopCont) continue; throw e; }
          if (x.w.pending) break;
        }
      } catch (e) { if (!(e && e.loopBreak)) throw e; }
      x.f.rd = saved;
    } else if (it.cond) {
      code = 0; let ran = false;
      for (const cl of it.cond.clauses) { const c0 = x.inCond; x.inCond = true; const cc = Sim.runList(x, cl.cond); x.inCond = c0; if (cc === 0) { code = Sim.runList(x, cl.body); ran = true; break; } }
      if (!ran && it.cond.otherwise) code = Sim.runList(x, it.cond.otherwise);
    } else if (it.fn) {
      x.f.funcs = { ...(x.f.funcs || {}), [it.fn.name]: it.fn.body }; code = 0;
    } else {
      if (x.f.opts && x.f.opts.x && x.f.script) x.error("+ " + it.pipeline.map(c => c.words.join(" ")).join(" | "));
      code = Sim.runPipeline(x, it.pipeline);
      if (it.neg) code = code === 0 ? 1 : 0;
    }
    x.f.last = code;
    if (code !== 0 && x.f.script && x.f.opts && x.f.opts.e && !guarded) { const e = new Error("set -e"); e.scriptExit = code; throw e; }
  }
  return code;
};
Sim.runPipeline = (x, cmds) => {
  let stdin = x.stdin, code = 0, failed = 0;
  for (let k = 0; k < cmds.length; k++) {
    const last = k === cmds.length - 1;
    const sub = Sim.ctx(x.w, x.f, { user: x.user, stdin });
    try { code = Sim.runSimple(sub, cmds[k]); }
    catch (e) { if (last && sub.outBuf.length) x.outBuf.push(sub.outBuf.join("\n")); x.errBuf.push(...sub.errBuf); throw e; }
    if (sub.slowLines) x.slowLines = true; if (sub.clear) x.clear = true;
    if (code !== 0) failed = code;
    const raw = sub.outBuf.join("\n"), out = Sim.joinOut(sub.outBuf); const err = sub.errBuf.join("\n");
    if (last) { if (raw) x.outBuf.push(raw); if (err) x.errBuf.push(err); }
    else { if (err) x.errBuf.push(err); stdin = out ? out + "\n" : ""; }
  }
  return x.f.opts && x.f.opts.pipefail && cmds.length > 1 && failed ? failed : code;
};
Sim.runSimple = (x, cmd) => {
  // expand words; handle VAR=value prefixes; apply redirects around the command
  let words = [];
  try { for (const raw of cmd.words) words.push(...Sim.expandWord(x, raw)); } catch (e) { if (e && (e.scriptExit != null || e.loopBreak || e.loopCont || e.fnReturn)) throw e; x.error(/^bash: /.test(e.message) ? e.message : "bash: bad substitution"); if (x.f.script && /unbound variable/.test(e.message)) { const er = new Error("unbound"); er.scriptExit = 1; throw er; } return 1; }
  const assigns = {};
  while (words.length && /^[A-Za-z_]\w*=/.test(words[0])) { const i = words[0].indexOf("="); assigns[words[0].slice(0, i)] = words[0].slice(i + 1); words.shift(); }
  if (!words.length) { Object.assign(x.f.env, assigns); return 0; }
  const f0 = x.f; if (Object.keys(assigns).length) x.f = { ...x.f, env: { ...x.f.env, ...assigns } };
  let outTo = null, errTo = null, merge = false, toErr = false;
  for (const r of cmd.redirs) {
    const tgt = Sim.expandWord(x, r.to || "")[0];
    if (r.op === "<") { const p = Sim.resolvePath(x.f, tgt); const c = FS.read(x.h, p); if (c == null) { x.error(`bash: ${tgt}: No such file or directory`); return 1; } if (!FS.can(x.h, x.user, p, 4)) { x.error(`bash: ${tgt}: Permission denied`); return 1; } x.stdin = c; }
    else if (r.op === ">" || r.op === ">>") outTo = { p: tgt, app: r.op === ">>" };
    else if (r.op === "&>") { outTo = { p: tgt, app: false }; merge = true; }
    else if (r.op === "2>" || r.op === "2>>") errTo = { p: tgt, app: r.op === "2>>" };
    else if (r.op === "2>&1") merge = true;
    else if (r.op === ">&2") toErr = true;
  }
  let code;
  try { code = Sim.runCommand(x, words); } finally { x.f = f0; if (toErr) { x.errBuf.push(...x.outBuf); x.outBuf = []; } }
  if (merge) { x.outBuf.push(...x.errBuf); x.errBuf = []; }
  const write = (t, lines) => {
    if (t.p === "/dev/null") return true;
    const p = Sim.resolvePath(x.f, t.p), exists = FS.get(x.h, p);
    if (!FS.isDir(x.h, Sim.dirname(p))) { x.error(`bash: ${t.p}: No such file or directory`); return false; }
    if (exists ? !FS.can(x.h, x.user, p, 2) : !FS.can(x.h, x.user, Sim.dirname(p), 2)) { x.error(`bash: ${t.p}: Permission denied`); return false; }
    const text = lines.length ? Sim.strip(Sim.joinOut(lines)) + (/\u0001$/.test(lines[lines.length - 1]) ? "" : "\n") : "";
    if (t.app) FS.append(x.h, p, text, { o: x.user }); else FS.write(x.h, p, text, { o: exists ? exists.o : x.user, g: exists ? exists.g : x.user });
    Sim.onWrite && Sim.onWrite(x.w, x.h, p);
    return true;
  };
  if (outTo) { const ok = write(outTo, x.outBuf); x.outBuf = []; if (!ok) return 1; }
  if (errTo) { write(errTo, x.errBuf); x.errBuf = []; }
  return code;
};
Sim.cmdAlias = { vi: "vim", nano: "vim", code: "vim", netstat: "ss", "apt-get": "apt", more: "less", nslookup: "host", logout: "exit", useradd: "adduser", "docker-compose": "compose", killall: "pkill", python3: "python", "kubectl.exe": "kubectl", k: "kubectl" };
// Commands that need a package on the current host (Ubuntu says how to install them)
Sim.needPkg = { nginx: "nginx", caddy: "caddy", docker: "docker", node: "nodejs", npm: "nodejs", psql: "postgresql-client", pg_dump: "postgresql-client", terraform: "terraform", kubectl: "kubectl", kind: "kind", helm: "helm", "ansible-playbook": "ansible", ansible: "ansible", aws: "awscli", gh: "gh", trivy: "trivy", jq: "jq", dig: "dnsutils", host: "dnsutils", tree: "tree", htop: "htop", argocd: "argocd", logcli: "logcli", amtool: "amtool", promtool: "promtool", git: "git", fail2ban: "fail2ban" };
Sim.runCommand = (x, words) => {
  let [name, ...args] = words;
  if (x.f.funcs && x.f.funcs[name]) {
    const saved = {}; const keys = ["#", "@", ...args.map((_, i) => String(i + 1))]; keys.forEach(k => (saved[k] = x.f.env[k]));
    args.forEach((v, i) => (x.f.env[i + 1] = v)); x.f.env["#"] = String(args.length); x.f.env["@"] = args.join(" ");
    let code = 0; try { code = Sim.runList(x, x.f.funcs[name]); } catch (e) { if (e && e.fnReturn) code = e.code; else throw e; }
    keys.forEach(k => { if (saved[k] === undefined) delete x.f.env[k]; else x.f.env[k] = saved[k]; }); return code;
  }
  // /usr/bin/docker, /bin/tar...: a full path to a program that's installed runs that program (cron jobs use full paths)
  { const m = name.match(/^\/(?:usr\/(?:local\/)?)?s?bin\/([\w.+-]+)$/); if (m && (Sim.cmds[m[1]] || Sim.cmds[Sim.cmdAlias[m[1]]])) { const n = FS.get(x.h, name); if (!n || !/^#!/.test(n.c || "")) name = m[1]; } }
  // scripts: ./deploy.sh, /opt/x.sh, bash file.sh
  if (name.includes("/")) return Sim.runScript(x, name, args, true);
  if ((name === "bash" || name === "sh") && args[0] && !args[0].startsWith("-")) return Sim.runScript(x, args[0], args.slice(1), false);
  if ((name === "bash" || name === "sh") && args[0] === "-c") { Sim.runList(x, Sim.parseLine(args.slice(1).join(" "))); return x.f.last; }
  const key = Sim.cmdAlias[name] && Sim.cmds[Sim.cmdAlias[name]] && !Sim.cmds[name] ? Sim.cmdAlias[name] : name;
  const fn = Sim.cmds[key];
  const pkg = Sim.needPkg[name];
  if (pkg && !x.h.pkgs[pkg] && !(x.f.ctr || x.f.k8s)) {
    x.error(`Command '${name}' not found, but can be installed with:\n\nsudo apt install ${pkg === "docker" ? "docker.io" : pkg}`); return 127;
  }
  if (!fn || ((x.f.ctr || x.f.k8s) && !Sim.ctrCmds.includes(key))) { x.error(`${x.f.ctr || x.f.k8s ? "sh" : "bash"}: ${name}: command not found`); const qm = x.w.active && Sim.mission(x.w.active); if (qm && qm.quiz && !(x.w.answers[qm.id] != null && Sim.quizOk(x.w, qm, x.w.answers[qm.id])) && /^[\w.%:/-]+$/.test(name) && !/^[a-z]+-?[a-z]*$/.test(name) || (qm && qm.quiz && words.length <= 3 && /^\d/.test(name))) x.error(C.yellow(`[academy] Answering the question? Type: submit ${words.join(" ")}`)); return 127; }
  x.cmdName = name;
  try { const r = fn(x, args); return typeof r === "number" ? r : 0; }
  catch (e) {
    if (e && e.simExit != null) { if (e.msg) x.error(e.msg); return e.simExit; }
    // break, return, exit... travel as errors with their own fields; a plain Error here means the command got arguments it can't read
    if (!(e instanceof Error) || Object.keys(e).length || /^bash:/.test(e.message)) throw e;
    if (Sim.onCrash) Sim.onCrash(e, words);
    x.error(`${name}: can't read this command: a value is missing or misspelled\n  ${words.join(" ")}\nTry 'help ${name}' to see how it's used.`); return 2;
  }
};
// Inside containers/pods only a minimal toolbox exists (like a slim image)
Sim.ctrCmds = ["caddy", "ls", "cd", "pwd", "cat", "echo", "env", "printenv", "whoami", "id", "ps", "hostname", "exit", "head", "tail", "grep", "wc", "wget", "curl", "node", "psql", "pg_dump", "sh", "sleep", "true", "false", "df", "clear", "touch", "mkdir", "rm", "export", "history", "submit", "help", "date", "uname", "seq", "sort", "uniq", "cut", "nslookup", "host", "mv", "cp", "find"];
Sim.die = (code, msg) => { const e = new Error(msg || "exit"); e.simExit = code; e.msg = msg; throw e; };
Sim.runScript = (x, path, args, needExec) => {
  const p = Sim.resolvePath(x.f, path); const n = FS.get(x.h, p);
  if (!n) { x.error(`bash: ${path}: No such file or directory`); return 127; }
  if (n.t === "d") { x.error(`bash: ${path}: Is a directory`); return 126; }
  if (needExec && !FS.can(x.h, x.user, p, 1)) { x.error(`bash: ${path}: Permission denied`); return 126; }
  if (!FS.can(x.h, x.user, p, 4)) { x.error(`bash: ${path}: Permission denied`); return 126; }
  if (/\r\n/.test(n.c)) { x.error(`bash: ${path}: /bin/bash^M: bad interpreter: No such file or directory`); return 126; }
  const f = { ...x.f, env: { ...x.f.env }, opts: {}, script: path, funcs: {} };
  for (let i = 1; i <= 9; i++) delete f.env[i];
  args.forEach((a, i) => (f.env[i + 1] = a)); f.env["#"] = String(args.length); f.env["@"] = args.join(" "); f.env["0"] = path;
  const sub = Sim.ctx(x.w, f, { user: x.user, stdin: x.stdin }); let code = 0;
  let list; try { list = Sim.parseLine(n.c); } catch (e) { x.error(`${path}: ${String(e.message).replace(/^bash: /, "")}`); return 2; }
  try { code = Sim.runList(sub, list); }
  catch (e) { if (e && e.scriptExit != null) code = e.scriptExit; else if (e && (e.loopBreak || e.loopCont)) code = 0; else if (e && e.fnReturn) code = e.code; else throw e; }
  x.outBuf.push(...sub.outBuf); x.errBuf.push(...sub.errBuf); if (sub.slowLines) x.slowLines = true;
  if (sub.w.pending) { /* prompts inside scripts are not supported: drop them */ }
  return code;
};

/* ---------- the entry point the UI and tests call ---------- */
Sim.prompt = w => {
  if (w.pending) return w.pending.prompt;
  const f = Sim.frame(w), h = Sim.frameHost(w, f);
  const home = f.env.HOME || "/root";
  const cwd = f.cwd === home ? "~" : f.cwd.startsWith(home + "/") ? "~" + f.cwd.slice(home.length) : f.cwd;
  const hn = f.ctr ? f.ctr.slice(0, 12) : f.k8s ? f.k8s.pod : h ? h.name : f.host;
  if (f.ctr || f.k8s) return `${f.user === "root" ? "" : f.user + "@"}${hn}:${cwd}${f.user === "root" ? "#" : "$"} `;
  return `${f.user}@${hn}:${cwd}${f.user === "root" ? "#" : "$"} `;
};
Sim.exec = (w, line) => {
  line = String(line).replace(/\r/g, "");
  w.editor = null;
  const res = { out: [], slow: false, clear: false };
  if (w.pending) {
    const pd = w.pending; w.pending = null;
    const f = Sim.frame(w), x = Sim.ctx(w, f, { user: pd.user });
    let code = 0;
    try { code = Sim.cont[pd.cont](x, line.trim(), pd.data) ?? 0; } catch (e) { if (e && e.simExit != null) { if (e.msg) x.error(e.msg); code = e.simExit; } else throw e; }
    Sim.logCmd(w, f, (pd.data && pd.data.cmd) ? pd.data.cmd + " ⟵ " + (pd.secret ? "***" : line.trim()) : line, code, x);
    return Sim.finish(w, x, res);
  }
  if (!line.trim()) return { out: [], prompt: Sim.prompt(w) };
  w.sess.hist.push(line); if (w.sess.hist.length > 200) w.sess.hist.shift();
  const f = Sim.frame(w);
  const x = Sim.ctx(w, f);
  let code;
  try { const list = Sim.parseLine(line); code = Sim.runList(x, list); }
  catch (e) { if (e && e.simExit != null) { code = e.simExit; if (e.msg) x.error(e.msg); } else if (e instanceof Error && /^bash:/.test(e.message)) { x.error(e.message); code = 2; } else if (e && (e.loopBreak || e.loopCont)) { x.error(`bash: ${e.message}: only meaningful in a \`for', \`while', or \`until' loop`); code = 0; } else if (e && e.fnReturn) { x.error("bash: return: can only `return' from a function or sourced script"); code = 2; } else throw e; }
  f.last = code;
  Sim.logCmd(w, f, line, code, x);
  Sim.tick(w, 1);
  if (x.clear) res.clear = true;
  return Sim.finish(w, x, res);
};
Sim.finish = (w, x, res) => {
  const all = Sim.joinOut([...x.outBuf, ...x.errBuf]);
  res.out = all ? all.split("\n") : [];
  res.slow = x.slowLines;
  res.clear = res.clear || !!x.clear;
  res.editor = w.editor;
  res.prompt = Sim.prompt(w);
  res.secret = !!(w.pending && w.pending.secret);
  return res;
};
Sim.logCmd = (w, f, cmd, code, x) => {
  const out = Sim.strip(Sim.joinOut([...x.outBuf, ...x.errBuf])).slice(0, 6000);
  w.log.push({ seq: ++w.seq, cmd: cmd.trim(), host: f.ctr ? "ctr:" + f.ctr : f.k8s ? "pod:" + f.k8s.pod : f.host, user: x.user, code, out, t: w.tick });
  if (w.log.length > 600) w.log.splice(0, w.log.length - 600);
};

/* ---------- tab completion ---------- */
Sim.subcommands = {
  git: ["add", "commit", "push", "pull", "status", "log", "switch", "checkout", "branch", "diff", "revert", "reset", "remote", "init", "clone", "merge", "show", "tag"],
  docker: ["build", "run", "ps", "images", "logs", "exec", "stop", "start", "restart", "rm", "rmi", "inspect", "tag", "push", "pull", "login", "volume", "network", "compose", "system"],
  kubectl: ["get", "describe", "apply", "delete", "logs", "exec", "scale", "rollout", "set", "edit", "port-forward", "top", "create", "config", "cluster-info", "explain", "label"],
  terraform: ["init", "plan", "apply", "destroy", "fmt", "validate", "show", "state", "output", "console", "workspace", "import", "refresh", "providers"],
  systemctl: ["status", "start", "stop", "restart", "reload", "enable", "disable", "daemon-reload", "is-active", "is-enabled", "list-units", "cat"],
  helm: ["install", "upgrade", "rollback", "list", "history", "uninstall", "repo", "status", "template", "create", "show", "get"],
  gh: ["run", "pr", "secret", "workflow", "api", "repo", "auth", "release"],
  ufw: ["status", "allow", "deny", "enable", "disable", "delete", "default", "reload", "app"],
  aws: ["iam", "ec2", "s3", "sts", "eks", "configure", "elbv2", "s3api"],
  apt: ["update", "install", "remove", "upgrade", "list", "search", "show"],
  kind: ["create", "delete", "get", "load"],
  argocd: ["login", "app", "repo", "cluster", "version"]
};
Sim.complete = (w, line) => {
  const f = Sim.frame(w), h = Sim.frameHost(w, f);
  const m = line.match(/^(.*?)(\S*)$/); const before = m[1], word = m[2];
  const words = before.trim() ? before.trim().split(/\s+/) : [];
  let cands = [];
  if (!words.length || /[|;&]$/.test(before.trim())) cands = [...Object.keys(Sim.cmds), ...Object.keys(Sim.cmdAlias)].filter(c => c.startsWith(word));
  else if (words.length === 1 && Sim.subcommands[words[0]] && !word.includes("/")) cands = Sim.subcommands[words[0]].filter(c => c.startsWith(word));
  else {
    const dirPart = word.includes("/") ? word.slice(0, word.lastIndexOf("/") + 1) : "";
    const base = word.slice(dirPart.length);
    const dir = Sim.resolvePath(f, dirPart || ".");
    if (h && FS.isDir(h, dir)) cands = FS.ls(h, dir).filter(n => n.startsWith(base) && (base.startsWith(".") || !n.startsWith("."))).map(n => dirPart + n + (FS.isDir(h, Sim.norm(dir + "/" + n)) ? "/" : ""));
    if (!cands.length && words[0] === "ssh") cands = Object.values(w.hosts).filter(x => x.ip && x.name !== "laptop").map(x => x.name).filter(n => n.startsWith(word));
  }
  cands = [...new Set(cands)].sort();
  if (!cands.length) return { line, options: [] };
  if (cands.length === 1) return { line: before + cands[0] + (cands[0].endsWith("/") ? "" : " "), options: [] };
  let pre = cands[0]; for (const c of cands) while (!c.startsWith(pre)) pre = pre.slice(0, -1);
  return { line: before + pre, options: cands.slice(0, 40) };
};

/* ---------- shell builtins ---------- */
Object.assign(Sim.cmds, {
  echo(x, a) { let nl = true, e = false; while (a[0] === "-n" || a[0] === "-e") { if (a[0] === "-n") nl = false; else e = true; a = a.slice(1); } let s = a.join(" "); if (e) s = s.replace(/\\n/g, "\n").replace(/\\t/g, "\t"); x.print(nl ? s : s + Sim.NONL); },
  printf(x, a) { let s = (a[0] || "").replace(/\\n/g, "\n"); let k = 1; s = s.replace(/%s|%d/g, () => a[k++] ?? ""); x.print(/\n$/.test(s) ? s.replace(/\n$/, "") : s + Sim.NONL); },
  pwd(x) { x.print(x.f.cwd); },
  cd(x, a) {
    const t = a[0] ? (a[0] === "-" ? x.f.oldpwd || x.f.cwd : a[0]) : "~";
    const p = Sim.resolvePath(x.f, t);
    if (!FS.get(x.h, p)) Sim.die(1, `bash: cd: ${a[0]}: No such file or directory`);
    if (!FS.isDir(x.h, p)) Sim.die(1, `bash: cd: ${a[0]}: Not a directory`);
    if (!FS.can(x.h, x.user, p, 1)) Sim.die(1, `bash: cd: ${a[0]}: Permission denied`);
    x.f.oldpwd = x.f.cwd; x.f.cwd = FS.resolve(x.h, p);
  },
  export(x, a) { if (!a.length) { Object.entries(x.f.env).forEach(([k, v]) => x.print(`declare -x ${k}="${v}"`)); return; } a.forEach(s => { const i = s.indexOf("="); if (i > 0) x.f.env[s.slice(0, i)] = s.slice(i + 1); }); },
  unset(x, a) { a.forEach(k => delete x.f.env[k]); },
  env(x) { Object.entries(x.f.env).forEach(([k, v]) => x.print(`${k}=${v}`)); },
  printenv(x, a) { if (a[0]) { if (!(a[0] in x.f.env)) return 1; x.print(x.f.env[a[0]]); } else Sim.cmds.env(x); },
  true: () => 0, false: () => 1,
  clear(x) { x.clear = true; },
  history(x) { x.w.sess.hist.slice(-50).forEach((l, i, arr) => x.print(`${String(x.w.sess.hist.length - arr.length + i + 1).padStart(5)}  ${l}`)); },
  sleep(x, a) { const s = parseFloat(a[0]) || 1; Sim.tick(x.w, Math.max(1, Math.round(s / 2))); },
  seq(x, a) { const n = a.map(Number); const [s, e] = n.length === 1 ? [1, n[0]] : [n[0], n[1]]; for (let i = s; i <= Math.min(e, s + 200); i++) x.print(i); },
  which(x, a) { let c = 0; a.forEach(n => { if (Sim.cmds[n] && (!Sim.needPkg[n] || x.h.pkgs[Sim.needPkg[n]])) x.print((["cd", "echo", "export", "pwd"].includes(n) ? "" : "/usr/bin/") + n); else c = 1; }); return c; },
  type(x, a) { a.forEach(n => x.print(Sim.cmds[n] ? `${n} is /usr/bin/${n}` : `bash: type: ${n}: not found`)); },
  exit(x) {
    const st = x.w.sess.stack;
    if (st.length <= 1) { x.print(C.dim("(this is your laptop's own shell, so there's nothing to exit to. Use the mission list to switch missions.)")); return 0; }
    const f = st.pop(); const now = Sim.frame(x.w);
    if (f.ssh) x.print(`logout\nConnection to ${f.sshName || f.host} closed.`);
    else if (f.ctr || f.k8s) x.print("exit");
    else x.print("logout");
    return 0;
  },
  whoami(x) { x.print(x.user); },
  hostname(x, a) { if (a[0] === "-I") x.print([x.h.priv, x.h.ip].filter(Boolean).join(" ")); else x.print(x.f.ctr ? x.f.ctr.slice(0, 12) : x.f.k8s ? x.f.k8s.pod : x.h.name); },
  date(x) { x.print(Sim.fmtDate(Sim.now(x.w))); },
  submit(x, a) {
    // Simulator shortcut: answer the current mission's question.
    const id = x.w.active, m = id && Sim.mission(id);
    if (!m || !m.quiz) { x.print(C.dim("[academy] There's no question to answer in this mission.")); return 1; }
    const ans = a.join(" ").trim();
    if (!ans) { x.print(`[academy] Question: ${m.quiz.q}\nAnswer with: submit <your answer>`); return 1; }
    x.w.answers[id] = ans;
    if (Sim.quizOk(x.w, m, ans)) { x.print(C.green("[academy] ✓ Correct! ") + (m.quiz.why || "")); return 0; }
    x.print(C.yellow("[academy] ✗ Not quite. ") + (m.quiz.hint || "Look again, then submit another answer.")); return 1;
  },
  help(x) {
    x.print([C.bold("DevOps Quest Academy: a simulated terminal"),
      "Real commands work here: ls, cd, cat, grep, ssh, systemctl, curl, dig, docker, git, terraform, kubectl, and more.",
      "  nano/vim/code <file>  open the editor        Tab      complete a command or path",
      "  ↑ / ↓                 command history          Ctrl+L   clear the screen",
      "  man <command>         a short explanation",
      C.yellow("Simulator shortcuts") + " (not real commands, marked [sim]):",
      "  submit <answer>       answer the mission's question",
      "  dnsctl ...            your DNS provider's dashboard, as a CLI",
      "  chaos ...             break things on purpose (game days)",
      "Stuck? Open the hints in the mission panel."].join("\n"));
  },
  man(x, a) {
    const t = Sim.man[a[0]];
    if (!a[0]) { x.print("What manual page do you want?\nFor example, try 'man ls'."); return 1; }
    if (!t) { x.print(`No manual entry for ${a[0]} (the simulator only has short pages for common commands)`); return 16; }
    x.print(C.bold(a[0].toUpperCase() + "(1)") + "\n\n" + t);
  },
  sudo(x, a) {
    if (!a.length) { x.print("usage: sudo [-u user] [-i] command"); return 1; }
    const h = x.h, u = h.users[x.user];
    if (!x.root && !(u && u.groups.some(g => ["sudo", "admin", "wheel"].includes(g)))) Sim.die(1, `${x.user} is not in the sudoers file.\nThis incident has been reported to the administrator.`);
    let as = "root";
    while (a[0] && a[0].startsWith("-")) {
      if (a[0] === "-u") { as = a[1]; a = a.slice(2); }
      else if (a[0] === "-i" || a[0] === "-s") { a = a.slice(1); if (!a.length) { Sim.pushShell(x, as); return 0; } }
      else if (a[0] === "-E") a = a.slice(1);
      else break;
    }
    if (a[0] === "su" && (a[1] === "-" || !a[1])) { Sim.pushShell(x, "root"); return 0; }
    if (a[0] === "-s" || a[0] === "bash" && a.length === 1) { Sim.pushShell(x, as); return 0; }
    const sub = Sim.ctx(x.w, x.f, { user: as, stdin: x.stdin }); sub.sudo = true;
    const code = Sim.runCommand(sub, a);
    x.outBuf.push(...sub.outBuf); x.errBuf.push(...sub.errBuf); if (sub.slowLines) x.slowLines = true; if (sub.clear) x.clear = true;
    return code;
  },
  su(x, a) { const who = a.filter(s => s !== "-")[0] || "root"; if (!x.root) Sim.die(1, "su: Authentication failure (use sudo -i, or sudo su - " + who + ")"); Sim.pushShell(x, who); }
});
Sim.pushShell = (x, user) => {
  const h = x.h, u = h.users[user]; if (!u) Sim.die(1, `su: user ${user} does not exist`);
  x.w.sess.stack.push({ host: x.f.host, ctr: x.f.ctr, user, cwd: u.home, env: { ...x.f.env, HOME: u.home, USER: user }, sub: true });
};
