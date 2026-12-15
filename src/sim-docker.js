/* ===================== Academy simulator: containers =====================
   docker build really reads your Dockerfile (base image, COPY sources, USER, HEALTHCHECK, multi-stage, layer cache).
   Containers are little host-like objects (own fs, users, processes, IP) on a bridge network, with published
   ports, healthchecks, restart policies and volumes. Plus Compose, a registry, Trivy, and a tiny Postgres. */
const Dk = Sim.docker = {};
const ALPINE_USERS = { root: 0, nobody: 65534 };
// Base images: size (MB), distro, users, tools, known vulnerabilities (CRITICAL/HIGH/MEDIUM/LOW)
Dk.bases = {
  "node:22": { size: 1120, distro: "debian", node: true, users: ["root", "node"], tools: ["sh", "bash", "curl", "wget", "apt-get"], vulns: [3, 41, 118, 290], digest: "a1f9" },
  "node:22-bookworm": { alias: "node:22" }, "node:latest": { alias: "node:22" }, node: { alias: "node:22" },
  "node:22-slim": { size: 226, distro: "debian", node: true, users: ["root", "node"], tools: ["sh", "bash", "apt-get"], vulns: [0, 4, 21, 58], digest: "b7c2" },
  "node:22-alpine": { size: 158, distro: "alpine", node: true, users: ["root", "node", "nobody"], tools: ["sh", "wget", "apk"], vulns: [0, 0, 1, 2], digest: "c3d4" },
  "node:20-alpine": { size: 135, distro: "alpine", node: true, users: ["root", "node", "nobody"], tools: ["sh", "wget", "apk"], vulns: [0, 1, 2, 3], digest: "c3d5" },
  "node:18": { size: 1090, distro: "debian", node: true, users: ["root", "node"], tools: ["sh", "bash", "curl", "wget", "apt-get"], vulns: [9, 77, 160, 300], digest: "d18e" },
  "gcr.io/distroless/nodejs22-debian12": { size: 128, distro: "distroless", node: true, users: ["root", "nonroot"], tools: [], vulns: [0, 0, 2, 6], digest: "e5f6", entry: ["/nodejs/bin/node"] },
  "gcr.io/distroless/nodejs22-debian12:nonroot": { size: 128, distro: "distroless", node: true, users: ["root", "nonroot"], tools: [], vulns: [0, 0, 2, 6], digest: "e5f7", user: "nonroot", entry: ["/nodejs/bin/node"] },
  "alpine:3.20": { size: 8, distro: "alpine", users: ["root", "nobody"], tools: ["sh", "wget", "apk"], vulns: [0, 0, 0, 1], digest: "f001", cmd: ["/bin/sh"] }, alpine: { alias: "alpine:3.20" },
  "ubuntu:24.04": { size: 78, distro: "debian", users: ["root", "ubuntu"], tools: ["sh", "bash", "apt-get"], vulns: [0, 2, 10, 30], digest: "f002", cmd: ["/bin/bash"] }, ubuntu: { alias: "ubuntu:24.04" },
  "busybox:1.36": { size: 4, distro: "busybox", users: ["root", "nobody"], tools: ["sh", "wget"], vulns: [0, 0, 0, 0], digest: "f003", cmd: ["sh"] }, busybox: { alias: "busybox:1.36" },
  "postgres:16": { size: 432, distro: "debian", users: ["root", "postgres"], tools: ["sh", "bash", "psql", "pg_dump"], vulns: [1, 12, 40, 100], digest: "a016", kind: "postgres", expose: [5432] },
  "postgres:16-alpine": { size: 243, distro: "alpine", users: ["root", "postgres"], tools: ["sh", "psql", "pg_dump"], vulns: [0, 1, 3, 5], digest: "a017", kind: "postgres", expose: [5432] },
  postgres: { alias: "postgres:16" },
  "nginx:1.27-alpine": { size: 48, distro: "alpine", users: ["root", "nginx"], tools: ["sh", "wget"], vulns: [0, 0, 2, 4], digest: "a127", kind: "static", expose: [80] }, nginx: { alias: "nginx:1.27-alpine" },
  "caddy:2": { size: 49, distro: "alpine", users: ["root"], tools: ["sh", "wget", "caddy"], vulns: [0, 0, 1, 2], digest: "ca02", kind: "static", expose: [80, 443] }, caddy: { alias: "caddy:2" }, "caddy:2-alpine": { alias: "caddy:2" }
};
Dk.base = ref => { let b = Dk.bases[ref], n = ref; while (b && b.alias) { n = b.alias; b = Dk.bases[n]; } return b ? { ...b, name: n } : null; };
Dk.init = (w, h) => {
  if (h.docker) return h.docker;
  h.docker = { images: {}, tags: {}, ctrs: {}, vols: {}, nets: { bridge: { name: "bridge", subnet: "172.17.0", next: 2, builtin: true } }, cache: {}, logins: {}, netSeq: 18 };
  h.pkgs.docker = true; FS.write(h, "/usr/bin/docker", "ELF", { m: 0o755 });
  if (!h.users.root.groups.includes("docker")) Object.values(h.users).forEach(() => 0);
  h.units.docker = { active: "active", enabled: true, loaded: "builtin", desc: "Docker Application Container Engine", since: w.tick };
  FS.write(h, "/lib/systemd/system/docker.service", "[Unit]\nDescription=Docker Application Container Engine\n[Service]\nExecStart=/usr/bin/dockerd -H fd://\n[Install]\nWantedBy=multi-user.target\n");
  if (!h.procs.some(p => p.cmd.startsWith("/usr/bin/dockerd"))) Sim.spawn(w, h, { user: "root", cmd: "/usr/bin/dockerd -H fd:// --containerd=/run/containerd/containerd.sock", mem: 1.4, unit: "docker" });
  return h.docker;
};
Sim.daemons["/usr/bin/dockerd"] = (w, h) => { Dk.init(w, h); return { procs: [{ cmd: "/usr/bin/dockerd -H fd://", mem: 1.4 }] }; };
Sim.pkgs.docker = { v: "27.3.1-0ubuntu1", size: "28.6 MB", install: (w, h) => { Dk.init(w, h); FS.mkdir(h, "/var/lib/docker"); Sim.jlog(w, h, "systemd", "Started docker.service - Docker Application Container Engine."); } };
Sim.tickers.push({ name: "docker-init", init(w) { Dk.init(w, w.hosts.laptop); } });

/* ---------- helpers ---------- */
Dk.findImage = (d, ref) => {
  if (!ref) return null;
  const full = ref.includes(":") && !/:\d+\//.test(ref.split("/").pop()) ? ref : ref + ":latest";
  if (d.tags[full]) return d.images[d.tags[full]];
  if (d.tags[ref]) return d.images[d.tags[ref]];
  const byId = Object.values(d.images).find(i => i.id.startsWith(ref.replace(/^sha256:/, "")) && ref.length >= 4);
  return byId || null;
};
Dk.normRef = ref => (ref.includes(":") && !/:\d+$/.test(ref.split("/").pop()) ? ref : ref + ":latest");
Dk.ctr = (d, ref) => d && (d.ctrs[ref] || Object.values(d.ctrs).find(c => c.cname === ref || c.id.startsWith(ref) && ref.length >= 3));
Dk.tagsOf = (d, id) => Object.entries(d.tags).filter(([, v]) => v === id).map(([k]) => k);
Dk.age = (w, t) => { const s = (w.tick - t) * 2; return s < 60 ? `${s < 2 ? "Less than a" : s} second${s === 1 ? "" : "s"} ago`.replace("Less than a seconds", "Less than a second") : s < 3600 ? `${Math.floor(s / 60)} minute${s < 120 ? "" : "s"} ago` : `${Math.floor(s / 3600)} hour${s < 7200 ? "" : "s"} ago`; };
Dk.up = (w, t) => { const s = (w.tick - t) * 2; return s < 60 ? `${s < 2 ? "Less than a second" : s + " seconds"}` : s < 3600 ? `${Math.floor(s / 60)} minute${s < 120 ? "" : "s"}` : `${Math.floor(s / 3600)} hour${s < 7200 ? "" : "s"}`; };
Sim.ctrHost = (w, hostName, id) => { const h = w.hosts[hostName]; return h && h.docker ? h.docker.ctrs[id] || null : null; };
const prevMapId = Sim.mapId;
Sim.mapId = (w, h) => !h ? "?" : h.kind === "ctr" ? `${h.dockerHost}/${h.cname}` : h.kind === "pod" ? `pod:${h.cluster}/${h.pod}` : prevMapId(w, h);
// containers are reachable by IP from their docker host and from containers on the same network
Net.finders.push((w, ip) => { for (const h of Object.values(w.hosts)) if (h.docker) for (const c of Object.values(h.docker.ctrs)) if (c.state === "running" && Object.values(c.ips || {}).includes(ip)) return { kind: "ctr", host: c, id: Sim.mapId(w, c) }; return null; });
// service names / container names resolve inside a docker network (Compose's built-in DNS)
Net.resolvers.push((w, h, name) => {
  if (h.kind !== "ctr") return null;
  const d = w.hosts[h.dockerHost].docker;
  for (const c of Object.values(d.ctrs)) if (c.state === "running") for (const n of h.nets || []) if (n !== "bridge" && (c.nets || []).includes(n) && (c.cname === name || c.svc === name || (c.aliases || []).includes(name))) return c.ips[n];
  return null;
});

