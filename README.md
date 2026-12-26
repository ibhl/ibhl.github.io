# Israel Beer Hockey League

The league's website: table, schedule, results, teams and statistics, with sign-in for the people who keep it up to date. The table and statistics are calculated from game results.

- **Live site:** [ibhl.github.io](https://ibhl.github.io/)
- **How it was set up:** [docs/SETUP.md](docs/SETUP.md) covers Firebase, the permission rules and the first admin.
- **Design:** [docs/superpowers/specs](docs/superpowers/specs/2026-12-26-ibhl-league-site-design.md)

## Running it on your computer

There is nothing to install or build. Serve this folder with any web server and open the address it prints:

```
python -m http.server 5178
```

Run the tests with Node 22 or later:

```
npm test
```

Every push to `main` runs the tests, checks the database permission rules, and publishes the site to GitHub Pages.

## Where things are

| Path | What it holds |
|---|---|
| `js/domain` | Table, statistics, result checks and Israel time |
| `js/data` | Demo and Firebase storage |
| `js/pages`, `js/ui` | What people see |
| `firestore.rules` | Who may read and change what |
