// How numbers and dates are written, everywhere in the app.

/**
 * 0.45 as 45%.
 * @param {number} x
 */
export const percent = (x) => `${Math.round(x * 100)}%`;

/**
 * A distance from the league in points: 0.224 as 22, or as 22.4 with one digit.
 * @param {number} x
 * @param {number} [digits]
 */
export const points = (x, digits = 0) =>
  (x * 100)
    .toFixed(digits)
    .replace(/^-0(\.0*)?$/, "0")
    .replace("-", "\u2212");

/**
 * With a sign: +3.6 or \u22121.7.
 * @param {number} x
 * @param {number} [digits]
 */
export const signed = (x, digits = 1) => (x >= 0 ? "+" : "") + points(x, digits);

/**
 * 15752 as 15,752.
 * @param {number} n
 */
export const count = (n) => n.toLocaleString("en-US");

/**
 * @param {number} n
 * @param {string} word
 * @param {string} [many]
 */
export const plural = (n, word, many = `${word}s`) => `${count(n)} ${n === 1 ? word : many}`;

/**
 * Seconds of game time as 4:05.
 * @param {number} seconds
 */
export const clock = (seconds) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

/**
 * 2026-10-03 as 3 October.
 * @param {string} iso
 */
export const day = (iso) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });

/** @param {string} text */
export const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * A, B and C.
 * @param {string[]} names
 */
export const listed = (names) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
