/* =========================================================
   CF MAP VETO · shared rules (server + browser)
   ========================================================= */

export const TEAM_IDS = Object.freeze(['red', 'blue']);

export const MAP_IDS = Object.freeze([
  'black',
  'exotic',
  'satellite',
  'submarine',
  'harbor',
  'desert',
  'dune',
  'eagle',
]);

export const RPS_MOVES = Object.freeze(['rock', 'scissors', 'paper']);

export const PHASES = Object.freeze({
  lobby: { step: 0, kind: 'lobby' },
  rps1: { step: 0, kind: 'rps', stage: 1 },
  ban1a: {
    step: 1,
    kind: 'ban',
    actor: 'firstWinner',
    need: 2,
    next: 'ban1b',
    phaseLabel: '首轮禁图 · 先手',
    role: '首轮胜方 · 先禁',
  },
  ban1b: {
    step: 1,
    kind: 'ban',
    actor: 'firstLoser',
    need: 2,
    next: 'pick1',
    phaseLabel: '首轮禁图 · 后手',
    role: '首轮败方 · 后禁',
  },
  pick1: {
    step: 2,
    kind: 'pick',
    actor: 'firstWinner',
    need: 1,
    pickIndex: 1,
    next: 'pick2',
    phaseLabel: '选图阶段 · 第一图',
    role: '首轮胜方 · 先选',
  },
  pick2: {
    step: 2,
    kind: 'pick',
    actor: 'firstLoser',
    need: 1,
    pickIndex: 2,
    next: 'rps2',
    phaseLabel: '选图阶段 · 第二图',
    role: '首轮败方 · 后选',
  },
  rps2: { step: 3, kind: 'rps', stage: 2 },
  ban2: {
    step: 4,
    kind: 'ban',
    actor: 'secondWinner',
    need: 1,
    next: 'done',
    phaseLabel: '终局禁图 · 一锤定音',
    role: '次轮胜方 · 终局',
  },
  done: { step: 5, kind: 'done' },
});

export const STAGE_ORDER = Object.freeze([
  'rps1',
  'ban1a',
  'ban1b',
  'pick1',
  'pick2',
  'rps2',
  'ban2',
  'done',
]);

export const ACTION_PHASES = Object.freeze([
  'ban1a',
  'ban1b',
  'pick1',
  'pick2',
  'ban2',
]);

export function otherTeam(teamId) {
  return teamId === 'red' ? 'blue' : teamId === 'blue' ? 'red' : null;
}

/**
 * room only needs firstWinnerId / secondWinnerId for this calculation.
 */
export function actorForPhase(phase, room) {
  const def = PHASES[phase];
  if (!def || (def.kind !== 'ban' && def.kind !== 'pick')) return null;

  switch (def.actor) {
    case 'firstWinner':
      return room.firstWinnerId || null;
    case 'firstLoser':
      return otherTeam(room.firstWinnerId);
    case 'secondWinner':
      return room.secondWinnerId || null;
    default:
      return null;
  }
}

/**
 * Returns the winner seat ('red' / 'blue') or null for a tie.
 */
export function resolveRps(redChoice, blueChoice) {
  if (!RPS_MOVES.includes(redChoice) || !RPS_MOVES.includes(blueChoice)) {
    return null;
  }
  if (redChoice === blueChoice) return null;

  const redBeats = {
    rock: 'scissors',
    scissors: 'paper',
    paper: 'rock',
  };
  return redBeats[redChoice] === blueChoice ? 'red' : 'blue';
}

export function countPhaseActions(history, phase) {
  const def = PHASES[phase];
  if (!def) return 0;
  if (def.kind === 'ban' || def.kind === 'pick') {
    return history.filter((entry) => entry.phase === phase && entry.action === def.kind).length;
  }
  return 0;
}

/**
 * Derives the eight map states purely from the action log.
 */
export function mapsFromHistory(history) {
  const maps = MAP_IDS.map((id) => ({
    id,
    status: 'pool',
    ownerId: null,
    pickIndex: null,
    sourcePhase: null,
  }));
  const byId = new Map(maps.map((map) => [map.id, map]));

  for (const entry of history) {
    const map = byId.get(entry.mapId);
    if (!map) continue;
    const def = PHASES[entry.phase];

    if (entry.action === 'ban') {
      map.status = 'banned';
      map.ownerId = entry.actor;
      map.sourcePhase = entry.phase;
    } else if (entry.action === 'pick') {
      map.status = 'picked';
      map.ownerId = entry.actor;
      map.pickIndex = def?.pickIndex ?? null;
      map.sourcePhase = entry.phase;
    } else if (entry.action === 'remain') {
      map.status = 'picked';
      map.ownerId = null;
      map.pickIndex = 3;
      map.sourcePhase = 'ban2';
    }
  }

  return maps;
}
