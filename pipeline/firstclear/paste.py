"""What is a line worth that a coach brings along? Only a count is known: so often in so many games.

Two things are learned from the graded record of each kind of line (``learn``), on one season, and tested on another:

* **Games to believe.** After this many fresh games half of what stands out can be believed. It differs a lot: about a
  dozen games show that a team drafts slowly, a hundred do not show whether it takes the first dragon.
* **Old games.** A team changes, so game 40 on a sheet says less than game 4. ``fresh`` turns a number of games into
  what they are worth. It peaks at about 20 games: a longer list does not make a line truer.

    expect = (fresh x share + believe x league) / (fresh + believe)

The browser does the same arithmetic (web/js/model/shrink.js), tests/test_contract.py compares the two.
"""

from __future__ import annotations

import numpy as np
import polars as pl

from .engine import log_loss
from .scores import claim

#: Sheets of these lengths are used for learning and testing. 999 is the whole season.
LENGTHS = (5, 10, 20, 40, 999)
PEAKS = (12.0, 15.0, 18.0, 21.0, 25.0, 30.0, 40.0, 60.0)
BELIEVE = np.geomspace(3, 1500, 28)
#: A kind of line with little data of its own is pulled towards the average kind, as if by this many lines.
PULL = 2000


def fresh(games, peak: float):
    """Games on a sheet, counted in games that were played just now."""
    return games / (1 + (games / peak) ** 2)


def expect(times, games, league, believe: float, peak: float):
    worth = fresh(games, peak)
    share = times / np.maximum(games, 1)
    return (worth * share + believe * league) / (worth + believe)


def learn(lines: pl.DataFrame) -> dict:
    """Games to believe for every kind of line, and the length at which a sheet is worth most.

    ``lines`` has one row per line, game and length of the sheet: kind, times, games, rate, y.
    """
    kinds = lines["kind"].unique().sort().to_list()
    kind = np.searchsorted(kinds, lines["kind"].to_numpy())
    times, games, rate, y = (lines[c].to_numpy().astype(float) for c in ("times", "games", "rate", "y"))
    rate, count = rate.clip(0.005, 0.995), np.bincount(kind)
    best = None
    for peak in PEAKS:
        loss = np.stack(
            [np.bincount(kind, log_loss(expect(times, games, rate, b, peak).clip(0.003, 0.997), y)) for b in BELIEVE]
        )  # [candidate, kind]
        together = loss.sum(1) / count.sum()
        chosen = (loss / len(LENGTHS) + PULL * together[:, None]).argmin(0)
        total = loss[chosen, np.arange(len(kinds))].sum()
        if best is None or total < best[0]:
            best = total, peak, chosen, int(together.argmin())
    _, peak, chosen, usual = best
    return {
        "peak": peak,
        "believe": {name: round(float(BELIEVE[c]), 1) for name, c in zip(kinds, chosen)},
        "usual": round(float(BELIEVE[usual]), 1),
    }


def apply(lines: pl.DataFrame, settings: dict) -> pl.DataFrame:
    believe = lines["kind"].replace_strict(settings["believe"], default=settings["usual"]).to_numpy()
    columns = (lines[c].to_numpy().astype(float) for c in ("times", "games", "rate"))
    return lines.with_columns(expect=pl.Series(expect(*columns, believe, settings["peak"])))


def test(lines: pl.DataFrame, settings: dict, stands_out: float, kept: float, enough: int) -> list[dict]:
    """For every length of the sheet: what stood out claimed and delivered, and what this module kept of it."""
    lines = apply(lines, settings).with_columns(share=pl.col("times") / pl.col("games").clip(1))
    found = []
    for length in LENGTHS:
        here = lines.filter(pl.col("length") == length)
        far = (pl.col("share") - pl.col("rate")).abs() >= stands_out
        found.append(
            {
                "games": length,
                "sheet": claim(here.filter(far & (pl.col("games") >= min(enough, length))), "share"),
                "kept": claim(here.filter((pl.col("expect") - pl.col("rate")).abs() >= kept), "expect"),
            }
        )
    return found
