// Loads the files the pipeline has written. Real matches live in data/, which is not in the repository. Without it the
// app shows the made-up league in league/.

import { privateView, sheetResponse } from "./sealed.js";

/** @import { Index, ScoreBook, SeriesFile } from "./types" */

/** Something the person in front of the screen can act on. */
export class LoadError extends Error {
  /**
   * @param {string} title
   * @param {string} advice
   */
  constructor(title, advice) {
    super(`${title}. ${advice}`);
    this.title = title;
    this.advice = advice;
  }
}

/** @type {Map<string, Promise<any>>} */
const cache = new Map();
let folder = privateView
  ? "sealed"
  : document.documentElement.hasAttribute("data-hosted")
    ? "league"
    : "data";

/**
 * @param {string} url
 * @returns {Promise<Response>}
 */
async function get(url) {
  if (url.startsWith("sealed/")) {
    try {
      return await sheetResponse(url.slice(7));
    } catch {
      throw new LoadError(
        "Could not open the judges’ sheets",
        "Use the full private link on HTTPS or localhost. Check that the link and the site are from the same build.",
      );
    }
  }
  let response;
  try {
    response = await fetch(url);
  } catch {
    if (location.protocol === "file:")
      throw new LoadError(
        "This page was opened as a file",
        "Start a web server in the web folder, for example python3 -m http.server, and open its address.",
      );
    throw new LoadError("No connection", `${url} could not be loaded. Check the network and try again.`);
  }
  // some hosts answer a missing file with their start page
  const page = (response.headers.get("content-type") ?? "").includes("text/html");
  if (response.ok && !page) return response;
  const status = page ? 404 : response.status;
  throw Object.assign(new LoadError(`${url} is missing`, `The server answered ${status}.`), { status });
}

/**
 * Every file is asked for once, unless it failed.
 * @param {string} url
 * @param {(r: Response) => Promise<any>} [read]
 */
function once(url, read = (response) => response.json()) {
  const known = cache.get(url);
  if (known) return known;
  const loading = get(url)
    .then(read)
    .catch((error) => {
      cache.delete(url);
      if (error instanceof LoadError) throw error;
      throw new LoadError(
        `${url} could not be read`,
        "The file is damaged. Build it again with the pipeline.",
      );
    });
  cache.set(url, loading);
  return loading;
}

/** The list of matches. Falls back to the made-up league only if there is no real data, not if it fails to load. @returns {Promise<Index>} */
export async function loadIndex() {
  if (folder !== "data") return once(`${folder}/index.json`);
  try {
    return await once("data/index.json");
  } catch (error) {
    if (/** @type {any} */ (error).status !== 404) throw error;
    folder = "league";
    return once("league/index.json");
  }
}

/** @returns {Promise<ScoreBook>} */
export const loadRecord = () => once("record.json");

/**
 * @param {string} id
 * @returns {Promise<SeriesFile>}
 */
export const loadSeries = (id) => once(`${folder}/${id}.json`);

/**
 * Packed bytes.
 * @param {string} name
 * @returns {Promise<ArrayBuffer>}
 */
export const loadBytes = (name) =>
  once(`${folder}/${name}`, (response) => {
    if (!response.body) throw new Error("empty");
    return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  });
