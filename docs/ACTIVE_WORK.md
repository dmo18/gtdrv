# Active work

Short-term coordination. Durable knowledge goes in `docs/PROJECT_MEMORY.md`.
Replace stale rows during each reconciliation; do not keep history here.
Verify everything below against GitHub before acting on it.

**Last updated:** 2026-12-22 01:40 UTC (Sandpiper and Brigham promoted on PR 256); before: 2026-12-21 21:40 UTC (cage lab after the Codex second review); before: 2026-12-20 03:05 UTC (0.58.48 glitch fixes; 0.58.47 on-foot traffic); before: 2026-12-18 00:05 UTC (phone report findings added; earlier: 23:10 UTC (end of the 19:10 to 23:10
acceleration window: interim Codex handoff below)). Updated by: integration
owner.

## Live version
- Live site: https://dmo18.github.io/gtdrv/
- Last verified live: **0.58.45** (`08e6292`) at 22:32 UTC (audio lock-up
  fix, radio station picker, reworked pause menu default).
  release/last.json is written by the `record` job.
- Publishing next: **0.58.46**: PR 245 Busted choice panel (pay 150, jail,
  or keep fighting; busts only at 4 and 5 stars). test:ci on CI green; local
  full run had one load-sensitive allocation test fail (rewards A3 finish),
  passed 3 of 3 alone and on CI. Smoke ok. H1 budget perf test still noisy.
- Open: PR 231 (radio headroom) not merged.
- Cleanup (D item 5): PRs 126, 128, 129, 130, 132 closed (all commits already
  on default). Branches claude/render-perf-ab and -base still need deleting by
  D (proxy refuses branch deletes); ab's commits are in docs/archive.
- Memory (Agent 9, PR 229 soak): normal +12.54% (98.7 to 90.9 MB at 2 h),
  low tier +13.01%, both still above the 10% target. Snapshots 300 to 6000 s
  show no leak; growth is V8 code warm-up (about 6.8 MB) plus caches filling
  in the first 20 min. Details: PR 229 and campaign3/agent9-memory.md.
- Default (publishing) branch: `ccr-ab955321-f0bcru`. Integration:
  `claude/project-thread-aw6maj` (its own PR is #127 into south-beach/launch,
  QA only). Rollback: tags `v0.57.0`, `v0.58.x`. Next version: 0.58.47.

## 0.58.48: thread "Fix choppy opening, faded car, sluggish feel" (2026-12-20)
- Branch `claude/project-thread-qoxvcr`, PR 249: title at 30 fps,
  sound bank and map raster a slice a frame, Low car paint reflection fixed,
  luminance-only tone lift, road paint/decal/shadow distance fade, far car
  paint color. New Glitch Lab (`scripts/glitch-lab.mjs`, `glitch-lab.yml`).
- Glitch Lab levels check not yet reliable (saw no level change): out of
  the default run. First-run tier switch behind the title still compiles
  about 15 programs in one frame.
- Look thread (PR 246) publishes as 0.58.49 after this one is recorded.
- On-foot traffic and RUN button: their own threads (draft patch in project
  files `glitch-fix/`).

