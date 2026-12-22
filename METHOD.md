# Method

How every number in First Clear is made, how it is checked, and what did not work. Figures with a hidden source comment are written by
`firstclear docs` from [`web/record.json`](web/record.json), and a test fails when one is out of date.

## The question

A coach does not need to know what a team did. The question is what it will do tomorrow, and a scouting sheet answers another one:

* it is **short**: twenty games are eight or nine series, and what happens within one series stands together,
* the lines that stand out on it stand out **partly by luck**, and luck does not come along to the next match,
* teams **change**: the patch, the five, the plan for this opponent.

**Words.** A *line* is one sentence, such as "Night Ferry ban Vi in phase one". *Points* are percentage points. *Claimed* is how far the number on
the sheet is from the league rate. *Delivered* is how far the next game landed from the league rate in that same direction. A line that says
20<!--by hand--> points more than the league and then happens at the league rate delivers 0.

## 1. Data

745<!--=data.series--> series with 1,738<!--=data.games:,--> clean games from the hackathon's GRID repository: LCS and LEC 2026
(454<!--=data.season_games.2026--> games) and LCK, LEC and LTA 2025 (1,284<!--=data.season_games.2025:,-->). `extract.py` reads the event
feeds once and keeps compact tables. Remakes, games that were rolled back to an earlier minute, and pauses are handled there.

All games of a series carry the day of its first game. So game 4 never learns from games 1 to 3, neither for the sheet nor for the league rate.

## 2. The sheet we compare with

72<!--=kinds_in_short.kinds--> kinds of line. 69 are yes or no facts about a game, each with an exact rule that the app shows: "the jungler is
on the topside when the first camp is cleared". Three are about a champion: opening bans, picks while the champion is open, and bans against the
team. In a Fearless series a champion that was played is gone, so champion lines count only games in which it was still there.

The number on the sheet is the share of the team's last 20 games in which the line could happen. It *stands out* at 15<!--by hand--> points or more from the
league with at least 8 games, 5 for picks. An average LCS sheet has 218<!--=average_sheet.lines:.0f--> lines, of which
37<!--=average_sheet.stands_out:.0f--> stand out.

**Is that a fair sheet?** It is the best simple one we found. Only the team's own number changes in this table:

| Sheet built from | Lines that stand out | Claimed | Delivered |
| --- | ---: | ---: | ---: |
| the last 5 games | 31,782<!--=other_sheets/last 5/lines:,--> | 26.5<!--=other_sheets/last 5/claimed:.1pt--> | 3.6<!--=other_sheets/last 5/delivered:.1pt--> |
| the last 10 games | 21,017<!--=other_sheets/last 10/lines:,--> | 23.6<!--=other_sheets/last 10/claimed:.1pt--> | 5.2<!--=other_sheets/last 10/delivered:.1pt--> |
| exactly the last 20 games | 15,477<!--=other_sheets/last 20/lines:,--> | 22.3<!--=other_sheets/last 20/claimed:.1pt--> | 5.6<!--=other_sheets/last 20/delivered:.1pt--> |
| the whole season | 14,727<!--=other_sheets/season/lines:,--> | 22.4<!--=other_sheets/season/claimed:.1pt--> | 4.7<!--=other_sheets/season/delivered:.1pt--> |
| the season, only if unlikely to be luck (p < 0.05) | 10,523<!--=other_sheets/season, p < 0.05/lines:,--> | 23.9<!--=other_sheets/season, p < 0.05/claimed:.1pt--> | 5.5<!--=other_sheets/season, p < 0.05/delivered:.1pt--> |

The last row is the statistician's answer, and it hardly helps: a significant line claims a little more and delivers a little more.

## 3. The forecast

**Step one: how much of the team's own record to believe** (`engine.py`). The team's recent games are pulled towards the league rate. How hard,
how fast the team's old games fade and how fast the league rate moves is chosen for every kind of line from a fixed list of 288 combinations. The
choice is made again about once a month, by what would have forecast all earlier matches best. Some settings say "most teams are ordinary, a few
have a real habit", which lets a strong habit through and stops a weak one.

**Step two: whom do they play** (`opponent.py`). Opening bans also look at what the other five are likely to pick and at what others ban against
them (section 5). Things only one side can have (first dragon, Herald, Baron, first tower, first blood, gold leads) also look at the other team's
own number. A small logistic model joins the numbers, refitted on the same days on earlier matches. For the contested things this saves
0.0045<!--=matchup.2026.contested.gain.mean:.4f--> log-loss a line in 2026 (0.0006<!--=matchup.2026.contested.gain.range.0:.4f--> to
0.0090<!--=matchup.2026.contested.gain.range.1:.4f-->) and 0.0040<!--=matchup.2025.contested.gain.mean:.4f--> in 2025.

