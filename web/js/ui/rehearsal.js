// One exercise for the team meeting. The forecasts above it stay untouched by the coach's choices.
import { el, fill } from "../dom.js";
import { day, listed, plural } from "../format.js";
import { whatIsLeft } from "../model/pool.js";
import { hardestBans, openingTrios, rehearse, stressTest } from "../model/rehearsal.js";
import { cautions } from "../model/words.js";
import { practice } from "./depth.js";
import { face } from "./face.js";

/** @import { Context } from "../main.js" */
/** @import { Pool } from "../types" */
/** @import { Lineup } from "../model/rehearsal.js" */
/** @typedef {NonNullable<ReturnType<typeof stressTest>>} Report */
const ROLE = { top: "Top", jng: "Jungle", mid: "Mid", bot: "Bot", sup: "Support" };

/**
 * @param {HTMLElement} box
 * @param {Context} context
 */
export function rehearsal(box, { series, who, index, book, params }) {
  const team = series.teams[1 - who];
  const rivals = series.teams[who].name;
  const players = series.pools[1 - who];
  const heading = el("h2", { tabindex: "-1" }, `What that leaves ${team.name}`);
  const slots = el("div.slots", { role: "group", "aria-label": "Opening bans to rehearse" });
  const shortcuts = el("div.actions");
  const call = el("p.call", { role: "status" });
  const note = el("p.small.quiet", { hidden: true });
  const sweep = el("div.sweep", { hidden: true });
  const review = el("div", { hidden: true });
  const formation = el("div.formation");
  const details = el("details", null, el("summary", null, "See the player pools and how this works"));
  const pools = el("div.roles");
  details.append(
    pools,
    el(
      "p.small.quiet",
      null,
      "The lists show up to four open picks per player and any bans. We fill as many roles as we can with different champions the players have used this season, then choose the lineup with the most games between them. We try losing each pick separately and start with the one that costs the most roles, then games. Ties give one possible lineup. Check the matchups and team composition yourself.",
    ),
  );
  const paper = el("article.drill-paper.paper");
  const header = el(
    "div.head",
    null,
    el(
      "div.words",
      null,
      heading,
      el(
        "p.lead",
        null,
        `Rehearse three ${rivals} bans. Then take away one pick to test the backup plan. The forecasts above stay fixed.`,
      ),
    ),
    el("button.button", { type: "button", onclick: () => print() }, "Print this drill"),
  );
  fill(
    box,
    header,
    el("div.drill-controls", null, slots, shortcuts),
    note,
    sweep,
    call,
    formation,
    details,
    review,
    paper,
  );

  /**
   * @param {string[]} gone
   * @param {string[]} shortlist
   * @param {number} game
   * @param {string[] | null} recorded
   */
  function draw(gone, shortlist, game, recorded) {
    const choices = index.champions.filter((c) => !gone.includes(c));
    const worst = hardestBans(players, shortlist, gone);
    const top = shortlist.slice(0, 3);
    const trios = openingTrios(shortlist, gone);
    /**
     * @param {string[]} names
     * @param {Report | null} [report]
     */
    function choose(names, report = null) {
      inputs.forEach((input, i) => (input.value = names[i] ?? ""));
      prepare(report);
    }
    const inputs = [1, 2, 3].map((n) =>
      el(
        "select",
        { "aria-label": `Opening ban ${n}`, onchange: () => prepare() },
        el("option", { value: "" }, "No ban"),
        choices.map((name) => el("option", { value: name }, name)),
      ),
    );
    const faces = inputs.map(() => el("span"));
    fill(
      slots,
      inputs.map((input, i) => el("div.slot", null, faces[i], input)),
    );
    const preset = (/** @type {string} */ name, /** @type {string[]} */ picks) =>
      el(
        "button.button",
        { type: "button", "data-preset": picks.join(), onclick: () => choose(picks) },
        name,
      );
    const scan = el(
      "button.button",
      {
        type: "button",
        onclick: () => {
          const report = stressTest(players, gone, trios);
          if (report) choose(report.rows[0].bans, report);
        },
      },
      `Test all ${trios.length} trios`,
    );
    fill(
      shortcuts,
      preset("Top three", top),
      preset("Most games removed", worst),
      trios.length > 1 ? scan : null,
      recorded && recorded.length && recorded.every((c) => choices.includes(c))
        ? preset("Use actual bans", recorded)
        : null,
    );

    /** @param {Report | null} [report] */
    function prepare(report = null) {
      note.hidden = true;
      const bans = inputs.map((input) => input.value).filter(Boolean);
      inputs.forEach((input, i) => fill(faces[i], input.value ? face(input.value) : null));
      for (const input of inputs)
        for (const option of input.options)
          option.disabled = option.value !== input.value && bans.includes(option.value);
      for (const button of shortcuts.querySelectorAll("button[data-preset]"))
        button.setAttribute(
          "aria-pressed",
          String(!report && button.getAttribute("data-preset") === bans.join()),
        );
      const { first, tests } = rehearse(players, gone, bans);
      const lost = players.map((player) => whatIsLeft(player.games, new Set(gone), new Set(bans), 4));
      const removed = lost.reduce(
        (sum, p) => sum + p.rows.filter((r) => r.banned).reduce((s, r) => s + r.games, 0),
        0,
      );
      fill(
        pools,
        players.map((p, i) => pool(p, lost[i])),
      );
      const reasons = `These bans cover ${plural(removed, "pick")} by this lineup this season. “Most games removed” chooses three from the five likely bans to cover the most past picks.`;
      const summary = el("p.small.quiet", { "aria-live": "polite" }, reasons);
      const cards = el("div.roles");
      const buttons = players.map((p, i) => {
        const picked = first.champions[i];
        return picked
          ? el(
              "button.deny",
              {
                type: "button",
                onclick: () => show(tests.find((test) => test.i === i)),
              },
              face(picked),
              el(
                "span",
                null,
                el("span", null, "Take away ", el("b", null, picked)),
                el("span.small", null, plural(p.games[picked], "game")),
              ),
            )
          : null;
      });
      const backups = players.map(() => el("p.backup"));
      fill(
        cards,
        players.map(({ name, role }, i) =>
          el(
            "div.position",
            null,
            el("h3", null, name, el("span.quiet", null, ` · ${ROLE[role]}`)),
            el(
              "div.pool-meter",
              { "aria-hidden": "true" },
              el("i", {
                style: { width: lost[i].total ? `${100 * (1 - lost[i].lost / lost[i].total)}%` : "0%" },
              }),
            ),
            el(
              "p.small.quiet.pool-count",
              null,
              lost[i].total
                ? `${lost[i].total - lost[i].lost} of ${lost[i].total} past picks open`
                : "No games this season",
            ),
            buttons[i] ?? el("p.missing", null, "No distinct pick on file"),
            backups[i],
          ),
        ),
      );
      fill(formation, cards, summary);

      /** @param {typeof tests[number] | undefined} test */
      function show(test) {
        const denied = test?.denied;
        const backup = test?.backup ?? first;
        const prompt = question(players, first, backup, test?.i);
        const active = report && test === tests[0] ? report : null;
        const finding = active ? explain(active, backup) : "";
        scan.setAttribute("aria-pressed", String(!!active));
        sweep.hidden = !active;
        review.hidden = !active || !players.length;
        fill(review, active && practice(players, gone, trios));
        fill(
          sweep,
          active &&
            comparison(active, bans, finding, (names) => {
              choose(names, active);
              sweep.querySelector("summary")?.focus();
            }),
        );
        fill(call, prompt);
        for (const [i, p] of players.entries()) {
          const pick = backup.champions[i];
          const changed = pick !== first.champions[i];
          const button = buttons[i];
          if (button) button.setAttribute("aria-pressed", String(i === test?.i));
          fill(
            backups[i],
            changed && pick
              ? [
                  face(pick),
                  el(
                    "span",
                    null,
                    el("span.quiet", null, "Switch to "),
                    el("b", null, pick),
                    el("span.small", null, plural(p.games[pick], "game")),
                  ),
                ]
              : pick
                ? `Keep ${pick}`
                : "Bring a new pick",
          );
        }
        const label = (/** @type {Lineup} */ plan, /** @type {number} */ i) => {
          const c = plan.champions[i];
          return c ? `${c} (${players[i].games[c]})` : "New pick needed";
        };
        fill(
          paper,
          el(
            "header",
            null,
            el("h1", null, `${team.name} against ${rivals}`),
            el(
              "p",
              null,
              `Game ${game} draft drill · Picks before ${day(series.before)} ${series.before.slice(0, 4)}.${index.madeUp ? " Made-up league." : ""}`,
            ),
            cautions(team, series.before, index.rules.oldDays, book).map((text) => el("p", null, text)),
          ),
          el("h2", null, "Rehearsal"),
          el("p", null, `Earlier picks gone · ${listed(gone) || "None"}`),
          el("p", null, `${rivals} opening bans to test · ${listed(bans) || "None"}`),
          finding && el("p", null, finding),
          el("h2", null, prompt),
          el(
            "table",
            null,
            el(
              "thead",
              null,
              el(
                "tr",
                null,
                [
                  "Player",
                  "Role",
                  "First plan",
                  denied ? `Without ${denied}` : "Backup",
                  "Other open picks",
                ].map((h) => el("th", { scope: "col" }, h)),
              ),
            ),
            el(
              "tbody",
              null,
              players.map((p, i) => {
                const more = Object.entries(p.games)
                  .filter(
                    ([c]) =>
                      !gone.includes(c) &&
                      !bans.includes(c) &&
                      !first.champions.includes(c) &&
                      !backup.champions.includes(c),
                  )
                  .sort((a, b) => b[1] - a[1])
                  .slice(0, 2)
                  .map(([c]) => c);
                return el(
                  "tr",
                  null,
                  [p.name, ROLE[p.role], label(first, i), label(backup, i), more.join(", ") || "—"].map((v) =>
                    el("td", null, v),
                  ),
                );
              }),
            ),
          ),
          el(
            "p.small",
            null,
            "Games played this season in brackets. Each plan uses distinct champions. Other open picks are individual options and may overlap.",
          ),
          el("h2", null, "Which matchup makes us change the plan?"),
          el("div.write-in"),
          el("div.write-in"),
          el(
            "footer",
            null,
            "First Clear · Practice exercise based on past picks. Check composition and patch before using it.",
          ),
        );
      }
      show(tests[0]);
    }
    const requested = params.get("ban") ?? "";
    choose(
      choices.includes(requested)
        ? [requested, ...shortlist.filter((c) => c !== requested)].slice(0, 3)
        : top,
    );
    note.hidden = !gone.includes(requested);
    if (!note.hidden)
      note.textContent = `${requested} was already picked earlier. Here are the three most likely bans still open.`;
  }
  return {
    draw,
    jump: () => {
      heading.focus({ preventScroll: true });
      box.scrollIntoView({ block: "start" });
    },
  };
}

