# Everything the owner has asked for

Written 2026-12-04 from the full chat record. Wording is kept close to the owner's. Status is from the project records; where the owner has said it is still broken, that wins.

Status marks: OK = owner has not complained since, PARTLY = built but the owner reports problems, BROKEN = owner says it does not work, NEW = just reported.

## 0. What the owner reported most recently (NEW, 2026-12-04)
1. The car jumps: about 5 feet ahead, then 5 feet back, while driving.
2. Four wheels appear first, then the car builds around them (parts pop in).
3. People jump in front of the car.
4. It feels like driving really slowly.
5. The car looks bad. The graphics are horrible.
6. The user interface is horrible: menus are cramped and ugly, not like a nice game.
7. Cannot find how to get to the stores.
8. Cannot tell how to use the maps. Not intuitive.
9. The game starts in the middle of full traffic.

- 2026-12-11: "The share button only happens when the clip finishes playing... You should be able to share as soon as you do the clip. Also, it's only a share, not a download. It needs to be both, especially when it comes to a video." (DONE in 0.48.0: SHARE and SAVE side by side on the replay, the highlight chip and photo mode from the first frame; the clip records as the replay opens and a tap while it records goes out by itself; SAVE downloads in Chrome and saves to the gallery in the Android app.)
- 2026-12-10: "I see no share button." (DONE in 0.47.0: the replay's button always reads SHARE, SAVE without a share sheet; the highlight chip has its own SHARE.)
- 2026-12-10: buttons "feel so fat, thick and 80s ugly", wants a modern AAA look. (PARTLY in 0.47.0: slim pass on HUD, menus, replay, chip and the hidden minigame; waiting for the owner's eye.)
- 2026-12-09: a full reset button, hidden in About (DONE in 0.23.0: tap the version line 5 times).
- 2026-12-10: the same 5 taps also unlock a map teleport: tap anywhere on the full map, then TELEPORT (DONE in 0.45.3).
- 2026-12-09: "Steering still stinks. You turn the wheel and the car still doesn't turn enough. It needs to be a lot more responsive." (PARTLY in 0.23.2: full lock at about a third of the old thumb turn, quicker wheels.)
- 2026-12-09, after trying 0.23.2: "Turning still sucks especially at high speed." (DONE in 0.23.4: the full-wheel turn at 55 mph and up is 20 to 50 % harder; not yet tried by the owner.)
- 2026-12-09: "Make gameplay and driving feel great" (steering at high speed). (DONE in 0.25.0: a hard steer from 51 mph becomes a power slide; the nose turns about twice as far in the first half second. Not yet tried by the owner.)
- 2026-12-09 18:49 UTC: "Steering, especially at high speed, is a mess. Trigger happy and impossible to control." (FIXED in 0.31.5: wheel full at 50 degrees, not 34; the soft middle is back; the power slide starts only past 60 percent of the wheel and is smaller. Not yet tried by the owner.)
- 2026-12-10 02:24 UTC: "The car still doesn't feel like you're driving a real car. The steering, the handling, the way it grips to the road doesn't feel like a real car. It feels like a joke, like you're playing Roblox." (FIXED in 0.39.0: new Real handling, now the default. Road-car grip, tires that slip and let go gently, weight that shifts, smoothed steering that narrows with speed, stability control. Arcade stays in Settings. Not yet tried by the owner.)
- 2026-12-10 04:20 UTC: "And steering is fucked again." (FIXED in 0.41.3: Real answered the wheel too softly and late; now linear, about twice as quick, stickier tires, full town lock. Not yet tried by the owner.)
- 2026-12-10 00:38 UTC: "There's a glitch in 35.2 that if you pause to go into the main menu, when you go back into the game, there's no more audio." (FIXED in 0.36.1: a pause only turns the volume down; the audio never stops. Not yet tried by the owner.)
- 2026-12-10 02:20 UTC: "I drove along the beach and was able to actually drive into and through all the umbrellas. Instead of hitting them and then flying off, they just went right through my car." (FIXED in 0.38.2: umbrellas, lounge chairs and coolers knock flying at any speed, with a thud and Smash points; on foot you still walk past them. Not yet tried by the owner.)
- 2026-12-10 02:59 UTC: "Maybe Beach is the first map, but there's really no place to drive boats or fly airplanes. I don't see any helicopter anywhere. I don't see planes anywhere. I don't see tanks anywhere." (DONE in 0.40.0: on South Beach a seaplane now waits beside the boats at Lummus Landing, the helicopter in Lummus Park, jet skis and a speedboat at a new Indian Creek Dock and a film-set tank on the Collins Park backlot, each with a map icon; craft show as icons on the minimap and a one-time line says where the nearest are. Seaplanes parked out of reach on foot fixed. 0.43.0: the map now reaches west to the real Biscayne Bay shore, with Sunset Harbor Marina (boats and a second seaplane) and open bay water to cruise. Not yet tried by the owner.)
- 2026-12-10 02:58 UTC: "As you're driving down the street, you see cars appear and disappear, just glitching in and out of frame. When the game first starts, you're stuck in traffic with cars directly to your left and right actually stuck onto you. This shouldn't happen anywhere in the game." (FIXED in 0.41.2: cars are only made or taken away out of sight; every start clears the cars round your car; no car is ever put down on another. Not yet tried by the owner.)
- 2026-12-09 20:07 UTC: a hidden spot at Shaare Ezra, 945 W 41st Street: when you enter, you play Forshay Minyan Rush. (DONE in 0.33.0: ENTER at its door on 41st Street opens the minigame, Leave returns; counts as a hidden spot. Not yet tried by the owner.)
- 2026-12-10 12:19 UTC: "make the hidden foshay game more like the actual game, graphics and control wise". (DONE in 0.45.1: the main game's floating stick and round glass buttons, glass HUD pills, Palmjacked light and palms. Not yet tried by the owner.)

## 1. The product
- A fun driving, boating, flying and combat game for a Galaxy S24 Ultra (Chrome, landscape, touch): "more GTA and Gran Turismo combined". Later an Android app, maybe Apple. Must work on any Android phone less than 4 years old.
- Quality good enough to go on the Play Store (build it that way now, release later).
- Fun and relaxing first: not having to earn coins. Money and points exist in the game but are free. Start with a billion points. Weapons are locked until bought (PARTLY: bought weapons did not show, fixed in 0.16.0, not seen by owner yet).
- You cannot die by default (a Hard switch exists). Violence allowed, no dismemberment, no adult content, no long dialogue.
- Everything US American English and US units. Nothing British, including the cars.
- Offline, no ads, no real money purchases. Privacy email stays a placeholder.
- Show a version number everywhere it helps (splash screen too); bump it every release; publish often so the owner can test as work goes on.

## 2. Looks
- Graphics are "CGA", must be "SVGA" and then market quality (BROKEN per latest report).
- Cars look clunky, square, British, like boxes. Want smooth, recognizable American cars, trucks, basic, luxury and sport (BROKEN per latest report).
- Boats, planes, tanks look toy-like; want realistic (PARTLY).
- Night lights and graphics are bad; police helicopter lights look horrible (PARTLY, rebuilt in 0.16.0).
- Visuals laggy, unclear, pixelated (see section 0).
- Shadow must not follow a car in the air over a ramp.
- Dashboard and first-person views are bad (first person rebuilt in 0.16.0, owner has not tried).

## 3. The map and the city
- Real Miami map (south Florida), real street and landmark names. Start in South Beach.
- Landmarks must look like the real buildings: Kaseya Center, Fontainebleau, Eden Rock, Shaare Zedek (the owner wrote Shaare Ezra) and the rest. The Kaseya steps must be climbable.
- Streets: proportional, lined up, continuing, laned properly, sensible widths, no grass or light poles in the road, no stray lines (BROKEN, repeated many times).
- A city block must feel as long as it really is; time, travel and blocks driven must feel real.
- No lots or sidewalks full of cars; no cars parked inside buildings.
- Not a "vast empty wasteland"; keep the old invented island as a second map.
- Split the map into pieces so the phone can handle it.

## 4. Driving feel
- Steering, handling, turn radius accurate; wheel too loose, cannot turn sharp at speed; fishtail not realistic (BROKEN several times, handling reworked, latest report says slow and glitchy).
- Two modes (Arcade and Sim), accurate steering and braking.
- Handbrake always visible. Turbo/boost/afterburner.
- Enter button inactive until you can get in; exit while moving.
- Obstacles must be real: no driving through light poles, walls, sea walls, buildings; cars must not go through the ground.
  - 2026-12-09 (PARTLY, fix in review): "Cars can still go through buildings and other cars." A car shoved by another car now stays out of walls, fast cars meet instead of passing through each other, buses and trucks have no gaps in their bodies.
- Car must not blow up too easily or kill you by bumping a walker.
- Switch weapons while driving; hold the swap button and drag to pick.

## 5. People, traffic, police
- Stealing a car: the driver comes out and falls to the ground. Keep your stolen car when you leave and come back.
- People act smart: do not walk through cars or buildings, do not jump in front of you, walk at a steady pace.
- Police work together and really pursue; you can kill a cop; no siren sound when nobody is chasing you; siren on means people get out of your way (c2 siren and c3 police proofs still open).
- Drive police cars, ambulances, fire trucks, garbage trucks, with working sirens.
- Cops, helicopters you can fly, fighter jets, tanks to steal.
- Being pulled over or busted must not reset everything or send you back to the start line (NEW, 2026-12-09; fix in 0.23.1).

## 6. Combat and fun
- Bombs, missiles, grenades must hit and destroy targets. Things that blow up disappear or break into pieces. People shot fall and die, blood, no dismemberment.
- Unlimited ammunition. Sticky mines you throw, stick to things, and detonate by button, more mines means a much bigger blast, almost nuclear (built in 0.16.0, not yet tried by the owner).
- Police shootouts and chases. An easter egg ("not a submarine"; owner said surprise me). Features from other great games.

## 7. Menus, map, controls
- Less busy interface; buttons that expand and shrink; redo UI, settings menus and buttons ("hideous"; now "cramped and ugly") (BROKEN).
- Map is confusing about where you are, which way you face, where you are going; GPS does not work right (BROKEN).
- A screen arrow pointing to the mission target.
- Controls to adjust time. Respawn button (works properly). Reload button works (owner 2026-12-09: reload does nothing, respawn must work; fix in 0.23.1).
- Volume controls: master and music must work separately; do what other games do. Music: radio (built in 0.16.0, never heard by owner). Harsh, crackly audio fixed.
- Stores/shops reachable and obvious (NEW, 0.16.0 shops exist but are plain, owner cannot find them).

## 8. Features the owner approved
- 1 to 5, 9, 10 from the first list; garages and adventures to discover areas; points not a wallet; A, B (with basic, luxury and sport cars), C, D, R; not E (Android app build, not approved). Shops, phone, jobs, radio, first person, night, building fronts, mines, quality tiers (all built in 0.16.0, none tried by the owner yet).
- Two-device LAN question (answered earlier).
- 2026-12-09: visual upgrade (realistic cars, Art Deco building fronts, varied pedestrians, road and beach textures), player car first (IN PROGRESS: part 1 in 0.24.0). Keep 1 billion starting points.

## 9. How the owner wants the work done
- Use the kickoff skill, status blocks, and keep going without stopping.
- Cap 14M delegated tokens; Fable heavy, then Fable only for 18 hours; at most two helpers at once; do not waste quota; do not stop without saying so.
- Test long drives where the car and roads glitch. Prove fixes in the running game, not only in tests.
- Plain explanations of any decision needed, with consequences.
- 2026-12-09: "The run button doesn't make him run." (DONE in 0.25.1: RUN is the full run whatever the stick's reach, 20 s of breath. Not yet tried by the owner.)
- 2026-12-10: "Steering is unusable. You turn the wheel all the way, but you still can't clear the corner." (DONE in 0.45.6: corner assist in Real holds a speed the full wheel can turn; test/city-corner.test.js. Not yet tried by the owner.)
- 2026-12-10 22:19 UTC: "Steering is still not enough. Need to turn on a dime if needed." (DONE in 0.46.4: town grip, tighter corner assist and a handbrake pivot in Real. Full wheel at 30 mph turns 90 degrees in about 5 m instead of 9 to 10 m; handbrake plus full wheel swings the car round in about 0.6 s. test/tight-turn.test.js. Not yet tried by the owner.)
