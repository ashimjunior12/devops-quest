/* ===================== PLAYGROUND: ship CatShop Mini from zero to live ===================== */
// PG_FILES is injected by build.py from playground/starter and playground/solution.
const PG_ROUTES = {
  render: { icon: "🟣", name: "Render", sub: "Easiest. GitHub Actions → GitHub Container Registry → a free Render web service.", cost: "Free. Sleeps after 15 min idle and takes ~1 min to wake up." },
  cloudrun: { icon: "☁️", name: "Google Cloud Run", sub: "Real cloud. Keyless OIDC login, Artifact Registry, scales to zero.", cost: "Free tier covers 2 million requests/month. Needs a billing account: set a budget alert." },
  vps: { icon: "🖥️", name: "Your own server", sub: "A VPS with Docker Compose + Caddy HTTPS, deployed over SSH. Uses the Deploy Playbook.", cost: "About $4–6/month, or a free-tier VM." }
};
const sol = p => (typeof PG_FILES !== "undefined" && PG_FILES.solution[p]) || "";
const starter = p => (typeof PG_FILES !== "undefined" && PG_FILES.starter[p]) || "";
const pgCode = (label, path) => [label, sol(path)];

const PG_MISSIONS = [
  {
    id: "local", icon: "💻", title: "Run it on your laptop", xp: 50, check: "self",
    why: "Before you automate anything, you need to know the app works and how it is started and tested. A pipeline only repeats what you can already do by hand, just faster and without forgetting a step.",
    words: [["Test", "a small program that checks your code still does what it should"], ["npm", "Node's tool for running a project's commands (npm test, npm start)"], ["/health", "a tiny web address that just answers \"I'm OK\". Robots use it to check your app is alive"]],
    goal: "Download CatShop Mini, run its tests, and open it in your browser. Every pipeline starts with \"it works on my machine\".",
    tasks: ["Download the starter zip below (or copy the files).", "Install <b>Node.js 20+</b>, then run <code>npm test</code>: 4 tests should pass.", "Run <code>npm start</code> and open <code>http://localhost:3000</code> and <code>/health</code>."],
    hints: ["No dependencies, so there's nothing to <code>npm install</code>. <code>npm test</code> uses Node's built-in test runner.", "Port busy? <code>PORT=4000 npm start</code>. The app reads its port from the environment, just like it will in the cloud."],
    solution: () => [["Terminal", "unzip catshop-mini.zip && cd catshop-mini\nnode --version        # v20 or newer\nnpm test\nnpm start             # then open http://localhost:3000/health"]]
  },
  {
    id: "repo", icon: "🌳", title: "Put it on GitHub", xp: 100, check: "repo",
    why: "Git remembers every change you make, so you can always go back. GitHub is the shared home for your code, and it's where your CI/CD robot will look for it. Everything after this step starts with a push.",
    words: [["Repository (repo)", "your project folder, tracked by Git"], ["Commit", "a saved snapshot of your code, with a message saying what changed"], ["Push", "upload your commits to GitHub"]],
    goal: "Make a <b>public</b> GitHub repo for CatShop Mini and push the code to the <code>main</code> branch.",
    tasks: ["Create a public repo (for example <code>catshop-mini</code>).", "<code>git init</code>, commit everything, push to <code>main</code>.", "Paste <code>owner/repo</code> below and press <b>Check</b>. The Playground reads your repo through the public GitHub API."],
    hints: ["The <code>gh</code> CLI does it in one command: <code>gh repo create</code>.", "It must be public so the Playground can see it without logging in. Private repo? Use \"Mark as done\"."],
    solution: () => [["Terminal", "cd catshop-mini\ngit init -b main\ngit add .\ngit commit -m \"CatShop Mini: first commit\"\n# with the GitHub CLI:\ngh repo create catshop-mini --public --source=. --push\n# or: create the repo on github.com, then\ngit remote add origin https://github.com/<you>/catshop-mini.git\ngit push -u origin main"]]
  },
  {
    id: "docker", icon: "🐳", title: "Containerize it", xp: 150, check: "dockerfile",
    why: "Your laptop and the cloud are different computers with different software. A container packs your app together with the exact Node version and files it needs, so it runs the same everywhere. No more \"but it works on my machine\".",
    words: [["Dockerfile", "a recipe that says how to build your app's image"], ["Image", "the packaged, ready-to-run result of that recipe"], ["Container", "an image that is running"], ["Non-root user", "running without admin powers, so a hacked app can do less damage"]],
    goal: "Write a <code>Dockerfile</code> (and <code>.dockerignore</code>) so CatShop Mini runs the same everywhere.",
    tasks: ["Use a small, <b>pinned</b> base image (not <code>:latest</code>).", "Copy <code>package*.json</code> and run <code>npm ci</code> <b>before</b> copying the code (layer caching).", "Accept <code>ARG APP_VERSION</code> and pass it on as <code>ENV APP_VERSION</code>.", "Run as a <b>non-root</b> user, and start with <code>CMD [\"node\", \"server.js\"]</code>.", "Test it: <code>docker build</code>, <code>docker run -p 3000:3000</code>, <code>curl localhost:3000/health</code>. Then push."],
    hints: ["The official <code>node</code> images already have a user called <code>node</code>.", "<code>ARG</code> only exists while building. Copy it into an <code>ENV</code> so the running app can read it.", "The Playground's linter checks: FROM with a fixed tag, USER (not root), ARG APP_VERSION, CMD."],
    solution: () => [pgCode("Dockerfile", "Dockerfile"), pgCode(".dockerignore", ".dockerignore"), ["Try it", "docker build --build-arg APP_VERSION=test1 -t catshop-mini:test1 .\ndocker run --rm -p 3000:3000 catshop-mini:test1\ncurl localhost:3000/health   # → \"version\":\"test1\""]]
  },
  {
    id: "ci", icon: "🤖", title: "Continuous Integration", xp: 150, check: "ci",
    why: "People forget to run tests, especially when they're in a hurry. CI is a robot that runs them on every change, for free, so a mistake is caught in minutes instead of by your users.",
    words: [["CI (Continuous Integration)", "automatically testing every change as soon as it's pushed"], ["Workflow", "a YAML file that tells GitHub Actions what to run and when"], ["Runner", "the temporary computer GitHub lends you to run the workflow"]],
    goal: "Add a GitHub Actions workflow that runs the tests (and builds the image) on <b>every push and every pull request</b>.",
    tasks: ["Create <code>.github/workflows/ci.yml</code>.", "Trigger on <code>push</code> and <code>pull_request</code>.", "Steps: checkout → setup Node 22 → <code>npm ci</code> → <code>npm test</code> → <code>docker build</code>.", "Use minimal permissions: <code>permissions: contents: read</code>.", "Push, open the <b>Actions</b> tab, and wait for a green ✔ on <code>main</code>."],
    hints: ["Actions you'll want: <code>actions/checkout@v5</code> and <code>actions/setup-node@v5</code>.", "A failing run? Click it and read the red step's log, then fix and push again."],
    solution: () => [pgCode(".github/workflows/ci.yml", ".github/workflows/ci.yml")]
  },
  {
    id: "redgreen", icon: "🚦", title: "Let CI save you", xp: 100, check: "redgreen",
    why: "A safety net is only useful if it actually catches you. Breaking a test on purpose proves your pipeline really stops bad code before it is merged.",
    words: [["Branch", "a separate copy of the code where you can try changes safely"], ["Pull request (PR)", "a request to merge a branch, where CI and teammates check it first"], ["Red / green", "failed / passed. Red means \"stop, something's wrong\""]],
    goal: "See CI stop a bug. Break a test on purpose in a <b>pull request</b>, watch it go red, then fix it.",
    tasks: ["Make a branch: <code>git switch -c break-it</code>.", "Change a toy price in <code>server.js</code> <i>and</i> break a test (e.g. expect status 201 for /health).", "Push and open a pull request. CI turns <b>red</b> ❌.", "Fix it, push again, watch it turn green, merge.", "Bonus: Settings → Branches → protect <code>main</code> so a red PR can't be merged."],
    hints: ["The Playground looks for at least one failed workflow run and at least one pull request in your repo."],
    solution: () => [["Terminal", "git switch -c break-it\n# edit test/server.test.js: assert.equal(res.status, 201)\ngit commit -am \"test: this will fail\"\ngit push -u origin break-it\ngh pr create --fill          # CI runs on the PR → red\n# fix the test, then:\ngit commit -am \"test: fixed\" && git push   # → green\ngh pr merge --squash"]]
  },
  {
    id: "registry", icon: "📦", title: "Publish the image", xp: 150, check: "registry",
    why: "The server shouldn't build your app. It should download a finished, tested image. Labelling each image with the commit ID means you always know exactly which code is running, and you can go back to an older one in seconds.",
    words: [["Registry", "an online store for images (GitHub Container Registry, Docker Hub…)"], ["Commit SHA", "the unique ID Git gives every commit, like a fingerprint"], ["Tag", "the label on one version of an image"]],
    goal: "On every push to <code>main</code>, build the image and push it to a registry, tagged with the <b>commit SHA</b>.",
    tasks: ["Add a <code>build</code> job that <code>needs: test</code> and only runs on pushes to <code>main</code>.", "Log in to <code>ghcr.io</code> with the built-in <code>GITHUB_TOKEN</code> (job needs <code>packages: write</code>).", "Build with <code>--build-arg APP_VERSION=${{ github.sha }}</code> and push <code>:${{ github.sha }}</code> (plus <code>:latest</code> if you like).", "Find the image under your GitHub profile → <b>Packages</b>."],
    hints: ["Registry names must be lowercase: <code>ghcr.io/${GITHUB_REPOSITORY,,}</code> lowercases it in bash.", "Cloud Run route: you can still practise with GHCR here. In mission 8 you'll push to Google's Artifact Registry instead.", "The checker reads your workflow files and looks for an image push tagged with the commit SHA."],
    solution: () => [["The build job (from ci-cd-render.yml)", (sol(".github/workflows/ci-cd-render.yml").split("\n  deploy:")[0].split("\njobs:\n")[1] || "").replace(/^/, "jobs:\n")]]
  },
  {
    id: "cloud", icon: "☁️", title: "Set up the cloud", xp: 150, check: "self",
    why: "Your app needs a computer that is always on and reachable from the internet. The cloud rents you one. You also give GitHub a safe, limited way to deploy there, without sharing your password.",
    words: [["Cloud", "computers you rent from someone else, by the hour or the request"], ["Secret", "a password or key stored safely in GitHub, never in your code"], ["OIDC / deploy hook", "ways for GitHub to say \"deploy this\" without a long-lived password"], ["Budget alert", "an email when spending goes over a limit you choose"]],
    goal: "Create the place your app will live. Pick a route at the top of this page: the steps change with it.",
    tasks: r => ({
      render: ["Make your GHCR package <b>public</b>: GitHub → your profile → Packages → catshop-mini → Package settings → Change visibility.", "On <b>render.com</b>: New → Web Service → <b>Existing image</b> → <code>ghcr.io/&lt;you&gt;/catshop-mini:latest</code> → Free instance → Create.", "Open the URL Render gives you and check <code>/health</code>.", "Service → Settings → copy the <b>Deploy Hook</b> URL. In GitHub: add it as secret <code>RENDER_DEPLOY_HOOK_URL</code>, and add a variable <code>LIVE_URL</code> with your onrender.com URL."],
      cloudrun: ["Create a Google Cloud project and link a billing account. <b>Set a budget alert</b> first (e.g. $5).", "Open <b>Cloud Shell</b> and run the setup script below with your <code>owner/repo</code>. It creates an Artifact Registry repo, a deployer service account and a Workload Identity pool that trusts only your repo.", "Copy the 4 values it prints into GitHub → Settings → Secrets and variables → Actions → <b>Variables</b>.", "Notice: no JSON key was created anywhere. GitHub will log in with short-lived OIDC tokens."],
      vps: ["Follow Deploy Playbook steps 6–8: get a server, log in with SSH keys, secure it, install Docker, point a domain at it.", "Create a <code>deploy</code> user, put a <code>compose.yml</code> with your GHCR image + Caddy in <code>/opt/catshop</code>.", "Add GitHub secrets <code>SERVER_IP</code> and <code>SSH_PRIVATE_KEY</code>."]
    }[r]),
    hints: r => ({
      render: ["Render sets <code>PORT</code> for you. CatShop Mini already reads it.", "Free services sleep when idle. The first request after a nap takes about a minute."],
      cloudrun: ["Cloud Run sets <code>PORT=8080</code>. CatShop Mini reads it, so no changes needed.", "Errors about permissions? Wait a minute: IAM changes can take a little while to apply."],
      vps: ["Firewall: only 22, 80 and 443 open.", "Caddy gets HTTPS certificates automatically once DNS points at the server."]
    }[r]),
    solution: r => r === "cloudrun" ? [pgCode("gcp-setup.sh (run in Cloud Shell)", "gcp-setup.sh"), ["Cloud Shell", "chmod +x gcp-setup.sh\n./gcp-setup.sh <you>/catshop-mini"]]
      : r === "vps" ? [["Open the playbook", "Top menu → Playbook → steps 6, 7, 8 and 9"]]
      : [["Checklist", "1. ghcr.io package → public\n2. Render: New → Web Service → Existing image\n3. Image URL: ghcr.io/<you>/catshop-mini:latest\n4. Settings → Deploy Hook → copy\n5. GitHub secret  RENDER_DEPLOY_HOOK_URL = <hook>\n6. GitHub variable LIVE_URL = https://<name>.onrender.com"]]
  },
  {
    id: "live", icon: "🚀", title: "Continuous Deployment: go live", xp: 250, check: "live",
    why: "This is the CD in CI/CD. When the tests pass, the new version goes out by itself, and a quick check confirms it really works. No more manual deploys, and no more \"who forgot to restart the server?\".",
    words: [["CD (Continuous Deployment)", "automatically releasing every change that passes the tests"], ["Smoke test", "a quick check right after deploying: does it even start?"], ["Environment", "a named place you deploy to, like \"production\""]],
    goal: "Add the <b>deploy</b> job: after tests pass on <code>main</code>, roll out the new image automatically and smoke-test <code>/health</code>.",
    tasks: r => ({
      render: ["Add a <code>deploy</code> job that <code>needs: build</code> and uses <code>environment: production</code>.", "Call the deploy hook with <code>&amp;imgURL=</code> set to your exact <code>:sha</code> image.", "Smoke test: poll <code>$LIVE_URL/health</code> until <code>version</code> equals <code>$GITHUB_SHA</code>.", "Paste your live URL below and press <b>Check</b>."],
      cloudrun: ["Add a <code>deploy</code> job with <code>permissions: id-token: write</code>.", "<code>google-github-actions/auth</code> with your WIF provider + service account, then <code>setup-gcloud</code>.", "Build and push to <code>REGION-docker.pkg.dev/PROJECT/catshop/catshop-mini:$GITHUB_SHA</code>.", "<code>google-github-actions/deploy-cloudrun</code> with <code>--allow-unauthenticated</code>, then curl <code>/health</code>.", "Paste the <code>*.run.app</code> URL below and press <b>Check</b>."],
      vps: ["Add a deploy job with <code>appleboy/ssh-action</code>: <code>docker compose pull &amp;&amp; docker compose up -d</code>.", "Pass <code>TAG=${{ github.sha }}</code> so Compose runs the exact image.", "Smoke test with <code>curl --fail https://yourdomain/health</code>.", "Paste your URL below and press <b>Check</b>."]
    }[r]),
    hints: ["The Playground fetches <code>YOUR_URL/health</code> from your browser. CatShop Mini allows that with a CORS header.", "Use <code>concurrency:</code> so two deploys never run at the same time.", "<code>environment: production</code> lets you add required reviewers later (Settings → Environments)."],
    solution: r => r === "cloudrun" ? [pgCode(".github/workflows/ci-cd.yml (Cloud Run)", ".github/workflows/ci-cd-cloudrun.yml")]
      : r === "vps" ? [["Deploy job (see Deploy Playbook step 10)", "  deploy:\n    needs: build\n    runs-on: ubuntu-latest\n    environment: production\n    steps:\n      - uses: appleboy/ssh-action@v1\n        with:\n          host: ${{ secrets.SERVER_IP }}\n          username: deploy\n          key: ${{ secrets.SSH_PRIVATE_KEY }}\n          script: |\n            cd /opt/catshop\n            export TAG=${{ github.sha }}\n            docker compose pull && docker compose up -d\n            curl --fail --retry 10 --retry-delay 3 https://yourdomain.com/health"]]
      : [pgCode(".github/workflows/ci-cd.yml (Render)", ".github/workflows/ci-cd-render.yml")]
  },
  {
    id: "loop", icon: "🔁", title: "Prove the whole loop", xp: 300, check: "loop",
    why: "This is the real goal. You change code and push, and the whole chain runs without you: test → build → deploy → check. Proving it works end to end is what lets you trust it on a busy day.",
    words: [["Pipeline", "the whole chain of automatic steps from push to live"], ["End to end", "from the very first step to the very last, with nothing done by hand"]],
    goal: "The final test. Change something, <code>git push</code>, and touch nothing else. The pipeline must test, build, deploy and smoke-test it by itself.",
    tasks: ["Add a new toy to <code>TOYS</code> in <code>server.js</code> (and keep the tests green).", "<code>git commit</code> and <code>git push</code> to <code>main</code>. Don't touch the cloud console!", "When the workflow is green, press <b>Check</b>. The Playground compares your live <code>/health</code> version with the newest commit on <code>main</code>."],
    hints: ["The live version must be the latest commit SHA and different from the one you went live with in mission 8.", "Version still old? Render may be waking up, or the deploy job is still running. Look at the Actions tab."],
    solution: () => [["Terminal", "# add { id: 5, name: \"Cosmic Scratcher\", price: 19.0, emoji: \"🪐\" } to TOYS\nnpm test\ngit commit -am \"feat: new toy\"\ngit push\ngh run watch    # watch the pipeline do everything"]]
  }
];
const PG_BONUS = [
  ["domain", "🔒", "Custom domain with HTTPS on your live app"],
  ["uptime", "⏰", "A free uptime monitor on /health that emails you when it's down (UptimeRobot, Better Stack…)"],
  ["protect", "🛡️", "Branch protection: main needs a PR and green CI"],
  ["dependabot", "🤖", "Dependabot for npm, GitHub Actions and Docker (.github/dependabot.yml)"],
  ["scan", "🔍", "A Trivy image scan in CI that fails on CRITICAL bugs"],
  ["rollback", "⏪", "A rollback drill: redeploy the previous SHA in under 5 minutes"],
  ["staging", "🎭", "A staging service + a manual approval before production"],
  ["terraform", "🏗️", "Your cloud resources written in Terraform instead of clicked"]
];

