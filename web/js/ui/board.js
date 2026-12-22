// The draft board: two teams, twenty turns. You draft for one of them, the forecast drafts for the other.
// Sharp is what is locked in. An open seat shows the likeliest pick, out of focus as long as it is a guess.
import { calm, el, fill } from "../dom.js";
import { listed, percent, plural } from "../format.js";
import { advisor, NAMES, positionAfter } from "../model/board.js";
import { championFinder } from "../model/champions.js";
import { bansLeft, TURNS, turnOf } from "../model/moves.js";
import { whatIsLeft } from "../model/pool.js";
import { face, ring } from "./face.js";

/** @import { Context } from "../main.js" */
/** @import { MovesScore, Role } from "../types" */
/** @import { Choice, Done, Start } from "../model/board.js" */
/** @import { Option, Position } from "../model/moves.js" */
/** @import { Mode } from "../model/series.js" */
/** @typedef {ReturnType<ReturnType<typeof advisor>["graded"]>} Graded */

const ROLES = /** @type {const} */ ({ top: "top", jng: "jungle", mid: "mid", bot: "bot", sup: "support" });
const SEATS = /** @type {Role[]} */ (Object.keys(ROLES));
const HOT = 0.15; // from this chance on a champion cannot wait
const KNOWN = 3; // games on a champion before we call it one of theirs
const THINK = 1100; // ms the other team shows its names before it decides

/**
 * @param {Context} context
 * @param {{ say: (title: string, lead: string) => void, over: () => void }} page
 */
