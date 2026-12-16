# Overnight: South Beach lock and progression (assignments 5 and 6)

Branch `claude/project-thread-ug3arq`, cut from `south-beach/launch` 9b579ab.
PR base: `south-beach/launch` (never production). Short progress log that
survives context resets.

## Assignment 5: South Beach only (implemented, unit tested)

- `world/regions.js` LAUNCH_MAPS = ['south-beach'], `isLaunchMap`.
- Stored map choice of any other map plays South Beach (`maps.js mapFromSearch`);
  `?map=` URLs still load every map for development checks and the Play Lab.
- Old sessions on other maps stay parked in `progress.mapSessions` (selectMapSession).
- Travel: pads to closed maps are removed on a launch map (`maps.js lockTravel`,
  kept as `city.lockedPads` so event spots keep their layout); `travelTo` refuses;
  title Map button, Settings Map row, pause Travel tile and map Travel button hide.
- Garages, adventures, explore percent and secrets counts are scoped to what
  South Beach holds (all were 0 there: menus showed unreachable 0 / 12, 0 / 16, 0 / 6).
- docs/STORE.md: five-region copy replaced; screenshots flagged for a South Beach retake.

Outstanding (evidence: node probe of defs against the SB crop):
- South Beach holds 0 of 12 garages, 0 of 16 adventures, 0 of 6 secrets and
  0 of 1 hidden spots (Shaare Ezra is on 41st Street). Collections and reward
  cars (sunchaser, tidewinder, nightheron) are unreachable at launch until
  Codex places South Beach versions.
- store/ screenshots 1 to 8 are of other regions.

## Assignment 6: progression (implemented, unit tested)

- No billion-point start: `START_POINTS = 0`. Save migration in
  `sanitizeWallet`: a wallet at or above `LEGACY_GRANT` (1e9) loses it once;
  gifts above it stay, `spent` restarts at 0, everything owned stays, so the
  balance equals what was earned. Lifetime score (`score.total`) untouched.
- Three starter cars (sedan, SUV, pickup) are in `FREE`: owned from the start,
  delivered free from the showroom.
- Shared fuel (`core/fuel.js`, `systems/fuel.js`, `progress.fuel`): one reserve
  for every car the player drives, stolen or not; ~17.8 min at 15 m/s (pilot,
  16 km range, idle burn only when standing). Empty: the car crawls at 6 m/s,
  no boost. Toasts at 25 and 10 percent and on empty. Boats, aircraft and tank
  do not use it yet.
- Refills (pause menu Fuel tile and screen): points (3,000 for a full reserve,
  offline), optional rewarded video for the same refill, free emergency can
  (25 percent when empty, 5 simulated minutes cooldown).
- Rewarded videos (`core/rewarded.js`): injected provider, shipped default
  `createNoAds` (never available); `createFakeAds` for tests. Ledger grants
  once per completed video; cancel/failure grant and charge nothing; blocked
  in the testing profile and while wanted.
- Testing profile (`core/testmode.js`, About dev tools): separate storage
  prefix `rustwater.test:`; unlimited points, all cars, weapons, outfits,
  full fuel; no videos. Normal save byte-identical across entry and exit.
- Tests fixed for the new start (they funded purchases from the billion):
  wallet, shop, interiors, carcard, tuning-system, rewards; smoke scripts fund
  the harness wallet before buying a weapon.

Not done (time and scope; for Codex):
- Points earning rate is still the assumed 300/min. Measure from a scripted
  normal drive (the soak bot is not normal play) and retune PRICES.
- No HUD fuel gauge yet (toasts and the pause tile only); needs a HUD cover
  layout pass. No world fuel stations (the free can stands in).
- Ammo reserves, point refills and pickups (launch plan 3) not started.
- Vehicle unlocks beyond starters use the existing showroom prices; no
  progression gating of customization was added.

## External configuration (owner and Codex)

- AdMob: app id, rewarded ad unit ids (plus Google test unit ids for
  internal testing), UMP consent form, Data Safety and ads declaration. A
  native bridge must implement `{ available(), show(placement) }` and set
  `game.ads` (core/rewarded.js); it must never run in the testing profile.
- Play Games cloud saves (later): must skip keys under `rustwater.test:` and
  the `rustwater.testProfile` flag.
- docs/STORE.md "NO ADS" listing copy must change in the release that turns
  rewarded videos on.
