"""Files for the browser: one per series of our team, built only from what was known the day before.

The folder holds results and as little else as possible: counts and chances, the drafts of our own matches, the usual
first camps of the two junglers and, for our own matches, at which of 29 places they were every 15 seconds. The string
of yes and no behind a line is there only for lines that stand out or are kept.

All of it is derived from licensed match data. It stays out of the repository and is shown in the demo only, which the
organisers allow (DATA.md). The made-up league writes the same files, and those are in the repository.
"""

from __future__ import annotations

import collections
import json
from dataclasses import asdict, dataclass, replace

import numpy as np
import polars as pl

from . import jungler, moves, rift, strength, tables
from .config import ENOUGH, ENOUGH_PICKS, KEPT, OLD, ROLES, SHEET_GAMES, STANDS_OUT, Workspace, date
from .habits import HABITS
from .history import CHAMPION_LINES
from .sheets import RECENT, Line, Lineup, Match, Sheets, matches, team_names

POSITIONS_EVERY = 15  #: seconds
#: Champions with a smaller share of a role's picks are left out of the lists.
RARE = 4e-4
#: A usual start is described by its first camps, and needs to have happened at least this often.
FIRST_CAMPS, SEEN_AGAIN, MOST_ROUTES = 4, 2, 4


def _round(value, digits: int = 4) -> float:
    return round(float(value), digits)


