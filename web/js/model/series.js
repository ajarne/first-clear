// The drafts of a whole series, and what each one leaves for the next. No DOM.
import { TURNS, turnOf } from "./moves.js";

/** @import { PlayedGame, Role, SeriesFile } from "../types" */
/** @import { Done } from "./board.js" */
/** @typedef {"likeliest" | "chance" | "me"} Mode how the other team decides */
/** @typedef {{ first: 0 | 1, done: Done[], gone: string[] | null }} Drafted one game. gone: changed by hand, otherwise it follows from the games before */
/** @typedef {{ on: boolean, mode: Mode, games: Drafted[] }} SeriesDraft on: somebody is drafting right now */

const MODES = /** @type {Mode[]} */ (["likeliest", "chance", "me"]);
/** A series can be drafted in several ways, and one more may come with a link. */
export const VERSIONS = /** @type {const} */ (["A", "B", "C"]);
/** @typedef {"A" | "B" | "C" | "linked"} Version */
/** @typedef {{ now: Version, A: SeriesDraft, B: SeriesDraft, C: SeriesDraft, linked?: SeriesDraft }} Versions */
const ROLES = /** @type {Role[]} */ (["top", "jng", "mid", "bot", "sup"]);

/** How many games there can be. @param {SeriesFile} series */
export const lengthOf = (series) => 2 * series.odds.need - 1;

/** Nothing is drafted yet. @param {SeriesFile} series @returns {SeriesDraft} */
export const fresh = (series) => ({
  on: false,
  mode: "likeliest",
  games: Array.from({ length: lengthOf(series) }, (_, i) => ({
    first: series.games[i]?.firstPick ?? 0,
    done: [],
    gone: null,
  })),
});

/** Is anything drafted in it? @param {SeriesDraft | undefined} draft */
export const begun = (draft) => !!draft?.games.some((g) => g.done.length);

/**
 * What this browser has kept of a series. Anything that does not fit starts again.
 * @param {SeriesFile} series
 * @param {any} saved
 * @returns {Versions}
 */
export function versions(series, saved) {
  const fits = (/** @type {any} */ d) => d?.games?.length === lengthOf(series) && MODES.includes(d.mode);
  const [A, B, C] = VERSIONS.map((v) => (fits(saved?.[v]) ? saved[v] : fresh(series)));
  const linked = fits(saved?.linked) ? { linked: saved.linked } : {};
  const all = { A, B, C, ...linked };
  return { now: Object.hasOwn(all, saved?.now) ? saved.now : "A", ...all };
}

/** @param {Drafted | undefined} game */
export const pickedIn = (game) => game?.done.flatMap((d) => (d.role ? [d.champion] : [])) ?? [];

/** @param {PlayedGame | undefined} game */
const playedIn = (game) => game?.draft.flatMap((a) => (a[1] === "pick" ? [a[3]] : [])) ?? [];

/**
 * What was picked before a game, as it really happened.
 * @param {SeriesFile} series
 * @param {number} game 0 for the first
 */
export const reallyGone = (series, game) => series.games.slice(0, game).flatMap(playedIn);

/**
 * What is gone before a game because of the games before it. Whoever drafts an earlier game goes on in their own series,
 * and what somebody has entered by hand before one game is gone in all later ones, too.
 * @param {SeriesFile} series
 * @param {SeriesDraft} draft
 * @param {number} game 0 for the first
 */
export function follows(series, draft, game) {
  const before = draft.games.slice(0, game);
  const drafted = before.some((g) => g.done.length);
  const from = Math.max(
    0,
    before.findLastIndex((g) => g.gone),
  );
  const picks = before
    .slice(from)
    .flatMap((g, i) => (g.done.length ? pickedIn(g) : drafted ? [] : playedIn(series.games[from + i])));
  return [...new Set([...(before[from]?.gone ?? []), ...picks])];
}

/**
 * What nobody can pick in a game any more: what was entered by hand for it, otherwise what follows from the games before.
 * @param {SeriesFile} series
 * @param {SeriesDraft} draft
 * @param {number} game 0 for the first
 */
export const goneIn = (series, draft, game) => draft.games[game].gone ?? follows(series, draft, game);

/**
 * Champions of a game that were gone before it, after somebody went back and changed an earlier one.
 * @param {SeriesFile} series
 * @param {SeriesDraft} draft
 * @param {number} game 0 for the first
 */
export function clashes(series, draft, game) {
  const gone = new Set(goneIn(series, draft, game));
  return pickedIn(draft.games[game]).filter((c) => gone.has(c));
}

