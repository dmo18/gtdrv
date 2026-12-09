# Burn-in

Written by `node scripts/burnin.mjs --summary` from `docs/seen/burnin/*.json`. Headless Chromium with software WebGL on a 4 core machine: the JavaScript times compare between profiles and between runs, the GPU does not (a phone draws far faster than software GL, so no frame rate of a phone is claimed here). Every profile plays the same seeded game in fixed 1/60 s steps; see the head of `scripts/burnin.mjs` for what is driven and what fails a run.

## The short pass

| profile | screen | tier | time, weather | game min | JS ms per frame p50 / p95 / p99 / worst | frames a second the JS allows (p95) | steps over 12 ms | worst step ms | draw calls max | triangles max | programs max | heap MB per game hour | errors | wedged s | camera jumps | glitches | UI outside | save and reload | result |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| s24u-normal-day-clear | 986x443 at 2.44 | Normal | 13:00, clear | 10.0 | 1.50 / 4.25 / 8.00 / 30.8 | 235 | 23 | 18.8 | 197 | 275111 | 58 | 318.1 | 0 | 0.7 | 0 | 0 | 0 | ok | pass, 2 notes |
| s24u-high-night-rain | 986x443 at 2.44 | High | 23:00, rain | 10.5 | 1.25 / 5.75 / 10.25 / 44.2 | 174 | 62 | 43.2 | 204 | 274212 | 58 | 193.0 | 0 | 0.8 | 0 | 0 | 0 | ok | pass, 1 notes |
| s24u-low-day-rain | 986x443 at 2.44 | Low | 13:00, rain | 10.2 | 1.25 / 4.75 / 8.75 / 30.5 | 211 | 27 | 27.1 | 156 | 127471 | 46 | 195.0 | 0 | 1.0 | 0 | 0 | 0 | ok | pass, 2 notes |
| p780-normal-night-clear | 780x360 at 1 | Normal | 23:00, clear | 10.5 | 1.25 / 5.75 / 10.50 / 83.7 | 174 | 80 | 30.4 | 208 | 266578 | 58 | 60.1 | 0 | 0.7 | 0 | 0 | 0 | ok | pass, 1 notes |
| p780-low-night-rain | 780x360 at 3 | Low | 23:00, rain | 10.2 | 1.00 / 4.00 / 7.25 / 50.2 | 250 | 16 | 48.9 | 140 | 124268 | 46 | 10.7 | 0 | 1.0 | 0 | 0 | 0 | ok | pass |
| p915-high-day-clear | 915x412 at 1 | High | 13:00, clear | 10.2 | 1.50 / 5.50 / 9.75 / 66.8 | 182 | 48 | 49.8 | 217 | 293370 | 58 | 136.8 | 0 | 0.7 | 0 | 0 | 0 | ok | pass, 2 notes |
| p915-normal-day-rain | 915x412 at 2.625 | Normal | 13:00, rain | 10.3 | 1.25 / 4.50 / 8.25 / 51.3 | 222 | 16 | 49.3 | 192 | 273924 | 58 | 151.0 | 0 | 0.7 | 0 | 0 | 0 | ok | pass, 1 notes |
| p1080-high-night-clear | 1080x480 at 1 | High | 23:00, clear | 10.3 | 1.25 / 8.00 / 13.75 / 48.3 | 125 | 117 | 44.5 | 211 | 281866 | 58 | 182.1 | 0 | 0.9 | 0 | 0 | 0 | ok | pass, 1 notes |
| p640-low-day-clear | 640x360 at 1 | Low | 13:00, clear | 10.4 | 1.25 / 5.00 / 8.75 / 87.7 | 200 | 24 | 84.9 | 144 | 134124 | 46 | 119.0 | 0 | 0.8 | 0 | 0 | 0 | ok | pass, 1 notes |
| p690-normal-night-rain | 690x280 at 1 | Normal | 23:00, rain | 10.3 | 1.25 / 5.25 / 9.25 / 61.3 | 190 | 35 | 33.5 | 193 | 264048 | 58 | 259.3 | 0 | 0.9 | 0 | 0 | 0 | ok | pass, 1 notes |
| tablet-high-day-rain | 1280x800 at 1 | High | 13:00, rain | 10.6 | 1.50 / 5.50 / 9.25 / 72.1 | 182 | 24 | 70.9 | 206 | 290273 | 58 | 241.1 | 0 | 0.8 | 0 | 0 | 0 | ok | pass, 1 notes |
| tablet-normal-night-clear | 1280x800 at 1 | Normal | 23:00, clear | 10.3 | 1.25 / 4.75 / 8.25 / 43.0 | 211 | 18 | 35.6 | 190 | 263865 | 58 | 155.1 | 0 | 0.9 | 0 | 0 | 0 | ok | pass, 2 notes |
| desktop-high-day-clear | 1920x1080 at 1 | High | 13:00, clear | 10.2 | 1.50 / 5.25 / 9.00 / 69.5 | 190 | 20 | 63.3 | 206 | 294928 | 58 | 141.7 | 0 | 1.0 | 0 | 0 | 0 | ok | pass, 1 notes |
| desktop-low-night-rain | 1920x1080 at 1 | Low | 23:00, rain | 10.3 | 1.00 / 4.25 / 7.25 / 71.5 | 235 | 14 | 69.6 | 137 | 130776 | 46 | -31.5 | 0 | 0.9 | 0 | 0 | 0 | ok | pass |
| portrait-normal-day-clear | 412x915 at 1 | Normal | 13:00, clear | 10.4 | 1.50 / 7.75 / 13.00 / 48.0 | 129 | 88 | 39.4 | 199 | 276505 | 58 | 255.0 | 0 | 0.7 | 0 | 0 | 0 | ok | pass, 1 notes |

