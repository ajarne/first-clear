import assert from "node:assert/strict";
import { test } from "node:test";
import { clock, day, percent, plural, points, signed } from "../../js/format.js";
import {
  cautions,
  kindName,
  opponentText,
  partsOf,
  reason,
  recordOf,
  seriesScore,
  shortText,
} from "../../js/model/words.js";
import { readJson } from "./files.js";

/** @import { SheetLine } from "../../js/types" */
/** @param {Partial<SheetLine>} changes @returns {SheetLine} */
const line = (changes) => ({
  id: "ban1:Vi",
  area: "Bans",
  text: "Night Ferry ban Vi in phase one",
  times: 15,
  games: 20,
  soFar: "1".repeat(15) + "0".repeat(5),
  recent: [8, 10],
  league: 0.3,
  expect: 0.45,
  ...changes,
});
const about = { team: "Night Ferry", other: "Paper Kites", kept: 0.05 };

test("numbers", () => {
  assert.equal(percent(0.449), "45%");
  assert.equal(points(0.2236), "22");
  assert.equal(points(-0.0281, 1), "\u22122.8");
  assert.equal(points(-0.001), "0");
  assert.equal(signed(0.0363), "+3.6");
  assert.equal(clock(245), "4:05");
  assert.equal(day("2026-10-03"), "3 October");
  assert.equal(plural(1, "game"), "1 game");
  assert.equal(plural(1200, "game"), "1,200 games");
  assert.deepEqual(partsOf("ban1:Vi"), ["ban1", "Vi"]);
  assert.deepEqual(partsOf("d_slow"), ["d_slow", null]);
});

test("the team is not repeated in every line", () => {
  assert.equal(shortText("Night Ferry ban Vi in phase one", "Night Ferry"), "Ban Vi in phase one");
  assert.equal(shortText("Opponents ban Akali against Night Ferry", "Night Ferry"), "Face an Akali ban");
  assert.equal(
    shortText("Night Ferry pick Twisted Fate when it is open", "Night Ferry"),
    "Pick Twisted Fate when open",
  );
  assert.equal(
    shortText("Kindling leaves mid before 6:00", "Night Ferry"),
    "Kindling leaves mid before 6:00",
  );
});

test("every case has its reason", () => {
  const kept = { kept: true, standsOut: true };
  assert.match(
    reason(line({ ...kept, alone: 0.31 }), about),
    /^Their own games alone point to 31%.* Paper Kites make the difference\.$/,
  );
  assert.match(
    reason(line({ kept: true, soFar: "0".repeat(20) + "1111110000", times: 6 }), about),
    /hides a change: 6 of the last 10, but 0 of the 20/,
  );
  assert.match(
    reason(line({ kept: true, soFar: "0101010101".repeat(2), times: 8, expect: 0.36 }), about),
    /^Easy to miss: 10 points .* in 10 of 20 games\.$/,
  );
  assert.match(
    reason(line({ kept: true, soFar: "0".repeat(16) + "1111", times: 4 }), about),
    /points the other way: 4 of 20 is less than the league\. But it happened in 4 of the last 5/,
  );
  assert.match(reason(line(kept), about), /Plan on 45%, not on 75%/);
  assert.match(
    reason(line({ standsOut: true, recent: [0, 0] }), about),
    /none of these games are from the last 45 days/,
  );
  assert.match(
    reason(line({ standsOut: true, recent: [1, 3] }), about),
    /only 3 of these games are .* happened in 1\.$/,
  );
  assert.match(
    reason(line({ standsOut: true, soFar: "1".repeat(12) + "0001001010" }), about),
    /10 of the first 10 games on the sheet, but 3 of the last 10/,
  );
  assert.match(
    reason(line({ standsOut: true, games: 9, times: 6, soFar: "111111000", recent: [6, 9] }), about),
    /^Only 9 games/,
  );
  assert.match(reason(line({}), about), /as often as everybody else/);
});

test("the other team and its players are named", () => {
  const pools = {
    pool: [],
    otherPool: [{ role: /** @type {const} */ ("jng"), name: "Oatcake", games: { Vi: 4 } }],
  };
  const text = opponentText(line({ alone: 0.35, aim: [0.4, 0.2, 0.5, 0.3] }), { ...about, ...pools });
  assert.equal(
    text,
    "Paper Kites raise it from 35% to 45%: they pick it twice as often as an average team, and others ban it against them more than against an average team. Oatcake has 4 games on Vi this season.",
  );
  assert.match(
    opponentText(line({ id: "pick:Vi" }), { ...about, ...pools }),
    /^Nobody in the Night Ferry lineup/,
  );
  assert.equal(
    opponentText(line({ id: "o_herald", alone: 0.4 }), { ...about, ...pools }),
    "Only one side can have it. Paper Kites raise it from 40% to 45%.",
  );
});

test("a series is counted game by game, games that do not apply are left out", () => {
  const { kept, aside } = seriesScore([
    line({ kept: true, results: "110-" }),
    line({ standsOut: true, results: "0000" }),
    line({ results: "1111" }),
  ]);
  assert.equal(kept.games, 3);
  assert.ok(Math.abs(kept.delivered - (2 / 3 - 0.3)) < 1e-9);
  assert.equal(aside.games, 4);
  assert.ok(Math.abs(aside.delivered + 0.3) < 1e-9);
});

test("every kind of line has a name, and the record speaks about it", () => {
  const book = readJson("record.json");
  for (const kind of Object.keys(book.kinds)) {
    assert.ok(!kindName(book, kind).includes("{who}"), kind);
    assert.match(recordOf(book, kind), /^(In the record|Lines of this kind)/);
  }
  assert.equal(kindName(book, "ban1"), "Opening ban");
});

test("old and changed opponents are named", () => {
  const book = readJson("record.json");
  /** @param {Partial<import("../../js/types").Team>} changes */
  const team = (changes) => ({
    name: "Old Oak",
    lineup: /** @type {any} */ ({}),
    newest: "2030-05-01",
    elsewhere: {},
    unseen: [],
    ...changes,
  });
  const say = (/** @type {Parameters<typeof team>[0]} */ changes) =>
    cautions(team(changes), "2030-05-20", 30, book).join(" ");
  assert.equal(say({}), "");
  assert.equal(say({ newest: "2030-04-20" }), "", "30 days are still fine");
  assert.match(
    say({ newest: "2030-03-01" }),
    /^The newest game of Old Oak on file is from 1 March, 80 days earlier\. .* claimed [\d.]+ points and delivered [\d.]+ in 2026 and claimed/,
  );
  assert.equal(say({ newest: null }), "There is no game of Old Oak on file this season.");
  assert.equal(say({ elsewhere: { Acorn: "Tin Drums" } }), "Last played elsewhere: Acorn for Tin Drums.");
  assert.match(
    say({ elsewhere: { A: "X", B: "X", C: "Y" } }),
    /^Most of this five last played elsewhere: A for X, B for X and C for Y\.$/,
  );
  assert.equal(say({ unseen: ["Acorn"] }), "There is no game of Acorn on file this season.");
});
