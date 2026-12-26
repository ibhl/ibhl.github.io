import { cleanEmail } from '../data/actions.js';
import { StoreError } from '../data/errors.js';
import { DEFAULT_POINTS, POSITIONS } from '../domain/normalize.js';
import { isPlayed } from '../domain/standings.js';
import { formatDay, formatTime, israelToMillis, millisToIsraelInput } from '../domain/time.js';
import { confirmButton, empty, field, heading, run, saveForm, section, segments, select, statusTag, teamName } from '../ui/components.js';
import { h } from '../ui/dom.js';

const TABS = [['schedule', 'Schedule'], ['teams', 'Teams and players'], ['seasons', 'Seasons'], ['members', 'People']];
const invalid = (message) => { throw new StoreError('invalid', message); };
const required = (data, name, label) => String(data.get(name) ?? '').trim() || invalid(`Enter ${label}.`);
const textInput = (name, value = '', props = {}) => h('input', { name, value, maxlength: 60, dir: 'auto', ...props });
const editLink = (ctx, id) => h('a', { class: 'button', href: ctx.here({ edit: id }) }, 'Edit');

export function admin(ctx, tab = 'schedule', id) {
  if (!ctx.isAdmin) return [heading('Admin'), empty('Only league admins can open this page.')];
  const view = { schedule, teams: id ? roster : teams, seasons, members }[tab] ?? schedule;
  return [
    heading('Admin'),
    ctx.season && h('div', { class: 'filters' }, segments('Admin sections', TABS, tab, (t) => ctx.link(`admin/${t}`))),
    ctx.season && !ctx.isCurrent && tab !== 'seasons' && h('p', { class: 'notice' }, 'You’re editing ', h('bdi', {}, ctx.season.name), ', which isn’t the current season.'),
    view(ctx, id),
  ];
}

function schedule(ctx) {
  if (ctx.teams.length < 2) return empty('Add at least two teams before scheduling games. ', h('a', { href: ctx.link('admin/teams') }, 'Add teams'));
  const editing = ctx.games.find((g) => g.id === ctx.query.get('edit'));
  const played = editing && isPlayed(editing);
  const teamOptions = [['', 'Choose a team'], ...ctx.teams.map((t) => [t.id, t.name])];
  const last = [...ctx.games].sort((a, b) => b.startsAt - a.startsAt)[0];
  const teamField = (label, name, value) => field(label, select({ name, value: value ?? '', disabled: played }, teamOptions));

  const form = saveForm({
    submit: editing ? 'Save game' : 'Add game',
    done: editing ? 'Game saved' : 'Game added',
    cancel: editing && ctx.here({ edit: null }),
    after: () => ctx.go(ctx.here({ edit: null })),
    async onsave(data) {
      const homeTeamId = played ? editing.homeTeamId : data.get('home');
      const awayTeamId = played ? editing.awayTeamId : data.get('away');
      if (!homeTeamId || !awayTeamId) invalid('Choose both teams.');
      if (homeTeamId === awayTeamId) invalid('A team can’t play itself.');
      const startsAt = israelToMillis(required(data, 'start', 'a date and time'));
      if (!Number.isFinite(startsAt)) invalid('Enter a valid date and time.');
      const game = {
        id: editing?.id, homeTeamId, awayTeamId, startsAt, rink: String(data.get('rink')).trim(),
        stage: data.get('stage'), status: data.get('status') ?? 'scheduled',
      };
      await (editing ? ctx.store.saveSchedule(ctx.seasonId, game, editing.version) : ctx.store.addGame(ctx.seasonId, game));
    },
  },
  h('h2', {}, editing ? 'Edit game' : 'Add a game'),
  h('div', { class: 'fields' },
    teamField('Home', 'home', editing?.homeTeamId),
    teamField('Away', 'away', editing?.awayTeamId),
    field('Date and time (Israel)', h('input', { type: 'datetime-local', name: 'start', required: true, value: editing ? millisToIsraelInput(editing.startsAt) : '' })),
    field('Rink', textInput('rink', editing?.rink ?? last?.rink ?? '')),
    field('Stage', select({ name: 'stage', value: editing?.stage ?? 'regular' }, [['regular', 'Regular season'], ['playoff', 'Playoff']])),
    editing && !played && field('Status', select({ name: 'status', value: editing.status === 'final' ? 'scheduled' : editing.status },
      [['scheduled', 'Scheduled'], ['postponed', 'Postponed'], ['cancelled', 'Cancelled']]))),
  played && h('p', { class: 'note' }, 'This game has a result, so its teams can’t be changed.'));

  const row = (g) => h('li', {},
    h('div', { class: 'info' }, teamName(ctx.team(g.homeTeamId)), ' v ', teamName(ctx.team(g.awayTeamId)),
      isPlayed(g) && h('b', {}, ` ${g.result.homeScore}–${g.result.awayScore}`),
      h('small', {}, `${formatDay(g.startsAt)}, ${formatTime(g.startsAt)} `, g.rink && h('bdi', {}, g.rink), ' ',
        g.stage === 'playoff' && h('span', { class: 'tag' }, 'Playoff'), ' ', statusTag(g), ' ', g.locked && h('span', { class: 'tag' }, 'Locked'))),
    h('div', { class: 'actions' },
      ctx.canEnterResult(g) && h('a', { class: 'button', href: ctx.link(`result/${g.id}`) }, 'Result'),
      isPlayed(g) && h('button', {
        type: 'button',
        onclick: (e) => run(e.currentTarget, null, () => ctx.store.setLocked(ctx.seasonId, g.id, !g.locked, g.version), g.locked ? 'Game unlocked' : 'Game locked'),
      }, g.locked ? 'Unlock' : 'Lock'),
      editLink(ctx, g.id),
      isPlayed(g)
        ? confirmButton('Clear result', 'Clear it for good?', () => ctx.store.clearResult(ctx.seasonId, g.id, g.version), 'Result cleared')
        : confirmButton('Delete', 'Delete for good?', () => ctx.store.deleteGame(ctx.seasonId, g.id, g.version), 'Game deleted')));
  const games = [...ctx.games].sort((a, b) => a.startsAt - b.startsAt);
  const open = games.filter((g) => !isPlayed(g));
  const done = games.filter(isPlayed).reverse();
  const list = (items, none) => (items.length ? h('ul', { class: 'admin-list' }, items.map(row)) : empty(none));
  return [
    form,
    section('Not played', null, list(open, 'No games waiting to be played.')),
    section('Played', null, h('p', { class: 'note' }, 'Lock a game to stop captains changing its result.'), list(done, 'No results yet.')),
  ];
}

