// What becomes of the lines somebody pasted. Nothing here guesses: a line gets a number only if its kind has a record.

/** @import { LeagueRates, Role, ScoreBook } from "../types" */
/** @import { PastedRow } from "./paste.js" */
/** @import { Reading } from "./kinds.js" */
import { percent, plural, points } from "../format.js";
import { parseSheet } from "./paste.js";
import { expectPasted, fresh } from "./shrink.js";
import { kindName } from "./words.js";

/**
 * @typedef {object} Change what the person corrected
 * @property {string} [as] a kind, with ! in front for the reverse, "" for something else
 * @property {string} [champion]
 * @property {number} [league]
 * @property {number} [games]
 */
/**
 * @typedef {object} Checked one pasted line
 * @property {number} id its place in what was pasted
 * @property {string} text
 * @property {PastedRow["read"]} read
 * @property {string} as a kind, with ! in front for the reverse, "" if none fits
 * @property {string | null} champion
 * @property {boolean} sure false if the person should look at the reading
 * @property {number | null} share
 * @property {number | null} times
 * @property {number | null} games
 * @property {boolean} gamesGiven false if the sheet has only a percentage
 * @property {number | null} league
 * @property {number} believed share of the distance to the league that can be believed
 * @property {number | null} expect null if there is no forecast, then `why` says why
 * @property {boolean} kept
 * @property {string} why
 */

/** "Starts botside" is not a kind of its own, it is "starts topside" turned around. @type {Record<string, string>} */
const REVERSED = {
  j_start_top: "Jungler starts botside",
  j_topside: "Jungler plays more botside than topside",
  m_topside: "Mid laner leans botside",
  m_side_top: "Mid laner takes the bot side lane",
};
/** @type {Record<string, { name: string, record: keyof ScoreBook["dropped"]["win_rates"] }>} */
const WIN_RATES = {
  "win:champion": { name: "Win rate with a champion", record: "player_on_champion" },
  "win:ban": { name: "Win rate when a champion is banned", record: "champion_banned" },
  "win:side": { name: "Win rate on one side", record: "team_on_side" },
};
/** @type {Record<string, (champion: string) => string>} */
const CHAMPION_LINES = {
  ban1: (champion) => `Ban ${champion} in phase one`,
  pick: (champion) => `Pick ${champion} when it is open`,
  vs: (champion) => `Opponents ban ${champion} against them`,
};
export const needsChampion = (/** @type {string} */ as) => as in CHAMPION_LINES;

/**
 * What a line was taken for, in words.
 * @param {ScoreBook} book
 * @param {string} as
 * @param {string | null} [champion]
 */
export function readAs(book, as, champion) {
  if (!as) return "Something else";
  if (as in CHAMPION_LINES) return CHAMPION_LINES[as](champion ?? "a champion");
  if (as in WIN_RATES) return WIN_RATES[as].name;
  return as.startsWith("!") ? REVERSED[as.slice(1)] : kindName(book, as);
}

/**
 * Everything a line can be, for a menu.
 * @param {ScoreBook} book
 * @returns {{ area: string, kinds: [as: string, name: string][] }[]}
 */
export function choices(book) {
  const habits = Object.entries(book.vocabulary.habits);
  const areas = [...new Set(habits.map(([, h]) => h.area))];
  const name = (/** @type {string} */ as) => /** @type {[string, string]} */ ([as, readAs(book, as)]);
  return [
    { area: "Champions", kinds: Object.keys(CHAMPION_LINES).map(name) },
    ...areas.map((area) => ({
      area,
      kinds: habits
        .filter(([, h]) => h.area === area)
        .flatMap(([kind]) => (kind in REVERSED ? [name(kind), name(`!${kind}`)] : [name(kind)])),
    })),
    { area: "Win rates", kinds: Object.keys(WIN_RATES).map(name) },
  ];
}

/**
 * *
 * @param {string} text what was pasted
 * @param {object} with_
 * @param {ScoreBook} with_.book
 * @param {LeagueRates} with_.rates what an average team does
 * @param {(text: string, players?: Record<string, string>) => Reading} with_.read
 * @param {Record<string, Role>} with_.players
 * @param {number} with_.usualGames games behind a line that gives only a percentage
 * @param {Record<number, Change>} with_.changes by line
 * @param {number} with_.keep how far from the league a line must be to be kept
 * @returns {Checked[]}
 */
