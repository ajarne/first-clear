// What is said about a line. Every sentence states counts or chances that are on the sheet or in the record.

/** @import { Landed, Pool, ScoreBook, SheetLine, Team } from "../types" */
import { capital, count, day, listed, percent, plural, points } from "../format.js";

/**
 * The parts of an id such as ban1:Vi.
 * @param {string} id
 * @returns {[kind: string, champion: string | null]}
 */
export function partsOf(id) {
  const at = id.indexOf(":");
  return at < 0 ? [id, null] : [id.slice(0, at), id.slice(at + 1)];
}

/** The champion lines in plain words. @type {Record<string, { one: string, many: string }>} */
const CHAMPION_KINDS = {
  ban1: { one: "Opening ban", many: "opening bans" },
  pick: { one: "Pick when open", many: "picks when open" },
  vs: { one: "Banned against them", many: "bans against a team" },
};

/**
 * Name of a kind of line, for menus and tables.
 * @param {ScoreBook} book
 * @param {string} kind
 */
export function kindName(book, kind) {
  if (CHAMPION_KINDS[kind]) return CHAMPION_KINDS[kind].one;
  const habit = book.vocabulary.habits[kind];
  if (!habit) return kind;
  const who = { top: "top laner", jng: "jungler", mid: "mid laner", bot: "bot laner", sup: "support" }[
    habit.about
  ];
  return capital(habit.says.replace("{who} ", who ? `${who} ` : ""));
}

const times = (/** @type {string} */ games) => [...games].filter((c) => c === "1").length;
const share = (/** @type {SheetLine} */ line) => line.times / Math.max(line.games, 1);

/**
 * Under a heading about Night Ferry the line reads "Ban Vi in phase one". A ban by the others reads "Face a
 * Vi ban", so that Night Ferry are the subject of every line.
 * @param {string} text
 * @param {string} team
 */
export function shortText(text, team) {
  const faced = text.match(/^Opponents ban (.*) against /);
  if (faced) return `Face ${/^[aeiou]/i.test(faced[1]) ? "an" : "a"} ${faced[1]} ban`;
  const own = text.startsWith(`${team} `) ? capital(text.slice(team.length + 1)) : text;
  return own.replace(" when it is open", " when open").replace(" is ahead in gold", " ahead in gold");
}

/**
 * Why a line stays in focus, or why not.
 * @param {SheetLine} line
 * @param {{ team: string, other: string, kept: number }} about
 */
export function reason(line, { team, other, kept }) {
  if (line.kept) return whyKept(line, other, kept);
  if (line.standsOut) return whyNot(line, team);
  return `${team} do this about as often as everybody else.`;
}

/**
 * @param {SheetLine} line
 * @param {string} other
 * @param {number} kept
 */
function whyKept(line, other, kept) {
  const soFar = line.soFar ?? "";
  const plan = `Plan on ${percent(line.expect)}, not on ${percent(share(line))}.`;
  const up = line.expect > line.league ? 1 : -1;
  const claimed = (share(line) - line.league) * up;
  if (line.alone !== undefined && (line.alone - line.league) * up < kept)
    return `Their own games alone point to ${percent(line.alone)}, which is close to the league. ${other} make the difference.`;
  const [last, before] = [soFar.slice(-10), soFar.slice(0, -10)];
  const newest = newestGames(soFar, line.league, up);
  if (claimed < 0) {
    const turned = `The sheet points the other way: ${line.times} of ${line.games} is ${up > 0 ? "less" : "more"} than the league.`;
    if (newest) return `${turned} But it happened in ${newest}, and new games count most.`;
    return line.alone === undefined
      ? `${turned} The season as a whole does not.`
      : `${turned} ${other} turn it around.`;
  }
  const now = times(last) / Math.max(last.length, 1);
  const recent = (now - line.league) * up;
  const earlier = (times(before) / Math.max(before.length, 1) - line.league) * up;
  if (!line.standsOut && recent > claimed && before.length && earlier < recent / 2)
    return `The sheet hides a change: ${times(last)} of the last ${last.length}, but ${times(before)} of the ${before.length} before that.`;
  if (!line.standsOut)
    return `Easy to miss: ${points(claimed)} points from the league do not stand out on a sheet. Over the season it happened in ${times(soFar)} of ${soFar.length} games.`;
  if (recent > 0) return `It holds up in recent games: ${times(last)} of the last ${last.length}. ${plan}`;
  return `There are enough games to believe a part of it. ${plan}`;
}

/**
 * "4 of the last 5", if the newest games point where the forecast does.
 * @param {string} games
 * @param {number} league
 * @param {number} up
 */
function newestGames(games, league, up) {
  for (const size of [5, 10]) {
    const last = games.slice(-size);
    if (last.length === size && (times(last) / size - league) * up > 0)
      return `${times(last)} of the last ${size}`;
  }
  return "";
}

/**
 * @param {SheetLine} line
 * @param {string} team
 */
function whyNot(line, team) {
  const onSheet = (line.soFar ?? "").slice(-line.games);
  const [last, before] = [onSheet.slice(-10), onSheet.slice(0, -10)];
  const now = times(last) / Math.max(last.length, 1);
  const [recent, recentGames] = line.recent ?? [0, 0];
  if (recentGames < 6)
    return `Old news: ${recentGames ? `only ${recentGames}` : "none"} of these games ${recentGames === 1 ? "is" : "are"} from the last 45 days${recent ? `, and it happened in ${recent}` : ""}.`;
  if (before.length >= 8 && Math.abs(now - line.league) < Math.abs(share(line) - line.league) / 2)
    return `Old news: ${times(before)} of the first ${before.length} games on the sheet, but ${times(last)} of the last ${last.length}.`;
  if (line.games < 14)
    return `Only ${plural(line.games, "game")}. That is not enough to tell ${team} from anybody else.`;
  return "It looks like a habit. But teams that stand out like this are close to the league again in the next match.";
}

