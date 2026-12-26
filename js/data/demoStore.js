import { normalizeGame, normalizeMember, normalizeSeason, normalizeTeam } from '../domain/normalize.js';
import { createActions } from './actions.js';
import { buildDemoData } from './demoData.js';

/** Keeps everything in memory: a reload starts again. */
export function createDemoStore(now = Date.now()) {
  const docs = buildDemoData(now);
  const listeners = new Set();
  let email = null;

  const list = (path) => [...docs]
    .filter(([key]) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes('/'))
    .map(([key, data]) => ({ id: key.slice(path.length + 1), data: structuredClone(data) }));
  const notify = () => listeners.forEach((run) => run());
  const watch = (read) => (cb) => {
    const run = () => cb(read());
    listeners.add(run);
    run();
    return () => listeners.delete(run);
  };

  async function transact(fn) {
    const writes = new Map();
    const result = await fn({
      async get(path) {
        // Firestore has the same rule, so breaking it fails here first.
        if (writes.size) throw new Error('Read after write in a transaction');
        return structuredClone(docs.get(path));
      },
      set: (path, data) => writes.set(path, structuredClone(data)),
      delete: (path) => writes.set(path, null),
      now: () => Date.now(),
    });
    for (const [path, data] of writes) data ? docs.set(path, data) : docs.delete(path);
    notify();
    return result;
  }

  return {
    demo: true,
    subscribeLeague: watch(() => ({
      currentSeasonId: docs.get('config/league')?.currentSeasonId ?? null,
      seasons: list('seasons').map((s) => normalizeSeason(s.id, s.data)),
    })),
    subscribeSeason: (id, cb) => watch(() => ({
      teams: list(`seasons/${id}/teams`).map((t) => normalizeTeam(t.id, t.data)),
      games: list(`seasons/${id}/games`).map((g) => normalizeGame(g.id, g.data)),
    }))(cb),
    subscribeSession: watch(() => {
      const member = email && docs.get(`members/${email}`);
      return {
        user: email ? { email, name: member?.name ?? email } : null,
        member: member ? normalizeMember(email, member) : null,
      };
    }),
    subscribeMembers: watch(() => list('members').map((m) => normalizeMember(m.id, m.data))),
    async signIn(role) { email = `${role}@example.com`; notify(); },
    async signOut() { email = null; notify(); },
    ...createActions({ transact, list: async (path) => list(path) }),
  };
}
