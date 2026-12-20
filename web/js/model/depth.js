import { lineup } from "./rehearsal.js";
/** @import { Pool } from "../types" */
/**
 * At a given minimum history, look at every non-empty group of players. They can all be covered
 * despite any single denial exactly when each group has at least one more distinct option than
 * players, after every trio. The most restrictive trio for a group is the one removing the most
 * distinct options in its union. A champion shared by two players counts just once.
 * @param {Pool[]} players
 * @param {string[]} gone
 * @param {string[][]} trios
 * @param {number} minimum
 */
export function gaps(players, gone, trios, minimum) {
  const prior = new Set(gone);
  const pools = players.map((p) =>
    Object.keys(p.games).filter((c) => p.games[c] >= minimum && !prior.has(c)),
  );
  const found = [];
  for (let mask = 1; mask < 1 << players.length; mask++) {
    const group = pools.flatMap((_, i) => (mask & (1 << i) ? [i] : []));
    const union = new Set(group.flatMap((i) => pools[i]));
    if (union.size > group.length + 3) continue;
    let removed = -1;
    let bans = trios[0];
    for (const trio of trios) {
      const lost = trio.filter((c) => union.has(c)).length;
      if (lost > removed) {
        removed = lost;
        bans = trio;
      }
    }
    const missing = group.length + 1 - (union.size - removed);
    if (missing > 0) found.push({ group, missing, bans, open: [...union].filter((c) => !bans.includes(c)) });
  }
  return found.sort((a, b) => b.missing - a.missing || a.group.length - b.group.length);
}

/**
 * Each reserve option belongs to one player and is distinct from every other pick in the exercise.
 * No player needs more than two such options. Two cover the player even if one of them is denied,
 * and any other players still have to meet their own group's constraint. At most 3^5 allocations.
 * @param {number} size
 * @param {ReturnType<typeof gaps>} constraints
 */
export function reserve(size, constraints) {
  /** @type {number[]} */
  const counts = Array(size).fill(0);
  /** @type {number[]} */
  const minima = Array(size).fill(0);
  for (const { group, missing } of constraints) if (group.length === 1) minima[group[0]] = missing;
  let total = Infinity;
  let ways = 0;
  let picks = counts.slice();
  /**
   * @param {number} i
   * @param {number} cost
   */
  function tryNext(i, cost) {
    if (cost > total) return;
    if (i < size) {
      for (let n = minima[i]; n <= 2; n++) {
        counts[i] = n;
        tryNext(i + 1, cost + n);
      }
      return;
    }
    if (constraints.some(({ group, missing }) => group.reduce((sum, k) => sum + counts[k], 0) < missing))
      return;
    if (cost < total) {
      total = cost;
      ways = 0;
      picks = counts.slice();
    }
    ways++;
  }
  tryNext(0, 0);
  return { total, ways, picks };
}

/**
 * Review lower-count choices without treating any as ready. Only suggest distinct champions
 * outside all ten ban trios and every qualifying player pool, so shared picks cannot count twice.
 * @param {Pool[]} players
 * @param {string[]} gone
 * @param {string[][]} trios
 * @param {number} floor
 * @param {number[]} picks
 */
function review(players, gone, trios, floor, picks) {
  const out = new Set([...gone, ...trios.flat()]);
  for (const player of players)
    for (const [name, n] of Object.entries(player.games)) if (n > floor) out.add(name);
  const slots = players.flatMap((p, i) => Array.from({ length: picks[i] }, () => p));
  return lineup(slots, out).champions;
}

/**
 * Find the highest number of games we can require of every player on their assigned champion,
 * across all shortlisted ban trios and any single additional denial. Assignments may change.
 * @param {Pool[]} players
 * @param {string[]} gone
 * @param {string[][]} trios
 */
export function depth(players, gone, trios) {
  if (!players.length || !trios.length) return null;
  const counts = [...new Set(players.flatMap((p) => Object.values(p.games)))]
    .filter((n) => n > 0)
    .sort((a, b) => a - b);
  let lower = 0;
  let upper = counts.length;
  while (lower < upper) {
    const mid = Math.floor((lower + upper) / 2);
    if (gaps(players, gone, trios, counts[mid]).length) upper = mid;
    else lower = mid + 1;
  }
  const floor = counts[lower - 1] ?? 0;
  const constraints = gaps(players, gone, trios, floor + 1);
  const plan = reserve(players.length, constraints);
  return {
    floor,
    witness: constraints[0],
    ...plan,
    targets: review(players, gone, trios, floor, plan.picks),
  };
}
