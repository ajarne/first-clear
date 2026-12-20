"""Second step of the forecast: whom do they play?

The first step (engine.py) knows what a team does. Two kinds of line also depend on the other team:

* **Opening bans** aim at what the other team plays. Two things are added: how likely the other five are to pick the
  champion, compared with the average lineup of the last 30 days, and how often the champion is banned against them,
  compared with the league.
* **Contested lines** are things only one side can have, such as the first dragon or the gold lead. Added is the other
  team's own forecast for the same line.

A small logistic model joins these with the number of the first step. Its weights are refitted on the same days as the
settings, on earlier matches only, and are pulled towards "keep the first number". The other habits ignore the other
team: matchup.py shows that it adds nothing there.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
import polars as pl
from scipy.optimize import minimize
from scipy.special import expit, logit

from .history import DraftHistory, HabitHistory
from .picks import PickHistory, PickSettings

CONTESTED = (
    "o_first_blood",
    "o_dragon1",
    "o_herald",
    "o_tower1",
    "o_ahead_14",
    "o_baron1",
    "t_gold_10",
    "m_gold_10",
    "b_gold_10",
)
RIDGE = 3.0
AVERAGE_OVER = 30  #: days


def log_odds(chance, margin: float = 0.002):
    return logit(np.clip(chance, margin, 1 - margin))


def ban_features(chance, league, against, against_league, pick, average_pick) -> np.ndarray:
    """The last columns: banned against them more than against others, picked by them more than by others, and 1."""
    banned_more = np.nan_to_num(log_odds(against) - log_odds(against_league))
    picked_more = np.nan_to_num(log_odds(pick) - log_odds(average_pick))
    return np.stack([log_odds(chance), log_odds(league), banned_more, picked_more, np.ones_like(chance)], 1)


def contest_features(chance, league, theirs, theirs_league) -> np.ndarray:
    stronger = np.nan_to_num(log_odds(theirs, 0.01) - log_odds(theirs_league, 0.01))
    return np.stack([log_odds(chance, 0.01), log_odds(league, 0.01), stronger, np.ones_like(chance)], 1)


def fit(features: np.ndarray, y: np.ndarray) -> np.ndarray:
    """Logistic regression with a ridge around (1, 0, 0, ...), which means: keep the number of the first step."""
    keep = np.zeros(features.shape[1])
    keep[0] = 1.0

    def loss(weights):
        score = features @ weights
        value = (np.logaddexp(0, score) - y * score).sum() + RIDGE * ((weights - keep) ** 2).sum()
        return value, features.T @ (expit(score) - y) + 2 * RIDGE * (weights - keep)

    return minimize(loss, keep, jac=True, method="L-BFGS-B").x


class Lineups:
    """How likely is each champion to be picked by the five a team starts a series with?"""

    def __init__(self, drafts: DraftHistory, picks: PickHistory, settings: PickSettings, since: int):
        self.drafts, self.picks, self.settings = drafts, picks, settings
        self._columns = np.array([picks.index[c] for c in drafts.champions])
        starts: dict[tuple, dict[str, str]] = {}
        first: dict[tuple, int] = {}
        for series, team, number, role, player in zip(
            picks.series, picks.team, picks.number, picks.role, picks.player, strict=True
        ):
            key = (series, team)
            if number < first.get(key, 99):
                first[key], starts[key] = number, {}
            if number == first[key]:
                starts[key][role] = player
        self.chance = np.full((len(drafts.team), len(drafts.champions)), np.nan)
        for i in np.flatnonzero(drafts.day >= since):
            lineup = starts.get((drafts.series[i], drafts.team[i]))
            if lineup:
                self.chance[i] = self.of(lineup, drafts.league[i], drafts.day[i])
        self._average: dict[int, np.ndarray] = {}

    def of(self, lineup: dict[str, str], league: str, before: int) -> np.ndarray:
        return self.picks.in_lineup(lineup, league, int(before), self.settings)[self._columns]

    def average(self, before: int) -> np.ndarray:
        """The same for the average lineup of the last 30 days."""
        if before not in self._average:
            day = self.drafts.day
            recent = (day < before) & (day >= before - AVERAGE_OVER) & np.isfinite(self.chance[:, 0])
            none = np.full(self.chance.shape[1], np.nan)
            self._average[before] = self.chance[recent].mean(0) if recent.sum() > 10 else none
        return self._average[before]


@dataclass
class SecondStep:
    """Weights by the day from which they are used."""

    ban: dict[int, np.ndarray] = field(default_factory=dict)
    contest: dict[int, np.ndarray] = field(default_factory=dict)

    @staticmethod
    def _of(weights: dict[int, np.ndarray], day: int) -> np.ndarray:
        return weights[max(start for start in weights if start <= day)]

    def bans(self, day: int, features: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Forecast, and how far each feature moves it (in log-odds)."""
        weights = self._of(self.ban, day)
        return expit(features @ weights), features * weights

    def contested(self, day: int, features: np.ndarray) -> np.ndarray:
        return expit(features @ self._of(self.contest, day))


