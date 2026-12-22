// The browser tests run on the made-up league, also on a computer that has the real data.
import { expect, test as base } from "@playwright/test";
import { readJson } from "../unit/files.js";

/** @import { Index, ScoreBook, SeriesFile } from "../../js/types" */

/** @type {Index} */
export const index = readJson("league/index.json");
/** @type {ScoreBook} */
export const book = readJson("record.json");
/** @param {string} id @returns {SeriesFile} */
export const series = (id) => readJson(`league/${id}.json`);
export const latest = index.series[0];
export const next = index.series.find((s) => !s.score) ?? latest;

/** Stands in for every picture of a champion: the tests need no network. */
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

/**
 * Every test starts without data/ and fails if the page reports an error that the test does not expect.
 * @type {import("@playwright/test").TestType<import("@playwright/test").PlaywrightTestArgs & import("@playwright/test").PlaywrightTestOptions & { expected: RegExp }, import("@playwright/test").PlaywrightWorkerArgs & import("@playwright/test").PlaywrightWorkerOptions>}
 */
export const test = base.extend({
  expected: [/404/, { option: true }],
  page: async ({ page, expected }, use) => {
    /** @type {string[]} */
    const problems = [];
    page.on("pageerror", (error) => problems.push(String(error)));
    page.on("console", (message) => {
      if (message.type() === "error" && !expected.test(message.text())) problems.push(message.text());
    });
    await page.route("**/data/**", (route) => route.fulfill({ status: 404, body: "" }));
    await page.route("https://ddragon.leagueoflegends.com/**", (route) =>
      route.fulfill({ contentType: "image/png", body: PIXEL }),
    );
    await use(page);
    expect(problems).toEqual([]);
  },
});
export { expect };
