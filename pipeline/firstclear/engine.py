"""First step of the forecast: how much of a team's own record should be believed?

A team's share is pulled towards the league rate. How hard is decided per kind of line and from a fixed list of
candidates: how fast the league rate moves, how fast the team's old games fade, and what we believe before seeing a
single game of the team (``PRIORS``). The choice is made again on the first day of every period in ``Season.refits``,
by what would have forecast earlier matches best. Nothing from the tested match or later is ever used.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import polars as pl
from scipy.special import betaln, logsumexp

from .config import Season
from .habits import HABITS
from .history import CHAMPION_LINES, LEAGUE_MEMORY, OWN_MEMORY, DraftHistory, Evidence, HabitHistory

#: A prior is a mixture of beta distributions centred on the league rate: how many games of evidence each part is worth,
#: and its share. One part: "a habit needs M games to be half believed". Two parts: "most teams are ordinary (first
#: number), a few have a real habit (second number)".
Prior = tuple[tuple[float, ...], tuple[float, ...]]
PRIORS: list[Prior] = [
    *(((m,), (1.0,)) for m in (6.0, 8.0, 12.0, 16.0, 24.0, 32.0, 48.0, 64.0, 96.0, 128.0, 256.0, 1024.0)),
    *(((400.0, 5.0), (1 - share, share)) for share in (0.02, 0.05, 0.1, 0.2, 0.35, 0.5)),
    *(((64.0, 5.0), (1 - share, share)) for share in (0.05, 0.1, 0.2, 0.35)),
    *(((24.0, 4.0), (1 - share, share)) for share in (0.1, 0.25)),
]
#: With little data of its own, a kind of line is pulled towards what works for all kinds by at most this many nats.
PULL = 6.0
CANDIDATES = [
    (league, own, prior)
    for league in range(len(LEAGUE_MEMORY))
    for own in range(len(OWN_MEMORY))
    for prior in range(len(PRIORS))
]


def expect(happened, games, league, prior: Prior):
    """Chance in the next game: the posterior mean after ``happened`` of ``games``. Counts may be fractions.

    The browser does the same arithmetic for pasted lines (web/js/model/shrink.js).
    """
    league = np.clip(league, 0.003, 0.997)
    happened = np.clip(happened, 0, games)
    weights, means = [], []
    for worth, share in zip(*prior):
        a, b = league * worth, (1 - league) * worth
        weights.append(np.log(share) + betaln(happened + a, games - happened + b) - betaln(a, b))
        means.append((happened + a) / (games + worth))
    weights = np.stack(weights)
    return (np.exp(weights - logsumexp(weights, 0)) * np.stack(means)).sum(0)


def log_loss(chance, happened):
    return -(happened * np.log(chance) + (1 - happened) * np.log(1 - chance))


# --- replay -----------------------------------------------------------------------------------------------------------
def _columns() -> list[str]:
    fades = range(len(OWN_MEMORY))
    return [
        "times",
        "games",
        *(f"league_{a}" for a in range(len(LEAGUE_MEMORY))),
        *(f"happened_{a}_{b}" for a in range(len(LEAGUE_MEMORY)) for b in fades),
        *(f"games_{b}" for b in fades),
    ]


def replay_habits(history: HabitHistory, season: Season) -> pl.DataFrame:
    """Every habit of every team and game since ``learn_from``: what was known that morning, and what happened."""
    rows = []
    for habit in HABITS:
        for i in np.flatnonzero(history.seen[habit] & (history.day >= season.learn_from)):
            found = history.evidence(
                habit, history.subject[habit][i], history.context[habit][i], history.day[i], history.league[i]
            )
            what = habit, i, -1, history.day[i], history.series[i], history.happened[habit][i]
            rows.append((*what, *found.sheet, *found.league, *found.happened.ravel(), *found.games))
    return pl.DataFrame(rows, schema=["line", "row", "champion", "day", "series", "y", *_columns()], orient="row")


def replay_drafts(history: DraftHistory, season: Season) -> pl.DataFrame:
    """The same for champion lines somebody would write down."""
    parts, known = [], {}
    for kind in CHAMPION_LINES:
        for i in np.flatnonzero(history.day >= season.learn_from):
            key = (kind, history.team[i], history.day[i])
            if key not in known:
                known[key] = history.evidence(kind, history.team[i], history.day[i], history.league[i])
            found = known[key]
            c = np.flatnonzero((history.applies[kind][i] > 0) & history.worth_a_line(found))
            if not len(c):
                continue
            counts = [found.sheet[0][c], found.sheet[1][c]]
            rates = [*found.league[:, c], *found.happened[:, :, c].reshape(-1, len(c)), *found.games[:, c]]
            parts.append(
                pl.DataFrame(
                    {
                        "line": [kind] * len(c),
                        "row": [int(i)] * len(c),
                        "champion": c,
                        "day": [int(history.day[i])] * len(c),
                        "series": [history.series[i]] * len(c),
                        "y": history.happened[kind][i, c].astype(float),
                        **{name: np.asarray(v, float) for name, v in zip(_columns(), counts + rates)},
                    }
                )
            )
    return pl.concat(parts)


# --- settings ---------------------------------------------------------------------------------------------------------
@dataclass(frozen=True)
class Settings:
    """The candidate chosen for every kind of line, for one period."""

    by_line: dict[str, int]
    for_all: int

    def of(self, line: str) -> tuple[int, int, Prior]:
        league, own, prior = CANDIDATES[self.by_line.get(line, self.for_all)]
        return league, own, PRIORS[prior]

    def rates(self, line: str, found: Evidence) -> tuple[np.ndarray, np.ndarray]:
        """League rate and forecast from the team's own games."""
        league, own, prior = self.of(line)
        rate = found.league[league]
        chance = expect(found.happened[league, own], found.games[own], rate, prior)
        return rate, np.clip(chance, 0.005, 0.995)