/* ---------- GitHub + live checks ---------- */
async function ghApi(path) {
  let res;
  try { res = await fetch("https://api.github.com" + path, { headers: { Accept: "application/vnd.github+json" } }); }
  catch (e) { throw new Error("Couldn't reach the GitHub API from this page (offline, or the page blocks network requests). You can use \"Mark as done\" instead."); }
  if (res.status === 404) return null;
  if (res.status === 403 || res.status === 429) throw new Error("GitHub's API rate limit was hit (60 checks per hour without login). Wait a few minutes and try again.");
  if (!res.ok) throw new Error(`GitHub API said ${res.status}.`);
  return res.json();
}
const b64utf8 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), c => c.charCodeAt(0)));
async function ghFile(repo, path) {
  const j = await ghApi(`/repos/${repo}/contents/${path}`);
  return j && j.content ? b64utf8(j.content) : null;
}
async function workflowsText(repo) {
  const list = await ghApi(`/repos/${repo}/contents/.github/workflows`);
  if (!Array.isArray(list)) return [];
  const files = list.filter(f => /\.ya?ml$/.test(f.name));
  return Promise.all(files.map(async f => ({ name: f.name, text: (await ghFile(repo, ".github/workflows/" + f.name)) || "" })));
}
function parseRepo(v) {
  const m = String(v || "").trim().replace(/\.git$/, "").match(/(?:github\.com[/:])?([\w.-]+)\/([\w.-]+)\/?$/);
  return m ? `${m[1]}/${m[2]}` : null;
}
function normUrl(v) {
  let u = String(v || "").trim(); if (!u) return null;
  if (!/^https?:\/\//.test(u)) u = "https://" + u;
  try { const x = new URL(u); return x.origin; } catch (e) { return null; }
}
async function fetchHealth(base, ms = 75000) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(base + "/health?t=" + Date.now(), { signal: ctl.signal, cache: "no-store" });
    if (!res.ok) throw new Error(`${base}/health answered ${res.status}.`);
    return await res.json();
  } catch (e) {
    if (e.name === "AbortError") throw new Error("No answer after 75 s. Is the service running? Free Render services can take a minute to wake: try again.");
    if (e instanceof SyntaxError) throw new Error("/health didn't return JSON. Is this the CatShop Mini app?");
    if (/answered/.test(e.message)) throw e;
    throw new Error(`Couldn't reach ${base}/health from this page. Check the URL, that it's HTTPS, and that the app sends the CORS header (CatShop Mini does). If this page itself blocks network requests, use "Mark as done".`);
  } finally { clearTimeout(t); }
}
// Each checker returns { ok, lines: [[state, text]] } where state is "ok" | "warn" | "bad".
const PG_CHECKS = {
  async repo(input) {
    const repo = parseRepo(input);
    if (!repo) return { ok: false, lines: [["bad", "Type it as owner/repo, e.g. octocat/catshop-mini."]] };
    const r = await ghApi(`/repos/${repo}`);
    if (!r) return { ok: false, lines: [["bad", `Can't find github.com/${repo}. Is it spelled right, and public?`]] };
    Store.data.pg.repo = r.full_name; Store.save();
    const pkg = await ghFile(r.full_name, "package.json"), srv = await ghApi(`/repos/${r.full_name}/contents/server.js`);
    const lines = [["ok", `Found ${r.full_name} (${r.private ? "private" : "public"}, default branch: ${r.default_branch}).`],
      [pkg && /catshop-mini/.test(pkg) ? "ok" : "bad", pkg ? "package.json is there." : "No package.json in the repo root."],
      [srv ? "ok" : "bad", srv ? "server.js is there." : "No server.js in the repo root."],
      [r.default_branch === "main" ? "ok" : "warn", r.default_branch === "main" ? "Default branch is main." : `Default branch is ${r.default_branch}. The workflows expect main.`]];
    return { ok: !!pkg && !!srv, lines };
  },
  async dockerfile() {
    const repo = Store.data.pg.repo; if (!repo) return { ok: false, lines: [["bad", "Finish mission 2 first so I know your repo."]] };
    const df = await ghFile(repo, "Dockerfile");
    if (!df) return { ok: false, lines: [["bad", "No Dockerfile in the repo root yet (did you push it?)."]] };
    const from = (df.match(/^\s*FROM\s+(\S+)/im) || [])[1] || "";
    const user = (df.match(/^\s*USER\s+(\S+)/im) || [])[1] || "";
    const copyPkg = df.search(/^\s*COPY\s+package/im), copyAll = df.search(/^\s*COPY\s+\.\s/im), ci = df.search(/npm\s+(ci|install)/i);
    const dign = await ghApi(`/repos/${repo}/contents/.dockerignore`);
    const lines = [
      [from && from.includes(":") && !/:latest$/i.test(from) ? "ok" : "bad", from ? `Base image: ${from}${!from.includes(":") || /:latest$/i.test(from) ? " → pin a version tag, not latest" : ""}` : "No FROM line."],
      [user && !/^(root|0)$/.test(user) ? "ok" : "bad", user ? `Runs as user "${user}".` : "No USER line: the app would run as root."],
      [/^\s*ARG\s+APP_VERSION/im.test(df) ? "ok" : "bad", /^\s*ARG\s+APP_VERSION/im.test(df) ? "Takes the APP_VERSION build arg." : "Missing ARG APP_VERSION."],
      [/^\s*ENV\s+APP_VERSION/im.test(df) ? "ok" : "bad", /^\s*ENV\s+APP_VERSION/im.test(df) ? "Passes APP_VERSION to the app." : "Missing ENV APP_VERSION=$APP_VERSION (ARG alone disappears after the build)."],
      [/^\s*(CMD|ENTRYPOINT)\s/im.test(df) ? "ok" : "bad", /^\s*(CMD|ENTRYPOINT)\s/im.test(df) ? "Has a start command." : "No CMD / ENTRYPOINT."],
      [copyPkg >= 0 && ci > copyPkg && (copyAll < 0 || copyAll > ci) ? "ok" : "warn", "Dependencies are installed before the code is copied (good caching)." + (copyPkg >= 0 && ci > copyPkg && (copyAll < 0 || copyAll > ci) ? "" : " → not quite: copy package*.json, npm ci, then the code.")],
      [dign ? "ok" : "warn", dign ? ".dockerignore found." : "No .dockerignore (optional, but keeps .git and node_modules out of the image)."]
    ];
    return { ok: lines.every(l => l[0] !== "bad"), lines };
  },
  async ci() {
    const repo = Store.data.pg.repo; if (!repo) return { ok: false, lines: [["bad", "Finish mission 2 first."]] };
    const wfs = await workflowsText(repo);
    if (!wfs.length) return { ok: false, lines: [["bad", "No workflow files in .github/workflows yet."]] };
    const all = wfs.map(w => w.text).join("\n");
    const runs = await ghApi(`/repos/${repo}/actions/runs?branch=main&per_page=10`);
    const done = (runs?.workflow_runs || []).filter(r => r.status === "completed");
    const last = done[0];
    const lines = [
      ["ok", `Workflows: ${wfs.map(w => w.name).join(", ")}`],
      [/pull_request/.test(all) ? "ok" : "bad", /pull_request/.test(all) ? "Runs on pull requests." : "Not triggered on pull_request."],
      [/\bpush\b/.test(all) ? "ok" : "bad", /\bpush\b/.test(all) ? "Runs on push." : "Not triggered on push."],
      [/npm (run )?test|node --test/.test(all) ? "ok" : "bad", /npm (run )?test|node --test/.test(all) ? "Runs the tests." : "I can't see npm test in any workflow."],
      [/permissions:/.test(all) ? "ok" : "warn", /permissions:/.test(all) ? "Sets permissions (least privilege)." : "Tip: add permissions: contents: read."],
      [last && last.conclusion === "success" ? "ok" : "bad", last ? `Latest run on main: "${last.name}" → ${last.conclusion}` : "No finished workflow run on main yet."]
    ];
    return { ok: lines.every(l => l[0] !== "bad"), lines };
  },
  async redgreen() {
    const repo = Store.data.pg.repo; if (!repo) return { ok: false, lines: [["bad", "Finish mission 2 first."]] };
    const failed = await ghApi(`/repos/${repo}/actions/runs?status=failure&per_page=1`);
    const prs = await ghApi(`/repos/${repo}/pulls?state=all&per_page=1`);
    const lines = [
      [failed?.total_count > 0 ? "ok" : "bad", failed?.total_count > 0 ? `CI has caught ${failed.total_count} failing run(s). The pipeline works as a safety net!` : "No failed runs yet: break a test in a PR."],
      [prs?.length ? "ok" : "bad", prs?.length ? `Pull request found: #${prs[0].number} "${prs[0].title}".` : "No pull requests yet."]
    ];
    return { ok: lines.every(l => l[0] === "ok"), lines };
  },
  async registry() {
    const repo = Store.data.pg.repo; if (!repo) return { ok: false, lines: [["bad", "Finish mission 2 first."]] };
    const all = (await workflowsText(repo)).map(w => w.text).join("\n");
    const push = /build-push-action|docker push|gcloud builds submit/.test(all);
    const sha = /github\.sha|GITHUB_SHA/.test(all);
    const lines = [
      [push ? "ok" : "bad", push ? "A workflow pushes an image." : "No image push found (docker/build-push-action or docker push)."],
      [sha ? "ok" : "bad", sha ? "Images are tagged with the commit SHA." : "Tag the image with ${{ github.sha }}."],
      [/APP_VERSION/.test(all) ? "ok" : "warn", /APP_VERSION/.test(all) ? "APP_VERSION build arg is set." : "Pass --build-arg APP_VERSION=${{ github.sha }} so /health shows the version."],
      [/needs:/.test(all) ? "ok" : "warn", /needs:/.test(all) ? "Build waits for tests (needs:)." : "Tip: make the build job need the test job."]
    ];
    return { ok: push && sha, lines };
  },
  async live(input) {
    const base = normUrl(input);
    if (!base) return { ok: false, lines: [["bad", "Paste your app's URL, e.g. https://catshop-mini.onrender.com"]] };
    const j = await fetchHealth(base);
    const ok = j && j.status === "ok" && j.app === "catshop-mini";
    if (ok) { Store.data.pg.url = base; Store.data.pg.liveVersion = j.version; Store.save(); }
    return { ok, lines: [
      [base.startsWith("https://") ? "ok" : "warn", base.startsWith("https://") ? "Served over HTTPS." : "Not HTTPS. Real users need HTTPS."],
      [ok ? "ok" : "bad", ok ? `${base}/health → status "ok"` : "That URL answered, but not like CatShop Mini's /health."],
      [j.version && j.version !== "dev" ? "ok" : "warn", j.version && j.version !== "dev" ? `Running version ${String(j.version).slice(0, 12)}` : "Version is \"dev\": pass APP_VERSION when you build."]
    ] };
  },
  async loop() {
    const { repo, url, liveVersion } = Store.data.pg;
    if (!repo || !url) return { ok: false, lines: [["bad", "Finish missions 2 and 8 first."]] };
    const [j, c] = await Promise.all([fetchHealth(url), ghApi(`/repos/${repo}/commits/main`)]);
    if (!c) return { ok: false, lines: [["bad", "Couldn't read the latest commit on main."]] };
    const live = String(j.version || ""), head = c.sha;
    const same = live === head, moved = live !== liveVersion;
    return { ok: same && moved, lines: [
      ["ok", `Newest commit on main: ${head.slice(0, 7)} "${(c.commit.message || "").split("\n")[0].slice(0, 60)}"`],
      [same ? "ok" : "bad", same ? `Live version is ${live.slice(0, 7)}: it matches!` : `Live version is ${live.slice(0, 12) || "?"}. Not the newest commit yet (still deploying?).`],
      [moved ? "ok" : "bad", moved ? "It changed since you went live, with no manual steps. That's CI/CD." : "It's the same version you went live with in mission 8. Push a new change!"]
    ] };
  }
};