## The long soaks

| profile | screen | tier | time, weather | game min | JS ms per frame p50 / p95 / p99 / worst | frames a second the JS allows (p95) | steps over 12 ms | worst step ms | draw calls max | triangles max | programs max | heap MB per game hour | errors | wedged s | camera jumps | glitches | UI outside | save and reload | result |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| soak-s24u-normal-live | 986x443 at 2.44 | Normal | live, live | 120.3 | 1.25 / 3.75 / 7.25 / 100.4 | 267 | 90 | 91.1 | 216 | 277859 | 58 | 19.0 | 0 | 1.2 | 0 | 0 | 0 | ok | FAIL (1) |
| soak-s24u-normal-live | 986x443 at 2.44 | Normal | live, live | 120.1 | 1.25 / 3.50 / 5.75 / 159.4 | 286 | 44 | 40.6 | 208 | 277859 | 58 | 27.5 | 0 | 3.6 | 7 | 1 | 0 | ok | FAIL (5) |
| soak-p780-low-live | 780x360 at 3 | Low | live, live | 120.1 | 1.00 / 2.75 / 5.50 / 56.7 | 364 | 77 | 49.1 | 155 | 136205 | 46 | 10.7 | 0 | 1.0 | 3 | 0 | 0 | ok | FAIL (2) |
| soak-p780-low-live | 780x360 at 3 | Low | live, live | 40.0 | 1.00 / 2.75 / 5.25 / 41.6 | 364 | 10 | 22.6 | 155 | 132773 | 46 | 59.3 | 0 | 1.1 | 0 | 0 | 0 | ok | FAIL (1) |
| soak-p780-low-live | 780x360 at 3 | Low | live, live | 35.1 | 1.00 / 2.75 / 5.50 / 46.4 | 364 | 17 | 25.1 | 152 | 133069 | 46 | 45.1 | 0 | 0.9 | 0 | 0 | 0 | ok | FAIL (1) |
| soak-p780-low-live | 780x360 at 3 | Low | live, live | 120.0 | 1.00 / 2.75 / 5.25 / 119.3 | 364 | 27 | 45.6 | 158 | 137361 | 46 | 27.3 | 3 | 1.1 | 7 | 0 | 0 | ok | FAIL (5) |
| soak-desktop-high-live | 1920x1080 at 1 | High | live, live | 60.2 | 1.25 / 6.00 / 10.50 / 96.6 | 167 | 363 | 88.5 | 209 | 309507 | 58 | 36.6 | 0 | 1.0 | 1 | 0 | 0 | ok | FAIL (2) |
| soak-desktop-high-live | 1920x1080 at 1 | High | live, live | 60.0 | 1.25 / 3.75 / 6.75 / 53.2 | 267 | 33 | 50.2 | 223 | 306943 | 58 | 15.4 | 0 | 1.0 | 2 | 0 | 0 | ok | FAIL (2) |
| soak-tablet-normal-night-rain | 1280x800 at 1 | Normal | 23:00, rain | 90.4 | 1.25 / 3.00 / 5.50 / 48.4 | 333 | 36 | 43.5 | 190 | 267858 | 58 | 10.0 | 3 | 4.2 | 2 | 2 | 0 | ok | FAIL (5) |

## What failed, and notes

- `s24u-normal-day-clear.json`
  - note: heap grew at 318.1 MB per game hour over a short run (limit 20 applies from 30 minutes)
  - note: 1 cars appeared in view inside 60 m
- `s24u-high-night-rain.json`
  - note: heap grew at 193 MB per game hour over a short run (limit 20 applies from 30 minutes)
