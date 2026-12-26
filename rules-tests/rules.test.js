// Runs against the Firestore emulator (GitHub Actions does this on every push).
import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';

let env;
const RESULT = { homeScore: 3, awayScore: 1, decidedIn: 'regulation', goals: [], penalties: [] };
const GAME = {
  homeTeamId: 'a', awayTeamId: 'b', startsAt: 1, rink: 'R', stage: 'regular',
  status: 'scheduled', locked: false, version: 1, updatedAt: null, result: null,
};
const save = (over = {}) => ({ result: RESULT, status: 'final', version: 2, updatedAt: serverTimestamp(), ...over });
const as = (email, verified = true) =>
  env.authenticatedContext(email, { email, email_verified: verified }).firestore();
const visitor = () => env.unauthenticatedContext().firestore();
const game = (db, id = 'g1', season = 'now') => doc(db, `seasons/${season}/games/${id}`);

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-ibhl',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const put = (path, data) => setDoc(doc(db, path), data);
    await put('config/league', { currentSeasonId: 'now' });
    await put('members/admin@x.com', { name: 'A', role: 'admin', teamIds: [] });
    await put('members/cap@x.com', { name: 'C', role: 'captain', teamIds: ['b'] });
    for (const s of ['now', 'old']) {
      await put(`seasons/${s}`, { name: s });
      await put(`seasons/${s}/teams/a`, { name: 'A', roster: [] });
      await put(`seasons/${s}/games/g1`, GAME);
    }
    await put('seasons/now/games/other', { ...GAME, homeTeamId: 'c', awayTeamId: 'd' });
    await put('seasons/now/games/locked', { ...GAME, locked: true });
    await put('seasons/now/games/cancelled', { ...GAME, status: 'cancelled' });
  });
});

test('visitors read the league but not members, and write nothing', async () => {
  const db = visitor();
  await assertSucceeds(getDocs(collection(db, 'seasons/now/games')));
  await assertSucceeds(getDoc(doc(db, 'config/league')));
  await assertFails(getDoc(doc(db, 'members/admin@x.com')));
  await assertFails(getDocs(collection(db, 'members')));
  await assertFails(updateDoc(game(db), save()));
  await assertFails(setDoc(doc(db, 'seasons/new'), { name: 'x' }));
});

test('a signed-in person with no role writes nothing, and cannot give themselves one', async () => {
  const db = as('nobody@x.com');
  await assertFails(updateDoc(game(db), save()));
  await assertFails(setDoc(doc(db, 'members/nobody@x.com'), { name: 'N', role: 'admin', teamIds: [] }));
  await assertSucceeds(getDoc(doc(db, 'members/nobody@x.com')));
});

test('an unverified email gets no access', async () => {
  await assertFails(updateDoc(game(as('admin@x.com', false)), save()));
});

test('a captain enters and corrects their own game', async () => {
  const db = as('Cap@X.com');
  await assertSucceeds(updateDoc(game(db), save()));
  await assertSucceeds(updateDoc(game(db), save({ version: 3, result: { ...RESULT, homeScore: 4 } })));
});

test('a captain cannot touch other, locked, cancelled or past-season games', async () => {
  const db = as('cap@x.com');
  for (const id of ['other', 'locked', 'cancelled']) await assertFails(updateDoc(game(db, id), save()));
  await assertFails(updateDoc(game(db, 'g1', 'old'), save()));
});

test('a captain cannot change the schedule, lock, or clear a result', async () => {
  const db = as('cap@x.com');
  await assertFails(updateDoc(game(db), save({ startsAt: 2 })));
  await assertFails(updateDoc(game(db), save({ awayTeamId: 'c' })));
  await assertFails(updateDoc(game(db), save({ locked: true })));
  await assertFails(updateDoc(game(db), save({ status: 'scheduled', result: null })));
  await assertFails(deleteDoc(game(db)));
  await assertFails(setDoc(game(db, 'new'), GAME));
});

test('bad results and out-of-date saves are refused', async () => {
  const db = as('cap@x.com');
  await assertFails(updateDoc(game(db), save({ result: { ...RESULT, awayScore: 3 } })));
  await assertFails(updateDoc(game(db), save({ result: { ...RESULT, homeScore: -1 } })));
  await assertFails(updateDoc(game(db), save({ result: { ...RESULT, extra: 'x' } })));
  await assertFails(updateDoc(game(db), save({ version: 1 })));
  await assertFails(updateDoc(game(as('admin@x.com')), save({ version: 5 })));
});

test('a captain cannot manage teams, seasons or members', async () => {
  const db = as('cap@x.com');
  await assertSucceeds(getDoc(doc(db, 'members/cap@x.com')));
  await assertFails(getDoc(doc(db, 'members/admin@x.com')));
  await assertFails(setDoc(doc(db, 'members/cap@x.com'), { name: 'C', role: 'admin', teamIds: [] }));
  await assertFails(updateDoc(doc(db, 'seasons/now/teams/a'), { name: 'Z' }));
  await assertFails(setDoc(doc(db, 'config/league'), { currentSeasonId: 'old' }));
});

test('an admin manages everything except their own access', async () => {
  const db = as('admin@x.com');
  await assertSucceeds(updateDoc(game(db, 'locked'), save({ locked: false, startsAt: 9 })));
  await assertSucceeds(setDoc(game(db, 'new'), GAME));
  await assertSucceeds(deleteDoc(game(db, 'new')));
  await assertSucceeds(setDoc(doc(db, 'seasons/next'), { name: 'Next' }));
  await assertSucceeds(updateDoc(doc(db, 'seasons/now/teams/a'), { name: 'Z' }));
  await assertSucceeds(getDocs(collection(db, 'members')));
  await assertSucceeds(setDoc(doc(db, 'members/new@x.com'), { name: 'N', role: 'captain', teamIds: ['a'] }));
  await assertFails(setDoc(doc(db, 'members/New@x.com'), { name: 'N', role: 'captain', teamIds: [] }));
  await assertFails(updateDoc(doc(db, 'members/admin@x.com'), { role: 'captain' }));
  await assertFails(deleteDoc(doc(db, 'members/admin@x.com')));
});
