/* ===================== Academy simulator: Kubernetes, Helm, Argo CD =====================
   A small but honest control loop: Deployments make ReplicaSets, ReplicaSets make Pods, the scheduler
   places them, the kubelet pulls images (ImagePullBackOff), starts containers (CrashLoopBackOff with
   backoff), and runs liveness/readiness probes against your app. Services route only to Ready pods. */
const K = Sim.k8s = {};
K.ensure = w => { const k = (w.k8s = w.k8s || {}); k.clusters = k.clusters || {}; k.contexts = k.contexts || {}; if (k.ctx === undefined) k.ctx = null; return k; };
K.cur = w => { const k = K.ensure(w); const c = k.contexts[k.ctx]; return c ? k.clusters[c] : null; };
K.key = (kind, ns, name) => `${kind}/${kind === "Namespace" || kind === "Node" ? "" : ns}/${name}`;
K.kinds = { po: "Pod", pod: "Pod", pods: "Pod", deploy: "Deployment", deployment: "Deployment", deployments: "Deployment", rs: "ReplicaSet", replicaset: "ReplicaSet", replicasets: "ReplicaSet", svc: "Service", service: "Service", services: "Service", ep: "Endpoints", endpoints: "Endpoints", ing: "Ingress", ingress: "Ingress", ingresses: "Ingress", cm: "ConfigMap", configmap: "ConfigMap", configmaps: "ConfigMap", secret: "Secret", secrets: "Secret", ns: "Namespace", namespace: "Namespace", namespaces: "Namespace", no: "Node", node: "Node", nodes: "Node", ev: "Event", events: "Event", app: "Application", apps: "Application", application: "Application", applications: "Application", sa: "ServiceAccount", serviceaccount: "ServiceAccount" };
K.api = { Pod: "v1", Service: "v1", ConfigMap: "v1", Secret: "v1", Namespace: "v1", Endpoints: "v1", ServiceAccount: "v1", Deployment: "apps/v1", ReplicaSet: "apps/v1", Ingress: "networking.k8s.io/v1", Application: "argoproj.io/v1alpha1" };
K.newCluster = (w, name, o = {}) => {
  const c = { name, type: o.type || "kind", nodes: (o.nodes || [{ role: "control-plane" }]).map((n, i) => ({ name: o.type === "eks" ? `ip-192-168-${10 + i}-${20 + i * 7}.${REGION}.compute.internal` : `${name}-${n.role === "control-plane" ? "control-plane" : "worker" + (i > 1 ? i : "")}`, role: n.role, ready: true })), objs: {}, images: {}, seq: 1, ports: o.ports || [], events: [], helm: {}, ipNext: 10, svcNext: 10, created: w.tick, pullSecretsSA: [] };
  ["default", "kube-system", "kube-public"].forEach(ns => (c.objs[K.key("Namespace", "", ns)] = { apiVersion: "v1", kind: "Namespace", metadata: { name: ns, creationTimestamp: w.tick }, status: { phase: "Active" } }));
  c.objs[K.key("Service", "default", "kubernetes")] = { apiVersion: "v1", kind: "Service", metadata: { name: "kubernetes", namespace: "default", creationTimestamp: w.tick }, spec: { type: "ClusterIP", clusterIP: "10.96.0.1", ports: [{ port: 443, targetPort: 6443 }] } };
  const k = K.ensure(w); k.clusters[name] = c;
  const ctx = o.type === "eks" ? `you@${name}.${REGION}.eksctl.io` : `kind-${name}`; k.contexts[ctx] = name; k.ctx = ctx;
  return c;
};
K.list = (c, kind, ns) => Object.values(c.objs).filter(o => o.kind === kind && (ns === "*" || !ns || o.metadata.namespace === ns || kind === "Namespace" || kind === "Node"));
K.get = (c, kind, ns, name) => c.objs[K.key(kind, ns, name)];
K.put = (c, o) => { c.objs[K.key(o.kind, o.metadata.namespace, o.metadata.name)] = o; return o; };
K.del = (c, o) => { delete c.objs[K.key(o.kind, o.metadata.namespace, o.metadata.name)]; };
K.event = (w, c, obj, type, reason, msg) => { c.events.push({ t: w.tick, type, reason, msg, obj: `${obj.kind.toLowerCase()}/${obj.metadata.name}`, ns: obj.metadata.namespace }); if (c.events.length > 200) c.events.shift(); };
K.match = (sel, labels) => !!sel && Object.entries(sel).every(([k, v]) => (labels || {})[k] === v);
K.rand = (w, n) => { const a = "bcdfghjklmnpqrstvwxz2456789"; let s = ""; for (let i = 0; i < n; i++) s += a[Math.floor(Sim.rand(w) * a.length)]; return s; };
K.age = (w, t) => { const s = (w.tick - t) * 2; return s < 120 ? s + "s" : s < 7200 ? Math.floor(s / 60) + "m" : Math.floor(s / 3600) + "h"; };

/* ---------- images: what does this ref run? ---------- */
K.image = (w, c, ref, pullSecrets) => {
  const full = Sim.docker.normRef(ref);
  if (c.images[full]) return { img: c.images[full] };
  const m = full.match(/^([\w.-]+\.[\w]+(?::\d+)?)\/(.+):([^:]+)$/);
  if (m) { const repo = w.registry.repos[m[1] + "/" + m[2]]; const img = repo && repo.tags[m[3]]; if (!img) return { err: `failed to pull and unpack image "${full}": failed to resolve reference "${full}": ${full}: not found` }; if (repo.private && !(pullSecrets || []).some(s => s)) return { err: `failed to pull and unpack image "${full}": failed to resolve reference "${full}": failed to authorize: failed to fetch anonymous token: unexpected status from GET request to https://${m[1]}/token?scope=repository%3A${m[2]}%3Apull: 401 Unauthorized` }; return { img }; }
  const b = Sim.docker.base(ref); if (b) return { img: { base: b.name, kind: b.kind || null, app: null, files: {}, env: {}, user: b.user || "root", tools: b.tools, cmd: b.cmd, expose: b.expose || [] } };
  return { err: `failed to pull and unpack image "docker.io/library/${full}": failed to resolve reference "docker.io/library/${full}": pull access denied, repository does not exist or may require authorization: server message: insufficient_scope: authorization failed` };
};

