// The first page: what this opponent will most likely do, and what to have ready. Everything on it can be opened up on
// the other pages.
import { loadBytes } from "../data.js";
import { el, fill, svg } from "../dom.js";
import { clock, day, listed, percent, plural, points } from "../format.js";
import { answerTo } from "../model/answers.js";
import { readTables, wave, windows } from "../model/jungler.js";
import { likelyPicks } from "../model/picks.js";
import { rehearse } from "../model/rehearsal.js";
import { partsOf, shortText } from "../model/words.js";
import { teamSwitch } from "../ui/controls.js";
import { face, ring } from "../ui/face.js";

/** @import { Context } from "../main.js" */
/** @import { Pool, SeriesFile, SheetLine } from "../types" */

const ROLE = { top: "top", jng: "jungle", mid: "mid", bot: "bot", sup: "support" };
const PHASE_ONE = 6; // the first six bans
const SURE = 0.75; // a window is worth a call from this chance on
const distance = (/** @type {SheetLine} */ l) => Math.abs(l.expect - l.league);
const claimed = (/** @type {SheetLine} */ l) => Math.abs(l.times / l.games - l.league);
/** "LYON’s", "Sentinels’" @param {string} name */
const whose = (name) => `${name}\u2019${name.endsWith("s") ? "" : "s"}`;
/** What happens on the map, as opposed to in the draft. */
const MAP = new Set(["Jungle", "Lanes", "Objectives"]);

/**
 * @param {HTMLElement} root
 * @param {Context} context
 */
export async function planPage(root, context) {
  const { index, series, who } = context;
  const [team, other] = [series.teams[who], series.teams[1 - who]];
  const lines = series.sheets[who];
  const tables = readTables(await loadBytes(series.chances), index.map);
  const bans = lines
    .filter((l) => l.id.startsWith("ban1:"))
    .sort((a, b) => b.expect - a.expect)
    .slice(0, 5);
  const names = bans.map((l) => /** @type {string} */ (partsOf(l.id)[1]));
  const need = who ? ready(series.pools[0], names.slice(0, 3)) : null;
  const first = series.games[0]?.draft.filter((a) => a[1] === "ban" && a[2] === who && a[0] <= PHASE_ONE);
  const banned = first?.map((a) => a[3]) ?? [];

  let shown = false;
  const rings = el("ol.faces");
  const verdict = el("p.small.quiet");
  const reveal = el(
    "button.button",
    {
      type: "button",
      "aria-pressed": "false",
      onclick: () => {
        shown = !shown;
        reveal.setAttribute("aria-pressed", String(shown));
        drawBans();
      },
    },
    "Show what happened",
  );

  function drawBans() {
    fill(
      rings,
      bans.map((line, i) => {
        const hit = shown && banned.includes(names[i]);
        const player = mostPlayed(series.pools[1 - who], names[i]);
        return el(
          `li${i < 3 ? "" : ".rest"}${hit ? ".hit" : shown ? ".miss" : ""}`,
          null,
          ring(line.expect),
          face(names[i], i < 3 ? "large" : ""),
          el("b", null, names[i]),
          el("span.chance", null, percent(line.expect)),
          el(
            "span.quiet",
            null,
            hit
              ? "banned in game 1"
              : player
                ? `${player.name}, ${plural(player.games[names[i]], "game")}`
                : "",
          ),
        );
      }),
    );
    const caught = banned.filter((c) => names.includes(c)).length;
    verdict.textContent = shown
      ? `In game 1 they opened with ${listed(banned)}. ${caught} of ${banned.length} ${caught === 1 ? "is" : "are"} among the five.`
      : `Chance per game while the champion is open. ${who ? "Below" : "Below each"}: who of ${other.name} plays it most.`;
  }
  drawBans();

  const title = el(
    "h1",
    null,
    `${whose(team.name)} likeliest opening bans: ${listed(names.slice(0, 3))}.`,
    need ? el("span.ours", null, ` Have ${need.player} ready on ${need.backup}.`) : null,
  );
  const lead = need
    ? `If they also take ${need.lost}, that is the pick ${need.player} falls back on: ${plural(need.games, "game")} this season, against ${need.before} on ${need.lost}.`
    : `What others can prepare for when they face ${team.name}.`;

  fill(
    root,
    el(
      "div.head",
      null,
      el("div.words", null, title, el("p.lead", null, lead)),
      el(
        "div.actions",
        null,
        teamSwitch(context),
        banned.length ? reveal : null,
        el("a.button", { href: `#/print/${series.id}${who ? "" : "?team=us"}` }, "One page to print"),
      ),
    ),
    odds(context),
    el(
      "div.plan",
      null,
      el(
        "section.bans",
        null,
        el("h2", null, "Their opening bans"),
        rings,
        verdict,
        el("a.link", { href: `#/draft/${series.id}${who ? "" : "?team=us"}` }, `Draft against ${team.name}`),
      ),
      jungler(context, tables),
      picks(series, who),
      onTheMap(lines, team.name, series.id, who),
      fading(context),
    ),
    el(
      "p.small.quiet",
      null,
      `From ${plural(gamesOf(series, who), "game")} ${team.name} played before ${day(series.before)}. Chances are for the next game. How they held up: `,
      el("a", { href: "#/record" }, "Record"),
      ".",
    ),
  );
}

