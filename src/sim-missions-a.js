/* ===================== Academy missions: stages 0–3 =====================
   Linux, servers & SSH, networking, containers. Every task is checked against the world's state
   (or, for "look around" tasks, against the commands you ran). */
Sim.stages = [
  { n: 0, icon: "🐧", title: "Terminal & Linux", blurb: "Files, pipes, permissions and processes." },
  { n: 1, icon: "🔑", title: "Servers & SSH", blurb: "Keys, users, sudo, sshd, firewalls and systemd." },
  { n: 2, icon: "🌐", title: "Networking", blurb: "IPs, ports, DNS, reverse proxies, HTTPS and load balancers." },
  { n: 3, icon: "🐳", title: "Containers", blurb: "Dockerfiles, images, Compose, Postgres and backups." },
  { n: 4, icon: "🤖", title: "CI/CD hardening", blurb: "Pipelines, scan gates, PRs, approvals and rollbacks." },
  { n: 5, icon: "🏠", title: "Self-hosting", blurb: "Your own VPS: Compose + Caddy + Postgres, deployed by CI over SSH." },
  { n: 6, icon: "🏗️", title: "Infrastructure as Code", blurb: "Terraform and Ansible: rebuild everything with one command." },
  { n: 7, icon: "⚖️", title: "Cloud load balancing", blurb: "N servers behind a cloud LB, health checks and healing." },
  { n: 8, icon: "☸️", title: "Kubernetes", blurb: "Pods to GitOps: probes, rollouts, debugging, Helm and Argo CD." },
  { n: 9, icon: "📈", title: "Observability", blurb: "Metrics, logs, alerts, SLOs and error budgets." },
  { n: 10, icon: "☁️", title: "Cloud depth (AWS)", blurb: "IAM, VPCs, security groups, OIDC and EKS." },
  { n: 11, icon: "🔥", title: "Game days", blurb: "Real incidents: get paged, investigate, fix, find the root cause." }
];
const M = m => { Sim.missions.push(m); return m; };
const laptopFile = (w, p) => FS.read(w.hosts.laptop, p);
const journalSince = (w, host, re, t0) => !!w.hosts[host] && w.hosts[host].journal.some(e => e.t >= t0 && re.test(e.msg));
Sim.helpersExtra = {
  ordersRows(w) { const d = w.hosts.laptop.docker; const c = Object.values(d.ctrs).find(c => c.project === "catshop" && c.svc === "db" && c.state === "running"); if (!c) return -1; const p = c.procs.find(q => q.kind === "pg"); const db = p && p.pg.vol.data.dbs && p.pg.vol.data.dbs.catshop; return db && db.tables.orders ? db.tables.orders.rows.length : 0; },
  img(w, ref) { const d = w.hosts.laptop.docker; return Sim.docker.findImage(d, ref); },
  running(w, pred) { return Object.values(w.hosts.laptop.docker.ctrs).filter(c => c.state === "running" && pred(c)); }
};
const HX = Sim.helpersExtra;

