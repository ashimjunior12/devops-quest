/* ===================== Academy simulator: security =====================
   aws iam create-access-key, git log -p / -S and git grep (secrets hide in history), and Kubernetes RBAC:
   Roles, ClusterRoles, (Cluster)RoleBindings, ServiceAccounts, kubectl auth can-i, and --as enforcement. */

/* ---------- aws iam create-access-key ---------- */
{
  const aws0 = Sim.cmds.aws;
  Sim.cmds.aws = (x, a) => {
    if (a[0] === "iam" && a[1] === "create-access-key") {
      const A = Sim.aws.ensure(x.w); const i = a.indexOf("--user-name"); const name = i >= 0 ? a[i + 1] : (a.find(s => s.startsWith("--user-name=")) || "").split("=")[1];
      const u = name && A.iam.users[name];
      if (!u) { x.error(`\nAn error occurred (NoSuchEntity) when calling the CreateAccessKey operation: The user with name ${name} cannot be found.`); return 254; }
      if (u.keys.length >= 2) { x.error("\nAn error occurred (LimitExceeded) when calling the CreateAccessKey operation: Cannot exceed quota for AccessKeysPerUser: 2"); return 254; }
      const id = "AKIASIM" + Sim.hex(x.w, 13).toUpperCase(), secret = Sim.b64(x.w, 40).replace(/[+/]/g, "x");
      u.keys.push({ id, secret, status: "Active", created: x.w.tick, lastUsed: null, lastService: null });
      x.print(JSON.stringify({ AccessKey: { UserName: name, AccessKeyId: id, Status: "Active", SecretAccessKey: secret, CreateDate: Sim.iso(Sim.now(x.w)) } }, null, 4));
      return 0;
    }
    return aws0(x, a);
  };
}