function teams(ctx) {
  const editing = ctx.teamById.get(ctx.query.get('edit'));
  const inGames = (id) => ctx.games.some((g) => g.homeTeamId === id || g.awayTeamId === id);
  return [
    saveForm({
      submit: editing ? 'Save team' : 'Add team',
      cancel: editing && ctx.here({ edit: null }),
      after: () => ctx.go(ctx.here({ edit: null })),
      onsave: (data) => ctx.store.saveTeam(ctx.seasonId, {
        id: editing?.id, name: required(data, 'name', 'a team name'),
        shortName: String(data.get('short')).trim(), colour: data.get('colour'),
      }),
    },
    h('h2', {}, editing ? 'Edit team' : 'Add a team'),
    h('div', { class: 'fields' },
      field('Team name', textInput('name', editing?.name)),
      field('Short name', textInput('short', editing?.shortName, { maxlength: 5 }), 'Up to 5 letters'),
      field('Colour', h('input', { type: 'color', name: 'colour', value: editing?.colour ?? '#1c5a9e' })))),
    ctx.teams.length ? h('ul', { class: 'admin-list' }, ctx.teams.map((t) => h('li', {},
      h('div', { class: 'info' }, teamName(t), h('small', {}, `${t.roster.filter((p) => p.active).length} active players`)),
      h('div', { class: 'actions' },
        h('a', { class: 'button', href: ctx.link(`admin/teams/${t.id}`) }, 'Players'),
        editLink(ctx, t.id),
        inGames(t.id) ? null : confirmButton('Delete', 'Delete team and players?', () => ctx.store.deleteTeam(ctx.seasonId, t.id), 'Team deleted')))))
      : empty('No teams yet. Add the first one above.'),
    h('p', { class: 'note' }, 'A team with games on the schedule can’t be deleted.'),
  ];
}

