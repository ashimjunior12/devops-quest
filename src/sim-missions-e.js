/* ===================== Academy missions: stage 9 (observability) and stage 11 (game days) ===================== */
const MONDIR = "/home/dev/catshop/monitoring";
const PROM1 = "global:\n  scrape_interval: 5s\n  evaluation_interval: 5s\n\nscrape_configs:\n  - job_name: catshop\n    static_configs:\n      - targets: [\"web:3000\"]\n";
const PROM3 = PROM1 + "\nrule_files:\n  - alerts.yml\n\nalerting:\n  alertmanagers:\n    - static_configs:\n        - targets: [\"alertmanager:9093\"]\n";
const ALERTS = "groups:\n  - name: catshop\n    rules:\n      - alert: HighErrorRate\n        expr: sum(rate(http_requests_total{status=~\"5..\"}[1m])) / sum(rate(http_requests_total[1m])) > 0.05\n        for: 30s\n        labels:\n          severity: page\n        annotations:\n          summary: \"CatShop is failing {{ $value | humanizePercentage }} of requests\"\n";
const AM = "route:\n  receiver: pager\n  group_wait: 10s\n\nreceivers:\n  - name: pager\n    webhook_configs:\n      - url: http://pager.example/hook\n";
const PROMTAIL = "server:\n  http_listen_port: 9080\n\nclients:\n  - url: http://loki:3100/loki/api/v1/push\n\nscrape_configs:\n  - job_name: docker\n    docker_sd_configs:\n      - host: unix:///var/run/docker.sock\n";
const C_BASE = Sim.composeExample.replace(/\nvolumes:\n  dbdata:\n$/, "\n");
const C_PROM = "  prometheus:\n    image: prom/prometheus:v2.55.1\n    ports:\n      - \"9090:9090\"\n    volumes:\n      - ./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml\n";
const C_PROM3 = C_PROM + "      - ./monitoring/alerts.yml:/etc/prometheus/alerts.yml\n";
const C_LOKI = "  loki:\n    image: grafana/loki:3.3.0\n    ports:\n      - \"3100:3100\"\n  promtail:\n    image: grafana/promtail:3.3.0\n    volumes:\n      - ./monitoring/promtail.yml:/etc/promtail/config.yml\n      - /var/run/docker.sock:/var/run/docker.sock\n";
const C_AM = "  alertmanager:\n    image: prom/alertmanager:v0.27.0\n    ports:\n      - \"9093:9093\"\n    volumes:\n      - ./monitoring/alertmanager.yml:/etc/alertmanager/alertmanager.yml\n";
const C_VOL = "\nvolumes:\n  dbdata:\n";
const COMPOSE_P = C_BASE + C_PROM + C_VOL, COMPOSE_PL = C_BASE + C_PROM + C_LOKI + C_VOL, COMPOSE_ALL = C_BASE + C_PROM3 + C_AM + C_LOKI + C_VOL;
const ctrOf = (w, svc) => Object.values(w.hosts.laptop.docker.ctrs).find(c => c.project === "catshop" && c.svc === svc && c.state === "running");
E.obsTools = w => ["promtool", "amtool", "logcli", "hey"].forEach(n => (w.hosts.laptop.pkgs[n] = true));
E.monitoring = (w, level) => {
  Sim.ensure.home(w); E.obsTools(w); E.composeStack(w); const lap = w.hosts.laptop; FS.mkdir(lap, MONDIR, { o: "dev" });
  const put = (p, t) => { if (!FS.read(lap, p) || level.force) FS.write(lap, p, t, { o: "dev" }); };
  if (level.n >= 1) { put(MONDIR + "/prometheus.yml", PROM1); if (!/prometheus/.test(FS.read(lap, REPO + "/compose.yaml"))) FS.write(lap, REPO + "/compose.yaml", COMPOSE_P, { o: "dev" }); }
  if (level.n >= 2) { put(MONDIR + "/promtail.yml", PROMTAIL); if (!/promtail/.test(FS.read(lap, REPO + "/compose.yaml"))) FS.write(lap, REPO + "/compose.yaml", COMPOSE_PL, { o: "dev" }); }
  const x = Sim.ctx(w, { host: "laptop", user: "dev", cwd: REPO, env: { HOME: "/home/dev" } }); Sim.docker.compose(x, ["up", "-d"]);
  const db = Object.values(lap.docker.ctrs).find(c => c.project === "catshop" && c.svc === "db"); if (db && db.state !== "running") { db.stoppedByUser = false; Sim.docker.start(w, lap, db); }
  for (let i = 0; i < 6; i++) Sim.tick(w, 1);
};

