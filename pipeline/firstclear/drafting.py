"""The record of the draft forecasts: opening bans, likely picks, and what changes from game to game under Fearless."""

from __future__ import annotations

import numpy as np
import polars as pl

from . import engine, habits, opponent, picks
from .config import ROLES, Workspace
from .scores import mean
from .sheets import Sheets

NAMES_ON_THE_LIST = 5
PLACEBO_DRAWS = 5


# --- opening bans -----------------------------------------------------------------------------------------------------
class BanTest:
    """Every opening-ban line of one season. ``facing`` swaps the other team for a different one."""

    def __init__(self, sheets: Sheets, facing: np.ndarray | None = None):
        self.drafts, self.refits = sheets.drafts, sheets.season.refits
        rows, self.features = opponent.ban_rows(sheets.first_step_drafts, sheets.lineups, facing)
        row = rows["row"].to_numpy()
        self.rows = rows.with_columns(
            real=pl.Series(self.drafts.happened["ban1"].sum(1)[row]), league_name=pl.Series(self.drafts.league[row])
        )
        self.y, self.day = rows["y"].to_numpy(), rows["day"].to_numpy()
        self.scored = self.day >= self.refits[0]
        self.series = rows["series"].to_numpy()[self.scored]

    def forecast(self, weights: np.ndarray | None = None) -> np.ndarray:
        """With the weights given, or with weights learned on the rows before each period."""
        chance = np.full(len(self.y), np.nan)
        for start, end in zip(self.refits[:-1], self.refits[1:]):
            here, before = (self.day >= start) & (self.day < end), self.day < start
            learned = opponent.fit(self.features[before], self.y[before]) if weights is None else weights
            chance[here] = opponent.expit(self.features[here] @ learned)
        return chance

    def loss(self, chance: np.ndarray) -> np.ndarray:
        return engine.log_loss(np.clip(chance[self.scored], 0.003, 0.997), self.y[self.scored])

    def caught(self, score: np.ndarray) -> pl.DataFrame:
        """How many of the real bans are among the five best names, for every team and game?"""
        return (
            self.rows.with_columns(score=pl.Series(score))
            .filter(pl.Series(self.scored) & (pl.col("real") > 0))
            .sort("score", descending=True, maintain_order=True)
            .group_by("row", maintain_order=True)
            .agg(
                pl.col("y").head(NAMES_ON_THE_LIST).sum().alias("caught"),
                pl.col("series", "league_name").first(),
            )
            .sort("row")
        )


def _random_other_team(sheets: Sheets, rng: np.random.Generator) -> np.ndarray:
    """For every draft the row of another team of the same league that played within the last 30 days."""
    drafts, known = sheets.drafts, np.isfinite(sheets.lineups.chance[:, 0])
    facing = np.arange(len(drafts.team)) ^ 1
    for i in np.flatnonzero(drafts.day >= sheets.season.combine_from):
        recent = (drafts.day <= drafts.day[i]) & (drafts.day >= drafts.day[i] - opponent.AVERAGE_OVER)
        uninvolved = (drafts.team != drafts.team[i]) & (drafts.team != drafts.other[i])
        pool = np.flatnonzero(recent & uninvolved & (drafts.league == drafts.league[i]) & known)
        if len(pool):
            facing[i] = rng.choice(pool)
    return facing


def opening_bans(sheets: dict[int, Sheets]) -> dict:
    """Five names against the three bans that open a draft, and what knowing the other team adds.

    Two checks: with a random other team the gain must vanish (``placebo``), and weights learned on one season must
    work on the other (``weights_of``).
    """
    tests = {year: BanTest(s) for year, s in sheets.items()}
    found = {}
    for year, test in tests.items():
        rate, alone = test.rows["league"].to_numpy(), test.rows["chance"].to_numpy()
        share = (test.rows["times"] / test.rows["games"].clip(1)).to_numpy()
        ours = test.forecast()
        loss = {name: test.loss(v) for name, v in (("league", rate), ("own", alone), ("ours", ours))}
        lists = {"last20": share + 1e-3 * rate, "league": rate, "own": alone, "ours": ours}
        caught = {name: test.caught(score) for name, score in lists.items()}
        leagues = caught["ours"]["league_name"].unique().sort().to_list()
        rng, gains, names = np.random.default_rng(1), [], []
        for _ in range(PLACEBO_DRAWS):
            placebo = BanTest(sheets[year], _random_other_team(sheets[year], rng))
            chance = placebo.forecast()
            gains.append((loss["own"] - placebo.loss(chance)).mean())
            names.append(placebo.caught(chance)["caught"].mean())
        found[str(year)] = {
            "lines": int(test.scored.sum()),
            "loss": {name: round(float(v.mean()), 4) for name, v in loss.items()},
            "own_adds": mean(loss["league"] - loss["own"], test.series),
            "other_adds": mean(loss["own"] - loss["ours"], test.series),
            "caught": {"all": _lists(caught), **{name: _lists(caught, name) for name in leagues}},
            "placebo": {
                "adds": round(float(np.mean(gains)), 4),
                "caught": round(float(np.mean(names)), 2),
                "draws": PLACEBO_DRAWS,
            },
        }
        for other, taught in tests.items():
            if other != year:
                chance = test.forecast(opponent.fit(taught.features, taught.y))
                gain = loss["own"] - test.loss(chance)
                found[str(year)]["weights_of"] = {
                    "season": other,
                    "adds": mean(gain, test.series),
                    "caught": round(float(test.caught(chance)["caught"].mean()), 2),
                }
    return found


