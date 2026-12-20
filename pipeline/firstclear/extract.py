"""Read every League of Legends feed once and keep small tables. The only module that knows GRID's event format.

The tables hold licensed match data. They stay in the cache folder, outside every repository (see DATA.md).

Three properties of the feeds shape this module:

* **Roll-backs.** An event type with ``!`` before the action undoes an earlier event. It carries the same
  ``correlationId``, so undoing means switching off the matching record.
* **Positions ride on events.** There is no position stream, but many events carry the position and the gold of all
  ten players. Together they sample a game about once a second.
* **Pauses.** Events carry wall-clock time. Game time is wall-clock time minus the time the game clock stood still.
"""

from __future__ import annotations

import collections
import csv
import datetime as dt
import io
import time
from collections.abc import Iterator
from multiprocessing import Pool
from pathlib import Path

import orjson
import pyarrow as pa
import pyarrow.parquet as pq
import zstandard

from .config import Workspace

#: A roll-back without a partner of the same correlation id undoes the latest equal event among this many records.
LOOK_BACK = 400
#: Purchases before this moment are the starting items.
STARTING_ITEMS = 90_000

TEXT, INT, LONG, BOOL = pa.string(), pa.int32(), pa.int64(), pa.bool_()
#: Columns of every table. Times called ``t`` are milliseconds of game time, ``seat`` is a player's number 0 to 9.
SCHEMA: dict[str, dict[str, pa.DataType]] = {
    "games": {
        "series_id": TEXT,
        "session": INT,
        "game_id": TEXT,
        "patch": TEXT,
        "format": TEXT,
        "valid": BOOL,
        "started": LONG,
        "duration": INT,
        "blue": TEXT,
        "red": TEXT,
        "blue_name": TEXT,
        "red_name": TEXT,
        "winner": TEXT,
    },
    "roster": {
        "series_id": TEXT,
        "game_id": TEXT,
        "seat": INT,
        "player_id": TEXT,
        "team_id": TEXT,
        "name": TEXT,
        "champion": TEXT,
        "gold": INT,
        "jungle_monsters": INT,
        "minions": INT,
    },
    "draft": {"game_id": TEXT, "turn": INT, "act": TEXT, "team_id": TEXT, "champion": TEXT, "at": LONG},
    "positions": {"game_id": TEXT, "t": INT, "xy": pa.list_(pa.int16(), 20), "gold": pa.list_(pa.int32(), 10)},
    "kills": {"game_id": TEXT, "t": INT, "killer": INT, "victim": INT, "helpers": INT},
    "objectives": {"game_id": TEXT, "t": INT, "seat": INT, "team_id": TEXT, "objective": TEXT},
    "turrets": {"game_id": TEXT, "t": INT, "team_id": TEXT, "turret": TEXT},
    "dragons": {"game_id": TEXT, "t": INT},
    "purchases": {"game_id": TEXT, "t": INT, "seat": INT},
}

DRAFT = {"team-picked-character": "pick", "team-banned-character": "ban"}
LEVEL_UP = "player-completed-increaseLevel"
TURRET_FALLS = (
    "player-destroyed-tower",
    "team-destroyed-tower",
    "player-destroyed-fortifier",
    "team-destroyed-fortifier",
    "player-destroyed-base",
)


def epoch_ms(text: str) -> int:
    return int(dt.datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp() * 1000)


def read_envelopes(path: Path) -> Iterator[dict]:
    with zstandard.open(path, "rb") as stream:
        for line in io.BufferedReader(stream, 1 << 20):
            yield orjson.loads(line)


class Record:
    """What is kept of one event. ``live`` is switched off when the event is rolled back."""

    __slots__ = ("actor", "at", "details", "game", "kind", "live", "positions", "target")

    def __init__(self, at, kind, game, details, actor, target, positions):
        self.live = True
        self.at, self.kind, self.game, self.details = at, kind, game, details
        self.actor, self.target, self.positions = actor, target, positions


class Clock:
    """Wall-clock time to game time: the stretches during which the game clock ran."""

    def __init__(self):
        self.stretches: list[tuple[int, int, int]] = []  # (from, to, game time at its start)
        self.running_since: int | None = None
        self.elapsed = 0

    def start(self, at: int) -> None:
        self.running_since = at

    def stop(self, at: int) -> None:
        if self.running_since is not None:
            self.stretches.append((self.running_since, at, self.elapsed))
            self.elapsed += at - self.running_since
            self.running_since = None

    def close(self) -> None:
        if self.running_since is not None:
            self.stretches.append((self.running_since, 1 << 62, self.elapsed))

    def game_time(self, at: int) -> int | None:
        latest = None
        for begin, end, elapsed in self.stretches:
            if at < begin:
                return elapsed if latest is None else latest
            if at <= end:
                return elapsed + at - begin
            latest = elapsed + end - begin
        return latest


