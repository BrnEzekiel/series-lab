import { useEffect, useRef, useState } from "react";
import { createClient } from "@supabase/supabase-js";
import { loadWorkspace, newWorkspace, validWorkspace } from "./draft";
import { readCloud, saveCloud } from "./cloud";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
let client = null;
let configError = "";
if (url || key) {
  try {
    if (!url || !key) throw new Error("Both Supabase URL and publishable key are required.");
    client = createClient(url, key);
  } catch (error) { configError = `Cloud configuration error: ${error.message}`; }
}

export default function CloudPanel({ workspace, cloudMode, switchWorkspace }) {
  const [session, setSession] = useState(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [revision, setRevision] = useState(null);
  const [owner, setOwner] = useState(null);
  const [saved, setSaved] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const latest = useRef({ workspace, session, cloudMode });
  latest.current = { workspace, session, cloudMode };

  useEffect(() => {
    if (!client) return;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!cloudMode || (session?.user?.id === owner && JSON.stringify(workspace) === saved)) return;
    const warn = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [cloudMode, session, owner, saved, workspace]);
  const attached = cloudMode && session?.user?.id === owner;
  const dirty = attached && JSON.stringify(workspace) !== saved;
  async function action(fn) {
    setBusy(true); setMessage("");
    try { await fn(); } catch (error) { setMessage(error.message || "Cloud operation failed."); }
    finally { setBusy(false); }
  }
  function confirmReplace() {
    return window.confirm("Replace the current in-memory workspace? Export unsaved cloud edits first if needed. The local backup will remain in this browser.");
  }
  async function openCloud() {
    if (!confirmReplace()) return;
    const previous = workspace;
    const userId = session.user.id;
    const row = await readCloud(client);
    if (latest.current.workspace !== previous || latest.current.session?.user?.id !== userId) throw new Error("Workspace or account changed while loading; nothing was replaced. Try again.");
    const next = row?.data || newWorkspace();
    switchWorkspace(next, true);
    setOwner(session.user.id); setRevision(row?.revision || 0); setSaved(JSON.stringify(next)); setConflict(false);
    setMessage(row ? "Cloud workspace loaded." : "No cloud workspace yet. Save to create one or import the local backup.");
  }
  async function save() {
    const snapshot = workspace;
    let next;
    try { next = await saveCloud(client, snapshot, revision); }
    catch {
      setConflict(true);
      setMessage("Save failed or its response was invalid; it may have reached the server. Your draft remains here; export it before reloading and reconciling.");
      return;
    }
    if (next === null) { setConflict(true); setMessage("Conflict: the cloud workspace changed. Your edits remain here; export them before reloading."); return; }
    setRevision(next); setSaved(JSON.stringify(snapshot)); setMessage("Cloud workspace saved.");
  }
  function importLocal() {
    let local;
    try { local = loadWorkspace(window.localStorage); } catch { setMessage("Local storage is unavailable; nothing was imported."); return; }
    if (!["workspace", "legacy"].includes(local.source)) { setMessage("No valid local backup to import; existing data was not changed."); return; }
    if (!window.confirm("Replace the current cloud draft with the local backup? The cloud copy changes only when you save; the local backup stays in this browser.")) return;
    switchWorkspace(local.workspace, true); setMessage("Local backup imported into the editor. Save to upload it.");
  }
  function localMode() {
    if (!confirmReplace()) return;
    let local;
    try { local = loadWorkspace(window.localStorage); } catch { setMessage("Local storage is unavailable; the current draft was retained."); return; }
    if (local.source === "invalid") { setMessage("Local backup is invalid or unavailable; the current draft was retained."); return; }
    switchWorkspace(local.workspace, false, local.source); setOwner(null); setConflict(false); setMessage("Local workspace opened.");
  }
  function exportDraft() {
    const blob = new Blob([JSON.stringify(workspace, null, 2)], { type: "application/json" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = href; link.download = "series-lab-workspace.json"; link.click(); URL.revokeObjectURL(href);
  }
  async function restoreDraft(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const previous = latest.current;
    setBusy(true); setMessage("");
    try {
      if (file.size > 1048576) throw new Error("Restore file exceeds the 1 MiB limit; nothing was changed.");
      const text = await file.text();
      let next;
      try { next = JSON.parse(text); } catch { throw new Error("Invalid JSON; nothing was changed."); }
      if (!validWorkspace(next)) throw new Error("Invalid or unsupported workspace; nothing was changed.");
      if (latest.current.workspace !== previous.workspace || latest.current.session?.user?.id !== previous.session?.user?.id || latest.current.cloudMode !== previous.cloudMode) {
        throw new Error("Workspace or account changed while reading; nothing was replaced. Try again.");
      }
      if (!window.confirm(previous.cloudMode
        ? "Replace the current draft with this file? Cloud data changes only when you save; conflicts still require reconciliation."
        : "Replace the current local workspace with this file? This overwrites the browser workspace backup.")) return;
      switchWorkspace(next, previous.cloudMode);
      setMessage(previous.cloudMode ? "Workspace restored into the editor. Save cloud to upload it when available." : "Workspace restored locally.");
    } catch (error) { setMessage(error.message || "Could not read the file; nothing was changed."); }
    finally { setBusy(false); }
  }
  return <section className="bg-gray-100 p-4 print:hidden" aria-label="Cloud workspace">
    <h2 className="font-bold">Cloud workspace</h2>
    {configError && <p role="alert" className="text-red-700">{configError} Local mode remains available.</p>}
    {client && (!session ? <form onSubmit={(e) => { e.preventDefault(); action(async () => {
      const { error } = await client.auth.signInWithPassword({ email, password }); if (error) throw error;
      setPassword("");
    }); }} className="flex gap-2 flex-wrap items-end">
      <label>Email <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="border rounded p-1" /></label>
      <label>Password <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="border rounded p-1" /></label>
      <button disabled={busy} className="border rounded px-2">Sign in</button>
      <button type="button" disabled={busy} className="border rounded px-2" onClick={() => action(async () => {
        const { error } = await client.auth.signUp({ email, password }); if (error) throw error;
        setPassword(""); setMessage("Check your email for confirmation if required.");
      })}>Sign up</button>
    </form> : <div className="flex gap-2 flex-wrap items-center">
      <span>Signed in as {session.user.email}</span>
      <button disabled={busy} className="border rounded px-2" onClick={() => action(openCloud)}>Open / reload cloud</button>
      {attached && <><button disabled={busy || conflict} className="border rounded px-2" onClick={() => action(save)}>Save cloud</button>
        <button disabled={busy} className="border rounded px-2" onClick={importLocal}>Import local backup</button></>}
      <button disabled={busy} className="border rounded px-2" onClick={() => action(async () => { const { error } = await client.auth.signOut(); if (error) throw error; setOwner(null); })}>Sign out</button>
    </div>)}
    <div className="flex gap-2 flex-wrap items-center mt-2">
      <span>{cloudMode ? (attached ? `Cloud revision ${revision}${dirty ? " · unsaved changes" : ""}` : "Cloud draft detached; edits are not saved") : "Local mode"}</span>
      {cloudMode && <button disabled={busy} className="border rounded px-2" onClick={localMode}>Open local backup</button>}
      <button className="border rounded px-2" onClick={exportDraft}>Export current draft</button>
      <label>Restore workspace JSON <input type="file" accept=".json,application/json" disabled={busy} onChange={restoreDraft} /></label>
    </div>
    {message && <p role="status" className="text-sm mt-2">{message}</p>}
  </section>;
}