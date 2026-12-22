// The proof: what scouting sheets claimed, what they delivered in the next match, and what was tried and left out.
import { el, fill, svg } from "../dom.js";
import { count, day, listed, percent, plural, points, signed } from "../format.js";
import { kindName } from "../model/words.js";
import { apart, label, rule, scale, sized } from "../ui/chart.js";
import { fold, segmented } from "../ui/controls.js";

/** @import { Context } from "../main.js" */
/** @import { Budget, Claim, Index, Landed, Mean, Overview, ScoreBook, Step } from "../types" */
/** @typedef {{ name: string, claim: { claimed: number, delivered: number, range?: [number, number] }, note?: string }} Row */

const MOST_KINDS = 6;
const ENOUGH_LINES = 60; // kinds with fewer graded lines are not ranked

/**
 * @param {HTMLElement} root
 * @param {Context} context
 */
export function recordPage(root, { index, book, league }) {
  const years = Object.keys(book.seasons).sort().reverse();
  const [year, before] = years;
  const season = book.seasons[year];

  /**
   * @param {string} name
   * @param {Overview} total
   * @param {Budget} ten_
   * @param {string[]} leagues
   * @param {string} y
   */
  const view_ = (name, total, ten_, leagues, y) => ({
    name,
    total,
    ten: ten_,
    when: `${listed(leagues)} from ${day(book.seasons[y].from)} to ${day(book.seasons[y].to)} ${y}`,
  });
  const then = book.seasons[before];
  const views = [
    view_(`${year}, all`, season.all, season.budget.all["10"], Object.keys(season.leagues), year),
    view_(`Only ${league}`, season.leagues[league], season.budget[league]["10"], [league], year),
    view_(before, then.all, then.budget.all["10"], Object.keys(then.leagues), before),
  ];
  let view = 0;
  const lead = el("p.lead");
  const choice = el("div.actions");
  const proof = el("div");
  const ten = el("p");

  function draw() {
    const { total, when, ten: b } = views[view];
    lead.textContent = `Every sheet was frozen on the day before its match and compared with what happened: ${plural(total.series, "series", "series")}, ${plural(total.lines, "check")}, ${when}.${view === 2 ? " Nothing was adjusted on this season." : ""}`;
    fill(
      choice,
      segmented(
        "Season",
        views.map((v, i) => /** @type {[string, string]} */ ([String(i), v.name])),
        String(view),
        (value) => {
          view = Number(value);
          draw();
        },
      ),
    );
    fill(
      proof,
      claims(
        [
          {
            name: "Everything that stands out on a normal sheet",
            claim: total.sheet,
            note: plural(total.sheet.lines, "line"),
          },
          {
            name: "The part First Clear sets aside",
            claim: total.aside,
            note: plural(total.aside.lines, "line"),
          },
          {
            name: "The lines First Clear keeps in focus",
            claim: total.kept,
            note: plural(total.kept.lines, "line"),
          },
        ],
        0,
        0.25,
      ),
    );
    ten.textContent = `The ten lines First Clear puts first landed ${points(b.kept.mean, 1)} points from the league, the ten most striking ones of a normal sheet ${points(b.sheet.mean, 1)}. That is ${points(b.difference.mean, 1)} more a line (${span(b.difference.range)}).`;
  }

  const bans = book.bans[year].caught[league];
  const start = book.start[year];
  fill(
    root,
    el(
      "div.head",
      null,
      el("div.words", null, el("h1", null, "What stands out on a sheet mostly does not come back"), lead),
      choice,
    ),
    proof,
    el(
      "p.small.quiet.under",
      null,
      "Points are percentage points away from what an average team does. Claimed: the distance on the sheet. Delivered: the distance in the next match, in the direction of the claim. Small numbers: the range that 95 of 100 repeats of the season would fall into.",
    ),
    el(
      "div.trio",
      null,
      el("section", null, el("h2", null, "If there is time for ten lines"), ten),
      el(
        "section",
        null,
        el("h2", null, "Opening bans"),
        el(
          "p",
          null,
          `Five names catch ${bans.ours.mean.toFixed(2)} of the three opening bans in the ${league}. The five most banned of the last ${index.rules.sheetGames} games catch ${bans.last20.mean.toFixed(2)}. What makes the difference is the other team: what they play and what others ban against them.`,
        ),
      ),
      el(
        "section",
        null,
        el("h2", null, "The jungler"),
        el(
          "p",
          null,
          `Once the first camp was seen, First Clear names the right half of the map ${percent(start.known.mean)} of the time between 2:00 and 10:00. The clock alone gets ${percent(start.clock.mean)}, in ${before} ${percent(book.start[before].known.mean)} against ${percent(book.start[before].clock.mean)}.`,
        ),
      ),
    ),
    ruleOfThumb(book, year, before),
    draftMoves(book, year),
    whoWins(book, year),
    calibration(season.calibration, year),
    kinds(book),
    leftOut(book, year),
    everySeries(index),
  );
  draw();
  return () => stops.splice(0).forEach((stop) => stop());
}