/* ---------- Stage 0 ---------- */
M({
  id: "s0-first-day", stage: 0, icon: "🧭", title: "First day on the command line", xp: 60,
  story: "CatShop's app crashed overnight. Your teammate left the logs in a folder called incident on your laptop, plus a note. Find out how many errors there were, save them for the post-mortem, and tidy up.",
  why: "Servers have no mouse. Moving around, reading files and chaining small tools together with pipes is how you'll investigate every problem from now on.",
  setup(w) {
    Sim.ensure.home(w);
    const lap = w.hosts.laptop, dir = "/home/dev/incident";
    if (!FS.get(lap, dir + "/app.log")) {
      const lines = []; let errs = 0;
      const msgs = { INFO: ["GET /api/toys 200 12ms", "GET /health 200 2ms", "cart updated", "user signed in", "GET / 200 8ms"], WARN: ["slow query (812ms)", "retrying payment provider", "cache miss storm"], ERROR: ["payment provider timeout", "TypeError: Cannot read properties of undefined (reading 'price')", "db connection refused", "out of memory"] };
      for (let i = 0; i < 140; i++) { const r = Sim.rand(w); const lvl = r < 0.12 ? "ERROR" : r < 0.25 ? "WARN" : "INFO"; if (lvl === "ERROR") errs++; lines.push(`2026-12-01T${p2(Math.floor(i / 6))}:${p2((i * 7) % 60)}:${p2((i * 13) % 60)}Z ${lvl.padEnd(5)} ${Sim.pick(w, msgs[lvl])}`); }
      FS.write(lap, dir + "/app.log", lines.join("\n") + "\n", { o: "dev" });
      FS.write(lap, dir + "/notes.txt", "Hi! The app fell over around 03:00.\nCan you count the ERROR lines in app.log, save them to errors.txt,\nand move old.log into an archive folder? Thanks! - Sam\n", { o: "dev" });
      FS.write(lap, dir + "/old.log", "last week's log, keep it but out of the way\n", { o: "dev" });
      FS.write(lap, dir + "/.coffee-order", "oat flat white, extra hot\n", { o: "dev" });
      w.flags.errCount = errs;
    }
    return "Your laptop's terminal is ready. Type `ls` to look around.";
  },
  tasks: [
    { id: "look", text: "Find out where you are and list everything, hidden files too (`pwd`, `ls -la`)", check: (w, H) => H.ran(/^pwd\b/) && H.ran(/\bls\b.*-\w*a/) },
    { id: "note", text: "Go into `incident` and read `notes.txt`", check: (w, H) => H.ran(/\bcat\b.*notes\.txt/) },
    { id: "count", text: "Count the ERROR lines in `app.log` with a pipe: `grep` into `wc -l`", check: (w, H) => H.ran(/grep\b.*ERROR.*\|\s*wc\s+-l|grep\s+-c\b.*ERROR|grep\b.*-c.*ERROR/) },
    { id: "save", text: "Save every ERROR line into `errors.txt` (use `>`)", check: w => { const t = laptopFile(w, "/home/dev/incident/errors.txt"); return !!t && t.trim().split("\n").filter(l => /ERROR/.test(l)).length === w.flags.errCount && !/INFO|WARN/.test(t); } },
    { id: "tidy", text: "Make an `archive` folder and move `old.log` into it", check: w => !!laptopFile(w, "/home/dev/incident/archive/old.log") && !laptopFile(w, "/home/dev/incident/old.log") }
  ],
  quiz: { q: "How many ERROR lines are in app.log?", check: (w, a) => Number(a) === w.flags.errCount, why: "grep finds the lines, wc -l counts them. Small tools, chained with a pipe.", hint: "Run grep ERROR app.log | wc -l in the incident folder." },
  hints: ["`cd incident` moves you into the folder. `cat notes.txt` prints the note.", "`grep ERROR app.log` prints only the matching lines. Add `| wc -l` to count them instead.", "`>` sends output into a file: `grep ERROR app.log > errors.txt`. Then `mkdir archive` and `mv old.log archive/`."],
  solution: ["pwd", "ls -la", "cd incident", "cat notes.txt", "grep ERROR app.log | wc -l", "grep ERROR app.log > errors.txt", "mkdir archive", "mv old.log archive/", { answer: w => w.flags.errCount }]
});
M({
  id: "s0-perms-procs", stage: 0, icon: "🔐", title: "Permissions and runaway processes", xp: 70,
  story: "You're logged in to the team's shared server, devbox. The deploy script won't run, the reports folder belongs to the wrong user, and something is eating 100% of the CPU.",
  why: "\"Permission denied\" and \"the server is slow\" are two of the most common tickets. You fix them with chmod/chown and with ps/top/kill, plus sudo when you need root.",
  setup(w) {
    Sim.ensure.home(w);
    let h = w.hosts.devbox;
    if (!h) {
      h = Sim.ensure.vm(w, "devbox", { ip: "198.51.100.20", priv: "10.0.1.5", vnet: "office", label: "devbox (shared server)" });
      Sim.ensure.user(w, h, "dev", { groups: ["sudo"] }); Sim.ensure.user(w, h, "intern");
      FS.write(h, "/opt/catshop/deploy.sh", "#!/bin/bash\necho \"Deploying CatShop to production...\"\necho \"Copied 14 files. Done!\"\n", { o: "root", m: 0o644 });
      FS.mkdir(h, "/srv/reports"); FS.write(h, "/srv/reports/q3.csv", "month,orders\nJul,412\nAug,388\nSep,450\n"); FS.write(h, "/srv/reports/q4.csv", "month,orders\nOct,501\nNov,622\n");
      FS.write(h, "/home/intern/crunch.py", "while True:\n    pass  # oops: an infinite loop\n", { o: "intern" });
      Sim.spawn(w, h, { user: "intern", cmd: "python3 /home/intern/crunch.py", cpu: 98.7, mem: 1.2, stubborn: true });
      Sim.spawn(w, h, { user: "root", cmd: "/usr/sbin/sshd -D", mem: 0.4 });
      Sim.ensure.authorize(w, h, "dev"); Sim.ensure.etcHosts(w, w.hosts.laptop, "devbox", "198.51.100.20"); Sim.ensure.known(w, "devbox");
    }
    w.sess.stack.push({ host: "devbox", user: "dev", cwd: "/home/dev", env: { HOME: "/home/dev", USER: "dev", PATH: "/usr/bin:/bin" }, ssh: true, sshName: "devbox" });
    return "You're connected to devbox over SSH (type `exit` to go back to your laptop).";
  },
  tasks: [
    { id: "exec", text: "Make `/opt/catshop/deploy.sh` executable, then run it", check: (w, H) => { const n = FS.get(w.hosts.devbox, "/opt/catshop/deploy.sh"); return !!n && (n.m & 0o111) && H.logs().some(l => /deploy\.sh/.test(l.cmd) && l.host === "devbox" && l.code === 0 && /Deploying/.test(l.out)); } },
    { id: "own", text: "Make user `dev` the owner of `/srv/reports` and everything in it", check: w => { const h = w.hosts.devbox; return Object.keys(h.fs).filter(k => k === "/srv/reports" || k.startsWith("/srv/reports/")).every(k => h.fs[k].o === "dev"); } },
    { id: "cpu", text: "Find the process hogging the CPU (`ps aux` or `top`) and stop it", check: w => !w.hosts.devbox.procs.some(p => /crunch\.py/.test(p.cmd)) },
    { id: "health", text: "Check free disk space and memory (`df -h`, `free -h`)", check: (w, H) => H.ran(/^df\b/, "devbox") && H.ran(/^free\b/, "devbox") }
  ],
  quiz: { q: "Which user started the runaway process?", a: /^intern$/i, why: "ps aux shows the owner in the first column. Only that user or root may kill a process." },
  hints: ["Files owned by root need `sudo`. `sudo chmod +x /opt/catshop/deploy.sh` adds the execute bit, then run it with its path.", "`sudo chown -R dev:dev /srv/reports` changes the owner of a folder and everything inside (-R).", "`ps aux` lists processes with %CPU. `kill PID` asks politely (SIGTERM). If the process ignores it, `kill -9 PID` forces it. `pkill -f crunch.py` finds it by name."],
  solution: ["ls -l /opt/catshop/deploy.sh", "sudo chmod +x /opt/catshop/deploy.sh", "/opt/catshop/deploy.sh", "sudo chown -R dev:dev /srv/reports", "ls -l /srv/reports", "ps aux", "sudo pkill -f crunch.py", "ps aux", "sudo pkill -9 -f crunch.py", "df -h", "free -h", { answer: "intern" }]
});

