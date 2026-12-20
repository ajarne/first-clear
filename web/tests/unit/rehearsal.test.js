import assert from "node:assert/strict";
import { test } from "node:test";
import { hardestBans, lineup, openingTrios, rehearse, stressTest } from "../../js/model/rehearsal.js";
import { readJson } from "./files.js";

/** @import { Pool, Index, SeriesFile } from "../../js/types" */

/** @type {Pool[]} */
const sample = [
  { role: "top", name: "A", games: { Poppy: 40, Gnar: 2 } },
  { role: "jng", name: "B", games: { Poppy: 3, Vi: 8 } },
  { role: "mid", name: "C", games: { Ahri: 2, Annie: 1 } },
];

test("a denial can force a flex swap even when two familiar picks would score more than three", () => {
  const { first, tests } = rehearse(sample, [], []);
  assert.deepEqual(first, { filled: 3, games: 50, champions: ["Poppy", "Vi", "Ahri"] });
  assert.equal(tests[0].denied, "Vi");
  assert.deepEqual(tests[0].backup, { filled: 3, games: 7, champions: ["Gnar", "Poppy", "Ahri"] });
  assert.equal(tests[2].denied, "Ahri");
});

test("players without a distinct pick get no invented history", () => {
  const { first, tests } = rehearse(sample, ["Gnar"], ["Vi", "Annie", "Ahri"]);
  assert.deepEqual(first.champions, ["Poppy", null, null]);
  assert.equal(tests.length, 1);
  assert.equal(tests[0].backup.filled, 0);
  assert.deepEqual(rehearse([], [], []).tests, []);
});

test("three bans cover the most past picks from the shortlist, counting both sides of a flex", () => {
  assert.deepEqual(hardestBans(sample, ["Gnar", "Annie", "Vi", "Ahri", "Poppy"], ["Gnar"]), [
    "Poppy",
    "Vi",
    "Ahri",
  ]);
});

test("a one-game backup can matter more than twenty past games when a second pick is taken", () => {
  /** @type {Pool[]} */
  const players = [
    { role: "mid", name: "A", games: { Zed: 25, Ahri: 24, Annie: 20, Veigar: 18, Corki: 15 } },
    { role: "jng", name: "B", games: { Poppy: 4, Vi: 1 } },
  ];
  const shortlist = ["Zed", "Ahri", "Annie", "Vi", "Gnar"];
  const trios = openingTrios(shortlist, []);
  const report = stressTest(players, [], trios);
  assert(report);
  assert.equal(report.rows.length, 10);
  assert.deepEqual(report.top.bans, hardestBans(players, shortlist, []));
  assert.equal(report.top.backup.filled, 2);
  assert.equal(report.top.backup.games, 19);
  assert.equal(report.hardest.length, 1);
  assert.deepEqual(report.rows[0].bans, ["Zed", "Ahri", "Vi"]);
  assert.equal(report.rows[0].denied, "Poppy");
  assert.deepEqual(report.rows[0].backup.champions, ["Annie", null]);
});

test("rehearsing a shortlist drops repeats and earlier picks, preserves ties and handles empty pools", () => {
  const gone = ["Vi"];
  const trios = openingTrios(["Vi", "Ahri", "Gnar", "Ahri", "Annie", "Lux"], gone);
  assert.equal(trios.length, 4);
  assert(trios.every((names) => !names.includes("Vi") && new Set(names).size === 3));
  const report = stressTest([], gone, trios);
  assert(report);
  assert.deepEqual(
    report.rows.map((row) => row.bans),
    trios,
  );
  assert.equal(report.hardest.length, 4);
  assert.equal(report.rows[0].denied, null);
  assert.deepEqual(report.shared, []);
  assert.equal(stressTest(sample, gone, openingTrios(["Annie", "Gnar", "Vi"], gone)), null);
});

// Exhaustive oracle on three players with any of three shared champions and various game counts.
test("every small flex pool agrees with exhaustive assignment", () => {
  const names = ["A", "B", "C"];
  for (let mask = 0; mask < 512; mask++) {
    const players = sample.map((player, i) => ({
      ...player,
      games: Object.fromEntries(
        names.map((n, j) => [n, mask & (1 << (3 * i + j)) ? ((i * 5 + j * 3) % 7) + 1 : 0]),
      ),
    }));
    const best = lineup(players, new Set());
    let score = 0;
    for (const a of ["", ...names])
      for (const b of ["", ...names])
        for (const c of ["", ...names]) {
          const picks = [a, b, c].filter(Boolean);
          const legal = new Set(picks).size === picks.length;
          const total = [a, b, c].reduce(
            (sum, n, i) => sum + (n ? (players[i].games[n] ? 100 + players[i].games[n] : -1000) : 0),
            0,
          );
          score = Math.max(score, legal ? total : 0);
        }
    assert.equal(best.filled * 100 + best.games, score);
  }
});

test("every made-up series keeps unique legal picks, including backups in later games", () => {
  const index = /** @type {Index} */ (readJson("league/index.json"));
  for (const { id } of index.series) {
    const sheet = /** @type {SeriesFile} */ (readJson(`league/${id}.json`));
    /** @type {string[]} */
    const gone = [];
    for (const game of sheet.games) {
      for (const who of [0, 1]) {
        const players = sheet.pools[1 - who];
        const bans = game.draft.filter(([t, a, s]) => a === "ban" && s === who && t <= 6).map((a) => a[3]);
        const { first, tests } = rehearse(players, gone, bans);
        assert.equal(first.filled, tests.length);
        const verify = (/** @type {typeof first} */ plan, /** @type {string[]} */ other) => {
          const picks = plan.champions.filter((n) => n !== null);
          assert.equal(new Set(picks).size, plan.filled);
          assert(!picks.some((n) => [...gone, ...bans, ...other].includes(n)));
          assert.equal(
            plan.games,
            plan.champions.reduce((sum, c, i) => sum + (c ? players[i].games[c] : 0), 0),
          );
        };
        verify(first, []);
        tests.forEach(({ denied, backup }) => verify(backup, [denied]));
      }
      gone.push(...game.draft.filter(([, a]) => a === "pick").map((a) => a[3]));
    }
  }
});