## 0.58.47: cars near an on-foot player (2026-12-20)
- Branch `claude/project-thread-4z6p9i`. Fleet berths stream by distance
  (systems/fleet.js), on-foot traffic ring 55 to 150 m and quiet minute ends
  on exit (traffic.js, from the glitch-fix thread's draft). Exit Lab
  (`scripts/exit-car-lab.mjs`, `exit-lab.yml`): median nearest enterable car
  81 m before, 17 m after (Normal), 15 m (Low).
- Known, not from this work: smoke --extra "New game resets the car" expects
  a sedan starter (now Baywood Grand); H1 budget timing test noisy here.

## Vehicle cage lab (2026-12-21, thread "Rebuild every car via Blender Lab")
Branch `claude/project-thread-5nund4` (PR 256, not mergeable with main yet).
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
pass. Tallgrass is approved but held: at 1.72 m the spec height also drives
handling (`tallK`: 0.81 to 1.0 turn grip), chase camera and cockpit dash, so
D was asked whether to keep the SUV feel. Its 1.72 m spec stays in
`scripts/blender-kit/spec-patches.json` until then. Integration owner merges
and publishes PR 256; no version bump from this thread.
Play Lab evidence came from lab-only branch `play-lab/cage-candidates`
(deleted after; runs listed on the review page). Taxi checkers at medium and
far levels: shared reduction in `src/render/lablod.js` (LOD owner).

## Look matched to D's reference videos (2026-12-20, thread "Match visuals to reference videos")
- Live in **0.58.49** (PR 246, merged bc7e302): new games start at 10:30
  (was 17:30), golden hour keeps neutral ground light, street-front and
  stucco/brick/Havana windows show the sky by day.
- Held back: ladder crosswalks at signals (branch
  `claude/crosswalk-ladder-wip`): +1.3k triangles at the Downtown start on
  Low (77.9k of 78k). Next: draw the stripes in the paint shader (one quad
  per crosswalk), then `node scripts/glitch-lab.mjs --only road`.
- Remaining plan: fuller palms and street trees; shopfront and wall detail.
  Sheets: project files `reference-match/`.

## Interim Codex handoff (acceleration window, 23:10 UTC)
Shipped this window (0.58.25 to 0.58.31, all verified live):
- Responsiveness: no hit-stop freeze frames while driving, gear shifts in
  half the time (PR 193); sound bank built on the title, engine follows gas
  about 3x faster (PR 188); controls light up instantly (PR 189).
- Frame cost at 4x CPU (feel bench, `scripts/feel-bench.mjs`): craft steps
  5.1 to 2.4 ms and frame JS 33.3 to 28.2 ms (PR 211); pedestrians 4.61 to
  3.53 ms mean, p95 9.4 to 6.8, frame 37.1 to 34.8 ms (PR 214); HUD 3.88 to
  3.0 ms (PR 189); per-frame garbage 179 to 122 KB, physics p50 0.4 to 0.2
  ms (PR 212). Still above the 33 ms (30 FPS) target at 4x CPU: next work.
- Traffic: models prebuilt at build time and unpacked in the fleet worker
  (Codex traffic-unpack); SWAT truck levels baked (PR 213).
- Fixes: invisible parked cars (PR 196), medal-repeat farming and paying
  Daily Three (PR 183), event spots (PR 187), ground checks halved (PR 210).
- CI: superseded runs cancel themselves (15 workflows); P2 audits skip the
  integration PR #127 unless labeled `audit`; Release stability runs after
  a successful publish; release/last.json records itself.
Vehicle review: pipeline merged (PR 200, `scripts/vehicle-review/`,
`vehicle-review.yml`); sets repinned to PR 206 and the Blender-kit truck in
PR 215 (open). Index: `docs/VEHICLE_REVIEW.md` on the review thread's branch
`claude/project-thread-lylb80` until PR 215 merges. All candidates in PR
185, 186, 194 withheld; none promoted.
Open for review/merge: PR 215 (review sets), 209 (Blender construction kit
prototype), 206 (V6 commercial construction), 203 (V6 passenger round 2),
138 (Android Lab, six-profile run in progress), 186 (craft lab). PR 201 is
measurement only: do not merge.
Available for Codex:
1. Independently review the box truck comparison (PR 206 vs PR 209 Blender
   kit) once the vehicle-review run publishes its sheets.
2. `codex/offline-drive-reload`: its run 50132068835 still fails a 30 s
   page.goto timeout in scripts/offline-test.mjs.
3. Frame time at 4x CPU is still about 35 ms: profile render submit and
   traffic with `node scripts/feel-bench.mjs` (per-system breakdown) and
   cut the largest remaining contributor.
4. Android 15 compact offline cold start and "Knocked out" after Play
   (diagnostics ff769a5), with the Android lab owner.

## D's phone report on 0.58.32 (Low tier, 23:39 UTC)
Thread "Fix stutters from phone feedback report", branch
`claude/project-thread-7devic`, PR into the integration branch.
- Cause of the 33 ms runs (10 in a row at 147 mph): the two-step lock. One
  late frame owes two steps; two steps plus the draw (23 ms) miss 16.7 ms,
  so every later frame owes two again, although one step fits (12 ms).
  Also 48 of 1149 frames ran 0 or 2 steps on a steady 60 Hz screen
  (refresh-time jitter at the accumulator's edge). Fix in `src/core/loop.js`
  (refresh times snapped to whole steps with the drift kept; after 3 locked
  frames one step's time is dropped once, backing off up to 480 frames if
  the phone really is at 30). Tests: `test/loop-lock.test.js`.
- For the streaming owner: stream-drive on rail at up to 63 m/s, Low, 4x
  CPU: stream time per frame mean 2.9 ms, p95 8.7, over 8 ms in 170 of
  2400 frames, against STREAM_MS 3 (slices overrun the budget). Step mean
  3.7 ms; rare step spikes: stunts.fixedUpdate 12.3 ms, peds 9.4, parked 7.6.
- For the rendering owner: the 67 to 125 ms frames came 1 to 2 s after a
  "quality" event with only 10 to 16 ms of JavaScript (resolution or shed
  changes: buffer reallocation on the GPU, not script). Final draw JS 5 to
  6 ms a frame at 99k triangles, 102 calls.
- Owner's flags, visual: flag 2 (83 mph) shows a dark car-sized patch about
  a car length behind the car (detached shadow or road decal, unconfirmed);
  flag 13 (on foot) the camera sits inside a white post and red umbrella.

## Runner management (D 20:54)
- 15 workflows now carry a concurrency group (commit 21ccc1a): a newer push
  to the same branch or PR cancels the older run. Publishing-branch runs and
  manual dispatches are never canceled.
- 33 superseded runs canceled at 20:58 (older integration audits, checks
  on already-merged PR branches). Active release validation kept.
- Integration owner batches pushes to `claude/project-thread-aw6maj`: each
  push there starts the integration PR's audit set.

## Short-lived lab and CI notes
- Android emulator lab: Android 15 large ANR (software-rendered emulator,
  1.1 s frames) and Android 15 compact "Knocked out" after Play
  (diagnostics ff769a5) are lab-side findings under Agent 10. PR 138 runs
  six profiles once 0.58.28 is live.
- Speed tests (test:perf, non-blocking): "H1 budget" slowest traffic step
  8.0 to 10 ms vs 8 ms limit, also on 0.58.21 code: runner noise.
- Load-sensitive in full test:ci, pass alone: "side jobs hold off during a
  story mission", rewards "does not allocate".
- Codex offline-drive-reload not merged: run 50132068835 fails a 30 s
  page.goto timeout.

## Branches
| Branch | Purpose | Who pushes |
|---|---|---|
| `ccr-ab955321-f0bcru` | default branch, publishes the site | integration owner only |
| `claude/project-thread-aw6maj` | integration branch, PR target for agents | integration owner |
| `claude/vehicle-v6-cars-ssm` | V6 car candidates (lab only) | car generation threads |
| `codex/offline-drive-reload` | offline test fix (its run failed) | Codex |

## Agent assignments (Claude threads unless marked)
| Work | Owner | State |
|---|---|---|
| Integrate and publish, version, coordination | "Integrate and publish vehicle graphics campaign" | publishing 0.58.36 |
| Sluggish driving and input lag (P0) | "Fix sluggish driving and input lag" | working |
| Rendering speed | "Speed up rendering for smoother play" | working |
| Delayed audio | "Fix delayed game audio" | working |
| World streaming, ground surface CPU (owns src/world/ground.js) | "Fix world streaming and invisible obstacles" | PR 196 merged (0.58.29). Ground checks halved (PR 210, merged). Branch claude/project-thread-5v474w: streaming capped at 3 ms a frame above 67 mph (frames over 8 ms at 140 mph, 4x CPU: 7.0 to 0.2 percent), PR to integration. Facade and ground texture array: design only, docs/TEXARRAY.md |
| Sedan, sports, muscle cars (V6) | "Generate sedan, sports and muscle cars" | working |
| SUVs, pickups, trucks, vans (V6) | "Upgrade SUVs, pickups, trucks and vans on V6" | waiting on D |
| Vehicle graphics engine (V6 generator) | "Rebuild vehicle graphics engine" | working |
| Boats, aircraft, motorcycles | "Upgrade boats, aircraft and motorcycle graphics" | working |
| Touch controls and HUD speed | "Speed up touch controls and HUD" | working |
| Driver, hands, cockpit | "Improve driver, hands and cockpit view" | done (PR 226, 228 merged) |
| Characters, clothing, social animations (People v2) | "Improve characters, clothing and animations" | lab only, off in game; sheet with D for approval. Branch `claude/project-thread-rr7qo3` |
| South Beach activities | "Improve South Beach activities and replayability" | working |
| Economy simulation | "Simulate economy across player types" | working |
| Play Lab and Android lab (PR 138) | "Run independent Play Lab and visual QA" | review ready |
| Offline test fix | Codex (`codex/offline-drive-reload`) | run failed, back to Codex |
| Radio silent after Start, phone submenu rework (D, 2026-12-18) | "Fix radio and simplify phone submenu", branch `claude/project-thread-xljq00` | PR to integration open. Touches `src/audio/banks.js` (sample order only), `src/ui/touch.js` (RADIO fan button), `src/systems/phone.js`, `src/core/phone.js`: owners of audio and touch, rebase over it |
| Radio station picker (D, 2026-12-18) | "Fix radio and add Florida Caribbean music", branch `claude/project-thread-ldp4qp` | PR to integration open. New `src/ui/radiopicker.js`; `src/systems/radio.js`; one line each in `src/game.js` (RADIO input) and `src/ui/touch.js` (RADIO label) |
| South Beach look pass (graphics batches 1 and 2, D approved 2026-12-18) | "Upgrade South Beach graphics look", branch `claude/project-thread-xgdjqi` | PR to integration; sheets in project files `look-pass/` |

## File ownership (one owner at a time)
| Files | Owner |
|---|---|
| `src/render/carbody.js`, `scripts/vehicle-lab*/`, fleet workflows | vehicle engine and car generation threads |
| `src/render/authored.js`, `vehiclemesh.js`, `graphics.js` | rendering speed thread |
| `src/render/fphands.js`, `carinterior.js` | cockpit thread |
| person meshes (`personbody.js`, `personmesh.js`, `personlooks.js`, `crowd.js`), `src/core/pedanim.js`, `peoplestyle.js`, `scripts/people-lab/` | characters thread |
| `src/ui/touch.js`, `styles.js`, `menu.js`, `hudzones.js` | touch and HUD thread |
| `src/world/collision.js`, `src/entities/vehicle.js` handling | sluggish driving thread |
| `src/render/realcity.js` streaming and caches | world streaming thread |
| `src/audio/` | delayed audio thread |
| `scripts/play-lab/`, `play-lab-android.yml` | Play Lab thread |
| `scripts/offline-test.mjs` | Codex |
| `package.json` version, default branch, this file at handoffs | integration owner |

## Pending pull requests
| PR | What | State |
|---|---|---|
| 138 | QA driver and Play Lab hit testing | merge after Android run 50132145915 |
| 132, 130, 129, 128 | campaign 2 branches | stale, likely superseded |
| 127, 126 | integration and launch-lock candidates | QA only, never merge |
| 1 | Google Play Billing | parked by D |

## Running workflows worth watching
- 50136392552 Check and publish 0.58.25 (default branch), plus Release
  stability 50136392630.
- 50132145915 Play Lab Android on PR 138.
- 50136386328 Integration QA on the integration branch.

## Blockers
- Codex offline-drive-reload: `page.goto` 30 s timeout in
  `scripts/offline-test.mjs` (run 50132068835).

## Awaiting owner approval
- Whether 0.58.25 feels responsive on D's phone (sluggishness, audio delay).
- Whether +12.7% two-hour memory growth is acceptable for now.
- Any V6 candidate car, by name, once its comparison sheet is ready.

- D (2026-12-18): keep the five-tap testing profile in all builds,
  Android included, with Unlimited money inside it (branch
  `claude/project-thread-ezqfnp`, PR into integration). Restricting it is
  to be revisited before production distribution. Play Console account is
  under Solutions Squad, Inc.; signing key and secrets on hold by D.

## Next engineering priorities
1. Responsiveness (driving, rendering, audio, streaming threads).
2. Green, trustworthy CI (offline, d5 screenshot, perf H1, audio pitch).
3. V6 candidates with a visible improvement, put to D.
4. Memory to +10%.
