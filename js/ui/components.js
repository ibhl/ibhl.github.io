import { describeError, StoreError } from '../data/errors.js';
import { formatDay, formatTime } from '../domain/time.js';
import { isPlayed } from '../domain/standings.js';
import { h, toast } from './dom.js';

export const empty = (...content) => h('p', { class: 'empty' }, ...content);
export const heading = (title, ...extra) => h('div', { class: 'page-head' }, h('h1', { tabindex: '-1' }, title), ...extra);
export const section = (title, link, ...content) =>
  h('section', {}, h('div', { class: 'section-head' }, h('h2', {}, title), link), ...content);

export const teamName = (team) =>
  h('span', { class: 'team', '--team': team.colour }, h('bdi', {}, team.name));
export const teamLink = (ctx, team) =>
  ctx.teamById.has(team.id) ? h('a', { href: ctx.link(`team/${team.id}`), class: 'plain' }, teamName(team)) : teamName(team);

const DECIDED = { regulation: '', overtime: 'OT', shootout: 'SO' };
export const decidedTag = (result) => DECIDED[result.decidedIn] && h('span', { class: 'tag' }, DECIDED[result.decidedIn]);
export const statusTag = (game) =>
  ({ postponed: h('span', { class: 'tag warn' }, 'Postponed'), cancelled: h('span', { class: 'tag warn' }, 'Cancelled') })[game.status];

export function gameRow(ctx, game, href = ctx.link(`game/${game.id}`)) {
  const home = ctx.team(game.homeTeamId);
  const away = ctx.team(game.awayTeamId);
  const played = isPlayed(game);
  const side = (team, mine, other) => h('span', { class: played && mine < other ? 'side lost' : 'side' },
    teamName(team), played && h('b', { class: 'score' }, String(mine)));
  return h('li', {}, h('a', { class: 'game', href },
    h('span', { class: 'when' }, h('b', {}, formatDay(game.startsAt)), h('span', {}, formatTime(game.startsAt))),
    h('span', { class: 'sides' },
      side(home, game.result?.homeScore, game.result?.awayScore),
      side(away, game.result?.awayScore, game.result?.homeScore)),
    h('span', { class: 'meta' },
      game.rink && h('bdi', {}, game.rink),
      game.stage === 'playoff' && h('span', { class: 'tag' }, 'Playoff'),
      played ? decidedTag(game.result) : statusTag(game))));
}
export const gameList = (ctx, games, none, href) => games.length
  ? h('ul', { class: 'games' }, games.map((g) => gameRow(ctx, g, href?.(g))))
  : empty(none);

/** columns: [{ label, title, cell(row), num, optional, strong, sort }] */
export function dataTable(caption, columns, rows, { sorted, onsort } = {}) {
  const cls = (c) => [c.num && 'num', c.optional && 'opt', c.strong && 'strong'].filter(Boolean).join(' ') || null;
  return h('div', { class: 'table-wrap' }, h('table', {},
    h('caption', { class: 'sr' }, caption),
    h('thead', {}, h('tr', {}, columns.map((c) => h('th', {
      class: cls(c), scope: 'col', 'aria-sort': c.sort && sorted === c.sort ? 'descending' : null,
    }, c.sort && onsort
      ? h('button', { type: 'button', id: `sort-${c.sort}`, class: 'sort', title: `Sort by ${c.title.toLowerCase()}`, onclick: () => onsort(c.sort) }, c.label)
      : c.title ? h('abbr', { title: c.title }, c.label) : c.label)))),
    h('tbody', {}, rows.map((row, i) => h('tr', {}, columns.map((c) => h('td', { class: cls(c) }, c.cell(row, i))))))));
}

