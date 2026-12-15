// Academy simulator tests: run with  node --test tests/
// Every mission's solution must complete every task in a fresh world (after its setup),
// and all missions must also work played in order in one shared world.
const { test } = require("node:test");
const assert = require("node:assert");
const { loadSim } = require("./load-sim.js");

const Sim = loadSim();
const missions = Sim.missions.map(m => m.id);

function play(w, m, afterSetup) {
  Sim.startMission(w, m.id);
  if (afterSetup) afterSetup(Sim.evaluate(w, m));
  const trace = [];
  for (const step of m.solution) {
    const r = Sim.runStep(w, step);
    trace.push(`> ${typeof step === "string" ? step : JSON.stringify(step).slice(0, 80)}`, ...(r.out || []).map(l => "  " + Sim.strip(l)));
    if (r.err) trace.push("  !! editor save failed");
  }
  Sim.tick(w, 1);
  return trace;
}
function assertDone(w, m, trace) {
  const res = Sim.evaluate(w, m);
  const missing = Array.from(m.tasks.filter(t => !res[t.id]), t => `${t.id}: ${t.text}`); // plain array (the sim runs in another VM realm)
  if (m.quiz && !res.quiz) missing.push("quiz: " + m.quiz.q);
  assert.deepStrictEqual(missing, [], `${m.id} has unfinished tasks:\n  ${missing.join("\n  ")}\n--- last output ---\n${trace.slice(-60).join("\n")}`);
}

test("every mission has a lesson (goal, sections, commands)", () => {
  for (const m of Sim.missions) {
    const L = Sim.lessons[m.id];
    assert.ok(L && L.goal && L.min > 0 && L.sections.length >= 2 && L.cmds.length >= 2, `${m.id} needs a lesson`);
  }
  assert.strictEqual(Object.keys(Sim.lessons).filter(k => !Sim.mission(k)).length, 0, "lessons for missions that don't exist");
});

test("every stage has stage notes (big picture, how it fits together, must remember)", () => {
  for (const st of Sim.stages) {
    const N = Sim.stageNotes[st.n];
    assert.ok(N && N.big && N.flow.length >= 3 && N.remember.length >= 3, `stage ${st.n} needs stage notes`);
  }
});

test("servers have dig, like real Ubuntu Server (s2-dns works even from web1)", () => {
  const w = Sim.newWorld(42);
  Sim.startMission(w, "s2-dns");
  Sim.runStep(w, "dnsctl add catshop.example A @ 203.0.113.10 --ttl 300");
  ["ssh root@web1", "yes", "kitten-rocket-42"].forEach(c => Sim.runStep(w, c)); // still logged in to web1 from stage 1
  const r = Sim.runStep(w, "dig @ns1.simdns.example catshop.example");
  assert.match((r.out || []).map(Sim.strip).join("\n"), /203\.0\.113\.10/);
  const old = Sim.newWorld(43); Sim.startMission(old, "s1-keys"); delete old.hosts.web1.pkgs.dnsutils;
  assert.ok(Sim.upgradeWorld(old).hosts.web1.pkgs.dnsutils, "old saves get dig on their servers");
});

test("there are missions for every stage 0-11", () => {
  for (let n = 0; n <= 11; n++) assert.ok(Sim.missions.some(m => m.stage === n), `stage ${n} has no missions`);
});

for (const id of missions) {
  test(`mission ${id}: solution completes every task in a fresh world`, () => {
    const w = Sim.newWorld(1234);
    const m = Sim.mission(id);
    assert.ok(m.tasks.length > 0 && m.hints.length > 0 && m.solution.length > 0, "mission needs tasks, hints and a solution");
    const trace = play(w, m, before => assert.ok(m.tasks.some(t => !before[t.id]), "some task should be unfinished right after setup"));
    assertDone(w, m, trace);
  });
}

// (all missions in order in one world: see the shared-world test with the stage reviews, further down)

test("same seed + same commands = same world (deterministic)", () => {
  const run = () => { const w = Sim.newWorld(7); for (const id of missions.slice(0, 6)) play(w, Sim.mission(id)); return JSON.stringify(w); };
  assert.strictEqual(run(), run());
});

test("the world survives a JSON round trip (save/load)", () => {
  const w = Sim.newWorld(5); play(w, Sim.mission(missions[0]));
  const w2 = JSON.parse(JSON.stringify(w));
  const r = Sim.exec(w2, "ls ~/incident");
  assert.match(Sim.strip(r.out.join("\n")), /app\.log/);
});

