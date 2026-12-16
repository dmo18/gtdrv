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
