"""A made-up league, written as if ``extract`` had read it from GRID.

The real feeds may not be shared, so a fresh clone has no match data. This module invents eight teams, forty players and
a season, plays the season and writes the same tables. The pipeline, the tests and the app then run on them unchanged.

It also has something real data never has: the truth. ``TEAMS`` says how often every team does what. Most of them are
ordinary, and whatever stands out about those on a sheet is luck. tests/test_league.py checks that the forecasts find
the real habits and leave the rest alone.

    firstclear league       # writes web/league
"""

from __future__ import annotations

import csv
import datetime as dt
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from . import extract, rift
from .config import REPO, ROLES, WEB, Season, Workspace, day

NAME = "Harvest League"
SEASON = Season(
    year=2030,
    learn_from=day("2030-02-01"),
    combine_from=day("2030-02-12"),
    refits=tuple(map(day, ("2030-03-16", "2030-04-20", "2030-12-31"))),
    first_camp=78,
)
OPENING_DAY = day("2030-01-08")

#: The names are real, who plays what is not.
ROLE_OF = {
    name.strip(): line.split(":")[0]
    for line in """
top: Aatrox, Camille, Cho'Gath, Darius, Fiora, Gangplank, Gnar, Jax, Kennen, Malphite
top: Mordekaiser, Ornn, Poppy, Quinn, Renekton, Riven, Sett, Shen, Sion, Urgot
jng: Amumu, Elise, Evelynn, Fiddlesticks, Graves, Hecarim, Ivern, Jarvan IV, Kha'Zix, Kindred
jng: Lee Sin, Lillia, Nidalee, Nunu, Rammus, Rek'Sai, Sejuani, Shaco, Viego, Zac
mid: Ahri, Akali, Anivia, Aurelion Sol, Azir, Cassiopeia, Fizz, Galio, Kassadin, Katarina
mid: LeBlanc, Lissandra, Lux, Malzahar, Orianna, Ryze, Syndra, Talon, Viktor, Zilean
bot: Aphelios, Ashe, Caitlyn, Corki, Draven, Ezreal, Jhin, Jinx, Kai'Sa, Kalista
bot: Kog'Maw, Lucian, Miss Fortune, Nilah, Samira, Sivir, Smolder, Tristana, Varus, Zeri
sup: Alistar, Bard, Blitzcrank, Braum, Janna, Karma, Leona, Lulu, Maokai, Milio
sup: Morgana, Nami, Nautilus, Pyke, Rakan, Rell, Renata Glasc, Seraphine, Soraka, Thresh
""".strip().splitlines()
    for name in line.split(":")[1].split(",")
}
#: Twenty for every role. Four games burn eight of them and ten bans take ten more, so somebody can always pick.
CHAMPIONS = {role: [c for c, r in ROLE_OF.items() if r == role] for role in ROLES}
#: An ordinary team.
LEAGUE = {"start_top": 0.6, "slow": 0.4, "support_roams": 0.45, "mid_roams": 0.35}
#: How much teams prefer to pick a role early, in game 1. Supports become more urgent in every later game.
EARLY = {"top": 1.0, "jng": 2.2, "mid": 1.8, "bot": 2.2, "sup": 1.1}
SUPPORTS_MOVE_UP = 1.6
PATCH_EVERY = 5  #: rounds of five days
PLAN = 0.7  #: how much the plan for one series differs from what a team usually does


@dataclass(frozen=True)
class Team:
    """``habits`` are the truths in which a team differs from LEAGUE."""

    name: str
    players: tuple[str, ...]
    strength: float = 0.0
    habits: dict[str, float] = field(default_factory=dict)
    always_bans: str | None = None
    signature: str | None = None  #: a champion one of its players takes whenever it is open

    @property
    def id(self) -> str:
        return str(900 + [t.name for t in TEAMS].index(self.name))

    def chance(self, habit: str) -> float:
        return self.habits.get(habit, LEAGUE[habit])


