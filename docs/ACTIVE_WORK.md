# Active work

Short-term coordination. Durable knowledge goes in `docs/PROJECT_MEMORY.md`.
Replace stale rows during each reconciliation; do not keep history here (the
previous version of this file is in git history, commit 3fa2e62).
Verify everything below against GitHub before acting on it.

**Last updated:** 2027-01-02 00:58 UTC, release record 0.58.122 by the integration owner,
branch `claude/project-thread-0sd1rq` (the release record below is the integration owner's).

"Stabilize game for Play testing", branch `claude/project-thread-vr3umm`.
thread "Inventory and finish all graphics work", branch `claude/project-thread-d9ld9n`.

**Last updated:** 2026-12-25 04:35 UTC, promo codes entry by thread "Add promo codes for free rewards",
branch `claude/project-thread-0sfz05` (release record below is the integration owner's, 02:25 UTC).

Finished sections (2026-12-20 to 2026-12-25) moved unchanged to `docs/archive/ACTIVE_WORK-2026-12.md` on 2026-12-29 at the project manager's request (docs/FINISH.md, Housekeeping).

## Come-back reminders (thread "Build daily come-back reminders", 2027-01-01 22:40 UTC)
- Branch `claude/project-thread-t83ulb`, on 0.58.125, no version change. D 2027-01-01 21:50 UTC: "Start shipping it
  now!" with the picks first public release, ask after the first gift, stop after 30 quiet days. FINISH.md item E6.
- Built: `src/core/reminders.js` (rules, pure), `src/systems/reminders.js` (Android bridge, no-op on the web),
  offer on the gift screen, "Gift reminders" switch in Settings, Game (app only), tapped reminder opens its screen.
  Android: `@capacitor/local-notifications` 8.3.2 in `android/package.json`, manifest takes out the plugin's exact
  alarm and wake lock permissions, `res/drawable/ic_stat_palm.xml`. `test/reminders.test.js`; Play Lab core suite
  has reminder checks (`scripts/play-lab/android.mjs`); Android build check asserts the permissions.
- Native change: reaches a phone only with a new app build. The website never shows reminders (no visible change
  there, so no picture baselines move). NOT yet seen on a real phone: battery savers can delay or drop alarms.
- Not done: the four counters (offered, granted, scheduled, opened) are in the save but not yet in the report screen.
  Store listing and Data Safety text: `docs/STORE.md` updated for the notification permission; the forms themselves
  are the release owner's (C3).
- Owner communication rule applies (docs/OWNER_COMMUNICATION.md).

## Report ZIP in the app (thread "Fix report ZIP not saving", 2027-01-01 18:50 UTC)
- Branch `claude/project-thread-9nyrmn`, on 0.58.124, no version change. D's phone (app 0.58.123, Android 17): Save ZIP
  said "Check Downloads" and no file existed. Cause: `src/ui/feedback.js` clicked a download link, which the app's
  WebView ignores, and printed the line regardless; the Play Lab read the bytes in the page and never looked on the phone.
- Fix: the panel uses `ui/fileout.js`; `ClipFilesPlugin.java` takes `application/zip` and writes Download/Palmjacked
  (MediaStore.Downloads, Android 10+; older opens the share sheet). Share ZIP shows in the app. Status lines are
  `saveLine`/`shareLine` (feedback.js): "Saved" only when the plugin said so; an app build without the plugin says
  it failed. `scripts/play-lab/android.mjs` now reads the ZIP back from the phone (`adb exec-out cat`).
- Needs a new app build to reach D's phone (native change). Not yet tried on a real phone.
- Owner communication rule applies (docs/OWNER_COMMUNICATION.md).

## Legal notices (thread "Add legal notices and disclaimers", 2027-01-01 02:00 UTC)
- Branch `claude/project-thread-kpy40w`, on 0.58.122. Adds `LICENSE`, `THIRD-PARTY-NOTICES.md`, `public/terms.html`,
  `public/credits.html`, a Legal section in About (`src/ui/title.js`) and `docs/LEGAL.md`. No version change.
- NOT to merge until D has read the wording (coordinator's note: D reads it before it goes live). Open with D: the
  governing state and whether the published contact address stays play.google.com@solutionssquad.com.
- Owner communication rule applies (docs/OWNER_COMMUNICATION.md).

## Police (thread "Make police chases fun", 2027-01-02 01:40 UTC)
- In the default branch: the F6 rework (PR 486, `src/core/heat.js` "The stop") and the cold open's first car from
  behind (PR 523). Not played on a phone.
- Calm drive (branch `claude/project-thread-qdlnyo`, new PR; the project manager from the economy run on 0.58.126:
  `scripts/earn-rate.mjs` cruise, a lane path at about 20 mph, wanted 76 to 409 of 600 s, five stars and
  roadblocks on seeds 2 and 3). Cause: the autopilot bumps traffic (one star), driving on at over 5 m/s counted
  as running (two stars, roadblock), and bumping the units boxing it in were rams up to five. Now (`heat.js`):
  running is over `FLEE_SPEED` 15 m/s; driving offences alone stop at `DRIVE_MAX` 3; a bump with a police car
  under 10 m/s is no ram below 3 stars; roadblocks at 2 stars only in a pursuit (`pursuitOn`: ran, a staged star
  or violence); a chase that began as a stop is waved off after `WAVE_S` 30 / 45 s of driving on with a unit on the
  player. Same drives: seed 2 wanted 102 s, seed 3 39 s, one star at most. `police.causes` tallies what raised the
  stars (earn-rate prints it). Tests: `test/police-pullover.test.js` "a calm drive cannot reach a heavy response".
- 0.58.127 economy run (53215348021) still showed roadblocks on cruise seeds 2 and 3 (371 and 446 s wanted,
  five and three stars). Two gaps, closed on `claude/project-thread-qdlnyo` (new PR, for the next release): lane
  speed itself tops 19.9 m/s, above `FLEE_SPEED` 15, so keeping up with traffic "ran" (now 22); and a car wrecked
  by bumping into it counted as violence, which lifts `DRIVE_MAX` and ends the stop (now a driving offence,
  `causes.wreck`; the officers of a police car wrecked that way are knocked out by the crash, also driving).
  Still open on CI seed 2 (run 53230632671 on the 0.58.128 head: 371 s, five stars): its three violence events
  are takedowns of kind `ram` that are not car wrecks (`causes.wreck` 0), so the blind driver ran a person down
  three times at 18 to 29 mph. That is the script's driver, not a police rule; the trace now names the person's
  team. Local after: seed 2 wanted 123 s, two stars at most; seed 3 55 s, one star; no pursuit, no
  roadblock. earn-rate now writes `trace` (each change of stars, each wreck) and `topSpeed`. The drive is not the
  same on every machine (local seed 2 before the fix: 195 s, three stars), so read the trace, not one number.
- Open: the car beside a slow driver cannot make it stop (nothing pulls in front); the wave-off covers it.

## Solid things that are not solid (thread "Make solid things actually solid", 2026-12-31 21:00 UTC)
- Branch `claude/project-thread-48d7n8`, on the live head 0.58.120. D 2026-12-31: "solid surfaces are not solid...
  the dock sinks if you drive over it. cars can rub on each others parts. you can go through walls."
- Dock, cause found and fixed: the street tiles' worker built its own map without `attachExplore` and `planFronts`,
  so a tile it filled had no region pier deck (the car stood over water at Lummus Landing), whole buildings behind
  street fronts and garage lots dressed. 15 of 350 South Beach tiles differed; 0 now. `src/world/tilecity.js`.
- Car against car: NOT changed. A rounded box (0.7 m corners, then 0.3) was tried and taken out again: the drawn
  bodies' corners stand 0.27 to 0.43 m in from their box and the capsule's 0.36 to 0.40, so the gain was 0.2 m at
  most, and the played race (`npm run seen -- d5 --only=race`) ran out of time with 5 hits where the base makes
  118 s with 2 (squeezing past traffic snags on square corners). In a 60 s live drive the only overlap over 0.45 m
  was the player in a parked car it had just shoved awake (0.56 m for 0.6 s): next to look at
  (`systems/parked.js` shoveStatic). That, not the capsule, is the lead for "cars rub on each others parts".
- Lifeguard tower ramp had no shape (propsolid.js `more`, both shape makers).
- New `scripts/floor-audit.mjs` (Stream audit job `floors`), record `scripts/floor-audit.baseline.json`: 5,555 open
  patches at the start; 5,003 were planter and plant tops. Open and worth a look, with places:
  `body tile/mesh` 194 (parking decks at 3714,-3542 and 3835,-34; a planter box a car stands in at 3657,-1712),
  `body tile/facade-shopfront` 1 (3641,-1679), `body mesh` 9 (rocks at 3375,-1242; Ocean Dr 4949..4960,-80..-135),
  `tile/mesh` 269 (0.15 m slabs where the ground says 0). Stunt ramps and the far beach are known false alarms.
- Wall audit: building fronts all stop a car. Its other "open" rows are thin boards that do stop a car (probe 0.6 m
  behind the face misses a thin solid).
- D 2026-12-31 20:17 UTC, on the card: "Planters and yard walls solid" (hedges stay soft, light fences still
  break). Done: a bed in its 45 cm concrete curb is solid for a car and a walker
  (`propsolid.js curbSolid`, both shape makers; `test/planter-box.test.js`). The shape is 0.9 m tall (box and
  shrubs): at 0.45 m the buildings sweep set a car down on a box (its clear check asks 0.5 m up) and the car was
  thrown 4 m into a landmark (shard 2, 5252.9,-2656.2). Any solid under 0.5 m has that trap. Lawn beds, hedges, shrubs unchanged.
  Yard walls (`wall`) and street-front court walls were solid already. Still open by that choice: a walker passes a
  South Beach yard rail fence (`soft`), which D's option kept as a light fence.
- Audit record after the planters, in open square m: floors 19,116 (30,000 sq ft less than before them), bodies 2,275. Judged on those two sums of area (a patch count rises when a new solid splits a patch).

## Getting in and out: REAL DOORS, Kestrel APPROVED by D and installed (thread "Animate getting in and out", 2026-12-31 20:40 UTC)
- D 2026-12-31: rejected the overlay door ("Looks like shit"), chose "Build real doors", then on the pilot chose
  "Dress the inside first" and reported the character passing through the open door. Both are done in the
  branch; D has NOT approved the Kestrel yet. Silence is never approval (docs/OWNER_COMMUNICATION.md).
- Branch `claude/project-thread-vxqjga` (restarted from live 0.58.120). Builder: `scripts/blender-kit/coupe.py`
  design key `'door'` (Kestrel only; Redtail and Marlow rebuild byte-identical): `Skin.cut_door` cuts the door
  out of the built skin without re-triangulating, adds rim, inner trim, jamb, sill, fixed trim; door trim blocks in
  `main`. Parts `doorL/R`, `doorGlassL/R` + `model.doors` hinge lines (`scripts/pack-model.mjs`), joined onto the
  end of the body index and into the glass at load (`render/authored.js joinDoors`): a shut door costs nothing.
- Game: `render/realdoor.js` (shared-buffer geometries, only during the move, no new program; Low stays 48 of 48),
  `game.js` holds the left car's full body until the door shuts (`v.doorHeld`, read in `vehiclemesh.js` beside
  `ud.own`), `core/boarding.js setVia` leads the figure round the open door.
- D 2026-12-31 19:40 UTC: "Approve this door" on the Kestrel's before and after (project files
  `enter-exit-animation/real-doors/kestrel-before-after-shut.jpg`, `kestrel-door-open.jpg`). `kestrel.gen.js` is the
  Coupe Lab build (run 53027139551), byte-identical to the candidate D saw. Redtail, Marlow: data unchanged.
- PR 534 (2027-01-01): Redtail and Marlow get the same front doors (D 06:54 UTC "both"), all three get a dark
  inner lining of roof and pillars (D 07:19 UTC "A": approve all three with the lining), and the builder no longer
  leans the paint's edge into a wheel arch (D 07:19 UTC "look at the wheel wells": `Skin.object` blended every
  corner at a spot, so the paint beside each arch shaded as a stair of dark blocks under a grazing sun; it now
  blends only corners facing within 31 degrees). The three models on the branch are Coupe Lab run 53108416627.
  D 2027-01-01 16:11 UTC: "Approve the fix" on `real-doors/*-wheel-wells-before-after.jpg`, so every change in
  PR 534 has D's yes and the release owner may take it. Its visual regression is red on purpose (only these
  three cars are marked): a baseline proposal from run 53110337175 is dispatched. Silence is never approval
  (docs/OWNER_COMMUNICATION.md). Not done: Marlow rear doors; Asset Lab families (starter Keyrunner and others).
