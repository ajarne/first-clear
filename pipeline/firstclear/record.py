"""The score. Everything the app, the README and METHOD.md claim is computed here or in the modules it calls.

Forecasts come from earlier matches only and are compared with what happened later. The result, web/record.json, holds
totals over all matches; no match, team or player can be read from it.
"""

from __future__ import annotations

import json

import numpy as np
import polars as pl
from scipy.stats import binom

from . import drafting, dropped, jungler, matchup, moves, paste, strength, tables
from .config import ENOUGH, KEPT, OLD, RECORD, SHEET_GAMES, STANDS_OUT, Season, Workspace, date
from .engine import log_loss
from .export import vocabulary
from .scores import calibration, claim, interval, mean, penalty
from .sheets import Sheets, by_game, grade

THRESHOLDS = (0.03, 0.05, 0.08, 0.1, 0.15, 0.2)
BUDGETS = (5, 10, 20)


def overview(lines: pl.DataFrame) -> dict:
    """The main comparison for a set of lines: the spreadsheet against First Clear."""
    set_aside = lines.filter(pl.col("stands_out") & ~pl.col("kept"))
    plain = lines.with_columns(plain=(pl.col("times") + 0.5) / (pl.col("games") + 1))
    return {
        "lines": len(lines),
        "series": lines["series"].n_unique(),
        "team_games": lines.select("series", "team", "number").n_unique(),
        "sheet": claim(lines.filter("stands_out"), "share"),
        "kept": claim(lines.filter("kept"), "expect"),
        "aside": claim(set_aside, "share"),
        "loss": {
            name: round(float(penalty(plain, column).mean()), 4)
            for name, column in (("league", "rate"), ("first_clear", "expect"), ("sheet", "plain"))
        },
    }


def average_sheet(graded: pl.DataFrame, league: str) -> dict:
    """How long is a sheet the day before a match, and how much of it stands out or is kept?"""
    sheets = (
        graded.filter(pl.col("league") == league)
        .group_by("series", "team")
        .agg(
            lines=pl.len(),
            stands_out=pl.col("stands_out").sum(),
            aside=(pl.col("stands_out") & ~pl.col("kept")).sum(),
            kept=pl.col("kept").sum(),
        )
    )
    return {c: round(float(sheets[c].mean()), 1) for c in ("lines", "stands_out", "aside", "kept")}


def at_length(graded: pl.DataFrame, length: int) -> pl.DataFrame:
    """The same sheets built from another number of games: 5, 10, 20, 40 or, with 999, the whole season."""
    last = pl.col("so_far").str.tail(length)
    counted = graded.with_columns(times=last.str.count_matches("1"), games=last.str.len_chars())
    return counted.with_columns(share=pl.col("times") / pl.col("games").clip(1), length=pl.lit(length))


def other_sheets(graded: pl.DataFrame) -> dict:
    """Is the comparison fair? The test for other ways to build the spreadsheet. Only the team's own share changes."""
    found = {}
    for name, length in (("last 5", 5), ("last 10", 10), ("last 20", SHEET_GAMES), ("season", 999)):
        sheet = at_length(graded, length)
        far = (pl.col("share") - pl.col("rate")).abs() >= STANDS_OUT
        marked = sheet.filter(far & (pl.col("games") >= min(ENOUGH, length)))
        found[name] = claim(by_game(marked), "share")
        if length == 999:  # the statistician's version: only what is unlikely to be luck on its own
            times, games, rate = (marked[c].to_numpy() for c in ("times", "games", "rate"))
            luck = 2 * np.minimum(binom.cdf(times, games, rate), binom.sf(times - 1, games, rate))
            found["season, p < 0.05"] = claim(by_game(marked.filter(pl.Series(luck < 0.05))), "share")
    return found


