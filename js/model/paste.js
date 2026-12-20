// Reads lines that were copied from Excel, Google Sheets, a CSV file or a chat. Finds the text and the count in each.
//
// Real sheets are messy: 7/10, 7 of 10, 7 out of 10, 70%, 0.7, 70% (20), two columns, 14-6, decimal commas. And Excel
// turns 7/10 into the 10th of July. That can be undone, because something cannot happen more often than there are games.

/**
 * @typedef {object} PastedRow
 * @property {string} text the line without its numbers
 * @property {string} raw what was pasted
 * @property {number | null} share 0 to 1, null if no number was found
 * @property {number | null} times
 * @property {number | null} games null if the sheet gives only a percentage
 * @property {"count" | "percent" | "date" | "columns" | "record" | "none"} read how the number was written
 */

const MOST_GAMES = 400;
const GAMES = /^(?:#\s*)?(?:games?|gp|g|n|total|sample|maps?|of|out of)\b/;
const TIMES = /^(?:#\s*)?(?:count|times|happened|yes|hits?|occurrences|k|x|wins?|w)\b/;
const LOSSES = /^(?:loss|losses|l)\b/;
const RATE = /%|rate|share|pct|percent|freq/;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/**
 * @param {string} text
 * @returns {PastedRow[]}
 */
export function parseSheet(text) {
  const rows = toCells(text).filter((cells) => cells.some((cell) => cell !== ""));
  const at = headerRow(rows);
  const header = at < 0 ? null : rows[at].map((cell) => cell.toLowerCase());
  return rows.filter((_, i) => i !== at).map((cells) => parseRow(cells, header));
}

// --- cells -----------------------------------------------------------------------------------------------------------
/**
 * @param {string} text
 * @returns {string[][]}
 */
export function toCells(text) {
  const clean = text.replace(/\r\n?/g, "\n").replace(/[\u00a0\u2007\u202f]/g, " ");
  const lines = clean.split("\n").filter((line) => line.trim() !== "");
  let separator = null;
  if (clean.includes("\t")) separator = "\t";
  else {
    // a CSV file has the same number of separators in (nearly) every line; a comma in a sentence does not count
    for (const candidate of [";", ","]) {
      const counts = lines.map((line) => outsideQuotes(line).split(candidate).length - 1);
      const most = counts.reduce((largest, n) => Math.max(largest, n), 0);
      if (lines.length > 1 && most > 0 && counts.filter((n) => n === most).length >= 0.7 * lines.length) {
        separator = candidate;
        break;
      }
    }
  }
  const rows = separator ? splitCells(clean, separator) : lines.map((line) => [line]);
  return rows.map((cells) => cells.map((cell) => cell.trim()));
}

/** @param {string} line */
const outsideQuotes = (line) => line.replace(/"(?:[^"]|"")*"/g, "");

/**
 * Cells may be quoted, and a quoted cell may contain the separator, quotes and line breaks.
 * @param {string} text
 * @param {string} separator
 */
function splitCells(text, separator) {
  /** @type {string[][]} */
  const rows = [[]];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c === "\n" ? " " : c;
    } else if (c === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else if (c === separator) {
      rows[rows.length - 1].push(cell);
      cell = "";
    } else if (c === "\n") {
      rows[rows.length - 1].push(cell);
      rows.push([]);
      cell = "";
    } else cell += c;
  }
  rows[rows.length - 1].push(cell);
  return rows;
}

/**
 * Where the columns are named: often the first row, sometimes below a title.
 * @param {string[][]} rows
 */
function headerRow(rows) {
  const names = (/** @type {string} */ cell) =>
    [GAMES, TIMES, LOSSES, RATE].some((p) => p.test(cell.toLowerCase()));
  const top = rows.slice(0, 4).map((row, i) => isHeader(row, rows.slice(i + 1)));
  const clear = top.findIndex((yes, i) => yes && rows[i].some(names));
  return clear >= 0 ? clear : top[0] ? 0 : -1;
}

/**
 * A row without numbers above rows with numbers.
 * @param {string[]} row
 * @param {string[][]} below
 */
function isHeader(row, below) {
  if (row.length < 2 || row.some((cell) => /\d\s*[/%]|\d{2,}/.test(cell) || /^\d+$/.test(cell))) return false;
  return below.some((cells) => cells.slice(1).some((cell) => /\d/.test(cell)));
}

// --- one row ---------------------------------------------------------------------------------------------------------
/**
 * @param {string[]} cells
 * @param {string[] | null} header
 * @returns {PastedRow}
 */
function parseRow(cells, header) {
  const raw = cells.filter(Boolean).join("  ");
  const first = cells[0] ?? "";
  // a running number in the first column is not a count
  const numbered =
    /^\d+[.)]?$/.test(first) &&
    !GAMES.test(header?.[0] ?? "") &&
    cells.slice(1).some((cell) => /[a-z]{3}/i.test(cell));
  const kept = cells.map((cell, i) =>
    i === 0 ? cell.replace(/^\s*(?:[-*\u2022\u2013>]+|\d+[.)])\s+/, "") : cell,
  );
  const used = numbered ? kept.slice(1) : kept;
  const names = numbered ? (header?.slice(1) ?? null) : header;
  const found = inCells(used, names) ?? {
    share: null,
    times: null,
    games: null,
    read: "none",
    text: textOf(used),
  };
  return /** @type {PastedRow} */ ({ ...found, raw });
}

