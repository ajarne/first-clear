// The scouting sheet of one team the day before a match. The ring takes the luck out.
import { el, fill } from "../dom.js";
import { count, day, percent, plural, points } from "../format.js";
import { recall, remember } from "../memory.js";
import { opponentText, partsOf, reason, recordOf, seriesScore, shortText } from "../model/words.js";
import { action, copy, fold, teamSwitch } from "../ui/controls.js";
import { focusList } from "../ui/lines.js";
import { focusRing } from "../ui/ring.js";
import { numbers, panel, part, strip } from "../ui/why.js";

/** @import { Context } from "../main.js" */
/** @import { SheetLine } from "../types" */

const MAP = new Set(["Jungle", "Lanes", "Objectives"]);
/** @param {SheetLine} line */
const groupOf = (line) => (line.id.startsWith("vs:") ? "against" : MAP.has(line.area) ? "map" : "draft");

/**
 * @param {HTMLElement} root
 * @param {Context} context
 */
export function sheetPage(root, context) {
  const { index, book, series, who } = context;
  const lines = series.sheets[who];
  const [team, other] = [series.teams[who].name, series.teams[1 - who].name];
  const byId = new Map(lines.map((l) => [l.id, l]));
  const standsOut = lines.filter((l) => l.standsOut).length;
  const kept = lines.filter((l) => l.kept).length;
  const missed = lines.filter((l) => l.kept && !l.standsOut).length;
  const played = series.games.length > 0;
  const before = `A normal scouting sheet: the last ${index.rules.sheetGames} games, and everything ${index.rules.standsOut * 100} points or more away from the league.`;
  const after = kept
    ? `Luck and old news are out of focus. What is sharp should still be ${index.rules.kept * 100} points or more away from the league.` +
      (missed ? ` ${missed} of the ${kept} were not on the sheet at all.` : "")
    : `Nothing is likely to set ${team} apart by ${index.rules.kept * 100} points or more. Prepare for an average team.`;

  const number = el("span.many");
  const rest = el("span");
  const title = el("h1", null, number, " ", rest);
  const lead = el("p.lead");
  const result = el("p.lead", { hidden: true }, played ? outcome(lines) : null);
  const why = panel("Why");

  const list = focusList({
    items: lines
      .filter((l) => l.standsOut || l.kept)
      .map((l) => ({
        id: l.id,
        text: shortText(l.text, team),
        sheet: l.times / Math.max(l.games, 1),
        league: l.league,
        expect: l.expect,
        count: `${l.times}/${l.games}`,
        standsOut: !!l.standsOut,
        kept: !!l.kept,
        group: groupOf(l),
        results: l.results,
      })),
    groups: [
      { key: "draft", title: "In the draft" },
      { key: "map", title: "On the map" },
      { key: "against", title: who ? "What others ban against them" : "What others ban against us" },
    ],
    titles: { aside: "Stood out, but do not plan on it", missed: "Too close to the league to be noticed" },
    rules: index.rules,
    pick: (item) => explain(item.id, true),
  });

  const canvas = el("canvas");
  const ring = focusRing(canvas, {
    label: "Focus ring. Turn it to take the luck out of the sheet",
    from: `last ${index.rules.sheetGames} games`,
    to: "next game",
    say: (f) =>
      f <= 0
        ? `Last ${index.rules.sheetGames} games, ${standsOut} lines stand out`
        : f >= 1
          ? `Next game, ${kept} lines in focus`
          : `${Math.round(f * 100)} percent of the way`,
    turned: (f) => {
      const sharp = list.set(f);
      number.textContent = String((f >= 1 ? kept : f <= 0 ? standsOut : sharp) || "No");
      const one = number.textContent === "1";
      rest.textContent =
        f < 0.5
          ? `${one ? "line" : "lines"} about ${team} ${one ? "stands" : "stand"} out`
          : `${one ? "line" : "lines"} about ${team} ${who ? "to prepare for" : "that others can prepare for"}`;
      lead.textContent = f < 0.5 ? before : after;
    },
  });

  /**
   * @param {string} id
   * @param {boolean} [asked]
   */
  function explain(id, asked = false) {
    const line = /** @type {SheetLine} */ (byId.get(id));
    const [kind, champion] = partsOf(id);
    const banning = kind === "ban1" ? who : 1 - who;
    list.mark(id);
    const opponent = opponentText(line, {
      team,
      other,
      pool: series.pools[who],
      otherPool: series.pools[1 - who],
    });
    const { habits, champions } = book.vocabulary;
    why.show(
      [
        el("h2", null, line.text),
        numbers(line),
        champion && (kind === "ban1" || kind === "vs")
          ? el(
              "a.button.try-ban",
              {
                href: `#/draft/${series.id}?ban=${encodeURIComponent(champion)}${banning ? "" : "&team=us"}`,
              },
              `Rehearse ${/^[aeiou]/i.test(champion) ? "an" : "a"} ${champion} ban`,
            )
          : null,
        part(
          line.kept
            ? "Why it stays in focus"
            : line.standsOut
              ? "Why not to plan on it"
              : "Why it is not on the list",
          el("p", null, reason(line, { team, other, kept: index.rules.kept })),
          line.soFar ? strip(line.soFar, line.games) : null,
          line.soFar
            ? el(
                "p.small",
                null,
                "Each box is a game of this season in which it could happen, oldest first. The sheet uses the underlined ones.",
              )
            : null,
        ),
        opponent ? part(`Against ${other}`, el("p", null, opponent)) : null,
        line.bySide
          ? part(
              "By side",
              el(
                "p",
                null,
                `Expect ${percent(line.bySide[0][1])} on the blue side (league ${percent(line.bySide[0][0])}) and ${percent(line.bySide[1][1])} on the red side (league ${percent(line.bySide[1][0])}).`,
              ),
            )
          : null,
        part(
          "This kind of line",
          el("p", null, recordOf(book, kind)),
          el("p.small", null, (habits[kind] ?? champions[kind]).counts),
        ),
      ],
      asked,
    );
  }

  const shortList = () =>
    [
      `${team}, ${played ? day(series.date) : "next meeting"}: lines to prepare for`,
      ...lines
        .filter((l) => l.kept)
        .sort((a, b) => Math.abs(b.expect - b.league) - Math.abs(a.expect - a.league))
        .map(
          (l) => `${l.text}\t${percent(l.expect)}\tleague ${percent(l.league)}\tsheet ${l.times}/${l.games}`,
        ),
    ].join("\n");

  let graded = false;
  const grade = el(
    "button.button",
    { type: "button", "aria-pressed": "false", onclick: () => showResults(!graded) },
    "Show what happened",
  );
  /** @param {boolean} on */
  function showResults(on) {
    graded = on;
    grade.setAttribute("aria-pressed", String(on));
    list.showResults(on);
    result.hidden = !on;
    lead.hidden = on;
  }

  fill(
    root,
    el(
      "div.head",
      null,
      el("div.words", null, title, lead, result),
      el(
        "div.actions",
        null,
        teamSwitch(context),
        played ? grade : null,
        action("Copy the list", "Copied", () => copy(shortList())),
        el("a.button", { href: `#/print/${series.id}${who ? "" : "?team=us"}` }, "One page to print"),
      ),
    ),
    el("div.ring", null, canvas),
    el(
      "div.desk",
      null,
      el(
        "div.left",
        null,
        list.node,
        others(lines, team, (id) => explain(id, true)),
      ),
      why.node,
    ),
  );

  if (list.first) explain(list.first.id);
  // The turn is shown once. After that the page opens with the answer.
  const seen = !!recall("turned");
  remember("turned", true);
  ring.set(seen ? 1 : 0);
  const later = seen ? 0 : window.setTimeout(() => ring.go(1, 2600), 1100);
  const repaint = () => ring.draw();
  addEventListener("themechange", repaint);
  return () => {
    clearTimeout(later);
    removeEventListener("themechange", repaint);
    ring.stop();
    list.stop();
  };
}

