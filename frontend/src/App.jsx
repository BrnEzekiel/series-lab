import { useState, useEffect, useMemo } from "react";
import data from "./data/champions.json";
import demo from "./data/demo.json";
import CloudPanel from "./CloudPanel";
import {
  TURN_ORDER, ROLES, newGame, newSeries, fearlessLocked,
  usedInGame, currentStep, isGameDone, seriesScore, poolAvailability, lockReason, canAdvance, truncateFuture,
  WORKSPACE_KEY, loadWorkspace, newWorkspace, branchSeries, compareScenarios,
} from "./draft";

const CHAMPS = data.champions;
const VERSION = data.version;
const img = (id) => `https://ddragon.leagueoflegends.com/cdn/${VERSION}/img/champion/${id}.png`;
const TEAM_COLOR = {
  blue: { bg: "bg-blue-600", light: "bg-blue-50", border: "border-blue-300", text: "text-blue-700" },
  red: { bg: "bg-red-500", light: "bg-red-50", border: "border-red-300", text: "text-red-600" },
};

function ChampIcon({ id, size = 40, dimmed, banned, title }) {
  const c = CHAMPS.find((x) => x.id === id);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [id]);
  return (
    <div className="relative shrink-0" title={title || (c && c.name) || id} style={{ width: size, height: size }}>
      {failed ? <span className="portrait-fallback" role="img" aria-label={`${c?.name || id} portrait unavailable`}>{c?.name || id}</span> : <img src={img(id)} alt={c ? c.name : id} width={size} height={size} onError={() => setFailed(true)}
        className={`rounded ${banned ? "grayscale" : ""}`}
        style={{ opacity: dimmed ? 0.35 : 1 }} loading="lazy" />}
      {banned && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-full h-0.5 bg-red-600 rotate-45 rounded" />
        </div>
      )}
    </div>
  );
}

function GridPortrait({ champion, dead, taken, fear }) {
  const [failed, setFailed] = useState(false);
  return failed ? <span className="grid-portrait-fallback" aria-hidden="true">{champion.name}</span> :
    <img src={img(champion.id)} alt="" className="w-full aspect-square" loading="lazy" onError={() => setFailed(true)}
      style={{ opacity: dead ? 0.3 : 1, filter: taken && !fear ? "grayscale(1)" : "none" }} />;
}

export default function App() {
  const [initial] = useState(() => {
    try { return loadWorkspace(window.localStorage); } catch { return { workspace: newWorkspace(), source: "invalid" }; }
  });
  const [workspace, setWorkspace] = useState(initial.workspace);
  const [canSave, setCanSave] = useState(initial.source === "workspace" || initial.source === "legacy");
  const [storageError, setStorageError] = useState(false);
  const [cloudMode, setCloudMode] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [source, setSource] = useState(initial.source);

  useEffect(() => {
    if (!canSave || cloudMode) return;
    try { window.localStorage.setItem(WORKSPACE_KEY, JSON.stringify(workspace)); setStorageError(false); }
    catch { setStorageError(true); }
  }, [workspace, canSave, cloudMode]);

  function switchWorkspace(next, cloud, source = "workspace") {
    setCloudMode(cloud);
    setWorkspace(next);
    setSource(source);
    setCanSave(source === "workspace" || source === "legacy");
    setGeneration((n) => n + 1);
  }

  return <>
    <CloudPanel workspace={workspace} cloudMode={cloudMode} switchWorkspace={switchWorkspace} />
    <WorkspaceApp key={generation} initial={{ source }} workspace={workspace} setWorkspace={setWorkspace} canSave={canSave} setCanSave={setCanSave} storageError={storageError} />
  </>;
}

