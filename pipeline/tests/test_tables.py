import numpy as np
import polars as pl

from firstclear import tables
from firstclear.config import ROLES


def test_walks_are_filled_in_and_teleports_are_not():
    t = np.array([0.0, 2.0, 4.0])
    xy = np.zeros((3, 10, 2))
    xy[:, 0, 0] = [0, 600, 1200]  # walks
    xy[:, 1, 0] = [0, 0, 9000]  # recalls
    filled, gold = tables.resample(t, xy, np.tile([[0.0], [100.0], [200.0]], 10))
    assert filled[:, 0, 0].tolist() == [0, 300, 600, 900, 1200]
    assert filled[:, 1, 0].tolist() == [0, 0, 0, 0, 9000]
    assert gold[:, 0].tolist() == [0, 50, 100, 150, 200]


def test_roles_are_read_off_farm_and_lanes():
    lanes = np.array([[0.1, 0.8, 0.0], [0.0, 0.1, 0.9], [0.9, 0.0, 0.0], [0.2, 0.2, 0.2], [0.0, 0.1, 0.8]])
    monsters, minions = np.array([8.0, 4, 6, 170, 0]), np.array([230.0, 250, 240, 12, 30])
    assert tables.guess_roles(lanes, monsters, minions) == ["mid", "bot", "top", "jng", "sup"]


def test_every_team_has_five_roles(ws):
    roles = tables.roster(ws).group_by("game_id", "team_id").agg(pl.col("role").cast(pl.Utf8).sort())["role"]
    assert all(sorted(five) == sorted(ROLES) for five in roles.to_list())


def test_the_day_belongs_to_the_series(ws):
    """Game 4 after midnight must not learn from games 1 to 3."""
    assert tables.games(ws).group_by("series_id").agg(pl.col("day").n_unique())["day"].max() == 1
