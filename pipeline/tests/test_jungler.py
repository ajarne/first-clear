import itertools

import numpy as np
import pytest

from firstclear import jungler, league, rift


@pytest.fixture(scope="module")
def witnesses(ws):
    return jungler.Witnesses.of(ws, ws.season)


@pytest.fixture(scope="module")
def chances(ws, witnesses):
    return jungler.build_tables(witnesses, ws.season.refits[1])


def test_places_mirror_back():
    assert (rift.MIRRORED[rift.MIRRORED] == np.arange(len(rift.PLACES))).all()
    for side, camps in rift.CAMPS.items():
        for camp, (x, y) in camps.items():
            assert rift.PLACES[rift.place(float(x), float(y))] == f"{side} {camp}"


def test_a_clear_is_read_as_camps():
    walker, _ = league.clear_jungle("blue", True, 100, np.random.default_rng(0))
    stops = jungler.first_clear(walker.at(np.arange(230.0)))
    names = [rift.PLACES[place] for place, _ in stops]
    assert names[:6] == [f"blue {camp}" for camp in ("Blue Buff", "Gromp", "Wolves", "Raptors", "Red Buff", "Krugs")]
    assert all(a < b for (_, a), (_, b) in itertools.pairwise(stops))


def test_the_start_says_where_he_is_a_clear_later(chances):
    """In the made-up league camps come back after two and a half minutes."""
    for side in (0, 1):
        _, early = chances.forecast(side, 1.0, 90)
        _, half_way = chances.forecast(side, 1.0, 150)
        _, back = chances.forecast(side, 1.0, 235)
        assert early > 0.95
        assert half_way < 0.2
        assert back > 0.7


def test_chances_add_up_and_a_fresh_sighting_counts(chances):
    seen = rift.PLACES.index("red Krugs")
    for age in (0, 10, 45, 119, 300):
        places, top = chances.forecast(1, 0.6, 180 + age, (seen, 180))
        assert places.sum() == pytest.approx(1, abs=1e-6)
        assert 0 <= top <= 1
    places, _ = chances.forecast(1, 0.6, 180, (seen, 180))
    assert places[seen] == 1
    forgotten, _ = chances.forecast(1, 0.6, 480, (seen, 180))
    clock, _ = chances.forecast(1, 0.6, 480)
    assert np.allclose(forgotten, clock)


def test_tables_know_nothing_of_later_games(witnesses, ws):
    before = ws.season.refits[1]
    changed = jungler.Witnesses(**(vars(witnesses) | {"place": witnesses.place.copy()}))
    changed.place[witnesses.day >= before] = 0
    a, b = (jungler.build_tables(w, before) for w in (witnesses, changed))
    assert (a.moves == b.moves).all()
    assert (a.clock == b.clock).all()
