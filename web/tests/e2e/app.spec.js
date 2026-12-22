import { AxeBuilder } from "@axe-core/playwright";
import { book, expect, index, latest, next, series, test } from "./league.js";

const ring = (/** @type {import("@playwright/test").Page} */ page) => page.getByRole("slider");

/** The opening bans to expect in the first game, as the pages have to say them. */
const likelyBans = series(latest.id)
  .sheets[1].filter((l) => l.id.startsWith("ban1:"))
  .sort((a, b) => b.expect - a.expect)
  .map((l) => ({ champion: l.id.slice(5), chance: `${Math.round(l.expect * 100)}%` }));

test("opens with what to expect in the latest match and what to have ready", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Practice league.")).toBeVisible();
  await expect(page.getByLabel(`${index.us} against`)).toHaveValue(latest.id);
  const [a, b, c] = likelyBans.map((l) => l.champion);
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toContainText(`likeliest opening bans: ${a}, ${b} and ${c}.`);
  await expect(title).toContainText(/ Have .+ ready on .+\.$/);
  const faces = page.locator(".faces li");
  await expect(faces).toHaveCount(5);
  for (const [i, { champion, chance }] of likelyBans.slice(0, 5).entries()) {
    await expect(faces.nth(i)).toContainText(champion);
    await expect(faces.nth(i)).toContainText(chance);
  }
});

test("says who is likely to win, and how such odds held up", async ({ page }) => {
  const ours = Math.round(latest.odds.series * 100);
  await page.goto("/");
  await expect(page.locator(".odds .ours")).toHaveText(`${index.us} ${ours}%`);
  await expect(page.locator(".odds .theirs")).toHaveText(`${latest.against} ${100 - ours}%`);
  const last = Object.keys(book.seasons).sort().at(-1) ?? "";
  await expect(page.locator(".odds")).toContainText(`won ${Math.round(book.strength[last].all.won * 100)}%.`);
  await page.getByRole("link", { name: "Record", exact: true }).first().click();
  const matches = page.getByRole("region").or(page.locator(".every"));
  await expect(matches.getByRole("row", { name: latest.against }).first()).toContainText(`${ours}%`);
});

test("shows on the plan which of the expected bans came", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Show what happened" }).click();
  const real = series(latest.id)
    .games[0].draft.filter((a) => a[1] === "ban" && a[2] === 1 && a[0] <= 6)
    .map((a) => a[3]);
  const caught = likelyBans.slice(0, 5).filter((l) => real.includes(l.champion));
  await expect(page.locator(".faces .hit")).toHaveCount(caught.length);
  await expect(
    page.getByText(new RegExp(`^In game 1 they opened with .*${caught.length} of ${real.length}`)),
  ).toBeVisible();
});

test("a plan without pictures still says everything", async ({ page }) => {
  await page.route("https://ddragon.leagueoflegends.com/**", (route) =>
    route.fulfill({ status: 404, body: "" }),
  );
  await page.goto("/");
  await expect(page.locator(".faces li").first()).toContainText(likelyBans[0].champion);
  await expect(page.locator(".faces img")).toHaveCount(0);
  await expect(page.locator(".jungler")).toContainText(
    /% of the time the first camp is (top|bot)side, in the league \d+%\./,
  );
  await expect(page.locator(".jungler")).toContainText("Prepare for the clock, not for the name.");
  await expect(page.locator(".faces .face").first()).toHaveAttribute(
    "data-initials",
    likelyBans[0].champion.replace(/[^A-Za-z ]/g, "").slice(0, 2),
  );
});

test.describe("with motion", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });
  test("the ring turns once by itself, and only on the first visit", async ({ page }) => {
    await page.goto("/#/sheet");
    const title = page.getByRole("heading", { level: 1 });
    await expect(title).toHaveText(`${latest.standsOut} lines about ${latest.against} stand out`);
    await expect(title).toHaveText(`${latest.kept} lines about ${latest.against} to prepare for`);
    await page.reload();
    await expect(ring(page)).toHaveAttribute("aria-valuenow", "100");
    await expect(title).toHaveText(`${latest.kept} lines about ${latest.against} to prepare for`, {
      timeout: 500,
    });
  });
});

