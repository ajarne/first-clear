# Data

## What First Clear reads

The official GRID telemetry of the hackathon, from the repository `cloud9esports/stl-hackathon-2026-grid-starter`: the event feeds of the
League of Legends series of 2025 (LCK, LEC, LTA) and 2026 (LCS, LEC). VALORANT files are not used. From the feeds come picks and bans,
positions, gold, kills, objectives, towers and purchases. There is no outside data.

## What the licence says

The licence of the data is in the starter repository (`LICENSE.md`). In short, and this is our reading of it, not legal advice:

* The data may be used to build and demonstrate a project for the hackathon, until the hackathon ends (section 2 and 6).
* Neither the data nor a derivative of it may be made available to others, for example in a repository or on a website (section 3a).
* A project and its results may be shown to the judges and organisers, with the small excerpts that a submission needs (section 4b).

## What is not in this repository, and never may be

This repository excludes raw feeds, match tables and real sheets. The ignore rules and the CI filename check guard against common accidental additions.

| Where | What | Size |
| --- | --- | --- |
| `STL_DATA_DIR` | your clone of the starter repository, read only | 1.4 GB |
| `FIRSTCLEAR_CACHE` (default `.cache/`) | tables extracted from the feeds | 0.3 GB |
| `web/data/` | the real sheets for the browser | 2.6 MB |

## Two versions of the site

| | Command | Who may see it |
| --- | --- | --- |
| Made-up league | `firstclear site` | Everyone. The demo uses invented matches, the aggregate record and the map described below |
| Real sheets | `firstclear site --for-the-judges` | Judges and organisers only. Use private hosting, and take it down when the hackathon is over |

### How the judge build works

The build needs Node.js 22 or newer. `web/seal.js` collects only the series listed in the index and their map tables.
It compresses them together and uses Node's AES-256-GCM implementation to write `sheets.fc` with a fresh random nonce.
The key is generated locally and saved as a URL fragment in `.judge-link.txt` at the repository root. Rebuilding with
that file in place preserves the link. Treat it as a password. Keep the file out of Git, logs, screenshots and the host.

1. Host the contents of `.site-for-judges` on a private HTTPS site without third-party scripts or analytics. Give the
   judges free access through the host's access controls. Use the separate public `.site` build for everyone else.
2. Append the complete fragment in the local file to the clean judge site URL, including its initial hash. Share the
   resulting link only through private testing instructions. Verify that a clean URL shows the made-up league and the
   complete link displays **Judges’ view**.
3. The app removes the fragment from the address, uses Web Crypto to open the book in memory and loads its map from that
   same book. A failed unlock shows an error. **Close private sheets** or reload to return to the made-up league.
   Reopen the private link to unlock the book again.
4. For a replacement link, move the local fragment file to a protected location, rebuild, replace the hosted files and
   update private instructions. Previously downloaded files can still be opened with the old link. Remove all private
   copies, including the fragment and exports, when the hackathon ends.

The private book holds as little as the pages need.

* For every line of a sheet a count, the league rate and the forecast. Only for lines that stand out or are kept also a string of yes and no, one for each game.
* Picks and bans of our team's matches, which were on the broadcast.
* Tables of chances for the jungler: how often junglers of a side are at 29 places, every 15 seconds.
* The usual first camps of the two junglers, with the number of games.
* For our team's own matches, at which of the 29 places each jungler was every 15 seconds of the first ten minutes.

The book omits raw coordinates. The map uses coarse areas for the first ten minutes.

## What is in this repository

* `web/record.json`: totals over all matches, the numbers on the Record page and the average rates of the LCS for pasted lines. No match, team or player can be
  read from it.
* `web/img/rift.png`: the map. It is a sum of the positions of all players in 1,738<!--=data.games:,--> games, about twenty million of them. It
  contains no artwork by Riot Games.
* `web/league/`: a made-up league, written by `pipeline/firstclear/league.py`. Teams, players and results are invented. The names of
  champions are real, who plays what is not.
* `pipeline/trial.json`: four average scores on matches of 2025.

The pictures in this repository show the made-up league.

## Other people's work

| | Licence |
| --- | --- |
| [Barlow](https://tribby.com/barlow/) by Jeremy Tribby, the typeface | SIL Open Font License 1.1, see `web/fonts/OFL.txt` |
| NumPy, SciPy, Polars, PyArrow, orjson, zstandard, Pillow | BSD, MIT, Apache 2.0 or HPND |
| For checking only: TypeScript, ESLint, Prettier, Playwright, axe-core, pytest, Ruff | Apache 2.0, MIT, MPL 2.0 |

The browser loads no library at all.

First Clear is not affiliated with or endorsed by Cloud9, GRID, JetBrains or Riot Games. League of Legends is a trademark of Riot Games, Inc.
