/* ===================== Academy missions: stages 4–5 =====================
   CI/CD hardening (pipelines, scan gates, PRs, approvals, rollback) and self-hosting on your own VPS. */
const WF_HEAD = "name: ci\n\non:\n  push:\n    branches: [main]\n  pull_request:\n\npermissions:\n  contents: read\n  packages: write\n\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v5\n      - uses: actions/setup-node@v5\n        with:\n          node-version: 22\n      - run: npm ci\n      - run: npm test\n\n";
const WF1 = WF_HEAD + "  build:\n    needs: test\n    if: github.event_name == 'push'\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v5\n      - uses: docker/login-action@v3\n        with:\n          registry: ghcr.io\n          username: ${{ github.actor }}\n          password: ${{ secrets.GITHUB_TOKEN }}\n      - uses: docker/build-push-action@v6\n        with:\n          context: .\n          push: true\n          tags: ghcr.io/you/catshop:${{ github.sha }}\n          build-args: APP_VERSION=${{ github.sha }}\n";
const WF_BUILD_SCAN = "  build:\n    needs: test\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v5\n      - uses: docker/login-action@v3\n        if: github.event_name == 'push'\n        with:\n          registry: ghcr.io\n          username: ${{ github.actor }}\n          password: ${{ secrets.GITHUB_TOKEN }}\n      - name: Build\n        uses: docker/build-push-action@v6\n        with:\n          context: .\n          push: false\n          tags: ghcr.io/you/catshop:${{ github.sha }}\n          build-args: APP_VERSION=${{ github.sha }}\n      - name: Scan the image\n        uses: aquasecurity/trivy-action@0.28.0\n        with:\n          image-ref: ghcr.io/you/catshop:${{ github.sha }}\n          severity: CRITICAL,HIGH\n          exit-code: \"1\"\n      - name: Push\n        if: github.event_name == 'push'\n        run: docker push ghcr.io/you/catshop:${{ github.sha }}\n";
const WF2 = WF_HEAD + WF_BUILD_SCAN;
const WF_DEPLOY = "\n  deploy-staging:\n    needs: build\n    if: github.ref == 'refs/heads/main'\n    runs-on: ubuntu-latest\n    environment: staging\n    env:\n      PAWKU_TOKEN: ${{ secrets.PAWKU_TOKEN }}\n    steps:\n      - run: pawku deploy --app catshop-staging --image ghcr.io/you/catshop:${{ github.sha }}\n      - name: Smoke test staging\n        run: curl -fsS https://catshop-staging.pawku.example/health | grep ${{ github.sha }}\n\n  deploy-production:\n    needs: deploy-staging\n    runs-on: ubuntu-latest\n    environment: production\n    env:\n      PAWKU_TOKEN: ${{ secrets.PAWKU_TOKEN }}\n    steps:\n      - run: pawku deploy --app catshop-prod --image ghcr.io/you/catshop:${{ github.sha }}\n      - name: Smoke test production\n        run: curl -fsS https://catshop-prod.pawku.example/health | grep ${{ github.sha }}\n";
const WF3 = WF2 + WF_DEPLOY;
const WF5 = WF2 + "\n  deploy:\n    needs: build\n    if: github.ref == 'refs/heads/main'\n    runs-on: ubuntu-latest\n    steps:\n      - name: Deploy to the VPS over SSH\n        env:\n          SSH_KEY: ${{ secrets.VPS_SSH_KEY }}\n          HOST: ${{ secrets.VPS_HOST }}\n        run: |\n          mkdir -p ~/.ssh\n          echo \"$SSH_KEY\" > ~/.ssh/id_ed25519\n          chmod 600 ~/.ssh/id_ed25519\n          ssh-keyscan $HOST >> ~/.ssh/known_hosts\n          ssh deploy@$HOST \"cd /srv/catshop && TAG=${{ github.sha }} docker compose pull web && TAG=${{ github.sha }} docker compose up -d\"\n      - name: Smoke test\n        run: curl -fsS https://catshop.example/health | grep ${{ github.sha }}\n";
Sim.WF = { WF1, WF2, WF3, WF5 };
const PROTECTION = '{\n  "required_status_checks": { "strict": true, "contexts": ["test", "build"] },\n  "enforce_admins": true,\n  "required_pull_request_reviews": { "required_approving_review_count": 1 },\n  "restrictions": null\n}\n';
const REPO = "/home/dev/catshop";
const lapRepo = w => (w.hosts.laptop.repos || {})[REPO];
const mainFiles = w => (w.gh && w.gh.branches.main ? Sim.git.snap(w.gh.commits, w.gh.branches.main) : {});
const mainWorkflows = w => Object.entries(mainFiles(w)).filter(([p]) => p.startsWith(".github/workflows/")).map(([, t]) => t).join("\n");
// every job in every workflow on main, parsed (environment: can be "staging" or { name: staging, url: ... })
const mainJobs = w => Object.entries(mainFiles(w)).filter(([p]) => p.startsWith(".github/workflows/")).flatMap(([, t]) => { const y = Parse.yaml(t); return y.ok && y.value && y.value.jobs ? Object.values(y.value.jobs) : []; });
const runsSince = (w, t0, pred = () => true) => ((w.gh && w.gh.runs) || []).filter(r => r.t >= t0 && pred(r));
const ghSnapRun = (w, sha) => (w.gh.runs || []).find(r => r.sha === sha && r.event === "push" && r.branch === "main");