test("the ring works with the keyboard and by dragging", async ({ page }) => {
  await page.goto("/#/sheet");
  await ring(page).press("Home");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    `${latest.standsOut} lines about ${latest.against} stand out`,
  );
  await expect(ring(page)).toHaveAttribute("aria-valuetext", /Last 20 games/);
  await ring(page).press("PageUp");
  await expect(ring(page)).toHaveAttribute("aria-valuenow", "25");
  const box = await ring(page).boundingBox();
  if (!box) throw new Error("no ring");
  await page.mouse.move(box.x + box.width * 0.8, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.1, box.y + 30, { steps: 8 });
  await page.mouse.up();
  await expect(ring(page)).toHaveAttribute("aria-valuenow", "100");
});

test("the ring stays where it is while it turns", async ({ page }) => {
  const top = async () => (await ring(page).boundingBox())?.y;
  for (const id of [latest.id, next.id])
    for (const width of [1920, 1440, 1366, 1280, 1180, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/#/sheet/${id}`);
      // Hash navigation can finish while the previous match's slider is still on screen.
      await expect(page.getByLabel(`${index.us} against`)).toHaveValue(id);
      await ring(page).press("Home");
      await expect(ring(page)).toHaveAttribute("aria-valuenow", "0");
      const before = await top();
      await ring(page).press("End");
      await expect(ring(page)).toHaveAttribute("aria-valuenow", "100");
      expect(await top(), `${id} at ${width}`).toBe(before);
    }
});

test("every line explains itself, and shows what happened", async ({ page }) => {
  await page.goto("/#/sheet");
  const line = series(latest.id).sheets[1].find((l) => l.kept && l.id.startsWith("ban1"));
  if (!line) throw new Error("no ban is kept");
  const champion = line.id.split(":")[1];
  await page.getByRole("button", { name: new RegExp(`^Ban ${champion} in phase one`) }).click();
  const why = page.getByRole("complementary", { name: "Why" });
  await expect(why.getByRole("heading", { level: 2 })).toHaveText(line.text);
  await expect(why).toContainText(`${Math.round(line.expect * 100)}%`);
  await expect(why).toContainText("One of their first three bans.");
  await page.getByRole("button", { name: "Show what happened" }).click();
  await expect(page.getByText(/^In this match the lines in focus landed/)).toBeVisible();
  const marks = [...(line.results ?? "")].map(
    (r, i) => `game ${i + 1} ${r === "1" ? "happened" : r === "0" ? "did not happen" : "could not happen"}`,
  );
  await expect(page.getByRole("button", { name: new RegExp(`^Ban ${champion} in phase one`) })).toContainText(
    marks.join(", "),
  );
});

test("the other team, another match, and one page to print", async ({ page }) => {
  await page.goto("/#/sheet");
  await page.getByRole("button", { name: index.us, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(`about ${index.us}`);
  await page.getByLabel(`${index.us} against`).selectOption(next.id);
  await expect(page.getByRole("button", { name: "Show what happened" })).toHaveCount(0);
  await page.getByRole("button", { name: next.against, exact: true }).click();
  await page.getByRole("link", { name: "One page to print" }).click();
  await expect(page.getByRole("article")).toContainText("next meeting");
  await expect(page.getByRole("article")).toContainText("Five likely opening bans");
  const pdf = await page.pdf({ format: "Letter" });
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});

test("warns about an opponent whose newest game is old", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/^Careful\./)).toBeHidden();
  const changed = series(next.id);
  Object.assign(changed.teams[1], { newest: "2030-02-01", elsewhere: { Kindling: "Old Oak" } });
  await page.route(`**/league/${next.id}.json`, (route) => route.fulfill({ json: changed }));
  for (const where of ["sheet", "draft", "map"]) {
    await page.goto(`/#/${where}/${next.id}`);
    await expect(page.getByText(/^Careful\. The newest game of .* is from 1 February/)).toBeVisible();
    await expect(page.getByText(/Last played elsewhere: Kindling for Old Oak\./)).toBeVisible();
  }
  await page.goto(`/#/print/${next.id}`);
  await expect(page.getByRole("article")).toContainText("is from 1 February");
});

