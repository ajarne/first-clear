// Which of the graded kinds of line did somebody write? Rules, not a language model: they run offline, they can be read,
// and every reading is shown to the person who pasted the line and can be changed with one click.
import { championFinder } from "./champions.js";

/**
 * @typedef {object} Reading
 * @property {string | null} kind a habit, ban1, pick, vs, or one of the win-rate kinds; null if nothing fits
 * @property {string | null} champion
 * @property {boolean} opposite the line says the reverse of the kind: "starts botside" is the reverse of "starts topside"
 * @property {boolean} sure false if the words leave room for doubt
 */

/** What people write, and the one word the rules know. Order matters. @type {[RegExp, string][]} */
const WORDS = [
  [/\bfb\b/g, "first blood"],
  [/\bft\b/g, "first tower"],
  [/\b(?:drakes?|drags?|dragons?|drake1)\b/g, "dragon"],
  [/\b(?:void ?grubs?|grubs?|larvae)\b/g, "grubs"],
  [/\b(?:rift ?heralds?|heralds?|shelly|rh)\b/g, "herald"],
  [/\b(?:barons?|nash(?:or)?s?)\b/g, "baron"],
  [/\b(?:turrets?|towers?)\b/g, "tower"],
  [/\b(?:scuttle ?crabs?|scuttlers?|scuttles?|crabs?)\b/g, "scuttle"],
  [/\b(?:top[ -]?side|top half|topsided)\b/g, "topside"],
  [/\b(?:bot(?:tom)?[ -]?side|bot(?:tom)? half|botsided)\b/g, "botside"],
  [/\b(?:junglers?|jungling|jungle|jngl?|jgl?|jung)\b/g, "jungle"],
  [/\b(?:supports?|supps?|sups?)\b/g, "support"],
  [/\b(?:bot(?:tom)? ?laners?|adcs?|ad ?carry|marksm[ae]n)\b/g, "bot player"],
  [/\b(?:bot(?:tom)? ?lane|bottom)\b/g, "bot"],
  [/\bmid ?laners?\b/g, "mid player"],
  [/\b(?:mid ?lane|middle)\b/g, "mid"],
  [/\btop ?laners?\b/g, "top player"],
  [/\btop ?lane\b/g, "top"],
  [/\b(?:1st|first)\b/g, "first"],
  [
    /\b(?:counter ?picks?|last ?picks?|5th picks?|fifth picks?|r5|b5|(?:for|till|until) last)\b/g,
    "last pick",
  ],
  [/\b(?:first picks?|fp|b1)\b/g, "first pick"],
  [/\bblind(?: ?picks?|s|ed)?\b/g, "blind early pick"],
  [
    /\b(?:first (?:three|3)(?: picks?)?(?! (?:waves?|camps?|levels?|games?|wards?|min\w*))|first rotation|early picks?|picks? 1-3|[br]1-3|[br]123)\b/g,
    "early pick",
  ],
  [/\b(?:phase (?:two|2)|second phase|2nd phase|late bans?|last (?:two|2) bans?|ban phase 2)\b/g, "late ban"],
  [/\b(?:phase (?:one|1)|first phase|first (?:three|3) bans?|opening bans?|ban phase 1)\b/g, "phaseone ban"],
  [/\b(?:bans?|banned|banning|perma ?bans?)\b/g, "ban"],
  [
    /\b(?:picks?|picked|picking|locks?|locked|prio|prioriti[sz]es?|priority|drafts?|drafted|drafting|drafters?)\b/g,
    "pick",
  ],
  [/\b(?:ganks?|ganked|ganking|visits?|covers?)\b/g, "gank"],
  [/\b(?:invades?|invaded|invading|counter ?jungles?)\b/g, "invade"],
  [/\b(?:roams?|roamed|roaming|leaves?|leaving|rotates?|moves?)\b/g, "roam"],
  [/\b(?:recalls?|resets?|backs?|bases)\b/g, "recall"],
  [/\b(?:dies|die|died|deaths?|dead|gets? killed)\b/g, "die"],
  [/\b(?:ahead|leads?|leading|gold lead|advantage|up in gold|gd(?:iff)?)\b/g, "ahead"],
  [/\b(?:starts?|started|starting|opens?|opening|begins?)\b/g, "start"],
  [/\b(?:full ?clears?|clears?|clearing|paths?|pathing)\b/g, "path"],
  [/\b(?:win ?rates?|winrates?|wr|wins?|won|winning|loses?|lost|losing|losses)\b/g, "win"],
  [/\b(?:two|both|2)\b/g, "two"],
];

