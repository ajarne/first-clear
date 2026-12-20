// Small helpers to build the page. There is no framework: pages create their nodes once and update what changes.

/** @typedef {Node | string | number | null | undefined | false} Child */
/** @typedef {Record<string, any>} Props */

/**
 * el("button.line", { onclick, "aria-pressed": "true" }, "text", child) Names that start with "on" are
 * listeners, style takes an object, everything else is an attribute. False, null and undefined are left
 * out.
 * @template {keyof HTMLElementTagNameMap} T
 * @param {T | `${T}.${string}`} spec
 * @param {Props | null} [props]
 * @param {...(Child | Child[])} children
 * @returns {HTMLElementTagNameMap[T]}
 */
export function el(spec, props = null, ...children) {
  const [tag, ...classes] = spec.split(".");
  const node = /** @type {HTMLElementTagNameMap[T]} */ (document.createElement(tag));
  if (classes.length) node.className = classes.join(" ");
  setAll(node, props);
  node.append(...solid(children));
  return node;
}

const SVG = "http://www.w3.org/2000/svg";
/**
 * @param {string} tag
 * @param {Props | null} [props]
 * @param {...(Child | Child[])} children
 * @returns {SVGElement}
 */
export function svg(tag, props = null, ...children) {
  const node = document.createElementNS(SVG, tag);
  setAll(node, props);
  node.append(...solid(children));
  return node;
}

/**
 * Replace everything inside a node.
 * @param {Element} node
 * @param {...(Child | Child[])} children
 */
export function fill(node, ...children) {
  node.replaceChildren(...solid(children));
}

/**
 * @param {Element & ElementCSSInlineStyle} node
 * @param {Props | null | undefined} props
 */
function setAll(node, props) {
  for (const [name, value] of Object.entries(props ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else if (name === "style")
      for (const [key, v] of Object.entries(value)) node.style.setProperty(key, String(v));
    else node.setAttribute(name, value === true ? "" : String(value));
  }
}

/**
 * @param {(Child | Child[])[]} children
 * @returns {(Node | string)[]}
 */
function solid(children) {
  /** @type {(Node | string)[]} */
  const kept = [];
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false || child === "") continue;
    kept.push(child instanceof Node ? child : String(child));
  }
  return kept;
}

/**
 * Colours and other tokens of the current theme.
 * @param {string} name
 */
export const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Calls step with a number that goes from 0 to 1. Returns a function that stops it.
 * @param {number} ms
 * @param {(done: number) => void} step
 * @param {() => void} [end]
 */
export function animate(ms, step, end = undefined) {
  if (calm() || ms <= 0) {
    step(1);
    end?.();
    return () => {};
  }
  const begun = performance.now();
  let frame = requestAnimationFrame(function tick(now) {
    const done = Math.min(1, Math.max(0, (now - begun) / ms));
    step(done);
    if (done < 1) frame = requestAnimationFrame(tick);
    else end?.();
  });
  return () => cancelAnimationFrame(frame);
}
