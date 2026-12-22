// A draft on the board: what was done, whose turn it is, and which names to look at now. No DOM.
import { drafter, inBetween, TURNS, turnOf } from "./moves.js";
import { partsOf } from "./words.js";

/** @import { Index, PlayedGame, Role, SeriesFile } from "../types" */
/** @import { Option, Position } from "./moves.js" */

/** One turn that is over. Without a champion the team skipped its ban. @typedef {{ champion: string, role: Role | "" }} Done */
/** @typedef {{ number: number, first: 0 | 1, gone: string[] }} Start which game, who picks first, and what is gone before it */
/** @typedef {{ champion: string, games: number, lost: number | null }} Choice lost: gone before the team picks again */

const ROLES = /** @type {Role[]} */ (["top", "jng", "mid", "bot", "sup"]);
export const NAMES = 5;

/**
 * The moment after some turns.
 * @param {Start} start
 * @param {Done[]} done
 * @returns {Position}
 */
export function positionAfter({ number, first, gone }, done) {
  /** @type {[Role[], Role[]]} */
  const roles = [[...ROLES], [...ROLES]];
  for (const [turn, { role }] of done.entries()) {
    const { team } = turnOf(turn, first);
    if (role) roles[team] = roles[team].filter((r) => r !== role);
  }
  const taken = done.map((d) => d.champion).filter(Boolean);
  return { number, first, turn: done.length, gone: new Set([...gone, ...taken]), roles };
}

/**
 * The chance of every opening ban of a team, likeliest first: one of its first three bans while the champion is open.
 * @param {SeriesFile} series
 * @param {0 | 1} team
 * @param {Set<string>} gone
 * @returns {Option[]}
 */
export const openingBans = (series, team, gone) =>
  series.sheets[team]
    .flatMap((line) => {
      const [kind, champion] = partsOf(line.id);
      return kind === "ban1" && champion && !gone.has(champion)
        ? [{ champion, role: /** @type {const} */ (""), chance: line.expect }]
        : [];
    })
    .sort((a, b) => b.chance - a.chance);

/**
 * The turns of a game that was played, if all twenty are on record in the usual order. A skipped ban stays empty.
 * @param {PlayedGame | undefined} game
 * @returns {Done[] | null}
 */
export function recorded(game) {
  if (!game) return null;
  /** @type {Done[]} */
  const done = Array.from({ length: TURNS }, () => ({ champion: "", role: "" }));
  for (const [number, act, team, champion, role] of game.draft) {
    const turn = number - 1;
    if (turn >= TURNS) return null;
    const expected = turnOf(turn, game.firstPick);
    if (expected.act !== act || expected.team !== team) return null;
    done[turn] = { champion, role };
  }
  return done.every(({ champion }, turn) => champion || turnOf(turn, game.firstPick).act === "ban")
    ? done
    : null;
}

/**
 * Everything the board asks about one series.
 * @param {Index} index
 * @param {SeriesFile} series
 */
export function advisor(index, series) {
  const forecast = drafter(index, series);

  /** What comes next, likeliest first. @param {Position} at */
  function expected(at) {
    const { act, team, opening } = turnOf(at.turn, at.first);
    if (act === "pick") return forecast.nextPick(at, team);
    return opening ? openingBans(series, team, at.gone) : forecast.nextBan(at, team);
  }

  /**
   * What the open players of a team take this game if nobody stops them: for the bans of the other team.
   * @param {Position} at
   * @param {0 | 1} team
   * @returns {Option[]}
   */
  function wanted(at, team) {
    /** @type {Map<string, Option & { best: number }>} */
    const found = new Map();
    for (const role of at.roles[team])
      for (const [champion, chance] of forecast.taste(at, team, role)) {
        const known = found.get(champion);
        if (!known) found.set(champion, { champion, role, chance, best: chance });
        else {
          known.chance = 1 - (1 - known.chance) * (1 - chance);
          if (chance > known.best) [known.best, known.role] = [chance, role];
        }
      }
    return [...found.values()]
      .map(({ champion, role, chance }) => ({ champion, role, chance }))
      .sort((a, b) => b.chance - a.chance);
  }

  /**
   * What each player whose role is open can take, what they usually take first, and whether it can wait.
   * @param {Position} at
   * @param {0 | 1} team
   */
  function choices(at, team) {
    const lost = forecast.lost(at, team);
    return at.roles[team].map((role) => {
      const player = series.pools[team].find((p) => p.role === role);
      const rows = [...forecast.taste(at, team, role)].slice(0, NAMES).map(([champion]) => ({
        champion,
        games: player?.games[champion] ?? 0,
        lost: lost ? (lost.get(champion) ?? 0) : null,
      }));
      return { role, name: player?.name ?? "", rows: /** @type {Choice[]} */ (rows) };
    });
  }

  /**
   * Of the champions our players know, the one that is likeliest to go before we pick again.
   * @param {ReturnType<typeof choices>} columns
   * @param {number} enough games a player needs on it
   */
  function urgent(columns, enough) {
    const known = columns.flatMap(({ role, name, rows }) =>
      rows.flatMap((row) => (row.games >= enough && row.lost !== null ? [{ ...row, role, name }] : [])),
    );
    return known.sort((a, b) => Number(b.lost) - Number(a.lost))[0] ?? null;
  }

  /**
   * The open role in which a team would play a champion: the one it is likeliest in, and the first open one for a surprise.
   * @param {Position} at
   * @param {0 | 1} team
   * @param {string} champion
   * @returns {Role}
   */
  function roleFor(at, team, champion) {
    const games = (/** @type {Role} */ role) =>
      series.pools[team].find((p) => p.role === role)?.games[champion] ?? 0;
    const rate = (/** @type {Role} */ role) => series.picks.roles[role][champion]?.[0] ?? 0;
    return at.roles[team].reduce((a, b) => (games(b) + rate(b) > games(a) + rate(a) ? b : a));
  }

  /**
   * A move of the team that drafts by itself.
   * @param {Position} at
   * @param {number | null} luck between 0 and 1 to draw from the chances, null for the likeliest
   * @returns {Option}
   */
  function choose(at, luck) {
    const names = expected(at);
    if (luck === null) return names[0];
    let left = luck * names.reduce((sum, { chance }) => sum + chance, 0);
    return names.find(({ chance }) => (left -= chance) < 0) ?? names[0];
  }

  /**
   * How a real draft went for the forecast: for every turn of a team the chance of its move and its place on the list.
   * @param {Start} start
   * @param {Done[]} done
   * @param {0 | 1} team
   */
  function graded(start, done, team) {
    return done.flatMap(({ champion, role }, turn) => {
      if (turnOf(turn, start.first).team !== team || !champion) return [];
      const names = expected(positionAfter(start, done.slice(0, turn)));
      const place = names.findIndex((n) => n.champion === champion);
      return [
        { turn, champion, role, place, chance: names[place]?.chance ?? 0, hit: place >= 0 && place < NAMES },
      ];
    });
  }

  const lastTurn = (/** @type {Position} */ at) =>
    !inBetween(at.turn, turnOf(at.turn, at.first).team, at.first).length;

  return { taste: forecast.taste, expected, wanted, choices, urgent, roleFor, choose, graded, lastTurn };
}