function WorkspaceApp({ initial, workspace, setWorkspace, canSave, setCanSave, storageError }) {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("All");
  const [view, setView] = useState(initial.source === "workspace" || initial.source === "legacy" ? "draft" : "welcome");
  const [compareLeft, setCompareLeft] = useState(0);
  const [compareRight, setCompareRight] = useState(1);
  const [boundary, setBoundary] = useState(0);

  const series = workspace.scenarios[workspace.activeScenario].series;
  const setSeries = (update) => setWorkspace((w) => ({
    ...w, scenarios: w.scenarios.map((scenario, i) => i === w.activeScenario
      ? { ...scenario, series: typeof update === "function" ? update(scenario.series) : update } : scenario),
  }));


  const game = series.games[series.gameIndex];
  const stepIdx = currentStep(game);
  const turn = stepIdx >= 0 ? TURN_ORDER[stepIdx] : null;
  const locked = useMemo(() => fearlessLocked(series), [series]);
  const used = useMemo(() => usedInGame(game), [game]);
  const score = seriesScore(series);
  const done = isGameDone(game);


  const filtered = CHAMPS.filter((c) => {
    if (role !== "All" && !(c.roles || []).includes(role)) return false;
    if (search && !c.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  function editGame(update) {
    if (series.gameIndex < series.games.length - 1 && !window.confirm("Editing this game will delete all later games. Continue?")) return;
    setSeries((s) => update(truncateFuture(s)));
  }

  function pick(champId) {
    if (stepIdx < 0 || used.has(champId) || locked.has(champId)) return;
    editGame((s) => {
      const games = s.games.map((g, gi) => {
        if (gi !== s.gameIndex) return g;
        const steps = [...g.steps];
        steps[stepIdx] = champId;
        return { ...g, steps, done: steps.every(Boolean) };
      });
      return { ...s, games };
    });
  }

  function undo() {
    if (!game.steps.some(Boolean)) return;
    editGame((s) => {
      const games = s.games.map((g, gi) => {
        if (gi !== s.gameIndex) return g;
        const steps = [...g.steps];
        let last = -1;
        steps.forEach((v, i) => { if (v) last = i; });
        if (last >= 0) steps[last] = null;
        return { ...g, steps, done: false, winner: undefined };
      });
      return { ...s, games };
    });
  }

  function resetGame() {
    if (!window.confirm("Reset this game? Its draft and winner will be cleared.")) return;
    editGame((s) => {
      const games = s.games.map((g, gi) => (gi === s.gameIndex ? newGame() : g));
      return { ...s, games };
    });
  }

  function markWinner(team) {
    if (!done || game.winner === team) return;
    editGame((s) => {
      const games = s.games.map((g, gi) => (gi === s.gameIndex ? { ...g, winner: team } : g));
      return { ...s, games };
    });
  }

  function nextGame() {
    setSeries((s) => {
      if (!canAdvance(s)) return s;
      return { ...s, games: [...s.games, newGame()], gameIndex: s.games.length };
    });
  }

  function createBranch() {
    setWorkspace((w) => {
      const source = w.scenarios[w.activeScenario];
      const scenario = { name: `${source.name} branch ${w.scenarios.length}`, series: branchSeries(source.series) };
      return { ...w, scenarios: [...w.scenarios, scenario], activeScenario: w.scenarios.length };
    });
  }

  function newSeriesWith(n) {
    if (!window.confirm("Start a fresh series? Current draft will be cleared.")) return;
    setWorkspace(newWorkspace(newSeries(n)));
    setView("setup");
  }

  const teamUnits = (team) => {
    const bans = [], picks = [];
    game.steps.forEach((id, si) => {
      const t = TURN_ORDER[si];
      if (t.team !== team) return;
      (t.action === "ban" ? bans : picks).push(id);
    });
    return { bans, picks };
  };

  const blue = teamUnits("blue");
  const red = teamUnits("red");

  function startFresh(useDemo) {
    if (initial.source === "invalid" && !canSave && !window.confirm("Saved data could not be read. Starting will replace the workspace key; the legacy key is retained. Continue?")) return;
    const next = newWorkspace();
    if (useDemo) {
      next.scenarios[0].series.blueName = demo.blue.name;
      next.scenarios[0].series.redName = demo.red.name;
      next.teams = { blue: { players: structuredClone(demo.blue.players) }, red: { players: structuredClone(demo.red.players) } };
    }
    setWorkspace(next);
    setCanSave(true);
    setView("setup");
  }

  function updatePlayer(side, index, change) {
    setWorkspace((w) => ({ ...w, teams: { ...w.teams, [side]: { ...w.teams[side],
      players: w.teams[side].players.map((player, i) => i === index ? { ...player, ...change } : player),
    } } }));
  }

  if (view === "welcome" || view === "setup") {
    return (
      <main className="min-h-screen bg-gray-50 p-6">
        <div className="max-w-5xl mx-auto">
          <h1 className="text-3xl font-extrabold">Series Lab</h1>
          <p className="text-sm text-gray-600 mt-2">Rehearse a series with your players’ champion pools. Global Fearless assumption: prior-game picks cannot be picked or banned by either team; prior bans do not carry over. This is not a claim of official rules compliance.</p>
          {initial.source === "invalid" && !canSave && <p role="alert" className="mt-3 text-red-700">Saved data could not be read. It has not been overwritten.</p>}
          {storageError && <p role="alert" className="mt-3 text-red-700">Unable to save locally; changes may be lost on reload.</p>}
          {view === "welcome" ? <div className="flex gap-3 mt-6">
            <button onClick={() => startFresh(true)} className="px-4 py-2 rounded bg-orange-500 text-white font-bold">Try fictional demo</button>
            <button onClick={() => startFresh(false)} className="px-4 py-2 rounded border bg-white font-bold">New series</button>
          </div> : <>
            <p className="text-sm text-gray-600 mt-3">Demo names and pools are fictional, not scouting data. Edit names and select champions for each player.</p>
            <label className="block mt-4 font-bold">Series format <select disabled={series.games.length > 1} value={series.bestOf} onChange={(e) => setSeries((s) => ({ ...s, bestOf: Number(e.target.value) }))} className="border rounded p-1 font-normal">{[1, 3, 5].map((n) => <option key={n} value={n}>BO{n}</option>)}</select></label>
            <div className="grid md:grid-cols-2 gap-4 mt-4">
              {["blue", "red"].map((side) => <section key={side} className="bg-white border rounded-xl p-4">
                <label className="block font-bold capitalize">{side} team name <input value={series[side + "Name"]} onChange={(e) => setSeries((s) => ({ ...s, [side + "Name"]: e.target.value }))} className="block w-full border rounded p-2 font-normal" /></label>
                {workspace.teams[side].players.map((player, index) => <div key={player.role} className="border rounded-lg p-2 mt-3">
                  <label className="block text-sm font-bold">{player.role} player <input value={player.name} onChange={(e) => updatePlayer(side, index, { name: e.target.value })} placeholder={`${player.role} name`} className="block w-full border rounded p-1 font-normal" /></label>
                  <label className="block text-sm mt-2">Champion pool ({new Set(player.championIds).size})
                    <select multiple value={player.championIds} onChange={(e) => updatePlayer(side, index, { championIds: Array.from(e.target.selectedOptions, (option) => option.value) })} className="block w-full border rounded p-1 h-24" aria-label={`${side} ${player.role} champion pool`}>
                      {CHAMPS.map((champion) => <option key={champion.id} value={champion.id}>{champion.name}</option>)}
                    </select>
                  </label>
                  <p className="text-xs text-gray-500">Use Ctrl/Command to select multiple champions. Selected: {player.championIds.map((id) => CHAMPS.find((c) => c.id === id)?.name || id).join(", ") || "none"}</p>
                </div>)}
              </section>)}
            </div>
            <button onClick={() => setView("draft")} className="mt-4 px-4 py-2 rounded bg-gray-900 text-white font-bold">Open draft room</button>
          </>}
        </div>
      </main>
    );
  }

  function TeamColumn({ team, name, onRename, units }) {
    const c = TEAM_COLOR[team];
    const isTurn = turn && turn.team === team;
    return (
      <div className={`rounded-xl border-2 p-3 w-40 flex-shrink-0 ${isTurn ? c.border : "border-gray-100"} ${c.light}`}>
        <input value={name} onChange={(e) => onRename(e.target.value)} aria-label={`${team} team name`}
          className={`w-full bg-transparent font-bold text-sm mb-1 outline-none ${c.text}`} maxLength={18} />
        <div className={`text-[11px] font-semibold mb-1 ${c.text}`}>
          {isTurn ? (turn.action === "ban" ? "⛔ BANNING" : "✅ PICKING") : score[team] + " wins"}
        </div>
        <div className="text-[10px] uppercase tracking-wider text-gray-400 mb-1">Bans</div>
        <div className="flex flex-wrap gap-1 mb-2 min-h-[36px]">
          {units.bans.map((id, i) => (
            <div key={i} className="w-9 h-9 rounded bg-white border border-gray-200 flex items-center justify-center overflow-hidden">
              {id ? <ChampIcon id={id} size={36} banned /> : <span className="text-gray-200 text-lg">•</span>}
            </div>
          ))}
        </div>
        <div className="text-[10px] uppercase tracking-wider text-gray-400 mb-1">Picks</div>
        <div className="flex flex-col gap-1">
          {units.picks.map((id, i) => (
            <div key={i} className="flex items-center gap-1.5 bg-white rounded-lg border border-gray-200 p-1">
              {id ? <ChampIcon id={id} size={30} /> : <div className="w-[30px] h-[30px] rounded bg-gray-100" />}
              <span className="text-[11px] font-medium text-gray-600 truncate">
                {id ? (CHAMPS.find((c) => c.id === id) || {}).name : "—"}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (view === "compare") {
    const leftIndex = Math.min(compareLeft, workspace.scenarios.length - 1);
    const rightIndex = Math.min(compareRight, workspace.scenarios.length - 1);
    const left = workspace.scenarios[leftIndex], right = workspace.scenarios[rightIndex];
    const comparison = compareScenarios(left.series, right.series, workspace.teams, boundary);
    const championName = (id) => id ? (CHAMPS.find((c) => c.id === id)?.name || id) : "Not picked";
    const maxGames = Math.max(left.series.games.length, right.series.games.length);
    return <main className="min-h-screen bg-gray-50 p-6"><div className="max-w-5xl mx-auto">
      <div className="flex justify-between items-center"><h1 className="text-2xl font-extrabold">Compare scenarios</h1><button onClick={() => setView("draft")} className="border rounded px-3 py-2">Back to draft</button></div>
      <p className="text-sm mt-2">At the start of the selected game, prior picks lock champions. Deltas are right minus left; current-game picks and bans are excluded.</p>
      <label className="block mt-4">Game boundary <select value={boundary} onChange={(e) => setBoundary(Number(e.target.value))} className="border rounded p-1">{Array.from({ length: Math.max(maxGames, boundary + 1) }, (_, i) => <option key={i} value={i}>Start of Game {i + 1}</option>)}</select></label>
      <div className="grid md:grid-cols-2 gap-4 mt-4">
        {[["Left", leftIndex, setCompareLeft, comparison.left], ["Right", rightIndex, setCompareRight, comparison.right]].map(([label, index, select, result]) => <section key={label} className="bg-white border rounded-xl p-4">
          <label className="font-bold">{label} scenario <select value={index} onChange={(e) => { select(Number(e.target.value)); setBoundary(0); }} className="border rounded p-1 font-normal">{workspace.scenarios.map((scenario, i) => <option key={i} value={i}>{scenario.name}</option>)}</select></label>
          {!result ? <p className="mt-3 text-red-700">This scenario has not reached the start of Game {boundary + 1}.</p> : <>
            <p className="mt-3"><strong>Locked champions:</strong> {result.locked.map(championName).join(", ") || "None"}</p>
            {["blue", "red"].map((side) => <div key={side} className="mt-3"><h2 className="font-bold">{workspace.scenarios[index].series[side + "Name"]}</h2>{workspace.teams[side].players.map((player, i) => <p key={player.role}>{player.role}{player.name ? ` — ${player.name}` : ""}: {result.pools[side][i]}/{new Set(player.championIds).size} available{label === "Right" && comparison.deltas && ` (Δ ${comparison.deltas[side][i] > 0 ? "+" : ""}${comparison.deltas[side][i]})`}</p>)}</div>)}
          </>}
        </section>)}
      </div>
      {comparison.deltas && <section className="bg-white border rounded-xl p-4 mt-4"><h2 className="font-bold">Changed prior picks</h2>{comparison.changedPicks.length ? comparison.changedPicks.map((change) => <p key={`${change.game}-${change.step}`}>Game {change.game}, {change.team}, turn {change.step}: {championName(change.left)} → {championName(change.right)}</p>) : <p>No changed prior picks.</p>}</section>}
    </div></main>;
  }

  if (view === "report") {
    const name = (id) => id ? (CHAMPS.find((c) => c.id === id)?.name || id) : "—";
    const baseline = workspace.scenarios[0];
    return (
      <div className="report-page min-h-screen bg-gray-50 p-6">
        <div className="report-content max-w-3xl mx-auto bg-white rounded-2xl shadow p-6">
          <div className="flex items-center justify-between mb-1">
            <h1 className="text-2xl font-extrabold text-gray-900">Coach Report</h1>
            <div className="flex gap-2 print:hidden">
              <button onClick={() => window.print()} className="text-sm px-4 py-2 rounded-lg bg-gray-900 text-white font-semibold">Print</button>
              <button onClick={() => setView("draft")} className="text-sm px-4 py-2 rounded-lg border font-semibold">Back</button>
            </div>
          </div>
          <p className="text-sm mb-4">Rehearsal assumption: previous picks cannot be picked or banned by either team; previous bans do not carry over. The ban restriction is not verified as an official rule. Pool counts use unique configured champions minus prior picks at the start of each game, not current picks or bans; fewer than three is low depth, and empty pools are unconfigured.</p>
          {workspace.scenarios.map((scenario, scenarioIndex) => {
            const s = scenario.series, wins = seriesScore(s);
            return <section key={scenarioIndex} className="report-scenario border-t pt-4 mt-4">
              <h2 className="text-xl font-bold">Scenario: {scenario.name || "Unnamed"}</h2>
              <p className="text-sm">{s.blueName} {wins.blue} — {wins.red} {s.redName} · BO{s.bestOf}</p>
              {s.games.map((g, gi) => {
                const locks = fearlessLocked({ ...s, gameIndex: gi });
                const comparison = scenarioIndex ? compareScenarios(baseline.series, s, workspace.teams, gi) : null;
                return <section key={gi} className="report-game mt-4">
                  <h3 className="font-bold">Game {gi + 1} · {isGameDone(g) ? "draft complete" : "draft incomplete"} · {g.winner ? `winner: ${s[g.winner + "Name"]}` : "winner undecided"}</h3>
                  {["blue", "red"].map((side) => <p key={side} className="text-sm"><strong>{s[side + "Name"]}</strong>{["pick", "ban"].map((action) => ` · ${action === "pick" ? "Picks" : "Bans"}: ${g.steps.filter((id, i) => TURN_ORDER[i].team === side && TURN_ORDER[i].action === action).map(name).join(", ")}`)}</p>)}
                  <p className="text-sm">Locked at start: {[...locks].map(name).join(", ") || "None"}</p>
                  {["blue", "red"].map((side) => <div key={side} className="text-sm"><strong>{s[side + "Name"]} pools</strong>{workspace.teams[side].players.map((player, i) => {
                    const pool = poolAvailability(player, locks);
                    const delta = comparison?.deltas?.[side][i];
                    return <p key={player.role}>{player.role}{player.name ? ` — ${player.name}` : ""}: {pool.available.length}/{pool.total} available{pool.total === 0 ? " (unconfigured)" : pool.available.length < 3 ? " (low depth)" : ""}{delta != null ? `; vs ${baseline.name || "Unnamed"}: ${delta > 0 ? "+" : ""}${delta}` : ""}. Available: {pool.available.map(name).join(", ") || "none"}; locked: {pool.locked.map(name).join(", ") || "none"}.</p>;
                  })}</div>)}
                  {comparison && (comparison.deltas ? <p className="text-sm">Prior pick changes vs {baseline.name || "Unnamed"}: {comparison.changedPicks.map((change) => `Game ${change.game}, ${change.team}, turn ${change.step}: ${name(change.left)} → ${name(change.right)}`).join("; ") || "none"}.</p> : <p className="text-sm">Cannot compare: {baseline.name || "Unnamed"} has not reached the start of Game {gi + 1}.</p>)}
                </section>;
              })}
            </section>;
          })}
          <p className="text-xs mt-6">Series Lab · rehearsal decision aid, not a prediction or rules compliance claim.</p>
        </div>
      </div>
    );
  }

  const rename = (team) => (v) => setSeries((s) => ({ ...s, [team === "blue" ? "blueName" : "redName"]: v }));

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-gray-900 text-white px-4 py-3 flex items-center gap-3 flex-wrap">
        <span className="text-xl">🏆</span>
        <span className="font-extrabold text-lg">Series Lab</span>
        {storageError && <span role="alert" className="text-red-300 text-xs">Local save failed</span>}
        <span className="text-xs text-gray-400">Fearless draft room · BO{series.bestOf}</span>
        <label className="text-xs">Scenario <select value={workspace.activeScenario} onChange={(e) => setWorkspace((w) => ({ ...w, activeScenario: Number(e.target.value) }))} className="text-gray-900 rounded p-1">{workspace.scenarios.map((scenario, i) => <option key={i} value={i}>{scenario.name}</option>)}</select></label>
        <label className="text-xs">Name <input value={workspace.scenarios[workspace.activeScenario].name} onChange={(e) => setWorkspace((w) => ({ ...w, scenarios: w.scenarios.map((scenario, i) => i === w.activeScenario ? { ...scenario, name: e.target.value } : scenario) }))} className="text-gray-900 rounded p-1 w-32" /></label>
        <span className="text-sm font-bold ml-2">
          <span className="text-blue-300">{series.blueName} {score.blue}</span>
          <span className="text-gray-500"> — </span>
          <span className="text-red-300">{score.red} {series.redName}</span>
        </span>
        <div className="flex-1" />
        <div className="flex gap-1">
          {[1, 3, 5].map((n) => (
            <button key={n} disabled={series.games.length > 1} onClick={() => setSeries((s) => ({ ...s, bestOf: n }))}
              className={`text-xs px-2 py-1 rounded ${series.bestOf === n ? "bg-orange-500" : "bg-gray-700"}`}>
              BO{n}
            </button>
          ))}
        </div>
        <button onClick={() => setView("setup")} className="text-xs px-3 py-1.5 rounded bg-gray-700 hover:bg-gray-600 font-semibold">Edit setup</button>
        <button onClick={createBranch} className="text-xs px-3 py-1.5 rounded bg-gray-700 hover:bg-gray-600 font-semibold">Branch from Game {series.gameIndex + 1}</button>
        <button disabled={workspace.scenarios.length < 2} onClick={() => { setCompareLeft(workspace.activeScenario === 0 ? 0 : workspace.activeScenario); setCompareRight(workspace.activeScenario === 0 ? 1 : 0); setBoundary(series.gameIndex); setView("compare"); }} className="text-xs px-3 py-1.5 rounded bg-gray-700 hover:bg-gray-600 disabled:opacity-50 font-semibold">Compare scenarios</button>
        <button onClick={() => setView("report")} className="text-xs px-3 py-1.5 rounded bg-gray-700 hover:bg-gray-600 font-semibold">📄 Report</button>
        <button onClick={() => newSeriesWith(series.bestOf)} className="text-xs px-3 py-1.5 rounded bg-gray-700 hover:bg-gray-600">New series</button>
      </header>

      <div className="max-w-6xl mx-auto p-4">
        <div className="flex gap-2 mb-3 flex-wrap items-center">
          {series.games.map((g, gi) => (
            <button key={gi} onClick={() => setSeries((s) => ({ ...s, gameIndex: gi }))}
              className={`text-sm px-4 py-1.5 rounded-lg font-bold ${gi === series.gameIndex ? "bg-gray-900 text-white" : "bg-white border text-gray-600"}`}>
              Game {gi + 1}{g.winner ? (g.winner === "blue" ? " 🔵" : " 🔴") : ""}
            </button>
          ))}
          {canAdvance(series) && (
            <button onClick={nextGame} className="text-sm px-4 py-1.5 rounded-lg bg-green-600 text-white font-bold">+ Game {series.games.length + 1}</button>
          )}
          {done && (
            <span className="text-sm ml-1">
              Winner:
              <button onClick={() => markWinner("blue")} className={`ml-1 px-2 py-1 rounded text-xs font-bold ${game.winner === "blue" ? "bg-blue-600 text-white" : "bg-blue-100 text-blue-700"}`}>Blue</button>
              <button onClick={() => markWinner("red")} className={`ml-1 px-2 py-1 rounded text-xs font-bold ${game.winner === "red" ? "bg-red-500 text-white" : "bg-red-100 text-red-600"}`}>Red</button>
            </span>
          )}
        </div>

        {turn && !done && (
          <div className={`mb-3 px-4 py-2 rounded-xl text-sm font-bold text-white ${turn.team === "blue" ? "bg-blue-600" : "bg-red-500"}`}>
            {turn.team === "blue" ? series.blueName : series.redName} {turn.action === "ban" ? "⛔ bans" : "✅ picks"}
          </div>
        )}
        {done && <div className="mb-3 px-4 py-2 rounded-xl text-sm font-bold bg-green-100 text-green-800">Draft complete — {game.winner ? (canAdvance(series) ? "start the next game when ready." : "winner recorded.") : "mark the winner to continue."}</div>}
        <p className="text-xs text-gray-600 mb-3">Rehearsal assumption: earlier picks cannot be picked or banned by either team; earlier bans do not carry over. Not verified as official rules.</p>

        <div className="draft-board flex gap-3 items-start">
          <TeamColumn team="blue" name={series.blueName} onRename={rename("blue")} units={blue} />
          <div className="flex-1 min-w-0">
            <div className="flex gap-2 mb-2">
              <input value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search champions" placeholder="Search champions…"
                className="flex-1 min-w-0 border rounded-lg px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-orange-400" />
              <button onClick={undo} className="text-sm px-3 py-2 rounded-lg border bg-white font-semibold" aria-label="Undo last draft turn" title="Undo last">↩</button>
              <button onClick={resetGame} className="text-sm px-3 py-2 rounded-lg border bg-white" aria-label="Reset game" title="Reset game">🗑</button>
            </div>
            <div className="flex gap-1 mb-2 flex-wrap">
              {ROLES.map((r) => (
                <button key={r} onClick={() => setRole(r)}
                  className={`text-xs px-2.5 py-1 rounded-full ${role === r ? "bg-gray-900 text-white" : "bg-white border text-gray-600"}`}>
                  {r}
                </button>
              ))}
            </div>
            <div className="bg-white border rounded-xl p-2 max-h-[52vh] overflow-y-auto">
              <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5">
                {filtered.map((c) => {
                  const taken = used.has(c.id);
                  const fear = locked.has(c.id);
                  const dead = taken || fear;
                  const reason = lockReason(c.id, used, locked);
                  return (
                    <button key={c.id} disabled={dead || stepIdx < 0} onClick={() => pick(c.id)}
                      title={`${c.name}${reason ? ` — ${reason}` : ""}`} aria-label={`${c.name}${reason ? ` — ${reason}` : ""}`}
                      className={`relative rounded overflow-hidden border-2 border-transparent ${dead ? "cursor-not-allowed" : "hover:border-orange-300 cursor-pointer"}`}>
                      <GridPortrait champion={c} dead={dead} taken={taken} fear={fear} />
                      {fear && <span className="absolute top-0 right-0 text-[10px] bg-purple-600 text-white px-1 rounded-bl">🔒</span>}
                      {taken && !fear && <span className="absolute top-0 right-0 text-[9px] bg-gray-800 text-white px-1">USED</span>}
                      <div className="text-[9px] truncate text-center text-gray-600 bg-white/80">{c.name}</div>
                    </button>
                  );
                })}
              </div>
            </div>
            {locked.size > 0 && (
              <p className="text-xs text-purple-700 mt-2">🔒 Fearless: {locked.size} champions locked from earlier games.</p>
            )}
          </div>
          <TeamColumn team="red" name={series.redName} onRename={rename("red")} units={red} />
        </div>
        <section className="mt-5 bg-white border rounded-xl p-4" aria-label="Player pool impact">
          <h2 className="font-bold">Player pool impact — start of Game {series.gameIndex + 1}</h2>
          <p className="text-xs text-gray-600">Unique configured champions minus prior-game picks only; current-game picks and bans are not deducted. Low depth means fewer than 3 available; empty pools are unconfigured.</p>
          <div className="grid md:grid-cols-2 gap-4 mt-3">
            {["blue", "red"].map((side) => <div key={side}>
              <h3 className={`font-bold ${TEAM_COLOR[side].text}`}>{series[side + "Name"]}</h3>
              {workspace.teams[side].players.map((player) => {
                const pool = poolAvailability(player, locked);
                const names = (ids) => ids.map((id) => CHAMPS.find((c) => c.id === id)?.name || id).join(", ") || "none";
                return <div key={player.role} className="border-t py-2 text-sm">
                  <strong>{player.role}{player.name ? ` — ${player.name}` : ""}: {pool.available.length}/{pool.total} available</strong>{" "}
                  {pool.total === 0 ? <span>Unconfigured pool</span> : pool.available.length < 3 ? <span className="text-red-700 font-bold">Low depth</span> : null}
                  <p>Available: {names(pool.available)}</p><p>Locked by earlier picks: {names(pool.locked)}</p>
                </div>;
              })}
            </div>)}
          </div>
        </section>
      </div>
    </div>
  );
}
