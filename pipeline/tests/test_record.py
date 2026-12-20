"""The record is written from real matches, but its arithmetic can be checked on the made-up ones."""

import json

import pytest

from firstclear import record, sheets


@pytest.fixture(scope="module")
def found(ws, graded):
    kinds = record.kinds(sheets.by_game(graded))
    return {
        "season": record.season_score(graded, [ws.home_league]),
        "kinds": kinds,
        "kinds_in_short": record.in_short(kinds),
        "other_sheets": record.other_sheets(graded),
        "average_sheet": record.average_sheet(graded, ws.home_league),
    }


def test_it_can_be_written(found):
    assert json.loads(json.dumps(found)).keys() == found.keys()


def test_totals_fit_together(found):
    everything, home = found["season"]["all"], found["season"]["leagues"]["Harvest League"]
    assert everything == home, "there is only one league"
    assert everything["aside"]["lines"] < everything["sheet"]["lines"] < everything["lines"]
    assert sum(kind["lines"] for kind in found["kinds"].values()) == everything["lines"]
    assert found["kinds_in_short"]["kinds"] == len(found["kinds"])
    average = found["average_sheet"]
    assert average["aside"] <= average["stands_out"] < average["lines"]


def test_the_sheet_of_twenty_games_is_the_sheet_of_the_app(found):
    """other_sheets builds it again from the strings of yes and no, and asks for at least eight games."""
    again, sheet = found["other_sheets"]["last 20"], found["season"]["all"]["sheet"]
    assert again["lines"] == pytest.approx(sheet["lines"], rel=0.05)
    assert again["claimed"] == pytest.approx(sheet["claimed"], abs=0.01)
