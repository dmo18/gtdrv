# Palmjacked project memory

Shared, durable memory for Claude, Codex and every agent. Short-term
coordination: `docs/ACTIVE_WORK.md`; code rules: `CLAUDE.md`; detail:
`docs/ENGINEERING_NOTES.md`. Last reviewed 2026-12-23 (0.58.73 live).
Labels: **[fact]** verified, **[decision]** approved by D, **[proposed]**,
**[open]**. Source of truth: owner decision > repo > deploy records and live
site > ACTIVE_WORK > instructions and tests > this file. Never confuse
proposed/approved, generated/promoted, numeric/visual approval,
merged/published, emulated/physical, implemented/verified.

## 1. Identity and commercial goal
- [fact] Palmjacked: Miami Open World. Publisher SSI18, owned by Solutions
  Squad, Inc. Package `com.ssi18.palmjacked` (permanent). Tagline "Paradise. With a wanted level." Repo `dmo18/gtdrv`.
- [fact] Live test site: https://dmo18.github.io/gtdrv/ (the one place D tests;
  do not require APK installs for routine feedback).
- [decision] Original only, no lookalike branding. Retro-tropical palette
  (turquoise, coral, sunset orange, yellow, deep purple); brand kit in project
  files `brand-kit/`. Domain and socials not reserved yet.
- [decision] Every major decision should help download, retention, sharing
  or rewarded-ad value.

## 2. Owner preferences and approved decisions
- [rule, D 2026-12-25] Realism bar: the game must look like a real-life video,
  not a game being played. Judge every visual against real footage of the place
  (a filmed Miami sky, street, car), never against the previous game version.
- [rule, D 2026-12-25] Realism comes from scripting and tools (Blender, baked
  or photographed assets with a verified license, GitHub Actions), not from
  spending AI tokens hand-tuning shaders or regenerating by eye. Hand-drawn
  procedural clouds were rejected twice as "choppy and fake" (PR 393).
- [decision, D 2026-12-25] The sky is real photographed CC0 panoramas
  (`public/sky/`, `scripts/cc0/sky.py`, `src/core/skyphotos.js`), not drawn clouds.
- [decision] South Beach is the only launch region; unfinished regions stay in
  the code but are unreachable in normal play. No separate starter map, no
  mandatory tutorial or registration; first drive within 30 s, with no visible
  world construction or model swaps at startup.
- [decision] The opening is the tutorial (D 2026-12-25: "not a boring tutorial", learn by playing,
  "earn your first new shiny car"). A1 Check-In's stages are its lessons (a progress bar on the
  objective line); a run played to its end pays First Keys, a coral Shoreline in Room 6's bay
  (`core/story.js` FIRST_KEYS, an `earned` reward: SKIP INTRO pays no car, a replay still can).
  Still no forced reading, no registration, SKIP always on screen, driving in seconds.
- [decision] Opening (D 2026-12-22): a fast, clear first one to two minutes. A1 Check-In has a
  getaway lap (Ocean Drive, 6th, Collins, 11th, the ramp twice); its one-lane streets stay free of
  traffic (`sbslice.js` LAP_ZONES). Check with `scripts/opening-film.mjs`.
- [decision] Polish before geographic expansion. Defer multiplayer, global
  leaderboards, subscriptions, in-app purchases, big map expansions.
- [decision] Existing saves and ownership must survive every update.
- [fact] Save safety (`src/core/save.js`): every writer goes through `saveProgress`, which never
  writes over a newer build's save, copies corrupt text to `rustwater.save.v1.bad` first, and keeps
  the save a run started from in `.good` (read when the save is corrupt). `saveFailure` gives the
  reason; photos are given up only when storage is full (`src/core/storageerr.js`).
- [decision] Normal cornering stays the default (grip only via
  `?corner=grip`). Rewarded-video speed-up (about 1.85x) stays as is.
- [decision] D gives direction, visual approval and subjective feedback only.
  Do not assign repetitive regression testing to D; automate it.
- [decision] Owner communication (permanent): `docs/OWNER_COMMUNICATION.md`.
- [decision] Director brief (D 2026-12-27): `docs/directives/Palmjacked-Director.md`
  (check what is fixed first, GitHub does repeatable work; approvals in section 14). Read only the heading a task needs.
- [decision] Master Engineering Directive (D 2026-12-20):
  `docs/directives/2026-12-20-master-engineering-directive.md`. Engine before
  mass regeneration (regenerate only affected assets); one vehicle identity at
  every distance and menu; render and collision dimensions agree; Low budgets
  never raised (goal about 15% headroom); every comparison includes Low.
- [decision] Versions: development branches never claim a version; the
  integration owner sets the next free one just before publishing.
- [decision] Repository housekeeping: no deletion of evidence, history
  rewrite or branch removal without D.
- [decision] Free infrastructure only: no paid services or external AI APIs
  without D's authorization.