/**
 * How this sheet did in the match.
 * @param {SheetLine[]} lines
 */
function outcome(lines) {
  const { kept, aside } = seriesScore(lines);
  const landed = (/** @type {number} */ x) => {
    const n = Math.round(x * 100);
    return n >= 0
      ? `${plural(n, "point")} from the league`
      : `${plural(-n, "point")} on the wrong side of the league`;
  };
  return (
    `In this match the lines in focus landed ${landed(kept.delivered)}, ${points(kept.claimed)} expected. ` +
    `The others landed ${landed(aside.delivered)}, ${points(aside.claimed)} claimed. One match is a small sample, the Record page has them all.`
  );
}

/**
 * Lines that were never interesting, for the question "and what about …?".
 * @param {SheetLine[]} lines
 * @param {string} team
 * @param {(id: string) => void} pick
 */
function others(lines, team, pick) {
  const plain = lines.filter((l) => !l.standsOut && !l.kept);
  const table = el(
    "table",
    null,
    el(
      "thead",
      null,
      el(
        "tr",
        null,
        ["Line", "Sheet", "League", "Next game"].map((h) => el("th", { scope: "col" }, h)),
      ),
    ),
    el(
      "tbody",
      null,
      plain.map((l) =>
        el(
          "tr",
          null,
          el(
            "td",
            null,
            el("button.link", { type: "button", onclick: () => pick(l.id) }, shortText(l.text, team)),
          ),
          el("td", null, `${l.times} of ${l.games}`),
          el("td", null, percent(l.league)),
          el("td", null, percent(l.expect)),
        ),
      ),
    ),
  );
  return fold(
    `${count(plain.length)} more lines in which ${team} look like everybody else`,
    el("div.scroll", null, table),
  );
}
