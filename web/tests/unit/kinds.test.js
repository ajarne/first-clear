import assert from "node:assert/strict";
import { test } from "node:test";
import { championFinder, distance } from "../../js/model/champions.js";
import { lineReader } from "../../js/model/kinds.js";
import { readJson } from "./files.js";

const book = readJson("record.json");
const read = lineReader(book.champions);
const players = { Kindling: "mid", Sawdust: "jng", Origami: "sup", Mudpie: "bot", Rowboat: "top" };

/** @param {Record<string, string>} lines text to "kind", with "!" for the opposite and ":Champion" where one is named */
const all = (lines) => {
  for (const [text, wanted] of Object.entries(lines)) {
    const r = read(text, players);
    const got = `${r.opposite ? "!" : ""}${r.kind}${r.champion ? `:${r.champion}` : ""}`;
    assert.equal(got, wanted, text);
  }
};

test("finds champions by name, short name and with typos", () => {
  const find = championFinder([
    "Vi",
    "Xin Zhao",
    "Jarvan IV",
    "Kai'Sa",
    "K'Sante",
    "Cassiopeia",
    "Orianna",
    "Lee Sin",
    "Lux",
    "Bard",
    "Lillia",
  ]);
  for (const [text, name] of Object.entries({
    "ban vi early": "Vi",
    "J4 first pick": "Jarvan IV",
    "kaisa/ezreal bot": "Kai'Sa",
    "KSante blind": "K'Sante",
    "Cassiopiea ban": "Cassiopeia",
    "Ori when open": "Orianna",
    "xin zhao": "Xin Zhao",
    xinzhao: "Xin Zhao",
    "Lilia flex": "Lillia",
    "lee or vi": "Lee Sin",
  }))
    assert.equal(find(text)?.champion, name, text);
  for (const text of ["draft board", "first drake", "visits top", "they lead at 14", "invades early"])
    assert.equal(find(text), null, text);
  assert.equal(distance("orianna", "oriana", 2), 1);
  assert.equal(distance("abcd", "badc", 2), 2);
});

test("champion lines", () =>
  all({
    "Ban Vi": "ban1:Vi",
    "Cassiopeia ban first phase": "ban1:Cassiopeia",
    "Perma ban Nocturne": "ban1:Nocturne",
    "Vi banned against them": "vs:Vi",
    "Opponents ban Akali into them": "vs:Akali",
    "Gets Varus banned": "vs:Varus",
    "Pick Varus when open": "pick:Varus",
    "Kindling plays Azir": "pick:Azir",
    Azir: "pick:Azir",
    "J4 prio": "pick:Jarvan IV",
    "Win rate with Azir": "win:champion:Azir",
    "They win less when we ban Vi": "win:ban:Vi",
  }));

test("draft lines", () =>
  all({
    "Pick jungle first": "d_jng_first",
    "First pick jungle": "d_jng_first",
    "Support in first rotation": "d_sup_first3",
    "Pick bot in their first three": "d_bot_first3",
    "Counterpick top": "d_top_last",
    "Last pick mid": "d_mid_last",
    "R5 top": "d_top_last",
    "Two bans at mid in phase one": "d_ban1_mid",
    "Second phase bans on support": "d_ban2_sup",
    "Flex in first three picks": "d_flex3",
    "Take long to draft": "d_slow",
    "Use full timer on picks": "d_slow",
  }));

test("objective lines", () =>
  all({
    "First blood": "o_first_blood",
    FB: "o_first_blood",
    "First drake": "o_dragon1",
    "Take first dragon before 7": "o_dragon1_7",
    "Give drake for grubs": "o_trade",
    "2+ void grubs": "o_grubs",
    "Rift Herald": "o_herald",
    "first Nashor": "o_baron1",
    "First turret": "o_tower1",
    "First tower bot": "o_tower1_bot",
    "Gold lead at 15": "o_ahead_14",
    "Two players waiting at first dragon": "o_two_dragon",
    "Games over 32 min, late game team": "o_long",
    "Dragon soul": "null",
  }));

test("jungle lines, also the other way round", () =>
  all({
    "Sawdust starts topside": "j_start_top",
    "Starts bot side": "!j_start_top",
    "jgl full clears to bot": "j_start_top",
    "Paths topside": "!j_start_top",
    "First gank mid": "j_first_mid",
    "Level 3 gank": "j_visit_300",
    "Invades early": "j_invade_300",
    "invade between 3:00 and 6:00": "j_invade_600",
    "top crab before 4": "j_scut_top",
    "jungler resets before 3:45": "j_recall_345",
    "Sawdust kill participation before 8": "j_kp_800",
    "Sawdust plays mostly topside": "j_topside",
  }));

test("lane lines, with players by name", () =>
  all({
    "Kindling roams before 6": "m_roam_6",
    "mid leaves lane early": "m_roam_6",
    "Support roams before level 6": "s_leave_5",
    "Origami roams mid": "s_mid_10",
    "Mudpie dies before 10": "b_dead_10",
    "Rowboat ahead in gold at 10": "t_gold_10",
    "top laner dies early": "t_dead_10",
    "ADC mid by 13": "b_mid_13",
    "Mid takes side lane top": "m_side_top",
    "Kindling leans botside": "!m_topside",
    "Rowboat shops before 3:30": "t_recall",
  }));

test("phrases that were read wrongly once", () =>
  all({
    "Leave support for last": "d_sup_last",
    "first drag <7": "o_dragon1_7",
    FT: "o_tower1",
    "Slow drafters": "d_slow",
    "Invades blue buff at 3:30": "j_invade_600",
    "Bot lane pushes first 3 waves": "null",
    "Kindling priority at level 6": "null",
    "5v5 at dragon 3": "null",
    "Trade herald for drake": "null",
    "B1 Varus": "pick:Varus",
    "Sawdust full clear into bot gank": "j_start_top",
    "Ban Cassio phase 1": "ban1:Cassiopeia",
    "Ban Zorblax phase 1": "ban1",
    "Bot swaps mid early": "b_mid_13",
    "Bad vision around Baron": "null",
    "Vi flashes on cooldown": "pick:Vi",
    "Holds smite for the first drake": "null",
    "early drake stacking": "null",
    "First tower bot side": "o_tower1_bot",
    "Blind pick mid": "d_mid_first3",
    "Draft takes forever": "d_slow",
    "R1-R2 bot duo": "null",
  }));

test("says when it is only a guess, and when it does not know", () => {
  assert.equal(read("Ban Vi").sure, true);
  assert.equal(read("Ban Cassiopeia/Orianna first phase").sure, false);
  assert.equal(read("Blind pick mid").sure, false);
  assert.equal(read("Azir").sure, false);
  assert.equal(read("Paths bot").sure, false);
  assert.equal(read("Never take the first dragon").sure, false);
  assert.equal(read("B1 Varus").sure, false);
  assert.equal(read("Kindling roams top with herald", players).sure, false);
  for (const text of [
    "Nice guys",
    "Level 1 fight in river",
    "TP flank at second drake",
    "3 wards on dragon soul",
    "Win a lot",
  ]) {
    const { kind } = read(text);
    assert.equal(kind, null, text);
  }
});

test("every kind it can answer is in the record", () => {
  const known = new Set([...Object.keys(book.vocabulary.habits), ...Object.keys(book.vocabulary.champions)]);
  for (const text of [
    "Ban Vi",
    "First drake",
    "Starts topside",
    "Support roams",
    "Pick jungle first",
    "Two bans at mid",
  ])
    assert.ok(known.has(/** @type {string} */ (read(text).kind)), text);
});
