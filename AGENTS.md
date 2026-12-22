# Working on First Clear

Guidance for contributors and coding agents. Update this file when the workflow changes.

## What this is

A League of Legends scouting sheet that was checked against the next match. `pipeline/` (Python) writes every sheet as it looked the day
before, and grades it. `web/` (plain JavaScript modules, no build step) shows it. Nothing runs on a server.

## Hard rules

1. **Never commit match data.** Not the feeds, not tables made from them, not `web/data`. Tests use the made-up league. What the public demo may show, and
   the organisers' answers about it, are in DATA.md.
2. **No number without a check.** Whatever the app or a document claims is computed by `pipeline/firstclear/record.py` on matches the forecast
   has not seen. After a change to a model run `firstclear record`, `firstclear check` and `firstclear docs`. The last one rewrites the numbers
   that carry a source comment such as `22<!--=seasons.2026.all.sheet.claimed:pt-->`. Never type such a number by hand, a test compares them,
   and so does our plugin [Receipts for Numbers](https://github.com/ajarne/headwind/tree/main/jetbrains) in a JetBrains IDE. A number that is a plain word gets
   `<!--by hand-->`.
3. **No look-ahead.** A sheet uses matches from earlier days only, and all games of a series have the day of the first one.
   `tests/test_forecast.py` changes the future and fails if a forecast moves.
4. **Try ideas on `firstclear trial`, not on the record.** The record is the exam. Whoever looks at it after every change fits the exam.
5. **Four formulas exist twice** and must agree: pasted lines (`paste.py`, `shrink.js`), picks (`picks.py`, `picks.js`), the draft move by move (`moves.py`,
   `moves.js`), the jungler (`jungler.py`, `jungler.js`). After a change run `pytest tests/test_contract.py --write-contract` and `npm test`.
6. **Never invent certainty.** A line gets a number only if its kind has a graded record. No win rates of champions or players: they do not come back. An idea
   has to beat the rule of thumb in `record.py`, not only the raw sheet.
7. **It is a tool for the day before.** No text may assume that somebody uses a screen or a printed page during a match.

## Commands

| | |
| --- | --- |
| App | `cd web && npm start` (needs nothing installed, falls back to the made-up league) |
| Everything, web | `cd web && npm ci && npm run check && npm run e2e` |
| Everything, pipeline | `cd pipeline && pip install -e '.[dev]' && ruff check . && ruff format --check . && pytest` |
| Made-up league | `firstclear league` (writes `web/league`, half a minute) |
| Is an idea better? | `firstclear trial` (two minutes, matches of 2025; `--keep` makes it the version to beat) |
| Real sheets | `STL_DATA_DIR=... firstclear all` (needs the hackathon data, about eight minutes) |
| The sheets of another team | `FIRSTCLEAR_TEAM="Karmine Corp" firstclear export` (after `firstclear all`) |
| Numbers in the documents | `firstclear docs` |
| A folder for a web host | `firstclear site` (with the real matches if they were built here), `firstclear site --practice` (without) |

Shared development configurations are in `.run/`. For the WebStorm command-line inspection, see [the inspection notes](docs/webstorm/README.md).

## Where things are

| | |
| --- | --- |
| `extract.py` | feeds to tables, the only module that knows GRID's event format |
| `tables.py`, `rift.py` | games in order, positions once a second; the map in words |
| `habits.py`, `history.py` | the 72 kinds of line, and what was known about them on a given day |
| `engine.py`, `opponent.py`, `matchup.py` | the forecast: how much to believe, whom they play, and where that matters |
| `picks.py`, `moves.py` | what a player picks; the next pick, the late bans, and what is gone before our next turn |
| `paste.py`, `jungler.py`, `strength.py` | lines a coach brings along, where the jungler is, who wins the series |
| `sheets.py` | one sheet, and what happened to it |
| `record.py`, `drafting.py`, `dropped.py`, `scores.py` | the score of everything, also of ideas that did not hold |
| `export.py`, `site.py`, `docs.py`, `league.py`, `trial.py`, `picture.py` | files for the browser, the folder for a web host, numbers in the documents, the made-up league, quick score, the map |
| `web/js/model/` | reading a pasted sheet, the four formulas, the state of a draft, what is left of a pool, the sentences. No DOM, unit tested |
| `web/js/model/board.js`, `web/js/ui/board.js` | The draft board: twenty turns, the forecast plays one side |
| `web/js/model/series.js`, `web/js/ui/gamebar.js`, `web/js/ui/paper.js` | All games of a Fearless series: what follows from what, versions, the draft in a link, the page to print |
| `web/js/model/rehearsal.js`, `web/js/ui/rehearsal.js` | Distinct champion assignments and one-page rehearsal, using season counts only |
| `web/js/model/depth.js`, `web/js/ui/depth.js` | Optional per-player history check across all ban trios and single denials, with hypothetical practice options |
| `web/js/ui/` | the ring, the list it focuses, the evidence, charts, the Rift |
| `web/js/pages/` | one file per page, called by the router in `main.js` |
| `web/js/types.d.ts` | the files the pipeline writes, for the type checker |

## Conventions

* **Sharpness is evidence.** Blur means "do not plan on it" and nothing else. Amber is the other team, sky is ours. The pale part of a bar is what was
  claimed, the full part what is expected or was delivered.
* A distance from the league is in points. "League" is what an average team does now.
* Words: plain, short, nothing a coach would not say. Sentence case, no capitals for emphasis, no marketing.
* About players: "they", never a guess.
* Python: ruff, 120 columns, docstrings say why. JavaScript: types in comments, checked by `tsc`; prettier; no dependency in the browser.
* Everything works with the keyboard, on a phone and on a projector (sizes in rem, the root grows with the screen). `npm run e2e` runs axe on
  every page in both colour themes.
