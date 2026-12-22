from dataclasses import replace

import numpy as np
import pytest

from firstclear import moves, tables


@pytest.fixture(scope="module")
def known(book):
    return moves.Moves(book.ws, book.picks, book.pick_settings)


@pytest.fixture(scope="module")
def weights(book, known):
    return moves.weights_for(book.ws, known)


def test_the_turns_between_two_picks_of_a_team():
    assert moves.in_between(6, 0) == [6, 7, 8]
    assert moves.in_between(7, 1) == [7, 8, 9, 10]  # two picks in a row are one decision
    assert moves.in_between(11, 1) == [11, 12, 13, 14, 15]
    assert moves.in_between(18, 0) == moves.in_between(19, 1) == []


def test_every_draft_of_the_made_up_league_is_read(book, known):
    assert len(known.drafts) == len(tables.games(book.ws))
    for draft in known.drafts:
        last = draft[-1].position
        assert len({m.champion for m in draft}) == len(moves.ORDER)
        assert last.turn == 19
        assert sum(map(len, last.roles)) == 1
        for m in draft:
            assert not m.position.shut[m.champion]


def test_forecasts_are_chances(known, weights):
    for m in known.drafts[-1]:
        at = m.position
        if m.act == "pick":
            chance = known.next_pick(at, m.team, weights)
            assert chance.shape[0] == len(at.roles[m.team])
            assert chance.sum() == pytest.approx(1)
            assert not chance[:, at.shut].any()
            gone = known.gone(at, m.team, weights)
            assert ((gone >= 0) & (gone < 1)).all()
            assert gone.any() == bool(moves.in_between(at.turn, m.team))
        elif at.turn >= moves.SECOND_BANS:
            assert known.next_ban(at, m.team, weights).sum() == pytest.approx(1)


def test_what_happens_on_a_day_does_not_change_its_forecast(book, known):
    """The last drafts are turned upside down: the day they are played on knows nothing of it, the next one does."""
    day = known.drafts[-1][0].position.day
    altered = moves.Moves(book.ws, book.picks, book.pick_settings)
    altered.drafts = [
        [replace(m, champion=(m.champion + 7) % len(m.position.shut)) for m in d] if d[0].position.day >= day else d
        for d in known.drafts
    ]
    for name in ("role", "early", "ban", "lately"):
        np.testing.assert_array_equal(getattr(altered.on(day), name), getattr(known.on(day), name))
    for name in ("early", "ban", "lately"):
        assert not np.array_equal(getattr(altered.on(day + 1), name), getattr(known.on(day + 1), name))


def test_five_names_beat_the_five_commonest_ones(book, known, weights):
    """In the made-up league players and teams have tastes that a list of the commonest picks does not know."""
    picks = [m for m in known.between(book.season.scored_from, book.season.refits[-1]) if m.act == "pick"]
    found = moves._five_names(known, picks, weights)
    assert found["ours"]["mean"] > found["lately"]["mean"]
    wait = moves._can_it_wait(known, picks, weights)
    assert wait["loss"] < wait["turn_alone"]
    for band in wait["bands"]:
        assert band["came"] == pytest.approx(band["said"], abs=0.08)


def test_late_bans_are_aimed_at_open_roles(known, weights):
    """Close the roles one by one: a champion that only fits a closed one is no longer worth a ban."""
    ban = next(m for m in known.drafts[-1] if m.act == "ban" and m.position.turn == moves.SECOND_BANS)
    other = 1 - ban.team
    for role in ban.position.roles[other]:
        roles = [ban.position.roles[ban.team]] * 2
        roles[other] = (role,)
        chance = known.next_ban(replace(ban.position, roles=tuple(roles)), ban.team, weights)
        favourite = known.taste(ban.position, other, role).argmax()
        assert chance[favourite] > known.next_ban(ban.position, ban.team, weights)[favourite]


def test_learned_weights_explain_choices_better_than_a_guess(book, known):
    """Which part counts most depends on the league. That learning finds the better weights does not."""
    start, middle = book.season.scored_from, book.season.refits[1]
    learned = known.learn(known.between(start, middle))

    def surprise(weights: moves.Weights) -> float:
        rows = [m for m in known.between(start, middle) if m.act == "pick"]
        return -np.mean([np.log(known.next_pick(m.position, m.team, weights).sum(0)[m.champion]) for m in rows])

    assert surprise(learned) < surprise(moves.Weights((1, 1, 1), (1, 1, 1), (1, 1)))
    assert surprise(learned) < surprise(moves.Weights((0, 1, 0), (0, 1, 0), (1, 0)))
