# Palmjacked project memory

Shared, durable engineering memory for Claude, Codex and any other agent.
Short-term coordination lives in `docs/ACTIVE_WORK.md`. Rules for code are in
`CLAUDE.md`. The full owner instructions are the project instructions in the
Claude project. Last reviewed 2026-12-17 (0.58.26).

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
- [decision] Normal cornering is the default; grip mode stays behind
  `?corner=grip`. Rewarded-video speed-up (about 1.85x) stays as is.
  Seated driver hands removed, dashboard polished (0.58.23).
- [decision] D gives direction, visual approval and subjective feedback only.
  Do not assign repetitive regression testing to D; automate it.
- [decision] Owner headings: "# ACTION REQUIRED FROM D", "# READY FOR YOUR
  REVIEW", "# IMPORTANT BLOCKER"; one bundled review package.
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
- [decision] Review sequence (D, 2026-12-17): generator, GitHub generation,
  validation and matched comparisons, Claude's preliminary rejection, Codex
  review, then D for exceptional replacements only. Never send D unreviewed
  candidates. Index: `docs/VEHICLE_REVIEW.md` (`scripts/vehicle-review/`,
  workflow `vehicle-review.yml`, sheets on the `vehicle-review` branch).
- [decision] D withheld every PR 185 and PR 186 candidate (2026-12-17); the
  Stockman box truck is rejected as is. None of PR 194 is approved either.
- Preserve identity, dimensions, paint, attachments and silhouette at every
  distance. Improve the shared generator rather than hand-building one car.
- Past defects (several fixed; verify before reopening): peeling skins,
  see-through bodies, floating lamps, visible internals, wrong model or color,
  cars vanishing, stray sparks or fire, late loading.

## 6. World generation and streaming
- [fact] South Beach built from real geography (`src/world/miami.js`,
  `sb*.js`, `data/`); `src/render/realcity.js` streams lots and caches.
- [decision] Verify streaming at 80 m/s. Keep normal traffic audits separate
  from collision stress tests; do not rely only on ghost drivers.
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
  points (`src/core/wallet.js`). Refunds and migration grants are idempotent.
  Economy sims cover casual, frequent, returning, no-ads, reward-using and
  high-progression players (`docs/ECONOMY.md`).
- [decision] Sunchaser, Tidewinder and Night Heron are earned by achievement
  only (`src/core/rewardcars.js`): never points, purchases or videos. Show
  locked previews and progress.
- [decision] Advanced cars and cosmetics may offer a rewarded-video shortcut
  only when an equivalent gameplay path exists.
- [fact] Testing profile: five taps on the About/version line
  (`src/ui/title.js`, `src/core/testmode.js`) give a separate save with
  unlimited points and fuel. Isolated from saves, rewards, cloud sync,
  progression and entitlements. [open] Restrict it before production.
- Retention through fun; never punish missed days.

## 9. Monetization and cloud saves
- [decision] Revenue: voluntary AdMob rewarded video only. No interstitials,
  banners, loot boxes, excess currencies, or ads during driving, combat or
  missions. Grant only on a confirmed earned-reward callback, with duplicate
  protection, cooldowns, caps and an offline alternative; fake providers in
  tests. Fuel and ammo refill with points or a video. Essential
  play works offline and with ads unavailable (`src/core/rewarded.js` has a
  test provider; no real AdMob bridge yet).
- [decision] In-app purchases deferred; PR #1 (Play Billing) parked.
- [proposed] Google Play Games cloud saves: full snapshots, never field-by-
  field balance merges; progression separate from entitlements. Not built.
- [decision] Never enable production ads, billing or credentials without D's
  explicit authorization. Never incentivize ratings.

## 10. Mobile controls and HUD
- [decision] Target: Android phones in landscape, Chrome or WebView, touch.
- [decision] Handbrake never moves into a submenu. Steering, throttle and
  handbrake work at the same time. Essential controls stay visible, reachable,
  in fixed places and away from exit actions. No overlap between HUD,
  notifications and controls (`src/ui/hudzones.js`, HUD and UI sweep labs).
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

## 12. Android emulator lab
- [fact] Play Lab Android: six profiles, Android 11, 13 and 15, each compact
  and large, on software emulators (`play-lab-android.yml`, dispatch only).
- [decision] Emulator results never prove real-device thermals, GPU frame
  rate, battery or touch latency. Issue #121 tracks physical-device checks.

## 13. Performance budgets
- [fact] Tiers in `src/core/tiers.js`: Low 130 calls, 120,000 triangles, 48
  programs (boot sits near 101 calls and 117k to 119k triangles, so any Low
  cost needs a matching saving); Normal 210 calls, 295k; High 270, 425k.
- [decision] Never raise budgets or move baselines to pass a check.
- [decision] Two-hour memory growth target +10% (original conditions).
  [open] Last +12.7% (bounded caches, no leak); needs distance eviction.
- [decision] Responsiveness first: measure frame pacing, input latency, sim
  slowdown, memory, draw calls, loading. Headless CI numbers are relative.
  Detail: `docs/PERF.md`.

## 14. Publishing
- [fact] Default branch `ccr-ab955321-f0bcru` is the publishing branch; any
  non-wip code push there deploys GitHub Pages and tags `v<version>`. Only the
  integration owner pushes there. Steps: `docs/RELEASE.md` (`npm run gate`,
  `npm run bump`).
- [decision] D authorizes incremental verified web publishing during active
  campaigns, about every 20 to 30 minutes when a checkpoint is ready.
  Never publish broken work to hit the schedule. Sequential versions,
  rollback tags, save compatibility, never skip checks. Keep the last working
  release; [open] a newer pending publish run replaces an older pending one
  (`concurrency` in `pages.yml`), so a checkpoint can be skipped.
- [decision] No Google Play upload without D's explicit authorization.
- [fact] `pages.yml` ignores Markdown-only pushes (memory edits never
  republish). After each deploy its `record` job commits `release/last.json`;
  merge the default branch before the next push there.

## 15. Proven solutions
- Build-time traffic LOD packs removed on-phone model work (0.58.24); worker
  unpack moved the rest off the driving thread (0.58.25).
- Android HOME pauses and saves on `pagehide`/`freeze` (0.58.22).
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

## 17. Current priorities (owner order)
1. Brand identity. 2. Driving, controls, opening. 3. Android performance.
4. Fun sandbox gameplay. 5. Progression, rewarded ads, cloud saves.
6. Sharing and repeatable challenges. 7. Store graphics and videos.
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
Internal Claude memory is off for this project; this file is the record.
Never claim a memory update without verifying the file on GitHub.
Update it on owner decisions, architecture changes, resolved recurring
defects, new test systems, constraints and campaign ends. Replace stale
entries; keep under about 12 KB; no secrets or transcripts.