TEAMS = (
    Team("Paper Kites", ("Juniper", "Oatcake", "Marzipan", "Corduroy", "Thimble"), 0.2, signature="Zilean"),
    Team("Lanternfish", ("Rhubarb", "Teakettle", "Gingham", "Pinecone", "Doorbell"), 0.1, {"start_top": 0.95}),
    Team("Saltworks", ("Haystack", "Turnip", "Raincoat", "Walnut", "Bathtub"), 0.0, {"slow": 0.95}),
    Team("Copper Fox", ("Flapjack", "Eggshell", "Inkwell", "Nutmeg", "Parsnip"), -0.1, always_bans="Draven"),
    Team("Night Ferry", ("Rowboat", "Sawdust", "Kindling", "Mudpie", "Origami"), 0.1, {"support_roams": 0.95}),
    Team("Old Oak", ("Acorn", "Hedgehog", "Jellybean", "Lemonade", "Snowdrop"), 0.0, {"mid_roams": 0.85}),
    Team("Tin Drums", ("Dustpan", "Quicksand", "Toadstool", "Paperclip", "Umbrella"), -0.2),
    Team("Quiet Harbour", ("Dandelion", "Gooseberry", "Candlewick", "Buttermilk", "Tumbleweed"), -0.1),
)


def workspace(folder: Path | None = None, bundle: Path | None = None) -> Workspace:
    folder = folder or REPO / ".league"
    return Workspace(
        data=folder / "data",
        cache=folder / "cache",
        bundle=bundle or WEB / "league",
        season=SEASON,
        before=None,
        us=TEAMS[0].name,
        home_league=NAME,
        made_up=True,
        short={},
    )


# --- draft ------------------------------------------------------------------------------------------------------------
BANS_1, PICKS_1 = (0, 1, 0, 1, 0, 1), (0, 1, 1, 0, 0, 1)  #: whose turn it is; 0 has the first pick
BANS_2, PICKS_2 = (1, 0, 1, 0), (1, 0, 0, 1)


class Drafter:
    """Picks and bans of a league whose taste is known. Every patch changes a part of it, so old games mislead, too."""

    def __init__(self, rng: np.random.Generator):
        self.rng = rng
        #: log-weights: what is strong, what a team likes, and which role it likes to pick early
        self.meta = dict.fromkeys(ROLE_OF, 0.0)
        self.taste = {(team.name, champion): 0.0 for team in TEAMS for champion in ROLE_OF}
        self.early = {(team.name, role): 0.0 for team in TEAMS for role in ROLES}
        self.plan = dict(self.taste)  #: and what it has prepared for this one series

    def patch(self) -> None:
        for weights, remembers, change in ((self.meta, 0.4, 1.8), (self.taste, 0.4, 0.8), (self.early, 0.3, 0.6)):
            for key, old in weights.items():
                weights[key] = remembers * old + float(self.rng.normal(0, change))

    def prepare(self, teams: tuple[Team, Team]) -> None:
        """A team repeats itself within a series. Twenty games are only eight series, so luck looks like a habit."""
        for team in teams:
            for champion in ROLE_OF:
                self.plan[team.name, champion] = float(self.rng.normal(0, PLAN))

    def wants(self, team: Team, role: str, gone: set[str]) -> dict[str, float]:
        """Chance of every open champion in a role."""
        weight = {c: float(np.exp(self.meta[c] + self.taste[team.name, c])) for c in CHAMPIONS[role] if c not in gone}
        if team.signature in weight:
            weight[team.signature] = 20 * sum(weight.values())
        total = sum(weight.values())
        return {c: w / total for c, w in weight.items()}

    def ban(self, team: Team, other: Team, gone: set[str], first: bool) -> str:
        """Bans follow what is strong and, even more, what the other team would pick."""
        if first and team.always_bans and team.always_bans not in gone and self.rng.random() < 0.9:
            return team.always_bans
        feared = {c: p for role in ROLES for c, p in self.wants(other, role, gone).items()}
        weight = {c: (np.exp(self.meta[c]) * 0.05 + p * p * 4) ** 1.5 for c, p in feared.items()}
        return self._choose({c: w * np.exp(self.plan[team.name, c]) for c, w in weight.items()})

    def order_of_roles(self, team: Team, number: int) -> list[str]:
        early = EARLY | {"sup": EARLY["sup"] * SUPPORTS_MOVE_UP ** (number - 1)}
        left, order = {role: w * np.exp(self.early[team.name, role]) for role, w in early.items()}, []
        while left:
            order.append(self._choose(left))
            del left[order[-1]]
        return order

    def _choose(self, weight: dict[str, float]) -> str:
        names = list(weight)
        p = np.array(list(weight.values()))
        return names[self.rng.choice(len(names), p=p / p.sum())]

    def play(self, teams: tuple[Team, Team], number: int, burned: set[str], slow: tuple[bool, bool]) -> list[tuple]:
        """All twenty actions: (turn, act, team 0 or 1, champion, seconds it took). Team 0 picks first."""
        gone, actions = set(burned), []
        orders = [self.order_of_roles(team, number) for team in teams]
        turns = [("ban", t) for t in BANS_1] + [("pick", t) for t in PICKS_1]
        turns += [("ban", t) for t in BANS_2] + [("pick", t) for t in PICKS_2]
        picked = [0, 0]
        for turn, (act, t) in enumerate(turns, 1):
            team, other = teams[t], teams[1 - t]
            if act == "ban":
                champion = self.ban(team, other, gone, first=turn <= 2)
            else:
                champion = self._choose(self.wants(team, orders[t][picked[t]], gone))
                picked[t] += 1
            gone.add(champion)
            took = self.rng.uniform(22, 29) if slow[t] else self.rng.uniform(9, 19)
            actions.append((turn, act, t, champion, took if act == "pick" else self.rng.uniform(5, 25)))
        return actions


