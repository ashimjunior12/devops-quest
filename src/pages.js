/* ===================== DEPLOY PLAYBOOK ===================== */
const PLAYBOOK = [
  {
    id: "pb-0", icon: "🗺️", title: "What you'll build", level: null,
    body: `<p>This playbook takes <b>any</b> web app (Node, Python, Go, or a static site) from your laptop to a real server on the internet. You'll end up with <b>HTTPS</b>, a <b>database with backups</b>, and <b>automatic deploys</b> every time you push to GitHub. It's the "simple road": one server and Docker Compose. Lots of real companies run like this. The "scale road" with Terraform and Kubernetes is in step 14.</p>
<div class="flow">${["Your code", "GitHub", "GitHub Actions<br><small>test + build</small>", "ghcr.io<br><small>image</small>", "Server<br><small>Docker Compose</small>", "Caddy<br><small>HTTPS</small>", "Users"].map(x => `<span>${x}</span>`).join('<i>→</i>')}</div>
<h4>What you need</h4>
<ul><li>A GitHub account (free).</li><li>A server: a $4–6/month VPS (Hetzner, DigitalOcean, Linode, Vultr) or a free-tier cloud VM (AWS EC2, GCP e2-micro, Oracle). Choose <b>Ubuntu 24.04</b>.</li><li>A domain name (~$10/year from Cloudflare, Namecheap, Porkbun). Optional, but needed for HTTPS on a nice name.</li><li>Git and Docker on your laptop (“Welcome to CatShop” lab).</li></ul>
<p class="tip">No project of your own? Use the tiny Node app from the “Hello, App” level, the starter project in the Playground, or deploy <b>this game</b>: its repo has a Dockerfile.</p>`
  },
  {
    id: "pb-1", icon: "🧩", title: "Get your app ready", level: "app",
    body: `<p>Before any DevOps, check four things in the app itself:</p>
<ol><li><b>Settings come from environment variables</b>: port, database URL, secrets. Nothing secret in the code.</li>
<li><b>A health endpoint</b>: <code>GET /health</code> answers <code>200 OK</code>.</li>
<li><b>One command to start it</b>, like <code>npm start</code> or <code>gunicorn app:app</code>.</li>
<li><b>Logs go to the screen</b> (stdout), not to files.</li></ol>`,
    code: [["Node example (server.js)", `const express = require("express");
const app = express();
const PORT = process.env.PORT || 3000;
app.get("/health", (req, res) => res.send("OK"));
app.get("/", (req, res) => res.send("Hello from my app!"));
app.listen(PORT, () => console.log("Listening on " + PORT));`],
    ["Python / Flask example (app.py)", `import os
from flask import Flask
app = Flask(__name__)

@app.get("/health")
def health():
    return "OK"

@app.get("/")
def home():
    return "Hello from my app!"
# start with: gunicorn -b 0.0.0.0:8000 app:app`]]
  },
  {
    id: "pb-2", icon: "🌳", title: "Put it in Git & on GitHub", level: "git",
    body: `<p>Create an empty repo on github.com (no README), then push your project. Add a <code>.gitignore</code> <b>first</b>, so secrets and junk never get committed.</p>`,
    code: [["Terminal", `cd my-app
cat > .gitignore <<'EOF'
node_modules/
__pycache__/
.venv/
.env
*.log
dist/
EOF
git init
git add .
git commit -m "First commit"
git branch -M main
git remote add origin git@github.com:YOU/my-app.git
git push -u origin main`]]
  },
  {
    id: "pb-3", icon: "🐳", title: "Containerize it", level: "docker",
    body: `<p>Add a <code>Dockerfile</code> and a <code>.dockerignore</code> in the project root. Pick the one that matches your app. Then build and test it on your laptop.</p>`,
    code: [["Dockerfile — Node", `FROM node:20-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
USER node
EXPOSE 3000
CMD ["node", "server.js"]`],
    ["Dockerfile — Python", `FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt gunicorn
COPY . .
RUN useradd -m app
USER app
EXPOSE 8000
CMD ["gunicorn", "-b", "0.0.0.0:8000", "app:app"]`],
    ["Dockerfile — static site (HTML/React build)", `FROM nginx:alpine
COPY . /usr/share/nginx/html
EXPOSE 80`],
    [".dockerignore", `.git
node_modules
.env
*.log`],
    ["Test it locally", `docker build -t my-app .
docker run --rm -p 3000:3000 my-app
curl localhost:3000/health`]]
  },
  {
    id: "pb-4", icon: "🎼", title: "Run app + database with Compose", level: "compose",
    body: `<p>This <code>compose.yml</code> is the <b>same file</b> you'll use on the server. It runs your app, a Postgres database with a volume, and <b>Caddy</b>, a web server that gets HTTPS certificates <b>automatically</b>. Remove the <code>db</code> parts if you don't need a database.</p>`,
    code: [["compose.yml", `services:
  web:
    image: ghcr.io/you/my-app:\${TAG:-latest}
    build: .
    restart: unless-stopped
    env_file: .env
    depends_on: [db]

  db:
    image: postgres:16
    restart: unless-stopped
    environment:
      POSTGRES_USER: app
      POSTGRES_PASSWORD: \${DB_PASSWORD}
      POSTGRES_DB: app
    volumes:
      - dbdata:/var/lib/postgresql/data

  caddy:
    image: caddy:2
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile
      - caddy_data:/data

volumes:
  dbdata:
  caddy_data:`],
    ["Caddyfile", `yourdomain.com {
    reverse_proxy web:3000
}
# For local testing, use  :80 { reverse_proxy web:3000 }`],
    [".env (NOT in Git! Keep a .env.example with fake values instead)", `TAG=latest
PORT=3000
DB_PASSWORD=change-me-to-something-long
DATABASE_URL=postgres://app:change-me-to-something-long@db:5432/app`],
    ["Try the whole stack on your laptop", `docker compose up -d --build
docker compose ps
docker compose logs -f web`]]
  },
  {
    id: "pb-5", icon: "🤖", title: "Add CI: test every push", level: "cicd",
    body: `<p>Create <code>.github/workflows/ci.yml</code>. Every push and pull request now runs your tests. Make sure it's green before going on. In <b>Settings → Branches</b>, protect <code>main</code> so it needs a passing CI.</p>`,
    code: [[".github/workflows/ci.yml", `name: CI
on:
  pull_request:
  push:
    branches: [main]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4      # Python: actions/setup-python@v5
        with:
          node-version: 20
      - run: npm ci
      - run: npm test`]]
  },
  {
    id: "pb-6", icon: "🖥️", title: "Get a server and log in with SSH keys", level: "ssh",
    body: `<p>Create an <b>Ubuntu 24.04</b> server at your provider (1 GB RAM is enough to start, 2 GB is comfy). When it asks for an SSH key, paste your <b>public</b> key. Note the server's public IP.</p>`,
    code: [["On your laptop", `ssh-keygen -t ed25519 -C "me@laptop"     # skip if you already have one
cat ~/.ssh/id_ed25519.pub                  # paste this into the provider
ssh root@YOUR_SERVER_IP`]]
  },
  {
    id: "pb-7", icon: "🔐", title: "Secure the server & install Docker", level: "linux2",
    body: `<p>Run these <b>once</b> as root on the new server. They create a <code>deploy</code> user, turn off password and root logins, turn on the firewall and automatic security updates, and install Docker. <b>Open a second SSH window as deploy and check it works before you close the root one!</b></p>`,
    code: [["On the server, as root", `apt update && apt upgrade -y
adduser deploy
usermod -aG sudo deploy
rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy

# SSH: keys only, no root login
sed -i 's/^#\\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
sed -i 's/^#\\?PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config
systemctl restart ssh

# Firewall
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable

# Automatic security updates + block brute-force attempts
apt install -y unattended-upgrades fail2ban

# Docker (official script over HTTPS; or follow docs.docker.com/engine/install/ubuntu)
curl -fsSL https://get.docker.com | sh
usermod -aG docker deploy`],
    ["Then, from your laptop", `ssh deploy@YOUR_SERVER_IP
docker run --rm hello-world`]]
  },
  {
    id: "pb-8", icon: "🌐", title: "Point your domain at the server", level: "net",
    body: `<p>At your domain registrar (or Cloudflare DNS), add <b>A records</b> that point to your server's IP. DNS can take a few minutes to update. Check it before going on, because Caddy needs it to get the HTTPS certificate.</p>
<table class="tbl"><tr><th>Type</th><th>Name</th><th>Value</th></tr><tr><td>A</td><td>@</td><td>YOUR_SERVER_IP</td></tr><tr><td>A</td><td>www</td><td>YOUR_SERVER_IP</td></tr></table>`,
    code: [["Check it", `dig +short yourdomain.com
# should print YOUR_SERVER_IP`]]
  },
  {
    id: "pb-9", icon: "🚀", title: "First deploy (by hand)", level: "compose",
    body: `<p>Do it once by hand, so you understand every piece. Then we automate it. Put your project's files in <code>/opt/app</code> on the server. If your GitHub package is private, log the server in to ghcr.io once with a token that can only <b>read</b> packages.</p>`,
    code: [["On the server, as deploy", `sudo mkdir -p /opt/app && sudo chown deploy:deploy /opt/app
cd /opt/app
# copy compose.yml + Caddyfile here (git clone, or scp from your laptop):
#   scp compose.yml Caddyfile deploy@YOUR_SERVER_IP:/opt/app/
nano .env                                    # real values, chmod 600 .env
chmod 600 .env
echo YOUR_READ_TOKEN | docker login ghcr.io -u YOUR_GITHUB_USER --password-stdin

# first time only: build on the server (later, CI builds for you)
git clone https://github.com/YOU/my-app.git src && cp src/Dockerfile .
docker compose build web
docker compose up -d
docker compose ps
docker compose logs -f caddy                 # watch it get the HTTPS certificate`],
    ["Check from your laptop", `curl -I https://yourdomain.com/health`]],
    after: `<p class="tip">Your app is live on the internet with HTTPS! Next, let's make deploys automatic.</p>`
  },
  {
    id: "pb-10", icon: "🔁", title: "Automate deploys (CD)", level: "cicd",
    body: `<p>Now every push to <code>main</code> will: test → build an image → push it to ghcr.io → SSH to the server → pull and restart → health check. First, add these in GitHub → <b>Settings → Secrets and variables → Actions</b>:</p>
<ul><li><code>SERVER_IP</code>: your server's IP.</li><li><code>SSH_PRIVATE_KEY</code>: a <b>new</b> private key made just for deploys. Put its public half in <code>/home/deploy/.ssh/authorized_keys</code> on the server.</li></ul>
<p>Note: image names on ghcr.io must be <b>lowercase</b>.</p>`,
    code: [["Make a deploy-only key (on your laptop)", `ssh-keygen -t ed25519 -f deploy_key -N ""
ssh-copy-id -i deploy_key.pub deploy@YOUR_SERVER_IP
cat deploy_key        # paste into the SSH_PRIVATE_KEY secret, then delete the file`],
    [".github/workflows/deploy.yml", `name: Build and deploy
on:
  push:
    branches: [main]

jobs:
  build:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: npm ci && npm test
      - uses: docker/login-action@v3
        with:
          registry: ghcr.io
          username: \${{ github.actor }}
          password: \${{ secrets.GITHUB_TOKEN }}
      - uses: docker/build-push-action@v6
        with:
          push: true
          tags: ghcr.io/you/my-app:\${{ github.sha }}

  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment: production
    steps:
      - uses: appleboy/ssh-action@v1
        with:
          host: \${{ secrets.SERVER_IP }}
          username: deploy
          key: \${{ secrets.SSH_PRIVATE_KEY }}
          script: |
            cd /opt/app
            sed -i "s/^TAG=.*/TAG=\${{ github.sha }}/" .env
            docker compose pull web
            docker compose up -d
            docker image prune -f
            sleep 5
            curl --fail https://yourdomain.com/health`]],
    after: `<p class="tip">Push a small change and watch the Actions tab. When it's green, refresh your site. You just did continuous deployment! 🤖</p>`
  },
  {
    id: "pb-11", icon: "⏪", title: "Roll back when something breaks", level: "release",
    body: `<p>Every deploy is tagged with a Git commit ID, so going back is easy. Either <b>revert</b> the bad commit in Git (the pipeline redeploys the old code), or switch the tag on the server by hand for an instant fix.</p>`,
    code: [["Option A: revert in Git (preferred)", `git revert HEAD
git push`],
    ["Option B: instant rollback on the server", `cd /opt/app
docker images ghcr.io/you/my-app          # find the previous tag
sed -i "s/^TAG=.*/TAG=PREVIOUS_SHA/" .env
docker compose up -d`]]
  },
  {
    id: "pb-12", icon: "📈", title: "Monitoring, logs & alerts", level: "monitor",
    body: `<p>Start simple, then grow:</p>
<ol><li><b>Uptime alert</b> (5 minutes): UptimeRobot, Better Stack, or self-hosted <b>Uptime Kuma</b>. Check <code>https://yourdomain.com/health</code> every minute and alert you by email or Telegram.</li>
<li><b>Logs</b>: <code>docker compose logs</code>. Limit log size so the disk never fills up (below).</li>
<li><b>Server metrics</b>: install Netdata in one line, or run Prometheus + node_exporter + Grafana (“Monitor Detective” lab).</li>
<li><b>Disk alert</b> at 80%, and an <b>error-rate</b> alert once you have Prometheus.</li></ol>`,
    code: [["Limit Docker log size (on the server: /etc/docker/daemon.json)", `{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" }
}
# then: sudo systemctl restart docker`],
    ["Quick health checks", `docker compose ps
docker stats --no-stream
df -h && free -h
docker compose logs --since 30m web | grep -i error`]]
  },
  {
    id: "pb-13", icon: "💾", title: "Backups (and a restore test!)", level: "dr",
    body: `<p>Back up the database every night, keep 14 days, and copy them <b>off the server</b>. Once a month, restore one into a test database. An untested backup is not a backup.</p>`,
    code: [["/opt/app/backup.sh", `#!/bin/bash
set -euo pipefail
cd /opt/app
mkdir -p backups
FILE=backups/db-$(date +%F).sql.gz
docker compose exec -T db pg_dump -U app app | gzip > "$FILE"
find backups -name '*.sql.gz' -mtime +14 -delete
# copy off-site (pick one):
# aws s3 cp "$FILE" s3://my-backups/
# rclone copy "$FILE" remote:my-backups/
echo "backup ok: $FILE"`],
    ["Schedule it (crontab -e as deploy)", `chmod +x /opt/app/backup.sh
30 3 * * * /opt/app/backup.sh >> /opt/app/backups/backup.log 2>&1`],
    ["Restore test", `gunzip -c backups/db-2026-11-24.sql.gz | docker compose exec -T db psql -U app -d postgres -c "CREATE DATABASE restore_test;"
gunzip -c backups/db-2026-11-24.sql.gz | docker compose exec -T db psql -U app restore_test`]]
  },
  {
    id: "pb-14", icon: "☸️", title: "Level up: the scale road", level: "iac",
    body: `<p>When one server isn't enough (lots of traffic, many services, a big team), move up step by step. Don't do this on day 1!</p>
<ol><li><b>Terraform</b> your infrastructure: VPC, server or cluster, managed database, DNS (“Blueprint Builder”). Keep state in a remote backend.</li>
<li><b>Managed database</b> (RDS / Cloud SQL) instead of Postgres in a container: backups and failover are built in.</li>
<li><b>Kubernetes</b>: start with <b>k3s</b> on one VM, or go managed with <b>EKS / GKE / AKS</b>. Write a Deployment, Service and Ingress (“K8s Workshop”), and use <b>cert-manager</b> for HTTPS.</li>
<li><b>Helm</b> to package your manifests. <b>Argo CD</b> so the cluster syncs from Git (GitOps). CI then only builds the image and bumps the tag in Git.</li>
<li><b>kube-prometheus-stack</b> for monitoring, <b>Loki</b> for logs, <b>HPA</b> for autoscaling.</li></ol>`,
    code: [["Try k3s on a VM in 1 minute", `curl -sfL https://get.k3s.io | sh -
sudo k3s kubectl get nodes
# copy /etc/rancher/k3s/k3s.yaml to ~/.kube/config on your laptop (change the IP)
kubectl apply -f k8s/
kubectl get pods,svc,ingress`]]
  },
  {
    id: "pb-15", icon: "🩺", title: "Troubleshooting cheat sheet", level: null,
    body: `<table class="tbl"><tr><th>What you see</th><th>Likely cause</th><th>Try</th></tr>
<tr><td>Site doesn't load at all</td><td>DNS not pointing at the server yet, or firewall closed</td><td><code>dig +short yourdomain.com</code>, <code>sudo ufw status</code></td></tr>
<tr><td>502 Bad Gateway</td><td>App container down, or wrong port in the Caddyfile/nginx</td><td><code>docker compose ps</code>, <code>docker compose logs web</code></td></tr>
<tr><td>HTTPS certificate error</td><td>DNS was wrong when Caddy started, or ports 80/443 closed</td><td><code>docker compose logs caddy</code>, fix DNS, <code>docker compose restart caddy</code></td></tr>
<tr><td>Container keeps restarting</td><td>Crash on start: missing env var, can't reach the DB</td><td><code>docker compose logs --tail 50 web</code></td></tr>
<tr><td>"permission denied … docker.sock"</td><td>User not in the docker group</td><td><code>sudo usermod -aG docker $USER</code>, then log out and in</td></tr>
<tr><td>CI deploy: "ssh: handshake failed"</td><td>Wrong key in the secret, or public key not on the server</td><td>Check <code>~/.ssh/authorized_keys</code> for deploy</td></tr>
<tr><td>Server can't pull the image</td><td>Private package, server not logged in</td><td><code>docker login ghcr.io</code> with a read:packages token</td></tr>
<tr><td>"No space left on device"</td><td>Old images or huge logs</td><td><code>docker system prune -a</code>, log limits (step 12)</td></tr>
<tr><td>Data gone after an update</td><td>No volume on the database</td><td>Add a named volume. Restore from backup.</td></tr></table>`
  }
];
const CHECKLIST = [
  "App reads all settings from environment variables", "App has a /health endpoint", ".gitignore keeps .env and secrets out of Git",
  "Dockerfile builds and runs locally", "compose.yml runs app + db (with a volume) + Caddy", "CI runs tests on every push and PR",
  "main is protected: PRs + green CI required", "Server: deploy user, SSH keys only, root login off", "Firewall: only 22, 80, 443 open",
  "Automatic security updates on", "Domain A record points to the server", "HTTPS works (Caddy or certbot)",
  "Deploys are automatic from main", "You know how to roll back", "Uptime alert on /health", "Docker log size limited",
  "Nightly database backup, copied off the server", "A restore was tested at least once", "No secrets in code, images or CI logs"
];

