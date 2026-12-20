"""The yes-or-no lines of a scouting sheet: what a team or one of its players did in one game.

Every habit has the sentence a coach would write and the exact rule that decides it. Rules use game time in seconds and
game units. A habit is None in a game in which it could not be seen, for example the first Baron in a game without one.
"""

from __future__ import annotations

import collections
from collections.abc import Iterator
from dataclasses import dataclass
from functools import cached_property

import numpy as np
import polars as pl

from . import rift, tables
from .config import ROLES, Season, Workspace

SPREAD = 3400  #: units; the median of all 2025 and 2026 games is close to it
SLOW = 21  #: seconds per pick
CLOSE = 1300  #: units; near enough to be seen or to fight
PIT = (9870, 4400)  #: the dragon pit
FLEX_SHARE, FLEX_GAMES = 0.2, 10


@dataclass(frozen=True)
class Habit:
    area: str
    about: str  #: "team" or the role of the player the line is about
    says: str  #: the line; {who} is the team or the player
    counts: str  #: when the line counts as having happened


_ROLE_WORD = {"top": "top", "jng": "jungle", "mid": "mid", "bot": "bot", "sup": "support"}


def _define() -> dict[str, Habit]:
    jungle, lanes, objectives, order = "Jungle", "Lanes", "Objectives", "Draft order"
    visit = "The first lane with the jungler within 1,300 units of an enemy laner for three seconds is {}."
    ahead = "More gold earned than the direct opponent at 10:00."
    found = {
        "j_start_top": Habit(jungle, "jng", "{who} starts topside", "On the topside when the first camp is cleared."),
        "j_first_top": Habit(jungle, "jng", "{who} visits top first", visit.format("top")),
        "j_first_mid": Habit(jungle, "jng", "{who} visits mid first", visit.format("mid")),
        "j_first_bot": Habit(jungle, "jng", "{who} visits bot first", visit.format("bot")),
        "j_visit_300": Habit(jungle, "jng", "{who} visits a lane before 3:00", visit.format("visited before 3:00")),
        "j_invade_300": Habit(
            jungle, "jng", "{who} invades before 3:00", "8 seconds or more in the enemy jungle between 1:05 and 3:00."
        ),
        "j_invade_600": Habit(
            jungle,
            "jng",
            "{who} invades between 3:00 and 6:00",
            "15 seconds or more in the enemy jungle between 3:00 and 6:00.",
        ),
        "j_scut_bot": Habit(
            jungle, "jng", "{who} takes the bot scuttle before 4:00", "The jungler kills the bot scuttle before 4:00."
        ),
        "j_scut_top": Habit(
            jungle, "jng", "{who} takes the top scuttle before 4:00", "The jungler kills the top scuttle before 4:00."
        ),
        "j_recall_345": Habit(jungle, "jng", "{who} recalls before 3:45", "Back in base between 1:40 and 3:45."),
        "j_topside": Habit(
            jungle, "jng", "{who} plays more topside than botside", "More than half of 2:00 to 10:00 on the topside."
        ),
        "j_kp_800": Habit(
            jungle, "jng", "{who} has a kill or an assist before 8:00", "Any kill or assist before 8:00."
        ),
        "t_dead_10": Habit(lanes, "top", "{who} dies before 10:00", "The top laner dies before 10:00."),
        "t_gold_10": Habit(lanes, "top", "{who} is ahead in gold at 10:00", ahead),
        "t_leave_8": Habit(
            lanes, "top", "{who} leaves top before 8:00", "20 seconds or more outside top lane and base, 2:00 to 8:00."
        ),
        "t_recall": Habit(lanes, "top", "{who} shops before 3:30", "The first purchase after 1:30 comes before 3:30."),
        "m_topside": Habit(
            lanes, "mid", "{who} leans topside", "The average position from 2:00 to 10:00 is on the topside."
        ),
        "m_roam_6": Habit(
            lanes, "mid", "{who} leaves mid before 6:00", "25 seconds or more outside mid lane and base, 2:00 to 6:00."
        ),
        "m_dead_10": Habit(lanes, "mid", "{who} dies before 10:00", "The mid laner dies before 10:00."),
        "m_gold_10": Habit(lanes, "mid", "{who} is ahead in gold at 10:00", ahead),
        "b_dead_10": Habit(lanes, "bot", "{who} dies before 10:00", "The bot laner dies before 10:00."),
        "b_gold_10": Habit(lanes, "bot", "{who} is ahead in gold at 10:00", ahead),
        "b_mid_13": Habit(
            lanes, "bot", "{who} plays mid by 13:00", "More than 40% of 11:30 to 13:00 in mid lane, base not counted."
        ),
        "m_side_top": Habit(
            lanes, "mid", "{who} takes the top side lane", "More time in top lane than in bot lane, 16:00 to 20:00."
        ),
        "s_leave_5": Habit(
            lanes, "sup", "{who} leaves bot before 5:00", "20 seconds or more outside bot lane and base, 1:40 to 5:00."
        ),
        "s_mid_10": Habit(lanes, "sup", "{who} roams mid before 10:00", "25 seconds or more in mid, 2:00 to 10:00."),
        "s_dead_10": Habit(lanes, "sup", "{who} dies before 10:00", "The support dies before 10:00."),
        "o_first_blood": Habit(objectives, "team", "{who} get first blood", "The first kill of the game is theirs."),
        "o_dragon1": Habit(
            objectives, "team", "{who} take the first dragon", "The first dragon of the game is theirs."
        ),
        "o_dragon1_7": Habit(
            objectives, "team", "{who} take the first dragon before 7:00", "They take the first dragon before 7:00."
        ),
        "o_grubs": Habit(objectives, "team", "{who} take two or more void grubs", "Two or more of the three grubs."),
        "o_herald": Habit(objectives, "team", "{who} take the Rift Herald", "The Rift Herald is theirs."),
        "o_tower1": Habit(objectives, "team", "{who} take the first tower", "The first tower of the game is theirs."),
        "o_tower1_bot": Habit(
            objectives, "team", "{who} take a bot tower first", "The first tower they take stands in bot lane."
        ),
        "o_tower1_mid": Habit(
            objectives, "team", "{who} take a mid tower first", "The first tower they take stands in mid lane."
        ),
        "o_tower1_top": Habit(
            objectives, "team", "{who} take a top tower first", "The first tower they take stands in top lane."
        ),
        "o_two_dragon": Habit(
            objectives,
            "team",
            "{who} wait at the first dragon with two",
            "Two or more within 3,000 units of the pit 20 seconds before the first dragon appears.",
        ),
        "o_trade": Habit(
            objectives, "team", "{who} give the first dragon for grubs", "The other team takes it, they take two grubs."
        ),
        "o_ahead_14": Habit(objectives, "team", "{who} lead in gold at 14:00", "More gold earned as a team at 14:00."),
        "o_baron1": Habit(objectives, "team", "{who} take the first Baron", "The first Baron of the game is theirs."),
        "o_long": Habit(objectives, "team", "{who} play past 32 minutes", "The game lasts longer than 32 minutes."),
        "o_spread": Habit(
            objectives,
            "team",
            "{who} play spread out after 14:00",
            "From 14:00 to 20:00 the five are on average more than 3,400 units from their middle.",
        ),
    }
    for role, word in _ROLE_WORD.items():
        found |= {
            f"d_{role}_first3": Habit(
                order, "team", f"{{who}} pick {word} in their first three", f"One of the first three picks is {word}."
            ),
            f"d_{role}_last": Habit(order, "team", f"{{who}} pick {word} last", f"Their fifth pick is {word}."),
            f"d_{role}_first": Habit(order, "team", f"{{who}} pick {word} first", f"Their first pick is {word}."),
            f"d_ban1_{role}": Habit(
                order,
                "team",
                f"{{who}} aim two opening bans at {word}",
                f"Two or more of their first three bans are champions mostly played {word}.",
            ),
            f"d_ban2_{role}": Habit(
                order,
                "team",
                f"{{who}} aim a late ban at {word}",
                f"One of their last two bans is a champion mostly played {word}.",
            ),
        }
    found["d_flex3"] = Habit(
        order,
        "team",
        "{who} pick a flex champion in their first three",
        "One of the first three picks is a champion with a second role in over 20% of its games.",
    )
    found["d_slow"] = Habit(order, "team", "{who} take long to draft", "More than 21 seconds a pick on average.")
    return found


