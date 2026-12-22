// The whole series on one sheet of paper: what was drafted, what is left, and what they are likely to do next.
import { el, fill } from "../dom.js";
import { day, listed, percent, plural } from "../format.js";
import { NAMES, openingBans } from "../model/board.js";
import { turnOf } from "../model/moves.js";
import { likelyPicks } from "../model/picks.js";
import { whatIsLeft } from "../model/pool.js";
import { follows, lineups } from "../model/series.js";
import { cautions } from "../model/words.js";

/** @import { Context } from "../main.js" */
/** @import { SeriesDraft, Version } from "../model/series.js" */

const ROLE = /** @type {const} */ ({ top: "Top", jng: "Jungle", mid: "Mid", bot: "Bot", sup: "Support" });

/**
 * @param {HTMLElement} paper
 * @param {Context} context
 * @param {SeriesDraft} draft
 * @param {Version} version
 */
export function seriesPaper(paper, { index, book, series, who }, draft, version) {
  const you = 1 - who;
  const names = series.teams.map((t) => t.name);
  const last = draft.games.findLastIndex((g) => g.done.length);
  const next = last + 1;
  const more = next < draft.games.length;
  const gone = new Set(follows(series, draft, next));
  const head = (/** @type {string[]} */ ...titles) =>
    el(
      "thead",
      null,
      el(
        "tr",
        null,
        titles.map((t) => (t ? el("th", { scope: "col" }, t) : el("td"))),
      ),
    );

  /** @param {SeriesDraft["games"][number]} game @param {number} i */
  const rows = ({ done, first }, i) => {
    if (!done.length) return null;
    const picks = lineups(done, first);
    const bans = (/** @type {number} */ team) =>
      done.flatMap(({ champion }, turn) => {
        const now = turnOf(turn, first);
        return now.act === "ban" && now.team === team && champion ? [champion] : [];
      });
    return el(
      "tbody",
      null,
      el(
        "tr",
        null,
        el(
          "th",
          { colspan: 7, scope: "rowgroup" },
          el("b", null, `Game ${i + 1}`),
          `, ${names[first]} pick first`,
        ),
      ),
      [you, who].map((team) =>
        el(
          "tr",
          null,
          [names[team], ...picks[team].map((c) => c || "\u2013"), bans(team).join(", ")].map((text) =>
            el("td", null, text),
          ),
        ),
      ),
    );
  };

  const left = (/** @type {number} */ team, /** @type {number} */ i) => {
    const player = series.pools[team][i];
    const { rows: open, total, lost } = whatIsLeft(player.games, gone, new Set(), 6);
    return [
      el("b", null, player.name),
      `, ${total - lost} of ${plural(total, "game")}: `,
      open.map((r) => `${r.champion} ${r.games}`).join(", ") || "none",
    ];
  };

  fill(
    paper,
    el(
      "header",
      null,
      el("h1", null, `${names[you]} against ${names[who]}`),
      el(
        "p",
        null,
        `Fearless draft of a best of ${draft.games.length}, ${version === "linked" ? "from a link" : `version ${version}`}. ${series.games.length ? `${day(series.date)} ${series.date.slice(0, 4)}` : "Next meeting"}. Forecasts and counts from games before ${day(series.before)}.${index.madeUp ? " Made-up league." : ""}`,
      ),
      cautions(series.teams[who], series.before, index.rules.oldDays, book).map((text) =>
        el("p", null, text),
      ),
    ),
    el("table.games", null, head("", ...Object.values(ROLE), "Bans"), draft.games.map(rows)),
    more
      ? [
          el("h2", null, `Left for game ${next + 1}`),
          el(
            "table.left",
            null,
            head(...[you, who].map((team) => names[team])),
            el(
              "tbody",
              null,
              series.pools[you].map((_, i) =>
                el(
                  "tr",
                  null,
                  [you, who].map((team) => el("td", null, left(team, i))),
                ),
              ),
            ),
          ),
          el("h2", null, `What ${names[who]} are likely to do in game ${next + 1}`),
          el(
            "p",
            null,
            "Opening bans: ",
            openingBans(series, /** @type {0 | 1} */ (who), gone)
              .slice(0, NAMES)
              .map((b) => `${b.champion} ${percent(b.chance)}`)
              .join(", "),
            ".",
          ),
          el(
            "p",
            null,
            "Picks: ",
            series.picks.players[who]
              .map((p) => {
                const best = likelyPicks(p, series.picks.roles[p.role], series.picks.trust, gone, 1).slice(
                  0,
                  3,
                );
                return `${p.name} ${best.map(([c, chance]) => `${c} ${percent(chance)}`).join(", ")}`;
              })
              .join("; "),
            ".",
          ),
        ]
      : el("p", null, `Gone after the last game: ${listed([...gone])}.`),
    next < 4 ? [el("h2", null, "Notes"), el("div.write-in")] : null,
    next < 3 ? el("div.write-in") : null,
    el(
      "footer",
      null,
      "The number behind a champion: games the player has on it this season. A percentage: the chance in that game while the champion is open. First Clear",
    ),
  );
}
