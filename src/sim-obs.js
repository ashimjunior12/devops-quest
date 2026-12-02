/* ===================== Academy simulator: observability (+ game-day helpers) =====================
   Prometheus scrapes /metrics over the simulated network, evaluates PromQL and alert rules, and sends
   firing alerts to Alertmanager, which pages you. Promtail ships container logs to Loki; logcli queries them. */
const O = Sim.obs;
// app metrics: every request the app serves is counted (see Net.handlers.app)
const BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1];
O.record = (p, path, status, ms) => {
  const m = p.m = p.m || { req: {}, b: BUCKETS.map(() => 0), inf: 0, sum: 0, n: 0, start: p.start || 0 };
  const route = /^\/(health|metrics|api\/toys|api\/orders)?$/.test(path) ? path : "other"; const k = `GET|${route}|${status}`; m.req[k] = (m.req[k] || 0) + 1;
  const s = ms / 1000; BUCKETS.forEach((b, i) => { if (s <= b) m.b[i]++; }); m.inf++; m.sum += s; m.n++;
};
O.metricsText = (w, p) => {
  const m = p.m || { req: {}, b: BUCKETS.map(() => 0), inf: 0, sum: 0, n: 0 };
  const lines = ["# HELP http_requests_total Total HTTP requests served.", "# TYPE http_requests_total counter"];
  for (const [k, v] of Object.entries(m.req)) { const [method, route, status] = k.split("|"); lines.push(`http_requests_total{method="${method}",route="${route}",status="${status}"} ${v}`); }
  lines.push("# HELP http_request_duration_seconds How long requests took.", "# TYPE http_request_duration_seconds histogram");
  BUCKETS.forEach((b, i) => lines.push(`http_request_duration_seconds_bucket{le="${b}"} ${m.b[i]}`));
  lines.push(`http_request_duration_seconds_bucket{le="+Inf"} ${m.inf}`, `http_request_duration_seconds_sum ${m.sum.toFixed(4)}`, `http_request_duration_seconds_count ${m.n}`);
  lines.push("# TYPE process_uptime_seconds gauge", `process_uptime_seconds ${(w.tick - (p.start || 0)) * 2}`, "# TYPE nodejs_heap_used_bytes gauge", `nodejs_heap_used_bytes ${28000000 + (m.n % 1000) * 900}`);
  return lines.join("\n") + "\n";
};
// structured app logs go to the right place: container logs, or the systemd journal
Sim.appLog = (w, h, p, level, msg, extra = {}) => {
  if (!h) return; const line = JSON.stringify({ time: Sim.iso(Sim.now(w)), level, msg, ...extra });
  if (h.kind === "ctr") Sim.docker.log(w, h, line); else if (h.journal && p.unit) Sim.jlog(w, h, p.unit, line, level === "error" ? 3 : 6);
};
// the request handler records metrics (wrap it once)
{ const appH = Net.handlers.app; Net.handlers.app = (w, h, p, req) => { if (h && h.disk && h.kind !== "ctr" && Sim.diskUsed(h) >= h.disk.total && req.path !== "/health") { const r = resp(500, JSON.stringify({ error: "ENOSPC: no space left on device, write" }), "application/json"); Sim.appLog(w, h, p, "error", "write failed", { err: "ENOSPC: no space left on device" }); O.record(p, req.path.split("?")[0], 500, 3); return r; } const r = appH(w, h, p, req); O.record(p, req.path.split("?")[0], r.status, 4 + (p.app.slow || 0) + Sim.int(w, 0, 18) + (r.status >= 500 ? 40 : 0)); return r; }; }

