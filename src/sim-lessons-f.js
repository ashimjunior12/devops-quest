/* ===================== Academy notes: Phase 1, foundations =====================
   Same shape as sim-notes.js. (Lessons now live in sim-learn-*.js.) */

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
