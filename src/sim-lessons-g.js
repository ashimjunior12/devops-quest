/* ===================== Academy lessons + notes: Phase 2, networking and containers ===================== */
Object.assign(Sim.lessons, {
  "s2-gateway": { min: 9, goal: "Tell a 502 from a 504, find the evidence in the proxy's error log, and fix each one at its cause.", sections: [
    ["The chain behind a URL", "A request to a real site passes through several hops: **client → load balancer or reverse proxy → app → database or other services**. Each hop can fail on its own. When a proxy can't get a good answer from the next hop (its **upstream**), it answers the client with a 5xx \"gateway\" error itself, so the status code tells you *which* hop broke and *how*."],
    ["502, 503, 504", "- **502 Bad Gateway**: the proxy couldn't get a valid response at all. Connection refused (nothing listening: the app is down or on another port), the app crashed mid-request, or it sent garbage. Usually instant.\n- **503 Service Unavailable**: someone deliberately said \"not now\": maintenance mode, no healthy backends in the pool, or rate limiting.\n- **504 Gateway Time-out**: the upstream accepted the connection but didn't answer within the proxy's timeout. It always takes exactly the timeout (30s, 60s…) before failing, which is a big clue.\n\nTime the request: `curl -s -o /dev/null -w '%{http_code} %{time_total}s\\n' URL`."],
    ["Read the proxy's error log", "nginx writes the exact reason to `/var/log/nginx/error.log`:\n\n- `connect() failed (111: Connection refused) while connecting to upstream`: nothing listening (502)\n- `upstream timed out (110: Connection timed out) while reading response header from upstream`: too slow (504)\n- `no live upstreams while connecting to upstream`: every backend marked down (502)\n- `upstream prematurely closed connection`: the app crashed or closed the connection (502)\n\nThe line also names the upstream address, so you know which service to look at next."],
    ["Fixing it at the cause", "**502**: is the service running (`systemctl status`)? What does its log say (`journalctl -u`)? Is it listening on the address and port the proxy uses (`ss -tlnp`)? Typos in unit files and ports that don't match are classic.\n\n**504**: first ask *why* it's slow: a missing database index, a slow external API, a lock. Fix that if you can. If a request is legitimately slow (a yearly report), give **only that path** more time with its own `location` block and `proxy_read_timeout 120s;`. Raising the timeout for the whole site just hides problems and ties up connections. Even better for very long jobs: run them in the background and let the user download the result later."],
    ["In the real world", "Cloud load balancers have the same timeouts (AWS ALB's idle timeout defaults to 60s) and return the same codes. In Kubernetes, an Ingress controller is just nginx (or similar) in a pod, with the same 502/504 meaning. Dashboards often split 5xx by code: a spike of 502s says \"something's down\", a spike of 504s says \"something's slow\"."]
  ], cmds: [["curl -s -o /dev/null -w '%{http_code} %{time_total}s\\n' URL", "status and timing"], ["tail /var/log/nginx/error.log", "the proxy's reason"], ["systemctl status SVC · journalctl -u SVC", "is the upstream running?"], ["ss -tlnp", "who listens where"], ["location /path/ { proxy_read_timeout 120s; }", "more time for one path"], ["nginx -t && systemctl reload nginx", "test, then apply"]] },
  "s3-netdocker": { min: 9, goal: "Connect containers through user-defined networks, avoid the localhost trap, and publish only the ports that should be public.", sections: [
    ["Every container has its own network", "Each container gets its own network namespace: its own interfaces, its own IP address, and its own **localhost**. So inside the shop container, `localhost:6379` is the shop container itself, not your laptop and not the Redis container. That's why \"it worked when I ran it directly\" stops working in containers."],
    ["Bridge networks and DNS", "Docker connects containers through virtual **bridge networks**:\n\n- The **default bridge** (`bridge`) connects containers by IP only: there is **no name resolution** there\n- A **user-defined network** (`docker network create shopnet`) has built-in DNS: containers find each other by **container name** (`cache`) or by network alias\n- Docker Compose creates a network per project automatically, which is why service names \"just work\" in Compose\n\n`docker network ls`, `docker network inspect shopnet`, and `docker network connect NET CONTAINER` add a running container to another network."],
    ["Publishing ports", "`-p 8090:3000` makes the host listen on port 8090 and forward to port 3000 inside the container. Containers on the same network **don't need published ports** to talk to each other: they connect to the container port directly (`cache:6379`).\n\nOnly publish what users or other machines must reach. `-p 6379:6379` exposes Redis (usually with no password) on every interface of the host, and Docker's port rules bypass ufw on many setups. Use `-p 127.0.0.1:6379:6379` if you really need it locally."],
    ["Configuration is fixed at creation", "A container's networks at start, its environment variables (`-e`), its published ports and its mounts are decided by `docker run`. To change them, **re-create** the container: `docker rm -f shop`, then `docker run ...` again. Keeping that command in a Compose file (or a script) is what makes it repeatable. Containers are cattle, not pets."],
    ["Debugging connectivity", "1. What does the app say? Health endpoints and `docker logs` usually name the target and the error\n2. `ENOTFOUND` / \"Name or service not known\": a name problem (wrong name, or not on the same user-defined network)\n3. `ECONNREFUSED`: the name resolved, but nothing listens there (wrong host such as localhost, wrong port, or the target isn't running)\n4. Timeouts: a firewall or the wrong network\n5. Test from inside: `docker exec shop wget -qO- http://cache:6379` or `docker exec cache redis-cli ping`"]
  ], cmds: [["docker network create NAME · docker network ls", "make · list networks"], ["docker run --network NAME --name X img", "start on a network"], ["docker network connect NET CTR", "add a running container"], ["docker network inspect NAME", "who's on it, with IPs"], ["-p 127.0.0.1:6379:6379", "publish only on localhost"], ["docker exec cache redis-cli ping", "test from inside"]] },
  "s2-subnets": { min: 9, goal: "Read CIDR notation, plan address ranges, and write firewall rules that only let the right subnet in.", sections: [
    ["IP addresses and CIDR", "An IPv4 address is 32 bits, written as four numbers (`10.20.1.11`). **CIDR notation** adds how many leading bits are the **network** part: in `10.20.1.0/24` the first 24 bits (`10.20.1`) are fixed and the last 8 bits identify hosts.\n\n- `/24`: 256 addresses, 254 usable (the first is the network address, the last the broadcast)\n- `/16`: 65,536 addresses (`10.20.0.0` to `10.20.255.255`)\n- `/26`: 64 addresses; `/28`: 16; `/32`: exactly one host\n\nEach extra bit halves the block. `ipcalc 10.20.1.0/24` does the maths for you."],
    ["Private ranges", "These ranges are reserved for private networks and never routed on the internet:\n\n- `10.0.0.0/8`\n- `172.16.0.0/12` (Docker uses 172.17+)\n- `192.168.0.0/16` (most home routers)\n\nServers usually have a private address for talking to each other and, if they must be reachable, a public one. Plan ranges so they don't overlap with VPNs, Docker or your office, or routing gets confusing fast."],
    ["Subnets as security zones", "Infrastructure is split into tiers: public load balancers, app servers, databases, each in its own subnet. The rule of thumb: **each tier only accepts traffic from the tier in front of it**. The database accepts 5432 from the app subnet only; the apps accept traffic only from the load balancer; SSH only from an admin range or a bastion host. Cloud **security groups** and Kubernetes **NetworkPolicies** express exactly the same idea."],
    ["Firewall rules by source", "With ufw:\n\n- `ufw allow from 10.20.1.0/24 to any port 5432 proto tcp`: only that subnet\n- `ufw status numbered`: rules in order; **the first matching rule wins**\n- `ufw delete allow 5432/tcp` or `ufw delete 2`: remove a rule\n- `ufw insert 1 deny from 203.0.113.99`: put a rule first\n\nAlways keep SSH allowed (and keep your current session open) while you change rules on a remote machine. The default policy should be *deny incoming*."],
    ["Prove it both ways", "A firewall rule isn't done until you've tested that **allowed** traffic works *and* **blocked** traffic fails. `nc -zv host port` tests a TCP connection: \"succeeded\" means open; a timeout usually means a firewall drops it; \"refused\" means you reached the machine but nothing listens. Test from a machine inside the allowed range and from one outside it."]
  ], cmds: [["ipcalc 10.20.1.0/24", "range, first/last host, count"], ["ufw allow from CIDR to any port N proto tcp", "allow one subnet"], ["ufw status numbered", "rules in order (first match wins)"], ["ufw delete allow 5432/tcp · ufw delete N", "remove a rule"], ["nc -zv host port", "test a TCP port"], ["ip a · ip r", "your addresses and routes"]] }
});