/**
 * The draft move by move: the next pick, the late bans, and whether a champion could wait.
 * @param {ScoreBook} book
 * @param {string} year
 */
function draftMoves(book, year) {
  const { next, second_bans: late, wait } = book.moves[year].all;
  return el(
    "section.wins.moves",
    null,
    el(
      "div",
      null,
      el("h2", null, "The draft, move by move"),
      el(
        "p",
        null,
        `Five names held the real next pick ${percent(next.ours.mean)} of the time, in ${plural(next.moves, "pick")} of ${year}. The five champions picked most in those weeks held ${percent(next.lately.mean)}. For the last four bans it was ${percent(late.ours.mean)} against ${percent(late.lately.mean)}.`,
      ),
      el(
        "p",
        null,
        `Can a pick wait? ${plural(wait.checks, "time")} the draft board said how likely a champion is gone before the team picks again. The table compares that with what happened. What each part of the forecast counts was learned on ${book.moves.chosen_on}.`,
      ),
    ),
    el(
      "table",
      null,
      el(
        "thead",
        null,
        el(
          "tr",
          null,
          ["Gone before the next turn", "said", "was", "champions"].map((h) => el("th", { scope: "col" }, h)),
        ),
      ),
      el(
        "tbody",
        null,
        wait.bands.map((band, i) => {
          const to = wait.bands[i + 1]?.from;
          return el(
            "tr",
            null,
            el("td", null, to ? `${percent(band.from)} to ${percent(to)}` : `${percent(band.from)} and more`),
            el("td", null, percent(band.said)),
            el("td", null, percent(band.came)),
            el("td", null, count(band.n)),
          );
        }),
      ),
    ),
  );
}

/**
 * The odds of a series, checked like everything else.
 * @param {ScoreBook} book
 * @param {string} year
 */
function whoWins(book, year) {
  const { all } = book.strength[year];
  return el(
    "section.wins",
    null,
    el(
      "div",
      null,
      el("h2", null, "Who wins the series?"),
      el(
        "p",
        null,
        `Before the first draft of ${plural(all.series, "series", "series")} of ${year} First Clear gave the favourite ${percent(all.said)} on average, and ${percent(all.won)} of the favourites won. It knows nothing but earlier results: every team has a rating that moves after every game. How much it moves was chosen on ${book.strength.chosen_on}.`,
      ),
    ),
    el(
      "table",
      null,
      el(
        "thead",
        null,
        el(
          "tr",
          null,
          ["Favourites", "given", "won", "series"].map((h) => el("th", { scope: "col" }, h)),
        ),
      ),
      el(
        "tbody",
        null,
        all.steps.map((step, i) =>
          el(
            "tr",
            null,
            el("td", null, ["Even matches", "Slight", "Likely", "Clear"][i]),
            el("td", null, percent(step.said)),
            el("td", null, percent(step.won)),
            el("td", null, String(step.n)),
          ),
        ),
      ),
    ),
  );
}

/** Charts that listen to the size of the window. @type {(() => void)[]} */
const stops = [];

const span = (/** @type {[number, number]} */ [low, high], digits = 1) =>
  `${points(low, digits)} to ${points(high, digits)}`;

/**
 * Claimed as a pale bar, delivered as a full one: the same picture as on the sheet.
 * @param {{ claimed: number, delivered: number, range?: [number, number] }} claim
 * @param {number} low
 * @param {number} high
 */
function rail(claim, low, high) {
  const at = (/** @type {number} */ x) =>
    (((Math.min(Math.max(x, low), high) - low) / (high - low)) * 100).toFixed(2);
  const bar = (/** @type {string} */ name, /** @type {number} */ from, /** @type {number} */ to) =>
    el("i", {
      class: name,
      style: { left: `${at(Math.min(from, to))}%`, right: `calc(100% - ${at(Math.max(from, to))}%)` },
    });
  return el(
    "div.rail",
    { "aria-hidden": "true" },
    bar("ghost", 0, claim.claimed),
    bar(claim.delivered < 0 ? "less" : "", 0, claim.delivered),
    claim.range ? bar("range", ...claim.range) : null,
    low < 0 ? el("i.zero", { style: { left: `${at(0)}%` } }) : null,
  );
}