/**
 * The ten picks of a game in the order of the roles, ours first. Empty where nobody has picked yet.
 * @param {Done[]} done
 * @param {0 | 1} first
 */
export const lineups = (done, first) =>
  /** @type {[string[], string[]]} */ (
    [0, 1].map((team) =>
      ROLES.map(
        (role) =>
          done.find((d, turn) => d.role === role && turnOf(turn, first).team === team)?.champion ?? "",
      ),
    )
  );

/** The same for a game that was played. @param {PlayedGame} game */
export const playedLineups = (game) =>
  /** @type {[string[], string[]]} */ (
    [0, 1].map((team) =>
      ROLES.map(
        (role) => game.draft.find((a) => a[1] === "pick" && a[2] === team && a[4] === role)?.[3] ?? "",
      ),
    )
  );

// --- a link ------------------------------------------------------------------------------------------------------------
// A draft fits into the address: one byte for a champion, three bits for a role. There is no server to keep it.

const VERSION = 1;

/** @param {number[]} bytes */
const check = (bytes) => bytes.reduce((h, b) => (h * 31 + b + 1) & 255, 7);

/** A champion is only a number in a link, so both sides need the same list. @param {string[]} champions */
const listOf = (champions) => check([...champions.join()].map((c) => c.charCodeAt(0) & 255));

/**
 * @param {SeriesDraft} draft
 * @param {string[]} champions
 */
export function pack(draft, champions) {
  /** @type {number[]} */
  const bits = [];
  const put = (/** @type {number} */ value, /** @type {number} */ size) => {
    for (let i = size - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  put(VERSION, 4);
  put(listOf(champions), 8);
  put(MODES.indexOf(draft.mode), 2);
  put(draft.games.length, 3);
  for (const { first, done, gone } of draft.games) {
    put(first, 1);
    put(gone ? gone.length + 1 : 0, 8);
    for (const champion of gone ?? []) put(champions.indexOf(champion), 8);
    put(done.length, 5);
    for (const [turn, { champion, role }] of done.entries()) {
      put(champions.indexOf(champion) + 1, 8);
      if (turnOf(turn, first).act === "pick") put(ROLES.indexOf(/** @type {Role} */ (role)), 3);
    }
  }
  while (bits.length % 8) bits.push(0);
  const bytes = Array.from({ length: bits.length / 8 }, (_, i) =>
    bits.slice(i * 8, i * 8 + 8).reduce((byte, bit) => byte * 2 + bit, 0),
  );
  return btoa(String.fromCharCode(...bytes, check(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

/**
 * Reads what pack has written. Null for anything else: a damaged link, or one from other data.
 * @param {string} text
 * @param {string[]} champions
 * @param {SeriesFile} series
 * @returns {SeriesDraft | null}
 */
export function unpack(text, champions, series) {
  /** @type {number[]} */
  let bytes;
  try {
    bytes = [...atob(text.replaceAll("-", "+").replaceAll("_", "/"))].map((c) => c.charCodeAt(0));
  } catch {
    return null;
  }
  const sum = bytes.pop();
  if (!bytes.length || sum !== check(bytes)) return null;
  const bits = bytes.flatMap((byte) => Array.from({ length: 8 }, (_, i) => (byte >> (7 - i)) & 1));
  let at = 0;
  const take = (/** @type {number} */ size) => {
    let value = 0;
    for (let i = 0; i < size; i++) value = value * 2 + (bits[at++] ?? 0);
    return value;
  };
  if (take(4) !== VERSION || take(8) !== listOf(champions)) return null;
  const draft = fresh(series);
  draft.mode = MODES[take(2)] ?? "likeliest";
  if (take(3) !== draft.games.length) return null;
  for (const game of draft.games) {
    game.first = /** @type {0 | 1} */ (take(1));
    const gone = take(8);
    if (gone) game.gone = Array.from({ length: gone - 1 }, () => champions[take(8)]);
    const turns = take(5);
    if (turns > TURNS) return null;
    for (let turn = 0; turn < turns; turn++) {
      const champion = champions[take(8) - 1] ?? "";
      const pick = turnOf(turn, game.first).act === "pick";
      const role = pick ? ROLES[take(3)] : "";
      if (role === undefined || (pick && !champion)) return null;
      game.done.push({ champion, role });
    }
    const named = game.done.map((d) => d.champion).filter(Boolean);
    const twice = lineups(game.done, game.first).flat().filter(Boolean).length !== pickedIn(game).length;
    if (twice || new Set(named).size !== named.length || game.gone?.includes(/** @type {any} */ (undefined)))
      return null;
  }
  return at <= bits.length ? draft : null;
}
