// The draft of one team in a Fearless series: likely opening bans, and what each player has left.
import { el, fill, svg } from "../dom.js";
import { listed, percent, plural } from "../format.js";
import { recall, remember } from "../memory.js";
import { championFinder, plain } from "../model/champions.js";
import { NAMES, openingBans, recorded } from "../model/board.js";
import { TURNS, turnOf } from "../model/moves.js";
import { likelyPicks } from "../model/picks.js";
import * as model from "../model/series.js";
import { draftBoard } from "../ui/board.js";
import { gamebar } from "../ui/gamebar.js";
import { rehearsal } from "../ui/rehearsal.js";
import { apart, label, rule, scale, sized } from "../ui/chart.js";
import { action, copy, segmented, teamSwitch } from "../ui/controls.js";
import { face } from "../ui/face.js";
import { seriesPaper } from "../ui/paper.js";

/** @import { Context } from "../main.js" */
/** @import { Mode, Version } from "../model/series.js" */
/** @import { Role, ScoreBook } from "../types" */

const ROLES = /** @type {const} */ ({ top: "top", jng: "jungle", mid: "mid", bot: "bot", sup: "support" });
const PHASE_ONE = 6; // the first six bans

/**
 * @param {HTMLElement} root
 * @param {Context} context
 */
export function draftPage(root, context) {
  const { index, book, league, series, who, params, set } = context;
  const you = /** @type {0 | 1} */ (1 - who);
  const team = series.teams[who].name;
  const names = /** @type {[string, string]} */ (series.teams.map((t) => t.name));
  const length = model.lengthOf(series);
  const game = Math.min(Math.max(Math.floor(Number(params.get("game")) || 1), 1), length);
  const played = series.games[game - 1];
  const find = championFinder(index.champions);
  const year = Object.keys(book.seasons).sort().at(-1) ?? "";
  const real = model.reallyGone(series, game - 1);
  let shown = false;

  // --- your own drafts of this series, kept in this browser ---
  const key = `series ${series.id} ${who}`;
  const drafts = model.versions(series, recall(key, "browser"));
  const save = () => remember(key, drafts, "browser");
  const own = () => /** @type {model.SeriesDraft} */ (drafts[drafts.now]);
  const here = () => own().games[game - 1];
  const gone = () => model.goneIn(series, own(), game - 1);
  const start = () => ({ number: game, first: here().first, gone: gone() });
  const broken = openLink();

  const title = el("h1");
  const lead = el("p.lead");
  const row = el("div.games");
  const chips = el("div.chips");
  const bans = el("section.bans");
  const picks = el("section.picks");
  const overview = el("div.board", null, bans, picks);
  const controls = el("div.actions");
  const settings = el("div.settings");
  const verdict = el("p.verdict", { hidden: true });
  const leaves = el("section.leaves");
  const order = el("section.order");
  const paper = el("article.series-paper.paper");
  const drill = rehearsal(leaves, context);
  const say = (/** @type {string} */ first, /** @type {string} */ then) => {
    title.textContent = first;
    lead.textContent = then;
  };
  const board = draftBoard(context, { say, over: drawControls });

  /** Somebody has sent a draft. It gets a version of its own, so it never writes over one of yours. */
  function openLink() {
    const text = params.get("draft");
    if (text === null) return false;
    const found = model.unpack(text, index.champions, series);
    if (found) {
      drafts.linked = { ...found, on: true };
      drafts.now = "linked";
      save();
    }
    params.delete("draft");
    history.replaceState(history.state, "", address());
    return !found;
  }

  /** The address of this page, and of the draft on it. @param {string} [draft] */
  function address(draft) {
    const all = new URLSearchParams(params);
    if (draft) all.set("draft", draft);
    return `${location.pathname}#/draft/${series.id}${all.size ? `?${all}` : ""}`;
  }

  function draw() {
    const { on, mode } = own();
    const taken = gone();
    root.classList.toggle("drafting", on);
    overview.hidden = leaves.hidden = order.hidden = on;
    board.panel.hidden = !on;
    chips.hidden = on && !here().gone; // the games above show what is gone
    const happened = shown && played ? recorded(played) : null;
    if (on) {
      verdict.hidden = true;
      board.draw(start(), here().done, mode, move);
    } else {
      say(
        game === 1 ? `What ${team} are likely to ban and pick` : `What ${team} have left in game ${game}`,
        taken.length
          ? `Fearless draft: the ${plural(taken.length, "champion")} picked before ${taken.length === 1 ? "is" : "are"} gone for both teams.`
          : "Fearless draft: a champion that was picked is gone for the rest of the series. In the first game everything is open.",
      );
      const graded = board.show(happened ? { ...start(), first: played.firstPick } : start(), happened);
      const hits = graded?.filter((g) => g.hit).length ?? 0;
      verdict.textContent = graded
        ? `${hits} of ${team}\u2019s ${graded.length} moves were among the five names First Clear gives at that moment. Their chance stands below each pick.`
        : "";
      verdict.hidden = !graded;
    }
    drawGames();
    drawControls();
    drawSettings();
    drawGone();
    const likely = likelyBans();
    drawBans(likely);
    drawPicks();
    drill.draw(
      taken,
      likely.map((b) => b.champion),
      game,
      shown ? actualBans() : null,
    );
    roles.highlight();
  }

  /**
   * One more turn of your own draft.
   * @param {string} champion
   * @param {Role | ""} role
   */
  function move(champion, role) {
    here().done.push({ champion, role });
    goOn();
  }

  function goOn() {
    save();
    board.draw(start(), here().done, own().mode, move);
    drawGames();
    drawControls();
    drawSettings();
  }

  /** @param {boolean} on */
  function drafting(on) {
    own().on = on;
    shown = false;
    save();
    draw();
    title.focus({ preventScroll: true });
    scrollTo({ top: 0 });
  }

  /** Back to your own last turn. */
  function undo() {
    const { done, first } = here();
    do done.pop();
    while (own().mode !== "me" && done.length && turnOf(done.length, first).team !== you);
    // the other team opens the draft: they would only do the same again
    goOn();
  }

  /** All games side by side. What really happened is on it as far as it was known before this game. */
  function drawGames() {
    if (length === 1) return;
    const mine = own()
      .games.slice(0, game - 1)
      .some((g) => g.done.length);
    const twice = own().games.map((_, i) => model.clashes(series, own(), i));
    fill(
      row,
      gamebar(
        own().games.map((g, i) => {
          if (g.done.length) {
            return { picks: model.lineups(g.done, g.first), note: "", twice: twice[i] };
          }
          const past = !mine && (shown || i < game - 1) ? series.games[i] : undefined;
          return past
            ? { picks: model.playedLineups(past), note: `${names[past.won ? 0 : 1]} won`, twice: [] }
            : { picks: model.lineups([], 0), note: "", twice: [] };
        }),
        names,
        game - 1,
        (i) => set({ game: i ? String(i + 1) : null }),
      ),
      twice.map((champions, i) =>
        champions.length
          ? el(
              "p.clash",
              { role: "status" },
              `Game ${i + 1} has ${listed(champions)}, and an earlier game has used ${champions.length === 1 ? "it" : "them"} up. Draft it again.`,
            )
          : null,
      ),
    );
  }

  function drawControls() {
    const over = here().done.length >= TURNS;
    fill(
      controls,
      teamSwitch(context),
      own().on
        ? [
            over && game < length
              ? el(
                  "button.button.main",
                  {
                    type: "button",
                    onclick: () => {
                      const next = own().games[game];
                      if (!next.done.length) next.first = /** @type {0 | 1} */ (1 - here().first);
                      save();
                      set({ game: String(game + 1) });
                    },
                  },
                  `Draft game ${game + 1}`,
                )
              : null,
            el("button.button", { type: "button", disabled: !here().done.length, onclick: undo }, "Undo"),
            el("button.button", { type: "button", onclick: () => drafting(false) }, "Leave the draft"),
          ]
        : [
            played && gone().join() === real.join()
              ? el(
                  "button.button",
                  {
                    type: "button",
                    "aria-pressed": String(shown),
                    onclick: () => {
                      shown = !shown;
                      draw();
                      /** @type {HTMLElement | null} */ (
                        controls.querySelector("[aria-pressed]:not(.segmented *)")
                      )?.focus();
                    },
                  },
                  "Show what they did",
                )
              : null,
            el("button.button", { type: "button", onclick: drill.jump }, "Rehearse bans"),
            el(
              "button.button.main",
              { type: "button", onclick: () => drafting(true) },
              here().done.length ? "Back to the draft" : `Draft against ${team}`,
            ),
          ],
    );
  }

  /** Who picks first, how the other team decides, and what to do with the draft. */
  function drawSettings() {
    const some = model.begun(own());
    const any = [...model.VERSIONS, /** @type {const} */ ("linked")].some((v) => model.begun(drafts[v]));
    settings.hidden = !own().on && !any;
    fill(
      settings,
      own().on
        ? [
            setting(
              "First pick",
              [
                ["0", names[0]],
                ["1", names[1]],
              ],
              String(here().first),
              (value) => {
                Object.assign(here(), { first: value === "1" ? 1 : 0, done: [] });
                save();
                draw();
              },
            ),
            setting(
              `${team} do`,
              /** @type {[Mode, string][]} */ ([
                ["likeliest", "the likeliest"],
                ["chance", "by chance"],
                ["me", "what I click"],
              ]),
              own().mode,
              (mode) => {
                own().mode = mode;
                save();
                draw();
              },
            ),
          ]
        : null,
      setting(
        "Version",
        /** @type {[Version, string][]} */ ([
          ...model.VERSIONS.map((v) => [v, v]),
          ...(drafts.linked ? [["linked", "from the link"]] : []),
        ]),
        drafts.now,
        (version) => {
          const { on } = own();
          drafts.now = version;
          own().on = on;
          shown = false;
          save();
          draw();
        },
      ),
      some
        ? el(
            "span.keep",
            null,
            action("Copy link", "Copied", () =>
              copy(location.origin + address(model.pack(own(), index.champions))),
            ),
            el("button.button", { type: "button", onclick: printSeries }, "Print the series"),
            el(
              "button.link",
              {
                type: "button",
                onclick: () => {
                  const { on, mode } = own();
                  if (drafts.now === "linked") {
                    delete drafts.linked;
                    drafts.now = "A";
                    own().on = on;
                  } else drafts[drafts.now] = { ...model.fresh(series), on, mode };
                  save();
                  draw();
                },
              },
              "Clear",
            ),
          )
        : null,
    );
  }

  /**
   * @template {string} T
   * @param {string} name
   * @param {[T, string][]} options
   * @param {T} value
   * @param {(value: T) => void} pick
   */
  const setting = (name, options, value, pick) =>
    el(
      "span.setting",
      null,
      el("span", { "aria-hidden": "true" }, name),
      segmented(name, options, value, pick),
    );

  function printSeries() {
    seriesPaper(paper, context, own(), drafts.now);
    root.classList.add("series");
    addEventListener("afterprint", () => root.classList.remove("series"), { once: true });
    print();
  }

  function drawGone() {
    const input = el("input", {
      type: "text",
      list: "champions",
      placeholder: "Vi, Ahri, Jinx",
      "aria-label": "Champions that are gone",
      autocomplete: "off",
    });
    const add = () => {
      const found = input.value
        .split(/[,;\n\t/]+/)
        .flatMap((text) => (text.trim() ? [find(text)?.champion ?? ""] : []));
      input.setCustomValidity(found.includes("") || !found.length ? "Not a champion" : "");
      if (!input.reportValidity()) return;
      change([...new Set([...gone(), ...found])]);
      chips.querySelector("input")?.focus();
    };
    input.addEventListener("input", () => {
      input.setCustomValidity("");
      if (index.champions.some((c) => plain(c) === plain(input.value) && c === input.value)) add(); // taken from the list
    });
    fill(
      chips,
      el("span.name", null, game === 1 ? "Gone" : `Gone before game ${game}`),
      gone().map((champion) =>
        el(
          "button.chip",
          {
            type: "button",
            "aria-label": `${champion} is open again`,
            onclick: () => change(gone().filter((c) => c !== champion)),
          },
          champion,
        ),
      ),
      el(
        "form",
        {
          onsubmit: (/** @type {Event} */ event) => {
            event.preventDefault();
            add();
          },
        },
        input,
        el("button.button", { type: "submit" }, "Add"),
      ),
      here().gone
        ? el(
            "button.link",
            { type: "button", onclick: () => change(null) },
            game === 1 ? "Start again" : "As it was",
          )
        : null,
    );
  }

  /** @param {string[] | null} next null to go back to what the games before leave open */
  function change(next) {
    const usual = model.follows(series, own(), game - 1);
    Object.assign(here(), { gone: next?.join() === usual.join() ? null : next, done: [] });
    save();
    shown = false;
    draw();
  }

  const actions = played?.draft ?? [];
  const did = (/** @type {string} */ act, /** @type {(a: typeof actions[number]) => boolean} */ which) =>
    actions.filter((a) => a[1] === act && a[2] === who && which(a));

  const actualBans = () => did("ban", (a) => a[0] <= PHASE_ONE).map((a) => a[3]);

  const likelyBans = () => openingBans(series, who, new Set(gone())).slice(0, NAMES);

  /** @param {{ champion: string, chance: number }[]} likely */
  function drawBans(likely) {
    const actual = actualBans();
    const caught = actual.filter((c) => likely.some((l) => l.champion === c));
    const score = book.bans[year].caught[league];
    fill(
      bans,
      el("h2", null, "Opening bans"),
      table(
        likely.map(({ champion, chance }) => [
          mark(shown && actual.includes(champion), champion, playedBy(champion)),
          chance,
        ]),
      ),
      shown
        ? el(
            "p.result",
            null,
            actual.length
              ? `They banned ${listed(actual)}. ${caught.length} of ${actual.length} ${caught.length === 1 ? "is" : "are"} among the five.`
              : "No ban is recorded.",
          )
        : el(
            "p.small.quiet",
            null,
            `In the record five names like these catch ${score.ours.mean.toFixed(2)} of the three opening bans. The five most banned of the last ${index.rules.sheetGames} games catch ${score.last20.mean.toFixed(2)}.`,
          ),
    );
  }

  /**
   * Who of the other team plays it, and how often?
   * @param {string} champion
   */
  function playedBy(champion) {
    const [most] = series.pools[1 - who]
      .filter((p) => p.games[champion])
      .sort((a, b) => b.games[champion] - a.games[champion]);
    return most ? `${most.name}, ${plural(most.games[champion], "game")}` : "";
  }

  function drawPicks() {
    const left = new Set(gone());
    const score = book.picks[league];
    let hits = 0;
    const columns = series.picks.players[who].map((player) => {
      const role = /** @type {Role} */ (player.role);
      const likely = likelyPicks(player, series.picks.roles[role], series.picks.trust, left, 1).slice(
        0,
        NAMES,
      );
      const actual = did("pick", (a) => a[4] === role)[0]?.[3];
      const hit = likely.some(([c]) => c === actual);
      if (hit) hits++;
      const games = series.pools[who].find((p) => p.role === role)?.games ?? {};
      return el(
        "div",
        null,
        el("h3", null, player.name, el("span.quiet", null, ` ${ROLES[role]}`)),
        table(
          likely.map(([champion, chance]) => [
            mark(shown && champion === actual, champion, plural(games[champion] ?? 0, "game")),
            chance,
          ]),
        ),
        shown && actual && !hit
          ? el("p.small", null, mark(true, actual, `${plural(games[actual] ?? 0, "game")} before`))
          : null,
      );
    });
    fill(
      picks,
      el("h2", null, "Likely picks"),
      el("div.roles", null, columns),
      shown
        ? el(
            "p.result",
            null,
            `${hits} of the five picks ${hits === 1 ? "is" : "are"} among the names above.`,
          )
        : el(
            "p.small.quiet",
            null,
            `In the record the pick is one of these five names in ${percent(score.before_bans.both.mean)} of the cases, and in ${percent(score.bans_known.both.mean)} once the bans are known. Games: how often the player picked it this season.`,
          ),
    );
  }

  const roles = firstThree(order, book, year, team, series.firstThree[who], () => game - 1);
  title.tabIndex = -1;
  fill(
    root,
    el("div.head", null, el("div.words", null, title, lead), controls),
    broken
      ? el(
          "p.small",
          { role: "status" },
          "This link does not hold a draft that fits here. It may be cut off, or come from other data.",
        )
      : null,
    row,
    settings,
    chips,
    el(
      "datalist",
      { id: "champions" },
      index.champions.map((c) => el("option", { value: c })),
    ),
    board.stage,
    verdict,
    board.news,
    board.panel,
    overview,
    leaves,
    order,
    paper,
  );
  draw();
  if (index.champions.includes(params.get("ban") ?? "")) drill.jump();
  return () => {
    roles.stop();
    board.stop();
  };
}