/**
 * What the other team does to the number, and who of them plays the champion.
 * @param {SheetLine} line
 * @param {{ team: string, other: string, pool: Pool[], otherPool: Pool[] }} about pool: of the team the line is about
 */
export function opponentText(line, { team, other, pool, otherPool }) {
  const [kind, champion] = partsOf(line.id);
  const changed = line.alone !== undefined && percent(line.alone) !== percent(line.expect);
  const moves = changed
    ? `${other} ${line.expect > /** @type {number} */ (line.alone) ? "raise" : "lower"} it from ${percent(/** @type {number} */ (line.alone))} to ${percent(line.expect)}`
    : "";
  if (!champion) return changed ? `Only one side can have it. ${moves}.` : "";
  const players = (kind === "ban1" ? otherPool : pool)
    .filter((p) => p.games[champion])
    .sort((a, b) => b.games[champion] - a.games[champion])
    .map((p) => `${p.name} has ${plural(p.games[champion], "game")} on ${champion} this season`);
  const who = players.length
    ? `${players.join(", ")}.`
    : `Nobody in the ${kind === "ban1" ? other : team} lineup has played ${champion} this season.`;
  if (kind !== "ban1") return who;
  if (!changed || !line.aim) return changed ? `${moves}. ${who}` : who;
  const [pick, average, byPicks, byBans] = line.aim;
  const up = line.expect > /** @type {number} */ (line.alone) ? 1 : -1;
  const reasons = [];
  if (byPicks * up > 0.15) reasons.push(`they pick it ${comparedTo(pick / Math.max(average, 0.001))}`);
  if (byBans * up > 0.15)
    reasons.push(`others ban it against them ${up > 0 ? "more" : "less"} than against an average team`);
  return `${moves}${reasons.length ? `: ${reasons.join(", and ")}` : ""}. ${who}`;
}

/** @param {number} ratio */
function comparedTo(ratio) {
  if (ratio >= 9.5) return "many times as often as an average team";
  if (ratio >= 1.95)
    return `${ratio < 2.2 ? "twice" : `${ratio.toFixed(1)} times`} as often as an average team`;
  if (ratio < 0.3) return "much less than half as often as an average team";
  if (ratio < 0.55) return "half as often as an average team";
  return ratio > 1 ? "more often than an average team" : "less often than an average team";
}

/**
 * How lines of this kind did in the record.
 * @param {ScoreBook} book
 * @param {string} kind
 */
export function recordOf(book, kind) {
  const graded = book.kinds[kind]?.sheet;
  const name = CHAMPION_KINDS[kind]?.many;
  if (!graded) return "Lines of this kind have hardly ever stood out, so there is no record of them.";
  const lines = name
    ? `${count(graded.lines)} ${name} stood out`
    : `${count(graded.lines)} lines of this kind stood out`;
  const left = Math.round(graded.delivered * 100);
  const rest = left > 0 ? `delivered ${left}` : "delivered nothing";
  return `In the record ${lines}. They claimed ${points(graded.claimed)} points and ${rest}.`;
}

/**
 * How the lines of one sheet did in its series.
 * @param {SheetLine[]} lines
 * @returns {{ kept: Landed, aside: Landed }}
 */
export function seriesScore(lines) {
  return {
    kept: landed(
      lines.filter((l) => l.kept),
      (l) => l.expect,
    ),
    aside: landed(
      lines.filter((l) => l.standsOut && !l.kept),
      share,
    ),
  };
}
/**
 * @param {SheetLine[]} lines
 * @param {(line: SheetLine) => number} says
 * @returns {Landed}
 */
function landed(lines, says) {
  let [games, claimed, delivered] = [0, 0, 0];
  for (const line of lines)
    for (const result of line.results ?? "") {
      if (result === "-") continue;
      const distance = says(line) - line.league;
      games++;
      claimed += Math.abs(distance);
      delivered += Math.sign(distance) * (Number(result) - line.league);
    }
  return { games, claimed: claimed / Math.max(games, 1), delivered: delivered / Math.max(games, 1) };
}

/**
 * What to know before trusting a sheet: how old the newest known game is, and who is not where they were.
 * @param {Team} team
 * @param {string} before day of the match
 * @param {number} oldDays
 * @param {ScoreBook} book
 * @returns {string[]} sentences, none if all is well
 */
export function cautions(team, before, oldDays, book) {
  const found = [];
  const age = team.newest ? Math.round((Date.parse(before) - Date.parse(team.newest)) / 864e5) : null;
  if (age === null) found.push(`There is no game of ${team.name} on file this season.`);
  else if (team.newest && age > oldDays) {
    const seasons = Object.entries(book.old_games).sort().reverse();
    const held = seasons.map(
      ([year, { old }]) =>
        `claimed ${points(old.kept.claimed, 1)} points and delivered ${points(old.kept.delivered, 1)} in ${year}`,
    );
    found.push(
      `The newest game of ${team.name} on file is from ${day(team.newest)}, ${age} days earlier. Whatever changed since is missing here.`,
      `On sheets this old the lines in focus ${listed(held)}.`,
    );
  }
  const gone = Object.entries(team.elsewhere).map(([player, other]) => `${player} for ${other}`);
  if (gone.length >= 3) found.push(`Most of this five last played elsewhere: ${listed(gone)}.`);
  else if (gone.length) found.push(`Last played elsewhere: ${listed(gone)}.`);
  if (team.unseen.length) found.push(`There is no game of ${listed(team.unseen)} on file this season.`);
  return found;
}
