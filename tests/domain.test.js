import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_POINTS, normalizeGame, normalizeTeam } from '../js/domain/normalize.js';
import { computePlayerStats } from '../js/domain/stats.js';
import { computeStandings } from '../js/domain/standings.js';
import { israelToMillis, millisToIsraelInput } from '../js/domain/time.js';
import { validateResult } from '../js/domain/validate.js';

const eq = assert.deepEqual;
const team = (id, players = []) => ({
  id, name: id.toUpperCase(), shortName: id, colour: '#123456',
  roster: players.map((p) => ({ id: p, name: p, number: null, position: 'forward', active: true })),
});
const result = (homeScore, awayScore, over = {}) => ({
  homeScore, awayScore, decidedIn: 'regulation', goals: [], penalties: [], ...over,
});
let n = 0;
const game = (home, away, r, over = {}) => ({
  id: `g${++n}`, homeTeamId: home, awayTeamId: away, startsAt: n * 1000, rink: '', stage: 'regular',
  status: r ? 'final' : 'scheduled', locked: false, version: 1, updatedAt: null, result: r, ...over,
});
const goal = (teamId, scorerId, assistIds = []) => ({ teamId, scorerId, assistIds, period: null, time: '' });

describe('standings', () => {
  test('awards regulation, overtime and shootout points', () => {
    const rows = computeStandings([team('a'), team('b')], [
      game('a', 'b', result(3, 1)),
      game('b', 'a', result(2, 1, { decidedIn: 'overtime' })),
      game('a', 'b', result(4, 5, { decidedIn: 'shootout' })),
    ], DEFAULT_POINTS);
    // a: 1 win + 2 overtime losses = 4; b: 2 wins + 1 loss = 4; b has more wins
    eq(rows.map((r) => [r.team.id, r.gp, r.w, r.l, r.otl, r.gf, r.ga, r.diff, r.pts]), [
      ['b', 3, 2, 1, 0, 8, 8, 0, 4],
      ['a', 3, 1, 0, 2, 8, 8, 0, 4],
    ]);
  });
  test('uses custom season points', () => {
    const rows = computeStandings([team('a'), team('b')],
      [game('a', 'b', result(2, 1, { decidedIn: 'overtime' }))], { win: 3, otWin: 2, otLoss: 1, loss: 0 });
    eq(rows.map((r) => r.pts), [2, 1]);
  });
  test('breaks ties by goal difference, goals scored, then name', () => {
    const rows = computeStandings(['z', 'a', 'b', 'c', 'x', 'y'].map((t) => team(t)), [
      game('a', 'x', result(3, 1)), game('b', 'y', result(5, 3)), game('c', 'z', result(4, 0)),
    ], DEFAULT_POINTS);
    eq(rows.map((r) => r.team.id), ['c', 'b', 'a', 'y', 'x', 'z']);
    eq(computeStandings([team('b'), team('a')], [], DEFAULT_POINTS).map((r) => r.team.id), ['a', 'b']);
  });
  test('ignores playoff, unfinished and orphaned games', () => {
    const rows = computeStandings([team('a'), team('b')], [
      game('a', 'b', result(1, 0), { stage: 'playoff' }),
      game('a', 'b', result(1, 0), { status: 'postponed' }),
      game('a', 'b', null),
      game('a', 'gone', result(1, 0)),
    ], DEFAULT_POINTS);
    assert.ok(rows.every((r) => r.gp === 0));
  });
  test('lists the last five results, oldest first', () => {
    const games = [1, 0, 1, 1, 1, 0].map((w) => game('a', 'b', w ? result(2, 1) : result(1, 2)));
    const rows = computeStandings([team('a'), team('b')], games.reverse(), DEFAULT_POINTS);
    eq(rows.find((r) => r.team.id === 'a').lastFive, ['L', 'W', 'W', 'W', 'L']);
  });
});

