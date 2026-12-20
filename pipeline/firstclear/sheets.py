"""The scouting sheet as it looked the day before a series, and what the series made of it.

The app shows these sheets and record.py grades them, so the number on the screen is the number that was graded.
A sheet does not know who will be on which side, therefore it shows the mean of both. It does know the five starters.
"""

from __future__ import annotations

import functools
import json
from collections.abc import Iterator
from dataclasses import asdict, dataclass

import numpy as np
import polars as pl

from . import engine, opponent, picks, tables
from .config import ENOUGH, ENOUGH_PICKS, KEPT, ROLES, STANDS_OUT, Season, Workspace
from .habits import HABITS
from .history import CHAMPION_LINES, DraftHistory, HabitHistory

RECENT = 45  #: days
NOT_POSSIBLE = "-"


@dataclass(frozen=True)
class Lineup:
    """The five a team starts with: role to player id, and role to name."""

    team: str
    players: dict[str, str]
    names: dict[str, str]


@dataclass(frozen=True)
class Line:
    """One line of the sheet. All shares are chances between 0 and 1."""

    kind: str  #: a habit, or ban1, pick, vs
    champion: str | None
    area: str
    text: str
    times: int  #: happened so often ...
    games: int  #: ... in the last 20 games in which it could
    so_far: str  #: one character per game of the season in which it could happen, oldest first: 1 or 0
    recent: tuple[int, int]  #: times and games in the last 45 days
    league: float  #: how often an average team does it
    alone: float  #: forecast from the team's own games
    expect: float  #: forecast for the next game, the other team included
    by_side: tuple[tuple[float, float], ...] = ()  #: league and forecast on the blue and on the red side
    aim: tuple[float, float, float, float] | None = None  #: opening bans: see ``Sheets._aim``

    @property
    def id(self) -> str:
        return f"{self.kind}:{self.champion}" if self.champion else self.kind

    @property
    def share(self) -> float:
        return self.times / max(self.games, 1)

    @property
    def stands_out(self) -> bool:
        """Would a coach circle it on a spreadsheet?"""
        enough = ENOUGH_PICKS if self.kind == "pick" else ENOUGH
        return self.games >= enough and abs(self.share - self.league) >= STANDS_OUT

    @property
    def kept(self) -> bool:
        return abs(self.expect - self.league) >= KEPT


@dataclass(frozen=True)
class Match:
    """One series seen by one team."""

    series: str
    day: int
    league: str
    games: tuple[str, ...]
    lineup: Lineup
    other: Lineup


def pick_settings(ws: Workspace) -> picks.PickSettings:
    """Chosen once, on matches before the scoring of the main season starts."""
    file = ws.cache / "pick_settings.json"
    if file.exists():
        return picks.PickSettings(**json.loads(file.read_text()))
    season, history = ws.season, picks.PickHistory.of(ws)
    chosen = picks.choose(history, season.learn_from - 15, season.scored_from)
    file.write_text(json.dumps(asdict(chosen)))
    return chosen


