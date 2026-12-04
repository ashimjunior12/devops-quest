/* ===================== Academy: stage reviews (UI) =====================
   A review is an incident ticket, not a checklist: outcome criteria you can't see ticking live, a "Check my work"
   button, hints that cost stars, a solution that unlocks only after real attempts, and a debrief that points
   back to the missions worth revisiting. Patches the Academy object; the missions UI is unchanged. */
{
  const A = Academy;
  const isRev = m => !!(m && m.review);
  const SOLUTION_AFTER = 3; // failed checks before the solution unlocks (or use every hint)
  const rv = id => { const all = (A.prog.rev = A.prog.rev || {}); return (all[id] = all[id] || { checks: 0, fails: {}, last: null, spent: 0, best: null }); };
  const stars = (m, r) => (A.prog.peek[m.id] ? 1 : Math.max(1, 3 - Math.min(2, A.prog.hints[m.id] || 0)));
  const mmss = s => `${Math.floor(s / 60)}:${p2(Math.floor(s % 60))}`;
  const starRow = (n, label) => h("span", { class: "rv-stars", role: "img", "aria-label": `${n} of 3 stars${label ? " " + label : ""}` }, ...[1, 2, 3].map(i => h("i", { class: i <= n ? "on" : "" }, "★")));
  const stageDone = st => Sim.missions.filter(m => m.stage === st).every(m => A.prog.done[m.id]);

  /* ---------- the mission list: a review card closes every stage ---------- */
  const picker0 = A.picker;
  A.picker = function () {
    const page = picker0.call(this);
    const cards = page.querySelectorAll(".ac-stage");
    Sim.stages.forEach((st, i) => {
      const r = Sim.review(st.n), card = cards[i]; if (!r || !card) return;
      const ul = card.querySelector(".ac-mrows"); if (!ul) return;
      const done = this.prog.done[r.id], best = (this.prog.rev || {})[r.id] && this.prog.rev[r.id].best, ready = stageDone(st.n);
      ul.append(h("li", { class: "rv-li" }, h("button", { class: "rv-row" + (done ? " done" : ready ? " ready" : ""), type: "button", onclick: () => this.open(r.id) },
        h("span", { class: "rv-row-k" }, "Stage review"),
        h("span", { class: "rv-row-t" }, r.title, h("small", {}, r.ticket.title)),
        h("span", { class: "rv-row-meta" }, done && best ? starRow(best.stars) : null, done ? (best ? ` ${mmss(best.time)}` : " Done") : ready ? h("b", {}, "Ready") : `After the ${Sim.missions.filter(m => m.stage === st.n).length} missions`, !done ? ` · ${r.xp} XP` : ""))));
    });
    const side = page.querySelector(".ac-hero-side .ac-stat");
    if (side) { const n = Sim.reviews.filter(r => this.prog.done[r.id]).length; const s = Sim.reviews.reduce((t, r) => t + (((this.prog.rev || {})[r.id] || {}).best || { stars: 0 }).stars, 0); side.after(h("div", { class: "rv-hero" }, h("b", {}, `${n}/${Sim.reviews.length}`), " stage reviews · ", starRow(Math.min(3, Math.round(s / Math.max(1, n || 1))), "average"), ` ${s} stars`)); }
    return page;
  };

  /* ---------- what comes next ---------- */
  const next0 = A.nextMission;
  A.nextMission = function (id) {
    const m = Sim.mission(id); if (!m) return next0.call(this, id);
    if (isRev(m)) return Sim.missions.find(q => q.stage > m.stage && !this.prog.done[q.id]) || Sim.missions.find(q => !this.prog.done[q.id]) || null;
    const r = Sim.review(m.stage);
    if (r && !this.prog.done[r.id] && Sim.missions.filter(q => q.stage === m.stage).every(q => this.prog.done[q.id] || q.id === id)) return r;
    return next0.call(this, id);
  };

  /* ---------- checks happen when you ask, not live ---------- */
  const eval0 = A.evaluate;
  A.evaluate = function () {
    const m = this.cur && Sim.mission(this.cur); if (!isRev(m)) return eval0.call(this);
    const st = this.prog.tasks[m.id] = this.prog.tasks[m.id] || {};
    if (m.quiz && !st.quiz) { const res = Sim.evaluate(this.w, { ...m, tasks: [] }); if (res.quiz) { st.quiz = true; Sfx.play("good"); this.save(); this.renderPanel(); } }
  };
  A.checkReview = function () {
    const m = Sim.mission(this.cur); if (!isRev(m)) return;
    const r = rv(m.id), res = Sim.evaluate(this.w, m), st = this.prog.tasks[m.id] = this.prog.tasks[m.id] || {};
    r.checks++; r.last = {}; m.tasks.forEach(t => { r.last[t.id] = !!res[t.id]; st[t.id] = !!res[t.id]; if (!res[t.id]) r.fails[t.id] = (r.fails[t.id] || 0) + 1; });
    if (res.quiz) st.quiz = true;
    const pass = m.tasks.filter(t => res[t.id]).length, all = pass === m.tasks.length;
    if (all && (!m.quiz || st.quiz)) {
      const s = stars(m, r), time = Math.round(r.spent);
      if (!r.best || s > r.best.stars || (s === r.best.stars && time < r.best.time)) r.best = { stars: s, time, checks: r.checks };
      r.won = { stars: s, time, checks: r.checks };
      if (!this.prog.done[m.id]) this.complete(m); else { Sfx.play("win"); Confetti.fire(); toast(`${m.title}: solved again in ${mmss(time)}.`); }
    } else {
      Sfx.play(pass ? "pop" : "bad");
      toast(all ? "Every check passes. One thing left: answer the incident question." : `${pass} of ${m.tasks.length} checks pass. Keep going.`);
    }
    this.save(); this.renderPanel();
  };

  // closing a review reads like closing an incident
  const complete0 = A.complete;
  A.complete = function (m) {
    if (!isRev(m)) return complete0.call(this, m);
    this.prog.done[m.id] = this.prog.peek[m.id] ? "peek" : "solo";
    const xp = this.missionXp(m); addXp(xp);
    Sfx.play("win"); Confetti.fire(); touchStreak(); announceAchievements(); App.renderStats();
    const r = rv(m.id), nx = this.nextMission(m.id);
    toast(`${m.ticket.id} closed: ${m.title}. ${"★".repeat(r.won ? r.won.stars : 1)} +${xp} XP${nx ? ` · Up next: ${nx.title}` : ""}`);
    this.save(); setTimeout(() => { this.renderPanel(); this.renderNow(); }, 400);
  };

  /* ---------- time on task: counts only while the review is open and visible ---------- */
  const start0 = A.startTimer, stop0 = A.stopTimer;
  A.startTimer = function () {
    start0.call(this); clearInterval(this.rvTimer);
    this.rvTimer = setInterval(() => {
      const m = this.cur && Sim.mission(this.cur);
      if (!isRev(m) || App.screen !== "academy" || document.hidden || this.prog.done[m.id] && this.finishedNow(m)) return;
      const r = rv(m.id); r.spent += 1;
      document.querySelectorAll(".rv-clock").forEach(el => (el.textContent = mmss(r.spent)));
      if (r.spent % 10 === 0) this.save();
    }, 1000);
  };
  A.stopTimer = function () { stop0.call(this); clearInterval(this.rvTimer); this.rvTimer = null; };

  /* ---------- practise again: a fresh run, keep the best ---------- */
  const again0 = A.practiceAgain;
  A.practiceAgain = function (id) { const m = Sim.mission(id); if (isRev(m)) { const r = rv(id); Object.assign(r, { checks: 0, fails: {}, last: null, spent: 0, won: null }); this.prog.peek[id] = false; } return again0.call(this, id); };

  /* ---------- the Now bar above the terminal ---------- */
  const now0 = A.renderNow;
  A.renderNow = function () {
    const m = Sim.mission(this.cur); if (!isRev(m) || !this.nowEl) return now0.call(this);
    const r = rv(m.id), fin = this.prog.done[m.id] && this.finishedNow(m), pass = r.last ? m.tasks.filter(t => r.last[t.id]).length : null;
    this.nowEl.className = "ac-now rv-now" + (fin ? " done" : "");
    this.nowEl.innerHTML = "";
    if (fin) { const nx = this.nextMission(m.id); this.nowEl.append(h("b", {}, "Incident resolved"), h("div", { class: "ac-now-t" }, nx ? h("span", { class: "ac-link", onclick: () => this.open(nx.id) }, `Up next: ${nx.title} →`) : "That was the last review.")); }
    else this.nowEl.append(h("b", {}, `${m.ticket.id} · ${m.ticket.sev}`), h("div", { class: "ac-now-t", html: this.md(m.ticket.title) + (pass != null ? ` <span class="rv-now-score">${pass}/${m.tasks.length} checks passed</span>` : "") }),
      h("button", { type: "button", class: "ac-now-hint rv-checkbtn", onclick: () => this.checkReview() }, "Check my work"));
    if (this.nowMini) { this.nowMini.innerHTML = ""; this.nowMini.append(...[...this.nowEl.childNodes].map(n => n.cloneNode(true))); const b = this.nowMini.querySelector(".rv-checkbtn"); if (b) b.onclick = () => this.checkReview(); }
  };
  const tasks0 = A.renderTasks;
  A.renderTasks = function (flash) { const m = Sim.mission(this.cur); if (!isRev(m)) return tasks0.call(this, flash); this.renderNow(); };

  /* ---------- the panel ---------- */
  const panel0 = A.renderPanel;
  A.renderPanel = function () {
    const m = Sim.mission(this.cur); if (!isRev(m) || !this.panel) return panel0.call(this);
    const p = this.panel; p.innerHTML = ""; p.style.setProperty("--hue", String((m.stage * 29 + 230) % 360));
    if (this.tab !== "learn") this.tab = "practice";
    if (this.playEl) this.playEl.classList.remove("reading");
    const r = rv(m.id), done = this.prog.done[m.id], st = this.prog.tasks[m.id] || {}, stage = Sim.stages.find(s => s.n === m.stage);
    const tabs = h("div", { class: "ac-tabs2", role: "tablist" }, [["learn", "Briefing"], ["practice", "Incident"]].map(([id, label]) => h("button", { class: "ac-tab2" + (this.tab === id ? " on" : ""), type: "button", role: "tab", "aria-selected": String(this.tab === id), onclick: () => this.setTab(id) }, label)));
    p.append(h("header", { class: "ac-ph" },
      h("span", { class: "ac-ph-icon rv-icon", "aria-hidden": "true" }, m.icon),
      h("div", { class: "ac-ph-main" },
        h("span", { class: "ac-kicker" }, `Stage ${m.stage} review · ${stage ? stage.title : ""}`),
        h("h1", {}, m.title),
        h("div", { class: "ac-ph-meta" }, h("span", {}, `~${m.par} min`), h("span", {}, `${m.tasks.length} checks`), done && r.best ? starRow(r.best.stars, "best") : h("span", { class: "ac-xp" }, `${m.xp} XP`)))), tabs);
    const body = h("div", { class: "ac-pbody" }); p.append(body);
    if (this.tab === "learn") { this.renderBriefing(body, m); return; }

    // resolved: the debrief
    if (done && this.finishedNow(m) && r.won) body.append(this.debriefEl(m, r));
    else if (done && !this.finishedNow(m)) body.append(h("p", { class: "ac-replay" }, "Practising again. Your best result is kept."));

    // the ticket
    const sev = String(m.ticket.sev).toLowerCase();
    body.append(h("article", { class: "rv-ticket sev-" + sev },
      h("div", { class: "rv-tk-top" }, h("span", { class: "rv-tk-id" }, m.ticket.id), h("span", { class: "rv-sev" }, m.ticket.sev), h("span", { class: "rv-tk-from" }, `${m.ticket.from} · ${m.ticket.via}`)),
      h("h2", { class: "rv-tk-title", html: this.md(m.ticket.title) }),
      h("div", { class: "rv-tk-body", html: this.md(m.story) }),
      h("dl", { class: "rv-env" }, ...m.env.flatMap(([k, v]) => [h("dt", {}, k), h("dd", { html: this.md(v) })]))));

    // definition of done
    const pass = r.last ? m.tasks.filter(t => r.last[t.id]).length : null;
    body.append(h("h2", { class: "ac-h2" }, "Definition of done", h("span", {}, pass == null ? "not checked yet" : `${pass} of ${m.tasks.length} passing`)),
      h("ol", { class: "rv-dod" }, m.tasks.map(t => { const s = r.last ? (r.last[t.id] ? "ok" : "bad") : "unk"; return h("li", { class: s }, h("span", { class: "rv-mark", "aria-label": s === "ok" ? "Passing" : s === "bad" ? "Not yet" : "Not checked" }, s === "ok" ? "✓" : s === "bad" ? "✗" : "?"), h("span", { html: this.md(t.text) })); })),
      h("p", { class: "rv-dod-note" }, "These describe the result, not the steps. Nothing ticks by itself: press Check my work when you think you're done (as often as you like)."));

    // check bar
    body.append(h("div", { class: "rv-checkbar" },
      h("button", { class: "ac-btn primary", type: "button", onclick: () => this.checkReview() }, "Check my work"),
      h("span", { class: "rv-meta" }, h("span", { class: "rv-clock", title: "Time spent on this review" }, mmss(r.spent)), ` / par ${m.par}:00`, r.checks ? ` · ${r.checks} check${r.checks === 1 ? "" : "s"}` : "")));

    // the incident question
    if (m.quiz) {
      const inp = h("input", { class: "ac-input", type: "text", placeholder: "Type your answer", "aria-label": "Your answer", spellcheck: "false" });
      body.append(h("section", { class: "ac-q" + (st.quiz ? " ok" : "") }, h("h2", { class: "ac-h2" }, "For the incident report"), h("p", { html: this.md(m.quiz.q) }),
        st.quiz ? h("p", { class: "ac-ok" }, "Answered correctly") : h("form", { class: "ac-q-form", onsubmit: e => { e.preventDefault(); if (inp.value.trim()) { this.run("submit " + inp.value.trim()); inp.value = ""; } } }, inp, h("button", { class: "ac-btn", type: "submit" }, "Answer"))));
    }

    // help: hints cost stars, the solution needs real attempts first
    const hs = this.prog.hints[m.id] || 0, failed = r.checks - (done && r.won ? 1 : 0), unlocked = this.prog.peek[m.id] || done || failed >= SOLUTION_AFTER || hs >= m.hints.length;
    body.append(h("section", { class: "ac-help rv-help" }, h("span", { class: "ac-help-k" }, "Stuck?"),
      h("div", { class: "ac-help-btns" },
        h("button", { class: "ac-btn small", type: "button", disabled: hs >= m.hints.length, onclick: () => { this.prog.hints[m.id] = hs + 1; this.save(); this.renderPanel(); } }, hs >= m.hints.length ? "No more hints" : `Hint ${hs + 1} of ${m.hints.length}${hs < 2 ? " (costs a star)" : ""}`),
        this.solBtn = h("button", { class: "ac-btn small", type: "button", disabled: !unlocked, title: unlocked ? "" : `Unlocks after ${SOLUTION_AFTER} checks or every hint`, onclick: () => this.toggleSolution() }, unlocked ? "Show solution" : `Solution unlocks after ${SOLUTION_AFTER} checks (${Math.max(0, SOLUTION_AFTER - failed)} to go)`),
        h("button", { class: "ac-btn small ghost", type: "button", onclick: () => this.setTab("learn") }, "Briefing")),
      h("p", { class: "rv-help-note" }, "Now worth ", starRow(stars(m, r)), ` ${stars(m, r)} star${stars(m, r) === 1 ? "" : "s"}. Each of the first two hints costs one; the solution leaves one.`)));
    if (hs) body.append(h("ol", { class: "ac-hints" }, m.hints.slice(0, hs).map(t => h("li", { html: this.md(t) }))));
    body.append(this.askEl = h("div", { class: "pg-ask", hidden: true }), this.solEl = h("div", { class: "ac-sol", hidden: true }));
    this.renderNow();
  };

  A.debriefEl = function (m, r) {
    const nx = this.nextMission(m.id), w = r.won;
    const weak = m.tasks.filter(t => (r.fails[t.id] || 0) >= 2); // failed more than once: one early check before starting says nothing
    const skills = [...new Map(m.tasks.map(t => [t.m, Sim.mission(t.m)])).values()].filter(Boolean);
    return h("section", { class: "rv-debrief" },
      h("div", { class: "rv-db-head" }, h("div", {}, h("span", { class: "rv-db-k" }, "Incident resolved"), h("h2", {}, m.ticket.id + " closed")), starRow(w.stars)),
      h("div", { class: "rv-db-stats" }, h("div", {}, h("b", {}, mmss(w.time)), h("span", {}, `time (par ${m.par}:00)`)), h("div", {}, h("b", {}, String(w.checks)), h("span", {}, w.checks === 1 ? "check" : "checks")), h("div", {}, h("b", {}, String(this.prog.hints[m.id] || 0)), h("span", {}, "hints")), h("div", {}, h("b", {}, this.prog.peek[m.id] ? "yes" : "no"), h("span", {}, "solution"))),
      h("p", { class: "rv-db-text", html: this.md(m.debrief) }),
      weak.length ? h("div", { class: "rv-db-weak" }, h("b", {}, "Worth revisiting"), h("ul", {}, weak.map(t => { const q = Sim.mission(t.m); return h("li", {}, h("span", { html: this.md(t.text) }), q ? h("button", { class: "ac-link", type: "button", onclick: () => this.open(q.id) }, `Practise: ${q.title}`) : null); }))) : h("p", { class: "rv-db-clean" }, "Every check passed the first time you asked. Clean work."),
      h("div", { class: "rv-db-skills" }, h("span", {}, "Skills used:"), ...skills.map(q => h("button", { class: "ac-chip", type: "button", onclick: () => this.open(q.id) }, q.title))),
      h("div", { class: "ac-done-btns" }, nx ? h("button", { class: "ac-btn small primary", type: "button", onclick: () => this.open(nx.id) }, `Next: ${nx.title} →`) : h("button", { class: "ac-btn small primary", type: "button", onclick: () => this.leave() }, "All missions"),
        h("button", { class: "ac-btn small", type: "button", onclick: () => this.practiceAgain(m.id) }, "Try for a better score")));
  };

  A.renderBriefing = function (body, m) {
    const ms = Sim.missions.filter(q => q.stage === m.stage), d = ms.filter(q => this.prog.done[q.id]).length;
    body.append(h("section", { class: "rv-brief" },
      h("p", { class: "rv-brief-lead" }, "A stage review is one realistic incident that mixes everything from this stage. It works like a real ticket, or a hands-on exam:"),
      h("ul", { class: "rv-rules" },
        h("li", {}, h("b", {}, "No step list. "), "The ticket says what's wrong and what \"fixed\" means. Finding the steps is the exercise."),
        h("li", {}, h("b", {}, "Check my work. "), "The checks run only when you press the button, as often as you like. Each one says pass or not yet, never how."),
        h("li", {}, h("b", {}, "Stars. "), "Three for solving it alone; the first two hints cost a star each. The solution unlocks after three checks and leaves one star."),
        h("li", {}, h("b", {}, "Debrief. "), "When it's solved you get your time, your checks, and the missions worth revisiting.")),
      h("h2", { class: "ac-h2" }, `What it draws on`, h("span", {}, `${d} of ${ms.length} done`)),
      d < ms.length ? h("p", { class: "rv-warn" }, "You haven't finished every mission in this stage yet. You can still try, but the review assumes you have.") : null,
      h("ul", { class: "rv-skills" }, ms.map(q => h("li", { class: this.prog.done[q.id] ? "done" : "" }, h("span", { "aria-hidden": "true" }, this.prog.done[q.id] ? "✓" : "○"), h("button", { class: "ac-link", type: "button", onclick: () => this.open(q.id) }, q.title)))),
      h("div", { class: "ac-read-end-btns" },
        h("button", { class: "ac-btn primary", type: "button", onclick: () => this.setTab("practice") }, "Open the incident →"),
        h("button", { class: "ac-btn", type: "button", onclick: () => this.downloadNotes(ms, `stage-${m.stage}-notes.md`) }, "Download this stage's notes"))));
  };

  // the first visit opens the briefing; later visits go straight to the incident
  const open0 = A.open;
  A.open = function (id) { open0.call(this, id); const m = Sim.mission(id); if (isRev(m)) { const seen = (this.prog.read = this.prog.read || {})[id]; this.tab = seen ? "practice" : "learn"; this.renderPanel(); } };
}
