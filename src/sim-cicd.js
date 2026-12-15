/* ===================== Academy simulator: Git, GitHub, Actions, PaaS =====================
   git works on real snapshots of your files. Pushing to the simulated GitHub runs the workflows you wrote:
   each job runs on a fresh runner VM, `run:` steps go through the simulated shell, and common `uses:`
   actions (checkout, docker login/build-push, trivy, ssh, AWS credentials...) are built in.
   Environments can require approval. "Pawku" is a fictional PaaS with releases and instant rollback. */
const Git = Sim.git = {};
Git.repoAt = (h, dir) => { h.repos = h.repos || {}; let d = dir; while (d && d !== "/") { if (h.repos[d]) return { dir: d, r: h.repos[d] }; d = Sim.dirname(d); } return null; };
Git.ignored = (r, ign, rel) => rel.startsWith(".git/") || rel === ".git" || Sim.docker.ignore(ign, rel);
Git.tree = (h, dir) => { const pre = dir + "/", ign = FS.read(h, pre + ".gitignore") || ""; const out = {}; for (const k of Object.keys(h.fs)) if (k.startsWith(pre) && h.fs[k].t === "f") { const rel = k.slice(pre.length); if (!Git.ignored(null, ign, rel)) out[rel] = h.fs[k].c; } return out; };
Git.sha = (w, seed) => [0, 1, 2, 3, 4].map(i => Sim.hash(i + seed + w.tick)).join("");
Git.head = r => r.branches[r.branch] || null;
Git.snap = (store, sha) => (sha && store[sha] ? store[sha].files : {});
Git.ancestors = (store, sha) => { const out = new Set(); while (sha && store[sha] && !out.has(sha)) { out.add(sha); sha = store[sha].parent; } return out; };
Git.checkoutFiles = (h, dir, from, to) => { for (const p of Object.keys(from)) if (!(p in to)) FS.rm(h, dir + "/" + p); for (const [p, c] of Object.entries(to)) FS.write(h, dir + "/" + p, c, { o: h.fs[dir]?.o || "root" }); };
Git.commit = (w, r, files, msg, author = "dev") => {
  const parent = Git.head(r); const sha = Git.sha(w, JSON.stringify(files) + msg + parent);
  r.commits[sha] = { sha, parent, msg, files: { ...files }, author, t: w.tick };
  r.branches[r.branch] = sha; return sha;
};
Sim.ensureGh = w => {
  if (!w.gh) w.gh = { owner: "you", name: "catshop", repo: "you/catshop", commits: {}, branches: {}, prs: [], secrets: {}, vars: {}, protection: {}, runs: [], envs: { staging: { reviewers: [] }, production: { reviewers: ["you"] } }, nextRun: 1, nextPr: 1, perms: "read" };
  return w.gh;
};
const WORKFLOW_DIR = ".github/workflows";
Object.assign(Sim.cmds, {
  git(x, a) {
    const h = x.h, w = x.w; const [cmd, ...r] = a;
    if (!cmd) { x.print("usage: git [--version] <command> [<args>]\n\n   init, clone, add, commit, status, log, diff, switch, branch, push, pull, revert, reset, stash, remote, show"); return 1; }
    if (cmd === "--version" || cmd === "version") { x.print("git version 2.43.0"); return 0; }
    if (cmd === "init") { const dir = Sim.resolvePath(x.f, r.filter(s => !s.startsWith("-"))[0] || "."); h.repos = h.repos || {}; if (h.repos[dir]) { x.print(`Reinitialized existing Git repository in ${dir}/.git/`); return 0; } h.repos[dir] = { branch: "main", branches: { main: null }, commits: {}, staged: {}, remote: null }; FS.mkdir(h, dir + "/.git", { o: x.user }); x.print(`Initialized empty Git repository in ${dir}/.git/`); return 0; }
    if (cmd === "config") { if (r.includes("--list") || r.includes("-l")) x.print("user.name=dev\nuser.email=dev@catshop.example\ninit.defaultbranch=main"); return 0; }
    if (cmd === "clone") { const url = r.filter(s => !s.startsWith("-"))[0] || ""; const gh = w.gh; if (!gh || !/github\.com[/:]you\/catshop/.test(url)) { x.error(`Cloning into '${Sim.basename(url).replace(/\.git$/, "")}'...\nERROR: Repository not found.\nfatal: Could not read from remote repository.`); return 128; } const dir = Sim.resolvePath(x.f, r.filter(s => !s.startsWith("-"))[1] || "catshop"); if (FS.get(h, dir) && FS.ls(h, dir).length) { x.error(`fatal: destination path '${Sim.basename(dir)}' already exists and is not an empty directory.`); return 128; } h.repos = h.repos || {}; const repo = h.repos[dir] = { branch: "main", branches: { main: gh.branches.main || null }, commits: JSON.parse(JSON.stringify(gh.commits)), staged: {}, remote: { name: "origin", url }, up: { main: gh.branches.main } }; FS.mkdir(h, dir + "/.git", { o: x.user }); Git.checkoutFiles(h, dir, {}, Git.snap(repo.commits, repo.branches.main)); x.print(`Cloning into '${Sim.basename(dir)}'...\nremote: Enumerating objects: ${Object.keys(gh.commits).length * 7}, done.\nReceiving objects: 100%, done.`); return 0; }
    const found = Git.repoAt(h, x.f.cwd); if (!found) { x.error("fatal: not a git repository (or any of the parent directories): .git"); return 128; }
    const { dir, r: repo } = found, store = repo.commits;
    const headFiles = () => Git.snap(store, Git.head(repo));
    const work = () => Git.tree(h, dir);
    const changes = () => { const hf = headFiles(), wf = work(), st = repo.staged; const out = { staged: [], unstaged: [], untracked: [] }; const idx = { ...hf, ...st }; for (const k of Object.keys(idx)) if (idx[k] === null) delete idx[k];
      for (const p of new Set([...Object.keys(hf), ...Object.keys(st)])) { if (p in st && st[p] !== hf[p]) out.staged.push([st[p] === null ? "deleted" : p in hf ? "modified" : "new file", p]); }
      for (const p of Object.keys(idx)) { if (!(p in wf)) out.unstaged.push(["deleted", p]); else if (wf[p] !== idx[p]) out.unstaged.push(["modified", p]); }
      for (const p of Object.keys(wf)) if (!(p in idx)) out.untracked.push(p); return out; };
    const relOf = p => Sim.resolvePath(x.f, p).slice(dir.length + 1);
    switch (cmd) {
      case "status": {
        const c = changes(); const short = r.includes("-s") || r.includes("--short");
        if (short) { c.staged.forEach(([k, p]) => x.print(`${k[0] === "n" ? "A" : k[0] === "d" ? "D" : "M"}  ${p}`)); c.unstaged.forEach(([k, p]) => x.print(` ${k[0] === "d" ? "D" : "M"} ${p}`)); c.untracked.forEach(p => x.print(`?? ${p}`)); return 0; }
        x.print(`On branch ${repo.branch}`);
        if (repo.remote && repo.up && repo.up[repo.branch] !== undefined) { const ahead = [...Git.ancestors(store, Git.head(repo))].filter(s => !Git.ancestors(store, repo.up[repo.branch]).has(s)).length; const behind = [...Git.ancestors(store, repo.up[repo.branch])].filter(s => !Git.ancestors(store, Git.head(repo)).has(s)).length; const pl = n => `${n} commit${n > 1 ? "s" : ""}`;
          x.print(ahead && behind ? `Your branch and 'origin/${repo.branch}' have diverged,\nand have ${ahead} and ${behind} different commits each, respectively.\n  (use "git pull" if you want to integrate the remote branch with yours)` : behind ? `Your branch is behind 'origin/${repo.branch}' by ${pl(behind)}, and can be fast-forwarded.\n  (use "git pull" to update your local branch)` : ahead ? `Your branch is ahead of 'origin/${repo.branch}' by ${pl(ahead)}.\n  (use "git push" to publish your local commits)` : `Your branch is up to date with 'origin/${repo.branch}'.`); }
        if (!Git.head(repo)) x.print("\nNo commits yet");
        if (c.staged.length) x.print("\nChanges to be committed:\n  (use \"git restore --staged <file>...\" to unstage)\n" + c.staged.map(([k, p]) => C.green(`\t${(k + ":").padEnd(12)}${p}`)).join("\n"));
        if (c.unstaged.length) x.print("\nChanges not staged for commit:\n  (use \"git add <file>...\" to update what will be committed)\n" + c.unstaged.map(([k, p]) => C.red(`\t${(k + ":").padEnd(12)}${p}`)).join("\n"));
        if (c.untracked.length) x.print("\nUntracked files:\n  (use \"git add <file>...\" to include in what will be committed)\n" + c.untracked.map(p => C.red("\t" + p)).join("\n"));
        if (!c.staged.length && !c.unstaged.length && !c.untracked.length) x.print("nothing to commit, working tree clean");
        return 0;
      }
      case "add": {
        const wf = work(), hf = headFiles(); const all = r.some(s => s === "." || s === "-A" || s === "--all");
        const paths = all ? [...new Set([...Object.keys(wf), ...Object.keys(hf), ...Object.keys(repo.staged)])] : r.filter(s => !s.startsWith("-")).flatMap(p => { const rel = relOf(p); return Object.keys({ ...wf, ...hf }).filter(k => k === rel || k.startsWith(rel + "/") || rel === ""); });
        if (!all && !paths.length && r.length) { x.error(`fatal: pathspec '${r[r.length - 1]}' did not match any files`); return 128; }
        for (const p of paths) { if (p in wf) repo.staged[p] = wf[p]; else if (p in hf) repo.staged[p] = null; }
        return 0;
      }
      case "restore": { const st = r.includes("--staged"); for (const p of r.filter(s => !s.startsWith("-"))) { const rel = relOf(p); if (st) delete repo.staged[rel]; else if (rel in headFiles()) FS.write(h, dir + "/" + rel, headFiles()[rel]); } return 0; }
      case "commit": {
        const [f] = flags(r, "m: message:"); const msg = f.m || (typeof f.message === "string" ? f.message : "");
        if (f.a || f.all) for (const [k, p] of changes().unstaged) repo.staged[p] = k === "deleted" ? null : work()[p];
        if (!msg) { x.error("Aborting commit due to empty commit message.\n" + C.dim("(use: git commit -m \"what you changed\")")); return 1; }
        const st = repo.staged; const hf = headFiles(); if (!Object.keys(st).some(p => st[p] !== hf[p])) { x.print(`On branch ${repo.branch}\nnothing to commit, working tree clean`); return 1; }
        const files = { ...hf }; for (const [p, c] of Object.entries(st)) { if (c === null) delete files[p]; else files[p] = c; }
        const n = Object.keys(st).length; repo.staged = {};
        const sha = Git.commit(w, repo, files, msg);
        x.print(`[${repo.branch}${Object.keys(store).length === 1 ? " (root-commit)" : ""} ${sha.slice(0, 7)}] ${msg}\n ${n} file${n > 1 ? "s" : ""} changed`);
        return 0;
      }
      case "log": {
        const one = r.includes("--oneline"); const n = Number((r.find(s => /^-\d+$/.test(s)) || "-20").slice(1)) || Number(r[r.indexOf("-n") + 1]) || 20;
        let sha = Git.head(repo), i = 0; if (!sha) { x.error(`fatal: your current branch '${repo.branch}' does not have any commits yet`); return 128; }
        const remoteHead = repo.up && repo.up[repo.branch];
        while (sha && store[sha] && i++ < n) { const c = store[sha]; const deco = [sha === Git.head(repo) ? `HEAD -> ${repo.branch}` : null, sha === remoteHead ? `origin/${repo.branch}` : null].filter(Boolean).join(", "); x.print(one ? `${C.yellow(sha.slice(0, 7))}${deco ? C.yellow(" (") + C.cyan(deco) + C.yellow(")") : ""} ${c.msg}` : `${C.yellow("commit " + sha)}${deco ? " (" + deco + ")" : ""}\nAuthor: ${c.author} <${c.author}@catshop.example>\nDate:   ${Sim.fmtDate(SIM_BASE + c.t * SIM_TICK_MS)}\n\n    ${c.msg}\n`); sha = c.parent; }
        return 0;
      }
      case "show": { const opt = r.filter(v => v.startsWith("-")), ref = r.find(v => !v.startsWith("-")) || "HEAD"; const sha = Git.resolve(repo, ref); const c = store[sha]; if (!c) { x.error(`fatal: bad object ${ref}`); return 128; }
        x.print(`${C.yellow("commit " + c.sha)}\nAuthor: ${c.author}\n\n    ${c.msg}\n`); const before = Git.snap(store, c.parent);
        if (opt.includes("--stat") || opt.includes("--name-only")) { const ch = [...new Set([...Object.keys(before), ...Object.keys(c.files)])].filter(f => before[f] !== c.files[f]).sort(); if (opt.includes("--name-only")) { x.print(ch.join("\n")); return 0; } let add = 0, del = 0; const rows = ch.map(f => { const a = (before[f] || "").split("\n"), b = (c.files[f] || "").split("\n"); const A = new Set(a), B = new Set(b); const p = b.filter(l => !A.has(l)).length, m = a.filter(l => !B.has(l)).length; add += p; del += m; return ` ${f.padEnd(Math.max(...ch.map(n => n.length)))} | ${String(p + m).padStart(3)} ${C.green("+".repeat(Math.min(p, 20)))}${C.red("-".repeat(Math.min(m, 20)))}`; }); x.print(rows.join("\n") + `\n ${ch.length} file${ch.length === 1 ? "" : "s"} changed, ${add} insertion${add === 1 ? "" : "s"}(+), ${del} deletion${del === 1 ? "" : "s"}(-)`); return 0; }
        Git.printDiff(x, before, c.files); return 0; }
      case "diff": { const staged = r.includes("--staged") || r.includes("--cached"); const hf = headFiles(); const idx = { ...hf, ...repo.staged }; Git.printDiff(x, staged ? hf : idx, staged ? idx : work(), r.includes("--stat")); return 0; }
      case "branch": { if (r.length && !r[0].startsWith("-")) { if (repo.branches[r[0]] !== undefined) { x.error(`fatal: a branch named '${r[0]}' already exists`); return 128; } repo.branches[r[0]] = Git.head(repo); return 0; } Object.keys(repo.branches).forEach(b => x.print(b === repo.branch ? C.green("* " + b) : "  " + b)); return 0; }
      case "switch": case "checkout": {
        const create = r.includes("-c") || r.includes("-b"); const name = r.filter(s => !s.startsWith("-"))[0];
        if (!name) { x.error("fatal: missing branch or commit argument"); return 128; }
        if (create) { if (repo.branches[name] !== undefined) { x.error(`fatal: a branch named '${name}' already exists`); return 128; } repo.branches[name] = Git.head(repo); repo.branch = name; x.print(`Switched to a new branch '${name}'`); return 0; }
        if (repo.branches[name] === undefined) { const remote = w.gh && w.gh.branches[name]; if (!remote) { x.error(`fatal: invalid reference: ${name}`); return 128; } repo.branches[name] = remote; }
        const c = changes(); if (c.unstaged.length || c.staged.length) { x.error(`error: Your local changes to the following files would be overwritten by checkout:\n\t${[...c.unstaged, ...c.staged].map(z => z[1]).join("\n\t")}\nPlease commit your changes or stash them before you switch branches.\nAborting`); return 1; }
        Git.checkoutFiles(h, dir, headFiles(), Git.snap(store, repo.branches[name])); repo.branch = name; x.print(`Switched to branch '${name}'`); return 0;
      }
      case "remote": {
        if (r[0] === "add") { repo.remote = { name: r[1], url: r[2] }; repo.up = repo.up || {}; return 0; }
        if (r[0] === "-v" || !r.length) { if (repo.remote) x.print(`${repo.remote.name}\t${repo.remote.url} (fetch)\n${repo.remote.name}\t${repo.remote.url} (push)`); return 0; }
        if (r[0] === "set-url") { repo.remote.url = r[2]; return 0; }
        return 1;
      }
      case "push": return Git.push(x, repo, dir, r);
      case "pull": case "fetch": {
        const gh = w.gh; if (!repo.remote || !gh) { x.error("fatal: No configured push destination."); return 128; }
        Object.assign(store, JSON.parse(JSON.stringify(gh.commits))); repo.up = repo.up || {};
        for (const b of Object.keys(gh.branches)) repo.up[b] = gh.branches[b];
        if (cmd === "fetch") return 0;
        const remote = gh.branches[repo.branch]; const local = Git.head(repo);
        if (!remote || remote === local) { x.print("Already up to date."); const open = (gh.prs || []).filter(p => p.state === "OPEN" && p.base === repo.branch); if (open.length) x.print(C.dim(`[sim] Pull request #${open[0].number} (${open[0].head}) is still open, so nothing new is on ${repo.branch} yet. Merge it first: gh pr merge ${open[0].number} --squash --delete-branch`)); return 0; }
        if (local && !Git.ancestors(store, remote).has(local)) {
          const mine = [...Git.ancestors(store, local)].filter(c => !Git.ancestors(store, remote).has(c)).reverse(); // oldest first
          if (r.includes("--ff-only")) { x.error("hint: Diverging branches can't be fast-forwarded, you need to either:\nhint:\nhint: \tgit merge --no-ff\nhint:\nhint: or:\nhint:\nhint: \tgit rebase\nfatal: Not possible to fast-forward, aborting."); return 128; }
          if (!r.includes("--rebase") && !r.includes("-r")) { x.error("hint: You have divergent branches and need to specify how to reconcile them.\nhint: You can do so by running one of the following commands sometime before\nhint: your next pull:\nhint:\nhint:   git config pull.rebase false  # merge\nhint:   git config pull.rebase true   # rebase\nhint:   git config pull.ff only       # fast-forward only\nfatal: Need to specify how to reconcile divergent branches.\n" + C.dim(`[sim] Your ${repo.branch} has ${mine.length} commit${mine.length === 1 ? "" : "s"} that GitHub's ${repo.branch} doesn't. If they were already merged through a PR (a squash merge makes a new commit), throw your copies away: git reset --hard origin/${repo.branch}. To keep them on top of GitHub's version: git pull --rebase`)); return 128; }
          { const c = changes(); if (c.staged.length || c.unstaged.length) { x.error("error: cannot pull with rebase: You have unstaged changes.\nerror: Please commit or stash them."); return 128; } }
          // rebase: replay each of your commits on top of the remote; ones whose changes are already there are dropped
          let base = remote, files = Git.snap(store, remote);
          for (const sha of mine) {
            const c = store[sha], before = Git.snap(store, c.parent), next = { ...files };
            for (const p of new Set([...Object.keys(before), ...Object.keys(c.files)])) { if (before[p] === c.files[p]) continue; if (p in c.files) next[p] = c.files[p]; else delete next[p]; }
            if (JSON.stringify(next) === JSON.stringify(files)) { x.print(`warning: skipped previously applied commit ${sha.slice(0, 7)}`); continue; }
            const ns = Git.sha(w, JSON.stringify(next) + c.msg + base); store[ns] = { sha: ns, parent: base, msg: c.msg, files: next, author: c.author, t: w.tick }; base = ns; files = next;
          }
          Git.checkoutFiles(h, dir, headFiles(), files); repo.branches[repo.branch] = base;
          x.print(`Successfully rebased and updated refs/heads/${repo.branch}.`); return 0;
        }
        { const hf = headFiles(), rf = Git.snap(store, remote), c = changes(); const clash = [...c.staged, ...c.unstaged].map(z => z[1]).filter(p => hf[p] !== rf[p]);
          if (clash.length) { x.error(`error: Your local changes to the following files would be overwritten by merge:\n\t${clash.join("\n\t")}\nPlease commit your changes or stash them before you merge.\nAborting`); return 1; }
          const wf = work(); Git.checkoutFiles(h, dir, hf, rf); for (const [k, p] of c.unstaged) if (k !== "deleted") FS.write(h, dir + "/" + p, wf[p], { o: h.fs[dir]?.o || x.user }); }
        repo.branches[repo.branch] = remote;
        x.print(`Updating ${(local || "0000000").slice(0, 7)}..${remote.slice(0, 7)}\nFast-forward`); return 0;
      }
      case "revert": {
        const sha = Git.resolve(repo, r.filter(s => !s.startsWith("-"))[0]); const c = store[sha]; if (!c) { x.error(`fatal: bad revision '${r[0]}'`); return 128; }
        const before = Git.snap(store, c.parent), files = { ...headFiles() };
        for (const p of new Set([...Object.keys(before), ...Object.keys(c.files)])) { if (before[p] === c.files[p]) continue; if (p in before) files[p] = before[p]; else delete files[p]; }
        Git.checkoutFiles(h, dir, headFiles(), files);
        const nsha = Git.commit(w, repo, files, `Revert "${c.msg}"`);
        x.print(`[${repo.branch} ${nsha.slice(0, 7)}] Revert "${c.msg}"\n 1 file changed`); return 0;
      }
      case "reset": {
        const hard = r.includes("--hard"), soft = r.includes("--soft"); const args = r.filter(s => !s.startsWith("-") && s !== "--");
        // git reset <file>: unstage it
        if (args.length && !hard && !soft && !store[Git.resolve(repo, args[0])]) { for (const p of args) delete repo.staged[relOf(p)]; return 0; }
        const sha = Git.resolve(repo, args[0] || "HEAD"); if (!store[sha]) { x.error(`fatal: ambiguous argument '${args[0]}': unknown revision or path not in the working tree.`); return 128; }
        const oldIdx = { ...headFiles(), ...repo.staged }, target = Git.snap(store, sha);
        if (hard) Git.checkoutFiles(h, dir, work(), target);
        repo.branches[repo.branch] = sha; repo.staged = {};
        if (soft) for (const p of new Set([...Object.keys(oldIdx), ...Object.keys(target)])) { const v = oldIdx[p] === undefined ? null : oldIdx[p]; if (v !== (target[p] ?? null)) repo.staged[p] = v; }
        if (hard) x.print(`HEAD is now at ${sha.slice(0, 7)} ${store[sha].msg}`);
        else if (!soft) { const c = changes(); if (c.unstaged.length) x.print("Unstaged changes after reset:\n" + c.unstaged.map(([k, p]) => `${k[0] === "d" ? "D" : "M"}\t${p}`).join("\n")); }
        return 0;
      }
      case "stash": {
        repo.stash = repo.stash || []; const sub = r[0] && !r[0].startsWith("-") ? r[0] : "push"; const rest = sub === r[0] ? r.slice(1) : r;
        const hf = headFiles(), head = Git.head(repo); const label = e => e.msg ? `On ${e.branch}: ${e.msg}` : `WIP on ${e.branch}: ${(e.base || "0000000").slice(0, 7)} ${store[e.base] ? store[e.base].msg : ""}`;
        const pick = () => { const ref = rest.find(v => !v.startsWith("-")); const n = ref ? Number((ref.match(/\{(\d+)\}/) || [, ref])[1]) : 0; return Number.isInteger(n) && repo.stash[n] ? n : -1; };
        if (sub === "push" || sub === "save") {
          if (!head) { x.error("You do not have the initial commit yet"); return 1; }
          const [f] = flags(rest, "m: message:"); const withU = rest.includes("-u") || rest.includes("--include-untracked") || rest.includes("-a") || rest.includes("--all");
          const c = changes(); const paths = [...c.staged, ...c.unstaged].map(z => z[1]).concat(withU ? c.untracked : []);
          if (!paths.length) { x.print("No local changes to save"); return 1; }
          const wf = work(), files = {}; for (const p of new Set(paths)) files[p] = p in wf ? wf[p] : null;
          const e = { base: head, branch: repo.branch, msg: f.m || f.message || (sub === "save" ? rest.filter(v => !v.startsWith("-")).join(" ") : "") || "", files, staged: { ...repo.staged }, id: Git.sha(w, JSON.stringify(files) + w.tick + repo.stash.length) };
          const keep = {}; for (const p of Object.keys(wf)) if (!(p in hf) && !(withU && p in files) && !(p in repo.staged)) keep[p] = wf[p];
          Git.checkoutFiles(h, dir, wf, { ...hf, ...keep }); repo.staged = {}; repo.stash.unshift(e);
          x.print(`Saved working directory and index state ${label(e)}`); return 0;
        }
        if (sub === "list") { repo.stash.forEach((e, i) => x.print(`stash@{${i}}: ${label(e)}`)); return 0; }
        if (sub === "clear") { repo.stash = []; return 0; }
        if (!repo.stash.length) { x.error("No stash entries found."); return 1; }
        const i = pick(); if (i < 0) { x.error(`error: ${rest.find(v => !v.startsWith("-"))} is not a valid reference`); return 1; } const e = repo.stash[i];
        if (sub === "drop") { repo.stash.splice(i, 1); x.print(`Dropped refs/stash@{${i}} (${e.id})`); return 0; }
        if (sub === "show") { const before = Git.snap(store, e.base), after = { ...before }; for (const [p, v] of Object.entries(e.files)) { if (v === null) delete after[p]; else after[p] = v; } if (rest.includes("-p") || rest.includes("--patch")) Git.printDiff(x, before, after); else Object.keys(e.files).forEach(p => x.print(` ${p} | ${e.files[p] === null ? "deleted" : p in before ? "modified" : "new file"}`)); return 0; }
        if (sub === "pop" || sub === "apply") {
          const wf = work(); const clash = Object.keys(e.files).filter(p => (p in wf ? wf[p] : undefined) !== (p in hf ? hf[p] : undefined) && wf[p] !== e.files[p]);
          if (clash.length) { x.error(`error: Your local changes to the following files would be overwritten by merge:\n\t${clash.join("\n\t")}\nPlease commit your changes or stash them before you merge.\nAborting`); x.print(C.dim("The stash entry is kept in case you need it again.")); return 1; }
          for (const [p, v] of Object.entries(e.files)) { if (v === null) { if (p in wf) FS.rm(h, dir + "/" + p); } else FS.write(h, dir + "/" + p, v, { o: h.fs[dir]?.o || x.user }); }
          // like git without --index: new files stay staged, other changes come back unstaged
          for (const [p, v] of Object.entries(e.staged)) if (v !== null && !(p in hf)) repo.staged[p] = v; if (rest.includes("--index")) Object.assign(repo.staged, e.staged);
          Sim.cmds.git(x, ["status"]);
          if (sub === "pop") { repo.stash.splice(i, 1); x.print(`Dropped refs/stash@{${i}} (${e.id})`); }
          return 0;
        }
        x.error(`error: unknown subcommand: \`${sub}\``); return 1;
      }
      case "rev-parse": { const sha = Git.resolve(repo, r.filter(s => !s.startsWith("-"))[0] || "HEAD"); x.print(r.includes("--short") ? sha.slice(0, 7) : sha); return 0; }
      default: x.error(`git: '${cmd}' is not a git command. See 'git --help'.`); return 1;
    }
  }
});
Git.resolve = (repo, ref) => {
  if (!ref || ref === "HEAD" || ref === "@") return Git.head(repo);
  // REF~N and REF^ walk back through parents
  const back = ref.match(/^(.+?)(?:~(\d*)|(\^+))$/); if (back) { let s = Git.resolve(repo, back[1]); const n = back[3] ? back[3].length : Number(back[2] || 1); for (let i = 0; i < n && s; i++) s = repo.commits[s] ? repo.commits[s].parent : null; return s; }
  // origin/main and @{u}: where the remote branch was at the last fetch
  const rm = ref.match(/^(?:origin|remotes\/origin|refs\/remotes\/origin)\/(.+)$/); if (rm) return (repo.up || {})[rm[1]] || null;
  if (ref === "@{u}" || ref === "@{upstream}") return (repo.up || {})[repo.branch] || null;
  if (repo.branches[ref]) return repo.branches[ref]; return Object.keys(repo.commits).find(s => s.startsWith(ref)) || null; };
