/* ===================== Academy notes: Phase 2, networking and containers ===================== */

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