HABITS = _define()
_OWN_LANE = {"top": rift.TOP, "mid": rift.MID, "bot": rift.BOT, "sup": rift.BOT}


@dataclass
class Game:
    """Everything the rules need to know about one game."""

    row: dict  #: the row of the games table
    xy: np.ndarray  #: [second, seat, 2]
    gold: np.ndarray  #: [second, seat]
    seats: dict[str, dict[str, int]]  #: side to role to seat
    kills: list[tuple]  #: (second, killer, victim, helpers as bits)
    objectives: list[tuple]  #: (second, seat, team, name)
    turrets: list[tuple]  #: (second, team, name)
    shopped: dict[int, float]  #: seat to second of the first purchase
    first_dragon: float | None  #: second at which the first dragon appears
    draft: list[tuple]  #: (turn, act, team, champion, seconds it took)
    roles: dict[tuple[str, str], str]  #: (team, champion) to role

    @cached_property
    def zones(self) -> np.ndarray:
        return rift.zone(self.xy[..., 0], self.xy[..., 1])


@dataclass
class Side:
    """One game seen by one team."""

    game: Game
    side: str
    first_camp: int

    def __post_init__(self):
        self.enemy_side = "red" if self.side == "blue" else "blue"
        self.team, self.enemy = self.game.row[self.side], self.game.row[self.enemy_side]
        self.seat, self.enemy_seat = self.game.seats[self.side], self.game.seats[self.enemy_side]

    def at(self, role: str) -> np.ndarray:
        return self.game.xy[:, self.seat[role]]

    def zone(self, role: str) -> np.ndarray:
        """Zones in the team's own words: 0 and 1 are its own jungle, 2 and 3 the enemy's."""
        zones = self.game.zones[:, self.seat[role]]
        return zones if self.side == "blue" else rift.SEEN_BY_RED[zones]

    def dies_before(self, role: str, second: int) -> bool:
        return any(victim == self.seat[role] and t < second for t, _, victim, _ in self.game.kills)

    def ahead(self, role: str, second: int) -> bool | None:
        gold = self.game.gold[second]
        return bool(gold[self.seat[role]] > gold[self.enemy_seat[role]]) if np.isfinite(gold[0]) else None

    def away_from_lane(self, role: str, start: int, end: int) -> int:
        """Seconds outside the own lane and the base."""
        return int((~np.isin(self.zone(role)[start:end], (_OWN_LANE[role], rift.BASE))).sum())


