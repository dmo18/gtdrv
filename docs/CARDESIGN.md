# Car design note (redesign of the fleet car bodies, 2026-12-07)

Owner, third time: "Your cars look like something Homer Simpson drew as a
kid": flat, clunky, boxy, childish. Wanted: smooth, recognizable American
cars, trucks, basic, luxury and sport. Two earlier passes (fender
blisters, 50+ sections; sculpted sides, wider stance, round tires) changed
details and left the proportions alone. This note sets the proportions
first, from measured US vehicles of each class (generic references, no
makes or models), and says what the generator must do to reach them.

## 1. What was wrong (from the design sheets `seen-design-after-*.png`)

- Noses: the plan view was one superellipse over the whole half length, so
  the body started to narrow at the front axle and ended in a point; the
  hood then dropped 15 to 20 cm over its last 20 cm and the nose leaned
  back 15 cm. Result: a low pointed beak (a 1990s import), not the tall,
  wide, blunt face of an American car.
- Lamps and grilles: small separate blobs and a slatted box, not one
  wide graphic across the face.
- Arches: an 8-segment arch with a rolled lip offset 1.6 cm off the
  surface; where the blister was steep the lip stood as a jagged dark
  ring. The blister itself ended in a shading step.
- Sports car: glass 0.5 m tall over a 0.72 m belt and a flat high nose:
  a tall coupe. A mid-engine car is a wedge: low nose, the belt rising
  to the rear, a short low canopy far forward, a long engine deck.
- SUV: a slab with a 0.65 m tall glass band; pickups: a car nose on a
  tall body; the beds read as part of the cab.
- Rear (the chase camera sees it most): narrow and tall, lamps as blobs.

## 2. Hard constraints in `src/render/carbody.js` and the tests

- Spec size is physics: `length`, `width`, `height`, `wheelBase`,
  `wheelRadius` never change. Wheels stand at x = plus or minus
  wheelBase / 2, so the overhangs are equal unless the drawn body is
  shortened at one end (`span`), and the drawn shell must stay within
  0.15 m of the box on every side (`seen b1b`: boxOut and boxShort at most
  0.15; wheelErr at most 0.02, `wheelLayout`).
- The roof is the box height (gh.roof = 1, minus the crown), mirrors,
  signs, rails and light bars stand outside the shell like on a real car.
- Driver eye: `spec.eye` must equal `eyePoint(spec)` (seat station from
  the roof stations, height from `gs.roof` minus `eyeDrop`) within 2 cm,
  sit over the glass base plus 0.15 and under the roof minus 0.1, left of
  center, and 0.15 m clear of the shell in first person. Eye pins may be
  re-measured (owner approved); each change is listed in STATUS.
- Budgets (`vehiclemesh.js` FLEET_NEAR_FIT 5990, adaptive trim kept):
  near 5500 to 5990 triangles with body, glass and contact shadow, lamps
  and four wheels (a wheel is about 280: about 1120 for four); L1 1000 to
  1400 and no more than its 0.17.0 count (`L1_BEFORE`); L2 220 to 300.
  Trucks and buses 1.5 times. Low tier draws the same kit with fewer parts.
- No new shader programs: every part uses the existing classes
  (PAINT, TRIM, CHROME, GLASS, CABIN, LIVERY, ALLOY, RUBBER, GLOW, PLATE,
  SHADOW) and the four meshes (body, glass, lamps, wheels).
- Test shape rules (never weakened): fender swell over 3.5 cm with a
  blister over 7 cm under the shoulder; hood crown over 6 cm (not the open
  car or the mid-engine car); no shoulder step over 12 cm in 10 cm; 50 or
  more near sections, 5 or more under each arch, 7 or more at L1 with feet
  on the sill; neighbor turn under 14 degrees at L0 (30 at L1, 50 at L2);
  windshield run over rise above 0.9; hood never rising toward the nose
  and falling 6 cm or more over its last 0.4 m; hood at least 1.25 m (the
  hatch 1.1, the mid-engine car 0.9); tumblehome over 6 cm; trunk over
  0.75 m on the sedans and the convertible; crew cab bed over 1.5 m,
  regular cab under 1.7 m with a bed over 1.9 m; SUV and van tailgates
  upright; the sports car lowest, then sedan, van, trucks; every class a
  distinct outline at 50 m.

