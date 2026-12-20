// The evidence for one line.
import { el } from "../dom.js";
import { percent } from "../format.js";

/** @import { Child } from "../dom.js" */

/**
 * Three numbers next to each other.
 * @param {{ name: string, value: string, note: string, strong?: boolean }[]} numbers
 */
export const three = (numbers) =>
  el(
    "dl.three",
    null,
    numbers.map((n) =>
      el(
        "div",
        { class: n.strong ? "strong" : "" },
        el("dt", null, n.name),
        el("dd", null, n.value, el("small", null, n.note)),
      ),
    ),
  );

/**
 * @param {{ times: number, games: number, league: number, expect: number }} line
 * @param {string} [leagueNote]
 */
export const numbers = ({ times, games, league, expect }, leagueNote = "average team") =>
  three([
    { name: "On the sheet", value: percent(times / Math.max(games, 1)), note: `${times} of ${games}` },
    { name: "League", value: percent(league), note: leagueNote },
    { name: "Next game", value: percent(expect), note: "to expect", strong: true },
  ]);

/**
 * Every game of the season as a small box; the ones the sheet uses are underlined.
 * @param {string} games
 * @param {number} onSheet
 */
export function strip(games, onSheet) {
  const happened = [...games].filter((c) => c === "1").length;
  return el(
    "div.strip",
    {
      role: "img",
      "aria-label": `It happened in ${happened} of ${games.length} games this season. Oldest first.`,
    },
    [...games].map((c, i) =>
      el("i", { class: `${c === "1" ? "yes" : ""}${i >= games.length - onSheet ? " used" : ""}` }),
    ),
  );
}

/**
 * A part of the evidence.
 * @param {string} title
 * @param {...Child} children
 */
export const part = (title, ...children) => el("section", null, el("h3", null, title), ...children);

/**
 * The panel next to a list. On a phone it slides up after a tap and can be closed.
 * @param {string} label
 */
export function panel(label) {
  const body = el("div.body");
  const close = el("button.close", { type: "button", "aria-label": "Close", onclick: () => shut() });
  const node = el("aside.why", { "aria-label": label, tabindex: "-1" }, close, body);
  /** @type {Element | null} */
  let before = null;
  const shut = () => {
    if (!node.classList.contains("open")) return;
    node.classList.remove("open");
    if (before instanceof HTMLElement) before.focus({ preventScroll: true });
  };
  node.addEventListener("keydown", (event) => event.key === "Escape" && shut());
  return {
    node,
    /**
     * @param {Child[]} children
     * @param {boolean} [open] a person asked for it
     */
    show(children, open = false) {
      body.replaceChildren(...children.filter((c) => c instanceof Node));
      node.scrollTop = 0;
      if (!open) return;
      before = document.activeElement;
      node.classList.add("open");
      if (getComputedStyle(node).position === "fixed") node.focus({ preventScroll: true });
    },
  };
}
