/* ===================== REWARDS: ranks, streaks, achievements, chests, certificates ===================== */
const RANKS = [
  { xp: 0, name: "Intern", icon: "🐣" },
  { xp: 400, name: "Junior Ops", icon: "🔧" },
  { xp: 1000, name: "DevOps Engineer", icon: "⚙️" },
  { xp: 2000, name: "Senior DevOps", icon: "🛠️" },
  { xp: 3500, name: "SRE Lead", icon: "🛡️", gear: "shades" },
  { xp: 5500, name: "Platform Architect", icon: "🏛️" },
  { xp: 8000, name: "DevOps Legend", icon: "🐉" }
];
function rankOf(xp) {
  let i = 0;
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1].xp) i++;
  const r = RANKS[i], nx = RANKS[i + 1];
  return { i, ...r, next: nx || null, pct: nx ? (xp - r.xp) / (nx.xp - r.xp) : 1 };
}
const PG_REWARD = { badge: "💎", badgeName: "Shipped to Prod", title: "Production Hero", gear: "headset", xp: 1000 };

const ACHIEVEMENTS = [
  { id: "first", icon: "👣", name: "First Steps", desc: "Finish your first level.", test: s => s.done >= 1 },
  { id: "five", icon: "🖐️", name: "High Five", desc: "Finish 5 levels.", test: s => s.done >= 5 },
  { id: "perfect", icon: "💯", name: "Perfectionist", desc: "3 stars on 10 levels.", test: s => s.perfect >= 10 },
  { id: "combo", icon: "🔥", name: "On Fire", desc: "Get an 8× answer combo.", test: s => s.bestCombo >= 8 },
  { id: "streak", icon: "📅", name: "Habit Builder", desc: "Play 3 days in a row.", test: s => s.streak >= 3 },
  { id: "bosses", icon: "⚔️", name: "Boss Slayer", desc: "Beat all 3 bosses.", test: s => s.bosses >= 3 },
  { id: "allstars", icon: "🌟", name: "Star Collector", desc: "Every level at 3 stars.", test: s => s.perfect === LEVELS.length },
  { id: "live", icon: "🌍", name: "It's Alive!", desc: "Your Playground app answers on a live URL.", test: () => !!Store.data.pg.done.live }
];
function gameStats() {
  let done = 0, perfect = 0, stars = 0, bosses = 0;
  LEVELS.forEach(lv => {
    const st = Store.data.levels[lv.id];
    if (st && st.status === "done") { done++; stars += st.stars; if (st.stars === 3) perfect++; if (["bboss", "iboss", "launch"].includes(lv.id)) bosses++; }
  });
  return { done, perfect, stars, bosses, streak: Math.max(Store.data.streak || 0, Store.data.bestStreak || 0), bestCombo: Store.data.bestCombo || 0 };
}
// Returns newly unlocked achievements (and saves them).
function checkAchievements() {
  const s = gameStats(), fresh = [];
  ACHIEVEMENTS.forEach(a => { if (!Store.data.ach[a.id] && a.test(s)) { Store.data.ach[a.id] = Date.now(); fresh.push(a); } });
  if (fresh.length) Store.save();
  return fresh;
}
function announceAchievements() {
  checkAchievements().forEach((a, k) => setTimeout(() => achievementToast(a), 600 + k * 2200));
}
function achievementToast(a) {
  const el = h("div", { class: "ach-toast", role: "status" }, h("div", {}, h("small", {}, "Achievement unlocked!"), h("b", {}, a.name)));
  document.body.append(el); Sfx.play("pop");
  setTimeout(() => el.classList.add("out"), 2600);
  setTimeout(() => el.remove(), 3200);
}
const todayStr = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayOffset = n => { const d = new Date(); d.setDate(d.getDate() + n); return todayStr(d); };
function touchStreak() {
  const today = todayStr();
  if (Store.data.lastDay === today) return;
  Store.data.streak = Store.data.lastDay === dayOffset(-1) ? (Store.data.streak || 0) + 1 : 1;
  Store.data.bestStreak = Math.max(Store.data.bestStreak || 0, Store.data.streak);
  Store.data.lastDay = today; Store.save();
  checkMilestone(Store.data.streak);
}

