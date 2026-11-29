# Long drive glitch detector

Owner request: "Your phone test needs to test long drives, where the car
and roads glitch." Two passes, one unit test.

## How to run

- `npm run longdrive`: all five Miami regions, a sedan 60 km and a box
  truck 15 km each, then the mesh pass (the drawn ground under the wheels).
  About 9 minutes here. Writes the ranked text summary to the terminal and
  `docs/longdrive.json` (summary, worst 10 places per type, the first 15
  glitches of each type and region).
- `node scripts/longdrive.mjs --region miami-south --km 20 --specs sedan`
  for one region; `--until <step>` stops a run at that step and prints the
  car (a glitch's `seed`, `spec` and `step` reproduce it exactly: same
  seed, same drive).
- `node scripts/longdrive-browser.mjs` (about an hour here, software GL):
  the real game in headless Chromium at 915x412, Downtown, 10 simulated
  minutes on the same way, frame spikes, errors, screenshots.
- `node --test test/longdrive.test.js`: 2 km on the Beach, zero stuck,
  zero jumps, zero pops, zero wedges (about 2 s).

## What the node pass does

The traffic driver (`src/systems/traffic.js`, the same pure pursuit and
lane paths traffic uses) drives, its turns taken from a plan of GPS legs
(`src/core/route.js` createRouter) between distant road points, the least
driven edges first, ramps, bridges, motorways and divided roads weighted
up. Fixed 1/60 s steps, the game's vehicle physics, collision world (lots,
props, walls) and ground; seeded createRng only. Each step checks:

| type | rule |
|---|---|
| stuck | under 1 m/s for over 2 s while the driver wants over 2 m/s and nothing is ahead; also circling (under 150 m and 5 edges in 2 min: a trap) |
| jump | moved more than speed x dt + 0.12 m in a step |
| pop | road ground, a wheel's ground or the body changing over 0.15 m in a step on a road; road below 0 or at sea level; body under the ground; airborne |
| wedge | over 40 % of the speed lost in a step with no solid within 3 m |
| hit | a contact with a solid (logged with its tag and place) |
| offroad | the center off the road surface (ground.js surfaceAt) for over 1 s |
| spin | heading jump over 0.12 rad a step, yaw over 2 rad/s or slip over 45 deg with no contact |
| wrongway | on the tapered strip of a one-way the other way (streetAt picks the edge, `curbsAt` gives the curbs), not on junction asphalt (`onJunction`), not on an inner road |
| curb | a wheel's ground up at curb height while the car is on its lane on a road |
| mesh | the drawn upward face under a wheel sample (every 20 m, the tiles built as the game does) over 0.08 m from groundAt, or none |

Each glitch says `blame`: `road` when the car is on its lane (the road
geometry or how it is read), `drive` when the driver is off its lane,
`physics` otherwise.

## Results (seed 1, 2026-11-29, after the fixes below)

| region | km (sedan + truck) | edges driven | stuck | jump | pop | wedge | hit | offroad | spin | wrongway | curb | mesh | road / drive |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Beach | 60 + 15 | 23 % | 8 | 0 | 0 | 0 | 8 | 31 | 0 | 22 | 77 | 63 | 170 / 39 |
| Downtown | 60 + 15 | 18 % | 3 | 0 | 0 | 0 | 14 | 11 | 0 | 31 | 25 | 47 | 123 / 8 |
| North | 60 + 15 | 20 % | 7 | 0 | 0 | 0 | 5 | 8 | 0 | 19 | 25 | 0 | 47 / 17 |
| West | 60 + 15 | 25 % | 3 | 0 | 0 | 0 | 11 | 13 | 0 | 15 | 22 | 10 | 50 / 24 |
| South | 60 + 15 | 25 % | 1 | 0 | 0 | 0 | 19 | 20 | 0 | 38 | 39 | 13 | 108 / 22 |

No teleport, height pop, invisible wall or spin from the vehicle physics in
375 km. Before the steering fixes the same drives (40 km) logged 155 `drive`
glitches and South circled one trap for over an hour of simulated time.

## Q3: lanes follow the strip, honest wrongway (2026-11-29)

1. `lanePoint` in `src/systems/traffic.js` now adds `stripShift` (the
   shift both curbs of a tapered strip end share, junctions.js) to the
   edge offset `eoff`, so traffic, police and crew drivers (all drive
   through it) sit where the lane paint does at a pair half's end.
   Static audit (every non-inner edge, every lane, every 2 m, wheel lines
   at +/-0.9 m against the drawn curbs, m of lane): outside the curbs
   Beach 310 -> 0, Downtown 410 -> 0, North 128 -> 0, West 74 -> 0, South
   226 -> 0; lane on a non-road surface (ground.js surfaceAt) 88/6/22/4/30
   -> 0/12/0/0/0 (Downtown: Atlantic Way edge 965, edges 1062 and 2050,
   where ground.js reads sidewalk under the shifted strip).
