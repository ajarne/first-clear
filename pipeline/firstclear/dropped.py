"""Ideas that sounded right and did not survive. They are part of the pipeline, so new data can change the verdict."""

from __future__ import annotations

import collections

import numpy as np
import polars as pl
from scipy.optimize import minimize
from scipy.special import expit

from . import habits, picks, tables
from .config import STANDS_OUT, Season, Workspace
from .history import HOME
from .scores import interval

DRAWS = 400


def ideas(ws: Workspace) -> dict:
    return {
        "win_rates": win_rates(ws),
        "own_fearless_shift": own_fearless_shift(ws),
        "side_and_first_pick": side_and_first_pick(ws),
        "comfort": comfort(ws),
        "time_to_lock": time_to_lock(ws),
    }


# --- win rates --------------------------------------------------------------------------------------------------------
#: Games before a win rate counts as a line, and games of the team before its own win rate is known.
ENOUGH_WITH, ENOUGH_WITHOUT, KNOWN_TEAM = 6, 8, 15


def win_rates(ws: Workspace) -> dict:
    """ "They win 80% with it", "they win less when we ban it": do such splits show up again in the next series?

    A line stands out when the win rate is 15 points or more from the team's own.
    """
    games, roster = tables.games(ws), tables.roster(ws)
    first_scored = min(season.learn_from for season in (ws.season, ws.before) if season) + 30
    history = collections.defaultdict(list)  # team -> (day, game, won) in order of time
    for row in games.iter_rows(named=True):
        for side in ("blue", "red"):
            history[row[side]].append((row["day"], row["game_id"], row["winner"] == row[side]))
    info = {row["game_id"]: row for row in games.iter_rows(named=True)}
    by_player, by_team = collections.defaultdict(list), collections.defaultdict(list)
    ordered = roster.join(games.select("game_id", "started"), on="game_id").sort("started", "side", "role")
    for game, player, team, champion in ordered.select("game_id", "player_id", "team_id", "champion").iter_rows():
        entry = (info[game]["day"], game, info[game]["winner"] == team, team)
        by_player[player, champion].append(entry)
        by_team[team, champion].append(entry)
    by_side = collections.defaultdict(list)
    for team, played in history.items():
        for day, game, won in played:
            by_side[team, "blue" if info[game]["blue"] == team else "red"].append((day, game, won, team))

    def test(groups: dict, enough: int) -> dict:
        claims, landed, series = [], [], []
        for entries in groups.values():
            for day, game, won, team in entries:
                before = [w for d, _, w, _ in entries if d < day]
                overall = [w for d, _, w in history[team] if d < day]
                if day < first_scored or len(before) < enough or len(overall) < KNOWN_TEAM:
                    continue
                distance = np.mean(before) - np.mean(overall)
                if abs(distance) >= STANDS_OUT:
                    claims.append(abs(distance))
                    landed.append(np.sign(distance) * (won - np.mean(overall)))
                    series.append(info[game]["series_id"])
        return _summary(claims, landed, series) | {"games": enough}

    return {
        "player_on_champion": test(by_player, ENOUGH_WITH),
        "team_with_champion": test(by_team, ENOUGH_WITH),
        "team_on_side": test(by_side, ENOUGH_WITHOUT),
        "champion_banned": _when_banned(ws, history, info, first_scored),
    }


def _when_banned(ws: Workspace, history: dict, info: dict, first_scored: int) -> dict:
    bans = collections.defaultdict(set)
    for game, champion in tables.draft(ws).filter(pl.col("act") == "ban").select("game_id", "champion").iter_rows():
        bans[game].add(champion)
    claims, landed, series = [], [], []
    for played in history.values():
        often = collections.Counter(champion for _, game, _ in played for champion in bans[game] if champion)
        for champion in (c for c, n in often.items() if n >= ENOUGH_WITHOUT):
            for day, game, won in played:
                if day < first_scored or champion not in bans[game]:
                    continue
                with_ban = [w for d, g, w in played if d < day and champion in bans[g]]
                without = [w for d, g, w in played if d < day and champion not in bans[g]]
                if min(len(with_ban), len(without)) < ENOUGH_WITHOUT:
                    continue
                gap, overall = np.mean(with_ban) - np.mean(without), np.mean(with_ban + without)
                if abs(gap) >= STANDS_OUT:
                    claims.append(abs(np.mean(with_ban) - overall))
                    landed.append(np.sign(gap) * (won - overall))
                    series.append(info[game]["series_id"])
    return _summary(claims, landed, series) | {"games": ENOUGH_WITHOUT}


