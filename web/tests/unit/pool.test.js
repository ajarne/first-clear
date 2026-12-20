import assert from "node:assert/strict";
import { test } from "node:test";
import { whatIsLeft } from "../../js/model/pool.js";

const games = { Zilean: 9, Ahri: 5, Lux: 4, Azir: 2, Galio: 1 };

test("the list has the open champions, and the banned ones struck out in their place", () => {
  const { rows, lost, total } = whatIsLeft(games, new Set(), new Set(["Ahri", "Vi"]), 2);
  assert.deepEqual(rows, [
    { champion: "Zilean", games: 9, banned: false },
    { champion: "Ahri", games: 5, banned: true },
    { champion: "Lux", games: 4, banned: false },
  ]);
  assert.deepEqual([lost, total], [5, 21]);
});

test("what was picked earlier in the series is lost, too, but not listed", () => {
  const { rows, lost } = whatIsLeft(games, new Set(["Zilean", "Azir"]), new Set(["Ahri"]), 5);
  assert.deepEqual(
    rows.map((r) => r.champion),
    ["Ahri", "Lux", "Galio"],
  );
  assert.equal(lost, 9 + 2 + 5);
});

test("a player without games has nothing to list", () => {
  assert.deepEqual(whatIsLeft({}, new Set(), new Set(["Vi"]), 4), { rows: [], lost: 0, total: 0 });
});
