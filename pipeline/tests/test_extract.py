"""Synthetic feeds only: the licensed data never enters the repository."""

from firstclear import extract

TEAMS = {"A": ("blue", range(5)), "B": ("red", range(5, 10))}


def at(second: float) -> str:
    return f"2030-01-01T00:{int(second) // 60:02d}:{second % 60:06.3f}Z"


def state(second: float, full: bool) -> dict:
    teams = []
    for team, (side, seats) in TEAMS.items():
        players = [
            {
                "id": f"p{i}",
                "name": f"player {i}",
                "character": {"id": f"c{i}", "name": f"Champion {i}"},
                "position": {"x": 100 * i + second, "y": 50 * i},
                "totalMoneyEarned": 500 + i,
                "unitKills": [{"unitName": "minion", "count": 10 * i}],
            }
            for i in seats
        ]
        bench = {"id": f"bench {team}", "name": "substitute", "participationStatus": "inactive"}
        teams.append({"id": team, "name": f"Team {team}", "side": side, "players": [*players, bench]})
    game = {"id": "g1", "teams": teams, "titleVersion": {"name": "30.1"}, "draftActions": [{"sequenceNumber": 3}]}
    return {"games": [game | ({"map": {"name": "rift"}} if full else {})], "format": "best-of-3", "valid": True}


def event(second, kind, correlation, actor, target, full=False, actor_has=None, target_has=None) -> dict:
    body = {
        "type": kind,
        "actor": {"id": actor} | (actor_has or {}),
        "target": {"id": target} | (target_has or {}),
        "includesFullState": full,
        "seriesState": state(second, full),
    }
    return {"occurredAt": at(second), "correlationId": correlation, "events": [body]}


def feed() -> list[dict]:
    helpers = {"stateDelta": {"game": {"killAssistsReceivedFromPlayer": [{"playerId": "p2"}, {"playerId": "p4"}]}}}
    return [
        {"occurredAt": at(0), "correlationId": "0", "events": [{"type": "grid-started-feed"}]},
        event(1, "team-banned-character", "1", "A", "c9", target_has={"state": {"name": "Champion 9"}}),
        event(2, "series-started-game", "2", "s", "g1", full=True),
        event(10, "game-started-gameClock", "3", "g1", "clock"),
        event(20, "player-killed-player", "4", "p1", "p6", actor_has=helpers),
        event(25, "player-killed-player", "5", "p7", "p2"),
        event(26, "player-!killed-player", "5", "p7", "p2"),  # undone, with the same correlation id
        event(27, "player-killed-player", "6", "p8", "p2"),
        event(28, "player-!killed-player", "other", "p8", "p2"),  # undone, with a different one
        event(30, "game-stopped-gameClock", "7", "g1", "clock"),  # a pause of 40 seconds
        event(70, "game-started-gameClock", "8", "g1", "clock"),
        event(80, "player-completed-slayDragon", "9", "p1", "slayDragon"),
        event(81, "player-completed-increaseLevel", "10", "p1", "increaseLevel"),
        event(82, "team-destroyed-tower", "11", "B", "blue-turret-bot-1"),
        event(90, "team-won-game", "12", "B", "g1", full=True),
    ]


def rows() -> dict[str, list[tuple]]:
    return extract.flatten(extract.Series.read("s", iter(feed())))


def test_rolled_back_events_disappear():
    assert rows()["kills"] == [("g1", 10_000, 1, 6, (1 << 2) | (1 << 4))]


def test_game_time_stands_still_in_a_pause():
    found = rows()
    assert found["objectives"] == [("g1", 30_000, 1, "A", "slayDragon")]  # 20 s before the pause, 10 s after it
    assert found["turrets"] == [("g1", 32_000, "B", "blue-turret-bot-1")]


def test_games_and_rosters_come_from_full_states():
    found = rows()
    game = dict(zip(extract.SCHEMA["games"], found["games"][0], strict=True))
    assert (game["blue"], game["red"], game["winner"], game["format"]) == ("A", "B", "B", "best-of-3")
    assert game["duration"] == 40_000
    roster = [dict(zip(extract.SCHEMA["roster"], row, strict=True)) for row in found["roster"]]
    assert [player["seat"] for player in roster] == list(range(10)), "substitutes on the bench get no seat"
    assert roster[7]["minions"] == 70
    assert found["draft"] == [("g1", 3, "ban", "A", "Champion 9", extract.epoch_ms(at(1)))]


def test_positions_of_one_moment_are_kept_once():
    twice = feed()
    twice[4]["events"].append(twice[4]["events"][0] | {"type": "player-damaged-player"})
    found = extract.flatten(extract.Series.read("s", iter(twice)))["positions"]
    kill = [row for row in found if row[1] == 10_000]
    assert len(kill) == 1
    _, _, xy, gold = kill[0]
    assert (xy[2], xy[3], gold[1]) == (120, 50, 501)
