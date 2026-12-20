"""The engine, the second step and the sheets."""

import numpy as np
import polars as pl
import pytest

from firstclear import engine, habits, opponent, sheets
from firstclear.history import DraftHistory, HabitHistory


def test_one_part_prior_is_the_textbook_formula():
    assert engine.expect(7, 10, 0.4, ((30.0,), (1.0,))) == pytest.approx((7 + 12) / 40)


def test_mixture_lets_a_real_habit_through():
    ordinary_or_not = ((400.0, 5.0), (0.8, 0.2))
    small, large = (engine.expect(0.95 * n, n, 0.4, ordinary_or_not) for n in (2, 30))
    assert 0.4 < small < 0.55
    assert large > 0.85
    assert engine.expect(0, 0, 0.4, ordinary_or_not) == pytest.approx(0.4)


def test_settings_learn_only_from_earlier_rows(book, ws):
    rows = engine.replay_habits(book.habits, ws.season)
    start = ws.season.refits[1]
    later = pl.col("day") >= start
    scrambled = rows.with_columns(y=pl.when(later).then(1 - pl.col("y")).otherwise(pl.col("y")))
    assert engine.choose(rows, [start])[start] == engine.choose(scrambled, [start])[start]


def test_nothing_from_the_day_itself_or_later_reaches_a_sheet(ws, book):
    """Turn everything from the day of a match on upside down. Its sheet must not move."""
    match = next(m for m in sheets.matches(ws, ws.season) if m.day > ws.season.refits[1])
    table = habits.load(ws, ws.season)
    later = pl.col("day") >= match.day
    flipped = table.with_columns(
        pl.when(later).then(1 - pl.col(h)).otherwise(pl.col(h)).alias(h) for h in habits.HABITS
    )
    before = book.lines(match.lineup, match.other, match.day, match.league)
    altered = sheets.Sheets(ws, ws.season)
    altered.habits = HabitHistory(flipped)
    for kind, happened in altered.drafts.happened.items():
        future = altered.drafts.day >= match.day
        altered.drafts.happened[kind] = np.where(future[:, None], 1 - happened, happened)
    after = altered.lines(match.lineup, match.other, match.day, match.league)
    assert before == after


def test_a_champion_is_gone_for_the_rest_of_a_fearless_series(ws):
    drafts = DraftHistory.of(ws, ws.season)
    series = drafts.series == drafts.series[np.argmax(drafts.number == 3)]
    picked = np.zeros(len(drafts.champions), bool)
    for number in (1, 2, 3):
        rows = np.flatnonzero(series & (drafts.number == number))
        assert (drafts.applies["ban1"][rows][:, picked] == 0).all()
        assert (drafts.applies["ban1"][rows][:, ~picked] == 1).all()
        picked |= drafts.happened["pick"][rows].any(0)
    assert picked.sum() == 30


def test_second_step_keeps_the_first_number_unless_taught_otherwise():
    rng = np.random.default_rng(0)
    chance = rng.uniform(0.05, 0.6, 4000)
    nothing = np.full(4000, np.nan)
    features = opponent.ban_features(chance, np.full(4000, 0.3), nothing, nothing, nothing, nothing)
    weights = opponent.fit(features, (rng.random(4000) < chance).astype(float))
    assert np.abs(opponent.expit(features @ weights) - chance).mean() < 0.03


def test_the_graded_number_is_the_shown_number(book, graded):
    match = sheets.matches(book.ws, book.season)[0]
    rows = graded.filter((pl.col("series") == match.series) & (pl.col("team") == match.lineup.team))
    lines = book.lines(match.lineup, match.other, match.day, match.league)
    assert [line.expect for line in lines] == rows["expect"].to_list()
    assert [book.results(line, match) for line in lines] == rows["results"].to_list()


def test_results_are_counted_once_per_game_in_which_the_line_applied(graded):
    lines = sheets.by_game(graded)
    possible = graded["results"].str.count_matches("[01]").sum()
    assert len(lines) == possible
    assert lines["y"].sum() == graded["results"].str.count_matches("1").sum()