def choose(replayed: pl.DataFrame, days: list[int]) -> dict[int, Settings]:
    """For each of the days: the candidate with the best log-loss on rows before that day, per kind of line."""
    y, lines = replayed["y"].to_numpy(), np.unique(replayed["line"].to_numpy())
    line = np.searchsorted(lines, replayed["line"].to_numpy())
    period = np.searchsorted(days, replayed["day"].to_numpy(), side="right")  # 0: before the first day
    cell, shape = line * (len(days) + 1) + period, (len(lines), len(days) + 1)
    loss = np.empty((len(CANDIDATES), *shape))
    for i, (league, own, prior) in enumerate(CANDIDATES):
        evidence = (replayed[c].to_numpy() for c in (f"happened_{league}_{own}", f"games_{own}", f"league_{league}"))
        chance = np.clip(expect(*evidence, PRIORS[prior]), 0.005, 0.995).astype(np.float32)
        loss[i] = np.bincount(cell, log_loss(chance, y), minlength=shape[0] * shape[1]).reshape(shape)
    rows = np.bincount(period, minlength=shape[1])
    chosen = {}
    for i, start in enumerate(days):
        before = loss[:, :, : i + 1].sum(2)  # [candidate, line]
        average = before.sum(1) / rows[: i + 1].sum()
        pull = PULL * (average - average.min()) / (np.ptp(average) + 1e-12)
        best = (before + pull[:, None]).argmin(0)
        chosen[start] = Settings(dict(zip(lines.tolist(), best.tolist())), int(average.argmin()))
    return chosen


def forecast(replayed: pl.DataFrame, settings: dict[int, Settings]) -> pl.DataFrame:
    """League rate and forecast for every row, with the settings of its period. Rows before the first day stay empty."""
    n, starts = len(replayed), sorted(settings)
    rate, chance = np.full(n, np.nan), np.full(n, np.nan)
    day, line = replayed["day"].to_numpy(), replayed["line"].to_numpy()
    for start, end in zip(starts, [*starts[1:], np.inf]):
        for name in np.unique(line):
            here = (day >= start) & (day < end) & (line == name)
            league, own, prior = settings[start].of(name)
            part = replayed.filter(pl.Series(here))
            rate[here] = part[f"league_{league}"].to_numpy()
            evidence = part[f"happened_{league}_{own}"].to_numpy(), part[f"games_{own}"].to_numpy()
            chance[here] = np.clip(expect(*evidence, rate[here], prior), 0.005, 0.995)
    return replayed.select("line", "row", "champion", "day", "series", "y", "times", "games").with_columns(
        league=pl.Series(rate), chance=pl.Series(chance)
    )