@dataclass
class Bundle:
    sheets: Sheets
    witnesses: jungler.Witnesses
    moves: moves.Moves

    @classmethod
    def of(cls, ws: Workspace) -> Bundle:
        sheets = Sheets(ws, ws.season)
        return cls(sheets, jungler.Witnesses.of(ws, ws.season), moves.Moves(ws, sheets.picks, sheets.pick_settings))

    @property
    def ws(self) -> Workspace:
        return self.sheets.ws

    # --- one series ---------------------------------------------------------------------------------------------------
    def series(self, match: Match) -> dict:
        """Everything about one match-up; index 0 is our team, 1 the opponent."""
        other = replace(match, lineup=match.other, other=match.lineup)
        both = (match, other)
        return {
            "before": date(match.day),
            "teams": [self._team(m) for m in both],
            "sheets": [[self._line(line, m) for line in self._lines(m)] for m in both],
            "picks": self._picks(both),
            "moves": moves.for_the_app(self.moves, match.day),
            "pools": [self._pools(m) for m in both],
            "firstThree": [self._first_three(m) for m in both],
            "games": [self._game(game, match.lineup.team) for game in match.games],
            "starts": [self._starts(m) for m in both],
            "places": [[self._places(game, m.lineup.team) for game in match.games] for m in both],
            "chances": self._chances_file(match.day),
        }

    def _team(self, match: Match) -> dict:
        """The line-up, the day of the team's newest known game, and who of the five is not what they were."""
        of = match.lineup
        season = tables.games(self.ws).filter((pl.col("season") == self.ws.season.year) & (pl.col("day") < match.day))
        days = season.filter((pl.col("blue") == of.team) | (pl.col("red") == of.team))["day"]
        latest = tables.roster(self.ws).join(season.select("game_id", "started"), on="game_id").sort("started")
        elsewhere, unseen = {}, []
        for role, player in of.players.items():
            teams = latest.filter(pl.col("player_id") == player)["team_id"]
            if not len(teams):
                unseen.append(of.names[role])
            elif teams[-1] != of.team:
                elsewhere[of.names[role]] = self.sheets.names[teams[-1]]
        newest = date(days.max()) if len(days) else None
        return {
            "name": self.sheets.names[of.team],
            "lineup": of.names,
            "newest": newest,
            "elsewhere": elsewhere,
            "unseen": unseen,
        }

    def _lines(self, match: Match) -> list[Line]:
        return self.sheets.lines(match.lineup, match.other, match.day, match.league)

    def _line(self, line: Line, match: Match) -> dict:
        row = {
            "id": line.id,
            "area": line.area,
            "text": line.text,
            "times": line.times,
            "games": line.games,
            "league": _round(line.league),
            "expect": _round(line.expect),
        }
        if line.kind == "j_start_top":
            row["bySide"] = [[_round(v) for v in pair] for pair in line.by_side]
        if not (line.stands_out or line.kept):
            return row
        row |= {"soFar": line.so_far, "recent": line.recent}
        if line.stands_out:
            row["standsOut"] = True
        if line.kept:
            row["kept"] = True
        if line.alone != line.expect:
            row["alone"] = _round(line.alone)
        if line.aim:
            row["aim"] = [_round(v, 3) for v in line.aim]
        if match.games:
            row["results"] = self.sheets.results(line, match)
        return row

    def _picks(self, both: tuple[Match, Match]) -> dict:
        """What the browser needs to forecast picks for any state of the draft (model/picks.js)."""
        history, settings, day = self.sheets.picks, self.sheets.pick_settings, both[0].day
        roles, players = {}, [[], []]
        for role in ROLES:
            rate, banned = history.role_rates(role, both[0].league, day, settings.role_memory)
            usual = {int(c) for c in np.flatnonzero(rate > RARE)}
            for side, match in enumerate(both):
                taken, games = history.own_games(match.lineup.players[role], day, settings.own_memory)
                listed = sorted(usual | {int(c) for c in np.flatnonzero(taken > 0.02)})
                own = {history.champions[c]: [_round(taken[c], 3), _round(games[c], 3)] for c in listed}
                players[side].append({"role": role, "name": match.lineup.names[role], "own": own})
            roles[role] = {history.champions[c]: [_round(rate[c], 5), _round(banned[c])] for c in sorted(usual)}
        return {"trust": settings.trust, "roles": roles, "players": players}

    def _pools(self, match: Match) -> list[dict]:
        """Games of each starter on each champion this season."""
        roster = tables.roster(self.ws).join(tables.games(self.ws).select("game_id", "day", "season"), on="game_id")
        season = roster.filter((pl.col("season") == self.ws.season.year) & (pl.col("day") < match.day))
        pools = []
        for role, player in match.lineup.players.items():
            counts = season.filter(pl.col("player_id") == player)["champion"].value_counts()
            ordered = counts.sort("count", "champion", descending=[True, False])
            pools.append({"role": role, "name": match.lineup.names[role], "games": dict(ordered.iter_rows())})
        return pools

    def _first_three(self, match: Match) -> dict:
        """How often the team took each role in its first three picks, in games 1, 2, 3 and 4 to 5 of a series."""
        history = self.sheets.habits
        own = (history.team == match.lineup.team) & (history.day < match.day)
        number, found = np.minimum(history.number, 4), {}
        for role in ROLES:
            y = history.happened[f"d_{role}_first3"]
            rows = [own & (number == n) & np.isfinite(y) for n in (1, 2, 3, 4)]
            found[role] = [[int(y[r].sum()), int(r.sum())] for r in rows]
        return found

    def _game(self, game: str, us: str) -> dict:
        row = tables.games(self.ws).filter(pl.col("game_id") == game).row(0, named=True)
        roster = tables.roster(self.ws).filter(pl.col("game_id") == game)
        role = {(team, champion): r for team, champion, r in roster.select("team_id", "champion", "role").iter_rows()}
        actions = tables.draft(self.ws).filter(pl.col("game_id") == game)
        return {
            "side": "blue" if row["blue"] == us else "red",
            "firstPick": 0 if row["first_pick"] == us else 1,
            "won": row["winner"] == us,
            "seconds": round(row["duration"] / 1000),
            "draft": [
                [turn, act, 0 if team == us else 1, champion, role.get((team, champion), "")]
                for turn, act, team, champion in actions.select("turn", "act", "team_id", "champion").iter_rows()
                if champion
            ],
        }

    # --- the jungler --------------------------------------------------------------------------------------------------
    def _starts(self, match: Match) -> dict:
        """The usual first camps of the season so far, by side: how many games, how many topside, and the routes seen
        more than once."""
        table, track = self.witnesses.table, tables.tracks(self.ws)
        mine = table.filter((pl.col("player_id") == match.lineup.players["jng"]) & (pl.col("day") < match.day))
        found = {}
        for side in ("blue", "red"):
            routes, games, topside = collections.Counter(), 0, 0
            for row in mine.filter(pl.col("side") == side).iter_rows(named=True):
                xy = np.asarray(track.xy[track.row[row["game_id"]], : jungler.CLEAR[1], row["seat"]])
                start = xy[self.ws.season.first_camp]
                games, topside = games + 1, topside + int(start[1] > start[0])
                routes[tuple(place for place, _ in jungler.first_clear(xy)[:FIRST_CAMPS])] += 1
            usual = [(list(r), n) for r, n in routes.most_common(MOST_ROUTES) if n >= SEEN_AGAIN and len(r) > 1]
            found[side] = {"games": games, "topside": topside, "routes": usual}
        return found

    def _places(self, game: str, team: str) -> str:
        """At which place the jungler of a team was, every 15 seconds: one digit in base 36, or a dash."""
        track = tables.tracks(self.ws)
        roster = tables.roster(self.ws).filter(
            (pl.col("game_id") == game) & (pl.col("team_id") == team) & (pl.col("role") == "jng")
        )
        xy = track.xy[track.row[game], jungler.CLOCK[0] : jungler.CLOCK[-1] + 1 : POSITIONS_EVERY, roster["seat"][0]]
        return jungler.digits(rift.place(xy[:, 0], xy[:, 1]), "-")

    def _refit(self, day: int) -> int:
        return max((d for d in self.ws.season.refits if d <= day), default=self.ws.season.refits[0])

    def _chances_file(self, day: int) -> str:
        """Tables for series up to the next refit. Sheets for the next meeting use every game there is."""
        last = int(self.witnesses.day.max())
        before = day if day > last else self._refit(day)
        name = f"chances-{date(before)}.bin"
        path = self.ws.bundle / name
        if not path.exists():
            path.write_bytes(jungler.build_tables(self.witnesses, before).for_the_app())
        return name


