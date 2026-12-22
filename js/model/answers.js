// What to do about a habit on the map, in one short sentence each: if they do it more than others, and if less. These are
// suggestions to start the talk with, not something the record can vouch for.

/** @type {Record<string, [more: string, less: string]>} */
const ANSWERS = {
  j_visit_300: ["Ward before 3:00, the first visit comes early.", "Lanes can trade until 3:00."],
  j_invade_300: ["Cover the second buff.", "Your second buff is safe."],
  j_invade_600: ["Keep eyes on your own jungle from 3:00 on.", "Your camps are safe until 6:00."],
  j_scut_bot: ["Contest the bot scuttle or trade it for the top one.", "The bot scuttle is there to take."],
  j_scut_top: ["Contest the top scuttle or trade it for the bot one.", "The top scuttle is there to take."],
  j_topside: ["Play through bot.", "Play through top."],
  j_kp_800: ["Respect the first ganks.", "Lanes can push for leads early."],
  t_dead_10: ["Look for a play top before 10:00.", "Spend early visits elsewhere, top hardly dies."],
  t_gold_10: ["Do not count on winning top.", "Top is a lane to win."],
  t_leave_8: ["Match the top laner or take plates.", "Top stays top, so bot is four against four."],
  t_recall: ["Crash the wave before 3:30.", "He stays on his first items, so look for the dive."],
  m_roam_6: ["Call mid missing from the first waves on.", "Side lanes can play forward until 6:00."],
  m_dead_10: ["Look for a play mid before 10:00.", "Spend early visits elsewhere, mid hardly dies."],
  m_gold_10: ["Do not count on winning mid.", "Mid is a lane to win."],
  b_dead_10: ["Look for a play bot before 10:00.", "Spend early visits elsewhere, bot hardly dies."],
  b_gold_10: ["Do not count on winning bot.", "Bot is a lane to win."],
  b_mid_13: ["Plan for the bot lane mid by 13:00.", "The bot lane stays, so mid is one against one."],
  s_leave_5: ["Bot can fight two against one early.", "Expect both of them bot for the first five minutes."],
  s_mid_10: ["Track the support, mid is next.", "Mid sees little of their support."],
  o_first_blood: ["Play the first levels safe.", "The first fight is there to take."],
  o_dragon1: ["Be early at the first dragon or trade it.", "The first dragon is there to take."],
  o_dragon1_7: ["Be at the dragon before 7:00.", "The first dragon can wait until 7:00."],
  o_grubs: ["Contest the grubs.", "The grubs are there to take."],
  o_herald: ["Contest the Herald.", "The Herald is there to take."],
  o_tower1: ["Protect your first tower.", "The first tower is there to take."],
  o_trade: ["Take the dragon and the wave with it.", "Expect a fight over the first dragon."],
  o_ahead_14: ["Expect to be behind at 14:00, so draft for later.", "The first 14 minutes are there to win."],
  o_baron1: ["Ward Baron first.", "The first Baron is there to take."],
  o_long: ["Draft for a long game.", "Be ready early, their games are short."],
  o_spread: ["Expect split pushes after 14:00.", "They group after 14:00, so take the side lanes."],
};

/**
 * @param {string} habit
 * @param {boolean} more do they do it more often than others?
 */
export const answerTo = (habit, more) => ANSWERS[habit]?.[more ? 0 : 1] ?? "";
