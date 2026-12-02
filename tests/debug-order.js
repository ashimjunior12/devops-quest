// Debug helper: play all missions in order in one world; print the first failure with its transcript.
const { loadSim } = require("./load-sim.js");
const Sim = loadSim(); const w = Sim.newWorld(99);
for (const m of Sim.missions) {
  const note = Sim.startMission(w, m.id); const trace = [];
  for (const s of m.solution) { trace.push("$ " + (typeof s === "string" ? s : JSON.stringify(s).slice(0, 70))); (Sim.runStep(w, s).out || []).forEach(l => trace.push("  " + Sim.strip(l))); }
  Sim.tick(w, 1); const res = Sim.evaluate(w, m); const miss = [...m.tasks.filter(t => !res[t.id]).map(t => t.id), ...(m.quiz && !res.quiz ? ["quiz"] : [])];
  console.log(`${miss.length ? "✗" : "✓"} ${m.id} ${miss.join(", ")}`);
  if (miss.length) { console.log(trace.slice(-50).join("\n")); break; }
}
