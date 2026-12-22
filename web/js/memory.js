// What this browser remembers: until the window is closed, or for good. A private window may refuse, then nothing is remembered.

/** @typedef {"window" | "browser"} HowLong */
const store = (/** @type {HowLong} */ howLong) => (howLong === "browser" ? localStorage : sessionStorage);

/**
 * @param {string} key
 * @param {HowLong} [howLong]
 */
export function recall(key, howLong = "window") {
  try {
    return JSON.parse(store(howLong).getItem(key) ?? "null");
  } catch {
    return null;
  }
}

/**
 * @param {string} key
 * @param {unknown} value
 * @param {HowLong} [howLong]
 */
export function remember(key, value, howLong = "window") {
  try {
    store(howLong).setItem(key, JSON.stringify(value));
  } catch {
    // then it is gone when the page is left
  }
}
