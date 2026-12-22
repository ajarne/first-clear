"""The draft, move by move: who takes what next, and what will still be there when it is our turn again.

* **Next pick.** Three things make the weight of a role and a champion: how readily teams fill that role at this point,
  what the player usually takes (picks.py), and how readily the champion goes at this point, whoever plays it.
* **Second bans.** They are aimed at the roles the other team still has open, so they follow from what the players of
  those roles are likely to take, and from what is banned at that point these weeks.
* **Can it wait?** The chance that the other team takes or bans a champion before our next pick: one minus the chance
  that every one of its moves in between is something else.

Counts come from earlier days and fade within weeks, because the game changes with every patch. The weights were fitted
on the season before, so the season on the Record page had no say in them. The browser does the same arithmetic
(web/js/model/moves.js).
"""

from __future__ import annotations

import collections
import itertools
import json
from dataclasses import dataclass
from functools import cached_property

import numpy as np
from scipy.optimize import minimize

from . import picks, tables
from .config import RECORD, ROLES, Workspace
from .engine import log_loss
from .scores import mean

#: Whose turn it is. 0 is the team that picks first.
ORDER = tuple(
    [("ban", team) for team in (0, 1, 0, 1, 0, 1)]
    + [("pick", team) for team in (0, 1, 1, 0, 0, 1)]
    + [("ban", team) for team in (1, 0, 1, 0)]
    + [("pick", team) for team in (1, 0, 0, 1)]
)
SECOND_BANS = 12  #: from this turn on
#: The ten picks in seven groups. Two picks in a row are one decision.
STAGE = np.array([0, 1, 1, 2, 2, 3, 4, 5, 5, 6])
#: Days after which a pick counts a third: for the order of the roles, and for champions.
ROLE_MEMORY, MEMORY = 60, 20
NAMES = 5
BANDS = (0, 0.05, 0.15, 0.3, 1.01)


@dataclass(frozen=True)
class Weights:
    """How much each part counts, for the first six picks, the last four, and the second bans."""

    first: tuple[float, float, float]
    second: tuple[float, float, float]
    ban: tuple[float, float]


@dataclass(frozen=True)
class Tables:
    """What is known on the morning of a day."""

    role: np.ndarray  #: [pick, later game of the series, role]: how readily a role is filled while it is open
    early: np.ndarray  #: [stage, champion]: how readily a champion is picked at this point while it is open
    ban: np.ndarray  #: [champion]: the same for second bans
    lately: np.ndarray  #: [champion]: picks while it was open, at any point


@dataclass(frozen=True)
class Position:
    """A moment of a draft."""

    day: int
    league: str
    number: int  #: which game of the series
    turn: int  #: 0 to 19
    players: tuple[dict[str, str], dict[str, str]]  #: by role, the team with the first pick comes first
    roles: tuple[tuple[str, ...], tuple[str, ...]]  #: still open
    shut: np.ndarray  #: [champion]: gone, for whatever reason

    @property
    def pick(self) -> int:
        """How many picks there were."""
        return sum(act == "pick" for act, _ in ORDER[: self.turn])


@dataclass(frozen=True)
class Move:
    series: str
    position: Position
    act: str
    team: int
    champion: int
    role: str | None


def in_between(turn: int, team: int) -> list[int]:
    """The turns until the team picks again after the other team had a say. Empty if it does not."""
    for later in range(turn + 1, len(ORDER)):
        between = range(turn, later)
        if ORDER[later] == ("pick", team) and any(ORDER[t][1] != team for t in between):
            return list(between)
    return []


