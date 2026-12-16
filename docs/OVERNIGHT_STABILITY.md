# Overnight stability progress (Assignment 1, south-beach/launch)

Short log to survive context resets. Newest last.

- Start 9b579ab. Run 49710423907: roads ok, first-drive ok, profile + traffic running.
- Added scripts/play-lab/heap-retainers.mjs: attributes bytes new between the two
  snapshots to their shortest retaining path from window (DevTools-style).
- 49710423907 roads: success (clearance test 0 fail; road-audit informational). first-drive: success.
- 49710423907 traffic seeds 1 and 2: both CANCELLED by the 45 min job timeout (seed 1 finished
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
