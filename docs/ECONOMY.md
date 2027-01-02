# Economy (0.58)

Owner: Agent 4 of the v0.58 campaign. Pure logic in `src/core` (wallet, offers, fuel, ammo, rewarded); systems in
`src/systems` (wallet, fuel, ammo, adctx). No live ads or purchases: only a test build of the app has a video provider (`docs/ADS.md`).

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
- Prices for the v5 models. The ten the showroom sells are listed (seven from PR #129; Vesper GT 30,000, Outlaw 728 26,300 and Harbor Patrol 20,000 on the owner's word, 2026-12-25); Solstice RS is in `UNLISTED`.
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

## Loaned cars (2026-12-22)

Rules in `src/core/loaner.js`, the running game in `src/systems/loaner.js`.
- Opening: a new game drives Check-In in the Kestrel (`LOANER_SPEC`, the dearest car on sale) on loan. The clock
  holds while the mission runs and a crash ends nothing. With a result the car goes back where it parked; stepped
  aside, it has 60 s more, then loses power until pulled over. The player's own starter is brought to them. Lent once.
- Test drives: any car on sale and not owned, 120 s. The first of each model is free; after that one optional video
  (placement `test-drive`, 6 a day) or points (3% of the car's price, at least 300: 900 for the Kestrel). A video
  that is closed or cannot play charges nothing and the button then offers the points price.
- A loaned car is never saved, never in the garage list and never one of the three achievement cars.
- The Kestrel joined `VIDEO_KEYS` (10 videos at 5 a day, or 30,000 points), so the car the opening shows can be
  worked back to both ways.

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

## Player-type simulation (campaign 2)

`node scripts/econ-sim.mjs --seeds 12 --hours 60 --json docs/economy/sim.json --md docs/economy/sim.md` plays nine
seeded player types second by second through the real code: wallet buy and spend, fuel burn and the free can, ammo,
`watchForReward` with a fake provider, and a `sanitizeProgress` save round trip after every session. It reports at
15 minutes, 1 hour, 5 hours, 20 hours and 60 hours of play. It runs in about 2 seconds and exits 1 on an invariant
break. The CI workflow is "Economy simulation". `test/econsim.test.js` runs a 5 hour version in `npm test`. Earning
comes from `docs/economy/model.json` (driving is measured, activity take-up is assumed, as in earn-model.mjs).
The model now has all 6 South Beach jobs (valet, delivery and photo build with PR #134's shop-front planner). The
typical rate moved from 368 to 374 (p10 286 to 296), which still rounds to the 250 price rate: no price changed.

Results (median of 12 seeds; full tables in `docs/economy/sim.md`):

| Player type | Min a day | First buy (min) | 5 h: cars of 20 | Whole wishlist (h) |
|---|---|---|---|---|
| Casual, lane cruising only | 20 | 54 | 4 | 52.5 |
| Mission focused | 45 | 3.5 | 16 | 8.2 |
| Explorer | 30 | 28 | 6 | 46.5 |
| Vehicle switcher | 30 | 11 | 14 | 9.4 |
| Returning (3 weeks away) | 30 | 11 | 14 | 9.9 |
| Never watches a video | 40 | 5.5 | 14 | 10.2 |
| Takes every video (same play) | 40 | 4.5 | 19 | 5.5 |
| Completionist (then tunes) | 120 | 7.7 | 19 | 6.8 (all 35 items) |

Invariants held in every run: no negative balance, nothing lost or owned twice, saves round trip exactly, no
placement over its daily limit, a doubled reward never paid twice for one claim, and the three achievement cars have
no points or video path. Nobody who pays for fuel ever crawled.

Findings and fixes:
- Fixed: the free emergency can was unlimited free fuel. A 25% can (3 km, about 5.4 minutes cruising) outlasted its
  5 minute cooldown, so a player who never paid drove forever at full speed and finished the wishlist faster than one
  who paid (40 h against 52.5 h). The can is now offered only when the player cannot pay for a refill
  (`canReady(f, canPay)`). A broke player is still never stranded.
- Fixed: changing the phone's date refilled every daily video limit. Days now only move forward (`rollAds`), so a
  date set back gives nothing and a date set ahead gives one day at most.
- Video takers progress about 1.85 times faster (wishlist 5.5 h against 10.2 h). The video value is about 30% of all
  their points. Doubled job rewards are most of it. Within the "optional shortcut" rule, but an owner call.
- A lane-only cruiser earns 113 a minute: 54 minutes of play for the first car, 52 hours for the whole fleet, and fuel
  takes about 20% of their income. Stunts, encounters and jobs pay far better, so this is the slowest way to play.
- After the wishlist, points stay useful: full tuning is 582,000 points a car (about 13 million for the fleet), plus
  fuel and ammo. Players who do not tune bank 1.5 million points by 60 hours with nothing else to buy.

## Repeat pay and the Daily Three (campaign 3, Agent 15)

Found: medals paid in full on every repeat. With RETRY staging the player back at the gate, a South Beach speed trap
gold (86 mph over 420 m) takes about 16 s in the free starter car (straight-line run with the real vehicle physics in
node). Full pay was 3000 points about every 20 s: about 9000 a minute, 24 times typical play. The sim's trap farmer
owned the whole catalog (34 items, 336,200 points) after 0.6 hours. The 39 s boat sprint paid its 3000 gold every run
too, about 8 times typical.

Fixed:
- Street events (`core/streetevents.js eventPoints`): a medal pays in full the first time it is won at that event and
  on a Daily Three run. A repeat of a medal already held pays 10% (gold 300). A new best still adds 500. The trap
  farmer now earns about 1,240 a minute (3.3 times typical, for skilled repetition) and needs 4.8 hours.
- Races and courses (`systems/score.js racePoints`): a medal pays in full the first time. A repeat pays what finishing
  pays (500), plus the new-best bonus.
- Daily Three (`systems/daily.js`): the three daily runs pay their medals in full, and finishing all three pays
  `DAILY_ALL_BONUS` (2500, about 7 minutes of typical play). Before, it paid nothing beyond the events. A missed day
  still costs nothing.
- Days only move forward for the Daily Three (`core/daily.js rollDay`), as for the video limits: setting the date back
  cannot pay the bonus again.

The sim has two new types: a daily player (15 minutes a day, the Daily Three first) and the trap-farm probe. One-off
content (first medals at 30 street events, up to 180,000 points) still pays in full.

## Car damage and repairs (D, 2026-12-30)

Rules in `src/core/wear.js`. Damage is kept per owned model and only a repair lowers it. A full repair costs
2 percent of the car's price, at least 800 and at most 2,400 points (D chose the dearer level on the card, 2026-12-30 23:15 UTC), scaled by the damage, in tens; under 3
percent damage is free. The first repair of a save is free. A player who cannot pay gets a free patch-up
back to half damage every 5 simulated minutes when the car is more than half damaged. The `repair` video
(6 a day, 2 minutes apart) gives the same full repair. Repairs need the car stopped and no stars; story
missions and lent cars are never billed. The simulation (`scripts/econ-sim.mjs`, `WEAR_PER_MIN`) repairs at
half damage: repairs take 4 to 7 percent of earnings for ordinary types and 17 percent for the careless
driver (four times the crashes), with no violations. The damage rates are a model, not yet measured from play.

## Points review before the store (D, 2026-12-29)

D asked how points start, relate to money, work with videos and expire. The answers, and the two rules D chose on cards:

- Start: a new game has 2,500 welcome points (`START_POINTS`; it was 0), five free cars and a full tank. The welcome
  balance is spendable only (the wallet's `grant`, never the lifetime score), goes to new saves only and never to the
  testing profile. Cloud saves still treat a welcome-only wallet as a phone that has not played (`isFresh`).
- Money: none. Points are the only currency; billing (PR #1) stays parked.
- Videos: optional, limited per day, a points price always works; the shipped build has no provider and shows none.
- Expiry: banked points never expire and are never taken. An unbanked Flow run loses a fifth on a hard crash or bust
  and half on a wreck or when downed (`WRECK_LOSS`; it was the whole run). What is left banks as usual.
- Help has a Points entry; two lines that said "Everything is open from the start" are gone.

Simulation after the change (12 seeds, 60 hours, no violations): first purchase for the lane cruiser 54 to 29
minutes, mission player 3.5 to 2.5, never watches a video 4.7 to 1. Whole-wishlist times moved by under 10%.
No price, fuel, video limit or earned-only car rule changed.

## The long middle and the weekly special (D 2026-12-30)

D: players owned every car in a week or two, with nothing left to come back for. Cars above the entry class now cost
more than their minutes (`core/wallet.js carPrice`, `CAR_TOP = 4.5`): up to a 30 minute car the price is unchanged (the
first car is still 5,000 points, bought in the first session with the 2,500 welcome points), then the factor grows evenly
to 4.5 at the dearest car (135,000 points). The showroom's cars sum to 965,100 points (329,100 before).

Simulation (`scripts/econ-sim.mjs`, 12 seeds, 60 hours, no violations): hours until every wanted item is owned.

| Player type | Before | Now |
|---|---|---|
| mission | 9.2 | 25.8 |
| switcher | 10.5 | 30.7 |
| returning | 10.9 | 31.3 |
| never watches a video | 11.3 | 31.6 |
| watches videos | 6.3 | 17.4 |
| daily three every day | 5.6 | 19.4 |
| lane cruiser (113 a minute) | 21 of 21 cars at 60 h | 15 of 21 cars at 60 h |

First purchase times did not move. What follows the prices: the street lock line is the price of an 80 minute car
(`core/carlock.js`, the same models as before); a video stands for 3,000 points up to 15,000 and 5,000 above
(`videosFor`, the dearest car is 27 videos, at most 5 a day); a test drive is 3% of the price, never above 1,500.
Owned things stay owned; nothing is refunded or charged again.

Weekly special (`core/special.js`, `systems/special.js`): one car above the entry class is 25% off from Monday to
Sunday, the same car for everyone, moved on to the next while the player owns it. `core/wallet.js setSpecial` makes
`priceOf` and `buy` use it; `PRICES` never changes. Missing a week loses nothing: the car stays on sale at list price.

## Fast driving paid ten times too much (D 2027-01-01)
D, after a couple of minutes at an average of 118 mph: "It feels like they're really really cheap to give out."
Measured in the real game with a reckless autopilot (`scripts/earn-rate.mjs` at 4 times the lane speed, capped
at 68 m/s, 5 minutes, seeds 1 and 3): 2,403 and 5,777 points a minute, against 374 for the typical player the
prices were set for. Where it came from: flat awards (a roadblock run, a wrecked cop car, a ram) and 20 points
a second for simply holding 70 mph, every one of them multiplied by the combo tier (up to 5) and the Heat Wave
(2), and paid in full however often they repeated inside one chase.

The fix (awaiting D's choice; prices unchanged):
- The multiplier is for driving skill. Flat awards and the speed source are never multiplied (`FLAT` in
  `src/core/flow.js`). Speed pays 2 a tick, not 10: it holds the flow, it is not a wage.
- Repeats thin out (`src/core/repeatpay.js`): the first two of a source pay in full, each one after that 60
  percent of the one before, never under 10 percent; 45 s without it makes it fresh, 240 s for the two police
  payouts. Covers near misses, head-on misses, shaves, passes, prop smashes, rams, roadblock runs and cop wipeouts.
- Same drives after the fix: 1,468 and 1,785 a minute, about what back to back jobs pay. A spirited drive on
  seed 1 went from 202 to 144, so `docs/economy/model.json` and `sim.md` must be regenerated (Economy rates
  workflow) before the pacing numbers above are quoted again.
- `game.flow.fed` counts what each source added, so a measurement can say where points came from.

### Rates measured again on 0.58.126 (2027-01-01, Economy rates run 53195910520)
With the fix in, four seeds, ten minutes each: cruise 258 points a minute (was 113), spirited 446 (was 330);
player types casual 258, relaxed 260, typical 426, grinder 537. The 60 hour simulation reports no violations.
- The per minute rate now leaves out "Explored" (50 points for each map square seen for the first time): it
  is paid once and runs out, and it had added 60 to 125 a minute to every ten minute drive (`scripts/earn-model.mjs`).
- The calm driver's rate doubled for a reason outside this fix: the lane keeping autopilot at traffic speed
  was wanted for 76 to 409 of its 600 seconds and reached five stars on two of four seeds, then collected
  "Lost the police", roadblock runs and cop wipeouts. Before the police rework it was wanted 40 to 280 s and
  collected 500 to 1,000 points. If calm driving should not draw a chase, that is a police fix, not a price.
- Casual pacing now: first car inside 15 minutes (was about 45), 7 of 21 cars at 5 hours (was 4).

### Rates measured again on 0.58.127 (2027-01-02, Economy rates run 53215348021)
After the police fix for calm drivers (PR 547): cruise 95 points a minute (258 on 0.58.126, 113 when prices were
set), spirited 571; player types casual 95, relaxed 147, typical 483, grinder 537. The 60 hour simulation
reports no violations: casual first car inside the first hour and 4 of 21 cars at 5 hours, as priced; an active
player 12 to 13 cars at 5 hours and 19 to 20 at 20 hours. No price changes. Still open for the police work: the
calm drive met roadblocks on two of four seeds (wanted 371 and 446 of 600 seconds).

### Rates measured again on 0.58.128 (2027-01-02, Economy rates run 53230632671)
After the second police fix (PR 552): cruise 119 points a minute, spirited 571 (seeds from 102 to 1,018); player
types casual 119, relaxed 163, typical 483, grinder 537. Simulation: no violations, no price changes. The
trap farm probe earns 94,900 in its first hour, 3.3 times typical; its test now reads the typical rate from
`docs/economy/model.json` instead of a copied 374, factor 4 unchanged. Calm drives still draw the police on every
seed (wanted 74 to 371 of 600 seconds at under 50 mph, five stars and a roadblock run on seed 2).

