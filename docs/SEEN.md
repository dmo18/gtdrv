# Seen in the game

Every South Beach item proves its work in the running game with a seen script.

Run: `npm run seen -- <item> [--quick] [--no-build] [--size=780x360] [--map=<id>]`.
It builds once, serves `dist/`, opens headless Chromium at 780 by 360 and runs
`scripts/seen/<item>.mjs`. It writes `docs/seen/<item>.json` (numbers, pass,
pictures, page errors) and pictures to `docs/preview/seen-<item>-<name>.png`.
Exit code 1 on a failed threshold, a thrown error or any page error.
`npm run gate` runs every script in `scripts/seen/` with `--quick` and lists each
with pass or fail and its time. The default map is `miami-beach`; change
`DEFAULT_MAP` in `scripts/seen.mjs` to `south-beach` once A1 lands.

A script exports `{ item, run(h) }` and returns `{ numbers, pass }`. Numbers must
be finite; thresholds are written in the script. See `scripts/seen/_example.mjs`
(`--fail` makes it fail on purpose).

Helpers on `h`: `at(x, z, heading)`, `drive(route, mph)`, `routeAhead(meters)`,
`walk({x, z})`, `hold(key, s)`, `steps(n)`, `shot(name)`, `budget()` (calls,
triangles, programs), `stepStats()` (median and worst step ms of the steps taken
by drive and walk since the last call), `slowPhone()` (4 times CPU slowdown and
the Low tier; returns a restore function), plus `quick`, `flags`, `page`.

Tiers (`src/core/tiers.js`) and ped acts (`src/core/pedpose.js`) are pure data for
scripts, tests and later items. `release:check` fails when `dist/` is over 40 MB.