/* ---------- build ---------- */
Dk.ignore = (text, path) => { if (!text) return false; return text.split("\n").map(l => l.trim()).filter(l => l && !l.startsWith("#")).some(p => { const neg = p.startsWith("!"); if (neg) return false; const re = new RegExp("^" + p.replace(/^\//, "").replace(/\/$/, "").replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "§").replace(/\*/g, "[^/]*").replace(/§/g, ".*") + "(/.*)?$"); return re.test(path); }); };
Dk.contextFiles = (h, dir) => {
  const pre = dir === "/" ? "/" : dir + "/", ign = FS.read(h, pre + ".dockerignore"), out = {};
  for (const k of Object.keys(h.fs)) if (k.startsWith(pre) && h.fs[k].t === "f") { const rel = k.slice(pre.length); if (!Dk.ignore(ign, rel)) out[rel] = h.fs[k].c; }
  return out;
};
Dk.appInfo = (files, workdir, cmd) => {
  // what does this image run? Inspect the copied code (server.js, package.json scripts)
  const at = p => files[Sim.norm(workdir + "/" + p)] ?? files[Sim.norm(p)];
  let c = cmd ? cmd.slice() : null;
  if (c && c[0] === "npm" && (c[1] === "start" || (c[1] === "run" && c[2] === "start"))) { const pkg = at("package.json"); let start = null; try { start = JSON.parse(pkg).scripts.start; } catch (e) {} if (!pkg) return { missing: Sim.norm(workdir + "/package.json"), npm: true }; c = start ? start.split(" ") : ["node", "server.js"]; }
  if (c && /node$/.test(c[0])) { if (!c[1]) return { repl: true }; const script = c[1].startsWith("/") ? c[1] : Sim.norm(workdir + "/" + c[1]); const src = files[script]; if (src == null) return { missing: script }; return { name: "catshop", web: /createServer|listen\(/.test(src), bug: /\bBUG:crash\b/.test(src) ? "crash" : /\bBUG:500\b/.test(src) ? "500" : null, metrics: /\/metrics/.test(src), port: 3000 }; }
  return null;
};
Dk.build = (x, ctxDir, o) => {
  const h = x.h, d = Dk.init(x.w, h), w = x.w;
  const ctx = Sim.resolvePath(x.f, ctxDir || ".");
  if (!FS.isDir(h, ctx)) { x.error(`ERROR: unable to prepare context: path "${ctxDir}" not found`); return 1; }
  const dfPath = o.file ? Sim.resolvePath(x.f, o.file) : ctx + "/Dockerfile";
  const text = FS.read(h, dfPath);
  if (text == null) { x.error(`ERROR: failed to solve: failed to read dockerfile: open Dockerfile: no such file or directory`); return 1; }
  const P = Parse.dockerfile(text); x.slow();
  const out = [`[+] Building ${(2 + Sim.rand(w) * 8).toFixed(1)}s`, " => [internal] load build definition from " + Sim.basename(dfPath), ` => => transferring dockerfile: ${text.length}B`];
  if (!P.ok) { x.print(out.join("\n")); x.error("ERROR: " + P.error.replace(/^dockerfile parse error/, "failed to solve: dockerfile parse error")); return 1; }
  const files = Dk.contextFiles(h, ctx);
  const args = { ...(o.args || {}) }; const stages = []; let st = null; let key = "";
  const steps = P.value.filter(i => !["ARG"].includes(i.ins) || st); const total = P.value.filter(i => !["ARG", "LABEL", "ENV", "EXPOSE", "CMD", "ENTRYPOINT", "USER", "HEALTHCHECK", "STOPSIGNAL", "VOLUME", "SHELL", "ONBUILD"].includes(i.ins)).length;
  let n = 0; const sub = s => s.replace(/\$\{?(\w+)\}?/g, (m, k) => (st && st.env[k]) ?? args[k] ?? m);
  const fail = msg => { x.print(out.join("\n")); x.error(msg); return 1; };
  for (const ins of P.value) {
    if (ins.ins === "ARG" && !st) { const [k, v] = ins.args.split("="); if (!(k in args) && v !== undefined) args[k] = v; continue; }
    if (ins.ins === "FROM") {
      const m = sub(ins.args).match(/^(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+(\S+))?$/i); const ref = m ? m[1] : ins.args;
      const prev = stages.find(s => s.alias && s.alias === ref);
      const b = prev ? null : Dk.base(ref), local = !prev && !b && Dk.findImage(d, ref);
      if (!prev && !b && !local) return fail(`ERROR: failed to solve: ${ref}: failed to resolve source metadata for docker.io/library/${ref}: docker.io/library/${ref}: not found`);
      n++; key = Sim.hash("FROM" + ref);
      st = prev ? { ...JSON.parse(JSON.stringify(prev)), alias: m[2] || null } : local ? { base: local.base, size: local.size, users: local.users.slice(), tools: local.tools.slice(), distro: local.distro, files: { ...local.files }, env: { ...local.env }, workdir: local.workdir, user: local.user, cmd: local.cmd, entry: local.entry, expose: local.expose.slice(), health: local.health, vulns: local.vulns.slice(), node: local.node, kind: local.kind, alias: m[2] || null, layers: local.layers }
        : { base: b.name, size: b.size, users: b.users.slice(), tools: b.tools.slice(), distro: b.distro, files: {}, env: { PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin", ...(b.node ? { NODE_VERSION: "22.11.0" } : {}) }, workdir: "/", user: b.user || "root", cmd: b.cmd || (b.node ? ["node"] : null), entry: b.entry || null, expose: (b.expose || []).slice(), health: null, vulns: b.vulns.slice(), node: !!b.node, kind: b.kind || null, alias: m[2] || null, layers: 1 };
      stages.push(st);
      out.push(` => [internal] load metadata for docker.io/library/${ref}`, ` => [${stages.length > 1 ? (st.alias || "stage-" + (stages.length - 1)) + " " : ""}${n}/${total}] FROM docker.io/library/${ref}@sha256:${Sim.hash(ref)}${Sim.hash(ref + "1")}`);
      continue;
    }
    if (!st) return fail("ERROR: failed to solve: no build stage in current context");
    const a = sub(ins.args);
    const step = (label, cachedOk = true) => { n++; key = Sim.hash(key + label); const hit = cachedOk && d.cache[key]; d.cache[key] = true; out.push(` => ${hit ? "CACHED " : ""}[${n}/${total}] ${label}`); st.layers++; return hit; };
    switch (ins.ins) {
      case "WORKDIR": st.workdir = Sim.norm(a.startsWith("/") ? a : st.workdir + "/" + a); step(`WORKDIR ${a}`); break;
      case "ENV": { const m = a.match(/^(\w+)=("[^"]*"|\S+)(.*)$/); if (m) { st.env[m[1]] = m[2].replace(/^"|"$/g, ""); (m[3].match(/(\w+)=("[^"]*"|\S+)/g) || []).forEach(p => { const i = p.indexOf("="); st.env[p.slice(0, i)] = p.slice(i + 1).replace(/^"|"$/g, ""); }); } else { const [k, ...v] = a.split(/\s+/); st.env[k] = v.join(" "); } break; }
      case "ARG": { const [k, v] = a.split("="); if (!(k in args)) args[k] = v ?? ""; break; }
      case "LABEL": break;
      case "EXPOSE": a.split(/\s+/).forEach(p => st.expose.push(Number(p.split("/")[0]))); break;
      case "USER": st.user = a.split(":")[0]; break;
      case "CMD": st.cmd = ins.json || ["/bin/sh", "-c", a]; break;
      case "ENTRYPOINT": st.entry = ins.json || ["/bin/sh", "-c", a]; break;
      case "HEALTHCHECK": {
        if (/^NONE$/i.test(a)) { st.health = null; break; }
        const m = a.match(/^((?:--\S+\s+)*)CMD\s+(.*)$/i); if (!m) return fail(`ERROR: failed to solve: dockerfile parse error on line ${ins.line}: HEALTHCHECK must be followed by CMD or NONE`);
        const opt = k => { const r = m[1].match(new RegExp(`--${k}=(\\S+)`)); return r ? r[1] : null; };
        let cmd = m[2]; try { if (cmd.startsWith("[")) cmd = JSON.parse(cmd).filter(s => s !== "CMD-SHELL").join(" "); } catch (e) {}
        st.health = { cmd, interval: Dk.secs(opt("interval") || "30s"), retries: Number(opt("retries") || 3), start: Dk.secs(opt("start-period") || "0s") };
        break;
      }
      case "COPY": case "ADD": {
        const parts = a.match(/"[^"]*"|\S+/g) || []; let from = null, chown = null;
        while (parts[0] && parts[0].startsWith("--")) { const p = parts.shift(); if (p.startsWith("--from=")) from = p.slice(7); else if (p.startsWith("--chown=")) chown = p.slice(8); }
        let list = ins.json || parts.map(s => s.replace(/^"|"$/g, "")); const dest0 = list.pop(), srcs = list;
        if (!srcs.length) return fail(`ERROR: failed to solve: dockerfile parse error on line ${ins.line}: COPY requires at least two arguments, but only one was provided. Destination could not be determined`);
        const dest = Sim.norm(dest0.startsWith("/") ? dest0 : st.workdir + "/" + dest0); const destDir = dest0.endsWith("/") || dest0 === "." || srcs.length > 1;
        let pool;
        if (from) { const s = stages.find(x2 => x2.alias === from) || stages[Number(from)]; if (!s) return fail(`ERROR: failed to solve: failed to parse stage name "${from}": invalid reference format`); pool = s.files; }
        else pool = files;
        const copied = {};
        for (const src of srcs) {
          const s = from ? Sim.norm(src.startsWith("/") ? src : "/" + src) : src.replace(/^\.\//, "").replace(/\/$/, "");
          const re = new RegExp("^" + s.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*") + "$");
          const hits = Object.keys(pool).filter(p => s === "." || s === "" || s === "/" ? true : re.test(p) || p.startsWith(s + "/"));
          if (!hits.length) return fail(`ERROR: failed to solve: failed to compute cache key: failed to calculate checksum of ref ${Sim.hex(w, 8)}::${Sim.hex(w, 6)}: "/${s}": not found`);
          for (const p of hits) {
            const rel = s === "." || s === "" || s === "/" ? (from ? p.slice(1) : p) : p.startsWith(s + "/") ? p.slice(s.length + 1) : Sim.basename(p);
            const to = destDir || hits.length > 1 || s === "." || p.startsWith(s + "/") ? Sim.norm(dest + "/" + rel) : dest;
            copied[to] = pool[p];
          }
        }
        Object.assign(st.files, copied);
        if (chown) st.chown = chown.split(":")[0];
        st.size += Math.max(0.01, Object.values(copied).reduce((t, c) => t + String(c).length, 0) / MB);
        step(`${ins.ins} ${from ? "--from=" + from + " " : ""}${srcs.join(" ")} ${dest0}`, true) || 0;
        key = Sim.hash(key + Sim.hash(JSON.stringify(copied)));
        break;
      }
      case "RUN": {
        const cmdText = ins.json ? ins.json.join(" ") : a;
        if (st.distro === "distroless" && !ins.json) return fail(`------\n > [${n + 1}/${total}] RUN ${a}:\n------\nERROR: failed to solve: process "/bin/sh -c ${a}" did not complete successfully: exec: "/bin/sh": stat /bin/sh: no such file or directory: unknown\n${C.dim("(distroless images have no shell: run RUN steps in an earlier build stage and COPY --from it)")}`);
        const cached = step(`RUN ${cmdText}`);
        const r = Dk.runBuild(w, st, cmdText);
        if (r.err) { out[out.length - 1] = out[out.length - 1].replace(" => CACHED ", " => ").replace(/^ => \[/, " => ERROR ["); d.cache[key] = false; return fail(`------\n > [${n}/${total}] RUN ${cmdText}:\n${r.err.split("\n").map(l => (l ? "0.4 " + l : l)).join("\n")}\n------\nERROR: failed to solve: process "/bin/sh -c ${cmdText}" did not complete successfully: exit code: ${r.code || 1}`); }
        if (!cached && r.out) out.push(...r.out.split("\n").map(l => `#${n} ${(0.3 + Sim.rand(w) * 2).toFixed(2)} ${l}`));
        break;
      }
      default: break;
    }
  }
  const cmd = st.entry ? [...st.entry.filter(s => !/^\/nodejs\/bin\/node$/.test(s) || true), ...(st.cmd || [])] : st.cmd;
  const execCmd = st.entry && /node$/.test(st.entry[0]) && st.cmd ? ["node", ...st.cmd] : cmd;
  const info = st.node || st.files ? Dk.appInfo(st.files, st.workdir, execCmd && execCmd[0] === "/bin/sh" ? execCmd[2] && execCmd[2].split(" ") : execCmd) : null;
  const seed = JSON.stringify(st.files) + st.base + JSON.stringify(st.env) + st.user + JSON.stringify(cmd) + JSON.stringify(st.health) + key;
  const id = [0, 1, 2, 3, 4, 5, 6, 7].map(k => Sim.hash(k + seed)).join("");
  const leaked = Object.keys(st.files).filter(p => /(^|\/)\.env$|id_rsa|\.pem$/.test(p));
  const img = { id, created: w.tick, size: Math.round(st.size), base: st.base, distro: st.distro, users: st.users, tools: st.tools, files: st.files, env: st.env, workdir: st.workdir, user: st.chown && st.user === "root" ? "root" : st.user, cmd: execCmd, entry: st.entry, expose: [...new Set(st.expose)], health: st.health, vulns: st.vulns, node: st.node, kind: st.kind || (info && info.web ? "app" : null), app: info && !info.missing && !info.repl ? { ...info, version: st.env.APP_VERSION || args.APP_VERSION || "dev" } : null, appProblem: info && (info.missing || info.repl) ? info : null, layers: st.layers, leaked, args };
  if (img.app && args.APP_VERSION) img.app.version = args.APP_VERSION;
  d.images[id] = img;
  out.push(" => exporting to image", " => => exporting layers", ` => => writing image sha256:${id.slice(0, 64)}`);
  for (const t of o.tags.length ? o.tags : []) { d.tags[Dk.normRef(t)] = id; out.push(` => => naming to docker.io/library/${Dk.normRef(t)}`); }
  out[0] = `[+] Building ${(2 + Sim.rand(w) * 8).toFixed(1)}s (${n + 3}/${n + 3}) FINISHED                         docker:default`;
  x.print(out.join("\n"));
  if (!o.tags.length) x.print(C.dim(" (no -t tag given: the image only has an ID. Use docker build -t catshop:1.0 .)"));
  Sim.tick(w, 2);
  return 0;
};
Dk.secs = s => { const m = String(s).match(/^(\d+)(ms|s|m|h)?$/); if (!m) return 30; return Number(m[1]) * ({ ms: 0.001, s: 1, m: 60, h: 3600 }[m[2] || "s"]); };
// what RUN does during a build (only the parts that matter for learning)
Dk.runBuild = (w, st, cmd) => {
  let out = [];
  for (const part of cmd.split(/\s*&&\s*/)) {
    const p = part.trim().split(/\s+/); const bin = p[0];
    const has = t => st.tools.includes(t) || (t === "npm" || t === "node") && st.node;
    if (["apk", "apt-get", "apt", "curl", "wget", "bash", "npm", "node", "addgroup", "adduser", "useradd", "groupadd", "chown", "mkdir", "rm", "echo", "cp", "chmod"].includes(bin) && !has(bin) && !["addgroup", "adduser", "useradd", "groupadd", "chown", "mkdir", "rm", "echo", "cp", "chmod"].includes(bin)) return { err: `/bin/sh: ${bin}: not found`, code: 127 };
    if (bin === "npm" && (p[1] === "ci" || p[1] === "clean-install")) {
      const lock = st.files[Sim.norm(st.workdir + "/package-lock.json")], pkg = st.files[Sim.norm(st.workdir + "/package.json")];
      if (!pkg) return { err: `npm error code ENOENT\nnpm error syscall open\nnpm error path ${Sim.norm(st.workdir + "/package.json")}\nnpm error errno -2\nnpm error enoent Could not read package.json: Error: ENOENT: no such file or directory, open '${Sim.norm(st.workdir + "/package.json")}'`, code: 254 };
      if (!lock) return { err: "npm error code EUSAGE\nnpm error\nnpm error The `npm ci` command can only install with an existing package-lock.json or\nnpm error npm-shrinkwrap.json with lockfileVersion >= 1. Run an install with npm@5 or\nnpm error later to generate a package-lock.json file, then try again.", code: 1 };
      st.size += p.includes("--omit=dev") ? 0.3 : 18; out.push(`added ${p.includes("--omit=dev") ? 0 : 63} packages, and audited ${p.includes("--omit=dev") ? 1 : 64} packages in 2s`, "found 0 vulnerabilities");
    } else if (bin === "npm" && p[1] === "install") { st.size += 18; out.push("added 63 packages in 3s"); }
    else if (bin === "npm" && (p[1] === "test" || p[1] === "run" && p[2] === "test")) out.push("> catshop@1.0.0 test", "> node --test", "✔ health says ok (0.6ms)", "ℹ tests 1", "ℹ pass 1", "ℹ fail 0");
    else if (bin === "apk") { if (st.distro !== "alpine") return { err: `/bin/sh: apk: not found`, code: 127 }; if (p.includes("curl")) st.tools.push("curl"); st.size += 3; st.vulns = st.vulns.map((v, i) => v + (i > 1 ? 1 : 0)); out.push("fetch https://dl-cdn.alpinelinux.org/alpine/v3.20/main/x86_64/APKINDEX.tar.gz", "OK: 12 MiB in 18 packages"); }
    else if (bin === "apt-get" || bin === "apt") { if (st.distro !== "debian") return { err: `/bin/sh: ${bin}: not found`, code: 127 }; if (p.includes("curl")) st.tools.push("curl"); if (p[1] === "install") { st.size += 40; st.vulns = st.vulns.map((v, i) => v + [0, 2, 6, 12][i]); } out.push("Reading package lists..."); }
    else if (bin === "addgroup" || bin === "groupadd") { /* group only */ }
    else if (bin === "adduser" || bin === "useradd") { const name = p.filter(s => !s.startsWith("-")).pop(); if (st.distro === "alpine" && bin === "useradd") return { err: "/bin/sh: useradd: not found", code: 127 }; if (st.distro === "debian" && p.includes("-S")) return { err: "adduser: Unknown option: S", code: 1 }; if (name && !st.users.includes(name)) st.users.push(name); }
  }
  return { out: out.join("\n") };
};

/* ---------- running containers ---------- */
Dk.alloc = (d, net) => { const n = d.nets[net]; return `${n.subnet}.${n.next++}`; };
Dk.create = (w, h, img, o) => {
  const d = h.docker, id = Sim.hex(w, 64);
  const name = o.name || `${Sim.pick(w, ["eager", "jolly", "brave", "quirky", "sleepy", "fluffy"])}_${Sim.pick(w, ["tabby", "panther", "lynx", "ocelot", "kitten", "tiger"])}`;
  if (Object.values(d.ctrs).some(c => c.cname === name)) return { err: `docker: Error response from daemon: Conflict. The container name "/${name}" is already in use by container "${Object.values(d.ctrs).find(c => c.cname === name).id}". You have to remove (or rename) that container to be able to reuse that name.` };
  const users = {}; img.users.forEach((u, i) => (users[u] = { uid: u === "root" ? 0 : u === "nobody" ? 65534 : 1000 + i, home: u === "root" ? "/root" : "/home/" + u, groups: [], shell: "/bin/sh" }));
  const fs = {}; for (const dir of ["/", "/bin", "/etc", "/tmp", "/usr", "/var", "/home", "/root"]) fs[dir] = { t: "d", m: 0o755, o: "root", g: "root" }; fs["/tmp"].m = 0o1777;
  const owner = img.user !== "root" && o.chownAll ? img.user : "root";
  for (const [p, c] of Object.entries(img.files)) { let dir = Sim.dirname(p); while (dir !== "/" && !fs[dir]) { fs[dir] = { t: "d", m: 0o755, o: "root", g: "root" }; dir = Sim.dirname(dir); } fs[p] = { t: "f", c, m: 0o644, o: owner, g: owner }; }
  fs["/etc/hostname"] = { t: "f", c: id.slice(0, 12) + "\n", m: 0o644, o: "root", g: "root" };
  fs["/etc/os-release"] = { t: "f", c: img.distro === "alpine" ? 'NAME="Alpine Linux"\nVERSION_ID=3.20.3\n' : img.distro === "distroless" ? 'PRETTY_NAME="Distroless"\n' : 'PRETTY_NAME="Debian GNU/Linux 12 (bookworm)"\n', m: 0o644, o: "root", g: "root" };
  const c = {
    id, name: id.slice(0, 12), cname: name, kind: "ctr", dockerHost: h.name, image: img.id, imageRef: o.ref, created: w.tick, state: "created", exitCode: 0,
    env: { ...img.env, ...(img.app ? {} : {}), ...o.env, HOSTNAME: id.slice(0, 12) }, ports: o.ports || [], nets: o.nets || ["bridge"], ips: {}, aliases: o.aliases || [],
    user: o.user || img.user || "root", cmd: o.cmd && o.cmd.length ? o.cmd : img.cmd, workdir: img.workdir, restart: o.restart || "no", restarts: 0, rm: !!o.rm,
    privileged: !!o.privileged, mounts: o.mounts || [], health: img.health ? { status: "starting", fails: 0, log: [], next: 0 } : null, logs: [], fs, users, procs: [], pid: 1, pkgs: {}, units: {}, journal: [], disk: { total: 60 * GB, base: img.size * MB }, mem: { total: 2048 * MB, base: 4 * MB },
    cpus: 1, up: true, svc: o.svc || null, project: o.project || null, cfgHash: o.cfgHash || null, labels: o.labels || {}, hostKey: "", tools: img.tools
  };
  if (o.healthOverride) c.health = { ...(img.health || { interval: 30, retries: 3, start: 0 }), ...o.healthOverride, status: "starting", fails: 0, log: [], next: 0 };
  if (c.health && img.health) c.healthCfg = img.health; else if (c.health) c.healthCfg = { cmd: o.healthOverride.cmd, interval: o.healthOverride.interval || 30, retries: o.healthOverride.retries || 3, start: 0 };
  d.ctrs[id] = c;
  return { ctr: c };
};
Dk.log = (w, c, s, stream = "out") => { for (const l of String(s).split("\n")) c.logs.push({ t: w.tick, s: l, stream }); if (c.logs.length > 300) c.logs.splice(0, c.logs.length - 300); };
Dk.start = (w, h, c) => {
  const d = h.docker, img = d.images[c.image];
  // published ports must be free on the host
  for (const p of c.ports) {
    const clash = Net.listeners(w, h).find(l => l.port === p.hp && !(l.proc.kind === "docker-proxy" && l.proc.ctr === c.id));
    if (clash) return { err: `docker: Error response from daemon: driver failed programming external connectivity on endpoint ${c.cname} (${Sim.hex(w, 64)}): Bind for 0.0.0.0:${p.hp} failed: port is already allocated.` };
  }
  if (!img.users.includes(c.user) && !/^\d+$/.test(c.user)) { c.state = "created"; return { err: `docker: Error response from daemon: unable to find user ${c.user}: no matching entries in passwd file.` }; }
  for (const n of c.nets) if (!c.ips[n]) c.ips[n] = Dk.alloc(d, n);
  c.ip = c.ips[c.nets[0]];
  c.state = "running"; c.started = w.tick; c.procs = []; c.exitCode = 0;
  if (c.health) { c.health.status = "starting"; c.health.fails = 0; c.health.next = w.tick + Math.max(1, Math.round((c.healthCfg.start || 0) / 2)) + 1; }
  // mounts: named volumes / binds
  for (const m of c.mounts) if (m.vol && !d.vols[m.vol]) d.vols[m.vol] = { name: m.vol, created: w.tick, data: {}, anon: !!m.anon };
  for (const m of c.mounts) if (m.bind) { const src = Sim.norm(m.bind); if (FS.isDir(h, src)) { const pre = src + "/"; for (const k of Object.keys(h.fs)) if (k.startsWith(pre) && h.fs[k].t === "f") { const to = Sim.norm(m.target + "/" + k.slice(pre.length)); c.fs[to] = { ...h.fs[k] }; let dd = Sim.dirname(to); while (!c.fs[dd]) { c.fs[dd] = { t: "d", m: 0o755, o: "root", g: "root" }; dd = Sim.dirname(dd); } } } else if (FS.read(h, src) != null) { c.fs[m.target] = { ...FS.get(h, src) }; let dd = Sim.dirname(m.target); while (!c.fs[dd]) { c.fs[dd] = { t: "d", m: 0o755, o: "root", g: "root" }; dd = Sim.dirname(dd); } } }
  const main = Dk.mainProc(w, h, c, img);
  if (main.exit) { c.state = "exited"; c.exitCode = main.code; c.finished = w.tick; if (main.logs) Dk.log(w, c, main.logs.join("\n"), "err"); Dk.afterExit(w, h, c); return { ok: true, exited: true }; }
  c.procs.push({ pid: 1, user: c.user, cpu: 0.2, mem: 1, start: w.tick, ...main.proc });
  if (main.logs) Dk.log(w, c, main.logs.join("\n"));
  if (c.afterStart) { delete c.afterStart; const m = Sim.caddy.load(w, c); if (m.ok) Sim.caddy.apply(w, c, m); }
  h.procs = h.procs.filter(p => p.ctr !== c.id);
  for (const p of c.ports) Sim.spawn(w, h, { user: "root", cmd: `/usr/bin/docker-proxy -proto tcp -host-ip 0.0.0.0 -host-port ${p.hp} -container-ip ${c.ip} -container-port ${p.cp}`, kind: "docker-proxy", listen: [{ port: p.hp, addr: p.addr || "0.0.0.0" }], ctr: c.id, fwd: { ip: c.ip, port: p.cp }, mem: 0.1 });
  return { ok: true };
};
Dk.mainProc = (w, h, c, img) => {
  const cmd = c.cmd || [];
  if (img.kind === "postgres" && (!c.cmdOverride)) return Dk.pgStart(w, h, c);
  if (/^caddy/.test(img.base || "") && !c.cmdOverride) {
    if (!c.fs["/etc/caddy/Caddyfile"]) c.fs["/etc/caddy/Caddyfile"] = { t: "f", c: ":80 {\n\trespond \"Caddy works!\"\n}\n", m: 0o644, o: "root", g: "root" };
    const r = Sim.daemons["/usr/bin/caddy"](w, c, { exec: "caddy run --config /etc/caddy/Caddyfile --adapter caddyfile" });
    if (r.err) return { exit: true, code: 1, logs: [r.err] };
    c.afterStart = true; return { proc: { ...r.procs[0], user: "root" }, logs: ['{"level":"info","msg":"using config from file","file":"/etc/caddy/Caddyfile"}', '{"level":"info","msg":"serving initial configuration"}'] };
  }
  if (img.kind === "static") return { proc: { cmd: "nginx: master process nginx -g daemon off;", kind: "static", listen: (img.expose || [80]).map(port => ({ port, addr: "0.0.0.0" })) }, logs: ["/docker-entrypoint.sh: Configuration complete; ready for start up"] };
  const joined = cmd.join(" ");
  if (/sleep (infinity|\d+)/.test(joined) || /tail -f/.test(joined)) return { proc: { cmd: joined } };
  if (/^\/?(bin\/)?(ba)?sh$/.test(cmd[0]) && cmd.length === 1) return c.tty ? { proc: { cmd: cmd[0] } } : { exit: true, code: 0 };
  if (cmd[0] && /^(echo|true|ls|cat|env|whoami|id|date|node -v|uname)$/.test(cmd[0])) return { exit: true, code: 0, logs: [cmd[0] === "whoami" ? c.user : cmd[0] === "echo" ? cmd.slice(1).join(" ") : cmd[0] === "id" ? `uid=${c.users[c.user] ? c.users[c.user].uid : 0}(${c.user})` : ""] };
  const info = Dk.appInfo(img.files, img.workdir, cmd[0] === "/bin/sh" && cmd[1] === "-c" ? cmd[2].split(" ") : cmd);
  if (!info) return cmd.length ? { exit: true, code: 127, logs: [`/usr/local/bin/docker-entrypoint.sh: exec: line 11: ${cmd[0]}: not found`] } : { exit: true, code: 0 };
  if (info.repl) return { exit: true, code: 0, logs: ["Welcome to Node.js v22.11.0.", 'Type ".help" for more information.', ">"] };
  if (info.missing) return { exit: true, code: 1, logs: info.npm ? [`npm error code ENOENT`, `npm error path ${info.missing}`, `npm error enoent Could not read package.json`] : ["node:internal/modules/cjs/loader:1228", "  throw err;", "  ^", "", `Error: Cannot find module '${info.missing}'`, "    at Module._resolveFilename (node:internal/modules/cjs/loader:1225:15)", "    at Module._load (node:internal/modules/cjs/loader:1051:27)", "  code: 'MODULE_NOT_FOUND',", "  requireStack: []", "}", "", "Node.js v22.11.0"] };
  const appInfo = { ...info, version: c.env.APP_VERSION || (img.app && img.app.version) || "dev", bug: (img.app && img.app.bug) || info.bug };
  const chk = Sim.apps.check(appInfo, c.env);
  if (chk.crash) return { exit: true, code: 1, logs: chk.crash };
  if (c.env.REQUIRE_DB === "true" && !c.env.DATABASE_URL) return { exit: true, code: 1, logs: [Sim.apps.logLine("fatal", "DATABASE_URL is required")] };
  const p = Sim.apps.proc(w, appInfo, c.env, c.env.INSTANCE || null);
  p.cmd = cmd.join(" ");
  return { proc: p, logs: [Sim.apps.logLine("info", "listening", { port: p.listen[0].port, version: p.app.version })] };
};
Dk.stop = (w, h, c, why = "stop") => {
  if (c.state !== "running" && c.state !== "restarting") return;
  c.state = "exited"; c.exitCode = why === "kill" ? 137 : 0; c.finished = w.tick; c.procs = []; c.stoppedByUser = why !== "crash";
  h.procs = h.procs.filter(p => p.ctr !== c.id);
  if (c.health) c.health.status = "unhealthy";
  if (why === "crash") Dk.afterExit(w, h, c);
};
Dk.afterExit = (w, h, c) => {
  h.procs = h.procs.filter(p => p.ctr !== c.id);
  const again = c.restart === "always" || c.restart === "unless-stopped" || (c.restart.startsWith("on-failure") && c.exitCode !== 0);
  if (again && !c.stoppedByUser) { c.state = "restarting"; c.restarts++; Sim.after(w, Math.min(30, 2 ** Math.min(c.restarts, 5)), "ctrRestart", { host: h.name, id: c.id }); }
  else if (c.rm) delete h.docker.ctrs[c.id];
};
Sim.timers.ctrRestart = (w, d) => { const h = w.hosts[d.host]; const c = h && h.docker && h.docker.ctrs[d.id]; if (c && c.state === "restarting") Dk.start(w, h, c); };
Net.handlers["docker-proxy"] = (w, h, p, req) => {
  const r = Net.forward(w, h, `http://${p.fwd.ip}:${p.fwd.port}${req.path}`, req, { host: req.host });
  if (!r.ok) return { err: "curl: (56) Recv failure: Connection reset by peer", code: 56 };
  return r;
};
Net.handlers.static = (w, h, p, req) => resp(200, "<!DOCTYPE html>\n<html><head><title>Welcome to nginx!</title></head><body><h1>Welcome to nginx!</h1></body></html>", "text/html", { Server: "nginx/1.27.2" });
// healthchecks run on their interval; three failures in a row = unhealthy
Sim.tickers.push({ name: "docker-health", run(w) {
  for (const h of Object.values(w.hosts)) if (h.docker) for (const c of Object.values(h.docker.ctrs)) {
    if (c.state !== "running" || !c.health || w.tick < c.health.next) continue;
    c.health.next = w.tick + Math.max(1, Math.round(c.healthCfg.interval / 2));
    const r = Dk.healthProbe(w, c);
    c.health.log.push({ t: w.tick, code: r.ok ? 0 : 1, out: r.out }); if (c.health.log.length > 5) c.health.log.shift();
    if (r.ok) { c.health.fails = 0; c.health.status = "healthy"; } else if (++c.health.fails >= c.healthCfg.retries) c.health.status = "unhealthy";
  }
} });
Dk.healthProbe = (w, c) => {
  const cmd = c.healthCfg.cmd; const tool = (cmd.match(/^\s*(curl|wget|node|pg_isready|nc|sh)/) || [])[1];
  if (tool === "pg_isready") return c.procs.some(p => p.kind === "pg") ? { ok: true, out: "/var/run/postgresql:5432 - accepting connections" } : { ok: false, out: "no response" };
  if (!tool) return { ok: true, out: "" };
  if ((tool === "curl" || tool === "wget") && !(c.tools || []).includes(tool)) return { ok: false, out: `/bin/sh: ${tool}: not found` };
  if (tool === "sh" && !(c.tools || []).includes("sh")) return { ok: false, out: 'exec: "/bin/sh": stat /bin/sh: no such file or directory' };
  const url = (cmd.match(/https?:\/\/[^\s'"`)]+/) || [])[0]; if (!url) return { ok: true, out: "" };
  const r = Net.request(w, c, url, { inner: true });
  return r.ok && r.status < 400 ? { ok: true, out: r.body } : { ok: false, out: r.ok ? `HTTP ${r.status}` : r.err.replace(/^curl: \(\d+\) /, "") };
};

/* ---------- Postgres (inside postgres containers) ---------- */
Sim.db = {
  vol(w, h, c) { const m = c.mounts.find(x => x.target === "/var/lib/postgresql/data"); if (m && m.vol) return h.docker.vols[m.vol]; if (m && m.bind) return (h.docker.binds = h.docker.binds || {})[m.bind] = (h.docker.binds[m.bind] || { data: {} }); return c.anonVol; },
  connect(w, from, url) {
    const m = String(url).match(/^postgres(?:ql)?:\/\/([^:@/]+)(?::([^@]*))?@([^:/]+)(?::(\d+))?\/([\w-]+)/);
    if (!m) return { ok: false, err: "invalid connection string" };
    const [, user, pass, host, port = "5432", dbn] = m;
    const r = Net.resolve(w, from, host); if (r.err) return { ok: false, err: `getaddrinfo ENOTFOUND ${host}` };
    const cn = Net.connect(w, from, r.ip, Number(port));
    if (cn.err === "refused") return { ok: false, err: `connect ECONNREFUSED ${r.ip}:${port}` };
    if (cn.err) return { ok: false, err: `connect ETIMEDOUT ${r.ip}:${port}` };
    if (!cn.listener || cn.listener.kind !== "pg") return { ok: false, err: `Connection terminated unexpectedly` };
    const st = cn.listener.proc.pg; const data = st.vol.data;
    if (!data.users || data.users[user] === undefined) return { ok: false, err: `password authentication failed for user "${user}"` };
    if (data.users[user] !== pass && data.auth !== "trust") return { ok: false, err: `password authentication failed for user "${user}"` };
    if (!data.dbs[dbn]) return { ok: false, err: `database "${dbn}" does not exist` };
    const db = data.dbs[dbn];
    if (!db.tables.orders && !db.migrated) { db.migrated = true; db.tables.orders = { cols: ["id", "item", "qty"], rows: [[1, "Laser Pointer 3000", 1], [2, "Feather Wand", 2], [3, "Cardboard Castle", 1]] }; }
    return { ok: true, db };
  }
};
Dk.pgStart = (w, h, c) => {
  const vol = Sim.db.vol(w, h, c) || (c.anonVol = { data: {} });
  if (!c.mounts.some(m => m.target === "/var/lib/postgresql/data")) { const n = Sim.hex(w, 64); h.docker.vols[n] = { name: n, created: w.tick, data: vol.data, anon: true }; c.mounts.push({ vol: n, target: "/var/lib/postgresql/data", anon: true }); }
  const data = vol.data;
  if (!data.dbs) {
    if (!c.env.POSTGRES_PASSWORD && c.env.POSTGRES_HOST_AUTH_METHOD !== "trust") return { exit: true, code: 1, logs: ["Error: Database is uninitialized and superuser password is not specified.", "       You must specify POSTGRES_PASSWORD to a non-empty value for the", "       superuser. For example, \"-e POSTGRES_PASSWORD=password\" on \"docker run\"."] };
    const u = c.env.POSTGRES_USER || "postgres", dbn = c.env.POSTGRES_DB || u;
    data.users = { [u]: c.env.POSTGRES_PASSWORD || "" }; data.dbs = { postgres: { tables: {} }, [dbn]: { tables: {} } }; data.auth = c.env.POSTGRES_HOST_AUTH_METHOD === "trust" ? "trust" : "md5";
    Dk.log(w, c, ["The files belonging to this database system will be owned by user \"postgres\".", "initdb: warning: enabling \"trust\" authentication for local connections", "PostgreSQL init process complete; ready for start up."].join("\n"));
  } else Dk.log(w, c, "PostgreSQL Database directory appears to contain a database; Skipping initialization");
  return { proc: { cmd: "postgres", user: "postgres", kind: "pg", pg: { vol }, listen: [{ port: 5432, addr: "0.0.0.0" }], mem: 3 }, logs: ["2026-12-02 09:00:00.000 UTC [1] LOG:  starting PostgreSQL 16.4 (Debian 16.4-1.pgdg120+2) on x86_64-pc-linux-gnu", "2026-12-02 09:00:00.010 UTC [1] LOG:  listening on IPv4 address \"0.0.0.0\", port 5432", "2026-12-02 09:00:00.050 UTC [1] LOG:  database system is ready to accept connections"] };
};
// SQL: just enough for backups and restores
Sim.sql = (db, text, x) => {
  const out = []; const t = db.tables;
  const stmts = []; const L = String(text).split("\n"); let buf = "";
  for (let i = 0; i < L.length; i++) {
    const l = L[i];
    if (/^COPY\s/i.test(l.trim())) { const rows = []; i++; while (i < L.length && L[i] !== "\\.") rows.push(L[i++]); stmts.push({ copy: l.trim(), rows }); continue; }
    if (!buf && (/^\s*--/.test(l) || !l.trim())) continue;
    if (/^\\/.test(l.trim()) && !buf) { stmts.push({ meta: l.trim() }); continue; }
    buf += l + "\n"; if (/;\s*$/.test(l)) { stmts.push({ sql: buf.trim() }); buf = ""; }
  }
  if (buf.trim()) stmts.push({ sql: buf.trim() });
  let err = false;
  for (const s of stmts) {
    if (s.meta) { if (/^\\dt/.test(s.meta)) { const names = Object.keys(t); if (!names.length) out.push("Did not find any relations."); else out.push("          List of relations", " Schema |  Name  | Type  |  Owner", "--------+--------+-------+----------", ...names.map(n => ` public | ${n.padEnd(6)} | table | postgres`), `(${names.length} row${names.length > 1 ? "s" : ""})`); } else if (/^\\l/.test(s.meta)) out.push("List of databases"); continue; }
    if (s.copy) { const m = s.copy.match(/^COPY\s+(?:public\.)?(\w+)\s*\(([^)]*)\)/i); if (!m || !t[m[1]]) { out.push(`ERROR:  relation "${m ? m[1] : "?"}" does not exist`); err = true; continue; } const rows = s.rows.map(r => r.split("\t").map(v => /^\d+$/.test(v) ? Number(v) : v)); const tb = t[m[1]]; const ids = new Set(tb.rows.map(r => r[0])); const dup = rows.find(r => ids.has(r[0])); if (dup) { out.push(`ERROR:  duplicate key value violates unique constraint "${m[1]}_pkey"\nDETAIL:  Key (id)=(${dup[0]}) already exists.\nCONTEXT:  COPY ${m[1]}, line 1`); err = true; continue; } tb.rows.push(...rows); out.push(`COPY ${rows.length}`); continue; }
    const q = s.sql.replace(/;$/, "").trim(); let m;
    if (/^SET\s/i.test(q) || /^SELECT pg_catalog/i.test(q)) { out.push(/^SET/i.test(q) ? "SET" : " set_config\n------------\n\n(1 row)\n"); continue; }
    if ((m = q.match(/^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?(?:public\.)?(\w+)\s*\(([\s\S]*)\)$/i))) { if (t[m[1]]) { if (/IF NOT EXISTS/i.test(q)) { out.push(`NOTICE:  relation "${m[1]}" already exists, skipping\nCREATE TABLE`); continue; } out.push(`ERROR:  relation "${m[1]}" already exists`); err = true; continue; } t[m[1]] = { cols: m[2].split(",").map(c => c.trim().split(/\s+/)[0]).filter(c => c && !/^(PRIMARY|CONSTRAINT)$/i.test(c)), rows: [] }; out.push("CREATE TABLE"); continue; }
    if ((m = q.match(/^ALTER TABLE/i))) { out.push("ALTER TABLE"); continue; }
    if ((m = q.match(/^DROP TABLE\s+(?:IF EXISTS\s+)?(?:public\.)?(\w+)/i))) { if (!t[m[1]] && !/IF EXISTS/i.test(q)) { out.push(`ERROR:  table "${m[1]}" does not exist`); err = true; continue; } delete t[m[1]]; db.migrated = true; out.push("DROP TABLE"); continue; }
    if ((m = q.match(/^(?:DELETE FROM|TRUNCATE(?: TABLE)?)\s+(?:public\.)?(\w+)/i))) { if (!t[m[1]]) { out.push(`ERROR:  relation "${m[1]}" does not exist`); err = true; continue; } const n = t[m[1]].rows.length; t[m[1]].rows = []; out.push(/^TRUNCATE/i.test(q) ? "TRUNCATE TABLE" : `DELETE ${n}`); continue; }
    if ((m = q.match(/^INSERT INTO\s+(?:public\.)?(\w+)\s*(?:\(([^)]*)\))?\s*VALUES\s*([\s\S]+)$/i))) { if (!t[m[1]]) { out.push(`ERROR:  relation "${m[1]}" does not exist`); err = true; continue; } const vals = [...m[3].matchAll(/\(([^)]*)\)/g)].map(v => v[1].split(",").map(s => { s = s.trim(); return /^\d+$/.test(s) ? Number(s) : s.replace(/^'|'$/g, ""); })); t[m[1]].rows.push(...vals); out.push(`INSERT 0 ${vals.length}`); continue; }
    if ((m = q.match(/^SELECT\s+count\(\*\)\s+FROM\s+(?:public\.)?(\w+)/i))) { if (!t[m[1]]) { out.push(`ERROR:  relation "${m[1]}" does not exist\nLINE 1: ${q}`); err = true; continue; } out.push(` count \n-------\n${String(t[m[1]].rows.length).padStart(6)}\n(1 row)\n`); continue; }
    if ((m = q.match(/^SELECT\s+\*\s+FROM\s+(?:public\.)?(\w+)(?:\s+LIMIT\s+(\d+))?/i))) { const tb = t[m[1]]; if (!tb) { out.push(`ERROR:  relation "${m[1]}" does not exist\nLINE 1: ${q}`); err = true; continue; } const rows = tb.rows.slice(0, m[2] ? Number(m[2]) : 1e9); out.push(" " + tb.cols.join(" | "), "-".repeat(tb.cols.join(" | ").length + 2), ...rows.map(r => " " + r.join(" | ")), `(${rows.length} row${rows.length === 1 ? "" : "s"})`, ""); continue; }
    if (/^SELECT\s+(version|1|now)/i.test(q)) { out.push(" ?column? \n----------\n        1\n(1 row)\n"); continue; }
    if ((m = q.match(/^CREATE DATABASE\s+(\w+)/i))) { out.push("CREATE DATABASE"); continue; }
    out.push(`ERROR:  syntax error at or near "${q.split(/\s+/)[0]}"\nLINE 1: ${q}\n        ^`); err = true;
  }
  return { out: out.join("\n"), err };
};
Sim.pgDump = (db, dbn) => {
  let s = `--\n-- PostgreSQL database dump\n--\n\n-- Dumped from database version 16.4\n-- Dumped by pg_dump version 16.4\n\nSET statement_timeout = 0;\nSET client_encoding = 'UTF8';\n\n`;
  for (const [n, tb] of Object.entries(db.tables)) {
    s += `--\n-- Name: ${n}; Type: TABLE; Schema: public; Owner: postgres\n--\n\nCREATE TABLE public.${n} (\n${tb.cols.map((c, i) => `    ${c} ${i === 0 ? "integer NOT NULL" : c === "qty" ? "integer" : "text"}`).join(",\n")}\n);\n\n`;
    s += `--\n-- Data for Name: ${n}; Type: TABLE DATA; Schema: public; Owner: postgres\n--\n\nCOPY public.${n} (${tb.cols.join(", ")}) FROM stdin;\n${tb.rows.map(r => r.join("\t")).join("\n")}${tb.rows.length ? "\n" : ""}\\.\n\n`;
  }
  return s + "--\n-- PostgreSQL database dump complete\n--\n";
};
// psql / pg_dump run inside a postgres container (or from a host with a client installed)
Dk.pgTarget = (x, a) => {
  const [f, ops] = flags(a, "U:d:h:p:c:f:F:"); let host = f.h, dbn = f.d || ops[0];
  const user = f.U || "postgres";
  let st = null;
  if (x.h.kind === "ctr" && !host) { const p = x.h.procs.find(q => q.kind === "pg"); if (!p) return { err: `psql: error: connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed: No such file or directory\n\tIs the server running locally and accepting connections on that socket?` }; st = p.pg; }
  else { const r = Net.resolve(x.w, x.h, host || "localhost"); if (r.err) return { err: `psql: error: could not translate host name "${host}" to address: Name or service not known` }; const c = Net.connect(x.w, x.h, r.ip, Number(f.p || 5432)); if (c.err || c.listener.kind !== "pg") return { err: `psql: error: connection to server at "${host || "localhost"}" (${r.ip}), port ${f.p || 5432} failed: ${c.err === "timeout" ? "Connection timed out" : "Connection refused"}\n\tIs the server running on that host and accepting TCP/IP connections?` }; st = c.listener.proc.pg; }
  const data = st.vol.data;
  if (!data.users || data.users[user] === undefined) return { err: `psql: error: connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed: FATAL:  role "${user}" does not exist` };
  dbn = dbn || user;
  if (!data.dbs[dbn]) return { err: `psql: error: connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed: FATAL:  database "${dbn}" does not exist` };
  return { db: data.dbs[dbn], dbn, f };
};
Object.assign(Sim.cmds, {
  psql(x, a) {
    if (!(x.h.tools || []).includes("psql") && x.h.kind === "ctr") Sim.die(127, "sh: psql: not found");
    const t = Dk.pgTarget(x, a); if (t.err) { x.error(t.err); return 2; }
    const sql = t.f.c || (t.f.f ? FS.read(x.h, Sim.resolvePath(x.f, t.f.f)) : x.stdin);
    if (!sql || !sql.trim()) { x.print(`psql (16.4)\nType "help" for help.\n\n${C.dim("[sim] interactive psql isn't simulated: use psql -c \"SQL\" or psql < file.sql")}`); return 0; }
    const r = Sim.sql(t.db, sql, x); if (r.out) x.print(r.out); return r.err && t.f.c ? 1 : 0;
  },
  pg_dump(x, a) { if (!(x.h.tools || []).includes("pg_dump") && x.h.kind === "ctr") Sim.die(127, "sh: pg_dump: not found"); const t = Dk.pgTarget(x, a); if (t.err) { x.error(t.err.replace(/^psql/, "pg_dump")); return 1; } x.print(Sim.pgDump(t.db, t.dbn).replace(/\n$/, "")); }
});

/* ---------- the docker CLI ---------- */
const dockerHelp = "Usage:  docker [OPTIONS] COMMAND\n\nCommon Commands:\n  run         Create and run a new container from an image\n  exec        Execute a command in a running container\n  ps          List containers\n  build       Build an image from a Dockerfile\n  pull        Download an image from a registry\n  push        Upload an image to a registry\n  images      List images\n  login       Log in to a registry\n  compose     Docker Compose\n  logs        Fetch the logs of a container\n  stop/start/restart/rm/rmi/inspect/tag/volume/network/history";
Dk.parseRun = (a) => {
  const o = { env: {}, ports: [], mounts: [], nets: [], tags: [], cmd: [] }; let i = 0;
  for (; i < a.length; i++) {
    const s = a[i]; if (!s.startsWith("-")) break;
    const val = () => (s.includes("=") ? s.split(/=(.*)/)[1] : a[++i]);
    const k = s.split("=")[0];
    if (k === "-d" || k === "--detach") o.detach = true;
    else if (k === "-it" || k === "-ti" || k === "-i" || k === "-t") { o.tty = true; }
    else if (k === "-dit" || k === "-itd") { o.tty = true; o.detach = true; }
    else if (k === "--rm") o.rm = true;
    else if (k === "--privileged") o.privileged = true;
    else if (k === "--name") o.name = val();
    else if (k === "-p" || k === "--publish") { const v = val(); const m = v.match(/^(?:(\d+\.\d+\.\d+\.\d+):)?(\d+):(\d+)(?:\/tcp)?$/); if (!m) return { err: `docker: invalid publish opts format (should be name=value but got '${v}')` }; o.ports.push({ hp: Number(m[2]), cp: Number(m[3]), addr: m[1] }); }
    else if (k === "-e" || k === "--env") { const v = val(); const j = v.indexOf("="); if (j > 0) o.env[v.slice(0, j)] = v.slice(j + 1); }
    else if (k === "--env-file") o.envFile = val();
    else if (k === "-v" || k === "--volume") { const v = val(); const [src, tgt] = v.split(":"); o.mounts.push(src.startsWith("/") || src.startsWith(".") ? { bind: src, target: tgt } : { vol: src, target: tgt }); }
    else if (k === "--network" || k === "--net") o.nets.push(val());
    else if (k === "--restart") o.restart = val();
    else if (k === "-u" || k === "--user") o.user = val();
    else if (k === "--health-cmd") o.health = { ...(o.health || {}), cmd: val() };
    else if (k === "--health-interval") o.health = { ...(o.health || {}), interval: Dk.secs(val()) };
    else if (["--memory", "-m", "--cpus", "--read-only", "--platform", "--init", "--pull", "--entrypoint", "--hostname", "-w", "--workdir"].includes(k)) { if (!["--read-only", "--init"].includes(k) && !s.includes("=")) i++; }
    else return { err: `unknown flag: ${k}\nSee 'docker run --help'.` };
  }
  o.image = a[i]; o.cmd = a.slice(i + 1);
  return o;
};
Dk.pull = (x, ref, quiet) => {
  const d = x.h.docker, w = x.w, full = Dk.normRef(ref);
  const reg = full.match(/^([\w.-]+\.[\w]+(?::\d+)?)\/(.+):([^:]+)$/);
  if (reg) {
    const repo = w.registry.repos[reg[1] + "/" + reg[2]];
    if (!repo || !repo.tags[reg[3]]) return { err: `Error response from daemon: manifest unknown${repo ? "" : ": repository " + reg[2] + " not found"}` };
    if (repo.private && !d.logins[reg[1]]) return { err: `Error response from daemon: Head "https://${reg[1]}/v2/${reg[2]}/manifests/${reg[3]}": unauthorized` };
    const img = JSON.parse(JSON.stringify(repo.tags[reg[3]])); d.images[img.id] = img; d.tags[full] = img.id;
    if (!quiet) x.print(`${reg[3]}: Pulling from ${reg[2]}\n${Sim.hex(w, 12)}: Pull complete\n${Sim.hex(w, 12)}: Pull complete\nDigest: sha256:${img.id.slice(0, 64)}\nStatus: Downloaded newer image for ${full}\n${full}`);
    return { img };
  }
  const b = Dk.base(ref);
  if (!b) return { err: `Error response from daemon: pull access denied for ${ref.split(":")[0]}, repository does not exist or may require 'docker login': denied: requested access to the resource is denied` };
  const id = Sim.hash(b.name) + Sim.hash(b.name + "img") + Sim.hex({ rng: Number.parseInt(Sim.hash(b.name), 16) | 0 }, 48);
  const users = b.users.slice();
  d.images[id] = d.images[id] || { id, created: w.tick - 5000, size: b.size, base: b.name, distro: b.distro, users, tools: b.tools.slice(), files: {}, env: { PATH: "/usr/local/bin:/usr/bin:/bin" }, workdir: "/", user: b.user || "root", cmd: b.cmd || (b.node ? ["node"] : b.kind === "postgres" ? ["postgres"] : null), health: null, vulns: b.vulns.slice(), node: !!b.node, kind: b.kind || null, app: null, expose: b.expose || [], layers: 5, leaked: [] };
  d.tags[full] = id; if (full !== b.name + (b.name.includes(":") ? "" : ":latest")) d.tags[Dk.normRef(b.name)] = id;
  if (!quiet) x.print(`${full.split(":").pop()}: Pulling from library/${full.split(":")[0]}\n${Sim.hex(w, 12)}: Pull complete\n${Sim.hex(w, 12)}: Pull complete\nDigest: sha256:${Sim.hash(b.name)}${Sim.hex(w, 56)}\nStatus: Downloaded newer image for ${full}`);
  return { img: d.images[id] };
};
Dk.need = x => { if (!x.h.docker) Sim.die(127, "Command 'docker' not found, but can be installed with:\n\nsudo apt install docker.io"); const u = x.h.users[x.user]; if (!x.root && !(u && u.groups.includes("docker"))) Sim.die(1, `permission denied while trying to connect to the Docker daemon socket at unix:///var/run/docker.sock: Get "http://%2Fvar%2Frun%2Fdocker.sock/v1.47/containers/json": dial unix /var/run/docker.sock: connect: permission denied\n${C.dim("(add yourself to the docker group: sudo usermod -aG docker $USER, then log in again)")}`); return x.h.docker; };
Dk.runCtr = (x, o, extra = {}) => {
  const d = x.h.docker, w = x.w;
  let img = Dk.findImage(d, o.image);
  if (!img) { x.print(`Unable to find image '${Dk.normRef(o.image)}' locally`); const p = Dk.pull(x, o.image); if (p.err) { x.error("docker: " + p.err + ".\nSee 'docker run --help'."); return 125; } img = p.img; }
  if (o.envFile) { const t = FS.read(x.h, Sim.resolvePath(x.f, o.envFile)); if (t == null) { x.error(`docker: open ${o.envFile}: no such file or directory.`); return 125; } t.split("\n").forEach(l => { const m = l.match(/^\s*([\w.]+)\s*=\s*(.*)$/); if (m) o.env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }); }
  for (const n of o.nets) if (!d.nets[n]) { x.error(`docker: Error response from daemon: network ${n} not found.`); return 125; }
  const r = Dk.create(w, x.h, img, { name: o.name, env: o.env, ports: o.ports, mounts: o.mounts, privileged: o.privileged, nets: o.nets.length ? o.nets : ["bridge"], restart: o.restart, user: o.user, cmd: o.cmd, rm: o.rm, ref: Dk.normRef(o.image).replace(/:latest$/, img && o.image.includes(":") ? ":latest" : ""), healthOverride: o.health, ...extra });
  if (r.err) { x.error(r.err + "\nSee 'docker run --help'."); return 125; }
  const c = r.ctr; c.tty = o.tty && !o.detach; c.imageRef = o.image;
  if (o.cmd.length) c.cmdOverride = true;
  const s = Dk.start(w, x.h, c);
  if (s.err) { x.error(s.err); return 125; }
  Sim.fx(w, { type: "spawn", node: Sim.mapId(w, c) });
  if (c.tty && c.state === "running" && /sh$/.test((c.cmd || [""])[0])) { x.w.sess.stack.push({ host: x.h.name, ctr: c.id, user: c.user, cwd: c.workdir || "/", env: { ...c.env, HOME: c.user === "root" ? "/root" : "/home/" + c.user } }); return 0; }
  if (o.detach) { x.print(c.id); return 0; }
  // foreground: show what it printed
  c.logs.forEach(l => x.print(l.s));
  if (c.state === "running") x.print(C.dim(`[sim] the container keeps running. A real terminal would stay attached here; in the simulator it carries on in the background. Stop it with: docker stop ${c.cname}`));
  return c.state === "exited" ? c.exitCode : 0;
};
Object.assign(Sim.cmds, {
  docker(x, a) {
    if (!a.length || a[0] === "--help") { x.print(dockerHelp); return 0; }
    if (a[0] === "-v" || a[0] === "--version") { x.print("Docker version 27.3.1, build ce12230"); return 0; }
    if (a[0] === "compose") return Dk.compose(x, a.slice(1));
    const d = Dk.need(x), w = x.w, h = x.h;
    const [cmd, ...r] = a;
    const ctrOr = ref => { const c = Dk.ctr(d, ref); if (!c) Sim.die(1, `Error response from daemon: No such container: ${ref}`); return c; };
    switch (cmd) {
      case "version": x.print("Client: Docker Engine - Community\n Version:           27.3.1\nServer: Docker Engine - Community\n Engine:\n  Version:          27.3.1"); return 0;
      case "info": x.print(`Containers: ${Object.keys(d.ctrs).length}\n Running: ${Object.values(d.ctrs).filter(c => c.state === "running").length}\nImages: ${Object.keys(d.images).length}\nServer Version: 27.3.1\nStorage Driver: overlay2`); return 0;
      case "build": case "buildx": {
        const rr = cmd === "buildx" ? r.slice(1) : r; const o = { tags: [], args: {} }; let ctx = null;
        for (let i = 0; i < rr.length; i++) { const s = rr[i]; if (s === "-t" || s === "--tag") o.tags.push(rr[++i]); else if (s.startsWith("--tag=")) o.tags.push(s.slice(6)); else if (s === "-f" || s === "--file") o.file = rr[++i]; else if (s === "--build-arg") { const [k, ...v] = rr[++i].split("="); o.args[k] = v.join("="); } else if (s === "--no-cache") o.noCache = true; else if (s === "--push" || s === "--load" || s === "-q" || s === "--pull") continue; else if (s === "--platform" || s === "--target") i++; else ctx = s; }
        if (!ctx) { x.error("ERROR: \"docker buildx build\" requires exactly 1 argument.\nSee 'docker buildx build --help'.\n\nUsage:  docker buildx build [OPTIONS] PATH | URL | -\n" + C.dim("(don't forget the dot: docker build -t catshop:1.0 .)")); return 1; }
        if (o.noCache) d.cache = {};
        return Dk.build(x, ctx, o);
      }
      case "images": case "image": {
        if (cmd === "image" && r[0] === "ls" || cmd === "images") {
          const rows = Object.entries(d.tags).map(([t, id]) => { const i = d.images[id]; const k = t.lastIndexOf(":"); return [t.slice(0, k), t.slice(k + 1), id.slice(0, 12), Dk.age(w, i.created), (i.size >= 1000 ? (i.size / 1000).toFixed(2) + "GB" : i.size + "MB")]; });
          Object.values(d.images).filter(i => !Dk.tagsOf(d, i.id).length).forEach(i => rows.push(["<none>", "<none>", i.id.slice(0, 12), Dk.age(w, i.created), i.size + "MB"]));
          x.print(Sim.table([["REPOSITORY", "TAG", "IMAGE ID", "CREATED", "SIZE"], ...rows])); return 0;
        }
        if (r[0] === "rm") return Sim.cmds.docker(x, ["rmi", ...r.slice(1)]);
        if (r[0] === "prune") { let n = 0; for (const i of Object.values(d.images)) if (!Dk.tagsOf(d, i.id).length && !Object.values(d.ctrs).some(c => c.image === i.id)) { delete d.images[i.id]; n++; } x.print(`Total reclaimed space: ${n * 150}MB`); return 0; }
        return 1;
      }
      case "history": { const img = Dk.findImage(d, r[0]); if (!img) Sim.die(1, `Error response from daemon: No such image: ${r[0]}`); x.print(Sim.table([["IMAGE", "CREATED", "CREATED BY", "SIZE"], [img.id.slice(0, 12), Dk.age(w, img.created), `CMD ${JSON.stringify(img.cmd)}`, "0B"], ...(img.user !== "root" ? [["<missing>", Dk.age(w, img.created), `USER ${img.user}`, "0B"]] : []), ["<missing>", Dk.age(w, img.created), `COPY . ${img.workdir} # buildkit`, "24.6kB"], ["<missing>", "2 weeks ago", `/bin/sh -c #(nop) base ${img.base}`, img.size + "MB"]])); return 0; }
      case "run": { const o = Dk.parseRun(r); if (o.err) { x.error(o.err); return 125; } if (!o.image) { x.error("docker: 'docker run' requires at least 1 argument.\nSee 'docker run --help'."); return 125; } return Dk.runCtr(x, o); }
      case "create": { const o = Dk.parseRun(r); const img = Dk.findImage(d, o.image) || Dk.pull(x, o.image, true).img; if (!img) return 125; const c = Dk.create(w, h, img, { ...o, nets: o.nets.length ? o.nets : ["bridge"] }); if (c.err) { x.error(c.err); return 125; } x.print(c.ctr.id); return 0; }
      case "ps": case "container": {
        const all = r.includes("-a") || r.includes("--all"), quiet = r.includes("-q");
        if (cmd === "container" && r[0] !== "ls") return Sim.cmds.docker(x, r);
        const list = Object.values(d.ctrs).filter(c => all || c.state === "running" || c.state === "restarting").sort((p, q) => q.created - p.created);
        if (quiet) { list.forEach(c => x.print(c.id.slice(0, 12))); return 0; }
        x.print(Sim.table([["CONTAINER ID", "IMAGE", "COMMAND", "CREATED", "STATUS", "PORTS", "NAMES"], ...list.map(c => [c.id.slice(0, 12), (c.imageRef || "").replace(/:latest$/, ""), `"${(c.cmd || []).join(" ").slice(0, 18)}${(c.cmd || []).join(" ").length > 18 ? "…" : ""}"`, Dk.age(w, c.created), Dk.status(w, c), c.state === "running" ? c.ports.map(p => `0.0.0.0:${p.hp}->${p.cp}/tcp`).join(", ") || (d.images[c.image]?.expose || []).map(p => `${p}/tcp`).join(", ") : "", c.cname])])); return 0;
      }
      case "logs": {
        const [f, ops] = flags(r, "n: tail:"); const tail = f.n || f.tail; const c = ctrOr(ops[0]);
        let L = c.logs; if (tail && tail !== "all") L = L.slice(-Number(tail));
        L.forEach(l => (l.stream === "err" ? x.error : x.print).call(x, (f.t || f.timestamps ? Sim.iso(SIM_BASE + l.t * SIM_TICK_MS) + " " : "") + l.s));
        if (f.f || f.follow) x.print(C.dim("[sim] -f keeps following; run it again to see new lines."));
        return 0;
      }
      case "exec": {
        let i = 0, user = null, tty = false, env = {}; for (; i < r.length && r[i].startsWith("-"); i++) { if (r[i] === "-u" || r[i] === "--user") user = r[++i]; else if (/^-[it]+$/.test(r[i])) tty = true; else if (r[i] === "-e") { const [k, ...v] = r[++i].split("="); env[k] = v.join("="); } else if (r[i] === "-w") i++; }
        const c = ctrOr(r[i]); const cmdA = r.slice(i + 1);
        if (c.state !== "running") Sim.die(1, `Error response from daemon: container ${c.id} is not running`);
        if (!cmdA.length) Sim.die(1, `"docker exec" requires at least 2 arguments.\nSee 'docker exec --help'.`);
        const shell = /^(\/bin\/)?(ba)?sh$/.test(cmdA[0]);
        if (shell && !(c.tools || []).includes(cmdA[0].replace(/^\/bin\//, ""))) Sim.die(126, `OCI runtime exec failed: exec failed: unable to start container process: exec: "${cmdA[0]}": executable file not found in $PATH: unknown`);
        const f = { host: h.name, ctr: c.id, user: user || c.user, cwd: c.workdir || "/", env: { ...c.env, ...env, HOME: (user || c.user) === "root" ? "/root" : "/home/" + (user || c.user) } };
        if (shell && cmdA.length === 1) { if (!tty) { x.print(C.dim("[sim] add -it for an interactive shell: docker exec -it " + c.cname + " sh")); } x.w.sess.stack.push(f); return 0; }
        const sub = Sim.ctx(w, f, { stdin: x.stdin }); let code;
        const line = shell && cmdA[1] === "-c" ? cmdA.slice(2).join(" ") : cmdA.map(s => /[\s;|&]/.test(s) ? `'${s.replace(/'/g, "'\\''")}'` : s).join(" ");
        try { code = Sim.runList(sub, Sim.parseLine(line)); } catch (e) { sub.error(e.message); code = 1; }
        if (sub.errBuf.some(e => /command not found/.test(e))) { sub.errBuf = [`OCI runtime exec failed: exec failed: unable to start container process: exec: "${cmdA[0]}": executable file not found in $PATH: unknown`]; code = 126; }
        x.outBuf.push(...sub.outBuf); x.errBuf.push(...sub.errBuf); return code;
      }
      case "stop": case "kill": for (const ref of r.filter(s => !s.startsWith("-"))) { const c = ctrOr(ref); Dk.stop(w, h, c, cmd === "kill" ? "kill" : "stop"); if (c.rm) delete d.ctrs[c.id]; x.print(ref); } Sim.tick(w, 1); return 0;
      case "start": for (const ref of r.filter(s => !s.startsWith("-"))) { const c = ctrOr(ref); c.stoppedByUser = false; const s = Dk.start(w, h, c); if (s.err) { x.error(s.err.replace(/^docker: /, "")); return 1; } x.print(ref); } return 0;
      case "restart": for (const ref of r.filter(s => !s.startsWith("-"))) { const c = ctrOr(ref); Dk.stop(w, h, c); c.stoppedByUser = false; const s = Dk.start(w, h, c); if (s.err) { x.error(s.err); return 1; } x.print(ref); } return 0;
      case "rm": {
        const force = r.includes("-f") || r.includes("--force"), vols = r.includes("-v");
        for (const ref of r.filter(s => !s.startsWith("-"))) { const c = ctrOr(ref); if (c.state === "running" && !force) { x.error(`Error response from daemon: cannot remove container "/${c.cname}": container is running: stop the container before removing or force remove`); return 1; } Dk.stop(w, h, c, "kill"); delete d.ctrs[c.id]; if (vols) c.mounts.filter(m => m.anon).forEach(m => delete d.vols[m.vol]); x.print(ref); }
        return 0;
      }
      case "rmi": for (const ref of r.filter(s => !s.startsWith("-"))) { const img = Dk.findImage(d, ref); if (!img) { x.error(`Error response from daemon: No such image: ${ref}`); return 1; } const user = Object.values(d.ctrs).find(c => c.image === img.id); if (user && !r.includes("-f")) { x.error(`Error response from daemon: conflict: unable to remove repository reference "${ref}" (must force) - container ${user.id.slice(0, 12)} is using its referenced image ${img.id.slice(0, 12)}`); return 1; } delete d.tags[Dk.normRef(ref)]; x.print(`Untagged: ${Dk.normRef(ref)}`); if (!Dk.tagsOf(d, img.id).length) { delete d.images[img.id]; x.print(`Deleted: sha256:${img.id.slice(0, 64)}`); } } return 0;
      case "tag": { const img = Dk.findImage(d, r[0]); if (!img) { x.error(`Error response from daemon: No such image: ${r[0]}`); return 1; } if (!r[1]) return 1; d.tags[Dk.normRef(r[1])] = img.id; return 0; }
      case "pull": { const p = Dk.pull(x, r[0]); if (p.err) { x.error(p.err); return 1; } return 0; }
      case "login": {
        const [f, ops] = flags(r, "u: p: username: password:"); f.u = f.u || f.username; f.p = f.p || f.password; const reg = ops[0] || "docker.io";
        const tok = f["password-stdin"] ? x.stdin.trim() : f.p;
        if (!f.u) { x.error(`Error: Cannot perform an interactive login from a non TTY device\n${C.dim("[sim] use: echo $GHCR_TOKEN | docker login ghcr.io -u you --password-stdin")}`); return 1; }
        if (!tok) { x.error("Error: Password Required"); return 1; }
        if (Sim.registry && !Sim.registry.tokenOk(w, reg, f.u, tok)) { x.error(`Error response from daemon: Get "https://${reg}/v2/": denied: denied`); return 1; }
        d.logins[reg] = f.u; if (f.p) x.error("WARNING! Using --password via the CLI is insecure. Use --password-stdin.");
        x.print("Login Succeeded"); return 0;
      }
      case "logout": delete d.logins[r[0] || "docker.io"]; x.print(`Removing login credentials for ${r[0] || "https://index.docker.io/v1/"}`); return 0;
      case "push": {
        const ref = Dk.normRef(r[0] || ""), img = Dk.findImage(d, ref); if (!img) { x.error(`An image does not exist locally with the tag: ${r[0]}`); return 1; }
        const m = ref.match(/^([\w.-]+\.[\w]+(?::\d+)?)\/(.+):([^:]+)$/);
        if (!m) { x.error(`denied: requested access to the resource is denied\n${C.dim("(tag it with a registry first, e.g. docker tag catshop:1.0 ghcr.io/you/catshop:1.0)")}`); return 1; }
        if (!d.logins[m[1]]) { x.error(`unauthorized: authentication required\n${C.dim("(log in first: echo $GHCR_TOKEN | docker login " + m[1] + " -u you --password-stdin)")}`); return 1; }
        Sim.registry.push(w, m[1] + "/" + m[2], m[3], img);
        x.slow(); x.print(`The push refers to repository [${m[1]}/${m[2]}]\n${Sim.hex(w, 12)}: Pushed\n${Sim.hex(w, 12)}: Layer already exists\n${m[3]}: digest: sha256:${img.id.slice(0, 64)} size: 1573`); return 0;
      }
      case "inspect": {
        const [f, ops] = flags(r, "f: format:"); const fmt = f.format || f.f; const c = Dk.ctr(d, ops[0]); const img = !c && Dk.findImage(d, ops[0]);
        if (!c && !img) { x.error(`Error: No such object: ${ops[0]}`); return 1; }
        const obj = c ? { Id: c.id, Name: "/" + c.cname, State: { Status: c.state, Running: c.state === "running", ExitCode: c.exitCode, Health: c.health ? { Status: c.health.status, FailingStreak: c.health.fails, Log: c.health.log.map(l => ({ ExitCode: l.code, Output: l.out })) } : undefined }, RestartCount: c.restarts, HostConfig: { Privileged: !!c.privileged, Binds: (c.mounts || []).filter(m => m.bind).map(m => `${m.bind}:${m.target}`), RestartPolicy: { Name: c.restart || "no" } }, Config: { User: c.user === "root" ? "" : c.user, Env: Object.entries(c.env).map(([k, v]) => `${k}=${v}`), Image: c.imageRef, Cmd: c.cmd }, NetworkSettings: { Networks: Object.fromEntries(Object.entries(c.ips).map(([n, ip]) => [n, { IPAddress: ip }])), IPAddress: c.ip }, Mounts: c.mounts.map(m => ({ Type: m.vol ? "volume" : "bind", Name: m.vol, Source: m.bind, Destination: m.target })) }
          : { Id: "sha256:" + img.id, RepoTags: Dk.tagsOf(d, img.id), Config: { User: img.user === "root" ? "" : img.user, Env: Object.entries(img.env).map(([k, v]) => `${k}=${v}`), Cmd: img.cmd, ExposedPorts: Object.fromEntries(img.expose.map(p => [p + "/tcp", {}])), Healthcheck: img.health ? { Test: ["CMD-SHELL", img.health.cmd], Interval: img.health.interval * 1e9 } : undefined }, Size: img.size * MB };
        if (fmt) { const v = fmt.replace(/\{\{\s*(json\s+)?\.([\w.]+)\s*\}\}/g, (m, js, p) => { let o = obj; for (const k of p.split(".")) o = o == null ? undefined : o[k]; return js ? JSON.stringify(o) : o === undefined ? "<no value>" : typeof o === "object" ? JSON.stringify(o) : String(o); }); x.print(v); return 0; }
        x.print(JSON.stringify([obj], null, 4)); return 0;
      }
      case "volume": {
        const [v, ...rest] = r;
        if (v === "ls") { x.print(Sim.table([["DRIVER", "VOLUME NAME"], ...Object.keys(d.vols).map(n => ["local", n])])); return 0; }
        if (v === "create") { const n = rest[0] || Sim.hex(w, 64); d.vols[n] = d.vols[n] || { name: n, created: w.tick, data: {} }; x.print(n); return 0; }
        if (v === "rm") { for (const n of rest) { if (!d.vols[n]) { x.error(`Error response from daemon: get ${n}: no such volume`); return 1; } const used = Object.values(d.ctrs).find(c => c.mounts.some(m => m.vol === n)); if (used) { x.error(`Error response from daemon: remove ${n}: volume is in use - [${used.id}]`); return 1; } delete d.vols[n]; x.print(n); } return 0; }
        if (v === "inspect") { const vol = d.vols[rest[0]]; if (!vol) { x.error(`Error response from daemon: get ${rest[0]}: no such volume`); return 1; } x.print(JSON.stringify([{ Name: vol.name, Driver: "local", Mountpoint: `/var/lib/docker/volumes/${vol.name}/_data`, Scope: "local" }], null, 4)); return 0; }
        if (v === "prune") { let n = 0; for (const [k, vol] of Object.entries(d.vols)) if (!Object.values(d.ctrs).some(c => c.mounts.some(m => m.vol === k)) && (vol.anon || rest.includes("-a"))) { delete d.vols[k]; n++; } x.print(`Deleted Volumes:\n${n} volumes\n\nTotal reclaimed space: ${n * 48}MB`); return 0; }
        return 1;
      }
      case "network": {
        const [v, ...rest] = r;
        if (v === "ls") { x.print(Sim.table([["NETWORK ID", "NAME", "DRIVER", "SCOPE"], ...Object.values(d.nets).map(n => [Sim.hash(n.name) + "abcd", n.name, n.name === "host" ? "host" : "bridge", "local"])])); return 0; }
        if (v === "create") { const n = rest.filter(s => !s.startsWith("-"))[0]; d.nets[n] = { name: n, subnet: `172.${d.netSeq++}.0`, next: 2 }; x.print(Sim.hash(n) + Sim.hex(w, 56)); return 0; }
        if (v === "rm") { rest.forEach(n => delete d.nets[n]); return 0; }
        return 1;
      }
      case "system": if (r[0] === "df") { x.print(Sim.table([["TYPE", "TOTAL", "ACTIVE", "SIZE", "RECLAIMABLE"], ["Images", Object.keys(d.images).length, new Set(Object.values(d.ctrs).map(c => c.image)).size, Object.values(d.images).reduce((t, i) => t + i.size, 0) + "MB", "0B"], ["Containers", Object.keys(d.ctrs).length, Object.values(d.ctrs).filter(c => c.state === "running").length, "1.2MB", "0B"], ["Local Volumes", Object.keys(d.vols).length, Object.keys(d.vols).length, "48MB", "0B"]])); return 0; } if (r[0] === "prune") { let n = 0; for (const c of Object.values(d.ctrs)) if (c.state !== "running") { delete d.ctrs[c.id]; n++; } x.print(`Deleted Containers: ${n}\nTotal reclaimed space: ${n * 12}MB`); return 0; } return 1;
      case "stats": x.print(Sim.table([["CONTAINER ID", "NAME", "CPU %", "MEM USAGE / LIMIT", "NET I/O"], ...Object.values(d.ctrs).filter(c => c.state === "running").map(c => [c.id.slice(0, 12), c.cname, (0.1 + Sim.rand(w)).toFixed(2) + "%", `${20 + Sim.int(w, 0, 30)}MiB / 2GiB`, "1.2kB / 800B"])])); x.print(C.dim("[sim] one snapshot (docker stats normally keeps refreshing)")); return 0;
      default: x.error(`docker: '${cmd}' is not a docker command.\nSee 'docker --help'`); return 1;
    }
  }
});
Dk.status = (w, c) => c.state === "running" ? `Up ${Dk.up(w, c.started)}${c.health ? ` (${c.health.status === "starting" ? "health: starting" : c.health.status})` : ""}` : c.state === "restarting" ? `Restarting (${c.exitCode}) ${Dk.up(w, c.finished || c.created)} ago` : c.state === "created" ? "Created" : `Exited (${c.exitCode}) ${Dk.up(w, c.finished || c.created)} ago`;

/* ---------- Docker Compose ---------- */
Dk.composeFile = (x, fileOpt) => {
  const names = fileOpt ? [fileOpt] : ["compose.yaml", "compose.yml", "docker-compose.yaml", "docker-compose.yml"];
  for (const n of names) { const p = Sim.resolvePath(x.f, n); const t = FS.read(x.h, p); if (t != null) return { p, t, dir: Sim.dirname(p) }; }
  return null;
};
Dk.loadCompose = (x, fileOpt, projOpt) => {
  const f = Dk.composeFile(x, fileOpt);
  if (!f) return { err: "no configuration file provided: not found" };
  const dotenv0 = {}; (FS.read(x.h, f.dir + "/.env") || "").split("\n").forEach(l => { const m = l.match(/^\s*([\w.]+)\s*=\s*(.*)$/); if (m) dotenv0[m[1]] = m[2]; });
  const text = f.t.replace(/\$\{(\w+)(?::?-([^}]*))?\}/g, (m, v, def) => x.f.env[v] ?? dotenv0[v] ?? def ?? "");
  const y = Parse.yaml(text); if (!y.ok) return { err: `yaml: line ${y.line}: ${y.error}` };
  const doc = y.value || {};
  if (!doc.services || typeof doc.services !== "object") return { err: `${Sim.basename(f.p)}: services must be a mapping` };
  const project = projOpt || doc.name || Sim.basename(f.dir).toLowerCase().replace(/[^a-z0-9_-]/g, "");
  const vols = doc.volumes || {};
  const svcs = {};
  for (const [name, s] of Object.entries(doc.services)) {
    if (!s || typeof s !== "object") return { err: `services.${name} must be a mapping` };
    const known = ["image", "build", "ports", "environment", "env_file", "depends_on", "volumes", "healthcheck", "restart", "command", "networks", "container_name", "expose", "user", "deploy", "labels", "working_dir", "entrypoint"];
    const bad = Object.keys(s).find(k => !known.includes(k)); if (bad) return { err: `validating ${Sim.basename(f.p)}: services.${name} additional properties '${bad}' not allowed` };
    if (!s.image && !s.build) return { err: `service "${name}" has neither an image nor a build context specified: invalid compose project` };
    const env = {};
    if (Array.isArray(s.environment)) s.environment.forEach(e => { const i = String(e).indexOf("="); if (i > 0) env[e.slice(0, i)] = e.slice(i + 1); });
    else if (s.environment) Object.entries(s.environment).forEach(([k, v]) => (env[k] = v == null ? "" : String(v)));
    for (const ef of [].concat(s.env_file || [])) { const t = FS.read(x.h, Sim.resolvePath({ cwd: f.dir, env: {} }, ef)); if (t == null) return { err: `env file ${Sim.resolvePath({ cwd: f.dir, env: {} }, ef)} not found: stat ${ef}: no such file or directory` }; t.split("\n").forEach(l => { const m = l.match(/^\s*([\w.]+)\s*=\s*(.*)$/); if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^["']|["']$/g, ""); }); }
    // ${VAR} interpolation from a .env file next to compose.yaml
    const dotenv = {}; (FS.read(x.h, f.dir + "/.env") || "").split("\n").forEach(l => { const m = l.match(/^\s*([\w.]+)\s*=\s*(.*)$/); if (m) dotenv[m[1]] = m[2]; });
    for (const k of Object.keys(env)) env[k] = env[k].replace(/\$\{(\w+)(?::?-([^}]*))?\}/g, (m, v, def) => dotenv[v] ?? x.f.env[v] ?? def ?? "");
    const ports = [];
    for (const p of [].concat(s.ports || [])) { const m = String(p).match(/^(?:(\d+\.\d+\.\d+\.\d+):)?(\d+):(\d+)(?:\/tcp)?$/); if (!m) return { err: `services.${name}.ports: invalid port "${p}" (use "HOST:CONTAINER", e.g. "8080:3000")` }; ports.push({ hp: Number(m[2]), cp: Number(m[3]), addr: m[1] }); }
    const mounts = [];
    for (const v of [].concat(s.volumes || [])) { const [src, tgt] = String(v).split(":"); if (!tgt) continue; if (src.startsWith("/") || src.startsWith(".")) mounts.push({ bind: Sim.resolvePath({ cwd: f.dir, env: {} }, src), target: tgt }); else { if (!(src in vols)) return { err: `service "${name}" refers to undefined volume ${src}: invalid compose project` }; mounts.push({ vol: `${project}_${src}`, target: tgt }); } }
    let deps = s.depends_on || []; if (!Array.isArray(deps)) deps = Object.entries(deps).map(([k, v]) => ({ name: k, cond: v && v.condition })); else deps = deps.map(n => ({ name: n }));
    for (const dd of deps) if (!doc.services[dd.name]) return { err: `service "${name}" depends on undefined service "${dd.name}": invalid compose project` + (/^[A-Z][A-Z0-9_]*$|=/.test(dd.name) ? `\n\x1b[2m[sim] depends_on only lists other services (like db). "${dd.name}" looks like a setting: put it under environment:, and check the indentation with cat ${Sim.basename(f.p)}\x1b[0m` : "") };
    let health = null;
    if (s.healthcheck && !s.healthcheck.disable) { const t = s.healthcheck.test; const cmd = Array.isArray(t) ? t.filter(z => z !== "CMD" && z !== "CMD-SHELL").join(" ") : String(t || ""); health = { cmd, interval: Dk.secs(s.healthcheck.interval || "30s"), retries: Number(s.healthcheck.retries || 3), start: Dk.secs(s.healthcheck.start_period || "0s") }; }
    const build = s.build ? (typeof s.build === "string" ? { context: s.build } : s.build) : null;
    const cmd = s.command ? (Array.isArray(s.command) ? s.command.map(String) : String(s.command).split(" ")) : null;
    svcs[name] = { name, image: s.image, build, env, ports, mounts, deps, health, restart: s.restart || "no", cmd, user: s.user != null ? String(s.user) : null, cname: s.container_name || `${project}-${name}-1` };
  }
  return { project, svcs, vols: Object.keys(vols), dir: f.dir, file: f.p };
};
Dk.compose = (x, a) => {
  const d = Dk.need(x), w = x.w, h = x.h;
  let fileOpt = null, projOpt = null; while (a[0] === "-f" || a[0] === "-p" || a[0] === "--file" || a[0] === "--project-name") { if (a[0] === "-f" || a[0] === "--file") fileOpt = a[1]; else projOpt = a[1]; a = a.slice(2); }
  const [verb, ...r] = a;
  if (!verb || verb === "version") { x.print(verb ? "Docker Compose version v2.29.7" : "Usage:  docker compose [OPTIONS] COMMAND\n\nCommands:\n  up, down, ps, logs, exec, build, config, restart, stop, pull"); return 0; }
  const C0 = Dk.loadCompose(x, fileOpt, projOpt);
  if (C0.err) { x.error(C0.err); return 1; }
  const P = C0, net = `${P.project}_default`;
  const mine = () => Object.values(d.ctrs).filter(c => c.project === P.project);
  const svcCtr = n => mine().find(c => c.svc === n);
  const hashOf = (s, img) => Sim.hash(JSON.stringify([s, img && img.id]));
  const status = [];
  const line = (what, st) => status.push(` ${st === "Error" ? C.red("✘") : C.green("✔")} ${what.padEnd(30)} ${st}`);
  switch (verb) {
    case "config": x.print(Parse.toYaml({ name: P.project, services: Object.fromEntries(Object.values(P.svcs).map(s => [s.name, { ...(s.image ? { image: s.image } : { build: { context: s.build.context } }), ...(Object.keys(s.env).length ? { environment: s.env } : {}), ...(s.ports.length ? { ports: s.ports.map(p => ({ target: p.cp, published: String(p.hp) })) } : {}), networks: { default: null } }])), networks: { default: { name: net } }, ...(P.vols.length ? { volumes: Object.fromEntries(P.vols.map(v => [v, { name: `${P.project}_${v}` }])) } : {}) })); return 0;
    case "up": {
      const detach = r.includes("-d") || r.includes("--detach"), rebuild = r.includes("--build"), only = r.filter(s => !s.startsWith("-"));
      x.slow();
      if (!d.nets[net]) { d.nets[net] = { name: net, subnet: `172.${d.netSeq++}.0`, next: 2 }; line(`Network ${net}`, "Created"); }
      for (const v of P.vols) if (!d.vols[`${P.project}_${v}`]) { d.vols[`${P.project}_${v}`] = { name: `${P.project}_${v}`, created: w.tick, data: {} }; line(`Volume "${P.project}_${v}"`, "Created"); }
      // order by depends_on
      const order = []; const seen = new Set(); const visit = n => { if (seen.has(n)) return; if (!P.svcs[n]) Sim.die(1, `no such service: ${n}`); seen.add(n); P.svcs[n].deps.forEach(dd => visit(dd.name)); order.push(n); };
      (only.length ? only : Object.keys(P.svcs)).forEach(visit);
      const buildLogs = [];
      for (const n of order) {
        const s = P.svcs[n]; let img;
        if (s.build) {
          const tag = s.image || `${P.project}-${n}`; img = Dk.findImage(d, tag);
          if (!img || rebuild) { const sub = Sim.ctx(w, { ...x.f, cwd: P.dir }, { user: x.user }); const code = Dk.build(sub, s.build.context, { tags: [tag], file: s.build.dockerfile ? Sim.norm(Sim.resolvePath({ cwd: P.dir, env: {} }, s.build.context) + "/" + s.build.dockerfile) : null, args: s.build.args || {} }); buildLogs.push(...sub.outBuf); if (code) { x.print(buildLogs.join("\n")); x.error(sub.errBuf.join("\n") + `\nfailed to solve: service "${n}" failed to build`); return 1; } img = Dk.findImage(d, tag); }
        } else { img = Dk.findImage(d, s.image); if (!img) { const p = Dk.pull({ ...x, print: () => 0 }, s.image, true); if (p.err) { x.error(`Error response from daemon: ${p.err}`); return 1; } img = p.img; line(`${n} Pulled`, ""); } }
        for (const dd of s.deps) {
          const dc = svcCtr(dd.name);
          if (dd.cond === "service_healthy") { let k = 0; while (dc && dc.health && dc.health.status !== "healthy" && dc.state === "running" && k++ < 40) Sim.tick(w, 1); if (!dc || !dc.health || dc.health.status !== "healthy") { x.print(buildLogs.concat(status).join("\n")); x.error(`dependency failed to start: container ${dc ? dc.cname : dd.name} ${dc && !dc.health ? "has no healthcheck configured" : "is unhealthy"}`); return 1; } status.push(status.pop().replace(/Started|Running|Recreated|Created$/, "Healthy")); }
        }
        const hsh = hashOf(s, img); let c = svcCtr(n);
        if (c && c.cfgHash === hsh && c.state === "running") { line(`Container ${c.cname}`, "Running"); continue; }
        let verbWord = "Started";
        if (c) { Dk.stop(w, h, c); delete d.ctrs[c.id]; verbWord = "Recreated"; }
        const cr = Dk.create(w, h, img, { name: s.cname, env: s.env, ports: s.ports, mounts: s.mounts, nets: [net], restart: s.restart, cmd: s.cmd, user: s.user, svc: n, project: P.project, cfgHash: hsh, aliases: [n], ref: s.image || `${P.project}-${n}`, healthOverride: s.health || undefined });
        if (cr.err) { x.error(cr.err); return 1; }
        c = cr.ctr; c.imageRef = s.image || `${P.project}-${n}`; if (s.cmd) c.cmdOverride = true;
        const st = Dk.start(w, h, c);
        if (st.err) { line(`Container ${c.cname}`, "Error"); x.print(buildLogs.concat(status).join("\n")); x.error(`Error response from daemon: ${st.err.replace(/^docker: Error response from daemon: /, "")}`); return 1; }
        line(`Container ${c.cname}`, verbWord);
        Sim.fx(w, { type: "spawn", node: Sim.mapId(w, c) });
        Sim.tick(w, 1);
      }
      x.print(buildLogs.concat([`[+] Running ${status.length}/${status.length}`], status).join("\n"));
      if (!detach) { x.print(C.dim("[sim] without -d, compose would stream every container's logs here until Ctrl+C. Everything keeps running in the background; see logs with docker compose logs.")); mine().forEach(c => c.logs.slice(-3).forEach(l => x.print(`${C.cyan(c.svc.padEnd(6) + " |")} ${l.s}`))); }
      return 0;
    }
    case "down": {
      const vols = r.includes("-v") || r.includes("--volumes"); x.slow();
      for (const c of mine()) { Dk.stop(w, h, c); delete d.ctrs[c.id]; line(`Container ${c.cname}`, "Removed"); }
      if (vols) for (const v of P.vols) if (d.vols[`${P.project}_${v}`]) { delete d.vols[`${P.project}_${v}`]; line(`Volume ${P.project}_${v}`, "Removed"); }
      if (d.nets[net]) { delete d.nets[net]; line(`Network ${net}`, "Removed"); }
      x.print(`[+] Running ${status.length}/${status.length}\n` + status.join("\n")); return 0;
    }
    case "ps": { const list = mine(); x.print(Sim.table([["NAME", "IMAGE", "COMMAND", "SERVICE", "CREATED", "STATUS", "PORTS"], ...list.map(c => [c.cname, c.imageRef, `"${(c.cmd || []).join(" ").slice(0, 16)}"`, c.svc, Dk.age(w, c.created), Dk.status(w, c), c.ports.map(p => `0.0.0.0:${p.hp}->${p.cp}/tcp`).join(", ") || (d.images[c.image]?.expose || []).map(p => `${p}/tcp`).join(", ")])])); return 0; }
    case "logs": { const [f, ops] = flags(r, "n: tail:"); const list = ops.length ? mine().filter(c => ops.includes(c.svc)) : mine(); const tail = f.n || f.tail; list.forEach(c => (tail ? c.logs.slice(-Number(tail)) : c.logs).forEach(l => x.print(`${C.cyan((c.cname).padEnd(16) + " |")} ${l.s}`))); return 0; }
    case "exec": {
      let i = 0; const opts = []; while (r[i] && r[i].startsWith("-")) { opts.push(r[i]); if (r[i] === "-u" || r[i] === "-e" || r[i] === "-w") opts.push(r[++i]); i++; }
      const c = svcCtr(r[i]); if (!c) { x.error(`service "${r[i]}" is not running`); return 1; }
      return Sim.cmds.docker(x, ["exec", ...opts.filter(o => o !== "-T"), c.cname, ...r.slice(i + 1)]);
    }
    case "run": { const c = svcCtr(r.filter(s => !s.startsWith("-"))[0]); if (!c) { x.error("service not found"); return 1; } return Sim.cmds.docker(x, ["exec", c.cname, ...r.filter(s => !s.startsWith("-")).slice(1)]); }
    case "stop": case "restart": case "start": for (const c of mine().filter(c => !r.length || r.includes(c.svc))) { if (verb !== "start") Dk.stop(w, h, c); if (verb !== "stop") { c.stoppedByUser = false; Dk.start(w, h, c); } line(`Container ${c.cname}`, verb === "stop" ? "Stopped" : "Started"); } x.print(status.join("\n")); return 0;
    case "build": { for (const s of Object.values(P.svcs).filter(s => s.build)) { const code = Dk.build({ ...x, f: { ...x.f, cwd: P.dir } }, s.build.context, { tags: [s.image || `${P.project}-${s.name}`], args: {} }); if (code) return code; } return 0; }
    case "pull": for (const s of Object.values(P.svcs).filter(s => s.image)) Dk.pull(x, s.image, true); x.print(" ✔ Pulled"); return 0;
    default: x.error(`unknown docker command: "compose ${verb}"`); return 1;
  }
};
Sim.cmdAlias.compose = undefined; delete Sim.cmdAlias.compose;
Sim.cmds["docker-compose"] = (x, a) => { x.print(C.dim("(docker-compose v1 is retired; using the plugin: docker compose)")); return Dk.compose(x, a); };

/* ---------- registry ---------- */
Sim.registry = {
  push(w, repo, tag, img) { const r = w.registry.repos[repo] = w.registry.repos[repo] || { private: true, tags: {} }; r.tags[tag] = JSON.parse(JSON.stringify(img)); r.updated = w.tick; Sim.fx(w, { type: "packet", path: ["laptop", "registry"], ok: true, label: "push" }); },
  tokenOk(w, reg, user, tok) { return !!tok && (tok.startsWith("ghp_") || tok.startsWith("ghs_") || tok.startsWith("sim_") || tok === (w.flags.ghcrToken || "")); }
};

/* ---------- Trivy ---------- */
Dk.vulnList = img => {
  const cves = [["CVE-2024-45491", "libexpat1", "CRITICAL", "2.5.0-1", "2.5.0-1+deb12u1"], ["CVE-2024-45492", "libexpat1", "CRITICAL", "2.5.0-1", "2.5.0-1+deb12u1"], ["CVE-2024-37371", "libkrb5-3", "CRITICAL", "1.20.1-2+deb12u1", "1.20.1-2+deb12u2"], ["CVE-2024-6119", "libssl3", "HIGH", "3.0.13-1~deb12u1", "3.0.14-1~deb12u2"], ["CVE-2023-52425", "libexpat1", "HIGH", "2.5.0-1", ""], ["CVE-2024-2398", "curl", "HIGH", "7.88.1-10+deb12u5", "7.88.1-10+deb12u6"], ["CVE-2024-28182", "libnghttp2-14", "MEDIUM", "1.52.0-1+deb12u1", ""], ["CVE-2024-9143", "openssl", "LOW", "3.3.2-r0", "3.3.2-r1"]];
  const want = img.vulns; const out = [];
  ["CRITICAL", "HIGH", "MEDIUM", "LOW"].forEach((sev, i) => { const pool = cves.filter(c => c[2] === sev); for (let k = 0; k < Math.min(want[i], 3, Math.max(1, pool.length)); k++) out.push(pool[k] || [`CVE-2024-${1000 + k}`, "libc6", sev, "2.36-9", ""]); });
  return out;
};
Object.assign(Sim.cmds, {
  trivy(x, a) {
    const [f, ops] = flags(a, "severity: exit-code: format: output:"); const [mode, target] = ops;
    const sevs = (f.severity || "UNKNOWN,LOW,MEDIUM,HIGH,CRITICAL").split(",");
    const exitCode = Number(f["exit-code"] || 0);
    x.slow();
    if (mode === "image") {
      const d = x.h.docker; const img = d && Dk.findImage(d, target || "");
      if (!img) { x.error(`${Sim.iso(Sim.now(x.w))}\tFATAL\tFatal error\timage scan error: scan error: unable to initialize a scan service: unable to initialize an image scan service: unable to find the specified image "${target}" in ["docker" "containerd" "podman" "remote"]`); return 1; }
      const counts = { CRITICAL: img.vulns[0], HIGH: img.vulns[1], MEDIUM: img.vulns[2], LOW: img.vulns[3] };
      const shown = Object.fromEntries(Object.entries(counts).filter(([k]) => sevs.includes(k)));
      const tot = Object.values(shown).reduce((s, v) => s + v, 0);
      x.print(`${Sim.iso(Sim.now(x.w))}\tINFO\t[vuln] Vulnerability scanning is enabled\n${Sim.iso(Sim.now(x.w))}\tINFO\tDetected OS\tfamily="${img.distro === "alpine" ? "alpine" : "debian"}" version="${img.distro === "alpine" ? "3.20.3" : "12.7"}"\n\n${target} (${img.distro === "alpine" ? "alpine 3.20.3" : img.distro === "distroless" ? "debian 12.7 (distroless)" : "debian 12.7"})\n${"=".repeat(target.length + 18)}\nTotal: ${tot} (${Object.entries(shown).map(([k, v]) => `${k}: ${v}`).join(", ")})\n`);
      const rows = Dk.vulnList(img).filter(v => sevs.includes(v[2]));
      if (rows.length) x.print(Sim.table([["Library", "Vulnerability", "Severity", "Installed Version", "Fixed Version"], ...rows.map(v => [v[1], v[0], v[2] === "CRITICAL" ? C.red(v[2]) : v[2] === "HIGH" ? C.yellow(v[2]) : v[2], v[3], v[4]])]) + (tot > rows.length ? `\n${C.dim(`… and ${tot - rows.length} more`)}` : ""));
      if (img.leaked && img.leaked.length && sevs.includes("CRITICAL")) x.print(`\n${img.leaked[0]} (secrets)\n${"=".repeat(img.leaked[0].length + 10)}\nTotal: 1 (CRITICAL: 1)\n\n${C.red("CRITICAL")}: Generic (api-key)\n  A secret was baked into the image! Add it to .dockerignore and rotate the key.`);
      return tot > 0 && exitCode ? exitCode : 0;
    }
    if (mode === "config" || mode === "fs") {
      const dir = Sim.resolvePath(x.f, target || "."); const df = FS.read(x.h, dir + "/Dockerfile");
      if (!df) { x.print("No misconfigurations found (no Dockerfile here)"); return 0; }
      const P = Parse.dockerfile(df); const ins = P.ok ? P.value : [];
      const issues = [];
      if (!ins.some(i => i.ins === "USER") || ins.filter(i => i.ins === "USER").pop().args.trim() === "root") issues.push(["DS002", "HIGH", "Image user should not be 'root'", "Specify at least 1 USER command in Dockerfile with non-root user as argument"]);
      if (!ins.some(i => i.ins === "HEALTHCHECK")) issues.push(["DS026", "LOW", "No HEALTHCHECK defined", "Add HEALTHCHECK instruction in your Dockerfile"]);
      if (ins.some(i => i.ins === "FROM" && (/:latest\b/.test(i.args) || !/:/.test(i.args.split(/\s/)[0])))) issues.push(["DS001", "MEDIUM", "':latest' tag used", "Specify a tag in the 'FROM' statement"]);
      if (ins.some(i => i.ins === "ADD" && !/^https?:/.test(i.args))) issues.push(["DS005", "LOW", "ADD instead of COPY", "Use COPY instead of ADD"]);
      x.print(`\nDockerfile (dockerfile)\n======================\nTests: 27 (SUCCESSES: ${27 - issues.length}, FAILURES: ${issues.length})\nFailures: ${issues.length}\n`);
      issues.forEach(i => x.print(`${i[0]} (${i[1] === "HIGH" ? C.yellow(i[1]) : i[1]}): ${i[2]}\n${"═".repeat(50)}\n${i[3]}\n`));
      return issues.length && exitCode ? exitCode : 0;
    }
    x.print("Usage:\n  trivy image [flags] IMAGE_NAME\n  trivy config [flags] DIR\n\nFlags:\n  --severity CRITICAL,HIGH   only show these\n  --exit-code 1              fail (for CI gates) when something is found"); return mode ? 1 : 0;
  }
});
