# DevOps Quest

A cartoon web game that teaches DevOps in plain English. You follow one project, CatShop, from a laptop to production.

## What's inside
- **3 tracks, 32 levels.** Pick any track from the home screen:
  - 🌱 **Beginner** (Meadow Valley, 11 levels): Linux, Bash, networking, SSH, Git, apps, Docker. Boss: *The Laptop Gremlin*.
  - ⚓ **Intermediate** (Harbor Bay, 11 levels): images, Compose, CI/CD, releases, cloud, VPC, Terraform, Ansible, Kubernetes, monitoring. Boss: *The Pipeline Kraken*.
  - 🌃 **Pro** (Neon Night City, 10 levels): advanced K8s, GitOps/Argo CD, SLOs and alerts, OpenTelemetry, DevSecOps, supply-chain security (SBOM, cosign, SLSA), chaos engineering, disaster recovery, platform engineering/FinOps. Ends with *Launch Day*.
- **Rewards.** Each finished track opens a reward chest: a badge, new gear for Pip, bonus XP, a title and a downloadable PNG certificate. You also get XP ranks (Intern → DevOps Legend), answer combos, a daily streak, 8 achievements and a trophy room.
- **🧪 Playground.** A real project (`playground/starter`, a zero-dependency Node app with tests). You build the Dockerfile, GitHub Actions CI/CD and cloud setup yourself, and deploy it to Render, Google Cloud Run or your own server. The page checks your work for real: it reads your public repo through the GitHub API (Dockerfile lint, workflow, CI results, a red PR) and calls your live `/health` URL. The last check confirms that a `git push` redeployed the newest commit automatically. Reference solutions are in `playground/solution`.
- **🎓 Academy.** Everything else a DevOps engineer does, learned by doing it in a simulated world: 62 missions across 12 stages, each with a lesson (plus a troubleshooting checklist and interview questions) (the concepts and why they matter) to read before practising (Linux, servers & SSH, networking, containers, CI/CD hardening, self-hosting, Terraform & Ansible, cloud load balancing, Kubernetes, observability, AWS, and incident game days). You type real commands (`ssh`, `systemctl`, `dig`, `curl -v`, `docker compose`, `git`, `gh`, `terraform`, `ansible-playbook`, `kubectl`, `helm`, `promtool`...) into a terminal; servers, DNS, firewalls, registries, GitHub Actions, AWS, clusters and monitoring react. Files you write in the built-in editor (Dockerfiles, YAML, HCL, nginx, Caddyfile, sshd_config, unit files) are parsed for real. Live views show an infrastructure map with request packets, the pipeline (with an *Approve deployment* button), the cluster and metrics. All names are fictional (`catshop.example`, TEST-NET IPs, the PaaS "Pawku", "Nimbus" VPSes); commands that only exist in the simulator are marked `[sim]`.
- **📘 Deploy Playbook** and a **📖 Glossary**.
- **Daily habit (like Duolingo).** The home screen shows whether you learned something today, a daily XP goal ring (Casual/Regular/Serious), a 7-day streak strip, 3 daily quests with a bonus chest, and a monthly challenge badge.
- **Streaks that matter.** Streak freezes 🧊 (bought with coins 🪙 earned from new levels, quest chests, stories and milestones) save your streak if you miss a day. Milestones at 3, 7, 14, 30, 50, 100 and 365 days.
- **💪 Practice + mistakes notebook.** Every quiz question you get wrong is saved. Practice runs 5-question reviews, mistakes first; a question leaves the notebook after 2 right answers.
- **📖 Incident stories.** Short "what would you do?" scenarios: a 3 AM outage, a full disk, a leaked secret.
- **📊 Stats.** XP per day, a 12-week learning calendar, totals. **💾 Backup codes** move progress between devices.
- **📲 Installable app.** Manifest + service worker (`public/`): works offline, and can send evening streak reminders (background reminders need an installed app in Chrome/Edge).

## Run it
- Just open `index.html` in a browser, or
- `./start.sh`, then go to http://localhost:8572

## Edit it
- Lessons and games: `src/levels-act1..4.js` and `src/levels-pro.js` (the new Pro levels and the two bosses).
- Which level is in which track, and each track's rewards: `src/tracks.js`.
- Ranks, achievements, chests, certificates, streaks, daily goal and quests: `src/rewards.js`. Practice, freezes, milestones, stories, stats, backup and reminders: `src/extras.js`. Playground missions and checks: `src/playground.js`.
- The Academy: the simulation engine is in `src/sim-*.js` (plain scripts with no DOM: one JSON world, a seeded RNG, logical ticks). `sim-core` (world, files, missions), `sim-parse` (YAML/HCL/Dockerfile/nginx/Caddyfile/sshd/INI), `sim-shell` (the bash-like shell), then one file per area: `sim-linux`, `sim-net`, `sim-docker`, `sim-cicd`, `sim-cloud` (AWS, Terraform, Ansible), `sim-k8s`, `sim-obs`, and `sim-ops` (scripting builtins, cron, tar, logrotate, awk, git merges) `sim-net2` (slow upstreams, Redis, docker networks, ipcalc) `sim-k8s2` (requests/limits, OOMKilled, HPA, StatefulSets, PVCs) and `sim-sec` (RBAC, git history search, IAM keys). Missions live in `src/sim-missions-a..i.js`, their lessons in `src/sim-lessons.js` and plain-English revision notes (downloadable as Markdown or printable) in `src/sim-notes.js`; the UI is `src/academy.js`, with the VS Code-style editor (`code .`) in `src/academy-code.js` and its IntelliSense data in `src/code-intel.js`.
- Academy tests: `node --test tests/academy.test.js` replays every mission's solution in a fresh world and all missions in order in one world. To debug one mission: `node tests/debug-mission.js <id> --trace` (or `node tests/debug-order.js`).
- After any change, run `python3 build.py`. It embeds `playground/` into the page and writes `index.html` (a full web page), `dist/devops-quest.html` (for publishing) and `_site/` (the page plus the app files in `public/`; this is what gets hosted).

Progress is saved in the browser's localStorage. Older saves still work: finished levels stay finished.

## Practice: deploy this game itself
    docker build -t devops-quest .
    docker run -d -p 8080:80 --name quest devops-quest
    # then follow the Deploy Playbook (📘 Playbook tab) to put it on a real server with HTTPS + CI/CD

## Hosting (Cloudflare Pages)
Every push to `main` runs `.github/workflows/deploy.yml`: it tests the Playground starter app, builds the page from `src/`,
checks that the page's JavaScript is valid, and uploads only `_site/` (the built page and app files) to Cloudflare Pages with `wrangler`.
Pull requests run the same checks without deploying. The repo can stay private.

One-time setup: add two repo secrets, `CLOUDFLARE_API_TOKEN` (permission: Account › Cloudflare Pages › Edit) and
`CLOUDFLARE_ACCOUNT_ID`. Until they exist, the deploy step is skipped with a notice. The site is served at
`https://devops-quest.pages.dev`; add a custom domain in the Cloudflare dashboard (Workers & Pages → devops-quest → Custom domains).