class Series:
    """One feed, boiled down to live records plus what its full states say about games and players."""

    def __init__(self, series_id: str):
        self.id = series_id
        self.records: list[Record] = []
        self.games: dict[str, dict] = {}
        self.rosters: dict[str, dict[str, dict]] = {}  # game -> player -> facts; the seat is the order of appearance
        self.format: str | None = None
        self.valid: bool | None = None

    @classmethod
    def read(cls, series_id: str, envelopes: Iterator[dict]) -> Series:
        self = cls(series_id)
        waiting: dict[tuple, list[Record]] = collections.defaultdict(list)
        session, current = 0, None
        for envelope in envelopes:
            at, correlation = epoch_ms(envelope["occurredAt"]), envelope["correlationId"]
            for event in envelope["events"]:
                kind = event["type"]
                actor, target = event.get("actor") or {}, event.get("target") or {}
                if kind == "grid-started-feed":
                    session, current = session + 1, None
                    continue
                state = event.get("seriesState") or {}
                self.format = state.get("format") or self.format
                self.valid = state.get("valid", self.valid)
                games = state.get("games") or []
                game = games[-1] if games else None
                if game is not None:
                    current = game["id"]
                key = (correlation, kind.replace("!", ""), actor.get("id"), target.get("id"))
                if "!" in kind:
                    self._roll_back(waiting[key], key[1:])
                    continue
                if event.get("includesFullState"):
                    for full in games:
                        self._learn(full, session)
                details = _details(kind, event, game)
                record = Record(at, kind, current, details, key[2], key[3], _positions(game))
                waiting[key].append(record)
                self.records.append(record)
        return self

    def _roll_back(self, partners: list[Record], like: tuple) -> None:
        if partners:
            partners.pop().live = False
            return
        for record in reversed(self.records[-LOOK_BACK:]):
            if record.live and (record.kind, record.actor, record.target) == like:
                record.live = False
                return

    def _learn(self, game: dict, session: int) -> None:
        """Keep what a full state says. Later states overwrite earlier ones, so the last one holds the final score."""
        if game.get("map") is None:
            return
        known = self.games.setdefault(game["id"], {"teams": {}})
        known["session"] = session
        known["patch"] = (game.get("titleVersion") or {}).get("name") or known.get("patch")
        roster = self.rosters.setdefault(game["id"], {})
        for team in game.get("teams") or []:
            known["teams"].setdefault(team["id"], {}).update({k: team[k] for k in ("name", "side") if k in team})
            for player in team.get("players") or []:
                champion = player.get("character") or {}
                if player["id"] not in roster:
                    if not champion.get("id") or player.get("participationStatus") == "inactive":
                        continue  # substitutes on the bench get no seat
                    roster[player["id"]] = {"seat": len(roster), "team": team["id"], "name": player.get("name")}
                facts = roster[player["id"]]
                if champion.get("id"):
                    facts["champion"] = champion.get("name")
                if "totalMoneyEarned" in player:
                    killed = {unit["unitName"]: unit["count"] for unit in player.get("unitKills") or []}
                    facts["gold"] = player["totalMoneyEarned"]
                    facts["jungle_monsters"] = killed.get("neutralMinion", 0)
                    facts["minions"] = killed.get("minion", 0)


def _positions(game: dict | None) -> list[tuple] | None:
    if game is None:
        return None
    found = [
        (player["id"], player["position"]["x"], player["position"]["y"], player.get("totalMoneyEarned"))
        for team in game.get("teams") or []
        for player in team.get("players") or []
        if player.get("position") is not None
    ]
    return found if len(found) >= 8 else None


def _details(kind: str, event: dict, game: dict | None):
    """The few fields that later steps need besides actor and target."""
    actor, target = event.get("actor") or {}, event.get("target") or {}
    if kind in DRAFT:
        actions = (game or {}).get("draftActions") or []
        turn = actions[-1].get("sequenceNumber") if actions else None
        return turn, (target.get("state") or {}).get("name")
    if kind == "player-killed-player":
        helpers = ((actor.get("stateDelta") or {}).get("game") or {}).get("killAssistsReceivedFromPlayer") or []
        return [helper["playerId"] for helper in helpers]
    return None