export function standingsTable(ctx, rows, short = false) {
  const columns = [
    { label: '#', num: true, cell: (_, i) => String(i + 1) },
    { label: 'Team', cell: (r) => teamLink(ctx, r.team) },
    { label: 'GP', title: 'Games played', num: true, cell: (r) => String(r.gp) },
    { label: 'W', title: 'Wins', num: true, cell: (r) => String(r.w) },
    { label: 'L', title: 'Regulation losses', num: true, cell: (r) => String(r.l) },
    { label: 'OTL', title: 'Overtime and shootout losses', num: true, cell: (r) => String(r.otl) },
    !short && { label: 'GF', title: 'Goals for', num: true, optional: true, cell: (r) => String(r.gf) },
    !short && { label: 'GA', title: 'Goals against', num: true, optional: true, cell: (r) => String(r.ga) },
    !short && { label: 'Diff', title: 'Goal difference', num: true, optional: true, cell: (r) => (r.diff > 0 ? `+${r.diff}` : String(r.diff).replace('-', '−')) },
    { label: 'Pts', title: 'Points', num: true, strong: true, cell: (r) => String(r.pts) },
    !short && {
      label: 'Last 5', optional: true,
      cell: (r) => h('span', { class: 'form' }, r.lastFive.map((x) => h('span', { class: `r-${x}` }, x))),
    },
  ].filter(Boolean);
  return dataTable('League table', columns, rows);
}

export const field = (label, control, hint) =>
  h('label', { class: 'field' }, h('span', {}, label), control, hint && h('small', {}, hint));
export const select = (props, options) =>
  h('select', props, options.map(([value, label]) => h('option', { value }, label)));

/** A row of links acting as filters. */
export const segments = (label, options, current, href) => h('nav', { class: 'segments', 'aria-label': label },
  options.map(([value, text]) => h('a', { href: href(value), 'aria-current': value === current ? 'true' : null }, text)));

export const stagePicker = (ctx) => segments('Stage', [['regular', 'Regular season'], ['playoff', 'Playoffs']],
  ctx.query.get('stage') === 'playoff' ? 'playoff' : 'regular',
  (v) => ctx.here({ stage: v === 'regular' ? null : v }));

export const teamFilter = (ctx) => select({
  id: 'team-filter', 'aria-label': 'Team', value: ctx.query.get('team') ?? '',
  onchange: (e) => ctx.go(ctx.here({ team: e.target.value || null })),
}, [['', 'All teams'], ...ctx.teams.map((t) => [t.id, t.name])]);

/** Runs a save with a busy button and a visible error. Returns true when it worked. */
export async function run(button, errorBox, action, done) {
  const buttons = button.form ? button.form.querySelectorAll('button') : [button];
  buttons.forEach((b) => { b.disabled = true; });
  if (errorBox) errorBox.replaceChildren();
  try {
    await action();
    if (done) toast(done);
    return true;
  } catch (error) {
    if (!(error instanceof StoreError)) console.error(error);
    const message = describeError(error);
    if (errorBox) errorBox.replaceChildren(message); else toast(message);
    return false;
  } finally {
    buttons.forEach((b) => { b.disabled = false; });
  }
}

/** A form that keeps what was typed if saving fails, and isn't redrawn while being edited. */
export function saveForm({ submit = 'Save', onsave, after, done = 'Saved', cancel }, ...content) {
  const error = h('div', { class: 'error', role: 'alert' });
  const button = h('button', { class: 'primary' }, submit);
  const form = h('form', {
    class: 'panel',
    oninput: () => { form.dataset.dirty = 'yes'; },
    async onsubmit(e) {
      e.preventDefault();
      form.dataset.dirty = 'yes';
      if (await run(button, error, () => onsave(new FormData(form)), done)) {
        delete form.dataset.dirty;
        after();
      }
    },
  }, ...content, error, h('div', { class: 'actions' }, button, cancel && h('a', { class: 'button', href: cancel }, 'Cancel')));
  return form;
}

/** Asks for a second click before doing something that can't be undone. */
export function confirmButton(label, question, action, done) {
  let armed = false;
  const button = h('button', {
    type: 'button', class: 'danger',
    onclick: async () => {
      if (!armed) { armed = true; button.textContent = question; return; }
      await run(button, null, action, done);
    },
    onblur: () => { armed = false; button.textContent = label; },
  }, label);
  return button;
}
