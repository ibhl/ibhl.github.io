import { computeStandings, isPlayed } from '../domain/standings.js';
import { computePlayerStats } from '../domain/stats.js';
import { formatLongDay, formatDay, formatTime } from '../domain/time.js';
import {
  dataTable, decidedTag, empty, gameList, heading, section, stagePicker, standingsTable, statusTag, teamFilter, teamLink, teamName,
} from '../ui/components.js';
import { h } from '../ui/dom.js';

const byStart = (a, b) => a.startsAt - b.startsAt;
const isOver = (g) => isPlayed(g) || (g.status === 'cancelled' && g.startsAt < Date.now());
const upcomingGames = (games) => games.filter((g) => !isOver(g)).sort(byStart);
const pastGames = (games) => games.filter(isOver).sort((a, b) => byStart(b, a));
const more = (href, text) => h('a', { href }, text);
const stageOf = (ctx) => (ctx.query.get('stage') === 'playoff' ? 'playoff' : 'regular');

function scoreboard(ctx, game) {
  const played = isPlayed(game);
  const side = (id, score) => h('div', { class: 'board-side' },
    teamLink(ctx, ctx.team(id)), h('strong', { class: 'digits' }, played ? String(score) : '–'));
  return h('div', { class: 'board' },
    side(game.homeTeamId, game.result?.homeScore),
    h('div', { class: 'board-mid' },
      h('span', {}, played ? 'Final' : 'Face-off'),
      h('b', {}, played ? formatDay(game.startsAt) : formatTime(game.startsAt)),
      h('span', {}, played ? decidedTag(game.result) : statusTag(game) ?? formatDay(game.startsAt)),
      game.rink && h('bdi', {}, game.rink)),
    side(game.awayTeamId, game.result?.awayScore));
}

const scorerColumns = (ctx, withTeam = true) => [
  { label: 'Player', cell: (s) => h('span', { class: 'player' }, h('bdi', {}, s.player.name), withTeam && h('small', {}, h('bdi', {}, s.team.name))) },
  { label: 'G', title: 'Goals', sort: 'goals', num: true, cell: (s) => String(s.goals) },
  { label: 'A', title: 'Assists', sort: 'assists', num: true, cell: (s) => String(s.assists) },
  { label: 'Pts', title: 'Points', sort: 'points', num: true, strong: true, cell: (s) => String(s.points) },
  { label: 'PIM', title: 'Penalty minutes', sort: 'pim', num: true, cell: (s) => String(s.pim) },
];

export function home(ctx) {
  const results = pastGames(ctx.games).filter(isPlayed);
  const next = upcomingGames(ctx.games).filter((g) => g.status === 'scheduled' && g.startsAt > Date.now() - 3 * 3600_000);
  const featured = results[0] ?? next[0];
  const scorers = computePlayerStats(ctx.teams, ctx.games, 'regular').filter((s) => s.points > 0).slice(0, 5);
  return [
    h('h1', { class: 'sr', tabindex: '-1' }, 'Israel Beer Hockey League'),
    featured && h('section', { class: 'hero' },
      h('div', { class: 'section-head' }, h('h2', {}, results[0] ? 'Latest result' : 'Next game'), more(ctx.link(`game/${featured.id}`), 'Game details')),
      scoreboard(ctx, featured)),
    h('div', { class: 'columns' },
      h('div', {},
        section('Next games', more(ctx.link('schedule'), 'Full schedule'), gameList(ctx, next.slice(0, 4), 'No games are scheduled yet.')),
        section('Results', more(ctx.link('schedule'), 'All results'), gameList(ctx, results.slice(1, 5), 'Earlier results will appear here.'))),
      h('div', {},
        section('Table', more(ctx.link('table'), 'Full table'), ctx.teams.length
          ? standingsTable(ctx, computeStandings(ctx.teams, ctx.games, ctx.season.points), true) : empty('No teams have joined this season yet.')),
        section('Top scorers', more(ctx.link('stats'), 'All statistics'), scorers.length
          ? dataTable('Top scorers', scorerColumns(ctx).slice(0, 4), scorers) : empty('No goals recorded yet.')))),
  ];
}

