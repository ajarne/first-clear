"""Where is the enemy jungler when nobody sees them?

Every earlier jungler of the season is a witness. The clock tables say where junglers of a side are at a time of the
game, kept apart by the half in which they started: that is what the app shows, and it is all the browser gets, no track
of any player. ``moves`` also asks where those who were seen at a place were a little later. It is graded on the Record
page, but it adds nothing once the start is known, so the app leaves it out.

Tables are built again on the first day of every period, from the games before it.
"""

from __future__ import annotations

import functools
import gzip
import itertools
from dataclasses import dataclass

import numpy as np
import polars as pl

from . import rift, tables
from .config import Season, Workspace
from .scores import mean
from .sheets import Sheets, matches

STEP = 5  #: seconds between two positions
SEEN_AT = np.arange(90, 481, 15)  #: sightings the tables know, seconds of game time
AGES = np.arange(15, 121, 15)  #: seconds since the sighting
CLOCK = np.arange(60, 601, 15)  #: times without any sighting
SIDES, STARTS = ("blue", "red"), ("bot", "top")
PLACES = len(rift.PLACES)

SOFT = 900.0  #: a witness at a neighbouring place counts a little, by distance between the two places
ANYWHERE = 0.002  #: and everybody else a tiny bit, so that a rare sighting falls back to the clock
OTHER_SIDE = 0.5  #: witnesses from the other side of the map, mirrored
SHIFTS = ((-10, 0.46), (-5, 0.82), (0, 1.0), (5, 0.82), (10, 0.46))  #: seconds, weight: nobody clears by the second
GRID = 74  #: cells of 200 units for the picture of where junglers stand


@dataclass
class Witnesses:
    """All junglers of a season, one row per jungler and game."""

    place: np.ndarray  #: [row, step], index into rift.PLACES
    topside: np.ndarray  #: [row, step]
    xy: np.ndarray  #: [row, step, 2]
    started_top: np.ndarray
    red: np.ndarray
    table: pl.DataFrame  #: game_id, team_id, player_id, day, league, series_id

    @classmethod
    def of(cls, ws: Workspace, season: Season) -> Witnesses:
        games = tables.games(ws).filter(pl.col("season") == season.year)
        info = games.select("game_id", "day", "league", "series_id", "started")
        junglers = tables.roster(ws).filter(pl.col("role") == "jng").join(info, on="game_id")
        junglers = junglers.sort("started", "game_id", "side")
        track = tables.tracks(ws)
        rows = [track.row[game] for game in junglers["game_id"]]
        until = CLOCK[-1] + 60
        seconds = np.stack([track.xy[row, :until, seat] for row, seat in zip(rows, junglers["seat"])])
        xy = seconds[:, ::STEP]
        start = seconds[:, season.first_camp]
        return cls(
            place=rift.place(xy[..., 0], xy[..., 1]),
            topside=xy[..., 1] > xy[..., 0],
            xy=xy,
            started_top=start[:, 1] > start[:, 0],
            red=(junglers["side"] == "red").to_numpy(),
            table=junglers,
        )

    @property
    def day(self) -> np.ndarray:
        return self.table["day"].to_numpy()

    def in_other_frame(self) -> np.ndarray:
        """Places as if everybody had played on the other side."""
        return np.where(self.place >= 0, rift.MIRRORED[self.place], rift.NOWHERE)


# --- tables -----------------------------------------------------------------------------------------------------------
def _nearness() -> np.ndarray:
    """How much a witness at one place says about a sighting at another."""
    apart = ((rift.CENTRES[:, None] - rift.CENTRES[None]) ** 2).sum(-1)
    return np.exp(-apart / (2 * SOFT**2))