def _topside(xy: np.ndarray) -> np.ndarray:
    return xy[..., 1] > xy[..., 0]


def _first_visit(s: Side) -> tuple[float, str | None]:
    """When and where the jungler first stays near an enemy laner for three seconds, within the first ten minutes."""
    jungler, best = s.at("jng")[:600], (np.inf, None)
    for lane, roles in (("top", ("top",)), ("mid", ("mid",)), ("bot", ("bot", "sup"))):
        near = np.zeros(600, bool)
        for role in roles:
            near |= np.hypot(*(s.game.xy[:600, s.enemy_seat[role]] - jungler).T) < CLOSE
        near[:100] = False
        stays = np.flatnonzero(near[:-2] & near[1:-1] & near[2:])
        if len(stays) and stays[0] < best[0]:
            best = (int(stays[0]), lane)
    return best


def jungle(s: Side) -> dict:
    seat, where, at = s.seat["jng"], s.zone("jng"), s.at("jng")
    when, lane = _first_visit(s)
    in_enemy_jungle = np.isin(where, (rift.RED_TOP, rift.RED_BOT))
    scuttles = [name for t, killer, _, name in s.game.objectives if "Scuttler" in name and t < 240 and killer == seat]
    back_home = np.flatnonzero(where[100:] == rift.BASE)
    return {
        "j_start_top": bool(_topside(at[s.first_camp])),
        **{f"j_first_{x}": lane == x if lane else None for x in ("top", "mid", "bot")},
        "j_visit_300": when < 180,
        "j_invade_300": bool(in_enemy_jungle[65:180].sum() >= 8),
        "j_invade_600": bool(in_enemy_jungle[180:360].sum() >= 15),
        "j_scut_bot": any("Bot" in name for name in scuttles),
        "j_scut_top": any("Top" in name for name in scuttles),
        "j_recall_345": bool(len(back_home) and back_home[0] + 100 < 225),
        "j_topside": bool(_topside(at[120:600]).mean() > 0.5),
        "j_kp_800": any(t < 480 and (killer == seat or helpers >> seat & 1) for t, killer, _, helpers in s.game.kills),
    }


def lanes(s: Side) -> dict:
    mid, bot = s.zone("mid"), s.zone("bot")
    late_bot = bot[690:780]
    outside_base = (late_bot >= 0) & (late_bot != rift.BASE)
    side_lane = mid[960:1200]
    return {
        **{f"{role[0]}_dead_10": s.dies_before(role, 600) for role in ("top", "mid", "bot", "sup")},
        **{f"{role[0]}_gold_10": s.ahead(role, 600) for role in ("top", "mid", "bot")},
        "t_leave_8": s.away_from_lane("top", 120, 480) >= 20,
        "t_recall": s.game.shopped.get(s.seat["top"], np.inf) < 210,
        "m_topside": bool(np.diff(s.at("mid")[120:600]).mean() > 0),
        "m_roam_6": s.away_from_lane("mid", 120, 360) >= 25,
        "m_side_top": bool((side_lane == rift.TOP).sum() > (side_lane == rift.BOT).sum())
        if np.isfinite(s.game.xy[1100, 0, 0])
        else None,
        "b_mid_13": bool((late_bot == rift.MID).sum() > 0.4 * outside_base.sum()),
        "s_leave_5": s.away_from_lane("sup", 100, 300) >= 20,
        "s_mid_10": bool((s.zone("sup")[120:600] == rift.MID).sum() >= 25),
    }