class Sheets:
    """Everything needed to write the sheet of any team on any day of a season."""

    def __init__(self, ws: Workspace, season: Season):
        self.ws, self.season = ws, season
        self.habits, self.drafts = HabitHistory.of(ws, season), DraftHistory.of(ws, season)
        self.picks, self.pick_settings = picks.PickHistory.of(ws), pick_settings(ws)
        starts = [season.combine_from, *season.refits[:-1]]
        habit_rows, draft_rows = (
            engine.replay_habits(self.habits, season),
            engine.replay_drafts(self.drafts, season),
        )
        self.habit_settings, self.draft_settings = (engine.choose(rows, starts) for rows in (habit_rows, draft_rows))
        self.lineups = opponent.Lineups(self.drafts, self.picks, self.pick_settings, season.combine_from)
        self.first_step_drafts = engine.forecast(draft_rows, self.draft_settings)
        self.first_step_habits = engine.forecast(habit_rows, self.habit_settings)
        self.second_step = opponent.learn(
            bans=opponent.ban_rows(self.first_step_drafts, self.lineups),
            contests=opponent.contest_rows(self.first_step_habits, self.habits),
            days=season.refits[:-1],
        )
        self.names = team_names(ws)

    @staticmethod
    def settings_on(day: int, of: dict[int, engine.Settings]) -> engine.Settings:
        return of[max(start for start in of if start <= day)]

    def lines(self, lineup: Lineup, other: Lineup, before: int, league: str) -> list[Line]:
        return [
            *(self.habit_line(h, lineup, other, before, league) for h in HABITS),
            *(line for kind in CHAMPION_LINES for line in self._champions(kind, lineup, other, before, league)),
        ]

    def habit_line(self, habit: str, lineup: Lineup, other: Lineup, before: int, league: str) -> Line:
        about = HABITS[habit].about
        settings = self.settings_on(before, self.habit_settings)

        def subject(of: Lineup) -> str:
            return of.team if about == "team" else of.players[about]

        rates, alone, expect = [], [], []
        for context in (True, False):  # blue and red side, or first and second pick in the draft
            found = self.habits.evidence(habit, subject(lineup), context, before, league)
            rate, chance = settings.rates(habit, found)
            rates.append(float(rate))
            alone.append(float(chance))
            if habit in opponent.CONTESTED:
                facing = self.habits.evidence(habit, subject(other), not context, before, league)
                their_rate, theirs = settings.rates(habit, facing)
                features = opponent.contest_features(
                    *(np.array([float(v)]) for v in (chance, rate, theirs, their_rate))
                )
                chance = self.second_step.contested(before, features)[0]
            expect.append(float(chance))
        who = self.names[lineup.team] if about == "team" else lineup.names[about]
        return Line(
            kind=habit,
            champion=None,
            area=HABITS[habit].area,
            text=HABITS[habit].says.replace("{who}", who),
            times=int(found.sheet[0]),
            games=found.sheet[1],
            **_so_far(*self.habits.so_far(habit, subject(lineup), before), before),
            league=float(np.mean(rates)),
            alone=float(np.mean(alone)),
            expect=float(np.mean(expect)),
            by_side=tuple(zip(rates, expect)),
        )

    def _champions(self, kind: str, lineup: Lineup, other: Lineup, before: int, league: str) -> Iterator[Line]:
        area, says, _ = CHAMPION_LINES[kind]
        found = self.drafts.evidence(kind, lineup.team, before, league)
        rate, alone = self.settings_on(before, self.draft_settings).rates(kind, found)
        expect, aim = (self._aim(rate, alone, other, before, league)) if kind == "ban1" else (alone, None)
        who = self.names[lineup.team]
        for c in np.flatnonzero(self.drafts.worth_a_line(found)):
            champion = self.drafts.champions[c]
            yield Line(
                kind=kind,
                champion=champion,
                area=area,
                text=says.replace("{who}", who).replace("{champion}", champion),
                times=int(found.sheet[0][c]),
                games=int(found.sheet[1][c]),
                **_so_far(*self.drafts.so_far(kind, champion, lineup.team, before), before),
                league=float(rate[c]),
                alone=float(alone[c]),
                expect=float(expect[c]),
                aim=tuple(float(v) for v in aim[:, c]) if aim is not None else None,
            )

    def _aim(self, rate, alone, other: Lineup, before: int, league: str) -> tuple[np.ndarray, np.ndarray | None]:
        """Opening bans against this opponent, and what moves them: how likely their five and the average five are to
        pick the champion, and the push (in log-odds) from that and from bans against them."""
        against = self.drafts.evidence("vs", other.team, before, league)
        their_rate, theirs = self.settings_on(before, self.draft_settings).rates("vs", against)
        known = self.drafts.worth_a_line(against)
        pick, average = self.lineups.of(other.players, league, before), self.lineups.average(before)
        features = opponent.ban_features(
            alone, rate, np.where(known, theirs, np.nan), np.where(known, their_rate, np.nan), pick, average
        )
        expect, push = self.second_step.bans(before, features)
        return expect, np.stack([pick, average, push[:, 3], push[:, 2]]) if np.isfinite(average).any() else None

    def results(self, line: Line, match: Match) -> str:
        """One character per game of the series: 1, 0, or a dash where the line could not apply."""
        found = (self._happened(line, match, game) for game in match.games)
        return "".join(NOT_POSSIBLE if y is None else str(y) for y in found)

    def _happened(self, line: Line, match: Match, game: str) -> int | None:
        row = self._rows(line.champion is not None).get((game, match.lineup.team))
        if row is None:
            return None  # a few feeds miss the draft
        if line.champion:
            c = self.drafts.index[line.champion]
            return int(self.drafts.happened[line.kind][row, c]) if self.drafts.applies[line.kind][row, c] else None
        about = HABITS[line.kind].about
        if about != "team" and self.habits.subject[line.kind][row] != match.lineup.players[about]:
            return None  # somebody else played
        y = self.habits.happened[line.kind][row]
        return int(y) if np.isfinite(y) else None

    @functools.cache  # noqa: B019  one instance lives as long as the run
    def _rows(self, drafts: bool) -> dict[tuple[str, str], int]:
        history = self.drafts if drafts else self.habits
        return {key: i for i, key in enumerate(zip(history.game, history.team))}


