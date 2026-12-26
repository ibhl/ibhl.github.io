import { StoreError } from './errors.js';

export const newId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 16);
export const cleanEmail = (email) => email.trim().toLowerCase();

const seasonPath = (s) => `seasons/${s}`;
const teamPath = (s, t) => `seasons/${s}/teams/${t}`;
const gamePath = (s, g) => `seasons/${s}/games/${g}`;

/**
 * Every write the site can make, shared by the demo and Firebase stores.
 * `transact(fn)` runs fn({ get, set, delete, now }) atomically; reads come before writes.
 * `list(path)` returns [{ id, data }].
 */
export function createActions({ transact, list }) {
  const read = async (tx, path) => {
    const data = await tx.get(path);
    if (!data) throw new StoreError('missing', 'This was deleted by someone else. Reload the page.');
    return data;
  };

  const checkVersion = (game, version) => {
    if (game.version !== version) {
      throw new StoreError('conflict', 'Someone else changed this game while you had it open. Nothing was saved. Reload to see their version.');
    }
  };
  const refuseIfUsed = async (seasonId, isUsed, message) => {
    const games = await list(`${seasonPath(seasonId)}/games`);
    if (games.some((g) => isUsed(g.data))) throw new StoreError('in-use', message);
  };

  const changeGame = (seasonId, gameId, version, change) => transact(async (tx) => {
    const path = gamePath(seasonId, gameId);
    const game = await read(tx, path);
    checkVersion(game, version);
    tx.set(path, { ...game, ...change(game), version: version + 1, updatedAt: tx.now() });
  });

  const changeRoster = (seasonId, teamId, change) => transact(async (tx) => {
    const path = teamPath(seasonId, teamId);
    const team = await read(tx, path);
    tx.set(path, { ...team, roster: change(team.roster ?? []) });
  });

  const schedule = ({ homeTeamId, awayTeamId, startsAt, rink, stage, status }) =>
    ({ homeTeamId, awayTeamId, startsAt, rink, stage, status });

  return {
    async createSeason({ name, startsOn, points }, copyFromId) {
      const teams = copyFromId ? await list(`${seasonPath(copyFromId)}/teams`) : [];
      const id = newId();
      await transact(async (tx) => {
        tx.set(seasonPath(id), { name, startsOn, points });
        for (const team of teams) tx.set(teamPath(id, team.id), team.data);
      });
      return id;
    },
    updateSeason: (id, { name, startsOn, points }) =>
      transact(async (tx) => tx.set(seasonPath(id), { name, startsOn, points })),
    setCurrentSeason: (currentSeasonId) =>
      transact(async (tx) => tx.set('config/league', { currentSeasonId })),

    saveTeam: (seasonId, { id, name, shortName, colour }) => transact(async (tx) => {
      const path = teamPath(seasonId, id ?? newId());
      const existing = id ? await read(tx, path) : {};
      tx.set(path, { roster: [], ...existing, name, shortName, colour });
    }),
    async deleteTeam(seasonId, teamId) {
      await refuseIfUsed(seasonId, (g) => g.homeTeamId === teamId || g.awayTeamId === teamId,
        'This team has games on the schedule, so it can’t be deleted.');
      await transact(async (tx) => tx.delete(teamPath(seasonId, teamId)));
    },

    savePlayer: (seasonId, teamId, player) => changeRoster(seasonId, teamId, (roster) => {
      if (!player.id) return [...roster, { ...player, id: newId() }];
      if (!roster.some((p) => p.id === player.id)) {
        throw new StoreError('missing', 'This player is no longer on this roster. Reload the page.');
      }
      return roster.map((p) => (p.id === player.id ? player : p));
    }),
    async removePlayer(seasonId, teamId, playerId) {
      await refuseIfUsed(seasonId, ({ result }) =>
        result?.goals?.some((g) => g.scorerId === playerId || g.assistIds.includes(playerId))
        || result?.penalties?.some((p) => p.playerId === playerId),
      'This player is in a game’s record. Make them inactive instead.');
      await changeRoster(seasonId, teamId, (roster) => roster.filter((p) => p.id !== playerId));
    },
    movePlayer: (seasonId, fromId, toId, playerId) => transact(async (tx) => {
      const from = await read(tx, teamPath(seasonId, fromId));
      const to = await read(tx, teamPath(seasonId, toId));
      const player = from.roster.find((p) => p.id === playerId);
      if (!player) throw new StoreError('missing', 'This player is no longer on that roster. Reload the page.');
      tx.set(teamPath(seasonId, fromId), { ...from, roster: from.roster.filter((p) => p.id !== playerId) });
      tx.set(teamPath(seasonId, toId), { ...to, roster: [...to.roster.filter((p) => p.id !== playerId), player] });
    }),

    addGame: (seasonId, game) => transact(async (tx) => tx.set(gamePath(seasonId, newId()), {
      ...schedule(game), locked: false, version: 1, updatedAt: tx.now(), result: null,
    })),
    saveSchedule: (seasonId, game, version) => changeGame(seasonId, game.id, version, (old) => {
      if (!old.result) return schedule(game);
      if (old.homeTeamId !== game.homeTeamId || old.awayTeamId !== game.awayTeamId) {
        throw new StoreError('has-result', 'Clear the result before changing the teams.');
      }
      return { ...schedule(game), status: 'final' };
    }),
    deleteGame: (seasonId, gameId, version) => transact(async (tx) => {
      const path = gamePath(seasonId, gameId);
      const game = await read(tx, path);
      checkVersion(game, version);
      if (game.result) throw new StoreError('has-result', 'Clear the result before deleting this game.');
      tx.delete(path);
    }),
    saveResult: (seasonId, gameId, result, version) =>
      changeGame(seasonId, gameId, version, () => ({ result, status: 'final' })),
    clearResult: (seasonId, gameId, version) =>
      changeGame(seasonId, gameId, version, () => ({ result: null, status: 'scheduled' })),
    setLocked: (seasonId, gameId, locked, version) =>
      changeGame(seasonId, gameId, version, () => ({ locked })),

    saveMember: ({ email, name, role, teamIds }) =>
      transact(async (tx) => tx.set(`members/${cleanEmail(email)}`, { name, role, teamIds })),
    deleteMember: (email) => transact(async (tx) => tx.delete(`members/${cleanEmail(email)}`)),
  };
}
