// What is a player likely to lock, given what is gone? Same arithmetic as pipeline/firstclear/picks.py.

/** @import { PlayerPicks } from "../types" */

/** A ban is never certain. */
const SURE_BAN = 0.95;

/**
 * chance ~ (the player's recent picks + trust x rate of the role) / (the player's games with it open +
 * trust), scaled so that the open champions add up to 1. While bans are still to come, each is multiplied
 * by the chance that nobody bans it.
 * @param {PlayerPicks} player
 * @param {Record<string, [rate: number, banned: number]>} role
 * @param {number} trust
 * @param {Set<string>} gone champions that are banned, picked or burned
 * @param {number} bansToCome share of the bans of this game that are not known yet, 1 before the draft
 * @returns {[champion: string, chance: number][]} most likely first
 */
export function likelyPicks(player, role, trust, gone, bansToCome) {
  /** @type {[string, number][]} */
  const found = [];
  let total = 0;
  for (const champion of new Set([...Object.keys(role), ...Object.keys(player.own)])) {
    if (gone.has(champion)) continue;
    const [rate, banned] = role[champion] ?? [0, 0];
    const [taken, open] = player.own[champion] ?? [0, 0];
    const chance = ((taken + trust * rate) / (open + trust)) * (1 - Math.min(SURE_BAN, banned) * bansToCome);
    found.push([champion, chance]);
    total += chance;
  }
  return found
    .map(([champion, chance]) => /** @type {[string, number]} */ ([champion, total ? chance / total : 0]))
    .sort((a, b) => b[1] - a[1]);
}