def objectives(s: Side) -> dict:
    game, five, enemies = s.game, list(s.seat.values()), list(s.enemy_seat.values())
    taken = {
        what: [(t, team) for t, _, team, name in game.objectives if what in name]
        for what in ("Drake", "VoidGrub", "RiftHerald", "slayBaron")
    }

    def first(of: list[tuple]) -> bool | None:
        return of[0][1] == s.team if of else None

    dragons, grubs = taken["Drake"], sum(team == s.team for _, team in taken["VoidGrub"])
    first_killer = next((killer for _, killer, _, _ in game.kills if killer is not None), None)
    own_towers = [name for _, team, name in game.turrets if team == s.team]
    waiting = None
    if game.first_dragon is not None and game.first_dragon < 1190:
        distance = np.hypot(*(game.xy[int(game.first_dragon - 20), five] - np.array(PIT, float)).T)
        waiting = bool((distance < 3000).sum() >= 2)
    gold = game.gold[840]
    late = game.xy[840:1200:5][:, five]
    from_middle = None
    if np.isfinite(late).any():
        from_middle = float(np.nanmean(np.hypot(*np.moveaxis(late - np.nanmean(late, 1, keepdims=True), -1, 0))))
    return {
        "o_first_blood": first_killer in five if first_killer is not None else None,
        "o_dragon1": first(dragons),
        "o_dragon1_7": bool(first(dragons)) and dragons[0][0] < 420 if dragons else None,
        "o_grubs": grubs >= 2,
        "o_herald": first(taken["RiftHerald"]),
        "o_baron1": first(taken["slayBaron"]),
        "o_trade": not first(dragons) and grubs >= 2 if dragons else None,
        "o_tower1": game.turrets[0][1] == s.team if game.turrets else None,
        **{f"o_tower1_{x}": f"-{x}-" in own_towers[0] if own_towers else None for x in ("top", "mid", "bot")},
        "o_two_dragon": waiting,
        "o_ahead_14": bool(gold[five].sum() > gold[enemies].sum()) if np.isfinite(gold[0]) else None,
        "o_long": game.row["duration"] / 1000 > 1920,
        "o_spread": from_middle > SPREAD if from_middle is not None else None,
    }


class ChampionRoles:
    """Which role a champion belongs to, and which champions flex, from games of earlier days only."""

    def __init__(self):
        self.seen: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
        self._today: list[tuple[str, str]] = []
        self._day = None

    def learn(self, day: int, picks: Iterator[tuple[str, str]]) -> None:
        """Remember the picks of a game. They count from the next day on."""
        self.turn_to(day)
        self._today += picks

    def turn_to(self, day: int) -> None:
        if day != self._day:
            for champion, role in self._today:
                self.seen[champion][role] += 1
            self._day, self._today = day, []

    def main(self, champion: str) -> str | None:
        counts = self.seen.get(champion)
        return min(counts, key=lambda role: (-counts[role], role)) if counts else None

    def flexes(self, champion: str) -> bool:
        counts = sorted(self.seen.get(champion, {}).values(), reverse=True)
        return len(counts) > 1 and sum(counts) >= FLEX_GAMES and counts[1] / sum(counts) > FLEX_SHARE


def draft_order(s: Side, known: ChampionRoles) -> dict:
    picks = [(champion, took) for _, act, team, champion, took in s.game.draft if act == "pick" and team == s.team]
    bans = [(turn, champion) for turn, act, team, champion, _ in s.game.draft if act == "ban" and team == s.team]
    roles = [s.game.roles.get((s.team, champion)) for champion, _ in picks]
    if len(picks) != 5 or None in roles:
        return {}
    opening = [known.main(champion) for turn, champion in bans if turn <= 6]
    late = [known.main(champion) for turn, champion in bans if turn > 6]
    times = [took for _, took in picks if took is not None]
    facts = {
        "d_flex3": any(known.flexes(champion) for champion, _ in picks[:3]),
        "d_slow": float(np.mean(times)) > SLOW if times else None,
    }
    for role in ROLES:
        facts |= {
            f"d_{role}_first3": role in roles[:3],
            f"d_{role}_last": roles[4] == role,
            f"d_{role}_first": roles[0] == role,
            f"d_ban1_{role}": opening.count(role) >= 2,
            f"d_ban2_{role}": role in late,
        }
    return facts


