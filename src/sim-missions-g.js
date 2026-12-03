/* ===================== Academy missions: Phase 2, networking and containers =====================
   502 vs 504 behind nginx, containers that can't reach each other, and firewall rules by subnet. */
{
  const E = Sim.ensure;
  const after = (afterId, m) => { const i = Sim.missions.findIndex(q => q.id === afterId); let j = i + 1; while (Sim.missions[j] && Sim.missions[j].phase2) j++; Sim.missions.splice(i >= 0 ? j : Sim.missions.length, 0, m); m.phase2 = true; return m; };
  const quiet = (w, frame, line) => { const x = Sim.ctx(w, frame, { user: frame.user }); try { Sim.runList(x, Sim.parseLine(line)); } catch (e) { /* setup */ } w.pending = null; return x; };

  /* ================= 502 or 504? ================= */
  const SITE = "server {\n    listen 80 default_server;\n    server_name api1;\n\n    # the search service\n    location /api/search/ {\n        proxy_pass http://127.0.0.1:4000;\n    }\n\n    # everything else: the CatShop app\n    location / {\n        proxy_pass http://127.0.0.1:3000;\n        proxy_read_timeout 30s;\n    }\n}\n";
  const SITE_FIXED = "server {\n    listen 80 default_server;\n    server_name api1;\n\n    # the search service\n    location /api/search/ {\n        proxy_pass http://127.0.0.1:4000;\n    }\n\n    # the yearly report really takes over a minute: give only this path more time\n    location /api/reports/ {\n        proxy_pass http://127.0.0.1:3000;\n        proxy_read_timeout 120s;\n    }\n\n    # everything else: the CatShop app\n    location / {\n        proxy_pass http://127.0.0.1:3000;\n        proxy_read_timeout 30s;\n    }\n}\n";
  const SEARCH_UNIT = "[Unit]\nDescription=CatShop search API\nAfter=network.target\n\n[Service]\nUser=search\nExecStart=/opt/search/bin/serch-api --port 4000\nRestart=on-failure\n\n[Install]\nWantedBy=multi-user.target\n";
  Sim.daemons["/opt/search/bin/search-api"] = (w, h) => ({ procs: [{ user: "search", ...Sim.apps.proc(w, { name: "search", cmd: "/opt/search/bin/search-api --port 4000" }, { PORT: "4000", HOST: "127.0.0.1" }) }], log: "search-api listening on 127.0.0.1:4000" });
  { const app0 = Net.handlers.app; Net.handlers.app = (w, h, p, req) => (p.app && p.app.name === "search" && req.path.startsWith("/api/search")) ? (p.reqs = (p.reqs || 0) + 1, Net.resp(200, JSON.stringify({ query: (req.path.split("q=")[1] || "").split("&")[0], results: ["yarn ball", "yarn mouse"] }), "application/json")) : app0(w, h, p, req); }
  const api1Locs = w => { const h = w.hosts.api1; const s = h && h.nginx && h.nginx.servers && h.nginx.servers[0]; return s ? s.locs : []; };
  after("s2-proxy", {
    id: "s2-gateway", stage: 2, icon: "🚧", title: "502 or 504?", xp: 110,
    story: "api1 runs nginx in front of two services: the CatShop app and a search API. Users report two different errors: searching gives **502 Bad Gateway**, and the finance team's yearly report gives **504 Gateway Time-out**. Same proxy, two different problems. Tell them apart from the evidence, then fix each one properly.",
    why: "Behind every website there's a chain: client → proxy or load balancer → app → database. 502 and 504 both come from the proxy, but they point at different failures: \"nothing answered\" vs \"it answered too slowly\". Reading them correctly saves an hour of guessing.",
    setup(w) {
      E.home(w);
      let h = w.hosts.api1;
      if (!h) {
        h = E.vm(w, "api1", { ip: "203.0.113.81", priv: "10.0.0.81", label: "api1" });
        E.authorize(w, h, "root"); E.etcHosts(w, w.hosts.laptop, "api1", "203.0.113.81"); E.known(w, "api1");
        E.pkg(w, h, "nginx"); E.user(w, h, "search");
        FS.write(h, "/etc/nginx/sites-available/catshop", SITE); FS.rm(h, "/etc/nginx/sites-enabled/default"); FS.link(h, "/etc/nginx/sites-enabled/catshop", "/etc/nginx/sites-available/catshop");
        Sim.systemd.stop(w, h, "nginx"); Sim.systemd.start(w, h, "nginx");
        const app = Sim.spawn(w, h, { user: "deploy", ...Sim.apps.proc(w, { name: "catshop", cmd: "node /opt/catshop/server.js" }, { PORT: "3000", HOST: "127.0.0.1" }) }); app.app.slowPaths = { "/api/reports/": 75000 };
        FS.write(h, "/opt/search/bin/search-api", "ELF", { m: 0o755 });
        FS.write(h, "/etc/systemd/system/search.service", SEARCH_UNIT); const u = Sim.systemd.unit(h, "search"); u.loaded = Sim.hash(SEARCH_UNIT); u.loadedText = SEARCH_UNIT; u.enabled = true; Sim.systemd.start(w, h, "search");
        w.flags.api1Ready = true;
      }
      return "Try `curl -s -o /dev/null -w '%{http_code} %{time_total}s\\n' http://api1/api/search/?q=yarn` from your laptop. Then `ssh root@api1`.";
    },
    tasks: [
      { id: "repro", text: "Reproduce both errors with curl, noting each status code and how long it took", check: (w, H) => H.logs().some(l => /curl\b/.test(l.cmd) && /\/api\/search/.test(l.cmd) && /502/.test(l.out)) && H.logs().some(l => /curl\b/.test(l.cmd) && /\/api\/reports/.test(l.cmd) && /504/.test(l.out)) },
      { id: "errlog", text: "Find the matching lines in nginx's error log on api1", check: (w, H) => H.logs().some(l => l.host === "api1" && /error\.log/.test(l.cmd) && /Connection refused/.test(l.out)) && H.logs().some(l => l.host === "api1" && /error\.log/.test(l.cmd) && /timed out/.test(l.out)) },
      { id: "fix502", text: "Fix the 502: get the search service running again", check: (w, H) => (H.unit("api1", "search").active === "active") && H.req("laptop", "http://api1/api/search/?q=yarn").status === 200 },
      { id: "fix504", text: "Fix the 504 for the report only: give that one path more time, not the whole site, and check it answers", check: (w, H) => { const L = api1Locs(w); const rep = L.find(l => /^\/api\/reports\/?$/.test(l.path)); const root = L.find(l => l.path === "/"); return !!rep && rep.readTimeout >= 90 && !!root && root.readTimeout <= 60 && H.logs().some(l => /curl\b/.test(l.cmd) && /\/api\/reports/.test(l.cmd) && /\b200\b|"rows"/.test(l.out) && l.t > (w.flags.api1Reload ?? -1)); } }
    ],
    quiz: { q: "A proxy answers 504. Did the app behind it refuse the connection, or answer too slowly?", a: /slow|time ?out|timed out|took too long/i, why: "504 Gateway Time-out: the upstream accepted the connection but didn't answer within the proxy's timeout. 502 Bad Gateway: the upstream refused the connection, crashed or sent garbage." },
    hints: ["`curl -s -o /dev/null -w '%{http_code} %{time_total}s\\n' URL` prints just the status and the time. The 502 comes back instantly; the 504 after exactly 30 seconds, which is a big clue.", "On api1, `tail /var/log/nginx/error.log`: \"connect() failed (111: Connection refused)\" means nothing was listening; \"upstream timed out (110: Connection timed out)\" means it was too slow. Then `systemctl status search` and `journalctl -u search`.", "The search unit's ExecStart has a typo (`serch-api`): fix it, `systemctl daemon-reload`, `systemctl restart search`. For the report, add a `location /api/reports/ { proxy_pass http://127.0.0.1:3000; proxy_read_timeout 120s; }` block, then `nginx -t && systemctl reload nginx`."],
    solution: ["curl -s -o /dev/null -w '%{http_code} %{time_total}s\\n' http://api1/api/search/?q=yarn", "curl -s -o /dev/null -w '%{http_code} %{time_total}s\\n' http://api1/api/reports/yearly", "ssh root@api1", "tail -5 /var/log/nginx/error.log", "systemctl status search", "journalctl -u search -n 5", "nano /etc/systemd/system/search.service", { edit: "/etc/systemd/system/search.service", text: SEARCH_UNIT.replace("serch-api", "search-api") }, "systemctl daemon-reload", "systemctl restart search", "curl -s http://127.0.0.1:4000/api/search/?q=yarn", "nano /etc/nginx/sites-available/catshop", { edit: "/etc/nginx/sites-available/catshop", text: SITE_FIXED }, "nginx -t", "systemctl reload nginx", "exit", "curl -s -o /dev/null -w '%{http_code} %{time_total}s\\n' http://api1/api/search/?q=yarn", "curl -s -o /dev/null -w '%{http_code} %{time_total}s\\n' http://api1/api/reports/yearly", { answer: "too slow (timeout)" }]
  });
  { const sc0 = Sim.cmds.systemctl; Sim.cmds.systemctl = (x, a) => { const r = sc0(x, a); if (x.h.name === "api1" && /^(reload|restart)$/.test(a[0] || "") && /nginx/.test(a[1] || "")) x.w.flags.api1Reload = x.w.tick; return r; }; }
  { const ng0 = Sim.cmds.nginx; if (ng0) Sim.cmds.nginx = (x, a) => { const r = ng0(x, a); if (x.h.name === "api1" && a.includes("-s") && a.includes("reload")) x.w.flags.api1Reload = x.w.tick; return r; }; }

  /* ================= Containers that can't talk ================= */
  const lapFrame = () => ({ host: "laptop", user: "dev", cwd: "/home/dev", env: { HOME: "/home/dev", USER: "dev", PATH: "/usr/bin:/bin" } });
  const ctr = (w, name) => { const d = w.hosts.laptop.docker; return d ? Object.values(d.ctrs).find(c => c.cname === name && c.state === "running") : null; };
  after("s3-compose", {
    id: "s3-netdocker", stage: 3, icon: "🔌", title: "Containers that can't talk", xp: 110,
    story: "A teammate started the new CatShop version (with a Redis cache) on your laptop as two containers, `shop` and `cache`. The shop's health check fails, and they also published Redis's port to the whole network \"to make it work\". Find out why the containers can't talk, connect them properly, and close the port nobody outside should see.",
    why: "\"It works on my machine but not in the container\" is usually networking: inside a container, localhost means the container itself, and the default bridge network has no DNS. User-defined networks give containers names; publishing ports is only for things outside should reach.",
    setup(w) {
      E.home(w); const lap = w.hosts.laptop; Sim.docker.init(w, lap);
      if (!Object.values(lap.docker.ctrs).some(c => c.cname === "shop")) {
        for (const [p, c] of Object.entries(Sim.catshopFiles())) FS.write(lap, `/home/dev/cache-demo/${p}`, c, { o: "dev" });
        FS.write(lap, "/home/dev/cache-demo/Dockerfile", "FROM node:22-alpine\nWORKDIR /app\nCOPY . .\nUSER node\nEXPOSE 3000\nCMD [\"node\", \"server.js\"]\n", { o: "dev" });
        FS.write(lap, "/home/dev/cache-demo/NOTES.md", "# CatShop 2.4 with a Redis cache\n\nThe app reads REDIS_URL (default redis://localhost:6379).\nHealth check: GET /health shows whether Redis is reachable.\n\nHow I started it (works on my machine?!):\n\n  docker run -d --name cache -p 6379:6379 redis:7-alpine\n  docker run -d --name shop -p 8090:3000 -e REDIS_URL=redis://localhost:6379 catshop:2.4\n", { o: "dev" });
        quiet(w, lapFrame(), "docker build -t catshop:2.4 /home/dev/cache-demo");
        quiet(w, lapFrame(), "docker run -d --name cache -p 6379:6379 redis:7-alpine");
        quiet(w, lapFrame(), "docker run -d --name shop -p 8090:3000 -e REDIS_URL=redis://localhost:6379 catshop:2.4");
      }
      E.cd(w, "/home/dev/cache-demo");
      return "Both containers are running. Read `NOTES.md`, then `curl -s localhost:8090/health`.";
    },
    tasks: [
      { id: "why", text: "Find out why the shop's health check fails: ask the app, and read its logs", check: (w, H) => H.logs().some(l => (/curl\b.*8090\/health/.test(l.cmd) && /ECONNREFUSED|ENOTFOUND|fail/.test(l.out)) || (/docker\s+logs\b.*\bshop\b/.test(l.cmd) && /redis connection failed/.test(l.out))) },
      { id: "net", text: "Put both containers on a user-defined network called `shopnet`", check: w => { const s = ctr(w, "shop"), c = ctr(w, "cache"); return !!w.hosts.laptop.docker.nets.shopnet && !!s && !!c && (s.nets || []).includes("shopnet") && (c.nets || []).includes("shopnet"); } },
      { id: "byname", text: "Point the shop at Redis by its container name, not localhost", check: w => { const s = ctr(w, "shop"); return !!s && /^redis:\/\/cache(:6379)?\/?$/.test((s.env || {}).REDIS_URL || ""); } },
      { id: "healthy", text: "The shop's health check passes on http://localhost:8090/health", check: (w, H) => H.req("laptop", "http://localhost:8090/health").status === 200 && H.logs().some(l => /curl\b.*8090\/health/.test(l.cmd) && /"redis":"up"/.test(l.out)) },
      { id: "private", text: "Stop publishing Redis's port: only the shop needs to reach it", check: w => { const c = ctr(w, "cache"); return !!c && !(c.ports || []).length && (c.nets || []).includes("shopnet"); } }
    ],
    quiz: { q: "Inside a container, what does `localhost` refer to?", a: /container|itself/i, why: "Each container has its own network namespace, so localhost (127.0.0.1) is the container itself. To reach another container, use its name on a shared user-defined network (or its IP)." },
    hints: ["`curl -s localhost:8090/health` shows the error the app gets; `docker logs shop` shows the same. ECONNREFUSED 127.0.0.1:6379 means the shop looked for Redis inside its own container.", "`docker network create shopnet`. A container's network and environment are fixed when it's created, so re-create it: `docker rm -f cache`, then `docker run -d --name cache --network shopnet redis:7-alpine` (no `-p`: nothing outside needs Redis).", "Same for the shop: `docker rm -f shop`, then `docker run -d --name shop --network shopnet -p 8090:3000 -e REDIS_URL=redis://cache:6379 catshop:2.4`. Check with `docker exec cache redis-cli ping` and `curl -s localhost:8090/health`."],
    solution: ["cat NOTES.md", "docker ps", "curl -s localhost:8090/health", "docker logs shop", "docker network ls", "docker network create shopnet", "docker rm -f cache", "docker run -d --name cache --network shopnet redis:7-alpine", "docker rm -f shop", "docker run -d --name shop --network shopnet -p 8090:3000 -e REDIS_URL=redis://cache:6379 catshop:2.4", "docker exec cache redis-cli ping", "curl -s localhost:8090/health", "docker ps", "docker network inspect shopnet", { answer: "the container itself" }]
  });

  /* ================= Firewall by subnet ================= */
  after("s2-lb", {
    id: "s2-subnets", stage: 2, icon: "🧱", title: "Firewall by subnet", xp: 100,
    story: "In the data centre, servers sit in subnets: apps in `10.20.1.0/24`, databases in `10.20.2.0/24`, reporting in `10.20.3.0/24`. Right now db-ams1's firewall lets *anyone* reach Postgres on port 5432. Work out the address ranges, allow the database port only from the app subnet, and prove it from both sides, without locking yourself out of SSH.",
    why: "Subnets and CIDR notation are everywhere: firewalls, cloud security groups, VPCs, Kubernetes network policies. \"Only the app tier may talk to the database\" is one of the most important rules in any infrastructure, and the firewall is where you write it down.",
    setup(w) {
      E.home(w); const lap = w.hosts.laptop; E.pkg(w, lap, "ipcalc");
      const mk = (name, ip, priv, label) => { let h = w.hosts[name]; if (!h) { h = E.vm(w, name, { ip, priv, vnet: "dc-ams", label }); E.authorize(w, h, "root"); E.etcHosts(w, lap, name, ip); E.known(w, name); } return h; };
      const appH = mk("app-ams1", "203.0.113.82", "10.20.1.11", "app-ams1 (app subnet)"), dbH = mk("db-ams1", "203.0.113.83", "10.20.2.21", "db-ams1 (database subnet)"), rep1 = mk("report-ams1", "203.0.113.84", "10.20.3.31", "report-ams1 (reporting subnet)");
      [appH, rep1].forEach(h => E.etcHosts(w, h, "db-ams1", "10.20.2.21"));
      E.pkg(w, appH, "netcat-openbsd"); E.pkg(w, rep1, "netcat-openbsd");
      if (!dbH.procs.some(p => p.kind === "pgd")) {
        Sim.spawn(w, dbH, { user: "postgres", cmd: "/usr/lib/postgresql/16/bin/postgres -D /var/lib/postgresql/16/main", kind: "pgd", mem: 3.4, listen: [{ port: 5432, addr: "0.0.0.0" }] });
        dbH.ufw = { on: true, in: "deny", rules: [{ action: "allow", ports: Sim.ufwApps.OpenSSH, label: "OpenSSH", from: "any" }, { action: "allow", ports: ["5432"], label: "5432/tcp", from: "any" }] };
      }
      return "The servers are app-ams1, db-ams1 and report-ams1 (`ssh root@<name>`). Start with `ipcalc 10.20.1.0/24` on your laptop.";
    },
    tasks: [
      { id: "calc", text: "Work out the app subnet `10.20.1.0/24`: first and last usable address, and how many hosts", check: (w, H) => H.ran(/\bipcalc\b.*10\.20\.1\./) },
      { id: "rule", text: "On db-ams1, allow Postgres (5432) only from the app subnet, and keep SSH open", check: w => { const h = w.hosts["db-ams1"]; if (!h || !h.ufw.on) return false; const A = (port, ip) => Sim.fw.allows(h, port, ip); return A(5432, "10.20.1.11") && A(5432, "10.20.1.200") && !A(5432, "10.20.3.31") && !A(5432, "192.168.1.23") && !A(5432, "198.51.100.7") && A(22, "192.168.1.23") && A(22, "10.20.1.11"); } },
      { id: "prove", text: "Prove it from both sides: app-ams1 can reach db-ams1 on 5432, report-ams1 can't", check: (w, H) => { const t = w.flags["ufw:db-ams1"] ?? Infinity; return H.logs().some(l => l.host === "app-ams1" && /\b(nc|psql|pg_isready|telnet)\b/.test(l.cmd) && /5432/.test(l.cmd) && l.code === 0 && l.t >= t) && H.logs().some(l => l.host === "report-ams1" && /\b(nc|psql|pg_isready|telnet)\b/.test(l.cmd) && /5432/.test(l.cmd) && l.code !== 0 && l.t >= t); } }
    ],
    quiz: { q: "How many usable host addresses are in a /26 subnet?", a: /^62$/, why: "A /26 leaves 32 - 26 = 6 bits for hosts: 2^6 = 64 addresses. The first is the network address and the last the broadcast address, so 62 are usable." },
    hints: ["`ipcalc 10.20.1.0/24` shows HostMin, HostMax and Hosts/Net. A /24 keeps the first 24 bits fixed, so it's 10.20.1.0 to 10.20.1.255.", "On db-ams1: `ufw status numbered` shows the rules in order (the first match wins). Add `ufw allow from 10.20.1.0/24 to any port 5432 proto tcp`, then remove the open one with `ufw delete allow 5432/tcp` (or `ufw delete <number>`). Leave the OpenSSH rule alone.", "Test from each side: `ssh root@app-ams1` then `nc -zv db-ams1 5432` (should succeed); `ssh root@report-ams1` then the same (should time out)."],
    solution: ["ipcalc 10.20.1.0/24", "ipcalc 10.20.1.0/26", "ssh root@db-ams1", "ufw status numbered", "ufw allow from 10.20.1.0/24 to any port 5432 proto tcp", "ufw delete allow 5432/tcp", "ufw status numbered", "exit", "ssh root@app-ams1", "nc -zv db-ams1 5432", "exit", "ssh root@report-ams1", "nc -zv db-ams1 5432", "exit", { answer: "62" }]
  });
}
