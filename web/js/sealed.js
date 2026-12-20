// A judge link unlocks this tab until it is reloaded. The fragment does not travel in an HTTP request.
// Keep the opened book in memory. All filenames and team names stay inside the encrypted response.
const PREFIX = "#unlock=";
export const privateView = location.hash.startsWith(PREFIX);
let fragment = privateView ? location.hash.slice(PREFIX.length) : "";
if (privateView) history.replaceState(null, "", "#/sheet");

/** @type {Record<string,unknown> | undefined} */
let files;

/** @param {string} text */
const unpack = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/** @param {string} name */
export async function sheetResponse(name) {
  if (!files) {
    if (!/^[\w-]{43}$/.test(fragment)) throw new Error("Missing judge link");
    const key = await crypto.subtle.importKey(
      "raw",
      unpack(fragment.replaceAll("-", "+").replaceAll("_", "/") + "="),
      "AES-GCM",
      false,
      ["decrypt"],
    );
    const response = await fetch("sheets.fc", { cache: "no-store" });
    if (!response.ok) throw new Error("Missing book");
    const bytes = await response.arrayBuffer();
    const zipped = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.slice(0, 12) },
      key,
      bytes.slice(12),
    );
    const stream = new Response(zipped).body;
    if (!stream) throw new Error("Empty book");
    files = await new Response(stream.pipeThrough(new DecompressionStream("gzip"))).json();
    fragment = "";
  }
  if (!files || !Object.hasOwn(files, name)) throw new Error("Missing sheet");
  const file = files[name];
  return new Response(typeof file === "string" ? unpack(file) : JSON.stringify(file));
}
