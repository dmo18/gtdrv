# Playtest: the first 15 minutes (2026-12-07)

A critic's pass over the cold open, A1 to A3, free roam, a police chase
and the way to the shop, played in headless Chromium at phone landscape
size (780 x 360, touch) by `scripts/playtest.mjs`. The script taps the
real buttons where a finger would (Play, the steering question, GAS,
EXIT, FIRE, the minimap) and drives with a bot where a thumb would steer.
It takes a picture every few seconds and writes every toast and stage
change to `dist/playtest/timeline.json`.

How to run it again: `npm run build`, then
`node scripts/playtest.mjs --only=open,a1,a2,a3,roam,chase,shop --every=5`.
Pictures land in `dist/playtest/NNN-name.png` (not committed). The
numbers below are those picture numbers. "Run 1" is the build before
the fixes (open, A1, A2), "run 2" the same build for A3 and free roam
(timeline only, its pictures are gone), "run 3" the build after. A few pictures are kept in
`docs/preview/playtest-*.png`.

Not done by a human hand and not on a phone: everything below is what
the pictures and the timeline show, read one by one.

## The 15 biggest problems

Order: how much each one hurts a new player.

### 1. The first lesson told the player something false (FIXED)
A1 stage 5 said "The map, top left" and waited. A tap on the minimap
only made it bigger; the full map never opened, so the mission stood
still until the player found the map some other way. Run 1 picture 027:
the minimap grown, `mapOpen: false`, the strip still asking.
Fix: a second tap on the grown minimap opens the full map
(`src/ui/hud.js` `onMapTap`, wired in `src/game.js`), and the line now
says "Tap the mini-map twice". Proof: `seen play-slice` number
`mapByTwoTaps` (two real pointer taps on the canvas, no key press).

### 2. Police were not noticeable: "Police don't chase u" (PARTLY FIXED)
In run 2, A3 gives two stars at the club. The bot drove off at 48 mph
and the stars were gone in 26 s. No police car was in any picture, the
minimap showed none, and nothing on screen said where they were. A star
without a visible police car reads as a broken chase.
Fixes:
- Chasing police cars now show on the minimap as large red and blue
  flashing blips with a white rim while the player is wanted (steady
  red with Reduce motion). `src/systems/mapui.js` `copBlips`,
  `src/ui/minimap.js`.
- The first police car that sees a wanted player calls it out once a
  chase: "The police have eyes on you!" on the police row, plus a
  `policeContact` event. `src/systems/police.js`.
- A3: while a police car is on its way, the two stars can not be shaken
  by distance alone until a car has come within 100 m, or 30 s have
  gone. `src/systems/storyslice.js`.
Run 3, free roam (pictures 083 to 099): FIRE held in the street gave a
star at once, two stars 7 s later, the call-out 11 s after the star,
2 to 4 police cars with sirens 7 to 114 m away in every sample, a
roadblock with a fire truck at Collins and 8th, three stars and
"Helicopter overhead!". So the chase is there.
Still open, and the worst of what is left: the van sat boxed in at that
roadblock for 40 s and then stood still on purpose for 20 s more, three
stars up, four police cars within 10 m (pictures 090 to 099,
`docs/preview/playtest-chase-stop.png`), and nothing happened: no
arrest (the bust rule is for two stars or less), no visible damage, no
line. The stars just stayed. A chase that catches the player has no
ending. Also still open: the blips are small dots on a small minimap and
were not confirmed by eye, only by test.

Fixed after (2026-12-08): a chase that catches the player now ends at
every star level. Standing still at three stars the police park 20 to 28 m
off and the officers stand 14 m off, so the old rule (a police car's center
within 7 m) never fired and nothing hurt the player. New: stopped in a car
with two police units within 20 m for 4 s, holding fire, is a catch. One
or two stars: the old warning. Three and up: "Busted!", 60 points a star,
stars cleared, dropped off at home with the car (`src/core/heat.js`
`updateCatch`, `src/systems/police.js`). Proof: `seen play-bust`,
`test/bust.test.js`.

### 3. "Shake the star" with nowhere to go (FIXED)
A1 stage 3 raised a star and said "Shake the star: the hotel bay", but
the arrow and the ring still pointed at the last place. Run 1 pictures
019 to 022: twelve seconds of driving on with no arrow to the bay.
Fix: the arrow and a ring sit on the hotel bay during the star stage and
the line is "Cops! Hide at the hotel bay". Proof: `starArrowOnBay` in
`seen play-slice`, `test/playtest.test.js`.

### 4. "Take the hotel van" and "Take the sports car" were unmarked (FIXED)
Run 1 picture 040: the A2 strip names a van, three vehicles stand at the
curb, no ring, no arrow. Same for the sports car in A3.
Fix: arrow and ring on the mission vehicle until it is boarded.
Proof: `vanArrowOnVan`, `sportsArrowOnCar`, `test/playtest.test.js`.

### 5. SKIP sat in the middle of the road for all of A1 (FIXED)
Run 1 pictures 008 and 014 to 031: a 72 x 48 SKIP button dead center,
over the car's lane, for the whole first mission.
Fix: it now sits at the right edge under the points pill
(`src/ui/storycard.js`). Proof: `skipClear` in `seen play-slice` (not
over the middle third, inside the screen).

### 6. Other hints talked over the story (FIXED)
Run 1 pictures 016 and 038 to 041: tutorial hints and the tip "Stores:
pause, STORES, then ROUTE" replaced Oda's lines on the same row while a
mission was telling the player what to do.
Fix: the hint queue and the store tip wait while the story is talking or
a mission runs (`storyTalking` in `src/systems/tutorial.js`,
`src/systems/mapui.js`).

