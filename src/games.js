/* ===================== generic game pieces ===================== */

// Run a list of rounds one after another, then win.
function rounds(api, list) {
  let i = 0;
  const next = () => {
    if (!api.alive) return;
    if (i >= list.length) return api.win();
    api.setRound(i + 1, list.length);
    window.scrollTo({ top: 0, behavior: "smooth" });
    list[i++](next);
  };
  next();
}

// Tap the items in the right order.
function orderGame(api, cfg, done) {
  const s = api.stage; s.innerHTML = "";
  api.say(cfg.prompt, "think");
  const track = h("div", { class: "order-track" });
  cfg.items.forEach((it, i) => track.append(h("div", { class: "slot", "data-n": i + 1 }, h("span", { class: "slot-n" }, i + 1))));
  const pool = h("div", { class: "pool" });
  let next = 0;
  shuffle(cfg.items.map((it, i) => ({ ...it, i }))).forEach(it => {
    const b = h("button", {
      class: "chip" + (cfg.mono ? " mono" : ""), type: "button",
      onclick: () => {
        if (!api.alive || b.disabled) return;
        if (it.i === next) {
          b.disabled = true; b.classList.add("gone");
          const slot = track.children[next];
          slot.innerHTML = "";
          slot.append(h("div", { class: "placed" },
            h("b", { class: cfg.mono ? "mono" : "" }, it.icon ? it.icon + " " : "", it.label),
            it.desc ? h("small", {}, it.desc) : null));
          slot.classList.add("filled");
          next++;
          if (next === cfg.items.length) {
            api.good(cfg.doneSay || "Perfect order!");
            if (cfg.after) s.append(h("div", { class: "loop-done pop" }, cfg.after));
            s.append(h("div", { class: "quiz-next" }, h("button", { class: "btn btn-go", type: "button", onclick: done }, "Continue →")));
          } else api.good(it.desc ? `${it.label}: ${it.desc} What comes next?` : "What comes next?");
        } else {
          b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake");
          api.bad(next === 0 ? `"${it.label}" is not the first step. What starts everything?` :
            `Not yet! "${it.label}" comes later. What comes right after "${cfg.items[next - 1].label}"?`);
        }
      }
    }, it.icon ? h("span", { class: "chip-ic" }, it.icon) : null, it.label);
    pool.append(b);
  });
  s.append(track, pool);
}

// Multiple-choice questions. Wrong answers cost a heart, but you can try again.
function quizRound(api, qs, done) {
  let i = 0;
  const s = api.stage;
  function show() {
    const q = qs[i]; s.innerHTML = "";
    QBank.seen(q);
    api.say(q.say || "Pick the best answer!", "think");
    const card = h("div", { class: "card quiz pop" },
      h("div", { class: "eyebrow" }, `Question ${i + 1} of ${qs.length}`),
      q.pic ? h("div", { class: "quiz-pic", html: q.pic }) : null,
      h("h3", { class: "quiz-q" }, q.q));
    const box = h("div", { class: "quiz-opts" });
    let locked = false;
    shuffle(q.options.map((t, k) => ({ t, k }))).forEach(o => {
      const b = h("button", {
        class: "opt" + (q.mono ? " mono" : ""), type: "button",
        onclick: () => {
          if (locked || !api.alive) return;
          if (o.k === 0) {
            locked = true; b.classList.add("right");
            [...box.children].forEach(x => (x.disabled = true));
            api.good(q.why || "");
            const nb = h("button", { class: "btn btn-go", type: "button", onclick: () => { i++; i < qs.length ? show() : done(); } },
              i + 1 < qs.length ? "Next question →" : "Continue →");
            card.append(h("div", { class: "quiz-next" }, nb));
            nb.focus({ preventScroll: true });
          } else {
            b.classList.add("wrong"); b.disabled = true;
            QBank.miss(q);
            api.bad(q.hint || "Not quite. Read it again and try another answer!");
          }
        }
      }, o.t);
      box.append(b);
    });
    card.append(box); s.append(card);
  }
  show();
}

// One item at a time on a conveyor belt; tap the right bin.
function binGame(api, cfg, done) {
  const s = api.stage; s.innerHTML = "";
  api.say(cfg.prompt, "think");
  const items = cfg.keepOrder ? cfg.items : shuffle(cfg.items);
  let i = 0, busy = false;
  const belt = h("div", { class: "belt" });
  const counter = h("div", { class: "belt-count" });
  const bins = h("div", { class: "bins" + (cfg.bins.length === 2 ? " two" : "") });
  cfg.bins.forEach(b => {
    const n = h("span", { class: "bin-n" }, "0");
    const el = h("button", { class: "bin", type: "button", onclick: () => pick(b.id, el, n) },
      h("span", { class: "bin-ic" }, b.icon || ""), h("b", {}, b.label), b.sub ? h("small", {}, b.sub) : null, n);
    bins.append(el);
  });
  if (cfg.aside) s.append(h("div", { class: "card aside", html: cfg.aside }));
  s.append(h("div", { class: "belt-row" }, counter, belt), bins);
  function showItem() {
    const it = items[i];
    counter.textContent = `${i + 1} / ${items.length}`;
    belt.innerHTML = "";
    belt.append(h("div", { class: "item card pop" }, it.icon ? h("div", { class: "item-ic" }, it.icon) : null, h("div", { class: "item-t" }, it.label)));
  }
  function pick(id, el, n) {
    if (busy || !api.alive) return;
    const it = items[i];
    if (it.bin === id) {
      busy = true;
      api.good(it.why || "");
      el.classList.add("gulp"); n.textContent = +n.textContent + 1;
      belt.firstChild.classList.add("fly");
      api.timeout(() => {
        el.classList.remove("gulp"); i++; busy = false;
        if (i >= items.length) {
          belt.innerHTML = ""; belt.append(h("div", { class: "item card pop" }, h("div", { class: "item-ic" }, "🎉"), h("div", { class: "item-t" }, cfg.doneSay || "All sorted!")));
          api.timeout(done, 1400);
        } else showItem();
      }, cfg.delay || 1300);
    } else {
      el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake");
      api.bad(it.hint || cfg.wrongSay || "Not that one. Read it again!");
    }
  }
  showItem();
}

// Lesson picture helper: pic("🐳", "→", "📦")
function pic(...parts) {
  return parts.map(p => ["→", "+", "=", "↔", "≠"].includes(p) ? `<span class="arrow">${p}</span>` :
    p.startsWith("<") ? p : `<span>${p}</span>`).join("");
}
function tag(t, c = "") { return `<span class="tag ${c}">${t}</span>`; }

