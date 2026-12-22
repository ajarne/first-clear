// The draft, move by move: who takes what next, and what will still be there when it is our turn again.
// Same arithmetic as pipeline/firstclear/moves.py, which also says how often it was right.
import { likelyPicks } from "./picks.js";

/** @import { Index, Role, SeriesFile } from "../types" */

/** Whose turn it is. 0 is the team that picks first. */
const ORDER = /** @type {["ban" | "pick", 0 | 1][]} */ ([
  ...[0, 1, 0, 1, 0, 1].map((team) => ["ban", team]),
  ...[0, 1, 1, 0, 0, 1].map((team) => ["pick", team]),
  ...[1, 0, 1, 0].map((team) => ["ban", team]),
  ...[1, 0, 0, 1].map((team) => ["pick", team]),
]);
export const TURNS = ORDER.length;
const SECOND_BANS = 12;
/** The ten picks in seven groups. Two picks in a row are one decision. */
const STAGE = [0, 1, 1, 2, 2, 3, 4, 5, 5, 6];
const ROLES = /** @type {Role[]} */ (["top", "jng", "mid", "bot", "sup"]);

/**
 * A moment of a draft. In every pair, index 0 is our team and 1 the opponent.
 * @typedef {object} Position
 * @property {number} number which game of the series
 * @property {number} turn 0 to 19
 * @property {0 | 1} first who has the first pick
 * @property {Set<string>} gone
 * @property {[Role[], Role[]]} roles still open
 */
/** @typedef {{ champion: string, chance: number, role: Role | "" }} Option */

/**
 * @param {number} turn
 * @param {0 | 1} first
 * @returns {{ act: "ban" | "pick", team: 0 | 1, opening: boolean }}
 */
export function turnOf(turn, first) {
  const [act, team] = ORDER[turn];
  return { act, team: /** @type {0 | 1} */ (team ? 1 - first : first), opening: turn < 6 };
}

/** How many picks there were before a turn. @param {number} turn */
export const picksBefore = (turn) => ORDER.slice(0, turn).filter(([act]) => act === "pick").length;

/** Share of the bans that are still to come. @param {number} turn */
export const bansLeft = (turn) => ORDER.slice(turn).filter(([act]) => act === "ban").length / 10;

/**
 * The turns until a team picks again after the other team had a say. Empty if it does not.
 * @param {number} turn
 * @param {0 | 1} team
 * @param {0 | 1} first
 */
export function inBetween(turn, team, first) {
  for (let later = turn + 1; later < TURNS; later++) {
    const between = Array.from({ length: later - turn }, (_, i) => turn + i);
    const { act, team: whose } = turnOf(later, first);
    if (act === "pick" && whose === team && between.some((t) => turnOf(t, first).team !== team))
      return between;
  }
  return [];
}

/**
 * Forecasts for one series, from tables that end the day before.
 * @param {Index} index
 * @param {SeriesFile} series
 */
export function drafter(index, series) {
  const { weights, tables } = { weights: index.moves, tables: series.moves };
  const place = new Map(index.champions.map((champion, i) => [champion, i]));
  const early = (/** @type {string} */ champion, /** @type {number} */ stage) =>
    tables.early[place.get(champion) ?? -1]?.[stage] ?? 0;

  /**
   * What the player of a role takes, given what is open.
   * @param {Position} at
   * @param {0 | 1} team
   * @param {Role} role
   * @param {number} [bansToCome] share of the bans of this game that are not known yet
   */
  function taste(at, team, role, bansToCome = 0) {
    const player = /** @type {(typeof series.picks.players)[0][number]} */ (
      series.picks.players[team].find((p) => p.role === role)
    );
    return new Map(likelyPicks(player, series.picks.roles[role], series.picks.trust, at.gone, bansToCome));
  }

  /**
   * @param {Position} at
   * @param {0 | 1} team
   * @param {number} pick how many picks there were
   * @returns {Option[]} most likely first, the chances add up to 1
   */
  function nextPick(at, team, pick = picksBefore(at.turn)) {
    const [wRole, wPlayer, wEarly] = pick < 6 ? weights.first : weights.second;
    const readily = tables.roles[pick][at.number > 1 ? 1 : 0];
    const open = at.roles[team];
    const all = open.reduce((sum, role) => sum + readily[ROLES.indexOf(role)], 0);
    /** @type {Map<string, Option>} */
    const found = new Map();
    let total = 0;
    for (const role of open) {
      const share = Math.log(readily[ROLES.indexOf(role)] / all + 1e-6);
      for (const [champion, chance] of taste(at, team, role)) {
        const weight = Math.exp(
          wRole * share +
            wPlayer * Math.log(chance + 1e-6) +
            wEarly * Math.log(early(champion, STAGE[pick]) + 1e-4),
        );
        total += weight;
        const known = found.get(champion);
        // a flex pick counts for the role in which it is likelier
        if (!known) found.set(champion, { champion, chance: weight, role });
        else {
          const before = /** @type {Option & { best?: number }} */ (known);
          if (weight > (before.best ?? before.chance)) before.role = role;
          before.best = Math.max(weight, before.best ?? before.chance);
          before.chance += weight;
        }
      }
    }
    return [...found.values()]
      .map(({ champion, chance, role }) => ({ champion, role, chance: chance / total }))
      .sort((a, b) => b.chance - a.chance);
  }

  /**
   * The next of the last four bans: aimed at the roles the other team still has open.
   * @param {Position} at
   * @param {0 | 1} team who bans
   * @returns {Option[]}
   */
  function nextBan(at, team) {
    const other = /** @type {0 | 1} */ (1 - team);
    const tastes = at.roles[other].map((role) => taste(at, other, role));
    let total = 0;
    return index.champions
      .filter((champion) => !at.gone.has(champion))
      .map((champion) => {
        const nobody = tastes.reduce((product, t) => product * (1 - (t.get(champion) ?? 0)), 1);
        const weight = Math.exp(
          weights.ban[0] * Math.log(1 - nobody + 0.003) +
            weights.ban[1] * Math.log((tables.bans[place.get(champion) ?? -1] ?? 0) + 1e-4),
        );
        total += weight;
        return /** @type {Option} */ ({ champion, chance: weight, role: "" });
      })
      .map((option) => ({ ...option, chance: option.chance / total }))
      .sort((a, b) => b.chance - a.chance);
  }

  /**
   * Can it wait? The chance that the other team takes or bans a champion before this team picks again.
   * Null if this is the team's last turn, then nothing can wait.
   * @param {Position} at
   * @param {0 | 1} team
   * @returns {Map<string, number> | null}
   */
  function lost(at, team) {
    const between = inBetween(at.turn, team, at.first);
    if (!between.length) return null;
    /** @type {Map<string, number>} */
    const stays = new Map();
    let pick = picksBefore(at.turn);
    for (const turn of between) {
      const { act, team: whose } = turnOf(turn, at.first);
      if (whose !== team)
        for (const { champion, chance } of act === "pick" ? nextPick(at, whose, pick) : nextBan(at, whose))
          stays.set(champion, (stays.get(champion) ?? 1) * (1 - chance));
      if (act === "pick") pick++;
    }
    return new Map([...stays].map(([champion, chance]) => [champion, 1 - chance]));
  }

  return { taste, nextPick, nextBan, lost };
}

export { SECOND_BANS };
