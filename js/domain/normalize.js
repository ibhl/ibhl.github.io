// Turns raw stored data into predictable shapes, so one bad record can't break a page.
//
// Game:   { id, homeTeamId, awayTeamId, startsAt (UTC ms), rink, stage, status, locked, version, updatedAt, result }
// Result: { homeScore, awayScore, decidedIn, goals: [Goal], penalties: [Penalty] }
// Goal:   { teamId, scorerId, assistIds, period, time }   A null player id is an unnamed guest. Period 4 is overtime.

export const DEFAULT_POINTS = { win: 2, otWin: 2, otLoss: 1, loss: 0 };
export const POSITIONS = ['forward', 'defence', 'goalie'];
export const STAGES = ['regular', 'playoff'];
export const STATUSES = ['scheduled', 'final', 'postponed', 'cancelled'];
export const DECIDED = ['regulation', 'overtime', 'shootout'];

const text = (v, fallback = '') => (typeof v === 'string' ? v : fallback);
const number = (v, fallback = null) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const oneOf = (v, options) => (options.includes(v) ? v : options[0]);
const list = (v) => (Array.isArray(v) ? v : []);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const playerId = (v) => (typeof v === 'string' && v ? v : null);

export function normalizePlayer(raw) {
  return {
    id: raw.id,
    name: text(raw.name, 'Unnamed player'),
    number: number(raw.number),
    position: oneOf(raw.position, POSITIONS),
    active: raw.active !== false,
  };
}

export function normalizeTeam(id, raw = {}) {
  return {
    id,
    name: text(raw.name, 'Unnamed team'),
    shortName: text(raw.shortName),
    colour: /^#[0-9a-f]{6}$/i.test(raw.colour) ? raw.colour : '#5b6b80',
    roster: list(raw.roster).filter((p) => isObject(p) && playerId(p.id)).map(normalizePlayer),
  };
}

export function normalizeSeason(id, raw = {}) {
  const points = {};
  for (const [key, value] of Object.entries(DEFAULT_POINTS)) points[key] = number(raw.points?.[key], value);
  return { id, name: text(raw.name, 'Unnamed season'), startsOn: text(raw.startsOn), points };
}

function normalizeResult(raw) {
  if (!isObject(raw) || number(raw.homeScore) === null || number(raw.awayScore) === null) return null;
  const forTeam = (e) => isObject(e) && typeof e.teamId === 'string';
  return {
    homeScore: raw.homeScore,
    awayScore: raw.awayScore,
    decidedIn: oneOf(raw.decidedIn, DECIDED),
    goals: list(raw.goals).filter(forTeam).map((g) => ({
      teamId: g.teamId,
      scorerId: playerId(g.scorerId),
      assistIds: list(g.assistIds).slice(0, 2).map(playerId),
      period: number(g.period),
      time: text(g.time),
    })),
    penalties: list(raw.penalties).filter(forTeam).map((p) => ({
      teamId: p.teamId,
      playerId: playerId(p.playerId),
      minutes: number(p.minutes, 0),
      infraction: text(p.infraction),
      period: number(p.period),
    })),
  };
}

export function normalizeGame(id, raw = {}) {
  return {
    id,
    homeTeamId: text(raw.homeTeamId),
    awayTeamId: text(raw.awayTeamId),
    startsAt: number(raw.startsAt, 0),
    rink: text(raw.rink),
    stage: oneOf(raw.stage, STAGES),
    status: oneOf(raw.status, STATUSES),
    locked: raw.locked === true,
    version: number(raw.version, 0),
    updatedAt: number(raw.updatedAt),
    result: normalizeResult(raw.result),
  };
}

export function normalizeMember(email, raw = {}) {
  return {
    email,
    name: text(raw.name),
    role: raw.role === 'admin' ? 'admin' : 'captain',
    teamIds: list(raw.teamIds).filter((t) => typeof t === 'string'),
  };
}
