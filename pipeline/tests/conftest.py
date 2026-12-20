import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from firstclear import habits, league, sheets, tables


def pytest_addoption(parser):
    parser.addoption("--write-contract", action="store_true", help="refresh the cases the web tests compare with")


@pytest.fixture(scope="session")
def season(tmp_path_factory):
    """The made-up league with everything up to the habits. Returns the workspace and the truth behind it."""
    folder = tmp_path_factory.mktemp("league")
    ws = league.workspace(folder, folder / "web")
    played = league.write(ws)
    tables.build(ws)
    habits.build(ws, ws.season)
    return ws, played


@pytest.fixture(scope="session")
def ws(season):
    return season[0]


@pytest.fixture(scope="session")
def book(ws):
    """The sheets of the made-up season."""
    return sheets.Sheets(ws, ws.season)


@pytest.fixture(scope="session")
def graded(book):
    return sheets.grade(book)