/* ---------- tiny ZIP writer (stored, no compression) ---------- */
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_T[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
  for (const [path, text] of Object.entries(files)) {
    const name = enc.encode(path), data = enc.encode(text), crc = crc32(data);
    const common = [...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)];
    const local = new Uint8Array([...u32(0x04034b50), ...common]);
    parts.push(local, name, data);
    central.push(new Uint8Array([...u32(0x02014b50), ...u16(0x0314), ...common, ...u16(0), ...u16(0), ...u16(0), ...u32(path.endsWith(".sh") ? 0x81ed0000 : 0x81a40000), ...u32(off)]), name);
    off += local.length + name.length + data.length;
  }
  const csize = central.reduce((n, p) => n + p.length, 0), count = Object.keys(files).length;
  const end = new Uint8Array([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(count), ...u16(count), ...u32(csize), ...u32(off), ...u16(0)]);
  return new Blob([...parts, ...central, end], { type: "application/zip" });
}
function downloadStarter() {
  const files = {}; Object.entries(PG_FILES.starter).forEach(([p, t]) => (files["catshop-mini/" + p] = t));
  const url = URL.createObjectURL(makeZip(files));
  const a = h("a", { href: url, download: "catshop-mini.zip" }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast("Downloading catshop-mini.zip");
}

/* ---------- starter file browser (tabs) ---------- */
const PG_FILE_INFO = {
  "server.js": ["🟨", "The whole app: serves the shop page, /api/toys and /health. Reads PORT and APP_VERSION from the environment."],
  "test/server.test.js": ["🧪", "4 tests. Your CI pipeline will run them with npm test on every push."],
  "package.json": ["📦", "The app's name, its scripts (npm start, npm test) and the Node version it needs."],
  "package-lock.json": ["🔒", "Exact dependency versions, so npm ci installs the same thing everywhere."],
  "README.md": ["📝", "What the app does, and your mission."],
  ".gitignore": ["🙈", "Keeps node_modules, .env and logs out of Git."]
};
const PG_TODO_FILES = [
  { path: "Dockerfile", icon: "🐳", mission: "docker", text: "Doesn't exist yet. You write it in mission 3." },
  { path: ".github/workflows/ci.yml", icon: "🤖", mission: "ci", text: "Doesn't exist yet. You write it in mission 4, then add deploy steps in missions 6 and 8." }
];
function fileBrowser() {
  const files = Object.keys(PG_FILES.starter);
  const order = ["server.js", "test/server.test.js", "package.json", "package-lock.json", "README.md", ".gitignore"];
  files.sort((a, b) => (order.indexOf(a) + 99) % 99 - (order.indexOf(b) + 99) % 99);
  const view = h("div", { class: "fb-view" });
  const tree = h("nav", { class: "fb-tree", "aria-label": "Files in catshop-mini" });
  const items = [];
  const select = (key, el) => {
    items.forEach(b => b.classList.toggle("on", b === el));
    view.innerHTML = "";
    const todo = PG_TODO_FILES.find(f => f.path === key);
    if (todo) {
      const mi = PG_MISSIONS.findIndex(m => m.id === todo.mission);
      view.append(h("div", { class: "fb-todo" },
        h("h4", {}, todo.path), h("p", {}, todo.text),
        h("button", { class: "btn btn-small btn-go", type: "button", onclick: () => { PG_OPEN_ID = todo.mission; renderPlayground(); setTimeout(() => document.getElementById("pg-" + todo.mission)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); } }, `Go to mission ${mi + 1} →`)));
      return;
    }
    const [, about] = PG_FILE_INFO[key] || ["📄", ""];
    view.append(h("p", { class: "fb-about" }, about), codeBlock(key, PG_FILES.starter[key], { download: key.split("/").pop() }));
  };
  const add = (key, label, icon, cls = "") => {
    const b = h("button", { class: "fb-item " + cls, type: "button", onclick: () => { Sfx.play("click"); select(key, b); } }, label);
    items.push(b); return b;
  };
  tree.append(h("div", { class: "fb-folder" }, "catshop-mini/"));
  files.filter(f => !f.includes("/")).forEach(f => tree.append(add(f, f, (PG_FILE_INFO[f] || ["📄"])[0])));
  tree.append(h("div", { class: "fb-folder sub" }, "test/"));
  files.filter(f => f.startsWith("test/")).forEach(f => tree.append(add(f, f.slice(5), "🧪", "sub")));
  tree.append(h("div", { class: "fb-folder todo" }, "You'll add"));
  PG_TODO_FILES.forEach(f => tree.append(add(f.path, f.path, f.icon, "missing")));
  const root = h("div", { id: "pg-files", class: "fb", hidden: true }, tree, view);
  select(files[0], items[0]);
  return root;
}

/* ---------- page ---------- */
// Accordion: only one mission open at a time. undefined = the current mission, "" = all closed.
let PG_OPEN_ID;
function openMission(id, forceScroll) {
  PG_OPEN_ID = id;
  PG_MISSIONS.forEach((m, i) => {
    const el = document.getElementById("pg-" + m.id);
    if (el) el.replaceWith(missionCard(m, i, i === PG_MISSIONS.findIndex(x => !Store.data.pg.done[x.id])));
  });
  if (id) requestAnimationFrame(() => {
    const el = document.getElementById("pg-" + id), r = el && el.getBoundingClientRect();
    if (r && (forceScroll || r.top < 0 || r.top > innerHeight * 0.6)) el.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}
const pgDone = () => PG_MISSIONS.filter(m => Store.data.pg.done[m.id]).length;
function pgXp(m) { return Store.data.pg.peek[m.id] ? Math.round(m.xp / 2) : m.xp; }
function completeMission(m, how) {
  const pg = Store.data.pg;
  if (pg.done[m.id]) return;
  pg.done[m.id] = how; PG_OPEN_ID = undefined; const gain = pgXp(m); addXp(gain);
  Sfx.play("win"); Confetti.fire();
  toast(`${m.title}: done! +${gain} XP`);
  touchStreak(); announceAchievements(); App.renderStats();
  if (pgDone() === PG_MISSIONS.length && !Store.data.rewards.playground) setTimeout(() => openChest("playground", () => renderPlayground()), 900);
}
function renderPlayground() {
  const root = $("#playground"); root.innerHTML = "";
  const pg = Store.data.pg, route = pg.route, nDone = pgDone(), total = PG_MISSIONS.length;
  const cur = PG_MISSIONS.findIndex(m => !pg.done[m.id]);
  const files = fileBrowser();
  const filesBtn = h("button", { class: "link-btn", type: "button", "aria-expanded": "false", onclick: () => {
    files.hidden = !files.hidden; filesBtn.textContent = files.hidden ? "View the files" : "Hide the files"; filesBtn.setAttribute("aria-expanded", String(!files.hidden));
  } }, "View the files");

  // 1) header: what this is, one progress line, one main action
  const head = h("section", { class: "card pb2-head" },
    h("div", { class: "eyebrow" }, "Playground"),
    h("h2", {}, "Ship a real app from zero to live"),
    h("p", {}, "You get CatShop Mini, a tiny web shop that already works and has tests. You build everything else: the container, the CI/CD pipeline and the cloud setup. Every mission is checked for real."),
    h("div", { class: "pb2-prog" }, h("div", { class: "progress" }, h("i", { style: `width:${nDone / total * 100}%` })), h("span", { class: "pb2-count" }, `${nDone} of ${total} missions done`)),
    h("div", { class: "pg2-actions" },
      cur >= 0
        ? h("button", { class: "btn btn-go", type: "button", onclick: () => openMission(PG_MISSIONS[cur].id, true) }, nDone ? `Continue: ${PG_MISSIONS[cur].title}` : "Start mission 1")
        : h("button", { class: "btn btn-sun", type: "button", onclick: () => openChest("playground", () => renderPlayground()) }, "See your rewards"),
      h("button", { class: "btn", type: "button", onclick: downloadStarter }, "Download starter"),
      filesBtn),
    files);

  // 2) where will it live (compact switch)
  const r = PG_ROUTES[route];
  const routeCard = h("section", { class: "card pg2-route" },
    h("div", { class: "pg2-route-top" },
      h("div", {}, h("h3", {}, "Where will it live?"), h("p", {}, "Pick one. The cloud missions change to match, and you can switch any time.")),
      h("div", { class: "seg", role: "radiogroup", "aria-label": "Where to deploy" },
        Object.entries(PG_ROUTES).map(([id, x]) => h("button", { class: "seg-btn" + (route === id ? " on" : ""), type: "button", role: "radio", "aria-checked": String(route === id),
          onclick: () => { pg.route = id; Store.save(); Sfx.play("click"); renderPlayground(); } }, x.name)))),
    h("p", { class: "pg2-route-info" }, h("b", {}, r.name + ": "), r.sub, " ", h("span", { class: "pg2-cost" }, r.cost)));

  // 3) the missions, as one timeline
  const missions = h("section", { class: "card pb2-panel" },
    h("div", { class: "pb2-phase-head" }, h("h3", {}, "Missions"), h("p", {}, "Do them in order. Each one adds one link to the chain: laptop → GitHub → container → tests → image → cloud → live.")),
    h("ol", { class: "timeline" }, PG_MISSIONS.map((m, i) => missionCard(m, i, i === cur))));

  // 4) optional extras, folded away
  const extras = h("details", { class: "card pg2-extras" },
    h("summary", {}, h("b", {}, "Optional extras for later"), h("span", {}, "+50 XP each")),
    h("p", {}, "Real teams add these next. Tick the ones you've really done."),
    h("ul", { class: "checklist pb-checklist" }, PG_BONUS.map(([id, , label]) => {
      const box = h("input", { type: "checkbox", id: "pgb-" + id, onchange: () => {
        const had = !!pg.bonus[id]; pg.bonus[id] = box.checked;
        if (box.checked && !had && !pg.bonusXp?.[id]) { pg.bonusXp = pg.bonusXp || {}; pg.bonusXp[id] = 1; addXp(50); toast("+50 XP"); Sfx.play("pop"); }
        Store.save();
      } });
      box.checked = !!pg.bonus[id];
      return h("li", {}, box, h("label", { for: "pgb-" + id }, label));
    })));
  // 5) the Academy: everything else, by doing it in a simulator
  const academy = h("section", { class: "card ac-entry" },
    h("div", { class: "ac-entry-ic", "aria-hidden": "true" }, "🎓"),
    h("div", {},
      h("div", { class: "eyebrow" }, "Next: the Academy"),
      h("h3", {}, "Learn everything else a DevOps engineer does, by doing it"),
      h("p", {}, "Servers and SSH, DNS and HTTPS, load balancers, Compose and backups, pipeline gates and rollbacks, Terraform, Kubernetes, monitoring, AWS and real incident game days. You type real commands into a simulated world that reacts. No cloud account needed."),
      h("button", { class: "btn btn-go", type: "button", onclick: () => App.show("academy") }, "Open the Academy →")));
  root.append(head, academy, routeCard, missions, extras);
}
function missionCard(m, i, isCur) {
  const pg = Store.data.pg, route = pg.route, done = pg.done[m.id];
  const tasks = typeof m.tasks === "function" ? m.tasks(route) : m.tasks;
  const hints = typeof m.hints === "function" ? m.hints(route) : m.hints;
  const result = h("div", { class: "pg-result", "aria-live": "polite" });
  const needsInput = m.check === "repo" || m.check === "live";
  const input = needsInput ? h("input", { class: "search pg-input", type: "text", spellcheck: "false", autocapitalize: "off",
    placeholder: m.check === "repo" ? "owner/repo  (e.g. octocat/catshop-mini)" : "https://your-app.onrender.com",
    value: m.check === "repo" ? (pg.repo || "") : (pg.url || ""), "aria-label": m.check === "repo" ? "GitHub repository" : "Live URL" }) : null;
  const checkBtn = h("button", { class: "btn btn-go", type: "button", onclick: async () => {
    if (m.check === "self") { completeMission(m, "self"); renderPlayground(); return; }
    checkBtn.disabled = true; const old = checkBtn.textContent; checkBtn.textContent = m.check === "live" || m.check === "loop" ? "Calling your app…" : "Checking GitHub…";
    result.innerHTML = "";
    try {
      const r = await PG_CHECKS[m.check](input ? input.value : "");
      result.append(h("ul", { class: "pg-lines" }, r.lines.map(([s, t]) => h("li", { class: s }, h("span", { class: "mark" }, s === "ok" ? "✓" : s === "warn" ? "!" : "✗"), t))));
      if (r.ok) { completeMission(m, "verified"); setTimeout(renderPlayground, 1600); }
      else { Sfx.play("bad"); result.append(h("p", { class: "pg-fix" }, "Fix the items marked ✗, push, and check again.")); }
    } catch (e) {
      Sfx.play("bad");
      result.append(h("p", { class: "pg-fix" }, e.message));
    }
    checkBtn.disabled = false; checkBtn.textContent = old;
  } }, m.check === "self" ? "I did it" : "Check");
  // Solution: shown inline. The first peek asks (inline, no popup) because it halves the XP.
  const solBox = h("div", { class: "pg-sol", hidden: true });
  const askBox = h("div", { class: "pg-ask", hidden: true });
  const fillSol = () => { if (!solBox.childElementCount) m.solution(route).forEach(([l, c]) => solBox.append(codeBlock(l, c))); };
  const setSol = open => {
    solBox.hidden = !open; askBox.hidden = true; askBox.innerHTML = "";
    if (open) { fillSol(); solBox.classList.remove("reveal"); void solBox.offsetWidth; solBox.classList.add("reveal"); }
    solBtn.textContent = open ? "Hide solution" : "Show solution";
    solBtn.setAttribute("aria-expanded", String(open));
  };
  const ask = (box, text, yes, onYes) => {
    box.innerHTML = "";
    const no = h("button", { class: "btn btn-small", type: "button", onclick: () => { box.hidden = true; box.innerHTML = ""; } }, "Not yet");
    box.append(h("p", { html: text }), h("div", { class: "pg-ask-btns" },
      h("button", { class: "btn btn-small btn-sun", type: "button", onclick: onYes }, yes), no));
    box.hidden = false; Sfx.play("click");
    box.querySelector(".btn-sun").focus({ preventScroll: true });
  };
  const solBtn = h("button", { class: "btn btn-small", type: "button", "aria-expanded": "false", onclick: () => {
    if (!solBox.hidden) return setSol(false);
    if (pg.peek[m.id] || done) return setSol(true);
    ask(askBox, `<b>Try it yourself first?</b> Solving it alone gives <b>${m.xp} XP</b>. Peeking gives <b>${Math.round(m.xp / 2)} XP</b>. The hints above might be enough!`,
      "Show me anyway", () => { pg.peek[m.id] = 1; Store.save(); xpTag.textContent = `+${pgXp(m)} XP`; setSol(true); });
  } }, "Show solution");
  const markBox = h("div", { class: "pg-ask", hidden: true });
  const xpTag = h("span", { class: "tl-time" + (done ? " ok" : "") }, done ? (done === "verified" ? "Verified ✓" : "Done ✓") : `+${pgXp(m)} XP`);
  const isOpen = PG_OPEN_ID === undefined ? isCur : PG_OPEN_ID === m.id;
  const sec = h("li", { class: "tl-step" + (done ? " done" : "") + (isOpen ? " open" : "") + (isCur ? " next" : ""), id: "pg-" + m.id });
  sec.append(h("span", { class: "tl-dot", "aria-hidden": "true" }, done ? "✓" : i + 1),
    h("button", { class: "tl-head", type: "button", "aria-expanded": String(isOpen), onclick: () => { Sfx.play("click"); openMission(isOpen ? "" : m.id); } },
      h("span", { class: "tl-title" }, m.title, isCur && !isOpen ? h("span", { class: "tl-tag" }, "Next") : null),
      !isOpen ? h("span", { class: "tl-why" }, m.why.split(/(?<=\.)\s/)[0]) : null,
      xpTag));
  if (!isOpen) return sec;
  sec.append(h("div", { class: "tl-body" },
    h("div", { class: "why-box" }, h("b", {}, "Why we're doing this"), h("p", {}, m.why)),
    h("h4", { class: "pg-h" }, "Your task"),
    h("p", { class: "pg-goal", html: m.goal }),
    h("ol", { class: "pg-tasks" }, tasks.map(t => h("li", { html: t }))),
    h("div", { class: "pg-help" },
      m.words && m.words.length ? h("details", { class: "pg-words" }, h("summary", {}, "Words used here"),
        h("dl", {}, m.words.map(([w, d]) => [h("dt", {}, w), h("dd", {}, d)]))) : null,
      h("details", { class: "pg-hints" }, h("summary", {}, "Need a hint?"), h("ul", {}, hints.map(t => h("li", { html: t }))))),
    h("div", { class: "pg-check" }, done ? null : input, done ? null : checkBtn, solBtn,
      !done && m.check !== "self" ? h("button", { class: "link-btn", type: "button", onclick: () =>
        ask(markBox, "Mark this mission as done <b>without</b> the automatic check? Use this for a private repo, or if this page can't reach the internet.",
          "Yes, mark it done", () => { completeMission(m, "self"); renderPlayground(); }) }, "Can't use the check? Mark as done") : null),
    markBox, result, askBox, solBox));
  return sec;
}