def _so_far(happened: np.ndarray, days: np.ndarray, before: int) -> dict:
    new = days >= before - RECENT
    return {
        "so_far": "".join("1" if y else "0" for y in happened),
        "recent": (int(happened[new].sum()), int(new.sum())),
    }


def team_names(ws: Workspace) -> dict[str, str]:
    """The latest name of every team, without sponsors."""
    games = tables.games(ws).sort("started")
    names = {}
    for blue, blue_name, red, red_name in games.select("blue", "blue_name", "red", "red_name").iter_rows():
        names[blue], names[red] = (ws.short.get(name, name) for name in (blue_name, red_name))
    return names


def matches(ws: Workspace, season: Season) -> list[Match]:
    """Every series of the scored part of a season, once for each team, with the five who started game one."""
    roster, lineups = tables.roster(ws), {}
    for game, team, role, player, name in roster.select("game_id", "team_id", "role", "player_id", "name").iter_rows():
        lineups.setdefault((game, team), []).append((role, player, name))

    def lineup(game: str, team: str) -> Lineup:
        five = sorted(lineups[game, team], key=lambda p: ROLES.index(p[0]))
        return Lineup(team, {role: player for role, player, _ in five}, {role: name for role, _, name in five})

    found = []
    scored = tables.games(ws).filter((pl.col("season") == season.year) & (pl.col("day") >= season.scored_from))
    for (series,), games in scored.sort("started").group_by("series_id", maintain_order=True):
        first = games.sort("number", "started").row(0, named=True)
        a, b = (lineup(first["game_id"], first[side]) for side in ("blue", "red"))
        for ours, theirs in ((a, b), (b, a)):
            found.append(Match(series, first["day"], first["league"], tuple(games["game_id"]), ours, theirs))
    return found


def grade(sheets: Sheets, until: int | None = None) -> pl.DataFrame:
    """Every line of every sheet of the scored part of a season, with what happened in each game that followed."""
    rows = []
    for match in matches(sheets.ws, sheets.season):
        if until and match.day >= until:
            continue
        for line in sheets.lines(match.lineup, match.other, match.day, match.league):
            row = {"series": match.series, "day": match.day, "league": match.league}
            row |= {"team": match.lineup.team, "other": match.other.team, "rate": line.league}
            row |= {c: getattr(line, c) for c in ("kind", "champion", "area", "times", "games", "so_far", "share")}
            row |= {c: getattr(line, c) for c in ("alone", "expect", "stands_out", "kept")}
            rows.append(row | {"results": sheets.results(line, match)})
    return pl.DataFrame(rows, infer_schema_length=None)


def by_game(graded: pl.DataFrame) -> pl.DataFrame:
    """One row per line and game in which it could happen. ``y`` is 1 if it did."""
    return (
        graded.drop("so_far")
        .with_row_index("line")
        .with_columns(y=pl.col("results").str.split(""), number=pl.int_ranges(1, pl.col("results").str.len_chars() + 1))
        .explode("y", "number")
        .filter(pl.col("y") != NOT_POSSIBLE)
        .with_columns(pl.col("y").cast(pl.Float64))
    )