/* ---------- images + containers ---------- */
Object.assign(Sim.docker.bases, {
  "prom/prometheus:v2.55.1": { size: 286, distro: "busybox", users: ["root", "nobody"], tools: ["sh", "wget", "promtool"], vulns: [0, 0, 1, 2], digest: "p255", kind: "prometheus", expose: [9090] },
  "prom/alertmanager:v0.27.0": { size: 71, distro: "busybox", users: ["root", "nobody"], tools: ["sh", "wget", "amtool"], vulns: [0, 0, 0, 1], digest: "a027", kind: "alertmanager", expose: [9093] },
  "grafana/loki:3.3.0": { size: 112, distro: "alpine", users: ["root", "loki"], tools: ["sh", "wget"], vulns: [0, 0, 1, 1], digest: "l330", kind: "loki", expose: [3100] },
  "grafana/promtail:3.3.0": { size: 190, distro: "debian", users: ["root"], tools: ["sh"], vulns: [0, 1, 3, 6], digest: "t330", kind: "promtail", expose: [9080] },
  "grafana/grafana:11.3.1": { size: 460, distro: "alpine", users: ["root", "grafana"], tools: ["sh", "wget"], vulns: [0, 1, 4, 9], digest: "g113", kind: "grafana", expose: [3000] }
});
["prom/prometheus", "prom/alertmanager", "grafana/loki", "grafana/promtail", "grafana/grafana"].forEach(n => { const full = Object.keys(Sim.docker.bases).find(k => k.startsWith(n + ":")); Sim.docker.bases[n] = { alias: full }; Sim.docker.bases[n + ":latest"] = { alias: full }; });
Sim.docker.readMount = (w, c, path) => { const m = (c.mounts || []).find(mm => mm.bind && (mm.target === path || path.startsWith(mm.target + "/"))); const dh = w.hosts[c.dockerHost]; if (m && dh) { const v = FS.read(dh, m.target === path ? m.bind : Sim.norm(m.bind + path.slice(m.target.length))); if (v != null) return v; } return FS.read(c, path); };
O.load = (w, c) => {
  const kind = c.obsKind;
  if (kind === "prometheus") {
    const y = Parse.yaml(Sim.docker.readMount(w, c, "/etc/prometheus/prometheus.yml") || ""); if (!y.ok) return { err: `ts=${Sim.iso(Sim.now(w))} level=ERROR caller=main.go:1034 msg="Error loading config (--config.file=/etc/prometheus/prometheus.yml)" err="parsing YAML file /etc/prometheus/prometheus.yml: yaml: line ${y.line}: ${y.error}"` };
    const cfg = y.value || {}; const rules = [];
    for (const rf of [].concat(cfg.rule_files || [])) { const p = rf.startsWith("/") ? rf : "/etc/prometheus/" + rf; const t = Sim.docker.readMount(w, c, p); if (t == null) return { err: `level=ERROR msg="Error loading rule file" file=${p} err="open ${p}: no such file or directory"` }; const ry = Parse.yaml(t); if (!ry.ok) return { err: `level=ERROR msg="loading groups failed" file=${p} err="yaml: line ${ry.line}: ${ry.error}"` }; for (const g of (ry.value || {}).groups || []) for (const r of g.rules || []) { if (r.alert) { const pe = O.parse(String(r.expr)); if (pe.err) return { err: `level=ERROR msg="loading groups failed" err="${p}: group "${g.name}", rule ${rules.length + 1}, "${r.alert}": could not parse expression: ${pe.err}"` }; rules.push({ ...r, ast: pe.ast, forTicks: Math.round(Sim.docker.secs(r.for || "0s") / 2) }); } } }
    for (const sc of cfg.scrape_configs || []) if (!sc.job_name) return { err: `level=ERROR msg="Error loading config" err="parsing YAML file: job_name is empty"` };
    return { cfg, rules };
  }
  if (kind === "alertmanager") { const y = Parse.yaml(Sim.docker.readMount(w, c, "/etc/alertmanager/alertmanager.yml") || ""); if (!y.ok || !y.value || !y.value.route) return { err: `level=error component=configuration msg="Loading configuration file failed" file=/etc/alertmanager/alertmanager.yml err="${y.ok ? "no route provided in config" : `yaml: line ${y.line}: ${y.error}`}"` }; return { cfg: y.value }; }
  if (kind === "promtail") { const y = Parse.yaml(Sim.docker.readMount(w, c, "/etc/promtail/config.yml") || ""); if (!y.ok || !y.value) return { err: `level=error msg="error loading config file" err="${y.ok ? "empty config" : `yaml: line ${y.line}: ${y.error}`}"` }; return { cfg: y.value }; }
  return { cfg: {} };
};
Sim.obsStart = (w, h, c, img) => {
  c.obsKind = img.kind; const L = O.load(w, c);
  if (L.err) return { exit: true, code: 1, logs: [L.err] };
  const st = c.obs = { cfg: L.cfg, rules: L.rules || [], series: {}, alerts: {}, am: { alerts: {}, silences: [] }, loki: {}, cursor: {}, next: 0 };
  const port = img.expose[0];
  const logs = { prometheus: [`ts=${Sim.iso(Sim.now(w))} level=INFO source=main.go:1269 msg="Server is ready to receive web requests."`, `ts=${Sim.iso(Sim.now(w))} level=INFO msg="Completed loading of configuration file" filename=/etc/prometheus/prometheus.yml`], alertmanager: [`ts=${Sim.iso(Sim.now(w))} level=info msg="Listening on" address=[::]:9093`], loki: ["level=info msg=\"Loki started\""], promtail: [`level=info msg="Starting Promtail" version=3.3.0`], grafana: ["logger=http.server msg=\"HTTP Server Listen\" address=[::]:3000"] }[img.kind] || [];
  return { proc: { cmd: { prometheus: "/bin/prometheus --config.file=/etc/prometheus/prometheus.yml", alertmanager: "/bin/alertmanager --config.file=/etc/alertmanager/alertmanager.yml", loki: "/usr/bin/loki -config.file=/etc/loki/local-config.yaml", promtail: "/usr/bin/promtail -config.file=/etc/promtail/config.yml", grafana: "grafana server" }[img.kind], kind: img.kind, listen: [{ port, addr: "0.0.0.0" }] }, logs };
};
{ const mp = Sim.docker.mainProc; Sim.docker.mainProc = (w, h, c, img) => (["prometheus", "alertmanager", "loki", "promtail", "grafana"].includes(img.kind) && !c.cmdOverride ? Sim.obsStart(w, h, c, img) : mp(w, h, c, img)); }

