// Build helper only. The site includes neither this file nor the key.
import { createCipheriv, randomBytes } from "node:crypto";
import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

/** Build a single authenticated file. Only sheets named in the index and their map tables belong in it.
 * @param {string} source
 * @param {Buffer} key
 */
export function seal(source, key) {
  /** @param {string} name */
  function read(name) {
    if (basename(name) !== name || name.includes("\\") || !lstatSync(join(source, name)).isFile())
      throw new Error("Expected a sheet in the data folder.");
    return readFileSync(join(source, name));
  }
  const index = JSON.parse(read("index.json").toString("utf8"));
  if (!Array.isArray(index.series) || !index.series.length) throw new Error("Empty index.");
  const files = new Map([["index.json", index]]);
  for (const entry of index.series) {
    const name = entry.id + ".json";
    const series = JSON.parse(read(name).toString("utf8"));
    if (series.id !== entry.id || !/^chances-\d{4}-\d{2}-\d{2}\.bin$/.test(series.chances))
      throw new Error("Incomplete sheet.");
    files.set(name, series);
    files.set(series.chances, read(series.chances).toString("base64"));
  }
  const zipped = gzipSync(JSON.stringify(Object.fromEntries(files)));
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  return Buffer.concat([iv, cipher.update(zipped), cipher.final(), cipher.getAuthTag()]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , source, destination, fragment] = process.argv;
  try {
    if (!existsSync(fragment))
      writeFileSync(fragment, `#unlock=${randomBytes(32).toString("base64url")}\n`, {
        mode: 0o600,
        flag: "wx",
      });
    const link = readFileSync(fragment, "utf8").trim();
    if (!/^#unlock=[A-Za-z0-9_-]{43}$/.test(link)) throw new Error("Bad fragment");
    const key = Buffer.from(link.slice(8), "base64url");
    writeFileSync(destination, seal(source, key), { flag: "wx" });
  } catch {
    console.error("Could not seal the sheets. Check the export, file permissions and local judge link.");
    process.exitCode = 1;
  }
}
