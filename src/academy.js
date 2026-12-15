/* ===================== ACADEMY (UI) =====================
   A thin layer over the simulator (src/sim-*.js): a mission picker, the mission panel, a terminal,
   an editor, and live views of the world (infrastructure map, pipelines, cluster, metrics).
   All state lives in one JSON world, saved to localStorage with the learner's progress. */
const Academy = {
  key: "devopsquest.academy.v1",
  w: null, prog: null, cur: null, view: "map", busy: false, lastFx: 0, timer: null, solPtr: 0,
  load() {
    let d = null; try { d = JSON.parse(localStorage.getItem(this.key) || "null"); } catch (e) {}
    this.prog = Object.assign({ done: {}, tasks: {}, peek: {}, hints: {}, resets: 0, lines: [] }, d && d.prog);
    this.w = d && d.w && d.w.v === 1 ? Sim.upgradeWorld(d.w) : Sim.newWorld(1000 + this.prog.resets);
    this.lastFx = this.w.seq;
  },
  save() { clearTimeout(this._st); this._st = setTimeout(() => { this._st = null; this.store(); }, 300); },
  // Save the main world and your progress. If the browser's storage is full, make room step by step: progress is never dropped silently.
  store() {
    const w = this.mainW || this.w, put = d => { try { localStorage.setItem(this.key, JSON.stringify(d)); return true; } catch (e) { return false; } };
    if (put({ w, prog: this.prog })) return true;
    const slim = { ...w, log: w.log.slice(-200).map(l => ({ ...l, out: (l.out || "").slice(0, 1500) })) };
    if (put({ w: slim, prog: this.prog })) return true;
    try { localStorage.removeItem("devopsquest.academy.ex.v1"); } catch (e) { /* blocked */ }
    if (put({ w: slim, prog: this.prog })) return true;
    const ok = put({ prog: this.prog });
    if (!this._full) { this._full = true; toast(ok ? "Your browser's storage is full. Your progress and XP are saved, but the simulated servers start fresh after a reload. Options → Reset the sandbox frees space." : "Your browser is blocking storage, so progress can't be saved in this window."); }
    return ok;
  },
  resetSandbox() {
    this.prog.resets++; this.w = Sim.newWorld(1000 + this.prog.resets); this.lastFx = this.w.seq; this.prog.lines = [];
    if (this.cur) this.note(Sim.startMission(this.w, this.cur));
    this.save(); this.render();
    toast("Fresh sandbox! Your mission progress is kept.");
  },
  finishedNow(m) { const st = this.prog.tasks[m.id] || {}; return m.tasks.every(t => st[t.id]) && (!m.quiz || st.quiz); },
  nextMission(id) { const all = Sim.missions, i = all.findIndex(m => m.id === id); return all.slice(i + 1).find(m => !this.prog.done[m.id]) || all[i + 1] || all.find(m => !this.prog.done[m.id] && m.id !== id) || null; },
  practiceAgain(id) {
    this.prog.resets++; this.w = Sim.newWorld(1000 + this.prog.resets); this.lastFx = this.w.seq;
    this.prog.tasks[id] = {}; this.prog.hints[id] = 0; (this.prog.replays = this.prog.replays || {})[id] = (this.prog.replays[id] || 0) + 1;
    this.open(id); this.tab = "practice"; this.renderPanel();
    toast("Fresh sandbox. Practise as often as you like (XP is only awarded once).");
  },
  missionXp(m) { return this.prog.peek[m.id] ? Math.round(m.xp / 2) : m.xp; },
  // tasks tick off live and stay ticked
  evaluate() {
    const m = this.cur && Sim.mission(this.cur); if (!m) return;
    const res = Sim.evaluate(this.w, m), st = this.prog.tasks[m.id] = this.prog.tasks[m.id] || {};
    let fresh = 0;
    for (const [k, v] of Object.entries(res)) if (v && !st[k]) { st[k] = true; fresh++; }
    if (fresh) { Sfx.play("good"); this.renderTasks(true); }
    const all = m.tasks.every(t => st[t.id]) && (!m.quiz || st.quiz);
    if (all && !this.prog.done[m.id]) this.complete(m);
    else if (all && fresh && (this.prog.replays || {})[m.id]) { Sfx.play("win"); Confetti.fire(); toast(`${m.title}: completed again. Nice practice!`); setTimeout(() => this.renderPanel(), 300); }
    if (fresh) this.save();
  },
  complete(m) {
    this.prog.done[m.id] = this.prog.peek[m.id] ? "peek" : "solo";
    const xp = this.missionXp(m); addXp(xp);
    Sfx.play("win"); Confetti.fire(); touchStreak(); announceAchievements(); App.renderStats();
    const nx = this.nextMission(m.id); toast(`${m.title}: mission complete! +${xp} XP${nx ? ` · Up next: ${nx.title}` : ""}`);
    this.save();
    setTimeout(() => { this.renderPanel(); this.renderNow(); }, 400);
  },
  note(text) { if (text) this.print([`\x1b[36m[academy] ${text}\x1b[0m`]); },

  /* ---------- rendering ---------- */
  render() {
    const root = $("#academy"); if (!root) return;
    if (!this.w) this.load();
    root.innerHTML = "";
    document.body.dataset.wide = this.cur ? "1" : "";
    if (!this.cur || !Sim.mission(this.cur)) { this.cur = null; document.body.dataset.wide = ""; root.append(this.picker()); this.stopTimer(); return; }
    root.append(this.playView());
    this.startTimer();
    requestAnimationFrame(() => { this.input && this.input.focus({ preventScroll: true }); this.scrollTerm(); });
  },
  picker() {
    const total = Sim.missions.length, done = Sim.missions.filter(m => this.prog.done[m.id]).length;
    const next = Sim.missions.find(m => !this.prog.done[m.id]);
    const learnFirst = this.prog.learnFirst !== false;
    const toggle = h("input", { type: "checkbox", id: "ac-learnfirst", onchange: e => { this.prog.learnFirst = e.target.checked; this.save(); } }); toggle.checked = learnFirst;
    const head = h("section", { class: "ac-card ac-hero" },
      h("div", { class: "ac-hero-text" },
        h("div", { class: "ac-kicker" }, "Academy"),
        h("h1", {}, "Learn DevOps by doing it"),
        h("p", {}, "Servers, DNS, containers, pipelines, clouds and clusters that react to real commands. Nothing to install, nothing to break."),
        h("ol", { class: "ac-how" },
          h("li", {}, h("b", {}, "Read"), " a short lesson: what it is and why it matters"),
          h("li", {}, h("b", {}, "Practise"), " in a real-feeling Linux terminal, one task at a time"),
          h("li", {}, h("b", {}, "Answer"), " one question to finish and earn XP"))),
      h("div", { class: "ac-hero-side" },
        h("div", { class: "ac-stat" }, h("b", {}, `${done}`), h("span", {}, `of ${total} missions done`)),
        h("div", { class: "ac-bar", role: "progressbar", "aria-valuenow": String(done), "aria-valuemax": String(total) }, h("i", { style: `width:${done / total * 100}%` })),
        next ? h("button", { class: "ac-btn primary", type: "button", onclick: () => this.open(next.id) }, done ? `Continue: ${next.title}` : "Start the first mission") : h("p", { class: "ac-muted" }, "Every mission done. Nice work."),
        h("label", { class: "ac-check", for: "ac-learnfirst" }, toggle, "Show the lesson before each mission"),
        h("div", { class: "ac-hero-notes" }, "Plain-English notes for every mission: ",
          h("button", { class: "ac-link", type: "button", onclick: () => this.downloadNotes(Sim.missions, "devops-quest-notes.md") }, "download"), " · ",
          h("button", { class: "ac-link", type: "button", onclick: () => this.printNotes(Sim.missions) }, "print / PDF"))));
    const stages = h("div", { class: "ac-stages" }, Sim.stages.map(st => {
      const ms = Sim.missions.filter(m => m.stage === st.n), d = ms.filter(m => this.prog.done[m.id]).length;
      return h("section", { class: "ac-card ac-stage", style: `--hue:${(st.n * 29 + 230) % 360}` },
        h("header", { class: "ac-stage-h" },
          h("span", { class: "ac-stage-n", "aria-hidden": "true" }, String(st.n)),
          h("div", { class: "ac-stage-t" }, h("span", { class: "ac-stage-k" }, `Stage ${st.n}`), h("h2", {}, st.title), h("p", {}, st.blurb)),
          h("span", { class: "ac-stage-c" + (d === ms.length ? " done" : "") }, d === ms.length ? "✓ Done" : `${d}/${ms.length}`)),
        h("div", { class: "ac-stage-bar", "aria-hidden": "true" }, h("i", { style: `width:${d / ms.length * 100}%` })),
        h("ul", { class: "ac-mrows" }, ms.map((m, k) => { const L = Sim.lessons[m.id]; const isDone = this.prog.done[m.id]; const started = !isDone && Object.keys(this.prog.tasks[m.id] || {}).length;
          return h("li", {}, h("button", { class: "ac-mrow", type: "button", onclick: () => this.open(m.id) },
            h("span", { class: "ac-micon " + (isDone ? "done" : started ? "started" : ""), "aria-label": isDone ? "Done" : started ? "In progress" : "Not started" }, isDone ? "" : `${st.n}.${k + 1}`),
            h("span", { class: "ac-mrow-t" }, m.title, next === m ? h("span", { class: "ac-upnext" }, "Up next") : started ? h("span", { class: "ac-upnext started" }, "In progress") : null),
            h("span", { class: "ac-mrow-meta" }, L ? `${L.min} min read · ` : "", isDone ? "Done" : `${m.xp} XP`))); })));
    }));
    const tab = this.homeTab || "missions";
    const tabs = h("div", { class: "ac-home-tabs", role: "tablist" }, [["missions", "Missions"], ["exercises", "Exercises"], ["map", "Skill map"], ["guide", "Troubleshooting guide"]].map(([id, label]) => h("button", { type: "button", role: "tab", class: "ac-home-tab" + (tab === id ? " on" : ""), "aria-selected": String(tab === id), onclick: () => { this.homeTab = id; this.render(); } }, label)));
    return h("div", { class: "ac-page" }, head, tabs, tab === "map" ? this.skillMap() : tab === "guide" ? this.guide() : tab === "exercises" && this.exercisesHome ? this.exercisesHome() : stages);
  },
  // the path from first command to job-ready, grouped into skill areas
  skillMap() {
    const G = [
      { t: "Linux & scripting", d: "The shell, text tools, permissions, processes, Bash and Git.", st: [0], lv: 1 },
      { t: "Running servers", d: "SSH and hardening, systemd, cron, logs, performance.", st: [1], lv: 1 },
      { t: "Networking", d: "Ports, DNS, proxies, HTTPS, load balancers, subnets.", st: [2], lv: 1 },
      { t: "Containers", d: "Images, Compose, container networking, backups.", st: [3], lv: 1 },
      { t: "CI/CD and self-hosting", d: "Pipelines, gates, environments, rollbacks, deploying to a server.", st: [4, 5], lv: 2 },
      { t: "Infrastructure as Code & cloud", d: "Terraform, Ansible, cloud load balancers, IAM, VPCs, OIDC.", st: [6, 7, 10], lv: 2 },
      { t: "Kubernetes", d: "Workloads, probes, resources, Services, autoscaling, storage, RBAC, Helm, GitOps.", st: [8], lv: 2 },
      { t: "Observability", d: "Metrics, logs, alerts and SLOs.", st: [9], lv: 2 },
      { t: "Incidents & ownership", d: "Game days, postmortems and the launch capstone.", st: [11], lv: 3 }
    ];
    const LV = { 1: ["Foundations", "Junior-ready: you can run and debug a Linux server, its network and containers."], 2: ["DevOps toolkit", "Mid-level: you automate delivery, infrastructure and clusters, and can see what they're doing."], 3: ["Senior habits", "You handle incidents calmly, learn from them, and can launch a service end to end."] };
    const done = m => !!this.prog.done[m.id];
    const ms = g => Sim.missions.filter(m => g.st.includes(m.stage));
    const pct = lv => { const all = G.filter(g => g.lv === lv).flatMap(ms); return all.length ? Math.round(all.filter(done).length / all.length * 100) : 0; };
    const meter = h("section", { class: "ac-card ac-levels" }, [1, 2, 3].map(lv => h("div", { class: "ac-level" + (pct(lv) === 100 ? " full" : "") },
      h("div", { class: "ac-level-h" }, h("span", { class: "ac-level-n" }, String(lv)), h("b", {}, LV[lv][0]), h("span", { class: "ac-level-pct" }, pct(lv) + "%")),
      h("div", { class: "ac-bar" }, h("i", { style: `width:${pct(lv)}%` })), h("p", {}, LV[lv][1]))));
    const groups = G.map((g, i) => { const list = ms(g); const d = list.filter(done).length;
      return h("section", { class: "ac-card ac-skill" + (d === list.length ? " full" : "") },
        h("div", { class: "ac-skill-h" }, h("span", { class: "ac-skill-i" }, String(i + 1)), h("div", {}, h("h3", {}, g.t), h("p", {}, g.d)), h("span", { class: "ac-stage-c" + (d === list.length ? " done" : "") }, `${d}/${list.length}`)),
        h("div", { class: "ac-skill-chips" }, list.map(m => h("button", { type: "button", class: "ac-chip" + (done(m) ? " done" : ""), onclick: () => this.open(m.id), title: m.title }, done(m) ? "✓ " : "", m.title)))); });
    return h("div", { class: "ac-map" }, meter, h("div", { class: "ac-skills" }, groups));
  },
  // symptom → checks → commands → missions that practise it
  guide() {
    const list = h("div", { class: "ac-guide-list" });
    const draw = q => {
      list.innerHTML = ""; const qq = q.trim().toLowerCase();
      const items = Sim.playbook.filter(e => !qq || (e.s + " " + e.tags + " " + e.steps.join(" ")).toLowerCase().includes(qq));
      if (!items.length) { list.append(h("p", { class: "ac-muted" }, "Nothing matches. Try a word like 502, disk, dns, pod or ssh.")); return; }
      items.forEach(e => list.append(h("details", { class: "ac-card ac-guide-item", open: !!qq && items.length <= 3 },
        h("summary", {}, h("span", { class: "ac-guide-s" }, e.s), h("span", { class: "ac-guide-n" }, `${e.steps.length} checks`)),
        h("div", { class: "ac-guide-body" },
          h("div", {}, h("div", { class: "ac-note-k" }, "Check, in this order"), h("ol", { class: "ac-guide-steps" }, e.steps.map(t => h("li", { html: this.md(t) })))),
          h("div", {}, h("div", { class: "ac-note-k" }, "Commands"), h("div", { class: "ac-guide-cmds" }, e.cmds.map(c => h("button", { type: "button", class: "ac-cmdchip", title: "Copy", onclick: ev => { const b = ev.currentTarget; if (navigator.clipboard) navigator.clipboard.writeText(c).then(() => { b.classList.add("ok"); setTimeout(() => b.classList.remove("ok"), 900); }).catch(() => {}); } }, h("code", {}, c)))),
            h("div", { class: "ac-note-k", style: "margin-top:12px" }, "Practise it"), h("div", { class: "ac-guide-ms" }, e.m.map(id => Sim.mission(id)).filter(Boolean).map(m => h("button", { type: "button", class: "ac-chip" + (this.prog.done[m.id] ? " done" : ""), onclick: () => this.open(m.id) }, m.title))))))));
    };
    const input = h("input", { class: "ac-input ac-guide-q", type: "search", placeholder: "What's going wrong? e.g. 502, disk full, pod pending, ssh", "aria-label": "Search the troubleshooting guide", oninput: e => draw(e.target.value) });
    draw("");
    return h("div", { class: "ac-guide" }, h("section", { class: "ac-card ac-guide-head" }, h("h2", {}, "Something's broken. Where do I start?"), h("p", { class: "ac-muted" }, "Pick the symptom you see. Each one lists what to check in order, the commands, and the missions where you practise it."), input), list);
  },
  open(id) {
    this.cur = id; this.solPtr = 0;
    this.tab = this.prog.learnFirst !== false && !this.prog.done[id] && !(this.prog.read || {})[id] && !Object.keys(this.prog.tasks[id] || {}).length ? "learn" : "practice";
    acHash("#academy/" + id);
    // coming back to a mission that's only half done: keep what you did, and (if nothing else was opened since) your terminal session too
    const m = Sim.mission(id), st = this.prog.tasks[id] || {}, w = this.w;
    const begun = !this.prog.done[id] && w.mstart[id] != null && (w.active === id || m.tasks.some(t => st[t.id]));
    if (begun && w.active === id) {
      w.pending = null; this.render(); this.note("Welcome back. Everything is as you left it."); this.evaluate(); this.save(); window.scrollTo(0, 0); return;
    }
    const wasAway = begun && Sim.sshTargets(m);
    const note = Sim.startMission(w, id, { resume: begun });
    this.prog.lines = [];
    this.render();
    this.print([`\x1b[1m${m.title}\x1b[0m`]);
    this.note(note);
    if (begun) this.note(`Welcome back: your work is still there, in a new terminal on your laptop.${wasAway && wasAway.length ? ` To carry on working on a server, log in again: ${wasAway.map(c => "`" + c + "`").join(" or ")}.` : ""} If another mission changed something you need, use Options → Re-run setup.`);
    this.print(["\x1b[2mType help for tips. Tab completes, ↑/↓ for history.\x1b[0m"]);
    this.evaluate(); this.save(); window.scrollTo(0, 0);
  },
  leave() { document.body.classList.remove("ac-noscroll"); this.cur = null; acHash("#academy"); this.render(); window.scrollTo(0, 0); },
  playView() {
    const m = Sim.mission(this.cur);
    if (!this.tab) this.tab = "practice";
    this.panel = h("aside", { class: "ac-card ac-panel", "aria-label": "Mission" });
    this.log = h("div", { class: "ac-scroll", role: "log", "aria-live": "polite" });
    this.promptEl = h("span", { class: "ac-prompt" });
    this.mirror = h("span", { class: "ac-mirror", "aria-hidden": "true" });
    this.input = h("input", { class: "ac-in", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false", "aria-label": "Terminal input. Type a command and press Enter" });
    this.input.addEventListener("keydown", e => this.onKey(e));
    ["input", "keyup", "click", "select", "focus", "blur"].forEach(ev => this.input.addEventListener(ev, () => this.drawLine()));
    this.form = h("form", { class: "ac-line", onsubmit: e => { e.preventDefault(); this.run(this.input.value); } }, this.promptEl, h("span", { class: "ac-edit" }, this.mirror, this.input));
    this.out = h("div", { class: "ac-out" }, this.log, this.form);
    // follow new output while the view is at the bottom; scrolling up to read pauses it until you scroll back down
    this.stick = true; this.out.addEventListener("scroll", () => { const o = this.out; this.stick = o.scrollHeight - o.scrollTop - o.clientHeight < 60; }, { passive: true });
    this.nowEl = h("div", { class: "ac-now", "aria-live": "polite" });
    this.termTitle = h("span", { class: "ac-term-title" }, "terminal");
    this.nowMini = h("div", { class: "ac-now-mini", "aria-live": "polite" });
    const stop = f => e => { e.stopPropagation(); f(); };
    const tb = (label, title, f, cls = "") => h("button", { class: "ac-tbtn " + cls, type: "button", title, "aria-label": title, onclick: stop(f) }, label);
    this.helpEl = h("div", { class: "ac-keys", hidden: true, onclick: e => e.stopPropagation() },
      h("b", {}, "Terminal shortcuts"),
      h("dl", {}, ...[["Tab", "complete (Tab twice lists choices)"], ["↑ / ↓", "previous / next command"], ["Ctrl+R", "search your history"], ["Ctrl+A / Ctrl+E", "start / end of line"], ["Ctrl+U / Ctrl+K", "delete before / after the cursor"], ["Ctrl+W", "delete the previous word"], ["Ctrl+Y", "paste what you deleted"], ["Ctrl+C", "cancel the line or stop output"], ["Ctrl+L", "clear the screen"], ["Ctrl+D", "log out of ssh"], ["Ctrl+Shift+C / V", "copy / paste"], ["Ctrl + = / − / 0", "bigger / smaller / normal text"], ["double-click title", "maximise or restore"], ["Esc", "leave maximised view"]].flatMap(([k, d]) => [h("dt", {}, k), h("dd", {}, d)])));
    this.grip = h("div", { class: "ac-grip", title: "Drag to resize", "aria-hidden": "true" });
    this.grip.addEventListener("pointerdown", e => this.dragResize(e));
    // detached (floating) window: drag it by the title bar, resize it from the corner
    this.fgrip = h("div", { class: "ac-fresize", title: "Drag to resize", "aria-hidden": "true" });
    this.fgrip.addEventListener("pointerdown", e => this.floatDrag(e, "size"));
    this.copyBtn = h("button", { type: "button", class: "ac-copysel", hidden: true, onmousedown: e => e.preventDefault(), onclick: e => { e.stopPropagation(); this.copySelection(); } }, "Copy");
    const term = this.termEl = h("section", { class: "ac-term", onmousedown: e => { if (e.button === 0 && !e.target.closest("button,.ac-keys")) this.mouseDown = true; }, onclick: e => { if (!this.tsel().toString() && !e.target.closest("button,.ac-keys")) this.input.focus({ preventScroll: true }); } },
      h("div", { class: "ac-term-bar", onpointerdown: e => { if (this.isFloat() && !e.target.closest("button")) this.floatDrag(e, "move"); }, ondblclick: e => { if (!e.target.closest("button")) this.setWin(this.win() === "max" ? "normal" : "max"); } },
        h("span", { class: "ac-term-tools" },
          tb("A−", "Smaller text (Ctrl+−)", () => this.zoom(-1)), tb("A+", "Bigger text (Ctrl+=)", () => this.zoom(1)),
          tb("⌫", "Clear the screen (Ctrl+L or type clear)", () => this.clearScreen()),
          tb("?", "Keyboard shortcuts", () => { this.helpEl.hidden = !this.helpEl.hidden; })),
        this.termTitle,
        // GNOME / Ubuntu window buttons: minimise, maximise, close on the right
        h("span", { class: "ac-wbtns" },
          this.detachBtn = h("button", { type: "button", class: "w-detach", title: "Detach: open the terminal in its own window (minimise the page, or drag it to another screen)", "aria-label": "Detach or dock the terminal", onclick: stop(() => this.setDetached(!this.termPrefs().detached)) }),
          h("button", { type: "button", class: "w-min", title: "Minimise", "aria-label": "Minimise terminal", onclick: stop(() => this.setWin(this.win() === "min" ? "normal" : "min")) }),
          h("button", { type: "button", class: "w-max", title: "Maximise / restore (or double-click the title bar)", "aria-label": "Maximise or restore terminal", onclick: stop(() => this.setWin(this.win() === "max" ? "normal" : "max")) }),
          this.closeBtn = h("button", { type: "button", class: "w-close", title: "Close (minimises; your session keeps running)", "aria-label": "Close terminal window", onclick: stop(() => this.closeTerm()) }))),
      this.nowMini, this.out, this.copyBtn, this.helpEl, this.grip, this.fgrip,
      h("button", { type: "button", class: "ac-restore", onclick: stop(() => this.setWin("normal")) }, "Terminal minimised. Your session is still running. ", h("u", {}, "Open it")));
    this.viewsEl = h("section", { class: "ac-card ac-views" });
    const wrap = this.playEl = h("div", { class: "ac-play" }, this.panel, h("div", { class: "ac-main" }, this.nowEl, term, this.viewsEl));
    this.renderPanel(); this.renderViews(); this.applyWin();
    this.log.innerHTML = ""; this.prog.lines.slice(-400).forEach(l => this.log.append(this.lineEl(l)));
    this.setPrompt();
    this.updateTitle();
    const more = h("details", { class: "ac-more" }, h("summary", {}, "Options"),
      h("div", { class: "ac-menu" },
        h("button", { type: "button", onclick: () => { more.open = false; this.practiceAgain(m.id); } }, "Practice this mission again (fresh sandbox)"),
        h("button", { type: "button", onclick: () => { this.note(Sim.startMission(this.w, m.id) || "Mission restarted."); more.open = false; this.renderAll(); } }, "Re-run setup (keep your work)"),
        h("button", { type: "button", onclick: () => { more.open = false; confirmInline(this.topEl, "Reset the whole simulated world? Your progress and XP stay.", () => this.resetSandbox()); } }, "Reset the sandbox")));
    this.topEl = h("div", { class: "ac-topbar" },
      h("nav", { class: "ac-crumbs", "aria-label": "Breadcrumb" },
        h("button", { class: "ac-link", type: "button", onclick: () => this.leave() }, "Academy"), h("span", { "aria-hidden": "true" }, "/"),
        h("span", {}, m.sec ? "Exercises: Security" : `Stage ${m.stage}: ${Sim.stages[m.stage].title}`), h("span", { "aria-hidden": "true" }, "/"), h("b", {}, m.title)),
      more);
    const page = h("div", { class: "ac-page" }, this.topEl, wrap);
    this.applyWin(); // a detached terminal lives outside the two columns, so place it now the page exists
    return page;
  },
  // inline markdown: `code`, **bold**, *italic* (never inside code)
  md: s => esc(s).split(/(`[^`]+`)/).map(part => part.startsWith("`") && part.endsWith("`") && part.length > 1 ? `<code>${part.slice(1, -1)}</code>` : part.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s.,;:)!?]|$)/g, "$1<em>$2</em>")).join(""),
  // lesson text: paragraphs, "- " bullets, `code`, **bold**
  // plus ``` code blocks (shown as-is) and "> " tip boxes
  prose(text) { return text.split(/(```[\s\S]*?```)/).map(part => part.startsWith("```") ? `<pre class="ac-snip"><code>${esc(part.replace(/^```\w*\n?/, "").replace(/\n?```$/, ""))}</code></pre>` : this.prose1(part.trim())).join(""); },
  prose1(text) { if (!text) return ""; return text.split(/\n\n+/).map(block => { if (/^> /.test(block)) return `<p class="ac-tip">${this.md(block.replace(/^> /gm, "").replace(/\n/g, " "))}</p>`; const ls = block.split("\n"); if (ls.every(l => /^- /.test(l))) return `<ul>${ls.map(l => `<li>${this.md(l.slice(2))}</li>`).join("")}</ul>`; if (ls.some(l => /^- /.test(l))) { const first = ls.filter(l => !/^- /.test(l)); const items = ls.filter(l => /^- /.test(l)); return `<p>${this.md(first.join(" "))}</p><ul>${items.map(l => `<li>${this.md(l.slice(2))}</li>`).join("")}</ul>`; } if (/^\d\. /.test(block)) return `<ol>${block.split(/\s(?=\d\. )/).map(s => `<li>${this.md(s.replace(/^\d\. /, ""))}</li>`).join("")}</ol>`; return `<p>${this.md(block.replace(/\n/g, " "))}</p>`; }).join(""); },
  // "Where things are": the addresses a mission uses (production and staging URLs, servers, the repo), taken from its own steps
  whereList(m) {
    const texts = [m.story || "", ...(m.tasks || []).map(t => t.text || ""), ...(m.hints || []), ...(m.solution || []).map(s => typeof s === "string" ? s : s && s.edit ? s.edit + "\n" + (s.text || "") : "")].join("\n");
    const skip = /(^|\.)(github\.com|githubusercontent\.com|nmap\.org|sqlmap\.org|ubuntu\.com|nodesource\.com|docker\.com|hashicorp\.com|k8s\.io|kubernetes\.io|amazonaws\.com|letsencrypt\.org|example\.com)$/i;
    const urls = new Map(), ssh = new Set(); let mm;
    const reU = /\bhttps?:\/\/([a-z0-9][a-z0-9.-]*[a-z0-9])(:\d+)?/gi;
    while ((mm = reU.exec(texts))) { const host = mm[1].toLowerCase(); if (skip.test(host) || /\$|\{/.test(host)) continue; const origin = mm[0].replace(/^(https?:\/\/)/i, (q, x) => x.toLowerCase()); if (!urls.has(origin)) urls.set(origin, host); }
    const reS = /\bssh\s+(?:-[A-Za-z]+\s+(?:[^\s@]+\s+)?)*([a-z_][\w-]*@[a-z0-9][\w.-]*)/gi;
    while ((mm = reS.exec(texts))) if (!/github\.com$/.test(mm[1])) ssh.add(mm[1]);
    const label = (o, host) => /localhost|127\.0\.0\.1/.test(host) ? "On the machine itself" : /prod/.test(host) ? "Production" : /staging|stage/.test(host) ? "Staging" : "Website";
    const order = { Production: 0, Staging: 1, Website: 2, "On the machine itself": 3 };
    const rows = [...urls].map(([o, host]) => ({ k: label(o, host), v: o })).sort((p, q) => order[p.k] - order[q.k]);
    // the same site over http and https: keep https
    const out = rows.filter(r => !(r.v.startsWith("http://") && rows.some(q => q.v === r.v.replace("http://", "https://")))).slice(0, 6);
    for (const t of [...ssh].slice(0, 4)) out.push({ k: "Server (SSH)", v: "ssh " + t });
    if (/\bgh\s|git push/.test(texts)) out.push({ k: "GitHub repo", v: "github.com/you/catshop" });
    if (/ghcr\.io\/you\/catshop/.test(texts)) out.push({ k: "Image registry", v: "ghcr.io/you/catshop" });
    const extra = (m.where || []).filter(e => !out.some(r => r.v === e.v));
    return [...extra, ...out].sort((p, q) => (order[p.k] ?? 9) - (order[q.k] ?? 9));
  },
  whereEl(m) {
    const rows = this.whereList(m); if (!rows.length) return null;
    return h("div", { class: "ac-where" }, h("span", { class: "ac-where-k" }, "Where things are"),
      h("dl", {}, rows.flatMap(r => [h("dt", {}, r.k), h("dd", {}, h("code", {}, r.v))])));
  },
  setTab(t) { this.tab = t; if (t === "practice") { const m = Sim.mission(this.cur); (this.prog.read = this.prog.read || {})[m.id] = 1; this.save(); } this.renderPanel(); this.panel.scrollTop = 0; if (t === "practice") { this.input.focus({ preventScroll: true }); this.scrollTerm(); } else { const top = this.panel.getBoundingClientRect().top + window.scrollY - 12; if (window.scrollY > top) window.scrollTo({ top, behavior: "smooth" }); } },
  renderPanel() {
    const m = Sim.mission(this.cur); if (!m || !this.panel) return;
    const p = this.panel; p.innerHTML = "";
    p.style.setProperty("--hue", String((m.stage * 29 + 230) % 360));
    const done = this.prog.done[m.id], st = this.prog.tasks[m.id] || {};
    const nDone = m.tasks.filter(t => st[t.id]).length;
    const L = Sim.lessons[m.id], N = Sim.notes && Sim.notes[m.id];
    const tabs = h("div", { class: "ac-tabs2", role: "tablist" },
      [["learn", "Learn"], ["practice", `Practice · ${nDone}/${m.tasks.length}`], N ? ["notes", "Notes"] : null].filter(Boolean).map(([id, label]) => h("button", { class: "ac-tab2" + (this.tab === id ? " on" : ""), type: "button", role: "tab", "aria-selected": String(this.tab === id), onclick: () => this.setTab(id) }, label)));
    const stage = Sim.stages.find(s => s.n === m.stage);
    p.append(h("header", { class: "ac-ph" },
      h("span", { class: "ac-ph-icon", "aria-hidden": "true" }, `${m.stage}.${Sim.missions.filter(q => q.stage === m.stage).indexOf(m) + 1}`),
      h("div", { class: "ac-ph-main" },
        h("span", { class: "ac-kicker" }, `Stage ${m.stage} · ${stage ? stage.title : ""}`),
        h("h1", {}, m.title),
        h("div", { class: "ac-ph-meta" }, L ? h("span", {}, `${L.min} min`) : null, h("span", {}, `${m.tasks.length} tasks`), h("span", { class: "ac-xp" + (done ? " done" : "") }, done ? "✓ Completed" : `${this.missionXp(m)} XP`)))), tabs,
      this.pbarEl = h("div", { class: "ac-pbar", role: "progressbar", "aria-label": "Mission progress" }, h("i")));
    const body = h("div", { class: "ac-pbody" }); p.append(body);
    if (this.playEl) this.playEl.classList.toggle("reading", (this.tab === "learn" && !!L) || (this.tab === "notes" && !!N));
    if (this.tab === "notes" && N) { this.renderNotes(body, m); this.renderNow(); this.renderTasks(false); return; }
    if (this.tab === "learn" && L) {
      const secs = L.sections.map(([t, text], k) => ({ id: `ac-sec-${k}`, label: t, el: h("section", { class: "ac-sec", id: `ac-sec-${k}` }, h("div", { class: "ac-sec-h" }, h("span", { class: "ac-sec-n" }, String(k + 1)), h("h2", {}, t)), h("div", { class: "ac-prose", html: this.prose(text) })) }));
      const D = Sim.deep && Sim.deep[m.id]; const extra = [];
      const EX = Sim.examples && Sim.examples[m.id];
      if (EX) secs.push({ id: "ac-sec-example", label: "Real-world example", el: h("section", { class: "ac-sec ac-example", id: "ac-sec-example" }, h("div", { class: "ac-example-k" }, "Real-world example"), h("h2", {}, EX.t), h("div", { class: "ac-prose", html: this.prose(EX.x) })) });
      if (D && D.check) extra.push({ id: "ac-sec-check", label: "When it breaks: a checklist", el: h("section", { class: "ac-sec", id: "ac-sec-check" }, h("div", { class: "ac-sec-h" }, h("span", { class: "ac-sec-n" }, "✓"), h("h2", {}, "When it breaks: a checklist")), h("p", { class: "ac-read-meta", style: "margin:0 0 10px" }, "When this breaks in real life, check in this order:"), h("ol", { class: "ac-checklist" }, D.check.map(t => h("li", { html: this.md(t) })))) });
      if (D && D.qa) extra.push({ id: "ac-sec-qa", label: "Interview questions", el: h("section", { class: "ac-sec", id: "ac-sec-qa" }, h("div", { class: "ac-sec-h" }, h("span", { class: "ac-sec-n" }, "?"), h("h2", {}, "Interview questions")), h("p", { class: "ac-read-meta", style: "margin:0 0 10px" }, "Answer out loud first, then click to compare."), ...D.qa.map(([q, a]) => h("details", { class: "ac-qa" }, h("summary", { html: this.md(q) }), h("p", { html: this.md(a) })))) });
      const cmds = { id: "ac-sec-cmds", label: "Commands you'll use", el: h("section", { class: "ac-sec", id: "ac-sec-cmds" }, h("div", { class: "ac-sec-h" }, h("span", { class: "ac-sec-n" }, "⌘"), h("h2", {}, "Commands you'll use")), this.cmdTable(L.cmds)) };
      const intro = h("div", { class: "ac-read-intro" }, h("p", { class: "ac-read-goal" }, h("span", {}, "By the end you'll be able to"), L.goal), h("p", { class: "ac-read-meta" }, `${L.min} min read · ${L.sections.length} sections · then practise in the terminal`));
      const end = h("section", { class: "ac-read-end" }, h("div", {}, h("b", {}, "Ready to try it?"), h("span", {}, " Everything you just read, in a real-feeling terminal.")), h("div", { class: "ac-read-end-btns" }, h("button", { class: "ac-btn primary", type: "button", onclick: () => this.setTab("practice") }, "Start practising →"), N ? h("button", { class: "ac-btn", type: "button", onclick: () => this.setTab("notes") }, "Revise with notes") : null));
      this.readingLayout(body, [...secs, cmds, ...extra], intro, end, h("button", { class: "ac-btn primary small ac-toc-cta", type: "button", onclick: () => this.setTab("practice") }, "Start practising →"));
      this.renderNow(); this.renderTasks(false); return;
    }
    if (done && !this.finishedNow(m)) body.append(h("p", { class: "ac-replay" }, "Practising again. You've completed this mission before, so no extra XP this time."));
    if (done && this.finishedNow(m)) { const nx = this.nextMission(m.id); body.append(h("div", { class: "ac-done" }, h("div", {}, h("b", {}, "Mission complete."), nx ? h("span", {}, ` Up next: ${nx.title}`) : h("span", {}, " That was the last one. Well done!")),
      h("div", { class: "ac-done-btns" }, nx ? h("button", { class: "ac-btn small primary", type: "button", onclick: () => this.open(nx.id) }, "Next mission →") : h("button", { class: "ac-btn small primary", type: "button", onclick: () => this.leave() }, "All missions"),
        h("button", { class: "ac-btn small", type: "button", onclick: () => this.practiceAgain(m.id) }, "Practice again"),
        N ? h("button", { class: "ac-btn small", type: "button", onclick: () => this.setTab("notes") }, "Notes") : null))); }
    body.append(h("section", { class: "ac-brief" }, h("span", { class: "ac-brief-k" }, "Mission brief"), h("p", { html: this.md(m.story) }),
        this.whereEl(m),
        h("details", { class: "ac-why" }, h("summary", {}, "Why this matters"), h("p", {}, m.why))),
      h("h2", { class: "ac-h2" }, "Your tasks", h("span", {}, `${nDone} of ${m.tasks.length} done`)),
      this.tasksEl = h("ol", { class: "ac-tasks" }));
    if (m.quiz) {
      const answered = st.quiz, allTasks = nDone === m.tasks.length;
      const inp = h("input", { class: "ac-input", type: "text", placeholder: "Type your answer", "aria-label": "Your answer", spellcheck: "false" });
      body.append(h("section", { class: "ac-q" + (answered ? " ok" : "") }, h("h2", { class: "ac-h2" }, answered ? "Final question" : "Final question"), h("p", { html: this.md(m.quiz.q) }),
        answered ? h("p", { class: "ac-ok" }, "Answered correctly") : h("form", { class: "ac-q-form", onsubmit: e => { e.preventDefault(); if (inp.value.trim()) { this.run("submit " + inp.value.trim()); inp.value = ""; } } }, inp, h("button", { class: "ac-btn primary", type: "submit" }, "Check")),
        !answered && !allTasks ? h("p", { class: "ac-q-tip" }, "Tip: do the tasks first. The answer is in what you find.") : null));
    }
    const hintsShown = this.prog.hints[m.id] || 0;
    body.append(h("section", { class: "ac-help" }, h("span", { class: "ac-help-k" }, "Need a hand?"),
      h("div", { class: "ac-help-btns" },
        h("button", { class: "ac-btn small", type: "button", disabled: hintsShown >= m.hints.length, onclick: () => { this.prog.hints[m.id] = hintsShown + 1; this.save(); this.renderPanel(); } }, hintsShown >= m.hints.length ? "No more hints" : `Hint ${hintsShown + 1} of ${m.hints.length}`),
        this.solBtn = h("button", { class: "ac-btn small", type: "button", onclick: () => this.toggleSolution() }, "Show solution"),
        L ? h("button", { class: "ac-btn small ghost", type: "button", onclick: () => this.setTab("learn") }, "Lesson") : null,
        N ? h("button", { class: "ac-btn small ghost", type: "button", onclick: () => this.setTab("notes") }, "Notes") : null)));
    if (hintsShown) body.append(h("ol", { class: "ac-hints" }, m.hints.slice(0, hintsShown).map(t => h("li", { html: this.md(t) }))));
    body.append(this.askEl = h("div", { class: "pg-ask", hidden: true }), this.solEl = h("div", { class: "ac-sol", hidden: true }));
    this.renderTasks(false);
  },
  /* ---------- notes: plain-English revision notes, downloadable ---------- */
  // two-column reading layout: a sticky "On this page" list with progress, and the article
  readingLayout(body, secs, intro, end, cta) {
    const toc = h("nav", { class: "ac-toc", "aria-label": "On this page" }, h("div", { class: "ac-toc-k" }, "On this page"),
      h("div", { class: "ac-toc-bar", "aria-hidden": "true" }, h("i")),
      h("ol", {}, secs.map(sx => h("li", {}, h("a", { href: "#" + sx.id, "data-sec": sx.id, onclick: e => { e.preventDefault(); const el = document.getElementById(sx.id); if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 16, behavior: "smooth" }); } }, sx.label)))), cta || null);
    const article = h("article", { class: "ac-article" }, intro || null, ...secs.map(sx => sx.el), end || null);
    body.append(h("div", { class: "ac-read" }, toc, article));
    // highlight the section in view and fill the progress bar
    if (this.readObs) this.readObs.disconnect(); if (this.readScroll) window.removeEventListener("scroll", this.readScroll);
    const links = [...toc.querySelectorAll("a")];
    const mark = id => links.forEach(a => a.classList.toggle("on", a.dataset.sec === id));
    this.readObs = new IntersectionObserver(es => { const vis = es.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]; if (vis) mark(vis.target.id); }, { rootMargin: "-10% 0px -60% 0px" });
    secs.forEach(sx => this.readObs.observe(sx.el));
    mark(secs[0] && secs[0].id);
    const bar = toc.querySelector(".ac-toc-bar i");
    this.readScroll = () => { if (!article.isConnected) { window.removeEventListener("scroll", this.readScroll); return; } const r = article.getBoundingClientRect(); const pct = Math.max(0, Math.min(1, (window.innerHeight * 0.6 - r.top) / Math.max(1, r.height - window.innerHeight * 0.3))); bar.style.width = Math.round(pct * 100) + "%"; };
    window.addEventListener("scroll", this.readScroll, { passive: true }); this.readScroll();
  },
  // commands written as "a · b" are separate commands: show each on its own line with its own copy button
  cmdTable(cmds) {
    const copyBtn = c => h("button", { type: "button", class: "ac-copybtn", title: "Copy", "aria-label": `Copy ${c}`, onclick: e => { const b = e.currentTarget; (navigator.clipboard ? navigator.clipboard.writeText(c.replace(/ \[sim\]$/, "")) : Promise.reject()).then(() => { b.textContent = "✓"; setTimeout(() => (b.textContent = "⧉"), 1200); }).catch(() => {}); } }, "⧉");
    return h("table", { class: "ac-cmdtab" }, h("tbody", {}, cmds.map(([c, d]) => { const parts = c.split(/\s+·\s+/);
      return h("tr", {}, h("td", {}, parts.map(p => h("div", { class: "ac-cmdline" }, h("code", {}, p), copyBtn(p)))), h("td", {}, d)); })));
  },
  renderNotes(body, m) {
    const N = Sim.notes[m.id], L = Sim.lessons[m.id];
    const sec = (id, label, cls, ...kids) => ({ id, label, el: h("section", { class: "ac-sec " + (cls || ""), id }, ...kids) });
    const head = (n, t) => h("div", { class: "ac-sec-h" }, h("span", { class: "ac-sec-n" }, n), h("h2", {}, t));
    const secs = [
      sec("ac-n-tldr", "In one line", "ac-note-tldr", h("span", { class: "ac-note-k" }, "In one line"), h("p", { html: this.md(N.tldr) })),
      N.like ? sec("ac-n-like", "Think of it like this", "ac-note-like", h("span", { class: "ac-note-k" }, "Think of it like this"), h("p", { html: this.md(N.like) })) : null,
      sec("ac-n-points", "Key points", "", head("1", "Key points"), h("ol", { class: "ac-note-points" }, N.points.map(t => h("li", { html: this.md(t) })))),
      sec("ac-n-words", "Words to know", "", head("2", "Words to know"), h("div", { class: "ac-word-grid" }, N.words.map(([wd, d]) => h("div", { class: "ac-word" }, h("b", {}, wd), h("span", { html: this.md(d) }))))),
      L ? sec("ac-n-cmds", "Cheat sheet", "", head("3", "Cheat sheet"), this.cmdTable(L.cmds)) : null,
      N.watch && N.watch.length ? sec("ac-n-watch", "Watch out", "ac-note-watch", h("span", { class: "ac-note-k" }, "Watch out"), h("ul", {}, N.watch.map(t => h("li", { html: this.md(t) })))) : null
    ].filter(Boolean);
    const intro = h("div", { class: "ac-notes-bar" }, h("span", { class: "ac-read-meta" }, "Quick revision notes, in plain English"), h("span", { class: "ac-notes-btns" },
      h("button", { class: "ac-btn small", type: "button", onclick: () => this.downloadNotes([m], `${m.id}-notes.md`) }, "Download"),
      h("button", { class: "ac-btn small", type: "button", onclick: () => this.printNotes([m]) }, "Print / PDF")));
    const end = h("section", { class: "ac-read-end" }, h("div", {}, h("b", {}, "Want the full story?"), h("span", {}, " The lesson explains the why behind each point.")), h("div", { class: "ac-read-end-btns" }, h("button", { class: "ac-btn", type: "button", onclick: () => this.setTab("learn") }, "Read the lesson"), h("button", { class: "ac-btn primary", type: "button", onclick: () => this.setTab("practice") }, "Practise →")));
    this.readingLayout(body, secs, intro, end, h("button", { class: "ac-link ac-toc-cta", type: "button", onclick: () => this.downloadNotes(Sim.missions, "devops-quest-notes.md") }, "Notes for every mission"));
  },
  notesMd(ms) {
    const plain = t => String(t);
    return ms.filter(m => Sim.notes[m.id]).map(m => {
      const N = Sim.notes[m.id], L = Sim.lessons[m.id], st = Sim.stages.find(s => s.n === m.stage);
      return [`# ${m.title}`, `_Stage ${m.stage}: ${st ? st.title : ""}_`, "", `**In one line:** ${plain(N.tldr)}`, "", N.like ? `**Think of it like this:** ${plain(N.like)}\n` : null,
        "## Key points", ...N.points.map(t => `- ${plain(t)}`), "", "## Words to know", ...N.words.map(([w, d]) => `- **${w}**: ${plain(d)}`), "",
        L ? ["## Cheat sheet", "| Command | What it does |", "|---|---|", ...L.cmds.map(([c, d]) => `| \`${c.replace(/\|/g, "\\|")}\` | ${d} |`), ""].join("\n") : null,
        N.watch && N.watch.length ? ["## Watch out", ...N.watch.map(t => `- ${plain(t)}`)].join("\n") : null].filter(x => x !== null).join("\n");
    }).join("\n\n---\n\n") + "\n";
  },
  downloadNotes(ms, name) {
    const head = ms.length > 1 ? "# DevOps Quest: Academy notes\n\nPlain-English revision notes for every mission.\n\n---\n\n" : "";
    const url = URL.createObjectURL(new Blob([head + this.notesMd(ms)], { type: "text/markdown" }));
    const a = h("a", { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(ms.length > 1 ? "Downloaded notes for every mission" : "Notes downloaded");
  },
  printNotes(ms, cover, title) { // cover: optional HTML page printed first (the stage notes use it)
    const md = t => esc(t).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
    const html = ms.map(m => { const N = Sim.notes[m.id], L = Sim.lessons[m.id]; return `<article><h1>${esc(m.title)}</h1><p class="k">Stage ${m.stage}</p><p class="t"><b>In one line:</b> ${md(N.tldr)}</p>${N.like ? `<p class="l"><b>Think of it like this:</b> ${md(N.like)}</p>` : ""}<h2>Key points</h2><ul>${N.points.map(t => `<li>${md(t)}</li>`).join("")}</ul><h2>Words to know</h2><dl>${N.words.map(([w, d]) => `<dt>${esc(w)}</dt><dd>${md(d)}</dd>`).join("")}</dl>${L ? `<h2>Cheat sheet</h2><table>${L.cmds.map(([c, d]) => `<tr><td><code>${esc(c)}</code></td><td>${esc(d)}</td></tr>`).join("")}</table>` : ""}${N.watch ? `<h2>Watch out</h2><ul>${N.watch.map(t => `<li>${md(t)}</li>`).join("")}</ul>` : ""}</article>`; }).join("");
    const win = window.open("", "_blank"); if (!win) { toast("Allow pop-ups to print the notes"); return; }
    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title || (ms.length > 1 ? "DevOps Quest notes" : ms[0].title + " notes"))}</title><style>body{font:15px/1.55 system-ui,sans-serif;color:#1f2430;max-width:720px;margin:32px auto;padding:0 20px}h1{font-size:1.5rem;margin:0}h2{font-size:1.05rem;margin:18px 0 6px}.k{color:#667;margin:2px 0 12px}.t{font-size:1.05rem}.l{background:#f3f0ff;border-radius:8px;padding:8px 12px}code{font:13px ui-monospace,monospace;background:#f1f3f7;padding:1px 4px;border-radius:4px}dt{font-weight:700;margin-top:6px}dd{margin:0 0 0 0;color:#444}table{border-collapse:collapse;width:100%}td{border-top:1px solid #e3e6ee;padding:5px 8px 5px 0;vertical-align:top}article{page-break-after:always}</style></head><body>${cover || ""}${html}<script>window.onload=()=>window.print()<\/script></body></html>`);
    win.document.close();
  },
  renderNow() {
    const m = Sim.mission(this.cur); if (!m || !this.nowEl) return;
    const st = this.prog.tasks[m.id] || {}; const next = m.tasks.find(t => !st[t.id]);
    const fin = this.prog.done[m.id] && this.finishedNow(m);
    this.nowEl.className = "ac-now" + (fin ? " done" : "");
    const nx = this.nextMission(m.id);
    const stepN = next ? m.tasks.indexOf(next) + 1 : 0;
    this.nowEl.innerHTML = fin ? (nx ? `<b>Mission complete</b>Up next: <span data-next="${nx.id}">${esc(nx.title)} →</span>` : `<b>Mission complete</b>That was the last mission. <span>Back to all missions</span>`) : next ? `<b>Step ${stepN} of ${m.tasks.length}</b><div class="ac-now-t">${this.md(next.text)}</div>` : m.quiz && !st.quiz ? `<b>Last step</b><div class="ac-now-t">Answer the question: ${this.md(m.quiz.q)}</div>` : "";
    if (!fin && this.nowEl.innerHTML) { const hs = this.prog.hints[m.id] || 0; const hb = document.createElement("button"); hb.type = "button"; hb.className = "ac-now-hint"; hb.textContent = hs < m.hints.length ? "Stuck? Get a hint" : "Show solution"; hb.onclick = () => this.helpMe(); this.nowEl.append(hb); }
    const link = this.nowEl.querySelector("span"); if (link) link.onclick = () => (link.dataset.next ? this.open(link.dataset.next) : this.leave());
    if (this.nowMini) { const n = m.tasks.filter(t => st[t.id]).length; this.nowMini.innerHTML = this.nowEl.innerHTML ? `<span class="cnt">${n}/${m.tasks.length}</span>${this.nowEl.innerHTML}` : ""; const l2 = this.nowMini.querySelector("span[data-next], b + span"); if (l2 && link) l2.onclick = link.onclick; }
  },
  // from the Now bar: reveal the next hint (or the solution) in the mission panel and bring it into view
  helpMe() {
    const m = Sim.mission(this.cur); if (!m) return; const hs = this.prog.hints[m.id] || 0;
    if (this.tab !== "practice") this.tab = "practice";
    if (hs < m.hints.length) { this.prog.hints[m.id] = hs + 1; this.save(); this.renderPanel(); const last = this.panel.querySelector(".ac-hints li:last-child"); if (last) { last.scrollIntoView({ block: "nearest", behavior: "smooth" }); last.classList.add("new"); } }
    else { this.renderPanel(); this.toggleSolution(); this.solEl && this.solEl.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
    if (this.win() === "max") this.setWin("normal");
  },
  /* ---------- terminal window: minimise / maximise / resize / zoom ---------- */
  tdoc() { return (this.termEl && this.termEl.ownerDocument) || document; },
  tsel() { return this.tdoc().getSelection() || getSelection(); },
  termPrefs() { return (this.prog.term = this.prog.term || { win: "normal", font: 14, h: 0 }); },
  // close: a detached terminal docks back where it was; a docked one minimises (the session keeps running)
  closeTerm() { const p = this.termPrefs(); if (this.popped()) this.closePop(); else if (p.detached) { p.win = "normal"; this.setDetached(false); } else this.setWin("min"); },
  isFloat() { const p = this.termPrefs(); return !!p.detached && p.win !== "max" && !this.popped(); },
  popped() { return !!(this.pipWin && !this.pipWin.closed); },
  /* Pop out: the terminal moves into its own browser window (Document Picture-in-Picture where the browser has it,
     else a pop-up). It stays open when you minimise the page, and you can drag it to another screen. */
  async popOut() {
    const p = this.termPrefs(), r = p.pop || {}, wd = r.w || 760, ht = r.h || 480;
    let win = null;
    try { if (window.documentPictureInPicture) win = await documentPictureInPicture.requestWindow({ width: wd, height: ht }); } catch (e) { win = null; }
    if (!win) { try { win = window.open("", "devops-quest-terminal", `popup,width=${wd},height=${ht}`); } catch (e) { win = null; } if (win) { win.document.open(); win.document.write("<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"></head><body></body></html>"); win.document.close(); } }
    if (!win) return false;
    const d = win.document; d.title = "Terminal · DevOps Quest";
    document.querySelectorAll("style, link[rel=stylesheet]").forEach(n => d.head.append(n.cloneNode(true)));
    Object.assign(d.body.dataset, document.body.dataset); d.body.classList.add("ac-popbody");
    acTermDocHandlers(d);
    this.pipWin = win;
    win.addEventListener("pagehide", () => { if (this.pipWin === win) this.dockFromPop(); });
    win.addEventListener("resize", () => { this.termPrefs().pop = { w: win.innerWidth, h: win.innerHeight }; this.save(); });
    return true;
  },
  // the pop-out window closed (by you, or by the browser): the terminal goes back to its place in the page
  dockFromPop() { this.pipWin = null; const p = this.termPrefs(); p.detached = false; if (this.termEl) { this.applyWin(); this.save(); setTimeout(() => { this.scrollTerm(); this.input && this.input.focus({ preventScroll: true }); }); } },
  closePop() { const win = this.pipWin; if (!win) return; this.dockFromPop(); try { win.close(); } catch (e) { /* already gone */ } },
  // detached: the terminal floats over the page (drag it anywhere) and the mission panel gets the full width
  setDetached(on) {
    if (!on && this.popped()) { this.closePop(); toast("Terminal docked"); return; }
    const p = this.termPrefs(), t = this.termEl, first = t && t.getBoundingClientRect(); if (p.win === "max") p.win = "normal";
    const done = popped => { p.detached = !!on; this.applyWin(); this.save(); if (!popped) this.glide(first); setTimeout(() => { this.scrollTerm(); this.input && this.input.focus({ preventScroll: true }); this.drawLine && this.drawLine(); });
      toast(!on ? "Terminal docked" : popped ? "Terminal popped out into its own window: minimise this page or drag it to another screen. Close it to dock it back." : "Terminal detached: drag its title bar to move it, the corner to resize"); };
    if (!on) return done(false);
    this.popOut().then(ok => done(ok)).catch(() => done(false));
  },
  // FLIP: the terminal slides from where it was to where it is now, instead of jumping
  glide(first) {
    const t = this.termEl; if (!t || !first || !t.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const last = t.getBoundingClientRect(); if (!last.width || !last.height) return;
    t.animate([{ transformOrigin: "top left", transform: `translate(${first.left - last.left}px, ${first.top - last.top}px) scale(${first.width / last.width}, ${first.height / last.height})` }, { transformOrigin: "top left", transform: "none" }], { duration: 340, easing: "cubic-bezier(.2,.8,.2,1)" });
  },
  floatRect() {
    const p = this.termPrefs(), vw = window.innerWidth, vh = window.innerHeight;
    const r = p.float || {}; const wd = Math.max(320, Math.min(r.w || Math.min(660, Math.max(420, vw * 0.46)), vw - 16)), ht = Math.max(180, Math.min(r.h || Math.min(440, vh * 0.55), vh - 16));
    const x = Math.max(8, Math.min(r.x ?? vw - wd - 16, vw - wd - 8)), y = Math.max(8, Math.min(r.y ?? vh - ht - 16, vh - 46));
    return { x, y, w: wd, h: ht };
  },
  placeFloat() { const t = this.termEl; if (!t) return; if (!this.isFloat()) { ["left", "top", "width", "height"].forEach(k => (t.style[k] = "")); return; } const r = this.floatRect(); Object.assign(t.style, { left: r.x + "px", top: r.y + "px", width: r.w + "px", height: this.win() === "min" ? "" : r.h + "px" }); },
  floatDrag(e, kind) {
    if (!this.isFloat() || e.button !== 0) return; e.preventDefault();
    const t = this.termEl, r0 = this.floatRect(), sx = e.clientX, sy = e.clientY, el = e.currentTarget; el.setPointerCapture(e.pointerId);
    t.classList.add("dragging");
    const move = ev => { const dx = ev.clientX - sx, dy = ev.clientY - sy; const p = this.termPrefs();
      p.float = kind === "move" ? { ...r0, x: r0.x + dx, y: r0.y + dy } : { ...r0, w: r0.w + dx, h: r0.h + dy }; this.placeFloat(); };
    const up = () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerup", up); t.classList.remove("dragging"); this.termPrefs().float = this.floatRect(); this.save(); this.scrollTerm(); };
    el.addEventListener("pointermove", move); el.addEventListener("pointerup", up);
  },
  win() { return this.termPrefs().win; },
  setWin(mode) { this.termPrefs().win = mode; this.applyWin(); this.save(); if (mode !== "min") setTimeout(() => { this.scrollTerm(); this.input.focus({ preventScroll: true }); this.drawLine(); }); },
  applyWin() {
    const t = this.termEl; if (!t) return; const p = this.termPrefs();
    t.classList.toggle("max", p.win === "max"); t.classList.toggle("min", p.win === "min");
    const fl = this.isFloat(); t.classList.toggle("float", fl);
    if (this.playEl) this.playEl.classList.toggle("detached", !!p.detached);
    if (this.closeBtn) this.closeBtn.title = p.detached ? "Close: put the terminal back in its place" : "Close (minimises; your session keeps running)";
    if (this.detachBtn) { this.detachBtn.title = p.detached ? "Dock the terminal back next to the mission" : "Detach: open the terminal in its own window (minimise the page, or drag it to another screen)"; this.detachBtn.classList.toggle("on", !!p.detached); }
    // a floating window sits outside the columns (so it also shows while you read the lesson); docked, it goes back above the views
    const page = this.playEl && this.playEl.parentNode, main = this.viewsEl && this.viewsEl.parentNode, pop = this.popped();
    t.classList.toggle("popout", pop);
    if (pop) { const b = this.pipWin.document.body; if (t.parentNode !== b) b.replaceChildren(t); }
    else if (p.detached && page && t.parentNode !== page) page.append(t);
    else if (!p.detached && main && t.parentNode !== main) main.insertBefore(t, this.viewsEl);
    this.placeFloat();
    document.body.classList.toggle("ac-noscroll", p.win === "max");
    this.out.style.fontSize = p.font + "px";
    this.out.style.height = p.win === "normal" && p.h && !fl ? p.h + "px" : "";
    this.helpEl.hidden = true;
  },
  zoom(d) { const p = this.termPrefs(); p.font = d === 0 ? 14 : Math.max(11, Math.min(22, p.font + d)); this.applyWin(); this.save(); this.scrollTerm(); },
  dragResize(e) {
    if (this.win() !== "normal") return; e.preventDefault();
    const startY = e.clientY, startH = this.out.offsetHeight, g = this.grip; g.setPointerCapture(e.pointerId);
    const move = ev => { this.out.style.height = Math.max(160, Math.min(window.innerHeight - 120, startH + ev.clientY - startY)) + "px"; };
    const up = () => { g.removeEventListener("pointermove", move); g.removeEventListener("pointerup", up); this.termPrefs().h = this.out.offsetHeight; this.save(); };
    g.addEventListener("pointermove", move); g.addEventListener("pointerup", up);
  },
  renderTasks(flash) {
    const m = Sim.mission(this.cur); if (!m) return;
    { const st0 = this.prog.tasks[m.id] || {}, total = m.tasks.length + (m.quiz ? 1 : 0), n = m.tasks.filter(t => st0[t.id]).length + (m.quiz && st0.quiz ? 1 : 0);
      if (this.pbarEl) { this.pbarEl.firstChild.style.width = (n / total * 100) + "%"; this.pbarEl.setAttribute("aria-valuenow", String(Math.round(n / total * 100))); }
      // a step just got done: flash the Now bar so you see it happen
      const key = m.id + ":" + n; if (flash && this.lastStepKey && this.lastStepKey !== key && this.lastStepKey.startsWith(m.id + ":") && n > +this.lastStepKey.split(":")[1] && this.nowEl) { this.nowEl.classList.remove("flash"); void this.nowEl.offsetWidth; this.nowEl.classList.add("flash"); }
      this.lastStepKey = key; }
    this.renderNow(); if (!this.tasksEl || !this.panel || !this.panel.contains(this.tasksEl)) return;
    const st = this.prog.tasks[m.id] || {};
    const prev = new Set([...this.tasksEl.querySelectorAll("li.ok")].map(li => li.dataset.id));
    const next = m.tasks.find(t => !st[t.id]);
    this.tasksEl.innerHTML = "";
    m.tasks.forEach(t => this.tasksEl.append(h("li", { class: (st[t.id] ? "ok" : t === next ? "next" : "") + (flash && st[t.id] && !prev.has(t.id) ? " pop" : ""), "data-id": t.id }, h("span", { class: "mark", "aria-hidden": "true" }, st[t.id] ? "" : String(m.tasks.indexOf(t) + 1)), h("span", { html: this.md(t.text) }))));
    const cnt = this.panel.querySelector(".ac-h2 span"); if (cnt) cnt.textContent = `${m.tasks.filter(t => st[t.id]).length} of ${m.tasks.length}`;
    const tab = this.panel.querySelectorAll(".ac-tab2")[1]; if (tab) tab.textContent = `Practice · ${m.tasks.filter(t => st[t.id]).length}/${m.tasks.length}`;
    const q = this.panel.querySelector(".ac-q"); if (q && st.quiz && !q.classList.contains("ok")) this.renderPanel();
  },
  toggleSolution() {
    const m = Sim.mission(this.cur);
    if (!this.solEl.hidden) { this.solEl.hidden = true; this.solBtn.textContent = "Show solution"; return; }
    const show = () => {
      this.askEl.hidden = true; this.solEl.hidden = false; this.solBtn.textContent = "Hide solution"; this.solEl.innerHTML = "";
      this.solEl.append(h("p", { class: "ac-sol-tip" }, "Click a step to type it into the terminal. Editor steps open the editor with the file filled in."),
        h("ol", { class: "ac-steps" }, m.solution.map((s, i) => {
          const label = typeof s === "string" ? (s === "" ? "(press Enter)" : s) : s.run ? s.run(this.w) : s.edit ? `edit ${s.edit}` : s.answer != null ? `submit ${typeof s.answer === "function" ? "…" : s.answer}` : JSON.stringify(s);
          return h("li", {}, h("button", { class: "ac-step mono", type: "button", onclick: () => this.useStep(s) }, label));
        })),
        h("div", { class: "ac-sol-actions" }, h("button", { class: "ac-btn small", type: "button", onclick: () => this.runNextStep() }, "Run the next step for me")));
    };
    if (this.prog.peek[m.id] || this.prog.done[m.id]) return show();
    this.askEl.innerHTML = ""; this.askEl.hidden = false;
    this.askEl.append(h("p", { html: `<b>Try it yourself first?</b> Solving it alone gives <b>${m.xp} XP</b>. With the solution you get <b>${Math.round(m.xp / 2)} XP</b>. The hints might be enough!` }),
      h("div", { class: "pg-ask-btns" }, h("button", { class: "ac-btn small primary", type: "button", onclick: () => { this.prog.peek[m.id] = 1; this.save(); show(); this.renderPanelXp(); } }, "Show me anyway"), h("button", { class: "ac-btn small", type: "button", onclick: () => { this.askEl.hidden = true; } }, "Not yet")));
  },
  renderPanelXp() { const m = Sim.mission(this.cur), t = this.panel.querySelector(".ac-xp"); if (t && !this.prog.done[m.id]) t.textContent = `${this.missionXp(m)} XP`; },
  // a step like "yes" or a password only makes sense while the terminal is asking for it
  isReply(s) { return typeof s === "string" && !this.w.pending && s !== "" && /^\S+$/.test(s) && !s.includes("/") && !Sim.cmds[s] && !Sim.cmds[Sim.cmdAlias[s]]; },
  useStep(s) {
    if (this.isReply(s)) { toast("That step answers a question, and the terminal isn't asking one right now. Go on to the next step."); return; }
    if (typeof s === "string") { this.setInput(s); this.input.focus(); return; }
    if (s.run) { this.setInput(s.run(this.w)); this.input.focus(); return; }
    if (s.edit) {
      // if the step before was "sudo nano <file>", edit as root, like the real flow
      const sol = Sim.mission(this.cur).solution, prev = sol[sol.indexOf(s) - 1];
      const asRoot = typeof prev === "string" && /^sudo\s+(nano|vim?|code)\s/.test(prev);
      this.openEditor({ host: null, path: s.edit, user: asRoot ? "root" : Sim.frame(this.w).user }, s.text); return;
    }
    if (s.answer != null) { this.setInput("submit " + (typeof s.answer === "function" ? s.answer(this.w) : s.answer)); this.input.focus(); }
  },
  runNextStep() {
    if (this.busy) return;
    const m = Sim.mission(this.cur); let s = m.solution[this.solPtr % m.solution.length]; this.solPtr++;
    for (let i = 0; i < m.solution.length && this.isReply(s); i++) { s = m.solution[this.solPtr % m.solution.length]; this.solPtr++; }
    if (typeof s === "string" || s.answer != null) { const line = typeof s === "string" ? s : "submit " + (typeof s.answer === "function" ? s.answer(this.w) : s.answer); this.run(line); return; }
    if (s.edit) { const r = Sim.runStep(this.w, s); this.print([`\x1b[2m[academy] wrote ${s.edit}\x1b[0m`, ...(r.out || [])]); this.after(); }
  },

  /* ---------- terminal ---------- */
  ansi(text) {
    const map = { 1: "b", 2: "dim", 31: "red", 32: "green", 33: "yellow", 34: "blue", 35: "mag", 36: "cyan", 90: "gray" };
    const out = []; let cls = []; const re = /\x1b\[([0-9;]*)m/g; let last = 0, m;
    const push = s => { if (!s) return; out.push(cls.length ? `<span class="${cls.map(c => "a-" + c).join(" ")}">${esc(s)}</span>` : esc(s)); };
    while ((m = re.exec(text))) { push(text.slice(last, m.index)); last = re.lastIndex; const codes = m[1].split(";").filter(Boolean); if (!codes.length || codes.includes("0")) cls = []; else codes.forEach(c => map[c] && !cls.includes(map[c]) && cls.push(map[c])); }
    push(text.slice(last));
    return out.join("");
  },
  // bash prompt colours (Ubuntu's default PS1): user@host in green, the path in blue
  colorPrompt(p) { const m = String(p).match(/^([\w.-]+@[\w.-]+|[\w.-]+)(:)(.*?)([$#] ?)$/); return m ? `<span class="pu">${esc(m[1])}</span>${m[2]}<span class="pp">${esc(m[3])}</span>${esc(m[4])}` : esc(p); },
  lineEl(l) { const d = document.createElement("div"); const isCmd = l.cmd !== undefined && l.cmd !== null; d.className = "ac-l" + (isCmd ? " cmd" : ""); if (isCmd) d.innerHTML = this.colorPrompt(l.p) + esc(l.cmd); else d.innerHTML = this.ansi(l.t ?? ""); return d; },
  print(lines) { for (const t of lines) { const l = { t }; this.prog.lines.push(l); if (this.log) this.log.append(this.lineEl(l)); } if (this.prog.lines.length > 600) this.prog.lines.splice(0, this.prog.lines.length - 600); this.scrollTerm(); },
  echo(cmd, p) { const l = { cmd, p: p ?? Sim.prompt(this.w).split("\n").pop() }; this.prog.lines.push(l); this.log.append(this.lineEl(l)); },
  clearScreen() { this.prog.lines = []; if (this.log) this.log.innerHTML = ""; this.input && this.input.focus({ preventScroll: true }); },
  // follow new output only when you're already at the bottom (or just ran something), so scrolling up to read or select isn't undone
  scrollTerm(force) { const o = this.out; if (!o) return; if (force) this.stick = true; if (this.stick && (force || !this.selecting())) o.scrollTop = o.scrollHeight; },
  copySelection() {
    const sel = this.tsel(); const text = (sel ? sel.toString() : "").replace(/\u00a0/g, " ").split("\n").map(l => l.replace(/\s+$/, "")).join("\n").replace(/\n+$/, "");
    if (!text) return;
    const done = () => { this.copyBtn.textContent = "Copied"; this.copyBtn.classList.add("ok"); setTimeout(() => { this.copyBtn.hidden = true; this.copyBtn.textContent = "Copy"; this.copyBtn.classList.remove("ok"); }, 900); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done).catch(() => { this.tdoc().execCommand("copy"); done(); });
    else { this.tdoc().execCommand("copy"); done(); }
  },
  placeCopyBtn() {
    const sel = this.tsel(), b = this.copyBtn, t = this.termEl; if (!b || !t) return;
    if (!sel || sel.isCollapsed || !this.out.contains(sel.anchorNode) || !sel.toString().trim()) { b.hidden = true; return; }
    const r = sel.getRangeAt(sel.rangeCount - 1).getBoundingClientRect(), tr = t.getBoundingClientRect();
    b.hidden = false; b.style.left = Math.max(8, Math.min(r.right - tr.left + 6, tr.width - 70)) + "px"; b.style.top = Math.max(42, Math.min(r.bottom - tr.top + 4, tr.height - 30)) + "px";
  },
  // is the user selecting text in the terminal right now?
  selecting() { const sel = this.tsel(); if (this.mouseDown) return true; return !!(sel && !sel.isCollapsed && this.out && this.out.contains(sel.anchorNode)) ? true : false; },
  setPrompt() { if (!this.promptEl) return; const p = this.rs ? `(reverse-i-search)\`${this.rs.q}': ` : Sim.prompt(this.w).split("\n").pop(); const html = this.rs ? esc(p) : this.colorPrompt(p); if (html !== this.promptEl.innerHTML && !this.selecting()) this.promptEl.innerHTML = html; this.drawLine(); },
  // the visible line: what you typed, with a block cursor at the caret (nothing at all for passwords)
  drawLine() {
    if (!this.mirror) return; const v = this.input.value, secret = this.input.type === "password", at = this.input.selectionStart ?? v.length;
    const focused = this.tdoc().activeElement === this.input, cur = c => `<span class="cur${focused ? "" : " off"}">${c === undefined || c === "" ? " " : esc(c)}</span>`;
    const hint = this.input.dataset.hint ? `<span class="hint">${esc(this.input.dataset.hint)}</span>` : "";
    const html = secret ? cur("") + (v ? "" : hint) : esc(v.slice(0, at)) + cur(v[at]) + esc(v.slice(at + 1)) + (v ? "" : hint);
    if (html !== this.mirrorHTML && !this.selecting()) { this.mirror.innerHTML = html; this.mirrorHTML = html; }
  },
  setInput(v, at) { this.input.value = v; const p = at ?? v.length; this.input.setSelectionRange(p, p); this.drawLine(); },
  run(raw) {
    if (this.busy) return;
    const w = this.w, secret = !!(w.pending && w.pending.secret);
    if (w.pending) { const lines = Sim.prompt(w).split("\n"); this.echo(secret ? "" : raw, lines.pop()); }
    else this.echo(raw);
    this.scrollTerm(true);
    this.setInput(""); this.histPos = null; this.tabs = 0;
    let res;
    try { res = Sim.exec(w, raw); } catch (e) { console.error(e); res = { out: [`\x1b[31m[sim] Oops, the simulator tripped over that command (${e.message}). Try another way?\x1b[0m`], prompt: Sim.prompt(w) }; }
    if (res.clear) this.clearScreen();
    const lines = res.out || [];
    // prompts like "Are you sure (yes/no)?" print their question as output lines before the input line
    const pendingQ = w.pending ? w.pending.prompt.split("\n") : null;
    const finish = () => {
      if (pendingQ && pendingQ.length > 1) this.print(pendingQ.slice(0, -1));
      this.busy = false; this.stream = null; this.form.hidden = false; this.input.disabled = false;
      this.input.type = res.secret ? "password" : "text";
      this.input.dataset.hint = res.secret ? (/passphrase/i.test(this.w.pending.prompt) ? "(typing is hidden; press Enter for none)" : "(typing is hidden)") : "";
      this.setPrompt();
      this.input.focus({ preventScroll: true });
      if (res.editor) this.openEditor(res.editor);
      this.after();
    };
    if (res.slow && lines.length > 3) {
      // like a real terminal: no prompt while a command is running; Ctrl+C interrupts the output
      this.busy = true; this.form.hidden = true;
      let i = 0; const step = Math.max(1, Math.ceil(lines.length / 40));
      this.stream = { stop: () => { i = lines.length; this.print(["^C"]); } };
      const tick = () => { if (i < lines.length) this.print(lines.slice(i, i + step)); i += step; if (i < lines.length) setTimeout(tick, 35); else finish(); };
      tick();
    } else { this.print(lines); finish(); }
  },
  after() {
    const pg = this.w.pager || []; this.prog.pagerSeen = Math.min(this.prog.pagerSeen ?? pg.length, pg.length);
    for (const e of pg.slice(this.prog.pagerSeen)) { this.print([e.status === "firing" ? `\x1b[31m\x1b[1mPAGE [${e.severity}] ${e.name} is FIRING\x1b[0m\x1b[31m: ${e.summary}\x1b[0m` : `\x1b[32mRESOLVED ${e.name}\x1b[0m`]); if (e.status === "firing") { Sfx.play("bad"); toast(`Paged: ${e.name}: ${e.summary}`); } }
    this.prog.pagerSeen = pg.length;
    this.nginxTips();
    this.setPrompt();
    this.updateTitle(); this.evaluate(); this.renderViews(); this.animateFx(); this.save(); this.scrollTerm();
  },
  // a nudge when nginx's saved config differs from what's running (each situation is mentioned once)
  nginxTips() {
    if (!Sim.nginx || !Sim.nginx.tip) return; const seen = (this.w.flags.ngTips = this.w.flags.ngTips || {});
    for (const h of Object.values(this.w.hosts)) { let t = null; try { t = Sim.nginx.tip(this.w, h); } catch (e) { t = null; } if (t && seen[h.name] !== t.key) { seen[h.name] = t.key; this.note(t.text); } if (!t) delete seen[h.name]; }
  },
  // window title like GNOME Terminal: "user@host: cwd"
  updateTitle() { const f = Sim.frame(this.w); if (!this.termTitle) return; if (this.nanoClose && this.nanoTitle) { this.termTitle.textContent = this.nanoTitle; return; } const home = f.env.HOME || "/root"; const cwd = f.cwd === home ? "~" : f.cwd.startsWith(home + "/") ? "~" + f.cwd.slice(home.length) : f.cwd; this.termTitle.textContent = f.ctr ? `${f.user}@${f.ctr.slice(0, 12)}: ${cwd}` : f.k8s ? `${f.user}@${f.k8s.pod}: ${cwd}` : `${f.user}@${f.host}: ${cwd}`; },
  bell() { const t = this.out && this.out.closest(".ac-term"); if (!t) return; t.classList.remove("bell"); void t.offsetWidth; t.classList.add("bell"); },
  onKey(e) {
    const w = this.w, hist = w.sess.hist, inp = this.input, v = inp.value, at = inp.selectionStart ?? v.length;
    if (this.busy) { if (e.ctrlKey && e.key === "c" && this.stream) { e.preventDefault(); this.stream.stop(); } return; }
    if (e.key !== "Tab") this.tabs = 0;
    if (e.ctrlKey && e.shiftKey && (e.key === "C" || e.key === "c")) { e.preventDefault(); const sel = this.tsel().toString(); if (sel && navigator.clipboard) navigator.clipboard.writeText(sel).catch(() => {}); return; }
    if (e.ctrlKey && e.shiftKey && (e.key === "V" || e.key === "v")) { e.preventDefault(); if (navigator.clipboard && navigator.clipboard.readText) navigator.clipboard.readText().then(t => { t = t.replace(/\r?\n/g, " "); this.setInput(inp.value.slice(0, at) + t + inp.value.slice(at), at + t.length); }).catch(() => {}); return; }
    if (e.ctrlKey && !e.altKey && (e.key === "=" || e.key === "+")) { e.preventDefault(); this.zoom(1); return; }
    if (e.ctrlKey && !e.altKey && (e.key === "-" || e.key === "_")) { e.preventDefault(); this.zoom(-1); return; }
    if (e.ctrlKey && !e.altKey && e.key === "0") { e.preventDefault(); this.zoom(0); return; }
    if (e.key === "Escape" && !this.rs && this.win() === "max") { e.preventDefault(); this.setWin("normal"); return; }
    // reverse-i-search (Ctrl+R)
    if (this.rs) {
      const find = (q, from) => { for (let k = from; k >= 0; k--) if (q && hist[k].includes(q)) return k; return -1; };
      if (e.ctrlKey && e.key === "r") { e.preventDefault(); const k = find(this.rs.q, this.rs.k - 1); if (k >= 0) { this.rs.k = k; this.setInput(hist[k]); } else this.bell(); this.setPrompt(); return; }
      if (e.key === "Backspace") { e.preventDefault(); this.rs.q = this.rs.q.slice(0, -1); const k = find(this.rs.q, hist.length - 1); this.rs.k = k < 0 ? hist.length : k; this.setInput(k >= 0 ? hist[k] : ""); this.setPrompt(); return; }
      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) { e.preventDefault(); const q = this.rs.q + e.key; const k = find(q, hist.length - 1); if (k >= 0) { this.rs = { q, k }; this.setInput(hist[k]); } else { this.rs.q = q; this.bell(); } this.setPrompt(); return; }
      const cancel = e.key === "Escape" || (e.ctrlKey && e.key === "g");
      this.rs = null; if (cancel) { e.preventDefault(); this.setInput(""); } this.setPrompt(); if (cancel || e.key !== "Enter") return;
      return;
    }
    if (e.ctrlKey && !e.metaKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === "a") { e.preventDefault(); this.setInput(v, 0); return; }
      if (k === "e") { e.preventDefault(); this.setInput(v); return; }
      if (k === "u") { e.preventDefault(); this.killed = v.slice(0, at); this.setInput(v.slice(at), 0); return; }
      if (k === "k") { e.preventDefault(); this.killed = v.slice(at); this.setInput(v.slice(0, at), at); return; }
      if (k === "w") { e.preventDefault(); const left = v.slice(0, at).replace(/\S+\s*$/, ""); this.killed = v.slice(left.length, at); this.setInput(left + v.slice(at), left.length); return; }
      if (k === "y") { e.preventDefault(); if (this.killed) this.setInput(v.slice(0, at) + this.killed + v.slice(at), at + this.killed.length); return; }
      if (k === "l") { e.preventDefault(); this.clearScreen(); return; }
      if (k === "r") { e.preventDefault(); if (!w.pending) { this.rs = { q: "", k: hist.length }; this.setInput(""); this.setPrompt(); } return; }
      if (k === "d") { e.preventDefault(); if (!v && !w.pending) { if (w.sess.stack.length > 1) this.run("exit"); else this.bell(); } return; }
      if (k === "c" && !this.tsel().toString()) { e.preventDefault(); this.echo(v + "^C", Sim.prompt(w).split("\n").pop()); if (w.pending) { w.pending = null; inp.type = "text"; inp.dataset.hint = ""; } this.setInput(""); this.histPos = null; this.setPrompt(); this.scrollTerm(); return; }
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      if (w.pending) return; e.preventDefault();
      if (this.histPos == null) { this.histPos = hist.length; this.draft = v; }
      this.histPos = Math.max(0, Math.min(hist.length, this.histPos + (e.key === "ArrowUp" ? -1 : 1)));
      this.setInput(this.histPos === hist.length ? this.draft || "" : hist[this.histPos]);
    } else if (e.key === "Tab") {
      // bash: the first Tab completes as far as it can; a second Tab lists the choices
      e.preventDefault(); if (w.pending) return;
      const r = Sim.complete(w, v.slice(0, at));
      if (r.line !== v.slice(0, at)) { this.setInput(r.line + v.slice(at), r.line.length); this.tabs = 0; return; }
      if (!r.options.length) { this.bell(); return; }
      if (++this.tabs >= 2) { this.echo(v); this.print([r.options.join("  ")]); this.tabs = 0; this.scrollTerm(); } else this.bell();
    } else setTimeout(() => this.drawLine());
  },

  /* ---------- editor ---------- */
  kindOf(path) {
    const b = path.split("/").pop();
    if (/Dockerfile/.test(b)) return "dockerfile";
    if (/\.ya?ml$/.test(b)) return "yaml";
    if (/\.tf$/.test(b)) return "hcl";
    if (/Caddyfile/.test(b)) return "caddy";
    if (/nginx|sites-(available|enabled)|conf\.d/.test(path)) return "nginx";
    if (/sshd_config/.test(path)) return "sshd";
    if (/\.service$/.test(b)) return "unit";
    if (/inventory|hosts\.ini|\.ini$/.test(b)) return "ini";
    return "text";
  },
  lint(kind, text, path) {
    const P = Sim.parse;
    const r = kind === "yaml" ? P.yaml(text) : kind === "hcl" ? P.hcl(text) : kind === "dockerfile" ? P.dockerfile(text) : kind === "caddy" ? P.caddy(text) : kind === "nginx" ? P.nginx(text, path) : kind === "sshd" ? P.sshd(text) : kind === "unit" ? P.unit(text) : null;
    if (!r) return null;
    const name = { yaml: "YAML", hcl: "HCL (Terraform)", dockerfile: "Dockerfile", caddy: "Caddyfile", nginx: "nginx config", sshd: "sshd_config", unit: "systemd unit" }[kind];
    return r.ok ? { ok: true, msg: `✓ Valid ${name}` } : { ok: false, msg: `✗ ${r.error}`, line: r.line };
  },
  // nano / vim / crontab -e open inside the terminal window, like the real thing: the mission panel stays visible
  openEditor(ed, prefill) {
    if (ed.workspace && window.AcCode) { this.codeEd = AcCode.open(this, ed); return; }
    const w = this.w; w.editor = ed;
    if (this.nanoClose) this.nanoClose(true);
    const host = ed.ctr ? Sim.ctrHost(w, ed.host || Sim.frame(w).host, ed.ctr) : ed.host ? w.hosts[ed.host] : Sim.frameHost(w, Sim.frame(w));
    const path = ed.path.startsWith("/") ? ed.path : Sim.resolvePath(Sim.frame(w), ed.path);
    const existing = host && FS.read(host, path);
    const kind = this.kindOf(path), prog = /^vi/.test(ed.prog || "") ? "vim" : "nano";
    const ta = h("textarea", { class: "ac-nano-ta", spellcheck: "false", autocapitalize: "off", wrap: "off", "aria-label": `Editing ${path}` });
    ta.value = prefill != null ? prefill : existing || "";
    let saved = existing ?? null; const orig = existing || ""; // a solution prefill counts as unsaved changes
    const gutter = h("div", { class: "ac-nano-gutter", "aria-hidden": "true" });
    const modTag = h("span", { class: "ac-nano-mod" });
    const msg = h("div", { class: "ac-nano-msg", "aria-live": "polite" });
    const shortcut = (k, label, fn) => h("button", { type: "button", class: "ac-nano-key", onmousedown: e => e.preventDefault(), onclick: fn }, h("b", {}, k), " " + label);
    const lintNow = () => { const r = this.lint(kind, ta.value, path); if (!r) { if (!msg.dataset.sticky) msg.textContent = ""; return; } if (msg.dataset.sticky) return; msg.textContent = r.ok ? `[ ${r.msg.replace(/^✓\s*/, "")} ]` : `[ ${r.msg.replace(/^✗\s*/, "")} ]`; msg.className = "ac-nano-msg" + (r.ok ? " ok" : " bad"); };
    const flash = (t, bad) => { msg.textContent = `[ ${t} ]`; msg.className = "ac-nano-msg" + (bad ? " bad" : " ok"); msg.dataset.sticky = "1"; clearTimeout(this.nanoMsgT); this.nanoMsgT = setTimeout(() => { delete msg.dataset.sticky; lintNow(); }, 2200); };
    const refresh = () => { const n = ta.value.split("\n").length; gutter.textContent = Array.from({ length: n }, (_, i) => i + 1).join("\n"); gutter.scrollTop = ta.scrollTop; modTag.textContent = ta.value !== (saved ?? orig) || saved === null && ta.value ? "Modified" : ""; lintNow(); };
    let asking = false;
    // The file's folder is missing: say so until it's fixed, and offer the real commands that create it
    const noFolder = dir => {
      clearTimeout(this.nanoMsgT); msg.dataset.sticky = "1"; msg.className = "ac-nano-msg ask"; msg.innerHTML = "";
      msg.append(`Can't save yet: the folder ${dir} doesn't exist on ${host.cname || host.name}. `);
      if (ed.ctr) return;
      const user = Sim.frame(w).user, mk = `mkdir -p ${dir}`;
      let up = Sim.dirname(dir); while (up !== "/" && !FS.get(host, up)) up = Sim.dirname(up);
      const cmd = FS.can(host, user, up, 2) ? mk : `sudo ${mk} && sudo chown ${user}:${user} ${dir}`;
      msg.append(h("button", { type: "button", class: "ac-nano-yn", title: cmd, onclick: () => {
        const ask = w.pending; w.pending = null; // an unanswered prompt in the terminal must not swallow the command
        const r = Sim.exec(w, cmd); w.pending = ask; w.editor = ed;
        this.print([`\x1b[2m[${prog}] ran: ${cmd}\x1b[0m`, ...(r.out || [])]);
        delete msg.dataset.sticky;
        if (FS.isDir(host, dir)) save(); else flash(`Could not create ${dir}. Exit and run: ${cmd}`, true);
        ta.focus();
      } }, "Create it and save"), h("div", {}, `Runs: ${cmd}`));
    };
    const save = () => {
      w.editor = ed;
      const r = Sim.writeFileAs(w, ed.ctr ? null : ed.host, path, ta.value, { user: ed.user });
      if (r.noDir) { noFolder(r.noDir); Sfx.play("bad"); return false; }
      if (!r.ok) { flash(r.err.replace(/^"[^"]*" /, ""), true); Sfx.play("bad"); return false; }
      saved = ta.value; const lines = ta.value.split("\n").length; flash(`Wrote ${lines} line${lines === 1 ? "" : "s"}`); Sfx.play("pop");
      this.print([`\x1b[2m[${prog}] saved ${path}\x1b[0m`]); if (w.say && w.say.length) this.print(w.say.splice(0));
      refresh(); this.evaluate(); this.save(); return true;
    };
    const exit = force => {
      if (!force && ta.value !== (saved ?? orig) && !(saved === null && !ta.value)) {
        if (asking) return; asking = true;
        msg.dataset.sticky = "1"; msg.className = "ac-nano-msg ask"; msg.innerHTML = "";
        msg.append("Save modified buffer? ", h("button", { type: "button", class: "ac-nano-yn", onclick: () => { asking = false; delete msg.dataset.sticky; if (save()) close(); } }, "Y Yes"), h("button", { type: "button", class: "ac-nano-yn", onclick: () => { asking = false; delete msg.dataset.sticky; close(); } }, "N No"), h("button", { type: "button", class: "ac-nano-yn", onclick: () => { asking = false; delete msg.dataset.sticky; lintNow(); ta.focus(); } }, "^C Cancel"));
        return;
      }
      close();
    };
    let clip = "";
    const cutLine = () => { const v = ta.value, s = ta.selectionStart; const ls = v.lastIndexOf("\n", s - 1) + 1; let le = v.indexOf("\n", s); le = le < 0 ? v.length : le + 1; clip = v.slice(ls, le); ta.setSelectionRange(ls, le); this.tdoc().execCommand("insertText", false, ""); refresh(); };
    const pasteLine = () => { if (clip) { this.tdoc().execCommand("insertText", false, clip); refresh(); } };
    const find = () => { msg.dataset.sticky = "1"; msg.className = "ac-nano-msg ask"; msg.innerHTML = ""; const inp = h("input", { class: "ac-nano-find", placeholder: "Search", spellcheck: "false" }); msg.append("Search: ", inp); inp.focus(); inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); const at = ta.value.indexOf(inp.value, ta.selectionEnd); const pos = at >= 0 ? at : ta.value.indexOf(inp.value); delete msg.dataset.sticky; if (pos >= 0 && inp.value) { ta.focus(); ta.setSelectionRange(pos, pos + inp.value.length); const line = ta.value.slice(0, pos).split("\n").length; ta.scrollTop = Math.max(0, (line - 4) * 20); refresh(); } else { flash(`"${inp.value}" not found`, true); ta.focus(); } } else if (e.key === "Escape" || (e.ctrlKey && e.key === "c")) { e.preventDefault(); delete msg.dataset.sticky; lintNow(); ta.focus(); } }); };
    ta.addEventListener("input", refresh); ta.addEventListener("scroll", () => (gutter.scrollTop = ta.scrollTop));
    ta.addEventListener("keydown", e => {
      const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
      if (e.key === "Tab") { e.preventDefault(); ta.setRangeText(kind === "caddy" ? "\t" : "  ", ta.selectionStart, ta.selectionEnd, "end"); refresh(); }
      else if (c && (k === "s" || k === "o")) { e.preventDefault(); save(); }
      else if (c && k === "x") { e.preventDefault(); exit(false); }
      else if (c && k === "k") { e.preventDefault(); cutLine(); }
      else if (c && k === "u") { e.preventDefault(); pasteLine(); }
      else if (c && k === "w") { e.preventDefault(); find(); }
      else if (e.key === "Enter" && !c) { e.preventDefault(); const v = ta.value, s = ta.selectionStart; const line = v.slice(v.lastIndexOf("\n", s - 1) + 1, s); let ind = line.match(/^\s*/)[0]; if (/[:{]\s*$/.test(line) && kind !== "text") ind += "  "; this.tdoc().execCommand("insertText", false, "\n" + ind); refresh(); }
      else if (e.key === "Escape" && asking) { e.preventDefault(); asking = false; delete msg.dataset.sticky; lintNow(); }
    });
    const hostLabel = host && host.kind === "ctr" ? host.cname : host ? host.name : "?";
    const box = h("div", { class: "ac-nano", role: "region", "aria-label": `${prog} editor` },
      h("div", { class: "ac-nano-top" }, h("span", {}, prog === "vim" ? "VIM (simplified)" : "GNU nano 7.2"), h("span", { class: "ac-nano-file" }, (existing == null ? "New Buffer: " : "") + path + (ed.user === "root" ? "  (root)" : "")), modTag),
      h("div", { class: "ac-nano-body" }, gutter, ta),
      msg,
      h("div", { class: "ac-nano-keys" }, shortcut("^S", "Save", () => save()), shortcut("^X", "Exit", () => exit(false)), shortcut("^K", "Cut line", cutLine), shortcut("^U", "Paste", pasteLine), shortcut("^W", "Where Is", find), h("span", { class: "ac-nano-hint" }, `${hostLabel}:${path}`)));
    // take over the terminal window (like a full-screen program in a real terminal)
    const term = this.termEl;
    const close = (silent) => {
      this.nanoClose = null; this.nanoTitle = null; w.editor = null; box.remove();
      if (term) { term.classList.remove("editing"); this.updateTitle(); }
      if (!silent) { this.after(); this.input.focus({ preventScroll: true }); this.scrollTerm(true); }
    };
    this.nanoClose = close;
    if (term) { term.classList.add("editing"); term.insertBefore(box, this.out); this.nanoTitle = `${prog} ${Sim.basename(path)} — ${hostLabel}`; this.updateTitle(); }
    else openOverlay(box, () => {});
    refresh();
    if (prefill != null && prefill !== existing) { msg.dataset.sticky = "1"; msg.className = "ac-nano-msg ask"; msg.textContent = "[ Filled in from the solution. Not saved yet: press Ctrl+S to save, then Ctrl+X to exit ]"; }
    if (host && !FS.isDir(host, Sim.dirname(path))) noFolder(Sim.dirname(path));
    setTimeout(() => { ta.focus({ preventScroll: true }); ta.setSelectionRange(0, 0); }, 30);
  },

  /* ---------- live views ---------- */
  renderAll() { this.renderPanel(); this.renderViews(); this.after(); },
  renderViews() {
    const v = this.viewsEl; if (!v) return;
    const tabs = [["map", "Infrastructure"], ["pipeline", "Pipeline"], ["cluster", "Cluster"], ["metrics", "Metrics"]];
    v.innerHTML = "";
    v.append(h("div", { class: "ac-vtabs", role: "tablist" }, tabs.map(([id, label]) => h("button", { class: "ac-vtab" + (this.view === id ? " on" : ""), type: "button", role: "tab", "aria-selected": String(this.view === id), onclick: () => { this.view = id; this.renderViews(); } }, label))));
    const body = h("div", { class: "ac-view" });
    v.append(body);
    try {
      if (this.view === "map") body.append(this.mapView());
      else if (this.view === "pipeline") body.append(AcViews.pipeline ? AcViews.pipeline(this) : AcViews.empty("No pipelines yet. You'll build one in Stage 4."));
      else if (this.view === "cluster") body.append(AcViews.cluster ? AcViews.cluster(this) : AcViews.empty("No cluster yet. You'll make one in Stage 8."));
      else body.append(AcViews.metrics(this));
    } catch (e) { console.error(e); body.append(AcViews.empty("This view hit a snag: " + e.message)); }
  },
  // Infrastructure map: nodes laid out in columns; packets animate along request paths
  mapLayout() {
    const w = this.w, nodes = [], lay = {};
    const col = (x, items) => items.forEach((n, i) => nodes.push({ ...n, x, y: 0, i, n: items.length }));
    const hosts = Object.values(w.hosts).filter(hh => hh.name !== "laptop");
    const pub = hosts.filter(hh => hh.ip), priv = hosts.filter(hh => !hh.ip);
    const services = [];
    if (Object.values(w.dns.zones).some(z => z.records.length)) services.push({ id: "dns", kind: "svc", label: "SimDNS", sub: Object.keys(w.dns.zones).join(", "), icon: "📇" });
    if (w.gh) services.push({ id: "github", kind: "svc", label: "GitHub", sub: w.gh.repo || "repo", icon: "🐙" });
    if (Object.keys(w.registry.repos).length) services.push({ id: "registry", kind: "svc", label: "Registry", sub: Object.keys(w.registry.repos)[0], icon: "📦" });
    (AcViews.extraNodes ? AcViews.extraNodes(this) : []).forEach(n => services.push(n));
    col(0, [{ id: "laptop", kind: "host", host: w.hosts.laptop, label: "laptop", icon: "💻" }]);
    if (services.length) col(1, services);
    col(services.length ? 2 : 1, pub.map(hh => ({ id: hh.name, kind: "host", host: hh, label: hh.name, icon: "🖥️" })));
    if (priv.length) col(services.length ? 3 : 2, priv.map(hh => ({ id: hh.name, kind: "host", host: hh, label: hh.name, icon: "🔒" })));
    const cols = Math.max(...nodes.map(n => n.x)) + 1, W = 760, colW = W / cols;
    const heightOf = n => n.kind === "host" ? 74 + Math.ceil(this.chips(n.host).length / 2) * 22 : 62;
    const H = Math.max(260, ...[...Array(cols).keys()].map(c => nodes.filter(n => n.x === c).reduce((s, n) => s + heightOf(n) + 18, 18)));
    for (let c = 0; c < cols; c++) { let y = 18; const items = nodes.filter(n => n.x === c); const tot = items.reduce((s, n) => s + heightOf(n) + 18, 0) - 18; y = Math.max(18, (H - tot) / 2); items.forEach(n => { n.h = heightOf(n); n.w = Math.min(170, colW - 24); n.cx = c * colW + colW / 2; n.y = y; n.cy = y + n.h / 2; y += n.h + 18; lay[n.id] = n; }); }
    return { nodes, lay, W, H };
  },
  chips(hh) {
    if (!hh) return [];
    const out = [];
    for (const [n, u] of Object.entries(hh.units || {})) if (!["ssh", "docker", "fail2ban"].includes(n) && (u.active === "active" || u.active === "failed" || u.active === "activating")) out.push({ id: hh.name + "#" + n, label: n, st: u.active === "active" ? "ok" : u.active === "failed" ? "bad" : "warn" });
    if (hh.docker) for (const c of Object.values(hh.docker.ctrs)) if (c.state !== "exited" || c.project) out.push({ id: `${hh.name}/${c.cname}`, label: "🐳 " + c.cname.replace(/^catshop-/, ""), st: c.state === "running" ? (c.health ? (c.health.status === "healthy" ? "ok" : c.health.status === "unhealthy" ? "bad" : "warn") : "ok") : c.state === "restarting" ? "warn" : "bad" });
    (AcViews.hostChips ? AcViews.hostChips(this, hh) : []).forEach(c => out.push(c));
    return out.slice(0, 10);
  },
  mapView() {
    const { nodes, lay, W, H } = this.mapLayout(); this.layout = lay;
    const svgNS = "http://www.w3.org/2000/svg";
    const el = (tag, attrs, text) => { const e = document.createElementNS(svgNS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "ac-map", role: "img", "aria-label": "Infrastructure map" });
    const edges = el("g", { class: "ac-edges" }); svg.append(edges);
    const link = (a, b, cls = "") => { const A = lay[a], B = lay[b]; if (!A || !B) return; edges.append(el("path", { d: `M${A.cx + A.w / 2} ${A.cy} C ${(A.cx + B.cx) / 2} ${A.cy}, ${(A.cx + B.cx) / 2} ${B.cy}, ${B.cx - B.w / 2} ${B.cy}`, class: "ac-edge " + cls })); };
    for (const n of nodes) {
      if (n.id === "laptop") continue;
      if (n.kind === "svc") link("laptop", n.id);
      else if (n.host && n.host.ip) link(lay.dns ? "laptop" : "laptop", n.id, "inet");
      else if (n.host) { const gw = nodes.find(m => m.host && m.host.ip && m.host.vnet === n.host.vnet); if (gw) link(gw.id, n.id, "priv"); }
    }
    (AcViews.extraEdges ? AcViews.extraEdges(this, lay) : []).forEach(([a, b, c]) => link(a, b, c));
    for (const n of nodes) {
      const g = el("g", { class: "ac-node " + n.kind + (n.host && n.host.up === false ? " down" : ""), transform: `translate(${n.cx - n.w / 2},${n.y})` });
      g.append(el("rect", { width: n.w, height: n.h, rx: 14, class: "ac-nbox" }));
      g.append(el("text", { x: 12, y: 22, class: "ac-nlabel" }, `${n.icon} ${n.label}`));
      const sub = n.kind === "host" ? [n.host.ip, n.host.priv].filter(Boolean).join(" · ") || "" : n.sub || "";
      g.append(el("text", { x: 12, y: 40, class: "ac-nsub" }, sub.length > 26 ? sub.slice(0, 25) + "…" : sub));
      if (n.host && n.host.ufw && n.host.ufw.on) g.append(el("text", { x: n.w - 22, y: 22, class: "ac-nsub" }, "🛡️"));
      if (n.kind === "host") this.chips(n.host).forEach((c, i) => {
        const cw = (n.w - 30) / 2, x = 10 + (i % 2) * (cw + 10), y = 52 + Math.floor(i / 2) * 22;
        const cg = el("g", { class: "ac-chip " + c.st, transform: `translate(${x},${y})` });
        cg.append(el("rect", { width: cw, height: 18, rx: 9 })); cg.append(el("text", { x: 8, y: 13 }, c.label.length > 13 ? c.label.slice(0, 12) + "…" : c.label));
        g.append(cg);
        lay[c.id.replace("#", "/")] = { cx: n.cx - n.w / 2 + x + cw / 2, cy: n.y + y + 9, w: 0 };
      });
      svg.append(g);
    }
    this.fxLayer = el("g", { class: "ac-fx" }); svg.append(this.fxLayer);
    this.svg = svg;
    const legend = h("p", { class: "ac-legend" }, "Requests you send animate along their path: green answered, red failed. Chips are services and containers on each machine.");
    return h("div", {}, svg, legend);
  },
  animateFx() {
    const w = this.w; const evs = w.fx.filter(e => e.id > this.lastFx); this.lastFx = w.seq;
    if (!this.svg || this.view !== "map" || !this.layout) return;
    const svgNS = "http://www.w3.org/2000/svg";
    evs.filter(e => e.type === "packet").slice(-6).forEach((e, k) => {
      const pts = e.path.map(id => this.layout[id] || this.layout[String(id).split("/")[0]]).filter(Boolean);
      if (pts.length < 2) return;
      const dot = document.createElementNS(svgNS, "circle"); dot.setAttribute("r", 7); dot.setAttribute("class", "ac-packet " + (e.ok ? "ok" : "bad"));
      const lbl = document.createElementNS(svgNS, "text"); lbl.setAttribute("class", "ac-packet-l"); lbl.textContent = e.label || "";
      this.fxLayer.append(dot, lbl); this.anims = (this.anims || 0) + 1;
      const seg = pts.length - 1, dur = 450 * seg, t0 = performance.now() + k * 250;
      const step = now => {
        const t = Math.min(1, Math.max(0, (now - t0) / dur)); const s = Math.min(seg - 1, Math.floor(t * seg)), f = t * seg - s;
        const A = pts[s], B = pts[s + 1] || A; const x = A.cx + (B.cx - A.cx) * f, y = A.cy + (B.cy - A.cy) * f;
        dot.setAttribute("cx", x); dot.setAttribute("cy", y); lbl.setAttribute("x", x + 10); lbl.setAttribute("y", y - 8);
        if (t < 1) requestAnimationFrame(step); else setTimeout(() => { dot.remove(); lbl.remove(); this.anims--; }, 500);
      };
      requestAnimationFrame(step);
    });
  },
  // the world keeps moving while you think: healthchecks, pipelines, rollouts...
  startTimer() {
    this.stopTimer();
    this.timer = setInterval(() => {
      if (App.screen !== "academy" || !this.cur || this.busy || !$("#overlay").hidden || document.hidden) return;
      Sim.tick(this.w, 1); this.evaluate(); if ((this.w.pager || []).length > (this.prog.pagerSeen || 0)) this.after(); else if (!this.anims) { this.renderViews(); this.animateFx(); } this.save();
      this.setPrompt();
    }, 2000);
  },
  stopTimer() { clearInterval(this.timer); this.timer = null; }
};
const acHash = hash => { if (location.hash !== hash) { App._skipRoute = true; location.hash = hash; } };
// inline yes/no (no browser dialogs)
function confirmInline(anchor, text, onYes) {
  const old = anchor.parentElement && anchor.parentElement.querySelector(".ac-confirm"); if (old) old.remove();
  const box = h("div", { class: "pg-ask ac-confirm" }, h("p", {}, text), h("div", { class: "pg-ask-btns" },
    h("button", { class: "ac-btn small danger", type: "button", onclick: () => { box.remove(); onYes(); } }, "Yes, reset"),
    h("button", { class: "ac-btn small", type: "button", onclick: () => box.remove() }, "Cancel")));
  anchor.after(box); return false;
}
// Views other modules extend (pipeline, cluster, metrics)
const AcViews = {
  empty: text => h("p", { class: "ac-empty" }, text),
  metrics(A) {
    const s = Sim.obs && Sim.obs.series ? Sim.obs.series(A.w) : null;
    if (!s || !s.points.length) return AcViews.empty("No traffic yet. Send some requests (curl) and watch requests and errors per tick appear here.");
    const W = 720, H = 220, pad = 30, pts = s.points.slice(-60), max = Math.max(5, ...pts.map(p => p.req));
    const x = i => pad + i * (W - pad * 2) / Math.max(1, pts.length - 1), y = v => H - pad - v / max * (H - pad * 2);
    const line = key => pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p[key]).toFixed(1)}`).join(" ");
    const tot = pts.reduce((a, p) => a + p.req, 0), errs = pts.reduce((a, p) => a + p.err, 0);
    const wrap = h("div", { class: "ac-metrics" });
    wrap.innerHTML = `<div class="ac-kpis"><div><b>${tot}</b><span>requests (last ${pts.length} ticks)</span></div><div><b>${tot ? (100 * errs / tot).toFixed(1) : "0.0"}%</b><span>errors (5xx)</span></div><div><b>${s.p95 || "-"} ms</b><span>p95 latency</span></div></div>
      <svg viewBox="0 0 ${W} ${H}" class="ac-chart" role="img" aria-label="Requests and errors per tick"><line x1="${pad}" y1="${H - pad}" x2="${W - pad}" y2="${H - pad}" class="ax"/><text x="${pad}" y="${pad - 10}" class="axl">max ${max}/tick</text>
      <path d="${line("req")}" class="s-req"/><path d="${line("err")}" class="s-err"/></svg>
      <p class="ac-legend"><span class="lg req"></span> requests &nbsp; <span class="lg err"></span> errors (5xx) &nbsp;·&nbsp; one point per tick (2 simulated seconds)</p>`;
    return wrap;
  }
};
function renderAcademy() { Academy.render(); }

/* ---------- Pipeline view (GitHub Actions + PRs + Pawku) ---------- */
AcViews.pipeline = A => {
  const w = A.w, gh = w.gh;
  if (!gh || !gh.runs.length) return AcViews.empty(gh ? "No workflow runs yet. Push a .github/workflows/*.yml file to start one." : "No pipelines yet. You'll build one in Stage 4.");
  const sel = gh.runs.find(r => r.id === A.pipeSel) || gh.runs[0];
  const icon = (st, c) => st === "completed" ? (c === "success" ? "✅" : c === "skipped" ? "⚪" : "❌") : st === "waiting" ? "⏸️" : st === "in_progress" ? "🔄" : "⏳";
  const list = h("div", { class: "ac-runs" }, gh.runs.slice(0, 8).map(r => h("button", { class: "ac-run" + (r === sel ? " on" : ""), type: "button", onclick: () => { A.pipeSel = r.id; A.renderViews(); } },
    h("span", {}, icon(r.status, r.conclusion)), h("span", { class: "ac-run-t" }, `#${r.id} ${r.name}`), h("span", { class: "ac-run-s mono" }, `${r.event} · ${r.branch} · ${r.sha.slice(0, 7)}`))));
  // jobs laid out by dependency depth
  const depth = {}; const d = j => depth[j.id] ?? (depth[j.id] = j.needs.length ? 1 + Math.max(...j.needs.map(n => { const p = sel.jobs.find(z => z.id === n); return p ? d(p) : 0; })) : 0);
  sel.jobs.forEach(d);
  const cols = []; sel.jobs.forEach(j => (cols[depth[j.id]] = cols[depth[j.id]] || []).push(j));
  const graph = h("div", { class: "ac-jobs" }, cols.map((js, i) => h("div", { class: "ac-jcol" }, i ? h("div", { class: "ac-jarrow", "aria-hidden": "true" }, "→") : null, js.map(j => h("div", { class: "ac-job " + (j.status === "completed" ? j.conclusion : j.status) },
    h("div", { class: "ac-job-h" }, icon(j.status, j.conclusion), " ", h("b", {}, j.name), j.env ? h("span", { class: "ac-env" }, j.env) : null),
    j.conclusion === "skipped" ? h("p", { class: "ac-jskip" }, "Skipped", j.skip ? ": " + j.skip : "") : null,
    j.status === "waiting" ? h("button", { class: "btn btn-small btn-sun", type: "button", onclick: () => { Sim.gha.approve(w, sel.id); A.print([`\x1b[33m[pipeline] You approved the ${j.env} deployment for run #${sel.id}\x1b[0m`]); Sfx.play("pop"); A.after(); } }, "Approve deployment") : null,
    h("ol", { class: "ac-jsteps" }, j.steps.map(s => h("li", { class: s.conclusion || s.status, title: s.log.slice(-6).map(l => Sim.strip(l)).join("\n") }, `${s.conclusion === "success" ? "✓" : s.conclusion === "failure" ? "✗" : s.conclusion === "skipped" ? "–" : "·"} ${s.name}`))))))));
  const failed = sel.jobs.flatMap(j => j.steps.filter(s => s.conclusion === "failure").map(s => ({ j, s })));
  const logBox = failed.length ? h("pre", { class: "ac-log mono", html: A.ansi(failed.map(({ j, s }) => `${j.name} › ${s.name}\n${s.log.slice(-14).join("\n")}`).join("\n\n")) }) : null;
  const prSkipped = sel.event === "pull_request" && sel.jobs.some(j => j.conclusion === "skipped" && j.env);
  const info = h("div", { class: "ac-pipe-info" },
    prSkipped ? h("p", { class: "ac-pipe-tip" }, h("b", {}, "Deploy jobs did not run: "), "this run is for a pull request, and the deploy jobs only run on a push to main. Merge the PR (", h("code", {}, "gh pr merge --squash --delete-branch"), ") to start a run on main that deploys.") : null,
    sel.error ? h("p", { class: "ac-bad" }, sel.error) : null,
    h("p", {}, h("b", {}, "Protection on main: "), gh.protection.main ? `PRs required${gh.protection.main.approvals ? `, ${gh.protection.main.approvals} approval` : ""}, checks: ${gh.protection.main.checks.join(", ") || "none"}` : "none (anyone can push straight to main)"),
    h("p", {}, h("b", {}, "Secrets: "), Object.keys(gh.secrets).join(", ") || "none"),
    gh.prs.length ? h("p", {}, h("b", {}, "Pull requests: "), gh.prs.slice(-4).map(p => `#${p.number} ${p.title} (${p.state.toLowerCase()}${p.approved ? ", approved" : ""})`).join(" · ")) : null,
    w.paas ? h("p", {}, h("b", {}, "Pawku: "), Object.entries(w.paas.apps).map(([n, a]) => { const r = a.releases.find(z => z.v === a.current); return `${n} ${r ? "v" + r.v + " (" + r.version.slice(0, 7) + ")" : "nothing deployed"}`; }).join(" · ")) : null);
  return h("div", { class: "ac-pipe" }, list, graph, logBox, info);
};
AcViews.extraNodes = A => { const w = A.w, out = []; if (w.paas && Object.values(w.paas.apps).some(a => a.current)) out.push({ id: "paas", kind: "svc", label: "Pawku (PaaS)", sub: Object.keys(w.paas.apps).filter(n => w.paas.apps[n].current).join(", "), icon: "🐾" }); return out; };
AcViews.extraEdges = (A, lay) => [["github", "registry", ""], ["github", "paas", ""]].filter(([a, b]) => lay[a] && lay[b]);

/* ---------- Cluster view (Kubernetes) ---------- */
AcViews.cluster = A => {
  const w = A.w, k = w.k8s; const names = k ? Object.keys(k.clusters) : [];
  if (!names.length) return AcViews.empty("No cluster yet. You'll make one in Stage 8 (kind create cluster).");
  const cur = Sim.k8s.cur(w), c = k.clusters[A.clusterSel] || cur || k.clusters[names[0]];
  const pick = h("div", { class: "ac-runs" }, names.map(n => h("button", { class: "ac-run" + (k.clusters[n] === c ? " on" : ""), type: "button", onclick: () => { A.clusterSel = n; A.renderViews(); } }, `${k.clusters[n].type === "eks" ? "🌩️" : "☸️"} ${n}${k.clusters[n] === cur ? " (current)" : ""}`)));
  const st = p => { const s = Sim.k8s.podStatus(p); return Sim.k8s.ready(p) ? "ok" : s === "Running" ? "warn" : /BackOff|Err|Error/.test(s) ? "bad" : "warn"; };
  const pods = Object.values(c.objs).filter(o => o.kind === "Pod");
  const nodes = h("div", { class: "ac-nodes" }, c.nodes.map(n => h("div", { class: "ac-knode" + (n.ready ? "" : " down") }, h("div", { class: "ac-knode-h" }, n.role === "control-plane" ? "" : "🖥️ ", h("b", {}, n.name)),
    h("div", { class: "ac-pods" }, pods.filter(p => p.spec.nodeName === n.name).map(p => h("span", { class: "ac-pod " + st(p), title: `${p.metadata.namespace}/${p.metadata.name}\n${Sim.k8s.podStatus(p)} · restarts ${p.status.restarts}\n${p.spec.containers[0].image}` }, `${p.metadata.name.replace(/-[a-z0-9]{8,10}-[a-z0-9]{5}$/, "")}${p.status.restarts ? " ↻" + p.status.restarts : ""}`))))));
  const pending = pods.filter(p => !p.spec.nodeName);
  const deps = Object.values(c.objs).filter(o => o.kind === "Deployment" && o.metadata.namespace !== "argocd" && o.metadata.namespace !== "ingress-nginx");
  const apps = Object.values(c.objs).filter(o => o.kind === "Application");
  return h("div", { class: "ac-cluster" }, pick, nodes,
    pending.length ? h("p", { class: "ac-bad" }, `Pending (not scheduled): ${pending.map(p => p.metadata.name).join(", ")}`) : null,
    deps.length ? h("p", {}, h("b", {}, "Deployments: "), deps.map(d => `${d.metadata.name} ${(d.status || {}).readyReplicas || 0}/${d.spec.replicas} ready (${d.spec.template.spec.containers[0].image.replace(/^ghcr\.io\/you\//, "").replace(/:([0-9a-f]{7})[0-9a-f]{33}$/, ":$1")})`).join(" · ")) : null,
    apps.length ? h("p", {}, h("b", {}, "Argo CD: "), apps.map(o => `${o.metadata.name} ${((o.status || {}).sync || {}).status || "Unknown"} / ${((o.status || {}).health || {}).status || "Missing"}`).join(" · ")) : null,
    h("p", { class: "ac-legend" }, "Green: Ready · yellow: starting or not Ready · red: crashing or can't pull its image. ↻ = restarts."));
};
{ const prevNodes = AcViews.extraNodes; AcViews.extraNodes = A => { const out = prevNodes ? prevNodes(A) : []; const k = A.w.k8s; if (k) for (const c of Object.values(k.clusters)) { const pods = Object.values(c.objs).filter(o => o.kind === "Pod" && o.metadata.namespace === "default"); out.push({ id: "k8s:" + c.name, kind: "svc", label: `${c.type === "eks" ? "EKS" : "kind"}: ${c.name}`, sub: `${c.nodes.length} nodes · ${pods.filter(Sim.k8s.ready).length}/${pods.length} pods ready`, icon: "☸️" }); } if (A.w.aws) for (const lb of Object.values(A.w.aws.lbs)) out.push({ id: "lb:" + lb.name, kind: "svc", label: "ALB " + lb.name, sub: lb.dns_name, icon: "⚖️" }); return out; }; }
// a maximised terminal locks page scrolling; never leave that behind on another screen
window.addEventListener("hashchange", () => { if (!/^#academy\/./.test(location.hash)) document.body.classList.remove("ac-noscroll"); });
// a save is debounced; write it out right away if the tab is closed or reloaded first
window.addEventListener("pagehide", () => { if (Academy._st) { clearTimeout(Academy._st); Academy._st = null; try { if (Academy.w) localStorage.setItem(Academy.key, JSON.stringify({ w: Academy.w, prog: Academy.prog })); } catch (e) { /* ignore */ } } });
// terminal selection: finish a drag, show the Copy button, Ctrl+Shift+C anywhere, and typing returns to the prompt
// (also attached to the pop-out window's document, since the terminal can live there)
const acTermDocHandlers = doc => {
doc.addEventListener("mouseup", () => { if (!Academy.mouseDown) return; Academy.mouseDown = false; setTimeout(() => Academy.placeCopyBtn(), 0); });
doc.addEventListener("selectionchange", () => { if (Academy.copyBtn && !Academy.mouseDown) { const sel = Academy.tsel(); if (!sel || sel.isCollapsed) Academy.copyBtn.hidden = true; } });
doc.addEventListener("keydown", e => {
  if (!Academy.termEl || !Academy.termEl.isConnected || (doc === document && App.screen !== "academy")) return;
  const sel = Academy.tsel(), inTerm = sel && !sel.isCollapsed && Academy.out && Academy.out.contains(sel.anchorNode);
  if (!inTerm || e.target === Academy.input || e.target.closest && e.target.closest("input,textarea,.ac-code")) return;
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "c") { e.preventDefault(); Academy.copySelection(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c") { setTimeout(() => Academy.copyBtn && (Academy.copyBtn.hidden = true), 0); return; }
  if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === "Enter" || e.key === "Backspace")) { sel.removeAllRanges(); Academy.copyBtn.hidden = true; Academy.input.focus({ preventScroll: true }); }
});
};
acTermDocHandlers(document);
// keep a floating terminal on screen when the window size changes
addEventListener("resize", () => { if (Academy.termEl && Academy.termEl.isConnected && Academy.isFloat()) Academy.placeFloat(); });