/**
 * Who wins? One bar for the whole series, and how such numbers held up.
 * @param {Context} context
 */
function odds({ index, book, series }) {
  const { series: chance, need } = series.odds;
  const favourite = chance >= 0.5 ? index.us : series.against;
  const year = Object.keys(book.seasons).sort().at(-1) ?? "";
  const record = book.strength[year]?.all;
  return el(
    "div.odds",
    null,
    el("b.ours", null, `${index.us} ${percent(chance)}`),
    el(
      "div.tug",
      {
        role: "img",
        "aria-label": `${index.us} ${percent(chance)}, ${series.against} ${percent(1 - chance)}`,
      },
      el("i", { style: { width: `${chance * 100}%` } }),
      el("i"),
    ),
    el("b.theirs", null, `${series.against} ${percent(1 - chance)}`),
    el(
      "p.small.quiet",
      null,
      `${favourite} win ${Math.round(Math.max(chance, 1 - chance) * 100)} of 100 series like this, best of ${2 * need - 1}.`,
      record
        ? ` In ${plural(record.series, "series", "series")} of ${year} the favourite was given ${percent(record.said)} and won ${percent(record.won)}.`
        : "",
    ),
  );
}

/**
 * Which one pick, once the three bans are in, costs our lineup the most, and who has to switch to what?
 * @param {Pool[]} players
 * @param {string[]} bans
 */
function ready(players, bans) {
  const { first, tests } = rehearse(players, [], bans);
  for (const { denied, i, backup } of tests) {
    const next = backup.champions[i];
    if (!next || next === first.champions[i]) continue;
    const { name, games } = players[i];
    return { player: name, lost: denied, backup: next, games: games[next] ?? 0, before: games[denied] ?? 0 };
  }
  return null;
}

/**
 * @param {Pool[]} players
 * @param {string} champion
 */
const mostPlayed = (players, champion) =>
  players.filter((p) => p.games[champion]).sort((a, b) => b.games[champion] - a.games[champion])[0];

/**
 * @param {SeriesFile} series
 * @param {number} who
 */
const gamesOf = (series, who) =>
  Math.max(...series.pools[who].map((p) => Object.values(p.games).reduce((a, b) => a + b, 0)), 0);

/**
 * Where the jungler is after the start one sees most often.
 * @param {Context} context
 * @param {ReturnType<typeof readTables>} tables
 */
function jungler({ index, book, series, who }, tables) {
  const name = series.teams[who].lineup.jng;
  const habit = series.sheets[who].find((l) => l.id === "j_start_top");
  const usual = habit?.expect ?? habit?.league ?? 0.5;
  const others = habit?.league ?? null;
  const odd = book.seasons[index.season]?.areas.Jungle?.sheet; // what stood out about junglers, and what came of it
  const start = { red: true, startTop: usual >= 0.5 ? 1 : 0 };
  const found = windows(tables, start, SURE).filter((w) => w.from > index.map.clock[0]);
  const [now, then] = found;
  const [begin, end] = [index.map.clock[0], /** @type {number} */ (index.map.clock.at(-1))];
  const tops = wave(tables, start);
  const x = (/** @type {number} */ t) => ((t - begin) / (end - begin)) * 100;
  const y = (/** @type {number} */ top) => 50 - top * 50;
  const line = tops.map((top, i) => `${x(index.map.clock[i]).toFixed(2)},${y(top).toFixed(2)}`).join(" ");
  const half = (/** @type {boolean} */ top) => (top ? "topside" : "botside");
  return el(
    "section.jungler",
    null,
    el(
      "h2",
      null,
      now ? `${name} is ${half(now.top)} around ${clock((now.from + now.to) / 2)}` : `Where ${name} is`,
    ),
    el(
      "p",
      null,
      `${percent(Math.max(usual, 1 - usual))} of the time the first camp is ${half(usual >= 0.5)}`,
      others === null ? "." : `, in the league ${percent(usual >= 0.5 ? others : 1 - others)}.`,
      now ? ` Then look for ${name} ${half(now.top)} from ${clock(now.from)} to ${clock(now.to)}` : "",
      then ? ` and ${half(then.top)} from ${clock(then.from)} to ${clock(then.to)}.` : now ? "." : "",
      now && who ? el("span.ours", null, ` So push ${now.top ? "bot" : "top"} at ${clock(now.from)}.`) : null,
    ),
    el(
      "div.swing",
      {
        role: "img",
        "aria-label": found
          .map((w) => `${half(w.top)} ${clock(w.from)} to ${clock(w.to)}, up to ${percent(w.best)}`)
          .join("; "),
      },
      svg(
        "svg",
        { viewBox: "0 0 100 50", preserveAspectRatio: "none", "aria-hidden": "true" },
        found.map((w) =>
          svg("rect", { x: x(w.from), width: x(w.to) - x(w.from), y: w.top ? 0 : 25, height: 25 }),
        ),
        svg("line", { x1: 0, x2: 100, y1: 25, y2: 25 }),
        svg("polyline", { points: line }),
      ),
      el("span.up", null, "topside"),
      el("span.down", null, "botside"),
      [120, 240, 360, 480].map((t) => el("span.tick", { style: { left: `${x(t)}%` } }, clock(t))),
    ),
    el(
      "p.small.quiet",
      null,
      "Prepare for the clock, not for the name. Every jungler swings like this.",
      odd
        ? ` What stood out about one on a normal sheet was ${points(odd.claimed)} points away from the league this season, and ${points(odd.delivered)} in the next match.`
        : null,
    ),
    el("a.link", { href: `#/map/${series.id}${who ? "" : "?team=us"}` }, "See it on the map"),
  );
}

