// Competitive LoL draft order: 6 bans, 6 picks, 4 bans, 4 picks.
export const TURN_ORDER = [
  { team: "blue", action: "ban" }, { team: "red", action: "ban" },
  { team: "blue", action: "ban" }, { team: "red", action: "ban" },
  { team: "blue", action: "ban" }, { team: "red", action: "ban" },
  { team: "blue", action: "pick" },
  { team: "red", action: "pick" }, { team: "red", action: "pick" },
  { team: "blue", action: "pick" }, { team: "blue", action: "pick" },
  { team: "red", action: "pick" },
  { team: "red", action: "ban" }, { team: "blue", action: "ban" },
  { team: "red", action: "ban" }, { team: "blue", action: "ban" },
  { team: "red", action: "pick" },
  { team: "blue", action: "pick" }, { team: "blue", action: "pick" },
  { team: "red", action: "pick" },
];

export const ROLES = ["All", "Assassin", "Fighter", "Mage", "Marksman", "Support", "Tank"];
export const PLAYER_ROLES = ["Top", "Jungle", "Mid", "Bot", "Support"];
export const WORKSPACE_KEY = "c9draft_workspace_v1";
export const LEGACY_KEY = "c9draft_series_v1";

export function newWorkspace(series = newSeries()) {
  const team = () => ({ players: PLAYER_ROLES.map((role) => ({ role, name: "", championIds: [] })) });
  return { version: 1, teams: { blue: team(), red: team() }, scenarios: [{ name: "Main", series }], activeScenario: 0 };
}

export function validSeries(series) {
  return !!series && [1, 3, 5].includes(series.bestOf) && typeof series.blueName === "string" && typeof series.redName === "string" &&
    Array.isArray(series.games) && series.games.length > 0 && series.games.length <= 5 &&
    Number.isInteger(series.gameIndex) && series.gameIndex >= 0 && series.gameIndex < series.games.length &&
    series.games.every((game) => game && Array.isArray(game.steps) && game.steps.length === TURN_ORDER.length &&
      game.steps.every((id) => id === null || (typeof id === "string" && id.length > 0)) &&
      (game.winner == null || ["blue", "red"].includes(game.winner)));
}

export function validWorkspace(workspace) {
  return !!workspace && workspace.version === 1 && ["blue", "red"].every((side) => {
    const players = workspace.teams?.[side]?.players;
    return Array.isArray(players) && players.length === PLAYER_ROLES.length && players.every((player, index) =>
      player && player.role === PLAYER_ROLES[index] && typeof player.name === "string" &&
      Array.isArray(player.championIds) && player.championIds.every((id) => typeof id === "string" && id.length > 0));
  }) && Array.isArray(workspace.scenarios) && workspace.scenarios.length > 0 &&
    workspace.scenarios.every((scenario) => scenario && typeof scenario.name === "string" && validSeries(scenario.series)) &&
    Number.isInteger(workspace.activeScenario) && workspace.activeScenario >= 0 && workspace.activeScenario < workspace.scenarios.length;
}

export function loadWorkspace(storage) {
  try {
    const raw = storage.getItem(WORKSPACE_KEY);
    if (raw !== null) {
      const workspace = JSON.parse(raw);
      return validWorkspace(workspace) ? { workspace, source: "workspace" } : { workspace: newWorkspace(), source: "invalid" };
    }
    const legacy = storage.getItem(LEGACY_KEY);
    if (legacy !== null) {
      const series = JSON.parse(legacy);
      return validSeries(series) ? { workspace: newWorkspace(series), source: "legacy" } : { workspace: newWorkspace(), source: "invalid" };
    }
    return { workspace: newWorkspace(), source: "new" };
  } catch {
    return { workspace: newWorkspace(), source: "invalid" };
  }
}

export function poolAvailability(player, locked = new Set()) {
  const ids = [...new Set(player.championIds)];
  return { total: ids.length, available: ids.filter((id) => !locked.has(id)), locked: ids.filter((id) => locked.has(id)) };
}

export function newGame() {
  return { steps: Array(TURN_ORDER.length).fill(null), done: false };
}

export function newSeries(bestOf = 3) {
  return {
    bestOf,
    games: [newGame()],
    gameIndex: 0,
    blueName: "Blue Team",
    redName: "Red Team",
    createdAt: Date.now(),
  };
}

// Fearless: champions picked in earlier series games are locked.
export function fearlessLocked(series) {
  const locked = new Set();
  series.games.forEach((g, gi) => {
    if (gi >= series.gameIndex) return;
    g.steps.forEach((champId, si) => {
      if (champId && TURN_ORDER[si].action === "pick") locked.add(champId);
    });
  });
  return locked;
}

export function usedInGame(game) {
  const used = new Set();
  game.steps.forEach((id) => id && used.add(id));
  return used;
}

export function currentStep(game) {
  return game.steps.findIndex((s) => !s);
}

export function isGameDone(game) {
  return game.steps.every(Boolean);
}

export function lockReason(id, used, locked) {
  if (locked.has(id)) return "Picked in an earlier game";
  if (used.has(id)) return "Already picked or banned this game";
  return null;
}

export function truncateFuture(series) {
  return { ...series, games: series.games.slice(0, series.gameIndex + 1) };
}

export function branchSeries(series) {
  return structuredClone({ ...series, games: series.games.slice(0, series.gameIndex + 1) });
}

export function compareScenarios(left, right, teams, boundary) {
  const atBoundary = (series) => {
    if (!Number.isInteger(boundary) || boundary < 0 || boundary >= series.games.length) return null;
    const locked = fearlessLocked({ ...series, gameIndex: boundary });
    return { locked: [...locked], pools: Object.fromEntries(["blue", "red"].map((side) => [side,
      teams[side].players.map((player) => poolAvailability(player, locked).available.length)])) };
  };
  const a = atBoundary(left), b = atBoundary(right);
  if (!a || !b) return { left: a, right: b, changedPicks: [], deltas: null };
  const changedPicks = [];
  for (let gi = 0; gi < boundary; gi++) {
    TURN_ORDER.forEach((turn, si) => {
      if (turn.action !== "pick") return;
      const before = left.games[gi].steps[si], after = right.games[gi].steps[si];
      if (before !== after) changedPicks.push({ game: gi + 1, step: si + 1, team: turn.team, left: before, right: after });
    });
  }
  const deltas = Object.fromEntries(["blue", "red"].map((side) => [side,
    a.pools[side].map((count, i) => b.pools[side][i] - count)]));
  return { left: a, right: b, changedPicks, deltas };
}

export function canAdvance(series) {
  const game = series.games[series.gameIndex];
  const score = seriesScore(series);
  const needed = Math.floor(series.bestOf / 2) + 1;
  return series.gameIndex === series.games.length - 1 && series.games.length < series.bestOf &&
    isGameDone(game) && ["blue", "red"].includes(game.winner) && score.blue < needed && score.red < needed;
}

export function seriesScore(series) {
  const wins = { blue: 0, red: 0 };
  series.games.forEach((g) => {
    if (g.winner === "blue") wins.blue += 1;
    if (g.winner === "red") wins.red += 1;
  });
  return wins;
}