- For players the seen move plays ONLY on a car whose loaded model has real doors (`realdoor.js carHasRealDoor`,
  today the Kestrel; Redtail and Marlow with PR 534); every other craft cuts. `?boarding=1` still forces it everywhere (lab). The rejected overlay
  `render/cardoor.js` draws only under that flag. `test/authored.test.js` lists the approved cars: add one only
  with D's yes.
- Next: Redtail and Marlow (same builder, add the `'door'` key), then the Asset Lab cars (D's starter Keyrunner
  is a closed painted shell from another pipeline and needs its own door and cabin work).
- Kept from PR 501: a motorcycle plays no door latch or slam; the exit door sound plays at the press.
## Screen centered on phones with a camera cut-out (thread "Center menus and controls on phone", 2026-12-31 23:20 UTC)
- Branch `claude/project-thread-7zx1k6`. D on the Play build 0.58.121: "Screen is off center" (menus and HUD pushed right by the
  left camera margin only). Fix: every side inset is now the larger of the left and right ones on both sides (`ui/styles.js`,
  `ui/tokens.js`, `index.html`, story, job, activity and intro cards), so menus are centered and controls balanced whichever way
  the phone is turned. The score block (`.rw-tr`) narrows (never under 120 px) so it does not run under the top center stack.
- Checked at 855x384 with a 58 px margin (D's phone), 915x412, 780x360: `scripts/ui-test.mjs` has the same failures as the base
  (old ones, the script is stale), unit tests and lint green. Not yet seen on D's phone. For a release after 0.58.122.

## Getting in and out: the look is REJECTED and switched off (thread "Animate getting in and out", 2026-12-31 16:20 UTC)
- Branch `claude/project-thread-vxqjga`. PR 501 (merged in 0.58.119, which was held before publishing) built a
  seen move: `src/core/boarding.js` (timeline), `render/seatdriver.js update(..., bp, yaw)`, `render/cardoor.js`
  (a door cut from the closed shell's own skin, drawn only during the move), a 0.4 s camera blend in `game.js`.
- D 2026-12-31 16:02 UTC, on the clip: "Looks like shit". Right on the evidence: the door is a flap under a closed
  window, the opening a flat black patch, the body passes through the glass. A door drawn over a closed shell
  cannot make a real opening; a real door needs door parts in the car models (D's yes, promotion rule).
- Off for players: `game.boardSeen` (src/game.js) is false unless the URL has `?boarding=1` (lab and review only).
  A press of ENTER or EXIT cuts as it did in 0.58.118. Nothing may turn it on until D approves the look.
- Kept from PR 501 because they are right either way: a motorcycle plays no door latch or slam, and the door
  sound on the way out plays at the press (`systems/audio.js` onEnter, onExit).
- Waiting on D: a decision card in the thread (real doors in the models, recommended; polish the overlay; or drop
  it). Do not start model changes before D answers. Silence is never approval (docs/OWNER_COMMUNICATION.md).

## Detail review of the running game (thread "Find small details that look wrong", 2026-12-30 22:55 UTC)
- Branch `claude/project-thread-e1a702`, PR 499, base the release branch at 0.58.118; rebase on the live head once 0.58.118 is out.
- Method: play in headless Chromium at phone size and judge pictures and frame sequences. Trap: a free camera re-render
  shows the distance levels, glows and culling chosen for the game's real camera (bikes without wheels, one-sided glows).
  Judge only through the game camera (move the player, then `g.draw`). Test shortcuts that skip missions also fake overlaps.
- Fixed in PR 499: brake lights, road glow and braking marks stayed on through a reverse (`core/brakelight.js`, all readers);
  start pillars washed the screen green or gold when near (`core/markerfade.js`, `markers.js`); parcel icon second strap;
  radio caption two lines (`radiostrip.js`). Tests `brakelight`, `markerfade`.
- Open: brake calipers turn with the wheels (in the wheel part: `scripts/blender/kestrel.py` 718, `blender-kit/kit.py` 315,
  `coupe.py` 708; lab wheels carry 24 vertices of color 0.55,0.02,0.01). Changes production models: needs a side by side
  and D's yes. Getting in and out is an instant swap (D asked 5A or 5B). The sea stops a car from 128 mph in one step.
  D's phone log shows 100 degrees a second at 30 to 40 mph on full lock: not reproduced. The 22.7 g "hardest turn" is the
  one-frame 3 degree nudge of a collision counted as turning (`core/steertrace.js`).
- Also in PR 499 (22:55 UTC): one tap on PAUSE showed Help, not the pause menu (the lift's click landed on the head button
  under PAUSE): `core/tapguard.js`, `ui/menu.js`. Radio strip hidden while the minimap is grown. `scripts/menu-test.mjs`
  stops at line 463 (`[data-role="map"]`) on the release base too.
- PR 499's `compare` is red on purpose for street-day, street-sunset, street-night, hud-drive: the scenes pin the car on
  `brake: 1`, which is reverse gear, so its brake lights are now dark. Needs `mode: propose` after the rebase.
- Covered through the game camera with no new fault: dinghy, helicopter, Low day and night, the pause pages, every
  on-screen control tapped once (only PAUSE pressed two things). Passed on: getting in and out to "Animate getting in and
  out" (D: build it now); no police car in sight in the opening chase at low speed to "Make police chases fun".
- Small ones seen, not fixed: the Customize title wraps under its header; the Weapons sheet lets hub text show round it;
  the map hint pill sits on a place label. Not covered: seaplane, jet ski, on-foot combat, interiors of stores, long drives.
  Pictures: project files `detail-review/`.

Third pass (2026-12-30 23:55 UTC, same PR 499):
- Slow phone rule: test touches with the CPU throttled (CDP `Emulation.setCPUThrottlingRate`). A busy main
  thread makes Chrome send touchstart not cancelable, so the lift's click lands on whatever opened under the
  finger. `scripts/pause-tap-test.mjs` (in the UI sweep, 915x412) fails before 2b0873d8. `guardCarriedTaps`
  (core/tapguard.js) now also guards the wardrobe, the store sheet and the weapons sheet (ENTER at the clothing
  counter picked the outfit under the finger).
- Low graphics: inside the clothing and gear stores the sky light grew every frame (graphics.js lowEnvFrame
  folds the map light in and took the store's color write for a fresh sky) until the room was white. The store
  now sets its strength each frame; test in test/interiors.test.js fails on the old code.
- D's phone log, turning: explained, not a reporting error. The player's Arcade car (controls.steerShape) turns
  about 100 deg/s at full wheel at 30 to 40 mph and peaks near 130 to 140 at 65 mph; AI and bench cars without
  steerShape turn 20 to 50. At 65 mph the peak doubles between 65 and 70 percent of the wheel (45 to 92 deg/s,
  starting car), where Corner hold lets the tires go. Not changed: handling is D's approved tuning. The report's
  "hardest turn g" is yaw rate x speed, so it overstates while the car rotates faster than its path bends.
- Seen, not fixed: with the opening mission's hint up, "Hold GAS. Floor it!" lies over the store's own hint
  inside a store; ENTER shows a car icon at a store counter.

Fourth pass (2026-12-31 16:10 UTC): brake calipers stand still. D approved on a card 2026-12-31 15:37 UTC
("Hold the caliper still"). render/calipersplit.js takes the caliper's triangles (brake red) out of the near
wheel at load; vehiclemesh.js draws them with a second instanced mesh, same place and steer, no spin, no
shadow draw. 27 of the Blender car models have one; the models are not changed. Cost on the opening street
(headless, 240 frames): 95.0 draws a frame against 92.3, triangles unchanged. Not measured on a phone.
Pictures: /mnt/project-files/detail-review/caliper/. Street pictures that show a wheel will differ on purpose
(needs a baseline proposal). `setCaliperStill(false)` draws the wheels as before.

## palmjacked.com on Cloudways (thread "Put game on palmjacked.com", 2026-12-31 15:45 UTC)
- Live and automatic: palmjacked.com serves the published release (0.58.118, commit 094bd495, verified
  02:50 UTC). Mechanism and hosting facts: `docs/PROJECT_MEMORY.md` section 14. Never edit the branch
  `palmjacked-com` by hand. PRs 487, 492, 494 merged.
- Verified on the live site with real reloads (`scripts/continue-check.mjs`, 8 of 8): Start shows, Continue
  during and after the opening. Not seen on a phone.
- Done 2026-12-31 15:40 UTC: D added the Cloudflare Response Header Transform Rule (`Cache-Control:
  no-cache, no-transform` for the host). Verified on the live site: every file carries it, and a second
  visit without the service worker re-asks the server for `game.js` (304 when unchanged). Not yet seen
  across a real release in such a browser; the first release after 0.58.118 shows it.
- Open, D decides: share links (`SPOT_URL`, src/core/spotcode.js) still point at the test site. Saves are
  per web address (nothing carries over from the test link or from www).

## Living streets: traffic and people where the player looks (thread "Make South Beach feel alive", 2026-12-30 15:20 UTC)
- Branch `claude/project-thread-9v3mbe`, base 0.58.116. D 14:26 UTC: "driving through a ghost town"; 14:27 UTC:
  busier on bigger streets, calmer on small ones, calm at the start. FINISH.md Living city F1 to F3 (PR 479).
- Measured headless (South Beach, the player's car at 13 m/s, cars and people in the picture with a clear
  line): the full 14 cars were alive and 0.8 in sight on Collins Avenue, none 43% of the time (Low: 8 and
  0.5, none 57%). Cause: spawns spread evenly over every street within 220 m, and a passed car lived until 280 m.
- Done, caps unchanged (tiers.js untouched): `traffic.js` `streetShare` (drivers take main roads 3x, collectors
  2x, small streets 0.35x), spawn score by class, `lineEdge` spawns 184 to 216 m down the player's own street
  scaled by `LINE_SHARE`, `BEHIND_M` 130 recycle behind a driven car. `peds.js` `AHEAD_W`, `BEHIND_W`,
  `RECYCLE_BEHIND` 70. Now: Collins 5.0 cars in sight, Ocean Drive 4.8, Low Collins 3.1, small street
  (Pennsylvania Avenue) 2.2; people on Ocean Drive Low 1.8 to 4.4. Tests `traffic-busy`, `peds-ahead`.
- The quiet first minute (`core/quietstart.js`): the hold with no moving car is 15 s, was 50 s (project manager's
  reading of D 14:27 UTC, calm not empty; separate commit, revert it alone if D disagrees). The other rules hold. Not seen
  on a phone. Open for the smoothness thread: more of the same cars and people are in the picture at once, so
  drawn calls while driving on Low need its measurement. Sound thread reads `game.peds.slots`: shape unchanged.
- Next in this thread: behavior (F2, F3): people reacting to the player, cars honking and pulling out.

## Car damage and paid repairs (thread "Add car damage and paid repairs", 2026-12-30 22:45 UTC)
- Branch `claude/project-thread-6612ws`, base 0.58.117. D: "Your car needs to get damaged, so you have to pay to
  repair it". New `src/core/wear.js`, `src/systems/repair.js`, `test/wear.test.js`; small edits in
  `entities/vehicle.js` (power by damage, was one step under 30 percent), `render/vehiclemesh.js` (clear and
  show dents), `game.js`, `core/save.js` (`progress.wear`), `ui/menu.js`, `core/menuhub.js`, `scripts/econ-sim.mjs`
  (repairs and a careless driver type).
- Proof: lint, `npm test` (3,033 pass), smoke, economy sim 12 seeds x 60 h with no violations. Careless driver
  pays 17 percent of earnings for repairs, a player who never watches a video 4 percent; the wishlist takes
  11.8 hours for that player (was 11.3 without repairs). Pictures: project files `car-damage/`.
- D chose "Make repairs dearer" on the card 23:15 UTC: 800 to 2,400 points (was 400 to 1,200). Open: the points
  thread's PR 462 touches `core/wallet.js`, `rewarded.js` and the pause menu (expect a small merge; repair prices
  read the car prices, so they follow 462). Not seen on a phone. Repair is a pause menu screen, not yet a place
  on the map. Version untouched: the release owner publishes.
- 23:05 UTC, same PR: a badly damaged car is scraped all over (`render/vehiclemats.js`, the damage branch only,
  no new material or draw call) and its tail shows the kept damage; the Garage screen offers Repair for the car
  driven in (`ui/explore.js`, not yet seen in a run). Visual regression decides on the shader change. After PR 462:
  read `listPrice` in `systems/repair.js` so the weekly special does not lower repair prices (economy thread).

## Points review before the store (thread "Fix points and rewards system", 2026-12-29 13:40 UTC)
- Branch `claude/project-thread-ywoamf`, base 0.58.111. D chose on cards 13:11 and 13:12 UTC: 2,500 welcome
  points for new games; a wreck loses half an unbanked run, not all.
- Done: `START_POINTS = 2500` (core/wallet.js), `WRECK_LOSS = 0.5` (core/flow.js), cloud `isFresh` accepts a
  welcome-only wallet, Points help entry (ui/menu.js). Lint, unit tests, smoke, economy sim pass. Details:
  `docs/ECONOMY.md` last section. No ads, billing, prices or version touched. Project manager thread told.

## Come-back and video features (thread "Fix points and rewards system", D 2026-12-30 04:51 UTC)
- Branch `claude/project-thread-ywoamf`, PR 462. D: build the stand-in video player, then (PM order) 1 videos at the
  moment of need, 5 next-goal prompts, 2 seven day gift ladder, 3 slower mid economy plus weekly special, house ads on
  billboards, 4 four week seasons. No expiry, no streak resets, no forced ads. Real billboard ads wait (D agreed).
- Done: live ads mode switched off (`-PpalmjackedAds=live`, needs D's AdMob ids, `docs/ADS.md`); stand-in player
  `src/ui/sampleads.js` (web test builds only, not the store build). Pictures: project files `video-ads/`.
- Done 2026-12-30: feature 1, videos at the moment of need (table in `docs/ADS.md`): Double it on the job card,
  Save your run and Free fill up cards (`systems/needoffers.js`, `ui/offercard.js`), the lawyer on the Busted prompt.
- Done 2026-12-30: feature 5, the next goal in the pause menu head (`core/nextgoal.js`); feature 2, the seven day
  gift (`core/gift.js`, `systems/gift.js`, `ui/giftscreen.js`, section in `docs/ADS.md`).
- Done 2026-12-30 (commits after 6c713d89, PM asked for these apart from features 1, 2, 5): feature 3, car prices
  (`carPrice`, `CAR_TOP`), weekly special (`core/special.js`); `docs/ECONOMY.md` "The long middle".
- Done 2026-12-30: the game's own ad board over Coral Motors (`core/housead.js`); `?day=` hook, used by
  `scripts/visual-regress/capture.mjs`. Known and not from here: the shop name signs are cut by a front's center fin.
- Done 2026-12-30: feature 4, four week seasons (`core/season.js`, season paints in `core/custom.js`), one Rewards
  tile in the pause hub for gift and season. All five of D's items and the board are built; waiting on checks, D's
  picture approval (pause menu) through the release owner, and D's try on the test site. Picture changes (pause menu
  head and Gift tile) go to D through the release owner's combined baseline proposal, not a baseline PR from here.

## Nine graphics and physics features (thread "Add nine advanced graphics and physics", 2026-12-29 01:10 UTC)
- Branch `claude/project-thread-d9z6kw`, base 0.58.106, PR 445. D's list audited against the code: in the game are
  hard-surface modeling, procedural architecture, traffic simulation, wet-surface shading, dynamic lights (six
  nearest lamps in the road shader). Partial: inverse kinematics (driver's arms only, `seatdriver.js armReach`),
  fracture, fire (sprites). Motion blur only behind `?look=real`.
- D 00:46 UTC: motion blur stays in the real-look switch until that look is smooth on a phone; fire with body on
  Normal and High, Low unchanged; no on-foot inverse kinematics.
- Done: 'chunk' props fracture into 2 to 5 pieces (`carparts.js fracturePlan`); fire body, fire-lit smoke and road
  glow at quality 1 and up (`blastplan.js FIRE_BODY`). No new draw call or program. Lint, test:ci, smoke pass.
  Picture: project files `fire-body/`. Not seen on a phone.

## Starter car is the Keyrunner (thread "Replace the ugly blue starting car", 2026-12-27 00:40 UTC)
- Branch `claude/project-thread-iqwchl`. D picked "Keyrunner, coral red" on a card 00:11 UTC.
- `STARTER_SPEC = 'keyrunner'` (src/core/wallet.js); Baywood paint rule now keyed on `OLD_STARTER_SPEC`.
  Free cars are not premium (src/core/carlock.js). Refund `keyrunner-starter`. Store scenes ocean-drive
  and tuning now show the Keyrunner. Unit tests, lint and smoke pass locally.
- Open: the opening still loans a Kestrel, which is the same body class as the Keyrunner, so the
  hand-back is less of a step down than designed; D not yet asked. Any visual baseline that shows the
  start car needs a proposal with this PR as the review.
- 03:00 to 05:00 UTC, after release 0.58.94 took 402 in and reverted it (release owner's note):
  - Job proofs (`scripts/seen/d5.mjs`) start the game in the Baywood Grand they were recorded in
    (`?autostart&startcar=baywood-grand`, automated runs only; the race bot met a red light queue 10 s
    sooner in the Keyrunner; not handling). Trading the car inside the proof shifted the street's
    random sequence and failed the race on the merge. D must be told (PR body).
  - Glass: the Asset Lab cars are closed painted shells with panes over paint. `tintGlassOverShell`
    (src/render/authored.js) makes whole panes over the shell opaque (uv.x = -1; vehiclemats.js keeps
    an opacity above 0.97 at grazing angles). Changes Keyrunner, Ember 428, Voltline GT, Pocket Coupe,
    Harbor Patrol only. Glitch Lab glass chase 14 h: 0.54 to 0.47 Normal, 0.55 to 0.48 Low (limit 0.5).
  - The player's own car keeps its stand-in body if its model lands after its first draw
    (`fallbackShown`). src/main.js asks for the start car's model first and holds the first picture
    for it (4 s at most). Glitch Lab `drivePage` waits for the player's car model.

## Duplicate and illogical effects sweep (thread "Remove duplicated and illogical effects", 2026-12-28 15:50 UTC)
- Branch `claude/project-thread-w9clg4`, base 0.58.103. D's report: glowing spots down a wet road by day.
- Cause: three lamp layers stacked on a wet road (baked lamp light, a mirrored lamp-map "glint" in the
  asphalt shader, the `lamp-reflections` smear mesh). Removed the glint (citypatch.js LAMP_LIGHT; one
  texture read less per asphalt pixel). Smears (lamps, neon, car lamps) now only in the dark
  (daynight.js `smoothstep(0.1, 0.6, night)`); headlight and tail throw on the ground follow the lamps'
  day rule (graphics.js `0.4 + 0.6 * night`); the rain's ring quads are not drawn where the ground
  shader already rings the road (Normal, High; `uRings`).
- Checked, no duplicate: lamp pool decals and car pool decals (already off when the ground shaders
  light themselves), cloud puffs (hidden), car paint skyline (mixed in, not added), contact blobs.
- Lint, unit tests, smoke pass. Pictures: project files `duplicate-effects-sweep/`. D approved the new
  night road 18:32 UTC; baselines for street-night, street-sunset, starter-night-rq, police-night-fq
  (all tiers) replaced through PR 437. PR 432.
- Rule for every agent: when a new system takes over a job (a reflection, light, shadow, ring), remove
  or switch off the older effect in the same change, and check it by day, at night and in rain.

## Standing rules (from D, 2026-12-20; approval rule 2026-12-27)
- **Approvals (D 2026-12-27 05:22 UTC).** The Director brief
  `docs/directives/Palmjacked-Director.md` is the workflow, with fewer
  approvals: verified web work merges and publishes without asking. D's yes
  is still needed for store releases, signing, spending, production ads,
  tracking, cloud activation, purchases and replacing production art or
  reference pictures. Minimal token use.
- Owner communication: `docs/OWNER_COMMUNICATION.md` (section 26). Every
  agent, every thread, every handoff.
- Campaign directive: `docs/directives/2026-12-20-master-engineering-directive.md`.
- Versions: development branches never change the version. The integration
  owner sets the next free version just before publishing, on top of
  `release/last.json`. PR titles name the work, not a version.
- Low budgets (130 calls, 120k triangles, 48 programs) are never raised.

## Stabilize for Google Play internal testing (thread "Stabilize game for Play testing", 2026-12-27 05:40 UTC)
Director brief `docs/directives/Palmjacked-Director.md`, "First assignment". Branch
`claude/project-thread-vr3umm`, base `d38b458` (0.58.94, code 260). PR 411, merge approved by D 2026-12-27 05:19 UTC (rides with the next release).
First-pass inventory (each item classified once; revisit only what a task touches):

| Item | State | Evidence or next step |
|---|---|---|
| Save recovery | live in 0.58.97, unit proof | `src/core/save.js` (`inspectSave`, `saveFailure`, guarded `saveProgress`), `test/saverecovery.test.js`. A newer save is never written over; corrupt text is copied to `rustwater.save.v1.bad`; the save a run started from is kept once in `.good` and read when the save is corrupt. Not yet proven: a browser run with a damaged save, cloud restore on a device. |
| Storage failure | live in 0.58.97, unit proof | `src/core/storageerr.js`, `src/core/photo.js`, `src/systems/economy.js`: only a full storage costs a photo; a failed save stays dirty and retries every 20 s; the warning names the real reason. |
| Sharing | recovery live in 0.58.97; outcome fix on the branch | `src/ui/fileout.js`: the app's share sheet opening is `'opened'`, never `'shared'` (Android does not report a send; photo mode said "Shared" on it), and a second tap while one share is on its way is `'busy'` (one sheet). Device check pending. |
| Starter | in progress elsewhere | PR 402 (thread "Start new games in the coral red Keyrunner"); not touched here. |
| Touch opening proof | proven headless, both phone sizes | `scripts/sb-opening.mjs` `touchRun`: clean start, PLAY tapped, GAS plus wheel both ways from both halves, then `touchMission`: the opening driven by fingers only for 100 s of game time (first corner, stages floor to lap3, never stuck), a crash and the way out by BRAKE then GAS, then Pause with GAS held and Resume. The game clock is stepped for everything after first movement. Open: a physical phone, and a real person's hesitation. |
| Bench validity | fixed on the branch | Cause of the 12/12 and 8/12 "missed" engine sounds in run 52042918627: the engine sound is built for several seconds after the unlock and the trials began before it was ready, so the probe read nothing. `scripts/feel-bench.mjs` now waits for it (90 s limit) and reports `audioProbe` (trials without a live probe are `unavailable`, never late). Local 60 Hz, 3 trials: engine sound 33 ms after GAS, 3 of 3. Software runner frame times stay separate from hardware. |
| Devices | blocked: needs phones | Issue 121; emulators cannot stand in. |
| Pacing | waits for device numbers | compare 30/45/60 only if hardware warrants it. |
| Measurement | local counts on the branch | `src/core/playlog.js`: this run's play, driving and on-foot seconds, first input and first drive (game time), counted events (pause, fail, reward, impacts, replay, photo) and share or save requests; in memory only, shown in the player's own report (`core/flightprobe.js` `report`). Unavailable without store reports or an approved SDK: installs, D1/D7/D30, whether a share was posted, crashes in the field. |
| Store claims | checked from the repo; device and bundle checks open | Verified in files (2026-12-27): target and compile SDK 36, min 24 (`android/native/variables.gradle`); the main manifest asks for no permission, `allowBackup` false, cleartext off; ads are `off` by default and the build accepts only `off` or `test` (`app/build.gradle:24`); About says no ads and nothing for real money (`src/ui/title.js:51`), privacy page says no purchases; README no longer says blood. Open before a Play upload: (1) done: `public/privacy.html` now says the bundled Play Games library is switched off, never starts and sends nothing (its init provider is removed in the manifest and the plugin starts it only when configured and turned on); update the page before cloud saves are turned on; (2) 16 KB page support, merged manifest permissions and Data Safety on the signed bundle; (3) screenshots against the live game. |

## Traffic cars never change body in view (thread "Show high-quality cars at all times", 2026-12-27 22:40 UTC)
Branch `claude/project-thread-1sqodi`, base 0.58.99. History: 0.58.99 (PR 419) let a car take its model the moment
it loaded; the owner then saw the change itself ("cars still switch skins on the go"). Now, in
`src/render/vehiclemesh.js`: models load through a priority queue (a car on the road first, `preloadFleetModels`
behind); a car drawn on its stand-in keeps it while it is in the picture and takes its model after 12 frames out of
it or past 60 m (`standInRelease`, called from graphics.js). `src/main.js` waits up to 5 s (the start car's 4 s
included) for the models of the cars on the map before the first picture and frees warm-up stand-ins. Proof:
`test/fleet-streaming.test.js`; headless 915x412: 7 of 7 map cars on their model in the first picture, time to a
running game unchanged (9.9 to 10.3 s against 10.3 to 10.5 s; 4x CPU 19.7 s against 19.7 to 21.3 s). Level shapes
agree (`scripts/lod-audit/consistency.mjs`: full to mid 1.3 to 1.9 % outline; its "near" column leaves the glass out
and reads 11 % wrongly). Neon halos: `src/systems/daynight.js` `fillHalos` sent the whole glow array once, and the car bulbs' own
range (`markAttr`) replaced that send when it came first; with the buffer already on the GPU (a warm-up picture
before the first frame, which the longer start wait makes the rule) no sign glowed (visual regression: street-night
and street-sunset, Normal and High). The car range now carries the halos until that send has gone out.
Open: parked cars made after the first picture can still start on a stand-in until their
model is in; not measured on a phone.

## Release record
| Field | Value |
|---|---|
| Live (verified 2027-01-02 00:40 UTC on the test site) | **0.58.127**, Android code 293, `93263712`, release PR 549: 547 (calm drive police fix, first part), 545 (come-back reminders in the Android app, E6; D "Start shipping it now!" 2027-01-01 21:50 UTC) and 548 (report load parts line). All six phones green. Play internal build run 53224383604. Before it: 0.58.126 (code 292, PR 544, verified 2027-01-01 22:38 UTC: 541 slower chase payouts, 543 report tags), 0.58.125 (code 291, PR 540, verified about 20:33 UTC: 538, 539 Save ZIP), 0.58.124 (code 290, coupe doors), 0.58.123 (code 289, legal pages). In checks: **0.58.128**, code 294: 552 at add25bd (lane speed is not running, a ram wreck and officers knocked out by a crash are driving offences; closes the two gaps the rates run 53215348021 showed) and 550 at 180237ed (privacy page: reminders section). PR 551 (economy documents from that run) is held: with its model.json the econ sim test fails (trap farm 94,900 against the 89,760 limit), the economy thread decides. Run Economy rates on the release head and read the new police trace and topSpeed per drive. |
| Publishing branch | `ccr-ab955321-f0bcru` (Check and publish workflow) |
| Earlier | 0.58.62 (PR 281: PR 280 review studio fix), 0.58.61 (PR 279: visual regression PR 266 + capture determinism fixes + PR 278 noon sun 66 deg, Low palm shadow frames), 0.58.60 (PR 277: PR 276 day sky, road wear), 0.58.59 (PR 270 batch), 0.58.56 (PR 263: Tern, Merlin, Cartway), 0.58.57 (PR 265), 0.58.58 (PR 267, published with the Glitch title test red; D kept it) |
| Rollback | tags `v0.58.x` |
| Held | none |

## Real walls (thread "Match Miami Beach to real streets", 2026-12-27 01:25 UTC)
- Branch `claude/project-thread-1avacw`. Owns `scripts/real-buildings/`, `src/world/facades*.js`, the wall layouts in
  `src/render/nightlights.js` and `facadeWalls` in `src/render/buildings.js`.
- D approved publishing on 2026-12-27 00:57 UTC. Needs a reviewed baseline proposal: buildings change color and windows.
- After the merge: one manual run of `Real buildings` on the publishing branch, so its scan cache serves every pull request.
- Next: more walls with real windows (232 qualify; trees and stepped fronts hide the rest).
## Real ground (thread "Match Miami Beach to real streets", 2026-12-27 22:00 UTC)
- Branch `claude/project-thread-1avacw`, PR 422. D approved publishing it, reference pictures included (2026-12-27 22:49 UTC):
  proposal `visual-baselines-proposal/52183394930`. Also in it: the city build speed test against release 0.58.94
  replaces the limit of 22 (D 2026-12-27), cars keep their ground shadow past the near level.
- Owns `scripts/real-buildings/`, `src/world/real*.js`, `cover*.js`, `parkdecks.js`, `src/render/covermat.js`, `garage` in
  `src/render/buildings.js`. docs/REAL_BUILDINGS.md "The ground".
- South Beach's streets have their measured widths; its ground, trees, garages and street furniture are the real ones.
  Other regions are unchanged (flags `cover` and `streets.realWidths` in `regions.js`).
- Needs D's approval with comparison pictures and a reviewed baseline proposal before it publishes.
- Side job: once the 15 % comparison has held steady on GitHub next to the old limit of 22, retire the old one.

## Speed feel (thread "Make driving feel fast and fun", 2026-12-27 00:40 UTC)
- Branch `claude/project-thread-1pq203`. D on 0.58.92: "Going at full speed feels like you're going slow ... missing its soul."
- Measured on D's street (report flag 4): at 77 mph the chase view stood 11.2 m behind the car (6.4 parked, 2.5 speed
  pull, 2.3 the follow's own lag) with the view 17 degrees wider: the car was drawn at 38 percent of its parked size.
  The speed lines were one still sheet at up to 0.6, not seen at 77 mph. The road buzz began at 78 mph.
- Done: `src/core/speedsense.js` (`pull` is now the distance as drawn and slightly negative, `pullTall` for bodies
  from 7 m long, deeper `drop`, `buzz`, `followLag`), `src/render/chasecam.js` (`carPull`, `shortBody`, `LOOK_SINK`,
  `MAX_BUZZ`), speed lines as three sheets taking turns (`src/ui/styles.js` `.rw-speedlines`, `src/ui/hud.js`).
  The heading lag (`camLagShare`, steering thread) is untouched. Pins moved on purpose in `test/feel.test.js`;
  `scripts/seen/feel.mjs` now asks for at most 0.3 m further back at 60 mph. Sheet: project files `speed-feel/`.
- Checked: lint, test:ci, smoke. Not seen on a phone. Frame rate is the thread "Fix choppy opening and gameplay on phone".
- D on the card 00:04 UTC 12-27: "Much quicker, about 70 percent". Done: `ARCADE_PUNCH` in `src/entities/vehicle.js`
  (the player's own car in Arcade: 1.7 times the drive force and driven-tire hold in forward gears; fades with the
  steering wheel to nothing at 0.8 of it and in any slide, so cornering, handbrake and power-slide tests are
  untouched). Sedan 0 to 60 mph 4.3 s (was 7.0), 0 to 80 6.9 s (11.8); sports 1.8 and 2.9. Top speeds, brakes, Sim,
  Real, traffic, police and AI unchanged. Pins moved on purpose: `test/pace-scale.test.js` (player's 0 to 30),
  `test/real-handling.test.js` (Real is now slower to 60 than Arcade). Not re-measured: mission pars, the seen bots.
- Next: D plays it once released. Owner communication rule applies.

## Parked cars stay in park (thread "Make crashes feel real", 2026-12-28)
- Branch `claude/project-thread-uh276j` (restarted from 0.58.105). D 2026-12-28: a struck parked car "keeps
  rolling ... it was initially in park so it should move but stay in park" (a rear hit at 40 mph rolled it 52 m).
- Fix in `src/entities/vehicle.js` stepVehicle: an empty car with `v.parked` and no controls holds `PARK_BRAKE`
  both ways and never takes reverse; a hit shoves it 4 to 7 m and it is at rest in about 1.5 s. A car the
  player jumps out of at speed still rolls on to its stop. Test in `test/shove-static.test.js`.
- Logic review (D 2026-12-28 "another review for things exactly like that"), same PR 436: any empty car at rest
  is in park (`v.atRest`; also no more reversing by itself when left in reverse); the tank breaks what a car can
  knock over and wakes drawn parked cars (`tank.js` wallCircle); explosions wake drawn parked cars and damage
  them (`combat.js` wakeCars). `test/world-logic.test.js`. Gunfire wakes a drawn car too (`combat.js` wakeShot, D said yes 19:01 UTC). Parked cars show
  no brake lights (`v.brake` 0 while in park; the visual compare had caught lit ones).
- Earlier, live since 0.58.87 and 0.58.88 (PR 375): mid-air hits bounce and tumble; a drawn parked car that is
  rammed becomes a real one (`parked.js` shoveStatic, `collision.js` CAR_BRK).
- Checked: lint, unit tests, smoke. The H1 step-time test in `test/spatial.test.js` fails on this container
  with and without the change (wall clock). Not seen on a phone. No version change.


## Streets that sound lived in (2026-12-30, D: "a ghost town")

- Branch `claude/project-thread-0sd1rq`, from 0.58.116. Touches `src/systems/audio.js`,
  `src/audio/streetlife.js`, `test/audio-life.test.js`, docs/AUDIO.md. Walkers speak near a slow player in
  their own voice, shout back at the horn and cheer a stunt. No new sound memory. Reads
  `game.peds.slots` and the `stunt` event; the "Make South Beach feel alive" thread owns people and
  traffic and was asked to emit events for new behaviors that should be heard.
- Music from the nearest cafe, bar or hotel terrace on Ocean Drive (`city.fronts`), a second radio player on
  the world bus. Next candidates, not started: venues off Ocean Drive, walkers' footsteps.

## Sound that holds when frames run late (A8, 2026-12-30)

- Branch `claude/project-thread-0sd1rq`, from 0.58.114. Touches `src/systems/audio.js`, two lines in
  `src/core/flightrec.js` (the report's `audio:` line), `test/audio-pause.test.js`, docs/AUDIO.md.
- D's second phone on 0.58.114: 505 dropouts in 10 minutes, code not compiled. Changes: twice the output
  buffer and a lighter sound (no reverb, no oversampling) on slow code; the lighter sound after three counted
  dropouts in 10 s on any phone; repeated parameter moves no longer sent. Lab cannot reproduce dropouts:
  judge by the next phone report's `audio:` line (underruns, `slow code`, `lighter sound`, `asked 100 ms`).
- Owner communication rule (docs/OWNER_COMMUNICATION.md) applies to any handoff from here.

## Exciting, varied sound (thread "Make game sounds exciting and varied", 2026-12-27 02:40 UTC)
- Branch `claude/project-thread-0sd1rq`, from 0.58.92 (b4eb96f). D 2026-12-26: waves repeat, the helicopter is not
  real, a car at speed repeats, people make no noise, make it fun. Owns for now `src/audio/` (new `lifesounds.js`,
  `surfwaves.js`, `combo.js`, `streetlife.js`), `src/systems/audio.js`, `scripts/audio-life.mjs` (new, in the Audio
  lab), `test/audio-life.test.js`; one line in `src/systems/flow.js` (a lost tier emits `ui` with `flowDown`).
- What and the numbers: docs/AUDIO.md "Alive and not repeating". No version change, no picture change.
- Not heard on a phone by anyone. Samples for D: `/mnt/project-files/sound-life/`. Next: D's ear decides the
  levels (shouts, murmur, waves, reward note); then tire squeal in a clean slide and the idle level (older list).
  Owner communication rule: `docs/OWNER_COMMUNICATION.md`.
## Assignments (Claude threads unless marked)
| Directive group | Owner | State |
|---|---|---|
| 1 Blender continuous body construction, 2-4 vehicle families | "Rebuild every vehicle with Blender kit" (PR 256 SUV family, lab only) | working; engine first, representative families before mass regeneration |
| 5 materials, glass, lighting; 7 distance levels (Low glass, title hitch) | "Fix choppy opening, faded car, sluggish feel" (PR 253) | working on the Glitch title test |
| Blender Lab car levels, round Low traffic wheels | "Make the game look better with Blender" (PR 252) | working |
| 11 South Beach environment | "Match visuals to reference videos" | 0.58.49 to 0.58.54 live; PR 258 CC0 texture and sky library under evaluation |
| 8 performance savings (Low headroom, about 15% goal) | integration thread (this one) | starting: measurement first, no budget changes |
| 16 integration, release, shared docs; repo housekeeping review | integration thread (this one) | active |
| Audio headroom (PR 231) | unowned | open since 2026-12-18 |
| Codex | independent review of shortlisted candidates and the directive's engine questions | on request |

## Vehicle candidates
Coupe generator (PR 310, branch `claude/project-thread-t84a3a`, thread
"Rebuild Kestrel, Redtail and Marlow cars"): D approved Kestrel and Redtail on
2026-12-22 14:33 UTC ("Others approved"); both promoted on that branch
(headers cite `docs/approvals/<car>-coupe-08e0123.jpg`). Marlow: first drawing
rejected ("ugly"), redrawn as a fastback, approved on the card 15:21 UTC and
promoted (`docs/approvals/marlow-coupe-6ea95a5.jpg`). Visual baselines for
sports, muscle and compact need a proposal at release.
Index and verdicts: `docs/VEHICLE_REVIEW.md` on PR 215's branch
(`claude/project-thread-lylb80`). Approved and promoted 2026-12-20: Tern
Roadster, Merlin RS, Cartway. Held: Brigham, Surfline 24, Wake Dart, Gator
Copter, Avenel, Marlow, Ironbark. Rejected for more engineering:
Kestrel, Redtail, Keyrunner, Ember 428, Voltline GT (production is better;
do not regenerate unchanged).

## File ownership (one owner at a time)
| Files | Owner |
|---|---|
| `scripts/blender*/`, `scripts/vehicle-lab-v6/`, `scripts/craft-lab-v6/`, fleet workflows | Blender fleet rebuild thread |
| `src/render/vehiclemesh.js`, `vehiclemats.js`, `graphics.js`, glitch lab | opening and glass thread (PR 253) until it merges |
| `src/render/lablod.js`, `lodpack.js`, `scripts/blender-lab/` | Blender Lab thread (PR 252) |
| `src/render/frontmesh.js`, `citypatch.js`, `textures.js` | reference videos thread |
| `src/render/authored.js`, `labcraft.js`, `src/render/models/` promotions | integration owner (promotions only after D's approval) |
| person meshes, `pedanim.js`, `peoplestyle.js`, `scripts/people-lab/` | characters (no active thread) |
| `package.json` and Android versions, default branch, this file | integration owner |

## Pending pull requests
| PR | What | State |
|---|---|---|
| 254 | vehicle promotions, 0.58.55 | checks green except the shared Glitch title test |
| 253 | Low glass, blue starter, title hitch | working; title test 172 ms vs 150 |
| 252 | Blender Lab levels, round Low wheels | working |
| 256 | SUV family on the Blender kit (lab only) | working |
| 258 | CC0 texture and sky library (lab) | evaluation: licenses, sizes, mobile cost |
| 231 | radio headroom | unowned, open |
| 215, 206, 203, 186 | review sets and lab generators | lab code merged into 254; close after 254 publishes |
| 127 | integration candidate | QA only, never merge |
| 1 | Google Play Billing | parked by D |

## Blockers
- Releases wait for every check green, Glitch Lab included (D, 2026-12-20).
  None open: the Glitch title test is green from 0.58.59.

## Awaiting owner approval
- None open. New candidates reach D only after Claude's rejection pass and
  Codex's review, in one package (`docs/OWNER_COMMUNICATION.md`).

## Queued (Section 12, not assigned yet)
- Instanced distant traffic: one draw per model for the L2 shells instead of
  one per car. Low Downtown at night after the day view is 133 of 130 calls
  (a taxi beside the lens at full detail plus distant cars, 1 call each).
  Held by the coordinator until the title fix and SUV work settle (vehicle
  rendering is changing). Downtown is outside the launch map. The
  `views` job in pages.yml reports every Low view; add `--check` once
  this view is under.

## Next engineering priorities
1. Blender engine: continuous body shells, proven on one representative
   family before regenerating others.
2. Distance-level identity and Low glass (PR 253, 252).
3. Low headroom: measure calls, triangles and programs per system at the
   Ocean Drive start, then cut shared materials and duplicate programs.
4. Repo size: `docs/preview` (about 415 MB) out of the routine checkout,
   proposal to D before any deletion.

## Real-look test switch (thread "Prove realistic graphics on one block", 2026-12-25)
- 2026-12-28: D (0.58.105 phone, ?look=real): "simply wow" but choppy. Follow-up PR: cost adapts
  (`LEVELS`, `?level=1..4` holds one), and the feedback report now says `real look: ...` (flightprobe,
  flightrec, one line each). Device frame rate with the look on is still unmeasured.
- Branch `claude/project-thread-il59pc`. Owns `src/render/reallook.js`, `scripts/real-look/`, `public/real/`.
  Touches `src/render/graphics.js` (a few lines in `renderFrame`). No version change.
- Only with `?look=real` (`&wet=1` for a wet street): contact shade, CC0 asphalt grain, screen-space
  wet reflections, bloom, sharpen, grade. A chip shows fps and toggles it.
- 2026-12-29: D chose one clarity pass despite the freeze (no motion blur or vignette, sharpen,
  lift shade; off when the game steps down to Low). Nothing further is approved for the look.
- 2026-12-29: D approved a second switch, `?look=sharp` (card "Build the sharp version"): photo road
  and plaster detail and a damp-road shine inside the city shader (`citypatch.js`), no extra pass,
  program or draw call. Test switch only; phone frame rate unmeasured.
- D approved publishing it as a hidden test switch. Not approved as the default look. Frame rate not
  yet measured on a phone.