/* ---------- git: history search ---------- */
{
  const G = Sim.git, git0 = Sim.cmds.git;
  Sim.cmds.git = (x, a) => {
    const [cmd, ...r] = a; const found = cmd && G.repoAt(x.h, x.f.cwd);
    if (!found) return git0(x, a);
    const { r: repo } = found, store = repo.commits;
    const chain = () => [...G.ancestors(store, G.head(repo))].map(s => store[s]).sort((p, q) => (q.t - p.t) || (G.ancestors(store, q.sha).size - G.ancestors(store, p.sha).size) || ((q.n || 0) - (p.n || 0)));
    if (cmd === "log" && (r.includes("-p") || r.includes("--patch") || r.some(s => s.startsWith("-S") || s.startsWith("-G")))) {
      const sArg = r.find(s => s.startsWith("-S") || s.startsWith("-G")); const needle = sArg ? (sArg.length > 2 ? sArg.slice(2) : r[r.indexOf(sArg) + 1]) : null;
      const showPatch = r.includes("-p") || r.includes("--patch"), one = r.includes("--oneline");
      for (const c of chain()) {
        const before = G.snap(store, c.parent), after = c.files;
        if (needle) { const count = f => Object.values(f).reduce((t, v) => t + (String(v).split(needle).length - 1), 0); if (count(before) === count(after)) continue; }
        if (one) x.print(`${C.yellow(c.sha.slice(0, 7))} ${c.msg}`); else x.print(`${C.yellow("commit " + c.sha)}\nAuthor: ${c.author} <${c.author}@catshop.example>\nDate:   ${Sim.fmtDate(SIM_BASE + c.t * SIM_TICK_MS).replace(" UTC", " +0000")}\n\n    ${c.msg}\n`);
        if (showPatch) G.printDiff(x, before, after);
      }
      return 0;
    }
    if (cmd === "grep") {
      const [f, ops] = flags(r); const pat = ops[0]; if (!pat) { x.error("usage: git grep [<options>] <pattern> [<rev>...]"); return 129; }
      const revs = ops.slice(1); let re; try { re = new RegExp(pat, f.i ? "i" : ""); } catch (e) { re = new RegExp(pat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")); }
      const targets = revs.length ? revs.map(rv => [rv, G.resolve(repo, rv)]).filter(([, s]) => s && store[s]) : [[null, null]];
      let hit = false;
      for (const [rv, sha] of targets) {
        const files = sha ? store[sha].files : G.tree(x.h, found.dir);
        for (const [p, c] of Object.entries(files)) String(c).split("\n").forEach((ln, i) => { if (re.test(ln)) { hit = true; x.print(`${rv ? C.magenta ? rv + ":" : rv + ":" : ""}${C.cyan ? C.cyan(p) : p}${f.n ? ":" + C.green(String(i + 1)) : ""}:${ln}`); } });
      }
      return hit ? 0 : 1;
    }
    if (cmd === "rev-list" && r.includes("--all")) { const set = new Set(); for (const s of Object.values(repo.branches)) G.ancestors(store, s).forEach(v => set.add(v)); [...set].map(s => store[s]).sort((p, q) => q.t - p.t).forEach(c => x.print(c.sha)); return 0; }
    return git0(x, a);
  };
}

/* ---------- Kubernetes RBAC ---------- */
Object.assign(K.api, { Role: "rbac.authorization.k8s.io/v1", RoleBinding: "rbac.authorization.k8s.io/v1", ClusterRole: "rbac.authorization.k8s.io/v1", ClusterRoleBinding: "rbac.authorization.k8s.io/v1" });
Object.assign(K.kinds, { role: "Role", roles: "Role", rolebinding: "RoleBinding", rolebindings: "RoleBinding", clusterrole: "ClusterRole", clusterroles: "ClusterRole", clusterrolebinding: "ClusterRoleBinding", clusterrolebindings: "ClusterRoleBinding", sa: "ServiceAccount", serviceaccount: "ServiceAccount", serviceaccounts: "ServiceAccount" });
K.CLUSTER_NS = "default";
K.builtinRoles = {
  "cluster-admin": [{ apiGroups: ["*"], resources: ["*"], verbs: ["*"] }],
  admin: [{ apiGroups: ["*"], resources: ["*"], verbs: ["*"] }],
  edit: [{ apiGroups: ["", "apps", "autoscaling", "batch", "networking.k8s.io"], resources: ["pods", "pods/log", "pods/exec", "services", "endpoints", "configmaps", "secrets", "deployments", "deployments/scale", "replicasets", "statefulsets", "horizontalpodautoscalers", "jobs", "ingresses", "persistentvolumeclaims", "serviceaccounts"], verbs: ["get", "list", "watch", "create", "update", "patch", "delete"] }],
  view: [{ apiGroups: ["", "apps", "autoscaling", "batch", "networking.k8s.io"], resources: ["pods", "pods/log", "services", "endpoints", "configmaps", "deployments", "replicasets", "statefulsets", "horizontalpodautoscalers", "jobs", "ingresses", "persistentvolumeclaims", "serviceaccounts"], verbs: ["get", "list", "watch"] }]
};
K.groupOf = res => /^(deployments|replicasets|statefulsets|daemonsets)(\/|$)/.test(res) ? "apps" : /^horizontalpodautoscalers/.test(res) ? "autoscaling" : /^ingresses/.test(res) ? "networking.k8s.io" : /^(roles|rolebindings|clusterroles|clusterrolebindings)/.test(res) ? "rbac.authorization.k8s.io" : /^jobs|^cronjobs/.test(res) ? "batch" : "";
K.plural = kind => ({ Pod: "pods", Service: "services", Deployment: "deployments", ReplicaSet: "replicasets", StatefulSet: "statefulsets", ConfigMap: "configmaps", Secret: "secrets", Namespace: "namespaces", Endpoints: "endpoints", Ingress: "ingresses", HorizontalPodAutoscaler: "horizontalpodautoscalers", PersistentVolumeClaim: "persistentvolumeclaims", PersistentVolume: "persistentvolumes", ServiceAccount: "serviceaccounts", Role: "roles", RoleBinding: "rolebindings", ClusterRole: "clusterroles", ClusterRoleBinding: "clusterrolebindings", Event: "events", Node: "nodes" }[kind] || kind.toLowerCase() + "s");
K.rulesOf = (c, ref, ns) => { if (ref.kind === "ClusterRole") { const o = K.get(c, "ClusterRole", K.CLUSTER_NS, ref.name); return o ? o.rules || [] : K.builtinRoles[ref.name] || []; } const o = K.get(c, "Role", ns, ref.name); return o ? o.rules || [] : []; };
K.subjMatch = (s, subj) => { const m = subj.match(/^system:serviceaccount:([^:]+):(.+)$/); if (m) return s.kind === "ServiceAccount" && s.name === m[2] && (s.namespace || "") === m[1]; return (s.kind === "User" || s.kind === "Group") && s.name === subj; };
K.can = (c, subj, verb, res, ns, name) => {
  if (!subj) return true;
  const group = K.groupOf(res); const ok = rules => rules.some(r => (r.verbs || []).some(v => v === "*" || v === verb) && (r.resources || []).some(x => x === "*" || x === res) && (r.apiGroups || [""]).some(g => g === "*" || g === group) && (!r.resourceNames || !name || r.resourceNames.includes(name)));
  for (const b of K.list(c, "ClusterRoleBinding", "*")) if ((b.subjects || []).some(s => K.subjMatch(s, subj)) && ok(K.rulesOf(c, b.roleRef, ns))) return true;
  if (ns) for (const b of K.list(c, "RoleBinding", ns)) if ((b.subjects || []).some(s => K.subjMatch(s, subj)) && ok(K.rulesOf(c, b.roleRef, ns))) return true;
  return false;
};
K.forbid = (subj, verb, res, ns, name) => { const [r0, sub] = res.split("/"); const g = K.groupOf(res); return `Error from server (Forbidden): ${name ? `${r0} "${name}"` : r0} is forbidden: User "${subj}" cannot ${verb} resource "${r0}"${sub ? ` (subresource "${sub}")` : ""} in API group "${g}"${ns ? ` in the namespace "${ns}"` : " at the cluster scope"}`; };
{
  const kc0 = Sim.cmds.kubectl;
  const nsIn = a => { const i = a.findIndex(s => s === "-n" || s === "--namespace"); if (i >= 0) return a[i + 1]; const e = a.find(s => s.startsWith("--namespace=") || s.startsWith("-n=")); return e ? e.split("=")[1] : "default"; };
  const resOf = t => { const k = K.kinds[(t || "").split("/")[0].toLowerCase()]; return k ? K.plural(k) : (t || "").toLowerCase(); };
  Sim.cmds.kubectl = (x, a) => {
    const c = K.cur(x.w);
    const asI = a.findIndex(s => s === "--as" || s.startsWith("--as="));
    const subj = asI >= 0 ? (a[asI].includes("=") ? a[asI].split("=").slice(1).join("=") : a[asI + 1]) : null;
    const rest = asI >= 0 ? a.filter((_, i) => i !== asI && !(i === asI + 1 && !a[asI].includes("="))) : a;
    const ops = rest.filter((s, i) => !s.startsWith("-") && !(i > 0 && /^(-n|--namespace|-o|--output|-f|--filename|-l|--selector|-c|--container|--image|--replicas|--port|--type|--from-literal|--tail|--name)$/.test(rest[i - 1])));
    const verb = ops[0], ns = nsIn(rest);
    if (!c) return kc0(x, rest);
    if (verb === "auth" && ops[1] === "can-i") {
      if (rest.includes("--list")) {
        const rules = []; const add = (rs, scope) => rs.forEach(r => rules.push({ ...r, scope }));
        for (const b of K.list(c, "ClusterRoleBinding", "*")) if (!subj || (b.subjects || []).some(s => K.subjMatch(s, subj))) add(K.rulesOf(c, b.roleRef, ns), "cluster");
        for (const b of K.list(c, "RoleBinding", ns)) if (!subj || (b.subjects || []).some(s => K.subjMatch(s, subj))) add(K.rulesOf(c, b.roleRef, ns), ns);
        if (!subj) add(K.builtinRoles["cluster-admin"], "cluster");
        x.print(Sim.table([["Resources", "Non-Resource URLs", "Resource Names", "Verbs"], ...rules.map(r => [(r.resources || []).map(z => z === "*" ? "*.*" : `${z}${(r.apiGroups || [""]).filter(g => g).length ? "." + r.apiGroups.filter(g => g)[0] : ""}`).join(", "), "[]", `[${(r.resourceNames || []).join(" ")}]`, `[${(r.verbs || []).join(" ")}]`])]));
        return 0;
      }
      const v = ops[2], res = resOf(ops[3]), name = (ops[3] || "").includes("/") ? ops[3].split("/")[1] : ops[4];
      if (!v || !ops[3]) { x.error("error: you must specify two arguments: verb resource or a resource with a subresource"); return 1; }
      const yes = K.can(c, subj, v, res, ns, name); x.print(yes ? "yes" : "no"); return yes ? 0 : 1;
    }
    if (verb === "create" && ["serviceaccount", "sa", "role", "rolebinding", "clusterrole", "clusterrolebinding"].includes(ops[1])) {
      if (subj && !K.can(c, subj, "create", resOf(ops[1]), ns)) { x.error(K.forbid(subj, "create", resOf(ops[1]), ns)); return 1; }
      const name = ops[2]; if (!name) { x.error(`error: exactly one NAME is required, got 0`); return 1; }
      const val = k => { const e = rest.find(s => s.startsWith(`--${k}=`)); return e ? e.split("=").slice(1).join("=") : rest.includes(`--${k}`) ? rest[rest.indexOf(`--${k}`) + 1] : null; };
      const all = k => rest.flatMap((s, i) => s.startsWith(`--${k}=`) ? [s.split("=").slice(1).join("=")] : s === `--${k}` ? [rest[i + 1]] : []).flatMap(v => v.split(","));
      let obj, res;
      if (ops[1] === "serviceaccount" || ops[1] === "sa") { obj = { apiVersion: "v1", kind: "ServiceAccount", metadata: { name, namespace: ns } }; res = "serviceaccount"; }
      else if (ops[1] === "role" || ops[1] === "clusterrole") {
        const verbs = all("verb"), resources = all("resource"); if (!verbs.length || !resources.length) { x.error("error: at least one verb and one resource must be specified"); return 1; }
        const byGroup = {}; resources.forEach(r0 => { const rn = resOf(r0.split(".")[0]) + (r0.includes("/") ? "/" + r0.split("/")[1] : ""); const g = K.groupOf(rn); (byGroup[g] = byGroup[g] || []).push(rn); });
        const names = all("resource-name");
        obj = { apiVersion: "rbac.authorization.k8s.io/v1", kind: ops[1] === "role" ? "Role" : "ClusterRole", metadata: { name, namespace: ops[1] === "role" ? ns : K.CLUSTER_NS }, rules: Object.entries(byGroup).map(([g, rs]) => ({ apiGroups: [g], resources: rs, verbs, ...(names.length ? { resourceNames: names } : {}) })) };
        res = ops[1] === "role" ? "role.rbac.authorization.k8s.io" : "clusterrole.rbac.authorization.k8s.io";
      } else {
        const role = val("role"), crole = val("clusterrole"); if (!role && !crole) { x.error("error: exactly one of clusterrole or role must be specified"); return 1; }
        const subjects = [...all("serviceaccount").map(sa => { const [n1, n2] = sa.split(":"); return { kind: "ServiceAccount", name: n2, namespace: n1 }; }), ...all("user").map(u => ({ kind: "User", apiGroup: "rbac.authorization.k8s.io", name: u }))];
        obj = { apiVersion: "rbac.authorization.k8s.io/v1", kind: ops[1] === "rolebinding" ? "RoleBinding" : "ClusterRoleBinding", metadata: { name, namespace: ops[1] === "rolebinding" ? ns : K.CLUSTER_NS }, roleRef: { apiGroup: "rbac.authorization.k8s.io", kind: role ? "Role" : "ClusterRole", name: role || crole }, subjects };
        res = ops[1] === "rolebinding" ? "rolebinding.rbac.authorization.k8s.io" : "clusterrolebinding.rbac.authorization.k8s.io";
      }
      if (K.get(c, obj.kind, obj.metadata.namespace, name)) { x.error(`error: failed to create ${obj.kind.toLowerCase()}: ${K.plural(obj.kind)}.rbac.authorization.k8s.io "${name}" already exists`); return 1; }
      const r = K.applyObj(x.w, c, obj, obj.metadata.namespace); if (r.err) { x.error(r.err); return 1; }
      x.print(`${res}/${name} created`); return 0;
    }
    if (subj) {
      // enforce RBAC for the command being run as someone else
      const t = ops[1] || "", res0 = resOf(t), name = t.includes("/") ? t.split("/")[1] : ops[2];
      const map = { get: name ? "get" : "list", describe: "get", delete: "delete", logs: "get", exec: "create", scale: "patch", rollout: (ops[1] === "status" || ops[1] === "history") ? "get" : "patch", set: "patch", edit: "patch", patch: "patch", label: "patch", apply: "create", create: "create", top: "list" };
      const v = map[verb];
      const res = verb === "logs" ? "pods/log" : verb === "exec" ? "pods/exec" : verb === "scale" ? resOf(t) + "/scale" : verb === "rollout" ? resOf(ops[2] || "") : verb === "set" ? resOf(ops[2] || "") : verb === "top" ? "pods" : res0;
      if (v && res && !K.can(c, subj, v, res.replace(/\/scale$/, "/scale"), ns, name) && !(res.endsWith("/scale") && K.can(c, subj, v, res.replace("/scale", ""), ns, name))) { x.error(K.forbid(subj, v, res, ns, name)); return 1; }
    }
    return kc0(x, rest);
  };
}
{
  const pg0 = K.printGet;
  K.printGet = (x, c, kind, list, f) => {
    if (!["Role", "RoleBinding", "ClusterRole", "ClusterRoleBinding", "ServiceAccount"].includes(kind) || (f.o && f.o !== "wide")) return pg0(x, c, kind, list, f);
    const w = x.w; if (kind === "ClusterRole" && !list.some(o => o.metadata.name === "cluster-admin")) list = [...Object.keys(K.builtinRoles).map(n => ({ kind, metadata: { name: n, creationTimestamp: 0 } })), ...list];
    if (!list.length) { x.print(`No resources found in ${f.n || "default"} namespace.`); return; }
    const rows = kind === "ServiceAccount" ? [["NAME", "SECRETS", "AGE"], ...list.map(o => [o.metadata.name, 0, K.age(w, o.metadata.creationTimestamp || 0)])]
      : /Binding/.test(kind) ? [["NAME", "ROLE", "AGE"], ...list.map(o => [o.metadata.name, `${o.roleRef.kind}/${o.roleRef.name}`, K.age(w, o.metadata.creationTimestamp || 0)])]
      : [["NAME", "CREATED AT"], ...list.map(o => [o.metadata.name, Sim.iso(SIM_BASE + (o.metadata.creationTimestamp || 0) * SIM_TICK_MS)])];
    x.print(Sim.table(rows));
  };
}
