"""Who wins? The chance of a series before its first draft, from nothing but earlier results.

Every team has a rating. Two ratings give the chance of a game, and after the game both move towards what happened, by
more if it was a surprise (Elo). A series is played until somebody has won enough games, each with the same chance. The
two settings are chosen on the season before, so the season on the Record page had no say in them.
"""

from __future__ import annotations

import itertools
import math
from dataclasses import dataclass

import numpy as np
import polars as pl

from . import tables
from .config import Workspace


@dataclass(frozen=True)
class Settings:
    step: float = 40  #: by how much a rating moves when a game was a complete surprise
    carry: float = 0.6  #: what is left of a rating after the winter


GRID = [Settings(step, carry) for step in (16, 24, 32, 40, 50, 64) for carry in (0.3, 0.6, 1.0)]
SCALE = 400


@dataclass(frozen=True)
class Forecast:
    series: str
    league: str
    season: int
    teams: tuple[str, str]
    game: float  #: chance of the first team to win one game
    need: int  #: games it takes to win the series
    won: tuple[int, int]

    @property
    def chance(self) -> float:
        """Of the first team to win the series."""
        return of_series(self.game, self.need)


def of_series(game: float, need: int) -> float:
    """The last game is a win, and before it the other side has won fewer than ``need``."""
    return sum(math.comb(need - 1 + lost, lost) * game**need * (1 - game) ** lost for lost in range(need))


def of_game(ours: float, theirs: float) -> float:
    return 1 / (1 + 10 ** ((theirs - ours) / SCALE))


def replay(games: pl.DataFrame, settings: Settings) -> tuple[list[Forecast], dict[str, float]]:
    """Every series with the chance it had before it began, oldest first, and the ratings after the last one."""
    rating: dict[str, float] = {}
    found, year = [], None
    rows = games.filter(pl.col("winner").is_not_null()).sort("started").iter_rows(named=True)
    for series, played in itertools.groupby(rows, key=lambda row: row["series_id"]):
        played = list(played)
        first = played[0]
        if year is not None and first["season"] != year:
            rating = {team: value * settings.carry for team, value in rating.items()}
        year = first["season"]
        teams = tuple(sorted((first["blue"], first["red"])))
        chance = of_game(*(rating.get(t, 0.0) for t in teams))
        won = tuple(sum(row["winner"] == t for row in played) for t in teams)
        found.append(Forecast(series, first["league"], year, teams, chance, needed(first["format"]), won))
        for row in played:
            blue, red = row["blue"], row["red"]
            move = settings.step * ((row["winner"] == blue) - of_game(rating.get(blue, 0.0), rating.get(red, 0.0)))
            rating[blue] = rating.get(blue, 0.0) + move
            rating[red] = rating.get(red, 0.0) - move
    return found, rating


def needed(format: str | None) -> int:
    """ "best-of-5" takes three wins."""
    digits = [c for c in format or "" if c.isdigit()]
    return (int(digits[-1]) + 1) // 2 if digits else 2


def finished(found: list[Forecast], season: int, league: str | None = None) -> list[Forecast]:
    """Series with a winner."""
    return [f for f in found if f.season == season and f.won[0] != f.won[1] and league in (None, f.league)]


def score(found: list[Forecast]) -> dict:
    """How the favourites did. ``coin`` is the loss of always saying 50%."""
    said = np.array([f.chance for f in found])
    came = np.array([f.won[0] > f.won[1] for f in found], float)
    sure = np.clip(np.where(came > 0, said, 1 - said), 1e-6, None)
    favourite = np.maximum(said, 1 - said)
    held = (said >= 0.5) == (came > 0)
    order = np.argsort(favourite, kind="stable")
    return {
        "series": len(found),
        "loss": round(float(-np.log(sure).mean()), 4),
        "coin": round(math.log(2), 4),
        "said": round(float(favourite.mean()), 4),
        "won": round(float(held.mean()), 4),
        "steps": [
            {"said": round(float(favourite[part].mean()), 4), "won": round(float(held[part].mean()), 4), "n": len(part)}
            for part in np.array_split(order, 4)
        ],
    }


def choose(games: pl.DataFrame, season: int) -> Settings:
    """The settings that forecast one season best."""

    def loss(settings: Settings) -> float:
        return score(finished(replay(games, settings)[0], season))["loss"]

    return min(GRID, key=loss)


def settings_for(ws: Workspace) -> Settings:
    return choose(tables.games(ws), ws.before.year) if ws.before else Settings()


def record(ws: Workspace) -> dict:
    """For the Record page: the season, league by league, with settings that were chosen on the one before."""
    settings = settings_for(ws)
    found, _ = replay(tables.games(ws), settings)
    year = ws.season.year
    of = {name: finished(found, year, name) for name in ("LCS", "LEC")}
    return {
        "chosen_on": ws.before.year if ws.before else None,
        "step": settings.step,
        "carry": settings.carry,
        str(year): {"all": score(finished(found, year))}
        | {name: score(series) for name, series in of.items() if len(series) >= 40},
    }
