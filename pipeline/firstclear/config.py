"""Where things are and what is fixed: folders, seasons, thresholds. Nothing here is fitted."""

from __future__ import annotations

import datetime as dt
import os
from dataclasses import dataclass, field
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
WEB = REPO / "web"
#: Totals over all matches, the numbers on the Record page. No match, team or player can be read from it.
RECORD = WEB / "record.json"

ROLES = ("top", "jng", "mid", "bot", "sup")

#: The spreadsheet we compare with uses the last 20 games in which a line could happen. Of all ways to build it that we
#: tried, this one held up best (record.other_sheets).
SHEET_GAMES = 20
#: A line on that sheet stands out when the team is this far from the league with at least ENOUGH games behind it.
STANDS_OUT = 0.15
ENOUGH, ENOUGH_PICKS = 8, 5
#: First Clear keeps a line when it expects at least this distance from the league in the next game.
KEPT = 0.05
#: Days. The app warns when the newest known game of a team is older than this on the day of the match.
OLD = 30


def day(date: str) -> int:
    """Days since 1970, the unit in which the pipeline knows "earlier" and "later"."""
    return (dt.date.fromisoformat(date) - dt.date(1970, 1, 1)).days


def date(number: int) -> str:
    return str(dt.date(1970, 1, 1) + dt.timedelta(int(number)))


@dataclass(frozen=True)
class Season:
    """One year of matches and the calendar on which forecasts are made."""

    year: int
    #: Forecasts are made from this day on, first only to learn which settings work.
    learn_from: int
    #: From this day on they also teach the second step, the one that looks at the other team.
    combine_from: int
    #: On these days all settings are chosen again, on earlier matches only. The first one opens the scoring,
    #: the last one closes it.
    refits: tuple[int, ...]
    #: Seconds into the game at which the first camp is being cleared. Camps appear 33 s earlier since 2026.
    first_camp: int

    @property
    def scored_from(self) -> int:
        return self.refits[0]


SEASON_2026 = Season(
    year=2026,
    learn_from=day("2026-02-01"),
    combine_from=day("2026-02-20"),
    refits=tuple(
        map(
            day,
            (
                "2026-04-04",
                "2026-05-02",
                "2026-06-06",
                "2026-07-25",
                "2026-08-29",
                "2026-09-19",
                "2026-10-03",
                "2026-12-31",
            ),
        )
    ),
    first_camp=78,
)
#: Nothing was tuned on 2025. It repeats the test.
SEASON_2025 = Season(
    year=2025,
    learn_from=day("2025-03-01"),
    combine_from=day("2025-03-20"),
    refits=tuple(map(day, ("2025-05-01", "2025-06-01", "2025-07-20", "2025-08-15", "2025-09-10", "2025-12-31"))),
    first_camp=111,
)


@dataclass(frozen=True)
class Workspace:
    """The folders and the season one run works with. The made-up league (league.py) has its own."""

    data: Path  #: clone of cloud9esports/stl-hackathon-2026-grid-starter, read only
    cache: Path  #: everything extracted from the feeds; the licence keeps it out of the repository
    bundle: Path  #: what the browser loads
    season: Season = SEASON_2026
    before: Season | None = SEASON_2025  #: an earlier season to repeat the test on
    us: str = "Cloud9"  #: the team whose matches get a sheet
    home_league: str = "LCS"  #: the app shows its numbers when a team plays in a league without a record
    made_up: bool = False
    short: dict[str, str] = field(
        default_factory=lambda: {"Cloud9 Kia": "Cloud9", "Team Liquid Alienware": "Team Liquid"}
    )

    def table(self, name: str) -> Path:
        return self.cache / f"{name}.parquet"


def real() -> Workspace:
    return Workspace(
        data=Path(os.environ.get("STL_DATA_DIR", REPO.parent / "stl-hackathon-2026-grid-starter")),
        cache=Path(os.environ.get("FIRSTCLEAR_CACHE", REPO / ".cache")),
        bundle=WEB / "data",
        us=os.environ.get("FIRSTCLEAR_TEAM", "Cloud9"),
    )
