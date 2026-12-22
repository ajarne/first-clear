# First Clear

**[Open the app](https://ajarne.github.io/first-clear/)** · [How the forecasts held up](#how-the-forecasts-held-up) · [Method](METHOD.md) · [How it was built with JetBrains tools and AI](AI_SHOWCASE.md)

**“LYON’s likeliest opening bans: Olaf, Cassiopeia and Vi. Have Tactical ready on Kalista.”**

That is the first thing First Clear tells a Cloud9 coach about the next League of Legends opponent. It turns the official
match data of a season into a plan for one match: what they ban and pick, which of our picks cannot wait, where their
jungler is, and what on the usual scouting sheet is only luck. Every number was tested on matches it had not seen.

![The plan for LYON: five faces with the chance of an opening ban, the jungler's swing between the halves of the map, likely picks, and what not to plan on](docs/images/plan.jpg)

## Try it in two minutes

1. **[Plan](https://ajarne.github.io/first-clear/#/plan)** is the page for the meeting. Press **Show what happened** and it says
   which of the five expected bans came. The menu at the top holds every Cloud9 match of the 2026 LCS season as it looked
   the day before, and the next meeting with every team.
2. **[Draft](https://ajarne.github.io/first-clear/#/draft)** is a draft board for a whole Fearless series. Press **Draft against
   LYON**: you draft for Cloud9, the forecast drafts for LYON. On your turn it answers the question of every draft, *can it
   wait?*, with the chance that a champion is gone before you pick again. The five games stand side by side, and every pick
   leaves the pools of both teams. Before game five you see who has run dry
   ([a series after four games](https://ajarne.github.io/first-clear/#/draft/s3000378?game=4&draft=HkKAKDqqyCitDGIk2qFlRYXVKBG0MSHEJh0ghAKKo6KMkMrHpIxGESahANMRnENEy3RAoNIAKDqqyCkM0MQL2wyPKsohGawLJreQprsExAKKo6KMkMXLBbQmkzbRJFIIsBAjcyBEwUYAABM)). Keep up to three versions, send one as a link, or print the series on one page.
3. **[Sheet](https://ajarne.github.io/first-clear/#/sheet)** is the usual scouting sheet with a focus ring. Turn it from *last 20
   games* to *next game* and watch luck go out of focus.
4. **[Map](https://ajarne.github.io/first-clear/#/map)** says when the enemy jungler is on which half, once the first camp was seen.
   Prepare for the clock, not for the name: what stood out about a jungler on a normal sheet in 2026 was
   21<!--=seasons.2026.areas.Jungle.sheet.claimed:pt--> points away from the league, and 5<!--=seasons.2026.areas.Jungle.sheet.delivered:pt--> in the next match.
5. **[Your sheet](https://ajarne.github.io/first-clear/#/yours)** checks lines you paste from your own spreadsheet. They stay in
   the browser.

![The draft board during a pick: two teams, five seats each, and under it the champions of every Cloud9 player with the chance that LYON take them first](docs/images/board.jpg)

![After game four of a series: the picks of all games in one bar, and under it what each player of both teams has left](docs/images/series.jpg)

![Turning the ring from the last 20 games to the next game](docs/images/ring.gif)

## How the forecasts held up

For every match of 2026 the pipeline writes the forecast from earlier days only and compares it with what happened.
[Record](https://ajarne.github.io/first-clear/#/record) shows all of it, also what did not work.

| Question | A usual way to answer it | First Clear |
| --- | --- | --- |
| Which of the three opening bans are on a list of five names? (LCS) | 1.21<!--=bans.2026.caught.LCS.last20.mean:.2f--> with the most banned of the last 20 games | **1.75<!--=bans.2026.caught.LCS.ours.mean:.2f-->** |
| Is the next pick one of five names? | 34%<!--=moves.2026.all.next.lately.mean:%--> with the most picked champions of these weeks | **55%<!--=moves.2026.all.next.ours.mean:%-->** of 2,720<!--=moves.2026.all.next.moves:,--> picks |
| Is one of the last four bans one of five names? | 29%<!--=moves.2026.all.second_bans.lately.mean:%--> with the most banned ones | **44%<!--=moves.2026.all.second_bans.ours.mean:%-->** |
| Is a champion gone before we pick again? | | where it said 2%<!--=moves.2026.all.wait.bands.0.said:%--> / 9%<!--=moves.2026.all.wait.bands.1.said:%--> / 20%<!--=moves.2026.all.wait.bands.2.said:%--> / 38%<!--=moves.2026.all.wait.bands.3.said:%-->, it was **2%<!--=moves.2026.all.wait.bands.0.came:%--> / 10%<!--=moves.2026.all.wait.bands.1.came:%--> / 21%<!--=moves.2026.all.wait.bands.2.came:%--> / 32%<!--=moves.2026.all.wait.bands.3.came:%-->** |
| On which half of the map is the jungler, from 2:00 to 10:00? | 63%<!--=start.2026.clock.mean:%--> right from the clock alone | **71%<!--=start.2026.known.mean:%-->** once the first camp was seen |
| Who wins the series? | 50%<!--by hand--> with a coin | **67%<!--=strength.2026.all.won:%-->** of the favourites won, and were given 64%<!--=strength.2026.all.said:%--> |
| Ten lines for the team: how far from the league are they in the next match? | 8.4<!--=seasons.2026.budget.all.10.sheet.mean:.1pt--> points with the ten most striking ones | **12.0<!--=seasons.2026.budget.all.10.kept.mean:.1pt-->** points |

**The finding behind the ring.** A line that stands out on a normal sheet is on average
22<!--=seasons.2026.all.sheet.claimed:pt--> points away from the league. In the next match the same team is
5<!--=seasons.2026.all.sheet.delivered:pt--> points away. Three quarters of what a coach reads there is luck and old news. First
Clear says beforehand which lines will last: it expects 9<!--=seasons.2026.all.kept.claimed:pt--> points from the lines it keeps,
and they deliver 9<!--=seasons.2026.all.kept.delivered:pt-->.

**What to be careful about.** Champions change with every patch, and three opening bans leave room for surprises: on average one
of them is not on the list. A forecast says what is likely, the coach decides what is good. The numbers of 2026 were seen while
the method was built, [METHOD.md](METHOD.md#12-what-we-decided-after-seeing-2026) lists every decision that was made after that.
Whether a team that prepares with First Clear wins more is not tested.

## Run it

The app is plain JavaScript without a build step. With Node.js 22 or later:

```sh
cd web
node serve.js 8000      # http://localhost:8000
```

A fresh clone shows a made-up practice league, because GRID's match data may not be put into a repository. With access to the
hackathon data, build the real sheets for Cloud9 or any other team:

```sh
python3 -m pip install -e './pipeline[dev]'
export STL_DATA_DIR=/path/to/stl-hackathon-2026-grid-starter
firstclear all                                           # about eight minutes
FIRSTCLEAR_TEAM="Team Liquid" firstclear export          # the same for another team
firstclear site                                          # everything a web host needs, in .site/
```

## How it is built

```mermaid
flowchart LR
  feed["GRID event feeds<br/>745 series"] --> extract --> tables[("games, drafts,<br/>positions every second")]
  tables --> habits["habits<br/>72 kinds of line"] --> engine["forecast<br/>how much to believe"]
  tables --> moves["moves<br/>next pick, late bans, can it wait"]
  tables --> jungler["jungler<br/>29 places, every 15 s"]
  engine --> opponent["opponent<br/>who bans what against whom"]
  opponent --> record["record<br/>scored on later matches"]
  moves --> record
  jungler --> record
  opponent --> export["export<br/>one file per match"]
  moves --> export
  jungler --> export
  export --> app["web app<br/>no server, works offline"]
  record --> app
```

| | |
| --- | --- |
| [`pipeline/`](pipeline/firstclear) | Python: reads the feeds, writes every forecast as of the day before, scores it |
| [`web/`](web) | the app: JavaScript modules with types in comments, no framework, no dependency in the browser |
| [`METHOD.md`](METHOD.md) | how every number is made, what did not work, what we do not know |
| [`AI_SHOWCASE.md`](AI_SHOWCASE.md) | how JetBrains tools and coding agents built this, with the reports |
| [`DATA.md`](DATA.md) | what is read, what is never published, whose work is used |

Some formulas run twice, in Python where they are scored and in the browser where they are used. A
[contract test](pipeline/tests/test_contract.py) makes both give the same answers. Numbers in these documents carry a hidden
source, and [a test](pipeline/tests/test_docs.py) fails when one is out of date.

## Checks

```sh
(cd pipeline && ruff check . && pytest)
cd web && npm ci && npm run check && npx playwright install chromium && npm run e2e
```

The pipeline tests change the future and fail if an earlier forecast moves. The browser tests play whole drafts, use every page
with the keyboard, on a phone, offline and in both colour themes, and run an accessibility checker on each. In WebStorm all of
them are [run configurations](.run).

[MIT licence](LICENSE). First Clear is an independent hackathon project. Cloud9, GRID, JetBrains and Riot Games do not endorse it.
Champion pictures are loaded from Riot’s Data Dragon. Riot Games and its properties are trademarks or registered trademarks of
Riot Games, Inc.
