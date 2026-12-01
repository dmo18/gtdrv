# South Beach streets: map tags against the build (A1, 2026-12-01)

Measured on the `south-beach` build (node, `createMiamiCity` on
`src/world/data/south-beach.json`) and judged in the game pictures
`docs/preview/seen-a1-*.png` (`npm run seen -- a1 --map=south-beach --only=pics`).
"map" is what the OpenStreetMap tags say inside the crop; "built" is the cross
section the road code draws (lanes each way, center turn lane, parking side,
curb-to-curb width, limit). The data has no parking tags: parking is the road
code's rule. Road audits: `node scripts/road-audit.mjs south-beach`,
`node scripts/street-align.mjs south-beach`.

## Verdict, worst first (what a Miami local would see)

1. **Washington Avenue** (map: two one-way carriageways, 2 lanes each, left turn
   bays `left||` at most cross streets, 35 mph). Built: one 4-lane road 13.8 m,
   no median, no turn bays, no parking. The real avenue has a planted median with
   left-turn bays and parallel parking. The pair is merged into one road by
   `world/pairmerge.js` (not an A1 file). Not fixed.
2. **Collins Avenue** (map: 2 lanes 5th to Lincoln Road, f2/b1 or f1/b2 at
   junctions, 4 lanes north of Lincoln). Built: 1+1 with a center turn lane for
   1.4 km, 2+2 for 0.7 km, no parking anywhere. Lanes follow the tags; the
   missing curb parking south of Lincoln Road is wrong. Not fixed.
3. **5th Street at Ocean Drive** (x 4814, z 591): Ocean Drive southbound joins
   5th Street 26 m west of the node where Ocean Drive south and 5th Street east
   meet; the turning path from 5th Street east onto the westbound carriageway runs
   over the corner sidewalk and into a lot prop (the 10 km drive's only stuck,
   off-road and hit faults). Not fixed.
4. **17th Street** (map: 4 lanes, 2+2 with turn lanes). Built: 1+1 with a center
   turn lane, no parking (picture: reads as a country road). Not fixed.
5. Junction audit (test/junctions.test.js metrics): paint inside junctions 0,
   bad strip ends 0, slivers 0, lane steps 0, 2 overlap samples at (4811, -1172).
6. **Ocean Drive** (map: one-way southbound, 1 lane, 20 mph, 5th to 15th):
   built as tagged, parking both sides, Lummus Park on the left. Reads right. The
   one-way means the reference trip runs 15th to 5th.
7. **5th Street** (map: divided, 3 lanes each way, 35 mph): built divided 3+3
   with a median 7 to 11 m. Reads right.
8. Numbered streets 6th to 16th, Meridian, Euclid, Pennsylvania, Drexel: built
   1+1 (9.6 m) with parking on one curb, or one-way 1 lane with parking both
   sides where tagged one-way (6th, 7th, 8th east of Washington). Plausible;
   real ones park on both curbs.
9. **Lincoln Road** and **Española Way**: pedestrian malls, built as paved
   pedestrian ways (`ped`), not driven. Right.
10. Service alleys (Collins Court, Lincoln Lane North and South): not built.

## Per street (map tags; built section; signal and stop-sign nodes)

| Street | Map | Built | Signals / stops |
|---|---|---|---|
| Collins Avenue | primary 2 to 5 lanes, 30 mph (tertiary 25 south of 5th) | 1+1 +turn 10.5 m (1.4 km), 2+2 13.8 m (0.7 km), no parking | 15 / 1 |
| Washington Avenue | secondary one-way pairs, 2 lanes, turn bays, 35 mph | 2+2 13.8 m, no median, no parking | 16 / 0 |
| Ocean Drive | one-way 1 lane 20 mph; two-way 2 lanes south of 5th and north of 14th | one-way 1 8.7 m parking both sides; 1+1 12 m | 3 / 5 |
| 5th Street | primary one-way pairs 3 or 4 lanes, turn lanes, 35 mph | divided 3+3, median 7 to 11 m | 9 / 0 |
| 17th Street | tertiary 4 lanes (2+2, some 3+2), 30 mph | 1+1 +turn 10.5 m, no parking | 6 / 1 |
| Meridian Avenue | living street / residential 2 lanes, 25 mph | 1+1 9.6 m, parking one curb | 10 / 5 |
| Euclid Avenue | residential 2 lanes, 30 mph | 1+1 9.6 m, parking one curb | 4 / 9 |
| Pennsylvania Avenue | living street 2 lanes, 20 to 30 mph | 1+1 9.6 m, parking one curb | 3 / 9 |
| Drexel Avenue | residential 2 lanes 15 mph; one-way 25 | 1+1 or one-way 1 with parking | 3 / 1 |
| Lincoln Road | pedestrian mall; one-way 1 to 2 lanes at the ends | pedestrian way 7.2 m | 5 / 1 |
| Española Way | one-way 1 lane; pedestrian | pedestrian way | 2 / 1 |
| 6th to 16th Street | residential 2 lanes, 25 to 30 mph; 6th, 7th, 8th one-way in part | 1+1 9.6 m parking one curb; one-way 1 8.7 m parking both | 2 to 6 / 0 to 5 each |
| James Avenue, 14th Place, Meridian Court | residential 2 lanes | 1+1 9.6 m parking one curb | 1 / 0 to 1 |
| Convention Center Drive | tertiary f1/b2, 30 mph | 1+1 +turn | 1 / 0 |
| Collins Court, Lincoln Lane N and S | service alleys, one-way | not built | 0 / 0 |

Limits: every slice edge carries one (core/realfeel.js `limitMph`: the tag,
else Ocean Drive 20, Collins and Washington 30, 5th Street 35, causeways 45,
service, alleys and pedestrian 15, other classes 25 or 30).
