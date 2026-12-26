import { DEFAULT_POINTS } from '../domain/normalize.js';

// Made-up teams, people and results. Always the same, apart from dates, which follow today.
const TEAMS = [
  ['falafel', 'Falafel Flyers', 'FLY', '#2f7d4f'],
  ['deadsea', 'Dead Sea Floaters', 'DSF', '#1d7f9c'],
  ['negev', 'Negev Icebergs', 'NEG', '#c8622d'],
  ['carmel', 'Carmel Crashers', 'CAR', '#8b2f4b'],
  ['jaffa', 'Jaffa Zambonis', 'JAF', '#5a4fa3'],
  ['galil', 'Galilee Growlers', 'GAL', '#a67c00'],
];
const FIRST = ['Amit', 'Noa', 'Yossi', 'Dana', 'Eitan', 'Maya', 'Omer', 'Tal', 'Roni', 'Gil', 'Shira', 'Ido'];
const LAST = ['Demo', 'Sample', 'Puckman', 'Slapshot', 'Icing', 'Bluelin', 'Hattrick', 'Faceoff', 'Zamboni', 'Topshelf'];
const INFRACTIONS = ['Tripping', 'Hooking', 'Slashing', 'Interference', 'Too many beers'];
const RINKS = ['Demo Rink North', 'Demo Rink South'];
const HOUR = 3600_000;
const DAY = 24 * HOUR;

export function buildDemoData(now) {
  let seed = 7;
  const random = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };

  const rosters = new Map(TEAMS.map(([id], t) => [id, Array.from({ length: 10 }, (_, i) => ({
    id: `${id}-${i}`,
    name: `${FIRST[(t * 5 + i) % FIRST.length]} ${LAST[(t * 3 + i * 7) % LAST.length]}`,
    number: i === 0 ? 1 : ((t * 13 + i * 9) % 90) + 2,
    position: i === 0 ? 'goalie' : i < 4 ? 'defence' : 'forward',
    active: true,
  }))]));

  const makeResult = (home, away) => {
    let homeScore = 1 + random(6);
    let awayScore = 1 + random(6);
    let decidedIn = 'regulation';
    if (homeScore === awayScore) {
      decidedIn = random(2) ? 'overtime' : 'shootout';
      if (random(2)) homeScore += 1; else awayScore += 1;
    }
    const shootout = decidedIn === 'shootout';
    const goals = [];
    for (const [teamId, mine, other] of [[home, homeScore, awayScore], [away, awayScore, homeScore]]) {
      const skaters = rosters.get(teamId).slice(1);
      const count = shootout && mine > other ? mine - 1 : mine;
      for (let i = 0; i < count; i++) {
        const s = random(skaters.length);
        const winner = decidedIn === 'overtime' && mine > other && i === count - 1;
        goals.push({
          teamId,
          scorerId: skaters[s].id,
          assistIds: Array.from({ length: random(3) }, (_, a) => skaters[(s + 2 + a * 3) % skaters.length].id),
          period: winner ? 4 : 1 + random(3),
          time: `${String(random(winner ? 5 : 15)).padStart(2, '0')}:${String(random(60)).padStart(2, '0')}`,
        });
      }
    }
    goals.sort((a, b) => a.period - b.period || a.time.localeCompare(b.time));
    const penalties = Array.from({ length: random(5) }, () => {
      const teamId = random(2) ? home : away;
      return { teamId, playerId: rosters.get(teamId)[1 + random(9)].id, minutes: 2, infraction: INFRACTIONS[random(5)], period: 1 + random(3) };
    });
    return { homeScore, awayScore, decidedIn, goals, penalties };
  };

  // Round robin: 10 weeks, 3 games a week, the first 7 weeks played.
  const docs = new Map();
  const today = Math.floor(now / DAY) * DAY;
  const ids = TEAMS.map(([id]) => id);
  for (let week = 0; week < 10; week++) {
    const rotated = [ids[0], ...Array.from({ length: 5 }, (_, i) => ids[1 + ((i + week) % 5)])];
    for (let g = 0; g < 3; g++) {
      const pair = [rotated[g], rotated[5 - g]];
      const [home, away] = week % 2 ? pair : pair.reverse();
      const startsAt = today + (week - 7) * 7 * DAY + 3 * DAY + 18 * HOUR + g * 1.25 * HOUR;
      const played = week < 7;
      docs.set(`seasons/demo/games/w${week}g${g}`, {
        homeTeamId: home, awayTeamId: away, startsAt, rink: RINKS[g % 2], stage: 'regular',
        status: played ? 'final' : 'scheduled', locked: week < 5, version: 1, updatedAt: null,
        result: played ? makeResult(home, away) : null,
      });
    }
  }

  const year = new Date(now).getUTCFullYear();
  docs.set('config/league', { currentSeasonId: 'demo' });
  docs.set('seasons/demo', { name: 'Demo season', startsOn: `${year}-01-01`, points: DEFAULT_POINTS });
  for (const [id, name, shortName, colour] of TEAMS) {
    docs.set(`seasons/demo/teams/${id}`, { name, shortName, colour, roster: rosters.get(id) });
  }
  docs.set('members/admin@example.com', { name: 'Demo admin', role: 'admin', teamIds: [] });
  docs.set('members/captain@example.com', { name: 'Demo captain', role: 'captain', teamIds: ['falafel'] });
  return docs;
}