/**
 * The likeliest picks of the five, before any ban.
 * @param {SeriesFile} series
 * @param {number} who
 */
function picks(series, who) {
  return el(
    "section.picked",
    null,
    el("h2", null, "Their likely picks"),
    el(
      "div.five",
      null,
      series.picks.players[who].map((player) => {
        const role = /** @type {keyof typeof ROLE} */ (player.role);
        const best = likelyPicks(player, series.picks.roles[role], series.picks.trust, new Set(), 1).slice(
          0,
          3,
        );
        return el(
          "div",
          null,
          el("h3", null, player.name, el("span.quiet", null, ` ${ROLE[role]}`)),
          el(
            "ol",
            null,
            best.map(([champion, chance]) =>
              el("li", null, face(champion), el("span", null, champion), el("b", null, percent(chance))),
            ),
          ),
        );
      }),
    ),
  );
}

/**
 * @param {SheetLine[]} lines
 * @param {string} team
 * @param {string} id
 * @param {number} who
 */
function onTheMap(lines, team, id, who) {
  const kept = lines
    .filter((l) => l.kept && MAP.has(l.area))
    .sort((a, b) => distance(b) - distance(a))
    .slice(0, 4);
  return el(
    "section.rows",
    null,
    el("h2", null, "On the map"),
    kept.length
      ? el(
          "ul",
          null,
          kept.map((l) => {
            const more = l.expect > l.league;
            return el(
              "li",
              null,
              el(
                "span",
                null,
                `${shortText(l.text, team)} ${more ? "more" : "less"} often`,
                who ? el("span.ours", null, answerTo(l.id, more)) : null,
              ),
              el("b", null, percent(l.expect)),
              el("span.quiet", null, `league ${percent(l.league)}`),
            );
          }),
        )
      : el("p", null, `${team} play the map like everybody else. Nothing to prepare for.`),
    el("a.link", { href: `#/sheet/${id}${who ? "" : "?team=us"}` }, "All lines"),
  );
}

/**
 * What stands out on a normal sheet and will most likely be gone: out of focus, like on the sheet.
 * @param {Context} context
 */
function fading({ book, series, who }) {
  const team = series.teams[who].name;
  const aside = series.sheets[who]
    .filter((l) => l.standsOut && !l.kept && partsOf(l.id)[1])
    .sort((a, b) => claimed(b) - claimed(a))
    .slice(0, 4);
  if (!aside.length) return null;
  const year = Object.keys(book.seasons).sort().at(-1) ?? "";
  const record = book.seasons[year].all.aside;
  return el(
    "section.fading",
    null,
    el("h2", null, "Do not plan on these"),
    el(
      "p",
      null,
      `They stand out on a normal sheet. In ${year} such lines were ${points(record.claimed)} points from the league on the sheet, and ${points(record.delivered)} in the next match.`,
    ),
    el(
      "ul",
      null,
      aside.map((l) =>
        el(
          "li",
          null,
          face(/** @type {string} */ (partsOf(l.id)[1])),
          el("span", null, shortText(l.text, team), el("span.quiet", null, ` ${l.times} of ${l.games}`)),
        ),
      ),
    ),
    el("a.link", { href: `#/sheet/${series.id}${who ? "" : "?team=us"}` }, "Why not"),
  );
}