/* ---------- Stage 1 ---------- */
M({
  id: "s1-keys", stage: 1, icon: "🗝️", title: "Keys to the kingdom", xp: 80,
  story: "Nimbus Cloud emailed you the root password for CatShop's brand-new server, web1. Passwords can be guessed or leaked, so switch to SSH keys before anything else.",
  why: "SSH keys are how you'll log in to every server, CI runner and Git host. The private key never leaves your laptop. The public key is like a lock you install on each server.",
  setup(w) {
    Sim.ensure.home(w);
    const h = Sim.ensure.web1(w);
    if (/^no$/i.test(Sim.sshd.eff(h).permitrootlogin)) { Sim.sshd.install(w, h); Sim.reloaders.ssh(w, h); }
    return "The welcome email is saved as `~/nimbus-welcome.txt`.";
  },
  tasks: [
    { id: "keygen", text: "Make an ed25519 key pair on your laptop (`ssh-keygen -t ed25519`)", check: w => !!laptopFile(w, "/home/dev/.ssh/id_ed25519") && !!laptopFile(w, "/home/dev/.ssh/id_ed25519.pub") },
    { id: "copy", text: "Install your public key for root on web1 (`ssh-copy-id`)", check: w => { const pub = laptopFile(w, "/home/dev/.ssh/id_ed25519.pub"); return !!pub && (FS.read(w.hosts.web1, "/root/.ssh/authorized_keys") || "").includes(pub.split(" ")[1]); } },
    { id: "known", text: "Accept web1's host key so it's saved in `~/.ssh/known_hosts`", check: w => /\bweb1\b|203\.0\.113\.10/.test(laptopFile(w, "/home/dev/.ssh/known_hosts") || "") },
    { id: "login", text: "Log in to web1 with your key: no password prompt this time", check: (w, H) => journalSince(w, "web1", /Accepted publickey for root/, H.t0) }
  ],
  quiz: { q: "Which file must never leave your laptop: id_ed25519 or id_ed25519.pub?", a: /^(~?\/?(home\/dev\/)?\.ssh\/)?id_ed25519$/, why: "id_ed25519 is the private key. The .pub file is safe to share: that's what goes on servers." },
  hints: ["`ssh-keygen -t ed25519 -C \"dev@laptop\"`, then press Enter at each question to accept the defaults.", "`ssh-copy-id root@web1` logs in once with the password from the email and installs your public key. Type `yes` when asked about the host key.", "Now `ssh root@web1` should log you straight in. Type `exit` to come back to your laptop."],
  solution: ["cat nimbus-welcome.txt", "ssh-keygen -t ed25519 -C dev@laptop", "", "", "", "ssh-copy-id root@web1", "yes", "kitten-rocket-42", "ssh root@web1", "exit", { answer: "id_ed25519" }]
});
const SSHD_HARDENED = "# sshd_config, hardened for CatShop\nInclude /etc/ssh/sshd_config.d/*.conf\n\nPermitRootLogin no\nPasswordAuthentication no\nPubkeyAuthentication yes\nKbdInteractiveAuthentication no\nUsePAM yes\nX11Forwarding no\nPrintMotd no\nAcceptEnv LANG LC_*\nSubsystem sftp /usr/lib/openssh/sftp-server\n";
M({
  id: "s1-harden", stage: 1, icon: "🛡️", title: "Lock the door", xp: 100,
  story: "Bots try thousands of passwords on every public server, every day. Make a normal user for yourself, then switch off root logins and passwords, and turn on the firewall without locking yourself out.",
  why: "This is the first 10 minutes of every new server. A user with sudo, keys only, no root over SSH, and a firewall that only opens what you need.",
  setup(w) {
    Sim.ensure.home(w); const h = Sim.ensure.web1(w);
    if (/^no$/i.test(Sim.sshd.eff(h).permitrootlogin)) { Sim.sshd.install(w, h); Sim.reloaders.ssh(w, h); }
    Sim.ensure.authorize(w, h, "root"); Sim.ensure.known(w, "web1");
    return "Your key already works for root@web1. Locked out? `nimbus console web1` opens the provider's console [sim].";
  },
  tasks: [
    { id: "user", text: "Create a user `deploy` and add it to the `sudo` group", check: w => { const u = w.hosts.web1.users.deploy; return !!u && u.groups.includes("sudo"); } },
    { id: "deploykey", text: "Let `deploy` log in with your key: copy it to `/home/deploy/.ssh/authorized_keys`, then `ssh deploy@web1`", check: (w, H) => journalSince(w, "web1", /Accepted publickey for deploy/, H.t0) },
    { id: "sshd", text: "In sshd's config, set `PermitRootLogin no` and `PasswordAuthentication no`, then reload ssh", check: w => { const e = Sim.sshd.eff(w.hosts.web1); return /^no$/i.test(e.permitrootlogin) && /^no$/i.test(e.passwordauthentication); } },
    { id: "ufw", text: "Turn on the firewall (ufw), allowing SSH", check: w => { const h = w.hosts.web1; return h.ufw.on && Sim.fw.allows(h, 22, "198.51.100.7"); } },
    { id: "proof", text: "Prove it: `ssh root@web1` is now refused", check: (w, H) => /^no$/i.test(Sim.sshd.eff(w.hosts.web1).permitrootlogin) && H.logs().some(l => /ssh\s.*root@web1/.test(l.cmd) && /Permission denied/.test(l.out)) }
  ],
  quiz: { q: "Why switch off password logins? Name the attack they invite.", a: /brute|guess|dictionary|spray|credential/i, why: "Bots guess passwords non-stop. A key can't be guessed." },
  hints: ["As root on web1: `adduser deploy`, then `usermod -aG sudo deploy`.", "Copy root's authorized_keys: `mkdir -p /home/deploy/.ssh && cp /root/.ssh/authorized_keys /home/deploy/.ssh/ && chown -R deploy:deploy /home/deploy/.ssh`.", "Edit `/etc/ssh/sshd_config` (PermitRootLogin no, PasswordAuthentication no). Ubuntu also reads `/etc/ssh/sshd_config.d/*.conf` first, and the first value wins: check it with `sshd -T | grep -i passwordauth`. Then `sshd -t && systemctl reload ssh`.", "Firewall: `ufw allow OpenSSH` FIRST, then `ufw enable`. Keep your current session open while you test a new login."],
  solution: ["ssh root@web1", "adduser deploy", "meow-meow-77", "meow-meow-77", "usermod -aG sudo deploy", "mkdir -p /home/deploy/.ssh", "cp /root/.ssh/authorized_keys /home/deploy/.ssh/", "chown -R deploy:deploy /home/deploy/.ssh", "chmod 700 /home/deploy/.ssh", "chmod 600 /home/deploy/.ssh/authorized_keys", "nano /etc/ssh/sshd_config", { edit: "/etc/ssh/sshd_config", text: SSHD_HARDENED }, "cat /etc/ssh/sshd_config.d/50-cloud-init.conf", "nano /etc/ssh/sshd_config.d/50-cloud-init.conf", { edit: "/etc/ssh/sshd_config.d/50-cloud-init.conf", text: "PasswordAuthentication no\n" }, "sshd -t", "sshd -T | grep -i -E 'permitrootlogin|passwordauthentication'", "systemctl reload ssh", "ufw allow OpenSSH", "ufw enable", "y", "ufw status", "exit", "ssh deploy@web1", "exit", "ssh root@web1", { answer: "brute force" }]
});
const CATSHOP_UNIT = "[Unit]\nDescription=CatShop web app\nAfter=network.target\n\n[Service]\nUser=deploy\nWorkingDirectory=/opt/catshop\nExecStart=/usr/bin/node /opt/catshop/server.js\nEnvironment=PORT=3000\nRestart=always\n\n[Install]\nWantedBy=multi-user.target\n";
M({
  id: "s1-systemd", stage: 1, icon: "⚙️", title: "Make it a service", xp: 100,
  story: "The CatShop code is in /opt/catshop on web1. Install Node.js and run the app as a systemd service: it should start at boot, restart if it crashes, and write its logs to the journal.",
  why: "Running `node server.js` in an SSH session dies when you log out. systemd keeps services alive, restarts them and collects their logs. Containers and Kubernetes do the same job later on.",
  setup(w) { Sim.ensure.home(w); const h = Sim.ensure.web1(w); Sim.ensure.deployUser(w, h); Sim.ensure.catshopCode(w, h); return "Log in with `ssh deploy@web1`. The app's code is in /opt/catshop."; },
  tasks: [
    { id: "node", text: "Install Node.js with apt (`sudo apt install -y nodejs`)", check: w => !!w.hosts.web1.pkgs.nodejs },
    { id: "unit", text: "Write `/etc/systemd/system/catshop.service` that runs `/usr/bin/node /opt/catshop/server.js` as user `deploy`", check: w => { const t = FS.read(w.hosts.web1, "/etc/systemd/system/catshop.service"); if (!t) return false; const u = Parse.unit(t); return u.ok && /node\s+\/opt\/catshop\/server\.js/.test(u.value.service.ExecStart) && u.value.service.User === "deploy"; } },
    { id: "run", text: "Reload systemd, then start the service and enable it at boot", check: w => { const u = w.hosts.web1.units.catshop; return !!u && u.active === "active" && u.enabled; } },
    { id: "logs", text: "Read its logs with `journalctl -u catshop`", check: (w, H) => H.ran(/journalctl\b.*-u\s*catshop/, "web1") },
    { id: "local", text: "Check it answers on web1: `curl localhost:3000/health`", check: (w, H) => H.out(/curl\b.*(localhost|127\.0\.0\.1):3000\/health/, /"status":"ok"/) },
    { id: "heal", text: "With `Restart=always`, kill the app process and watch systemd start it again", check: (w, H) => journalSince(w, "web1", /catshop\.service: Scheduled restart job/, H.t0) && (w.hosts.web1.units.catshop || {}).active === "active" }
  ],
  quiz: { q: "You edited a unit file. What must you run before restarting the service?", a: /daemon-reload/, why: "systemd caches unit files. daemon-reload makes it read them again." },
  hints: ["`sudo apt update && sudo apt install -y nodejs`.", "`sudo nano /etc/systemd/system/catshop.service`. You need [Unit], [Service] (User=, WorkingDirectory=, ExecStart=, Environment=PORT=3000, Restart=always) and [Install] (WantedBy=multi-user.target).", "`sudo systemctl daemon-reload`, then `sudo systemctl enable --now catshop`, then `systemctl status catshop`.", "`sudo pkill -f server.js` kills the app. Wait a moment (`sleep 6`), then check `systemctl status catshop` again."],
  solution: ["ssh deploy@web1", "sudo apt update", "sudo apt install -y nodejs", "sudo nano /etc/systemd/system/catshop.service", { edit: "/etc/systemd/system/catshop.service", text: CATSHOP_UNIT }, "sudo systemctl daemon-reload", "sudo systemctl enable --now catshop", "systemctl status catshop", "journalctl -u catshop -n 20", "curl -s localhost:3000/health", "sudo pkill -f server.js", "sleep 6", "systemctl status catshop", "exit", { answer: "systemctl daemon-reload" }]
});

