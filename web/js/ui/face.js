// Pictures of champions, from Riot's own server for static data. They are only linked, never copied into this project.
// Without a network the initials stay, so nothing on a page depends on them.
import { el } from "../dom.js";

/** The page may load pictures from there and nothing else, see the content security policy in index.html. */
const SERVER = "https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion";

/** Where the file is not called like the champion. @type {Record<string, string>} */
const ODD = {
  "Bel'Veth": "Belveth",
  "Cho'Gath": "Chogath",
  "Kai'Sa": "Kaisa",
  "Kha'Zix": "Khazix",
  LeBlanc: "Leblanc",
  "Nunu & Willump": "Nunu",
  "Renata Glasc": "Renata",
  "Vel'Koz": "Velkoz",
  Wukong: "MonkeyKing",
};

/** @param {string} champion */
export const fileOf = (champion) => ODD[champion] ?? champion.replace(/[^A-Za-z]/g, "");

/** @param {string} champion */
const initials = (champion) => champion.replace(/[^A-Za-z ]/g, "").slice(0, 2);

/**
 * The name is always written beside it, so the picture itself says nothing to a screen reader.
 * @param {string} champion
 * @param {string} [size] "small", "large" or ""
 */
export function face(champion, size = "") {
  const picture = el("img", {
    src: `${SERVER}/${fileOf(champion)}.png`,
    alt: "",
    loading: "lazy",
    decoding: "async",
  });
  picture.addEventListener("error", () => picture.remove());
  return el(
    `span.face${size ? `.${size}` : ""}`,
    { "aria-hidden": "true", "data-initials": initials(champion) },
    picture,
  );
}