test("shell: pipes, redirects, &&/||, variables, loops, globs", () => {
  const w = Sim.newWorld(1);
  const out = c => Sim.strip(Sim.exec(w, c).out.join("\n"));
  assert.strictEqual(out("echo hi | wc -c"), "3");
  out("echo a > /tmp/t && echo b >> /tmp/t");
  assert.strictEqual(out("cat < /tmp/t"), "a\nb");
  assert.strictEqual(out("false || echo rescued"), "rescued");
  assert.strictEqual(out("true && false && echo no"), "");
  assert.strictEqual(out("export N=3 && echo $N ${N}x"), "3 3x");
  assert.strictEqual(out("for i in $(seq 1 3); do echo -n $i; done"), "123");
  assert.match(out("ls ~/catshop/*.json"), /package\.json/);
  assert.match(out("nope"), /command not found/);
  assert.strictEqual(Sim.exec(w, "clear").clear, true, "clear must tell the terminal to wipe the screen");
  assert.strictEqual(Sim.exec(w, "cd ~ && clear").clear, true);
  assert.strictEqual(Sim.complete(w, "journ").line, "journalctl ");
  assert.deepStrictEqual(Array.from(Sim.complete(w, "docker-").options), []);
});

test("parsers report errors the way the real tools do", () => {
  assert.strictEqual(Sim.parse.yaml("a:\n\tb: 1").ok, false);
  assert.strictEqual(Sim.parse.yaml("on:\n  push:\n    branches: [main]\n").value.on.push.branches[0], "main");
  assert.match(Sim.parse.nginx("server {\n  listen 80\n}").error, /not terminated by ";"|unexpected "}"/);
  assert.match(Sim.parse.nginx("server {\n  lissen 80;\n}").error, /unknown directive "lissen"/);
  assert.strictEqual(Sim.parse.hcl('resource "aws_instance" "web" {\n  count = 3\n  ami   = "ami-1"\n}\n').ok, true);
  assert.strictEqual(Sim.parse.hcl('resource "aws_instance" "web" {\n  count = \n}\n').ok, false);
  assert.match(Sim.parse.sshd("PermitRootLogon no\n").error, /Bad configuration option: PermitRootLogon/);
  assert.match(Sim.parse.dockerfile("FORM node:22\n").error, /unknown instruction: FORM/);
});

test("sshd: 'sshd' is an alias of the ssh service, and ignored duplicate settings are explained", () => {
  const w = Sim.newWorld(2); Sim.startMission(w, "s1-harden"); Sim.exec(w, "ssh root@web1");
  const out = c => Sim.strip(Sim.exec(w, c).out.join("\n"));
  Sim.exec(w, 'echo "PermitRootLogin no" >> /etc/ssh/sshd_config');
  const r = out("systemctl reload sshd");
  assert.doesNotMatch(r, /not found/);
  assert.match(r, /FIRST value/);
  assert.match(r, /PermitRootLogin no is ignored/);
  assert.match(out("systemctl status sshd"), /ssh\.service/);
});

