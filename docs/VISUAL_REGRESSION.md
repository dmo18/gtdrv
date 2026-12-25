# Visual regression (ImageMagick)

Owner spec 15A (2026-12-20). Automatic detection of unintended graphical
changes against approved baselines, with deterministic scripts and
ImageMagick doing the repetitive work. AI looks only at failures and
ambiguous differences. A passing comparison is never owner approval of a
vehicle: the promotion rule in `CLAUDE.md` still applies.

## What already existed, and what this reuses
- **Vehicle review** (`scripts/vehicle-review/`): the capture page
  (`review-entry.js`: the real game plus `window.__lab` parking, forced
  detail levels, fixed cameras, the neutral studio) and the framing in
  `frame.mjs`. Visual regression builds on both instead of a new page.
- **Glitch Lab** (`scripts/glitch-lab.mjs`): its held-world pattern (loop
  stopped, fixed steps, hour and weather set, quality governor off). Glitch
  Lab keeps its own targeted checks (title pacing, Low paint vs Normal, road
  pop); visual regression compares whole pictures with baselines.
- **Blender Lab and fleet sheets** (Pillow contact sheets): unchanged.
  `compare.mjs` takes any two folders of `<tier>/<scene>.png`, so those labs
  can use the same ImageMagick numbers later without a second tool.
- Nothing in the repository computed baseline differences before: the
  vehicle review and fleet sheets are for people to look at.

## Files
- `scripts/visual-regress/scenes.mjs` scenes, tiers, tolerances, changed-path
  rules (pure, node-tested).
- `entry.js` capture page (built into `build/visual-regress-dist` only, never
  the game bundle). `capture.mjs` takes the pictures.
- `magick.mjs` ImageMagick: AE pixel count with `-fuzz`, RMSE, changed-pixel
  mask, connected regions, mean colors, evidence sheets, pixel hashes.
- `judge.mjs` verdicts, finding names and the job summary (pure).
- `compare.mjs` the comparison CLI; `baseline.mjs` proposals and integrity;
  `policy.mjs` the review rule; `select.mjs` targeted scene selection.
- `imagemagick.json` the pinned ImageMagick version.
- `.github/workflows/visual-regress.yml`; tests `test/visual-regress.test.js`.

## Repeatability rules (learned on GitHub's 2-core runners)
- Wait for background loading to stop before the first picture, before
  every street scene's picture (High gives nearby traffic its full model
  after the steps) and after parking each vehicle: the scene's objects,
  geometries and materials unchanged for 4 polls a second apart (180 s at
  most, else the scene fails). The wait never draws: a number of draws that
  followed the loading time made paint and reflections differ. Worker-built traffic models and generated vehicle models
  arrive on their own time.
- Never capture a stand-in body: a vehicle whose generated model is not
  ready in 120 s fails its scene.
- The parked subject's pose (height, pitch, roll, suspension) is fixed
  before every draw: the camera is fitted to it.
- The sky reflection map (redrawn a slice a frame as the hour moves,
  `src/render/envslice.js`) is redrawn whole before every picture: how far
  the slices got depended on how many frames were drawn (car paint
  reflections differed by up to 20 in mean color between two captures).
- Passers-by are left out of the street scenes: two High captures on GitHub
  differed by one walking figure. The player's own character (on foot) and
  the driver (cockpit) stay, and traffic stays.
- Settle steps run their logic and camera, but only the last two draws reach
  the GPU, followed by gl.finish(): queued software-GL frames otherwise held
  the screenshot past 120 s.

## Scenes (19 per tier, Low, Normal and High)
Captured at 915x412, deviceScaleFactor 1, headless Chromium with SwiftShader,
`?autostart` with the tier saved in settings (no quality probe), CSS motion
off, loop stopped, the game clock fixed at 600 s, clear weather, a fixed
number of 1/60 s steps; the player car is held on the map's spawn spot.
- World at the start spot: `street-day` (14:00), `street-sunset` (19:12),
  `street-night` (22:00), `overhead-shadows` (10:30, Overhead camera),
  `cockpit`, `on-foot` (the player character), `hud-drive` (HUD and touch
  controls), `menu-pause` (pause hub).
