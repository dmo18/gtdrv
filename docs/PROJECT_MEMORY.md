# Palmjacked project memory

Shared, durable engineering memory for Claude, Codex and any other agent.
Short-term coordination lives in `docs/ACTIVE_WORK.md`. Rules for code are in
`CLAUDE.md`. The full owner instructions are the project instructions in the
Claude project. Last reviewed 2026-12-20 (0.58.54 live).

Labels: **[fact]** verified in the repo, **[decision]** approved by D (the
owner), **[proposed]** not yet approved, **[open]** unresolved.
Source of truth, highest first: latest owner decision, repo files, deploy
records and live site, `ACTIVE_WORK.md`, repo instructions and tests, this
file, internal memory. Never confuse proposed with approved, generated with
promoted, numeric with visual approval, merged with published, emulated with
physical, or implemented with verified.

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
- [decision] South Beach is the only launch region; unfinished regions stay in
  the code but are unreachable in normal play. No separate starter map, no
  mandatory tutorial or registration; first drive within 30 s, with no visible
  world construction or model swaps at startup.
- [decision] Polish before geographic expansion. Defer multiplayer, global
  leaderboards, subscriptions, in-app purchases, big map expansions.
- [decision] Existing saves and ownership must survive every update.
- [decision] Normal cornering stays the default (grip only via
  `?corner=grip`). Rewarded-video speed-up (about 1.85x) stays as is.
- [decision] D gives direction, visual approval and subjective feedback only.
  Do not assign repetitive regression testing to D; automate it.
- [decision] Owner communication (D 2026-12-20, permanent, every agent and
  handoff): `docs/OWNER_COMMUNICATION.md`. Red-marked bold capital headings
  (ACTION REQUIRED FROM D, READY FOR YOUR REVIEW, IMPORTANT BLOCKER),
  recommendation first with its reason, lettered or clickable choices, replies
  like `1A, 2B`. Silence or a preselected option is never approval.
- [decision] Master Engineering Directive (D 2026-12-20, after Codex's
  assessment): `docs/directives/2026-12-20-master-engineering-directive.md`.
  Lasting points: improve the shared generation engine and prove it on
  representative families before mass regeneration (regenerate only affected
  assets, tracked by generator version and hash); one authoritative vehicle
  identity at every distance and in every menu; rendered and collision
  dimensions agree (mirror overhang aside); Low is a primary experience and
  its budgets are never raised (internal goal: about 15% headroom); every
  visual comparison includes Low; manifests per candidate; Claude rejects
  weak candidates, Codex reviews, then D. Claude internal memory stays off.
- [decision] Versions: development branches never claim a version; the
  integration owner sets the next free one just before publishing.
- [decision] Repository housekeeping: no deletion of evidence, history
  rewrite or branch removal without D.
- [decision] Free infrastructure only: no paid services or external AI APIs
  without D's authorization.
- Full history of owner asks: `docs/OWNER_REQUESTS.md`.

## 3. Architecture and stack
- [fact] JS ES modules, three.js, esbuild to `dist/`; Capacitor wrapper in
  `android/` (bundled assets, no `server.url`); offline via `public/sw.js`.
  Fixed-step, seeded, node-testable logic: rules in `CLAUDE.md`. Saves and migrations: `src/core/save.js`, `src/systems/session.js`.
- [fact] Map data: OpenStreetMap and Overture buildings (ODbL), credited in
  `docs/ASSET_LICENSES.md` (a test enforces the license list).

## 4. Key directories and files
- `src/game.js` wiring; `src/core/tiers.js` graphics tiers and budgets.
- `src/render/carbody.js`, `vehiclemesh.js`, `authored.js`, `graphics.js`
  vehicle rendering and distance levels; `fleetworker.js`, `lodpack.js` traffic
  model packs; `realcity.js` world streaming and caches.
- `src/ui/touch.js`, `hud.js`, `hudzones.js`, `menu.js`, `title.js` controls
  and menus. `src/audio/` sound engine.
- `scripts/` labs and audits; `scripts/play-lab/` QA driver and Android lab.
- Docs: `PLAN.md`, `STATUS.md` (huge: search, never read whole),
  `RELEASE.md`, `PERF.md`, `ANDROID.md`, `VEHICLE-V6.md`, `AUDIO.md`, `UI.md`.

## 5. Vehicle graphics and asset generation
- [decision] Baywood Grand V6 is the approved starter (0.58.20) and the
  quality reference.
