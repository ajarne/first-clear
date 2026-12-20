import polars as pl

from firstclear import habits, league


def test_the_rules_find_what_was_decided(season):
    """The league decides first and then walks, drafts and recalls accordingly. The rules see only the latter."""
    ws, played = season
    found = habits.load(ws, ws.season).join(pl.DataFrame(played.truth), on=["game_id", "team"])
    assert len(found) == len(played.truth)
    for truth, habit in {
        "start_top": "j_start_top",
        "slow": "d_slow",
        "support_roams": "s_leave_5",
        "mid_roams": "m_roam_6",
    }.items():
        assert (found[truth].cast(pl.Float64) == found[habit]).all(), habit
    assert set(found["team"]) == {team.id for team in league.TEAMS}


def test_only_one_side_gets_what_only_one_side_can_have(ws):
    table = habits.load(ws, ws.season)
    for habit in ("o_dragon1", "o_herald", "o_baron1", "o_tower1", "o_first_blood", "o_ahead_14"):
        both = table.group_by("game_id").agg(pl.col(habit).sum(), pl.col(habit).null_count().alias("missing"))
        assert both.filter(pl.col("missing") == 0)[habit].unique().to_list() == [1.0], habit


def test_every_habit_says_what_counts():
    assert len(habits.HABITS) == 69
    for name, habit in habits.HABITS.items():
        assert habit.says.startswith("{who} "), name
        assert habit.counts.endswith("."), name
        assert habit.about in ("team", "top", "jng", "mid", "bot", "sup"), name


def test_champion_roles_do_not_look_ahead():
    known = habits.ChampionRoles()
    known.learn(1, [("Lux", "mid")])
    known.learn(1, [("Lux", "mid")])
    assert known.main("Lux") is None, "a match does not teach about the day it is played on"
    known.turn_to(2)
    assert known.main("Lux") == "mid"
    known.learn(2, [("Lux", "sup")] * 20)
    assert known.main("Lux") == "mid"
    assert not known.flexes("Lux")
    known.turn_to(3)
    assert known.main("Lux") == "sup"