Object.assign(Sim.notes, {
  "s2-gateway": {
    tldr: "502 means the proxy got no valid answer (the app is down or refused). 504 means the app was too slow. nginx's error log says which.",
    like: "A receptionist (the proxy) phones the office (the app). 502: nobody picks up, the line is dead. 504: someone picks up but takes so long the receptionist gives up.",
    points: [
      "A proxy sits between the client and the app (its upstream).",
      "502 Bad Gateway: connection refused, the app crashed, or a bad reply. Usually instant.",
      "504 Gateway Time-out: the app didn't answer in time. Takes exactly the timeout.",
      "503 Service Unavailable: deliberately \"not now\" (no healthy backends, maintenance).",
      "`curl -w '%{http_code} %{time_total}'` shows the status and how long it took.",
      "nginx's `/var/log/nginx/error.log` says \"Connection refused\" or \"upstream timed out\".",
      "Fix 502 by getting the service running and listening on the right port.",
      "Fix 504 by making the app faster, or give only that slow path more time (`proxy_read_timeout`)."
    ],
    words: [["Upstream", "the server behind the proxy"], ["502", "no valid response from the upstream"], ["504", "the upstream was too slow"], ["Timeout", "how long the proxy waits before giving up"]],
    watch: ["Raising the timeout for the whole site hides slowness everywhere.", "Always `nginx -t` before reloading."]
  },
  "s3-netdocker": {
    tldr: "Inside a container, localhost is the container itself. Put containers on a user-defined network and they can find each other by name. Only publish ports that the outside really needs.",
    like: "Each container is its own flat with its own front door. Calling \"localhost\" is knocking on your own door. A user-defined network is a shared hallway with name tags on every door.",
    points: [
      "Each container has its own IP and its own localhost.",
      "The default `bridge` network has no DNS; names don't resolve there.",
      "`docker network create shopnet` makes a network with DNS: containers find each other by name.",
      "Start containers on it with `--network shopnet`, or attach them with `docker network connect`.",
      "Containers on the same network talk on the container's own port (`cache:6379`), no `-p` needed.",
      "`-p 8090:3000` publishes a port to the outside. Don't publish databases or caches.",
      "Network, env vars and ports are set when a container is created: re-create it to change them.",
      "ENOTFOUND = wrong name or network. ECONNREFUSED = nothing listening there."
    ],
    words: [["Bridge network", "Docker's virtual switch connecting containers"], ["User-defined network", "a network you create, with built-in DNS"], ["Publish (-p)", "forward a host port into a container"], ["localhost", "the machine (or container) you're inside"]],
    watch: ["`-p 6379:6379` exposes Redis to your whole network, often bypassing the firewall.", "Changing `-e` values needs a new container; restarting doesn't apply them."]
  },
  "s2-subnets": {
    tldr: "CIDR like `10.20.1.0/24` describes a range of addresses. Firewalls can allow a port only from one range: the database only from the app subnet.",
    like: "A subnet is a street; the /24 says how much of the address is the street name. The firewall is a guard letting in only people who live on the right street.",
    points: [
      "IPv4 addresses have 32 bits. `/24` fixes the first 24, leaving 256 addresses (254 usable).",
      "Smaller blocks: /25 = 128, /26 = 64, /27 = 32, /28 = 16. /32 is one address.",
      "Private ranges: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16.",
      "`ipcalc 10.20.1.0/24` shows the first and last host and how many there are.",
      "Each tier should only accept traffic from the tier in front of it.",
      "`ufw allow from 10.20.1.0/24 to any port 5432 proto tcp` allows one subnet only.",
      "ufw checks rules in order: the first match wins. `ufw status numbered` shows the order.",
      "Test both ways with `nc -zv host port`: from inside (works) and outside (blocked)."
    ],
    words: [["CIDR", "address/prefix notation like 10.0.0.0/16"], ["Subnet", "a block of addresses that belong together"], ["Network address", "the first address of a block"], ["Broadcast", "the last address of a block"], ["Tier", "a layer of servers: web, app, database"]],
    watch: ["Never remove the SSH rule while working remotely.", "A rule allowing 5432 from anywhere earlier in the list beats a stricter one later."]
  }
});