All other habits ignore the other team, because it does not help. `matchup.py` tries it for every one of them, with the other team's own number and
with what usually happens to teams that play against it: −0.0005<!--=matchup.2026.other_habits.gain.mean:.4f-->
(−0.0015<!--=matchup.2026.other_habits.gain.range.0:.4f--> to 0.0004<!--=matchup.2026.other_habits.gain.range.1:.4f-->) in 2026 and
0.0001<!--=matchup.2025.other_habits.gain.mean:.4f--> (−0.0004<!--=matchup.2025.other_habits.gain.range.0:.4f--> to
0.0006<!--=matchup.2025.other_habits.gain.range.1:.4f-->) in 2025.

First Clear *keeps* a line when it expects 5<!--by hand--> points or more from the league in the next game.

## 4. The result

Every sheet of both teams was frozen on the day before the match and graded on each game that followed. Ranges are 95%<!--by hand--> bootstrap ranges that draw
whole series, because lines of one series are not independent.

| | Stands out: claimed | Delivered | Kept: claimed | Delivered |
| --- | ---: | ---: | ---: | ---: |
| LCS and LEC 2026, 100<!--=seasons.2026.all.series--> series | 22.4<!--=seasons.2026.all.sheet.claimed:.1pt--> | 5.5<!--=seasons.2026.all.sheet.delivered:.1pt--> (4.6<!--=seasons.2026.all.sheet.range.0:.1pt--> to 6.3<!--=seasons.2026.all.sheet.range.1:.1pt-->) | 9.2<!--=seasons.2026.all.kept.claimed:.1pt--> | 9.2<!--=seasons.2026.all.kept.delivered:.1pt--> (8.0<!--=seasons.2026.all.kept.range.0:.1pt--> to 10.6<!--=seasons.2026.all.kept.range.1:.1pt-->) |
| LCS 2026 | 22.7<!--=seasons.2026.leagues.LCS.sheet.claimed:.1pt--> | 5.3<!--=seasons.2026.leagues.LCS.sheet.delivered:.1pt--> | 9.8<!--=seasons.2026.leagues.LCS.kept.claimed:.1pt--> | 9.4<!--=seasons.2026.leagues.LCS.kept.delivered:.1pt--> |
| LEC 2026 | 22.1<!--=seasons.2026.leagues.LEC.sheet.claimed:.1pt--> | 5.8<!--=seasons.2026.leagues.LEC.sheet.delivered:.1pt--> | 8.6<!--=seasons.2026.leagues.LEC.kept.claimed:.1pt--> | 9.1<!--=seasons.2026.leagues.LEC.kept.delivered:.1pt--> |
| 2025, 271<!--=seasons.2025.all.series--> series | 22.4<!--=seasons.2025.all.sheet.claimed:.1pt--> | 6.2<!--=seasons.2025.all.sheet.delivered:.1pt--> (5.6<!--=seasons.2025.all.sheet.range.0:.1pt--> to 6.8<!--=seasons.2025.all.sheet.range.1:.1pt-->) | 9.7<!--=seasons.2025.all.kept.claimed:.1pt--> | 9.7<!--=seasons.2025.all.kept.delivered:.1pt--> (9.1<!--=seasons.2025.all.kept.range.0:.1pt--> to 10.3<!--=seasons.2025.all.kept.range.1:.1pt-->) |
| LCK 2025 | 21.8<!--=seasons.2025.leagues.LCK.sheet.claimed:.1pt--> | 6.0<!--=seasons.2025.leagues.LCK.sheet.delivered:.1pt--> | 9.5<!--=seasons.2025.leagues.LCK.kept.claimed:.1pt--> | 8.6<!--=seasons.2025.leagues.LCK.kept.delivered:.1pt--> |

What First Clear sets aside is not pure noise: it claimed 21.5<!--=seasons.2026.all.aside.claimed:.1pt--> points and delivered
3.7<!--=seasons.2026.all.aside.delivered:.1pt-->, too little to prepare for. Over all 102,295<!--=seasons.2026.all.lines:,--> checks the
log-loss is 0.385<!--=seasons.2026.all.loss.league:.3f--> for the league rate, 0.380<!--=seasons.2026.all.loss.first_clear:.3f--> for First Clear
and 0.411<!--=seasons.2026.all.loss.sheet:.3f--> for the number on the sheet: it forecasts worse than ignoring the team.

**Ten lines against ten lines.** The thresholds of 15 and 5<!--by hand--> points are not the same, so this test does without them: the ten lines that stand out
most against the ten from which First Clear expects most, for every team and game.

| Points a line | Ten most striking | Ten First Clear puts first | Difference |
| --- | ---: | ---: | ---: |
| LCS and LEC 2026 | 8.4<!--=seasons.2026.budget.all.10.sheet.mean:.1pt--> | 12.0<!--=seasons.2026.budget.all.10.kept.mean:.1pt--> | +3.6<!--=seasons.2026.budget.all.10.difference.mean:+.1pt--> (1.3<!--=seasons.2026.budget.all.10.difference.range.0:.1pt--> to 5.8<!--=seasons.2026.budget.all.10.difference.range.1:.1pt-->) |
| LCS 2026 | 8.5<!--=seasons.2026.budget.LCS.10.sheet.mean:.1pt--> | 12.0<!--=seasons.2026.budget.LCS.10.kept.mean:.1pt--> | +3.5<!--=seasons.2026.budget.LCS.10.difference.mean:+.1pt--> (0.4<!--=seasons.2026.budget.LCS.10.difference.range.0:.1pt--> to 6.5<!--=seasons.2026.budget.LCS.10.difference.range.1:.1pt-->) |
| 2025 | 10.5<!--=seasons.2025.budget.all.10.sheet.mean:.1pt--> | 15.5<!--=seasons.2025.budget.all.10.kept.mean:.1pt--> | +4.9<!--=seasons.2025.budget.all.10.difference.mean:+.1pt--> (3.8<!--=seasons.2025.budget.all.10.difference.range.0:.1pt--> to 6.0<!--=seasons.2025.budget.all.10.difference.range.1:.1pt-->) |

