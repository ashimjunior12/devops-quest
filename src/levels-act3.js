/* ===================== ACT 3 · CLOUD & SCALE ===================== */
LEVELS.push(
/* ---------- 15 ---------- */
{
  id: "cloud", act: 2, icon: "☁️", color: "#a8e6ff", title: "Cloud Mall", topic: "Cloud basics & services",
  part: { icon: "☁️", label: "Cloud account" },
  blurb: "Rent computers and services instead of buying them. Learn regions, services and costs.",
  gameName: "Send 8 customers to the right cloud service, then answer cloud questions.", hearts: 5,
  lesson: [
    { pic: pic("🏢", "⚡", "❄️", "💸"), title: "Owning servers is hard", text: "Your own servers need a room, power, cooling and people to fix them. The <b>cloud</b> lets you rent computers from <b>AWS</b>, <b>Azure</b> or <b>Google Cloud</b> (GCP), and pay only for what you use." },
    { pic: pic("🌍", "→", "📍", "→", "🏢", "🏢"), title: "Regions & zones", text: "Clouds have <b>regions</b> (like Frankfurt or Mumbai) close to your users. Each region has several <b>availability zones</b>: separate buildings. Spread servers across zones, so one fire doesn't take you down." },
    { pic: pic("🏗️", "🧰", "📦"), title: "IaaS, PaaS, SaaS", text: "<b>IaaS</b>: you rent raw servers and manage everything (EC2). <b>PaaS</b>: you just give your app or container and they run it (App Runner, Cloud Run, Heroku). <b>SaaS</b>: a finished product you just use (Gmail, Slack)." },
    { pic: pic("🤝", "☁️", "🧑‍💻"), title: "Shared responsibility", text: "The cloud secures the buildings and hardware. <b>You</b> secure your data, passwords, firewall rules and updates. Most cloud hacks are customer mistakes!" },
    { pic: pic("💰", "📉"), title: "Watch the bill", text: "Cloud costs grow quietly. Set <b>budget alerts</b>, turn off what you don't use, and pick the right size. Free tiers are great for learning." }
  ],
  recap: ["The cloud = rent instead of buy. Pay for what you use.", "Regions are places. Zones are separate buildings inside a region.", "Virtual servers, object storage, managed DBs, serverless, load balancers, CDN, IAM.", "You are responsible for your data, access and config. Set budget alerts!"],
  lab: [
    { t: "Make a free account on AWS, GCP or Azure, and turn on MFA (two-factor login) for the main account right away." },
    { t: "Set a budget alert (AWS: Billing → Budgets, e.g. $5/month) so learning never surprises you." },
    { t: "Make a non-admin user for daily work, and install the CLI:", c: "# AWS example\naws configure\naws sts get-caller-identity\naws s3 ls" },
    { t: "Cheaper option for learning: a $4–6/month VPS from Hetzner, DigitalOcean or Linode is perfect for the playbook deploy." }
  ],
  game: api => rounds(api, [
    next => binGame(api, {
      prompt: "Customers are coming into the Cloud Mall! Send each one to the right shop.",
      bins: [
        { id: "vm", icon: "🖥️", label: "Virtual server", sub: "EC2 / Compute Engine" }, { id: "obj", icon: "🪣", label: "Object storage", sub: "S3 / Cloud Storage" },
        { id: "db", icon: "🗄️", label: "Managed database", sub: "RDS / Cloud SQL" }, { id: "fn", icon: "⚡", label: "Serverless function", sub: "Lambda / Cloud Functions" },
        { id: "lb", icon: "⚖️", label: "Load balancer", sub: "ALB / Cloud Load Balancing" }, { id: "cdn", icon: "🌍", label: "CDN", sub: "CloudFront / Cloud CDN" },
        { id: "iam", icon: "🔑", label: "IAM", sub: "who can do what" }, { id: "reg", icon: "🏬", label: "Container registry", sub: "ECR / Artifact Registry" }
      ],
      items: [
        { icon: "🧑‍💼", label: "\"I want a computer in the cloud that runs my app all day.\"", bin: "vm", why: "A virtual server is a computer you rent.", hint: "They want a whole computer." },
        { icon: "🐱", label: "\"Keep 10,000 cat toy photos and our nightly backups.\"", bin: "obj", why: "Object storage holds files of any size, cheaply.", hint: "Photos and backups are files." },
        { icon: "🛍️", label: "\"Store orders in Postgres, and please handle backups and updates.\"", bin: "db", why: "Managed database: the cloud does the boring parts.", hint: "Tables of data, managed for you." },
        { icon: "📸", label: "\"Run a little code only when a photo is uploaded. No servers please.\"", bin: "fn", why: "Serverless runs code only when an event happens.", hint: "No servers to manage." },
        { icon: "🏟️", label: "\"Spread visitors across my 4 app servers.\"", bin: "lb", why: "A load balancer shares the work.", hint: "Balance the load." },
        { icon: "🌏", label: "\"Customers in Japan say images load slowly.\"", bin: "cdn", why: "A CDN keeps copies near users worldwide.", hint: "Copies close to users." },
        { icon: "🧑‍🎓", label: "\"The intern may read logs, but never delete servers.\"", bin: "iam", why: "IAM sets permissions. Least privilege!", hint: "Permissions." },
        { icon: "🐳", label: "\"Store our Docker images privately, close to our servers.\"", bin: "reg", why: "A private container registry.", hint: "Where images live." }
      ], doneSay: "Every customer is happy!"
    }, next),
    next => quizRound(api, [
      { q: "Why run CatShop in two availability zones?", options: ["If one building has a problem, the other keeps CatShop running", "It's twice as cheap", "To confuse hackers", "Zones are faster for Git"], why: "High availability = no single point of failure." },
      { q: "In the cloud, who must lock down your database password and firewall rules?", options: ["You", "The cloud company", "Nobody", "Your users"], why: "Shared responsibility: your config, your job." },
      { q: "What should you set up on day 1 of a new cloud account?", options: ["MFA and a budget alert", "50 big servers", "Public access to everything", "Nothing"], why: "Protect the account and the wallet first." }
    ], next)
  ])
},
/* ---------- 16 ---------- */
{
  id: "vpc", act: 2, icon: "🏙️", color: "#8fe3c8", title: "Network City", topic: "VPC, subnets, security groups, IAM",
  part: { icon: "🏙️", label: "Private network" },
  blurb: "Design CatShop's private network in the cloud: public front, private back.",
  gameName: "Put each piece in the right subnet, then write the security-group rules.", hearts: 5,
  lesson: [
    { pic: pic("🏙️", "🧱"), title: "VPC: your private city", text: "A <b>VPC</b> (Virtual Private Cloud) is your own private network inside the cloud. Nothing gets in unless you allow it. It has an IP range like <code>10.0.0.0/16</code>." },
    { pic: pic(tag("public", "d"), tag("private", "c")), title: "Public & private subnets", text: "A VPC is split into <b>subnets</b>. <b>Public</b> subnets can talk to the internet (through an <b>internet gateway</b>). <b>Private</b> subnets can't be reached from outside. Put load balancers in public, and app servers and databases in private." },
    { pic: pic("🏠", "→", "🚪", "→", "🌍"), title: "NAT gateway", text: "Private servers still need to download updates. A <b>NAT gateway</b> lets them call <b>out</b> to the internet, while nobody can call <b>in</b>." },
    { pic: pic("🛡️", "📋"), title: "Security groups", text: "A <b>security group</b> is a firewall around each server. Rules say which port, from where. Example: database port 5432, <b>only</b> from the app servers. SSH only from your IP, or better, use a <b>bastion</b> host or a session manager." },
    { pic: pic("🎫", "🖥️", "→", "🪣"), title: "IAM roles", text: "Apps shouldn't use passwords to call cloud services. Give the server an <b>IAM role</b> with just the permissions it needs (least privilege), like \"read the photos bucket\"." }
  ],
  recap: ["VPC = your private network. Subnets split it up.", "Public subnet: load balancer. Private subnet: apps and databases.", "NAT lets private servers call out. Nobody can call in.", "Security groups = per-server firewalls. IAM roles instead of keys."],
  lab: [
    { t: "In the AWS console, open VPC → \"Create VPC\" → \"VPC and more\". It draws the public/private subnets, gateways and route tables for you. Study the picture!" },
    { t: "List your VPCs and security groups with the CLI:", c: "aws ec2 describe-vpcs --output table\naws ec2 describe-security-groups --query 'SecurityGroups[].GroupName'" },
    { t: "Golden rules to check in any account: no database open to 0.0.0.0/0, SSH open only to your IP (or closed), and every server using an IAM role, not access keys." }
  ],
  game: api => rounds(api, [
    next => binGame(api, {
      prompt: "Place each CatShop piece in the right subnet. Who should the internet be able to reach?",
      bins: [{ id: "pub", icon: "🌞", label: "Public subnet", sub: "reachable from the internet" }, { id: "priv", icon: "🔒", label: "Private subnet", sub: "hidden inside" }],
      items: [
        { icon: "⚖️", label: "Load balancer (the front door)", bin: "pub", why: "Users must reach the front door.", hint: "Visitors arrive here first." },
        { icon: "🐱", label: "CatShop app servers", bin: "priv", why: "Only the load balancer talks to them.", hint: "Hidden behind the load balancer." },
        { icon: "🗄️", label: "PostgreSQL database", bin: "priv", why: "Databases should NEVER face the internet.", hint: "The most precious data." },
        { icon: "🚪", label: "NAT gateway (lets private servers download updates)", bin: "pub", why: "The NAT sits in public to reach the internet for others.", hint: "It needs the internet itself." },
        { icon: "⚡", label: "Redis cache", bin: "priv", why: "Only the app uses it.", hint: "Only the app talks to it." }
      ], doneSay: "A classic, safe cloud layout!"
    }, next),
    next => fillGame(api, {
      file: "security-groups (rules)", prompt: "Write the firewall rules. Users reach the load balancer on HTTPS, the app only accepts the load balancer, and the database only accepts the app.",
      code: "# Load balancer security group\nallow tcp port ⟦0⟧  from ⟦1⟧        # everyone on the internet\n\n# App security group\nallow tcp port 3000 from ⟦2⟧\n\n# Database security group\nallow tcp port ⟦3⟧ from sg-app\n\n# SSH for admins\nallow tcp port 22   from ⟦4⟧",
      blanks: [
        { options: ["443", "22", "5432", "3000"], why: "Users come in on HTTPS.", hint: "The safe web port." },
        { options: ["0.0.0.0/0", "10.0.0.5/32", "sg-db", "nobody"], why: "0.0.0.0/0 means 'anywhere'. OK only for the public front door.", hint: "The whole internet." },
        { options: ["sg-lb", "0.0.0.0/0", "sg-db", "everyone"], why: "Only the load balancer can reach the app.", hint: "Only the front door may talk to the app." },
        { options: ["5432", "80", "443", "22"], why: "PostgreSQL's port, open only to the app.", hint: "Postgres port." },
        { options: ["203.0.113.7/32 (your office IP)", "0.0.0.0/0", "sg-lb", "the database"], why: "Never open SSH to the whole world. Your IP only, or use a session manager.", hint: "Only YOU should SSH." }
      ], doneSay: "Locked down tight. Hackers see one door, and it's HTTPS. 🔒"
    }, next),
    next => quizRound(api, [
      { q: "The app needs to read files from an S3 bucket. Best way?", options: ["Give the server an IAM role that can only read that bucket", "Paste an admin access key into the code", "Make the bucket public", "Email the files"], why: "Roles with least privilege. No long-lived keys." },
      { q: "A database security group allows 5432 from 0.0.0.0/0. Problem?", options: ["Yes! Anyone on the internet can try to log in", "No, that's normal", "Only on Tuesdays", "It makes the DB faster"], why: "Only the app should reach the database." }
    ], next)
  ])
},
/* ---------- 17 ---------- */
{
  id: "iac", act: 2, icon: "🏗️", color: "#ffb36b", title: "Blueprint Builder", topic: "Infrastructure as Code with Terraform",
  part: { icon: "🏗️", label: "Infra as code" },
  blurb: "Build servers and networks by writing a file instead of clicking 100 buttons.",
  gameName: "Edit code to fill 3 orders, write real Terraform, and answer questions about state.", hearts: 5,
  lesson: [
    { pic: pic("🖱️", "🖱️", "🖱️", "😵"), title: "Clicking doesn't scale", text: "Clicking in the cloud console is slow, and no one can remember exactly what they clicked. Rebuilding after a disaster becomes a nightmare." },
    { pic: pic("📝", "→", "🤖", "→", "🖥️", "🖥️"), title: "Infrastructure as Code", text: "<b>IaC</b>: write what you want in files. A tool builds it. Same file = same result. Files live in Git, so changes are reviewed in pull requests." },
    { pic: pic(tag("init"), "→", tag("plan", "b"), "→", tag("apply", "d")), title: "The Terraform workflow", text: "<b>Terraform</b> (or the open-source fork <b>OpenTofu</b>) works with any cloud. <code>terraform init</code> downloads the <b>provider</b>. <code>plan</code> previews the changes. <code>apply</code> builds. <code>destroy</code> deletes it all." },
    { pic: pic(tag("resource"), tag("variable", "b"), tag("output", "c")), title: "The building blocks", text: "<b>resource</b> = a thing to create (a server, a bucket). <b>variable</b> = an input you can change. <b>output</b> = a value to print, like the server's IP. <b>module</b> = a reusable bundle of resources." },
    { pic: pic("📒", "🔒", "☁️"), title: "State", text: "Terraform remembers what it built in a <b>state file</b>. For teams, keep state <b>remote</b> (like an S3 bucket) with <b>locking</b>, so two people can't apply at the same time. Never edit it by hand, and never commit it (it can hold secrets)." }
  ],
  recap: ["IaC = infrastructure in files, in Git, reviewed like code.", "terraform init → plan → apply (and destroy).", "resource, variable, output, module, provider.", "Keep state remote and locked. Never commit it."],
  lab: [
    { t: "Install Terraform (or OpenTofu), then make main.tf. This makes one small AWS server:", c: "terraform {\n  required_providers {\n    aws = { source = \"hashicorp/aws\", version = \"~> 5.0\" }\n  }\n}\nprovider \"aws\" { region = var.region }\n\nvariable \"region\" { default = \"eu-central-1\" }\n\nresource \"aws_instance\" \"web\" {\n  ami           = \"ami-xxxxxxxx\"   # an Ubuntu 24.04 image in your region\n  instance_type = \"t3.micro\"\n  tags = { Name = \"catshop-web\" }\n}\n\noutput \"public_ip\" { value = aws_instance.web.public_ip }" },
    { t: "Run the workflow. Read the plan carefully before typing yes!", c: "terraform init\nterraform fmt\nterraform plan\nterraform apply\nterraform output public_ip" },
    { t: "Clean up so you don't pay:", c: "terraform destroy" },
    { t: "Add a .gitignore for Terraform:", c: ".terraform/\n*.tfstate\n*.tfstate.backup\n*.tfvars" }
  ],
  game: api => rounds(api, [
    next => iacGame(api, next),
    next => fillGame(api, {
      file: "main.tf", prompt: "Now write real Terraform for CatShop's server in AWS.",
      code: "⟦0⟧ \"aws\" {\n  region = var.region\n}\n\n⟦1⟧ \"region\" {\n  default = \"eu-central-1\"\n}\n\nresource \"aws_instance\" \"web\" {\n  ami           = \"ami-0abc1234\"\n  instance_type = \"t3.small\"\n  tags = { Name = \"catshop-web\" }\n}\n\n⟦2⟧ \"web_ip\" {\n  value = aws_instance.web.public_ip\n}\n\n# Commands, in order:\n#   terraform ⟦3⟧   →  terraform plan  →  terraform ⟦4⟧",
      blanks: [
        { options: ["provider", "cloud", "login", "server"], why: "The provider is the plugin that talks to AWS.", hint: "The plugin for a cloud is called a…" },
        { options: ["variable", "output", "resource", "secret"], why: "A variable is an input you can change.", hint: "An input value." },
        { options: ["output", "print", "variable", "echo"], why: "Outputs show values like the new server's IP.", hint: "Show a value after apply." },
        { options: ["init", "start", "go", "destroy"], why: "init downloads providers and sets up the folder.", hint: "The very first command." },
        { options: ["apply", "commit", "push", "deploy"], why: "apply builds what the plan showed.", hint: "Make it real." }
      ], doneSay: "Real Terraform! The whole team can now rebuild CatShop's servers with one command."
    }, next),
    next => quizRound(api, [
      { q: "What does terraform plan do?", options: ["Shows what would change, without changing anything", "Builds everything now", "Deletes everything", "Writes code for you"], why: "Always read the plan before you apply!" },
      { q: "Where should a team keep the Terraform state?", options: ["In a remote backend (like S3) with locking", "Committed in Git", "On one person's laptop", "Printed on paper"], why: "Shared, locked and safe. State can hold secrets." },
      { q: "Someone changed a server by hand in the console. What will Terraform do on the next plan?", options: ["Show the difference (drift) and offer to set it back to match the code", "Nothing, it never checks", "Delete the cloud account", "Copy the change into your code"], why: "The code is the truth. Make changes in code, not by hand." }
    ], next)
  ])
},
/* ---------- 18 ---------- */
{
  id: "ansible", act: 2, icon: "🤵", color: "#e2c4ff", title: "Robot Butler", topic: "Configuration management with Ansible",
  part: { icon: "🤵", label: "Server setup automated" },
  blurb: "Set up the inside of 1 or 100 servers with one playbook.",
  gameName: "Write an Ansible playbook, then sort Terraform vs Ansible jobs.", hearts: 4,
  lesson: [
    { pic: pic("🖥️", "×", "50", "😩"), title: "50 servers to set up", text: "Terraform made the servers. But each still needs packages, users, config files and services. SSH into 50 servers by hand? No thanks!" },
    { pic: pic("🤵", "→", "🖥️", "🖥️", "🖥️"), title: "Ansible", text: "<b>Ansible</b> connects to servers over SSH (no agent to install) and does the work for you. Others: Chef, Puppet, Salt." },
    { pic: pic(tag("inventory"), "+", tag("playbook", "b")), title: "Inventory & playbooks", text: "The <b>inventory</b> lists your servers in groups, like <code>[web]</code>. A <b>playbook</b> (YAML) says which hosts, and a list of <b>tasks</b>. Each task uses a <b>module</b>: <code>apt</code>, <code>copy</code>, <code>service</code>, <code>user</code>…" },
    { pic: pic("🔁", "=", "✅"), title: "Idempotent", text: "You say the <b>state</b> you want (\"nginx is present\"), not the steps. Running the playbook again changes nothing if it's already right. That's called <b>idempotent</b>, and it's safe to run any time." }
  ],
  recap: ["Terraform creates servers. Ansible sets up what's inside them.", "Inventory = list of servers. Playbook = tasks for groups of hosts.", "Modules: apt, copy, template, service, user, docker_container…", "Idempotent: run it 10 times, same result."],
  lab: [
    { t: "Install Ansible on your laptop, then make inventory.ini:", c: "pipx install ansible   # or: sudo apt install ansible\n\n[web]\n203.0.113.10 ansible_user=deploy" },
    { t: "Test the connection:", c: "ansible -i inventory.ini web -m ping" },
    { t: "Save site.yml. It installs Docker and starts CatShop:", c: "- hosts: web\n  become: true\n  tasks:\n    - name: Install Docker\n      apt:\n        name: [docker.io, docker-compose-v2]\n        state: present\n        update_cache: true\n    - name: Copy compose file\n      copy:\n        src: compose.yml\n        dest: /opt/catshop/compose.yml\n    - name: Start CatShop\n      command: docker compose up -d\n      args:\n        chdir: /opt/catshop" },
    { t: "Run it, then run it again and notice: changed=0. Idempotent!", c: "ansible-playbook -i inventory.ini site.yml" }
  ],
  game: api => rounds(api, [
    next => fillGame(api, {
      file: "site.yml", prompt: "Write a playbook that sets up nginx on every web server.",
      code: "- hosts: ⟦0⟧\n  ⟦1⟧: true            # use sudo\n  tasks:\n    - name: Install nginx\n      apt:\n        name: nginx\n        state: ⟦2⟧\n\n    - name: Copy the site config\n      copy:\n        src: catshop.conf\n        dest: /etc/nginx/sites-enabled/catshop.conf\n\n    - name: Make sure nginx runs and starts on boot\n      ⟦3⟧:\n        name: nginx\n        state: started\n        enabled: ⟦4⟧",
      blanks: [
        { options: ["web", "everyone", "localhost-only", "github"], why: "The group name from the inventory.", hint: "Which group from the inventory?" },
        { options: ["become", "sudo-please", "root", "admin"], why: "become: true runs tasks with sudo.", hint: "Ansible's word for 'become root'." },
        { options: ["present", "installing", "maybe", "download"], why: "Describe the STATE you want. Ansible figures out the steps.", hint: "The desired state: it should be…" },
        { options: ["service", "apt", "copy", "shell"], why: "The service module controls systemd services.", hint: "Which module starts services?" },
        { options: ["true", "false", "sometimes", "nginx"], why: "enabled: true = start on boot.", hint: "Should it start on boot?" }
      ], doneSay: "One playbook, any number of servers. The butler does the work! 🤵"
    }, next),
    next => binGame(api, {
      prompt: "Which tool fits each job best?",
      bins: [{ id: "tf", icon: "🏗️", label: "Terraform", sub: "create cloud things" }, { id: "an", icon: "🤵", label: "Ansible", sub: "set up inside servers" }],
      items: [
        { icon: "🖥️", label: "Create 3 servers and a load balancer in AWS", bin: "tf", why: "Creating cloud resources = Terraform.", hint: "Making cloud things." },
        { icon: "📦", label: "Install Docker on those 3 servers", bin: "an", why: "Inside the server = Ansible.", hint: "Inside the servers." },
        { icon: "🏙️", label: "Make a VPC with public and private subnets", bin: "tf", why: "Networks are cloud resources.", hint: "Cloud networking." },
        { icon: "👤", label: "Add a deploy user and SSH keys on every server", bin: "an", why: "Users live inside the server.", hint: "Inside each server." },
        { icon: "🪣", label: "Create an S3 bucket for backups", bin: "tf", why: "Buckets are cloud resources.", hint: "A cloud thing." }
      ], doneSay: "Terraform builds the house. Ansible furnishes it. 🏠"
    }, next),
    next => quizRound(api, [
      { q: "You run the same playbook twice. What happens the second time?", options: ["Nothing changes, because everything is already in the right state", "Everything is installed twice", "The servers are deleted", "It fails"], why: "Idempotent!" }
    ], next)
  ])
},
/* ---------- 19 ---------- */
{
  id: "k8s", act: 2, icon: "☸️", color: "#b9a6ff", title: "Pod Patrol", topic: "Kubernetes basics & kubectl",
  part: { icon: "☸️", label: "Kubernetes cluster" },
  blurb: "Run a fleet of containers that heals itself, and drive it with kubectl.",
  gameName: "Live game: keep users happy by scaling pods. Then use kubectl for real.", hearts: 5,
  lesson: [
    { pic: pic("🐳", "🐳", "🐳", "🐳", "🐳"), title: "Too many containers!", text: "Compose is great for one server. But big apps run <b>hundreds</b> of containers on many servers. Who places them, restarts them and scales them? <b>Kubernetes</b> (K8s)." },
    { pic: pic("🏠", "=", "🐳"), title: "Pods", text: "K8s runs containers inside <b>pods</b>, the smallest unit. Pods are disposable: they die and get replaced all the time." },
    { pic: pic("🖥️", "🖥️", "🖥️", "=", "🏙️"), title: "Nodes, clusters, control plane", text: "Pods run on <b>nodes</b> (servers). Nodes together make a <b>cluster</b>. The <b>control plane</b> is the brain that decides where pods go. Clouds sell managed ones: <b>EKS</b>, <b>GKE</b>, <b>AKS</b>. For learning: <b>kind</b>, <b>minikube</b>, <b>k3s</b>." },
    { pic: pic(tag("want: 3"), "→", "🐳", "🐳", "💀", "→", "🐳", "🐳", "🐳"), title: "Desired state", text: "You write what you want in YAML (\"3 replicas of catshop:1.4.3\") and <code>kubectl apply</code> it. A <b>Deployment</b> keeps exactly that many pods running. A crash? A new pod appears. That's <b>self-healing</b>." },
    { pic: pic("👥", "→", "🚦", "→", "🐳", "🐳"), title: "Services", text: "Pods come and go, and their IPs change. A <b>Service</b> gives them one steady name and spreads traffic between them. <b>Namespaces</b> split a cluster into rooms, like dev and prod." }
  ],
  recap: ["Pod = smallest unit. Node = server. Cluster = all of them.", "Deployment keeps N replicas running (self-healing, rolling updates).", "Service = steady address + load balancing across pods.", "kubectl get / describe / logs / apply / scale / rollout."],
  lab: [
    { t: "Make a local cluster with kind (needs Docker), and check it:", c: "kind create cluster --name catshop\nkubectl get nodes" },
    { t: "Run a deployment and expose it:", c: "kubectl create deployment web --image=nginx --replicas=3\nkubectl expose deployment web --port=80\nkubectl get pods,svc" },
    { t: "Kill a pod and watch Kubernetes heal itself:", c: "kubectl delete pod -l app=web --wait=false\nkubectl get pods -w" },
    { t: "Reach it from your browser, scale it, and debug it:", c: "kubectl port-forward svc/web 8080:80\nkubectl scale deployment web --replicas=5\nkubectl describe pod -l app=web\nkubectl logs deploy/web" }
  ],
  game: api => rounds(api, [
    next => podPatrol(api, next),
    next => shellGame(api, {
      title: "you@laptop · cluster: catshop-prod", prompt: "you@laptop:~/catshop/k8s$", intro: "Time to drive the cluster with kubectl, the Kubernetes remote control.",
      welcome: "kubectl connected to cluster catshop-prod",
      missions: [
        { task: "List the nodes in the cluster.", hint: "kubectl get nodes", accept: [/^kubectl get (nodes|node|no)$/], out: "NAME     STATUS   ROLES    AGE   VERSION\nnode-1   Ready    <none>   12d   v1.31\nnode-2   Ready    <none>   12d   v1.31", why: "Two healthy nodes, ready for pods.", tip: "<code>kubectl get</code> + what you want to see." },
        { task: "Apply the CatShop deployment file <b>deployment.yaml</b>.", hint: "kubectl apply -f deployment.yaml", accept: ["kubectl apply -f deployment.yaml", "kubectl apply -f ./deployment.yaml"], out: "deployment.apps/catshop created", why: "You described what you want. K8s makes it happen.", tip: "<code>kubectl apply -f FILE</code>" },
        { task: "List the pods.", hint: "kubectl get pods", accept: [/^kubectl get (pods|pod|po)( -o wide)?$/], out: "NAME                       READY   STATUS             RESTARTS\ncatshop-7d9f8b6c4d-2xkqp   1/1     Running            0\ncatshop-7d9f8b6c4d-8hjtn   1/1     Running            0\ncatshop-7d9f8b6c4d-zz9wm   0/1     CrashLoopBackOff   4", why: "Uh-oh, one pod is in <b>CrashLoopBackOff</b>: it keeps crashing.", tip: "Same as nodes, but for pods." },
        { task: "Read the logs of the crashing pod <b>catshop-7d9f8b6c4d-zz9wm</b>.", hint: "kubectl logs catshop-7d9f8b6c4d-zz9wm", accept: [/^kubectl logs (-p |--previous )?catshop-7d9f8b6c4d-zz9wm( --previous| -p)?$/], out: "Error: DATABASE_URL is not set\n    at connect (/app/db.js:4)", why: "Found it! A missing env var. (<code>kubectl describe pod</code> shows events too.)", tip: "<code>kubectl logs POD-NAME</code>" },
        { task: "After fixing the config, scale the deployment <b>catshop</b> to 5 replicas for the sale.", hint: "kubectl scale deployment catshop --replicas=5", accept: [/^kubectl scale (deployment|deploy) catshop --replicas[= ]5$/, /^kubectl scale (deployment|deploy)\/catshop --replicas[= ]5$/], out: "deployment.apps/catshop scaled", why: "Five pods ready for the crowd.", tip: "<code>kubectl scale deployment NAME --replicas=N</code>" },
        { task: "The new version is bad! Roll the deployment back.", hint: "kubectl rollout undo deployment catshop", accept: [/^kubectl rollout undo (deployment|deploy)[ \/]catshop$/], out: "deployment.apps/catshop rolled back", why: "Back to the last good version in seconds.", tip: "<code>kubectl rollout undo deployment NAME</code>" }
      ], doneSay: "You can drive a Kubernetes cluster! ⚓"
    }, next),
    next => quizRound(api, [
      { q: "A pod crashes at 3 AM. What does Kubernetes do?", options: ["Starts a new pod by itself", "Waits for you to wake up", "Deletes the cluster", "Sends you a letter"], why: "Self-healing toward the desired state." },
      { q: "Why do we need a Service in front of pods?", options: ["Pods come and go; the Service keeps one steady address and spreads traffic", "To make pods bigger", "To store passwords", "To run Git"], why: "Stable name, load balanced." }
    ], next)
  ])
},
/* ---------- 20 ---------- */
{
  id: "k8s2", act: 2, icon: "🛠️", color: "#a3b8ff", title: "K8s Workshop", topic: "Manifests, probes, Ingress, ConfigMaps, Secrets, HPA, Helm, GitOps",
  part: { icon: "🛠️", label: "Production manifests" },
  blurb: "Write the YAML that runs CatShop in production, the way real teams do.",
  gameName: "Write a real Deployment manifest, pick the right K8s object for 7 jobs, and learn Helm & GitOps.", hearts: 5,
  lesson: [
    { pic: pic("📄", "→", "☸️"), title: "Manifests", text: "Everything in K8s is a YAML <b>manifest</b> with <code>apiVersion</code>, <code>kind</code>, <code>metadata</code> and <code>spec</code>. Keep them in Git and <code>kubectl apply</code> them." },
    { pic: pic("❤️", "🩺"), title: "Probes & resources", text: "A <b>readiness probe</b> asks \"can you take traffic?\". A <b>liveness probe</b> asks \"are you stuck?\" and restarts you if so. <b>Requests/limits</b> say how much CPU and memory a pod needs, and its maximum." },
    { pic: pic("⚙️", "🔑"), title: "ConfigMaps & Secrets", text: "Settings go in a <b>ConfigMap</b>. Passwords go in a <b>Secret</b> (and in real life, also an external secret store). Pods read them as env vars or files." },
    { pic: pic("🌍", "→", "🚪", "→", "🚦"), title: "Ingress", text: "An <b>Ingress</b> (or the newer Gateway API) is the cluster's front door. It routes <code>catshop.com</code> to the right Service and handles HTTPS with <b>cert-manager</b>." },
    { pic: pic("📈", "→", "🐳", "🐳", "🐳"), title: "Autoscaling", text: "A <b>HorizontalPodAutoscaler (HPA)</b> adds pods when CPU is high and removes them when it's quiet. A <b>PersistentVolume</b> gives pods storage that survives restarts." },
    { pic: pic("⛵", "📦", "🔁", "🐙"), title: "Helm & GitOps", text: "<b>Helm</b> packages many manifests into one <b>chart</b> with settings (values). <b>GitOps</b> tools like <b>Argo CD</b> or <b>Flux</b> watch a Git repo and make the cluster match it automatically. Git becomes the single source of truth." }
  ],
  recap: ["Deployment + Service + Ingress = an app on the internet.", "Probes tell K8s when a pod is ready or stuck. Set resource requests.", "ConfigMap for settings, Secret for passwords, HPA for autoscaling.", "Helm packages apps. Argo CD / Flux sync the cluster from Git (GitOps)."],
  lab: [
    { t: "Save as catshop.yaml and kubectl apply -f catshop.yaml:", c: "apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: catshop\nspec:\n  replicas: 3\n  selector:\n    matchLabels: { app: catshop }\n  template:\n    metadata:\n      labels: { app: catshop }\n    spec:\n      containers:\n        - name: web\n          image: ghcr.io/you/catshop:1.0\n          ports: [{ containerPort: 3000 }]\n          envFrom: [{ secretRef: { name: catshop-secrets } }]\n          readinessProbe:\n            httpGet: { path: /health, port: 3000 }\n          resources:\n            requests: { cpu: 100m, memory: 128Mi }\n            limits: { memory: 256Mi }\n---\napiVersion: v1\nkind: Service\nmetadata:\n  name: catshop\nspec:\n  selector: { app: catshop }\n  ports: [{ port: 80, targetPort: 3000 }]" },
    { t: "Create the secret it reads, and an autoscaler:", c: "kubectl create secret generic catshop-secrets --from-literal=DATABASE_URL='postgres://...'\nkubectl autoscale deployment catshop --cpu-percent=70 --min=3 --max=10" },
    { t: "Try Helm: install a ready-made ingress controller and Prometheus with one line each:", c: "helm repo add ingress-nginx https://kubernetes.github.io/ingress-nginx\nhelm install ingress ingress-nginx/ingress-nginx\nhelm repo add prometheus-community https://prometheus-community.github.io/helm-charts\nhelm install mon prometheus-community/kube-prometheus-stack" },
    { t: "Try GitOps: install Argo CD (argo-cd.readthedocs.io → Getting Started), point it at a Git repo of your manifests, and watch it sync." }
  ],
  game: api => rounds(api, [
    next => fillGame(api, {
      file: "k8s/deployment.yaml", prompt: "Write CatShop's production Deployment. 3 copies, the right image, and a health check.",
      code: "apiVersion: apps/v1\nkind: ⟦0⟧\nmetadata:\n  name: catshop\nspec:\n  replicas: ⟦1⟧\n  selector:\n    matchLabels:\n      app: catshop\n  template:\n    metadata:\n      labels:\n        app: catshop\n    spec:\n      containers:\n        - name: web\n          image: ⟦2⟧\n          ports:\n            - containerPort: 3000\n          env:\n            - name: DATABASE_URL\n              valueFrom:\n                ⟦3⟧: { name: catshop-db, key: url }\n          readinessProbe:\n            httpGet:\n              path: ⟦4⟧\n              port: 3000",
      blanks: [
        { options: ["Deployment", "Pod", "Server", "Container"], why: "A Deployment manages replicas, self-healing and rolling updates.", hint: "Which object keeps N replicas running?" },
        { options: ["3", "\"many\"", "0", "yes"], why: "Three pods, so one crash isn't an outage.", hint: "How many copies? A number." },
        { options: ["ghcr.io/catshop/web:1.4.3", "catshop:latest", "my-laptop/catshop", "nginx"], why: "An exact version tag from your registry.", hint: "A pinned version from the registry." },
        { options: ["secretKeyRef", "configMapKeyRef", "plainText", "gitRef"], why: "The database URL has a password, so it comes from a Secret.", hint: "It contains a password!" },
        { options: ["/health", "/", "/admin", "/delete"], why: "Traffic only goes to pods whose /health says OK.", hint: "The endpoint from the “Hello, App” level." }
      ], doneSay: "Production-grade YAML! Apply it and K8s does the rest."
    }, next),
    next => binGame(api, {
      prompt: "Which Kubernetes object do you need?",
      bins: [
        { id: "svc", icon: "🚦", label: "Service" }, { id: "ing", icon: "🚪", label: "Ingress" }, { id: "cm", icon: "⚙️", label: "ConfigMap" }, { id: "sec", icon: "🔑", label: "Secret" },
        { id: "hpa", icon: "📈", label: "HPA" }, { id: "pv", icon: "💾", label: "PersistentVolume" }, { id: "ns", icon: "🗂️", label: "Namespace" }
      ],
      items: [
        { icon: "🌍", label: "Send https://catshop.com to the catshop Service, with a certificate", bin: "ing", why: "Ingress is the front door from the internet.", hint: "The front door with the domain name." },
        { icon: "🔗", label: "Give 3 changing pods one steady name inside the cluster", bin: "svc", why: "Service = stable address + load balancing.", hint: "A steady address." },
        { icon: "🎨", label: "Store THEME=dark and SHIPPING_FEE=5", bin: "cm", why: "Normal settings go in a ConfigMap.", hint: "Non-secret settings." },
        { icon: "💳", label: "Store the payment API key", bin: "sec", why: "Secrets go in a Secret.", hint: "It's secret." },
        { icon: "🛍️", label: "Add pods automatically when CPU passes 70%", bin: "hpa", why: "HorizontalPodAutoscaler!", hint: "Auto-scaling." },
        { icon: "🗄️", label: "Keep uploaded photos when pods restart", bin: "pv", why: "Persistent storage survives pod restarts.", hint: "Storage that persists." },
        { icon: "🧪", label: "Keep the staging stuff separate from production in one cluster", bin: "ns", why: "Namespaces are rooms inside a cluster.", hint: "Separate rooms." }
      ], doneSay: "You know the K8s toolbox!"
    }, next),
    next => quizRound(api, [
      { q: "What is Helm?", options: ["A package manager for Kubernetes apps (charts)", "A type of pod", "A cloud provider", "A monitoring tool"], why: "One command installs a whole app with many manifests." },
      { q: "What does GitOps (Argo CD / Flux) mean?", options: ["The cluster automatically matches what's in a Git repo", "You SSH into nodes and edit things", "Git runs inside every pod", "Developers stop using Git"], why: "Change Git, and the cluster follows. Rollback = git revert." },
      { q: "A pod is running, but its readiness probe fails. What happens?", options: ["The Service stops sending it traffic until it's ready", "Users see the error", "The node shuts down", "Nothing"], why: "Readiness controls traffic. Liveness restarts stuck pods." }
    ], next)
  ])
}
);