## 3. Proportions per class (meters; car frame, x ahead, y up)

Columns: WB wheelbase, OHf / OHr overhangs, belt (shoulder at the door
middle), roof, hood (length from the nose to the windshield base), nose
(hood leading edge height), cowl (windshield base height), WS windshield
rake from vertical, RW rear glass from vertical, TH tumblehome of the side
glass from vertical, track (tire centers), clear (sill height between the
wheels), wr wheel radius. Spec values are fixed; the rest are targets.

| class | WB | OHf / OHr | belt | roof | hood | nose | cowl | WS | RW | TH | track | clear | wr |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| compact (5-door hatch) | 2.70 | 0.85 / 0.93 | 0.95 | 1.43 | 1.10 | 0.80 | 0.93 | 60 | 30 then 12 | 14 | 1.53 | 0.16 | 0.32 |
| midsize sedan | 2.83 | 0.97 / 1.07 | 0.97 | 1.45 | 1.42 | 0.84 | 0.96 | 61 | 63 | 15 | 1.62 | 0.16 | 0.345 |
| taxi (full-size cab) | 2.95 | 0.98 / 1.08 | 0.99 | 1.47 | 1.62 | 0.88 | 0.98 | 58 | 55 | 12 | 1.62 | 0.17 | 0.35 |
| pickup (regular cab, long bed) | 3.12 | 1.05 / 1.09 | 1.28 | 1.85 | 1.55 | 1.22 | 1.30 | 50 | 3 | 8 | 1.74 | 0.40 | 0.42 |
| crew cab pickup | 3.68 | 1.07 / 1.11 | 1.32 | 1.95 | 1.75 | 1.27 | 1.34 | 52 | 3 | 8 | 1.76 | 0.42 | 0.41 |
| cargo van | 3.30 | 1.30 / 1.33 | 1.15 | 2.10 | 1.20 | 1.02 | 1.18 | 52 | 2 | 4 | 1.79 | 0.25 | 0.38 |
| full-size sedan | 2.95 | 0.98 / 1.08 | 0.99 | 1.47 | 1.62 | 0.88 | 0.98 | 58 | 55 | 12 | 1.62 | 0.17 | 0.35 |
| full-size SUV | 3.07 | 1.02 / 1.14 | 1.29 | 1.92 | 1.50 | 1.20 | 1.30 | 54 | 8 | 9 | 1.75 | 0.36 | 0.41 |
| convertible | 2.85 | 0.98 / 1.08 | 0.93 | 1.30 (frame) | 1.60 | 0.80 | 0.92 | 62 | open | 10 | 1.65 | 0.16 | 0.35 |
| muscle coupe | 2.72 | 1.02 / 1.04 | 0.96 to 1.00 at the hips | 1.38 | 1.85 | 0.86 | 0.94 | 62 | 70 | 18 | 1.64 | 0.14 | 0.36 |
| mid-engine sports | 2.72 | 0.90 / 0.92 | 0.74 front door to 0.94 at the tail | 1.23 | 1.05 | 0.56 | 0.76 | 68 | 74 | 25 | 1.65 | 0.11 | 0.34 |
| police (full-size sedan) | 2.95 | 0.98 / 1.08 | 0.99 | 1.46 | 1.62 | 0.88 | 0.98 | 58 | 55 | 12 | 1.67 | 0.17 | 0.34 |

Reference figures behind the table (typical current US vehicles of the
class, rounded): a compact hatch is about 4.4 to 4.6 m long, 1.45 m tall,
hood edge at 0.78 to 0.82 m; a midsize sedan 4.9 m, 1.44 m, belt about
0.97 m, side glass 0.40 m tall; a full-size sedan 5.1 to 5.3 m, 1.47 m,
hood edge 0.85 to 0.9 m, trunk deck 1.02 m; a full-size pickup hood edge
1.2 to 1.3 m with a near vertical grille 0.6 m tall, bed rail at the
cab's belt, a 2 to 4 cm gap between cab and bed; a full-size SUV hood
edge 1.2 m, glass 0.5 m tall over a 1.28 m belt, a near upright liftgate;
a cargo van 2.0 to 2.1 m tall with a short sloping nose; a muscle coupe
1.38 m tall with a 1.8 m hood and a 0.35 m glass band; a mid-engine
sports car 1.2 m tall, hood edge 0.55 m, windshield base over the front
wheels' rear edge, cabin centered over the middle of the wheelbase or
ahead of it, engine deck 0.95 m at the tail.

