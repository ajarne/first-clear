# First Clear

**[Open the practice league](https://ajarne.github.io/first-clear/)** · [JetBrains workflow](AI_SHOWCASE.md)

**Which ten lines on a League of Legends scouting sheet deserve the team's practice time?**

First Clear helps an assistant coach go from a tendency on tape to a drill for tomorrow. Turn the ring to see which
habits are likely to carry over. Pick a ban from the sheet, test what it takes away, and bring two possible lineups
to the team meeting.

In a replay of 100<!--=seasons.2026.all.series--> LCS and LEC series from 2026, the ten lines First Clear ranked highest
were followed by an average shift of **12.0<!--=seasons.2026.budget.all.10.kept.mean:.1pt--> percentage points** from
the league rate in the predicted direction. The ten most striking lines on the usual sheet delivered
8.4<!--=seasons.2026.budget.all.10.sheet.mean:.1pt--> points. That difference measures how well the shortlist found
distinctive habits. Whether teams save time or win more with it remains untested.

[Try a draft](#try-a-draft) · [See the results](#how-the-forecasts-held-up) · [Read the method](METHOD.md) · [WebStorm and AI workflow](AI_SHOWCASE.md)

![Turn the focus ring from last 20 games to next game to see which lines stay sharp](docs/images/ring.gif)

## Try a draft

From the repository root, start the local server with Node.js 22 or later. No account, packages, build or match files are needed.

```sh
cd web
node serve.js 8000
```

Open [Paper Kites against Night Ferry](http://127.0.0.1:8000/#/draft/sh250) and select **Rehearse bans**.
The public demo uses invented teams, players and matches. The aggregate results on **Record** come from the competition data.

1. **Find the exposed pick.** In game one, Marzipan has played Zilean much more than Ahri. If Night Ferry take Zilean,
   can Marzipan play Ahri?
2. **Change a ban.** Set the first amber menu to **Ahri**. Cassiopeia becomes the backup. Choose another player's
   **Take away** button to test a different loss. Both lineups respect earlier Fearless picks and use distinct champions.
3. **See how the exercise changes.** Choose **Print this drill** for a one-page meeting card. Then scroll back up,
   select **Show what they did**, and return to the drill to **Use actual bans**. Choose **Game 2** to see how
   the first game's picks thin both pools.

![Marzipan switches to Ahri if Night Ferry take Zilean in the made-up league](docs/images/gallery-fc.jpg)

The drill starts with three opening bans from a five-name shortlist. It searches for an assignment covering as many
players as possible, then favours champions those players have used most. The coach still has to evaluate synergy,
the patch, the matchup and what happened in scrims. [How the assignment works](METHOD.md#rehearsing-a-draft)

### What if they ban our fifth guess?

Open [Paper Kites against Saltworks](http://127.0.0.1:8000/#/draft/sh160) and choose **Rehearse bans**.
The three most likely bans point to a mid-lane drill. If Saltworks take Zilean, can Marzipan play Cassiopeia?

Select **Test all 10 trios**. Every trio that bans Zilean, fifth on the shortlist, shifts the question to jungle.
**If Saltworks take Kindred, can Oatcake play Rek'Sai?** All six of those trios leave five roles covered with
27 past picks between them, down from 30 in the original backup. Open **Compare trios and load a drill** to
choose any row and print its plan. Six of ten counts scenarios. It says nothing about the odds of a Zilean ban.

![Six Zilean bans put Kindred at risk. Four other trios put Zilean at risk.](docs/images/trios.jpg)

**Which picks should we review in practice?** Open this section below the cards while the ten-trio test is active.
For each trio plus any one loss, all five players can still have champions they have used at least four times each.
Require five games per pick and the plan breaks. When Zilean is banned, Marzipan has no qualifying champion.
Review Marzipan's Lux and Cassiopeia and Thimble's Morgana before deciding whether to make exceptions.
The [pool-depth check](METHOD.md#how-deep-are-the-player-pools) finds the smallest set of extra options needed.
Only the coach can judge readiness.

## What else to try

* **[Sheet](http://127.0.0.1:8000/#/sheet/sh250)** — Turn the ring with the arrow keys or drag it. Open a
  line about an opening ban to compare the team's past rate with the league rate and the forecast. Follow its rehearsal link
  to load that ban into the drill. **Show what happened** reveals the series, misses included.
* **[Your sheet](http://127.0.0.1:8000/#/yours)** — Choose **Use an example** or paste counts from a spreadsheet.
  Check how each line was interpreted and correct it if necessary. Pasted text stays in the browser. A line without
  a tested category gets no forecast.
* **[Map](http://127.0.0.1:8000/#/map/sh250)** — Switch between a topside and a botside start. Look for the windows
  when the opposing jungler is most likely to be on one half of the map. Reveal their actual path for comparison.
* **[Record](http://127.0.0.1:8000/#/record)** — Compare forecasts with the next series. Inspect how each type
  of line performed and which ideas failed.

![First Clear identifies the claims in a pasted scouting sheet](docs/images/yours.jpg)

![The map shows how the expected half of the jungler changes over the first minutes](docs/images/map.jpg)

## How the forecasts held up

The pipeline reconstructs a sheet for each team from games on earlier days. It scores each line in every game of the
next series where that event could happen. A percentage point means a difference in event frequency. The
[method](METHOD.md) covers the test design, comparisons and limits. [The record](web/record.json) supplies the figures below.

| Question in the 2026 replay | Comparison | First Clear |
| --- | --- | --- |
| How far from the league rate did the ten selected habits land in the predicted direction? | 8.4<!--=seasons.2026.budget.all.10.sheet.mean:.1pt--> points for the ten biggest raw differences | 12.0<!--=seasons.2026.budget.all.10.kept.mean:.1pt--> points |
| Of three opening bans in the LCS, how many appeared on a list of five? | 1.21<!--=bans.2026.caught.LCS.last20.mean:.2f--> using the last 20 games | 1.75<!--=bans.2026.caught.LCS.ours.mean:.2f--> |
| How often was the forecast half of the map correct between 2:00 and 10:00? | 63%<!--=start.2026.clock.mean:%--> using the clock alone | 71%<!--=start.2026.known.mean:%--> with the first camp known |
| How far off were the standout lines on average? | 28.6<!--=rule_of_thumb.2026.miss.stands_out.sheet:.1pt--> points on the raw sheet, 26.0<!--=rule_of_thumb.2026.miss.stands_out.rule:.1pt--> with a simple rule | 25.6<!--=rule_of_thumb.2026.miss.stands_out.first_clear:.1pt--> points |

**What matters most is selection.** The ten-line gain was 3.6<!--=seasons.2026.budget.all.10.difference.mean:.1pt-->
points per line, with a 95% bootstrap interval of 1.3<!--=seasons.2026.budget.all.10.difference.range.0:.1pt--> to
5.8<!--=seasons.2026.budget.all.10.difference.range.1:.1pt--> points when sampling whole series.
For the size of an individual forecast, keeping a fifth of the difference from the league average came close.
The [2025 comparison and other baselines](METHOD.md#4-the-result) show where this result carries over.

**When to be cautious.** An opponent's newest known game can be more than a month old. The app warns about stale
records. A first-camp signal can help locate the jungler even when other jungle habits rarely persist. The feed
doesn't capture team communication or vision. Use the sheet in preparation. No part of the exercise depends on
using a device during the match.

**Limits of the replay.** Some design decisions were made after seeing 2026 results. Both seasons were examined
during development. These are historical replays with time-ordered input, and future seasons could behave differently.
[The method lists what changed after seeing the results.](METHOD.md#10-what-we-decided-after-seeing-2026)

## How it was built

The [Python pipeline](pipeline/firstclear) turns event feeds into pre-match sheets, scores them against later games
and writes the static files the browser needs. The [web app](web) runs as JavaScript modules without a runtime framework.
The [synthetic league](pipeline/firstclear/league.py) provides a reproducible season with known behaviours for testing.

**JetBrains WebStorm 2026.3.2** inspected the browser source using its command-line inspection engine. Its reports
guided changes to the draft and map reveal controls, initial page loading, chart arithmetic and the type declarations
of shared controls. A [repeatable check](docs/webstorm/README.md) verifies the three selected inspection rules.
[The workflow story](AI_SHOWCASE.md) includes an intermediate change that made one report worse and the fix that followed.

## Run the checks

Use Python 3.11 or later in a virtual environment and Node.js 22 or later. Start at the repository root.

```sh
python3 -m pip install -e './pipeline[dev]'
(cd pipeline && ruff check . && ruff format --check . && pytest)
cd web
npm ci
npm run check
npm run lineups
npx playwright install chromium
npm run e2e
```

The [forecast tests](pipeline/tests/test_forecast.py) change later matches and check earlier forecasts for leaks.
The [draft tests](web/tests/unit/rehearsal.test.js) compare assignments with exhaustive search and check the legality
of backup lineups in every played draft of the synthetic season. Browser tests cover keyboard, phone layouts, print,
offline use, both colour themes and [private access](web/tests/e2e/sealed.spec.js).

## Build a site

After installing the pipeline, run `firstclear site` to collect the public demo in `.site`.
`firstclear check` reads the stored results. `firstclear league` regenerates the invented season.

Participants with authorised access can set `STL_DATA_DIR` to their GRID starter repository and run `firstclear all`
to rebuild the real sheets for Cloud9. Set `FIRSTCLEAR_TEAM` before `firstclear export` to prepare another eligible team.
`firstclear site --for-the-judges` writes an encrypted judge build in `.site-for-judges`. Keep the separate
`.judge-link.txt` private. Read [DATA.md](DATA.md) before working with licensed files.

[MIT licence](LICENSE). First Clear is an independent hackathon project and has no affiliation with or endorsement
from Cloud9, GRID, JetBrains or Riot Games.

## Could another lineup cover more roles?

In WebStorm, open the repository root and run **Web → Verify draft lineups** with Node 22 or later.
The [shared configuration](.run/Verify%20draft%20lineups.run.xml) runs `npm run lineups` in `web`.
The equivalent terminal command from the root is `node tools/check-lineups.mjs --verify`. No dependencies or match data are needed.
The check creates 10,000 small player pools from a fixed seed, including overlaps and players with no remaining champions.
It tries every legal assignment, including unfilled roles. First it maximizes coverage, then total games on the selected champions.
It also exhausts eligible ban subsets to check **Most games removed**. The production solver uses a different search procedure.

All 30,135 proposed lineups matched the best objective across 3,227,097 alternatives. In 5,385 backup plans,
denying one champion changed more than one role.

For **Test all 10 trios**, 6,496 pools had at least three eligible bans. A separate check tried 33,694 trios,
including 79,416 possible single denials and 1,264,988 further legal assignments. Every trio's worst backup score
agreed with exhaustive search. See the [recorded totals](docs/lineups.json) and the
[exhaustive check](tools/check-lineups.mjs). These tests establish what the solver optimizes.
A coach still needs to judge composition, patch and player readiness.
