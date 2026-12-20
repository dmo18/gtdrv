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

Integration: send PRs to the integration branch named in
`docs/ACTIVE_WORK.md`, one branch per assignment, after `npm run lint`,
`npm run test:ci` and `npm run smoke`. Only the integration owner pushes to
the default (publishing) branch or changes the `package.json` version.
Markdown-only pushes do not run Check and publish.

Visual regression: before handing over a change that can alter what is drawn,
check the `Visual regression` run on its PR (job summary; evidence sheets in
the `vr-evidence` artifact) and act on failures as `docs/VISUAL_REGRESSION.md`
says. Baselines change only through a reviewed `propose` run; never edit the
`visual-baselines` branch or loosen a tolerance. A pass is not an approval.