/** Things people write down that no kind of line covers, whatever else is in the sentence. */
const NEVER_GRADED =
  /\b(?:vision|wards?|warding|sweepers?|flash|smites?|teleports?|tps?|ultimates?|ults?|runes?|items?)\b/;

/**
 * @param {string} text
 * @param {Record<string, string>} players name to role
 * @returns {string}
 */
function normalise(text, players = {}) {
  let t = ` ${text.toLowerCase().replace(/[\u2019`]/g, "'")} `;
  for (const [name, role] of Object.entries(players)) {
    const word = { top: "top", jng: "jungle", mid: "mid", bot: "bot", sup: "support" }[role] ?? role;
    t = t.replace(
      new RegExp(`\\b${name.toLowerCase().replace(/[^a-z0-9]/g, ".?")}(?:'s)?\\b`, "g"),
      `${word} laner`,
    );
  }
  for (const [pattern, word] of WORDS) t = t.replace(pattern, word);
  return t.replace(/\s+/g, " ");
}

const ROLES = /** @type {const} */ ([
  ["top", "top"],
  ["jungle", "jng"],
  ["mid", "mid"],
  ["bot", "bot"],
  ["support", "sup"],
]);

/**
 * *
 * @param {string[]} champions all champion names
 * @returns {(text: string, players?: Record<string, string>) => Reading}
 */
export function lineReader(champions) {
  const find = championFinder(champions);
  return (text, players = {}) => {
    const found = find(stripPlayers(text, players));
    const t = normalise(found ? found.rest : text, players);
    const reading = NEVER_GRADED.test(t)
      ? null
      : found
        ? aboutChampion(t, found.champion)
        : (aboutWinning(t) ?? aboutDraft(t) ?? aboutObjectives(t) ?? aboutPlayers(t));
    const several = found && find(found.rest); // "ban Vi/Ahri" counts two champions at once
    if (!reading) return { kind: null, champion: found?.champion ?? null, opposite: false, sure: false };
    const doubt =
      /\b(?:never|don'?t|doesn'?t|not|no|rarely|without|avoid|refuse|give up|concede|if|unless|after)\b/.test(
        t,
      );
    return {
      opposite: false,
      ...reading,
      champion: reading.champion ?? null,
      sure: reading.sure && !doubt && !several,
    };
  };
}

/**
 * A player called Lux must not be taken for the champion.
 * @param {string} text
 * @param {Record<string, string>} players
 */
function stripPlayers(text, players) {
  for (const name of Object.keys(players))
    text = text.replace(new RegExp(`\\b${name.replace(/[^a-z0-9]/gi, ".?")}(?:['\u2019]s)?\\b`, "gi"), " ");
  return text;
}

/** @typedef {{ kind: string | null, champion?: string | null, opposite?: boolean, sure: boolean }} Guess */
/**
 * @param {string} kind
 * @param {boolean} [sure]
 * @param {boolean} [opposite]
 * @returns {Guess}
 */
const is = (kind, sure = true, opposite = false) => ({ kind, sure, opposite });
const has = (/** @type {string} */ t, /** @type {RegExp} */ pattern) => pattern.test(t);

/**
 * @param {string} t
 * @param {string} champion
 * @returns {Guess}
 */
function aboutChampion(t, champion) {
  const ban = has(t, /\bban\b/);
  if (has(t, /\bwin\b/)) return { ...is(ban ? "win:ban" : "win:champion"), champion };
  if (ban) {
    if (
      has(t, /\b(?:against|versus|vs|into|opponents?|others|enem(?:y|ies)|gets?|target(?:ed|s)?|respect)\b/)
    )
      return { ...is("vs", has(t, /\b(?:against|versus|vs|gets?|opponents?|others)\b/)), champion };
    return { ...is("ban1", !has(t, /\blate ban\b/)), champion };
  }
  // "first pick Varus" is close to "picks Varus when it is open", but not the same
  return {
    ...is("pick", has(t, /\b(?:pick|plays?|played|comfort|signature|when)\b/) && !has(t, /\bfirst\b/)),
    champion,
  };
}