def rule_of_thumb(graded: pl.DataFrame) -> dict:
    """The simplest thing one could do about luck: believe the same share of every distance on the sheet.

    The share is chosen with hindsight, on the season it is scored on, so the rule looks as good as it possibly can.
    It keeps the order of the sheet. So ``equal_budget``, which compares the first lines of both lists, is the test of
    the rule as well.
    """
    lines = by_game(graded)
    rate, distance, y = lines["rate"].to_numpy(), (lines["share"] - lines["rate"]).to_numpy(), lines["y"].to_numpy()
    shares = np.arange(0, 1.001, 0.01)
    losses = [log_loss(np.clip(rate + share * distance, 0.005, 0.995), y).mean() for share in shares]
    believe = float(shares[np.argmin(losses)])
    cut = lines.with_columns(cut=pl.Series(rate + believe * distance))
    return {
        "believe": round(believe, 2),
        "loss": round(float(min(losses)), 4),
        "kept": claim(cut.filter((pl.col("cut") - pl.col("rate")).abs() >= KEPT), "cut"),
        "miss": {"stands_out": misses(graded.filter("stands_out"), believe), "all": misses(graded, believe)},
    }


def misses(graded: pl.DataFrame, believe: float) -> dict:
    """Average distance between what was said about a line and its share of the games of the next match.

    Most of it cannot be avoided: a match has two to five games, so even somebody who knows every chance exactly misses
    the share. ``luck`` is that part, worked out as if First Clear knew the chances.
    """
    results = pl.col("results")
    played = graded.with_columns(n=results.str.count_matches("[01]"), k=results.str.count_matches("1")).filter(
        pl.col("n") > 0
    )
    n, k, rate, share, expect = (played[c].to_numpy().astype(float) for c in ("n", "k", "rate", "share", "expect"))
    said = {"sheet": share, "league": rate, "rule": rate + believe * (share - rate), "first_clear": expect}
    happened = np.arange(int(n.max()) + 1)[:, None]
    luck = (binom.pmf(happened, n, expect) * np.abs(expect - happened / n)).sum(0)
    miss = {name: np.abs(value - k / n) for name, value in said.items()}
    return {
        "lines": len(played),
        **{name: round(float(value.mean()), 4) for name, value in miss.items()},
        "luck": round(float(luck.mean()), 4),
        "better_than_rule": mean(miss["rule"] - miss["first_clear"], played["series"].to_numpy()),
    }


def old_games(graded: pl.DataFrame, ws: Workspace, season: Season) -> dict:
    """Does a sheet still hold when the newest known game of the team is more than a month old?"""
    games = tables.games(ws).filter(pl.col("season") == season.year)
    days = pl.concat([games.select(pl.col(side).alias("team"), newest="day") for side in ("blue", "red")])
    newest = graded.select("team", "day").unique().join(days, on="team").filter(pl.col("newest") < pl.col("day"))
    newest = newest.group_by("team", "day").agg(pl.col("newest").max())
    lines = by_game(graded.join(newest, on=["team", "day"], how="left", maintain_order="left"))
    found = {}
    for name, old in (("recent", False), ("old", True)):
        here = lines.filter((pl.col("day") - pl.col("newest") > OLD).fill_null(True) == old)
        found[name] = {
            "sheets": here.select("series", "team").n_unique(),
            "sheet": claim(here.filter("stands_out"), "share"),
            "kept": claim(here.filter("kept"), "expect"),
        }
    return found