/**
 * A champion with a word about it, and a filled dot if it really happened.
 * @param {boolean} happened
 * @param {string} champion
 * @param {string} note
 */
const mark = (happened, champion, note) =>
  el(
    "span",
    { class: `champ${happened ? " did" : ""}` },
    face(champion),
    el(
      "span",
      null,
      el("b", null, champion, happened ? el("i.mark.yes", { title: "This is what they did" }) : null),
      note ? el("small", null, note) : null,
    ),
  );

/**
 * A small table. The last column is a chance and gets a bar behind the row.
 * @param {[HTMLElement, number][]} rows
 */
function table(rows) {
  return el(
    "table.chances",
    null,
    el(
      "thead",
      null,
      el(
        "tr",
        null,
        ["Champion", "Chance"].map((h) => el("th", { scope: "col" }, el("span.vh", null, h))),
      ),
    ),
    el(
      "tbody",
      null,
      rows.map(([entry, chance]) =>
        el(
          "tr",
          { style: { "--chance": chance.toFixed(3) } },
          el("td", null, entry),
          el("td", null, percent(chance)),
        ),
      ),
    ),
  );
}

/**
 * Which role do teams fix early? For all teams this is tested, for one team it is only its history.
 * @param {HTMLElement} box
 * @param {ScoreBook} book
 * @param {string} year
 * @param {string} team
 * @param {Record<Role, [number, number][]>} own
 * @param {() => number} now which game it is, 0 for the first
 */
