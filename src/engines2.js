/* ===================== more game engines ===================== */

// Scripted terminal: each mission accepts certain real commands and prints realistic output.
const KNOWN_CMDS = ["ls", "cd", "pwd", "cat", "echo", "mkdir", "touch", "rm", "cp", "mv", "sudo", "apt", "systemctl", "journalctl", "ps", "top", "kill", "df", "du", "free", "chmod", "chown", "adduser", "useradd", "whoami", "ssh", "ssh-keygen", "ssh-copy-id", "ufw", "curl", "ping", "nslookup", "dig", "git", "docker", "kubectl", "npm", "node", "terraform", "ansible", "ansible-playbook", "helm", "tail", "grep", "crontab", "bash", "sh", "nginx", "certbot", "export", "env", "man"];
function shellGame(api, cfg, done) {
  const s = api.stage; s.innerHTML = "";
  let m = 0, prompt = cfg.prompt;
  const missions = cfg.missions;
  const list = h("ol", { class: "missions" });
  missions.forEach(x => list.append(h("li", { html: x.task })));
  const out = h("div", { class: "term-out", role: "log" });
  const promptEl = h("span", { class: "term-prompt" });
  const input = h("input", { class: "term-in", id: "term-input", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false", "aria-label": "Type a command, then press Enter" });
  const form = h("form", { class: "term-line", onsubmit: e => { e.preventDefault(); run(input.value); input.value = ""; } }, promptEl, input);
  const term = h("div", { class: "terminal", onclick: () => input.focus({ preventScroll: true }) },
    h("div", { class: "term-bar" }, h("i"), h("i"), h("i"), h("span", {}, cfg.title || "terminal")), out, form);
  const chips = h("div", { class: "cmd-chips" });
  s.append(h("div", { class: "term-game" }, h("div", { class: "card" }, h("h4", {}, "Your missions"), list), h("div", {}, term, chips)));
  const norm = c => c.trim().replace(/\s+/g, " ");
  const hit = (mi, c) => mi.accept.some(a => (a instanceof RegExp ? a.test(c) : a === c));
  const print = (t, cls) => { out.append(h("div", { class: "tl " + (cls || "") }, t)); out.scrollTop = out.scrollHeight; };
  function refresh() {
    promptEl.textContent = prompt;
    [...list.children].forEach((li, k) => (li.className = k < m ? "ok" : k === m ? "now" : ""));
    chips.innerHTML = "";
    if (m < missions.length) {
      const others = shuffle(missions.filter((_, k) => k !== m).map(x => x.hint)).filter(x => x !== missions[m].hint).slice(0, 2);
      chips.append(h("small", {}, "Need help? Tap a command to type it, then press Enter:"));
      shuffle([missions[m].hint, ...others]).forEach(o => chips.append(h("button", { class: "chip mono", type: "button", onclick: () => { input.value = o; input.focus({ preventScroll: true }); Sfx.play("click"); } }, o)));
    }
  }
  function run(raw) {
    if (!api.alive) return;
    const cmd = norm(raw); if (!cmd) return;
    print(`${prompt} ${cmd}`, "cmd");
    if (cmd === "clear") { out.innerHTML = ""; return; }
    if (cmd === "help") { print("Do the missions on the left. Tap a command below if you get stuck.", "dim"); return; }
    if (m >= missions.length) { print("All missions done! Press Continue.", "dim"); return; }
    const mi = missions[m];
    if (hit(mi, cmd)) {
      if (mi.out) print(mi.out);
      if (mi.prompt) prompt = mi.prompt;
      m++; refresh();
      if (m >= missions.length) {
        api.good(cfg.doneSay || "Every mission done!");
        chips.append(h("button", { class: "btn btn-go", type: "button", onclick: done }, "Continue →"));
      } else api.good(mi.why || "");
      return;
    }
    if (missions.some(x => x !== mi && hit(x, cmd))) {
      print("(that command works, but not for this mission)", "dim");
      api.say(`Good command, wrong moment! The mission now is: <b>${mi.task}</b>`, "think");
      return;
    }
    const first = cmd.split(" ")[0];
    if (KNOWN_CMDS.includes(first)) {
      print(mi.fail || `${first}: that's not quite right for this mission`, "err");
      api.bad(mi.tip || "Close! Check the mission again. Tip: tap a command below.");
    } else {
      print(`${first}: command not found`, "err");
      api.bad("Typo? The computer doesn't know that command. Check the spelling!");
    }
  }
  print(cfg.welcome || "Type a command and press Enter.", "dim");
  refresh();
  api.say(cfg.intro || "Type the commands to finish each mission.", "normal");
}

// Fill the blanks in a config file. Code uses ⟦0⟧ ⟦1⟧ … markers. options[0] is the right answer.
function fillGame(api, cfg, done) {
  const s = api.stage; s.innerHTML = "";
  api.say(cfg.prompt, "think");
  const blanks = cfg.blanks.map(b => ({ ...b, shown: shuffle(b.options) }));
  const vals = blanks.map(() => null);
  let active = 0, checked = false, finished = false;
  const codeEl = h("div", { class: "hcl fill" });
  const picker = h("div", { class: "picker" });
  const status = h("p", {});
  const checkBtn = h("button", { class: "btn btn-go", type: "button", onclick: check }, "✔ Check my file");
  const card = h("div", { class: "fill-wrap" },
    h("div", { class: "fill-code" }, h("div", { class: "file-tab" }, "📄 " + cfg.file), codeEl),
    h("div", { class: "fill-side card" }, picker, h("div", { class: "sec-actions" }, status, checkBtn)));
  s.append(card);
  function render() {
    codeEl.innerHTML = "";
    cfg.code.split(/⟦(\d+)⟧/).forEach((part, k) => {
      if (k % 2 === 0) { codeEl.append(part); return; }
      const i = +part;
      const st = checked && vals[i] != null ? (vals[i] === blanks[i].options[0] ? " right" : " wrong") : "";
      codeEl.append(h("button", { class: "blank" + (i === active && !finished ? " active" : "") + (vals[i] != null ? " filled" : "") + st, type: "button", "aria-label": `Blank ${i + 1}`,
        onclick: () => { if (finished) return; active = i; Sfx.play("click"); render(); } }, vals[i] ?? `  ${i + 1}  `));
    });
    picker.innerHTML = "";
    if (finished) return;
    const b = blanks[active];
    picker.append(h("div", { class: "picker-head" }, `Blank ${active + 1}: `, h("span", { html: b.ask || "pick the right value" })),
      h("div", { class: "pool" }, b.shown.map(o => h("button", { class: "chip mono" + (vals[active] === o ? " chosen" : ""), type: "button", onclick: () => {
        vals[active] = o; checked = false; Sfx.play("pop");
        const nxt = vals.findIndex((v, j) => v == null && j > active), any = vals.findIndex(v => v == null);
        active = nxt >= 0 ? nxt : any >= 0 ? any : active;
        render();
      } }, o))));
    const left = vals.filter(v => v == null).length;
    status.textContent = left ? `${left} blank${left > 1 ? "s" : ""} left` : "All filled. Check it!";
  }
  function check() {
    if (!api.alive || finished) return;
    if (vals.some(v => v == null)) { api.say("Fill every blank first! Tap a numbered box in the code.", "think"); return; }
    checked = true;
    const wrong = blanks.map((b, i) => (vals[i] === b.options[0] ? -1 : i)).filter(i => i >= 0);
    if (wrong.length) {
      active = wrong[0]; render();
      api.bad(`${wrong.length} blank${wrong.length > 1 ? "s are" : " is"} wrong (red). Blank ${wrong[0] + 1}: ${blanks[wrong[0]].hint || "look again!"}`);
      return;
    }
    finished = true; render();
    api.good(cfg.doneSay || "Your file is perfect!");
    picker.append(h("div", { class: "card explain" }, h("b", {}, "Why each line matters:"),
      h("ul", {}, blanks.map((b, i) => h("li", {}, h("code", { class: "k" }, b.options[0]), " — ", b.why || "")))));
    checkBtn.replaceWith(h("button", { class: "btn btn-go", type: "button", onclick: done }, "Continue →"));
  }
  render();
}

// Canary release: send a little traffic to the new version, watch errors, promote or roll back.
function canaryGame(api, done) {
  const STEPS = [0, 5, 25, 50, 100];
  const RELEASES = [
    { v: "v2.0", bad: false, intro: "Release <b>v2.0</b> is ready. Don't send it to everyone at once! Promote it step by step and watch the errors." },
    { v: "v2.1", bad: true, intro: "Now release <b>v2.1</b>. Same plan: small steps. Keep your eyes on the error rate!" }
  ];
  let r = 0, step = 0, err = null, busy = false;
  const s = api.stage; s.innerHTML = "";
  const bar = h("div", { class: "split" }), errBox = h("div", { class: "stat" }), stepBox = h("div", { class: "stat" });
  const logEl = h("div", { class: "plog", role: "log" });
  const promote = h("button", { class: "btn btn-go", type: "button", onclick: () => act(true) }, "⬆ Promote");
  const back = h("button", { class: "btn btn-coral", type: "button", onclick: () => act(false) }, "⬇ Roll back");
  const nextArea = h("div", {});
  s.append(h("div", { class: "card" },
    h("div", { class: "pipe-head" }, h("b", {}, "🐤 Canary release"), h("span", { class: "round-tag", id: "canary-v" })),
    h("p", {}, "The canary gets a small slice of real users. If it's healthy, give it more. If errors go up, roll back fast!"),
    bar, h("div", { class: "k8s-stats two" }, stepBox, errBox), logEl,
    h("div", { class: "k-controls" }, back, promote), nextArea));
  const line = (t, c) => { logEl.append(h("div", { class: c || "" }, t)); logEl.scrollTop = logEl.scrollHeight; };
  function draw() {
    const R = RELEASES[r], pct = STEPS[step];
    $("#canary-v").textContent = `${R.v} · release ${r + 1} of ${RELEASES.length}`;
    bar.innerHTML = "";
    bar.append(h("div", { class: "old", style: `flex:${100 - pct || 0.0001}` }, pct < 100 ? `v1 · ${100 - pct}%` : ""),
      h("div", { class: "new", style: `flex:${pct || 0.0001}` }, pct ? `${R.v} · ${pct}%` : ""));
    stepBox.innerHTML = `<b>${pct}%</b><small>users on ${R.v}</small>`;
    errBox.className = "stat " + (err == null ? "" : err > 2 ? "bad" : "good");
    errBox.innerHTML = `<b>${err == null ? "—" : err.toFixed(1) + "%"}</b><small>${R.v} error rate</small>`;
    back.disabled = step === 0 || busy; promote.disabled = busy;
  }
  function start() {
    step = 0; err = null; busy = false; nextArea.innerHTML = ""; logEl.innerHTML = "";
    api.say(RELEASES[r].intro, "normal");
    line(`▶ ${RELEASES[r].v} is deployed next to v1, with 0% of users`);
    draw();
  }
  function act(up) {
    if (!api.alive || busy) return;
    const R = RELEASES[r];
    if (up) {
      if (err != null && err > 2) { api.bad("The errors are high! Promoting sends MORE users to a broken version. Roll back!"); return; }
      step++; busy = true; err = null; draw();
      line(`… sending ${STEPS[step]}% of users to ${R.v}. Watching metrics…`);
      api.say("Watching the metrics… 👀", "think");
      api.timeout(() => {
        busy = false;
        err = R.bad && step >= 1 ? 9 + Math.random() * 6 : 0.2 + Math.random() * 0.4;
        line(`${err > 2 ? "✖" : "✔"} ${R.v} error rate: ${err.toFixed(1)}%`, err > 2 ? "e" : "");
        draw();
        if (err > 2) { api.say(`🚨 ${R.v} is failing for its users! What do you do?`, "sad"); return; }
        if (step === STEPS.length - 1) {
          api.good(`${R.v} is healthy at 100%! A safe release, step by step.`);
          line(`🎉 ${R.v} now serves everyone. v1 is turned off.`, "ok");
          promote.disabled = true; back.disabled = true;
          nextArea.append(h("div", { class: "quiz-next" }, h("button", { class: "btn btn-go", type: "button", onclick: () => { r++; start(); } }, "Next release →")));
        } else api.say(`Errors are low (${err.toFixed(1)}%). Healthy! Promote again?`, "happy");
      }, 1200);
    } else {
      if (!R.bad || err == null || err <= 2) { api.bad(`${R.v} looks healthy (errors under 1%). No need to roll back. Promote it!`); return; }
      step = 0; err = null; draw();
      line(`⬇ Rolled back. All users are on v1 again.`, "ok");
      api.good(`Rollback! Only ${5}% of users ever saw the bug. That's the power of a canary.`);
      promote.disabled = true; back.disabled = true;
      nextArea.append(h("div", { class: "quiz-next" }, h("button", { class: "btn btn-go", type: "button", onclick: done }, "Continue →")));
    }
  }
  start();
}
