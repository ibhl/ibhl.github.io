# IBHL League Site Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (native execution, one whole-branch review at the end).

**Goal:** A free public site for the Israel Beer Hockey League, with sign-in for admins and captains to update it.

**Architecture:** Static site of plain JavaScript modules, no build step. Pure functions in `js/domain` calculate the table and statistics. Pages talk only to a `Store` interface with two implementations: an in-memory demo and Firestore. Firestore security rules enforce every permission.

**Tech Stack:** HTML, CSS, JavaScript modules, Firebase from Google's CDN, Node test runner, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-26-ibhl-league-site-design.md`

## Global Constraints

- No running cost: Firebase free plan, no Cloud Functions.
- Points default: win 2, OT/SO win 2, OT/SO loss 1, loss 0. Table order: points, wins, goal difference, goals scored, name.
- File paths are relative, so changing address needs no code change.
- Times are stored as UTC milliseconds and entered and shown in `Asia/Jerusalem`.
- `js/firebase-config.js` exporting `null` means demo mode. Firebase code loads only when configured.
- All Firestore writes use transactions, so being offline is an error rather than a silent queue.
- Emails are never shown or stored outside `members`.

## Review Focus

1. Stored goal data is malformed: the page still renders (`normalizeGame` test).
2. A time is entered on either side of a clock change: it round-trips (`time` test).
3. A substitute scores: one combined line under the roster team (`stats` test).
4. Two people save the same game: the second is refused (`demoStore` and rules tests).
5. Shootout win: the winner's extra goal needs no scorer (`validate` test).

### Task 1: Domain logic

**Files:** `js/domain/{standings,stats,validate,time,normalize}.js`; tests in `tests/domain.test.js`

**Produces:**
- `computeStandings(teams, games, points)`
- `computePlayerStats(teams, games, stage)`
- `validateResult(game, result): { errors: string[]; notes: string[] }`
- `israelToMillis(local: string): number`, `millisToIsraelInput(ms): string`
- `normalizeGame(id, raw): Game`, `normalizeTeam(id, raw): Team`

- [ ] Write failing tests for: regulation, OT and SO points; each tie-break; excluded playoff and unfinished games; the five Review Focus cases
- [ ] Run `npm test`; expect failures
- [ ] Implement; run `npm test`; expect pass; commit

### Task 2: Stores and rules

**Files:** `js/data/{errors,demoStore,demoData,firebaseStore}.js`, `js/firebase-config.js`, `firestore.rules`, `firebase.json`; tests `tests/demoStore.test.js`, `rules-tests/rules.test.js`

**Produces:** the `Store` interface: `subscribeLeague`, `subscribeSeason`, `subscribeSession`, `subscribeMembers`, and write methods. `saveResult` takes the version the form opened with and throws `ConflictError` if it changed.

- [ ] Write store and rules tests. Captain denied: other teams' games, schedule fields, locked games, past seasons, stale version, members. Visitor denied: any write, member reads. Admin denied: changing their own membership
- [ ] Implement; run `npm test`. Rules tests run in GitHub Actions (they need Java and Firebase tools)
- [ ] Commit

### Task 3: Public pages

**Files:** `index.html`, `js/app.js` (shared state and routing), `js/ui/*.js`, `js/pages/*.js`, `css/styles.css`

- [ ] Home, Table, Schedule, Teams, Team, Game, Statistics, with a season picker carried in the address
- [ ] Loading, empty and error states; names use `dir="auto"` for Hebrew
- [ ] Every page renders without console errors; commit

### Task 4: Result entry and admin

**Files:** `js/pages/{myGames,resultForm,admin}.js`

- [ ] Result form: score alone is enough; errors keep what was typed
- [ ] Admin: seasons with copy, teams and rosters with player moves, schedule, locks, members
- [ ] Block deleting teams or players that appear in games; commit

### Task 5: Verify, document, publish

**Files:** `.github/workflows/deploy.yml`, `README.md`, `docs/SETUP.md`

- [ ] Browser check of visitor, captain and admin flows at phone and desktop widths
- [ ] Setup guide: Firebase project, first admin, rules, moving to `ibhl.github.io`
- [ ] Fresh reviewer over the whole branch; fix findings
- [ ] Create public `Semyonkl/ibhl`; push; confirm CI, rules tests and the live page
