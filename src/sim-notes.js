/* ===================== Academy notes =====================
   Revision notes for every mission, in very simple, plain English. Shorter than the lesson and built to be
   re-read or downloaded: one-line summary, an everyday comparison, key points, words to know and common
   mistakes. The command cheat sheet comes from the lesson (Sim.lessons[id].cmds). Text supports `code` and
   **bold**. */
Sim.notes = {
  "s0-first-day": {
    tldr: "On a server you type commands instead of clicking. Small tools can be joined together to answer questions fast.",
    like: "The shell is like texting a very literal assistant: you send one exact instruction per line, it does it and replies.",
    points: [
      "The **shell** (bash) reads what you type and runs it.",
      "You are always \"in\" a folder, called the **current directory**. `pwd` tells you which one.",
      "`ls` lists files. `ls -la` also shows hidden files (names starting with a dot).",
      "`cd folder` moves into a folder. `cd ..` goes up one level. `cd` alone goes home.",
      "`cat`, `head` and `tail` show a file, its start, or its end.",
      "`grep WORD file` keeps only lines containing WORD.",
      "A **pipe** `|` sends the output of one command into the next: `grep ERROR app.log | wc -l` counts error lines.",
      "`>` saves output to a file (replacing it). `>>` adds to the end of a file."
    ],
    words: [["Shell", "the program that reads your commands (usually bash)"], ["Directory", "another word for folder"], ["Path", "where a file lives, like `/home/dev/notes.txt`"], ["Pipe", "the `|` sign; joins two commands"], ["Redirect", "`>` or `>>`; sends output into a file"]],
    watch: ["`>` overwrites a file without asking. Use `>>` if you want to add to it.", "Linux cares about capital letters: `Notes.txt` and `notes.txt` are different files."]
  },
  "s0-perms-procs": {
    tldr: "Every file says who may read, change or run it. Every running program is a process you can inspect and stop.",
    like: "Permissions are like keys to rooms: the owner, their team and everyone else each get their own set of keys.",
    points: [
      "Each file has an **owner**, a **group**, and permissions for owner, group and everyone else.",
      "`r` = read, `w` = write (change), `x` = execute (run). `ls -l` shows them like `-rwxr-xr--`.",
      "`chmod +x script.sh` lets a script be run. `chmod 600 file` means only the owner can read and write it.",
      "`chown user:group file` changes who owns it. Add `-R` to do a whole folder.",
      "`sudo` runs one command as **root** (the all-powerful admin). Use it only when needed.",
      "A **process** is a running program. It has a number called a **PID**.",
      "`ps aux` lists processes. `top` shows the busiest ones live.",
      "`kill PID` politely asks a process to stop. `kill -9 PID` forces it, with no clean-up.",
      "`df -h` shows free disk space. `free -h` shows free memory."
    ],
    words: [["Root", "the admin user who can do anything"], ["sudo", "\"do this one command as root\""], ["PID", "process ID, the number of a running program"], ["Signal", "a message to a process, like \"stop\" (SIGTERM) or \"stop now\" (SIGKILL)"]],
    watch: ["Try plain `kill` first; `kill -9` can leave half-written files behind.", "Don't use `chmod 777`. It lets everyone change the file."]
  },
  "s1-keys": {
    tldr: "SSH lets you log in to a server over the network. Keys are safer than passwords.",
    like: "A key pair is like a padlock and its key. You give out padlocks (public key) freely; only you hold the key (private key).",
    points: [
      "`ssh user@host` logs you in to another machine.",
      "`ssh-keygen` makes two files: a **private key** (keep secret, never share) and a **public key** (`.pub`, safe to share).",
      "The server keeps allowed public keys in `~/.ssh/authorized_keys`.",
      "`ssh-copy-id user@host` copies your public key there for you.",
      "When you log in, the server checks you hold the private key, without the key ever being sent.",
      "The first time you connect, SSH asks if you trust the server. It remembers the answer in `~/.ssh/known_hosts`.",
      "If a server's identity changes, SSH warns loudly. It might be a rebuilt server, or an attacker."
    ],
    words: [["SSH", "secure shell: encrypted remote login"], ["Private key", "the secret half; stays on your laptop"], ["Public key", "the shareable half; goes on servers"], ["Fingerprint", "a short ID for a server's key"], ["Passphrase", "an optional password that protects your private key file"]],
    watch: ["Never copy your private key (the file without `.pub`) anywhere.", "Don't ignore the \"host key changed\" warning; find out why first."]
  },
  "s1-harden": {
    tldr: "A new server is attacked within minutes. Lock it down: no root login, keys only, and a firewall.",
    like: "It's like moving into a new house: change the locks, stop handing out spare keys, and close the windows you don't use.",
    points: [
      "Work as a normal user with `sudo`, not as root. Mistakes stay smaller.",
      "`adduser deploy` creates a user; `usermod -aG sudo deploy` lets it use sudo.",
      "SSH server settings live in `/etc/ssh/sshd_config`.",
      "`PermitRootLogin no` stops anyone logging in as root.",
      "`PasswordAuthentication no` means keys only: password guessing becomes useless.",
      "sshd uses the **first** value it finds for a setting. Files in `/etc/ssh/sshd_config.d/` are read first and can override you.",
      "`sshd -t` checks the file for mistakes. `sshd -T` shows the settings really in use.",
      "`systemctl reload ssh` applies the change without dropping your session.",
      "`ufw` is a simple firewall. Allow SSH **before** turning it on with `ufw enable`."
    ],
    words: [["Hardening", "making a system harder to break into"], ["sshd", "the SSH server program"], ["Firewall", "rules that block or allow network traffic"], ["ufw", "\"uncomplicated firewall\", an easy front end on Ubuntu"]],
    watch: ["Enabling the firewall before allowing SSH locks you out.", "Keep your current session open while you test logging in from a second one.", "Adding a line at the bottom of sshd_config does nothing if the same setting appears earlier."]
  },
  "s1-systemd": {
    tldr: "systemd runs your app in the background, starts it at boot and restarts it if it crashes.",
    like: "systemd is like a building manager who opens the shop every morning and calls the shopkeeper back if they leave.",
    points: [
      "A program started in your SSH session dies when you log out. A **service** keeps running.",
      "A service is described by a **unit file** in `/etc/systemd/system/NAME.service`.",
      "`[Service]` says what to run: `ExecStart=` (full path), `User=`, `WorkingDirectory=`, `Restart=always`.",
      "`[Install]` with `WantedBy=multi-user.target` makes it start at boot.",
      "After changing a unit file, run `systemctl daemon-reload`.",
      "`systemctl enable --now NAME` starts it now and at every boot.",
      "`systemctl status NAME` shows whether it's running and its last log lines.",
      "`journalctl -u NAME` shows all its logs; add `-f` to follow live."
    ],
    words: [["Service", "a program that runs in the background"], ["Unit file", "the recipe that describes a service"], ["Journal", "where systemd keeps logs"], ["Enable", "start at boot"]],
    watch: ["`ExecStart` needs a full path like `/usr/bin/node`, not just `node`.", "Forgetting `daemon-reload` means systemd still uses the old file."]
  },
  "s2-listening": {
    tldr: "A program listens on an address and a port. The error message tells you which layer is broken.",
    like: "An IP address is a building's street address; a port is the flat number inside it.",
    points: [
      "`ip a` shows the machine's addresses. `ip r` shows the route out.",
      "Programs **listen** on a port. `ss -tlnp` lists what's listening and which program owns it.",
      "`0.0.0.0:3000` means reachable from anywhere. `127.0.0.1:3000` means only from the same machine.",
      "**Could not resolve host** = a DNS problem (the name doesn't turn into an address).",
      "**Connection refused** = the machine answered, but nothing is listening there for you.",
      "**Timed out** = packets are being dropped, usually by a firewall, or the machine is off.",
      "`curl -v URL` shows every step of a web request. Use it first when debugging."
    ],
    words: [["IP address", "a machine's number on the network"], ["Port", "a numbered door for one program (web is 80/443, SSH is 22)"], ["localhost", "this same machine (127.0.0.1)"], ["Listen", "wait for incoming connections"]],
    watch: ["An app bound to `127.0.0.1` looks fine from inside the server but is unreachable from outside."]
  },
  "s2-dns": {
    tldr: "DNS turns names like catshop.example into IP addresses. Answers are cached for a while, so changes take time.",
    like: "DNS is the phone book of the internet, and everyone keeps a photocopy for a while before checking again.",
    points: [
      "An **A record** points a name to an IPv4 address.",
      "A **CNAME** points a name to another name (an alias).",
      "Your DNS provider's **authoritative** servers hold the real answer.",
      "A **resolver** asks for you and **caches** the answer for its **TTL** (seconds).",
      "That's why changes \"take time\": old copies live until their TTL runs out.",
      "`dig name` asks your resolver. `dig @ns1.provider name` asks the real source directly.",
      "Before moving a site, lower the TTL a day early so the switch is quick."
    ],
    words: [["DNS", "Domain Name System: names to addresses"], ["Record", "one entry, like an A or CNAME record"], ["TTL", "how long an answer may be cached"], ["Resolver", "the server that looks names up for you"]],
    watch: ["Even \"this name doesn't exist\" answers get cached for a bit.", "A CNAME is not allowed on the bare domain (the apex)."]
  },
  "s2-proxy": {
    tldr: "A reverse proxy like nginx sits in front of your app, takes the visitors' requests and passes them on.",
    like: "A reverse proxy is a receptionist: visitors talk to the front desk, and the desk forwards them to the right office.",
    points: [
      "Visitors connect to nginx on port 80 (or 443). nginx forwards to your app, for example on port 3000.",
      "The app can then listen only on `127.0.0.1`, hidden from the internet.",
      "In nginx, `proxy_pass http://127.0.0.1:3000;` inside a `location` block does the forwarding.",
      "Site configs go in `/etc/nginx/sites-available/` and are switched on with a link in `sites-enabled/`.",
      "`nginx -t` checks the config. `systemctl reload nginx` applies it without downtime.",
      "**502 Bad Gateway** means nginx is fine but couldn't reach your app."
    ],
    words: [["Reverse proxy", "a server that forwards requests to your app"], ["Upstream", "the app behind the proxy"], ["502", "the proxy couldn't reach the app"], ["Server block", "nginx settings for one site"]],
    watch: ["Always run `nginx -t` before reloading; a typo can take every site down."]
  },
  "s2-https": {
    tldr: "HTTPS encrypts traffic using a certificate. Caddy gets and renews certificates for you automatically.",
    like: "A certificate is like an ID card for a website, issued by a trusted office, with an expiry date.",
    points: [
      "HTTPS keeps traffic private and proves the site is really who it says.",
      "A **certificate** is signed by a trusted **certificate authority** (CA) and expires.",
      "**ACME** is how a CA checks you control a domain, usually by fetching a file over port 80.",
      "So DNS must point to your server and port 80 must be open before it works.",
      "**Caddy** does all this by itself: write the domain name in the Caddyfile and it gets HTTPS.",
      "`caddy validate` checks the config. `journalctl -u caddy` shows certificate problems."
    ],
    words: [["HTTPS", "HTTP with encryption (TLS)"], ["TLS", "the encryption layer under HTTPS"], ["CA", "an organisation browsers trust to sign certificates"], ["ACME", "the automatic way to get certificates"]],
    watch: ["If DNS points elsewhere or port 80 is blocked, the certificate can't be issued."]
  },
  "s2-lb": {
    tldr: "A load balancer spreads visitors over several servers and stops sending them to one that breaks.",
    like: "A load balancer is like a supermarket opening several tills and closing the one whose card reader broke.",
    points: [
      "One server is one point of failure. Several servers behind a **load balancer** survive one dying.",
      "In nginx, list servers in an `upstream` block, then `proxy_pass http://name;`.",
      "By default requests go round-robin: one to each server in turn.",
      "**Health checks** spot a broken server and skip it until it recovers.",
      "Test with a loop: `for i in $(seq 1 6); do curl -s URL; done` and watch which server answers."
    ],
    words: [["Load balancer", "splits traffic across servers"], ["Upstream", "the group of servers behind it"], ["Round-robin", "taking turns, one each"], ["Health check", "a test that a server is working"]],
    watch: ["Every server must run the same version, or users see different things each refresh."]
  },
  "s3-box": {
    tldr: "A container packs your app with everything it needs, so it runs the same everywhere.",
    like: "An image is a frozen meal; a container is that meal heated up and served. You can serve many from one recipe.",
    points: [
      "An **image** is a read-only package of your app and its files.",
      "A **container** is a running copy of an image.",
      "A **Dockerfile** is the recipe: `FROM` a base, `COPY` files, `RUN` setup, `CMD` to start.",
      "`docker build -t name:tag .` makes the image.",
      "`docker run -d -p 8080:3000 image` runs it; `-p` connects a port on your machine to the container.",
      "`docker ps` lists containers, `docker logs` shows output, `docker exec -it NAME sh` gets a shell inside."
    ],
    words: [["Image", "the packaged app"], ["Container", "a running image"], ["Dockerfile", "the build recipe"], ["Tag", "the version label, like `:1.0`"], ["Port mapping", "`-p outside:inside`"]],
    watch: ["Inside a container, the app must listen on `0.0.0.0`, not `127.0.0.1`, or `-p` can't reach it."]
  },
  "s3-slim": {
    tldr: "Good images are small, don't run as root, report their health, and contain no secrets.",
    like: "Pack a suitcase with only what you need: lighter to carry and less to lose.",
    points: [
      "Smaller images download faster and have fewer things that can be attacked.",
      "Use slim base images and **multi-stage builds**: build in one stage, copy only the result to the final one.",
      "Order the Dockerfile so things that rarely change come first; Docker reuses cached **layers**.",
      "Add `USER app` so the app doesn't run as root.",
      "A `HEALTHCHECK` lets Docker know if the app inside is actually working.",
      "A `.dockerignore` keeps files like `.env` and `.git` out of the image.",
      "`trivy image` scans an image for known security holes."
    ],
    words: [["Layer", "one saved step of an image build"], ["Multi-stage build", "build big, ship small"], ["Healthcheck", "a regular \"are you OK?\" test"], ["Vulnerability (CVE)", "a known security bug"]],
    watch: ["Anything copied into an image can be read by anyone who has the image, even if a later step deletes it."]
  },
  "s3-compose": {
    tldr: "Docker Compose describes several containers (like an app and its database) in one file and starts them together.",
    like: "Compose is a recipe for a whole dinner, not just one dish: it says what to cook and in what order.",
    points: [
      "`compose.yaml` lists **services**, for example `web` and `db`.",
      "Services reach each other by name: the app connects to the host `db`.",
      "**Volumes** keep data (like the database) when a container is replaced.",
      "`depends_on` with a healthcheck makes the app wait until the database is ready.",
      "`docker compose up -d` starts everything. `docker compose ps` and `logs` show how it's going.",
      "`docker compose config` checks the file and shows the final result."
    ],
    words: [["Service", "one container in a Compose file"], ["Volume", "storage that outlives containers"], ["Network", "the private link between services"], ["YAML", "the file format, where spaces matter"]],
    watch: ["YAML is picky about indentation; use spaces, never tabs.", "Without a volume, deleting the database container deletes your data."]
  },
  "s3-backup": {
    tldr: "A backup only counts if you've tested restoring it.",
    like: "A spare tyre you've never checked might be flat when you need it.",
    points: [
      "`pg_dump` saves a Postgres database into a file of SQL.",
      "`psql ... < backup.sql` loads it back.",
      "Volumes survive containers being removed, but not the disk dying or someone deleting the data.",
      "Practise the restore and check the data is really back, for example by counting rows.",
      "The **3-2-1 rule**: 3 copies, on 2 kinds of storage, 1 somewhere else."
    ],
    words: [["Backup", "a saved copy you can go back to"], ["Restore", "putting a backup back"], ["pg_dump", "Postgres's backup tool"], ["3-2-1 rule", "3 copies, 2 media, 1 off-site"]],
    watch: ["A backup stored on the same server dies with that server."]
  },
  "s4-pipeline": {
    tldr: "CI runs your tests and builds automatically every time you push code.",
    like: "CI is a robot quality checker on the production line that tests every item before it ships.",
    points: [
      "**CI** (continuous integration) = every push is tested automatically.",
      "In GitHub Actions, a **workflow** file in `.github/workflows/` describes what to run.",
      "A workflow has **triggers** (`on: push`), **jobs**, and **steps**.",
      "Each job runs on a fresh machine called a **runner**.",
      "Tag images with the commit ID (SHA) so you always know exactly which code is running.",
      "`gh run watch` follows a run; `gh run view --log-failed` shows why it failed."
    ],
    words: [["CI", "automatic testing on every change"], ["Workflow", "the file describing the automation"], ["Job / step", "a group of steps / one command"], ["Runner", "the machine that runs a job"], ["SHA", "the unique ID of a commit"]],
    watch: ["A tag like `latest` doesn't tell you which code it is; use the commit SHA."]
  },
  "s4-gates": {
    tldr: "Gates stop bad changes automatically: security scans must pass and changes go through pull requests.",
    like: "A gate is like airport security: everyone goes through, and nothing dangerous gets on the plane.",
    points: [
      "A **gate** is a check that must pass before a change can go further.",
      "Security scans (like `trivy`) can fail the build if they find serious problems.",
      "**Branch protection** stops anyone pushing straight to `main`.",
      "Changes go on a new branch and into a **pull request** (PR), where checks run and people review.",
      "`gh pr create`, `gh pr checks --watch` and `gh pr merge` cover the whole flow."
    ],
    words: [["Gate", "a required check"], ["Branch", "a separate line of work in Git"], ["Pull request", "a request to merge a branch, with checks and review"], ["Branch protection", "rules that guard `main`"]],
    watch: ["A gate that's easy to skip isn't a gate; make checks required."]
  },
  "s4-envs": {
    tldr: "Ship to a staging copy first, test it, then a human approves going to production.",
    like: "Staging is the dress rehearsal; production is opening night.",
    points: [
      "**Staging** is a copy of production for testing real deployments safely.",
      "**Production** is what real users see.",
      "The same build is promoted from staging to production, never rebuilt.",
      "**Smoke tests** quickly check the basics work after a deploy.",
      "GitHub **environments** can require a person to approve before production.",
      "Passwords and tokens go in **secrets** (`gh secret set`), never in the code."
    ],
    words: [["Environment", "a place the app runs: staging, production"], ["Promote", "move the same build to the next environment"], ["Smoke test", "a quick \"does it basically work?\" check"], ["Secret", "a hidden setting like a password"]],
    watch: ["Rebuilding for production means you ship something you never tested."]
  },
  "s4-rollback": {
    tldr: "When a release breaks things, go back to the last good version first. Fix the bug afterwards.",
    like: "If a new recipe makes customers sick, you go back to the old recipe today and experiment tomorrow.",
    points: [
      "Every team ships a bad release sometimes. Being ready is what matters.",
      "**Rollback**: switch back to the previous release. Fast; users are OK in minutes.",
      "**Revert**: a new commit that undoes the bad change, so the code is right too.",
      "Restore service first, then find the cause calmly.",
      "Afterwards, add a test or check so the same mistake can't ship again."
    ],
    words: [["Release", "one deployed version"], ["Rollback", "go back to an earlier release"], ["Revert", "undo a commit with a new commit"], ["Post-mortem", "a blame-free write-up of what went wrong"]],
    watch: ["Debugging live while users are failing makes the outage longer. Roll back first."]
  },
  "s5-vps": {
    tldr: "Run the whole app on your own server: Caddy in front, the app in the middle, Postgres at the back.",
    like: "Only the shop door faces the street; the stock room and the safe stay inside.",
    points: [
      "A **VPS** is a rented server you control.",
      "Compose runs Caddy, the app and Postgres together.",
      "Only Caddy publishes ports 80 and 443. The app and database are not reachable from outside.",
      "Private images need `docker login` with a token before the server can pull them.",
      "To move a domain, change its DNS record to the new server's IP and wait for caches to expire."
    ],
    words: [["VPS", "virtual private server"], ["Publish a port", "make a container reachable from outside"], ["Registry", "where images are stored (like ghcr.io)"], ["Token", "a password-like key for a service"]],
    watch: ["Publishing the database port to the internet invites attacks."]
  },
  "s5-cideploy": {
    tldr: "Let CI deploy to your server over SSH on every push to main, using its own key.",
    like: "Give the delivery driver a key that only opens the loading bay, not the whole building.",
    points: [
      "**Continuous deployment**: a push to `main` updates the live server automatically.",
      "Make a separate SSH key just for CI. It can be removed without affecting you.",
      "Put the public key on the server for a `deploy` user; store the private key as a CI secret.",
      "CI must also trust the server: add its host key (from `ssh-keyscan`) to `known_hosts`.",
      "The deploy step usually runs `docker compose pull && docker compose up -d` on the server."
    ],
    words: [["Continuous deployment", "every good push goes live automatically"], ["Deploy key", "an SSH key used only by automation"], ["known_hosts", "the list of servers SSH trusts"]],
    watch: ["Never reuse your personal key in CI.", "Turning off host key checking makes CI easy to trick."]
  },
  "s5-backup": {
    tldr: "Keep backups off the server, automate them, and practise restoring.",
    like: "Keep a copy of your house keys at a friend's place, not under your own doormat.",
    points: [
      "If the server dies, backups on it die too. Copy them somewhere else.",
      "`scp` copies files between machines over SSH.",
      "Restore into a fresh database regularly to prove the backup works.",
      "Automate it with a timer or cron job, so nobody has to remember."
    ],
    words: [["Off-site", "stored somewhere else"], ["scp", "copy files over SSH"], ["cron / timer", "run something on a schedule"]],
    watch: ["A backup job that silently fails is worse than none, because you think you're safe."]
  },
  "s6-tf101": {
    tldr: "Terraform creates cloud servers and other resources from code, so you can rebuild them any time.",
    like: "Terraform is like a building plan: hand it to the builder and you get the same house every time.",
    points: [
      "**Infrastructure as Code**: describe servers, networks and more in files you keep in Git.",
      "Files end in `.tf` and use **resources** like `resource \"aws_instance\" \"web\" { ... }`.",
      "`terraform init` downloads what's needed. `fmt` tidies. `validate` checks.",
      "`terraform plan` shows what would change. `apply` does it. `destroy` removes it all.",
      "Terraform remembers what it built in a **state** file."
    ],
    words: [["IaC", "infrastructure as code"], ["Resource", "one thing Terraform manages"], ["Provider", "the plugin for a cloud, like AWS"], ["Plan", "a preview of changes"], ["State", "Terraform's record of what exists"]],
    watch: ["Always read the plan before `apply`, especially lines that say **destroy**."]
  },
  "s6-state": {
    tldr: "Variables make code reusable, outputs share results, remote state lets a team work safely, and drift checks catch manual changes.",
    like: "Remote state is a shared notebook with a lock: only one person can write in it at a time.",
    points: [
      "**Variables** (`variable \"name\" {}`) let you change values without editing the code.",
      "**Outputs** print useful results, like a server's IP: `terraform output`.",
      "Keep state in a shared **backend** (like S3) with **locking**, so two people can't apply at once.",
      "**Drift** is when someone changes things by hand in the cloud console.",
      "`terraform plan -refresh-only` shows drift without changing anything."
    ],
    words: [["Variable", "an input you can change"], ["Output", "a value Terraform reports back"], ["Backend", "where state is stored"], ["Lock", "stops two runs at once"], ["Drift", "reality no longer matches the code"]],
    watch: ["State files can contain secrets; don't commit them to Git."]
  },
  "s6-fleet": {
    tldr: "Terraform creates the servers; Ansible sets them up. Together they rebuild everything with one command.",
    like: "Terraform builds the empty flats; Ansible moves the furniture in, the same way in every flat.",
    points: [
      "Terraform makes machines. **Ansible** installs software and config on them.",
      "Ansible connects over SSH; nothing extra is installed on the servers.",
      "An **inventory** lists the servers. A **playbook** (YAML) lists the tasks.",
      "`ansible all -m ping` checks it can reach every server.",
      "Tasks are **idempotent**: running them twice gives the same result, without breaking anything.",
      "`--check` does a dry run."
    ],
    words: [["Ansible", "a tool that configures servers over SSH"], ["Inventory", "the list of servers"], ["Playbook", "the list of tasks to run"], ["Idempotent", "safe to run again and again"]],
    watch: ["Fixing servers by hand means the next rebuild won't have your fix. Put it in the playbook."]
  },
  "s7-alb": {
    tldr: "A cloud load balancer sends traffic only to healthy servers, and new servers replace dead ones.",
    like: "A head waiter only seats guests at tables with a waiter on duty, and the manager calls in cover when one goes home.",
    points: [
      "An AWS load balancer has a **listener** (the port), a **target group** (the servers), and **health checks**.",
      "Servers that fail health checks stop getting traffic.",
      "`aws elbv2 describe-target-health` shows which servers are healthy.",
      "In Terraform, `count = 3` creates three identical servers.",
      "If a server dies, `terraform apply` creates a replacement to match the code."
    ],
    words: [["ALB", "Application Load Balancer (AWS)"], ["Target group", "the servers behind the load balancer"], ["Listener", "the port it accepts traffic on"], ["count", "how many copies Terraform makes"]],
    watch: ["Health checks must test a page that really proves the app works."]
  },
  "s10-iam": {
    tldr: "IAM decides who can do what in AWS. Give only the permissions needed, and remove old keys.",
    like: "Give the cleaner a key to the office, not to the safe.",
    points: [
      "Everything in AWS is **denied** unless a policy **allows** it.",
      "An explicit **deny** always wins over an allow.",
      "**Least privilege**: give each user or app only what it needs.",
      "**Access keys** are long-lived passwords for programs. They leak easily.",
      "Check when a key was last used, deactivate old ones, then delete them.",
      "`aws iam simulate-principal-policy` tests what someone is allowed to do."
    ],
    words: [["IAM", "Identity and Access Management"], ["Policy", "a document listing allowed or denied actions"], ["Principal", "who is acting: a user or role"], ["Least privilege", "only the minimum permissions"]],
    watch: ["Deactivate a key first and wait; delete it once you're sure nothing breaks."]
  },
  "s10-vpc": {
    tldr: "A VPC is your private network in the cloud. Security groups are firewalls on each server.",
    like: "A VPC is a gated estate; security groups are the locks on each house's doors.",
    points: [
      "A **VPC** is your own private network in AWS, split into **subnets**.",
      "**Public** subnets can reach the internet directly; **private** subnets can't be reached from it.",
      "A **security group** says which traffic may come in to a server.",
      "Allow the database port only from the app's security group, not from everywhere (`0.0.0.0/0`).",
      "Test both ways: the app can connect (`nc -zv host 5432`) and the internet can't."
    ],
    words: [["VPC", "Virtual Private Cloud, your network"], ["Subnet", "a slice of the network"], ["Security group", "a firewall attached to a server"], ["CIDR", "a way of writing address ranges, like `10.0.0.0/16`"]],
    watch: ["`0.0.0.0/0` means the whole internet. Never on a database port."]
  },
  "s10-oidc": {
    tldr: "With OIDC, CI gets short-lived AWS access each run, so no long-lived keys are stored anywhere.",
    like: "Instead of giving the courier a permanent key, the guard checks their badge and gives a visitor pass that expires in an hour.",
    points: [
      "Access keys saved in CI secrets last forever and can leak.",
      "**OIDC** lets GitHub prove to AWS which repo and branch a job is from.",
      "AWS then gives temporary credentials for an IAM **role**.",
      "A **trust policy** on the role says exactly which repo and branch may use it.",
      "Once it works, delete the old access key secrets."
    ],
    words: [["OIDC", "a standard way to prove identity with signed tokens"], ["Role", "a set of permissions you can borrow for a while"], ["Trust policy", "who is allowed to use a role"], ["Temporary credentials", "keys that expire by themselves"]],
    watch: ["A trust policy that allows any repo lets strangers use your AWS account."]
  },
  "s8-cluster": {
    tldr: "Kubernetes runs containers across many machines and keeps them running the way you describe.",
    like: "Kubernetes is a thermostat for apps: you set \"3 copies\", and it keeps fixing things until there are 3.",
    points: [
      "You describe what you want in YAML; Kubernetes keeps making it true.",
      "A **Pod** is one or more containers running together.",
      "A **Deployment** keeps a set number of identical Pods running and handles updates.",
      "A **Service** gives Pods one stable name and address, and spreads traffic across them.",
      "`kubectl apply -f file.yaml` sends your description. `kubectl get pods` shows what's running.",
      "`kind` runs a small practice cluster inside Docker."
    ],
    words: [["Cluster", "a group of machines run by Kubernetes"], ["Pod", "the smallest unit: one or more containers"], ["Deployment", "keeps N pods running"], ["Service", "a stable address for pods"], ["kubectl", "the command-line tool"]],
    watch: ["Pods come and go with new addresses; always connect through a Service."]
  },
  "s8-probes": {
    tldr: "Probes tell Kubernetes if an app is alive and ready. It then restarts, hides or adds Pods by itself.",
    like: "A readiness probe is \"are you ready to serve customers?\"; a liveness probe is \"are you still awake?\"",
    points: [
      "A **readiness probe** failing means: don't send traffic here yet.",
      "A **liveness probe** failing means: restart this container.",
      "A Pod that isn't Ready is removed from the Service's **endpoints**.",
      "`kubectl describe pod` shows probe failures under Events.",
      "`kubectl scale deploy/x --replicas=5` runs more copies.",
      "Delete a Pod and the Deployment makes a new one: that's **self-healing**."
    ],
    words: [["Probe", "a regular health test"], ["Ready", "OK to receive traffic"], ["Endpoints", "the Pods a Service currently sends to"], ["Replicas", "how many copies run"]],
    watch: ["A liveness probe that's too strict restarts healthy apps over and over."]
  },
  "s8-debug": {
    tldr: "Kubernetes updates apps gradually. Learn the two classic failures and how to undo a bad update.",
    like: "A rolling update swaps the team one player at a time, so the match never stops.",
    points: [
      "A **rolling update** replaces old Pods with new ones a few at a time.",
      "`kubectl set image` changes the version; `kubectl rollout status` watches it.",
      "**ImagePullBackOff**: the image can't be downloaded. Usually a wrong name or tag, or a private registry.",
      "**CrashLoopBackOff**: the container starts, crashes, and keeps being restarted.",
      "`kubectl logs POD --previous` shows what the crashed container said.",
      "`kubectl rollout undo` goes back to the previous version."
    ],
    words: [["Rolling update", "gradual replacement of Pods"], ["ImagePullBackOff", "can't get the image"], ["CrashLoopBackOff", "keeps crashing on start"], ["Rollout", "the process of an update"]],
    watch: ["Plain `kubectl logs` shows the new attempt, which may be empty; use `--previous`."]
  },
  "s8-config": {
    tldr: "Keep settings out of the image with ConfigMaps and Secrets, and route web traffic with Ingress.",
    like: "The image is the appliance; ConfigMaps and Secrets are the settings you dial in for each kitchen.",
    points: [
      "A **ConfigMap** holds normal settings. A **Secret** holds passwords and tokens.",
      "Pods read them as environment variables or files.",
      "The same image can then run in staging and production with different settings.",
      "Secrets are only **base64-encoded** by default, not encrypted. Limit who can read them.",
      "An **Ingress** routes web requests by host name or path to the right Service."
    ],
    words: [["ConfigMap", "settings stored in the cluster"], ["Secret", "sensitive settings"], ["base64", "an encoding, not encryption; anyone can decode it"], ["Ingress", "HTTP routing into the cluster"]],
    watch: ["Changing a ConfigMap doesn't restart Pods; use `kubectl rollout restart`."]
  },
  "s8-helm": {
    tldr: "Helm packages Kubernetes apps as charts, with versioned installs you can upgrade and roll back.",
    like: "Helm is an app store for the cluster, with an undo button.",
    points: [
      "A **chart** is a folder of templated Kubernetes YAML.",
      "**values** fill in the templates, like the image tag or number of replicas.",
      "`helm install` creates a **release**. `helm upgrade` changes it.",
      "Every change is a numbered **revision**. `helm rollback NAME N` goes back to one.",
      "`helm template` shows the final YAML without installing it."
    ],
    words: [["Chart", "a Helm package"], ["Values", "settings that fill the templates"], ["Release", "an installed chart"], ["Revision", "one version of a release"]],
    watch: ["Changing Helm-managed objects with `kubectl` gets overwritten by the next upgrade."]
  },
  "s8-gitops": {
    tldr: "With GitOps, Git is the only way changes reach the cluster. Argo CD keeps the cluster matching Git.",
    like: "Git is the sheet music; Argo CD is the conductor making sure the orchestra plays exactly what's written.",
    points: [
      "**GitOps**: the desired state lives in a Git repo.",
      "**Argo CD** runs in the cluster and keeps it matching that repo.",
      "If someone changes the cluster by hand, Argo CD shows it as **OutOfSync** and can put it back.",
      "CI builds and tests images, then updates the version in Git. Argo CD deploys it.",
      "Every change has a commit: who, what and when, and easy to revert."
    ],
    words: [["GitOps", "Git as the source of truth for deployments"], ["Argo CD", "a tool that syncs the cluster with Git"], ["Sync", "make the cluster match Git"], ["Drift", "the cluster differs from Git"]],
    watch: ["Manual `kubectl` fixes disappear on the next sync. Change Git instead."]
  },
  "s10-eks": {
    tldr: "EKS is Kubernetes run by AWS. Same kubectl skills, plus cloud load balancers, and a bill.",
    like: "Like renting a car instead of building one: AWS keeps the engine running, you drive.",
    points: [
      "AWS runs the **control plane** (the brain); you run the worker **nodes**.",
      "`eksctl create cluster` makes a cluster; `kubectl` works the same as before.",
      "A Service of `type: LoadBalancer` creates a real AWS load balancer.",
      "Clusters cost money every hour, even when idle.",
      "`eksctl delete cluster` removes it when you're done practising."
    ],
    words: [["EKS", "Elastic Kubernetes Service (AWS)"], ["Control plane", "the part that makes decisions"], ["Node", "a worker machine that runs Pods"], ["eksctl", "a tool to create EKS clusters"]],
    watch: ["Forgetting to delete a practice cluster is a classic surprise bill."]
  },
  "s9-metrics": {
    tldr: "Metrics are numbers measured over time. Prometheus collects them and PromQL asks questions.",
    like: "Metrics are a car's dashboard: speed, fuel and temperature, checked constantly.",
    points: [
      "Apps show their numbers at a `/metrics` web page.",
      "**Prometheus** **scrapes** (reads) those pages every few seconds and stores them.",
      "A **counter** only goes up (like total requests). A **gauge** goes up and down (like memory).",
      "`rate(counter[5m])` turns a counter into \"per second\" over the last 5 minutes.",
      "Latency **percentiles**: p99 = 99% of requests were faster than this.",
      "`hey` sends lots of test requests so you have something to measure."
    ],
    words: [["Metric", "a number tracked over time"], ["Scrape", "Prometheus reading /metrics"], ["Counter / gauge", "only up / up and down"], ["PromQL", "the query language"], ["p99", "the 99th percentile"]],
    watch: ["Averages hide slow requests; look at p95 or p99."]
  },
  "s9-logs": {
    tldr: "Send all logs to one place (Loki) and search them by field instead of logging into each server.",
    like: "Instead of reading every diary in every house, everyone posts a copy to one library you can search.",
    points: [
      "**Structured logs** are JSON, so each line has fields like `status` and `path`.",
      "**promtail** ships logs to **Loki**, which stores them by **labels** like `service`.",
      "`logcli query '{service=\"web\"}'` finds a service's logs.",
      "`| json | status >= 500` filters to server errors.",
      "One search covers every server, even ones that no longer exist."
    ],
    words: [["Structured log", "a log line with named fields"], ["Loki", "a log store"], ["promtail", "the agent that ships logs"], ["Label", "a tag used to find logs"], ["LogQL", "Loki's query language"]],
    watch: ["Don't use labels with endless values (like user IDs); it makes Loki slow."]
  },
  "s9-alerts": {
    tldr: "Get paged only for problems users can feel, measured against a promise called an SLO.",
    like: "A smoke alarm should ring for fire, not every time you make toast.",
    points: [
      "Alert on **symptoms** users notice (errors, slowness), not on every internal cause.",
      "Prometheus **alert rules** decide when something is wrong; `for: 5m` avoids blips.",
      "**Alertmanager** sends the page, groups alerts, and supports **silences**.",
      "An **SLO** is a target, like \"99.9% of requests succeed\".",
      "The **error budget** is the 0.1% you're allowed to fail. Spending it fast should page someone.",
      "`promtool check rules` checks rule files; `amtool` lists and silences alerts."
    ],
    words: [["Alert", "an automatic warning"], ["Page", "an alert that wakes a person up"], ["SLO", "service level objective, a reliability target"], ["Error budget", "how much failure the SLO allows"], ["Silence", "mute an alert for a while"]],
    watch: ["Too many alerts teach people to ignore them."]
  },
  "s11-disk": {
    tldr: "A full disk breaks everything. Find what's big and clear it safely, without deleting the wrong thing.",
    like: "Before throwing things out of a full cupboard, check which box is actually taking the space.",
    points: [
      "Any incident: check the impact, find what changed, fix the symptom, then the cause.",
      "`df -h` shows which disk is full. `du -h --max-depth=1` finds the big folders.",
      "Logs are the usual culprit.",
      "Deleting a file a program still has open does **not** free space until the program stops.",
      "`lsof +L1` lists such deleted-but-open files.",
      "`truncate -s 0 file` empties a file safely while it's still open.",
      "Then fix the cause: log rotation, so it can't happen again."
    ],
    words: [["df", "disk free"], ["du", "disk usage of folders"], ["lsof", "list open files"], ["Log rotation", "regularly compressing and removing old logs"]],
    watch: ["`rm` on a log that's in use won't give you space back. Use `truncate`."]
  },
  "s11-tls": {
    tldr: "Certificates expire on a known date. Check, renew, and automate renewal so it never happens again.",
    like: "Like a passport: it has an expiry date, and the airport won't care that you forgot.",
    points: [
      "An expired certificate makes browsers block your site with a scary warning.",
      "`openssl s_client ... | openssl x509 -noout -dates` shows the real expiry date.",
      "`certbot certificates` lists certificates; `certbot renew` renews them.",
      "Reload the web server so it uses the new certificate.",
      "Enable the renewal timer (`certbot.timer`) so it happens automatically.",
      "Add a monitor that warns weeks before expiry."
    ],
    words: [["Certificate", "proves a site's identity, with an expiry date"], ["certbot", "a tool that gets free certificates"], ["Timer", "systemd's scheduled job"], ["openssl", "a toolbox for TLS"]],
    watch: ["Renewing without reloading the web server keeps serving the old certificate."]
  },
  "s11-port": {
    tldr: "\"Address already in use\" means another program has the port. Find it and remove it properly.",
    like: "Someone's car is in your parking spot: find whose it is before you tow it.",
    points: [
      "Only one program can listen on a port at a time.",
      "`ss -tlnp` or `lsof -i :8080` shows which program holds it.",
      "It's often an old service left over from before.",
      "Stop it with `systemctl stop`, and `disable` it so it doesn't come back at boot.",
      "Then start your app again."
    ],
    words: [["Port conflict", "two programs want the same port"], ["lsof -i", "show programs using network ports"], ["disable", "don't start at boot"]],
    watch: ["Killing the process alone doesn't help if systemd restarts it; disable the service."]
  },
  "s11-crashloop": {
    tldr: "CrashLoopBackOff means the app keeps crashing on start. Its last words in the logs usually say why.",
    like: "If a car stalls every time you start it, check the dashboard warning before you keep turning the key.",
    points: [
      "Kubernetes restarts a crashing container, waiting longer each time (the **back-off**).",
      "`kubectl logs deploy/x --previous` shows the error from the last crash.",
      "Often it's bad config: a missing or wrong setting in a ConfigMap or Secret.",
      "Fix the config, then `kubectl rollout restart` so Pods pick it up.",
      "Check the app becomes Ready and stays up."
    ],
    words: [["CrashLoopBackOff", "keeps crashing, waits longer between restarts"], ["--previous", "logs from the last crashed run"], ["Root cause", "the real reason, not just the symptom"]],
    watch: ["Restarting over and over without reading the logs fixes nothing."]
  },
  "s11-dns": {
    tldr: "An old DNS record can keep sending users to the wrong server. Compare answers, fix the record, wait out caches.",
    like: "Old business cards with the previous address keep sending visitors to the empty office.",
    points: [
      "Migrations often leave old records behind.",
      "Compare `dig +short name` (your resolver) with `dig @ns1... name` (the real source).",
      "If they differ, it's cache: wait for the TTL, or flush your local cache.",
      "If the source itself is wrong, fix the record at the provider.",
      "Check both the bare domain and `www`."
    ],
    words: [["Stale record", "an old, wrong DNS entry"], ["Authoritative", "the real source of DNS answers"], ["Flush cache", "forget saved answers"]],
    watch: ["Flushing your own cache doesn't flush everyone else's; only the TTL does."]
  },
  "s11-baddeploy": {
    tldr: "A bad hotfix broke production. Restore service first, then find how it got past the checks.",
    like: "Put the fire out first, then work out who left the stove on, and fit a smoke alarm.",
    points: [
      "First question in any outage: **what changed?** Check recent releases.",
      "Roll back to the last good release to restore service fast.",
      "Confirm users are OK again (for example with `curl`).",
      "Then find the gap: did the hotfix skip tests or review?",
      "Close the gap so even urgent fixes go through the checks."
    ],
    words: [["Hotfix", "an urgent fix shipped quickly"], ["Rollback", "back to the last good release"], ["Blameless", "focus on the process, not the person"]],
    watch: ["\"Just this once\" shortcuts are how bad hotfixes reach production."]
  }
};
