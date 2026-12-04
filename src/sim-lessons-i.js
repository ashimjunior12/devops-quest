/* ===================== Academy lessons + notes: Phase 4, security and game days ===================== */
Object.assign(Sim.lessons, {
  "s8-rbac": { min: 10, goal: "Give a CI identity exactly the Kubernetes permissions it needs, and prove it.", sections: [
    ["Who is asking?", "Every request to the Kubernetes API comes from an identity: a **user** (people, via certificates or your cloud's login) or a **ServiceAccount** (programs: CI, controllers, pods). A ServiceAccount's full name is `system:serviceaccount:NAMESPACE:NAME`. RBAC (role-based access control) then decides whether that identity may do that verb on that resource."],
    ["Roles and bindings", "- A **Role** lists rules in one namespace: which `verbs` (get, list, watch, create, update, patch, delete) on which `resources` (pods, deployments, secrets…) in which `apiGroups` (`\"\"` for core, `apps` for deployments)\n- A **ClusterRole** is the same, cluster-wide (or reusable in many namespaces)\n- A **RoleBinding** grants a Role (or ClusterRole) to subjects *in one namespace*\n- A **ClusterRoleBinding** grants a ClusterRole *everywhere*\n\nPermissions only add up; there is no \"deny\". Built-in ClusterRoles: `view`, `edit`, `admin`, `cluster-admin`."],
    ["Least privilege for CI", "A deploy pipeline usually needs: `get/list/patch/update` on its Deployments, `get/list` on pods (to watch the rollout), maybe `create` on Jobs, in **one namespace**. It does not need secrets, other namespaces, nodes, or RBAC itself. Binding CI to `cluster-admin` means a leaked CI token owns the cluster.\n\n`kubectl create role deployer -n shop --verb=get,list,watch,update,patch --resource=deployments,pods` and `kubectl create rolebinding deployer -n shop --role=deployer --serviceaccount=ci:deployer`."],
    ["Proving it", "`kubectl auth can-i VERB RESOURCE -n NS --as=system:serviceaccount:ci:deployer` answers yes or no; `--list` shows everything an identity can do. Test both directions: what must work, and what must be forbidden. Running a real command with `--as` shows the exact Forbidden error you'd see in CI."],
    ["In the real world", "Audit regularly: `kubectl get clusterrolebindings -o wide` and look for cluster-admin. In cloud clusters, map cloud identities to Kubernetes users (EKS access entries, GKE IAM). Prefer short-lived tokens (OIDC from CI) over long-lived ServiceAccount token secrets. Tools like `rakkess` or `kubectl-who-can` help answer \"who can read secrets?\"."]
  ], cmds: [["kubectl auth can-i VERB RES -n NS --as=SUBJECT", "can this identity do that?"], ["kubectl auth can-i --list --as=SUBJECT", "everything it can do"], ["kubectl create role NAME --verb=... --resource=... -n NS", "a namespaced role"], ["kubectl create rolebinding NAME --role=R --serviceaccount=NS:SA -n NS", "grant it"], ["kubectl get clusterrolebindings", "find cluster-wide grants"], ["kubectl delete clusterrolebinding NAME", "remove one"]] },
  "s11-leak": { min: 10, goal: "Respond to a leaked credential: find it, assess it, rotate it, revoke it, and prevent the next one.", sections: [
    ["Why leaks are urgent", "Public repositories are scanned by bots continuously; a cloud key pushed to GitHub is often abused within minutes (crypto mining, data theft). Treat any pushed secret as compromised, even if the repo is private and even if you deleted it a second later: it lives on in history, clones, forks and caches."],
    ["Finding secrets in history", "The current files can look clean while history still has the key:\n\n- `git log -p` shows every change, including removed lines\n- `git log -S 'AKIA' -p` lists only commits that added or removed that string\n- `git grep PATTERN $(git rev-list --all)` searches every commit\n\nScanners like **gitleaks** and **trufflehog** do this automatically, in CI and as pre-commit hooks."],
    ["Assess, then rotate", "1. **Assess**: when and how was it used? For AWS, `aws iam get-access-key-last-used` and CloudTrail logs\n2. **Rotate**: create a new credential and switch every consumer (CI secrets, servers) to it\n3. **Revoke**: deactivate the old key first (easy to undo if something breaks), then delete it\n4. **Investigate**: if it was used by someone else, it's a security incident: what did they access?\n\nRewriting Git history (git filter-repo) is optional clean-up; it never replaces rotation."],
    ["Stop it happening again", "- Keep secrets out of code: environment variables, a secret store (CI secrets, Vault, AWS Secrets Manager), `.env` files in `.gitignore`\n- Prefer short-lived credentials (OIDC from CI, instance roles) so there's nothing long-lived to leak\n- Run a secret scanner as a pre-commit hook and in CI, and enable your code host's push protection"]
  ], cmds: [["git log -S 'AKIA' -p", "commits that added/removed a string"], ["git grep PATTERN $(git rev-list --all)", "search every commit"], ["aws iam get-access-key-last-used --access-key-id ID", "was it used?"], ["aws iam create-access-key --user-name U", "new key"], ["echo VALUE | gh secret set NAME", "store a CI secret"], ["aws iam update-access-key ... --status Inactive · delete-access-key", "revoke"]] },
  "s11-oldver": { min: 9, goal: "Verify what's really running, and make deploys pin and pull exact versions.", sections: [
    ["Green isn't the same as shipped", "A pipeline is green when every step exits with 0. A deploy step that runs `docker compose up -d` without fetching the new image exits 0 and changes nothing. Always verify the outcome: ask the running app its version (a `/health` or `/version` endpoint), not just the pipeline."],
    ["Mutable tags", "A tag like `latest` is just a pointer you can move. The server keeps its cached copy of `latest` until something explicitly pulls again, so \"latest\" can mean different images on different machines. `docker compose up -d` only recreates containers when the configuration changes; with the same tag string, nothing changed."],
    ["Pin and pull", "- Deploy an **exact version**: `storefront:2.4`, the Git SHA, or a digest (`@sha256:…`)\n- **Pull** before starting: `docker compose pull && docker compose up -d` (or `up -d --pull always`)\n- In Kubernetes, change the image tag in the Deployment (a new tag triggers a rollout); avoid `latest` with `imagePullPolicy: IfNotPresent`\n\nRollback then becomes changing one tag back."],
    ["Verify after deploy", "Make the pipeline check the result: after deploying, `curl` the health endpoint and fail the job if the version isn't the one you built. A deploy that can't prove it worked should go red."]
  ], cmds: [["curl -s URL/health", "what's really running"], ["docker images · docker compose images", "which image the server has"], ["image: repo:2.4 (not :latest)", "pin the version"], ["docker compose pull && docker compose up -d", "fetch, then (re)start"], ["docker inspect --format '{{.Image}}' CTR", "the exact image of a container"]] },
  "s11-postmortem": { min: 9, goal: "Write a factual, blameless postmortem with measured impact and owned action items.", sections: [
    ["Why write postmortems", "Every incident teaches something, but only if it's written down and acted on. A postmortem (or incident review) records what happened, why, and what will change, so the same thing doesn't happen again and the whole team learns from one team's bad night."],
    ["Blameless", "People act sensibly given what they know and what the system lets them do. \"Alex pushed a bad hotfix\" teaches nothing; \"a hotfix could reach production without staging or a card-payment test\" points at something you can fix. Blame makes people hide mistakes; blameless reviews make them share. Write about decisions and systems, not about who."],
    ["The structure", "- **Summary**: two sentences anyone can read\n- **Impact**: who was affected, how many, for how long, in numbers (measure it from logs and metrics)\n- **Timeline**: timestamped facts from detection to resolution (UTC)\n- **Root cause and contributing factors**: why it happened, and why it wasn't caught\n- **What went well / what went wrong**: alerting, communication, tooling\n- **Action items**: a few concrete changes, each with an owner and a date"],
    ["Measuring impact", "Use data, not memory. Count failed requests in the access log for the incident window, compare error rates in metrics, check how many orders, sign-ins or pages were affected. Say how you measured (\"from the alert at 03:12 to the rollback at 03:58\"). Numbers let you compare incidents and justify the fixes."],
    ["Action items that matter", "Good action items prevent the problem class, not just this instance: \"add a card-payment test to CI\", \"block production deploys that skipped staging\", \"alert on checkout errors, not just CPU\". Three good ones beat twenty vague ones. Track them like any other work, and check later that they were done."]
  ], cmds: [["cat timeline.log", "the on-call story"], ["awk '$9 == 500' access.log | wc -l", "count failures"], ["## Summary / Impact / Timeline / Root cause / Action items", "the sections"], ["- [ ] what (owner: Name, due DATE)", "an action item"]] }
});