export function checkSheet(text, { book, rates, read, players, usualGames, changes, keep }) {
  return parseSheet(text).map((row, id) => {
    const change = changes[id] ?? {};
    const reading = read(row.text, players);
    const as = change.as ?? (reading.kind ? (reading.opposite ? "!" : "") + reading.kind : "");
    const champion = change.champion ?? reading.champion;
    const games = change.games ?? row.games ?? (row.share === null ? null : usualGames);
    const league = change.league ?? leagueRate(rates, as, champion);
    const line = {
      id,
      text: row.text || row.raw,
      read: row.read,
      as,
      champion,
      sure: change.as !== undefined || reading.sure,
      share: row.share,
      times: change.games === undefined ? row.times : null,
      games,
      gamesGiven: row.games !== null || change.games !== undefined,
      league,
      believed: 0,
      expect: /** @type {number | null} */ (null),
      kept: false,
      why: whyNoForecast(book, row, as, champion),
    };
    if (line.why || line.share === null || games === null || league === null) return line;
    const { believe, usual, peak } = book.paste;
    const enough = believe[as.replace("!", "")] ?? usual;
    const expect = expectPasted(line.share, games, league, enough, peak);
    const worth = fresh(games, peak);
    return { ...line, expect, believed: worth / (worth + enough), kept: Math.abs(expect - league) >= keep };
  });
}

/**
 * How often an average team does it.
 * @param {LeagueRates} rates
 * @param {string} as
 * @param {string | null} champion
 */
function leagueRate({ habits, champions }, as, champion) {
  if (as in CHAMPION_LINES) return champion ? (champions[as][champion] ?? 0) : null;
  const rate = habits[as.replace("!", "")];
  if (rate === undefined) return null;
  return as.startsWith("!") ? 1 - rate : rate;
}

/**
 * @param {ScoreBook} book
 * @param {PastedRow} row
 * @param {string} as
 * @param {string | null} champion
 */
function whyNoForecast(book, row, as, champion) {
  if (as in WIN_RATES) {
    const { lines, claimed, delivered } = book.dropped.win_rates[WIN_RATES[as].record];
    const left = Math.round(delivered * 100);
    return `Win rates like this do not last: ${plural(lines, "line")} claimed ${points(claimed)} points and delivered ${left > 0 ? left : "nothing"}.`;
  }
  if (row.share === null) return "There is no count in this line, such as 7/10 or 70%.";
  if (!as) return "No graded kind of line fits, so there is no record to lean on.";
  if (as in CHAMPION_LINES && !champion) return "Which champion?";
  return "";
}

/**
 * Why a pasted line is kept or not.
 * @param {Checked} line
 */
export function verdict(line) {
  if (line.expect === null || line.share === null || line.league === null) return line.why;
  const believed = `${percent(line.believed)} of the distance to the league`;
  const games = plural(line.games ?? 0, "game");
  if (line.kept)
    return `Plan on ${percent(line.expect)}, not on ${percent(line.share)}. From ${games} First Clear believes ${believed}.`;
  const left = Math.abs(line.expect - line.league);
  return `From ${games} First Clear believes ${believed}. That leaves ${left < 0.005 ? "nothing" : plural(Math.max(1, Math.round(left * 100)), "point")}, too little to plan on.`;
}

/**
 * The checked sheet as columns that can be pasted back into a spreadsheet, in the order they came.
 * @param {Checked[]} lines
 */
export function asColumns(lines) {
  const rows = lines.map((l) => [
    l.text,
    l.share === null ? "" : percent(l.share),
    l.expect === null || l.league === null ? "" : percent(l.league),
    l.expect === null ? "" : percent(l.expect),
    l.expect === null ? "no forecast" : l.kept ? "plan on it" : "do not plan on it",
  ]);
  return [["Line", "Sheet", "League", "Next game", "First Clear"], ...rows]
    .map((r) => r.join("\t"))
    .join("\n");
}