### 7. Four toasts in the first six seconds, in the wrong order (PARTLY FIXED)
Run 1 pictures 003 and 004: at t = 6.1 s four lines were queued and
"Floor it" showed before Oda had said hello.
Fix: Oda's hello is said first, then A1 starts. Proof: `helloFirst`.
Still open: the "How do you want to steer?" question covers the whole
screen 3.5 s after the player gets control, on top of "Hold GAS. Floor
it!" (run 3 picture 006).

### 8. Nothing to do after a mission (FIXED)
After A1: "Next: Pip, 0.5 mi" for 5 s, then no arrow and no line. Run 2:
60 s of free driving without finding the next mission.
Fix: with no waypoint and nothing else to point at, the arrow and the
route point at the next gold mission pin, quietly (no toast).
`src/systems/story.js` `nextPin`, `src/systems/objective.js`.

### 9. Gold is out of reach in almost every mission (FIXED, by a second target on every row)
The medal rule (`src/core/mission.js`, pinned by
`test/missionrunner.test.js`) counts a missing par target as not met,
and 22 of the 23 mission rows have `par.style: 0` or no style source.
The result card shows three medals and the third can never light.
Done here, data only: A1 and A2 got pars a first-time player can reach
(`A1_PAR` 120 s and 300 style, `A2_PAR` 180 s). `seen play-slice` now
ends A1 with gold (`a1Medal` 3). The core rule and the other rows were
not touched: that is a pinned rule and other helpers own those rows.

Fixed after (2026-12-08), the rule untouched: every playable row now has
two targets. A1 and C1 keep a style score (they are about jumps). Every
other row asks for a clean run: no miss and no skip (`clean(time)` in
`src/world/sbstory.js`; the host scores it in `src/systems/story.js`). So
silver is the time or a clean run, gold is both. Times: the seen bot's time
plus at least 15 percent (A3 150 to 185 s, B1 150 to 160 s; no par got
tighter). Proof: `test/pars.test.js`.

### 10. The A2 briefing title was cut (FIXED)
Run 1 picture 038: "ODA: ROOM SER...". Fix: the title wraps to two
lines.

### 11. It is night by minute 5 (OPEN)
The first game starts at 17:30 (`FIRST_START_HOUR`, pinned in
`test/realfeel.test.js`). Run 1 pictures 052 and 081: A2 is driven at
dusk and in the dark, the first time the player sees the town. Not
changed (pinned, and day and night belong to another helper).

### 12. The van hides the road (OPEN)
Run 1 picture 052, run 3 picture 034: in the hotel van the roof and the
cake fill the middle of the screen; the lane ahead is not visible at
phone size. Camera work, not touched.

### 13. Free roam throws jobs at the player without a word (OPEN)
Run 2 timeline: within two minutes "Convoy: ram the violet van",
"Runaway", "Sprint to 10th Street" and "Hot car: take it" each started
by themselves with a clock and no line saying what they are or that
they can be ignored.

Run 3 pictures 109 to 116: "Pass cars: 2 for bronze" started while
parking at the showroom, "Left the car: no medal" on stepping out, and
its strip "0 of 2 for bronze" stayed on screen inside the store.

### 14. A1's lessons can be skipped by just driving (OPEN)
Run 1 picture 011: the nudge toast repeats what the strip already says,
and holding GAS runs through three stages before any line can be read.
Run 3 timeline: the ramp truck line, its medal, "Anchors called the
cops", "The police want a word!" and "Cops! Hide at the hotel bay" all
land between t = 53.1 and 57.6 s.

### 15. Little things that add up (OPEN)
- No line on the road itself: only the minimap line and the turn pill.
- "Park inside Varga's Lift" (A3) is a spot on the open street.
- The stores are three levels down in the pause menu; nothing in the
  first 15 minutes leads to one. The store itself is fine once found:
  run 3 drove 102 m to Coral Motors, ENTER worked, the counter prompt is
  clear (picture 114).
- In A2 a single bump gives a police star while carrying the cake
  (t = 224 s), in the dark, with the van's roof in the way.

## What the fixes look like

- `docs/preview/playtest-before-skip.png`: run 1, SKIP in the middle.
- `docs/preview/playtest-before-star.png`: run 1, a star and no arrow.
- `docs/preview/playtest-before-map.png`: run 1, the minimap tapped,
  no map.
- `docs/preview/playtest-after-star.png`: run 3 picture 016, "Cops!
  Hide at the hotel bay", arrow 410 ft, SKIP at the right edge.
- `docs/preview/playtest-after-van.png`: run 3 picture 034, in the van
  (and problem 12: the cake and roof over the lane).
- `docs/preview/playtest-chase-stop.png`: run 3 picture 099, three
  stars, police all round, nothing happens.

Numbers after the fixes, `npm run seen -- play-slice --quick`: A1 gold
in 100.9 s, A2 in 122.2 s, A3 in 157.5 s (the driver was boxed in by two
police cars at the club for 15 s and fled the other way), 111 draw
calls, 58 shader programs, no page errors.

One harness note: in run 3 the two-tap map step reported `mapOpen:
false` because the script took a picture between the taps, which takes
longer than the 5 s after which the grown minimap shrinks again. The
script now taps twice without a picture between; the seen check does the
two taps in one go and passes.

## Not fixed here, on purpose

- The gold rule in `src/core/mission.js` (pinned by a test).
- The 17:30 first start (pinned by a test; day and night are another
  helper's).
- The A4, A5 and finale rows, the car bodies and the chase camera.
- What three stars do to a stopped player (problem 2): a rule change in
  the police system, not a local fix.
