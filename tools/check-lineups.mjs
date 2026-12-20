/** Exhaustively enumerate small invented pools as an independent check of draft decisions. */
import {
  rehearse,
  hardestBans,
  openingTrios,
  stressTest,
} from "../web/js/model/rehearsal.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
let state = 20261220;
const pick = (m) =>
  Math.floor(
    ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296) * m,
  );
const stats = {
  seed: state,
  cases: 0,
  assignments: 0,
  legalAlternatives: 0,
  banSubsets: 0,
  completeLineups: 0,
  noLineup: 0,
  fullSizeCases: 0,
  cascadingChanges: 0,
  stressPools: 0,
  stressTrios: 0,
  stressDenials: 0,
  stressAlternatives: 0,
};
// A role outweighs every possible count in these fixtures (at most five players, 25 games each).
const value = ([filled, games]) => filled * 1000 + games;
function oracle(P, out, counter) {
  const seen = new Set(out);
  let optimum = [-1, -1];
  function enumerate(i, filled, games) {
    if (i === P.length) {
      stats[counter]++;
      if (filled > optimum[0] || (filled === optimum[0] && games > optimum[1]))
        optimum = [filled, games];
      return;
    }
    enumerate(i + 1, filled, games);
    for (const name in P[i].games) {
      if (!P[i].games[name] || seen.has(name)) continue;
      seen.add(name);
      enumerate(i + 1, filled + 1, games + P[i].games[name]);
      seen.delete(name);
    }
  }
  enumerate(0, 0, 0);
  return optimum;
}
function check(P, out, answer) {
  const seen = new Set(out);
  const optimum = oracle(P, out, "legalAlternatives");
  const chosen = answer.champions.filter(Boolean);
  assert.equal(chosen.length, new Set(chosen).size);
  assert.equal(chosen.length, answer.filled);
  assert(chosen.every((c) => !seen.has(c)));
  assert.equal(P.length, answer.champions.length);
  let score = 0;
  for (let i = 0; i < P.length; i++) {
    const c = answer.champions[i];
    if (c !== null) {
      assert(P[i].games[c] > 0);
      score += P[i].games[c];
    }
  }
  assert.equal(score, answer.games);
  assert.deepEqual([answer.filled, answer.games], optimum);
  stats.assignments++;
  return value(optimum);
}
for (let trial = 0; trial < 10000; trial++) {
  const roles = ["top", "jng", "mid", "bot", "sup"].slice(
    0,
    trial % 3 ? 5 : pick(6),
  );
  const size = 1 + pick(7);
  const champions = Array.from({ length: size }, (_, i) => "pick" + i);
  const density = 5 + pick(96);
  const players = roles.map((role, i) => ({
    name: "P" + i,
    role,
    games: Object.fromEntries(
      champions
        .filter(() => pick(100) < density)
        .map((c) => [c, 1 + pick(trial % 4 ? 25 : 2)]),
    ),
  }));
  const gone = champions.filter(() => pick(8) === 0);
  const left = champions.filter((c) => !gone.includes(c));
  const bans = left.filter(() => pick(5) === 0).slice(0, 3);
  const { first, tests } = rehearse(players, gone, bans);
  const out = [...gone, ...bans];
  check(players, out, first);
  stats.cases++;
  if (players.length === 5) stats.fullSizeCases++;
  if (first.filled === 5) stats.completeLineups++;
  if (!first.filled) stats.noLineup++;
  assert.equal(tests.length, first.filled);
  assert.equal(new Set(tests.map((t) => t.denied)).size, tests.length);
  let previous = -1;
  for (const { denied, i, backup } of tests) {
    assert(denied && first.champions[i] === denied);
    const result = check(players, [...out, denied], backup);
    assert(result >= previous);
    previous = result;
    if (backup.champions.filter((c, k) => c !== first.champions[k]).length > 1)
      stats.cascadingChanges++;
  }
  const shortlist = champions.slice(0, 5);
  const priority = hardestBans(players, shortlist, gone);
  const choices = shortlist.filter((c) => !gone.includes(c));
  const score = (names) =>
    players.reduce(
      (sum, p) =>
        sum +
        Object.entries(p.games).reduce(
          (s, [name, n]) => s + (names.includes(name) ? n : 0),
          0,
        ),
      0,
    );
  assert.equal(priority.length, Math.min(3, choices.length));
  assert.equal(new Set(priority).size, priority.length);
  assert(priority.every((c) => choices.includes(c)));
  const total = score(priority);
  const report = stressTest(players, gone, openingTrios(shortlist, gone));
  assert.equal(!!report, choices.length >= 3);
  const byTrio = new Map();
  for (let mask = 0; mask < 2 ** choices.length; mask++) {
    const subset = choices.filter((_, k) => mask & (1 << k));
    if (subset.length !== priority.length) continue;
    assert(total >= score(subset));
    stats.banSubsets++;
    if (subset.length < 3) continue;

    // Test every remaining champion, even unassigned picks. A fully empty pool has value zero.
    const remaining = left.filter((c) => !subset.includes(c));
    const scores = remaining.map((c) => {
      stats.stressDenials++;
      return value(
        oracle(players, [...gone, ...subset, c], "stressAlternatives"),
      );
    });
    const minimum = scores.length ? Math.min(...scores) : 0;
    byTrio.set(subset.join(), minimum);
    const row = report.rows.find((r) => r.bans.join() === subset.join());
    assert(row);
    assert.equal(value([row.backup.filled, row.backup.games]), minimum);
    if (row.denied !== null) {
      assert(row.first.champions.includes(row.denied));
      assert.equal(scores[remaining.indexOf(row.denied)], minimum);
    } else assert.equal(row.first.filled, 0);
    stats.stressTrios++;
  }
  if (report) {
    stats.stressPools++;
    const ordered = [...byTrio.values()].sort((a, b) => a - b);
    assert.deepEqual(
      report.rows.map((r) => byTrio.get(r.bans.join())),
      ordered,
    );
    assert.equal(
      report.hardest.length,
      ordered.filter((s) => s === ordered[0]).length,
    );
    assert.deepEqual(report.top.bans, choices.slice(0, 3));
    const common = choices.filter((name) =>
      [...byTrio].every(
        ([key, score_]) => score_ > ordered[0] || key.split(",").includes(name),
      ),
    );
    assert.deepEqual(report.shared, common);
  }
}
if (process.argv.includes("--verify")) {
  const expected = new URL("../docs/lineups.json", import.meta.url);
  assert.deepEqual(stats, JSON.parse(readFileSync(expected, "utf8")));
}
console.log(JSON.stringify(stats, null, 2));