test("a pasted sheet is checked in the browser and nowhere else", async ({ page }) => {
  await page.goto("/#/yours");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("your own sheet");
  await page.waitForLoadState("networkidle");
  /** @type {string[]} */
  const asked = [];
  page.on("request", (request) => asked.push(request.url()));
  await page.evaluate((text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    document.body.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true }));
  }, "Notes for tomorrow\nSlow drafters\t17/20\nHerald\t12-Jul\nDrake control\t11/20\nBlue side win rate\t70%\nBad vision\t6/10");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Plan on 1 of your 5 lines");
  await expect(page.getByRole("button", { name: /^Herald/ })).toContainText("Take the Rift Herald");
  await expect(page.getByText("Win rates like this do not last")).toBeVisible();
  await expect(page.getByText("A line gets a number only if its kind has a record.")).toBeVisible();
  await expect(
    page.getByText(/^Left out, because there is no count in it: .Notes for tomorrow.\.$/),
  ).toBeVisible();

  // the reading with a question mark can be corrected, and the correction counts
  await page.getByRole("button", { name: /^Drake control/ }).click();
  const why = page.getByRole("complementary", { name: "Why" });
  await expect(why.getByRole("heading", { name: "Is this what you mean?" })).toBeVisible();
  await why
    .getByLabel(/What "Drake control" means/)
    .selectOption({ label: "Take the first dragon before 7:00" });
  await expect(why.getByRole("heading", { name: "Taken for" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Plan on 2 of your 5 lines");
  await why.getByLabel("League rate").fill("50");
  await why.getByLabel("League rate").press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Plan on 1 of your 5 lines");
  await expect(why.getByRole("heading", { name: `If it is about ${latest.against}` })).toBeVisible();
  expect(asked).toEqual([]);

  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Plan on 1 of your 5 lines");
  await page.getByRole("button", { name: "Change the lines" }).click();
  await expect(page.getByLabel("Lines from your sheet")).toHaveValue(/Slow drafters/);
});

test.describe("the page is not allowed", () => {
  test.use({ expected: /Content Security Policy|404/ });
  test("to talk to other servers", async ({ page }) => {
    await page.goto("/#/yours");
    const answer = await page.evaluate(() =>
      fetch("http://127.0.0.1:8205/record.json?lines=secret").then(
        () => "sent",
        () => "refused",
      ),
    );
    expect(answer).toBe("refused");
  });
});

test("the draft follows what is gone", async ({ page }) => {
  await page.goto(`/#/draft/${latest.id}`);
  await page.getByRole("button", { name: "Game 2" }).click();
  const first = series(latest.id).games[0].draft.filter((a) => a[1] === "pick");
  await expect(page.getByRole("button", { name: /is open again$/ })).toHaveCount(first.length);
  await page.getByRole("button", { name: "Show what they did" }).click();
  await expect(page.getByText(/^They banned/)).toBeVisible();

  await page.goto(`/#/draft/${next.id}`);
  const bans = page.getByRole("table").first();
  const likeliest = await bans.locator(".champ b").first().innerText();
  await page.getByLabel("Champions that are gone").fill(`${likeliest}, nobody`);
  await page.getByRole("button", { name: "Add" }).click();
  await expect(bans).toContainText(likeliest); // a name that does not exist adds nothing
  await page.getByLabel("Champions that are gone").fill(likeliest);
  await page.getByRole("button", { name: "Add" }).click();
  await expect(bans).not.toContainText(likeliest);
  await page.getByRole("button", { name: `${likeliest} is open again` }).click();
  await expect(bans).toContainText(likeliest);

  const ours = page.locator(".leaves");
  await expect(ours.getByRole("heading", { level: 2 })).toHaveText(`What that leaves ${index.us}`);
  await ours.getByText("See the player pools and how this works").click();
  const open = ours.locator("tbody tr:not(.out)").first().getByRole("cell").first();
  const favourite = await open.innerText();
  expect(await bans.innerText()).not.toContain(favourite);
  await page.getByLabel("Champions that are gone").fill(favourite);
  await expect(page.getByRole("button", { name: `${favourite} is open again` })).toBeVisible();
  await expect(ours.locator(".formation")).not.toContainText(favourite);
  await expect(ours.locator("details")).not.toContainText(favourite);
});

test("champion names are never cut off", async ({ page }) => {
  for (const width of [1920, 1440, 1280, 1024, 800]) {
    await page.setViewportSize({ width, height: 800 });
    for (const game of [1, 3, 5]) {
      await page.goto(`/#/draft/${latest.id}?game=${game}`);
      await expect(page.getByRole("button", { name: `Game ${game}` })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      const cut = await page
        .locator(".chances .champ b")
        .evaluateAll((names) =>
          names.filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent),
        );
      expect(cut, `${width}, game ${game}`).toEqual([]);
    }
  }
});

test("the jungler swings with the time and the start", async ({ page }) => {
  await page.goto(`/#/map/${latest.id}?start=top&t=150`);
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toContainText("At 2:30");
  await expect(title).toContainText("botside");
  await page.getByRole("slider", { name: "Time of the game" }).press("PageUp");
  await expect(title).toContainText("At 3:00");
  await page.getByRole("button", { name: /^3:\d\d to 4:\d\d/ }).click();
  await expect(title).toContainText("topside");
  await page.getByRole("button", { name: "Botside start" }).click();
  await expect(title).toContainText("botside");
  await page.getByRole("button", { name: /^Show where .* was$/ }).click();
  await expect(page.getByText(/^In game 1 .* was here at this moment: /)).toBeVisible();
  await page.getByRole("button", { name: /^Show where .* was$/ }).click();
  await page.getByRole("button", { name: "Start not seen" }).click();
  await expect(page.getByText(/^Nobody saw the first camp/)).toBeVisible();
});

test("the header fits on screens of every width", async ({ page }) => {
  await page.goto("/");
  for (const width of [640, 820, 1024, 1180, 1366, 1920, 2560]) {
    await page.setViewportSize({ width, height: 800 });
    const boxes = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      parts: [...document.querySelectorAll(".brand, .match > select, .tabs a, .bright")].map((e) =>
        e.getBoundingClientRect().toJSON(),
      ),
    }));
    expect(boxes.page, `${width}`).toBeLessThanOrEqual(width);
    for (const [i, a] of boxes.parts.entries())
      for (const b of boxes.parts.slice(i + 1)) {
        const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        expect(apart, `${width}`).toBe(true);
      }
  }
});