def equal_budget(graded: pl.DataFrame) -> dict:
    """A coach prepares the same number of lines from both lists. Which list delivers more per line?

    The thresholds play no role here: it is the lines that stand out most against those First Clear expects most from.
    """
    enough = pl.col("games") >= ENOUGH
    far = {"sheet": (pl.col("share") - pl.col("rate")).abs(), "kept": (pl.col("expect") - pl.col("rate")).abs()}
    result = {}
    for size in BUDGETS:
        lists = {}
        for name, says in (("sheet", "share"), ("kept", "expect")):
            candidates = graded.filter(enough) if name == "sheet" else graded
            best = (
                candidates.with_columns(distance=far[name])
                .sort("distance", descending=True, maintain_order=True)
                .group_by("series", "team", maintain_order=True)
                .head(size)
            )
            landed = (pl.col(says) - pl.col("rate")).sign() * (pl.col("y") - pl.col("rate"))
            lists[name] = (
                by_game(best)
                .with_columns(landed=landed)
                .group_by("series", "team", "number")
                .agg(pl.col("distance").mean().alias(f"{name}_claimed"), pl.col("landed").mean().alias(name))
            )
        both = lists["sheet"].join(lists["kept"], on=["series", "team", "number"]).sort("series", "team", "number")
        series, difference = both["series"].to_numpy(), (both["kept"] - both["sheet"]).to_numpy()
        result[str(size)] = {
            "team_games": len(both),
            **{
                name: {
                    "claimed": round(float(both[f"{name}_claimed"].mean()), 4),
                    **mean(both[name].to_numpy(), series),
                }
                for name in ("sheet", "kept")
            },
            "difference": mean(difference, series),
        }
    return result


def kinds(lines: pl.DataFrame) -> dict:
    """Which kinds of line are worth writing down? ``gain`` is how much better than the league rate we forecast."""
    found = {}
    plain = lines.with_columns(plain=(pl.col("times") + 0.5) / (pl.col("games") + 1))
    for (kind,), rows in plain.group_by("kind", maintain_order=True):
        league = penalty(rows, "rate")
        gain, sheet_gain = league - penalty(rows, "expect"), league - penalty(rows, "plain")
        scale = league.mean()
        found[kind] = {
            "lines": len(rows),
            "rate": round(float(rows["y"].mean()), 3),
            "sheet": claim(rows.filter("stands_out"), "share"),
            "kept": claim(rows.filter("kept"), "expect"),
            "gain": round(float(gain.mean() / scale), 4),
            "gain_range": [round(v / scale, 4) for v in interval(gain, rows["series"].to_numpy(), 600)],
            "sheet_gain": round(float(sheet_gain.mean() / scale), 4),
        }
    return found


def in_short(kinds: dict) -> dict:
    """In how many kinds is a team's own number worth more than the league rate?"""
    return {
        "kinds": len(kinds),
        "sheet_is_better": len([1 for kind in kinds.values() if kind["sheet_gain"] > 0]),
        "first_clear_is_better": len([1 for kind in kinds.values() if kind["gain_range"][0] > 0]),
        "first_clear_is_worse": len([1 for kind in kinds.values() if kind["gain_range"][1] < 0]),
    }


def season_score(graded: pl.DataFrame, leagues: list[str]) -> dict:
    lines = by_game(graded)
    sure = [{"from": at, **claim(_expected_at_least(lines, at), "expect")} for at in THRESHOLDS]
    return {
        "from": date(graded["day"].min()),
        "to": date(graded["day"].max()),
        "all": overview(lines),
        "leagues": {name: overview(lines.filter(pl.col("league") == name)) for name in leagues},
        "areas": {
            area: {"sheet": claim(rows.filter("stands_out"), "share"), "kept": claim(rows.filter("kept"), "expect")}
            for (area,), rows in lines.group_by("area", maintain_order=True)
        },
        "budget": {
            "all": equal_budget(graded),
            **{name: equal_budget(graded.filter(pl.col("league") == name)) for name in leagues},
        },
        "calibration": {
            "sheet": calibration(lines.filter(pl.col("games") >= ENOUGH), "share"),
            "first_clear": calibration(lines, "expect"),
        },
        "thresholds": sure,
    }


def _expected_at_least(lines: pl.DataFrame, distance: float) -> pl.DataFrame:
    return lines.filter((pl.col("expect") - pl.col("rate")).abs() >= distance)


