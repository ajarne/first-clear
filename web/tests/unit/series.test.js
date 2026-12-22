// A whole Fearless series: what follows from what, and a draft that travels in a link.
import assert from "node:assert/strict";
import { test } from "node:test";
import { TURNS, turnOf } from "../../js/model/moves.js";
import {
  begun,
  clashes,
  follows,
  fresh,
  lengthOf,
  lineups,
  pack,
  pickedIn,
  playedLineups,
  reallyGone,
  unpack,
  versions,
} from "../../js/model/series.js";
import { readJson } from "./files.js";

/** @import { Role } from "../../js/types" */
/** @import { Drafted, SeriesDraft } from "../../js/model/series.js" */

const index = readJson("league/index.json");
const played = index.series.filter((/** @type {{ score?: unknown }} */ s) => s.score);
const series = readJson(`league/${played[0].id}.json`);
const champions = /** @type {string[]} */ (index.champions);

/** The same numbers in every run. */
function dice(seed = 7) {
  let state = seed;
  return (/** @type {number} */ n) => {
    state = (state * 48271) % 2147483647;
    return state % n;
  };
}

/**
 * @param {(n: number) => number} roll
 * @param {string[]} gone
 * @param {number} turns
 * @returns {Drafted}
 */
function anyGame(roll, gone, turns) {
  const first = /** @type {0 | 1} */ (roll(2));
  const open = champions.filter((c) => !gone.includes(c));
  const roles = [0, 1].map(() => /** @type {Role[]} */ (["top", "jng", "mid", "bot", "sup"]));
  const done = Array.from({ length: turns }, (_, turn) => {
    const { act, team } = turnOf(turn, first);
    if (act === "ban" && !roll(9)) return { champion: "", role: /** @type {const} */ ("") }; // a skipped ban
    const [champion] = open.splice(roll(open.length), 1);
    return {
      champion,
      role: act === "pick" ? roles[team].splice(roll(roles[team].length), 1)[0] : /** @type {const} */ (""),
    };
  });
  return { first, done, gone: null };
}

/** @param {number} seed @returns {SeriesDraft} */
function anySeries(seed) {
  const roll = dice(seed);
  const draft = fresh(series);
  const count = roll(draft.games.length + 1);
  for (let i = 0; i < count; i++) {
    const gone = draft.games.slice(0, i).flatMap(pickedIn);
    draft.games[i] = anyGame(roll, gone, i < count - 1 ? TURNS : roll(TURNS + 1));
    if (!roll(4)) draft.games[i].gone = champions.filter(() => !roll(12));
  }
  draft.mode = /** @type {const} */ (["likeliest", "chance", "me"])[roll(3)];
  return draft;
}

test("a draft comes back from a link as it was", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const draft = anySeries(seed);
    const text = pack(draft, champions);
    assert.match(text, /^[\w-]+$/, "nothing that an address would have to escape");
    assert.deepEqual(unpack(text, champions, series), draft, `series ${seed}`);
  }
});

test("a link for five whole games is short", () => {
  const roll = dice(3);
  const draft = fresh(series);
  draft.games.forEach((_, i) => {
    draft.games[i] = anyGame(roll, draft.games.slice(0, i).flatMap(pickedIn), TURNS);
  });
  assert.ok(pack(draft, champions).length < 190, String(pack(draft, champions).length));
});

test("a damaged link is refused, and so is one from other data", () => {
  const text = pack(anySeries(5), champions);
  assert.equal(unpack(text, champions.slice(1), series), null);
  const [a, b, ...rest] = champions;
  assert.equal(unpack(text, [b, a, ...rest], series), null, "the same names in another order");
  for (const wrong of ["", "x", "%%%", "AAAA", text.slice(0, -4), `${text}AA`, "x".repeat(400)])
    assert.equal(unpack(wrong, champions, series), null, wrong.slice(0, 20));
  let missed = 0;
  for (let i = 0; i < text.length; i++) {
    const other = text[i] === "A" ? "B" : "A";
    if (unpack(text.slice(0, i) + other + text.slice(i + 1), champions, series)) missed++;
  }
  assert.ok(missed <= 1, `${missed} of ${text.length} single changes went unnoticed`);
});

