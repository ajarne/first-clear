import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { seal } from "../../seal.js";
import { expect, test, latest } from "./league.js";

// Exercise the Node builder and browser together, with an ephemeral key and only the made-up league.
const league = fileURLToPath(new URL("../../league", import.meta.url));
test("a private tab loads the sheet and the binary map from one sealed file, then relocks", async ({
  page,
}) => {
  const key = randomBytes(32);
  const buffer = seal(league, key);
  const fragment = key.toString("base64url");
  /** @type {string[]} */
  const requests = [];
  page.on("request", (request) => requests.push(request.url()));
  await page.route("**/sheets.fc", (route) =>
    route.fulfill({ body: buffer, contentType: "application/octet-stream" }),
  );
  await page.goto("/#unlock=" + fragment);
  await expect(page.getByText("Judges’ view.")).toBeVisible();
  expect(page.url()).not.toContain("unlock");
  await page.getByRole("link", { name: "Map" }).click();
  await expect(page.getByRole("slider", { name: "Time of the game" })).toBeVisible();
  await page.getByRole("link", { name: "Draft" }).click();
  await expect(page.getByRole("button", { name: "Rehearse bans" })).toBeVisible();
  expect(requests.filter((url) => url.includes("sheets.fc"))).toHaveLength(1);
  expect(
    requests.some(
      (url) =>
        url.includes(fragment) ||
        url.includes(latest.id) ||
        url.includes("/data/") ||
        url.includes("/league/"),
    ),
  ).toBe(false);
  expect(await page.evaluate(() => [sessionStorage.length, localStorage.length])).toEqual([0, 0]);
  await page.getByRole("button", { name: "Close private sheets" }).click();
  await expect(page.getByText("Made-up league.")).toBeVisible();
  await expect(page.getByText("Judges’ view.")).toHaveCount(0);
});

test.describe("a private link that does not work", () => {
  test.use({ expected: /LoadError|404/ });
  for (const fault of ["other key", "bad file", "missing file"]) {
    test(fault + " gives a useful error instead of silently showing the wrong league", async ({ page }) => {
      const key = randomBytes(32);
      const packed = seal(league, fault === "other key" ? randomBytes(32) : key);
      if (fault === "bad file") packed[12] ^= 1;
      await page.route("**/sheets.fc", (route) =>
        route.fulfill({ status: fault === "missing file" ? 404 : 200, body: packed }),
      );
      await page.goto("/#unlock=" + key.toString("base64url"));
      await expect(page.getByRole("alert")).toContainText("Could not open the judges’ sheets");
      await expect(page.getByText("Made-up league.")).toHaveCount(0);
      expect(page.url()).not.toContain("unlock");
    });
  }
});

test("returning visitors never leave an unlock fragment in the service worker cache", async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: "allow" });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.goto("/#unlock=invalid-example");
    await expect(page.getByRole("alert")).toContainText("Could not open");
    const privateEntry = await page.evaluate(async () => {
      for (const name of await caches.keys()) {
        const store = await caches.open(name);
        if ((await store.keys()).some((r) => r.url.includes("unlock=") || r.url.includes("sheets.fc")))
          return true;
      }
      return false;
    });
    expect(privateEntry).toBe(false);
  } finally {
    await context.close();
  }
});
