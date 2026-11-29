/* ===================== EXTRAS: practice, mistakes, coins & freezes, milestones, monthly challenge,
   stats, incident stories, backup/restore, install + reminders. Everything runs in the browser. ===================== */

/* ---------- question bank: every quiz question you see is remembered, every miss goes to the notebook ---------- */
const QBank = {
  key(q) { let x = 7; for (const c of String(q.q)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x.toString(36); },
  entry(q) {
    const lv = typeof Run !== "undefined" && Run.idx >= 0 ? LEVELS[Run.idx] : null;
    return { q: String(q.q), options: q.options.slice(), why: q.why || "", mono: !!q.mono, lv: lv ? lv.id : "" };
  },
  seen(q) {
    if (!q || !Array.isArray(q.options) || q.options.length < 2) return;
    const s = Store.data.qseen || (Store.data.qseen = {}), k = this.key(q);
    if (!s[k]) { s[k] = this.entry(q); Store.save(); }
  },
  miss(q) {
    if (!q || !Array.isArray(q.options)) return;
    const m = Store.data.mistakes || (Store.data.mistakes = {}), k = this.key(q);
    m[k] = Object.assign(m[k] || this.entry(q), { right: 0, t: Date.now() });
    Store.save();
  },
  mistakes() { return Object.entries(Store.data.mistakes || {}).map(([k, v]) => ({ k, ...v })).sort((a, b) => b.t - a.t); },
  // 5 questions: mistakes first, then questions you've seen, then the daily-question pool
  pool(n = 5) {
    const out = [], have = new Set();
    const add = (k, v) => { if (out.length < n && !have.has(k)) { have.add(k); out.push({ k, ...v }); } };
    shuffle(this.mistakes()).slice(0, 3).forEach(m => add(m.k, m));
    shuffle(Object.entries(Store.data.qseen || {})).forEach(([k, v]) => add(k, v));
    shuffle(DAILY_QS).forEach(q => add(this.key(q), { q: q.q, options: q.options, why: q.why, lv: "" }));
    return out;
  }
};

/* ---------- coins, streak freezes, milestones ---------- */
const FREEZE_COST = 50, FREEZE_MAX = 2;
const MILESTONES = [3, 7, 14, 30, 50, 100, 365];
function addCoins(n) { Store.data.coins = (Store.data.coins || 0) + n; Store.save(); }
const daysBetween = (a, b) => Math.round((new Date(b + "T12:00") - new Date(a + "T12:00")) / 864e5);
// Runs on load: if you missed days and own enough freezes, they're used up and the streak survives.
function applyFreezes() {
  const ld = Store.data.lastDay, streak = Store.data.streak || 0;
  if (!ld || !streak) return;
  const missed = daysBetween(ld, todayStr()) - 1, have = Store.data.freezes || 0;
  if (missed < 1 || missed > have) return;
  for (let k = 1; k <= missed; k++) dayLog(dayOffset(-k)).frozen = 1;
  Store.data.freezes = have - missed;
  Store.data.lastDay = dayOffset(-1);
  Store.save();
  setTimeout(() => toast(`🧊 ${missed === 1 ? "A streak freeze" : missed + " streak freezes"} saved your ${streak}-day streak!`), 900);
}
function buyFreeze() {
  if ((Store.data.freezes || 0) >= FREEZE_MAX) return toast(`You can hold ${FREEZE_MAX} freezes at most.`);
  if ((Store.data.coins || 0) < FREEZE_COST) return toast(`You need 🪙 ${FREEZE_COST}. Earn coins from levels, quests and stories.`);
  Store.data.coins -= FREEZE_COST; Store.data.freezes = (Store.data.freezes || 0) + 1; Store.save();
  Sfx.play("pop"); toast("🧊 Streak freeze ready! It's used automatically if you miss a day.");
}
// Called from touchStreak whenever the streak grows.
function checkMilestone(n) {
  if (!MILESTONES.includes(n)) return;
  const ms = Store.data.milestones || (Store.data.milestones = {});
  if (ms[n]) return;
  ms[n] = Date.now();
  const coins = Math.max(20, n * 3); addCoins(coins);
  setTimeout(() => {
    Confetti.fire(); Sfx.play("win");
    const el = h("div", { class: "ach-toast milestone-toast", role: "status" }, h("span", { class: "ach-ic" }, "🔥"),
      h("div", {}, h("small", {}, "Streak milestone!"), h("b", {}, `${n} days in a row! +🪙 ${coins}`)));
    document.body.append(el);
    setTimeout(() => el.classList.add("out"), 4200); setTimeout(() => el.remove(), 4800);
  }, 1800);
}

/* ---------- monthly challenge: open the quest chest on N days this month ---------- */
const MONTH_GOAL = 15;
const monthKey = (d = todayStr()) => d.slice(0, 7);
const monthName = (ym = monthKey()) => new Date(ym + "-15T12:00").toLocaleString("en", { month: "long" });
function monthProgress(ym = monthKey()) {
  return Object.entries(Store.data.history || {}).filter(([d, v]) => d.startsWith(ym) && v.bonus).length;
}
function checkMonthly() {
  const ym = monthKey(), mo = Store.data.monthly || (Store.data.monthly = {});
  if (mo[ym] || monthProgress(ym) < MONTH_GOAL) return;
  mo[ym] = Date.now(); addCoins(100); Store.save();
  setTimeout(() => { Confetti.fire(); toast(`🗓️ ${monthName(ym)} challenge complete! Badge earned, +🪙 100`); }, 1200);
}

/* ---------- practice session (in an overlay) ---------- */
function openPractice() {
  const ms = QBank.mistakes(), canPlay = QBank.pool().length >= 3;
  const book = h("details", { class: "notebook", open: ms.length > 0 && ms.length <= 4 },
    h("summary", {}, `📓 Mistakes notebook (${ms.length})`),
    ms.length ? h("ul", {}, ms.map(m => h("li", {},
      h("b", {}, m.q), h("span", { class: "nb-ans" }, `✓ ${m.options[0]}`), m.why ? h("small", {}, m.why) : null,
      h("small", { class: "nb-meta" }, `${m.right || 0}/2 right in practice${m.lv && LEVEL_INDEX[m.lv] != null ? " · from " + LEVELS[LEVEL_INDEX[m.lv]].title : ""}`))))
      : h("p", {}, "Empty! Questions you get wrong in levels land here, and leave once you get them right twice in practice."));
  openOverlay(h("div", { class: "card modal practice" },
    h("div", { class: "eyebrow" }, "Practice"),
    h("h2", {}, "💪 Quick review"),
    h("p", {}, ms.length ? `5 questions. ${ms.length === 1 ? "Your mistake comes" : `Your ${Math.min(3, ms.length)} newest mistakes come`} first. +5 XP per right answer, +10 XP for finishing.` : "5 questions from levels you've played. +5 XP per right answer, +10 XP for finishing."),
    book,
    h("div", { class: "modal-actions" },
      h("button", { class: "btn", type: "button", onclick: closeOverlay }, "Later"),
      h("button", { class: "btn btn-go", type: "button", disabled: !canPlay, onclick: () => runPractice(QBank.pool()) }, canPlay ? "Start practice" : "Play a level first"))));
}
function runPractice(qs) {
  let i = 0, right = 0;
  const step = () => {
    const q = qs[i];
    const box = h("div", { class: "quiz-opts" }), note = h("p", { class: "daily-note" }), foot = h("div", { class: "modal-actions" });
    const card = h("div", { class: "card modal practice" },
      h("div", { class: "eyebrow" }, `Practice · ${i + 1} of ${qs.length}` + (Store.data.mistakes?.[q.k] ? " · from your notebook" : "")),
      h("div", { class: "qbar practice-bar" }, h("i", { style: `width:${i / qs.length * 100}%` })),
      h("h3", { class: "quiz-q" }, q.q), box, note, foot);
    shuffle(q.options.map((t, k) => ({ t, k }))).forEach(o => box.append(h("button", { class: "opt" + (q.mono ? " mono" : ""), type: "button", onclick: e => {
      [...box.children].forEach(x => (x.disabled = true));
      const m = Store.data.mistakes || (Store.data.mistakes = {});
      if (o.k === 0) {
        right++; e.currentTarget.classList.add("right"); Sfx.play("good");
        let extra = "";
        if (m[q.k]) { m[q.k].right = (m[q.k].right || 0) + 1; if (m[q.k].right >= 2) { delete m[q.k]; extra = " Mastered! It's out of your notebook. 🎉"; } }
        note.innerHTML = `<b>${pickOne(CHEERS)}</b> ${esc(q.why || "")}${extra}`;
      } else {
        e.currentTarget.classList.add("wrong"); Sfx.play("bad");
        [...box.children].find(x => x.textContent === q.options[0])?.classList.add("right");
        m[q.k] = Object.assign(m[q.k] || { q: q.q, options: q.options, why: q.why || "", mono: !!q.mono, lv: q.lv || "" }, { right: 0, t: Date.now() });
        note.innerHTML = `<b>Not quite.</b> ${esc(q.why || "")} It's in your notebook for next time.`;
      }
      Store.save();
      foot.append(h("button", { class: "btn btn-go", type: "button", onclick: () => { i++; i < qs.length ? step() : end(); } }, i + 1 < qs.length ? "Next →" : "Finish"));
      foot.lastChild.focus({ preventScroll: true });
    } }, o.t)));
    openOverlay(card);
  };
  const end = () => {
    const gain = right * 5 + 10;
    const log = dayLog(); log.practice = (log.practice || 0) + 1;
    Store.data.practiceTotal = (Store.data.practiceTotal || 0) + 1;
    addXp(gain); Sfx.play("win"); if (right === qs.length) Confetti.fire();
    openOverlay(h("div", { class: "card modal" },
      h("div", { class: "eyebrow" }, "Practice done"),
      h("h2", {}, right === qs.length ? "Perfect review! 🌟" : right >= qs.length / 2 ? "Nice work! 💪" : "Good effort!"),
      h("div", { class: "xp-gain" }, `${right}/${qs.length} right · +${gain} XP`),
      h("p", {}, `${QBank.mistakes().length} question${QBank.mistakes().length === 1 ? "" : "s"} left in your notebook.`),
      h("div", { class: "modal-actions" },
        h("button", { class: "btn", type: "button", onclick: () => runPractice(QBank.pool()) }, "Again"),
        h("button", { class: "btn btn-go", type: "button", onclick: () => { closeOverlay(); if (App.screen === "home") App.renderHome(); } }, "Done"))));
  };
  step();
}

/* ---------- stats: totals, XP per day (bars) and a learning calendar (heatmap) ---------- */
const HEAT = ["#eef0f7", "#ffe0b8", "#ffbd73", "#f2922e", "#c4650c"]; // one hue, light → dark
const heatStep = xp => xp <= 0 ? 0 : xp < 30 ? 1 : xp < 60 ? 2 : xp < 120 ? 3 : 4;
function openStats() {
  const hs = Store.data.history || {};
  const days = Object.values(hs).filter(v => v.xp > 0).length;
  const lessons = Object.values(hs).reduce((n, v) => n + (v.learned?.length || 0), 0);
  const tip = h("div", { class: "chart-tip", hidden: true, role: "status" });
  const showTip = (el, text) => {
    const r = el.getBoundingClientRect(), pr = el.closest(".stats").getBoundingClientRect();
    tip.textContent = text; tip.hidden = false;
    tip.style.left = Math.min(pr.width - 150, Math.max(6, r.left - pr.left + r.width / 2 - 70)) + "px";
    tip.style.top = (r.top - pr.top - 38) + "px";
  };
  const hover = (el, text) => {
    el.setAttribute("tabindex", "0"); el.setAttribute("aria-label", text);
    el.addEventListener("mouseenter", () => showTip(el, text)); el.addEventListener("focus", () => showTip(el, text));
    el.addEventListener("mouseleave", () => (tip.hidden = true)); el.addEventListener("blur", () => (tip.hidden = true));
    return el;
  };
  const fmt = d => new Date(d + "T12:00").toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric" });

  // XP per day, last 14 days
  const last14 = Array.from({ length: 14 }, (_, k) => { const d = dayOffset(k - 13); return { d, xp: hs[d]?.xp || 0, frozen: !!hs[d]?.frozen }; });
  const max = Math.max(dayGoal(), ...last14.map(x => x.xp));
  const bars = h("div", { class: "bars", style: `--goal:${dayGoal() / max * 100}%` },
    h("span", { class: "goal-line" }, h("small", {}, `goal ${dayGoal()}`)),
    last14.map(x => hover(h("div", { class: "bar-col" + (x.d === todayStr() ? " is-today" : "") },
      h("i", { class: x.xp >= dayGoal() ? "met" : "", style: `height:${x.xp / max * 100}%` }),
      h("small", {}, x.frozen ? "🧊" : "SMTWTFS"[new Date(x.d + "T12:00").getDay()])),
      `${fmt(x.d)}: ${x.xp} XP${x.frozen ? " (streak freeze)" : ""}`)));

  // learning calendar, last 12 weeks (columns = weeks, rows = Sun..Sat)
  const start = new Date(); start.setDate(start.getDate() - 7 * 11 - start.getDay());
  const heat = h("div", { class: "heat" });
  for (let k = 0; k < 84; k++) {
    const dt = new Date(start); dt.setDate(start.getDate() + k);
    const d = todayStr(dt), v = hs[d], future = d > todayStr();
    heat.append(future ? h("span", { class: "hcell future" }) :
      hover(h("span", { class: "hcell" + (v?.frozen ? " frozen" : ""), style: `background:${HEAT[heatStep(v?.xp || 0)]}` }),
        `${fmt(d)}: ${v?.xp || 0} XP${v?.frozen ? " (streak freeze)" : ""}`));
  }
  const table = h("table", { class: "stats-table" }, h("thead", {}, h("tr", {}, h("th", {}, "Day"), h("th", {}, "XP"), h("th", {}, "Levels"), h("th", {}, "Practice"))),
    h("tbody", {}, Object.keys(hs).sort().reverse().slice(0, 30).map(d => h("tr", {}, h("td", {}, fmt(d)), h("td", {}, hs[d].xp), h("td", {}, hs[d].learned?.length || 0), h("td", {}, hs[d].practice || 0)))));

  openOverlay(h("div", { class: "card modal stats" },
    h("div", { class: "eyebrow" }, "Your learning"),
    h("h2", {}, "📊 Stats"),
    h("div", { class: "profile-stats" }, [["Days learned", days], ["Current streak", liveStreak()], ["Best streak", Math.max(Store.data.bestStreak || 0, liveStreak())], ["Levels played", lessons], ["Practice runs", Store.data.practiceTotal || 0], ["Total XP", Store.data.xp]]
      .map(([l, v]) => h("div", {}, h("b", {}, v), h("small", {}, l)))),
    h("h3", { class: "profile-h" }, "XP per day · last 14 days"), bars,
    h("h3", { class: "profile-h" }, "Learning calendar · last 12 weeks"),
    h("div", { class: "heat-wrap" }, h("div", { class: "heat-days" }, ["", "M", "", "W", "", "F", ""].map(x => h("small", {}, x))), heat),
    h("div", { class: "heat-legend" }, h("small", {}, "Less"), HEAT.map(c => h("span", { class: "hcell", style: `background:${c}` })), h("small", {}, "More"), h("small", { class: "heat-ice" }, "🧊 = freeze")),
    h("details", { class: "profile-more" }, h("summary", {}, "Show as a table"), Object.keys(hs).length ? table : h("p", {}, "No days logged yet.")),
    tip,
    h("div", { class: "modal-actions" }, h("button", { class: "btn btn-go", type: "button", onclick: closeOverlay }, "Close"))));
}

/* ---------- incident stories: short choose-the-right-move scenarios ---------- */
const STORY_XP = 40, STORY_COINS = 15;
const STORIES = [
  { id: "down", icon: "🚨", title: "3 AM: CatShop is down", blurb: "Your phone buzzes. The site shows 502 errors.", steps: [
    { text: "📟 <b>3:04 AM.</b> An alert wakes you up: <i>CatShop error rate 60%</i>. Customers see “502 Bad Gateway”. What do you do first?",
      choices: [
        { t: "Open the monitoring dashboard and check what changed recently", ok: true, why: "Look before you touch. Dashboards and the change log tell you where to start." },
        { t: "Restart every server right away", why: "Restarting can wipe the evidence (logs, memory) and often doesn't fix the real cause." },
        { t: "Email the whole company that the site is down", why: "Tell people, yes, but through the incident channel. First find out what's going on." }] },
    { text: "📈 The dashboard shows errors jumped at <b>2:51 AM</b>. The deploy log shows <b>v2.14 went out at 2:50 AM</b>. What now?",
      choices: [
        { t: "Roll back to v2.13", ok: true, why: "Fix the customer impact first. Roll back now, debug tomorrow with coffee." },
        { t: "Debug v2.14's code live on the production servers", why: "Slow and risky at 3 AM while customers are failing. Restore service first." },
        { t: "Wait 30 minutes to see if it fixes itself", why: "Errors that start right after a deploy almost never go away on their own." }] },
    { text: "✅ After the rollback, errors drop to 0%. The site is healthy. What's the last step?",
      choices: [
        { t: "Write a blameless postmortem and add a test or canary that would catch it", ok: true, why: "Learn from it as a team, and make the pipeline catch it next time." },
        { t: "Find out who wrote the bug", why: "Blame makes people hide mistakes. Ask what let the bug through, not who." },
        { t: "Nothing, it's fixed", why: "Then it happens again. Every incident should make the system stronger." }] }] },
  { id: "disk", icon: "💾", title: "No space left on device", blurb: "The app crashed and the logs mention a full disk.", steps: [
    { text: "💥 CatShop's API crashed. Its last log line says <code>No space left on device</code>. What do you run first?",
      choices: [
        { t: "<code>df -h</code> to see which disk is full", ok: true, why: "df shows free space per filesystem. Confirm the problem before fixing it." },
        { t: "Reboot the server", why: "A full disk is still full after a reboot. The app will crash again." },
        { t: "<code>rm -rf /tmp /var</code> to free space fast", why: "/var holds databases, logs and package data. This could destroy the server." }] },
    { text: "🔍 <code>df -h</code> shows <b>/</b> at 100%. <code>du -sh /var/log/*</code> shows <b>app.log is 38 GB</b>. How do you free space safely?",
      choices: [
        { t: "Empty it with <code>truncate -s 0 /var/log/app.log</code> (save a copy first if you need it)", ok: true, why: "Truncating frees the space even while the app keeps the file open. Deleting an open file doesn't free space until the process restarts." },
        { t: "Delete the database files, they're big too", why: "That's your customers' data! Never free space by deleting things you don't understand." },
        { t: "Order a bigger disk and wait for it", why: "A bigger disk helps later. Right now the app is down, and the log will fill any disk eventually." }] },
    { text: "😮‍💨 The app is back. How do you stop this from happening again?",
      choices: [
        { t: "Set up logrotate and an alert at 80% disk usage", ok: true, why: "Rotation keeps logs small. The alert warns you days before the disk fills." },
        { t: "Remember to check the disk every Monday", why: "Humans forget. Automate it and alert on it." },
        { t: "Turn off logging", why: "Then the next incident is a mystery. Keep logs, just rotate them." }] }] },
  { id: "secret", icon: "🔑", title: "A secret leaked on GitHub", blurb: "A cloud access key was pushed to a public repo.", steps: [
    { text: "😱 A teammate pushed a commit with a <b>cloud access key</b> to a <b>public</b> GitHub repo 10 minutes ago. What's the first move?",
      choices: [
        { t: "Revoke the key in the cloud console right now, then make a new one", ok: true, why: "Bots scan GitHub for keys within minutes. Only revoking the key makes it useless." },
        { t: "Delete the commit and force-push", why: "Too late. Bots and forks may already have it, and the key still works." },
        { t: "Make the repo private", why: "It was public, so assume it's already copied. The key still works until you revoke it." }] },
    { text: "🔒 The old key is revoked. What do you check next?",
      choices: [
        { t: "The cloud audit logs (like AWS CloudTrail) for anything that key did", ok: true, why: "Find out if someone used it: new servers, new users, data downloads." },
        { t: "Nothing, the key is dead now", why: "Attackers often create their own keys or servers while they have access. Check the logs." },
        { t: "Ask the teammate to promise not to do it again", why: "Promises don't scale. You still need to know if the key was abused." }] },
    { text: "🛡️ The logs are clean. Phew! How do you prevent the next leak?",
      choices: [
        { t: "Turn on secret scanning and a pre-commit hook, and keep keys in a secrets manager", ok: true, why: "Tools catch keys before they're pushed, and apps read secrets at runtime instead of from code." },
        { t: "Put a note in the README: “don't commit keys”", why: "Everyone has a bad day. Automated checks catch what people miss." },
        { t: "Make every repo private", why: "Private repos leak too (laptops, forks, logs). Keep keys out of code entirely." }] }] }
];
function openStories() {
  const done = Store.data.stories || {};
  openOverlay(h("div", { class: "card modal" },
    h("div", { class: "eyebrow" }, "Incident stories"),
    h("h2", {}, "📖 What would you do?"),
    h("p", {}, `Real situations DevOps engineers face. Pick the best move at each step. +${STORY_XP} XP and 🪙 ${STORY_COINS} the first time you finish one.`),
    h("div", { class: "story-list" }, STORIES.map(s => h("button", { class: "story-pick" + (done[s.id] ? " done" : ""), type: "button", onclick: () => runStory(s) },
      h("span", { class: "story-ic" }, s.icon),
      h("span", {}, h("b", {}, s.title), h("small", {}, s.blurb)),
      h("span", { class: "story-st" }, done[s.id] ? "✓" : "▶")))),
    h("div", { class: "modal-actions" }, h("button", { class: "btn", type: "button", onclick: closeOverlay }, "Close"))));
}
function runStory(s) {
  let i = 0, first = 0;
  const step = () => {
    const st = s.steps[i]; let wrong = 0;
    const box = h("div", { class: "quiz-opts story-opts" }), note = h("p", { class: "daily-note" }), foot = h("div", { class: "modal-actions" });
    shuffle(st.choices).forEach(c => box.append(h("button", { class: "opt", type: "button", html: c.t, onclick: e => {
      const b = e.currentTarget;
      if (c.ok) {
        if (!wrong) first++;
        b.classList.add("right"); [...box.children].forEach(x => (x.disabled = true)); Sfx.play("good");
        note.innerHTML = `<b>Good call!</b> ${c.why}`;
        foot.append(h("button", { class: "btn btn-go", type: "button", onclick: () => { i++; i < s.steps.length ? step() : end(); } }, i + 1 < s.steps.length ? "What happens next →" : "Finish"));
        foot.lastChild.focus({ preventScroll: true });
      } else { wrong++; b.classList.add("wrong"); b.disabled = true; Sfx.play("bad"); note.innerHTML = `<b>Hmm.</b> ${c.why} Try another move.`; }
    } })));
    openOverlay(h("div", { class: "card modal story" },
      h("div", { class: "eyebrow" }, `${s.icon} ${s.title} · step ${i + 1} of ${s.steps.length}`),
      h("p", { class: "story-text", html: st.text }), box, note, foot));
  };
  const end = () => {
    const firstTime = !(Store.data.stories || {})[s.id];
    (Store.data.stories || (Store.data.stories = {}))[s.id] = Date.now();
    const gain = firstTime ? STORY_XP : PRACTICE_XP;
    if (firstTime) addCoins(STORY_COINS);
    const log = dayLog(); log.practice = (log.practice || 0) + 1;
    addXp(gain); Sfx.play("win"); Confetti.fire();
    openOverlay(h("div", { class: "card modal" },
      h("div", { class: "eyebrow" }, "Incident resolved"),
      h("h2", {}, first === s.steps.length ? "Flawless! You'd be great on call 😎" : "Incident resolved! 🎉"),
      h("div", { class: "xp-gain" }, `${first}/${s.steps.length} best moves on the first try · +${gain} XP${firstTime ? ` · +🪙 ${STORY_COINS}` : ""}`),
      h("div", { class: "modal-actions" },
        h("button", { class: "btn", type: "button", onclick: openStories }, "More stories"),
        h("button", { class: "btn btn-go", type: "button", onclick: () => { closeOverlay(); if (App.screen === "home") App.renderHome(); } }, "Done"))));
  };
  step();
}

/* ---------- backup & restore (progress lives in this browser only) ---------- */
function backupCode() { return btoa(unescape(encodeURIComponent(JSON.stringify(Store.data)))); }
function restoreCode(code) {
  const d = JSON.parse(decodeURIComponent(escape(atob(String(code).trim()))));
  if (!d || typeof d !== "object" || typeof d.xp !== "number" || typeof d.levels !== "object") throw new Error("not a DevOps Quest backup");
  Store.data = Object.assign(Store.fresh(), d);
  Store.data.pg = Object.assign(Store.fresh().pg, d.pg || {});
  Store.save();
}
function openBackup() {
  const out = h("textarea", { class: "backup-box", readonly: true, rows: 3, "aria-label": "Your backup code" });
  out.value = backupCode();
  const inp = h("textarea", { class: "backup-box", rows: 3, placeholder: "Paste a backup code here", "aria-label": "Backup code to restore" });
  const msg = h("p", { class: "daily-note" });
  openOverlay(h("div", { class: "card modal" },
    h("div", { class: "eyebrow" }, "Backup & restore"),
    h("h2", {}, "💾 Move your progress"),
    h("p", {}, "Your progress is saved in this browser only. Copy this code to keep it safe, or paste it on another device."),
    out,
    h("div", { class: "modal-actions" }, h("button", { class: "btn btn-go", type: "button", onclick: async () => {
      try { await navigator.clipboard.writeText(out.value); toast("Backup code copied!"); } catch (e) { out.select(); toast("Select the code and copy it."); }
    } }, "Copy backup code")),
    h("h3", { class: "profile-h" }, "Restore"), inp,
    h("div", { class: "modal-actions" }, h("button", { class: "btn btn-coral", type: "button", onclick: () => {
      try { restoreCode(inp.value); closeOverlay(); App.refreshPips(); App.show("home"); toast("Progress restored!"); }
      catch (e) { msg.innerHTML = "<b>That code didn't work.</b> Make sure you pasted the whole thing."; }
    } }, "Replace my progress with this code")),
    msg,
    h("div", { class: "modal-actions" }, h("button", { class: "btn", type: "button", onclick: () => App.openProfile() }, "Back"))));
}

/* ---------- install as an app + daily reminders (service worker; free, no server) ---------- */
let installPrompt = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installPrompt = e; });
const canSW = () => "serviceWorker" in navigator && location.protocol.startsWith("http");
if (canSW()) addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
// The service worker can't read localStorage, so the bits it needs go into Cache Storage.
async function syncReminderState() {
  if (!canSW() || !("caches" in window)) return;
  try {
    const c = await caches.open("dq-state");
    await c.put("__state", new Response(JSON.stringify({ remind: !!Store.data.remind, lastDay: Store.data.lastDay, streak: liveStreak() }), { headers: { "content-type": "application/json" } }));
  } catch (e) {}
}
async function setReminders(on) {
  if (!on) { Store.data.remind = false; Store.save(); syncReminderState(); return "off"; }
  if (!("Notification" in window)) return "unsupported";
  const p = await Notification.requestPermission();
  if (p !== "granted") return "denied";
  Store.data.remind = true; Store.save(); await syncReminderState();
  try {
    const reg = await navigator.serviceWorker.ready;
    if (reg.periodicSync) { await reg.periodicSync.register("streak-reminder", { minInterval: 6 * 3600e3 }); return "on"; }
  } catch (e) {}
  return "page-only";
}
// While the page is open in the evening, a gentle nudge if nothing was learned today.
function eveningNudge() {
  if (!Store.data.remind || learnedToday() || new Date().getHours() < 18 || Store.data.nudged === todayStr()) return;
  Store.data.nudged = todayStr(); Store.save();
  setTimeout(() => toast(liveStreak() ? `🔥 Don't lose your ${liveStreak()}-day streak! One quick level is enough.` : "🌙 Still time to learn something today!"), 2500);
}
function openAppSettings() {
  const status = h("p", { class: "daily-note" });
  const remindBtn = h("button", { class: "btn " + (Store.data.remind ? "" : "btn-go"), type: "button", onclick: async () => {
    const r = await setReminders(!Store.data.remind);
    status.innerHTML = { on: "<b>Reminders on.</b> Pip will nudge you in the evening if you haven't learned anything yet.",
      "page-only": "<b>Reminders on.</b> Your browser only allows them while DevOps Quest is open. Install the app (Chrome/Edge) for background reminders.",
      off: "Reminders off.", denied: "<b>Notifications are blocked.</b> Allow them in your browser's site settings, then try again.",
      unsupported: "This browser doesn't support notifications." }[r];
    remindBtn.textContent = Store.data.remind ? "Turn reminders off" : "Turn on daily reminders";
    remindBtn.classList.toggle("btn-go", !Store.data.remind);
  } }, Store.data.remind ? "Turn reminders off" : "Turn on daily reminders");
  const installBtn = installPrompt ? h("button", { class: "btn btn-go", type: "button", onclick: async () => {
    installPrompt.prompt(); const r = await installPrompt.userChoice; installPrompt = null;
    installBtn.disabled = true; installBtn.textContent = r.outcome === "accepted" ? "Installed ✓" : "Install";
  } }, "📲 Install DevOps Quest") : null;
  openOverlay(h("div", { class: "card modal" },
    h("div", { class: "eyebrow" }, "App & reminders"),
    h("h2", {}, "📲 Make it a daily habit"),
    h("p", {}, installBtn ? "Install DevOps Quest like an app: its own icon, full screen, and it works offline." :
      "To install: open the browser menu and pick “Install app” or “Add to Home Screen”. On iPhone, use Share → Add to Home Screen."),
    installBtn ? h("div", { class: "modal-actions" }, installBtn) : null,
    h("h3", { class: "profile-h" }, "🔔 Streak reminders"),
    h("p", {}, "A friendly evening nudge from Pip on days you haven't learned anything yet."),
    h("div", { class: "modal-actions" }, remindBtn), status,
    h("div", { class: "modal-actions" }, h("button", { class: "btn", type: "button", onclick: () => App.openProfile() }, "Back"))));
}
