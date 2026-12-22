"""The files for a web host, in one folder.

``firstclear site`` takes the app, the practice league and, if ``firstclear export`` has run on this computer, the
sheets of the real matches. The organisers allow entrants to show derived counts and forecasts in a public demo
(DATA.md). The feeds themselves never leave the cache.

``firstclear site --practice`` leaves the real matches out.
"""

from __future__ import annotations

import json
import shutil

from .config import REPO, WEB, Workspace

APP = ("index.html", "manifest.webmanifest", "sw.js", "record.json", "css", "js", "fonts", "img", "league")


def build(ws: Workspace, practice: bool = False) -> None:
    if not json.loads((WEB / "league" / "index.json").read_text())["madeUp"]:
        raise SystemExit("The practice league must be made up. Run: firstclear league")
    real = not practice and (ws.bundle / "index.json").exists()
    target = REPO / ".site"
    shutil.rmtree(target, ignore_errors=True)
    target.mkdir()
    for path in (WEB / name for name in APP):
        if path.is_dir():
            shutil.copytree(path, target / path.name, ignore=shutil.ignore_patterns("*.d.ts"))
        else:
            shutil.copy2(path, target)
    if real:
        shutil.copytree(ws.bundle, target / "data")
    files = [f for f in target.rglob("*") if f.is_file()]
    print(f"{len(files)} files, {sum(f.stat().st_size for f in files) / 1e6:.1f} MB in {target}")
    print("With the sheets of the real matches." if real else "Practice league only.")
