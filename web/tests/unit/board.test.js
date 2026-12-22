// The draft board: whose turn it is, what is gone, and how a real draft is read.
import assert from "node:assert/strict";
import { test } from "node:test";
import { advisor, openingBans, positionAfter, recorded } from "../../js/model/board.js";
import { inBetween, TURNS, turnOf } from "../../js/model/moves.js";
import { readJson } from "./files.js";

/** @import { Role } from "../../js/types" */
const index = readJson("league/index.json");
const played = index.series.filter((/** @type {{ score?: unknown }} */ s) => s.score);
const series = readJson(`league/${played[0].id}.json`);

test("the order of a draft", () => {
  const order = Array.from({ length: TURNS }, (_, turn) => turnOf(turn, 0));
  assert.equal(
    order.map(({ act, team }) => `${act === "ban" ? "b" : "p"}${team}`).join(" "),
    "b0 b1 b0 b1 b0 b1 p0 p1 p1 p0 p0 p1 b1 b0 b1 b0 p1 p0 p0 p1",
  );
  for (const act of ["ban", "pick"])
    for (const team of [0, 1]) assert.equal(order.filter((t) => t.act === act && t.team === team).length, 5);
  // with the first pick on the other side everything is mirrored
  assert.deepEqual(
    order.map((t, turn) => t.team + turnOf(turn, 1).team),
    Array(TURNS).fill(1),
  );
});

test("what lies between two picks of a team", () => {
  assert.deepEqual(inBetween(6, 0, 0), [6, 7, 8]);
  assert.deepEqual(inBetween(7, 1, 0), [7, 8, 9, 10], "two picks in a row are one decision");
  assert.deepEqual(inBetween(11, 1, 0), [11, 12, 13, 14, 15]);
  assert.deepEqual(inBetween(10, 0, 0), [10, 11, 12, 13, 14, 15, 16]);
  assert.deepEqual(inBetween(18, 0, 0), [], "nothing can wait on the last pick");
  assert.deepEqual(inBetween(19, 1, 0), []);
  assert.deepEqual(inBetween(6, 1, 1), [6, 7, 8]);
});

test("a real draft can be read back, and every move has a chance", () => {
  const { graded } = advisor(index, series);
  const gone = /** @type {string[]} */ ([]);
  for (const [i, game] of series.games.entries()) {
    const done = recorded(game);
    assert.ok(done, `game ${i + 1}`);
    assert.deepEqual(
      done.map((d) => d.champion),
      game.draft.map((/** @type {any[]} */ a) => a[3]),
    );
    const start = { number: i + 1, first: game.firstPick, gone: [...gone] };
    for (const team of /** @type {const} */ ([0, 1])) {
      const moves = graded(start, done, team);
      assert.equal(moves.length, 10);
      for (const { chance, place, hit } of moves) {
        assert.ok(chance >= 0 && chance <= 1);
        assert.equal(hit, place >= 0 && place < 5);
      }
    }
    const end = positionAfter(start, done);
    assert.deepEqual(end.roles, [[], []]);
    gone.push(
      ...done.filter((_, turn) => turnOf(turn, game.firstPick).act === "pick").map((d) => d.champion),
    );
  }
});

test("a draft with a gap in it is not replayed", () => {
  const game = series.games[0];
  assert.equal(recorded(undefined), null);
  const withoutBan = { ...game, draft: game.draft.filter((/** @type {any[]} */ a) => a[0] !== 3) };
  assert.equal(recorded(withoutBan)?.[2].champion, "", "a skipped ban stays empty");
  const withoutPick = { ...game, draft: game.draft.filter((/** @type {any[]} */ a) => a[0] !== 7) };
  assert.equal(recorded(withoutPick), null);
  const swapped = { ...game, firstPick: 1 - game.firstPick };
  assert.equal(recorded(swapped), null);
});

const told = advisor(index, series);
const picked = series.games[0].draft.flatMap((/** @type {any[]} */ a) => (a[1] === "pick" ? [a[3]] : []));

/**
 * What the app says at one moment has to be possible.
 * @param {import("../../js/model/moves.js").Position} at
 */
function check(at) {
  const { act, team } = turnOf(at.turn, at.first);
  const names = told.expected(at);
  assert.ok(names.every((n, i) => !at.gone.has(n.champion) && (!i || names[i - 1].chance >= n.chance)));
  if (act === "ban") {
    const other = /** @type {0 | 1} */ (1 - team);
    assert.ok(told.wanted(at, other).every((w) => !at.gone.has(w.champion) && w.chance < 1));
    return;
  }
  const columns = told.choices(at, team);
  assert.deepEqual(
    columns.map((c) => c.role),
    at.roles[team],
  );
  const rows = columns.flatMap((c) => c.rows);
  assert.ok(rows.every((r) => !at.gone.has(r.champion)));
  assert.ok(
    rows.every((r) => (told.lastTurn(at) ? r.lost === null : Number(r.lost) >= 0 && Number(r.lost) < 1)),
  );
  assert.equal(told.urgent(columns, 1) === null, told.lastTurn(at) || rows.every((r) => !r.games));
  assert.ok(at.roles[team].includes(told.roleFor(at, team, names[0].champion)));
}

/**
 * @param {0 | 1} first
 * @param {() => number | null} luck
 */
function playOut(first, luck) {
  const start = { number: 2, first, gone: picked };
  /** @type {{ champion: string, role: Role | "" }[]} */
  const done = [];
  while (done.length < TURNS) {
    const at = positionAfter(start, done);
    check(at);
    const { champion, role } = told.choose(at, luck());
    assert.ok(!at.gone.has(champion), `${champion} is gone`);
    assert.equal(role === "", turnOf(at.turn, first).act === "ban");
    done.push({ champion, role });
  }
  assert.equal(new Set(done.map((d) => d.champion)).size, TURNS, "nobody is taken twice");
}

test("a whole draft against the forecast stays legal", () => {
  let seed = 7;
  const luck = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (const first of /** @type {const} */ ([0, 1])) {
    playOut(first, () => null);
    for (let i = 0; i < 5; i++) playOut(first, luck);
  }
});

test("opening bans leave out what is gone", () => {
  const [top] = openingBans(series, 1, new Set());
  assert.ok(!openingBans(series, 1, new Set([top.champion])).some((o) => o.champion === top.champion));
});