def _summary(claims: list[float], landed: list[float], series: list[str]) -> dict:
    if len(claims) < 20:
        return {"lines": len(claims)}
    return {
        "lines": len(claims),
        "claimed": round(float(np.mean(claims)), 4),
        "delivered": round(float(np.mean(landed)), 4),
        "range": interval(np.array(landed, float), np.array(series), 800),
    }


# --- one team's own Fearless shift ------------------------------------------------------------------------------------
SHIFTS = [*(f"d_{role}_first3" for role in ("top", "jng", "mid", "bot", "sup")), "d_sup_last", "d_mid_last", "d_flex3"]


def own_fearless_shift(ws: Workspace) -> dict:
    """Every team drafts differently in games 3 to 5. Does one team do it in its own way, again and again?"""
    claims, landed, series = [], [], []
    for season in (s for s in (ws.season, ws.before) if s):
        for found in _shift_lines(ws, season):
            claims.append(found[0])
            landed.append(found[1])
            series.append(found[2])
    return _summary(claims, landed, series)


def _shift_lines(ws: Workspace, season: Season):
    table = habits.load(ws, season).sort("started", "game_id", "side")
    day, team, league, series = (table[c].to_numpy() for c in ("day", "team", "league", "series_id"))
    number, first_pick = np.minimum(table["number"].to_numpy(), 4), table["first_pick"].fill_null(False).to_numpy()
    for habit in SHIFTS:
        y = table[habit].cast(pl.Float64).to_numpy()
        apart = np.full(len(y), np.nan)  # from the league in the same game of a series, with the same pick order
        for i in np.flatnonzero(np.isfinite(y)):
            alike = np.isfinite(y) & (day < day[i]) & (number == number[i]) & (first_pick == first_pick[i])
            if alike.sum() >= 15:
                weight = np.exp(-(day[i] - day[alike]) / 45.0) * np.where(league[alike] == league[i], HOME, 1.0)
                apart[i] = y[i] - (weight @ y[alike] + 1) / (weight.sum() + 2)
        late = np.isfinite(apart) & (number >= 3)
        for i in np.flatnonzero(late):
            own = late & (team == team[i]) & (day < day[i])
            if own.sum() >= 5 and abs(usual := apart[own].mean()) >= STANDS_OUT:
                yield abs(usual), np.sign(usual) * apart[i], series[i]


# --- side and first pick ----------------------------------------------------------------------------------------------
def side_and_first_pick(ws: Workspace) -> dict:
    """Since 2026 side and pick order are separate choices. What is each worth against an equal team?"""
    games = tables.games(ws).filter((pl.col("season") == ws.season.year) & pl.col("first_pick").is_not_null())
    teams = sorted({*games["blue"], *games["red"]})
    blue, red = (games[side].replace_strict({t: i for i, t in enumerate(teams)}).to_numpy() for side in ("blue", "red"))
    won = (games["winner"] == games["blue"]).to_numpy().astype(float)
    first = np.where((games["first_pick"] == games["blue"]).to_numpy(), 0.5, -0.5)
    strength = np.zeros((len(games), len(teams)))
    strength[np.arange(len(games)), blue], strength[np.arange(len(games)), red] = 1, -1
    design = np.column_stack([np.ones(len(games)), first, strength])
    ridge = np.r_[0, 0, np.full(len(teams), 1 / 0.6**2)]  # teams differ, but not without limit
    best = logistic(design, won, ridge)
    drawn = np.array([logistic(design[i], won[i], ridge)[:2] for i in _resample(games["series_id"].to_numpy())])
    return {
        "games": len(games),
        "blue_wins": {"mean": _r(expit(best[0])), "range": _range(expit(drawn[:, 0]))},
        "first_pick_adds": {
            "mean": _r(expit(best[1] / 2) - 0.5),
            "range": _range(expit(drawn[:, 1] / 2) - 0.5),
        },
    }