- [decision] Promotion rule: a generated asset replaces production only after
  a matched gameplay comparison shows a visible improvement and D approves it.
  `scripts/vehicle-lab-v6/promote.mjs <id> --approved <image>` is the only
  path (no bypass by renaming); approval images go in `docs/approvals/`. Never
  regenerate an unchanged rejected asset. Geometry checks never qualify: V5
  (`scripts/vehicle-lab/`) passed them, looked worse, got zero approvals.
- [fact] V6 generator: `scripts/vehicle-lab-v6/`, `docs/VEHICLE-V6.md`;
  `trial.mjs` + `compare.py` render matched sheets.
- [decision] 2026-12-17: all current vehicle and craft approvals withheld
  (PR 185 SUV, crossover, minivan, pickup, crew cab, panel van, box truck;
  PR 186 Surfline 24, Tern Roadster, Merlin RS, Wake Dart, Gator Copter).
  Old box truck design rejected. None of PR 194 is approved either. Keep
  all code, generators and candidates.
- [decision] D 2026-12-20: approved Cartway van, Tern Roadster and Merlin RS
  (all three promoted in PR 254, live from 0.58.53); Brigham declined. D's bar: candidates must be "wow",
  not merely better than production ("just ok, not wow").
- [decision] Review sequence: Claude engineers the generator; GitHub
  generates, validates and renders matched comparisons (gameplay plus a
  neutral studio shot, whole vehicle in frame); Claude rejects first; Codex
  reviews the shortlist; D sees only clearly better, commercial-quality cars
  in one "# READY FOR YOUR REVIEW" package. "About even" stays in the lab.
  Index: `docs/VEHICLE_REVIEW.md` (`scripts/vehicle-review/`, workflow
  `vehicle-review.yml`, sheets on the `vehicle-review` branch).
- [decision] One shared platform with category-specific construction
  (sedan, sports, muscle, SUV, pickup, van, truck, bus, motorcycle, boat,
  watercraft, helicopter, plane); never derive one category from another
  (the old box truck inherited the SUV). D authorized the dedicated
  commercial architecture (PR 206) and independent research into other
  methods (e.g. headless Blender); keep whichever looks clearly better.
  Comparisons record the candidate branch and generator commit; never show
  an obsolete or rejected design as current.
