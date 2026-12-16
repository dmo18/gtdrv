# v0.58 integration candidate (coordination)

Candidate branch: `claude/project-thread-aw6maj` (never merged to production,
never tagged or published). Base: `south-beach/launch`. Package version stays
0.57.0; the live release branch is untouched.

## Merge log (one branch at a time)

| # | Branch | Head merged | Overlap with candidate | Result |
|---|---|---|---|---|
| 1 | south-beach/launch into PR #126 (`claude/project-thread-ug3arq`) | 942cca7 into 850754a = ccf9762 | none (auto-merged src/game.js) | clean |
| 2 | south-beach/fleet | 894c6e2 | none | clean |
| 3 | Agent 5 PR #129 | 9916d4d | game.js, shop.test.js | resolved |
| 4 | Agent 4 PR #130 | 8a1c447 | wallet.js, shopstock.js, game.js | resolved |
| 5 | Agent 2 PR #128 | fb503e0 | none | clean |
| 6 | Agent 4 PR #130 retune | 56d83c4 | none | clean |
| 7 | Agent 4 PR #130 earned-only | 690139b | none | clean |
| 8 | Agent 5 PR #131 | 2bd35a4 | none | clean |
| 9 | Agent 1 PR #132 interim | 506a78a | none | clean |
| 10 | Agent 3 tooling | 8cea27a | none | clean |

Results: Integration QA PASS on 56b4e1c (run 49826929849). Android Play Lab
6/6 profiles, 8/8 checks each (run 49832842176; two setup failures rerun once).
Full report: project files v058-integration/report.md.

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

- `test/sidejobs.test.js` "do not allocate a step" (test-measurement change
  for Codex review, from Agent 1's 5695aa4, test file only): it failed in CI on
  the candidate (2.05 MB against 1.5 MB) only after "Fare Streak in a taxi".
  Cause: one gc() before the count freed that test's objects and threw away the
  optimized fare step ("weak objects"), so counted steps ran unoptimized. The
  test now warms, collects, warms, collects, then counts; the 1.5 MB limit is
  unchanged and gc works without --expose-gc.
