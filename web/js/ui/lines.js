// The list that the ring brings into focus. At 0 it is a normal scouting sheet: everything that stands out, sorted by how
// much. At 1 the lines that should hold are on the left, sharp, and the others on the right, out of focus.
import { el } from "../dom.js";
import { percent } from "../format.js";

/**
 * @typedef {object} Item
 * @property {string} id
 * @property {string} text
 * @property {string} [note] a small second line
 * @property {boolean} [doubt] the note is a question
 * @property {number} sheet share on the sheet
 * @property {number} league
 * @property {number} expect chance in the next game
 * @property {string} count for example 8/20
 * @property {boolean} standsOut
 * @property {boolean} kept
 * @property {string} group where it goes if it is kept
 * @property {string} [results] one character per game of the match: 1, 0 or -
 */
/** @typedef {{ item: Item, node: HTMLButtonElement, bar: HTMLElement, ghost: HTMLElement, now: HTMLElement, tail: HTMLElement, places: [string, string] }} Row */

const REACH = 0.5; // the track shows up to 50 points more or less than the league
const SORTED = 0.8; // from here on the lines that hold move to the left

/**
 * *
 * @param {object} options
 * @param {Item[]} options.items
 * @param {{ key: string, title: string }[]} options.groups for lines that are kept, in this order
 * @param {{ aside: string, missed?: string }} options.titles headings of the two other blocks
 * @param {{ standsOut: number, kept: number }} options.rules how far from the league a line must be
 * @param {(item: Item) => void} options.pick
 */
