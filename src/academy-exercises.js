/* ===================== Academy: exercises (UI) =====================
   A sandbox per stage (src/sim-exercises.js): an "Exercises" tab on the Academy home, a challenge list
   that ticks itself as you work, and a three-rung hint ladder per challenge (nudge → tool → answer).
   Each sandbox runs in its own world, saved separately, so playing never touches your missions' world.
   Patches the Academy object; missions, reviews and notes are unchanged. */
{
  const A = Academy;
  const EXKEY = "devopsquest.academy.ex.v1";
  const isEx = m => !!(m && m.ex);
  const exs = id => { const all = (A.prog.ex = A.prog.ex || {}); return (all[id] = all[id] || { lv: {}, resets: 0 }); };
  const solved = x => { const st = A.prog.tasks[x.id] || {}; return x.tasks.filter(d => st[d.id]).length; };
  const RUNGS = ["Nudge", "Tool", "Answer"];

  /* ---------- each sandbox has its own world ---------- */
  A.enterExWorld = function (id) {
    if (!this.mainW) this.mainW = this.w;
    let d = null; try { d = JSON.parse(localStorage.getItem(EXKEY) || "null"); } catch (e) { /* unreadable: start fresh */ }
    this.w = d && d.id === id && d.w && d.w.v === 1 ? Sim.upgradeWorld(d.w) : Sim.newWorld(5000 + exs(id).resets);
    this.lastFx = this.w.seq;
  };
  A.saveExWorld = function () { if (this.mainW && this.w) try { localStorage.setItem(EXKEY, JSON.stringify({ id: this.w.exReady, w: this.w })); } catch (e) { /* storage full: keep playing */ } };
  A.leaveExWorld = function () { if (!this.mainW) return; this.saveExWorld(); this.w = this.mainW; this.mainW = null; this.lastFx = this.w.seq; };
  A.save = function () {
    clearTimeout(this._st);
    this._st = setTimeout(() => { this._st = null; try { localStorage.setItem(this.key, JSON.stringify({ w: this.mainW || this.w, prog: this.prog })); } catch (e) { /* storage full or blocked */ } this.saveExWorld(); }, 300);
  };
  A.resetEx = function (id) {
    const s = exs(id); s.resets++; s.lv = {}; s.focus = null;
    this.prog.tasks[id] = {}; (this.prog.replays = this.prog.replays || {})[id] = (this.prog.replays[id] || 0) + 1;
    try { localStorage.removeItem(EXKEY); } catch (e) { /* ignore */ }
    if (this.mainW) { this.w = this.mainW; this.mainW = null; }
    this.open(id); toast("Fresh sandbox. Every challenge is open again (XP is only awarded once).");
  };

  const open0 = A.open;
  A.open = function (id) {
    const m = Sim.mission(id);
    if (isEx(m)) { if (!(this.mainW && this.w.exReady === id)) { this.leaveExWorld(); this.enterExWorld(id); } }
    else this.leaveExWorld();
    open0.call(this, id);
    if (isEx(m)) { this.tab = "practice"; this.renderPanel(); }
  };
  const render0 = A.render;
  A.render = function () { if (!this.cur) { this.leaveExWorld(); if (this.closePop) this.closePop(); } return render0.call(this); };
  const leave0 = A.leave;
  A.leave = function () { const m = Sim.mission(this.cur); if (isEx(m)) this.homeTab = "exercises"; return leave0.call(this); };
  const again0 = A.practiceAgain;
  A.practiceAgain = function (id) { return isEx(Sim.mission(id)) ? this.resetEx(id) : again0.call(this, id); };
  const reset0 = A.resetSandbox;
  A.resetSandbox = function () { const m = Sim.mission(this.cur); return isEx(m) ? this.resetEx(m.id) : reset0.call(this); };
  const next0 = A.nextMission;
  A.nextMission = function (id) {
    const m = Sim.mission(id); if (!isEx(m)) return next0.call(this, id);
    const i = Sim.exercises.indexOf(m);
    return Sim.exercises.slice(i + 1).find(x => !this.prog.done[x.id]) || Sim.exercises.find(x => !this.prog.done[x.id] && x !== m) || null;
  };

  /* ---------- the Academy home: an Exercises tab, and a button on every stage card ---------- */
  A.exercisesHome = function () {
    const total = Sim.exercises.reduce((t, x) => t + x.tasks.length, 0), done = Sim.exercises.reduce((t, x) => t + solved(x), 0);
    const head = h("section", { class: "ac-card ex-head" },
      h("div", {}, h("h2", {}, "Exercises: a sandbox for every stage"),
        h("p", { class: "ac-muted" }, "Each stage has its own sandbox: the same servers, containers, clouds and clusters as its missions, plus a list of short challenges that cover every idea in the stage. No story, no fixed order: try anything, break things, reset whenever you like."),
        h("ol", { class: "ex-how" },
          h("li", {}, h("b", {}, "Pick a challenge"), " and work it out in the terminal. It ticks itself the moment you've done it."),
          h("li", {}, h("b", {}, "Stuck?"), " Open the hints one at a time: first a ", h("i", {}, "nudge"), ", then the ", h("i", {}, "tool"), " with blanks, and only then the ", h("i", {}, "answer"), "."),
          h("li", {}, h("b", {}, "Do it again"), " in a fresh sandbox until you don't need the hints."))),
      h("div", { class: "ex-head-stat" }, h("b", {}, String(done)), h("span", {}, `of ${total} challenges solved`), h("div", { class: "ac-bar" }, h("i", { style: `width:${total ? done / total * 100 : 0}%` }))));
    const card = x => {
      const st = Sim.stages.find(s => s.n === x.stage), n = solved(x), all = n === x.tasks.length;
      const concepts = [...new Set(x.tasks.map(d => d.concept))];
      return h("section", { class: "ac-card ex-card" + (all ? " done" : "") + (x.sec ? " sec" : ""), style: `--hue:${(x.stage * 29 + 230) % 360}` },
        h("header", { class: "ex-card-h" }, h("span", { class: "ac-stage-n" + (x.sec ? " sec" : ""), "aria-hidden": "true" }, x.tag || String(x.stage)),
          h("div", {}, h("span", { class: "ac-stage-k" }, x.sec ? "Security · find it, fix it" : `Stage ${x.stage} · ${st ? st.title : ""}`), h("h3", {}, x.title.replace(/^Security: (.)/, (m, c) => c.toUpperCase()))),
          h("span", { class: "ac-stage-c" + (all ? " done" : "") }, all ? "✓ Done" : `${n}/${x.tasks.length}`)),
        h("div", { class: "ac-stage-bar", "aria-hidden": "true" }, h("i", { style: `width:${n / x.tasks.length * 100}%` })),
        h("div", { class: "ex-concepts" }, concepts.map(c => h("span", { class: "ex-chip" }, c))),
        h("button", { class: "ac-btn " + (all ? "" : "primary"), type: "button", onclick: () => this.open(x.id) }, all ? "Practise again" : n ? "Continue" : "Open the sandbox"));
    };
    const sec = Sim.exercises.filter(x => x.sec);
    const secHead = h("div", { class: "ex-sec-head" }, h("h2", {}, "Security: find it, fix it"),
      h("p", { class: "ac-muted" }, "Hands-on security drills on servers where something is wrong. Read the logs to find who broke in, scan your own network with nmap to see what the internet can reach, and fix risky files and accounts. Everything is in plain English, and it all works the same way on real Linux servers."),
      h("p", { class: "ex-sec-rule" }, h("b", {}, "The golden rule: "), "only scan, test or investigate machines you own or have written permission to test. Doing it to anyone else's systems can be a crime."),
      h("details", { class: "ex-primer" }, h("summary", {}, "Network security in plain English (read this first)"),
        h("ul", {}, [
          "- **IP address and port.** The IP is the building, the port is the door number. `22` SSH, `80` web, `443` secure web, `5432` Postgres, `6379` Redis, `9200` Elasticsearch, `2375` Docker's control port.",
          "- **Listening.** A program waiting at a door. `0.0.0.0` means \"every door of the building, including the street\"; `127.0.0.1` means \"only from inside\". Databases should listen on `127.0.0.1` or a private address, never the street.",
          "- **Open, closed, filtered.** What `nmap` reports: someone answers, nobody's home, or a firewall silently drops the knock. For anything private you want filtered.",
          "- **Firewall, first match wins.** Rules are read top to bottom and the first one that fits decides. A block placed under an allow does nothing.",
          "- **Ingress and egress.** Traffic in and traffic out. Most people only filter what comes in; filtering what goes out stops a hacked machine from calling home or sending your data away.",
          "- **Segmentation.** Put things in separate networks and only allow the paths you need (web server to database, nothing else), so one break-in doesn't open everything.",
          "- **Encryption.** HTTP, FTP and telnet send passwords as readable text that anyone on the path can capture. Use HTTPS, SFTP and SSH.",
          "- **The usual break-ins.** Guessed passwords (stop with keys and fail2ban), forgotten open services (find with nmap, close with bind and firewall), and leaked secrets (keep them out of files, history and Git).",
          "- **After a break-in.** Look before you fix, remove how they get back in (scheduled jobs, SSH keys, accounts) before you kill their programs, rotate every password they could have seen, and prove each fix from the outside."
        ].map(t => h("li", { html: this.md(t.replace(/^- /, "")) })))));
    return h("div", { class: "ex-home" }, head, h("div", { class: "ex-grid" }, Sim.exercises.filter(x => !x.sec).map(card)), sec.length ? secHead : null, sec.length ? h("div", { class: "ex-grid" }, sec.map(card)) : null);
  };
  const picker0 = A.picker;
  A.picker = function () {
    const page = picker0.call(this);
    page.querySelectorAll(".ac-stage").forEach((card, i) => {
      const st = Sim.stages[i], x = st && Sim.exercises.find(e => e.stage === st.n); if (!x) return;
      const btn = h("button", { class: "sn-cardbtn ex-cardbtn", type: "button", onclick: () => this.open(x.id) }, `Exercises · ${solved(x)}/${x.tasks.length}`);
      const bar = card.querySelector(".sn-cardbar"); if (bar) bar.append(btn); else { const hd = card.querySelector(".ac-stage-h"); if (hd) hd.after(h("div", { class: "sn-cardbar" }, btn)); }
    });
    return page;
  };

  /* ---------- the panel: the challenge list with its hint ladders ---------- */
  // which challenge the Now bar talks about: the one you last asked for help on, or the first unsolved one
  const focusOf = (m, st) => { const f = m.tasks.find(d => d.id === exs(m.id).focus); return f && !st[f.id] ? f : m.tasks.find(d => !st[d.id]); };
  A.showRung = function (m, d) {
    const s = exs(m.id), lv = s.lv[d.id] || 0; if (lv >= RUNGS.length) return;
    s.lv[d.id] = lv + 1; s.focus = d.id; this.save(); this.renderExList(false, d.id); this.renderNow();
  };
  A.useExStep = function (s) {
    if (typeof s === "string") { this.setInput(s); this.input.focus({ preventScroll: true }); return; }
    if (s && s.edit) this.openEditor({ host: null, path: s.edit, user: Sim.frame(this.w).user }, s.text);
  };
  const panel0 = A.renderPanel;
  A.renderPanel = function () {
    const m = Sim.mission(this.cur); if (!isEx(m) || !this.panel) return panel0.call(this);
    const p = this.panel; p.innerHTML = ""; p.style.setProperty("--hue", String((m.stage * 29 + 230) % 360));
    if (this.playEl) this.playEl.classList.remove("reading");
    this.tasksEl = null;
    const st = this.prog.tasks[m.id] || {}, n = m.tasks.filter(d => st[d.id]).length, stage = Sim.stages.find(s => s.n === m.stage), done = this.prog.done[m.id];
    p.append(h("header", { class: "ac-ph" },
      h("span", { class: "ac-ph-icon", "aria-hidden": "true" }, m.tag || String(m.stage)),
      h("div", { class: "ac-ph-main" },
        h("span", { class: "ac-kicker" }, m.sec ? "Exercises · Security" : `Exercises · Stage ${m.stage} · ${stage ? stage.title : ""}`),
        h("h1", {}, m.title),
        h("div", { class: "ac-ph-meta" }, h("span", {}, `${m.tasks.length} challenges`), h("span", {}, "any order"), h("span", { class: "ac-xp" + (done ? " done" : "") }, done ? "✓ Completed" : `${m.xp} XP`)))),
      this.pbarEl = h("div", { class: "ac-pbar", role: "progressbar", "aria-label": "Challenges solved" }, h("i")));
    const body = h("div", { class: "ac-pbody" }); p.append(body);
    if (done && n === m.tasks.length) { const nx = this.nextMission(m.id); body.append(h("div", { class: "ac-done" }, h("div", {}, h("b", {}, "Every challenge solved."), nx ? h("span", {}, ` Next sandbox: ${nx.title}`) : h("span", {}, " That was the last sandbox. Brilliant!")),
      h("div", { class: "ac-done-btns" }, nx ? h("button", { class: "ac-btn small primary", type: "button", onclick: () => this.open(nx.id) }, "Next sandbox →") : null,
        h("button", { class: "ac-btn small", type: "button", onclick: () => this.resetEx(m.id) }, "Again, from scratch")))); }
    const resetBtn = h("button", { class: "ac-btn small", type: "button", onclick: () => confirmInline(resetBtn.parentNode, "Start this sandbox again from scratch? Your ticks are cleared too (XP is kept).", () => this.resetEx(m.id)) }, "Reset sandbox");
    body.append(h("section", { class: "ac-brief" }, h("span", { class: "ac-brief-k" }, "Your sandbox"), h("p", { html: this.md(m.story) }),
      this.whereEl(m),
      h("p", { class: "ex-tip" }, "Do the challenges in any order: each one ticks itself when you've done it. Stuck? Open the hints one rung at a time."),
      h("div", { class: "ex-brief-btns" }, resetBtn, h("button", { class: "ac-btn small ghost", type: "button", onclick: () => { this.homeTab = "exercises"; this.leave(); } }, "All sandboxes"))));
    const show = exs(m.id).show || "all";
    const filt = h("div", { class: "ex-filter", role: "group", "aria-label": "Show" }, [["all", "All"], ["todo", "To do"], ["done", "Solved"]].map(([k, label]) => h("button", { type: "button", class: show === k ? "on" : "", "aria-pressed": String(show === k), onclick: () => { exs(m.id).show = k; this.save(); this.renderExList(); filt.querySelectorAll("button").forEach(b => { const on = b.textContent === label; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); }); } }, label)));
    body.append(h("h2", { class: "ac-h2" }, "Challenges", h("span", {}, `${n} of ${m.tasks.length} solved`)), filt, this.exListEl = h("ol", { class: "ex-list" }));
    this.renderExList(false); this.renderTasks(false);
  };
  A.renderExList = function (flash, openId) {
    const m = Sim.mission(this.cur); if (!isEx(m) || !this.exListEl) return;
    const st = this.prog.tasks[m.id] || {}, s = exs(m.id), show = s.show || "all", list = this.exListEl;
    const prev = new Set([...list.querySelectorAll("li.ok")].map(li => li.dataset.id));
    const focus = focusOf(m, st);
    list.innerHTML = "";
    m.tasks.forEach((d, i) => {
      const ok = !!st[d.id]; if ((show === "todo" && ok) || (show === "done" && !ok)) return;
      const lv = s.lv[d.id] || 0, from = d.from && Sim.mission(d.from);
      const rungs = [];
      if (lv >= 1) rungs.push(h("div", { class: "ex-rung r1" }, h("span", { class: "ex-rung-k" }, "Nudge"), h("p", { html: this.md(d.hints[0]) })));
      if (lv >= 2) rungs.push(h("div", { class: "ex-rung r2" }, h("span", { class: "ex-rung-k" }, "Tool"), h("p", { html: this.md(d.hints[1]) })));
      if (lv >= 3) rungs.push(h("div", { class: "ex-rung r3" }, h("span", { class: "ex-rung-k" }, "Answer"), h("p", { class: "ex-rung-tip" }, "Click a line to type it into the terminal, then press Enter."),
        h("ol", { class: "ex-steps" }, d.sol.map(step => h("li", {}, h("button", { type: "button", class: "ac-step mono", onclick: () => this.useExStep(step) }, typeof step === "string" ? step : `edit ${step.edit}`))))));
      const hintBtn = lv < RUNGS.length ? h("button", { type: "button", class: "ex-hintbtn", onclick: () => this.showRung(m, d) }, lv === 0 ? "Hint" : lv === 1 ? "Show the tool" : "Show the answer") : null;
      list.append(h("li", { class: "ex-item" + (ok ? " ok" : "") + (focus === d && !ok ? " focus" : "") + (flash && ok && !prev.has(d.id) ? " pop" : ""), "data-id": d.id, id: "ex-" + d.id },
        h("div", { class: "ex-item-h" },
          h("span", { class: "mark", "aria-label": ok ? "Solved" : `Challenge ${i + 1}` }, ok ? "" : String(i + 1)),
          h("div", { class: "ex-item-t" }, h("span", { class: "ex-chip" }, d.concept), h("p", { html: this.md(d.text) }))),
        rungs.length ? h("div", { class: "ex-rungs" }, rungs) : null,
        h("div", { class: "ex-item-f" }, hintBtn, lv ? h("span", { class: "ex-lv", "aria-label": `${lv} of 3 hints shown` }, ...[1, 2, 3].map(k => h("i", { class: k <= lv ? "on" : "" }))) : null,
          from ? h("button", { type: "button", class: "ac-link ex-from", onclick: () => { this.open(from.id); this.setTab("learn"); } }, `Lesson: ${from.title}`) : null)));
    });
    if (!list.children.length) list.append(h("li", { class: "ex-empty ac-muted" }, show === "done" ? "Nothing solved yet. Pick any challenge and give it a go." : "All solved here. Nice!"));
    const cnt = this.panel && this.panel.querySelector(".ac-h2 span"); if (cnt) cnt.textContent = `${m.tasks.filter(d => st[d.id]).length} of ${m.tasks.length} solved`;
    if (openId) { const el = list.querySelector(`[data-id="${openId}"]`); if (el) { el.scrollIntoView({ block: "nearest", behavior: "smooth" }); const r = el.querySelector(".ex-rung:last-of-type"); if (r) r.classList.add("new"); } }
  };
  const tasks0 = A.renderTasks;
  A.renderTasks = function (flash) { tasks0.call(this, flash); const m = Sim.mission(this.cur); if (isEx(m) && flash) this.renderExList(true); };

  /* ---------- the Now bar: the challenge in focus, with its next hint ---------- */
  const now0 = A.renderNow;
  A.renderNow = function () {
    const m = Sim.mission(this.cur); if (!isEx(m) || !this.nowEl) return now0.call(this);
    const st = this.prog.tasks[m.id] || {}, d = focusOf(m, st), n = m.tasks.filter(t => st[t.id]).length;
    this.nowEl.className = "ac-now" + (d ? "" : " done"); this.nowEl.innerHTML = "";
    if (d) {
      const lv = exs(m.id).lv[d.id] || 0;
      this.nowEl.append(h("b", {}, `Challenge ${m.tasks.indexOf(d) + 1} of ${m.tasks.length}`), h("div", { class: "ac-now-t", html: this.md(d.text) }),
        h("button", { type: "button", class: "ac-now-hint", onclick: () => this.helpMe() }, lv === 0 ? "Stuck? Get a hint" : lv < 3 ? "Next hint" : "Answer shown"));
    } else { const nx = this.nextMission(m.id); this.nowEl.append(h("b", {}, "All solved"), h("div", { class: "ac-now-t" }, nx ? h("span", { onclick: () => this.open(nx.id) }, `Next sandbox: ${nx.title} →`) : "Every sandbox done. Try one again from scratch!")); }
    if (this.nowMini) { this.nowMini.innerHTML = ""; if (d) this.nowMini.append(h("span", { class: "cnt" }, `${n}/${m.tasks.length}`), h("b", {}, `Challenge ${m.tasks.indexOf(d) + 1}`), h("span", { html: this.md(d.text) })); }
  };
  const help0 = A.helpMe;
  A.helpMe = function () {
    const m = Sim.mission(this.cur); if (!isEx(m)) return help0.call(this);
    const st = this.prog.tasks[m.id] || {}, d = focusOf(m, st); if (!d) return;
    if (this.win() === "max") this.setWin("normal");
    if (exs(m.id).show === "done") { exs(m.id).show = "all"; this.renderPanel(); }
    this.showRung(m, d);
  };
}
