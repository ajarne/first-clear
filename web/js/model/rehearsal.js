// A preparation exercise on season counts. There is no model of the strength of a composition.

/** @import { Pool } from "../types" */
/** @typedef {{ filled: number, games: number, champions: (string|null)[] }} Lineup */

/**
 * Find one distinct champion for as many players as possible, then prefer more past games. State = the set
 * of players who already have a pick. When processing a champion, only extend plans from the previous step.
 * A flex can never be given to two people in the same lineup. Keeping only the best plan for each state
 * works because no later step can reuse an earlier champion.
 * @param {Pool[]} players
 * @param {Set<string>} unavailable
 * @returns {Lineup}
 */
export function lineup(players, unavailable) {
  return prepare(players)(unavailable);
}

/**
 * Compile only player–champion pairs with recorded games. The same index serves all the trios and
 * denials in a scan. Keep the original iteration order, including when several solutions tie.
 * @param {Pool[]} players
 */
function prepare(players) {
  /** @type {Map<string, {i:number, bit:number, played:number}[]>} */
  const edges = new Map();
  for (const [i, player] of players.entries()) {
    for (const [name, played] of Object.entries(player.games)) {
      let entries = edges.get(name);
      if (!entries) {
        entries = [];
        edges.set(name, entries);
      }
      if (played) entries.push({ i, bit: 1 << i, played });
    }
  }

  /** @param {Set<string>} unavailable */
  return function select(unavailable) {
    /** @type {Lineup} */
    let best = { filled: 0, games: 0, champions: players.map(() => null) };
    const plans = [best];
    const order = [0];
    for (const [champion, eligible] of edges) {
      if (unavailable.has(champion)) continue;
      const n = order.length;
      // A single eligible player only writes states containing their bit and never reads them.
      // Shared champions need a snapshot so one player cannot extend another player's new state.
      const previous = eligible.length > 1 ? plans.slice() : plans;
      for (const { i, bit, played } of eligible) {
        for (let j = 0; j < n; j++) {
          const mask = order[j];
          if (mask & bit) continue;
          const plan = previous[mask];
          const games = plan.games + played;
          const nextMask = mask | bit;
          const old = plans[nextMask];
          if (old && old.games >= games) continue;
          if (!old) order.push(nextMask);
          const champions = plan.champions.slice();
          champions[i] = champion;
          const next = { games, filled: plan.filled + 1, champions };
          plans[nextMask] = next;
          if (compare(next, best) > 0) best = next;
        }
      }
    }
    return best;
  };
}

/**
 * @param {Lineup} a
 * @param {Lineup} b
 */
const compare = (a, b) => a.filled - b.filled || a.games - b.games;

/**
 * Test each pick being taken separately. The whole backup lineup can change when a flex is lost. Sort the
 * biggest disruption first. No outcome of this game is an input.
 * @param {Pool[]} players
 * @param {string[]} gone
 * @param {string[]} bans
 */
export function rehearse(players, gone, bans) {
  return simulate(prepare(players), gone, bans);
}

/**
 * @param {ReturnType<typeof prepare>} select
 * @param {string[]} gone
 * @param {string[]} bans
 */
function simulate(select, gone, bans) {
  const out = [...gone, ...bans];
  const first = select(new Set(out));
  const tests = first.champions
    .flatMap((denied, i) => (denied ? [{ denied, i, backup: select(new Set([...out, denied])) }] : []))
    .sort((a, b) => compare(a.backup, b.backup));
  return { first, tests };
}

/**
 * Of the combinations from the shortlist, which three bans remove the most player-games? Each game counts
 * once per player who played that champion. Exclude earlier Fearless picks. Ties keep the earlier names in
 * forecast order.
 * @param {Pool[]} players
 * @param {string[]} shortlist
 * @param {string[]} gone
 */
export function hardestBans(players, shortlist, gone) {
  const names = [...new Set(shortlist)].filter((name) => !gone.includes(name));
  const played = (/** @type {string} */ name) => players.reduce((sum, p) => sum + (p.games[name] || 0), 0);
  // Distinct champions remove disjoint player-games, so the top three give the exact maximum.
  return names.sort((a, b) => played(b) - played(a)).slice(0, 3);
}

/**
 * Make every three-ban set once, in forecast order. Keep the search bounded by the five open names.
 * @param {string[]} shortlist
 * @param {string[]} gone
 */
export function openingTrios(shortlist, gone) {
  const names = [...new Set(shortlist)].filter((name) => !gone.includes(name)).slice(0, 5);
  const trios = [];
  for (let i = 0; i < names.length - 2; i++)
    for (let j = i + 1; j < names.length - 1; j++)
      for (let k = j + 1; k < names.length; k++) trios.push([names[i], names[j], names[k]]);
  return trios;
}

/**
 * For each trio find the best response to the most disruptive single loss. Taking an unassigned champion
 * would leave the original optimum feasible, so rehearse only needs to test champions on the first plan.
 * The first set is the forecast's top three. Keep that order when two backups have identical scores.
 * @param {Pool[]} players
 * @param {string[]} gone
 * @param {string[][]} trios
 */
export function stressTest(players, gone, trios) {
  const select = prepare(players);
  const rows = trios.map((bans) => {
    const { first, tests } = simulate(select, gone, bans);
    return { bans, first, denied: tests[0]?.denied ?? null, backup: tests[0]?.backup ?? first };
  });
  const top = rows[0];
  if (!top) return null;
  rows.sort((a, b) => compare(a.backup, b.backup));
  const hardest = rows.filter((row) => compare(row.backup, rows[0].backup) === 0);
  const shared = rows[0].bans.filter((name) => hardest.every((row) => row.bans.includes(name)));
  return { rows, top, hardest, shared };
}
