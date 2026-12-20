import assert from "node:assert/strict";
import { test } from "node:test";
import { lineReader } from "../../js/model/kinds.js";
import { asColumns, checkSheet, choices, readAs, verdict } from "../../js/model/yours.js";
import { readJson } from "./files.js";

/** @import { ScoreBook } from "../../js/types" */
/** @import { Change } from "../../js/model/yours.js" */

/** @type {ScoreBook} */
const book = readJson("record.json");
const read = lineReader(book.champions);
/** @param {string} text @param {Record<number, Change>} [changes] @param {number} [usualGames] */
const check = (text, changes = {}, usualGames = 20) =>
  checkSheet(text, {
    book,
    rates: book.paste.now[book.home_league],
    read,
    players: { Kindling: "mid" },
    usualGames,
    changes,
    keep: 0.05,
  });

test("a messy sheet is read line by line", () => {
  const lines = check(
    [
      "Night Ferry\tCount",
      "JG starts bot\t9/10",
      "First drake before 7\t12-Jul",
      "Kindling roams\t70%",
      "Ban Cassio phase 1\t3/20",
      "Blue side win rate\t70%",
      "Bad vision\t6/10",
      "Play around top",
    ].join("\n"),
  );
  assert.deepEqual(
    lines.map((l) => l.as),
    ["!j_start_top", "o_dragon1_7", "m_roam_6", "ban1", "win:side", "", ""],
  );
  assert.deepEqual(
    lines.map((l) => l.expect !== null),
    [true, true, true, true, false, false, false],
  );
  assert.equal(lines[1].games, 12);
  assert.equal(lines[2].games, 20, "a percentage alone takes the usual number of games");
  assert.equal(lines[2].gamesGiven, false);
  assert.match(
    lines[4].why,
    /^Win rates like this do not last: 135 lines claimed 19 points and delivered nothing\.$/,
  );
  assert.match(lines[5].why, /no record/);
  assert.match(lines[6].why, /no count/);
});

test("a line never gets more certain than its kind, and never moves past the sheet or the league", () => {
  for (const { kinds } of choices(book))
    for (const [as] of kinds) {
      if (as.startsWith("win:")) continue;
      for (const games of [1, 5, 20, 80]) {
        const [line] = check(`x\t${games}/${games}`, { 0: { as, champion: "Vi" } });
        assert.ok(line.expect !== null && line.league !== null, as);
        assert.ok(line.expect >= line.league && line.expect < 1, `${as} ${games}`);
        const believe = book.paste.believe[as.replace("!", "")];
        assert.ok(line.believed <= book.paste.peak / 2 / (book.paste.peak / 2 + believe) + 1e-9, as);
      }
    }
});

test("the reverse of a line gives the reverse answer", () => {
  const [bot, top] = check("starts botside\t14/20\nstarts topside\t6/20");
  assert.ok(bot.expect !== null && top.expect !== null);
  assert.ok(Math.abs(bot.expect + top.expect - 1) < 1e-9);
});

test("corrections count", () => {
  const text = "Nashor thing\t16/20";
  assert.equal(check(text)[0].sure, false);
  const [line] = check(text, { 0: { as: "o_baron1", league: 0.4, games: 10 } });
  assert.equal(line.sure, true);
  assert.equal(line.league, 0.4);
  assert.equal(line.games, 10);
  assert.equal(line.times, null, "the count no longer fits the games");
  assert.equal(check(text, { 0: { as: "ban1" } })[0].why, "Which champion?");
  assert.match(check(text, { 0: { as: "" } })[0].why, /no record/);
});

test("the answer is said in words and goes back into a spreadsheet", () => {
  const lines = check("Slow drafters\t17/20\nFB\t11/20\nwho knows\t1/2");
  assert.match(verdict(lines[0]), /^Plan on \d+%, not on 85%\. From 20 games/);
  assert.match(verdict(lines[1]), /too little to plan on\.$/);
  const rows = asColumns(lines)
    .split("\n")
    .map((r) => r.split("\t"));
  assert.equal(rows.length, 4);
  assert.deepEqual(rows[2].slice(0, 2), ["FB", "55%"]);
  assert.deepEqual(
    rows.map((r) => r.at(-1)),
    ["First Clear", "plan on it", "do not plan on it", "no forecast"],
  );
});

test("every choice in the menu has a name", () => {
  for (const { kinds } of choices(book))
    for (const [as, name] of kinds) assert.ok(name && name === readAs(book, as), as);
});
