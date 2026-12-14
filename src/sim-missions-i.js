/* ===================== Academy missions: Phase 4, security and game days =====================
   Least privilege for CI with Kubernetes RBAC, a leaked key in Git history, a green pipeline that shipped
   nothing, and writing a blameless postmortem. */
{
  const E = Sim.ensure;
  const after = (afterId, m) => { const i = Sim.missions.findIndex(q => q.id === afterId); let j = i + 1; while (Sim.missions[j] && Sim.missions[j].phase4) j++; Sim.missions.splice(i >= 0 ? j : Sim.missions.length, 0, m); m.phase4 = true; return m; };
  const tickAt = (dayOffset, hh, mm = 0) => Math.round((Date.UTC(2026, 11, 2 + dayOffset, hh, mm) - SIM_BASE) / SIM_TICK_MS);
  const quiet = (w, frame, line) => { const x = Sim.ctx(w, frame, { user: frame.user }); try { Sim.runList(x, Sim.parseLine(line)); } catch (e) { /* setup */ } w.pending = null; return x; };
  const cl = w => w.k8s && w.k8s.clusters.catshop;
  const SA = "system:serviceaccount:ci:deployer";

  /* ================= Least privilege for CI (RBAC) ================= */
  const RBAC_SETUP = "apiVersion: v1\nkind: Namespace\nmetadata:\n  name: ci\n---\napiVersion: v1\nkind: Namespace\nmetadata:\n  name: shop\n---\napiVersion: v1\nkind: ServiceAccount\nmetadata:\n  name: deployer\n  namespace: ci\n---\napiVersion: rbac.authorization.k8s.io/v1\nkind: ClusterRoleBinding\nmetadata:\n  name: deployer-admin\nroleRef:\n  apiGroup: rbac.authorization.k8s.io\n  kind: ClusterRole\n  name: cluster-admin\nsubjects:\n  - kind: ServiceAccount\n    name: deployer\n    namespace: ci\n---\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: web\n  namespace: shop\nspec:\n  replicas: 2\n  selector:\n    matchLabels:\n      app: web\n  template:\n    metadata:\n      labels:\n        app: web\n    spec:\n      containers:\n        - name: web\n          image: catshop:1.1\n---\napiVersion: v1\nkind: Secret\nmetadata:\n  name: db-password\n  namespace: shop\nstringData:\n  password: hunter2-but-longer\n";
  after("s8-storage", {
    id: "s8-rbac", stage: 8, icon: "🪪", title: "Least privilege for CI", xp: 140,
    story: "CI deploys to the cluster as the ServiceAccount `deployer` in the `ci` namespace. Someone bound it to **cluster-admin** \"to make it work\", so a leaked CI token could read every secret and delete everything. Cut it down: CI should only be able to update the `web` Deployment's rollout in the `shop` namespace and look at its pods.",
    why: "RBAC decides who can do what in a cluster. Least privilege limits the blast radius: when (not if) a CI token leaks, the attacker gets one namespace's deployments, not the keys to everything. `kubectl auth can-i` lets you prove what an identity can and can't do.",
    setup(w) {
      const c = E.kind(w);
      if (!K.get(c, "Namespace", "", "ci")) for (const d of Parse.yaml(RBAC_SETUP).docs) if (d) K.applyObj(w, c, d, d.metadata.namespace || "default");
      return `CI's identity is \`${SA}\`. Try \`kubectl auth can-i --list --as=${SA}\`.`;
    },
    tasks: [
      { id: "audit", text: "See how much the deployer can do right now", check: (w, H) => H.ran(/kubectl\b.*auth\s+can-i\b.*--as[= ]system:serviceaccount:ci:deployer/) || H.out(/kubectl\b.*auth\s+can-i\b.*--as[= ]system:serviceaccount:ci:deployer/, /yes/) },
      { id: "role", text: "Create a Role in `shop` that can get, list, watch, update and patch Deployments, and get/list Pods", check: w => { const c = cl(w); if (!c) return false; const roles = K.list(c, "Role", "shop"); const can = (rs, v, res) => rs.some(r => (r.verbs || []).some(x => x === v || x === "*") && (r.resources || []).some(x => x === res || x === "*") && (r.apiGroups || [""]).some(g => g === K.groupOf(res) || g === "*")); return roles.some(r => { const rs = r.rules || []; return ["get", "list", "patch", "update"].every(v => can(rs, v, "deployments")) && can(rs, "list", "pods") && !can(rs, "get", "secrets") && !can(rs, "delete", "deployments"); }); } },
      { id: "bind", text: "Bind it to the deployer with a RoleBinding, and remove the cluster-admin binding", check: w => { const c = cl(w); if (!c) return false; const C2 = (v, r, ns) => K.can(c, SA, v, r, ns); return C2("patch", "deployments", "shop") && C2("list", "pods", "shop") && !C2("get", "secrets", "shop") && !C2("delete", "deployments", "shop") && !C2("patch", "deployments", "default") && !C2("list", "pods", "kube-system"); } },
      { id: "prove", text: "Prove it as the deployer: restarting the web rollout in `shop` works, reading secrets is forbidden", check: (w, H) => { const L = H.logs(); return L.some(l => /--as[= ]system:serviceaccount:ci:deployer/.test(l.cmd) && /\bshop\b/.test(l.cmd) && ((/rollout\s+restart/.test(l.cmd) && l.code === 0) || (/auth\s+can-i\s+(patch|update)\s+deploy/.test(l.cmd) && /^yes/m.test(l.out)))) && L.some(l => /--as[= ]system:serviceaccount:ci:deployer/.test(l.cmd) && /secrets?/.test(l.cmd) && (/Forbidden/.test(l.out) || /^no/m.test(l.out))); } }
    ],
    quiz: { q: "Which object gives a Role's permissions to a ServiceAccount?", a: /^(a\s+)?role ?binding$/i, why: "A Role lists what's allowed in one namespace; a RoleBinding grants it to subjects (users, groups, ServiceAccounts). ClusterRole and ClusterRoleBinding do the same cluster-wide." },
    hints: [`\`kubectl auth can-i --list --as=${SA}\` lists everything; \`kubectl auth can-i delete secrets -n shop --as=${SA}\` answers one question. \`kubectl get clusterrolebindings\` shows deployer-admin.`, "`kubectl create role deployer -n shop --verb=get,list,watch,update,patch --resource=deployments,pods` then `kubectl create rolebinding deployer -n shop --role=deployer --serviceaccount=ci:deployer`. Remove the old one with `kubectl delete clusterrolebinding deployer-admin`.", `Test: \`kubectl rollout restart deployment/web -n shop --as=${SA}\` (works) and \`kubectl get secrets -n shop --as=${SA}\` (Forbidden).`],
    solution: [`kubectl auth can-i --list --as=${SA}`, `kubectl auth can-i delete secrets -n shop --as=${SA}`, "kubectl get clusterrolebindings", "kubectl create role deployer -n shop --verb=get,list,watch,update,patch --resource=deployments,pods", "kubectl create rolebinding deployer -n shop --role=deployer --serviceaccount=ci:deployer", "kubectl delete clusterrolebinding deployer-admin", `kubectl auth can-i patch deployments -n shop --as=${SA}`, `kubectl rollout restart deployment/web -n shop --as=${SA}`, `kubectl get secrets -n shop --as=${SA}`, `kubectl get pods -n kube-system --as=${SA}`, { answer: "RoleBinding" }]
  });

  /* ================= Game day: a key in the repo ================= */
  const LEAK_ID = "AKIASIMLEAKED7Q2XNB", LEAK_SECRET = "wJalrSimEXAMPLEleakedKEY/K7MDENGbPxRfiCY";
  const keyOf = w => { const A = w.aws; const u = A && A.iam.users["shop-uploader"]; return u ? u.keys : []; };
  after("s11-tls", {
    id: "s11-leak", stage: 11, icon: "🔑", title: "Game day: a key in the repo", xp: 160,
    story: "An automated email from the code host: \"a secret matching an AWS access key was found in you/shop-tools\". The current code looks clean, so the key must be somewhere in the history. Find it, find out whether anyone used it, replace it without breaking the upload job, kill the old key, and make it harder to happen again.",
    why: "Leaked credentials are one of the most common ways companies get breached, and bots scan public repos for keys within minutes. Deleting the line doesn't help: it's still in history and in every clone. The only fix is to rotate: issue a new key and revoke the old one.",
    setup(w) {
      E.home(w); const lap = w.hosts.laptop, dir = "/home/dev/shop-tools"; lap.repos = lap.repos || {};
      const A = Sim.aws.ensure(w);
      if (!A.iam.users["shop-uploader"]) A.iam.users["shop-uploader"] = { name: "shop-uploader", policies: [], created: tickAt(-90, 10), keys: [{ id: LEAK_ID, secret: LEAK_SECRET, status: "Active", created: tickAt(-40, 10), lastUsed: tickAt(0, 3, 12), lastService: "s3" }] };
      if (!lap.repos[dir]) {
        const repo = lap.repos[dir] = { branch: "main", branches: { main: null }, commits: {}, staged: {} }; const G = Sim.git; let t = tickAt(-41, 9);
        const c = (files, msg, author) => { const sha = G.commit(w, repo, files, msg, author); repo.commits[sha].t = (t += 7000); return sha; };
        const readme = "# shop-tools\nScripts the CatShop team uses: product photo upload, price export.\n";
        c({ "README.md": readme }, "Initial commit", "sam");
        c({ "README.md": readme, "upload.sh": `#!/bin/bash\n# upload product photos to S3\nexport AWS_ACCESS_KEY_ID=${LEAK_ID}\nexport AWS_SECRET_ACCESS_KEY=${LEAK_SECRET}\naws s3 sync ./photos s3://catshop-product-photos/\n` }, "Add photo upload script", "alex");
        c({ "README.md": readme, "upload.sh": "#!/bin/bash\n# upload product photos to S3 (credentials come from the environment)\naws s3 sync ./photos s3://catshop-product-photos/\n", "export-prices.sh": "#!/bin/bash\ncurl -s https://catshop.example/api/toys > prices.json\n" }, "Read credentials from the environment, add price export", "alex");
        G.checkoutFiles(lap, dir, {}, G.snap(repo.commits, repo.branches.main)); Object.keys(lap.fs).filter(k => k.startsWith(dir)).forEach(k => { lap.fs[k].o = "dev"; lap.fs[k].g = "dev"; });
        FS.write(lap, "/home/dev/secret-alert.txt", `From: Code Host Security <noreply@codehost.example>\nSubject: [you/shop-tools] Secret detected: AWS access key\n\nA secret matching the pattern of an AWS Access Key ID was pushed to you/shop-tools.\nKey ID prefix: AKIASIM...\nRepository is public. Rotate the credential immediately.\n`, { o: "dev" });
        Sim.ensureGh(w).secrets = Sim.ensureGh(w).secrets || {};
      }
      return "Read `~/secret-alert.txt`, then look in `~/shop-tools`.";
    },
    tasks: [
      { id: "find", text: "Find the leaked key in the repository's history", check: (w, H) => H.out(/git\s+(log|show|grep|rev-list)/, new RegExp(LEAK_ID)) },
      { id: "used", text: "Check whether the key has been used, when, and for which service", check: (w, H) => H.out(/aws\s+iam\s+get-access-key-last-used/, /LastUsedDate/) },
      { id: "rotate", text: "Create a new key for `shop-uploader` and store it as the repo's CI secrets", check: (w, H) => { const ks = keyOf(w); const nk = ks.find(k => k.id !== LEAK_ID && k.status === "Active"); const gh = w.gh || {}; return !!nk && H.logs().some(l => /gh\s+secret\s+set\s+AWS_ACCESS_KEY_ID/.test(l.cmd) && l.code === 0) && H.logs().some(l => /gh\s+secret\s+set\s+AWS_SECRET_ACCESS_KEY/.test(l.cmd) && l.code === 0) && !!(gh.secrets || {}).AWS_SECRET_ACCESS_KEY; } },
      { id: "revoke", text: "Deactivate, then delete, the leaked key", check: (w, H) => !keyOf(w).some(k => k.id === LEAK_ID) && H.ran(/aws\s+iam\s+update-access-key\b.*Inactive/) },
      { id: "prevent", text: "Make it harder next time: ignore `.env` files in the repo and commit that", check: w => { const r = w.hosts.laptop.repos && w.hosts.laptop.repos["/home/dev/shop-tools"]; if (!r) return false; const gi = (r.commits[r.branches.main].files || {})[".gitignore"] || ""; return /^\.env\b/m.test(gi) || /^\*\.env\b/m.test(gi); } }
    ],
    quiz: { q: "A secret was pushed to a public repo. Is deleting the commit or the line enough? (yes/no)", a: /^no?$/i, why: "No. It's in every clone and fork, in caches and in bots' databases within minutes. Always rotate: create a new credential, switch to it, then revoke the old one." },
    hints: ["`git log -p` shows every change, including removed lines; `git log -S AKIA -p` finds commits that added or removed that text. `git grep AKIA $(git rev-list --all)` searches every commit.", "`aws iam get-access-key-last-used --access-key-id <id>` shows when and where it was used. `aws iam create-access-key --user-name shop-uploader` makes the new key; store both parts with `gh secret set AWS_ACCESS_KEY_ID` and `gh secret set AWS_SECRET_ACCESS_KEY` (they read the value from stdin: `echo VALUE | gh secret set NAME`).", "`aws iam update-access-key --user-name shop-uploader --access-key-id <old> --status Inactive`, check nothing broke, then `aws iam delete-access-key --user-name shop-uploader --access-key-id <old>`. Finally `echo .env >> .gitignore`, `git add .gitignore`, `git commit -m ...`."],
    solution: ["cat secret-alert.txt", "cd shop-tools", "git log --oneline", "git log -S AKIA -p", `aws iam get-access-key-last-used --access-key-id ${LEAK_ID}`, "aws iam list-access-keys --user-name shop-uploader", "aws iam create-access-key --user-name shop-uploader", { run: w => { const k = keyOf(w).find(q => q.id !== LEAK_ID); return `echo ${k ? k.id : "NEWKEY"} | gh secret set AWS_ACCESS_KEY_ID`; } }, { run: w => { const k = keyOf(w).find(q => q.id !== LEAK_ID); return `echo ${k ? k.secret : "NEWSECRET"} | gh secret set AWS_SECRET_ACCESS_KEY`; } }, `aws iam update-access-key --user-name shop-uploader --access-key-id ${LEAK_ID} --status Inactive`, `aws iam delete-access-key --user-name shop-uploader --access-key-id ${LEAK_ID}`, "echo .env >> .gitignore", "git add .gitignore", "git commit -m 'Never commit .env files'", { answer: "no" }]
  });

  /* ================= Game day: green pipeline, old version ================= */
  const REPO = "ghcr.io/catshop/storefront";
  const prodFrame = () => ({ host: "shop-prod", user: "deploy", cwd: "/srv/storefront", env: { HOME: "/home/deploy", USER: "deploy", PATH: "/usr/bin:/bin" } });
  const COMPOSE = `services:\n  web:\n    image: ${REPO}:latest\n    ports:\n      - "80:3000"\n    restart: unless-stopped\n`;
  const DEPLOY_SH = "#!/bin/bash\n# run by CI after it pushes a new image\nset -euo pipefail\ncd /srv/storefront\ndocker compose up -d\necho \"deploy finished\"\n";
  const liveVersion = w => { const r = Sim.net.request(w, { host: "laptop" }, "http://shop-prod/health", { quiet: true }); try { return JSON.parse(r.body).version; } catch (e) { return null; } };
  after("s11-leak", {
    id: "s11-oldver", stage: 11, icon: "🟢", title: "Game day: green pipeline, old version", xp: 160,
    story: "The release of storefront **2.4** went out an hour ago. CI is all green: build ✓, push ✓, deploy ✓. But customers still see the old checkout, and the health endpoint on shop-prod says something surprising. Find out what's really running, why the deploy didn't change it, and fix the deploy so this can't happen silently again.",
    why: "\"The pipeline says success\" only means every step exited with 0. If the deploy step doesn't actually change what runs, everything is green and nothing shipped. Mutable tags like `latest` plus a missing pull is the classic way it happens.",
    setup(w) {
      E.home(w); let h = w.hosts["shop-prod"];
      if (!h) {
        h = E.vm(w, "shop-prod", { ip: "203.0.113.90", priv: "10.0.0.90", label: "shop-prod" });
        E.deployUser(w, h); E.etcHosts(w, w.hosts.laptop, "shop-prod", "203.0.113.90"); E.pkg(w, h, "docker"); h.users.deploy.groups.push("docker");
        Sim.docker.init(w, h);
        const build = ver => { FS.mkdir(h, "/home/deploy/build", { o: "deploy" }); for (const [p, c] of Object.entries(Sim.catshopFiles())) FS.write(h, `/home/deploy/build/${p}`, c, { o: "deploy" }); FS.write(h, "/home/deploy/build/Dockerfile", `FROM node:22-alpine\nWORKDIR /app\nCOPY . .\nENV APP_VERSION=${ver}\nCMD ["node", "server.js"]\n`, { o: "deploy" }); quiet(w, { ...prodFrame(), cwd: "/home/deploy/build" }, `docker build -t ${REPO}:${ver} .`); const img = Sim.docker.findImage(h.docker, `${REPO}:${ver}`); return img; };
        const v23 = build("2.3"); Sim.registry.push(w, REPO, "2.3", v23); Sim.registry.push(w, REPO, "latest", v23); w.registry.repos[REPO].private = false;
        FS.write(h, "/srv/storefront/compose.yaml", COMPOSE, { o: "deploy" }); FS.write(h, "/srv/storefront/deploy.sh", DEPLOY_SH, { o: "deploy", m: 0o755 });
        h.docker.tags = Object.fromEntries(Object.entries(h.docker.tags).filter(([k]) => !k.endsWith(":2.3"))); h.docker.tags[Sim.docker.normRef(`${REPO}:latest`)] = v23.id;
        quiet(w, prodFrame(), "docker compose up -d");
        const v24 = build("2.4"); Sim.registry.push(w, REPO, "2.4", v24); Sim.registry.push(w, REPO, "latest", v24);
        delete h.docker.images[v24.id]; h.docker.tags = Object.fromEntries(Object.entries(h.docker.tags).filter(([k]) => !k.endsWith(":2.4"))); h.docker.tags[Sim.docker.normRef(`${REPO}:latest`)] = v23.id;
        quiet(w, prodFrame(), "./deploy.sh");
        FS.write(h, "/srv/storefront/deploy.log", `${Sim.iso(Sim.now(w) - 3600000)} CI run #812 (commit 4be91c2): build ok\n${Sim.iso(Sim.now(w) - 3550000)} pushed ${REPO}:2.4 and ${REPO}:latest\n${Sim.iso(Sim.now(w) - 3500000)} ssh deploy@shop-prod ./deploy.sh\n${Sim.iso(Sim.now(w) - 3490000)} deploy finished (exit 0)\n`, { o: "deploy" });
      }
      return "`curl -s http://shop-prod/health` from your laptop, then `ssh deploy@shop-prod` (the app lives in /srv/storefront).";
    },
    tasks: [
      { id: "live", text: "Find out which version is really live", check: (w, H) => H.out(/curl\b.*shop-prod.*health|curl\b.*localhost.*health/, /"version":"2\.3"/) },
      { id: "shipped", text: "Find out which version CI says it shipped", check: (w, H) => H.out(/deploy\.log|gh\s+run/, /2\.4/) },
      { id: "why", text: "Find out why the server is still running the old image", check: (w, H) => H.logs().some(l => l.host === "shop-prod" && /docker\s+(images|image\s+ls|inspect|compose\s+images)|cat\s+.*deploy\.sh|cat\s+.*compose\.yaml/.test(l.cmd)) && H.logs().some(l => l.host === "shop-prod" && /cat\s+.*deploy\.sh/.test(l.cmd)) },
      { id: "fix", text: "Fix the deploy for good: pin the exact version tag and pull before starting, then deploy 2.4", check: w => { const h = w.hosts["shop-prod"]; if (!h) return false; const comp = FS.read(h, "/srv/storefront/compose.yaml") || "", sh = FS.read(h, "/srv/storefront/deploy.sh") || ""; return /storefront:(2\.4|\$\{?\w+)/.test(comp) && !/storefront:latest/.test(comp) && /docker\s+compose\s+pull|up\s+-d\s+--pull\s+always|--pull=always/.test(sh) && liveVersion(w) === "2.4"; } }
    ],
    quiz: { q: "Why is deploying `:latest` risky?", a: /mutable|change|moves|which version|not pinned|unpinned|can point|different image|cached|old/i, why: "A tag like latest is mutable: it points at different images over time, and a server with a cached copy keeps the old one. A pinned tag (or digest) says exactly what runs, makes deploys repeatable, and makes rollback a one-word change." },
    hints: ["`curl -s http://shop-prod/health` shows the version. On shop-prod, `cat deploy.log` shows what CI pushed and ran.", "`docker images` shows which image the server has for `:latest`, and when it was created. `cat deploy.sh`: `docker compose up -d` only (re)creates containers if the config changed; it doesn't fetch a newer image for a tag you already have.", "Edit `compose.yaml` to use `storefront:${TAG}` or `storefront:2.4`, and make `deploy.sh` run `docker compose pull` before `docker compose up -d`. Run `./deploy.sh` and check the health endpoint again."],
    solution: ["curl -s http://shop-prod/health", "ssh deploy@shop-prod", "cd /srv/storefront", "cat deploy.log", "cat deploy.sh", "cat compose.yaml", "docker images", "nano compose.yaml", { edit: "/srv/storefront/compose.yaml", text: COMPOSE.replace(":latest", ":2.4") }, "nano deploy.sh", { edit: "/srv/storefront/deploy.sh", text: DEPLOY_SH.replace("docker compose up -d", "docker compose pull\ndocker compose up -d") }, "./deploy.sh", "curl -s localhost/health", "exit", "curl -s http://shop-prod/health", { answer: "latest is mutable, so you can't tell which version runs" }]
  });

  /* ================= Write the postmortem ================= */
  const PM_DIR = "/home/dev/incidents/2026-12-01-checkout";
  const TIMELINE = "2026-12-01 03:02 deploy: hotfix 2.2.1 rolled out (skipped staging, 'tiny change')\n2026-12-01 03:12 alert: CheckoutErrorRate > 5% for 5m (paged on-call: Priya)\n2026-12-01 03:19 priya: ack. checkout returns 500 for all card payments\n2026-12-01 03:31 priya: logs show 'TypeError: cannot read properties of undefined (reading \"currency\")' in payment.js\n2026-12-01 03:40 priya: suspect hotfix 2.2.1, starting rollback to 2.2.0\n2026-12-01 03:58 priya: rollback done, error rate back to 0.1%. monitoring\n2026-12-01 04:30 priya: resolved. checkout normal for 30 minutes\n2026-12-01 09:10 sam: the hotfix renamed a field the payment provider still sends; no test covers card payments\n";
  const PM_TEMPLATE = "# Postmortem: <title>\n\n## Summary\n\n## Impact\n\n## Timeline (UTC)\n\n## Root cause\n\n## What went well\n\n## What went wrong\n\n## Action items\n\n";
  const PM_SOLUTION = "# Postmortem: card checkout failed after hotfix 2.2.1\n\n## Summary\nHotfix 2.2.1 renamed a field that the payment provider still sends, so every card payment failed with a 500 error until we rolled back to 2.2.0.\n\n## Impact\n- Card checkout was down for 46 minutes (03:12 to 03:58 UTC).\n- 298 checkout requests failed; affected customers saw an error and were not charged.\n\n## Timeline (UTC)\n- 03:02 Hotfix 2.2.1 deployed straight to production, skipping staging.\n- 03:12 CheckoutErrorRate alert fired and paged the on-call engineer.\n- 03:19 Alert acknowledged; all card payments returning 500.\n- 03:31 Logs show a TypeError reading \"currency\" in payment.js.\n- 03:40 Rollback to 2.2.0 started.\n- 03:58 Rollback finished; error rate back to normal.\n- 04:30 Incident resolved after 30 minutes of normal traffic.\n\n## Root cause\nThe hotfix renamed a field in the payment response handling, but the provider still sends the old name, so the code read an undefined value. No automated test covers a card payment, and the hotfix skipped staging, so nothing caught it before production.\n\n## What went well\n- The error-rate alert fired within 10 minutes and paged the right person.\n- Rolling back to the previous release was quick and safe.\n\n## What went wrong\n- The hotfix skipped staging and the smoke tests.\n- It took 28 minutes from the first error log to starting the rollback.\n\n## Action items\n- [ ] Add an automated test that runs a card payment against the provider sandbox (owner: Sam, due 2026-12-08)\n- [ ] Make the pipeline refuse production deploys that skipped staging, hotfixes included (owner: Priya, due 2026-12-10)\n- [ ] Add a runbook step: roll back first when errors start right after a deploy (owner: Alex, due 2026-12-05)\n";
  const section = (t, name) => { const m = t.match(new RegExp(`^##\\s+${name}[^\\n]*\\n([\\s\\S]*?)(?=^##\\s|$(?![\\s\\S]))`, "mi")); return m ? m[1].trim() : null; };
  const pm = w => FS.read(w.hosts.laptop, PM_DIR + "/postmortem.md") || "";
  after("s11-baddeploy", {
    id: "s11-postmortem", stage: 11, icon: "📝", title: "Write the postmortem", xp: 150,
    story: "Last night card checkout broke for most of an hour. Service is back, and now the team needs to learn from it. The on-call notes and the access log are in `~/incidents/2026-12-01-checkout`. Work out the real impact from the data and write a blameless postmortem that leads to changes, not to finger-pointing.",
    why: "Incidents are expensive; the postmortem is how you get your money's worth. A good one is factual (timeline and impact in numbers), finds causes in the system rather than in people, and ends with a few concrete action items that have owners. Writing them well is a core senior skill.",
    setup(w) {
      E.home(w); const lap = w.hosts.laptop;
      if (!FS.get(lap, PM_DIR + "/timeline.log")) {
        FS.write(lap, PM_DIR + "/timeline.log", TIMELINE, { o: "dev" });
        const lines = []; let n = 0;
        for (let mm = 0; mm < 90; mm++) { const h2 = 2 + Math.floor((50 + mm) / 60), m2 = (50 + mm) % 60; const ts = `01/Dec/2026:${p2(h2)}:${p2(m2)}`; const down = (h2 === 3 && m2 >= 12 && m2 < 58); const per = mm % 3 === 0 ? 8 : 6; for (let k = 0; k < per; k++) { const fail = down && !(k === 0 && m2 % 2 === 0 && n % 13 === 0); lines.push(`198.51.100.${10 + (k * 7 + mm) % 80} - - [${ts}:${p2(k * 7 % 60)} +0000] "POST /api/checkout HTTP/1.1" ${fail ? 500 : 200} ${fail ? 41 : 512} "-" "Mozilla/5.0"`); if (fail) n++; } }
        FS.write(lap, PM_DIR + "/checkout-access.log", lines.join("\n") + "\n", { o: "dev" });
        FS.write(lap, PM_DIR + "/postmortem-template.md", PM_TEMPLATE, { o: "dev" });
        w.flags.pmFailed = n;
      }
      E.cd(w, PM_DIR);
      return "Read `timeline.log`, count the failures in `checkout-access.log`, then write `postmortem.md` (a template is next to it).";
    },
    tasks: [
      { id: "read", text: "Read the on-call timeline", check: (w, H) => H.ran(/\b(cat|less|more|head|tail)\b.*timeline\.log/) },
      { id: "impact", text: "Measure the impact from the access log: how many checkouts failed", check: (w, H) => H.logs().some(l => /checkout-access\.log/.test(l.cmd) && /\b(500|5\[0-9\]|>= ?500|~ ?\/\^5)/.test(l.cmd) && (l.out.trim().split("\n").pop() || "").trim() === String(w.flags.pmFailed)) },
      { id: "sections", text: "Write `postmortem.md` with Summary, Impact, Timeline, Root cause, What went well, What went wrong and Action items", check: w => { const t = pm(w); return ["Summary", "Impact", "Timeline", "Root cause", "What went well", "What went wrong", "Action items"].every(s => (section(t, s) || "").length > 15); } },
      { id: "facts", text: "Put the facts in: the outage length in minutes, the failed count, and at least 5 timestamped timeline entries", check: w => { const t = pm(w); const imp = section(t, "Impact") || "", tl = section(t, "Timeline") || ""; return new RegExp(`\\b${w.flags.pmFailed}\\b`).test(imp) && /\b46\s*(min|minutes)\b/i.test(imp) && (tl.match(/\b\d{1,2}:\d{2}\b/g) || []).length >= 5; } },
      { id: "actions", text: "End with at least 3 action items, each with an owner, and keep it blameless", check: w => { const t = pm(w); const ai = section(t, "Action items") || ""; const items = ai.split("\n").filter(l => /^\s*[-*]\s/.test(l)); return items.length >= 3 && items.every(l => /owner\s*:|\(@?\w+\)|—\s*\w+|owner\b/i.test(l)) && !/\b(fault|blame|careless|stupid|incompetent|should have known|idiot)\b/i.test(t); } }
    ],
    quiz: { q: "For how many minutes was card checkout down (from the alert to the rollback finishing)?", a: /^46(\s*min(utes)?)?$/i, why: "03:12 (alert) to 03:58 (rollback done) is 46 minutes. Measuring from when it broke (03:02 deploy) gives 56: say which you used. Numbers make impact concrete and comparable between incidents." },
    hints: ["`cat timeline.log` gives the story. Count failures with `grep '\" 500 ' checkout-access.log | wc -l` or `awk '$9 == 500' checkout-access.log | wc -l`.", "Start from the template: `cp postmortem-template.md postmortem.md`, then `nano postmortem.md`. Use `## ` headings exactly as in the template. In Impact, write the duration in minutes (03:12 to 03:58) and the failed count.", "Blameless means describing what the *system* allowed (a hotfix could skip staging; no test covered card payments), not who messed up. Action items: `- [ ] what (owner: Name, due DATE)`, at least three."],
    solution: ["cat timeline.log", "head -3 checkout-access.log", "awk '$9 == 500' checkout-access.log | wc -l", "cp postmortem-template.md postmortem.md", "nano postmortem.md", { edit: PM_DIR + "/postmortem.md", text: PM_SOLUTION }, "cat postmortem.md", { answer: "46" }]
  });
}

/* ================= Capstone: launch day ================= */
{
  const E = Sim.ensure;
  const IP = "203.0.113.95", HOST = "launch1", DOMAIN = "store.catshop.example";
  const COMPOSE = VPS_COMPOSE; const CADDY = VPS_CADDY.replace("catshop.example", DOMAIN);
  const ctr = (w, svc) => { const h = w.hosts[HOST]; return h && h.docker ? Object.values(h.docker.ctrs).find(c => c.svc === svc && c.state === "running") : null; };
  const CRON = `# nightly database backup, logged, 14 days kept\n0 3 * * * docker compose -f /srv/shop/compose.yaml exec -T db pg_dump -U catshop catshop > /home/deploy/backups/shop-$(date +\\%F).sql 2>> /home/deploy/backups/backup.log\n30 3 * * * find /home/deploy/backups -name '*.sql' -mtime +14 -delete\n`;
  const i = Sim.missions.findIndex(m => m.id === "s11-postmortem");
  Sim.missions.splice(i + 1, 0, {
    id: "s11-capstone", stage: 11, icon: "🚀", title: "Capstone: launch day", xp: 300, phase4: true,
    story: `CatShop is launching a new storefront at \`${DOMAIN}\` on a brand-new server, **${HOST}**, and you're the engineer on it. Nobody will hold your hand this time: the welcome email is in \`~/launch/README.txt\`. By the end of the day the server must be locked down, the stack running behind HTTPS, the domain live, and the database backed up every night. Everything here is something you've done in an earlier mission.`,
    why: "Real work is never one tool at a time. This is the whole job in miniature: secure access, a firewall, containers, a reverse proxy with TLS, DNS, and backups you can trust. If you can do this from a blank server, you can run a small production service.",
    setup(w) {
      E.home(w); let h = w.hosts[HOST];
      if (!h) {
        h = E.vm(w, HOST, { ip: IP, priv: "10.0.2.95", vnet: "nimbus-ams1", label: `${HOST} (launch server)`, memMb: 2048, diskGb: 40, rootPw: "launch-day-2026" });
        E.devKey(w); E.etcHosts(w, w.hosts.laptop, HOST, IP); E.registryImage(w); E.zone(w); E.cron(w, h);
        FS.write(w.hosts.laptop, "/home/dev/launch/ghcr-token.txt", GHCR_TOKEN + "\n", { o: "dev", g: "dev", m: 0o600 });
        FS.write(w.hosts.laptop, "/home/dev/launch/README.txt", `Welcome to Nimbus Cloud!\n\n  Server:    ${HOST}\n  Public IP: ${IP}\n  Login:     root\n  Password:  launch-day-2026\n\nLaunch checklist from the team:\n  1. Log in with SSH keys only. Work as a user called deploy (with sudo), not root.\n  2. No root logins, no passwords over SSH. Firewall: only SSH, HTTP and HTTPS.\n  3. Run the stack with Docker Compose in /srv/shop: caddy + web (ghcr.io/you/catshop) + db (postgres).\n     Registry token (read-only): in ~/launch/ghcr-token.txt\n  4. Point ${DOMAIN} at the server. It must answer over HTTPS.\n  5. Back up the database every night with cron, keep 14 days, and log the job's output.\n`, { o: "dev" });
      }
      return `Read \`~/launch/README.txt\`. The server is ${HOST} (${IP}).`;
    },
    tasks: [
      { id: "access", text: "Log in with your key and set up a `deploy` user with sudo that you can SSH into", check: w => { const h = w.hosts[HOST]; if (!h || !h.users.deploy) return false; const pub = (FS.read(w.hosts.laptop, "/home/dev/.ssh/id_ed25519.pub") || "").split(" ")[1]; return h.users.deploy.groups.includes("sudo") && !!pub && (FS.read(h, "/home/deploy/.ssh/authorized_keys") || "").includes(pub); } },
      { id: "harden", text: "Lock it down: no root or password logins over SSH (in effect), and a firewall allowing only 22, 80 and 443", check: w => { const h = w.hosts[HOST]; if (!h) return false; const e = (h.sshdActive) || Sim.sshd.eff(h); const eff = Sim.sshd.eff(h); const A = p => Sim.fw.allows(h, p, "192.168.1.23"); return /^no$/i.test(eff.permitrootlogin) && /^no$/i.test(eff.passwordauthentication) && /^no$/i.test(String(e.permitrootlogin || eff.permitrootlogin)) && h.ufw.on && A(22) && A(80) && A(443) && !A(5432) && !A(3000) && !A(8080); } },
      { id: "stack", text: "Run caddy, web and db with Docker Compose in `/srv/shop`", check: w => ["caddy", "web", "db"].every(s => ctr(w, s)) },
      { id: "live", text: `Point \`${DOMAIN}\` at ${HOST} and prove it answers over HTTPS from your laptop`, check: (w, H) => E.zone(w).records.some(r => r.name === "store" && r.type === "A" && r.value === IP) && H.logs().some(l => l.host === "laptop" && new RegExp(`curl\\b.*https://${DOMAIN.replace(/\./g, "\\.")}`).test(l.cmd) && /"status":"ok"/.test(l.out)) },
      { id: "backup", text: "Back up the database every night with cron (logged, 14 days kept), and see the first backup land", check: (w, H) => { const h = w.hosts[HOST]; if (!h) return false; const ct = ((h.crontabs || {}).deploy || "") + ((h.crontabs || {}).root || ""); const run = (w.cronRuns || []).some(r => r.host === HOST && /pg_dump/.test(r.cmd) && r.code === 0 && r.t >= H.t0); const files = Object.keys(h.fs).filter(k => /\.sql$/.test(k) && h.fs[k].t === "f" && (h.fs[k].c || "").length > 20); return /pg_dump/.test(ct) && /-mtime\s+\+1[34]\b/.test(ct) && /2>>|>>|2>&1/.test(ct) && run && files.length > 0; } }
    ],
    quiz: { q: "Which three TCP ports should the launch server accept from the internet?", a: /^(22\D+80\D+443|22\D+443\D+80|80\D+443\D+22|80\D+22\D+443|443\D+80\D+22|443\D+22\D+80)$/, why: "22 for SSH (ideally limited further), 80 for HTTP (Caddy uses it for certificates and redirects), 443 for HTTPS. The database and the app's own port stay private on the Compose network." },
    hints: ["Start like Keys to the kingdom and Lock the door: `ssh-copy-id root@launch1`, `adduser deploy`, `usermod -aG sudo deploy`, copy your key to deploy (`rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy` as root, or `ssh-copy-id deploy@launch1`). Then `sshd_config` and the file in `sshd_config.d` (check with `sshd -T`), `systemctl reload ssh`, and `ufw allow OpenSSH`, `ufw allow 80,443/tcp`, `ufw enable`.", "Like the Self-hosting mission: install `docker.io docker-compose-plugin`, add deploy to the docker group, copy `~/launch/ghcr-token.txt` over with scp and log in to ghcr.io with `--password-stdin < ghcr-token.txt` (then delete the copy), write compose.yaml and a Caddyfile for store.catshop.example in /srv/shop, `docker compose up -d`. Then `dnsctl add catshop.example A store 203.0.113.95` [sim].", "Backups: as deploy, `mkdir -p ~/backups` and a crontab line like `0 3 * * * docker compose -f /srv/shop/compose.yaml exec -T db pg_dump -U catshop catshop > /home/deploy/backups/shop-$(date +\\%F).sql 2>> /home/deploy/backups/backup.log`, plus a `find ... -mtime +14 -delete` line. `timewarp 03:31` [sim] and check."],
    solution: ["cat launch/README.txt", "ssh-copy-id root@launch1", "yes", "launch-day-2026", "ssh root@launch1", "adduser deploy", "deploy-Pa55", "deploy-Pa55", "usermod -aG sudo deploy", "mkdir -p /home/deploy/.ssh", "cp /root/.ssh/authorized_keys /home/deploy/.ssh/", "chown -R deploy:deploy /home/deploy/.ssh", "chmod 700 /home/deploy/.ssh", "nano /etc/ssh/sshd_config", { edit: "/etc/ssh/sshd_config", text: SSHD_HARDENED }, "nano /etc/ssh/sshd_config.d/50-cloud-init.conf", { edit: "/etc/ssh/sshd_config.d/50-cloud-init.conf", text: "PasswordAuthentication no\n" }, "sshd -T | grep -i -E 'permitrootlogin|passwordauthentication'", "sshd -t", "systemctl reload ssh", "ufw allow OpenSSH", "ufw allow 80/tcp", "ufw allow 443/tcp", "ufw enable", "y", "ufw status", "exit", "ssh deploy@launch1", "sudo apt update", "sudo apt install -y docker.io docker-compose-plugin", "sudo usermod -aG docker deploy", "exit", "scp ~/launch/ghcr-token.txt deploy@launch1:", "ssh deploy@launch1", "docker login ghcr.io -u you --password-stdin < ~/ghcr-token.txt", "rm ~/ghcr-token.txt", "sudo mkdir -p /srv/shop", "sudo chown deploy:deploy /srv/shop", "cd /srv/shop", "nano compose.yaml", { edit: "/srv/shop/compose.yaml", text: COMPOSE }, "nano Caddyfile", { edit: "/srv/shop/Caddyfile", text: CADDY }, "nano .env", { edit: "/srv/shop/.env", text: Sim.VPS_ENV }, "chmod 600 .env", "docker compose up -d", "docker compose ps", "mkdir -p /home/deploy/backups", "nano /home/deploy/mycron", { edit: "/home/deploy/mycron", text: CRON }, "crontab /home/deploy/mycron", "exit", `dnsctl add catshop.example A store ${IP}`, "sleep 30", `curl -s https://${DOMAIN}/health`, "timewarp 03:31", "ssh deploy@launch1", "ls -l /home/deploy/backups", "exit", { answer: "22, 80, 443" }]
  });
}