/* ---------- Stage 2 ---------- */
const net2Setup = (w, o = {}) => { Sim.ensure.home(w); const h = Sim.ensure.web1(w); Sim.ensure.deployUser(w, h); Sim.ensure.catshopUnit(w, h, { host: "127.0.0.1", force: o.force }); return h; };
M({
  id: "s2-listening", stage: 2, icon: "👂", title: "Who's listening?", xp: 80,
  story: "A teammate says \"CatShop is down\". It isn't: it's running on web1, but only listening on localhost. Learn to look at addresses, routes and ports, and read curl -v like a pro.",
  why: "Most \"it's down\" problems are really network problems: wrong address, wrong port, a firewall in the way. ip, ping, ss and curl -v tell you which.",
  setup(w) { net2Setup(w, { force: true }); return "CatShop runs on web1 behind systemd. Its unit now has HOST=127.0.0.1."; },
  tasks: [
    { id: "ip", text: "On your laptop: show your IP address and default route (`ip a`, `ip r`)", check: (w, H) => H.ran(/^ip\s+a(ddr)?\b/, "laptop") && H.ran(/^ip\s+r(oute)?\b/, "laptop") },
    { id: "ping", text: "`ping -c 3 web1` and `traceroute web1`", check: (w, H) => H.ran(/^ping\b.*web1/) && H.tried(/^traceroute\b.*web1/) },
    { id: "fail", text: "From your laptop, try `curl http://web1:3000/health`. It fails. Note how.", check: (w, H) => H.logs().some(l => l.host === "laptop" && /curl\b.*web1:3000/.test(l.cmd) && l.code !== 0) },
    { id: "ss", text: "On web1, find which address and port CatShop listens on (`sudo ss -tlnp`)", check: (w, H) => H.out(/\bss\b.*-\w*l/, /127\.0\.0\.1:3000/) },
    { id: "curlv", text: "On web1, run `curl -v localhost:3000/health` and read every line", check: (w, H) => H.logs().some(l => l.host === "web1" && /curl\b.*-v.*(localhost|127\.0\.0\.1):3000/.test(l.cmd) && /Connected to/.test(l.out)) }
  ],
  quiz: { q: "Why can't your laptop reach port 3000? Which address is the app bound to?", a: /127\.0\.0\.1|localhost|loopback|firewall/i, why: "127.0.0.1 only accepts connections from the same machine. Good: the app should sit behind a proxy." },
  hints: ["`ip a` shows addresses, `ip r` shows the default gateway. `ping -c 3 web1` sends 3 pings.", "\"Connection refused\" means the machine answered but nothing listens there for you. A timeout usually means a firewall dropped the packets.", "`ssh deploy@web1`, then `sudo ss -tlnp`: t=TCP, l=listening, n=numbers, p=process."],
  solution: ["ip a", "ip r", "ping -c 3 web1", "traceroute web1", "curl http://web1:3000/health", "ssh deploy@web1", "sudo ss -tlnp", "curl -v http://localhost:3000/health", "exit", { answer: "127.0.0.1" }]
});
M({
  id: "s2-dns", stage: 2, icon: "📇", title: "Give it a name", xp: 80,
  story: "You bought catshop.example from the registrar SimDNS. Nobody can type 203.0.113.10. Point the domain at web1 and make www work too.",
  why: "DNS turns names into IPs. Every deploy, certificate and outage story touches it, and its caching (TTL) explains why \"I changed it but nothing happened\".",
  setup(w) { Sim.ensure.home(w); Sim.ensure.web1(w); Sim.ensure.zone(w); return "Manage your zone with `dnsctl` [sim: the provider's dashboard as a command]."; },
  tasks: [
    { id: "dig0", text: "Ask DNS about the domain: `dig catshop.example`", check: (w, H) => H.ran(/^dig\b.*catshop\.example/) },
    { id: "a", text: "Create an A record: `catshop.example` → `203.0.113.10`", check: w => Sim.ensure.zone(w).records.some(r => r.name === "@" && r.type === "A" && r.value === "203.0.113.10") },
    { id: "cname", text: "Create `www` as a CNAME to `catshop.example`", check: w => Sim.ensure.zone(w).records.some(r => r.name === "www" && r.type === "CNAME" && /^catshop\.example\.?$/.test(r.value)) },
    { id: "auth", text: "Ask the authoritative server directly: `dig @ns1.simdns.example catshop.example`", check: (w, H) => H.out(/^dig\b.*@ns1\.simdns\.example/, /203\.0\.113\.10/) },
    { id: "www", text: "`dig +short www.catshop.example` prints the IP", check: (w, H) => H.out(/^dig\b.*www\.catshop\.example/, /203\.0\.113\.10/) }
  ],
  quiz: { q: "Your record has TTL 300. For up to how many seconds can resolvers keep serving the old answer after a change?", a: /^300\b/, why: "Lower the TTL a day before a migration, so the switch spreads in seconds." },
  hints: ["`dnsctl list catshop.example` shows your records.", "`dnsctl add catshop.example A @ 203.0.113.10 --ttl 300` (@ means the domain itself).", "`dnsctl add catshop.example CNAME www catshop.example`. If dig still says NXDOMAIN, your resolver cached the \"no\" for a few seconds. Ask the authoritative server with @ns1.simdns.example."],
  solution: ["dig catshop.example", "dnsctl list catshop.example", "dnsctl add catshop.example A @ 203.0.113.10 --ttl 300", "dnsctl add catshop.example CNAME www catshop.example", "dig @ns1.simdns.example catshop.example", "dig +short www.catshop.example", { answer: "300" }]
});
const NGINX_SITE = "server {\n    listen 80;\n    server_name catshop.example www.catshop.example;\n\n    location / {\n        proxy_pass http://127.0.0.1:3000;\n        proxy_set_header Host $host;\n        proxy_set_header X-Real-IP $remote_addr;\n    }\n}\n";
const dnsReady = w => { Sim.ensure.record(w, "@", "A", "203.0.113.10"); Sim.ensure.record(w, "www", "CNAME", "catshop.example."); };
M({
  id: "s2-proxy", stage: 2, icon: "🚪", title: "The front door: nginx", xp: 100,
  story: "The app only listens on localhost (good!). Put nginx in front of it on port 80, so visitors to catshop.example reach the app, and only nginx faces the internet.",
  why: "A reverse proxy is the front door of almost every web app. It routes by domain name, handles TLS, hides the app's port and can balance load.",
  setup(w) { net2Setup(w); dnsReady(w); return "DNS for catshop.example already points at web1."; },
  tasks: [
    { id: "install", text: "Install nginx on web1", check: w => !!w.hosts.web1.pkgs.nginx },
    { id: "site", text: "Write a site for `catshop.example` that does `proxy_pass` to `127.0.0.1:3000`, and enable it in sites-enabled", check: w => { const ng = w.hosts.web1.nginx; return !!ng && ng.servers.some(s => s.names.includes("catshop.example") && s.locs.some(l => /^http:\/\/(127\.0\.0\.1|localhost):3000\/?$/.test(l.proxy || ""))); } },
    { id: "test", text: "Test the config with `sudo nginx -t`", check: (w, H) => H.ran(/nginx\s+-t/, "web1") },
    { id: "fw", text: "Make sure port 80 is open in the firewall", check: w => Sim.fw.allows(w.hosts.web1, 80, "198.51.100.7") },
    { id: "live", text: "From your laptop: `curl http://catshop.example/health` answers", check: (w, H) => H.logs().some(l => l.host === "laptop" && /curl\b.*catshop\.example\/health/.test(l.cmd) && /"status":"ok"/.test(l.out)) }
  ],
  quiz: { q: "Which nginx directive forwards requests to the app?", a: /proxy_pass/, why: "proxy_pass sends the request on to the app and sends the answer back." },
  hints: ["`sudo apt install -y nginx`. It starts right away with a default page.", "`sudo nano /etc/nginx/sites-available/catshop`: a `server { }` block with `listen 80;`, `server_name catshop.example;` and `location / { proxy_pass http://127.0.0.1:3000; }`. Every line ends with ;", "`sudo ln -s /etc/nginx/sites-available/catshop /etc/nginx/sites-enabled/`, `sudo rm /etc/nginx/sites-enabled/default`, `sudo nginx -t`, `sudo systemctl reload nginx`. If ufw is on: `sudo ufw allow 'Nginx Full'`."],
  solution: ["ssh deploy@web1", "sudo apt install -y nginx", "sudo nano /etc/nginx/sites-available/catshop", { edit: "/etc/nginx/sites-available/catshop", text: NGINX_SITE }, "sudo ln -s /etc/nginx/sites-available/catshop /etc/nginx/sites-enabled/", "sudo rm /etc/nginx/sites-enabled/default", "sudo nginx -t", "sudo systemctl reload nginx", "sudo ufw allow 'Nginx Full'", "exit", "curl -s http://catshop.example/health", { answer: "proxy_pass" }]
});
M({
  id: "s2-https", stage: 2, icon: "🔒", title: "HTTPS with Caddy", xp: 110,
  story: "Browsers warn \"Not secure\" on plain HTTP. Swap nginx for Caddy, which gets and renews free TLS certificates by itself, as long as DNS and the firewall let the certificate authority check that you own the domain.",
  why: "Every public site needs HTTPS. Knowing how ACME proves domain ownership explains most \"my certificate won't issue\" problems.",
  setup(w) { const h = net2Setup(w); dnsReady(w); if (!h.pkgs.caddy) Sim.ensure.nginxSite(w, h, "catshop", NGINX_SITE); Sim.ensure.fwOpen(w, h, [80]); return "nginx is serving catshop.example on port 80 right now."; },
  tasks: [
    { id: "free", text: "Stop and disable nginx: it's holding port 80", check: w => { const u = w.hosts.web1.units.nginx; return !u || (u.active !== "active" && !u.enabled); } },
    { id: "install", text: "Install Caddy", check: w => !!w.hosts.web1.pkgs.caddy },
    { id: "cfg", text: "Caddyfile: serve `catshop.example` with `reverse_proxy localhost:3000`", check: w => { const c = w.hosts.web1.caddy; return !!c && c.sites.some(s => s.addrs.some(a => a.host === "catshop.example") && s.proxy && s.proxy.upstreams.some(u => /^(localhost|127\.0\.0\.1):3000$/.test(u))); } },
    { id: "ports", text: "Open ports 80 and 443 in the firewall", check: w => Sim.fw.allows(w.hosts.web1, 80, "198.51.100.7") && Sim.fw.allows(w.hosts.web1, 443, "198.51.100.7") },
    { id: "cert", text: "Caddy gets a certificate (check `journalctl -u caddy`)", check: w => !!(w.hosts.web1.caddy && w.hosts.web1.caddy.certs["catshop.example"] && w.hosts.web1.caddy.certs["catshop.example"].trusted) },
    { id: "https", text: "From your laptop: `curl -v https://catshop.example/health`, and find the issuer and expiry date", check: (w, H) => H.logs().some(l => l.host === "laptop" && /curl\b.*-v.*https:\/\/catshop\.example/.test(l.cmd) && /expire date/.test(l.out) && /"status":"ok"/.test(l.out)) }
  ],
  quiz: { q: "Why did port 80 have to be open for Caddy to get a certificate?", a: /challenge|acme|http-01|verif|prove|own/i, why: "With the HTTP-01 challenge the CA fetches a token from http://your-domain/.well-known/acme-challenge/ to prove you control it." },
  hints: ["`sudo systemctl disable --now nginx` stops it and keeps it from starting at boot.", "`sudo apt install -y caddy`, then `sudo nano /etc/caddy/Caddyfile` with just: `catshop.example, www.catshop.example {` / `reverse_proxy localhost:3000` / `}`.", "`sudo ufw allow 80,443/tcp`, `caddy validate --config /etc/caddy/Caddyfile`, `sudo systemctl reload caddy`, then `sudo journalctl -u caddy -n 5`."],
  solution: ["ssh deploy@web1", "sudo systemctl disable --now nginx", "sudo apt install -y caddy", "sudo nano /etc/caddy/Caddyfile", { edit: "/etc/caddy/Caddyfile", text: "catshop.example, www.catshop.example {\n\treverse_proxy localhost:3000\n}\n" }, "sudo ufw allow 80,443/tcp", "caddy validate --config /etc/caddy/Caddyfile", "sudo systemctl reload caddy", "sudo journalctl -u caddy -n 5", "exit", "curl -v https://catshop.example/health", { answer: "the ACME HTTP-01 challenge" }]
});
const LB_CONF = "upstream catshop {\n    server 10.0.0.11:3000 max_fails=1 fail_timeout=10s;\n    server 10.0.0.12:3000 max_fails=1 fail_timeout=10s;\n    server 10.0.0.13:3000 max_fails=1 fail_timeout=10s;\n}\n\nserver {\n    listen 80;\n    server_name shop.catshop.example;\n\n    location / {\n        proxy_pass http://catshop;\n        proxy_next_upstream error timeout;\n    }\n}\n";
Sim.ensure.lbLab = w => {
  const lb = Sim.ensure.vm(w, "lb1", { ip: "203.0.113.20", priv: "10.0.0.20", label: "lb1 (load balancer)" });
  Sim.ensure.deployUser(w, lb); Sim.ensure.etcHosts(w, w.hosts.laptop, "lb1", "203.0.113.20");
  Sim.ensure.pkg(w, lb, "nginx");
  // lb1's deploy user gets its own key, trusted by the app servers
  const lx = Sim.ctx(w, { host: "lb1", user: "deploy", cwd: "/home/deploy", env: { HOME: "/home/deploy" } });
  if (!FS.read(lb, "/home/deploy/.ssh/id_ed25519.pub")) Sim.sshKeyWrite(lx, { type: "ed25519", comment: "deploy@lb1", path: "/home/deploy/.ssh/id_ed25519" }, "");
  const lbPub = FS.read(lb, "/home/deploy/.ssh/id_ed25519.pub").trim();
  ["app1", "app2", "app3"].forEach((n, i) => {
    const h = Sim.ensure.vm(w, n, { ip: null, priv: `10.0.0.${11 + i}`, label: `${n} (private)` });
    Sim.ensure.user(w, h, "deploy", { groups: ["sudo"] }); Sim.ensure.authorize(w, h, "deploy", lbPub);
    Sim.ensure.catshopUnit(w, h, {});
    Sim.ensure.etcHosts(w, lb, n, h.priv); Sim.ensure.known(w, n, "lb1", "deploy");
  });
  Sim.ensure.record(w, "shop", "A", "203.0.113.20");
  return lb;
};
const lbOut = (H, after, re) => H.logs().filter(l => l.host === "laptop" && /shop\.catshop\.example/.test(l.cmd) && l.t > after).map(l => l.out).join("\n");
M({
  id: "s2-lb", stage: 2, icon: "⚖️", title: "Load balancer drill", xp: 120,
  story: "Black Friday is coming. CatShop now runs on three private app servers (app1–app3). Put lb1 in front with nginx, spread traffic round-robin, then pull one server out and check that customers never notice.",
  why: "Load balancers give you capacity and survival: if one server dies, health checks route around it. This is the idea behind every cloud LB and Kubernetes Service.",
  setup(w) { Sim.ensure.home(w); Sim.ensure.lbLab(w); return "lb1 is public at 203.0.113.20. app1–3 are on the private network (10.0.0.11–13): you can only reach them from lb1."; },
  tasks: [
    { id: "up", text: "On lb1, write an nginx `upstream` with all three app servers (port 3000)", check: w => { const ng = w.hosts.lb1.nginx; return !!ng && Object.values(ng.upstreams).some(u => ["10.0.0.11", "10.0.0.12", "10.0.0.13"].every(ip => u.servers.some(s => s.addr.startsWith(ip + ":3000") || s.addr.startsWith(["app1", "app2", "app3"][["10.0.0.11", "10.0.0.12", "10.0.0.13"].indexOf(ip)] + ":3000")))); } },
    { id: "srv", text: "Send `shop.catshop.example` to that upstream (`proxy_pass http://<upstream>`)", check: w => { const ng = w.hosts.lb1.nginx; return !!ng && ng.servers.some(s => s.names.includes("shop.catshop.example") && s.locs.some(l => l.proxy && ng.upstreams[Net.parseUrl(l.proxy).host])); } },
    { id: "rr", text: "From your laptop, send 6 requests and see app1, app2 and app3 take turns", check: (w, H) => { const o = lbOut(H, -1); return /app1/.test(o) && /app2/.test(o) && /app3/.test(o); } },
    { id: "down", text: "Stop CatShop on app2 (from lb1: `ssh app2 sudo systemctl stop catshop`)", check: (w, H) => H.stoppedAt("app2", "catshop") >= H.t0 },
    { id: "survive", text: "Keep sending requests: only app1 and app3 answer, and nothing fails", check: (w, H) => { const t = H.stoppedAt("app2", "catshop"); if (t < H.t0) return false; const first = H.logs().find(l => l.host === "laptop" && /shop\.catshop\.example/.test(l.cmd) && l.t > t); return !!first && /app1|app3/.test(first.out) && !/502|Bad Gateway|"instance":"app2"/.test(first.out); } },
    { id: "back", text: "Start app2 again and watch it rejoin the rotation", check: (w, H) => { const t = H.stoppedAt("app2", "catshop"); return t >= H.t0 && (w.hosts.app2.units.catshop || {}).active === "active" && /"instance":"app2"/.test(lbOut(H, t)); } }
  ],
  quiz: { q: "With max_fails=1 fail_timeout=10s, for how many seconds does nginx skip a backend after it fails?", a: /^10\b/, why: "These are passive health checks: real requests reveal a dead backend, and it's benched for fail_timeout." },
  hints: ["`ssh deploy@lb1`, then `sudo nano /etc/nginx/conf.d/catshop.conf`. Start with `upstream catshop { server 10.0.0.11:3000; ... }`.", "Add a `server { listen 80; server_name shop.catshop.example; location / { proxy_pass http://catshop; } }`, then `sudo nginx -t && sudo systemctl reload nginx`.", "From your laptop: `for i in $(seq 1 6); do curl -s http://shop.catshop.example/health; echo; done`.", "On lb1: `ssh app2 sudo systemctl stop catshop`. Later `ssh app2 sudo systemctl start catshop`, wait ~10s (`sleep 12`), and loop again."],
  solution: ["ssh deploy@lb1", "sudo nano /etc/nginx/conf.d/catshop.conf", { edit: "/etc/nginx/conf.d/catshop.conf", text: LB_CONF }, "sudo nginx -t", "sudo systemctl reload nginx", "exit", "for i in $(seq 1 6); do curl -s http://shop.catshop.example/health; echo; done", "ssh deploy@lb1", "ssh app2 sudo systemctl stop catshop", "exit", "for i in $(seq 1 6); do curl -s http://shop.catshop.example/health; echo; done", "ssh deploy@lb1", "ssh app2 sudo systemctl start catshop", "exit", "sleep 12", "for i in $(seq 1 6); do curl -s http://shop.catshop.example/health; echo; done", { answer: "10" }]
});

