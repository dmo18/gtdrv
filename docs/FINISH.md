# Finish list: what "done" means for launch

Owner: the project manager role (`.claude/agents/project-manager.md`).
Started 2026-12-29 on D's request: "make sure this game comes to completion
as expected and outlined". Baseline: live release 0.58.107.

This is the one list of what stands between today's build and launch. It is
closed: an item is added only when D reports a defect or a store rule
requires it. A new idea goes to "After launch" unless D says otherwise.
States here come from the project records on 2026-12-29; the project manager
verifies each against GitHub and the live site before marking it done.

Launch means, in order: (1) a build D accepts on the phone, (2) Google Play
internal testing, (3) public release. Each needs D's explicit yes for the
store steps (CLAUDE.md, Approvals).

## Today's goal (D, 2026-12-29 13:08 UTC)

"Get the game ready to go on the Play store today", functional and perfect,
with the points and money system reviewed first (start points, how points buy
things, rewarded videos, expiry). That review runs in the thread "Fix points
and rewards system". Honest scope: a public listing cannot be live today
(Google review takes days; a new personal account also needs 12 testers for 14
days). Reachable today: a signed bundle on the internal testing track, once D
has a Play Console account and a signing key and says yes to the upload.
Store work for today: store pictures and text refreshed, privacy and store
papers agree on the age rating, tester privileges locked out of the store build
(C7), signed bundle build proven. Smoothness stays unproven: D's phone runs
JavaScript with a slow speed test (12.5 ms against 1 to 2), and D ruled the
game must cope with that (13:13 UTC).

## Why fixes kept creating new problems (evidence, 2026-12-20 to 12-28)

1. **New features start before the last ones are proven on a phone.** Many
   entries in `docs/OWNER_REQUESTS.md` end "not yet tried by the owner".
   Three feature threads were still adding graphics on 2026-12-29 while the
   phone was choppy.
2. **Checks measure the wrong place.** Low's limit (130 calls, 120,000
   triangles) was only checked standing at the start. D's phone drew up to
   154 calls and 197,000 triangles elsewhere (0.58.105 report).
3. **Publishing does not wait for the speed checks.** In `pages.yml` the
   `publish` job needs only `check` and `smoke`; `perf` and `views` report
   but do not block.
4. **No check plays the game the way the phone did.** The part that picks
   the graphics level was tested with made-up frame patterns, so the fall to
   Low and staying there was missed (fixed in PR 439 with D's own report as
   a test).
5. **Experiments reach D before they are steady.** The real-look switch was
   shown while it still flickered 15 to 22 percent frame to frame.
6. **Shared drawing files change in several threads at once**, and a new
   effect was added without removing the old one (doubled lamp reflections,
   PR 432).

## Release gate (adds checks; no limit, budget or tolerance changes)

Every release owner applies these on top of `docs/RELEASE.md`. A gate that
is red today starts as report-only, with a named owner and item below, and
becomes blocking the day it first passes.

| Gate | Test | State |
|---|---|---|
| G1 Low limit everywhere | `scripts/perf-views.mjs --tiers low,shed` at D's flagged spots and along the South Beach audit route: at most 130 calls, 120,000 triangles and 48 shader programs | report-only `spots` job since release PR 449; two spots sit at the edge (130 calls in the park, 119,000 at the pool); a High game shed to Low holds 63 programs against 48 (calls and triangles inside) |
| G2 Phone replay | every phone report D sends becomes a fixed test of the graphics-level picker (as in PR 439); the release fails if any replay falls to Low and stays | exists for the 0.58.105 report; make it a rule |
| G3 Speed checks block | `publish` also needs `perf` and `views` once G1 passes | open (workflow change; release owner) |
| G4 Cost of a change | a PR that touches `src/render/` or streaming states calls and triangles before and after at the G1 spots on Low and Normal; a rise needs a matching saving | open |
| G5 Nothing reaches D unsteady | a look behind a switch must pass a frame-to-frame flicker measure and the Low limit before D is asked to try it | open |
| G6 One effect per job | a change that adds a reflection, light, shadow or ring removes or switches off the older one, checked by day, night and rain | rule since PR 432 |
| G7 D's defects never return | each defect D reports gets one permanent test or picture scene, named in the fix | open; ledger below |
| G9 City loading speed check | D's card choice of 2026-12-27 20:29 UTC, as recorded in `docs/ACTIVE_WORK.md` (Real ground): the city build speed test compares against release 0.58.94 (15 percent) and replaces the fixed limit of 22; the old limit is retired once the comparison has held steady beside it. No one changes this measure again without D | decided by D and in place: `test/build-budget.test.js` checks the whole city against release 0.58.94 (limit 1.15); the old limit of 22 was retired in commit f0d4435e (2026-12-28) |
| G10 Changed checks are named | a change to what a check counts, even with its limit unchanged, is listed in the release notes as a changed measurement, never as a fix, states what is left out and how many, and keeps a floor so the check cannot pass by measuring nothing. The project manager reviews each one | rule. First case: PR 448 (Audio lab leaves out gear changes with a crash in the same moment; limit of -9 dB unchanged, at least two clean gear changes required; 3 of 8 left out). Accepted, with two follow-ups: leave out only real hits, not every own event, and fix the recorded drive so it no longer meets a wall |
| G8 Honest labels | release notes say "lab only" unless D's phone report confirms it; "fixed" is never written for an unreproduced defect | rule |

