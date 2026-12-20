from firstclear import trial


def test_the_quick_score_looks_at_every_group_of_lines(ws):
    found = trial.score(ws)
    assert set(found["loss"]) == {"habits", *trial.CHAMPION_LINES.values()}
    assert all(0 < loss < 0.7 for loss in found["loss"].values())
    assert found["ten lines"]["delivered"] > found["ten lines"]["sheet"]