function roster(ctx, id) {
  const team = ctx.teamById.get(id);
  const back = h('a', { href: ctx.link('admin/teams') }, 'All teams');
  if (!team) return empty('This team isn’t in the selected season. ', back);
  const editing = team.roster.find((p) => p.id === ctx.query.get('edit'));
  const used = new Set(ctx.games.flatMap((g) => [
    ...(g.result?.goals ?? []).flatMap((x) => [x.scorerId, ...x.assistIds]),
    ...(g.result?.penalties ?? []).map((x) => x.playerId),
  ]));
  const others = ctx.teams.filter((t) => t.id !== id);
  const players = [...team.roster].sort((a, b) => b.active - a.active || (a.number ?? 999) - (b.number ?? 999));
  return [
    h('div', { class: 'section-head' }, h('h2', {}, teamName(team)), back),
    saveForm({
      submit: editing ? 'Save player' : 'Add player',
      cancel: editing && ctx.here({ edit: null }),
      after: () => ctx.go(ctx.here({ edit: null })),
      async onsave(data) {
        const number = data.get('number') === '' ? null : Number(data.get('number'));
        if (number !== null && !(Number.isInteger(number) && number >= 0 && number <= 99)) invalid('Player numbers go from 0 to 99.');
        await ctx.store.savePlayer(ctx.seasonId, id, {
          id: editing?.id, name: required(data, 'name', 'the player’s name'), number,
          position: data.get('position'), active: editing ? data.has('active') : true,
        });
      },
    },
    h('h2', {}, editing ? 'Edit player' : 'Add a player'),
    h('div', { class: 'fields' },
      field('Name', textInput('name', editing?.name, { id: 'player-name' })),
      field('Number', h('input', { type: 'number', name: 'number', min: 0, max: 99, inputmode: 'numeric', value: editing?.number ?? '' })),
      field('Position', select({ name: 'position', value: editing?.position ?? 'forward' }, POSITIONS.map((p) => [p, p[0].toUpperCase() + p.slice(1)])))),
    editing && h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'active', checked: editing.active }), 'Active this season')),
    players.length ? h('ul', { class: 'admin-list' }, players.map((p) => h('li', {},
      h('div', { class: 'info' }, h('b', {}, p.number === null ? '' : `${p.number} `, h('bdi', {}, p.name)),
        h('small', {}, p.position, !p.active && ' · Inactive')),
      h('div', { class: 'actions' },
        editLink(ctx, p.id),
        others.length > 0 && select({
          'aria-label': `Move ${p.name} to another team`, value: '',
          onchange: (e) => run(e.currentTarget, null, () => ctx.store.movePlayer(ctx.seasonId, id, e.target.value, p.id), 'Player moved'),
        }, [['', 'Move to…'], ...others.map((t) => [t.id, t.name])]),
        !used.has(p.id) && confirmButton('Remove', 'Remove for good?', () => ctx.store.removePlayer(ctx.seasonId, id, p.id), 'Player removed')))))
      : empty('No players yet. Add the first one above.'),
    h('p', { class: 'note' }, 'Players with goals, assists or penalties can’t be removed. Make them inactive instead.'),
  ];
}

