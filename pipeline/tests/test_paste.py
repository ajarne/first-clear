import numpy as np
import polars as pl
import pytest

from firstclear import paste


def test_a_sheet_is_worth_most_at_its_peak():
    games = np.arange(1, 100)
    assert games[paste.fresh(games, 21.0).argmax()] == 21


def test_expectation_lies_between_league_and_sheet():
    for games in (1, 5, 20, 60):
        assert 0.3 < paste.expect(0.8 * games, games, 0.3, believe=40, peak=21) < 0.8
    assert paste.expect(0, 0, 0.3, believe=40, peak=21) == pytest.approx(0.3)


def test_learns_which_kinds_can_be_believed():
    """Teams with a real habit in one kind of line, none in the other."""
    rng, n, parts = np.random.default_rng(3), 60_000, []
    for kind, spread in (("habit", 0.25), ("luck", 0.0)):
        truth = np.clip(0.5 + rng.normal(0, spread, n), 0.02, 0.98)
        games = rng.choice([5, 10, 20], n)
        times, y = rng.binomial(games, truth), (rng.random(n) < truth).astype(float)
        parts.append(pl.DataFrame({"kind": [kind] * n, "times": times, "games": games, "rate": [0.5] * n, "y": y}))
    believe = paste.learn(pl.concat(parts))["believe"]
    assert believe["habit"] < 12
    assert believe["luck"] > 4 * believe["habit"]
