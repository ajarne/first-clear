// Bring your own sheet: paste lines from a spreadsheet and see which of them to plan on. Works offline, the lines stay in
// this browser and are forgotten when the window is closed.
import { el, fill } from "../dom.js";
import { day, percent, plural, points } from "../format.js";
import { recall, remember } from "../memory.js";
import { lineReader } from "../model/kinds.js";
import { recordOf } from "../model/words.js";
import { asColumns, checkSheet, choices, needsChampion, readAs, verdict } from "../model/yours.js";
import { action, copy, fold } from "../ui/controls.js";
import { focusList } from "../ui/lines.js";
import { focusRing } from "../ui/ring.js";
import { numbers, panel, part } from "../ui/why.js";

/** @import { Context } from "../main.js" */
/** @import { Change, Checked } from "../model/yours.js" */

const EXAMPLE = `Line\tCount
JG starts bot\t9/10
Lvl 2 invade\t6 of 10
First drake before 7\t12-Jul
Perma ban Seraphine\t8/12
Ban Cassio phase 1\t3/20
Supp in first 3 picks\t85% (20)
Counterpick for mid\t2/20
Slow drafters\t17/20
Herald\t5/20
Bot swaps mid early\t14/20
Mid's Ahri winrate\t5/6
Blue side win rate\t70%
Drake control\t14/20
Bad vision around Baron\t6/10`;

const READS = [
  ["7/10, 7 of 10", "times and games"],
  ["70% (20)", "a percentage and games"],
  ["70%", "a percentage, you say how many games"],
  ["10-Jul", "a count that Excel turned into a date"],
];

/** @typedef {{ text: string, changes: Record<number, Change>, usualGames: number }} Pasted */

/**
 * @param {HTMLElement} root
 * @param {Context} context
 */
