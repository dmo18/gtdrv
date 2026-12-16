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

## Assignment 6: progression

(see below as it lands)
