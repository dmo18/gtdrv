# Economy (0.58)

Owner: Agent 4 of the v0.58 campaign. Pure logic in `src/core` (wallet, offers, fuel, ammo, rewarded); systems in
`src/systems` (wallet, fuel, ammo, adctx). No real ads or purchases: the shipped provider is `createNoAds()`.

## How the rates were measured

1. `node scripts/earn-rate.mjs --seed N --json docs/economy/drive-seedN.json` drives the real game (headless Chromium,
   South Beach, 1/60 s steps on the game clock) for 10 simulated minutes per style on the traffic driver's seeded
   lane path. It records the banked lifetime score, points by reason, meters and fuel. Seeds 1 to 4 are committed.
   - cruise: the path at traffic speed. spirited: 1.6 times that speed, capped at 34 m/s.
2. `node scripts/earn-model.mjs --rates docs/economy/drive-seed*.json --json docs/economy/model.json` adds the
   activities from their own pay code (South Beach jobs through `jobPay`, fare streaks through `farePay`,
   encounters from `PAY`) and plays 400 seeded 15 minute sessions per player type.

About 2 minutes of CPU for all 4 seeds. Rerun both after any change to scoring, flow, police or job pay, then update
`MEASURED` in `src/core/wallet.js` (a test keeps the price rate and the fuel rule tied to it).

## Results

| Player type | Points a minute (median) | 10th to 90th percentile | Tank lasts (min) |
|---|---|---|---|
| Casual: just drives, obeys the lanes | 113 | 113 to 113 | 21.7 |
| Relaxed: drives, takes some encounters | 159 | 115 to 199 | 22.4 |
| Typical: drives hard, jobs, fares, encounters | 368 | 286 to 421 | 20 |
| Grinder: back to back jobs and fares | 513 | 412 to 577 | 24.1 |

Driving measured in the real game: cruise 113 (14 to 208), spirited 329.5 (220 to 839) points a minute over 8 runs.
A full refill costs 500 points: 20% of what a casual player earns on that tank, 7% for a typical one.
One-off discoveries (3 garages, 6 secrets, 3 hidden spots): 10750 points.


Findings:
- Lawful cruising earns very little (14 to 208 points a minute). Most of it comes from police escapes after accidental
  bumps. Points come from stunts, near misses, chases and activities, as designed.
- Only 3 of the 6 South Beach jobs build on the current South Beach data (taxi, race, getaway). Valet, delivery and
  photo find no fronts, so the model uses the 3 that build.
- The same seed earns differently on different machines (seed 1 cruising: 72 locally, 82 on GitHub Actions; driving
  hard: 591 and 255). Traffic and police are not machine deterministic under this autopilot, so the rates pool 8 runs:
  seeds 1 to 4 locally (`drive-seedN.json`) and on CI (`ci-drive-seedN.json`, run 49807604377). Treat any single run as
  one sample.
- A 16 km tank lasted 22 to 35 minutes at the measured speeds (8 to 15 m/s on average, not the 15 m/s assumed), so it
  was over the approved 15 to 20 minute pilot.

## What changed

| Item | Before | After | Why |
|---|---|---|---|
| Price rate | 300 points a minute, assumed | 250, the typical p10 (286) rounded down to 50 | 9 in 10 typical sessions earn at least this |
| Full tank | 16 km | 12 km | 15 min driven hard, 22 min cruising |
| Full refill | 3,000 points | 500 points | 3,000 was 119% of what a casual player earns on a tank. Now 20% casual, 7% typical |
| Job pay | 3 to 6 minutes of the assumed rate | fixed 900 to 1,800 (same numbers) | the measured rate depends on it, so it must not move with it |
| Weapons, outfits, cars | rule at 300 | same rule at 250 (5 minutes to 2 hours) | about 17% cheaper |
| Tuning and kits | unchanged | unchanged | level 1 is 11 minutes of typical play, level 5 is 109 |

Added:
- Prices for the v5 models. The seven the 0.58 showroom sells (PR #129) are listed; the rest are in `UNLISTED`.
- Sunchaser, Tidewinder and Night Heron are achievement rewards only (owner decision, 2026-12-16). They have no
  price and no video path. `core/rewardcars.js` reports progress toward each from the adventure that awards it (the
  South Beach one when there is one) or a story grant, for the showroom's locked preview.
- Optional video unlocks (`VIDEO_KEYS`) go to advanced cars (Causeway XL, Ember 428, Voltline GT, Keyrunner) and to
  the Pearl, Chrome and Gold wheels looks. Each takes 2 to 10 videos at 5 a day, its progress is kept across days,
  and the points price always works too.
- Medal looks (Pearl, Chrome, Gold wheels) can also be bought. Medals still open them free. Candy stays a gold-medal
  prize.
- Ammo reserves (`core/ammo.js`), for the player only. Reloads draw from the reserve, and one-round weapons use one
  round each. A bought gun comes full. Refills: points per gun or for all guns, or one video for all owned guns. The
  pistol's reserve refills free, one round every 10 s, up to 24. NPCs stay unlimited.
  - A v0.57 save gets full reserves for every gun it owns.
- Rewarded videos (`core/rewarded.js`):
  - Placements: fuel-refill, ammo-refill, unlock, double-reward, repair and nitro. Repair and nitro have no game
    system yet.
  - Each placement has a daily limit and a cooldown in game time. A new day starts at zero, and there is no
    penalty for missed days.
  - One-time claim ids: a doubled reward can't be claimed twice, even after a reload.
  - `fromCallbackBridge`: a native bridge's duplicate callbacks grant once.
  - `resetLedger`: drops a video that never answered.
  - Videos are blocked in the testing profile and while wanted.
- Doubled rewards pay spendable points only. The lifetime score, records and medals stay what play earned.

## Interface for presentation (stable)

- `game.wallet.offer(key, out?)` returns `{ key, kind, price, state: owned|free|affordable|short|locked, short, lock,
  videos: {need, have}|null, earn }`. `earn` is set only for the three achievement cars, as
  `{ id, name, done, total, earned, text }`; otherwise it is null.
- `game.wallet.purchase(key)` (also `buy`) returns a BUY_ code.
- `game.wallet.videoUnlock(key)` and `game.wallet.doubleReward(claim, points)` return a Promise of an AD_ code
  (`limit`, `claimed` and `owned` included).
- `game.fuel.view()` returns `{ percent, low, critical, empty, price, affordable, video: {offered, left, waitS},
  can: {ready, waitS, fill} }`. It is filled in place, with no allocation.
- The `fuel(percent)` event fires when the whole percent changes.
- `game.ammo.view(id)` returns `{ rounds, max, price, allPrice, video }`. Also `refill(id)`, `refillAll()` and
  `refillWithVideo()`.

## Outstanding

- No UI yet for ammo refills, video unlocks or double rewards. That is the showroom and HUD work (Agent 5); the
  calls above are ready. The Fuel screen only gained the limit message.
- World ammo pickups: placement is content work. `addRounds(ammo, id, n)` is ready.
- Repair and nitro need game systems before their placements mean anything.
- Encounter take-up and job skill in the model are assumptions (documented in `scripts/earn-model.mjs`). Measuring
  them needs scripted job runs in the browser.
- No physical-phone measurement: these are emulator and game-clock numbers.
