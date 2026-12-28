# Agent instructions (Codex and other agents)

Project rules, stack, commands and conventions are in `CLAUDE.md`; they apply
to every agent, not only Claude. Read it before substantial changes.

Shared memory:
1. Read `docs/PROJECT_MEMORY.md` at the start of substantial work.
2. Read `docs/ACTIVE_WORK.md` before starting parallel development.
3. Verify versions, branches, PRs and CI status against GitHub, not memory.
4. Respect the file ownership listed in `docs/ACTIVE_WORK.md`.
5. Update `docs/PROJECT_MEMORY.md` when a durable decision or fact changes;
   replace stale entries, keep it under about 12 KB, never store secrets.
6. Update `docs/ACTIVE_WORK.md` at significant milestones and handoffs.
7. Leave enough there for another agent to resume without redoing work.

Owner communication (permanent, D 2026-12-20): follow
`docs/OWNER_COMMUNICATION.md` whenever D's input is needed (bold capital
heading with a red marker, recommendation first, lettered choices, replies
like `1A, 2B`; silence is never approval). Include it in every handoff.
American units for people (D 2026-12-25 and 12-28): anything a player reads or
that is written to D uses feet, miles and mph, converted from the internal
meters (1 m = 3.28 ft, 1 km = 0.62 mi, 1 m/s = 2.24 mph). Details in `CLAUDE.md`.
Current campaign directive: `docs/directives/2026-12-20-master-engineering-directive.md`.
Director brief (D 2026-12-27): `docs/directives/Palmjacked-Director.md`; its
short form and the approval rule are in `CLAUDE.md`. Verified web
work (green PRs, releases with green checks) merges and publishes without asking
(D 2026-12-27); store releases, spending, ads, tracking, signing and art
promotion still need D. Check what is already fixed first; minimal token use.

Integration: send PRs to the default branch named in `docs/ACTIVE_WORK.md`
(the old integration branch is QA only), one branch per assignment, after `npm run lint`,
`npm run test:ci` and `npm run smoke`. Only the integration owner pushes to
the default (publishing) branch or changes the version: development branches
never claim a future version number; the integration owner sets the next free
one just before publishing.
Markdown-only pushes do not run Check and publish.

Visual regression: before handing over a change that can alter what is drawn,
check the `Visual regression` run on its PR (job summary; evidence sheets in
the `vr-evidence` artifact) and act on failures as `docs/VISUAL_REGRESSION.md`
says. Baselines change only through a reviewed `propose` run; never edit the
`visual-baselines` branch or loosen a tolerance. A pass is not an approval.