- Full history of owner asks: `docs/OWNER_REQUESTS.md`.
- American units only (D 2026-12-25, 12-28): no metric unit in any text a player reads or in anything written to D (convert first, `docs/OWNER_COMMUNICATION.md` "Units"). Math stays in meters; show with `src/core/units.js`. `test/imperial.test.js` fails on metric text.
- [decision] Look (D 2026-12-25, permanent, all visual work): "The game needs to be ultra realistic and things need to look like a real life video, not a game being played"; and "realism must be accomplished by scripting and using things like blender, not by using tokens".

## 3. Architecture and stack
- [fact] JS ES modules, three.js, esbuild to `dist/`; Capacitor wrapper in
  `android/` (bundled assets, no `server.url`); offline via `public/sw.js`.
  Fixed-step, seeded, node-testable logic: rules in `CLAUDE.md`. Saves and migrations: `src/core/save.js`, `src/systems/session.js`.
- [fact] Map data: OpenStreetMap and Overture buildings (ODbL), credited in
  `docs/ASSET_LICENSES.md` (a test enforces the license list).

## 4. Key directories and files
See `docs/ENGINEERING_NOTES.md` (Key directories). Docs: `RELEASE.md`,
`PERF.md`, `VEHICLE-V6.md`, `AUDIO.md`; `STATUS.md` is huge (search only).

## 5. Vehicle graphics and asset generation
- [decision] The starter is the coral red Keyrunner (D 2026-12-27: the blue
  Baywood sedan "says I was just fired from my job"; picked over Ember 428
  and Pocket Coupe). It is free (`STARTER_CARS`), never premium or street
  locked, no video unlock; owners are refunded 28,800 points once. Baywood
  Grand V6 stays free and is still the vehicle quality reference.
- [fact] Asset Lab cars are closed painted shells with glass over paint: panes
  over the shell are drawn opaque (`tintGlassOverShell`, authored.js). The
  player's own car never swaps a stand-in body once drawn, so its model must
  be in before the first picture (main.js waits up to 4 s).
- [decision] Promotion rule: a generated asset replaces production only after
  a matched gameplay comparison shows a visible improvement and D approves it.
  `scripts/vehicle-lab-v6/promote.mjs <id> --approved <image>` is the only
  path (no bypass by renaming); approval images go in `docs/approvals/`. Never
  regenerate an unchanged rejected asset. Geometry checks never qualify: V5
  (`scripts/vehicle-lab/`) passed them, looked worse, got zero approvals.
- [fact] V6 generator: `scripts/vehicle-lab-v6/`, `docs/VEHICLE-V6.md`;
  `trial.mjs` + `compare.py` render matched sheets.
- [decision] 2026-12-17 withholds stand except where D approved later; keep
  all code, generators and candidates (old box truck design rejected).
- [decision] D 2026-12-20: approved Cartway van, Tern Roadster and Merlin RS
  (promoted in PR 254, live from 0.58.56); Brigham declined. D's bar: candidates must be "wow",
  not merely better than production ("just ok, not wow").
- [decision] D 2026-12-22: approved the panel-kit Fieldhand, Cartway and
  Homestead (`scripts/panel-kit/`: own shape per category, plain JS;
  `build.mjs`, `studio.mjs`, `promote.mjs`), replacing the V6 Cartway.
- [decision] Review sequence: GitHub generates, validates and renders matched
  comparisons; Claude rejects first; Codex reviews the shortlist; D sees only
  clearly better cars in one package. Index `docs/VEHICLE_REVIEW.md`
  (`scripts/vehicle-review/`).
- [decision] One platform, category-specific construction; never derive one
  category from another. Comparisons record branch and generator commit.
- [fact] Blender Lab: `blender-lab.yml`, `scripts/blender-lab/` (Blender only in
  GitHub Actions; keep lablod.js for reduction). Detail in ENGINEERING_NOTES.
- [fact] Cage generator (`scripts/blender-kit/cage.py`, lab `tallgrass-lab.yml`; D approved Tallgrass,
  Sandpiper, Brigham 2026-12-22) and trimmed-surface generator (`coupe.py`, lab `coupe-lab.yml`; D approved
  Kestrel, Redtail and the second, rounder Marlow 2026-12-22): what each suits and its traps are in
  ENGINEERING_NOTES ("Moved from project memory").
- [fact] Emulator Play Lab cannot measure frame rate (software GPU, 250 ms
  frames for every build): use it for correctness, phones for performance.
- Preserve identity, dimensions, paint and silhouette at every distance.
- Past defects (several fixed; verify before reopening): peeling skins,
  see-through bodies, floating lamps, visible internals, wrong model or color,
  cars vanishing, stray sparks or fire, late loading.

## 6. World generation and streaming
- [fact] South Beach built from real geography (`src/world/miami.js`,
  `sb*.js`, `data/`); `src/render/realcity.js` streams lots and caches.
