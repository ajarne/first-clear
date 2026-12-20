# Grade my sheet

## The job

A coach pastes a sheet before the match and learns which lines to plan on. After the match nobody looks back. Let the page "Your sheet" show what happened to
the pasted lines, the same way the page "Sheet" does for its own.

Everything that is needed is already loaded. `web/js/pages/yours.js` gets the match that was open last as `series`. Every line of
`series.sheets[1]` has an `id` such as `ban1:Vi`. If the match was played, lines that stand out or are kept also have `results` with one character per game: `1`, `0`, or
`-` where the line could not happen. A pasted line knows its kind and champion (`as`, `champion` in `web/js/model/yours.js`).

## What it should do

* A button "Show what happened against Night Ferry" next to "Copy as columns". It is there only if the match that was open last has been played and at least one pasted line has
  the same `id` as a line of that match with `results`.
* Pressed, every such line shows one mark per game, as on the page "Sheet" (`results` of an item in `web/js/ui/lines.js`). Lines without a counterpart stay empty.
* A line that is read the other way round (`as` starts with `!`) shows the opposite marks. `-` stays `-`.
* One sentence sums it up: how far the lines in focus and the others landed from the league, what was expected and what was claimed. `seriesScore` in
  `web/js/model/words.js` does this for the page "Sheet". Say that one match is a small sample.
* "Copy as columns" gets a column "Happened", for example `2 of 3`, when the marks are shown.

## What to leave alone

* No new numbers from the pipeline, nothing under `pipeline/`.
* Nothing is sent or stored beyond what the page stores now.

## Done when

* Unit tests in `web/tests/unit` cover the matching, the opposite lines and a line without a counterpart.
* A test in `web/tests/e2e` pastes three lines on the made-up league, presses the button and reads the marks with the keyboard only.
* `npm run check` and `npm run e2e` pass. The last one includes axe in both colour themes.
* The page still fits on a phone.