/**
 * @param {Lineup} plan
 */
const cover = (plan) => `${plural(plan.filled, "role")} · ${plural(plan.games, "past pick")}`;

/**
 * @param {Report} report
 * @param {Lineup} selected
 */
function explain({ rows, top, hardest, shared }, selected) {
  const worst = rows[0];
  const n = hardest.length;
  const total = rows.length;
  const same = rows.every(
    (row) =>
      row.denied === worst.denied &&
      row.first.champions.every((c, i) => c === worst.first.champions[i]) &&
      row.backup.champions.every((c, i) => c === worst.backup.champions[i]),
  );
  if (same) return `All ${total} trios give the same drill. The backup covers ${cover(worst.backup)}.`;
  if (n === total)
    return `All ${total} trios tie after the toughest loss. Each backup covers ${cover(worst.backup)}.`;
  const reason =
    n === 1
      ? `Of ${total} trios, banning ${listed(worst.bans)} leaves the least cover.`
      : `${n} of ${total} trios tie for least cover.${shared.length ? ` All ${n} ban ${listed(shared)}.` : ""}`;
  if (selected.filled !== worst.backup.filled || selected.games !== worst.backup.games)
    return `${reason} Least cover after one loss · ${cover(worst.backup)}. Selected drill · ${cover(selected)}.`;
  const baseline = hardest.includes(top)
    ? "That includes the top three."
    : `The top three leave ${plural(top.backup.filled, "role")} with ${plural(top.backup.games, "past pick")}.`;
  return `${reason} After one more loss, the backup covers ${plural(worst.backup.filled, "role")} with ${plural(worst.backup.games, "past pick")}. ${baseline}`;
}

