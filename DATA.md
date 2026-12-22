# Data

## What First Clear reads

The official GRID telemetry of the hackathon, from the repository `cloud9esports/stl-hackathon-2026-grid-starter`: the event feeds of the
League of Legends series of 2025 (LCK, LEC, LTA) and 2026 (LCS, LEC). VALORANT files are not used. From the feeds come picks and bans,
positions, gold, kills, objectives, towers and purchases. There is no outside data.

## What may be shown

The licence of the data is in the starter repository (`LICENSE.md`). In short, and this is our reading of it, not legal advice: the data may
be used to build and show a project for the hackathon, and GRID's own files may not be passed on.

What that means for a public demo was asked on the hackathon's forum, and the organisers answered in writing in December 2026:

* Derived statistics are a permitted use, and a hosted demo that shows them works ([topic 45930](https://cloud9.devpost.com/forum_topics/45930)).
* Draft records and data points may be shown in any form, there is no maximum number
  ([topic 46045](https://cloud9.devpost.com/forum_topics/46045)).
* Demo, repository and video may be open to everybody, team names included ([topic 46150](https://cloud9.devpost.com/forum_topics/46150)).
* GRID's own files, and anything from which they could be put together again, stay out of a repository.

So the [public app](https://ajarne.github.io/first-clear/) shows Cloud9's real matches. This repository holds the code, the totals and a made-up league.

| Where | What | Who may see it |
| --- | --- | --- |
| `STL_DATA_DIR` | your clone of the starter repository, read only, 1.4 GB | whoever has access to it |
| `FIRSTCLEAR_CACHE` (default `.cache/`) | tables extracted from the feeds, 0.3 GB | nobody else |
| `web/data/`, and `.site/data/` for the web host | the sheets of the real matches, 3 MB | shown in the demo, not committed to `main` |

`.gitignore` and a [check in CI](.github/workflows/ci.yml) keep the first two and `web/data/` out of the history.

## What the public sheets hold

As little as the pages need, and nothing from which a feed could be put together again.

* For every line of a sheet a count, the league rate and the forecast. Only for lines that stand out or are kept also a string of yes and no, one for each game.
* Picks and bans of our team's matches, which were on the broadcast, and tables of how readily roles and champions go at each point of a draft.
* Tables of chances for the jungler: how often junglers of a side are at 29 places, every 15 seconds.
* The usual first camps of the two junglers, with the number of games.
* For our team's own matches, at which of the 29 places each jungler was every 15 seconds of the first ten minutes. No coordinates.

## What is in this repository

* `web/record.json`: totals over all matches, the numbers on the Record page and the average rates of the LCS for pasted lines. No match, team or player can be
  read from it.
* `web/img/rift.png`: the map. It is a sum of the positions of all players in 1,738<!--=data.games:,--> games, about twenty million of them. It
  contains no artwork by Riot Games.
* `web/league/`: a made-up league, written by `pipeline/firstclear/league.py`. Teams, players and results are invented. The names of
  champions are real, who plays what is not.
* `pipeline/trial.json`: four average scores on matches of 2025.

The pictures of the app in `docs/images` show real matches, as in the demo.

## Other people's work

| | Licence |
| --- | --- |
| [Barlow](https://tribby.com/barlow/) by Jeremy Tribby, the typeface | SIL Open Font License 1.1, see `web/fonts/OFL.txt` |
| Pictures of champions, loaded from Riot's [Data Dragon](https://developer.riotgames.com/docs/lol#data-dragon) while the app runs, not stored here | Riot Games, under its policy for fan projects |
| NumPy, SciPy, Polars, PyArrow, orjson, zstandard, Pillow | BSD, MIT, Apache 2.0 or HPND |
| For checking only: TypeScript, ESLint, Prettier, Playwright, axe-core, pytest, Ruff | Apache 2.0, MIT, MPL 2.0 |

The browser loads no library at all.

First Clear is not affiliated with or endorsed by Cloud9, GRID, JetBrains or Riot Games. Riot Games and its properties are trademarks or registered
trademarks of Riot Games, Inc.