/**
 * @param {Row[]} rows
 * @param {number} low
 * @param {number} high
 */
function claims(rows, low, high) {
  return el(
    "table.claims",
    null,
    el(
      "thead",
      null,
      el(
        "tr",
        null,
        el("th", { scope: "col" }, el("span.vh", null, "Lines")),
        el("td"),
        el("th", { scope: "col" }, "claimed"),
        el("th", { scope: "col" }, "delivered"),
      ),
    ),
    el(
      "tbody",
      null,
      rows.map(({ name, claim, note }) =>
        el(
          "tr",
          null,
          el("th", { scope: "row" }, name, note ? el("small", null, note) : null),
          el("td.wide-only", null, rail(claim, low, high)),
          el("td", null, points(claim.claimed, 1)),
          el(
            "td",
            null,
            el("b", null, points(claim.delivered, 1)),
            claim.range ? el("small", null, span(claim.range)) : null,
          ),
        ),
      ),
    ),
  );
}

/**
 * Would a simple rule do, such as "believe a fifth of it"? For the number nearly, for the choice of lines
 * not.
 * @param {ScoreBook} book
 * @param {string} year
 * @param {string} before
 */
function ruleOfThumb(book, year, before) {
  const { believe, kept, miss } = book.rule_of_thumb[year];
  const m = miss.stands_out;
  const then = book.rule_of_thumb[before].miss.stands_out;
  const ours = book.seasons[year].all.kept;
  /** @type {[string, number][]} */
  const rows = [
    ["The number on the sheet", m.sheet],
    ["What an average team does", m.league],
    [`Rule of thumb: believe ${percent(believe)} of the distance`, m.rule],
    ["First Clear", m.first_clear],
  ];
  return el(
    "section.thumb",
    null,
    el(
      "div",
      null,
      el("h2", null, "How far off is the number, and would a rule of thumb do?"),
      el(
        "p",
        null,
        `On the lines that stand out the sheet misses the share of the next match by ${points(m.sheet, 1)} points on average. ${points(m.luck, 1)} of them are the luck of two to five games, nobody can forecast those. The rest can be avoided, and believing only ${percent(believe)} of every distance avoids most of it.`,
      ),
      el(
        "p",
        null,
        `So for the number alone a rule of thumb is nearly as good. It cannot choose: it keeps the order of the sheet and finds ${count(kept.lines)} lines that are worth keeping and delivered ${points(kept.delivered, 1)} points. First Clear finds ${count(ours.lines)} that delivered ${points(ours.delivered, 1)}.`,
      ),
      el(
        "p.small",
        null,
        `In ${before} the four averages were ${[then.sheet, then.league, then.rule, then.first_clear].map((x) => points(x, 1)).join(", ")}, the luck ${points(then.luck, 1)}. The rule was picked with hindsight, which flatters it.`,
      ),
    ),
    el(
      "table.misses",
      null,
      el(
        "thead",
        null,
        el(
          "tr",
          null,
          el("th", { scope: "col" }, el("span.vh", null, "Forecast")),
          el("th", { scope: "col" }, "average miss"),
          el("th", { scope: "col" }, "beyond luck"),
          el("td.wide-only"),
        ),
      ),
      el(
        "tbody",
        null,
        rows.map(([name, value]) =>
          el(
            "tr",
            null,
            el("th", { scope: "row" }, name),
            el("td", null, points(value, 1)),
            el("td", null, el("b", null, points(value - m.luck, 1))),
            el("td.wide-only", null, rail({ claimed: 0, delivered: value - m.luck }, 0, 0.05)),
          ),
        ),
      ),
    ),
  );
}

/**
 * @param {{ sheet: Step[], first_clear: Step[] }} steps
 * @param {string} year
 */