/**
 * In a table the line stands before the count, and what follows is a note ("mostly on red side").
 * @param {string[]} cells
 * @param {number} count its column
 */
const besideCount = (cells, count) =>
  textOf(cells.slice(0, count)) || textOf(cells.filter((_, k) => k !== count));

/**
 * Everything that is not a number, in reading order.
 * @param {string[]} cells
 */
const textOf = (cells) =>
  cells
    .filter((cell) => /[a-z]/i.test(cell))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * @param {string[]} cells
 * @param {string[] | null} header
 */
function inCells(cells, header) {
  // 1. a cell that holds nothing but a count: 7/10, 7 of 10, 14-6, or what Excel made of 7/10
  for (const [i, cell] of cells.entries()) {
    const record = /^\d+\s*W?\s*[-\u2013/]?\s*\d+\s*L?$/i.test(cell)
      ? winsAndLosses(cell, cells.join(" "))
      : null;
    const whole = countIn(cell, true) ?? dateAsCount(cell) ?? record;
    if (whole) return { ...whole, text: besideCount(cells, i) || textOf(cells) };
  }
  // 2. columns with numbers: a percentage and games, or times and games
  const columns = fromColumns(cells, header);
  if (columns) return columns;
  // 3. a count somewhere in a sentence
  for (const [i, cell] of cells.entries()) {
    const inside = countIn(cell, false);
    if (inside) return { ...inside, text: withoutParts(cells, i, [inside.part]) };
  }
  for (const [i, cell] of cells.entries()) {
    const percent = percentIn(cell);
    if (percent) return { ...percent, text: withoutParts(cells, i, percent.parts) };
    const record = winsAndLosses(cell, cell);
    if (record) return { ...record, text: withoutParts(cells, i, [record.part]) };
  }
  return null;
}

/**
 * The sentence without its numbers.
 * @param {string[]} cells
 * @param {number} i
 * @param {string[]} parts
 */
function withoutParts(cells, i, parts) {
  const rest = parts.reduce((cell, part) => cell.replace(part, " "), cells[i]);
  const cleaned = (/** @type {string} */ text) =>
    text
      .replace(/[([{]\s*[)\]}]/g, " ")
      .replace(/\s+([,.;:)])/g, "$1")
      .replace(/^[\s:=,;)]+|[\s:=,;(\u2013-]+$/g, "")
      .replace(/\s+/g, " ")
      .trim();
  return cleaned(textOf([...cells.slice(0, i), rest])) || cleaned(textOf(cells.slice(i + 1)));
}

const possible = (/** @type {number} */ times, /** @type {number} */ games) =>
  games >= 1 && games <= MOST_GAMES && times >= 0 && times <= games;

/**
 * 7/10, 7 of 10, 7 out of 10, 7 in 10, 7 von 10.
 * @param {string} cell
 * @param {boolean} alone
 */
function countIn(cell, alone) {
  const pattern =
    /(?<![\d.,/:])(\d{1,3})\s*(?:\/|\\|\bout of\b|\bof\b|\bin\b|\bvon\b|\baus\b|\bde\b|\bsur\b)\s*(?:the\s+|their\s+)?(?:last\s+|past\s+)?(\d{1,3})(?![\d/]|[.,]\d|:\d)(?:\s*(?:games?|maps?|g)\b)?/gi;
  for (const match of cell.matchAll(pattern)) {
    const [times, games] = [Number(match[1]), Number(match[2])];
    const rest = cell
      .replace(match[0], "")
      .replace(/[()[\]=~,;:]|\d+(?:[.,]\d+)?\s*%/g, "")
      .trim();
    if (possible(times, games) && (!alone || rest === ""))
      return { share: times / games, times, games, read: "count", part: match[0] };
  }
  return null;
}

/**
 * 70%, 70 %, 66,7%, 70% (20 games), 70% of 20, 70% of games, 70% n=20.
 * @param {string} cell
 */
function percentIn(cell) {
  const match = cell.match(
    /(?<![\d.,])(\d{1,3}(?:[.,]\d+)?)\s*%(?:\s+of\s+(?:the\s+|their\s+)?(?:games|maps|time|drafts)\b)?/i,
  );
  if (!match) return null;
  const share = Number(match[1].replace(",", ".")) / 100;
  if (share > 1) return null;
  const found = gamesIn(cell.replace(match[0], " "));
  return {
    share,
    games: found?.games ?? null,
    times: found ? Math.round(share * found.games) : null,
    read: "percent",
    parts: [match[0], found?.part ?? ""],
  };
}

/**
 * "20 games", "(20)", "n=20", "over 20", "of 20".
 * @param {string} text
 */
