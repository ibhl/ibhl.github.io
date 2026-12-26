import { isPlayed } from '../domain/standings.js';
import { formatDay, formatTime } from '../domain/time.js';
import { validateResult } from '../domain/validate.js';
import { StoreError } from '../data/errors.js';
import { empty, field, gameList, heading, saveForm, section, select, teamName } from '../ui/components.js';
import { h } from '../ui/dom.js';
import { notFound } from './public.js';

const needSignIn = (ctx) => [heading('Enter results'), empty(ctx.user
  ? 'Your account can’t enter results yet. Ask an admin for access.' : 'Sign in to enter results.')];

export function myGames(ctx) {
  if (!ctx.member) return needSignIn(ctx);
  const byStart = (a, b) => a.startsAt - b.startsAt;
  const games = ctx.games.filter(ctx.canEnterResult).sort(byStart);
  const waiting = games.filter((g) => !isPlayed(g) && g.startsAt <= Date.now());
  const upcoming = games.filter((g) => !isPlayed(g) && g.startsAt > Date.now());
  const entered = games.filter(isPlayed).reverse();
  const href = (g) => ctx.link(`result/${g.id}`);
  return [
    heading(ctx.isAdmin ? 'Enter results' : 'My games'),
    !ctx.isAdmin && !ctx.isCurrent && h('p', { class: 'notice' }, 'Captains can only change results in the current season.'),
    section('Waiting for a result', null, gameList(ctx, waiting, 'Nothing is waiting. All results are in.', href)),
    h('div', { class: 'columns' },
      section('Entered, can still be corrected', null, gameList(ctx, entered, 'No results to correct.', href)),
      section('Upcoming', null, gameList(ctx, upcoming, 'No upcoming games.', href))),
  ];
}

const GUEST = '*guest';
const NONE = '*none';
const PERIODS = [['', 'Not recorded'], ['1', '1st'], ['2', '2nd'], ['3', '3rd'], ['4', 'Overtime']];

function playerSelect(ctx, { teamId, value, optional, onchange }) {
  const option = (p) => h('option', { value: p.id }, p.number === null ? p.name : `${p.number} ${p.name}`);
  const usable = (team) => team.roster.filter((p) => p.active || p.id === value)
    .sort((a, b) => (a.number ?? 999) - (b.number ?? 999));
  const others = ctx.teams.filter((t) => t.id !== teamId);
  const known = !value || ctx.teams.some((t) => t.roster.some((p) => p.id === value));
  return h('select', {
    value: value === null ? GUEST : value === undefined ? NONE : value,
    onchange: ({ target: { value: v } }) => onchange(v === GUEST ? null : v === NONE ? undefined : v),
  },
  optional ? h('option', { value: NONE }, 'None') : h('option', { value: '' }, 'Choose a player'),
  !known && h('option', { value }, 'Unknown player'),
  h('optgroup', { label: ctx.team(teamId).name }, usable(ctx.team(teamId)).map(option)),
  h('option', { value: GUEST }, 'Guest (not in the league)'),
  others.map((t) => h('optgroup', { label: `Substitute from ${t.name}` }, usable(t).map(option))));
}