# --- comfort ----------------------------------------------------------------------------------------------------------
def comfort(ws: Workspace) -> dict:
    """Do games on a champion win games? Compared with and without holding team strength and experience equal."""
    games, roster = tables.games(ws), tables.roster(ws)
    fives = collections.defaultdict(list)
    for game, side, player, champion in roster.select("game_id", "side", "player_id", "champion").iter_rows():
        fives[game, side].append((player, champion))
    first_scored = games["day"].min() + 75  # the first months only build experience
    elo, played = collections.defaultdict(float), collections.Counter()
    rows, won, series = [], [], []
    for _, today in games.sort("started").group_by("day", maintain_order=True):
        for game in today.iter_rows(named=True):
            gap = elo[game["blue"]] - elo[game["red"]]
            known = [
                [sum(np.log1p(played[key]) for key in keys) for keys in (five, [(p, None) for p, _ in five])]
                for five in (fives[game["game_id"], side] for side in ("blue", "red"))
            ]
            y = game["winner"] == game["blue"]
            if game["day"] >= first_scored:
                rows.append((1.0, gap, known[0][0] - known[1][0], known[0][1] - known[1][1]))
                won.append(y)
                series.append(game["series_id"])
            change = 24 / 400 * (y - 1 / (1 + 10**-gap))
            elo[game["blue"]] += change
            elo[game["red"]] -= change
        for game in today["game_id"]:
            for side in ("blue", "red"):
                for player, champion in fives[game, side]:
                    played[player, champion] += 1
                    played[player, None] += 1
    design, won, series = np.array(rows), np.array(won, float), np.array(series)
    spread = design[:, 2].std()
    result = {"games": len(won)}
    for name, columns in (("strength_equal", [0, 1, 2]), ("strength_and_experience_equal", [0, 1, 2, 3])):
        x = design[:, columns]
        drawn = np.array([logistic(x[i], won[i])[2] for i in _resample(series)])
        points = expit(np.r_[logistic(x, won)[2], drawn] * spread) - 0.5
        result[name] = {"mean": _r(points[0]), "range": _range(points[1:])}
    return result


# --- time to lock -----------------------------------------------------------------------------------------------------
def time_to_lock(ws: Workspace) -> dict:
    """Do players hesitate on champions they have never played on stage?"""
    took = (pl.col("at") - pl.col("at").shift(1)).over("game_id") / 1000
    draft = tables.draft(ws).with_columns(took=took).filter(pl.col("took").is_not_null())
    minutes_only = (pl.col("took") % 60 == 0).mean().over("game_id") >= 0.3  # some feeds have no seconds
    draft = draft.filter(~minutes_only & (pl.col("act") == "pick"))
    history = picks.PickHistory.of(ws)
    earlier = {}
    days = collections.defaultdict(list)
    for player, champion, day in zip(history.player, history.choice, history.day):
        days[player, champion].append(day)
    games = tables.games(ws)["game_id"].to_list()
    started = {game: i for i, game in enumerate(tables.games(ws).sort("started")["game_id"])}
    for i in range(len(history.player)):
        key = history.player[i], history.choice[i]
        earlier[history.game[i], history.team[i], history.choice[i]] = sum(d < history.day[i] for d in days[key])
    new, known = [], []
    for game, team, champion, seconds in draft.select("game_id", "team_id", "champion", "took").iter_rows():
        if game in started and champion in history.index:
            count = earlier.get((started[game], team, history.index[champion]))
            if count == 0:
                new.append(seconds)
            elif count is not None and count >= 10:
                known.append(seconds)
    return {
        "picks": len(draft.filter(pl.col("game_id").is_in(games))),
        "new": {"seconds": round(float(np.mean(new)), 1), "picks": len(new)},
        "ten_or_more_games": {"seconds": round(float(np.mean(known)), 1), "picks": len(known)},
    }


# --- helpers ----------------------------------------------------------------------------------------------------------
def logistic(x: np.ndarray, y: np.ndarray, ridge: np.ndarray | float = 0.0) -> np.ndarray:
    def loss(w):
        score = x @ w
        return (np.logaddexp(0, score) - y * score).sum() + (ridge * w * w).sum() / 2, x.T @ (
            expit(score) - y
        ) + ridge * w

    return minimize(loss, np.zeros(x.shape[1]), jac=True, method="L-BFGS-B").x


def _resample(series: np.ndarray):
    """Rows of DRAWS samples in which whole series are drawn with replacement."""
    names, which = np.unique(series, return_inverse=True)
    rows = [np.flatnonzero(which == k) for k in range(len(names))]
    rng = np.random.default_rng(0)
    for _ in range(DRAWS):
        yield np.concatenate([rows[k] for k in rng.integers(0, len(names), len(names))])


def _r(value: float) -> float:
    return round(float(value), 4)


def _range(values: np.ndarray) -> list[float]:
    return [_r(v) for v in np.percentile(values, [2.5, 97.5])]
