# 445 warnings after a change that passed every test

A change to the shared controls of First Clear passed the type checker, the linter and every unit test. WebStorm's next inspection
reported **445 function signature warnings**, up from **67**. An agent had written the change, and the IDE was the first to disagree.

First Clear tells a coach which claims about an opponent will not hold. This is the story of the same treatment for its own code: what
JetBrains WebStorm found that the other tools had let through, and which checks we needed that no tool has.

Claude Code built the prototype and the first end-to-end implementation. Codex reviewed the draft workflow, added the rehearsal and ran
WebStorm's command-line inspections on every revision. Claude Code then added the plan page, the draft board and the odds. The agent work
ran separately from WebStorm.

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
the ranking against exhaustive enumeration on [invented pools](tools/check-lineups.mjs).

[Try the exercise](https://ajarne.github.io/first-clear/#/draft) with **Rehearse bans**. The result is a question for the practice
room. A choice based on the number of past games carries no promise of winning. The original comparison found
a difference of +0.1<!--=dropped.comfort.strength_and_experience_equal.mean:+.1pt--> percentage points after
accounting for team strength and experience, with a 95%<!--by hand--> range from
−3.6<!--=dropped.comfort.strength_and_experience_equal.range.0:.1pt--> to
3.4<!--=dropped.comfort.strength_and_experience_equal.range.1:.1pt--> points.

## Two checks on the claims

**Change the future.** An earlier implementation had used a season-wide threshold and roles inferred from later
games. The [forecast tests](pipeline/tests/test_forecast.py) now alter data from the match day onward and require
the earlier forecast to stay put. The [method](METHOD.md#12-what-we-decided-after-seeing-2026) also discloses
which design choices were informed by seeing historical results.

**Give the simplest alternative a fair shot.** On standout lines in 2026, the raw count missed by
28.6<!--=rule_of_thumb.2026.miss.stands_out.sheet:.1pt--> points. Keeping a fifth of the difference from the league
rate cut that to 26.0<!--=rule_of_thumb.2026.miss.stands_out.rule:.1pt-->. First Clear missed by
25.6<!--=rule_of_thumb.2026.miss.stands_out.first_clear:.1pt-->. The small gap changed the pitch. The strongest
reason to use the app is the order in which it asks a coach to review the lines.

The [document tests](pipeline/tests/test_docs.py) compare annotated figures with the stored record. Our plugin for JetBrains IDEs,
[Receipts for Numbers](https://github.com/ajarne/headwind/tree/main/jetbrains), is written to do the same in the editor, and to ask where a number
without a source comes from. On December 22, Codex ran the plugin in WebStorm's command-line inspector on copies of both projects. We changed just the LCS ban result in a copy of this README. WebStorm reported the right value from the record and left all original documents clear. [Reproduce the two-project test](https://github.com/ajarne/headwind/blob/main/jetbrains/README.md#check-both-projects) or [read its output](https://github.com/ajarne/headwind/blob/main/jetbrains/evidence/review.txt).

The
[contract tests](pipeline/tests/test_contract.py) make the browser and Python agree on shared calculations.
These checks run on the public repository without exposing licensed matches.

## A draft partner, and six mistakes the tests found

The [draft board](web/js/ui/board.js) came last. An agent was asked for one thing a coach needs during a draft and no list gives: *can this pick wait?*
It wrote [the forecast in Python](pipeline/firstclear/moves.py), tried six versions of it, fitted the weights on 2025 and scored them on 2026
before a single button existed. The five names it gives held the real next pick 55%<!--=moves.2026.all.next.ours.mean:%--> of the time, the five most
picked champions of those weeks 34%<!--=moves.2026.all.next.lately.mean:%-->. Only then did it write the same arithmetic for the browser.

**The board was too calm.** In the first draft on real data the likeliest pick had a chance of 7%<!--by hand-->, and nothing was ever urgent. The score said such
numbers should be around 20%<!--by hand-->. Asked for the same position, Python answered 13%<!--by hand-->. The files for the browser had been written before a change of their
format, so one of three parts of the forecast was silently missing. The [contract test](pipeline/tests/test_contract.py) now walks through a whole
draft in both languages.

**A page that drew over the next one.** A browser test went from a draft to the map and straight back. Now and then the map was still loading and drew itself
over the draft when it was done. Every page has a box of its own since then. A [test with a slow network](web/tests/e2e/app.spec.js) for that fix found
a second one: the word “Loading” of the page somebody had left.

**A name used twice.** The style for bans was called `out`, like the lines that are out of focus on the sheet. The count of twenty different
champions after a draft came to twenty-one and gave it away. It happened once more with the bar that shows the games of a series. Its name belonged to
the boxes of the season on the sheet, and the accessibility check of a page that nobody had touched failed.

**A test that failed every third time.** It turned the ring back to the last 20 games and found it on the next one. The test was not impatient, it was right.
On the first visit the ring turns by itself after a second, and it did so even out of the hand of somebody who had just taken it. Now it waits for the hand.
