import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoStore } from '../js/data/demoStore.js';
import { validateResult } from '../js/domain/validate.js';

const latest = (subscribe) => new Promise((resolve) => {
  const stop = subscribe((v) => { resolve(v); queueMicrotask(() => stop?.()); });
});
const league = (s) => latest((cb) => s.subscribeLeague(cb));
const season = (s, id) => latest((cb) => s.subscribeSeason(id, cb));
const setup = async () => {
  const store = createDemoStore(Date.UTC(2026, 11, 26));
  const { currentSeasonId } = await league(store);
  return { store, id: currentSeasonId, ...(await season(store, currentSeasonId)) };
};
const score = (homeScore, awayScore) => ({ homeScore, awayScore, decidedIn: 'regulation', goals: [], penalties: [] });

test('demo results are all valid', async () => {
  const { games } = await setup();
  const played = games.filter((g) => g.result);
  assert.ok(played.length > 10);
  assert.ok(games.some((g) => g.status === 'scheduled'));
  for (const g of played) assert.deepEqual(validateResult(g, g.result), { errors: [], notes: [] });
});

test('saves a result and refuses a second save based on the old version', async () => {
  const { store, id, games } = await setup();
  const g = games.find((x) => x.status === 'scheduled');
  await store.saveResult(id, g.id, score(3, 1), g.version);
  await assert.rejects(store.saveResult(id, g.id, score(9, 0), g.version), { code: 'conflict' });
  const after = (await season(store, id)).games.find((x) => x.id === g.id);
  assert.equal(after.status, 'final');
  assert.equal(after.result.homeScore, 3);
  assert.equal(after.startsAt, g.startsAt);
  await store.clearResult(id, g.id, after.version);
  assert.equal((await season(store, id)).games.find((x) => x.id === g.id).status, 'scheduled');
});

test('editing the schedule keeps an existing result and its teams', async () => {
  const { store, id, games } = await setup();
  const g = games.find((x) => x.result);
  await store.saveSchedule(id, { ...g, rink: 'New rink' }, g.version);
  const after = (await season(store, id)).games.find((x) => x.id === g.id);
  assert.equal(after.rink, 'New rink');
  assert.equal(after.status, 'final');
  assert.deepEqual(after.result, g.result);
  await assert.rejects(
    store.saveSchedule(id, { ...after, homeTeamId: after.awayTeamId, awayTeamId: after.homeTeamId }, after.version),
    { code: 'has-result' });
});

test('moving a player keeps their id', async () => {
  const { store, id, teams } = await setup();
  const [a, b] = teams;
  const player = a.roster[0];
  await store.movePlayer(id, a.id, b.id, player.id);
  const after = (await season(store, id)).teams;
  assert.ok(!after.find((t) => t.id === a.id).roster.some((p) => p.id === player.id));
  assert.ok(after.find((t) => t.id === b.id).roster.some((p) => p.id === player.id));
});

test('renaming a team keeps its roster', async () => {
  const { store, id, teams } = await setup();
  await store.saveTeam(id, { id: teams[0].id, name: 'Renamed', shortName: 'REN', colour: '#112233' });
  const after = (await season(store, id)).teams.find((t) => t.id === teams[0].id);
  assert.equal(after.name, 'Renamed');
  assert.deepEqual(after.roster, teams[0].roster);
});

test('a copied season has the same teams and players but no games', async () => {
  const { store, id, teams } = await setup();
  const newId = await store.createSeason({ name: 'Next', startsOn: '2027-10-01', points: { win: 3, otWin: 2, otLoss: 1, loss: 0 } }, id);
  const copy = await season(store, newId);
  const ids = (list) => list.map((t) => [t.id, t.roster.map((p) => p.id)]).sort();
  assert.deepEqual(ids(copy.teams), ids(teams));
  assert.equal(copy.games.length, 0);
  assert.equal((await league(store)).currentSeasonId, id);
  await store.setCurrentSeason(newId);
  assert.equal((await league(store)).currentSeasonId, newId);
});

test('member emails are stored in lowercase', async () => {
  const { store } = await setup();
  await store.saveMember({ email: ' New.Person@Example.com ', name: 'New', role: 'captain', teamIds: [] });
  const members = await latest((cb) => store.subscribeMembers(cb));
  assert.ok(members.some((m) => m.email === 'new.person@example.com'));
});

test('a game with a result, or changed since it was shown, cannot be deleted', async () => {
  const { store, id, games } = await setup();
  const g = games.find((x) => x.status === 'scheduled');
  await store.saveResult(id, g.id, score(3, 1), g.version);
  await assert.rejects(store.deleteGame(id, g.id, g.version), { code: 'conflict' });
  await assert.rejects(store.deleteGame(id, g.id, g.version + 1), { code: 'has-result' });
  await store.clearResult(id, g.id, g.version + 1);
  await store.deleteGame(id, g.id, g.version + 2);
  assert.ok(!(await season(store, id)).games.some((x) => x.id === g.id));
});

test('teams and players used in games cannot be deleted', async () => {
  const { store, id, teams, games } = await setup();
  const { teamId, scorerId } = games.find((g) => g.result?.goals.length).result.goals[0];
  const home = teams.find((t) => t.id === teamId);
  await assert.rejects(store.deleteTeam(id, teamId), { code: 'in-use' });
  await assert.rejects(store.removePlayer(id, home.id, scorerId), { code: 'in-use' });
});

test('saving a deleted team or player is refused instead of recreating it', async () => {
  const { store, id, teams } = await setup();
  await assert.rejects(store.saveTeam(id, { id: 'gone', name: 'X', shortName: '', colour: '#112233' }), { code: 'missing' });
  await assert.rejects(store.savePlayer(id, teams[0].id, { id: 'gone', name: 'X' }), { code: 'missing' });
  await store.saveTeam(id, { name: 'Brand new', shortName: '', colour: '#112233' });
  assert.ok((await season(store, id)).teams.some((t) => t.name === 'Brand new'));
});
