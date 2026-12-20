"""What is each player likely to lock, given what is still open?

Rates count only games in which a champion was open, that is neither picked earlier in the Fearless series nor banned.
A champion that is usually banned looks rare in plain counts and is taken at once when it slips through.

    chance ~ (the player's recent picks of it + trust x rate of the role) / (the player's games with it open + trust)

scaled so that the open champions add up to 1. Before the bans are known, each is multiplied by the chance that nobody
bans it. The three settings were chosen on matches before the scoring of 2026 began, and then used for 2025 as they are.
The browser does the same arithmetic (web/js/model/picks.js).
"""

from __future__ import annotations

import collections
import functools
import itertools
from dataclasses import dataclass

import numpy as np
import polars as pl

from . import tables
from .config import ROLES, Workspace
from .engine import log_loss
from .history import HOME

#: Picks older than this say nothing about what a role plays now.
ROLE_WINDOW = 200
#: A ban is never certain.
SURE_BAN = 0.95


@dataclass(frozen=True)
class PickSettings:
    own_memory: float  #: days after which a player's own pick counts a third
    role_memory: float  #: the same for what everybody in the role plays
    trust: float  #: games of the role's rate mixed into the player's own


class PickHistory:
    """Every pick of every season, one row per player and game."""

    def __init__(self, games: pl.DataFrame, roster: pl.DataFrame, draft: pl.DataFrame):
        order = games.select("game_id", "series_id", "number", "league", "day", "started").sort("started")
        row = {game: i for i, game in enumerate(order["game_id"])}
        # one row per game
        self.game_day, self.game_league = order["day"].to_numpy(), order["league"].to_numpy()
        self.game_started = order["started"].to_numpy() / 864e5
        banned = collections.defaultdict(set)
        for game, champion in draft.filter(pl.col("act") == "ban").select("game_id", "champion").iter_rows():
            if champion:
                banned[game].add(champion)
        self.champions = sorted(set(roster["champion"]) | set().union(*banned.values()))
        self.index = {champion: i for i, champion in enumerate(self.champions)}
        shape = (len(order), len(self.champions))
        self.open, self.banned = np.ones(shape, np.float32), np.zeros(shape, np.float32)
        self.gone = np.zeros(shape, bool)  #: picked earlier in the series
        self.picked = {role: np.zeros(shape, np.float32) for role in ROLES}
        # one row per pick
        picks = roster.with_columns(
            game=pl.col("game_id").replace_strict(row, default=None),
            choice=pl.col("champion").replace_strict(self.index),
        ).sort("game", "side", "role")
        self.game, self.choice = picks["game"].to_numpy(), picks["choice"].to_numpy()
        self.player, self.role, self.team = (
            picks[c].cast(pl.Utf8).to_numpy() for c in ("player_id", "role", "team_id")
        )
        self.series = order["series_id"].to_numpy()[self.game]
        self.number = order["number"].to_numpy()[self.game]
        for role in ROLES:
            mine = self.role == role
            np.add.at(self.picked[role], (self.game[mine], self.choice[mine]), 1)
        for _, games_of_series in order.with_row_index("row").sort("number").group_by("series_id"):
            so_far = np.zeros(shape[1], bool)
            for i in games_of_series["row"]:
                self.gone[i] = so_far
                so_far = so_far | (sum(self.picked[role][i] for role in ROLES) > 0)
        for game, i in row.items():
            self.banned[i, [self.index[c] for c in banned[game]]] = 1
        self.open = (~self.gone & (self.banned == 0)).astype(np.float32)
        self.has_bans = self.banned.sum(1) > 0

    @classmethod
    def of(cls, ws: Workspace) -> PickHistory:
        return cls(tables.games(ws), tables.roster(ws), tables.draft(ws))

    @property
    def day(self) -> np.ndarray:
        return self.game_day[self.game]

    @property
    def league(self) -> np.ndarray:
        return self.game_league[self.game]

    @functools.cache  # noqa: B019  one history lives as long as the run
    def role_rates(self, role: str, league: str, before: int, memory: float) -> tuple[np.ndarray, np.ndarray]:
        """For every champion: how often a player of this role takes it when it is open, and how often it is banned."""
        used = (self.game_day < before) & (before - self.game_started < ROLE_WINDOW) & self.has_bans
        weight = np.exp(-(before - self.game_started[used]) / memory)
        weight = weight * np.where(self.game_league[used] == league, HOME, 1.0)
        taken = (weight @ self.picked[role][used] + 0.02) / (2 * (weight @ self.open[used]) + 2)  # two players per role
        return taken, (weight @ self.banned[used]) / weight.sum()

    @functools.cache  # noqa: B019
    def own_games(self, player: str, before: int, memory: float) -> tuple[np.ndarray, np.ndarray]:
        """For every champion: the player's picks of it and the games in which it was open, newer games count more."""
        mine = (self.player == player) & (self.day < before) & self.has_bans[self.game]
        weight = np.exp(-(before - self.game_started[self.game[mine]]) / memory)
        taken = np.bincount(self.choice[mine], weights=weight, minlength=len(self.champions))
        return taken, weight @ self.open[self.game[mine]]

    def rates(self, player: str, role: str, league: str, before: int, s: PickSettings) -> np.ndarray:
        """The formula above, before it is scaled."""
        role_rate, _ = self.role_rates(role, league, before, s.role_memory)
        taken, games = self.own_games(player, before, s.own_memory)
        return (taken + s.trust * role_rate) / (games + s.trust)

    def in_lineup(self, lineup: dict[str, str], league: str, before: int, s: PickSettings) -> np.ndarray:
        """Chance that one of five players takes each champion in the first game of a series."""
        nobody = np.ones(len(self.champions))
        for role, player in lineup.items():
            rate = self.rates(player, role, league, before, s)
            nobody *= 1 - rate / rate.sum()
        return 1 - nobody


