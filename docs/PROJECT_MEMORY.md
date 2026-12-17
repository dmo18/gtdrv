# Palmjacked project memory

Shared, durable engineering memory for Claude, Codex and any other agent.
Short-term coordination lives in `docs/ACTIVE_WORK.md`. Rules for code are in
`CLAUDE.md`. Last reviewed 2026-12-17 (0.58.25).

Labels: **[fact]** verified in the repo, **[decision]** approved by D (the
owner), **[proposed]** not yet approved, **[open]** unresolved. Verify anything
about versions, branches, PRs or CI against GitHub before acting on it.

## 1. Identity and commercial goal
- [fact] Palmjacked: Miami Open World. Publisher SSI18, owned by Solutions
  Squad, Inc. Package `com.ssi18.palmjacked` (permanent after the first Play
  upload). Tagline "Paradise. With a wanted level." Repo `dmo18/gtdrv`.
- [fact] Live test site: https://dmo18.github.io/gtdrv/ (the one place D tests;
  do not require APK installs for routine feedback).
- [decision] Original only: no names, maps, art or branding from existing
  games. Retro-tropical palette (turquoise, coral, sunset orange, yellow, deep
  purple). Brand kit and store copy are outside the repo (project files
  `brand-kit/`); identifiers like domain and socials are not reserved yet.
- [decision] Goal: a profitable free-to-play sandbox people return to, share
  and recommend. Every major decision should help download, retention,
  sharing or rewarded-ad value.

## 2. Owner preferences and approved decisions
- [decision] South Beach is the only launch region. No separate starter map,
  no mandatory tutorial or registration; the player drives almost at once.
  Unfinished regions stay in the code for later expansion.
- [decision] Polish before geographic expansion. Defer multiplayer, global
  leaderboards, subscriptions, in-app purchases, big map expansions.
- [decision] Existing saves and ownership must survive every update.
- [decision] Normal cornering is the default; grip mode stays behind
  `?corner=grip`. Rewarded-video speed-up (about 1.85x) stays as is.
  Seated driver hands removed, dashboard polished (0.58.23).
- [decision] D gives direction, visual approval and subjective feedback only.
  Do not assign repetitive regression testing to D; automate it.
- Full history of owner asks: `docs/OWNER_REQUESTS.md`.

## 3. Architecture and stack
- [fact] Plain JavaScript ES modules, three.js, esbuild bundle to `dist/`.
  Capacitor Android wrapper in `android/` (bundled assets, no `server.url`, no
  cleartext). Service worker `public/sw.js` (cache-first) for offline play.
- [fact] Fixed 1/60 s steps (`src/core/loop.js`), seeded `createRng`
  (`src/core/rng.js`), no wall-clock time in logic, no runtime network.
- [fact] Pure logic (`src/core`, `src/world`, `src/entities`, rule cores in
  `src/systems`) runs in node tests; rendering only in `src/render`, DOM in
  `src/ui`. Saves and migrations: `src/core/save.js`, `src/systems/session.js`.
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
- Docs: `docs/PLAN.md` (architecture plan), `docs/STATUS.md` (very large
  changelog: search it, never read whole), `docs/RELEASE.md`, `docs/PERF.md`,
  `docs/ANDROID.md`, `docs/VEHICLE-V6.md`, `docs/AUDIO.md`, `docs/ECONOMY.md`,
  `docs/UI.md`, `docs/SOUTH_BEACH_LAUNCH.md`.

## 5. Vehicle graphics and asset generation
- [decision] Vehicle looks are a top priority. Baywood Grand V6 is the
  approved starter (D, 2026-12-17, shipped 0.58.20) and the quality reference.
- [decision] Promotion rule: a generated asset replaces production only after
  a matched gameplay comparison shows a visible improvement and D approves it.
  `scripts/vehicle-lab-v6/promote.mjs <id> --approved <image>` is the only
  path; approval images go in `docs/approvals/`. Geometry checks alone never
  qualify. Earlier generators (V5 `scripts/vehicle-lab/`) passed checks but
  looked worse; three V5 rounds earned zero approvals.