function gamesIn(text) {
  const match =
    text.match(/\(?\bn\s*[=:]\s*(\d{1,3})\b\)?/i) ??
    text.match(/(?:\b(?:of|over|from|in|last)\s+)*\b(\d{1,3})\s*(?:games?|maps?|g)\b/i) ??
    text.match(/[([]\s*(\d{1,3})\s*[)\]]/) ??
    text.match(
      /\b(?:of|over|from|in|last)\s+(?:the\s+)?(?:last\s+)?(\d{1,3})\b(?!\s*(?:min|sec|s\b|m\b|:))/i,
    );
  const games = match ? Number(match[1]) : 0;
  return match && games >= 1 && games <= MOST_GAMES ? { games, part: match[0] } : null;
}

/**
 * Excel and Google Sheets read 7/10 as a date and show 10-Jul, 7-Oct, 07/10/2026 or 2026-07-10. Which
 * number was which depends on the country, but the smaller one must be how often it happened.
 * @param {string} cell
 */
function dateAsCount(cell) {
  const month = (/** @type {string} */ name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  /** @type {[number, number] | null} */
  let pair = null;
  let match = cell.match(/^(\d{1,2})[-. /]+([a-z]{3,9})\.?(?:[-. /,]+\d{2,4})?$/i);
  if (match && month(match[2])) pair = [Number(match[1]), month(match[2])];
  match = cell.match(/^([a-z]{3,9})\.?[-. /]+(\d{1,2})(?:[-. /,]+\d{4})?$/i);
  if (!pair && match && month(match[1])) pair = [month(match[1]), Number(match[2])];
  match = cell.match(/^(\d{1,2})[-./](\d{1,2})[-./](?:19|20)?\d{2}$/);
  if (!pair && match) pair = [Number(match[1]), Number(match[2])];
  match = cell.match(/^(?:19|20)\d{2}-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
  if (!pair && match) pair = [Number(match[1]), Number(match[2])];
  if (!pair) return null;
  const [times, games] = [Math.min(...pair), Math.max(...pair)];
  return { share: times / games, times, games, read: "date", part: cell };
}

/**
 * 14-6 or 14W 6L: wins and losses. Only where the line is about winning.
 * @param {string} cell
 * @param {string} line
 */
function winsAndLosses(cell, line) {
  const match = cell.match(
    /(?<![\d:])(\d{1,3})\s*(?:W\s*[-\u2013/]?\s*|[-\u2013]\s*)(\d{1,3})\s*L?(?![\d:%])/i,
  );
  if (!match || !/\bw(?:in|ins|on|r|\/l)?\b|\blose|\bloss|\brecord\b|\d\s*W/i.test(line)) return null;
  const [wins, games] = [Number(match[1]), Number(match[1]) + Number(match[2])];
  return possible(wins, games)
    ? { share: wins / games, times: wins, games, read: "record", part: match[0] }
    : null;
}

/**
 * @param {string[]} cells
 * @param {string[] | null} header
 */
function fromColumns(cells, header) {
  const numbers = cells
    .map((cell, i) => ({ i, name: header?.[i] ?? "", percent: cell.endsWith("%"), value: number(cell) }))
    .filter((c) => c.value !== null && (c.i > 0 || GAMES.test(c.name) || TIMES.test(c.name)))
    .map((c) => ({ ...c, value: /** @type {number} */ (c.value) }));
  if (!numbers.length) return null;
  const named = (/** @type {RegExp} */ pattern) => numbers.find((c) => pattern.test(c.name));
  const [games, times, losses] = [named(GAMES), named(TIMES), named(LOSSES)];
  const fraction = numbers.find((c) => c.value > 0 && c.value < 1);
  const rate = named(RATE) ?? numbers.find((c) => c.percent) ?? (numbers.length <= 2 ? fraction : undefined);
  const words = cells.map((cell, i) => (numbers.some((c) => c.i === i) ? "" : cell));
  const text = textOf(words.slice(0, numbers[0].i)) || textOf(words);
  const result = (
    /** @type {number} */ share,
    /** @type {number | null} */ k,
    /** @type {number | null} */ n,
  ) => ({
    share,
    times: k,
    games: n,
    read: "columns",
    text,
  });
  if (times && losses)
    return result(times.value / (times.value + losses.value), times.value, times.value + losses.value);
  if (times && games && possible(times.value, games.value))
    return result(times.value / games.value, times.value, games.value);
  if (rate) {
    const share = rate.percent || rate.value > 1 ? rate.value / 100 : rate.value;
    const other = games ?? numbers.find((c) => c !== rate && Number.isInteger(c.value) && c.value >= 1);
    if (share > 1) return null;
    const n = other && other.value <= MOST_GAMES ? other.value : null;
    return { ...result(share, n ? Math.round(share * n) : null, n), read: "percent" };
  }
  const whole = numbers.filter((c) => Number.isInteger(c.value));
  if (whole.length >= 2 && possible(whole[0].value, whole[1].value))
    return result(whole[0].value / whole[1].value, whole[0].value, whole[1].value);
  return null;
}

/**
 * A cell that is a number and nothing else.
 * @param {string} cell
 */
function number(cell) {
  const match = cell.match(/^(\d+(?:[.,]\d+)?)\s*(?:%|games?|g|x)?$/i);
  return match ? Number(match[1].replace(",", ".")) : null;
}