# --- settings and score -----------------------------------------------------------------------------------------------
GRID = {"own_memory": (45, 90, 180), "role_memory": (10, 20, 40, 80), "trust": (4, 8, 16, 32, 64, 128)}


def score(history: PickHistory, rows: np.ndarray, s: PickSettings, by: str = "both") -> dict[str, np.ndarray]:
    """Log-loss and rank of the real pick, with the bans known and before any ban.

    ``by``: "both" is the forecast, "role" uses only what the role plays, "own" only the player's own games.
    """
    found = {"loss": [], "rank": [], "loss_before_bans": [], "rank_before_bans": []}
    days, leagues = history.day, history.league
    for i in rows:
        role_rate, ban_rate = history.role_rates(history.role[i], leagues[i], days[i], s.role_memory)
        if by == "role":
            rate = role_rate.copy()
        elif by == "own":
            taken, games = history.own_games(history.player[i], days[i], s.own_memory)
            rate = taken / np.maximum(games, 1) + 1e-6 * (1 + role_rate)
        else:
            rate = history.rates(history.player[i], history.role[i], leagues[i], days[i], s)
        rate = np.where(history.gone[history.game[i]], 0, rate)
        for name, chance in (
            ("", rate * (history.banned[history.game[i]] == 0)),
            ("_before_bans", rate * (1 - np.clip(ban_rate, 0, SURE_BAN))),
        ):
            chance = chance / chance.sum()
            real = chance[history.choice[i]]
            found[f"loss{name}"].append(log_loss(max(real, 1e-6), 1))
            found[f"rank{name}"].append((chance > real).sum() + ((chance == real).sum() - 1) / 2)
    return {name: np.array(values, float) for name, values in found.items()}


def choose(history: PickHistory, start: int, end: int) -> PickSettings:
    """The settings with the best log-loss, bans known, on picks between two days."""
    rows = np.flatnonzero((history.day >= start) & (history.day < end))
    options = [PickSettings(*values) for values in itertools.product(*GRID.values())]
    return min(options, key=lambda s: score(history, rows, s)["loss"].mean())