**Would a rule of thumb do?** The simplest thing one can do about luck is to believe the same share of every distance on the sheet. We let the rule
choose that share with hindsight, on the very season it is scored on: 20%<!--=rule_of_thumb.2026.believe:%--> in 2026,
22%<!--=rule_of_thumb.2025.believe:%--> in 2025. The table shows the average distance between what was said and the share of the next match, for the lines
that stand out.

| Average miss, in points | Sheet | Average team | Rule | First Clear | Luck alone |
| --- | ---: | ---: | ---: | ---: | ---: |
| 2026 | 28.6<!--=rule_of_thumb.2026.miss.stands_out.sheet:.1pt--> | 25.8<!--=rule_of_thumb.2026.miss.stands_out.league:.1pt--> | 26.0<!--=rule_of_thumb.2026.miss.stands_out.rule:.1pt--> | 25.6<!--=rule_of_thumb.2026.miss.stands_out.first_clear:.1pt--> | 24.0<!--=rule_of_thumb.2026.miss.stands_out.luck:.1pt--> |
| 2025 | 28.8<!--=rule_of_thumb.2025.miss.stands_out.sheet:.1pt--> | 26.1<!--=rule_of_thumb.2025.miss.stands_out.league:.1pt--> | 26.2<!--=rule_of_thumb.2025.miss.stands_out.rule:.1pt--> | 25.4<!--=rule_of_thumb.2025.miss.stands_out.first_clear:.1pt--> | 24.2<!--=rule_of_thumb.2025.miss.stands_out.luck:.1pt--> |

"Luck alone" is what somebody would still miss who knows every chance exactly: a match has two to five games, so a thing with a chance of 50%<!--by hand--> happens in none,
half or all of two games. It is worked out as if First Clear knew the chances. So of the part that could be
avoided the rule avoids more than half. First Clear is 0.4<!--=rule_of_thumb.2026.miss.stands_out.better_than_rule.mean:.1pt--> points better than the rule in 2026
(0.3<!--=rule_of_thumb.2026.miss.stands_out.better_than_rule.range.0:.1pt--> to 0.5<!--=rule_of_thumb.2026.miss.stands_out.better_than_rule.range.1:.1pt-->) and
0.8<!--=rule_of_thumb.2025.miss.stands_out.better_than_rule.mean:.1pt--> in 2025. For the number alone that is not much.

This measure is kind to numbers close to zero, which is why the average team does so well in it. The log-loss over all lines has no such weakness:
0.3854<!--=seasons.2026.all.loss.league:.4f--> for the league rate, 0.3825<!--=rule_of_thumb.2026.loss:.4f--> for the rule and
0.3798<!--=seasons.2026.all.loss.first_clear:.4f--> for First Clear in 2026, 0.3842<!--=seasons.2025.all.loss.league:.4f-->,
0.3813<!--=rule_of_thumb.2025.loss:.4f--> and 0.3771<!--=seasons.2025.all.loss.first_clear:.4f--> in 2025.

What the rule cannot do is choose. It keeps the order of the sheet, so the ten-lines table above is the test against the rule as well. With the same threshold of 5
points it keeps 5,523<!--=rule_of_thumb.2026.kept.lines:,--> lines that delivered 7.0<!--=rule_of_thumb.2026.kept.delivered:.1pt--> points; First Clear keeps
8,276<!--=seasons.2026.all.kept.lines:,--> that delivered 9.2<!--=seasons.2026.all.kept.delivered:.1pt-->.

**By area, 2026.** Kept lines about bans claimed 11.2<!--=seasons/2026/areas/Bans/kept/claimed:.1pt--> and delivered
9.9<!--=seasons/2026/areas/Bans/kept/delivered:.1pt-->, about picks 7.0<!--=seasons/2026/areas/Picks/kept/claimed:.1pt--> and
8.8<!--=seasons/2026/areas/Picks/kept/delivered:.1pt-->, about objectives 7.6<!--=seasons/2026/areas/Objectives/kept/claimed:.1pt--> and
9.2<!--=seasons/2026/areas/Objectives/kept/delivered:.1pt-->, about the jungle 6.9<!--=seasons/2026/areas/Jungle/kept/claimed:.1pt--> and
2.0<!--=seasons/2026/areas/Jungle/kept/delivered:.1pt-->. By kind, the sheet's own number beats the league rate in
4<!--=kinds_in_short.sheet_is_better--> of 72<!--=kinds_in_short.kinds-->. First Clear beats it with a range above zero in
8<!--=kinds_in_short.first_clear_is_better--> and is worse with a range below zero in 2<!--=kinds_in_short.first_clear_is_worse-->. Luck alone
would give about two each.

