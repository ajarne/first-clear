import { AxeBuilder } from "@axe-core/playwright";
import { expect, latest, test } from "./league.js";

test("nothing sticks out on any page", async ({ page }) => {
  for (const where of ["plan", "sheet", "yours", "draft", "map", "record", "print"]) {
    await page.goto(`/#/${where}`);
    if (where === "yours") await page.getByRole("button", { name: "Use an example" }).click();
    if (where === "draft") {
      await page.getByRole("button", { name: "Test all 10 trios" }).tap();
      await page.getByText("Compare trios and load a drill").tap();
      await expect(page.locator(".trio-choice").last()).toBeVisible();
      await page.getByText("Which picks should we review in practice?").tap();
      await expect(page.locator(".practice-note")).toBeVisible();
    }
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const [page_, screen_] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    expect(page_, where).toBeLessThanOrEqual(screen_);
  }
});

test("the evidence slides up and can be closed", async ({ page }) => {
  await page.goto("/#/sheet");
  const why = page.getByRole("complementary", { name: "Why" });
  await expect(why).toBeHidden();
  // by its text: "the first one" is another line once the list has sorted itself
  const text = await page.locator(".line .say").first().innerText();
  const line = page.locator(".line").filter({ hasText: text });
  await line.tap();
  await expect(why).toBeVisible();
  const found = await new AxeBuilder({ page }).analyze();
  expect(found.violations.map((v) => v.id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(why).toBeHidden();
  await expect(line).toBeFocused();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(latest.against);
});

test("the ring turns with a thumb", async ({ page }) => {
  await page.goto("/#/sheet");
  const ring = page.getByRole("slider");
  await ring.press("Home");
  const box = await ring.boundingBox();
  if (!box) throw new Error("no ring");
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.9, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.1, y, { steps: 6 });
  await page.mouse.up();
  await expect(ring).toHaveAttribute("aria-valuenow", "100");
});
