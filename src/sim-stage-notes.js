/* ===================== Academy: stage notes =====================
   One page of revision notes per stage, shown above the mission notes on the stage notes page
   (#academy/stage-N). big: what the stage is about and why. flow: how the pieces fit together, in order.
   remember: the few things to keep even if you forget the rest. Text supports `code` and **bold**. */
Sim.stageNotes = {
  0: {
    big: "Everything in DevOps happens on Linux, through a terminal. This stage gives you the everyday tools: moving around, reading and searching files, joining small tools with pipes, controlling who may use a file, stopping runaway programs, automating jobs with Bash scripts, and keeping work safe in Git.",
    flow: [
      "**Find your way**: `pwd`, `ls -la`, `cd` and paths tell you where you are and what's there.",
      "**Read and search**: `cat`, `tail`, `grep` and `wc` answer questions about files.",
      "**Join tools with pipes**: `|` sends one tool's output into the next, and `awk`, `sort` and `uniq -c` turn a log into answers.",
      "**Control access**: `ls -l`, `chmod`, `chown` and `sudo` decide who may read, change or run a file.",
      "**Watch the machine**: `top`, `ps`, `kill`, `df -h` and `free -h` find what's slow or full.",
      "**Automate it**: a Bash script with strict mode, arguments, `if`, loops and exit codes.",
      "**Keep it safe**: Git branches, merges, conflicts and `git revert`."
    ],
    remember: [
      "**Exit code 0 means success**, anything else means failure. Scripts, cron, systemd and CI all depend on this.",
      "The counting pipeline: `awk '{print $1}' file | sort | uniq -c | sort -rn | head`.",
      "A script needs `chmod +x` before `./script.sh` works, and should start with `set -euo pipefail`.",
      "`chmod 600` for secrets: only the owner can read them.",
      "Try `kill` before `kill -9`.",
      "On shared branches, undo with `git revert`, never `git reset --hard`."
    ]
  },
  1: {
    big: "A server is a Linux machine you reach over the network. This stage is about owning one: logging in safely with SSH keys, locking the door, running your app as a service that survives crashes and restarts, scheduling backups, keeping logs under control, and working out why it's slow.",
    flow: [
      "**Get in**: an SSH key pair. The public key goes on the server, the private key never leaves your laptop.",
      "**Lock it down**: your own user with sudo, no root or password logins (check with `sshd -T`), and a firewall that allows SSH first.",
      "**Run the app properly**: a systemd unit with `Restart=always`, enabled at boot, logs in the journal.",
      "**Schedule jobs**: cron with full paths and logged output. Backups need retention and a tested restore.",
      "**Keep logs in check**: `journalctl` to search, logrotate to stop logs filling the disk.",
      "**When it's slow**: load vs CPU count, `top`, `free -h`, the OOM killer, and limits like `MemoryMax`."
    ],
    remember: [
      "Allow SSH in the firewall **before** `ufw enable`, and keep your current session open while testing.",
      "`sshd -T` shows the settings really in use. Files in `sshd_config.d/` can override yours.",
      "After editing a unit file: `systemctl daemon-reload`, then restart.",
      "Cron jobs fail for boring reasons: no full path, `%` not escaped, output thrown away. Log to a file with `>> file 2>&1`.",
      "A backup you have never restored is only a hope.",
      "\"Keeps restarting for no reason\" is often the OOM killer: check `journalctl -k`."
    ]
  },
  2: {
    big: "Every request travels a path: a name is turned into an address (DNS), packets reach a machine and a port (routing and firewalls), a proxy passes the request to the app, and HTTPS keeps it private. This stage teaches each hop, so you can tell exactly which one is broken.",
    flow: [
      "**Name → address**: DNS records (A, CNAME), resolvers and TTL caching. Check with `dig`.",
      "**Address → machine**: routes, `ping`, and firewalls that allow or block ports.",
      "**Machine → program**: a program listens on a port. `ss -tlnp` shows who, and whether it's `0.0.0.0` or only `127.0.0.1`.",
      "**Proxy → app**: nginx or Caddy takes visitors on 80/443 and passes them to the app. 502 = app unreachable, 504 = app too slow.",
      "**Privacy and trust**: HTTPS certificates from Let's Encrypt, which need correct DNS and port 80 open.",
      "**More than one server**: a load balancer with health checks skips broken backends.",
      "**Zones**: subnets in CIDR form, and firewall rules that only let the right subnet in."
    ],
    remember: [
      "Read the error: **could not resolve** = DNS, **refused** = nothing listening, **timed out** = firewall or machine down.",
      "`dig @authoritative name` shows the truth. `dig name` may show a cached answer until its TTL runs out.",
      "Always `nginx -t` before `systemctl reload nginx`.",
      "502 is fast (nothing there); 504 takes exactly the timeout (too slow).",
      "Only one program can listen on a port.",
      "Test a firewall rule both ways: allowed traffic works, blocked traffic fails."
    ]
  },
  3: {
    big: "Containers package an app with everything it needs, so it runs the same everywhere. This stage goes from one Dockerfile to a full stack: small and safe images, several services in one Compose file, networks that let containers find each other, and backups of the data that must survive.",
    flow: [
      "**Build**: a Dockerfile turns your code into an image (`docker build -t name:tag .`).",
      "**Run**: a container is a running copy of an image. `-p HOST:CONTAINER` publishes a port.",
      "**Make it safe**: a slim base image, `USER node`, a `.dockerignore`, a `HEALTHCHECK` and a Trivy scan.",
      "**Many containers**: `compose.yaml` describes the app, the database and their settings. `docker compose up -d` starts everything.",
      "**Talking to each other**: on a shared network, containers find each other by name, never by `localhost`.",
      "**Keep the data**: named volumes survive container replacement. `pg_dump` makes backups you can restore."
    ],
    remember: [
      "An **image** is the package; a **container** is a running copy of it.",
      "Inside a container, `localhost` means **that container**. Use the service or container name.",
      "Only publish ports people outside must reach. Databases stay private.",
      "Treat everything inside an image as public: no `.env` files, no passwords.",
      "`docker compose down` keeps volumes; `down -v` deletes your data.",
      "Use `exec -T` when sending `pg_dump` output to a file."
    ]
  },
  4: {
    big: "CI/CD means every change is tested and shipped by a pipeline instead of by hand. This stage builds one step by step: tests on every push, a security scan that can block a release, pull requests on a protected main branch, staging before production with an approval, and calm rollbacks when something still goes wrong.",
    flow: [
      "**Test every change**: a GitHub Actions workflow runs `npm ci` and `npm test` on every push and pull request.",
      "**Build once**: the image is tagged with the commit SHA, so you always know which code is where.",
      "**Gate it**: a Trivy scan with `exit-code: 1` fails the run on serious problems. Branch protection forces pull requests.",
      "**Promote it**: the same image goes to staging, passes a smoke test, waits for approval, then goes to production.",
      "**Recover**: roll back the release in seconds, then fix the code with `git revert` through the pipeline."
    ],
    remember: [
      "A step fails when its command exits non-zero. `|| true` hides failures, so the pipeline can never go red.",
      "Tag images with the commit SHA, not only `latest`.",
      "Never rebuild for production: deploy the exact image you tested on staging.",
      "Secrets go in repository secrets, never in the workflow file.",
      "**Rollback** changes what's running (fast, during the incident); **revert** fixes the code (after).",
      "After every incident, add the check that would have caught it."
    ]
  },
  5: {
    big: "You don't need a big platform to run real software. This stage puts the whole shop on one rented server: Caddy in front with HTTPS, the app from your registry, Postgres on a volume, all in Docker Compose. Then CI deploys to it over SSH, and backups leave the server.",
    flow: [
      "**Prepare the server**: install Docker and Compose, and log in to the registry with `--password-stdin`.",
      "**Describe the stack**: caddy, web and db in `compose.yaml`. Only Caddy publishes ports.",
      "**Go live**: start it, point the domain's A record at the server, and let Caddy get the certificate.",
      "**Survive restarts**: `restart: unless-stopped` on every service, tested with a real reboot.",
      "**Deploy automatically**: a dedicated SSH key for CI, stored as a secret. The pipeline pulls the new image and runs `docker compose up -d`.",
      "**Back up off-site**: `pg_dump` on the server, `scp` it away, and practise the restore."
    ],
    remember: [
      "Only the front door (the proxy) is public; the app and database stay on the internal network.",
      "`restart: unless-stopped` brings containers back after a restart, but not ones you stopped yourself.",
      "Give CI its own key, so you can remove it without touching your own access.",
      "A smoke test that checks the new SHA proves the deploy really happened.",
      "A backup on the same server dies with the server."
    ]
  },
  6: {
    big: "Clicking in a cloud console can't be reviewed, repeated or undone. Infrastructure as Code describes servers, networks and firewalls in files kept in Git. Terraform builds and changes the cloud to match the code; Ansible sets up what runs on each server. Together they can rebuild everything from nothing.",
    flow: [
      "**Describe**: resources in `.tf` files (provider, resources, variables, outputs).",
      "**Preview and apply**: `init`, `plan` (read it!), `apply`, and `destroy` when you're done.",
      "**Remember**: the state file links code to real resources. Teams keep it in S3 with a lock table.",
      "**Stay in sync**: `plan` spots drift (changes made by hand), and `apply` puts the code's version back.",
      "**Configure**: Ansible playbooks install packages and files over SSH, safely repeatable.",
      "**Rebuild**: destroy, apply and run the playbook in one command line."
    ],
    remember: [
      "Read the plan before typing `yes`. `-/+` means destroy and recreate.",
      "Never commit `terraform.tfstate`: it can contain secrets.",
      "Every variable you use must be declared in `variables.tf`.",
      "All changes go through the code; anything made by hand is removed by the next apply.",
      "Finish with `terraform plan` saying **No changes**.",
      "Ansible tasks describe the result, so a second run shows `changed=0`."
    ]
  },
  7: {
    big: "One server is one point of failure. This stage puts several app servers behind a managed AWS load balancer, built with Terraform. Health checks send visitors only to healthy servers, security groups keep the servers private, and Terraform replaces any server that disappears.",
    flow: [
      "**Many servers**: `count` creates identical app servers.",
      "**One entrance**: the ALB, a listener on port 80, and a target group with the servers attached.",
      "**Health checks**: the ALB calls `/health` and stops sending visitors to servers that fail.",
      "**Private servers**: the app servers' security group only accepts traffic from the load balancer's group.",
      "**Healing**: when a server dies, `terraform plan` and `apply` create a replacement."
    ],
    remember: [
      "The health check path must be a page the app really has.",
      "If **every** target is unhealthy, the ALB **fails open** and sends traffic to all of them anyway.",
      "A wrong health check hides the one server that's really broken.",
      "Allow app traffic from the load balancer's security group, not from `0.0.0.0/0`."
    ]
  },
  8: {
    big: "Kubernetes runs containers across many machines and keeps them the way you described: the right number, healthy, reachable and up to date. This stage covers the core objects, how to debug them, how to size and scale them, how to keep data, who may change what, and how to ship with Helm and GitOps.",
    flow: [
      "**Describe what you want**: a Deployment keeps N pods running; a Service gives them a stable name.",
      "**Health**: readiness probes decide who gets traffic; liveness probes restart stuck containers.",
      "**Ship safely**: rolling updates, `rollout undo`, and reading ImagePullBackOff and CrashLoopBackOff.",
      "**Size it**: requests reserve CPU and memory; limits cap them (CPU is slowed, memory is killed).",
      "**Connect it**: Service selectors, targetPorts and cluster DNS (`service.namespace`).",
      "**Scale it**: the HPA adds pods based on CPU, which needs metrics-server and CPU requests.",
      "**Keep data**: PVCs and StatefulSets give each pod its own volume.",
      "**Control it**: RBAC roles for least privilege; ConfigMaps and Secrets for settings; Ingress for web traffic.",
      "**Package and deploy**: Helm releases you can roll back, and Argo CD syncing from Git."
    ],
    remember: [
      "The debugging order: `kubectl get pods` → `describe pod` (Events) → `logs` (and `--previous`).",
      "Labels connect everything: selectors must match pod labels exactly.",
      "`0/1 READY` = the readiness probe fails. `<none>` endpoints = no ready pod matches the selector.",
      "`OOMKilled` (exit code 137) = memory limit too low; `Pending` = no node has room for the requests.",
      "The HPA shows `<unknown>` without CPU requests.",
      "Secrets are only base64-encoded, not encrypted.",
      "Pods read ConfigMaps at start: `kubectl rollout restart` after changing one."
    ]
  },
  9: {
    big: "You can't fix what you can't see. Observability means your system tells you how it's doing: metrics show that something is wrong, logs show why, and alerts wake the right person only when customers are affected. SLOs decide how reliable is reliable enough.",
    flow: [
      "**Expose**: the app publishes numbers at `/metrics`.",
      "**Collect**: Prometheus scrapes them every few seconds and stores them over time.",
      "**Ask**: PromQL turns counters into rates (`rate`, `sum`) and histograms into percentiles.",
      "**Search logs**: promtail ships container logs to Loki; LogQL filters them by label and field.",
      "**Alert**: Prometheus rules with `for:` fire alerts; Alertmanager routes them and handles silences.",
      "**Decide**: an SLO and its error budget say when to ship and when to slow down."
    ],
    remember: [
      "Counters only go up: always wrap them in `rate(...[1m])`.",
      "Use percentiles (p95), not averages, for latency.",
      "Log in JSON so you can filter by field: `| json | status >= 500`.",
      "Alert on symptoms customers feel (errors, slowness), not on CPU.",
      "`for: 30s` = the condition must stay true for 30 seconds before the alert fires.",
      "A typo in a metric name doesn't error: the alert just never fires.",
      "99.9% over 30 days leaves about 43 minutes of error budget."
    ]
  },
  10: {
    big: "In the cloud, permissions and networks are your security. This stage is about AWS: IAM decides who can do what, security groups decide what can reach what, OIDC replaces long-lived keys in CI, and EKS runs Kubernetes for you.",
    flow: [
      "**Identities and policies**: IAM users and roles get permissions from JSON policies (Effect, Action, Resource).",
      "**Least privilege**: replace broad policies like AdministratorAccess with exact ones, and test with the policy simulator.",
      "**Old keys**: find unused access keys, deactivate them first, then delete them.",
      "**Networks**: VPCs with public and private subnets, and security groups that allow traffic from other groups.",
      "**No stored keys in CI**: GitHub OIDC plus a role whose trust policy only allows your repo and branch.",
      "**Managed Kubernetes**: EKS, a `LoadBalancer` Service, and deleting the cluster when you're done."
    ],
    remember: [
      "An explicit **Deny** always wins; anything not allowed is denied.",
      "Attach the new, smaller policy **before** detaching the old one.",
      "Deactivate a key before deleting it, so you can undo if something breaks.",
      "`0.0.0.0/0` means the whole internet. Databases should only accept traffic from the app's security group.",
      "OIDC needs `permissions: id-token: write` in the workflow.",
      "Cloud clusters cost money every hour: delete what you don't use."
    ]
  },
  11: {
    big: "Real incidents mix everything you've learned. Each game day here is a realistic outage: you get paged, investigate, restore service, fix the cause and stop it happening again. The stage ends with writing a postmortem and launching a production server on your own.",
    flow: [
      "**See it yourself**: reproduce the symptom from outside, like a customer.",
      "**Narrow it down**: which server, which resource (disk, certificate, port, DNS, config, release)?",
      "**Restore service**: roll back, free space, renew, restart. Customers first.",
      "**Fix the cause**: turn off debug logging, re-enable the renewal timer, pin the image version, fix the record or the ConfigMap.",
      "**Stop it happening again**: rotation, alerts, scans, a pipeline that's the only path to production.",
      "**Write it down**: a blameless postmortem with numbers, a timeline and owned action items."
    ],
    remember: [
      "Restore first, investigate after. Change one thing at a time.",
      "A deleted file that's still open keeps using space: `lsof +L1`, then restart the program.",
      "After renewing a certificate, reload the web server.",
      "Treat any pushed secret as stolen: rotate it, don't just delete the commit.",
      "Green pipeline ≠ shipped. Check what's really running.",
      "Most outages follow a change: look at the release history first.",
      "Postmortems are about systems, not people."
    ]
  }
};