/* ===================== GLOSSARY ===================== */
const GLOSSARY = [
  ["Agile", "A way of working in short cycles (sprints) with small, frequent releases."],
  ["Alert", "A message that wakes someone up or makes a ticket when a metric crosses a line."],
  ["Ansible", "A tool that sets up the inside of servers over SSH using YAML playbooks."],
  ["Argo CD", "A GitOps tool that keeps a Kubernetes cluster in sync with a Git repo."],
  ["Artifact", "Something a build produces, like a Docker image or a .zip, ready to deploy."],
  ["Availability zone", "A separate data centre building inside a cloud region."],
  ["Bash", "The most common Linux shell and scripting language."],
  ["Blue-green deploy", "Run old (blue) and new (green) side by side, then flip all traffic at once."],
  ["Branch", "A separate line of work in Git, so main stays safe."],
  ["Canary release", "Give a new version to a small % of users first, then grow it if healthy."],
  ["CDN", "Content Delivery Network: copies of your files close to users around the world."],
  ["CI", "Continuous Integration: merge often, and automatically test every change."],
  ["CD", "Continuous Delivery/Deployment: automatically ship every change that passes."],
  ["Cluster", "A group of servers (nodes) working together, e.g. in Kubernetes."],
  ["ConfigMap", "A Kubernetes object holding non-secret settings."],
  ["Container", "A running box holding an app and everything it needs."],
  ["Control plane", "The 'brain' of Kubernetes that decides where pods run."],
  ["cron", "A Linux scheduler that runs commands at set times."],
  ["DAST", "Dynamic security testing: attacking the running app to find holes."],
  ["Deployment (K8s)", "A Kubernetes object that keeps N copies of a pod running and does rolling updates."],
  ["DNS", "The internet's phone book: turns names into IP addresses."],
  ["Docker", "The most popular tool for building and running containers."],
  ["Docker Compose", "Runs several containers together from one YAML file."],
  ["Dockerfile", "The recipe for building a Docker image."],
  ["Environment variable", "A named setting given to a program when it starts, like PORT=3000."],
  ["Error budget", "How much failure your SLO allows, e.g. ~43 min/month for 99.9%."],
  ["Feature flag", "A switch that turns a feature on or off without deploying."],
  ["Firewall", "Blocks network traffic except what you allow."],
  ["Git", "A version-control system that remembers every change to your code."],
  ["GitHub Actions", "GitHub's built-in CI/CD system, using YAML workflows."],
  ["GitOps", "Using Git as the single source of truth for what runs in your systems."],
  ["Grafana", "A tool that draws dashboards from metrics and logs."],
  ["Health check", "An endpoint (like /health) robots call to see if an app is alive."],
  ["Helm", "A package manager for Kubernetes apps (charts)."],
  ["HPA", "HorizontalPodAutoscaler: adds or removes pods based on load."],
  ["HTTPS / TLS", "Encrypted web traffic. Needs a certificate (free from Let's Encrypt)."],
  ["IaC", "Infrastructure as Code: describing servers and networks in files."],
  ["IAM", "Identity and Access Management: who can do what in the cloud."],
  ["Idempotent", "Running something twice gives the same result as running it once."],
  ["Image", "A frozen, shareable package that containers are started from."],
  ["Incident", "An unplanned problem that hurts users, handled with a clear process."],
  ["Ingress", "The Kubernetes front door that routes domains and paths to Services."],
  ["Kubernetes (K8s)", "A system that runs, heals and scales containers across many servers."],
  ["kubectl", "The command-line remote control for Kubernetes."],
  ["Latency", "How long a request takes."],
  ["Least privilege", "Give each person and app only the access it needs."],
  ["Load balancer", "Spreads traffic across many servers and skips unhealthy ones."],
  ["Logs", "Text lines describing events in an app, like a diary."],
  ["Merge conflict", "When Git can't combine two changes to the same lines by itself."],
  ["Metrics", "Numbers measured over time, like CPU % or requests per second."],
  ["Microservices", "An app split into many small services that talk over the network."],
  ["Namespace", "A separate room inside a Kubernetes cluster."],
  ["NAT gateway", "Lets private servers reach the internet without being reachable."],
  ["nginx", "A popular web server and reverse proxy."],
  ["Node", "One server (machine) in a cluster."],
  ["Observability", "Being able to understand a system from its metrics, logs and traces."],
  ["On-call", "Taking turns being the person who answers alerts."],
  ["Pipeline", "An automated list of steps: test, build, scan, deploy."],
  ["Pod", "The smallest unit in Kubernetes: one or more containers together."],
  ["Port", "A numbered 'door' on a computer where an app listens (80, 443, 22…)."],
  ["Postmortem", "A blameless write-up after an incident: what happened and how to prevent it."],
  ["Probe", "A Kubernetes health check (readiness, liveness, startup)."],
  ["Prometheus", "A monitoring tool that collects metrics and powers alerts."],
  ["Pull request (PR)", "A request to merge a branch, with review and CI checks."],
  ["Region", "A geographic location where a cloud has data centres."],
  ["Registry", "Storage for container images (Docker Hub, ghcr.io, ECR)."],
  ["Replica", "One copy of a pod. More replicas = more capacity and resilience."],
  ["Reverse proxy", "A server in front of your app that forwards requests (nginx, Caddy)."],
  ["Rollback", "Going back to the last good version."],
  ["Rolling update", "Replacing instances one by one, so there's no downtime."],
  ["RPO / RTO", "How much data you can lose / how fast you must recover."],
  ["Runbook", "Written steps for handling a known problem."],
  ["Runner", "The machine that runs CI jobs."],
  ["SAST", "Static security testing: scanning source code for risky patterns."],
  ["Secret", "A password, key or token. Never in code. Use a secret manager."],
  ["Security group", "A cloud firewall around a server or service."],
  ["SemVer", "Version numbers as MAJOR.MINOR.PATCH."],
  ["Serverless", "Running code without managing servers; you pay per run."],
  ["Service (K8s)", "A stable address that load-balances across matching pods."],
  ["SLI / SLO / SLA", "What you measure / your goal / your contract promise."],
  ["SRE", "Site Reliability Engineering: running operations with software and SLOs."],
  ["SSH", "Secure Shell: encrypted remote login to servers, port 22."],
  ["Staging", "A copy of production for final testing before real users."],
  ["State (Terraform)", "Terraform's record of what it created. Keep it remote and locked."],
  ["Subnet", "A slice of a network. Public subnets face the internet; private ones don't."],
  ["systemd / systemctl", "Linux's service manager and its command."],
  ["Terraform", "An IaC tool that creates cloud resources from code (also OpenTofu)."],
  ["Trace", "The path and timing of one request through many services."],
  ["Volume", "Storage that lives outside a container, so data survives."],
  ["VPC", "Virtual Private Cloud: your private network in the cloud."],
  ["YAML", "A simple text format used for configs (Compose, K8s, Actions, Ansible)."],
  ["Backstage", "An open-source developer portal: a catalog of every service, its owner, docs and templates."],
  ["Cardinality", "How many different values a metric label has. Too many (like user IDs) overloads Prometheus."],
  ["Chaos engineering", "Breaking things on purpose, in small planned experiments, to find weak spots before users do."],
  ["Circuit breaker", "Stops calling a failing service for a while so requests fail fast instead of piling up."],
  ["cosign", "Sigstore's tool to sign and verify container images, often keyless with OIDC."],
  ["DORA metrics", "Deployment frequency, lead time for changes, change failure rate, failed deployment recovery time."],
  ["Drift", "When what's running no longer matches what your code (Git, Terraform) says it should be."],
  ["Exponential backoff", "Waiting longer after each retry (1 s, 2 s, 4 s…), usually with random jitter."],
  ["FinOps", "Managing cloud costs as a team habit: tags, rightsizing, autoscaling, budgets."],
  ["Golden path", "The paved, supported way to build and ship a service on an internal platform."],
  ["Kyverno", "A Kubernetes policy engine: write rules in YAML that block or fix bad configs."],
  ["OIDC (in CI)", "CI proves who it is with a short-lived token and gets temporary cloud access. No stored keys."],
  ["OPA / Gatekeeper", "Open Policy Agent: policy as code (Rego), Gatekeeper enforces it in Kubernetes."],
  ["OpenTelemetry (OTel)", "The open standard SDKs and Collector for traces, metrics and logs, sent over OTLP."],
  ["Platform engineering", "Building an internal developer platform with self-service golden paths, run as a product."],
  ["Policy as code", "Rules (no :latest, must have limits…) written as code and checked automatically."],
  ["SBOM", "Software Bill of Materials: the list of every library inside your app or image (SPDX, CycloneDX)."],
  ["SLSA", "Supply-chain Levels for Software Artifacts: a framework for trustworthy builds and provenance."],
  ["Span", "One timed step inside a trace, like one database query or one API call."],
  ["Supply chain attack", "Hacking the tools, libraries or pipeline that build software instead of the app itself."],
  ["Workload Identity Federation", "Google Cloud's way to trust OIDC tokens (e.g. from GitHub Actions) instead of JSON keys."]
].sort((a, b) => a[0].localeCompare(b[0], "en", { sensitivity: "base" }));

