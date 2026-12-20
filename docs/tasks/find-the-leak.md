# Find the leak

## The job

README.md and METHOD.md claim that every sheet was written with what was known the day before its match. Try to prove that wrong. You win if you find a way in which
anything from the match or from later gets into a sheet, or a comparison that is easier on First Clear than on the spreadsheet.

Start from the claims and not from the code: take one number, recompute it with a script of your own straight from the tables in `FIRSTCLEAR_CACHE`, and only
then read how `pipeline/firstclear/record.py` does it.

## Places where it has happened before

* A threshold was once the median of the whole season, the future included.
* The role of a champion was once the role it had over two seasons.
* The sheet's number once mixed both sides of the map while the league rate it was compared with did not. That was not a leak, but it helped us.

## Places nobody has looked at closely

* League rates weigh games of the own league three times. Who chose three, and on which matches?
* The part of a miss that is called luck (`misses` in `record.py`) is worked out as if First Clear knew every chance. How much too large is it?
* `kinds_in_short` counts the kinds in which First Clear beats the league. How many would that be if the results were shuffled between teams?
* Bootstrap ranges draw whole series. Are sheets of the same team in neighbouring weeks independent?

## Done when

* For at least three claims there is your own number next to ours, with the script in a temporary folder and not in the repository.
* Every leak has a size: how much does the published number change without it?
* Nothing in the repository has changed. Fixes are a separate task.
