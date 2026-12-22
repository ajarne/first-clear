// The frame around the pages: address, header, loading, errors.
import { LoadError, loadIndex, loadRecord, loadSeries } from "./data.js";
import { el, fill } from "./dom.js";
import { capital, day } from "./format.js";
import { cautions } from "./model/words.js";
import { draftPage } from "./pages/draft.js";
import { mapPage } from "./pages/map.js";
import { planPage } from "./pages/plan.js";
import { printPage } from "./pages/print.js";
import { recordPage } from "./pages/record.js";
import { sheetPage } from "./pages/sheet.js";
import { yoursPage } from "./pages/yours.js";

/** @import { Index, ScoreBook, SeriesEntry, SeriesFile } from "./types" */
/**
 * @typedef {object} Context what every page gets
 * @property {Index} index
 * @property {ScoreBook} book
 * @property {string} league whose numbers to show from the record
 * @property {SeriesFile} series
 * @property {URLSearchParams} params
 * @property {(changes: Record<string, string | null>) => void} set changes the address and draws the page again
 * @property {0 | 1} who whom the page is about: 1 the opponent, 0 our own team
 */
/** @typedef {(root: HTMLElement, context: Context) => void | (() => void) | Promise<void | (() => void)>} Page draws, and returns what to clean up */

/** @type {Record<string, { name: string, draw: Page, needsMatch: boolean }>} */
const PAGES = {
  plan: { name: "Plan", draw: planPage, needsMatch: true },
  sheet: { name: "Sheet", draw: sheetPage, needsMatch: true },
  yours: { name: "Your sheet", draw: yoursPage, needsMatch: false },
  draft: { name: "Draft", draw: draftPage, needsMatch: true },
  map: { name: "Map", draw: mapPage, needsMatch: true },
  record: { name: "Record", draw: recordPage, needsMatch: false },
  print: { name: "One page", draw: printPage, needsMatch: true },
};

const view = /** @type {HTMLElement} */ (document.getElementById("view"));
const tabs = /** @type {HTMLElement} */ (document.getElementById("tabs"));
const match = /** @type {HTMLElement} */ (document.getElementById("match"));
const notice = /** @type {HTMLElement} */ (document.getElementById("notice"));
const caution = /** @type {HTMLElement} */ (document.getElementById("caution"));
const foot = /** @type {HTMLElement} */ (document.getElementById("foot"));

/** #/sheet/sh250?team=us */
function address() {
  const [path, query = ""] = location.hash.replace(/^#\/?/, "").split("?");
  const [page = "", id = ""] = path.split("/");
  return { page: Object.hasOwn(PAGES, page) ? page : "plan", id, params: new URLSearchParams(query) };
}

/**
 * @param {string} page
 * @param {string} id
 * @param {URLSearchParams} [params]
 */
const link = (page, id, params = new URLSearchParams()) =>
  `#/${page}${id ? `/${id}` : ""}${params?.size ? `?${params}` : ""}`;

/** What a button is called. @param {Element | null} e */
const nameOf = (e) => e?.getAttribute("aria-label") ?? e?.textContent;

/** @type {(() => void) | null} */
let cleanUp = null;
let latest = 0;
let lastMatch = "";
let lastPage = "";

async function route() {
  const turn = ++latest;
  const { page, id, params } = address();
  const root = el(`div.page-${page}`);
  const loading = el("p.lead", { role: "status" }, "Loading");
  const slow = setTimeout(() => {
    if (turn !== latest) return;
    // A plan can still be fetching its tables after its container is mounted.
    // Keep that container in the document so the finished plan stays visible.
    if (view.contains(root)) view.prepend(loading);
    else fill(view, loading);
  }, 600);
  try {
    const [index, book] = await Promise.all([loadIndex(), loadRecord()]);
    const known = index.series.some((s) => s.id === id);
    const wanted = known ? id : lastMatch || index.series[0].id;
    const series = await loadSeries(wanted);
    if (turn !== latest) return; // somebody clicked on in the meantime
    // "Game 2" on the same page: stay where we are, and keep the button in the hand of whoever uses the keyboard
    const same = page === lastPage && wanted === lastMatch;
    const held = same && view.contains(document.activeElement) ? nameOf(document.activeElement) : null;
    [lastPage, lastMatch] = [page, wanted];
    header(index, page, wanted);
    cleanUp?.();
    cleanUp = null;
    const who = /** @type {0 | 1} */ (params.get("team") === "us" ? 0 : 1);
    document.documentElement.dataset.team = who ? "them" : "us";
    const warned = PAGES[page].needsMatch
      ? cautions(series.teams[who], series.before, index.rules.oldDays, book)
      : [];
    caution.hidden = !warned.length;
    fill(caution, el("b", null, "Careful. "), warned.join(" "));
    document.title = `${PAGES[page].name}${PAGES[page].needsMatch ? `, ${series.against}` : ""} - First Clear`;
    // Every page draws into a box of its own. One that is still loading when somebody moves on finishes where nobody sees it.
    if (view.contains(loading)) view.append(root);
    else fill(view, root);
    if (!same) scrollTo(0, 0);
    const set = (/** @type {Record<string, string | null>} */ changes) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(changes))
        value === null ? next.delete(key) : next.set(key, value);
      location.hash = link(page, wanted, next);
    };
    // the made-up league has no record of its own, it shows the real one
    const league = index.league in book.paste.now ? index.league : book.home_league;
    const done = await PAGES[page].draw(root, { index, book, league, series, params, set, who });
    if (turn === latest) cleanUp = done ?? null;
    else done?.();
    if (held)
      [...view.querySelectorAll("button")].find((b) => nameOf(b) === held)?.focus({ preventScroll: true });
  } catch (error) {
    if (turn === latest) failed(error);
  } finally {
    clearTimeout(slow);
    loading.remove();
  }
}

