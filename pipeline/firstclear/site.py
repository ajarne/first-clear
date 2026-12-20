"""The files for a web host, in one folder.

``firstclear site`` takes the made-up league. That folder can go on any public web host.

``firstclear site --for-the-judges`` takes the real sheets. They are derived from licensed match data, so this folder
may be shown to the judges and organisers of the hackathon and to nobody else (DATA.md).
"""

from __future__ import annotations

import json
import shutil
import subprocess

from .config import REPO, WEB, Workspace

APP = ("index.html", "manifest.webmanifest", "sw.js", "record.json", "css", "js", "fonts", "img")
NOT_FOR_EVERYBODY = """
These sheets are derived from licensed match data. The licence lets you show them to the judges and organisers of the
hackathon. Use a private HTTPS host with a password. Append the contents of .judge-link.txt to its URL only in private
testing instructions. Never upload that file. Take down the site when the hackathon ends.
"""


def build(ws: Workspace, for_the_judges: bool = False) -> None:
    sheets = ws.bundle if for_the_judges else WEB / "league"
    if not (sheets / "index.json").exists():
        raise SystemExit(f"There are no sheets in {sheets}. Run: firstclear {'all' if for_the_judges else 'league'}")
    if not json.loads((WEB / "league" / "index.json").read_text())["madeUp"]:
        raise SystemExit("The public league must be made up.")
    if for_the_judges and not shutil.which("node"):
        raise SystemExit("Sealing a judge build needs Node.js 22 or newer.")
    target = REPO / (".site-for-judges" if for_the_judges else ".site")
    shutil.rmtree(target, ignore_errors=True)
    target.mkdir()
    for path in (*(WEB / name for name in APP), WEB / "league"):
        if path.is_dir():
            shutil.copytree(path, target / path.name, ignore=shutil.ignore_patterns("*.d.ts"))
        else:
            shutil.copy2(path, target)
    html = target / "index.html"
    html.write_text(html.read_text().replace("<html ", "<html data-hosted ", 1))
    if for_the_judges:
        subprocess.run(["node", WEB / "seal.js", sheets, target / "sheets.fc", REPO / ".judge-link.txt"], check=True)
        (target / "robots.txt").write_text("User-agent: *\nDisallow: /\n")
    files = [f for f in target.rglob("*") if f.is_file()]
    print(f"{len(files)} files, {sum(f.stat().st_size for f in files) / 1e6:.1f} MB in {target}")
    print(NOT_FOR_EVERYBODY if for_the_judges else "Made-up league only, this folder can go on any web host.")