## A. A build D accepts on the phone (blocks everything else)

Top priority: A1, on every phone as it is set up (D 2026-12-30).

| # | Item | Done when | State, owner |
|---|---|---|---|
| A1 | Smooth on D's phone | a 20 minute South Beach drive report from D's phone on the release: no fall to Low, no freeze over 250 ms, steady 60 frames a second | **failed on 0.58.108** (13 minutes played): at Low (second step down) by the first flag at 3.5 minutes and to the end; 54 frames a second on average; worst freezes 250 ms twice at the start and once near the dock (5181, 17). PR 439 did not hold. Phone thread |
| A2 | Every graphics level inside its own limit across South Beach | the `spots` job shows Low at most 130 calls, 120,000 triangles, 48 programs and Normal at most 330,000 triangles at every South Beach spot (a stepped-down game counts programs drawn, D 2026-12-29) | **done in the lab on 0.58.111**: every row ok, run 52508291446 (release head f0452c1c). Tight: Normal start 328,000 of 330,000, worst Low 124 of 130 calls. Recheck on each release; D's phone is judged under A1 |
| A3 | Cars never change body or pop in | Glitch Lab green and D sees none in the A1 drive | failed on 0.58.108; parked-car fix live since 0.58.112, waits for D's drive |
| A4 | What you see is what you hit | collision audit and the 179 mph streaming audit green on the release | green on 0.58.107: Drive audit run 52422095528 (6 of 6), Stream audit run 52422098400 (7 of 7); rerun on the launch candidate |
| A5 | Steering and handling | D says yes after one drive; then handling files are frozen | D's verdict pending since 2026-12-28 |
| A6 | Opening | driving inside 30 seconds from a cold start on D's phone; touch opening proof green | lab green; phone time not measured |
| A7 | Memory | two-hour growth at most 10 percent on the release candidate, original conditions | last 9.86 percent (2026-12-22); one rerun on the candidate |
| A8 | Sound | Audio Lab green; D hears no choppy sound in the A1 drive | **failed on 0.58.108**: the phone counted 1,514 audio dropouts, 77 seconds of 808 (the browser's own counter); D's ear not yet stated. Sound thread |
| A9 | Default look is final | the normal game look is the launch look; real look stays behind its switch | settled by the freeze (D 2026-12-29) |

## B. South Beach content is complete (verify, do not add)

One pass each with the existing labs and the QA driver; file a defect only
for something a player would hit.

| # | Item | Done when |
|---|---|---|
| B1 | Missions, Daily Three, medals, records | every mission can be started, finished and replayed by the QA driver; none unreachable |
| B2 | Garages, Coral Motors, tuning | a bought car matches its preview; body kits fit; one car everywhere |
| B3 | Economy and fuel | economy simulation green for all six player types; no deadlock; shared fuel cannot be refilled by swapping cars |
| B4 | Earned-only cars | Sunchaser, Tidewinder and Night Heron cannot be had by points, ads or codes |
| B5 | Saves | a damaged save and an older save both load in a browser run without loss |
| B6 | Controls and HUD | HUD sweep and touch lab green on both phone sizes; no overlap |
| B7 | Offline | full session with the network off, after one online load |

## C. Store readiness

| # | Item | Done when | Needs D |
|---|---|---|---|
| C1 | Real phones, low and mid range | issue 121 closed with reports from at least one low and one mid Android phone | phones or testers |
| C2 | Signed Android bundle | signed build installs, upgrades and resumes offline | signed-build proof run 52531875367 green on a test key (release owner); D added the real key and secrets 12-31; signed install and upgrade still to check |
| C3 | Privacy, Data Safety, rating, rights | store forms match what the build really does; map and asset credits verified | review |
| C4 | Store listing | screenshots and video are from the real game | D approved the eight retaken screenshots (19:15 UTC); listing text on ads and points still to update |
| C5 | Rewarded ads | real ads, in the first public release if AdMob is ready, else an update; test-proven first | D chose this 12-31; AdMob account and ids, live build yes |
| C6 | Cloud saves | on with D's Play Games id, or off at launch | decision, id |
| C7 | Test profile | developer privileges restricted in the store build | done in 0.58.112 (store build switch); verify on the signed store build |
| C8 | Internal testing | build uploaded to the Play internal track | explicit yes |

## Added by D after the freeze (2026-12-30 04:51 UTC)

Owner: the points thread. D approved all five and did not say whether the Play
test build waits for them; it does not. Order: stand-in ad, 1, 5, 2, 3, 4.

| Item | What | Done when | Gates |
|---|---|---|---|
| E0 | Stand-in ad player: labeled as a test, no network, pays only on its earned callback | D has tried it on the test site; absent from the store build | public launch decision on ads |
| E1 | Video offers at the moment of need: double a win, save a run, busted, empty tank | offered only when play has stopped, always a no-video way; capped, no duplicate rewards | public launch |
| E2 | Seven day gift ladder; a missed day pauses it | simulation and save migration green | public launch |
| E3 | Slower middle of the economy, weekly showroom special | simulation green for all six player types; no one loses anything owned | public launch |
| E4 | Four week seasons with a free reward track | works offline; never gives Sunchaser, Tidewinder or Night Heron | may ship in the first update if it is the last thing open |
| E5 | Next goal shown when a session ends | HUD and menu sweeps green | public launch |
| E6 | Come-back reminders in the Android app (D 2027-01-01: "Start shipping it now!"; picks: first public release, ask after the first gift, stop after 30 quiet days). `docs/REMINDERS.md` | unit rules green; Play Lab reminder checks green on all six profiles; one delivery seen on D's phone | public launch; does not hold the internal test build |

Live ads, an AdMob account and the matching store disclosures still need D's
explicit yes (C5). G1 to G8 apply to every item.

## Living city (D 2026-12-30 14:26 UTC; lifts the freeze for this)

Order: F1 first. Every item: same frame pacing on a slow device, G1 to G8, no
budget raised.

| Item | What | Done when |
|---|---|---|
| F1 | Busy streets, most of all on the lowest level | count moving cars and people in view on the first drive before and after; at least double on Low on main streets; side streets stay calmer and the first minute easy (D 14:27 UTC); draws, triangles and frame time inside limits |
| F2 | People act alive: cross, chat, sit, beach, react to the car and horn | recorded drive shows each on Ocean Drive; no one walks through walls or cars |
| F3 | Drivers act alive: honk, brake, pull out, pull over, park | traffic audit and collision checks green; each seen in a recorded drive |
| F4 | The street sounds inhabited: voices, horns, passing cars, beach, music from places | Audio Lab green, no new dropouts, volume controls apply |
| F5 | South Beach detail where the first drive goes: street life and props | visual comparisons reviewed; D approves changed reference pictures |
| F6 | Police that deal with you: notice, approach, chase, confront, arrest, escalate in clear steps; the player can stop, pay, talk, run and escape | each step seen in a recorded drive; no chase in the opening, cool-downs hold in a simulated long drive; police react only to what the player does; rule tests and traffic audit green |

## After launch (frozen until A, B and C are done, unless D says otherwise)

**Freeze decided by D, 2026-12-29 01:56 UTC: "Finish what's started, then
freeze."** Thicker fire and breaking street props (PR 445) ship, the real
look finishes its steadiness fix behind its switch, and nothing new starts
after them. Each of those still passes the release gate (G4, G5).

Real look and anything behind `?look=real`, motion blur, new graphics or
physics features, vehicle regeneration beyond approved cars, new regions,
purchases (PR 1), multiplayer, leaderboards. Work already in a pull request
is finished or closed, not extended.

## Housekeeping

Open pull requests with no owner or older than a week: 360, 285, 231, 215,
127. Each is merged, closed or assigned by the release owner. PR 1 stays
parked. `docs/ACTIVE_WORK.md` is 67 KB of mostly finished history; the
integration owner trims it to current work.

## D's defect ledger (G7)

| Reported | Defect | Fix | Permanent test |
|---|---|---|---|
| 2026-12-28 | game fell to Low and stayed there | PR 439 | replay of the 0.58.105 phone report |
| 2026-12-28 | 20 frames a second in the park west of the start | PR 440 | G1 at the park spot (edge) |
| 2026-12-28 | glowing spots down a wet road by day | PR 432 | street scenes, all tiers |
| 2026-12-29 | real look is glitchy and flickers | in progress | flicker measure (G5), to become a check |
| 2026-12-29 | 0.58.108: falls to Low and stays | open | replay of this report (G2) |
| 2026-12-29 | 0.58.108: parked cars close by drawn as crude blocks | open | picture scene with a parked car at 10 feet on a stepped-down game |
| 2026-12-29 | 0.58.108: 1,514 audio dropouts | open | to be chosen with the cause |
| 2026-12-29 | 0.58.108: car sinks through the dock deck (flags 31 to 34); 12-31: "the dock sinks if you drive over it" | ground: PR 451; deck not drawn by the tile worker: PR "Make solid things actually solid" (open) | `test/pierdeck.test.js`, `test/tilefill.test.js` (worker map has the dock) |
| 2026-12-29 | 0.58.108: night ground glare blows out to white (flags 41, 42) | open | night scene at the Coral Motors front |
| 2026-12-29 | 0.58.108: detached pieces in the sky near palms and street lamps (flags 1, 13) | open, cause unconfirmed | picture scene once the cause is known |

## Status log (newest first, one line each)

- 2027-01-01 19:22 UTC check-in: live 0.58.124 (code 290): since 0.58.120,
  legal pages, the floors audit and real doors on the Redtail and Marlow. An
  Android release bundle run succeeded 18:21 UTC (signed install and upgrade
  still to verify for C2). Open: PR 540 (0.58.125: report Save ZIP works in the
  Android app), PR 520 (solid things), PR 541 (fast reckless driving pays about
  ten times too much; waits for D's choice). Release stability run in progress.
- 2026-12-31 19:22 UTC check-in: live 0.58.120 (code 286). Released but not
  yet seen by D in a drive, so not done: E0 to E5 (0.58.118), F1 busy streets
  (0.58.117), F4 voices and music (0.58.118), F6 police and car damage (0.58.120;
  the getting in and out move D rejected is switched off). 0.58.121 (PR 517) in
  checks: brake calipers, fewer far draws, palmjacked.com share link, sample-ads
  build mode (off by default). Low boot is at 48 of 48 shader programs: nothing
  may add one. Open for D: AdMob account, Play account steps (Play setup thread).
- 2026-12-31 18:11 UTC: **D: "I mean, plan ads and just go with it."** The
  first public release is planned with real ads; the ads work (code, consent,
  forms, privacy text, release workflow) is now part of it, and AdMob setup is
  near the top of D's list. A live build still needs D's AdMob ids and yes.
- 2026-12-31 17:53 UTC: **D: real ads in the first release** ("B and we'll
  setup addmob before or after release"), C5. If AdMob is ready before the
  public release, that build carries real ads; if not, it ships without videos
  (Ads form already "Yes") and they follow in an update. Internal testing does
  not wait. D has made the upload key and added the four signing secrets (C2).
  Before a live build: AdMob ids as two secrets, consent message, test phones,
  app-ads.txt, release workflow ads input, an internal-track pass, matching
  Data safety and privacy text, and D's explicit yes.
- 2026-12-30 22:03 UTC: A1 plan: a steady 40 is the first milestone on D's
  phones (no picture change), 60 stays the goal and the "Done when". Physics
  is about 0.8 ms a step and is not ported to WebAssembly. 60 needs about 8 ms
  a frame less; measured levers give 3 to 5, so it is not promised. PR 496's
  split report decides the next step.
- 2026-12-30 21:54 UTC: **D: "You need to design a game that works on every
  phone."** Players are never asked to change a setting; D's two phones are the
  performance target. **A1 is the top item on this list.** The WebAssembly move
  is not put off until after launch: slice 1 ships, then vehicle physics and
  contacts, then people and traffic, with a plan to a steady 60 from smoothness.
- 2026-12-30 21:45 UTC: A1 speed work. Stage 2 (own draw list) gained under
  1.3 ms in two designs and is dropped; stage 3 (still shadows, ceiling 1.2 ms)
  and merging draws are not built. Stage 4 (WebAssembly) starts with one small
  slice: D's 0.58.117 report shows it about 7 times faster on that phone, which
  has Android Advanced Protection on (D: "It is on"), the likely reason it runs
  JavaScript uncompiled. D is not asked to turn it off. Same report: 0 sound
  cutouts on D's first phone; second phone unconfirmed. No drive is requested
  until the report splits draw time.
- 2026-12-30 19:22 UTC check-in: live 0.58.116. 0.58.117 (PR 484: busy
  streets, full own-car model, stage 1 speed, sweep fixes) has 60 checks green,
  2 running. Then 462 with 480, then 486 (police) alone. F1 to F6 not done until
  released and seen. Open defects: testing profile writes the normal save start
  data (since 12-25, nothing lost, fixed in 0.58.117); a police cruiser waits
  about 5 s behind parked cars. Releases now dispatch the opening suite and the
  UI sweep (G1). The 0.58.115 streamer fix covers the late-tile defect, proven
  at emulator speeds up to 81 s to the title, not on the slowest (98 s and up).
  palmjacked.com publishing is being set up (D, PR 487).
- 2026-12-30 15:24 UTC: **D: police are "mostly an afterthought"; rework how
  they come to you, deal with you and escalate, without killing the fun by
  always being after you.** Item F6.
- 2026-12-30 15:11 UTC: A1 update. Stage 1 (PR 482) measured 0.45 ms a
  picture in the lab, not the 2 to 3 estimated. Stage 2 is now an own draw loop
  in slices (street tiles, then cars and people, then shadows), after PR 482 is
  released: behind a switch, standard path default until D's phone shows the
  gain, zero picture difference; stop if the first slice gains under 2 ms in the
  lab. Phone gain of 4 to 6 ms is an estimate.
- 2026-12-30 14:31 UTC: **A1 speed plan** (smoothness; lab estimates, not
  measured). Each stage its own revertible PR, kept only with a measured gain:
  1 skip work on what did not move (started, no visual change); 2 prepared draw
  list for the static world (after 1 is measured; zero picture difference);
  3 reuse still shadows (needs D's yes on pictures); 4 WebAssembly (only if a
  report from D's phone shows it runs at full speed).
- 2026-12-30 14:26 UTC: **D: keep refining everything (map, graphics, sounds,
  how players interact, how NPCs act); "today it feels like you're driving
  through a ghost town all by yourself".** See "Living city" below. D is busy
  today, so it is proven in the lab first. Found in code: Low keeps 8 moving
  cars and 12 people (Normal 14 and 28, High 20 and 40).
- 2026-12-30 06:05 UTC: **open defect, very slow devices:** street building is
  capped at 2.1 ms a frame above 67 mph, so on the slowest emulator a tile can
  arrive late (33 compact, 9 gaps). Owner: smoothness, with its own measurements;
  fix before public launch unless a real low-end phone report (C1) shows margin.
  Test rule: over 90 s to the title, the two tile drives report "instance too
  slow", stay failed, get one re-run; a release still needs a pass under 90 s.
- 2026-12-30 05:50 UTC: the opening suite did not run on releases 0.58.104 to
  0.58.114 (paths filter; last green 2026-12-28 03:40). Its wheel check was
  stale, not a game defect. The release owner now dispatches it with every
  release (required for G1).
- 2026-12-30 04:51 UTC: **D: "Build 1 to 5" plus a stand-in ad player**
  (points thread). See "Added by D" below. Billboards that show ads are a
  question from D, not a build order.
- 2026-12-30 03:40 UTC: **D (03:18 UTC): "Find a permanent solution to this
  problem because we can't be dropping game resolution on modern high-end
  phones."** Under A1 (phone thread): first measure WebAssembly speed in the
  drive report; then a staged plan to make the per-frame work cheap, sized
  before any rework starts. The detail-lowering change in PR 471 is out of
  0.58.115.
- 2026-12-30 03:09 UTC: G5 first-minute tile gaps were already on 0.58.114; the
  cause was the test never returning to the browser (fix 2dadef3d, no limit
  changed). G5 stays open until a slow 33 compact instance passes with it.
- 2026-12-29 19:25 UTC: live 0.58.113 (code 279, commit 237c170b): even frame
  rate on a slow phone (PR 461); its `spots` job was still running. 0.58.112
  carried the parked-car fix (A3), the store build switch (C7) and the points
  decisions (2,500 welcome points, half of an unbanked run lost). A1 still reads
  60 frames a second; only D can change that.
- 2026-12-29 19:13 UTC: D chose, in the real-look thread, to build a sharp,
  lighter new look as a separate test link. A second exception to the freeze;
  it stays off the normal game and passes G4 and G5.
- 2026-12-29 13:14 UTC: **D decided (13:13 UTC): the game must work as the
  phone is set. "You need to fix the code not my device."** A1 now includes a
  phone that runs JavaScript without the optimizer (speed test about 12 ms,
  normal 1 to 2). Nobody asks D or players to change settings. Cost and reach
  are not yet measured; phone thread owns it.
- 2026-12-29 13:13 UTC: **D decided the points review** (cards in the points
  thread): new games start with 2,500 welcome points; a wreck loses half of an
  unbanked run, not all. Being built on `claude/project-thread-ywoamf`
  (spendable only, not lifetime score, once per new save, never on test
  profiles, simulation rerun). No ads, billing or price changes. Required
  before the first store upload.
- 2026-12-29 13:15 UTC: live 0.58.111. 0.58.109 to 0.58.111 published; no
  item closes until D's phone shows it. Android release bundle workflow has
  never run. D asked: account type, computer for the signing key, launch
  without ads and cloud saves.
- 2026-12-29 03:30 UTC: phone thread on A1: the game's own code took 13.1 ms
  of each 16.7 ms frame (16.2 with real look). Unconfirmed explanation: the
  browser was Edge with its security mode turning the JavaScript compiler off.
  D is asked (phone thread) for a 2 minute Chrome drive. A1 and A8 stay failed
  until a drive shows otherwise. The 250 ms freeze at 579 s is unexplained.
- 2026-12-29 03:25 UTC: **D approved one exception to the freeze** (03:23 UTC,
  card in the real-look thread: "One clarity pass first"): one more
  readability change behind the `?look=real` switch. Still passes G4 and G5.
  Nothing else is unfrozen.
- 2026-12-29 03:22 UTC: a second 0.58.108 report is a separate drive with the
  real look on (about 3 minutes, 21 flags). Not counted toward A1 to A9, which
  judge the normal look. It repeats two problems: Low (second step down) and
  audio dropouts (651, 33 seconds of 197).
- 2026-12-29 03:20 UTC: D's report from 0.58.108 (51 flags, no notes typed;
  project files `reports/0.58.108/`). A1, A3 and A8 failed. The defects above
  marked from screenshots are the manager's reading; D has not said why each
  flag was pressed. Report shows handling set to Arcade, so any steering
  verdict is about Arcade.
- 2026-12-29 02:41 UTC: **D decided the program budget ("2a").** A game that
  starts on Low keeps the limit of 48 programs loaded (unchanged). A game
  that stepped down from a higher level is counted by the programs drawn,
  against the same 48; the loaded count is still printed. Programs are not
  unloaded at a step down. With this the stepped-down program row can join
  the blocking part of G3.
- 2026-12-29 02:40 UTC: A4 green on the live version. First G1 report (PR
  449): one South Beach spot over on Low. A2 widened to every level's own
  limit (Normal over at the start; buildings thread). G9 records D's
  2026-12-27 answer on the city loading speed check; D is not asked again.
- 2026-12-29 01:45 UTC: phone thread measured it (PR 452 adds a "programs
  drawn" column): after a step down from High 62 to 63 programs are compiled
  but 16 to 33 drawn; true Low has 47 to 48 compiled, 14 to 29 drawn. G3 plan:
  block on true Low (calls, triangles, programs) and on stepped-down calls and
  triangles at the South Beach spots; the stepped-down program row stays
  report-only and keeps showing OVER until D rules whether the 48 means
  compiled or drawn (goes in the next report to D, not a separate ask).
  Downtown at night is over (132 of 130 calls) but is outside the launch map.
- 2026-12-29 01:35 UTC: PR 447 merged. Release PR 449 (0.58.108) adds the
  report-only `spots` job (G1). Shed mode is over on programs, 63 of 48. G3
  stays report-only until that is settled: first find out whether the 63 are
  programs still drawn after the shed or only left compiled from High. The
  budget of 48 is not raised and shed is not exempted without D.
- 2026-12-29 01:30 UTC: list created from the records. Nothing verified by
  the project manager yet beyond the live version (0.58.107) and open PRs.