export function resultForm(ctx, id) {
  if (!ctx.member) return needSignIn(ctx);
  const game = ctx.games.find((g) => g.id === id);
  if (!game) return notFound(ctx, 'This game isn’t in the selected season.');
  if (!ctx.canEnterResult(game)) {
    return [heading('Enter result'), empty(
      game.locked ? 'An admin has locked this game. Ask them if the result needs correcting.'
        : ['postponed', 'cancelled'].includes(game.status) ? 'This game is postponed or cancelled. Set it back to scheduled first.'
          : 'You can only enter results for your own team’s games in the current season.')];
  }

  const old = game.result;
  // assists: two slots; undefined = none, null = guest
  const goals = (old?.goals ?? []).map((g) => ({ ...g, assists: [g.assistIds[0], g.assistIds[1]] }));
  const penalties = structuredClone(old?.penalties ?? []);
  const sides = [game.homeTeamId, game.awayTeamId].map(ctx.team);
  const teamOptions = sides.map((t) => [t.id, t.name]);
  const input = (props) => h('input', { type: 'number', min: 0, max: 99, inputmode: 'numeric', required: true, ...props });
  const scores = [
    input({ id: 'home-score', value: old?.homeScore ?? '' }),
    input({ id: 'away-score', value: old?.awayScore ?? '' }),
  ];
  const decided = select({ value: old?.decidedIn ?? 'regulation' },
    [['regulation', 'Regulation time'], ['overtime', 'Overtime'], ['shootout', 'Shootout']]);
  const goalBox = h('div');
  const penaltyBox = h('div');
  const noteBox = h('p', { class: 'note', role: 'status' });

  const current = () => ({
    homeScore: scores[0].value === '' ? NaN : Number(scores[0].value),
    awayScore: scores[1].value === '' ? NaN : Number(scores[1].value),
    decidedIn: decided.value,
    goals: goals.map((g) => ({
      teamId: g.teamId, scorerId: g.scorerId, assistIds: g.assists.filter((a) => a !== undefined), period: g.period, time: g.time.trim(),
    })),
    penalties: penalties.map((p) => ({ ...p, infraction: p.infraction.trim() })),
  });
  const changed = () => {
    form.dataset.dirty = 'yes';
    noteBox.textContent = validateResult(game, current()).notes.join(' ');
  };
  const periodSelect = (item) => select({
    value: item.period === null ? '' : String(item.period),
    onchange: (e) => { item.period = e.target.value ? Number(e.target.value) : null; },
  }, PERIODS);
  const entry = (title, list, i, draw, ...fields) => h('div', { class: 'entry', role: 'group', 'aria-label': `${title} ${i + 1}` },
    h('div', { class: 'entry-head' }, h('b', {}, `${title} ${i + 1}`),
      h('button', { type: 'button', 'aria-label': `Remove ${title.toLowerCase()} ${i + 1}`, onclick: () => { list.splice(i, 1); draw(); changed(); } }, 'Remove')),
    h('div', { class: 'fields' }, fields));
  const teamSelect = (item, draw) => select({
    value: item.teamId, onchange: (e) => { item.teamId = e.target.value; draw(); changed(); },
  }, teamOptions);

  const drawGoals = () => goalBox.replaceChildren(...goals.map((g, i) => entry('Goal', goals, i, drawGoals,
    field('Team', teamSelect(g, drawGoals)),
    field('Scorer', playerSelect(ctx, { teamId: g.teamId, value: g.scorerId, onchange: (v) => { g.scorerId = v; } })),
    ...[0, 1].map((n) => field(n ? 'Second assist' : 'First assist',
      playerSelect(ctx, { teamId: g.teamId, value: g.assists[n], optional: true, onchange: (v) => { g.assists[n] = v; } }))),
    field('Period', periodSelect(g)),
    field('Time', h('input', { value: g.time, placeholder: '12:34', maxlength: 5, oninput: (e) => { g.time = e.target.value; } })))));
  const drawPenalties = () => penaltyBox.replaceChildren(...penalties.map((p, i) => entry('Penalty', penalties, i, drawPenalties,
    field('Team', teamSelect(p, drawPenalties)),
    field('Player', playerSelect(ctx, { teamId: p.teamId, value: p.playerId, onchange: (v) => { p.playerId = v; } })),
    field('Minutes', h('input', { type: 'number', min: 1, max: 60, inputmode: 'numeric', value: p.minutes, oninput: (e) => { p.minutes = Number(e.target.value); } })),
    field('Reason', h('input', { value: p.infraction, maxlength: 60, oninput: (e) => { p.infraction = e.target.value; } })),
    field('Period', periodSelect(p)))));

  const step = (i, by) => h('button', {
    type: 'button', 'aria-label': `${by > 0 ? 'Add a goal to' : 'Take a goal from'} ${sides[i].name}`,
    onclick: () => { scores[i].value = Math.min(99, Math.max(0, Number(scores[i].value || 0) + by)); changed(); },
  }, by > 0 ? '+' : '−');
  const addButtons = (label, list, draw, blank) => h('div', { class: 'actions' }, sides.map((t) => h('button', {
    type: 'button',
    onclick: () => {
      list.push(blank(t.id));
      draw();
      changed();
      (list === goals ? goalBox : penaltyBox).lastElementChild.querySelectorAll('select')[1].focus();
    },
  }, `${label}: `, h('bdi', {}, t.shortName || t.name))));

  const form = saveForm({
    submit: 'Save result',
    done: 'Result saved',
    cancel: ctx.link(`game/${id}`),
    after: () => ctx.go(ctx.link(`game/${id}`)),
    async onsave() {
      const result = current();
      const { errors } = validateResult(game, result);
      if (errors.length) throw new StoreError('invalid', errors.join(' '));
      await ctx.store.saveResult(ctx.seasonId, id, result, game.version);
    },
  },
  h('div', { class: 'score-entry' }, sides.map((t, i) => h('div', {},
    h('label', { for: scores[i].id }, teamName(t)),
    h('div', { class: 'stepper' }, step(i, -1), scores[i], step(i, 1))))),
  h('div', { class: 'fields' }, field('Decided in', decided)),
  h('fieldset', {}, h('legend', {}, 'Goals (optional)'), goalBox,
    addButtons('Add goal', goals, drawGoals, (teamId) => ({ teamId, scorerId: '', assists: [undefined, undefined], period: null, time: '' }))),
  h('fieldset', {}, h('legend', {}, 'Penalties (optional)'), penaltyBox,
    addButtons('Add penalty', penalties, drawPenalties, (teamId) => ({ teamId, playerId: '', minutes: 2, infraction: '', period: null }))),
  noteBox);
  form.noValidate = true; // our own messages explain more than the browser's
  form.addEventListener('input', changed);
  drawGoals();
  drawPenalties();

  return [
    heading(old ? 'Edit result' : 'Enter result'),
    h('p', { class: 'note' }, `${formatDay(game.startsAt)}, ${formatTime(game.startsAt)}. The score is enough. Add goals and penalties if you have them.`),
    form,
  ];
}
