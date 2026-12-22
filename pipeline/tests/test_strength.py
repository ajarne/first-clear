import numpy as np
import polars as pl
import pytest

from firstclear import strength


def test_a_series_is_won_by_the_first_to_win_enough_games():
    assert strength.of_series(0.5, 2) == pytest.approx(0.5)
    assert strength.of_series(0.6, 1) == pytest.approx(0.6)
    # best of three: win two in a row, or one of the first two and the third
    assert strength.of_series(0.6, 2) == pytest.approx(0.6**2 + 2 * 0.6**2 * 0.4)
    assert strength.of_series(0.6, 3) + strength.of_series(0.4, 3) == pytest.approx(1)
    assert [strength.needed(f"best-of-{n}") for n in (1, 3, 5)] == [1, 2, 3]


def season(strengths: dict[str, float], series: int, year: int, rng) -> list[dict]:
    """Series between random teams, each game won with the chance the true strengths give."""
    rows = []
    for number in range(series):
        a, b = rng.choice(sorted(strengths), 2, replace=False)
        won = {a: 0, b: 0}
        while max(won.values()) < 2:
            blue, red = (a, b) if rng.random() < 0.5 else (b, a)
            winner = blue if rng.random() < strength.of_game(strengths[blue], strengths[red]) else red
            won[winner] += 1
            rows.append(
                {
                    "series_id": f"{year}-{number}",
                    "started": year * 10**7 + number * 10 + sum(won.values()),
                    "season": year,
                    "league": "LCS",
                    "format": "best-of-3",
                    "blue": blue,
                    "red": red,
                    "winner": winner,
                }
            )
    return rows


def test_ratings_find_the_true_order_and_forecasts_are_calibrated():
    rng = np.random.default_rng(4)
    true = {"Anchors": 220.0, "Buoys": 80.0, "Crabs": -40.0, "Dinghies": -260.0}
    games = pl.DataFrame(season(true, 400, 2025, rng) + season(true, 400, 2026, rng))
    settings = strength.choose(games, 2025)
    found, ratings = strength.replay(games, settings)
    assert sorted(ratings, key=ratings.get) == sorted(true, key=true.get)
    result = strength.score(strength.finished(found, 2026))
    assert result["series"] == 400
    assert result["loss"] < result["coin"] - 0.1
    assert result["won"] == pytest.approx(result["said"], abs=0.05)
    assert sum(step["n"] for step in result["steps"]) == 400


def test_a_forecast_knows_nothing_of_its_own_series():
    rng = np.random.default_rng(1)
    rows = season({"Anchors": 100.0, "Buoys": 0.0, "Crabs": -100.0}, 60, 2026, rng)
    before, _ = strength.replay(pl.DataFrame(rows), strength.Settings())
    last = rows[-1]["series_id"]
    other = {rows[-1]["blue"]: rows[-1]["red"], rows[-1]["red"]: rows[-1]["blue"]}
    turned = [{**row, "winner": other[row["winner"]]} if row["series_id"] == last else row for row in rows]
    after, _ = strength.replay(pl.DataFrame(turned), strength.Settings())
    assert [f.chance for f in before] == [f.chance for f in after]


def test_ratings_fade_over_the_winter():
    rng = np.random.default_rng(2)
    rows = season({"Anchors": 300.0, "Buoys": -300.0}, 30, 2025, rng)
    one = {**rows[-1], "season": 2026, "started": 2 * 10**10, "series_id": "next"}
    games = pl.DataFrame([*rows, one])
    short, long = (strength.replay(games, strength.Settings(40, carry))[0][-1].chance for carry in (0.3, 1.0))
    assert abs(short - 0.5) < abs(long - 0.5)
