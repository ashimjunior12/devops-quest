/* ===================== Academy: stage reviews =====================
   After each stage, one real-world incident that mixes that stage's skills. There is no step list: the ticket says
   what "fixed" means, you work it out, and "Check my work" runs the checks (SadServers / mock-lab style).
   Reviews live in Sim.reviews (not Sim.missions), so lessons, notes and the mission order are untouched. */
Sim.reviews = [];
{
  const E = Sim.ensure;
  const m0 = Sim.mission;
  Sim.mission = id => m0(id) || Sim.reviews.find(r => r.id === id);
  Sim.review = stage => Sim.reviews.find(r => r.stage === stage);
  const review = r => { r.review = true; Sim.reviews.push(r); return r; };
  // a fresh server on the office network that the laptop can ssh into as `user` with the dev key
  const box = (w, name, ip, priv, user, o = {}) => {
    const fresh = !w.hosts[name];
    const h = E.vm(w, name, { ip, priv, vnet: o.vnet || "office", label: o.label || name, rootPw: o.rootPw });
    if (user) { E.user(w, h, user, { groups: ["sudo"] }); E.authorize(w, h, user); }
    E.known(w, name); E.etcHosts(w, w.hosts.laptop, name, ip);
    return { h, fresh };
  };
  const logsOn = (H, host) => H.logs().filter(l => l.host === host);

  /* ================= Stage 0: Terminal & Linux (all on your laptop: no ssh, no sudo) ================= */
  const PP = "/home/dev/pawprint", P0_SCRIPT = PP + "/count-errors.sh";
  const P0_SCRIPT_TEXT = "#!/usr/bin/env bash\n# count-errors.sh: how many errors are in the app's log?\ngrep -c ERROR /home/dev/pawprint/log/app.log\n";
  review({
    id: "rv0", stage: 0, icon: "R0", title: "The slow laptop", xp: 150, par: 10,
    ticket: { id: "INC-2041", sev: "P3", from: "Priya, support", via: "#ops-help", title: "My laptop is very slow, and the error-count script doesn't work" },
    story: "You look after PawPrint, a small photo app. Its files are on your laptop in `~/pawprint`. Three problems today. 1) Your laptop is very slow: one program is using almost all the CPU. 2) The file with the database password, `~/pawprint/config/db.env`, can be read by every user. 3) The script `~/pawprint/count-errors.sh` should print how many errors are in the app's log, but it doesn't work. Fix all three. Support also wants to know which page has the most errors.",
    env: [["Where", "your laptop, in `~/pawprint`"], ["App log", "`~/pawprint/logs/app.log`"], ["Script", "`~/pawprint/count-errors.sh`"]],
    setup(w) {
      E.home(w); const lap = w.hosts.laptop;
      if (!FS.get(lap, PP + "/logs/app.log")) {
        const eps = ["/api/photos", "/api/upload", "/api/albums", "/api/login", "/"]; const L = []; let nErr = 0; const errBy = {};
        for (let i = 0; i < 360; i++) {
          const sec = 6 * 3600 + i * 11, ts = `2026-12-02T${p2(Math.floor(sec / 3600))}:${p2(Math.floor(sec / 60) % 60)}:${p2(sec % 60)}Z`;
          const r = Sim.rand(w); const ep = r < 0.3 ? "/api/upload" : Sim.pick(w, eps);
          const bad = ep === "/api/upload" ? Sim.rand(w) < 0.42 : Sim.rand(w) < 0.06;
          if (bad) { nErr++; errBy[ep] = (errBy[ep] || 0) + 1; }
          L.push(bad ? `${ts} ERROR ${ep === "/api/upload" ? "POST" : "GET"} ${ep} 500 ${ep === "/api/upload" ? "disk write timed out" : "upstream reset"}` : `${ts} INFO ${ep === "/api/upload" ? "POST" : "GET"} ${ep} 200 ${20 + Sim.int(w, 0, 300)}ms`);
        }
        FS.write(lap, PP + "/logs/app.log", L.join("\n") + "\n", { o: "dev", g: "dev", m: 0o644 });
        w.flags.rv0Err = nErr; w.flags.rv0Top = Object.entries(errBy).sort((a, b) => b[1] - a[1])[0][0];
        FS.write(lap, PP + "/config/db.env", "DB_HOST=10.0.1.20\nDB_USER=pawprint\nDB_PASSWORD=whisker-lantern-77\n", { o: "dev", g: "dev", m: 0o644 });
        FS.write(lap, PP + "/exports/old-photos.tar", "[sim] 38 GB archive\n", { o: "dev", g: "dev", sz: 38 * GB });
        FS.write(lap, P0_SCRIPT, P0_SCRIPT_TEXT, { o: "dev", g: "dev", m: 0o644 });
      }
      if (!w.flags.rv0Spawned) { Sim.spawn(w, lap, { user: "dev", cmd: "gzip -9 /home/dev/pawprint/exports/old-photos.tar", cpu: 98, mem: 1.4, kind: "rv0-gzip" }); w.flags.rv0Spawned = true; }
      E.cd(w, PP);
      return "You're in `~/pawprint` on your laptop. Read the ticket, look around (`ls`, `top`), fix things, then press Check my work.";
    },
    tasks: [
      { id: "cpu", m: "s0-perms-procs", text: "The program using almost all the CPU is stopped", check: w => !w.hosts.laptop.procs.some(p => p.kind === "rv0-gzip") },
      { id: "secret", m: "s0-perms-procs", text: "Only you (the owner) can read `config/db.env`: other users can't read it", check: w => { const n = FS.get(w.hosts.laptop, PP + "/config/db.env"); return !!n && (n.m & 0o077) === 0 && !!(n.m & 0o400); } },
      { id: "script", m: "s0-bash", text: "`./count-errors.sh` runs and prints the correct number of errors", check: (w, H) => { const n = FS.get(w.hosts.laptop, P0_SCRIPT); return !!n && !!(n.m & 0o100) && logsOn(H, "laptop").some(l => /(^|[\s/])count-errors\.sh\s*$/.test(l.cmd) && !/^\s*(bash|sh)\s/.test(l.cmd) && l.code === 0 && l.out.trim() === String(w.flags.rv0Err)); } }
    ],
    quiz: { q: "Which page (endpoint) has the most errors in `logs/app.log`?", check: (w, a) => a.trim().replace(/^(POST|GET)\s+/i, "") === w.flags.rv0Top, why: "Most errors are on uploads (\"disk write timed out\"). The gzip program was compressing a huge file and using all the CPU, so uploads were slow.", hint: "Error lines contain ERROR. The page is the 4th word: grep ERROR logs/app.log | awk '{print $4}' | sort | uniq -c | sort -rn" },
    hints: [
      "Three small jobs. 1) Find the busy program: `top` (press q to quit) or `ps aux --sort=-%cpu | head`. 2) See who can read the file: `ls -l config`. 3) Run the script and read the error: `./count-errors.sh`.",
      "Stop the program with `kill <PID>` (the PID is the number in the `ps` list). Make the file private with `chmod 600 config/db.env`. The script says \"Permission denied\" because it isn't executable: `chmod +x count-errors.sh`.",
      "After `chmod +x`, the script still fails: it looks in `log/`, but the folder is called `logs/`. Fix that word with `nano count-errors.sh`, then run `./count-errors.sh` again. For the question: `grep ERROR logs/app.log | awk '{print $4}' | sort | uniq -c | sort -rn | head -3`."
    ],
    solution: ["ls", "ps aux --sort=-%cpu | head -5", "pkill -f old-photos", "ls -l config", "chmod 600 config/db.env", "ls -l config", "./count-errors.sh", "chmod +x count-errors.sh", "./count-errors.sh", "cat count-errors.sh", "nano count-errors.sh", { edit: P0_SCRIPT, text: P0_SCRIPT_TEXT.replace("/pawprint/log/", "/pawprint/logs/") }, "./count-errors.sh", "grep ERROR logs/app.log | awk '{print $4}' | sort | uniq -c | sort -rn | head -3", { answer: w => w.flags.rv0Top }],
    debrief: "You used the core Linux tools from this stage: `ps`/`top` and `kill` for processes, `ls -l` and `chmod` for permissions, a script that needs the execute bit, and `grep`, `awk`, `sort` and `uniq` to answer a question from a log."
  });

  /* ================= Stage 1: Servers & SSH ================= */
  const THUMB_UNIT = "[Unit]\nDescription=PawPrint thumbnail service\nAfter=network.target\n\n[Service]\nUser=thumbd\nExecStart=/opt/thumbd/thumbd --port 7070\nRestart=on-failure\n\n[Install]\nWantedBy=multi-user.target\n";
  Sim.daemons["/opt/thumbd/bin/thumbd"] = () => ({ procs: [{ cmd: "/opt/thumbd/bin/thumbd --port 7070", kind: "thumbd", cpu: 4, rss: 90 * MB, listen: [{ port: 7070, addr: "127.0.0.1" }] }], log: "thumbd 2.3 listening on 127.0.0.1:7070" });
  review({
    id: "rv1", stage: 1, icon: "R1", title: "Taking over a new server", xp: 170, par: 20,
    ticket: { id: "CHG-0317", sev: "P2", from: "Marta, engineering manager", via: "email", title: "Get media1 ready before it goes live on Friday" },
    story: "A contractor (an outside helper) set up the server `media1` for PawPrint's thumbnail service, and then left. The welcome email is in `~/media1-welcome.txt`. Before launch, three things must be true. 1) You have your own admin user called `ops` that logs in with your SSH key. 2) Nobody can log in as root, or with a password, over SSH. 3) The `thumbd` service (stopped right now) runs, and starts again after a restart.",
    env: [["Server", "media1 (203.0.113.70)"], ["How to log in", "as root, with the password in `~/media1-welcome.txt`"], ["Service", "`thumbd` (run by systemd)"]],
    setup(w) {
      E.home(w);
      const fresh = !w.hosts.media1;
      const h = E.vm(w, "media1", { ip: "203.0.113.70", priv: "10.0.0.70", rootPw: "orbit-pebble-19", label: "media1 (VPS)" });
      E.etcHosts(w, w.hosts.laptop, "media1", "203.0.113.70");
      if (fresh) {
        FS.write(w.hosts.laptop, "/home/dev/media1-welcome.txt", "Welcome to Nimbus Cloud!\n\n  Name:      media1\n  Public IP: 203.0.113.70\n  Login:     root\n  Password:  orbit-pebble-19\n", { o: "dev" });
        E.user(w, h, "thumbd");
        FS.write(h, "/opt/thumbd/bin/thumbd", "ELF", { m: 0o755 });
        FS.write(h, "/opt/thumbd/README", "thumbd 2.3: makes thumbnails for PawPrint.\nBinary: /opt/thumbd/bin/thumbd   Port: 7070 (localhost only)\n");
        FS.write(h, "/etc/systemd/system/thumbd.service", THUMB_UNIT);
        const u = Sim.systemd.unit(h, "thumbd"); u.loaded = Sim.hash(THUMB_UNIT); u.loadedText = THUMB_UNIT; u.enabled = false;
        Sim.systemd.start(w, h, "thumbd");
      }
      E.devKey(w);
      return "Log in with `ssh root@media1` (password in `~/media1-welcome.txt`). Your public key is `~/.ssh/id_ed25519.pub`.";
    },
    tasks: [
      { id: "ops", m: "s1-harden", text: "A user `ops`, in the `sudo` group, can log in to media1 with your SSH key (try a real login to prove it)", check: (w, H) => { const h = w.hosts.media1, u = h && h.users.ops; return !!u && u.groups.includes("sudo") && h.journal.some(j => j.t >= H.t0 && /Accepted publickey for ops/.test(j.msg)); } },
      { id: "sshd", m: "s1-harden", text: "SSH really says no to root logins and to passwords. Check the settings SSH is actually using, not just one file.", check: w => { const h = w.hosts.media1; if (!h) return false; const e = Sim.sshd.eff(h); return /^no$/i.test(e.permitrootlogin) && /^no$/i.test(e.passwordauthentication); } },
      { id: "thumbd", m: "s1-systemd", text: "`thumbd` is running now, and it will start again after a restart", check: w => { const h = w.hosts.media1, u = h && h.units.thumbd; return !!u && u.active === "active" && !!u.enabled && h.procs.some(p => p.kind === "thumbd"); } }
    ],
    quiz: { q: "Which file was turning password logins back on? (file name)", check: (w, a) => /(^|\/)50-cloud-init\.conf$/.test(a.trim()), why: "A setup tool called cloud-init creates `/etc/ssh/sshd_config.d/50-cloud-init.conf` with `PasswordAuthentication yes`. SSH reads this file first, and the first value it reads wins. So a `no` lower down in the main file is ignored. `sshd -T` shows the settings SSH really uses.", hint: "`sudo sshd -T | grep -i passwordauth` shows the value in use; `grep -ri passwordauth /etc/ssh/` shows where it comes from." },
    hints: [
      "Do it in a safe order. First run `ssh-copy-id root@media1` (password in the welcome email) and log in as root. Create `ops` and give it your key. Test that `ssh ops@media1` works. Only then turn off root and passwords.",
      "As root: `adduser ops`, `usermod -aG sudo ops`, `mkdir -p /home/ops/.ssh`, `cp /root/.ssh/authorized_keys /home/ops/.ssh/`, `chown -R ops:ops /home/ops/.ssh`. For SSH, `sudo sshd -T | grep -i -E 'permitrootlogin|passwordauthentication'` shows the settings really used. The file `/etc/ssh/sshd_config.d/50-cloud-init.conf` turns passwords back on: fix it there (or add `00-hardening.conf`), then `sudo systemctl reload ssh`.",
      "For thumbd: `systemctl status thumbd` shows the program path in the unit file is wrong. `cat /opt/thumbd/README` has the right path. Fix `/etc/systemd/system/thumbd.service` with `sudo nano`, then run `sudo systemctl daemon-reload` and `sudo systemctl enable --now thumbd`."
    ],
    solution: ["cat media1-welcome.txt", "ssh-copy-id root@media1", "yes", "orbit-pebble-19", "ssh root@media1", "adduser ops", "comet-violet-55", "comet-violet-55", "usermod -aG sudo ops", "mkdir -p /home/ops/.ssh", "cp /root/.ssh/authorized_keys /home/ops/.ssh/", "chown -R ops:ops /home/ops/.ssh", "chmod 700 /home/ops/.ssh", "chmod 600 /home/ops/.ssh/authorized_keys", "exit", "ssh ops@media1", "sudo sshd -T | grep -i -E 'permitrootlogin|passwordauthentication'", "grep -ri passwordauthentication /etc/ssh/", "sudo nano /etc/ssh/sshd_config.d/00-hardening.conf", { edit: "/etc/ssh/sshd_config.d/00-hardening.conf", host: "media1", text: "PermitRootLogin no\nPasswordAuthentication no\n" }, "sudo sshd -t", "sudo systemctl reload ssh", "sudo sshd -T | grep -i -E 'permitrootlogin|passwordauthentication'", "systemctl status thumbd", "journalctl -u thumbd -n 5", "cat /opt/thumbd/README", "sudo nano /etc/systemd/system/thumbd.service", { edit: "/etc/systemd/system/thumbd.service", host: "media1", text: THUMB_UNIT.replace("/opt/thumbd/thumbd", "/opt/thumbd/bin/thumbd") }, "sudo systemctl daemon-reload", "sudo systemctl enable --now thumbd", "systemctl is-active thumbd", { answer: "50-cloud-init.conf" }],
    debrief: "Taking over a server safely is about order: open the new way in (ops with a key) before you close the old way (root with a password). `sshd -T` shows the settings SSH really uses, and `enable --now` keeps a service running after a restart."
  });

  /* ================= Stage 2: Networking ================= */
  const EU_SITE = "server {\n    listen 80;\n    server_name eu.catshop.example;\n\n    location / {\n        proxy_pass http://127.0.0.1:3001;\n        proxy_set_header Host $host;\n        proxy_set_header X-Real-IP $remote_addr;\n    }\n}\n";
  review({
    id: "rv2", stage: 2, icon: "R2", title: "The EU shop won't load", xp: 180, par: 20,
    ticket: { id: "INC-2077", sev: "P1", from: "Lena, marketing", via: "#incidents", title: "eu.catshop.example is down on launch day" },
    story: "CatShop opened its European shop an hour ago, on a new server called `shop-eu1`. The emails telling customers about it are already sent. But people who click the link see nothing. The person who set it up wrote: \"The app is running, nginx is in front, DNS is done, the firewall is on.\" Each of those four things is a little bit wrong. Make `http://eu.catshop.example/` work for customers. Don't open anything that doesn't need to be open.",
    env: [["Server", "shop-eu1 (public IP 203.0.113.80)"], ["How to log in", "`ssh deploy@shop-eu1`"], ["DNS", "`dnsctl` [sim]: your DNS provider's settings, as a command"], ["App", "CatShop, run by systemd, behind nginx"]],
    setup(w) {
      E.home(w); E.zone(w);
      const { h, fresh } = box(w, "shop-eu1", "203.0.113.80", "10.0.0.80", "deploy", { vnet: "nimbus-fra1", label: "shop-eu1 (VPS)" });
      if (fresh) {
        E.catshopUnit(w, h, { host: "127.0.0.1", version: "eu-1.0" });
        E.pkg(w, h, "nginx"); FS.write(h, "/etc/nginx/sites-available/catshop-eu", EU_SITE); FS.rm(h, "/etc/nginx/sites-enabled/default"); FS.link(h, "/etc/nginx/sites-enabled/catshop-eu", "/etc/nginx/sites-available/catshop-eu");
        Sim.systemd.stop(w, h, "nginx"); Sim.systemd.start(w, h, "nginx");
        h.ufw.rules.push({ action: "allow", ports: ["22"], label: "22/tcp", from: "any" }); h.ufw.on = true;
        const z = E.zone(w); z.records = z.records.filter(r => r.name !== "eu"); z.records.push({ name: "eu", type: "A", ttl: 300, value: "203.0.113.89" });
      }
      return "From your laptop: `curl -v http://eu.catshop.example/`. Then `ssh deploy@shop-eu1`.";
    },
    tasks: [
      { id: "dns", m: "s2-dns", text: "`eu.catshop.example` points to shop-eu1's public IP address", check: w => (Sim.dnsLookup ? null : null, (E.zone(w).records.filter(r => r.name === "eu" && r.type === "A").map(r => r.value).join(",") === "203.0.113.80")) },
      { id: "proxy", m: "s2-gateway", text: "nginx on shop-eu1 passes requests on to the app (no more 502 error on the server itself)", check: (w, H) => H.req("shop-eu1", "http://localhost/health").status === 200 },
      { id: "live", m: "s2-proxy", text: "From the internet, `http://eu.catshop.example/` works (answers 200), and the app itself is still only reachable from inside the server (localhost)", check: (w, H) => { const h = w.hosts["shop-eu1"]; const app = h && h.procs.find(p => p.unit === "catshop"); return H.req("laptop", "http://eu.catshop.example/health").status === 200 && !!app && (app.listen || []).every(l => l.addr === "127.0.0.1"); } }
    ],
    quiz: { q: "Before the fix, which error number (HTTP status) did nginx give on the server itself?", a: /^502$/, why: "502 Bad Gateway means nginx was running, but nothing was listening on the port it sends requests to (it used 3001, but the app is on 3000). From the internet you saw a timeout instead, because the firewall blocked port 80 before nginx got the request.", hint: "On shop-eu1: `curl -s -o /dev/null -w '%{http_code}\\n' http://localhost/`." },
    hints: [
      "Check from the outside in. 1) Does the name point to the right IP? Compare `dig +short eu.catshop.example` with the server's IP. 2) Can you reach port 80 at all? `curl -v` (a timeout and a refusal mean different things). 3) On the server: what is listening, and where? `sudo ss -tlnp`.",
      "DNS points to an old IP: `dnsctl set catshop.example A eu 203.0.113.80`. Your laptop remembers the old answer for a while (the TTL). Ask the provider directly (`dig @ns1.simdns.example ...`) or clear the memory with `sudo resolvectl flush-caches`. The firewall only allows SSH: `sudo ufw allow 80/tcp`. nginx sends requests to a port where nothing is listening: read `/var/log/nginx/error.log`.",
      "In `/etc/nginx/sites-available/catshop-eu`, change `proxy_pass http://127.0.0.1:3001` to port `3000` (that's where `ss -tlnp` shows node). Then run `sudo nginx -t && sudo systemctl reload nginx`. Don't open port 3000, and keep the app on 127.0.0.1: only nginx should face the internet."
    ],
    solution: ["dig +short eu.catshop.example", "curl -s -o /dev/null -w '%{http_code}\\n' --max-time 5 http://eu.catshop.example/", "dnsctl list catshop.example", "dnsctl set catshop.example A eu 203.0.113.80", "dig +short eu.catshop.example", "dig +short @ns1.simdns.example eu.catshop.example", "sudo resolvectl flush-caches", "dig +short eu.catshop.example", "ssh deploy@shop-eu1", "sudo ufw status", "sudo ufw allow 80/tcp", "curl -s -o /dev/null -w '%{http_code}\\n' http://localhost/", "sudo tail -3 /var/log/nginx/error.log", "sudo ss -tlnp", "sudo nano /etc/nginx/sites-available/catshop-eu", { edit: "/etc/nginx/sites-available/catshop-eu", text: EU_SITE.replace("127.0.0.1:3001", "127.0.0.1:3000") }, "sudo nginx -t", "sudo systemctl reload nginx", "curl -s http://localhost/health", "exit", "curl -s http://eu.catshop.example/health", { answer: "502" }],
    debrief: "\"The site is down\" had three causes at once: wrong DNS, a closed port and the wrong app port in nginx. Checking from the outside in (the name, then the port, then the service) finds each problem in order, so you don't have to guess."
  });

  /* ================= Stage 3: Containers ================= */
  const PM = "/home/dev/pawmail";
  const PM_COMPOSE = "services:\n  web:\n    build: .\n    ports:\n      - \"8095:3000\"\n    environment:\n      DATABASE_URL: postgres://postgres:purr@localhost:5432/pawmail\n      REDIS_URL: redis://localhost:6379\n  db:\n    image: postgres:16-alpine\n    environment:\n      POSTGRES_PASSWORD: purr\n      POSTGRES_DB: pawmail\n    ports:\n      - \"5432:5432\"\n  cache:\n    image: redis:7-alpine\n    ports:\n      - \"6379:6379\"\n";
  const PM_COMPOSE_FIXED = "services:\n  web:\n    build: .\n    ports:\n      - \"8095:3000\"\n    environment:\n      DATABASE_URL: postgres://postgres:purr@db:5432/pawmail\n      REDIS_URL: redis://cache:6379\n    depends_on:\n      db:\n        condition: service_healthy\n  db:\n    image: postgres:16-alpine\n    environment:\n      POSTGRES_PASSWORD: purr\n      POSTGRES_DB: pawmail\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n    healthcheck:\n      test: [\"CMD-SHELL\", \"pg_isready -U postgres\"]\n      interval: 5s\n      retries: 5\n  cache:\n    image: redis:7-alpine\n\nvolumes:\n  pgdata:\n";
  const PM_DOCKERFILE = "FROM node:22\nWORKDIR /app\nCOPY . .\nRUN npm ci --omit=dev\nEXPOSE 3000\nCMD [\"node\", \"server.js\"]\n";
  const pmCtr = (w, svc) => { const d = w.hosts.laptop.docker; return d ? Object.values(d.ctrs).find(c => c.project === "pawmail" && c.svc === svc && c.state === "running") : null; };
  review({
    id: "rv3", stage: 3, icon: "R3", title: "The newsletter that forgets", xp: 190, par: 25,
    ticket: { id: "INC-2102", sev: "P2", from: "Omar, growth team", via: "#pawmail", title: "PawMail loses subscribers, and the image contains secrets" },
    story: "PawMail is the newsletter sign-up service. It runs with Docker Compose from the folder `~/pawmail`: a web app, a Postgres database and Redis. There are three problems. 1) The sign-up page says it can't reach the database. 2) Everyone who signed up was lost after someone ran `docker compose down`. 3) Postgres and Redis are open to your whole network, but only the web app needs them. Fix `compose.yaml`.",
    env: [["Project", "`~/pawmail` (Dockerfile, compose.yaml, .env)"], ["Sign-up page", "http://localhost:8095"], ["Health check", "`curl -s localhost:8095/health`"]],
    setup(w) {
      E.home(w); const lap = w.hosts.laptop; Sim.docker.init(w, lap);
      if (!FS.get(lap, PM + "/compose.yaml")) {
        for (const [p, c] of Object.entries(Sim.catshopFiles())) FS.write(lap, `${PM}/${p}`, c, { o: "dev" });
        FS.write(lap, PM + "/Dockerfile", PM_DOCKERFILE, { o: "dev" });
        FS.write(lap, PM + "/compose.yaml", PM_COMPOSE, { o: "dev" });
        FS.write(lap, PM + "/.env", "MAIL_API_KEY=pm_live_7Hc2Qv9TzX4bLw1N\n", { o: "dev", m: 0o600 });
        const x = Sim.ctx(w, { host: "laptop", user: "dev", cwd: PM, env: { HOME: "/home/dev" } }); Sim.docker.compose(x, ["up", "-d", "--build"]);
      }
      E.cd(w, PM);
      return "You're in `~/pawmail`. The stack is up but unhappy: `docker compose ps`, then `curl -s localhost:8095/health`.";
    },
    tasks: [
      { id: "health", m: "s3-netdocker", text: "`curl localhost:8095/health` says healthy: the web app finds Postgres and Redis by their service names", check: (w, H) => { const c = pmCtr(w, "web"); const env = (c && c.env) || {}; return /@db:5432\//.test(env.DATABASE_URL || "") && /^redis:\/\/cache(:6379)?\/?$/.test(env.REDIS_URL || "") && H.req("laptop", "http://localhost:8095/health").status === 200; } },
      { id: "volume", m: "s3-compose", text: "Subscribers are kept after `docker compose down` and `up`: the database is stored on a named volume", check: w => { const c = pmCtr(w, "db"); return !!c && c.mounts.some(m => m.vol && !m.anon && m.target === "/var/lib/postgresql/data"); } },
      { id: "private", m: "s3-netdocker", text: "Postgres and Redis are no longer open on your laptop's ports (only the sign-up page is)", check: w => { const d = pmCtr(w, "db"), c = pmCtr(w, "cache"), web = pmCtr(w, "web"); return !!d && !!c && !!web && !(d.ports || []).length && !(c.ports || []).length && (web.ports || []).length > 0; } }
    ],
    quiz: { q: "Which command shows the final setup Compose will run, with all files and settings combined?", a: /^(docker[ -])?compose\s+config$/i, why: "`docker compose config` checks the file and prints exactly what Compose will create. It's the fastest way to spot a wrong indent, a missing volume, or a setting that was left empty." },
    hints: [
      "Ask the app first: `curl -s localhost:8095/health` and `docker compose logs web`. \"ECONNREFUSED 127.0.0.1\" means the web container is looking for the database inside itself. `cat compose.yaml` shows the whole setup.",
      "Inside Compose, containers find each other by their service name. In `compose.yaml`, change `localhost` to `db` in DATABASE_URL, and to `cache` in REDIS_URL. Remove the `ports:` lines from db and cache.",
      "Give db a named volume: under db add `volumes:` with `- pgdata:/var/lib/postgresql/data`, and at the bottom of the file add `volumes:` with `pgdata:` under it. Then run `docker compose up -d` and `curl -s localhost:8095/health`."
    ],
    solution: ["docker compose ps", "curl -s localhost:8095/health", "docker compose logs web", "docker images", "nano compose.yaml", { edit: PM + "/compose.yaml", text: PM_COMPOSE_FIXED }, "docker compose config", "docker compose up -d --build", "sleep 10", "docker compose ps", "curl -s localhost:8095/health", "docker images", { answer: "docker compose config" }],
    debrief: "Three good Compose habits: containers find each other by service name (not localhost), anything you can't lose goes on a named volume, and you only open the ports users need. `docker compose config` and `/health` show that it works."
  });

  /* ================= Stage 4: CI/CD ================= */
  const prodLive = w => { const a = w.paas && w.paas.apps["catshop-prod"]; return a && a.releases.find(r => r.v === a.current); };
  review({
    id: "rv4", stage: 4, icon: "R4", title: "The rushed change that broke the shop", xp: 200, par: 25,
    ticket: { id: "INC-2133", sev: "P1", from: "PagerDuty", via: "on-call page", title: "catshop-prod: the toy pages show error 500 since 14:02" },
    story: "Alex was in a hurry before a holiday and pushed one change straight to `main`. That one change did three bad things: tests can no longer fail, every build goes straight to production (no staging, no approval), and it added a bug. It went live minutes later, and the toy pages now show error 500. First get customers working again (roll back). Then undo Alex's change the proper way, with a pull request.",
    env: [["Code", "`~/catshop` (on GitHub as `origin`)"], ["Production site", "https://catshop-prod.pawku.example"], ["Hosting", "`pawku` (your token is in `~/pawku-token.txt`)"], ["Pipeline", "`gh run list`, or the Pipeline tab"]],
    setup(w) {
      E.home(w); E.pipelineLive(w);
      const gh = w.gh;
      if (!w.flags.rv4Sha || gh.branches.main !== w.flags.rv4Sha && !Object.values(gh.commits).some(c => c.parent === w.flags.rv4Sha)) {
        const files = mainFiles(w);
        const badWf = Sim.WF.WF3.replace("      - run: npm test\n", "      - run: npm test || true\n").replace("  deploy-production:\n    needs: deploy-staging\n    runs-on: ubuntu-latest\n    environment: production\n", "  deploy-production:\n    needs: build\n    runs-on: ubuntu-latest\n");
        const sha = Sim.git.sha(w, "rv4-hotfix" + w.tick);
        gh.commits[sha] = { sha, parent: gh.branches.main, msg: "hotfix: unblock deploys + faster cart totals", files: { ...files, ".github/workflows/ci.yml": badWf, "server.js": BAD_SERVER(files["server.js"] || "") }, author: "alex", t: w.tick };
        gh.branches.main = sha; delete gh.protection.main;
        Sim.gha.trigger(w, "push", "main", sha); E.settle(w); E.syncLocal(w);
        w.flags.rv4Sha = sha;
      }
      E.cd(w, "/home/dev/catshop");
      return "You're in `~/catshop`. Production is serving errors right now: `curl -s https://catshop-prod.pawku.example/api/toys`.";
    },
    tasks: [
      { id: "restore", m: "s4-rollback", text: "Customers see working pages again: production's `/api/toys` answers 200", check: (w, H) => { const l = prodLive(w); return !!l && !(l.app && l.app.bug) && H.req("laptop", "https://catshop-prod.pawku.example/api/toys").status === 200; } },
      { id: "pipeline", m: "s4-envs", text: "On `main`, a failing test makes the pipeline fail again, and production waits for staging and for a person to approve", check: w => { const t = mainFiles(w)[".github/workflows/ci.yml"] || ""; const prod = t.split(/\n  deploy-production:\n/)[1] || ""; return /- run: npm (run )?test\s*\n/.test(t) && !/npm (run )?test\s*\|\|/.test(t) && /needs:\s*\[?\s*deploy-staging/.test(prod) && /environment:\s*production/.test(prod); } },
      { id: "shipped", m: "s4-rollback", text: "Production runs the latest `main`, without the bug, and it got there through a merged pull request", check: (w, H) => { const gh = w.gh, l = prodLive(w), head = gh.commits[gh.branches.main]; return (gh.prs || []).some(p => p.state === "MERGED" && p.merged >= H.t0) && !!l && l.version === gh.branches.main && !(l.app && l.app.bug) && !/BUG:500/.test((head.files || {})["server.js"] || ""); } }
    ],
    quiz: { q: "In a CI step, what does adding `|| true` after `npm test` do?", a: /always|never fail|ignore|hide|succeed|pass|swallow|exit (code )?0/i, why: "`a || b` runs b only if a fails, and `true` always succeeds. So the step always reports success, whatever the tests say. The pipeline turns green, but it no longer protects you." },
    hints: [
      "First bring customers back (roll back), then look at the cause. `pawku login --token $(cat ~/pawku-token.txt)`, `pawku releases --app catshop-prod`, then `pawku rollback --app catshop-prod`. See what changed with `git pull` and `git show --stat HEAD`.",
      "All the bad changes came in one commit, so one `git revert HEAD` undoes all of them. Do it on a new branch, open a pull request, wait for the checks, merge it, then approve production in the pipeline run.",
      "The commands: `git switch -c undo-hotfix`, `git revert HEAD`, `git push -u origin undo-hotfix`, `gh pr create --fill`, `gh pr checks --watch`, `gh pr merge --squash --delete-branch`. Then `gh run watch`, `gh run approve`, and `gh run watch` again."
    ],
    solution: ["git pull", "git log --oneline -3", "curl -s https://catshop-prod.pawku.example/api/toys", "pawku login --token $(cat ~/pawku-token.txt)", "pawku releases --app catshop-prod", "pawku rollback --app catshop-prod", "curl -s https://catshop-prod.pawku.example/api/toys", "git show --stat HEAD", "git switch -c undo-hotfix", "git revert HEAD", "git push -u origin undo-hotfix", "gh pr create --fill", "gh pr checks --watch", "gh pr merge --squash --delete-branch", "gh run watch", "gh run approve", "gh run watch", "curl -s https://catshop-prod.pawku.example/api/toys", { answer: "it makes the step always succeed, hiding test failures" }],
    debrief: "Roll back first so customers are fine in a minute, then fix it properly. One `git revert` through a pull request undid every bad change, and the tests and the approval step work again. (In real teams, branch protection also stops anyone pushing straight to main.)"
  });

  /* ================= Stage 5: Self-hosting ================= */
  // remember when each server last booted, so a review can ask you to prove something survives a reboot
  { const rb0 = Sim.reboot; Sim.reboot = (w, h) => { const r = rb0(w, h); (w.flags.booted = w.flags.booted || {})[h.name] = w.tick; return r; }; }
  const vpsCtrs = w => { const h = w.hosts.vps1; return h && h.docker ? Object.values(h.docker.ctrs).filter(c => c.project === "catshop") : []; };
  const backupsOk = t => /COPY public\.orders/.test(t || "");
  review({
    id: "rv5", stage: 5, icon: "R5", title: "The shop didn't come back after a restart", xp: 200, par: 25,
    ticket: { id: "INC-2160", sev: "P1", from: "Nimbus status page + uptime monitor", via: "email", title: "catshop.example is down since the provider restarted the server" },
    story: "Last night the hosting company (Nimbus) restarted vps1 to install updates. Since then, `https://catshop.example` shows an error page: Caddy (the web server in front) is running, but the shop is not. While you fix it, your boss asks: \"If vps1 broke today, how much data would we lose?\" There are no backups at all. Bring the shop back, make sure the next restart causes no problems, and make one database backup that is kept on your laptop, away from the server.",
    env: [["Server", "vps1 (203.0.113.30)"], ["How to log in", "`ssh deploy@vps1`"], ["Setup", "`/srv/catshop/compose.yaml` (caddy, web, db)"], ["Hosting company", "`nimbus reboot vps1` [sim] restarts the server"]],
    setup(w) {
      E.home(w); E.vpsStack(w);
      const h = w.hosts.vps1;
      if (!w.flags.rv5Broken) {
        const t = FS.read(h, "/srv/catshop/compose.yaml") || "";
        FS.write(h, "/srv/catshop/compose.yaml", t.replace(/(\n  web:\n(?:    .*\n|      .*\n)*?)    restart: unless-stopped\n/, "$1"), { o: "deploy" });
        const x = Sim.ctx(w, { host: "vps1", user: "deploy", cwd: "/srv/catshop", env: { HOME: "/home/deploy" } }); Sim.docker.compose(x, ["up", "-d"]);
        Sim.reboot(w, h); w.flags.rv5Broken = w.tick; w.hosts.laptop.dnsCache = {};
      }
      return "From your laptop: `curl -s https://catshop.example/health`. Then `ssh deploy@vps1` and `cd /srv/catshop`.";
    },
    tasks: [
      { id: "up", m: "s5-vps", text: "`https://catshop.example` works again from the internet", check: (w, H) => H.req("laptop", "https://catshop.example/health").status === 200 },
      { id: "reboot", m: "s5-vps", text: "Every container starts again by itself after a restart. Prove it with a real restart of vps1.", check: (w, H) => { const cs = vpsCtrs(w).filter(c => c.state === "running"); return cs.length >= 3 && cs.every(c => c.restart === "always" || c.restart === "unless-stopped") && ((w.flags.booted || {}).vps1 ?? -1) > H.t0 && H.req("laptop", "https://catshop.example/health").status === 200; } },
      { id: "offsite", m: "s5-backup", text: "You made a database backup with `pg_dump` on vps1, and copied it to your laptop", check: (w, H) => Object.keys(w.hosts.laptop.fs).some(k => { const n = w.hosts.laptop.fs[k]; return k.startsWith("/home/dev/") && /\.sql(\.gz)?$/.test(k) && backupsOk(n.c) && (n.mt || 0) >= SIM_BASE + H.t0 * SIM_TICK_MS; }) }
    ],
    quiz: { q: "Which Docker restart setting starts a container again after a restart, but leaves it off if you stopped it yourself?", a: /^unless-stopped$/i, why: "`unless-stopped` starts the container again after a crash or a server restart, but leaves it off if you stopped it on purpose with `docker stop`. `always` would start even a container you stopped on purpose. `no` (the default) never starts it again." },
    hints: [
      "On vps1, `cd /srv/catshop` and `docker compose ps -a`: one container didn't start again after the restart. `cat compose.yaml` and compare the services: one is missing a line the others have.",
      "Add `restart: unless-stopped` to the service that doesn't have it, then run `docker compose up -d`. From your laptop, `nimbus reboot vps1`, wait a little (`sleep 20`), and check the site again.",
      "For the backup, on vps1: `mkdir -p ~/backups`, then `cd /srv/catshop && docker compose exec -T db pg_dump -U catshop catshop > ~/backups/catshop.sql`. Then, from your laptop: `scp deploy@vps1:backups/catshop.sql ~/`."
    ],
    solution: ["curl -s https://catshop.example/health", "ssh deploy@vps1", "cd /srv/catshop", "docker compose ps -a", "grep -n restart compose.yaml", "nano compose.yaml", { edit: "/srv/catshop/compose.yaml", text: VPS_COMPOSE }, "grep -n restart compose.yaml", "docker compose up -d", "docker compose ps", "exit", "nimbus reboot vps1", "sleep 20", "curl -s https://catshop.example/health", "ssh deploy@vps1", "mkdir -p ~/backups", "cd /srv/catshop", "docker compose exec -T db pg_dump -U catshop catshop > ~/backups/catshop.sql", "ls -l ~/backups", "head -3 ~/backups/catshop.sql", "exit", "scp deploy@vps1:backups/catshop.sql ~/catshop-nightly.sql", { answer: "unless-stopped" }],
    debrief: "Restarts and accidents show you what you never tested. A restart setting and one real restart test take two minutes. A backup only helps if it is kept somewhere else, and the next step is practising a restore."
  });

  /* ================= Stage 6: Infrastructure as Code ================= */
  const DOCS = "/home/dev/infra/docs";
  const DOCS_TF_OLD = "provider \"aws\" {\n  region = \"eu-central-1\"\n}\n\nresource \"aws_security_group\" \"web\" {\n  name = \"docs-web\"\n\n  ingress {\n    from_port   = 80\n    to_port     = 80\n    protocol    = \"tcp\"\n    cidr_blocks = [\"0.0.0.0/0\"]\n  }\n\n  egress {\n    from_port   = 0\n    to_port     = 0\n    protocol    = \"-1\"\n    cidr_blocks = [\"0.0.0.0/0\"]\n  }\n}\n\nresource \"aws_instance\" \"web\" {\n  ami                    = \"ami-0ubuntu2404\"\n  instance_type          = \"t3.micro\"\n  vpc_security_group_ids = [aws_security_group.web.id]\n\n  tags = {\n    Name        = \"docs-staging\"\n    Environment = \"staging\"\n  }\n}\n\noutput \"public_ip\" {\n  value = aws_instance.web.public_ip\n}\n";
  // the teammate's refactor: variables used but never declared, and no backend yet
  const DOCS_TF_NEW = DOCS_TF_OLD.replace("  instance_type          = \"t3.micro\"", "  instance_type          = var.instance_type").replace("    Name        = \"docs-staging\"\n    Environment = \"staging\"", "    Name        = \"docs-${var.environment}\"\n    Environment = var.environment");
  const docsSg = w => Object.values((w.aws || {}).sgs || {}).find(g => g.name === "docs-web");
  review({
    id: "rv6", stage: 6, icon: "R6", title: "Broken Terraform and a change made by hand", xp: 210, par: 25,
    ticket: { id: "OPS-881", sev: "P3", from: "Security review + Kai's handover note", via: "Jira", title: "docs-staging: SSH is open to everyone, and the Terraform code is broken" },
    story: "Terraform manages the docs website's test server. The code is in `~/infra/docs`. Kai started changing the code to use variables, then went on holiday halfway through. Now `terraform validate` fails. Also, last week someone opened SSH (port 22) to the whole internet by clicking in the AWS website, not in the code. Finish Kai's change, and make the code and the real cloud match again, without deleting and recreating the server.",
    env: [["Code", "`~/infra/docs`"], ["AWS", "your laptop has admin access to a practice account [sim]"]],
    setup(w) {
      E.awsHome(w, DOCS); const lap = w.hosts.laptop, A = w.aws;
      if (!A.buckets["catshop-tfstate"]) A.buckets["catshop-tfstate"] = { name: "catshop-tfstate", objects: {}, versioning: true, created: w.tick };
      if (!A.tables["terraform-locks"]) A.tables["terraform-locks"] = { name: "terraform-locks", hash_key: "LockID", items: {} };
      if (!w.flags.rv6Inst) {
        FS.write(lap, DOCS + "/main.tf", DOCS_TF_OLD, { o: "dev" });
        const fr = { host: "laptop", user: "dev", cwd: DOCS, env: { HOME: "/home/dev", USER: "dev" } };
        const run = line => { const x = Sim.ctx(w, fr, { user: "dev" }); try { Sim.runList(x, Sim.parseLine(line)); } catch (e) { /* setup */ } w.pending = null; };
        run("terraform init"); run("terraform apply -auto-approve");
        const sg = docsSg(w); const inst = Object.values(A.instances).find(i => i.tags.Name === "docs-staging");
        if (sg) run(`aws ec2 authorize-security-group-ingress --group-id ${sg.id} --protocol tcp --port 22 --cidr 0.0.0.0/0`);
        FS.write(lap, DOCS + "/main.tf", DOCS_TF_NEW, { o: "dev" });
        FS.write(lap, DOCS + "/NOTES.md", "# docs infra\n\n- [x] use variables for environment and instance type\n- [ ] declare them (variables.tf) + terraform.tfvars  <- I stopped here\n\n-- Kai\n", { o: "dev" });
        w.flags.rv6Inst = inst ? inst.id : "none";
      }
      E.cd(w, DOCS);
      return "You're in `~/infra/docs`. Start with `cat NOTES.md` and `terraform validate`.";
    },
    tasks: [
      { id: "valid", m: "s6-state", text: "The code passes `terraform validate`: `environment` and `instance_type` are declared in `variables.tf`, and `terraform.tfvars` sets the environment", check: (w, H) => { const lap = w.hosts.laptop; return /variable\s+"environment"/.test(FS.read(lap, DOCS + "/variables.tf") || "") && /variable\s+"instance_type"/.test(FS.read(lap, DOCS + "/variables.tf") || "") && /environment\s*=\s*"staging"/.test(FS.read(lap, DOCS + "/terraform.tfvars") || "") && H.out(/^terraform validate/, /Success/); } },
      { id: "ssh", m: "s6-state", text: "Port 22 is closed again on `docs-web`, and it is still the same server (nothing was deleted and recreated)", check: w => { const sg = docsSg(w); const inst = w.aws && w.aws.instances[w.flags.rv6Inst]; return !!sg && !sg.ingress.some(r => r.from_port <= 22 && r.to_port >= 22) && sg.ingress.some(r => r.from_port <= 80 && r.to_port >= 80) && !!inst && inst.state !== "terminated"; } },
      { id: "clean", m: "s6-tf101", text: "`terraform plan` says there is nothing to change: the code, the state and the cloud match", check: (w, H) => { const L = H.logs().filter(l => /^terraform plan/.test(l.cmd)); const last = L[L.length - 1]; return !!last && /No changes/.test(last.out) && !!docsSg(w) && !docsSg(w).ingress.some(r => r.from_port <= 22 && r.to_port >= 22); } }
    ],
    quiz: { q: "Which file has everything Terraform knows about your real resources? (It can contain secrets, so it never goes in git.)", a: /^(terraform\.)?tfstate$|^terraform\.tfstate$/i, why: "`terraform.tfstate` connects your code to the real resources and stores their details, sometimes including passwords. That's why teams keep it in a safe, shared, locked place like S3 with a DynamoDB lock table, not on laptops or in git." },
    hints: [
      "`terraform validate` tells you which variables are missing. Create `variables.tf` with `variable \"environment\"` and `variable \"instance_type\"` (default `t3.micro`), and `terraform.tfvars` with `environment = \"staging\"`.",
      "`terraform plan` shows what Terraform wants to change. It should say \"update in-place\" for the security group (removing the port 22 rule that was added by hand). If it says \"must be replaced\" for the server, stop and check your variables.",
      "`terraform apply` sets the security group back to what the code says. Run `terraform plan` again: \"No changes\" means the code and the cloud match."
    ],
    solution: ["cat NOTES.md", "terraform validate", "nano variables.tf", { edit: DOCS + "/variables.tf", text: "variable \"environment\" {\n  description = \"Which environment this is\"\n  type        = string\n}\n\nvariable \"instance_type\" {\n  type    = string\n  default = \"t3.micro\"\n}\n" }, "nano terraform.tfvars", { edit: DOCS + "/terraform.tfvars", text: "environment = \"staging\"\n" }, "terraform validate", "terraform plan", "terraform apply -auto-approve", "terraform plan", { answer: "terraform.tfstate" }],
    debrief: "Changes made by hand (\"drift\") and half-finished code are the two most common ways Terraform projects go wrong. The safe routine is always: validate, plan, read the plan, apply, then plan again until it says No changes."
  });

  /* ================= Stage 7: Cloud load balancing ================= */
  const SLB = "/home/dev/infra/shop-lb";
  const SLB_GOOD = Sim.TF.TF_LB.replace(/catshop-lb/g, "shop-lb").replace(/catshop-app/g, "shop-app");
  const SLB_TF = SLB_GOOD.replace('path                = "/health"', 'path                = "/healthcheck"').replace("    security_groups = [aws_security_group.lb.id]", "    cidr_blocks = [\"0.0.0.0/0\"]");
  const slbTg = w => Object.values((w.aws || {}).tgs || {}).find(t => t.name === "shop-app");
  const slbAppSg = w => Object.values((w.aws || {}).sgs || {}).find(g => g.name === "shop-app");
  const slbLb = w => Object.values((w.aws || {}).lbs || {}).find(l => l.name === "shop-lb");
  const slbTargets = w => { const tg = slbTg(w); return tg ? Object.values(w.aws.attachments).filter(t => t.target_group_arn === tg.arn) : []; };
  review({
    id: "rv7", stage: 7, icon: "R7", title: "One in three requests fails", xp: 210, par: 25,
    ticket: { id: "INC-2188", sev: "P2", from: "CloudWatch alarm + customer emails", via: "#incidents", title: "shop-lb: all 3 servers marked unhealthy, and some requests fail with 502" },
    story: "CatShop runs on three app servers behind a load balancer (it spreads visitors across the servers). Everything is built by Terraform in `~/infra/shop-lb`. After yesterday's \"tidy-up\", the alarm says all three servers are unhealthy. Strangely, the site mostly works, but about one request in three fails with error 502. A security scan also says port 3000 on the app servers is open to the whole internet. Find out what is wrong and fix it in the Terraform code.",
    env: [["Code", "`~/infra/shop-lb` (Terraform)"], ["Load balancer address", "`terraform output -raw lb_dns`"], ["Server health", "`aws elbv2 describe-target-health --target-group-arn $(terraform output -raw target_group_arn)`"]],
    setup(w) {
      E.awsHome(w, SLB); const lap = w.hosts.laptop, A = w.aws;
      if (!w.flags.rv7Bad) {
        FS.write(lap, SLB + "/main.tf", SLB_TF, { o: "dev" });
        const fr = { host: "laptop", user: "dev", cwd: SLB, env: { HOME: "/home/dev", USER: "dev" } };
        const run = line => { const x = Sim.ctx(w, fr, { user: "dev" }); try { Sim.runList(x, Sim.parseLine(line)); } catch (e) { /* setup */ } w.pending = null; };
        run("terraform init"); run("terraform apply -auto-approve");
        // one server's app crashed during the night
        const ts = slbTargets(w); const bad = ts[1] && AWS.instHost(w, ts[1].target_id);
        if (bad) { bad.procs = bad.procs.filter(p => !(p.app || /node|catshop/.test(p.cmd || ""))); Object.values(bad.units || {}).forEach(u => { if (/catshop/.test(u.name || "")) u.active = "failed"; }); for (const n of Object.keys(bad.units || {})) if (/catshop/.test(n)) { Sim.systemd.stop(w, bad, n); bad.units[n].enabled = false; } }
        w.flags.rv7Bad = ts[1] ? ts[1].target_id : "none";
        Sim.tick(w, 12);
      }
      E.cd(w, SLB);
      return "You're in `~/infra/shop-lb`. Try `for i in $(seq 1 6); do curl -s -o /dev/null -w '%{http_code}\\n' http://$(terraform output -raw lb_dns)/; done`.";
    },
    tasks: [
      { id: "hc", m: "s7-alb", text: "The health check asks the app for a page the app really has", check: w => { const tg = slbTg(w); return !!tg && /^\/health(z)?$/.test((tg.health_check || {}).path || ""); } },
      { id: "noerr", m: "s7-alb", text: "Every request through the load balancer works (no more 502 errors)", check: (w, H) => { const lb = slbLb(w); if (!lb) return false; for (let i = 0; i < 6; i++) if (H.req("laptop", `http://${lb.dns_name}/health`).status !== 200) return false; return true; } },
      { id: "sg", m: "s7-alb", text: "Port 3000 on the app servers only accepts traffic from the load balancer, not from the internet", check: w => { const g = slbAppSg(w); return !!g && !g.ingress.some(r => (r.cidr_blocks || []).includes("0.0.0.0/0") && r.from_port <= 3000 && r.to_port >= 3000) && g.ingress.some(r => (r.security_groups || []).length && r.from_port <= 3000 && r.to_port >= 3000); } }
    ],
    quiz: { q: "When all the servers behind a load balancer are unhealthy, what does it do with requests?", a: /all|fail(s|ing)?[- ]open|every target|anyway|still sends/i, why: "It sends them to all the servers anyway (this is called \"failing open\"), because some answer is better than none. That's why the site mostly worked with a wrong health check, and why the one truly broken server still got a third of the visitors." },
    hints: [
      "`aws elbv2 describe-target-health --target-group-arn $(terraform output -raw target_group_arn)` shows each server's health. Look at the `health_check` block in `main.tf`: which page does it ask for? The app's health page is `/health`.",
      "Fix the `path` in the `health_check` block and run `terraform apply`. Wait a little (`sleep 24`) and check the health again: two servers become healthy. The third stays unhealthy because its app really is broken, so the load balancer stops sending visitors to it, and the errors stop.",
      "For port 3000: in the `shop-app` security group in `main.tf`, use `security_groups = [aws_security_group.lb.id]` instead of `cidr_blocks = [\"0.0.0.0/0\"]`. Run `terraform apply`, then curl the load balancer a few times."
    ],
    solution: ["for i in $(seq 1 6); do curl -s -o /dev/null -w '%{http_code}\\n' http://$(terraform output -raw lb_dns)/; done", "aws elbv2 describe-target-health --target-group-arn $(terraform output -raw target_group_arn)", "grep -n -A3 health_check main.tf", "curl -s http://$(terraform output -raw lb_dns)/health", "nano main.tf", { edit: SLB + "/main.tf", text: SLB_GOOD }, "terraform plan", "terraform apply -auto-approve", "sleep 24", "aws elbv2 describe-target-health --target-group-arn $(terraform output -raw target_group_arn)", "for i in $(seq 1 6); do curl -s -o /dev/null -w '%{http_code}\\n' http://$(terraform output -raw lb_dns)/; done", { answer: "it fails open and sends traffic to all targets" }],
    debrief: "A wrong health check is worse than none, because it hides the one server that is really broken. With the right health check, the load balancer stops sending visitors to a broken server by itself. And app servers should only accept traffic from the load balancer, not the whole internet."
  });

  /* ================= Stage 8: Kubernetes ================= */
  const KR = "/home/dev/k8s-review/store.yaml";
  const STORE = "apiVersion: v1\nkind: Namespace\nmetadata:\n  name: store\n---\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\n  namespace: store\nspec:\n  replicas: 2\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n        - name: shop\n          image: catshop/shop:2.1.0\n          ports:\n            - containerPort: 3000\n          resources:\n            requests:\n              memory: 96Mi\n            limits:\n              memory: 128Mi\n---\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\n  namespace: store\nspec:\n  selector:\n    app: shop-web\n  ports:\n    - port: 80\n      targetPort: 3000\n";
  const STORE_FIXED = STORE.replace("image: catshop/shop:2.1.0", "image: catshop/shop:2.1").replace("            requests:\n              memory: 96Mi\n            limits:\n              memory: 128Mi", "            requests:\n              cpu: 100m\n              memory: 192Mi\n            limits:\n              memory: 256Mi").replace("app: shop-web", "app: shop");
  const kc = w => w.k8s && w.k8s.clusters.catshop;
  const storePods = c => c ? K.list(c, "Pod", "store").filter(p => K.match({ app: "shop" }, p.metadata.labels) && !p.deleting) : [];
  review({
    id: "rv8", stage: 8, icon: "R8", title: "Fix the shop before the TV advert", xp: 230, par: 30,
    ticket: { id: "INC-2214", sev: "P1", from: "Head of marketing", via: "#launch", title: "The new shop in namespace `store` isn't working, and the TV advert is at 20:00" },
    story: "The team moved the new online shop into its own area (namespace) called `store`, in the `catshop` Kubernetes cluster. The settings file (manifest) is `~/k8s-review/store.yaml`. Nothing works: the pods have problems, and the Service doesn't send traffic anywhere. Also, a TV advert tonight will bring lots of visitors, and nobody set up autoscaling. Make the shop work, and set it up to grow from 2 to 6 pods when CPU use reaches 70%. Tip: fix the manifest file, then `kubectl apply -f store.yaml`.",
    env: [["Cluster", "kind `catshop` (context `kind-catshop`)"], ["Namespace", "`store`"], ["Manifests", "`~/k8s-review/store.yaml`"], ["Image in the cluster", "`catshop/shop:2.1`"]],
    setup(w) {
      const c = E.kind(w);
      c.images[Sim.docker.normRef("catshop/shop:2.1")] = { base: "node:22-alpine", kind: null, app: { name: "shop", version: "2.1", memMb: 170 }, files: {}, env: {}, user: "node", tools: ["sh", "wget"], cmd: ["node", "server.js"], expose: [3000] };
      if (!K.get(c, "Namespace", "", "store")) {
        FS.write(w.hosts.laptop, KR, STORE, { o: "dev" });
        for (const d of Parse.yaml(STORE).docs) if (d) K.applyObj(w, c, d, d.metadata.namespace || "default");
        Sim.tick(w, 10);
      }
      E.cd(w, "/home/dev/k8s-review");
      return "Start with `kubectl get all -n store`. The manifests are in `~/k8s-review/store.yaml`.";
    },
    tasks: [
      { id: "pods", m: "s8-resources", text: "Both `shop` pods are Running and Ready, and they keep running (no more restarts)", check: w => { const c = kc(w), d = c && K.get(c, "Deployment", "store", "shop"); const ps = storePods(c); return !!d && ps.length >= 2 && ps.every(p => K.ready(p) && K.res(p).limMem >= 200 && w.tick - (p.status.started ?? w.tick) >= 6); } },
      { id: "svc", m: "s8-svcdebug", text: "The `shop` Service is connected to the pods, and `http://shop.store/health` works from inside the cluster", check: (w, H) => { const c = kc(w), ep = c && K.get(c, "Endpoints", "store", "shop"); return !!(ep && ep.subsets && ep.subsets[0] && ep.subsets[0].addresses.length) && H.logs().some(l => /kubectl\s+(exec|run)\b/.test(l.cmd) && /shop\.store\b/.test(l.cmd) && /"status":"ok"/.test(l.out)); } },
      { id: "hpa", m: "s8-hpa", text: "An autoscaler keeps `shop` between 2 and 6 pods at 70% CPU, and it can read the CPU numbers (not `<unknown>`)", check: w => { const c = kc(w), h = c && K.get(c, "HorizontalPodAutoscaler", "store", "shop"); return !!h && h.spec.scaleTargetRef.name === "shop" && (h.spec.minReplicas ?? 1) === 2 && h.spec.maxReplicas === 6 && K.hpaTarget(h) === 70 && !!c.metrics && h.status && h.status.util != null; } },
    ],
    quiz: { q: "Which `kubectl logs` option shows the output of the container that crashed, from before it restarted?", a: /^(--previous|-p)$/, why: "`kubectl logs <pod> --previous` (or `-p`) shows the last container that stopped. Without it, you only see the new container, which usually hasn't failed yet." },
    hints: [
      "Check one layer at a time: `kubectl get pods -n store` (status), `kubectl describe pod -n store <pod>` (events and the last state), then the Service: compare `kubectl get endpoints shop -n store` with `kubectl get pods -n store --show-labels`.",
      "The image tag in the file doesn't exist (ImagePullBackOff). The right one is `catshop/shop:2.1`. When that's fixed, the pods get killed for using too much memory (OOMKilled). The app needs about 170Mi, so set `requests.memory: 192Mi` and `limits.memory: 256Mi`. The Service looks for `app: shop-web`, but the pods are labelled `app: shop`.",
      "The autoscaler measures CPU compared to the CPU request, so add `requests.cpu: 100m`. Install metrics-server (`kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml`), then run `kubectl autoscale deployment shop -n store --cpu-percent=70 --min=2 --max=6`. Test the Service with `kubectl exec -n store deploy/shop -- wget -qO- http://shop.store/health`."
    ],
    solution: ["kubectl get all -n store", { run: w => `kubectl describe pod -n store ${(storePods(kc(w))[0] || { metadata: { name: "shop" } }).metadata.name}` }, "kubectl get endpoints shop -n store", "kubectl get pods -n store --show-labels", "nano store.yaml", { edit: KR, text: STORE_FIXED }, "kubectl apply -f store.yaml", "sleep 30", "kubectl get pods -n store", "kubectl get endpoints shop -n store", "kubectl exec -n store deploy/shop -- wget -qO- http://shop.store/health", "kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml", "kubectl autoscale deployment shop -n store --cpu-percent=70 --min=2 --max=6", "sleep 40", "kubectl get hpa -n store", { answer: "--previous" }],
    debrief: "Three common problems happened at once: an image tag that doesn't exist (ImagePullBackOff), a memory limit smaller than the app needs (OOMKilled), and a Service looking for the wrong label (no endpoints). Fixing the YAML file, not just the running cluster, stops the next deploy from bringing them all back."
  });

  /* ================= Stage 9: Observability ================= */
  const ALERTS_BROKEN = ALERTS.replace(/http_requests_total/g, "http_request_total").replace("for: 30s", "for: 30m");
  const obsCtr = (w, svc) => Object.values(w.hosts.laptop.docker ? w.hosts.laptop.docker.ctrs : {}).find(c => c.project === "catshop" && c.svc === svc && c.state === "running");
  review({
    id: "rv9", stage: 9, icon: "R9", title: "The alert that never came", xp: 220, par: 25,
    ticket: { id: "PM-0412", sev: "P2", from: "Postmortem action item", via: "Confluence", title: "The database was down for 22 minutes last night, and nobody got an alert" },
    story: "Last night CatShop's database stopped for 22 minutes. Customers noticed. The person on call didn't, because no alert (page) arrived. But an alert called `HighErrorRate` is set up in `~/catshop/monitoring/alerts.yml`, and Alertmanager is running. Find out why the alert stayed quiet and fix it. Then prove it works with a practice drill: stop the database on purpose, get the alert, and find the failed requests in the logs. Start the database again at the end.",
    env: [["Setup", "`~/catshop` (Compose: web, db, prometheus, alertmanager, loki, promtail)"], ["Alert rules", "`~/catshop/monitoring/alerts.yml`"], ["Tools", "`promtool`, `amtool`, `logcli`, `hey`"], ["Alerts", "alerts (pages) appear in the terminal"]],
    setup(w) {
      E.monitoring(w, { n: 2 }); const lap = w.hosts.laptop;
      if (!w.flags.rv9Broken) {
        FS.write(lap, MONDIR + "/alerts.yml", ALERTS_BROKEN, { o: "dev" }); FS.write(lap, MONDIR + "/prometheus.yml", PROM3, { o: "dev" }); FS.write(lap, MONDIR + "/alertmanager.yml", AM, { o: "dev" }); FS.write(lap, REPO + "/compose.yaml", COMPOSE_ALL, { o: "dev" });
        const x = Sim.ctx(w, { host: "laptop", user: "dev", cwd: REPO, env: { HOME: "/home/dev" } }); Sim.docker.compose(x, ["up", "-d"]); Sim.docker.compose(x, ["restart", "prometheus"]);
        for (let i = 0; i < 4; i++) Sim.tick(w, 1);
        // silences left over from earlier practice would hide the page: this review is about the rule itself
        const am = obsCtr(w, "alertmanager"); if (am && am.obs) am.obs.am.silences.forEach(x => { x.until = Math.min(x.until, w.tick); });
        w.flags.rv9Broken = w.tick;
      }
      E.cd(w, REPO);
      return "You're in `~/catshop`. Start with `cat monitoring/alerts.yml` and ask Prometheus what it thinks: `promtool query instant http://localhost:9090 'up'`.";
    },
    tasks: [
      { id: "rule", m: "s9-alerts", text: "Prometheus has a `HighErrorRate` rule that uses metric names that really exist, and it alerts within a minute", check: w => { const c = obsCtr(w, "prometheus"); const r = c && c.obs && c.obs.rules.find(q => q.alert === "HighErrorRate"); return !!r && /http_requests_total/.test(r.expr || "") && !/http_request_total/.test(r.expr || "") && (r.forTicks ?? 0) <= 30; } },
      { id: "paged", m: "s9-alerts", text: "Drill: with the database stopped and requests coming in, `HighErrorRate` sends an alert to the on-call person (you)", check: (w, H) => (w.pager || []).some(p => p.name === "HighErrorRate" && p.status === "firing" && p.t >= H.t0) },
      { id: "logs", m: "s9-logs", text: "During the drill, you found the failed requests in Loki (status 500 or higher)", check: (w, H) => H.logs().some(l => /logcli\s+query/.test(l.cmd) && /"status":5\d\d|status=5\d\d/.test(l.out)) },
    ],
    quiz: { q: "In an alert rule, what does `for: 30s` mean?", a: /true|hold|met|pending|before (it )?fir|keep|last|continu|wait/i, why: "The problem must last for 30 seconds before the alert is sent (meanwhile the alert is \"pending\"). This ignores very short blips. With `for: 30m`, a 22-minute outage could never send an alert." },
    hints: [
      "Read the rule: `cat monitoring/alerts.yml`. Ask Prometheus about its query: `promtool query instant http://localhost:9090 '<query>'`. An empty result means the metric name is wrong. Compare it with `curl -s localhost:8080/metrics`. Also look at `for:`: how long must the problem last before an alert is sent?",
      "Fix the metric name (`http_requests_total`, with an s) and set `for: 30s` in `monitoring/alerts.yml`. Check it with `promtool check rules monitoring/alerts.yml`, then `docker compose restart prometheus` so it reads the file.",
      "Drill: `docker compose stop db`, then `hey -n 1000 -c 50 http://localhost:8080/api/orders`, and wait about 30 seconds (`sleep 30`). The alert appears in the terminal. Find the failed requests: `logcli query '{service=\"web\"} | json | status >= 500' --limit 5`. Then `docker compose start db`."
    ],
    solution: ["cat monitoring/alerts.yml", "promtool query instant http://localhost:9090 'sum(rate(http_request_total[1m]))'", "curl -s localhost:8080/metrics | grep http_requests_total | head -3", "nano monitoring/alerts.yml", { edit: MONDIR + "/alerts.yml", text: ALERTS }, "promtool check rules monitoring/alerts.yml", "docker compose restart prometheus", "hey -n 200 http://localhost:8080/api/toys", "docker compose stop db", "hey -n 1000 -c 50 http://localhost:8080/api/orders", "sleep 30", "amtool alert query", "logcli query '{service=\"web\"} | json | status >= 500' --limit 5", "docker compose start db", "hey -n 1000 http://localhost:8080/api/toys", "sleep 60", "amtool alert query", { answer: "the condition must stay true for 30 seconds before the alert fires" }],
    debrief: "An alert you have never seen work is only a guess. A typo in a metric name fails silently (the query just returns nothing), and a `for:` longer than a normal outage means the alert can never fire. Practice drills find these problems before customers do."
  });

  /* ================= Stage 10: Cloud depth (AWS) ================= */
  const RB_OLD = "AKIA3OLDREPORTBOT001", RB_NEW = "AKIA3NEWREPORTBOT002";
  const RB_POLICY = '{\n  "Version": "2012-10-17",\n  "Statement": [\n    {\n      "Effect": "Allow",\n      "Action": "s3:GetObject",\n      "Resource": "arn:aws:s3:::catshop-reports/*"\n    },\n    {\n      "Effect": "Allow",\n      "Action": "s3:ListBucket",\n      "Resource": "arn:aws:s3:::catshop-reports"\n    }\n  ]\n}\n';
  const sgNamed = (w, n) => Object.values((w.aws || {}).sgs || {}).find(g => g.name === n);
  const openTo = (g, port) => !!g && g.ingress.some(r => r.from_port <= port && r.to_port >= port && (r.cidr_blocks || []).includes("0.0.0.0/0"));
  review({
    id: "rv10", stage: 10, icon: "R10", title: "Two security problems from an audit", xp: 230, par: 25,
    ticket: { id: "SEC-117", sev: "P2", from: "External security audit", via: "PDF report", title: "Audit problems 3 and 7: a user with too much access, and a database open to the internet" },
    story: "Outside security experts checked the AWS account (an audit) and found two problems. **Problem 1:** the IAM user `report-bot` only needs to read files from the `catshop-reports` bucket, but it has `AmazonS3FullAccess`, so it could delete every bucket. It also has an access key nobody has used for ten months. **Problem 2:** the security group (firewall) `reports-db-sg` of the server `reports-db` lets anyone on the internet reach Postgres (port 5432) and SSH (port 22). Only the reporting app (security group `reports-app-sg`) should reach Postgres. Fix both problems.",
    env: [["Work in", "`~/infra/audit`"], ["IAM user", "`report-bot`"], ["Bucket", "`catshop-reports`"], ["Security groups", "`reports-db-sg`, `reports-app-sg`"]],
    setup(w) {
      E.awsHome(w, "/home/dev/infra/audit"); const A = AWS.ensure(w);
      if (!A.iam.users["report-bot"]) {
        A.iam.users["report-bot"] = { name: "report-bot", policies: ["arn:aws:iam::aws:policy/AmazonS3FullAccess"], created: -20000000, keys: [{ id: RB_OLD, secret: "oldReportBotSecret/kEy+1", status: "Active", created: -19000000, lastUsed: -13000000, lastService: "s3" }, { id: RB_NEW, secret: "newReportBotSecret/kEy+2", status: "Active", created: -900000, lastUsed: w.tick - 300, lastService: "s3" }] };
        if (!A.buckets["catshop-reports"]) A.buckets["catshop-reports"] = { name: "catshop-reports", objects: { "2026/11/sales.csv": { body: "month,orders\n2026-11,1042\n", size: 26 } }, versioning: false, created: w.tick };
        const mk = (name, rules) => { const id = AWS.id(w, "sg"); return (A.sgs[id] = { id, name, vpc_id: "vpc-0default", ingress: rules.map(TF.normRule), egress: [TF.normRule({ protocol: "-1", cidr_blocks: ["0.0.0.0/0"] })] }); };
        const app = sgNamed(w, "reports-app-sg") || mk("reports-app-sg", [{ from_port: 443, to_port: 443, cidr_blocks: ["0.0.0.0/0"] }]);
        const db = sgNamed(w, "reports-db-sg") || mk("reports-db-sg", [{ from_port: 5432, to_port: 5432, cidr_blocks: ["0.0.0.0/0"] }, { from_port: 22, to_port: 22, cidr_blocks: ["0.0.0.0/0"] }]);
        if (!A.keypairs.laptop) A.keypairs.laptop = { key_name: "laptop", public_key: E.devKey(w) };
        AWS.launch(w, { ami: "ami-0catshop", tags: { Name: "reports-app" }, key_name: "laptop", vpc_security_group_ids: [app.id] });
        const i = AWS.launch(w, { ami: "ami-0ubuntu2404", tags: { Name: "reports-db" }, key_name: "laptop", vpc_security_group_ids: [db.id] });
        Sim.spawn(w, w.hosts[i.host], { user: "postgres", cmd: "/usr/lib/postgresql/16/bin/postgres -D /var/lib/postgresql/16/main", kind: "pg", pg: { vol: { data: { users: { reports: "meow" }, dbs: { reports: { tables: {} } }, auth: "md5" } } }, listen: [{ port: 5432, addr: "0.0.0.0" }], mem: 3 });
      }
      E.cd(w, "/home/dev/infra/audit");
      return "You're in `~/infra/audit`. Start with `aws iam list-attached-user-policies --user-name report-bot` and `aws ec2 describe-security-groups`.";
    },
    tasks: [
      { id: "key", m: "s10-iam", text: "report-bot's old, unused access key is turned off and deleted; the key in use still exists", check: w => { const u = w.aws && w.aws.iam.users["report-bot"]; return !!u && !u.keys.some(k => k.id === RB_OLD) && u.keys.some(k => k.id === RB_NEW && k.status === "Active"); } },
      { id: "least", m: "s10-iam", text: "report-bot can only read `catshop-reports`: it uses your own policy instead of AmazonS3FullAccess", check: (w, H) => { const A = w.aws, u = A && A.iam.users["report-bot"]; if (!u || !u.policies.length) return false; const ok = u.policies.every(p => { const d = (A.iam.policies[p] || {}).doc; const j = JSON.stringify(d || {}); return !!d && !(A.iam.policies[p] || {}).aws && /catshop-reports/.test(j) && !/"(s3:)?\*"/.test(j) && !/s3:(Delete|Put)/.test(j); }); return ok; } },
      { id: "pg", m: "s10-vpc", text: "On reports-db, Postgres only accepts connections from `reports-app-sg`, and SSH (port 22) is closed to the internet", check: w => { const db = sgNamed(w, "reports-db-sg"), app = sgNamed(w, "reports-app-sg"); return !!db && !!app && !openTo(db, 5432) && !openTo(db, 22) && db.ingress.some(r => r.from_port <= 5432 && r.to_port >= 5432 && (r.security_groups || []).includes(app.id)); } },
    ],
    quiz: { q: "In AWS IAM, if one policy allows an action and another policy clearly denies it, which one wins?", a: /deny/i, why: "A clear (explicit) Deny always wins. Otherwise you need a clear Allow, and anything not allowed is denied by default. The policy simulator shows this as `allowed`, `implicitDeny` or `explicitDeny`." },
    hints: [
      "Problem 1: `aws iam list-access-keys --user-name report-bot`, then `aws iam get-access-key-last-used --access-key-id <id>` for each key. Turn off the old one (`aws iam update-access-key --user-name report-bot --access-key-id <id> --status Inactive`), then delete it (`aws iam delete-access-key ...`).",
      "Write a policy file that only allows `s3:GetObject` on `arn:aws:s3:::catshop-reports/*` (and `s3:ListBucket` on `arn:aws:s3:::catshop-reports`). Then `aws iam create-policy`, `aws iam attach-user-policy`, and `aws iam detach-user-policy` for `AmazonS3FullAccess`.",
      "Problem 2: `aws ec2 revoke-security-group-ingress --group-id <reports-db-sg id> --protocol tcp --port 5432 --cidr 0.0.0.0/0`, the same for port 22, then `aws ec2 authorize-security-group-ingress --group-id <reports-db-sg id> --protocol tcp --port 5432 --source-group <reports-app-sg id>`. `aws ec2 describe-security-groups` shows the ids."
    ],
    solution: ["cd ~/infra/audit", "aws iam list-attached-user-policies --user-name report-bot", "aws iam list-access-keys --user-name report-bot", `aws iam get-access-key-last-used --access-key-id ${RB_OLD}`, `aws iam get-access-key-last-used --access-key-id ${RB_NEW}`, `aws iam update-access-key --user-name report-bot --access-key-id ${RB_OLD} --status Inactive`, `aws iam delete-access-key --user-name report-bot --access-key-id ${RB_OLD}`, "nano reports-read.json", { edit: "/home/dev/infra/audit/reports-read.json", text: RB_POLICY }, "aws iam create-policy --policy-name catshop-reports-read --policy-document file://reports-read.json", "aws iam attach-user-policy --user-name report-bot --policy-arn arn:aws:iam::123456789012:policy/catshop-reports-read", "aws iam detach-user-policy --user-name report-bot --policy-arn arn:aws:iam::aws:policy/AmazonS3FullAccess", "aws iam simulate-principal-policy --policy-source-arn arn:aws:iam::123456789012:user/report-bot --action-names s3:GetObject s3:DeleteBucket --resource-arns arn:aws:s3:::catshop-reports/2026/11/sales.csv", "aws ec2 describe-security-groups --query 'SecurityGroups[].[GroupName,IpPermissions]'", `nc -zv -w 3 ${qIp("reports-db", "PublicIpAddress")} 5432`, `aws ec2 revoke-security-group-ingress --group-id ${qSg("reports-db-sg")} --protocol tcp --port 5432 --cidr 0.0.0.0/0`, `aws ec2 revoke-security-group-ingress --group-id ${qSg("reports-db-sg")} --protocol tcp --port 22 --cidr 0.0.0.0/0`, `aws ec2 authorize-security-group-ingress --group-id ${qSg("reports-db-sg")} --protocol tcp --port 5432 --source-group ${qSg("reports-app-sg")}`, `nc -zv -w 3 ${qIp("reports-db", "PublicIpAddress")} 5432`, { answer: "the explicit deny" }],
    debrief: "Give each user only the access it needs, and keep servers private unless they must be public. Then a leaked key or a scan of your server does little harm."
  });

  /* ---------- per-goal help: where to work, a hint, and the steps (shown one goal at a time) ---------- */
  const HL = "`for i in $(seq 1 6); do curl -s -o /dev/null -w '%{http_code}\\n' http://$(terraform output -raw lb_dns)/; done`";
  const TH = "aws elbv2 describe-target-health --target-group-arn $(terraform output -raw target_group_arn)";
  const DOCS_VARS = "variable \"environment\" {\n  description = \"Which environment this is\"\n  type        = string\n}\n\nvariable \"instance_type\" {\n  type    = string\n  default = \"t3.micro\"\n}\n";
  const SSHD_Q = "sudo sshd -T | grep -i -E 'permitrootlogin|passwordauthentication'";
  const HELP = {
    rv0: { where: "your laptop, in `~/pawprint`", quiz: "Error lines contain ERROR, and the page is the 4th word on the line: `grep ERROR logs/app.log | awk '{print $4}' | sort | uniq -c | sort -rn | head -3`. The top line is the answer.",
      cpu: ["`ps aux --sort=-%cpu | head -5` lists the busiest programs first. Stop the top one with `kill` and its PID (the number in the second column).", ["ps aux --sort=-%cpu | head -5", "pkill -f old-photos", "ps aux --sort=-%cpu | head -3"]],
      secret: ["`ls -l config` shows the permissions. `rw-r--r--` means everyone can read the file. `rw-------` means only the owner can.", ["ls -l config", "chmod 600 config/db.env", "ls -l config"]],
      script: ["Run `./count-errors.sh` and read the error. There are two problems: the file isn't executable, and the folder name inside it is wrong (`log` should be `logs`).", ["./count-errors.sh", "chmod +x count-errors.sh", "./count-errors.sh", "cat count-errors.sh", "nano count-errors.sh", { edit: P0_SCRIPT, text: P0_SCRIPT_TEXT.replace("/pawprint/log/", "/pawprint/logs/") }, "./count-errors.sh"]] },
    rv1: { where: "media1, logged in as `ops` (`ssh ops@media1`)", quiz: "Look in the folder SSH reads first: `ls /etc/ssh/sshd_config.d/`. Then `grep -ri passwordauthentication /etc/ssh/`.",
      ops: ["Copy your key to root first (`ssh-copy-id root@media1`, password in `~/media1-welcome.txt`). Log in as root, create `ops`, and give it a copy of root's `authorized_keys`.", ["cat media1-welcome.txt", "ssh-copy-id root@media1", "yes", "orbit-pebble-19", "ssh root@media1", "adduser ops", "comet-violet-55", "comet-violet-55", "usermod -aG sudo ops", "mkdir -p /home/ops/.ssh", "cp /root/.ssh/authorized_keys /home/ops/.ssh/", "chown -R ops:ops /home/ops/.ssh", "chmod 700 /home/ops/.ssh", "chmod 600 /home/ops/.ssh/authorized_keys", "exit", "ssh ops@media1"], "your laptop, then media1 as root"],
      sshd: ["`sudo sshd -T` shows the settings SSH really uses. A file in `/etc/ssh/sshd_config.d/` turns passwords on, and SSH keeps the first value it reads. Add your own file that is read first (`00-...`).", [SSHD_Q, "grep -ri passwordauthentication /etc/ssh/", "sudo nano /etc/ssh/sshd_config.d/00-hardening.conf", { edit: "/etc/ssh/sshd_config.d/00-hardening.conf", host: "media1", text: "PermitRootLogin no\nPasswordAuthentication no\n" }, "sudo sshd -t", "sudo systemctl reload ssh", SSHD_Q]],
      thumbd: ["`systemctl status thumbd` says the program file doesn't exist. `cat /opt/thumbd/README` shows the right path. Fix the unit, reload systemd, then enable and start it.", ["systemctl status thumbd", "cat /opt/thumbd/README", "sudo nano /etc/systemd/system/thumbd.service", { edit: "/etc/systemd/system/thumbd.service", host: "media1", text: THUMB_UNIT.replace("/opt/thumbd/thumbd", "/opt/thumbd/bin/thumbd") }, "sudo systemctl daemon-reload", "sudo systemctl enable --now thumbd", "systemctl is-active thumbd"]] },
    rv2: { where: "shop-eu1 (`ssh deploy@shop-eu1`)", quiz: "On shop-eu1, before you fix nginx: `curl -s -o /dev/null -w '%{http_code}\\n' http://localhost/`. It's the code that means \"Bad Gateway\".",
      dns: ["`dig +short eu.catshop.example` shows an old IP, not 203.0.113.80. Change the record with `dnsctl set`. Your laptop remembers the old answer for a while: clear it with `sudo resolvectl flush-caches`.", ["dig +short eu.catshop.example", "dnsctl list catshop.example", "dnsctl set catshop.example A eu 203.0.113.80", "sudo resolvectl flush-caches", "dig +short eu.catshop.example"], "your laptop"],
      proxy: ["On the server, `curl localhost` gives 502. nginx sends requests to port 3001, but `sudo ss -tlnp` shows the app listening on 3000.", ["ssh deploy@shop-eu1", "curl -s -o /dev/null -w '%{http_code}\\n' http://localhost/", "sudo ss -tlnp", "sudo nano /etc/nginx/sites-available/catshop-eu", { edit: "/etc/nginx/sites-available/catshop-eu", text: EU_SITE.replace("127.0.0.1:3001", "127.0.0.1:3000") }, "sudo nginx -t", "sudo systemctl reload nginx", "curl -s http://localhost/health"], "your laptop, then shop-eu1"],
      live: ["The firewall only lets SSH in. Allow port 80 on shop-eu1, then test from your laptop.", ["sudo ufw status", "sudo ufw allow 80/tcp", "exit", "curl -s http://eu.catshop.example/health"], "shop-eu1, then your laptop"] },
    rv3: { where: "your laptop, in `~/pawmail`", quiz: "It's `docker compose` and one more word. It prints the configuration.",
      health: ["`docker compose logs web` shows the app trying 127.0.0.1. Inside Compose, use the service names: `db` for Postgres and `cache` for Redis. (The fixed file below solves all three goals.)", ["curl -s localhost:8095/health", "docker compose logs web", "nano compose.yaml", { edit: PM + "/compose.yaml", text: PM_COMPOSE_FIXED }, "docker compose up -d", "sleep 10", "curl -s localhost:8095/health"]],
      volume: ["Add a named volume for the database folder: `- pgdata:/var/lib/postgresql/data` under db, and `volumes:` with `pgdata:` at the bottom of the file.", ["nano compose.yaml", { edit: PM + "/compose.yaml", text: PM_COMPOSE_FIXED }, "docker compose up -d", "docker volume ls"]],
      private: ["Only the sign-up page should be open. Delete the `ports:` lines under db and cache, then `docker compose up -d`.", ["nano compose.yaml", { edit: PM + "/compose.yaml", text: PM_COMPOSE_FIXED }, "docker compose up -d", "docker compose ps"]] },
    rv4: { where: "your laptop, in `~/catshop`", quiz: "`a || b` means: if a fails, run b. `true` is a command that always succeeds.",
      restore: ["Roll production back to the release before Alex's change with `pawku rollback`.", ["pawku login --token $(cat ~/pawku-token.txt)", "pawku releases --app catshop-prod", "pawku rollback --app catshop-prod", "curl -s https://catshop-prod.pawku.example/api/toys"]],
      pipeline: ["All the bad changes came in Alex's one commit, so `git revert HEAD` on a new branch undoes them. This goal passes once your pull request is merged into main.", ["git pull", "git show --stat HEAD", "git switch -c undo-hotfix", "git revert HEAD", "git push -u origin undo-hotfix"]],
      shipped: ["Open a pull request, wait for the checks, merge it, then approve the production deploy in the pipeline run.", ["gh pr create --fill", "gh pr checks --watch", "gh pr merge --squash --delete-branch", "gh run watch", "gh run approve", "gh run watch", "curl -s https://catshop-prod.pawku.example/api/toys"]] },
    rv5: { where: "vps1 (`ssh deploy@vps1`, then `cd /srv/catshop`)", quiz: "It's one of these: `no`, `always`, `on-failure`, `unless-stopped`. Which one respects a `docker stop`?",
      up: ["`docker compose ps -a` shows the web container stopped. Compare the services in compose.yaml: web is missing `restart: unless-stopped`.", ["ssh deploy@vps1", "cd /srv/catshop", "docker compose ps -a", "grep -n restart compose.yaml", "nano compose.yaml", { edit: "/srv/catshop/compose.yaml", text: VPS_COMPOSE }, "docker compose up -d", "docker compose ps", "exit", "curl -s https://catshop.example/health"], "your laptop, then vps1"],
      reboot: ["Restart the server from your laptop with `nimbus reboot vps1`, wait a little, then check the site.", ["nimbus reboot vps1", "sleep 20", "curl -s https://catshop.example/health"], "your laptop"],
      offsite: ["Make the backup on vps1 with `pg_dump`, then copy it to your laptop with `scp`.", ["ssh deploy@vps1", "mkdir -p ~/backups", "cd /srv/catshop", "docker compose exec -T db pg_dump -U catshop catshop > ~/backups/catshop.sql", "exit", "scp deploy@vps1:backups/catshop.sql ~/catshop-backup.sql"], "your laptop, then vps1, then your laptop"] },
    rv6: { where: "your laptop, in `~/infra/docs`", quiz: "It's the file Terraform writes after `apply`. Its name ends in `.tfstate`.",
      valid: ["`terraform validate` names the missing variables. Declare them in `variables.tf`, and set the environment in `terraform.tfvars`.", ["cat NOTES.md", "terraform validate", "nano variables.tf", { edit: DOCS + "/variables.tf", text: DOCS_VARS }, "nano terraform.tfvars", { edit: DOCS + "/terraform.tfvars", text: "environment = \"staging\"\n" }, "terraform validate"]],
      ssh: ["`terraform plan` should say the security group will be \"updated in-place\" (the port 22 rule is removed). Then `terraform apply` makes it so.", ["terraform plan", "terraform apply -auto-approve"]],
      clean: ["After the apply, run `terraform plan` again. It should say \"No changes\".", ["terraform plan"]] },
    rv7: { where: "your laptop, in `~/infra/shop-lb`", quiz: "While all three servers were marked unhealthy, the site still mostly worked. So where did the load balancer send visitors?",
      hc: ["The health check asks for `/healthcheck`, but the app's page is `/health`. Fix `path` in the `health_check` block. (The fixed file below also fixes port 3000.)", [TH, "grep -n -A3 health_check main.tf", "nano main.tf", { edit: SLB + "/main.tf", text: SLB_GOOD }, "terraform apply -auto-approve"]],
      noerr: ["After the fix, wait for the health checks. Two servers turn healthy; the broken one stays unhealthy, so the load balancer stops sending visitors to it.", ["sleep 24", TH, "for i in $(seq 1 6); do curl -s -o /dev/null -w '%{http_code}\\n' http://$(terraform output -raw lb_dns)/; done"]],
      sg: ["In the `shop-app` security group, replace `cidr_blocks = [\"0.0.0.0/0\"]` with `security_groups = [aws_security_group.lb.id]`, so only the load balancer can reach port 3000.", ["grep -n -A8 'resource \"aws_security_group\" \"app\"' main.tf", "nano main.tf", { edit: SLB + "/main.tf", text: SLB_GOOD }, "terraform apply -auto-approve"]] },
    rv8: { where: "your laptop, in `~/k8s-review`", quiz: "It means \"the container before this one\". `kubectl logs --help` lists it.",
      pods: ["`kubectl describe pod` shows the image tag doesn't exist (use `catshop/shop:2.1`). After that the pods get OOMKilled: give them more memory. (The fixed file below also fixes the Service.)", ["kubectl get pods -n store", { run: w => `kubectl describe pod -n store ${(storePods(kc(w))[0] || { metadata: { name: "shop" } }).metadata.name}` }, "nano store.yaml", { edit: KR, text: STORE_FIXED }, "kubectl apply -f store.yaml", "sleep 30", "kubectl get pods -n store"]],
      svc: ["The Service looks for pods labelled `app: shop-web`, but the pods are `app: shop`. Compare `kubectl get endpoints` with `--show-labels`.", ["kubectl get endpoints shop -n store", "kubectl get pods -n store --show-labels", "nano store.yaml", { edit: KR, text: STORE_FIXED }, "kubectl apply -f store.yaml", "sleep 5", "kubectl exec -n store deploy/shop -- wget -qO- http://shop.store/health"]],
      hpa: ["The autoscaler needs metrics-server and a CPU request on the pods (the fixed file has `cpu: 100m`). Then create it with `kubectl autoscale`.", ["kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml", "kubectl autoscale deployment shop -n store --cpu-percent=70 --min=2 --max=6", "sleep 40", "kubectl get hpa -n store"]] },
    rv9: { where: "your laptop, in `~/catshop`", quiz: "The problem must keep happening for that long before something happens. What?",
      rule: ["The rule uses `http_request_total` (no s), which doesn't exist, and `for: 30m` is longer than the outage. Fix both, then restart Prometheus.", ["cat monitoring/alerts.yml", "curl -s localhost:8080/metrics | grep http_requests_total | head -3", "nano monitoring/alerts.yml", { edit: MONDIR + "/alerts.yml", text: ALERTS }, "promtool check rules monitoring/alerts.yml", "docker compose restart prometheus"]],
      paged: ["Stop the database and send traffic so requests fail, then wait about 30 seconds for the alert.", ["docker compose stop db", "hey -n 1000 -c 50 http://localhost:8080/api/orders", "sleep 30", "amtool alert query"]],
      logs: ["Ask Loki for the web app's failed requests while the database is still stopped, then start it again.", ["logcli query '{service=\"web\"} | json | status >= 500' --limit 5", "docker compose start db"]] },
    rv10: { where: "your laptop, in `~/infra/audit`", quiz: "In AWS, one kind of rule always beats Allow.",
      key: ["Check when each key was last used. Turn the old one off first, then delete it.", ["aws iam list-access-keys --user-name report-bot", `aws iam get-access-key-last-used --access-key-id ${RB_OLD}`, `aws iam get-access-key-last-used --access-key-id ${RB_NEW}`, `aws iam update-access-key --user-name report-bot --access-key-id ${RB_OLD} --status Inactive`, `aws iam delete-access-key --user-name report-bot --access-key-id ${RB_OLD}`]],
      least: ["Write a small policy that only allows reading the bucket, attach it, then remove AmazonS3FullAccess.", ["nano reports-read.json", { edit: "/home/dev/infra/audit/reports-read.json", text: RB_POLICY }, "aws iam create-policy --policy-name catshop-reports-read --policy-document file://reports-read.json", "aws iam attach-user-policy --user-name report-bot --policy-arn arn:aws:iam::123456789012:policy/catshop-reports-read", "aws iam detach-user-policy --user-name report-bot --policy-arn arn:aws:iam::aws:policy/AmazonS3FullAccess", "aws iam list-attached-user-policies --user-name report-bot"]],
      pg: ["Remove the two rules that allow everyone (`0.0.0.0/0`) on ports 5432 and 22, then allow 5432 only from `reports-app-sg`.", [`aws ec2 revoke-security-group-ingress --group-id ${qSg("reports-db-sg")} --protocol tcp --port 5432 --cidr 0.0.0.0/0`, `aws ec2 revoke-security-group-ingress --group-id ${qSg("reports-db-sg")} --protocol tcp --port 22 --cidr 0.0.0.0/0`, `aws ec2 authorize-security-group-ingress --group-id ${qSg("reports-db-sg")} --protocol tcp --port 5432 --source-group ${qSg("reports-app-sg")}`, "aws ec2 describe-security-groups --group-names reports-db-sg"]] }
  };
  for (const r of Sim.reviews) {
    const x = HELP[r.id]; if (!x) continue;
    r.where = x.where; if (x.quiz && !r.quiz.hint) r.quiz.hint = x.quiz;
    for (const t of r.tasks) { const y = x[t.id]; if (y) { t.hint = y[0]; t.fix = y[1]; t.where = y[2] || x.where; } }
  }
}
