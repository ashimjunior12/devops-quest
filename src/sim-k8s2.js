/* ===================== Academy simulator: Kubernetes, deeper =====================
   Resource requests (the scheduler refuses pods that don't fit: Insufficient cpu/memory) and memory limits
   (OOMKilled, exit code 137), kubectl top with real numbers, kubectl run, load-generator pods, the
   HorizontalPodAutoscaler (with metrics-server and the "missing request for cpu" trap), StatefulSets with
   stable names and volumeClaimTemplates, PersistentVolumeClaims bound by kind's local-path provisioner,
   and Redis pods whose data lives on the volume. */
Object.assign(K.api, { HorizontalPodAutoscaler: "autoscaling/v2", StatefulSet: "apps/v1", PersistentVolumeClaim: "v1", PersistentVolume: "v1", StorageClass: "storage.k8s.io/v1" });
Object.assign(K.kinds, { hpa: "HorizontalPodAutoscaler", horizontalpodautoscaler: "HorizontalPodAutoscaler", horizontalpodautoscalers: "HorizontalPodAutoscaler", sts: "StatefulSet", statefulset: "StatefulSet", statefulsets: "StatefulSet", pvc: "PersistentVolumeClaim", persistentvolumeclaim: "PersistentVolumeClaim", persistentvolumeclaims: "PersistentVolumeClaim", pv: "PersistentVolume", persistentvolume: "PersistentVolume", persistentvolumes: "PersistentVolume", sc: "StorageClass", storageclass: "StorageClass", storageclasses: "StorageClass" });

/* ---------- quantities ---------- */
K.cpu = v => v == null || v === "" ? 0 : /m$/.test(String(v)) ? parseFloat(v) / 1000 : parseFloat(v) || 0;
K.memMi = v => { if (v == null || v === "") return 0; const m = String(v).match(/^([\d.]+)\s*(Ki|Mi|Gi|Ti|k|K|M|G|T)?$/); if (!m) return 0; return Number(m[1]) * ({ undefined: 1 / 1048576, Ki: 1 / 1024, k: 1 / 1024 * 1.024, K: 1 / 1024 * 1.024, Mi: 1, M: 0.9537, Gi: 1024, G: 953.7, Ti: 1048576, T: 953674 }[m[2]]); };
K.res = p => { const r = ((p.spec.containers || [])[0] || {}).resources || {}; const rq = r.requests || {}, lm = r.limits || {}; return { cpu: K.cpu(rq.cpu ?? lm.cpu), mem: K.memMi(rq.memory ?? lm.memory), limCpu: K.cpu(lm.cpu), limMem: K.memMi(lm.memory) }; };
K.cap = n => n.cap || { cpu: 4, mem: 7820 };
K.fmtCpu = c => c >= 1 && Number.isInteger(c) ? String(c) : Math.round(c * 1000) + "m";

