// The games of a series side by side, each with its ten picks as far as they are known.
import { el } from "../dom.js";
import { listed } from "../format.js";
import { face } from "./face.js";

/**
 * @typedef {object} Card
 * @property {[string[], string[]]} picks by role, ours first, empty where nobody has picked
 * @property {string} note
 * @property {string[]} twice champions that an earlier game has used up
 */

/**
 * @param {Card[]} cards
 * @param {[string, string]} names
 * @param {number} now 0 for the first game
 * @param {(game: number) => void} open
 */
export const gamebar = (cards, names, now, open) =>
  el(
    "div.gamebar",
    { role: "group", "aria-label": "Game", style: { "--games": cards.length } },
    el("span", { "aria-hidden": "true" }, "Game"),
    cards.map(({ picks, note, twice }, i) => {
      const said = picks
        .map((five) => five.filter(Boolean))
        .flatMap((five, team) => (five.length ? [`${names[team]}: ${listed(five)}.`] : []))
        .concat(note || [])
        .join(" ");
      return el(
        "button",
        {
          type: "button",
          "aria-label": `Game ${i + 1}`,
          "aria-description": said || null,
          title: said || null,
          "aria-pressed": String(i === now),
          onclick: () => open(i),
        },
        el("b", null, String(i + 1)),
        picks.map((five, team) =>
          el(
            `span.five-of.${team ? "red" : "blue"}`,
            { "aria-hidden": "true" },
            five.map((c) => el(`span.pick${twice.includes(c) ? ".twice" : ""}`, null, c ? face(c) : null)),
          ),
        ),
      );
    }),
  );
