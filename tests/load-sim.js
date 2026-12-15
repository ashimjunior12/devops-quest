// Loads the Academy simulation engine (src/sim-*.js) into a fresh VM context, without any DOM.
// The engine files are plain scripts that share one scope (build.py concatenates them the same way).
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ORDER = fs.readFileSync(path.join(__dirname, "..", "build.py"), "utf8").match(/SIM_FILES = \[([^\]]*)\]/)[1].match(/"([^"]+)"/g).map(s => s.slice(1, -1));
function loadSim() {
  const src = '"use strict";\n' + ORDER.map(f => fs.readFileSync(path.join(__dirname, "..", "src", f), "utf8")).join("\n") + "\n;globalThis.Sim = Sim;";
  const ctx = { console, btoa: s => Buffer.from(s, "binary").toString("base64"), atob: s => Buffer.from(s, "base64").toString("binary") };
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: "sim.js" });
  ctx.Sim.onCrash = e => { throw e; }; // tests want the real error, not the friendly message
  return ctx.Sim;
}
module.exports = { loadSim, ORDER };
