# Israel Beer Hockey League site: design

Status: approved 2026-12-26

Items marked **(my call)** were not requested; they are proposals to correct.

## Intent

A public website where players and fans follow the Israel Beer Hockey League (IBHL): table, teams, schedule, results and statistics. The same site is where several people keep the league up to date.

## Goals

- Anyone can see the table, teams, schedule, results and statistics without signing in.
- Several people can update the league, including from a phone.
- The table and statistics are always calculated from game results, never typed in.
- Hosted on GitHub Pages with an address starting `ibhl`.
- No running cost.

## Non-goals for the first version (my call)

- Hebrew interface (names typed in Hebrew must still display correctly).
- Playoff bracket. Playoff games can be scheduled and scored, but there is no bracket drawing.
- Games-played counts, lineups and goalie statistics, since they need extra data entry at every game.
- Divisions and forfeits.
- Payments, registration, chat, news, photo uploads, live scoring.

## Anti-goals

- A captain can change another team's game, or the schedule.
- Entering a result is so slow that captains stop doing it. A score alone must be enough.
- Members' email addresses are publicly visible.

## Approaches considered

1. **Firebase (chosen by the user).** Google sign-in, online database, per-person permissions. Needs a free Firebase project.
2. **Google Sheet.** Least setup, but awkward on phones, fragile, and cannot limit captains to their own games.
3. **Supabase.** Ruled out: free projects pause after about a week of low activity, a problem in the off-season.

## Constraints

- GitHub Pages serves static files only. All permissions are enforced by Firestore security rules, not just by hiding buttons.
- Free Firebase plan: 50,000 reads and 20,000 writes a day. No Cloud Functions, so all calculation happens in the visitor's browser.
- `ibhl.github.io` requires the user to create a GitHub organization named `ibhl`, with a repository named `ibhl.github.io`. Until then the site runs at `semyonkl.github.io/ibhl`. File paths are relative, so moving needs no code change.
- The user creates the Firebase project and enables Google sign-in. The Firebase web configuration is public by design and may be committed; no secret keys are used.

## Technology (my call)

Plain HTML, CSS and JavaScript modules with no build step and no installed packages. Firebase loads from Google's CDN, only when configured. Hash-based page addresses (GitHub Pages has no routing) and relative file paths. GitHub Actions tests and deploys on each push to `main`. Node's built-in test runner for logic, Firebase emulator (in GitHub Actions) for security rules.

## Roles

| Role | Can do |
|---|---|
| Visitor | View everything except the member list |
| Captain | Enter or correct the result of games their team plays in, in the current season only, until an admin locks the game |
| Admin | Everything: seasons, teams, rosters, schedule, results, locking, members |

- People sign in with Google. An admin grants access by email address, before or after that person first signs in.
- A captain may be assigned more than one team.
- A signed-in person with no role sees "ask an admin for access".
- The first admin is added by hand in the Firebase console, following a written setup guide.
- An admin cannot remove or demote themselves, so the league cannot lose its last admin that way.

## Data

- `config/league`: current season id.
- `members/{lowercase email}`: name, role, team ids. Readable only by that person and admins.
- `seasons/{seasonId}`: name, start date, points for win / overtime win / overtime loss / loss.
- `seasons/{seasonId}/teams/{teamId}`: name, short name, colour, roster. The roster is a list inside the team document: player id, name, number, position (forward, defence, goalie), active.
- `seasons/{seasonId}/games/{gameId}`: home and away team ids, start time, rink, stage (regular or playoff), status (scheduled, final, postponed, cancelled), locked, version, last update time; result: home and away score, how decided (regulation, overtime, shootout), goals, penalties.
  - Goal: team, scorer, up to two assists, optional period and time.
  - Penalty: team, player, minutes, optional infraction and period.

Rosters sit inside team documents to keep reads low: a season of 10 teams and 60 games is about 70 reads for a first visit, or roughly 700 uncached visits a day. The browser cache reduces repeat visits.

Team and player ids stay the same when an admin starts a new season by copying teams and rosters from an earlier one. Captain assignments therefore carry over.

## League rules (my call)

- Default points: win 2, overtime or shootout win 2, overtime or shootout loss 1, regulation loss 0. Editable per season.
- Only final regular-season games count in the table. There are no ties: a final game needs a winner.
- Table order: points, then wins (any kind), goal difference, goals scored, team name.
- Table columns: GP, W, L, OTL, GF, GA, Diff, Pts, last five.
- A shootout adds one goal to the winner's score, with no scorer credited.
- Player statistics: goals, assists, points, penalty minutes. Regular season and playoffs are shown separately.
- Player ranking: points, goals, then name.
- Substitutes (user's decision): a goal or penalty records the team it was for and the player, who may belong to another team's roster. Each player has one combined statistics line across teams, listed under their roster team. Guests have no statistics line.
- A player who changes teams keeps the same id; an admin moves them between rosters.
- One table for all teams, no divisions (user's decision).
- No forfeits; games are played, postponed or cancelled (user's decision).
- All times are shown in Israel time.

## Public pages

- **Home:** next games, latest results, short table, top scorers.
- **Table**
- **Schedule and results:** by date, filter by team, regular or playoff.
- **Teams**, and a **team page** with roster, player statistics and games.
- **Game page:** score, goals, penalties.
- **Statistics:** sortable, filter by team.
- A season picker applies to all of these.

```
IBHL    Table  Schedule  Teams  Stats        [2026/27 v]  Sign in
-----------------------------------------------------------------
NEXT GAMES                     TABLE           GP  W  L OTL  Pts
Thu 21:00  Bears v Wolves      1 Bears          8  6  1   1   13
Thu 22:15  Kings v Sharks      2 Wolves         8  5  2   1   11
LATEST RESULTS                 TOP SCORERS     G  A  Pts
Bears 5 - 3 Kings              1 D. Levi      9  7   16
```

## Managing the league

- **My games** (captains): their games, those needing a result first.
- **Enter result:** large score buttons, how decided, then optional goals and penalties chosen from the team's roster first, then any other player in the league, or an unnamed guest. Can be saved with the score only. More listed goals than the score is an error; fewer is allowed with a note.
- **Admin:** seasons (including copy from an earlier one), teams and rosters, schedule, members, lock or unlock a game.
- A team or player used in a game cannot be deleted. Players can be made inactive.
- If someone else changed the game since the form was opened, saving is refused, nothing is overwritten, and the person is asked to reload.
- Save errors, including being offline, are shown and keep what was typed.

## Demo mode (my call)

With no Firebase configuration, the site shows clearly labelled made-up teams and results, and changes are not saved. This lets the site be published and tried before Firebase is set up. The real database starts empty.

## Look (left to the builder)

Phone first, readable at a rink, sporty rather than corporate, accessible contrast. Text logo only; no invented official crest.

## Done when

- Table and statistics logic is covered by tests, including overtime, shootout, ties in ranking, and excluded games.
- Rules tests prove captains cannot edit other teams' games, schedule fields, locked games or members, and visitors cannot write or read members.
- The main visitor, captain and admin flows are checked in a browser at phone and desktop widths.
- Stage 1: the site is live on GitHub Pages in demo mode, with a setup guide for Firebase and for moving to `ibhl.github.io`.
- Stage 2, after the user creates the Firebase project: rules are deployed, and sign-in and saving a result are confirmed on the live site.