test("network errors look real", () => {
  const w = Sim.newWorld(3);
  const out = c => Sim.strip(Sim.exec(w, c).out.join("\n"));
  assert.match(out("curl http://nowhere.example"), /Could not resolve host: nowhere\.example/);
  assert.match(out("curl localhost:3000"), /Couldn't connect to server/);
  Sim.startMission(w, "s1-keys");
  assert.match(out("curl -m 2 http://203.0.113.10:8080"), /Couldn't connect|Timeout/);
});

test("every mission has plain-English notes", () => {
  for (const m of Sim.missions) {
    const n = Sim.notes[m.id];
    assert.ok(n, `notes for ${m.id}`);
    assert.ok(n.tldr && n.points.length >= 3 && n.words.length >= 2, `notes for ${m.id} are complete`);
  }
});

test("every mission has a troubleshooting checklist and interview questions; the guide links real missions", () => {
  for (const m of Sim.missions) { const d = Sim.deep[m.id]; assert.ok(d && d.check.length >= 3 && d.qa.length >= 2, `deep content for ${m.id}`); }
  for (const e of Sim.playbook) for (const id of e.m) assert.ok(Sim.mission(id), `guide links ${id}`);
});

test("every mission has a real-world example", () => {
  for (const m of Sim.missions) assert.ok(Sim.examples[m.id] && Sim.examples[m.id].t && Sim.examples[m.id].x.length > 80, `example for ${m.id}`);
});

test("code editor IntelliSense suggests the right keys and values for the cursor position", () => {
  const fs = require("fs"), vm = require("vm"), path = require("path");
  const ctx = { window: {} }; vm.createContext(ctx);
  for (const f of ["code-intel.js", "academy-code.js"]) vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src", f), "utf8"), ctx);
  const A = ctx.window.AcCode;
  const at = (lang, text) => { const pos = text.indexOf("|"); return A.complete(lang, text.replace("|", ""), pos, true); };
  const labels = r => (r ? Array.from(r.items, i => i.label) : []);
  assert.ok(labels(at("k8s", "kind: Deployment\nspec:\n  template:\n    spec:\n      containers:\n        - name: web\n          |")).includes("imagePullPolicy"));
  assert.ok(!labels(at("k8s", "kind: Deployment\nspec:\n  template:\n    spec:\n      containers:\n        - name: web\n          |")).includes("name"), "existing keys are not suggested again");
  assert.deepEqual(labels(at("k8s", "kind: Deployment\nspec:\n  template:\n    spec:\n      containers:\n        - name: web\n          imagePullPolicy: |")), ["Always", "IfNotPresent", "Never"]);
  assert.ok(labels(at("compose", "services:\n  web:\n    |")).includes("depends_on"));
  assert.ok(labels(at("gha", "jobs:\n  test:\n    steps:\n      - |")).includes("uses"));
  assert.ok(labels(at("dockerfile", "FROM node:22-alpine\nWO|")).includes("WORKDIR"));
  assert.equal(A.langOf("/home/dev/repo/.github/workflows/ci.yml", ""), "gha");
  assert.equal(A.langOf("/srv/app/compose.yaml", ""), "compose");
});

test("s1-cron: re-opening the mission midway doesn't forget the fresh backup", () => {
  const w = Sim.newWorld(1234), m = Sim.mission("s1-cron");
  Sim.startMission(w, m.id);
  ["ssh deploy@web1", { edit: "/home/deploy/mycron", text: "0 2 * * * /home/deploy/backup.sh >> /var/log/catshop-backup.log 2>&1\n" }, "crontab mycron", "timewarp 02:01"].forEach(s => Sim.runStep(w, s));
  const ls = Sim.exec(w, "ls -l /var/backups/catshop").out.join("\n");
  assert.match(ls, /Dec  3 02:00 uploads-2026-12-03-0200\.tar\.gz/, "the archive carries the time cron ran it");
  Sim.startMission(w, m.id); // re-open (switch missions and back, or "Re-run setup")
  ["ssh deploy@web1", "tar -tzf /var/backups/catshop/uploads-2026-12-03-0200.tar.gz"].forEach(s => Sim.runStep(w, s));
  Sim.tick(w, 1);
  assert.ok(Sim.evaluate(w, m).verify);
});

/* ---------- stage reviews ---------- */
test("stages 0-10 each have a review: a ticket, outcome checks linked to real missions, hints, a quiz and a solution", () => {
  for (let n = 0; n <= 10; n++) {
    const r = Sim.review(n); assert.ok(r, `stage ${n} has no review`);
    assert.ok(r.review && r.ticket && r.ticket.id && r.ticket.title && r.story && r.env.length && r.par > 0 && r.debrief, `${r.id} fields`);
    assert.ok(r.tasks.length >= 3 && r.tasks.every(t => t.id && t.text && Sim.mission(t.m) && !Sim.mission(t.m).review), `${r.id} tasks link to missions`);
    assert.ok(r.hints.length >= 3 && r.quiz && r.solution.length > 3, `${r.id} hints/quiz/solution`);
    assert.strictEqual(Sim.mission(r.id), r);
  }
  assert.ok(!Sim.missions.some(m => m.review), "reviews stay out of the mission list");
});
for (const r of Sim.reviews) {
  test(`review ${r.id}: nothing passes before you start, and the solution closes every check`, () => {
    const w = Sim.newWorld(1234);
    const trace = play(w, r, before => { const free = Object.keys(before).filter(k => before[k]); assert.deepStrictEqual(free, [], `${r.id} passes before any work: ${free}`); });
    assertDone(w, r, trace);
  });
}
test("all missions in order in one world, each stage followed by its review (no free passes)", () => {
  const w = Sim.newWorld(99);
  const order = missions.map(id => Sim.mission(id)), last = {}; order.forEach((m, i) => (last[m.stage] = i));
  for (let i = 0; i < order.length; i++) {
    const m = order[i]; assertDone(w, m, play(w, m));
    if (last[m.stage] !== i) continue; // the review comes after the stage's last mission
    const r = Sim.review(m.stage); if (!r) continue;
    const trace = play(w, r, before => { const free = Object.keys(before).filter(k => before[k]); assert.deepStrictEqual(free, [], `${r.id} free pass in a shared world: ${free}`); });
    assertDone(w, r, trace);
  }
});
test("checks leave no trace: a check's HTTP request doesn't fill the resolver cache", () => {
  const w = Sim.newWorld(3); const r = Sim.mission("rv2"); Sim.startMission(w, r.id);
  const before = JSON.stringify(w.hosts.laptop.dnsCache || {}); Sim.evaluate(w, r);
  assert.strictEqual(JSON.stringify(w.hosts.laptop.dnsCache || {}), before);
});
test("shell: ${var:-default} and friends work under set -u", () => {
  const w = Sim.newWorld(3); const out = c => Sim.exec(w, c).out.join("\n");
  Sim.exec(w, "set -u");
  assert.strictEqual(out('echo "${NOPE:-fallback} ${#HOME}"'), "fallback 9");
  assert.strictEqual(out("echo ${A:=set}; echo $A"), "set\nset");
  assert.match(out("echo ${NOPE:-$ALSO}"), /ALSO: unbound variable/);
  assert.match(out("echo $NOPE"), /NOPE: unbound variable/);
});
test("cron runs on every new server, and full program paths like /usr/bin/docker work", () => {
  const w = Sim.newWorld(3); Sim.startMission(w, "rv1");
  assert.strictEqual(w.hosts.media1.units.cron.active, "active");
  assert.ok(FS_ok(w.hosts.media1, "/etc/cron.hourly"));
  assert.strictEqual(Sim.exec(w, "/usr/bin/echo hi").out.join(""), "hi");
  assert.match(Sim.exec(w, "/usr/bin/nosuch").out.join(""), /No such file or directory/);
});
function FS_ok(h, p) { return !!h.fs[p]; }
test("git show --stat lists the files a commit changed", () => {
  const w = Sim.newWorld(3); Sim.startMission(w, "s0-git"); Sim.exec(w, "cd shop-config");
  assert.match(Sim.strip(Sim.exec(w, "git show --stat HEAD").out.join("\n")), /prices\.yaml\s+\|\s+\d+[\s\S]*1 file changed/);
});
test("every review goal has a hint and its own solution, and following the goals' steps in order solves the review", () => {
  for (const r of Sim.reviews) {
    assert.ok(r.quiz.hint, `${r.id} quiz hint`);
    for (const t of r.tasks) assert.ok(t.hint && t.where && Array.isArray(t.fix) && t.fix.length, `${r.id}/${t.id} help`);
    const w = Sim.newWorld(1234); Sim.startMission(w, r.id);
    const steps = r.tasks.flatMap(t => t.fix);
    steps.forEach((s, i) => { if (s.edit && typeof steps[i - 1] === "string" && /^sudo\s+nano\s/.test(steps[i - 1])) w.editor = { host: s.host || Sim.frame(w).host, path: s.edit, user: "root" }; Sim.runStep(w, s); });
    Sim.runStep(w, r.solution[r.solution.length - 1]); Sim.tick(w, 1);
    const res = Sim.evaluate(w, r); const miss = Object.keys(res).filter(k => !res[k]);
    assert.deepStrictEqual(miss, [], `${r.id}: the goal steps leave ${miss} unfinished`);
  }
});

test("every stage has an exercise sandbox, and every challenge has a hint ladder and a solution", () => {
  for (const st of Sim.stages) assert.ok(Sim.exercises.some(x => x.stage === st.n), `stage ${st.n} needs exercises`);
  const ids = new Set();
  for (const x of Sim.exercises) {
    assert.ok(Sim.mission(x.id) === x && x.ex && x.tasks.length >= 6, `${x.id} sandbox`);
    for (const d of x.tasks) {
      assert.ok(!ids.has(d.id), `duplicate challenge id ${d.id}`); ids.add(d.id);
      assert.ok(d.text && d.concept && d.hints.length === 2 && d.hints.every(Boolean) && d.sol.length, `${x.id}/${d.id} needs text, concept, two hints and a solution`);
      if (d.from) assert.ok(Sim.mission(d.from), `${d.id} links to a mission that doesn't exist: ${d.from}`);
    }
  }
});
test("exercise challenges start unsolved, and each one's answer solves it in a fresh sandbox", () => {
  for (const x of Sim.exercises) {
    const w0 = Sim.newWorld(500); Sim.startMission(w0, x.id);
    const pre = Sim.evaluate(w0, x);
    assert.deepStrictEqual(Array.from(x.tasks.filter(d => pre[d.id]), d => d.id), [], `${x.id}: challenges already ticked before any work`);
    for (const d of x.tasks) {
      const w = Sim.newWorld(500); Sim.startMission(w, x.id); const trace = [];
      for (const s of d.sol) { const r = Sim.runStep(w, s); trace.push(`> ${typeof s === "string" ? s : JSON.stringify(s)}`, ...(r.out || []).map(l => "  " + Sim.strip(l))); }
      Sim.tick(w, 1);
      assert.ok(Sim.evaluate(w, x)[d.id], `${x.id}/${d.id} is not solved by its answer\n${trace.slice(-30).join("\n")}`);
    }
  }
});
test("an exercise sandbox starts on the laptop, and reopening it keeps your work", () => {
  const w = Sim.newWorld(7); Sim.startMission(w, "ex1");
  assert.strictEqual(w.sess.stack.length, 1); assert.strictEqual(Sim.frame(w).host, "laptop");
  Sim.exec(w, "touch ~/marker");
  assert.match(Sim.startMission(w, "ex1"), /Welcome back/);
  assert.ok(Sim.fs.get(w.hosts.laptop, "/home/dev/marker"));
});
test("kubectl create deployment in a namespace that doesn't exist fails like real kubectl", () => {
  const w = Sim.newWorld(8); Sim.startMission(w, "ex8");
  const r = Sim.exec(w, "kubectl create deployment hi --image=nginx:1.27-alpine -n nowhere");
  assert.match(Sim.strip(r.out.join("\n")), /namespaces "nowhere" not found/);
});
test("nginx tips: a saved-but-not-reloaded config and a site that isn't enabled are explained, and missions leave none behind", () => {
  const w = Sim.newWorld(9); Sim.startMission(w, "s2-lb");
  const ups = "upstream catshop {\n server 10.0.0.11:3000;\n server 10.0.0.12:3000;\n server 10.0.0.13:3000;\n}\n";
  Sim.runStep(w, "ssh deploy@lb1"); w.editor = { host: "lb1", path: "/etc/nginx/conf.d/catshop.conf", user: "root" };
  Sim.runStep(w, { edit: "/etc/nginx/conf.d/catshop.conf", text: ups + "server {\n listen 80;\n server_name shop.catshop.example;\n location / { proxy_pass http://catshop; }\n}\n" });
  assert.match(Sim.nginx.tip(w, w.hosts.lb1).text, /still running the old config[\s\S]*reload/);
  Sim.runStep(w, "sudo systemctl reload nginx");
  assert.strictEqual(Sim.nginx.tip(w, w.hosts.lb1), null);
  w.editor = { host: "lb1", path: "/etc/nginx/sites-available/extra", user: "root" };
  Sim.runStep(w, { edit: "/etc/nginx/sites-available/extra", text: "server {\n listen 8081;\n location / { return 200; }\n}\n" });
  assert.match(Sim.nginx.tip(w, w.hosts.lb1).text, /isn't enabled[\s\S]*ln -s/);
  const w2 = Sim.newWorld(42);
  for (const m of Sim.missions) { play(w2, m); const left = Object.values(w2.hosts).map(h => Sim.nginx.tip(w2, h)).filter(Boolean); assert.deepStrictEqual(Array.from(left, t => t.text), [], `${m.id} leaves an nginx tip behind`); }
});

test("git stash saves and restores changes; reset --soft keeps them staged", () => {
  const w = Sim.newWorld(); Sim.startMission(w, "s4-envs");
  const run = c => (Sim.runStep(w, c).out || []).map(Sim.strip).join("\n");
  run("cd catshop"); run("echo '# note' >> README.md"); run("git commit -am note");
  run("git reset --soft HEAD~1");
  assert.match(run("git status"), /Changes to be committed:[\s\S]*README\.md/);
  assert.match(run("git stash"), /Saved working directory/);
  assert.match(run("git status"), /working tree clean/);
  assert.match(run("git stash list"), /stash@\{0\}/);
  assert.match(run("git stash pop"), /modified:\s+README\.md[\s\S]*Dropped refs\/stash@\{0\}/);
  assert.match(run("cat README.md"), /# note/);
  assert.match(run("git stash pop"), /No stash entries found/);
});

test("pushing to a branch with an open PR runs the PR checks again", () => {
  const w = Sim.newWorld(); Sim.startMission(w, "s4-envs");
  const run = c => (Sim.runStep(w, c).out || []).map(Sim.strip).join("\n");
  for (const c of ["cd catshop", "git switch -c fix-ci", "echo '# a' >> README.md", "git commit -am one", "git push -u origin fix-ci", "gh pr create --fill", "echo '# b' >> README.md", "git commit -am two"]) run(c);
  const before = w.gh.runs.filter(r => r.event === "pull_request").length;
  assert.match(run("git push"), /workflow run started/);
  assert.strictEqual(w.gh.runs.filter(r => r.event === "pull_request").length, before + 1);
  assert.match(run("pawku deploy --ap catshop-staging --image x"), /unknown flag: --ap[\s\S]*--app/);
});

test("security tools: nmap shows open/closed/filtered, ufw uses the first matching rule, find -perm and SUID", () => {
  const w = Sim.newWorld(11); Sim.startMission(w, "sec2");
  const run = c => (Sim.runStep(w, c).out || []).map(Sim.strip).join("\n");
  assert.match(run("nmap ledger-db"), /5432\/tcp\s+open\s+postgresql/);
  assert.match(run("nmap -p- ledger-db"), /15432\/tcp\s+open/);
  assert.match(run("nmap -p 81 edge-web"), /81\/tcp\s+closed/);
  for (const c of ["ssh deploy@ledger-db", "sudo ufw allow OpenSSH", "sudo ufw allow from 10.40.1.10 to any port 5432", "sudo ufw enable", "y", "exit"]) run(c);
  assert.match(run("nmap -p 5432 ledger-db"), /5432\/tcp\s+filtered/);
  // first match wins: a deny added after "allow SSH from anywhere" doesn't block SSH; inserted at the top, it does
  const h = w.hosts["ledger-db"];
  run("ssh deploy@ledger-db"); run("sudo ufw deny from 198.51.100.99");
  assert.ok(Sim.fw.allows(h, 22, "198.51.100.99"));
  assert.match(run("sudo ufw insert 1 deny from 198.51.100.99"), /Skipping inserting existing rule[\s\S]*Delete it first/);
  run("sudo ufw delete deny from 198.51.100.99"); run("sudo ufw insert 1 deny from 198.51.100.99");
  assert.ok(!Sim.fw.allows(h, 22, "198.51.100.99") && Sim.fw.allows(h, 22, "198.51.100.7"));
  assert.match(run("sudo ufw status numbered"), /\[ 1\]\s+Anywhere\s+DENY IN\s+198\.51\.100\.99/);
  assert.ok(Sim.permMatch(0o777, "-o+w") && !Sim.permMatch(0o755, "-o+w") && Sim.permMatch(0o4755, "-4000") && Sim.permMatch(0o4755, "/u+s"));
  assert.strictEqual(Sim.modeStr({ t: "f", m: 0o4755 }), "-rwsr-xr-x");
});

test("security drill: the intruder's cron job brings the miner back until the job is removed", () => {
  const w = Sim.newWorld(12); Sim.startMission(w, "sec1");
  const h = w.hosts["bank-web"];
  const run = c => (Sim.runStep(w, c).out || []).map(Sim.strip).join("\n");
  run("ssh deploy@bank-web"); run("sudo pkill -f kswapd0");
  assert.ok(!h.procs.some(p => p.sec === "miner"));
  Sim.tick(w, 75);
  assert.ok(h.procs.some(p => p.sec === "miner"), "cron should restart the miner");
  run("sudo rm /etc/cron.d/sys-update"); run("sudo pkill -f kswapd0"); Sim.tick(w, 75);
  assert.ok(!h.procs.some(p => p.sec === "miner"));
  // brute force keeps landing in auth.log until the IP is blocked first in the rule list
  const n0 = (Sim.fs.read(h, "/var/log/auth.log").match(/203\.0\.113\.66/g) || []).length; Sim.tick(w, 6);
  assert.ok((Sim.fs.read(h, "/var/log/auth.log").match(/203\.0\.113\.66/g) || []).length > n0);
  run("sudo ufw insert 1 deny from 203.0.113.66"); const n1 = (Sim.fs.read(h, "/var/log/auth.log").match(/203\.0\.113\.66/g) || []).length; Sim.tick(w, 6);
  assert.strictEqual((Sim.fs.read(h, "/var/log/auth.log").match(/203\.0\.113\.66/g) || []).length, n1);
});

test("CI: a failing image push fails the job and the run; PR branch filters use the base branch; pull --rebase after a squash merge", () => {
  const w = Sim.newWorld(13); Sim.startMission(w, "s4-pipeline");
  const run = c => (Sim.runStep(w, c).out || []).map(Sim.strip).join("\n");
  const wf = "name: CI\non:\n  push:\n    branches: [main]\n  pull_request:\n    branches: [main]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm ci\n      - run: npm test\n  build:\n    needs: test\n    if: github.event_name == 'push'\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: docker/login-action@v3\n        with:\n          registry: ghcr.io\n          username: ${{ github.actor }}\n          password: ${{ secrets.GITHUB_TOKEN }}\n      - uses: docker/build-push-action@v6\n        with:\n          push: true\n          tags: ghcr.io/you/catshop:${{ github.sha }}\n";
  run("cd catshop"); run("mkdir -p .github/workflows"); Sim.runStep(w, { edit: "/home/dev/catshop/.github/workflows/ci.yml", text: wf }); run("git add ."); run("git commit -m ci"); run("git push");
  // no "permissions: packages: write": the push step fails, so the build job and the run fail too
  assert.match(run("gh run watch"), /completed with 'failure'/);
  assert.strictEqual(w.gh.runs[0].jobs.find(j => j.id === "build").conclusion, "failure");
  // a PR into main runs the pull_request workflow (branches: is about the base branch)
  run("git switch -c note"); run("echo hi >> README.md"); run("git commit -am note"); run("git push -u origin note"); run("gh pr create --fill");
  assert.ok(w.gh.runs.some(r => r.event === "pull_request" && r.branch === "note"));
  assert.match(run("gh pr review --approve"), /Can not approve your own pull request/);
  run("gh pr checks --watch"); run("gh pr merge --squash --delete-branch"); run("git switch main");
  run("echo local >> README.md"); run("git commit -am 'same change made locally'");
  assert.match(run("git pull"), /divergent branches[\s\S]*git reset --hard origin\/main/);
  assert.match(run("git reset --hard origin/main"), /HEAD is now at/);
  assert.match(run("git status"), /up to date with 'origin\/main'/);
});

test("network security: redis password/bind, fail2ban bans and unbans, default-deny outgoing, tcpdump filters", () => {
  const w = Sim.newWorld(14); Sim.startMission(w, "sec6");
  const run = c => (Sim.runStep(w, c).out || []).map(Sim.strip).join("\n");
  assert.match(run("redis-cli -h ledger-cache ping"), /PONG/);
  for (const c of ["ssh deploy@ledger-cache", "sudo sed -i 's/^bind .*/bind 127.0.0.1 -::1/' /etc/redis/redis.conf", "echo 'requirepass Zt8vQ2mXr5pLw9yK3nB7' | sudo tee -a /etc/redis/redis.conf", "sudo systemctl restart redis-server"]) run(c);
  assert.match(run("redis-cli ping"), /NOAUTH/);
  assert.match(run("redis-cli -a Zt8vQ2mXr5pLw9yK3nB7 ping"), /PONG/);
  run("exit"); assert.match(run("redis-cli -h ledger-cache ping"), /Connection refused/);

  const w2 = Sim.newWorld(15); Sim.startMission(w2, "sec7");
  const run2 = c => (Sim.runStep(w2, c).out || []).map(Sim.strip).join("\n");
  for (const c of ["ssh deploy@bank-auth", "sudo apt install -y fail2ban", "printf '[sshd]\\nenabled = true\\nmaxretry = 5\\nignoreip = 127.0.0.1/8 198.51.100.7\\n' | sudo tee /etc/fail2ban/jail.local", "sudo systemctl enable --now fail2ban"]) run2(c);
  assert.match(run2("sudo fail2ban-client status sshd"), /Banned IP list:.*45\.155\.205\.12/);
  const h = w2.hosts["bank-auth"]; assert.ok(!Sim.fw.allows(h, 22, "45.155.205.12") && Sim.fw.allows(h, 22, "198.51.100.7"));
  run2("sudo fail2ban-client set sshd unbanip 198.51.100.20"); Sim.tick(w2, 5);
  assert.ok(!h.f2b.banned.includes("198.51.100.20"), "an unbanned address stays unbanned until it fails again");
  for (const c of ["sudo ufw allow out 443/tcp", "sudo ufw default deny outgoing"]) run2(c);
  assert.ok(Sim.fw.blocksOut(h, "203.0.113.250", 3333) && !Sim.fw.blocksOut(h, "203.0.113.250", 443));

  const w3 = Sim.newWorld(16); Sim.startMission(w3, "sec5");
  const run3 = c => (Sim.runStep(w3, c).out || []).map(Sim.strip).join("\n");
  run3("ssh deploy@bank-gw");
  const dns = run3("tcpdump -nn -r ~/captures/office.pcap udp port 53");
  assert.ok(dns.split("\n").filter(l => /^\d\d:/.test(l)).every(l => /\.53[: ]|\.53$| > [\d.]+\.53:/.test(l)), "udp port 53 shows only DNS");
  assert.match(run3("tcpdump -nn -r ~/captures/office.pcap 'src host 10.30.3.42 and tcp and not dst net 10.30.3.0/24'"), /203\.0\.113\.200\.8443/);
});

test("saving into a missing folder reports which folder, and the suggested command fixes it", () => {
  const Sim = loadSim(), w = Sim.newWorld();
  Sim.startMission(w, "s5-vps");
  Sim.exec(w, "ssh deploy@vps1"); if (w.pending) Sim.exec(w, "yes");
  const r = Sim.writeFileAs(w, null, "/srv/catshop/Caddyfile", "x");
  assert.equal(r.ok, false); assert.equal(r.noDir, "/srv/catshop");
  Sim.exec(w, "sudo mkdir -p /srv/catshop && sudo chown deploy:deploy /srv/catshop");
  assert.equal(Sim.writeFileAs(w, null, "/srv/catshop/Caddyfile", "x").ok, true);
});

/* ---------- playing the way people really play ---------- */
const everySet = [...Sim.missions, ...Sim.reviews, ...Sim.exercises];
const replay = (w, m, steps, ticked, change = c => c, after = x => x) => {
  for (const s of steps) {
    if (typeof s === "string" && !w.pending) Sim.exec(w, change(s)); else Sim.runStep(w, s);
    w = after(w); for (const [k, v] of Object.entries(Sim.evaluate(w, m))) if (v) ticked[k] = true;
  }
  Sim.tick(w, 1); for (const [k, v] of Object.entries(Sim.evaluate(w, m))) if (v) ticked[k] = true;
  return Array.from(m.tasks.filter(t => !ticked[t.id]), t => t.id);
};
test("reloading the page after every step doesn't break any mission, review or exercise", () => {
  const bad = [];
  for (const m of everySet) { const w = Sim.newWorld(42); Sim.startMission(w, m.id); const miss = replay(w, m, m.solution, {}, c => c, x => Sim.upgradeWorld(JSON.parse(JSON.stringify(x)))); if (miss.length) bad.push(`${m.id}: ${miss}`); }
  assert.deepStrictEqual(bad, []);
});
test("coming back to a half-done mission keeps your work and what you already proved", () => {
  const bad = [];
  for (const m of Sim.missions) for (const part of [0.25, 0.5, 0.75]) {
    const w = Sim.newWorld(42), ticked = {}, k = Math.floor(m.solution.length * part); Sim.startMission(w, m.id);
    replay(w, m, m.solution.slice(0, k), ticked); if (w.pending) continue;
    const sess = JSON.parse(JSON.stringify(w.sess));
    Sim.startMission(w, m.id, { resume: true }); assert.equal(w.sess.stack.length, 1, "a new terminal on the laptop");
    w.sess = sess; // the learner logs back in to where they were
    const miss = replay(w, m, m.solution.slice(k), ticked); if (miss.length) bad.push(`${m.id} from step ${k}: ${miss}`);
  }
  assert.deepStrictEqual(bad, []);
});
test("other correct spellings of a command tick the same tasks", () => {
  const outside = f => c => c.split(/('[^']*'|"[^"]*")/).map((p, i) => (i % 2 ? p : f(p))).join("");
  const ways = {
    "extra spaces": outside(p => p.replace(/ /g, "  ")), k: c => c.replace(/^kubectl /, "k "), "kubectl -n first": c => c.replace(/^kubectl ([^|"']*) -n (\S+)/, "kubectl -n $2 $1"),
    "docker container": c => c.replace(/^docker ps\b/, "docker container ls").replace(/^docker (logs|exec|stop|start|rm|inspect|run) /, "docker container $1 "),
    "docker-compose": c => c.replace(/^docker compose /, "docker-compose "), "git long": c => c.replace(/^git commit -m /, "git commit --message ").replace(/^git switch -c /, "git checkout -b "),
    "push HEAD": c => c.replace(/^git push -u origin \S+/, "git push -u origin HEAD"), less: c => c.replace(/^cat (\S+)$/, "less $1"),
    journalctl: c => c.replace(/journalctl -u (\S+)/, "journalctl --unit=$1"), "aws region": c => c.replace(/^aws /, "aws --region eu-central-1 "), mkdir: c => c.replace(/mkdir -p /, "mkdir --parents ")
  }, bad = [];
  for (const [name, f] of Object.entries(ways)) for (const m of everySet) {
    if (!m.solution.some(s => typeof s === "string" && f(s) !== s)) continue;
    const w = Sim.newWorld(42); Sim.startMission(w, m.id); const miss = replay(w, m, m.solution, {}, f); if (miss.length) bad.push(`[${name}] ${m.id}: ${miss}`);
  }
  assert.deepStrictEqual(bad, []);
});
test("a half-typed command gets a normal error, never a simulator crash", () => {
  const S = loadSim(); S.onCrash = null; const w = S.newWorld();
  S.startMission(w, "s3-box");
  for (const c of ["docker run -p", "docker network create", "ln -s", "break", "return", "service", "curl -H"]) { const r = S.exec(w, c); assert.ok(Array.isArray(r.out) || r.out.length >= 0, c); }
  assert.match(Array.from(S.exec(w, "docker run -p").out).join("\n"), /missing or misspelled/);
});

test("with several workflows, gh run watch/approve pick the deployment that's waiting; the Stage 4 review works after every mission", () => {
  const w = Sim.newWorld(42);
  for (const m of [...Sim.missions, Sim.reviews.find(r => r.id === "rv4")]) { Sim.startMission(w, m.id); const miss = replay(w, m, m.solution, {}); if (m.id === "rv4") assert.deepStrictEqual(miss, []); }
});
