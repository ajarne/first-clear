// What this browser remembers until the window is closed. A private window may refuse, then nothing is remembered.

import { privateView } from "./sealed.js";
const inTab = new Map();

/** @param {string} key */
export function recall(key) {
  if (privateView) return inTab.get(key);
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

/**
 * @param {string} key
 * @param {unknown} value
 */
export function remember(key, value) {
  if (privateView) {
    inTab.set(key, value);
    return;
  }
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // then it is gone when the page is left
  }
}
