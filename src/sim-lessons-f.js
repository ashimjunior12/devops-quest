/* ===================== Academy lessons + notes: Phase 1, foundations =====================
   Same shape as sim-lessons.js and sim-notes.js. */
Object.assign(Sim.lessons, {
  "s0-text": { min: 8, goal: "Answer real questions from a log file with awk, sort, uniq, wc and xargs.", sections: [
    ["What a log line contains", "A web server writes one line per request. nginx's standard \"combined\" format looks like:\n\n`203.0.113.77 - - [02/Dec/2026:08:15:01 +0000] \"GET /api/toys HTTP/1.1\" 200 512 \"-\" \"Mozilla/5.0\"`\n\nSplit on spaces, that's: `$1` the client IP, `$4` the time, `$6` the method, `$7` the path, `$9` the status code, `$10` the bytes sent. Status codes: **2xx** worked, **3xx** redirect, **4xx** the client asked for something wrong (404 not found, 401/403 not allowed), **5xx** the server failed (500 crash, 502 the app behind the proxy didn't answer, 504 it answered too slowly)."],
    ["awk: columns and conditions", "awk reads input line by line, splits each line into fields, and runs `pattern { action }` on every line where the pattern is true:\n\n- `awk '{print $1}' access.log`: just the IPs\n- `awk '$9 >= 500' access.log`: only failed requests (no action = print the line)\n- `awk '$9 == 404 {print $7}' access.log`: the paths that weren't found\n- `awk '{bytes += $10} END {print bytes}' access.log`: add a column up\n- `awk -F: '{print $1}' /etc/passwd`: `-F` sets the separator\n\nawk also has variables, arrays and `END` blocks: `awk '{n[$1]++} END {for (ip in n) print n[ip], ip}'` counts per IP in one tool."],
    ["The counting pipeline", "The most useful pipeline in operations:\n\n`awk '{print $1}' access.log | sort | uniq -c | sort -rn | head`\n\n- `sort` puts identical lines next to each other (uniq only merges **neighbours**, so always sort first)\n- `uniq -c` collapses repeats and counts them\n- `sort -rn` sorts by that number, biggest first (`-n` numeric, `-r` reverse)\n- `head` keeps the top 10\n\nSwap `$1` for `$7` (top paths), `$9` (status codes) or the user agent, and you can answer most \"what is happening right now?\" questions."],
    ["Acting on many files: find and xargs", "`find DIR -name '*.gz'` lists matching files. Add `-mtime +7` for files older than 7 days, `-size +100M` for big ones, and `-delete` to remove what matched.\n\n`xargs` turns lines of input into arguments for another command: `find . -name '*.tmp' | xargs rm` runs `rm` once with all the names. `xargs -n 1` runs it once per item; `xargs -I{} cmd {}` puts each item where you want it.\n\n**Quote the pattern** (`'*.gz'`): unquoted, the shell expands the `*` itself before find ever sees it."],
    ["In the real world", "During an incident you won't have a dashboard for every question. Typical one-liners:\n\n- Who's hammering us? Count by `$1`, then look at that IP's user agent.\n- When did errors start? `awk '$9 >= 500 {print $4}' access.log | cut -c2-15 | uniq -c` counts errors per minute.\n- Which endpoint is failing? Count `$7` for lines with `$9 >= 500`.\n\nThe same tools work on any text: CSV exports, `ps` output, config files, CI logs."]
  ], cmds: [["awk '{print $1}' file", "print a column"], ["awk '$9 >= 500' file", "lines matching a condition"], ["sort | uniq -c | sort -rn | head", "count and rank"], ["sort -u · wc -l", "unique lines · count lines"], ["find DIR -name '*.gz' -mtime +7 -delete", "find old files and delete them"], ["cmd | xargs rm", "turn lines into arguments"]] },
  "s0-bash": { min: 9, goal: "Write a safe, reusable Bash script with arguments, conditions, loops and proper exit codes.", sections: [
    ["Anatomy of a script", "A script is a text file of shell commands:\n\n- Line 1, the **shebang** `#!/usr/bin/env bash`, tells the kernel which program runs the file\n- `chmod +x script.sh` makes it executable; run it as `./script.sh` (or `bash script.sh`)\n- `#` starts a comment: say *why*, not what\n\nArguments arrive as `$1`, `$2`…; `$#` is how many there are, `$@` all of them, and `$0` the script's own name."],
    ["Strict mode: set -euo pipefail", "By default Bash carries on after errors, which is how a deploy script can delete the wrong folder. Put this near the top of every script:\n\n- `-e`: stop as soon as a command fails\n- `-u`: treat unset variables as errors (catches typos like `$DIRR`)\n- `-o pipefail`: a pipeline fails if *any* part fails, not just the last\n\nCommands tested by `if`, `&&` or `||` don't trigger `-e`: that's how you handle an expected failure on purpose. `set -x` prints each command before it runs, which is handy for debugging."],
    ["Exit codes and conditions", "Every command returns a number: **0 means success**, anything else is a failure (`echo $?` shows the last one). Everything builds on this: `&&`, `||`, `if`, `set -e`, cron, CI steps, systemd.\n\n- `if cmd; then ...; else ...; fi` branches on a command's exit code\n- `[ -f file ]`, `[ -d dir ]`, `[ -z \"$x\" ]` (empty), `[ \"$a\" = \"$b\" ]`, `[ \"$n\" -gt 3 ]` are tests\n- `exit 1` from your script tells the caller it failed\n\nAlways **quote variables**: `\"$url\"`. Unquoted, an empty value or one with spaces breaks the command in surprising ways."],
    ["Loops, functions and output", "- `for f in *.log; do gzip \"$f\"; done` loops over words or files\n- `while read -r line; do ...; done < file` loops over lines\n- `name() { local x=\"$1\"; ...; }` defines a function; `local` keeps variables inside it\n- `$(cmd)` puts a command's output into the line: `today=$(date +%F)`\n- `$((count + 1))` does arithmetic\n\nSend errors and usage messages to **stderr** with `>&2`, so they don't mix with real output that another program might parse."],
    ["In the real world", "Good scripts are boring: strict mode, a usage message, clear output, and correct exit codes. Before you trust one, check it with **ShellCheck** (a linter that spots quoting and logic bugs). Make it **idempotent** where you can: safe to run twice. When a script outgrows a page or needs real data structures, move it to Python, but keep Bash for gluing commands together."]
  ], cmds: [["#!/usr/bin/env bash · set -euo pipefail", "the first two lines"], ["chmod +x s.sh · ./s.sh arg", "make executable · run"], ["$1 $# $@ $?", "first arg · count · all args · last exit code"], ["if [ -f f ]; then ...; fi", "branch on a test"], ["while read -r l; do ...; done < file", "loop over lines"], ["echo \"msg\" >&2; exit 1", "report an error and fail"]] },
  "s0-git": { min: 9, goal: "Use branches, resolve merge conflicts, and undo shared mistakes safely.", sections: [
    ["How Git thinks", "Each **commit** is a snapshot of the whole project, with an author, a message and a pointer to its parent commit. A **branch** is just a movable label pointing at a commit; `HEAD` is the branch you're on. `git log --oneline --graph --all` draws that history, including the other branches."],
    ["Branches and merging", "`git switch -c feature/x` makes a branch and moves onto it. Commit there freely; main is untouched. To bring the work back: `git switch main`, then `git merge feature/x`.\n\n- **Fast-forward**: main hasn't moved since you branched, so Git just slides the label forward\n- **Three-way merge**: both moved, so Git compares both sides with their common ancestor and creates a **merge commit** with two parents\n\nChanges to different lines combine automatically. The same lines changed on both sides cause a **conflict**."],
    ["Resolving a conflict", "Git stops and marks the clash in the file:\n\n`<<<<<<< HEAD` your version `=======` their version `>>>>>>> branch`\n\n1. `git status` lists the files with conflicts (\"both modified\")\n2. Edit each one: keep the right lines and **delete all the markers**\n3. `git add file` marks it resolved, then `git commit` finishes the merge\n\nStuck? `git merge --abort` puts everything back as it was before the merge."],
    ["Undoing things", "- `git revert <commit>` adds a **new** commit that undoes an old one. Safe on shared branches: history only grows, and everyone can just pull.\n- `git reset --hard <commit>` moves the branch back and throws commits away. Only for work nobody else has: on a pushed branch it breaks everyone else's copy.\n- `git restore file` throws away uncommitted edits to a file.\n\n`git blame file` shows who last changed each line, and in which commit: the fastest way to find out *why* a line is the way it is."],
    ["In the real world", "Teams protect `main` and merge through pull requests, so conflicts are usually resolved on your feature branch (merge or rebase main into it) before the PR is merged. Keep branches short-lived and commits small with clear messages: future you, reading `git log` during an incident, will be grateful. Never commit secrets: once pushed, assume they're leaked and rotate them."]
  ], cmds: [["git log --oneline --graph --all", "see all branches"], ["git switch -c name · git switch main", "new branch · go back"], ["git merge branch", "bring a branch in"], ["git status · git add f · git commit", "resolve a conflict"], ["git merge --abort", "give up on a merge"], ["git revert SHA · git blame file", "safe undo · who changed each line"]] },
  "s1-cron": { min: 9, goal: "Schedule jobs with cron, debug the classic cron failures, and run backups you've tested.", sections: [
    ["How cron works", "The **cron** daemon wakes up every minute and runs every job whose schedule matches. Each user has their own crontab (`crontab -e` to edit, `crontab -l` to list), and there are system ones in `/etc/crontab` and `/etc/cron.d/` (those have an extra *user* column).\n\nA line is five time fields, then the command:\n\n`m  h  dom  mon  dow  command`\n\n- `0 2 * * *`: every day at 02:00\n- `*/15 * * * *`: every 15 minutes\n- `30 6 * * 1-5`: 06:30 on weekdays\n- `0 3 1 * *`: 03:00 on the 1st of every month\n\n`@daily`, `@hourly` and `@reboot` are shortcuts. Times are in the server's time zone (often UTC)."],
    ["Why jobs that work by hand fail in cron", "Cron runs your command in a very different environment from your terminal:\n\n- **A tiny PATH** (`/usr/bin:/bin`): use full paths to scripts and programs\n- **/bin/sh, not bash**, and no `.bashrc`, so no aliases or exported variables\n- **Your home directory** as the working directory: relative paths point somewhere else\n- **No terminal**: anything that asks a question hangs or fails\n- **`%` is special**: it means newline in a crontab, so escape it (`date +\\%F`) or move the command into a script\n- **Output is emailed**, and on most servers there's no mail system, so it's **thrown away** (\"No MTA installed, discarding output\")\n\nThe fix for nearly all of these: call a script by its full path, and append its output to a log file with `>> /var/log/job.log 2>&1`."],
    ["Debugging a cron job", "1. Did cron try? `grep CRON /var/log/syslog` (or `journalctl -t CRON`) shows every `CMD` it started\n2. What did the job say? Only visible if you redirected its output to a log file\n3. Reproduce it like cron would: `env -i HOME=$HOME PATH=/usr/bin:/bin /bin/sh -c 'your command'`\n4. Is the time right? Check the server's `date` and time zone\n\nFor quick testing, schedule it for the next minute, or run the script by hand first."],
    ["Backups that actually work", "`tar -czf backup.tar.gz -C /srv/app uploads` creates a compressed archive (`c` create, `z` gzip, `f` file name; `-C` changes directory first so paths inside stay short). `tar -tzf` lists what's inside and `tar -xzf` extracts it.\n\nA backup job needs four things:\n\n- **A schedule** (cron or a systemd timer)\n- **A log** so you can see it ran, and alerting when it doesn't\n- **Retention**: `find /backups -name '*.tar.gz' -mtime +7 -delete` keeps a week\n- **A tested restore**: until you've restored it somewhere, it isn't a backup\n\nAnd keep a copy off the server (the 3-2-1 rule): see the Self-hosting backups mission."],
    ["cron or systemd timers?", "systemd **timers** do the same job with extras: logs land in the journal automatically (`journalctl -u backup.service`), `Persistent=true` catches up on runs missed while the server was off, and dependencies work. cron is simpler and everywhere. Both are fine; what matters is logging and monitoring that the job really ran."]
  ], cmds: [["crontab -e · crontab -l", "edit · list your jobs"], ["0 2 * * * /full/path/job.sh >> /var/log/job.log 2>&1", "a well-behaved cron line"], ["grep CRON /var/log/syslog", "did cron run it?"], ["tar -czf x.tar.gz -C dir folder · tar -tzf x.tar.gz", "create · list an archive"], ["find DIR -name '*.tar.gz' -mtime +7 -delete", "retention"], ["timewarp 02:01 [sim]", "fast-forward the simulated clock"]] },
  "s1-logs": { min: 9, goal: "Find the right log lines fast with journalctl, and keep log files under control with logrotate.", sections: [
    ["Where logs live", "On a modern Linux server there are two places:\n\n- **The journal** (systemd-journald) collects everything services print, plus kernel messages. Read it with `journalctl`. On Ubuntu, rsyslog also copies it to `/var/log/syslog`.\n- **Files** that programs write themselves: `/var/log/nginx/access.log`, `/var/log/auth.log` (logins and sudo), or an app's own `/var/log/app/app.log`.\n\nContainers are different again: their output goes to `docker logs` or `kubectl logs`."],
    ["journalctl filters", "Filters combine:\n\n- `-u nginx`: one service\n- `-p err`: priority err and worse (0 emerg, 1 alert, 2 crit, **3 err**, 4 warning, 5 notice, 6 info, 7 debug)\n- `--since \"1 hour ago\"`, `--since 09:00`, `--until ...`: a time window\n- `-n 50`: the last 50 lines; `-f`: follow new lines live\n- `-k`: kernel messages (hardware, the OOM killer)\n- `-b`: since the last boot, `-b -1`: the boot before (why did it reboot?)\n\nDuring an incident, start narrow (the failing service, errors only, the last hour), then widen."],
    ["Why logs need rotating", "A log file grows forever unless something trims it, and a full disk takes everything down with it: databases stop writing, apps crash, even SSH logins can fail. **logrotate** runs daily (from a systemd timer) and, for each config in `/etc/logrotate.d/`, renames the current file to `.1`, shifts older ones (`.2.gz`, `.3.gz`…), compresses them, and deletes the oldest."],
    ["A logrotate config", "`/etc/logrotate.d/orders`:\n\n- `/var/log/orders/*.log {` which files\n- `daily` (or `weekly`, or `size 100M`)\n- `rotate 7`: keep 7 old files\n- `compress` + `delaycompress`: gzip old files, but not the newest one\n- `missingok`, `notifempty`: don't complain if it's missing; skip empty files\n- `}`\n\nTest without changing anything with `logrotate -d file`, and force a run with `logrotate -f file`."],
    ["The open-file trap", "A running program writes to an open **file**, not to a name. When logrotate renames `orders.log` to `orders.log.1`, the app keeps writing to the renamed file, and after compression to a deleted one, so the disk doesn't get its space back. Two fixes:\n\n- **`copytruncate`**: copy the file, then empty the original in place. Simple and works with any app (you can lose a few lines during the copy).\n- **`postrotate` … `endscript`**: run `systemctl reload app` (or send it `SIGHUP`) so the app reopens its log file. Cleaner, if the app supports it.\n\n`lsof +L1` lists deleted files that are still open: the classic \"df says full, du can't find it\" puzzle."]
  ], cmds: [["journalctl -u NAME -p err --since \"1 hour ago\"", "errors from one service, last hour"], ["journalctl -k · journalctl -b -1", "kernel log · the previous boot"], ["sudo du -sh /var/log/* | sort -h", "what's big"], ["logrotate -d /etc/logrotate.d/app", "dry run"], ["logrotate -f /etc/logrotate.d/app", "rotate now"], ["copytruncate · postrotate ... endscript", "keep the app writing"]] },
  "s1-perf": { min: 10, goal: "Work out whether a slow server is short of CPU or memory, and fix it without making things worse.", sections: [
    ["The first 60 seconds", "When a server is slow, check in this order:\n\n1. `uptime`: the **load average** over 1, 5 and 15 minutes\n2. `nproc`: how many CPUs there are. Load means \"processes running or waiting\"; a load above the CPU count means work is queueing\n3. `top` (or `htop`): who uses CPU and memory right now\n4. `free -h`: memory; look at **available**, not \"free\" (Linux uses spare memory as cache, which is good)\n5. `df -h`: disk space; `vmstat 1 5`: CPU, memory and IO over a few seconds\n6. `dmesg -T | tail` or `journalctl -k`: the kernel's own messages (OOM kills, disk errors)\n\nAlso ask: what changed recently? A deploy, a cron job, a traffic spike?"],
    ["CPU: priority with nice", "Every process has a **nice** value from -20 (greedy) to 19 (polite). When CPUs are busy, the scheduler favours lower nice values.\n\n- `renice -n 10 -p PID`: make a running process polite (anyone can raise their own; only root can lower it)\n- `nice -n 10 command`: start something polite, which is good for backups, reports and builds\n- `ps -o pid,ni,%cpu,cmd -p PID` shows it\n\nnice doesn't make a job slower when the machine is idle: it only decides who goes first when there's a queue. Killing the hog fixes the symptom; renicing it keeps everyone's work alive."],
    ["Memory and the OOM killer", "When memory runs out completely, the kernel's **OOM killer** picks a process (usually the biggest) and kills it with SIGKILL. No warning, no clean-up. systemd then restarts the service if `Restart=always`, so it looks like it \"keeps restarting for no reason\". The evidence is in the kernel log: `Out of memory: Killed process 1234 (name)`.\n\nThe usual cause is a **leak** or an **unbounded cache**: memory that grows and is never given back. Watch `ps aux --sort=-%mem` over a few minutes: one number only going up is the culprit."],
    ["Limits so one service can't sink the server", "Fix the cause (cap the cache, fix the leak), and also put a fence around the service:\n\n- `MemoryMax=512M` in the unit's `[Service]` section: systemd (using **cgroups**) kills only that service if it goes over, instead of the kernel picking a random victim\n- `CPUQuota=50%` caps CPU the same way\n- Containers use the same mechanism: `docker run --memory 512m`, and in Kubernetes, resource limits (with `OOMKilled` as the pod's reason)\n\nAfter editing a unit: `systemctl daemon-reload`, then restart the service, then watch that it stays up."],
    ["In the real world", "Write down what you saw before you change anything: numbers from `uptime`, `free` and `top` make the incident review easy. Then fix in order: **stop the bleeding** (renice, restart, add a limit), **find the cause** (the leak, the job, the traffic), **prevent it** (limits in config management, alerts on memory and load, capacity for growth). Restarting a leaking service only buys time."]
  ], cmds: [["uptime · nproc", "load average · CPU count"], ["top · ps aux --sort=-%cpu | head", "who's busy"], ["free -h · ps aux --sort=-%mem | head", "memory · biggest users"], ["renice -n 10 -p PID · nice -n 10 cmd", "be polite with the CPU"], ["dmesg -T · journalctl -k", "kernel log: OOM kills"], ["MemoryMax=512M (in [Service])", "a hard memory limit"]] }
});