# --- walking ----------------------------------------------------------------------------------------------------------
SPEED, AT_CAMP, RESPAWN = 400.0, 13.0, 150.0
BASES = {"blue": (900.0, 900.0), "red": (13900.0, 13900.0)}
LANES = {"top": (2000.0, 12300.0), "mid": (7400.0, 7400.0), "bot": (12600.0, 1900.0), "sup": (12300.0, 1700.0)}
SCUTTLES = {"top": rift.RIVER["top scuttle"], "bot": rift.RIVER["bot scuttle"]}


class Walker:
    """A path as stops: (second of arrival, place). Between two stops people walk in a straight line."""

    def __init__(self, start: tuple[float, float], leaves: float):
        self.stops = [(0.0, start), (leaves, start)]

    @property
    def now(self) -> float:
        return self.stops[-1][0]

    def go(self, place: tuple[float, float], stay: float) -> Walker:
        arrival = self.now + float(np.hypot(*np.subtract(place, self.stops[-1][1]))) / SPEED
        self.stops += [(arrival, place), (arrival + stay, place)]
        return self

    def recall(self, base: tuple[float, float], stay: float) -> Walker:
        self.stops += [(self.now + 8.0, self.stops[-1][1]), (self.now + 8.1, base)]
        self.stops.append((self.now + stay, base))
        return self

    def at(self, seconds: np.ndarray) -> np.ndarray:
        t = [s for s, _ in self.stops]
        return np.stack([np.interp(seconds, t, [p[k] for _, p in self.stops]) for k in (0, 1)], 1)


def clear_jungle(side: str, start_top: bool, until: float, rng: np.random.Generator) -> tuple[Walker, list[tuple]]:
    """Full clears, one after the other: the camps come back, so the jungler swings from half to half."""
    camps = list(rift.CAMPS[side].values())
    top, bot = [camps[0], camps[1], camps[2]], [camps[4], camps[5], camps[3]]
    order = [*top, bot[2], bot[0], bot[1]] if start_top else [*bot, top[2], top[0], top[1]]
    finish = "bot" if start_top else "top"
    walker, scuttles = Walker(BASES[side], 33 + rng.uniform(0, 3)), []
    walker.go(order[0], 0)
    walker.stops[-1] = (max(walker.now, 66.0), order[0])
    while walker.now < until:
        begun = walker.now
        for camp in order:
            walker.go(camp, AT_CAMP + rng.normal(0, 2))
        walker.go(SCUTTLES[finish], 9)
        scuttles.append((walker.now, finish))
        if rng.random() < 0.45:  # a visit to a lane on the way home
            lane = LANES[rng.choice(["mid", finish])]
            walker.go((lane[0] + rng.normal(0, 300), lane[1] + rng.normal(0, 300)), 8)
        walker.recall(BASES[side], 6)
        wait = begun + RESPAWN - walker.now - 20
        if wait > 0:
            walker.stops.append((walker.now + wait, BASES[side]))
        if rng.random() < 0.15:  # now and then somebody changes direction
            order, finish = order[::-1], "top" if finish == "bot" else "bot"
    return walker, scuttles


# --- a game -----------------------------------------------------------------------------------------------------------
TRACKED = 1260  #: positions are written for the first 21 minutes, every two seconds
GOLD = {"top": 6.2, "jng": 5.6, "mid": 6.4, "bot": 6.8, "sup": 3.9}  #: a second
FARM = {"top": (8, 240), "jng": (170, 18), "mid": (8, 240), "bot": (8, 240), "sup": (8, 38)}  #: monsters, minions