test("what is gone follows from the games before", () => {
  const draft = fresh(series);
  assert.deepEqual(follows(series, draft, 0), []);
  assert.deepEqual(follows(series, draft, 2), reallyGone(series, 2), "nothing drafted: as it was");
  assert.equal(reallyGone(series, 2).length, 20);

  // whoever drafts the first game goes on in their own series
  draft.games[0] = anyGame(dice(), [], TURNS);
  const own = pickedIn(draft.games[0]);
  assert.equal(own.length, 10);
  assert.deepEqual(follows(series, draft, 1), own);
  assert.deepEqual(follows(series, draft, 2), own, "the real second game does not count any more");
  draft.games[1] = anyGame(dice(), own, TURNS);
  assert.equal(follows(series, draft, 2).length, 20);
});

test("what was entered by hand stays gone in all later games", () => {
  const draft = fresh(series);
  const byHand = champions.slice(0, 10);
  draft.games[1].gone = byHand;
  // nothing is drafted: the real second game comes on top
  const second = reallyGone(series, 2).slice(10);
  assert.deepEqual(new Set(follows(series, draft, 2)), new Set([...byHand, ...second]));
  assert.deepEqual(
    follows(series, draft, 1),
    reallyGone(series, 1),
    "but not before the game they were entered for",
  );
  draft.games[1].done = anyGame(dice(), byHand, TURNS).done;
  draft.games[1].first = anyGame(dice(), byHand, TURNS).first;
  assert.deepEqual(follows(series, draft, 2), [...byHand, ...pickedIn(draft.games[1])]);
  assert.deepEqual(follows(series, draft, 4), follows(series, draft, 2));
  // and a later pick of one of them is pointed out
  draft.games[2] = anyGame(dice(9), follows(series, draft, 2), TURNS);
  assert.deepEqual(clashes(series, draft, 2), []);
  const pick = draft.games[2].done.find((d) => d.role);
  assert.ok(pick);
  pick.champion = byHand[3];
  assert.deepEqual(clashes(series, draft, 2), [byHand[3]]);
});

test("a champion that is used twice after a change is found", () => {
  const draft = fresh(series);
  draft.games[0] = anyGame(dice(4), [], TURNS);
  draft.games[1] = anyGame(dice(5), pickedIn(draft.games[0]), TURNS);
  assert.deepEqual(clashes(series, draft, 1), []);
  const picks = draft.games[0].done.filter((d) => d.role);
  picks[0].champion = pickedIn(draft.games[1])[3];
  assert.deepEqual(clashes(series, draft, 1), [picks[0].champion]);
  assert.deepEqual(clashes(series, draft, 0), []);
  // whoever says by hand that it is open again wants it so
  draft.games[1].gone = pickedIn(draft.games[0]).filter((c) => c !== picks[0].champion);
  assert.deepEqual(clashes(series, draft, 1), []);
});

test("the ten picks stand in the order of the roles", () => {
  const [game] = series.games;
  const [ours, theirs] = playedLineups(game);
  assert.deepEqual([...ours, ...theirs].sort(), reallyGone(series, 1).sort());
  const done = game.draft.map((/** @type {any[]} */ a) => ({ champion: a[3], role: a[4] ?? "" }));
  assert.deepEqual(lineups(done, game.firstPick), [ours, theirs]);
  assert.deepEqual(lineups([], 0), [Array(5).fill(""), Array(5).fill("")]);
});

test("a browser may have kept nothing, or something that does not fit", () => {
  for (const saved of [null, 3, {}, { now: "Z", A: { games: [] } }, { now: "linked" }]) {
    const all = versions(series, saved);
    assert.equal(all.now, "A");
    assert.equal(all.A.games.length, lengthOf(series));
    assert.ok(!begun(all.A) && !("linked" in all));
  }
  const kept = { now: "B", B: anySeries(8) };
  assert.deepEqual(versions(series, JSON.parse(JSON.stringify(kept))).B, kept.B);
  assert.equal(versions(series, kept).now, "B");
});