**Old opponents.** On 24<!--=old_games.2026.old.sheets--> sheets of 2026 the newest known game of the team was more than 30 days old. Lines kept there claimed
9.4<!--=old_games.2026.old.kept.claimed:.1pt--> points and delivered 4.2<!--=old_games.2026.old.kept.delivered:.1pt-->
(0.5<!--=old_games.2026.old.kept.range.0:.1pt--> to 8.6<!--=old_games.2026.old.kept.range.1:.1pt-->). In 2025, on
36<!--=old_games.2025.old.sheets--> sheets, it was 9.7<!--=old_games.2025.old.kept.claimed:.1pt--> and
9.8<!--=old_games.2025.old.kept.delivered:.1pt-->. That is too little to say how much worse an old sheet is, and enough to warn: the app does so on every such
sheet, and it names players whose newest game was for another team.

## 5. Opening bans are aimed at the other team

| Log-loss of opening bans | League rate | and the team's own habit | and the other team |
| --- | ---: | ---: | ---: |
| 2026, 13,766<!--=bans.2026.lines:,--> lines | 0.2806<!--=bans.2026.loss.league:.4f--> | 0.2749<!--=bans.2026.loss.own:.4f--> | 0.2628<!--=bans.2026.loss.ours:.4f--> |
| 2025, 37,837<!--=bans.2025.lines:,--> lines | 0.2864<!--=bans.2025.loss.league:.4f--> | 0.2793<!--=bans.2025.loss.own:.4f--> | 0.2638<!--=bans.2025.loss.ours:.4f--> |

In 2026 the team's own habit saves 0.0056<!--=bans.2026.own_adds.mean:.4f--> and the other team another 0.0121<!--=bans.2026.other_adds.mean:.4f-->
(0.0080<!--=bans.2026.other_adds.range.0:.4f--> to 0.0171<!--=bans.2026.other_adds.range.1:.4f-->), in 2025 0.0072<!--=bans.2025.own_adds.mean:.4f--> and
0.0154<!--=bans.2025.other_adds.mean:.4f-->. In words a coach can use: how many of the three opening bans are on a list of five names?

| Five names from | LCS 2026 | LEC 2026 | 2025 |
| --- | ---: | ---: | ---: |
| the last 20 games | 1.21<!--=bans.2026.caught.LCS.last20.mean:.2f--> | 1.52<!--=bans.2026.caught.LEC.last20.mean:.2f--> | 1.37<!--=bans.2025.caught.all.last20.mean:.2f--> |
| what the league bans now | 1.52<!--=bans.2026.caught.LCS.league.mean:.2f--> | 1.58<!--=bans.2026.caught.LEC.league.mean:.2f--> | 1.50<!--=bans.2025.caught.all.league.mean:.2f--> |
| the same and the team's own habit | 1.58<!--=bans.2026.caught.LCS.own.mean:.2f--> | 1.65<!--=bans.2026.caught.LEC.own.mean:.2f--> | 1.58<!--=bans.2025.caught.all.own.mean:.2f--> |
| First Clear | 1.75<!--=bans.2026.caught.LCS.ours.mean:.2f--> | 1.73<!--=bans.2026.caught.LEC.ours.mean:.2f--> | 1.73<!--=bans.2025.caught.all.ours.mean:.2f--> |

**Placebo.** With a random other team in place of the opponent (5<!--=bans.2026.placebo.draws--> draws) the gain is
−0.0003<!--=bans.2026.placebo.adds:.4f--> and the list falls back to 1.61<!--=bans.2026.placebo.caught:.2f-->. **Transfer.** With weights
learned on 2025 only, the list catches 1.73<!--=bans.2026.weights_of.caught:.2f--> in 2026, and the other way round
1.73<!--=bans.2025.weights_of.caught:.2f-->. So the finding does not hang on weights learned on 2026.

## 6. Picks

Rates count only games in which the champion was open. A champion that is usually banned looks rare in plain counts and is taken at once when it
slips through. The player's own games are mixed with 32 games of what the role plays now. These settings were chosen on matches before the scoring of 2026
began.

| The pick is one of five names, bans known | LCS 2026 | LEC 2026 | 2025 |
| --- | ---: | ---: | ---: |
| First Clear | 72%<!--=picks.LCS.bans_known.both.mean:%--> | 75%<!--=picks.LEC.bans_known.both.mean:%--> | 77%<!--=picks.2025.bans_known.both.mean:%--> |
| what the role plays now | 69%<!--=picks.LCS.bans_known.role.mean:%--> | 75%<!--=picks.LEC.bans_known.role.mean:%--> | 75%<!--=picks.2025.bans_known.role.mean:%--> |
| the player's own games | 66%<!--=picks.LCS.bans_known.own.mean:%--> | 70%<!--=picks.LEC.bans_known.own.mean:%--> | 73%<!--=picks.2025.bans_known.own.mean:%--> |

