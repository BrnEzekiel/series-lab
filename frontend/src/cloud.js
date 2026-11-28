import { validWorkspace } from "./draft.js";

export async function readCloud(client) {
  const { data, error } = await client.from("workspaces").select("data, revision").maybeSingle();
  if (error) throw error;
  if (data && (!validWorkspace(data.data) || !Number.isSafeInteger(data.revision) || data.revision < 1)) {
    throw new Error("Cloud workspace is invalid; it has not been overwritten.");
  }
  return data;
}

export async function saveCloud(client, workspace, revision) {
  if (!validWorkspace(workspace)) throw new Error("Workspace is invalid; it was not saved.");
  if (!Number.isSafeInteger(revision) || revision < 0 || revision >= 2147483647) throw new Error("Invalid workspace revision.");
  const { data, error } = await client.rpc("save_workspace", { p_data: workspace, p_expected_revision: revision });
  if (error) throw error;
  if (data === null) return null;
  if (data !== revision + 1) throw new Error("Invalid save response; reload before retrying.");
  return data;
}