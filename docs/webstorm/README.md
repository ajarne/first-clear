# WebStorm inspection evidence

JetBrains WebStorm 2026.3.2 for Apple silicon ran its command-line inspection engine against `web/js`. The table
links the original reports to the code that changed. The [final log excerpt](verified.txt) retains the build,
profile, relevant source files and result lines. Local machine paths and unrelated log lines have been omitted.

| Original report | What changed |
| --- | --- |
| [Comma expressions](CommaExpressionJS.xml) | [Draft](../../web/js/pages/draft.js) and [Map](../../web/js/pages/map.js) now update reveal state, accessibility attributes and visible results in explicit steps. |
| [Ignored promise](JSIgnoredPromiseFromCall.xml) | The [entry point](../../web/js/main.js) awaits the first route. |
| [Redundant arithmetic](PointlessArithmeticExpressionJS.xml) | The [draft chart](../../web/js/pages/draft.js) uses the unit directly for its top margin. |

The [counts across the three scans](counts.tsv) also include two JSDoc-related inspections that informed the
[shared helper changes](../../AI_SHOWCASE.md). Each count is the number of problem entries in that inspection's
XML report. Scans covered successive revisions of the web source. Counts measure reported diagnostics, and one
declaration can affect many callers.

## Reproduce the targeted check

From the repository root on macOS, with WebStorm installed at the standard Applications location, run

```sh
export WEBSTORM_INSPECT="/Applications/WebStorm.app/Contents/bin/inspect.sh"
sh docs/webstorm/inspect.sh
```

For another installation, set the variable to its `bin/inspect.sh` path. The [script](inspect.sh) uses the
[Playbook profile](../../.idea/inspectionProfiles/Playbook.xml), prints a fresh temporary report directory and
checks that the expected inspection names are present. It fails if any of the three targeted inspections reports
a problem. Other WebStorm diagnostics remain outside that pass condition.

## Reproduce the draft check

Open the repository root in WebStorm and select **Web → Verify draft lineups** with a Node 22 or later interpreter.
The [run configuration](../../.run/Verify%20draft%20lineups.run.xml) invokes `npm run lineups` in `web`.
It checks the app's assignments and rankings against an independent enumeration of legal choices and
compares the totals with [lineups.json](../lineups.json). A mismatch exits with an error.
This check runs separately from IDE inspections and uses only invented champion pools.

Run the [application tests](../../README.md#run-the-checks) separately for browser behaviour and the forecast logic.
