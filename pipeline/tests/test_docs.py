import json

import pytest

from firstclear import config, docs

RECORD = {"a": {"share": 0.2236, "list": [{"n": 12345, "down": -0.028}]}, "odd.key": {"x": 0.5}}


def test_numbers_are_written_in_front_of_their_comments():
    text = "claims 1<!--=a.share:pt--> points, **7<!--=a.list.0.n:,-->** lines (3%<!--=a.share:%-->)"
    assert docs.filled(text, RECORD) == (
        "claims 22<!--=a.share:pt--> points, **12,345<!--=a.list.0.n:,-->** lines (22%<!--=a.share:%-->)"
    )


def test_formats():
    assert docs.write(0.2236, ".1pt") == "22.4"
    assert docs.write(-0.028, "+.1pt") == "−2.8"
    assert docs.write(0.0356, "+.1pt") == "+3.6"
    assert docs.write(1.7407, ".2f") == "1.74"
    assert docs.write("2026-04-04", None) == "2026-04-04"
    assert docs.look_up(RECORD, "odd.key/x") == 0.5


@pytest.mark.parametrize("path", docs.files(), ids=lambda p: p.name)
def test_every_number_in_the_documents_is_current(path):
    text = path.read_text()
    assert docs.filled(text, json.loads(config.RECORD.read_text())) == text, "run `firstclear docs`"
