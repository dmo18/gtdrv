# Palmjacked project memory

Shared, durable memory for Claude, Codex and every agent. Short-term
coordination: `docs/ACTIVE_WORK.md`; code rules: `CLAUDE.md`; detail:
`docs/ENGINEERING_NOTES.md`. Last reviewed 2026-12-20 (0.58.58 live).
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
- [decision] South Beach is the only launch region; unfinished regions stay in
  the code but are unreachable in normal play. No separate starter map, no
  mandatory tutorial or registration; first drive within 30 s, with no visible
  world construction or model swaps at startup.
- [decision] Opening (D 2026-12-22): a fast, clear first one to two minutes. A1 Check-In has a
  getaway lap (Ocean Drive, 6th, Collins, 11th, the ramp twice); its one-lane streets stay free of
  traffic (`sbslice.js` LAP_ZONES). Check with `scripts/opening-film.mjs`.
- [decision] Polish before geographic expansion. Defer multiplayer, global
  leaderboards, subscriptions, in-app purchases, big map expansions.
- [decision] Existing saves and ownership must survive every update.
- [decision] Normal cornering stays the default (grip only via
  `?corner=grip`). Rewarded-video speed-up (about 1.85x) stays as is.
- [decision] D gives direction, visual approval and subjective feedback only.
  Do not assign repetitive regression testing to D; automate it.
- [decision] Owner communication (permanent): `docs/OWNER_COMMUNICATION.md`.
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
- [fact] Cage generator (Blender, `scripts/blender-kit/cage.py`, designs in
  `cage_designs.json`, lab `tallgrass-lab.yml`): one SUV section template per
  car; good for SUV, crossover, sedan, midsize, convertible, taxi, not for
  categories that need their own construction. Lamp housings stop where the
  nose turns away (`_clip`). D approved its Tallgrass, Sandpiper, Brigham
  (2026-12-22); spec height also drives handling (`tallK`), camera and dash.
- [fact] Trimmed-surface generator (`scripts/blender-kit/coupe.py`, one dict
  per car in `coupe_designs.py`, lab `coupe-lab.yml`): each car from its own
  plan, section and roof curves; lamps and windows cut as outlines, no
  booleans. D approved its Kestrel, Redtail and (second drawing, a rounder
  fastback; the flat-nosed three-box was "ugly") Marlow, 2026-12-22. Keep bodies
  widest at the shoulder line or the fender shadow goes blocky in the game.
- [fact] Emulator Play Lab cannot measure frame rate (software GPU, 250 ms
  frames for every build): use it for correctness, phones for performance.
- Preserve identity, dimensions, paint and silhouette at every distance.
- Past defects (several fixed; verify before reopening): peeling skins,
  see-through bodies, floating lamps, visible internals, wrong model or color,
  cars vanishing, stray sparks or fire, late loading.

## 6. World generation and streaming
- [fact] South Beach built from real geography (`src/world/miami.js`,
  `sb*.js`, `data/`); `src/render/realcity.js` streams lots and caches.
- [decision] Verify streaming at 80 m/s. Keep normal traffic audits separate
  from collision stress tests; do not rely only on ghost drivers.
- [fact] Street streaming budget 3 ms a frame while driving, 8 ms bursts only
  for an unbuilt tile under the car (PR 262); Stream audit workflow.
- [fact] Smoke's 80 m/s street check (`scripts/play-lab/graphics.mjs`) counts
  work, not time, and starts each of its four drives cold (`stream.cold()`,
  four start tiles, the car standing 0, 20, 30, 60 frames first): the same
  numbers on every machine. Its old one-in-three failure was a half-built
  side tile finished before the street ahead; the streamer now sets that
  tile aside (`parked`, `test/streamroad.test.js`). Passes at 0.01 ms a
  clock reading, fails from 0.015: little headroom, so a real slowdown shows.

## 7. Audio
- [fact] Synthesized sound in `src/audio/`; Audio Lab workflow renders
  samples. [open] Audio start and engine response latency (P0 with driving).
- [decision] Radio (D 2026-12-18): Florida/Caribbean stations; in a car or boat
  the radio is the only music (off means silence); new saves start on Coral
  Steel; radio mix lift and ambience duck in `levels.js` RADIO_MIX. docs/AUDIO.md.
- [fact] Android audio latency and lock-up notes: docs/AUDIO.md.
- [fact] `scripts/audio-drive.mjs` (Audio lab): the real game, a recorded
  drive, each moment measured whole and through a phone-speaker curve.
  Judge mix changes with it, not with buffer tables alone.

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
- [fact] Player looks (2026-12-22, D: "change/skin ur character (more videos/ads)"): `core/charlook.js`
  (hair, build, skin as `wallet.body`; free), `core/wardrobe.js` + `ui/wardrobe.js` (the Seagrape Threads
  screen). Every sold outfit and dyed hair color is in `VIDEO_KEYS`; story outfits never. Skin tone is
  on (`BODY_SKIN_READY`, 8 tones; the hero head follows `look.skin`). Streetwear outfits are drawn by
  `render/persongear.js` through `setPersonGear` (prints, hats, shades; near body only, far budget 900).
- [decision] Advanced cars and cosmetics may offer a rewarded-video shortcut
  only when an equivalent gameplay path exists.
- [decision] Best car first (D 2026-12-22): a new game drives Check-In in a
  loaned Kestrel, handed back where the mission ends (lent once); the showroom
  lends any car on sale for a 2 minute test drive: first per model free, then
  one optional video or points. Never the three achievement cars, never a
  crash penalty, nothing owned is taken (`src/core/loaner.js`).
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
- [fact] Glitch Lab (`scripts/glitch-lab.mjs`, `glitch-lab.yml`): title pacing,
  starter paint and glass, level-switch pop and shade, road pop; its title
  limit is 150 ms at 4x CPU. Detail, Low car glass and bank-sound jobs:
  ENGINEERING_NOTES.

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
- [decision] Verified web publishing about every 20 to 30 minutes; never
  broken work or skipped checks; sequential versions, rollback tags.
- [decision] D 2026-12-22: publish to the test site as soon as the required
  checks are green, bundling whatever is merged; our checks plus D's look at
  the pictures decide car promotions (no Codex gate); one approval card for
  all pending cars; when a release needs the Android emulator test, dispatch
  it beside the other checks, not after. Reference picture changes still
  need D (reviewed proposal, merged only on D's approval).
- [decision] No Google Play upload without D's explicit authorization.
- [fact] `pages.yml` ignores Markdown-only pushes (memory edits never
  republish). After each deploy its `record` job commits `release/last.json`;
  merge the default branch before the next push there.

## 15. Proven solutions
Detail moved to `docs/ENGINEERING_NOTES.md` (fleet live cap and Exit Lab, compact people
geometry, traffic LOD packs, Android pause, Low look pass, pop-free road
detail, start time and window glass, car shadows).

- Body kits (2026-12-22): a car's body geometry also holds its road contact shadow (`CLS.SHADOW`) and changes
  while driven (traffic level, full model). Anything fitted to a body must skip the shadow and refit per
  geometry: `src/render/kitfit.js` (outline maps, parts cut to the body), `test/kitfit.test.js`.

## 16. Outstanding technical issues
- [open] P0: driving still sluggish. Suspects to measure: gear-change torque
  gaps and about 200 KB allocation per frame. Needs an automated
  input-to-response benchmark; keep normal cornering.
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
