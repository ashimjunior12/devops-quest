/* ===================== Academy simulator: the same command, written another way =====================
   Task checks look for a command in your history. People type the same thing in many correct ways:
   "k get pods", "docker container ls", "kubectl -n shop get svc", "curl  -sI", "journalctl --unit=orders".
   Sim.canon rewrites a command into the usual spelling, and Sim.helpers shows each check both versions,
   so a check only has to describe one. The rewrite is only used for checking; your history stays as typed.
   The second half teaches the simulated programs a few spellings they didn't know. */

// apply fn to the parts of a line that are outside quotes
const outsideQuotes = (s, fn) => s.split(/('[^']*'|"(?:\\.|[^"\\])*")/).map((p, i) => (i % 2 ? p : fn(p))).join("");
// split a line into its commands, keeping the separators: "a | b && c" → [a, " | ", b, " && ", c]
const commandParts = s => {
  const out = []; let cur = "", q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === q && s[i - 1] !== "\\") q = null; continue; }
    if (c === "'" || c === '"') { q = c; cur += c; continue; }
    const m = /^(\s*(?:\|\||&&|[|;]|\$\()\s*|\s+&\s*$)/.exec(s.slice(i));
    if (m && m[0]) { out.push(cur, m[0]); cur = ""; i += m[0].length - 1; continue; }
    cur += c;
  }
  out.push(cur); return out;
};
Sim.canonOne = c => {
  const lead = /^((?:do|then|else|if|while|until|!)\s+)*/.exec(c)[0]; c = c.slice(lead.length);
  const out = f => outsideQuotes(c, f);
  let sudo = /^sudo\s+/.exec(c) ? "sudo " : ""; if (sudo) c = c.replace(/^sudo\s+/, "");
  if (/^docker-compose\s/.test(c)) c = c.replace(/^docker-compose/, "docker compose");
  if (/^docker\s/.test(c)) {
    sudo = "";
    c = c.replace(/^docker container (ls|list|ps)\b/, "docker ps").replace(/^docker container /, "docker ").replace(/^docker image (ls|list)\b/, "docker images").replace(/^docker image rm\b/, "docker rmi").replace(/^docker image (build|pull|push|tag)\b/, "docker $1").replace(/^docker (run|compose up)(.*?) --detach\b/, "docker $1$2 -d");
  }
  if (/^k\s/.test(c)) c = "kubectl" + c.slice(1);
  if (/^kubectl\s/.test(c)) {
    // the namespace goes last (but before "-- command"): kubectl -n shop get svc → kubectl get svc -n shop
    const cut = c.indexOf(" -- "), tail = cut < 0 ? "" : c.slice(cut); let body = cut < 0 ? c : c.slice(0, cut), ns = null;
    body = outsideQuotes(body, p => p.replace(/ (?:--namespace(?:=| )|-n(?:=| )?)([\w-]+)/, (m, n) => { ns = n; return ""; }));
    c = body + (ns ? ` -n ${ns}` : "") + tail;
    c = c.replace(/^kubectl delete (\w+)\/(\S+)/, "kubectl delete $1 $2").replace(/^(kubectl .*?) --filename(?:=| )/, "$1 -f ");
  }
  if (/^journalctl\s/.test(c)) c = out(p => p.replace(/ --unit(?:=| )/, " -u ").replace(/ -([a-tv-z]+)u (\S+)/, " -u $2 -$1"));
  if (/^git\s/.test(c)) c = out(p => p.replace(/ --message(?:=| |$)/, " -m ").replace(/ --set-upstream /, " -u "));
  if (/^curl\s/.test(c)) {
    c = out(p => p.replace(/ --head\b/, " -I").replace(/ --include\b/, " -i").replace(/ --silent\b/, " -s").replace(/ --verbose\b/, " -v"));
    c = out(p => p.replace(/ -([a-zA-Z]{2,})(?= |$)/g, (m, fl) => (/^[sSiIvkLf]+$/.test(fl) ? " " + [...fl].map(x => "-" + x).join(" ") : m)));
    c = c.replace(/ (['"])(https?:\/\/[^\s'"$]+)\1/g, " $2");
    c = out(p => p.replace(/(^| )(-\w+ )?((?:localhost|[\w-]+(?:\.[\w-]+)+)(?::\d+)?(?:\/\S*)?)(?= |$)/g, (m, a, fl, url) => (fl && !/^-[sSiIvkLf]+ $/.test(fl) ? m : `${a}${fl || ""}http://${url}`)));
  }
  if (/^aws\s/.test(c)) c = c.replace(/^aws((?: --(?:region|profile|output)(?:=| )\S+)+) (.*)$/, "aws $2$1");
  if (/^nginx\s+-T\b/.test(c)) c = c.replace("-T", "-t");
  if (/^netstat\s/.test(c)) c = c.replace(/^netstat/, "ss");
  if (/^nslookup\s|^host\s/.test(c)) c = c.replace(/^\w+/, "dig");
  if (/^ssh\s/.test(c)) c = c.replace(/^ssh -l (\S+) (\S+)/, "ssh $1@$2").replace(/^ssh ([\w.-]+) -l (\S+)/, "ssh $2@$1");
  if (/^apt-get\s/.test(c)) c = c.replace("apt-get", "apt");
  // opening a file to read it
  c = c.replace(/^(?:less|more|nano|vim|vi|view) (?=[^-\s]\S*$)/, "cat ").replace(/^(?:head|tail) (?:-n ?|-)(?:[5-9]\d|\d{3,}) (?=[^-\s]\S*$)/, "cat ");
  return lead + sudo + c;
};
Sim.canon = line => {
  const one = outsideQuotes(String(line), p => p.replace(/\s+/g, " ")).trim();
  return commandParts(one).map((p, i) => (i % 2 ? p : Sim.canonOne(p))).join("");
};
{
  const helpers0 = Sim.helpers, memo = new Map();
  const canon = c => { let v = memo.get(c); if (v === undefined) { try { v = Sim.canon(c); } catch (e) { v = c; } if (memo.size > 3000) memo.clear(); memo.set(c, v); } return v; };
  Sim.helpers = (w, m) => {
    const H = helpers0(w, m), logs0 = H.logs;
    const hit = (re, l) => re.test(l.cmd) || re.test(canon(l.cmd));
    // a command with another usual spelling appears twice: as typed, and as usually written
    H.logs = () => logs0().flatMap(l => { const c = canon(l.cmd); return c === l.cmd ? [l] : [l, { ...l, cmd: c }]; });
    H.ran = (re, host) => logs0().some(l => hit(re, l) && (!host || l.host === host) && l.code === 0);
    H.tried = (re, host) => logs0().some(l => hit(re, l) && (!host || l.host === host));
    H.out = (re, outRe) => logs0().some(l => hit(re, l) && outRe.test(l.out || ""));
    H.count = (re, outRe) => logs0().filter(l => hit(re, l) && (!outRe || outRe.test(l.out || ""))).length;
    H.outs = (re, host) => logs0().filter(l => hit(re, l) && (!host || l.host === host)).map(l => l.out).join("\n");
    return H;
  };
}

/* ---------- spellings the simulated programs didn't accept ---------- */
// GNU long options: "mkdir --parents x" is "mkdir -p x"
const LONG_OPTS = {
  mkdir: { parents: "p" }, rm: { recursive: "r", force: "f" }, cp: { recursive: "r", archive: "a" }, ls: { all: "a", "human-readable": "h", recursive: "R" },
  grep: { "ignore-case": "i", count: "c", recursive: "r", "line-number": "n", "invert-match": "v", "extended-regexp": "E", "only-matching": "o" },
  sort: { reverse: "r", "numeric-sort": "n", unique: "u" }, uniq: { count: "c" }, wc: { lines: "l", words: "w", bytes: "c" }, chmod: { recursive: "R" }, chown: { recursive: "R" },
  df: { "human-readable": "h" }, du: { "human-readable": "h", summarize: "s" }, free: { human: "h", mebi: "m" }, ln: { symbolic: "s", force: "f" },
  head: { lines: "n" }, tail: { lines: "n" }
};
for (const [name, map] of Object.entries(LONG_OPTS)) {
  const f0 = Sim.cmds[name]; if (!f0) continue;
  Sim.cmds[name] = (x, a) => f0(x, a.flatMap(s => { const m = /^--([\w-]+)(?:=(.*))?$/.exec(s); return m && map[m[1]] ? ["-" + map[m[1]], ...(m[2] != null ? [m[2]] : [])] : [s]; }));
}
{
  // options before the subcommand: kubectl -n shop get pods, aws --region eu-central-1 ec2 ...
  const kc0 = Sim.cmds.kubectl;
  Sim.cmds.kubectl = (x, a) => {
    const pre = [...a], moved = [];
    while (pre.length && /^(-n|--namespace|--context)(=|$)|^-n\w/.test(pre[0])) { const t = pre.shift(); moved.push(t); if (/^(-n|--namespace|--context)$/.test(t) && pre.length) moved.push(pre.shift()); }
    if (!moved.length || !pre.length) return kc0(x, a);
    const cut = pre.indexOf("--"); return kc0(x, cut < 0 ? [...pre, ...moved] : [...pre.slice(0, cut), ...moved, ...pre.slice(cut)]);
  };
  const aws0 = Sim.cmds.aws;
  Sim.cmds.aws = (x, a) => {
    const pre = [...a], moved = [];
    while (pre.length && /^--(region|profile|output)(=|$)/.test(pre[0])) { const t = pre.shift(); moved.push(t); if (!t.includes("=") && pre.length) moved.push(pre.shift()); }
    return aws0(x, moved.length ? [...pre, ...moved.filter((t, i) => !/^--profile/.test(t) && moved[i - 1] !== "--profile")] : a);
  };
}