def _lists(caught: dict[str, pl.DataFrame], league: str | None = None) -> dict:
    if league:
        caught = {name: table.filter(pl.col("league_name") == league) for name, table in caught.items()}
    return {
        "drafts": len(caught["ours"]),
        **{name: mean(t["caught"].to_numpy(), t["series"].to_numpy()) for name, t in caught.items()},
    }


# --- likely picks -----------------------------------------------------------------------------------------------------
def likely_picks(ws: Workspace, sheets: dict[int, Sheets]) -> dict:
    """How often do five names per role hold the real pick?"""
    found = {}
    for year, s in sheets.items():
        history, settings = s.picks, s.pick_settings
        scored = (history.day >= s.season.scored_from) & (history.day < s.season.refits[-1])
        leagues = np.unique(history.league[scored]) if year == ws.season.year else []
        for name, rows in [(str(year), scored), *((x, scored & (history.league == x)) for x in leagues)]:
            found[name] = _pick_score(history, np.flatnonzero(rows), settings)
    return found


def _pick_score(history: picks.PickHistory, rows: np.ndarray, settings: picks.PickSettings) -> dict:
    scores = {name: picks.score(history, rows, settings, name) for name in ("both", "role", "own")}
    series, number = history.series[rows], history.number[rows]
    result = {"picks": len(rows), "by_game": {}}
    for when, suffix in (("bans_known", ""), ("before_bans", "_before_bans")):
        hit = {name: (s[f"rank{suffix}"] < NAMES_ON_THE_LIST).astype(float) for name, s in scores.items()}
        result[when] = {name: mean(v, series) for name, v in hit.items()}
        result[when]["better_than_role"] = mean(hit["both"] - hit["role"], series)
        for game in range(1, 6):
            here = number == game
            if here.sum() >= 20:
                entry = result["by_game"].setdefault(str(game), {"picks": int(here.sum())})
                entry[when] = round(float(hit["both"][here].mean()), 3)
                entry[f"{when}_own"] = round(float(hit["own"][here].mean()), 3)
    return result


# --- Fearless ---------------------------------------------------------------------------------------------------------
GAMES = (("1", (1,)), ("2", (2,)), ("3", (3,)), ("4-5", (4, 5)))
#: A player needs this many recorded games before "never played on stage" means anything.
KNOWN_PLAYER = 20


def fearless(ws: Workspace) -> dict:
    """What every team does differently as the series goes on."""
    main = habits.load(ws, ws.season)
    result = {"drafts": len(main), "first_three": {}}
    for role in ROLES:
        result["first_three"][role] = _by_number(main, f"d_{role}_first3")
    history = picks.PickHistory.of(ws)
    order = np.argsort(history.day, kind="stable")
    seen: dict[str, list[int]] = {}
    new, number = [], []
    for day in np.unique(history.day):  # matches of one day do not know about each other
        today = order[history.day[order] == day]
        for i in today:
            earlier = seen.get(history.player[i], [])
            if len(earlier) >= KNOWN_PLAYER:
                new.append(history.choice[i] not in earlier)
                number.append(history.number[i])
        for i in today:
            seen.setdefault(history.player[i], []).append(history.choice[i])
    new, number = np.array(new, float), np.array(number)
    result["new_champions"] = {
        name: {"share": round(float(new[np.isin(number, games)].mean()), 3), "picks": int(np.isin(number, games).sum())}
        for name, games in GAMES
    }
    return result


def _by_number(table: pl.DataFrame, habit: str) -> dict:
    table = table.filter(pl.col(habit).is_not_null())
    y, number, series = (table[c].to_numpy() for c in (habit, "number", "series_id"))
    late, first = number >= 3, number == 1
    return {
        "by_game": {
            name: {
                "share": round(float(y[np.isin(number, games)].mean()), 3),
                "drafts": int(np.isin(number, games).sum()),
            }
            for name, games in GAMES
        },
        "change": {
            "mean": round(float(y[late].mean() - y[first].mean()), 3),
            "range": difference(y, series, late, first),
        },
    }


def difference(y: np.ndarray, series: np.ndarray, a: np.ndarray, b: np.ndarray, draws: int = 1500) -> list[float]:
    """95% range of mean(y[a]) - mean(y[b]), drawing whole series."""
    _, which = np.unique(series, return_inverse=True)
    drawn = np.random.default_rng(0).integers(0, which.max() + 1, (draws, which.max() + 1))
    means = []
    for group in (a, b):
        total = np.bincount(which[group], weights=y[group], minlength=which.max() + 1)
        count = np.bincount(which[group], minlength=which.max() + 1)
        means.append(total[drawn].sum(1) / np.maximum(count[drawn].sum(1), 1))
    return [round(float(v), 3) for v in np.percentile(means[0] - means[1], [2.5, 97.5])]
