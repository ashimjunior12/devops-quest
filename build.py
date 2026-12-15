#!/usr/bin/env python3
"""Bundle src/ into one self-contained page.
dist/devops-quest.html -> page body (for publishing as an artifact)
index.html             -> full HTML document (open locally / any static host)
_site/                 -> index.html + public/ (manifest, service worker, icons): the folder that gets hosted
The Playground's starter project and solutions (playground/) are embedded as PG_FILES."""
import json
from pathlib import Path
root = Path(__file__).parent
src = root / "src"

def tree(d):
    d = root / "playground" / d
    return {p.relative_to(d).as_posix(): p.read_text() for p in sorted(d.rglob("*")) if p.is_file()}

pg = json.dumps({"starter": tree("starter"), "solution": tree("solution")}, ensure_ascii=False).replace("</", "<\\/")
shell = (src / "shell.html").read_text()
css = (src / "style.css").read_text()
# The Academy's simulation engine: plain scripts with no DOM, also loaded by tests/load-sim.js
SIM_FILES = ["sim-core.js", "sim-parse.js", "sim-shell.js", "sim-linux.js", "sim-net.js", "sim-docker.js", "sim-world.js", "sim-cicd.js", "sim-cloud.js", "sim-k8s.js", "sim-obs.js", "sim-ops.js", "sim-net2.js", "sim-k8s2.js", "sim-sec.js", "sim-sec2.js", "sim-canon.js", "sim-missions-a.js", "sim-missions-b.js", "sim-missions-c.js", "sim-missions-d.js", "sim-missions-e.js", "sim-missions-f.js", "sim-missions-g.js", "sim-missions-h.js", "sim-missions-i.js", "sim-learn-0.js", "sim-learn-1.js", "sim-learn-2.js", "sim-learn-3.js", "sim-learn-4.js", "sim-learn-5.js", "sim-learn-6.js", "sim-learn-7.js", "sim-learn-8a.js", "sim-learn-8b.js", "sim-learn-9.js", "sim-learn-10.js", "sim-learn-11.js", "sim-notes.js", "sim-lessons-f.js", "sim-lessons-g.js", "sim-lessons-h.js", "sim-lessons-i.js", "sim-deep.js", "sim-playbook.js", "sim-examples.js", "sim-reviews.js", "sim-stage-notes.js", "sim-exercises.js", "sim-exercises-sec.js"]
order = ["core.js"] + SIM_FILES + ["games.js", "engines2.js", "levels-act1.js", "levels-act2.js", "levels-act3.js", "levels-act4.js",
         "levels-pro.js", "tracks.js", "rewards.js", "extras.js", "pages.js", "playground.js", "code-intel.js", "academy-code.js", "academy.js", "academy-review.js", "academy-stage-notes.js", "academy-exercises.js", "app.js"]
js = f"const PG_FILES = {pg};\n" + "\n".join((src / f).read_text() for f in order)
import datetime
stamp = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
page = shell.replace("/*CSS*/", css).replace("/*JS*/", js).replace("/*BUILD*/", stamp)
(root / "dist").mkdir(exist_ok=True)
(root / "dist" / "devops-quest.html").write_text(page)
head, body = page.split("</style>", 1)
doc = ('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
       '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'
       + head + "</style>\n</head>\n<body>\n" + body + "\n</body>\n</html>\n")
(root / "index.html").write_text(doc)
# _site/ = what gets hosted: the page plus the app files (manifest, service worker, icons)
import shutil
site = root / "_site"
shutil.rmtree(site, ignore_errors=True)
shutil.copytree(root / "public", site)
shutil.copy(root / "index.html", site / "index.html")
print("built", len(page), "bytes")