- [fact] V6 (`scripts/vehicle-lab-v6/`, `docs/VEHICLE-V6.md`): section levels
  per x with hard creases, superellipse nose and tail, arch cuts, interior
  lining, production wheel. `trial.mjs` + `compare.py` render matched sheets.
- [open] Harbor Patrol, Causeway XL, Ember 428, Pocket Coupe, Keyrunner and
  the pickup are candidates only; none is a clear improvement yet.
- Preserve identity, dimensions, paint, attachments and silhouette at every
  distance. Improve the shared generator rather than hand-building one car.
- Historical defects (several fixed; verify before reopening): peeling skins,
  see-through roofs and bodies, floating headlights, visible internals, wrong
  model or color swaps, cars vanishing briefly, stray sparks and fire, late
  model loading.

## 6. World generation and streaming
- [fact] South Beach built from real geography (`src/world/miami.js`,
  `sb*.js`, `data/`); `src/render/realcity.js` streams lots and caches.
- [fact] Since 0.58.24 traffic distance models are prebuilt at build time
  (dist about 26 to 33 MB); since 0.58.25 they unpack in the fleet worker.

## 7. Audio
- [fact] Synthesized engine, ambience, radio and event sounds in `src/audio/`
  (`engines.js`, `wander.js`, `radio.js`). Audio Lab workflow renders samples.
  D confirmed sound works on their phone. [open] Owner reported delayed audio
  before 0.58.24; not yet reconfirmed.

## 8. Gameplay and progression
- [decision] One shared fuel reserve for owned and stolen cars; emergency fuel
  recovery; offline refills always available. Free starter cars.
- [decision] Points stay useful; lifetime score is separate from spendable
  points (`src/core/wallet.js`).
- [decision] Sunchaser, Tidewinder and Night Heron are earned by achievement
  only (`src/core/rewardcars.js`): never points, purchases or videos.
- [decision] Advanced cars and cosmetics may offer a rewarded-video shortcut
  only when an equivalent gameplay path exists.
- [fact] Testing profile: five taps on the About/version line
  (`src/ui/title.js`, `src/core/testmode.js`) give a separate save with
  unlimited points and fuel. It must never touch normal saves, reward
  accounting or future cloud sync.
- Retention through fun; never punish missed days.

## 9. Monetization and cloud saves
- [decision] Primary revenue: voluntary rewarded video (Google AdMob). No
  forced ads, banners or interstitials, nothing during driving, combat or
  missions. Consumables (ammo, fuel) refill with points or a video. Essential
  play works offline and with ads unavailable (`src/core/rewarded.js` has a
  test provider; no real AdMob bridge yet).
- [decision] In-app purchases deferred; PR #1 (Play Billing) parked.
- [proposed] Google Play Games cloud saves, kept separate from purchase
  entitlements. Not built.
- [decision] Never enable production ads, billing or credentials without D's
  explicit authorization. Never incentivize ratings.

## 10. Mobile controls and HUD
- [decision] Target: Android phones in landscape, Chrome or WebView, touch.
- [decision] Handbrake never moves into a submenu. Steering, throttle and
  handbrake work at the same time. Essential controls stay visible, reachable,
  in fixed places and away from exit actions. No overlap between HUD,
  notifications and controls (`src/ui/hudzones.js`, HUD and UI sweep labs).
  Control matrix: project files `controls-redesign/`.

## 11. GitHub Actions and testing
- [fact] `pages.yml` "Check and publish": lint, `test:ci`, build, smoke;
  publishes on push to the default branch. Perf tests run in a non-blocking job.
  `[wip]` in the commit message skips check and publish. Markdown-only pushes
  are ignored (see section 14).
- [fact] Other workflows (`.github/workflows/`): release stability (offline,
  soak), integration QA, audio, drive and LOD audits, South Beach content and
  heap soaks, Vehicle V6, fleet fit, HUD, UI and touch sweeps, Play Labs,
  economy sims. Reuse and extend them before building new ones.
- [decision] Every required check must run; a missing check fails the
  summary. Keep thresholds; do not loosen a test to get green.
- [fact] `test/us-english.test.js` enforces US spelling in `docs/*.md`.