In the LEC 2026 knowing the player added nothing. Before any ban the five names hold the pick in
60%<!--=picks.LCS.before_bans.both.mean:%--> of the cases in the LCS.

### Rehearsing a draft

The shortlist answers which champions may be banned. The rehearsal asks what choices a ban would leave. It takes the players'
champion counts across roles from this season, up to the day before the match. The percentages above the drill stay as originally forecast.

1. Remove earlier Fearless picks for both teams. Choose up to three distinct opening bans. **Top three** uses the first three open
   names on the shortlist. **Most games removed** ranks those five names by how many times the other lineup has picked each one.
   Each past pick belongs to exactly one champion, so the three highest counts cover the most picks. They can come from the same
   game. The bars show each player's share of past picks remaining after these bans.
2. Find an assignment to as many players as possible using only distinct champions they have played. Among assignments covering
   the same number of players, choose one with the largest sum of past picks on those champions. A flex can go to either player
   and only one of them. The search keeps one best assignment for every subset of players and considers each champion once.
   Each update extends only the assignments from before that champion. This makes reuse impossible.
3. Suppose the opponent takes one of those champions. Solve again from scratch. By default the drill shows the loss that leaves
   the fewest players covered, then the fewest past picks. Choosing a different player tests a different loss. Ties give one
   possible answer. When a role is uncovered, the coach needs to supply a new option or change another assignment.
4. **Test all 10 trios** runs steps 2 and 3 for each unordered set of three bans from five. For each set, only the champions on
   the first plan need testing. Denying any other champion leaves that entire optimal plan available. Rank trios by their weakest
   backup, comparing roles covered before total past picks. Show the first tied case in shortlist order and any bans all the tied
   cases share. The count of tied cases describes scenarios, with no assumption that they are equally likely.
5. Historic drafts offer their actual opening bans only after the reveal. If someone changes the earlier picks, the app hides
   the comparison until the original picks are restored.

This is a way to choose a rehearsal, with no claim about which draft wins. It omits synergies, patch changes, the other team's
full pick sequence and scrim history. [The tests](web/tests/unit/rehearsal.test.js) check the assignment against exhaustive
search on small shared pools and exercise every played draft in the made-up league. A [separate check](tools/check-lineups.mjs)
also enumerates every possible denial from each invented pool, including champions outside the first plan.

#### How deep are the player pools?

The optional practice check asks how many prior games we can require **of every player on their assigned champion**.
It allows the assignment to change after each trio and loss. This differs from ranking the drill by total past picks.
A strong total can hide a role with just one qualifying option.

For each possible minimum, exclude earlier Fearless picks and any player–champion pair below that minimum. Consider
all 31 nonempty groups of the five players. For each group, count its distinct eligible champions after the trio that
removes the most of them. A group of three, for example, needs at least four choices to withstand one more loss.
Every group needs that same one-pick surplus. This is sufficient because, after deleting any one champion, each
group still has at least as many neighbours as players. Hall's marriage theorem gives a distinct assignment.
It is necessary because taking a champion from a group with no surplus leaves it short.

Raising the minimum can only remove options, so a binary search over observed counts gives the highest feasible
minimum. Zero means the recorded picks cannot cover every case. The app shows a specific failure at the next
integer and tries adding zero, one or two distinct options per player. Two already protect that player against a
single loss. Every other group still has to meet its own constraint. At most 243 allocations need checking.

The app shows one minimum allocation and flags ties. It looks for lower-count picks to review, using the same
distinct assignment search as the drill. Extra picks must be different from all qualifying options, earlier
picks and names in the five-ban shortlist. One of the extra picks can itself be denied. Where there is no
recorded candidate, the coach must supply one. These are hypothetical exceptions to review in practice.
None changes the displayed forecast, the player's history or the printable lineup.

See the [implementation](web/js/model/depth.js) and [independent small-pool tests](web/tests/unit/depth.test.js).

**Fearless.** All teams together change their draft order as champions run out: supports are among the first three picks in
46%<!--=fearless.first_three.sup.by_game.1.share:%--> of first games and in 80%<!--=fearless.first_three.sup.by_game.4-5.share:%--> of fourth and
fifth ones. One team's own shift does not repeat: it claimed 24.6<!--=dropped.own_fearless_shift.claimed:.1pt--> points and delivered
5.5<!--=dropped.own_fearless_shift.delivered:.1pt-->. The app shows the first and calls the second history.

## 7. Lines a coach brings along

For a pasted line only a count is known. It is pulled towards the league rate:

    fresh  = games / (1 + (games / 21)²)
    expect = (fresh × share + believe × league) / (fresh + believe)

`fresh` turns a number of games into what they are worth, because game 40 on a sheet says less than game 4. It peaks at
21<!--=paste.peak:.0f--> games: a longer list does not make a line truer. `believe` is learned for every kind of line from its graded record. For the usual
kind it is 38<!--=paste.usual:.0f-->, for drafting slowly 8<!--=paste/believe/d_slow:.0f-->, for waiting at the first dragon 75<!--=paste/believe/o_two_dragon:.0f-->: with
that many fresh games one could believe half of a line. But `fresh` never gets above half of its peak, so of a usual line only about a fifth is ever believed. That is the
rule of thumb of section 4 again, found in another way.

