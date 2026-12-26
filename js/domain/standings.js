export const isPlayed = (game) => game.status === 'final' && game.result !== null;

export function computeStandings(teams, games, points) {
  const rows = new Map(teams.map((team) => [team.id, {
    team, gp: 0, w: 0, l: 0, otl: 0, gf: 0, ga: 0, diff: 0, pts: 0, lastFive: [],
  }]));

  const played = games
    .filter((g) => isPlayed(g) && g.stage === 'regular' && rows.has(g.homeTeamId) && rows.has(g.awayTeamId))
    .sort((a, b) => a.startsAt - b.startsAt);

  for (const { homeTeamId, awayTeamId, result } of played) {
    const extraTime = result.decidedIn !== 'regulation';
    const add = (row, scored, conceded) => {
      const won = scored > conceded;
      row.gp += 1;
      row.gf += scored;
      row.ga += conceded;
      row.diff += scored - conceded;
      if (won) {
        row.w += 1;
        row.pts += extraTime ? points.otWin : points.win;
      } else if (extraTime) {
        row.otl += 1;
        row.pts += points.otLoss;
      } else {
        row.l += 1;
        row.pts += points.loss;
      }
      row.lastFive = [...row.lastFive, won ? 'W' : extraTime ? 'OTL' : 'L'].slice(-5);
    };
    add(rows.get(homeTeamId), result.homeScore, result.awayScore);
    add(rows.get(awayTeamId), result.awayScore, result.homeScore);
  }

  return [...rows.values()].sort((a, b) =>
    b.pts - a.pts || b.w - a.w || b.diff - a.diff || b.gf - a.gf || a.team.name.localeCompare(b.team.name));
}
