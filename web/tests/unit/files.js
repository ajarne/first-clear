import { readFileSync } from "node:fs";

/** Files of the app, relative to web/. @param {string} path */
export const readJson = (path) => JSON.parse(readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"));
