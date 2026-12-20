"""From extracted tables to clean ones: games in order, who played which role, where everybody stood each second."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import polars as pl
from scipy.optimize import linear_sum_assignment

from .config import ROLES, Workspace

SECONDS = 1200  #: positions are kept for the first 20 minutes
#: Roles are read off the time from the first camps to the end of the laning phase.
LANING = (100_000, 600_000)


def raw(ws: Workspace, name: str) -> pl.DataFrame:
    return pl.read_parquet(ws.cache / "tables" / name / "*.parquet")


# --- games ------------------------------------------------------------------------------------------------------------
def list_games(ws: Workspace) -> pl.DataFrame:
    """One row per game that was played, in order of time."""
    calendar = pl.read_csv(ws.data / "lol" / "series.csv", infer_schema_length=0).select("series_id", "event", "stage")
    first_pick = (
        raw(ws, "draft")
        .filter(pl.col("act") == "pick")
        .sort("game_id", "turn")
        .group_by("game_id", maintain_order=True)
        .agg(pl.col("team_id").first().alias("first_pick"))
    )
    started = pl.from_epoch(pl.col("started"), time_unit="ms").dt
    return (
        raw(ws, "games")
        .join(calendar, on="series_id", how="left")
        .join(first_pick, on="game_id", how="left")
        .sort("started")
        .with_columns(
            number=pl.col("started").rank("ordinal").over("series_id", "session").cast(pl.Int32),
            league=pl.col("event").str.split(" - ").list.first().str.replace("LTA Cross-Conference", "LTA"),
            season=started.year(),
        )
        .with_columns(day=(pl.col("started").min().over("series_id") // 86_400_000).cast(pl.Int32))
    )


# --- roles ------------------------------------------------------------------------------------------------------------
def lane_of(x: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """In the top, mid or bot lane? A little wider than the zones in rift.py, because laners step out of their lane."""
    base = ((x < 3200) & (y < 3200)) | ((x > 11600) & (y > 11600))
    top = ((x < 2600) & (y > 3200)) | ((y > 12200) & (x < 11600)) | ((x < 4400) & (y > 10600))
    bot = ((y < 2600) & (x > 3200)) | ((x > 12400) & (y < 11600)) | ((x > 10600) & (y < 4400))
    return top & ~base, (np.abs(y - x) < 1250) & ~base, bot & ~base


def time_in_lanes(ws: Workspace) -> dict[str, np.ndarray]:
    """Share of the laning phase each of the ten seats spent in the top, mid and bot lane, by game."""
    early = raw(ws, "positions").filter(pl.col("t").is_between(*LANING, closed="none")).select("game_id", "xy")
    shares = {}
    for (game,), rows in early.group_by("game_id", maintain_order=True):
        xy = rows["xy"].to_numpy().reshape(len(rows), 10, 2).astype(np.float32)
        shares[game] = np.stack([lane.mean(0) for lane in lane_of(xy[..., 0], xy[..., 1])], 1)
    return shares


def guess_roles(lanes: np.ndarray, jungle_monsters: np.ndarray, minions: np.ndarray) -> list[str]:
    """Roles of one team in one game. The feed has no role field.

    The jungler farms the jungle, the support takes the fewest minions, the others are where they stand.
    """
    roles = [""] * 5
    jungler = int(np.argmax(jungle_monsters - 0.5 * minions))
    support = min((i for i in range(5) if i != jungler), key=lambda i: minions[i])
    roles[jungler], roles[support] = "jng", "sup"
    laners = [i for i in range(5) if i not in (jungler, support)]
    for row, lane in zip(*linear_sum_assignment(-lanes[laners])):
        roles[laners[row]] = ("top", "mid", "bot")[lane]
    return roles


def assign_roles(ws: Workspace, games: pl.DataFrame) -> pl.DataFrame:
    """A player's usual role of the season. If two of the five would share one, what was seen in the game decides."""
    lanes = time_in_lanes(ws)
    roster = raw(ws, "roster").join(games.select("game_id", "season", "blue"), on="game_id")
    guesses = []
    for (game, _), five in roster.group_by("game_id", "team_id", maintain_order=True):
        if game in lanes and len(five) == 5:
            seats = five["seat"].to_numpy()
            farm = [five[c].fill_null(0).to_numpy().astype(float) for c in ("jungle_monsters", "minions")]
            roles = guess_roles(lanes[game][seats], *farm)
            guesses += [(game, int(seat), role) for seat, role in zip(seats, roles)]
    guess = pl.DataFrame(guesses, schema={"game_id": pl.Utf8, "seat": pl.Int32, "seen_as": pl.Utf8}, orient="row")
    usual = (
        (seen := roster.join(guess, on=["game_id", "seat"]))
        .group_by("player_id", "season", "seen_as")
        .len()
        .sort(["len", "seen_as"], descending=[True, False])
        .group_by("player_id", "season", maintain_order=True)
        .agg(pl.col("seen_as").first().alias("usual"))
    )
    rows = []
    for (game, _), five in seen.join(usual, on=["player_id", "season"]).group_by("game_id", "team_id"):
        roles = five["usual"].to_list()
        if len(set(roles)) < 5 and five["seen_as"].n_unique() == 5:
            roles = five["seen_as"].to_list()
        rows += [(game, seat, role) for seat, role in zip(five["seat"], roles)]
    final = pl.DataFrame(rows, schema={"game_id": pl.Utf8, "seat": pl.Int32, "role": pl.Utf8}, orient="row")
    side = pl.when(pl.col("team_id") == pl.col("blue")).then(pl.lit("blue")).otherwise(pl.lit("red"))
    return (
        seen.join(final, on=["game_id", "seat"])
        .with_columns(side=side, name=pl.col("name").str.strip_chars())
        .select("series_id", "game_id", "seat", "player_id", "name", "team_id", "side", "role", "champion")
    )


