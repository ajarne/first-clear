import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSheet, toCells } from "../../js/model/paste.js";

/** @param {string} text */
const one = (text) => {
  const [row] = parseSheet(text);
  return [row.text, row.times, row.games, row.share === null ? null : Math.round(row.share * 1000) / 10];
};

test("reads the ways people write a count", () => {
  for (const written of [
    "7/10",
    "7 / 10",
    "7 of 10",
    "7 out of 10",
    "7 in 10",
    "7 of the last 10",
    "7/10 games",
    "(7/10)",
    "70% (7/10)",
  ])
    assert.deepEqual(one(`Ban Vi\t${written}`), ["Ban Vi", 7, 10, 70], written);
});

test("finds a count inside a sentence", () => {
  assert.deepEqual(one("They ban Vi 7 of 10"), ["They ban Vi", 7, 10, 70]);
  assert.deepEqual(one("- first drake before 7:00: 12/20"), ["first drake before 7:00", 12, 20, 60]);
  assert.deepEqual(one("3. Kindling leaves mid before 6:00 (15 out of 20)"), [
    "Kindling leaves mid before 6:00",
    15,
    20,
    75,
  ]);
  assert.deepEqual(one("Opens topside in 14 of their last 20 games"), ["Opens topside in", 14, 20, 70]);
});

test("reads percentages with and without a number of games", () => {
  assert.deepEqual(one("Ban Vi\t70%"), ["Ban Vi", null, null, 70]);
  assert.deepEqual(one("Ban Vi\t70%\t20"), ["Ban Vi", 14, 20, 70]);
  assert.deepEqual(one("Ban Vi 70% (20 games)"), ["Ban Vi", 14, 20, 70]);
  assert.deepEqual(one("Ban Vi 70% n=20"), ["Ban Vi", 14, 20, 70]);
  assert.deepEqual(one("Ban Vi\t66,7 %\t15"), ["Ban Vi", 10, 15, 66.7]);
  assert.deepEqual(one("Ban Vi\t0.7\t20"), ["Ban Vi", 14, 20, 70]);
  assert.deepEqual(one("Ban Vi\t0,7"), ["Ban Vi", null, null, 70]);
});

test("undoes what Excel does to 7/10", () => {
  for (const cell of [
    "10-Jul",
    "10. Jul",
    "7-Oct",
    "Jul-10",
    "July 10",
    "07/10/2026",
    "10.07.2026",
    "2026-07-10",
    "7/10/26",
  ])
    assert.deepEqual(one(`Ban Vi\t${cell}`), ["Ban Vi", 7, 10, 70], cell);
  assert.equal(parseSheet("Ban Vi\t10-Jul")[0].read, "date");
  assert.deepEqual(one("Pick jungle first\t20-Dec"), ["Pick jungle first", 12, 20, 60]);
});

test("does not take a time or a date of a match for a count", () => {
  assert.deepEqual(one("First drake before 7:00"), ["First drake before 7:00", null, null, null]);
  assert.deepEqual(one("Scrim notes 3 October"), ["Scrim notes 3 October", null, null, null]);
});

test("reads columns by their names", () => {
  const rows = parseSheet("Habit\tTimes\tGames\tNote\nBan Vi\t7\t10\tthreat pick\nFirst drake\t12\t20\t");
  assert.deepEqual(
    rows.map((r) => [r.text, r.times, r.games]),
    [
      ["Ban Vi", 7, 10], // what follows the count is a note
      ["First drake", 12, 20],
    ],
  );
  const shares = parseSheet("Games,Habit,Rate\n20,Ban Vi,35%\n18,First drake,61%");
  assert.deepEqual(
    shares.map((r) => [r.text, r.games, r.share]),
    [
      ["Ban Vi", 20, 0.35],
      ["First drake", 18, 0.61],
    ],
  );
  const wins = parseSheet("Champion\tW\tL\nAzir win rate\t7\t3");
  assert.deepEqual([wins[0].times, wins[0].games], [7, 10]);
});

test("finds the names of the columns below a title", () => {
  const rows = parseSheet(
    "Night Ferry, week 9,,\n#,Habit,Count,Games,Note\n1,Starts topside,14,20,red side\n2,Ban Vi,4,20,",
  );
  assert.deepEqual(
    rows.map((r) => [r.text, r.times, r.games]),
    [
      ["Night Ferry week 9", null, null],
      ["Starts topside", 14, 20],
      ["Ban Vi", 4, 20],
    ],
  );
});

test("reads percentages inside a sentence", () => {
  assert.deepEqual(one("take herald 25% of games"), ["take herald", null, null, 25]);
  assert.deepEqual(one("2) 65 % first dragon, n=20"), ["first dragon", 13, 20, 65]);
  assert.deepEqual(one("support first 3 picks 16 of their last 20"), ["support first 3 picks", 16, 20, 80]);
});

test("reads two plain columns, and ignores a running number in front", () => {
  assert.deepEqual(one("Ban Vi\t7\t10"), ["Ban Vi", 7, 10, 70]);
  assert.deepEqual(one("3\tBan Vi\t7\t10"), ["Ban Vi", 7, 10, 70]);
});

test("reads wins and losses only where the line is about winning", () => {
  assert.deepEqual(one("Kindling on Azir win rate 14-6"), ["Kindling on Azir win rate", 14, 20, 70]);
  assert.deepEqual(one("With Azir 14W 6L"), ["With Azir", 14, 20, 70]);
  assert.deepEqual(one("Patch 14-6 draft"), ["Patch 14-6 draft", null, null, null]);
});

test("keeps the text of rows without a number, so that nothing is lost silently", () => {
  const rows = parseSheet("DRAFT\nBan Vi\t7/10\n\nJUNGLE\nPaths bot\t12/20");
  assert.deepEqual(
    rows.map((r) => [r.text, r.read]),
    [
      ["DRAFT", "none"],
      ["Ban Vi", "count"],
      ["JUNGLE", "none"],
      ["Paths bot", "count"],
    ],
  );
});

test("refuses impossible counts", () => {
  assert.deepEqual(one("Ban Vi\t12/7"), ["Ban Vi", null, null, null]);
  assert.deepEqual(one("Ban Vi\t140%"), ["Ban Vi", null, null, null]);
  assert.deepEqual(one("Ban Vi\t3/0"), ["Ban Vi", null, null, null]);
});

test("understands quoted cells with line breaks, quotes and separators", () => {
  assert.deepEqual(toCells('"Ban Vi,\nsometimes ""late"""\t7/10\nFirst drake\t12/20'), [
    ['Ban Vi, sometimes "late"', "7/10"],
    ["First drake", "12/20"],
  ]);
  assert.deepEqual(toCells("Ban Vi;7/10\nFirst drake;12/20"), [
    ["Ban Vi", "7/10"],
    ["First drake", "12/20"],
  ]);
  assert.deepEqual(toCells("Ban Vi, Azir or Ryze 7/10"), [["Ban Vi, Azir or Ryze 7/10"]]);
});

test("survives anything", () => {
  for (const text of [
    "",
    "\n\n",
    "\t\t\t",
    '"',
    '"unfinished',
    "%%%",
    "7/10",
    "\u0000\ud83d\ude00",
    "a".repeat(50_000),
  ])
    assert.doesNotThrow(() => parseSheet(text), text.slice(0, 20));
  assert.deepEqual(parseSheet(""), []);
});