- [fact] Blender Lab (`blender-lab.yml`, `scripts/blender-lab/`, 2026-12-20,
  D: Blender runs only in GitHub Actions, never in chat): headless bpy removes
  faces no camera sees (13 to 31 percent of a body) and bakes occlusion, then
  the game's own reduceFleet makes the levels at unchanged budgets; output is
  drop-in `dist/lod/<key>.js` plus before/after sheets on `review/blender-lab`.
  Blender's Decimate at 1,000/500 triangles tore bodies: keep lablod.js for
  reduction. No Blender MCP is reachable from cloud sessions (it drives a
  Blender on the owner's own computer; same bpy API).
- Preserve identity, dimensions, paint and silhouette at every distance.
- Past defects (several fixed; verify before reopening): peeling skins,
  see-through bodies, floating lamps, visible internals, wrong model or color,
  cars vanishing, stray sparks or fire, late loading.

## 6. World generation and streaming
- [fact] South Beach built from real geography (`src/world/miami.js`,
  `sb*.js`, `data/`); `src/render/realcity.js` streams lots and caches.
- [decision] Verify streaming at 80 m/s. Keep normal traffic audits separate
  from collision stress tests; do not rely only on ghost drivers.
- [fact] Street stream budget (realcity.js update): ground driving at any
  speed is capped at FAST_DRIVE.ms (3) a frame; only an unbuilt tile under
  the car or a broken prop's tile gets the CATCH_MS (8) burst (PR 262).
  Check: Stream audit workflow, six scenarios (ordinary, 40 mph, sudden
  turns, rapid camera, max Low and Normal), head vs base; stream-drive
  also reports shader programs made mid-drive.

## 7. Audio
- [fact] Synthesized sound in `src/audio/`; Audio Lab workflow renders
  samples. [open] Audio start and engine response latency (P0 with driving).
- [decision] Radio (D 2026-12-18): Florida/Caribbean stations; in a car or boat
  the radio is the only music (off means silence); new saves start on Coral
  Steel; radio mix lift and ambience duck in `levels.js` RADIO_MIX. docs/AUDIO.md.
- [fact] Android Chrome 'balanced' = 20 ms buffer; Android asks 0.05 s
  (`ANDROID_LATENCY`, ?audio=balanced to compare). Silent beds park via
  `level()`; radio/score scheduled 1.5 s ahead. Feedback report `audio:`
  line has underruns (playbackStats). docs/AUDIO.md "Lock-ups".

## 8. Gameplay and progression
- [decision] One shared fuel reserve for owned and stolen cars; emergency fuel
  recovery; offline refills always available. Free starter cars.
- [decision] Points stay useful; lifetime score is separate from spendable
  points (`src/core/wallet.js`). Refunds and migration grants are idempotent.
  Economy sims cover casual, frequent, returning, no-ads, reward-using and
  high-progression players (`docs/ECONOMY.md`).
- [decision] Sunchaser, Tidewinder and Night Heron are earned by achievement
  only (`src/core/rewardcars.js`): never points, purchases or videos. Show
  locked previews and progress.
- [decision] Advanced cars and cosmetics may offer a rewarded-video shortcut
  only when an equivalent gameplay path exists.
- [decision] Testing profile: five taps on the About/version line
  (`src/ui/title.js`, `src/core/testmode.js`) give a separate save with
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
  tests (`src/core/rewarded.js`; no real AdMob bridge yet). Fuel and ammo
  refill with points or a video; essential play works offline without ads.
- [decision] In-app purchases deferred; PR #1 (Play Billing) parked.
- [proposed] Google Play Games cloud saves: full snapshots, never field-by-
  field balance merges; progression separate from entitlements. Not built.
- [decision] No production ads, billing or credentials without D's say-so.

## 10. Mobile controls and HUD
- [decision] Android landscape touch. Handbrake never in a submenu; steer,
  throttle and handbrake work together. Essential controls visible, fixed,
  away from exit actions; no HUD overlap (`src/ui/hudzones.js`).
  Frequent functions take at most 2 interactions. Support size, opacity,
  sensitivity, handedness, position and restore defaults.

## 11. GitHub Actions and testing
- [fact] `pages.yml`: lint, `test:ci`, build, smoke, publish on the default
  branch; perf job non-blocking; `[wip]` commits skip it.
- [fact] Other workflows: release stability, integration QA, audio, drive and
  LOD audits, South Beach content and heap soaks, Vehicle V6, fleet fit, HUD,
  UI and touch sweeps, Play Labs, economy. Extend them before building new.
- [decision] Every required check must run; a missing check fails the
  summary. Keep thresholds; do not loosen a test to get green.
- [fact] `test/us-english.test.js` enforces US spelling in `docs/*.md`.
- [fact] Glitch Lab (`scripts/glitch-lab.mjs`, `glitch-lab.yml`, 0.58.47):
  title pacing on a played 60 Hz refresh, starter car paint Low vs Normal,
  player car glass (present, not pale, 2 hours, 3 views), traffic car pop
  and shade at each distance level switch (same spot, both levels), road
  detail pop when far tiles switch. Built after D found these on 0.58.46 and
  0.58.50 by hand; `--dist` checks old builds.
- [fact] Lab near level (Low's own car, close traffic) draws the model's
  see-through glass mesh; reduced L1/L2 bake glass opaque, lit to match
  (no metal, no clear coat, no skyline). Starter paint 0x1d4f9c (was indigo
  0x392965; `starterPaint` maps saved old paint).
- [fact] A bank sound may be a generator (`*name(rng)`, `yield` between
  stages, `yield* harmonizeParts`): banks.js runs a stage a job, same
  samples. Keep any single main-thread task under ~10 ms on a desktop:
  GitHub's runner at 4x CPU is about 10x (glitch-lab title, limit 150 ms).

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
- [decision] Two-hour memory growth target +10% (original conditions).
  [open] Two-hour soak on live da54fd9 (run 50654245678, 2026-12-20):
  +11.57% (85.2 to 95.1 MB); without V8 compiled code (soak.mjs
  growthNoCode, diagnostic only) +6.67%; compiled code alone 27.9 to 33.9 MB.
  Plateau after 50 min, no leak. Target stays on the total. D authorized
  continued memory optimization; no repeat soak without a new question.
- [decision] Target at least 30 FPS sustained on lower-end supported phones,
  60 where practical.
- [decision] Responsiveness first: measure frame pacing, input latency, sim
  slowdown, memory, draw calls, loading. Headless CI numbers are relative.
  Detail: `docs/PERF.md`.

## 14. Publishing
- [fact] Default branch `ccr-ab955321-f0bcru` publishes: a non-wip code push
  deploys Pages and tags `v<version>`. Integration owner only; steps in
  `docs/RELEASE.md`.
- [decision] Verified web publishing about every 20 to 30 minutes; never
  broken work, never skipped checks; sequential versions, rollback tags,
  saves kept; [open] a newer pending publish run replaces an older pending one
  (`concurrency` in `pages.yml`), so a checkpoint can be skipped.
- [decision] No Google Play upload without D's explicit authorization.
- [fact] `pages.yml` ignores Markdown-only pushes (memory edits never
  republish). After each deploy its `record` job commits `release/last.json`;
  merge the default branch before the next push there.

## 15. Proven solutions
- Shared live cap (core/spatial.js LIVE_CAP 80): berth craft count against it,
  so the fleet holds craft only within FLEET_LIVE_M 700 m (put away untouched
  past 900 m; map still shows empty berths). Before 0.58.47 every berth (41
  craft) was alive and only 8 of 40 parked cars spawned. Check:
  `scripts/exit-car-lab.mjs` (Exit Lab workflow), median nearest enterable car
  after exit must stay under 40 m.
- People geometry stored compact (normals and colors 16 bit, bone data in
  bytes, colors at half value with the material color 2): 7.0 to 4.2 MB for
  every look's two bodies, pixel-identical. People v2 (pedestrians on the
  Blender head, social clips of chatting pairs) sits behind
  `src/core/peoplestyle.js`; People Lab is `scripts/people-lab/run.mjs`,
  in-game shots `npm run seen -- people [--people=v2]`.
- Build-time traffic LOD packs removed on-phone model work (0.58.24); worker
  unpack moved the rest off the driving thread (0.58.25).
- Android HOME pauses and saves on `pagehide`/`freeze` (0.58.22).
- Look pass (2026-12-18, D approved): Low tier building shadows come from
  the AO contact frames swept along the sun in the vertex shader
  (`src/render/castshade.js`, stencil on, no extra calls or triangles);
  sun-side haze glow in the fog chunk (`hazeglow.js`); golden hour a third
  longer with the same day length (`daynight.js clockRate`). Screenshot
  harness: `scripts/look-shots.mjs` + `look-sheet.py` (hold the tier, set
  the hour again after a tier change or the Low look is stale).

- Pop-free road detail (0.58.47): paint, decals and AO/Low building
  shadows fade by `cityFade`/`uFadeFar` before the tile middle level
  (`realcity.js` fadeR), so no 300 m block appears at once. On Low the cars'
  own sky map runs at the scene's environmentIntensity (`carEnvIntensity`);
  at 1 it washed paint out. The tone lift works on luminance only.
  The title draws at 30 fps (`TITLE_FPS`); sound bank slices and the map
  raster run a slice a frame.

- [decision] D 2026-12-20 (reference videos are bright noon street play):
  new games start at 10:30 (`miami-spots.js startView.time`); the title
  stays at dusk. Window glass by day: `frontmesh.js glassWindows`, facade
  pane maps `textures.js paneCanvas`.

## 16. Outstanding technical issues
- [open] P0: driving still sluggish. Suspects to measure: gear-change torque
  gaps and about 200 KB allocation per frame. Needs an automated
  input-to-response benchmark; keep normal cornering.
- [open] Memory +11.6% vs +10% target (code warm-up is most of it, see 13).
- [open] Frame pacing: the 36 to 55 ms steps at 4x CPU are V8 full
  collections (stream-drive --trace-gc), about two a minute, landing in
  whichever system runs; garbage about 375 KB a frame on Normal
  (--alloc: ground net1Job, vehicle step, realcity update, traffic).
- [open] First run only: the quality probe switching tier behind the title
  compiles about 15 programs in one frame (0.5 s in headless); sound bank
  jobs up to 26 ms each on desktop.
- [open] Emulator and CI defects of the moment: see `docs/ACTIVE_WORK.md`.
- [open] Title About text may still claim "no ads and no purchases"; verify.

## 17. Current priorities (owner order)
Brand; driving, controls, opening; Android performance; fun sandbox;
progression, ads, cloud saves; sharing; store graphics.
Live priorities and owners: `docs/ACTIVE_WORK.md`.

## 18. Responsibilities
- D: product owner; strategy, approvals, subjective feedback.
- Claude: coordination, implementation, agents, integration, publishing, CI.
- Codex: independent engineering, architecture and quality review, planning;
  PRs to the integration branch like any agent.
- GitHub Actions: generation, rendering, simulation, emulation, profiling,
  regression checks, publishing.
- One owner per file area (`docs/ACTIVE_WORK.md`); no duplicate investigations.

## Maintaining this file
[decision] D will not enable Claude internal memory (settled; do not ask).
GitHub is the permanent record: this file, `ACTIVE_WORK.md`,
`VEHICLE_REVIEW.md`, `CLAUDE.md`, `AGENTS.md`.
Never claim a memory update without verifying the file on GitHub.
Update it on owner decisions, architecture changes, resolved recurring
defects, new test systems, constraints and campaign ends. Replace stale
entries; keep under about 12 KB; no secrets or transcripts.