/* ---------- validation for the new kinds ---------- */
{
  const v0 = K.validate;
  K.validate = (o, file) => {
    if (o && o.kind === "HorizontalPodAutoscaler" && /^autoscaling\//.test(o.apiVersion || "")) o = { ...o, apiVersion: "autoscaling/v2" };
    const e = v0(o, file); if (e) return e;
    if (o.kind === "StatefulSet") {
      const s = o.spec || {}; const ml = s.selector && s.selector.matchLabels, tl = s.template && s.template.metadata && s.template.metadata.labels;
      if (!s.template || !(s.template.spec || {}).containers) return `error: error validating "${file}": error validating data: ValidationError(StatefulSet.spec.template.spec): missing required field "containers" in io.k8s.api.core.v1.PodSpec`;
      if (!ml) return `The StatefulSet "${o.metadata.name}" is invalid: spec.selector: Required value`;
      if (!K.match(ml, tl)) return `The StatefulSet "${o.metadata.name}" is invalid: spec.template.metadata.labels: Invalid value: ${JSON.stringify(tl || {})}: \`selector\` does not match template \`labels\``;
      for (const v of s.volumeClaimTemplates || []) if (!(((v.spec || {}).resources || {}).requests || {}).storage) return `The StatefulSet "${o.metadata.name}" is invalid: spec.volumeClaimTemplates[0].spec.resources[storage]: Required value`;
      const vols = new Set([...(s.template.spec.volumes || []).map(v => v.name), ...(s.volumeClaimTemplates || []).map(v => v.metadata.name)]);
      for (const m of (s.template.spec.containers[0].volumeMounts || [])) if (!vols.has(m.name)) return `The StatefulSet "${o.metadata.name}" is invalid: spec.template.spec.containers[0].volumeMounts[0].name: Not found: "${m.name}"`;
    }
    if (o.kind === "PersistentVolumeClaim" && !((((o.spec || {}).resources || {}).requests || {}).storage)) return `The PersistentVolumeClaim "${o.metadata.name}" is invalid: spec.resources[storage]: Required value`;
    if (o.kind === "HorizontalPodAutoscaler") { const s = o.spec || {}; if (!s.scaleTargetRef || !s.maxReplicas) return `The HorizontalPodAutoscaler "${o.metadata.name}" is invalid: spec.maxReplicas: Required value`; }
    return null;
  };
  const a0 = K.applyObj;
  K.applyObj = (w, c, o, nsDefault, opts = {}) => {
    if (o && o.kind === "HorizontalPodAutoscaler") o = { ...o, apiVersion: "autoscaling/v2" };
    const r = a0(w, c, o, nsDefault, opts);
    const res = { StatefulSet: "statefulset.apps", HorizontalPodAutoscaler: "horizontalpodautoscaler.autoscaling", PersistentVolumeClaim: "persistentvolumeclaim" }[o.kind];
    if (res && r.out) r.out = r.out.replace(/^[\w.]+\//, res + "/");
    const cur = o.metadata && K.get(c, o.kind, o.kind === "Namespace" ? "" : (o.metadata.namespace || nsDefault || "default"), o.metadata.name);
    if (cur && o.kind === "PersistentVolumeClaim" && !cur.status) cur.status = { phase: "Pending" };
    if (cur && o.kind === "StatefulSet") { cur.spec.replicas = cur.spec.replicas ?? 1; cur.status = cur.status || { replicas: 0, readyReplicas: 0 }; }
    if (cur && o.kind === "HorizontalPodAutoscaler") cur.status = cur.status || { currentReplicas: 0, desiredReplicas: 0 };
    return r;
  };
}

/* ---------- volumes: PVCs bound by kind's local-path provisioner ---------- */
K.vol = (c, ns, claim) => { c.vols = c.vols || {}; const k = ns + "/" + claim; return (c.vols[k] = c.vols[k] || { redis: {} }); };
K.bindClaims = (w, c, p) => {
  for (const v of p.spec.volumes || []) {
    const cl = v.persistentVolumeClaim && v.persistentVolumeClaim.claimName; if (!cl) continue;
    const pvc = K.get(c, "PersistentVolumeClaim", p.metadata.namespace, cl);
    if (!pvc) { if (!(p.status.lastPvcErr > w.tick - 15)) { p.status.lastPvcErr = w.tick; K.event(w, c, p, "Warning", "FailedScheduling", `0/${c.nodes.length} nodes are available: persistentvolumeclaim "${cl}" not found. preemption: 0/${c.nodes.length} nodes are available: ${c.nodes.length} Preemption is not helpful for scheduling.`); } return false; }
    if (!pvc.status || pvc.status.phase !== "Bound") {
      const size = pvc.spec.resources.requests.storage; const pvName = `pvc-${Sim.hex(w, 8)}-${Sim.hex(w, 4)}-${Sim.hex(w, 4)}`;
      K.put(c, { apiVersion: "v1", kind: "PersistentVolume", metadata: { name: pvName, creationTimestamp: w.tick, annotations: { "pv.kubernetes.io/provisioned-by": "rancher.io/local-path" } }, spec: { capacity: { storage: size }, accessModes: pvc.spec.accessModes || ["ReadWriteOnce"], persistentVolumeReclaimPolicy: "Delete", storageClassName: pvc.spec.storageClassName || "standard", claimRef: { namespace: pvc.metadata.namespace, name: pvc.metadata.name }, hostPath: { path: `/var/local-path-provisioner/${pvName}_${pvc.metadata.namespace}_${pvc.metadata.name}` } }, status: { phase: "Bound" } });
      pvc.spec.volumeName = pvName; pvc.spec.storageClassName = pvc.spec.storageClassName || "standard"; pvc.status = { phase: "Bound", capacity: { storage: size }, accessModes: pvc.spec.accessModes || ["ReadWriteOnce"] };
      K.event(w, c, pvc, "Normal", "ProvisioningSucceeded", `Successfully provisioned volume ${pvName}`);
    }
  }
  return true;
};
K.mountedVol = (c, p, path) => { const ct = (p.spec.containers || [])[0] || {}; const m = (ct.volumeMounts || []).find(x => x.mountPath === path); if (!m) return null; const v = (p.spec.volumes || []).find(x => x.name === m.name); return v && v.persistentVolumeClaim ? K.vol(c, p.metadata.namespace, v.persistentVolumeClaim.claimName) : null; };

/* ---------- the scheduler with requests, special pods, and memory limits ---------- */
K.loadTarget = p => { const ct = (p.spec.containers || [])[0] || {}; const s = [...(ct.command || []), ...(ct.args || [])].join(" "); if (!/\bwhile\b/.test(s) || !/\b(wget|curl)\b/.test(s)) return null; const m = s.match(/https?:\/\/([\w-]+)(?:\.([\w-]+))?/); return m ? { svc: m[1], ns: m[2] && m[2] !== "svc" ? m[2] : p.metadata.namespace } : null; };
{
  const kl0 = K.kubelet;
  const assign = (w, c, p, n) => { p.spec.nodeName = n.name; p.status.podIP = `10.244.${c.nodes.indexOf(n)}.${c.ipNext++ % 250 + 2}`; p.status.reason = "ContainerCreating"; p.status.since = w.tick; K.event(w, c, p, "Normal", "Scheduled", `Successfully assigned ${p.metadata.namespace}/${p.metadata.name} to ${n.name}`); };
  const start = (w, c, p, proc, msg) => { const st = p.status, ct = p.spec.containers[0]; st.proc = proc; st.phase = "Running"; st.reason = "Running"; st.started = w.tick; st.ready = true; st.image = ct.image; if (msg) st.logs.push(...[].concat(msg)); K.event(w, c, p, "Normal", "Pulled", `Container image "${ct.image}" already present on machine`); K.event(w, c, p, "Normal", "Started", `Started container ${ct.name}`); };
  K.kubelet = (w, c, p) => {
    const st = p.status, ct = (p.spec.containers || [])[0]; if (!ct || p.deleting) return;
    // scheduling: pods with requests must fit a node; pods with PVCs need them bound
    if (!p.spec.nodeName) {
      if ((p.spec.volumes || []).some(v => v.persistentVolumeClaim) && !K.bindClaims(w, c, p)) { st.phase = "Pending"; st.reason = "Pending"; return; }
      const rq = K.res(p);
      if (rq.cpu || rq.mem) {
        const nodes = c.nodes.filter(n => n.ready && (n.role !== "control-plane" || c.nodes.length === 1));
        const used = n => K.list(c, "Pod", "*").filter(q => q.spec.nodeName === n.name && !q.deleting).reduce((t, q) => { const r = K.res(q); return { cpu: t.cpu + r.cpu, mem: t.mem + r.mem }; }, { cpu: 0, mem: 0 });
        const fit = nodes.map(n => ({ n, u: used(n) })).filter(({ n, u }) => u.cpu + rq.cpu <= K.cap(n).cpu + 1e-9 && u.mem + rq.mem <= K.cap(n).mem + 1e-9).sort((a, b) => a.u.cpu - b.u.cpu)[0];
        if (!fit) {
          st.phase = "Pending"; st.reason = "Pending";
          if (!(st.lastSched > w.tick - 15)) { st.lastSched = w.tick; const N = c.nodes.length; const cpuShort = nodes.filter(n => used(n).cpu + rq.cpu > K.cap(n).cpu).length, memShort = nodes.filter(n => used(n).mem + rq.mem > K.cap(n).mem).length; const cp = c.nodes.filter(n => n.role === "control-plane").length && N > 1 ? 1 : 0; const why = [cp ? `${cp} node(s) had untolerated taint {node-role.kubernetes.io/control-plane: }` : null, cpuShort ? `${cpuShort} Insufficient cpu` : null, memShort ? `${memShort} Insufficient memory` : null].filter(Boolean).join(", "); K.event(w, c, p, "Warning", "FailedScheduling", `0/${N} nodes are available: ${why}. preemption: 0/${N} nodes are available: ${N} No preemption victims found for incoming pod.`); }
          return;
        }
        assign(w, c, p, fit.n); return;
      }
    }
    // load generators (the classic busybox wget loop) and Redis run without an app image
    if (p.spec.nodeName && st.phase !== "Running" && !(st.wait && w.tick < st.wait)) {
      const lt = K.loadTarget(p);
      if (lt) { start(w, c, p, { kind: "loadgen", listen: [], target: lt }, ["OK!OK!OK!OK!OK!OK!OK!OK!OK!OK!OK!OK!OK!OK!"]); return; }
      const im = K.image(w, c, ct.image, [true]);
      if (im.img && im.img.kind === "redis") { const vol = K.mountedVol(c, p, "/data"); start(w, c, p, { kind: "redis", listen: [{ port: 6379, addr: "0.0.0.0" }], store: vol ? vol.redis : {}, persisted: !!vol }, ["1:C * oO0OoO0OoO0Oo Redis is starting oO0OoO0OoO0Oo", vol ? "1:M * DB loaded from disk: 0.000 seconds" : "1:M * Server initialized", "1:M * Ready to accept connections tcp"]); return; }
    }
    if (st.proc && (st.proc.kind === "loadgen" || st.proc.kind === "redis")) return;
    kl0(w, c, p);
    // memory limits: a container that needs more than its limit is OOMKilled (exit code 137)
    if (st.phase === "Running" && st.proc && st.proc.kind === "app") {
      const im = K.image(w, c, ct.image, [true]).img || {}; const need = (im.app && im.app.memMb) || 0; st.memMi = need || st.memMi;
      const lim = K.res(p).limMem;
      if (need && lim && need > lim && w.tick - st.started >= 4) {
        st.lastTerm = { reason: "OOMKilled", exitCode: 137, t: w.tick };
        K.event(w, c, p, "Warning", "BackOff", `Back-off restarting failed container ${ct.name} in pod ${p.metadata.name}_${p.metadata.namespace}(${p.metadata.uid})`);
        K.crash(w, c, p, [...st.logs.slice(-3), Sim.apps.logLine("info", "resizing 2400x1800 product photo", { worker: 1 })]);
        st.reason = st.restarts > 1 ? "CrashLoopBackOff" : "OOMKilled";
      }
    }
  };
  // a fresh container start clears the "last state" only on the next crash; describe shows it meanwhile
}

/* ---------- StatefulSets: stable names, ordered start, a PVC per pod ---------- */
K.stsTick = (w, c) => {
  for (const s of K.list(c, "StatefulSet", "*")) {
    const ns = s.metadata.namespace, n = s.spec.replicas ?? 1, name = s.metadata.name;
    const pods = K.list(c, "Pod", ns).filter(p => p.metadata.ownerReferences && p.metadata.ownerReferences[0].kind === "StatefulSet" && p.metadata.ownerReferences[0].name === name);
    for (let i = 0; i < n; i++) {
      const pn = `${name}-${i}`; if (pods.some(p => p.metadata.name === pn && !p.deleting)) continue;
      if (K.get(c, "Pod", ns, pn)) continue;
      const prevReady = Array.from({ length: i }, (_, j) => K.get(c, "Pod", ns, `${name}-${j}`)).every(p => p && K.ready(p));
      if (!prevReady && (s.spec.podManagementPolicy || "OrderedReady") === "OrderedReady") break;
      const tpl = JSON.parse(JSON.stringify(s.spec.template)); tpl.metadata.labels = { ...(tpl.metadata.labels || {}), "statefulset.kubernetes.io/pod-name": pn, "apps.kubernetes.io/pod-index": String(i) };
      tpl.spec.volumes = tpl.spec.volumes || [];
      for (const v of s.spec.volumeClaimTemplates || []) {
        const claim = `${v.metadata.name}-${pn}`;
        if (!K.get(c, "PersistentVolumeClaim", ns, claim)) { K.put(c, { apiVersion: "v1", kind: "PersistentVolumeClaim", metadata: { name: claim, namespace: ns, labels: { ...(s.spec.selector.matchLabels || {}) }, creationTimestamp: w.tick, uid: Sim.hex(w, 8) }, spec: JSON.parse(JSON.stringify(v.spec)), status: { phase: "Pending" } }); K.event(w, c, s, "Normal", "SuccessfulCreate", `create Claim ${claim} Pod ${pn} in StatefulSet ${name} success`); }
        tpl.spec.volumes = tpl.spec.volumes.filter(x => x.name !== v.metadata.name).concat([{ name: v.metadata.name, persistentVolumeClaim: { claimName: claim } }]);
      }
      tpl.spec.hostname = pn; if (s.spec.serviceName) tpl.spec.subdomain = s.spec.serviceName;
      K.newPod(w, c, tpl, ns, pn, { kind: "StatefulSet", name }); K.event(w, c, s, "Normal", "SuccessfulCreate", `create Pod ${pn} in StatefulSet ${name} successful`);
      break;
    }
    for (const p of pods) { const idx = Number(p.metadata.name.slice(name.length + 1)); if (idx >= n) { K.del(c, p); K.event(w, c, s, "Normal", "SuccessfulDelete", `delete Pod ${p.metadata.name} in StatefulSet ${name} successful`); } }
    const now = K.list(c, "Pod", ns).filter(p => p.metadata.ownerReferences && p.metadata.ownerReferences[0].kind === "StatefulSet" && p.metadata.ownerReferences[0].name === name);
    s.status = { replicas: now.length, readyReplicas: now.filter(K.ready).length, currentReplicas: now.length };
  }
};

/* ---------- metrics: CPU per pod from the load hitting its Service ---------- */
K.ownerDeploy = (c, p) => { const o = p.metadata.ownerReferences && p.metadata.ownerReferences[0]; if (!o || o.kind !== "ReplicaSet") return null; const rs = K.get(c, "ReplicaSet", p.metadata.namespace, o.name); const d = rs && rs.metadata.ownerReferences && rs.metadata.ownerReferences[0]; return d ? K.get(c, "Deployment", p.metadata.namespace, d.name) : null; };
K.loadOn = (c, d) => K.list(c, "Pod", "*").filter(p => K.ready(p) && p.status.proc && p.status.proc.kind === "loadgen").filter(p => { const t = p.status.proc.target; const s = K.get(c, "Service", t.ns, t.svc); return s && s.metadata.namespace === d.metadata.namespace && s.spec.selector && K.match(s.spec.selector, d.spec.template.metadata.labels); }).length;
K.podCpu = (c, p) => {
  if (!K.ready(p)) return 0; const pr = p.status.proc || {};
  if (pr.kind === "loadgen") return 0.012; if (pr.kind === "redis") return 0.004;
  const d = K.ownerDeploy(c, p); if (!d) return 0.003;
  const pods = K.list(c, "Pod", d.metadata.namespace).filter(q => K.match(d.spec.selector.matchLabels, q.metadata.labels) && K.ready(q)).length || 1;
  return 0.004 + K.loadOn(c, d) * 0.48 / pods;
};
K.podMem = (c, p) => { const pr = p.status.proc || {}; if (p.status.memMi) return p.status.memMi; return pr.kind === "loadgen" ? 1 : pr.kind === "redis" ? 3 : 38 + (parseInt(Sim.hash(p.metadata.name).slice(0, 2), 16) % 9); };

/* ---------- the HorizontalPodAutoscaler ---------- */
K.hpaTarget = hpa => { const m = ((hpa.spec.metrics || [])[0] || {}).resource; return m ? (m.target || {}).averageUtilization : hpa.spec.targetCPUUtilizationPercentage || 80; };
K.hpaTick = (w, c, hpa) => {
  const st = hpa.status = hpa.status || {}; if (st.last != null && w.tick - st.last < 8) return; st.last = w.tick;
  const ns = hpa.metadata.namespace, ref = hpa.spec.scaleTargetRef || {}; const d = K.get(c, ref.kind || "Deployment", ns, ref.name);
  const warn = (reason, msg) => { st.util = null; if (st.lastWarn !== msg || w.tick - (st.lastWarnT || -999) > 60) { st.lastWarn = msg; st.lastWarnT = w.tick; K.event(w, c, hpa, "Warning", reason, msg); } };
  if (!d) return warn("FailedGetScale", `deployments/scale.apps "${ref.name}" not found`);
  const pods = K.list(c, "Pod", ns).filter(p => K.match(d.spec.selector.matchLabels, p.metadata.labels) && K.ready(p));
  st.currentReplicas = pods.length;
  if (!c.metrics) return warn("FailedGetResourceMetric", "failed to get cpu utilization: unable to get metrics for resource cpu: unable to fetch metrics from resource metrics API: the server could not find the requested resource (get pods.metrics.k8s.io)");
  const req = K.cpu((((d.spec.template.spec.containers[0] || {}).resources || {}).requests || {}).cpu);
  if (!req) return warn("FailedGetResourceMetric", `failed to get cpu utilization: missing request for cpu in container ${(d.spec.template.spec.containers[0] || {}).name} of Pod ${(pods[0] || { metadata: { name: d.metadata.name } }).metadata.name}`);
  if (!pods.length) return;
  const util = Math.round(pods.reduce((t, p) => t + K.podCpu(c, p), 0) / pods.length / req * 100); st.util = util;
  const target = K.hpaTarget(hpa), cur = d.spec.replicas ?? 1, min = hpa.spec.minReplicas ?? 1, max = hpa.spec.maxReplicas;
  let desired = Math.abs(util / target - 1) <= 0.1 ? cur : Math.ceil(pods.length * util / target);
  desired = Math.max(min, Math.min(max, desired, Math.max(cur * 2, cur + 4)));
  st.recs = (st.recs || []).filter(r => w.tick - r.t <= 150); st.recs.push({ t: w.tick, n: desired });
  let next = desired; if (desired < cur) next = Math.max(...st.recs.map(r => r.n)); // scale down only after a 5-minute stabilisation window
  st.peak = Math.max(st.peak || 0, next);
  if (next !== cur) { d.spec.replicas = next; st.lastScale = w.tick; K.event(w, c, hpa, "Normal", "SuccessfulRescale", `New size: ${next}; reason: ${next > cur ? "cpu resource utilization (percentage of request) above target" : "All metrics below target"}`); }
  st.desiredReplicas = next;
};
K.gcSts = c => { for (const p of K.list(c, "Pod", "*")) { const o = p.metadata.ownerReferences && p.metadata.ownerReferences[0]; if (o && o.kind === "StatefulSet" && !K.get(c, "StatefulSet", p.metadata.namespace, o.name)) K.del(c, p); } };
Sim.tickers.push({ name: "k8s-extra", run(w) { if (!w.k8s) return; for (const c of Object.values(w.k8s.clusters)) { K.gcSts(c); K.stsTick(w, c); for (const hpa of K.list(c, "HorizontalPodAutoscaler", "*")) K.hpaTick(w, c, hpa); } } });

/* ---------- printing ---------- */
{
  const pg0 = K.printGet;
  K.printGet = (x, c, kind, list, f) => {
    const w = x.w, mine = ["HorizontalPodAutoscaler", "StatefulSet", "PersistentVolumeClaim", "PersistentVolume", "StorageClass"];
    if (kind === "Pod" && f["show-labels"] && !f.o && list.length) { x.print(Sim.table([[...(f.A ? ["NAMESPACE"] : []), "NAME", "READY", "STATUS", "RESTARTS", "AGE", "LABELS"], ...list.map(p => [...(f.A ? [p.metadata.namespace] : []), p.metadata.name, `${K.ready(p) ? 1 : 0}/1`, K.podStatus(p), p.status.restarts || 0, K.age(w, p.metadata.creationTimestamp), Object.entries(p.metadata.labels || {}).map(([k, v]) => `${k}=${v}`).join(",")])])); return; }
    if (!mine.includes(kind) || (f.o && f.o !== "wide")) return pg0(x, c, kind, list, f);
    if (kind === "StorageClass") { x.print(Sim.table([["NAME", "PROVISIONER", "RECLAIMPOLICY", "VOLUMEBINDINGMODE", "ALLOWVOLUMEEXPANSION", "AGE"], ["standard (default)", "rancher.io/local-path", "Delete", "WaitForFirstConsumer", "false", K.age(w, 0)]])); return; }
    if (!list.length) { x.print(`No resources found${f.A ? "" : ` in ${f.n || "default"} namespace`}.`); return; }
    const pre = o => (f.A ? [o.metadata.namespace || ""] : []), hdr = n => (f.A ? ["NAMESPACE"] : []).concat(n);
    const rows = {
      HorizontalPodAutoscaler: () => [hdr(["NAME", "REFERENCE", "TARGETS", "MINPODS", "MAXPODS", "REPLICAS", "AGE"]), ...list.map(o => { const d = K.get(c, o.spec.scaleTargetRef.kind || "Deployment", o.metadata.namespace, o.spec.scaleTargetRef.name); return [...pre(o), o.metadata.name, `${o.spec.scaleTargetRef.kind || "Deployment"}/${o.spec.scaleTargetRef.name}`, `cpu: ${o.status && o.status.util != null ? o.status.util + "%" : "<unknown>"}/${K.hpaTarget(o)}%`, o.spec.minReplicas ?? 1, o.spec.maxReplicas, d ? d.spec.replicas : 0, K.age(w, o.metadata.creationTimestamp)]; })],
      StatefulSet: () => [hdr(["NAME", "READY", "AGE"]), ...list.map(o => [...pre(o), o.metadata.name, `${(o.status || {}).readyReplicas || 0}/${o.spec.replicas ?? 1}`, K.age(w, o.metadata.creationTimestamp)])],
      PersistentVolumeClaim: () => [hdr(["NAME", "STATUS", "VOLUME", "CAPACITY", "ACCESS MODES", "STORAGECLASS", "VOLUMEATTRIBUTESCLASS", "AGE"]), ...list.map(o => [...pre(o), o.metadata.name, (o.status || {}).phase || "Pending", o.spec.volumeName || "", ((o.status || {}).capacity || {}).storage || "", (o.status || {}).phase === "Bound" ? "RWO" : "", o.spec.storageClassName || "standard", "<unset>", K.age(w, o.metadata.creationTimestamp)])],
      PersistentVolume: () => [["NAME", "CAPACITY", "ACCESS MODES", "RECLAIM POLICY", "STATUS", "CLAIM", "STORAGECLASS", "AGE"], ...list.map(o => [o.metadata.name, o.spec.capacity.storage, "RWO", o.spec.persistentVolumeReclaimPolicy, "Bound", `${o.spec.claimRef.namespace}/${o.spec.claimRef.name}`, o.spec.storageClassName, K.age(w, o.metadata.creationTimestamp)])]
    };
    x.print(Sim.table(rows[kind]()));
  };
  const d0 = K.describe;
  K.describe = (x, c, o) => {
    const n = x.outBuf.length; d0(x, c, o);
    if (o.kind !== "Pod" || x.outBuf.length === n) return;
    const st = o.status, r = ((o.spec.containers[0] || {}).resources) || {}; const add = [];
    if (st.lastTerm) add.push("    Last State:     Terminated", `      Reason:       ${C.red(st.lastTerm.reason)}`, `      Exit Code:    ${st.lastTerm.exitCode}`);
    if (r.limits) add.push("    Limits:", ...Object.entries(r.limits).map(([k, v]) => `      ${(k + ":").padEnd(8)} ${v}`));
    if (r.requests) add.push("    Requests:", ...Object.entries(r.requests).map(([k, v]) => `      ${(k + ":").padEnd(8)} ${v}`));
    const vols = (o.spec.volumes || []).filter(v => v.persistentVolumeClaim);
    let text = x.outBuf[n];
    if (add.length) text = text.replace(/(    Restart Count:[^\n]*\n)/, `$1${add.join("\n")}\n`);
    if (vols.length) text = text.replace(/(\nEvents:|\n\s*$|$)/, `\nVolumes:\n${vols.map(v => `  ${v.name}:\n    Type:       PersistentVolumeClaim (a reference to a PersistentVolumeClaim in the same namespace)\n    ClaimName:  ${v.persistentVolumeClaim.claimName}\n    ReadOnly:   false`).join("\n")}$1`);
    const qos = r.limits && r.requests && JSON.stringify(r.limits) === JSON.stringify(r.requests) ? "Guaranteed" : r.limits || r.requests ? "Burstable" : "BestEffort";
    text = text.replace(/(\nEvents:)/, `\nQoS Class:        ${qos}$1`);
    x.outBuf[n] = text;
  };
}

/* ---------- kubectl: top (real numbers), run, autoscale ---------- */
{
  const kc0 = Sim.cmds.kubectl;
  Sim.cmds.kubectl = (x, a) => {
    const verb = a.find(s => !s.startsWith("-")); const c = K.cur(x.w);
    const nsOf = () => { const i = a.findIndex(s => s === "-n" || s === "--namespace"); if (i >= 0) return a[i + 1]; const e = a.find(s => s.startsWith("--namespace=")); return e ? e.split("=")[1] : "default"; };
    if (c && verb === "set" && a.includes("resources")) {
      const i = a.indexOf("resources"); let ref = a[i + 1], name = a[i + 2]; if (ref && ref.includes("/")) [ref, name] = ref.split("/");
      const kind = K.kinds[(ref || "").toLowerCase()]; const d = kind && K.get(c, kind, nsOf(), name);
      if (!d) { x.error(`Error from server (NotFound): deployments.apps "${name}" not found`); return 1; }
      const pick = k => { const e = a.find(s => s.startsWith(`--${k}=`)); return e ? e.slice(k.length + 3) : a.includes(`--${k}`) ? a[a.indexOf(`--${k}`) + 1] : null; };
      const parse = v => Object.fromEntries(String(v).split(",").map(kv => kv.split("=")).filter(kv => kv.length === 2));
      const ct = d.spec.template.spec.containers[0]; ct.resources = ct.resources || {};
      if (pick("requests")) ct.resources.requests = { ...(ct.resources.requests || {}), ...parse(pick("requests")) };
      if (pick("limits")) ct.resources.limits = { ...(ct.resources.limits || {}), ...parse(pick("limits")) };
      d.metadata.generation = (d.metadata.generation || 1) + 1;
      x.print(`${kind === "Deployment" ? "deployment.apps" : kind.toLowerCase()}/${name} resource requirements updated`); return 0;
    }
    if (!c || !["top", "run", "autoscale"].includes(verb)) return kc0(x, a);
    const ns = nsOf();
    if (verb === "top") {
      if (!c.metrics) { x.error("error: Metrics API not available"); return 1; }
      const what = a[a.indexOf("top") + 1];
      if (/^nodes?$|^no$/.test(what)) { x.print(Sim.table([["NAME", "CPU(cores)", "CPU(%)", "MEMORY(bytes)", "MEMORY(%)"], ...c.nodes.map(n => { const ps = K.list(c, "Pod", "*").filter(p => p.spec.nodeName === n.name); const cpu = 0.09 + ps.reduce((t, p) => t + K.podCpu(c, p), 0), mem = 520 + ps.reduce((t, p) => t + K.podMem(c, p), 0); return [n.name, Math.round(cpu * 1000) + "m", Math.round(cpu / K.cap(n).cpu * 100) + "%", Math.round(mem) + "Mi", Math.round(mem / K.cap(n).mem * 100) + "%"]; })])); return 0; }
      const all = a.includes("-A") || a.includes("--all-namespaces"); const pods = K.list(c, "Pod", all ? "*" : ns).filter(p => p.status.phase === "Running");
      if (!pods.length) { x.print(`No resources found in ${ns} namespace.`); return 0; }
      x.print(Sim.table([[...(all ? ["NAMESPACE"] : []), "NAME", "CPU(cores)", "MEMORY(bytes)"], ...pods.map(p => [...(all ? [p.metadata.namespace] : []), p.metadata.name, Math.max(1, Math.round(K.podCpu(c, p) * 1000)) + "m", Math.round(K.podMem(c, p)) + "Mi"])]));
      return 0;
    }
    if (verb === "run") {
      const i = a.indexOf("run"); const name = a[i + 1]; const dd = a.indexOf("--"); const rest = dd >= 0 ? a.slice(dd + 1) : [];
      const img = (a.find(s => s.startsWith("--image=")) || "").slice(8) || (a.includes("--image") ? a[a.indexOf("--image") + 1] : "");
      if (!name || !img) { x.error("error: NAME is required for run\nSee 'kubectl run -h' for help and examples"); return 1; }
      if (K.get(c, "Pod", ns, name)) { x.error(`Error from server (AlreadyExists): pods "${name}" already exists`); return 1; }
      const isCmd = a.includes("--command");
      const ctr = { name, image: img, ...(rest.length ? (isCmd ? { command: rest } : { args: rest }) : {}) };
      const r = K.applyObj(x.w, c, { apiVersion: "v1", kind: "Pod", metadata: { name, namespace: ns, labels: { run: name } }, spec: { containers: [ctr], restartPolicy: (a.find(s => s.startsWith("--restart=")) || "--restart=Always").slice(10) } }, ns);
      if (r.err) { x.error(r.err); return 1; }
      x.print(`pod/${name} created`); return 0;
    }
    if (verb === "autoscale") {
      const i = a.indexOf("autoscale"); let ref = a[i + 1], name = a[i + 2]; if (ref && ref.includes("/")) { [ref, name] = ref.split("/"); }
      const kind = K.kinds[(ref || "").toLowerCase()]; const d = kind && K.get(c, kind, ns, name);
      if (!d) { x.error(`Error from server (NotFound): deployments.apps "${name}" not found`); return 1; }
      const val = k => { const e = a.find(s => s.startsWith(`--${k}=`)); if (e) return Number(e.split("=")[1]); const j = a.indexOf(`--${k}`); return j >= 0 ? Number(a[j + 1]) : null; };
      const max = val("max"); if (!max) { x.error("error: --max=MAXPODS is required and must be at least 1, max: 0"); return 1; }
      K.applyObj(x.w, c, { apiVersion: "autoscaling/v2", kind: "HorizontalPodAutoscaler", metadata: { name, namespace: ns }, spec: { scaleTargetRef: { apiVersion: "apps/v1", kind: "Deployment", name }, minReplicas: val("min") || 1, maxReplicas: max, metrics: [{ type: "Resource", resource: { name: "cpu", target: { type: "Utilization", averageUtilization: val("cpu-percent") || 80 } } }] } }, ns);
      x.print(`horizontalpodautoscaler.autoscaling/${name} autoscaled`); return 0;
    }
    return kc0(x, a);
  };
}
