import test from "node:test";
import assert from "node:assert/strict";
import { newWorkspace } from "./draft.js";
import { readCloud, saveCloud } from "./cloud.js";

test("cloud reads validate data and propagate failures", async () => {
  const client = (result) => ({ from: () => ({ select: () => ({ maybeSingle: async () => result }) }) });
  assert.equal(await readCloud(client({ data: null })), null);
  const row = { data: newWorkspace(), revision: 1 };
  assert.deepEqual(await readCloud(client({ data: row })), row);
  await assert.rejects(readCloud(client({ data: { data: {}, revision: 1 } })), /invalid/);
  await assert.rejects(readCloud(client({ error: new Error("offline") })), /offline/);
});

test("cloud save passes expected revision and distinguishes conflict and failure", async () => {
  const workspace = newWorkspace();
  let args;
  const client = { rpc: async (name, params) => { args = [name, params]; return { data: 2 }; } };
  assert.equal(await saveCloud(client, workspace, 1), 2);
  assert.deepEqual(args, ["save_workspace", { p_data: workspace, p_expected_revision: 1 }]);
  assert.equal(await saveCloud({ rpc: async () => ({ data: null }) }, workspace, 1), null);
  await assert.rejects(saveCloud({ rpc: async () => ({ error: new Error("offline") }) }, workspace, 1), /offline/);
  await assert.rejects(saveCloud(client, {}, 1), /invalid/);
  await assert.rejects(saveCloud(client, workspace, null), /revision/);
  await assert.rejects(saveCloud({ rpc: async () => ({ data: 4 }) }, workspace, 1), /response/);
});