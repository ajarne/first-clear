// The few charts of the app are drawn as SVG at the size they have on the screen, so that text keeps its size on a phone.
import { svg } from "../dom.js";

/**
 * A box that draws itself again when its size changes.
 * @param {Element & ElementCSSInlineStyle} box
 * @param {(width: number, rem: number) => Element} draw
 * @returns {() => void} stops it
 */
export function sized(box, draw) {
  let last = 0;
  const watch = new ResizeObserver(() => {
    const width = Math.floor(box.clientWidth);
    if (!width || width === last) return;
    last = width;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    box.replaceChildren(draw(width, rem));
  });
  watch.observe(box);
  return () => watch.disconnect();
}

/**
 * @param {number} from0
 * @param {number} from1
 * @param {number} to0
 * @param {number} to1
 */
export const scale = (from0, from1, to0, to1) => (/** @type {number} */ x) =>
  to0 + ((x - from0) / (from1 - from0)) * (to1 - to0);

/**
 * @param {number} x
 * @param {number} y
 * @param {string} text
 * @param {import("../dom.js").Props} [props]
 */
export const label = (x, y, text, props = {}) => svg("text", { x, y, ...props }, text);

/**
 * @param {number} x1
 * @param {number} y1
 * @param {number} x2
 * @param {number} y2
 * @param {string} name
 */
export const rule = (x1, y1, x2, y2, name) => svg("line", { x1, y1, x2, y2, class: name });

/**
 * Moves labels apart that would overlap.
 * @param {number[]} wanted positions
 * @param {number} gap
 * @returns {number[]} in the same order
 */
export function apart(wanted, gap) {
  const order = wanted.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  for (let k = 1; k < order.length; k++) order[k].y = Math.max(order[k].y, order[k - 1].y + gap);
  const middle = (/** @type {number[]} */ ys) => ys.reduce((a, b) => a + b, 0) / Math.max(ys.length, 1);
  const shift = middle(wanted) - middle(order.map((o) => o.y));
  /** @type {number[]} */
  const found = [];
  for (const { y, i } of order) found[i] = y + shift;
  return found;
}
