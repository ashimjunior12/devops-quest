/* ===================== Academy: stage notes (UI) =====================
   One revision page for a whole stage, at #academy/stage-N: the big picture and how the pieces fit
   (Sim.stageNotes), every mission's one-liner and key points, one glossary, one cheat sheet, the common
   mistakes and a self-test. Download and print cover the same content. Patches the Academy object. */
{
  const A = Academy;
  const stageMissions = n => Sim.missions.filter(m => m.stage === n && !m.review);
  const answerOf = m => { const a = (m.solution || []).find(s => s && typeof s === "object" && "answer" in s); return a ? String(a.answer) : ""; };
  // the same term can appear in several missions: keep the first, sorted A-Z
  const glossary = ms => { const seen = new Map(); ms.forEach(m => ((Sim.notes[m.id] || {}).words || []).forEach(([w, d]) => { const k = w.toLowerCase(); if (!seen.has(k)) seen.set(k, [w, d]); })); return [...seen.values()].sort((a, b) => a[0].localeCompare(b[0])); };

  A.openStageNotes = function (n) { this.cur = null; this.notesStage = n; acHash("#academy/stage-" + n); this.render(); window.scrollTo(0, 0); };
  A.closeStageNotes = function () { this.notesStage = null; acHash("#academy"); this.render(); window.scrollTo(0, 0); };

  // render: a stage notes page when one is chosen and no mission is open
  const render0 = A.render;
  A.render = function () {
    const st = this.notesStage != null && !this.cur && Sim.stages.find(s => s.n === this.notesStage);
    if (!st) return render0.call(this);
    const root = $("#academy"); if (!root) return;
    if (!this.w) this.load();
    root.innerHTML = ""; document.body.dataset.wide = ""; this.stopTimer();
    root.append(this.stageNotesView(st));
  };
  const open0 = A.open, leave0 = A.leave;
  A.open = function (id) { this.notesStage = null; return open0.call(this, id); };
  A.leave = function () { this.notesStage = null; return leave0.call(this); };

  A.stageNotesView = function (st) {
    const S = Sim.stageNotes[st.n] || {}, ms = stageMissions(st.n), d = ms.filter(m => this.prog.done[m.id]).length;
    const r = Sim.review && Sim.review(st.n);
    const sec = (id, label, n, title, ...kids) => ({ id, label, el: h("section", { class: "ac-sec", id }, h("div", { class: "ac-sec-h" }, h("span", { class: "ac-sec-n" }, n), h("h2", {}, title)), ...kids) });
    const secs = [];
    if (S.big) secs.push({ id: "sn-big", label: "The big picture", el: h("section", { class: "ac-sec ac-note-tldr", id: "sn-big" }, h("span", { class: "ac-note-k" }, "The big picture"), h("p", { html: this.md(S.big) })) });
    if (S.flow) secs.push(sec("sn-flow", "How it fits together", "→", "How it fits together", h("ol", { class: "sn-flow" }, S.flow.map(t => h("li", { html: this.md(t) })))));
    if (S.remember) secs.push(sec("sn-remember", "Must remember", "★", "Must remember", h("ul", { class: "ac-note-points" }, S.remember.map(t => h("li", { html: this.md(t) })))));
    ms.forEach((m, i) => { const N = Sim.notes[m.id]; if (!N) return;
      secs.push(sec(`sn-m-${i}`, m.title, String(i + 1), m.title,
        h("p", { class: "sn-tldr", html: this.md(N.tldr) }),
        N.like ? h("p", { class: "sn-like", html: "<b>Think of it like this:</b> " + this.md(N.like) }) : null,
        h("ul", { class: "ac-note-points" }, N.points.map(t => h("li", { html: this.md(t) }))),
        h("div", { class: "sn-mlinks" },
          h("button", { class: "ac-link", type: "button", onclick: () => { this.open(m.id); this.setTab("learn"); } }, "Read the lesson"), " · ",
          h("button", { class: "ac-link", type: "button", onclick: () => { this.open(m.id); this.setTab("practice"); } }, this.prog.done[m.id] ? "Practise again" : "Practise"),
          this.prog.done[m.id] ? h("span", { class: "sn-done" }, "✓ done") : null))); });
    const words = glossary(ms);
    if (words.length) secs.push(sec("sn-words", "Words to know", "Aa", "Words to know", h("div", { class: "ac-word-grid" }, words.map(([w, dd]) => h("div", { class: "ac-word" }, h("b", {}, w), h("span", { html: this.md(dd) }))))));
    secs.push(sec("sn-cmds", "Cheat sheet", "⌘", "Cheat sheet", ...ms.filter(m => Sim.lessons[m.id]).flatMap(m => [h("h3", { class: "sn-h3" }, m.title), this.cmdTable(Sim.lessons[m.id].cmds)])));
    const watch = ms.flatMap(m => (Sim.notes[m.id] || {}).watch || []);
    if (watch.length) secs.push({ id: "sn-watch", label: "Common mistakes", el: h("section", { class: "ac-sec ac-note-watch", id: "sn-watch" }, h("span", { class: "ac-note-k" }, "Common mistakes"), h("ul", {}, watch.map(t => h("li", { html: this.md(t) })))) });
    const qs = ms.filter(m => m.quiz);
    if (qs.length) secs.push(sec("sn-test", "Test yourself", "?", "Test yourself", h("p", { class: "ac-read-meta", style: "margin:0 0 10px" }, "Answer in your head first, then open it to check."),
      ...qs.map(m => h("details", { class: "ac-qa" }, h("summary", { html: this.md(m.quiz.q) }), h("p", { html: (answerOf(m) ? `<b>Answer:</b> ${this.md(answerOf(m))}. ` : "") + this.md(m.quiz.why || "") })))));

    const head = h("section", { class: "ac-card sn-head" },
      h("button", { class: "ac-link sn-back", type: "button", onclick: () => this.closeStageNotes() }, "← All stages"),
      h("div", { class: "sn-head-main" },
        h("span", { class: "ac-stage-n", "aria-hidden": "true" }, st.icon || String(st.n)),
        h("div", {}, h("span", { class: "ac-kicker" }, `Stage ${st.n} notes`), h("h1", {}, st.title), h("p", { class: "ac-muted" }, st.blurb),
          h("p", { class: "ac-read-meta" }, `${ms.length} missions · ${d} done · revision notes for the whole stage, in plain English`))),
      h("div", { class: "sn-head-btns" },
        h("button", { class: "ac-btn small", type: "button", onclick: () => this.downloadStageNotes(st.n) }, "Download"),
        h("button", { class: "ac-btn small", type: "button", onclick: () => this.printStageNotes(st.n) }, "Print / PDF")));
    const prev = Sim.stages.find(s => s.n === st.n - 1), next = Sim.stages.find(s => s.n === st.n + 1);
    const end = h("section", { class: "ac-read-end" },
      h("div", {}, h("b", {}, r ? "Ready to test it?" : "Ready to practise?"), h("span", {}, r ? ` The stage review is one real-life problem that uses only this stage's skills.` : " Open a mission and try it in the terminal.")),
      h("div", { class: "ac-read-end-btns" },
        r ? h("button", { class: "ac-btn primary", type: "button", onclick: () => this.open(r.id) }, "Start the stage review →") : null,
        prev ? h("button", { class: "ac-btn", type: "button", onclick: () => this.openStageNotes(prev.n) }, `← Stage ${prev.n} notes`) : null,
        next ? h("button", { class: "ac-btn", type: "button", onclick: () => this.openStageNotes(next.n) }, `Stage ${next.n} notes →`) : null));
    const body = h("div", { class: "ac-pbody sn-body" });
    const page = h("div", { class: "ac-page sn-page", style: `--hue:${(st.n * 29 + 230) % 360}` }, head, body);
    this.readingLayout(body, secs, null, end, h("button", { class: "ac-btn primary small ac-toc-cta", type: "button", onclick: () => this.downloadStageNotes(st.n) }, "Download these notes"));
    return page;
  };

  /* ---------- download and print: the stage overview, then every mission's notes ---------- */
  A.stageNotesMd = function (n) {
    const st = Sim.stages.find(s => s.n === n), S = Sim.stageNotes[n] || {}, ms = stageMissions(n);
    const out = [`# Stage ${n}: ${st.title}`, "", `_${st.blurb}_`, ""];
    if (S.big) out.push("## The big picture", "", S.big, "");
    if (S.flow) out.push("## How it fits together", "", ...S.flow.map((t, i) => `${i + 1}. ${t}`), "");
    if (S.remember) out.push("## Must remember", "", ...S.remember.map(t => `- ${t}`), "");
    const words = glossary(ms); if (words.length) out.push("## Words to know", "", ...words.map(([w, d]) => `- **${w}**: ${d}`), "");
    const qs = ms.filter(m => m.quiz); if (qs.length) out.push("## Test yourself", "", ...qs.flatMap(m => [`**Q:** ${m.quiz.q}`, "", `**A:** ${answerOf(m)}${answerOf(m) ? ". " : ""}${m.quiz.why || ""}`, ""]));
    return out.join("\n") + "\n---\n\n" + this.notesMd(ms);
  };
  A.downloadStageNotes = function (n) {
    const url = URL.createObjectURL(new Blob([this.stageNotesMd(n)], { type: "text/markdown" }));
    const a = h("a", { href: url, download: `stage-${n}-notes.md` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Downloaded the Stage ${n} notes`);
  };
  A.printStageNotes = function (n) {
    const st = Sim.stages.find(s => s.n === n), S = Sim.stageNotes[n] || {}, ms = stageMissions(n);
    const md = t => esc(t).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
    const words = glossary(ms), qs = ms.filter(m => m.quiz);
    const cover = `<article><h1>Stage ${n}: ${esc(st.title)}</h1><p class="k">${esc(st.blurb)}</p>${S.big ? `<p class="l">${md(S.big)}</p>` : ""}${S.flow ? `<h2>How it fits together</h2><ol>${S.flow.map(t => `<li>${md(t)}</li>`).join("")}</ol>` : ""}${S.remember ? `<h2>Must remember</h2><ul>${S.remember.map(t => `<li>${md(t)}</li>`).join("")}</ul>` : ""}${words.length ? `<h2>Words to know</h2><dl>${words.map(([w, d]) => `<dt>${esc(w)}</dt><dd>${md(d)}</dd>`).join("")}</dl>` : ""}${qs.length ? `<h2>Test yourself</h2>${qs.map(m => `<p><b>Q:</b> ${md(m.quiz.q)}<br><b>A:</b> ${md(answerOf(m))}${answerOf(m) ? ". " : ""}${md(m.quiz.why || "")}</p>`).join("")}` : ""}</article>`;
    this.printNotes(ms, cover, `Stage ${n} notes: ${st.title}`);
  };
  /* ---------- ways in: each stage card, and the stage review's briefing ---------- */
  const picker0 = A.picker;
  A.picker = function () {
    const page = picker0.call(this);
    page.querySelectorAll(".ac-stage").forEach((card, i) => { const st = Sim.stages[i]; const hd = card.querySelector(".ac-stage-h"); if (!st || !hd || !Sim.stageNotes[st.n]) return;
      hd.after(h("div", { class: "sn-cardbar" }, h("button", { class: "sn-cardbtn", type: "button", onclick: () => this.openStageNotes(st.n) }, "📝 Stage notes"))); });
    return page;
  };
  const brief0 = A.renderBriefing;
  if (brief0) A.renderBriefing = function (body, m) {
    brief0.call(this, body, m);
    const btn = [...body.querySelectorAll("button")].find(b => /stage's notes/.test(b.textContent));
    if (btn) btn.replaceWith(h("button", { class: "ac-btn", type: "button", onclick: () => this.openStageNotes(m.stage) }, "Read this stage's notes"));
  };
}