- `s24u-low-day-rain.json`
  - note: heap grew at 195 MB per game hour over a short run (limit 20 applies from 30 minutes)
  - note: 1 cars appeared in view inside 60 m
- `p780-normal-night-clear.json`
  - note: heap grew at 60.1 MB per game hour over a short run (limit 20 applies from 30 minutes)
- `p915-high-day-clear.json`
  - note: heap grew at 136.8 MB per game hour over a short run (limit 20 applies from 30 minutes)
  - note: 1 cars appeared in view inside 60 m
- `p915-normal-day-rain.json`
  - note: heap grew at 151 MB per game hour over a short run (limit 20 applies from 30 minutes)
- `p1080-high-night-clear.json`
  - note: heap grew at 182.1 MB per game hour over a short run (limit 20 applies from 30 minutes)
- `p640-low-day-clear.json`
  - note: heap grew at 119 MB per game hour over a short run (limit 20 applies from 30 minutes)
- `p690-normal-night-rain.json`
  - note: heap grew at 259.3 MB per game hour over a short run (limit 20 applies from 30 minutes)
- `tablet-high-day-rain.json`
  - note: heap grew at 241.1 MB per game hour over a short run (limit 20 applies from 30 minutes)
- `tablet-normal-night-clear.json`
  - note: heap grew at 155.1 MB per game hour over a short run (limit 20 applies from 30 minutes)
  - note: 1 long frames in which the camera's eased pull-in covered over 1 ft
- `desktop-high-day-clear.json`
  - note: heap grew at 141.7 MB per game hour over a short run (limit 20 applies from 30 minutes)
- `portrait-normal-day-clear.json`
  - note: heap grew at 255 MB per game hour over a short run (limit 20 applies from 30 minutes)
- `soak-s24u-normal-live-final.json`
  - FAIL: 1 frames over 100 ms of JavaScript outside loads (worst 100.4)
  - note: 3 steps where the car moved further than its speed
  - note: 0.397 % of the picture changed in patches with a 2 cm camera move (z-fighting)
  - note: 1 car jumps in the flight recorder
- `soak-s24u-normal-live.json`
  - FAIL: heap grows 27.5 MB per game hour (limit 20)
  - FAIL: 7 camera jumps over 1 ft (worst 3.12 m)
  - FAIL: car wedged 3.63 s with the gas held (limit 2)
  - FAIL: 1 frames over 100 ms of JavaScript outside loads (worst 159.4)
  - FAIL: 1 glitches (a car in the air or under the ground, a bad number, inside a building)
  - note: 1 long frames in which the camera's eased pull-in covered over 1 ft
  - note: 1 steps where the car moved further than its speed
- `soak-p780-low-live-final.json`
  - FAIL: 2 camera jumps over 1 ft (worst 1.44 m)
  - FAIL: 1 camera jumps in the flight recorder
  - note: 5 steps where the car moved further than its speed
  - note: 0.098 % of the picture changed in patches with a 2 cm camera move (z-fighting)
- `soak-p780-low-live-fix.json`
  - FAIL: heap grows 59.3 MB per game hour (limit 20)
  - note: 1 long frames in which the camera's eased pull-in covered over 1 ft
  - note: 0.701 % of the picture changed in patches with a 2 cm camera move (z-fighting)
- `soak-p780-low-live-heap.json`
  - FAIL: heap grows 45.1 MB per game hour (limit 20)
- `soak-p780-low-live.json`
  - FAIL: 3 errors caught by the game's own log
  - FAIL: heap grows 27.3 MB per game hour (limit 20)
  - FAIL: 6 camera jumps over 1 ft (worst 2.06 m)
  - FAIL: 1 camera jumps in the flight recorder
  - FAIL: 1 frames over 100 ms of JavaScript outside loads (worst 119.3)
  - note: 3 long frames in which the camera's eased pull-in covered over 1 ft
  - note: 1 steps where the car moved further than its speed
  - note: 1 traffic cars stood still for a minute
  - note: story: 2 of 3 missions finished
- `soak-desktop-high-live-final.json`
  - FAIL: heap grows 36.6 MB per game hour (limit 20)
  - FAIL: 1 camera jumps over 1 ft (worst 0.5 m)
  - note: 2 long frames in which the camera's eased pull-in covered over 1 ft
  - note: 11 steps where the car moved further than its speed
- `soak-desktop-high-live.json`
  - FAIL: 1 camera jumps over 1 ft (worst 1.13 m)
  - FAIL: 1 camera jumps in the flight recorder
  - note: 1 legs the driver could not play
