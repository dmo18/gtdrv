# Palmjacked

An original open-world driving, boating and flying playground for mobile
browsers (target: Galaxy S24 Ultra, Chrome, landscape, touch). It must
stay original: no names, characters, maps or art from existing games.

Stack: plain JavaScript modules, three.js, esbuild. No framework.

Commands:
- `npm test` unit tests (node:test, files in `test/*.test.js`)
- `npm run test:ci` unit tests without the speed tests (CI publish check); `npm run test:perf` only the speed tests (separate CI job, non-blocking; the local gate still runs them via `npm test`)
- `npm run lint` eslint
- `npm run build` bundle to `dist/` (index.html + game.js)
- `npm run smoke` build, load in headless Chromium at phone size, fail on errors

Conventions:
- Coordinates: x east, z south, meters, flat ground at y = 0.
  Heading 0 faces +x; heading increases turning toward +z.
- American units for people (D 2026-12-25 and 12-28): the math, tests and
  audits stay in meters and m/s, but every text a player reads and every
  message, report or summary written to D uses feet, miles, mph, pounds and
  gallons. Convert before you write: 1 m = 3.28 ft, 1 km = 0.62 mi,
  1 m/s = 2.24 mph. Never paste a raw "52 m" or "30 m/s" from a test or audit.
- Pure game logic (`src/core`, `src/world`, `src/entities`, and the
  rule/AI cores inside `src/systems`) must run in node tests: no
  three.js, no DOM at import time. A system file may also create its
  own meshes or small DOM panels, but must guard them so the logic
  still works when `document` or `game.scene` is missing.
- Simulation runs in fixed 1/60 s steps; never use wall-clock time in logic.
- All randomness goes through `createRng` (seeded).
- No network requests at runtime. No secrets. Dependencies pinned exactly.
- Avoid allocating objects inside per-frame loops (phone performance).
- Plan and progress: `docs/PLAN.md`, `docs/STATUS.md`.
- Visual regression (`docs/VISUAL_REGRESSION.md`): ImageMagick compares
  deterministic pictures (`scripts/visual-regress/`, 19 scenes x Low, Normal,
  High) with the approved baselines on the `visual-baselines` branch; the
  `Visual regression` workflow runs the scenes a PR's files affect, all of
  them for release PRs or the `visual-full` label. Read its job summary
  first, then only the failed or ambiguous evidence sheets. Fix real
  defects; an intended visual change needs a reviewed baseline proposal
  (`mode: propose`, with a review link and a reason). Never overwrite a
  baseline, edit `visual-baselines` directly or raise a tolerance to pass.
  A passing comparison is never owner approval of a vehicle.
- Promotion rule: a generated asset replaces a production model only after a
  side-by-side gameplay comparison shows a visible improvement and D approves
  it. Automated geometry checks alone are not enough (`--approved <image>`).

Owner communication (permanent, D 2026-12-20): follow
`docs/OWNER_COMMUNICATION.md` whenever D's input is needed: a bold capital
heading with a red marker (🔴 ACTION REQUIRED FROM D, READY FOR YOUR REVIEW,
IMPORTANT BLOCKER), a recommendation with its reason, lettered or clickable
choices with the recommended one first, replies like `1A, 2B`. Silence is
never approval. Include this rule in every handoff.

Director brief (D 2026-12-27, standing workflow): `docs/directives/Palmjacked-Director.md`. Before acting, verify the
release, working branch, current code, open work and matching GitHub evidence.
Skip verified fixes, verify uncertain ones and avoid overlapping work. Use
GitHub Actions for repeatable processing within confirmed free capacity. Reuse
matching runs, read summaries first, inspect only new failures, link dispatched
jobs and stop polling. Preserve progress, offline play, approved design, player
agency and performance budgets. Prioritize a memorable first drive, reliable
controls and repeatable, shareable Miami moments. Prove each change with the
smallest meaningful regression and the relevant player outcome. Never infer
device performance or growth from CI. Consult only the relevant heading of the
brief; never load it whole. Keep one short evidence handoff
(`docs/ACTIVE_WORK.md`) and stop when verified.

Approvals (D 2026-12-27 05:22 UTC: "You don't need as many approvals from me
as the directions gave... make the perfect game without me being as involved,
and with MINIMAL AND OPTIMAL token use"). Verified web work runs without
asking: green PRs merge, and a release whose required checks are green
publishes to the test site. D's explicit yes is still needed for: Google Play
or any store release, signing, spending or paid services, production ads,
new external tracking, cloud activation, purchases, repository-setting
changes, and replacing a production model or a reference picture (promotion
rule above). Ask D only for those and for real product choices; keep token
and runner use minimal.

Campaign directive: `docs/directives/2026-12-20-master-engineering-directive.md`
(shared generation engine before mass regeneration, one vehicle identity at
every distance, Low budgets never raised, GitHub Actions does the heavy work).

Finish list (D 2026-12-29, project manager): `docs/FINISH.md` is the closed
list of what stands between the live build and launch, with the release gate
(G1 to G8) and the frozen "After launch" list. Check it before starting new
work; a new feature not on it waits unless D says otherwise. The role is
`.claude/agents/project-manager.md`.

Release versions: development branches never change the version (package.json,
package-lock, android, version.properties). Only the integration owner sets
the next free version, just before publishing, on top of the live release
(`release/last.json`). Live means verified on the site, not merged.

Shared memory (Claude, Codex and every agent):
1. Read `docs/PROJECT_MEMORY.md` at the start of substantial work.
2. Read `docs/ACTIVE_WORK.md` before starting parallel development.
3. Verify versions, branches, PRs and CI status against GitHub, not memory.
4. Respect the file ownership listed in `docs/ACTIVE_WORK.md`.
5. Update `docs/PROJECT_MEMORY.md` when a durable decision or fact changes;
   replace stale entries, keep it under about 12 KB, never store secrets.
6. Update `docs/ACTIVE_WORK.md` at significant milestones and handoffs.
7. Leave enough there for another agent to resume without redoing work.
Markdown-only pushes do not run Check and publish, so memory edits never
republish the game.
