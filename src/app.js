/* ===================== level runner ===================== */
function makeApi(level) {
  const timers = [];
  const max = level.hearts || 3;
  let cap = 3;
  const api = {
    alive: true, hearts: max, maxHearts: max, stage: $("#stage"), combo: 0, maxCombo: 0,
    say: (t, m) => Guide.say(t, m),
    good(msg) {
      Sfx.play("good");
      api.combo++; api.maxCombo = Math.max(api.maxCombo, api.combo);
      showCombo(api.combo);
      Guide.say(`<b>${pickOne(CHEERS)}</b> ${msg || ""}`, "happy");
    },
    bad(msg, cost = 1) {
      if (!api.alive) return;
      Sfx.play("bad");
      if (api.combo >= 3) toast(`Combo broken at ×${api.combo}!`);
      api.combo = 0; showCombo(0);
      api.hearts = Math.max(0, api.hearts - cost);
      renderHearts(api, true);
      Guide.say(msg || "Oops!", "sad");
      if (api.hearts <= 0) { api.alive = false; timers.push(setTimeout(() => Run.lose(), 1100)); }
    },
    timeout(fn, ms) { const t = setTimeout(() => { if (api.alive) fn(); }, ms); timers.push(t); return t; },
    interval(fn, ms) { const t = setInterval(() => { if (api.alive) fn(); else clearInterval(t); }, ms); timers.push(t); return t; },
    setRound(n, total) { const r = $("#round-tag"); r.hidden = total < 2; r.textContent = `Round ${n} of ${total}`; },
    capStars(n) { cap = Math.min(cap, n); },
    win() {
      if (!api.alive) return;
      api.alive = false;
      const hs = api.hearts === max ? 3 : api.hearts >= max / 2 ? 2 : 1;
      Run.finish(Math.max(1, Math.min(cap, hs)), api.maxCombo);
    },
    kill() { api.alive = false; timers.forEach(t => { clearTimeout(t); clearInterval(t); }); }
  };
  return api;
}
function showCombo(n) {
  const el = $("#combo");
  if (n < 2) { el.hidden = true; return; }
  el.hidden = false; el.textContent = `Combo ×${n}`;
  el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump");
  el.classList.toggle("hot", n >= 5);
}
function countUp(el, to, delay = 0) {
  if (!to || matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = to; return; }
  const start = performance.now() + delay, dur = 700;
  const step = now => { const k = Math.min(1, Math.max(0, (now - start) / dur)); el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function renderHearts(api, popLast) {
  const el = $("#hearts"); el.innerHTML = "";
  for (let i = 0; i < api.maxHearts; i++) el.append(h("span", { class: (i >= api.hearts ? "lost" : "") + (popLast && i === api.hearts ? " pop" : "") }, "❤️"));
  el.setAttribute("aria-label", `${api.hearts} of ${api.maxHearts} hearts left`);
}

const Run = {
  idx: -1, api: null,
  start(i, { skipLesson = false } = {}) {
    this.stop();
    this.idx = i;
    const lv = LEVELS[i];
    App.track = lv.track; Store.data.lastTrack = lv.track.id; Store.save();
    App.show("level");
    $("#lvl-title").textContent = `${lv.pos + 1}. ${lv.title}`;
    $("#round-tag").hidden = true;
    $("#hearts").hidden = true;
    $("#combo").hidden = true;
    window.scrollTo(0, 0);
    if (skipLesson || !lv.lesson || !lv.lesson.length) this.play(); else this.lesson(0);
  },
  lesson(k) {
    const lv = LEVELS[this.idx], cards = lv.lesson, c = cards[k];
    const s = $("#stage"); s.innerHTML = "";
    const lines = ["Let me explain!", "Here's the next bit.", "Still with me? You're doing great!", "Almost there!", "Nearly done!"];
    Guide.say(k === 0 ? `<b>Why this matters:</b> ${esc(lv.why)}` :
      k === cards.length - 1 ? "Last card. Then it's game time!" : lines[Math.min(k, lines.length - 1)], "normal");
    const last = k === cards.length - 1;
    s.append(h("div", { class: "card lesson-card pop" },
      h("div", { class: "eyebrow" }, lv.topic),
      h("div", { class: "lesson-pic", html: c.pic }),
      h("h2", { class: "lesson-title" }, c.title),
      h("p", { class: "lesson-text", html: c.text }),
      h("div", { class: "dots", "aria-hidden": "true" }, cards.map((_, j) => h("span", { class: "dot" + (j === k ? " on" : "") }))),
      h("div", { class: "lesson-nav" },
        k > 0 ? h("button", { class: "btn btn-small", type: "button", onclick: () => { Sfx.play("click"); this.lesson(k - 1); } }, "← Back") : null,
        h("button", { class: "btn btn-go", type: "button", onclick: () => { Sfx.play("pop"); last ? this.play() : this.lesson(k + 1); } }, last ? "Start the game" : "Next →")),
      !last ? h("button", { class: "link-btn lesson-skip", type: "button", onclick: () => this.play() }, "I know this, skip to the game") : null));
  },
  play() {
    const lv = LEVELS[this.idx];
    this.api?.kill();
    this.api = makeApi(lv);
    $("#hearts").hidden = false;
    renderHearts(this.api);
    $("#stage").innerHTML = "";
    window.scrollTo(0, 0);
    Sfx.play("pop");
    lv.game(this.api);
  },
  stop() { this.api?.kill(); this.api = null; overlayBack = null; closeOverlay(); },
  finish(stars, maxCombo = 0) {
    const lv = LEVELS[this.idx];
    const old = Store.data.levels[lv.id];
    const oldStars = old && old.status === "done" ? old.stars : 0;
    const rankBefore = rankOf(Store.data.xp);
    let gain = 0, comboBonus = 0;
    if (!old || old.status !== "done") gain += 50;
    if (stars > oldStars) gain += (stars - oldStars) * 50;
    if (gain) { comboBonus = Math.min(maxCombo, 10) * 5; gain += comboBonus; }
    Store.data.levels[lv.id] = { status: "done", stars: Math.max(stars, oldStars) };
    Store.data.bestCombo = Math.max(Store.data.bestCombo || 0, maxCombo);
    Store.data.xp += gain; Store.save();
    touchStreak();
    const rankAfter = rankOf(Store.data.xp);
    Sfx.play("win"); Confetti.fire();
    this.showResult(stars, gain, { comboBonus, maxCombo, rankUp: rankAfter.i > rankBefore.i ? rankAfter : null });
    announceAchievements();
  },
  showResult(stars, gain, extra = {}) {
    const lv = LEVELS[this.idx], idx = this.idx, t = lv.track;
    const nextIdx = lv.pos + 1 < t.idx.length ? t.idx[lv.pos + 1] : -1;
    const claim = trackComplete(t) && !Store.data.rewards[t.id];
    const titles = ["", "Level cleared!", "Great work!", "Perfect!"];
    const again = () => this.showResult(stars, gain, extra);
    let main;
    if (claim) main = h("button", { class: "btn btn-go glow", type: "button", onclick: () => openChest(t.id, () => App.show("map")) }, `Open your ${t.name} reward`);
    else if (nextIdx >= 0) main = h("button", { class: "btn btn-go", type: "button", onclick: () => this.start(nextIdx) }, "Next level →");
    else main = h("button", { class: "btn btn-go", type: "button", onclick: () => { closeOverlay(); App.show("map"); } }, "Back to the map");
    openOverlay(h("div", { class: "card modal" },
      h("div", { class: "eyebrow" }, `${t.name} · Level ${lv.pos + 1} · ${lv.title}`),
      h("h2", {}, titles[stars]),
      h("div", { class: "big-stars", "aria-label": `${stars} of 3 stars` }, [1, 2, 3].map(n => h("span", { class: n <= stars ? "" : "off" }, "★"))),
      h("div", { class: "xp-gain" }, gain ? `+${gain} XP` : "No new XP (you already had these stars)",
        extra.comboBonus ? h("small", {}, ` (incl. ×${extra.maxCombo} combo bonus)`) : null),
      extra.rankUp ? h("div", { class: "rankup pop" }, h("div", {}, h("small", {}, "RANK UP!"), h("b", {}, extra.rankUp.name)),
        extra.rankUp.gear ? h("small", {}, `New gear: ${GEAR[extra.rankUp.gear].name}`) : null) : null,
      h("div", { class: "recap-title" }, "What you learned"),
      h("ul", { class: "recap" }, lv.recap.map(r => h("li", {}, r))),
      !claim && nextIdx < 0 && !trackComplete(t) ? h("p", { class: "tip" }, `Play every level of the ${t.name} track (no skips) to unlock its reward chest.`) : null,
      h("div", { class: "modal-actions" },
        h("button", { class: "btn", type: "button", onclick: () => App.openLab(idx, again) }, "Try it for real"),
        main),
      h("button", { class: "link-btn", type: "button", onclick: () => { closeOverlay(); App.show("map"); } }, "Back to the map")));
  },
  lose() {
    Sfx.play("lose");
    const idx = this.idx;
    const pipBox = h("div", { class: "lose-pip pip", html: pipSVG() });
    openOverlay(h("div", { class: "card modal" }, pipBox,
      h("h2", {}, "Out of hearts!"),
      h("p", {}, "That's OK. Every DevOps engineer breaks things sometimes. What matters is that we learn and try again!"),
      h("div", { class: "modal-actions" },
        h("button", { class: "btn", type: "button", onclick: () => this.start(idx) }, "Read the lesson again"),
        h("button", { class: "btn btn-go", type: "button", onclick: () => this.start(idx, { skipLesson: true }) }, "Try again")),
      h("button", { class: "link-btn", type: "button", onclick: () => App.skip(idx) }, "Skip this level for now")));
    setPipMood(pipBox, "sad");
  }
};

/* ===================== overlays ===================== */
let lastFocus = null, overlayBack = null;
function openOverlay(node, back) {
  const o = $("#overlay");
  lastFocus = document.activeElement; overlayBack = back || null;
  o.innerHTML = ""; o.append(node); o.hidden = false; o.scrollTop = 0;
  const first = node.querySelector(".btn-go") || node.querySelector("button");
  if (first) first.focus({ preventScroll: true });
}
function closeOverlay() {
  const o = $("#overlay"); o.hidden = true; o.innerHTML = "";
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
  const b = overlayBack; overlayBack = null; if (b) b();
}

/* ===================== app ===================== */
const SCREENS = ["home", "map", "level", "playground", "playbook", "glossary"];
const App = {
  screen: "home", track: TRACKS[0],
  status(i) { return Store.data.levels[LEVELS[i].id] || null; },
  unlocked(i) {
    const lv = LEVELS[i], t = lv.track;
    return lv.pos === 0 || !!Store.data.openAll[t.id] || !!this.status(t.idx[lv.pos - 1]) || !!this.status(i);
  },
  currentIdx(t = this.track) { for (const i of t.idx) if (!this.status(i)) return i; return -1; },
  show(name, trackId) {
    if (trackId) this.track = trackById(trackId) || this.track;
    this.screen = name;
    for (const s of SCREENS) $("#screen-" + s).hidden = s !== name;
    const tabOf = name === "map" || name === "level" ? "home" : name;
    document.querySelectorAll(".tab").forEach(t => t.classList.toggle("on", t.dataset.tab === tabOf));
    document.body.dataset.theme = name === "map" || name === "level" ? this.track.theme : name === "playground" ? "lab" : "meadow";
    if (name !== "level") Run.stop();
    if (name === "home") { this.renderHome(); window.scrollTo(0, 0); }
    if (name === "map") { this.renderMap(); window.scrollTo(0, 0); }
    if (name === "playground") { renderPlayground(); window.scrollTo(0, 0); }
    if (name === "playbook") { renderPlaybook(); window.scrollTo(0, 0); }
    if (name === "glossary") { renderGlossary(); window.scrollTo(0, 0); }
    const want = name === "map" || name === "level" ? "#track/" + this.track.id : "#" + name;
    if (location.hash !== want) { this._skipRoute = true; location.hash = want; }
    this.renderStats();
  },
  route() {
    if (this._skipRoute) { this._skipRoute = false; return; }
    const r = (location.hash || "").slice(1);
    if (r.startsWith("track/") && trackById(r.slice(6))) return this.show("map", r.slice(6));
    if (r === "map") return this.show("map");
    this.show(SCREENS.includes(r) && r !== "level" && r !== "map" ? r : "home");
  },
  renderStats() {
    const rk = rankOf(Store.data.xp);
    $("#stat-xp").textContent = Store.data.xp;
    $("#stat-streak").textContent = Store.data.streak || 0;
    $("#rank-ic").textContent = rk.icon; $("#rank-name").textContent = rk.name;
    $("#btn-sound").textContent = Store.data.sound ? "🔊" : "🔇";
    $("#btn-sound").setAttribute("aria-pressed", String(Store.data.sound));
  },
  refreshPips() {
    Guide.pip.innerHTML = pipSVG();
    if (this.screen === "home") this.renderHome();
  },

  /* ---------- home ---------- */
  renderHome() {
    const root = $("#home"); root.innerHTML = "";
    const rk = rankOf(Store.data.xp), name = Store.data.name;
    const last = trackById(Store.data.lastTrack);
    const lastCur = last ? this.currentIdx(last) : -1;
    const recommend = TRACKS.find(t => !trackComplete(t)) || TRACKS[2];
    const recCur = this.currentIdx(recommend);
    const main = last && lastCur >= 0
      ? h("button", { class: "btn btn-go", type: "button", onclick: () => Run.start(lastCur) }, `▶ Continue: ${LEVELS[lastCur].title}`)
      : h("button", { class: "btn btn-go", type: "button", onclick: () => this.show("map", recommend.id) }, `▶ Start the ${recommend.name} track`);

    // 1) compact hero
    root.append(h("section", { class: "hero2 card" },
      h("div", { class: "pip hero2-pip", html: pipSVG() }),
      h("div", { class: "hero2-text" },
        h("div", { class: "eyebrow" }, name ? `Welcome back, ${name}` : "Hi, I'm Pip"),
        h("h1", {}, "Learn DevOps by doing"),
        h("p", {}, "Short lessons, quick games, and real labs. Pick a track, finish it, open its reward chest."),
        h("div", { class: "hero2-actions" }, main, recCur < 0 && !(last && lastCur >= 0) ? null : null)),
      h("button", { class: "hero2-rank", type: "button", onclick: () => this.openProfile(), "aria-label": "Open your profile" },
        h("b", {}, rk.name),
        h("div", { class: "progress" }, h("i", { style: `width:${Math.round(rk.pct * 100)}%` })),
        h("small", {}, rk.next ? `${rk.next.xp - Store.data.xp} XP to ${rk.next.name}` : "Max rank"))));

    // 2) tracks
    root.append(h("h2", { class: "home-sub" }, "Choose your path"));
    const grid = h("div", { class: "tracks" });
    TRACKS.forEach((t, ti) => {
      const done = t.levels.filter(id => Store.data.levels[id]).length, total = t.levels.length;
      const complete = trackComplete(t), claimed = !!Store.data.rewards[t.id];
      const cur = this.currentIdx(t);
      const go = () => { Sfx.play("pop"); Store.data.lastTrack = t.id; Store.save(); this.show("map", t.id); };
      grid.append(h("article", { class: `tcard t-${t.theme}` + (t === recommend && !claimed ? " rec" : ""), style: `--tc:${t.color}` },
        h("div", { class: "tscene", "aria-hidden": "true" }, h("span", { class: "tscene-big" }, t.icon)),
        h("div", { class: "tbody" },
          h("div", { class: "tmeta" }, h("span", {}, `Track ${ti + 1} · ${total} levels`),
            t === recommend && !claimed ? h("span", { class: "tbadge" }, done ? "In progress" : ti === 0 ? "Start here" : "Up next") : null),
          h("h3", {}, t.name),
          h("p", { class: "tfor" }, t.forWho),
          h("p", { class: "ttopics" }, t.tagline),
          h("div", { class: "lvl-dots", "aria-label": `${done} of ${total} levels done` }, t.idx.map((i, k) => {
            const s = this.status(i), lv = LEVELS[i];
            return h("span", { class: "lvl-dot" + (s ? " " + s.status : "") + (i === cur ? " cur" : ""), title: `${k + 1}. ${lv.title}` });
          }), h("small", {}, `${done}/${total}`)),
          h("div", { class: "tfoot" },
            h("span", { class: "treward-mini", title: `${t.reward.badgeName} + ${GEAR[t.reward.gear].name} + ${t.reward.xp} XP` },
              claimed ? "Reward earned" : `Reward: badge, Pip hat, +${t.reward.xp} XP`),
            complete && !claimed
              ? h("button", { class: "btn btn-sun", type: "button", onclick: () => openChest(t.id, () => this.renderHome()) }, "Open reward")
              : h("button", { class: "btn " + (t === recommend ? "btn-go" : ""), type: "button", onclick: go }, done === 0 ? "Start" : cur >= 0 ? "Continue" : "Open map")))));
    });
    root.append(grid);

    // 3) secondary: daily challenge + playground
    const nDone = pgDone();
    root.append(h("h2", { class: "home-sub" }, "More to do"),
      h("div", { class: "home-more" },
        this.dailyCard(),
        h("article", { class: "card pg-mini" },
          h("div", { class: "eyebrow" }, "Playground"),
          h("h3", {}, "Ship a real app to a live URL"),
          h("p", {}, "Write the Dockerfile and CI/CD yourself, deploy to the cloud. The page checks your work for real."),
          h("div", { class: "pg-mini-foot" },
            h("div", { class: "progress" }, h("i", { style: `width:${nDone / PG_MISSIONS.length * 100}%` })),
            h("small", {}, `${nDone}/${PG_MISSIONS.length} missions`)),
          h("a", { class: "btn", href: "#playground" }, nDone ? "Continue" : "Open Playground"))));

    // 4) one quiet line to the trophy room
    const badges = Object.keys(Store.data.rewards).length, ach = Object.keys(Store.data.ach).length;
    root.append(h("button", { class: "trophy-line", type: "button", onclick: () => this.openProfile() },
      h("span", {}, `Trophy room · ${badges}/${TRACKS.length + 1} badges · ${ach}/${ACHIEVEMENTS.length} achievements`), h("b", {}, "Open →")));
  },
  dailyCard() {
    const { day, i } = dailyPick(), q = DAILY_QS[i];
    const st = Store.data.daily && Store.data.daily.day === day ? Store.data.daily : null;
    const card = h("section", { class: "card daily" },
      h("div", { class: "eyebrow" }, "Daily question · +30 XP"), h("h3", {}, q.q));
    const box = h("div", { class: "daily-opts" });
    const note = h("p", { class: "daily-note" });
    const finish = ok => {
      Store.data.daily = { day, ok }; if (ok) Store.data.xp += 30;
      Store.save(); touchStreak(); this.renderStats();
      ok ? (Sfx.play("good"), toast("Daily question done! +30 XP")) : Sfx.play("bad");
      announceAchievements();
    };
    shuffle(q.options.map((tx, k) => ({ tx, k }))).forEach(o => {
      const b = h("button", { class: "opt daily-opt" + (st && o.k === 0 ? " right" : ""), type: "button", disabled: !!st, onclick: () => {
        [...box.children].forEach(x => (x.disabled = true));
        if (o.k === 0) { b.classList.add("right"); note.innerHTML = `<b>Correct!</b> ${esc(q.why)} Come back tomorrow for a new one.`; finish(true); }
        else { b.classList.add("wrong"); [...box.children].find(x => x.textContent === q.options[0]).classList.add("right"); note.innerHTML = `<b>Not this time.</b> ${esc(q.why)} New question tomorrow!`; finish(false); }
      } }, o.tx);
      box.append(b);
    });
    if (st) note.innerHTML = st.ok ? `<b>Done for today!</b> ${esc(q.why)}` : `<b>Answer:</b> ${esc(q.options[0])}. ${esc(q.why)} New question tomorrow!`;
    card.append(box, note);
    return card;
  },
  openWardrobe() {
    const grid = h("div", { class: "wardrobe" });
    const how = id => {
      const t = TRACKS.find(x => x.reward.gear === id); if (t) return `Finish the ${t.name} track`;
      if (id === PG_REWARD.gear) return "Finish the Playground";
      const r = RANKS.find(x => x.gear === id); return r ? `Reach rank ${r.icon} ${r.name}` : "";
    };
    Object.entries(GEAR).forEach(([id, g]) => {
      const ok = gearUnlocked(id), on = Store.data.gear === id;
      grid.append(h("button", { class: "gear" + (on ? " on" : "") + (ok ? "" : " locked"), type: "button", disabled: !ok,
        onclick: () => { wearGear(id); Sfx.play("pop"); this.openWardrobe(); } },
        h("div", { class: "pip", html: pipSVG(id), style: ok ? "" : "filter:grayscale(1) opacity(.45)" }),
        h("b", {}, g.name), h("small", {}, on ? "Wearing" : ok ? "Tap to wear" : how(id))));
    });
    openOverlay(h("div", { class: "card modal wardrobe-modal" },
      h("div", { class: "eyebrow" }, "Pip's wardrobe"), h("h2", {}, "Dress Pip"),
      h("p", {}, "Unlock gear by finishing tracks, the Playground, and ranking up."),
      grid, h("div", { class: "modal-actions" }, h("button", { class: "btn btn-go", type: "button", onclick: () => this.openProfile() }, "Done"))));
  },
  openProfile() {
    const xp = Store.data.xp, rk = rankOf(xp), gs = gameStats();
    const shelf = h("div", { class: "shelf" });
    [...TRACKS.map(t => ({ key: t.id, ...t.reward, label: t.name + " track" })), { key: "playground", ...PG_REWARD, label: "Playground" }].forEach(b => {
      const got = !!Store.data.rewards[b.key];
      shelf.append(h("button", { class: "trophy-slot" + (got ? " got" : ""), type: "button", title: got ? b.badgeName : `Finish the ${b.label}`,
        onclick: () => { if (got) openChest(b.key, () => this.openProfile()); } },
        h("span", {}, got ? b.badge : "🔒"), h("small", {}, got ? b.badgeName : `Finish the ${b.label}`)));
    });
    const achList = h("div", { class: "ach-grid" }, ACHIEVEMENTS.map(a => {
      const got = !!Store.data.ach[a.id];
      return h("div", { class: "ach" + (got ? " got" : "") }, h("span", {}, got ? a.icon : "🔒"), h("b", {}, a.name), h("small", {}, a.desc));
    }));
    const resetBox = h("div", { class: "pg-ask", hidden: true },
      h("p", {}, "Clear all stars, XP, rewards, gear and Playground/Playbook progress? This can't be undone."),
      h("div", { class: "pg-ask-btns" },
        h("button", { class: "btn btn-small btn-coral", type: "button", onclick: () => { Store.reset(); try { localStorage.removeItem("devopsquest.pbsteps"); } catch (e) {} closeOverlay(); this.refreshPips(); this.show("home"); toast("Progress cleared. Fresh start!"); } }, "Yes, clear everything"),
        h("button", { class: "btn btn-small", type: "button", onclick: () => { resetBox.hidden = true; } }, "Keep my progress")));
    openOverlay(h("div", { class: "card modal profile" },
      h("div", { class: "profile-top" },
        h("div", { class: "pip profile-pip", html: pipSVG() }),
        h("div", { class: "profile-rank" },
          h("div", { class: "eyebrow" }, `${xp} XP`),
          h("h2", {}, rk.name),
          h("div", { class: "progress" }, h("i", { style: `width:${Math.round(rk.pct * 100)}%` })),
          h("small", {}, rk.next ? `${rk.next.xp - xp} XP to ${rk.next.name}` : "Max rank!"))),
      h("div", { class: "profile-stats" },
        [["Levels", `${gs.done}/${LEVELS.length}`], ["Stars", `${gs.stars}/${LEVELS.length * 3}`], ["Streak", `${Store.data.streak || 0} days`], ["Missions", `${pgDone()}/${PG_MISSIONS.length}`]]
          .map(([l, v]) => h("div", {}, h("b", {}, v), h("small", {}, l)))),
      h("h3", { class: "profile-h" }, "Badges"), shelf,
      h("details", { class: "profile-more" }, h("summary", {}, `Achievements (${Object.keys(Store.data.ach).length}/${ACHIEVEMENTS.length})`), achList),
      h("details", { class: "profile-more" }, h("summary", {}, "All ranks"),
        h("ol", { class: "ranks" }, RANKS.map((r, i) => h("li", { class: i < rk.i ? "past" : i === rk.i ? "me" : "" },
          h("span", { class: "rank-n" }, i + 1), h("b", {}, r.name), h("small", {}, `${r.xp} XP${r.gear ? " · unlocks " + GEAR[r.gear].name : ""}`))))),
      h("div", { class: "modal-actions" },
        h("button", { class: "btn", type: "button", onclick: () => this.openWardrobe() }, "Dress Pip"),
        h("button", { class: "btn btn-go", type: "button", onclick: closeOverlay }, "Close")),
      h("button", { class: "link-btn danger", type: "button", onclick: () => { resetBox.hidden = false; } }, "Start over…"), resetBox));
  },
  openRanks() { this.openProfile(); },

  /* ---------- track map ---------- */
  renderTrackHead() {
    const t = this.track, el = $("#track-head"); el.innerHTML = "";
    const done = t.levels.filter(id => Store.data.levels[id]).length, total = t.levels.length;
    el.append(
      h("div", { class: "th-top" },
        h("a", { class: "btn btn-small", href: "#home" }, "← All tracks"),
        h("div", { class: "th-title" }, h("span", { class: "th-ic" }, t.icon), h("div", {}, h("div", { class: "eyebrow" }, t.world), h("h2", {}, `${t.name} track`))),
        h("div", { class: "th-switch" }, TRACKS.filter(x => x !== t).map(x => h("a", { class: "btn btn-small btn-ghost", href: "#track/" + x.id }, x.name)))),
      h("p", { class: "th-story" }, t.story),
      h("div", { class: "progress" }, h("i", { style: `width:${done / total * 100}%` })),
      h("small", { class: "th-prog" }, `${done} of ${total} levels done or skipped · ${trackStars(t)} of ${total * 3} stars`));
  },
  renderBoard() {
    const t = this.track, b = $("#board"); b.innerHTML = "";
    const live = t.id === "pro" && this.status(LEVEL_INDEX.launch)?.status === "done";
    b.append(h("div", { class: "board-head" }, h("h3", {}, "CatShop upgrades"),
      t.id === "pro" ? h("span", { class: "round-tag" + (live ? " live" : "") }, live ? "Live in production" : "Not live yet") : null));
    b.append(h("p", { class: "board-sub" }, "Each level you finish adds a piece to CatShop's path to production."));
    const tiles = h("div", { class: "tiles" });
    t.idx.forEach(i => {
      const lv = LEVELS[i], st = this.status(i);
      tiles.append(h("button", { class: "tile " + (st ? st.status : "todo"), type: "button", title: `Level ${lv.pos + 1}: ${lv.title}`, onclick: () => this.openSheet(i) },
        h("span", {}, lv.part.icon), h("small", {}, lv.part.label)));
    });
    b.append(tiles);
  },
  renderMap() {
    const t = this.track;
    this.renderTrackHead();
    $("#board").hidden = true;
    const wrap = $("#map"); wrap.innerHTML = "";
    const w = wrap.clientWidth || 600, narrow = w < 520;
    const amp = Math.min(w * (narrow ? 0.24 : 0.28), 230), dy = narrow ? 175 : 165;
    let y = 60;
    const pts = t.idx.map((_, k) => { const p = { x: w / 2 + amp * Math.sin(k * 1.15 + 0.4), y }; y += dy; return p; });
    const end = { x: w / 2, y: y + 10 };
    const all = [...pts, end];
    wrap.style.height = (end.y + 150) + "px";
    let d = `M${all[0].x} ${all[0].y}`;
    for (let i = 1; i < all.length; i++) { const a = all[i - 1], b = all[i], my = (b.y - a.y) / 2; d += ` C${a.x} ${a.y + my} ${b.x} ${b.y - my} ${b.x} ${b.y}`; }
    // progress overlay: how far along the road you've come
    const doneCount = t.idx.filter(i => this.status(i)).length;
    wrap.insertAdjacentHTML("beforeend", `<svg class="road" aria-hidden="true"><path d="${d}" class="road-edge"/><path d="${d}" class="road-fill"/><path d="${d}" class="road-done" pathLength="100" style="stroke-dasharray:${doneCount / t.idx.length * 100} 200"/><path d="${d}" class="road-dash"/></svg>`);
    const cur = this.currentIdx();
    t.idx.forEach((i, k) => {
      const lv = LEVELS[i], st = this.status(i), unl = this.unlocked(i), boss = /boss|launch/.test(lv.id);
      const cls = ["node", unl ? "open" : "locked", st ? st.status : "", i === cur ? "current" : "", boss ? "boss-node" : ""].join(" ");
      const x = Math.max(narrow ? 70 : 85, Math.min(w - (narrow ? 70 : 85), pts[k].x));
      wrap.append(h("div", { class: cls, style: `left:${x}px;top:${pts[k].y}px;--c:${lv.color};animation-delay:${k * .05}s` },
        i === cur ? h("div", { class: "here" }, "You are here!") : null,
        h("button", { class: "node-btn", type: "button", "aria-label": `Level ${k + 1}: ${lv.title}${unl ? "" : " (locked)"}`, onclick: () => this.openSheet(i) },
          h("span", { class: "node-num" }, k + 1), h("span", {}, unl ? lv.icon : "🔒"),
          st && st.status === "done" ? h("span", { class: "node-check" }, "✓") : null),
        h("div", { class: "node-label" }, lv.title),
        st && st.status === "done" ? h("div", { class: "node-stars", "aria-label": `${st.stars} stars` }, "★".repeat(st.stars) + "☆".repeat(3 - st.stars))
          : st && st.status === "skipped" ? h("div", { class: "node-stars skipped" }, "skipped") : h("div", { class: "node-stars" })));
    });
    const complete = trackComplete(t), claimed = !!Store.data.rewards[t.id];
    wrap.append(h("div", { class: "node chest-node" + (complete && !claimed ? " current ready" : complete ? " claimed" : " locked"), style: `left:${end.x}px;top:${end.y}px` },
      complete && !claimed ? h("div", { class: "here" }, "Open me!") : null,
      h("button", { class: "node-btn", type: "button", "aria-label": `${t.name} reward chest`, onclick: () => {
        if (complete) openChest(t.id, () => this.renderMap());
        else openOverlay(h("div", { class: "card modal" }, h("h2", {}, `${t.name} reward chest`),
          h("p", {}, `Play every level of this track (skipped ones count as unplayed) to open it. ${t.levels.filter(id => Store.data.levels[id]?.status !== "done").length} to go!`),
          h("p", {}, h("b", {}, "Inside: "), `${t.reward.badgeName}, ${GEAR[t.reward.gear].name} for Pip, +${t.reward.xp} XP, the title "${t.reward.title}" and a certificate.`),
          h("div", { class: "modal-actions" }, h("button", { class: "btn btn-go", type: "button", onclick: closeOverlay }, "Keep going"))));
      } }, claimed ? t.reward.badge : "🎁"),
      h("div", { class: "node-label" }, claimed ? t.reward.badgeName : "Reward chest")));
  },
  openLab(i, back) {
    const lv = LEVELS[i];
    openOverlay(h("div", { class: "card modal lab" },
      
      h("div", { class: "eyebrow" }, `${lv.track.name} · Level ${lv.pos + 1} · ${lv.title}`),
      h("h2", {}, "Try it for real"),
      h("p", {}, "The game showed you the idea. Doing it on your own computer (or a cheap practice server) is how it sticks."),
      h("ol", { class: "lab-steps" }, lv.lab.map(s => h("li", {}, h("p", { html: s.t }), s.c ? codeBlock("Terminal / file", s.c) : null))),
      h("div", { class: "modal-actions" },
        h("button", { class: "btn btn-go", type: "button", onclick: closeOverlay }, "Done"))), back);
  },
  openSheet(i) {
    Sfx.play("click");
    const lv = LEVELS[i], st = this.status(i), unl = this.unlocked(i), t = lv.track;
    if (!unl) {
      const prev = LEVELS[t.idx[lv.pos - 1]];
      openOverlay(h("div", { class: "card modal" },
        h("h2", {}, "Locked"),
        h("p", {}, `Play or skip "${prev.title}" first to open this level.`),
        h("p", { class: "cert-note" }, "Already know this stuff? Unlock the whole track and jump around. (The reward chest still needs every level played.)"),
        h("div", { class: "modal-actions" },
          h("button", { class: "btn", type: "button", onclick: () => { Store.data.openAll[t.id] = true; Store.save(); closeOverlay(); this.renderMap(); toast(`Every ${t.name} level is open!`); } }, "Unlock the track"),
          h("button", { class: "btn btn-go", type: "button", onclick: () => { closeOverlay(); const c = this.currentIdx(); this.openSheet(c < 0 ? t.idx[0] : c); } }, "Go to my level")),
        h("div", { class: "sheet-links" }, h("button", { class: "link-btn", type: "button", onclick: () => this.openLab(i) }, "Peek at the lab"))));
      return;
    }
    openOverlay(h("div", { class: "card modal" },
      h("div", { class: "eyebrow" }, `${t.name} · Level ${lv.pos + 1} of ${t.idx.length}`),
      h("h2", {}, `${lv.icon} ${lv.title}`),
      h("p", { class: "sheet-topic" }, lv.topic),
      h("div", { class: "why-box sheet-why" }, h("b", {}, "Why it matters"), h("p", {}, lv.why)),
      h("ul", { class: "sheet-list" },
        h("li", {}, h("b", {}, "Learn: "), `${lv.lesson.length} short cards`),
        h("li", {}, h("b", {}, "Play: "), lv.gameName),
        h("li", {}, h("b", {}, "Try it for real: "), `${lv.lab.length} hands-on steps on your own computer`)),
      st && st.status === "done" ? h("p", { class: "node-stars" }, "Your best: " + "★".repeat(st.stars) + "☆".repeat(3 - st.stars)) : null,
      st && st.status === "skipped" ? h("p", { class: "cert-note" }, "You skipped this level. Play it any time.") : null,
      h("div", { class: "modal-actions" },
        st ? h("button", { class: "btn", type: "button", onclick: () => Run.start(i, { skipLesson: true }) }, "Game only") : null,
        h("button", { class: "btn btn-go", type: "button", onclick: () => Run.start(i) }, st ? "Play again" : "Start")),
      h("div", { class: "sheet-links" },
        h("button", { class: "link-btn", type: "button", onclick: () => this.openLab(i, () => this.openSheet(i)) }, "Open the real-world lab"),
        !st || st.status !== "done" ? h("button", { class: "link-btn", type: "button", onclick: () => this.skip(i) }, "Skip this level") : null)));
  },
  skip(i) {
    const lv = LEVELS[i], st = Store.data.levels[lv.id], t = lv.track;
    if (!st || st.status !== "done") { Store.data.levels[lv.id] = { status: "skipped", stars: 0 }; Store.save(); }
    this.track = t;
    closeOverlay(); this.show("map");
    toast(lv.pos + 1 < t.idx.length ? `Skipped "${lv.title}". The next level is open! Come back any time.` : `Skipped "${lv.title}".`);
  },
  askReset() {
    openOverlay(h("div", { class: "card modal" },
      h("h2", {}, "Start over?"),
      h("p", {}, "This clears all your stars, XP, rewards, gear and Playground progress. You can't undo it."),
      h("div", { class: "modal-actions" },
        h("button", { class: "btn btn-go", type: "button", onclick: closeOverlay }, "Keep my progress"),
        h("button", { class: "btn btn-coral", type: "button", onclick: () => { Store.reset(); try { localStorage.removeItem("devopsquest.pbsteps"); } catch (e) {} closeOverlay(); this.refreshPips(); this.show("home"); toast("Progress cleared. Fresh start!"); } }, "Yes, clear everything"))));
  },
  init() {
    Store.load();
    // drop progress from levels that no longer exist
    const ids = new Set(LEVELS.map(l => l.id));
    Object.keys(Store.data.levels).forEach(k => { if (!ids.has(k)) delete Store.data.levels[k]; });
    if (!gearUnlocked(Store.data.gear)) Store.data.gear = "none";
    checkAchievements();
    Guide.init();
    $("#btn-back").addEventListener("click", () => { Sfx.play("click"); this.show("map"); });
    $("#btn-skip").addEventListener("click", () => { const i = Run.idx; Run.stop(); this.skip(i); });
    $("#btn-lab").addEventListener("click", () => this.openLab(Run.idx));
    $("#btn-sound").addEventListener("click", () => { Store.data.sound = !Store.data.sound; Store.save(); this.renderStats(); Sfx.play("pop"); });
    $("#rank-pill").addEventListener("click", () => this.openProfile());
    $("#overlay").addEventListener("click", e => { if (e.target.id === "overlay" && this.screen !== "level") closeOverlay(); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#overlay").hidden && this.screen !== "level") closeOverlay(); });
    addEventListener("hashchange", () => this.route());
    document.querySelectorAll(".tab, .logo").forEach(a => a.addEventListener("click", e => { if (location.hash === a.getAttribute("href")) { e.preventDefault(); this.route(); } }));
    let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (this.screen === "map") this.renderMap(); }, 150); });
    if (Store.data.lastTrack && trackById(Store.data.lastTrack)) this.track = trackById(Store.data.lastTrack);
    this.route();
  }
};
App.init();