class Moves:
    """Every complete draft, and what it teaches about the next one."""

    def __init__(self, ws: Workspace, history: picks.PickHistory, settings: picks.PickSettings):
        self.history, self.settings = history, settings
        self.games = tables.games(ws).sort("started")
        self.drafts = list(self._read(ws))
        self._tables: dict[int, Tables] = {}
        self._tastes: dict[tuple, np.ndarray] = {}

    def _read(self, ws: Workspace):
        """One list of moves for every draft with all twenty turns in the usual order."""
        history, size = self.history, len(self.history.champions)
        roster, actions = collections.defaultdict(dict), collections.defaultdict(list)
        for game, team, role, player, champion in (
            tables.roster(ws).select("game_id", "team_id", "role", "player_id", "champion").iter_rows()
        ):
            roster[game, team][role] = (player, champion)
        draft = tables.draft(ws).sort("game_id", "turn")
        for game, act, team, champion in draft.select("game_id", "act", "team_id", "champion").iter_rows():
            actions[game].append((act, team, champion))
        for row, game in enumerate(self.games.iter_rows(named=True)):
            moves, first = actions[game["game_id"]], game["first_pick"]
            if [(act, int(team != first)) for act, team, _ in moves] != list(ORDER):
                continue
            teams = (first, game["red"] if first == game["blue"] else game["blue"])
            fives = [roster[game["game_id"], team] for team in teams]
            role_of = [{champion: role for role, (_, champion) in five.items()} for five in fives]
            players = tuple({role: player for role, (player, _) in five.items()} for five in fives)
            shut, roles, found = history.gone[row].copy(), [list(ROLES), list(ROLES)], []
            for turn, (act, _, name) in enumerate(moves):
                team, champion = ORDER[turn][1], history.index.get(name) if name else None
                role = role_of[team].get(name) if act == "pick" else None
                at = Position(
                    game["day"], game["league"], game["number"], turn, players, tuple(map(tuple, roles)), shut.copy()
                )
                if act == "pick" and role not in roles[team]:
                    break
                found.append(Move(game["series_id"], at, act, team, -1 if champion is None else champion, role))
                if champion is not None:
                    shut[champion] = True
                if act == "pick":
                    roles[team].remove(role)
            else:
                assert len(shut) == size
                yield found

    # --- counting -----------------------------------------------------------------------------------------------------
    @cached_property
    def _rows(self) -> dict[str, np.ndarray]:
        moves = [m for draft in self.drafts for m in draft if m.champion >= 0]
        taken = [m for m in moves if m.act == "pick"]
        second = [m for m in moves if m.act == "ban" and m.position.turn >= SECOND_BANS]
        return {
            "day": np.array([m.position.day for m in taken]),
            "pick": np.array([m.position.pick for m in taken]),
            "late": np.array([int(m.position.number > 1) for m in taken]),
            "role": np.array([ROLES.index(m.role) for m in taken]),
            "roles": np.array([[r in m.position.roles[m.team] for r in ROLES] for m in taken]),
            "choice": np.array([m.champion for m in taken]),
            "open": np.array([~m.position.shut for m in taken]),
            "ban_day": np.array([m.position.day for m in second]),
            "ban_choice": np.array([m.champion for m in second]),
            "ban_open": np.array([~m.position.shut for m in second]),
        }

    def on(self, day: int) -> Tables:
        if day not in self._tables:
            self._tables[day] = self._count(day)
        return self._tables[day]

    def _count(self, day: int) -> Tables:
        rows, size = self._rows, len(self.history.champions)
        past = rows["day"] < day
        pick, late, role, choice = (rows[name][past] for name in ("pick", "late", "role", "choice"))
        weight = np.exp(-(day - rows["day"][past]) / ROLE_MEMORY)
        filled, could = np.zeros((10, 2, 5)), np.zeros((10, 2, 5))
        np.add.at(filled, (pick, late, role), weight)
        np.add.at(could, (pick, late), weight[:, None] * rows["roles"][past])
        both = (filled.sum(1) + 1) / (could.sum(1) + 5)  # first and later games together, for company
        readily = (filled + 8 * both[:, None]) / (could + 8)

        weight = np.exp(-(day - rows["day"][past]) / MEMORY)
        taken, was_open = np.zeros((7, size)), np.zeros((7, size))
        np.add.at(taken, (STAGE[pick], choice), weight)
        for stage in range(7):
            here = STAGE[pick] == stage
            was_open[stage] = weight[here] @ rows["open"][past][here]
        lately = (taken.sum(0) + 0.05) / (was_open.sum(0) + 4)
        early = (taken + 6 * lately) / (was_open + 6)

        past = rows["ban_day"] < day
        weight = np.exp(-(day - rows["ban_day"][past]) / MEMORY)
        banned = np.bincount(rows["ban_choice"][past], weights=weight, minlength=size)
        ban = (banned + 0.02) / (weight @ rows["ban_open"][past] + 4)
        return Tables(readily, early, ban, lately)

    # --- forecasts ----------------------------------------------------------------------------------------------------
    def taste(self, at: Position, team: int, role: str) -> np.ndarray:
        """[champion]: what the player of a role takes, given what is open."""
        key = (at.players[team][role], role, at.league, at.day)
        if key not in self._tastes:
            self._tastes[key] = self.history.rates(*key, self.settings)
        chance = np.where(at.shut, 0, self._tastes[key])
        return chance / chance.sum()

    def pick_parts(self, at: Position, team: int, pick: int) -> np.ndarray:
        """[role, champion, part]: the logarithms that ``Weights`` weighs. Closed roles are not in it."""
        table, roles = self.on(at.day), at.roles[team]
        readily = table.role[pick, int(at.number > 1), [ROLES.index(r) for r in roles]]
        early = np.log(table.early[STAGE[pick]] + 1e-4)
        parts = np.zeros((len(roles), len(at.shut), 3))
        for i, role in enumerate(roles):
            parts[i, :, 0] = np.log(readily[i] / readily.sum() + 1e-6)
            parts[i, :, 1] = np.log(self.taste(at, team, role) + 1e-6)
            parts[i, :, 2] = early
        return parts

    def ban_parts(self, at: Position, team: int) -> np.ndarray:
        """[champion, part] for a second ban of ``team``."""
        other, nobody = 1 - team, np.ones(len(at.shut))
        for role in at.roles[other]:
            nobody *= 1 - self.taste(at, other, role)
        return np.stack([np.log(1 - nobody + 0.003), np.log(self.on(at.day).ban + 1e-4)], 1)

    def next_pick(self, at: Position, team: int, weights: Weights, pick: int | None = None) -> np.ndarray:
        """[role, champion]: the chance of every possible next pick of a team, adds up to 1."""
        pick = at.pick if pick is None else pick
        score = self.pick_parts(at, team, pick) @ np.array(weights.first if pick < 6 else weights.second)
        return _share(np.where(at.shut, -np.inf, score))

    def next_ban(self, at: Position, team: int, weights: Weights) -> np.ndarray:
        return _share(np.where(at.shut, -np.inf, self.ban_parts(at, team) @ np.array(weights.ban)))

    def gone(self, at: Position, team: int, weights: Weights) -> np.ndarray:
        """[champion]: the chance that the other team takes or bans it before ``team`` picks again."""
        stays, pick = np.ones(len(at.shut)), at.pick
        for turn in in_between(at.turn, team):
            act, whose = ORDER[turn]
            if whose != team:
                if act == "pick":
                    stays *= 1 - self.next_pick(at, whose, weights, pick).sum(0)
                else:
                    stays *= 1 - self.next_ban(at, whose, weights)
            pick += act == "pick"
        return 1 - stays

    # --- learning -----------------------------------------------------------------------------------------------------
    def between(self, start: int, end: int) -> list[Move]:
        """Moves with a champion on days from ``start`` up to, but not including, ``end``."""
        return [m for d in self.drafts for m in d if start <= m.position.day < end and m.champion >= 0]

    def learn(self, moves: list[Move]) -> Weights:
        taken = [m for m in moves if m.act == "pick"]
        second = [m for m in moves if m.act == "ban" and m.position.turn >= SECOND_BANS]
        found = []
        for half in ((m for m in taken if m.position.pick < 6), (m for m in taken if m.position.pick >= 6)):
            rows = [(self.pick_parts(m.position, m.team, m.position.pick), m) for m in half]
            found.append(_fit([(p, m.position.shut, m.champion) for p, m in rows]))
        bans = _fit([(self.ban_parts(m.position, m.team)[None], m.position.shut, m.champion) for m in second])
        return Weights(*found, bans)