- Vehicles (vehicle review framing): starter studio front, rear and side
  three-quarters, starter day front and night rear (lamps), sports and pickup
  studio, police at night with the light bar on.
- Detail levels: the starter car at the medium-distance camera drawn at the
  near, medium and distant levels (`starter-levels` group).

Each picture has a JSON beside it with **zones**: the vehicle body box and
each wheel (projected from the model), and every visible HUD or menu control
by name. Changed regions are named by the zone they fall in.

## Checks and findings
For each scene: `compare -metric AE -fuzz F%` (changed pixels), RMSE, a
changed-pixel mask, its connected regions (`-connected-components` after a
2 px closing), and mean colors. A finding names the kind:
- `paint`: a vehicle body zone's mean color moved more than `paint`.
- `wheels`: a large region in a wheel zone.
- `geometry`: a large region on the body; when the new pixels match the
  studio background it reads "missing geometry or transparency".
- `floating`: a change outside the vehicle's box in a vehicle scene (a part
  moved off the body).
- `levels`: neighboring detail levels (same camera) differ by more than
  `LEVEL_SHARE` of the vehicle zone or `LEVEL_PAINT` of mean color.
- `environment`, `interface`: large regions in world or HUD/menu scenes.
- `area`: the changed share of the picture passed `share`.

A scene **fails** past `share`, `region` (largest connected region, px) or
`paint`. Between half of `share` (or `paint`) and the limit it is
**ambiguous**: listed under "For Claude or Codex to interpret" without failing.
A scene with no baseline is **new** (listed, not failed).

The capture page opens with `?tileworker=off`: street tiles are filled on the
page, because what the tile worker has delivered by a given draw follows the
runner's speed. Worker tiles equal page tiles (`test/tilefill.test.js`).

## Tolerances (evidence)
Per area in `scenes.mjs` `TOLERANCE`. Measured on two captures of the same
build (`--self-baseline`, the determinism check), locally (SwiftShader,
Chromium of Playwright 1.63.0) on 2026-12-20: see the table below; CI runs the
same measurement on every change to the tool (`selftest`), so the numbers are
re-checked on GitHub's runners. Limits sit well above the measured noise and
well below the smallest canary defect.

| Measurement (Normal, local, 2026-12-20) | Result |
|---|---|
| Same build captured twice, all 19 scenes | 18 of 19 at 0 changed pixels; the 19th differed by a bay car that drew a different body (1.1 %), so vehicle scenes now hide bay and curb cars; rerun: 7 of 7 at 0 px |
| Same scenes as a 4-scene subset vs inside a full run | 2 to 92 % changed: subsets are not comparable, every run captures all scenes |
| Canary paint (garage-style repaint) | 9.5 to 14.6 % changed, paint finding |
| Canary wheels hidden | 2.9 to 5.0 % changed, regions up to 10,192 px in wheel zones, wheels finding |
| Canary body part missing | 10.1 to 18.2 % changed, "background shows through" geometry finding |
| Canary HUD control moved 36x24 px | 0.76 %, a 2,419 px region named "More controls", interface finding |
| Starter car detail levels (day-medium camera, 16 degrees) | near to medium 27.1 % of the zone, mean color 9; medium to distant 32.5 %, 14: ambiguous (limits 35 % and 16), escalated |

On GitHub (run 50668163032, ubuntu-24.04, 2 cores): every tier captured
twice gave 0 changed pixels on all 19 scenes (Low, Normal, High); a tier takes
96 s (Low), 238 s (Normal), 320 s (High); all four canaries failed with their
own finding. The starter car's detail levels: Low near to medium 52.7 % of the
zone (fails), Normal 33.2 % and color 13, High 32.5 % and 12 (ambiguous).

