/* ===================== ACT 4 · RUN IT LIKE A PRO ===================== */
LEVELS.push(
/* ---------- 21 ---------- */
{
  id: "monitor", act: 3, icon: "🔍", color: "#ffe066", title: "Monitor Detective", topic: "Monitoring: metrics, Prometheus, Grafana",
  part: { icon: "📈", label: "Dashboards" },
  blurb: "Read dashboards and logs to find out why CatShop is sick, and fix it.",
  gameName: "Solve 4 mystery outages from charts and logs, then sort metrics, logs and traces.", hearts: 5,
  lesson: [
    { pic: pic("🩺", "❤️", "📈"), title: "Is CatShop healthy?", text: "You can't fix what you can't see. <b>Observability</b> means having enough signals to understand what your system is doing." },
    { pic: pic(tag("metrics"), tag("logs", "b"), tag("traces", "c")), title: "The 3 signals", text: "<b>Metrics</b>: numbers over time (CPU 80%). <b>Logs</b>: the diary of events (ERROR db timeout). <b>Traces</b>: the path of one request through many services, showing where time was spent." },
    { pic: pic("🚦", "⏱️", "❌", "🔥"), title: "The 4 golden signals", text: "Watch these for every service: <b>Latency</b> (how slow), <b>Traffic</b> (how many requests), <b>Errors</b> (how many fail), <b>Saturation</b> (how full: CPU, memory, disk)." },
    { pic: pic("🔥", "→", "📊"), title: "Prometheus & Grafana", text: "<b>Prometheus</b> collects metrics by visiting each app's <code>/metrics</code> page every few seconds. <b>Grafana</b> draws dashboards from them. <b>node_exporter</b> gives server metrics. In the cloud: CloudWatch, Datadog, New Relic." }
  ],
  recap: ["Metrics, logs and traces are the 3 signals.", "Golden signals: latency, traffic, errors, saturation.", "Prometheus collects, Grafana shows.", "Find the cause: what changed? Traffic, memory, disk, or a new deploy?"],
  lab: [
    { t: "Run Prometheus, Grafana and node_exporter locally with Compose. Save as monitoring.yml:", c: "services:\n  prometheus:\n    image: prom/prometheus\n    ports: [\"9090:9090\"]\n    volumes: [\"./prometheus.yml:/etc/prometheus/prometheus.yml\"]\n  node:\n    image: prom/node-exporter\n  grafana:\n    image: grafana/grafana\n    ports: [\"3001:3000\"]" },
    { t: "And prometheus.yml next to it:", c: "global:\n  scrape_interval: 15s\nscrape_configs:\n  - job_name: node\n    static_configs:\n      - targets: [\"node:9100\"]" },
    { t: "Start it. Open Grafana at localhost:3001 (admin/admin), add Prometheus (http://prometheus:9090) as a data source, and import dashboard ID 1860 (Node Exporter Full):", c: "docker compose -f monitoring.yml up -d" },
    { t: "Try a PromQL query in Prometheus (localhost:9090). It shows CPU use:", c: "100 - (avg(rate(node_cpu_seconds_total{mode=\"idle\"}[5m])) * 100)" }
  ],
  game: api => {
    const flat = (v, n = 10) => Array(n).fill(v);
    const A = dashboard([
      spark("👥 Requests/s", [100, 110, 120, 300, 800, 1500, 1600, 1600, 1550, 1600], { max: 1800, unit: "", color: "#3fd6a8" }),
      spark("🔥 CPU", [30, 32, 35, 45, 70, 92, 99, 99, 98, 99], { warn: 90 }),
      spark("🧠 Memory", [40, 41, 40, 42, 44, 45, 45, 46, 45, 46], { warn: 90 }),
      spark("🐢 Latency", [0.2, 0.2, 0.2, 0.4, 1.2, 3.1, 4.5, 4.8, 4.6, 4.9], { max: 5, unit: "s", warn: 2 })
    ], ["INFO  Black Friday sale started! 🎉", "WARN  request queue is very long", "WARN  CPU at 99% on all pods"]);
    const B = dashboard([
      spark("👥 Requests/s", [200, 210, 190, 205, 200, 210, 195, 200, 205, 200], { max: 400, unit: "", color: "#3fd6a8" }),
      spark("🔥 CPU", [30, 31, 30, 32, 31, 30, 33, 31, 30, 32], { warn: 90 }),
      spark("🧠 Memory", [30, 42, 55, 68, 81, 94, 99, 30, 44, 58], { warn: 90 }),
      spark("❌ Errors", [0, 0, 0, 0, 1, 3, 12, 0, 0, 0], { max: 15, warn: 5 })
    ], ["WARN  memory at 94%", "ERROR OOMKilled: container used too much memory", "INFO  pod restarted", "WARN  memory growing again…"]);
    const C = dashboard([
      spark("👥 Requests/s", flat(300).map((v, i) => v + (i % 3) * 5), { max: 600, unit: "", color: "#3fd6a8", mark: 5 }),
      spark("🔥 CPU", [35, 34, 36, 35, 34, 36, 35, 37, 36, 35], { warn: 90, mark: 5 }),
      spark("🧠 Memory", [50, 51, 50, 52, 51, 50, 52, 51, 50, 51], { warn: 90, mark: 5 }),
      spark("❌ Errors", [0.4, 0.5, 0.4, 0.5, 0.4, 12, 15, 14, 16, 15], { max: 20, warn: 5, mark: 5 })
    ], ["INFO  deployed version v2.3", "ERROR TypeError: cart is undefined", "ERROR checkout failed for user 4412"]);
    const D = dashboard([
      spark("👥 Requests/s", [150, 160, 150, 155, 160, 150, 155, 150, 160, 150], { max: 300, unit: "", color: "#3fd6a8" }),
      spark("🔥 CPU", [25, 26, 25, 27, 26, 25, 24, 22, 20, 18], { warn: 90 }),
      spark("💽 Disk", [70, 74, 79, 84, 89, 94, 98, 100, 100, 100], { warn: 90 }),
      spark("❌ Errors", [0, 0, 0, 0, 0, 1, 4, 9, 11, 12], { max: 15, warn: 5 })
    ], ["WARN  log file app.log is 40 GB", "ERROR No space left on device", "ERROR could not save upload"]);
    rounds(api, [
      next => quizRound(api, [
        { pic: A, say: "Case 1: The big sale started and everything got slow.", q: "🕵️ Case 1: What's wrong?", options: ["Way more traffic than usual. The servers are too busy", "A memory leak", "The disk is full", "A bad new version"], why: "Traffic jumped 15× and CPU hit 99%. Saturation!", hint: "Look at Requests and CPU together." },
        { pic: A, say: "You found it! Now pick the fix.", q: "How do we fix Case 1?", options: ["Scale out: add more pods or servers (or let the autoscaler do it)", "Turn the website off", "Delete the logs", "Roll back the code"], why: "More pods share the crowd." },
        { pic: B, say: "Case 2: Pods keep restarting, but traffic is normal.", q: "🕵️ Case 2: What's wrong?", options: ["Memory keeps growing until the container is killed (a memory leak)", "Too much traffic", "The CPU is too slow", "DNS is broken"], why: "Memory climbs, OOMKilled, restart, climbs again. Classic leak!", hint: "Which chart looks like a saw?" },
        { pic: B, say: "Now pick the fix for the leak.", q: "How do we fix Case 2?", options: ["Restarts buy time; find and fix the leak in the code", "Ignore it, it restarts by itself", "Remove the memory limit forever", "Add more traffic"], why: "Restarts are a bandage. Fix the code." },
        { pic: C, say: "Case 3: Checkout broke right after lunch. See the dashed line?", q: "🕵️ Case 3: What's wrong?", options: ["The new version v2.3 has a bug", "Too much traffic", "The disk is full", "A memory leak"], why: "Errors jumped exactly when v2.3 was deployed.", hint: "What happened at the dashed line?" },
        { pic: C, say: "Users can't pay! Fastest safe fix?", q: "How do we fix Case 3?", options: ["Roll back to v2.2, then fix the bug calmly", "Add 10 more servers", "Restart the router", "Wait and see"], why: "Rollback first. Fix later." },
        { pic: D, say: "Case 4: Uploads fail, but CPU is quiet.", q: "🕵️ Case 4: What's wrong?", options: ["The disk is full of giant log files", "Too much traffic", "A bad deploy", "The CPU is too hot"], why: "Disk 100% and \"No space left on device\".", hint: "Read the logs." },
        { pic: D, say: "How do we stop this for good?", q: "How do we fix Case 4?", options: ["Clean old logs, turn on log rotation, and alert at 80% disk", "Write even more logs", "Turn off monitoring", "Buy a new keyboard"], why: "Rotate logs and get warned BEFORE the disk is full." }
      ], next),
      next => binGame(api, {
        prompt: "Metric, log, or trace? Which signal is each one?",
        bins: [{ id: "m", icon: "📈", label: "Metric", sub: "a number over time" }, { id: "l", icon: "📓", label: "Log", sub: "an event line" }, { id: "t", icon: "🧵", label: "Trace", sub: "one request's journey" }],
        items: [
          { icon: "🔥", label: "CPU usage: 72%", bin: "m", why: "A number measured over time.", hint: "It's a number." },
          { icon: "📝", label: "2026-11-24 10:02 ERROR payment declined for order 881", bin: "l", why: "A line describing one event.", hint: "A diary line." },
          { icon: "🧭", label: "Request #42: web 20ms → cart 15ms → payments 900ms", bin: "t", why: "Traces show where time is spent across services.", hint: "One request through many services." },
          { icon: "⏱️", label: "95% of requests finish in under 300ms", bin: "m", why: "Latency percentiles are metrics.", hint: "A number about speed." }
        ], doneSay: "Detective skills unlocked! 🕵️"
      }, next)
    ]);
  }
},
/* ---------- 22 ---------- */
{
  id: "alerts", act: 3, icon: "⏰", color: "#ffc4a3", title: "Alarm Clock", topic: "Logging, alerting, SLIs, SLOs & error budgets",
  part: { icon: "⏰", label: "Logs & alerts" },
  blurb: "Collect logs in one place, set smart alerts, and promise the right level of reliability.",
  gameName: "Sort log levels, decide page vs ticket, and do SLO math.", hearts: 5,
  lesson: [
    { pic: pic("🖥️", "🖥️", "🖥️", "→", "📚"), title: "Central logs", text: "With 30 pods, you can't SSH into each one to read logs. Ship them all to one place you can search: <b>Loki</b>, <b>ELK</b> (Elasticsearch + Logstash + Kibana), <b>OpenSearch</b>, or your cloud's log service." },
    { pic: pic(tag("DEBUG"), tag("INFO", "b"), tag("WARN", "c"), tag("ERROR")), title: "Log levels & JSON", text: "<b>DEBUG</b>: details for developers. <b>INFO</b>: normal events. <b>WARN</b>: something odd. <b>ERROR</b>: something failed. Write <b>structured</b> (JSON) logs so they're easy to search. Never log passwords!" },
    { pic: pic("📈", "→", "🚨", "→", "📱"), title: "Good alerts", text: "Alert on what <b>users feel</b> (errors, slowness), not on every small blip. Too many alerts and people ignore them (<b>alert fatigue</b>). Urgent problems <b>page</b> someone. Small ones become a <b>ticket</b> for working hours. Tools: Alertmanager, PagerDuty, Opsgenie." },
    { pic: pic(tag("SLI"), "→", tag("SLO", "b"), "→", tag("SLA", "c")), title: "SLI, SLO, SLA", text: "<b>SLI</b>: what you measure (% of successful requests). <b>SLO</b>: your goal (99.9% per month). <b>SLA</b>: a promise in a contract, with a penalty if missed. Keep SLOs a bit stricter than SLAs." },
    { pic: pic("💰", "→", "🚀", "🚀"), title: "Error budget", text: "99.9% allowed means 0.1% may fail. That's your <b>error budget</b>: about <b>43 minutes</b> of downtime per month. Budget left? Ship features. Budget gone? Focus on reliability." }
  ],
  recap: ["Ship all logs to one searchable place. Use JSON and log levels.", "Alert on user pain. Page for urgent, ticket for the rest.", "SLI = measurement, SLO = goal, SLA = contract.", "99.9% ≈ 43 min/month error budget. 99.99% ≈ 4 min."],
  lab: [
    { t: "Write structured JSON logs in Node with pino:", c: "npm install pino\n// in your app:\nconst log = require(\"pino\")();\nlog.info({ orderId: 881 }, \"order placed\");\nlog.error({ err }, \"payment failed\");" },
    { t: "Search logs on a Docker host without any fancy tools:", c: "docker compose logs --since 1h web | grep ERROR\njournalctl -u nginx -p err --since today" },
    { t: "A Prometheus alert rule (for Alertmanager) that fires when more than 5% of requests fail for 10 minutes:", c: "groups:\n  - name: catshop\n    rules:\n      - alert: HighErrorRate\n        expr: sum(rate(http_requests_total{status=~\"5..\"}[5m])) / sum(rate(http_requests_total[5m])) > 0.05\n        for: 10m\n        labels: { severity: page }\n        annotations:\n          summary: \"CatShop error rate above 5%\"" },
    { t: "Free and easy first step: sign up for an uptime checker (UptimeRobot, Better Stack, or Uptime Kuma self-hosted) and point it at https://yourdomain/health." }
  ],
  game: api => rounds(api, [
    next => binGame(api, {
      prompt: "Which log level should each line have?",
      bins: [{ id: "d", icon: "🔬", label: "DEBUG" }, { id: "i", icon: "ℹ️", label: "INFO" }, { id: "w", icon: "⚠️", label: "WARN" }, { id: "e", icon: "❌", label: "ERROR" }],
      items: [
        { icon: "🛒", label: "\"Order 881 placed successfully\"", bin: "i", why: "A normal, useful event.", hint: "Normal business event." },
        { icon: "💥", label: "\"Payment failed: card service unreachable\"", bin: "e", why: "Something failed for a user.", hint: "It failed." },
        { icon: "🐢", label: "\"Database query took 4s (usually 50ms)\"", bin: "w", why: "Odd and worth noticing, but it still worked.", hint: "Odd, but it worked." },
        { icon: "🔬", label: "\"Cart object: {items:[…], total: 42}\" (for developers)", bin: "d", why: "Detailed internals: debug only, usually off in production.", hint: "Details for developers." },
        { icon: "⚠️", label: "\"Disk at 82%\"", bin: "w", why: "A warning before it becomes an error.", hint: "Not broken yet…" }
      ], doneSay: "Clean logs make debugging way easier."
    }, next),
    next => binGame(api, {
      prompt: "It's 3 AM. Should this wake someone up (page), or wait for the morning (ticket)?",
      bins: [{ id: "page", icon: "📟", label: "Page now!", sub: "users are hurting" }, { id: "ticket", icon: "🎫", label: "Ticket", sub: "fix in working hours" }],
      items: [
        { icon: "🔥", label: "Checkout error rate is 30% for 10 minutes", bin: "page", why: "Customers can't pay. Wake up!", hint: "Are users hurting right now?" },
        { icon: "📜", label: "The TLS certificate expires in 25 days", bin: "ticket", why: "Important, but there's plenty of time.", hint: "Is there time?" },
        { icon: "🏚️", label: "catshop.com is completely down", bin: "page", why: "Total outage = page.", hint: "Everything is down!" },
        { icon: "📈", label: "One pod's CPU hit 85% for 1 minute, then dropped", bin: "ticket", why: "A blip with no user impact. Maybe not even a ticket!", hint: "Did users feel it?" },
        { icon: "💽", label: "Database disk will be full in 3 hours", bin: "page", why: "It will become an outage tonight. Act now.", hint: "When will it break?" }
      ], doneSay: "Smart alerts = rested engineers = better engineers. 😴"
    }, next),
    next => quizRound(api, [
      { q: "CatShop's SLO is 99.9% availability per month. About how much downtime is allowed?", options: ["About 43 minutes", "About 7 hours", "Zero seconds", "About 4 days"], why: "0.1% of 30 days ≈ 43 minutes. That's the error budget.", hint: "30 days × 24 h × 60 min × 0.001" },
      { q: "Which one is an SLI?", options: ["The % of requests that succeeded", "A contract with customers", "A goal of 99.9%", "The name of the on-call person"], why: "SLI = the actual measurement." },
      { q: "The error budget for this month is used up. What should the team do?", options: ["Pause risky features and focus on reliability", "Ship more features faster", "Turn off the monitoring", "Change the SLO to 50%"], why: "The budget tells you when to slow down." }
    ], next)
  ])
},
/* ---------- 23 ---------- */
{
  id: "sec", act: 3, icon: "🛡️", color: "#ff9f9f", title: "Secret Hunter", topic: "DevSecOps: secrets, scanning, least privilege",
  part: { icon: "🛡️", label: "Security checks" },
  blurb: "Find leaked passwords and risky code, and add security robots to the pipeline.",
  gameName: "Scan 3 files for security holes, then put the right scanner in the pipeline.", hearts: 6,
  lesson: [
    { pic: pic("🦹", "🔎", "🔑"), title: "Shift left", text: "<b>DevSecOps</b> = security is everyone's job, from the start. Finding a hole while writing code is cheap. Finding it after a hack is very expensive. Moving security earlier is called <b>shifting left</b>." },
    { pic: pic("🔑", "→", "📄", "≠", "✅"), title: "No secrets in code", text: "Never put passwords or keys in code, Dockerfiles or Git. Bots scan GitHub and find leaked keys in <b>minutes</b>. Use a <b>secret manager</b> (Vault, AWS Secrets Manager) or CI/K8s secrets. If one leaks: <b>rotate it immediately</b>." },
    { pic: pic("🤖", "🔍", "📦"), title: "Security robots", text: "Add scanners to the pipeline. <b>SAST</b> reads your code (Semgrep, CodeQL). <b>Dependency scans</b> check libraries (Dependabot). <b>Image scans</b> check containers (Trivy). <b>Secret scans</b> find leaked keys (gitleaks)." },
    { pic: pic("👮", "🔐", "🆙"), title: "Good habits", text: "<b>Least privilege</b>: give only the access needed. Don't run as root. HTTPS everywhere. Never trust user input: clean it and use safe database queries. Keep things updated. Turn on two-factor login (MFA)." }
  ],
  recap: ["Shift left: catch security problems early, in the pipeline.", "No secrets in code. Use a secret manager. Rotate leaked keys at once.", "SAST, dependency scan, image scan, secret scan, DAST.", "Least privilege, no root, HTTPS, safe queries, updates, MFA."],
  lab: [
    { t: "Scan your repo history for leaked secrets with gitleaks:", c: "docker run --rm -v \"$PWD:/repo\" zricethezav/gitleaks:latest detect -s /repo" },
    { t: "Check your libraries and your image for known holes:", c: "npm audit\ndocker run --rm -v /var/run/docker.sock:/var/run/docker.sock aquasec/trivy image catshop:1.0" },
    { t: "Add Trivy to your GitHub Actions pipeline (after the image build):", c: "      - uses: aquasecurity/trivy-action@0.28.0\n        with:\n          image-ref: ghcr.io/${{ github.repository }}:${{ github.sha }}\n          severity: CRITICAL,HIGH\n          exit-code: 1" },
    { t: "In GitHub repo settings → Code security, turn on Dependabot alerts, secret scanning and push protection. It's free for public repos." }
  ],
  game: api => rounds(api, [
    next => secretHunt(api, [
      { name: "config.js", lines: [
        { code: 'const appName = "CatShop";' },
        { code: 'const dbPassword = "SuperSecret123";', bad: true, why: "A password written in the code! Anyone who sees the code can use it." },
        { code: "const port = process.env.PORT || 3000;" },
        { code: 'const payKey = "sk_live_51Hx9TfQ2ab";', bad: true, why: "A real payment key in code. Bots scan GitHub for these all day." },
        { code: "const mailPass = process.env.MAIL_PASSWORD;", why: "This is the GOOD way: read the secret from the environment." }
      ] },
      { name: "login.js", lines: [
        { code: 'app.post("/login", async (req, res) => {' },
        { code: "  const sql = \"SELECT * FROM users WHERE name = '\" + req.body.name + \"'\";", bad: true, why: "SQL injection! A hacker can type sneaky SQL as their name. Use parameterized queries." },
        { code: '  console.log("password was: " + req.body.password);', bad: true, why: "Never log passwords. Many people and tools can read logs." },
        { code: "  const user = await db.query(\"SELECT * FROM users WHERE name = $1\", [req.body.name]);", why: "Parameterized query: the safe way." },
        { code: '  res.redirect("http://catshop.com/home");', bad: true, why: "http without the S! Use https." },
        { code: "});" }
      ] },
      { name: "deploy.yml (CI)", lines: [
        { code: "permissions: write-all", bad: true, why: "Way too much power. Give the pipeline only the permissions it needs (least privilege)." },
        { code: "steps:" },
        { code: "  - uses: actions/checkout@v4" },
        { code: "  - run: echo ${{ secrets.DEPLOY_KEY }} > key && chmod 600 key", why: "Using a repo secret is correct." },
        { code: "  - run: curl http://get-tool.sh | sudo bash", bad: true, why: "Running a random script from the internet as root, over plain http. A supply-chain attack waiting to happen!" },
        { code: "  - run: trivy image ghcr.io/catshop/web:${{ github.sha }}", why: "Scanning the image is great practice." }
      ] }
    ], next),
    next => binGame(api, {
      prompt: "Which security robot catches each problem?",
      bins: [{ id: "sast", icon: "🔬", label: "SAST", sub: "reads your code" }, { id: "dep", icon: "📚", label: "Dependency scan", sub: "checks libraries" }, { id: "img", icon: "🐳", label: "Image scan", sub: "checks containers" }, { id: "sec", icon: "🔑", label: "Secret scan", sub: "finds leaked keys" }],
      items: [
        { icon: "💉", label: "Your code builds SQL by gluing strings together", bin: "sast", why: "SAST tools read source code for risky patterns.", hint: "It's in YOUR code." },
        { icon: "📦", label: "You use an old version of a library with a known hole", bin: "dep", why: "Dependabot / npm audit find known-bad versions.", hint: "It's in a library." },
        { icon: "🐧", label: "The base image has an old OpenSSL with a famous bug", bin: "img", why: "Trivy scans everything inside the image.", hint: "It's inside the container image." },
        { icon: "🗝️", label: "Someone committed an AWS key last month", bin: "sec", why: "gitleaks searches the whole Git history.", hint: "A leaked key." }
      ], doneSay: "Your pipeline now has security robots on guard! 🤖🛡️"
    }, next),
    next => quizRound(api, [
      { q: "You accidentally pushed an API key to GitHub. What do you do first?", options: ["Revoke / rotate the key right away", "Delete the commit and hope", "Make the repo private and relax", "Nothing"], why: "Assume it's stolen. Rotate first, clean up history after." },
      { q: "What does least privilege mean?", options: ["Give each person and app only the access they really need", "Everyone is admin, for speed", "Nobody can access anything", "Only the boss uses computers"], why: "Small permissions = small damage if hacked." }
    ], next)
  ])
},
/* ---------- 24 ---------- */
{
  id: "dr", act: 3, icon: "🧯", color: "#ffd0d0", title: "Disaster Drill", topic: "Backups, disaster recovery, incidents, postmortems, SRE",
  part: { icon: "🧯", label: "Backups & on-call" },
  blurb: "Plan for the worst: backups that work, incidents handled calmly, and lessons learned.",
  gameName: "Handle an incident in the right order, then answer questions about backups and recovery.", hearts: 4,
  lesson: [
    { pic: pic("💾", "💾", "💾", "→", "3-2-1"), title: "The 3-2-1 backup rule", text: "Keep <b>3</b> copies of data, on <b>2</b> different kinds of storage, with <b>1</b> copy off-site (another region or cloud). And <b>test restoring</b> them! A backup you never restored is just a hope." },
    { pic: pic(tag("RPO"), tag("RTO", "b")), title: "RPO & RTO", text: "<b>RPO</b> (Recovery Point Objective): how much data can you afford to lose? Nightly backups = up to 24 hours. <b>RTO</b> (Recovery Time Objective): how fast must you be back up? These choose your backup and DR plan." },
    { pic: pic("🚨", "🧑‍🚒", "📣", "🔧"), title: "Incident response", text: "When things break: <b>detect</b> it, <b>acknowledge</b> it, pick an <b>incident lead</b>, check the <b>impact</b>, <b>communicate</b> (status page), <b>mitigate</b> first (rollback, scale, failover), then fix for real. Use <b>runbooks</b>: written steps for common problems." },
    { pic: pic("📟", "🔁", "😴"), title: "On-call, done kindly", text: "Someone is always <b>on call</b> to answer alerts, in a <b>rotation</b> so nobody burns out. Page people only for problems users feel. Every alert links to a <b>runbook</b>: what to check and what to do. Hand over notes at the end of a shift." },
    { pic: pic("📝", "🤝", "🚫", "👉"), title: "Blameless postmortems", text: "After an incident, write what happened, why, and how to stop it next time. <b>Blameless</b>: fix the system, don't blame people. People who feel safe share the truth." },
    { pic: pic("🐒", "🔧", "💪"), title: "SRE & chaos", text: "<b>SRE</b> (Site Reliability Engineering) treats operations as a software problem: SLOs, error budgets, automating toil. <b>Chaos engineering</b> breaks things on purpose (kill a pod, a zone) to prove the system survives." }
  ],
  recap: ["3-2-1 backups, and test your restores!", "RPO = how much data you can lose. RTO = how long you can be down.", "Incidents: detect → acknowledge → communicate → mitigate → fix → postmortem.", "Blameless postmortems. Runbooks. Chaos testing.", "On-call rotations, runbooks for every alert, and paging only for problems users feel."],
  lab: [
    { t: "Back up the CatShop Postgres database from Compose, compressed and dated:", c: "docker compose exec -T db pg_dump -U cat catshop | gzip > backup-$(date +%F).sql.gz" },
    { t: "Copy it off the server (to S3 or another machine):", c: "aws s3 cp backup-$(date +%F).sql.gz s3://catshop-backups/\n# or: rsync backup-*.sql.gz you@other-host:/backups/" },
    { t: "PRACTISE A RESTORE into a fresh test database. This is the step most people skip!", c: "gunzip -c backup-2026-11-24.sql.gz | docker compose exec -T db psql -U cat catshop_restore_test" },
    { t: "Automate it with cron (“Script Factory”), and write a one-page runbook: \"Site down? 1) check status page 2) check last deploy 3) roll back 4) …\"" }
  ],
  game: api => rounds(api, [
    next => orderGame(api, {
      prompt: "🚨 2:47 AM. Checkout is failing! Handle the incident in the right order. What happens first?",
      items: [
        { icon: "📟", label: "Alert fires", desc: "Monitoring detects the problem." }, { icon: "✋", label: "Acknowledge", desc: "On-call says \"I'm on it\"." },
        { icon: "🔎", label: "Check the impact", desc: "Who is hurt, and how badly?" }, { icon: "📣", label: "Communicate", desc: "Update the status page and team." },
        { icon: "⏪", label: "Mitigate", desc: "Roll back the bad deploy." }, { icon: "✅", label: "Confirm it's fixed", desc: "Errors back to normal." },
        { icon: "📝", label: "Blameless postmortem", desc: "Learn and prevent it." }
      ], doneSay: "Calm, clear and fast. That's how pros handle incidents."
    }, next),
    next => quizRound(api, [
      { q: "CatShop backs up its database every night at 2 AM. The server dies at 6 PM. How much data could be lost?", options: ["Up to 16 hours of orders (that's the RPO)", "Nothing", "Only 1 minute", "Everything ever"], why: "From 2 AM to 6 PM. Need less loss? Back up more often, or use replication." },
      { q: "Which backup plan is best?", options: ["Daily automatic backups, a copy in another region, and a monthly restore test", "One copy on the same disk as the database", "Backups, but never test them", "A screenshot of the database"], why: "3-2-1, plus tested restores." },
      { q: "During an outage, what comes first?", options: ["Stop the pain (mitigate, e.g. roll back), then find the root cause", "Find who to blame", "Write the postmortem", "Rewrite the app"], why: "Mitigate first, investigate after." },
      { q: "In a blameless postmortem, the root cause was \"Sam ran the wrong command\". What's a better action item?", options: ["Add a safety check, so the wrong command can't cause an outage", "Fire Sam", "Tell Sam to be more careful", "Hide the incident"], why: "Fix the system, not the person." }
    ], next)
  ])
},
/* ---------- 25 ---------- */
{
  id: "launch", act: 3, icon: "🚀", color: "#c79bff", title: "Launch Day: Ship CatShop", topic: "Capstone: the whole project, end to end",
  part: { icon: "🚀", label: "CatShop is LIVE!" },
  blurb: "Put everything together: take CatShop from a laptop to a monitored, secure production launch.",
  gameName: "Order the full launch plan, write the deploy job, then beat the Chaos Monster.", hearts: 4,
  lesson: [
    { pic: pic("💻", "→", "🌳", "→", "🤖", "→", "📦", "→", "☁️", "→", "🌍"), title: "The big day!", text: "Today CatShop goes live. You'll use <b>everything</b>: Git, containers, CI/CD, cloud, IaC, Kubernetes, monitoring, security and incident response." },
    { pic: pic("🗺️", "✅"), title: "Two roads to production", text: "<b>Simple road</b>: one cloud server + Docker Compose + Caddy/nginx for HTTPS + GitHub Actions deploying over SSH. Perfect for small projects. <b>Scale road</b>: Terraform + managed Kubernetes + Helm/Argo CD + Prometheus. Both are in the <b>Deploy Playbook</b>!" },
    { pic: pic("🌙", "👾", "⚔️"), title: "And then…", text: "Right after launch, the <b>Chaos Monster</b> attacks. Use everything you learned to fight back. Good luck, DevOps hero!" }
  ],
  recap: ["Code in Git → CI tests → image in registry → infra from code → deploy → HTTPS → monitor → alert.", "Start simple (one server + Compose), grow to Kubernetes when you need it.", "Always: backups, rollback plan, monitoring, no secrets in code.", "Now open the Deploy Playbook and ship YOUR project!"],
  lab: [
    { t: "Your graduation project: open the 📘 Deploy Playbook tab at the top and deploy a real app of your own (or this game!) to a real server with HTTPS and CI/CD. Follow it step by step." },
    { t: "This game is a static website too. The repo contains a Dockerfile for it. Practise on it:", c: "docker build -t devops-quest .\ndocker run -d -p 8080:80 devops-quest\n# open http://localhost:8080" }
  ],
  game: api => rounds(api, [
    next => orderGame(api, {
      prompt: "Put CatShop's launch plan in the right order. Where does every project start?",
      items: [
        { icon: "🌳", label: "Code in Git", desc: "Repo on GitHub with .gitignore." }, { icon: "🐳", label: "Dockerfile", desc: "App in a container." },
        { icon: "🤖", label: "CI pipeline", desc: "Test + scan on every push." }, { icon: "🏬", label: "Push image", desc: "Versioned image in a registry." },
        { icon: "🏗️", label: "Terraform infra", desc: "Network, servers/cluster, DB." }, { icon: "🎭", label: "Deploy to staging", desc: "Test the real thing safely." },
        { icon: "🔒", label: "DNS + HTTPS", desc: "catshop.com with a certificate." }, { icon: "🚀", label: "Deploy to production", desc: "Canary or rolling." },
        { icon: "📈", label: "Monitoring + alerts", desc: "Dashboards, SLOs, on-call." }, { icon: "💾", label: "Backups + runbook", desc: "Ready for disasters." }
      ], doneSay: "That's a complete, professional launch plan! 🗺️"
    }, next),
    next => fillGame(api, {
      file: ".github/workflows/deploy.yml", prompt: "Write the final CD job: after the tests pass, log in to the server over SSH and roll out the new version.",
      code: "  deploy:\n    ⟦0⟧: test-and-build          # only after CI passed\n    if: github.ref == 'refs/heads/main'\n    runs-on: ubuntu-latest\n    environment: production\n    steps:\n      - uses: appleboy/ssh-action@v1\n        with:\n          host: ${{ secrets.SERVER_IP }}\n          username: deploy\n          key: ${{ ⟦1⟧ }}\n          script: |\n            cd /opt/catshop\n            export TAG=${{ github.sha }}\n            docker compose ⟦2⟧\n            docker compose up ⟦3⟧\n            curl --fail https://catshop.com/⟦4⟧",
      blanks: [
        { options: ["needs", "after-maybe", "uses", "with"], why: "needs: makes deploy wait for the test job to pass.", hint: "Which keyword makes one job wait for another?" },
        { options: ["secrets.SSH_PRIVATE_KEY", "\"-----BEGIN KEY-----...\"", "github.password", "env.KEY_IN_CODE"], why: "The SSH key comes from the repo's secrets.", hint: "Never paste a key in the file." },
        { options: ["pull", "push", "init", "destroy"], why: "Download the new image version.", hint: "Get the new images." },
        { options: ["-d", "--delete", "-forever", "--build-everything"], why: "Start in the background. Only changed containers are replaced.", hint: "Run in the background." },
        { options: ["health", "admin", "delete-all", "login"], why: "A smoke test: if /health fails, the job turns red and you know right away.", hint: "Check the app is healthy." }
      ], doneSay: "Push to main → tested → built → deployed → checked. Fully automatic! 🎉"
    }, next),
    next => bossFight(api, [
      { q: "Users can't open catshop.com, but the IP address works. What's broken?", options: ["DNS", "Docker", "Git", "The CPU"], why: "Name fails, IP works = DNS." },
      { q: "The last deploy broke checkout. Fastest safe move?", options: ["Roll back to the last good version", "Add more servers", "Delete the database", "Write a long email"], why: "Roll back first. Fix calmly later." },
      { q: "A pod is in CrashLoopBackOff. What do you check first?", options: ["kubectl logs (and describe) for that pod", "Buy a new cluster", "git push --force", "The office Wi-Fi"], why: "Logs and events tell you why it crashes." },
      { q: "nginx returns 502 Bad Gateway. Most likely cause?", options: ["The app behind nginx is down or on the wrong port", "DNS is broken", "The user typed a wrong URL", "The disk is too big"], why: "502 = the proxy can't reach the app." },
      { q: "Someone pushed an AWS key to GitHub! First step?", options: ["Rotate (revoke) the key right away", "Hope nobody saw it", "Rename the file", "Delete your laptop"], why: "A leaked key is already burned." },
      { q: "Traffic is 5× normal and CPU is 100%. What helps?", options: ["Scale out: more pods / let the HPA work", "Roll back the code", "Turn off monitoring", "Rename the app"], why: "More pods share the load." },
      { q: "The database container was recreated and all orders vanished. What was missing?", options: ["A volume (and backups!)", "A Git branch", "A bigger CPU", "A CDN"], why: "Data lives in volumes. Backups save you when it's lost anyway." },
      { q: "The server was set up by hand and nobody knows how. Better way?", options: ["Terraform + Ansible (Infrastructure as Code)", "A sticky note", "Click faster", "Never change anything"], why: "Code rebuilds it the same way, every time." },
      { q: "How do we stop broken code reaching users next time?", options: ["Tests in the CI pipeline, plus a canary release", "Deploy at night with no checks", "Stop writing code", "Only use :latest"], why: "Red tests stop the pipeline. Canaries limit the damage." },
      { q: "Port 5432 is open to 0.0.0.0/0. What do you do?", options: ["Allow it only from the app's security group", "Leave it, it's fine", "Open more ports", "Change it to 5433"], why: "Databases should never face the internet." },
      { q: "How will we find out about the next outage before customers do?", options: ["Monitoring + alerts on golden signals and SLOs", "Wait for angry tweets", "Check once a month", "Ask the monster"], why: "Alerts tell you before users do." },
      { q: "CI must push images to the registry. How does it get the password?", options: ["From the repo's encrypted secrets", "Typed into the YAML", "Emailed to the runner", "It guesses"], why: "secrets.NAME, hidden in logs." }
    ], () => api.win())
  ])
}
);