The settings were learned on 2025 and tested on 2026. Then they were learned on both, and that is what the app uses.

| Games on the sheet | Stands out: claimed | Delivered | Kept: claimed | Delivered (95%<!--by hand--> range) |
| --- | ---: | ---: | ---: | ---: |
| 5 | 26.5<!--=paste.test.0.sheet.claimed:.1pt--> | 3.6<!--=paste.test.0.sheet.delivered:.1pt--> | 6.9<!--=paste.test.0.kept.claimed:.1pt--> | 8.0<!--=paste.test.0.kept.delivered:.1pt--> (6.3<!--=paste.test.0.kept.range.0:.1pt--> to 9.8<!--=paste.test.0.kept.range.1:.1pt-->) |
| 10 | 23.6<!--=paste.test.1.sheet.claimed:.1pt--> | 5.2<!--=paste.test.1.sheet.delivered:.1pt--> | 7.0<!--=paste.test.1.kept.claimed:.1pt--> | 8.2<!--=paste.test.1.kept.delivered:.1pt--> (6.8<!--=paste.test.1.kept.range.0:.1pt--> to 9.7<!--=paste.test.1.kept.range.1:.1pt-->) |
| 20 | 22.3<!--=paste.test.2.sheet.claimed:.1pt--> | 5.6<!--=paste.test.2.sheet.delivered:.1pt--> | 7.0<!--=paste.test.2.kept.claimed:.1pt--> | 7.4<!--=paste.test.2.kept.delivered:.1pt--> (5.9<!--=paste.test.2.kept.range.0:.1pt--> to 8.7<!--=paste.test.2.kept.range.1:.1pt-->) |
| 40 | 22.4<!--=paste.test.3.sheet.claimed:.1pt--> | 5.0<!--=paste.test.3.sheet.delivered:.1pt--> | 6.9<!--=paste.test.3.kept.claimed:.1pt--> | 7.2<!--=paste.test.3.kept.delivered:.1pt--> (5.7<!--=paste.test.3.kept.range.0:.1pt--> to 8.7<!--=paste.test.3.kept.range.1:.1pt-->) |

What a line is about is decided by written rules and a list of short names, not by a language model. They work offline and can be read in
`web/js/model/kinds.js`. The reading is always shown and can be changed. A line that fits no graded kind gets no number. Win rates get an answer
but no number, because they do not come back (section 11). The league rates are those of the team's own league
after its newest match, and the page names the day. In the LCS the promotion tournament of those weeks counts in them. The made-up league shows the rates
of the LCS.

## 8. The jungler

The half in which the first camp is cleared says a lot about where a jungler is in the first minutes. After a topside start, 2026, this share of junglers was
on the topside: 5%<!--=start.2026.by_time.4.after_top:%--> at 2:30, 92%<!--=start.2026.by_time.10.after_top:%--> at 4:00,
11%<!--=start.2026.by_time.15.after_top:%--> at 5:15 and 86%<!--=start.2026.by_time.22.after_top:%--> at 7:00. Then the pendulum fades. At 9:00 the start names the right
half in 62%<!--=start.2026.by_time.30.known:%--> of games and the clock alone in 61%<!--=start.2026.by_time.30.clock:%-->. The app holds tables of chances for 29 places,
every 15 seconds, by side and start, built from earlier games only.

| The right half of the map, 2:00 to 10:00 | 2026 | 2025 |
| --- | ---: | ---: |
| the clock alone | 63%<!--=start.2026.clock.mean:%--> | 55%<!--=start.2025.clock.mean:%--> |
| the start was seen | 71%<!--=start.2026.known.mean:%--> (70%<!--=start.2026.known.range.0:%--> to 73%<!--=start.2026.known.range.1:%-->) | 73%<!--=start.2025.known.mean:%--> (73%<!--=start.2025.known.range.0:%--> to 74%<!--=start.2025.known.range.1:%-->) |

The prototype asked for the last place the jungler was seen. Half a minute to two minutes after real sightings that place names the right half in
42%<!--=map.real.last.mean:%--> of cases, the clock in 62%<!--=map.real.clock.mean:%-->, and a table of where others went from there in
64%<!--=map.real.ours.mean:%-->. With the start known it is 70%<!--=map.real.start_known.mean:%-->, and
70%<!--=map.real.start_only.mean:%--> without any sighting. So the app asks one question, where the first camp was, and not two.

## 9. The draft, move by move

`moves.py` answers three questions at any moment of a draft. All counts come from earlier days and fade within weeks: after 60 days a pick counts a
third for the order of the roles, after 20 days for a champion. How much each part weighs was fitted on 2025 and used for 2026 as it is.

**What do they pick next?** For every role that is still open and every champion that is still there

    weight = readiness of the role × chance that the player takes it × readiness of the champion      (each with its own exponent)

