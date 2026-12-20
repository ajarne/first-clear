"""The whole pipeline on a league whose truth we know. A method that believes the sheet, or nothing at all, fails."""

from dataclasses import replace

import numpy as np
import polars as pl
import pytest

from firstclear import drafting, export, league, sheets
from firstclear.scores import claim

TRUTH = {"start_top": "j_start_top", "slow": "d_slow", "support_roams": "s_leave_5", "mid_roams": "m_roam_6"}


@pytest.fixture(scope="module")
def last_sheets(ws, book):
    """The sheet of every team on the day after the season."""
    meetings = export.next_meetings(ws, export.our_matches(ws))
    ours = meetings[0]
    lines = {m.other.team: book.lines(m.other, m.lineup, m.day, m.league) for m in meetings}
    return lines | {ours.lineup.team: book.lines(ours.lineup, ours.other, ours.day, ours.league)}


def test_real_habits_are_kept_and_close_to_the_truth(last_sheets):
    for team in league.TEAMS:
        lines = {line.kind: line for line in last_sheets[team.id]}
        for habit, kind in TRUTH.items():
            if habit in team.habits:
                assert lines[kind].kept, (team.name, kind)
                assert lines[kind].expect == pytest.approx(team.chance(habit), abs=0.15), (team.name, kind)


def test_forecasts_are_closer_to_the_truth_than_the_sheet(last_sheets):
    sheet, ours = [], []
    for team in league.TEAMS:
        lines = {line.kind: line for line in last_sheets[team.id]}
        for habit, kind in TRUTH.items():
            sheet.append(abs(lines[kind].share - team.chance(habit)))
            ours.append(abs(lines[kind].expect - team.chance(habit)))
    assert np.mean(ours) < 0.75 * np.mean(sheet)


def test_ordinary_teams_stay_ordinary(last_sheets):
    """Tin Drums and Quiet Harbour have no habit of their own, whatever their sheets say."""
    for name in ("Tin Drums", "Quiet Harbour"):
        team = next(t for t in league.TEAMS if t.name == name)
        lines = {line.kind: line for line in last_sheets[team.id]}
        assert not any(abs(lines[kind].expect - lines[kind].league) > 0.1 for kind in TRUTH.values()), name


def test_the_ban_everybody_knows_about(last_sheets):
    fox = next(t for t in league.TEAMS if t.always_bans)
    ban = next(line for line in last_sheets[fox.id] if line.id == f"ban1:{fox.always_bans}")
    assert ban.expect > ban.league + 0.2


def test_claims_come_true(graded):
    lines = sheets.by_game(graded)
    marked, kept = claim(lines.filter("stands_out"), "share"), claim(lines.filter("kept"), "expect")
    assert marked["delivered"] < 0.5 * marked["claimed"]
    assert kept["range"][0] <= kept["claimed"] <= kept["range"][1] + 0.01


def test_bans_follow_the_other_team_and_the_placebo_does_not(book):
    """Teams here ban what the other side would pick. The second step has to see it, and only with the right team."""
    found = drafting.opening_bans({book.season.year: book})[str(book.season.year)]
    assert found["other_adds"]["range"][0] > 0
    assert found["placebo"]["adds"] < 0.3 * found["other_adds"]["mean"]
    caught = found["caught"]["all"]
    assert caught["ours"]["mean"] > caught["own"]["mean"]


def test_the_sheets_can_be_for_any_team(ws, tmp_path):
    """Whoever prepares for a match sees the same two sheets. FIRSTCLEAR_TEAM decides whose matches are written."""
    ours = export.our_matches(ws)[-1]
    other = sheets.team_names(ws)[ours.other.team]
    theirs = next(m for m in export.our_matches(replace(ws, us=other)) if m.series == ours.series)
    bundle = export.Bundle.of(replace(ws, bundle=tmp_path))
    here, there = (bundle.series(match)["sheets"] for match in (ours, theirs))
    assert here == there[::-1]
    with pytest.raises(SystemExit, match="There are sheets for: Copper Fox, Lanternfish"):
        export.our_matches(replace(ws, us="Nobody"))


def test_the_made_up_league_says_so(ws):
    assert ws.made_up
    assert not pl.read_csv(ws.data / "lol" / "series.csv")["event"].str.contains("LCS|LEC|LCK|LTA").any()