/* ===================== Level 2: terminal ===================== */
function terminalGame(api, done) {
  const HOME = "/home/pip";
  const fs = {
    "/": { type: "dir", kids: ["home"] },
    "/home": { type: "dir", kids: ["pip"] },
    [HOME]: { type: "dir", kids: ["app", "notes.txt"] },
    [HOME + "/notes.txt"]: { type: "file", text: "Remember: be kind to servers." },
    [HOME + "/app"]: { type: "dir", kids: ["config.txt", "server.log", "run.sh"] },
    [HOME + "/app/config.txt"]: { type: "file", text: "port=8080\nmode=production\nowner=pip" },
    [HOME + "/app/server.log"]: { type: "file", text: "INFO  server started\nINFO  user logged in\nERROR database timeout\nINFO  user logged out\nERROR disk almost full" },
    [HOME + "/app/run.sh"]: { type: "file", text: 'echo "App is running!"', exec: false }
  };
  let cwd = HOME, m = 0;
  const missions = [
    { task: "Where am I? Show the folder you are in.", hint: "pwd", check: c => c === "pwd" },
    { task: "List the things in this folder.", hint: "ls", check: c => /^ls( -[la]+)?$/.test(c) },
    { task: "Walk into the folder called app.", hint: "cd app", check: () => cwd === HOME + "/app" },
    { task: "Make a new folder called logs.", hint: "mkdir logs", check: () => !!fs[HOME + "/app/logs"] },
    { task: "Show what is inside config.txt.", hint: "cat config.txt", check: c => /^cat (\.\/)?config\.txt$/.test(c) },
    { task: "Find the lines with ERROR in server.log.", hint: "grep ERROR server.log", check: c => /^grep "?ERROR"? (\.\/)?server\.log$/.test(c) },
    { task: "Give run.sh permission to run.", hint: "chmod +x run.sh", check: () => fs[HOME + "/app/run.sh"].exec },
    { task: "Now run it!", hint: "./run.sh", check: c => /^(\.\/run\.sh|bash run\.sh|sh run\.sh)$/.test(c) }
  ];
  const explain = {
    pwd: "<code>pwd</code> = print working directory. It shows where you are.",
    ls: "<code>ls</code> lists files and folders.",
    cd: "<code>cd</code> = change directory. It walks into a folder.",
    mkdir: "<code>mkdir</code> = make directory. A brand new folder!",
    cat: "<code>cat</code> prints what is inside a file.",
    grep: "<code>grep</code> finds lines that have a word. Super useful for logs!",
    chmod: "<code>chmod +x</code> adds the 'x' (execute) permission, so the file can run.",
    run: "<code>./</code> means 'the file right here'. You just ran a script!"
  };
  const s = api.stage; s.innerHTML = "";
  const list = h("ol", { class: "missions" });
  const out = h("div", { class: "term-out", role: "log" });
  const promptEl = h("span", { class: "term-prompt" });
  const input = h("input", { class: "term-in", id: "term-input", autocomplete: "off", autocapitalize: "off", autocorrect: "off", spellcheck: "false", "aria-label": "Type a command, then press Enter" });
  const form = h("form", { class: "term-line", onsubmit: e => { e.preventDefault(); run(input.value); input.value = ""; } }, promptEl, input);
  const term = h("div", { class: "terminal", onclick: () => input.focus({ preventScroll: true }) },
    h("div", { class: "term-bar" }, h("i"), h("i"), h("i"), h("span", {}, "pip@server — terminal")), out, form);
  const chips = h("div", { class: "cmd-chips" });
  s.append(h("div", { class: "term-game" },
    h("div", { class: "card" }, h("h4", {}, "Your missions"), list),
    h("div", {}, term, chips)));
  missions.forEach(x => list.append(h("li", {}, x.task)));

  function short(p) { return p === HOME ? "~" : p.startsWith(HOME + "/") ? "~" + p.slice(HOME.length) : p; }
  function resolve(p) {
    if (!p) return cwd;
    if (p === "~" || p.startsWith("~/")) p = HOME + p.slice(1);
    const parts = p.startsWith("/") ? [] : cwd.split("/").filter(Boolean);
    for (const seg of p.split("/")) { if (!seg || seg === ".") continue; if (seg === "..") parts.pop(); else parts.push(seg); }
    return "/" + parts.join("/");
  }
  function print(content, cls) { out.append(h("div", { class: "tl " + (cls || "") }, content)); out.scrollTop = out.scrollHeight; }
  function refresh() {
    promptEl.textContent = `pip@server:${short(cwd)}$`;
    [...list.children].forEach((li, k) => (li.className = k < m ? "ok" : k === m ? "now" : ""));
    chips.innerHTML = "";
    if (m < missions.length) {
      const pool = ["ls", "pwd", "cd app", "mkdir logs", "cat config.txt", "grep ERROR server.log", "chmod +x run.sh", "./run.sh", "cd ..", "cat notes.txt", "rm notes.txt"];
      const opts = shuffle([missions[m].hint, ...shuffle(pool.filter(p => p !== missions[m].hint)).slice(0, 2)]);
      chips.append(h("small", {}, "Need help? Tap a command to type it, then press Enter:"));
      opts.forEach(o => chips.append(h("button", { class: "chip mono", type: "button", onclick: () => { input.value = o; input.focus({ preventScroll: true }); Sfx.play("click"); } }, o)));
    }
  }
  function exec(cmd) {
    const parts = cmd.split(/\s+/), c = parts[0], args = parts.slice(1);
    const file = a => fs[resolve(a)];
    switch (c) {
      case "pwd": return { ok: true, out: cwd };
      case "ls": {
        const target = args.find(a => !a.startsWith("-"));
        const long = args.some(a => a.startsWith("-") && a.includes("l"));
        const n = file(target);
        if (!n) return { ok: false, out: `ls: cannot access '${target}': No such file or folder`, why: "That file or folder doesn't exist here." };
        if (n.type !== "dir") return { ok: true, out: target };
        const p = resolve(target);
        const frag = h("span");
        n.kids.forEach((k, idx) => {
          const kn = fs[(p === "/" ? "" : p) + "/" + k];
          const cls = kn.type === "dir" ? "dir" : kn.exec ? "exe" : "";
          if (long) frag.append((kn.type === "dir" ? "drwxr-xr-x" : kn.exec ? "-rwxr-xr-x" : "-rw-r--r--") + "  pip  ", h("span", { class: cls }, k), "\n");
          else frag.append(h("span", { class: cls }, k + (kn.type === "dir" ? "/" : "")), idx < n.kids.length - 1 ? "    " : "");
        });
        return { ok: true, out: frag };
      }
      case "cd": {
        const p = resolve(args[0] || "~");
        if (!fs[p]) return { ok: false, out: `cd: ${args[0]}: No such folder`, why: "There is no folder with that name here. Try <code>ls</code> to look around." };
        if (fs[p].type !== "dir") return { ok: false, out: `cd: ${args[0]}: Not a folder`, why: "You can only <code>cd</code> into folders, not files." };
        cwd = p; return { ok: true, out: "" };
      }
      case "mkdir": {
        if (!args[0]) return { ok: false, out: "mkdir: missing folder name", why: "Tell mkdir the name, like <code>mkdir logs</code>." };
        const p = resolve(args[0]);
        if (fs[p]) return { ok: false, out: `mkdir: '${args[0]}' already exists`, why: "That already exists!" };
        const parent = p.slice(0, p.lastIndexOf("/")) || "/";
        if (!fs[parent]) return { ok: false, out: "mkdir: parent folder missing", why: "The folder above it does not exist." };
        fs[p] = { type: "dir", kids: [] }; fs[parent].kids.push(p.slice(p.lastIndexOf("/") + 1));
        return { ok: true, out: "" };
      }
      case "cat": {
        const n = file(args[0]);
        if (!args[0]) return { ok: false, out: "cat: which file?", why: "Tell cat the file name, like <code>cat config.txt</code>." };
        if (!n) return { ok: false, out: `cat: ${args[0]}: No such file`, why: "That file is not in this folder. Are you in the right folder?" };
        if (n.type === "dir") return { ok: false, out: `cat: ${args[0]}: Is a folder`, why: "cat reads files, not folders." };
        return { ok: true, out: n.text };
      }
      case "grep": {
        const word = (args[0] || "").replace(/"/g, ""), n = file(args[1]);
        if (!word || !args[1]) return { ok: false, out: "usage: grep WORD FILE", why: "grep needs a word and a file: <code>grep ERROR server.log</code>." };
        if (!n || n.type !== "file") return { ok: false, out: `grep: ${args[1]}: No such file`, why: "That file is not here. Are you in the app folder?" };
        const frag = h("span");
        n.text.split("\n").filter(l => l.includes(word)).forEach(l => {
          const k = l.indexOf(word);
          frag.append(l.slice(0, k), h("mark", {}, word), l.slice(k + word.length), "\n");
        });
        return { ok: true, out: frag };
      }
      case "chmod": {
        const n = file(args[1]);
        if (args[0] !== "+x") return { ok: false, out: "chmod: try +x", why: "Use <code>chmod +x FILE</code> to make a file runnable." };
        if (!n || n.type !== "file") return { ok: false, out: `chmod: ${args[1]}: No such file`, why: "That file is not here." };
        n.exec = true; return { ok: true, out: "" };
      }
      case "./run.sh": case "bash": case "sh": {
        const target = c === "./run.sh" ? "run.sh" : args[0];
        const n = file(target);
        if (!n) return { ok: false, out: `${c}: No such file`, why: "That script is not here." };
        if (c === "./run.sh" && !n.exec) return { ok: false, out: "bash: ./run.sh: Permission denied", why: "Permission denied! The file is not allowed to run yet. Use <code>chmod +x</code> first." };
        return { ok: true, out: "App is running! 🎉", cls: "ok" };
      }
      case "echo": return { ok: true, out: args.join(" ").replace(/"/g, "") };
      case "whoami": return { ok: true, out: "pip" };
      case "help": return { ok: true, out: "Commands you can use: pwd, ls, cd, mkdir, cat, grep, chmod, ./file, echo, clear", help: true };
      case "clear": out.innerHTML = ""; return { ok: true, out: "", silent: true };
      case "rm": return { ok: false, out: "rm: Pip says no deleting today 🙂", why: "<code>rm</code> deletes files forever. Be very careful with it on real servers!" };
      case "sudo": return { ok: false, out: "sudo: you don't need super powers for this", why: "<code>sudo</code> runs a command as the boss (root) user. We don't need it here." };
      default: return { ok: false, out: `${c}: command not found`, why: "The computer doesn't know that command. Check the spelling!" };
    }
  }
  function run(raw) {
    if (!api.alive) return;
    const cmd = raw.trim().replace(/\s+/g, " ");
    if (!cmd) return;
    print(`${promptEl.textContent} ${cmd}`, "cmd");
    const r = exec(cmd);
    if (r.out !== "" && !r.silent) print(r.out, r.ok ? r.cls || "" : "err");
    if (m >= missions.length) return;
    if (!r.ok) { api.bad(r.why || "That didn't work. Try again!"); refresh(); return; }
    if (r.help || r.silent) { refresh(); return; }
    if (missions[m].check(cmd)) {
      const key = cmd.startsWith("./") || cmd.startsWith("bash") || cmd.startsWith("sh ") ? "run" : cmd.split(" ")[0];
      m++;
      if (m >= missions.length) {
        refresh();
        api.good("You did every mission! You can now talk to a Linux server. 🐧");
        chips.append(h("button", { class: "btn btn-go", type: "button", onclick: done }, "Continue →"));
      } else { api.good(explain[key] || ""); refresh(); }
    } else {
      api.say(`That worked! But it's not the mission. The mission is: <b>${esc(missions[m].task)}</b>`, "think");
    }
  }
  print("Welcome to Terminal Town! Type help to see commands.", "dim");
  refresh();
  api.say("This is a terminal. Type a command and press <b>Enter</b>. Do the missions on the list!", "normal");
}

/* ===================== Level 3: git ===================== */
function gitGame(api, done) {
  const st = { inited: false, changed: false, staged: [], commits: [], idea: false, head: "main", remote: 0, log: false };
  const info = {
    "git init": "<code>git init</code> starts a brand new repo.",
    "git add": "<code>git add</code> puts changes in the box, ready to save.",
    "git commit": "<code>git commit</code> saves a snapshot.",
    "git push": "<code>git push</code> sends your saves up to GitHub.",
    "git pull": "<code>git pull</code> downloads new saves from GitHub.",
    "git merge": "<code>git merge</code> joins one branch into another.",
    "git switch": "<code>git switch</code> moves you to another branch.",
    "git branch": "<code>git branch -d</code> deletes a branch. Yikes!",
    "git reset": "<code>git reset</code> moves back in history. Not what we need.",
    "git clone": "<code>git clone</code> copies a whole repo from GitHub.",
    "git log": "<code>git log</code> shows the history of saves.",
    "git status": "<code>git status</code> shows what changed."
  };
  const steps = [
    { say: "You made a new folder for your game. Tell Git to start watching it.", options: ["git init", "git push", "git merge", "git start"], fx: "init" },
    { say: "You changed <b>index.html</b>. Put it in the box so it's ready to save.", options: ["git add index.html", "git commit", "git pull", "git delete index.html"], fx: "stage" },
    { say: "Now take the photo! Save a snapshot with a message.", options: ['git commit -m "Add home page"', "git add", "git photo", "git push"], fx: "commitMain" },
    { say: "You want to try a wild new idea without breaking main. Make a branch called <b>idea</b> and move to it.", options: ["git switch -c idea", "git merge idea", "git init idea", 'git commit -m "idea"'], fx: "branch" },
    { say: "You wrote a jump button and ran <code>git add</code>. Save it on the idea branch.", options: ['git commit -m "Add jump button"', "git push", "git switch main", "git init"], fx: "commitIdea" },
    { say: "The idea works! First, go back to the main branch.", options: ["git switch main", "git branch -d main", "git pull", "git reset"], fx: "toMain" },
    { say: "Now bring the idea into main.", options: ["git merge idea", "git add idea", "git switch idea", "git clone idea"], fx: "merge" },
    { say: "Share your work so your team can see it on GitHub.", options: ["git push", "git pull", "git init", "git status"], fx: "push" },
    { say: "Your friend Sam pushed a fix to GitHub. Get it on your computer.", options: ["git pull", "git push", "git commit", "git clone main"], fx: "pull" },
    { say: "Last one! Show the history of all the saves.", options: ["git log", "git history", "git status", "git push"], fx: "log" }
  ];
  const fx = {
    init() { st.inited = true; st.changed = true; },
    stage() { st.staged = ["index.html"]; st.changed = false; },
    commitMain() { st.commits.push({ id: "a1f", b: "main", msg: "Add home page", p: [] }); st.staged = []; },
    branch() { st.idea = true; st.head = "idea"; },
    commitIdea() { st.commits.push({ id: "b7c", b: "idea", msg: "Add jump button", p: ["a1f"] }); },
    toMain() { st.head = "main"; },
    merge() { st.commits.push({ id: "c9d", b: "main", msg: "Merge idea", p: ["a1f", "b7c"] }); },
    push() { st.remote = st.commits.length; },
    pull() { st.commits.push({ id: "d2e", b: "main", msg: "Fix typo (Sam)", p: ["c9d"], friend: true }); st.remote = st.commits.length; },
    log() { st.log = true; }
  };
  const why = {
    init: "Git is now watching your folder. It's a repo!",
    stage: "index.html is in the box (we call it the staging area).",
    commitMain: "Snap! 📸 Your first commit. Git will remember it forever.",
    branch: "You're on a new branch. Main is safe!",
    commitIdea: "Saved on the idea branch. Main doesn't have it yet.",
    toMain: "You're back on main.",
    merge: "Merged! Main now has the jump button too.",
    push: "Pushed! Your commits are now on GitHub. ☁️",
    pull: "Pulled! You now have Sam's fix.",
    log: "That's your full history. Git is a time machine!"
  };
  let k = 0;
  const s = api.stage;
  function graph() {
    const X = i => 50 + i * 120, Y = { main: 50, idea: 125 };
    const idx = Object.fromEntries(st.commits.map((c, i) => [c.id, i]));
    const W = Math.max(360, X(st.commits.length) + 60), H = 180;
    let svg = "";
    if (!st.commits.length) svg += `<text x="20" y="90" class="g-text">No commits yet. Your history is empty.</text>`;
    for (const c of st.commits) for (const p of c.p) {
      const a = st.commits[idx[p]], x1 = X(idx[p]), y1 = Y[a.b], x2 = X(idx[c.id]), y2 = Y[c.b];
      svg += `<path d="M${x1} ${y1} C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}" stroke="${c.b === "idea" || a.b === "idea" ? "#ff7a6b" : "#8a6cff"}" stroke-width="6" fill="none" stroke-linecap="round"/>`;
    }
    st.commits.forEach((c, i) => {
      const fill = c.friend ? "#ffd447" : c.b === "idea" ? "#ffa3d4" : "#3fd6a8";
      svg += `<circle cx="${X(i)}" cy="${Y[c.b]}" r="17" fill="${fill}" stroke="#1f2547" stroke-width="3"/>
        <text x="${X(i)}" y="${Y[c.b] + 4}" text-anchor="middle" class="g-id">${c.id}</text>
        <text x="${X(i)}" y="${Y[c.b] + (c.b === "idea" ? 38 : -26)}" text-anchor="middle" class="g-text">${esc(c.msg)}</text>`;
    });
    const tip = b => { let t = -1; st.commits.forEach((c, i) => { if (c.b === b) t = i; }); return t; };
    const label = (b, i, y) => {
      if (i < 0) return "";
      const isHead = st.head === b, txt = (isHead ? "HEAD → " : "") + b, w = txt.length * 7.5 + 16;
      return `<rect x="${X(i) + 24}" y="${y - 12}" width="${w}" height="24" rx="10" fill="${isHead ? "#ffd447" : "#fff"}" stroke="#1f2547" stroke-width="2.5"/>
        <text x="${X(i) + 32}" y="${y + 5}" class="g-label">${txt}</text>`;
    };
    svg += label("main", tip("main"), Y.main);
    if (st.idea) svg += label("idea", tip("idea") >= 0 ? tip("idea") : idx["a1f"], Y.idea);
    return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Commit history graph">${svg}</svg>`;
  }
  function render(flash) {
    s.innerHTML = "";
    const zones = h("div", { class: "zones" },
      h("div", { class: "zone" + (flash === "folder" ? " flash" : "") }, h("h4", {}, "📁 Your folder"),
        h("p", { html: st.inited ? `my-game/ <small>(Git is watching 👀)</small><br>index.html${st.changed ? '<span class="badge">changed</span>' : ""}` : "my-game/<br><small>Git is not watching yet</small>" })),
      h("div", { class: "zone" + (flash === "box" ? " flash" : "") }, h("h4", {}, "📦 The box (staging)"),
        h("p", {}, st.staged.length ? st.staged.join(", ") : "empty")),
      h("div", { class: "zone" + (flash === "cloud" ? " flash" : "") }, h("h4", {}, "☁️ GitHub"),
        h("p", {}, st.remote ? `${st.remote} commit${st.remote > 1 ? "s" : ""} shared` : "nothing shared yet")));
    const repo = h("div", { class: "repo" }, zones, h("div", { class: "graph-wrap", html: graph() }));
    if (st.log) repo.append(h("div", { class: "gitlog", html: st.commits.slice().reverse().map(c => `<b>${c.id}</b> ${esc(c.msg)}${c === st.commits[st.commits.length - 1] ? "  (HEAD → main)" : ""}`).join("\n") }));
    s.append(repo);
    if (k < steps.length) {
      const step = steps[k];
      api.say(step.say, "think");
      const box = h("div", { class: "cmd-opts" });
      let locked = false;
      shuffle(step.options.map((t, j) => ({ t, j }))).forEach(o => {
        const b = h("button", { class: "chip mono", type: "button", onclick: () => {
          if (locked || !api.alive) return;
          if (o.j === 0) {
            locked = true; b.classList.add("pop");
            fx[step.fx](); k++;
            const fl = { init: "folder", stage: "box", push: "cloud", pull: "cloud" }[step.fx];
            api.good(why[step.fx]);
            api.timeout(() => render(fl), 300);
          } else {
            b.classList.add("shake"); b.disabled = true;
            const key = o.t.split(" ").slice(0, 2).join(" ");
            api.bad(info[key] ? `Not quite. ${info[key]}` : `<code>${esc(o.t)}</code> is not a real Git command!`);
          }
        } }, o.t);
        box.append(b);
      });
      s.append(box);
    } else {
      api.say(why.log + " You used 9 Git commands like a pro!", "happy");
      s.append(h("div", { class: "quiz-next" }, h("button", { class: "btn btn-go", type: "button", onclick: done }, "Continue →")));
    }
  }
  render();
}

/* ===================== Level 5: pipeline runs ===================== */
function pipelineRuns(api, done) {
  const ST = [["📤", "Push"], ["🔨", "Build"], ["🧪", "Test"], ["🛡️", "Scan"], ["🎭", "Staging"], ["🚀", "Production"]];
  const RUNS = [
    { intro: "Ana pushed new code. The pipeline starts by itself. Watch!", trigger: "Ana pushed 'new login page'", fail: 2,
      log: "✖ Test: 3 tests failed — 'login button does nothing'",
      q: "The Test step turned red! What should the pipeline do?",
      options: ["Stop right here and tell the team", "Skip the tests and ship it anyway", "Delete the broken tests"],
      why: "A red step stops the pipeline. Broken code never reaches users.", wrong: "No way! Then users would get a broken login.", next: "Ana fixed it. Push again →" },
    { intro: "Ana fixed the login and pushed again.", trigger: "Ana pushed 'fix login button'", fail: 3,
      log: "✖ Scan: found a password written inside the code!",
      q: "The security scan found a password in the code! What now?",
      options: ["Stop, remove it, and keep it in a secret store", "Ship it. Nobody reads code anyway", "Turn off the security scan"],
      why: "Passwords never go in code. Keep them in a secret store.", wrong: "Dangerous! Bots search code for passwords all day.", next: "Fixed! Push again →" },
    { intro: "Third try. Fingers crossed! 🤞", trigger: "Ana pushed 'move password to secret store'", fail: -1 }
  ];
  let r = 0;
  const s = api.stage; s.innerHTML = "";
  const runNo = h("span", { class: "round-tag" });
  const pipe = h("div", { class: "pipe" });
  const els = ST.map(([i, t]) => { const e = h("div", { class: "pstage" }, h("span", { class: "pi" }, i), t); pipe.append(e); return e; });
  const log = h("div", { class: "plog", role: "log" });
  const ask = h("div", { class: "pask" });
  s.append(h("div", { class: "card" }, h("div", { class: "pipe-head" }, h("b", {}, "🤖 CI/CD pipeline"), runNo), pipe, log), ask);
  const line = (t, c) => { log.append(h("div", { class: c || "" }, t)); log.scrollTop = log.scrollHeight; };
  function run() {
    const R = RUNS[r];
    els.forEach(e => (e.className = "pstage"));
    log.innerHTML = ""; ask.innerHTML = "";
    runNo.textContent = `Run #${r + 1}`;
    api.say(R.intro, "normal");
    line(`▶ Started by a push: ${R.trigger}`);
    let k = 0;
    const step = () => {
      const e = els[k]; e.classList.add("running");
      api.timeout(() => {
        e.classList.remove("running");
        if (k === R.fail) {
          e.classList.add("fail"); Sfx.play("bad"); line(R.log, "e");
          line("■ Pipeline stopped.", "e");
          api.say("Uh oh, a red step! 🔴", "sad");
          question(R);
        } else {
          e.classList.add("pass"); line(`✔ ${ST[k][1]} passed`);
          k++;
          if (k < ST.length) step(); else finished();
        }
      }, 650);
    };
    step();
  }
  function question(R) {
    const card = h("div", { class: "card quiz pop" }, h("h3", { class: "quiz-q" }, R.q));
    const box = h("div", { class: "quiz-opts" });
    let locked = false;
    shuffle(R.options.map((t, k) => ({ t, k }))).forEach(o => {
      const b = h("button", { class: "opt", type: "button", onclick: () => {
        if (locked || !api.alive) return;
        if (o.k === 0) {
          locked = true; [...box.children].forEach(x => (x.disabled = true)); b.classList.add("right");
          api.good(R.why);
          card.append(h("div", { class: "quiz-next" }, h("button", { class: "btn btn-go", type: "button", onclick: () => { r++; run(); } }, R.next)));
        } else { b.classList.add("wrong"); b.disabled = true; api.bad(R.wrong); }
      } }, o.t);
      box.append(b);
    });
    card.append(box); ask.append(card);
  }
  function finished() {
    Sfx.play("win"); line("🎉 Shipped to real users!", "ok");
    api.say("All green! The robot built, tested, scanned and shipped it by itself. No hands needed. That's CI/CD!", "happy");
    ask.append(h("div", { class: "quiz-next" }, h("button", { class: "btn btn-go", type: "button", onclick: done }, "Continue →")));
  }
  run();
}

/* ===================== Level 7: Kubernetes pod patrol ===================== */
function podPatrol(api, done) {
  const PER = 20, MAX = 8;
  const traffic = [20, 20, 30, 30, 40, 50, 60, 60, 60, 50, 40, 40, 30, 30, 40, 60, 80, 100, 100, 100, 90, 80, 60, 40, 40, 40, 50, 70, 90, 110, 120, 120, 120, 110, 100, 80, 70, 60, 60, 80, 100, 120, 140, 140, 120];
  const T = traffic.length;
  let t = 0, desired = 1, pid = 0, happy = 0, waste = 0, auto = false, timer = null;
  let pods = [{ id: ++pid, st: "run", t: 0 }];
  const s = api.stage; s.innerHTML = "";

  // intro card
  api.say("You are the boss of a Kubernetes cluster. Keep enough pods running for all the users!", "normal");
  s.append(h("div", { class: "card quiz pop" },
    h("h3", { class: "quiz-q" }, "How to play"),
    h("ul", { class: "recap" },
      h("li", {}, "Each pod can serve 20 users."),
      h("li", {}, "Use + and − to set how many pods you want (replicas)."),
      h("li", {}, "Too few pods = angry users 😠. Too many = wasted money 💸."),
      h("li", {}, "Pods sometimes crash! Watch what Kubernetes does…")),
    h("div", { class: "quiz-next" }, h("button", { class: "btn btn-go", type: "button", onclick: start }, "Start! ▶"))));

  let ui;
  function start() {
    s.innerHTML = "";
    ui = {
      time: h("i"), users: h("b"), cap: h("b"), happy: h("b"), waste: h("b"),
      crowd: h("div", { class: "crowd" }), n1: h("div", { class: "podgrid" }), n2: h("div", { class: "podgrid" }),
      rep: h("span", { class: "rep" }), autoBtn: h("button", { class: "btn btn-small", type: "button", hidden: true, onclick: toggleAuto }, "🤖 Turn on autoscaler")
    };
    ui.capStat = h("div", { class: "stat" }, ui.cap, h("small", {}, "Can serve"));
    s.append(
      h("div", { class: "k8s-stats" },
        h("div", { class: "stat" }, ui.users, h("small", {}, "Users now")), ui.capStat,
        h("div", { class: "stat" }, ui.happy, h("small", {}, "Happy users")),
        h("div", { class: "stat" }, ui.waste, h("small", {}, "Money wasted"))),
      h("div", { class: "timebar", "aria-hidden": "true" }, ui.time),
      ui.crowd,
      h("div", { class: "knodes" },
        h("div", { class: "knode" }, h("h4", {}, "🖥️ Node 1"), ui.n1),
        h("div", { class: "knode" }, h("h4", {}, "🖥️ Node 2"), ui.n2)),
      h("div", { class: "k-controls" },
        h("button", { class: "btn btn-coral", type: "button", "aria-label": "Fewer pods", onclick: () => setDesired(desired - 1) }, "− Pod"),
        ui.rep,
        h("button", { class: "btn btn-go", type: "button", "aria-label": "More pods", onclick: () => setDesired(desired + 1) }, "+ Pod"),
        ui.autoBtn));
    draw();
    api.say("Go! Users are coming. Add pods when the crowd grows. 👀", "normal");
    timer = api.interval(tick, 1000);
  }
  function setDesired(n) {
    if (auto) { api.say("The autoscaler is in charge now. Turn it off to drive by hand.", "think"); return; }
    desired = Math.max(1, Math.min(MAX, n)); Sfx.play("click"); reconcile(); draw();
  }
  function toggleAuto() {
    auto = !auto;
    ui.autoBtn.classList.toggle("on", auto);
    ui.autoBtn.textContent = auto ? "🤖 Autoscaler ON" : "🤖 Turn on autoscaler";
    api.say(auto ? "The autoscaler (HPA) now watches the users and picks the number of pods for you!" : "You're driving again.", "happy");
  }
  function reconcile() {
    // Kubernetes: make the real state match the desired state
    const alive = pods.filter(p => p.st !== "dead");
    while (alive.length < desired) { const p = { id: ++pid, st: "start", t: 0 }; pods.push(p); alive.push(p); }
    while (alive.length > desired) {
      const p = alive.find(x => x.st === "start") || alive[alive.length - 1];
      alive.splice(alive.indexOf(p), 1); pods.splice(pods.indexOf(p), 1);
    }
  }
  function tick() {
    const users = traffic[t];
    if (auto) desired = Math.min(MAX, Math.ceil(users / PER) + 1);
    let crashed = false;
    for (const p of pods) if (p.st === "run" && Math.random() < 0.045) { p.st = "dead"; p.t = 0; crashed = true; }
    pods = pods.filter(p => !(p.st === "dead" && p.t++ >= 1));
    reconcile();
    for (const p of pods) if (p.st === "start") { if (p.t >= 2) p.st = "run"; else p.t++; }
    const running = pods.filter(p => p.st === "run").length;
    const cap = running * PER;
    happy += Math.min(1, cap / users);
    if (running - Math.ceil(users / PER) >= 2) waste++;
    if (crashed) api.say("💥 A pod crashed! Look: Kubernetes starts a new one by itself. That's <b>self-healing</b>.", "think");
    else if (cap < users && !auto) api.say(`Not enough pods! ${users} users, but you can only serve ${cap}. Add pods!`, "sad");
    else if (t === 26) { ui.autoBtn.hidden = false; api.say("New power unlocked: the <b>autoscaler</b>! It adds and removes pods for you. Try it!", "happy"); Sfx.play("pop"); }
    t++;
    draw(users, cap);
    if (t >= T) finish();
  }
  function draw(users = traffic[Math.min(t, T - 1)], cap) {
    const running = pods.filter(p => p.st === "run").length;
    cap = cap ?? running * PER;
    ui.time.style.width = (t / T * 100) + "%";
    ui.users.textContent = users;
    ui.cap.textContent = cap;
    ui.capStat.className = "stat " + (cap >= users ? "good" : "bad");
    ui.happy.textContent = t ? Math.round(happy / t * 100) + "%" : "100%";
    ui.waste.textContent = "💸 " + waste;
    ui.rep.innerHTML = `replicas: <code>${desired}</code>`;
    const icons = Math.round(users / 10), ok = Math.min(icons, Math.round(cap / 10));
    ui.crowd.innerHTML = "🙂".repeat(ok) + "😠".repeat(icons - ok) + `<small>each face = 10 users</small>`;
    ui.n1.innerHTML = ""; ui.n2.innerHTML = "";
    pods.forEach((p, i) => (i < 4 ? ui.n1 : ui.n2).append(h("div", { class: "pod " + p.st, title: p.st === "run" ? "Running pod" : p.st === "start" ? "Starting pod" : "Crashed pod" }, p.st === "run" ? "🐳" : p.st === "start" ? "⏳" : "💀")));
  }
  function finish() {
    clearInterval(timer);
    const pct = Math.round(happy / T * 100);
    const stars = pct >= 88 && waste <= 12 ? 3 : pct >= 72 ? 2 : 1;
    api.capStars(stars);
    Sfx.play(stars === 3 ? "win" : "pop");
    api.say(stars === 3 ? "Amazing! Happy users and almost no waste. You're a cluster captain! ⚓" :
      stars === 2 ? "Good job! A few users waited. Watch the crowd and add pods sooner." :
      "Phew, that was hard! Tip: add pods before the crowd gets big, or use the autoscaler.", stars > 1 ? "happy" : "think");
    s.append(h("div", { class: "card quiz pop", style: "margin-top:16px" },
      h("h3", { class: "quiz-q" }, `Shift over! Happy users: ${pct}% · Money wasted: ${waste}`),
      h("div", { class: "big-stars" }, [1, 2, 3].map(n => h("span", { class: n <= stars ? "" : "off" }, "★"))),
      h("div", { class: "quiz-next" }, h("button", { class: "btn btn-go", type: "button", onclick: done }, "Continue →"))));
  }
}

/* ===================== Level 8: Infrastructure as Code ===================== */
function iacGame(api, done) {
  const SIZES = ["small", "medium", "large"], REG = ["us-east", "eu-west", "asia-south"], PORTS = [22, 80, 443];
  const REGNAME = { "us-east": "USA 🇺🇸", "eu-west": "Europe 🇪🇺", "asia-south": "India 🇮🇳" };
  const PORTNAME = { 22: "SSH (admin login)", 80: "HTTP (plain web)", 443: "HTTPS (safe web)" };
  const ORDERS = [
    { who: "🧁 Cupcake Shop", text: "Hi! We need 2 small servers in the USA. No database please. Open the normal web port (HTTP).", want: { count: 2, size: "small", region: "us-east", db: false, port: 80 } },
    { who: "🎮 Game Studio", text: "We're growing! 4 large servers in Europe, with a database, and use the safe web port (HTTPS).", want: { count: 4, size: "large", region: "eu-west", db: true, port: 443 } },
    { who: "🏥 Clinic App", text: "Our team in India needs 1 medium server and a database. Admins must log in from far away (SSH).", want: { count: 1, size: "medium", region: "asia-south", db: true, port: 22 } }
  ];
  const cfg = { count: 1, size: "small", region: "us-east", db: false, port: 22 };
  let o = 0, busy = false;
  const s = api.stage;
  const cycle = (arr, v) => arr[(arr.indexOf(v) + 1) % arr.length];
  function render() {
    s.innerHTML = "";
    const O = ORDERS[o];
    const tog = (label, fn, extra = "") => h("button", { class: "tog " + extra, type: "button", onclick: () => { fn(); Sfx.play("click"); render(); } }, label);
    const code = h("div", { class: "hcl", "aria-label": "Infrastructure code. Tap the yellow values to change them." },
      h("span", { class: "cm" }, "# main.tf  (tap the yellow values)\n"),
      h("span", { class: "kw" }, "resource "), h("span", { class: "nm" }, '"server" "web"'), " {\n",
      "  count  = ", tog("−", () => (cfg.count = Math.max(1, cfg.count - 1)), "step"), " ", h("b", {}, String(cfg.count)), " ", tog("+", () => (cfg.count = Math.min(5, cfg.count + 1)), "step"), "\n",
      "  size   = ", tog(`"${cfg.size}"`, () => (cfg.size = cycle(SIZES, cfg.size))), "\n",
      "  region = ", tog(`"${cfg.region}"`, () => (cfg.region = cycle(REG, cfg.region))), "\n}\n",
      h("span", { class: "kw" }, "resource "), h("span", { class: "nm" }, '"database" "main"'), " {\n",
      "  enabled = ", tog(String(cfg.db), () => (cfg.db = !cfg.db)), "\n}\n",
      h("span", { class: "kw" }, "resource "), h("span", { class: "nm" }, '"firewall" "door"'), " {\n",
      "  open_port = ", tog(String(cfg.port), () => (cfg.port = cycle(PORTS, cfg.port))), "\n}");
    const big = { small: 1.6, medium: 2.2, large: 2.9 }[cfg.size];
    const servers = h("div", { class: "servers" });
    for (let i = 0; i < cfg.count; i++) servers.append(h("div", { class: "srv" }, h("span", { style: `font-size:${big}rem` }, "🖥️"), cfg.size));
    const preview = h("div", { class: "preview" },
      h("h4", {}, "👀 Plan preview", h("span", { class: "region" }, "📍 " + REGNAME[cfg.region])),
      servers,
      h("div", { class: "infra-row" },
        h("span", { class: "infra" + (cfg.db ? "" : " off") }, "🗄️ Database"),
        h("span", { class: "infra" }, `🚪 Port ${cfg.port} · ${PORTNAME[cfg.port]}`)));
    s.append(h("div", { class: "card order-card pop", style: "margin-bottom:16px" },
      h("div", { class: "eyebrow" }, `Order ${o + 1} of ${ORDERS.length} · ${O.who}`),
      h("p", { class: "quote" }, `“${O.text}”`)));
    s.append(h("div", { class: "iac" }, h("div", {}, code), h("div", {}, preview,
      h("div", { class: "iac-actions" }, h("button", { class: "btn btn-go", type: "button", onclick: apply }, "▶ terraform apply")))));
  }
  function apply() {
    if (!api.alive || busy) return;
    const w = ORDERS[o].want, diffs = [];
    if (cfg.count !== w.count) diffs.push(`The order wants ${w.count} server${w.count > 1 ? "s" : ""}, but your file says ${cfg.count}.`);
    if (cfg.size !== w.size) diffs.push(`The servers should be ${w.size}, not ${cfg.size}.`);
    if (cfg.region !== w.region) diffs.push(`The order says ${REGNAME[w.region]}, but your file says "${cfg.region}".`);
    if (cfg.db !== w.db) diffs.push(w.db ? "They need a database! Set enabled = true." : "They said no database. Set enabled = false.");
    if (cfg.port !== w.port) diffs.push(`Wrong door! They need ${PORTNAME[w.port]}, which is port ${w.port}.`);
    if (diffs.length) { api.bad("Apply failed the check. " + diffs[0]); return; }
    o++;
    if (o >= ORDERS.length) {
      busy = true;
      api.good("All 3 customers got exactly what they ordered. And the file can build it again any time!");
      s.querySelector(".iac-actions").innerHTML = "";
      s.querySelector(".iac-actions").append(h("button", { class: "btn btn-go", type: "button", onclick: done }, "Continue →"));
    } else {
      busy = true;
      api.good(`Apply complete! ${cfg.count} server${cfg.count > 1 ? "s" : ""} built in seconds. Next customer!`);
      api.timeout(() => { busy = false; render(); }, 1500);
    }
  }
  api.say("Read the order. Change the code (tap the yellow values) so it builds exactly what they asked for. Then apply!", "think");
  render();
}

/* ===================== Level 10: monitoring charts ===================== */
function spark(label, data, { max = 100, unit = "%", warn, mark, color = "#8a6cff" } = {}) {
  const W = 200, H = 56, n = data.length;
  const pts = data.map((v, i) => [(i * W / (n - 1)).toFixed(1), (H - 3 - Math.min(v, max) / max * (H - 6)).toFixed(1)]);
  const line = pts.map(p => p.join(",")).join(" ");
  const last = data[n - 1], hot = warn != null && last >= warn;
  const c = hot ? "#e5484d" : color;
  let extra = "";
  if (warn != null) { const y = (H - 3 - warn / max * (H - 6)).toFixed(1); extra += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="#e5484d" stroke-dasharray="4 4" stroke-width="1.5"/>`; }
  if (mark != null) { const x = (mark * W / (n - 1)).toFixed(1); extra += `<line x1="${x}" x2="${x}" y1="0" y2="${H}" stroke="#1f2547" stroke-dasharray="3 3" stroke-width="2"/>`; }
  return `<div class="metric ${hot ? "hot" : ""}"><div class="metric-top"><span>${label}</span><b>${last}${unit}</b></div>
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${extra}
    <polygon points="0,${H} ${line} ${W},${H}" fill="${c}" opacity=".15"/>
    <polyline points="${line}" fill="none" stroke="${c}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>
    ${mark != null ? `<div class="ev">┆ dashed line = new version deployed</div>` : ""}</div>`;
}
function dashboard(metrics, logs) {
  return `<div class="dash">${metrics.join("")}<div class="logs">${logs.map(l => `<div class="${l.startsWith("ERROR") ? "e" : l.startsWith("WARN") ? "w" : ""}">${esc(l)}</div>`).join("")}</div></div>`;
}

/* ===================== Level 11: security scan ===================== */
function secretHunt(api, files, done, kind = "security problem") {
  let f = 0;
  const s = api.stage;
  function show() {
    const file = files[f]; s.innerHTML = "";
    const bad = file.lines.filter(l => l.bad).length;
    api.say(`Scan <b>${esc(file.name)}</b>. Tap every line that is a ${kind} (🚩). There ${bad === 1 ? "is 1 problem" : `are ${bad} problems`} hiding here.`, "think");
    const flagged = new Set();
    let checked = false;
    const code = h("div", { class: "card code pop" }, h("div", { class: "code-head" }, h("span", {}, "📄 " + file.name), h("span", {}, `${f + 1} / ${files.length}`)));
    const rows = file.lines.map((ln, k) => {
      const fl = h("span", { class: "fl" });
      const row = h("button", { class: "code-line", type: "button", "aria-pressed": "false", onclick: () => {
        if (checked || !api.alive) return;
        if (flagged.has(k)) { flagged.delete(k); row.classList.remove("flag"); fl.textContent = ""; row.setAttribute("aria-pressed", "false"); }
        else { flagged.add(k); row.classList.add("flag"); fl.textContent = "🚩"; row.setAttribute("aria-pressed", "true"); }
        Sfx.play("click"); status.textContent = `${flagged.size} line${flagged.size === 1 ? "" : "s"} flagged`;
      } }, h("span", { class: "ln" }, k + 1), h("code", {}, ln.code), fl);
      code.append(row);
      return row;
    });
    const status = h("p", {}, "0 lines flagged");
    const btn = h("button", { class: "btn btn-go", type: "button", onclick: check }, "Done scanning ✔");
    const actions = h("div", { class: "sec-actions" }, status, btn);
    s.append(code, actions);
    function check() {
      if (checked || !api.alive) return;
      checked = true;
      let missed = 0, oops = 0;
      file.lines.forEach((ln, k) => {
        const isF = flagged.has(k);
        let cls = null, msg = null;
        if (ln.bad && isF) { cls = "found"; msg = "✅ Found it! " + ln.why; }
        else if (ln.bad && !isF) { cls = "missed"; msg = "⚠️ Missed: " + ln.why; missed++; }
        else if (!ln.bad && isF) { cls = "oops"; msg = "🙃 This line is fine. " + (ln.why || ""); oops++; }
        if (cls) { rows[k].classList.remove("flag"); rows[k].classList.add(cls); rows[k].after(h("div", { class: "note " + cls }, msg)); }
      });
      const errs = missed + oops;
      if (errs) api.bad(`You missed ${missed} and flagged ${oops} safe line${oops === 1 ? "" : "s"}. Read the notes in the code.`, errs);
      else api.good(kind === "security problem" ? "You found every problem! Hackers hate you now. 😎" : "You found every problem! Sharp eyes! 🦅");
      if (!api.alive) return;
      actions.innerHTML = "";
      actions.append(h("p", {}, errs ? "Read the notes, then go on." : "Perfect scan!"),
        h("button", { class: "btn btn-go", type: "button", onclick: () => { f++; f < files.length ? show() : done(); } }, f + 1 < files.length ? "Next file →" : "Continue →"));
    }
  }
  show();
}

/* ===================== Level 12: boss fight ===================== */
function monsterSVG() {
  return `<svg viewBox="0 0 160 150" aria-hidden="true">
  <path d="M30 40 L18 8 L52 30Z" fill="#ffd447" stroke="#1f2547" stroke-width="4" stroke-linejoin="round"/>
  <path d="M130 40 L142 8 L108 30Z" fill="#ffd447" stroke="#1f2547" stroke-width="4" stroke-linejoin="round"/>
  <path d="M20 90 Q14 30 80 26 Q146 30 140 90 Q144 140 120 132 Q110 146 96 134 Q80 148 64 134 Q50 146 40 132 Q16 140 20 90Z" fill="#9b5de5" stroke="#1f2547" stroke-width="4"/>
  <ellipse cx="58" cy="72" rx="15" ry="17" fill="#fff" stroke="#1f2547" stroke-width="3"/><ellipse cx="102" cy="72" rx="15" ry="17" fill="#fff" stroke="#1f2547" stroke-width="3"/>
  <circle cx="62" cy="76" r="7" fill="#1f2547"/><circle cx="98" cy="76" r="7" fill="#1f2547"/>
  <path d="M42 52 L72 62" stroke="#1f2547" stroke-width="5" stroke-linecap="round"/><path d="M118 52 L88 62" stroke="#1f2547" stroke-width="5" stroke-linecap="round"/>
  <path d="M52 104 Q80 92 108 104 L100 114 L92 104 L84 114 L76 104 L68 114 L60 104Z" fill="#fff" stroke="#1f2547" stroke-width="3" stroke-linejoin="round"/>
  <text x="80" y="22" text-anchor="middle" font-size="16">🔥</text></svg>`;
}
function bossFight(api, qs, done, opts = {}) {
  const HP = 7, TIME = 15000, NAME = opts.name || "Chaos Monster";
  let hp = HP, i = 0, timer = null;
  const order = shuffle(qs);
  const s = api.stage; s.innerHTML = "";
  const mon = h("div", { class: "monster", html: monsterSVG(), style: opts.hue ? `filter:hue-rotate(${opts.hue}deg)` : null });
  const hpFill = h("i", { style: "width:100%" });
  const hpText = h("b", {}, `${NAME} ${HP}/${HP}`);
  const area = h("div");
  s.append(h("div", { class: "boss" }, mon, h("div", { class: "hp" }, hpText, h("div", { class: "hpbar" }, hpFill))), area);
  function show() {
    if (!api.alive) return;
    if (i >= order.length) { // ran out of questions: still won if alive
      return victory();
    }
    const q = order[i];
    QBank.seen(q);
    area.innerHTML = "";
    api.say("Quick! Answer before the timer runs out! ⏱️", "think");
    const bar = h("i");
    const card = h("div", { class: "card quiz pop" },
      h("div", { class: "eyebrow" }, `Attack ${i + 1}`), h("div", { class: "qtimer" }, bar), h("h3", { class: "quiz-q" }, q.q));
    const box = h("div", { class: "quiz-opts" });
    let locked = false;
    const answer = ok => {
      if (locked || !api.alive) return; locked = true; clearTimeout(timer);
      bar.style.transition = "none"; [...box.children].forEach(x => (x.disabled = true));
      if (ok) {
        hp--; Sfx.play("hit");
        mon.classList.remove("hit"); void mon.offsetWidth; mon.classList.add("hit");
        hpFill.style.width = (hp / HP * 100) + "%"; hpText.textContent = `${NAME} ${hp}/${HP}`;
        api.good(q.why);
      } else { QBank.miss(q); api.bad(ok === null ? `Too slow! ${q.why}` : `Ouch! ${q.why}`); }
      i++;
      if (!api.alive) return;
      if (hp <= 0) api.timeout(victory, 1300);
      else card.append(h("div", { class: "quiz-next" }, h("button", { class: "btn btn-go", type: "button", onclick: show }, "Next attack ⚔️")));
    };
    shuffle(q.options.map((t, k) => ({ t, k }))).forEach(o => {
      const b = h("button", { class: "opt", type: "button", onclick: () => { if (!locked) { b.classList.add(o.k === 0 ? "right" : "wrong"); answer(o.k === 0); } } }, o.t);
      box.append(b);
    });
    card.append(box); area.append(card);
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transition = `width ${TIME}ms linear`; bar.style.width = "0%"; }));
    timer = api.timeout(() => answer(null), TIME);
  }
  function victory() {
    mon.classList.add("dead"); Sfx.play("win");
    api.say(opts.win || "You beat the Chaos Monster! Production is back up. Go back to sleep, hero. 😴", "happy");
    area.innerHTML = "";
    area.append(h("div", { class: "quiz-next", style: "justify-content:center" }, h("button", { class: "btn btn-go", type: "button", onclick: done }, "Claim victory 🏆")));
  }
  show();
}
