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

  await page.getByRole("button", { name: "Draft game 2" }).click();
  await expect(page.getByRole("button", { name: "Game 2", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: /is open again$/ })).toHaveCount(10);
  for (let turn = 0; turn < 5; turn++) await move(page);
  for (const champion of await page.locator(".option b, .seats .taken b").allInnerTexts())
    expect(picked).not.toContain(champion);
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
