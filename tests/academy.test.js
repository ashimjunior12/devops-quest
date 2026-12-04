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

test("all missions in order in one world", () => {
  const w = Sim.newWorld(99);
  for (const id of missions) { const m = Sim.mission(id); const trace = play(w, m); assertDone(w, m, trace); }
});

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