- [decision] D 2026-12-23: a player must recognize where they are by the buildings: type, look, style,
  height, shape and placement match the real one (not an exact copy). System: `docs/REAL_BUILDINGS.md`,
  `scripts/real-buildings/`, the `Real buildings` workflow. County property records give use, year and
  floors (tag `r`, one packed number), the county 3D model pitched roofs and height steps
  (`src/world/sbsteps.gen.js`), `src/world/sbmatch.js` hand-matches Ocean Drive fronts, each row from
  Commons photos (`docs/REAL_BUILDINGS_PHOTOS.md`; rows from memory proved wrong) with a roof `deck` height;
  `compare.mjs` lays photo beside game. Photos are references only, never committed or shipped.
- [decision] D 2026-12-25, all visual work: realism comes from scripts and tools such as Blender, not from tokens.
- [decision] D 2026-12-25: buildings are made accurate by a free script, not by hand matching, with the entire map as
  the goal. Houses: `scripts/real-buildings/lidar_homes.py` fits the USGS laser scan (public domain, covers the whole
  map) into `src/world/homes.gen.js`; `world/homes.js` + `render/homemesh.js` draw them. Extend this method.
- [decision] D 2026-12-26: wall colors, styles and windows must match too, from free and license-free sources only (no CC BY-SA
  street photos). `scripts/real-buildings/walls.py` reads NOAA's tilted coastal photos (public domain) into
  `src/world/facades.gen.js`; docs/REAL_BUILDINGS.md "The walls".
  Streets, ground cover, trees, street furniture and garages come from public data too (`ground-all.sh`, "The ground").
- [fact] Region files sit at their 1,050,000 byte limit (`miami-beach.json` about 1.8 KB spare): new
  per-building data goes in `r` or a generated module, never as new keys or `parts` in the map file.
- [decision] No Google Street View, 3D tiles or unlicensed photos as data or as a source to copy from.
  Signs keep invented names. No owner, address or folio data is ever fetched.
- [decision] Verify streaming at 80 m/s. Keep normal traffic audits separate
  from collision stress tests; do not rely only on ghost drivers.
- [decision] D 2026-12-30: main roads busy, small streets calm, the start calm. Life comes from placing the
  tier's cars and people where the player looks (`traffic.js` streetShare, lineEdge, BEHIND_M; `peds.js`
  AHEAD_W), never from raising a tier row. Judge it by "in sight", not "alive" (`test/traffic-busy.test.js`).
- [fact] Cut-out pictures (alpha test 0.5) with features under 3 texels lose them a few meters off: the
  palm frond keeps a 0.41 alpha film under its leaflets (`textures.js` 'frond') so it never goes bare.
- [fact] Street streaming budget 3 ms a frame while driving, 8 ms bursts only
  for an unbuilt tile under the car (PR 262); Stream audit workflow.
- [fact] Street tiles are filled in a web worker (`src/render/tileworker.js`,
  `tilefetch.js`) on phones with 4 cores and 4 GB or more; the page uploads the
  packed arrays and keeps `fillTile`/`packTile` as the fallback. Worker tiles
  must equal page tiles (`test/tilefill.test.js`). `?fixedwork` keeps it off.
  The worker builds its own map: whatever changes what a tile draws goes in
  `src/world/tilecity.js dressForTiles` (docks, garages, street fronts), which
  both sides run. Without it 15 of 350 South Beach tiles differed (no deck on
  the Lummus Landing dock: D 2026-12-31, "the dock sinks").
- [fact] Solid audits, three ways: `wall-audit` (a drawn wall stops a car),
  `solid-audit` (a solid has something drawn), `floor-audit` (a drawn floor
  carries, a drawn thing at car height is solid; record in
  `scripts/floor-audit.baseline.json`, only ever lowered). Car against car stays
  a capsule: a rounded box was tried 2026-12-31 and failed the played race (d5).
  A solid lower than 0.5 m is missed by every clear-spot check: keep shapes taller.
- [decision] D 2026-12-31: planter boxes (a bed in a concrete curb) and yard walls are solid for cars and
  people; hedges, shrubs and lawn beds stay soft (rule of 2026-12-04), light fences still break (`propsolid.js`).
- [fact] Smoke's 80 m/s street check counts work, not time, and starts each drive cold: the same numbers on
  every machine, little headroom (detail in ENGINEERING_NOTES).

## 7. Audio
- [fact] Synthesized sound in `src/audio/`; Audio Lab workflow renders
  samples. [open] Audio start and engine response latency (P0 with driving).
- [decision] Radio (D 2026-12-18): Florida/Caribbean stations; in a car or boat
  the radio is the only music (off means silence); new saves start on Coral
  Steel; radio mix lift and ambience duck in `levels.js` RADIO_MIX. docs/AUDIO.md.