The first part says how often teams fill that role at this point when it is open, separately for the first game of a series and later ones. The second is
the forecast of section 6 with all bans so far. The third says how often the champion goes at this point, whoever plays it. The exponents are
0.83<!--=moves.weights.first.0:.2f-->, 0.95<!--=moves.weights.first.1:.2f--> and 0.46<!--=moves.weights.first.2:.2f--> for the first six picks and
1.31<!--=moves.weights.second.0:.2f-->, 0.85<!--=moves.weights.second.1:.2f--> and 0.17<!--=moves.weights.second.2:.2f--> for the last four: late in a draft it matters
which role is missing, and hardly any more what is in fashion.

**What are the last four bans?** They are aimed at the roles the other team still has open. So a ban follows from what the players of those roles are likely to
take, and a little from what is banned at that point these weeks (exponents 1.07<!--=moves.weights.ban.0:.2f--> and 0.26<!--=moves.weights.ban.1:.2f-->).

| The real move is one of five names, 2026 | LCS | LEC | Both |
| --- | ---: | ---: | ---: |
| Next pick, First Clear | 53%<!--=moves.2026.LCS.next.ours.mean:%--> | 57%<!--=moves.2026.LEC.next.ours.mean:%--> | 55%<!--=moves.2026.all.next.ours.mean:%--> (53%<!--=moves.2026.all.next.ours.range.0:%--> to 57%<!--=moves.2026.all.next.ours.range.1:%-->) |
| Next pick, the five picked most lately | 32%<!--=moves.2026.LCS.next.lately.mean:%--> | 36%<!--=moves.2026.LEC.next.lately.mean:%--> | 34%<!--=moves.2026.all.next.lately.mean:%--> |
| Last four bans, First Clear | 44%<!--=moves.2026.LCS.second_bans.ours.mean:%--> | 44%<!--=moves.2026.LEC.second_bans.ours.mean:%--> | 44%<!--=moves.2026.all.second_bans.ours.mean:%--> (41%<!--=moves.2026.all.second_bans.ours.range.0:%--> to 47%<!--=moves.2026.all.second_bans.ours.range.1:%-->) |
| Last four bans, the five banned most lately | 24%<!--=moves.2026.LCS.second_bans.lately.mean:%--> | 34%<!--=moves.2026.LEC.second_bans.lately.mean:%--> | 29%<!--=moves.2026.all.second_bans.lately.mean:%--> |

**Can it wait?** Between two turns of ours the other team has one to three moves. A champion is still there if every one of them is something else, so the chance
that it is gone is one minus the product of those chances. The test asks at every pick of every draft of 2026 about the five likeliest champions of each open role,
leaves out what the team itself took, and looks whether the other team had taken or banned the rest by its next turn.

| Chance of being gone | said | was | champions |
| --- | ---: | ---: | ---: |
| under 5%<!--by hand--> | 2%<!--=moves.2026.all.wait.bands.0.said:%--> | 2%<!--=moves.2026.all.wait.bands.0.came:%--> | 13,850<!--=moves.2026.all.wait.bands.0.n:,--> |
| 5%<!--by hand--> to 15%<!--by hand--> | 9%<!--=moves.2026.all.wait.bands.1.said:%--> | 10%<!--=moves.2026.all.wait.bands.1.came:%--> | 12,381<!--=moves.2026.all.wait.bands.1.n:,--> |
| 15%<!--by hand--> to 30%<!--by hand--> | 20%<!--=moves.2026.all.wait.bands.2.said:%--> | 21%<!--=moves.2026.all.wait.bands.2.came:%--> | 4,925<!--=moves.2026.all.wait.bands.2.n:,--> |
| 30%<!--by hand--> and more | 38%<!--=moves.2026.all.wait.bands.3.said:%--> | 32%<!--=moves.2026.all.wait.bands.3.came:%--> | 1,001<!--=moves.2026.all.wait.bands.3.n:,--> |

The log-loss is 0.266<!--=moves.2026.all.wait.loss:.3f-->. Somebody who knows how often champions go at each turn, but not which ones, gets
0.300<!--=moves.2026.all.wait.turn_alone:.3f-->. The highest chances are a little too high, so the board calls a champion urgent from 15%<!--by hand--> and not from half.

**What the test makes easier than a real draft.** The roles of earlier picks are taken as known. A flex pick hides its role for a while, and on the board the
coach decides which seat it takes. Drafts with a missing turn are left out.

## 10. Who wins the series?

Every team has a rating, two ratings give the chance of a game, and after each game both move towards the result, by more if it was a surprise (Elo,
`strength.py`). A series is played until somebody has won enough games, each with the same chance. The two settings, a step of
32<!--=strength.step--> and 30%<!--=strength.carry:%--> of a rating carried over the winter, were chosen on 2025.