/* ===================== daily tracking (goal, history, quests) ===================== */
const DAY_GOALS = [
  { xp: 30, name: "Casual", desc: "The daily question, or one replay" },
  { xp: 60, name: "Regular", desc: "About one new level" },
  { xp: 120, name: "Serious", desc: "A level plus extra practice" }
];
const dayGoal = () => Store.data.goal || 60;
// One entry per day: { xp, learned: [level ids], q: 1 if the daily question was answered, bonus: 1 if the quest chest was opened }
function dayLog(d = todayStr(), create = true) {
  const hs = Store.data.history || (Store.data.history = {});
  if (!hs[d] && create) {
    hs[d] = { xp: 0, learned: [] };
    Object.keys(hs).sort().slice(0, -90).forEach(k => delete hs[k]); // keep ~3 months
  }
  return hs[d] || null;
}
// The streak as it stands right now: it breaks if neither today nor yesterday had any learning.
function liveStreak() {
  const ld = Store.data.lastDay;
  return ld === todayStr() || ld === dayOffset(-1) ? Store.data.streak || 0 : 0;
}
const learnedToday = () => (dayLog(todayStr(), false)?.xp || 0) > 0;
function dayActive(d) {
  const e = Store.data.history?.[d];
  if ((e?.xp || 0) > 0) return true;
  if (e?.frozen) return false;
  // saves from before history existed: infer the days covered by the current streak
  const ld = Store.data.lastDay, n = liveStreak();
  if (!ld || !n) return false;
  const diff = Math.round((new Date(ld + "T12:00") - new Date(d + "T12:00")) / 864e5);
  return diff >= 0 && diff < n;
}
// Every XP gain goes through here so today's log, the streak and the goal stay in sync.
function addXp(n, { level } = {}) {
  const log = dayLog(), before = log.xp, goal = dayGoal();
  if (level && !log.learned.includes(level)) log.learned.push(level);
  if (n > 0) { Store.data.xp += n; log.xp += n; touchStreak(); }
  Store.save();
  if (before < goal && log.xp >= goal) setTimeout(() => { toast(`🎯 Daily goal reached! ${liveStreak()}-day streak 🔥`); Confetti.fire(); }, 1400);
  if (typeof App !== "undefined" && App.renderStats) App.renderStats();
  syncReminderState();
}
function dailyQuests() {
  const log = dayLog(todayStr(), false) || { xp: 0, learned: [] }, goal = dayGoal();
  const qDone = Store.data.daily?.day === todayStr();
  return [
    { id: "level", icon: "🎮", label: "Finish a level", have: Math.min(1, log.learned.length), need: 1 },
    { id: "question", icon: "❓", label: "Answer the daily question", have: qDone ? 1 : 0, need: 1 },
    { id: "goal", icon: "🎯", label: `Earn ${goal} XP today`, have: Math.min(goal, log.xp), need: goal }
  ];
}
const QUEST_BONUS = 25, QUEST_COINS = 20;
function gearUnlocked(id) {
  if (id === "none") return true;
  if (TRACKS.some(t => t.reward.gear === id && Store.data.rewards[t.id])) return true;
  if (id === PG_REWARD.gear && Store.data.rewards.playground) return true;
  return RANKS.some(r => r.gear === id && Store.data.xp >= r.xp);
}
function wearGear(id) {
  Store.data.gear = id; Store.save();
  App.refreshPips();
}
function trackComplete(t) { return t.levels.every(id => Store.data.levels[id]?.status === "done"); }
function trackStars(t) { return t.levels.reduce((n, id) => n + (Store.data.levels[id]?.status === "done" ? Store.data.levels[id].stars : 0), 0); }

