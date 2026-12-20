// Where is the jungler? Tables of chances from all earlier junglers, same arithmetic as pipeline/firstclear/jungler.py.

/** @import { Index } from "../types" */
/**
 * @typedef {object} Tables
 * @property {Uint8Array} clock [side, start, time, places + 1]: a chance of 1 is 255, the last column is the topside half
 * @property {Uint8Array} density [side, y, x] where junglers stand, for the picture
 * @property {Index["map"]} map
 */
/** @typedef {{ red: boolean, startTop: number }} Start chance of a topside start, or 0 or 1 if the start was seen */

/**
 * @param {ArrayBuffer} bytes unpacked file
 * @param {Index["map"]} map
 * @returns {Tables}
 */
export function readTables(bytes, map) {
  const all = new Uint8Array(bytes);
  const clock = 4 * map.clock.length * (map.places.length + 1);
  if (all.length !== clock + 2 * map.grid * map.grid)
    throw new Error("The map tables have an unexpected size");
  return { clock: all.subarray(0, clock), density: all.subarray(clock), map };
}

/**
 * *
 * @param {Tables} tables
 * @param {Start} start
 * @param {number} t second of the game
 * @returns {{ places: Float64Array, top: number }} chance of every place, and of the topside half
 */
export function forecast({ clock, map }, { red, startTop }, t) {
  const places = map.places.length;
  const width = places + 1;
  const at = Math.min(Math.max((t - map.clock[0]) / 15, 0), map.clock.length - 1);
  const low = Math.min(Math.floor(at), map.clock.length - 2);
  const mixed = new Float64Array(width);
  for (const [start, chance] of [1 - startTop, startTop].entries())
    for (const [step, share] of [1 - (at - low), at - low].entries()) {
      const row = (((red ? 2 : 0) + start) * map.clock.length + low + step) * width;
      for (let i = 0; i < width; i++) mixed[i] += chance * share * clock[row + i];
    }
  const chances = mixed.slice(0, places);
  const total = chances.reduce((a, b) => a + b, 0) || 1;
  return { places: chances.map((v) => v / total), top: mixed[places] / 255 };
}

/**
 * The topside chance over the whole time the tables know.
 * @param {Tables} tables
 * @param {Start} start
 */
export const wave = (tables, start) => tables.map.clock.map((t) => forecast(tables, start, t).top);

/**
 * When is the jungler on one half with at least this chance?
 * @param {Tables} tables
 * @param {Start} start
 * @param {number} sure
 * @returns {{ top: boolean, from: number, to: number, best: number }[]} seconds, and the highest chance in between
 */
export function windows(tables, start, sure) {
  /** @type {{ top: boolean, from: number, to: number, best: number }[]} */
  const found = [];
  for (let t = tables.map.clock[0]; t <= tables.map.clock[tables.map.clock.length - 1]; t += 5) {
    const { top } = forecast(tables, start, t);
    const chance = Math.max(top, 1 - top);
    if (chance < sure) continue;
    const last = found[found.length - 1];
    if (last && last.top === top > 0.5 && last.to === t - 5) {
      last.to = t;
      last.best = Math.max(last.best, chance);
    } else found.push({ top: top > 0.5, from: t, to: t, best: chance });
  }
  return found.filter((w) => w.to > w.from);
}