test("the record page shows the numbers of the record", async ({ page }) => {
  await page.goto("/#/record");
  const year = Object.keys(book.seasons).sort().at(-1) ?? "";
  const { sheet, kept } = book.seasons[year].all;
  const proof = page.getByRole("table").first();
  for (const claim of [sheet, kept])
    for (const x of [claim.claimed, claim.delivered]) await expect(proof).toContainText((100 * x).toFixed(1));
  const { miss } = book.rule_of_thumb[year];
  const honest = page.getByRole("table").nth(1);
  for (const x of [miss.stands_out.sheet, miss.stands_out.rule, miss.stands_out.first_clear])
    await expect(honest).toContainText((100 * x).toFixed(1));
  const matches = index.series.filter((s) => s.score).length;
  await expect(page.getByRole("link", { name: /\d+ (March|April|May)$/ })).toHaveCount(matches);
});

test("a team sees the record and the rates of its own league", async ({ page }) => {
  const [year] = Object.keys(book.seasons).sort().reverse();
  const rate = (/** @type {string} */ league) =>
    `League rates are from the ${league} on ${new Date(`${book.paste.now[league].date}T12:00`).getDate()} `;
  for (const league of Object.keys(book.paste.now)) {
    await page.route("**/league/index.json", (route) => route.fulfill({ json: { ...index, league } }));
    await page.goto("/#/record");
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
    await page.getByRole("button", { name: `Only ${league}` }).click();
    const { sheet } = book.seasons[year].leagues[league];
    await expect(page.getByRole("table").first()).toContainText(sheet.lines.toLocaleString("en"));
    await page.goto("/#/yours");
    await page.locator("textarea").fill("JG starts bot\t9/10");
    await page.getByRole("button", { name: "Check these lines" }).click();
    await page.getByText("How this was tested").click();
    await expect(page.getByText(rate(league))).toBeVisible();
  }
});

