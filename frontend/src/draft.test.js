import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LEGACY_KEY, WORKSPACE_KEY, TURN_ORDER, loadWorkspace, newGame, newSeries, newWorkspace, poolAvailability, validWorkspace, fearlessLocked, canAdvance, truncateFuture, lockReason, branchSeries, compareScenarios } from "./draft.js";

const storage = (entries = {}) => ({ getItem: (key) => entries[key] ?? null });

test("migrates a legacy series without changing it or its backup", () => {
  const series = newSeries(5);
  series.games[0].steps[0] = "Ahri";
  const raw = JSON.stringify(series);
  const entries = { [LEGACY_KEY]: raw };
  const result = loadWorkspace(storage(entries));
  assert.equal(result.source, "legacy");
  assert.deepEqual(result.workspace.scenarios[0].series, series);
  assert.equal(entries[LEGACY_KEY], raw);
  assert.equal(result.workspace.teams.blue.players.length, 5);
  assert.deepEqual(result.workspace.teams.red.players[0].championIds, []);
});

test("validates workspace and rejects malformed, future and inaccessible storage", () => {
  const workspace = newWorkspace(newSeries(1));
  assert.equal(validWorkspace(workspace), true);
  assert.equal(loadWorkspace(storage({ [WORKSPACE_KEY]: JSON.stringify(workspace) })).source, "workspace");
  for (const raw of ["{", JSON.stringify({ ...workspace, version: 2 }), JSON.stringify({ ...workspace, activeScenario: 9 })]) {
    assert.equal(loadWorkspace(storage({ [WORKSPACE_KEY]: raw, [LEGACY_KEY]: JSON.stringify(newSeries()) })).source, "invalid");
  }
  assert.equal(loadWorkspace(storage({ [LEGACY_KEY]: "{}" })).source, "invalid");
  assert.equal(loadWorkspace({ getItem() { throw new Error("denied"); } }).source, "invalid");
  assert.equal(loadWorkspace(storage()).source, "new");
});

test("counts unique pool champions and handles empty and locked pools", () => {
  assert.deepEqual(poolAvailability({ championIds: [] }), { total: 0, available: [], locked: [] });
  assert.deepEqual(poolAvailability({ championIds: ["Ahri", "Ahri", "Jinx"] }, new Set(["Ahri", "Lux"])),
    { total: 2, available: ["Jinx"], locked: ["Ahri"] });
});

test("fictional demo pools refer to champions in the roster", () => {
  const demo = JSON.parse(readFileSync(new URL("./data/demo.json", import.meta.url)));
  const roster = JSON.parse(readFileSync(new URL("./data/champions.json", import.meta.url)));
  const ids = new Set(roster.champions.map((champion) => champion.id));
  const workspace = newWorkspace();
  for (const side of ["blue", "red"]) {
    workspace.teams[side].players = demo[side].players;
    assert.ok(demo[side].name.includes("Fictional"));
    for (const player of demo[side].players) {
      assert.ok(player.name && player.championIds.length > 0);
      for (const id of player.championIds) assert.ok(ids.has(id), `Unknown champion: ${id}`);
    }
  }
  assert.ok(validWorkspace(workspace));
});

test("turn order and prior-game locks distinguish picks from bans", () => {
  assert.equal(TURN_ORDER.length, 20);
  assert.equal(TURN_ORDER.filter((turn) => turn.action === "pick").length, 10);
  const series = newSeries();
  series.games[0].steps[0] = "Ahri";
  series.games[0].steps[6] = "Jinx";
  series.games.push(newGame());
  series.gameIndex = 1;
  const locked = fearlessLocked(series);
  assert.deepEqual([...locked], ["Jinx"]);
  assert.equal(lockReason("Jinx", new Set(), locked), "Picked in an earlier game");
  assert.equal(lockReason("Ahri", new Set(["Ahri"]), locked), "Already picked or banned this game");
  assert.equal(lockReason("Lux", new Set(), locked), null);
});

test("progression requires latest complete game, winner, capacity and an undecided series", () => {
  for (const bestOf of [1, 3, 5]) {
    const series = newSeries(bestOf);
    assert.equal(canAdvance(series), false);
    series.games[0].steps.fill("x");
    assert.equal(canAdvance(series), false);
    series.games[0].winner = "blue";
    assert.equal(canAdvance(series), bestOf > 1);
    if (bestOf > 1) {
      series.games.push({ ...newGame(), steps: Array(20).fill("x"), winner: "blue" });
      assert.equal(canAdvance(series), false);
      series.gameIndex = 1;
      assert.equal(canAdvance(series), bestOf === 5);
      series.games.push({ ...newGame(), steps: Array(20).fill("x"), winner: "blue" });
      series.gameIndex = 2;
      assert.equal(canAdvance(series), false);
    }
  }
});

test("truncating earlier games preserves selected draft and removes later games", () => {
  const series = newSeries(5);
  series.games.push(newGame(), newGame());
  series.gameIndex = 1;
  const result = truncateFuture(series);
  assert.equal(result.games.length, 2);
  assert.equal(series.games.length, 3);
  assert.equal(result.games[1], series.games[1]);
});

test("branch copies earlier and selected games independently and discards future", () => {
  const original = newSeries(5);
  original.games[0].steps[6] = "Ahri";
  original.games.push(newGame(), newGame());
  original.gameIndex = 1;
  original.games[1].steps[0] = "Jinx";
  const branch = branchSeries(original);
  assert.equal(branch.games.length, 2);
  assert.equal(branch.games[1].steps[0], "Jinx");
  branch.games[0].steps[6] = "Lux";
  branch.games[1].steps[0] = null;
  assert.equal(original.games[0].steps[6], "Ahri");
  assert.equal(original.games[1].steps[0], "Jinx");
  assert.equal(original.games.length, 3);
});

test("comparison uses prior picks at a shared boundary and reports deltas", () => {
  const workspace = newWorkspace();
  workspace.teams.blue.players[0].championIds = ["Ahri", "Jinx", "Jinx"];
  const left = newSeries();
  left.games[0].steps[6] = "Ahri";
  left.games[0].steps[0] = "Jinx";
  left.games.push(newGame());
  left.gameIndex = 1;
  const right = branchSeries(left);
  right.games[0].steps[6] = "Lux";
  const result = compareScenarios(left, right, workspace.teams, 1);
  assert.deepEqual(result.left.locked, ["Ahri"]);
  assert.deepEqual(result.right.locked, ["Lux"]);
  assert.deepEqual(result.changedPicks, [{ game: 1, step: 7, team: "blue", left: "Ahri", right: "Lux" }]);
  assert.equal(result.left.pools.blue[0], 1);
  assert.equal(result.right.pools.blue[0], 2);
  assert.equal(result.deltas.blue[0], 1);
  assert.deepEqual(compareScenarios(left, right, workspace.teams, 0).changedPicks, []);
  right.games.pop();
  const missing = compareScenarios(left, right, workspace.teams, 1);
  assert.equal(missing.right, null);
  assert.equal(missing.deltas, null);
});