/* ---------- reward chest ---------- */
// key: track id or "playground"
function openChest(key, onClose) {
  const t = trackById(key), rw = t ? t.reward : PG_REWARD;
  const first = !Store.data.rewards[key];
  const chest = h("button", { class: "chest", type: "button", "aria-label": "Open the reward chest" }, h("span", { class: "chest-ic" }, "🎁"));
  const body = h("div", { class: "card modal reward" },
    h("div", { class: "eyebrow" }, t ? `${t.name} track complete` : "Playground complete"),
    h("h2", {}, first ? "You earned a reward chest!" : "Your rewards"),
    h("p", {}, first ? "Tap the chest to open it." : "Here's everything this one gave you."),
    chest);
  const reveal = () => {
    if (first) {
      Store.data.rewards[key] = Date.now();
      addXp(rw.xp);
      Sfx.play("win"); Confetti.fire();
    }
    const gearOn = Store.data.gear === rw.gear;
    const wear = h("button", { class: "btn btn-sun", type: "button", onclick: () => { wearGear(rw.gear); wear.textContent = "Wearing it ✓"; wear.disabled = true; pipPrev.innerHTML = pipSVG(rw.gear); } }, gearOn ? "Wearing it ✓" : `Put it on Pip`);
    if (gearOn) wear.disabled = true;
    const pipPrev = h("div", { class: "pip reward-pip", html: pipSVG(rw.gear) });
    body.innerHTML = "";
    body.append(
      h("div", { class: "eyebrow" }, t ? `${t.name} track · ${trackStars(t)} of ${t.levels.length * 3} stars` : "Playground · CatShop Mini is live"),
      h("h2", {}, "Rewards unlocked"),
      h("div", { class: "loot" },
        h("div", { class: "loot-item pop" }, h("span", { class: "loot-big" }, rw.badge), h("b", {}, rw.badgeName), h("small", {}, "Badge for your trophy shelf")),
        h("div", { class: "loot-item pop", style: "animation-delay:.15s" }, pipPrev, h("b", {}, GEAR[rw.gear].name), h("small", {}, "New gear for Pip")),
        h("div", { class: "loot-item pop", style: "animation-delay:.3s" }, h("span", { class: "loot-big xp" }, `+${rw.xp}`), h("b", {}, "Bonus XP"), h("small", {}, first ? "Bonus added!" : "Already added"))),
      h("p", { class: "loot-title" }, "New title: ", h("b", {}, rw.title)),
      h("div", { class: "modal-actions" },
        wear,
        h("button", { class: "btn btn-go", type: "button", onclick: () => showCertificate(key, onClose) }, "Get my certificate"),
        h("button", { class: "btn", type: "button", onclick: () => { closeOverlay(); } }, "Close")));
    App.renderStats();
    if (first) announceAchievements();
  };
  if (first) {
    chest.addEventListener("click", () => {
      chest.disabled = true; chest.classList.add("opening"); Sfx.play("pop");
      setTimeout(reveal, 750);
    });
  } else setTimeout(reveal, 0);
  openOverlay(body, onClose);
}