/* ---------- controllers (one pass per tick) ---------- */
K.hash = t => Sim.hash(JSON.stringify(t)).slice(0, 8).replace(/[aeiou]/g, "x");
K.reconcile = (w, c) => {
  // Deployments → ReplicaSets
  for (const d of K.list(c, "Deployment", "*")) {
    const ns = d.metadata.namespace, h = K.hash(d.spec.template); const replicas = d.spec.replicas ?? 1;
    const rss = K.list(c, "ReplicaSet", ns).filter(r => r.metadata.ownerReferences && r.metadata.ownerReferences[0].name === d.metadata.name);
    let cur = rss.find(r => r.metadata.labels["pod-template-hash"] === h);
    if (!cur) { const rev = Math.max(0, ...rss.map(r => Number(r.metadata.annotations["deployment.kubernetes.io/revision"]))) + 1; cur = K.put(c, { apiVersion: "apps/v1", kind: "ReplicaSet", metadata: { name: `${d.metadata.name}-${h}`, namespace: ns, labels: { ...d.spec.template.metadata.labels, "pod-template-hash": h }, annotations: { "deployment.kubernetes.io/revision": String(rev), "kubernetes.io/change-cause": d.metadata.annotations && d.metadata.annotations["kubernetes.io/change-cause"] || "" }, ownerReferences: [{ kind: "Deployment", name: d.metadata.name }], creationTimestamp: w.tick }, spec: { replicas: 0, selector: d.spec.selector, template: JSON.parse(JSON.stringify(d.spec.template)) }, status: {} }); K.event(w, c, d, "Normal", "ScalingReplicaSet", `Scaled up replica set ${cur.metadata.name} to ${rss.length ? 1 : replicas}`); }
    else if (Number(cur.metadata.annotations["deployment.kubernetes.io/revision"]) < Math.max(...rss.map(r => Number(r.metadata.annotations["deployment.kubernetes.io/revision"])))) cur.metadata.annotations["deployment.kubernetes.io/revision"] = String(Math.max(...rss.map(r => Number(r.metadata.annotations["deployment.kubernetes.io/revision"]))) + 1);
    const podsOf = rs => K.list(c, "Pod", ns).filter(p => p.metadata.ownerReferences && p.metadata.ownerReferences[0].name === rs.metadata.name);
    const readyNew = podsOf(cur).filter(K.ready).length;
    const surge = Math.max(1, Math.ceil(replicas * 0.25)); const old = rss.filter(r => r !== cur);
    const oldPods = old.reduce((n, r) => n + podsOf(r).length, 0);
    cur.spec.replicas = old.length && oldPods ? Math.min(replicas, readyNew + surge) : replicas;
    let allowedOld = Math.max(0, replicas - readyNew);
    for (const r of old.sort((a, b) => b.metadata.creationTimestamp - a.metadata.creationTimestamp)) { const keep = Math.min(r.spec.replicas, allowedOld); if (keep !== r.spec.replicas && r.spec.replicas > 0) K.event(w, c, d, "Normal", "ScalingReplicaSet", `Scaled down replica set ${r.metadata.name} to ${keep}`); r.spec.replicas = keep; allowedOld -= keep; }
    // keep history to 10 revisions
    const allPods = K.list(c, "Pod", ns).filter(p => K.match(d.spec.selector.matchLabels, p.metadata.labels));
    d.status = { replicas: allPods.length, readyReplicas: allPods.filter(K.ready).length, updatedReplicas: podsOf(cur).length, availableReplicas: allPods.filter(K.ready).length, observedGeneration: d.metadata.generation };
  }
  // ReplicaSets → Pods
  for (const rs of K.list(c, "ReplicaSet", "*")) {
    const ns = rs.metadata.namespace; const pods = K.list(c, "Pod", ns).filter(p => p.metadata.ownerReferences && p.metadata.ownerReferences[0].name === rs.metadata.name && !p.deleting);
    for (let i = pods.length; i < rs.spec.replicas; i++) { const p = K.newPod(w, c, rs.spec.template, ns, `${rs.metadata.name}-${K.rand(w, 5)}`, { kind: "ReplicaSet", name: rs.metadata.name }); K.event(w, c, rs, "Normal", "SuccessfulCreate", `Created pod: ${p.metadata.name}`); }
    if (pods.length > rs.spec.replicas) pods.sort((a, b) => (K.ready(a) - K.ready(b)) || b.metadata.creationTimestamp - a.metadata.creationTimestamp).slice(0, pods.length - rs.spec.replicas).forEach(p => { K.del(c, p); K.event(w, c, rs, "Normal", "SuccessfulDelete", `Deleted pod: ${p.metadata.name}`); });
    rs.status = { replicas: pods.length, readyReplicas: pods.filter(K.ready).length };
  }
  for (const p of K.list(c, "Pod", "*")) K.kubelet(w, c, p);
  // Endpoints follow Ready pods
  for (const s of K.list(c, "Service", "*")) { if (!s.spec.selector) continue; const ips = K.list(c, "Pod", s.metadata.namespace).filter(p => K.match(s.spec.selector, p.metadata.labels) && K.ready(p)).map(p => p.status.podIP); K.put(c, { apiVersion: "v1", kind: "Endpoints", metadata: { name: s.metadata.name, namespace: s.metadata.namespace, creationTimestamp: s.metadata.creationTimestamp }, subsets: ips.length ? [{ addresses: ips.map(ip => ({ ip })), ports: (s.spec.ports || []).map(p => ({ port: Number(p.targetPort || p.port) })) }] : [] });
    if (s.spec.type === "LoadBalancer" && c.type === "eks" && !s.status.loadBalancer.ingress && w.tick - s.metadata.creationTimestamp > 3) { const host = `a${Sim.hex(w, 24)}-${Sim.int(w, 100000000, 999999999)}.${REGION}.elb.sim-aws.example`; const ip = `198.51.100.${AWS.ensure(w).lbNext++}`; s.status.loadBalancer.ingress = [{ hostname: host, ip }]; w.dns.zones["sim-aws.example"].records.push({ name: host.replace(/\.sim-aws\.example$/, ""), type: "A", ttl: 60, value: ip }); } }
};
K.ready = p => !!(p.status && p.status.phase === "Running" && p.status.ready);
K.newPod = (w, c, tpl, ns, name, owner) => {
  const p = { apiVersion: "v1", kind: "Pod", metadata: { name, namespace: ns, labels: { ...(tpl.metadata.labels || {}) }, ownerReferences: owner ? [owner] : undefined, creationTimestamp: w.tick, uid: Sim.hex(w, 8) }, spec: JSON.parse(JSON.stringify(tpl.spec)), status: { phase: "Pending", reason: "Pending", ready: false, restarts: 0, logs: [], prevLogs: [], since: w.tick } };
  return K.put(c, p);
};
K.env = (c, p, ctr) => {
  const env = {}, ns = p.metadata.namespace;
  for (const ef of ctr.envFrom || []) { const ref = ef.configMapRef || ef.secretRef; const kind = ef.configMapRef ? "ConfigMap" : "Secret"; const o = K.get(c, kind, ns, ref.name); if (!o) return { err: `${kind.toLowerCase()} "${ref.name}" not found` }; Object.entries(o.data || {}).forEach(([k, v]) => (env[k] = kind === "Secret" ? K.b64d(v) : String(v))); }
  for (const e of ctr.env || []) {
    if (e.value !== undefined) { env[e.name] = String(e.value); continue; }
    const vf = e.valueFrom || {}; const ref = vf.configMapKeyRef || vf.secretKeyRef; if (!ref) continue;
    const kind = vf.configMapKeyRef ? "ConfigMap" : "Secret"; const o = K.get(c, kind, ns, ref.name);
    if (!o) return { err: `${kind.toLowerCase()} "${ref.name}" not found` };
    if (!(ref.key in (o.data || {}))) return { err: `couldn't find key ${ref.key} in ${kind} ${ns}/${ref.name}` };
    env[e.name] = kind === "Secret" ? K.b64d(o.data[ref.key]) : String(o.data[ref.key]);
  }
  return { env };
};
K.b64d = v => { try { return atob(String(v)); } catch (e) { return String(v); } };
K.b64e = v => btoa(String(v));
K.probe = (w, p, probe) => {
  if (!probe) return true; const hg = probe.httpGet; if (!hg) return true;
  const proc = p.status.proc; if (!proc) return false;
  const port = Number(hg.port); if (port !== proc.listen[0].port) return false;
  const r = Net.handlers.app(w, null, proc, { method: "GET", path: hg.path || "/", host: "pod", port, hops: [], V: [] });
  return r.status >= 200 && r.status < 400;
};
K.kubelet = (w, c, p) => {
  const st = p.status, ctr = (p.spec.containers || [])[0]; if (!ctr || p.deleting) return;
  if (!p.spec.nodeName) { const nodes = c.nodes.filter(n => n.ready && (n.role !== "control-plane" || c.nodes.length === 1)); if (!nodes.length) { st.reason = "Pending"; return; } const load = n => K.list(c, "Pod", "*").filter(q => q.spec.nodeName === n.name).length; const n = nodes.sort((a, b) => load(a) - load(b))[0]; p.spec.nodeName = n.name; st.podIP = `10.244.${c.nodes.indexOf(n)}.${c.ipNext++ % 250 + 2}`; st.reason = "ContainerCreating"; K.event(w, c, p, "Normal", "Scheduled", `Successfully assigned ${p.metadata.namespace}/${p.metadata.name} to ${n.name}`); st.since = w.tick; return; }
  if (st.wait && w.tick < st.wait) return;
  if (st.phase === "Running") {
    const liveOk = K.probe(w, p, ctr.livenessProbe), delay = Math.round(((ctr.readinessProbe || {}).initialDelaySeconds || 0) / 2);
    if (ctr.livenessProbe && w.tick - st.started > Math.round((ctr.livenessProbe.initialDelaySeconds || 0) / 2) && !liveOk) { st.liveFails = (st.liveFails || 0) + 1; if (st.liveFails >= (ctr.livenessProbe.failureThreshold || 3)) { K.event(w, c, p, "Warning", "Unhealthy", `Liveness probe failed: HTTP probe failed with statuscode: 404`); K.event(w, c, p, "Normal", "Killing", `Container ${ctr.name} failed liveness probe, will be restarted`); st.restarts++; st.prevLogs = st.logs; st.logs = []; st.phase = "Pending"; st.reason = "ContainerCreating"; st.ready = false; st.liveFails = 0; st.wait = w.tick + 1; return; } } else st.liveFails = 0;
    const rd = w.tick - st.started >= delay && K.probe(w, p, ctr.readinessProbe);
    if (!rd && ctr.readinessProbe && w.tick - st.started >= delay && st.ready !== false) K.event(w, c, p, "Warning", "Unhealthy", `Readiness probe failed: HTTP probe failed with statuscode: ${st.proc ? 404 : 0}`);
    if (!rd && ctr.readinessProbe && w.tick - st.started >= delay && !(st.lastUnhealthy > w.tick - 10)) { st.lastUnhealthy = w.tick; K.event(w, c, p, "Warning", "Unhealthy", `Readiness probe failed: HTTP probe failed with statuscode: 404`); }
    st.ready = rd; return;
  }
  // pull the image
  const pullSecrets = (p.spec.imagePullSecrets || []).map(s => K.get(c, "Secret", p.metadata.namespace, s.name)).concat(c.pullSecretsSA.map(n => K.get(c, "Secret", p.metadata.namespace, n)));
  const im = K.image(w, c, ctr.image, pullSecrets.filter(Boolean));
  if (im.err) { const first = st.reason !== "ErrImagePull" && st.reason !== "ImagePullBackOff"; st.reason = first || st.reason === "ImagePullBackOff" ? "ErrImagePull" : "ImagePullBackOff"; st.message = im.err; if (st.reason === "ErrImagePull") { K.event(w, c, p, "Normal", "Pulling", `Pulling image "${ctr.image}"`); K.event(w, c, p, "Warning", "Failed", `Failed to pull image "${ctr.image}": ${im.err}`); K.event(w, c, p, "Warning", "Failed", "Error: ErrImagePull"); } else K.event(w, c, p, "Normal", "BackOff", `Back-off pulling image "${ctr.image}"`); st.wait = w.tick + 2; return; }
  const ev = K.env(c, p, ctr); if (ev.err) { st.reason = "CreateContainerConfigError"; st.message = ev.err; if (!(st.lastCfgErr > w.tick - 10)) { st.lastCfgErr = w.tick; K.event(w, c, p, "Warning", "Failed", `Error: ${ev.err}`); } st.wait = w.tick + 2; return; }
  const img = im.img; const env = { ...(img.env || {}), ...ev.env };
  if (!img.app) { if (img.kind === "static" || img.kind === "postgres") { st.proc = { kind: img.kind === "postgres" ? "pg" : "static", listen: (img.expose || [80]).map(port => ({ port, addr: "0.0.0.0" })) }; st.phase = "Running"; st.reason = "Running"; st.started = w.tick; st.ready = !ctr.readinessProbe; K.event(w, c, p, "Normal", "Started", `Started container ${ctr.name}`); return; } return K.crash(w, c, p, ["exec /usr/local/bin/docker-entrypoint.sh: no such file or directory"]); }
  const chk = Sim.apps.check(img.app, env); if (chk.crash) return K.crash(w, c, p, chk.crash);
  if (env.REQUIRE_DB === "true" && !env.DATABASE_URL) return K.crash(w, c, p, [Sim.apps.logLine("fatal", "DATABASE_URL is required")]);
  st.proc = Sim.apps.proc(w, img.app, env, p.metadata.name); st.proc.app.instance = p.metadata.name;
  st.phase = "Running"; st.reason = "Running"; st.started = w.tick; st.ready = !ctr.readinessProbe; st.image = ctr.image;
  st.logs.push(Sim.apps.logLine("info", "listening", { port: st.proc.listen[0].port, version: st.proc.app.version }));
  K.event(w, c, p, "Normal", "Pulled", `Container image "${ctr.image}" already present on machine`); K.event(w, c, p, "Normal", "Created", `Created container ${ctr.name}`); K.event(w, c, p, "Normal", "Started", `Started container ${ctr.name}`);
};
K.crash = (w, c, p, lines) => { const st = p.status; st.prevLogs = lines.slice(); st.logs = []; st.restarts++; st.phase = "Pending"; st.reason = st.restarts > 1 ? "CrashLoopBackOff" : "Error"; st.ready = false; st.wait = w.tick + Math.min(20, 2 ** Math.min(st.restarts, 4)); K.event(w, c, p, "Warning", "BackOff", `Back-off restarting failed container ${p.spec.containers[0].name} in pod ${p.metadata.name}`); };
Sim.tickers.push({ name: "k8s", run(w) { if (!w.k8s) return; for (const c of Object.values(w.k8s.clusters)) { K.reconcile(w, c); K.argo(w, c); } } });
// a pod as a host-like object, for kubectl exec
Sim.podHost = (w, ref) => {
  const c = w.k8s && w.k8s.clusters[ref.cluster]; const p = c && K.get(c, "Pod", ref.ns, ref.pod); if (!p) return null;
  const im = K.image(w, c, p.spec.containers[0].image, [true]).img || {}; const fs = {}; for (const d of ["/", "/app", "/tmp", "/etc", "/bin"]) fs[d] = { t: "d", m: 0o755, o: "root", g: "root" };
  for (const [k, v] of Object.entries(im.files || {})) fs[k] = { t: "f", c: v, m: 0o644, o: "root", g: "root" };
  const env = { ...(im.env || {}), ...(K.env(c, p, p.spec.containers[0]).env || {}), HOSTNAME: p.metadata.name, KUBERNETES_SERVICE_HOST: "10.96.0.1" };
  return { name: p.metadata.name, kind: "pod", cluster: c.name, pod: p.metadata.name, ns: p.metadata.namespace, ip: null, priv: p.status.podIP, fs, users: { root: { uid: 0, home: "/root", groups: [] }, node: { uid: 1000, home: "/home/node", groups: [] } }, procs: p.status.proc ? [{ pid: 1, user: im.user || "root", cmd: (p.spec.containers[0].command || im.cmd || ["node", "server.js"]).join(" "), cpu: 0.4, mem: 2, start: p.status.started, ...p.status.proc }] : [], pkgs: {}, units: {}, journal: [], env, disk: { total: 60 * GB, base: 200 * MB }, mem: { total: 2 * GB, base: 4 * MB }, tools: im.tools || ["sh", "wget"], cpus: 2 };
};
// cluster DNS: service names resolve inside pods
Net.resolvers.push((w, h, name) => { if (h.kind !== "pod") return null; const c = w.k8s.clusters[h.cluster]; const m = name.match(/^([\w-]+)(?:\.([\w-]+))?(?:\.svc(?:\.cluster\.local)?)?$/); if (!m) return null; const s = K.get(c, "Service", m[2] || h.ns, m[1]); return s ? s.spec.clusterIP : null; });
Net.finders.push((w, ip) => { if (!w.k8s) return null; for (const c of Object.values(w.k8s.clusters)) for (const s of K.list(c, "Service", "*")) { if (s.spec.clusterIP === ip) return { kind: "svc", id: "k8s:" + c.name, svc: s, cluster: c }; if (s.status && s.status.loadBalancer && (s.status.loadBalancer.ingress || []).some(i => i.ip === ip)) return { kind: "svc", id: "k8s:" + c.name, svc: s, cluster: c, external: true }; } return null; });
const prevConnect = Net.connect;
Net.connect = (w, from, ip, port) => { const n = Net.find(w, ip); if (n && n.kind === "svc") { const sp = (n.svc.spec.ports || []).find(p => Number(p.port) === port); if (!sp) return { err: n.external ? "timeout" : "refused" }; return { node: n, lb: { ...n, kind: "svc", port: sp } }; } return prevConnect(w, from, ip, port); };
Net.handlers.svc = (w, node, req) => K.toService(w, node.cluster, node.svc, req, node.port || null);
K.toService = (w, c, s, req, sp) => {
  sp = sp || (s.spec.ports || [])[0]; const ep = K.get(c, "Endpoints", s.metadata.namespace, s.metadata.name);
  const ips = ep && ep.subsets[0] ? ep.subsets[0].addresses.map(a => a.ip) : [];
  if (!ips.length) return { err: "curl: (7) Failed to connect: no endpoints available (no Ready pods behind the service)", code: 7 };
  s.rr = ((s.rr ?? -1) + 1) % ips.length;
  const pod = K.list(c, "Pod", s.metadata.namespace).find(p => p.status.podIP === ips[s.rr]);
  const tp = Number(sp.targetPort || sp.port); if (!pod.status.proc || pod.status.proc.listen[0].port !== tp) return { err: "curl: (56) Recv failure: Connection reset by peer", code: 56 };
  req.hops && req.hops.push(`pod:${c.name}/${pod.metadata.name}`);
  pod.status.logs.push(Sim.apps.logLine("info", "request", { method: req.method, path: req.path }));
  if (pod.status.logs.length > 200) pod.status.logs.splice(0, 100);
  return pod.status.proc.kind === "app" ? Net.handlers.app(w, null, pod.status.proc, req) : resp(200, "<h1>Welcome to nginx!</h1>", "text/html");
};
// kubectl port-forward and the kind ingress port open listeners on the laptop
Net.handlers["k8s-pf"] = (w, h, p, req) => { const c = w.k8s.clusters[p.cluster]; if (!c) return { err: "curl: (52) Empty reply from server", code: 52 }; const s = K.get(c, "Service", p.ns, p.svc); if (!s) return { err: "curl: (52) Empty reply from server", code: 52 }; return K.toService(w, c, s, req, (s.spec.ports || []).find(z => Number(z.port) === p.port)); };
Net.handlers["k8s-ingress"] = (w, h, p, req) => {
  const c = w.k8s.clusters[p.cluster]; if (!c || !K.ingressReady(c)) return { err: "curl: (52) Empty reply from server", code: 52 };
  for (const ing of K.list(c, "Ingress", "*")) for (const r of ing.spec.rules || []) { if (r.host && r.host !== req.host) continue; for (const pth of (r.http || {}).paths || []) if (req.path.startsWith(pth.path || "/")) { const be = pth.backend.service; const s = K.get(c, "Service", ing.metadata.namespace, be.name); if (!s) return resp(503, "<html><center><h1>503 Service Temporarily Unavailable</h1></center><hr><center>nginx</center></html>", "text/html"); return K.toService(w, c, s, req, (s.spec.ports || []).find(z => Number(z.port) === Number(be.port.number)) || null); } }
  return resp(404, "<html><head><title>404 Not Found</title></head><body><center><h1>404 Not Found</h1></center><hr><center>nginx</center></body></html>", "text/html");
};
K.ingressReady = c => K.list(c, "Deployment", "ingress-nginx").some(d => d.status && d.status.readyReplicas > 0);

