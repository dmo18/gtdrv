# Active work

Short-term coordination. Durable knowledge goes in `docs/PROJECT_MEMORY.md`.
Replace stale rows during each reconciliation; do not keep history here (the
previous version of this file is in git history, commit 3fa2e62).
Verify everything below against GitHub before acting on it.

**Last updated:** 2026-12-20 17:30 UTC, by the integration owner (thread
"Inventory and finish all graphics work", branch `claude/project-thread-d9ld9n`),
after D's Master Engineering Directive.

## Standing rules (from D, 2026-12-20)
- Owner communication: `docs/OWNER_COMMUNICATION.md` (section 26). Every
  agent, every thread, every handoff.
- Campaign directive: `docs/directives/2026-12-20-master-engineering-directive.md`.
- Versions: development branches never change the version. The integration
  owner sets the next free version just before publishing, on top of
  `release/last.json`. PR titles name the work, not a version.
- Low budgets (130 calls, 120k triangles, 48 programs) are never raised.

## Release record
| Field | Value |
|---|---|
| Live (verified, `release/last.json`) | **0.58.54**, Android code 220, commit `e799591` |
| Publishing branch | `ccr-ab955321-f0bcru` (Check and publish workflow) |
| Next release | **0.58.55** (code 221): PR 254, vehicles below |
| Rollback | tags `v0.58.x` |
| Known red outside the publish gate | Glitch Lab title test (worst main-thread task behind the title at 4x CPU 172 to 365 ms against 150) on every branch since 0.58.51; PR 253 owns the fix. Threshold unchanged. |

## Visual regression, ImageMagick (thread "Build ImageMagick visual regression testing", 2026-12-20)
- PR 266, branch `claude/project-thread-umfplo`, no version claim (tooling
  only, no game code). `scripts/visual-regress/`, `visual-regress.yml`,
  `docs/VISUAL_REGRESSION.md`. Hand to the integration owner when CI is green.
- After merge: no baselines exist yet. Seed them with a manual run
  (`mode: propose`, `from_run` = a full run, review link, reason), then
  create the `visual-baselines` branch from the proposal branch.
- Finding for the levels owner: the starter car's detail levels at one
  camera (GitHub): near to medium changes 33 to 35 % of the car and its mean
  color 12 to 13 on every tier (ambiguous, just under the 35 % limit).
- Also seen: the studio views (vehicle review's neutral studio) show large
  white patches on the paint and white tires in software GL; look at them
  before seeding those baselines.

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

## 0.58.48: thread "Fix choppy opening, faded car, sluggish feel" (2026-12-20)
- Branch `claude/project-thread-qoxvcr`, PR 249: title at 30 fps,
  sound bank and map raster a slice a frame, Low car paint reflection fixed,
  luminance-only tone lift, road paint/decal/shadow distance fade, far car
  paint color. New Glitch Lab (`scripts/glitch-lab.mjs`, `glitch-lab.yml`).
- Look thread (PR 246) publishes as 0.58.49 after this one is recorded.
- On-foot traffic and RUN button: their own threads (draft patch in project
  files `glitch-fix/`).

PR 254 (0.58.55): Tern Roadster, Merlin RS and Cartway, approved by D
2026-12-20 (Brigham declined: "ok, not wow"). Cartway mirrors pulled to 5 cm
proud so the van fits its collision box; probe tests use the old van as a
fixture.

Version claims to correct: PR 252 title says 0.58.52 and PR 253 says 0.58.53,
both already used by published releases. Owners: rename to the work, drop
the version bump from the branch; the integration owner versions at merge.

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
Index and verdicts: `docs/VEHICLE_REVIEW.md` on PR 215's branch
(`claude/project-thread-lylb80`). Approved and promoted 2026-12-20: Tern
Roadster, Merlin RS, Cartway. Held: Brigham, Surfline 24, Wake Dart, Gator
Copter, Avenel, Marlow, Fieldhand, Ironbark. Rejected for more engineering:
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
- None needing D. Glitch title test: PR 253.

## Awaiting owner approval
- None open. New candidates reach D only after Claude's rejection pass and
  Codex's review, in one package (`docs/OWNER_COMMUNICATION.md`).

## Next engineering priorities
1. Blender engine: continuous body shells, proven on one representative
   family before regenerating others.
2. Distance-level identity and Low glass (PR 253, 252).
3. Low headroom: measure calls, triangles and programs per system at the
   Ocean Drive start, then cut shared materials and duplicate programs.
4. Repo size: `docs/preview` (about 415 MB) out of the routine checkout,
   proposal to D before any deletion.
