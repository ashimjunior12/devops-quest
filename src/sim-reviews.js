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

  /* ================= Stage 0: Terminal & Linux ================= */
  const P0_LOG = "/var/log/pawprint/app.log", P0_SCRIPT = "/home/dev/bin/errors-today.sh";
  const P0_SCRIPT_TEXT = "#!/usr/bin/env bash\n# errors-today.sh: how many errors has PawPrint logged?\n# usage: errors-today.sh [logfile]   (defaults to the app's log)\nset -euo pipefail\n\nlog=\"${1:-$LOGFILE}\"\ngrep -c ERROR \"$log\"\n";
  review({
    id: "rv0", stage: 0, icon: "R0", title: "The slow photo server", xp: 150, par: 15,
    ticket: { id: "INC-2041", sev: "P3", from: "Priya, support", via: "#ops-help", title: "files1 is crawling and the error report script is broken" },
    story: "PawPrint, the photo-sharing side project of CatShop, runs on `files1`. Since this morning uploads are painfully slow. The intern who looked after the box left yesterday. Their notes say: \"`~/bin/errors-today.sh` counts today's errors, it's in git. The DB password is in `/srv/pawprint/config/db.env`.\" Support wants to know which endpoint is failing most, and security flagged that password file.",
    env: [["Server", "files1 (198.51.100.40)"], ["Log in", "`ssh files1` (you are `dev`, with sudo)"], ["App log", "`/var/log/pawprint/app.log`"]],
    setup(w) {
      E.home(w);
      const { h, fresh } = box(w, "files1", "198.51.100.40", "10.0.1.7", "dev");
      if (fresh) {
        E.pkg(w, h, "git"); E.user(w, h, "pawprint");
        const eps = ["/api/photos", "/api/upload", "/api/albums", "/api/login", "/"]; const L = []; let nErr = 0; const errBy = {};
        for (let i = 0; i < 360; i++) {
          const sec = 6 * 3600 + i * 11, ts = `2026-12-02T${p2(Math.floor(sec / 3600))}:${p2(Math.floor(sec / 60) % 60)}:${p2(sec % 60)}Z`;
          const r = Sim.rand(w); const ep = r < 0.3 ? "/api/upload" : Sim.pick(w, eps);
          const bad = ep === "/api/upload" ? Sim.rand(w) < 0.42 : Sim.rand(w) < 0.06;
          if (bad) { nErr++; errBy[ep] = (errBy[ep] || 0) + 1; }
          L.push(bad ? `${ts} ERROR ${ep === "/api/upload" ? "POST" : "GET"} ${ep} 500 ${ep === "/api/upload" ? "disk write timed out after 30000ms" : "upstream reset"}` : `${ts} INFO ${ep === "/api/upload" ? "POST" : "GET"} ${ep} 200 ${20 + Sim.int(w, 0, 300)}ms`);
        }
        FS.mkdir(h, "/var/log/pawprint", { o: "pawprint", g: "pawprint", m: 0o755 });
        FS.write(h, P0_LOG, L.join("\n") + "\n", { o: "pawprint", g: "pawprint", m: 0o644 });
        w.flags.rv0Err = nErr; w.flags.rv0Top = Object.entries(errBy).sort((a, b) => b[1] - a[1])[0][0];
        FS.write(h, "/srv/pawprint/config/db.env", "DB_HOST=10.0.1.20\nDB_USER=pawprint\nDB_PASSWORD=whisker-lantern-77\n", { o: "root", g: "root", m: 0o644 });
        FS.write(h, "/srv/pawprint/exports/full-dump.sql", "-- [sim] 38 GB database export\n", { o: "pawprint", g: "pawprint", sz: 38 * GB });
        Sim.spawn(w, h, { user: "pawprint", cmd: "gzip -9 /srv/pawprint/exports/full-dump.sql", cpu: 98, mem: 1.4, kind: "rv0-gzip" });
        FS.write(h, P0_SCRIPT, P0_SCRIPT_TEXT, { o: "dev", g: "dev", m: 0o644 });
        h.repos = h.repos || {};
        const repo = h.repos["/home/dev/bin"] = { branch: "main", branches: { main: null }, commits: {}, staged: {} };
        Sim.git.commit(w, repo, { "errors-today.sh": P0_SCRIPT_TEXT }, "Add errors-today script", "intern");
      }
      return "Start with `ssh files1`. Nobody will tell you the steps: read the ticket, investigate, fix, then press Check my work.";
    },
    tasks: [
      { id: "cpu", m: "s0-perms-procs", text: "The process hogging the CPU is gone (it was never going to finish: the disk is full of its output)", check: w => { const h = w.hosts.files1; return !!h && !h.procs.some(p => p.kind === "rv0-gzip"); } },
      { id: "secret", m: "s0-perms-procs", text: "`db.env` belongs to the `pawprint` user and nobody else can read it", check: w => { const n = w.hosts.files1 && FS.get(w.hosts.files1, "/srv/pawprint/config/db.env"); return !!n && n.o === "pawprint" && (n.m & 0o077) === 0; } },
      { id: "script", m: "s0-bash", text: "`~/bin/errors-today.sh` runs with no arguments (as `./errors-today.sh` or by its path) and prints the right error count", check: (w, H) => { const n = w.hosts.files1 && FS.get(w.hosts.files1, P0_SCRIPT); return !!n && !!(n.m & 0o100) && logsOn(H, "files1").some(l => /(^|[\s/])errors-today\.sh\s*$/.test(l.cmd) && !/^\s*(bash|sh)\s/.test(l.cmd) && l.code === 0 && l.out.trim() === String(w.flags.rv0Err)); } },
      { id: "commit", m: "s0-git", text: "The fixed script is committed in the `~/bin` git repository (the working copy matches the last commit)", check: w => { const h = w.hosts.files1; const r = h && h.repos && h.repos["/home/dev/bin"]; if (!r) return false; const f = (r.commits[r.branches.main] || {}).files || {}; const cur = FS.read(h, P0_SCRIPT); return !!cur && f["errors-today.sh"] === cur && cur !== P0_SCRIPT_TEXT; } }
    ],
    quiz: { q: "For the incident report: which endpoint logged the most errors?", check: (w, a) => a.trim().replace(/^(POST|GET)\s+/i, "") === w.flags.rv0Top, why: "Uploads fail with \"disk write timed out\": the runaway gzip filled the disk and ate the CPU. Killing it fixed the slowness; the full disk is the root cause to write up.", hint: "Errors are lines with ERROR; the path is the 4th field: grep ERROR app.log | awk '{print $4}' | sort | uniq -c | sort -rn" },
    hints: [
      "Three separate problems: something eating the CPU (`top`, `ps aux --sort=-%cpu`), a secret anyone can read (`ls -l`), and a script that fails (`./errors-today.sh`, then read the error).",
      "The gzip runs as `pawprint`, so killing it needs `sudo kill <PID>` (or `sudo pkill -f full-dump`). For the secret: `sudo chown pawprint:pawprint` and `sudo chmod 600`. The script uses `set -u` and an unset variable `$LOGFILE`: give it a real default.",
      "In the script, change the line to `log=\"${1:-/var/log/pawprint/app.log}\"`, `chmod +x errors-today.sh`, run `./errors-today.sh`, then `git commit -am \"Default to the app log\"`. For the question: `grep ERROR /var/log/pawprint/app.log | awk '{print $4}' | sort | uniq -c | sort -rn | head -3`."
    ],
    solution: ["ssh files1", "ps aux --sort=-%cpu | head -5", "sudo pkill -f full-dump", "ls -l /srv/pawprint/config", "sudo chown pawprint:pawprint /srv/pawprint/config/db.env", "sudo chmod 600 /srv/pawprint/config/db.env", "cd ~/bin", "./errors-today.sh", "cat errors-today.sh", "nano errors-today.sh", { edit: P0_SCRIPT, host: "files1", text: P0_SCRIPT_TEXT.replace("${1:-$LOGFILE}", "${1:-/var/log/pawprint/app.log}") }, "chmod +x errors-today.sh", "./errors-today.sh", "git commit -am 'Default to the app log'", "grep ERROR /var/log/pawprint/app.log | awk '{print $4}' | sort | uniq -c | sort -rn | head -3", { answer: w => w.flags.rv0Top }],
    debrief: "A real first hour on an unfamiliar box looks like this: triage the live problem (CPU), then the risk (a readable secret), then the tooling. Writing down the root cause (a 38 GB export compressed on the same disk) matters more than the fix."
  });

  /* ================= Stage 1: Servers & SSH ================= */
  const THUMB_UNIT = "[Unit]\nDescription=PawPrint thumbnail service\nAfter=network.target\n\n[Service]\nUser=thumbd\nExecStart=/opt/thumbd/thumbd --port 7070\nRestart=on-failure\n\n[Install]\nWantedBy=multi-user.target\n";
  Sim.daemons["/opt/thumbd/bin/thumbd"] = () => ({ procs: [{ cmd: "/opt/thumbd/bin/thumbd --port 7070", kind: "thumbd", cpu: 4, rss: 90 * MB, listen: [{ port: 7070, addr: "127.0.0.1" }] }], log: "thumbd 2.3 listening on 127.0.0.1:7070" });
  review({
    id: "rv1", stage: 1, icon: "R1", title: "Hand-over from the contractor", xp: 170, par: 20,
    ticket: { id: "CHG-0317", sev: "P2", from: "Marta, engineering manager", via: "email", title: "Take over media1 before it goes live on Friday" },
    story: "A contractor set up `media1` for PawPrint's thumbnail service and left. The welcome email is in `~/media1-welcome.txt`. Before launch: nobody should use root or passwords over SSH any more, the box needs a firewall, and the `thumbd` service \"sometimes doesn't start\" (it isn't running now, and nobody knows if it comes back after a reboot). Set up a personal admin account `ops` that logs in with your SSH key.",
    env: [["Server", "media1 (203.0.113.70)"], ["Log in", "root, password in `~/media1-welcome.txt`"], ["Service", "`thumbd` (systemd)"]],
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
      { id: "ops", m: "s1-harden", text: "A user `ops` in the `sudo` group logs in to media1 with your key (prove it with a real login)", check: (w, H) => { const h = w.hosts.media1, u = h && h.users.ops; return !!u && u.groups.includes("sudo") && h.journal.some(j => j.t >= H.t0 && /Accepted publickey for ops/.test(j.msg)); } },
      { id: "sshd", m: "s1-harden", text: "sshd really refuses root logins and passwords (the settings it is using, not just what one file says)", check: w => { const h = w.hosts.media1; if (!h) return false; const e = Sim.sshd.eff(h); return /^no$/i.test(e.permitrootlogin) && /^no$/i.test(e.passwordauthentication); } },
      { id: "fw", m: "s1-harden", text: "The firewall is on and lets in SSH and web traffic (80 and 443)", check: w => { const h = w.hosts.media1; return !!h && h.ufw.on && [22, 80, 443].every(p => Sim.fw.allows(h, p, "198.51.100.7")); } },
      { id: "thumbd", m: "s1-systemd", text: "`thumbd` is running now and starts again after a reboot", check: w => { const h = w.hosts.media1, u = h && h.units.thumbd; return !!u && u.active === "active" && !!u.enabled && h.procs.some(p => p.kind === "thumbd"); } }
    ],
    quiz: { q: "Which file was overriding PasswordAuthentication? (file name)", check: (w, a) => /(^|\/)50-cloud-init\.conf$/.test(a.trim()), why: "cloud-init writes `/etc/ssh/sshd_config.d/50-cloud-init.conf` with `PasswordAuthentication yes`. It is included at the top of sshd_config and the first value wins, so a `no` lower down is ignored. `sshd -T` shows what sshd really uses.", hint: "`sudo sshd -T | grep -i passwordauth` shows the value in use; `grep -ri passwordauth /etc/ssh/` shows where it comes from." },
    hints: [
      "Order matters so you don't lock yourself out: create `ops`, give it your key and test the login in a second step BEFORE you turn off root and passwords. Then the firewall: allow SSH first, then enable it.",
      "`adduser ops`, `usermod -aG sudo ops`, copy your key into `/home/ops/.ssh/authorized_keys` (owned by ops, mode 600), or run `ssh-copy-id ops@media1` once a password is set. For sshd, check `sshd -T`: something in `/etc/ssh/sshd_config.d/` wins over the main file.",
      "For thumbd: `systemctl status thumbd` and `journalctl -u thumbd` say ExecStart points at a file that doesn't exist. The README gives the real path. Fix the unit, `systemctl daemon-reload`, then `systemctl enable --now thumbd`."
    ],
    solution: ["cat media1-welcome.txt", "ssh-copy-id root@media1", "yes", "orbit-pebble-19", "ssh root@media1", "adduser ops", "comet-violet-55", "comet-violet-55", "usermod -aG sudo ops", "mkdir -p /home/ops/.ssh", "cp /root/.ssh/authorized_keys /home/ops/.ssh/", "chown -R ops:ops /home/ops/.ssh", "chmod 700 /home/ops/.ssh", "chmod 600 /home/ops/.ssh/authorized_keys", "exit", "ssh ops@media1", "sudo sshd -T | grep -i -E 'permitrootlogin|passwordauthentication'", "grep -ri passwordauthentication /etc/ssh/", "sudo nano /etc/ssh/sshd_config.d/00-hardening.conf", { edit: "/etc/ssh/sshd_config.d/00-hardening.conf", host: "media1", text: "PermitRootLogin no\nPasswordAuthentication no\n" }, "sudo sshd -t", "sudo systemctl reload ssh", "sudo sshd -T | grep -i -E 'permitrootlogin|passwordauthentication'", "sudo ufw allow OpenSSH", "sudo ufw allow 80/tcp", "sudo ufw allow 443/tcp", "sudo ufw enable", "y", "systemctl status thumbd", "journalctl -u thumbd -n 5", "cat /opt/thumbd/README", "sudo nano /etc/systemd/system/thumbd.service", { edit: "/etc/systemd/system/thumbd.service", host: "media1", text: THUMB_UNIT.replace("/opt/thumbd/thumbd", "/opt/thumbd/bin/thumbd") }, "sudo systemctl daemon-reload", "sudo systemctl enable --now thumbd", "systemctl is-active thumbd", { answer: "50-cloud-init.conf" }],
    debrief: "Hand-overs go wrong at the order of operations: a second login path (ops + key) before closing the first (root + password), and SSH allowed before the firewall goes up. `enable --now` is the habit that makes a service survive reboots."
  });

  /* ================= Stage 2: Networking ================= */
  const EU_SITE = "server {\n    listen 80;\n    server_name eu.catshop.example;\n\n    location / {\n        proxy_pass http://127.0.0.1:3001;\n        proxy_set_header Host $host;\n        proxy_set_header X-Real-IP $remote_addr;\n    }\n}\n";
  review({
    id: "rv2", stage: 2, icon: "R2", title: "The EU shop won't load", xp: 180, par: 20,
    ticket: { id: "INC-2077", sev: "P1", from: "Lena, marketing", via: "#incidents", title: "eu.catshop.example is down on launch day" },
    story: "CatShop's European shop launched an hour ago on a new server, `shop-eu1`, and the campaign emails are already out. Customers who click the link get nothing. The person who set it up wrote: \"app is running, nginx is in front, DNS is done, firewall is on\". Each of those is a little bit wrong. Get `http://eu.catshop.example/` working for customers, without opening anything you don't need.",
    env: [["Server", "shop-eu1 (public 203.0.113.80)"], ["Log in", "`ssh deploy@shop-eu1`"], ["DNS", "`dnsctl` [sim]: your DNS provider"], ["App", "CatShop under systemd, behind nginx"]],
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
      { id: "dns", m: "s2-dns", text: "`eu.catshop.example` resolves to shop-eu1's public IP", check: w => (Sim.dnsLookup ? null : null, (E.zone(w).records.filter(r => r.name === "eu" && r.type === "A").map(r => r.value).join(",") === "203.0.113.80")) },
      { id: "fw", m: "s2-listening", text: "shop-eu1's firewall lets web traffic in on port 80 and SSH still works, with the firewall still on", check: w => { const h = w.hosts["shop-eu1"]; return !!h && h.ufw.on && Sim.fw.allows(h, 80, "198.51.100.7") && Sim.fw.allows(h, 22, "198.51.100.7"); } },
      { id: "proxy", m: "s2-gateway", text: "nginx on shop-eu1 hands requests to the app (no more 502 on the server itself)", check: (w, H) => H.req("shop-eu1", "http://localhost/health").status === 200 },
      { id: "live", m: "s2-proxy", text: "From the internet, `http://eu.catshop.example/` answers 200, and the app itself is still only on localhost", check: (w, H) => { const h = w.hosts["shop-eu1"]; const app = h && h.procs.find(p => p.unit === "catshop"); return H.req("laptop", "http://eu.catshop.example/health").status === 200 && !!app && (app.listen || []).every(l => l.addr === "127.0.0.1"); } }
    ],
    quiz: { q: "Before the fix, nginx answered locally with which HTTP status code?", a: /^502$/, why: "502 Bad Gateway: nginx was up but nothing listened on the port it proxied to (3001; the app is on 3000). From the internet you saw a timeout instead, because the firewall dropped port 80 before nginx even saw the request.", hint: "On shop-eu1: `curl -s -o /dev/null -w '%{http_code}\\n' http://localhost/`." },
    hints: [
      "Work from the outside in: does the name resolve to the right IP (`dig +short eu.catshop.example` vs the server's IP)? Does a connection to port 80 even get there (`curl -v`, timeout vs refused)? Then on the server: what is listening where (`sudo ss -tlnp`)?",
      "DNS points at an old IP: `dnsctl set catshop.example A eu 203.0.113.80`. Your laptop cached the old answer for its TTL: ask the provider directly (`dig @ns1.simdns.example ...`) or `sudo resolvectl flush-caches`. The firewall only allows SSH: `sudo ufw allow 80/tcp`. nginx proxies to a port nothing listens on: read `/var/log/nginx/error.log`.",
      "In `/etc/nginx/sites-available/catshop-eu`, change `proxy_pass http://127.0.0.1:3001` to `:3000` (where `ss -tlnp` shows node), then `sudo nginx -t && sudo systemctl reload nginx`. Don't open port 3000 or move the app off 127.0.0.1: nginx is the only thing that should face the internet."
    ],
    solution: ["dig +short eu.catshop.example", "curl -s -o /dev/null -w '%{http_code}\\n' --max-time 5 http://eu.catshop.example/", "dnsctl list catshop.example", "dnsctl set catshop.example A eu 203.0.113.80", "dig +short eu.catshop.example", "dig +short @ns1.simdns.example eu.catshop.example", "sudo resolvectl flush-caches", "dig +short eu.catshop.example", "ssh deploy@shop-eu1", "sudo ufw status", "sudo ufw allow 80/tcp", "curl -s -o /dev/null -w '%{http_code}\\n' http://localhost/", "sudo tail -3 /var/log/nginx/error.log", "sudo ss -tlnp", "sudo nano /etc/nginx/sites-available/catshop-eu", { edit: "/etc/nginx/sites-available/catshop-eu", text: EU_SITE.replace("127.0.0.1:3001", "127.0.0.1:3000") }, "sudo nginx -t", "sudo systemctl reload nginx", "curl -s http://localhost/health", "exit", "curl -s http://eu.catshop.example/health", { answer: "502" }],
    debrief: "\"It's down\" had three causes stacked on top of each other: wrong DNS, a closed port and a wrong upstream. Testing from the outside in (name, then port, then service) finds each one in order instead of guessing."
  });

  /* ================= Stage 3: Containers ================= */
  const PM = "/home/dev/pawmail";
  const PM_COMPOSE = "services:\n  web:\n    build: .\n    ports:\n      - \"8095:3000\"\n    environment:\n      DATABASE_URL: postgres://postgres:purr@localhost:5432/pawmail\n      REDIS_URL: redis://localhost:6379\n  db:\n    image: postgres:16-alpine\n    environment:\n      POSTGRES_PASSWORD: purr\n      POSTGRES_DB: pawmail\n    ports:\n      - \"5432:5432\"\n  cache:\n    image: redis:7-alpine\n    ports:\n      - \"6379:6379\"\n";
  const PM_COMPOSE_FIXED = "services:\n  web:\n    build: .\n    ports:\n      - \"8095:3000\"\n    environment:\n      DATABASE_URL: postgres://postgres:purr@db:5432/pawmail\n      REDIS_URL: redis://cache:6379\n    depends_on:\n      db:\n        condition: service_healthy\n  db:\n    image: postgres:16-alpine\n    environment:\n      POSTGRES_PASSWORD: purr\n      POSTGRES_DB: pawmail\n    volumes:\n      - pgdata:/var/lib/postgresql/data\n    healthcheck:\n      test: [\"CMD-SHELL\", \"pg_isready -U postgres\"]\n      interval: 5s\n      retries: 5\n  cache:\n    image: redis:7-alpine\n\nvolumes:\n  pgdata:\n";
  const PM_DOCKERFILE = "FROM node:22\nWORKDIR /app\nCOPY . .\nRUN npm ci --omit=dev\nEXPOSE 3000\nCMD [\"node\", \"server.js\"]\n";
  const PM_DOCKERFILE_FIXED = "FROM node:22-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci --omit=dev\nCOPY . .\nUSER node\nEXPOSE 3000\nCMD [\"node\", \"server.js\"]\n";
  const pmCtr = (w, svc) => { const d = w.hosts.laptop.docker; return d ? Object.values(d.ctrs).find(c => c.project === "pawmail" && c.svc === svc && c.state === "running") : null; };
  review({
    id: "rv3", stage: 3, icon: "R3", title: "The newsletter that forgets", xp: 190, par: 25,
    ticket: { id: "INC-2102", sev: "P2", from: "Omar, growth team", via: "#pawmail", title: "PawMail loses subscribers and security found secrets in the image" },
    story: "PawMail, the newsletter sign-up service, runs with Docker Compose from `~/pawmail` (web + Postgres + Redis). Three complaints this week: the sign-up page says the database is unreachable, everyone who subscribed disappeared after someone ran `docker compose down`, and the security scan found the image is huge, runs as root and contains the `.env` file with the mail provider's key. Postgres and Redis are also open on your laptop's network. Fix the stack, not just the symptoms.",
    env: [["Project", "`~/pawmail` (Dockerfile, compose.yaml, .env)"], ["Sign-up page", "http://localhost:8095"], ["Health", "`curl -s localhost:8095/health`"]],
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
      { id: "image", m: "s3-slim", text: "The web image is under 300 MB, runs as a non-root user and doesn't contain `.env`", check: w => { const c = pmCtr(w, "web"); const i = c && Sim.docker.findImage(w.hosts.laptop.docker, c.imageRef || c.image); return !!i && i.size < 300 && !!i.user && i.user !== "root" && i.user !== "0" && !(i.leaked || []).length; } },
      { id: "health", m: "s3-netdocker", text: "`curl localhost:8095/health` is healthy: web reaches Postgres and Redis by their service names", check: (w, H) => { const c = pmCtr(w, "web"); const env = (c && c.env) || {}; return /@db:5432\//.test(env.DATABASE_URL || "") && /^redis:\/\/cache(:6379)?\/?$/.test(env.REDIS_URL || "") && H.req("laptop", "http://localhost:8095/health").status === 200; } },
      { id: "volume", m: "s3-compose", text: "Subscribers survive `docker compose down` and `up`: the database lives on a named volume", check: w => { const c = pmCtr(w, "db"); return !!c && c.mounts.some(m => m.vol && !m.anon && m.target === "/var/lib/postgresql/data"); } },
      { id: "private", m: "s3-netdocker", text: "Postgres and Redis are no longer published on the laptop's ports (only the sign-up page is)", check: w => { const d = pmCtr(w, "db"), c = pmCtr(w, "cache"), web = pmCtr(w, "web"); return !!d && !!c && !!web && !(d.ports || []).length && !(c.ports || []).length && (web.ports || []).length > 0; } }
    ],
    quiz: { q: "Which command prints the final configuration Compose will run, with every file and variable merged in?", a: /^(docker[ -])?compose\s+config$/i, why: "`docker compose config` validates the file and prints exactly what Compose will create: the fastest way to catch a wrong indent, a missing volume declaration or a variable that didn't get filled in." },
    hints: [
      "Ask the app first: `curl -s localhost:8095/health` and `docker compose logs web`. ECONNREFUSED 127.0.0.1 means the web container is looking for the database inside itself. Then `docker images` for the size and `docker compose config` for the whole picture.",
      "In compose.yaml use the service names (`@db:5432`, `redis://cache:6379`), give db a named volume (`pgdata:/var/lib/postgresql/data` plus a top-level `volumes: pgdata:`), and delete the `ports:` of db and cache. For the image: an alpine base, `USER node`, and a `.dockerignore` containing `.env`.",
      "Write `.dockerignore` (`.env`, `node_modules`, `.git`), switch the Dockerfile to `FROM node:22-alpine` with `USER node`, then `docker compose up -d --build`. Compose re-creates the containers whose config changed."
    ],
    solution: ["docker compose ps", "curl -s localhost:8095/health", "docker compose logs web", "docker images", "nano .dockerignore", { edit: PM + "/.dockerignore", text: ".env\nnode_modules\n.git\n" }, "nano Dockerfile", { edit: PM + "/Dockerfile", text: PM_DOCKERFILE_FIXED }, "nano compose.yaml", { edit: PM + "/compose.yaml", text: PM_COMPOSE_FIXED }, "docker compose config", "docker compose up -d --build", "sleep 10", "docker compose ps", "curl -s localhost:8095/health", "docker images", { answer: "docker compose config" }],
    debrief: "Each symptom pointed at a Compose habit: service names instead of localhost, named volumes for anything you can't lose, publish only what users need, and keep secrets out of the build context. `docker compose config` and `/health` are how you prove it."
  });

  /* ================= Stage 4: CI/CD ================= */
  const prodLive = w => { const a = w.paas && w.paas.apps["catshop-prod"]; return a && a.releases.find(r => r.v === a.current); };
  review({
    id: "rv4", stage: 4, icon: "R4", title: "The hotfix that skipped the line", xp: 200, par: 25,
    ticket: { id: "INC-2133", sev: "P1", from: "PagerDuty", via: "on-call page", title: "catshop-prod: /api/toys returning 500 since 14:02" },
    story: "Alex was in a hurry before a holiday. To \"unblock deploys\" they turned off branch protection and pushed one commit straight to `main`: it makes the tests unable to fail, sends every build straight to production without staging or approval, and includes a cart change. It went live minutes later and the toy pages now return 500. Get customers back first, then make sure this can't happen again, and ship the real fix the proper way.",
    env: [["Repo", "`~/catshop` (GitHub remote `origin`)"], ["Production", "https://catshop-prod.pawku.example"], ["PaaS", "`pawku` (token in `~/pawku-token.txt`)"], ["Pipeline", "`gh run list` or the Pipeline tab"]],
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
      { id: "restore", m: "s4-rollback", text: "Customers get working pages again: production's `/api/toys` answers 200", check: (w, H) => { const l = prodLive(w); return !!l && !(l.app && l.app.bug) && H.req("laptop", "https://catshop-prod.pawku.example/api/toys").status === 200; } },
      { id: "pipeline", m: "s4-envs", text: "On `main`, a failing test fails the pipeline again, and production waits for staging and a human approval", check: w => { const t = mainFiles(w)[".github/workflows/ci.yml"] || ""; const prod = t.split(/\n  deploy-production:\n/)[1] || ""; return /- run: npm (run )?test\s*\n/.test(t) && !/npm (run )?test\s*\|\|/.test(t) && /needs:\s*\[?\s*deploy-staging/.test(prod) && /environment:\s*production/.test(prod); } },
      { id: "protect", m: "s4-gates", text: "`main` is protected again: changes need a pull request with passing checks", check: w => { const p = w.gh && w.gh.protection.main; return !!p && p.requirePR && p.checks.length > 0; } },
      { id: "shipped", m: "s4-rollback", text: "Production runs the current `main`, without the bug, shipped through a merged pull request", check: (w, H) => { const gh = w.gh, l = prodLive(w), head = gh.commits[gh.branches.main]; return (gh.prs || []).some(p => p.state === "MERGED" && p.merged >= H.t0) && !!l && l.version === gh.branches.main && !(l.app && l.app.bug) && !/BUG:500/.test((head.files || {})["server.js"] || ""); } }
    ],
    quiz: { q: "In a CI step, what does adding `|| true` after `npm test` do?", a: /always|never fail|ignore|hide|succeed|pass|swallow|exit (code )?0/i, why: "`a || b` runs b only when a fails, and `true` always succeeds, so the step reports success whatever the tests say. The pipeline goes green while the safety net is gone: a classic \"temporary\" change that stays." },
    hints: [
      "Restore service first (roll back), investigate second. `pawku releases --app catshop-prod` and `pawku rollback --app catshop-prod`. Then look at what changed: `git pull` and `git show HEAD`.",
      "Everything bad came in one commit, so one `git revert` undoes the workflow change and the bug together. Do it on a branch, open a pull request, wait for the checks, merge, then approve production in the run.",
      "Branch protection: write the JSON from the gates mission (required checks `test` and `build`, one approving review) to `protection.json` and send it with `gh api -X PUT repos/you/catshop/branches/main/protection --input protection.json`."
    ],
    solution: ["git pull", "git log --oneline -3", "curl -s https://catshop-prod.pawku.example/api/toys", "pawku login --token $(cat ~/pawku-token.txt)", "pawku releases --app catshop-prod", "pawku rollback --app catshop-prod", "curl -s https://catshop-prod.pawku.example/api/toys", "git show --stat HEAD", "nano /home/dev/protection.json", { edit: "/home/dev/protection.json", text: PROTECTION }, "gh api -X PUT repos/you/catshop/branches/main/protection --input /home/dev/protection.json", "git switch -c undo-hotfix", "git revert HEAD", "git push -u origin undo-hotfix", "gh pr create --fill", "gh pr checks --watch", "gh pr merge --squash --delete-branch", "gh run watch", "gh run approve", "gh run watch", "curl -s https://catshop-prod.pawku.example/api/toys", { answer: "it makes the step always succeed, hiding test failures" }],
    debrief: "Rollback restored customers in a minute; the revert, protection and approval made sure the same shortcut can't happen again. In a real postmortem the action item isn't \"Alex was careless\": it's \"nobody could push to main without review, and now that's enforced\"."
  });

  /* ================= Stage 5: Self-hosting ================= */
  // remember when each server last booted, so a review can ask you to prove something survives a reboot
  { const rb0 = Sim.reboot; Sim.reboot = (w, h) => { const r = rb0(w, h); (w.flags.booted = w.flags.booted || {})[h.name] = w.tick; return r; }; }
  const vpsCtrs = w => { const h = w.hosts.vps1; return h && h.docker ? Object.values(h.docker.ctrs).filter(c => c.project === "catshop") : []; };
  const backupsOk = t => /COPY public\.orders/.test(t || "");
  review({
    id: "rv5", stage: 5, icon: "R5", title: "Monday after the maintenance window", xp: 200, par: 25,
    ticket: { id: "INC-2160", sev: "P1", from: "Nimbus status page + uptime monitor", via: "email", title: "catshop.example down since the provider's maintenance reboot" },
    story: "Nimbus rebooted vps1 overnight for kernel patches. Since then `https://catshop.example` shows an error page: Caddy is up but the shop isn't. While you're there, the boss asks the uncomfortable question: \"if vps1 died today, how much would we lose?\" There are no automatic backups. Bring the shop back, make sure the next reboot is a non-event, and set up nightly database backups that also exist somewhere other than vps1.",
    env: [["Server", "vps1 (203.0.113.30)"], ["Log in", "`ssh deploy@vps1`"], ["Stack", "`/srv/catshop/compose.yaml` (caddy, web, db)"], ["Provider", "`nimbus reboot vps1` [sim]"]],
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
      { id: "reboot", m: "s5-vps", text: "Every container in the stack comes back on its own after a reboot: prove it with a real reboot of vps1", check: (w, H) => { const cs = vpsCtrs(w).filter(c => c.state === "running"); return cs.length >= 3 && cs.every(c => c.restart === "always" || c.restart === "unless-stopped") && ((w.flags.booted || {}).vps1 ?? -1) > H.t0 && H.req("laptop", "https://catshop.example/health").status === 200; } },
      { id: "nightly", m: "s1-cron", text: "A cron job dumps the database every night into `~/backups` on vps1, and it has already run once", check: w => { const h = w.hosts.vps1; if (!h) return false; const jobs = Sim.cron.parse(((h.crontabs || {}).deploy) || "").jobs; return jobs.some(j => /pg_dump/.test(j.cmd)) && (w.cronRuns || []).some(r => r.host === "vps1" && /pg_dump/.test(r.cmd) && r.code === 0) && FS.ls(h, "/home/deploy/backups").some(n => backupsOk(FS.read(h, "/home/deploy/backups/" + n))); } },
      { id: "offsite", m: "s5-backup", text: "A fresh copy of a real backup (with the orders in it) is on your laptop, off the server", check: (w, H) => Object.keys(w.hosts.laptop.fs).some(k => { const n = w.hosts.laptop.fs[k]; return k.startsWith("/home/dev/") && /\.sql(\.gz)?$/.test(k) && backupsOk(n.c) && (n.mt || 0) >= SIM_BASE + H.t0 * SIM_TICK_MS; }) }
    ],
    quiz: { q: "Which Docker restart policy starts a container again after a reboot, but leaves it stopped if you stopped it yourself?", a: /^unless-stopped$/i, why: "`unless-stopped` restarts after crashes and reboots, but respects a deliberate `docker stop`. `always` would bring back even a container you stopped on purpose; `no` (the default) never restarts it." },
    hints: [
      "On vps1: `docker compose ps -a` shows which container didn't come back after the reboot, and `docker inspect` (or the compose file) shows its restart policy. Compare the services in compose.yaml.",
      "Add `restart: unless-stopped` to the service that's missing it and `docker compose up -d` (it re-creates that container). Then `nimbus reboot vps1` from your laptop, wait a little, and check the site again.",
      "For backups, as deploy: `mkdir -p ~/backups`, then `crontab -e` with a line like `0 3 * * * cd /srv/catshop && /usr/bin/docker compose exec -T db pg_dump -U catshop catshop > /home/deploy/backups/catshop.sql 2>> /home/deploy/backups/error.log`. `timewarp 03:01`, then copy it off: `scp deploy@vps1:backups/catshop.sql ~/` from your laptop."
    ],
    solution: ["curl -s https://catshop.example/health", "ssh deploy@vps1", "cd /srv/catshop", "docker compose ps -a", "grep -n restart compose.yaml", "nano compose.yaml", { edit: "/srv/catshop/compose.yaml", text: VPS_COMPOSE }, "grep -n restart compose.yaml", "docker compose up -d", "docker compose ps", "exit", "nimbus reboot vps1", "sleep 20", "curl -s https://catshop.example/health", "ssh deploy@vps1", "mkdir -p ~/backups", { run: () => "echo '0 3 * * * cd /srv/catshop && /usr/bin/docker compose exec -T db pg_dump -U catshop catshop > /home/deploy/backups/catshop.sql 2>> /home/deploy/backups/error.log' | crontab -" }, "crontab -l", "timewarp 03:01", "ls -l ~/backups", "head -3 ~/backups/catshop.sql", "exit", "scp deploy@vps1:backups/catshop.sql ~/catshop-nightly.sql", { answer: "unless-stopped" }],
    debrief: "Reboots, disk failures and bad deletes are when you find out what you never tested. A restart policy and a real reboot test take two minutes; backups only count once they run on their own and live somewhere else (and, next step, once you've practised restoring them)."
  });

  /* ================= Stage 6: Infrastructure as Code ================= */
  const DOCS = "/home/dev/infra/docs";
  const DOCS_TF_OLD = "provider \"aws\" {\n  region = \"eu-central-1\"\n}\n\nresource \"aws_security_group\" \"web\" {\n  name = \"docs-web\"\n\n  ingress {\n    from_port   = 80\n    to_port     = 80\n    protocol    = \"tcp\"\n    cidr_blocks = [\"0.0.0.0/0\"]\n  }\n\n  egress {\n    from_port   = 0\n    to_port     = 0\n    protocol    = \"-1\"\n    cidr_blocks = [\"0.0.0.0/0\"]\n  }\n}\n\nresource \"aws_instance\" \"web\" {\n  ami                    = \"ami-0ubuntu2404\"\n  instance_type          = \"t3.micro\"\n  vpc_security_group_ids = [aws_security_group.web.id]\n\n  tags = {\n    Name        = \"docs-staging\"\n    Environment = \"staging\"\n  }\n}\n\noutput \"public_ip\" {\n  value = aws_instance.web.public_ip\n}\n";
  // the teammate's refactor: variables used but never declared, and no backend yet
  const DOCS_TF_NEW = DOCS_TF_OLD.replace("  instance_type          = \"t3.micro\"", "  instance_type          = var.instance_type").replace("    Name        = \"docs-staging\"\n    Environment = \"staging\"", "    Name        = \"docs-${var.environment}\"\n    Environment = var.environment");
  const DOCS_BACKEND = "terraform {\n  backend \"s3\" {\n    bucket         = \"catshop-tfstate\"\n    key            = \"docs/terraform.tfstate\"\n    region         = \"eu-central-1\"\n    dynamodb_table = \"terraform-locks\"\n  }\n}\n\n";
  const docsSg = w => Object.values((w.aws || {}).sgs || {}).find(g => g.name === "docs-web");
  review({
    id: "rv6", stage: 6, icon: "R6", title: "Half-finished refactor, plus a console click", xp: 210, par: 25,
    ticket: { id: "OPS-881", sev: "P3", from: "Security review + Kai's handover note", via: "Jira", title: "docs-staging: SSH open to the world; Terraform in ~/infra/docs is broken" },
    story: "The docs site's staging server is managed by Terraform in `~/infra/docs`. Kai started a refactor to use variables and went on holiday mid-way: the code doesn't validate any more. Meanwhile, someone debugging last week opened SSH (port 22) to the whole internet on its security group, in the AWS console. Kai's note says: \"state is still local, please move it to the team's S3 bucket like the other projects\". Make code, state and cloud agree again, without re-creating the server.",
    env: [["Code", "`~/infra/docs`"], ["State bucket", "`catshop-tfstate` (lock table `terraform-locks`)"], ["AWS", "your laptop has sandbox admin credentials [sim]"]],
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
        FS.write(lap, DOCS + "/NOTES.md", "# docs infra\n\n- [x] use variables for environment and instance type\n- [ ] declare them (variables.tf) + terraform.tfvars  <- I stopped here\n- [ ] move state to s3://catshop-tfstate (key docs/terraform.tfstate, lock table terraform-locks)\n\n-- Kai\n", { o: "dev" });
        w.flags.rv6Inst = inst ? inst.id : "none";
      }
      E.cd(w, DOCS);
      return "You're in `~/infra/docs`. Start with `cat NOTES.md` and `terraform validate`.";
    },
    tasks: [
      { id: "valid", m: "s6-state", text: "The code validates: `environment` and `instance_type` are declared in `variables.tf`, and `terraform.tfvars` sets the environment", check: (w, H) => { const lap = w.hosts.laptop; return /variable\s+"environment"/.test(FS.read(lap, DOCS + "/variables.tf") || "") && /variable\s+"instance_type"/.test(FS.read(lap, DOCS + "/variables.tf") || "") && /environment\s*=\s*"staging"/.test(FS.read(lap, DOCS + "/terraform.tfvars") || "") && H.out(/^terraform validate/, /Success/); } },
      { id: "remote", m: "s6-state", text: "The state lives in S3 (`catshop-tfstate`, key `docs/terraform.tfstate`, with the lock table), not on your laptop", check: w => { const b = w.aws && w.aws.buckets["catshop-tfstate"]; const o = b && b.objects["docs/terraform.tfstate"]; return !!o && /docs-web/.test(o.body || o.c || JSON.stringify(o)) && !FS.read(w.hosts.laptop, DOCS + "/terraform.tfstate"); } },
      { id: "ssh", m: "s6-state", text: "Port 22 is closed again on `docs-web`, and the same server is still running (nothing was destroyed)", check: w => { const sg = docsSg(w); const inst = w.aws && w.aws.instances[w.flags.rv6Inst]; return !!sg && !sg.ingress.some(r => r.from_port <= 22 && r.to_port >= 22) && sg.ingress.some(r => r.from_port <= 80 && r.to_port >= 80) && !!inst && inst.state !== "terminated"; } },
      { id: "clean", m: "s6-tf101", text: "`terraform plan` says there is nothing to change: code, state and cloud agree", check: (w, H) => { const L = H.logs().filter(l => /^terraform plan/.test(l.cmd)); const last = L[L.length - 1]; return !!last && /No changes/.test(last.out) && !!docsSg(w) && !docsSg(w).ingress.some(r => r.from_port <= 22 && r.to_port >= 22); } }
    ],
    quiz: { q: "Which file holds everything Terraform knows about your real resources (and can contain secrets, so it never goes in git)?", a: /^(terraform\.)?tfstate$|^terraform\.tfstate$/i, why: "`terraform.tfstate` maps your code to real resource IDs and stores their attributes, sometimes including passwords. That's why teams keep it in a locked, versioned, access-controlled backend like S3 + DynamoDB instead of on laptops or in git." },
    hints: [
      "`terraform validate` names the missing variables. Write `variables.tf` with `variable \"environment\"` and `variable \"instance_type\"` (default `t3.micro`), and `terraform.tfvars` with `environment = \"staging\"`. Then `terraform plan`: it should only want to remove the port 22 rule (that's the drift), not replace the instance.",
      "For remote state, add a `terraform { backend \"s3\" { ... } }` block (bucket, key `docs/terraform.tfstate`, region, `dynamodb_table`), then `terraform init -migrate-state` and answer yes. Afterwards the local `terraform.tfstate` should be gone (Terraform leaves a backup you can delete).",
      "`terraform apply` puts the security group back the way the code says (removing port 22). Run `terraform plan` once more: \"No changes\" means code, state and cloud agree."
    ],
    solution: ["cat NOTES.md", "terraform validate", "nano variables.tf", { edit: DOCS + "/variables.tf", text: "variable \"environment\" {\n  description = \"Which environment this is\"\n  type        = string\n}\n\nvariable \"instance_type\" {\n  type    = string\n  default = \"t3.micro\"\n}\n" }, "nano terraform.tfvars", { edit: DOCS + "/terraform.tfvars", text: "environment = \"staging\"\n" }, "terraform validate", "terraform plan", "nano backend.tf", { edit: DOCS + "/backend.tf", text: DOCS_BACKEND }, "terraform init -migrate-state", "yes", "rm -f terraform.tfstate terraform.tfstate.backup", "terraform apply -auto-approve", "terraform plan", { answer: "terraform.tfstate" }],
    debrief: "Drift (a console click) and a half-done refactor are the two most common ways Terraform repos rot. The safe loop is always the same: validate, plan, read the plan (\"update in-place\" is fine, \"must be replaced\" deserves a pause), apply, plan again until it says No changes."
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
    ticket: { id: "INC-2188", sev: "P2", from: "CloudWatch alarm + customer emails", via: "#incidents", title: "shop-lb: UnHealthyHostCount = 3, intermittent 502s" },
    story: "CatShop runs on three app servers behind an Application Load Balancer, all from Terraform in `~/infra/shop-lb`. Since yesterday's \"tidy-up\" the alarm says every target is unhealthy, yet the site mostly works, and about one request in three fails with a 502. A security scan also says the app servers' port 3000 is open to the whole internet. Find out what the load balancer is really doing, fix it in code, and get back to three healthy servers.",
    env: [["Code", "`~/infra/shop-lb` (Terraform)"], ["Load balancer", "`terraform output -raw lb_dns`"], ["Targets", "`aws elbv2 describe-target-health --target-group-arn $(terraform output -raw target_group_arn)`"]],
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
      { id: "hc", m: "s7-alb", text: "The target group's health check asks the app for a page it really serves", check: w => { const tg = slbTg(w); return !!tg && /^\/health(z)?$/.test((tg.health_check || {}).path || ""); } },
      { id: "replace", m: "s7-alb", text: "The broken server was replaced (by Terraform), and three targets are healthy", check: w => { const ts = slbTargets(w).filter(t => !t.dead); return ts.length >= 3 && ts.filter(t => t.health === "healthy").length >= 3 && !ts.some(t => t.target_id === w.flags.rv7Bad); } },
      { id: "noerr", m: "s7-alb", text: "Requests through the load balancer all succeed (no more 502s)", check: (w, H) => { const lb = slbLb(w); if (!lb) return false; for (let i = 0; i < 6; i++) if (H.req("laptop", `http://${lb.dns_name}/health`).status !== 200) return false; return true; } },
      { id: "sg", m: "s7-alb", text: "The app servers' port 3000 only accepts traffic from the load balancer's security group", check: w => { const g = slbAppSg(w); return !!g && !g.ingress.some(r => (r.cidr_blocks || []).includes("0.0.0.0/0") && r.from_port <= 3000 && r.to_port >= 3000) && g.ingress.some(r => (r.security_groups || []).length && r.from_port <= 3000 && r.to_port >= 3000); } }
    ],
    quiz: { q: "When every target in a target group is unhealthy, what does an ALB do with requests?", a: /all|fail(s|ing)?[- ]open|every target|anyway|still sends/i, why: "It fails open: with no healthy targets it routes to all of them, on the theory that some answer beats none. That's why the site mostly worked with a wrong health-check path, and why the one truly broken server still got a third of the traffic." },
    hints: [
      "`describe-target-health` gives a reason per target. Compare the health check path in `main.tf` with what the app serves (`curl` the load balancer on `/health`). If every target is unhealthy, the ALB sends traffic to all of them anyway.",
      "Fix `path` in the `health_check` block and `terraform apply`. Then look again: two targets go healthy and one stays unhealthy, because its app really is down. The fix for a broken \"cattle\" server is to replace it, not repair it: terminate it (`aws ec2 terminate-instances --instance-ids <id>`) and let `terraform apply` create a new one. (Real Terraform can also do it in one step with `terraform apply -replace='aws_instance.app[1]'`.)",
      "For port 3000, the `shop-app` security group should use `security_groups = [aws_security_group.lb.id]` instead of `cidr_blocks = [\"0.0.0.0/0\"]`. Apply, wait for the health checks (`sleep 24`), then curl the load balancer a few times."
    ],
    solution: ["for i in $(seq 1 6); do curl -s -o /dev/null -w '%{http_code}\\n' http://$(terraform output -raw lb_dns)/; done", "aws elbv2 describe-target-health --target-group-arn $(terraform output -raw target_group_arn)", "grep -n -A3 health_check main.tf", "curl -s http://$(terraform output -raw lb_dns)/health", "nano main.tf", { edit: SLB + "/main.tf", text: SLB_GOOD }, "terraform plan", "terraform apply -auto-approve", "sleep 24", "aws elbv2 describe-target-health --target-group-arn $(terraform output -raw target_group_arn)", { run: w => `aws ec2 terminate-instances --instance-ids ${w.flags.rv7Bad}` }, "sleep 30", "terraform apply -auto-approve", "sleep 24", "aws elbv2 describe-target-health --target-group-arn $(terraform output -raw target_group_arn)", "for i in $(seq 1 6); do curl -s -o /dev/null -w '%{http_code}\\n' http://$(terraform output -raw lb_dns)/; done", { answer: "it fails open and sends traffic to all targets" }],
    debrief: "A wrong health check is worse than none: it hides the one server that's really broken. Health checks should hit a cheap endpoint the app actually serves, security groups should chain (LB to app) instead of opening ports to the world, and broken servers are replaced, not nursed."
  });

  /* ================= Stage 8: Kubernetes ================= */
  const KR = "/home/dev/k8s-review/store.yaml";
  const STORE = "apiVersion: v1\nkind: Namespace\nmetadata:\n  name: store\n---\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: shop\n  namespace: store\nspec:\n  replicas: 2\n  selector:\n    matchLabels:\n      app: shop\n  template:\n    metadata:\n      labels:\n        app: shop\n    spec:\n      containers:\n        - name: shop\n          image: catshop/shop:2.1.0\n          ports:\n            - containerPort: 3000\n          resources:\n            requests:\n              memory: 96Mi\n            limits:\n              memory: 128Mi\n---\napiVersion: v1\nkind: Service\nmetadata:\n  name: shop\n  namespace: store\nspec:\n  selector:\n    app: shop-web\n  ports:\n    - port: 80\n      targetPort: 3000\n";
  const STORE_FIXED = STORE.replace("image: catshop/shop:2.1.0", "image: catshop/shop:2.1").replace("            requests:\n              memory: 96Mi\n            limits:\n              memory: 128Mi", "            requests:\n              cpu: 100m\n              memory: 192Mi\n            limits:\n              memory: 256Mi").replace("app: shop-web", "app: shop");
  const kc = w => w.k8s && w.k8s.clusters.catshop;
  const storePods = c => c ? K.list(c, "Pod", "store").filter(p => K.match({ app: "shop" }, p.metadata.labels) && !p.deleting) : [];
  review({
    id: "rv8", stage: 8, icon: "R8", title: "The cluster before the TV advert", xp: 230, par: 30,
    ticket: { id: "INC-2214", sev: "P1", from: "Head of marketing", via: "#launch", title: "New shop in namespace `store` isn't serving; TV advert airs at 20:00" },
    story: "The team moved the new storefront into its own namespace, `store`, in the `catshop` kind cluster. The manifests are in `~/k8s-review/store.yaml`. Nothing works: the pods aren't happy and the Service goes nowhere. On top of that, marketing expects a traffic spike from tonight's TV advert, and nobody set up autoscaling. Get the storefront serving, ready to scale between 2 and 6 pods at 70% CPU, and make sure the fixes live in the manifest file, not only in the cluster.",
    env: [["Cluster", "kind `catshop` (context `kind-catshop`)"], ["Namespace", "`store`"], ["Manifests", "`~/k8s-review/store.yaml`"], ["Images in the cluster", "`catshop/shop:2.1`"]],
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
      { id: "pods", m: "s8-resources", text: "Both `shop` pods are Running, Ready and stay up (no more restarts)", check: w => { const c = kc(w), d = c && K.get(c, "Deployment", "store", "shop"); const ps = storePods(c); return !!d && ps.length >= 2 && ps.every(p => K.ready(p) && K.res(p).limMem >= 200 && w.tick - (p.status.started ?? w.tick) >= 6); } },
      { id: "svc", m: "s8-svcdebug", text: "The `shop` Service has endpoints, and `http://shop.store/health` answers from inside the cluster", check: (w, H) => { const c = kc(w), ep = c && K.get(c, "Endpoints", "store", "shop"); return !!(ep && ep.subsets && ep.subsets[0] && ep.subsets[0].addresses.length) && H.logs().some(l => /kubectl\s+(exec|run)\b/.test(l.cmd) && /shop\.store\b/.test(l.cmd) && /"status":"ok"/.test(l.out)); } },
      { id: "hpa", m: "s8-hpa", text: "An autoscaler keeps `shop` between 2 and 6 replicas at 70% CPU, and it can measure CPU (not `<unknown>`)", check: w => { const c = kc(w), h = c && K.get(c, "HorizontalPodAutoscaler", "store", "shop"); return !!h && h.spec.scaleTargetRef.name === "shop" && (h.spec.minReplicas ?? 1) === 2 && h.spec.maxReplicas === 6 && K.hpaTarget(h) === 70 && !!c.metrics && h.status && h.status.util != null; } },
      { id: "file", m: "s8-config", text: "`~/k8s-review/store.yaml` has every fix (image, memory, CPU request, Service selector), so re-applying it won't undo your work", check: w => { const t = FS.read(w.hosts.laptop, KR); const y = t && Parse.yaml(t); if (!y || !y.ok) return false; const d = y.docs.find(x => x && x.kind === "Deployment"), sv = y.docs.find(x => x && x.kind === "Service"); const ct = d && d.spec.template.spec.containers[0], r = (ct && ct.resources) || {}; return !!ct && ct.image === "catshop/shop:2.1" && K.memMi((r.limits || {}).memory) >= 200 && K.cpu((r.requests || {}).cpu) > 0 && !!sv && (sv.spec.selector || {}).app === "shop"; } }
    ],
    quiz: { q: "Which `kubectl logs` flag shows the output of the container that crashed, before its restart?", a: /^(--previous|-p)$/, why: "`kubectl logs <pod> --previous` (or `-p`) reads the last terminated container. Without it you see the fresh container, which usually hasn't failed yet." },
    hints: [
      "Go layer by layer: `kubectl get pods -n store` (status), `kubectl describe pod -n store <pod>` (events and Last State), then the Service: `kubectl get endpoints shop -n store` vs `kubectl get pods -n store --show-labels`.",
      "The image tag in the manifest doesn't exist in the cluster (ImagePullBackOff): it's `catshop/shop:2.1`. Once it pulls, the pods get OOMKilled: the app needs about 170Mi, so give it `requests.memory: 192Mi`, `limits.memory: 256Mi`. The Service selector says `app: shop-web`, the pods are `app: shop`.",
      "The HPA measures CPU as a percentage of the request, so add `requests.cpu: 100m`, install metrics-server (`kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml`), then `kubectl autoscale deployment shop -n store --cpu-percent=70 --min=2 --max=6`. Prove the Service with `kubectl exec -n store deploy/shop -- wget -qO- http://shop.store/health`."
    ],
    solution: ["kubectl get all -n store", { run: w => `kubectl describe pod -n store ${(storePods(kc(w))[0] || { metadata: { name: "shop" } }).metadata.name}` }, "kubectl get endpoints shop -n store", "kubectl get pods -n store --show-labels", "nano store.yaml", { edit: KR, text: STORE_FIXED }, "kubectl apply -f store.yaml", "sleep 30", "kubectl get pods -n store", "kubectl get endpoints shop -n store", "kubectl exec -n store deploy/shop -- wget -qO- http://shop.store/health", "kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml", "kubectl autoscale deployment shop -n store --cpu-percent=70 --min=2 --max=6", "sleep 40", "kubectl get hpa -n store", { answer: "--previous" }],
    debrief: "Three classic failures stacked: a tag that doesn't exist (ImagePullBackOff), a memory limit below what the app needs (OOMKilled), and a Service selector that matches nothing (no endpoints). Fixing the YAML, not just the live objects, is what keeps the next deploy from bringing them all back."
  });

  /* ================= Stage 9: Observability ================= */
  const ALERTS_BROKEN = ALERTS.replace(/http_requests_total/g, "http_request_total").replace("for: 30s", "for: 30m");
  const obsCtr = (w, svc) => Object.values(w.hosts.laptop.docker ? w.hosts.laptop.docker.ctrs : {}).find(c => c.project === "catshop" && c.svc === svc && c.state === "running");
  review({
    id: "rv9", stage: 9, icon: "R9", title: "The page that never came", xp: 220, par: 25,
    ticket: { id: "PM-0412", sev: "P2", from: "Postmortem action item", via: "Confluence", title: "DB outage last night lasted 22 min; nobody was paged" },
    story: "Last night CatShop's database stopped for 22 minutes. Customers noticed; the on-call didn't, because no page came, even though `HighErrorRate` is \"set up\" in `~/catshop/monitoring/alerts.yml` and Alertmanager is running. There may be more than one reason. The postmortem's action item is yours: find out why the alert stayed silent, fix it, and prove it works with a game-day drill. Break the database on purpose, get paged, find the failing requests in the logs, then restore service and watch the alert resolve.",
    env: [["Stack", "`~/catshop` (Compose: web, db, prometheus, alertmanager, loki, promtail)"], ["Rules", "`~/catshop/monitoring/alerts.yml`"], ["Tools", "`promtool`, `amtool`, `logcli`, `hey`"], ["Pager", "pages appear in the terminal"]],
    setup(w) {
      E.monitoring(w, { n: 2 }); const lap = w.hosts.laptop;
      if (!w.flags.rv9Broken) {
        FS.write(lap, MONDIR + "/alerts.yml", ALERTS_BROKEN, { o: "dev" }); FS.write(lap, MONDIR + "/prometheus.yml", PROM3, { o: "dev" }); FS.write(lap, MONDIR + "/alertmanager.yml", AM, { o: "dev" }); FS.write(lap, REPO + "/compose.yaml", COMPOSE_ALL, { o: "dev" });
        const x = Sim.ctx(w, { host: "laptop", user: "dev", cwd: REPO, env: { HOME: "/home/dev" } }); Sim.docker.compose(x, ["up", "-d"]); Sim.docker.compose(x, ["restart", "prometheus"]);
        for (let i = 0; i < 4; i++) Sim.tick(w, 1);
        // the classic: a "temporary" silence from a noisy migration, set for 30 days and forgotten
        const am = obsCtr(w, "alertmanager"); if (am && am.obs) am.obs.am.silences.push({ id: "5be0c3d1-7a2f-4e19-9c3b-2f6a8d41e7c0", matchers: [{ k: "alertname", v: "HighErrorRate" }], until: w.tick + 30 * 43200, comment: "noisy during db migration, remove after", by: "kai" });
        w.flags.rv9Broken = w.tick;
      }
      E.cd(w, REPO);
      return "You're in `~/catshop`. Start with `cat monitoring/alerts.yml` and ask Prometheus what it thinks: `promtool query instant http://localhost:9090 'up'`.";
    },
    tasks: [
      { id: "rule", m: "s9-alerts", text: "Prometheus has a `HighErrorRate` rule that uses metrics that really exist and fires within a minute", check: w => { const c = obsCtr(w, "prometheus"); const r = c && c.obs && c.obs.rules.find(q => q.alert === "HighErrorRate"); return !!r && /http_requests_total/.test(r.expr || "") && !/http_request_total/.test(r.expr || "") && (r.forTicks ?? 0) <= 30; } },
      { id: "paged", m: "s9-alerts", text: "Drill: with the database stopped and traffic flowing, `HighErrorRate` pages the on-call (you)", check: (w, H) => (w.pager || []).some(p => p.name === "HighErrorRate" && p.status === "firing" && p.t >= H.t0) },
      { id: "logs", m: "s9-logs", text: "During the drill, you found the failing requests in Loki (status 500 and up)", check: (w, H) => H.logs().some(l => /logcli\s+query/.test(l.cmd) && /"status":5\d\d|status=5\d\d/.test(l.out)) },
      { id: "resolved", m: "s9-metrics", text: "The database is back and the alert has resolved on its own", check: w => { const c = obsCtr(w, "prometheus"); const a = c && c.obs && c.obs.alerts.HighErrorRate; return !!a && a.firedAt != null && a.firedAt >= (w.flags.rv9Broken ?? 0) && a.state === "inactive" && !!obsCtr(w, "db"); } }
    ],
    quiz: { q: "In an alert rule, what does `for: 30s` mean?", a: /true|hold|met|pending|before (it )?fir|keep|last|continu|wait/i, why: "The expression must stay true for 30 seconds (the alert is \"pending\" meanwhile) before it fires. It filters out blips. `for: 30m` meant a 22-minute outage could never page anyone." },
    hints: [
      "Ask Prometheus about the rule's expression directly: `promtool query instant http://localhost:9090 '<expr>'`. An empty result means the metric name doesn't exist; compare with `curl -s localhost:8080/metrics`. Then look at `for:` and the length of last night's outage. And remember Alertmanager can be told to stay quiet: `amtool silence query`.",
      "Fix the metric name (`http_requests_total`) and set `for: 30s` in `monitoring/alerts.yml`, check it with `promtool check rules monitoring/alerts.yml`, then `docker compose restart prometheus` so it loads the file. A forgotten 30-day silence still swallows the page: `amtool silence expire <ID>`.",
      "Drill: `docker compose stop db`, then `hey -n 1000 -c 50 http://localhost:8080/api/orders`, wait ~30s. While it's firing: `logcli query '{service=\"web\"} | json | status >= 500' --limit 5`. Then `docker compose start db`, send normal traffic (`hey -n 1000 http://localhost:8080/api/toys`) and wait for the rate to drop."
    ],
    solution: ["cat monitoring/alerts.yml", "promtool query instant http://localhost:9090 'sum(rate(http_request_total[1m]))'", "curl -s localhost:8080/metrics | grep http_requests_total | head -3", "nano monitoring/alerts.yml", { edit: MONDIR + "/alerts.yml", text: ALERTS }, "promtool check rules monitoring/alerts.yml", "docker compose restart prometheus", "amtool silence query", "for id in $(amtool silence query | awk 'NR>1 {print $1}'); do amtool silence expire $id; done", "amtool silence query", "hey -n 200 http://localhost:8080/api/toys", "docker compose stop db", "hey -n 1000 -c 50 http://localhost:8080/api/orders", "sleep 30", "amtool alert query", "logcli query '{service=\"web\"} | json | status >= 500' --limit 5", "docker compose start db", "hey -n 1000 http://localhost:8080/api/toys", "sleep 60", "amtool alert query", { answer: "the condition must stay true for 30 seconds before the alert fires" }],
    debrief: "An alert you've never seen fire is a hypothesis, not a safety net. Typos in metric names fail silently (the query just returns nothing), a `for:` longer than your typical outage means it can never page, and a \"temporary\" silence with no end date quietly turns paging off. Game-day drills are how teams find this before customers do."
  });

  /* ================= Stage 10: Cloud depth (AWS) ================= */
  const RB_OLD = "AKIA3OLDREPORTBOT001", RB_NEW = "AKIA3NEWREPORTBOT002";
  const RB_POLICY = '{\n  "Version": "2012-10-17",\n  "Statement": [\n    {\n      "Effect": "Allow",\n      "Action": "s3:GetObject",\n      "Resource": "arn:aws:s3:::catshop-reports/*"\n    },\n    {\n      "Effect": "Allow",\n      "Action": "s3:ListBucket",\n      "Resource": "arn:aws:s3:::catshop-reports"\n    }\n  ]\n}\n';
  const sgNamed = (w, n) => Object.values((w.aws || {}).sgs || {}).find(g => g.name === n);
  const openTo = (g, port) => !!g && g.ingress.some(r => r.from_port <= port && r.to_port >= port && (r.cidr_blocks || []).includes("0.0.0.0/0"));
  review({
    id: "rv10", stage: 10, icon: "R10", title: "The audit finds two open doors", xp: 230, par: 25,
    ticket: { id: "SEC-117", sev: "P2", from: "External security audit", via: "PDF report", title: "Findings 3 and 7: over-privileged IAM user, database exposed to the internet" },
    story: "An external audit of the AWS account came back with two findings to close this week. **Finding 3:** the IAM user `report-bot`, which only needs to read files from the `catshop-reports` bucket, has `AmazonS3FullAccess` (it could delete every bucket) and an access key nobody has used in ten months. **Finding 7:** the `reports-db` instance's security group accepts Postgres and SSH from the whole internet; only the reporting app (security group `reports-app-sg`) should reach Postgres, and nobody should SSH in from the internet. Close both findings and prove it.",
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
      return "Work in `~/infra/audit`. Start with `aws iam list-attached-user-policies --user-name report-bot` and `aws ec2 describe-security-groups`.";
    },
    tasks: [
      { id: "key", m: "s10-iam", text: "report-bot's stale access key is deactivated and deleted; the key in use still exists", check: w => { const u = w.aws && w.aws.iam.users["report-bot"]; return !!u && !u.keys.some(k => k.id === RB_OLD) && u.keys.some(k => k.id === RB_NEW && k.status === "Active"); } },
      { id: "least", m: "s10-iam", text: "report-bot can only read `catshop-reports` (your own policy, no wildcards in actions, no S3FullAccess), proven with the policy simulator", check: (w, H) => { const A = w.aws, u = A && A.iam.users["report-bot"]; if (!u || !u.policies.length) return false; const ok = u.policies.every(p => { const d = (A.iam.policies[p] || {}).doc; const j = JSON.stringify(d || {}); return !!d && !(A.iam.policies[p] || {}).aws && /catshop-reports/.test(j) && !/"(s3:)?\*"/.test(j) && !/s3:(Delete|Put)/.test(j); }); return ok && H.out(/simulate-principal-policy.*report-bot/, /implicitDeny/) && H.out(/simulate-principal-policy.*report-bot/, /"allowed"/); } },
      { id: "pg", m: "s10-vpc", text: "Postgres on reports-db accepts connections only from `reports-app-sg`, not from the internet", check: w => { const db = sgNamed(w, "reports-db-sg"), app = sgNamed(w, "reports-app-sg"); return !!db && !!app && !openTo(db, 5432) && db.ingress.some(r => r.from_port <= 5432 && r.to_port >= 5432 && (r.security_groups || []).includes(app.id)); } },
      { id: "ssh", m: "s10-vpc", text: "SSH to reports-db is closed to the internet, and you proved Postgres now times out from your laptop", check: (w, H) => { const db = sgNamed(w, "reports-db-sg"); return !!db && !openTo(db, 22) && H.logs().some(l => l.host === "laptop" && /^nc\b.*5432/.test(l.cmd) && /timed out/.test(l.out)); } }
    ],
    quiz: { q: "In AWS IAM, if one policy allows an action and another explicitly denies it, which wins?", a: /deny/i, why: "An explicit Deny always wins. Otherwise access needs an explicit Allow; anything not allowed is an implicit deny. That's what `simulate-principal-policy` shows as `allowed`, `implicitDeny` or `explicitDeny`." },
    hints: [
      "Finding 3: `aws iam list-access-keys --user-name report-bot` and `aws iam get-access-key-last-used --access-key-id <id>` for each key. Deactivate the old one (`update-access-key ... --status Inactive`), then delete it.",
      "Write a policy that only allows `s3:GetObject` on `arn:aws:s3:::catshop-reports/*` (and `s3:ListBucket` on the bucket), `aws iam create-policy`, attach it, detach `AmazonS3FullAccess`, then `aws iam simulate-principal-policy --policy-source-arn arn:aws:iam::123456789012:user/report-bot --action-names s3:GetObject s3:DeleteBucket --resource-arns arn:aws:s3:::catshop-reports/2026/11/sales.csv`.",
      "Finding 7: `aws ec2 revoke-security-group-ingress` for 5432 and 22 from `0.0.0.0/0` on `reports-db-sg`, then `authorize-security-group-ingress --protocol tcp --port 5432 --source-group <reports-app-sg id>`. Prove it with `nc -zv -w 3 <reports-db public IP> 5432` from your laptop."
    ],
    solution: ["cd ~/infra/audit", "aws iam list-attached-user-policies --user-name report-bot", "aws iam list-access-keys --user-name report-bot", `aws iam get-access-key-last-used --access-key-id ${RB_OLD}`, `aws iam get-access-key-last-used --access-key-id ${RB_NEW}`, `aws iam update-access-key --user-name report-bot --access-key-id ${RB_OLD} --status Inactive`, `aws iam delete-access-key --user-name report-bot --access-key-id ${RB_OLD}`, "nano reports-read.json", { edit: "/home/dev/infra/audit/reports-read.json", text: RB_POLICY }, "aws iam create-policy --policy-name catshop-reports-read --policy-document file://reports-read.json", "aws iam attach-user-policy --user-name report-bot --policy-arn arn:aws:iam::123456789012:policy/catshop-reports-read", "aws iam detach-user-policy --user-name report-bot --policy-arn arn:aws:iam::aws:policy/AmazonS3FullAccess", "aws iam simulate-principal-policy --policy-source-arn arn:aws:iam::123456789012:user/report-bot --action-names s3:GetObject s3:DeleteBucket --resource-arns arn:aws:s3:::catshop-reports/2026/11/sales.csv", "aws ec2 describe-security-groups --query 'SecurityGroups[].[GroupName,IpPermissions]'", `nc -zv -w 3 ${qIp("reports-db", "PublicIpAddress")} 5432`, `aws ec2 revoke-security-group-ingress --group-id ${qSg("reports-db-sg")} --protocol tcp --port 5432 --cidr 0.0.0.0/0`, `aws ec2 revoke-security-group-ingress --group-id ${qSg("reports-db-sg")} --protocol tcp --port 22 --cidr 0.0.0.0/0`, `aws ec2 authorize-security-group-ingress --group-id ${qSg("reports-db-sg")} --protocol tcp --port 5432 --source-group ${qSg("reports-app-sg")}`, `nc -zv -w 3 ${qIp("reports-db", "PublicIpAddress")} 5432`, { answer: "the explicit deny" }],
    debrief: "Audit findings are closed with evidence, not promises: the simulator output shows what the user can and can't do, and a timed-out `nc` shows the port is really closed. Least privilege and \"private by default\" networking turn a leaked key or a scanned IP into a non-event."
  });
}
