/* ===================== ACTS ===================== */
const ACTS = [
  { name: "Act 1 · Foundations", sub: "Linux, networking and Git. The basics every DevOps engineer needs.", icon: "🧱" },
  { name: "Act 2 · Build & Ship", sub: "Run the app, put it in containers, and ship it with pipelines.", icon: "📦" },
  { name: "Act 3 · Cloud & Scale", sub: "Cloud networks, Terraform, Ansible and Kubernetes.", icon: "☁️" },
  { name: "Act 4 · Run It Like a Pro", sub: "Monitoring, alerts, security, disasters, and launch day.", icon: "🚀" }
];
const LEVELS = [];

/* ===================== ACT 1 ===================== */
LEVELS.push(
/* ---------- 1 ---------- */
{
  id: "loop", act: 0, icon: "♾️", color: "#ffd447", title: "Welcome to CatShop", topic: "What DevOps is",
  part: { icon: "🎯", label: "The mission" },
  blurb: "Meet CatShop, your new job, and the big idea behind DevOps.",
  gameName: "Fix the broken DevOps loop, then answer 3 quick questions.", hearts: 3,
  lesson: [
    { pic: pic("🐱", "🛒", "💻"), title: "Your new job!", text: "You're the first <b>DevOps engineer</b> at <b>CatShop</b>, a small online shop for cat toys. Right now the website only runs on Mia's laptop. 😬 Your mission: get CatShop online for the whole world, safely and automatically." },
    { pic: pic("👩‍💻", "+", "👨‍🔧"), title: "Two jobs, one app", text: "<b>Developers (Dev)</b> write the code. <b>Operations (Ops)</b> keep it running on servers. Long ago they worked apart, threw work \"over the wall\", and blamed each other when things broke." },
    { pic: pic("🤝", "🤖", "📦"), title: "DevOps breaks the wall", text: "<b>DevOps</b> means Dev and Ops work as <b>one team</b>. They <b>automate</b> boring jobs and ship <b>small changes often</b>. Small changes = small problems = easy fixes." },
    { pic: pic(tag("Plan"), "→", tag("Code", "b"), "→", tag("Test", "c"), "→", tag("Deploy", "d"), "→", "🔁"), title: "The loop", text: "The work goes round and round: <b>Plan → Code → Build → Test → Release → Deploy → Operate → Monitor</b>, then back to Plan. In this game you'll build tools for every step." },
    { pic: pic("🗺️", "→", "🏁"), title: "Your road", text: "Act 1: the basics (Linux, networks, Git). Act 2: containers and pipelines. Act 3: cloud and Kubernetes. Act 4: running it like a pro. On the last level, you launch CatShop! Each level also has a <b>real-world lab</b> so you can try it on your own computer." }
  ],
  recap: ["DevOps = Dev + Ops as one team, with lots of automation.", "Ship small changes often, so problems are small and easy to fix.", "The loop: Plan, Code, Build, Test, Release, Deploy, Operate, Monitor."],
  lab: [
    { t: "Install the tools you'll use in the labs. On Windows, install WSL first so you get a real Linux terminal:", c: "wsl --install" },
    { t: "Install Git and Docker Desktop (or Docker Engine on Linux). Then check they work:", c: "git --version\ndocker --version" },
    { t: "Make a free account on github.com. That's where your code will live." },
    { t: "Install a code editor like VS Code. You're ready!" }
  ],
  game: api => rounds(api, [
    next => orderGame(api, {
      prompt: "The DevOps loop fell apart! Tap the steps in the right order. What comes first?",
      items: [
        { icon: "🗺️", label: "Plan", desc: "Decide what to build." }, { icon: "⌨️", label: "Code", desc: "Write the code." },
        { icon: "🔨", label: "Build", desc: "Turn code into an app." }, { icon: "🧪", label: "Test", desc: "Check that it works." },
        { icon: "🏷️", label: "Release", desc: "Mark a version as ready." }, { icon: "🚀", label: "Deploy", desc: "Put it on the servers." },
        { icon: "⚙️", label: "Operate", desc: "Keep it running." }, { icon: "📈", label: "Monitor", desc: "Watch how it's doing." }
      ],
      doneSay: "The loop is fixed! After Monitor we go back to Plan with what we learned.", after: "🔁 …and back to Plan, forever!"
    }, next),
    next => quizRound(api, [
      { q: "What is the main idea of DevOps?", options: ["Dev and Ops work as one team and automate work", "Ops does all the work alone", "Write code fast and skip testing", "Buy bigger computers"], why: "One team, lots of automation." },
      { q: "Which is better in DevOps?", options: ["Many small updates, often", "One giant update, once a year"], why: "Small changes are easy to test and easy to fix." },
      { q: "CatShop only runs on Mia's laptop. What's the problem?", options: ["If the laptop is off or breaks, the shop is gone", "Nothing, laptops are perfect servers", "It makes the code faster"], why: "Real apps need real servers, backups, and automation." }
    ], next)
  ])
},
/* ---------- 2 ---------- */
{
  id: "linux", act: 0, icon: "🐧", color: "#3fd6a8", title: "Terminal Town", topic: "Linux command line",
  part: { icon: "🐧", label: "Terminal skills" },
  blurb: "Servers don't have a mouse. Learn to move around by typing commands.",
  gameName: "Type real commands into a pretend terminal to finish 8 missions.", hearts: 6,
  lesson: [
    { pic: pic("🖥️", "⌨️", "🐧"), title: "Servers speak Linux", text: "Almost every server runs <b>Linux</b>. No windows, no mouse. You type <b>commands</b> into a <b>terminal</b> (also called a shell)." },
    { pic: pic("🏠", "→", "🚪", "→", "📁"), title: "Folders are rooms", text: "<code>pwd</code> shows which folder (room) you're in. <code>ls</code> lists what's there. <code>cd</code> walks into another folder. <code>cd ..</code> goes back one step." },
    { pic: pic("📂", "📄", "🔎"), title: "Make, read, find", text: "<code>mkdir</code> makes a folder. <code>touch</code> makes an empty file. <code>cat</code> shows a file. <code>grep</code> finds a word inside a file. <code>cp</code> copies, <code>mv</code> moves, and <code>rm</code> deletes forever!" },
    { pic: pic("📝", "⌨️", "💾"), title: "Editing files", text: "Servers have no Notepad. Use <code>nano file.txt</code>: type, then <b>Ctrl+O</b> to save and <b>Ctrl+X</b> to exit. You'll also meet <b>vim</b>: press <code>i</code> to type, <b>Esc</b> to stop, then <code>:wq</code> to save and quit." },
    { pic: pic("🔒", "→", "🔓"), title: "Running scripts", text: "Files have permissions. <code>chmod +x</code> lets a file run like a program. Then you start it with <code>./file</code>." }
  ],
  recap: ["pwd = where am I? ls = what's here? cd = go there.", "mkdir makes folders. cat reads files. grep finds words.", "chmod +x lets a script run, and ./script runs it.", "Edit files on a server with nano (Ctrl+O save, Ctrl+X exit) or vim (i, Esc, :wq)."],
  lab: [
    { t: "Open a terminal (or WSL) and look around:", c: "pwd\nls -la\ncd ~\nmkdir catshop && cd catshop" },
    { t: "Make a file, write into it, and read it:", c: "echo \"Hello CatShop\" > hello.txt\ncat hello.txt\ncp hello.txt copy.txt\nls" },
    { t: "Find words in files. Try it on a system log:", c: "grep Hello hello.txt\ngrep -i error /var/log/syslog | tail -5" },
    { t: "Stuck? Every command has a manual. Press q to quit:", c: "man ls" }
  ],
  game: api => terminalGame(api, () => api.win())
},
/* ---------- 3 ---------- */
{
  id: "linux2", act: 0, icon: "🦸", color: "#9be58b", title: "Server Powers", topic: "Linux admin: packages, services, users, permissions",
  part: { icon: "🖥️", label: "Server admin" },
  blurb: "Install software, start services, check processes and disk, and handle permissions.",
  gameName: "Set up a real web server by typing 9 admin commands, then crack the permission code.", hearts: 6,
  lesson: [
    { pic: pic("👑", "→", tag("sudo")), title: "sudo = boss mode", text: "Some commands change the whole server. They need admin power. Put <code>sudo</code> in front to run a command as the boss user (<b>root</b>)." },
    { pic: pic("📦", "→", "🖥️"), title: "Installing software", text: "Ubuntu servers install apps with <b>apt</b>. First update the list: <code>sudo apt update</code>. Then install: <code>sudo apt install nginx</code>." },
    { pic: pic("⚙️", "🔁", "🟢"), title: "Services", text: "A <b>service</b> is a program that runs in the background all the time, like a web server. <code>systemctl start</code> starts it. <code>systemctl enable</code> makes it start every time the server boots. <code>systemctl status</code> checks on it." },
    { pic: pic("🏃", "🏃", "📊"), title: "Processes & resources", text: "Every running program is a <b>process</b>. <code>ps aux</code> lists them, <code>top</code> shows them live, and <code>kill</code> stops one. <code>df -h</code> shows disk space, and <code>free -h</code> shows memory." },
    { pic: pic(tag("r=4"), tag("w=2", "b"), tag("x=1", "c")), title: "Permission numbers", text: "Each file has 3 groups: <b>owner</b>, <b>group</b>, <b>everyone</b>. Read=4, Write=2, Run(x)=1. Add them up! <code>755</code> = owner can do all (7), others can read+run (5). <code>644</code> = owner reads+writes, others only read. <code>600</code> = only the owner." }
  ],
  recap: ["sudo runs as admin. apt installs software.", "systemctl start/enable/status controls services. journalctl shows their logs.", "ps/top = processes. df -h = disk. free -h = memory.", "Permissions: r=4, w=2, x=1. 755 for scripts, 644 for files, 600 for secrets."],
  lab: [
    { t: "On Ubuntu (a VM, WSL, or a cloud server), install and start a web server:", c: "sudo apt update\nsudo apt install -y nginx\nsudo systemctl enable --now nginx\nsystemctl status nginx" },
    { t: "Check that it answers, then look at its logs:", c: "curl -I http://localhost\nsudo journalctl -u nginx --since today\nsudo tail -f /var/log/nginx/access.log" },
    { t: "Check the health of the machine:", c: "df -h\nfree -h\ntop        # press q to quit" },
    { t: "Practise permissions:", c: "touch deploy.sh\nchmod 755 deploy.sh\nls -l deploy.sh\nchmod 600 secret.txt   # only you can read it" },
    { t: "Make a separate user for deployments (never deploy as root):", c: "sudo adduser deploy\nsudo usermod -aG sudo deploy" }
  ],
  game: api => rounds(api, [
    next => shellGame(api, {
      title: "root@catshop-server", prompt: "pip@catshop-server:~$",
      intro: "CatShop got its first server! Let's install a web server on it. Do the missions in order.",
      welcome: "Connected to catshop-server (Ubuntu 24.04 LTS)",
      missions: [
        { task: "Update the list of available software.", hint: "sudo apt update", accept: [/^sudo apt(-get)? update$/], out: "Hit:1 http://archive.ubuntu.com/ubuntu noble InRelease\nReading package lists... Done", why: "<code>apt update</code> refreshes the shopping list of software. Always do it first.", tip: "Software commands need sudo. Try <code>sudo apt update</code>." },
        { task: "Install the <b>nginx</b> web server.", hint: "sudo apt install nginx", accept: [/^sudo apt(-get)? install( -y)? nginx( -y)?$/], out: "Setting up nginx (1.24.0) ...\nDone.", why: "Installed! <code>-y</code> would answer 'yes' automatically.", tip: "Use apt install with sudo." },
        { task: "Start the nginx service.", hint: "sudo systemctl start nginx", accept: [/^sudo systemctl start nginx(\.service)?$/], out: "", why: "nginx is running in the background now.", tip: "Services are controlled with <code>systemctl</code>." },
        { task: "Make nginx start by itself when the server reboots.", hint: "sudo systemctl enable nginx", accept: [/^sudo systemctl enable nginx(\.service)?$/], out: "Created symlink /etc/systemd/system/multi-user.target.wants/nginx.service", why: "Now a reboot won't take CatShop down.", tip: "The word is <b>enable</b>." },
        { task: "Check that nginx is healthy.", hint: "systemctl status nginx", accept: [/^(sudo )?systemctl status nginx(\.service)?$/], out: "● nginx.service - A high performance web server\n   Active: active (running) since Mon 10:02:11 UTC", why: "<b>active (running)</b> means all good!", tip: "Ask systemctl for the <b>status</b>." },
        { task: "See the last log lines of the nginx service.", hint: "sudo journalctl -u nginx", accept: [/^(sudo )?journalctl -u nginx( -n \d+| --since today| -f)?$/], out: "Started nginx.service - A high performance web server.", why: "<code>journalctl -u NAME</code> shows a service's logs.", tip: "Service logs live in <code>journalctl</code>." },
        { task: "List all running processes.", hint: "ps aux", accept: ["ps aux", "ps -ef", "top", "htop"], out: "USER   PID  %CPU %MEM COMMAND\nroot     1   0.0  0.1 /sbin/init\nroot   812   0.0  0.2 nginx: master process\nwww    813   0.0  0.1 nginx: worker process", why: "You can see nginx's processes. <code>top</code> shows the same thing live.", tip: "Try <code>ps aux</code>." },
        { task: "Check how much disk space is free (human-readable).", hint: "df -h", accept: ["df -h", "df -H"], out: "Filesystem  Size  Used Avail Use% Mounted on\n/dev/sda1    25G  4.1G   21G  17% /", why: "17% used. Plenty of room! <code>-h</code> means human-readable (GB, not bytes).", tip: "Disk free = <code>df</code>." },
        { task: "Make <b>deploy.sh</b> runnable by everyone, but only writable by you (7-5-5).", hint: "chmod 755 deploy.sh", accept: [/^(sudo )?chmod 755 deploy\.sh$/], out: "", why: "755: owner rwx (7), group r-x (5), everyone r-x (5).", tip: "Use the number 755." }
      ],
      doneSay: "nginx is installed, running, and starts on boot. You're a real sysadmin now! 🦸"
    }, next),
    next => binGame(api, {
      prompt: "Pick the right permission number for each file. Remember: r=4, w=2, x=1, and 3 digits = owner, group, everyone.",
      bins: [{ id: "755", icon: "🏃", label: "755", sub: "rwx r-x r-x" }, { id: "644", icon: "📄", label: "644", sub: "rw- r-- r--" }, { id: "600", icon: "🔑", label: "600", sub: "rw- --- ---" }, { id: "777", icon: "💣", label: "777", sub: "everyone can do everything" }],
      items: [
        { icon: "📜", label: "deploy.sh: a script everyone may run, only you may edit", bin: "755", why: "Scripts that run = 755.", hint: "It needs the x (run) bit for everyone." },
        { icon: "🌐", label: "index.html: everyone reads it, only you edit it", bin: "644", why: "Normal files = 644.", hint: "No one needs to run an HTML file." },
        { icon: "🔑", label: "id_ed25519: your private SSH key", bin: "600", why: "Private keys = 600. SSH even refuses keys that others can read!", hint: "Only YOU should read a private key." },
        { icon: "⚠️", label: "Which number should you almost NEVER use?", bin: "777", why: "777 lets anyone change or run the file. Dangerous!", hint: "The one where everyone can do everything." },
        { icon: "🗝️", label: ".env file with database passwords", bin: "600", why: "Secrets = owner only.", hint: "Passwords are secret." }
      ],
      doneSay: "You cracked the permission code! 🔓"
    }, next)
  ])
},
/* ---------- 4 ---------- */
{
  id: "bash", act: 0, icon: "📜", color: "#ffe066", title: "Script Factory", topic: "Bash scripting & cron",
  part: { icon: "📜", label: "Automation scripts" },
  blurb: "Write little programs that do boring jobs for you, even while you sleep.",
  gameName: "Complete a real backup script, then answer questions about cron and exit codes.", hearts: 4,
  lesson: [
    { pic: pic("😴", "🤖", "📜"), title: "Let the computer do it", text: "If you do something twice, write a <b>script</b>. A Bash script is a file full of terminal commands that run one after another." },
    { pic: pic(tag("#!/bin/bash")), title: "The first line", text: "Every script starts with <code>#!/bin/bash</code> (the \"shebang\"). It tells Linux which program should run the file." },
    { pic: pic(tag("NAME=catshop"), "→", tag("$NAME", "b")), title: "Variables", text: "Save a value with <code>NAME=catshop</code> (no spaces around =). Use it with <code>$NAME</code>. You can also save a command's output: <code>TODAY=$(date +%F)</code>." },
    { pic: pic("❓", "🔁"), title: "If and loops", text: "<code>if [ -f file ]; then … fi</code> checks if a file exists. <code>for x in a b c; do … done</code> repeats work. Each command returns an <b>exit code</b>: <code>0</code> = success, anything else = failure. <code>$?</code> holds the last one." },
    { pic: pic("⏰", "→", "📜"), title: "cron: scripts on a schedule", text: "<b>cron</b> runs scripts at set times. <code>crontab -e</code> edits the schedule. <code>0 2 * * *</code> means \"at 2:00 every day\". The 5 fields: minute, hour, day, month, weekday." }
  ],
  recap: ["Scripts start with #!/bin/bash and need chmod +x.", "VAR=value saves; $VAR reads. $(cmd) saves a command's output.", "Exit code 0 = success. set -e stops a script on the first error.", "cron runs scripts on a schedule: minute hour day month weekday."],
  lab: [
    { t: "Write your first script:", c: "cat > backup.sh <<'EOF'\n#!/bin/bash\nset -e\nTODAY=$(date +%F)\nmkdir -p ~/backups\ntar -czf ~/backups/catshop-$TODAY.tar.gz ~/catshop\necho \"Backup done: $TODAY\"\nEOF\nchmod +x backup.sh\n./backup.sh" },
    { t: "Check the exit code of the last command:", c: "ls /nope; echo $?\nls ~; echo $?" },
    { t: "Run it every night at 2 AM with cron:", c: "crontab -e\n# add this line:\n0 2 * * * /home/you/backup.sh >> /home/you/backup.log 2>&1" },
    { t: "Tip: crontab.guru explains any cron schedule in plain English." }
  ],
  game: api => rounds(api, [
    next => fillGame(api, {
      file: "backup.sh", prompt: "CatShop needs a nightly backup script. Fill in the blanks! Tap a numbered box, then pick a value.",
      code: "⟦0⟧\nset -e                     # stop on the first error\n\nAPP=catshop\nTODAY=⟦1⟧\nDEST=/backups/⟦2⟧-$TODAY.tar.gz\n\nif [ ⟦3⟧ /var/www/catshop ]; then\n  tar -czf $DEST /var/www/catshop\n  echo \"Saved $DEST\"\nelse\n  echo \"App folder missing!\"\n  exit ⟦4⟧\nfi\n\nfor OLD in $(ls -t /backups/*.tar.gz | tail -n +8); do\n  ⟦5⟧ $OLD                  # keep only 7 backups\ndone",
      blanks: [
        { options: ["#!/bin/bash", "#bash please", "<script>", "#!/bin/python"], why: "The shebang says: run me with Bash.", hint: "The special first line that starts with #!" },
        { options: ["$(date +%F)", "date", "\"today\"", "$date"], why: "$( ) runs a command and saves its output, e.g. 2026-11-24.", hint: "You need to RUN the date command and keep its output." },
        { options: ["$APP", "APP", "{app}", "%APP%"], why: "$APP reads the variable's value: catshop.", hint: "Reading a variable needs a $ in front." },
        { options: ["-d", "-x", "-z", "-v"], why: "-d checks that a folder (directory) exists. -f checks for a file.", hint: "d for directory." },
        { options: ["1", "0", "yes", "ok"], why: "A non-zero exit code tells cron (and you) that something failed.", hint: "0 means success. We failed!" },
        { options: ["rm", "cat", "mkdir", "echo"], why: "Old backups get deleted so the disk doesn't fill up.", hint: "We want to delete old files." }
      ],
      doneSay: "A real backup script! It saves, checks, fails loudly, and cleans up."
    }, next),
    next => quizRound(api, [
      { q: "A cron line says  0 2 * * *  /backup.sh. When does it run?", options: ["Every day at 2:00 AM", "Every 2 minutes", "On the 2nd of each month", "Twice a day"], why: "Minute 0, hour 2, every day, every month, every weekday.", hint: "The fields are: minute, hour, day, month, weekday." },
      { q: "A command ends with exit code 0. What does that mean?", options: ["It worked", "It failed", "It's still running", "Zero files were found"], why: "0 = success. Anything else = some kind of failure." },
      { q: "Why add  set -e  at the top of a script?", options: ["Stop the script as soon as a command fails", "Make the script run faster", "Turn on colours", "Run it as admin"], why: "Without it, a script keeps going after errors and can make a mess." },
      { q: "How do you run backup.sh from the current folder?", options: ["./backup.sh", "run backup.sh", "open backup.sh", "backup"], why: "./ means \"the file right here\". It needs chmod +x first." }
    ], next)
  ])
},
/* ---------- 5 ---------- */
{
  id: "net", act: 0, icon: "📮", color: "#8fdcff", title: "Packet Post Office", topic: "Networking: IP, DNS, ports, HTTP",
  part: { icon: "🌐", label: "Domain & DNS" },
  blurb: "Learn how computers find each other, and what websites say back.",
  gameName: "Deliver letters with DNS, pick the right port, and read HTTP status codes.", hearts: 5,
  lesson: [
    { pic: pic("💻", "✉️", "→", "🏠"), title: "Packets are letters", text: "Computers talk by sending tiny <b>packets</b> of data, like letters. <b>TCP</b> makes sure every letter arrives, in order (web pages, SSH). <b>UDP</b> is faster but doesn't check (video calls, games, DNS)." },
    { pic: pic(tag("10.0.0.5"), "🏠"), title: "IP address = house address", text: "Every computer has an <b>IP address</b>, like <code>10.0.0.5</code>. <b>Public IPs</b> can be reached from the internet. <b>Private IPs</b> (10.x, 192.168.x) only work inside a network." },
    { pic: pic(tag("catshop.com", "b"), "→", "📒", "→", tag("10.0.0.5")), title: "DNS = the phone book", text: "<b>DNS</b> turns names like catshop.com into IP addresses. An <b>A record</b> points a name to an IP. A <b>CNAME</b> points a name to another name. You buy the name from a <b>domain registrar</b>." },
    { pic: pic("🏢", "🚪", "🚪", "🚪"), title: "Ports = doors", text: "One server runs many apps. Each listens at a <b>port</b>: <b>22</b> SSH, <b>80</b> HTTP, <b>443</b> HTTPS 🔒, <b>5432</b> PostgreSQL, <b>3306</b> MySQL, <b>6379</b> Redis." },
    { pic: pic(tag("200 OK", "d"), tag("404", "c"), tag("500")), title: "HTTP status codes", text: "Web servers answer with a number. <b>2xx</b> = OK. <b>3xx</b> = go somewhere else (redirect). <b>4xx</b> = YOU asked wrong (404 not found, 401 log in first, 403 not allowed). <b>5xx</b> = the SERVER broke (500 error, 502 bad gateway, 503 unavailable)." }
  ],
  recap: ["IP = address. DNS turns names into IPs (A record → IP).", "Ports: 22 SSH, 80 HTTP, 443 HTTPS, 5432 Postgres.", "2xx OK, 3xx redirect, 4xx client mistake, 5xx server broke."],
  lab: [
    { t: "Look up a domain's IP address with DNS:", c: "nslookup github.com\ndig +short github.com" },
    { t: "Check that a server answers, and see the HTTP status code:", c: "ping -c 3 github.com\ncurl -I https://github.com" },
    { t: "See which ports are open and listening on your machine:", c: "sudo ss -tulpn" },
    { t: "Find your own IP addresses:", c: "ip addr        # private IP\ncurl ifconfig.me   # public IP" }
  ],
  game: api => rounds(api, [
    next => binGame(api, {
      prompt: "Look up each name in the DNS phone book, then deliver the letter to the right house!",
      aside: `<h4>📒 DNS phone book</h4><div class="phonebook"><div><span>catshop.com</span><b>10.0.0.5</b></div><div><span>api.catshop.com</span><b>10.0.0.9</b></div><div><span>bank.net</span><b>10.0.0.2</b></div><div><span>games.dev</span><b>10.0.0.7</b></div></div>`,
      bins: [{ id: "2", icon: "🏠", label: "10.0.0.2" }, { id: "5", icon: "🏡", label: "10.0.0.5" }, { id: "7", icon: "🏘️", label: "10.0.0.7" }, { id: "9", icon: "🛖", label: "10.0.0.9" }],
      items: [
        { icon: "✉️", label: "To: api.catshop.com", bin: "9", why: "Subdomains like api. get their own DNS records.", hint: "Check the phone book for api.catshop.com." },
        { icon: "✉️", label: "To: catshop.com", bin: "5", why: "catshop.com → 10.0.0.5. Delivered!", hint: "Check the phone book." },
        { icon: "✉️", label: "To: bank.net", bin: "2", why: "bank.net is 10.0.0.2.", hint: "Check the phone book." },
        { icon: "✉️", label: "To: games.dev", bin: "7", why: "games.dev is 10.0.0.7.", hint: "Check the phone book." }
      ], doneSay: "Every letter delivered! You did DNS by hand."
    }, next),
    next => binGame(api, {
      prompt: "Now deliver each packet to the right door (port) on the CatShop server.",
      bins: [{ id: "22", icon: "🔧", label: "Port 22", sub: "SSH · admin login" }, { id: "80", icon: "🌐", label: "Port 80", sub: "HTTP · plain web" }, { id: "443", icon: "🔒", label: "Port 443", sub: "HTTPS · safe web" }, { id: "5432", icon: "🗄️", label: "Port 5432", sub: "PostgreSQL database" }],
      items: [
        { icon: "💳", label: "A customer pays on https://catshop.com", bin: "443", why: "Money always goes over HTTPS.", hint: "Look at the start of the link: https." },
        { icon: "🧑‍🔧", label: "You log in from your laptop to fix the server", bin: "22", why: "SSH on port 22 is the admin's door.", hint: "Remote login = SSH." },
        { icon: "📰", label: "Someone opens http://catshop.com (no s)", bin: "80", why: "http uses port 80. We'll redirect it to https later!", hint: "http without the s." },
        { icon: "🧾", label: "The CatShop app asks for a list of orders", bin: "5432", why: "The app talks to Postgres on 5432.", hint: "Orders are stored in the database." }
      ], doneSay: "All packets at the right doors!"
    }, next),
    next => binGame(api, {
      prompt: "The server answered with a status code. What kind of answer is it?",
      bins: [{ id: "ok", icon: "✅", label: "2xx · Success" }, { id: "redir", icon: "↪️", label: "3xx · Redirect" }, { id: "you", icon: "🙋", label: "4xx · Your mistake" }, { id: "srv", icon: "💥", label: "5xx · Server broke" }],
      items: [
        { icon: "📄", label: "200 OK", bin: "ok", why: "200 = here's your page!", hint: "2-something." },
        { icon: "🔎", label: "404 Not Found", bin: "you", why: "You asked for a page that doesn't exist.", hint: "4-something." },
        { icon: "🔥", label: "500 Internal Server Error", bin: "srv", why: "The app crashed. Check the server logs!", hint: "5-something." },
        { icon: "↪️", label: "301 Moved Permanently (http → https)", bin: "redir", why: "Redirects send you to the new address.", hint: "3-something." },
        { icon: "🚪", label: "502 Bad Gateway", bin: "srv", why: "The proxy (like nginx) couldn't reach the app behind it. Is the app running?", hint: "5-something." },
        { icon: "🔐", label: "401 Unauthorized", bin: "you", why: "Log in first!", hint: "4-something." }
      ], doneSay: "You can read server answers like a pro."
    }, next)
  ])
},
/* ---------- 6 ---------- */
{
  id: "ssh", act: 0, icon: "🔐", color: "#ffb36b", title: "The Gatekeeper", topic: "SSH keys, firewalls, reverse proxy, HTTPS",
  part: { icon: "🔐", label: "Safe server access" },
  blurb: "Log in safely, lock the doors, and put a smart doorman in front of your app.",
  gameName: "Set up SSH keys and a firewall, then write a real nginx config.", hearts: 5,
  lesson: [
    { pic: pic("🔑", "+", "🔒"), title: "SSH keys", text: "Passwords can be guessed. <b>SSH keys</b> come in pairs: a <b>private key</b> 🔑 (stays on your laptop, never share it!) and a <b>public key</b> 🔒 (goes on the server). Only your private key can open that lock." },
    { pic: pic("🧱", "🚪", "🚫"), title: "Firewall", text: "A <b>firewall</b> blocks every door except the ones you allow. On Ubuntu, <b>ufw</b> is the easy firewall. Open only 22 (SSH), 80 and 443 (web). Keep databases closed to the internet!" },
    { pic: pic("👥", "→", "🤵", "→", "🐱"), title: "Reverse proxy", text: "Your app runs on a port like 3000. A <b>reverse proxy</b> (nginx, Caddy, Traefik) stands at the front door on 80/443 and passes visitors to the app. It can also handle HTTPS, serve files, and spread load." },
    { pic: pic("📜", "🔒", "✅"), title: "HTTPS certificates", text: "HTTPS needs a <b>TLS certificate</b> that proves you own the domain. <b>Let's Encrypt</b> gives free ones. <code>certbot</code> (for nginx) or <b>Caddy</b> get and renew them automatically." },
    { pic: pic("👥", "→", "⚖️", "→", "🖥️", "🖥️"), title: "Load balancer", text: "When one server isn't enough, a <b>load balancer</b> spreads visitors across many servers. If one dies, it sends traffic to the healthy ones." }
  ],
  recap: ["Private key stays secret on your laptop. Public key goes on the server.", "Firewall: allow only 22, 80, 443. Never expose the database.", "A reverse proxy (nginx) forwards 80/443 to your app's port.", "Let's Encrypt + certbot/Caddy = free, auto-renewing HTTPS."],
  lab: [
    { t: "Make an SSH key pair on your laptop (press Enter to accept defaults):", c: "ssh-keygen -t ed25519 -C \"you@example.com\"\ncat ~/.ssh/id_ed25519.pub   # this PUBLIC part is safe to share" },
    { t: "Copy it to a server, then log in without a password:", c: "ssh-copy-id deploy@YOUR_SERVER_IP\nssh deploy@YOUR_SERVER_IP" },
    { t: "Turn on the firewall (allow SSH FIRST, or you'll lock yourself out!):", c: "sudo ufw allow OpenSSH\nsudo ufw allow 80\nsudo ufw allow 443\nsudo ufw enable\nsudo ufw status" },
    { t: "Put nginx in front of an app on port 3000. Save this as /etc/nginx/sites-available/catshop, then link it:", c: "server {\n    listen 80;\n    server_name catshop.com;\n    location / {\n        proxy_pass http://127.0.0.1:3000;\n        proxy_set_header Host $host;\n    }\n}" },
    { t: "Enable it, test it, and add free HTTPS:", c: "sudo ln -s /etc/nginx/sites-available/catshop /etc/nginx/sites-enabled/\nsudo nginx -t && sudo systemctl reload nginx\nsudo apt install -y certbot python3-certbot-nginx\nsudo certbot --nginx -d catshop.com" }
  ],
  game: api => rounds(api, [
    next => shellGame(api, {
      title: "you@laptop", prompt: "you@laptop:~$", intro: "Let's set up a safe way into the CatShop server, and lock its doors.",
      welcome: "Your laptop terminal. The CatShop server is at 203.0.113.10",
      missions: [
        { task: "Make a new SSH key pair (type ed25519).", hint: "ssh-keygen -t ed25519", accept: [/^ssh-keygen -t ed25519( -C .+)?$/], out: "Generating public/private ed25519 key pair.\nYour identification has been saved in ~/.ssh/id_ed25519\nYour public key has been saved in ~/.ssh/id_ed25519.pub", why: "Two files: <b>id_ed25519</b> (private, secret!) and <b>id_ed25519.pub</b> (public).", tip: "Use <code>ssh-keygen</code> with <code>-t ed25519</code>." },
        { task: "Copy your <b>public</b> key to the server for user <b>deploy</b>.", hint: "ssh-copy-id deploy@203.0.113.10", accept: ["ssh-copy-id deploy@203.0.113.10"], out: "Number of key(s) added: 1\nNow try logging in with: ssh deploy@203.0.113.10", why: "Your public key is now in the server's ~/.ssh/authorized_keys.", tip: "There's a command made just for this: <code>ssh-copy-id</code>." },
        { task: "Log in to the server as deploy.", hint: "ssh deploy@203.0.113.10", accept: ["ssh deploy@203.0.113.10"], out: "Welcome to Ubuntu 24.04 LTS\nNo password needed — logged in with your key 🔑", prompt: "deploy@catshop-server:~$", why: "In with your key, no password! You're on the server now.", tip: "Use <code>ssh user@ip</code>." },
        { task: "Allow SSH through the firewall (do this FIRST!).", hint: "sudo ufw allow 22", accept: [/^sudo ufw allow (22|ssh|openssh|OpenSSH)(\/tcp)?$/], out: "Rule added", why: "Always allow SSH before turning the firewall on, or you lock yourself out!", tip: "Use <code>sudo ufw allow</code> with the SSH port." },
        { task: "Allow HTTPS (port 443).", hint: "sudo ufw allow 443", accept: [/^sudo ufw allow (443|https)(\/tcp)?$/], out: "Rule added", why: "Port 443 is open for safe web traffic.", tip: "HTTPS is port 443." },
        { task: "Turn the firewall on.", hint: "sudo ufw enable", accept: ["sudo ufw enable"], out: "Firewall is active and enabled on system startup", why: "Every other door is now closed. Databases are safe from the internet.", tip: "The word is <b>enable</b>." },
        { task: "Check the app answers on port 3000 from inside the server.", hint: "curl http://localhost:3000", accept: [/^curl (-I |-i )?(http:\/\/)?(localhost|127\.0\.0\.1):3000\/?$/], out: "<h1>🐱 Welcome to CatShop</h1>", why: "The app works inside. Now we need nginx to bring visitors to it.", tip: "Use <code>curl</code> to visit a URL from the terminal." }
      ], doneSay: "Key login, firewall on, app answering. Next: the doorman (nginx)!"
    }, next),
    next => fillGame(api, {
      file: "/etc/nginx/sites-available/catshop", prompt: "Write the nginx config. It should listen on the web port, answer for catshop.com, and pass visitors to the app on port 3000.",
      code: "server {\n    listen ⟦0⟧;\n    server_name ⟦1⟧;\n\n    location / {\n        proxy_pass ⟦2⟧;\n        proxy_set_header Host $host;\n        proxy_set_header X-Real-IP $remote_addr;\n    }\n}\n\n# then test the config before reloading:\n# sudo ⟦3⟧ && sudo systemctl reload nginx",
      blanks: [
        { options: ["80", "3000", "22", "5432"], why: "nginx listens on the public web port. certbot adds 443 later.", hint: "Visitors arrive on the normal HTTP port." },
        { options: ["catshop.com", "localhost", "0.0.0.0", "nginx"], why: "Which domain this block answers for.", hint: "Your domain name." },
        { options: ["http://127.0.0.1:3000", "http://catshop.com", "https://google.com", "port 3000"], why: "Forward every request to the app running locally on 3000.", hint: "Where is the app running?" },
        { options: ["nginx -t", "nginx --yolo", "rm nginx.conf", "ufw enable"], why: "nginx -t checks the config for mistakes before you reload.", hint: "Always TEST the config first." }
      ], doneSay: "Your reverse proxy is ready! Visitors on catshop.com reach the app."
    }, next),
    next => quizRound(api, [
      { q: "Which SSH key do you put on the server?", options: ["The public key (.pub)", "The private key", "Both keys", "Your password"], why: "Public goes out. Private NEVER leaves your laptop." },
      { q: "How do you get free HTTPS for catshop.com?", options: ["Let's Encrypt, with certbot or Caddy", "Buy a faster server", "Open port 22", "Write https in the code"], why: "Free certificates that renew themselves." },
      { q: "nginx says 502 Bad Gateway. What's the most likely problem?", options: ["The app behind nginx isn't running", "Your domain expired", "The user typed a wrong URL", "The firewall is off"], why: "502 = the proxy can't reach the app. Check the app's logs and status." }
    ], next)
  ])
},
/* ---------- 7 ---------- */
{
  id: "git", act: 0, icon: "🌳", color: "#ff7a6b", title: "Git Time Machine", topic: "Git basics",
  part: { icon: "🌳", label: "Code in Git" },
  blurb: "Save every version of CatShop's code, try ideas on branches, and share on GitHub.",
  gameName: "Pick the right Git command for 10 situations and watch the history grow.", hearts: 4,
  lesson: [
    { pic: pic("⏳", "💾", "🔙"), title: "A time machine for code", text: "<b>Git</b> remembers every saved version of your project. Broke something? Jump back to when it worked. <b>Everything</b> in DevOps starts with code in Git." },
    { pic: pic("📸", "→", "🟢", "→", "🟢", "→", "🟢"), title: "Commits are photos", text: "A save is a <b>commit</b>: a photo of the whole project, with a message like <i>\"Add cart page\"</i>. Each has a unique ID (a hash) like <code>a1f3c9d</code>." },
    { pic: pic("📄", "→", "📦", "→", "📸"), title: "Add, then commit", text: "<code>git status</code> shows what changed. <code>git add</code> puts changes in the box (the <b>staging area</b>). <code>git commit</code> takes the photo." },
    { pic: pic("🌳", "🌿", "🔀"), title: "Branches", text: "A <b>branch</b> is a safe line of work for a new idea. <b>main</b> stays clean. When the idea works, you <b>merge</b> it back." },
    { pic: pic("💻", "↔", "☁️", "↔", "💻"), title: "Remotes", text: "GitHub/GitLab keep a <b>remote</b> copy. <code>git push</code> uploads your commits. <code>git pull</code> downloads your team's. <code>git clone</code> copies a whole repo to a new computer." }
  ],
  recap: ["init/clone to start. status to look. add + commit to save.", "Branches keep main safe. switch moves between them. merge joins them.", "push uploads, pull downloads, log shows history."],
  lab: [
    { t: "Tell Git who you are (once per computer):", c: "git config --global user.name \"Your Name\"\ngit config --global user.email \"you@example.com\"" },
    { t: "Make a repo and your first commit:", c: "mkdir catshop && cd catshop\ngit init\necho \"# CatShop\" > README.md\ngit add README.md\ngit commit -m \"First commit\"\ngit log --oneline" },
    { t: "Try a branch:", c: "git switch -c new-idea\necho \"idea\" >> README.md\ngit commit -am \"Try an idea\"\ngit switch main\ngit merge new-idea" },
    { t: "Make an empty repo on GitHub, then connect and push:", c: "git remote add origin git@github.com:YOU/catshop.git\ngit push -u origin main" }
  ],
  game: api => gitGame(api, () => api.win())
},
/* ---------- 8 ---------- */
{
  id: "gitteam", act: 0, icon: "🤝", color: "#ffa3d4", title: "Team Git", topic: "Pull requests, code review, conflicts, .gitignore, versions",
  part: { icon: "🤝", label: "Team workflow" },
  blurb: "Work with a team: pull requests, reviews, merge conflicts and version numbers.",
  gameName: "Sort .gitignore, follow the GitHub flow, fix a merge conflict, and pick version numbers.", hearts: 5,
  lesson: [
    { pic: pic("🙈", "📄"), title: ".gitignore", text: "Some files must <b>never</b> go into Git: secrets (<code>.env</code>), downloaded libraries (<code>node_modules/</code>), build output, and logs. List them in a <b>.gitignore</b> file and Git ignores them." },
    { pic: pic("🌿", "→", "📬", "→", "👀", "→", "🔀"), title: "Pull requests", text: "In a team, you don't push straight to main. You push a branch and open a <b>pull request (PR)</b>. Teammates <b>review</b> the code, the CI robot runs tests, and only then is it merged." },
    { pic: pic("👩‍💻", "⚔️", "👨‍💻"), title: "Merge conflicts", text: "If two people change the <b>same line</b>, Git can't choose. It marks a <b>conflict</b> with <code>&lt;&lt;&lt;&lt;&lt;&lt;&lt;</code>, <code>=======</code>, <code>&gt;&gt;&gt;&gt;&gt;&gt;&gt;</code>. You pick the right version, delete the markers, and commit." },
    { pic: pic(tag("v1.4.2"), "→", tag("MAJOR.MINOR.PATCH", "b")), title: "Version numbers (SemVer)", text: "Releases get versions like <b>1.4.2</b>. <b>PATCH</b> (last number) = bug fix. <b>MINOR</b> = new feature that doesn't break anything. <b>MAJOR</b> = a breaking change. Mark releases with <b>git tags</b>." }
  ],
  recap: [".gitignore keeps secrets, node_modules, builds and logs out of Git.", "GitHub flow: branch → commit → push → PR → review + CI → merge.", "Conflicts: choose the right code, remove the markers, commit.", "SemVer: MAJOR.MINOR.PATCH. Tag releases with git tag."],
  lab: [
    { t: "Create a .gitignore for a Node app:", c: "cat > .gitignore <<'EOF'\nnode_modules/\n.env\ndist/\n*.log\nEOF\ngit add .gitignore && git commit -m \"Add gitignore\"" },
    { t: "The GitHub flow from the terminal:", c: "git switch -c fix-cart\n# ...edit files...\ngit commit -am \"Fix cart total\"\ngit push -u origin fix-cart\n# then open a Pull Request on github.com" },
    { t: "If git pull says CONFLICT: open the file, fix it, then:", c: "git status\ngit add the-file.js\ngit commit" },
    { t: "Tag a release:", c: "git tag v1.0.0\ngit push origin v1.0.0" }
  ],
  game: api => rounds(api, [
    next => binGame(api, {
      prompt: "Should each file go into Git, or into .gitignore?",
      bins: [{ id: "git", icon: "🌳", label: "Commit it" }, { id: "ign", icon: "🙈", label: ".gitignore" }],
      items: [
        { icon: "🧩", label: "src/app.js (the app code)", bin: "git", why: "Code always goes in Git.", hint: "This is your actual code." },
        { icon: "🔑", label: ".env (with the database password)", bin: "ign", why: "Secrets NEVER go in Git.", hint: "It has a password in it!" },
        { icon: "📚", label: "node_modules/ (400 MB of downloaded libraries)", bin: "ign", why: "Anyone can re-download them with npm install.", hint: "It can be downloaded again." },
        { icon: "🐳", label: "Dockerfile", bin: "git", why: "Infrastructure files are code too!", hint: "It's a recipe the team needs." },
        { icon: "📋", label: "package.json (the list of libraries)", bin: "git", why: "This list lets anyone rebuild node_modules.", hint: "The LIST is small and important." },
        { icon: "🪵", label: "server.log", bin: "ign", why: "Logs change all the time and don't belong in Git.", hint: "It's generated while running." },
        { icon: "🏗️", label: "dist/ (build output)", bin: "ign", why: "Build output is made by the pipeline, not saved in Git.", hint: "It's created by the build step." }
      ], doneSay: "Clean repo, no secrets!"
    }, next),
    next => orderGame(api, {
      prompt: "Mia wants to fix a bug the team way. Put the GitHub flow in order!",
      items: [
        { icon: "🌿", label: "Create a branch", desc: "git switch -c fix-cart" }, { icon: "💾", label: "Commit the fix", desc: "Small, clear commits." },
        { icon: "📤", label: "Push the branch", desc: "git push -u origin fix-cart" }, { icon: "📬", label: "Open a pull request", desc: "Ask the team to look." },
        { icon: "👀", label: "Review + CI checks", desc: "Teammates and robots check it." }, { icon: "🔀", label: "Merge into main", desc: "Now it's official." },
        { icon: "🧹", label: "Delete the branch", desc: "Keep things tidy." }
      ], doneSay: "That's how real teams ship code safely!"
    }, next),
    next => quizRound(api, [
      { pic: `<div class="gitlog">&lt;&lt;&lt;&lt;&lt;&lt;&lt; HEAD (yours)
const shipping = 5;
=======
const shipping = 0;   // free shipping promo! (Sam)
&gt;&gt;&gt;&gt;&gt;&gt;&gt; promo-branch</div>`, say: "A merge conflict! The boss said: the free-shipping promo starts today.", q: "How do you fix this conflict?", options: ["Keep Sam's line (shipping = 0), delete all the marker lines, then commit", "Keep both lines and the markers", "Delete the whole file", "Run git push --force"], why: "Pick the right code, delete <<<, ===, >>> markers, git add, git commit." },
      { q: "CatShop is version 1.4.2. You fix a small bug. New version?", options: ["1.4.3", "2.0.0", "1.5.0", "1.4.2.1"], why: "Bug fix = PATCH goes up." },
      { q: "CatShop 1.4.3 adds a new wishlist feature (nothing breaks). New version?", options: ["1.5.0", "1.4.4", "2.0.0", "1.4.3-new"], why: "New feature = MINOR goes up, PATCH resets to 0." },
      { q: "Why use pull requests instead of pushing straight to main?", options: ["Teammates review and CI tests run before code reaches main", "PRs make code run faster", "GitHub charges less", "To hide code from the team"], why: "Two pairs of eyes plus a robot catch most bugs." }
    ], next)
  ])
}
);
