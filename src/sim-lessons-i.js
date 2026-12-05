/* ===================== Academy notes: Phase 4, security and game days ===================== */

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