Over 209<!--=strength.2026.all.series--> series of 2026 the favourite was given 64%<!--=strength.2026.all.said:%--> on average and won
67%<!--=strength.2026.all.won:%-->. The log-loss is 0.597<!--=strength.2026.all.loss:.3f-->, a coin gets 0.693<!--=strength.2026.all.coin:.3f-->. The clearest quarter of
the favourites was given 81%<!--=strength.2026.all.steps.3.said:%--> and won 85%<!--=strength.2026.all.steps.3.won:%-->. The rating knows results and nothing else: no
draft, no patch, no change of players.

## 11. What did not work

* **Win rates.** Lines 15<!--by hand--> points or more from a team's own win rate: a player on a champion claimed
  24.5<!--=dropped.win_rates.player_on_champion.claimed:.1pt--> and delivered −2.8<!--=dropped.win_rates.player_on_champion.delivered:.1pt-->, a team with
  a champion 23.4<!--=dropped.win_rates.team_with_champion.claimed:.1pt--> and −1.4<!--=dropped.win_rates.team_with_champion.delivered:.1pt-->, "they win
  less when it is banned" 16.9<!--=dropped.win_rates.champion_banned.claimed:.1pt--> and 0.9<!--=dropped.win_rates.champion_banned.delivered:.1pt-->.
* **Blue side and first pick.** Blue won 52%<!--=dropped.side_and_first_pick.blue_wins.mean:%--> (47%<!--=dropped.side_and_first_pick.blue_wins.range.0:%-->
  to 57%<!--=dropped.side_and_first_pick.blue_wins.range.1:%-->) of 452<!--=dropped.side_and_first_pick.games--> games. First pick adds
  −0.5<!--=dropped.side_and_first_pick.first_pick_adds.mean:.1pt--> points (−4.6<!--=dropped.side_and_first_pick.first_pick_adds.range.0:.1pt--> to
  4.7<!--=dropped.side_and_first_pick.first_pick_adds.range.1:.1pt-->).
* **Comfort picks win games.** With team strength and experience held equal, +0.1<!--=dropped.comfort.strength_and_experience_equal.mean:+.1pt--> points
  (−3.6<!--=dropped.comfort.strength_and_experience_equal.range.0:.1pt--> to 3.4<!--=dropped.comfort.strength_and_experience_equal.range.1:.1pt-->).
* **Hesitation as a tell.** A champion the player has not played this season takes 20.0<!--=dropped.time_to_lock.new.seconds:.1f--> seconds to lock, a
  well-known one 19.7<!--=dropped.time_to_lock.ten_or_more_games.seconds:.1f-->.
* **A sighting of the jungler**, once the start is known (section 8).

## 12. What we decided after seeing 2026

This matters for how much to trust the numbers of 2026.

* The thresholds of 15 and 5<!--by hand--> points, the 20 games of the sheet and the form of the forecast were settled while results of 2026 could be seen. The second
  step was added after a weak first result in the ten-lines test.
* 2025 is the guard. No threshold and no setting was tuned on it. But it was scored again for every version of the method, so it is not a sealed exam either.
  One late change was made with both seasons in view: one model of picks where there had been two.
* The rule of thumb was added last, after a review asked for it. Nothing in the method was changed because of it.
* Sections 9 and 10 came last. Their settings and weights were chosen on 2025. Which parts belong into the forecast of the next pick was decided among six
  versions with the results of both seasons in view, and the differences between them were small: 55%<!--by hand--> to 57%<!--by hand--> of the picks of 2026.
* An earlier version was unfair to the sheet. It compared the sheet's number, which mixes both sides of the map, with the league rate of one side. That made
  the sheet look worse than it is. Now both are averages over both sides, and what is graded is exactly what the app shows.
* Two rules had looked ahead: one habit used the median of the whole season as its threshold, and some used the roles that champions had later. Both
  now use only what was known that day. A test changes the future and fails if an earlier forecast moves.

## 13. A league whose truth we know

`league.py` invents eight teams and decides how often each of them does what. Four have a real habit, one always bans the same champion, one has a
signature pick, two have nothing. It plays a season and writes the same tables the feeds would give. The whole pipeline runs on it, and the tests check that
the real habits are kept and close to their true chance, that the teams without habits stay ordinary, and that bans follow the opponent but not a
random other team. This is how we know that the pipeline measures and does not imagine.

## 14. Limits

* **Small effects.** Most of any miss is the luck of a few games, and a rule of thumb is nearly as good for the number (section 4). The numbers above are averages. A single kept line is wrong often, and one match proves nothing in either direction. The Record page
  lists every match of our team, also the bad ones.
* **Lines about the jungler** promise more than they keep.
* **The LCK** delivered a little less than promised: 8.6<!--=seasons.2025.leagues.LCK.kept.delivered:.1pt--> for 9.5<!--=seasons.2025.leagues.LCK.kept.claimed:.1pt-->.
* **Thin data late in the season.** From July to September 2026 the data holds only Cloud9's own matches, so most opponents of those weeks are old (section 4).
* **A large patch** is not handled in a special way. Old games of the league fade: after 15, 30 or 45 days, whatever fits a kind of line best, they count about a
  third.
* **No wards, no vision, no voice.** A team knows more than the data.
* **Nobody has measured** how much time a coach saves with this, or whether a team that prepares this way wins more.