/**
 * @param {string} t
 * @returns {Guess | null}
 */
function aboutWinning(t) {
  if (!has(t, /\bwin\b/)) return null;
  if (has(t, /\b(?:blue|red|side|first pick)\b/)) return is("win:side");
  return { kind: null, sure: false };
}

/**
 * Pick and ban order by role.
 * @param {string} t
 * @returns {Guess | null}
 */
function aboutDraft(t) {
  if (has(t, /\bflex(?:es|ed|ing)?\b/)) return is("d_flex3", has(t, /\b(?:pick|first)\b/));
  if (
    has(t, /\b(?:slow(?:ly)?|long|forever|ages|clock|timer|stall|seconds?|time)\b/) &&
    has(t, /\b(?:pick|ban)\b/)
  )
    return is("d_slow");
  if (!has(t, /\b(?:pick|ban)\b/) || has(t, /\b(?:level|lvl|wave)/)) return null;
  const role = ROLES.find(([word]) => has(t, new RegExp(`\\b${word}\\b`)));
  // "ban Cassi phase 1": clearly an opening ban, only the champion has to be chosen
  if (!role) return has(t, /\bban\b/) && has(t, /\bphaseone\b/) ? is("ban1", false) : null;
  const r = role[1];
  if (has(t, /\bban\b/))
    return has(t, /\blate ban\b/)
      ? is(`d_ban2_${r}`)
      : is(`d_ban1_${r}`, has(t, /\b(?:two|phaseone|three)\b/));
  if (has(t, /\blast\b/)) return is(`d_${r}_last`);
  if (has(t, /\bearly pick\b|\bearly\b|\bfirst phase\b/)) return is(`d_${r}_first3`, !has(t, /\bblind\b/));
  if (has(t, /\bfirst\b/)) return is(`d_${r}_first`);
  return is(`d_${r}_first3`, false);
}

/**
 * @param {string} t
 * @returns {Guess | null}
 */
function aboutObjectives(t) {
  const about = teamObjective(t);
  // "Kindling roams top with herald" is not a line about who takes the herald
  if (about && has(t, /\b(?:player|jungle|support)\b/)) about.sure = false;
  return about;
}

/**
 * @param {string} t
 * @returns {Guess | null}
 */
function teamObjective(t) {
  const lane = ROLES.find(
    ([word]) => /top|mid|bot/.test(word) && has(t, new RegExp(`\\b${word}(?:side)?\\b`)),
  )?.[1];
  if (has(t, /\bfirst blood\b/)) return is("o_first_blood");
  if (has(t, /\bdragon\b/)) return dragon(t);
  if (has(t, /\bgrubs\b/)) return is("o_grubs");
  if (has(t, /\bherald\b/)) return is("o_herald");
  if (has(t, /\bbaron\b/)) return is("o_baron1", has(t, /\bfirst\b/));
  if (has(t, /\btower\b/)) return is(lane ? `o_tower1_${lane}` : "o_tower1", has(t, /\bfirst\b/));
  if (has(t, /\bahead\b/) && !lane) return is("o_ahead_14", has(t, /\b1[45]\b/));
  if (has(t, /\b(?:long games?|game length|late games?|past 3\d|over 3\d|longer than 3\d)\b/))
    return is("o_long");
  if (has(t, /\b(?:spread|split|split ?push\w*|1-3-1|side ?lanes?)\b/) && !lane)
    return is("o_spread", has(t, /\bspread\b/));
  return null;
}

/**
 * @param {string} t
 * @returns {Guess}
 */
function dragon(t) {
  if (has(t, /\bgrubs\b/)) return is("o_trade", has(t, /\b(?:trade|give|for|cross)\b/));
  // later dragons, and deals with the herald, were never graded
  if (has(t, /\b(?:soul|second|2nd|third|3rd|fourth|elder|stack\w*|herald)\b|\bdragon (?:two|three|[3-5])\b/))
    return { kind: null, sure: false };
  if (has(t, /\b(?:two|wait(?:ing)?|set ?up|players|group)\b/))
    return is("o_two_dragon", has(t, /\bwait|\bset ?up|\btwo\b/));
  if (has(t, /(?:\b(?:before|by|pre|under|sub)|<)\W{0,3}[67]\b|\bearly\b/)) return is("o_dragon1_7");
  return is("o_dragon1", has(t, /\bfirst\b/));
}