describe('player statistics', () => {
  test('gives a substitute one combined line under the roster team', () => {
    const stats = computePlayerStats([team('a', ['p1', 'p2']), team('b', ['p3'])], [
      game('a', 'b', result(2, 0, {
        goals: [goal('a', 'p1', ['p2', null]), goal('a', null, ['p1'])],
        penalties: [{ teamId: 'a', playerId: 'p2', minutes: 2, infraction: 'Hooking', period: 1 }],
      })),
      game('b', 'a', result(1, 0, { goals: [goal('b', 'p1')] })),
    ], 'regular');
    eq(stats.map((s) => [s.playerId, s.team.id, s.goals, s.assists, s.points, s.pim]), [
      ['p1', 'a', 2, 1, 3, 0], ['p2', 'a', 0, 1, 1, 2], ['p3', 'b', 0, 0, 0, 0],
    ]);
  });
  test('keeps playoffs separate', () => {
    const teams = [team('a', ['p1']), team('b')];
    const games = [game('a', 'b', result(1, 0, { goals: [goal('a', 'p1')] }), { stage: 'playoff' })];
    eq(computePlayerStats(teams, games, 'regular')[0].goals, 0);
    eq(computePlayerStats(teams, games, 'playoff')[0].goals, 1);
  });
});

describe('result validation', () => {
  const g = game('a', 'b', null);
  const errorCount = (r) => validateResult(g, r).errors.length;
  test('accepts a score on its own', () => {
    eq(validateResult(g, result(3, 2)), { errors: [], notes: ['5 of 5 goals are not listed yet.'] });
  });
  test('requires a winner and whole-number scores', () => {
    for (const r of [result(2, 2), result(-1, 2), result(1.5, 2), result(NaN, 2), result(100, 2)]) eq(errorCount(r), 1);
  });
  test('requires a one-goal margin after overtime or a shootout', () => {
    eq(errorCount(result(4, 2, { decidedIn: 'overtime' })), 1);
    eq(errorCount(result(4, 2, { decidedIn: 'shootout' })), 1);
  });
  test('rejects more listed goals than the score', () => {
    eq(errorCount(result(1, 0, { goals: [goal('a', null), goal('a', null)] })), 1);
  });
  test('does not expect a scorer for the shootout winner', () => {
    const goals = [goal('a', null), goal('b', null)];
    eq(validateResult(g, result(2, 1, { decidedIn: 'shootout', goals })), { errors: [], notes: [] });
    eq(errorCount(result(2, 1, { decidedIn: 'shootout', goals: [...goals, goal('a', null)] })), 1);
  });
  test('rejects unselected and repeated players, but allows two guests', () => {
    eq(errorCount(result(1, 0, { goals: [goal('a', '')] })), 1);
    eq(errorCount(result(1, 0, { goals: [goal('a', 'p', ['p'])] })), 1);
    eq(errorCount(result(1, 0, { goals: [goal('a', 'p', ['q', 'q'])] })), 1);
    eq(errorCount(result(1, 0, { goals: [goal('a', null, [null, null])] })), 0);
  });
  test('rejects impossible penalties', () => {
    eq(errorCount(result(1, 0, { penalties: [{ teamId: 'a', playerId: '', minutes: 0, infraction: '', period: null }] })), 2);
  });
});

describe('Israel time', () => {
  test('converts winter and summer time', () => {
    eq(israelToMillis('2026-12-31T21:00'), Date.UTC(2026, 11, 31, 19));
    eq(israelToMillis('2026-07-01T21:00'), Date.UTC(2026, 6, 1, 18));
  });
  test('round-trips around both clock changes', () => {
    for (const t of ['2026-03-27T01:30', '2026-03-27T03:30', '2026-10-25T00:30', '2026-10-25T02:30']) {
      eq(millisToIsraelInput(israelToMillis(t)), t);
    }
  });
});

describe('reading stored data', () => {
  test('survives malformed games and teams', () => {
    const g = normalizeGame('x', {
      homeTeamId: 'a', awayTeamId: 'b', status: 'final',
      result: { homeScore: 2, awayScore: 1, decidedIn: 'nonsense', goals: [null, 'x', { teamId: {}, scorerId: 5 }], penalties: 7 },
    });
    eq(g.result, result(2, 1));
    eq(normalizeGame('y', { status: 'final', result: 'bad' }).result, null);
    eq(normalizeTeam('t', { roster: [null, { id: 'p', name: 'דני' }] }).roster.length, 1);
    eq(normalizeTeam('t', { colour: 'red;background:url(x)' }).colour, '#5b6b80');
  });
});