export function focusList({ items, groups, titles, rules, pick }) {
  const gap = (/** @type {Item} */ i) => Math.abs(i.sheet - i.league);
  const ahead = (/** @type {Item} */ i) => Math.abs(i.expect - i.league);
  const onSheet = items.filter((i) => i.standsOut).sort((a, b) => gap(b) - gap(a));
  const missed = items.filter((i) => i.kept && !i.standsOut).sort((a, b) => ahead(b) - ahead(a));
  const aside = onSheet.filter((i) => !i.kept);
  const membersOf = (/** @type {string} */ key) =>
    items.filter((i) => i.kept && i.group === key).sort((a, b) => ahead(b) - ahead(a));
  const tall = items.some((i) => i.note !== undefined);
  let f = 0;
  let picked = "";
  let graded = false;

  const node = el("div.lines", { class: `lines${tall ? " tall" : ""}` });
  /** @type {Map<string, Row>} */
  const rows = new Map();
  for (const item of [...onSheet, ...missed]) rows.set(item.id, makeRow(item));

  const heads = [0, 1].map(() => {
    const [now, tail] = [el("span.now"), el("span.tail")];
    const box = el(
      "div.columns",
      { "aria-hidden": "true" },
      el("span"),
      el("span.way", null, el("i", null, "less"), el("i", null, "more")),
      now,
      tail,
    );
    node.append(box);
    return { box, now, tail };
  });
  const titleOf = (/** @type {string} */ text) => {
    const title = el("h2.group", null, text);
    node.append(title);
    return title;
  };
  const groupTitles = groups.map((g) => ({ ...g, node: titleOf(g.title) }));
  const asideTitle = titleOf(titles.aside);
  const missedTitle = missed.length && titles.missed ? titleOf(titles.missed) : null;
  let [heightFrom, heightTo] = [0, 0];
  let state = -1; // 0: the sheet, 1: sorted into what holds and what does not
  let later = 0;

  /**
   * @param {Item} item
   * @returns {Row}
   */
  function makeRow(item) {
    const [bar, ghost, now, tail] = [el("i.bar"), el("i.ghost"), el("span.now"), el("span.tail")];
    const row = el(
      "button.line",
      { type: "button", "aria-pressed": "false", onclick: () => pick(item) },
      el(
        "span.say",
        { title: item.text },
        item.text,
        item.note === undefined ? null : el("small", { class: item.doubt ? "doubt" : "" }, item.note),
      ),
      el("span.track", { "aria-hidden": "true" }, ghost, bar, el("i.league")),
      now,
      tail,
    );
    node.append(row);
    return { item, node: row, bar, ghost, now, tail, places: ["", ""] };
  }

  /** Where everything is at both ends of the turn. */
  function arrange() {
    node.classList.add("still"); // only the turn of the ring moves lines, a new window size does not
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const width = node.clientWidth;
    const two = width >= 46 * rem;
    const space = two ? Math.min(2.4 * rem, 0.035 * width) : 0;
    const column = two ? (width - space) / 2 : width;
    const right = two ? column + space : 0;
    const [dense, loose, heading, top] = [
      tall ? 2.9 * rem : 1.66 * rem,
      tall ? 3.1 * rem : 2.14 * rem,
      2.7 * rem,
      1.9 * rem,
    ];
    node.style.setProperty("--column", `${column}px`);
    for (const row of rows.values()) row.node.style.height = `${dense}px`;
    const at = (/** @type {number} */ x, /** @type {number} */ y_) => `translate(${x}px, ${y_}px)`;
    /**
     * @param {HTMLElement} what
     * @param {number} x
     * @param {number} y_
     */
    const put = (what, x, y_) => (what.style.transform = at(x, y_));

    const perColumn = two ? Math.ceil(onSheet.length / 2) : onSheet.length;
    onSheet.forEach((item, i) => {
      const second = i >= perColumn;
      rowOf(item).places[0] = at(second ? right : 0, top + (second ? i - perColumn : i) * dense);
    });
    let y = top + perColumn * dense;
    if (missedTitle) {
      put(missedTitle, 0, y);
      y += heading;
    }
    missed.forEach((item, i) => {
      rowOf(item).places[0] = at(two && i % 2 ? right : 0, y + (two ? Math.floor(i / 2) : i) * dense);
    });
    heightFrom = y + Math.ceil(missed.length / (two ? 2 : 1)) * dense;

    y = top;
    for (const group of groupTitles) {
      const members = membersOf(group.key);
      group.node.hidden = !members.length;
      if (!members.length) continue;
      put(group.node, 0, y);
      y += heading;
      for (const item of members) {
        rowOf(item).places[1] = at(0, y + (loose - dense) / 2);
        y += loose;
      }
      y += 0.5 * rem;
    }
    let beside = two ? top : y;
    put(asideTitle, right, beside);
    asideTitle.hidden = !aside.length;
    beside += heading;
    aside.forEach((item, i) => (rowOf(item).places[1] = at(right, beside + i * dense)));
    heightTo = Math.max(y, aside.length ? beside + aside.length * dense : 0);
    put(heads[0].box, 0, 0);
    put(heads[1].box, right, 0);
    heads[1].box.hidden = !two;
    draw();
    requestAnimationFrame(() => requestAnimationFrame(() => node.classList.remove("still")));
  }

  /** @param {Item} item */
  const rowOf = (item) => /** @type {Row} */ (rows.get(item.id));
  const nodesOf = (/** @type {Item[]} */ list) => list.map((item) => rowOf(item).node);

  /** Keyboard and screen reader go through the list in the order in which it is seen. */
  function reorder() {
    if (node.contains(document.activeElement)) return; // moving a focused line would drop the focus
    const heading = (/** @type {HTMLElement | null} */ title) => (title ? [title] : []);
    if (state)
      node.append(
        ...groupTitles.flatMap((g) => [g.node, ...nodesOf(membersOf(g.key))]),
        asideTitle,
        ...nodesOf(aside),
      );
    else node.append(...nodesOf(onSheet), ...heading(missedTitle), ...nodesOf(missed));
  }

  function draw() {
    const out = 1 - (1 - f) ** 2.2; // share of the luck that is out
    const limit = mix(rules.standsOut, rules.kept, out);
    const sorted = f >= SORTED ? 1 : 0;
    let sharp = 0;
    for (const { item, node: row, bar, ghost, now, tail, places } of rows.values()) {
      const value = mix(item.sheet, item.expect, out);
      const away = value - item.league;
      let blur = smooth((limit - Math.abs(away)) / 0.02 + 0.5);
      if (!item.standsOut) blur = Math.max(blur, 1 - smooth(f * 1.6));
      if (f >= 1) blur = item.kept ? 0 : 1;
      if (f <= 0) blur = item.standsOut ? 0 : 1;
      if (blur < 0.5) sharp++;
      row.style.transform = places[sorted];
      row.style.setProperty("--blur", blur.toFixed(2));
      row.classList.toggle("out", blur > 0.02);
      stretch(bar, away);
      stretch(ghost, item.sheet - item.league);
      now.textContent = percent(value);
      if (graded) marks(tail, item.results ?? "");
      else tail.textContent = f < 0.5 ? item.count : percent(item.league);
    }
    for (const { now, tail } of heads) {
      now.textContent = f < 0.5 ? "share" : "expect";
      tail.textContent = graded ? "games" : f < 0.5 ? "count" : "league";
    }
    node.style.height = `${sorted ? heightTo : heightFrom}px`;
    if (sorted !== state) {
      state = sorted;
      for (const title of [...groupTitles.map((g) => g.node), asideTitle])
        title.classList.toggle("gone", !sorted);
      missedTitle?.classList.toggle("gone", !!sorted);
      clearTimeout(later);
      later = window.setTimeout(reorder, 700); // when the lines have arrived
    }
    return sharp;
  }

  const watch = new ResizeObserver(arrange);
  watch.observe(node);

  return {
    node,
    /**
     * Draws the list at a position of the ring and tells how many lines are in focus.
     * @param {number} to
     */
    set(to) {
      f = to;
      return draw();
    },
    /** @param {string} id */
    mark(id) {
      rows.get(picked)?.node.setAttribute("aria-pressed", "false");
      picked = id;
      rows.get(id)?.node.setAttribute("aria-pressed", "true");
    },
    /** @param {boolean} on */
    showResults(on) {
      graded = on;
      node.classList.toggle("graded", on);
      draw();
    },
    /** The line a page opens with: the first one that is kept, or the first one at all. */
    first: groups.flatMap((g) => membersOf(g.key))[0] ?? onSheet[0],
    stop() {
      watch.disconnect();
      clearTimeout(later);
    },
  };
}

