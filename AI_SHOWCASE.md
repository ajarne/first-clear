# How the WebStorm review changed First Clear

First Clear helps a coach decide which claims on a scouting sheet deserve another look. Its own code needed the
same treatment. A change to the shared controls passed TypeScript, lint and unit tests. The next WebStorm inspection
reported **445 function signature warnings**, up from **67**. One shared declaration accounted for many of them.

Claude Code built the prototype and the first end-to-end implementation. Codex reviewed the draft workflow, added
the rehearsal and private build, and used JetBrains WebStorm's command-line inspections to check the revision.
The agent work ran separately from WebStorm. The following examples show which decisions came from the IDE reports
and which came from tests of the product.

## The report that got worse

In the first inspection, WebStorm had trouble reading the parameters of several small functions used throughout
the app. Some JSDoc blocks put several parameters on the same line. A helper for building a button or a table accepted
a missing second argument, but that default wasn't explicit in its implementation.

Codex put each tag on its own line and gave optional arguments explicit defaults. That brought the number of
documentation mismatches from 102 to two. The next scan also made a second problem clear. WebStorm was reading
the annotation for a variable number of child elements as if each argument had to be an array. This made a plain
string such as a champion's name look invalid in call after call.

The fix was to describe the rest parameter directly in [the DOM helpers](web/js/dom.js) and in
[the evidence panel](web/js/ui/why.js).

```js
// Before
// @param {(Child | Child[])[]} children

// After
// @param {...(Child | Child[])} children
```

The [third inspection](docs/webstorm/counts.tsv) reported zero mismatches between comments and parameters and
six remaining function signature warnings. These included context objects whose imported types WebStorm read
differently from the TypeScript checker. The project still runs both checks.

## Three rules that are easy to repeat

WebStorm also flagged two reveal buttons that changed the page through a chain of comma expressions. On Draft,
showing a result affects whether the coach can load the actual bans. The handler now uses separate statements to
toggle its state, update the accessibility attribute and redraw. Editing earlier picks clears the reveal, so a coach
can't grade a hypothetical roster of available champions against the real game by mistake.

The initial route now awaits its asynchronous work. The draft chart uses the existing unit directly where the
inspection caught a multiplication by one. The [shared inspection profile](.idea/inspectionProfiles/Playbook.xml)
and [verification script](docs/webstorm/inspect.sh) turn these three findings into repeatable checks. The
[original reports and final result](docs/webstorm/README.md) show exactly what was inspected.

## The draft question that needed a different test

The first version asked what would be left if all five names on a forecast list were banned. The opposing team
has three opening bans. The new exercise asks **if they ban three champions and take
one of our picks, who needs a backup?**

There is a trap in assigning the most familiar champion to each player. A flex pick can be one player's favourite
and another's only recorded option. In a [three-player test case](web/tests/unit/rehearsal.test.js), taking Vi
forces the jungler onto Poppy and the top laner onto Gnar. A greedy assignment would leave one player without a pick.
The revised search keeps one best assignment for every subset of players and considers each champion once.
An exhaustive search over small shared pools checks its answer independently.

The same distinction matters for bans. In a second test, banning Annie takes away twenty past games.
Banning Vi takes away just one, but it leaves the jungler without a backup if Poppy goes. **Test all 10 trios**
tries every three-ban set from the shortlist and loads the one with the least cover after a further loss.
The [Verify draft lineups configuration](.run/Verify%20draft%20lineups.run.xml) lets a WebStorm user check
the ranking against exhaustive enumeration on [invented pools](README.md#could-another-lineup-cover-more-roles).

[Try the exercise](README.md#try-a-draft) in the synthetic league. The result is a question for the practice
room. A choice based on the number of past games carries no promise of winning. The original comparison found
a difference of +0.1<!--=dropped.comfort.strength_and_experience_equal.mean:+.1pt--> percentage points after
accounting for team strength and experience, with a 95% range from
−3.6<!--=dropped.comfort.strength_and_experience_equal.range.0:.1pt--> to
3.4<!--=dropped.comfort.strength_and_experience_equal.range.1:.1pt--> points.

## Two checks on the claims

**Change the future.** An earlier implementation had used a season-wide threshold and roles inferred from later
games. The [forecast tests](pipeline/tests/test_forecast.py) now alter data from the match day onward and require
the earlier forecast to stay put. The [method](METHOD.md#10-what-we-decided-after-seeing-2026) also discloses
which design choices were informed by seeing historical results.

**Give the simplest alternative a fair shot.** On standout lines in 2026, the raw count missed by
28.6<!--=rule_of_thumb.2026.miss.stands_out.sheet:.1pt--> points. Keeping a fifth of the difference from the league
rate cut that to 26.0<!--=rule_of_thumb.2026.miss.stands_out.rule:.1pt-->. First Clear missed by
25.6<!--=rule_of_thumb.2026.miss.stands_out.first_clear:.1pt-->. The small gap changed the pitch. The strongest
reason to use the app is the order in which it asks a coach to review the lines.

The [document tests](pipeline/tests/test_docs.py) compare annotated figures with the stored record. The
[contract tests](pipeline/tests/test_contract.py) make the browser and Python agree on shared calculations.
These checks run on the public repository without exposing licensed matches.

## An issue that only appeared on the second visit

The first private-build tests opened an encrypted synthetic book and its map, rejected invalid links and checked
that the unlock fragment never appeared in a network request. A second visit with the service worker active found
a different problem. Chromium could keep a navigation URL containing the fragment as a local cache key.

The [service worker](web/sw.js) now skips private navigations and the encrypted file, and strips fragments from
cache keys. A [returning-visitor test](web/tests/e2e/sealed.spec.js) checks the browser's cache itself. The hosted
build was tested locally with synthetic sheets. No licensed book or private link is included in this repository.
