"""What was known on the morning of a match: every habit and every champion line, counted on earlier matches only.

Two kinds of history answer the same question, ``evidence``: how often does the league do this, and how often does this
team? Both answer it several times, for several speeds at which old games are forgotten. Which speed is right is decided
in engine.py.
"""

from __future__ import annotations

import collections
from dataclasses import dataclass

import numpy as np
import polars as pl

from . import habits, tables
from .config import SHEET_GAMES, Season, Workspace
from .habits import HABITS

#: Days after which a game of the league, or of the team itself, counts about a third.
LEAGUE_MEMORY = (15, 30, 45)
OWN_MEMORY = (15, 25, 40, 90)
#: Games of the team's own league count three times in the league rate.
HOME = 3.0
#: Phase one of the draft is the first six bans.
PHASE_ONE = 6

#: Area, wording, and what exactly counts.
CHAMPION_LINES = {
    "ban1": (
        "Bans",
        "{who} ban {champion} in phase one",
        "One of their first three bans. Games of a series in which the champion is already gone do not count.",
    ),
    "pick": (
        "Picks",
        "{who} pick {champion} when it is open",
        "One of their five picks. Games in which the champion is banned or already gone do not count.",
    ),
    "vs": (
        "Bans against them",
        "Opponents ban {champion} against {who}",
        "One of the five bans of the other team. Games in which the champion is already gone do not count.",
    ),
}


@dataclass(frozen=True)
class Evidence:
    """Counts behind a line. For champion lines every field has one more axis, the champion."""

    league: np.ndarray  #: [league memory] rate of the league
    happened: np.ndarray  #: [league memory, own memory] times it happened, newer games count more
    games: np.ndarray  #: [own memory] games in which it could have happened, weighted the same way
    sheet: tuple  #: times and games among the last 20, unweighted: what a spreadsheet shows


class HabitHistory:
    """The yes-or-no habits. ``context`` is what shifts a habit for every team: the side, or first pick in the draft."""

    def __init__(self, table: pl.DataFrame):
        self.table = table = table.sort("started", "game_id", "side")
        self.started = table["started"].to_numpy() / 864e5
        self.day = table["day"].to_numpy()
        self.league, self.team, self.other, self.series, self.game, self.number = (
            table[c].to_numpy() for c in ("league", "team", "other", "series_id", "game_id", "number")
        )
        self.happened = {h: table[h].cast(pl.Float64).to_numpy() for h in HABITS}
        self.seen = {h: np.isfinite(y) for h, y in self.happened.items()}
        first_pick, blue = table["first_pick"].fill_null(False).to_numpy(), table["side"].to_numpy() == "blue"
        self.context = {h: first_pick if habit.area == "Draft order" else blue for h, habit in HABITS.items()}
        self.subject = {
            h: self.team if habit.about == "team" else table[f"player_{habit.about}"].to_numpy()
            for h, habit in HABITS.items()
        }

    @classmethod
    def of(cls, ws: Workspace, season: Season) -> HabitHistory:
        return cls(habits.load(ws, season))

    def evidence(
        self, habit: str, subject: str, context: bool, before: int, league: str, facing: bool = False
    ) -> Evidence:
        """With ``facing`` it is not about the subject but about the teams that played against it."""
        y = self.happened[habit]
        past = self.seen[habit] & (self.day < before)
        same_context = self.context[habit] == context
        age = before - self.started
        home = np.where(self.league == league, HOME, 1.0)
        rate, elsewhere = [], []
        for memory in LEAGUE_MEMORY:
            weight = home * np.exp(-age / memory)
            for found, where in ((rate, past & same_context), (elsewhere, past & ~same_context)):
                found.append(((weight[where] * y[where]).sum() + 0.5) / (weight[where].sum() + 1))
        own = past & ((self.other if facing else self.subject[habit]) == subject)
        # a game on the other side still says something: it is moved by the difference the side makes for the league
        shift = np.where(same_context[own], 0.0, np.subtract(rate, elsewhere)[:, None])
        fade = np.exp(-age[own] / np.array(OWN_MEMORY)[:, None])
        last = y[own][-SHEET_GAMES:]
        return Evidence(
            league=np.array(rate),
            happened=(y[own] + shift) @ fade.T,
            games=fade.sum(1),
            sheet=(float(last.sum()), len(last)),
        )

    def so_far(self, habit: str, subject: str, before: int) -> tuple[np.ndarray, np.ndarray]:
        """What happened in every game of the season so far, oldest first, and the days."""
        own = self.seen[habit] & (self.subject[habit] == subject) & (self.day < before)
        return self.happened[habit][own], self.day[own]


