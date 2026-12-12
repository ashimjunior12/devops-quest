/* ===================== Academy: VS Code-style editor (`code .`) =====================
   Explorer, tabs, syntax highlighting, schema-aware IntelliSense (Kubernetes, Compose, GitHub Actions,
   Ansible, Prometheus rules, Dockerfile, nginx, Caddy, systemd, sshd, logrotate, Terraform), snippets,
   a Problems panel from the simulator's parsers, Ctrl+P quick open and a status bar. No dependencies:
   a transparent textarea sits on top of highlighted text, so typing, undo and selection stay native. */
window.AcCode = (() => {
  const CI = window.CodeIntel;
  const E = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const LH = 20, PADX = 14, PADY = 10;
  const LANGS = { k8s: "Kubernetes YAML", compose: "Docker Compose", gha: "GitHub Actions", ansible: "Ansible", prom: "Prometheus rules", kindcfg: "kind config", yaml: "YAML", dockerfile: "Dockerfile", hcl: "Terraform", nginx: "nginx", caddy: "Caddyfile", unit: "systemd unit", sshd: "sshd_config", logrotate: "logrotate", ini: "INI", shell: "Shell script", json: "JSON", text: "Plain text", markdown: "Markdown" };

  /* ---------- language detection ---------- */
  const langOf = (path, text) => {
    const b = path.split("/").pop();
    if (/Dockerfile/.test(b)) return "dockerfile";
    if (/\.tf$/.test(b)) return "hcl";
    if (/Caddyfile/.test(b)) return "caddy";
    if (/\.service$|\.timer$/.test(b)) return "unit";
    if (/sshd_config/.test(path)) return "sshd";
    if (/logrotate/.test(path)) return "logrotate";
    if (/nginx|sites-(available|enabled)|conf\.d/.test(path) || /\.conf$/.test(b) && /server\s*\{/.test(text)) return "nginx";
    if (/\.sh$/.test(b) || /^#!.*sh/.test(text)) return "shell";
    if (/\.json$/.test(b)) return "json";
    if (/\.md$/.test(b)) return "markdown";
    if (/inventory|\.ini$/.test(b)) return "ini";
    if (/\.ya?ml$/.test(b)) {
      if (/\.github\/workflows\//.test(path) || /^jobs:/m.test(text) && /^on:/m.test(text)) return "gha";
      if (/^(docker-)?compose\.ya?ml$/.test(b) || /^services:/m.test(text)) return "compose";
      if (/kind\.x-k8s\.io/.test(text) || /^kind\.ya?ml$/.test(b)) return "kindcfg";
      if (/^groups:/m.test(text) || /(alerts?|rules)\.ya?ml$/.test(b)) return "prom";
      if (/(playbook|site)\.ya?ml$/.test(b) || /^- (name|hosts):/m.test(text) && /hosts:/.test(text)) return "ansible";
      if (/^(apiVersion|kind):/m.test(text) || /k8s|kube|manifests|helm|chart/.test(path) || !text.trim()) return "k8s";
      return "yaml";
    }
    return "text";
  };
  const isYaml = l => ["k8s", "compose", "gha", "ansible", "prom", "kindcfg", "yaml"].includes(l);

  /* ---------- syntax highlighting (per line, small state for YAML block scalars) ---------- */
  const span = (c, t) => `<span class="t-${c}">${E(t)}</span>`;
  const tokens = (line, rules) => { let out = "", rest = line; outer: while (rest.length) { for (const [re, c] of rules) { const m = rest.match(re); if (m && m[0].length) { out += c ? span(c, m[0]) : E(m[0]); rest = rest.slice(m[0].length); continue outer; } } out += E(rest[0]); rest = rest.slice(1); } return out; };
  const STR = [[/^"(?:[^"\\]|\\.)*"?/, "str"], [/^'[^']*'?/, "str"]];
  const yamlValue = v => tokens(v, [[/^\s+/, null], [/^#.*/, "com"], ...STR, [/^(true|false|null|yes|no|on|off)\b(?=\s|$|,|\])/i, "bool"], [/^-?\d+(\.\d+)?(?=\s|$|,|\]|[a-zA-Z]*$)[a-zA-Z]*/, "num"], [/^[|>][-+]?\s*$/, "op"], [/^[&*][\w-]+/, "anchor"], [/^[[\]{},]/, "punc"], [/^\$\{\{[^}]*\}\}/, "var"], [/^\$\{?\w+\}?/, "var"], [/^[^\s#,\]}]+/, "val"]]);
  const hlLine = {
    yaml(line, st) {
      if (st.block !== null && (line.trim() === "" || line.match(/^\s*/)[0].length > st.block)) return span("str", line);
      st.block = null;
      if (/^\s*#/.test(line)) return span("com", line);
      if (/^(---|\.\.\.)\s*$/.test(line)) return span("op", line);
      const m = line.match(/^(\s*)((?:-\s+)*)(.*)$/); let out = E(m[1]) + (m[2] ? span("punc", m[2]) : ""); const rest = m[3];
      const k = rest.match(/^("[^"]*"|'[^']*'|[^\s:#][^:#]*?)(\s*:)(?=\s|$)(.*)$/);
      if (k) { out += span("key", k[1]) + span("punc", k[2]); if (/^\s*[|>][-+]?\s*$/.test(k[3])) st.block = m[1].length + m[2].length; out += yamlValue(k[3]); return out; }
      return out + yamlValue(rest);
    },
    dockerfile: line => /^\s*#/.test(line) ? span("com", line) : tokens(line, [[/^\s*(FROM|RUN|COPY|ADD|WORKDIR|ENV|ARG|EXPOSE|USER|CMD|ENTRYPOINT|HEALTHCHECK|LABEL|VOLUME|SHELL|ONBUILD|STOPSIGNAL)\b/i, "kw"], [/^\s+/, null], [/^--[\w-]+(=\S+)?/, "attr"], ...STR, [/^\$\{?\w+\}?/, "var"], [/^\bAS\b/i, "kw"], [/^\d+\b/, "num"], [/^[[\],]/, "punc"], [/^[^\s"'$[\],]+/, null]]),
    hcl: line => tokens(line, [[/^\s*(#|\/\/).*/, "com"], [/^\s+/, null], [/^(resource|data|variable|output|provider|module|locals|terraform|backend|required_providers|dynamic|for_each|count)\b/, "kw"], [/^"(?:[^"\\]|\\.)*"?/, "str"], [/^(true|false|null)\b/, "bool"], [/^\d+(\.\d+)?\b/, "num"], [/^[\w-]+(?=\s*=)/, "attr"], [/^(var|local|module|data|each|count|path)\.[\w.[\]*-]+/, "var"], [/^[{}[\]()=,.]/, "punc"], [/^[\w-]+/, null]]),
    nginx: line => tokens(line, [[/^\s*#.*/, "com"], [/^\s+/, null], [/^[a-z_]+(?=\s|;|$)/, "kw"], ...STR, [/^\$\w+/, "var"], [/^\d+[smhkKmMgG]?\b/, "num"], [/^[{};]/, "punc"], [/^[^\s;{}"'$]+/, null]]),
    caddy: line => tokens(line, [[/^\s*#.*/, "com"], [/^\s+/, null], [/^(reverse_proxy|respond|file_server|root|encode|header|tls|log|redir|handle_path|handle|route|basicauth|import|php_fastcgi)\b/, "kw"], ...STR, [/^\{[^}]*\}/, "var"], [/^\d+\b/, "num"], [/^[{}]/, "punc"], [/^[^\s{}"']+/, null]]),
    ini: line => /^\s*[#;]/.test(line) ? span("com", line) : /^\s*\[.*\]\s*$/.test(line) ? span("kw", line) : tokens(line, [[/^\s*[\w.-]+(?=\s*=)/, "attr"], [/^\s*=\s*/, "punc"], [/^.+/, "val"]]),
    sshd: line => /^\s*#/.test(line) ? span("com", line) : tokens(line, [[/^\s*\w+/, "attr"], [/^\s+/, null], [/^(yes|no|prohibit-password)\b/, "bool"], [/^\d+\b/, "num"], [/^.+/, "val"]]),
    logrotate: line => /^\s*#/.test(line) ? span("com", line) : tokens(line, [[/^\s+/, null], [/^(daily|weekly|monthly|rotate|size|compress|delaycompress|missingok|notifempty|copytruncate|create|postrotate|endscript|sharedscripts|dateext)\b/, "kw"], [/^\d+[kMG]?\b/, "num"], [/^[{}]/, "punc"], [/^[^\s{}]+/, null]]),
    shell: line => tokens(line, [[/^\s*#.*/, "com"], [/^\s+/, null], [/^(if|then|else|elif|fi|for|in|do|done|while|until|case|esac|function|return|exit|set|local|export)\b/, "kw"], ...STR, [/^\$\{?[\w@#?*]+\}?/, "var"], [/^\d+\b/, "num"], [/^(&&|\|\||[|;<>()[\]])/, "punc"], [/^[^\s"'$|;&<>()[\]]+/, null]]),
    json: line => tokens(line, [[/^\s+/, null], [/^"(?:[^"\\]|\\.)*"(?=\s*:)/, "key"], [/^"(?:[^"\\]|\\.)*"?/, "str"], [/^(true|false|null)\b/, "bool"], [/^-?\d+(\.\d+)?/, "num"], [/^[{}[\]:,]/, "punc"]]),
    markdown: line => /^#{1,6}\s/.test(line) ? span("kw", line) : /^\s*[-*]\s/.test(line) ? span("punc", line.match(/^\s*[-*]\s/)[0]) + E(line.replace(/^\s*[-*]\s/, "")) : E(line)
  };
  hlLine.unit = hlLine.ini;
  const highlight = (lang, text, errLines) => {
    const fn = isYaml(lang) ? hlLine.yaml : hlLine[lang]; const st = { block: null };
    return text.split("\n").map((l, i) => `<div class="cx-l${errLines.has(i + 1) ? " err" : ""}">${(fn ? fn(l, st) : E(l)) || " "}</div>`).join("");
  };

  /* ---------- IntelliSense ---------- */
  const yamlRoot = (lang, docText) => {
    if (lang === "compose") return CI.compose; if (lang === "gha") return CI.gha; if (lang === "ansible") return CI.ansible; if (lang === "prom") return CI.promRules; if (lang === "kindcfg") return CI.kindCluster;
    if (lang === "k8s") { const kind = (docText.match(/^kind:\s*(\w+)/m) || [])[1]; return { o: { ...CI.k8sTop, ...(CI.k8sSpec[kind] ? { spec: CI.k8sSpec[kind] } : {}), ...(CI.k8sExtra[kind] || {}) } }; }
    return null;
  };
  const parseL = l => { const m = l.match(/^(\s*)((?:-\s+)*)(.*)$/); const dashes = (m[2].match(/-/g) || []).length; return { ind: m[1].length, dashes, dashCol: m[1].length + Math.max(0, m[2].length - (m[2].match(/-\s+$/) || [""])[0].length), keyCol: m[1].length + m[2].length, rest: m[3], key: (m[3].match(/^("[^"]*"|'[^']*'|[^\s:#][^:#]*?)\s*:(?=\s|$)/) || [])[1] }; };
  // where is the cursor in the YAML tree? returns { path, col, siblings }
  const yamlPath = (lines, L, col) => {
    let start = 0; for (let i = L; i >= 0; i--) if (/^---\s*$/.test(lines[i])) { start = i + 1; break; }
    const path = []; let cur = col; const sib = new Set();
    const here = parseL(lines[L].slice(0, col));
    if (here.dashes) { path.unshift("[]"); cur = here.ind + 2 * (here.dashes - 1); }
    for (let i = L - 1; i >= start; i--) {
      const l = lines[i]; if (!l.trim() || /^\s*#/.test(l)) continue;
      const p = parseL(l);
      if (p.keyCol === cur && p.key) { sib.add(p.key.replace(/^["']|["']$/g, "")); if (p.dashes) { path.unshift("[]"); cur = p.ind + 2 * (p.dashes - 1); } continue; }
      if (p.keyCol < cur || (p.dashes && p.ind + 2 * (p.dashes - 1) < cur && p.keyCol > cur)) {
        if (p.keyCol < cur && p.key) { path.unshift(p.key.replace(/^["']|["']$/g, "")); cur = p.keyCol; if (p.dashes) { path.unshift("[]"); cur = p.ind + 2 * (p.dashes - 1); } }
        else if (p.keyCol < cur && !p.key && p.dashes) { cur = p.ind + 2 * (p.dashes - 1); }
      }
      if (cur === 0 && !p.dashes && p.keyCol === 0 && p.key && path.length && path[0] === p.key) break;
    }
    // siblings below the cursor at the same column
    for (let i = L + 1; i < lines.length; i++) { const l = lines[i]; if (/^---\s*$/.test(l)) break; if (!l.trim()) continue; const p = parseL(l); if (p.keyCol < col && !(p.keyCol === col)) break; if (p.keyCol === col && p.key && !p.dashes) sib.add(p.key); }
    return { path, siblings: sib, docStart: start };
  };
  const walk = (root, path) => { let n = root; for (const k of path) { if (!n) return null; if (k === "[]") { n = n.a || null; continue; } n = (n.o && n.o[k]) || n.m || null; } return n; };
  const snippetsFor = lang => (CI.snippets[lang === "kindcfg" ? "k8s" : lang] || []).concat(lang === "yaml" ? [...CI.snippets.k8s, ...CI.snippets.compose, ...CI.snippets.gha] : []);
  const kw = (label, doc, insert, kind = "key", values) => ({ label, doc, insert: insert ?? label, kind, values });
  const complete = (lang, text, pos, force) => {
    const before = text.slice(0, pos), L = before.split("\n").length - 1, lines = text.split("\n"), lineBefore = before.slice(before.lastIndexOf("\n") + 1), col = lineBefore.length;
    const word = (lineBefore.match(/[\w.\-/@]*$/) || [""])[0];
    const out = []; let from = pos - word.length;
    if (isYaml(lang)) {
      const docText = (() => { let s = 0, e = lines.length; for (let i = L; i >= 0; i--) if (/^---\s*$/.test(lines[i])) { s = i + 1; break; } for (let i = L + 1; i < lines.length; i++) if (/^---\s*$/.test(lines[i])) { e = i; break; } return lines.slice(s, e).join("\n"); })();
      const root = yamlRoot(lang, docText);
      const vm = lineBefore.match(/^(\s*)((?:-\s+)*)("[^"]*"|[^\s:#][^:#]*?)\s*:\s+(\S*)$/);
      if (vm) {
        if (!root) return null; const keyCol = vm[1].length + vm[2].length; const P = yamlPath(lines, L, keyCol); const parent = walk(root, P.path); const node = parent && ((parent.o && parent.o[vm[3]]) || parent.m);
        if (!node || !node.v) return null; from = pos - vm[4].length;
        node.v.forEach(v => out.push(kw(v, node.d, v, "value")));
        return { from, items: rank(out, vm[4]), path: [...P.path, vm[3]] };
      }
      const km = lineBefore.match(/^(\s*)((?:-\s+)*)([\w.\-/"]*)$/);
      if (!km) return null;
      if (!word && !force && !/-\s$/.test(lineBefore)) return null;
      const keyCol = km[1].length + km[2].length;
      if (root) {
        const P = yamlPath(lines, L, keyCol); const node = walk(root, P.path);
        if (node && node.o) Object.entries(node.o).forEach(([k, n]) => { if (P.siblings.has(k)) return; const ind = " ".repeat(keyCol + 2); const ins = n.o || n.m ? `${k}:\n${ind}` : n.a ? `${k}:\n${ind}- ` : `${k}: `; out.push(kw(k, n.d, ins, "key", n.v)); });
        if (keyCol === 0 && P.path.length === 0) snippetsFor(lang).forEach(([n, d, body]) => out.push({ label: n, doc: d, insert: body, kind: "snippet", preview: body }));
        return { from, items: rank(out, word), path: P.path };
      }
      if (keyCol === 0) snippetsFor(lang).forEach(([n, d, body]) => out.push({ label: n, doc: d, insert: body, kind: "snippet", preview: body }));
      return out.length ? { from, items: rank(out, word), path: [] } : null;
    }
    const atStart = /^\s*[\w-]*$/.test(lineBefore);
    if (lang === "dockerfile") {
      if (atStart) { CI.lineKeys.dockerfile.forEach(([k, d]) => out.push(kw(k, d, k + " ", "keyword"))); if (/^\s*$/.test(lineBefore.replace(/\w*$/, "")) && L === 0 || !text.trim()) snippetsFor("dockerfile").forEach(([n, d, b]) => out.push({ label: n, doc: d, insert: b, kind: "snippet", preview: b })); }
      else if (/^\s*FROM\s+\S*$/i.test(lineBefore)) ["node:22-alpine", "node:22-slim", "gcr.io/distroless/nodejs22-debian12", "alpine:3.20", "postgres:16-alpine", "nginx:1.27-alpine", "caddy:2", "redis:7-alpine", "python:3.12-slim"].forEach(v => out.push(kw(v, "Base image.", v, "value")));
      else if (/^\s*USER\s+\S*$/i.test(lineBefore)) ["node", "nonroot", "nobody", "1000"].forEach(v => out.push(kw(v, "Run as a non-root user.", v, "value")));
    } else if (lang === "nginx" || lang === "caddy" || lang === "logrotate") {
      if (atStart && (word || force)) { CI.lineKeys[lang].forEach(([k, d]) => out.push(kw(k, d, k + " ", "keyword"))); snippetsFor(lang).forEach(([n, d, b]) => out.push({ label: n, doc: d, insert: b, kind: "snippet", preview: b })); }
    } else if (lang === "sshd") {
      const vm = lineBefore.match(/^\s*(\w+)\s+(\S*)$/);
      if (vm) { const e = CI.lineKeys.sshd.find(k => k[0].toLowerCase() === vm[1].toLowerCase()); if (e && e[2]) { from = pos - vm[2].length; e[2].forEach(v => out.push(kw(v, e[1], v, "value"))); return { from, items: rank(out, vm[2]) }; } }
      else if (atStart && (word || force)) CI.lineKeys.sshd.forEach(([k, d]) => out.push(kw(k, d, k + " ", "keyword")));
    } else if (lang === "unit" || lang === "ini") {
      if (/^\s*\[\w*$/.test(lineBefore)) { from = pos - word.length; Object.keys(CI.unitKeys).forEach(s => out.push(kw(s, `[${s}] section`, s + "]", "keyword"))); }
      else { let sec = null; for (let i = L; i >= 0; i--) { const m = lines[i].match(/^\s*\[(\w+)\]/); if (m) { sec = m[1]; break; } }
        const vm = lineBefore.match(/^\s*(\w+)=(\S*)$/);
        if (vm && sec && CI.unitKeys[sec]) { const e = CI.unitKeys[sec].find(k => k[0] === vm[1]); if (e && e[2]) { from = pos - vm[2].length; e[2].forEach(v => out.push(kw(v, e[1], v, "value"))); return { from, items: rank(out, vm[2]) }; } }
        else if (atStart && sec && CI.unitKeys[sec] && (word || force)) CI.unitKeys[sec].forEach(([k, d]) => out.push(kw(k, d, k + "=", "key")));
        else if (atStart && !sec && !text.trim().replace(/\w*$/, "")) snippetsFor("unit").forEach(([n, d, b]) => out.push({ label: n, doc: d, insert: b, kind: "snippet", preview: b }));
      }
    } else if (lang === "hcl") {
      const tm = lineBefore.match(/^\s*(resource|data)\s+"([\w]*)$/);
      if (tm) { from = pos - tm[2].length; CI.hclTypes.forEach(([t, d]) => out.push(kw(t, d, t, "value"))); return { from, items: rank(out, tm[2]) }; }
      if (/^[\w]*$/.test(lineBefore) && (word || force)) { CI.hclKeys.forEach(([k, d]) => out.push(kw(k, d, k + " ", "keyword"))); snippetsFor("hcl").forEach(([n, d, b]) => out.push({ label: n, doc: d, insert: b, kind: "snippet", preview: b })); }
      else if (/^\s+[\w]*$/.test(lineBefore) && (word || force)) { for (let i = L - 1; i >= 0; i--) { const m = lines[i].match(/^resource\s+"(\w+)"/); if (m) { const t = CI.hclTypes.find(x => x[0] === m[1]); if (t) t[2].forEach(a => out.push(kw(a, `Argument of ${m[1]}.`, a + " = ", "key"))); break; } if (/^\S/.test(lines[i])) break; } }
    }
    return out.length ? { from, items: rank(out, word), path: [] } : null;
  };
  const rank = (items, q) => { const ql = (q || "").toLowerCase().replace(/^"/, ""); const scored = items.map(it => { const l = it.label.toLowerCase(); const s = !ql ? 1 : l.startsWith(ql) ? 3 : l.includes(ql) ? 2 : 0; return [s, it]; }).filter(([s]) => s > 0); scored.sort((a, b) => b[0] - a[0] || (a[1].kind === "snippet") - (b[1].kind === "snippet") || a[1].label.localeCompare(b[1].label)); const seen = new Set(); return scored.map(x => x[1]).filter(it => !seen.has(it.label + it.kind) && seen.add(it.label + it.kind)); };

  /* ---------- the editor ---------- */
  const open = (ac, ed) => {
    const w = ac.w, hostName = ed.host, host = w.hosts[hostName]; if (!host) return ac.openEditor({ ...ed, workspace: false, path: ed.file || ed.dir + "/untitled" });
    const S = { files: [], active: -1, expanded: new Set([ed.dir]), closeArmed: false, sel: null };
    const lintFile = f => { const kind = ac.kindOf(f.path); const r = ac.lint(kind, f.text, f.path); const probs = []; if (r && !r.ok) probs.push({ line: r.line || 1, msg: r.msg.replace(/^✗\s*/, "") }); if (f.lang === "k8s" && (!r || r.ok)) { try { const y = Sim.parse.yaml(f.text); if (y.ok) (y.docs || [y.value]).forEach(d => { if (d && d.kind && typeof K !== "undefined") { const e = K.validate(d, f.path); if (e) probs.push({ line: 1, msg: e.replace(/^error:\s*/, "") }); } }); } catch (e) { /* ignore */ } } f.problems = probs; };
    const root = h("div", { class: "ac-code", role: "dialog", "aria-label": "Code editor" });
    const tree = h("div", { class: "cx-tree", role: "tree", tabindex: "0", "aria-label": "Files. Delete removes the selected file" });
    const tabs = h("div", { class: "cx-tabs", role: "tablist" });
    const crumbs = h("div", { class: "cx-crumbs" });
    const gutter = h("div", { class: "cx-gutter", "aria-hidden": "true" });
    const hl = h("div", { class: "cx-hl", "aria-hidden": "true" });
    const curLine = h("div", { class: "cx-curline", "aria-hidden": "true" });
    const ta = h("textarea", { class: "cx-ta", spellcheck: "false", autocapitalize: "off", autocomplete: "off", wrap: "off", "aria-label": "Code" });
    const empty = h("div", { class: "cx-empty" }, h("b", {}, "No file open"), h("p", {}, "Pick a file in the explorer, press Ctrl+P to find one, or create a new file."));
    const sug = h("div", { class: "cx-suggest", hidden: true, role: "listbox" });
    const guides = h("div", { class: "cx-guides", "aria-hidden": "true" });
    const view = h("div", { class: "cx-view" }, curLine, guides, hl, ta, sug);
    const editorArea = h("div", { class: "cx-editor" }, gutter, view, empty);
    const probList = h("div", { class: "cx-probs" }); const probHead = h("div", { class: "cx-panel-h" }, "Problems");
    const wrapBtn = h("button", { type: "button", class: "cx-wrapbtn", title: "Toggle word wrap (Alt+Z)" });
    const st = { pos: h("span", {}), lang: h("span", {}), saved: h("span", {}), host: h("span", {}, `${hostName}:${ed.dir}`), path: h("span", { class: "cx-st-ctx" }) };
    const title = h("div", { class: "cx-titlebar" }, h("span", { class: "cx-dots" }, "Code"), h("span", { class: "cx-title" }, `${Sim.basename(ed.dir) || "/"} — ${hostName}`), h("span", { class: "cx-title-btns" }, h("button", { type: "button", class: "cx-tbtn", title: "Save (Ctrl+S)", onclick: () => save() }, "Save"), h("button", { type: "button", class: "cx-tbtn cx-maxbtn", title: "Full screen / back to the page", onclick: () => toggleFull() }, "Maximise"), h("button", { type: "button", class: "cx-tbtn cx-close", title: "Close the editor", onclick: () => close() }, "Close")));
    const side = h("aside", { class: "cx-side" }, h("div", { class: "cx-side-h" }, h("span", {}, "Explorer"), h("span", {}, h("button", { type: "button", class: "cx-ibtn", title: "New file", onclick: () => newEntry(false) }, "+ File"), h("button", { type: "button", class: "cx-ibtn", title: "New folder", onclick: () => newEntry(true) }, "+ Folder"))), h("div", { class: "cx-folder" }, (Sim.basename(ed.dir) || "/").toUpperCase()), tree);
    const main = h("section", { class: "cx-main" }, tabs, crumbs, editorArea, h("div", { class: "cx-panel" }, probHead, probList));
    root.append(title, h("div", { class: "cx-body" }, side, main), h("div", { class: "cx-status" }, st.host, st.path, h("span", { class: "cx-sp" }), st.pos, wrapBtn, h("span", {}, "Spaces: 2"), h("span", {}, "UTF-8"), st.lang, st.saved));
    // docked in the right-hand column (the mission panel stays visible); Maximise makes it full screen
    const mainCol = ac.playEl && ac.playEl.querySelector(".ac-main");
    if (mainCol) { root.classList.add("docked"); mainCol.classList.add("coding"); mainCol.append(root); } else { root.classList.add("full"); document.body.append(root); document.body.classList.add("ac-noscroll"); }
    const toggleFull = () => { const full = root.classList.toggle("full"); document.body.classList.toggle("ac-noscroll", full); const b = root.querySelector(".cx-maxbtn"); if (b) b.textContent = full ? "Restore" : "Maximise"; ta.focus(); };
    const charW = (() => { const s = h("span", { class: "cx-measure" }, "MMMMMMMMMM"); view.append(s); const wv = s.getBoundingClientRect().width / 10 || 8.1; s.remove(); return wv; })();

    // explorer
    const kids = dir => { const names = FS.ls(host, dir).filter(n => n !== ".git" && n !== "node_modules"); const full = names.map(n => (dir === "/" ? "" : dir) + "/" + n); return full.sort((a, b) => (FS.isDir(host, b) - FS.isDir(host, a)) || a.localeCompare(b)); };
    const badge = p => { const l = langOf(p, ""); return { k8s: "Y", compose: "Y", gha: "Y", yaml: "Y", ansible: "Y", prom: "Y", kindcfg: "Y", dockerfile: "D", hcl: "TF", nginx: "N", caddy: "C", unit: "S", sshd: "S", shell: "$", json: "{}", markdown: "M", logrotate: "L", ini: "I" }[l] || "·"; };
    const drawTree = () => {
      tree.innerHTML = "";
      const add = (dir, depth) => { if (depth > 6) return; let list; try { list = FS.can(host, ed.user, dir, 4) || ed.user === "root" ? kids(dir) : []; } catch (e) { list = []; }
        for (const p of list.slice(0, 200)) {
          const isD = FS.isDir(host, p), open = S.expanded.has(p), act = S.files[S.active] && S.files[S.active].path === p;
          tree.append(h("div", { class: "cx-node" + (act ? " on" : "") + (isD ? " dir" : "") + (S.sel === p ? " sel" : ""), role: "treeitem", "aria-selected": S.sel === p ? "true" : "false", style: `padding-left:${8 + depth * 14}px`, title: p, oncontextmenu: e => { e.preventDefault(); S.sel = p; drawTree(); askDelete(p); }, onclick: () => { S.sel = p; if (isD) { open ? S.expanded.delete(p) : S.expanded.add(p); drawTree(); } else { openFile(p); setTimeout(() => tree.focus(), 0); } } },
            h("span", { class: "cx-chev" }, isD ? (open ? "▾" : "▸") : ""), h("span", { class: "cx-badge b-" + (isD ? "dir" : badge(p).replace(/\W/g, "x")) }, isD ? "" : badge(p)), h("span", { class: "cx-name" }, Sim.basename(p))));
          if (isD && open) add(p, depth + 1);
        } };
      add(ed.dir, 0);
      if (!tree.children.length) tree.append(h("div", { class: "cx-hint" }, "This folder is empty. Use + File to create one."));
    };
    // delete: select a file or folder in the explorer, press Delete (or right-click), confirm
    const askDelete = p => {
      if (!p || !FS.get(host, p, false) || root.querySelector(".cx-confirm")) return;
      const isD = FS.isDir(host, p), name = Sim.basename(p);
      const inside = isD ? Object.keys(host.fs).filter(k => k.startsWith(p + "/")).length : 0;
      const yes = h("button", { type: "button", class: "cx-tbtn danger" }, "Delete"), no = h("button", { type: "button", class: "cx-tbtn" }, "Cancel");
      const box = h("div", { class: "cx-confirm", role: "alertdialog", "aria-modal": "true", "aria-label": "Confirm delete" },
        h("div", { class: "cx-confirm-box" }, h("b", {}, `Are you sure you want to delete '${name}'${isD ? " and its contents" : ""}?`),
          h("p", {}, isD && inside ? `The folder holds ${inside} item${inside === 1 ? "" : "s"}. ` : "", "This can't be undone: like ", h("code", {}, isD ? "rm -r" : "rm"), ", there is no recycle bin on a server."),
          h("div", { class: "cx-confirm-btns" }, no, yes)));
      const end = ok => { box.remove(); if (ok) doDelete(p); else tree.focus(); };
      yes.onclick = () => end(true); no.onclick = () => end(false);
      box.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); end(false); } else if (e.key === "Enter") { e.preventDefault(); end(document.activeElement !== no); } else if (e.key === "Tab") { e.preventDefault(); (document.activeElement === yes ? no : yes).focus(); } });
      box.addEventListener("mousedown", e => { if (e.target === box) end(false); });
      root.append(box); yes.focus();
    };
    const doDelete = p => {
      if (ed.user !== "root" && !FS.can(host, ed.user, Sim.dirname(p), 2)) { status(`Permission denied: can't delete ${p} (open the folder with sudo code .)`, true); Sfx.play("bad"); tree.focus(); return; }
      FS.rm(host, p); Sim.onDelete && Sim.onDelete(w, host, p);
      const gone = f => f.path === p || f.path.startsWith(p + "/");
      for (let i = S.files.length - 1; i >= 0; i--) if (gone(S.files[i])) { S.files.splice(i, 1); if (i < S.active || (i === S.active && S.active >= S.files.length)) S.active--; }
      S.active = Math.min(Math.max(S.active, S.files.length ? 0 : -1), S.files.length - 1);
      if (cur()) ta.value = cur().text;
      S.expanded.delete(p); S.sel = null;
      drawTabs(); drawTree(); render(); status(`Deleted ${Sim.basename(p)}`); Sfx.play("pop"); tree.focus();
    };
    tree.addEventListener("keydown", e => {
      if (e.target !== tree) return;
      if (e.key === "Delete" || (e.key === "Backspace" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); askDelete(S.sel); }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const nodes = [...tree.querySelectorAll(".cx-node")].map(n => n.title); const i = nodes.indexOf(S.sel); S.sel = nodes[Math.max(0, Math.min(nodes.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))] || null; drawTree(); }
      else if (e.key === "Enter" && S.sel) { e.preventDefault(); if (FS.isDir(host, S.sel)) { S.expanded.has(S.sel) ? S.expanded.delete(S.sel) : S.expanded.add(S.sel); drawTree(); } else openFile(S.sel); }
    });
    const newEntry = isDir => {
      const sel = S.files[S.active]; const base = sel ? Sim.dirname(sel.path) : ed.dir;
      const inp = h("input", { class: "cx-newin", placeholder: isDir ? "folder name" : "file name, e.g. deployment.yaml", spellcheck: "false" });
      const row = h("div", { class: "cx-newrow" }, inp); tree.prepend(row); inp.focus();
      const done = ok => { const v = inp.value.trim(); row.remove(); if (!ok || !v) return; const p = Sim.norm(base + "/" + v);
        if (isDir) { if (!FS.can(host, ed.user, Sim.dirname(p), 2) && ed.user !== "root") { status(`Permission denied creating ${p} (open with sudo code .)`, true); return; } FS.mkdir(host, p, { o: ed.user, g: ed.user }); S.expanded.add(p); drawTree(); return; }
        if (FS.get(host, p)) { openFile(p); return; } FS.mkdir(host, Sim.dirname(p), { o: ed.user, g: ed.user }); const r = Sim.writeFileAs(w, hostName, p, "", { user: ed.user }); if (!r.ok) { status(r.err, true); return; } S.expanded.add(Sim.dirname(p)); openFile(p); drawTree(); };
      inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); done(true); } else if (e.key === "Escape") { e.preventDefault(); done(false); } });
      inp.addEventListener("blur", () => done(!!inp.value.trim()));
    };

    // files and tabs
    const openFile = (p, text) => {
      let i = S.files.findIndex(f => f.path === p);
      if (i < 0) { const c = FS.read(host, p); if (c != null && !FS.can(host, ed.user, p, 4) && ed.user !== "root") { status(`Permission denied: ${p}`, true); return; } const t = text ?? (c ?? ""); S.files.push({ path: p, text: t, saved: c ?? "", lang: langOf(p, t), scroll: 0, sel: 0 }); i = S.files.length - 1; lintFile(S.files[i]); }
      switchTo(i);
    };
    const cur = () => S.files[S.active];
    const switchTo = i => { const f0 = cur(); if (f0) { f0.text = ta.value; f0.scroll = ta.scrollTop; f0.sel = ta.selectionStart; } S.active = i; const f = cur(); S.closeArmed = false;
      if (f) { ta.value = f.text; ta.scrollTop = f.scroll; ta.setSelectionRange(f.sel, f.sel); f.lang = langOf(f.path, f.text); }
      drawTabs(); drawTree(); render(); setTimeout(() => ta.focus(), 0); };
    const drawTabs = () => { tabs.innerHTML = ""; S.files.forEach((f, i) => { const dirty = f.text !== f.saved; tabs.append(h("div", { class: "cx-tab" + (i === S.active ? " on" : ""), role: "tab", title: f.path, onclick: () => switchTo(i) }, h("span", { class: "cx-badge b-" + badge(f.path).replace(/\W/g, "x") }, badge(f.path)), h("span", {}, Sim.basename(f.path)), h("button", { type: "button", class: "cx-tabx" + (dirty ? " dirty" : ""), title: dirty ? "Unsaved changes" : "Close", onclick: e => { e.stopPropagation(); closeTab(i); } }, dirty ? "●" : "×"))); }); };
    const closeTab = i => { const f = S.files[i]; if (f.text !== f.saved && S.closeArmed !== f.path) { S.closeArmed = f.path; status(`${Sim.basename(f.path)} has unsaved changes. Ctrl+S to save, or click × again to discard.`, true); return; } S.files.splice(i, 1); S.active = Math.min(S.active, S.files.length - 1); if (i < S.active) S.active--; S.closeArmed = false; if (S.active >= 0) { const f2 = cur(); ta.value = f2.text; } drawTabs(); drawTree(); render(); };

    // rendering
    const render = () => {
      const f = cur(); empty.hidden = !!f; view.hidden = gutter.hidden = !f;
      if (!f) { crumbs.textContent = ""; st.lang.textContent = ""; st.pos.textContent = ""; st.path.textContent = ""; drawProblems(); return; }
      f.text = ta.value; const errs = new Set(f.problems.map(p => p.line));
      hl.innerHTML = highlight(f.lang, f.text, errs);
      const n = f.text.split("\n").length; gutter.innerHTML = Array.from({ length: n }, (_, i) => `<div class="${errs.has(i + 1) ? "err" : ""}">${i + 1}</div>`).join("");
      layout(); sync(); drawTabs(); drawProblems();
      st.lang.textContent = LANGS[f.lang] || f.lang;
      st.saved.textContent = f.text === f.saved ? "Saved" : "Unsaved"; st.saved.className = f.text === f.saved ? "" : "cx-unsaved";
      crumbs.innerHTML = [...f.path.replace(ed.dir, Sim.basename(ed.dir) || "").split("/").filter(Boolean)].map(E).join(" <span>›</span> ");
    };
    // word wrap (Alt+Z, like VS Code): long lines wrap instead of scrolling sideways. Each line is its own element in the
    // highlight layer, so line numbers, the current-line bar and the guides follow its measured position
    let wrap = (() => { try { return localStorage.getItem("devopsquest.cx.wrap") !== "0"; } catch (e) { return true; } })();
    const rowTop = i => { const el = wrap && hl.children[i]; return el ? el.offsetTop : PADY + i * LH; };
    const rowH = i => { const el = wrap && hl.children[i]; return el ? el.offsetHeight || LH : LH; };
    const layout = () => {
      hl.style.width = wrap ? ta.clientWidth + "px" : "";
      [...gutter.children].forEach((d, i) => { d.style.height = wrap ? rowH(i) + "px" : ""; });
    };
    const setWrap = on => { wrap = on; try { localStorage.setItem("devopsquest.cx.wrap", on ? "1" : "0"); } catch (e) {} root.classList.toggle("wrap", on); ta.setAttribute("wrap", on ? "soft" : "off"); wrapBtn.textContent = on ? "Wrap: On" : "Wrap: Off"; if (!on) ta.scrollLeft = 0; guideKey = ""; layout(); sync(); };
    wrapBtn.onclick = () => { setWrap(!wrap); ta.focus(); };
    root.classList.toggle("wrap", wrap); ta.setAttribute("wrap", wrap ? "soft" : "off"); wrapBtn.textContent = wrap ? "Wrap: On" : "Wrap: Off";
    ta.addEventListener("keydown", e => { if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === "z" || e.key === "Z" || e.code === "KeyZ")) { e.preventDefault(); setWrap(!wrap); } });
    if (window.ResizeObserver) new ResizeObserver(() => { if (wrap && cur()) { guideKey = ""; layout(); sync(); } }).observe(view);
    // indent guides like VS Code: a thin line at every indent level, and the block the cursor is in highlighted
    let guideKey = "";
    const drawGuides = cl => {
      const text = ta.value, key = cl + "\u0000" + (wrap ? ta.clientWidth : 0) + "\u0000" + text; if (guideKey === key) return; guideKey = key;
      const lines = text.split("\n"), n = lines.length;
      const raw = lines.map(l => /\S/.test(l) ? l.match(/^[ \t]*/)[0].replace(/\t/g, "    ").length : -1);
      const ind = raw.slice();
      for (let i = 0; i < n; i++) if (raw[i] < 0) { let a = i - 1; while (a >= 0 && raw[a] < 0) a--; let b = i + 1; while (b < n && raw[b] < 0) b++; ind[i] = Math.min(a >= 0 ? raw[a] : 0, b < n ? raw[b] : 0); }
      const pos = raw.filter(x => x > 0); const step = pos.length ? Math.max(2, Math.min(8, Math.min(...pos))) : 2;
      // active block: the children of the line the cursor is on (if it opens a block), otherwise the block around it
      let act = null; const nextNB = i => { let b = i + 1; while (b < n && raw[b] < 0) b++; return b; };
      if (cl < n) {
        const nb = nextNB(cl);
        if (raw[cl] >= 0 && nb < n && raw[nb] > raw[cl]) act = { col: raw[cl], from: cl + 1 };
        else { const me = raw[cl] >= 0 ? raw[cl] : ind[cl]; let s0 = cl - 1; while (s0 >= 0 && !(raw[s0] >= 0 && raw[s0] < me)) s0--; if (s0 >= 0) act = { col: raw[s0], from: s0 + 1 }; }
        if (act) { let e = act.from; while (e + 1 < n && ind[e + 1] > act.col) e++; while (e > act.from && raw[e] < 0) e--; act.to = e; }
      }
      let html = "";
      for (let i = 0; i < n; i++) for (let c = 0; c < ind[i]; c += step) {
        const on = act && c === act.col && i >= act.from && i <= act.to;
        html += `<i class="${on ? "on" : ""}" style="top:${rowTop(i)}px;height:${rowH(i)}px;left:${PADX + c * charW}px"></i>`;
      }
      guides.innerHTML = html;
    };
    const sync = () => { const t = ta.scrollTop, l = ta.scrollLeft; hl.style.transform = guides.style.transform = `translate(${-l}px,${-t}px)`; gutter.style.transform = ""; gutter.scrollTop = t; const before = ta.value.slice(0, ta.selectionStart); const line = before.split("\n").length - 1, col = before.length - before.lastIndexOf("\n") - 1; curLine.style.top = `${rowTop(line) - t}px`; curLine.style.height = `${rowH(line)}px`; drawGuides(line); st.pos.textContent = `Ln ${line + 1}, Col ${col + 1}`;
      const f = cur(); if (f && isYaml(f.lang)) { const lines = ta.value.split("\n"); const lb = lines[line].slice(0, col); const p = parseL(lb); const P = yamlPath(lines, line, p.key ? p.keyCol : Math.min(col, p.keyCol)); const k = parseL(lines[line]).key; st.path.textContent = [...P.path, ...(k ? [k] : [])].filter(x => x !== "[]").join(" › "); } else st.path.textContent = ""; };
    const drawProblems = () => { probList.innerHTML = ""; let total = 0; S.files.forEach(f => f.problems.forEach(p => { total++; probList.append(h("div", { class: "cx-prob", onclick: () => { switchTo(S.files.indexOf(f)); goLine(p.line); } }, h("span", { class: "cx-prob-x" }, "✕"), h("span", {}, p.msg), h("span", { class: "cx-prob-loc" }, `${Sim.basename(f.path)} [Ln ${p.line}]`))); })); if (!total) probList.append(h("div", { class: "cx-ok" }, cur() ? `No problems in ${S.files.length} open file${S.files.length === 1 ? "" : "s"}.` : "")); probHead.textContent = `Problems ${total ? "(" + total + ")" : ""}`; };
    const goLine = n => { const lines = ta.value.split("\n"); const off = lines.slice(0, n - 1).join("\n").length + (n > 1 ? 1 : 0); ta.focus(); ta.setSelectionRange(off, off); ta.scrollTop = Math.max(0, rowTop(n - 1) - 4 * LH); sync(); };
    const status = (msg, bad) => { st.saved.textContent = msg; st.saved.className = bad ? "cx-unsaved" : "cx-okmsg"; };

    // suggestions
    let SG = null;
    const caretXY = () => { const before = ta.value.slice(0, ta.selectionStart); const line = before.split("\n").length - 1, col = before.length - before.lastIndexOf("\n") - 1; if (wrap) { const cols = Math.max(1, Math.floor((ta.clientWidth - 2 * PADX) / charW)); const row = Math.min(Math.floor(col / cols), Math.max(0, Math.round(rowH(line) / LH) - 1)); return { x: PADX + (col - row * cols) * charW, y: rowTop(line) + (row + 1) * LH - ta.scrollTop }; } return { x: PADX + col * charW - ta.scrollLeft, y: PADY + (line + 1) * LH - ta.scrollTop }; };
    const showSuggest = force => {
      const f = cur(); if (!f) return hideSuggest(); const r = complete(f.lang, ta.value, ta.selectionStart, force);
      if (!r || !r.items.length) return hideSuggest();
      SG = { ...r, sel: 0 }; drawSuggest();
    };
    const drawSuggest = () => {
      const { x, y } = caretXY(); sug.hidden = false; sug.style.left = Math.max(4, Math.min(x, view.clientWidth - 560)) + "px"; sug.style.top = Math.min(y + 2, view.clientHeight - 40) + "px";
      const it = SG.items[SG.sel];
      sug.innerHTML = "";
      const list = h("div", { class: "cx-sg-list" }, SG.items.slice(0, 60).map((x2, i) => h("div", { class: "cx-sg-item" + (i === SG.sel ? " on" : ""), role: "option", onmousedown: e => { e.preventDefault(); SG.sel = i; accept(); } }, h("span", { class: "cx-sg-k k-" + x2.kind }, { key: "K", value: "V", snippet: "S", keyword: "K" }[x2.kind] || "·"), h("span", { class: "cx-sg-l" }, x2.label), h("span", { class: "cx-sg-d" }, x2.kind === "snippet" ? "snippet" : x2.kind === "value" ? "value" : ""))));
      const doc = h("div", { class: "cx-sg-doc" }, h("b", {}, it.label), h("p", {}, it.doc || ""), it.values ? h("p", { class: "cx-sg-vals" }, "Values: " + it.values.join(", ")) : null, it.preview ? h("pre", {}, it.preview.replace(/\$\{\d+:([^}]*)\}/g, "$1").split("\n").slice(0, 14).join("\n")) : null);
      sug.append(list, doc);
      const on = list.children[SG.sel]; if (on) on.scrollIntoView({ block: "nearest" });
    };
    const hideSuggest = () => { SG = null; sug.hidden = true; };
    let inserting = false, link = null;
    const followLink = () => {
      if (!link) return; const p0 = link.starts[0], caret = ta.selectionStart;
      const word = (ta.value.slice(p0).match(/^[\w.\-]*/) || [""])[0];
      if (caret < p0 || caret > p0 + word.length) { link = null; return; }
      if (word.length === link.len && link.starts.slice(1).every(st0 => ta.value.substr(st0, word.length) === word)) return;
      const delta = word.length - link.len; let v = ta.value; const ns = [p0]; let shift = delta;
      for (const st0 of link.starts.slice(1)) { const at = st0 + shift; v = v.slice(0, at) + word + v.slice(at + link.len); ns.push(at); shift += delta; }
      const top = ta.scrollTop; ta.value = v; ta.setSelectionRange(caret, caret); ta.scrollTop = top; link = { starts: ns, len: word.length };
    };
    const accept = () => {
      if (!SG) return; const it = SG.items[SG.sel]; let ins = it.insert; const from = SG.from; inserting = true;
      // re-indent multi-line inserts to the current line's indentation
      const lineStart = ta.value.lastIndexOf("\n", from - 1) + 1; const ind = ta.value.slice(lineStart, from).match(/^\s*/)[0];
      if (it.kind === "snippet" && ind) ins = ins.split("\n").map((l, i) => (i === 0 || !l ? l : ind + l)).join("\n");
      let selStart = null, selEnd = null; const ph = ins.match(/\$\{1:([^}]*)\}/);
      const plain = ins.replace(/\$\{\d+:([^}]*)\}/g, "$1");
      if (ph) { selStart = from + ins.indexOf(ph[0]); selEnd = selStart + ph[1].length; }
      const end = ta.selectionStart; ta.setSelectionRange(from, end);
      const ok = document.execCommand("insertText", false, plain);
      if (!ok || ta.value.slice(from, from + plain.length) !== plain) { ta.value = ta.value.slice(0, from) + plain + ta.value.slice(end); ta.setSelectionRange(from + plain.length, from + plain.length); }
      if (selStart != null) {
        ta.setSelectionRange(selStart, selEnd);
        // linked placeholders: every ${1:x} changes together, like VS Code
        const starts = []; let acc = 0, rest = ins; for (;;) { const m = rest.match(/\$\{(\d+):([^}]*)\}/); if (!m) break; const at = from + acc + m.index; if (m[1] === "1") starts.push(at); acc += m.index + m[2].length; rest = rest.slice(m.index + m[0].length); }
        link = starts.length > 1 ? { starts, len: ph[1].length } : null;
      }
      inserting = false;
      const reopen = it.kind === "key" && it.values; hideSuggest(); onEdit(); if (reopen) setTimeout(() => showSuggest(true), 0);
    };

    // editing behaviour
    const onEdit = () => { const f = cur(); if (!f) return; f.text = ta.value; clearTimeout(S.lt); S.lt = setTimeout(() => { lintFile(f); render(); }, 180); render(); };
    const indentOf = l => l.match(/^\s*/)[0];
    ta.addEventListener("input", e => { if (!inserting && link) followLink(); onEdit(); if (inserting) return; const ch = e.data || ""; if (/[\w./-]/.test(ch) || (ch === " " && /:\s$/.test(ta.value.slice(0, ta.selectionStart).split("\n").pop())) || (ch === " " && /^\s*-\s$/.test(ta.value.slice(0, ta.selectionStart).split("\n").pop()))) showSuggest(false); else if (ch && !/[\w]/.test(ch)) hideSuggest(); });
    ta.addEventListener("scroll", () => { sync(); if (SG) drawSuggest(); });
    ["click", "keyup"].forEach(ev => ta.addEventListener(ev, e => { sync(); if (ev === "click") { hideSuggest(); link = null; } if (ev === "keyup" && /Arrow(Left|Right)|Home|End/.test(e.key)) hideSuggest(); }));
    ta.addEventListener("blur", () => setTimeout(() => { if (document.activeElement !== ta) hideSuggest(); }, 120));
    ta.addEventListener("keydown", e => {
      const f = cur(); if (!f) return;
      const mod = e.ctrlKey || e.metaKey;
      if (SG) {
        if (e.key === "ArrowDown") { e.preventDefault(); SG.sel = (SG.sel + 1) % SG.items.length; drawSuggest(); return; }
        if (e.key === "ArrowUp") { e.preventDefault(); SG.sel = (SG.sel - 1 + SG.items.length) % SG.items.length; drawSuggest(); return; }
        if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); accept(); return; }
        if (e.key === "Escape") { e.preventDefault(); hideSuggest(); return; }
      }
      if (link && (e.key === "Escape" || e.key === "Enter" || e.key === "Tab")) { link = null; if (e.key !== "Enter") { e.preventDefault(); return; } }
      if (mod && e.key === " ") { e.preventDefault(); showSuggest(true); return; }
      if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); save(); return; }
      if (mod && e.key.toLowerCase() === "p") { e.preventDefault(); quickOpen(); return; }
      if (mod && e.key === "/") { e.preventDefault(); toggleComment(); return; }
      const v = ta.value, s = ta.selectionStart, en = ta.selectionEnd;
      if (e.key === "Tab") {
        e.preventDefault(); const ls = v.lastIndexOf("\n", s - 1) + 1;
        if (s !== en && v.slice(s, en).includes("\n")) { const le = en; const block = v.slice(ls, le); const nb = e.shiftKey ? block.replace(/^ {1,2}/gm, "") : block.replace(/^/gm, "  "); ta.setSelectionRange(ls, le); document.execCommand("insertText", false, nb); ta.setSelectionRange(ls, ls + nb.length); }
        else if (e.shiftKey) { const l = v.slice(ls).match(/^ {1,2}/); if (l) { ta.setSelectionRange(ls, ls + l[0].length); document.execCommand("insertText", false, ""); } }
        else document.execCommand("insertText", false, f.lang === "caddy" ? "\t" : "  ");
        onEdit(); return;
      }
      if (e.key === "Enter" && !mod) {
        e.preventDefault(); const ls = v.lastIndexOf("\n", s - 1) + 1; const line = v.slice(ls, s); let ind = indentOf(line);
        const p = parseL(line);
        if (isYaml(f.lang)) { if (p.dashes && p.key) ind = " ".repeat(p.keyCol); if (/:\s*$/.test(line) || /:\s*[|>][-+]?\s*$/.test(line)) ind += "  "; }
        else if (/[{[(]\s*$/.test(line)) ind += f.lang === "caddy" ? "\t" : "  ";
        document.execCommand("insertText", false, "\n" + ind); onEdit(); return;
      }
      if (e.key === "}" && /^\s+$/.test(v.slice(v.lastIndexOf("\n", s - 1) + 1, s))) { e.preventDefault(); const ls = v.lastIndexOf("\n", s - 1) + 1; const cutTo = Math.max(ls, s - 2); ta.setSelectionRange(cutTo, s); document.execCommand("insertText", false, "}"); onEdit(); return; }
    });
    const toggleComment = () => { const f = cur(); const c = f.lang === "json" ? null : "#"; if (!c) return; const v = ta.value, s = ta.selectionStart, en = ta.selectionEnd; const ls = v.lastIndexOf("\n", s - 1) + 1; let le = v.indexOf("\n", en); if (le < 0) le = v.length; const block = v.slice(ls, le); const all = block.split("\n").filter(l => l.trim()).every(l => /^\s*#/.test(l)); const nb = block.split("\n").map(l => !l.trim() ? l : all ? l.replace(/^(\s*)#\s?/, "$1") : l.replace(/^(\s*)/, "$1# ")).join("\n"); ta.setSelectionRange(ls, le); document.execCommand("insertText", false, nb); onEdit(); };

    // save, quick open, close
    const save = () => { const f = cur(); if (!f) return; f.text = ta.value; w.editor = { host: hostName, path: f.path, user: ed.user }; const r = Sim.writeFileAs(w, hostName, f.path, f.text, { user: ed.user }); w.editor = null;
      if (!r.ok) { status(r.err, true); Sfx.play("bad"); return; } f.text = FS.read(host, f.path) ?? f.text; if (ta.value !== f.text && f.text === ta.value + "\n") { /* writeFileAs adds a final newline */ const pos = ta.selectionStart; ta.value = f.text; ta.setSelectionRange(pos, pos); } f.saved = f.text; lintFile(f); render(); status(`Saved ${Sim.basename(f.path)}`); Sfx.play("pop");
      ac.print([`\x1b[2m[code] saved ${f.path}\x1b[0m`]); if (w.say && w.say.length) ac.print(w.say.splice(0)); ac.after(); };
    const quickOpen = () => {
      const all = []; const walkDir = (d, depth) => { if (depth > 6 || all.length > 400) return; for (const p of kids(d)) { if (FS.isDir(host, p)) walkDir(p, depth + 1); else all.push(p); } }; walkDir(ed.dir, 0);
      const list = h("div", { class: "cx-qo-list" }); const inp = h("input", { class: "cx-qo-in", placeholder: "Search files by name", spellcheck: "false" }); let sel = 0, items = all;
      const draw = () => { const q = inp.value.toLowerCase(); items = all.filter(p => p.toLowerCase().includes(q)).slice(0, 30); sel = Math.min(sel, Math.max(0, items.length - 1)); list.innerHTML = ""; items.forEach((p, i) => list.append(h("div", { class: "cx-qo-item" + (i === sel ? " on" : ""), onmousedown: e => { e.preventDefault(); pick(p); } }, h("span", { class: "cx-badge b-" + badge(p).replace(/\W/g, "x") }, badge(p)), h("b", {}, Sim.basename(p)), h("span", {}, p.replace(ed.dir + "/", ""))))); if (!items.length) list.append(h("div", { class: "cx-hint" }, "No matching files")); };
      const box = h("div", { class: "cx-qo" }, inp, list); root.append(box); draw(); inp.focus();
      const pick = p => { box.remove(); openFile(p); };
      inp.addEventListener("input", () => { sel = 0; draw(); });
      inp.addEventListener("keydown", e => { if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(sel + 1, items.length - 1); draw(); } else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(0, sel - 1); draw(); } else if (e.key === "Enter") { e.preventDefault(); if (items[sel]) pick(items[sel]); } else if (e.key === "Escape") { e.preventDefault(); box.remove(); ta.focus(); } });
      inp.addEventListener("blur", () => setTimeout(() => box.remove(), 150));
    };
    const close = () => { const f0 = cur(); if (f0) f0.text = ta.value; const dirty = S.files.filter(f => f.text !== f.saved); if (dirty.length && !S.closeAll) { S.closeAll = true; status(`${dirty.length} file${dirty.length > 1 ? "s have" : " has"} unsaved changes. Save, or click Close again to discard.`, true); return; } root.remove(); document.body.classList.remove("ac-noscroll"); if (mainCol) mainCol.classList.remove("coding"); w.editor = null; ac.after(); ac.input && ac.input.focus({ preventScroll: true }); };
    root.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p" && e.target !== ta) { e.preventDefault(); quickOpen(); } });

    drawTree();
    if (ed.file) openFile(ed.file); else render();
    if (!ed.file) setTimeout(() => (tree.querySelector(".cx-node") || root).focus && tree.querySelector(".cx-node"), 0);
    return { close, openFile, ta, complete: (force) => showSuggest(force) };
  };
  return { open, complete, langOf, highlight, yamlPath };
})();
