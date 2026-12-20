// Finds a champion in a line somebody typed: full names, the usual short names, missing apostrophes, small typos.

/** @type {Record<string, string>} */
const SHORT = {
  ali: "Alistar",
  aph: "Aphelios",
  asol: "Aurelion Sol",
  blitz: "Blitzcrank",
  cait: "Caitlyn",
  cass: "Cassiopeia",
  cassio: "Cassiopeia",
  cho: "Cho'Gath",
  eve: "Evelynn",
  ez: "Ezreal",
  fiddle: "Fiddlesticks",
  gp: "Gangplank",
  hec: "Hecarim",
  heca: "Hecarim",
  j4: "Jarvan IV",
  jarvan: "Jarvan IV",
  kai: "Kai'Sa",
  kass: "Kassadin",
  kata: "Katarina",
  kha: "Kha'Zix",
  kog: "Kog'Maw",
  lb: "LeBlanc",
  lee: "Lee Sin",
  lissy: "Lissandra",
  malph: "Malphite",
  malz: "Malzahar",
  mf: "Miss Fortune",
  monkeyking: "Wukong",
  morde: "Mordekaiser",
  morg: "Morgana",
  mundo: "Dr. Mundo",
  naut: "Nautilus",
  nid: "Nidalee",
  noc: "Nocturne",
  nunuwillump: "Nunu",
  ori: "Orianna",
  panth: "Pantheon",
  rek: "Rek'Sai",
  renek: "Renekton",
  renata: "Renata Glasc",
  sej: "Sejuani",
  seju: "Sejuani",
  sera: "Seraphine",
  tahm: "Tahm Kench",
  tali: "Taliyah",
  tf: "Twisted Fate",
  tk: "Tahm Kench",
  trist: "Tristana",
  trynd: "Tryndamere",
  voli: "Volibear",
  ww: "Warwick",
  xin: "Xin Zhao",
  yi: "Master Yi",
};

export const plain = (/** @type {string} */ text) => text.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * *
 * @param {string[]} names
 * @returns {(text: string) => { champion: string, rest: string } | null}
 */
export function championFinder(names) {
  const known = new Map(names.map((name) => [plain(name), name]));
  for (const [short, name] of Object.entries(SHORT)) {
    const full = known.get(plain(name));
    if (full && !known.has(short)) known.set(short, full);
  }
  const long = [...known].filter(([key]) => key.length >= 5);
  return (text) => {
    const words = [...text.matchAll(/[\p{L}\d'\u2019.&]+/gu)].map((m) => ({ text: m[0], at: m.index }));
    const cut = (/** @type {number} */ from, /** @type {number} */ to) =>
      `${text.slice(0, words[from].at)} ${text.slice(words[to].at + words[to].text.length)}`.trim();
    for (const size of [3, 2, 1])
      for (let i = 0; i + size <= words.length; i++) {
        const joined = plain(
          words
            .slice(i, i + size)
            .map((w) => w.text)
            .join(""),
        );
        const champion = known.get(joined) ?? known.get(joined.replace(/s$/, ""));
        if (champion && joined.length >= 2) return { champion, rest: cut(i, i + size - 1) };
      }
    for (const [i, word] of words.entries()) {
      const typed = plain(word.text);
      const allowed = typed.length >= 8 ? 2 : 1;
      const close = long.filter(
        ([key]) =>
          Math.max(key.length, typed.length) >= 6 &&
          key[0] === typed[0] &&
          distance(typed, key, allowed) <= allowed,
      );
      const champions = new Set(close.map(([, name]) => name));
      if (champions.size === 1) return { champion: [...champions][0], rest: cut(i, i) };
    }
    return null;
  };
}

/**
 * Letters to add, drop, change or swap; gives up above `limit`.
 * @param {string} a
 * @param {string} b
 * @param {number} limit
 */
export function distance(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  /** @type {number[][]} */
  const d = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    d[i] = [i];
    for (let j = 1; j <= b.length; j++) {
      const change = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + change);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