export function table(ctx) {
  const p = ctx.season.points;
  return [
    heading('Table'),
    ctx.teams.length ? standingsTable(ctx, computeStandings(ctx.teams, ctx.games, p)) : empty('No teams have joined this season yet.'),
    h('p', { class: 'note' },
      `Win ${p.win}, overtime or shootout win ${p.otWin}, overtime or shootout loss ${p.otLoss}, regulation loss ${p.loss}. `,
      'Level teams are ranked by wins, goal difference, then goals scored. Regular season only.'),
  ];
}

export function schedule(ctx) {
  const team = ctx.query.get('team');
  const games = ctx.games.filter((g) => g.stage === stageOf(ctx) && (!team || g.homeTeamId === team || g.awayTeamId === team));
  return [
    heading('Schedule and results'),
    h('div', { class: 'filters' }, stagePicker(ctx), teamFilter(ctx)),
    h('div', { class: 'columns' },
      section('Upcoming', null, gameList(ctx, upcomingGames(games), 'No upcoming games.')),
      section('Results', null, gameList(ctx, pastGames(games), 'No results yet.'))),
    h('p', { class: 'note' }, 'All times are Israel time.'),
  ];
}

export function teams(ctx) {
  const rows = new Map(computeStandings(ctx.teams, ctx.games, ctx.season.points).map((r, i) => [r.team.id, { ...r, rank: i + 1 }]));
  return [
    heading('Teams'),
    ctx.teams.length
      ? h('ul', { class: 'team-grid' }, ctx.teams.map((t) => {
        const r = rows.get(t.id);
        return h('li', {}, h('a', { href: ctx.link(`team/${t.id}`), '--team': t.colour },
          h('strong', {}, h('bdi', {}, t.name)),
          h('span', {}, `#${r.rank} · ${r.w}–${r.l}–${r.otl} · ${r.pts} pts`)));
      }))
      : empty('No teams have joined this season yet.'),
  ];
}

export function team(ctx, id) {
  const t = ctx.teamById.get(id);
  if (!t) return notFound(ctx, 'This team isn’t in the selected season.');
  const rows = computeStandings(ctx.teams, ctx.games, ctx.season.points);
  const rank = rows.findIndex((r) => r.team.id === id);
  const r = rows[rank];
  const stats = computePlayerStats(ctx.teams, ctx.games, stageOf(ctx))
    .filter((s) => s.team.id === id && (s.player.active || s.points || s.pim));
  const games = ctx.games.filter((g) => g.homeTeamId === id || g.awayTeamId === id);
  const position = { forward: 'F', defence: 'D', goalie: 'G' };
  return [
    h('div', { class: 'team-head', '--team': t.colour },
      h('h1', { tabindex: '-1' }, h('bdi', {}, t.name)),
      h('p', {}, `#${rank + 1} in the table · ${r.w} wins, ${r.l} losses, ${r.otl} overtime losses · ${r.pts} points`)),
    section('Players', null, h('div', { class: 'filters' }, stagePicker(ctx)), stats.length
      ? dataTable(`${t.name} players`, [
        { label: 'No.', num: true, cell: (s) => (s.player.number === null ? '' : String(s.player.number)) },
        ...scorerColumns(ctx, false).slice(0, 1),
        { label: 'Pos', title: 'Position', cell: (s) => h('abbr', { title: s.player.position }, position[s.player.position]) },
        ...scorerColumns(ctx, false).slice(1).map(({ sort, ...c }) => c),
      ], stats) : empty('No players on the roster yet.')),
    h('div', { class: 'columns' },
      section('Upcoming', null, gameList(ctx, upcomingGames(games), 'No upcoming games.')),
      section('Results', null, gameList(ctx, pastGames(games), 'No results yet.'))),
  ];
}