def _by_game(table: pl.DataFrame, *columns: str) -> dict[str, list[tuple]]:
    found = collections.defaultdict(list)
    for game, *rest in table.select("game_id", *columns).iter_rows():
        found[game].append(tuple(rest))
    return found


def read_games(ws: Workspace, season: Season) -> Iterator[Game]:
    """The games of one season in order of time, with everything the rules need."""
    games = tables.games(ws).filter(pl.col("season") == season.year)
    ids, track = games["game_id"], tables.tracks(ws)

    def mine(name: str) -> pl.DataFrame:
        """A table in order of time, with seconds in place of milliseconds."""
        found = tables.raw(ws, name).filter(pl.col("game_id").is_in(ids.implode()))
        return found.sort("t", maintain_order=True).with_columns(pl.col("t") / 1000)

    kills = _by_game(mine("kills"), "t", "killer", "victim", "helpers")
    taken = _by_game(mine("objectives"), "t", "seat", "team_id", "objective")
    turrets = _by_game(mine("turrets"), "t", "team_id", "turret")
    shopped = _by_game(mine("purchases").group_by("game_id", "seat").agg(pl.col("t").min()), "seat", "t")
    dragons = dict(mine("dragons").group_by("game_id").agg(pl.col("t").min()).iter_rows())
    took = ((pl.col("at") - pl.col("at").shift(1)).over("game_id") / 1000).alias("took")
    drafts = _by_game(tables.draft(ws).with_columns(took), "turn", "act", "team_id", "champion", "took")
    players = _by_game(tables.roster(ws), "seat", "side", "role", "team_id", "champion")
    for row in games.iter_rows(named=True):
        game, i = row["game_id"], track.row[row["game_id"]]
        seats = {"blue": {}, "red": {}}
        for seat, side, role, _, _ in sorted(players[game], key=lambda p: ROLES.index(p[2])):
            seats[side][role] = seat
        yield Game(
            row=row,
            xy=np.asarray(track.xy[i]),
            gold=np.asarray(track.gold[i]),
            seats=seats,
            kills=kills[game],
            objectives=taken[game],
            turrets=turrets[game],
            shopped=dict(shopped[game]),
            first_dragon=dragons.get(game),
            draft=drafts[game],
            roles={(team, champion): role for _, _, role, team, champion in players[game]},
        )


def build(ws: Workspace, season: Season) -> pl.DataFrame:
    """One row per team and game: who played, against whom, on which side, and every habit as 1, 0 or missing."""
    players = {
        (game, side, role): (player, name)
        for game, side, role, player, name in tables.roster(ws)
        .select("game_id", "side", "role", "player_id", "name")
        .iter_rows()
    }
    known, rows = ChampionRoles(), []
    earlier = tables.games(ws).filter(pl.col("season") < season.year).select("game_id", "day")
    picked = tables.roster(ws).select("game_id", "champion", "role").join(earlier, on="game_id").sort("day")
    for day, champion, role in picked.select("day", "champion", "role").iter_rows():
        known.learn(day, [(champion, role)])
    for game in read_games(ws, season):
        known.turn_to(game.row["day"])
        for side in ("blue", "red"):
            s = Side(game, side, season.first_camp)
            facts = jungle(s) | lanes(s) | objectives(s) | draft_order(s, known)
            rows.append(
                {
                    **{
                        key: game.row[key]
                        for key in ("series_id", "game_id", "started", "day", "league", "number", "event")
                    },
                    "team": s.team,
                    "other": s.enemy,
                    "side": side,
                    "first_pick": game.row["first_pick"] == s.team,
                    "won": game.row["winner"] == s.team,
                    **{f"player_{role}": players[(game.row["game_id"], side, role)][0] for role in ROLES},
                    **{f"name_{role}": players[(game.row["game_id"], side, role)][1] for role in ROLES},
                    **{h: None if facts.get(h) is None else float(facts[h]) for h in HABITS},
                }
            )
        known.learn(game.row["day"], [(champion, role) for (_, champion), role in game.roles.items()])
    table = pl.DataFrame(rows, infer_schema_length=None)
    table.write_parquet(ws.table(f"habits_{season.year}"))
    return table


def load(ws: Workspace, season: Season) -> pl.DataFrame:
    return pl.read_parquet(ws.table(f"habits_{season.year}"))
