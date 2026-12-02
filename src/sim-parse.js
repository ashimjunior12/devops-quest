/* ===================== Academy simulator: parsers =====================
   Small, forgiving-but-honest parsers for the files learners write. Each returns { ok, value?, error?, line? }
   so the simulator can react the way the real tool would (nginx -t, sshd -t, kubectl apply, terraform validate...). */
const Parse = Sim.parse = {};
class SimParseError extends Error { constructor(msg, line) { super(msg); this.line = line; } }

/* ---------- YAML (block maps/lists, flow {}/[], quotes, | and > blocks, comments, --- documents) ---------- */
Parse.yamlScalar = s => {
  s = s.trim();
  if (s === "" || s === "~" || s === "null") return null;
  if (s === "true" || s === "True") return true;
  if (s === "false" || s === "False") return false;
  if (/^-?\d+$/.test(s)) return Number(s);
  if (/^-?\d+\.\d+$/.test(s)) return Number(s);
  if (s[0] === '"' && s.endsWith('"') && s.length > 1) return s.slice(1, -1).replace(/\\n/g, "\n").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  if (s[0] === "'" && s.endsWith("'") && s.length > 1) return s.slice(1, -1).replace(/''/g, "'");
  return s;
};
Parse.yamlFlow = (src, ln) => {
  let i = 0;
  const ws = () => { while (i < src.length && /\s/.test(src[i])) i++; };
  const val = () => {
    ws();
    if (src[i] === "{") { i++; const o = {}; ws(); if (src[i] === "}") { i++; return o; }
      for (;;) { ws(); const k = scalar(":"); if (src[i] !== ":") throw new SimParseError("expected ':' in flow mapping", ln); i++; o[k] = val(); ws();
        if (src[i] === ",") { i++; continue; } if (src[i] === "}") { i++; return o; } throw new SimParseError("expected ',' or '}' in flow mapping", ln); } }
    if (src[i] === "[") { i++; const a = []; ws(); if (src[i] === "]") { i++; return a; }
      for (;;) { a.push(val()); ws(); if (src[i] === ",") { i++; continue; } if (src[i] === "]") { i++; return a; } throw new SimParseError("expected ',' or ']' in flow sequence", ln); } }
    return Parse.yamlScalar(scalar(",}]"));
  };
  const scalar = stops => {
    ws(); let s = "";
    if (src[i] === '"' || src[i] === "'") { const q = src[i]; s += src[i++]; while (i < src.length && src[i] !== q) { if (src[i] === "\\" && q === '"') s += src[i++]; s += src[i++]; } s += src[i++] || ""; return stops === ":" ? Parse.yamlScalar(s) : s; }
    while (i < src.length && !stops.includes(src[i]) && !(stops === ":" && src[i] === ":")) s += src[i++];
    return stops === ":" ? s.trim() : s.trim();
  };
  const v = val(); ws(); if (i < src.length) throw new SimParseError("unexpected characters after flow collection", ln);
  return v;
};
const stripYamlComment = s => { let q = null; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === q) q = null; } else if (c === '"' || c === "'") { if (i === 0 || /[\s:\[{,-]/.test(s[i - 1])) q = c; } else if (c === "#" && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i); } return s; };
Parse.yamlDoc = (text, baseLine = 0) => {
  const raw = text.split("\n");
  const lines = [];
  raw.forEach((l, i) => {
    if (/^\t/.test(l) || /^ *\t/.test(l)) throw new SimParseError("found character '\\t' that cannot start any token (YAML indents with spaces, never tabs)", baseLine + i + 1);
    const c = stripYamlComment(l).replace(/\s+$/, "");
    if (c.trim()) lines.push({ ind: c.match(/^ */)[0].length, s: c.trim(), n: baseLine + i + 1, rawIdx: i });
  });
  let p = 0;
  const keyRe = /^("(?:[^"\\]|\\.)*"|'[^']*'|[^\s"'#][^:]*?)\s*:(?:\s+(.*)|$)/;
  const blockScalar = (style, ind, rawIdx) => {
    const out = []; let j = rawIdx + 1, bi = null;
    while (j < raw.length) { const l = raw[j]; if (l.trim() === "") { out.push(""); j++; continue; } const li = l.match(/^ */)[0].length; if (li <= ind) break; if (bi === null) bi = li; out.push(l.slice(bi)); j++; }
    while (lines[p] && lines[p].rawIdx < j) p++;
    while (out.length && out[out.length - 1] === "") out.pop();
    const keep = style.includes("+"), strip = style.includes("-");
    let s = style[0] === ">" ? out.join("\n").replace(/([^\n])\n(?=[^\n ])/g, "$1 ") : out.join("\n");
    return strip ? s : s + "\n" + (keep ? "" : "");
  };
  const value = (rest, ln, ind, rawIdx) => {
    rest = rest.trim();
    if (rest === "") return undefined;
    if (rest[0] === "|" || rest[0] === ">") return blockScalar(rest, ind, rawIdx);
    if (rest[0] === "{" || rest[0] === "[") return Parse.yamlFlow(rest, ln);
    if (rest[0] === "&" || rest[0] === "*") throw new SimParseError("anchors and aliases are not supported in this simulator", ln);
    if (/^[^"'].*:\s/.test(rest) && !/^https?:/.test(rest)) throw new SimParseError("mapping values are not allowed here (did you forget a newline or a space?)", ln);
    return Parse.yamlScalar(rest);
  };
  const node = ind => {
    const first = lines[p];
    if (!first || first.ind < ind) return null;
    if (first.s === "-" || first.s.startsWith("- ")) return seq(first.ind);
    return map(first.ind);
  };
  const seq = ind => {
    const a = [];
    while (p < lines.length && lines[p].ind === ind && (lines[p].s === "-" || lines[p].s.startsWith("- "))) {
      const L = lines[p], rest = L.s === "-" ? "" : L.s.slice(2);
      if (!rest.trim()) { p++; a.push(node(ind + 1)); continue; }
      if (keyRe.test(rest) && !/^["'].*["']$/.test(rest.trim()) && rest[0] !== "{" && rest[0] !== "[") {
        // "- key: value" starts a mapping whose indent is where "key" begins
        const off = L.s.indexOf(rest.trimStart());
        lines[p] = { ind: L.ind + off, s: rest.trimStart(), n: L.n, rawIdx: L.rawIdx };
        a.push(map(L.ind + off));
      } else { p++; a.push(value(rest, L.n, L.ind, L.rawIdx)); }
    }
    if (p < lines.length && lines[p].ind > ind && !(lines[p].s.startsWith("- ")) ) throw new SimParseError("bad indentation of a sequence entry", lines[p].n);
    return a;
  };
  const map = ind => {
    const o = {};
    while (p < lines.length && lines[p].ind === ind) {
      const L = lines[p];
      if (L.s.startsWith("- ") || L.s === "-") throw new SimParseError("did not find expected key (a list item where a key was expected)", L.n);
      const m = L.s.match(keyRe);
      if (!m) throw new SimParseError(`could not find expected ':' after "${L.s.slice(0, 30)}"`, L.n);
      const k = String(Parse.yamlScalar(m[1]));
      p++;
      let v = value(m[2] || "", L.n, L.ind, L.rawIdx);
      if (v === undefined) {
        const nx = lines[p];
        if (nx && nx.ind > ind) v = node(nx.ind);
        else if (nx && nx.ind === ind && (nx.s.startsWith("- ") || nx.s === "-")) v = seq(ind);
        else v = null;
      }
      if (k in o) throw new SimParseError(`duplicated mapping key "${k}"`, L.n);
      o[k] = v;
    }
    if (p < lines.length && lines[p].ind > ind) throw new SimParseError("bad indentation of a mapping entry", lines[p].n);
    return o;
  };
  if (!lines.length) return null;
  const v = node(lines[0].ind);
  if (p < lines.length) throw new SimParseError("bad indentation (this line is less indented than the block it belongs to)", lines[p].n);
  return v;
};
// Parse a whole file: returns { ok, docs:[...], value: docs[0] } or { ok:false, error, line }
Parse.yaml = text => {
  try {
    const docs = []; let cur = [], start = 0;
    const lines = String(text).split("\n");
    lines.forEach((l, i) => { if (/^---\s*$/.test(l)) { docs.push([cur.join("\n"), start]); cur = []; start = i + 1; } else cur.push(l); });
    docs.push([cur.join("\n"), start]);
    const vals = docs.map(([t, s]) => Parse.yamlDoc(t, s)).filter(v => v != null);
    return { ok: true, docs: vals, value: vals[0] ?? null };
  } catch (e) { if (e instanceof SimParseError) return { ok: false, error: e.message, line: e.line }; throw e; }
};
Parse.toYaml = (v, ind = 0) => {
  const sp = " ".repeat(ind);
  const sc = x => x === null ? "null" : typeof x === "string" ? (/^[\w./:@-][\w ./:@=-]*$/.test(x) && !/^(true|false|null|\d+)$/.test(x) ? x : JSON.stringify(x)) : String(x);
  if (Array.isArray(v)) return v.map(x => x && typeof x === "object" ? sp + "- " + Parse.toYaml(x, ind + 2).trimStart() : sp + "- " + sc(x)).join("\n");
  if (v && typeof v === "object") return Object.entries(v).map(([k, x]) => x && typeof x === "object" && Object.keys(x).length ? `${sp}${k}:\n${Parse.toYaml(x, ind + 2)}` : `${sp}${k}: ${x && typeof x === "object" ? (Array.isArray(x) ? "[]" : "{}") : sc(x)}`).join("\n");
  return sp + sc(v);
};

/* ---------- Dockerfile ---------- */
const DOCKER_INSTR = ["FROM", "RUN", "CMD", "LABEL", "EXPOSE", "ENV", "ADD", "COPY", "ENTRYPOINT", "VOLUME", "USER", "WORKDIR", "ARG", "ONBUILD", "STOPSIGNAL", "HEALTHCHECK", "SHELL"];
Parse.dockerfile = text => {
  const out = []; const lines = String(text).split("\n"); let buf = "", startLn = 0;
  for (let i = 0; i < lines.length; i++) {
    let l = lines[i];
    if (!buf && (/^\s*#/.test(l) || !l.trim())) continue;
    if (!buf) startLn = i + 1;
    if (/\\\s*$/.test(l)) { buf += l.replace(/\\\s*$/, " "); continue; }
    buf += l; const s = buf.trim(); buf = "";
    const m = s.match(/^(\w+)\s*(.*)$/);
    if (!m) return { ok: false, error: `dockerfile parse error on line ${startLn}: unknown instruction: ${s.split(/\s/)[0]}`, line: startLn };
    const ins = m[1].toUpperCase();
    if (!DOCKER_INSTR.includes(ins)) return { ok: false, error: `dockerfile parse error on line ${startLn}: unknown instruction: ${m[1]}`, line: startLn };
    let args = m[2].trim(), json = null;
    if (/^\[/.test(args)) { try { json = JSON.parse(args); } catch (e) { if (["CMD", "ENTRYPOINT", "RUN"].includes(ins)) json = null; } }
    out.push({ ins, args, json, line: startLn });
  }
  if (!out.length || out[0].ins !== "FROM" && out[0].ins !== "ARG") return { ok: false, error: "failed to solve: no build stage in current context (the first instruction must be FROM)", line: 1 };
  return { ok: true, value: out };
};

/* ---------- nginx ---------- */
const NGINX_DIRECTIVES = new Set(["user", "worker_processes", "pid", "include", "events", "worker_connections", "http", "server", "listen", "server_name", "location", "proxy_pass", "proxy_set_header", "proxy_http_version", "proxy_read_timeout", "proxy_connect_timeout", "proxy_next_upstream", "proxy_next_upstream_tries", "root", "index", "try_files", "return", "rewrite", "upstream", "access_log", "error_log", "ssl_certificate", "ssl_certificate_key", "ssl_protocols", "sendfile", "keepalive_timeout", "gzip", "default_type", "types", "add_header", "client_max_body_size", "least_conn", "ip_hash", "keepalive", "resolver", "charset", "error_page", "autoindex", "alias", "deny", "allow", "stub_status", "zone", "server_tokens", "tcp_nopush", "types_hash_max_size", "ssl_prefer_server_ciphers", "random", "hash"]);
Parse.nginx = (text, file = "/etc/nginx/nginx.conf") => {
  const toks = []; let i = 0, ln = 1; const s = String(text);
  while (i < s.length) {
    const c = s[i];
    if (c === "\n") { ln++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === "#") { while (i < s.length && s[i] !== "\n") i++; continue; }
    if (c === "{" || c === "}" || c === ";") { toks.push({ v: c, ln, op: true }); i++; continue; }
    if (c === '"' || c === "'") { let j = i + 1, v = ""; while (j < s.length && s[j] !== c) { if (s[j] === "\n") ln++; v += s[j++]; } toks.push({ v, ln }); i = j + 1; continue; }
    let v = ""; while (i < s.length && !/[\s{};]/.test(s[i])) v += s[i++];
    toks.push({ v, ln });
  }
  let p = 0;
  const err = (m, l) => { throw new SimParseError(`nginx: [emerg] ${m} in ${file}:${l}`, l); };
  const block = (depth) => {
    const items = [];
    while (p < toks.length) {
      const t = toks[p];
      if (t.v === "}" && t.op) { if (!depth) err('unexpected "}"', t.ln); p++; return items; }
      if (t.op) err(`unexpected "${t.v}"`, t.ln);
      const name = t.v, args = [], line = t.ln; p++;
      while (p < toks.length && !toks[p].op) args.push(toks[p++].v);
      const end = toks[p];
      if (!end) err(`unexpected end of file, expecting ";" or "}"`, line);
      if (!NGINX_DIRECTIVES.has(name)) err(`unknown directive "${name}"`, line);
      if (end.v === ";") { p++; items.push({ name, args, line }); }
      else if (end.v === "{") { p++; items.push({ name, args, line, block: block(depth + 1) }); }
      else err(`directive "${name}" is not terminated by ";"`, line);
    }
    if (depth) err('unexpected end of file, expecting "}"', ln);
    return items;
  };
  try { return { ok: true, value: block(0) }; } catch (e) { if (e instanceof SimParseError) return { ok: false, error: e.message, line: e.line }; throw e; }
};

/* ---------- Caddyfile ---------- */
const CADDY_DIRECTIVES = new Set(["reverse_proxy", "root", "file_server", "encode", "tls", "respond", "log", "header", "redir", "handle", "handle_path", "route", "basicauth", "rewrite", "uri", "php_fastcgi", "import", "request_body", "templates", "bind", "metrics"]);
Parse.caddy = text => {
  const lines = String(text).split("\n"); const sites = []; let global = {}; let i = 0;
  const err = (m, l) => { throw new SimParseError(`Error: adapting config using caddyfile: ${m}, at Caddyfile:${l}`, l); };
  const toks = l => (l.match(/"[^"]*"|\S+/g) || []).map(x => x.replace(/^"|"$/g, ""));
  const body = (startLn) => { // reads directive lines until matching }
    const ds = [];
    while (i < lines.length) {
      const raw = lines[i].replace(/#.*$/, "").trim(); const ln = i + 1; i++;
      if (!raw) continue;
      if (raw === "}") return ds;
      const t = toks(raw);
      if (t[t.length - 1] === "{") { t.pop(); ds.push({ name: t[0], args: t.slice(1), line: ln, block: body(ln) }); }
      else ds.push({ name: t[0], args: t.slice(1), line: ln });
    }
    err("unexpected EOF (missing closing brace?)", startLn);
  };
  try {
    while (i < lines.length) {
      const raw = lines[i].replace(/#.*$/, "").trim(); const ln = i + 1; i++;
      if (!raw) continue;
      if (raw === "{") { const g = body(ln); g.forEach(d => (global[d.name] = d.args.join(" "))); continue; }
      const one = raw.match(/^(.+?)\s*\{\s*(.+)\s*\}$/);
      if (one) { sites.push({ addrs: one[1].split(/[\s,]+/).filter(Boolean), line: ln, ds: [{ name: toks(one[2])[0], args: toks(one[2]).slice(1), line: ln }] }); continue; }
      if (raw.endsWith("{")) { const addrs = raw.slice(0, -1).split(/[\s,]+/).filter(Boolean); sites.push({ addrs, line: ln, ds: body(ln) }); continue; }
      if (raw === "}") err("unexpected '}'", ln);
      // single-site file without braces: first line is the address, the rest are directives
      if (!sites.length && i === ln) { const ds = []; let j = i; for (; j < lines.length; j++) { const r = lines[j].replace(/#.*$/, "").trim(); if (r) { const t = toks(r); ds.push({ name: t[0], args: t.slice(1), line: j + 1 }); } } sites.push({ addrs: raw.split(/[\s,]+/), line: ln, ds }); i = lines.length; continue; }
      err(`unrecognized line "${raw}"`, ln);
    }
    for (const s of sites) for (const d of s.ds) if (!CADDY_DIRECTIVES.has(d.name)) err(`unrecognized directive: ${d.name}`, d.line);
    return { ok: true, value: { global, sites } };
  } catch (e) { if (e instanceof SimParseError) return { ok: false, error: e.message, line: e.line }; throw e; }
};

/* ---------- sshd_config ---------- */
const SSHD_KEYS = ["port", "listenaddress", "permitrootlogin", "passwordauthentication", "pubkeyauthentication", "kbdinteractiveauthentication", "challengeresponseauthentication", "usepam", "x11forwarding", "printmotd", "acceptenv", "subsystem", "include", "allowusers", "allowgroups", "denyusers", "maxauthtries", "permitemptypasswords", "clientaliveinterval", "clientalivecountmax", "authorizedkeysfile", "hostkey", "logingracetime", "match", "protocol", "loglevel", "usedns", "maxsessions", "allowtcpforwarding"];
Parse.sshd = text => {
  const cfg = {}; const bad = [];
  String(text).split("\n").forEach((l, i) => {
    const s = l.replace(/#.*$/, "").trim(); if (!s) return;
    const m = s.match(/^(\S+)\s*[ =]\s*(.*)$/); if (!m) { bad.push(i + 1); return; }
    const k = m[1].toLowerCase();
    if (!SSHD_KEYS.includes(k)) { bad.push({ line: i + 1, key: m[1] }); return; }
    if (!(k in cfg)) cfg[k] = m[2].trim(); // sshd uses the first value it sees
  });
  if (bad.length) { const b = bad[0]; return { ok: false, error: `/etc/ssh/sshd_config: line ${b.line || b}: Bad configuration option: ${b.key || "?"}\n/etc/ssh/sshd_config: terminating, ${bad.length} bad configuration options`, line: b.line || b }; }
  return { ok: true, value: cfg };
};

/* ---------- INI (systemd units, Ansible inventory) ---------- */
Parse.ini = text => {
  const out = {}; let sec = "";
  String(text).split("\n").forEach(l => {
    const s = l.replace(/^\s*[#;].*$/, "").trim(); if (!s) return;
    const m = s.match(/^\[(.+)\]$/); if (m) { sec = m[1]; out[sec] = out[sec] || { _keys: [], _lines: [] }; return; }
    out[sec] = out[sec] || { _keys: [], _lines: [] };
    const kv = s.match(/^([^=\s]+)\s*=\s*(.*)$/);
    if (kv) { out[sec]._keys.push([kv[1], kv[2]]); if (!(kv[1] in out[sec])) out[sec][kv[1]] = kv[2]; }
    out[sec]._lines.push(s);
  });
  return out;
};
Parse.unit = text => {
  const ini = Parse.ini(text);
  const svc = ini.Service, errs = [];
  if (!svc) errs.push("Service section is missing");
  if (svc && !svc.ExecStart) errs.push("Service has no ExecStart=, ExecStop=, or SuccessAction=. Refusing.");
  if (svc && svc.ExecStart && !svc.ExecStart.startsWith("/")) errs.push(`Neither a valid executable name nor an absolute path: ${svc.ExecStart.split(" ")[0]}`);
  const env = {};
  (svc?._keys || []).filter(([k]) => k === "Environment").forEach(([, v]) => (v.match(/"[^"]*"|\S+/g) || []).forEach(p => { p = p.replace(/^"|"$/g, ""); const i = p.indexOf("="); if (i > 0) env[p.slice(0, i)] = p.slice(i + 1); }));
  return { ok: !errs.length, error: errs[0], value: { unit: ini.Unit || {}, service: svc || {}, install: ini.Install || {}, env } };
};
Parse.inventory = text => {
  const groups = {}, vars = {}; let sec = "ungrouped";
  String(text).split("\n").forEach(l => {
    const s = l.replace(/[#;].*$/, "").trim(); if (!s) return;
    const m = s.match(/^\[(.+)\]$/); if (m) { sec = m[1]; if (!sec.endsWith(":vars")) groups[sec] = groups[sec] || []; return; }
    if (sec.endsWith(":vars")) { const kv = s.match(/^(\S+)\s*=\s*(.*)$/); if (kv) (vars[sec.slice(0, -5)] = vars[sec.slice(0, -5)] || {})[kv[1]] = kv[2]; return; }
    const [name, ...rest] = s.split(/\s+/); const hv = {};
    rest.forEach(r => { const i = r.indexOf("="); if (i > 0) hv[r.slice(0, i)] = r.slice(i + 1); });
    (groups[sec] = groups[sec] || []).push({ name, vars: hv });
  });
  return { groups, vars };
};

/* ---------- HCL (Terraform subset) ----------
   Supports blocks with labels, attributes, strings with ${} interpolation, numbers, bools, lists, maps,
   references (var.x, aws_instance.web[0].id, count.index), and simple function calls. Values that depend on
   other things are kept as expression nodes and evaluated later by the Terraform simulator. */
Parse.hcl = (text, file = "main.tf") => {
  const s = String(text); let i = 0, ln = 1;
  const err = m => { throw new SimParseError(`Error: ${m}\n\n  on ${file} line ${ln}`, ln); };
  const ws = (nl = true) => { for (;;) { const c = s[i]; if (c === "\n") { if (!nl) return; ln++; i++; } else if (c === " " || c === "\t" || c === "\r") i++; else if (c === "#" || (c === "/" && s[i + 1] === "/")) { while (i < s.length && s[i] !== "\n") i++; } else if (c === "/" && s[i + 1] === "*") { i += 2; while (i < s.length && !(s[i] === "*" && s[i + 1] === "/")) { if (s[i] === "\n") ln++; i++; } i += 2; } else return; } };
  const ident = () => { let v = ""; while (i < s.length && /[\w-]/.test(s[i])) v += s[i++]; return v; };
  const str = () => {
    i++; const parts = []; let cur = "";
    while (i < s.length && s[i] !== '"') {
      if (s[i] === "\n") err("Unterminated string literal");
      if (s[i] === "\\") { const n = s[i + 1]; cur += n === "n" ? "\n" : n === "t" ? "\t" : n; i += 2; continue; }
      if (s[i] === "$" && s[i + 1] === "{") { if (cur) parts.push(cur); cur = ""; i += 2; ws(); parts.push(expr()); ws(); if (s[i] !== "}") err("Expected a closing brace in the template"); i++; continue; }
      cur += s[i++];
    }
    if (s[i] !== '"') err("Unterminated string literal");
    i++; if (cur || !parts.length) parts.push(cur);
    return parts.length === 1 && typeof parts[0] === "string" ? parts[0] : { tpl: parts };
  };
  const heredoc = () => { i += 2; if (s[i] === "-") i++; const tag = ident(); const end = s.indexOf("\n" + tag, i); const nl2 = s.indexOf("\n", i); if (end < 0) err("Unterminated heredoc"); let body = s.slice(nl2 + 1, end + 1); const lines = body.split("\n"); const minInd = Math.min(...lines.filter(l => l.trim()).map(l => l.match(/^\s*/)[0].length)); body = lines.map(l => l.slice(minInd)).join("\n"); ln += s.slice(i, end + tag.length + 1).split("\n").length - 1; i = end + 1 + tag.length + (s[end + 1] === " " ? 0 : 0); while (s[i] === " " ) i++; i = s.indexOf(tag, end) + tag.length; return body; };
  const primary = () => {
    ws();
    const c = s[i];
    if (c === '"') return str();
    if (c === "<" && s[i + 1] === "<") return heredoc();
    if (c === "[") { i++; const a = []; ws(); while (s[i] !== "]") { if (i >= s.length) err("Unterminated list"); a.push(expr()); ws(); if (s[i] === ",") { i++; ws(); } else if (s[i] !== "]") err("Missing item separator in list (expected a comma)"); } i++; return a; }
    if (c === "{") { i++; const o = {}; ws(); while (s[i] !== "}") { if (i >= s.length) err("Unterminated object"); const k = s[i] === '"' ? str() : ident(); if (!k) err(`Invalid character "${s[i]}" in object key`); ws(); if (s[i] !== "=" && s[i] !== ":") err("Missing key/value separator (expected = or :)"); i++; o[k] = expr(); ws(); if (s[i] === ",") { i++; } ws(); } i++; return o; }
    if (c === "(") { i++; const e = expr(); ws(); if (s[i] !== ")") err("Missing closing parenthesis"); i++; return e; }
    if (/[-\d]/.test(c) && /[\d]/.test(s[c === "-" ? i + 1 : i])) { let v = s[i++]; while (/[\d.]/.test(s[i])) v += s[i++]; return Number(v); }
    if (/[A-Za-z_]/.test(c)) {
      let path = ident();
      if (path === "true") return true; if (path === "false") return false; if (path === "null") return null;
      ws(false);
      if (s[i] === "(") { i++; const args = []; ws(); while (s[i] !== ")") { args.push(expr()); ws(); if (s[i] === ",") { i++; ws(); } else if (s[i] !== ")") err("Missing argument separator (expected a comma)"); } i++; return { fn: path, args }; }
      for (;;) {
        if (s[i] === "." && /[A-Za-z_*]/.test(s[i + 1])) { i++; if (s[i] === "*") { i++; path += ".*"; } else path += "." + ident(); }
        else if (s[i] === "[" && s[i + 1] === "*" && s[i + 2] === "]") { i += 3; path += "[*]"; }
        else if (s[i] === "[") { i++; ws(); const ix = expr(); ws(); if (s[i] !== "]") err("Missing close bracket on index"); i++; path += typeof ix === "number" ? `[${ix}]` : ix && ix.ref ? `[${ix.ref}]` : `["${ix}"]`; }
        else break;
      }
      return { ref: path };
    }
    err(`Invalid expression: unexpected "${c === undefined ? "end of file" : c}"`);
  };
  const expr = () => {
    let l = primary(); ws(false);
    while (/^(==|!=|>=|<=|&&|\|\||[+\-*/%<>])/.test(s.slice(i, i + 2)) && !(s[i] === "/" && (s[i + 1] === "/" || s[i + 1] === "*"))) {
      const op = s.slice(i, i + 2).match(/^(==|!=|>=|<=|&&|\|\||[+\-*/%<>])/)[0]; i += op.length; const r = primary(); l = { op, l, r }; ws(false);
    }
    if (s[i] === "?") { i++; const a = expr(); ws(); if (s[i] !== ":") err("Missing false expression in conditional"); i++; const b = expr(); return { cond: l, a, b }; }
    return l;
  };
  const body = (top) => {
    const items = [];
    for (;;) {
      ws();
      if (i >= s.length) { if (!top) err("Unclosed configuration block (missing a closing brace)"); return items; }
      if (s[i] === "}") { if (top) err("Unexpected closing brace"); i++; return items; }
      const line = ln, name = ident();
      if (!name) err(`Argument or block definition required (unexpected "${s[i]}")`);
      ws(false);
      if (s[i] === "=") { i++; ws(false); const v = expr(); items.push({ attr: name, v, line }); ws(false); if (s[i] && s[i] !== "\n" && s[i] !== "}" && s[i] !== "#") err("Missing newline after argument"); continue; }
      const labels = [];
      while (s[i] === '"') { const l = str(); labels.push(typeof l === "string" ? l : ""); ws(false); }
      if (s[i] !== "{") err(`An argument or block definition is required here. To set an argument, use the equals sign "=" (after "${name}")`);
      i++; items.push({ block: name, labels, body: body(false), line });
    }
  };
  try { return { ok: true, value: body(true) }; } catch (e) { if (e instanceof SimParseError) return { ok: false, error: e.message, line: e.line }; throw e; }
};
// Pretty-print HCL items back (terraform fmt)
Parse.hclFmt = text => {
  const out = []; let depth = 0;
  for (let raw of String(text).split("\n")) {
    let l = raw.trim();
    if (l.startsWith("}") || l.startsWith("]")) depth = Math.max(0, depth - 1);
    l = l.replace(/^([\w-]+)\s*=\s*/, "$1 = ");
    out.push(l ? "  ".repeat(depth) + l : "");
    if (/[{[]\s*$/.test(l)) depth++;
  }
  // align = within consecutive attribute runs
  const res = []; let run = [];
  const flush = () => { const wmax = Math.max(...run.map(r => r.k.length)); run.forEach(r => res.push(r.ind + r.k.padEnd(wmax) + " = " + r.v)); run = []; };
  for (const l of out) { const m = l.match(/^(\s*)([\w-]+) = (.*)$/); if (m && !/[{[]\s*$/.test(m[3])) run.push({ ind: m[1], k: m[2], v: m[3] }); else { if (run.length) flush(); res.push(l); } }
  if (run.length) flush();
  return res.join("\n").replace(/\n{3,}/g, "\n\n");
};
