import { el } from "../dom.js";
import { listed, plural } from "../format.js";
import { depth } from "../model/depth.js";

/** @import { Pool } from "../types" */

/**
 * This is a separate question from maximizing total games in the drill. Compute it only when requested.
 * @param {Pool[]} players
 * @param {string[]} gone
 * @param {string[][]} trios
 */
export function practice(players, gone, trios) {
  const box = el("details.practice", null, el("summary", null, "Which picks should we review in practice?"));
  box.addEventListener("toggle", () => {
    if (!box.open || box.childElementCount > 1) return;
    const answer = depth(players, gone, trios);
    if (!answer) return;
    const { floor, witness, picks, targets, total, ways } = answer;
    const limit = floor
      ? `For every one of the ${trios.length} trios and any one further loss, each player can have a distinct pick they’ve used in at least ${plural(floor, "game")} this season. The lineup can change each time.`
      : "Past picks alone cannot cover all roles for every trio and one further loss.";
    const group = listed(witness.group.map((i) => players[i].name));
    const subject = witness.group.length === 1 ? "has" : "have";
    const options = witness.open.length ? `only ${listed(witness.open)}` : "no eligible pick";
    const issue =
      witness.open.length === witness.group.length
        ? `Losing ${witness.open[0]} opens a gap.`
        : "That already leaves a gap.";
    const example = `With ${listed(witness.bans)} banned, ${group} ${subject} ${options}. ${issue}`;
    let slot = 0;
    const tasks = players.flatMap((player, i) => {
      if (!picks[i]) return [];
      const names = targets
        .slice(slot, slot + picks[i])
        .map((c) => (c ? `${c} (${plural(player.games[c], "game")})` : "a new pick"));
      slot += picks[i];
      const review = names.every((n) => n === "a new pick") ? plural(picks[i], "new pick") : listed(names);
      return [el("p", null, el("b", null, player.name), " · ", review)];
    });
    box.append(
      el(
        "div.practice-note",
        null,
        el("p", null, limit),
        el("p", null, el("b", null, `Require ${plural(floor + 1, "game")} per pick. `), example),
        el(
          "h3",
          null,
          `Review ${plural(total, "extra option")}${ways > 1 ? ` · one of ${ways} minimum plans` : ""}`,
        ),
        ...tasks,
        el(
          "p.small.quiet",
          null,
          "Check these lower-count options in practice before making an exception. This is the fewest extra picks needed to cover every case, assuming they are distinct and outside the qualifying pools, earlier picks and shortlisted bans. Any one can still be taken.",
        ),
      ),
    );
  });
  return box;
}