/* ---------- certificate (canvas → PNG) ---------- */
function showCertificate(key, onClose) {
  const t = trackById(key), rw = t ? t.reward : PG_REWARD;
  const nameIn = h("input", { class: "search cert-name", type: "text", maxlength: "40", value: Store.data.name || "", placeholder: "Your name", "aria-label": "Name on the certificate" });
  const img = h("img", { class: "cert-img", alt: "Your certificate" });
  const dl = h("a", { class: "btn btn-go", download: `devops-quest-${key}-certificate.png` }, "Download PNG");
  let tm;
  const draw = async () => {
    Store.data.name = nameIn.value.trim(); Store.save();
    const url = await certificatePNG(key, Store.data.name || "DevOps Hero");
    img.src = url; dl.href = url;
  };
  nameIn.addEventListener("input", () => { clearTimeout(tm); tm = setTimeout(draw, 250); });
  openOverlay(h("div", { class: "card modal cert-modal" },
    h("div", { class: "eyebrow" }, "Certificate of completion"),
    h("h2", {}, t ? t.name + " track" : "Playground"),
    h("label", { class: "cert-label" }, "Name on the certificate", nameIn),
    img,
    h("p", { class: "cert-note" }, "Share it on LinkedIn with a link to your Playground repo. A live project says more than any badge!"),
    h("div", { class: "modal-actions" },
      h("button", { class: "btn", type: "button", onclick: () => openChest(key, onClose) }, "← Back"),
      dl)), onClose);
  draw();
}
async function certificatePNG(key, name) {
  const t = trackById(key), rw = t ? t.reward : PG_REWARD;
  try { await Promise.all([document.fonts.load('800 60px "Baloo 2"'), document.fonts.load('700 24px "Nunito"')]); } catch (e) {}
  const W = 1600, H = 1130, c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d");
  const pal = { meadow: ["#e9ffe3", "#7bd96b"], harbor: ["#e6f6ff", "#5cc8ff"], night: ["#efe8ff", "#b18cff"] }[t ? t.theme : ""] || ["#fff6dc", "#ffd447"];
  const ink = "#1f2547";
  x.fillStyle = pal[0]; x.fillRect(0, 0, W, H);
  // confetti dots
  const dots = ["#ffd447", "#ff7a6b", "#8a6cff", "#3fd6a8", "#8fdcff", "#ffa3d4"];
  for (let i = 0; i < 70; i++) { x.fillStyle = dots[i % dots.length]; x.globalAlpha = .35; x.beginPath(); x.arc((i * 233) % W, (i * 397) % H, 6 + (i % 4) * 3, 0, 7); x.fill(); }
  x.globalAlpha = 1;
  const rr = (X, Y, w, hh, r) => { x.beginPath(); x.roundRect(X, Y, w, hh, r); };
  rr(40, 40, W - 80, H - 80, 40); x.lineWidth = 10; x.strokeStyle = ink; x.stroke();
  rr(64, 64, W - 128, H - 128, 28); x.lineWidth = 4; x.strokeStyle = pal[1]; x.stroke();
  x.textAlign = "center"; x.fillStyle = ink;
  x.font = '800 64px "Baloo 2", sans-serif'; x.fillText("DevOps Quest", W / 2, 180);
  x.font = '800 30px "Baloo 2", sans-serif'; x.fillStyle = "#5a6194"; x.fillText("CERTIFICATE OF COMPLETION", W / 2, 232);
  x.font = '120px serif'; x.fillText(rw.badge, W / 2, 380);
  x.fillStyle = "#5a6194"; x.font = '700 30px "Nunito", sans-serif'; x.fillText("This certifies that", W / 2, 450);
  x.fillStyle = ink; x.font = '800 92px "Baloo 2", sans-serif'; x.fillText(name.slice(0, 40), W / 2, 550);
  x.fillStyle = pal[1]; x.fillRect(W / 2 - 360, 575, 720, 8);
  x.fillStyle = ink; x.font = '700 34px "Nunito", sans-serif';
  if (t) {
    x.fillText(`completed the ${t.name} track (${t.world}) with ${trackStars(t)} of ${t.levels.length * 3} stars`, W / 2, 650);
    x.font = '700 26px "Nunito", sans-serif'; x.fillStyle = "#5a6194";
    wrapText(x, t.tagline, W / 2, 710, 1150, 38);
  } else {
    x.fillText("built a CI/CD pipeline from scratch and shipped a live app to the cloud", W / 2, 650);
    x.font = '700 26px "Nunito", sans-serif'; x.fillStyle = "#5a6194";
    const pg = Store.data.pg;
    wrapText(x, [pg.repo ? `github.com/${pg.repo}` : "", pg.url || ""].filter(Boolean).join("  ·  ") || "Git → Docker → GitHub Actions → registry → cloud → live", W / 2, 710, 1200, 38);
  }
  x.fillStyle = ink; x.font = '800 40px "Baloo 2", sans-serif'; x.fillText(`Title earned: ${rw.title}`, W / 2, 830);
  x.font = '700 26px "Nunito", sans-serif'; x.fillStyle = "#5a6194";
  const when = new Date(Store.data.rewards[key] || Date.now()).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  x.textAlign = "left"; x.fillText(when, 140, H - 130);
  x.textAlign = "right"; x.fillText(`${Store.data.xp} XP · ${rankOf(Store.data.xp).name}`, W - 140, H - 130);
  x.textAlign = "center"; x.font = '700 22px "Nunito", sans-serif'; x.fillText("Signed by Pip the robot", W / 2, H - 130);
  return c.toDataURL("image/png");
}
function wrapText(x, text, cx, y, maxW, lh) {
  const words = text.split(" "); let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (x.measureText(test).width > maxW && line) { x.fillText(line, cx, y); line = w; y += lh; } else line = test;
  }
  if (line) x.fillText(line, cx, y);
}