def _share(score: np.ndarray) -> np.ndarray:
    weight = np.exp(score - score.max())
    return weight / weight.sum()


def _fit(rows: list[tuple[np.ndarray, np.ndarray, int]]) -> tuple[float, ...]:
    """The weights under which the real choices were likeliest. The role of a pick is not known beforehand, so the
    chance of a champion is a sum over the open roles."""

    def loss(weights: np.ndarray) -> tuple[float, np.ndarray]:
        total, slope = 0.0, np.zeros(len(weights))
        for parts, shut, choice in rows:
            chance = _share(np.where(shut, -np.inf, parts @ weights))
            real = chance[:, choice]
            total -= np.log(real.sum() + 1e-12)
            slope += np.einsum("rc,rck->k", chance, parts) - real @ parts[:, choice] / (real.sum() + 1e-12)
        return total / len(rows), slope / len(rows)

    start = np.full(rows[0][0].shape[-1], 0.5)
    return tuple(round(float(w), 3) for w in minimize(loss, start, jac=True, method="L-BFGS-B").x)


# --- score ------------------------------------------------------------------------------------------------------------
def weights_for(ws: Workspace, moves: Moves) -> Weights:
    """Learned on the season before. The made-up league has none and uses the weights of the real one."""
    if ws.before:
        return moves.learn(moves.between(ws.before.combine_from, ws.before.refits[-1]))
    return Weights(**{name: tuple(value) for name, value in json.loads(RECORD.read_text())["moves"]["weights"].items()})


