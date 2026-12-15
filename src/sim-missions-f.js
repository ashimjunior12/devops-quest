/* ===================== Academy missions: Phase 1, foundations =====================
   Log detective (awk/sort/uniq/xargs), your first Bash script, Git merges and reverts, cron backups,
   journalctl + logrotate, and a slow server (load, nice, the OOM killer, MemoryMax). */
{
  const E = Sim.ensure;
  const reEsc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const after = (afterId, m) => { const i = Sim.missions.findIndex(q => q.id === afterId); Sim.missions.push(m); if (i >= 0) { Sim.missions.pop(); let j = i + 1; while (Sim.missions[j] && Sim.missions[j].phase1) j++; Sim.missions.splice(j, 0, m); } m.phase1 = true; return m; };
  const tickAt = (dayOffset, hh, mm = 0) => Math.round((Date.UTC(2026, 11, 2 + dayOffset, hh, mm) - SIM_BASE) / SIM_TICK_MS);

  /* ================= Log detective ================= */
  after("s0-perms-procs", {
    id: "s0-text", stage: 0, icon: "🕵️", title: "Log detective", xp: 80,
    story: "CatShop felt slow all morning and checkout failed for some customers. The web server's access log is on your laptop in `~/logs`. Find who is hammering the site, how many requests failed, what people tried to open that doesn't exist, and clear out the old compressed logs.",
    why: "An access log is the first place to look when a website misbehaves. awk, sort, uniq and wc turn thousands of lines into an answer in seconds, on any server, with nothing to install.",
    setup(w) {
      E.home(w);
      const lap = w.hosts.laptop, dir = "/home/dev/logs";
      if (!FS.get(lap, dir + "/access.log")) {
        const people = ["198.51.100.14", "198.51.100.23", "203.0.113.5", "192.0.2.44", "192.0.2.71", "198.51.100.88", "203.0.113.120", "192.0.2.9"];
        const bot = "203.0.113.77"; const L = []; let n5 = 0; const nf = new Set();
        const missing = ["/wp-login.php", "/.env", "/old-summer-sale", "/admin.php", "/images/cat-hat.png"];
        for (let i = 0; i < 420; i++) {
          const sec = 8 * 3600 + i * 7; const ts = `02/Dec/2026:${p2(Math.floor(sec / 3600))}:${p2(Math.floor(sec / 60) % 60)}:${p2(sec % 60)} +0000`;
          let ip, method = "GET", path, status = 200, ua = "Mozilla/5.0 (X11; Linux x86_64)";
          const r = Sim.rand(w);
          if (r < 0.36) { ip = bot; path = `/api/toys?page=${1 + (i % 40)}`; ua = "CheapScraper/1.0"; }
          else {
            ip = r < 0.48 ? "198.51.100.23" : Sim.pick(w, people); const q = Sim.rand(w);
            if (q < 0.30) path = "/"; else if (q < 0.55) path = "/api/toys"; else if (q < 0.68) path = "/api/cart";
            else if (q < 0.86) { method = "POST"; path = "/api/checkout"; const z = Sim.rand(w); if (z < 0.22) status = 502; else if (z < 0.34) status = 500; }
            else { path = Sim.pick(w, missing); status = 404; }
          }
          if (status >= 500) n5++; if (status === 404) nf.add(path);
          L.push(`${ip} - - [${ts}] "${method} ${path} HTTP/1.1" ${status} ${status === 200 ? 200 + Sim.int(w, 0, 5000) : status === 404 ? 162 : 0} "-" "${ua}"`);
        }
        FS.write(lap, dir + "/access.log", L.join("\n") + "\n", { o: "dev" });
        FS.write(lap, dir + "/access.log.1", L.slice(0, 40).join("\n").replace(/02\/Dec/g, "01/Dec") + "\n", { o: "dev", mt: SIM_BASE - 86400000 });
        for (let d = 2; d <= 6; d++) FS.write(lap, `${dir}/access.log.${d}.gz`, "\u001f\u008bGZ\n" + L.slice(0, 30).join("\n"), { o: "dev", sz: 4100 + d * 37, mt: SIM_BASE - d * 86400000 });
        FS.write(lap, dir + "/README.txt", "Access logs from the web server (nginx \"combined\" format):\n\n  IP - - [time] \"METHOD /path HTTP/1.1\" STATUS BYTES \"referrer\" \"user agent\"\n\nWith awk's default splitting: $1 is the IP, $7 the path, $9 the status code.\n", { o: "dev" });
        w.flags.topIp = bot; w.flags.n5xx = n5; w.flags.paths404 = [...nf].sort();
      }
      return "The logs are in `~/logs`. Start with `cat ~/logs/README.txt`.";
    },
    tasks: [
      { id: "top", text: "Find which IP addresses sent the most requests: count them per IP, busiest first", check: (w, H) => H.logs().some(l => l.code === 0 && /access\.log/.test(l.cmd) && /uniq\s+-c|\[\s*\$1\s*\]\s*\+\+/.test(l.cmd) && (l.out.trim().split("\n")[0] || "").includes(w.flags.topIp)) },
      { id: "errors", text: "Count the requests that failed with a server error (any 5xx status)", check: (w, H) => H.logs().some(l => l.code === 0 && /access\.log/.test(l.cmd) && /5/.test(l.cmd) && (l.out.trim().split("\n").pop() || "").trim() === String(w.flags.n5xx)) },
      { id: "notfound", text: "Save the paths that returned 404 into `~/logs/404-paths.txt`: each path once, sorted", check: w => { const t = FS.read(w.hosts.laptop, "/home/dev/logs/404-paths.txt"); if (!t) return false; const got = t.trim().split("\n").map(s => s.trim()); return got.join("\n") === w.flags.paths404.join("\n"); } },
      { id: "clean", text: "Delete all the old compressed logs (`*.gz`) in `~/logs` in one go, keeping the others", check: w => { const lap = w.hosts.laptop; return !FS.ls(lap, "/home/dev/logs").some(n => n.endsWith(".gz")) && !!FS.get(lap, "/home/dev/logs/access.log") && !!FS.get(lap, "/home/dev/logs/access.log.1"); } }
    ],
    quiz: { q: "Which IP address sent the most requests?", check: (w, a) => a.trim() === w.flags.topIp, why: "It's a scraper fetching /api/toys page after page: more than a third of all traffic. Rate-limiting or blocking it at the proxy would take the load off.", hint: "Count requests per IP: awk '{print $1}' access.log | sort | uniq -c | sort -rn | head" },
    hints: ["The IP is the first field: `awk '{print $1}' access.log` prints just the IPs. Then `sort | uniq -c` counts each one and `sort -rn` puts the biggest number first.", "The status code is field 9. `awk '$9 >= 500' access.log | wc -l` counts server errors (or `awk '$9 ~ /^5/'`).", "`awk '$9 == 404 {print $7}' access.log | sort -u > 404-paths.txt` keeps each path once. For the clean-up, `find ~/logs -name '*.gz' -delete` (or `ls *.gz | xargs rm`)."],
    solution: ["cd logs", "cat README.txt", "ls -lh", "head -3 access.log", "awk '{print $1}' access.log | sort | uniq -c | sort -rn | head -5", "awk '$9 >= 500' access.log | wc -l", "awk '$9 == 404 {print $7}' access.log | sort -u > 404-paths.txt", "cat 404-paths.txt", "find ~/logs -name '*.gz' -delete", "ls", { answer: w => w.flags.topIp }]
  });

  /* ================= Your first Bash script ================= */
  const CHECK_SH = "#!/usr/bin/env bash\n# check.sh: is a URL healthy? Prints OK or FAIL and exits 0 or 1,\n# so cron, CI and other scripts can act on the result.\nset -euo pipefail\n\nif [ $# -ne 1 ]; then\n  echo \"usage: $0 URL\" >&2\n  exit 2\nfi\n\nurl=\"$1\"\nif curl -fsS --max-time 5 -o /dev/null \"$url\"; then\n  echo \"OK   $url\"\nelse\n  echo \"FAIL $url\"\n  exit 1\nfi\n";
  const runsOf = (H, re) => H.logs().filter(l => /check\.sh/.test(l.cmd) && re.test(l.cmd) && !/\b(for|while)\b/.test(l.cmd));
  after("s0-text", {
    id: "s0-bash", stage: 0, icon: "📜", title: "Your first Bash script", xp: 90,
    story: "Every morning Sam checks the staging shop by hand: curl this URL, curl that one. Turn it into a script that checks any URL you give it, prints OK or FAIL, and returns the right exit code, so cron or CI can use it later.",
    why: "Anything you do twice by hand belongs in a script. Exit codes are how programs tell each other \"it worked\" (0) or \"it didn't\" (anything else): every CI step, cron job and `&&` chain relies on them.",
    setup(w) {
      E.home(w);
      let h = w.hosts["shop-staging"];
      if (!h) {
        h = E.vm(w, "shop-staging", { ip: "198.51.100.30", priv: "10.0.1.6", vnet: "office", label: "shop-staging" });
        Sim.spawn(w, h, { user: "deploy", ...Sim.apps.proc(w, { name: "catshop", version: "staging", cmd: "node /srv/shop/server.js" }, { PORT: "8080" }) });
        E.etcHosts(w, w.hosts.laptop, "shop-staging", "198.51.100.30");
      }
      const lap = w.hosts.laptop;
      FS.mkdir(lap, "/home/dev/scripts", { o: "dev", g: "dev" });
      if (!FS.get(lap, "/home/dev/scripts/urls.txt")) FS.write(lap, "/home/dev/scripts/urls.txt", "http://shop-staging:8080/health\nhttp://shop-staging:8080/api/toys\nhttp://shop-staging:9090/health\n", { o: "dev" });
      return "Your scripts folder is `~/scripts`. The staging shop answers at `http://shop-staging:8080`.";
    },
    tasks: [
      { id: "write", text: "Create `~/scripts/check.sh`, starting with a shebang line and Bash's strict mode", check: w => { const t = FS.read(w.hosts.laptop, "/home/dev/scripts/check.sh") || ""; return /^#!\s*\/(usr\/)?bin\/(env\s+)?bash/.test(t) && (/set\s+-euo\s+pipefail/.test(t) || (/set\s+-\w*e/.test(t) && /set\s+-\w*u/.test(t) && /pipefail/.test(t))); } },
      { id: "usage", text: "Make it executable. Run it with no argument: it should print a usage message and fail", check: (w, H) => { const n = FS.get(w.hosts.laptop, "/home/dev/scripts/check.sh"); return !!n && !!(n.m & 0o100) && H.logs().some(l => /check\.sh\s*($|;|&&|\|)/.test(l.cmd) && l.code !== 0 && /usage/i.test(l.out)); } },
      { id: "ok", text: "Run it on `http://shop-staging:8080/health`: it prints OK and exits with 0", check: (w, H) => runsOf(H, /shop-staging:8080\/health/).some(l => l.code === 0 && /\bOK\b/.test(l.out)) },
      { id: "fail", text: "Run it on a URL that's down or broken: it prints FAIL and exits non-zero", check: (w, H) => runsOf(H, /https?:\/\//).some(l => l.code !== 0 && /FAIL/.test(l.out)) },
      { id: "loop", text: "Check every URL in `~/scripts/urls.txt` with a loop", check: (w, H) => H.logs().some(l => /\b(for|while)\b/.test(l.cmd) && /check\.sh/.test(l.cmd) && (l.out.match(/\b(OK|FAIL)\b/g) || []).length >= 3) }
    ],
    quiz: { q: "Which exit code means \"success\" in Bash?", a: /^0$/, why: "0 means success; 1-255 are different kinds of failure. `echo $?` shows the last command's exit code, and `&&`, `if` and `set -e` all act on it." },
    hints: ["Line 1 is the shebang: `#!/usr/bin/env bash`. Line 2: `set -euo pipefail` stops on errors (-e), on unset variables (-u) and on failures inside pipes (pipefail).", "`$#` is the number of arguments and `$1` the first one. `if [ $# -ne 1 ]; then echo \"usage: $0 URL\" >&2; exit 2; fi` refuses to run without one. `chmod +x check.sh` makes it executable; run it as `./check.sh`.", "`curl -f` fails on HTTP errors (404, 500) as well as on connection errors, so `if curl -fsS -o /dev/null \"$url\"; then echo OK; else echo FAIL; exit 1; fi` covers both. For the loop: `while read -r url; do ./check.sh \"$url\" || true; done < urls.txt`."],
    solution: ["cd scripts", "cat urls.txt", "nano check.sh", { edit: "/home/dev/scripts/check.sh", text: CHECK_SH }, "chmod +x check.sh", "./check.sh", "echo $?", "./check.sh http://shop-staging:8080/health", "echo $?", "./check.sh http://shop-staging:9090/health", "echo $?", "while read -r url; do ./check.sh \"$url\" || true; done < urls.txt", { answer: "0" }]
  });

  /* ================= Git like a pro ================= */
  const PRICES0 = "# CatShop prices (EUR)\nyarn-ball: 2.99\nlaser-pointer: 5.99\ncat-tree: 79.00\nfeather-wand: 6.50\nfree_shipping_over: 50\n";
  const RESOLVED = "# CatShop prices (EUR)\nyarn-ball: 2.49\nlaser-pointer: 4.99\ncat-tree: 79.00\nfeather-wand: 6.50\nfree_shipping_over: 50\ngift_wrap_price: 2.50\n";
  after("s0-bash", {
    id: "s0-git", stage: 0, icon: "🌿", title: "Git like a pro", xp: 90,
    story: "In `~/shop-config`, Sam put summer prices on the branch `sam/summer-prices` while main moved on, and both changed the laser pointer's price. Someone also committed a debug setting that writes customers' emails to the logs. Add your own change on a branch, merge everything into main (keep Sam's summer prices), and undo the bad commit without rewriting history that others already have.",
    why: "Branches, merges and conflicts are daily life on any team, and config and infrastructure live in Git too. `git revert` is the safe undo for shared history; `git reset` on a pushed branch breaks everyone else's copy.",
    setup(w) {
      E.home(w);
      const lap = w.hosts.laptop, dir = "/home/dev/shop-config"; lap.repos = lap.repos || {};
      if (!lap.repos[dir]) {
        const repo = lap.repos[dir] = { branch: "main", branches: { main: null }, commits: {}, staged: {} };
        const G = Sim.git; let t = tickAt(-3, 10);
        const c = (files, msg, author) => { const sha = G.commit(w, repo, files, msg, author); repo.commits[sha].t = (t += 900); return sha; };
        const app0 = "# CatShop app settings\nport = 3000\nlog_level = info\ncurrency = EUR\n";
        c({ "prices.yaml": PRICES0, "app.conf": app0 }, "Initial shop config", "sam");
        const base = c({ "prices.yaml": PRICES0, "app.conf": app0.replace("currency = EUR\n", "currency = EUR\nsession_minutes = 30\n") }, "Longer sessions", "dev");
        repo.branches["sam/summer-prices"] = base; repo.branch = "sam/summer-prices";
        c({ "prices.yaml": PRICES0.replace("laser-pointer: 5.99", "laser-pointer: 4.99"), "app.conf": app0.replace("currency = EUR\n", "currency = EUR\nsession_minutes = 30\n") }, "Summer sale: cheaper laser pointer", "sam");
        c({ "prices.yaml": PRICES0.replace("laser-pointer: 5.99", "laser-pointer: 4.99").replace("yarn-ball: 2.99", "yarn-ball: 2.49"), "app.conf": app0.replace("currency = EUR\n", "currency = EUR\nsession_minutes = 30\n") }, "Summer sale: yarn balls too", "sam");
        repo.branch = "main";
        const appM = app0.replace("currency = EUR\n", "currency = EUR\nsession_minutes = 30\n");
        c({ "prices.yaml": PRICES0.replace("laser-pointer: 5.99", "laser-pointer: 6.49"), "app.conf": appM }, "Laser pointer costs more from our supplier", "dev");
        const bad = c({ "prices.yaml": PRICES0.replace("laser-pointer: 5.99", "laser-pointer: 6.49"), "app.conf": appM.replace("log_level = info\n", "log_level = info\nlog_customer_emails = true\n") }, "debug: log customer emails", "alex");
        c({ "prices.yaml": PRICES0.replace("laser-pointer: 5.99", "laser-pointer: 6.49").replace("cat-tree: 79.00", "cat-tree: 74.00"), "app.conf": appM.replace("log_level = info\n", "log_level = info\nlog_customer_emails = true\n") }, "Cat tree on offer", "dev");
        w.flags.badSha = bad; w.flags.samHead = repo.branches["sam/summer-prices"];
        Sim.git.checkoutFiles(lap, dir, {}, Sim.git.snap(repo.commits, repo.branches.main));
        Object.keys(lap.fs).filter(k => k.startsWith(dir)).forEach(k => { lap.fs[k].o = "dev"; lap.fs[k].g = "dev"; });
      }
      E.cd(w, "/home/dev");
      return "The repository is `~/shop-config`. `git log --oneline --graph --all` shows every branch.";
    },
    tasks: [
      { id: "history", text: "Look at the history, one line per commit, including the other branch", check: (w, H) => H.ran(/git\s+log\b.*(--oneline|--pretty=oneline|--format=)/) },
      { id: "branch", text: "On a new branch `feature/gift-wrap`, add the line `gift_wrap_price: 2.50` to `prices.yaml` and commit it", check: w => { const r = w.hosts.laptop.repos["/home/dev/shop-config"]; const s = r && r.branches["feature/gift-wrap"]; return !!s && /gift_wrap_price:\s*2\.50/.test((r.commits[s].files || {})["prices.yaml"] || ""); } },
      { id: "merge", text: "Merge `feature/gift-wrap` and `sam/summer-prices` into `main`, resolving the conflict (keep Sam's 4.99)", check: w => { const lap = w.hosts.laptop, r = lap.repos["/home/dev/shop-config"]; if (!r || r.merging) return false; const anc = Sim.git.ancestors(r.commits, r.branches.main); const gw = r.branches["feature/gift-wrap"]; const f = (r.commits[r.branches.main].files || {})["prices.yaml"] || ""; return !!gw && anc.has(gw) && anc.has(w.flags.samHead) && !/^(<<<<<<<|=======|>>>>>>>)/m.test(f) && /laser-pointer:\s*4\.99/.test(f) && /yarn-ball:\s*2\.49/.test(f) && /gift_wrap_price/.test(f); } },
      { id: "revert", text: "Undo the commit that logs customer emails, without rewriting history", check: w => { const r = w.hosts.laptop.repos["/home/dev/shop-config"]; if (!r) return false; const head = r.branches.main; const anc = Sim.git.ancestors(r.commits, head); const conf = (r.commits[head].files || {})["app.conf"] || ""; return anc.has(w.flags.badSha) && !/log_customer_emails\s*=\s*true/.test(conf) && [...anc].some(s => /^Revert "debug: log customer emails"/.test(r.commits[s].msg)); } }
    ],
    quiz: { q: "Which git command shows who last changed each line of a file?", a: /^(git\s+)?blame$/i, why: "`git blame prices.yaml` prints the commit, author and date next to every line: the quickest way to find who changed a value, and the commit message tells you why." },
    hints: ["`git log --oneline --graph --all` draws every branch. `git switch -c feature/gift-wrap` makes a branch and moves onto it; then edit, `git add prices.yaml`, `git commit -m \"...\"`.", "Back on main (`git switch main`), `git merge feature/gift-wrap`, then `git merge sam/summer-prices`. Git stops with CONFLICT: open `prices.yaml`, keep the lines you want, delete the `<<<<<<<`, `=======` and `>>>>>>>` markers, then `git add prices.yaml` and `git commit`.", "Find the bad commit with `git log --oneline` (or `git blame app.conf`), then `git revert <its id>`. Revert adds a new commit that undoes it; everyone else can just pull."],
    solution: ["cd shop-config", "git log --oneline --graph --all", "git switch -c feature/gift-wrap", "echo 'gift_wrap_price: 2.50' >> prices.yaml", "git add prices.yaml", "git commit -m 'Add gift wrap price'", "git switch main", "git merge feature/gift-wrap", "git merge sam/summer-prices", "git status", "cat prices.yaml", "nano prices.yaml", { edit: "/home/dev/shop-config/prices.yaml", text: RESOLVED }, "git add prices.yaml", "git commit -m 'Merge sam/summer-prices'", "git blame app.conf", { run: w => `git revert ${w.flags.badSha.slice(0, 7)}` }, "git log --oneline", { answer: "git blame" }]
  });

  /* ================= Backups on a schedule (cron) ================= */
  const BACKUP_SH = "#!/bin/bash\n# Nightly backup of CatShop's uploaded files\nset -euo pipefail\nstamp=$(date +%F-%H%M)\ntar -czf /var/backups/catshop/uploads-$stamp.tar.gz -C /srv/catshop uploads\necho \"backup done: uploads-$stamp.tar.gz\"\n";
  const newArchives = (w, H) => FS.ls(w.hosts.web1, "/var/backups/catshop").filter(n => /\.tar\.gz$/.test(n)).map(n => w.hosts.web1.fs["/var/backups/catshop/" + n]).filter(n => n && (n.mt || 0) >= SIM_BASE); // newer than every seeded archive, so re-opening the mission doesn't forget it
  after("s1-systemd", {
    id: "s1-cron", stage: 1, icon: "⏰", title: "Backups on a schedule", xp: 110,
    story: "Customers' uploaded photos on web1 are backed up every night by a cron job, or they were: the newest archive in `/var/backups/catshop` is days old and nobody noticed. Find out why, fix the job so it runs and leaves a log, prove the backup is usable, and stop old archives from filling the disk.",
    why: "cron is how servers do things on a schedule: backups, clean-ups, reports, certificate renewals. Its classic traps (a different PATH, no terminal, output thrown away) catch everyone once. Untested backups are just hope.",
    setup(w) {
      E.home(w); const h = E.web1(w); E.deployUser(w, h); E.cron(w, h);
      if (!FS.get(h, "/home/deploy/backup.sh")) {
        FS.write(h, "/home/deploy/backup.sh", BACKUP_SH, { o: "deploy", g: "deploy", m: 0o755 });
        FS.mkdir(h, "/srv/catshop/uploads", { o: "deploy" });
        ["whiskers.jpg", "mittens-in-box.jpg", "tiger-nap.png", "order-1042-receipt.pdf"].forEach((n, i) => FS.write(h, `/srv/catshop/uploads/${n}`, `[sim] binary file ${n}`, { o: "deploy", g: "deploy", sz: 180000 + i * 91234 }));
        FS.mkdir(h, "/var/backups/catshop", { o: "deploy", g: "deploy" });
        for (let d = 11; d >= 5; d--) { const day = new Date(SIM_BASE - d * 86400000); const name = `uploads-${day.getUTCFullYear()}-${p2(day.getUTCMonth() + 1)}-${p2(day.getUTCDate())}-0200.tar.gz`; FS.write(h, `/var/backups/catshop/${name}`, "\u001f\u008bGZ\n\u001f\u008bTAR\n" + JSON.stringify({ files: [{ n: "uploads/", t: "d", m: 493, o: "deploy", g: "deploy" }, { n: "uploads/whiskers.jpg", t: "f", c: "[sim]", m: 420, o: "deploy", g: "deploy", sz: 180000 }] }), { o: "deploy", g: "deploy", sz: 612000, mt: Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 2, 0) }); }
        FS.write(h, "/var/log/catshop-backup.log", "", { o: "deploy", g: "deploy", m: 0o644 });
        Sim.cron.install(w, h, "deploy", "# nightly backup of customer uploads\n0 2 * * * backup.sh\n");
        // the last four nights: cron ran it, the shell couldn't find it, and the error was thrown away
        const old = [];
        for (let d = 4; d >= 1; d--) { const t = tickAt(-d, 2); old.push({ t, unit: "CRON", msg: "(deploy) CMD (backup.sh)", prio: 6 }, { t, unit: "CRON", msg: "(CRON) info (No MTA installed, discarding output)", prio: 6 }); }
        h.journal.unshift(...old);
      }
      return "Connect with `ssh deploy@web1`. `timewarp` [sim] fast-forwards the clock so you don't have to wait for 02:00.";
    },
    tasks: [
      { id: "evidence", text: "Find proof in the system log that cron did try to run the backup", check: (w, H) => H.logs().some(l => l.host === "web1" && /syslog|journalctl/.test(l.cmd) && /CMD \(backup\.sh\)/.test(l.out)) },
      { id: "fix", text: "Fix deploy's crontab: call the script by its full path and append its output, errors included, to `/var/log/catshop-backup.log`", check: w => { const t = ((w.hosts.web1 || {}).crontabs || {}).deploy || ""; return Sim.cron.parse(t).jobs.some(j => /(^|\s)\/home\/deploy\/backup\.sh\b/.test(j.cmd) && />>\s*\/var\/log\/catshop-backup\.log/.test(j.cmd) && /2>&1/.test(j.cmd)); } },
      { id: "ran", text: "Let cron run it (fast-forward with `timewarp`) and confirm a fresh archive appeared", check: (w, H) => (w.cronRuns || []).some(r => r.host === "web1" && r.user === "deploy" && /\/home\/deploy\/backup\.sh/.test(r.cmd) && r.code === 0) && newArchives(w, H).length > 0 },
      { id: "verify", text: "Prove the newest backup is usable: list what's inside it", check: (w, H) => H.logs().some(l => l.host === "web1" && /\btar\b/.test(l.cmd) && /(^|\s)-?\w*t\w*\b/.test(l.cmd.replace(/^.*?\btar\b/, "")) && /uploads\/whiskers\.jpg/.test(l.out)) && newArchives(w, H).length > 0 },
      { id: "retention", text: "Keep only the last 7 days: delete older archives automatically, then let it run", check: w => { const h = w.hosts.web1; if (!h) return false; const src = ((h.crontabs || {}).deploy || "") + "\n" + (FS.read(h, "/home/deploy/backup.sh") || ""); const auto = /find\s+\/var\/backups\/catshop\b[^\n]*-mtime\s+\+[67]\b[^\n]*-delete/.test(src); const old = FS.ls(h, "/var/backups/catshop").map(n => h.fs["/var/backups/catshop/" + n]).filter(n => n && Math.floor(Sim.fileAgeDays(w, n)) > 7); return auto && old.length === 0; } }
    ],
    quiz: { q: "In the cron schedule `30 2 * * 1`, on which day of the week does the job run?", a: /^(mon(day)?|1)$/i, why: "The fields are minute, hour, day of month, month, day of week. 30 2 * * 1 is 02:30 every Monday (0 and 7 are Sunday)." },
    hints: ["`crontab -l` shows deploy's jobs. Cron logs every run to the system log: `grep CRON /var/log/syslog` (or `journalctl -t CRON`). Notice \"No MTA installed, discarding output\": the error message was thrown away.", "Cron runs jobs with `/bin/sh`, in your home directory, with a tiny PATH (`/usr/bin:/bin`), so `backup.sh` alone isn't found. Use `/home/deploy/backup.sh` and add `>> /var/log/catshop-backup.log 2>&1` so you can see what happened. Edit with `crontab -e`.", "`timewarp 02:01` [sim] jumps to just after 02:00. Then `ls -lt /var/backups/catshop` and `tar -tzf <newest file>`. For retention, add a second line such as `30 2 * * * find /var/backups/catshop -name '*.tar.gz' -mtime +7 -delete` and warp past 02:30."],
    solution: ["ssh deploy@web1", "crontab -l", "ls -lt /var/backups/catshop", "grep CRON /var/log/syslog | tail -4", "cat backup.sh", "nano mycron", { edit: "/home/deploy/mycron", text: "# nightly backup of customer uploads, with a log\n0 2 * * * /home/deploy/backup.sh >> /var/log/catshop-backup.log 2>&1\n# keep 7 days of archives\n30 2 * * * find /var/backups/catshop -name '*.tar.gz' -mtime +7 -delete\n" }, "crontab mycron", "crontab -l", "timewarp 02:31", "cat /var/log/catshop-backup.log", "ls -lt /var/backups/catshop", "tar -tzf /var/backups/catshop/uploads-2026-12-03-0200.tar.gz", { answer: "Monday" }]
  });

  /* ================= Where did the logs go? (journalctl + logrotate) ================= */
  const ORDERS_UNIT = "[Unit]\nDescription=CatShop orders API\nAfter=network.target\n\n[Service]\nUser=orders\nExecStart=/opt/orders/bin/orders-api --log /var/log/orders/orders.log\nExecReload=/bin/kill -HUP $MAINPID\nRestart=always\n\n[Install]\nWantedBy=multi-user.target\n";
  const ORDERS_LOG = "/var/log/orders/orders.log";
  Sim.daemons["/opt/orders/bin/orders-api"] = (w, h) => { h.ordersLog = ORDERS_LOG; if (!FS.get(h, ORDERS_LOG)) FS.write(h, ORDERS_LOG, "", { o: "orders", g: "orders" }); return { procs: [{ cmd: "/opt/orders/bin/orders-api --log /var/log/orders/orders.log", kind: "orders", cpu: 3.1, mem: 4.2, listen: [{ port: 7000, addr: "127.0.0.1" }] }], log: "orders-api listening on 127.0.0.1:7000, logging to /var/log/orders/orders.log" }; };
  Sim.reloaders.orders = (w, h) => { h.ordersLog = ORDERS_LOG; if (!FS.get(h, ORDERS_LOG)) FS.write(h, ORDERS_LOG, "", { o: "orders", g: "orders" }); Sim.jlog(w, h, "orders", "SIGHUP received: reopened /var/log/orders/orders.log"); return { ok: true }; };
  { const prev = Sim.onRename; Sim.onRename = (w, h, from, to) => { if (prev) prev(w, h, from, to); if (h.ordersLog === from) h.ordersLog = /\.gz$/.test(to) ? null : to; }; }
  Sim.tickers.push({ name: "orders-log", run(w) {
    for (const h of Object.values(w.hosts)) {
      if (!h.units || !h.units.orders || h.units.orders.active !== "active") continue;
      const ts = Sim.iso(Sim.now(w)); const err = w.tick % 23 === 0; const msg = err ? "ERROR payment provider timeout after 10s (order " + (5000 + (w.tick % 997)) + ")" : Sim.pick(w, ["INFO order created", "INFO GET /orders/recent 200 8ms", "INFO stock synced", "INFO order paid"]);
      if (err) Sim.jlog(w, h, "orders", msg.replace(/^ERROR /, ""), 3);
      if (!h.ordersLog) { h.ordersGhost = (h.ordersGhost || 0) + 52000; continue; }
      const n = FS.get(h, h.ordersLog); if (!n) continue;
      const L = (n.c ? n.c.split("\n").filter(Boolean) : []); L.push(`${ts} ${msg}`); n.c = L.slice(-120).join("\n") + "\n"; n.sz = (n.sz ?? 0) + 52000; n.mt = Sim.now(w);
    }
  } });
  after("s1-cron", {
    id: "s1-logs", stage: 1, icon: "🗞️", title: "Where did the logs go?", xp: 110,
    story: "The orders API on web1 writes its own log file, and that file has never been rotated: it's several gigabytes and the disk alarm is about to go off. At the same time, support says some payments failed in the last hour. Read the right logs quickly, then set up log rotation so this never happens again, without the app losing its log file.",
    why: "Logs are your evidence, but they grow forever unless something rotates them. journalctl filters the system journal by service, priority and time; logrotate keeps app log files small. Get rotation wrong and the app writes into a file that no longer exists.",
    setup(w) {
      E.home(w); const h = E.web1(w); E.deployUser(w, h);
      if (!FS.get(h, "/etc/systemd/system/orders.service")) {
        E.user(w, h, "orders"); FS.write(h, "/opt/orders/bin/orders-api", "ELF", { m: 0o755 });
        FS.mkdir(h, "/var/log/orders", { o: "orders", g: "orders" });
        const lines = []; for (let i = 0; i < 100; i++) lines.push(`${Sim.iso(SIM_BASE - (100 - i) * 600000)} ${i % 17 === 3 ? "ERROR payment provider timeout after 10s" : "INFO order created"}`);
        FS.write(h, ORDERS_LOG, lines.join("\n") + "\n", { o: "orders", g: "orders", sz: Math.round(6.4 * GB) });
        FS.write(h, "/var/log/auth.log", "Dec  2 08:59:01 web1 sshd[812]: Accepted publickey for root\n", { sz: 2 * MB }); FS.write(h, "/var/log/kern.log", "", { sz: 640 * 1024 });
        FS.write(h, "/etc/systemd/system/orders.service", ORDERS_UNIT);
        const u = Sim.systemd.unit(h, "orders"); u.loaded = Sim.hash(ORDERS_UNIT); u.loadedText = ORDERS_UNIT; u.enabled = true; Sim.systemd.start(w, h, "orders");
        for (let k = 1; k <= 6; k++) h.journal.push({ t: w.tick - k * 260, unit: "orders", msg: "payment provider timeout after 10s (order " + (4900 + k) + ")", prio: 3 });
        for (let k = 1; k <= 3; k++) h.journal.push({ t: w.tick - 4000 - k * 300, unit: "orders", msg: "payment provider timeout after 10s (yesterday)", prio: 3 });
        h.journal.sort((a, b) => a.t - b.t);
        FS.mkdir(h, "/etc/logrotate.d"); if (!FS.get(h, "/etc/logrotate.conf")) FS.write(h, "/etc/logrotate.conf", "# see \"man logrotate\" for details\nweekly\nrotate 4\ncreate\ninclude /etc/logrotate.d\n");
        FS.write(h, "/etc/logrotate.d/rsyslog", "/var/log/syslog\n/var/log/auth.log\n{\n\trotate 4\n\tweekly\n\tmissingok\n\tnotifempty\n\tcompress\n\tdelaycompress\n}\n");
      }
      return "Connect with `ssh deploy@web1` (deploy can use sudo). The service is called `orders`.";
    },
    tasks: [
      { id: "errors", text: "Show only the error messages from the `orders` service in the last hour", check: (w, H) => H.logs().some(l => l.host === "web1" && /journalctl\b/.test(l.cmd) && /-u\s*orders|--unit[= ]orders/.test(l.cmd) && /-p\s*(err|3)|--priority[= ](err|3)/.test(l.cmd) && /--since|-S\b/.test(l.cmd) && /payment provider timeout/.test(l.out)) },
      { id: "big", text: "Find what's taking the space under `/var/log`", check: (w, H) => H.logs().some(l => l.host === "web1" && /\bdu\b/.test(l.cmd) && /\/var\/log/.test(l.cmd) && /orders/.test(l.out)) },
      { id: "config", text: "Write `/etc/logrotate.d/orders` for `/var/log/orders/*.log`: daily, keep 7, compressed, and make sure the app keeps logging after a rotation", check: w => { const h = w.hosts.web1; const t = h && FS.read(h, "/etc/logrotate.d/orders"); if (!t) return false; const r = Sim.logrotate.parse(t, h); const b = r.blocks && r.blocks.find(b => b.paths.some(p => /^\/var\/log\/orders\/(\*|orders)\.log$/.test(p))); return !!b && b.freq === "daily" && b.rotate === 7 && !!b.compress && (!!b.copytruncate || /systemctl\s+(reload|restart|kill)\b.*orders|kill\s+-HUP/.test(b.postrotate || "")); } },
      { id: "rotate", text: "Dry-run your config, then force a rotation", check: (w, H) => { const h = w.hosts.web1; return H.ran(/logrotate\b.*(-d|--debug)\b/, "web1") && !!h && (FS.get(h, ORDERS_LOG + ".1") || FS.get(h, ORDERS_LOG + ".1.gz")) && FS.size(h, ORDERS_LOG) < 50 * MB; } },
      { id: "writing", text: "Check that the app is writing to the fresh `orders.log`, not to the rotated file", check: (w, H) => { const h = w.hosts.web1; return !!h && h.ordersLog === ORDERS_LOG && !!(FS.get(h, ORDERS_LOG + ".1") || FS.get(h, ORDERS_LOG + ".1.gz")) && (FS.read(h, ORDERS_LOG) || "").trim().length > 0 && H.logs().some(l => l.host === "web1" && /(tail|cat|ls)\b.*orders/.test(l.cmd) && l.t > (w.flags.lrForced ?? Infinity)); } }
    ],
    quiz: { q: "Which number is the \"err\" priority in journalctl -p?", a: /^3$/, why: "Priorities go from 0 (emerg) to 7 (debug): 0 emerg, 1 alert, 2 crit, 3 err, 4 warning, 5 notice, 6 info. `-p err` (or `-p 3`) shows err and everything more serious." },
    hints: ["`journalctl -u orders -p err --since \"1 hour ago\"` filters by unit, priority and time. `sudo du -sh /var/log/* | sort -h` lists what's big, smallest first.", "With `sudo nano /etc/logrotate.d/orders` write a block: `/var/log/orders/*.log {` then `daily`, `rotate 7`, `compress`, `delaycompress`, `missingok`, `notifempty`, and `copytruncate` (or a `postrotate` script with `systemctl reload orders` and `endscript`), then `}`.", "Test with `sudo logrotate -d /etc/logrotate.d/orders` (changes nothing), then `sudo logrotate -f /etc/logrotate.d/orders`. Wait a moment (`sleep 10`) and `ls -lh /var/log/orders` + `tail -3 /var/log/orders/orders.log`: new lines should land in orders.log."],
    solution: ["ssh deploy@web1", "df -h", "journalctl -u orders -p err --since \"1 hour ago\"", "sudo du -sh /var/log/* | sort -h", "ls -lh /var/log/orders", "sudo nano /etc/logrotate.d/orders", { edit: "/etc/logrotate.d/orders", text: "/var/log/orders/*.log {\n    daily\n    rotate 7\n    compress\n    delaycompress\n    missingok\n    notifempty\n    copytruncate\n}\n" }, "sudo logrotate -d /etc/logrotate.d/orders", "sudo logrotate -f /etc/logrotate.d/orders", "sleep 10", "ls -lh /var/log/orders", "tail -3 /var/log/orders/orders.log", "df -h", { answer: "3" }]
  });
  { const lr0 = Sim.cmds.logrotate; Sim.cmds.logrotate = (x, a) => { const r = lr0(x, a); if (r === 0 && a.some(s => /^-\w*f|^--force/.test(s))) x.w.flags.lrForced = x.w.tick; return r; }; }

  /* ================= Why is the server so slow? (load, nice, OOM, MemoryMax) ================= */
  const IMG_UNIT = "[Unit]\nDescription=CatShop image worker (resizes product photos)\nAfter=network.target\n\n[Service]\nUser=imgworker\nEnvironmentFile=/etc/imgworker/worker.env\nExecStart=/opt/imgworker/bin/image-worker\nRestart=always\n\n[Install]\nWantedBy=multi-user.target\n";
  const IMG_UNIT_FIXED = IMG_UNIT.replace("Restart=always\n", "Restart=always\nMemoryMax=512M\n");
  const parseSize = v => { const m = String(v || "").trim().match(/^(\d+(?:\.\d+)?)\s*([KMGT]?)i?B?$/i); return m ? Number(m[1]) * ({ "": 1, K: 1024, M: MB, G: GB, T: GB * 1024 }[m[2].toUpperCase()]) : null; };
  Sim.daemons["/opt/imgworker/bin/image-worker"] = (w, h, u) => {
    const env = {}; const ef = (u.svc.EnvironmentFile || "").replace(/^-/, ""); const txt = ef && FS.read(h, ef);
    if (ef && txt == null && !(u.svc.EnvironmentFile || "").startsWith("-")) return { err: `Failed to load environment files: No such file or directory` };
    (txt || "").split("\n").forEach(l => { const m = l.match(/^\s*([A-Z_]+)\s*=\s*(\S*)/); if (m) env[m[1]] = m[2]; });
    const cache = Number(env.CACHE_MAX_MB || 0); const memMax = parseSize(u.svc.MemoryMax);
    if (cache > 0 && memMax) w.flags.imgFixedAt = w.tick;
    return { procs: [{ cmd: "/opt/imgworker/bin/image-worker", kind: "imgworker", cpu: 35, rss: 150 * MB, cacheMax: cache, memMax }], log: `image-worker started (cache limit: ${cache > 0 ? cache + " MB" : "unlimited"})` };
  };
  Sim.tickers.push({ name: "imgworker-mem", run(w) {
    for (const h of Object.values(w.hosts)) {
      const p = h.procs.find(q => q.kind === "imgworker"); if (!p) continue;
      const cap = p.cacheMax > 0 ? (150 + p.cacheMax) * MB : Infinity; p.rss = Math.min(cap, p.rss + 28 * MB); p.cpu = p.rss >= cap ? 6 : 38;
      const kb = Math.round(p.rss / 1024);
      if (p.memMax && p.rss > p.memMax) {
        Sim.kmsg(w, h, `Memory cgroup out of memory: Killed process ${p.pid} (image-worker) total-vm:${kb + 90000}kB, anon-rss:${kb}kB, file-rss:0kB, shmem-rss:0kB, UID:998 pgtables:${Math.round(kb / 500)}kB oom_score_adj:0`);
        Sim.jlog(w, h, "image-worker", "image-worker.service: A process of this unit has been killed by the OOM killer.", 3); Sim.procExit(w, h, p, "SIGKILL"); w.flags.imgKill = w.tick; continue;
      }
      if (Sim.memUsed(h) > h.mem.total * 0.97) {
        Sim.kmsg(w, h, `Out of memory: Killed process ${p.pid} (image-worker) total-vm:${kb + 90000}kB, anon-rss:${kb}kB, file-rss:0kB, shmem-rss:0kB, UID:998 pgtables:${Math.round(kb / 500)}kB oom_score_adj:0`);
        Sim.jlog(w, h, "image-worker", "image-worker.service: A process of this unit has been killed by the OOM killer.", 3); Sim.procExit(w, h, p, "SIGKILL"); w.flags.imgKill = w.tick;
      }
    }
  } });
  after("s1-logs", {
    id: "s1-perf", stage: 1, icon: "🐢", title: "Why is the server so slow?", xp: 120,
    story: "worker1 is crawling: pages that resize product photos time out, and the image worker \"keeps restarting for no reason\". Finance is also running a huge yearly report on the same box and needs it to finish. Find out what's eating the CPU and the memory, keep the report alive but polite, and stop the worker from taking the whole server down.",
    why: "\"The server is slow\" is the most common ticket of all. Load average, top, free and the kernel log tell you whether it's CPU, memory or disk. nice decides who gets the CPU, and the OOM killer is what Linux does when memory runs out: it kills the biggest process.",
    setup(w) {
      E.home(w);
      let h = w.hosts.worker1;
      if (!h) {
        h = E.vm(w, "worker1", { ip: "203.0.113.60", priv: "10.0.0.60", memMb: 2048, label: "worker1" }); h.cpus = 2;
        E.authorize(w, h, "root"); E.etcHosts(w, w.hosts.laptop, "worker1", "203.0.113.60"); E.known(w, "worker1");
        E.user(w, h, "analytics"); E.user(w, h, "imgworker");
        FS.write(h, "/opt/reports/build_all.py", "# builds every sales report for the year\n", { o: "analytics" });
        Sim.spawn(w, h, { user: "analytics", cmd: "/usr/bin/python3 /opt/reports/build_all.py --year 2026", cpu: 192.4, mem: 3.1 });
        FS.write(h, "/opt/imgworker/bin/image-worker", "ELF", { m: 0o755 });
        FS.write(h, "/etc/imgworker/worker.env", "# image-worker settings\n# CACHE_MAX_MB: how much memory the resize cache may use (0 = unlimited)\nCACHE_MAX_MB=0\n");
        FS.write(h, "/etc/systemd/system/image-worker.service", IMG_UNIT);
        const u = Sim.systemd.unit(h, "image-worker"); u.loaded = Sim.hash(IMG_UNIT); u.loadedText = IMG_UNIT; u.enabled = true;
        for (let k = 6; k >= 1; k--) { const t = w.tick - k * 200; (h.kmsg = h.kmsg || []).push({ t, msg: `Out of memory: Killed process ${3000 + k * 17} (image-worker) total-vm:1985112kB, anon-rss:1702344kB, file-rss:0kB, shmem-rss:0kB, UID:998 pgtables:3420kB oom_score_adj:0` }); h.journal.push({ t, unit: "kernel", msg: `Out of memory: Killed process ${3000 + k * 17} (image-worker)`, prio: 3 }, { t, unit: "image-worker", msg: "image-worker.service: A process of this unit has been killed by the OOM killer.", prio: 3 }, { t, unit: "image-worker", msg: "image-worker.service: Main process exited, code=killed, status=9/KILL", prio: 3 }, { t: t + 2, unit: "image-worker", msg: `image-worker.service: Scheduled restart job, restart counter is at ${20 - k}.`, prio: 6 }); }
        h.journal.sort((a, b) => a.t - b.t);
        Sim.systemd.start(w, h, "image-worker");
      }
      return "Connect with `ssh root@worker1`.";
    },
    tasks: [
      { id: "load", text: "Check the load average and how many CPUs the server has", check: (w, H) => H.ran(/^(uptime|top|w)\b|;\s*uptime|&&\s*uptime/, "worker1") && H.ran(/\bnproc\b|\blscpu\b|cpuinfo/, "worker1") },
      { id: "nice", text: "Find the CPU hog and lower its priority so others get the CPU first (don't kill it: finance needs the report)", check: w => { const h = w.hosts.worker1; const p = h && h.procs.find(q => /build_all\.py/.test(q.cmd)); return !!p && (p.nice || 0) >= 10; } },
      { id: "oom", text: "Find out why `image-worker` keeps restarting", check: (w, H) => H.logs().some(l => l.host === "worker1" && /dmesg|journalctl/.test(l.cmd) && /Killed process|OOM killer/.test(l.out)) },
      { id: "fix", text: "Fix it: cap the cache in `/etc/imgworker/worker.env` and give the service a hard memory limit (`MemoryMax`), then restart it", check: w => { const h = w.hosts.worker1; if (!h) return false; const env = FS.read(h, "/etc/imgworker/worker.env") || ""; const m = env.match(/^\s*CACHE_MAX_MB\s*=\s*(\d+)/m); const unit = h.units["image-worker"] || {}; const p = h.procs.find(q => q.kind === "imgworker"); return !!m && Number(m[1]) > 0 && Number(m[1]) <= 1024 && /MemoryMax\s*=/.test(unit.loadedText || "") && !!p && p.cacheMax > 0 && !!p.memMax && unit.active === "active"; } },
      { id: "stable", text: "Watch it stay up: no OOM kills for 5 minutes after your fix", check: w => { const f = w.flags.imgFixedAt; return f != null && w.tick - f >= 150 && !((w.flags.imgKill ?? -1) > f) && (w.hosts.worker1.units["image-worker"] || {}).active === "active"; } }
    ],
    quiz: { q: "On a server with 2 CPUs, is a load average of 4.0 overloaded? (yes/no)", a: /^y(es)?$/i, why: "Load average counts processes running or waiting for a CPU. 2 CPUs can run 2 at a time; a load of 4 means on average two more are queueing. Compare the load to `nproc`." },
    hints: ["`uptime` shows the load average for 1, 5 and 15 minutes; `nproc` the number of CPUs. `top` (or `ps aux --sort=-%cpu | head`) shows who uses the CPU.", "`renice -n 10 -p PID` lowers a process's priority (higher nice = nicer to others). `pgrep -f build_all.py` finds its PID. For the restarts: `journalctl -u image-worker -n 20` and `dmesg -T | grep -i 'killed process'`.", "Set `CACHE_MAX_MB=256` in `/etc/imgworker/worker.env`, add `MemoryMax=512M` under `[Service]` in `/etc/systemd/system/image-worker.service`, then `systemctl daemon-reload` and `systemctl restart image-worker`. `timewarp +5m` [sim] and check `systemctl status image-worker` again."],
    solution: ["ssh root@worker1", "uptime", "nproc", "ps aux --sort=-%cpu | head -5", "renice -n 10 -p $(pgrep -f build_all.py)", "systemctl status image-worker", "journalctl -u image-worker -n 20", "dmesg -T | grep -i 'killed process'", "free -h", "cat /etc/imgworker/worker.env", "nano /etc/imgworker/worker.env", { edit: "/etc/imgworker/worker.env", text: "# image-worker settings\n# CACHE_MAX_MB: how much memory the resize cache may use (0 = unlimited)\nCACHE_MAX_MB=256\n" }, "nano /etc/systemd/system/image-worker.service", { edit: "/etc/systemd/system/image-worker.service", text: IMG_UNIT_FIXED }, "systemctl daemon-reload", "systemctl restart image-worker", "timewarp +6m", "systemctl status image-worker", "free -h", { answer: "yes" }]
  });
  void reEsc;
}