def pasted(graded: dict[int, pl.DataFrame], ws: Workspace) -> dict:
    """Lines a coach brings along: learned on the earlier season, tested on the later one, then learned on both."""

    def at_all_lengths(table: pl.DataFrame) -> pl.DataFrame:
        return pl.concat([by_game(at_length(table, length)) for length in paste.LENGTHS])

    later, earlier = (at_all_lengths(graded[year]) for year in (ws.season.year, ws.before.year))
    settings = paste.learn(earlier)
    return {
        "test": paste.test(later, settings, STANDS_OUT, KEPT, ENOUGH),
        "tested": {"peak": settings["peak"], "usual": settings["usual"]},
        **paste.learn(pl.concat([earlier, later])),
    }


def league_now(sheets: Sheets, league: str) -> dict:
    """What an average team of a league does now: the rate of every habit and every champion line on the day after its
    last match. Pasted lines are compared with these."""
    today = int(sheets.habits.day[sheets.habits.league == league].max()) + 1
    habit_settings, draft_settings = (
        sheets.settings_on(today, of) for of in (sheets.habit_settings, sheets.draft_settings)
    )
    habits = {}
    for habit in sheets.habits.happened:
        both = [sheets.habits.evidence(habit, "", context, today, league) for context in (True, False)]
        memory, _, _ = habit_settings.of(habit)
        habits[habit] = round(float(np.mean([found.league[memory] for found in both])), 3)
    champions = {}
    for kind in sheets.drafts.applies:
        memory, _, _ = draft_settings.of(kind)
        rates = sheets.drafts.evidence(kind, "", today, league).league[memory]
        champions[kind] = {c: round(float(r), 3) for c, r in zip(sheets.drafts.champions, rates) if r >= 0.0005}
    return {"date": date(today - 1), "habits": habits, "champions": champions}


def build(ws: Workspace) -> dict:
    seasons = [season for season in (ws.season, ws.before) if season]
    sheets = {season.year: Sheets(ws, season) for season in seasons}
    graded = {year: grade(s) for year, s in sheets.items()}
    for year, table in graded.items():
        table.write_parquet(ws.table(f"sheets_{year}"))
    main, games = graded[ws.season.year], tables.games(ws)
    by_kind = kinds(by_game(main))
    leagues = {
        year: [name for name in sorted(table["league"].unique()) if (table["league"] == name).sum() > 1500]
        for year, table in graded.items()
    }
    record = {
        "data": {
            "games": len(games),
            "series": games["series_id"].n_unique(),
            "season_games": {str(s.year): len(games.filter(pl.col("season") == s.year)) for s in seasons},
            "positions": int(np.isfinite(tables.tracks(ws).xy[:, :, :, 0]).sum()),
        },
        "home_league": ws.home_league,
        "vocabulary": vocabulary(),
        "champions": sheets[ws.season.year].picks.champions,
        "seasons": {str(year): season_score(table, leagues[year]) for year, table in graded.items()},
        "rule_of_thumb": {str(year): rule_of_thumb(table) for year, table in graded.items()},
        "old_games": {str(season.year): old_games(graded[season.year], ws, season) for season in seasons},
        "matchup": matchup.score(sheets),
        "average_sheet": average_sheet(main, ws.home_league),
        "other_sheets": other_sheets(main),
        "kinds": by_kind,
        "kinds_in_short": in_short(by_kind),
        "bans": drafting.opening_bans(sheets),
        "picks": drafting.likely_picks(ws, sheets),
        "fearless": drafting.fearless(ws),
        "start": {str(season.year): jungler.start_side(ws, season) for season in seasons},
        "map": jungler.score(sheets[ws.season.year]),
        "moves": moves.record(ws, sheets[ws.season.year].picks, sheets[ws.season.year].pick_settings),
        "strength": strength.record(ws),
        "dropped": dropped.ideas(ws),
        "paste": pasted(graded, ws)
        | {"now": {league: league_now(sheets[ws.season.year], league) for league in leagues[ws.season.year]}},
    }
    RECORD.write_text(json.dumps(record, separators=(",", ":"), ensure_ascii=False))
    return record