export function yoursPage(root, { index, book, league, series }) {
  const read = lineReader(book.champions);
  /** @type {Pasted} */
  let pasted = recall("pasted") ?? { text: "", changes: {}, usualGames: index.rules.sheetGames };
  /** @type {Checked[]} */
  let lines = [];
  let picked = -1;
  /** @type {ReturnType<typeof focusList> | null} */
  let list = null;

  const title = el("h1");
  const lead = el("p.lead");
  const actions = el("div.actions");
  const why = panel("Why");
  const canvas = el("canvas");
  const left = el("div.left");
  const desk = el("div.desk", null, left, why.node);
  const ringBox = el("div.ring", null, canvas);
  const entry = el("div");
  fill(root, el("div.head", null, el("div.words", null, title, lead), actions), entry, ringBox, desk);

  const ring = focusRing(canvas, {
    label: "Focus ring. Turn it to take the luck out of your sheet",
    from: "your sheet",
    to: "next game",
    say: (f) =>
      f <= 0
        ? "Your sheet as it is"
        : f >= 1
          ? `Next game, ${lines.filter((l) => l.kept).length} lines in focus`
          : `${Math.round(f * 100)} percent of the way`,
    turned: say,
  });

  /**
   * The words above the ring.
   * @param {number} f
   */
  function say(f) {
    if (!list) return;
    const all = lines.filter((l) => l.share !== null);
    const graded = all.filter((l) => l.expect !== null);
    const kept = graded.filter((l) => l.kept).length;
    list.set(f);
    if (f < 0.5) {
      title.textContent = `${plural(all.length, "line")} on your sheet`;
      lead.textContent = "As you wrote them. Turn the ring to take the luck out.";
      return;
    }
    title.textContent = kept
      ? `Plan on ${kept} of your ${plural(all.length, "line")}`
      : `None of your ${plural(all.length, "line")} is one to plan on`;
    const open = all.length - graded.length;
    const doubt = graded.some((l) => !l.sure);
    lead.textContent =
      `What is out of focus is less than ${index.rules.kept * 100} points from the league once the luck is out.` +
      (open ? ` ${plural(open, "line")} at the end ${open === 1 ? "has" : "have"} no forecast.` : "") +
      (doubt ? " A question mark means: check what First Clear took the line for." : "");
  }

  /** Reads the lines again and draws everything that depends on them. */
  function check() {
    lines = checkSheet(pasted.text, {
      book,
      rates: book.paste.now[league],
      read,
      players: index.players,
      usualGames: pasted.usualGames,
      changes: pasted.changes,
      keep: index.rules.kept,
    });
    remember("pasted", pasted);
    const empty = !lines.some((l) => l.share !== null);
    entry.hidden = !empty;
    ringBox.hidden = desk.hidden = empty;
    fill(
      actions,
      empty
        ? null
        : [
            action("Copy as columns", "Copied", () => copy(asColumns(lines))),
            el("button.button", { type: "button", onclick: again }, "Change the lines"),
          ],
    );
    if (empty) {
      title.textContent = "Which lines on your own sheet will hold?";
      lead.textContent = lines.length
        ? "There is no count in these lines. Each one needs a text and a count, such as 7/10 or 70%."
        : "Paste them from Excel, Google Sheets or a chat. Each line needs a text and a count. The lines stay in this browser.";
      return;
    }
    const graded = lines.filter((l) => l.expect !== null);
    list?.stop();
    list = focusList({
      items: graded.map((l) => ({
        id: String(l.id),
        text: l.text,
        note: `${readAs(book, l.as, l.champion)}${l.sure ? "" : "?"}`,
        doubt: !l.sure,
        sheet: /** @type {number} */ (l.share),
        league: /** @type {number} */ (l.league),
        expect: /** @type {number} */ (l.expect),
        count: counted(l),
        standsOut: true,
        kept: l.kept,
        group: "kept",
      })),
      groups: [{ key: "kept", title: "Plan on these" }],
      titles: { aside: "Do not plan on these" },
      rules: { standsOut: 0, kept: index.rules.kept },
      pick: (item) => explain(Number(item.id), true),
    });
    fill(left, percentages(), list.node, noForecast(), leftOut(), howTested());
    if (!lines.some((l) => l.id === picked && l.expect !== null)) picked = Number(list.first?.id ?? -1);
    if (picked >= 0) explain(picked);
    say(ring.value);
  }

  const counted = (/** @type {Checked} */ l) =>
    l.times !== null && l.games ? `${l.times}/${l.games}` : `of ${l.games}`;

  /**
   * @param {Change} change
   * @param {number} id
   */
  function correct(id, change) {
    pasted.changes[id] = { ...pasted.changes[id], ...change };
    if ("as" in change || "champion" in change) delete pasted.changes[id].league;
    const name = document.activeElement?.getAttribute("name");
    picked = id;
    check();
    if (name) /** @type {HTMLElement | null} */ (root.querySelector(`[name="${name}"]`))?.focus();
  }

  /**
   * The evidence for one line, and everything about it that can be corrected.
   * @param {number} id
   * @param {boolean} [asked]
   */
  function explain(id, asked = false) {
    const line = lines[id];
    picked = id;
    list?.mark(String(id));
    if (line.expect === null || line.league === null || line.share === null) return;
    const kind = line.as.replace("!", "");
    why.show(
      [
        el("h2", null, line.text),
        numbers(
          {
            times: line.times ?? Math.round(line.share * (line.games ?? 0)),
            games: line.games ?? 0,
            league: line.league,
            expect: line.expect,
          },
          "average team",
        ),
        part(
          line.sure ? "Taken for" : "Is this what you mean?",
          kindMenu(line),
          line.champion || needsChampion(line.as) ? championMenu(line) : null,
          el(
            "div.fields",
            null,
            field("League rate", "%", Math.round(line.league * 100), 0, 100, (n) =>
              correct(id, { league: n / 100 }),
            ),
            field("Games", "", line.games ?? 0, 1, 400, (n) => correct(id, { games: n })),
          ),
        ),
        part(line.kept ? "Why it stays in focus" : "Why not to plan on it", el("p", null, verdict(line))),
        secondOpinion(line),
        part(
          "This kind of line",
          el("p", null, recordOf(book, kind)),
          el("p.small", null, (book.vocabulary.habits[kind] ?? book.vocabulary.champions[kind]).counts),
        ),
      ],
      asked,
    );
  }

  /**
   * The same line on First Clear's own sheet about the opponent of the match that was open last. It counts
   * official games only, so it can differ from what a coach has counted in scrims.
   * @param {Checked} line
   */
  function secondOpinion(line) {
    const kind = line.as.replace("!", "");
    const own = series.sheets[1].find((l) => l.id === (line.champion ? `${kind}:${line.champion}` : kind));
    if (!own) return null;
    const reversed = line.as.startsWith("!");
    const times = reversed ? own.games - own.times : own.times;
    const expect = reversed ? 1 - own.expect : own.expect;
    return part(
      `If it is about ${series.against}`,
      el(
        "p",
        null,
        `In official games it was ${times} of the last ${own.games}. With the whole season and ${index.us} as the other team, First Clear expects ${percent(expect)}.`,
      ),
    );
  }

  /** @param {Checked} line */
  function kindMenu(line) {
    const option = (/** @type {string} */ value, /** @type {string} */ text) =>
      el("option", { value, selected: value === line.as }, text);
    const menu = el(
      "select.wide",
      {
        name: `kind-${line.id}`,
        "aria-label": `What "${line.text}" means`,
        onchange: () => correct(line.id, { as: menu.value }),
      },
      option("", line.as ? "Something else" : "Choose what it means"),
      choices(book).map(({ area, kinds }) =>
        el(
          "optgroup",
          { label: area },
          kinds.map(([as, name]) => option(as, name)),
        ),
      ),
    );
    return menu;
  }

  /** @param {Checked} line */
  function championMenu(line) {
    const menu = el(
      "select.wide",
      {
        name: `champion-${line.id}`,
        "aria-label": "Champion",
        onchange: () => correct(line.id, { champion: menu.value }),
      },
      line.champion ? null : el("option", { value: "", selected: true }, "Choose a champion"),
      book.champions.map((name) => el("option", { value: name, selected: name === line.champion }, name)),
    );
    return menu;
  }

  /** Lines that give only a percentage need a number of games. */
  function percentages() {
    const open = lines.filter((l) => l.share !== null && !l.gamesGiven).length;
    if (!open) return null;
    return el(
      "div.ask",
      null,
      `${plural(open, "line")} ${open === 1 ? "gives" : "give"} only a percentage.`,
      field("From how many games?", "", pasted.usualGames, 1, 400, (n) => {
        pasted.usualGames = n;
        check();
      }),
    );
  }

  function noForecast() {
    const without = lines.flatMap((l) =>
      l.expect === null && l.share !== null ? [{ ...l, share: l.share }] : [],
    );
    if (!without.length) return null;
    return el(
      "section.without",
      null,
      el("h2", null, "No forecast for these"),
      without.some((l) => !l.as)
        ? el(
            "p",
            null,
            "A line gets a number only if its kind has a record. If one of the kinds means the same, choose it.",
          )
        : null,
      el(
        "ul",
        null,
        without.map((l) =>
          el(
            "li",
            null,
            el(
              "div",
              null,
              el("b", null, l.text),
              el(
                "span.quiet",
                null,
                ` ${l.times !== null && l.games ? `${l.times}/${l.games}` : percent(l.share)}`,
              ),
              l.as ? el("p", null, l.why) : null,
            ),
            el("div.menus", null, kindMenu(l), needsChampion(l.as) ? championMenu(l) : null),
          ),
        ),
      ),
    );
  }

  /** Headings, greetings and the like. They are named, so that nothing is lost without a word. */
  function leftOut() {
    const without = lines.filter((l) => l.share === null);
    if (!without.length) return null;
    const short = (/** @type {string} */ text) =>
      `\u201c${text.length > 42 ? `${text.slice(0, 40)}\u2026` : text}\u201d`;
    return el(
      "p.quiet.left-out",
      null,
      `Left out, because there is no count in ${without.length === 1 ? "it" : "them"}: ${without.map((l) => short(l.text)).join(", ")}.`,
    );
  }

  function howTested() {
    const { test } = book.paste;
    const since = book.paste.now[league].date;
    const seasons = Object.keys(book.seasons).sort();
    return fold(
      "How this was tested",
      el(
        "p.lead",
        null,
        `A pasted line is only a count, so First Clear knows less about it than about its own lines. It pulls the count towards the league. How far depends on the kind of line and on the number of games. Both were learned from ${seasons[0]} and tested on ${seasons[1]}. League rates are from the ${league} on ${day(since)} ${since.slice(0, 4)}.`,
      ),
      el(
        "div.scroll",
        null,
        el(
          "table",
          null,
          el(
            "thead",
            null,
            el(
              "tr",
              null,
              ["Games on the sheet", "Stood out, claimed", "delivered", "Kept, claimed", "delivered"].map(
                (h) => el("th", { scope: "col" }, h),
              ),
            ),
          ),
          el(
            "tbody",
            null,
            test.map((t) =>
              el(
                "tr",
                null,
                el("td", null, t.games > 100 ? "the whole season" : String(t.games)),
                [t.sheet.claimed, t.sheet.delivered, t.kept.claimed, t.kept.delivered].map((x) =>
                  el("td", null, points(x, 1)),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  // --- pasting ------------------------------------------------------------------------------------------------------
  const area = el("textarea", {
    rows: "11",
    spellcheck: "false",
    "aria-label": "Lines from your sheet",
    placeholder: "JG starts botside\t7/10\nFirst dragon\t65% (20)\nBan Vi in phase one\t8 of 12",
  });
  fill(
    entry,
    el(
      "div.entry",
      null,
      el(
        "div",
        null,
        area,
        el(
          "div.actions",
          null,
          el("button.button.main", { type: "button", onclick: () => take(area.value) }, "Check these lines"),
          el("button.button", { type: "button", onclick: () => take(EXAMPLE) }, "Use an example"),
        ),
      ),
      el(
        "div.reads",
        null,
        el("h2", null, "Counts it can read"),
        el(
          "dl",
          null,
          READS.map(([how, what]) => el("div", null, el("dt", null, how), el("dd", null, what))),
        ),
        knownKinds(),
      ),
    ),
  );

  /** What a line can be about. */
  function knownKinds() {
    const known = choices(book).filter((c) => c.area !== "Win rates");
    const total = Object.keys(book.vocabulary.habits).length + Object.keys(book.vocabulary.champions).length;
    return fold(
      `The ${total} kinds of line it knows`,
      known.map((c) =>
        el("p.kinds", null, el("b", null, c.area), el("br"), c.kinds.map(([, name]) => name).join(", ")),
      ),
    );
  }

  let later = 0;
  /** @param {string} text */
  function take(text) {
    if (!text.trim()) return area.focus();
    pasted = { text, changes: {}, usualGames: index.rules.sheetGames };
    picked = -1;
    ring.set(0);
    check();
    if (entry.hidden === false) return;
    clearTimeout(later);
    later = window.setTimeout(() => ring.go(1, 2200), 900);
  }
  /** Back to the text. It is selected, so that the next paste replaces it. */
  function again() {
    area.value = pasted.text;
    pasted = { text: "", changes: {}, usualGames: index.rules.sheetGames };
    check();
    area.focus();
    area.select();
  }
  /**
   * Pasting works anywhere on the page.
   * @param {ClipboardEvent} event
   */
  function onpaste(event) {
    const into = event.target;
    if (into instanceof HTMLInputElement) return;
    const text = event.clipboardData?.getData("text/plain") ?? "";
    const addsToText =
      into === area && area.value.trim() && area.selectionEnd - area.selectionStart < area.value.length;
    if (!text.trim() || addsToText) return;
    event.preventDefault();
    area.value = text;
    take(text);
  }
  document.addEventListener("paste", onpaste);

  area.value = pasted.text;
  ring.set(1);
  check();
  return () => {
    clearTimeout(later);
    document.removeEventListener("paste", onpaste);
    ring.stop();
    list?.stop();
  };
}

/**
 * A small number field.
 * @param {string} label
 * @param {string} unit
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @param {(n: number) => void} change
 */
function field(label, unit, value, min, max, change) {
  const input = el("input", {
    type: "number",
    name: label.toLowerCase().replace(/\W+/g, "-"),
    min,
    max,
    value,
    inputmode: "numeric",
    onchange: () => {
      const n = Math.round(Number(input.value));
      if (Number.isFinite(n) && n >= min && n <= max) change(n);
      else input.value = String(value);
    },
  });
  return el("label.field", null, el("span", null, label), input, unit || null);
}