/* ---------- apply / validation ---------- */
K.validate = (o, file) => {
  const kind = o.kind;
  if (!kind || !o.apiVersion) return `error: error validating "${file}": error validating data: [apiVersion not set, kind not set]; if you choose to ignore these errors, turn validation off with --validate=false`;
  if (!K.api[kind]) return `error: resource mapping not found for name: "${(o.metadata || {}).name}" namespace: "" from "${file}": no matches for kind "${kind}" in version "${o.apiVersion}"\nensure CRDs are installed first`;
  if (K.api[kind] !== o.apiVersion && !(kind === "Ingress" && /networking/.test(o.apiVersion))) return `error: resource mapping not found for name: "${(o.metadata || {}).name}" namespace: "" from "${file}": no matches for kind "${kind}" in version "${o.apiVersion}"`;
  if (!o.metadata || !o.metadata.name) return `error: error validating "${file}": error validating data: ValidationError(${kind}.metadata): missing required field "name"`;
  if (kind === "Deployment") {
    const s = o.spec || {}; const ml = s.selector && s.selector.matchLabels, tl = s.template && s.template.metadata && s.template.metadata.labels;
    if (!s.template || !(s.template.spec || {}).containers) return `error: error validating "${file}": error validating data: ValidationError(Deployment.spec.template.spec): missing required field "containers" in io.k8s.api.core.v1.PodSpec`;
    if (!ml) return `The Deployment "${o.metadata.name}" is invalid: spec.selector: Required value`;
    if (!K.match(ml, tl)) return `The Deployment "${o.metadata.name}" is invalid: spec.template.metadata.labels: Invalid value: ${JSON.stringify(tl || {})}: \`selector\` does not match template \`labels\``;
    for (const ct of s.template.spec.containers) { if (!ct.name) return `The Deployment "${o.metadata.name}" is invalid: spec.template.spec.containers[0].name: Required value`; if (!ct.image) return `The Deployment "${o.metadata.name}" is invalid: spec.template.spec.containers[0].image: Required value`; for (const pr of [ct.readinessProbe, ct.livenessProbe]) if (pr && pr.httpGet && !pr.httpGet.port) return `The Deployment "${o.metadata.name}" is invalid: spec.template.spec.containers[0].readinessProbe.httpGet.port: Invalid value: 0: must be between 1 and 65535, inclusive`; }
  }
  if (kind === "Service" && !(o.spec && o.spec.ports && o.spec.ports.length)) return `The Service "${o.metadata.name}" is invalid: spec.ports: Required value`;
  return null;
};
K.applyObj = (w, c, o, nsDefault, opts = {}) => {
  const kind = o.kind; o = JSON.parse(JSON.stringify(o)); o.metadata.namespace = kind === "Namespace" ? undefined : o.metadata.namespace || nsDefault || "default";
  if (kind !== "Namespace" && !K.get(c, "Namespace", "", o.metadata.namespace)) return { err: `Error from server (NotFound): error when creating "${opts.file || "STDIN"}": namespaces "${o.metadata.namespace}" not found` };
  const res = kind === "Deployment" ? "deployment.apps" : kind === "Ingress" ? "ingress.networking.k8s.io" : kind === "Application" ? "application.argoproj.io" : kind.toLowerCase();
  const cur = K.get(c, kind, o.metadata.namespace, o.metadata.name);
  if (opts.owner && cur && !(cur.metadata.labels || {})["app.kubernetes.io/managed-by"] && !(cur.metadata.annotations || {})["argocd.argoproj.io/tracking-id"] && opts.owner.helm) return { err: `Error: INSTALLATION FAILED: rendered manifests contain a resource that already exists. Unable to continue with install: ${kind} "${o.metadata.name}" in namespace "${o.metadata.namespace}" exists and cannot be imported into the current release: invalid ownership metadata; label validation error: missing key "app.kubernetes.io/managed-by": must be set to "Helm"` };
  if (kind === "Secret" && o.stringData) { o.data = { ...(o.data || {}) }; Object.entries(o.stringData).forEach(([k, v]) => (o.data[k] = K.b64e(v))); delete o.stringData; }
  if (kind === "Service") { o.spec.type = o.spec.type || "ClusterIP"; o.spec.clusterIP = cur ? cur.spec.clusterIP : `10.96.${c.svcNext++ % 250}.${Sim.int(w, 2, 250)}`; o.spec.ports = o.spec.ports.map(p => ({ protocol: "TCP", ...p, targetPort: p.targetPort ?? p.port, ...(o.spec.type === "NodePort" || o.spec.type === "LoadBalancer" ? { nodePort: (cur && cur.spec.ports[0] && cur.spec.ports[0].nodePort) || Sim.int(w, 30000, 32767) } : {}) })); o.status = cur ? cur.status : { loadBalancer: {} }; }
  if (kind === "Deployment") { o.spec.replicas = o.spec.replicas ?? 1; o.metadata.generation = cur ? cur.metadata.generation + (JSON.stringify(cur.spec) !== JSON.stringify(o.spec) ? 1 : 0) : 1; o.spec.template.spec.containers.forEach(ct => { if (ct.imagePullPolicy === undefined) ct.imagePullPolicy = /:latest$|^[^:]+$/.test(ct.image) ? "Always" : "IfNotPresent"; }); o.status = cur ? cur.status : {}; if (cur && opts.keepReplicas) o.spec.replicas = cur.spec.replicas; }
  if (kind === "Pod") { if (cur) return { out: `pod/${o.metadata.name} unchanged` }; K.newPod(w, c, { metadata: o.metadata, spec: o.spec }, o.metadata.namespace, o.metadata.name, null); return { out: `pod/${o.metadata.name} created` }; }
  o.metadata.creationTimestamp = cur ? cur.metadata.creationTimestamp : w.tick;
  if (opts.owner && opts.owner.helm) { o.metadata.labels = { ...(o.metadata.labels || {}), "app.kubernetes.io/managed-by": "Helm" }; o.metadata.annotations = { ...(o.metadata.annotations || {}), "meta.helm.sh/release-name": opts.owner.helm }; }
  if (opts.owner && opts.owner.argo) o.metadata.annotations = { ...(o.metadata.annotations || {}), "argocd.argoproj.io/tracking-id": opts.owner.argo };
  const same = cur && JSON.stringify({ s: cur.spec, d: cur.data, l: cur.metadata.labels }) === JSON.stringify({ s: o.spec, d: o.data, l: o.metadata.labels });
  if (cur && cur.metadata.uid) o.metadata.uid = cur.metadata.uid; else o.metadata.uid = Sim.hex(w, 8);
  K.put(c, o);
  return { out: `${res}/${o.metadata.name} ${cur ? (same ? "unchanged" : "configured") : "created"}`, changed: !same };
};
// well-known install manifests (kubectl apply -f <url>)
K.addons = {
  argocd: (w, c) => { const mk = n => K.applyObj(w, c, { apiVersion: "apps/v1", kind: "Deployment", metadata: { name: n, namespace: "argocd", labels: { app: n } }, spec: { replicas: 1, selector: { matchLabels: { app: n } }, template: { metadata: { labels: { app: n } }, spec: { containers: [{ name: n, image: "nginx:1.27-alpine" }] } } } }, "argocd"); ["argocd-server", "argocd-repo-server", "argocd-application-controller", "argocd-redis"].forEach(mk); K.applyObj(w, c, { apiVersion: "v1", kind: "Service", metadata: { name: "argocd-server", namespace: "argocd" }, spec: { selector: { app: "argocd-server" }, ports: [{ port: 443, targetPort: 80 }] } }, "argocd"); const pw = Sim.b64(w, 16).replace(/[+/=]/g, "x"); K.applyObj(w, c, { apiVersion: "v1", kind: "Secret", metadata: { name: "argocd-initial-admin-secret", namespace: "argocd" }, data: { password: K.b64e(pw) } }, "argocd"); c.argoPw = pw; return ["customresourcedefinition.apiextensions.k8s.io/applications.argoproj.io created", "serviceaccount/argocd-application-controller created", "deployment.apps/argocd-server created", "deployment.apps/argocd-repo-server created", "statefulset.apps/argocd-application-controller created", "service/argocd-server created"]; },
  "ingress-nginx": (w, c) => { if (!K.get(c, "Namespace", "", "ingress-nginx")) K.applyObj(w, c, { apiVersion: "v1", kind: "Namespace", metadata: { name: "ingress-nginx" } }); K.applyObj(w, c, { apiVersion: "apps/v1", kind: "Deployment", metadata: { name: "ingress-nginx-controller", namespace: "ingress-nginx", labels: { app: "ingress-nginx" } }, spec: { replicas: 1, selector: { matchLabels: { app: "ingress-nginx" } }, template: { metadata: { labels: { app: "ingress-nginx" } }, spec: { containers: [{ name: "controller", image: "nginx:1.27-alpine" }] } } } }, "ingress-nginx"); return ["namespace/ingress-nginx created", "deployment.apps/ingress-nginx-controller created", "service/ingress-nginx-controller created"]; },
  "metrics-server": (w, c) => { c.metrics = true; return ["deployment.apps/metrics-server created"]; }
};
K.addonFor = url => /argo-cd|argocd/.test(url) ? "argocd" : /ingress-nginx/.test(url) ? "ingress-nginx" : /metrics-server/.test(url) ? "metrics-server" : null;
K.docs = (x, src) => {
  const files = [];
  if (/^https?:\/\//.test(src)) return { addon: K.addonFor(src), err: K.addonFor(src) ? null : `error: unable to read URL "${src}", server reported 404 Not Found` };
  const p = Sim.resolvePath(x.f, src);
  if (src === "-") files.push(["STDIN", x.stdin]); else if (FS.isDir(x.h, p)) FS.ls(x.h, p).filter(n => /\.ya?ml$/.test(n)).forEach(n => files.push([src.replace(/\/$/, "") + "/" + n, FS.read(x.h, p + "/" + n)])); else { const t = FS.read(x.h, p); if (t == null) return { err: `error: the path "${src}" does not exist` }; files.push([src, t]); }
  const out = [];
  for (const [f, t] of files) { const y = Parse.yaml(t); if (!y.ok) return { err: `error: error parsing ${f}: error converting YAML to JSON: yaml: line ${y.line}: ${y.error}` }; y.docs.forEach(d => { if (d && d.kind === "List") (d.items || []).forEach(i => out.push([f, i])); else if (d) out.push([f, d]); }); }
  return { docs: out };
};

/* ---------- printing ---------- */
K.podStatus = p => p.deleting ? "Terminating" : p.status.phase === "Running" ? "Running" : p.status.reason || "Pending";
K.toYaml = o => { const c = JSON.parse(JSON.stringify(o)); if (c.status) { delete c.status.proc; delete c.status.logs; delete c.status.prevLogs; delete c.status.wait; } return Parse.toYaml(c); };
K.printGet = (x, c, kind, list, f) => {
  const w = x.w, wide = f.o === "wide";
  if (f.o === "yaml") { x.print(list.length === 1 && !f.listForce ? K.toYaml(list[0]) : K.toYaml({ apiVersion: "v1", kind: "List", items: list })); return; }
  if (f.o === "json") { x.print(JSON.stringify(list.length === 1 ? list[0] : { apiVersion: "v1", kind: "List", items: list }, (k, v) => (["proc", "logs", "prevLogs", "wait"].includes(k) ? undefined : v), 2)); return; }
  if (f.o && f.o.startsWith("jsonpath")) { const path = f.o.replace(/^jsonpath=/, "").replace(/^'|'$/g, "").replace(/^\{|\}$/g, ""); const target = list.length === 1 && !/items/.test(path) ? list[0] : { items: list }; const get = (o, p) => p.split(".").filter(Boolean).reduce((acc, k) => { if (acc == null) return null; if (k.endsWith("[*]")) return [].concat(...[].concat(acc).map(a => a[k.slice(0, -3)] || [])); const mm = k.match(/^(\w+)\[(\d+)\]$/); if (mm) return [].concat(acc).map(a => (a[mm[1]] || [])[Number(mm[2])]); return Array.isArray(acc) ? acc.map(a => a && a[k]) : acc[k]; }, o); const v = get(target, path); x.print(Array.isArray(v) ? v.join(" ") : v == null ? "" : String(v)); return; }
  if (f.o === "name") { list.forEach(o => x.print(`${kind.toLowerCase()}${kind === "Deployment" ? ".apps" : ""}/${o.metadata.name}`)); return; }
  const nsCol = f.A; const pre = o => (nsCol ? [o.metadata.namespace || ""] : []);
  const hdr = n => (nsCol ? ["NAMESPACE"] : []).concat(n);
  if (!list.length) { x.print(`No resources found${f.A ? "" : ` in ${f.n || "default"} namespace`}.`); return; }
  const rows = {
    Pod: () => [hdr(["NAME", "READY", "STATUS", "RESTARTS", "AGE", ...(wide ? ["IP", "NODE"] : [])]), ...list.map(p => [...pre(p), p.metadata.name, `${K.ready(p) ? 1 : 0}/1`, (s => s === "Running" ? C.green(s) : /BackOff|Err|Error/.test(s) ? C.red(s) : C.yellow(s))(K.podStatus(p)), p.status.restarts ? `${p.status.restarts} (${K.age(w, p.status.wait ? p.status.wait - 2 : p.status.started || 0)} ago)` : "0", K.age(w, p.metadata.creationTimestamp), ...(wide ? [p.status.podIP || "<none>", p.spec.nodeName || "<none>"] : [])])],
    Deployment: () => [hdr(["NAME", "READY", "UP-TO-DATE", "AVAILABLE", "AGE", ...(wide ? ["CONTAINERS", "IMAGES"] : [])]), ...list.map(d => [...pre(d), d.metadata.name, `${(d.status || {}).readyReplicas || 0}/${d.spec.replicas}`, (d.status || {}).updatedReplicas || 0, (d.status || {}).availableReplicas || 0, K.age(w, d.metadata.creationTimestamp), ...(wide ? [d.spec.template.spec.containers.map(c2 => c2.name).join(","), d.spec.template.spec.containers.map(c2 => c2.image).join(",")] : [])])],
    ReplicaSet: () => [hdr(["NAME", "DESIRED", "CURRENT", "READY", "AGE"]), ...list.map(r => [...pre(r), r.metadata.name, r.spec.replicas, (r.status || {}).replicas || 0, (r.status || {}).readyReplicas || 0, K.age(w, r.metadata.creationTimestamp)])],
    Service: () => [hdr(["NAME", "TYPE", "CLUSTER-IP", "EXTERNAL-IP", "PORT(S)", "AGE"]), ...list.map(s => [...pre(s), s.metadata.name, s.spec.type, s.spec.clusterIP, s.spec.type === "LoadBalancer" ? ((s.status.loadBalancer.ingress || [])[0] || {}).hostname || "<pending>" : "<none>", s.spec.ports.map(p => `${p.port}${p.nodePort ? ":" + p.nodePort : ""}/TCP`).join(","), K.age(w, s.metadata.creationTimestamp)])],
    Endpoints: () => [hdr(["NAME", "ENDPOINTS", "AGE"]), ...list.map(e => [...pre(e), e.metadata.name, e.subsets && e.subsets[0] ? e.subsets[0].addresses.map(a => `${a.ip}:${e.subsets[0].ports[0].port}`).slice(0, 3).join(",") + (e.subsets[0].addresses.length > 3 ? ` + ${e.subsets[0].addresses.length - 3} more...` : "") : "<none>", K.age(w, e.metadata.creationTimestamp)])],
    ConfigMap: () => [hdr(["NAME", "DATA", "AGE"]), ...list.map(o => [...pre(o), o.metadata.name, Object.keys(o.data || {}).length, K.age(w, o.metadata.creationTimestamp)])],
    Secret: () => [hdr(["NAME", "TYPE", "DATA", "AGE"]), ...list.map(o => [...pre(o), o.metadata.name, o.type || "Opaque", Object.keys(o.data || {}).length, K.age(w, o.metadata.creationTimestamp)])],
    Namespace: () => [["NAME", "STATUS", "AGE"], ...list.map(o => [o.metadata.name, "Active", K.age(w, o.metadata.creationTimestamp)])],
    Node: () => [["NAME", "STATUS", "ROLES", "AGE", "VERSION"], ...c.nodes.map(n => [n.name, n.ready ? "Ready" : C.red("NotReady"), n.role === "control-plane" ? "control-plane" : "<none>", K.age(w, c.created), c.type === "eks" ? "v1.31.2-eks-94953ac" : "v1.31.2"])],
    Ingress: () => [hdr(["NAME", "CLASS", "HOSTS", "ADDRESS", "PORTS", "AGE"]), ...list.map(o => [...pre(o), o.metadata.name, o.spec.ingressClassName || "<none>", (o.spec.rules || []).map(r => r.host || "*").join(","), K.ingressReady(c) ? "localhost" : "", "80", K.age(w, o.metadata.creationTimestamp)])],
    Application: () => [hdr(["NAME", "SYNC STATUS", "HEALTH STATUS"]), ...list.map(o => [...pre(o), o.metadata.name, ((o.status || {}).sync || {}).status || "Unknown", ((o.status || {}).health || {}).status || "Missing"])],
    ServiceAccount: () => [hdr(["NAME", "SECRETS", "AGE"]), ...list.map(o => [...pre(o), o.metadata.name, 0, K.age(w, o.metadata.creationTimestamp)])]
  };
  x.print(Sim.table((rows[kind] || rows.ConfigMap)()));
};
K.describe = (x, c, o) => {
  const w = x.w, ev = c.events.filter(e => e.obj === `${o.kind.toLowerCase()}/${o.metadata.name}` && e.ns === o.metadata.namespace).slice(-12);
  const evs = ev.length ? `Events:\n  Type     Reason     Age   From               Message\n  ----     ------     ----  ----               -------\n${ev.map(e => `  ${e.type.padEnd(8)} ${e.reason.padEnd(10)} ${K.age(w, e.t).padEnd(5)} ${(e.reason === "Scheduled" ? "default-scheduler" : o.kind === "Pod" ? "kubelet" : "deployment-controller").padEnd(18)} ${e.type === "Warning" ? C.yellow(e.msg) : e.msg}`).join("\n")}` : "Events:  <none>";
  if (o.kind === "Pod") { const ct = o.spec.containers[0], st = o.status; x.print(`Name:             ${o.metadata.name}\nNamespace:        ${o.metadata.namespace}\nNode:             ${o.spec.nodeName || "<none>"}\nLabels:           ${Object.entries(o.metadata.labels || {}).map(([k, v]) => `${k}=${v}`).join("\n                  ")}\nStatus:           ${st.phase}\nIP:               ${st.podIP || ""}\nContainers:\n  ${ct.name}:\n    Image:          ${ct.image}\n    Port:           ${(ct.ports || [{}])[0].containerPort || "<none>"}/TCP\n    State:          ${st.phase === "Running" ? "Running" : "Waiting"}\n${st.phase !== "Running" ? `      Reason:       ${st.reason}\n${st.message ? `      Message:      ${st.message}\n` : ""}` : ""}    Ready:          ${K.ready(o)}\n    Restart Count:  ${st.restarts}\n${ct.livenessProbe ? `    Liveness:       http-get http://:${ct.livenessProbe.httpGet.port}${ct.livenessProbe.httpGet.path} delay=${ct.livenessProbe.initialDelaySeconds || 0}s period=${ct.livenessProbe.periodSeconds || 10}s\n` : ""}${ct.readinessProbe ? `    Readiness:      http-get http://:${ct.readinessProbe.httpGet.port}${ct.readinessProbe.httpGet.path} delay=${ct.readinessProbe.initialDelaySeconds || 0}s period=${ct.readinessProbe.periodSeconds || 10}s\n` : ""}    Environment:    ${(ct.env || []).map(e => `\n      ${e.name}: ${e.value !== undefined ? e.value : `<set to the key '${(e.valueFrom.configMapKeyRef || e.valueFrom.secretKeyRef).key}' of ${e.valueFrom.secretKeyRef ? "secret" : "config map"} '${(e.valueFrom.configMapKeyRef || e.valueFrom.secretKeyRef).name}'>`}`).join("") || "<none>"}\nConditions:\n  Type              Status\n  Ready             ${K.ready(o) ? "True" : "False"}\n${evs}`); return; }
  if (o.kind === "Deployment") { const rs = K.list(c, "ReplicaSet", o.metadata.namespace).filter(r => r.metadata.ownerReferences && r.metadata.ownerReferences[0].name === o.metadata.name); const cur = rs.find(r => r.metadata.labels["pod-template-hash"] === K.hash(o.spec.template)); x.print(`Name:                   ${o.metadata.name}\nNamespace:              ${o.metadata.namespace}\nSelector:               ${Object.entries(o.spec.selector.matchLabels).map(([k, v]) => `${k}=${v}`).join(",")}\nReplicas:               ${o.spec.replicas} desired | ${(o.status || {}).updatedReplicas || 0} updated | ${(o.status || {}).replicas || 0} total | ${(o.status || {}).availableReplicas || 0} available | ${((o.status || {}).replicas || 0) - ((o.status || {}).availableReplicas || 0)} unavailable\nStrategyType:           RollingUpdate\nRollingUpdateStrategy:  25% max unavailable, 25% max surge\nPod Template:\n  Containers:\n${o.spec.template.spec.containers.map(ct => `   ${ct.name}:\n    Image:      ${ct.image}`).join("\n")}\nOldReplicaSets:  ${rs.filter(r => r !== cur && r.spec.replicas).map(r => `${r.metadata.name} (${r.status.replicas}/${r.spec.replicas} replicas created)`).join(", ") || "<none>"}\nNewReplicaSet:   ${cur ? `${cur.metadata.name} (${cur.status.replicas || 0}/${cur.spec.replicas} replicas created)` : "<none>"}\n${evs}`); return; }
  x.print(K.toYaml(o) + "\n" + evs);
};

/* ---------- kubectl ---------- */
K.findPod = (c, ns, ref) => { if (!ref) return null; const [t, n] = ref.includes("/") ? ref.split("/") : ["pod", ref]; const kind = K.kinds[t]; if (kind === "Pod") return K.get(c, "Pod", ns, n); const d = K.get(c, kind, ns, n); if (!d) return null; return K.list(c, "Pod", ns).filter(p => K.match(d.spec.selector.matchLabels || d.spec.selector, p.metadata.labels)).sort((a, b) => K.ready(b) - K.ready(a))[0] || null; };
Sim.cmds.kubectl = (x, a) => {
  const w = x.w; const [f, ops] = flags(a, "dry-run: n: namespace: o: output: f: filename: l: selector: c: container: image: replicas: port: target-port: type: from-literal: tail: name: docker-server: docker-username: docker-password: p: patch: to-revision:"); const ns = f.n || f.namespace || "default"; f.n = ns; f.o = f.o || f.output; const file = f.f || f.filename; f.A = f.A || f["all-namespaces"];
  const verb = ops[0];
  if (!verb) { x.print("kubectl controls the Kubernetes cluster manager.\n\nBasic Commands:\n  create, expose, run, set, get, explain, edit, delete\nDeploy Commands:\n  rollout, scale, autoscale\nTroubleshooting:\n  describe, logs, attach, exec, port-forward, top\nAdvanced:\n  apply, patch"); return 0; }
  if (verb === "version") { x.print(`Client Version: v1.31.2\nKustomize Version: v5.4.2${K.cur(w) ? "\nServer Version: v1.31.2" : ""}`); return 0; }
  if (verb === "config") { const k = K.ensure(w); const sub = ops[1]; if (sub === "get-contexts") { x.print(Sim.table([["CURRENT", "NAME", "CLUSTER", "AUTHINFO", "NAMESPACE"], ...Object.entries(k.contexts).map(([n, cl]) => [n === k.ctx ? "*" : "", n, n, n, ""])])); return 0; } if (sub === "current-context") { if (!k.ctx) { x.error("error: current-context is not set"); return 1; } x.print(k.ctx); return 0; } if (sub === "use-context") { if (!k.contexts[ops[2]]) { x.error(`error: no context exists with the name: "${ops[2]}"`); return 1; } k.ctx = ops[2]; x.print(`Switched to context "${ops[2]}".`); return 0; } return 1; }
  const c = K.cur(w);
  if (!c) { x.error(`E1202 ${Sim.fmtTime(Sim.now(w))}.000000   12345 memcache.go:265] couldn't get current server API group list: Get "http://localhost:8080/api?timeout=32s": dial tcp 127.0.0.1:8080: connect: connection refused\nThe connection to the server localhost:8080 was refused - did you specify the right host or port?\n${C.dim("(no cluster yet: kind create cluster --name catshop)")}`); return 1; }
  const kindOf = t => { const k = K.kinds[(t || "").toLowerCase()]; if (!k) Sim.die(1, `error: the server doesn't have a resource type "${t}"`); return k; };
  const parseRef = (t, n) => { if (t && t.includes("/")) { const [a1, b1] = t.split("/"); return [kindOf(a1), b1]; } return [kindOf(t), n]; };
  switch (verb) {
    case "cluster-info": x.print(`${C.green("Kubernetes control plane")} is running at ${C.yellow(c.type === "eks" ? `https://${Sim.hex(w, 32).toUpperCase()}.gr7.${REGION}.eks.sim-aws.example` : "https://127.0.0.1:40123")}\n${C.green("CoreDNS")} is running at ${C.yellow("https://127.0.0.1:40123/api/v1/namespaces/kube-system/services/kube-dns:dns/proxy")}`); return 0;
    case "get": {
      if (!ops[1]) { x.error("You must specify the type of resource to get. Use \"kubectl api-resources\" for a complete list of supported resources."); return 1; }
      if (ops[1] === "all") { for (const k of ["Pod", "Service", "Deployment", "ReplicaSet"]) { const l = K.list(c, k, f.A ? "*" : ns); if (l.length) { K.printGet(x, c, k, l, f); x.print(""); } } return 0; }
      const types = ops[1].split(",");
      for (const t of types) {
        const [kind, name] = parseRef(t, ops[2]);
        if (kind === "Event") { const evs = c.events.filter(e => f.A || e.ns === ns).slice(-25); x.print(Sim.table([["LAST SEEN", "TYPE", "REASON", "OBJECT", "MESSAGE"], ...evs.map(e => [K.age(w, e.t), e.type, e.reason, e.obj, e.msg.slice(0, 90)])])); continue; }
        let list = kind === "Node" ? c.nodes.map(n => ({ kind: "Node", metadata: { name: n.name } })) : K.list(c, kind, f.A ? "*" : ns);
        if (name) { list = list.filter(o => o.metadata.name === name); if (!list.length) { x.error(`Error from server (NotFound): ${kind === "Deployment" ? "deployments.apps" : kind.toLowerCase() + "s"} "${name}" not found`); return 1; } }
        if (f.l) { const sel = Object.fromEntries(f.l.split(",").map(s => s.split("="))); list = list.filter(o => K.match(sel, o.metadata.labels)); }
        K.printGet(x, c, kind, list, f);
      }
      if (f.w || f.watch) x.print(C.dim("[sim] -w would keep watching; run the command again to see changes"));
      return 0;
    }
    case "describe": { const [kind, name] = parseRef(ops[1], ops[2]); if (kind === "Node") { const n = c.nodes.find(z => z.name === name) || c.nodes[0]; x.print(`Name:               ${n.name}\nRoles:              ${n.role}\nConditions:\n  Ready   ${n.ready ? "True" : "False"}   KubeletReady   kubelet is posting ready status\nNon-terminated Pods: (${K.list(c, "Pod", "*").filter(p => p.spec.nodeName === n.name).length} in total)`); return 0; } const list = name ? [K.get(c, kind, ns, name)].filter(Boolean) : K.list(c, kind, ns); if (!list.length) { x.error(`Error from server (NotFound): ${kind.toLowerCase()}s "${name}" not found`); return 1; } list.forEach(o => K.describe(x, c, o)); return 0; }
    case "apply": case "create": {
      if (verb === "create" && !file) return K.create(x, c, ops.slice(1), f, ns);
      if (!file) { x.error("error: must specify one of -f and -k"); return 1; }
      const D = K.docs(x, file); if (D.err) { x.error(D.err); return 1; }
      if (D.addon) { (K.addons[D.addon](w, c) || []).forEach(l => x.print(l)); return 0; }
      let code = 0;
      for (const [fn, o] of D.docs) { const e = K.validate(o, fn); if (e) { x.error(e); code = 1; continue; } const r = K.applyObj(w, c, o, f.n !== "default" ? ns : o.metadata.namespace || ns, { file: fn }); if (r.err) { x.error(r.err); code = 1; } else x.print(verb === "create" ? r.out.replace(/ (configured|unchanged)$/, " created") : r.out); }
      return code;
    }
    case "delete": {
      let objs = [];
      if (file) { const D = K.docs(x, file); if (D.err) { x.error(D.err); return 1; } objs = D.docs.map(([, o]) => K.get(c, o.kind, o.kind === "Namespace" ? "" : o.metadata.namespace || ns, o.metadata.name)).filter(Boolean); }
      else { const [kind, name] = parseRef(ops[1], ops[2]); const names = ops[1] && ops[1].includes("/") ? [name] : ops.slice(2); if (f.all) objs = K.list(c, kind, ns); else if (f.l) { const sel = Object.fromEntries(f.l.split(",").map(s => s.split("="))); objs = K.list(c, kind, ns).filter(o => K.match(sel, o.metadata.labels)); } else for (const n of names) { const o = K.get(c, kind, kind === "Namespace" ? "" : ns, n); if (!o) { x.error(`Error from server (NotFound): ${kind === "Deployment" ? "deployments.apps" : kind.toLowerCase() + "s"} "${n}" not found`); return 1; } objs.push(o); } }
      for (const o of objs) { K.del(c, o); if (o.kind === "Deployment") K.list(c, "ReplicaSet", o.metadata.namespace).filter(r => r.metadata.ownerReferences && r.metadata.ownerReferences[0].name === o.metadata.name).forEach(r => { K.del(c, r); K.list(c, "Pod", o.metadata.namespace).filter(p => p.metadata.ownerReferences && p.metadata.ownerReferences[0].name === r.metadata.name).forEach(p => K.del(c, p)); }); if (o.kind === "Namespace") Object.values(c.objs).filter(z => z.metadata.namespace === o.metadata.name).forEach(z => K.del(c, z)); if (o.kind === "Pod") K.event(w, c, o, "Normal", "Killing", `Stopping container ${o.spec.containers[0].name}`); x.print(`${o.kind === "Deployment" ? "deployment.apps" : o.kind.toLowerCase()} "${o.metadata.name}" deleted`); }
      return 0;
    }
    case "logs": {
      const prev = f.p || f.previous;
      let p = K.findPod(c, ns, ops[1]);
      if (prev && ops[1] && ops[1].includes("/") && !/^po/.test(ops[1])) { const d = K.get(c, K.kinds[ops[1].split("/")[0]] || "Deployment", ns, ops[1].split("/")[1]); const crashed = d && K.list(c, "Pod", ns).filter(q => K.match(d.spec.selector.matchLabels, q.metadata.labels) && q.status.restarts); if (crashed && crashed.length) p = crashed[0]; }
      if (!p) { x.error(`error: ${ops[1] && ops[1].includes("/") ? ops[1] : `pods "${ops[1]}"`} not found`); return 1; } if (prev && !p.status.restarts) { x.error(`Error from server (BadRequest): previous terminated container "${p.spec.containers[0].name}" in pod "${p.metadata.name}" not found`); return 1; }
      if (!prev && p.status.phase !== "Running" && !p.status.logs.length) { x.error(`Error from server (BadRequest): container "${p.spec.containers[0].name}" in pod "${p.metadata.name}" is waiting to start: ${p.status.reason === "ImagePullBackOff" || p.status.reason === "ErrImagePull" ? "trying and failing to pull image" : p.status.reason === "CreateContainerConfigError" ? "CreateContainerConfigError" : "ContainerCreating"}`); return 1; }
      let L = prev ? p.status.prevLogs : p.status.logs; if (f.tail) L = L.slice(-Number(f.tail)); L.forEach(l => x.print(l)); return 0;
    }
    case "exec": {
      const di = a.indexOf("--"); const cmd = di >= 0 ? a.slice(di + 1) : []; const p = K.findPod(c, ns, ops[1]);
      if (!p) { x.error(`Error from server (NotFound): pods "${ops[1]}" not found`); return 1; }
      if (!K.ready(p) && p.status.phase !== "Running") { x.error(`error: unable to upgrade connection: container not found ("${p.spec.containers[0].name}")`); return 1; }
      const ref = { cluster: c.name, ns: p.metadata.namespace, pod: p.metadata.name }; const ph = Sim.podHost(w, ref);
      if (!cmd.length) { x.error("error: you must specify at least one command for the container"); return 1; }
      if (/^(\/bin\/)?(ba)?sh$/.test(cmd[0]) && cmd.length === 1) { if (!(ph.tools || []).includes("sh")) { x.error(`OCI runtime exec failed: exec failed: unable to start container process: exec: "${cmd[0]}": executable file not found in $PATH: unknown\ncommand terminated with exit code 126`); return 126; } w.sess.stack.push({ host: x.f.host, k8s: ref, user: ph.procs[0] ? ph.procs[0].user : "root", cwd: "/app", env: { ...ph.env, HOME: "/root" } }); return 0; }
      const sub = Sim.ctx(w, { host: x.f.host, k8s: ref, user: "root", cwd: "/app", env: ph.env }); let code; try { code = Sim.runList(sub, Sim.parseLine(cmd.map(s => /\s/.test(s) ? `'${s}'` : s).join(" "))); } catch (e) { code = 1; } x.outBuf.push(...sub.outBuf); x.errBuf.push(...sub.errBuf); return code;
    }
    case "scale": { const [kind, name] = parseRef(ops[1], ops[2]); const d = K.get(c, kind, ns, name); if (!d) { x.error(`Error from server (NotFound): deployments.apps "${name}" not found`); return 1; } d.spec.replicas = Number(f.replicas); x.print(`deployment.apps/${name} scaled`); return 0; }
    case "set": { if (ops[1] !== "image") { x.error("error: [sim] only kubectl set image is supported"); return 1; } const [kind, name] = parseRef(ops[2], null); const d = K.get(c, kind, ns, name); if (!d) { x.error(`Error from server (NotFound): deployments.apps "${name}" not found`); return 1; } for (const kv of ops.slice(3)) { const [cn, img] = kv.split("="); const ct = d.spec.template.spec.containers.find(z => z.name === cn); if (!ct) { x.error(`error: unable to find container named "${cn}"`); return 1; } ct.image = img; } d.metadata.annotations = { ...(d.metadata.annotations || {}), "kubernetes.io/change-cause": `kubectl set image ${ops.slice(2).join(" ")}` }; x.print(`deployment.apps/${name} image updated`); return 0; }
    case "rollout": return K.rollout(x, c, ops.slice(1), f, ns);
    case "expose": { const [kind, name] = parseRef(ops[1], ops[2]); const d = K.get(c, kind, ns, name); if (!d) { x.error(`Error from server (NotFound): deployments.apps "${name}" not found`); return 1; } const r = K.applyObj(w, c, { apiVersion: "v1", kind: "Service", metadata: { name: f.name || name, namespace: ns, labels: d.metadata.labels }, spec: { type: f.type || "ClusterIP", selector: d.spec.selector.matchLabels, ports: [{ port: Number(f.port), targetPort: Number(f["target-port"] || f.port) }] } }, ns); x.print(`service/${f.name || name} exposed`); return r.err ? 1 : 0; }
    case "port-forward": {
      const [ref, map] = [ops[1], ops[2]]; const [lp, rp] = (map || "").split(":").map(Number); const [kind, name] = parseRef(ref, null);
      let svc = kind === "Service" ? K.get(c, "Service", ns, name) : null;
      if (kind !== "Service") { const p = K.findPod(c, ns, ref); if (!p) { x.error(`Error from server (NotFound): ${kind.toLowerCase()}s "${name}" not found`); return 1; } svc = { metadata: { name: "__pod-" + p.metadata.name, namespace: ns }, spec: { selector: p.metadata.labels, ports: [{ port: rp || lp, targetPort: rp || lp }] } }; K.put(c, { apiVersion: "v1", kind: "Service", ...svc, spec: { ...svc.spec, type: "ClusterIP", clusterIP: "None" }, status: {} }); }
      if (!svc) { x.error(`Error from server (NotFound): services "${name}" not found`); return 1; }
      const lh = w.hosts[x.f.host]; const clash = Net.listeners(w, lh).find(l => l.port === lp); if (clash) { x.error(`Unable to listen on port ${lp}: Listeners failed to create with the following errors: [unable to create listener: Error listen tcp4 127.0.0.1:${lp}: bind: address already in use]\nerror: unable to listen on any of the requested ports: [{${lp} ${rp}}]`); return 1; }
      Sim.spawn(w, lh, { user: x.user, cmd: `kubectl port-forward ${ref} ${map}`, kind: "k8s-pf", cluster: c.name, ns, svc: svc.metadata.name, port: rp || lp, listen: [{ port: lp, addr: "127.0.0.1" }] });
      x.print(`Forwarding from 127.0.0.1:${lp} -> ${rp || lp}\nForwarding from [::1]:${lp} -> ${rp || lp}\n${C.dim(`[sim] port-forward keeps running in the background here (a real one blocks this terminal). Stop it with: pkill -f port-forward`)}`); return 0;
    }
    case "edit": { const [kind, name] = parseRef(ops[1], ops[2]); const o = K.get(c, kind, ns, name); if (!o) { x.error(`Error from server (NotFound): ${kind.toLowerCase()}s "${name}" not found`); return 1; } const p = `/tmp/kubectl-edit-${Sim.hex(w, 6)}.yaml`; const copy = JSON.parse(JSON.stringify(o)); delete copy.status; FS.write(x.h, p, K.toYaml(copy) + "\n", { o: x.user }); w.k8sEdit = { path: p, cluster: c.name }; x.edit(p); return 0; }
    case "patch": { const [kind, name] = parseRef(ops[1], ops[2]); const body = JSON.parse(f.p || f.patch || "{}"); if (kind === "ServiceAccount") { (body.imagePullSecrets || []).forEach(s => c.pullSecretsSA.includes(s.name) || c.pullSecretsSA.push(s.name)); x.print(`serviceaccount/${name} patched`); return 0; } const o = K.get(c, kind, ns, name); if (!o) return 1; const merge = (t, s) => { for (const [k, v] of Object.entries(s)) { if (v && typeof v === "object" && !Array.isArray(v)) { t[k] = t[k] || {}; merge(t[k], v); } else t[k] = v; } }; merge(o, body); x.print(`${kind.toLowerCase()}/${name} patched`); return 0; }
    case "label": { const [kind, name] = parseRef(ops[1], ops[2]); const o = K.get(c, kind, ns, name); if (!o) return 1; ops.slice(ops[1].includes("/") ? 2 : 3).forEach(kv => { const [k, v] = kv.split("="); o.metadata.labels = o.metadata.labels || {}; if (k.endsWith("-")) delete o.metadata.labels[k.slice(0, -1)]; else o.metadata.labels[k] = v; }); x.print(`${kind.toLowerCase()}/${name} labeled`); return 0; }
    case "top": { if (!c.metrics) { x.error("error: Metrics API not available"); return 1; } if (ops[1] === "nodes" || ops[1] === "node") { x.print(Sim.table([["NAME", "CPU(cores)", "CPU(%)", "MEMORY(bytes)", "MEMORY(%)"], ...c.nodes.map(n => [n.name, Sim.int(w, 80, 300) + "m", Sim.int(w, 2, 9) + "%", Sim.int(w, 600, 1200) + "Mi", Sim.int(w, 8, 30) + "%"])])); return 0; } x.print(Sim.table([["NAME", "CPU(cores)", "MEMORY(bytes)"], ...K.list(c, "Pod", ns).filter(K.ready).map(p => [p.metadata.name, Sim.int(w, 1, 8) + "m", Sim.int(w, 30, 60) + "Mi"])])); return 0; }
    case "explain": x.print(`KIND:       ${kindOf(ops[1])}\nVERSION:    ${K.api[kindOf(ops[1])]}\n\n${C.dim("[sim] short explanations only. See kubernetes.io/docs for the full field reference.")}`); return 0;
    case "api-resources": x.print(Sim.table([["NAME", "SHORTNAMES", "KIND"], ["pods", "po", "Pod"], ["services", "svc", "Service"], ["deployments", "deploy", "Deployment"], ["replicasets", "rs", "ReplicaSet"], ["configmaps", "cm", "ConfigMap"], ["secrets", "", "Secret"], ["ingresses", "ing", "Ingress"], ["namespaces", "ns", "Namespace"], ["nodes", "no", "Node"]])); return 0;
    default: x.error(`error: unknown command "${verb}" for "kubectl"\n\nDid you mean this?\n\t${["get", "apply", "describe", "logs"].find(v => v[0] === verb[0]) || "get"}`); return 1;
  }
};
K.create = (x, c, ops, f, ns) => {
  if (f["dry-run"]) { // build the object, print it, change nothing (pipe into kubectl apply -f -)
    const tmp = { ...c, objs: {}, svcNext: c.svcNext }; ["Namespace/" + "/" + ns].forEach(() => (tmp.objs[K.key("Namespace", "", ns)] = { kind: "Namespace", metadata: { name: ns } }));
    const sub = { ...x, outBuf: [], errBuf: [], print(s) { this.outBuf.push(s); }, error(s) { this.errBuf.push(s); } }; const code = K.create(sub, tmp, ops, { ...f, "dry-run": false }, ns);
    if (code) { x.errBuf.push(...sub.errBuf); return code; }
    const o = Object.values(tmp.objs).find(z => z.kind !== "Namespace"); const copy = JSON.parse(JSON.stringify(o)); delete copy.metadata.uid; delete copy.metadata.creationTimestamp; delete copy.status;
    if (f.o === "yaml") x.print(K.toYaml(copy)); else if (f.o === "json") x.print(JSON.stringify(copy, null, 2)); else x.print(sub.outBuf.join("\n").replace(/ created$/, " created (dry run)"));
    return 0;
  }
  const w = x.w; const [what, name] = ops;
  if (what === "namespace" || what === "ns") { const r = K.applyObj(w, c, { apiVersion: "v1", kind: "Namespace", metadata: { name } }); if (/unchanged|configured/.test(r.out)) { x.error(`Error from server (AlreadyExists): namespaces "${name}" already exists`); return 1; } x.print(`namespace/${name} created`); return 0; }
  if (what === "deployment" || what === "deploy") { if (!f.image) { x.error("error: required flag(s) \"image\" not set"); return 1; } const cn = f.image.split("/").pop().split(":")[0].replace(/[^a-z0-9-]/g, "-"); const r = K.applyObj(w, c, { apiVersion: "apps/v1", kind: "Deployment", metadata: { name, namespace: ns, labels: { app: name } }, spec: { replicas: Number(f.replicas || 1), selector: { matchLabels: { app: name } }, template: { metadata: { labels: { app: name } }, spec: { containers: [{ name: cn, image: f.image, ...(f.port ? { ports: [{ containerPort: Number(f.port) }] } : {}) }] } } } }, ns); if (r.err) { x.error(`error: failed to create deployment: namespaces "${ns}" not found`); return 1; } if (/unchanged|configured/.test(r.out)) { x.error(`error: failed to create deployment: deployments.apps "${name}" already exists`); return 1; } x.print(`deployment.apps/${name} created`); return 0; }
  if (what === "configmap" || what === "cm" || what === "secret") {
    const isSecret = what === "secret"; const sub = isSecret ? ops[1] : null; const nm = isSecret ? ops[2] : name;
    const lits = x.kLits || [];
    const data = {}; lits.forEach(kv => { const i = kv.indexOf("="); data[kv.slice(0, i)] = isSecret ? K.b64e(kv.slice(i + 1)) : kv.slice(i + 1); });
    if (isSecret && sub === "docker-registry") { data[".dockerconfigjson"] = K.b64e(JSON.stringify({ auths: { [f["docker-server"]]: { username: f["docker-username"], password: f["docker-password"] } } })); }
    if (K.get(c, isSecret ? "Secret" : "ConfigMap", ns, nm)) { x.error(`error: failed to create ${isSecret ? "secret" : "configmap"}: ${isSecret ? "secrets" : "configmaps"} "${nm}" already exists`); return 1; }
    K.applyObj(w, c, { apiVersion: "v1", kind: isSecret ? "Secret" : "ConfigMap", metadata: { name: nm, namespace: ns }, ...(isSecret && sub === "docker-registry" ? { type: "kubernetes.io/dockerconfigjson" } : {}), data }, ns);
    x.print(`${isSecret ? "secret" : "configmap"}/${nm} created`); return 0;
  }
  x.error(`error: [sim] supported: kubectl create namespace|deployment|configmap|secret generic|secret docker-registry`); return 1;
};
// --from-literal can repeat: collect them before flags() keeps only the last
const kubectlRaw = Sim.cmds.kubectl;
Sim.cmds.kubectl = (function (raw) { return (x, a) => { const lits = []; a.forEach((s, i) => { if (s === "--from-literal") lits.push(a[i + 1]); else if (s.startsWith("--from-literal=")) lits.push(s.slice(15)); }); x.kLits = lits; return raw(x, a); }; })(kubectlRaw);
K.rollout = (x, c, ops, f, ns) => {
  const w = x.w; const [verb, ref] = ops; const name = (ref || "").split("/").pop(); const d = K.get(c, "Deployment", ns, name);
  if (!d) { x.error(`Error from server (NotFound): deployments.apps "${name}" not found`); return 1; }
  const rss = () => K.list(c, "ReplicaSet", ns).filter(r => r.metadata.ownerReferences && r.metadata.ownerReferences[0].name === name).sort((p, q) => Number(p.metadata.annotations["deployment.kubernetes.io/revision"]) - Number(q.metadata.annotations["deployment.kubernetes.io/revision"]));
  if (verb === "status") {
    x.slow(); let k = 0; const done = () => d.status && d.status.updatedReplicas === d.spec.replicas && d.status.readyReplicas === d.spec.replicas && (d.status.replicas === d.spec.replicas);
    while (!done() && k++ < 30) { Sim.tick(w, 1); if (k % 4 === 1) x.print(`Waiting for deployment "${name}" rollout to finish: ${d.status.updatedReplicas || 0} of ${d.spec.replicas} updated replicas are available...`); }
    if (done()) { x.print(`deployment "${name}" successfully rolled out`); return 0; }
    x.error(`error: deployment "${name}" exceeded its progress deadline`); return 1;
  }
  if (verb === "history") { const list = rss(); if (f["to-revision"]) { const r = list.find(z => z.metadata.annotations["deployment.kubernetes.io/revision"] === String(f["to-revision"])); x.print(`deployment.apps/${name} with revision #${f["to-revision"]}\nPod Template:\n  Containers:\n   ${r.spec.template.spec.containers.map(z => `${z.name}:\n    Image:\t${z.image}`).join("\n   ")}`); return 0; } x.print(`deployment.apps/${name}\nREVISION  CHANGE-CAUSE\n${list.map(r => `${r.metadata.annotations["deployment.kubernetes.io/revision"].padEnd(10)}${r.metadata.annotations["kubernetes.io/change-cause"] || "<none>"}`).join("\n")}`); return 0; }
  if (verb === "undo") { const list = rss(); const cur = list.find(r => r.metadata.labels["pod-template-hash"] === K.hash(d.spec.template)); const target = f["to-revision"] ? list.find(r => r.metadata.annotations["deployment.kubernetes.io/revision"] === String(f["to-revision"])) : list.filter(r => r !== cur).pop(); if (!target) { x.error(`error: no rollout history found for deployment "${name}"`); return 1; } const tpl = JSON.parse(JSON.stringify(target.spec.template)); delete tpl.metadata.labels["pod-template-hash"]; d.spec.template = tpl; d.metadata.annotations = { ...(d.metadata.annotations || {}), "kubernetes.io/change-cause": target.metadata.annotations["kubernetes.io/change-cause"] }; x.print(`deployment.apps/${name} rolled back`); return 0; }
  if (verb === "restart") { d.spec.template.metadata.annotations = { ...(d.spec.template.metadata.annotations || {}), "kubectl.kubernetes.io/restartedAt": Sim.iso(Sim.now(w)) }; x.print(`deployment.apps/${name} restarted`); return 0; }
  if (verb === "pause" || verb === "resume") { x.print(`deployment.apps/${name} ${verb}d`); return 0; }
  x.error(`error: unknown command "${verb}" for "kubectl rollout"`); return 1;
};
// saving a "kubectl edit" buffer applies it
const prevOnWrite = Sim.onWrite;
Sim.onWrite = (w, h, p) => { if (prevOnWrite) prevOnWrite(w, h, p); const e = w.k8sEdit; if (e && e.path === p) { const c = K.ensure(w).clusters[e.cluster]; const y = Parse.yaml(FS.read(h, p)); if (y.ok && y.value) { const err = K.validate(y.value, p); if (!err) K.applyObj(w, c, y.value, y.value.metadata.namespace); } } };

/* ---------- kind ---------- */
Sim.cmds.kind = (x, a) => {
  const w = x.w; const [f, ops] = flags(a, "name: config: image:"); const [verb, what] = ops; const name = f.name || "kind";
  if (verb === "create" && what === "cluster") {
    if (K.ensure(w).clusters[name]) { x.error(`ERROR: failed to create cluster: node(s) already exist for a cluster with the name "${name}"`); return 1; }
    let nodes = [{ role: "control-plane" }], ports = [];
    if (f.config) { const y = Parse.yaml(FS.read(x.h, Sim.resolvePath(x.f, f.config)) || ""); if (!y.ok || !y.value) { x.error(`ERROR: failed to create cluster: unable to decode config: ${y.error || "empty file"}`); return 1; } if (y.value.kind !== "Cluster") { x.error(`ERROR: failed to create cluster: unknown kind "${y.value.kind}"`); return 1; } nodes = y.value.nodes || nodes; ports = nodes.flatMap(n => (n.extraPortMappings || []).map(m => Number(m.hostPort))); }
    x.slow(); const c = K.newCluster(w, name, { nodes, ports });
    const lap = w.hosts[x.f.host]; for (const port of ports) Sim.spawn(w, lap, { user: "root", cmd: `/usr/bin/docker-proxy -proto tcp -host-port ${port} (kind ${name})`, kind: "k8s-ingress", cluster: name, listen: [{ port, addr: "0.0.0.0" }] });
    x.print(`Creating cluster "${name}" ...\n ✓ Ensuring node image (kindest/node:v1.31.2) 🖼\n ✓ Preparing nodes ${nodes.map(() => "📦").join(" ")}\n ✓ Writing configuration 📜\n ✓ Starting control-plane 🕹️\n ✓ Installing CNI 🔌\n ✓ Installing StorageClass 💾${nodes.length > 1 ? "\n ✓ Joining worker nodes 🚜" : ""}\nSet kubectl context to "kind-${name}"\nYou can now use your cluster with:\n\nkubectl cluster-info --context kind-${name}\n\nHave a nice day! 👋`);
    Sim.tick(w, 3); return 0;
  }
  if (verb === "delete" && what === "cluster") { const k = K.ensure(w); if (!k.clusters[name]) { x.print(`Deleting cluster "${name}" ...`); return 0; } delete k.clusters[name]; delete k.contexts["kind-" + name]; if (k.ctx === "kind-" + name) k.ctx = Object.keys(k.contexts)[0] || null; w.hosts[x.f.host].procs = w.hosts[x.f.host].procs.filter(p => p.cluster !== name); x.print(`Deleting cluster "${name}" ...\nDeleted nodes: ["${name}-control-plane"]`); return 0; }
  if (verb === "get" && what === "clusters") { const cl = Object.values(K.ensure(w).clusters).filter(c => c.type === "kind"); x.print(cl.length ? cl.map(c => c.name).join("\n") : "No kind clusters found."); return 0; }
  if (verb === "load" && what === "docker-image") { const c = K.ensure(w).clusters[name]; if (!c) { x.error(`ERROR: no nodes found for cluster "${name}"`); return 1; } for (const ref of ops.slice(2)) { const img = Sim.docker.findImage(w.hosts[x.f.host].docker, ref); if (!img) { x.error(`ERROR: image: "${ref}" not present locally`); return 1; } c.images[Sim.docker.normRef(ref)] = JSON.parse(JSON.stringify(img)); x.print(`Image: "${ref}" with ID "sha256:${img.id.slice(0, 64)}" not yet present on node "${name}-control-plane", loading...`); } return 0; }
  x.print("kind creates and manages local Kubernetes clusters using Docker container 'nodes'\n\nUsage:\n  kind create cluster [--name NAME] [--config FILE]\n  kind delete cluster [--name NAME]\n  kind load docker-image IMAGE [--name NAME]\n  kind get clusters"); return verb ? 1 : 0;
};

/* ---------- Helm ---------- */
K.helmRender = (x, chartDir, rel, values) => {
  const h = x.h; const chart = Parse.yaml(FS.read(h, chartDir + "/Chart.yaml") || ""); if (!chart.ok || !chart.value) return { err: `Error: INSTALLATION FAILED: Chart.yaml file is missing` };
  const docs = []; const tdir = chartDir + "/templates";
  for (const n of FS.ls(h, tdir).filter(n => /\.ya?ml$/.test(n))) {
    let t = FS.read(h, tdir + "/" + n);
    t = t.replace(/\{\{-?\s*(.*?)\s*-?\}\}/g, (m, e) => { const [expr, ...pipes] = e.split("|").map(s => s.trim()); let v; if (expr.startsWith(".Values.")) v = expr.slice(8).split(".").reduce((o, k) => (o == null ? undefined : o[k]), values); else if (expr === ".Release.Name") v = rel; else if (expr === ".Release.Namespace") v = "default"; else if (expr === ".Chart.Name") v = chart.value.name; else if (expr === ".Chart.Version") v = chart.value.version; else if (expr === ".Chart.AppVersion") v = chart.value.appVersion; else return m; for (const p of pipes) { if (p === "quote") v = JSON.stringify(String(v ?? "")); else if (p.startsWith("default")) v = v ?? p.replace(/^default\s+/, "").replace(/^"|"$/g, ""); } return v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v); });
    const y = Parse.yaml(t); if (!y.ok) return { err: `Error: INSTALLATION FAILED: YAML parse error on ${chart.value.name}/templates/${n}: error converting YAML to JSON: yaml: line ${y.line}: ${y.error}` };
    y.docs.forEach(d => d && docs.push(d));
  }
  return { docs, chart: chart.value };
};
K.setVal = (vals, path, v) => { const ks = path.split("."); let o = vals; ks.slice(0, -1).forEach(k => (o = o[k] = o[k] && typeof o[k] === "object" ? o[k] : {})); o[ks[ks.length - 1]] = /^\d+$/.test(v) ? Number(v) : v === "true" ? true : v === "false" ? false : v; };
K.repoCharts = { "ingress-nginx/ingress-nginx": "ingress-nginx", "argo/argo-cd": "argocd", "metrics-server/metrics-server": "metrics-server" };
Sim.cmds.helm = (x, a) => {
  const w = x.w; const [f, ops] = flags(a, "n: namespace: f: values: set: version:"); const verb = ops[0];
  if (verb === "version") { x.print('version.BuildInfo{Version:"v3.16.3", GitCommit:"cfd07493", GoVersion:"go1.22.7"}'); return 0; }
  if (verb === "repo") { const k = (w.helmRepos = w.helmRepos || {}); if (ops[1] === "add") { k[ops[2]] = ops[3]; x.print(`"${ops[2]}" has been added to your repositories`); return 0; } if (ops[1] === "update") { x.print(`Hang tight while we grab the latest from your chart repositories...\n${Object.keys(k).map(n => `...Successfully got an update from the "${n}" chart repository`).join("\n")}\nUpdate Complete. ⎈Happy Helming!⎈`); return 0; } if (ops[1] === "list") { x.print(Sim.table([["NAME", "URL"], ...Object.entries(k)])); return 0; } return 1; }
  if (verb === "create") { const dir = Sim.resolvePath(x.f, ops[1]); FS.write(x.h, dir + "/Chart.yaml", `apiVersion: v2\nname: ${ops[1]}\nversion: 0.1.0\nappVersion: "1.0"\n`, { o: x.user }); FS.write(x.h, dir + "/values.yaml", "replicaCount: 1\nimage:\n  repository: nginx\n  tag: \"1.27-alpine\"\n", { o: x.user }); FS.mkdir(x.h, dir + "/templates", { o: x.user }); x.print(`Creating ${ops[1]}`); return 0; }
  const c = K.cur(w); if (!c) { x.error("Error: Kubernetes cluster unreachable: Get \"http://localhost:8080/version\": dial tcp 127.0.0.1:8080: connect: connection refused"); return 1; }
  const ns = f.n || f.namespace || "default"; const sets = []; a.forEach((s, i) => { if (s === "--set") sets.push(a[i + 1]); else if (s.startsWith("--set=")) sets.push(s.slice(6)); });
  const rel = c.helm;
  const deploy = (name, chartRef, rev, base) => {
    if (K.repoCharts[chartRef]) { const repo = chartRef.split("/")[0]; if (!(w.helmRepos || {})[repo]) return { err: `Error: INSTALLATION FAILED: repo ${repo} not found` }; if (a.includes("--create-namespace") && !K.get(c, "Namespace", "", ns)) K.applyObj(w, c, { apiVersion: "v1", kind: "Namespace", metadata: { name: ns } }); K.addons[K.repoCharts[chartRef]](w, c); return { values: {}, chart: { name: chartRef.split("/")[1], version: "4.11.3", appVersion: "1.11.3" }, objs: [] }; }
    const dir = Sim.resolvePath(x.f, chartRef); const defVals = Parse.yaml(FS.read(x.h, dir + "/values.yaml") || "").value || {};
    const vals = JSON.parse(JSON.stringify({ ...defVals, ...(base || {}) })); if (f.f || f.values) Object.assign(vals, Parse.yaml(FS.read(x.h, Sim.resolvePath(x.f, f.f || f.values)) || "").value || {}); sets.forEach(s => { const i = s.indexOf("="); K.setVal(vals, s.slice(0, i), s.slice(i + 1)); });
    const R = K.helmRender(x, dir, name, vals); if (R.err) return R;
    if (a.includes("--create-namespace") && !K.get(c, "Namespace", "", ns)) K.applyObj(w, c, { apiVersion: "v1", kind: "Namespace", metadata: { name: ns } });
    for (const d of R.docs) { const e = K.validate(d, "template"); if (e) return { err: "Error: " + e }; }
    const objs = []; for (const d of R.docs) { const r = K.applyObj(w, c, d, ns, { owner: { helm: name } }); if (r.err) return { err: r.err.replace("INSTALLATION", rev > 1 ? "UPGRADE" : "INSTALLATION") }; objs.push(`${d.kind}/${d.metadata.name}`); }
    return { values: vals, chart: R.chart, objs, chartRef };
  };
  const relSecret = (name, r) => K.applyObj(w, c, { apiVersion: "v1", kind: "Secret", metadata: { name: `sh.helm.release.v1.${name}.v${r.rev}`, namespace: ns, labels: { owner: "helm", name, version: String(r.rev) } }, type: "helm.sh/release.v1", data: { release: K.b64e(JSON.stringify({ name, rev: r.rev })) } }, ns);
  const note = (name, r, verbWord) => x.print(`${verbWord === "upgrade" ? `Release "${name}" has been upgraded. Happy Helming!\n` : ""}NAME: ${name}\nLAST DEPLOYED: ${Sim.fmtDate(Sim.now(w))}\nNAMESPACE: ${ns}\nSTATUS: deployed\nREVISION: ${r.rev}\nTEST SUITE: None`);
  switch (verb) {
    case "install": case "upgrade": {
      const [, name, chartRef] = ops; const ex = rel[name];
      if (verb === "install" && ex) { x.error(`Error: INSTALLATION FAILED: cannot re-use a name that is still in use`); return 1; }
      if (verb === "upgrade" && !ex && !a.includes("--install") && !a.includes("-i")) { x.error(`Error: UPGRADE FAILED: "${name}" has no deployed releases`); return 1; }
      const rev = ex ? ex.revs.length + 1 : 1; const r = deploy(name, chartRef, rev, a.includes("--reuse-values") && ex ? ex.revs[ex.revs.length - 1].values : null);
      if (r.err) { x.error(r.err); return 1; }
      const R = rel[name] = ex || { name, ns, revs: [] }; R.revs.forEach(v => v.status === "deployed" && (v.status = "superseded"));
      const entry = { rev, values: r.values, chart: `${r.chart.name}-${r.chart.version}`, app: r.chart.appVersion, status: "deployed", desc: rev === 1 ? "Install complete" : "Upgrade complete", t: w.tick, objs: r.objs, chartRef: r.chartRef || chartRef };
      R.revs.push(entry); relSecret(name, entry); note(name, entry, ex ? "upgrade" : "install"); return 0;
    }
    case "rollback": {
      const [, name, to] = ops; const R = rel[name]; if (!R) { x.error(`Error: release: not found`); return 1; }
      const target = to ? R.revs.find(r => r.rev === Number(to)) : R.revs.filter(r => r.status !== "deployed").pop(); if (!target) { x.error(`Error: release has no ${to} version`); return 1; }
      const save = sets.splice(0); const r = deploy(name, target.chartRef, R.revs.length + 1, target.values); sets.push(...save); if (r.err) { x.error(r.err); return 1; }
      R.revs.forEach(v => v.status === "deployed" && (v.status = "superseded"));
      const entry = { ...target, rev: R.revs.length + 1, status: "deployed", desc: `Rollback to ${target.rev}`, t: w.tick }; R.revs.push(entry); relSecret(name, entry);
      x.print("Rollback was a success! Happy Helming!"); return 0;
    }
    case "history": { const R = rel[ops[1]]; if (!R) { x.error("Error: release: not found"); return 1; } x.print(Sim.table([["REVISION", "UPDATED", "STATUS", "CHART", "APP VERSION", "DESCRIPTION"], ...R.revs.map(r => [r.rev, Sim.fmtDate(SIM_BASE + r.t * SIM_TICK_MS), r.status, r.chart, r.app || "", r.desc])])); return 0; }
    case "list": case "ls": x.print(Sim.table([["NAME", "NAMESPACE", "REVISION", "UPDATED", "STATUS", "CHART", "APP VERSION"], ...Object.values(rel).filter(R => a.includes("-A") || R.ns === ns).map(R => { const r = R.revs[R.revs.length - 1]; return [R.name, R.ns, r.rev, Sim.fmtDate(SIM_BASE + r.t * SIM_TICK_MS), r.status, r.chart, r.app || ""]; })])); return 0;
    case "status": { const R = rel[ops[1]]; if (!R) { x.error("Error: release: not found"); return 1; } note(R.name, R.revs[R.revs.length - 1], "status"); return 0; }
    case "get": { const R = rel[ops[2]]; if (!R) return 1; x.print("USER-SUPPLIED VALUES:\n" + Parse.toYaml(R.revs[R.revs.length - 1].values)); return 0; }
    case "uninstall": case "delete": { const R = rel[ops[1]]; if (!R) { x.error(`Error: uninstall: Release not loaded: ${ops[1]}: release: not found`); return 1; } for (const o of R.revs[R.revs.length - 1].objs) { const [kind, n] = o.split("/"); const obj = K.get(c, kind, R.ns, n); if (obj) Sim.cmds.kubectl(Sim.ctx(w, x.f), ["delete", kind.toLowerCase(), n, "-n", R.ns]); } Object.values(c.objs).filter(z => z.kind === "Secret" && (z.metadata.labels || {}).owner === "helm" && z.metadata.labels.name === R.name).forEach(z => K.del(c, z)); delete rel[ops[1]]; x.print(`release "${ops[1]}" uninstalled`); return 0; }
    case "template": { const dir = Sim.resolvePath(x.f, ops[2] || "."); const vals = Parse.yaml(FS.read(x.h, dir + "/values.yaml") || "").value || {}; sets.forEach(s => { const i = s.indexOf("="); K.setVal(vals, s.slice(0, i), s.slice(i + 1)); }); const R = K.helmRender(x, dir, ops[1], vals); if (R.err) { x.error(R.err); return 1; } x.print(R.docs.map(d => "---\n" + Parse.toYaml(d)).join("\n")); return 0; }
    default: x.print("The Kubernetes package manager\n\nUsage:\n  helm install|upgrade|rollback|history|list|uninstall|template|repo"); return verb ? 1 : 0;
  }
};

/* ---------- Argo CD (GitOps controller) ---------- */
K.argoInstalled = c => K.list(c, "Deployment", "argocd").some(d => d.metadata.name === "argocd-application-controller" && d.status && d.status.readyReplicas > 0);
K.argo = (w, c) => {
  if (w.tick % 3 || !K.argoInstalled(c)) return;
  for (const app of K.list(c, "Application", "argocd")) {
    const src = (app.spec || {}).source || {}, dest = (app.spec || {}).destination || {}; const gh = w.gh;
    app.status = app.status || {};
    if (!gh || !/github\.com\/you\/catshop/.test(src.repoURL || "")) { app.status.sync = { status: "Unknown" }; app.status.health = { status: "Missing" }; app.status.conditions = [{ type: "ComparisonError", message: `repository not found: ${src.repoURL}` }]; continue; }
    const sha = gh.branches[src.targetRevision === "HEAD" || !src.targetRevision ? "main" : src.targetRevision]; const files = Sim.git.snap(gh.commits, sha);
    const pre = (src.path || ".").replace(/^\.\/?|\/$/g, ""); const docs = [];
    for (const [p, t] of Object.entries(files)) if ((pre ? p.startsWith(pre + "/") : !p.includes("/")) && /\.ya?ml$/.test(p) && !p.slice(pre ? pre.length + 1 : 0).includes("/")) { const y = Parse.yaml(t); if (y.ok) y.docs.forEach(d => d && d.kind && docs.push(d)); }
    const ns = dest.namespace || "default";
    const diff = docs.filter(d => { const cur = K.get(c, d.kind, d.metadata.namespace || ns, d.metadata.name); if (!cur) return true; const want = JSON.parse(JSON.stringify(d.spec || d.data || {})); if (d.kind === "Deployment") want.replicas = want.replicas ?? 1; const have = d.kind === "Deployment" ? { ...cur.spec, template: { ...cur.spec.template, spec: { ...cur.spec.template.spec, containers: cur.spec.template.spec.containers.map(z => { const o = { ...z }; if (!(d.spec.template.spec.containers.find(q => q.name === z.name) || {}).imagePullPolicy) delete o.imagePullPolicy; return o; }) } } } : cur.spec || cur.data || {}; const pick = (wn, hv) => wn && typeof wn === "object" && !Array.isArray(wn) ? Object.keys(wn).every(k => pick(wn[k], hv && hv[k])) : JSON.stringify(wn) === JSON.stringify(hv); return !pick(want, have); });
    app.status.sync = { status: diff.length ? "OutOfSync" : "Synced", revision: sha };
    const auto = app.spec.syncPolicy && app.spec.syncPolicy.automated;
    if (diff.length && (auto || app.syncRequested)) {
      if (!K.get(c, "Namespace", "", ns) && app.spec.syncPolicy && (app.spec.syncPolicy.syncOptions || []).includes("CreateNamespace=true")) K.applyObj(w, c, { apiVersion: "v1", kind: "Namespace", metadata: { name: ns } });
      for (const d of diff) K.applyObj(w, c, d, d.metadata.namespace || ns, { owner: { argo: `${app.metadata.name}:${d.kind}/${d.metadata.name}` } });
      app.status.sync = { status: "Synced", revision: sha }; app.status.operationState = { phase: "Succeeded", message: "successfully synced (all tasks run)", finishedAt: w.tick, revision: sha };
      (app.status.history = app.status.history || []).push({ revision: sha, t: w.tick }); app.syncRequested = false;
    }
    const deps = docs.filter(d => d.kind === "Deployment").map(d => K.get(c, "Deployment", d.metadata.namespace || ns, d.metadata.name)).filter(Boolean);
    app.status.health = { status: deps.every(d => d.status && d.status.readyReplicas === d.spec.replicas && d.status.updatedReplicas === d.spec.replicas) ? "Healthy" : "Progressing" };
  }
};
Sim.cmds.argocd = (x, a) => {
  const w = x.w; const c = K.cur(w); const [f, ops] = flags(a, "username: password: repo: path: dest-server: dest-namespace: sync-policy: revision:"); const [grp, verb, name] = ops;
  if (!c || !K.argoInstalled(c)) { x.error(`FATA[0000] dial tcp 127.0.0.1:8080: connect: connection refused\n${C.dim("(install Argo CD in the cluster and port-forward argocd-server first)")}`); return 20; }
  if (grp === "login") { if (f.password !== c.argoPw) { x.error("FATA[0001] rpc error: code = Unauthenticated desc = Invalid username or password"); return 20; } w.argoLoggedIn = true; x.print(`'admin:login' logged in successfully\nContext '${ops[1]}' updated`); return 0; }
  if (grp === "version") { x.print("argocd: v2.13.1+af54ef8\nargocd-server: v2.13.1+af54ef8"); return 0; }
  if (!w.argoLoggedIn) { x.error("FATA[0000] Argo CD server address unspecified\n" + C.dim("(log in: argocd login localhost:8080 --username admin --password <password> --insecure)")); return 20; }
  if (grp === "app") {
    const apps = K.list(c, "Application", "argocd");
    if (verb === "list") { x.print(Sim.table([["NAME", "CLUSTER", "NAMESPACE", "PROJECT", "STATUS", "HEALTH", "SYNCPOLICY", "REPO", "PATH", "TARGET"], ...apps.map(o => [`argocd/${o.metadata.name}`, "https://kubernetes.default.svc", o.spec.destination.namespace, "default", ((o.status || {}).sync || {}).status || "Unknown", ((o.status || {}).health || {}).status || "Missing", o.spec.syncPolicy && o.spec.syncPolicy.automated ? "Auto" : "Manual", o.spec.source.repoURL, o.spec.source.path, o.spec.source.targetRevision || "HEAD"])])); return 0; }
    if (verb === "create") { const r = K.applyObj(w, c, { apiVersion: "argoproj.io/v1alpha1", kind: "Application", metadata: { name, namespace: "argocd" }, spec: { project: "default", source: { repoURL: f.repo, path: f.path, targetRevision: f.revision || "HEAD" }, destination: { server: f["dest-server"], namespace: f["dest-namespace"] }, syncPolicy: f["sync-policy"] === "automated" || f["sync-policy"] === "auto" ? { automated: { prune: a.includes("--auto-prune"), selfHeal: a.includes("--self-heal") } } : {} } }, "argocd"); x.print(`application '${name}' created`); return r.err ? 1 : 0; }
    const app = apps.find(o => o.metadata.name === name); if (!app) { x.error(`FATA[0000] rpc error: code = NotFound desc = applications.argoproj.io "${name}" not found`); return 20; }
    if (verb === "get") { const s = app.status || {}; x.print(`Name:               argocd/${name}\nProject:            default\nServer:             https://kubernetes.default.svc\nNamespace:          ${app.spec.destination.namespace}\nRepo:               ${app.spec.source.repoURL}\nTarget:             ${app.spec.source.targetRevision || "HEAD"}\nPath:               ${app.spec.source.path}\nSyncWindow:         Sync Allowed\nSync Policy:        ${app.spec.syncPolicy && app.spec.syncPolicy.automated ? "Automated" : "Manual"}\nSync Status:        ${(s.sync || {}).status || "Unknown"} to ${app.spec.source.targetRevision || "HEAD"} (${((s.sync || {}).revision || "").slice(0, 7)})\nHealth Status:      ${(s.health || {}).status || "Missing"}`); return 0; }
    if (verb === "sync") { app.syncRequested = true; for (let i = 0; i < 4; i++) Sim.tick(w, 1); x.print(`Operation:          Sync\nSync Revision:      ${((app.status || {}).sync || {}).revision || ""}\nPhase:              Succeeded\nMessage:            successfully synced (all tasks run)`); return 0; }
    if (verb === "history") { (app.status.history || []).forEach((h0, i) => x.print(`${i}  ${Sim.fmtDate(SIM_BASE + h0.t * SIM_TICK_MS)}  ${h0.revision.slice(0, 7)}`)); return 0; }
  }
  x.print("argocd controls an Argo CD server\n\nUsage:\n  argocd login SERVER\n  argocd app list|get|sync|create|history"); return 1;
};
Sim.pkgs.argocd = { v: "2.13.1", size: "160 MB" };
// EKS via eksctl (real CLI syntax)
Sim.cmds.eksctl = (x, a) => {
  const w = x.w; AWS.ensure(w); const [f, ops] = flags(a, "name: region: nodes: node-type: cluster:"); const [verb, what] = ops; const name = f.name || f.cluster || "catshop";
  const me = AWS.whoami(w, x); if (me.err) { x.error("Error: checking AWS STS access – cannot get role ARN for current session: " + me.msg); return 1; }
  if (verb === "create" && what === "cluster") {
    if (K.ensure(w).clusters[name]) { x.error(`Error: creating CloudFormation stack "eksctl-${name}-cluster": AlreadyExistsException: Stack [eksctl-${name}-cluster] already exists`); return 1; }
    x.slow(); const n = Number(f.nodes || 2);
    x.print([`${Sim.iso(Sim.now(w))} [ℹ]  eksctl version 0.197.0`, `[ℹ]  using region ${f.region || REGION}`, `[ℹ]  subnets for ${REGION}a - public:192.168.0.0/19 private:192.168.96.0/19`, `[ℹ]  nodegroup "ng-1" will use "" [AmazonLinux2023/1.31]`, `[ℹ]  creating EKS cluster "${name}" in "${REGION}" region with managed nodes`, `[ℹ]  building cluster stack "eksctl-${name}-cluster"`, `[ℹ]  waiting for CloudFormation stack "eksctl-${name}-cluster"`, `[ℹ]  (this takes ~15 minutes in real life; the simulator is quicker)`, `[ℹ]  building managed nodegroup stack "eksctl-${name}-nodegroup-ng-1"`, `[ℹ]  waiting for the control plane to become ready`, `[✔]  saved kubeconfig as "/home/dev/.kube/config"`, `[ℹ]  nodegroup "ng-1" has ${n} node(s)`, `[✔]  EKS cluster "${name}" in "${REGION}" region is ready`].join("\n"));
    K.newCluster(w, name, { type: "eks", nodes: Array.from({ length: n }, () => ({ role: "worker" })) }); Sim.tick(w, 6); return 0;
  }
  if (verb === "delete" && what === "cluster") { const k = K.ensure(w); if (!k.clusters[name]) { x.error(`Error: unable to describe cluster control plane: ResourceNotFoundException: No cluster found for name: ${name}.`); return 1; } x.slow(); delete k.clusters[name]; for (const [ctx, cl] of Object.entries(k.contexts)) if (cl === name) { delete k.contexts[ctx]; if (k.ctx === ctx) k.ctx = Object.keys(k.contexts)[0] || null; } x.print(`[ℹ]  deleting EKS cluster "${name}"\n[ℹ]  will delete stack "eksctl-${name}-nodegroup-ng-1"\n[ℹ]  will delete stack "eksctl-${name}-cluster"\n[✔]  all cluster resources were deleted`); return 0; }
  if (verb === "get" && (what === "cluster" || what === "clusters")) { x.print(Sim.table([["NAME", "REGION", "EKSCTL CREATED"], ...Object.values(K.ensure(w).clusters).filter(c => c.type === "eks").map(c => [c.name, REGION, "True"])])); return 0; }
  x.print("The official CLI for Amazon EKS\n\nUsage: eksctl create|delete|get cluster --name NAME [--nodes N]"); return 1;
};
Sim.pkgs.eksctl = { v: "0.197.0", size: "40 MB" };
Sim.needPkg.eksctl = "eksctl";
Sim.awsExtra = Object.assign(Sim.awsExtra || {}, {
  "eks update-kubeconfig": (x, f) => { const name = f.name; const c = K.ensure(x.w).clusters[name]; if (!c || c.type !== "eks") Sim.die(254, `\nAn error occurred (ResourceNotFoundException) when calling the DescribeCluster operation: No cluster found for name: ${name}.`); const ctx = `arn:aws:eks:${REGION}:${ACCOUNT}:cluster/${name}`; K.ensure(x.w).contexts[ctx] = name; K.ensure(x.w).ctx = ctx; x.print(`Added new context ${ctx} to /home/dev/.kube/config`); return 0; },
  "eks list-clusters": (x, f) => AWS.out(x, { clusters: Object.values(K.ensure(x.w).clusters).filter(c => c.type === "eks").map(c => c.name) }, f)
});