function firstThree(box, book, year, team, own, now) {
  const roles = /** @type {Role[]} */ (Object.keys(ROLES));
  const all = book.fearless.first_three;
  const steps = Object.keys(all.top.by_game);
  const mover = roles.reduce((a, b) => (all[b].change.mean > all[a].change.mean ? b : a));
  const shares = (/** @type {Role} */ r) => steps.map((s) => all[r].by_game[s].share);
  const [first, last] = [shares(mover)[0], shares(mover).at(-1) ?? 0];
  const chart = el("div.chart", {
    role: "img",
    "aria-label": roles.map((r) => `${ROLES[r]}: ${shares(r).map(percent).join(", ")}`).join("; "),
  });
  fill(
    box,
    el(
      "div",
      null,
      el(
        "h2",
        null,
        `${ROLES[mover] === "support" ? "Supports" : ROLES[mover]} move up as champions run out`,
      ),
      el(
        "p",
        null,
        `In game one ${percent(first)} of the teams pick ${ROLES[mover]} in their first three, in games four and five ${percent(last)}. Counted on ${plural(book.fearless.drafts, "draft")} of ${year}.`,
      ),
      el(
        "p",
        null,
        `${team}: ${listed(own[mover].map(([k, n], i) => `${k} of ${n} ${i < 3 ? `in game ${["one", "two", "three"][i]}` : "later"}`))}. That is history, not a forecast, such numbers of a single team do not last.`,
      ),
    ),
    chart,
  );
  const isNow = (/** @type {number} */ i) => i === Math.min(now(), steps.length - 1);
  const highlight = () =>
    chart.querySelectorAll(".mid").forEach((text, i) => text.classList.toggle("now", isNow(i)));
  const stop = sized(chart, (width, rem) => {
    const [left, right, top, bottom] = [2.4 * rem, 5 * rem, rem, 2 * rem];
    const height = 15 * rem;
    const x = scale(0, steps.length - 1, left + 0.5 * rem, width - right);
    const y = scale(0.2, 0.9, height - bottom, top);
    const ends = apart(
      roles.map((r) => y(shares(r).at(-1) ?? 0)),
      1.15 * rem,
    );
    return svg(
      "svg",
      { width, height, viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true" },
      [0.25, 0.5, 0.75]
        .map((v) => [
          rule(left, y(v), width - right, y(v), "grid"),
          label(left - 0.5 * rem, y(v) + 0.3 * rem, percent(v), { class: "tick end" }),
        ])
        .flat(),
      steps.map((s, i) =>
        label(x(i), height - 0.4 * rem, `game ${s.replace("-", " and ")}`, {
          class: `tick mid${isNow(i) ? " now" : ""}`,
        }),
      ),
      [...roles.filter((r) => r !== mover), mover].map((r) =>
        svg(
          "g",
          { class: r === mover ? "series who" : "series" },
          svg("polyline", {
            points: shares(r)
              .map((v, i) => `${x(i)},${y(v)}`)
              .join(" "),
          }),
          shares(r).map((v, i) => svg("circle", { cx: x(i), cy: y(v), r: 0.25 * rem })),
          label(width - right + 0.6 * rem, ends[roles.indexOf(r)] + 0.32 * rem, ROLES[r]),
        ),
      ),
    );
  });
  return { stop, highlight };
}
