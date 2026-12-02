// Debug helper: node tests/debug-mission.js <mission-id|all> [--trace]
// Plays a mission's solution in a fresh world and prints unfinished tasks (and the transcript with --trace).
const { loadSim } = require("./load-sim.js");
const Sim = loadSim();
const [id = "all", flag] = process.argv.slice(2);
const ids = id === "all" ? Sim.missions.map(m => m.id) : id.split(",");
for (const mid of ids) {
  const w = Sim.newWorld(1234), m = Sim.mission(mid);
  const note = Sim.startMission(w, mid); const trace = [note ? "# " + note : ""];
  for (const s of m.solution) { trace.push("$ " + Sim.strip(Sim.prompt(w)).split("\n").pop() + (typeof s === "string" ? s : JSON.stringify(s).slice(0, 70))); const r = Sim.runStep(w, s); (r.out || []).forEach(l => trace.push("  " + Sim.strip(l))); }
  Sim.tick(w, 1);
  const res = Sim.evaluate(w, m); const miss = [...m.tasks.filter(t => !res[t.id]).map(t => t.id), ...(m.quiz && !res.quiz ? ["quiz"] : [])];
  console.log(`${miss.length ? "✗" : "✓"} ${mid}${miss.length ? "  missing: " + miss.join(", ") : ""}`);
  if (flag === "--trace" || (miss.length && ids.length === 1)) console.log(trace.join("\n"));
}
