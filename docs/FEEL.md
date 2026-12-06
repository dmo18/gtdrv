# Game feel and play intent (owner interview, 2026-12-04)

Answers to 32 questions. Where two answers pull apart, the decision is noted.

## Driving and camera
- Handling: mix by car type (sports twitchy, trucks heavy, muscle loose), arcade base, forgiving.
- Speed sense: faster than real life (60 mph should feel like about 100): camera pull back, speed lines, wind sound.
- Crashes: bouncy and forgiving; big hits dent and smoke; wreck only on real smashes.
- Camera: behind the car, low and cinematic, swings into turns. First person stays a toggle.
- Touch: big simple controls, assists on by default.

## First minutes
- A guided intro mission (Q4) and a highlight reel in the first 60 seconds: fast car, a jump, a siren chase, an explosion, all optional (Q27). DECISION: one short guided intro that IS the highlight reel, skippable, starting on a quiet street (no full traffic).
- Sessions are 5 to 15 minutes: always something to do next.

## What you do for hours
- All four: free roam chaos, jobs and missions, collect and customize cars, stunts and secrets.
- Reward: power fantasy (stronger cars, bigger weapons).
- Light story: a rival crew and a few big set pieces, text cards only, no long dialogue.
- Weapons: arcade, punchy, auto-aim help. Violence: cartoon action, red burst, bodies fall, no gore.
- Police: fun chases you can escape or fight; five stars (police, helicopters, SWAT, military).
- World reacts a lot: pedestrians flee, honk, call police, react to sirens. Traffic and people are smart and lively (lanes, signals, honking, dodging).
- Failure (Hard mode): quick respawn, small points fee, keep your cars.

## Look and sound
- South Beach: sunny neon vacation, pastel Art Deco, palms, ocean, neon at night.
- Cars: as realistic as the phone allows. DECISION: Normal and High tiers get the realistic cars; Low keeps simpler paint and fewer parts to hold the Low budgets (48 programs, 120k triangles).
- Day and night cycle with weather, settable in the menu.
- Audio: strong engine, tire and city sound, plus radio stations.
- HUD: minimal (speed, minimap, wanted stars, one big context button), expands when needed.

## Vehicles
- All matter: cars (sports, muscle, luxury, trucks), motorcycles (new), boats and jet skis, helicopters and planes.
- Customization: full tuning like a racing game (paint, wheels, body kits, performance).

## World, progress, sharing
- Dense, alive South Beach with short trips. Causeways to the mainland come later.
- Auto-save always; level and cars owned on the menu.
- Sharing: photo mode and replay clips; crazy physics moments and explosions. Leaderboards and daily challenges need a network, so not now.
- Dealbreakers: glitches and cars popping in, slow or choppy frames, boring or nothing to do.
- Testing: 3 things to try per release plus a built-in "send feedback" that saves a small log of the last 20 seconds (glitch data).
- One phrase: arcade city chaos with real-city charm.

## New items this adds to the backlog
Motorcycles; full tuning; photo mode; replay clips; five-star heat with SWAT and military; feedback log of the last 20 seconds; guided intro; story cards with a rival crew; causeways later.

## Where it lives (first pass, 2026-12-04)
Handling by car type: `src/core/feelprofile.js`. Speed sense: `src/core/speedsense.js`. Tuning (capped at the best stock car, never past the bands): `src/core/tuning.js`, tests `test/tuning.test.js`. Tests: `test/feel.test.js`. Proof in the running game: `npm run seen -- feel`. What is still wrong: `docs/STATUS.md`, "Game feel".
