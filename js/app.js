import { firebaseConfig } from './firebase-config.js';
import { describeError } from './data/errors.js';
import * as admin from './pages/admin.js';
import * as pages from './pages/public.js';
import { myGames, resultForm } from './pages/results.js';
import { empty, run, select } from './ui/components.js';
import { h } from './ui/dom.js';

const main = document.getElementById('main');
const state = { league: null, season: null, seasonId: null, session: null, members: null, error: null, slow: false };
let store;
let stopSeason = () => {};
let stopMembers = null;

const NAV = [['table', 'Table'], ['schedule', 'Schedule'], ['teams', 'Teams'], ['stats', 'Statistics']];
const ROUTES = {
  '': pages.home, table: pages.table, schedule: pages.schedule, teams: pages.teams, team: pages.team,
  game: pages.game, stats: pages.stats, 'my-games': myGames, result: resultForm, admin: admin.admin,
};

function route() {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [name = '', ...args] = path.split('/').map((part) => { try { return decodeURIComponent(part); } catch { return part; } });
  return { path, name, args, query: new URLSearchParams(query) };
}

const address = (path, query) => `#/${path}${query.size ? `?${query}` : ''}`;

function makeContext() {
  const { path, query } = route();
  const { league, season, seasonId, session } = state;
  const { teams = [], games = [] } = season ?? {};
  const sortedTeams = [...teams].sort((a, b) => a.name.localeCompare(b.name));
  const teamById = new Map(sortedTeams.map((t) => [t.id, t]));
  const players = new Map(sortedTeams.flatMap((t) => t.roster.map((p) => [p.id, p])));
  const member = session?.member;
  const isCurrent = seasonId === league?.currentSeasonId;
  const isAdmin = member?.role === 'admin';
  return {
    store, query, games, teamById, isCurrent, isAdmin, member,
    user: session?.user, members: state.members,
    seasons: league?.seasons ?? [], currentSeasonId: league?.currentSeasonId,
    seasonId, season: league?.seasons.find((s) => s.id === seasonId), teams: sortedTeams,
    team: (id) => teamById.get(id) ?? { id, name: 'Unknown team', colour: '#5b6b80', roster: [] },
    playerName: (id) => (id === null ? 'Guest' : players.get(id)?.name ?? 'Unknown player'),
    /** Link that stays in the season being viewed. */
    link: (to) => address(to, new URLSearchParams(isCurrent || !seasonId ? {} : { season: seasonId })),
    /** This page's address with some options changed. */
    here: (changes) => {
      const next = new URLSearchParams(query);
      for (const [k, v] of Object.entries(changes)) v === null ? next.delete(k) : next.set(k, v);
      return address(path, next);
    },
    go: (to) => { if (location.hash === to) render(); else location.hash = to; },
    canEnterResult: (g) => isAdmin
      ? g.status === 'scheduled' || g.status === 'final'
      : Boolean(member) && isCurrent && !g.locked && ['scheduled', 'final'].includes(g.status)
        && member.teamIds.some((t) => t === g.homeTeamId || t === g.awayTeamId),
  };
}

function drawHeader(ctx) {
  const { path, name } = route();
  const current = (to) => (name === to ? 'page' : null);
  const seasonPicker = ctx.seasons.length > 1 && select({
    id: 'season', 'aria-label': 'Season', value: ctx.seasonId ?? '',
    onchange: (e) => ctx.go(e.target.value === ctx.currentSeasonId ? address(path, new URLSearchParams()) : address(path, new URLSearchParams({ season: e.target.value }))),
  }, [...ctx.seasons].sort((a, b) => b.startsOn.localeCompare(a.startsOn)).map((s) => [s.id, s.name]));

  let account;
  if (store?.demo) {
    account = select({
      id: 'account', 'aria-label': 'View the demo as', value: ctx.member?.role ?? '',
      onchange: (e) => (e.target.value ? store.signIn(e.target.value) : store.signOut()),
    }, [['', 'View as visitor'], ['captain', 'View as captain'], ['admin', 'View as admin']]);
  } else if (store) {
    account = h('button', {
      id: 'account', type: 'button', title: ctx.user?.name ?? null,
      onclick: (e) => run(e.currentTarget, null, () => (ctx.user ? store.signOut() : store.signIn())),
    }, ctx.user ? 'Sign out' : 'Sign in');
  }
  document.getElementById('header').replaceChildren(h('div', { class: 'bar' },
    h('a', { class: 'brand', href: ctx.link(''), 'aria-label': 'IBHL home' }, 'IBHL', h('span', {}, 'Israel Beer Hockey League')),
    h('nav', { class: 'main-nav', 'aria-label': 'Main' },
      NAV.map(([to, text]) => h('a', { href: ctx.link(to), 'aria-current': current(to) }, text)),
      ctx.member && h('a', { href: ctx.link('my-games'), 'aria-current': current('my-games') }, ctx.isAdmin ? 'Enter results' : 'My games'),
      ctx.isAdmin && h('a', { href: ctx.link('admin'), 'aria-current': current('admin') }, 'Admin')),
    h('div', { class: 'tools' }, seasonPicker, account)));
  document.getElementById('banner').replaceChildren(...(store?.demo
    ? [h('p', {}, h('b', {}, 'Demo. '), 'Teams, players and results are made up. Changes disappear when you reload.')] : []));
}

