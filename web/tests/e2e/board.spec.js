import { AxeBuilder } from "@axe-core/playwright";
import { book, expect, index, latest, next, series, test } from "./league.js";

/** @import { Page } from "@playwright/test" */

const title = (/** @type {Page} */ page) => page.getByRole("heading", { level: 1 });
const names = (/** @type {Page} */ page) => page.locator(".faces.even button");
const options = (/** @type {Page} */ page) => page.locator("button.option");

/** @param {Page} page @param {string} [id] */
async function begin(page, id = latest.id) {
  await page.goto(`/#/draft/${id}`);
  await page.getByRole("button", { name: /^Draft against / }).click();
  await expect(title(page)).toContainText("Your ban.");
}

/** Wait for the hash change to draw the new board before reading whose turn it is.
 * @param {Page} page @param {number} game */
async function nextGame(page, game) {
  await page.getByRole("button", { name: `Draft game ${game}` }).click();
  await expect(page.getByRole("button", { name: `Game ${game}`, exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(title(page)).toContainText("Your ban.");
}

/** Your next turn: ban or pick the first name. The other team answers by itself. @param {Page} page */
async function move(page) {
  const ban = (await title(page).innerText()).startsWith("Your ban");
  const mine = page.locator(".side.blue .taken, .side.blue .banned .face");
  const before = await mine.count();
  await (ban ? names(page) : options(page)).first().click();
  await expect(mine).toHaveCount(before + 1);
}

test("a whole game against the forecast, and the next one without its picks", async ({ page }) => {
  await begin(page);
  await expect(title(page)).toContainText(`Your ban. ${latest.against} would take `);
  for (let turn = 0; turn < 10; turn++) await move(page);
  await expect(title(page)).toHaveText("Game 1 is drafted. Ten more champions are gone for game 2.");
  const picked = await page.locator(".seats .taken b").allInnerTexts();
  const banned = await page.locator(".banned .vh").allInnerTexts();
  expect(new Set([...picked, ...banned]).size).toBe(20);

  await nextGame(page, 2);
  await expect(onCard(page, 1)).toHaveCount(10);
  for (let turn = 0; turn < 5; turn++) await move(page);
  for (const champion of await page.locator(".option b, .seats .taken b").allInnerTexts())
    expect(picked).not.toContain(champion);
});

/** Faces on the cards of the games. @param {Page} page @param {number} game */
const onCard = (page, game) =>
  page.getByRole("button", { name: `Game ${game}`, exact: true }).locator(".pick .face");

test("after a game both teams see what they have left", async ({ page }) => {
  await begin(page);
  for (let turn = 0; turn < 10; turn++) await move(page);
  await expect(onCard(page, 1)).toHaveCount(10);
  await expect(onCard(page, 2)).toHaveCount(0);
  const picked = await page.locator(".seats .taken b").allInnerTexts();
  for (const [i, team] of [index.us, latest.against].entries()) {
    const box = page.locator(".pools").nth(i);
    await expect(box.getByRole("heading", { level: 2 })).toHaveText(`What ${team} have left for game 2`);
    for (const champion of await box.locator(".option b").allInnerTexts())
      expect(picked).not.toContain(champion);
    const pools = series(latest.id).pools[i];
    for (const [n, { name, games }] of pools.entries()) {
      const all = Object.values(games).reduce((a, b) => a + b, 0);
      const lost = picked.reduce((sum, c) => sum + (games[c] ?? 0), 0);
      const column = box.locator(".roles > div").nth(n);
      await expect(column.getByRole("heading")).toContainText(name);
      await expect(column.locator(".pool-count")).toHaveText(`${all - lost} of ${all} games left`);
    }
  }
});

test("a series stays in the browser, in versions of its own", async ({ page }) => {
  await begin(page);
  for (let turn = 0; turn < 4; turn++) await move(page);
  const picks = await onCard(page, 1).count();
  expect(picks).toBeGreaterThan(0);
  await page.reload();
  await expect(onCard(page, 1)).toHaveCount(picks);

  const version = page.getByRole("group", { name: "Version" });
  await version.getByRole("button", { name: "B" }).click();
  await expect(onCard(page, 1)).toHaveCount(0);
  await expect(title(page)).toContainText("Your ban.");
  await expect(page.getByRole("button", { name: "Copy link" })).toHaveCount(0);
  await version.getByRole("button", { name: "A" }).click();
  await expect(onCard(page, 1)).toHaveCount(picks);

  await page.getByRole("button", { name: "Leave the draft" }).click();
  await page.getByRole("button", { name: "Back to the draft" }).click();
  await expect(onCard(page, 1)).toHaveCount(picks);
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(onCard(page, 1)).toHaveCount(0);
});

test("a draft travels as a link and writes over nothing", async ({ page, browser }) => {
  await page.addInitScript(() => {
    const clipboard = {
      writeText: async (/** @type {string} */ text) => Object.assign(window, { copied: text }),
    };
    Object.defineProperty(navigator, "clipboard", { value: clipboard });
  });
  await begin(page);
  for (let turn = 0; turn < 10; turn++) await move(page);
  await nextGame(page, 2);
  for (let turn = 0; turn < 4; turn++) await move(page);
  await page.getByRole("button", { name: "Copy link" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  const link = /** @type {string} */ (await page.evaluate("copied"));
  const seats = await page.locator(".seats .taken b").allInnerTexts();

  // the colleague has a draft of the same series already
  const other = await (
    await browser.newContext({ reducedMotion: "reduce", serviceWorkers: "block" })
  ).newPage();
  await other.route("**/data/**", (route) => route.fulfill({ status: 404, body: "" }));
  await other.route("https://ddragon.leagueoflegends.com/**", (route) => route.abort());
  await other.goto(new URL("/", page.url()).href);
  await begin(other);
  await move(other);
  await other.goto(link);
  await expect(other.locator(".seats .taken b")).toHaveText(seats);
  await expect(onCard(other, 1)).toHaveCount(10);
  expect(other.url()).not.toContain("draft=");
  await other.getByRole("group", { name: "Version" }).getByRole("button", { name: "A" }).click();
  await expect(other.locator(".side.blue .banned .face")).toHaveCount(0); // game two of their own draft
  await other.getByRole("button", { name: "Game 1", exact: true }).click();
  await expect(other.locator(".side.blue .banned .face")).toHaveCount(1);

  // it is gone with one click, and their own draft is still there
  await other.getByRole("group", { name: "Version" }).getByRole("button", { name: "from the link" }).click();
  await expect(onCard(other, 1)).toHaveCount(10);
  await other.getByRole("button", { name: "Clear" }).click();
  await expect(other.getByRole("button", { name: "from the link" })).toHaveCount(0);
  await expect(other.locator(".side.blue .banned .face")).toHaveCount(1);

  await other.goto(link.slice(0, -5));
  await expect(other.getByText(/^This link does not hold a draft/)).toBeVisible();
  await other.context().close();
});

test("the whole series fits on one page", async ({ page }) => {
  await page.addInitScript(() => (window.print = () => {}));
  await begin(page);
  for (const game of [1, 2, 3, 4, 5]) {
    for (let turn = 0; turn < 10; turn++) await move(page);
    await page.getByRole("button", { name: "Print the series" }).click();
    await page.emulateMedia({ media: "print" });
    const paper = page.getByRole("article");
    await expect(paper).toHaveCount(1);
    await expect(paper).toContainText(`Game ${game}, `);
    if (game < 5) await expect(paper).toContainText(`Left for game ${game + 1}`);
    for (const format of ["A4", "Letter"]) {
      const pdf = await page.pdf({ format });
      expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g), `${game} games, ${format}`).toHaveLength(1);
    }
    await page.emulateMedia({ media: "screen" });
    await page.evaluate(() => dispatchEvent(new Event("afterprint")));
    if (game < 5) await nextGame(page, game + 1);
  }
});

test("points out a champion that a changed game has used up", async ({ page }) => {
  await begin(page);
  for (let turn = 0; turn < 10; turn++) await move(page);
  await nextGame(page, 2);
  for (let turn = 0; turn < 10; turn++) await move(page);
  const later = await page.locator(".side.blue .taken b").last().innerText();
  await page.getByRole("button", { name: "Game 1", exact: true }).click();
  await page.getByRole("button", { name: "Undo" }).click();
  await page.getByLabel("Another champion to pick").fill(later);
  await page.getByRole("button", { name: "Pick", exact: true }).click();
  await expect(page.getByText(`Game 2 has ${later}, and an earlier game has used it up.`)).toBeVisible();
  await expect(page.locator(".pick.twice")).toHaveCount(1);
});

test("says what cannot wait, and nothing on the last pick", async ({ page }) => {
  await begin(page);
  for (let turn = 0; turn < 3; turn++) await move(page);
  await expect(page.getByRole("heading", { name: "Can it wait?" })).toBeVisible();
  const said = await title(page).innerText();
  const highest = await options(page).evaluateAll((rows) =>
    rows
      .filter((row) => parseInt(row.querySelector("small")?.textContent ?? "0", 10) >= 3)
      .map((row) => parseInt(row.querySelector(".lost")?.textContent ?? "0", 10))
      .reduce((a, b) => Math.max(a, b)),
  );
  expect(said).toContain(`${highest}%`);
  while (!(await title(page).innerText()).startsWith("Your last pick")) await move(page);
  await expect(page.locator(".option .lost")).toHaveCount(0);
});

test("one step back, another first pick, and a champion by name", async ({ page }) => {
  await begin(page);
  const said = await title(page).innerText();
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled();
  await move(page);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(title(page)).toHaveText(said);

  await page.getByRole("group", { name: "First pick" }).getByRole("button", { name: latest.against }).click();
  await expect(page.locator(".banned .face")).toHaveCount(1); // they opened with a ban

  const input = page.getByLabel("Another champion to ban");
  await input.fill("nobody");
  await page.getByRole("button", { name: "Ban", exact: true }).click();
  await expect(page.locator(".side.blue .banned .face")).toHaveCount(0);
  const surprise = index.champions.at(-1) ?? "";
  await input.fill(surprise.toLowerCase());
  await page.getByRole("button", { name: "Ban", exact: true }).click();
  await expect(page.locator(".side.blue .banned")).toContainText(surprise);
});

test("you can decide for the other team, too", async ({ page }) => {
  await begin(page, next.id);
  await page.getByRole("button", { name: "what I click" }).click();
  await names(page).first().click();
  await expect(title(page)).toContainText(`${next.against} ban next, most likely `);
  const third = await names(page).nth(2).locator("b").innerText();
  await names(page).nth(2).click();
  await expect(page.locator(".side.red .banned")).toContainText(third);
  await expect(title(page)).toContainText("Your ban.");
  // the draft is still there after a look at another page
  await page.getByRole("link", { name: "Map" }).click();
  await page.goBack();
  await expect(page.locator(".side.red .banned")).toContainText(third);
  await page.getByRole("button", { name: "Leave the draft" }).click();
  await expect(page.getByRole("heading", { name: "Likely picks" })).toBeVisible();
});

test("the real draft on the board says how the forecast did", async ({ page }) => {
  await page.goto(`/#/draft/${latest.id}`);
  await page.getByRole("button", { name: "Show what they did" }).click();
  const draft = series(latest.id).games[0].draft;
  const theirs = draft.filter((a) => a[1] === "pick" && a[2] === 1);
  for (const [, , , champion] of theirs)
    await expect(page.locator(".side.red .seats")).toContainText(champion);
  const hits = await page.locator(".side.red .hit").count();
  await expect(page.locator(".verdict")).toContainText(`${hits} of ${latest.against}\u2019s 10 moves`);
  await expect(page.locator(".side.blue .hit")).toHaveCount(0);
});

test("the record page scores the draft move by move", async ({ page }) => {
  await page.goto("/#/record");
  const year = Object.keys(book.seasons).sort().at(-1) ?? "";
  const { next: moves } = book.moves[year].all;
  const box = page.locator(".moves");
  await expect(box).toContainText(`${Math.round(moves.ours.mean * 100)}%`);
  await expect(box).toContainText(`${Math.round(moves.lately.mean * 100)}%`);
});

for (const theme of ["dark", "bright"])
  test(`the board can be used by everybody, ${theme} view`, async ({ page }) => {
    await page.addInitScript(
      (bright) => localStorage.setItem("bright", bright),
      theme === "bright" ? "1" : "",
    );
    await begin(page);
    for (const turns of [0, 3, 7]) {
      for (let turn = 0; turn < turns; turn++) await move(page);
      const found = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"])
        .analyze();
      expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
    }
    expect(index.madeUp).toBe(true);
  });