@dataclass
class MadeUpGame:
    """One game: the truth is decided first, then turned into positions and events."""

    id: str
    sides: dict[str, Team]
    facts: dict[str, dict[str, bool]]
    ahead: float  #: how much stronger blue is today, in log-odds of winning a fight
    seconds: float
    rng: np.random.Generator
    rows: dict[str, list[tuple]]

    def seat(self, side: str, role: str) -> int:
        return ROLES.index(role) + (5 if side == "red" else 0)

    def wins(self, weight: float = 1.0) -> str:
        """Which side gets the next thing both want?"""
        return "blue" if self.rng.random() < 1 / (1 + np.exp(-weight * self.ahead)) else "red"

    def add(self, table: str, second: float, *values) -> None:
        self.rows[table].append((self.id, int(second * 1000), *values))

    def takes(self, second: float, side: str, objective: str) -> None:
        self.add("objectives", second, self.seat(side, "jng"), self.sides[side].id, objective)

    def positions(self) -> None:
        rng, grid = self.rng, np.arange(0, TRACKED, 2.0)
        spread = 3200 if rng.random() < 0.5 else 1500  # do the five stay together after 14:00?
        side_lane = LANES["top" if rng.random() < 0.5 else "bot"]  # where the mid laner goes then
        walks = []
        for side in self.sides:
            for role in ROLES:
                walker = self._jungler(side) if role == "jng" else self._laner(side, role)
                walker.stops = [stop for stop in walker.stops if stop[0] < 850]
                for t in np.arange(870.0, TRACKED, 45):
                    anywhere = tuple(np.clip(7400 + rng.normal(0, spread, 2), 300, 14500))
                    walker.stops.append((t, side_lane if role == "mid" else anywhere))
                walks.append(walker.at(grid) + rng.normal(0, 60, (len(grid), 2)))
        xy = np.clip(np.concatenate(walks, 1), 0, 14_800).astype(int)
        lead = {"blue": 1 + 0.03 * self.ahead, "red": 1 - 0.03 * self.ahead}
        pace = [GOLD[role] * lead[side] * rng.normal(1, 0.05) for side in self.sides for role in ROLES]
        gold = (500 + np.outer(grid, pace)).astype(int)
        for t, where, earned in zip(grid, xy.tolist(), gold.tolist()):
            self.add("positions", t, where, earned)

    def _jungler(self, side: str) -> Walker:
        walker, scuttles = clear_jungle(side, self.facts[side]["start_top"], 840, self.rng)
        for t, half in scuttles:
            self.takes(t, side, f"slayRiftScuttler{half.title()}")
        return walker

    def _laner(self, side: str, role: str) -> Walker:
        rng, (x, y) = self.rng, LANES[role]
        back = -630 if side == "blue" else 630
        post = (x + back * (role != "top"), y + back * (role != "bot"))
        walker = Walker(BASES[side], 35).go(post, 0)
        roams = {"sup": ("support_roams", (8600, 6200), 25), "mid": ("mid_roams", SCUTTLES["bot"], 30)}
        if role in roams and self.facts[side][roams[role][0]]:
            walker.stops.append((rng.uniform(150, 200), post))
            walker.go(roams[role][1], roams[role][2]).go(post, 0)
        shops = max(walker.now + 5, rng.uniform(190, 330))
        walker.stops.append((shops, post))
        self.add("purchases", shops + 9, self.seat(side, role))
        walker.recall(BASES[side], 6).go(post, 0)
        walker.stops.append((849.0, post))
        return walker

    def events(self) -> None:
        rng, t = self.rng, 130.0
        while (t := t + rng.exponential(95)) < self.seconds:
            killer = self.wins()
            five, others = (0, 5) if killer == "blue" else (5, 0)
            hits, *helpers = rng.permutation(5)[:3]
            self.add(
                "kills", t, five + int(hits), others + int(rng.integers(0, 5)), sum(1 << five + int(h) for h in helpers)
            )
        self.add("dragons", 300)
        self.takes(rng.uniform(315, 560), self.wins(), "slayCloudDrake")
        for _ in range(3):
            self.takes(rng.uniform(370, 480), self.wins(0.5), "slayVoidGrub")
        self.takes(rng.uniform(860, 1000), self.wins(), "slayRiftHerald")
        if self.seconds > 1500:
            self.takes(rng.uniform(1250, 1480), self.wins(1.5), "slayBaron")
        for t in np.sort(rng.uniform(660, self.seconds, 6)):
            side, lane = self.wins(1.2), rng.choice(["top", "mid", "bot"], p=[0.4, 0.2, 0.4])
            self.add("turrets", t, self.sides[side].id, f"{'red' if side == 'blue' else 'blue'}-turret-{lane}-1")


