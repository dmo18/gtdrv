# Active work

Short-term coordination. Durable knowledge goes in `docs/PROJECT_MEMORY.md`.
Replace stale rows during each reconciliation; do not keep history here (the
previous version of this file is in git history, commit 3fa2e62).
Verify everything below against GitHub before acting on it.

**Last updated:** 2026-12-29 01:05 UTC, release record 0.58.108 by the integration owner,
branch `claude/project-thread-0sd1rq` (the release record below is the integration owner's).

"Stabilize game for Play testing", branch `claude/project-thread-vr3umm`.
thread "Inventory and finish all graphics work", branch `claude/project-thread-d9ld9n`.

**Last updated:** 2026-12-25 04:35 UTC, promo codes entry by thread "Add promo codes for free rewards",
branch `claude/project-thread-0sfz05` (release record below is the integration owner's, 02:25 UTC).

## Nine graphics and physics features (thread "Add nine advanced graphics and physics", 2026-12-29 01:10 UTC)
- Branch `claude/project-thread-d9z6kw`, base 0.58.106, PR 445. D's list audited against the code: in the game are
  hard-surface modeling, procedural architecture, traffic simulation, wet-surface shading, dynamic lights (six
  nearest lamps in the road shader). Partial: inverse kinematics (driver's arms only, `seatdriver.js armReach`),
  fracture, fire (sprites). Motion blur only behind `?look=real`.
- D 00:46 UTC: motion blur stays in the real-look switch until that look is smooth on a phone; fire with body on
  Normal and High, Low unchanged; no on-foot inverse kinematics.
- Done: 'chunk' props fracture into 2 to 5 pieces (`carparts.js fracturePlan`); fire body, fire-lit smoke and road
  glow at quality 1 and up (`blastplan.js FIRE_BODY`). No new draw call or program. Lint, test:ci, smoke pass.
  Picture: project files `fire-body/`. Not seen on a phone.

## Starter car is the Keyrunner (thread "Replace the ugly blue starting car", 2026-12-27 00:40 UTC)
- Branch `claude/project-thread-iqwchl`. D picked "Keyrunner, coral red" on a card 00:11 UTC.
- `STARTER_SPEC = 'keyrunner'` (src/core/wallet.js); Baywood paint rule now keyed on `OLD_STARTER_SPEC`.
  Free cars are not premium (src/core/carlock.js). Refund `keyrunner-starter`. Store scenes ocean-drive
  and tuning now show the Keyrunner. Unit tests, lint and smoke pass locally.
- Open: the opening still loans a Kestrel, which is the same body class as the Keyrunner, so the
  hand-back is less of a step down than designed; D not yet asked. Any visual baseline that shows the
  start car needs a proposal with this PR as the review.
- 03:00 to 05:00 UTC, after release 0.58.94 took 402 in and reverted it (release owner's note):
  - Job proofs (`scripts/seen/d5.mjs`) start the game in the Baywood Grand they were recorded in
    (`?autostart&startcar=baywood-grand`, automated runs only; the race bot met a red light queue 10 s
    sooner in the Keyrunner; not handling). Trading the car inside the proof shifted the street's
    random sequence and failed the race on the merge. D must be told (PR body).
  - Glass: the Asset Lab cars are closed painted shells with panes over paint. `tintGlassOverShell`
    (src/render/authored.js) makes whole panes over the shell opaque (uv.x = -1; vehiclemats.js keeps
    an opacity above 0.97 at grazing angles). Changes Keyrunner, Ember 428, Voltline GT, Pocket Coupe,
    Harbor Patrol only. Glitch Lab glass chase 14 h: 0.54 to 0.47 Normal, 0.55 to 0.48 Low (limit 0.5).
  - The player's own car keeps its stand-in body if its model lands after its first draw
    (`fallbackShown`). src/main.js asks for the start car's model first and holds the first picture
    for it (4 s at most). Glitch Lab `drivePage` waits for the player's car model.

## Duplicate and illogical effects sweep (thread "Remove duplicated and illogical effects", 2026-12-28 15:50 UTC)
- Branch `claude/project-thread-w9clg4`, base 0.58.103. D's report: glowing spots down a wet road by day.
- Cause: three lamp layers stacked on a wet road (baked lamp light, a mirrored lamp-map "glint" in the
  asphalt shader, the `lamp-reflections` smear mesh). Removed the glint (citypatch.js LAMP_LIGHT; one
  texture read less per asphalt pixel). Smears (lamps, neon, car lamps) now only in the dark
  (daynight.js `smoothstep(0.1, 0.6, night)`); headlight and tail throw on the ground follow the lamps'
  day rule (graphics.js `0.4 + 0.6 * night`); the rain's ring quads are not drawn where the ground
  shader already rings the road (Normal, High; `uRings`).
- Checked, no duplicate: lamp pool decals and car pool decals (already off when the ground shaders
  light themselves), cloud puffs (hidden), car paint skyline (mixed in, not added), contact blobs.
- Lint, unit tests, smoke pass. Pictures: project files `duplicate-effects-sweep/`. D approved the new
  night road 18:32 UTC; baselines for street-night, street-sunset, starter-night-rq, police-night-fq
  (all tiers) replaced through PR 437. PR 432.
- Rule for every agent: when a new system takes over a job (a reflection, light, shadow, ring), remove
  or switch off the older effect in the same change, and check it by day, at night and in rain.

## Standing rules (from D, 2026-12-20)
## Standing rules (from D, 2026-12-20; approval rule 2026-12-27)
- **Approvals (D 2026-12-27 05:22 UTC).** The Director brief
  `docs/directives/Palmjacked-Director.md` is the workflow, with fewer
  approvals: verified web work merges and publishes without asking. D's yes
  is still needed for store releases, signing, spending, production ads,
  tracking, cloud activation, purchases and replacing production art or
  reference pictures. Minimal token use.
- Owner communication: `docs/OWNER_COMMUNICATION.md` (section 26). Every
  agent, every thread, every handoff.
- Campaign directive: `docs/directives/2026-12-20-master-engineering-directive.md`.
- Versions: development branches never change the version. The integration
  owner sets the next free version just before publishing, on top of
  `release/last.json`. PR titles name the work, not a version.
- Low budgets (130 calls, 120k triangles, 48 programs) are never raised.

## Stabilize for Google Play internal testing (thread "Stabilize game for Play testing", 2026-12-27 05:40 UTC)
Director brief `docs/directives/Palmjacked-Director.md`, "First assignment". Branch
`claude/project-thread-vr3umm`, base `d38b458` (0.58.94, code 260). PR 411, merge approved by D 2026-12-27 05:19 UTC (rides with the next release).
First-pass inventory (each item classified once; revisit only what a task touches):

| Item | State | Evidence or next step |
|---|---|---|
| Save recovery | live in 0.58.97, unit proof | `src/core/save.js` (`inspectSave`, `saveFailure`, guarded `saveProgress`), `test/saverecovery.test.js`. A newer save is never written over; corrupt text is copied to `rustwater.save.v1.bad`; the save a run started from is kept once in `.good` and read when the save is corrupt. Not yet proven: a browser run with a damaged save, cloud restore on a device. |
| Storage failure | live in 0.58.97, unit proof | `src/core/storageerr.js`, `src/core/photo.js`, `src/systems/economy.js`: only a full storage costs a photo; a failed save stays dirty and retries every 20 s; the warning names the real reason. |
| Sharing | recovery live in 0.58.97; outcome fix on the branch | `src/ui/fileout.js`: the app's share sheet opening is `'opened'`, never `'shared'` (Android does not report a send; photo mode said "Shared" on it), and a second tap while one share is on its way is `'busy'` (one sheet). Device check pending. |
| Starter | in progress elsewhere | PR 402 (thread "Start new games in the coral red Keyrunner"); not touched here. |
| Touch opening proof | proven headless, both phone sizes | `scripts/sb-opening.mjs` `touchRun`: clean start, PLAY tapped, GAS plus wheel both ways from both halves, then `touchMission`: the opening driven by fingers only for 100 s of game time (first corner, stages floor to lap3, never stuck), a crash and the way out by BRAKE then GAS, then Pause with GAS held and Resume. The game clock is stepped for everything after first movement. Open: a physical phone, and a real person's hesitation. |
| Bench validity | fixed on the branch | Cause of the 12/12 and 8/12 "missed" engine sounds in run 52042918627: the engine sound is built for several seconds after the unlock and the trials began before it was ready, so the probe read nothing. `scripts/feel-bench.mjs` now waits for it (90 s limit) and reports `audioProbe` (trials without a live probe are `unavailable`, never late). Local 60 Hz, 3 trials: engine sound 33 ms after GAS, 3 of 3. Software runner frame times stay separate from hardware. |
| Devices | blocked: needs phones | Issue 121; emulators cannot stand in. |
| Pacing | waits for device numbers | compare 30/45/60 only if hardware warrants it. |
| Measurement | local counts on the branch | `src/core/playlog.js`: this run's play, driving and on-foot seconds, first input and first drive (game time), counted events (pause, fail, reward, impacts, replay, photo) and share or save requests; in memory only, shown in the player's own report (`core/flightprobe.js` `report`). Unavailable without store reports or an approved SDK: installs, D1/D7/D30, whether a share was posted, crashes in the field. |
| Store claims | checked from the repo; device and bundle checks open | Verified in files (2026-12-27): target and compile SDK 36, min 24 (`android/native/variables.gradle`); the main manifest asks for no permission, `allowBackup` false, cleartext off; ads are `off` by default and the build accepts only `off` or `test` (`app/build.gradle:24`); About says no ads and nothing for real money (`src/ui/title.js:51`), privacy page says no purchases; README no longer says blood. Open before a Play upload: (1) done: `public/privacy.html` now says the bundled Play Games library is switched off, never starts and sends nothing (its init provider is removed in the manifest and the plugin starts it only when configured and turned on); update the page before cloud saves are turned on; (2) 16 KB page support, merged manifest permissions and Data Safety on the signed bundle; (3) screenshots against the live game. |

## Traffic cars never change body in view (thread "Show high-quality cars at all times", 2026-12-27 22:40 UTC)
Branch `claude/project-thread-1sqodi`, base 0.58.99. History: 0.58.99 (PR 419) let a car take its model the moment
it loaded; the owner then saw the change itself ("cars still switch skins on the go"). Now, in
`src/render/vehiclemesh.js`: models load through a priority queue (a car on the road first, `preloadFleetModels`
behind); a car drawn on its stand-in keeps it while it is in the picture and takes its model after 12 frames out of
it or past 60 m (`standInRelease`, called from graphics.js). `src/main.js` waits up to 5 s (the start car's 4 s
included) for the models of the cars on the map before the first picture and frees warm-up stand-ins. Proof:
`test/fleet-streaming.test.js`; headless 915x412: 7 of 7 map cars on their model in the first picture, time to a
running game unchanged (9.9 to 10.3 s against 10.3 to 10.5 s; 4x CPU 19.7 s against 19.7 to 21.3 s). Level shapes
agree (`scripts/lod-audit/consistency.mjs`: full to mid 1.3 to 1.9 % outline; its "near" column leaves the glass out
and reads 11 % wrongly). Neon halos: `src/systems/daynight.js` `fillHalos` sent the whole glow array once, and the car bulbs' own
range (`markAttr`) replaced that send when it came first; with the buffer already on the GPU (a warm-up picture
before the first frame, which the longer start wait makes the rule) no sign glowed (visual regression: street-night
and street-sunset, Normal and High). The car range now carries the halos until that send has gone out.
Open: parked cars made after the first picture can still start on a stand-in until their
model is in; not measured on a phone.

## Release record
| Field | Value |
|---|---|
| Live (verified 2026-12-29 00:51 UTC) | **0.58.107**, Android code 273, `7a971c1d`, release PR 444: 443 at 331516a (real look only: plaster wall texture, windows mirror the street, quality climbs back after a loading spell); 29 checks green, no baseline change. In checks: **0.58.108**, code 274: 446 at 9fa6272 (real look only: no per-frame noise, no popping reflections, light motion blur, off on Low graphics; new Real look workflow measures flicker and the Low limit, gate G5), 448 at b079665 (radio headroom: no station render reaches full scale; replaces PR 231). Finish list docs/FINISH.md (PR 447) merged; gates G1 to G8 apply from this release; new report-only `spots` job in pages.yml (Low limit at the 11 flagged spots, low and shed; shed rows read OVER on shader programs, 63 of 48). Rule: never publish past an unfinished check without D's yes. Before it: **0.58.106**, Android code 272, `b1065c7d`, release PR 441: 432 at 9ab0f85 (doubled lamp reflection, daytime lamp glare and doubled rain rings removed; baselines PR 437, D 2026-12-28 18:32 UTC), 435 at a43a8d5 (real look adapts its cost on phones, resolution cap, "real look:" line in reports), 436 at ad5af33 (struck parked car holds its brake and stops; shooting a drawn parked car damages it), 439 at edc58ca (graphics detail and pixel ratio come back after a shed), 440 at f1879db (the 11 spots D flagged on 0.58.105: lighter car ground shadow, Ocean Drive ramp, plaza plants, road cracks, blank wall, pool; D "Yes, use the lighter shadow" 2026-12-28 19:30 UTC; baselines proposed from the release compare run after reading all three tiers). Baselines PR 442 (lighter shadow, D 19:30 UTC; building fronts, D 21:00 UTC). Stream audit drive (max-normal) hit its 50 min limit twice on the PR (base drive); completed green on the live commit in run 52402463927. **0.58.105**, Android code 271, `d7f0aeff`, release PR 434: 431 at f207d8e (low shop buildings get a full-height shop floor, awnings and signs above head height), 433 at 58c05fe (touch wheel one rule per mode, even full-wheel turn rate, hard turns take speed off); no baseline change. Held for D: H1 budget clock patch (`/mnt/project-files/perf/h1-budget-clock.patch`). Note: the six emulators draw in software and so start on Low; the High start is not exercised by Play Lab. Before it: **0.58.104**, Android code 270, `99804e4d`, release PR 430: cracked glass of a badly damaged car drawn as thin cracks in dark glass (`src/render/vehiclemats.js` GLASS_FRAG); no baseline change. **0.58.103**, Android code 269, `95800b37`, release PR 429: 428 at 1167ec9 (Alton Road raised median, divided streets with measured curbs, 271 listed street lights, rival flags and cabanas 120 m from the start); no baseline change. **0.58.102**, Android code 268, `b0cb461c`, release PR 426: 422 at a1b46b5 (real South Beach streets, ground, trees, garages, street furniture; curb cars on their own models; Low trees past 30 m and small far buildings simpler; baselines PR 427, D "Publish when checks pass" 2026-12-27 22:49 UTC). **0.58.101**, Android code 267, `db2aef40`, release PR 425: 424 at 2bc5f1e (traffic stand-ins hold while in the picture, model priority queue, neon halo fix), commit ee7ebb8e (city build timed against 0.58.94; read 0.976); no baseline change. **0.58.100**, Android code 266, `245e6be4`, release PR 423: 420 at 15cc8939 (touch wheel at full input after 61 px or 38 degrees, 30 percent more turn; D 19:55 UTC); no baseline change. **0.58.99**, Android code 265, `5c6dd66a`, release PR 421: 419 at 396e773f (traffic cars take their model the moment it loads), 415 at ea330365, 417 at 6f223c86 (speed tests run alone), 80 m/s play lab check with a defined start (six phones gaps 0); no baseline change; published with the non-blocking `perf` job red on "build budget: whole box / calibration" (22.74, re-run 23.10, limit 22 unchanged; the buildings thread has put the measure to D). **0.58.98**, Android code 264, `99d60fdb`, release PR 416: 402 at edcb823 (new games start in the coral red Keyrunner; whole panes over a closed painted shell are opaque on five cars, glass pass in 6 ms tasks; play lab save check taps Continue), 415 at ea00d991; baselines PR 418 (D "Approve and publish" 15:28 UTC); published with `phone (35, compact)` red on the 80 m/s real-clock stream check (D "Publish now, this once" 19:09 UTC). **0.58.97**, Android code 263, `64d5fe27`, release PR 414: save protection, Director brief and approval rule docs (branch `claude/project-thread-vr3umm` at 30699e79, touch opening proof stepped on the game clock), 413 at 2b970915 (lot mesh test); no baseline change. **0.58.96**, Android code 262, `84e5889d`, release PR 412: 400 at df171595 (speed feel: close chase view at speed, moving speed lines, Arcade punch; D "Much quicker, about 70 percent"), 408 at 6acd08c4 (sound that does not repeat; D "The sound ok" 2026-12-27 05:20 UTC); no baseline change. **0.58.95**, Android code 261, `c4241944`, release PR 409: 405 at 6122c0e6 (real wall colors and measured windows for Miami Beach from public domain photos, patient scan downloads; D "Yes, publish when checks pass" 2026-12-27 00:57 UTC; baselines PR 410, 36 pictures, buildings only). **0.58.94**, Android code 260, `c6b4d10a`, release PR 406: 401 at 9a11dadb (touch wheel no longer steers the wrong way when a turn starts in its lower half; D "And steering is still unusable"), 404 at d33fcfca (new developer code D asked for), 407 at 8a8ad0ea (lot mesh test finishes the reveal before its layer checks). 402 (Keyrunner start) was merged and reverted out (revert of c0b24b4f): race proof out of time, pale rear window in Glitch Lab; with its thread at 4f8d5746 or later. **0.58.93**, Android code 259, `f574dc1a`, release PR 398: 397 at b81f550e (every bigger building measured from the laser scan, whole map by GitHub; D "Publish it" 2026-12-26 23:31 UTC, which also approves the reference pictures the building heights change). Also 399 at 5cc0f932 (adaptive resolution gives pixels a real trial before shedding detail; D "Sharpness first, keep detail" 2026-12-26 23:42 UTC, after the 0.58.92 phone report: graphics chip limited once warm, 60 fps only from ratio 1.75). Held for D with the H1 patch: nothing new. Glitch Lab road check hides passers-by since 0.58.91. Baselines PR 403 (42 pictures: buildings and the lawn patches 397 moves). Published with the Real buildings scan jobs red (lidar server HTTP 429 twice; same data passed on 397, run 52025407536) on D's card "Publish now, this once" 2026-12-27 01:19 UTC. **0.58.92**, Android code 258, `273aed16`, release PR 395: 393 at de32e13c (photographed CC0 skies; baselines PR 396, sky only), 391 at c839ae17 (Miami Beach houses from the laser scan, getaway proof driver passes cars and flees the police), 388 at 26e3ef9b (stronger part-wheel turns above 60 mph, D "Answers too little"), 394 at 43824d23 (real-look test switch, ?look=real). 0.58.91 (code 257, `e917faae`, PR 392, live 22:48 UTC 12-25: 388 at e8a8cbdc chase view sheds half its heading lag at speed, 386 at bb66f573 street tiles filled in a web worker), 0.58.90 (code 256, `e5914dab`, PR 389, live 16:55 UTC 12-25: 377 at 0e23e7c0, rebuilt Shaare Ezra corner; baselines PR 390), 0.58.90 (code 256, `e5914dab`, PR 389, live 16:55 UTC 12-25: 377 at 0e23e7c0, rebuilt Shaare Ezra corner, Miami Beach looks, 41st Street buildings; baselines PR 390), 0.58.89 (code 255, `a00a60e3`, PR 387, live 16:11 UTC 12-25: weak hardware starts lower, 386 at ab6cd63f, D 14:34 UTC: software WebGL, 2 GB or 2 cores Low; 4 GB or 6 cores Normal; else High), 0.58.88 (code 254, `0cf93d5d`, PR 385, live 08:27 UTC 12-25: 375 part two, 378 REFUEL, 379 spot links, 380 opening tutorial, 381 promo codes in About, 382 premium car locks and three cars on sale, 383 American units, 384 engine sound), 0.58.87 (code 253, `b579f37f`, PR 376, live 07:09 UTC 12-25: smoothness fix 369 at b730fca8, always High unless chosen, title tour held, mid-air crash 375 at cb296644), 0.58.86 (code 252, `00067cf3`, PR 374, live 03:30 UTC 12-25: Miami Beach records, Shaare Ezra block, 41st Street palms, 373 at f78b1376), 0.58.85 (code 251, `199a1605`, PR 372, live 06:03 UTC 12-24: building fixes 371), 0.58.84 (code 250, `e0731819`, PR 368, live 03:46 UTC 12-24: building shapes, Collins hotels, 365 at 746c1aa1, baselines 370), 0.58.83 (code 249, `a28af2b6`, PR 367, live 02:55 UTC: factory paint warm-up, 366 at 659b8982), 0.58.82 (code 248, `a6152bd5`, PR 363, live 00:12 UTC: palms 355, real South Beach buildings 358, combined baselines 364) and, all 2026-12-23, 0.58.81 (code 247, `2001bed6`, PR 361: 356 kept test drive, 354 Android resume), 0.58.80 (code 246, `03b20422`, PR 357: 352 people with expressions, 350 VIEW under the photo button), 0.58.79 (code 245, `4738df42`, PR 351: 349 start fixes). Open from D's 17:22 UTC feedback: gameplay choppy (no main-thread cause found in software GL; D asked for a Report ZIP). |
| Publishing branch | `ccr-ab955321-f0bcru` (Check and publish workflow) |
| Earlier | 0.58.62 (PR 281: PR 280 review studio fix), 0.58.61 (PR 279: visual regression PR 266 + capture determinism fixes + PR 278 noon sun 66 deg, Low palm shadow frames), 0.58.60 (PR 277: PR 276 day sky, road wear), 0.58.59 (PR 270 batch), 0.58.56 (PR 263: Tern, Merlin, Cartway), 0.58.57 (PR 265), 0.58.58 (PR 267, published with the Glitch title test red; D kept it) |
| Rollback | tags `v0.58.x` |
| Held | none |

## Real walls (thread "Match Miami Beach to real streets", 2026-12-27 01:25 UTC)
- Branch `claude/project-thread-1avacw`. Owns `scripts/real-buildings/`, `src/world/facades*.js`, the wall layouts in
  `src/render/nightlights.js` and `facadeWalls` in `src/render/buildings.js`.
- D approved publishing on 2026-12-27 00:57 UTC. Needs a reviewed baseline proposal: buildings change color and windows.
- After the merge: one manual run of `Real buildings` on the publishing branch, so its scan cache serves every pull request.
- Next: more walls with real windows (232 qualify; trees and stepped fronts hide the rest).
## Real ground (thread "Match Miami Beach to real streets", 2026-12-27 22:00 UTC)
- Branch `claude/project-thread-1avacw`, PR 422. D approved publishing it, reference pictures included (2026-12-27 22:49 UTC):
  proposal `visual-baselines-proposal/52183394930`. Also in it: the city build speed test against release 0.58.94
  replaces the limit of 22 (D 2026-12-27), cars keep their ground shadow past the near level.
- Owns `scripts/real-buildings/`, `src/world/real*.js`, `cover*.js`, `parkdecks.js`, `src/render/covermat.js`, `garage` in
  `src/render/buildings.js`. docs/REAL_BUILDINGS.md "The ground".
- South Beach's streets have their measured widths; its ground, trees, garages and street furniture are the real ones.
  Other regions are unchanged (flags `cover` and `streets.realWidths` in `regions.js`).
- Needs D's approval with comparison pictures and a reviewed baseline proposal before it publishes.
- Side job: once the 15 % comparison has held steady on GitHub next to the old limit of 22, retire the old one.

## Speed feel (thread "Make driving feel fast and fun", 2026-12-27 00:40 UTC)
- Branch `claude/project-thread-1pq203`. D on 0.58.92: "Going at full speed feels like you're going slow ... missing its soul."
- Measured on D's street (report flag 4): at 77 mph the chase view stood 11.2 m behind the car (6.4 parked, 2.5 speed
  pull, 2.3 the follow's own lag) with the view 17 degrees wider: the car was drawn at 38 percent of its parked size.
  The speed lines were one still sheet at up to 0.6, not seen at 77 mph. The road buzz began at 78 mph.
- Done: `src/core/speedsense.js` (`pull` is now the distance as drawn and slightly negative, `pullTall` for bodies
  from 7 m long, deeper `drop`, `buzz`, `followLag`), `src/render/chasecam.js` (`carPull`, `shortBody`, `LOOK_SINK`,
  `MAX_BUZZ`), speed lines as three sheets taking turns (`src/ui/styles.js` `.rw-speedlines`, `src/ui/hud.js`).
  The heading lag (`camLagShare`, steering thread) is untouched. Pins moved on purpose in `test/feel.test.js`;
  `scripts/seen/feel.mjs` now asks for at most 0.3 m further back at 60 mph. Sheet: project files `speed-feel/`.
- Checked: lint, test:ci, smoke. Not seen on a phone. Frame rate is the thread "Fix choppy opening and gameplay on phone".
- D on the card 00:04 UTC 12-27: "Much quicker, about 70 percent". Done: `ARCADE_PUNCH` in `src/entities/vehicle.js`
  (the player's own car in Arcade: 1.7 times the drive force and driven-tire hold in forward gears; fades with the
  steering wheel to nothing at 0.8 of it and in any slide, so cornering, handbrake and power-slide tests are
  untouched). Sedan 0 to 60 mph 4.3 s (was 7.0), 0 to 80 6.9 s (11.8); sports 1.8 and 2.9. Top speeds, brakes, Sim,
  Real, traffic, police and AI unchanged. Pins moved on purpose: `test/pace-scale.test.js` (player's 0 to 30),
  `test/real-handling.test.js` (Real is now slower to 60 than Arcade). Not re-measured: mission pars, the seen bots.
- Next: D plays it once released. Owner communication rule applies.

## Steering at high speed (thread "Improve steering at high speed", 2026-12-25 16:20 UTC)
- Branch `claude/project-thread-i63ce5`. D on 0.58.88: "Steering and response especially at higher speeds needs work."
- Done: chase views shed half the heading lag from 45 to 85 mph (`camLagShare` in `src/core/speedsense.js`, one line
  in `src/render/chasecam.js`); the feedback report records the steering (`src/core/steertrace.js`, new; three small
  edits in `src/core/flightprobe.js`). Tests `test/steertrace.test.js`, `test/chasecam.test.js`. No version change.
- D on the card 17:24 UTC: "Answers too little". Done: the middle of the wheel lifted at speed (`LIFT` in
  `src/entities/vehicle.js` shapeSteerBySpeed; half a wheel at 100 mph 9 degrees in half a second, was 7; the first
  tenth unchanged). Two pins moved on purpose (`test/power-slide.test.js`, `test/thumb-driver.test.js`); the
  30-seed lane change is as before. `arcShape`, `psIn` and the full-wheel turn are unchanged. Tables: STATUS.md top.
- D on 0.58.92, 2026-12-26 23:43 UTC: "And steering is still unusable". Report: wheel swings 19 a minute at 40 to
  70 mph, 5 collisions in 20 s. Cause found in the touch wheel (`src/ui/wheel.js` createDragSteer), not the car:
  a turn of the drawn wheel begun in its lower half steered up to half lock the WRONG way for 40 px, then snapped
  right; a natural thumb arc gave 0.29 to 0.71 for the same travel. Done (2026-12-27, new PR from this branch): the
  tracker holds a stroke whose travel and rotation oppose until its path says turn or slide (at most 44 px), pays
  it back without a jump, and remembers the player's style (`STYLE_SLIDE`/`STYLE_TURN`) so later strokes answer from
  the first pixel; the report adds a "wheel strokes" line (`formatWheelRead`). Tests in `test/steer-ratio.test.js`;
  `scripts/touch-test.mjs` has the same 22 failures as main (SWAP wheel, no craft, left-handed 748x285), none new.
- D 2026-12-27 19:19 UTC: "The steering ratio needs to be at least 50% harder meaning when I turn it should turn a
  lot more"; 19:55 UTC: "Make it 30% more, not 50". Done (PR 420): the wheel's full input is 61 px of travel or 38 degrees of rotation
  (`DRAG_FULL_PX`, `ROT_FULL_DEG` in `src/ui/wheel.js`; they were 80 and 50). The car's own turn strength is
  unchanged. Pins moved on purpose with D's words (`test/touch-steer.test.js`, `scripts/touch-test.mjs`). At the
  quicker ratio a shaky stroke could be re-read the wrong way when its hold ran out: the reads now vote, a known
  slider is only re-read by the strict check, and the catch-up after a hold is slower (`DEBT_PAY` 1.07).
  Note for D if it feels twitchy: 34 degrees was "trigger happy" on 2026-12-09; the sensitivity slider is unchanged.
- D on 0.58.103, 2026-12-28 15:03 and 15:17 UTC: "Car handling is still a major issue ... the car either turns really
  really fast so you can't really control it or it turns slow. So you can't make the turn and you run into a wall ...
  like the steering motor is broken." Two causes measured, both fixed in one PR from this branch:
  1. Wheel (`src/ui/wheel.js`): the same 30 px thumb move gave 0.05 to 0.98 of full input by where the thumb landed
     and by what the tracker had guessed (turn or slide), sometimes the wrong way. The guessing (holds, learned style,
     curl reads, rotation in degrees) is REMOVED. One rule per mode, no state: `turn` (travel along the circle about
     the wheel's center, default) or `slide` (sideways travel); 61 px is full input in both. D on the card 15:29 UTC:
     "Not sure, a bit of both", so both are in Settings > Controls > Wheel (`wheelMode` in the save, absent = turn).
  2. Car (`src/entities/vehicle.js`): `TURN_YAW_MAX` 1.8 rad/s caps the player's full wheel (it was 150 deg/s at 20
     mph, 82 at 60; now 46 deg per half second from 15 to 30 mph, 36 to 44 up to 75). `CORNER_HOLD`: from 0.6 of the
     wheel the engine lets go and up to 0.85 g comes off, down to 11.5 m/s, so a gas-held right-angle turn from 20 to
     40 mph takes 8 to 10 m sideways (it was 15 m from 40 mph, gaining speed). Benches at a held speed switch it off
     with `controls.cornerHold === false`. New `test/corner-hold.test.js`; grip-cornering baseline re-pinned.
- Next: D plays it once released and says which wheel mode fits; then read the report's wheel line before any change.
  The frame stalls in the same report (27 to 44 fps flags) belong to the choppiness thread.
  Owner communication rule: `docs/OWNER_COMMUNICATION.md`. Scratch scripts were in /tmp and are not kept.

## Sky clouds (thread "Fix the bad-looking sky", 2026-12-25 18:45 UTC)
- Branch `claude/project-thread-hd2djd`. Owns `src/render/cloudfield.js` and the cloud
  block of `DOME_FS` in `src/systems/daynight.js`. D said the sky looked bad: the
  clouds were blurry noise blobs smeared into streaks. Now the dome reads one seeded
  256 px tileable field (cumulus shape, edge detail, cirrus) instead of summing noise
  per pixel: crisp shaded cumulus, sparse high wisps, cumulus banks on the horizon.
  Same shader program, one texture; storm deck, rainbow, moon unchanged.
- D's follow-up (18:50 UTC): "you see the stitching in the sky", clouds must move, weather
  must be realistic. No seam shows in headless renders of the old or new sky (8 directions
  and straight up, six hours); the old clouds came from per-pixel grid noise, the likely
  source on a phone GPU, and that noise is gone. Not confirmed on D's phone. Clouds now
  drift faster, change shape, and keep moving with the time locked. Weather: `weatherOdds`
  (fog 3 to 9 h only, downpours mostly 13 to 19 h), spell lengths per weather (`SPELL_H`),
  wandering fair-weather cover (`game.weather.cover`), 45 s transitions.
- 19:36 UTC: D rejected the procedural clouds ("too choppy and too fake") and set two
  rules (PROJECT_MEMORY section 2). 20:22 UTC: D chose "Real photographed skies".
- Built: 9 CC0 sky photos (ambientCG, sky-only B variants) in `public/sky/` (852 KB, made by
  `scripts/cc0/sky.py`, see `docs/CC0_ASSETS.md`); `src/core/skyphotos.js` (hours, blends,
  tints, turn so the photo's sun stands at the game sun, 8 deg per hour drift);
  `DOME_FS` shows them above the haze (`uPhA/B/O/S`), haze takes the photo's horizon color,
  stars off under a photo, 2048 px on Low, drawn sky stays as the fallback until loaded
  and in node. Captures wait on `daynight.skyPending()`. Review sheet:
  `/mnt/project-files/sky-fix/real-sky-all-day.jpg`. Awaiting D's look; not published.
- Known limits: clouds do not form or dissolve (a slow turn and cross-fades only); the
  rainbow, lightning flash and moon are added over the photo; reflections on cars still
  use the drawn sky map (`graphics.js` SKY_FS).
- Open: every scene with sky differs from its visual baseline on purpose, so the
  baselines need a `mode: propose` run and D's look at the before and after sheet.
  Not published; the integration owner sets the version.

## Parked cars stay in park (thread "Make crashes feel real", 2026-12-28)
- Branch `claude/project-thread-uh276j` (restarted from 0.58.105). D 2026-12-28: a struck parked car "keeps
  rolling ... it was initially in park so it should move but stay in park" (a rear hit at 40 mph rolled it 52 m).
- Fix in `src/entities/vehicle.js` stepVehicle: an empty car with `v.parked` and no controls holds `PARK_BRAKE`
  both ways and never takes reverse; a hit shoves it 4 to 7 m and it is at rest in about 1.5 s. A car the
  player jumps out of at speed still rolls on to its stop. Test in `test/shove-static.test.js`.
- Logic review (D 2026-12-28 "another review for things exactly like that"), same PR 436: any empty car at rest
  is in park (`v.atRest`; also no more reversing by itself when left in reverse); the tank breaks what a car can
  knock over and wakes drawn parked cars (`tank.js` wallCircle); explosions wake drawn parked cars and damage
  them (`combat.js` wakeCars). `test/world-logic.test.js`. Gunfire wakes a drawn car too (`combat.js` wakeShot, D said yes 19:01 UTC). Parked cars show
  no brake lights (`v.brake` 0 while in park; the visual compare had caught lit ones).
- Earlier, live since 0.58.87 and 0.58.88 (PR 375): mid-air hits bounce and tumble; a drawn parked car that is
  rammed becomes a real one (`parked.js` shoveStatic, `collision.js` CAR_BRK).
- Checked: lint, unit tests, smoke. The H1 step-time test in `test/spatial.test.js` fails on this container
  with and without the change (wall clock). Not seen on a phone. No version change.


## Premium street cars locked until owned (thread "Stop free theft of premium cars", 2026-12-25 04:15 UTC)
- Branch `claude/project-thread-nqcr3y`. New `src/core/carlock.js`, `test/carlock.test.js`; small edits in
  `src/game.js` (`tryEnterVehicle`, `game.carLocked`, the ENTER prompt), `src/systems/parked.js` and
  `src/systems/traffic.js` (one `streetCar` tag per spawn), `src/systems/events.js` (a daily's premium car is lent).
- Checked: lint, test:ci (2,830 pass), smoke, a phone-size run (Kestrel shut, sedan opens, owned Kestrel opens).
- D 2026-12-25 03:54 UTC: "Absolutely add them for sale": Vesper GT (30,000), Outlaw 728 (26,300) and Harbor
  Patrol (20,000) left `UNLISTED` in `src/core/wallet.js` and are sold at Coral Motors at their existing prices
  (showroom-shots on the three: 0 failed). Solstice RS stays unlisted. The line (80 minutes of play) is the
  coordinator's pick, D may change it. Not changed: mission cars (the hot car encounter, valet job).
- A rammed drawn car made real by PR 375 (`v.shoved`) is covered by the lock; the two PRs ship in either order.
- For the crashes thread: the lock is only a refusal at ENTER; a locked car's physics are untouched.

## Resume after Android remakes the screen (thread "Resume game after Android screen restart", 2026-12-23 19:00 UTC)
- Branch `claude/project-thread-iawc9r`, D said yes 2026-12-23 18:21 UTC. New `src/core/resumenote.js`,
  `AppLifePlugin.java`; edits in `src/main.js` (start-up only), `MainActivity.java`, the manifest's
  `configChanges`, Play Lab (`remake` host action, one new required lifecycle check).
- Checked: lint, test:ci, smoke, desktop lifecycle suite (8 pass). Not yet run: the Android build and
  the Android Play Lab lifecycle suite on the six profiles (dispatch on the release candidate).
- Not covered: the opening's loaned car and a mission in progress are not saved places, so a remake
  there still shows the title. For the integration owner: ships in a release after 0.58.79.

## Shared spots: links and codes to a place (thread "Share links to favorite spots", 2026-12-25 04:00 UTC)
- Branch `claude/project-thread-g46hxf`. Owns `src/core/spotcode.js`, `src/systems/spots.js`,
  `test/spotcode.test.js`; small blocks in `src/main.js` (Play and Continue with a link waiting),
  `src/game.js` (`teleportPlayer` third argument, `game.spots`), `src/systems/mapui.js` and
  `src/ui/minimap.js` (the map's Share spot button). Detail: `docs/UI.md` "Spot codes".
- Agreed with the thread "Add promo codes for free rewards" (branch `claude/project-thread-0sfz05`):
  it owns the one Codes screen and calls `game.spots.tryCode(text)` first; spot codes start with GO,
  promo words never do; it reads `?code=`, this branch reads `?go=`. Only `src/game.js` is shared.
- For the integration owner: not released. Android: a link opens the web game, not the app (no app
  link is declared); in the app a friend types the code. [open] app links need a verified domain.

## Promo codes and the developer code (thread "Add promo codes for free rewards", 2026-12-25)
- Branch `claude/project-thread-0sfz05`, PR 381. Owns `src/core/promo.js`, `src/systems/codes.js`,
  `scripts/promo-code.mjs`, `test/promo.test.js`, and the code box in `src/ui/title.js` (`addCodeBox`).
  Small edits in `src/ui/menu.js` (About options, CSS), `src/core/save.js` (`promo`), `src/game.js` (two lines).
- D 2026-12-25 04:22 UTC: keep the two starter promo codes (answer A), and put the box in About behind
  five taps on the version line (no Codes row in the pause hub, so the hub picture is unchanged).
- The spots thread (PR 379, `claude/project-thread-g46hxf`) supplies `game.spots.tryCode`; the box calls it first.
- Code words are never in the repo: D has the two starter promo words and the developer code in the thread.
  A new promo: D names the word and the gift, `node scripts/promo-code.mjs` makes the row, next release ships it.
- Checked: lint, test:ci, smoke, the box driven at 915x412. Not checked on a phone.
  Owner communication rule applies.

## Tuning screen: brand restyle, turn and zoom, hold to rev (thread "Compare garage UI to car tuner", 2026-12-21)
- Branch `claude/project-thread-c5d614`. Owns `src/ui/tuning.js`, `src/systems/tuning.js`,
  `src/core/tunecam.js`, `src/render/tunekit.js`. The Coral Motors thread builds on it and owns
  `src/systems/interiors.js`, `src/ui/shop.js`, `src/core/shopstock.js` after this branch.
- Shareable build codes: look codes in Tuning (copy, share, load a friend's), PR 304, shipped in 0.58.71.

## Interface look: Holo Pop (thread "Redesign menus and buttons look", 2026-12-22)
- Branch `claude/project-thread-acn6rn`. Owns `src/ui/skin.js` (new) and the color tokens in
  `src/core/uikit.js`; one line each in `src/ui/tokens.js`. No other UI file is edited: the sheet
  repaints by class name, so the Tuning, Coral Motors and wardrobe branches are not touched.
- PR 329: shared buttons, sheets and chips, pause menu, stores, Tuning, driving buttons, title
  buttons (`src/index.html`), boost bar, radio picker, prompts, replay bar, weapon wheel.
  Checked: lint, test:ci, smoke, tune-shots (271 ok), ui-sweep 915x412 and 568x320 (74 views,
  404 checks, 0 failed). Changes the title, `hud-drive` and pause-menu pictures on purpose:
  needs a baseline proposal with D's review. Not measured: phone frame time.
- Second push (2026-12-23): full map buttons, phone, fuel gauge, minimap ring, HUD readout pills.
  Lint, smoke, ui-sweep (74 views, 404 checks, 0 failed) pass. More HUD scenes change on purpose.
- Third push (2026-12-23): press feedback, `src/ui/press.js` (new, one click listener for menus,
  stores, Tuning, phone, map, prompts: a 6 or 12 ms buzz and a quiet tick). The tick is `uiTap` in
  `src/systems/audio.js` (sound thread's file, about 25 lines added): straight to the output so it is
  heard in the pause menu, scaled by master, sound effects and Mute all. No picture changes.
  Not heard by anyone on a phone yet: level is `UI_TAP_LEVEL` (0.07) if D wants it louder or off.
- Left: nothing planned. The map's drawn colors (canvas) are unchanged.
  Gallery of the ten options and before/after sheets: `/mnt/project-files/ui-styles/`.
## View button place and tap logic (thread "Rework view button and cameras", 2026-12-23)
- Branch `claude/project-thread-2j77xx` (restarted from 0.58.78). Touches `src/ui/styles.js` (the VIEW slot
  rules and `--c0` in the four fan formulas), `src/render/chasecam.js` (`swapView`), `src/game.js` (camera input).
- D 2026-12-23: VIEW beside the steering wheel got hit by accident, and its logic needed work. D then
  pinned the place: under the photo button, in an arc with the photo and mark buttons (PR 350). Left-handed
  and on screens up to 380 px tall it is beside MORE on the pedal side instead (docs/UI.md).
- A tap swaps between the last two views; hold opens the ring. Also touches `src/ui/touch.js` (`rw-vw-on`).
- Known: left-handed on a screen up to 380 px tall VIEW keeps its old rect above HORN. No version change here.

## Engine and world sound (thread "Polish engine and world sound", 2026-12-22)
- Branch `claude/project-thread-4cknx1`. Owns `src/audio/`, `src/systems/audio.js`, `scripts/audio-*.mjs`,
  `test/audio*.test.js`, `audio-lab.yml`. New: `scripts/audio-drive.mjs` records a real South Beach drive
  and measures each moment as a phone speaker plays it (docs/AUDIO.md, "Recorded drive").
- In the PR: crashes heard over the engine (0.6 to 7 dB in the phone band), prop clatter, firing idle,
  ambience up on foot. Not heard by anyone yet: D's ear on a phone is the real check.
- PR 323 is live in 0.58.73. Follow-up PR (2026-12-23): the engine no longer chops at top speed (D: "at high speeds, sound cracks and freezes a bit"; the rev limiter never let go in top gear). If D still hears it, ask for a feedback report: its `audio:` line counts real underruns.
- Next: idle level by ear (`IDLE_TICK`, `IDLE_LOAD`); music phone-band level; tire squeal in a clean slide.
  PR 231 (radio headroom) is still open and unowned.
## Exciting, varied sound (thread "Make game sounds exciting and varied", 2026-12-27 02:40 UTC)
- Branch `claude/project-thread-0sd1rq`, from 0.58.92 (b4eb96f). D 2026-12-26: waves repeat, the helicopter is not
  real, a car at speed repeats, people make no noise, make it fun. Owns for now `src/audio/` (new `lifesounds.js`,
  `surfwaves.js`, `combo.js`, `streetlife.js`), `src/systems/audio.js`, `scripts/audio-life.mjs` (new, in the Audio
  lab), `test/audio-life.test.js`; one line in `src/systems/flow.js` (a lost tier emits `ui` with `flowDown`).
- What and the numbers: docs/AUDIO.md "Alive and not repeating". No version change, no picture change.
- Not heard on a phone by anyone. Samples for D: `/mnt/project-files/sound-life/`. Next: D's ear decides the
  levels (shouts, murmur, waves, reward note); then tire squeal in a clean slide and the idle level (older list).
  Owner communication rule: `docs/OWNER_COMMUNICATION.md`.
## Choppy sound (thread "Fix choppy game sound", 2026-12-25)
- Branch `claude/project-thread-3gs9rr`, from 0.58.86. Touches `src/systems/audio.js` (`SHIFT_LOAD`, simRpm,
  blow-off on upshift), `scripts/audio-drive.mjs` (upshift check), `test/audio-drive.test.js`, docs/AUDIO.md.
- D's 0.58.86 phone report: 0 underruns, so not the frame-rate load. Cause measured: the engine load was cut to
  zero at every gear change, 13 to 15 dB out of a phone speaker for 0.16 s. Not heard on a phone yet.
## Opening run: the getaway lap (thread "Make opening minutes fast and gripping", 2026-12-22)
- Branch `claude/project-thread-qq2m2y`. A1 Check-In (the cold open) got a getaway lap after the first
  jump: star, on down Ocean Drive, right on 6th, up Collins through traffic, right on 11th, Ocean Drive
  and the ramp again, then the hotel bay (`world/sbslice.js` LAP, LAP_ZONES, `systems/storyslice.js`).
  New: `traffic.keepOff(fn)` (streets a mission keeps free of traffic), `police.sendUnit(x, z)`, the
  story objective's `through` (no "You have arrived" at a drive-through gate); the GPS no longer avoids
  event gates while a story mission runs (it sent the player round the block 30 m after the landing).
- Tool: `node scripts/opening-film.mjs` (bot drive of the first minutes, pictures and a timeline).
  Bot: second landing at about 90 to 100 s (was the bay at about 25 s). Sheet: project files `opening-run/`.
- Independent of the car (PR 320 loans a Kestrel for A1). Not re-measured: the seen bot's A1 time
  (`docs/seen/play-slice.json` a1Seconds 100.9 is from before the lap; A1 par is 240 s now).
- Open for D: subjective feel on a phone. Owner communication rule: `docs/OWNER_COMMUNICATION.md`.
## Best car first: loaned opening car and test drives (thread "Research best-car-first opening hook", 2026-12-22)
- Branch `claude/project-thread-9h253w`. Owns `src/core/loaner.js`, `src/systems/loaner.js`, `test/loaner.test.js`.
  Small hooks in files others own: `coldOpen.prepare` (storyslice.js), a `test-drive` placement
  (rewarded.js LIMITS), the Test drive button (ui/shop.js, interiors.js `onTest`), `savable`
  (garage.js), `loanLimp` (vehicle.js), `loanDone` (onfoot.js), `car-sports` in wallet.js VIDEO_KEYS.
- Not published; no version set. Open for D: which car is lent (now the Kestrel, the dearest on sale).
## Body kits that fit, Tuning review (thread "Fix car add-on parts and customization", 2026-12-22)
- Branch `claude/project-thread-ntq909`, built on release PR 317's head (0.58.72 bodies). Not published; goes
  through the integration owner. D's report (0.58.71): bumpers, fins and spoilers did not connect to the car.
- Cause: the kit was boxes placed from the body's extremes, which included the contact shadow drawn on the road
  (same geometry, class SHADOW), and it was fitted once per car class to whichever body level was shown first
  (the driven car swaps to the full model later). Fix: `src/render/kitfit.js` measures each body geometry (shadow
  left out) and cuts every part to it; `tunekit.js` refits when the body geometry changes and keeps the kit of
  cars left parked (`keepKits`). `test/kitfit.test.js` fits all 12 kits to all 33 bodies, driven and traffic level.
- Tuning review: Window tint and Stripes were only in the pause menu (now in Tuning too); Pearl, Chrome and Gold
  wheels had a points price and no place to buy them (now a Buy button in Tuning, shown on the car first).
- Round 2 after D's "Looks bad. Tires are horrible too.": kit parts other than the wing blade are black trim
  (their dark was an sRGB value used as linear, so they drew gray). Tires: `src/render/tirefit.js` swaps every
  wheel's plain tire band for a made one (tread, grooves, sidewall, same size, never more triangles) through
  `withTire` in `carentry.js` (drawn, authored and lab near wheels); the rubber floor is a per-material value
  (`uRubber`: 0.014 on wheel materials so tires draw black, 0.035 on bodies as before, so body trim is unchanged). This changes every car's wheels: visual baselines need a proposal by the integration owner.
- Round 3 after D's "Still hexagons, not circles": the made tire is round first (`tireCut`: 32 sides at least,
  40 to 56 where the budget has them; the lightest is 128 triangles even where the old tire was 96) and lays a
  round lip over the rim's polygon edge. Drawn wheels +24 to 32 triangles, lab near wheels +96; the Low frame
  measured in game stayed at 117.7k of 120k. CI budget and visual checks must confirm.
- Open: Ghostwake has a wing of its own under the kit wing; the video route to those three looks
  (`wallet.videoUnlock`) still has no button (ads are off). Pictures: project files `kit-fit/`.
- Touches `src/ui/tuning.js`, `src/systems/tuning.js`, `src/render/tunekit.js` (Tuning thread's files; that work shipped in 0.58.71).

## Cloud saves (thread "Add Google Play cloud saves", 2026-12-22)
- Branch `claude/project-thread-9xwzsr`. Owns `src/core/cloudsave.js`,
  `src/systems/cloudsave.js`, `src/ui/cloudsync.js`, `PlayGamesSavesPlugin.java`,
  `android-build.yml`. Off until D's Play Games id; state and steps: `docs/CLOUD_SAVES.md`.

## Rewarded videos (thread "Add optional rewarded video ads", 2026-12-22)
- Branch `claude/project-thread-5jns8w`. Owns `src/core/rewarded.js`, `src/core/nativeads.js`,
  `src/systems/adctx.js`, `android/native/app/src/ads*/`, `scripts/ads-lab/`, `ads-lab.yml`, `docs/ADS.md`.
  Test build only, off by default. Live ads wait for D (AdMob account, consent message, approval).

## Palms (thread "Fix palm trees and their fronds", 2026-12-23)

- Branch `claude/project-thread-egxq5n`: `src/render/props.js` (palmCrown, farPalm), `src/render/textures.js`
  ('frond'). D 2026-12-23 18:24 UTC: palms start as bare branches and suddenly get fronds; fronds not right for
  South Florida. Cause: the leaflets (a texel or two wide) fell under the alpha cut a few meters off, leaving the
  rib. Fix: a faint green film under the leaflets (solid feather far off), fuller crowns (24 coconut, 20 royal
  fronds, longer and slimmer), far shapes drawn from the near crown's own fronds. Triangles: Low 113k (was 115k),
  Normal 268k (269k). Pictures: project files `palms/`. Every world scene's baseline changes: needs a `mode:
  propose` baseline round and D's approval of the look before release. Round 2 (D 19:08 UTC: the fan palm's
  head had empty space, use a different breed): the fan palm is replaced by a date palm (32 slim fronds, a dense
  ball; `fan` code kept, unused). Low 115k (as before the PR), Normal 271k (269k), budgets 120k and 295k.


## Real buildings (thread "Match South Beach buildings to real ones", 2026-12-23)
- Branch `claude/project-thread-1avacw`. D 2026-12-23: recognize where you are by the buildings; GitHub does the work.
  Read `docs/REAL_BUILDINGS.md` first. Owns `scripts/real-buildings/`, `real-buildings.yml`, `src/world/sbmatch.js`,
  `src/world/sbsteps.gen.js` (generated), `test/realbuildings.test.js`. Touches `src/world/buildlook.js`, `sbfronts.js`,
  `miami.js` (stepParts, one lookup in the parts pass), `src/render/miamilook.js`, `buildings.js` (realFloorH),
  `src/ui/title.js` and `menu.js` (one credit line each), the map data files. No version change.
- Done and tested locally: use, year, floors for 95 % of South Beach buildings; 1,590 pitched roofs; 106 stepped
  buildings; 27 of 61 Ocean Drive fronts hand-matched. test:ci, lint, smoke pass; Low boot 106 of 130 calls, 114k of
  120k triangles, 46 of 48 programs; street net pack unchanged. Re-pinned `test/regions.test.js` on purpose
  (buildings, lots, lot grids of South Beach, the Beach and the whole box; nodes and edges unchanged).
- Follow-up, same branch (2026-12-23 evening): the Ocean Drive rows rewritten from Commons photos (28 fronts,
  `docs/REAL_BUILDINGS_PHOTOS.md`), new shape keys in `sbfronts.js` emitFront, roof `deck` heights applied in
  `miami.js` (one lookup, `deckOf`), `compare.mjs` sheets (photo beside game). Buildings pins re-pinned again.
- Needs: a visual baseline proposal for the scenes that show South Beach buildings (D's review), D's eye on the
  Ocean Drive likeness (the comparison sheets).
- 2026-12-25: every Miami Beach house drawn from the laser scan (`docs/REAL_BUILDINGS.md` "The laser scan"); owns
  `src/world/homes.js`, `homes.gen.js`, `src/render/homemesh.js`, `test/homes.test.js`. Then (same branch, after PR 391)
  every other wrong building and the mainland: `lidar_shapes.py`, `src/world/lidarshapes*.gen.js`, `homes-main.gen.js`;
  GitHub's `Real buildings` run measures the whole map. Next: the scan's trees and hedges.
- Older next steps: more hand rows (Collins, Washington, Lincoln, Espanola), landmark recipes for the best known hotels, the
  county's 2021 lidar for newer buildings and finer steps. Owner communication rule: `docs/OWNER_COMMUNICATION.md`.
## World integrity, South Beach (thread "Fix buildings and streets that misbehave", 2026-12-22)
- Branch `claude/project-thread-g4uf9j`. Touches `src/world/lots.js` (clearAlleys in clearWalkways),
  `src/world/secrets.js` (ALLEY_PROPS), `src/world/collision.js` (fillSecretCollision),
  `scripts/collision-sweep.mjs` (walker rule SOFT_Y). No version change.
- Local audit on 0.58.71 (wall, solid, parked, building corners, 78 m/s Low stream drive): clean.
  Fixed: Tag Alley had a yard wall down its length and drive-through dumpster and crates.
- Fixed (same PR 324): buildings on a carriageway or sidewalk where a strip is drawn off its node line
  (`junctions.js` eoff). `miami.js` `placeBox` now also trims such a box against the strip as drawn
  (`nearPaved`, `trimDrawn`; no ground lookups: a ground-based trim cost the whole-box build 6 percent
  and failed the perf job on the runner, which sits at about 21 of the 22 limit already). South Beach:
  6 on road and 34 on sidewalk to 0 and 5 grazes; 8,928 of 8,932 boxes kept. Re-pinned
  `test/regions.test.js` (buildings of the whole box and Downtown, South Beach's three).
- Open: a truck at full throttle in a concave building corner ends 0.55 m in (collision-sweep, 4 runs
  at 4394.7,634.1). Visual regression may flag scenes whose buildings moved: needs a baseline proposal.
## Character looks (thread "Add character skins and looks", 2026-12-22 20:30 UTC)
- Branch `claude/project-thread-rappy4`. New: `src/core/charlook.js`, `src/core/wardrobe.js`, `src/ui/wardrobe.js`,
  `test/charlook.test.js`. Touched: `wallet.js` (prices, `VIDEO_KEYS`, `wallet.body`), `shopstock.js` (8 outfits,
  `outfitLook(id, body)`), `interiors.js` (clothing shop opens the wardrobe screen), `game.js` (dress callback
  uses `dressPerson`, seat driver wears the same look). No version bump; integration owner publishes.
- D rejected the first outfits (2026-12-22 21:16 UTC: not real, not American, "have a little fun ... tick tock
  generation"). PR 326 is a DRAFT and held; do not release it until D approves the look. Round 2: nine streetwear
  outfits drawn by the new `src/render/persongear.js` (mine) through the characters thread's `setPersonGear` hook;
  their branch `claude/project-thread-xd2nu7` (8e6c3a9, PR 325) is merged into this one. I added three lines to
  their `personmesh.js` (import, `gear` in resolveLook and in the geometry key).
  Round 3 (12 outfits, block letters, shades, hats): D 2026-12-22 "Body ok, head bad"; D then approved the newly
  sculpted head (381293f, answer "A" in the characters thread, 22:56 UTC). That head is merged here, `BODY_SKIN_READY`
  is true (8 skin tones, checked on the head in a render and in the built game). D approved all 12 outfits (card, 23:05 UTC). PR 326 is ready for the integration
  owner. Its `compare` check fails only on `on-foot` (the redesigned player body, intended): needs a baseline proposal.
  Not done: the safehouse door still only cycles owned outfits.
- Owner communication rule applies (docs/OWNER_COMMUNICATION.md); silence is never approval.

## Vehicle cage lab (2026-12-21, thread "Rebuild every car via Blender Lab")
Branch `claude/project-thread-5nund4` (PR 256, merged with the publishing branch 2026-12-22).
Generator `scripts/blender-kit/cage.py`, designs `cage_designs.json`, workflow
`tallgrass-lab.yml`: one job per car (card.jpg on `review/<car>-lab`) plus a
`candidates` job (all six in one throwaway tree: fit, Coral Motors, garage) on
`review/candidates-lab`. Review page: `docs/vehicle-review/README.md`.
Codex second review: Tallgrass, Sandpiper, Brigham approve visually; Shoreline,
Cab, Avenel approve with fixes (fixes applied after, need Codex's look). Rejected
six stay production.
D approved Tallgrass, Sandpiper and Brigham (card, 2026-12-22 00:48 UTC).
Sandpiper and Brigham are promoted on this branch (src/render/models, headers
cite `docs/approvals/<car>-cage-c36a867.jpg`); all unit tests, lint and smoke
pass. Sandpiper and Brigham live in 0.58.66 (PR 256). Tallgrass: D chose the sportier
feel at 1.72 m (2026-12-22 02:28 UTC); promoted in a follow-up PR (car grip,
lower chase camera; Causeway XL keeps 1.92 m in `specialty.js`). Integration owner merges
and publishes PR 256; no version bump from this thread.
Play Lab evidence came from lab-only branch `play-lab/cage-candidates`
(deleted after; runs listed on the review page). Taxi checkers at medium and
far levels: fixed in 0.58.68 (`decalBands` in `src/render/lablod.js`), covers the reworked Blender taxi too.

## Pickup, van and minivan bodies (thread "Rebuild Fieldhand, Cartway and Homestead vehicles", 2026-12-22)
Branch `claude/project-thread-xcxxc6`, PR 306. Owns `scripts/panel-kit/**` and the
`fieldhand`, `cartway`, `homestead` models. D approved all three (card, 2026-12-22
14:26 UTC); promoted on the branch, not live. Integration owner publishes; no version
bump here. Not measured: phone frame time. Known: far-level fronts slightly ragged on Low.

## Coral Motors: one car everywhere, new showroom (thread "Coral Motors revamp", 2026-12-21)
- Branch `claude/project-thread-fiy5ad`, built on the Tuning branch above (merge that first).
  Owns `src/systems/interiors.js`, `src/ui/shop.js`, `src/core/shopstock.js`, `src/render/interiormesh.js`,
  `src/render/carthumbs.js`, `scripts/blender-room/`. Notes: docs/UI.md, "Coral Motors".

## Visual regression, ImageMagick (thread "Build ImageMagick visual regression testing", 2026-12-20)
- Live from 0.58.61 (PR 266 via release PR 279). Capture determinism fixes
  in 0.58.61: every traffic model loaded before the first scene, stand-in
  lock and hero traffic reset per scene, game paused from load until hold(),
  `effects.refreshEnv()` and the studio's room map before every picture.
  Studio stand-in fix (PR 280) in 0.58.62.
- Baselines: proposal `visual-baselines-proposal/50744059305` (29dd75f, from
  run 50741129720, all green). Adoption (create `visual-baselines` from it)
  is waiting on D's card in the integration thread. Known in it: black hood
  patch on the yellow parked car on Low (owner: choppy-opening thread).
  Stale proposal `visual-baselines-proposal/50738911151` (white stand-ins):
  never adopt; deletion needs D.
- Starter-car Low near to medium: 28.3 % on today's builds (limit 35 %).

## Streaming and frame pacing (thread "Fix streaming overruns and frame pacing", 2026-12-20)
- PR 262 merged (in 0.58.58 per the integration commit). Stream audit run
  50660172162 (GitHub, 4x CPU, 60 s, head vs base): frames with over 4 ms of
  streaming down 26 to 50 percent in all six scenarios (ordinary 322 to 192,
  sudden turns 555 to 277, max Low 909 to 566); over 8 ms turns 241 to 73;
  bare street under the car, 60 m ahead and undrawn solids 0 in both.
- Open, other owners: (1) vehicle graphics: solstice, vesper, outlaw factory
  finishes compile mid-drive; warming them made smoke 61 programs (cap 60),
  so fold into the shared paint program or compile ahead in background.
  (2) Glitch Lab glitch job fails with an empty "Failed:" list on many branches.
- Next for this area: garbage (V8 full collections are the 36 to 55 ms
  steps); largest sites in PROJECT_MEMORY section 16.

## PR 253: starter glass, paint, level shade, title hitch (2026-12-20)
- Branch `claude/project-thread-qoxvcr`. Low drew the player's car with no
  glass (panes baked opaque in the reduced body); far traffic windows were
  sky-blue then dark up close (glass shader never bound uSkyRefl; the baked
  glass took metal, clear coat and skyline). Starter paint is a clear blue.
- Glitch Lab: new glass check, levels check repaired and in the default run.
  0.58.50 fails both (Low glass 0.3% of the car; shade change 27 at 27 m);
  PR 253 passes all five locally. Evidence: project files `glitch-fix/`.
- Title check had failed on every GitHub run (185 to 293 ms tasks): heavy
  sounds (tank boom, tracks, blast, birds) were one task each, now
  generator sounds made a stage a job (same samples); model arrival split
  into tasks; cabin measure uses `clearOf` and a memo. A browser-run frame
  at the window's start was miscounted by the lab (fixed). D chose to
  publish only with every check green (2026-12-20). Second pass: 30 more
  sounds sliced, reverb and offline-filter setup sliced, model base64 and
  roof pass a slice a task (byte-identical); GitHub went 172 to 152 ms.
  Glass check now hides the car's shadow mesh (its dusk shadow counted as
  car). Version left to the integration owner.

## Assignments (Claude threads unless marked)
| Directive group | Owner | State |
|---|---|---|
| 1 Blender continuous body construction, 2-4 vehicle families | "Rebuild every vehicle with Blender kit" (PR 256 SUV family, lab only) | working; engine first, representative families before mass regeneration |
| 5 materials, glass, lighting; 7 distance levels (Low glass, title hitch) | "Fix choppy opening, faded car, sluggish feel" (PR 253) | working on the Glitch title test |
| Blender Lab car levels, round Low traffic wheels | "Make the game look better with Blender" (PR 252) | working |
| 11 South Beach environment | "Match visuals to reference videos" | 0.58.49 to 0.58.54 live; PR 258 CC0 texture and sky library under evaluation |
| 8 performance savings (Low headroom, about 15% goal) | integration thread (this one) | starting: measurement first, no budget changes |
| 16 integration, release, shared docs; repo housekeeping review | integration thread (this one) | active |
| Audio headroom (PR 231) | unowned | open since 2026-12-18 |
| Codex | independent review of shortlisted candidates and the directive's engine questions | on request |

## Vehicle candidates
Coupe generator (PR 310, branch `claude/project-thread-t84a3a`, thread
"Rebuild Kestrel, Redtail and Marlow cars"): D approved Kestrel and Redtail on
2026-12-22 14:33 UTC ("Others approved"); both promoted on that branch
(headers cite `docs/approvals/<car>-coupe-08e0123.jpg`). Marlow: first drawing
rejected ("ugly"), redrawn as a fastback, approved on the card 15:21 UTC and
promoted (`docs/approvals/marlow-coupe-6ea95a5.jpg`). Visual baselines for
sports, muscle and compact need a proposal at release.
Index and verdicts: `docs/VEHICLE_REVIEW.md` on PR 215's branch
(`claude/project-thread-lylb80`). Approved and promoted 2026-12-20: Tern
Roadster, Merlin RS, Cartway. Held: Brigham, Surfline 24, Wake Dart, Gator
Copter, Avenel, Marlow, Ironbark. Rejected for more engineering:
Kestrel, Redtail, Keyrunner, Ember 428, Voltline GT (production is better;
do not regenerate unchanged).

## File ownership (one owner at a time)
| Files | Owner |
|---|---|
| `scripts/blender*/`, `scripts/vehicle-lab-v6/`, `scripts/craft-lab-v6/`, fleet workflows | Blender fleet rebuild thread |
| `src/render/vehiclemesh.js`, `vehiclemats.js`, `graphics.js`, glitch lab | opening and glass thread (PR 253) until it merges |
| `src/render/lablod.js`, `lodpack.js`, `scripts/blender-lab/` | Blender Lab thread (PR 252) |
| `src/render/frontmesh.js`, `citypatch.js`, `textures.js` | reference videos thread |
| `src/render/authored.js`, `labcraft.js`, `src/render/models/` promotions | integration owner (promotions only after D's approval) |
| person meshes, `pedanim.js`, `peoplestyle.js`, `scripts/people-lab/` | characters (no active thread) |
| `package.json` and Android versions, default branch, this file | integration owner |

## Pending pull requests
| PR | What | State |
|---|---|---|
| 254 | vehicle promotions, 0.58.55 | checks green except the shared Glitch title test |
| 253 | Low glass, blue starter, title hitch | working; title test 172 ms vs 150 |
| 252 | Blender Lab levels, round Low wheels | working |
| 256 | SUV family on the Blender kit (lab only) | working |
| 258 | CC0 texture and sky library (lab) | evaluation: licenses, sizes, mobile cost |
| 231 | radio headroom | unowned, open |
| 215, 206, 203, 186 | review sets and lab generators | lab code merged into 254; close after 254 publishes |
| 127 | integration candidate | QA only, never merge |
| 1 | Google Play Billing | parked by D |

## Blockers
- Releases wait for every check green, Glitch Lab included (D, 2026-12-20).
  None open: the Glitch title test is green from 0.58.59.

## Awaiting owner approval
- None open. New candidates reach D only after Claude's rejection pass and
  Codex's review, in one package (`docs/OWNER_COMMUNICATION.md`).

## Queued (Section 12, not assigned yet)
- Instanced distant traffic: one draw per model for the L2 shells instead of
  one per car. Low Downtown at night after the day view is 133 of 130 calls
  (a taxi beside the lens at full detail plus distant cars, 1 call each).
  Held by the coordinator until the title fix and SUV work settle (vehicle
  rendering is changing). Downtown is outside the launch map. The
  `views` job in pages.yml reports every Low view; add `--check` once
  this view is under.

## Next engineering priorities
1. Blender engine: continuous body shells, proven on one representative
   family before regenerating others.
2. Distance-level identity and Low glass (PR 253, 252).
3. Low headroom: measure calls, triangles and programs per system at the
   Ocean Drive start, then cut shared materials and duplicate programs.
4. Repo size: `docs/preview` (about 415 MB) out of the routine checkout,
   proposal to D before any deletion.

## Curve cars: Avenel, taxi, Shoreline (thread claude/project-thread-5nund4, 2026-12-22 15:40 UTC)
- D called the three redrawn bodies good (2026-12-22 15:23 UTC, "These are good."); interiors moved to
  claude/project-thread-g5yd0g (owns `src/render/carinterior.js`).
- Promoted on this branch: `src/render/models/{avenel,cab,shoreline}.gen.js` from
  `scripts/blender-kit/design_<car>.py` via `curvecar.py` (builder `coupe.py`, shared with PR 310).
  Approval sheets `docs/approvals/{avenel,cab,shoreline}-curve-650fed2.jpg`.
- This thread owns `design_{avenel,cab,shoreline}.py`, `curvecar.py`, `cage.py`, `cage_designs.json`.
  `coupe.py` edits go through the Kestrel thread (claude/project-thread-t84a3a).
- Visual regression will differ for these three (intended): needs a baseline proposal.
- Owner communication rule applies (docs/OWNER_COMMUNICATION.md); silence is never approval.

## REFUEL button under the fuel gauge (thread "Show players how to refuel", 2026-12-25)
- Branch `claude/project-thread-j13496`. Touches `src/ui/fuelgauge.js` (the button), two toast texts in
  `src/systems/fuel.js`, one line in `scripts/hud-sweep.mjs`. D 2026-12-25: nothing told a new player
  they were out of gas or how to refill.
- From 25 percent down a REFUEL button sits under the gauge; empty, it reads OUT OF FUEL, TAP TO
  REFUEL and pulses. One tap opens the pause menu's Fuel screen. Checked: lint, test:ci, smoke, tap
  on 915x412 and 568x320 (no overlap with controls). Changes no baseline scene (they run on a full tank).
  No version change here: for the integration owner.

## Opening as a playable tutorial, First Keys (thread "Turn opening into playable tutorial", 2026-12-25)
- Branch `claude/project-thread-wg0bhe`. D 2026-12-25 03:21 UTC: the start is a tutorial played, not read, that ends
  with the first new car earned. Not published; no version set; goes through the integration owner.
- What changed: A1 Check-In counts its 12 stages as lessons (`hud.setEventSteps`, a coral bar on the objective
  line, the line's rect unchanged); a handbrake lesson at the turn onto Collins (`drift`, given anyway near the
  next gate or after 25 s); A1's reward list gains `car-firstkeys` (Shoreline, coral), an `earned` reward:
  `createStory().finish` withholds it from a skipped run and pays it on any later full run (old saves can earn
  it by replaying Check-In). `storyDone` carries `skipped`. As A1 ends the loaned Kestrel is taken away and the
  Shoreline stands in Room 6's bay (`storyslice.js` deliverKeys, `storySlice.keyCar`; `loaner.js` handBack
  turns the player to it and says nothing more), then one last lesson outside the mission: walk up, ENTER.
- Hooks in files others own: `loaner.js` handBack (3 lines), `story.js` paintLine (1 line), `hud.js`
  (setEventSteps and one CSS rule), `core/story.js` finish and REWARDS, `core/storyhost.js` REWARD_NAMES.
- Checked: lint, test:ci, smoke, a headless full run at 915x412 (pictures: project files `first-keys/`).
  Not checked: a phone; `scripts/seen/play-slice.mjs` (its stage numbers were already from before the lap).
- Open for D: which car is the prize (one constant, FIRST_KEYS_SPEC); the swap of the Kestrel for the Shoreline
  is a camera cut, not a scene. Not in it yet: a fuel lesson (PR 378 owns REFUEL), a showroom or garage lesson.
- After A2 the hotel van takes Room 6's one bay (newest reward first); the Shoreline stays owned (showroom
  delivers it free).

## Real-look test switch (thread "Prove realistic graphics on one block", 2026-12-25)
- 2026-12-28: D (0.58.105 phone, ?look=real): "simply wow" but choppy. Follow-up PR: cost adapts
  (`LEVELS`, `?level=1..4` holds one), and the feedback report now says `real look: ...` (flightprobe,
  flightrec, one line each). Device frame rate with the look on is still unmeasured.
- Branch `claude/project-thread-il59pc`. Owns `src/render/reallook.js`, `scripts/real-look/`, `public/real/`.
  Touches `src/render/graphics.js` (a few lines in `renderFrame`). No version change.
- Only with `?look=real` (`&wet=1` for a wet street): contact shade, CC0 asphalt grain, screen-space
  wet reflections, street reflections on cars, bloom, motion blur, grade. A chip shows fps and toggles it.
- D approved publishing it as a hidden test switch. Not approved as the default look. Frame rate not
  yet measured on a phone.