/* ---------- PromQL (a useful subset) ---------- */
O.parse = src => {
  const T = []; const re = /\s*(?:(\d+(?:\.\d+)?(?:ms|s|m|h|d)(?![\w.]))|(\d+(?:\.\d+)?(?:e[+-]?\d+)?)|("(?:[^"\\]|\\.)*"|'[^']*')|([A-Za-z_:][\w:]*)|(=~|!~|!=|==|>=|<=|[-+*/%^(){}\[\],=<>]))/y; let m; re.lastIndex = 0;
  while (re.lastIndex < src.length && (m = re.exec(src))) { if (m[1]) T.push({ d: m[1] }); else if (m[2]) T.push({ n: Number(m[2]) }); else if (m[3]) T.push({ s: m[3].slice(1, -1) }); else if (m[4]) T.push({ id: m[4] }); else if (m[5]) T.push({ op: m[5] }); }
  if (src.slice(re.lastIndex).trim()) return { err: `1:${re.lastIndex + 1}: parse error: unexpected character: '${src.slice(re.lastIndex).trim()[0]}'` };
  let i = 0; const peek = () => T[i], eat = v => { const t = T[i]; if (!t || (v && t.op !== v && t.id !== v)) throw new Error(`unexpected ${t ? t.op || t.id || t.s || t.n : "end of input"}${v ? `, expected "${v}"` : ""}`); i++; return t; };
  const AGG = ["sum", "avg", "max", "min", "count"], FN = ["rate", "irate", "increase", "histogram_quantile", "abs", "round", "absent", "avg_over_time", "max_over_time"];
  const labels = () => { const out = []; eat("("); while (peek() && peek().op !== ")") { out.push(eat().id); if (peek() && peek().op === ",") i++; } eat(")"); return out; };
  const prec = { "or": 1, "and": 2, "unless": 2, "==": 3, "!=": 3, ">": 3, "<": 3, ">=": 3, "<=": 3, "+": 4, "-": 4, "*": 5, "/": 5, "%": 5, "^": 6 };
  const primary = () => {
    const t = peek(); if (!t) throw new Error("unexpected end of input");
    if (t.n !== undefined) { i++; return { num: t.n }; }
    if (t.op === "(") { i++; const e = expr(0); eat(")"); return e; }
    if (t.op === "-") { i++; return { bin: "*", l: { num: -1 }, r: primary() }; }
    if (t.id && AGG.includes(t.id)) { i++; let by = null, without = false; if (peek() && (peek().id === "by" || peek().id === "without")) { without = peek().id === "without"; i++; by = labels(); } eat("("); const e = expr(0); eat(")"); if (!by && peek() && (peek().id === "by" || peek().id === "without")) { without = peek().id === "without"; i++; by = labels(); } return { agg: t.id, by: by || [], without, e }; }
    if (t.id && FN.includes(t.id) && T[i + 1] && T[i + 1].op === "(") { i++; eat("("); const args = []; while (peek() && peek().op !== ")") { args.push(expr(0)); if (peek() && peek().op === ",") i++; } eat(")"); return { fn: t.id, args }; }
    if (t.id || t.op === "{") {
      let name = null; if (t.id) { name = t.id; i++; } const ms = [];
      if (peek() && peek().op === "{") { i++; while (peek() && peek().op !== "}") { const k = eat().id; const op = eat().op; const v = eat().s; ms.push({ k, op, v }); if (peek() && peek().op === ",") i++; } eat("}"); }
      let range = null; if (peek() && peek().op === "[") { i++; range = Sim.docker.secs(eat().d); eat("]"); }
      return { sel: name, ms, range };
    }
    throw new Error(`unexpected ${t.op || t.s}`);
  };
  const expr = minP => { let l = primary(); for (;;) { const t = peek(); const op = t && (t.op || (["and", "or", "unless"].includes(t.id) ? t.id : null)); if (!op || !prec[op] || prec[op] < minP) return l; i++; if (peek() && peek().id === "bool") i++; const r = expr(prec[op] + 1); l = { bin: op, l, r }; } };
  try { const ast = expr(0); if (i < T.length) throw new Error(`unexpected ${T[i].op || T[i].id || T[i].n}`); return { ast }; } catch (e) { return { err: e.message }; }
};
const lkey = l => Object.keys(l).filter(k => k !== "__name__").sort().map(k => `${k}="${l[k]}"`).join(",");
O.eval = (st, ast, now) => {
  const selSeries = n => Object.values(st.series).filter(s => (!n.sel || s.labels.__name__ === n.sel) && n.ms.every(m => { const v = s.labels[m.k] ?? ""; return m.op === "=" ? v === m.v : m.op === "!=" ? v !== m.v : m.op === "=~" ? new RegExp("^(?:" + m.v + ")$").test(v) : !new RegExp("^(?:" + m.v + ")$").test(v); }));
  const ev = n => {
    if (n.num !== undefined) return { scalar: n.num };
    if (n.sel !== undefined) { if (n.range) return { range: selSeries(n).map(s => ({ labels: s.labels, pts: s.samples.filter(([t]) => t > now - n.range / 2 && t <= now) })).filter(r => r.pts.length) }; return { vec: selSeries(n).map(s => { const last = s.samples[s.samples.length - 1]; return last && now - last[0] < 150 ? { labels: s.labels, v: last[1] } : null; }).filter(Boolean) }; }
    if (n.fn) {
      const a = n.args.map(ev);
      if (["rate", "irate", "increase"].includes(n.fn)) { const r = a[0].range; if (!r) throw new Error(`expected type range vector in call to function "${n.fn}", got instant vector`); return { vec: r.filter(x => x.pts.length >= 2).map(x => { let inc = 0; const P = n.fn === "irate" ? x.pts.slice(-2) : x.pts; for (let k = 1; k < P.length; k++) inc += P[k][1] >= P[k - 1][1] ? P[k][1] - P[k - 1][1] : P[k][1]; const secs = (P[P.length - 1][0] - P[0][0]) * 2 || 1; const lbl = { ...x.labels }; delete lbl.__name__; return { labels: lbl, v: n.fn === "increase" ? inc * (n.args[0].range / secs) : inc / secs }; }) }; }
      if (n.fn === "avg_over_time" || n.fn === "max_over_time") return { vec: a[0].range.map(x => { const lbl = { ...x.labels }; delete lbl.__name__; const vs = x.pts.map(p => p[1]); return { labels: lbl, v: n.fn === "avg_over_time" ? vs.reduce((s, v) => s + v, 0) / vs.length : Math.max(...vs) }; }) };
      if (n.fn === "histogram_quantile") { const q = a[0].scalar, groups = {}; for (const s of a[1].vec) { const lb = { ...s.labels }; const le = lb.le; delete lb.le; const k = lkey(lb); (groups[k] = groups[k] || { labels: lb, b: [] }).b.push([le === "+Inf" ? Infinity : Number(le), s.v]); } return { vec: Object.values(groups).map(g => { const b = g.b.sort((x, y) => x[0] - y[0]); const tot = b[b.length - 1][1]; if (!tot) return { labels: g.labels, v: NaN }; const rank = q * tot; let prevLe = 0, prevC = 0; for (const [le, c] of b) { if (c >= rank) { if (le === Infinity) return { labels: g.labels, v: prevLe }; return { labels: g.labels, v: prevLe + (le - prevLe) * ((rank - prevC) / ((c - prevC) || 1)) }; } prevLe = le; prevC = c; } return { labels: g.labels, v: prevLe }; }) }; }
      if (n.fn === "abs" || n.fn === "round") return { vec: a[0].vec.map(s => ({ labels: s.labels, v: n.fn === "abs" ? Math.abs(s.v) : Math.round(s.v) })) };
      if (n.fn === "absent") return { vec: a[0].vec.length ? [] : [{ labels: {}, v: 1 }] };
    }
    if (n.agg) { const v = ev(n.e).vec; if (!v) throw new Error("expected instant vector in aggregation"); const groups = {}; for (const s of v) { const lb = {}; if (n.without) { Object.assign(lb, s.labels); n.by.forEach(k => delete lb[k]); delete lb.__name__; } else n.by.forEach(k => { if (s.labels[k] !== undefined) lb[k] = s.labels[k]; }); const k = lkey(lb); (groups[k] = groups[k] || { labels: lb, vs: [] }).vs.push(s.v); } return { vec: Object.values(groups).map(g => ({ labels: g.labels, v: n.agg === "sum" ? g.vs.reduce((s, x) => s + x, 0) : n.agg === "avg" ? g.vs.reduce((s, x) => s + x, 0) / g.vs.length : n.agg === "max" ? Math.max(...g.vs) : n.agg === "min" ? Math.min(...g.vs) : g.vs.length })) }; }
    if (n.bin) {
      const l = ev(n.l), r = ev(n.r); const f = (x, y) => ({ "+": x + y, "-": x - y, "*": x * y, "/": x / y, "%": x % y, "^": x ** y, ">": x > y, "<": x < y, ">=": x >= y, "<=": x <= y, "==": x === y, "!=": x !== y }[n.bin]);
      const cmp = [">", "<", ">=", "<=", "==", "!="].includes(n.bin);
      if (l.scalar !== undefined && r.scalar !== undefined) return { scalar: Number(f(l.scalar, r.scalar)) };
      if (r.scalar !== undefined) return { vec: l.vec.map(s => cmp ? (f(s.v, r.scalar) ? s : null) : { labels: s.labels, v: f(s.v, r.scalar) }).filter(Boolean) };
      if (l.scalar !== undefined) return { vec: r.vec.map(s => cmp ? (f(l.scalar, s.v) ? { labels: s.labels, v: l.scalar } : null) : { labels: s.labels, v: f(l.scalar, s.v) }).filter(Boolean) };
      if (n.bin === "and") { const ks = new Set(r.vec.map(s => lkey(s.labels))); return { vec: l.vec.filter(s => ks.has(lkey(s.labels))) }; }
      if (n.bin === "or") { const ks = new Set(l.vec.map(s => lkey(s.labels))); return { vec: [...l.vec, ...r.vec.filter(s => !ks.has(lkey(s.labels)))] }; }
      const idx = {}; r.vec.forEach(s => (idx[lkey(s.labels)] = s));
      return { vec: l.vec.map(s => { const o = idx[lkey(s.labels)] || (r.vec.length === 1 && !lkey(r.vec[0].labels) ? r.vec[0] : null); if (!o) return null; const v = f(s.v, o.v); return cmp ? (v ? s : null) : { labels: (() => { const lb = { ...s.labels }; delete lb.__name__; return lb; })(), v }; }).filter(Boolean) };
    }
    throw new Error("unsupported expression");
  };
  return ev(ast);
};
O.fmtVal = v => Number.isNaN(v) ? "NaN" : Math.abs(v) >= 100 || Number.isInteger(v) ? String(Math.round(v * 1000) / 1000) : String(Number(v.toPrecision(6)));
// scrape, evaluate rules, notify Alertmanager; ship logs to Loki
O.containers = (w, kind) => Object.values(w.hosts).flatMap(h => h.docker ? Object.values(h.docker.ctrs).filter(c => c.state === "running" && c.obsKind === kind && c.obs) : []);
Sim.tickers.push({ name: "observability", run(w) {
  for (const c of O.containers(w, "prometheus")) {
    const st = c.obs, cfg = st.cfg; const iv = Math.max(1, Math.round(Sim.docker.secs((cfg.global || {}).scrape_interval || "15s") / 2));
    if (w.tick < st.next) continue; st.next = w.tick + iv;
    for (const sc of cfg.scrape_configs || []) for (const sg of sc.static_configs || []) for (const tgt of sg.targets || []) {
      const r = Net.request(w, c, `http://${tgt}${sc.metrics_path || "/metrics"}`, { inner: true });
      const base = { job: sc.job_name, instance: tgt, ...(sg.labels || {}) };
      const put = (name, labels, v) => { const lb = { __name__: name, ...labels, ...base }; const k = name + "{" + lkey(lb) + "}"; const s = st.series[k] = st.series[k] || { labels: lb, samples: [] }; s.samples.push([w.tick, v]); if (s.samples.length > 240) s.samples.splice(0, 60); };
      const up = r.ok && r.status === 200; put("up", {}, up ? 1 : 0);
      if (!up) continue;
      for (const line of r.body.split("\n")) { const mm = line.match(/^([a-zA-Z_:][\w:]*)(?:\{([^}]*)\})?\s+([-\d.e+NaInf]+)/); if (!mm) continue; const lb = {}; (mm[2] || "").replace(/(\w+)="([^"]*)"/g, (z, k, v) => (lb[k] = v)); put(mm[1], lb, Number(mm[3])); }
    }
    // alert rules
    for (const rule of st.rules) {
      let res = []; try { res = O.eval(st, rule.ast, w.tick).vec || []; } catch (e) { res = []; }
      const a = st.alerts[rule.alert] = st.alerts[rule.alert] || { state: "inactive" };
      if (res.length) { if (a.state === "inactive") { a.state = "pending"; a.since = w.tick; } if (a.state === "pending" && w.tick - a.since >= rule.forTicks) { a.state = "firing"; a.firedAt = w.tick; } a.value = res[0].v; a.labels = { alertname: rule.alert, ...(rule.labels || {}), ...res[0].labels }; a.annotations = Object.fromEntries(Object.entries(rule.annotations || {}).map(([k, v]) => [k, String(v).replace(/\{\{\s*\$value\s*(\|\s*humanizePercentage\s*)?\}\}/g, (m, p) => p ? (res[0].v * 100).toFixed(1) + "%" : O.fmtVal(res[0].v))])); }
      else if (a.state !== "inactive") { const was = a.state; a.state = "inactive"; if (was === "firing") { a.resolvedAt = w.tick; O.notify(w, c, a, "resolved"); } }
      if (a.state === "firing") O.notify(w, c, a, "firing");
    }
  }
  for (const c of O.containers(w, "promtail")) {
    const st = c.obs, dh = w.hosts[c.dockerHost]; if (!c.mounts.some(m => m.target === "/var/run/docker.sock")) continue;
    const url = ((st.cfg.clients || [])[0] || {}).url; if (!url) continue;
    const loki = (() => { const u = Net.parseUrl(url); const r = Net.resolve(w, c, u.host); if (r.err) return null; const n = Net.find(w, r.ip); return n && n.host && n.host.obsKind === "loki" ? n.host : null; })(); if (!loki) continue;
    for (const src of Object.values(dh.docker.ctrs)) { if (src.obsKind) continue; const cur = st.cursor[src.id] || 0; const fresh = src.logs.filter(l => l.t >= cur && l.t < w.tick); if (!fresh.length) continue; st.cursor[src.id] = w.tick; const labels = { container: src.cname, service: src.svc || src.cname, project: src.project || "", job: "docker" }; const k = lkey(labels); const s = loki.obs.loki[k] = loki.obs.loki[k] || { labels, entries: [] }; fresh.forEach(l => s.entries.push([l.t, l.s])); if (s.entries.length > 500) s.entries.splice(0, 200); }
  }
} });
O.notify = (w, prom, a, status) => {
  const am = ((prom.obs.cfg.alerting || {}).alertmanagers || []).flatMap(x => (x.static_configs || []).flatMap(s => s.targets || []))[0]; if (!am) return;
  const u = Net.parseUrl("http://" + am); const r = Net.resolve(w, prom, u.host); if (r.err) return; const n = Net.find(w, r.ip); const amc = n && n.host && n.host.obsKind === "alertmanager" ? n.host : null; if (!amc) return;
  const fp = lkey(a.labels); const cur = amc.obs.am.alerts[fp];
  if (status === "firing" && (!cur || cur.status !== "firing")) { amc.obs.am.alerts[fp] = { labels: a.labels, annotations: a.annotations, startsAt: w.tick, status: "firing" }; O.page(w, amc, amc.obs.am.alerts[fp]); }
  if (status === "resolved" && cur && cur.status === "firing") { cur.status = "resolved"; cur.endsAt = w.tick; O.page(w, amc, cur); }
};
O.silenced = (amc, labels, w) => amc.obs.am.silences.some(s => s.until > w.tick && s.matchers.every(m => (labels[m.k] || "") === m.v));
O.page = (w, amc, al) => { if (O.silenced(amc, al.labels, w)) return; (w.pager = w.pager || []).push({ t: w.tick, status: al.status, name: al.labels.alertname, severity: al.labels.severity || "page", summary: (al.annotations || {}).summary || "", id: (w.pager || []).length + 1 }); };
// HTTP APIs
Net.handlers.prometheus = (w, c, p, req) => {
  const u = req.path; const q = decodeURIComponent((u.match(/[?&]query=([^&]*)/) || [])[1] || "").replace(/\+/g, " ");
  if (/^\/-\/(ready|healthy)/.test(u)) return resp(200, "Prometheus Server is Ready.\n");
  if (/^\/-\/reload/.test(u)) { const L = O.load(w, c); if (L.err) return resp(500, L.err); c.obs.cfg = L.cfg; c.obs.rules = L.rules; return resp(200, ""); }
  if (/^\/api\/v1\/query/.test(u)) { const P = O.parse(q); if (P.err) return resp(400, JSON.stringify({ status: "error", errorType: "bad_data", error: `invalid parameter "query": ${P.err}` }), "application/json"); let r; try { r = O.eval(c.obs, P.ast, w.tick); } catch (e) { return resp(400, JSON.stringify({ status: "error", errorType: "bad_data", error: e.message }), "application/json"); } return resp(200, JSON.stringify({ status: "success", data: r.scalar !== undefined ? { resultType: "scalar", result: [Sim.now(w) / 1000, String(r.scalar)] } : { resultType: "vector", result: (r.vec || []).map(s => ({ metric: s.labels, value: [Sim.now(w) / 1000, O.fmtVal(s.v)] })) } }), "application/json"); }
  if (/^\/api\/v1\/targets/.test(u)) return resp(200, JSON.stringify({ status: "success", data: { activeTargets: Object.values(c.obs.series).filter(s => s.labels.__name__ === "up").map(s => ({ labels: { job: s.labels.job, instance: s.labels.instance }, health: s.samples[s.samples.length - 1][1] ? "up" : "down", lastScrape: Sim.iso(SIM_BASE + s.samples[s.samples.length - 1][0] * SIM_TICK_MS) })) } }), "application/json");
  if (/^\/api\/v1\/(alerts|rules)/.test(u)) return resp(200, JSON.stringify({ status: "success", data: { alerts: Object.entries(c.obs.alerts).filter(([, a]) => a.state !== "inactive").map(([n, a]) => ({ labels: a.labels, annotations: a.annotations, state: a.state, value: O.fmtVal(a.value) })) } }), "application/json");
  return resp(200, "<html><title>Prometheus Time Series Collection and Processing Server</title></html>", "text/html");
};
Net.handlers.alertmanager = (w, c, p, req) => /^\/api\/v2\/alerts/.test(req.path) ? resp(200, JSON.stringify(Object.values(c.obs.am.alerts).filter(a => a.status === "firing").map(a => ({ labels: a.labels, annotations: a.annotations, status: { state: O.silenced(c, a.labels, w) ? "suppressed" : "active" } }))), "application/json") : resp(200, "<title>Alertmanager</title>", "text/html");
Net.handlers.loki = (w, c, p, req) => /^\/ready/.test(req.path) ? resp(200, "ready\n") : resp(200, "{}", "application/json");
Net.handlers.grafana = () => resp(302, "", "text/html", { Location: "/login" });
Net.handlers.promtail = () => resp(200, "promtail\n");
// find a service through a URL from the laptop (the CLIs talk HTTP to the published ports)
O.byUrl = (x, url, kind) => { const u = Net.parseUrl(url); const r = Net.resolve(x.w, x.h, u.host); if (r.err) return { err: `dial tcp: lookup ${u.host}: no such host` }; const c = Net.connect(x.w, x.h, r.ip, u.port); if (c.err) return { err: `Post "${url}": dial tcp ${r.ip}:${u.port}: connect: connection refused` }; if (!c.host || c.host.obsKind !== kind) return { err: `unexpected response from ${url} (that's not ${kind})` }; return { c: c.host }; };
Object.assign(Sim.cmds, {
  promtool(x, a) {
    const [sub, what, ...r] = a;
    if (sub === "check" && (what === "config" || what === "rules")) { const t = FS.read(x.h, Sim.resolvePath(x.f, r[0] || "")); if (t == null) { x.error(`  FAILED: open ${r[0]}: no such file or directory`); return 1; } const y = Parse.yaml(t); if (!y.ok) { x.error(`Checking ${r[0]}\n  FAILED: parsing YAML file ${r[0]}: yaml: line ${y.line}: ${y.error}`); return 1; } if (what === "rules") { let n = 0; for (const g of (y.value || {}).groups || []) for (const rr of g.rules || []) { const P = O.parse(String(rr.expr || "")); if (P.err) { x.error(`Checking ${r[0]}\n  FAILED:\n${r[0]}: group "${g.name}", rule ${n + 1}, "${rr.alert || rr.record}": could not parse expression: ${P.err}`); return 1; } n++; } x.print(`Checking ${r[0]}\n  SUCCESS: ${n} rules found`); return 0; } x.print(`Checking ${r[0]}\n  SUCCESS: ${r[0]} is valid prometheus config file syntax`); return 0; }
    if (sub === "query" && what === "instant") {
      const [url, q] = r; const t = O.byUrl(x, url || "http://localhost:9090", "prometheus"); if (t.err) { x.error(`Error querying Prometheus: ${t.err}`); return 1; }
      const P = O.parse(q || ""); if (P.err) { x.error(`query error: bad_data: invalid parameter "query": ${P.err}`); return 1; }
      let res; try { res = O.eval(t.c.obs, P.ast, x.w.tick); } catch (e) { x.error(`query error: bad_data: ${e.message}`); return 1; }
      if (res.scalar !== undefined) { x.print(`scalar: ${O.fmtVal(res.scalar)} @[${Math.round(Sim.now(x.w) / 1000)}]`); return 0; }
      if (!res.vec.length) { x.print(C.dim("(empty result: no series matched, or not enough samples yet: wait a scrape or two)")); return 0; }
      res.vec.forEach(s => x.print(`${s.labels.__name__ || ""}{${lkey(s.labels).replace(/,/g, ", ")}} => ${O.fmtVal(s.v)} @[${Math.round(Sim.now(x.w) / 1000)}]`)); return 0;
    }
    x.print("usage: promtool [<flags>] <command>\n\nCommands:\n  check config <files>\n  check rules <files>\n  query instant <server> <expr>"); return sub ? 1 : 0;
  },
  amtool(x, a) {
    const [f, ops] = flags(a, "alertmanager.url: duration: comment: author:"); const url = f["alertmanager.url"] || x.f.env.ALERTMANAGER_URL || "http://localhost:9093";
    if (ops[0] === "check-config") { const t = FS.read(x.h, Sim.resolvePath(x.f, ops[1] || "")); const y = t && Parse.yaml(t); if (!y || !y.ok || !y.value || !y.value.route) { x.error(`Checking '${ops[1]}'  FAILED: ${!t ? "no such file" : !y.ok ? y.error : "no route provided in config"}`); return 1; } x.print(`Checking '${ops[1]}'  SUCCESS\nFound:\n - global config\n - route\n - ${(y.value.receivers || []).length} receivers\n - 0 templates`); return 0; }
    const t = O.byUrl(x, url, "alertmanager"); if (t.err) { x.error(`amtool: error: ${t.err}`); return 1; }
    const am = t.c.obs.am;
    if (ops[0] === "alert" && (!ops[1] || ops[1] === "query")) { const act = Object.values(am.alerts).filter(al => al.status === "firing" && !O.silenced(t.c, al.labels, x.w)); x.print(Sim.table([["Alertname", "Starts At", "Summary", "State"], ...act.map(al => [al.labels.alertname, Sim.fmtDate(SIM_BASE + al.startsAt * SIM_TICK_MS), (al.annotations || {}).summary || "", "active"])])); return 0; }
    if (ops[0] === "silence" && ops[1] === "add") { const matchers = ops.slice(2).map(s => { const [k, v] = s.split("="); return { k, v: (v || "").replace(/^["']|["']$/g, "") }; }); if (!matchers.length) { x.error("amtool: error: no matchers specified"); return 1; } const id = `${Sim.hex(x.w, 8)}-${Sim.hex(x.w, 4)}-${Sim.hex(x.w, 4)}-${Sim.hex(x.w, 4)}-${Sim.hex(x.w, 12)}`; am.silences.push({ id, matchers, until: x.w.tick + Math.round(Sim.docker.secs(f.duration || "1h") / 2), comment: f.comment || "", by: f.author || "dev" }); x.print(id); return 0; }
    if (ops[0] === "silence" && (ops[1] === "query" || !ops[1])) { x.print(Sim.table([["ID", "Matchers", "Ends At", "Created By", "Comment"], ...am.silences.filter(s => s.until > x.w.tick).map(s => [s.id, s.matchers.map(m => `${m.k}="${m.v}"`).join(" "), Sim.fmtDate(SIM_BASE + s.until * SIM_TICK_MS), s.by, s.comment])])); return 0; }
    if (ops[0] === "silence" && ops[1] === "expire") { am.silences.forEach(s => { if (s.id === ops[2]) s.until = x.w.tick; }); return 0; }
    x.print("usage: amtool [<flags>] <command>\n\nCommands:\n  alert query\n  silence add|query|expire\n  check-config <file>"); return 1;
  },
  logcli(x, a) {
    const [f, ops] = flags(a, "addr: limit: since: o: output:"); const url = f.addr || x.f.env.LOKI_ADDR || "http://localhost:3100";
    const t = O.byUrl(x, url, "loki"); if (t.err) { x.error(`Error doing request: ${t.err}`); return 1; }
    const lk = t.c.obs.loki;
    if (ops[0] === "labels") { const k = ops[1]; const all = Object.values(lk).map(s => s.labels); x.print(k ? [...new Set(all.map(l => l[k]).filter(Boolean))].join("\n") : [...new Set(all.flatMap(l => Object.keys(l)))].sort().join("\n")); return 0; }
    if (ops[0] !== "query" || !ops[1]) { x.print("usage: logcli [<flags>] <command>\n\nCommands:\n  query '<LogQL>'\n  labels [name]"); return 1; }
    const q = ops[1]; const sm = q.match(/^\s*\{([^}]*)\}(.*)$/); if (!sm) { x.error(`Query failed: parse error at line 1, col 1: syntax error: unexpected IDENTIFIER, expecting {`); return 1; }
    const matchers = []; sm[1].replace(/(\w+)\s*(=~|!=|=)\s*"([^"]*)"/g, (z, k, op, v) => matchers.push({ k, op, v }));
    let rows = Object.values(lk).filter(s => matchers.every(m => m.op === "=" ? s.labels[m.k] === m.v : m.op === "!=" ? s.labels[m.k] !== m.v : new RegExp("^(?:" + m.v + ")$").test(s.labels[m.k] || ""))).flatMap(s => s.entries.map(([tt, line]) => ({ t: tt, line, labels: s.labels })));
    const stages = sm[2].trim(); let json = false; const re = /\|\s*(=|~)\s*"([^"]*)"|!\s*(=|~)\s*"([^"]*)"|\|\s*json|\|\s*(\w+)\s*(>=|<=|==|!=|=|>|<)\s*"?([\w.-]+)"?/g; let m;
    while ((m = re.exec(stages))) {
      if (m[1]) rows = rows.filter(r => m[1] === "=" ? r.line.includes(m[2]) : new RegExp(m[2]).test(r.line));
      else if (m[3]) rows = rows.filter(r => m[3] === "=" ? !r.line.includes(m[4]) : !new RegExp(m[4]).test(r.line));
      else if (/json/.test(m[0])) { json = true; rows = rows.map(r => { try { return { ...r, fields: JSON.parse(r.line) }; } catch (e) { return { ...r, fields: { __error__: "JSONParserErr" } }; } }); }
      else if (m[5]) { const [k, op, v] = [m[5], m[6], m[7]]; rows = rows.filter(r => { const fv = (r.fields || {})[k] ?? r.labels[k]; if (fv === undefined) return false; const n1 = Number(fv), n2 = Number(v); const num = !isNaN(n1) && !isNaN(n2); return { ">=": num && n1 >= n2, "<=": num && n1 <= n2, ">": num && n1 > n2, "<": num && n1 < n2, "==": String(fv) === v, "=": String(fv) === v, "!=": String(fv) !== v }[op]; }); }
    }
    const limit = Number(f.limit || 30); rows = rows.sort((p, q2) => q2.t - p.t).slice(0, limit);
    x.error(`${C.dim(`2026/12/02 ${Sim.fmtTime(Sim.now(x.w))} ${url}/loki/api/v1/query_range?direction=BACKWARD&limit=${limit}&query=${encodeURIComponent(q).slice(0, 60)}...`)}`);
    if (!rows.length) { x.print(C.dim("(no log lines matched)")); return 0; }
    rows.forEach(r => x.print(`${Sim.iso(SIM_BASE + r.t * SIM_TICK_MS)} ${C.dim("{" + lkey(r.labels).replace(/,/g, ", ") + "}")} ${r.line}`)); return 0;
  },
  // load generator (rakyll/hey syntax)
  hey(x, a) {
    const [f, ops] = flags(a, "n: c: z: m:"); const url = ops[0]; if (!url) { x.print("Usage: hey [options...] <url>\n\nOptions:\n  -n  Number of requests to run. Default is 200.\n  -c  Number of workers to run concurrently. Default is 50."); return 1; }
    const n = Math.min(Number(f.n || 200), 3000), conc = Number(f.c || 50); const perTick = 50; const codes = {}; const lat = []; let errs = 0; x.slow();
    for (let i = 0; i < n; i++) { const r = Net.request(x.w, x.h, url, { inner: true, noFx: true }); if (r.ok) { codes[r.status] = (codes[r.status] || 0) + 1; Sim.obs.http(x.w, { }, r); } else errs++; lat.push(0.003 + Sim.rand(x.w) * 0.02 + (r.ok && r.status >= 500 ? 0.03 : 0)); if ((i + 1) % perTick === 0) Sim.tick(x.w, 1); }
    Sim.fx(x.w, { type: "packet", path: Net.request(x.w, x.h, url, { inner: true }).hops || [], ok: !errs, label: `×${n}` });
    lat.sort((p, q) => p - q); const tot = Math.max(0.5, n / perTick * 2);
    x.print(`\nSummary:\n  Total:\t${tot.toFixed(4)} secs\n  Slowest:\t${lat[lat.length - 1].toFixed(4)} secs\n  Fastest:\t${lat[0].toFixed(4)} secs\n  Average:\t${(lat.reduce((s, v) => s + v, 0) / lat.length).toFixed(4)} secs\n  Requests/sec:\t${(n / tot).toFixed(4)}\n\nLatency distribution:\n  50% in ${lat[Math.floor(n * 0.5)].toFixed(4)} secs\n  95% in ${lat[Math.floor(n * 0.95)].toFixed(4)} secs\n  99% in ${lat[Math.floor(n * 0.99)].toFixed(4)} secs\n\nStatus code distribution:\n${Object.entries(codes).map(([k, v]) => `  [${k}]\t${v} responses`).join("\n")}${errs ? `\n\nError distribution:\n  [${errs}]\tdial tcp: connection refused` : ""}`);
    return 0;
  },
  truncate(x, a) { const [f, ops] = flags(a, "s:"); if (f.s == null) { x.error("truncate: you must specify either '--size' or '--reference'"); return 1; } for (const t of ops) { const p = Sim.resolvePath(x.f, t), n = FS.get(x.h, p); if (!n) { if (a.includes("-c")) continue; FS.write(x.h, p, "", { o: x.user }); continue; } if (!FS.can(x.h, x.user, p, 2)) { x.error(`truncate: cannot open '${t}' for writing: Permission denied`); return 1; } n.c = ""; delete n.sz; } return 0; }
});
Sim.pkgs.hey = { v: "0.1.4", size: "3 MB" };
["promtool", "amtool", "logcli"].forEach(n => (Sim.pkgs[n] = { v: "1.0", size: "30 MB" }));
// UI series: prefer what's recorded for every request (includes hey load)
{ const prev = O.http; O.http = (w, req, r) => prev(w, req, r); }
{ const prevReq = Net.request; Net.request = (w, from, url, o = {}) => { if (o.noFx) { const save = w.fx.length; const r = prevReq(w, from, url, o); w.fx.length = save; return r; } return prevReq(w, from, url, o); }; }

/* ---------- deleted-but-open files keep using disk (lsof +L1) ---------- */
{ const rmFn = Sim.cmds.rm; Sim.cmds.rm = (x, a) => { const targets = a.filter(s => !s.startsWith("-")).map(t => Sim.resolvePath(x.f, t)); const held = targets.map(p => ({ p, n: FS.get(x.h, p) })).filter(z => z.n && z.n.sz && (x.h.procs || []).some(q => (q.open || []).includes(z.p))); const code = rmFn(x, a); for (const z of held) if (!FS.get(x.h, z.p)) { const q = x.h.procs.find(q2 => (q2.open || []).includes(z.p)); (x.h.ghosts = x.h.ghosts || []).push({ path: z.p, sz: z.n.sz, pid: q.pid }); } return code; }; }
{ const du = Sim.diskUsed; Sim.diskUsed = h => du(h) + (h.ghosts || []).filter(g => (h.procs || []).some(q => q.pid === g.pid)).reduce((s, g) => s + g.sz, 0); }
{ const lsof = Sim.cmds.lsof; Sim.cmds.lsof = (x, a) => { if (a.includes("+L1") || a.includes("-nP") && a.includes("+L1")) { const gs = (x.h.ghosts || []).filter(g => x.h.procs.some(q => q.pid === g.pid)); if (!gs.length) return 1; x.print(Sim.table([["COMMAND", "PID", "USER", "FD", "TYPE", "SIZE/OFF", "NLINK", "NAME"], ...gs.map(g => { const q = x.h.procs.find(z => z.pid === g.pid); return [q.cmd.split(" ")[0].split("/").pop(), q.pid, q.user, "21w", "REG", g.sz, 0, `${g.path} (deleted)`]; })])); return 0; } return lsof(x, a); }; }

/* ---------- certbot (Let's Encrypt for nginx) ---------- */
Sim.pkgs.certbot = { v: "2.9.0-1", size: "1.1 MB" };
Sim.cmds.certbot = (x, a) => {
  if (!x.root) Sim.die(1, "The following error was encountered:\n[Errno 13] Permission denied: '/var/log/letsencrypt/.certbot.lock'\nEither run as root, or set --config-dir, --work-dir, and --logs-dir to writeable paths.");
  const h = x.h, w = x.w; const sub = a[0] && !a[0].startsWith("-") ? a[0] : "certonly";
  const domains = FS.ls(h, "/etc/letsencrypt/renewal").map(n => n.replace(/\.conf$/, ""));
  const certOf = d => Sim.pemCert(FS.read(h, `/etc/letsencrypt/live/${d}/fullchain.pem`));
  if (sub === "certificates") { x.print("Saving debug log to /var/log/letsencrypt/letsencrypt.log\n\n- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -\nFound the following certs:\n" + domains.map(d => { const c = certOf(d); const days = Math.floor((c.na - Sim.now(w)) / 86400000); return `  Certificate Name: ${d}\n    Domains: ${c.sans.join(" ")}\n    Expiry Date: ${Sim.iso(c.na).replace("T", " ").replace("Z", "+00:00")} (${days < 0 ? C.red("INVALID: EXPIRED") : `VALID: ${days} days`})\n    Certificate Path: /etc/letsencrypt/live/${d}/fullchain.pem\n    Private Key Path: /etc/letsencrypt/live/${d}/privkey.pem`; }).join("\n")); return 0; }
  if (sub === "renew") {
    x.slow(); x.print("Saving debug log to /var/log/letsencrypt/letsencrypt.log\n\n- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -");
    let fails = 0;
    for (const d of domains) {
      const c = certOf(d); x.print(`Processing /etc/letsencrypt/renewal/${d}.conf\n- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -`);
      if (c.na - Sim.now(w) > 30 * 86400000 && !a.includes("--force-renewal")) { x.print(`Certificate not yet due for renewal`); continue; }
      const ips = Net.authoritative(w, d, "A").answers.filter(r => r.type === "A").map(r => r.value);
      const ca = { name: "acme-ca", kind: "host", ip: "192.0.2.250", procs: [], fs: {}, users: {} };
      const ok = ips.includes(h.ip) && !Net.connect(w, ca, h.ip, 80).err;
      if (!ok) { fails++; x.print(`Renewing an existing certificate for ${d}\n\nCertbot failed to authenticate some domains (authenticator: nginx). The Certificate Authority reported these problems:\n  Domain: ${d}\n  Type:   connection\n  Detail: ${h.ip}: Fetching http://${d}/.well-known/acme-challenge/x: Timeout during connect (likely firewall problem)\n\nHint: The Certificate Authority failed to verify the temporary nginx configuration changes made by Certbot. Ensure the listed domains point to this nginx server and that it is accessible from the internet.`); continue; }
      FS.write(h, `/etc/letsencrypt/live/${d}/fullchain.pem`, Sim.certPem(Sim.mkCert(w, d, { issuer: "C=US; O=Sim Encrypt; CN=R11" })));
      x.print(`Renewing an existing certificate for ${d}\n\n- - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - - -\nCongratulations, all renewals succeeded:\n  /etc/letsencrypt/live/${d}/fullchain.pem (success)`);
      if (h.units.nginx && h.units.nginx.active === "active" && a.some(s => /deploy-hook.*reload/.test(s))) Sim.reloaders.nginx(w, h);
    }
    return fails ? 1 : 0;
  }
  x.print("certbot [SUBCOMMAND] [options] [-d DOMAIN]\n\n  renew          Renew all previously obtained certificates that are near expiry\n  certificates   Display information about certificates you have"); return 0;
};