# --- what is exported -------------------------------------------------------------------------------------------------
def our_matches(ws: Workspace) -> list[Match]:
    """The scored matches of the team the sheets are for, oldest first."""
    names = team_names(ws)
    every = matches(ws, ws.season)
    played = [match for match in every if names[match.lineup.team] == ws.us]
    if not played:
        choice = sorted({names[match.lineup.team] for match in every})
        raise SystemExit(f"No matches of {ws.us} in {ws.season.year}. There are sheets for: {', '.join(choice)}")
    return played


def next_meetings(ws: Workspace, played: list[Match]) -> list[Match]:
    """Our team against everybody it met this season, on the day after the last match, with the fives seen last."""
    ours, league = played[-1].lineup.team, played[-1].league
    games = tables.games(ws).filter((pl.col("season") == ws.season.year) & (pl.col("league") == league))
    tomorrow, roster, latest = int(games["day"].max()) + 1, tables.roster(ws), {}
    for row in games.sort("started").iter_rows(named=True):
        latest[row["blue"]] = latest[row["red"]] = row["game_id"]

    def lineup(team: str) -> Lineup:
        five = roster.filter((pl.col("game_id") == latest[team]) & (pl.col("team_id") == team)).sort("role")
        return Lineup(team, dict(zip(five["role"], five["player_id"])), dict(zip(five["role"], five["name"])))

    met = dict.fromkeys(match.other.team for match in reversed(played))
    return [Match("", tomorrow, league, (), lineup(ours), lineup(team)) for team in met]