def flatten(series: Series) -> dict[str, list[tuple]]:
    """Rows of every table. Only games that started and were not rolled back count."""
    live = [record for record in series.records if record.live]
    played = list(dict.fromkeys(r.target for r in live if r.kind == "series-started-game"))
    winner = {r.game: r.actor for r in live if r.kind == "team-won-game"}
    clocks: dict[str, Clock] = {}
    for record in live:
        if record.kind == "game-started-gameClock" and record.game is not None:
            clocks.setdefault(record.game, Clock()).start(record.at)
        elif record.kind == "game-stopped-gameClock" and record.game in clocks:
            clocks[record.game].stop(record.at)
    for clock in clocks.values():
        clock.close()

    rows: dict[str, list[tuple]] = {name: [] for name in SCHEMA}
    turns: dict[str, int] = collections.Counter()
    latest_position: dict[str, int] = {}
    for record in live:
        game, kind = record.game, record.kind
        if kind in DRAFT:
            turns[game] += 1
            turn, champion = record.details
            rows["draft"].append((game, turn or turns[game], DRAFT[kind], record.actor, champion, record.at))
            continue
        if game not in played or game not in clocks:
            continue
        t = clocks[game].game_time(record.at)
        if t is None:
            continue
        roster = series.rosters.get(game, {})

        def seat(player: str | None, roster=roster) -> int | None:
            return roster[player]["seat"] if player in roster else None

        def team(record=record, kind=kind, roster=roster) -> str | None:
            return record.actor if kind.startswith("team") else roster.get(record.actor, {}).get("team")

        if kind == "player-killed-player":
            helpers = sum(1 << s for s in {seat(p) for p in record.details} if s is not None)
            rows["kills"].append((game, t, seat(record.actor), seat(record.target), helpers))
        elif kind.startswith(("player-completed-", "team-completed-")) and kind != LEVEL_UP:
            rows["objectives"].append((game, t, seat(record.actor), team(), kind.split("-", 2)[2]))
        elif kind in TURRET_FALLS:
            if "turret" in record.target:
                rows["turrets"].append((game, t, team(), record.target))
        elif kind.startswith("game-respawned-") and kind.endswith("NPC"):
            if "Drake" in record.target:
                rows["dragons"].append((game, t))
        elif kind == "player-purchased-item" and t > STARTING_ITEMS:
            rows["purchases"].append((game, t, seat(record.actor)))
        if record.positions:
            xy, gold = [None] * 20, [None] * 10
            for player, x, y, earned in record.positions:
                s = seat(player)
                if s is not None and s < 10:
                    xy[2 * s], xy[2 * s + 1], gold[s] = int(x), int(y), earned
            row = (game, t, xy, gold)
            if latest_position.get(game) == record.at:
                rows["positions"][-1] = row  # several events of one moment: the last one is complete
            else:
                rows["positions"].append(row)
            latest_position[game] = record.at

    end = series.records[-1].at if series.records else 0
    for game in played:
        facts = series.games.get(game, {"teams": {}})
        side = {team.get("side"): (team_id, team.get("name")) for team_id, team in facts["teams"].items()}
        blue, red = side.get("blue", (None, None)), side.get("red", (None, None))
        stretches = clocks[game].stretches if game in clocks else []
        started = stretches[0][0] if stretches else None
        duration = stretches[-1][2] + min(stretches[-1][1], end) - stretches[-1][0] if stretches else None
        rows["games"].append(
            (
                series.id,
                facts.get("session"),
                game,
                facts.get("patch"),
                series.format,
                series.valid,
                started,
                duration,
                blue[0],
                red[0],
                blue[1],
                red[1],
                winner.get(game),
            )
        )
        for player, p in series.rosters.get(game, {}).items():
            counts = (p.get("gold"), p.get("jungle_monsters"), p.get("minions"))
            rows["roster"].append(
                (series.id, game, p["seat"], player, p["team"], p.get("name"), p.get("champion"), *counts)
            )
    return rows


def write(folder: Path, part: int, rows: dict[str, list[tuple]]) -> None:
    for name, schema in SCHEMA.items():
        columns = list(zip(*rows[name])) or [[] for _ in schema]
        arrays = [pa.array(list(values), type=kind) for values, kind in zip(columns, schema.values())]
        path = folder / "tables" / name / f"{part:04d}.parquet"
        path.parent.mkdir(parents=True, exist_ok=True)
        pq.write_table(pa.table(arrays, names=list(schema)), path, compression="zstd")


def _one_part(job: tuple[Path, Path, int, list[dict]]) -> int:
    data, cache, part, listed = job
    rows: dict[str, list[tuple]] = {name: [] for name in SCHEMA}
    for series in listed:
        feed = Series.read(series["series_id"], read_envelopes(data / series["file"]))
        for name, found in flatten(feed).items():
            rows[name].extend(found)
    write(cache, part, rows)
    return len(rows["games"])


def run(ws: Workspace, workers: int = 1, limit: int = 0, per_part: int = 10) -> None:
    with open(ws.data / "lol" / "series.csv", encoding="utf-8") as listing:
        listed = list(csv.DictReader(listing))[: limit or None]
    jobs = [
        (ws.data, ws.cache, part, listed[start : start + per_part])
        for part, start in enumerate(range(0, len(listed), per_part))
    ]
    begun, games = time.time(), 0
    with Pool(workers) as pool:
        for done, found in enumerate(pool.imap(_one_part, jobs), 1):
            games += found
            print(f"{done} of {len(jobs)} parts, {games} games, {time.time() - begun:.0f} s", flush=True)