function content(ctx) {
  if (state.error) {
    return [h('div', { class: 'empty', role: 'alert' }, state.error, ' ',
      h('button', { type: 'button', onclick: () => location.reload() }, 'Reload'))];
  }
  const { name, args } = route();
  const needsSession = ['my-games', 'result', 'admin'].includes(name);
  if (!state.league || (needsSession && !state.session)) return [empty(state.slow ? 'Still loading. Check your connection.' : 'Loading the league…')];
  if (!Object.hasOwn(ROUTES, name)) return pages.notFound(ctx);
  if (!ctx.season) {
    if (ctx.isAdmin) return admin.admin(ctx, 'seasons');
    return [empty(ctx.seasons.length ? 'This season doesn’t exist.' : 'The league hasn’t been set up yet. Check back soon.'),
      !store.demo && ctx.user && !ctx.member && noAccess(ctx)];
  }
  if (!state.season) return [empty(state.slow ? 'Still loading. Check your connection.' : 'Loading the season…')];
  const page = ROUTES[name](ctx, ...args);
  return ctx.user && !ctx.member ? [noAccess(ctx), page] : page;
}
const noAccess = (ctx) => h('p', { class: 'notice' },
  'You’re signed in as ', h('bdi', {}, ctx.user.email), ', which can’t update the league yet. Ask an admin for access.');

function render({ navigated = false } = {}) {
  const ctx = makeContext();
  const focused = document.activeElement?.id;
  drawHeader(ctx);
  let nodes;
  try {
    nodes = content(ctx);
  } catch (error) {
    console.error(error);
    nodes = [empty('This page couldn’t be shown. Reload to try again.')];
  }
  nodes = [nodes].flat(Infinity).filter(Boolean);
  // When data arrives, keep a form someone is filling in and refresh everything around it.
  const dirty = !navigated && main.querySelector(':scope > form[data-dirty]');
  const place = nodes.findIndex((n) => n.tagName === 'FORM');
  if (dirty && place >= 0) {
    [...main.childNodes].forEach((n) => { if (n !== dirty) n.remove(); });
    dirty.before(...nodes.slice(0, place));
    dirty.after(...nodes.slice(place + 1));
  } else {
    main.replaceChildren(...nodes);
  }
  if (focused && focused !== 'main' && document.activeElement?.id !== focused) document.getElementById(focused)?.focus({ preventScroll: true });
  document.querySelector('.main-nav [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const title = main.querySelector('h1')?.textContent;
  document.title = title && route().name ? `${title} – IBHL` : 'Israel Beer Hockey League';
}

const fail = (error) => { console.error(error); state.error = describeError(error); render(); };

function followData() {
  if (!state.league) return;
  const wanted = route().query.get('season') ?? state.league.currentSeasonId;
  if (wanted !== state.seasonId) {
    stopSeason();
    stopSeason = () => {};
    state.seasonId = wanted;
    state.season = null;
    if (state.league.seasons.some((s) => s.id === wanted)) {
      stopSeason = store.subscribeSeason(wanted, (season) => { state.season = season; render(); }, fail);
    } else {
      state.seasonId = null;
    }
  }
  const { name, args } = route();
  const wantMembers = name === 'admin' && args[0] === 'members' && state.session?.member?.role === 'admin';
  if (wantMembers && !stopMembers) {
    stopMembers = store.subscribeMembers((members) => { state.members = members; render(); }, fail);
  } else if (!wantMembers && stopMembers) {
    stopMembers();
    stopMembers = null;
    state.members = null;
  }
}

let lastPath = route().path;
window.addEventListener('hashchange', (event) => {
  if (location.hash === '#main') { // the skip link, not a page
    history.replaceState(null, '', new URL(event.oldURL).hash || '#/');
    main.focus();
    return;
  }
  if (main.querySelector('form[data-dirty]') && !confirm('Leave without saving your changes?')) {
    history.replaceState(null, '', event.oldURL);
    return;
  }
  followData();
  render({ navigated: true });
  if (route().path !== lastPath) {
    lastPath = route().path;
    scrollTo(0, 0);
    main.querySelector('h1')?.focus({ preventScroll: true });
  }
});
window.addEventListener('beforeunload', (e) => { if (main.querySelector('form[data-dirty]')) e.preventDefault(); });
setTimeout(() => { state.slow = true; if (!state.season) render(); }, 8000);

try {
  store = firebaseConfig
    ? await (await import('./data/firebaseStore.js')).createFirebaseStore(firebaseConfig)
    : (await import('./data/demoStore.js')).createDemoStore();
  store.subscribeSession((session) => { state.session = session; followData(); render(); }, fail);
  store.subscribeLeague((league) => { state.league = league; followData(); render(); }, fail);
} catch (error) {
  fail(error);
}
