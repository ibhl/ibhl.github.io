import { isPlayed } from './standings.js';

/** One line per rostered player, including those with no points yet. */
export function computePlayerStats(teams, games, stage) {
  const lines = new Map();
  for (const team of teams) {
    for (const player of team.roster) {
      if (!lines.has(player.id)) {
        lines.set(player.id, { playerId: player.id, player, team, goals: 0, assists: 0, points: 0, pim: 0 });
      }
    }
  }
  for (const game of games) {
    if (!isPlayed(game) || game.stage !== stage) continue;
    for (const goal of game.result.goals) {
      const scorer = lines.get(goal.scorerId);
      if (scorer) { scorer.goals += 1; scorer.points += 1; }
      for (const id of goal.assistIds) {
        const helper = lines.get(id);
        if (helper) { helper.assists += 1; helper.points += 1; }
      }
    }
    for (const penalty of game.result.penalties) {
      const line = lines.get(penalty.playerId);
      if (line) line.pim += penalty.minutes;
    }
  }
  return [...lines.values()].sort((a, b) =>
    b.points - a.points || b.goals - a.goals || a.player.name.localeCompare(b.player.name));
}