- [fact] Android audio latency and lock-up notes: docs/AUDIO.md.
- [fact] Nothing loops bare (D 2026-12-26, "sounds are very boring"): the sea
  is made a wave at a time (`surfwaves.js`), wind and road play twice at
  unrelated speeds with run-time gusts, people shout and murmur
  (`lifesounds.js`), drivers honk, the score note climbs a scale
  (`combo.js`). The bank stays under 12.5 MB: a new buffer needs a saving.
- [fact] `scripts/audio-drive.mjs` (Audio lab): the real game, a recorded
  drive, each moment measured whole and through a phone-speaker curve.
  Judge mix changes with it, not with buffer tables alone.

## 8. Gameplay and progression
- [decision] Car damage stays and is repaired for points (D 2026-12-30; `src/core/wear.js`,
  `src/systems/repair.js`, prices chosen by D on the card 23:15 UTC: damage is saved per owned model
  (`progress.wear`), so Respawn, a new delivery, a garage, a reload or another car of the model never mends
  it; cars not owned, lent cars and story missions are not billed. Power falls up to a quarter, never a stop.
  Pause > Repair: 800 to 2,400 points for a full repair by the car's price, first repair free, optional
  `repair` video, free patch-up to half when the player cannot pay.
- [decision] One shared fuel reserve for owned and stolen cars; emergency fuel
  recovery; offline refills always available. Free starter cars.
- [fact] Police (F6, 2026-12-30): `src/core/heat.js` "The stop". One star is a pull-over with a card (stay,
  talk, drive off; ticket 75 points on a repeat); running makes two stars, more needs ramming or violence;
  45 s left alone after a chase and in the quiet opening; arrest with bail only from four stars (D 2026-12-18).
  Running is over 15 m/s; a calm driver is waved off after 30 s; driving offences alone stop at three stars
  (SWAT and the army take violence). `scripts/earn-rate.mjs` cruise is the calm-drive check.
- [decision] Points (D 2026-12-29 review): the only currency, no real money.
  A new game starts with 2,500 welcome points (`START_POINTS`, spendable only,
  new saves only). Banked points never expire; an unbanked Flow run loses a
  fifth on a crash or bust and half on a wreck (`core/flow.js WRECK_LOSS`).
  Lifetime score is separate from spendable
  points (`src/core/wallet.js`). Refunds and migration grants are idempotent.
  Economy sims cover casual, frequent, returning, no-ads, reward-using and
  high-progression players (`docs/ECONOMY.md`).
- [decision] Coming back (D 2026-12-30, "Build 1 to 5", not live until released): videos at the moment of need,
  a seven day gift that never resets, cars above the entry class dearer (`carPrice`, full garage about 30 h of
  typical play), a weekly special, four week seasons with a free track, the next goal in the pause menu, the game's
  own ad board over Coral Motors. No expiry, no streak resets, no forced ads. `docs/ADS.md`, `docs/ECONOMY.md`.
- [decision] Come-back reminders (D 2027-01-01, not live until released): Android app only, on the phone itself
  (local notifications plugin 8.3.2, inexact, no server, no tracking). Off until the player taps the offer on the gift
  screen after a first gift; at most one a day, 9 AM to 8:30 PM, on days 1, 3, 7, 14 and 30 after the last session,
  then silence. Words name a real reward; never loss or countdown wording (a test bans it). The website cannot
  show them. `src/core/reminders.js`, `src/systems/reminders.js`, `docs/REMINDERS.md`.
- [decision] Sunchaser, Tidewinder and Night Heron are earned by achievement
  only (`src/core/rewardcars.js`): never points, purchases or videos. Show
  locked previews and progress.
- [fact] Player looks and the Seagrape Threads wardrobe (D 2026-12-22): `core/charlook.js`, `core/wardrobe.js`,
  `render/persongear.js`; sold outfits are in `VIDEO_KEYS`, story outfits never (ENGINEERING_NOTES).
- [fact] Shared spots (2026-12-25): `GO-XXXX-XXXX` codes and `?go=` links land a friend at a place
  (`core/spotcode.js`, `systems/spots.js`; docs/UI.md "Spot codes"). `SPOT_MAPS` is append only.
- [decision] Premium street cars are locked until owned (D 2026-12-25, `src/core/carlock.js`): a model
  priced at 80 minutes of play or more, or an achievement car, cannot be taken from a curb or a driver
  (`streetCar`, set by parked.js and traffic.js); ordinary cars are stolen as before. Mission, job, garage,
  showroom and saved cars are never locked. A Daily Three's premium car is lent for the run (`loan`).
  Every locked model must be buyable or earnable: Vesper GT, Outlaw 728 and Harbor Patrol are on sale (D 2026-12-25).
- [decision] Advanced cars and cosmetics may offer a rewarded-video shortcut
  only when an equivalent gameplay path exists.
- [fact, 2026-12-27] Speed feel: a car's chase view stays close and low at speed and only widens
  (`src/core/speedsense.js`; `pull` is the distance as drawn, the follow's lag taken off). Dropping
  the camera back with speed made the car a toy and was reported as "slow" three times; do not
  bring it back for cars (long trucks and buses keep it, `pullTall`).
- [decision, D 2026-12-27] Arcade acceleration is quicker than real life: "Much quicker, about 70
  percent" (`ARCADE_PUNCH`, `src/entities/vehicle.js`; the player's car only, straight-line, fades
  with steering). The real-car table still holds for Sim, Real and every AI driver.
- [decision] Best car first (D 2026-12-22): a new game drives Check-In in a
  loaned Kestrel, handed back where the mission ends (lent once); the showroom
  lends any car on sale for a 2 minute test drive: first per model free, then
  one optional video or points. Never the three achievement cars, never a
  crash penalty, nothing owned is taken (`src/core/loaner.js`).
- [decision] Codes (D 2026-12-25): five taps on About's version line show
  one box for promo, place and developer codes (`src/ui/title.js`,
  `src/systems/codes.js`, `src/core/promo.js`); not in the pause hub (D).
  The table holds SHA-256 ids only: never write a code word in the repo
  (public); new rows come from `scripts/promo-code.mjs` and need a release.
  One use per save, no per-person limit possible offline. Never the three
  achievement cars or story outfits. Links `?code=WORD` need no taps.
- [decision] Testing profile: the developer code typed in that box (the
  taps alone open nothing) shows About's developer section
  (`src/core/testmode.js`): a separate save with
  unlimited points and fuel, plus an Unlimited money option (on by default,
  flag under `rustwater.test:`; `test/unlimited-money.test.js`). Isolated
  from saves, rewards, cloud sync, progression and entitlements. D
  (2026-12-18) keeps it reachable in all builds, Android included.
  [open] Revisit restricting it before production distribution.
- Retention through fun; never punish missed days.

## 9. Monetization and cloud saves
- [decision] Revenue: voluntary AdMob rewarded video only. No interstitials,
  banners, loot boxes, excess currencies, or ads during driving, combat or
  missions. Grant only on a confirmed earned-reward callback, with duplicate
  protection, cooldowns, caps and an offline alternative; fake providers in
  tests (`src/core/rewarded.js`). Android bridge: test build only, Google's
  sample video, no live mode (`docs/ADS.md`, Ads Lab workflow). Fuel and ammo
  refill with points or a video; essential play works offline without ads.
- [decision] In-app purchases deferred; PR #1 (Play Billing) parked.
- [fact] Google Play Games cloud saves: built, tested only with a pretend
  service, switched off until D supplies the Play Games project id. Whole
  snapshots, lineage decides, the player picks on a real conflict; entitlements
  never included. Rules and switch-on steps: `docs/CLOUD_SAVES.md`.
- [decision] No production ads, billing or credentials without D's say-so.

## 10. Mobile controls and HUD
- [decision] Android landscape touch. Handbrake never in a submenu; steer,
  throttle and handbrake work together. Essential controls visible, fixed,
  away from exit actions; no HUD overlap (`src/ui/hudzones.js`).
  Frequent functions take at most 2 interactions. Support size, opacity,
  sensitivity, handedness, position and restore defaults.
- [decision] D 2026-12-22: the interface look is Holo Pop (picked from ten
  options): violet panels, pill buttons with a holographic edge, a
  holographic main action, white for selected. It lives in one repaint
  sheet, `src/ui/skin.js` (rules start with `html`, colors only, no layout);
  tokens in `src/core/uikit.js`. Restyle new screens there, not per screen.

## 11. GitHub Actions and testing
- [fact] `pages.yml`: lint, `test:ci`, build, smoke, publish on the default
  branch; perf job non-blocking; `[wip]` commits skip it.
- [fact] Other workflows: release stability, integration QA, audio, drive and
  LOD audits, South Beach content and heap soaks, Vehicle V6, fleet fit, HUD,
  UI and touch sweeps, Play Labs, economy. Extend them before building new.
- [decision] Every required check must run; a missing check fails the
  summary. Keep thresholds; do not loosen a test to get green.
- [fact] `test/us-english.test.js` enforces US spelling in `docs/*.md`.
- [fact] Glitch Lab (`scripts/glitch-lab.mjs`, `glitch-lab.yml`): title pacing, paint, glass, pops; detail in
  ENGINEERING_NOTES.

- [fact] Occupant audit (`npm run occupants`, `scripts/occupant-audit.mjs`, job `occupants` in `pages.yml`, blocks
  publishing; 2026-12-30): the player seated in every car spec through Play on Low, Normal and High, three states,
  measured from the figure as the renderer skinned it (never a forced matrix update). Cause it was written for: the
  scene walk kept stale bone matrices after an outfit rebind (0.58.117, fixed in `markers.js`). Its `KNOWN` list is
  for open faults only and fails the run when a listed car passes; `seatdriver.js fitUnderRoof` fits seats to the body.
- [fact] Visual regression (`scripts/visual-regress/`, `visual-regress.yml`,
  `docs/VISUAL_REGRESSION.md`, 2026-12-20, D's spec 15A): ImageMagick (pinned
  in `imagemagick.json`, runner ubuntu-24.04) compares 19 deterministic scenes
  per tier (vehicles with wheel and body zones, detail levels, streets,
  lighting, shadows, cockpit, on foot, HUD, pause menu) with baselines on the
  `visual-baselines` branch (manifest with a review link per picture).
  Targeted by changed paths; full on release PRs or label `visual-full`.
  [decision] Baselines change only by a reviewed `propose` run, never
  automatically; a pass never approves a vehicle.

## 12. Android emulator lab
- [fact] Six profiles: Android 11, 13, 15, each compact and large, software
  emulators (`play-lab-android.yml`, dispatch only).
- [decision] Emulators never prove real-device thermals, GPU, battery or
  touch latency; issue #121 tracks physical-device checks. Optional phone
  measurements by D are never blockers.

## 13. Performance budgets
- [fact] Tiers in `src/core/tiers.js`: Low 130 calls, 120,000 triangles, 48
  programs (boot sits near 101 calls and 117k to 119k triangles, so any Low
  cost needs a matching saving); Normal 210 calls, 295k; High 270, 425k.
- [decision] Never raise budgets or move baselines to pass a check.
- [fact] 2026-12-29: D's phone runs JavaScript without the optimizer in Chrome and Edge (report
  `processor:` line: speed test 12.5 ms; lab `--js-flags="--no-opt --no-maglev"` 11.4 ms; normal 1 to
  2 ms). Lab in that mode, High: 2.6 ms a step, 13.5 ms of draw JavaScript a frame, mostly fixed per
  frame, so Low barely helps. Likely cause (D 2026-12-30): Android Advanced Protection is on.