Object.assign(Sim.notes, {
  "s0-text": {
    tldr: "Logs are text. awk picks columns, sort and uniq count, wc counts lines, and find and xargs act on many files at once.",
    like: "Like counting votes: first group identical ballots together (sort), then count each pile (uniq -c), then line up the piles from biggest to smallest (sort -rn).",
    points: [
      "In a web log, `$1` is the IP, `$7` the path and `$9` the status code (with awk's default splitting).",
      "Status codes: 2xx OK, 3xx redirect, 4xx the client's mistake (404 not found), 5xx the server's fault.",
      "`awk '{print $1}' file` prints one column. `awk '$9 >= 500' file` keeps matching lines.",
      "`sort | uniq -c | sort -rn | head` counts things and shows the top ones.",
      "`uniq` only merges lines that are next to each other, so always `sort` first.",
      "`wc -l` counts lines. `sort -u` keeps each line once.",
      "`find DIR -name '*.gz' -delete` deletes matching files. Add `-mtime +7` for \"older than 7 days\".",
      "`xargs` turns lines into arguments: `find . -name '*.tmp' | xargs rm`."
    ],
    words: [["Field", "one column of a line, like `$1`"], ["Pipe", "`|`, sends one command's output into the next"], ["Status code", "the 3-digit result of a web request"], ["xargs", "builds a command from input lines"]],
    watch: ["Quote patterns like `'*.gz'`, or the shell expands them before find sees them.", "`uniq -c` without `sort` first gives wrong counts."]
  },
  "s0-bash": {
    tldr: "A Bash script is a file of commands. Start it with a shebang and `set -euo pipefail`, check its arguments, and exit with 0 for success or non-zero for failure.",
    like: "A script is a recipe card: anyone (or any robot like cron or CI) can follow it the same way every time, and it says clearly whether the dish worked.",
    points: [
      "Line 1 `#!/usr/bin/env bash` says which program runs the file. `chmod +x` makes it runnable.",
      "`set -e` stops on errors, `-u` on unset variables, `-o pipefail` on failures inside pipes.",
      "`$1` is the first argument, `$#` how many there are, `$?` the last exit code.",
      "Exit code 0 means success. Anything else means failure. `exit 1` reports failure.",
      "`if cmd; then ...; else ...; fi` branches on whether a command worked.",
      "`[ -f file ]`, `[ -z \"$x\" ]`, `[ \"$n\" -gt 3 ]` are tests.",
      "Always quote variables: `\"$url\"`.",
      "Send errors to stderr with `>&2` so they don't mix with normal output."
    ],
    words: [["Shebang", "the `#!` first line that picks the interpreter"], ["Exit code", "the number a command returns: 0 = OK"], ["Argument", "a value given to a script, like `$1`"], ["stderr", "the error output channel (`>&2`)"], ["Strict mode", "`set -euo pipefail`"]],
    watch: ["Without `set -e`, a script happily carries on after a failed command.", "Unquoted variables break when they're empty or contain spaces."]
  },
  "s0-git": {
    tldr: "Work on branches, merge them back, fix conflicts by editing the marked lines, and undo shared mistakes with `git revert`.",
    like: "Branches are photocopies of a document that different people edit. Merging combines the copies; a conflict is when two people rewrote the same sentence and you must choose.",
    points: [
      "A commit is a snapshot with a message. A branch is a label pointing at a commit.",
      "`git switch -c name` creates a branch. `git merge name` brings it into the current branch.",
      "Changes to different lines merge by themselves. The same line changed twice is a conflict.",
      "In a conflict, keep the right lines, delete the `<<<<<<<`, `=======` and `>>>>>>>` markers, then `git add` and `git commit`.",
      "`git merge --abort` cancels a merge that's gone wrong.",
      "`git revert SHA` undoes a commit by adding a new one: safe for shared branches.",
      "`git reset --hard` rewrites history: only for commits nobody else has.",
      "`git blame file` shows who last changed each line, and in which commit."
    ],
    words: [["Commit", "a saved snapshot of the project"], ["Branch", "a movable pointer to a line of work"], ["Merge conflict", "both sides changed the same lines"], ["Revert", "undo by adding an opposite commit"], ["HEAD", "the commit you're on now"]],
    watch: ["Committing a file that still has conflict markers breaks it. Search for `<<<<<<<` before you commit.", "Never `reset --hard` and force-push a shared branch."]
  },
  "s1-cron": {
    tldr: "cron runs commands on a schedule. Use full paths, send the output to a log file, and test your backups by listing or restoring them.",
    like: "cron is an alarm clock that runs a chore instead of ringing. But it wakes up in an empty room: no PATH, no terminal, nobody reading its messages.",
    points: [
      "A cron line is `minute hour day-of-month month day-of-week command`.",
      "`0 2 * * *` = 02:00 every day. `*/15 * * * *` = every 15 minutes. `0 3 * * 1` = 03:00 on Mondays.",
      "`crontab -e` edits your jobs, `crontab -l` lists them.",
      "Cron uses `/bin/sh`, your home folder, and a tiny PATH, so use full paths.",
      "Cron's output is mailed and usually thrown away. Add `>> /var/log/job.log 2>&1`.",
      "`grep CRON /var/log/syslog` shows whether cron started the job.",
      "`tar -czf file.tar.gz folder` makes an archive. `tar -tzf file.tar.gz` lists it.",
      "`find DIR -mtime +7 -delete` removes files older than 7 days (retention)."
    ],
    words: [["cron", "the scheduler that runs jobs on time"], ["crontab", "the list of a user's scheduled jobs"], ["Retention", "how long old backups are kept"], ["tar", "packs files into one archive"], ["2>&1", "send errors to the same place as normal output"]],
    watch: ["A job that works in your terminal can still fail in cron (PATH, working directory, no terminal).", "`%` means newline in a crontab: escape it as `\\%`.", "A backup you've never restored might not work."]
  },
  "s1-logs": {
    tldr: "journalctl filters the system log by service, priority and time. logrotate stops log files from filling the disk, as long as the app keeps writing to the new file.",
    like: "A log file is a diary that never ends. logrotate starts a fresh notebook every day, boxes up the old ones and throws away the oldest box.",
    points: [
      "`journalctl -u NAME` shows one service's log. `-p err` only errors. `--since \"1 hour ago\"` a time window.",
      "Priorities: 0 emerg … 3 err, 4 warning … 6 info, 7 debug. Lower number = more serious.",
      "`journalctl -k` shows kernel messages; `-b -1` the previous boot.",
      "`du -sh /var/log/* | sort -h` shows which logs are big.",
      "logrotate configs live in `/etc/logrotate.d/`. Typical: `daily`, `rotate 7`, `compress`, `missingok`, `notifempty`.",
      "`logrotate -d file` is a dry run. `logrotate -f file` forces a rotation.",
      "An app keeps writing to the file it opened, even after it's renamed.",
      "Fix that with `copytruncate`, or a `postrotate` script that reloads the app."
    ],
    words: [["Journal", "systemd's central log store"], ["Priority", "how serious a log line is (0-7)"], ["Rotation", "renaming, compressing and deleting old logs"], ["copytruncate", "copy the log, then empty it in place"], ["postrotate", "commands run after rotating, e.g. a reload"]],
    watch: ["Deleting a log that's still open doesn't free the space (check with `lsof +L1`).", "Without copytruncate or a reload, the app logs into the old (or deleted) file."]
  },
  "s1-perf": {
    tldr: "Check load against the number of CPUs, see who's using CPU and memory, read the kernel log for OOM kills, then fix the cause and add limits.",
    like: "Load average is the queue at the checkout: 2 tills (CPUs) with 4 people waiting means everyone's slow. nice lets someone politely wait at the back. The OOM killer is the bouncer who throws out the biggest guest when the room is full.",
    points: [
      "`uptime` shows load for 1, 5 and 15 minutes. Compare it with `nproc`.",
      "Load higher than the CPU count means work is waiting.",
      "`top` or `ps aux --sort=-%cpu` shows the busiest processes.",
      "`renice -n 10 -p PID` makes a process polite without stopping it.",
      "`free -h`: look at the \"available\" column.",
      "When memory runs out, the OOM killer kills a big process. `dmesg -T` shows `Killed process`.",
      "A service that \"keeps restarting\" may be getting OOM-killed and restarted by systemd.",
      "`MemoryMax=512M` in a unit caps that one service. Reload systemd and restart it after editing."
    ],
    words: [["Load average", "processes running or waiting for a CPU"], ["nice", "a process's politeness, -20 to 19"], ["OOM killer", "the kernel's last resort when memory runs out"], ["Memory leak", "memory that's used and never given back"], ["cgroup", "the kernel feature behind MemoryMax and container limits"]],
    watch: ["Killing the busiest process can kill important work. Try renice first.", "Restarting a leaking service only buys time; fix the leak or cap the cache."]
  }
});
