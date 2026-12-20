import assert from "node:assert/strict";
import { test } from "node:test";
import { depth } from "../../js/model/depth.js";
import { openingTrios } from "../../js/model/rehearsal.js";

/** @import { Pool } from "../../js/types" */

const neutral = openingTrios(["A", "B", "C", "D", "E"], []);

/** @param {Record<string,number>[]} pools @returns {Pool[]} */
const team = (pools) => pools.map((games, i) => ({ name: `P${i}`, role: "mid", games }));

test("two players can each have two options and still lack a legal backup", () => {
  const d = depth(
    team([
      { Vi: 6, Poppy: 5 },
      { Vi: 8, Poppy: 5 },
    ]),
    [],
    neutral,
  );
  assert(d);
  assert.equal(d.floor, 0);
  assert.deepEqual(d.witness.group, [0, 1]);
  assert.equal(d.total, 1);
  assert.equal(d.ways, 2);
  assert.deepEqual(d.targets, [null]);
});

test("even a hypothetical reserve can be denied, so an empty role needs two", () => {
  const d = depth(team([{}, { Morgana: 9, Lux: 5 }]), [], neutral);
  assert(d);
  assert.equal(d.total, 2);
  assert.deepEqual(d.picks, [2, 0]);
  assert.equal(depth([], [], neutral), null);
  assert.equal(depth(team([{}]), [], []), null);
});

test("practice suggestions exclude prior picks, any shortlisted ban and any already qualifying champion", () => {
  const players = team([
    { A: 9, Ahri: 8, Lux: 6, Vi: 4, Annie: 3 },
    { Vi: 9, Ornn: 8, Shen: 7 },
  ]);
  const d = depth(players, ["Lux"], neutral);
  assert(d);
  assert.equal(d.floor, 4);
  assert.deepEqual(d.targets, ["Annie"]);
  assert.deepEqual(d.picks, [1, 0]);
});

test("a popular shared bottleneck must not crowd out support's only backup", () => {
  const d = depth(
    team([
      { A: 1, C: 1, H: 1 },
      { C: 1, D: 1, F: 1, I: 1 },
      { A: 1, F: 1 },
      { C: 1, D: 1, E: 1, F: 1, J: 1 },
      { C: 1, D: 1, E: 1, I: 1 },
    ]),
    [],
    neutral,
  );
  assert(d);
  assert.equal(d.ways, 1);
  assert.deepEqual(d.picks, [1, 0, 1, 0, 1]);
});

test("the history threshold and minimum allocation match direct enumeration of two-player pools", () => {
  const names = ["M", "N", "O", "P"];
  for (let mask = 0; mask < 256; mask++) {
    const players = team(
      [0, 1].map((i) =>
        Object.fromEntries(names.map((c, j) => [c, mask & (1 << (4 * i + j)) ? 1 + ((i + j) % 3) : 0])),
      ),
    );
    const d = depth(players, [], neutral);
    assert(d);
    const feasible = (minimum = 1, x = 0, y = 0) => {
      const pools = players.map((p, i) =>
        names
          .filter((c) => p.games[c] >= minimum)
          .concat(Array.from({ length: i ? y : x }, (_, j) => `new${i}-${j}`)),
      );
      return ["", ...pools.flat()].every((lost) =>
        pools[0].some((a) => a !== lost && pools[1].some((b) => b !== lost && b !== a)),
      );
    };
    const floor = [3, 2, 1].find((n) => feasible(n)) ?? 0;
    assert.equal(d.floor, floor);
    const solutions = [];
    for (const x of [0, 1, 2])
      for (const y of [0, 1, 2]) if (feasible(floor + 1, x, y)) solutions.push(x + y);
    assert.equal(d.total, Math.min(...solutions));
    assert.equal(d.ways, solutions.filter((n) => n === d.total).length);
    assert(feasible(floor + 1, d.picks[0], d.picks[1]));
  }
});