- `soak-tablet-normal-night-rain.json`
  - FAIL: 3 errors caught by the game's own log
  - FAIL: 1 camera jumps over 1 ft (worst 0.35 m)
  - FAIL: 1 camera jumps in the flight recorder
  - FAIL: car wedged 4.2 s with the gas held (limit 2)
  - FAIL: 2 glitches (a car in the air or under the ground, a bad number, inside a building)
  - note: 5 long frames in which the camera's eased pull-in covered over 1 ft
  - note: 1 steps where the car moved further than its speed
  - note: 0.326 % of the picture changed in patches with a 2 cm camera move (z-fighting)
  - note: 1 legs the driver could not play
  - note: 2 car jumps in the flight recorder

<!-- findings -->
## Findings (2026-12-08)

Rows named `-final` are the soaks on the build with the fixes below (without the last two camera fixes, which came from them). The rows without a label are the first soaks, as found. `-fix` and `-heap` are 40 and 35 minute check runs.

### Still open

- Steps where the car moves 0.3 to 1.0 m further than its speed, at 1 to 6 m/s, 3 to 11 per soak, in clusters at one place (map 4841, 477; 4864, -241; 4810, 494; 4795, 493). No solid stands there and no car is within 5 m; a node replay of the car's own step in the static world does not do it, and a slow car against a parked car does not do it in node either. Cause not found. The harness now records whether the car's own step or what comes after moved it and what stood around it (`ownStepM`, `afterOwnM`, `around`), but the run that would have read it was stopped for the release.
- One 0.5 m camera jump at map 4795, 493 at standstill (desktop, final), right after such a step.
- The last two camera fixes (travel lead, cut out of a shop) are proven in node on the soak's own trail and spots, not in a browser soak.
- The tablet 90 minute soak on the final build was stopped half way for the release: no final tablet row.
- Heap: 10 to 37 MB per game hour in the final soaks (limit 20; desktop High fails it). The heap sites run shows what holds it: the lots' lazy collision shapes (`addLotSolids` under the street tile job), a cache that fills as the map is visited and is never emptied. All of South Beach is about 100 MB (242,000 shapes for 4,338 lots, measured in node). It is bounded, not a leak, but it is why a long session grows. The limit was not changed.
- Long frames that look like machine stalls, not the game: 100.4 ms (final s24u, a 91 ms step in which the slowest system took 8 ms; unit tests ran on the machine that minute), earlier 159 ms (street tile slice 'net'), 119 ms ('audio' in a draw). First use of the combat HUD cost a 48 ms draw, the first map open 30 to 60 ms.
- Uploads to the GPU after the staged tile reveal: no frame over 1 MB in the probe (before: 22 over 1 MB, worst 3.3 MB), but about 0.5 MB in a fifth of the frames is not attributed. Whether this was the owner's 250 ms frame only a phone can show.
- "Drawn car off its physics" up to 0.7 m for under half a second on the Ocean Drive Kicker (a note, not looked into).
- On Low the story bot did not finish A3 in one of the first soaks (it could not lose the police); it did in the final one.
- Nothing here ran on a phone: software GL, so no phone frame rate is claimed.

### Fixed in game code (each with a node test)

- Shop panel threw `reading 'el'` after a story outfit was won (`src/ui/shop.js`, `test/shop.test.js`).
- Chase camera: swing back after reversing beside a building; backing up toward a wall (zoomStep lead); carried sideways onto a corner while backing up at 20 mph, 1.1 to 1.44 m in three soaks (travel lead, `LEAD` in `src/core/camfollow.js`); the cut out of a shop used the room's walls, 0.59 m on foot (`snap(target, collision)`). `test/camzoom.test.js`.
- Street tiles: first draw staged a few meshes a frame, also for a tile built again (`REVEAL` in `src/render/realcity.js`, `test/reveal.test.js`).
- A parked helicopter or plane was not solid to cars, and a car beside one was thrown up to 5 m when it got a pilot (`collideGrounded`, `test/parkedair.test.js`).
- A car falling off the Ocean Drive Kicker onto the bench beside it was put 1.4 m aside and lost four fifths of its speed; a prop that gives way now does so in the air too (`src/systems/stunts.js`, `test/flightland.test.js`).
- Shop figures and staged scene figures kept their bone texture forever (`releasePersonMesh`, `test/interiormesh.test.js`).
- Earlier in this work: no parked car in a ramp's landing run; A3's sports car stands at the club before the mission.

### Not defects

- "Car under the ground" and "wedged" at map 5362, -2407 to -2470: the car was in the canal (harness fixed).
- "The door did not take ENTER": a wanted level keeps a shop's door shut by design (harness fixed).
- "Picture changed with a 2 cm camera move" up to 0.7 %: staged tiles and fading cars between the two pictures; the probe now waits for a still picture. No z-fighting was found.