def record(ws: Workspace, history: picks.PickHistory, settings: picks.PickSettings) -> dict:
    moves = Moves(ws, history, settings)
    weights = weights_for(ws, moves)
    scored = moves.between(ws.season.scored_from, ws.season.refits[-1])
    found = {}
    for league in ("all", *sorted({m.position.league for m in scored})):
        rows = [m for m in scored if league in ("all", m.position.league)]
        found[league] = {
            "next": _five_names(moves, [m for m in rows if m.act == "pick"], weights),
            "second_bans": _five_names(
                moves, [m for m in rows if m.act == "ban" and m.position.turn >= SECOND_BANS], weights
            ),
            "wait": _can_it_wait(moves, [m for m in rows if m.act == "pick"], weights),
        }
    named = {"first": weights.first, "second": weights.second, "ban": weights.ban}
    return {"chosen_on": ws.before.year if ws.before else None, "weights": named, str(ws.season.year): found}


def _five_names(moves: Moves, rows: list[Move], weights: Weights) -> dict:
    """How often is the real move one of the five likeliest? And one of the five commonest of these weeks?"""
    ours, lately = [], []
    for m in rows:
        if m.act == "pick":
            chance, common = moves.next_pick(m.position, m.team, weights).sum(0), moves.on(m.position.day).lately
        else:
            chance, common = moves.next_ban(m.position, m.team, weights), moves.on(m.position.day).ban
        common = np.where(m.position.shut, 0, common)
        ours.append((chance > chance[m.champion]).sum() < NAMES)
        lately.append((common > common[m.champion]).sum() < NAMES)
    series = np.array([m.series for m in rows])
    ours, lately = np.array(ours, float), np.array(lately, float)
    return {
        "moves": len(rows),
        "ours": mean(ours, series),
        "lately": mean(lately, series),
        "better": mean(ours - lately, series),
    }


def _can_it_wait(moves: Moves, rows: list[Move], weights: Weights) -> dict:
    """At every pick: the five likeliest champions of each open role that the team did not take. Were they gone later?

    ``turn_alone`` is the loss of somebody who knows how often champions go at each turn, but not which.
    """
    drafts = collections.defaultdict(dict)
    for m in rows:
        drafts[m.series, m.position.number][m.position.turn] = m
    every = {(d[0].series, d[0].position.number): d for d in moves.drafts}
    said, came, turns, series = [], [], [], []
    for key, own in drafts.items():
        for turn, m in own.items():
            between = in_between(turn, m.team)
            if not between:
                continue
            later = [every[key][t] for t in between]
            kept = {x.champion for x in later if x.team == m.team}
            lost = {x.champion for x in later if x.team != m.team}
            asked = {
                int(c)
                for role in m.position.roles[m.team]
                for c in np.argsort(-moves.taste(m.position, m.team, role), kind="stable")[:NAMES]
            }
            chance = moves.gone(m.position, m.team, weights)
            for champion in sorted(asked - kept):
                said.append(chance[champion])
                came.append(champion in lost)
                turns.append(turn)
                series.append(m.series)
    said, came, turns = np.array(said), np.array(came, float), np.array(turns)
    usual = np.zeros(len(said))
    for turn in np.unique(turns):
        usual[turns == turn] = came[turns == turn].mean()
    clip = lambda p: np.clip(p, 0.002, 0.998)  # noqa: E731
    better = log_loss(clip(usual), came) - log_loss(clip(said), came)
    bands = [(low, (said >= low) & (said < high)) for low, high in itertools.pairwise(BANDS)]
    return {
        "checks": len(said),
        "gone": round(float(came.mean()), 4),
        "loss": round(float(log_loss(clip(said), came).mean()), 4),
        "turn_alone": round(float(log_loss(clip(usual), came).mean()), 4),
        "better": mean(better, np.array(series)),
        "bands": [_band(low, said[at], came[at]) for low, at in bands if at.any()],
    }


def _band(low: float, said: np.ndarray, came: np.ndarray) -> dict:
    return {
        "from": low,
        "said": round(float(said.mean()), 4),
        "came": round(float(came.mean()), 4),
        "n": len(said),
    }


# --- for the browser --------------------------------------------------------------------------------------------------
def for_the_app(moves: Moves, day: int) -> dict:
    """The tables of one morning. Champions come in the order of ``champions`` in index.json."""
    table = moves.on(day)
    return {
        "roles": [[[round(float(v), 4) for v in game] for game in pick] for pick in table.role],
        "early": [[round(float(v), 5) for v in champion] for champion in table.early.T],
        "bans": [round(float(v), 5) for v in table.ban],
    }
