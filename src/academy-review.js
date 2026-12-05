/* ===================== Academy: stage reviews (UI) =====================
   A review is an incident ticket, not a checklist: outcome criteria you can't see ticking live, a "Check my work"
   button, hints that cost stars, a solution that unlocks only after real attempts, and a debrief that points
   back to the missions worth revisiting. Patches the Academy object; the missions UI is unchanged. */
{
  const A = Academy;
  const isRev = m => !!(m && m.review);
  const rv = id => { const all = (A.prog.rev = A.prog.rev || {}); return (all[id] = all[id] || { checks: 0, fails: {}, last: null, spent: 0, best: null }); };
  const stars = (m, r) => (A.prog.peek[m.id] ? 1 : Math.max(1, 3 - Object.keys((r && r.peeked) || {}).length)); // hints are free; each goal solution opened costs a star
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
  A.practiceAgain = function (id) { const m = Sim.mission(id); if (isRev(m)) { const r = rv(id); Object.assign(r, { checks: 0, fails: {}, last: null, spent: 0, won: null, peeked: {}, ui: {} }); this.prog.peek[id] = false; } return again0.call(this, id); };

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
  // click a solution line: commands go into the terminal (you press Enter), file edits open the editor filled in
  A.useFix = function (list, i) {
    const s = list[i];
    if (typeof s === "string") { this.setInput(s); this.input.focus({ preventScroll: true }); return; }
    if (s.run) { this.setInput(s.run(this.w)); this.input.focus({ preventScroll: true }); return; }
    if (s.edit) { const prev = list[i - 1]; const asRoot = typeof prev === "string" && /^sudo\s+(nano|vim?|code)\s/.test(prev); this.openEditor({ host: null, path: s.edit, user: asRoot ? "root" : Sim.frame(this.w).user }, s.text); }
  };
  // "Intro. 1) a. 2) b. 3) c. Outro." reads better as a short paragraph and a numbered list
  const storyHtml = (a, text) => { const parts = text.split(/\s(?=\d\) )/); if (parts.length < 3) return `<p>${a.md(text)}</p>`; const intro = parts.shift(); const last = parts[parts.length - 1]; const m = last.match(/^(\d\) [^.!?]*[.!?]\)?(?:[^.!?]*[.!?])??)\s+(.*)$/); let outro = ""; if (m && !/^\d\)/.test(m[2])) { parts[parts.length - 1] = m[1]; outro = m[2]; } return `<p>${a.md(intro)}</p><ol class="rv-tk-list">${parts.map(x => `<li>${a.md(x.replace(/^\d\)\s*/, ""))}</li>`).join("")}</ol>${outro ? `<p>${a.md(outro)}</p>` : ""}`; };
  const stepLabel = (w, s) => typeof s === "string" ? (s === "" ? "(press Enter)" : s) : s.run ? s.run(w) : s.edit ? `edit ${s.edit}  (opens the editor with the fixed file)` : "";
  const panel0 = A.renderPanel; // the normal mission panel, used for everything that isn't a review
  A.renderPanel = function () {
    const m = Sim.mission(this.cur); if (!isRev(m) || !this.panel) return panel0.call(this);
    const p = this.panel; p.innerHTML = ""; p.style.setProperty("--hue", String((m.stage * 29 + 230) % 360));
    if (this.tab !== "learn") this.tab = "practice";
    if (this.playEl) this.playEl.classList.remove("reading");
    const r = rv(m.id), done = this.prog.done[m.id], st = this.prog.tasks[m.id] || {}, stage = Sim.stages.find(s => s.n === m.stage);
    r.ui = r.ui || {}; r.peeked = r.peeked || {};
    const tabs = h("div", { class: "ac-tabs2", role: "tablist" }, [["learn", "Briefing"], ["practice", "Incident"]].map(([id, label]) => h("button", { class: "ac-tab2" + (this.tab === id ? " on" : ""), type: "button", role: "tab", "aria-selected": String(this.tab === id), onclick: () => this.setTab(id) }, label)));
    p.append(h("header", { class: "ac-ph" },
      h("span", { class: "ac-ph-icon rv-icon", "aria-hidden": "true" }, m.icon),
      h("div", { class: "ac-ph-main" },
        h("span", { class: "ac-kicker" }, `Stage ${m.stage} review · ${stage ? stage.title : ""}`),
        h("h1", {}, m.title),
        h("div", { class: "ac-ph-meta" }, h("span", {}, `~${m.par} min`), h("span", {}, `${m.tasks.length} goals`), done && r.best ? starRow(r.best.stars, "best") : h("span", { class: "ac-xp" }, `${m.xp} XP`)))), tabs);
    const body = h("div", { class: "ac-pbody" }); p.append(body);
    if (this.tab === "learn") { this.renderBriefing(body, m); return; }

    if (done && this.finishedNow(m) && r.won) body.append(this.debriefEl(m, r));
    else if (done && !this.finishedNow(m)) body.append(h("p", { class: "ac-replay" }, "Practising again. Your best result is kept."));

    // 1. how this works, in three steps
    body.append(h("ol", { class: "rv-how" },
      h("li", {}, h("b", {}, "Read"), h("span", {}, "what's wrong")),
      h("li", {}, h("b", {}, "Fix it"), h("span", {}, "in the terminal")),
      h("li", {}, h("b", {}, "Check"), h("span", {}, "your work"))));

    // 2. the problem
    const sev = String(m.ticket.sev).toLowerCase();
    body.append(h("article", { class: "rv-ticket sev-" + sev },
      h("div", { class: "rv-tk-top" }, h("span", { class: "rv-tk-id" }, m.ticket.id), h("span", { class: "rv-sev", title: { p1: "Very urgent", p2: "Urgent", p3: "Normal" }[sev] || "" }, `${m.ticket.sev} · ${{ p1: "very urgent", p2: "urgent", p3: "normal" }[sev] || ""}`), h("span", { class: "rv-tk-from" }, `from ${m.ticket.from}`)),
      h("h2", { class: "rv-tk-title", html: this.md(m.ticket.title) }),
      h("div", { class: "rv-tk-body", html: storyHtml(this, m.story) }),
      h("div", { class: "rv-where" }, h("div", { class: "rv-where-k" }, "Where to work"), h("dl", { class: "rv-env" }, ...m.env.flatMap(([k, v]) => [h("dt", {}, k), h("dd", { html: this.md(v) })])))));

    // 3. the goals, each with its own hint and solution
    const pass = r.last ? m.tasks.filter(t => r.last[t.id]).length : null;
    body.append(h("h2", { class: "ac-h2" }, "Your goals", h("span", {}, pass == null ? "press Check my work to see progress" : `${pass} of ${m.tasks.length} done`)),
      h("p", { class: "rv-goals-note" }, "Each goal says what \"fixed\" looks like. Do them in any order. Stuck? Open a goal's hint (free) or its solution."));
    const list = h("ol", { class: "rv-goals" });
    m.tasks.forEach((t, k) => {
      const stt = r.last ? (r.last[t.id] ? "ok" : "bad") : "unk", open = r.ui[t.id] || null;
      const toggle = what => { r.ui[t.id] = open === what ? null : what; if (what === "fix" && !r.peeked[t.id] && !done) { r.peeked[t.id] = true; } this.save(); this.renderPanel(); };
      list.append(h("li", { class: "rv-goal " + stt + (open ? " open" : "") },
        h("div", { class: "rv-goal-row" },
          h("span", { class: "rv-goal-n", "aria-label": stt === "ok" ? "Done" : stt === "bad" ? "Not done yet" : "Not checked yet" }, stt === "ok" ? "✓" : String(k + 1)),
          h("div", { class: "rv-goal-main" },
            h("div", { class: "rv-goal-t", html: this.md(t.text) }),
            stt !== "unk" ? h("span", { class: "rv-goal-state" }, stt === "ok" ? "Done" : "Not done yet") : null,
            h("div", { class: "rv-goal-btns" },
              t.hint ? h("button", { type: "button", class: "rv-gbtn" + (open === "hint" ? " on" : ""), "aria-expanded": String(open === "hint"), onclick: () => toggle("hint") }, open === "hint" ? "Hide hint" : "Hint") : null,
              t.fix ? h("button", { type: "button", class: "rv-gbtn" + (open === "fix" ? " on" : ""), "aria-expanded": String(open === "fix"), onclick: () => toggle("fix") }, open === "fix" ? "Hide solution" : r.peeked[t.id] || done ? "Show solution" : "Show solution (−1 star)") : null))),
        open === "hint" ? h("div", { class: "rv-hintbox", html: this.md(t.hint) }) : null,
        open === "fix" ? h("div", { class: "rv-fixbox" },
          h("p", { class: "rv-fix-where", html: "Run these on: " + this.md(t.where || m.where || "your laptop") }),
          h("ol", { class: "rv-steps" }, t.fix.map((s, i) => h("li", {}, h("button", { type: "button", class: "rv-step" + (s.edit ? " edit" : ""), title: s.edit ? "Open the editor with the fixed file" : "Put this command in the terminal", onclick: () => this.useFix(t.fix, i) }, stepLabel(this.w, s))))),
          h("p", { class: "rv-fix-tip" }, "Click a line to put it in the terminal, then press Enter. An \"edit\" line opens the editor with the fixed file: save it with Ctrl+S.")) : null));
    });
    body.append(list);

    // 4. check
    body.append(h("div", { class: "rv-checkbar" },
      h("div", {}, h("b", {}, "Done some fixes?"), h("span", {}, " Check them. You can check as often as you like.")),
      h("div", { class: "rv-checkbar-r" }, h("span", { class: "rv-meta" }, h("span", { class: "rv-clock", title: "Time spent on this review" }, mmss(r.spent))),
        h("button", { class: "ac-btn primary", type: "button", onclick: () => this.checkReview() }, "Check my work"))));

    // 5. the question
    if (m.quiz) {
      const inp = h("input", { class: "ac-input", type: "text", placeholder: "Type your answer", "aria-label": "Your answer", spellcheck: "false" });
      const qOpen = r.ui.quiz === "hint";
      body.append(h("section", { class: "ac-q" + (st.quiz ? " ok" : "") }, h("h2", { class: "ac-h2" }, "Last step: one question"), h("p", { html: this.md(m.quiz.q) }),
        st.quiz ? h("p", { class: "ac-ok" }, "Answered correctly") : h("form", { class: "ac-q-form", onsubmit: e => { e.preventDefault(); if (inp.value.trim()) { this.run("submit " + inp.value.trim()); inp.value = ""; } } }, inp, h("button", { class: "ac-btn", type: "submit" }, "Answer")),
        !st.quiz && m.quiz.hint ? h("button", { type: "button", class: "rv-gbtn", onclick: () => { r.ui.quiz = qOpen ? null : "hint"; this.renderPanel(); } }, qOpen ? "Hide hint" : "Hint") : null,
        !st.quiz && qOpen ? h("div", { class: "rv-hintbox", html: this.md(m.quiz.hint) }) : null));
    }

    // 6. stars and the full solution
    const n = stars(m, r);
    body.append(h("section", { class: "ac-help rv-help" },
      h("p", { class: "rv-help-note" }, "Worth ", starRow(n), ` ${n} star${n === 1 ? "" : "s"} now. Hints are free. Each goal's solution you open costs 1 star (you always keep at least 1).`),
      h("div", { class: "ac-help-btns" },
        this.solBtn = h("button", { class: "ac-btn small ghost", type: "button", onclick: () => this.toggleSolution() }, "Show the full solution"),
        h("button", { class: "ac-btn small ghost", type: "button", onclick: () => this.setTab("learn") }, "Briefing"))));
    body.append(this.askEl = h("div", { class: "pg-ask", hidden: true }), this.solEl = h("div", { class: "ac-sol", hidden: true }));
    this.renderNow();
  };

  A.debriefEl = function (m, r) {
    const nx = this.nextMission(m.id), w = r.won;
    const weak = m.tasks.filter(t => (r.fails[t.id] || 0) >= 2 || (r.peeked || {})[t.id]); // failed more than once: one early check before starting says nothing
    const skills = [...new Map(m.tasks.map(t => [t.m, Sim.mission(t.m)])).values()].filter(Boolean);
    return h("section", { class: "rv-debrief" },
      h("div", { class: "rv-db-head" }, h("div", {}, h("span", { class: "rv-db-k" }, "Incident resolved"), h("h2", {}, m.ticket.id + " closed")), starRow(w.stars)),
      h("div", { class: "rv-db-stats" }, h("div", {}, h("b", {}, mmss(w.time)), h("span", {}, `time (par ${m.par}:00)`)), h("div", {}, h("b", {}, String(w.checks)), h("span", {}, w.checks === 1 ? "check" : "checks")), h("div", {}, h("b", {}, String(Object.keys(r.peeked || {}).length)), h("span", {}, "goal solutions")), h("div", {}, h("b", {}, this.prog.peek[m.id] ? "yes" : "no"), h("span", {}, "full solution"))),
      h("p", { class: "rv-db-text", html: this.md(m.debrief) }),
      weak.length ? h("div", { class: "rv-db-weak" }, h("b", {}, "Practise these again"), h("ul", {}, weak.map(t => { const q = Sim.mission(t.m); return h("li", {}, h("span", { html: this.md(t.text) }), q ? h("button", { class: "ac-link", type: "button", onclick: () => this.open(q.id) }, `Practise: ${q.title}`) : null); }))) : h("p", { class: "rv-db-clean" }, "Every item passed the first time you checked. Well done."),
      h("div", { class: "rv-db-skills" }, h("span", {}, "Skills you used:"), ...skills.map(q => h("button", { class: "ac-chip", type: "button", onclick: () => this.open(q.id) }, q.title))),
      h("div", { class: "ac-done-btns" }, nx ? h("button", { class: "ac-btn small primary", type: "button", onclick: () => this.open(nx.id) }, `Next: ${nx.title} →`) : h("button", { class: "ac-btn small primary", type: "button", onclick: () => this.leave() }, "All missions"),
        h("button", { class: "ac-btn small", type: "button", onclick: () => this.practiceAgain(m.id) }, "Try for a better score")));
  };

  A.renderBriefing = function (body, m) {
    const ms = Sim.missions.filter(q => q.stage === m.stage), d = ms.filter(q => this.prog.done[q.id]).length;
    body.append(h("section", { class: "rv-brief" },
      h("p", { class: "rv-brief-lead" }, "A stage review is one real-life problem that uses only what you learned in this stage. Here is how it works:"),
      h("ul", { class: "rv-rules" },
        h("li", {}, h("b", {}, "1. Read the problem. "), "The Incident tab tells you what is wrong, and lists 3 goals: what \"fixed\" looks like."),
        h("li", {}, h("b", {}, "2. Fix it in the terminal. "), "Try it yourself first. Stuck? Each goal has a free hint, and a step-by-step solution if you need it."),
        h("li", {}, h("b", {}, "3. Press Check my work. "), "Each goal turns ✓ when it is fixed. Check as often as you like. Then answer one short question."),
        h("li", {}, h("b", {}, "Stars. "), "3 stars to start. Hints are free. Each goal solution you open costs 1 star, and you always keep at least 1.")),
      h("h2", { class: "ac-h2" }, "What it uses", h("span", {}, `${d} of ${ms.length} done`)),
      d < ms.length ? h("p", { class: "rv-warn" }, "You haven't finished all the missions in this stage yet. You can still try, but the review expects you to know them.") : null,
      h("ul", { class: "rv-skills" }, ms.map(q => h("li", { class: this.prog.done[q.id] ? "done" : "" }, h("span", { "aria-hidden": "true" }, this.prog.done[q.id] ? "✓" : "○"), h("button", { class: "ac-link", type: "button", onclick: () => this.open(q.id) }, q.title)))),
      h("div", { class: "ac-read-end-btns" },
        h("button", { class: "ac-btn primary", type: "button", onclick: () => this.setTab("practice") }, "Open the incident →"),
        h("button", { class: "ac-btn", type: "button", onclick: () => this.downloadNotes(ms, `stage-${m.stage}-notes.md`) }, "Download this stage's notes"))));
  };

  // the first visit opens the briefing; later visits go straight to the incident
  const open0 = A.open;
  A.open = function (id) { open0.call(this, id); const m = Sim.mission(id); if (isRev(m)) { const seen = (this.prog.read = this.prog.read || {})[id]; this.tab = seen ? "practice" : "learn"; this.renderPanel(); } };
}