Git.printDiff = (x, a, b, stat) => {
  for (const p of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    if (a[p] === b[p]) continue;
    const A = (a[p] || "").split("\n"), B = (b[p] || "").split("\n");
    const del = A.filter(l => !B.includes(l)), add = B.filter(l => !A.includes(l));
    if (stat) { x.print(` ${p} | ${del.length + add.length} ${C.green("+".repeat(Math.min(20, add.length)))}${C.red("-".repeat(Math.min(20, del.length)))}`); continue; }
    x.print(C.bold(`diff --git a/${p} b/${p}`) + (p in a ? "" : "\nnew file mode 100644") + `\n--- ${p in a ? "a/" + p : "/dev/null"}\n+++ ${p in b ? "b/" + p : "/dev/null"}\n${C.cyan("@@ @@")}`);
    del.slice(0, 20).forEach(l => x.print(C.red("-" + l))); add.slice(0, 20).forEach(l => x.print(C.green("+" + l)));
  }
};
Git.push = (x, repo, dir, r) => {
  const w = x.w; const gh = Sim.ensureGh(w);
  if (!repo.remote) { x.error("fatal: No configured push destination.\nEither specify the URL from the command-line or configure a remote repository using\n\n    git remote add <name> <url>\n\nand then push using the remote name\n\n    git push <name>"); return 128; }
  const ops = r.filter(s => !s.startsWith("-")); const force = r.includes("--force") || r.includes("-f");
  const branch = (!ops[1] || ops[1] === "HEAD" ? repo.branch : ops[1]).replace(/^HEAD:/, "").split(":").pop();
  const local = repo.branches[repo.branch]; if (!local) { x.error(`error: src refspec ${branch} does not match any\nerror: failed to push some refs to '${repo.remote.url}'`); return 1; }
  const remote = gh.branches[branch];
  Object.assign(gh.commits, JSON.parse(JSON.stringify(repo.commits)));
  if (remote === local) { x.print("Everything up-to-date"); return 0; }
  if (remote && !Git.ancestors(gh.commits, local).has(remote) && !force) { x.error(`To ${repo.remote.url}\n ${C.red("! [rejected]")}        ${repo.branch} -> ${branch} (fetch first)\nerror: failed to push some refs to '${repo.remote.url}'\nhint: Updates were rejected because the remote contains work that you do not\nhint: have locally. Integrate the remote changes (e.g. 'git pull ...') before pushing again.`); return 1; }
  if (x.h.kind === "runner") { const p = (x.h.ghRun || {}).perms; const ok = p && (p === "write-all" || (typeof p === "object" && p.contents === "write")); if (!ok) { x.error(`remote: Permission to ${gh.repo}.git denied to github-actions[bot].\nfatal: unable to access 'https://github.com/${gh.repo}/': The requested URL returned error: 403\n${C.dim("(give the job  permissions: contents: write)")}`); return 128; } }
  const prot = gh.protection[branch];
  if (prot && prot.requirePR && x.h.kind !== "runner" && !(x.h.kind === "runner" && prot.allowBots)) { x.error(`remote: error: GH006: Protected branch update failed for refs/heads/${branch}.\nremote: error: Changes must be made through a pull request.\nTo ${repo.remote.url}\n ${C.red("! [remote rejected]")} ${repo.branch} -> ${branch} (protected branch hook declined)\nerror: failed to push some refs to '${repo.remote.url}'`); return 1; }
  gh.branches[branch] = local; repo.up = repo.up || {}; repo.up[branch] = local;
  x.print(`Enumerating objects: 7, done.\nWriting objects: 100% (4/4), 612 bytes | 612.00 KiB/s, done.\nTo ${repo.remote.url}\n   ${(remote || "0000000").slice(0, 7)}..${local.slice(0, 7)}  ${repo.branch} -> ${branch}`);
  if (!remote && branch !== "main") x.print(`remote:\nremote: Create a pull request for '${branch}' on GitHub by visiting:\nremote:      https://github.com/${gh.repo}/pull/new/${branch}\nremote:`);
  Sim.fx(w, { type: "packet", path: [Sim.mapId(w, x.h), "github"], ok: true, label: "push" });
  let n = x.h.kind === "runner" ? 0 : Sim.gha.trigger(w, "push", branch, local); // pushes made with GITHUB_TOKEN don't start new runs
  if (x.h.kind !== "runner") for (const p of (gh.prs || []).filter(p => p.state === "OPEN" && p.head === branch)) n += Sim.gha.trigger(w, "pull_request", branch, local, { pr: p.number });
  if (n) x.print(C.dim(`(GitHub Actions: ${n} workflow run${n > 1 ? "s" : ""} started. Watch with gh run watch, or the Pipeline tab.)`));
  return 0;
};