/** @param {unknown} error */
function failed(error) {
  console.error(error);
  const known = error instanceof LoadError;
  fill(
    view,
    el(
      "div.problem",
      { role: "alert" },
      el("h1", null, known ? error.title : "Something went wrong on this page"),
      el("p", null, known ? error.advice : String(error)),
      el("button.button", { type: "button", onclick: route }, "Try again"),
    ),
  );
}

/** @param {SeriesEntry} s */
function matchName(s) {
  if (!s.score) return `${s.against}, next meeting`;
  const [ours, theirs] = s.score;
  return `${s.against}, ${day(s.date)}, ${ours > theirs ? "won" : "lost"} ${ours}\u2013${theirs}`;
}

/**
 * @param {Index} index
 * @param {string} page
 * @param {string} id
 */
function header(index, page, id) {
  const team = address().params.get("team");
  const params = new URLSearchParams(team ? { team } : {});
  for (const a of /** @type {NodeListOf<HTMLAnchorElement>} */ (tabs.querySelectorAll("a"))) {
    const target = /** @type {string} */ (a.dataset.page);
    a.href = PAGES[target].needsMatch ? link(target, id, params) : link(target, "");
    if (target === page) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  if (PAGES[page].needsMatch) {
    const options = (/** @type {SeriesEntry[]} */ list) =>
      list.map((s) => el("option", { value: s.id, selected: s.id === id }, matchName(s)));
    const select = el(
      "select",
      {
        "aria-label": `${index.us} against`,
        onchange: () => (location.hash = link(page, select.value, params)),
      },
      el("optgroup", { label: "Prepare" }, ...options(index.series.filter((s) => !s.score))),
      el(
        "optgroup",
        { label: "Played, as it looked the day before" },
        ...options(index.series.filter((s) => s.score)),
      ),
    );
    fill(match, el("span", { "aria-hidden": "true" }, `${index.us} against`), select);
  } else fill(match);
  notice.hidden = !index.madeUp;
  fill(
    notice,
    el("b", null, "Practice league. "),
    "Teams, players and results are invented, for trying out the code without the match data. The Record page and the league rates on Your sheet are real.",
  );
  fill(
    foot,
    index.madeUp
      ? ""
      : "Counts and forecasts from official match data by GRID. Champion pictures by Riot Games. ",
    "First Clear is an independent fan project. Cloud9, GRID, JetBrains and Riot Games do not endorse it. The views here are independent of Riot Games and everyone involved in making or managing its games. Riot Games and its properties are trademarks or registered trademarks of Riot Games, Inc.",
  );
}

// --- bright rooms -----------------------------------------------------------------------------------------------------
const bright = /** @type {HTMLButtonElement} */ (document.getElementById("bright"));
/** @param {boolean} on */
function setBright(on) {
  document.documentElement.dataset.theme = on ? "bright" : "dark";
  bright.setAttribute("aria-pressed", String(on));
  bright.title = `${capital(on ? "dark" : "bright")} view`;
  try {
    localStorage.setItem("bright", on ? "1" : "");
  } catch {
    // private windows may refuse to remember it
  }
  dispatchEvent(new Event("themechange"));
}
bright.addEventListener("click", () => setBright(document.documentElement.dataset.theme !== "bright"));
bright.setAttribute("aria-pressed", String(document.documentElement.dataset.theme === "bright"));

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
addEventListener("hashchange", () => void route());
await route();