const mix = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ way) =>
  a + (b - a) * way;
const smooth = (/** @type {number} */ x) => {
  const inside = Math.min(1, Math.max(0, x));
  return inside * inside * (3 - 2 * inside);
};

/**
 * A bar from the league in the middle of the track to both sides.
 * @param {HTMLElement} bar
 * @param {number} away
 */
function stretch(bar, away) {
  const half = (Math.min(Math.abs(away), REACH) / REACH) * 50;
  bar.style.left = `${away >= 0 ? 50 : 50 - half}%`;
  bar.style.width = `${half}%`;
  bar.classList.toggle("less", away < 0);
}

const MEANING = { 1: "happened", 0: "did not happen", "-": "could not happen" };
/**
 * One mark per game of the match.
 * @param {HTMLElement} box
 * @param {string} results
 */
function marks(box, results) {
  if (box.dataset.results === results && box.childElementCount) return;
  box.dataset.results = results;
  const games = /** @type {("1" | "0" | "-")[]} */ ([...results]);
  box.replaceChildren(
    el("span.vh", null, games.map((r, i) => `game ${i + 1} ${MEANING[r]}`).join(", ")),
    ...games.map((r, i) =>
      el("i", {
        class: `mark ${{ 1: "yes", 0: "no", "-": "na" }[r]}`,
        title: `Game ${i + 1}: ${MEANING[r]}`,
      }),
    ),
  );
}