2. The wrongway detector skips points on junction asphalt, on inner
   roads, and outside the edge's tapered curbs (streetAt reads the
   untapered strip). Q2's counts (old detector, old lanes, 60 + 15 km)
   were Beach 35, Downtown 14, North 7, West 12, South 26 (94). With the
   new detector on the same lanes: 9/0/3/1/5 (18), so 76 were not
   wrongway; the new lanes take it to 4/0/0/1/0 (5), which are
   overlapping carriageways (Terminal Island, Alton Road, West Flagler Street).

Long drive, seed 1, sedan 60 km + truck 15 km, mesh pass not rerun.
stuck/hit/offroad/wrongway/curb, before (Q2 lanes, new detector) ->
after (shifted lanes):

| region | before | after |
|---|---|---|
| Beach | 4/4/19/9/10 | 9/8/28/4/13 |
| Downtown | 0/1/2/0/8 | 0/1/3/0/14 |
| North | 5/2/8/3/21 | 5/2/8/0/21 |
| West | 2/15/11/1/5 | 3/15/11/1/10 |
| South | 3/7/10/5/8 | 3/7/10/0/6 |

20 km sedan, seeds 1 to 3 (single-run noise is large: a changed lane
changes every later route, and the car then visits other places):
wrongway 8/8/3/1/10 (Q2 detector and lanes) -> 1/0/0/1/0 (new both), curb 2/0/2/2/2 -> 0/2/2/0/1,
stuck, hit and offroad equal at seed 1. Read the table as places, not
counts:

- Beach stuck/offroad rise is one place: the North Bay Road one-way sink
  (edges 1027 and 1033 into node 889, item 3 below). The new lanes drove
  further (coverage 18 -> 24 %) and visited it 7 times instead of 3, with
  the same causes at the same coordinates. No new place.
- Curb rises (Downtown, West, Beach) are new places where ground.js reads
  sidewalk under the shifted strip: Atlantic Way end (743, 469), (760,
  477) and (797, 515) Downtown, NW North River Drive (-4286, -782) West.
  The lanes are inside the drawn curbs there (static audit: 0 m), the
  ground disagrees (ground.js, for its owner: surfaceAt at a pair half's
  shifted end where the other half's sidewalk band overlaps).
- West: one new prop in the lane, NW North River Drive (-4285.9, -781.9),
  a prop placed against the unshifted curb (streetscape.js).
- Unchanged by this package: test/route.test.js "the GPS keeps out of the
  other event gates" fails with and without it (route.js, Q1). Police and
  crew drive through traffic.js and follow the shifted lanes; the GPS
  route line (`core/route.js` `lp`), police spawn points and crew spawn
  points still use citygen's `lanePoint` without `eoff`/`stripShift` (up
  to 2.5 m aside at a shifted end, 6 m at the largest): route.js and
  police.js should import a shifted lane point (not in this package).

## Fixed (src/systems/traffic.js)

1. Pure pursuit aimed from the car's center settled 0.7 to 1.4 m inside
   every 6 to 10 m turn (a flat test circle: -1.3 m at R 6, -0.05 m aimed
   from the rear axle), so traffic ran over the inside curbs of corners.
   Through a turn whose inside curbs bind (right turns, lefts from a
   one-way) the aim now moves to the rear axle with a shorter look-ahead,
   ramped over 4 m. Lanes, U-turns, pulling over and steering round keep
   the center aim (the rear aim there swung noses into parked cars and
   made opposing left turners meet: traffic and yield tests). Mean error
   in those turns 1.12 -> 0.49 m (left), 0.93 -> 0.40 m (right).
2. Turn radius capped by the inside corner (`insideCap`: the circle
   tangent to both lane lines keeps half the car and 0.3 m inside both
   curbs, parking lanes not counted). A left from the left lane of a
   one-way onto a one-way used LEFT_R (11 m) and ran 3 m over the corner
   (SE 1st Street onto Biscayne Boulevard, Downtown, -716, 714).
3. Bends of a straight-on path (ramps, curving roads) are driven no
   faster than 3 m/s2 of lateral acceleration allows; at lane speed cars
   ran 1 m wide onto the curbs of links. Lane error at speed: max 2.3 ->
   0.3 m.