def build(ws: Workspace) -> None:
    played = our_matches(ws)
    ws.bundle.mkdir(parents=True, exist_ok=True)
    for old in (*ws.bundle.glob("*.json"), *ws.bundle.glob("chances-*.bin")):
        old.unlink()
    bundle = Bundle.of(ws)
    forecasts, ratings = strength.replay(tables.games(ws), strength.settings_for(ws))
    odds = {forecast.series: forecast for forecast in forecasts}
    listed, players = [], {}
    for match in (*reversed(played), *next_meetings(ws, played)):
        opponent = bundle.sheets.names[match.other.team]
        for lineup in (match.lineup, match.other):
            players |= {name: role for role, name in lineup.names.items()}
        content = bundle.series(match)
        key = f"s{match.series}" if match.series else f"next-{opponent.lower().replace(' ', '-')}"
        entry = {"id": key, "against": opponent, "date": date(match.day)}
        if match.games:
            info = tables.games(ws).filter(pl.col("series_id") == match.series)
            won = int((info["winner"] == match.lineup.team).sum())
            entry |= {"score": [won, len(match.games) - won], "event": info["event"][0], "stage": info["stage"][0]}
            entry["landed"] = landed(content["sheets"][1])
            game, need = odds[match.series].game, odds[match.series].need
            if odds[match.series].teams[0] != match.lineup.team:
                game = 1 - game
        else:  # as long as our last one
            game = strength.of_game(*(ratings.get(m.team, 0.0) for m in (match.lineup, match.other)))
            need = odds[played[-1].series].need
        chance = strength.of_series(game, need)
        entry["odds"] = {"game": _round(game), "series": _round(chance), "need": need}
        theirs = content["sheets"][1]
        entry |= {"lines": len(theirs)} | {flag: sum(flag in line for line in theirs) for flag in ("standsOut", "kept")}
        _write(ws.bundle / f"{key}.json", entry | content)
        listed.append(entry)
        print(f"{key}: {opponent}, {entry['standsOut']} lines stand out, {entry['kept']} kept", flush=True)
    _write(
        ws.bundle / "index.json",
        {
            "madeUp": ws.made_up,
            "us": ws.us,
            "league": played[-1].league,
            "season": ws.season.year,
            "lastMatch": date(int(bundle.witnesses.day.max())),
            "rules": {
                "sheetGames": SHEET_GAMES,
                "standsOut": STANDS_OUT,
                "enough": ENOUGH,
                "enoughPicks": ENOUGH_PICKS,
                "kept": KEPT,
                "recentDays": RECENT,
                "oldDays": OLD,
            },
            "champions": bundle.sheets.picks.champions,
            "moves": asdict(moves.weights_for(ws, bundle.moves)),
            "players": players,
            "map": {
                "places": rift.PLACES,
                "centres": rift.CENTRES.astype(int).tolist(),
                "topside": jungler.TOPSIDE.tolist(),
                "clock": jungler.CLOCK.tolist(),
                "grid": jungler.GRID,
                "cells": jungler.cells(),
            },
            "series": listed,
        },
    )


def landed(lines: list[dict]) -> dict:
    """How the lines of one sheet did in its match, game by game: the kept ones, and the others that stood out.

    The app does the same for one match (seriesScore in web/js/model/words.js), the web tests compare the two.
    """
    found = {}
    for name, chosen, says in (
        ("kept", [line for line in lines if "kept" in line], lambda line: line["expect"]),
        (
            "aside",
            [line for line in lines if "standsOut" in line and "kept" not in line],
            lambda line: line["times"] / max(line["games"], 1),
        ),
    ):
        checks = [
            (says(line) - line["league"], int(result) - line["league"])
            for line in chosen
            for result in line.get("results", "")
            if result != "-"
        ]
        n = max(len(checks), 1)
        found[name] = {
            "games": len(checks),
            "claimed": round(sum(abs(a) for a, _ in checks) / n, 4),
            "delivered": round(sum(b if a > 0 else -b if a < 0 else 0 for a, b in checks) / n, 4),
        }
    return found


def vocabulary() -> dict:
    """The kinds of line, for the Record page and for lines somebody pastes. Not about any match."""
    habits = {
        name: {"area": h.area, "about": h.about, "says": h.says, "counts": h.counts} for name, h in HABITS.items()
    }
    champion_lines = {
        name: {"area": area, "says": says, "counts": counts} for name, (area, says, counts) in CHAMPION_LINES.items()
    }
    return {"habits": habits, "champions": champion_lines}


def _write(path, content: dict) -> None:
    path.write_text(json.dumps(content, separators=(",", ":"), ensure_ascii=False))
