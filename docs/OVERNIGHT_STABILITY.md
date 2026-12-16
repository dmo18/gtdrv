# Overnight stability progress (Assignment 1, south-beach/launch)

Short log to survive context resets. Newest last.

- Start 9b579ab. Run 49710423907: roads ok, first-drive ok, profile + traffic running.
- Added scripts/play-lab/heap-retainers.mjs: attributes bytes new between the two
  snapshots to their shortest retaining path from window (DevTools-style).
- 49710423907 roads: success (clearance test 0 fail; road-audit informational). first-drive: success.
- 49710423907 traffic seeds 1 and 2: both CANCELED by the 45 min job timeout (seed 1 finished
  its 10 km at 44:36, seed 2 at 60/67 samples). Workflow: traffic timeout -> 75 min, added
  `suites` dispatch input to rerun only affected jobs, added retainer step.
- Seed 1 findings (would fail the audit, 5 cars): sidewalk|other solstice (4953,-118) + suv
  (4943,-66); sidewalk police (4333,-1625) + muscle (4344,-1618) (crash pile?); median midsize
  (4796,-2031). Overlaps 8, curb 7. DESIGN_SB target: sidewalk/median/overlap 0 over 10 km.
- 49710423907 profile: success, 3057 sim s, 0 errors, no LAB_STALL, vehicles 38-59.
  usedSize after GC: 82.5 MB @313 s -> 86.8 @607 -> 101.4 peak @2713 -> 98.0 @3009
  (+18.8% final, +22.9% peak vs 313 s). Snapshot shallow 600->3000: +4.35%.
- Retainers (600->3000, 35.8 MB new): meshbuilder scratch `pools` 11.3 MB (array buffers,
  capped at 24 MB by design, not in usedSize); vehiclemats `envUsers` Set 6.5 MB / 213k objects
  = damaged cars' own paints + fade twins + shell paints never released (own Standard 108->226,
  own Physical 32->146, fade twins 602->1065). heroCache 0.9 MB (per spec, bounded); city lazy
  caches 1.7 MB and cityMesh tiles 2.9 MB (bounded by map / streaming).
- ROOT CAUSE: game.removeVehicle nulled v.mesh before emitting vehicleRemoved (since 0.51.2,
  a2c1e7a), so effects' releaseVehicleMesh never ran. Fix: removeVehicle releases via
  kinds.car.releaseMesh before dropping the mesh; garages repaint releases the old mesh too.
  Test: vehicle-continuity "a damaged car gives back its own paint...".
- Rerun 49721743733 (cb52a2b): soak +21.4% final usedSize (100.2 MB @3009 vs 82.5 @313), 0 errors,
  no stall. Own paints now released (own materials 1->2, 75->78 vs 32->146, 108->226 before).
  NET growth by path 600->3000 (/tmp net diff, snapshot bytes 13.4 MB): lot dress cache 7.0 MB
  (lots.js, capped DRESS_CACHE_MAX 4096 lots), meshbuilder scratch pools 6.2 MB (capped 24 MB,
  external, not in usedSize), fade twins of shared paints 3.8 MB (envUsers: up to 7 twins + shell
  per paint key; keys are finite spec colors, 45->70 keys), lot collision shapes 3.6 MB (capped
  LOT_KEEP_SHAPES 24000). All bounded; still filling at 3000 s, so the 313 s baseline metric
  stays above 10%. Added debug.caches() + LAB_CACHES log line to prove where they plateau.
- Traffic rerun (75 min ok): seed 1 fails 4 (sidewalk: solstice+suv 'other' at Ocean Dr
  (4953,-117)/(4943,-66) again, police (4197,-2237); median police (4803,-1640)); seed 2 fails 2
  (sidewalk lot crewcab (3970,647), police (3902,-225)). The solstice/suv spot repeats in both
  seeds: a fixed placement, not traffic; not the showroom (South Beach has none).
- Profile-only run 49734395496 (c8b88d7): +18.8% final (98.6 MB @3009 vs 83.0 @313), 0 errors,
  no stall. LAB_CACHES: vehicle materials 651 -> 971 (+5 in the last 300 s), dressed lots 2791 ->
  3402 (+3 last 300 s, cap 4096), kept lot shapes oscillate under ~22k (cap 24k), scratch <= 24 MB.
  (`lotCells` is a fill counter, not a live count.) Heap 1202 s -> 3009 s: +5.4%, slope ~1 MB per
  15 min at the end. Target (10% vs 313 s) NOT met; see report.

## Morning report (Assignment 1)

Branch south-beach/launch: 9b579ab -> cb52a2b (fix) -> a61817e (doc) -> c8b88d7 (soak cache log)
plus this report commit. Not merged, no tag, no version change.

Runs: 49710423907 (baseline), 49721743733 (fix, all suites), 49734395496 (profile only).

| | Before (9b579ab) | After (cb52a2b) | After (c8b88d7) |
|---|---|---|---|
| usedSize after GC, 313 s -> 3009 s | +18.8% (peak +22.9%) | +21.4% | +18.8% |
| own paint materials 600 -> 3000 s | +232 | +4 | n/a |
| errors / LAB_STALL | 0 / none | 0 / none | 0 / none |

Implemented and tested: removeVehicle releases a damaged car's own paint, fade twins and shell
paint (leak since 0.51.2); garage repaint releases the old mesh; regression test; heap-retainers.mjs
in the workflow; traffic timeout 75 min; `suites` dispatch input; LAB_CACHES soak log.
Unit checks: Check and publish 49730470644 success.

Outstanding:
1. Heap target. The rest of the growth is bounded caches warming: lot dressing cache (cap 4096
   lots), lot collision shapes (cap 24k), fade twins of shared paints (89 colors max), scratch pool
   (24 MB, external). They are near their caps at 3000 s, so the measured number is mostly the
   313 s baseline being taken before warm-up. A slow ~1 MB / 15 min creep remains unattributed
   (city lazy layers such as edge lines and onDrawn `kept`, each < 1.5 MB net). Options for the
   owner, not done here because they change the measure or trade CPU: (a) a 2 h soak to show the
   plateau, (b) lower DRESS_CACHE_MAX / LOT_KEEP_SHAPES on Low graphics and measure re-dress cost.
2. Traffic audit fails on both seeds (4 and 2 cars on sidewalks or medians; target 0). A solstice
   and an SUV at Ocean Drive (4953,-117)/(4943,-66) repeat in all three seed runs: a fixed
   placement classed 'other', not traffic. The rest are police cars pushed up during chases.
3. 200-pinned-car freeze: not reproduced in three 3057 s soaks (vehicles 38-61) since #125
   releases soak-spawned cars; root cause of the original freeze not established.
4. Physical phone: heap on a real low-end Android device (issue #121) still needed.