test.describe("with broken files", () => {
  test.use({ expected: /404|LoadError/ });
  test("says what is wrong and tries again", async ({ page }) => {
    const file = `**/league/${latest.id}.json`;
    await page.route(file, (route) => route.fulfill({ status: 404, body: "" }));
    await page.goto("/#/sheet");
    await expect(page.getByRole("alert")).toContainText(`league/${latest.id}.json is missing`);
    await page.unroute(file);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(latest.against);

    await page.route("**/league/chances-*", (route) => route.fulfill({ body: "not a table" }));
    await page.getByRole("link", { name: "Map" }).click();
    await expect(page.getByRole("alert")).toContainText("could not be read");
  });
});

test("a page that is slow to load does not draw over the next one", async ({ page }) => {
  await page.goto("/#/draft");
  await expect(page.getByRole("heading", { name: "Likely picks" })).toBeVisible();
  await page.route("**/chances-*.bin", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });
  const late = page.waitForResponse("**/chances-*.bin");
  await page.getByRole("link", { name: "Map" }).click();
  await page.waitForTimeout(150); // the map waits for its tables
  await page.getByRole("link", { name: "Draft", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Likely picks" })).toBeVisible();
  await late;
  await page.waitForTimeout(200);
  await expect(page.getByRole("heading", { name: "Likely picks" })).toBeVisible();
  await expect(page.getByRole("img", { name: /^The map/ })).toHaveCount(0);
});

test("works without a network once it was open", async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: "allow" });
  const page = await context.newPage();
  await page.goto("/#/sheet");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("to prepare for");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("to prepare for");
  await context.close();
});

for (const theme of ["dark", "bright"])
  for (const where of ["plan", "sheet", "yours", "draft", "map", "record", "print"])
    test(`${where} can be used by everybody, ${theme} view`, async ({ page }) => {
      await page.addInitScript(
        (bright) => localStorage.setItem("bright", bright),
        theme === "bright" ? "1" : "",
      );
      await page.goto(`/#/${where}`);
      if (where === "yours") await page.getByRole("button", { name: "Use an example" }).click();
      if (where === "draft") {
        await page.getByRole("button", { name: "Test all 10 trios" }).click();
        await page.getByText("Compare trios and load a drill").click();
        await page.getByText("Which picks should we review in practice?").click();
        await expect(page.locator(".practice-note")).toBeVisible();
      }
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const found = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"])
        .analyze();
      expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
    });

