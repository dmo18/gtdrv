# Active work

Short-term coordination. Durable knowledge goes in `docs/PROJECT_MEMORY.md`.
Replace stale rows during each reconciliation; do not keep history here.
Verify everything below against GitHub before acting on it.

**Last updated:** 2026-12-17 20:50 UTC (campaign 3, acceleration window
19:10 to 23:10 UTC). Updated by: integration owner.

## Live version
- Live site: https://dmo18.github.io/gtdrv/
- Last verified live: 0.58.25 (`ce4dfac`) at 20:48 UTC. 0.58.28 (`0cf654c`,
  run 50146131164) waited 35+ min for runners; GitHub runner queue is the
  bottleneck.
- Publishing next: **0.58.29**: controls light up instantly (PR 189),
  invisible parked cars fixed (PR 196), render savings (PR 192),
  `?audio=interactive` option (PR 195), V6 category tooling and lab
  designs (PR 194, 198, lab only), feel bench (PR 199). test:ci 2504 pass
  plus a spelling fix in docs/STATUS.md; smoke ok.
- After each publish the `record` job pushes a bot commit to the default
  branch: fetch and merge it before the next push.
- Default (publishing) branch: `ccr-ab955321-f0bcru`. Rollback: tags
  `v0.57.0`, `v0.58.x`. Next version: 0.58.30.
- D 20:25: all candidates in PR 185 and 186 withheld (box truck rejected).
  No generated model is promoted. Lab source kept on integration.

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
| Integrate and publish, version, coordination | "Integrate and publish vehicle graphics campaign" | publishing 0.58.29 |
| Sluggish driving and input lag (P0) | "Fix sluggish driving and input lag" | working |
| Rendering speed | "Speed up rendering for smoother play" | working |
| Delayed audio | "Fix delayed game audio" | working |
| World streaming, ground surface CPU (owns src/world/ground.js) | "Fix world streaming and invisible obstacles" | PR 196 merged (0.58.29). Branch claude/project-thread-5v474w: ground.js garbage and net work cut (net slices halved, same answers), PR to integration. Facade and ground texture array: design only, docs/TEXARRAY.md |
| Sedan, sports, muscle cars (V6) | "Generate sedan, sports and muscle cars" | working |
| SUVs, pickups, trucks, vans (V6) | "Upgrade SUVs, pickups, trucks and vans on V6" | waiting on D |
| Vehicle graphics engine (V6 generator) | "Rebuild vehicle graphics engine" | working |
| Boats, aircraft, motorcycles | "Upgrade boats, aircraft and motorcycle graphics" | working |
| Touch controls and HUD speed | "Speed up touch controls and HUD" | working |
| Driver, hands, cockpit | "Improve driver, hands and cockpit view" | working |
| South Beach activities | "Improve South Beach activities and replayability" | working |
| Economy simulation | "Simulate economy across player types" | working |
| Play Lab and Android lab (PR 138) | "Run independent Play Lab and visual QA" | review ready |
| Offline test fix | Codex (`codex/offline-drive-reload`) | run failed, back to Codex |

## File ownership (one owner at a time)
| Files | Owner |
|---|---|
| `src/render/carbody.js`, `scripts/vehicle-lab*/`, fleet workflows | vehicle engine and car generation threads |
| `src/render/authored.js`, `vehiclemesh.js`, `graphics.js` | rendering speed thread |
| `src/render/fphands.js`, `carinterior.js`, person meshes | cockpit thread |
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

## Next engineering priorities
1. Responsiveness (driving, rendering, audio, streaming threads).
2. Green, trustworthy CI (offline, d5 screenshot, perf H1, audio pitch).
3. V6 candidates with a visible improvement, put to D.
4. Memory to +10%.