/**
 * @param {Report} report
 * @param {string[]} selected
 * @param {string} finding
 * @param {(names: string[]) => void} load
 */
function comparison({ rows }, selected, finding, load) {
  return [
    el("p", { role: "status" }, finding),
    el(
      "details",
      null,
      el("summary", null, "Compare trios and load a drill"),
      el(
        "p.small.quiet",
        null,
        "Each trio loses one more champion. We show the loss that leaves the fewest roles covered, then the fewest past picks. Ties follow shortlist order.",
      ),
      rows.map(({ bans, denied, backup }) =>
        el(
          "button.trio-choice",
          {
            type: "button",
            "aria-pressed": String(bans.join() === selected.join()),
            onclick: () => load(bans),
          },
          el("b", null, listed(bans)),
          el("span", null, denied ? `Take ${denied}` : "No pick on file"),
          el("span", null, cover(backup)),
        ),
      ),
    ),
  ];
}

/**
 * @param {Pool[]} players
 * @param {Lineup} first
 * @param {Lineup} backup
 * @param {number | undefined} i
 */
function question(players, first, backup, i) {
  const holes = players.filter((_, k) => !backup.champions[k]).map((p) => p.name);
  if (i === undefined) return "No lineup on file. Ask each player to bring a new pick.";
  const lost = first.champions[i];
  if (holes.length)
    return `If they take ${lost}, find a new pick for ${listed(holes)}. Past picks alone leave a gap.`;
  const name = players[i].name;
  return `If they take ${lost}, can ${name} play ${backup.champions[i]}? This season, ${name} played ${plural(players[i].games[String(lost)], "game")} on ${lost} and ${players[i].games[String(backup.champions[i])]} on ${backup.champions[i]}.`;
}

/**
 * @param {Pool} player
 * @param {ReturnType<typeof whatIsLeft>} left
 */
function pool({ name, role }, { total, lost, rows }) {
  return el(
    "div",
    null,
    el("h3", null, name, el("span.quiet", null, ` · ${ROLE[role]}`)),
    el("p.small.quiet", null, `${total - lost} of ${plural(total, "game")} left`),
    el(
      "table.pool",
      null,
      el(
        "thead",
        null,
        el("tr", null, el("th", { scope: "col" }, "Champion"), el("th", { scope: "col" }, "Games")),
      ),
      el(
        "tbody",
        null,
        rows.map(({ champion, games, banned }) =>
          el(
            "tr",
            { class: banned ? "out" : "" },
            el("td", null, banned ? [el("s", null, champion), el("span.vh", null, " banned")] : champion),
            el("td", null, String(games)),
          ),
        ),
      ),
    ),
  );
}