So the limits (0.1 to 0.4 % of the picture, 250 to 900 px regions, paint 10
to 14) sit above the measured repeat noise (0 px) and 2 to 100 times below
the smallest canary. A small HUD difference (about 970 px near the screen
center) appeared between some subset captures; CI's determinism step on all
three tiers is the check to watch for it.

Never raise a tolerance to get a pass. A change to `TOLERANCE` needs new
determinism and canary evidence in this section.

## When it runs
- Pull requests that touch rendering, UI, assets, the build or the tool run;
  files that can affect nothing visual (`PATH_RULES` in `scenes.mjs`) skip
  the capture entirely.
- Every run captures **every scene** of a tier, in order. The scenes share one
  page per tier and a picture depends on what was drawn before it (measured:
  a 4-scene subset differed from the same scenes in a full run by 2 to 92 %
  of the picture), so subset captures are refused for baselines.
- Targeted runs (a change limited to some areas) capture Low (the owner's
  phone) and Normal. The scenes the changed files can touch are "expected";
  a failure anywhere else is marked as a side effect.
- Release PRs (title "Palmjacked 0.x"), the `visual-full` label, changes to
  lighting, graphics tiers, `game.js`/`main.js` or assets, and manual runs
  capture all three tiers: the integration milestones.
- Changes to the tool itself also run `selftest`: a second full capture of
  the same build must match the first (determinism), and four canaries
  (paint and wheels on the starter car's day view, missing geometry in the
  studio, HUD shift; injected with `--defect`, clean
  and defective capture of the same scene subset) must each fail with their
  own finding kind.
- Each tier captures on its own runner in parallel (about 2 to 10 minutes); one
  compare job gathers them. A capture job that did not finish fails the
  summary.

## Reports and evidence
The job summary lists failed scenes (changed share, largest region, findings,
evidence file), the ambiguous ones for Claude or Codex, scenes without a
baseline, affected components, and the ImageMagick version. Failures are
also GitHub error annotations. Artifacts:
- `vr-evidence` (90 days): `report.json`, `summary.md` and JPEG sheets
  (baseline | current | difference map with regions boxed) for failed or
  ambiguous scenes only.
- `vr-capture-<tier>` (14 days): the PNG captures and zones, the input for a
  baseline proposal.
Full PNGs never go into the game tree.

## Baselines
On the `visual-baselines` branch (orphan, never merged into the game):
`<tier>/<scene>.png` plus `manifest.json`, where each picture records its
pixel hash, the review link, the reason, who proposed it, the commit,
version, Chromium and ImageMagick. `compare.mjs` fails the run if a picture
does not match its manifest entry, has no entry, or its entry has no review.

Replacing or seeding baselines:
1. Look at the run's evidence (and for a new look, its captures).
2. Run the workflow manually with `mode: propose`, `from_run` = that run id,
   `review` = link to the PR, issue or run where it was reviewed, `reason` =
   what changed on purpose, and optionally `scenes`/`tiers`.
3. It pushes `visual-baselines-proposal/<run id>`. A person opens a PR from it
   into `visual-baselines` and merges after review (the very first time,
   `visual-baselines` is created from the proposal branch).
Nothing ever writes to `visual-baselines` automatically, and a capture with a
canary defect is refused.

## Escalation
Only failures and ambiguous scenes go to Claude or Codex, from the job
summary and `report.json` `escalate`. Read the evidence sheet first; full
logs only if needed. A real defect is fixed in the code; an intended
improvement gets a reviewed proposal; noise is investigated (determinism),
never hidden by a higher tolerance.

## Local use
```
node scripts/visual-regress/capture.mjs --tiers normal --out build/vr/current
node scripts/visual-regress/compare.mjs --base <baseline dir> --current build/vr/current --out build/vr/report
```
Needs ImageMagick (`convert`/`compare` 6 or `magick` 7) and Playwright's
Chromium. A tier takes about 2 minutes on a 4-core machine.
