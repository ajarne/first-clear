"""A quick score for new ideas, so that nobody practises on the exam.

The exam is the record: 2026. This looks only at May to July 2025. It prints the log-loss of every group of lines, next
to the version that was kept last (lower is better), and what ten lines of each list delivered.

    firstclear trial            # try an idea
    firstclear trial --keep     # make it the version to beat
"""

from __future__ import annotations

import json
from pathlib import Path

import polars as pl

from .config import Workspace, date
from .record import equal_budget
from .scores import claim, penalty
from .sheets import Sheets, by_game, grade

KEPT = Path(__file__).resolve().parents[1] / "trial.json"
PERIODS = 2  #: refits of the season that are looked at
CHAMPION_LINES = {"ban1": "opening bans", "pick": "picks", "vs": "bans against them"}


def score(ws: Workspace) -> dict:
    season = ws.before or ws.season
    until = season.refits[PERIODS]
    graded = grade(Sheets(ws, season), until)
    lines = by_game(graded).with_columns(group=pl.col("kind").replace_strict(CHAMPION_LINES, default="habits"))
    lines = lines.with_columns(loss=pl.Series(penalty(lines, "expect")))
    ten = equal_budget(graded)["10"]
    kept = claim(lines.filter("kept"), "expect")
    return {
        "matches": f"{date(season.refits[0])} to {date(until)}",
        "loss": {group: round(float(part["loss"].mean()), 5) for (group,), part in sorted(lines.group_by("group"))},
        "kept": {name: kept[name] for name in ("lines", "claimed", "delivered")},
        "ten lines": {"delivered": ten["kept"]["mean"], "sheet": ten["sheet"]["mean"]},
    }


def run(ws: Workspace, keep: bool = False) -> None:
    now = score(ws)
    before = json.loads(KEPT.read_text()) if KEPT.exists() else now
    print(f"{now['matches']}, log-loss, lower is better")
    for group, loss in now["loss"].items():
        change = loss / before["loss"][group] - 1
        print(f"  {group:18} {loss:.5f}   kept {before['loss'][group]:.5f}   {change:+.2%}")
    for name, says, of in (("lines in focus", "claimed", "kept"), ("ten lines", "sheet", "ten lines")):
        new, old = now[of], before[of]
        print(
            f"  {name:18} delivered {100 * new['delivered']:.1f} points ({says} {100 * new[says]:.1f}), "
            f"kept {100 * old['delivered']:.1f} ({100 * old[says]:.1f})"
        )
    if keep:
        KEPT.write_text(json.dumps(now, indent=1) + "\n")
        print(f"This is now the version to beat ({KEPT.name}).")
