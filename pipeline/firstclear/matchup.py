"""Does it matter whom they play? For habits, in both groups: things only one side can have, and everything else.

opponent.py uses the other team for the first group and ignores it for the second. This is the score behind that choice.
The second group gets the better chance here: not only the other team's own number for the same line, but also how often
the line happens to teams that play against it. Opening bans are scored in drafting.py.
"""

from __future__ import annotations

import itertools

import numpy as np
import polars as pl
from scipy.special import expit

from . import opponent
from .engine import log_loss
from .scores import mean
from .sheets import Sheets


def score(sheets: dict[int, Sheets]) -> dict:
    """How much log-loss the other team saves, against the team's own number alone."""
    found = {}
    for year, book in sheets.items():
        found[str(year)] = {}
        for group, contested in (("contested", True), ("other_habits", False)):
            rows = opponent.with_the_other_team(book.first_step_habits, book.habits, contested)
            columns = [rows[c].to_numpy() for c in ("chance", "league", "theirs", "theirs_league")]
            features = opponent.contest_features(*columns)
            if not contested:
                faced, usual = _against_the_other_team(book, rows)
                more = np.nan_to_num(opponent.log_odds(faced, 0.01) - opponent.log_odds(usual, 0.01))
                features = np.column_stack([features[:, :3], more, features[:, 3]])
            found[str(year)][group] = _gain(rows, features, book.season.refits)
    return found


def _against_the_other_team(book: Sheets, rows: pl.DataFrame) -> tuple[np.ndarray, np.ndarray]:
    """Forecast and league rate of every line for "somebody who plays against this team"."""
    history, known = book.habits, {}
    for key in {(line, *_meeting(history, line, row)) for line, row in rows.select("line", "row").iter_rows()}:
        line, team, context, day, league = key
        found = history.evidence(line, team, context, day, league, facing=True)
        known[key] = book.settings_on(day, book.habit_settings).rates(line, found)
    pairs = [known[line, *_meeting(history, line, row)] for line, row in rows.select("line", "row").iter_rows()]
    return np.array([float(chance) for _, chance in pairs]), np.array([float(rate) for rate, _ in pairs])


def _meeting(history, line: str, row: int) -> tuple:
    return history.other[row], bool(history.context[line][row]), int(history.day[row]), history.league[row]


def _gain(rows: pl.DataFrame, features: np.ndarray, refits: tuple[int, ...]) -> dict:
    y, day, alone = (rows[c].to_numpy() for c in ("y", "day", "chance"))
    both = np.full(len(rows), np.nan)
    for start, end in itertools.pairwise(refits):
        here, earlier = (day >= start) & (day < end), day < start
        if here.any():
            both[here] = expit(features[here] @ opponent.fit(features[earlier], y[earlier]))
    scored = np.isfinite(both)
    saved = log_loss(np.clip(alone, 0.005, 0.995), y) - log_loss(np.clip(both, 0.005, 0.995), y)
    result = mean(saved[scored], rows["series"].to_numpy()[scored])
    return {"lines": int(scored.sum()), "loss": round(float(log_loss(alone, y)[scored].mean()), 4), "gain": result}