/* ---------- daily challenge ---------- */
const DAILY_QS = [
  { q: "Which command shows running Docker containers?", options: ["docker ps", "docker run", "docker build", "docker rmi"], why: "docker ps lists running containers (-a shows stopped ones too)." },
  { q: "HTTP status 502 Bad Gateway usually means…", options: ["The proxy can't reach the app behind it", "The page doesn't exist", "You're not logged in", "The request was too big"], why: "502 = the reverse proxy got no good answer from upstream." },
  { q: "What does `git pull` do?", options: ["Fetches and merges changes from the remote", "Uploads your commits", "Deletes a branch", "Creates a new repo"], why: "pull = fetch + merge (or rebase)." },
  { q: "Which file lists what NOT to send into a Docker build?", options: [".dockerignore", ".gitignore", "Dockerfile", "compose.yml"], why: ".dockerignore keeps .git, node_modules and secrets out of the image." },
  { q: "Which Kubernetes object stores non-secret config like LOG_LEVEL?", options: ["ConfigMap", "Secret", "Ingress", "PersistentVolume"], why: "ConfigMaps for config, Secrets for sensitive values." },
  { q: "What does `terraform apply` do?", options: ["Makes the real infrastructure match your code", "Only shows a plan", "Formats your files", "Deletes the state"], why: "plan shows, apply changes." },
  { q: "An SLO of 99.9% per month allows about how much downtime?", options: ["~43 minutes", "~4 hours", "~7 days", "~4 seconds"], why: "0.1% of ~43,200 minutes ≈ 43 minutes. That's your error budget." },
  { q: "Which port does SSH use by default?", options: ["22", "80", "443", "3306"], why: "22 = SSH." },
  { q: "`chmod 600 key.pem` means…", options: ["Only the owner can read and write it", "Everyone can run it", "Nobody can read it", "It becomes a folder"], why: "6 = rw for the owner, 0 for group and others. SSH insists on it." },
  { q: "What's the safest way for GitHub Actions to log in to a cloud?", options: ["OIDC: short-lived credentials, no stored keys", "A root access key in the YAML", "Email the password to the runner", "Make the cloud account public"], why: "OIDC tokens expire in minutes. Nothing to leak." },
  { q: "In a canary release you…", options: ["Send a small % of traffic to the new version first", "Deploy to everyone at once", "Delete the old version first", "Only deploy on Fridays"], why: "Small blast radius, watch errors, then grow." },
  { q: "Which tool turns a Dockerfile into an image?", options: ["docker build", "docker exec", "docker logs", "docker pull"], why: "build reads the Dockerfile and makes layers." },
  { q: "What does a load balancer do?", options: ["Spreads traffic across healthy servers", "Stores backups", "Compiles code", "Signs commits"], why: "And it stops sending traffic to unhealthy ones." },
  { q: "Prometheus mostly gets metrics by…", options: ["Scraping (pulling) /metrics endpoints", "Reading emails", "Parsing Git history", "Asking users"], why: "Prometheus pulls metrics on a schedule." },
  { q: "What is idempotent?", options: ["Running it twice gives the same result as once", "It runs only on Tuesdays", "It can never fail", "It deletes old data"], why: "Ansible tasks and Terraform aim to be idempotent." },
  { q: "Where should a production database live in a VPC?", options: ["A private subnet", "A public subnet open to all", "On a developer laptop", "Inside the CDN"], why: "Only the app should reach it." },
  { q: "`kubectl rollout undo deployment/web` does what?", options: ["Rolls back to the previous version", "Deletes the deployment", "Scales to zero", "Restarts the node"], why: "Kubernetes keeps rollout history for quick rollbacks." },
  { q: "RPO answers which question?", options: ["How much data can we afford to lose?", "How fast must we recover?", "How many users do we have?", "Which region is cheapest?"], why: "RPO = data loss window. RTO = time to recover." },
  { q: "Why tag images with the Git commit SHA?", options: ["You know exactly which code is running, and can roll back", "It makes images smaller", "It's required by Docker", "It hides the code"], why: "Unique, traceable, immutable tags." },
  { q: "Which is a secret scanner for Git repos?", options: ["gitleaks", "nginx", "htop", "curl"], why: "gitleaks / trufflehog find leaked keys." },
  { q: "`docker compose up -d` — what does -d mean?", options: ["Run in the background (detached)", "Delete old containers", "Debug mode", "Download only"], why: "Detached: you get your terminal back." },
  { q: "What does DNS TTL control?", options: ["How long resolvers cache the answer", "How fast the server is", "How many users can visit", "The SSL expiry"], why: "Lower TTL before a migration so changes spread fast." },
  { q: "A readiness probe failing means…", options: ["The pod gets no traffic until it's ready", "The pod is deleted forever", "The node reboots", "Nothing at all"], why: "Liveness restarts. Readiness removes it from the Service." },
  { q: "What does `needs:` do in GitHub Actions?", options: ["Makes a job wait for another job", "Installs packages", "Sets secrets", "Picks the runner OS"], why: "Job ordering: deploy needs test." }
];
function dailyPick() {
  const d = todayStr(); let hsh = 0;
  for (const c of d) hsh = (hsh * 31 + c.charCodeAt(0)) >>> 0;
  return { day: d, i: hsh % DAILY_QS.length };
}
function wordOfDay(offset = 0) {
  const { day } = dailyPick(); let hsh = 7;
  for (const c of day) hsh = (hsh * 17 + c.charCodeAt(0)) >>> 0;
  return GLOSSARY[(hsh + offset) % GLOSSARY.length];
}