@dataclass
class Chances:
    """All tables hold bytes: a chance of 1 is 255. The last column of ``moves`` and ``clock`` is the topside half."""

    moves: np.ndarray  #: [side, start, sighting time, place, age, places + 1]
    started: np.ndarray  #: [side, sighting time, place]: how much the sighting speaks for a topside start
    clock: np.ndarray  #: [side, start, time, places + 1]
    density: np.ndarray  #: [side, y, x] where junglers stand, for the picture

    def for_the_app(self) -> bytes:
        return gzip.compress(self.clock.tobytes() + self.density.tobytes(), 9, mtime=0)

    def forecast(
        self, side: int, start_top: float, t: int, seen: tuple[int, int] | None = None
    ) -> tuple[np.ndarray, float]:
        """Chance of every place and of the topside half at second ``t``.

        ``start_top`` is the chance of a topside start: the forecast for this player, or 0 or 1 if the start was seen.
        ``seen`` is the place and the second of the last sighting. After two minutes it is forgotten.
        The browser does the same arithmetic without a sighting (web/js/model/jungler.js).
        """
        age = t - seen[1] if seen else None
        if age is not None and age <= AGES[-1]:
            place, when = seen
            at = int(np.clip(round((when - SEEN_AT[0]) / 15), 0, len(SEEN_AT) - 1))
            speaks_top = self.started[side, at, place] / 255
            top, bot = start_top * speaks_top, (1 - start_top) * (1 - speaks_top)
            weight = top / (top + bot) if top + bot > 0 else start_top
            rows = self.moves[side, :, at, place]
            mixed = (1 - weight) * rows[0] + weight * rows[1]
            found = _between(mixed, age / 15 - 1)
            if age < AGES[0]:  # from the place itself to the first age in the table
                here = np.zeros(PLACES + 1)
                here[place] = 255
                here[-1] = 255 * TOPSIDE[place]
                found = here + (found - here) * age / AGES[0]
        else:
            found = _between(
                (1 - start_top) * self.clock[side, 0] + start_top * self.clock[side, 1], (t - CLOCK[0]) / 15
            )
        places = found[:-1] / max(found[:-1].sum(), 1e-9)
        return places, float(found[-1] / 255)


def _between(rows: np.ndarray, at: float) -> np.ndarray:
    """Straight line between two rows of a table."""
    at = float(np.clip(at, 0, len(rows) - 1))
    low = min(int(at), len(rows) - 2)
    return rows[low] + (rows[low + 1].astype(float) - rows[low]) * (at - low)


#: 1 for places on the topside, 0 for the botside, a half for mid lane and the bases.
TOPSIDE = np.array(
    [0.5 if "mid lane" in name or "base" in name else float(k in (*range(3), *range(6, 9), *range(12, 15), 18, 19, 20))
     for k, name in enumerate(rift.PLACES)]
)  # fmt: skip