## 4. Silhouette intent

- compact: short blunt nose, tall glass, the roof carried to a steep
  hatch with a spoiler; rear lamps up the hatch corners.
- midsize: the archetypal American family sedan: flat-ish hood with a
  blunt face, a wide grille between wide swept lamps, a fast rear glass
  to a short high deck; belt rising gently to the rear.
- taxi: the full-size formal sedan in cab yellow with the roof sign and
  a check band: square, upright, long trunk.
- pickup: a tall flat hood and a near vertical face (big grille, square
  lamps), a short regular cab, a separate long bed with its own rail caps
  and a tailgate (handle, panel line, tall lamps), chrome bumpers.
- crew cab: the same face, four doors, a shorter bed, running boards.
- van: a tall box with a short sloping nose, a sliding door line on the
  curb side, rear double doors with windows, dark bumpers.
- sedan: long and formal: a long flat hood, an upright rear glass, a
  long flat trunk, chrome round the glass, a wide chrome grille.
- SUV: a tall wagon: tall flat hood, upright face with a big grille,
  three side windows to a thick D pillar, a long flat roof with rails,
  dark arch flares, running boards, near upright liftgate.
- convertible: long and low, the top down: windshield frame, open cabin
  with four seats in leather, a flat deck.
- muscle: long hood with a power bulge, short deck, fastback, upright
  dark face with round lamps, wide hips with a kick-up over the rear
  wheels.
- sports: a low wedge: low narrow-looking nose with slim lamps, a
  canopy far forward under a very raked windshield, the belt rising to
  the rear, a long engine deck with louvers, wide hips, side intakes, a
  short high tail with a lip.
- police: the full-size sedan in black and white with a push bar, a
  spotlight, steel wheels and the light bar.

## 5. Section-loft plan (what the generator does)

- Plan view: a flat-sided outline with rounded corners, from per-class
  control points (meters from the tip against width share), so the body
  keeps its full width to within 0.3 to 0.5 m of each end and the face is
  wide and blunt (an American face), or narrow and pointed for the sports
  car. The tips' stations are placed by width share so the corners get
  the stations.
- Side profile: three curves (deck center line, shoulder, sill) per class
  in fractions of the height, written from the table above; the nose and
  tail lean (round over) is small on the American faces (2 to 6 cm) and
  larger on the sports car.
- Section: rocker tucked under in dark trim, the lower door rounding out
  to the widest point under a crisp character line, the upper door
  leaning in to the shoulder (tumblehome), the shoulder rounding into
  a crowned deck; the fenders swell over the wheels as long low blisters.
- Arches: round (10 segments at L0), the body's own edge with a thin
  flange and a dark liner inside; no lip ring standing off the surface.
- Greenhouse: windshield, roof and rear glass lofted from the four
  stations of the table (cowl, roof front, roof rear, rear glass base),
  side glass in black frames with B and C pillars, chrome or black
  surrounds per class.
- Shading: smooth normals averaged over the shared grid (crease limit
  only at real folds: shut lines, the bed, the glass edges); more stations
  where the curvature is (nose, tail, arches), fewer along the doors.
- Details per class: grille shape (wide chrome bar, tall truck grille,
  dark mesh, slim intake), head and tail lamp graphics, mirrors on a
  foot, door handles and shut lines, bumpers with a dark lower valance,
  exhaust tips, the rear plate, roof sign, rails, light bar, bed and
  tailgate.
- Budgets: the near loft about 2300 triangles, greenhouse and cabin about
  700, fascia and details about 700, glass and shadow about 550, lamps
  about 300, wheels about 1100 (adaptive trim as before).
