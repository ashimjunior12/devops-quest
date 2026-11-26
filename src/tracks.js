/* ===================== TRACKS: Beginner / Intermediate / Pro ===================== */
const TRACKS = [
  {
    id: "beginner", name: "Beginner", world: "Meadow Valley", icon: "🌱", theme: "meadow", color: "#7bd96b",
    tagline: "Linux, networking, SSH, Git, apps and your first container.",
    forWho: "New to DevOps? Never used a terminal much? Start here.",
    story: "CatShop only runs on Mia's laptop. Learn the basics every DevOps engineer uses daily, then beat the Laptop Gremlin.",
    decor: ["🌳", "🌼", "🍄", "🌲", "🪨", "🌻", "🐝", "🌷"],
    levels: ["loop", "linux", "linux2", "bash", "net", "ssh", "git", "gitteam", "app", "docker", "bboss"],
    reward: { badge: "🥉", badgeName: "Foundations Badge", title: "DevOps Apprentice", gear: "hardhat", xp: 500 }
  },
  {
    id: "intermediate", name: "Intermediate", world: "Harbor Bay", icon: "⚓", theme: "harbor", color: "#5cc8ff",
    tagline: "Docker images, Compose, CI/CD, releases, cloud, Terraform, Ansible, Kubernetes, monitoring.",
    forWho: "You know the terminal and Git. Now build pipelines and real infrastructure.",
    story: "CatShop is ready to sail. Containerize it, automate every step, build its cloud, then defeat the Pipeline Kraken.",
    decor: ["🌴", "⛵", "🐚", "🦀", "🐳", "⚓", "🪸", "🏝️"],
    levels: ["image", "compose", "cicd", "release", "cloud", "vpc", "iac", "ansible", "k8s", "monitor", "iboss"],
    reward: { badge: "🥈", badgeName: "Build & Ship Badge", title: "DevOps Engineer", gear: "captain", xp: 750 }
  },
  {
    id: "pro", name: "Pro", world: "Neon Night City", icon: "🌃", theme: "night", color: "#b18cff",
    tagline: "Advanced Kubernetes, GitOps, SLOs, OpenTelemetry, supply-chain security, chaos, DR, platform engineering.",
    forWho: "You've shipped to the cloud before. Now run it at scale, securely, and recover from anything.",
    story: "CatShop is big now and the night shift is yours. Make it observable, secure and unbreakable, then launch.",
    decor: ["🏙️", "🛸", "✨", "🌆", "📡", "🌙", "🪐", "💫"],
    levels: ["k8s2", "gitops", "alerts", "otel", "sec", "supply", "chaos", "dr", "platform", "launch"],
    reward: { badge: "🥇", badgeName: "Production Pro Badge", title: "Senior DevOps / SRE", gear: "crown", xp: 1000 }
  }
];
const LEVEL_INDEX = {};
LEVELS.forEach((lv, i) => { LEVEL_INDEX[lv.id] = i; });
TRACKS.forEach(t => {
  t.idx = t.levels.map(id => {
    if (!(id in LEVEL_INDEX)) throw new Error("Unknown level in track: " + id);
    return LEVEL_INDEX[id];
  });
  t.idx.forEach((i, k) => { LEVELS[i].track = t; LEVELS[i].pos = k; });
});
LEVELS.forEach(lv => { if (!lv.track) throw new Error("Level not in any track: " + lv.id); });
const trackById = id => TRACKS.find(t => t.id === id);

// Plain-English "why this matters" for every level (shown on the level card and at the start of the lesson).
const LEVEL_WHY = {
 "loop": "DevOps is how teams ship software quickly without breaking things. Knowing the big picture makes every later tool make sense.",
 "linux": "Almost every server runs Linux and has no mouse. The terminal is how you'll talk to every machine from now on.",
 "linux2": "Running a server means installing software, starting services and controlling who can do what. These are daily jobs.",
 "bash": "Anything you type twice should be a script. Scripts and cron jobs turn boring manual work into something the computer does for you.",
 "net": "When a site is \"down\", the cause is often the network: DNS, a closed port, the wrong address. You can't fix what you don't understand.",
 "ssh": "Servers on the internet get attacked within minutes. SSH keys, a firewall and HTTPS are the locks on the doors.",
 "git": "Git remembers every change, so mistakes can be undone. Every pipeline starts with a push to Git.",
 "gitteam": "When many people change the same code, you need reviews, branches and clear versions so work doesn't get lost or broken.",
 "app": "Before you can deploy an app, you need to know how it starts, where its settings come from and how to tell it's healthy.",
 "docker": "Containers make an app run the same on every computer, which ends \"but it works on my machine\" for good.",
 "bboss": "A quick check that the basics have stuck before you move on to pipelines and the cloud.",
 "image": "Small, well-built, clearly labelled images build faster, are safer, and let you go back to any version.",
 "compose": "Real apps have several parts, like an app and a database. Compose starts them all together with one command.",
 "cicd": "A robot that tests and ships every change catches mistakes early and makes releasing boring, which is exactly what you want.",
 "release": "Every release can break something. The right strategy keeps the damage small and lets you undo it in a minute.",
 "cloud": "The cloud lets you rent servers, databases and storage in minutes instead of buying hardware. Most companies run there.",
 "vpc": "A cloud network decides what can reach what. Getting it right keeps your database away from the whole internet.",
 "iac": "Clicking around a cloud console can't be repeated or reviewed. Code can: rebuild everything the same way, every time.",
 "ansible": "Setting up ten servers by hand means ten chances to make a mistake. Ansible sets them all up the same way, every time.",
 "k8s": "When you have many containers on many machines, Kubernetes keeps them running, restarts them when they crash and spreads the load.",
 "monitor": "Without numbers you're guessing. Dashboards show what's happening right now and what changed after a deploy.",
 "iboss": "A check that you can really build and ship before you move on to running things at scale.",
 "k8s2": "Real Kubernetes apps need health checks, config, secrets, a front door and autoscaling. This is what production clusters look like.",
 "gitops": "If Git always describes what's running, every change is reviewed, logged and easy to undo, and nobody needs cluster passwords in CI.",
 "alerts": "Alerts wake you up only when users are actually affected, and SLOs tell you how much risk you can still afford.",
 "otel": "In a system with many services, a slow request could be anywhere. Traces show you exactly where the time went.",
 "sec": "One leaked password or old library can undo all your work. Building security into the pipeline catches problems early, when they're cheap to fix.",
 "supply": "Attackers now target the build itself. Signing and checking what you ship proves it's really yours and hasn't been changed.",
 "chaos": "Things will fail eventually. Breaking them on purpose, safely, shows you the weak spots before your customers find them.",
 "dr": "Servers die, people delete data and outages happen. Backups you've tested and a calm incident process are what get you through.",
 "platform": "As a company grows, a good platform lets every team ship safely on their own, while keeping rules and costs under control.",
 "launch": "This puts every skill together on one real launch, the same steps you'd follow at work."
};
LEVELS.forEach(lv => { lv.why = LEVEL_WHY[lv.id] || ""; if (!lv.why) throw new Error("Missing why for " + lv.id); });