/* ===================== page renderers ===================== */
function codeLang(label) {
  const l = String(label || "").toLowerCase();
  if (/\.(m?js|json)\b/.test(l)) return "js";
  if (/\.md\b/.test(l)) return "md";
  return "sh"; // shell, YAML, Dockerfile, ignore files, HCL…
}
const CODE_KW = {
  js: /^(const|let|var|function|return|if|else|require|new|async|await|for|of|throw|true|false|null|module|exports|test|before|after)$/,
  sh: /^(FROM|RUN|COPY|WORKDIR|ENV|ARG|USER|EXPOSE|CMD|HEALTHCHECK|ENTRYPOINT|sudo|docker|git|kubectl|npm|node|cd|export|curl|gcloud|terraform|helm|gh|ssh|apt|systemctl|echo|for|do|done|if|then|fi|resource|provider|variable|output)$/
};
// Tiny, safe highlighter: every piece goes through esc().
function hlLine(line, lang) {
  if (lang === "md") return /^\s*#/.test(line) ? `<span class="t-h">${esc(line)}</span>` : esc(line);
  let pre = "";
  if (lang === "sh") { // YAML-style "key:" at the start of a line
    const k = line.match(/^(\s*-?\s*)([\w.\/-]+)(:)(?=\s|$)/);
    if (k) { pre = esc(k[1]) + `<span class="t-y">${esc(k[2])}</span>:`; line = line.slice(k[0].length); }
  }
  const re = lang === "js"
    ? /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\/\/.*$)|([A-Za-z_$][\w$]*)/g
    : /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|((?:^|\s)#.*$)|([A-Za-z_][\w-]*)/g;
  let out = "", last = 0, m;
  while ((m = re.exec(line))) {
    out += esc(line.slice(last, m.index));
    if (m[1]) out += `<span class="t-s">${esc(m[1])}</span>`;
    else if (m[2]) out += `<span class="t-c">${esc(m[2])}</span>`;
    else out += CODE_KW[lang].test(m[3]) ? `<span class="t-k">${m[3]}</span>` : esc(m[3]);
    last = re.lastIndex;
  }
  return pre + out + esc(line.slice(last));
}
// A code block that never scrolls: lines wrap next to line numbers, long files fold with "Show all".
function codeBlock(label, code, { fold = 18, download = null } = {}) {
  const lines = String(code).replace(/\n$/, "").split("\n"), lang = codeLang(label);
  const pre = h("pre", { class: "codeblock", html: `<code>${lines.map((l, i) => `<span class="cl"><i>${i + 1}</i><span>${hlLine(l, lang) || " "}</span></span>`).join("")}</code>` });
  const btn = h("button", { class: "copy", type: "button", onclick: () => copyText(code, btn, pre) }, "Copy");
  const dl = download ? h("button", { class: "copy ghost", type: "button", onclick: () => {
    const url = URL.createObjectURL(new Blob([code], { type: "text/plain" }));
    const a = h("a", { href: url, download }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 3000);
  } }, "⬇ Download") : null;
  const wrap = h("div", { class: "codewrap" }, h("div", { class: "code-label" }, h("span", {}, label || "Terminal"), h("span", { class: "code-btns" }, dl, btn)), pre);
  if (fold && lines.length > fold + 4) {
    wrap.classList.add("folded"); pre.style.setProperty("--fold", fold);
    const more = h("button", { class: "code-more", type: "button", "aria-expanded": "false", onclick: () => {
      const f = wrap.classList.toggle("folded");
      more.textContent = f ? `Show all ${lines.length} lines ▾` : "Show less ▴";
      more.setAttribute("aria-expanded", String(!f));
      if (f) wrap.scrollIntoView({ block: "nearest", behavior: "smooth" });
    } }, `Show all ${lines.length} lines ▾`);
    wrap.append(more);
  }
  return wrap;
}
function copyText(text, btn, pre) {
  const ok = () => { btn.textContent = "Copied ✓"; setTimeout(() => (btn.textContent = "Copy"), 1500); };
  const fallback = () => {
    const r = document.createRange(); r.selectNodeContents(pre);
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
    btn.textContent = "Selected: press Ctrl+C";
  };
  try { navigator.clipboard.writeText(text).then(ok, fallback); } catch (e) { fallback(); }
}
function loadChecks() { try { return JSON.parse(localStorage.getItem("devopsquest.checklist") || "{}"); } catch (e) { return {}; } }
function saveChecks(c) { try { localStorage.setItem("devopsquest.checklist", JSON.stringify(c)); } catch (e) {} }
const PB_PHASES = [
  { name: "Prepare", intro: "Get your app and code ready on your own laptop. Nothing is on the internet yet.", steps: [0, 1, 2, 3, 4, 5] },
  { name: "Server", intro: "Rent a computer on the internet, lock it down, give it a name, and put your app on it once by hand.", steps: [6, 7, 8, 9] },
  { name: "Automate", intro: "Make every push deploy by itself, and learn how to undo a bad release.", steps: [10, 11] },
  { name: "Operate", intro: "Keep it healthy: know when it breaks, keep your data safe, and grow when you need to.", steps: [12, 13, 14] },
  { name: "Rescue", intro: "When something goes wrong, start here.", steps: [15] }
];
const PB_TIME = ["2 min", "15 min", "10 min", "20 min", "30 min", "20 min", "20 min", "30 min", "15 min", "20 min", "45 min", "10 min", "30 min", "30 min", "Reading", "Reading"];
const PB_WHY = [
  "So you know where you're going before you start. Every later step is one box in this picture.",
  "Servers and robots need a predictable app: settings that come from outside the code, a health URL, and one command to start it. Without these, nothing can run it automatically.",
  "Git keeps every version of your code so you can always go back. GitHub is where your pipeline and your teammates pick it up.",
  "A container packs your app with everything it needs, so \"it works on my laptop\" becomes \"it works everywhere\".",
  "Real apps have more than one piece, like an app and a database. Compose starts them all together with one command, the same way on your laptop and on the server.",
  "A robot runs your tests on every push, so broken code is caught in minutes instead of by your users.",
  "Your app needs a computer that is always on. SSH keys let you log in to it safely, with nothing a hacker can guess.",
  "A new server on the internet gets attacked within minutes. Locking it down first stops most of that. Docker is how you'll run the app on it.",
  "People remember names, not numbers. A domain also lets you get a free HTTPS certificate, the padlock in the browser.",
  "Doing it once by hand shows you every step, so you understand exactly what the automation will do for you later.",
  "Deploying by hand is slow and easy to get wrong. From now on, every push to main goes live the same safe way, by itself.",
  "Every team ships a bad version sometimes. Being able to go back in one minute turns a disaster into a small blip.",
  "You can't fix what you can't see. Alerts tell you something is wrong before your users do.",
  "Disks fail and people delete things by accident. A backup you have actually restored once is the only thing that brings data back.",
  "When one server isn't enough, these tools let you run many, all rebuilt from code. You don't need this on day one.",
  "Things usually break in the same few ways. This table goes from what you see to what to check first."
];
function loadPbSteps() { try { return JSON.parse(localStorage.getItem("devopsquest.pbsteps") || "{}"); } catch (e) { return {}; } }
function savePbSteps(s) { try { localStorage.setItem("devopsquest.pbsteps", JSON.stringify(s)); } catch (e) {} }
let PB_STATE = null; // { tab, open } kept while the page is open
function renderPlaybook() {
  const root = $("#playbook"); root.innerHTML = "";
  const done = loadPbSteps();
  const nDone = () => PLAYBOOK.filter(s => done[s.id]).length;
  const firstTodo = () => PLAYBOOK.findIndex(s => !done[s.id]);
  const phaseOf = k => Math.max(0, PB_PHASES.findIndex(ph => ph.steps.includes(k)));
  if (!PB_STATE) { const k = firstTodo(); PB_STATE = { tab: k < 0 ? "check" : phaseOf(k), open: k }; }
  const st = PB_STATE;

  // ---- header: one sentence, one progress line, one button ----
  const bar = h("i"), count = h("span", { class: "pb2-count" });
  const cont = h("button", { class: "btn btn-go", type: "button", onclick: () => { const k = firstTodo(); if (k >= 0) go(k); } });
  const head = h("section", { class: "card pb2-head" },
    h("div", { class: "eyebrow" }, "Deploy Playbook"),
    h("h2", {}, "Put your own app on the internet"),
    h("p", {}, "A step-by-step guide for any web app. Follow the steps in order, press \"Done\" as you go, and your progress is saved in this browser. Want it guided with automatic checks? Try the ", h("a", { href: "#playground" }, "Playground"), "."),
    h("div", { class: "pb2-prog" }, h("div", { class: "progress" }, bar), count),
    cont);

  // ---- phase tabs ----
  const tabs = h("div", { class: "pb2-tabs", role: "tablist", "aria-label": "Playbook phases" });
  const panel = h("section", { class: "card pb2-panel", role: "tabpanel" });

  function paintHead() {
    const n = nDone(), k = firstTodo();
    bar.style.width = (n / PLAYBOOK.length * 100) + "%";
    count.textContent = `${n} of ${PLAYBOOK.length} steps done`;
    cont.textContent = k < 0 ? "All steps done" : n ? `Continue: ${PLAYBOOK[k].title}` : `Start: ${PLAYBOOK[k].title}`;
    cont.disabled = k < 0;
    tabs.innerHTML = "";
    const checks = loadChecks(), nc = CHECKLIST.filter((_, i) => checks[i]).length;
    [...PB_PHASES.map((ph, pi) => ({ key: pi, label: ph.name, d: ph.steps.filter(k => done[PLAYBOOK[k].id]).length, of: ph.steps.length, n: pi + 1 })),
      { key: "check", label: "Checklist", d: nc, of: CHECKLIST.length, n: "✓" }].forEach(tb => {
      const on = st.tab === tb.key, full = tb.d === tb.of;
      tabs.append(h("button", { class: "pb2-tab" + (on ? " on" : "") + (full ? " full" : ""), type: "button", role: "tab", "aria-selected": String(on),
        onclick: () => { st.tab = tb.key; if (tb.key !== "check") { const ph = PB_PHASES[tb.key]; st.open = ph.steps.find(k => !done[PLAYBOOK[k].id]) ?? -1; } paintAll(); } },
        h("span", { class: "pb2-tab-n" }, full ? "✓" : tb.n), h("span", { class: "pb2-tab-l" }, tb.label), h("small", {}, `${tb.d}/${tb.of}`)));
    });
  }
  function stepItem(k) {
    const s = PLAYBOOK[k], isDone = !!done[s.id], isOpen = st.open === k, isNext = k === firstTodo();
    const lv = s.level != null ? LEVELS[LEVEL_INDEX[s.level]] : null;
    const li = h("li", { class: "tl-step" + (isDone ? " done" : "") + (isOpen ? " open" : "") + (isNext ? " next" : ""), id: s.id });
    li.append(h("span", { class: "tl-dot", "aria-hidden": "true" }, isDone ? "✓" : k),
      h("button", { class: "tl-head", type: "button", "aria-expanded": String(isOpen), onclick: () => { st.open = isOpen ? -1 : k; Sfx.play("click"); paintPanel(); if (!isOpen) scrollTo(k); } },
        h("span", { class: "tl-title" }, s.title, isNext && !isOpen ? h("span", { class: "tl-tag" }, "Next") : null),
        !isOpen ? h("span", { class: "tl-why" }, PB_WHY[k]) : null,
        h("span", { class: "tl-time" }, PB_TIME[k])));
    if (!isOpen) return li;
    li.append(h("div", { class: "tl-body" },
      h("div", { class: "why-box" }, h("b", {}, "Why"), h("p", {}, PB_WHY[k])),
      h("div", { class: "pb-body", html: s.body }),
      (s.code || []).map(([l, c]) => codeBlock(l, c)),
      s.after ? h("div", { html: s.after }) : null,
      lv ? h("p", { class: "tl-learn" }, "New to this? Learn it first in the game: ", h("button", { class: "link-btn", type: "button", onclick: () => Run.start(LEVEL_INDEX[s.level]) }, `${lv.title} (${lv.track.name})`)) : null,
      h("div", { class: "tl-foot" },
        isDone
          ? h("button", { class: "link-btn", type: "button", onclick: () => { done[s.id] = false; savePbSteps(done); paintAll(); } }, "Mark as not done")
          : h("button", { class: "btn btn-go", type: "button", onclick: () => complete(k) }, k + 1 < PLAYBOOK.length ? "Done, next step →" : "Done"))));
    return li;
  }
  function complete(k) {
    const s = PLAYBOOK[k];
    done[s.id] = true; savePbSteps(done); Sfx.play("good");
    if (!Store.data.pbXp) Store.data.pbXp = {};
    if (!Store.data.pbXp[s.id]) { Store.data.pbXp[s.id] = 1; Store.data.xp += 20; Store.save(); App.renderStats(); toast(`Step ${k} done! +20 XP`); }
    if (nDone() === PLAYBOOK.length) { Confetti.fire(); Sfx.play("win"); toast("You finished the whole Playbook!"); }
    const nx = PLAYBOOK.findIndex((x, j) => j > k && !done[x.id]);
    if (nx >= 0) go(nx); else { st.tab = "check"; st.open = -1; paintAll(); }
  }
  function go(k) { st.tab = phaseOf(k); st.open = k; paintAll(); scrollTo(k); }
  function scrollTo(k) {
    requestAnimationFrame(() => { const el = document.getElementById(PLAYBOOK[k].id); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); });
  }
  function paintPanel() {
    panel.innerHTML = "";
    if (st.tab === "check") return paintChecklist();
    const pi = st.tab, ph = PB_PHASES[pi];
    panel.append(h("div", { class: "pb2-phase-head" }, h("span", { class: "eyebrow" }, `Phase ${pi + 1} of ${PB_PHASES.length}`), h("h3", {}, ph.name), h("p", {}, ph.intro)),
      h("ol", { class: "timeline" }, ph.steps.map(stepItem)));
    const nextKey = pi + 1 < PB_PHASES.length ? pi + 1 : "check";
    panel.append(h("div", { class: "pb2-next" },
      h("button", { class: "btn btn-small", type: "button", onclick: () => { st.tab = nextKey; st.open = nextKey === "check" ? -1 : (PB_PHASES[nextKey].steps.find(k => !done[PLAYBOOK[k].id]) ?? -1); paintAll(); window.scrollTo({ top: tabs.getBoundingClientRect().top + scrollY - 12, behavior: "smooth" }); } },
        nextKey === "check" ? "Go to the launch checklist →" : `Next phase: ${PB_PHASES[nextKey].name} →`)));
  }
  function paintChecklist() {
    const checks = loadChecks();
    const cbar = h("i"), ccount = h("span", { class: "pb2-count" });
    const upd = () => { const n = CHECKLIST.filter((_, i) => checks[i]).length; ccount.textContent = `${n} of ${CHECKLIST.length} ticked`; cbar.style.width = (n / CHECKLIST.length * 100) + "%"; };
    panel.append(h("div", { class: "pb2-phase-head" }, h("span", { class: "eyebrow" }, "Before you call it production"), h("h3", {}, "Launch checklist"),
        h("p", {}, "Tick each one off for your own project. If something isn't ticked, the matching step above tells you how.")),
      h("div", { class: "pb2-prog" }, h("div", { class: "progress" }, cbar), ccount),
      h("ul", { class: "checklist pb-checklist" }, CHECKLIST.map((tx, i) => {
        const id = "chk-" + i;
        const box = h("input", { type: "checkbox", id, onchange: () => { checks[i] = box.checked; saveChecks(checks); upd(); paintHead(); if (box.checked) Sfx.play("pop"); } });
        box.checked = !!checks[i];
        return h("li", {}, box, h("label", { for: id }, tx));
      })),
      h("div", { class: "pb-body pb2-after", html: `<h4>Where to go next</h4><ul><li>Deploy 2–3 different projects with this playbook. Repetition builds real skill.</li><li>Try the "scale road" (step 14) for one project: Terraform + k3s or a managed Kubernetes + Argo CD.</li><li>Certifications people respect: <b>AWS Cloud Practitioner → Solutions Architect Associate</b>, <b>CKA</b> (Kubernetes), <b>Terraform Associate</b>.</li><li>Put everything on GitHub with good READMEs. That's your DevOps portfolio.</li></ul>` }));
    upd();
  }
  function paintAll() { paintHead(); paintPanel(); }
  root.append(head, tabs, panel);
  paintAll();
}
function renderGlossary() {
  const root = $("#glossary"); if (root.dataset.done) return; root.dataset.done = "1";
  const input = h("input", { class: "search", id: "glossary-search", type: "search", placeholder: "Search DevOps words… (try: pod, DNS, SLO)", "aria-label": "Search the glossary" });
  const list = h("dl", { class: "gloss card" });
  const empty = h("p", { hidden: true }, "No words match. Try a shorter search.");
  const rows = GLOSSARY.map(([t, d]) => { const dt = h("dt", {}, t), dd = h("dd", {}, d); list.append(dt, dd); return { t, d, dt, dd }; });
  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase(); let n = 0;
    rows.forEach(r => { const show = !q || r.t.toLowerCase().includes(q) || r.d.toLowerCase().includes(q); r.dt.hidden = r.dd.hidden = !show; if (show) n++; });
    empty.hidden = n > 0;
  });
  root.append(h("div", { class: "page-hero" }, h("div", { class: "eyebrow" }, "A to Z"), h("h2", {}, "DevOps Glossary"),
    h("p", {}, "Every DevOps word from the game, in plain English.")), input, empty, list);
}