function seasons(ctx) {
  const editing = ctx.seasons.find((s) => s.id === ctx.query.get('edit'));
  const points = editing?.points ?? ctx.season?.points ?? DEFAULT_POINTS;
  const pointsField = (label, name) => field(label, h('input', { type: 'number', name, min: 0, max: 10, inputmode: 'numeric', value: points[name] }));
  return [
    saveForm({
      submit: editing ? 'Save season' : 'Create season',
      done: editing ? 'Season saved' : 'Season created',
      cancel: editing && ctx.here({ edit: null }),
      after: () => ctx.go(ctx.here({ edit: null })),
      async onsave(data) {
        const season = { name: required(data, 'name', 'a season name'), startsOn: required(data, 'startsOn', 'a start date'), points: {} };
        for (const key of Object.keys(DEFAULT_POINTS)) {
          const n = data.get(key) === '' ? NaN : Number(data.get(key));
          if (!Number.isInteger(n) || n < 0 || n > 10) invalid('Points must be whole numbers from 0 to 10.');
          season.points[key] = n;
        }
        if (editing) return ctx.store.updateSeason(editing.id, season);
        const id = await ctx.store.createSeason(season, data.get('copy') || null);
        if (!ctx.currentSeasonId) await ctx.store.setCurrentSeason(id);
      },
    },
    h('h2', {}, editing ? 'Edit season' : ctx.seasons.length ? 'Start a new season' : 'Create the first season'),
    h('div', { class: 'fields' },
      field('Name', textInput('name', editing?.name, { placeholder: '2026/27' })),
      field('Starts on', h('input', { type: 'date', name: 'startsOn', value: editing?.startsOn ?? '' })),
      !editing && ctx.seasons.length > 0 && field('Copy teams and players from',
        select({ name: 'copy', value: ctx.currentSeasonId ?? '' }, [['', 'Don’t copy'], ...ctx.seasons.map((s) => [s.id, s.name])]))),
    h('fieldset', {}, h('legend', {}, 'Points for each result'), h('div', { class: 'fields' },
      pointsField('Win', 'win'), pointsField('Overtime or shootout win', 'otWin'),
      pointsField('Overtime or shootout loss', 'otLoss'), pointsField('Regulation loss', 'loss')))),
    h('ul', { class: 'admin-list' }, [...ctx.seasons].sort((a, b) => b.startsOn.localeCompare(a.startsOn)).map((s) => h('li', {},
      h('div', { class: 'info' }, h('b', {}, h('bdi', {}, s.name)), ' ', s.id === ctx.currentSeasonId && h('span', { class: 'tag' }, 'Current'), h('small', {}, `Starts ${s.startsOn}`)),
      h('div', { class: 'actions' },
        s.id !== ctx.currentSeasonId && h('button', {
          type: 'button', onclick: (e) => run(e.currentTarget, null, () => ctx.store.setCurrentSeason(s.id), 'Current season changed'),
        }, 'Make current'),
        editLink(ctx, s.id))))),
    h('p', { class: 'note' }, 'Visitors see the current season first. Captains can only enter results in the current season.'),
  ];
}

function members(ctx) {
  if (!ctx.members) return empty('Loading people…');
  const editing = ctx.members.find((m) => m.email === ctx.query.get('edit') && m.email !== ctx.user.email);
  const teamList = (m) => m.teamIds.map((t) => ctx.teamById.get(t)?.name).filter(Boolean).join(', ') || 'No team yet';
  return [
    saveForm({
      submit: editing ? 'Save person' : 'Give access',
      cancel: editing && ctx.here({ edit: null }),
      after: () => ctx.go(ctx.here({ edit: null })),
      async onsave(data) {
        const email = editing?.email ?? cleanEmail(required(data, 'email', 'an email address'));
        if (!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(email)) invalid('Enter a full email address.');
        if (email === ctx.user.email) invalid('You can’t change your own access. Ask another admin.');
        if (!editing && ctx.members.some((m) => m.email === email)) invalid('This person already has access. Edit them below.');
        const role = data.get('role');
        // Keep teams from other seasons, which have no checkbox here.
        const elsewhere = (editing?.teamIds ?? []).filter((t) => !ctx.teamById.has(t));
        const teamIds = [...data.getAll('team'), ...elsewhere];
        if (role === 'captain' && !teamIds.length) invalid('Choose at least one team for this captain.');
        await ctx.store.saveMember({ email, name: required(data, 'name', 'a name'), role, teamIds });
      },
    },
    h('h2', {}, editing ? 'Edit access' : 'Give someone access'),
    h('div', { class: 'fields' },
      field('Name', textInput('name', editing?.name)),
      editing ? h('p', {}, editing.email)
        : field('Google account email', h('input', { type: 'email', name: 'email', autocomplete: 'off' }), 'They sign in with this account'),
      field('Role', select({ name: 'role', value: editing?.role ?? 'captain' }, [['captain', 'Captain: enters results for their teams'], ['admin', 'Admin: manages everything']]))),
    h('fieldset', {}, h('legend', {}, 'Captain of'), h('div', { class: 'checks' }, ctx.teams.map((t) =>
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'team', value: t.id, checked: editing?.teamIds.includes(t.id) }), h('bdi', {}, t.name)))))),
    h('ul', { class: 'admin-list' }, ctx.members.map((m) => h('li', {},
      h('div', { class: 'info' }, h('b', {}, h('bdi', {}, m.name || m.email)), h('small', {}, m.email), h('small', {}, m.role === 'admin' ? 'Admin' : `Captain · ${teamList(m)}`)),
      m.email === ctx.user.email ? h('small', {}, 'You')
        : h('div', { class: 'actions' }, editLink(ctx, m.email),
          confirmButton('Remove access', 'Remove access?', () => ctx.store.deleteMember(m.email), 'Access removed'))))),
    h('p', { class: 'note' }, 'Email addresses are only visible to admins.'),
  ];
}