class DraftHistory:
    """The champion lines. A line applies only where the champion was still open, which matters in a Fearless series."""

    def __init__(self, draft: pl.DataFrame, games: pl.DataFrame):
        games = games.sort("started", "game_id")
        actions = collections.defaultdict(list)
        for game, *action in draft.select("game_id", "turn", "act", "team_id", "champion").iter_rows():
            actions[game].append(action)
        games = games.filter(pl.col("game_id").is_in(list(actions)))
        self.champions = sorted({c for game in games["game_id"] for *_, c in actions[game] if c})
        self.index = {champion: i for i, champion in enumerate(self.champions)}
        rows = [
            (g, g[side], g[away])
            for g in games.iter_rows(named=True)
            for side, away in (("blue", "red"), ("red", "blue"))
        ]
        self.team, self.other = np.array([r[1] for r in rows]), np.array([r[2] for r in rows])
        self.game, self.series, self.league, self.day, self.number, started = (
            np.array([r[0][c] for r in rows]) for c in ("game_id", "series_id", "league", "day", "number", "started")
        )
        self.started = started / 864e5
        shape = (len(rows), len(self.champions))
        left = np.ones(shape, np.float32)
        self.happened = {kind: np.zeros(shape, np.float32) for kind in CHAMPION_LINES}
        banned = np.zeros(shape, bool)
        gone = self.picked_before(games, actions)
        for i, (game, team, _) in enumerate(rows):
            left[i, [self.index[c] for c in gone[game["game_id"]]]] = 0
            for turn, act, by, champion in actions[game["game_id"]]:
                if not champion:
                    continue
                c = self.index[champion]
                banned[i, c] |= act == "ban"
                if act == "pick" and by == team:
                    self.happened["pick"][i, c] = 1
                elif act == "ban" and by != team:
                    self.happened["vs"][i, c] = 1
                elif act == "ban" and turn <= PHASE_ONE:
                    self.happened["ban1"][i, c] = 1
        self.applies = {"ban1": left, "vs": left, "pick": left * ~banned}

    @classmethod
    def of(cls, ws: Workspace, season: Season) -> DraftHistory:
        return cls(tables.draft(ws), tables.games(ws).filter(pl.col("season") == season.year))

    @staticmethod
    def picked_before(games: pl.DataFrame, actions: dict) -> dict[str, set[str]]:
        """Champions picked in earlier games of the same series. Under Fearless rules they are gone for both teams."""
        gone = {}
        for (_,), series in games.sort("number").group_by("series_id", maintain_order=True):
            picked: set[str] = set()
            for game in series["game_id"]:
                gone[game] = set(picked)
                picked |= {champion for _, act, _, champion in actions[game] if act == "pick" and champion}
        return gone

    def evidence(self, kind: str, team: str, before: int, league: str) -> Evidence:
        applies, y = self.applies[kind], self.happened[kind] * self.applies[kind]
        past, age = self.day < before, np.clip(before - self.started, 0, None)
        home = np.where(self.league == league, HOME, 1.0) * past
        weights = [home * np.exp(-age / memory) for memory in LEAGUE_MEMORY]
        own = past & (self.team == team)
        fade = np.exp(-(before - self.started[own]) / np.array(OWN_MEMORY)[:, None])
        mine, could = y[own], applies[own]
        newest_first = np.cumsum(could[::-1], 0)
        last = (newest_first <= SHEET_GAMES) & (could[::-1] > 0)
        happened = fade @ mine
        return Evidence(
            league=np.stack([(w @ y + 0.02) / (w @ applies + 2) for w in weights]),
            happened=np.broadcast_to(happened, (len(LEAGUE_MEMORY), *happened.shape)),
            games=fade @ could,
            sheet=((mine[::-1] * last).sum(0), last.sum(0)),
        )

    def so_far(self, kind: str, champion: str, team: str, before: int) -> tuple[np.ndarray, np.ndarray]:
        """What happened in every game of the season so far in which the line applied, oldest first, and the days."""
        c = self.index[champion]
        own = (self.team == team) & (self.day < before) & (self.applies[kind][:, c] > 0)
        return self.happened[kind][own, c], self.day[own]

    @staticmethod
    def worth_a_line(found: Evidence) -> np.ndarray:
        """Champions somebody would write down: open three times, and either known in the league or used by the team."""
        times, games = found.sheet
        return (games >= 3) & ((found.league.max(0) > 0.03) | (times > 0))
