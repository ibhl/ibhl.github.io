const isScore = (n) => Number.isInteger(n) && n >= 0 && n <= 99;

/** Errors block saving; notes don't. An empty-string player id means "not chosen yet". */
export function validateResult(game, result) {
  const errors = [];
  const notes = [];
  const { homeScore, awayScore, decidedIn, goals, penalties } = result;

  if (!isScore(homeScore) || !isScore(awayScore)) {
    errors.push('Enter both scores as whole numbers from 0 to 99.');
  } else if (homeScore === awayScore) {
    errors.push('A finished game needs a winner. The scores are level.');
  } else {
    if (decidedIn !== 'regulation' && Math.abs(homeScore - awayScore) !== 1) {
      errors.push('A game decided in overtime or a shootout is won by one goal.');
    }
    // The shootout winner's extra goal has no scorer.
    const bonus = (mine, other) => (decidedIn === 'shootout' && mine > other ? 1 : 0);
    const sides = [
      ['home', game.homeTeamId, homeScore - bonus(homeScore, awayScore)],
      ['away', game.awayTeamId, awayScore - bonus(awayScore, homeScore)],
    ];
    let missing = 0;
    for (const [side, teamId, expected] of sides) {
      const listed = goals.filter((g) => g.teamId === teamId).length;
      if (listed > expected) {
        errors.push(`The ${side} team has ${listed} goals listed, but the score allows ${expected}.`);
      }
      missing += Math.max(0, expected - listed);
    }
    if (missing) notes.push(`${missing} of ${sides[0][2] + sides[1][2]} goals are not listed yet.`);
  }

  goals.forEach((goal, i) => {
    const label = `Goal ${i + 1}`;
    if (goal.scorerId === '' || goal.assistIds.includes('')) {
      errors.push(`${label}: choose a player.`);
      return;
    }
    const named = [goal.scorerId, ...goal.assistIds].filter((id) => id !== null);
    if (new Set(named).size !== named.length) errors.push(`${label}: the same player is listed twice.`);
  });

  penalties.forEach((penalty, i) => {
    const label = `Penalty ${i + 1}`;
    if (penalty.playerId === '') errors.push(`${label}: choose a player.`);
    if (!Number.isInteger(penalty.minutes) || penalty.minutes < 1 || penalty.minutes > 60) {
      errors.push(`${label}: minutes must be from 1 to 60.`);
    }
  });

  return { errors, notes };
}
