// Python and the browser must come to the same numbers. The cases are written by pipeline/tests/test_contract.py.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { forecast, readTables, windows } from "../../js/model/jungler.js";
import { drafter, turnOf } from "../../js/model/moves.js";
import { likelyPicks } from "../../js/model/picks.js";
import { expectPasted } from "../../js/model/shrink.js";
import { seriesScore } from "../../js/model/words.js";
import { readJson } from "./files.js";

const contract = readJson("tests/unit/contract.json");

test("a pasted line", () => {
  for (const c of contract.pasted) {
    const answer = expectPasted(c.share, c.games, c.league, c.believe, 21);
    assert.ok(Math.abs(answer - c.answer) < 1e-5, JSON.stringify(c));
  }
});

test("likely picks", () => {
  for (const c of contract.picks) {
    const best = likelyPicks(c.player, c.role, c.trust, new Set(c.gone), c.bansToCome).slice(0, 5);
    assert.deepEqual(
      best.map(([champion]) => champion),
      c.answer.map((/** @type {[string, number]} */ [champion]) => champion),
      c.player.name,
    );
    for (const [i, [, chance]] of best.entries())
      assert.ok(Math.abs(chance - c.answer[i][1]) < 0.005, c.player.name);
  }
});

test("a draft, move by move", () => {
  const { file, first, number, cases } = contract.moves;
  const { nextPick, nextBan, lost } = drafter(readJson("league/index.json"), readJson(`league/${file}`));
  for (const c of cases) {
    const at = { number, first, turn: c.turn, gone: new Set(c.gone), roles: c.roles };
    const team = c.us ? 0 : 1;
    const { act, team: whose, opening } = turnOf(c.turn, first);
    assert.equal(whose, team);
    assert.ok(!opening);
    const names = act === "pick" ? nextPick(at, team) : nextBan(at, team);
    assert.ok(Math.abs(names.reduce((sum, { chance }) => sum + chance, 0) - 1) < 1e-9);
    for (const [i, [champion, role, chance]] of c.next.entries()) {
      assert.equal(names[i].champion, champion, `turn ${c.turn}`);
      assert.equal(names[i].role, role);
      assert.ok(Math.abs(names[i].chance - chance) < 0.007, `${champion} ${names[i].chance} ${chance}`);
    }
    if (act === "ban") continue;
    const leaves = lost(at, team);
    assert.equal(leaves === null, !c.lost.length, `turn ${c.turn}`);
    for (const [champion, chance] of c.lost)
      assert.ok(Math.abs((leaves?.get(champion) ?? 0) - chance) < 0.01, `${champion} on turn ${c.turn}`);
  }
});

test("where the jungler is", () => {
  const index = readJson("league/index.json");
  const packed = readFileSync(new URL(`../../league/${contract.jungler.file}`, import.meta.url));
  const bytes = new Uint8Array(gunzipSync(packed));
  const tables = readTables(bytes.buffer, index.map);
  for (const c of contract.jungler.cases) {
    const { places, top } = forecast(tables, c, c.t);
    assert.ok(Math.abs(top - c.top) < 1e-4, JSON.stringify(c));
    assert.ok(Math.abs(Math.max(...places) - c.chance) < 1e-4, JSON.stringify(c));
    assert.ok(Math.abs(places[c.likeliest] - c.chance) < 1e-4, JSON.stringify(c));
  }
  assert.equal(index.map.cells.length, index.map.grid ** 2);
  assert.ok([...index.map.cells].every((c) => c === "." || parseInt(c, 36) < index.map.places.length));

  // in the made-up league a clear takes half a game clock of camps: topside, botside, topside
  const swings = windows(tables, { red: false, startTop: 1 }, 0.75);
  assert.deepEqual(
    swings.slice(0, 3).map((w) => w.top),
    [true, false, true],
  );
  for (const w of swings) assert.ok(w.from < w.to && w.best >= 0.75);
});

test("how a sheet did in its match", () => {
  for (const entry of readJson("league/index.json").series) {
    if (!entry.score) continue;
    const found = seriesScore(readJson(`league/${entry.id}.json`).sheets[1]);
    for (const part of /** @type {const} */ (["kept", "aside"])) {
      assert.equal(found[part].games, entry.landed[part].games, entry.id);
      assert.ok(Math.abs(found[part].claimed - entry.landed[part].claimed) < 1e-4, entry.id);
      assert.ok(Math.abs(found[part].delivered - entry.landed[part].delivered) < 1e-4, entry.id);
    }
  }
});