function calibration({ sheet, first_clear }, year) {
  const says = (/** @type {Step[]} */ list, /** @type {number} */ from) =>
    list.find((s) => Math.abs(s.from - from) < 0.01);
  const [normal, ours] = [says(sheet, 0.7), says(first_clear, 0.7)];
  const chart = el("div.chart", {
    role: "img",
    "aria-label": `Said and happened. Normal sheet: ${told(sheet)}. First Clear: ${told(first_clear)}.`,
  });
  stops.push(
    sized(chart, (width, rem) => {
      const side = Math.min(width, 25 * rem);
      const [left, right, top, bottom] = [3.2 * rem, 6.5 * rem, 0.8 * rem, 3 * rem];
      const height = Math.max(side * 0.78, 15 * rem);
      const x = scale(0, 1, left, width - right);
      const y = scale(0, 1, height - bottom, top);
      const enough = (/** @type {Step[]} */ list) => list.filter((s) => s.lines >= 300);
      const ends = apart(
        [sheet, first_clear].map((list) => y(enough(list).at(-1)?.happened ?? 0)),
        1.2 * rem,
      );
      const line = (
        /** @type {Step[]} */ list,
        /** @type {string} */ name,
        /** @type {string} */ text,
        /** @type {number} */ end,
      ) =>
        svg(
          "g",
          { class: name },
          svg("polyline", {
            points: enough(list)
              .map((s) => `${x(s.said)},${y(s.happened)}`)
              .join(" "),
          }),
          enough(list).map((s) =>
            svg(
              "circle",
              { cx: x(s.said), cy: y(s.happened), r: 0.28 * rem },
              svg(
                "title",
                null,
                `Said ${percent(s.said)}, happened ${percent(s.happened)} (${plural(s.lines, "check")})`,
              ),
            ),
          ),
          label(width - right + 0.6 * rem, end + 0.3 * rem, text),
        );
      return svg(
        "svg",
        { width, height, viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true" },
        [0, 0.25, 0.5, 0.75, 1].flatMap((v) => [
          rule(left, y(v), width - right, y(v), "grid"),
          label(left - 0.5 * rem, y(v) + 0.3 * rem, percent(v), { class: "tick end" }),
          label(x(v), height - bottom + 1.3 * rem, percent(v), { class: "tick mid" }),
        ]),
        rule(x(0), y(0), x(1), y(1), "ideal"),
        line(sheet, "series", "normal sheet", ends[0]),
        line(first_clear, "series who", "First Clear", ends[1]),
        label((left + width - right) / 2, height - 0.2 * rem, "said on the day before", {
          class: "tick mid",
        }),
      );
    }),
  );
  return el(
    "section.order",
    null,
    el(
      "div",
      null,
      el("h2", null, "A chance should mean what it says"),
      normal && ours
        ? el(
            "p",
            null,
            `Lines that a normal sheet puts between 70% and 80% happened in ${percent(normal.happened)} of the games of ${year}. Where First Clear says 70% to 80%, it was ${percent(ours.happened)}.`,
          )
        : null,
      el("p", null, "On the thin straight line everything would happen exactly as often as it was said."),
    ),
    chart,
  );
}
const told = (/** @type {Step[]} */ steps) =>
  steps.map((s) => `said ${percent(s.said)}, happened ${percent(s.happened)}`).join("; ");

/** @param {ScoreBook} book */
function kinds(book) {
  const graded = Object.entries(book.kinds)
    .flatMap(([kind, { sheet }]) => (sheet ? [{ kind, sheet }] : []))
    .sort((a, b) => b.sheet.delivered - a.sheet.delivered);
  const ranked = graded.filter(({ sheet }) => sheet.lines >= ENOUGH_LINES);
  const rows = (/** @type {{ kind: string, sheet: Claim }[]} */ list) =>
    claims(
      list.map(({ kind, sheet }) => ({
        name: kindName(book, kind),
        claim: sheet,
        note: plural(sheet.lines, "line"),
      })),
      -0.12,
      0.28,
    );
  return el(
    "section.kinds-record",
    null,
    el("h2", null, "What holds, and what does not"),
    el(
      "p",
      null,
      `${graded.length} kinds of line stood out at least now and then. These are the ${MOST_KINDS} that delivered most and the ${MOST_KINDS} that delivered least. The ranges are wide, so a single kind proves little.`,
    ),
    el("div.pair", null, rows(ranked.slice(0, MOST_KINDS)), rows(ranked.slice(-MOST_KINDS))),
    fold(`All ${graded.length} kinds`, rows(graded)),
  );
}

/**
 * Ideas that sound right and did not hold.
 * @param {ScoreBook} book
 * @param {string} year
 */
function leftOut(book, year) {
  const {
    win_rates: wins,
    own_fearless_shift: shift,
    side_and_first_pick: side,
    comfort,
    time_to_lock: lock,
  } = book.dropped;
  const seen = book.map.real;
  const claimed = (/** @type {Claim} */ c) =>
    `Claimed ${points(c.claimed, 1)} points, delivered ${points(c.delivered, 1)}`;
  const gain = (/** @type {Mean} */ m) => `${signed(m.mean)} points (${span(m.range)})`;
  /** @type {[string, string][]} */
  const ideas = [
    [
      "A player's win rate on a champion",
      `${claimed(wins.player_on_champion)}, over ${plural(wins.player_on_champion.lines, "line")}.`,
    ],
    [
      "They win less when this champion is banned",
      `${claimed(wins.champion_banned)}, over ${plural(wins.champion_banned.lines, "line")}.`,
    ],
    [
      "Win rate on the blue or the red side",
      `${claimed(wins.team_on_side)}, over ${plural(wins.team_on_side.lines, "line")}.`,
    ],
    [
      "How one team changes its draft order from game to game",
      `${claimed(shift)}. The change that all teams share is on the Draft page.`,
    ],
    [
      "Blue side and first pick",
      `Blue won ${percent(side.blue_wins.mean)} of ${count(side.games)} games (${percent(side.blue_wins.range[0])} to ${percent(side.blue_wins.range[1])}). First pick added ${gain(side.first_pick_adds)}.`,
    ],
    [
      "Comfort picks win games",
      `Between equally strong teams ${gain(comfort.strength_equal)} for the more practised five. With equal experience ${gain(comfort.strength_and_experience_equal)}.`,
    ],
    [
      "Slow locks give away a new pick",
      `${lock.new.seconds.toFixed(1)} seconds for a champion the player has not played this season, ${lock.ten_or_more_games.seconds.toFixed(1)} for one with ten or more games.`,
    ],
    [
      "Where the jungler was seen last",
      `Half a minute to two minutes after a real sighting the last place seen names the right half ${percent(seen.last.mean)} of the time, the clock ${percent(seen.clock.mean)}. Once the start is known a sighting adds nothing: ${percent(seen.start_known.mean)} with it, ${percent(seen.start_only.mean)} without.`,
    ],
  ];
  return el(
    "section.ideas",
    null,
    el("h2", null, "Tried and left out"),
    el(
      "p",
      null,
      `These ideas sound right. They were checked on ${year} and did not hold, so the app does not use them.`,
    ),
    el(
      "dl",
      null,
      ideas.map(([name, text]) => el("div", null, el("dt", null, name), el("dd", null, text))),
    ),
  );
}

/**
 * Every match of our team, not only the ones that went well.
 * @param {Index} index
 */
function everySeries(index) {
  const played = index.series.flatMap((s) =>
    s.score && s.landed ? [{ ...s, score: s.score, landed: s.landed }] : [],
  );
  const total = (/** @type {"kept" | "aside"} */ part) => {
    const games = played.reduce((n, s) => n + s.landed[part].games, 0);
    const mean = (/** @type {"claimed" | "delivered"} */ what) =>
      played.reduce((sum, s) => sum + s.landed[part].games * s.landed[part][what], 0) / Math.max(games, 1);
    return { games, claimed: mean("claimed"), delivered: mean("delivered") };
  };
  const cells = (/** @type {Landed} */ l) => [
    el("td", null, points(l.claimed)),
    el("td", null, el("b", null, points(l.delivered))),
    el("td.wide-only", null, rail(l, -0.05, 0.32)),
  ];
  return el(
    "section.every",
    null,
    el("h2", null, `Every ${index.us} match of ${index.season}`),
    el(
      "p",
      null,
      `The chance ${index.us} had on the day before, and the sheet about the opponent: what its lines claimed and what they delivered, in points. One match is a small sample and swings a lot.`,
    ),
    el(
      "div.scroll",
      null,
      el(
        "table.matches",
        null,
        el(
          "thead",
          null,
          el(
            "tr",
            null,
            el("td", { colspan: 3 }),
            el("th", { colspan: 3, scope: "colgroup" }, "Lines in focus"),
            el("th", { colspan: 3, scope: "colgroup" }, "Lines set aside"),
          ),
          el(
            "tr",
            null,
            ["Match", "Chance", "Result", "claimed", "delivered", "", "claimed", "delivered", ""].map((h) =>
              h ? el("th", { scope: "col" }, h) : el("td.wide-only"),
            ),
          ),
        ),
        el(
          "tbody",
          null,
          el(
            "tr.total",
            null,
            el("th", { scope: "row" }, `All ${played.length} matches`),
            el("td"),
            el("td", null, `won ${played.filter((s) => s.score[0] > s.score[1]).length}`),
            cells(total("kept")),
            cells(total("aside")),
          ),
          played.map((s) =>
            el(
              "tr",
              null,
              el(
                "th",
                { scope: "row" },
                el("a", { href: `#/sheet/${s.id}` }, `${s.against}, ${day(s.date)}`),
              ),
              el("td", null, percent(s.odds.series)),
              el("td", null, `${s.score[0] > s.score[1] ? "won" : "lost"} ${s.score[0]}\u2013${s.score[1]}`),
              cells(s.landed.kept),
              cells(s.landed.aside),
            ),
          ),
        ),
      ),
    ),
  );
}
