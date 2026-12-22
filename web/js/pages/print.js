// One page for the team meeting: what to prepare for, the likely draft, and when the jungler is where.
import { loadBytes } from "../data.js";
import { el, fill } from "../dom.js";
import { clock, day, percent, plural } from "../format.js";
import { readTables, windows } from "../model/jungler.js";
import { likelyPicks } from "../model/picks.js";
import { cautions, partsOf, shortText } from "../model/words.js";

/** @import { Context } from "../main.js" */
/** @import { SheetLine } from "../types" */

const ROLE = { top: "Top", jng: "Jungle", mid: "Mid", bot: "Bot", sup: "Support" };
const distance = (/** @type {SheetLine} */ l) => Math.abs(l.expect - l.league);

/**
 * @param {HTMLElement} root
 * @param {Context} context
 */
export async function printPage(root, { index, book, series, who }) {
  const [team, other] = [series.teams[who], series.teams[1 - who]];
  const lines = series.sheets[who];
  const kept = lines.filter((l) => l.kept).sort((a, b) => distance(b) - distance(a));
  const aside = lines
    .filter((l) => l.standsOut && !l.kept)
    .sort((a, b) => Math.abs(b.times / b.games - b.league) - Math.abs(a.times / a.games - a.league));
  const tables = readTables(await loadBytes(series.chances), index.map);

  const bans = lines
    .filter((l) => l.id.startsWith("ban1:"))
    .sort((a, b) => b.expect - a.expect)
    .slice(0, 5);
  const call = (/** @type {number} */ startTop) =>
    ["blue", "red"].map((side) => {
      const found = windows(tables, { red: side === "red", startTop }, 0.75).filter(
        (w) => w.from > index.map.clock[0],
      );
      return el(
        "p",
        null,
        el("b", null, `${startTop ? "Topside" : "Botside"} start, ${side} side: `),
        found.map((w) => `${w.top ? "topside" : "botside"} ${clock(w.from)} to ${clock(w.to)}`).join(", "),
        ".",
      );
    });
  const row = (/** @type {SheetLine} */ l) =>
    el(
      "tr",
      null,
      el("td", null, shortText(l.text, team.name)),
      el("td", null, el("b", null, percent(l.expect))),
      el("td", null, percent(l.league)),
      el("td", null, `${l.times}/${l.games}`),
    );

  fill(
    root,
    el(
      "div.tools",
      null,
      el("button.button.main", { type: "button", onclick: () => print() }, "Print"),
      el("a.button", { href: `#/sheet/${series.id}${who ? "" : "?team=us"}` }, "Back to the sheet"),
    ),
    el(
      "article.paper",
      null,
      el(
        "header",
        null,
        el("h1", null, team.name),
        el(
          "p",
          null,
          `${who ? index.us : other.name} against ${who ? team.name : index.us}, ${series.games.length ? `${day(series.date)} ${series.date.slice(0, 4)}` : "next meeting"}. From games before ${day(series.before)}.${index.madeUp ? " Made-up league." : ""}`,
        ),
        el(
          "p",
          null,
          `Chance to win a best of ${2 * series.odds.need - 1}: ${team.name} ${percent(who ? 1 - series.odds.series : series.odds.series)}.`,
        ),
        cautions(team, series.before, index.rules.oldDays, book).map((text) => el("p", null, text)),
      ),
      el(
        "div.halves",
        null,
        el(
          "section",
          null,
          el("h2", null, `Plan on these ${kept.length}`),
          kept.length
            ? el(
                "table",
                null,
                el(
                  "thead",
                  null,
                  el(
                    "tr",
                    null,
                    ["", "expect", "league", "sheet"].map((h) =>
                      h ? el("th", { scope: "col" }, h) : el("td"),
                    ),
                  ),
                ),
                el("tbody", null, kept.slice(0, 24).map(row)),
              )
            : el("p", null, "Nothing is likely to set them apart from the league."),
          aside.length
            ? [
                el("h2", null, "Do not plan on these"),
                el(
                  "p",
                  null,
                  aside
                    .slice(0, 12)
                    .map((l) => `${shortText(l.text, team.name)} (${l.times}/${l.games})`)
                    .join(", "),
                  aside.length > 12 ? ` and ${aside.length - 12} more.` : ".",
                ),
              ]
            : null,
        ),
        el(
          "section",
          null,
          el("h2", null, "Five likely opening bans"),
          el(
            "table",
            null,
            el(
              "tbody",
              null,
              bans.map((l) => {
                const champion = /** @type {string} */ (partsOf(l.id)[1]);
                const player = series.pools[1 - who]
                  .filter((p) => p.games[champion])
                  .sort((a, b) => b.games[champion] - a.games[champion])[0];
                return el(
                  "tr",
                  null,
                  el("td", null, champion),
                  el("td", null, el("b", null, percent(l.expect))),
                  el("td", null, player ? `${player.name}, ${plural(player.games[champion], "game")}` : ""),
                );
              }),
            ),
          ),
          el("h2", null, "Likely picks in game 1"),
          el(
            "table",
            null,
            el(
              "tbody",
              null,
              series.picks.players[who].map((p) => {
                const best = likelyPicks(
                  p,
                  series.picks.roles[p.role],
                  series.picks.trust,
                  new Set(),
                  1,
                ).slice(0, 4);
                return el(
                  "tr",
                  null,
                  el("td", null, p.name, el("small", null, ` ${ROLE[p.role]}`)),
                  el("td.names", null, best.map(([c, chance]) => `${c} ${percent(chance)}`).join(", ")),
                );
              }),
            ),
          ),
          el("h2", null, `Where ${team.lineup.jng} is`),
          call(1),
          call(0),
        ),
      ),
      el(
        "footer",
        null,
        `Expect: chance in the next game. League: an average team. Sheet: count in the last ${index.rules.sheetGames} games. First Clear`,
      ),
    ),
  );
}
