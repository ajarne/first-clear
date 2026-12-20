# Beat the sheet

Give this brief to two or more agents at the same time, each in its own worktree. They do not see each other. The score decides.

## The job

First Clear forecasts how often a line of a scouting sheet will happen in the next game (`pipeline/firstclear/engine.py` and `opponent.py`), and which
champions a player will pick (`picks.py`). Make one of these forecasts better.

```sh
cd pipeline
firstclear trial        # about two minutes: your log-loss against the version that was kept
```

Lower is better. `trial` learns on matches before May 2025 and scores on May to July 2025.

## Rules

1. Change `engine.py`, `opponent.py`, `picks.py` or `history.py`. Do not touch `trial.py`, `record.py`, the tests or the data.
2. Do not run `firstclear record`. It is the exam, and it is taken once, by the winner.
3. A forecast may use nothing that was not known on the morning of the match. `pytest tests/test_forecast.py` checks it.
4. It stays explainable. METHOD.md has to be able to say in three sentences what you did.
5. At most ten ideas. Write down every one of them with its score, also those that failed.

## Where there may be something left

* Lines about the jungler promise more than they keep. Are the facts too noisy, or does the five around the jungler matter?
* A patch changes the league rate at once, but the forecast follows over weeks. The patch of every game is in the table `games`.
* The other team adds nothing to habits that only concern one side (`matchup.py`). That is the average. Is it true for every one of these lines?
* A rule of thumb, "believe a fifth of it", is nearly as good for the number (`rule_of_thumb` in `record.py`). What does it get right that we do not?

## Done when

* `firstclear trial` is at least 0.3% lower on one group of lines and not higher on any other, or ten ideas are used up.
* `ruff check .` and `pytest` pass. If you changed `picks.py`, `web/js/model/picks.js` says the same (`pytest tests/test_contract.py --write-contract`, `npm test`).
* You have written a table: idea, why it might work, score, kept or dropped.

## Afterwards (a person does this)

Compare the diffs. Keep the winner with `firstclear trial --keep`, run `firstclear record`, `firstclear check`, `firstclear export` and `firstclear docs`, and read what the
exam says. If the gain does not show up there, drop it and say so in METHOD.md under "What did not work".