# --- positions --------------------------------------------------------------------------------------------------------
@dataclass
class Tracks:
    """Where everybody stood and how much gold they had earned, once a second."""

    row: dict[str, int]  #: game id to first index
    xy: np.ndarray  #: [game, second, seat, 2], NaN after the end of a game
    gold: np.ndarray  #: [game, second, seat]


def resample(t: np.ndarray, xy: np.ndarray, gold: np.ndarray, seconds: int = SECONDS) -> tuple[np.ndarray, np.ndarray]:
    """Straight lines between samples, except where nobody could walk that far: recalls, deaths and teleports."""
    last_of_moment = np.r_[np.diff(t) > 0, True]
    t, xy, gold = t[last_of_moment], xy[last_of_moment], gold[last_of_moment]
    grid = np.arange(min(seconds, int(t[-1]) + 1), dtype=float)
    left = np.clip(np.searchsorted(t, grid, side="right") - 1, 0, len(t) - 2)
    gap = t[left + 1] - t[left]
    way = np.clip((grid - t[left]) / gap, 0, 1)
    a, b = xy[left], xy[left + 1]
    walked = a + (b - a) * way[:, None, None]
    jumped = np.hypot(*(b - a).transpose(2, 0, 1)) > np.maximum(2500, 900 * gap)[:, None]
    nearest = np.where((way > 0.5)[:, None, None], b, a)
    earned = gold[left] + (gold[left + 1] - gold[left]) * way[:, None]
    return np.where(jumped[..., None], nearest, walked), earned


def build_tracks(ws: Workspace, games: pl.DataFrame) -> None:
    ids = games["game_id"].to_list()
    row = {game: i for i, game in enumerate(ids)}
    xy = np.full((len(ids), SECONDS, 10, 2), np.nan, np.float32)
    gold = np.full((len(ids), SECONDS, 10), np.nan, np.float32)
    for (game,), rows in raw(ws, "positions").sort("game_id", "t").group_by("game_id", maintain_order=True):
        if game in row:
            where = rows["xy"].to_numpy().reshape(len(rows), 10, 2).astype(float)
            a, b = resample(rows["t"].to_numpy() / 1000, where, rows["gold"].to_numpy().astype(float))
            xy[row[game], : len(a)], gold[row[game], : len(b)] = a, b
    np.save(ws.cache / "xy.npy", xy)
    np.save(ws.cache / "gold.npy", gold)


def tracks(ws: Workspace) -> Tracks:
    ids = pl.read_parquet(ws.table("games"), columns=["game_id"])["game_id"].to_list()
    xy, gold = (np.load(ws.cache / f"{name}.npy", mmap_mode="r") for name in ("xy", "gold"))
    return Tracks({game: i for i, game in enumerate(ids)}, xy, gold)


# --- the step ---------------------------------------------------------------------------------------------------------
def build(ws: Workspace) -> None:
    for derived in ws.cache.glob("*.json"):
        derived.unlink()  # settings that were chosen on earlier tables
    games = list_games(ws)
    roster = assign_roles(ws, games)
    complete = roster.group_by("game_id").len().filter(pl.col("len") == 10)["game_id"]
    games = games.filter(pl.col("game_id").is_in(complete.implode()))
    roster = roster.filter(pl.col("game_id").is_in(complete.implode()))
    order = pl.Enum(ROLES)
    games.write_parquet(ws.table("games"))
    roster.with_columns(pl.col("role").cast(order)).sort("game_id", "side", "role").write_parquet(ws.table("roster"))
    raw(ws, "draft").sort("game_id", "turn").write_parquet(ws.table("draft"))
    build_tracks(ws, games)
    print(f"{len(games):,} games, {roster['player_id'].n_unique():,} players")


def games(ws: Workspace) -> pl.DataFrame:
    return pl.read_parquet(ws.table("games"))


def roster(ws: Workspace) -> pl.DataFrame:
    return pl.read_parquet(ws.table("roster"))


def draft(ws: Workspace) -> pl.DataFrame:
    return pl.read_parquet(ws.table("draft"))
