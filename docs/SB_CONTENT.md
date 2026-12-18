# South Beach launch content (v0.58, Agent 2)

Data: `src/world/sbcontent.js` (garages, adventures, routes, secrets), `src/world/hiddenspots.js`
(doors), `src/world/craftplaces.js` (Pointe Marina). Validation: `test/sbcontent.test.js`.

| Kind | South Beach | Notes |
| --- | --- | --- |
| Garages | 3 + Ghostwake | Deco Lock-up (known from the start, 300 m from the spawn), Nautilus Yard (found by driving), Creekside Boathouse (opened by Creekside); Ghostwake for all six secrets |
| Adventures | 6 | Pastel Trail (Sunchaser), Under the Tarp (Tidewinder), Heron's Perch (Night Heron, helicopter), Pointe to Park (opens Ocean Drive Dash), Cutwater (boat, opens Channel Slalom), Creekside (opens the boathouse) |
| Secrets | 6 | Same six ids as every map (one saved found list), South Beach places and notes |
| Hidden spots | 3 | Shaare Ezra (minigame), The Vault Stacks, The Crescent Cellar (discovery doors: a line and the bonus, no pause) |
| Record routes | 2 | Ocean Drive Dash (street), Channel Slalom (boat); medal times as every course |

Rules kept:
- Every new id belongs to the slice only: the Beach preview lists them in `leaves`.
- New defs are appended, so the seeds of the old ones (by index) do not move.
- Reward cars: either the Miami adventure or the South Beach one gives the one copy
  (`core/explore.js` REWARD_OF is car to a list of adventures).
- The finale bonus counts the adventures of the map being played.
- Water: the Venetian Way and MacArthur Causeway fills split the bay into three
  bodies in the data. Pointe Marina puts boats on the channel body, where Cutwater
  and Channel Slalom run. The test floods water from every boat berth.
