// What is a line worth that a coach brings along? Same arithmetic as pipeline/firstclear/paste.py, where both
// settings are learned from the graded record and tested on a season they have not seen.

/**
 * Games on a sheet, counted in games that were played just now. A team changes, so a longer list is not a
 * truer one: the value is highest at `peak` games.
 * @param {number} games
 * @param {number} peak
 */
export function fresh(games, peak) {
  return games / (1 + (games / peak) ** 2);
}

/**
 * Chance in the next game.
 * @param {number} share what the sheet says, 0 to 1
 * @param {number} games how many games that is from
 * @param {number} league how often an average team does it
 * @param {number} believe fresh games after which half of such a line can be believed
 * @param {number} peak
 */
export function expectPasted(share, games, league, believe, peak) {
  const worth = fresh(games, peak);
  return (worth * share + believe * league) / (worth + believe);
}