def ban_rows(
    first_step: pl.DataFrame, lineups: Lineups, facing: np.ndarray | None = None
) -> tuple[pl.DataFrame, np.ndarray]:
    """Opening-ban rows with their features. ``facing`` is the row of the other team, by default the real one: the
    neighbouring row of the draft history."""
    if facing is None:
        facing = np.arange(len(lineups.chance)) ^ 1
    known = first_step.filter(pl.col("chance").is_not_nan())
    against = known.filter(pl.col("line") == "vs").select("row", "champion", against="chance", against_league="league")
    bans = known.filter(pl.col("line") == "ban1")
    rows = bans.with_columns(facing=pl.Series(facing[bans["row"].to_numpy()])).join(
        against, left_on=["facing", "champion"], right_on=["row", "champion"], how="left", maintain_order="left"
    )
    champion = rows["champion"].to_numpy()
    pick = lineups.chance[rows["facing"].to_numpy(), champion]
    average = np.array([lineups.average(d)[c] for d, c in zip(rows["day"].to_list(), champion)])
    columns = (rows[c].to_numpy() for c in ("chance", "league", "against", "against_league"))
    return rows, ban_features(*columns, pick, average)


def with_the_other_team(first_step: pl.DataFrame, history: HabitHistory, contested: bool) -> pl.DataFrame:
    """Contested lines, or all other habits, next to the other team's forecast for the same line."""
    known = first_step.filter((pl.col("line").is_in(CONTESTED) == contested) & pl.col("chance").is_not_nan())
    row_of = {key: i for i, key in enumerate(zip(history.game, history.team))}
    facing = np.array([row_of[key] for key in zip(history.game, history.other)])
    theirs = known.select("line", "row", theirs="chance", theirs_league="league")
    return known.with_columns(facing=pl.Series(facing[known["row"].to_numpy()])).join(
        theirs, left_on=["line", "facing"], right_on=["line", "row"], how="left", maintain_order="left"
    )


def contest_rows(first_step: pl.DataFrame, history: HabitHistory) -> tuple[pl.DataFrame, np.ndarray]:
    rows = with_the_other_team(first_step, history, contested=True)
    return rows, contest_features(*(rows[c].to_numpy() for c in ("chance", "league", "theirs", "theirs_league")))


def learn(
    bans: tuple[pl.DataFrame, np.ndarray], contests: tuple[pl.DataFrame, np.ndarray], days: tuple[int, ...]
) -> SecondStep:
    """Weights for every period, each from the rows before it."""
    step = SecondStep()
    for weights, (rows, features) in ((step.ban, bans), (step.contest, contests)):
        day, y = rows["day"].to_numpy(), rows["y"].to_numpy()
        for start in days:
            weights[start] = fit(features[day < start], y[day < start])
    return step
