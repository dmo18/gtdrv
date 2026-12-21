# TripoSR Kestrel lab (2026-12-21, concluded)

Bounded zero-cost experiment asked by D: can the open-source TripoSR model
give Kestrel (sports spec) a better starting body than production and the
rejected cage candidate? Lab only. Nothing registered, promoted, merged or
published; no version change.

**Result: no. Production Kestrel stays.** Both TripoSR candidates are
clearly worse than production and than the rejected cage. Do not regenerate
unchanged (CLAUDE.md promotion rule; D's "wow" bar).

## How it runs (zero cost)
- `.github/workflows/triposr-lab.yml` on free standard `ubuntu-24.04` runners
  (public repository, 4 CPUs, 16 GB). No GPU, hosted model service, API key,
  account or credential. Concurrency one per branch, superseded runs cancelled,
  45 minute job limit.
- `tsr_run.py`: pinned upstream source with two recorded substitutions:
  `rembg` stubbed (the input carries its own alpha, so no background model is
  downloaded) and `torchmcubes` (git C++ build) replaced by scikit-image CPU
  marching cubes. DINO encoder config read at a pinned revision.
- `concept.py`: input image. `candidate.py`: Blender repair into the kit
  export format. `levels.mjs`: same-camera Low level test (visual regression
  method). `sheet.py`: sheets and `SUMMARY.md`.
- Reuses PR 256's kit (`scripts/blender-kit`, base `0a3a2e7`): `cage.py`
  (`CAGE_DESIGN=kestrel`), `pack.mjs`, `trial.mjs`, `studio-dump.mjs`,
  `studio.py`, `perf-table.mjs`. None of them changed.

## Pins, licenses and provenance
| Item | Pin | License |
|---|---|---|
| TripoSR source | VAST-AI-Research/TripoSR `107cefdc244c39106fa830359024f6a2f1c78871` (tarball sha256 `bcb41455...9034ec`) | MIT, Tripo AI & Stability AI |
| Weights | huggingface.co/stabilityai/TripoSR rev `5b521936b01fbe1890f6f9baed0254ab6351c04a`, `model.ckpt` sha256 `429e2c6b...d970ee` (verified each run) | MIT (model card); not gated |
| Encoder config | facebook/dino-vitb16 rev `f205d5d8...`, `config.json` only, no weights | Apache-2.0 |
| Python packages | `requirements.txt`, every package exact, `--no-deps`, `pip check` clean; torch 2.1.2+cpu | permissive (BSD/MIT/Apache) |
| Training data of the weights | Objaverse (allenai/objaverse): dataset ODC-By 1.0; objects CC-BY, CC-BY-SA, CC-BY-NC, CC-BY-NC-SA, CC0 | **Open question**: MIT covers code and weights, not whether outputs may resemble training objects. Unresolved; moot because nothing is promoted. |
| Input image | Render of the production Kestrel (`src/render/models/kestrel.gen.js`, built by `scripts/blender/kestrel.py`, original, project-owned, no badges) | Project-owned |

The only original Kestrel design in the repository is the production model,
so the input was its render: this tested **geometry feasibility**, not new
styling.

## Phase 1: feasibility (run 50854840419, repeated in 50860748343)
| Measure | Value |
|---|---|
| Install (pinned pip, bpy, npm, ImageMagick) | 56 s |
| Weights fetch (cold) | 6 s, 1.68 GB |
| Model load / inference / mesh at 128 / at 256 | 2.8 s / 14.8 s / 5.2 s / 31 to 44 s |
| Whole TripoSR step | 56 s wall per image |
| Peak resident memory | 3.65 GB of 16 GB |
| Raw mesh at 256 | 43,456 vertices, 86,912 faces, 1.8 MB PLY, watertight |
| Disk | 61 GB to 65 GB used of 145 GB |
| Errors | none in inference; two workflow fixes (checksum was the xet hash, not the LFS sha256; apt index stale) |

Deterministic: run 2 reproduced run 1's mesh extents exactly.

## Phase 2: two candidates (run 50860748343)
- A: input at 18 degrees elevation; B: 6 degrees. Same repair for both:
  principal-axis alignment (found camera at -51 and -41 degrees azimuth for
  -38 and -32 rendered), fit to 4.55 x 1.93 x 1.23 m, mirror of the seen side,
  about 340,000 voxel-remesh triangles, volume-preserving smoothing, decimation,
  materials from vertex colors, arch cut at the real axles (EXACT solver,
  checked), production wheel and lamps reused, cabin block, AO.
- First pass (run 50855677053) failed two ways: the late boolean left the
  baked wheels on A and erased B's body; byte colors were read linear. Fixed
  once (arches on the clean voxel surface with a checked solver fallback, sRGB).

## Phase 3: evidence (run 50860748343, artifact `triposr-sheet-50860748343`)
Project files `triposr-lab/`: `sheet-game.jpg` (production | cage | A | B:
front 3/4, side, rear 3/4, chase, night, Low near, medium, far; same paint
0xd9803a, cameras, hours, settings), `sheet-studio.jpg` (neutral grey
surface), `sheet-levels.jpg`, `SUMMARY.md`, `raw-phase1.jpg`.

| | Production | Rejected cage | TripoSR A | TripoSR B |
|---|---|---|---|---|
| Near assembled triangles (target < 32,000) | 41,886 | 35,774 | 38,808 | 38,808 |
| Draws / materials at near | 5 / 3 | 5 / 3 | 5 / 3 | 5 / 3 |
| Packed bytes | 494,884 | 395,178 | 417,016 | 416,268 |
| Glass triangles | 1,916 | 1,984 | 302 | 266 |
| Production lamps to new surface | - | - | median 4.8 cm, max 10.9 cm | median 5.6 cm, max 10.7 cm |
| Low near to medium, same camera (limit 35 %, 16) | 27.0 %, 7 | 22.6 %, 6 | 31.8 %, 8 | 30.8 %, 7 |
| Low medium to distant | 44.2 %, 20 FAIL | 42.2 %, 17 FAIL | 37.1 %, 18 FAIL | 39.0 %, 18 FAIL |
| Build time on the runner | - | 24 s | 78 s | 77 s |

Loaded models were forced and recorded (`levels.json`, `drawn`): `sports`,
levels near, medium, distant, source `generated-lod` in every column.

Visual verdict (Claude, not an approval):
- Surface: lumpy, melted clay; no crisp character lines, shut lines or intakes.
- Glass: the windshield and side glass are gone (TripoSR colors the glass a
  muddy grey that cannot be separated from shadowed paint).
- Wheels: TripoSR's baked tyres sit off the real axles and outside the arch
  cut, so dark tyre blobs remain beside the real wheels.
- Lamps: production lamp parts float or sink 5 to 11 cm from the new surface.
- Hidden side and rear: guessed by the model; the mirror hides the side but
  the rear is soft and shapeless.
Production > rejected cage > TripoSR B > TripoSR A.

Level metric: production Kestrel measured 27.0 % near to medium in this
controlled test, not the 39 % reported earlier; the camera differs from the
visual regression tool's starter scene, so the two numbers are not
comparable. Medium to distant exceeds 35 % for every column, production
included, at this camera: a finding for the levels owner, not a TripoSR result.

Not verified: phone frame time, load time and memory (Android Play Lab),
collision fit, showroom and garage views, damage. Not worth running for a
rejected candidate.

## Why stop here
TripoSR's triplane resolution and single-view guess cap the surface well
below the production model: smoothing removes noise but also every crease,
and repair would mean re-modelling the car by hand. Two approaches were
tried (raw arches; corrected arches and colors); a third would not change
the surface quality, which is the deciding defect.