/* ---------- GitHub Actions ---------- */
const GHA = Sim.gha = {};
GHA.workflows = files => Object.entries(files).filter(([p]) => p.startsWith(WORKFLOW_DIR + "/") && /\.ya?ml$/.test(p)).map(([p, t]) => { const y = Parse.yaml(t); return { path: p, ok: y.ok, err: y.ok ? null : `${y.error} (line ${y.line})`, doc: y.ok ? y.value || {} : null }; });
GHA.matches = (doc, event, branch) => {
  const on = doc.on ?? doc.true; if (!on) return false;
  const evs = typeof on === "string" ? { [on]: null } : Array.isArray(on) ? Object.fromEntries(on.map(e => [e, null])) : on;
  if (!(event in evs)) return false;
  const f = evs[event]; if (!f) return true;
  const glob = (b, name) => { b = String(b); if (b === name) return true; if (!b.includes("*")) return false; return new RegExp("^" + b.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "\u0000").replace(/\*/g, "[^/]*").replace(/\u0000/g, ".*") + "$").test(name); };
  if (f.branches && ![].concat(f.branches).some(b => glob(b, branch))) return false;
  if (f["branches-ignore"] && [].concat(f["branches-ignore"]).some(b => glob(b, branch))) return false;
  return true;
};
GHA.trigger = (w, event, branch, sha, extra = {}) => {
  const gh = Sim.ensureGh(w), files = Git.snap(gh.commits, sha); let n = 0;
  // for pull requests, the branches: filter is about the branch the PR merges INTO (usually main), like on GitHub
  const pr = event === "pull_request" && extra.pr ? (gh.prs || []).find(p => p.number === extra.pr) : null;
  const filterBranch = pr ? pr.base : branch;
  for (const wf of GHA.workflows(files)) {
    if (!wf.ok) { gh.runs.unshift({ id: gh.nextRun++, name: wf.path.split("/").pop(), path: wf.path, event, branch, sha, status: "completed", conclusion: "failure", jobs: [], t: w.tick, error: `Invalid workflow file: ${wf.path}\n${wf.err}` }); n++; continue; }
    if (!GHA.matches(wf.doc, event, filterBranch)) continue;
    const jobs = Object.entries(wf.doc.jobs || {}).map(([id, j]) => ({ id, name: (j && j.name) || id, needs: [].concat((j && j.needs) || []), env: j && j.environment ? (typeof j.environment === "string" ? j.environment : j.environment.name) : null, def: j || {}, status: "queued", conclusion: null, steps: [], log: [] }));
    gh.runs.unshift({ id: gh.nextRun++, name: wf.doc.name || wf.path.split("/").pop(), path: wf.path, event, branch, sha, status: "queued", conclusion: null, jobs, t: w.tick, perms: wf.doc.permissions || null, env: wf.doc.env || {}, pr: extra.pr || null });
    n++;
  }
  if (gh.runs.length > 15) gh.runs.length = 15;
  return n;
};
GHA.ctxExpr = (run, w, extra = {}) => {
  const gh = w.gh;
  return (s, inIf) => String(s).replace(/\$\{\{\s*(.*?)\s*\}\}/g, (m, e) => GHA.evalExpr(e, run, w, extra)).replace(inIf ? /$^/ : /$^/, "");
};
GHA.lookup = (path, run, w, extra) => {
  const gh = w.gh; const ref = run.event === "pull_request" ? `refs/pull/${run.pr}/merge` : `refs/heads/${run.branch}`;
  const ctx = { github: { sha: run.sha, ref, ref_name: run.branch, repository: gh.repo, repository_owner: gh.owner, event_name: run.event, actor: "you", run_id: String(run.id), run_number: String(run.id), workspace: "/home/runner/work/catshop/catshop", head_ref: run.event === "pull_request" ? run.branch : "", base_ref: run.event === "pull_request" ? "main" : "" }, secrets: { ...gh.secrets, GITHUB_TOKEN: extra.token || "" }, vars: gh.vars, env: extra.env || {}, runner: { os: "Linux", temp: "/home/runner/work/_temp" }, job: { status: "success" }, steps: extra.steps || {}, needs: extra.needs || {} };
  let o = ctx; for (const k of path.split(".")) { if (o == null) return ""; o = o[k]; }
  return o == null ? "" : typeof o === "object" ? JSON.stringify(o) : String(o);
};
GHA.evalExpr = (e, run, w, extra) => {
  e = e.trim();
  const ors = e.split(/\s*\|\|\s*/); if (ors.length > 1) return String(ors.some(p => GHA.truthy(GHA.evalExpr(p, run, w, extra))));
  const ands = e.split(/\s*&&\s*/); if (ands.length > 1) return String(ands.every(p => GHA.truthy(GHA.evalExpr(p, run, w, extra))));
  if (e.startsWith("!")) return String(!GHA.truthy(GHA.evalExpr(e.slice(1), run, w, extra)));
  const cmp = e.match(/^(.+?)\s*(==|!=)\s*(.+)$/); if (cmp) { const a = GHA.evalExpr(cmp[1], run, w, extra), b = GHA.evalExpr(cmp[3], run, w, extra); return String(cmp[2] === "==" ? a === b : a !== b); }
  if (/^'.*'$/.test(e)) return e.slice(1, -1);
  if (e === "success()") return String(!extra.failed); if (e === "failure()") return String(!!extra.failed); if (e === "always()") return "true"; if (e === "cancelled()") return "false";
  const fn = e.match(/^(startsWith|contains|endsWith)\((.+),\s*(.+)\)$/); if (fn) { const a = GHA.evalExpr(fn[2], run, w, extra), b = GHA.evalExpr(fn[3], run, w, extra); return String(fn[1] === "startsWith" ? a.startsWith(b) : fn[1] === "endsWith" ? a.endsWith(b) : a.includes(b)); }
  if (e === "true" || e === "false") return e;
  return GHA.lookup(e, run, w, extra);
};
GHA.truthy = v => v !== "" && v !== "false" && v !== "0" && v !== "null";
GHA.runnerHost = w => {
  const h = Sim.mkHost(w, "gh-runner", { kind: "runner", ip: "192.0.2.100", os: "Ubuntu 24.04 (GitHub-hosted runner)", memMb: 16384, diskGb: 72, cpus: 4 });
  h.kind = "runner"; Sim.addUser(w, h, "runner", { groups: ["sudo", "docker"] });
  ["git", "curl", "openssh-client", "dnsutils", "nodejs", "trivy", "awscli", "kubectl", "helm", "gh", "jq", "pawku"].forEach(p => (h.pkgs[p] = true));
  Sim.docker.init(w, h); FS.mkdir(h, "/home/runner/work/catshop/catshop", { o: "runner" });
  return h;
};
Sim.mapIdBefore = Sim.mapId; Sim.mapId = (w, h) => (h && h.kind === "runner" ? "github" : Sim.mapIdBefore(w, h));
GHA.permsAllow = (run, scope, level, job) => { const p = job && job.def && job.def.permissions ? job.def.permissions : run.perms; if (p == null) return run.def === "write" || level === "read"; if (typeof p === "string") return p === "write-all" || (p === "read-all" && level === "read"); const v = p[scope]; return v === "write" || (level === "read" && v === "read"); };
// one tick: start runnable jobs, advance each running job by one step
Sim.tickers.push({ name: "actions", run(w) {
  const gh = w.gh; if (!gh) return;
  for (const run of gh.runs) {
    if (run.status === "completed") continue;
    if (run.status === "queued") { run.status = "in_progress"; continue; }
    for (const j of run.jobs) {
      if (j.status === "queued") {
        const deps = j.needs.map(n => run.jobs.find(z => z.id === n)).filter(Boolean);
        if (deps.some(d => d.conclusion && d.conclusion !== "success")) { j.status = "completed"; j.conclusion = "skipped"; j.skip = `a job it needs (${deps.filter(d => d.conclusion !== "success").map(d => d.name).join(", ")}) did not succeed`; continue; }
        if (deps.some(d => d.status !== "completed")) continue;
        const ifc = j.def.if; if (ifc && !GHA.truthy(GHA.evalExpr(String(ifc).replace(/^\$\{\{|\}\}$/g, ""), run, w, {}))) { j.status = "completed"; j.conclusion = "skipped"; j.skip = `if: ${String(ifc).trim()} is false for this ${run.event} run`; continue; }
        const env = j.env && gh.envs[j.env];
        if (env && env.reviewers && env.reviewers.length && !j.approved) { j.status = "waiting"; run.status = "waiting"; continue; }
        GHA.startJob(w, run, j); continue;
      }
      if (j.status === "waiting" && j.approved) { run.status = "in_progress"; GHA.startJob(w, run, j); continue; }
      if (j.status === "in_progress") GHA.stepJob(w, run, j);
    }
    if (run.jobs.every(j => j.status === "completed") || (run.jobs.length === 0)) {
      run.status = "completed"; run.conclusion = run.jobs.some(j => j.conclusion === "failure") ? "failure" : "success"; run.done = w.tick;
      Sim.fx(w, { type: "pipeline", ok: run.conclusion === "success", label: run.name });
      if (run.pr) { const pr = gh.prs.find(p => p.number === run.pr); if (pr && run.conclusion === "success" && gh.protection.main && gh.protection.main.approvals && !pr.approved) { pr.approved = true; pr.reviews.push({ by: "sam", state: "APPROVED", t: w.tick }); } }
    } else if (!run.jobs.some(j => j.status === "in_progress" || j.status === "queued") && run.jobs.some(j => j.status === "waiting")) run.status = "waiting";
  }
} });
GHA.startJob = (w, run, j) => {
  j.status = "in_progress"; j.started = w.tick;
  j.host = "gh-runner"; delete w.hosts["gh-runner"]; GHA.runnerHost(w); delete w.hosts["gh-runner"]; // fresh VM, kept off the world map
  j.vm = null; j.token = "ghs_" + Sim.b64(w, 32).replace(/[+/]/g, "x");
  const steps = (j.def.steps || []).map((s, i) => ({ i, name: s.name || (s.uses ? `Run ${s.uses}` : `Run ${String(s.run || "").split("\n")[0].slice(0, 50)}`), def: s, status: "queued", conclusion: null, log: [] }));
  j.steps = [{ name: "Set up job", status: "completed", conclusion: "success", log: [`Current runner version: '2.321.0'`, `Runner Image: ubuntu-24.04`, `GITHUB_TOKEN Permissions: ${run.perms ? JSON.stringify(run.perms) : "default (contents: read)"}`, ...(j.env ? [`Environment: ${j.env}`] : [])] }, ...steps];
  j.envVars = { ...run.env, ...(j.def.env || {}) }; j.outputs = {};
  j.runner = GHA.runnerHost(w); delete w.hosts["gh-runner"]; j.runner.ghRun = { perms: j.def.permissions || run.perms };
};
GHA.withRunner = (w, j, fn) => { w.hosts["gh-runner"] = j.runner; try { return fn(j.runner); } finally { j.runner = w.hosts["gh-runner"]; delete w.hosts["gh-runner"]; } };
GHA.stepJob = (w, run, j) => {
  // a step that builds an image or waits moves the clock itself: don't start or finish anything until it's done
  if (j.steps.some(z => z.status === "in_progress")) return;
  const s = j.steps.find(z => z.status === "queued");
  if (!s) { j.status = "completed"; j.conclusion = j.steps.some(z => z.conclusion === "failure") ? "failure" : "success"; j.finished = w.tick; if (j.env) GHA.deployRecord(w, run, j); delete j.runner; delete j.def; j.def = { permissions: null }; return; } // the runner VM is thrown away, like on GitHub
  const failed = j.steps.some(z => z.conclusion === "failure");
  const extra = { env: j.envVars, token: j.token, failed, steps: j.outputs };
  const ifc = s.def.if;
  const should = ifc ? GHA.truthy(GHA.evalExpr(String(ifc).replace(/^\$\{\{|\}\}$/g, ""), run, w, extra)) : !failed;
  if (!should) { s.status = "completed"; s.conclusion = "skipped"; return; }
  s.status = "in_progress";
  let r; try { r = GHA.withRunner(w, j, h => GHA.execStep(w, run, j, s, h, extra)); } catch (e) { r = { ok: false, log: [String(e && e.message || e)] }; }
  s.status = "completed"; s.conclusion = r.ok ? "success" : "failure"; s.log.push(...r.log.slice(-60));
  if (!r.ok) s.log.push(C.red(`Error: Process completed with exit code ${r.code || 1}.`));
};
GHA.sub = (s, run, w, extra) => String(s).replace(/\$\{\{\s*(.*?)\s*\}\}/g, (m, e) => GHA.evalExpr(e, run, w, extra));
GHA.shell = (w, h, j, script, env) => {
  const f = { host: "gh-runner", user: "runner", cwd: "/home/runner/work/catshop/catshop", env: { HOME: "/home/runner", USER: "runner", PATH: "/usr/bin:/bin", CI: "true", GITHUB_ACTIONS: "true", ...env } };
  const x = Sim.ctx(w, f); let code = 0;
  for (const line of String(script).split("\n")) { if (!line.trim() || line.trim().startsWith("#")) continue; x.print(C.cyan("+ " + line.trim())); try { code = Sim.runList(x, Sim.parseLine(line)); } catch (e) { x.error(e.message); code = 2; } if (code !== 0) break; if (w.pending) { w.pending = null; x.error("Error: the step waited for input (CI has no keyboard). Use flags like -y or --auto-approve."); code = 1; break; } }
  return { ok: code === 0, code, log: Sim.joinOut([...x.outBuf, ...x.errBuf]).split("\n").filter(l => l !== "") };
};
GHA.knownActions = /^(actions\/(checkout|setup-node|upload-artifact|download-artifact|cache)|docker\/(login-action|build-push-action|setup-buildx-action|setup-qemu-action|metadata-action)|aquasecurity\/trivy-action|appleboy\/ssh-action|aws-actions\/configure-aws-credentials|azure\/(setup-kubectl|setup-helm)|stefanzweifel\/git-auto-commit-action)@/;
GHA.execStep = (w, run, j, s, h, extra) => {
  const d = s.def, env = { ...j.envVars, ...(d.env || {}), GITHUB_SHA: run.sha, GITHUB_REF: GHA.lookup("github.ref", run, w, extra), GITHUB_REPOSITORY: w.gh.repo, GITHUB_REF_NAME: run.branch };
  for (const k of Object.keys(env)) env[k] = GHA.sub(env[k], run, w, extra);
  if (d.run) return GHA.shell(w, h, j, GHA.sub(d.run, run, w, extra), env);
  const uses = String(d.uses || ""), wi = {}; for (const [k, v] of Object.entries(d.with || {})) wi[k] = GHA.sub(v, run, w, extra);
  if (!GHA.knownActions.test(uses)) return { ok: false, log: [`Error: Unable to resolve action \`${uses}\`, repository or version not found`] };
  const name = uses.split("@")[0];
  const ws = "/home/runner/work/catshop/catshop";
  switch (name) {
    case "actions/checkout": { const files = Git.snap(w.gh.commits, run.sha); for (const [p, c] of Object.entries(files)) FS.write(h, `${ws}/${p}`, c, { o: "runner" }); h.repos = { [ws]: { branch: run.branch, branches: { [run.branch]: run.sha }, commits: JSON.parse(JSON.stringify(w.gh.commits)), staged: {}, remote: { name: "origin", url: `https://github.com/${w.gh.repo}` }, up: { [run.branch]: run.sha } } }; return { ok: true, log: [`Syncing repository: ${w.gh.repo}`, `HEAD is now at ${run.sha.slice(0, 7)} ${w.gh.commits[run.sha].msg}`] }; }
    case "actions/setup-node": return { ok: true, log: [`Attempting to download ${wi["node-version"] || "22"}...`, `Found in cache @ /opt/hostedtoolcache/node/22.11.0/x64`, "node: v22.11.0"] };
    case "actions/cache": case "actions/upload-artifact": case "actions/download-artifact": case "docker/setup-buildx-action": case "docker/setup-qemu-action": case "azure/setup-kubectl": case "azure/setup-helm": case "docker/metadata-action": return { ok: true, log: ["done"] };
    case "docker/login-action": {
      const reg = wi.registry || "docker.io";
      if (reg === "ghcr.io" && wi.password === j.token && !GHA.permsAllow(run, "packages", "write", j) && !GHA.permsAllow(run, "packages", "read", j)) return { ok: false, log: ["Logging into ghcr.io...", "Error: Error response from daemon: denied: denied"] };
      if (!wi.password) return { ok: false, log: ["Error: Username and password required"] };
      h.docker.logins[reg] = wi.username || "you"; return { ok: true, log: [`Logging into ${reg}...`, "Login Succeeded!"] };
    }
    case "docker/build-push-action": {
      const tags = String(wi.tags || "").split(/[\n,]/).map(t => t.trim()).filter(Boolean);
      const args = {}; String(wi["build-args"] || "").split("\n").forEach(l => { const i = l.indexOf("="); if (i > 0) args[l.slice(0, i).trim()] = l.slice(i + 1).trim(); });
      const x = Sim.ctx(w, { host: "gh-runner", user: "runner", cwd: ws, env: { HOME: "/home/runner" } });
      const code = Sim.docker.build(x, wi.context || ".", { tags: tags.length ? tags : [], args, file: wi.file });
      const log = Sim.joinOut([...x.outBuf, ...x.errBuf]).split("\n");
      if (code) return { ok: false, code, log };
      if (GHA.truthy(String(wi.push || "false"))) for (const t of tags) {
        const m = Sim.docker.normRef(t).match(/^([\w.-]+\.[\w]+)\/(.+):([^:]+)$/);
        if (!m) return { ok: false, log: [...log, `ERROR: failed to push ${t}: push access denied, repository does not exist or may require authorization`] };
        if (!h.docker.logins[m[1]]) return { ok: false, log: [...log, `ERROR: failed to push ${t}: unexpected status from POST request to https://${m[1]}/v2/${m[2]}/blobs/uploads/: 401 Unauthorized`] };
        if (m[1] === "ghcr.io" && !GHA.permsAllow(run, "packages", "write", j)) return { ok: false, log: [...log, `ERROR: failed to push ${t}: denied: installation not allowed to Write organization package`, C.dim("(add  permissions: packages: write  to the workflow or job)")] };
        Sim.registry.push(w, m[1] + "/" + m[2], m[3], Sim.docker.findImage(h.docker, t)); log.push(`pushed ${t}`);
      }
      return { ok: true, log };
    }
    case "aquasecurity/trivy-action": {
      const x = Sim.ctx(w, { host: "gh-runner", user: "runner", cwd: ws, env: {} });
      const argv = wi["scan-type"] === "config" || wi["scan-type"] === "fs" ? [wi["scan-type"], wi["scan-ref"] || "."] : ["image", wi["image-ref"] || ""];
      if (wi.severity) argv.push("--severity", wi.severity); if (wi["exit-code"]) argv.push("--exit-code", wi["exit-code"]);
      const code = Sim.cmds.trivy(x, argv); return { ok: code === 0, code, log: Sim.joinOut([...x.outBuf, ...x.errBuf]).split("\n") };
    }
    case "appleboy/ssh-action": {
      FS.write(h, "/home/runner/.ssh/id_deploy", (wi.key || "").replace(/\n?$/, "\n"), { o: "runner", m: 0o600 });
      const tmp = FS.read(h, "/home/runner/.ssh/id_deploy"); if (tmp && !FS.get(h, "/home/runner/.ssh/id_deploy.pub")) { const pub = Sim.keyPubFromPriv(w, tmp); if (pub) FS.write(h, "/home/runner/.ssh/id_deploy.pub", pub + "\n", { o: "runner" }); }
      const script = String(wi.script || "").split("\n").filter(Boolean).join(" && ");
      return GHA.shell(w, h, j, `ssh -i ~/.ssh/id_deploy -o StrictHostKeyChecking=no ${wi.port ? "-p " + wi.port + " " : ""}${wi.username}@${wi.host} '${script.replace(/'/g, "'\\''")}'`, env);
    }
    case "aws-actions/configure-aws-credentials": return Sim.aws && Sim.aws.ghaCreds ? Sim.aws.ghaCreds(w, run, j, h, wi) : { ok: false, log: ["AWS isn't set up in this world yet"] };
    case "stefanzweifel/git-auto-commit-action": return GHA.shell(w, h, j, `git add -A && git commit -m "${wi.commit_message || "Apply automatic changes"}" && git push origin HEAD:${run.branch}`, env);
  }
  return { ok: true, log: [] };
};
// private keys in the sim embed a pointer to their public half (so CI can use a pasted secret)
Sim.keyPubFromPriv = (w, priv) => { for (const h of Object.values(w.hosts)) for (const [k, n] of Object.entries(h.fs)) if (n.t === "f" && n.c && n.c.trim() === String(priv).trim() && h.fs[k + ".pub"]) return h.fs[k + ".pub"].c.trim(); return null; };
GHA.approveAll = w => { for (const run of (w.gh || { runs: [] }).runs) for (const j of run.jobs) if (j.status === "waiting") j.approved = true; };
GHA.approve = (w, id) => { const run = w.gh && w.gh.runs.find(r => r.id === Number(id)); if (!run) return false; run.jobs.filter(j => j.status === "waiting").forEach(j => (j.approved = true)); return true; };
GHA.deployRecord = (w, run, j) => { (w.gh.deployments = w.gh.deployments || []).push({ env: j.env, sha: run.sha, ok: j.conclusion === "success", t: w.tick, run: run.id }); };
Sim.ui.approve = (w, s) => GHA.approveAll(w);
// a simple "npm" so tests and installs behave
Sim.pkgs.pawku = { v: "1.4.2", size: "9.1 MB" };
Object.assign(Sim.cmds, {
  npm(x, a) {
    const cwd = x.f.cwd, pkg = FS.read(x.h, cwd + "/package.json");
    if (!pkg) { x.error(`npm error code ENOENT\nnpm error syscall open\nnpm error path ${cwd}/package.json\nnpm error enoent Could not read package.json`); return 254; }
    const sub = a[0];
    if (sub === "ci") { if (!FS.read(x.h, cwd + "/package-lock.json")) { x.error("npm error code EUSAGE\nnpm error The `npm ci` command can only install with an existing package-lock.json"); return 1; } x.print("\nadded 0 packages, and audited 1 package in 312ms\n\nfound 0 vulnerabilities"); return 0; }
    if (sub === "install" || sub === "i") { x.print("\nup to date, audited 1 package in 280ms\n\nfound 0 vulnerabilities"); return 0; }
    if (sub === "test" || sub === "t" || (sub === "run" && a[1] === "test")) {
      const tests = Object.keys(x.h.fs).filter(k => k.startsWith(cwd + "/test/") && k.endsWith(".js"));
      const failing = tests.filter(k => /assert\.(ok\(false|fail\()|BUG:test/.test(x.h.fs[k].c)) || (/BUG:test/.test(FS.read(x.h, cwd + "/server.js") || "") ? ["server"] : []);
      x.print(`\n> catshop@1.0.0 test\n> node --test\n`);
      tests.forEach(t => x.print(failing.includes(t) ? C.red(`✖ ${Sim.basename(t)} (1.2ms)\n  AssertionError [ERR_ASSERTION]: The expression evaluated to a falsy value`) : C.green(`✔ ${Sim.basename(t)} (0.6ms)`)));
      x.print(`ℹ tests ${tests.length}\nℹ pass ${tests.length - failing.length}\nℹ fail ${failing.length}`);
      return failing.length ? 1 : 0;
    }
    if (sub === "start" || (sub === "run" && a[1] === "start")) return Sim.cmds.node(x, ["server.js"]);
    if (sub === "-v" || sub === "--version") { x.print("10.9.0"); return 0; }
    x.print(`npm ${sub || ""}: [sim] supported: npm ci, npm install, npm test, npm start`); return sub ? 0 : 1;
  },
  node(x, a) {
    if (a[0] === "-v" || a[0] === "--version") { x.print("v22.11.0"); return 0; }
    if (a[0] === "--test") return Sim.cmds.npm(x, ["test"]);
    if (a[0] === "-e") { x.print(C.dim("[sim] node -e isn't simulated")); return 0; }
    if (!a[0]) { x.print("Welcome to Node.js v22.11.0.\n" + C.dim("[sim] the interactive REPL isn't simulated")); return 0; }
    const p = Sim.resolvePath(x.f, a[0]); const src = FS.read(x.h, p);
    if (src == null) { x.error(`node:internal/modules/cjs/loader:1228\n  throw err;\n  ^\n\nError: Cannot find module '${p}'\n    at Module._resolveFilename (node:internal/modules/cjs/loader:1225:15)\n\nNode.js v22.11.0`); return 1; }
    if (!/createServer|listen\(/.test(src)) return 0;
    const chk = Sim.apps.check({ bug: /BUG:crash/.test(src) ? "crash" : null }, x.f.env); if (chk.crash) { x.error(chk.crash.join("\n")); return 1; }
    const proc = Sim.apps.proc(x.w, { name: "catshop", cmd: "node " + a[0], bug: /BUG:500/.test(src) ? "500" : null }, { ...x.f.env }, null);
    const clash = Net.listeners(x.w, x.h).find(l => l.port === proc.listen[0].port);
    if (clash) { x.error(`node:events:497\n      throw er; // Unhandled 'error' event\n      ^\n\nError: listen EADDRINUSE: address already in use :::${proc.listen[0].port}\n\nNode.js v22.11.0`); return 1; }
    Sim.spawn(x.w, x.h, { user: x.user, ...proc });
    x.print(Sim.apps.logLine("info", "listening", { port: proc.listen[0].port, version: proc.app.version }));
    x.print(C.dim(`[sim] the app keeps running in the background (a real terminal would stay attached; stop it with: pkill -f server.js)`));
    return 0;
  }
});

/* ---------- gh CLI ---------- */
GHA.icon = (st, c) => st === "completed" ? (c === "success" ? C.green("✓") : c === "skipped" ? C.dim("-") : C.red("X")) : st === "waiting" ? C.yellow("⏸") : C.yellow("*");
GHA.ago = (w, t) => Sim.ago(w, t) + " ago";
Object.assign(Sim.cmds, {
  gh(x, a) {
    const w = x.w, gh = w.gh; const [grp, verb, ...r] = a;
    if (!grp || grp === "--help") { x.print("Work seamlessly with GitHub from the command line.\n\nCORE COMMANDS\n  pr, run, secret, variable, workflow, repo, api, auth"); return 0; }
    if (grp === "auth") { x.print("github.com\n  ✓ Logged in to github.com account you (keyring)\n  - Active account: true\n  - Token scopes: 'repo', 'workflow'"); return 0; }
    if (!gh) { x.error("GraphQL: Could not resolve to a Repository with the name 'you/catshop'. (repository)\n" + C.dim("(push your code first: git remote add origin git@github.com:you/catshop.git && git push -u origin main)")); return 1; }
    // without an ID: the newest commit may have started several workflows. Prefer one that's still going, then the biggest pipeline.
    const run = id => { if (id) return gh.runs.find(z => z.id === Number(id)); const same = gh.runs.filter(z => z.sha === gh.runs[0].sha && z.event === gh.runs[0].event), live = same.filter(z => z.status !== "completed"); return (live.length ? live : same).reduce((a, b) => (b.jobs.length > a.jobs.length ? b : a), (live.length ? live : same)[0]); };
    switch (grp) {
      case "repo": x.print(`${gh.repo}\nCatShop: toys your cat will ignore\n\n${Object.keys(gh.branches).length} branches · ${gh.runs.length} workflow runs`); return 0;
      case "run": {
        if (verb === "list" || !verb) { if (!gh.runs.length) { x.print("no runs found"); return 0; } x.print(Sim.table([["STATUS", "TITLE", "WORKFLOW", "BRANCH", "EVENT", "ID", "ELAPSED", "AGE"], ...gh.runs.slice(0, 10).map(z => [GHA.icon(z.status, z.conclusion), (Git.snap ? (gh.commits[z.sha] || {}).msg || "" : "").slice(0, 28), z.name, z.branch, z.event, z.id, `${((z.done || w.tick) - z.t) * 2}s`, GHA.ago(w, z.t)])])); return 0; }
        if (verb === "view") { const [f, ops] = flags(r); const z = run(ops[0]); if (!z) { x.error("run not found"); return 1; } GHA.printRun(x, z, f.log || f["log-failed"], f["log-failed"]); return 0; }
        if (verb === "watch") {
          const z = run(r.find(s => !s.startsWith("-"))); if (!z) { x.error("found no in progress runs to watch"); return 1; }
          x.slow(); let k = 0; while (z.status !== "completed" && z.status !== "waiting" && k++ < 80) Sim.tick(w, 1);
          GHA.printRun(x, z, false);
          if (z.status === "waiting") x.print(C.yellow(`\n⏸ Waiting for approval to deploy to "${z.jobs.find(j => j.status === "waiting").env}". Approve it in the Pipeline tab (or: gh run approve ${z.id}  [sim]).`));
          else x.print(z.conclusion === "success" ? C.green(`\n✓ Run ${z.name} (${z.id}) completed with 'success'`) : C.red(`\nX Run ${z.name} (${z.id}) completed with 'failure'`));
          return r.includes("--exit-status") && z.conclusion !== "success" ? 1 : 0;
        }
        if (verb === "view" && r.includes("--web")) { const z = run(r.find(v => !v.startsWith("-"))); if (!z) { x.error("run not found"); return 1; } x.print(`Opening https://github.com/${gh.repo}/actions/runs/${z.id} in your browser.\n${C.dim("[sim] There's no browser here: the Pipeline tab next to the terminal shows the same run.")}`); return 0; }
        if (verb === "cancel") { const z = run(r.find(v => !v.startsWith("-"))) ; if (!z) { x.error("run not found"); return 1; } if (z.status === "completed") { x.error(`X Run ${z.id} (${z.name}) cannot be cancelled: it has already completed`); return 1; } z.status = "completed"; z.conclusion = "cancelled"; z.jobs.forEach(j => { if (j.status !== "completed") { j.status = "completed"; j.conclusion = "cancelled"; } }); x.print(`✓ Request to cancel run ${z.id} submitted.`); return 0; }
        if (verb === "rerun") { const z = run(r.find(v => !v.startsWith("-"))); if (!z) { x.error("run not found"); return 1; } if (r.includes("--failed") && z.conclusion !== "failure") { x.error(`X Run ${z.id} has no failed jobs to rerun`); return 1; } GHA.trigger(w, z.event, z.branch, z.sha, { pr: z.pr }); x.print(`✓ Requested rerun of run ${z.id}`); return 0; }
        if (verb === "approve") { const waits = q => q.jobs.some(j => j.status === "waiting"), z = r[0] ? run(r[0]) : gh.runs.find(waits); if (!z || !waits(z)) { x.error(`no deployments are waiting for approval${(z || gh.runs[0] || {}).status === "in_progress" ? ". The pipeline is still running: wait for it with gh run watch, then approve" : ""}`); return 1; } GHA.approve(w, z.id); x.print(`${C.dim("[sim] in GitHub this is the \"Review deployments\" button")}\n✓ Approved pending deployments for run ${z.id}`); return 0; }
        x.error(`unknown command "${verb}" for "gh run"`); return 1;
      }
      case "workflow": {
        if (verb === "list") { const files = Git.snap(gh.commits, gh.branches.main); x.print(Sim.table([["NAME", "STATE", "ID"], ...GHA.workflows(files).map((wf, i) => [wf.doc ? wf.doc.name || wf.path : wf.path, "active", 1000 + i])])); return 0; }
        if (verb === "run") { const files = Git.snap(gh.commits, gh.branches.main); const wf = GHA.workflows(files).find(z => z.doc && (z.doc.name === r[0] || z.path.endsWith(r[0]))); if (!wf) { x.error(`could not find any workflows named ${r[0]}`); return 1; } if (!GHA.matches(wf.doc, "workflow_dispatch", "main")) { x.error("HTTP 422: Workflow does not have 'workflow_dispatch' trigger"); return 1; } GHA.trigger(w, "workflow_dispatch", "main", gh.branches.main); x.print(`✓ Created workflow_dispatch event for ${wf.path} at main`); return 0; }
        return 1;
      }
      case "secret": case "variable": {
        const store = grp === "secret" ? gh.secrets : gh.vars;
        if (verb === "list") { x.print(Sim.table([["NAME", "UPDATED"], ...Object.keys(store).map(k => [k, "about 1 minute ago"])])); return 0; }
        if (verb === "delete" || verb === "remove") { if (!(r[0] in store)) { x.error(`HTTP 404: Not Found (${grp} ${r[0]})`); return 1; } delete store[r[0]]; x.print(`✓ Deleted ${grp} ${r[0]} from ${gh.repo}`); return 0; }
        if (verb === "set") {
          const [f, ops] = flags(r, "b: body:"); const name = ops[0]; if (!name) { x.error("usage: gh secret set <name> [--body value]"); return 1; }
          const val = f.b ?? f.body ?? (x.stdin ? x.stdin.replace(/\n$/, "") : null);
          if (val == null) { x.ask("? Paste your secret ", "ghSecret", { name, grp, cmd: `gh ${grp} set ${name}` }, { secret: grp === "secret" }); return 0; }
          store[name] = val; x.print(`✓ Set ${grp === "secret" ? "Actions secret" : "variable"} ${name} for ${gh.repo}`); return 0;
        }
        return 1;
      }
      case "pr": return GHA.prCmd(x, verb, r);
      case "api": return GHA.api(x, [verb, ...r]);
      default: x.error(`unknown command "${grp}" for "gh"`); return 1;
    }
  }
});
Sim.cont.ghSecret = (x, val, d) => { const st = d.grp === "secret" ? x.w.gh.secrets : x.w.gh.vars; st[d.name] = val; x.print(`✓ Set Actions secret ${d.name} for ${x.w.gh.repo}`); return 0; };
GHA.printRun = (x, z, withLog, failedOnly) => {
  const w = x.w;
  x.print(`${GHA.icon(z.status, z.conclusion)} ${z.branch} ${z.name} · ${z.id}\nTriggered via ${z.event} about ${GHA.ago(w, z.t)} · commit ${z.sha.slice(0, 7)}`);
  if (z.error) { x.print(C.red(z.error)); return; }
  x.print("\nJOBS");
  for (const j of z.jobs) {
    x.print(`${GHA.icon(j.status, j.conclusion)} ${j.name}${j.env ? C.dim(` (environment: ${j.env})`) : ""}${j.status === "waiting" ? C.yellow(" waiting for approval") : ""}`);
    for (const s of j.steps) if (s.status === "completed" || s.status === "in_progress") { x.print(`  ${GHA.icon(s.status, s.conclusion)} ${s.name}`); if (withLog && (!failedOnly || s.conclusion === "failure")) s.log.slice(-25).forEach(l => x.print(C.dim(`    ${j.name} | ${s.name} | `) + l)); }
  }
};
GHA.prCmd = (x, verb, r) => {
  const w = x.w, gh = w.gh;
  // like gh: a PR number (#3 or 3), its URL, or its branch name; nothing means the current branch's PR
  const pr = n => n ? gh.prs.find(p => { const v = String(n).replace(/^.*\/pull\//, "").replace("#", ""); return /^\d+$/.test(v) ? p.number === Number(v) : p.head === v && p.state === "OPEN"; }) : gh.prs.find(p => p.state === "OPEN" && p.head === (Git.repoAt(x.h, x.f.cwd) || { r: {} }).r.branch) || gh.prs.filter(p => p.state === "OPEN").slice(-1)[0];
  const checksOf = p => { const runs = gh.runs.filter(z => z.event === "pull_request" && z.pr === p.number && z.sha === gh.branches[p.head]); return runs.flatMap(z => z.jobs.map(j => ({ name: j.name, id: j.id, run: z, st: j.status, c: j.conclusion }))); };
  switch (verb) {
    case "create": {
      const [f] = flags(r, "t: title: b: body: B: base: H: head:"); const found = Git.repoAt(x.h, x.f.cwd); const head = f.H || f.head || (found && found.r.branch);
      if (!head || head === "main") { x.error("could not create pull request: you're on main. Make a branch first: git switch -c my-change"); return 1; }
      if (!gh.branches[head]) { x.error(`aborted: you must first push the current branch to a remote, or use the --head flag\n${C.dim("(git push -u origin " + head + ")")}`); return 1; }
      if (gh.prs.some(p => p.head === head && p.state === "OPEN")) { x.error(`a pull request for branch "${head}" into branch "main" already exists`); return 1; }
      const title = f.t || f.title || (f.fill ? gh.commits[gh.branches[head]].msg : null) || gh.commits[gh.branches[head]].msg;
      const p = { number: gh.nextPr++, title, head, base: f.B || f.base || "main", state: "OPEN", reviews: [], approved: false, t: w.tick };
      gh.prs.push(p); GHA.trigger(w, "pull_request", head, gh.branches[head], { pr: p.number });
      x.print(`\nCreating pull request for ${head} into ${p.base} in ${gh.repo}\n\nhttps://github.com/${gh.repo}/pull/${p.number}`); return 0;
    }
    case "list": x.print(gh.prs.filter(p => p.state === "OPEN").length ? Sim.table([["ID", "TITLE", "BRANCH", "CREATED AT"], ...gh.prs.filter(p => p.state === "OPEN").map(p => ["#" + p.number, p.title, p.head, GHA.ago(w, p.t)])]) : "no open pull requests in " + gh.repo); return 0;
    case "view": { const p = pr(r[0]); if (!p) { x.error("no pull requests found for this branch"); return 1; } x.print(`${C.bold(p.title)} #${p.number}\n${p.state} · you wants to merge into ${p.base} from ${p.head}\nReviews: ${p.reviews.map(v => v.by + " " + v.state).join(", ") || "none yet"}`); return 0; }
    case "checks": {
      const p = pr(r.find(s => !s.startsWith("-"))); if (!p) { x.error("no pull requests found for this branch"); return 1; }
      if (r.includes("--watch")) { x.slow(); let k = 0; while (checksOf(p).some(c => c.st !== "completed") && k++ < 80) Sim.tick(w, 1); }
      const cs = checksOf(p); if (!cs.length) { x.print("no checks reported on the '" + p.head + "' branch"); return 1; }
      x.print(Sim.table([["", "NAME", "DESCRIPTION", "ELAPSED"], ...cs.map(c => [GHA.icon(c.st, c.c), `${c.run.name} / ${c.name} (pull_request)`, c.st === "completed" ? c.c : "in progress", "12s"])]));
      return cs.every(c => c.c === "success" || c.c === "skipped") ? 0 : 8;
    }
    case "merge": {
      const arg = r.find(s => !s.startsWith("-")); const p = pr(arg); if (!p) { const open = gh.prs.filter(q => q.state === "OPEN"); x.error(arg ? (/^#?\d+$/.test(arg) ? `GraphQL: Could not resolve to a PullRequest with the number of ${arg.replace("#", "")}. (repository.pullRequest)` : `no pull requests found for branch "${arg}"`) : "no pull requests found for this branch"); if (open.length) x.print(C.dim(`[sim] Open pull requests: ${open.map(q => "#" + q.number + " (" + q.head + ")").join(", ")}. Run numbers in gh run list are not PR numbers.`)); return 1; }
      const prot = gh.protection[p.base] || {}; const cs = checksOf(p);
      const required = prot.checks || [];
      const missing = required.filter(n => !cs.some(c => (c.name === n || c.id === n) && c.c === "success"));
      if (missing.length || (prot.strictChecks && cs.some(c => c.c === "failure"))) { x.error(`X Pull request ${gh.repo}#${p.number} is not mergeable: the base branch policy prohibits the merge.\nTo have the pull request merged after all the requirements have been met, add the \`--auto\` flag.\n${C.dim("Required checks not passing: " + (missing.join(", ") || "some checks failed"))}`); return 1; }
      if (prot.approvals && !p.approved) { x.error(`X Pull request ${gh.repo}#${p.number} is not mergeable: the base branch policy prohibits the merge.\n${C.dim("At least " + prot.approvals + " approving review is required.")}`); return 1; }
      const headSha = gh.branches[p.head], files = Git.snap(gh.commits, headSha);
      const parent = gh.branches[p.base]; const sha = Git.sha(w, JSON.stringify(files) + "merge" + p.number);
      gh.commits[sha] = { sha, parent, msg: `${p.title} (#${p.number})`, files, author: "you", t: w.tick };
      gh.branches[p.base] = sha; p.state = "MERGED"; p.merged = w.tick;
      if (r.includes("--delete-branch") || r.includes("-d")) delete gh.branches[p.head];
      GHA.trigger(w, "push", p.base, sha);
      x.print(`✓ ${r.includes("--squash") || r.includes("-s") ? "Squashed and merged" : "Merged"} pull request ${gh.repo}#${p.number} (${p.title})${r.includes("--delete-branch") ? "\n✓ Deleted remote branch " + p.head : ""}`);
      return 0;
    }
    case "review": {
      const p = pr(r.find(v => !v.startsWith("-") && /^#?\d+$/.test(v))); if (!p) { x.error("no pull requests found for this branch"); return 1; }
      if (r.includes("--approve") || r.includes("-a") || r.includes("--request-changes") || r.includes("-r")) { x.error(`failed to create review: GraphQL: Can not ${r.includes("--approve") || r.includes("-a") ? "approve" : "request changes on"} your own pull request (addPullRequestReview)\n` + C.dim("[sim] Someone else has to review your PR. Here, your teammate Sam approves it once its checks are green (see gh pr checks).")); return 1; }
      const [f] = flags(r, "b: body:"); p.reviews.push({ by: "you", state: "COMMENTED", body: f.b || f.body || "", t: x.w.tick }); x.print(`- Reviewed pull request ${gh.repo}#${p.number}`); return 0;
    }
    case "close": { const p = pr(r.find(v => !v.startsWith("-"))); if (!p || p.state !== "OPEN") { x.error("no open pull requests found for this branch"); return 1; } p.state = "CLOSED"; if (r.includes("--delete-branch") || r.includes("-d")) delete gh.branches[p.head]; x.print(`✓ Closed pull request ${gh.repo}#${p.number} (${p.title})`); return 0; }
    case "status": { const open = gh.prs.filter(p => p.state === "OPEN"); const cur = (Git.repoAt(x.h, x.f.cwd) || { r: {} }).r.branch; x.print(`Relevant pull requests in ${gh.repo}\n\nCurrent branch\n  ${(open.find(p => p.head === cur) ? `#${open.find(p => p.head === cur).number}  ${open.find(p => p.head === cur).title} [${cur}]` : `There is no pull request associated with [${cur}]`)}\n\nCreated by you\n${open.length ? open.map(p => `  #${p.number}  ${p.title} [${p.head}]${p.approved ? " - Approved" : ""}`).join("\n") : "  You have no open pull requests"}`); return 0; }
    default: x.error(`unknown command "${verb}" for "gh pr"`); return 1;
  }
};
GHA.api = (x, a) => {
  const w = x.w, gh = w.gh; const [f, ops] = flags(a, "X: method: input: f: F:"); const method = (f.X || f.method || "GET").toUpperCase(); const path = (ops[0] || "").replace(/^\//, "").replace("{owner}", gh.owner).replace("{repo}", gh.name);
  const m = path.match(/^repos\/([^/]+\/[^/]+)\/branches\/([^/]+)\/protection$/);
  if (m) {
    if (method === "GET") { const p = gh.protection[m[2]]; if (!p) { x.error('{"message":"Branch not protected","status":"404"}\ngh: Branch not protected (HTTP 404)'); return 1; } x.print(JSON.stringify(p.raw, null, 2)); return 0; }
    if (method === "PUT") {
      const txt = f.input ? (f.input === "-" ? x.stdin : FS.read(x.h, Sim.resolvePath(x.f, f.input))) : null;
      if (txt == null) { x.error(`{"message":"Invalid request.\\n\\nNo subschema in \\"anyOf\\" matched.","status":"422"}\n${C.dim("[sim] write the settings to a JSON file and send it: gh api -X PUT repos/you/catshop/branches/main/protection --input protection.json")}`); return 1; }
      let body; try { body = JSON.parse(txt); } catch (e) { x.error(`{"message":"Problems parsing JSON","status":"400"}`); return 1; }
      for (const k of ["required_status_checks", "enforce_admins", "required_pull_request_reviews", "restrictions"]) if (!(k in body)) { x.error(`{"message":"Invalid request.\\n\\n\\"${k}\\" wasn't supplied.","status":"422"}\ngh: Invalid request. "${k}" wasn't supplied. (HTTP 422)`); return 1; }
      const rs = body.required_status_checks || {}, rv = body.required_pull_request_reviews;
      gh.protection[m[2]] = { raw: body, requirePR: !!rv, approvals: rv ? Number(rv.required_approving_review_count || 0) : 0, checks: rs.contexts || (rs.checks || []).map(c => c.context), strictChecks: !!rs.strict };
      x.print(JSON.stringify({ url: `https://api.github.com/repos/${gh.repo}/branches/${m[2]}/protection`, required_status_checks: rs, required_pull_request_reviews: rv }, null, 2)); return 0;
    }
  }
  if (/^repos\/[^/]+\/[^/]+\/actions\/runs$/.test(path)) { x.print(JSON.stringify({ total_count: gh.runs.length, workflow_runs: gh.runs.slice(0, 5).map(z => ({ id: z.id, name: z.name, status: z.status, conclusion: z.conclusion, head_sha: z.sha })) }, null, 2)); return 0; }
  const pd = path.match(/^repos\/[^/]+\/[^/]+\/actions\/runs\/(\d+)\/pending_deployments$/);
  if (pd && method === "POST") { if (!GHA.approve(w, pd[1])) { x.error('{"message":"No pending deployments"}'); return 1; } x.print("[]"); return 0; }
  x.error(`gh: Not Found (HTTP 404)\n${C.dim("[sim] supported: repos/{owner}/{repo}/branches/main/protection (GET/PUT --input file), actions/runs, actions/runs/ID/pending_deployments")}`); return 1;
};

/* ---------- Pawku: a fictional PaaS ([sim] provider CLI, like flyctl / the Render CLI) ---------- */
Sim.ensurePaas = w => {
  if (!w.paas) { w.paas = { apps: {}, token: "pk_" + Sim.hex(w, 24) }; }
  if (!w.dns.zones["pawku.example"]) w.dns.zones["pawku.example"] = { records: [{ name: "*", type: "A", ttl: 60, value: "198.51.100.50" }] };
  return w.paas;
};
Net.finders.push((w, ip) => (w.paas && ip === "198.51.100.50" ? { kind: "edge", id: "paas", host: null } : null));
Net.handlers.edge = (w, lb, req) => {
  const app = Object.entries(w.paas.apps).find(([n, a]) => req.host === `${n}.pawku.example` || (a.domains || []).includes(req.host));
  if (!app) return resp(404, "pawku: no app here", "text/plain", { Server: "pawku-edge" });
  const [name, a] = app; const rel = a.releases.find(r => r.v === a.current);
  if (!rel) return resp(503, "pawku: app has no running release", "text/plain", { Server: "pawku-edge" });
  req.hops.push("paas:" + name);
  a.proc = a.proc && a.proc.v === rel.v ? a.proc : { v: rel.v, ...Sim.apps.proc(w, { ...(rel.app || {}), name: "catshop", version: rel.version }, { ...a.env, APP_VERSION: rel.version }, name) };
  const r = Net.handlers.app(w, null, a.proc, req);
  (a.logs = a.logs || []).push(`${Sim.iso(Sim.now(w))} ${req.method} ${req.path} ${r.status}`); if (a.logs.length > 100) a.logs.shift();
  return { ...r, headers: { ...r.headers, Server: "pawku-edge", "X-Pawku-Release": "v" + rel.v } };
};
Net.tlsProviders.edge = (w, lb, req) => ({ cert: Sim.mkCert(w, "*.pawku.example", { sans: ["*.pawku.example", ...Object.values(w.paas.apps).flatMap(a => a.domains || [])], nb: SIM_BASE - 30 * 86400000, na: SIM_BASE + 60 * 86400000 }) });
Object.assign(Sim.cmds, {
  pawku(x, a) {
    const w = x.w, P = Sim.ensurePaas(w); const [f, ops] = flags(a, "app: image: to: token: env:"); const verb = ops[0];
    const head = C.dim("[sim] Pawku: a fictional PaaS. Its CLI works like flyctl or the Render CLI.");
    { const known = ["app", "image", "to", "token", "env", "help"]; const bad = a.find(v => /^--[\w-]+/.test(v) && !known.includes(v.slice(2).split("=")[0]));
      if (bad) { const n = bad.slice(2).split("=")[0]; const near = known.find(k => k.startsWith(n) || n.startsWith(k)); x.error(`Error: unknown flag: --${n}${near ? `\nDid you mean --${near}?` : ""}`); return 1; } }
    const token = f.token || x.f.env.PAWKU_TOKEN || (x.h.kind === "laptop" && FS.read(x.h, "/home/dev/.pawku/token")) || null;
    if (verb === "login") { if (!f.token) { x.error("pawku: pass your token: pawku login --token <token>  (from ~/pawku-token.txt)"); return 1; } if (f.token.trim() !== P.token) { x.error("pawku: invalid token"); return 1; } FS.write(x.h, (x.h.users[x.user]?.home || "/root") + "/.pawku/token", f.token, { o: x.user, m: 0o600 }); x.print(`${head}\n✓ Logged in to Pawku`); return 0; }
    if (!token || String(token).trim() !== P.token) { x.error(`pawku: not authenticated. Run pawku login --token <token>, or set PAWKU_TOKEN${x.h.kind === "runner" ? " (in CI: env: PAWKU_TOKEN: ${{ secrets.PAWKU_TOKEN }})" : ""}`); return 1; }
    const app = f.app && P.apps[f.app];
    switch (verb) {
      case "apps": x.print(head + "\n" + Sim.table([["APP", "URL", "RELEASE", "VERSION"], ...Object.entries(P.apps).map(([n, ap]) => [n, `https://${n}.pawku.example`, ap.current ? "v" + ap.current : "-", (ap.releases.find(r => r.v === ap.current) || {}).version || "-"])])); return 0;
      case "deploy": {
        if (!f.app) { x.error("pawku: --app is required (pawku deploy --app NAME --image IMAGE)"); return 1; }
        if (!app) { x.error(`pawku: app "${f.app}" not found`); return 1; }
        const ref = f.image; if (!ref) { x.error("pawku: --image is required"); return 1; }
        const m = Sim.docker.normRef(ref).match(/^([\w.-]+\.[\w]+)\/(.+):([^:]+)$/); const repo = m && w.registry.repos[m[1] + "/" + m[2]]; const img = repo && repo.tags[m[3]];
        if (!img) { x.error(`pawku: ✗ could not pull ${ref}: manifest unknown`); return 1; }
        x.slow(); const v = (app.releases.length ? Math.max(...app.releases.map(r => r.v)) : 0) + 1;
        const version = (img.app && img.app.version !== "dev" ? img.app.version : null) || m[3];
        x.print(`==> Pulling ${ref}\n==> Starting release v${v}\n==> Health check GET /health ...`);
        const chk = Sim.apps.check(img.app, app.env);
        if (!img.app || chk.crash) { x.print((chk.crash || ["the image doesn't start a web server"]).join("\n")); x.error(`==> ✗ Release v${v} failed its health check. v${app.current || "-"} keeps serving traffic.`); app.releases.push({ v, image: ref, version, t: w.tick, failed: true }); return 1; }
        app.releases.push({ v, image: ref, version, app: { ...img.app }, t: w.tick }); app.current = v; app.proc = null;
        x.print(`==> ✓ Health check passed\n==> Release v${v} is live at https://${f.app}.pawku.example`); Sim.fx(w, { type: "packet", path: [Sim.mapId(w, x.h), "paas"], ok: true, label: "deploy" });
        return 0;
      }
      case "releases": if (!app) { x.error(`pawku: app "${f.app}" not found`); return 1; } x.print(head + "\n" + Sim.table([["RELEASE", "IMAGE", "STATUS", "CREATED"], ...app.releases.slice().reverse().map(r => ["v" + r.v, r.image.replace(/^ghcr\.io\//, ""), r.failed ? "failed" : r.v === app.current ? C.green("live") : r.rollbackOf ? "rollback" : "", Sim.ago(w, r.t) + " ago"])])); return 0;
      case "rollback": {
        if (!app) { x.error(`pawku: app "${f.app}" not found`); return 1; }
        const good = app.releases.filter(r => !r.failed && r.v !== app.current); const target = f.to ? app.releases.find(r => "v" + r.v === f.to || String(r.v) === String(f.to).replace(/^v/, "")) : good[good.length - 1];
        if (!target) { x.error("pawku: no earlier release to roll back to"); return 1; }
        // the release you're on is itself a rollback: going "back one" would bring back what you just rolled away from
        const cur = app.releases.find(r => r.v === app.current);
        if (!f.to && cur && cur.rollbackOf && target.image !== cur.image) { const away = app.releases.filter(r => r.v < cur.v && r.image !== cur.image).pop(); if (away && away.image === target.image) { x.error(`pawku: the live release v${cur.v} is already a rollback, and the previous release (v${target.v}) is the one you rolled away from.\nTo really go back further, pick the release: pawku releases --app ${f.app}, then pawku rollback --app ${f.app} --to vN`); return 1; } }
        const v = Math.max(...app.releases.map(r => r.v)) + 1; app.releases.push({ ...target, v, t: w.tick, rollbackOf: target.v }); app.current = v; app.proc = null;
        x.print(`${head}\n==> Rolling back ${f.app} to v${target.v} (${target.image})\n==> ✓ Release v${v} is live (same image as v${target.v}). That took 2 seconds.`); return 0;
      }
      case "logs": if (!app) return 1; (app.logs || []).slice(-30).forEach(l => x.print(l)); return 0;
      case "env": if (!app) return 1; if (ops[1] === "set") { ops.slice(2).forEach(s => { const i = s.indexOf("="); app.env[s.slice(0, i)] = s.slice(i + 1); }); x.print("✓ updated (takes effect on the next release)"); } else Object.entries(app.env).forEach(([k, v]) => x.print(`${k}=${v}`)); return 0;
      default: x.print(`${head}\nusage:\n  pawku login --token <token>\n  pawku apps\n  pawku deploy --app <name> --image <ref>\n  pawku releases --app <name>\n  pawku rollback --app <name> [--to v3]\n  pawku logs --app <name>`); return verb ? 1 : 0;
    }
  }
});
Sim.needPkg.pawku = "pawku";
