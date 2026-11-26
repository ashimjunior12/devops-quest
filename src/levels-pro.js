/* ===================== NEW LEVELS: tier bosses + Pro track ===================== */
// Small helper: a request "waterfall" picture for the tracing level.
function waterfall(spans) {
  const total = Math.max(...spans.map(s => s.start + s.ms));
  return `<div class="wf" aria-label="Trace waterfall">${spans.map(s => `<div class="wf-row"><span class="wf-name" style="padding-left:${s.depth * 14}px">${s.name}</span>
    <span class="wf-track"><i style="left:${s.start / total * 100}%;width:${Math.max(1.5, s.ms / total * 100)}%;background:${s.c || "#8a6cff"}"></i></span><b>${s.ms} ms</b></div>`).join("")}</div>`;
}

LEVELS.push(
/* ---------- Beginner boss ---------- */
{
  id: "bboss", act: 0, icon: "👾", color: "#ff9fb0", title: "Boss: The Laptop Gremlin", topic: "Beginner final exam",
  part: { icon: "🎓", label: "Foundations exam" },
  blurb: "The Laptop Gremlin wants CatShop to stay on one laptop forever. Beat it with everything from the Beginner track.",
  gameName: "A timed boss fight: Linux, networking, SSH, Git, apps and Docker.", hearts: 4,
  lesson: [
    { pic: pic("👾", "💻", "🔒"), title: "Final exam time!", text: "The <b>Laptop Gremlin</b> has locked CatShop on Mia's laptop. Every right answer hits it. Every wrong or slow answer costs a heart. You need <b>7 hits</b> to win. Everything in this fight came up in the Beginner track." }
  ],
  recap: ["Linux, Bash, networking, SSH, Git and Docker are the base of everything in DevOps.", "You can now run, version, connect to and package an app.", "Next: the Intermediate track, where you build pipelines and real cloud infrastructure."],
  lab: [
    { t: "Prove it for real: on your own computer, clone a repo, add a <code>/health</code> route, put it in a container and run it:", c: "git clone https://github.com/<you>/<your-app>.git && cd <your-app>\ndocker build -t myapp:1.0 .\ndocker run -d -p 3000:3000 --name myapp myapp:1.0\ncurl -i http://localhost:3000/health" },
    { t: "Then try the 🧪 Playground. Its first missions use only Beginner skills." }
  ],
  game: api => bossFight(api, [
    { q: "Which command shows the folder you are in right now?", options: ["pwd", "ls -la /", "whoami", "cd .."], why: "pwd = print working directory." },
    { q: "A script says \"Permission denied\" when you run ./deploy.sh. Fix?", options: ["chmod +x deploy.sh", "rm deploy.sh", "sudo reboot", "git push"], why: "The file needs the execute permission." },
    { q: "Which port does HTTPS use by default?", options: ["443", "22", "80", "5432"], why: "443 = HTTPS, 80 = HTTP, 22 = SSH." },
    { q: "DNS turns…", options: ["a name like catshop.com into an IP address", "HTTP into HTTPS", "code into containers", "logs into metrics"], why: "DNS is the internet's phone book." },
    { q: "The safest way to log in to a server?", options: ["SSH keys, with password login turned off", "Root and password123", "Telnet", "Share one password in chat"], why: "Keys can't be guessed. Turn passwords off." },
    { q: "You changed 3 files. Which Git steps save and share them?", options: ["git add → git commit → git push", "git push → git add", "git clone → git init", "git delete → git save"], why: "Stage, commit, push." },
    { q: "Two people changed the same line. Git calls this…", options: ["a merge conflict", "a container", "a rollback", "a pod"], why: "You choose which change to keep, then commit." },
    { q: "Where should a database password go?", options: ["An environment variable / secret, not the code", "Hard-coded in server.js", "In the README", "In the Git commit message"], why: "Config and secrets come from the environment." },
    { q: "A Docker image vs a container?", options: ["Image = recipe/snapshot, container = a running copy of it", "They are the same", "Container = the recipe", "Image = a VM"], why: "You build an image, you run containers from it." },
    { q: "What does -p 8080:3000 mean in docker run?", options: ["Port 8080 on your computer goes to 3000 in the container", "Use 8080 CPUs", "Start 3000 containers", "Retry 8080 times"], why: "host:container." },
    { q: "Which file stops .env and node_modules from going into Git?", options: [".gitignore", "Dockerfile", "README.md", "package.json"], why: ".gitignore lists files Git should ignore." },
    { q: "A tiny URL that tells you \"the app is OK\" is called…", options: ["a health check (/health)", "a commit", "a branch", "a firewall"], why: "Load balancers and deploy scripts call it." }
  ], () => api.win(), { name: "Laptop Gremlin", hue: 140, win: "The Laptop Gremlin is gone! CatShop can leave the laptop now. 🎓" })
},
/* ---------- Intermediate boss ---------- */
{
  id: "iboss", act: 1, icon: "🐙", color: "#7fd8ff", title: "Boss: The Pipeline Kraken", topic: "Intermediate final exam",
  part: { icon: "🏅", label: "Build & Ship exam" },
  blurb: "The Pipeline Kraken is tangling CatShop's builds and servers. Use containers, CI/CD, cloud, Terraform and Kubernetes to beat it.",
  gameName: "A timed boss fight: images, Compose, CI/CD, releases, cloud, IaC, Kubernetes and monitoring.", hearts: 4,
  lesson: [
    { pic: pic("🐙", "🏭", "☁️"), title: "The Kraken rises!", text: "The <b>Pipeline Kraken</b> has wrapped its arms around CatShop's pipeline, cloud network and cluster. You need <b>7 hits</b>. Each question comes from the Intermediate track. Stay calm and read every answer." }
  ],
  recap: ["You can ship: images, Compose, CI/CD, safe releases.", "You can build infra: cloud networks, Terraform, Ansible, Kubernetes.", "You can see it: metrics and dashboards.", "Next: the Pro track. Run it at scale, securely, and recover from anything."],
  lab: [
    { t: "Do the 🧪 Playground missions 1–8. They're exactly this track, for real: Dockerfile → CI → registry → cloud → live URL." }
  ],
  game: api => bossFight(api, [
    { q: "Why copy package.json and run npm ci BEFORE copying the rest of the code in a Dockerfile?", options: ["So the dependency layer stays cached when only code changes", "It makes the image bigger", "Docker needs it alphabetically", "To skip tests"], why: "Layer caching: slow steps first, changing files last." },
    { q: "Which tag should production deploy?", options: ["A fixed version or the commit SHA", ":latest", ":newest-maybe", "No tag at all"], why: "Fixed tags are repeatable and easy to roll back." },
    { q: "In Compose, the database lost its data after a restart. What was missing?", options: ["A named volume", "A bigger port", "A second network", "A .gitignore"], why: "Data lives in volumes, not in the container." },
    { q: "In GitHub Actions, what makes the deploy job wait for tests?", options: ["needs: test", "wait: 10", "after: maybe", "runs-on: test"], why: "needs: sets the job order." },
    { q: "Blue/green deployment means…", options: ["Two full environments, switch traffic at once, switch back to roll back", "Paint the servers", "Deploy only on Tuesdays", "Delete the old version first"], why: "Instant switch and instant rollback." },
    { q: "Where should the database live in a cloud network?", options: ["A private subnet, reachable only from the app", "A public subnet, open to 0.0.0.0/0", "On your laptop", "In the load balancer"], why: "Only public things go in public subnets." },
    { q: "What does terraform plan do?", options: ["Shows what will change, without changing anything", "Deletes everything", "Builds a Docker image", "Pushes to Git"], why: "Always read the plan before apply." },
    { q: "Where should Terraform state live for a team?", options: ["A remote backend with locking (e.g. S3 + locking, Terraform Cloud)", "Only on one laptop", "In a public Git repo with secrets", "In a sticky note"], why: "Shared, locked, backed up." },
    { q: "Ansible is great for…", options: ["Configuring many servers the same way, repeatably", "Drawing dashboards", "Storing images", "DNS lookups"], why: "Playbooks = idempotent server setup." },
    { q: "Which Kubernetes object keeps 3 copies of your app running?", options: ["Deployment", "ConfigMap", "Namespace", "Secret"], why: "A Deployment manages a ReplicaSet of pods." },
    { q: "Which object gives pods one stable address inside the cluster?", options: ["Service", "Pod", "Volume", "Job"], why: "Pods come and go. The Service stays." },
    { q: "The four golden signals are latency, traffic, errors and…", options: ["saturation", "happiness", "colors", "commits"], why: "Saturation = how full your resources are." }
  ], () => api.win(), { name: "Pipeline Kraken", hue: 200, win: "The Pipeline Kraken lets go! CatShop's pipeline flows again. 🏅" })
},
/* ---------- Pro: GitOps ---------- */
{
  id: "gitops", act: 2, icon: "🔄", color: "#9ff0c4", title: "Git Autopilot", topic: "GitOps with Argo CD: pull-based deploys, drift, self-heal",
  part: { icon: "🔄", label: "GitOps autopilot" },
  blurb: "Let Git drive the cluster: Argo CD pulls the desired state from Git and fixes any drift by itself.",
  gameName: "Sort push vs. pull deploys, write an Argo CD Application, then answer 3 GitOps questions.", hearts: 4,
  lesson: [
    { pic: pic("🤖", "→", "☸️", "≠", "🔄"), title: "Push vs. pull", text: "In a <b>push</b> deploy, CI runs <code>kubectl apply</code>, so CI needs the keys to your cluster. In <b>GitOps</b> an agent <b>inside</b> the cluster (<b>Argo CD</b> or <b>Flux</b>) watches a Git repo and <b>pulls</b> changes in. No cluster keys in CI." },
    { pic: pic("📜", "🔒", "⬇️", "🔁"), title: "The 4 GitOps rules", text: "From OpenGitOps: the system is <b>declarative</b> (YAML says what you want), <b>versioned and immutable</b> (it's in Git), <b>pulled automatically</b>, and <b>continuously reconciled</b>. The agent keeps comparing \"what Git says\" with \"what's running\"." },
    { pic: pic("😈", "✍️", "☸️", "→", "🩹"), title: "Drift and self-heal", text: "Someone runs <code>kubectl edit</code> at 2 a.m. Now the cluster differs from Git: it's <b>OutOfSync</b>. With <b>selfHeal</b> on, Argo CD puts it back. To roll back, you <code>git revert</code> the commit. Git history is your audit log." },
    { pic: pic("📦", "→", "📝", "→", "🔀", "→", "🚀"), title: "Two repos", text: "Usually: an <b>app repo</b> (code; CI tests it and builds the image) and a <b>config repo</b> (Kubernetes YAML or Helm values). CI opens a PR that bumps the image tag. Merging the PR <b>is</b> the deploy. Promote staging → prod with another PR." }
  ],
  recap: ["GitOps: Git is the single source of truth, an in-cluster agent pulls and applies it.", "No cluster credentials in CI. Every change is a reviewed commit.", "OutOfSync = live differs from Git. selfHeal fixes drift, prune removes deleted things.", "Roll back with git revert. Promote environments with pull requests."],
  lab: [
    { t: "Make a local cluster (kind or k3d), then install Argo CD:", c: "kind create cluster --name gitops\nkubectl create namespace argocd\nkubectl apply -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml\nkubectl -n argocd rollout status deploy/argocd-server" },
    { t: "Open the UI and get the first admin password:", c: "kubectl -n argocd port-forward svc/argocd-server 8080:443\n# new terminal:\nkubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d" },
    { t: "Point it at Argo's public demo repo, then change something by hand and watch it heal:", c: "kubectl apply -n argocd -f - <<'EOF'\napiVersion: argoproj.io/v1alpha1\nkind: Application\nmetadata: { name: guestbook, namespace: argocd }\nspec:\n  project: default\n  source: { repoURL: https://github.com/argoproj/argocd-example-apps, targetRevision: HEAD, path: guestbook }\n  destination: { server: https://kubernetes.default.svc, namespace: default }\n  syncPolicy: { automated: { prune: true, selfHeal: true } }\nEOF\nkubectl scale deploy guestbook-ui --replicas=5   # watch Argo CD set it back" }
  ],
  game: api => rounds(api, [
    next => binGame(api, {
      prompt: "Is each deploy <b>push-style</b> (CI pushes into the cluster) or <b>GitOps</b> (the cluster pulls from Git)?",
      bins: [{ id: "push", icon: "📤", label: "Push-style", sub: "CI talks to the cluster" }, { id: "pull", icon: "🔄", label: "GitOps (pull)", sub: "agent in cluster pulls Git" }],
      items: [
        { icon: "🤖", label: "CI job runs kubectl apply with a cluster admin token", bin: "push", why: "CI holds the cluster keys. That's push." },
        { icon: "🐙", label: "Argo CD sees a new commit in the config repo and syncs", bin: "pull", why: "The agent pulls from Git. GitOps!" },
        { icon: "🔀", label: "Merging a PR that bumps the image tag deploys the app", bin: "pull", why: "The merge is the deploy." },
        { icon: "💻", label: "An engineer runs helm upgrade from their laptop", bin: "push", why: "Manual push, and Git doesn't know about it." },
        { icon: "🩹", label: "A manual kubectl edit is undone automatically within minutes", bin: "pull", why: "Continuous reconciliation = self-heal." },
        { icon: "🔑", label: "The kubeconfig is stored as a GitHub Actions secret", bin: "push", why: "Cluster creds in CI = push model." }
      ], doneSay: "You can spot GitOps from a mile away!"
    }, next),
    next => fillGame(api, {
      file: "argocd/catshop-prod.yaml", prompt: "Tell Argo CD to keep CatShop prod in sync with the config repo, delete removed things, and undo manual changes.",
      code: "apiVersion: argoproj.io/v1alpha1\nkind: ⟦0⟧\nmetadata:\n  name: catshop-prod\n  namespace: argocd\nspec:\n  project: default\n  source:\n    repoURL: https://github.com/catshop/k8s-config\n    targetRevision: main\n    path: ⟦1⟧\n  destination:\n    server: https://kubernetes.default.svc\n    namespace: catshop\n  syncPolicy:\n    automated:\n      prune: ⟦2⟧\n      ⟦3⟧: true",
      blanks: [
        { options: ["Application", "Deployment", "Pipeline", "Service"], why: "An Argo CD Application links a Git path to a cluster + namespace.", hint: "Argo CD's own object type." },
        { options: ["apps/catshop/prod", "/etc/passwd", "node_modules", "src/server.js"], why: "The folder in the config repo with prod's manifests.", hint: "Which folder holds the prod YAML?" },
        { options: ["true", "false", "maybe", "\"later\""], why: "prune: true deletes resources you removed from Git.", hint: "We want removed things deleted." },
        { options: ["selfHeal", "autoBreak", "ignoreDrift", "pushNow"], why: "selfHeal undoes manual changes in the cluster.", hint: "Undo drift automatically." }
      ], doneSay: "Argo CD now flies CatShop on autopilot! ✈️"
    }, next),
    next => quizRound(api, [
      { q: "Version 3.2 is broken in prod. What's the GitOps way to roll back?", options: ["git revert the commit that bumped the tag", "kubectl edit the deployment by hand", "Delete the cluster", "Email the Argo CD team"], why: "Git goes back, Argo CD follows. History stays clean.", hint: "In GitOps, everything starts with Git." },
      { q: "Argo CD shows the app as OutOfSync. What does it mean?", options: ["What's running differs from what Git says", "The app is offline", "Git is down", "The image is too big"], why: "OutOfSync = drift between desired (Git) and live state." },
      { q: "Why is GitOps safer than CI pushing with kubectl?", options: ["CI doesn't need cluster admin credentials, and every change is a reviewed commit", "It's faster to type", "It needs no YAML", "It turns off security"], why: "Fewer secrets in CI, full audit trail in Git." }
    ], next)
  ])
},
/* ---------- Pro: Observability & OpenTelemetry ---------- */
{
  id: "otel", act: 3, icon: "🧭", color: "#ffd59e", title: "Trace Detective", topic: "Observability: OpenTelemetry, traces, metrics, logs",
  part: { icon: "🧭", label: "Distributed tracing" },
  blurb: "Follow one slow checkout through five services and find the guilty one, using traces, logs and metrics.",
  gameName: "Sort signals, find the slow span in a trace, then wire an OpenTelemetry Collector.", hearts: 4,
  lesson: [
    { pic: pic("📈", "+", "📜", "+", "🧵"), title: "Three signals", text: "<b>Metrics</b> are numbers over time (requests per second, p95 latency). <b>Logs</b> are events with details. <b>Traces</b> follow <b>one request</b> through every service it touches. Each step is a <b>span</b> with a start time and a duration." },
    { pic: pic("❓", "→", "🔦"), title: "Monitoring vs. observability", text: "Monitoring answers questions you planned for (\"is CPU high?\"). <b>Observability</b> lets you ask <b>new</b> questions during an incident (\"why are only iPhone users in Brazil slow?\") without shipping new code." },
    { pic: pic("🧩", "→", "📮", "→", "📊"), title: "OpenTelemetry", text: "<b>OpenTelemetry (OTel)</b> is the open standard for all three signals. Your app sends data to the <b>OTel Collector</b>, which forwards it to Prometheus, Jaeger, Grafana or a vendor. Switch tools without changing your code." },
    { pic: pic("🆔", "🔗", "📜"), title: "Connect the dots", text: "Put the <b>trace_id</b> in every log line, so you can jump from a slow trace straight to its logs. Careful: a metric label like <code>user_id</code> creates millions of series and slows Prometheus down. Put user IDs in logs and traces." }
  ],
  recap: ["Metrics = numbers over time, logs = events, traces = one request's journey (made of spans).", "OpenTelemetry: one vendor-neutral SDK + Collector for all signals, sent over OTLP.", "Add trace_id to logs to connect them. Keep metric labels low-cardinality.", "Observability lets you ask new questions during incidents."],
  lab: [
    { t: "Start Jaeger (a trace viewer that accepts OTLP):", c: "docker run --rm -d --name jaeger -p 16686:16686 -p 4317:4317 -p 4318:4318 jaegertracing/jaeger:latest\n# UI: http://localhost:16686" },
    { t: "Trace a Node app with zero code changes, using auto-instrumentation:", c: "npm install @opentelemetry/api @opentelemetry/auto-instrumentations-node\nexport OTEL_SERVICE_NAME=catshop\nexport OTEL_TRACES_EXPORTER=otlp\nexport OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318\nnode --require @opentelemetry/auto-instrumentations-node/register server.js" },
    { t: "Click around your app, then open Jaeger, pick <b>catshop</b> and look at the spans of one request." }
  ],
  game: api => rounds(api, [
    next => binGame(api, {
      prompt: "Which signal is this: a <b>metric</b>, a <b>log</b> or a <b>trace</b>?",
      bins: [{ id: "m", icon: "📈", label: "Metric", sub: "number over time" }, { id: "l", icon: "📜", label: "Log", sub: "one event, with details" }, { id: "t", icon: "🧵", label: "Trace", sub: "one request's journey" }],
      items: [
        { icon: "⏱️", label: "http_request_duration_seconds p95 = 0.42", bin: "m", why: "A number tracked over time." },
        { icon: "🧾", label: "ERROR payment declined order=8812 trace_id=4bf9…", bin: "l", why: "One event with details (and a trace_id!)." },
        { icon: "🧵", label: "checkout → cart → payment → email, with timings for each", bin: "t", why: "One request across services = a trace of spans." },
        { icon: "💾", label: "Disk used: 71%", bin: "m", why: "A gauge metric." },
        { icon: "👤", label: "INFO user 42 logged in from 10.0.3.7", bin: "l", why: "A single event." },
        { icon: "🐢", label: "Span \"SELECT orders\" took 1.9 s inside the checkout request", bin: "t", why: "A span is a part of a trace." }
      ], doneSay: "Signals sorted!"
    }, next),
    next => quizRound(api, [
      { say: "Here's one slow checkout. Read the waterfall: each bar is a span.", q: "Checkout took 2.3 s. Which span is the real bottleneck?", pic: waterfall([
        { name: "POST /checkout", depth: 0, start: 0, ms: 2300, c: "#8fdcff" },
        { name: "cart-svc GET /cart", depth: 1, start: 20, ms: 90, c: "#3fd6a8" },
        { name: "inventory-svc reserve", depth: 1, start: 120, ms: 140, c: "#3fd6a8" },
        { name: "payment-svc charge", depth: 1, start: 270, ms: 1950, c: "#ff7a6b" },
        { name: "↳ bank-api POST /authorize", depth: 2, start: 290, ms: 1900, c: "#ff7a6b" },
        { name: "email-svc queue", depth: 1, start: 2230, ms: 40, c: "#3fd6a8" }
      ]), options: ["The bank API call inside payment-svc (1.9 s)", "cart-svc (90 ms)", "email-svc (40 ms)", "The POST /checkout span itself"], why: "The parent span is slow because its child (bank-api) is slow. Look for the deepest long bar.", hint: "The top span includes all its children. Which child is long?" },
      { q: "You want to find the logs for that exact slow request. What helps most?", options: ["A trace_id in every log line", "Bigger log files", "Logging to a file on each server", "Turning logs off"], why: "Search logs by trace_id and jump straight to them." },
      { q: "A developer adds user_id as a Prometheus metric label (2 million users). Problem?", options: ["Huge cardinality: millions of time series", "No problem at all", "Metrics can't have labels", "It makes logs slower"], why: "Each label value is a new series. Put user_id in traces/logs." }
    ], next),
    next => fillGame(api, {
      file: "otel-collector.yaml", prompt: "Wire the OpenTelemetry Collector: receive OTLP from the apps, batch it, send traces to Tempo and metrics to Prometheus.",
      code: "receivers:\n  ⟦0⟧:\n    protocols:\n      grpc:\n      http:\nprocessors:\n  ⟦1⟧:\nexporters:\n  otlp/tempo:\n    endpoint: tempo:4317\n    tls: { insecure: true }\n  prometheus:\n    endpoint: 0.0.0.0:8889\nservice:\n  pipelines:\n    traces:\n      receivers: [otlp]\n      processors: [batch]\n      exporters: [⟦2⟧]\n    metrics:\n      receivers: [otlp]\n      processors: [batch]\n      exporters: [⟦3⟧]",
      blanks: [
        { options: ["otlp", "smtp", "ftp", "syslog-only"], why: "OTLP is OpenTelemetry's own protocol.", hint: "The OpenTelemetry protocol." },
        { options: ["batch", "delete", "shuffle", "sleep"], why: "batch groups data before sending: fewer, bigger requests.", hint: "Group data before sending." },
        { options: ["otlp/tempo", "prometheus", "email", "stdout-only"], why: "Traces go to Tempo.", hint: "Which exporter stores traces?" },
        { options: ["prometheus", "otlp/tempo", "jaeger-ui", "git"], why: "Metrics are exposed for Prometheus to scrape.", hint: "Which exporter is for metrics?" }
      ], doneSay: "Every signal flows to the right place! 🧭"
    }, next)
  ])
},
/* ---------- Pro: Supply chain security ---------- */
{
  id: "supply", act: 3, icon: "🔏", color: "#c9b8ff", title: "Supply Chain Guard", topic: "Supply chain security: SBOMs, signing, pinning, OIDC, SLSA",
  part: { icon: "🔏", label: "Signed images" },
  blurb: "Attackers now hack the build itself. Lock down CatShop's pipeline: pinned actions, SBOMs, scans and signed images.",
  gameName: "Sort safe vs. risky pipeline habits, then harden a release workflow.", hearts: 4,
  lesson: [
    { pic: pic("🏭", "🦹", "📦"), title: "Attack the factory", text: "Why hack one app when you can hack the <b>build</b> that makes thousands? It has happened: SolarWinds (2020), the <b>xz-utils</b> backdoor (2024), and a popular GitHub Action that leaked CI secrets (2025). Your pipeline needs protecting too." },
    { pic: pic("📌", "#️⃣", "🔒"), title: "Pin and limit", text: "A tag like <code>@v4</code> can be moved to new code by whoever owns it. <b>Pin third-party actions to a full commit SHA</b>. Give each job the fewest <code>permissions:</code> it needs. Use <b>OIDC</b> instead of storing cloud keys." },
    { pic: pic("🧾", "→", "🔍"), title: "SBOM: the ingredient list", text: "An <b>SBOM</b> lists every library inside your image, like the ingredients on a food label. Make one with <b>Syft</b>. When a big bug is announced, you can answer \"are we affected?\" in seconds. Scan with <b>Trivy</b> and stop on critical bugs." },
    { pic: pic("✍️", "📦", "→", "✅", "☸️"), title: "Sign and verify", text: "<b>cosign</b> signs your image so nobody can swap it. In CI it signs <b>keyless</b>, using GitHub's identity instead of a stored key. Sign the <b>digest</b>, not the tag. Before deploying, a policy checks the signature and blocks anything unsigned." }
  ],
  recap: ["The build pipeline is an attack target. Treat it like production.", "Pin third-party actions to a commit SHA, minimal permissions, OIDC instead of stored keys.", "SBOM (Syft) + vulnerability scan (Trivy/Grype) on every build.", "Sign image digests with cosign keyless, verify before deploy, add SLSA provenance."],
  lab: [
    { t: "Make an SBOM and scan it:", c: "syft ghcr.io/<you>/catshop-mini:<sha> -o cyclonedx-json > sbom.json\ngrype sbom:sbom.json --fail-on critical" },
    { t: "In GitHub Actions, sign keyless and attach provenance (job needs <code>id-token: write</code>, <code>attestations: write</code>):", c: "      - uses: sigstore/cosign-installer@v3\n      - run: cosign sign --yes ghcr.io/${{ github.repository }}@${{ steps.build.outputs.digest }}\n      - uses: actions/attest-build-provenance@v2\n        with:\n          subject-name: ghcr.io/${{ github.repository }}\n          subject-digest: ${{ steps.build.outputs.digest }}\n          push-to-registry: true" },
    { t: "Verify it from your laptop:", c: "cosign verify ghcr.io/<you>/catshop-mini@sha256:<digest> \\\n  --certificate-identity-regexp 'https://github.com/<you>/.*' \\\n  --certificate-oidc-issuer https://token.actions.githubusercontent.com\ngh attestation verify oci://ghcr.io/<you>/catshop-mini@sha256:<digest> --owner <you>" }
  ],
  game: api => rounds(api, [
    next => binGame(api, {
      prompt: "Is this pipeline habit <b>safe</b> or <b>risky</b>?",
      bins: [{ id: "ok", icon: "🛡️", label: "Safe", sub: "keep doing it" }, { id: "bad", icon: "⚠️", label: "Risky", sub: "fix it" }],
      items: [
        { icon: "📌", label: "uses: some-org/action@3f1e9a4c…(full 40-char SHA)", bin: "ok", why: "A SHA can't be moved to new code." },
        { icon: "🏷️", label: "uses: random-person/cool-action@main", bin: "bad", why: "main can change any time, to anything." },
        { icon: "🔑", label: "AWS_SECRET_ACCESS_KEY stored for years in repo secrets", bin: "bad", why: "Long-lived keys leak. Use OIDC for short-lived creds." },
        { icon: "🎟️", label: "permissions: contents: read (only what the job needs)", bin: "ok", why: "Least privilege for the GITHUB_TOKEN." },
        { icon: "🧾", label: "Every image gets an SBOM and a Trivy scan", bin: "ok", why: "You know what's inside, and bad CVEs stop the build." },
        { icon: "🐚", label: "run: curl https://get.sketchy.sh | sudo bash", bin: "bad", why: "Running unknown remote code as root in CI." },
        { icon: "✍️", label: "Deploy only images whose cosign signature checks out", bin: "ok", why: "Unsigned or tampered images are blocked." },
        { icon: "🙈", label: "pull_request_target job checks out and runs the fork's code with secrets", bin: "bad", why: "Classic way to steal secrets from a public repo." }
      ], doneSay: "Your eye for risk is sharp!"
    }, next),
    next => fillGame(api, {
      file: ".github/workflows/release.yml", prompt: "Harden CatShop's release: keyless signing, a pinned checkout, a scan that blocks critical bugs, and a signature on the exact image.",
      code: "permissions:\n  contents: read\n  packages: write\n  id-token: ⟦0⟧        # lets cosign use OIDC\n\njobs:\n  release:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@⟦1⟧\n      - id: build\n        run: |\n          docker build -t $IMAGE:$GITHUB_SHA .\n          docker push $IMAGE:$GITHUB_SHA\n          echo \"digest=$(docker inspect --format='{{index .RepoDigests 0}}' $IMAGE:$GITHUB_SHA | cut -d@ -f2)\" >> $GITHUB_OUTPUT\n      - run: syft $IMAGE:$GITHUB_SHA -o spdx-json > sbom.spdx.json\n      - run: trivy image --severity CRITICAL --exit-code ⟦2⟧ $IMAGE:$GITHUB_SHA\n      - run: cosign ⟦3⟧ --yes $IMAGE@⟦4⟧",
      blanks: [
        { options: ["write", "read", "none", "admin"], why: "id-token: write lets the job request an OIDC token for keyless signing.", hint: "The job must be able to request a token." },
        { options: ["08c6903cd8c0fde910a37f88322edcfb5dd907a8", "main", "latest", "*"], why: "Pinned to a full commit SHA: nobody can swap the code under you.", hint: "Which one can never change?" },
        { options: ["1", "0", "-1", "maybe"], why: "Exit code 1 fails the job when a critical CVE is found.", hint: "We want the build to fail." },
        { options: ["sign", "delete", "pull", "login"], why: "cosign sign creates the signature.", hint: "What do we do to the image?" },
        { options: ["${{ steps.build.outputs.digest }}", ":latest", "${{ github.actor }}", "\"any\""], why: "Sign the digest (sha256:…): it names the exact bytes. Tags can move.", hint: "Tags can move. What can't?" }
      ], doneSay: "CatShop's supply chain is locked tight! 🔏"
    }, next)
  ])
},
/* ---------- Pro: Chaos engineering ---------- */
{
  id: "chaos", act: 3, icon: "🐒", color: "#ffb4e1", title: "Chaos Lab", topic: "Chaos engineering & resilience patterns",
  part: { icon: "🐒", label: "Chaos tested" },
  blurb: "Break CatShop on purpose, in a safe and planned way, to find weak spots before customers do.",
  gameName: "Order a chaos experiment, match each failure with its fix, then answer 3 resilience questions.", hearts: 4,
  lesson: [
    { pic: pic("🐒", "🔌", "🖥️"), title: "Break it on purpose", text: "Netflix built <b>Chaos Monkey</b> to randomly turn off servers in production. If the app survives, great. If not, they found a weakness <b>on a Tuesday afternoon</b> instead of during a holiday sale. That's <b>chaos engineering</b>: careful experiments, not random destruction." },
    { pic: pic("📏", "→", "🤔", "→", "💥", "→", "👀"), title: "The experiment", text: "1) Write down what \"healthy\" means in numbers. 2) Guess: \"if one payment pod dies, nothing changes\". 3) Start small, with an <b>abort button</b>. 4) Break it. 5) Watch. 6) Fix what broke, then repeat the test regularly." },
    { pic: pic("⏱️", "🔁", "🔌", "🧱"), title: "Resilience patterns", text: "<b>Timeouts</b>: never wait forever. <b>Retries with backoff and jitter</b>: try again, waiting a bit longer and a bit randomly. <b>Circuit breaker</b>: stop calling a broken service for a while. <b>Graceful degradation</b>: hide a broken feature, keep the rest working." },
    { pic: pic("🧪", "☸️", "🗓️"), title: "Tools and game days", text: "Tools: <b>Chaos Mesh</b> and <b>LitmusChaos</b> for Kubernetes, <b>AWS Fault Injection Service</b>, <b>Gremlin</b>. Run a <b>game day</b>: the team breaks something together, follows the runbook, and writes down what to improve." }
  ],
  recap: ["Chaos engineering = planned experiments that find weaknesses before users do.", "Steady state → hypothesis → small blast radius + abort → inject → observe → fix.", "Timeouts, retries with backoff + jitter, circuit breakers, bulkheads, graceful degradation.", "Chaos Mesh, LitmusChaos, AWS FIS, game days."],
  lab: [
    { t: "Simplest chaos test on any Kubernetes cluster: kill a pod and watch the Deployment replace it. Does the app stay up?", c: "kubectl get pods -l app=catshop\nkubectl delete pod -l app=catshop --wait=false   # in another terminal:\nwhile true; do curl -s -o /dev/null -w '%{http_code}\\n' http://localhost:8080/health; sleep 0.5; done" },
    { t: "Install Chaos Mesh in a test cluster and add 300 ms network delay to one service:", c: "helm repo add chaos-mesh https://charts.chaos-mesh.org\nhelm install chaos-mesh chaos-mesh/chaos-mesh -n chaos-mesh --create-namespace\nkubectl apply -f - <<'EOF'\napiVersion: chaos-mesh.org/v1alpha1\nkind: NetworkChaos\nmetadata: { name: slow-payments }\nspec:\n  action: delay\n  mode: one\n  selector: { labelSelectors: { app: payment } }\n  delay: { latency: \"300ms\" }\n  duration: \"2m\"\nEOF" }
  ],
  game: api => rounds(api, [
    next => orderGame(api, {
      prompt: "Put the chaos experiment steps in the right order. What do you need before breaking anything?",
      items: [
        { icon: "📏", label: "Define steady state", desc: "What does \"healthy\" look like, in numbers?" },
        { icon: "🤔", label: "Write a hypothesis", desc: "\"Killing one pod won't hurt checkout.\"" },
        { icon: "🎯", label: "Limit blast radius", desc: "Staging or 1% of traffic, with an abort button." },
        { icon: "💥", label: "Inject the failure", desc: "Kill a pod, add latency, block a zone." },
        { icon: "👀", label: "Observe the metrics", desc: "Did steady state hold?" },
        { icon: "🛠️", label: "Fix and automate", desc: "Fix the weakness, run the test regularly." }
      ], doneSay: "A safe, scientific chaos experiment! 🔬"
    }, next),
    next => binGame(api, {
      prompt: "Which pattern fixes each problem?",
      bins: [{ id: "to", icon: "⏱️", label: "Timeout" }, { id: "rb", icon: "🔁", label: "Retry + backoff + jitter" }, { id: "cb", icon: "🔌", label: "Circuit breaker" }, { id: "gd", icon: "🪶", label: "Graceful degradation" }],
      items: [
        { icon: "🐌", label: "A call to the shipping API sometimes hangs forever and blocks a thread", bin: "to", why: "Never wait forever. Set a timeout." },
        { icon: "📶", label: "1 in 50 requests to the database fails with a short network blip", bin: "rb", why: "Short blips: retry, but wait a bit longer each time, with randomness." },
        { icon: "🔥", label: "The recommendations service is down. Every call waits 5 s and fails", bin: "cb", why: "Open the breaker: stop calling it for a while, fail fast." },
        { icon: "🛍️", label: "Reviews service is down, but people still want to buy", bin: "gd", why: "Hide reviews, keep checkout working." },
        { icon: "🌩️", label: "After an outage, 10,000 clients retry at the exact same second", bin: "rb", why: "Jitter spreads retries out so the service can recover." },
        { icon: "🖼️", label: "Image CDN is slow: show a placeholder and keep the page fast", bin: "gd", why: "A worse picture beats a broken page." }
      ], doneSay: "CatShop can take a punch now! 🥊"
    }, next),
    next => quizRound(api, [
      { q: "Why add jitter (randomness) to retry delays?", options: ["So many clients don't retry at the same moment and flatten the service again", "To make logs prettier", "So tests run faster", "It's required by HTTP"], why: "Synchronized retries create a thundering herd." },
      { q: "Your first chaos experiment. Where should it run?", options: ["Staging, or a tiny slice of prod with an abort button", "All of prod on Black Friday", "On the CEO's laptop", "Only in your head"], why: "Start small, grow confidence, then widen the blast radius." },
      { q: "A pod was killed and the site went down for 40 s. What probably was missing?", options: ["More than one replica (and a PodDisruptionBudget)", "A bigger logo", "A longer Dockerfile", "A second Git branch"], why: "With 1 replica, any restart is an outage." }
    ], next)
  ])
},
/* ---------- Pro: Platform engineering, policy as code, FinOps ---------- */
{
  id: "platform", act: 3, icon: "🏢", color: "#a6e3ff", title: "Platform HQ", topic: "Platform engineering, DORA metrics, policy as code & FinOps",
  part: { icon: "🏢", label: "Internal platform" },
  blurb: "CatShop now has 12 teams. Build a platform with golden paths, guard it with policy as code, and keep the cloud bill under control.",
  gameName: "Sort the DORA metrics, write a Kyverno policy, then cut the cloud bill.", hearts: 4,
  lesson: [
    { pic: pic("🛣️", "🧑‍💻", "🚀"), title: "Golden paths", text: "With many teams, everyone building their own pipeline is slow and risky. A <b>platform team</b> builds <b>golden paths</b>: click \"new service\" and get a repo, CI, Dockerfile, dashboards and alerts, ready to go." },
    { pic: pic("🗂️", "👀", "📦"), title: "A platform is a product", text: "Developers are the platform team's customers. A portal like <b>Backstage</b> lists every service and who owns it. If the golden path is harder than doing it by hand, nobody will use it, so make it the easy choice." },
    { pic: pic("🚀", "⏳", "💥", "🩹"), title: "DORA metrics", text: "Four numbers show how well a team delivers: <b>deploy frequency</b>, <b>lead time</b> (commit → production), <b>change failure rate</b> (% of deploys that cause trouble) and <b>recovery time</b>. The best teams are fast <b>and</b> stable." },
    { pic: pic("👮", "📜", "☸️"), title: "Policy as code", text: "Write the rules as code and check them automatically: \"no <code>:latest</code> tags\", \"every pod has CPU and memory limits\". <b>Kyverno</b> or <b>OPA Gatekeeper</b> block bad configs in Kubernetes. <b>Checkov</b> checks Terraform in CI." },
    { pic: pic("💸", "🏷️", "📉"), title: "FinOps", text: "The cloud bill is your job too. <b>Tag</b> everything with team and app. <b>Rightsize</b> big idle servers. <b>Autoscale</b>. Use cheap <b>spot</b> machines for batch jobs. Turn off test environments at night. Set <b>budget alerts</b>." }
  ],
  recap: ["Platform engineering: self-service golden paths, run as a product (Backstage portal).", "DORA: deployment frequency, lead time, change failure rate, recovery time.", "Policy as code (Kyverno, OPA Gatekeeper, Checkov) blocks bad configs automatically.", "FinOps: tags, rightsizing, autoscaling, spot, schedules, budgets."],
  lab: [
    { t: "Install Kyverno in a test cluster and block <code>:latest</code> images:", c: "helm repo add kyverno https://kyverno.github.io/kyverno/\nhelm install kyverno kyverno/kyverno -n kyverno --create-namespace\n# apply the policy from the game, then try:\nkubectl run test --image=nginx:latest   # should be rejected" },
    { t: "Scan your Terraform for risky settings in CI:", c: "pip install checkov\ncheckov -d ./infra" },
    { t: "Make a monthly budget alert so a forgotten server can't surprise you (AWS example):", c: "aws budgets create-budget --account-id <id> \\\n  --budget '{\"BudgetName\":\"monthly\",\"BudgetLimit\":{\"Amount\":\"20\",\"Unit\":\"USD\"},\"TimeUnit\":\"MONTHLY\",\"BudgetType\":\"COST\"}'" }
  ],
  game: api => rounds(api, [
    next => binGame(api, {
      prompt: "Which <b>DORA metric</b> does each fact describe?",
      bins: [{ id: "df", icon: "🚀", label: "Deploy frequency" }, { id: "lt", icon: "⏳", label: "Lead time" }, { id: "cfr", icon: "💥", label: "Change failure rate" }, { id: "rt", icon: "🩹", label: "Recovery time" }],
      items: [
        { icon: "📅", label: "CatShop ships to production 14 times a day", bin: "df", why: "How often you deploy." },
        { icon: "🕑", label: "A commit reaches production 3 hours after it's merged", bin: "lt", why: "Commit → production time." },
        { icon: "📊", label: "4 out of 100 deploys needed a rollback or hotfix", bin: "cfr", why: "% of changes that fail." },
        { icon: "⏪", label: "After a bad deploy, the site was healthy again in 9 minutes", bin: "rt", why: "How fast you recover." },
        { icon: "🐌", label: "Code waits 2 weeks for the monthly release train", bin: "lt", why: "Long waits = long lead time." },
        { icon: "🔥", label: "Every third release breaks something", bin: "cfr", why: "A high change failure rate." }
      ], doneSay: "You speak DORA fluently!"
    }, next),
    next => fillGame(api, {
      file: "policies/no-latest.yaml", prompt: "Write a Kyverno policy for the whole cluster that blocks any pod using an image tagged <code>:latest</code>.",
      code: "apiVersion: kyverno.io/v1\nkind: ⟦0⟧\nmetadata:\n  name: disallow-latest-tag\nspec:\n  rules:\n    - name: require-fixed-tag\n      match:\n        any:\n          - resources:\n              kinds: [⟦1⟧]\n      validate:\n        failureAction: ⟦2⟧\n        message: \"Use a fixed image tag, not :latest\"\n        pattern:\n          spec:\n            containers:\n              - image: \"⟦3⟧\"",
      blanks: [
        { options: ["ClusterPolicy", "Deployment", "Ingress", "Pipeline"], why: "A ClusterPolicy applies to every namespace.", hint: "A policy for the whole cluster." },
        { options: ["Pod", "Node", "Secret", "Namespace"], why: "Pods run the images, so check Pods (Kyverno also auto-applies it to Deployments etc.).", hint: "Which object runs containers?" },
        { options: ["Enforce", "Audit", "Ignore", "Maybe"], why: "Enforce blocks it. Audit only reports.", hint: "We want to block, not just report." },
        { options: ["!*:latest", "*:latest", "latest", "*"], why: "! means \"must NOT match\". Any image except *:latest.", hint: "The image must NOT end in :latest." }
      ], doneSay: "Bad configs now bounce off the cluster! 👮"
    }, next),
    next => binGame(api, {
      prompt: "FinOps time! Does this <b>save money</b> or <b>waste money</b>?",
      bins: [{ id: "save", icon: "💰", label: "Saves money" }, { id: "waste", icon: "🔥", label: "Wastes money" }],
      items: [
        { icon: "🌙", label: "Dev and staging shut down at night and on weekends", bin: "save", why: "~65% fewer hours billed." },
        { icon: "🦣", label: "A 64-CPU server running at 3% CPU all month", bin: "waste", why: "Rightsize it." },
        { icon: "🎰", label: "Spot instances for nightly batch jobs", bin: "save", why: "Big discounts for work that can be interrupted." },
        { icon: "📸", label: "3 years of daily disk snapshots, never deleted", bin: "waste", why: "Add a lifecycle/retention rule." },
        { icon: "🏷️", label: "Every resource tagged with team and app", bin: "save", why: "You can see who spends what." },
        { icon: "🌍", label: "A test cluster someone forgot in another region", bin: "waste", why: "Budgets + alerts catch these." }
      ], doneSay: "The CFO wants to buy you lunch! 🥪"
    }, next)
  ])
}
);