- [decision] D 2026-12-29, again 2026-12-30 21:54 UTC: the game must run well on every phone as
  it is set up. Never ask or suggest that a player change a phone, browser or security setting.
  D's two phones count as ordinary phones and are the performance target (steady 60).
- [decision] Picture rate picker (`src/core/pacepick.js`, wired in `graphics.js`, `game.js` getPace):
  frames late for the main thread pace the loop to the next even rate of the screen (40 at 120 Hz,
  30 at 60 Hz, then 30) and `adaptres` takes that as its budget (`setBudget`); 60 returns when the
  work would fit. Measured frames only; a fast phone stays at 60. A1 still says steady 60.
- [fact] 2026-12-30, renderer levers measured in that mode with on/off pairs (lab, High, about 6 ms a
  picture): drawing street meshes outside three.js's per-object work (two prototypes, identical
  picture, `/mnt/project-files/speed/`) saves 0.3 to 0.8 ms; the whole shadow pass is 1.2 ms; every
  still street mesh at no cost at all is 2.1 ms; the cell visibility math is about 0.8 ms. None
  reaches 2 ms, so none was built. The lab does not reproduce the phones' 14 to 21 ms of drawing:
  steer by the report's `of the final draw` and `outside the game's JavaScript` lines (shadow pass,
  picture, effects; GPU time only where the browser has a timer, else `unknown`) and the
  `in WebAssembly` speed line, not by lab profiles. A profiler in that mode inflates call-heavy code.
- [decision] D 2026-12-30: both of D's phones have Android's Advanced Protection on (it turns off
  Chrome's JavaScript optimizer; WebAssembly stays fast: report 0.58.117, the same loop 12.3 ms in
  JavaScript, 1.8 ms in WebAssembly). These phones as they are set up are the target: never treat
  the mode as a special case, never suggest changing the phone. Hot math moves to WebAssembly in
  small slices: C in `scripts/wasm/` built by `build.sh` (clang, wasm32) into committed bytes, the
  JavaScript kept as the fallback and proved equal to the bit by a test, `?wasm=off` for on/off
  pairs. Slice 1: cell visibility (`src/render/cullwasm.js`, 0.82 to 0.04 ms a picture in the lab).
- [decision] D 2026-12-29: Low's 48 shader programs counts programs compiled for a game that
  starts on Low; a High game stepped down to Low is counted by the programs a frame draws with
  (it keeps High's compiled, 63, and draws with 16 to 33; freeing them would hitch). The spots job
  (`scripts/perf-views.mjs`) prints both.
- [decision] Two-hour memory growth target +10% (original conditions).
  Last soak +9.86% (run 51063353421, 2026-12-22; +11.57% before). No
  repeat soak without a new question.
- [fact] South Beach's narrow-gap street net is a checked-in file
  (`src/world/net/`, `ground.js usePack`): after any change to the ground
  code or map data run `node scripts/bakenet.mjs` and commit it (the
  `Street net pack` workflow fails otherwise). `docs/PERF.md` last section.
- [decision] Target at least 30 FPS sustained on lower-end supported phones,
  60 where practical.
- [decision] Responsiveness first: measure frame pacing, input latency, sim
  slowdown, memory, draw calls, loading. Headless CI numbers are relative.
  Detail: `docs/PERF.md`.

## 14. Publishing
- [fact] Default branch `ccr-ab955321-f0bcru` publishes: a non-wip code push
  deploys Pages and tags `v<version>`. Integration owner only; steps in
  `docs/RELEASE.md`.
- [decision] D 2026-12-27: the Director brief `docs/directives/Palmjacked-Director.md`
  is the standing workflow, with fewer approvals than it lists (05:22 UTC: "You
  don't need as many approvals from me... MINIMAL AND OPTIMAL token use").
  Verified web work runs without asking: green PRs merge, a release with its
  required checks green publishes to the test site. Still D's explicit yes:
  store releases, signing, spending, production ads, tracking, cloud
  activation, purchases, repository settings, and replacing a production
  model or a reference picture (reviewed proposal).
- [decision] Never broken work or skipped checks; sequential versions,
  rollback tags; one approval card for all pending items.
- [decision] No Google Play upload without D's explicit authorization.
- [fact] `pages.yml` ignores Markdown-only pushes (memory edits never
  republish). After each deploy its `record` job commits `release/last.json`;
  merge the default branch before the next push there.
- [fact] Legal text (D 2027-01-01, draft, not yet lawyer-checked): `docs/LEGAL.md` says where it lives (`LICENSE`,
  `THIRD-PARTY-NOTICES.md`, `public/terms.html`, `public/credits.html`, About `LEGAL_LINES`) and what must stay in step
  with privacy.html, Data safety and the store text. No trademark registration is claimed. No accept screen before play.
- [fact] palmjacked.com (D 2026-12-30): a Cloudways PHP app (Hybrid stack) behind D's Cloudflare.
  Cloudways only pulls files, so `.github/workflows/cloudways-branch.yml` runs after each successful
  publish, rebuilds that commit and commits it with `deploy/cloudways/.htaccess` to the branch
  `palmjacked-com` (never force pushed, never edited by hand), then asks Cloudways to pull (secrets
  CLOUDWAYS_API_TOKEN, CLOUDWAYS_SERVER_ID, CLOUDWAYS_APP_ID). A manual run rebuilds the tag of
  `release/last.json` and pulls again. The test site is unchanged and stays the release gate.
- [fact] palmjacked.com hosting limits: Cloudways serves every named file (.js, .html, pictures) itself
  with `max-age=31536000`; `.htaccess` only reaches directory addresses (`/`, `/?x`, `/minyan/`), so its
  headers and the www to bare-domain redirect apply there only. Cloudflare must not store or alter the
  site: Cache Rule "Bypass cache" for the host, a Response Header Transform Rule setting
  `Cache-Control: no-cache, no-transform` (overrides the one-year header, so browsers without the
  service worker still get new releases), Web Analytics off (its injected script once hid Start; the
  boot guard now ignores scripts from other origins, `test/launch.test.js`).
- [fact] GitHub security (audit 2026-12-31): agents cannot read or change repository settings, secrets,
  environments or rules (the session proxy refuses them), so D applies those by hand; ready-to-import
  rule files are in the project folder `github-security/`. Rules meant to stay compatible with
  publishing: only "no deletion, no force push" on the default branch, `visual-baselines`,
  `palmjacked-com` and `v*` tags. Never require pull requests or status checks on the default branch:
  the publish workflow's record job and merges push to it directly. Every workflow declares
  `permissions:`; none uses `pull_request_target`; secrets are read only by `android-release.yml`
  (signing) and `cloudways-branch.yml`. Store credentials belong in a GitHub environment limited to the
  default branch, not in repository secrets. `.gitignore` blocks keystores and service-account files.

## 15. Proven solutions
Detail moved to `docs/ENGINEERING_NOTES.md` (fleet live cap and Exit Lab, compact people
geometry, traffic LOD packs, Android pause, Low look pass, pop-free road
detail, start time and window glass, car shadows).

- Start tier (owner 2026-12-25): High unless the player picked a level in Settings
  (`qualityChosen`), lowered only by hardware facts, never by a speed test (owner's card choice
  "Weak hardware starts lower"): software WebGL, 2 GB or 2 cores start on Low; 4 GB or 6 cores on
  Normal (`qualitybench.js` `startCeiling`, `bootQuality`, `applyStartTier`; no title probe). The
  Play Lab emulators draw in software, so they start on Low and do not exercise the High start.
  A crawl (6 frames of 0.2 s or more) sheds everything at once (`adaptres.js` `crawlAt`).
  Scripts that need a tier store `qualityChosen: true` with it. The Ocean Drive title tour
  is held at its first key (`main.js` `HOLD_TITLE_TOUR`): flying, it had streets built in view.
- Owner phone report 2026-12-25 (0.58.85, S24 Ultra, Edge, High): 42 fps, 15 ms of JavaScript a
  frame (7 ms of it draw calls), the ratio walked 2.25 to 1.45 for no gain. The phone is main-thread
  bound; `perf-phonecheck` at 4x is about 2.5 times slower than it, so a 25 ms median there does
  not fit 60 on the phone. `adaptres.js` no-gain rule: steps down that buy nothing on a loaded main
  thread are undone and detail goes instead (High to Normal tier, then Low's draw ranges at full
  ratio). Normal costs nearly as much main thread as High; only Low's draw ranges save much.
  Owner report 2026-12-26 (0.58.92) and card choice "Sharpness first, keep detail": warm, the
  phone is GPU bound too (27 to 44 fps at 2.25 on any tier, 60 from 1.75 down). The verdict now
  needs about half the pixels gone (`noGainPixels`) and the hold on the ratio ends once all
  detail is shed. Owner report 2026-12-28 (0.58.105: Low at 1x for good after one heavy plaza):
  never count a late frame's work "as for one step" (it hid main-thread frames); detail shed at
  the floor and the ratio come back by tries on budget, since a screen paced at 60 never shows a
  frame under it (`shedCalm`, `holdWait`); a session starts at least 60 % of the way up from the
  floor (`graphics.js` `START_SHARE`).
  One flight probe only (`session.js` makes it): two made the report's parts list empty.
- Paced frames are never judged (owner 2026-12-23, S24 Ultra "starts on low resolution"): the title
  draws 30 pictures a second on purpose, so `graphics.js` feeds the adaptive resolution nothing
  behind the title or in the first 4 s of play, and the first-run probe picks Low only on a slow
  median (`qualitybench.js`). A new web version is taken behind the loading bar or at the next
  launch, never once the game is on screen (`pwa.js watchForUpdate`).
- Body kits: anything fitted to a car body must skip its contact shadow and refit per geometry
  (`src/render/kitfit.js`; ENGINEERING_NOTES).

- Getting in and out (D 2026-12-31: overlay door rejected, "Build real doors"): cars get a real door from their
  builder (`coupe.py` key `'door'`, parts `doorL/R` + panes, joined at load, swung by `render/realdoor.js` at no
  steady cost). The move (`core/boarding.js`) plays for players only on cars with real doors, each approved by
  D on a before and after (Kestrel: D 2026-12-31; Redtail, Marlow and the inner lining: D 2027-01-01); all other craft cut. The open door is solid to the player.

## 16. Outstanding technical issues
- [open] P0: driving still sluggish. Suspects to measure: gear-change torque
  gaps and about 200 KB allocation per frame. Needs an automated
  input-to-response benchmark; keep normal cornering.
- [fact] Steering (2026-12-25): the car answers in 50 ms and moves sideways
  the same per thumb travel at any speed; the speed curve sits between the
  owner's "not enough" and "trigger happy" (guards in power-slide and
  thumb-driver tests). Do not retune it from words: read the steering lines
  of the feedback report (`src/core/steertrace.js`) first.
- [fact] Touch wheel (2026-12-28): one rule per mode, no state, no guessing
  (`src/ui/wheel.js`): `turn` = travel round the wheel's center (default),
  `slide` = sideways travel; Settings > Controls > Wheel. A tracker that
  guessed turn or slide gave 0.05 to 0.98 for one move ("motor is broken").
- [fact] Car turn (2026-12-28): the player's full wheel is capped at
  `TURN_YAW_MAX` and `CORNER_HOLD` takes speed off a hard turn, so a
  gas-held street corner fits the street. Keep both when retuning.
- [decision] D 2026-12-27: steering ratio "30% more, not 50": the wheel is
  full at 61 px or 38 degrees (was 80 and 50). History: 55/34 felt "trigger
  happy" on 2026-12-09, 80/50 felt like too little. Change only on D's word.
- [open] Memory +11.6% vs +10% target (code warm-up is most of it, see 13).
- [open] Frame pacing: V8 full collections and first-run program compiles
  (ENGINEERING_NOTES).
- [open] Emulator and CI defects of the moment: see `docs/ACTIVE_WORK.md`.
- [open] Title About text may still claim "no ads and no purchases"; verify.

## 17. Current priorities (owner order)
Brand; driving, controls, opening; Android performance; fun sandbox;
progression, ads, cloud saves; sharing; store graphics.
Live priorities and owners: `docs/ACTIVE_WORK.md`.

## 18. Responsibilities
D: direction, approvals, feedback. Claude: coordination, implementation,
integration, publishing. Codex: independent engineering and review. GitHub
Actions: heavy computation. One owner per file area (ACTIVE_WORK).

## Maintaining this file
[decision] Claude internal memory stays off (settled). GitHub is the record:
this file, ACTIVE_WORK, VEHICLE_REVIEW, CLAUDE.md, AGENTS.md. Verify on GitHub
before claiming an update. Replace stale entries; about 12 KB; no secrets.