Object.assign(Sim.notes, {
  "s8-rbac": {
    tldr: "RBAC says who can do what in Kubernetes. A Role lists permissions in a namespace; a RoleBinding gives them to a user or ServiceAccount. Give CI only what it needs, and prove it with `kubectl auth can-i`.",
    like: "A Role is a key card's access list (which doors). A RoleBinding is handing that card to a person. cluster-admin is the master key: never give it to a robot.",
    points: [
      "Programs use ServiceAccounts: `system:serviceaccount:NAMESPACE:NAME`.",
      "Role = verbs (get, list, patch…) on resources (pods, deployments…) in one namespace.",
      "RoleBinding gives a Role to subjects in that namespace.",
      "ClusterRole / ClusterRoleBinding do the same cluster-wide.",
      "Permissions only add up; there is no deny rule.",
      "`kubectl auth can-i VERB RESOURCE -n NS --as=SUBJECT` answers yes or no.",
      "`--list` shows everything an identity can do.",
      "Test both: what must work, and what must be Forbidden."
    ],
    words: [["RBAC", "role-based access control"], ["ServiceAccount", "an identity for programs"], ["Role", "a list of allowed actions"], ["RoleBinding", "who gets a Role"], ["cluster-admin", "permission to do everything"]],
    watch: ["A ClusterRoleBinding to cluster-admin for CI gives a leaked token the whole cluster.", "Secrets are readable by anyone with `get secrets`."]
  },
  "s11-leak": {
    tldr: "A pushed secret is compromised, even if you delete it. Find it in history, check if it was used, create a new one, switch to it, then revoke the old one.",
    like: "If you lose your house key, wiping your fingerprints off the door doesn't help: you change the lock.",
    points: [
      "Bots scan public repos for keys within minutes.",
      "Deleting the line leaves the secret in Git history and every clone.",
      "`git log -S 'AKIA' -p` finds the commits that added or removed it.",
      "Check use: `aws iam get-access-key-last-used`.",
      "Rotate: create a new key, update every place that uses it (CI secrets).",
      "Revoke: deactivate the old key first, then delete it.",
      "Keep secrets out of code: env vars, secret stores, `.env` in `.gitignore`.",
      "Use secret scanners (gitleaks) in CI and as a pre-commit hook."
    ],
    words: [["Rotate", "replace a credential with a new one"], ["Revoke", "make a credential stop working"], ["Secret scanner", "a tool that finds keys in code"], ["Git history", "every past version, kept forever"]],
    watch: ["Never revoke first and rotate later: you'll break the jobs that use it.", "A private repo is not a safe place for secrets either."]
  },
  "s11-oldver": {
    tldr: "Green pipeline doesn't mean new code is live. `:latest` plus no pull keeps the old image. Pin exact versions, pull before starting, and check the running version after deploys.",
    like: "Asking a shop for \"the latest newspaper\" when they still have yesterday's on the shelf: you get yesterday's.",
    points: [
      "A green step just means it exited with 0.",
      "Check what's really running: the app's `/health` or `/version`.",
      "`latest` is a moving pointer; servers keep their cached copy.",
      "`docker compose up -d` doesn't fetch newer images for the same tag.",
      "Pin versions: `image: repo:2.4` (or a Git SHA, or a digest).",
      "Pull first: `docker compose pull && docker compose up -d`.",
      "Make the pipeline verify the version after deploying.",
      "With pinned tags, rollback is changing one tag back."
    ],
    words: [["Tag", "a name pointing at an image"], ["Mutable", "can change to point somewhere else"], ["Digest", "an image's unchangeable fingerprint (sha256)"], ["Pin", "use one exact version"]],
    watch: ["`latest` in production makes \"which version is running?\" hard to answer."]
  },
  "s11-postmortem": {
    tldr: "A postmortem records what happened, the impact in numbers, why it happened, and a few owned actions to prevent it, without blaming people.",
    like: "Like an air-crash investigation: the goal is safer planes, not punishing the pilot.",
    points: [
      "Blameless: describe what the system allowed, not who made a mistake.",
      "Summary: two plain sentences.",
      "Impact: who, how many, how long, measured from data.",
      "Timeline: timestamped facts, in UTC.",
      "Root cause: why it happened and why nothing caught it.",
      "What went well and what went wrong.",
      "Action items: few, concrete, each with an owner and a date.",
      "Follow up: check the actions were done."
    ],
    words: [["Postmortem", "a written review after an incident"], ["Blameless", "focused on systems, not people"], ["Impact", "how users and the business were affected"], ["Action item", "a change someone owns"]],
    watch: ["\"Be more careful\" is not an action item.", "Guessing numbers instead of measuring them."]
  }
});