class MadeUpSeason:
    """Plays the season and keeps the rows ``extract`` would have kept."""

    def __init__(self, rounds: int, seed: int):
        self.rng = np.random.default_rng(seed)
        self.drafter = Drafter(self.rng)
        self.rows: dict[str, list[tuple]] = {name: [] for name in extract.SCHEMA}
        self.calendar: list[dict] = []
        self.truth: list[dict] = []  #: what was decided for each side of each game
        for n in range(rounds):
            if n % PATCH_EVERY == 0:
                self.drafter.patch()
            for k, (a, b) in enumerate(self._pairs(n)):
                games = 5 if n == rounds - 1 else 3
                self._series(f"h{n:02d}{k}", OPENING_DAY + 5 * n + k // 2, TEAMS[a], TEAMS[b], games)

    @staticmethod
    def _pairs(n: int) -> list[tuple[int, int]]:
        """A round in which everybody plays. After seven rounds everybody has met everybody."""
        others = list(range(1, len(TEAMS)))
        shift = n % len(others)
        wheel = [0, *others[shift:], *others[:shift]]
        return [(wheel[i], wheel[-1 - i]) for i in range(len(wheel) // 2)]

    def _series(self, series: str, on: int, a: Team, b: Team, best_of: int) -> None:
        started = on * 86_400_000 + 18 * 3_600_000
        score, burned = {a.name: 0, b.name: 0}, set()
        self.drafter.prepare((a, b))
        while max(score.values()) <= best_of // 2:
            number = sum(score.values()) + 1
            blue, red = (a, b) if self.rng.random() < 0.5 else (b, a)
            game = MadeUpGame(
                id=f"{series}g{number}",
                sides={"blue": blue, "red": red},
                facts={
                    side: {habit: bool(self.rng.random() < team.chance(habit)) for habit in LEAGUE}
                    for side, team in (("blue", blue), ("red", red))
                },
                ahead=blue.strength - red.strength + self.rng.normal(0, 0.8),
                seconds=float(np.clip(self.rng.normal(1990, 320), 1380, 3200)),
                rng=self.rng,
                rows=self.rows,
            )
            begin = started + number * 3_600_000
            picks = self._draft(game, number, begin, burned)
            game.positions()
            game.events()
            winner = game.sides[game.wins(1.5)]
            score[winner.name] += 1
            teams = (blue.id, red.id, blue.name, red.name, winner.id)
            length = int(game.seconds * 1000)
            self.rows["games"].append((series, 1, game.id, "30.1", f"best-of-{best_of}", True, begin, length, *teams))
            for side, team in game.sides.items():
                self.truth.append({"game_id": game.id, "team": team.id, **game.facts[side]})
                for role, name in zip(ROLES, team.players):
                    who = (series, game.id, game.seat(side, role), f"{team.id}-{role}", team.id, name)
                    self.rows["roster"].append((*who, picks[side][role], 12_000, *FARM[role]))
        when = dt.datetime.fromtimestamp(started / 1000, dt.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
        self.calendar.append(
            {"series_id": series, "event": f"{NAME} - Season", "stage": "", "scheduled_start": when, "file": ""}
        )

    def _draft(self, game: MadeUpGame, number: int, begin: int, burned: set[str]) -> dict[str, dict[str, str]]:
        """Play the draft, burn the picks for the rest of the series and return them by side and role."""
        order = ("blue", "red") if self.rng.random() < 0.5 else ("red", "blue")
        slow = tuple(game.facts[side]["slow"] for side in order)
        actions = self.drafter.play(tuple(game.sides[side] for side in order), number, burned, slow)
        at, picks = begin - 600_000, {"blue": {}, "red": {}}
        for turn, act, t, champion, took in actions:
            at += int(took * 1000)
            self.rows["draft"].append((game.id, turn, act, game.sides[order[t]].id, champion, at))
            if act == "pick":
                picks[order[t]][ROLE_OF[champion]] = champion
                burned.add(champion)
        return picks


def write(ws: Workspace, rounds: int = 26, seed: int = 8) -> MadeUpSeason:
    """Fill the folders of a workspace with the tables and the calendar the later steps read."""
    season = MadeUpSeason(rounds, seed)
    extract.write(ws.cache, 0, season.rows)
    calendar = ws.data / "lol" / "series.csv"
    calendar.parent.mkdir(parents=True, exist_ok=True)
    with open(calendar, "w", newline="", encoding="utf-8") as file:
        table = csv.DictWriter(file, fieldnames=list(season.calendar[0]))
        table.writeheader()
        table.writerows(season.calendar)
    return season