def build_tables(w: Witnesses, before: int) -> Chances:
    """Chances from all games before a day."""
    used = np.flatnonzero(w.day < before)
    mirrored, near = w.in_other_frame()[used], _nearness()
    moves = np.zeros((2, 2, len(SEEN_AT), PLACES, len(AGES), PLACES + 1), np.uint8)
    started = np.zeros((2, len(SEEN_AT), PLACES), np.uint8)
    clock = np.zeros((2, 2, len(CLOCK), PLACES + 1), np.uint8)
    for side in (0, 1):
        own = w.red[used] == bool(side)
        place = np.where(own[:, None], w.place[used], mirrored)
        stands = _one_column_per_place(place, w.topside[used])
        likelihood = np.zeros((2, len(SEEN_AT), PLACES))
        for start in (0, 1):
            weight = np.where(own, 1.0, OTHER_SIDE) * (w.started_top[used] == bool(start))
            for k, t in enumerate(CLOCK):
                clock[side, start, k] = _share(weight @ stands[t // STEP])
            for i, t in enumerate(SEEN_AT):
                at = t // STEP
                witnesses = [  # for every place of the sighting: how much each game says about it
                    (shift // STEP, trust * weight * _seen_near(near, place[:, at + shift // STEP]))
                    for shift, trust in SHIFTS
                ]
                likelihood[start, i] = sum(v.sum(1) for _, v in witnesses) / max(weight.sum(), 1e-9)
                for j, age in enumerate(AGES):
                    later = at + age // STEP
                    moves[side, start, i, :, j] = _share(sum(v @ stands[later + shift] for shift, v in witnesses))
        started[side] = _bytes(likelihood[1] / np.maximum(likelihood.sum(0), 1e-12))
    return Chances(moves, started, clock, _density(w, used))


def _one_column_per_place(place: np.ndarray, topside: np.ndarray) -> np.ndarray:
    """[step, game, places + 1]: a one where the jungler stands, and a one in the last column if that is topside."""
    stands = np.zeros((place.shape[1], place.shape[0], PLACES + 1))
    game, step = np.nonzero(place >= 0)
    stands[step, game, place[game, step]] = 1
    stands[step, game, -1] = topside[game, step]
    return stands


def _seen_near(near: np.ndarray, at: np.ndarray) -> np.ndarray:
    """[place of the sighting, game]: was the jungler of this game there?"""
    return np.where(at >= 0, near[:, np.maximum(at, 0)], 0) + ANYWHERE


def _share(counts: np.ndarray) -> np.ndarray:
    return _bytes(counts / np.maximum(counts[..., :-1].sum(-1, keepdims=True), 1e-12))


def _bytes(share: np.ndarray) -> np.ndarray:
    return np.round(np.clip(share, 0, 1) * 255).astype(np.uint8)


def cells() -> str:
    """The place every cell of the picture belongs to, row by row from the bottom: one digit in base 36, or a dot."""
    middle = (np.arange(GRID) + 0.5) * 200
    return digits(rift.place(*np.meshgrid(middle, middle)).ravel(), ".")


def digits(places: np.ndarray, nowhere: str) -> str:
    """Places as a string, one digit in base 36 for each."""
    return "".join(nowhere if k < 0 else np.base_repr(k, 36).lower() for k in places)


def _density(w: Witnesses, used: np.ndarray) -> np.ndarray:
    """How often junglers stand on each cell of the map from 1:00 to 10:00, by side."""
    found = np.zeros((2, GRID, GRID))
    steps = slice(CLOCK[0] // STEP, CLOCK[-1] // STEP)
    for side in (0, 1):
        xy = w.xy[used][w.red[used] == bool(side)][:, steps].reshape(-1, 2)
        cell = np.clip((xy[np.isfinite(xy[:, 0])] / 200).astype(int), 0, GRID - 1)
        np.add.at(found[side], (cell[:, 1], cell[:, 0]), 1)
    return _bytes(np.sqrt(found / np.maximum(np.percentile(found, 99.8), 1)))


# --- the first clear --------------------------------------------------------------------------------------------------
CLEAR = (58, 215)  #: seconds in which the first clear is read
AT_CAMP, STAYS = 850, 5  #: units, seconds
_SPOTS = np.array([*rift.CAMPS["blue"].values(), *rift.CAMPS["red"].values(), (4500, 9600), (10500, 5150)], float)
_SPOT_PLACE = (*range(12), 12, 16)  #: their indices in rift.PLACES


def first_clear(xy: np.ndarray) -> list[tuple[int, int]]:
    """The stops of a first clear: place and second of arrival. ``xy`` holds one position per second."""
    begin, end = CLEAR
    apart = np.hypot(xy[begin:end, None, 0] - _SPOTS[:, 0], xy[begin:end, None, 1] - _SPOTS[:, 1])
    nearest = np.where(np.nanmin(np.where(np.isfinite(apart), apart, np.inf), 1) < AT_CAMP, apart.argmin(1), -1)
    stops: list[tuple[int, int]] = []
    edges = np.flatnonzero(np.diff(nearest, prepend=-2, append=-2))
    for a, b in itertools.pairwise(edges):
        spot = nearest[a]
        if spot >= 0 and b - a >= STAYS and (not stops or stops[-1][0] != _SPOT_PLACE[spot]):
            stops.append((_SPOT_PLACE[spot], begin + int(a)))
    return stops


# --- the score --------------------------------------------------------------------------------------------------------
CHECKED_AT = np.arange(120, 481, 15)
CHECKED_AGES = (15, 30, 45, 60, 75, 90, 120)
REAL_AGES = (30, 120)  #: for real sightings: from half a minute to two minutes old
SWINGS_FROM = 120  #: before 2:00 everybody is still where they started
CLOSE = 1300  #: units; an enemy this near has seen them


def start_side(ws: Workspace, season: Season) -> dict:
    """The pendulum. Camps come back after a while, so the half in which a jungler starts says where they will be.

    For every quarter of a minute: how often is the more likely half the right one, if the start was seen, and if only
    the clock is known? And how often were they topside, after a topside and after a botside start?
    """
    w, times = Witnesses.of(ws, season), CLOCK[CLOCK >= 90]
    chances = functools.cache(lambda before: build_tables(w, before))
    scored = np.flatnonzero(w.day >= season.scored_from)
    right = np.full((len(scored), len(times), 2), np.nan)
    for n, i in enumerate(scored):
        refit, side, start = max(d for d in season.refits if d <= w.day[i]), int(w.red[i]), float(w.started_top[i])
        earlier = (w.day < refit) & (w.red == w.red[i])
        for k, t in enumerate(times):
            if w.place[i, t // STEP] >= 0:
                truth = w.topside[i, t // STEP]
                _, top = chances(refit).forecast(side, start, int(t))
                right[n, k] = (top > 0.5) == truth, (w.topside[earlier, t // STEP].mean() > 0.5) == truth
    top_start, series = w.started_top[scored], w.table["series_id"].to_numpy()[scored]
    there = w.place[scored][:, times // STEP] >= 0
    topside = np.where(there, w.topside[scored][:, times // STEP], np.nan).astype(float)
    later = times >= SWINGS_FROM
    known, clock = (np.nanmean(right[:, later, c], 1) for c in (0, 1))
    return {
        "junglers": len(scored),
        "topside_starts": round(float(top_start.mean()), 3),
        "known": mean(known, series),
        "clock": mean(clock, series),
        "known_adds": mean(known - clock, series),
        "by_time": [
            {
                "t": int(t),
                "known": round(float(np.nanmean(right[:, k, 0])), 3),
                "clock": round(float(np.nanmean(right[:, k, 1])), 3),
                "after_top": round(float(np.nanmean(topside[top_start, k])), 3),
                "after_bot": round(float(np.nanmean(topside[~top_start, k])), 3),
            }
            for k, t in enumerate(times)
        ],
    }


def score(sheets: Sheets) -> dict:
    """With a sighting on top: how often is the more likely half of the map the right one?"""
    ws, season = sheets.ws, sheets.season
    w, start_of = Witnesses.of(ws, season), _start_forecasts(sheets)
    chances = functools.cache(lambda before: build_tables(w, before))
    contact = _last_contact(ws, w)
    grid, real = [], []
    for i in np.flatnonzero(w.day >= season.scored_from):
        row = w.table.row(int(i), named=True)
        refit = max(day for day in season.refits if day <= w.day[i])
        table, side = chances(refit), int(w.red[i])
        usual = start_of.get((row["series_id"], row["player_id"], side), 0.5)
        known = float(w.started_top[i])
        earlier = (w.day < refit) & (w.red == w.red[i])

        def check(seen_at: int, t: int, i=i, table=table, side=side, usual=usual, known=known, earlier=earlier):
            place, then = int(w.place[i, seen_at // STEP]), t // STEP
            truth, where = bool(w.topside[i, then]), int(w.place[i, then])
            if place < 0 or where < 0:
                return None
            places, top = table.forecast(side, usual, t, (place, seen_at))
            _, top_known = table.forecast(side, known, t, (place, seen_at))
            _, top_start = table.forecast(side, known, t)
            clock = w.topside[earlier, then].mean()
            return (
                (clock > 0.5) == truth,
                bool(w.topside[i, seen_at // STEP]) == truth,
                (top > 0.5) == truth,
                (top_known > 0.5) == truth,
                (top_start > 0.5) == truth,
                max(top, 1 - top),
                where in np.argsort(-places)[:3],
            )

        for seen_at in CHECKED_AT:
            for age in CHECKED_AGES:
                result = check(int(seen_at), int(seen_at + age))
                if result:
                    grid.append((row["series_id"], row["league"], age, int(seen_at), *result))
        for t in range(120, 601, 15):
            seen_at = int(contact[i, t])
            if seen_at >= SEEN_AT[0] and REAL_AGES[0] <= t - seen_at <= REAL_AGES[1] and (result := check(seen_at, t)):
                real.append((row["series_id"], row["league"], t - seen_at, seen_at, *result))
    names = ["series", "league", "age", "seen_at", "clock", "last", "ours", "start_known", "start_only", "says", "top3"]
    grid, real = (pl.DataFrame(rows, schema=names, orient="row") for rows in (grid, real))
    says = grid.with_columns(step=((pl.col("says") - 0.5) * 10).floor().clip(0, 4).cast(pl.Int32))
    return {
        "checks": len(grid),
        "junglers": int((w.day >= season.scored_from).sum()),
        "by_age": [{"age": age, **_right(grid.filter(pl.col("age") == age))} for age in CHECKED_AGES],
        "all": _right(grid),
        "real": _right(real),
        "leagues": {name: _right(real.filter(pl.col("league") == name)) for name in sorted(set(real["league"]))},
        "calibration": [
            {
                "from": 0.5 + step / 10,
                "checks": len(rows),
                "said": round(float(rows["says"].mean()), 3),
                "happened": round(float(rows["ours"].mean()), 3),
            }
            for (step,), rows in says.sort("step").group_by("step", maintain_order=True)
        ],
        "top3": round(float(grid["top3"].mean()), 3),
        "unseen": round(float((contact[:, 120:600] < np.arange(120, 600)).mean()), 3),
    }


def _right(checks: pl.DataFrame) -> dict:
    series = checks["series"].to_numpy()
    found = {
        c: mean(checks[c].cast(pl.Float64).to_numpy(), series)
        for c in ("last", "clock", "ours", "start_known", "start_only")
    }
    edge = (checks["ours"].cast(pl.Float64) - checks["clock"].cast(pl.Float64)).to_numpy()
    return {"checks": len(checks), **found, "better_than_clock": mean(edge, series)}


def _start_forecasts(sheets: Sheets) -> dict[tuple[str, str, int], float]:
    """Chance of a topside start for every jungler, the day before the series and by side, from the scouting sheet."""
    found = {}
    for match in matches(sheets.ws, sheets.season):
        line = sheets.habit_line("j_start_top", match.lineup, match.other, match.day, match.league)
        for side, (_, chance) in enumerate(line.by_side):
            found[match.series, match.lineup.players["jng"], side] = chance
    return found


def _last_contact(ws: Workspace, w: Witnesses) -> np.ndarray:
    """For every jungler and second: when was an enemy champion last within 1,300 units? -1 before the first time."""
    track = tables.tracks(ws)
    until = CLOCK[-1] + 1
    seats = {(game, side): [] for game in w.table["game_id"] for side in SIDES}
    for game, side, seat in tables.roster(ws).select("game_id", "side", "seat").iter_rows():
        if (game, side) in seats:
            seats[game, side].append(seat)
    found = np.full((len(w.table), until), -1)
    for i, row in enumerate(w.table.iter_rows(named=True)):
        enemies = seats[row["game_id"], "red" if row["side"] == "blue" else "blue"]
        xy = track.xy[track.row[row["game_id"]], :until]
        apart = np.hypot(*(xy[:, enemies] - xy[:, [row["seat"]]]).transpose(2, 0, 1))
        close = (np.where(np.isfinite(apart), apart, np.inf) < CLOSE).any(1)
        found[i] = np.maximum.accumulate(np.where(close, np.arange(until), -1))
    return found