/* ---------- Stage 3 ---------- */
const DOCKERFILE_1 = "FROM node:22\nWORKDIR /app\nCOPY . .\nEXPOSE 3000\nCMD [\"node\", \"server.js\"]\n";
const DOCKERFILE_2 = "FROM node:22-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci --omit=dev\nCOPY . .\nUSER node\nEXPOSE 3000\nHEALTHCHECK --interval=10s --timeout=3s CMD wget -qO- http://localhost:3000/health || exit 1\nCMD [\"node\", \"server.js\"]\n";
Sim.DOCKERFILE_2 = DOCKERFILE_2;
M({
  id: "s3-box", stage: 3, icon: "📦", title: "Box it up", xp: 90,
  story: "\"Works on my machine\" ends today. Write CatShop's first Dockerfile, build an image and run it as a container on your laptop.",
  why: "An image packs the app with everything it needs, so it runs the same on your laptop, in CI and in production. Containers are how almost everything ships now.",
  setup(w) { Sim.ensure.home(w); return "Your project is in `~/catshop`. Docker is installed."; },
  tasks: [
    { id: "file", text: "Write a `Dockerfile` in ~/catshop: FROM a Node image, WORKDIR, COPY the code, CMD to start `server.js`", check: w => { const t = laptopFile(w, "/home/dev/catshop/Dockerfile"); if (!t) return false; const p = Parse.dockerfile(t); return p.ok && p.value.some(i => i.ins === "FROM" && /node/.test(i.args)) && p.value.some(i => i.ins === "COPY") && p.value.some(i => i.ins === "CMD" || i.ins === "ENTRYPOINT"); } },
    { id: "build", text: "Build it as `catshop:1.0`", check: w => { const i = HX.img(w, "catshop:1.0"); return !!i && !!i.app; } },
    { id: "run", text: "Run it in the background, publishing port 8080 on your laptop to 3000 in the container", check: w => HX.running(w, c => /^catshop(:|$)/.test(c.imageRef || "") && c.ports.some(p => p.hp === 8080 && p.cp === 3000) && c.procs.some(p => p.kind === "app")).length > 0 },
    { id: "curl", text: "`curl localhost:8080/health`", check: (w, H) => H.out(/curl\b.*(localhost|127\.0\.0\.1):8080\/health/, /"status":"ok"/) },
    { id: "peek", text: "Look inside: `docker logs` and `docker exec`", check: (w, H) => H.ran(/docker\s+logs\b/) && H.ran(/docker\s+exec\b/) }
  ],
  quiz: { q: "In `-p 8080:3000`, which number is the port inside the container?", a: /^3000$/, why: "-p HOST:CONTAINER. Your laptop's 8080 forwards to the app's 3000." },
  hints: ["`cd catshop`, `nano Dockerfile`. Five lines: `FROM node:22`, `WORKDIR /app`, `COPY . .`, `EXPOSE 3000`, `CMD [\"node\", \"server.js\"]`.", "`docker build -t catshop:1.0 .` (the dot is the build context: this folder).", "`docker run -d --name catshop -p 8080:3000 catshop:1.0`, then `docker ps`.", "`docker logs catshop` shows its output. `docker exec catshop ls /app` runs a command inside."],
  solution: ["cd catshop", "nano Dockerfile", { edit: "/home/dev/catshop/Dockerfile", text: DOCKERFILE_1 }, "docker build -t catshop:1.0 .", "docker run -d --name catshop -p 8080:3000 catshop:1.0", "docker ps", "curl -s localhost:8080/health", "docker logs catshop", "docker exec catshop ls /app", { answer: "3000" }]
});
M({
  id: "s3-slim", stage: 3, icon: "🪶", title: "Slim, safe and healthy", xp: 110,
  story: "Your first image is over 1 GB, runs as root, has dozens of known vulnerabilities, and (oops) contains your .env file with an API key. Fix all of that, and teach Docker how to tell if the app is healthy.",
  why: "Small images ship faster and have fewer holes. Non-root limits the damage if someone breaks in. Healthchecks let Docker, Compose and Kubernetes know when to send traffic, or restart.",
  setup(w) {
    Sim.ensure.home(w); Sim.ensure.dockerfile(w, DOCKERFILE_1);
    const lap = w.hosts.laptop; if (!laptopFile(w, "/home/dev/catshop/.env")) FS.write(lap, "/home/dev/catshop/.env", "PAYMENTS_API_KEY=sim_live_4f9a2c7e1b\n", { o: "dev" });
    return "There's a `.env` file in ~/catshop with a (fake) API key. Keep it out of the image!";
  },
  tasks: [
    { id: "small", text: "Use a smaller base image (alpine, slim or distroless) and build `catshop:1.1` (under 300 MB)", check: w => { const i = HX.img(w, "catshop:1.1"); return !!i && i.size < 300 && !!i.app; } },
    { id: "nonroot", text: "Make it run as a non-root user (`USER node`)", check: w => { const i = HX.img(w, "catshop:1.1"); return !!i && i.user && i.user !== "root" && i.user !== "0"; } },
    { id: "secret", text: "Keep `.env` out of the image with a `.dockerignore`", check: w => { const i = HX.img(w, "catshop:1.1"); return !!i && !(i.leaked || []).length; } },
    { id: "health", text: "Add a `HEALTHCHECK` on `/health`, run 1.1 and see it become `healthy`", check: w => HX.running(w, c => /catshop:1\.1/.test(c.imageRef || "") && c.health && c.health.status === "healthy").length > 0 },
    { id: "scan", text: "Scan it with Trivy: no CRITICAL or HIGH vulnerabilities", check: (w, H) => { const i = HX.img(w, "catshop:1.1"); return !!i && i.vulns[0] === 0 && i.vulns[1] === 0 && H.ran(/trivy\s+image\b.*catshop:1\.1/); } }
  ],
  quiz: { q: "Why run containers as a non-root user?", a: /escape|break|privilege|damage|blast|least|attack|host/i, why: "If an attacker gets into the app, a non-root user can do far less, inside the container and on the host." },
  hints: ["`nano .dockerignore` and add `.env` (also `node_modules` and `.git`).", "Try `FROM node:22-alpine`. Copy `package*.json` first and `RUN npm ci --omit=dev`, then `COPY . .`, so the dependency layer is cached.", "Add `USER node` and `HEALTHCHECK --interval=10s CMD wget -qO- http://localhost:3000/health || exit 1`. Alpine has wget but not curl!", "`docker build -t catshop:1.1 .`, `docker run -d --name catshop-slim -p 8081:3000 catshop:1.1`, wait (`sleep 20`), `docker ps`, then `trivy image --severity HIGH,CRITICAL catshop:1.1`."],
  solution: ["cd catshop", "nano .dockerignore", { edit: "/home/dev/catshop/.dockerignore", text: ".env\nnode_modules\n.git\n" }, "nano Dockerfile", { edit: "/home/dev/catshop/Dockerfile", text: DOCKERFILE_2 }, "docker build -t catshop:1.1 .", "docker run -d --name catshop-slim -p 8081:3000 catshop:1.1", "sleep 20", "docker ps", "trivy image --severity HIGH,CRITICAL catshop:1.1", "docker images", { answer: "so a break-in can't escalate to root on the host" }]
});
M({
  id: "s3-compose", stage: 3, icon: "🎼", title: "Compose with Postgres", xp: 110,
  story: "CatShop needs a real database for orders. Describe the app and Postgres in one compose.yaml, so `docker compose up` brings up the whole stack, with the data on a volume.",
  why: "Real apps are several containers: app, database, cache. Compose wires them together with one file and one command. It's also a great way to self-host.",
  setup(w) {
    Sim.ensure.home(w); Sim.ensure.dockerfile(w, DOCKERFILE_2);
    const lap = w.hosts.laptop; let note = "";
    for (const c of Object.values(lap.docker.ctrs)) if (c.state === "running" && !c.project && c.ports.some(p => p.hp === 8080)) { Sim.docker.stop(w, lap, c); note = ` (Stopped your container ${c.cname} to free port 8080.)`; }
    return "Write `~/catshop/compose.yaml`." + note;
  },
  tasks: [
    { id: "file", text: "Write `compose.yaml` with a `web` service (built from `.`) and a `db` service (`postgres:16-alpine`)", check: w => { const t = laptopFile(w, "/home/dev/catshop/compose.yaml"); const y = t && Parse.yaml(t); return !!y && y.ok && y.value && y.value.services && Object.values(y.value.services).some(s => s && s.build) && Object.values(y.value.services).some(s => s && /^postgres/.test(s.image || "")); } },
    { id: "vol", text: "Keep the database on a named volume (`/var/lib/postgresql/data`)", check: w => HX.running(w, c => c.project === "catshop" && c.mounts.some(m => m.vol && !m.anon && m.target === "/var/lib/postgresql/data")).length > 0 },
    { id: "up", text: "`docker compose up -d`: both containers running", check: w => HX.running(w, c => c.project === "catshop").length >= 2 },
    { id: "health", text: "Give db a healthcheck (`pg_isready`) and make web wait for it (`condition: service_healthy`)", check: w => { const t = laptopFile(w, "/home/dev/catshop/compose.yaml"); const y = t && Parse.yaml(t); if (!y || !y.ok) return false; const s = Object.values(y.value.services || {}); return s.some(v => v && v.healthcheck) && s.some(v => v && v.depends_on && !Array.isArray(v.depends_on) && Object.values(v.depends_on).some(d => d && d.condition === "service_healthy")); } },
    { id: "orders", text: "`curl localhost:8080/api/orders` returns orders from Postgres", check: (w, H) => H.out(/curl\b.*:8080\/api\/orders/, /"orders":\[\{/) }
  ],
  quiz: { q: "In DATABASE_URL, why is the host `db` and not `localhost`?", a: /service|dns|name|container|network|own/i, why: "Each container has its own localhost. Compose gives every service a DNS name on the project network." },
  hints: ["Start from `services:` with two keys, `web:` and `db:`. web has `build: .`, `ports: [\"8080:3000\"]` and `environment: DATABASE_URL: postgres://postgres:meow@db:5432/catshop`.", "db: `image: postgres:16-alpine`, `environment: POSTGRES_PASSWORD: meow, POSTGRES_DB: catshop`, `volumes: - dbdata:/var/lib/postgresql/data`. Declare `volumes: dbdata:` at the top level too.", "db `healthcheck: test: [\"CMD-SHELL\", \"pg_isready -U postgres\"]`, and in web: `depends_on: db: condition: service_healthy`. Check with `docker compose config`, then `docker compose up -d`."],
  solution: ["cd catshop", "nano compose.yaml", { edit: "/home/dev/catshop/compose.yaml", text: Sim.composeExample }, "docker compose config", "docker compose up -d", "docker compose ps", "curl -s localhost:8080/api/orders", "docker compose logs db", { answer: "db is the service name, and Compose DNS resolves it" }]
});
M({
  id: "s3-backup", stage: 3, icon: "💾", title: "Backup, oops, restore", xp: 110,
  story: "A backup you've never restored is only a hope. Dump the database, \"accidentally\" delete every order, restore them, and prove the data survives the containers being recreated.",
  why: "Data is the one thing you can't rebuild from Git. pg_dump + a tested restore is the minimum; volumes are why data outlives containers.",
  setup(w) { Sim.ensure.home(w); Sim.ensure.composeStack(w); return "The Compose stack (web + db) is running in ~/catshop."; },
  tasks: [
    { id: "dump", text: "Dump the `catshop` database to `~/catshop/backup.sql` with `pg_dump`", check: w => /COPY public\.orders/.test(laptopFile(w, "/home/dev/catshop/backup.sql") || "") },
    { id: "oops", text: "Simulate the accident: `DELETE FROM orders;` with psql", check: (w, H) => H.ran(/psql\b.*(DELETE FROM|TRUNCATE|DROP TABLE)\s+orders/i) },
    { id: "restore", text: "Restore from `backup.sql` and check the orders are back", check: (w, H) => H.ran(/psql\b.*(DELETE FROM|TRUNCATE|DROP TABLE)\s+orders/i) && H.ran(/psql\b.*<\s*\S*backup\.sql/) && HX.ordersRows(w) >= 3 },
    { id: "survive", text: "`docker compose down` (no -v!), `up -d` again: the orders are still there", check: (w, H) => { const L = H.logs(); const iR = L.findIndex(l => /psql\b.*<\s*\S*backup\.sql/.test(l.cmd)); const iD = L.findIndex((l, i) => i > iR && /compose\s+down\b/.test(l.cmd) && !/-v\b|--volumes/.test(l.cmd)); return iR >= 0 && iD > iR && L.some((l, i) => i > iD && /compose\s+up\b/.test(l.cmd) && l.code === 0) && HX.ordersRows(w) >= 3; } }
  ],
  quiz: { q: "What does `docker compose down -v` delete that `docker compose down` keeps?", a: /volume/i, why: "-v removes named volumes: that's your database. Never type it on production by reflex." },
  hints: ["`docker compose exec -T db pg_dump -U postgres catshop > backup.sql` (-T: no terminal, so the output can go into a file).", "`docker compose exec db psql -U postgres catshop -c \"DELETE FROM orders;\"`, then curl /api/orders to see it empty.", "`docker compose exec -T db psql -U postgres catshop < backup.sql`. The \"already exists\" error for the table is fine: the COPY puts the rows back.", "`docker compose down`, `docker compose up -d`, `curl -s localhost:8080/api/orders`."],
  solution: ["cd catshop", "docker compose exec -T db pg_dump -U postgres catshop > backup.sql", "head -20 backup.sql", "docker compose exec db psql -U postgres catshop -c 'DELETE FROM orders;'", "curl -s localhost:8080/api/orders", "docker compose exec -T db psql -U postgres catshop < backup.sql", "curl -s localhost:8080/api/orders", "docker compose down", "docker compose up -d", "curl -s localhost:8080/api/orders", { answer: "the named volumes" }]
});