/* ---------- setup helpers ---------- */
// ~/catshop is a git repo whose main branch is on (simulated) GitHub
E.repo = w => {
  const lap = w.hosts.laptop; const gh = Sim.ensureGh(w); E.dockerfile(w, Sim.DOCKERFILE_2);
  if (!FS.read(lap, REPO + "/.gitignore") || !/\.env/.test(FS.read(lap, REPO + "/.gitignore"))) FS.write(lap, REPO + "/.gitignore", "node_modules/\n.env\n*.sql\n", { o: "dev" });
  lap.repos = lap.repos || {};
  let r = lap.repos[REPO];
  if (!r) { r = lap.repos[REPO] = { branch: "main", branches: { main: null }, commits: {}, staged: {}, remote: { name: "origin", url: "git@github.com:you/catshop.git" }, up: {} }; FS.mkdir(lap, REPO + "/.git", { o: "dev" }); }
  if (!r.remote) r.remote = { name: "origin", url: "git@github.com:you/catshop.git" };
  if (!gh.branches.main) {
    if (!r.branches.main) Sim.git.commit(w, r, Sim.git.tree(lap, REPO), "Initial commit: CatShop");
    Object.assign(gh.commits, JSON.parse(JSON.stringify(r.commits))); gh.branches.main = r.branches.main; r.up = { main: r.branches.main };
  }
  return r;
};
// put a file on main as a teammate's commit (then pull it locally)
E.onMain = (w, path, text, msg, author = "sam") => {
  const gh = Sim.ensureGh(w), files = mainFiles(w); if (files[path] === text) return false;
  const sha = Sim.git.sha(w, path + text + msg); gh.commits[sha] = { sha, parent: gh.branches.main, msg, files: { ...files, [path]: text }, author, t: w.tick }; gh.branches.main = sha;
  E.syncLocal(w); return true;
};
E.syncLocal = w => { const lap = w.hosts.laptop, r = lapRepo(w), gh = w.gh; Object.assign(r.commits, JSON.parse(JSON.stringify(gh.commits))); const from = Sim.git.snap(r.commits, r.branches[r.branch]); r.branch = "main"; r.branches.main = gh.branches.main; r.up = { ...(r.up || {}), main: gh.branches.main }; r.staged = {}; Sim.git.checkoutFiles(lap, REPO, from, Sim.git.snap(r.commits, gh.branches.main)); };
E.paas = w => {
  const P = Sim.ensurePaas(w); E.pkg(w, w.hosts.laptop, "pawku");
  for (const n of ["catshop-staging", "catshop-prod"]) if (!P.apps[n]) P.apps[n] = { releases: [], current: null, env: {}, domains: [] };
  if (!FS.read(w.hosts.laptop, "/home/dev/pawku-token.txt")) FS.write(w.hosts.laptop, "/home/dev/pawku-token.txt", P.token + "\n", { o: "dev", m: 0o600 });
  return P;
};
// play the pipeline until it settles (approving deployments), as if it ran earlier
E.settle = (w, max = 200) => { for (let i = 0; i < max; i++) { const busy = (w.gh.runs || []).some(r => r.status !== "completed"); if (!busy) break; Sim.gha.approveAll(w); Sim.tick(w, 1); } };
E.pipelineLive = w => {
  E.repo(w); const P = E.paas(w); const gh = w.gh;
  gh.secrets.PAWKU_TOKEN = gh.secrets.PAWKU_TOKEN || P.token;
  const wf = mainWorkflows(w);
  if (!/catshop-prod/.test(wf)) { E.onMain(w, ".github/workflows/ci.yml", WF3, "Deploy to staging, then production"); }
  if (/FROM node:22\n/.test(mainFiles(w).Dockerfile || "")) E.onMain(w, "Dockerfile", Sim.DOCKERFILE_2, "Use node:22-alpine");
  const prod = P.apps["catshop-prod"]; const live = prod.releases.find(r => r.v === prod.current);
  if (!live || live.version !== gh.branches.main || (live.app && live.app.bug)) { if (!ghSnapRun(w, gh.branches.main) || ghSnapRun(w, gh.branches.main).conclusion === "failure") Sim.gha.trigger(w, "push", "main", gh.branches.main); E.settle(w); }
  E.syncLocal(w);
};