4. `deadEndAhead`: a crop end reached over a one-way counts as a dead end
   (weight 0): no legal way back. Cars drove into the cut ends of the
   Rickenbacker Causeway (South) and Julia Tuttle Causeway (North) and
   turned on the one-way the wrong way, over the median, for good.
5. A planned route hook for drivers (`dr.plan`, `dr.planI`): unused by
   traffic, the long drive's legs.

## For the road helpers (do not fix here; files under src/world)

Each with region, place, edges, the failing step (seed 1) and a cause
hypothesis. `node scripts/longdrive.mjs --region <r> --specs <spec> --until <step>`
shows the car there.

1. Missing bridge deck, Downtown: edge 764 (unnamed bridge, unclassified,
   two-way, 339 m, nodes 612 (96.5, 239.1) to 530 (-209.9, 93.6)): from
   about (-152, 118) to (-208, 92), the last 60 m before node 530, nothing
   is drawn but the sea plane (y -0.5) while groundAt is 0 and surfaceAt
   road. The car drives on drawn water. Sedan step 16246 to 16536. The
   deck is drawn at the edge's middle (-56.7, 166.3). Hypothesis: the
   strip's west end trimmed by a junction polygon that is not drawn
   (citymesh.js realEdgeJob / junctions.js trim) or owned by a tile that
   does not draw it.
2. Missing causeway deck, Beach: MacArthur Causeway edges 87 (bridge, a
   93 (3731.2, 647.8) to b 95 (3784.5, 633.0)) and 88 (95 to 96 (3820.8,
   627.9)): no drawn ground from about (3755, 636) to (3805, 627), and
   surfaceAt says land at (3772.8, 632.5) on the lane (offroad x5).
   Sedan step 19634 to 19806, again 40778. Hypothesis: the deck strip of
   a one-way bridge pair (pair 82 / 81) is dropped near node 95 (degree
   2, a bend) where the pair's merged surface or the shore cut takes it.
3. One-way sink, Beach: North Bay Road edges 1027 (890 (4214.9, -3801.2)
   to 889 (4209.5, -3851.0)) and 1033 both run one-way INTO node 889; no
   legal way out. The car circles (stuck x8 at (4211.4, -3792.7), step
   198711 to 255600) and the lane runs over land at (4209.6, -3796.3) and
   (4214.7, -3854.7). Hypothesis: one of the two has its oneway direction
   reversed (miami.js way direction or pairmerge).
4. One-way crop traps: Julia Tuttle Causeway eastbound, North (edges 1391,
   1378, 1377, 1379, 1380, 1381 one-way to the crop end node 1075 (1500.0,
   -3390.9); its pair 1389 not joined at the end), and the Rickenbacker
   Causeway outbound, South (edge 1302, node 1010 (421.5, 3832.1) to the
   crop end 1012 (440.9, 3851.0), pair 1311). A legal driver has no way
   back; traffic now avoids them (fix 4) but the player, police and the
   GPS (route.js returns a partial route) still end up there. Hypothesis:
   the region crop cuts a divided road's halves without the U-turn link
   (miami.js crop, roadEnds).
5. Prop in the lane, Downtown: Port Boulevard edge 1103 (one-way,
   unclassified): a prop at (-794.1, -12.4) stands in the lane; hits x11,
   stuck (truck step 18650), curb and offroad at (-791.6, -12.4) to
   (-798.0, -14.4) with the car 0.0 to 0.4 m off its lane. Hypothesis: a
   street prop placed on the sidewalk of the neighboring edge 858 where
   the two strips overlap (streetscape.js / propsolid.js placement against
   junctions.js curbs).
6. Prop in the lane, South: South Dixie Highway link edge 55 (trunk_link,
   one-way): prop at (-3966.8, 3700.4); hits x16 (sedan step 63120, truck
   19553), curb and offroad at (-3964.5..-3970.3, 3700..3702) on the lane.
   Same hypothesis.