## 12. Android emulator lab
- [fact] Play Lab Android: six profiles, Android 11, 13 and 15, each compact
  and large, on software emulators (`play-lab-android.yml`, dispatch only).
- [decision] Emulator results never prove real-device thermals, GPU frame
  rate, battery or touch latency. Issue #121 tracks physical-device checks.

## 13. Performance budgets
- [fact] Tiers in `src/core/tiers.js`: Low 130 calls, 120,000 triangles, 48
  programs (boot sits near 101 calls and 117k to 119k triangles, so any Low
  cost needs a matching saving); Normal 210 calls, 295k; High 270, 425k.
- [decision] Two-hour memory growth target +10%. [open] Last measured +12.7%
  (bounded caches, no leak); fix needs distance-based cache eviction.
- [decision] Responsiveness first: measure frame pacing, input latency, sim
  slowdown, memory, draw calls, loading. Headless CI numbers are relative only.
- Detail: `docs/PERF.md`, project files `campaign3/agent8-memory-perf.md`.

## 14. Publishing
- [fact] Default branch `ccr-ab955321-f0bcru` is the publishing branch; any
  non-wip code push there deploys GitHub Pages and tags `v<version>`. Only the
  integration owner pushes there. Steps: `docs/RELEASE.md` (`npm run gate`,
  `npm run bump`).
- [decision] D authorizes incremental verified web publishing during active
  campaigns, about every 20 to 30 minutes when a checkpoint is ready.
  Sequential versions, rollback tags, save compatibility, never skip checks.
- [decision] No Google Play upload without D's explicit authorization.
- [fact] Memory-only changes: `pages.yml` ignores pushes that touch only
  Markdown files, so editing this file never republishes the game.

## 15. Proven solutions
- Build-time traffic LOD packs removed on-phone model work (0.58.24); worker
  unpack moved the rest off the driving thread (0.58.25).
- Android HOME pauses and saves on `pagehide`/`freeze` (0.58.22).
- Distant traffic keeps body, roof, windows and lamps (PR 169); slow phones
  retry timed-out LOD reductions (PR 177).
- Play Lab taps use kernel-level touches (slow `input tap` was a long press).
- Offline test flake: the third navigation leaves a page mid-drive on a
  2-vCPU runner; stop the loop or use `waitUntil: 'commit'` with a longer
  timeout before calling it an offline defect.

## 16. Outstanding technical issues
- [open] D reports driving still sluggish after 0.58.24 (P0, performance).
- [open] Memory +12.7% vs +10% target.
- [open] Android 15 large ANR and Android 15 compact knock-out after Play on
  the emulator lab.
- [open] CI noise: offline verify timing, South Beach content d5 screenshot
  stall, perf H1 budget 8.1 vs 8 ms, audio pitch check.
- [open] Title About text may still claim "no ads and no purchases"; verify.
- [open] `release/last.json` still records 0.56.0; `release:record` is not run.

## 17. Current priorities (owner order)
1. Brand identity. 2. Driving, controls, opening. 3. Android performance.
4. Fun sandbox gameplay. 5. Progression, rewarded ads, cloud saves.
6. Sharing and repeatable challenges. 7. Store graphics and videos.
Live priorities and owners: `docs/ACTIVE_WORK.md`.

## 18. Responsibilities
- D: product owner; strategy, approvals, subjective feedback.
- Claude: coordination, implementation, parallel agents, integration and
  publishing, GitHub workflows, automated testing.
- Codex: independent engineering, architecture review, quality assessment,
  planning; sends PRs to the integration branch like any agent.
- GitHub Actions: batch generation, geometry, screenshots, simulation,
  emulation, profiling, regression checks, publishing.
- One owner per file area (table in `docs/ACTIVE_WORK.md`); never start a
  parallel investigation of something another agent owns.

## Maintaining this file
Update it when an owner decision, architecture change, resolved recurring
defect, new test system, performance constraint, product requirement or
campaign conclusion happens. Replace stale entries; do not append history.
Keep under about 12 KB. Never store credentials, keys, account details or
transcripts. Details belong in linked docs.