/* ---------- Stage 4 ---------- */
M({
  id: "s4-pipeline", stage: 4, icon: "🤖", title: "Your first pipeline", xp: 110,
  story: "CatShop's code is on GitHub now. Every push should run the tests and, on main, build an image tagged with the commit SHA and push it to the registry, with no human in the loop.",
  why: "CI is your safety net and your factory. Tests run on every change, and every image says exactly which commit it came from, so you always know what's running and can go back.",
  setup(w) { Sim.ensure.home(w); E.repo(w); return "`~/catshop` is a git repo with `origin` on GitHub. Write `.github/workflows/ci.yml`, commit and push."; },
  tasks: [
    { id: "wf", text: "Write `.github/workflows/ci.yml`: on push to main and on pull requests, run `npm ci` and `npm test`", check: w => { const t = mainWorkflows(w); return /npm (ci|install)/.test(t) && /npm (run )?test/.test(t) && /pull_request/.test(t); } },
    { id: "push", text: "Commit the workflow and push it: GitHub starts a run", check: (w, H) => runsSince(w, H.t0, r => r.event === "push").length > 0 },
    { id: "green", text: "Watch the run go green (from the terminal, or the Pipeline tab)", check: (w, H) => runsSince(w, H.t0, r => r.event === "push" && r.conclusion === "success").length > 0 && H.ran(/^gh run (watch|view|list)/) },
    { id: "image", text: "On main, build and push `ghcr.io/you/catshop:<commit sha>`", check: w => { const repo = w.registry.repos["ghcr.io/you/catshop"]; return !!repo && Object.keys(repo.tags).some(t => w.gh && w.gh.commits[t]); } }
  ],
  quiz: { q: "Why tag images with the commit SHA instead of `latest`?", a: /exact|which (code|commit|version)|trace|immutable|roll ?back|know|unique|reproduc/i, why: "A SHA tag never moves: you know exactly which code is running and can redeploy any older one." },
  hints: ["`mkdir -p .github/workflows` then `nano .github/workflows/ci.yml`. Start with `name:`, `on:` (push to main + pull_request) and a `test` job: checkout, setup-node, `npm ci`, `npm test`.", "Add a `build` job with `needs: test` that logs in to ghcr.io with `${{ secrets.GITHUB_TOKEN }}` and uses `docker/build-push-action` with `tags: ghcr.io/you/catshop:${{ github.sha }}`. The workflow needs `permissions: packages: write`.", "`git add .github && git commit -m \"Add CI\" && git push`, then `gh run watch`."],
  solution: ["cd catshop", "mkdir -p .github/workflows", "nano .github/workflows/ci.yml", { edit: REPO + "/.github/workflows/ci.yml", text: WF1 }, "git add .github", "git commit -m 'Add CI: tests, then build and push the image'", "git push", "gh run watch", "gh run list", { answer: "so you know exactly which commit is running and can roll back" }]
});
M({
  id: "s4-gates", stage: 4, icon: "🚧", title: "Gates: scans and pull requests", xp: 130,
  story: "Sam switched the base image back to `node:22` to \"fix\" something, and pushed straight to main. Add a security scan that blocks vulnerable images, then protect main so every change goes through a pull request with green checks.",
  why: "Gates turn \"please be careful\" into rules a robot enforces: no merge without passing tests and a clean scan, and no lone pushes to the branch that deploys.",
  setup(w) { Sim.ensure.home(w); E.repo(w); if (!/docker\/build-push-action/.test(mainWorkflows(w))) E.onMain(w, ".github/workflows/ci.yml", WF1, "Add CI"); E.onMain(w, "Dockerfile", Sim.DOCKERFILE_2.replace("FROM node:22-alpine", "FROM node:22").replace(/HEALTHCHECK.*\n/, ""), "Use the full node image to fix the build"); return "Sam pushed a Dockerfile change to main (already pulled into ~/catshop)."; },
  tasks: [
    { id: "scan", text: "Add a Trivy scan after the build that fails on HIGH or CRITICAL (`exit-code: 1`)", check: w => /trivy/.test(mainWorkflows(w) + Object.values((lapRepo(w) || { commits: {} }).commits).map(c => c.files[".github/workflows/ci.yml"] || "").join("")) && /exit-code:?\s*["']?1\b/.test(mainWorkflows(w) + Object.values((lapRepo(w) || { commits: {} }).commits).map(c => c.files[".github/workflows/ci.yml"] || "").join("")) },
    { id: "caught", text: "Push it: the gate catches the vulnerable `node:22` image and the run fails", check: (w, H) => runsSince(w, H.t0).some(r => r.jobs.some(j => j.steps.some(s => /scan|trivy/i.test(s.name) && s.conclusion === "failure"))) },
    { id: "fixed", text: "Fix the Dockerfile (a slim base) and get a green run", check: (w, H) => runsSince(w, H.t0, r => r.conclusion === "success").some(r => r.jobs.some(j => j.steps.some(s => /scan|trivy/i.test(s.name) && s.conclusion === "success"))) },
    { id: "protect", text: "Protect `main`: require pull requests and passing checks", check: w => { const p = w.gh && w.gh.protection.main; return !!p && p.requirePR && p.checks.length > 0; } },
    { id: "pr", text: "Ship a small change through a pull request: branch, push, open the PR, green checks, merge", check: (w, H) => (w.gh.prs || []).some(p => p.state === "MERGED" && p.merged >= H.t0) }
  ],
  quiz: { q: "Why block direct pushes to main?", a: /review|check|test|break|accident|mistake|deploy|gate/i, why: "main deploys. A PR makes sure every change is tested, scanned and seen by a second pair of eyes first." },
  hints: ["In the build job: build without pushing (`push: false`), then `aquasecurity/trivy-action` with `image-ref`, `severity: CRITICAL,HIGH` and `exit-code: \"1\"`, then push only on main (`if: github.event_name == 'push'`).", "When it fails, read why: `gh run view --log-failed`. Then use `FROM node:22-alpine` and push again.", "Write `protection.json` with `required_status_checks` (contexts test, build), `enforce_admins`, `required_pull_request_reviews` (1 approval) and `restrictions: null`, then `gh api -X PUT repos/you/catshop/branches/main/protection --input protection.json`.", "`git switch -c my-change`, edit, commit, `git push -u origin my-change`, `gh pr create --fill`, `gh pr checks --watch`, then `gh pr merge --squash --delete-branch`. Sam approves when the checks are green."],
  solution: ["cd catshop", "git pull", "cat Dockerfile", "nano .github/workflows/ci.yml", { edit: REPO + "/.github/workflows/ci.yml", text: WF2 }, "git commit -am 'Scan images with Trivy before pushing'", "git push", "gh run watch", "gh run view --log-failed", "nano Dockerfile", { edit: REPO + "/Dockerfile", text: Sim.DOCKERFILE_2 }, "git commit -am 'Use node:22-alpine'", "git push", "gh run watch", "nano protection.json", { edit: REPO + "/protection.json", text: PROTECTION }, "gh api -X PUT repos/you/catshop/branches/main/protection --input protection.json", "git switch -c readme-ci-note", "nano README.md", { edit: REPO + "/README.md", text: "# CatShop\nToys your cat will ignore in favour of the box.\n\nEvery change goes through a pull request: tests, a Trivy scan and a review.\n" }, "git commit -am 'Explain the PR workflow in the README'", "git push -u origin readme-ci-note", "gh pr create --fill", "gh pr checks --watch", "gh pr merge --squash --delete-branch", "gh run watch", "git switch main", "git pull", { answer: "so every change is tested, scanned and reviewed before it deploys" }]
});
M({
  id: "s4-envs", stage: 4, icon: "🚦", title: "Staging, then production (with approval)", xp: 130,
  story: "CatShop runs on Pawku, a PaaS, with two apps: catshop-staging and catshop-prod. Make main deploy to staging automatically, smoke-test it, and wait for a human to approve production.",
  why: "Staging catches the problems tests can't. A manual approval gives a human one last look, and the smoke test proves each deploy really works.",
  setup(w) { Sim.ensure.home(w); E.repo(w); E.paas(w); if (!/trivy/.test(mainWorkflows(w))) E.onMain(w, ".github/workflows/ci.yml", WF2, "Scan images"); if (/FROM node:22\n/.test(mainFiles(w).Dockerfile || "")) E.onMain(w, "Dockerfile", Sim.DOCKERFILE_2, "Use node:22-alpine"); E.syncLocal(w); return "Your Pawku token is in `~/pawku-token.txt`. The production environment on GitHub requires your approval."; },
  tasks: [
    { id: "secret", text: "Store the Pawku token as a GitHub secret named `PAWKU_TOKEN`", check: w => w.gh && w.gh.secrets.PAWKU_TOKEN && w.gh.secrets.PAWKU_TOKEN.trim() === w.paas.token },
    { id: "jobs", text: "Add `deploy-staging` and `deploy-production` jobs with `environment:` set, each followed by a smoke test", check: w => { const jobs = mainJobs(w); const envJob = name => jobs.find(j => j && (j.environment === name || (j.environment && j.environment.name === name)) && /pawku\s+deploy/.test(JSON.stringify(j.steps || []))); return !!envJob("staging") && !!envJob("production"); } },
    { id: "staging", text: "A push to main deploys to staging and the smoke test passes", check: w => { const a = w.paas && w.paas.apps["catshop-staging"]; const live = a && a.releases.find(r => r.v === a.current); return !!live && !!w.gh.commits[live.version]; } },
    { id: "approve", text: "Approve the production deployment (Pipeline tab, or the CLI)", check: (w, H) => runsSince(w, H.t0).some(r => r.jobs.some(j => j.env === "production" && j.approved)) },
    { id: "prod", text: "Production runs the commit that's on main", check: w => { const a = w.paas && w.paas.apps["catshop-prod"]; const live = a && a.releases.find(r => r.v === a.current); return !!live && live.version === w.gh.branches.main; } }
  ],
  quiz: { q: "Why deploy to staging before production?", a: /test|catch|safe|verif|before (users|customers)|real|bug|break|problem/i, why: "Staging is a rehearsal on production-like infrastructure: problems show up there, not in front of customers." },
  hints: ["`gh secret set PAWKU_TOKEN < ~/pawku-token.txt`. You can also try the CLI yourself: `pawku login --token $(cat ~/pawku-token.txt)` then `pawku apps`.", "Each deploy job: `needs:` the previous one, `environment: staging` (or production), `env: PAWKU_TOKEN: ${{ secrets.PAWKU_TOKEN }}`, a `pawku deploy --app ... --image ghcr.io/you/catshop:${{ github.sha }}` step, and a smoke test like `curl -fsS https://catshop-staging.pawku.example/health | grep ${{ github.sha }}`.", "If main is protected, ship it through a PR. Then `gh run watch` stops at the approval. Approve in the Pipeline tab (or `gh run approve` [sim]) and watch again."],
  solution: ["cd catshop", "git switch main", "git pull", "gh secret set PAWKU_TOKEN < ~/pawku-token.txt", "pawku login --token $(cat ~/pawku-token.txt)", "pawku apps", "git switch -c deploy-pipeline", "nano .github/workflows/ci.yml", { edit: REPO + "/.github/workflows/ci.yml", text: WF3 }, "git commit -am 'Deploy to staging, then production with approval'", "git push -u origin deploy-pipeline", "gh pr create --fill", "gh pr checks --watch", "gh pr merge --squash --delete-branch", "gh run watch", "gh run approve", "gh run watch", "curl -s https://catshop-prod.pawku.example/health", { answer: "to catch problems before customers see them" }]
});
const BAD_SERVER = js => js.replace('if (req.url === "/api/orders")', '// Faster cart totals: cache prices in memory  BUG:500\n  if (req.url === "/api/orders")');
M({
  id: "s4-rollback", stage: 4, icon: "⏪", title: "Bad deploy? Roll back, no panic", xp: 150,
  where: [{ k: "Staging", v: "https://catshop-staging.pawku.example" }],
  story: "Your change \"faster cart totals\" is ready in ~/catshop. The tests pass and the smoke test checks /health... ship it. Then check the real pages in production. If something's wrong, roll back first and fix second.",
  why: "Every team ships a bad release eventually. What matters is noticing fast, restoring service in seconds (rollback), then fixing properly (revert) without heroics.",
  setup(w) { Sim.ensure.home(w); E.pipelineLive(w); const lap = w.hosts.laptop, js = FS.read(lap, REPO + "/server.js"); if (!/BUG:500/.test(js)) FS.write(lap, REPO + "/server.js", BAD_SERVER(js), { o: "dev" }); return "Your uncommitted change is in server.js (see `git diff`). Production is healthy right now."; },
  tasks: [
    { id: "ship", text: "Ship the change all the way to production (PR, merge, approve)", check: w => { const a = w.paas.apps["catshop-prod"]; return a.releases.some(r => r.app && r.app.bug === "500" && !r.rollbackOf); } },
    { id: "notice", text: "Check a real page in production, e.g. `/api/toys`. Something's wrong.", check: (w, H) => H.out(/curl\b.*catshop-prod\.pawku\.example\/(api|$)/, /Internal Server Error|"error"|\b500\b/) },
    { id: "rollback", text: "Restore service fast: roll production back to the previous release", check: (w, H) => { const a = w.paas.apps["catshop-prod"]; return a.releases.some(r => r.rollbackOf && r.t >= H.t0); } },
    { id: "revert", text: "Fix forward: undo the bad commit with a new commit, and ship it through the pipeline", check: (w, H) => { const gh = w.gh; const head = gh.commits[gh.branches.main]; const a = w.paas.apps["catshop-prod"]; const live = a.releases.find(r => r.v === a.current); return /Revert|revert/.test(Object.values(gh.commits).filter(c => c.t >= H.t0).map(c => c.msg).join(" ")) && !!live && live.version === gh.branches.main && !(live.app && live.app.bug) && !/BUG:500/.test(head.files["server.js"] || ""); } }
  ],
  quiz: { q: "During an outage, what's usually faster: fixing the bug, or rolling back?", a: /roll(ing)?[ -]?back/i, why: "Rolling back to a known-good release takes seconds. Fix the bug calmly afterwards." },
  hints: ["Ship it like any change: branch, commit, push, `gh pr create --fill`, `gh pr checks --watch`, merge, `gh run watch`, approve, watch.", "`curl -s https://catshop-prod.pawku.example/api/toys`. A 500! The smoke test only checked /health.", "`pawku login --token $(cat ~/pawku-token.txt)` if you haven't yet. `pawku releases --app catshop-prod` shows the history, and `pawku rollback --app catshop-prod` goes back one release in seconds.", "Then `git switch main && git pull`, `git switch -c revert-cart`, `git revert HEAD`, push, open a PR and ship it. Bonus: make the smoke test hit /api/toys too."],
  solution: ["cd catshop", "git diff", "git switch -c faster-cart", "git commit -am 'Faster cart totals'", "git push -u origin faster-cart", "gh pr create --fill", "gh pr checks --watch", "gh pr merge --squash --delete-branch", "gh run watch", "gh run approve", "gh run watch", "curl -s https://catshop-prod.pawku.example/health", "curl -s https://catshop-prod.pawku.example/api/toys", "pawku login --token $(cat ~/pawku-token.txt)", "pawku releases --app catshop-prod", "pawku rollback --app catshop-prod", "curl -s https://catshop-prod.pawku.example/api/toys", "git switch main", "git pull", "git switch -c revert-cart", "git revert HEAD", "git push -u origin revert-cart", "gh pr create --fill", "gh pr checks --watch", "gh pr merge --squash --delete-branch", "gh run watch", "gh run approve", "gh run watch", "curl -s https://catshop-prod.pawku.example/api/toys", { answer: "rolling back" }]
});

/* ---------- Stage 5 ---------- */
const GHCR_TOKEN = "ghp_simCatShopReadPackages2026";
const VPS_COMPOSE = "services:\n  caddy:\n    image: caddy:2\n    ports:\n      - \"80:80\"\n      - \"443:443\"\n    volumes:\n      - ./Caddyfile:/etc/caddy/Caddyfile\n      - caddy_data:/data\n    restart: unless-stopped\n    depends_on:\n      - web\n\n  web:\n    image: ghcr.io/you/catshop:${TAG:-latest}\n    environment:\n      DATABASE_URL: postgres://catshop:${POSTGRES_PASSWORD}@db:5432/catshop\n    restart: unless-stopped\n    depends_on:\n      db:\n        condition: service_healthy\n\n  db:\n    image: postgres:16-alpine\n    environment:\n      POSTGRES_USER: catshop\n      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}\n      POSTGRES_DB: catshop\n    volumes:\n      - dbdata:/var/lib/postgresql/data\n    restart: unless-stopped\n    healthcheck:\n      test: [\"CMD-SHELL\", \"pg_isready -U catshop\"]\n      interval: 5s\n\nvolumes:\n  dbdata:\n  caddy_data:\n";
const VPS_CADDY = "catshop.example {\n\treverse_proxy web:3000\n}\n";
Sim.VPS_COMPOSE = VPS_COMPOSE;
// the database password lives in .env next to compose.yaml (readable only by deploy), never in compose.yaml itself
const VPS_ENV = "# secrets for compose.yaml: chmod 600, never commit\nPOSTGRES_PASSWORD=Kq7vR2pX9mLw4tZs8bNc3hJd\n";
Sim.VPS_ENV = VPS_ENV;
const vpsSecretOk = (h, dir) => { const t = FS.read(h, dir + "/compose.yaml") || "", env = FS.get(h, dir + "/.env"); return !!env && /^POSTGRES_PASSWORD=.{12,}$/m.test(env.c || "") && (env.m & 0o077) === 0 && !/POSTGRES_PASSWORD:\s*(?!\$\{)\S/.test(t) && !/postgres:\/\/[^:\s]+:(?!\$\{)[^@\s]+@/.test(t); };
Sim.vpsSecretOk = vpsSecretOk;
E.vps1 = w => { const h = E.vm(w, "vps1", { ip: "203.0.113.30", priv: "10.0.2.30", vnet: "nimbus-ams1", label: "vps1 (your server)", memMb: 2048, diskGb: 40 }); E.deployUser(w, h); E.etcHosts(w, w.hosts.laptop, "vps1", "203.0.113.30"); return h; };
E.registryImage = w => {
  const repo = w.registry.repos["ghcr.io/you/catshop"];
  if (repo && repo.tags.latest) return;
  const lap = w.hosts.laptop; E.dockerfile(w, Sim.DOCKERFILE_2);
  const ver = (w.gh && w.gh.branches.main) || "v1";
  const x = Sim.ctx(w, { host: "laptop", user: "dev", cwd: REPO, env: { HOME: "/home/dev" } });
  const saveCache = lap.docker.cache; Sim.docker.build(x, ".", { tags: ["ghcr.io/you/catshop:latest"], args: { APP_VERSION: ver } }); lap.docker.cache = saveCache;
  const img = Sim.docker.findImage(lap.docker, "ghcr.io/you/catshop:latest");
  Sim.registry.push(w, "ghcr.io/you/catshop", "latest", img); if (ver !== "v1") Sim.registry.push(w, "ghcr.io/you/catshop", ver, img);
};
E.vpsStack = w => {
  const h = E.vps1(w); E.pkg(w, h, "docker"); E.user(w, h, "deploy", { groups: ["docker"] });
  FS.mkdir(h, "/srv/catshop", { o: "deploy" });
  if (!FS.read(h, "/srv/catshop/.env")) FS.write(h, "/srv/catshop/.env", VPS_ENV, { o: "deploy", g: "deploy", m: 0o600 });
  if (!FS.read(h, "/srv/catshop/compose.yaml")) FS.write(h, "/srv/catshop/compose.yaml", VPS_COMPOSE, { o: "deploy" });
  if (!FS.read(h, "/srv/catshop/Caddyfile")) FS.write(h, "/srv/catshop/Caddyfile", VPS_CADDY, { o: "deploy" });
  h.docker.logins["ghcr.io"] = "you"; E.registryImage(w);
  const up = Object.values(h.docker.ctrs).filter(c => c.project === "catshop" && c.state === "running");
  E.zone(w); const z = w.dns.zones["catshop.example"]; z.records = z.records.filter(r => !(r.name === "@" && r.type === "A")); z.records.push({ name: "@", type: "A", ttl: 300, value: "203.0.113.30" });
  w.hosts.laptop.dnsCache = {};
  if (up.length < 3) { const x = Sim.ctx(w, { host: "vps1", user: "deploy", cwd: "/srv/catshop", env: { HOME: "/home/deploy" } }); Sim.docker.compose(x, ["up", "-d"]); }
  for (let i = 0; i < 12; i++) Sim.tick(w, 1);
  const caddy = Object.values(h.docker.ctrs).find(c => c.svc === "caddy" && c.caddy); if (caddy) Sim.caddy.obtain(w, caddy);
  Net.request(w, h, "https://catshop.example/api/orders", { inner: true, insecure: true });
  return h;
};
const vpsCtr = (w, svc) => { const h = w.hosts.vps1; return h && h.docker ? Object.values(h.docker.ctrs).find(c => c.project === "catshop" && c.svc === svc && c.state === "running") : null; };
const vpsOrders = w => { const c = vpsCtr(w, "db"); const p = c && c.procs.find(q => q.kind === "pg"); const db = p && p.pg.vol.data.dbs && p.pg.vol.data.dbs.catshop; return db && db.tables.orders ? db.tables.orders.rows.length : 0; };
M({
  id: "s5-vps", stage: 5, icon: "🏠", title: "Your own server: Compose + Caddy + Postgres", xp: 140,
  story: "Pawku is great, but you want to understand (and pay less for) the whole stack. Run CatShop on your own VPS, vps1: Caddy for HTTPS, the app from your registry and Postgres, all with Docker Compose. Then move catshop.example over.",
  why: "This is the \"simple road\" lots of real companies run on: one server, Compose, a reverse proxy with automatic TLS, and a database on a volume.",
  setup(w) { Sim.ensure.home(w); E.vps1(w); E.registryImage(w); E.zone(w); Sim.ensure.record(w, "@", "A", "203.0.113.10"); FS.write(w.hosts.laptop, "/home/dev/ghcr-token.txt", GHCR_TOKEN + "\n", { o: "dev", m: 0o600 }); return "vps1 (203.0.113.30) is fresh. A read-only registry token is in `~/ghcr-token.txt` on your laptop."; },
  tasks: [
    { id: "docker", text: "Install Docker and the Compose plugin on vps1, and let `deploy` use it", check: w => { const h = w.hosts.vps1; return !!h.pkgs.docker && h.users.deploy.groups.includes("docker"); } },
    { id: "login", text: "Log vps1 in to ghcr.io with the token (without putting it on the command line)", check: w => !!(w.hosts.vps1.docker && w.hosts.vps1.docker.logins["ghcr.io"]) },
    { id: "files", text: "On vps1, create the folder `/srv/catshop` (owned by `deploy`). In it, write `compose.yaml` (caddy, web from ghcr.io, db with a volume) and a `Caddyfile`", check: w => { const t = FS.read(w.hosts.vps1, "/srv/catshop/compose.yaml"); const y = t && Parse.yaml(t); if (!y || !y.ok || !y.value || !y.value.services) return false; const s = Object.values(y.value.services); return s.some(v => v && /^caddy/.test(v.image || "")) && s.some(v => v && /ghcr\.io\/you\/catshop/.test(v.image || "")) && s.some(v => v && /^postgres/.test(v.image || "")) && !!FS.read(w.hosts.vps1, "/srv/catshop/Caddyfile"); } },
    { id: "secret", text: "Keep the database password out of compose.yaml: put it in `/srv/catshop/.env` that only deploy can read (`chmod 600`)", check: w => vpsSecretOk(w.hosts.vps1, "/srv/catshop") },
    { id: "up", text: "Start the stack: caddy, web and db running", check: w => ["caddy", "web", "db"].every(s => vpsCtr(w, s)) },
    { id: "dns", text: "Point `catshop.example` at vps1 (203.0.113.30)", check: w => E.zone(w).records.some(r => r.name === "@" && r.type === "A" && r.value === "203.0.113.30") },
    { id: "https", text: "From your laptop: `https://catshop.example/health` answers from vps1", check: (w, H) => H.logs().some(l => l.host === "laptop" && /curl\b.*https:\/\/catshop\.example/.test(l.cmd) && /"status":"ok"/.test(l.out)) && !!vpsCtr(w, "caddy") && !!(vpsCtr(w, "caddy").caddy || {}).certs?.["catshop.example"] }
  ],
  quiz: { q: "Why does only Caddy publish ports, and not the app or the database?", a: /expos|attack|internet|private|only.*(proxy|caddy)|safe|reach|public/i, why: "Only the front door faces the internet. The app and database are reachable only on the Compose network." },
  hints: ["`ssh deploy@vps1`, `sudo apt install -y docker.io docker-compose-plugin`, `sudo usermod -aG docker deploy`, then log out and in again.", "`sudo mkdir -p /srv/catshop && sudo chown deploy:deploy /srv/catshop`. In compose.yaml: caddy publishes 80 and 443 and mounts `./Caddyfile`; web uses `image: ghcr.io/you/catshop:${TAG:-latest}`; db is postgres with a named volume and a healthcheck.", "Never write the database password in compose.yaml (it ends up in Git and in backups). Use `POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}` in compose.yaml, and put the real value in `.env` next to it: `echo \"POSTGRES_PASSWORD=$(openssl rand -hex 24)\" > .env && chmod 600 .env`. Compose reads `.env` by itself. Caddyfile: `catshop.example {` / `reverse_proxy web:3000` / `}`. Copy the token over from your laptop (`scp ~/ghcr-token.txt deploy@vps1:`), then on vps1 `docker login ghcr.io -u you --password-stdin < ~/ghcr-token.txt` and delete the copy: typing the token in a command would save it in your shell history. Then `docker compose up -d`.", "Back on your laptop: `dnsctl set catshop.example A @ 203.0.113.30`. Your laptop may have cached the old IP: `sudo resolvectl flush-caches`. Caddy retries the certificate every ~20s."],
  solution: ["scp ~/ghcr-token.txt deploy@vps1:", "ssh deploy@vps1", "sudo apt update", "sudo apt install -y docker.io docker-compose-plugin", "sudo usermod -aG docker deploy", "exit", "ssh deploy@vps1", "sudo mkdir -p /srv/catshop", "sudo chown deploy:deploy /srv/catshop", "cd /srv/catshop", "nano compose.yaml", { edit: "/srv/catshop/compose.yaml", text: VPS_COMPOSE }, "nano Caddyfile", { edit: "/srv/catshop/Caddyfile", text: VPS_CADDY }, "nano .env", { edit: "/srv/catshop/.env", text: VPS_ENV }, "chmod 600 .env", "ls -l .env", "docker login ghcr.io -u you --password-stdin < ~/ghcr-token.txt", "rm ~/ghcr-token.txt", "docker compose up -d", "docker compose ps", "exit", "dnsctl set catshop.example A @ 203.0.113.30", "sudo resolvectl flush-caches", "sleep 24", "curl -s https://catshop.example/health", { answer: "so only the proxy is exposed to the internet" }]
});
M({
  id: "s5-cideploy", stage: 5, icon: "🚀", title: "CI deploys to your server over SSH", xp: 150,
  story: "Deploying by hand is how mistakes happen. Give GitHub Actions its own SSH key for vps1 and let every push to main pull the new image and restart the stack, then smoke-test the live site.",
  why: "Push-to-deploy on your own server: the same loop as a PaaS, but you can see every moving part. The pipeline gets its own key, which you can revoke without touching yours.",
  setup(w) { Sim.ensure.home(w); E.repo(w); E.vpsStack(w); const gh = w.gh; if (!/trivy/.test(mainWorkflows(w))) E.onMain(w, ".github/workflows/ci.yml", WF2, "Scan images"); if (/FROM node:22\n/.test(mainFiles(w).Dockerfile || "")) E.onMain(w, "Dockerfile", Sim.DOCKERFILE_2, "Use node:22-alpine"); E.syncLocal(w); return "The stack runs on vps1. Now automate the deploy."; },
  tasks: [
    { id: "key", text: "Make a key pair just for CI, at `~/.ssh/catshop_ci`, with no passphrase", check: w => !!FS.read(w.hosts.laptop, "/home/dev/.ssh/catshop_ci") },
    { id: "auth", text: "Authorize its public key for `deploy` on vps1", check: w => { const pub = FS.read(w.hosts.laptop, "/home/dev/.ssh/catshop_ci.pub"); return !!pub && (FS.read(w.hosts.vps1, "/home/deploy/.ssh/authorized_keys") || "").includes(pub.split(" ")[1]); } },
    { id: "secrets", text: "Save `VPS_SSH_KEY` (the private key) and `VPS_HOST` as GitHub secrets", check: w => { const s = w.gh.secrets; const priv = FS.read(w.hosts.laptop, "/home/dev/.ssh/catshop_ci"); return !!s.VPS_SSH_KEY && !!priv && s.VPS_SSH_KEY.trim() === priv.trim() && !!s.VPS_HOST; } },
    { id: "deploy", text: "Add a deploy job that SSHes in, pulls the new image and restarts the stack", check: (w, H) => runsSince(w, H.t0, r => r.event === "push" && r.branch === "main").some(r => r.jobs.some(j => /deploy/i.test(j.id) && j.conclusion === "success")) },
    { id: "live", text: "The live site reports the commit that's on main", check: (w, H) => H.logs().some(l => l.host === "laptop" && /curl\b.*catshop\.example\/health/.test(l.cmd) && l.out.includes(w.gh.branches.main)) }
  ],
  quiz: { q: "Why give CI its own key instead of reusing your personal one?", a: /revok|rotat|limit|least|separat|leak|blast|only|scope/i, why: "If the CI key leaks you revoke just that key. It can only do what CI needs, and your own access is untouched." },
  hints: ["`ssh-keygen -t ed25519 -f ~/.ssh/catshop_ci -N \"\" -C github-actions`, then `ssh-copy-id -i ~/.ssh/catshop_ci.pub deploy@vps1`.", "`gh secret set VPS_SSH_KEY < ~/.ssh/catshop_ci` and `gh secret set VPS_HOST --body 203.0.113.30`.", "The deploy job: write `$SSH_KEY` to `~/.ssh/id_ed25519` (chmod 600), `ssh-keyscan $HOST >> ~/.ssh/known_hosts`, then `ssh deploy@$HOST \"cd /srv/catshop && TAG=${{ github.sha }} docker compose pull web && TAG=${{ github.sha }} docker compose up -d\"`.", "Ship the workflow change through a PR if main is protected, then `gh run watch` and curl the site."],
  solution: ["ssh-keygen -t ed25519 -f ~/.ssh/catshop_ci -N '' -C github-actions", "ssh-copy-id -i ~/.ssh/catshop_ci.pub deploy@vps1", "gh secret set VPS_SSH_KEY < ~/.ssh/catshop_ci", "gh secret set VPS_HOST --body 203.0.113.30", "cd catshop", "git switch main", "git pull", "git switch -c deploy-to-vps", "nano .github/workflows/ci.yml", { edit: REPO + "/.github/workflows/ci.yml", text: WF5 }, "git commit -am 'Deploy to vps1 over SSH'", "git push -u origin deploy-to-vps", "gh pr create --fill", "gh pr checks --watch", "gh pr merge --squash --delete-branch", "gh run watch", "curl -s https://catshop.example/health", { answer: "so you can revoke it without touching your own access" }]
});
M({
  id: "s5-backup", stage: 5, icon: "🧯", title: "Backups that leave the building", xp: 120,
  story: "Your database lives on one disk in one data centre. Take a backup on vps1, copy it off the server, then prove you can restore it after someone drops the orders table.",
  why: "A backup on the same server dies with the server. Off-site copies and a restore you've actually practised are what save a business.",
  setup(w) { Sim.ensure.home(w); E.vpsStack(w); return "CatShop runs on vps1 with real orders in Postgres."; },
  tasks: [
    { id: "dump", text: "On vps1, dump the database to `~/backups/catshop.sql` (as deploy)", check: w => /COPY public\.orders/.test(FS.read(w.hosts.vps1, "/home/deploy/backups/catshop.sql") || "") },
    { id: "offsite", text: "Copy the backup off the server, to your laptop", check: w => Object.keys(w.hosts.laptop.fs).some(k => k.startsWith("/home/dev/") && /COPY public\.orders/.test(w.hosts.laptop.fs[k].c || "") && /\.sql$/.test(k)) },
    { id: "oops", text: "The accident: drop the `orders` table", check: (w, H) => H.ran(/psql\b.*(DROP TABLE|DELETE FROM|TRUNCATE)\s+orders/i) },
    { id: "restore", text: "Restore it, and check `https://catshop.example/api/orders` from your laptop", check: (w, H) => H.ran(/psql\b.*(DROP TABLE|DELETE FROM|TRUNCATE)\s+orders/i) && vpsOrders(w) >= 3 && H.logs().some(l => l.host === "laptop" && /catshop\.example\/api\/orders/.test(l.cmd) && /"orders":\[\{/.test(l.out)) }
  ],
  quiz: { q: "In the 3-2-1 backup rule, how many copies of your data should you keep?", a: /^3\b|three/i, why: "3 copies, on 2 kinds of storage, with 1 off-site." },
  hints: ["`ssh deploy@vps1`, `mkdir -p ~/backups`, `cd /srv/catshop`, `docker compose exec -T db pg_dump -U catshop catshop > ~/backups/catshop.sql`.", "From your laptop: `scp deploy@vps1:backups/catshop.sql ~/catshop-backup.sql`.", "On vps1: `docker compose exec db psql -U catshop catshop -c \"DROP TABLE orders;\"`, then `docker compose exec -T db psql -U catshop catshop < ~/backups/catshop.sql`."],
  solution: ["ssh deploy@vps1", "mkdir -p ~/backups", "cd /srv/catshop", "docker compose exec -T db pg_dump -U catshop catshop > ~/backups/catshop.sql", "exit", "scp deploy@vps1:backups/catshop.sql ~/catshop-backup.sql", "ssh deploy@vps1", "cd /srv/catshop", "docker compose exec db psql -U catshop catshop -c 'DROP TABLE orders;'", "docker compose exec -T db psql -U catshop catshop < ~/backups/catshop.sql", "exit", "curl -s https://catshop.example/api/orders", { answer: "3" }]
});
