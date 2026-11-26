# DevOps Quest

A cartoon web game that teaches DevOps in plain English. You follow one project, CatShop, from a laptop to production.

## What's inside
- **3 tracks, 32 levels.** Pick any track from the home screen:
  - 🌱 **Beginner** (Meadow Valley, 11 levels): Linux, Bash, networking, SSH, Git, apps, Docker. Boss: *The Laptop Gremlin*.
  - ⚓ **Intermediate** (Harbor Bay, 11 levels): images, Compose, CI/CD, releases, cloud, VPC, Terraform, Ansible, Kubernetes, monitoring. Boss: *The Pipeline Kraken*.
  - 🌃 **Pro** (Neon Night City, 10 levels): advanced K8s, GitOps/Argo CD, SLOs and alerts, OpenTelemetry, DevSecOps, supply-chain security (SBOM, cosign, SLSA), chaos engineering, disaster recovery, platform engineering/FinOps. Ends with *Launch Day*.
- **Rewards.** Each finished track opens a reward chest: a badge, new gear for Pip, bonus XP, a title and a downloadable PNG certificate. You also get XP ranks (Intern → DevOps Legend), answer combos, a daily streak, 8 achievements and a trophy room.
- **🧪 Playground.** A real project (`playground/starter`, a zero-dependency Node app with tests). You build the Dockerfile, GitHub Actions CI/CD and cloud setup yourself, and deploy it to Render, Google Cloud Run or your own server. The page checks your work for real: it reads your public repo through the GitHub API (Dockerfile lint, workflow, CI results, a red PR) and calls your live `/health` URL. The last check confirms that a `git push` redeployed the newest commit automatically. Reference solutions are in `playground/solution`.
- **📘 Deploy Playbook** and a **📖 Glossary**.

## Run it
- Just open `index.html` in a browser, or
- `./start.sh`, then go to http://localhost:8572

## Edit it
- Lessons and games: `src/levels-act1..4.js` and `src/levels-pro.js` (the new Pro levels and the two bosses).
- Which level is in which track, and each track's rewards: `src/tracks.js`.
- Ranks, achievements, chests and certificates: `src/rewards.js`. Playground missions and checks: `src/playground.js`.
- After any change, run `python3 build.py`. It embeds `playground/` into the page and writes `index.html` (a full web page) and `dist/devops-quest.html` (for publishing).

Progress is saved in the browser's localStorage. Older saves still work: finished levels stay finished.

## Practice: deploy this game itself
    docker build -t devops-quest .
    docker run -d -p 8080:80 --name quest devops-quest
    # then follow the Deploy Playbook (📘 Playbook tab) to put it on a real server with HTTPS + CI/CD

## Hosting (Cloudflare Pages)
Every push to `main` runs `.github/workflows/deploy.yml`: it tests the Playground starter app, builds the page from `src/`,
checks that the page's JavaScript is valid, and uploads only the built page to Cloudflare Pages with `wrangler`.
Pull requests run the same checks without deploying. The repo can stay private.

One-time setup: add two repo secrets, `CLOUDFLARE_API_TOKEN` (permission: Account › Cloudflare Pages › Edit) and
`CLOUDFLARE_ACCOUNT_ID`. Until they exist, the deploy step is skipped with a notice. The site is served at
`https://devops-quest.pages.dev`; add a custom domain in the Cloudflare dashboard (Workers & Pages → devops-quest → Custom domains).