7. Prop or lot solid at a corner the lane passes 1 m from: Biscayne
   Boulevard at SE 1st Street, Downtown, prop (-714.7, 711.3), truck step
   2464; NW 17th Avenue link edge 1314, West, prop (-4302.8, -465.8),
   stuck step 87479; SE 25th Road, South, props (-2385.2, 3129.3) and
   (-2337.5, 3178.3); lot solid (-3433, 3144.8) on secondary_link 583,
   South. The junction corner is drawn tighter than the lanes turn (SE
   1st Street's parking lane ends in a square land notch to z 715.9).
8. Overlapping one-way carriageways (wrongway, the car on its lane inside
   the strip of the other direction's edge): Alton Road 1288 in 1290
   (3899.8, -715.3) and MacArthur Causeway 383 in 34 (2827.7, 861.0), 1 in
   2 (3036.1, 903.1), Beach; Biscayne Boulevard 2117 in 2120 (-911.0,
   -774.2) and Port Boulevard 662 in 860 (-759.1, -3.3), Downtown; NW 12th
   Avenue 492 in 496 (-3557.1, -2782.9), North; NW 17th Avenue 1311 in
   1309 (-4293.8, -405.2) and NW 12th Avenue 625 in 623 (-3488.8, -36.6),
   West; SE 25th Road 977 in 975 (-2349.0, 3170.2), SW 3rd Avenue 553 in
   549 (-3424.7, 3189.2), South. Hypothesis: pair offsets (pairmerge.js,
   roadprofile.js pairDivided) leave the two halves' strips overlapping by
   more than the lane's offset.
9. Lanes at the curb (curb, car on its lane): Alton Road 1095 / 1073 /
   1096 (3992.4, -1783.6), (3907.2, -1688.4), (4108.2, -1921.8), Beach
   (x5 to x6 each); MacArthur Causeway link 2091 (642.1, -297.4) and Port
   Boulevard 957 (a 3.9 m one-way ramp) (-622.1, 2.9), Downtown; Julia
   Tuttle 1381 (680.5, -3407.2) x15, North; Brickell Avenue link 752
   (-2443.3, 3284.1), South. Hypothesis: a neighboring edge's sidewalk
   (or a narrow ramp's) drawn over the lane (ground.js sidewalk bands vs
   the strip width).
10. Drawn ground 0.15 m over the physics road (a sidewalk slab drawn where
    groundAt is road): Port Boulevard 1103 (-793.8, -14.3), Downtown; NW
    12th Avenue 1321 (-3484.7, -168.1) x3, West; SW 3rd Avenue 586 / 48
    (-3949.5, 3617.9), South. And the other way (physics sidewalk, drawn
    0.18 m lower): edges 1092 (-2993.9, -470.6), 1159 (-3345.9, -1163.8),
    West. Hypothesis: citymesh.js sidewalk bands and ground.js surfaceAt
    disagree at strip ends and gaps.

## Browser pass (Downtown, 10 simulated minutes, 2026-11-29)

`node scripts/longdrive-browser.mjs`: 600 s simulated, 6.3 km on the node
pass's way, afternoon into night on the game clock, a draw every 20 steps
(the software GL draws about one frame a second here under load), each
step and draw timed, systems wrapped as scripts/perf.mjs does.

- JS errors: none (page, console, game error log). Jumps and height pops
  of the player's car: none. One autopilot recovery (stuck behind traffic
  at (-923.5, -1062.5), 451 s).
- Mean step 1.09 ms, mean draw JS 10.6 ms (GL 8.6 ms). Frames over 33 ms:
  174 of 36000, over 50 ms: 102. The worst are single steps with most of
  the time outside any system (a GC pause or the shared machine: load 12
  to 15 here): 631 ms in police.fixedUpdate at (221.3, 293.5) t 178 s,
  455 ms at (-1003.1, 730.1) t 16 s, 386 ms at (-1238.6, -1184.4) t 494
  s, 261 ms in traffic.fixedUpdate at (127.4, 254.0) t 220 s. Draw spikes
  of 230 to 300 ms are tile streaming (outside the systems) at (-1236,
  -1080), (-1238, -1158), (87, 209). The police and traffic steps are
  worth a profile on the phone (scripts/perf-phonecheck.mjs) before
  blaming them: one sample each.
- Screenshots (docs/preview/longdrive-*.png, 640 px): t060, t180, t300,
  t360, t480, t600 and two spike frames. Seen:
  - spike-04 (-767.3, 718.8), t 40 s: past the first block the street
    tiles are not built yet; the far copy shows flat green land and gray
    roads with no buildings, curbs or props, at the moment of a 158 ms
    streaming frame (popping in as the car drives on).
  - t600 (-1090.8, -926.6): a bright white glow floating over the
    junction ahead in daylight (probably tire smoke or a headlight glare
    sprite of the car ahead; worth a look).
  - t480: the green hexagon objective marker over the street at night
    (intended).
  - spike-03: a street event gate (cyan arch) over the lane (intended).
  - No z-fighting, missing road or floating props seen in these frames.
