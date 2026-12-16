# v0.58 integration candidate (coordination)

Candidate branch: `claude/project-thread-aw6maj` (never merged to production,
never tagged or published). Base: `south-beach/launch`. Package version stays
0.57.0; the live release branch is untouched.

## Merge log (one branch at a time)

| # | Branch | Head merged | Overlap with candidate | Result |
|---|---|---|---|---|
| 1 | south-beach/launch into PR #126 (`claude/project-thread-ug3arq`) | 942cca7 into 850754a = ccf9762 | none (auto-merged src/game.js) | clean |
| 2 | south-beach/fleet | 894c6e2 | none | clean |

## Owners (shared files go through the coordinator)

| Agent | Area | Branch |
|---|---|---|
| 1 | stability, traffic, rendering | off south-beach/launch |
| 2 | South Beach content | off PR #126 |
| 3 | vehicle generators, assets | off south-beach/fleet |
| 4 | economy, progression | off PR #126 |
| 5 | Coral Motors, fuel HUD | off south-beach/fleet |
| 6 | integration, QA, Android | this branch |

## Tools

- `scripts/qa/overlap.sh <branch>...` files touched by more than one branch.
- `.github/workflows/integration-qa.yml` lint, unit tests by area, build,
  presmoke + smoke (Play Lab report, 80 m/s stream), 20 min soak with heap
  samples. Reuses a passing job when no non-doc file changed. Report artifact
  `qa-report` (JSON + Markdown). Area groups: `scripts/qa/groups.json`.
- Android: dispatch `play-lab-android.yml` on this branch once, when all
  agent work is merged (six profiles, eight checks each; a missing check fails).

## Test adjustments (none weaken a budget)

- `scripts/smoke-regions.mjs`: on a launch map (`isLaunchMap`) the check now
  requires exactly 0 travel pads, since PR #126's lock removes every pad that
  leads off South Beach; other regions keep "pads > 0 and drawn". Verified
  locally: REGION SMOKE PASSED for south-beach.

## Known

- `test/sidejobs.test.js` "side jobs hold off ... do not allocate a step"
  fails locally on every branch (heap grew 1.9 to 2.2 MB, limit 1.5 MB) but
  passed in CI run 49797717123, then failed in CI on the candidate (2.05 MB).
  Order-dependent: passes alone; fails when run after "Fare Streak in a taxi"
  in the same file. The bytes are garbage, not retained (after GC: under
  10 KB), and stubbing `stepFareJob` removes them, so the allocation is in the
  fare step's optimized path after that test's warm-up. Not weakened; owner
  needed (side jobs).
