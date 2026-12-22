// Where is the enemy jungler? The half in which the first camp falls says it better than anything else.
import { loadBytes } from "../data.js";
import { animate, calm, el, fill, svg } from "../dom.js";
import { capital, clock, percent, plural } from "../format.js";
import { forecast, readTables, wave, windows } from "../model/jungler.js";
import { label, rule, scale, sized } from "../ui/chart.js";
import { segmented, teamSwitch } from "../ui/controls.js";
import { riftView } from "../ui/rift.js";

/** @import { Context } from "../main.js" */
/** @import { ScoreBook, SheetLine, Starts } from "../types" */

const SURE = 0.75; // a window is worth a call from this chance on
const CAMPS = { "Blue Buff": "Blue", "Red Buff": "Red" };

/**
 * @param {HTMLElement} root
 * @param {Context} context
 */
export async function mapPage(root, context) {
  const { index, book, series, who, params, set } = context;
  const tables = readTables(await loadBytes(series.chances), index.map);
  const name = series.teams[who].lineup.jng;
  const played = series.games.length;
  const game = played ? Math.min(Math.max(Math.floor(Number(params.get("game")) || 1), 1), played) : 0;
  const ours = game ? series.games[game - 1].side : params.get("side") === "blue" ? "blue" : "red";
  const red = who ? ours === "blue" : ours === "red"; // the side of the team this page is about
  const habit = series.sheets[who].find((l) => l.id === "j_start_top");
  const usual = habit?.bySide?.[red ? 1 : 0][1] ?? habit?.expect ?? habit?.league ?? 0.5;
  const been = game ? placesOf(series.places[who][game - 1]) : null; // the place every 15 seconds
  const [begin, end] = [index.map.clock[0], index.map.clock[index.map.clock.length - 1]];

  /** @type {"top" | "bot" | "unseen"} */
  let start = usual >= 0.5 ? "top" : "bot";
  const asked = params.get("start");
  if (asked === "top" || asked === "bot" || asked === "unseen") start = asked;
  let t = Math.min(end, Math.max(begin, Number(params.get("t")) || 150));
  let shown = false;
  let playing = () => {};

  const title = el("h1");
  const lead = el("p.lead");
  const truth = el("p.lead", { hidden: true });
  const rift = riftView(index.map);
  const [topside, botside] = [el("p.half.north"), el("p.half.south")];
  rift.node.append(topside, botside);
  const starts = el("div");
  const tide = el("div.tide", {
    role: "slider",
    tabindex: "0",
    "aria-label": "Time of the game",
    "aria-valuemin": begin,
    "aria-valuemax": end,
  });
  const calls = el("section.calls");
  const play = el(
    "button.button",
    { type: "button", onclick: () => (playing === idle ? run() : halt()) },
    "Play",
  );
  const reveal = el(
    "button.button",
    {
      type: "button",
      "aria-pressed": "false",
      onclick: () => {
        shown = !shown;
        reveal.setAttribute("aria-pressed", String(shown));
        redraw();
        move(t);
      },
    },
    `Show where ${name} was`,
  );

  const question = () => ({ red, startTop: start === "unseen" ? usual : start === "top" ? 1 : 0 });

  // both are set by the chart once it knows its size
  /** @type {(t: number) => void} */
  let cursor;
  let toTime = (/** @type {number} */ x) => x;
  /** @param {number} to */
  function move(to) {
    t = Math.round(Math.min(end, Math.max(begin, to)));
    const { places, top } = forecast(tables, question(), t);
    const chance = Math.max(top, 1 - top);
    const half = top >= 0.5 ? "topside" : "botside";
    title.textContent =
      chance < 0.6
        ? `At ${clock(t)} ${name} can be on either half`
        : `At ${clock(t)} ${name} is ${half}: ${percent(chance)}`;
    fill(topside, el("b", null, percent(top)), " topside");
    fill(botside, el("b", null, percent(1 - top)), " botside");
    tide.setAttribute("aria-valuenow", String(t));
    tide.setAttribute("aria-valuetext", `${clock(t)}, ${half} ${percent(chance)}`);
    rift.heat(tables, red, places);
    const place = shown && been ? been[Math.round((t - begin) / 15)] : null;
    rift.real(place);
    lead.hidden = shown;
    truth.hidden = !shown;
    truth.textContent =
      place === null
        ? ""
        : `In game ${game} ${name} was here at this moment: ${placeName(index.map.places[place])}.`;
    cursor?.(t);
  }

  /** Everything that depends on the start. */
  function redraw() {
    fill(
      starts,
      segmented(
        "Start of the first clear",
        [
          ["top", "Topside start"],
          ["bot", "Botside start"],
          ["unseen", "Start not seen"],
        ],
        start,
        (value) => {
          start = value;
          redraw();
          move(t);
        },
      ),
    );
    lead.textContent =
      start === "unseen"
        ? `Nobody saw the first camp. ${name} starts topside in ${percent(usual)} of such games, and that is all there is to go by.`
        : `The first camp was seen ${start === "top" ? "topside" : "botside"}. From then on every jungler swings between the two halves like a pendulum, so prepare for the clock and not for the name.`;
    fill(
      calls,
      el("h2", null, "Windows to remember"),
      windowTable(),
      el("p.small.quiet", null, checked(book, index.season)),
    );
    drawTide();
  }

  function windowTable() {
    // the first one is the start itself
    const found = windows(tables, question(), SURE).filter((w) => start === "unseen" || w.from > begin);
    if (!found.length)
      return el(
        "p",
        null,
        `There is no moment at which one half reaches ${percent(SURE)}. Try to see the first camp.`,
      );
    return el(
      "ul.windows",
      null,
      found.map((w) =>
        el(
          "li",
          null,
          el(
            "button",
            { type: "button", onclick: () => move(5 * Math.round((w.from + w.to) / 10)) },
            el("b", null, `${clock(w.from)} to ${clock(w.to)}`),
            el("span", null, w.top ? "topside" : "botside"),
            el("span.quiet", null, `up to ${percent(w.best)}`),
          ),
        ),
      ),
    );
  }

  let stopTide = () => {};
  function drawTide() {
    stopTide();
    const tops = wave(tables, question());
    stopTide = sized(tide, (width, rem) => {
      const height = 11 * rem;
      const [left, right, above, below] = [4.4 * rem, 0.5 * rem, 1.5 * rem, 2 * rem];
      const x = scale(begin, end, left, width - right);
      const y = scale(1, 0, above, height - below);
      toTime = scale(left, width - right, begin, end);
      const line = tops.map((v, i) => `${x(index.map.clock[i])},${y(v)}`);
      const time = label(0, 0, "", { class: "time mid" });
      const hand = svg(
        "g",
        { class: "hand" },
        rule(0, above - 0.2 * rem, 0, height - below, "stem"),
        svg("circle", { r: 0.5 * rem }),
      );
      cursor = (now) => {
        hand.setAttribute("transform", `translate(${x(now)} 0)`);
        hand.lastElementChild?.setAttribute("cy", String(y(forecast(tables, question(), now).top)));
        time.setAttribute("x", String(Math.min(width - 1.4 * rem, Math.max(1.4 * rem, x(now)))));
        time.setAttribute("y", String(0.85 * rem));
        time.textContent = clock(now);
      };
      // in mid lane and in the base nobody is on one of the two halves
      const marks = (shown && been ? been : []).map((place, i) =>
        place === null
          ? null
          : svg("circle", {
              class: "was",
              cx: x(begin + 15 * i),
              cy: y(index.map.topside[place]),
              r: 0.24 * rem,
            }),
      );
      const drawing = svg(
        "svg",
        { width, height, viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true" },
        svg("polygon", {
          class: "swing",
          points: [`${x(begin)},${y(0.5)}`, ...line, `${x(end)},${y(0.5)}`].join(" "),
        }),
        rule(left, above, width - right, above, "grid"),
        rule(left, y(0.5), width - right, y(0.5), "grid"),
        rule(left, height - below, width - right, height - below, "grid"),
        svg("polyline", { class: "wave", points: line.join(" ") }),
        (width > 26 * rem ? [2, 4, 6, 8, 10] : [2, 4, 6, 8]).map((m) =>
          label(x(60 * m), height - 0.5 * rem, `${m}:00`, { class: `tick ${m === 10 ? "end" : "mid"}` }),
        ),
        label(0, above + 0.35 * rem, "topside"),
        label(0, height - below + 0.1 * rem, "botside"),
        marks.filter((m) => m !== null),
        hand,
        time,
      );
      cursor?.(t);
      return drawing;
    });
  }

  // --- moving through time ------------------------------------------------------------------------------------------
  const idle = () => {};
  function halt() {
    playing();
    playing = idle;
    play.textContent = "Play";
  }
  function run() {
    const from = t >= end - 5 ? begin : t;
    play.textContent = "Stop";
    if (calm()) {
      const steps = setInterval(() => (t >= end ? halt() : move(t + 15)), 700);
      playing = () => clearInterval(steps);
      if (from !== t) move(from);
    } else playing = animate((end - from) * 24, (done) => move(from + (end - from) * done), halt);
  }
  playing = idle;
  const at = (/** @type {PointerEvent} */ event) =>
    move(toTime(event.clientX - tide.getBoundingClientRect().left));
  let held = false;
  tide.addEventListener("pointerdown", (event) => {
    halt();
    held = true;
    tide.setPointerCapture(event.pointerId);
    at(event);
  });
  tide.addEventListener("pointermove", (event) => held && at(event));
  for (const over of ["pointerup", "pointercancel"]) tide.addEventListener(over, () => (held = false));
  tide.addEventListener("keydown", (event) => {
    /** @type {Record<string, number>} */
    const steps = {
      ArrowRight: 5,
      ArrowUp: 5,
      ArrowLeft: -5,
      ArrowDown: -5,
      PageUp: 30,
      PageDown: -30,
      Home: -end,
      End: end,
    };
    if (!(event.key in steps)) return;
    event.preventDefault();
    halt();
    move(t + steps[event.key]);
  });

  fill(
    root,
    el(
      "div.head",
      null,
      el("div.words", null, title, lead, truth),
      el("div.actions", null, teamSwitch(context), been ? reveal : null),
    ),
    el(
      "div.rift",
      null,
      rift.node,
      el(
        "div.talk",
        null,
        el(
          "div.actions",
          null,
          starts,
          played
            ? segmented(
                "Game",
                series.games.map(
                  (_, i) => /** @type {[string, string]} */ ([String(i + 1), `Game ${i + 1}`]),
                ),
                String(game),
                (v) => set({ game: v }),
              )
            : segmented(
                "Side",
                [
                  ["blue", "Blue side"],
                  ["red", "Red side"],
                ],
                red ? "red" : "blue",
                (v) => set({ side: (v === "red") === !!who ? "blue" : "red" }),
              ),
        ),
        el("div.tape", null, play, tide),
        calls,
        usualStarts(series.starts[who], name, index.map.places, habit, rift.route),
      ),
    ),
  );
  redraw();
  move(t);
  return () => {
    halt();
    stopTide();
    rift.stop();
  };
}

/**
 * How good is this?
 * @param {ScoreBook} book
 * @param {number} season
 */
function checked(book, season) {
  const year = String(season) in book.start ? String(season) : (Object.keys(book.start).sort().at(-1) ?? "");
  const found = book.start[year];
  return `Checked on ${plural(found.junglers / 2, "game")} of ${year}, from 2:00 to 10:00: with the start seen this names the right half ${percent(found.known.mean)} of the time. The clock alone gets ${percent(found.clock.mean)}.`;
}

/**
 * @param {string} digits
 * @returns {(number | null)[]}
 */
const placesOf = (digits) => [...digits].map((d) => (d === "-" ? null : parseInt(d, 36)));

/**
 * How the jungler usually starts, counted over the season.
 * @param {Record<"blue" | "red", Starts>} starts
 * @param {string} name
 * @param {string[]} places
 * @param {SheetLine | undefined} habit
 * @param {(route: number[] | null) => void} show
 */
function usualStarts(starts, name, places, habit, show) {
  const games = starts.blue.games + starts.red.games;
  if (!games) return null;
  /** @type {HTMLButtonElement | null} */
  let pressed = null;
  const row = (
    /** @type {"blue" | "red"} */ side,
    /** @type {number[]} */ route,
    /** @type {number} */ times,
  ) => {
    const button = el(
      "button.start",
      {
        type: "button",
        "aria-pressed": "false",
        onclick: () => {
          const again = pressed === button;
          pressed?.setAttribute("aria-pressed", "false");
          pressed = again ? null : button;
          pressed?.setAttribute("aria-pressed", "true");
          show(again ? null : route);
        },
      },
      el("b", null, String(times)),
      el("span", null, camps(route, side, places)),
    );
    return el("li", null, button);
  };
  const by = habit?.bySide;
  return el(
    "section",
    null,
    el("h2", null, `How ${name} starts`),
    el(
      "p",
      null,
      `Topside in ${starts.blue.topside + starts.red.topside} of ${plural(games, "game")} this season.` +
        (by
          ? ` Expect ${percent(by[0][1])} on the blue side and ${percent(by[1][1])} on the red side, the league is at ${percent(by[0][0])} and ${percent(by[1][0])}.`
          : ""),
    ),
    /** @type {const} */ (["blue", "red"]).map((side) => {
      const { games: n, routes } = starts[side];
      if (!n) return null;
      const others = n - routes.reduce((sum, [, times]) => sum + times, 0);
      return el(
        "div.starts",
        null,
        el("h3", null, `${capital(side)} side, ${plural(n, "game")}`),
        el(
          "ul",
          null,
          routes.map(([route, times]) => row(side, route, times)),
        ),
        others ? el("p.small", null, `${others} ${others === 1 ? "start" : "starts"} of other kinds.`) : null,
      );
    }),
  );
}

/**
 * Camp names without the own side.
 * @param {number[]} route
 * @param {"blue" | "red"} side
 * @param {string[]} places
 */
const camps = (route, side, places) =>
  capital(route.map((place) => placeName(places[place], side)).join(", "));

/**
 * @param {string} place
 * @param {string} [side] of the jungler
 */
function placeName(place, side = "") {
  const [of, ...rest] = place.split(" ");
  if ((of !== "blue" && of !== "red") || rest[0] === "base") return place;
  const camp = rest.join(" ");
  const short = /** @type {Record<string, string>} */ (CAMPS)[camp] ?? camp;
  return !side ? `${of} side ${camp}` : of === side ? short : `enemy ${short}`;
}
