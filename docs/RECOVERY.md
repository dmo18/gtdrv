# Recovery plan (2026-11-30, after 0.14.4)

Owner verdict on 0.14.4: glitchy and boring. Cars on sidewalks and in
places they do not belong, roads that do not continue or are laned wrong,
police that do not pursue, a siren that clears nobody, pedestrians without
sense, Kaseya steps that cannot be climbed. About 58M of the 60M token cap
is spent. This file lists what went wrong on the coordinator's side and how
the remaining 2M is used. Nothing new starts outside this plan.

## What I got wrong

1. Tests measured the model, not the screen. `parked-audit` reported 0 cars
   off their surface while the owner still sees cars on sidewalks. The audit
   reads the same data that places the cars, so it cannot see a car that is
   legal in the data and wrong in the drawn street. The same blind spot hid
   the Kaseya stair (solid and "correct" by test, a wall in play) and let me
   report road numbers going down while the streets still read wrong.
2. Shipped unverified work. 0.14.4 went out with "Kaseya steps not walked"
   written in the release note. Respawn was never run on the real map.
   Walking, reload and respawn were never tried the way a player uses them.
3. Breadth before depth. Five regions, a sixth attempted (Mid-Beach, 0.5M
   tokens, unmergeable: 9 road tests fail), landmarks, while the core loop
   (police, siren, pedestrians, traffic sense) got almost no work this round.
   Police and siren logic was last touched around 0.11; nobody re-checked
   them after the roads were rebuilt under them in 0.14.0.
4. Road targets missed and still published. Width jumps 209 (target 150),
   short fake split legs 104 (target 60), 49 junctions over 800 m2, 4
   one-way dead ends inside regions and 25 at region edges, lane-divide
   jumps 22 and 13. The long-drive test still logs, per 375 km: stuck 5, off
   road 48, mesh faults 40, hits 21. I called that progress; a player calls
   it broken roads.
5. Status reports were greener than the game. Green marks meant "my checks
   pass", not "it plays right". Each release was announced as a win.
6. Decisions taken without asking: venue names were replaced by invented
   ones (reversed in 0.14.3), landmark shapes were invented (being replaced).
7. Reload did nothing for many versions because magazines never emptied;
   no test asked "does pressing the button change anything".
8. Token waste: build-time chasing for a CI speed test (three helper rounds,
   then moved to a separate job anyway), repeated 25 minute gates after
   small merges, helper rounds whose results had to be redone.
9. Performance loose ends: the 60 minute soak never finished on a current
   build; worst frame went from 33 ms to 50 ms in 0.14.4; the CI speed job
   is red.

## Rules from here

- A fix counts only when it is seen in the running game: a scripted play in
  headless Chromium on the real region, with a picture or a number taken
  from what is drawn and simulated, before and after.
- One problem at a time, in the owner's order. One helper at a time. No new
  regions, no new landmarks, no new features until the list below is done.
- Nothing ships with a "not verified" line. If it cannot be verified, it
  does not ship.
- Every release note says what is still wrong, first.
- After each step the owner gets the live build and one thing to check. The
  next step starts after the owner's reply, or on the next item if the
  owner said to keep going.

## Plan for the remaining 2M tokens

| # | Step | Proof before it ships | Budget |
|---|------|-----------------------|--------|
| 1 | Kaseya stair climbable; landmark collision pre-built (50 ms frame) | walker test climbs to the terrace and back; browser walk with picture; phone check worst frame | 0.25M (running) |
| 2 | Cars where they do not belong: curb, lot, traffic and police cars checked against the DRAWN sidewalk and building meshes in the browser, Beach and Downtown; fix the top causes | count of cars touching drawn sidewalk or building, before and after, target 0 on a 10 km drive in each | 0.35M |
| 3 | Police pursue: at each wanted level, cruisers reach the player and stay on them on the rebuilt roads | scripted 3 minute chase in Beach and Downtown: time to first contact, share of time a cruiser is within 60 m | 0.35M |
| 4 | Siren clears the way: traffic ahead pulls right and stops, pedestrians leave the lane | scripted drive with siren on through 20 cars: share that yield in time, before and after | 0.2M |
| 5 | Pedestrians with sense: wait at the curb, cross at corners, run from gunfire and from a car coming at them, never stand in the lane | scripted counts: peds in the roadway per minute, reaction to shots and to a charging car | 0.3M |
| 6 | Roads on the two home regions only (Beach, Downtown): streets that stop, lanes that do not line up, taken from the long-drive log and owner reports | long-drive faults on those two regions, before and after; pictures of the 10 worst spots | 0.35M |
| - | Gates, reviews, reserve | | 0.2M |

Parked until the owner says otherwise: Mid-Beach (Fontainebleau, Eden
Roc), further landmark shapes, the other three regions' road polish, the
CI speed job, Play Store work.

## Decision asked of the owner

Focus the remaining budget on two regions (Miami Beach and Downtown) and
label North, West and South "preview" on the map picker until they reach
the same standard. Recommended: yes. Spreading 2M tokens over five regions
is how the quality got thin.