export function draftBoard({ index, book, league, series, who }, page) {
  const tell = advisor(index, series);
  const find = championFinder(index.champions);
  const them = who;
  const you = /** @type {0 | 1} */ (1 - who);
  const name = (/** @type {0 | 1} */ team) => series.teams[team].name;
  const year = Object.keys(book.seasons).sort().at(-1) ?? "";
  const record = book.moves[year][league] ?? book.moves[year].all;

  const stage = el("div.stage");
  const panel = el("div.panel");
  const news = el("p.vh", { role: "status" });
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;

  // --- the two sides ---------------------------------------------------------------------------------------------------
  /**
   * @param {Start} start
   * @param {Done[]} done
   * @param {boolean} on is somebody to move?
   * @param {Graded | null} graded how the forecast did, for a draft that really happened
   */
  function drawStage(start, done, on, graded = null) {
    const at = positionAfter(start, done);
    const now = on && at.turn < TURNS ? turnOf(at.turn, start.first) : null;
    fill(
      stage,
      [you, them].map((team) => {
        const own = done.flatMap((d, turn) =>
          turnOf(turn, start.first).team === team ? [{ ...d, turn }] : [],
        );
        const bans = own.filter((d) => turnOf(d.turn, start.first).act === "ban");
        const active = now?.team === team;
        const grade = (/** @type {number} */ turn) => graded?.find((g) => g.turn === turn);
        return el(
          `section.side.${team ? "red" : "blue"}${active ? ".active" : ""}`,
          { "aria-label": name(team) },
          el(
            "header",
            null,
            el("h2", null, name(team), start.first === team ? el("span.quiet", null, " first pick") : null),
            el(
              "ol.banned",
              { "aria-label": `${name(team)} bans` },
              Array.from({ length: 5 }, (_, i) => {
                const ban = bans[i];
                const turn = active && now?.act === "ban" && i === bans.length;
                const hit = ban && grade(ban.turn)?.hit;
                return el(
                  `li${turn ? ".due" : ""}${hit ? ".hit" : ""}`,
                  null,
                  ban?.champion
                    ? [face(ban.champion), el("span.vh", null, ban.champion)]
                    : el("span.vh", null, ban ? "no ban" : "open"),
                );
              }),
            ),
          ),
          el(
            "ol.seats",
            null,
            SEATS.map((role) =>
              seat(
                at,
                team,
                role,
                own.find((d) => d.role === role),
                active,
                grade,
              ),
            ),
          ),
        );
      }),
    );
  }

  /**
   * @param {Position} at
   * @param {0 | 1} team
   * @param {Role} role
   * @param {(Done & { turn: number }) | undefined} taken
   * @param {boolean} active
   * @param {(turn: number) => Graded[number] | undefined} grade
   */
  function seat(at, team, role, taken, active, grade) {
    const pool = series.pools[team].find((p) => p.role === role);
    const [guess, chance] = [...tell.taste(at, team, role, bansLeft(at.turn))][0] ?? ["", 0];
    const known = taken && grade(taken.turn);
    const games = taken ? (pool?.games[taken.champion] ?? 0) : 0;
    const picking = active && turnOf(at.turn, at.first).act === "pick";
    return el(
      `li${taken ? ".taken" : ".open"}${picking && !taken ? ".due" : ""}${known?.hit ? ".hit" : ""}`,
      null,
      el(
        "span.portrait",
        { style: { "--blur": (1 - Math.min(1, chance * 1.6)).toFixed(2) } },
        taken ? face(taken.champion) : guess ? face(guess) : null,
        el("span.role", null, taken ? (pool?.name ?? "") : ROLES[role]),
      ),
      el("b", null, taken ? taken.champion : (pool?.name ?? "")),
      el(
        "span.quiet",
        null,
        taken
          ? known
            ? known.hit
              ? `given ${percent(known.chance)}`
              : "a surprise"
            : plural(games, "game")
          : `${percent(chance)} ${guess}`,
      ),
    );
  }

  // --- the turn --------------------------------------------------------------------------------------------------------
  /**
   * @param {string} heading
   * @param {Option[]} options
   * @param {string} note
   * @param {(option: Option) => void} take
   * @param {(option: Option) => string} about
   * @param {HTMLElement | null} more
   */
  function faces(heading, options, note, take, about, more) {
    fill(
      panel,
      el(
        "div.turn",
        null,
        el(
          "div",
          null,
          el("h2", null, heading),
          el(
            "ol.faces.even",
            null,
            options.map((option) =>
              el(
                "li",
                null,
                el(
                  "button",
                  { type: "button", "data-champion": option.champion, onclick: () => take(option) },
                  ring(option.chance),
                  face(option.champion),
                  el("b", null, option.champion),
                  el("span.chance", null, percent(option.chance)),
                  el("span.quiet", null, about(option)),
                ),
              ),
            ),
          ),
        ),
        el("div.aside", null, more, el("p.small.quiet", null, note)),
      ),
    );
  }

  /**
   * Any other champion that is still open.
   * @param {Position} at
   * @param {string} verb
   * @param {(champion: string, role: Role | "") => void} take
   */
  function another(at, verb, take) {
    const { act, team } = turnOf(at.turn, at.first);
    const input = el("input", {
      type: "text",
      list: "champions",
      placeholder: "Another champion",
      "aria-label": `Another champion to ${verb.toLowerCase()}`,
      autocomplete: "off",
    });
    const role = el(
      "select",
      { "aria-label": "Role" },
      at.roles[team].map((r) => el("option", { value: r }, ROLES[r])),
    );
    const known = () => find(input.value)?.champion ?? "";
    input.addEventListener("input", () => {
      input.setCustomValidity("");
      const champion = known();
      if (act === "pick" && champion) role.value = tell.roleFor(at, team, champion);
    });
    return el(
      "form.another",
      {
        onsubmit: (/** @type {Event} */ event) => {
          event.preventDefault();
          const champion = known();
          input.setCustomValidity(
            !champion ? "Not a champion" : at.gone.has(champion) ? `${champion} is gone` : "",
          );
          if (input.reportValidity()) take(champion, act === "pick" ? /** @type {Role} */ (role.value) : "");
        },
      },
      input,
      act === "pick" ? role : null,
      el("button.button", { type: "submit" }, verb),
    );
  }

  /**
   * @param {Position} at
   * @param {(champion: string, role: Role | "") => void} take
   */
  function yourPick(at, take) {
    const columns = tell.choices(at, you);
    const last = tell.lastTurn(at);
    const hot = tell.urgent(columns, KNOWN) ?? tell.urgent(columns, 0);
    if (last || !hot)
      page.say(
        "Your last pick. Nothing has to wait.",
        `${name(them)} cannot take anything from you after this.`,
      );
    else
      page.say(
        urgency(hot.champion, Number(hot.lost)),
        `${hot.name} has ${plural(hot.games, "game")} on it this season. The bars show the chance that ${name(them)} take or ban a champion before ${name(you)} pick again.`,
      );
    fill(
      panel,
      el(
        "div.panel-head",
        null,
        el("h2", null, last ? "Your last pick" : "Can it wait?"),
        another(at, "Pick", take),
      ),
      el(
        "div.roles",
        null,
        columns.map(({ role, name: player, rows }) =>
          el(
            "div",
            null,
            el("h3", null, player, el("span.quiet", null, ` ${ROLES[role]}`)),
            rows.map((row) => option(row, role, take)),
          ),
        ),
      ),
      last ? null : el("p.small.quiet", null, waited(record)),
    );
  }

  /**
   * @param {Choice} choice
   * @param {Role} role
   * @param {(champion: string, role: Role) => void} take
   */
  const option = ({ champion, games, lost }, role, take) =>
    el(
      `button.option${lost !== null && lost >= HOT ? ".hot" : ""}`,
      {
        type: "button",
        "data-champion": champion,
        style: { "--chance": (lost ?? 0).toFixed(3) },
        onclick: () => take(champion, role),
      },
      face(champion),
      el("span", null, el("b", null, champion), el("small", null, plural(games, "game"))),
      lost === null
        ? null
        : el("span.lost", null, percent(lost), el("span.vh", null, " gone before you pick again")),
    );

  /**
   * One turn: what to look at, and what happens next.
   * @param {Start} start
   * @param {Done[]} done
   * @param {Mode} mode
   * @param {(champion: string, role: Role | "") => void} move
   */
  function draw(start, done, mode, move) {
    clearTimeout(timer);
    drawStage(start, done, true);
    const at = positionAfter(start, done);
    if (at.turn >= TURNS) return finished(start, done);
    const { act, team, opening } = turnOf(at.turn, start.first);
    const take = (/** @type {string} */ champion, /** @type {Role | ""} */ role) => {
      news.textContent = `${name(team)} ${act} ${champion}.`;
      move(champion, role);
    };
    if (team === you && act === "pick") return yourPick(at, take);

    if (team === you) {
      const names = tell.wanted(at, them).slice(0, NAMES);
      page.say(
        `Your ban. ${name(them)} would take ${either(names)}.`,
        opening
          ? `The chance that ${name(them)} pick a champion this game if you leave it open.`
          : `${name(them)} still need ${listed(at.roles[them].map((r) => ROLES[r]))}.`,
      );
      faces(
        `${name(you)} ban`,
        names,
        `From what the five of ${name(them)} took when it was open, and what their roles play now.`,
        ({ champion }) => take(champion, ""),
        ({ role }) => (role ? `${player(them, role)}, ${ROLES[role]}` : ""),
        another(at, "Ban", take),
      );
      return;
    }

    const names = tell.expected(at).slice(0, NAMES);
    page.say(
      `${name(them)} ${act} next, most likely ${either(names)}.`,
      mode === "me"
        ? "Click what they do. The board goes on from there."
        : mode === "chance"
          ? "They draw from the chances below, so every run is different."
          : "They do what is likeliest. Change that above the board.",
    );
    faces(
      `${name(them)} ${act}`,
      names,
      act === "pick" ? nextPicks(record, year) : opening ? "" : secondBans(record, year),
      ({ champion, role }) => take(champion, role),
      ({ champion, role }) => (role ? `${player(them, role)}, ${ROLES[role]}` : mostPlayed(champion)),
      mode === "me" ? another(at, act === "pick" ? "Pick" : "Ban", take) : null,
    );
    if (mode === "me") return;
    const { champion, role } = tell.choose(at, mode === "chance" ? Math.random() : null);
    if (calm()) {
      take(champion, role);
      return;
    }
    timer = setTimeout(() => {
      panel.querySelector(`[data-champion="${CSS.escape(champion)}"]`)?.classList.add("chosen");
      timer = setTimeout(() => take(champion, role), THINK * 0.45);
    }, THINK * 0.55);
  }

  const player = (/** @type {0 | 1} */ team, /** @type {Role} */ role) =>
    series.pools[team].find((p) => p.role === role)?.name ?? "";

  /** Who of yours plays it most? @param {string} champion */
  function mostPlayed(champion) {
    const [most] = series.pools[you]
      .filter((p) => p.games[champion])
      .sort((a, b) => b.games[champion] - a.games[champion]);
    return most ? `${most.name}, ${plural(most.games[champion], "game")}` : "";
  }

  /**
   * All twenty turns are over: what is left of the pools?
   * @param {Start} start
   * @param {Done[]} done
   */
  function finished(start, done) {
    const picks = done.flatMap((d, turn) => (turnOf(turn, start.first).act === "pick" ? [d.champion] : []));
    const gone = new Set([...start.gone, ...picks]);
    const next = start.number + 1;
    const more = next <= 2 * series.odds.need - 1;
    const left = [you, them].map((team) =>
      series.pools[team].map((pool) => ({ pool, ...whatIsLeft(pool.games, gone, new Set(), 4) })),
    );
    const [ours, theirs] = left.map(shortest);
    page.say(
      `Game ${start.number} is drafted.${more ? ` Ten more champions are gone for game ${next}.` : ""}`,
      more
        ? `Fearless: nobody can pick them again in this series.${ours && theirs ? ` The player with the least left is ${ours}, on their side ${theirs}.` : ""}`
        : "That was the last game of the series.",
    );
    page.over();
    fill(
      panel,
      [you, them].map((team, i) =>
        el(
          `section.pools.${team ? "red" : "blue"}`,
          null,
          el(
            "h2",
            null,
            more ? `What ${name(team)} have left for game ${next}` : `What ${name(team)} did not need`,
          ),
          el(
            "div.roles",
            null,
            left[i].map(({ pool, rows, total, lost }) =>
              el(
                "div",
                null,
                el("h3", null, pool.name, el("span.quiet", null, ` ${ROLES[pool.role]}`)),
                el(
                  "div.pool-meter",
                  { "aria-hidden": "true" },
                  el("i", { style: { width: total ? `${100 * (1 - lost / total)}%` : "0%" } }),
                ),
                el(
                  "p.small.quiet.pool-count",
                  null,
                  total ? `${total - lost} of ${plural(total, "game")} left` : "No games this season",
                ),
                rows.map((row) =>
                  el(
                    "div.option.still",
                    null,
                    face(row.champion),
                    el(
                      "span",
                      null,
                      el("b", null, row.champion),
                      el("small", null, plural(row.games, "game")),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  return {
    stage,
    panel,
    news,
    draw,
    /**
     * The board before anybody did something, or with a real draft on it.
     * @param {Start} start
     * @param {Done[] | null} done
     */
    show(start, done) {
      clearTimeout(timer);
      fill(panel);
      const graded = done ? tell.graded(start, done, them) : null;
      drawStage(start, done ?? [], false, graded);
      return graded;
    },
    stop: () => clearTimeout(timer),
  };
}

const FEW = 10; // games a player needs before we speak about what is left of them

/**
 * Whose usual champions run out first. A count, not a forecast.
 * @param {{ pool: { name: string }, total: number, lost: number }[]} team
 */
function shortest(team) {
  const [least] = team.filter((p) => p.total >= FEW).sort((a, b) => b.lost / b.total - a.lost / a.total);
  return least?.lost
    ? `${least.pool.name} (${least.total - least.lost} of ${plural(least.total, "game")})`
    : "";
}

/**
 * @param {string} champion
 * @param {number} lost the chance that it is gone before you pick again
 */
function urgency(champion, lost) {
  const gone = `${percent(lost)} gone before you pick again.`;
  if (lost >= 2 * HOT) return `${champion} cannot wait: ${gone}`;
  if (lost >= HOT) return `Want ${champion}? Take it now: ${gone}`;
  return `Nothing is urgent. ${champion} is the likeliest to go: ${percent(lost)}.`;
}

/** Olaf, Cassiopeia or Vi @param {Option[]} names */
const either = (names) => {
  const [a, b, c] = names.map((n) => n.champion);
  return c ? `${a}, ${b} or ${c}` : listed(names.map((n) => n.champion));
};

/** @param {MovesScore} record @param {string} year */
const nextPicks = ({ next }, year) =>
  `In ${plural(next.moves, "pick")} of ${year} the real one was among five such names ${percent(next.ours.mean)} of the time. The five champions picked most in those weeks: ${percent(next.lately.mean)}.`;

/** @param {MovesScore} record @param {string} year */
const secondBans = ({ second_bans: bans }, year) =>
  `Late bans go at the roles that are still open. In ${year} five such names held ${percent(bans.ours.mean)} of them, the five most banned of those weeks ${percent(bans.lately.mean)}.`;

/**
 * How "can it wait?" held up, in two groups.
 * @param {MovesScore} record
 */
export function waited({ wait }) {
  const group = (/** @type {(from: number) => boolean} */ which) => {
    const bands = wait.bands.filter((b) => which(b.from));
    const n = bands.reduce((sum, b) => sum + b.n, 0);
    return bands.reduce((sum, b) => sum + b.came * b.n, 0) / Math.max(n, 1);
  };
  return `Checked ${plural(wait.checks, "time")}: champions at 15% or more were gone ${percent(group((from) => from >= HOT))} of the time, those under 5% ${percent(group((from) => from === 0))}.`;
}