export function game(ctx, id) {
  const g = ctx.games.find((x) => x.id === id);
  if (!g) return notFound(ctx, 'This game isn’t in the selected season.');
  const period = (n) => (n === 4 ? 'Overtime' : n ? `Period ${n}` : 'Period not recorded');
  const goals = g.result?.goals ?? [];
  const periods = [...new Set(goals.map((x) => x.period))].sort((a, b) => (a ?? 9) - (b ?? 9));
  return [
    heading(h('span', {}, h('bdi', {}, ctx.team(g.homeTeamId).name), ' v ', h('bdi', {}, ctx.team(g.awayTeamId).name)),
      ctx.canEnterResult(g) && h('a', { class: 'button primary', href: ctx.link(`result/${g.id}`) }, isPlayed(g) ? 'Edit result' : 'Enter result')),
    h('p', { class: 'note' }, `${formatLongDay(g.startsAt)}, ${formatTime(g.startsAt)}`, g.stage === 'playoff' && ' · Playoff'),
    scoreboard(ctx, g),
    isPlayed(g) && h('div', { class: 'columns' },
      section('Goals', null, goals.length ? periods.map((p) => [
        h('h3', {}, period(p)),
        h('ul', { class: 'events' }, goals.filter((x) => x.period === p).map((x) => h('li', {},
          h('span', { class: 'time' }, x.time || '–'),
          h('span', {},
            h('b', {}, h('bdi', {}, ctx.playerName(x.scorerId))), ' ', teamName(ctx.team(x.teamId)),
            h('small', {}, x.assistIds.length ? ['Assists: ', x.assistIds.map((a, i) => [i > 0 && ', ', h('bdi', {}, ctx.playerName(a))])] : 'Unassisted'))))),
      ]) : empty('Scorers weren’t recorded.')),
      section('Penalties', null, g.result.penalties.length
        ? h('ul', { class: 'events' }, g.result.penalties.map((x) => h('li', {},
          h('span', { class: 'time' }, `${x.minutes} min`),
          h('span', {}, h('b', {}, h('bdi', {}, ctx.playerName(x.playerId))), ' ', teamName(ctx.team(x.teamId)),
            h('small', {}, [x.infraction, x.period && period(x.period)].filter(Boolean).join(', '))))))
        : empty('No penalties recorded.'))),
    g.updatedAt && h('p', { class: 'note' }, `Last updated ${formatDay(g.updatedAt)}, ${formatTime(g.updatedAt)}.`),
  ];
}

export function stats(ctx) {
  const teamId = ctx.query.get('team');
  const sort = ['goals', 'assists', 'pim'].includes(ctx.query.get('sort')) ? ctx.query.get('sort') : 'points';
  const rows = computePlayerStats(ctx.teams, ctx.games, stageOf(ctx))
    .filter((s) => (!teamId || s.team.id === teamId) && (s.player.active || s.points || s.pim))
    .sort((a, b) => b[sort] - a[sort]);
  return [
    heading('Statistics'),
    h('div', { class: 'filters' }, stagePicker(ctx), teamFilter(ctx)),
    rows.length
      ? dataTable('Player statistics', [{ label: '#', num: true, cell: (_, i) => String(i + 1) }, ...scorerColumns(ctx)], rows,
        { sorted: sort, onsort: (s) => ctx.go(ctx.here({ sort: s === 'points' ? null : s })) })
      : empty('No players to show yet.'),
    h('p', { class: 'note' }, 'Select a column heading to sort. A player’s points for any team count on one line, under the team whose roster they’re on.'),
  ];
}

export const notFound = (ctx, message = 'There’s no page at this address.') =>
  [heading('Not found'), empty(message, ' ', h('a', { href: ctx.link('') }, 'Go to the home page'))];