/* ---------- Stage 9 ---------- */
M({
  id: "s9-metrics", stage: 9, icon: "📈", title: "Metrics with Prometheus", xp: 150,
  story: "You can't fix what you can't see. CatShop already exposes /metrics. Run Prometheus next to it, make sure it scrapes the app, put some load on it, and ask PromQL for the request rate and the 95th percentile latency.",
  why: "Metrics are cheap numbers over time: how many requests, how many errors, how slow. Prometheus + PromQL is the most common way to collect and question them.",
  setup(w) { Sim.ensure.home(w); E.obsTools(w); E.composeStack(w); FS.mkdir(w.hosts.laptop, MONDIR, { o: "dev" }); return "The Compose stack (web + db) runs in ~/catshop. Look at the raw metrics: `curl -s localhost:8080/metrics`."; },
  tasks: [
    { id: "peek", text: "Look at the raw metrics: `curl localhost:8080/metrics`", check: (w, H) => H.out(/curl\b.*\/metrics/, /http_requests_total/) },
    { id: "prom", text: "Add Prometheus to compose.yaml with a `prometheus.yml` that scrapes `web:3000` every 5s", check: w => { const c = ctrOf(w, "prometheus"); return !!c && !!c.obs && (c.obs.cfg.scrape_configs || []).some(s => JSON.stringify(s).includes("web:3000")); } },
    { id: "up", text: "Check the target is up: `promtool query instant http://localhost:9090 'up'`", check: (w, H) => H.out(/promtool query instant.*\bup\b/, /=> 1/) },
    { id: "load", text: "Put load on the app with `hey` (at least 100 requests)", check: (w, H) => H.out(/^hey\b/, /Status code distribution/) },
    { id: "rate", text: "Requests per second: `sum(rate(http_requests_total[1m]))`", check: (w, H) => H.out(/promtool query.*rate\(http_requests_total/, /=> (?!0 @)[0-9.]+/) },
    { id: "p95", text: "p95 latency: `histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[1m])))`", check: (w, H) => H.out(/promtool query.*histogram_quantile/, /=> [0-9.]+/) }
  ],
  quiz: { q: "What does `rate()` turn an ever-growing counter into?", a: /per.?second|per sec|speed|how fast|increase.*(time|second)|rate of/i, why: "Counters only go up. rate() gives the average increase per second over the window: requests per second." },
  hints: ["`monitoring/prometheus.yml`: `global: scrape_interval: 5s` and a `scrape_configs` job `catshop` with `static_configs: - targets: [\"web:3000\"]`.", "Add a `prometheus` service: image `prom/prometheus:v2.55.1`, port `9090:9090`, volume `./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml`. Check with `promtool check config monitoring/prometheus.yml`, then `docker compose up -d`.", "`hey -n 300 -c 20 http://localhost:8080/api/toys`, wait a scrape or two (`sleep 10`), then query.", "`promtool query instant http://localhost:9090 'sum(rate(http_requests_total[1m]))'`. Watch the Metrics tab too."],
  solution: ["cd catshop", "curl -s localhost:8080/metrics", "mkdir -p monitoring", "nano monitoring/prometheus.yml", { edit: MONDIR + "/prometheus.yml", text: PROM1 }, "nano compose.yaml", { edit: REPO + "/compose.yaml", text: COMPOSE_P }, "promtool check config monitoring/prometheus.yml", "docker compose up -d", "sleep 10", "promtool query instant http://localhost:9090 'up'", "hey -n 300 -c 20 http://localhost:8080/api/toys", "sleep 10", "promtool query instant http://localhost:9090 'sum(rate(http_requests_total[1m]))'", "promtool query instant http://localhost:9090 'sum by (status) (rate(http_requests_total[1m]))'", "promtool query instant http://localhost:9090 'histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[1m])))'", { answer: "a per-second rate" }]
});
M({
  id: "s9-logs", stage: 9, icon: "🪵", title: "Logs with Loki", xp: 140,
  story: "Metrics tell you that something's wrong; logs tell you why. Ship every container's logs to Loki with promtail, then break the database and find the failing requests with LogQL.",
  why: "Centralised, structured logs mean you can search across every service at once, and filter on fields like status or level instead of grepping text.",
  setup(w) { E.monitoring(w, { n: 1 }); return "Prometheus is running. Now add Loki and promtail."; },
  tasks: [
    { id: "run", text: "Add `loki` and `promtail` (with the Docker socket mounted) and bring them up", check: w => !!ctrOf(w, "loki") && !!ctrOf(w, "promtail") },
    { id: "query", text: "Query the web service's logs: `logcli query '{service=\"web\"}'`", check: (w, H) => H.out(/^logcli query/, /service="web"/) },
    { id: "break", text: "Break it: stop the database and send requests to `/api/orders`", check: (w, H) => H.ran(/docker compose stop db/) && H.ran(/(hey|curl)\b.*api\/orders/) },
    { id: "find", text: "Find the failing requests with `| json | status >= 500`", check: (w, H) => H.out(/logcli query.*json.*status\s*>=?\s*500/, /"status":5\d\d/) },
    { id: "fix", text: "Start the database again", check: (w, H) => H.ran(/docker compose (start|up)/) && !!ctrOf(w, "db") }
  ],
  quiz: { q: "Why log JSON instead of plain sentences?", a: /filter|query|field|pars|search|machine|structur/i, why: "Each field (status, path, level) becomes something you can filter and count, instead of guessing with regexes." },
  hints: ["`monitoring/promtail.yml`: `clients: - url: http://loki:3100/loki/api/v1/push` and a `docker_sd_configs` scrape job. Mount it at /etc/promtail/config.yml and mount `/var/run/docker.sock`.", "Add `loki` (grafana/loki:3.3.0, port 3100) and `promtail` (grafana/promtail:3.3.0) services, then `docker compose up -d`.", "`hey -n 100 http://localhost:8080/api/toys`, `sleep 6`, then `logcli query '{service=\"web\"}' --limit 5`.", "`docker compose stop db`, `hey -n 50 http://localhost:8080/api/orders`, `sleep 6`, `logcli query '{service=\"web\"} | json | status >= 500'`. Then `docker compose start db`."],
  solution: ["cd catshop", "nano monitoring/promtail.yml", { edit: MONDIR + "/promtail.yml", text: PROMTAIL }, "nano compose.yaml", { edit: REPO + "/compose.yaml", text: COMPOSE_PL }, "docker compose up -d", "hey -n 100 http://localhost:8080/api/toys", "sleep 6", "logcli labels service", "logcli query '{service=\"web\"}' --limit 5", "docker compose stop db", "hey -n 50 http://localhost:8080/api/orders", "sleep 6", "logcli query '{service=\"web\"} |= \"error\"' --limit 5", "logcli query '{service=\"web\"} | json | status >= 500' --limit 5", "docker compose start db", { answer: "so you can filter and query by fields" }]
});
const promAlert = (w, n) => { const c = ctrOf(w, "prometheus"); return c && c.obs && c.obs.alerts[n]; };
M({
  id: "s9-alerts", stage: 9, icon: "🚨", title: "Alerts and SLOs", xp: 170,
  story: "Nobody watches dashboards at 3 AM. Write an alert on the error rate, wire Prometheus to Alertmanager, then break the app: the page should reach you before any customer complains. Silence it while you fix it.",
  why: "Good alerts are about symptoms users feel (errors, latency), tied to an SLO. Done when an alert tells you about a break before you go looking.",
  setup(w) { E.monitoring(w, { n: 2 }); return "Prometheus, Loki and promtail are running. Add alert rules and Alertmanager."; },
  tasks: [
    { id: "rule", text: "Write `alerts.yml`: `HighErrorRate` when more than 5% of requests fail, `for: 30s` (check it with `promtool check rules`)", check: w => { const c = ctrOf(w, "prometheus"); return !!c && c.obs.rules.some(r => r.alert === "HighErrorRate"); } },
    { id: "am", text: "Run Alertmanager and point Prometheus at it (`rule_files`, `alerting`)", check: w => { const c = ctrOf(w, "prometheus"); return !!ctrOf(w, "alertmanager") && !!c && !!(c.obs.cfg.alerting); } },
    { id: "page", text: "Break it (stop the db, send traffic to /api/orders): the alert fires and pages you", check: (w, H) => (w.pager || []).some(p => p.name === "HighErrorRate" && p.status === "firing" && p.t >= H.t0) },
    { id: "silence", text: "Acknowledge it: `amtool alert query`, then `amtool silence add` while you work", check: (w, H) => H.ran(/amtool alert/) && H.ran(/amtool silence add/) },
    { id: "resolve", text: "Fix the cause and watch the alert resolve", check: w => { const a = promAlert(w, "HighErrorRate"); return !!a && a.firedAt != null && a.state === "inactive" && !!ctrOf(w, "db"); } }
  ],
  quiz: { q: "Your SLO is 99.9% availability over 30 days. How many minutes of error budget is that?", a: /^43(\.2)?\b/, why: "30 days × 24 h × 60 min × 0.1% = 43.2 minutes a month. Spend it on shipping; stop when it's gone." },
  hints: ["`alerts.yml`: a group with rule `alert: HighErrorRate`, `expr: sum(rate(http_requests_total{status=~\"5..\"}[1m])) / sum(rate(http_requests_total[1m])) > 0.05`, `for: 30s`, a `severity: page` label and a summary annotation.", "In prometheus.yml add `rule_files: [alerts.yml]` and `alerting: alertmanagers: - static_configs: - targets: [\"alertmanager:9093\"]`. `alertmanager.yml` needs a `route` and a receiver. Add both files as volumes, add an `alertmanager` service, `docker compose up -d`, then `docker compose restart prometheus` so it reloads.", "`docker compose stop db`, `hey -n 1000 -c 50 http://localhost:8080/api/orders`, `sleep 30`. The page appears in your terminal.", "`amtool alert query`, `amtool silence add alertname=HighErrorRate --duration=30m --comment=\"db down, on it\"`, `docker compose start db`, some healthy traffic, and wait a minute (`sleep 60`)."],
  solution: ["cd catshop", "nano monitoring/alerts.yml", { edit: MONDIR + "/alerts.yml", text: ALERTS }, "promtool check rules monitoring/alerts.yml", "nano monitoring/prometheus.yml", { edit: MONDIR + "/prometheus.yml", text: PROM3 }, "nano monitoring/alertmanager.yml", { edit: MONDIR + "/alertmanager.yml", text: AM }, "amtool check-config monitoring/alertmanager.yml", "nano compose.yaml", { edit: REPO + "/compose.yaml", text: COMPOSE_ALL }, "docker compose up -d", "docker compose restart prometheus", "hey -n 200 http://localhost:8080/api/toys", "docker compose stop db", "hey -n 1000 -c 50 http://localhost:8080/api/orders", "sleep 30", "amtool alert query", "amtool silence add alertname=HighErrorRate --duration=30m --comment='db down, on it'", "amtool silence query", "docker compose start db", "hey -n 1000 http://localhost:8080/api/toys", "sleep 60", "promtool query instant http://localhost:9090 'sum(rate(http_requests_total{status=~\"5..\"}[1m])) / sum(rate(http_requests_total[1m]))'", { answer: "43.2" }]
});

/* ---------- Stage 11: game days ---------- */
const page = (w, name, summary) => { (w.pager = w.pager || []).push({ t: w.tick, status: "firing", name, severity: "page", summary, id: (w.pager || []).length + 1 }); return `📟 PAGE: ${name}: ${summary}`; };
const gdVm = (w, name, ip) => { const h = E.vm(w, name, { ip, priv: "10.0.9." + ip.split(".").pop(), vnet: "nimbus-gd", label: name + " (game day)" }); E.deployUser(w, h); E.etcHosts(w, w.hosts.laptop, name, ip); return h; };
M({
  id: "s11-disk", stage: 11, icon: "💽", title: "Game day: the disk is full", xp: 160,
  story: "03:12. You're on call. Orders are failing on gd-disk. Find out why, restore service, and make sure it can't happen again.",
  why: "Full disks are the classic outage: logs nobody rotates, debug logging left on. The twist: deleting a file a process still holds open doesn't free the space.",
  setup(w) {
    Sim.ensure.home(w); const h = gdVm(w, "gd-disk", "203.0.113.41");
    if (!h.units.catshop) Sim.ensure.catshopUnit(w, h, { extraEnv: ["LOG_LEVEL=debug"] });
    const free = h.disk.total - Sim.diskUsed(h); if (free > 0) FS.write(h, "/var/log/catshop/debug.log", "", { o: "deploy", sz: (FS.get(h, "/var/log/catshop/debug.log") || {}).sz + free || free });
    const p = h.procs.find(q => q.unit === "catshop"); if (p) p.open = ["/var/log/catshop/debug.log"];
    return page(w, "CatShopOrdersFailing", "gd-disk is answering 500s on /api/toys and /api/orders. Investigate: ssh deploy@gd-disk");
  },
  tasks: [
    { id: "see", text: "See the symptom yourself: `curl http://gd-disk:3000/api/toys`", check: (w, H) => H.out(/curl\b.*gd-disk/, /ENOSPC|500|no space/) },
    { id: "df", text: "Log in and check the disks", check: (w, H) => H.out(/^(sudo )?df\b/, /100%/) },
    { id: "du", text: "Find what's eating the space (`du`)", check: (w, H) => H.ran(/\bdu\b/, "gd-disk") },
    { id: "free", text: "Free the space for real (careful: a deleted file that's still open keeps using space)", check: w => Sim.diskUsed(w.hosts["gd-disk"]) < w.hosts["gd-disk"].disk.total * 0.9 },
    { id: "prevent", text: "Stop it happening again: turn debug logging off (or add log rotation), and confirm the app works", check: (w, H) => { const h = w.hosts["gd-disk"]; const u = h.units.catshop || {}; const fixedEnv = u.active === "active" && !/LOG_LEVEL=debug/.test(u.loadedText || ""); const rot = /rotate/.test(FS.read(h, "/etc/logrotate.d/catshop") || ""); return (fixedEnv || rot) && H.out(/curl\b.*gd-disk.*api\/toys/, /Laser Pointer/); } }
  ],
  quiz: { q: "Root cause: what filled the disk?", a: /debug|log/i, why: "Debug logging left on, with no rotation. The fix is both: lower the log level, and rotate logs." },
  hints: ["`ssh deploy@gd-disk`, then `df -h`.", "`sudo du -h --max-depth=1 /var/log`, then look inside the biggest folder.", "If you `rm` the log while the app holds it open, `df` won't change: `sudo lsof +L1` shows deleted-but-open files. Restart the service to release it, or use `sudo truncate -s 0 <file>` instead of rm.", "In `/etc/systemd/system/catshop.service`, change `LOG_LEVEL=debug` to `info` (`sudo sed -i ...` or sudo nano), `sudo systemctl daemon-reload && sudo systemctl restart catshop`. Then curl again from your laptop."],
  solution: ["curl -s http://gd-disk:3000/api/toys", "ssh deploy@gd-disk", "df -h", "sudo du -h --max-depth=1 /var/log", "ls -lh /var/log/catshop", "sudo rm /var/log/catshop/debug.log", "df -h", "sudo lsof +L1", "sudo sed -i 's/LOG_LEVEL=debug/LOG_LEVEL=info/' /etc/systemd/system/catshop.service", "sudo systemctl daemon-reload", "sudo systemctl restart catshop", "df -h", "exit", "curl -s http://gd-disk:3000/api/toys", { answer: "debug logging with no log rotation" }]
});
const TLS_SITE = "server {\n    listen 443 ssl;\n    server_name tls.catshop.example;\n    ssl_certificate     /etc/letsencrypt/live/tls.catshop.example/fullchain.pem;\n    ssl_certificate_key /etc/letsencrypt/live/tls.catshop.example/privkey.pem;\n\n    location / {\n        proxy_pass http://127.0.0.1:3000;\n    }\n}\n";
M({
  id: "s11-tls", stage: 11, icon: "📜", title: "Game day: the certificate expired", xp: 150,
  story: "Monday 08:01. The synthetic check for https://tls.catshop.example is red and browsers show a scary warning. Figure out what happened, renew it, and make sure renewals are automatic again.",
  why: "Certificates expire on a fixed date, so this outage is 100% preventable, yet it hits big companies every year. Usually the auto-renew job was quietly broken.",
  setup(w) {
    Sim.ensure.home(w); const h = gdVm(w, "gd-tls", "203.0.113.42"); E.zone(w); Sim.ensure.record(w, "tls", "A", "203.0.113.42");
    if (!h.units.catshop) Sim.ensure.catshopUnit(w, h, { host: "127.0.0.1" });
    E.pkg(w, h, "certbot"); const d = "tls.catshop.example";
    if (!FS.read(h, `/etc/letsencrypt/renewal/${d}.conf`)) {
      FS.write(h, `/etc/letsencrypt/renewal/${d}.conf`, `[renewalparams]\nauthenticator = nginx\ninstaller = nginx\n`);
      FS.write(h, `/etc/letsencrypt/live/${d}/fullchain.pem`, Sim.certPem(Sim.mkCert(w, d, { nb: Sim.now(w) - 92 * 86400000, na: Sim.now(w) - 2 * 86400000 })));
      FS.write(h, `/etc/letsencrypt/live/${d}/privkey.pem`, "-----BEGIN PRIVATE KEY-----\n(sim)\n-----END PRIVATE KEY-----\n", { m: 0o600 });
      FS.write(h, "/lib/systemd/system/certbot.timer.service", "[Unit]\nDescription=Run certbot twice daily\n[Service]\nExecStart=/usr/bin/sleep infinity\n[Install]\nWantedBy=timers.target\n");
      Sim.systemd.unit(h, "certbot.timer");
      E.nginxSite(w, h, "tls", TLS_SITE);
    }
    return page(w, "SyntheticCheckFailed", "https://tls.catshop.example/health: SSL certificate problem. Server: gd-tls");
  },
  tasks: [
    { id: "see", text: "Reproduce it: `curl https://tls.catshop.example/health`", check: (w, H) => H.out(/curl\b.*tls\.catshop\.example/, /certificate has expired/) },
    { id: "dates", text: "Read the certificate's dates with `openssl s_client ... | openssl x509 -noout -dates`", check: (w, H) => H.out(/openssl/, /notAfter=/) },
    { id: "renew", text: "On gd-tls, renew it with certbot", check: w => { const c = Sim.pemCert(FS.read(w.hosts["gd-tls"], "/etc/letsencrypt/live/tls.catshop.example/fullchain.pem")); return !!c && c.na > Sim.now(w); } },
    { id: "serve", text: "Make nginx serve the new certificate, and check from your laptop", check: (w, H) => H.logs().some(l => l.host === "laptop" && /curl\b.*https:\/\/tls\.catshop\.example/.test(l.cmd) && /"status":"ok"/.test(l.out)) },
    { id: "timer", text: "Find out why auto-renew didn't happen, and turn it back on (`certbot.timer`)", check: w => { const u = w.hosts["gd-tls"].units["certbot.timer"] || {}; return u.enabled && u.active === "active"; } }
  ],
  quiz: { q: "Root cause: why did the certificate expire?", a: /timer|renew|automat|disabled|cron|schedul/i, why: "The renewal timer was disabled, so nothing renewed the 90-day certificate. Monitor expiry dates too: alert at 14 days left." },
  hints: ["`echo | openssl s_client -connect tls.catshop.example:443 -servername tls.catshop.example | openssl x509 -noout -dates`", "`ssh deploy@gd-tls`, `sudo certbot certificates`, then `sudo certbot renew`.", "nginx keeps the old certificate in memory until you `sudo systemctl reload nginx`.", "`systemctl status certbot.timer` says inactive and disabled. `sudo systemctl enable --now certbot.timer`."],
  solution: ["curl -sS https://tls.catshop.example/health", "echo | openssl s_client -connect tls.catshop.example:443 -servername tls.catshop.example | openssl x509 -noout -dates", "ssh deploy@gd-tls", "sudo certbot certificates", "systemctl status certbot.timer", "sudo certbot renew", "sudo systemctl reload nginx", "sudo systemctl enable --now certbot.timer", "exit", "curl -s https://tls.catshop.example/health", { answer: "the certbot renewal timer was disabled" }]
});
const PORT_COMPOSE = "services:\n  web:\n    image: ghcr.io/you/catshop:latest\n    ports:\n      - \"8080:3000\"\n    restart: unless-stopped\n";
M({
  id: "s11-port", stage: 11, icon: "🔌", title: "Game day: the port is taken", xp: 130,
  story: "Thursday 16:40. The deploy job for gd-port failed and the new version isn't live. The job's log just says `docker compose up` exited with an error. Get the deploy through.",
  why: "\"Address already in use\" is a rite of passage: something you forgot about is still running. ss and lsof tell you who.",
  setup(w) {
    Sim.ensure.home(w); const h = gdVm(w, "gd-port", "203.0.113.43"); E.pkg(w, h, "docker"); E.user(w, h, "deploy", { groups: ["docker"] }); E.registryImage(w); h.docker.logins["ghcr.io"] = "you";
    FS.mkdir(h, "/srv/catshop", { o: "deploy" }); FS.write(h, "/srv/catshop/compose.yaml", PORT_COMPOSE, { o: "deploy" });
    if (!h.units["catshop-old"]) { E.pkg(w, h, "nodejs"); E.catshopCode(w, h, "/opt/catshop-old"); FS.write(h, "/etc/systemd/system/catshop-old.service", "[Unit]\nDescription=CatShop (old version, before containers)\n\n[Service]\nUser=deploy\nExecStart=/usr/bin/node /opt/catshop-old/server.js\nEnvironment=PORT=8080\nEnvironment=APP_VERSION=0.9-legacy\nRestart=always\n\n[Install]\nWantedBy=multi-user.target\n"); const u = Sim.systemd.unit(h, "catshop-old"); u.enabled = true; Sim.systemd.start(w, h, "catshop-old"); }
    return page(w, "DeployFailed", "deploy to gd-port failed: docker compose up -d exited with code 1 (in /srv/catshop)");
  },
  tasks: [
    { id: "repro", text: "Re-run the deploy by hand on gd-port and read the error", check: (w, H) => H.out(/docker compose up/, /already allocated|address already in use/) },
    { id: "who", text: "Find out what's holding port 8080 (`ss -tlnp` or `lsof -i :8080`, with sudo)", check: (w, H) => H.out(/\b(ss|lsof|netstat)\b/, /node|catshop-old/) },
    { id: "stop", text: "Stop and disable the forgotten service", check: w => { const u = w.hosts["gd-port"].units["catshop-old"] || {}; return u.active !== "active" && !u.enabled; } },
    { id: "deploy", text: "Deploy again, and check the new version answers on :8080 from your laptop", check: (w, H) => H.logs().some(l => l.host === "laptop" && /curl\b.*gd-port:8080/.test(l.cmd) && /"status":"ok"/.test(l.out) && !/0\.9-legacy/.test(l.out)) }
  ],
  quiz: { q: "Root cause: what was holding port 8080?", a: /old|legacy|catshop-old|node|systemd|previous/i, why: "The old pre-container systemd service was never removed. When you migrate something, decommission the old one." },
  hints: ["`ssh deploy@gd-port`, `cd /srv/catshop`, `docker compose up -d`.", "`sudo ss -tlnp | grep 8080` or `sudo lsof -i :8080` shows the process. `systemctl status <pid>` or `ps aux` tells you which service it belongs to.", "`sudo systemctl disable --now catshop-old`, then `docker compose up -d` again, and `curl http://gd-port:8080/health` from your laptop."],
  solution: ["ssh deploy@gd-port", "cd /srv/catshop", "docker compose up -d", "sudo ss -tlnp", "sudo lsof -i :8080", "systemctl list-units --type=service", "sudo systemctl disable --now catshop-old", "docker compose up -d", "exit", "curl -s http://gd-port:8080/health", { answer: "the old catshop-old systemd service" }]
});
const ORDERS = "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: orders\nspec:\n  replicas: 2\n  selector:\n    matchLabels:\n      app: orders\n  template:\n    metadata:\n      labels:\n        app: orders\n    spec:\n      containers:\n        - name: orders\n          image: catshop:1.1\n          envFrom:\n            - configMapRef:\n                name: orders-config\n          readinessProbe:\n            httpGet:\n              path: /health\n              port: 3000\n";
M({
  id: "s11-crashloop", stage: 11, icon: "🔁", title: "Game day: CrashLoopBackOff", xp: 150,
  story: "Friday 18:05, of course. A config change was applied to the `orders` service in the kind cluster and its pods keep restarting. Nobody touched the code.",
  why: "One wrong character in config can crash-loop a service. kubectl get, logs --previous and describe are how you go from symptom to cause in minutes.",
  setup(w) {
    const c = E.kind(w); const x = Sim.ctx(w, { host: "laptop", user: "dev", cwd: "/home/dev", env: { HOME: "/home/dev" } });
    K.applyObj(w, c, { apiVersion: "v1", kind: "ConfigMap", metadata: { name: "orders-config", namespace: "default" }, data: { PORT: "300O", GREETING: "meow" } }, "default");
    for (const d of Parse.yaml(ORDERS).docs) K.applyObj(w, c, d, "default");
    for (let i = 0; i < 10; i++) Sim.tick(w, 1);
    return page(w, "KubePodCrashLooping", "pods of deployment default/orders are restarting repeatedly (cluster kind-catshop)");
  },
  tasks: [
    { id: "see", text: "See the crash loop: `kubectl get pods`", check: (w, H) => H.out(/kubectl get (po|pods?)/, /CrashLoopBackOff|Error/) },
    { id: "logs", text: "Read the crashed container's output: `kubectl logs ... --previous`", check: (w, H) => H.out(/kubectl logs\b.*(--previous|-p\b)/, /ERR_SOCKET_BAD_PORT|options\.port/) },
    { id: "cfg", text: "Look at the config it's getting (`kubectl get configmap orders-config -o yaml`)", check: (w, H) => H.out(/kubectl (get|describe) (cm|configmap)/, /300O/) },
    { id: "fix", text: "Fix the ConfigMap and restart the rollout: both pods Ready", check: w => { const c = KC(w); const cm = c && K.get(c, "ConfigMap", "default", "orders-config"); return !!cm && cm.data.PORT === "3000" && pods(c, "default", p => (p.metadata.labels || {}).app === "orders" && K.ready(p)).length >= 2; } }
  ],
  quiz: { q: "Root cause in one line?", a: /letter|typo|O instead of 0|port|config|300O/i, why: "PORT was set to \"300O\" (a capital O, not a zero). Validate config in CI, and review config changes like code." },
  hints: ["`kubectl get pods -l app=orders`, then `kubectl describe pods -l app=orders`.", "`kubectl logs deployment/orders --previous` prints what the last crashed container said.", "`kubectl get configmap orders-config -o yaml`. Look very closely at PORT.", "`kubectl create configmap orders-config --from-literal=PORT=3000 --from-literal=GREETING=meow --dry-run=client -o yaml | kubectl apply -f -`, then `kubectl rollout restart deployment/orders` and `kubectl rollout status deployment/orders`."],
  solution: ["kubectl get pods -l app=orders", "kubectl logs deployment/orders --previous", "kubectl get configmap orders-config -o yaml", "kubectl create configmap orders-config --from-literal=PORT=3000 --from-literal=GREETING=meow --dry-run=client -o yaml | kubectl apply -f -", "kubectl rollout restart deployment/orders", "kubectl rollout status deployment/orders", "kubectl get pods -l app=orders", { answer: "PORT was 300O, a letter O typo" }]
});
M({
  id: "s11-dns", stage: 11, icon: "🧭", title: "Game day: the stale DNS record", xp: 140,
  story: "Customers say www.catshop.example \"just spins\", but catshop.example works fine. Last month CatShop moved to vps1, and the old server has been switched off since.",
  why: "Migrations leave old records behind, and long TTLs keep wrong answers cached for hours. dig, the authoritative server and TTLs are your tools.",
  setup(w) {
    Sim.ensure.home(w); const h = E.vpsStack(w);
    FS.write(h, "/srv/catshop/Caddyfile", "catshop.example, www.catshop.example {\n\treverse_proxy web:3000\n}\n", { o: "deploy" });
    const caddy = Object.values(h.docker.ctrs).find(c => c.svc === "caddy" && c.caddy); if (caddy) { const m = Sim.caddy.load(w, caddy); if (m.ok) Sim.caddy.apply(w, caddy, m); }
    const z = E.zone(w); z.records = z.records.filter(r => r.name !== "www"); z.records.push({ name: "www", type: "A", ttl: 86400, value: "203.0.113.99" });
    Net.lookup(w, w.hosts.laptop, "www.catshop.example", "A");
    return page(w, "WebsiteDown", "https://www.catshop.example times out for many users (apex catshop.example is fine)");
  },
  tasks: [
    { id: "see", text: "Compare: `catshop.example` answers, `www.catshop.example` times out", check: (w, H) => H.logs().some(l => /curl\b.*\/\/catshop\.example/.test(l.cmd) && l.code === 0) && H.logs().some(l => /curl\b.*www\.catshop\.example/.test(l.cmd) && /Timeout|timed out/.test(l.out)) },
    { id: "dig", text: "Ask DNS for both names, including the authoritative server", check: (w, H) => H.out(/^dig\b.*www/, /203\.0\.113\.99/) && H.ran(/^dig\b.*@ns1/) },
    { id: "fix", text: "Fix the `www` record (a CNAME to catshop.example is safest)", check: w => { const z = E.zone(w); return !z.records.some(r => r.name === "www" && r.value === "203.0.113.99"); } },
    { id: "verify", text: "Your laptop cached the old answer for a day! Flush it, then check www answers", check: (w, H) => H.ran(/resolvectl flush-caches/) && H.logs().some(l => l.host === "laptop" && /curl\b.*www\.catshop\.example/.test(l.cmd) && l.code === 0) }
  ],
  quiz: { q: "Why do some users keep getting the old address after you fix the record?", a: /ttl|cache|cach/i, why: "Resolvers cache the old answer for its TTL (here a whole day). Lower TTLs before a migration." },
  hints: ["`curl -sS -m 5 -L http://catshop.example/health` vs `curl -sS -m 5 http://www.catshop.example/health`.", "`dig +short catshop.example`, `dig www.catshop.example` (look at the TTL), `dig @ns1.simdns.example www.catshop.example`.", "`dnsctl list catshop.example`, `dnsctl rm catshop.example A www`, `dnsctl add catshop.example CNAME www catshop.example`.", "`dig +short www.catshop.example` still says the old IP: it's cached. `sudo resolvectl flush-caches`, then curl again (`-I` is enough)."],
  solution: ["curl -sS -m 5 -L http://catshop.example/health", "curl -sS -m 5 http://www.catshop.example/health", "dig +short catshop.example", "dig www.catshop.example", "dig @ns1.simdns.example www.catshop.example", "dnsctl list catshop.example", "dnsctl rm catshop.example A www", "dnsctl add catshop.example CNAME www catshop.example", "dig +short www.catshop.example", "sudo resolvectl flush-caches", "dig +short www.catshop.example", "curl -sS -m 5 -I http://www.catshop.example/health", { answer: "resolvers cached the old answer for its TTL" }]
});
M({
  id: "s11-baddeploy", stage: 11, icon: "💥", title: "Game day: the bad hotfix", xp: 150,
  story: "Saturday 11:30. Error rate on catshop-prod jumped to 38%. Nobody merged anything... but someone may have deployed by hand. Restore service first, ask questions second.",
  why: "Most outages follow a change. \"What changed?\" is the first question; rolling back the change is usually the fastest fix.",
  setup(w) {
    Sim.ensure.home(w); E.pipelineLive(w); const P = w.paas, prod = P.apps["catshop-prod"];
    if (!prod.releases.some(r => /hotfix-7/.test(r.image))) {
      const lap = w.hosts.laptop, dir = "/tmp/hotfix-7"; for (const [p, c] of Object.entries(Sim.catshopFiles())) FS.write(lap, `${dir}/${p}`, p === "server.js" ? BAD_SERVER(c) : c, { o: "dev" }); FS.write(lap, dir + "/Dockerfile", Sim.DOCKERFILE_2, { o: "dev" });
      const x = Sim.ctx(w, { host: "laptop", user: "dev", cwd: dir, env: { HOME: "/home/dev" } }); const cache = lap.docker.cache; Sim.docker.build(x, ".", { tags: ["ghcr.io/you/catshop:hotfix-7"], args: { APP_VERSION: "hotfix-7" } }); lap.docker.cache = cache;
      Sim.registry.push(w, "ghcr.io/you/catshop", "hotfix-7", Sim.docker.findImage(lap.docker, "ghcr.io/you/catshop:hotfix-7")); FS.rm(lap, dir);
      const v = Math.max(0, ...prod.releases.map(r => r.v)) + 1; const img = w.registry.repos["ghcr.io/you/catshop"].tags["hotfix-7"]; prod.releases.push({ v, image: "ghcr.io/you/catshop:hotfix-7", version: "hotfix-7", app: { ...img.app }, t: w.tick, by: "sam" }); prod.current = v; prod.proc = null;
    }
    return page(w, "HighErrorRate", "catshop-prod is failing 38% of requests (SLO burn rate 14x)");
  },
  tasks: [
    { id: "see", text: "Confirm the errors: curl a real page on `catshop-prod.pawku.example`", check: (w, H) => H.out(/curl\b.*catshop-prod/, /Internal Server Error|"error"|500/) },
    { id: "what", text: "Find what changed: `pawku releases --app catshop-prod`", check: (w, H) => H.out(/pawku releases/, /hotfix-7/) },
    { id: "rollback", text: "Roll back to the last good release", check: (w, H) => { const a = w.paas.apps["catshop-prod"]; const live = a.releases.find(r => r.v === a.current); return a.releases.some(r => r.rollbackOf && r.t >= H.t0) && !!live && !(live.app && live.app.bug); } },
    { id: "verify", text: "Verify the fix from outside", check: (w, H) => { const a = w.paas.apps["catshop-prod"]; const rb = a.releases.filter(r => r.rollbackOf && r.t >= H.t0).pop(); return !!rb && H.logs().some(l => l.t >= rb.t && /curl\b.*catshop-prod.*api/.test(l.cmd) && /Laser Pointer/.test(l.out)); } }
  ],
  quiz: { q: "Root cause: what changed right before the errors started?", a: /deploy|release|hotfix|manual|by hand|v\d/i, why: "A hotfix image was deployed by hand, skipping CI and staging. Make the pipeline the only way to production." },
  hints: ["`curl -s https://catshop-prod.pawku.example/api/toys`", "`pawku login --token $(cat ~/pawku-token.txt)` if needed, then `pawku releases --app catshop-prod`. Who deployed `hotfix-7`, and how?", "`pawku rollback --app catshop-prod` goes back to the previous release. Then curl again."],
  solution: ["curl -s https://catshop-prod.pawku.example/api/toys", "pawku login --token $(cat ~/pawku-token.txt)", "pawku releases --app catshop-prod", "pawku logs --app catshop-prod", "pawku rollback --app catshop-prod", "curl -s https://catshop-prod.pawku.example/api/toys", { answer: "someone deployed the hotfix-7 release by hand" }]
});