Object.assign(Sim.lessons, {
  "s11-capstone": { min: 12, goal: "Take a blank server to a secure, monitored, backed-up production service, on your own.", sections: [
    ["The launch checklist", "Every new service goes through the same steps, in this order:\n\n1. **Access**: SSH keys, a personal user with sudo, root and passwords switched off\n2. **Firewall**: deny by default, allow only what users need (22, 80, 443)\n3. **Runtime**: Docker and Compose (or systemd services), the app pulled from a registry with a read-only token\n4. **Front door**: a reverse proxy with automatic HTTPS (Caddy, or nginx + certbot)\n5. **DNS**: point the name at the server, mind the TTL\n6. **Backups**: scheduled, logged, retained, and restored at least once\n7. **Verify**: test from outside, like a user would"],
    ["Order matters", "Lock down access before anything else, but never lock yourself out: keep your current session open, test a new login before closing it, and allow SSH in the firewall *before* enabling it. Point DNS last, once the server answers correctly by IP, so users never see a half-built site, and so the certificate authority can reach port 80 when Caddy asks for a certificate."],
    ["Verify like a user", "From your laptop, not the server: `curl -sv https://store.catshop.example/health` checks DNS, TLS and the app in one go. Then check what must be blocked: `nc -zv launch1 5432` should time out. Read the logs once (`docker compose logs`, `journalctl -u ssh`) so you know what normal looks like."],
    ["What \"done\" means", "A service is production-ready when someone else could run it: the config lives in Git (compose.yaml, Caddyfile, crontab), there's a short README with how to deploy, roll back and restore, backups are tested, and alerts tell you when it's down before customers do. Next steps after this capstone: put the server in Terraform, configure it with Ansible, and deploy from CI."]
  ], cmds: [["ssh-copy-id · adduser · usermod -aG sudo", "access"], ["sshd -T · systemctl reload ssh", "SSH settings in effect"], ["ufw allow OpenSSH · ufw allow 80,443/tcp · ufw enable", "firewall"], ["docker compose up -d · docker compose ps", "the stack"], ["dnsctl add ZONE A NAME IP [sim]", "DNS"], ["crontab file · timewarp [sim]", "scheduled backups"]] }
});
Object.assign(Sim.notes, {
  "s11-capstone": {
    tldr: "Launching a service: secure access, a firewall, the app stack, HTTPS, DNS, and tested backups, then verify everything from outside.",
    like: "Opening a new shop: change the locks, fit the alarm, stock the shelves, put up the sign, then check the front door works from the street.",
    points: [
      "Keys only; work as a sudo user; no root or password logins.",
      "Firewall: deny by default; allow 22, 80 and 443.",
      "Allow SSH before enabling the firewall; keep a session open while testing.",
      "Run the app, database and proxy with Docker Compose.",
      "Caddy gets HTTPS certificates automatically once DNS points at the server.",
      "Point DNS last, once the server works.",
      "Back up nightly with cron, log it, keep N days, and test a restore.",
      "Verify from your laptop like a user: DNS, TLS, app, and blocked ports."
    ],
    words: [["Production-ready", "safe, observable and recoverable"], ["Hardening", "removing ways in that you don't need"], ["Runbook", "written steps for deploy, rollback and restore"]],
    watch: ["Locking yourself out (firewall or sshd) before testing a second login.", "Untested backups."]
  }
});
