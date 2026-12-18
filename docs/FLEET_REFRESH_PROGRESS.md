# Fleet refresh and Coral Motors: overnight progress (branch south-beach/fleet)

Short state file so work survives a context reset. Newest first.

- Trials run 49710927239 (6bf12b9): craft job passed (13/13 designs). Craft Lab code is unchanged since the
  rollback 87ccf16, so these are the same designs D rejected (heli without tail boom, boxy dinghy, bike without
  panels, thin prop wings, flat jet-ski stern). Decision: keep every current boat, aircraft and bike model.
- Cars job: refresh candidates for 12 production specs (scripts/fleet-refresh.mjs). Chassis comes from the design
  family, so specs whose size differs from that chassis cannot keep their dimensions: nightheron (4.6 m on the
  5.1 m sedan chassis), crewcab (5.9 m on the 5.3 m pickup chassis), midsize (4.9 m vs 5.1 m). Not comparable.
- Added: gameplay.mjs compares refresh-<spec> with the production <spec>; vehicle-lab/compare-sheet.py makes
  current-vs-proposed sheets; showroom-shots.mjs + showroom-sheet.py cover every Coral Motors car; workflow
  fleet-compare.yml runs both on push (set FLEET_RUN / FLEET_IDS for compare).
- Local showroom check 915x412: 16 of 16 cars, tiles and big pictures drawn, no stale preview, delivered car same
  spec and paint, 0 page errors. Contact sheet looked at: right model and paint for each car.
- 04:12 UTC: cars job passed, 12 of 12 candidates pass QA (muscle 2/3 variants). Compare queued for the 9 same-chassis
  candidates (compact, sedan, sports, muscle, pickup, police, sunchaser, tidewinder, suv) from run 49710927239.
  Showroom job on 06c6ac3 (run 49711937327) passed at 915x412 and 640x360.
- 04:40 UTC: compare run 49716257411 failed: promote.mjs dropped the first id when --approved was absent (argv index ap+1 = 0). Fixed; rerun.
- 05:30 UTC: compare run 49720038604: 54 of 108 candidate shots (all at 13h) drew the procedural stand-in before the model loaded; some production shots too. gameplay.mjs now waits for the car's own model before shooting. Rerun.
- 05:58 UTC: rerun 49726520133 failed (screenshot timeout in CI; candidates still procedural locally). Root cause: lab parks with the game loop stopped, so a mesh keeps the body it was created with; now re-parks until its own model draws. Local check: compact and police both sides generated, 0 problems.
- 06:02 UTC: both sides now drawn in the candidate's paint. Early local look: refresh-compact reads as a raised crossover and refresh-sedan as a two-door fastback, so both lose the production identity (retain).
- 06:32 UTC: run 49730624931 hit a 30 s screenshot timeout in CI after the re-park loop. Now waits on a no-draw readiness check (labEntry) then parks once; screenshot timeout 90 s. Local 16 shots 0 problems.
- 07:25 UTC: compare passed (run 49735392615). Verdicts and report in docs/FLEET_REFRESH_REPORT.md. Nothing promoted; refresh-sports flagged for D.