test("the meeting drill keeps three legal bans, reveals a historic set on request and prints a single backup plan", async ({
  page,
}) => {
  await page.goto(`/#/draft/${latest.id}`);
  const slot = (/** @type {number} */ n) => page.getByLabel(`Opening ban ${n}`);
  const call = page.locator(".leaves .call");
  const drill = page.getByRole("button", { name: "Rehearse bans" });
  await drill.click();
  await expect(page.getByRole("button", { name: "Use actual bans" })).toHaveCount(0);
  await expect(call).toContainText("If they take Zilean, can Marzipan play Ahri?");
  await page.getByRole("button", { name: /^Take away Kindred/ }).press("Space");
  await expect(call).toContainText("If they take Kindred");
  await slot(1).selectOption("Zilean");
  await expect(slot(2).locator('option[value="Zilean"]')).toBeDisabled();
  await expect(page.locator(".formation")).not.toContainText("Zilean");
  await page.getByRole("button", { name: "Most games removed" }).click();
  await expect(slot(1)).toHaveValue("Ryze");
  await page.getByRole("button", { name: "Show what they did" }).click();
  await page.getByRole("button", { name: "Use actual bans" }).click();
  const actual = series(latest.id).games[0].draft.filter(
    ([turn, a, s]) => a === "ban" && turn <= 6 && s === 1,
  );
  for (const [i, action_] of actual.entries()) await expect(slot(i + 1)).toHaveValue(action_[3]);
  await page.getByRole("button", { name: "Game 5" }).click();
  await expect(page.getByRole("button", { name: "Game 5" })).toHaveAttribute("aria-pressed", "true");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("article")).toContainText("Game 5 draft drill");
  const pdf = await page.pdf({ format: "Letter" });
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
});

test("testing every trio finds the fifth ban that changes the drill and permits a keyboard comparison", async ({
  page,
}) => {
  await page.goto("/#/draft/sh160");
  const slot = page.getByLabel("Opening ban 3");
  const prompt = page.locator(".leaves .call");
  const compare = page.getByText("Compare trios and load a drill");
  const finding = page.locator(".sweep [role=status]");
  const scan = page.getByRole("button", { name: "Test all 10 trios" });
  await page.getByRole("button", { name: "Rehearse bans" }).click();
  await expect(slot).toHaveValue("Ornn");
  await expect(prompt).toContainText("If they take Zilean, can Marzipan play Cassiopeia?");
  await scan.press("Enter");
  await expect(slot).toHaveValue("Zilean");
  await expect(finding).toContainText("6 of 10 trios tie for least cover. All 6 ban Zilean.");
  await expect(finding).toContainText("5 roles with 27 past picks");
  await expect(finding).toContainText("5 roles with 30 past picks");
  await expect(prompt).toContainText("If they take Kindred, can Oatcake play Rek'Sai?");
  await expect(page.getByRole("button", { name: "Use actual bans" })).toHaveCount(0);
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("article")).toContainText("All 6 ban Zilean.");
  const pdf = await page.pdf({ format: "Letter" });
  expect(pdf.toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  await page.emulateMedia({ media: "screen" });
  await compare.press("Enter");
  await expect(page.locator(".trio-choice")).toHaveCount(10);
  await expect(page.locator(".trio-choice[aria-pressed=true]")).toHaveCount(1);
  await page.getByRole("button", { name: /^Gangplank, Amumu and Alistar/ }).press("Space");
  await expect(compare).toBeFocused();
  await expect(slot).toHaveValue("Alistar");
  await expect(finding).toContainText("Selected drill · 5 roles · 30 past picks");
  await expect(prompt).toContainText("If they take Zilean");
  await slot.selectOption("Ahri");
  await expect(finding).toHaveCount(0);
  await expect(scan).toHaveAttribute("aria-pressed", "false");
});

test("testing trios reports full agreement and respects a new Fearless exclusion", async ({ page }) => {
  await page.goto("/#/draft/sh250");
  const scan = page.getByRole("button", { name: "Test all 10 trios" });
  await scan.click();
  await expect(page.locator(".sweep")).toContainText("All 10 trios give the same drill");
  await page.getByRole("button", { name: /^Take away Kindred/ }).click();
  await expect(page.locator(".sweep")).toBeHidden();
  await page.getByLabel("Champions that are gone").fill("Gangplank");
  await scan.click();
  await page.getByText("Compare trios and load a drill").click();
  await expect(page.locator(".trio-choice")).toHaveCount(10);
  await expect(page.locator(".sweep")).not.toContainText("Gangplank");
});