/**
 * Junglers and laners.
 * @param {string} t
 * @returns {Guess | null}
 */
function aboutPlayers(t) {
  return aboutJungler(t) ?? aboutLaner(t);
}

/**
 * @param {string} t
 * @returns {Guess | null}
 */
function aboutJungler(t) {
  const top = has(t, /\b(?:topside|top)\b/);
  const bot = has(t, /\b(?:botside|bot)\b/);
  const jungle = has(t, /\bjungle\b/);
  const other = has(t, /\b(?:support|(?:mid|top|bot) player)\b/);
  if (has(t, /\bscuttle\b/))
    return top || bot ? is(top ? "j_scut_top" : "j_scut_bot") : is("j_scut_bot", false);
  if (has(t, /\binvade\b/)) {
    const early = has(t, /\b(?:before|by|pre|until) 3|\b(?:level|lvl) ?[12]\b/);
    const later = !early && has(t, /\b[3-6]:\d\d|\bafter 3/);
    return is(later ? "j_invade_600" : "j_invade_300", !has(t, /\b(?:level|lvl) ?1\b/));
  }
  if (other) return null;
  if (has(t, /\bpath\b/) && (top || bot)) {
    // "paths bot" and "full clears to bot" mean: starts topside and ends botside
    const starts = has(t, /\bstart\b|\bfrom\b/);
    return starts ? is("j_start_top", true, bot && !top) : is("j_start_top", false, top && !bot);
  }
  if (has(t, /\bstart\b/) && (top || bot)) return is("j_start_top", true, bot && !top);
  if (has(t, /\bgank\b/)) {
    const lane = ["mid", "top", "bot"].find((x) => has(t, new RegExp(`\\b${x}(?:side)?\\b`)));
    if (lane) return is(`j_first_${lane}`, has(t, /\bfirst\b/));
    return is(
      "j_visit_300",
      has(t, /\b(?:before|by|pre)\W{0,3}3\b|\blevel (?:2|3|two|three)\b|\blvl ?[23]\b|\bearly\b/),
    );
  }
  if (!jungle) return null;
  if (has(t, /\brecall\b/)) return is("j_recall_345");
  if (has(t, /\b(?:kills?|assists?|kp|involved|participat\w+)\b/)) return is("j_kp_800");
  if (top || bot) return is("j_topside", has(t, /\b(?:plays?|more|mostly|focus)\b/), bot && !top);
  return null;
}

/**
 * @param {string} t
 * @returns {Guess | null}
 */
function aboutLaner(t) {
  const support = has(t, /\bsupport\b/);
  const named = t.match(/\b(top|mid|bot) player\b/)?.[1];
  const lane = named ?? ["mid", "top", "bot"].find((x) => has(t, new RegExp(`\\b${x}\\b`)));
  if (has(t, /\bdie\b/)) return support ? is("s_dead_10") : lane ? is(`${lane[0]}_dead_10`) : null;
  if (has(t, /\bahead\b/)) return support || !lane ? null : is(`${lane[0]}_gold_10`);
  if (support) {
    if (has(t, /\bmid\b/)) return is("s_mid_10", has(t, /\broam\b/));
    return has(t, /\broam\b/) ? is("s_leave_5") : null;
  }
  if (has(t, /\bmid\b/) && has(t, /\bside ?lane\b/)) return is("m_side_top", true, has(t, /\bbot\b/));
  if (
    (named === "bot" || !named) &&
    has(t, /\bbot\b/) &&
    has(t, /\bmid\b/) &&
    has(t, /\b(?:roam|swaps?|plays?|by 1\d|goes)\b/)
  )
    return is("b_mid_13");
  if (lane === "mid" && has(t, /\b(?:leans?|topside|botside|plays? towards?)\b/))
    return is("m_topside", true, has(t, /\bbotside\b/));
  if (has(t, /\broam\b/)) return lane === "mid" ? is("m_roam_6") : lane === "top" ? is("t_leave_8") : null;
  if (lane === "top" && has(t, /\b(?:recall|shops?|buys?)\b/)) return is("t_recall");
  return null;
}
