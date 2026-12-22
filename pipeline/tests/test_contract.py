"""The browser repeats three small calculations. Here Python writes down cases with its own answers, and the web tests
(web/tests/unit/contract.test.js) have to come to the same ones.

    pytest tests/test_contract.py --write-contract      # after a change to one of the formulas or to the made-up league
"""

import gzip
import json

import numpy as np
import pytest

from firstclear import config, export, jungler, league, moves, paste, rift, sheets

FILE = config.WEB / "tests" / "unit" / "contract.json"


@pytest.fixture(scope="module")
def contract(book):
    return {
        "pasted": pasted_cases(),
        "picks": pick_cases(book),
        "moves": move_cases(book),
        "jungler": jungler_cases(),
    }


def pasted_cases() -> list[dict]:
    cases = []
    for share, games, rate, believe in (
        (0.7, 10, 0.43, 37.7),
        (0, 20, 0.28, 37.7),
        (1, 3, 0.5, 7.5),
        (0.35, 60, 0.4, 59.8),
    ):
        answer = paste.expect(share * games, games, rate, believe, 21.0)
        cases.append({"share": share, "games": games, "league": rate, "believe": believe, "answer": round(answer, 6)})
    return cases


def pick_cases(book) -> list[dict]:
    """One player of each role, before the bans and after some champions are gone."""
    bundle = export.Bundle(book, jungler.Witnesses.of(book.ws, book.season), None)
    match = next(m for m in sheets.matches(book.ws, book.season) if m.day > book.season.refits[1])
    both = (match, sheets.Match(**(vars(match) | {"lineup": match.other, "other": match.lineup})))
    data, history = bundle._picks(both), book.picks
    cases = []
    for player in data["players"][0]:
        role = player["role"]
        rate = history.rates(match.lineup.players[role], role, match.league, match.day, book.pick_settings)
        _, banned = history.role_rates(role, match.league, match.day, book.pick_settings.role_memory)
        gone = [history.champions[c] for c in np.argsort(-rate)[[0, 3]]]
        for out, to_come in (([], 1), (gone, 0)):
            chance = rate * (1 - np.clip(banned, 0, 0.95) * to_come)
            chance[[history.index[c] for c in out]] = 0
            chance /= chance.sum()
            best = [[history.champions[c], round(float(chance[c]), 4)] for c in np.argsort(-chance)[:5]]
            asked = {"player": player, "role": data["roles"][role], "gone": out, "bansToCome": to_come}
            cases.append(asked | {"trust": data["trust"], "answer": best})
    return cases


def move_cases(book) -> dict:
    """Asked along a real draft of the made-up league, whose series file is in the repository."""
    match = export.our_matches(book.ws)[-1]
    known = moves.Moves(book.ws, book.picks, book.pick_settings)
    weights, champions = moves.weights_for(book.ws, known), book.picks.champions
    draft = next(d for d in known.drafts if d[0].series == match.series and d[0].position.number == 2)
    cases = []
    for move in draft:
        at = move.position
        ours = int(at.players[0] != match.lineup.players)  # our place in the order of the draft
        us = move.team == ours
        asked = {
            "turn": at.turn,
            "us": us,
            "gone": sorted(champions[c] for c in np.flatnonzero(at.shut)),
            "roles": [list(at.roles[ours]), list(at.roles[1 - ours])],
        }
        if move.act == "pick":
            chance, leaves = known.next_pick(at, move.team, weights), known.gone(at, move.team, weights)
            wanted = chance.sum(0)
            asked["next"] = [
                [champions[c], at.roles[move.team][int(chance[:, c].argmax())], round(float(wanted[c]), 4)]
                for c in np.argsort(-wanted)[:5]
            ]
            asked["lost"] = [[champions[c], round(float(leaves[c]), 4)] for c in np.argsort(-leaves)[:5] if leaves[c]]
        elif at.turn >= moves.SECOND_BANS:
            chance = known.next_ban(at, move.team, weights)
            asked["next"] = [[champions[c], "", round(float(chance[c]), 4)] for c in np.argsort(-chance)[:5]]
        else:
            continue
        cases.append(asked)
    return {"file": f"s{match.series}.json", "first": 0 if ours == 0 else 1, "number": 2, "cases": cases}


def jungler_cases() -> dict:
    """Asked of a file that is in the repository, so that the browser reads the very same bytes."""
    folder = league.workspace().bundle
    file = sorted(folder.glob("chances-*.bin"))[-1]
    unpacked = np.frombuffer(gzip.decompress(file.read_bytes()), np.uint8)
    shape = (2, 2, len(jungler.CLOCK), len(rift.PLACES) + 1)
    clock = unpacked[: int(np.prod(shape))].reshape(shape)
    chances, rng, cases = jungler.Chances(None, None, clock, None), np.random.default_rng(4), []
    for _ in range(40):
        side, start, t = int(rng.integers(0, 2)), float(rng.choice([0, 0.35, 0.8, 1])), int(rng.integers(60, 601))
        places, top = chances.forecast(side, start, t)
        answer = {"top": round(top, 5), "likeliest": int(np.argmax(places)), "chance": round(float(places.max()), 5)}
        cases.append({"red": bool(side), "startTop": start, "t": t} | answer)
    return {"file": file.name, "cases": cases}


def test_the_browser_gets_current_cases(contract, pytestconfig):
    if pytestconfig.getoption("--write-contract"):
        FILE.write_text(json.dumps(contract, indent=1, ensure_ascii=False) + "\n")
    assert_same(json.loads(FILE.read_text()), json.loads(json.dumps(contract)))


def assert_same(written, now) -> None:
    """Equal, apart from what another processor does to the last digit."""
    if isinstance(now, float) and not isinstance(written, str | list | dict):
        assert written == pytest.approx(now, abs=2e-4), "run pytest --write-contract"
    elif isinstance(now, dict):
        assert list(written) == list(now)
        for key, value in now.items():
            assert_same(written[key], value)
    elif isinstance(now, list):
        assert len(written) == len(now)
        for a, b in zip(written, now):
            assert_same(a, b)
    else:
        assert written == now, "run pytest --write-contract"