test("the optional depth check shows a practice target without changing the existing draft", async ({
  page,
}) => {
  await page.goto("/#/draft/sh160");
  const action = page.getByText("Which picks should we review in practice?");
  const answer = page.locator(".practice-note");
  const scan = page.getByRole("button", { name: "Test all 10 trios" });
  await expect(scan).toBeVisible();
  await expect(action).toHaveCount(0);
  await scan.click();
  const prompt = await page.locator(".leaves .call").innerText();
  await action.press("Enter");
  await expect(answer).toContainText("at least 4 games");
  await expect(answer).toContainText("Marzipan has no eligible pick");
  await expect(answer).toContainText("Review 3 extra options");
  await expect(answer).toContainText("Lux (4 games) and Cassiopeia (4 games)");
  await expect(answer).toContainText("Thimble · Morgana (4 games)");
  await expect(page.locator(".leaves .call")).toHaveText(prompt);
  await page.getByRole("button", { name: "Top three" }).click();
  await expect(action).toHaveCount(0);
  await page.goto("/#/draft/sh250");
  await expect(page.getByLabel(`${index.us} against`)).toHaveValue("sh250");
  await scan.click();
  await action.press("Space");
  await expect(answer).toContainText("at least 6 games");
  await expect(answer).toContainText("Losing Zilean opens a gap");
  await expect(answer).toContainText("Thimble · Alistar (6 games)");
  await page.getByLabel("Champions that are gone").fill("Alistar");
  await expect(action).toHaveCount(0);
  await scan.click();
  await action.click();
  await expect(answer).toBeVisible();
  await expect(answer).not.toContainText("Alistar");
});

test("an edited past draft cannot be graded against what really happened, even when all prior picks are cleared", async ({
  page,
}) => {
  await page.goto(`/#/draft/${latest.id}?game=2`);
  const reopen = page.getByRole("button", { name: /is open again$/ });
  const n = series(latest.id).games[0].draft.filter(([, a]) => a === "pick").length;
  await expect(reopen).toHaveCount(n);
  for (let i = 0; i < n; i++) await reopen.first().click();
  await expect(page.getByRole("button", { name: "Show what they did" })).toBeHidden();
  await page.getByRole("button", { name: "As it was" }).click();
  await expect(reopen).toHaveCount(n);
  await expect(page.getByRole("button", { name: "Show what they did" })).toBeVisible();
});

test("an opening ban on the scouting sheet becomes a rehearsal with that champion unavailable", async ({
  page,
}) => {
  const line = series(latest.id).sheets[1].find((l) => l.kept && l.id.startsWith("ban1:"));
  if (!line) throw new Error("No opening ban");
  const name = line.id.split(":")[1];
  await page.goto("/#/sheet");
  await page.getByRole("button", { name: new RegExp(`^Ban ${name} in phase one`) }).click();
  await page
    .getByRole("link", { name: `Rehearse ${/^[aeiou]/i.test(name) ? "an" : "a"} ${name} ban` })
    .click();
  await expect(page.getByLabel("Opening ban 1")).toHaveValue(name);
  await expect(page.locator(".leaves h2").first()).toBeFocused();
  await expect(page.locator(".formation")).not.toContainText(name);
});

test("the opening plan survives a slow probability table", async ({ page }) => {
  // Hold the final request until the status message is visible, even on a fast machine.
  await page.route("**/chances-*.bin", async (route) => {
    await page.getByText("Loading", { exact: true }).waitFor();
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  await expect(page.getByRole("button", { name: "Show what happened" })).toBeVisible({ timeout: 5000 });
  await expect(page.getByText("Loading", { exact: true })).toHaveCount(0);
  await expect(page.locator(".faces li")).toHaveCount(5);
});
