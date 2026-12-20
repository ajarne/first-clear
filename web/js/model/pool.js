// What a player has left when champions are gone. A count of this season, not a forecast.

/** @param {[string, number][]} rows */
const sum = (rows) => rows.reduce((total, [, games]) => total + games, 0);

/**
 * *
 * @param {Record<string, number>} games how often the player picked each champion this season
 * @param {Set<string>} gone picked in an earlier game of the series
 * @param {Set<string>} banned what the other team may ban
 * @param {number} most how many open champions to list
 */
export function whatIsLeft(games, gone, banned, most) {
  const pool = Object.entries(games).sort((a, b) => b[1] - a[1]);
  const open = pool.filter(([champion]) => !gone.has(champion) && !banned.has(champion));
  const listed = new Set(open.slice(0, most).map(([champion]) => champion));
  return {
    /** the open champions and, struck out, the banned ones among them */
    rows: pool
      .filter(([champion]) => listed.has(champion) || (banned.has(champion) && !gone.has(champion)))
      .map(([champion, n]) => ({ champion, games: n, banned: banned.has(champion) })),
    lost: sum(pool) - sum(open),
    total: sum(pool),
  };
}
