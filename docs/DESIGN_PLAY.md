# Play design: Turn the Tide (2026-12-07, design only, no code)

Owner on the live game (0.19.0): "Game play is meh at best."

Target: an arcade driving game meets an open-world crime sandbox. Original (inspired, not a clone), fun in 5 to 15 minute sessions, minimal HUD, sunny neon Art Deco South Beach, cannot die by default, cartoon violence, offline. This document says why play is flat today, what the loop and the first hour should be, and how to build it in 14 packages. Nothing here is built. Every name below is invented for this game; real street and hotel names are used only as places.

Read with: docs/FEEL.md (owner interview), docs/LOOP.md (flow, gates, dailies: built), docs/MISSIONS.md (a mission schema and a story that were written for the island and never built), docs/COMBAT.md, docs/DESIGN_SB.md (D2 shops, D3 points, D4 phone, D5 jobs).

## 1. Diagnosis: why play is meh

Found by reading the code and the data of the South Beach map (the default map), not by guessing.

### 1.1 What the first five minutes are today

| Time | What happens | Source | What is wrong with it |
|---|---|---|---|
| 0:00 | Play, then a 20 s camera reel over Ocean Drive with three prompts: "Hold GAS to drive.", "Follow the pin to a store.", "Open the map, top left." | `src/core/introreel.js` | The owner asked for a highlight reel (fast car, a jump, a siren chase, an explosion). The reel is three slow camera moves and three chores. The player watches; nothing happens to them. |
| 0:20 | Control in a plain sedan on a quiet Ocean Drive. Line: "Hold GAS. Blue gate ahead." | `src/systems/tutorial.js` | The reel just said to go to a store; the tutorial now says to go to a blue gate. Two first goals, neither with a reason. |
| 0:40 | Near-miss run: pass slow cars for a bronze medal | `src/systems/events.js` | A score test with no fiction. The medal changes nothing the player can see. |
| 1:10 | "Red gate next: police chase." One star, escape | same | The best beat of the five, but it is offered as a gate to drive to, not something that happens to you. |
| 2:00 | "Purple gate: jump the ramp." | same | Fine, but the third gate in a row. |
| 3:00 | "Garage next: paint is free." | same | South Beach has no garage: `city.garages` is empty on this map, so the last beat has no target. The intro has no ending. |
| 3:00 on | Nothing leads anywhere. 30 gates, 6 job markers, 3 shop pins, all equal. | | No "next". The owner's dealbreaker is "boring or nothing to do"; this is the moment it starts. |

In five minutes the player meets no person, hears no name, is given nothing, fires no weapon (the new player holds only the Pipe Wrench until they find Tidewater Gear on foot), and sees no explosion.

### 1.2 What the player is pulled toward

- 30 street event gates (6 templates): good arcade moments, but all open from the first second, all the same shape on the map, none more important than another.
- 6 jobs (valet, delivery, taxi, race, photo, getaway), one of each, forever. Each is a single timed task with a result card. No chain, no escalation, no character, no second version. Five of the six share one marker. STATUS.md says nobody has played them by hand.
- 3 shops. Every item in them is affordable at once (see 1.3).
- The rival crew, the Velvet Anchors, exists in code (`src/systems/crew.js`, 1,448 lines: cover, bursts, crew cars, drive-bys, and a mission API `spawnGroup / order / setHostile / status / despawn`). In play it is one ambient group at most, somewhere, with no reason to care. The best enemy AI in the game is used by nothing.
- One pier with four boats, one helipad, one roof pad, a seaplane. No South Beach job, event or goal uses a boat or an aircraft. Three vehicle classes with no purpose.
- Missions: `src/systems/missions.js` is only the host for flow, events, dailies and looks; `start()` returns false. LOOP.md section i lists "Missions, money, shop, unlock trees" as cut. `progress.score.missions` is saved and nothing writes to it. The owner later asked (FEEL.md) for "a guided intro mission", "jobs and missions", "light story: a rival crew and a few big set pieces". That request is still open.
- Adventures 0, secrets 0, garages 0 on South Beach (they live on the older maps). The four reward cars (Night Heron, Sunchaser, Tidewinder, Ghostwake) cannot be earned here.

### 1.3 What the rewards are

- Points. A new game holds 1,000,000,000. The dearest car costs 36,000, a job pays 900 to 1,800, a near miss 150. Every number the game shows the player as a reward is a rounding error against the balance. That was the owner's own rule ("not having to earn coins") and it stays; but it means points cannot be the reward, and today nothing else is.
- Medals. Bronze, silver, gold per gate. They unlock three paint finishes and one wheel finish. That is the whole unlock curve.
- Power fantasy (the owner's stated reward: "stronger cars, bigger weapons"): there is none to grow into. All weapons and cars are one store visit away in minute one, so nothing is ever given, earned, or looked forward to.
- Cannot die, unlimited ammo, free everything. Correct for this owner, but then stakes must come from somewhere else: a target that gets away, a clock, a rival, a crowd, a district to win. Today they come from nowhere.

### 1.4 Where pacing and goals are missing

1. No spine. Nothing is first, nothing is last, nothing is next. A 5 minute session and a 50 minute session look the same.
2. No cast. Not one named person speaks. Shop clerks have one greeting line.
3. No set pieces. Every activity is "reach rings before a clock". No convoy, ambush, rooftop, boat chase, heist, or scripted surprise.
4. No session arc. Nothing says "that was a good 10 minutes, here is what you got, here is what is next". The Daily Three is inside Pause.
5. Chaos has no payoff. Flow pays points. Five stars of police pay 500 points per star. Blowing things up pays points. The sandbox answers with a number, never with a thing or a change in the world.
6. The world never changes. The map on day 30 is the map on day 1. No progress is visible on it.
7. The good parts do not meet. Flow, gates, heat, crew AI, combat, boats, helicopters, photo mode, replay and tuning are each solid alone and never used together.

The fix is not more systems. It is a spine that uses the systems already built, a cast that hands things out, and a world that visibly changes hands.

## 2. Core loop and the first hour

### 2.1 The loop: Pin, Punch, Payoff

One loop, 3 to 5 minutes around, the same at minute 2 and minute 50.

1. **Pin.** There is always exactly one gold pin on the minimap: the next story mission, with a face (initials in a colored circle) and a distance. Other open contacts show as plain pins. Resume a session and the first line on screen is "Next: Pip, Washington at 12th, 0.4 mi".
2. **Drive there.** The trip is 20 to 60 seconds through gates, traffic and street encounters (3.5). Flow earned on the way counts toward the district (3.2). The trip is play, not travel.
3. **Punch.** A mission of 2 to 4 minutes with one set piece and one idea. It starts at the pin with a two-line card, no menu, and uses the context button only.
4. **Payoff.** A three-line result card (medal, time, what you got), closed by a tap or after 4 s. The reward is a thing, delivered where you can see it: a car in the safehouse bay, a weapon in the hand, an outfit on the body. The district's turf meter jumps; its color on the map shifts from Anchor violet toward its own pastel.
5. **Back to the street** with the next gold pin already up, usually under half a mile away.

Session fit: 5 minutes is one mission plus the drive. 15 minutes is three missions and a side job, or two missions and a five-star rampage. Every stop is a clean place to quit: progress saves at each result card.

### 2.2 Story spine: Turn the Tide

Text cards only, two lines at most, no long dialogue (FEEL.md).

It is the start of the season. Marla "Big Tide" Quillon and her over-dressed crew, the Velvet Anchors (already in the code), are taking South Beach block by block: buying the hotels cheap after scaring off the guests, fixing the street races, taxing the pier, owning the sky banners and the gossip sheet. Violet awnings and anchor flags are going up everywhere. You roll into town in a borrowed convertible with a room booked at the last hotel on Ocean Drive that has not sold: the Tangerine Court. By the time you reach it, the Anchors have dented the car and put a star on you. The owner, Oda Ferro, decides you are exactly the kind of guest she needs.

Six people each hold one district against the Anchors. Help each and the district turns back to its own colors. Take enough of them and Marla comes out herself. She ends the story in the sea, shouting that this is "not over, probably", and swims off. Nobody dies in a story card.

### 2.3 Cast (seven, all original)

| Who | Circle | Role and place | Voice in one line | Gives |
|---|---|---|---|---|
| Oda Ferro | OF, tangerine | Owner of the Tangerine Court, Ocean Drive near 12th. Ex-roller-derby captain, runs the hotel like a team. Your landlady and the spine of the story. | "You dent it, you park it. Room 6 is yours." | Chain A, safehouse 1, first weapon |
| Pip Varga | PV, wrench blue | Mechanic, Varga's Lift, Washington Avenue. Builds cars she is not allowed to race any more. | "It was stock when I got it. I got it Tuesday." | Chain B, cars |
| Kip Dufresne | KD, show yellow | Stunt promoter in a gold jumpsuit, stage on the Lummus Park lawn. Has never done a stunt himself. | "Bigger! The people at the back paid too!" | Chain C, bikes, outfits |
| Nia Castellane | NC, press red | Photographer and whole staff of the Deco Dispatch, newsstand on Lincoln Road. | "If it is not in focus it did not happen." | Chain D, camera upgrade, radio |
| Auntie Brine | AB, sea green | Sandwich kiosk at Lummus Landing pier, ex-ferry captain (kept from MISSIONS.md). | "Eat first. Then we sink something." | Chain E, boats |
| Teodor "Toad" Lisk | TL, sky blue | Banner pilot at the beach helipad, scared of heights (kept from MISSIONS.md). | "You fly. I will hold on and narrate." | Chain F, aircraft, heavy weapons |
| Marla "Big Tide" Quillon | MQ, violet | Leader of the Velvet Anchors, Club Undertow on Collins. Polite, theatrical, never hurries. | "Sweetie. I own the sand you are parked on." | The rival; taunts by phone after each chain |

A second, smaller group for street color only: the Dune Rats, a bike club from Flamingo Park (the two motorcycles that exist). They never shoot; they challenge you to sprints (3.5).

### 2.4 District map: six chains, 24 missions

Districts are the ones `src/world/sbstyle.js` already knows. Places are resolved from the map's own data by street name, the way `src/world/sbjobs.js` does it, never by raw coordinates.

| Chain | Contact | District (turf) | Kind of play | Missions |
|---|---|---|---|---|
| A Front Desk | Oda | Ocean Drive Art Deco strip | cold open, delivery with chaos, getaway, heist, finale | 5 |
| B Pink Slips | Pip | Washington Avenue and the 5th Street gateway | street races, car theft | 4 |
| C Saturday Smash | Kip | Lummus Park and the beach | stunt contests, destruction | 4 |
| D Front Page | Nia | Lincoln Road and Espanola Way | photo jobs, tailing, chases | 4 |
| E Low Tide | Brine | The pier and the ocean shore | boat set pieces | 3 |
| F Air Mail | Toad | Collins hotels and the oceanfront towers up to 44th Street | helicopter set pieces, roof heist | 4 |

What opens when (nothing is ever taken away; the old gates and jobs stay open from the start):

- New game: A1 only (the cold open).
- After A2: Pip (B) and Kip (C) appear.
- After A3: Nia (D).
- After the first mission of B or C: Brine (E).
- After D1 or E1: Toad (F).
- A4 needs any two chains at their second mission or further.
- A5, the finale, needs A4 and any three other chains finished.

A direct player reaches the finale in about 60 to 75 minutes (17 missions of about 3 minutes plus the drives). The rest is there for the second evening.

Common rules for every row below:

- **No fail from damage.** The player cannot die and a mission never ends because the player was hit. In Hard mode a downed player restarts the checkpoint.
- **Instant retry.** A miss shows one line saying what fell short ("Cake lost at the Avalon") and the mission restarts at its last checkpoint in under 2 s: player placed in the craft it needs, pointed the right way, moving traffic cleared 80 m ahead. No card, no reload, no menu. QUIT is in Pause only.
- **Mercy.** After 2 misses at one checkpoint the target is 10 percent easier (slower rival, longer clock, wider ring), again after 4. After 3 a small SKIP appears; a skipped part earns bronze. The story can never be blocked by skill.
- **Medals.** Bronze: finished. Silver: one target met (time or style, named on the card). Gold: both. A replay from the map keeps the best. Medals feed turf (3.2).
- **Police.** Missions that use stars hold them at a ceiling (the `heatCeiling` hook the getaway job already uses). No mission depends on the police driving well: every scripted pursuer and rival runs on a fixed lane line, like the race rival.

#### Chain A: Front Desk (Oda Ferro, Ocean Drive)

| id | giver | objective | set piece | fail and retry | reward |
|---|---|---|---|---|---|
| A1 Check-In | none (cold open, then Oda) | Drive the borrowed convertible up Ocean Drive from 5th to the Tangerine Court. Five beats, each waits for you: floor it, skim two cars, jump the car-carrier ramp at 8th, shake one star, park in the hotel bay. | This is the highlight reel, played, in 90 s: a jump over a stalled delivery truck with a 2 frame hold, an Anchors pickup that rams you and lights a star, a cut across the open Lummus lawn through beach umbrellas to break line of sight, and the truck behind you going up in the ten-layer blast. | Cannot be failed. A beat with no progress for 20 s repeats its line and its GPS. SKIP always on screen. | Safehouse 1 (Room 6: respawn point, one car bay). Pocket Rattler, handed over by Oda. Outfit: Tangerine Court bowling shirt. Map opens. |
| A2 Room Service | Oda | A four-tier wedding cake rides on the roof of the hotel van (the roof package the delivery job already draws). Deliver slices to three hotels on Ocean Drive and Collins in 3 minutes. | Anchors on scooters swarm the van and bump it; the cake wobbles with each hit. The third hotel is across a street the Anchors have blocked with their own valet stand: go through it. | Five hard hits and the cake slides off: restart at the last door reached. Clock out: same. | The van, callable to the safehouse. Pip and Kip appear. |
| A3 Valet Roulette | Oda | Dress as a valet at Club Undertow on Collins. When Marla's bookkeeper pulls up, take his sports car (the ledger is in the trunk), lose two stars, park it inside Varga's Lift. | The carjack (driver comes out and falls, as built), then an escape that is fastest through Espanola Way, the walking street, where string lights and cafe umbrellas give way and patrol cars do not follow. | Car wrecked or 3 minutes gone: restart at the wheel outside the club with two stars. | The sports car in your bay. Outfit: valet jacket. Nia appears. First phone taunt from Marla. |
| A4 Counting Night | Oda | Night. The Anchors' cash van leaves Club Undertow north on Collins with two escort cars. Stop it before 23rd Street (ram it until it smokes, or shoot the escorts and box it in), take the wheel, and bring it to Lummus Landing. | A convoy fight at speed on Collins under the neon, then the getaway: three stars, and the only open way to the pier is down the beach promenade, pavers and lamps flashing past, lifeguard towers on the left. | Van wrecked: restart at the take-over with the van at half health. Convoy passes 23rd: restart at the ambush point. | Buzzbox. Safehouse 1 grows to three bays. Half the Ocean Drive awnings turn from violet to pastel. |
| A5 High Tide | Oda, everyone | Finale in three acts with a checkpoint each, about 6 minutes. Car: chase Marla's violet limousine up Collins to the Fontainebleau while every Anchors car left tries to stop you. Helicopter: Toad's is on the lawn; follow her speedboat out from the hotel beach. Boat: Brine brings one alongside; drop in and ram her yacht three times. | Every vehicle class in one mission, each for under two minutes, and each contact you helped shows up in theirs (Pip blocks a side street with the tow truck, Kip fires the show fireworks, Nia's flashes go off from the sidewalk). Marla goes into the sea and swims off: "This is not over. Probably." | Each act restarts on its own: limo gets 200 m ahead for 8 s, boat reaches the open sea, yacht passes the last buoy. Mercy applies per act. | The Big Tide (a gold convertible, the only one). Chrome finish. Fireworks over Lummus Park every night at 9. Every district fully yours on the map. Post-game: Anchor raids (3.5). |

#### Chain B: Pink Slips (Pip Varga, Washington Avenue)

| id | giver | objective | set piece | fail and retry | reward |
|---|---|---|---|---|---|
| B1 Shakedown Lap | Pip | Two laps of Washington and Collins against three Anchors drivers in Pip's muscle car. Finish first. | The last 300 m are down Lincoln Road, the walking street: planters, benches and cafe umbrellas burst out of the way and count as Smash flow. | Not first: instant rematch from the grid. Rivals 3 percent slower per rematch, to a floor of 85 percent. | The muscle car with the Varga Special look (a paint code). Brine appears if not yet. |
| B2 Hot Wire | Pip | Three marked cars in the district in 6 minutes (4 until the package 14 balance pass): steal each and bring it to the lift under half damage. One star per theft, held at two. | The third car is being driven round the block by an Anchors valet: carjack it from a moving stop at a light. | A car wrecked: it reappears where it was. Clock out: restart with the cars already delivered kept. | The sport bike in your bay. |
| B3 Midnight Mile | Pip | Night sprint down Ocean Drive, 14th to 5th, against three, traffic cleared. Fastest through the speed line wins. | Ocean Drive at night with every neon front lit and the crowd on both curbs; BOOST is refilled at the line of each cross street. | Not first: rematch from the grid in 2 s. | Sunchaser. Gold wheel finish. |
| B4 Title Fight | Pip | Point to point: 5th Street up Collins to the Fontainebleau against Marla's champion in a supercar. Two stars join at 17th. | The longest straight run in the game, through the towers, with a roadblock at 30th that is fastest taken on the sidewalk side. | Champion finishes first: restart at the last of three checkpoints (5th, 17th, 30th), level with him. | Ghostwake. Washington and 5th Street fully yours. |

#### Chain C: Saturday Smash (Kip Dufresne, Lummus Park)

| id | giver | objective | set piece | fail and retry | reward |
|---|---|---|---|---|---|
| C1 Opening Act | Kip | Three jumps in 90 s: the park kicker, a ramp truck on the promenade, and a jump over four parked buses. Reach 3,000 style points (air, distance, flips and rolls as `core/stunt.js` already scores them). | The bus jump lands on the lawn in front of the stage; the crowd reacts and Kip's line changes with the medal. | Short on points at the clock: instant restart at the first ramp, best kept. | The street bike. Outfit: stunt jumpsuit. |
| C2 Wrecking Hour | Kip | 60 s in a crew-cab pickup: knock down 25 Anchors props (violet cabanas, flags, signboards) and wreck 3 of their parked cars. | A row of twelve violet cabanas on the sand that go down like dominoes if hit at the end; the three cars are parked nose to tail for a chain blast. | Short at the clock: restart, count needed drops by the mercy rule. | Barnyard Thumper. |
| C3 Wrong Way Derby | Kip | Collins Avenue against the traffic at sunset: 10 head-on misses in 60 s without a hard crash ending the count. | Rush traffic with headlights coming on, the head-on miss kick and hold on every pass, the count read out by Kip on the phone toast line. | A hard crash costs 2 of the count, never the run. Clock out: restart at the top of Collins. | Fizzpop Cans. Outfit: gold jumpsuit. |
| C4 The Big Splash | Kip | One jump: a ramp on Lummus Landing pier, over Brine's moving boat, onto a marked sand bar. Land it. | The whole cast watches from the pier. A 3 frame hold at the top of the arc, fireworks on landing, and the replay clip (already built) saved on its own. | Short: the car splashes and you are back at the run-up in 2 s (the water respawn that exists). The ramp speed needed drops by mercy. | Tidewinder. Lummus Park fully yours. Nightly fireworks start here if A5 is not done. |

#### Chain D: Front Page (Nia Castellane, Lincoln Road)

| id | giver | objective | set piece | fail and retry | reward |
|---|---|---|---|---|---|
| D1 Money Shot | Nia | Photograph three Anchors in the act of nailing violet "SOLD" boards to named hotel fronts, with the phone camera and the photo rule that exists. | Each one runs when the shutter fires. The third leaves on a scooter: get the shot from the moving car, within 30 m. | A subject over 120 m away for 8 s: that subject restarts at its hotel. | Camera zoom up to 5 times. Outfit: press vest. |
| D2 Tail Light | Nia | Follow an Anchors courier car from Lincoln Road to the stash without being noticed (stay 25 to 70 m back), then photograph the handoff. | He parks and walks through Espanola Way under the string lights; you follow on foot between cafe tables, then shoot the handoff from behind a planter. | Too close for 4 s or lost for 8 s: restart at the last of three route checkpoints. | Gullspeak, the talk station, now reads headlines about what you did (3.3). |
| D3 Paparazzi Run | Nia | Nia rides along. Stay beside the Anchors publicist's convertible for 2 s, three times, while he tries to shake you through City Center. Nia shoots when you hold the gap. | He drives through the red carpet outside the New World Center; the crowd scatters, velvet ropes and light stands fly. | He gets 150 m ahead for 8 s: restart at the last photo taken, 30 m behind him. | Night Heron (the press car). |
| D4 Extra Edition | Nia | The expose is printed. Drive through five newsstand rings in 3 minutes without stopping (bundles fly off at each), with Anchors cars ramming you, then lose two stars. | The last ring is the doorstep of Club Undertow: the bundle goes through the front window. Marla phones before the glass stops falling. | Clock out: restart at the last ring reached. | A new radio station, Dispatch After Dark (see decision 4). Lincoln Road and Espanola Way fully yours. |

#### Chain E: Low Tide (Auntie Brine, Lummus Landing)

| id | giver | objective | set piece | fail and retry | reward |
|---|---|---|---|---|---|
| E1 Catch of the Day | Brine | Take the skiff out. Collect five crates the Anchors dumped off the beach and bring them back in 2 minutes. | The crates drift along the swimmers' buoy line; the last one is past a wave ramp that throws the boat over a sand bar. First boat jump. | Clock out: restart at the pier, crates already landed kept. | A speedboat kept at the pier. Safehouse 2: the kiosk at Lummus Landing (respawn, boat slip). |
| E2 Wake Up Call | Brine | Chase an Anchors smuggling boat north along the shore from 5th Street. Ram it three times or shoot it to a stop before the Eden Roc. | Two crew boats peel off the hotel beaches to block you; the target finally beaches itself in front of the Fontainebleau and the crew run up the sand. | Target more than 200 m ahead for 8 s, or past 46th: restart at the last third of the run. | The fast boat. Drive-by fire from boats gets the Buzzbox if owned. |
| E3 Slow Boat | Brine | Brine moves the pier's whole stock out on her old ferry before the Anchors can seize it. Guard it for 3 minutes against three waves of two Anchors boats. | Circling a slow ferry at full throttle with Brine calling the side each wave comes from; the last wave brings their party barge, which sinks in a ten-layer blast. | Ferry stalls (its health is gone): the wave restarts with the ferry at half health. Never a full restart. | The big boat. The pier and the shore fully yours. Brine's kiosk sells nothing and feeds everyone. |

#### Chain F: Air Mail (Toad Lisk, the beach helipad)

| id | giver | objective | set piece | fail and retry | reward |
|---|---|---|---|---|---|
| F1 Banner Day | Toad | Fly the helicopter through six low rings along the beach and hover 2 s over three hotel roofs to drop flyers. | Rings at palm height over the sand with the Deco fronts beside you; the last roof is the Tangerine Court, where Oda waves a broom at you. | A missed ring just stays lit: go back for it. Clock out (3 minutes): restart at the last ring passed. | Outfit: aviator. Sticky mines. |
| F2 Roof Service | Toad | Land on the roof pad of an oceanfront tower, clear four Anchors on foot, pick up three cases, take off, and lose a three-star pursuit (the police helicopter comes at three) back to the helipad. | A rooftop fight at sunset with the whole strip below, then a helicopter chase low between the towers. | Cases cannot be lost. Helicopter wrecked: restart on the roof with the cases. | Gull Lobber. |
| F3 Eye in the Sky | Toad | In the searchlight helicopter, keep the beam on an Anchors getaway car for 45 s in total while Pip chases it on the ground, then land ahead of it. | Night, the beam sweeping Collins, Pip's tow truck visible below; when you land the car stops and the crew bail out with their hands up. | Beam off the car for 10 s in a row: restart at the last 15 s mark. | The searchlight helicopter at the helipad. |
| F4 Paint the Town | Toad | An Anchors parade of five violet trucks drives north on Collins to a rally at 44th. Drop paint bombs (the bomb that exists, recolored tangerine) on all five before they arrive. | Five slow trucks, five direct hits, each one skidding into the next in orange; the rally crowd leaves. | A truck arrives: restart at the last truck painted, convoy set back 300 m. | Safehouse 3: a penthouse roof with a pad (respawn, helicopter). Collins and the oceanfront fully yours. |

### 2.5 The first hour, minute by minute

| Minutes | What the player does | What they have at the end |
|---|---|---|
| 0 to 2 | A1 Check-In: floor it, near miss, jump, star, escape, park. Meets Oda. | A room, a pistol, a shirt, a name to hate |
| 2 to 6 | A2 Room Service. First retry is shown to be painless. | The van. Two new faces on the map |
| 6 to 15 | Free choice of B1 or C1, the drive between them through gates and the first street encounter, then A3. End of the first sitting. | A muscle car or a bike, a sports car, first district half turned. Four contacts |
| 15 to 30 | D1, E1 (first boat), the second mission of the chain they liked. First 3 star escape pays out (3.4). | A speedboat, the pier safehouse, three weapons, Marla's first two taunts |
| 30 to 45 | F1 and F2 (first helicopter, roof heist), A4 Counting Night. Side jobs found by getting into a taxi or a patrol car. | Gull Lobber, three-bay safehouse, half the map in pastel |
| 45 to 75 | Finish three chains, then A5 High Tide. | The Big Tide, fireworks, the whole map yours, raids to defend |

The vertical slice (first 15 minutes) is rows one to three: A1, A2, A3, one of B1 or C1, turf on Ocean Drive, and two street encounters.

## 3. The chaos layer

What happens between pins, and why it is worth doing.

### 3.1 Flow stays, and gets a point

Flow (docs/LOOP.md section a) is built and stays as it is: near miss, head-on miss, close shave, clean pass, drift, air, speed, smash, ram, takedown, chain blast, escape; multiplier x1 to x5; bank by stopping. Three additions, no new HUD element:

- **Heat Wave.** Reaching x5 starts 10 s of Heat Wave: BOOST refills and stays full, the edge flash holds in the tier color, every source pays double, and the music gets louder. It ends early on a hard crash. This is the thing x5 is for.
- **Banking pays turf.** A banked run adds to the turf of the district it was banked in (3.2). Flow now changes the map, not only a number.
- **Mayhem counts the same.** Wrecks, chain blasts and smashes already feed flow. Add two sources: Anchor prop (a violet flag, cabana or signboard knocked down: 60, fill 0.15) and Anchor car wrecked (400, fill 0.5; the crew-craft value score.js already has).

### 3.2 Turf: progress you can see on the map

Each of the six districts has a turf meter from 0 to 100.

| Source | Turf |
|---|---|
| Story mission, first finish | 60 divided by the missions in that chain (12 to 20 each) |
| Medal upgrades on story missions (silver, gold) | 1 and 2 per mission |
| Banked flow in the district | 1 per 5,000 banked, at most 15 per district |
| Gate medals in the district (the 30 gates that exist) | 1 per medal, at most 10 per district |
| Street encounters won in the district | 1 each, at most 10 per district |
| Anchor props knocked down | at most 5 per district |

So a chain alone gives 60 to 72; a district reaches 100 only when the player has also played in its streets. The story never needs more than the missions.

What turf shows, with no new HUD:

- **Map.** Each district is tinted on the big map and the minimap: Anchor violet at 0, its own pastel from DESIGN_SB.md section 7 at 100, blended between. One number per district on the big map ("Ocean Drive 64"). A line at the top: "South Beach 41 percent yours".
- **Street.** At 50 and at 100 the Anchors' violet flags and cabanas in the district are removed (they are props placed by the story layer, drawn with existing materials) and the ambient crew stop spawning there. The street itself gets visibly friendlier.
- **Toast.** One line in the existing top stack when a district crosses 25, 50, 75 and 100.
- **Pins.** Gold pin: next story mission. Face pins: open contacts. Small pins: gates and side jobs, dimmed until the district's first mission is done (never locked: driving through a dimmed gate still starts it).

### 3.3 Reward and unlock curve (things, by story, not by price)

Points stay free and the three shops keep selling everything they sell today; nothing a save can already use is taken away. The story hands things out sooner, in person, and adds signature things that are in no shop.

| Kind | How it is earned | Items (in story order) |
|---|---|---|
| Weapons | Handed over on the result card, in hand at once, free. Shops still sell them for players who shop first. | Pocket Rattler (A1), Buzzbox (A4), Barnyard Thumper (C2), Fizzpop Cans (C3), sticky mines (F1), Gull Lobber (F2) |
| Cars and bikes | Parked in a safehouse bay after the mission; always there again after a wreck | hotel van (A2), sports car (A3), Varga Special muscle (B1), sport bike (B2), Sunchaser (B3), Ghostwake (B4), street bike (C1), Tidewinder (C4), Night Heron (D3), The Big Tide (A5) |
| Boats and aircraft | Kept at the pier or the pad | speedboat (E1), fast boat (E2), big boat (E3), searchlight helicopter (F3) |
| Safehouses | A respawn point, vehicle bays, an outfit change, a pin on the map | Room 6 at the Tangerine Court (A1; three bays after A4), Brine's kiosk at the pier (E1), the penthouse pad (F4) |
| Outfits | Worn at once; changed at any safehouse or at Seagrape Threads | bowling shirt (A1), stunt jumpsuit (C1), gold jumpsuit (C3), press vest (D1), aviator (F1), valet jacket (A3) |
| Looks | Paint codes and finishes, no new mesh or shader | Varga Special (B1), gold wheels (B3), Chrome (A5); the existing medal unlocks (Pearl, Chrome, Candy) stay |
| Radio | Gullspeak headlines after each chain (caption lines only: the talk station already has no speech); one new station after D4 | "Violet flags come down on Lincoln Road. Nobody is sad." |
| Wanted trophies | First escape at each star level (3.4) | patrol car, Most Wanted shirt, SWAT van, tank |
| World | The district itself | flags gone, pastel map, nightly fireworks, crowd at the stage |

Rule for the curve: something new in the hand or in the bay at least every second mission in the first hour, and the biggest three (Ghostwake, Gull Lobber, The Big Tide) at the ends of chains.

### 3.4 Wanted level payoffs

Five stars exist (`src/core/heat.js`: patrol, roadblocks, helicopter, SWAT, military). Today an escape pays 500 points per star. Add:

- **First escape at each level** gives a trophy vehicle in the safehouse bay: 2 stars a patrol car, 3 stars the Most Wanted shirt (an outfit), 4 stars the SWAT van, 5 stars the tank (parked on the lawn across from the hotel, because of course it is). One card, once each.
- **Escapes feed turf** in the district where the stars were lost (2 per star, inside the encounter cap).
- **Hideout cool-down.** Driving into any safehouse bay with stars and no unit in sight clears them at once ("Oda has never seen you before in her life"). A reason to learn where home is.
- **Longest 5-star run.** Records gains one line, "Longest at 5 stars": longest time held at 5 stars. Pure bragging, saved.

### 3.5 Street encounters, rival gangs, side jobs

**Street encounters.** A seeded director (own `createRng` stream) offers one encounter every 60 to 90 s of free roam: never during a mission, a gate run, a job, or above 2 stars; always 120 to 200 m ahead on the street the player is on; gone without comment if ignored. No card, no menu: a colored marker over the target and one line in the prompt strip. Each lasts 20 to 60 s and pays turf, flow and one line of praise.

| Encounter | What appears | Win by | Uses |
|---|---|---|---|
| Runaway | An Anchors car leaves a shop front fast with a bag icon | ramming it to a stop inside 45 s | crew car on a flee route |
| Convoy | An Anchors van with one escort, slow | wrecking the van | crew spawnGroup with a car |
| Hot Car | A parked special car with a blinking marker | stealing it and reaching Varga's Lift in 60 s | parked cars, carjack |
| Sprint | A Dune Rat on a bike flashes lights beside you at a signal | beating it to the next named cross street | the race rival's lane line |
| Stage Fright | Kip's ramp truck parks ahead with its ramp down | jumping it and landing clean | stunts |
| Tip-Off | Nia phones: an Anchor is nailing up a SOLD board 150 m away | a photo inside 30 s | photo rule |
| Raid (after a district reaches 100) | Three Anchors with a car arrive to put a flag back | knocking the flag down and seeing them off | crew, props |

**Rival gangs.** The Velvet Anchors are the enemy: ambient groups of two or three in violet in districts under 50 turf (the ambient spawner that exists, still one group at a time, placed in the district the player is in), hostile when hit or when a mission says so, gone from districts you hold except for raids. The Dune Rats are neutral bike riders in Flamingo Park and on 5th Street who only race. Both are the one `crew` team in code with different shirt colors and vehicles: no new AI.

**Side jobs** (endless ladders, started by getting into the right vehicle and tapping the context button; level best saved; no menu):

| Side job | Vehicle | Loop | Why it is fun |
|---|---|---|---|
| Fare Streak | any taxi | Fares back to back. Each fare 30 to 60 s. A tip meter rises with speed, near misses and air, and falls with hits. Each fare in a row adds 10 percent. Ends when a fare times out. | The taxi job that exists has one fare; this makes flow the fare's thrill tip |
| Night Shift | a patrol car (a trophy, or a stolen one) | Anchors getaway cars one after another, each faster and with more escorts. Stop each inside 60 s. Siren on means traffic yields (as built). | Vigilante play with the crew cars, legal mayhem |
| Tow Away | the tow truck | later (not in the 14 packages) | |

The six old jobs stay in the phone list under "Odd jobs". The three in-story versions (A2 delivery, A3 getaway, D1 photos) are what a new player meets first.

### 3.6 Screen budget

Nothing new is permanent (LOOP.md section g, and the pinned button caps in `scripts/ui-test.mjs` stay as they are). A mission uses: the existing prompt strip for its one objective line, the existing objective arrow and GPS, the existing phone toast for a contact's line, and the existing flow bar as its single meter when it needs one (cake wobble, beam time, spotted). The briefing is one card with a circle of initials and two lines, up for 4 s or until tapped, shown while the player is already rolling. The result card is three lines. No new button anywhere: missions start by stopping in the pin's ring or tapping the context button there.

## 4. Build plan: 14 work packages

Each is sized for one helper in one session. "Seen" means a script in `scripts/seen/` run by `npm run seen -- <item>` that plays it in headless Chromium at phone size and writes numbers and pictures; "test" means a node test in `test/`. No package may raise the Low tier budgets (48 programs, 120k triangles, the draw call cap) or add a permanent HUD element.

Shared contract (fixed here so packages 1, 2 and 3 can be built side by side):

- `game.story`: `{ state, next(), contacts(), start(id), active, turf(district), grant(rewardId) }`.
- Mission data: plain objects in `src/world/sbstory.js`: `{ id, chain, giver, title, brief: [line, line], needs: [ids or rules], start: PLACE, stages: [STAGE], par: { time, style }, reward: [ids] }`. PLACE is resolved from street names and named fronts as in `src/world/sbjobs.js`. STAGE is `{ kind, text, checkpoint, limit, spawn, ...params }`.
- Stage kinds: the six the job runner has (go, stop, board, park, photo, safe) plus `beat` (wait for a flow source), `race`, `chase` (catch, wreck or stay beside), `tail`, `escape`, `wreck`, `defend`, `collect`, `rings`, `hold` (keep a condition for a total time), `clear` (tagged crew out).
- Events: `storyStart {id}`, `storyStage {id, index}`, `storyMiss {id, index, reason}`, `storyDone {id, medal, time, first}`, `turf {district, value}`, `granted {reward}`.
- Save: one new field `progress.story = { done: { id: medal }, turf: { district: n }, granted: [ids], trophies: [1..5], side: { fare, shift }, seen: [contact ids] }`, added without a version bump (absent reads as a new story), rebuilt field by field by a sanitizer with allow-lists.

| # | Package | What it delivers | Files likely touched | Acceptance proof | Depends on |
|---|---|---|---|---|---|
| 1 | Story state and save | Pure rules: chains, what opens when (2.4), medals, turf sums and caps (3.2), grants, `next()`. Save field, sanitizer, old saves load unchanged. | new `src/core/story.js`, new `src/world/sbstory.js` (table only, A1 to A3 and B1, C1 filled, the rest as stubs with ids), `src/core/save.js` | test `test/story.test.js`: unlock order for every path, turf never over 100, hostile save values, a 0.19.0 save loads with all its fields and an empty story; `test/oldsaves.test.js` and `test/badsaves.test.js` still pass unchanged | none |
| 2 | Mission runner | Pure stage machine for all stage kinds, checkpoints, instant retry, mercy, SKIP, medal from par. Generalizes the stage machine of `src/core/jobs.js` without changing the six jobs. | new `src/core/mission.js`, read only: `src/core/jobs.js` | test `test/mission.test.js`: every stage kind advances and misses as written, retry returns to the checkpoint state in one step, mercy at 2 and 4 misses, SKIP at 3, no allocation per step (the pattern of the existing perf tests) | none |
| 3 | Story host, pins and cards | `game.story` system: start rings, briefing card, objective line, result card, retry placement (craft, heading, traffic cleared 80 m), gold Next pin and face pins on the map and minimap, "Next:" line on resume, holds gates and jobs shut while a mission runs. Spawns through the crew mission API and the job props. | new `src/systems/story.js`, new `src/ui/storycard.js`, `src/systems/missions.js` (register), `src/systems/mapui.js`, `src/ui/minimap.js`, `src/systems/objective.js`, `src/game.js` (one line) | seen `play-host`: a two-stage test mission starts at its pin, is missed on purpose and is back at the checkpoint in under 2 s, finishes, the card shows, the gold pin moves; pictures at 780x360 and 690x280; `scripts/ui-test.mjs` passes with the button caps unchanged. Test: the system with a fake game and no document | 1, 2 |
| 4 | Cold open and Chain A, missions 1 to 3 (the slice) | A1 Check-In as the new first two minutes on South Beach (the reel becomes its opening shot; the gate intro's five beats are folded into A1's beats and end at the hotel, fixing the missing garage beat), A2 Room Service, A3 Valet Roulette. Safehouse 1 in its smallest form: respawn point, one bay, map pin. Oda's lines. | `src/world/sbstory.js`, `src/systems/story.js`, `src/systems/tutorial.js`, `src/core/introreel.js`, `src/systems/session.js` (respawn at home), `src/render/jobprops.js` (cake, ramp truck from existing parts) | seen `play-slice`: a scripted new game finishes A1 in under 150 s, A2 and A3 in under 240 s each, with the pistol in hand after A1 and the sports car in the bay after A3; 0 page errors; budgets unchanged against `_example`. Test: A1 cannot be missed (10 seeds of an idle and an erratic bot) | 3 |
| 5 | Turf on the map and in the street | District meters, banked flow and gate medals feeding them, map and minimap tint, the percent line, the four toasts, Anchor flags and cabanas as story props that leave at 50 and 100, ambient crew placed by district and turf. | `src/core/story.js`, `src/systems/story.js`, `src/systems/flow.js` (bank event read only), `src/ui/minimap.js`, `src/systems/mapui.js`, `src/systems/crew.js` (ambient placement only), `src/world/sbstyle.js` (district of a point, read) | seen `play-turf`: map pictures at turf 0, 50 and 100 for Ocean Drive; a banked 10,000 run moves the meter by 2; flag count in view drops to 0 at 100; draw calls not above baseline. Test: tint blend, caps, district lookup for 200 seeded points | 1, 3 |
| 6 | Street encounter director | Seeded director and the first four encounters (Runaway, Convoy, Hot Car, Sprint); never during a mission, gate, job or above 2 stars; one line and one marker. | new `src/core/encounters.js`, new `src/systems/encounters.js`, `src/systems/crew.js` (flee route), `src/core/jobs.js` (rival line, read) | seen `play-street`: a 5 minute scripted free roam on Washington and Collins meets at least 3 encounters, wins one of each of two kinds, worst step time within 10 percent of the same drive with the director off. Test: spacing, hold-off rules, same seed gives the same offers | 3, 5 |
| 7 | Rewards and safehouses | Grants for every reward id in 3.3: weapons in hand, cars always back in a bay, outfits, paint codes, camera zoom; the three safehouses in full (bays, outfit change, clear stars on arrival); the result card shows the thing. | `src/core/story.js`, `src/core/wallet.js` (grant marks owned, charges nothing), `src/core/shopstock.js` (new outfits), `src/core/custom.js` (two paint codes), `src/systems/session.js`, `src/systems/parked.js` or `src/systems/fleet.js` (bay cars), `src/systems/police.js` (clear on arrival, one hook) | seen `play-home`: after grants, three cars stand in the bays after a reload; a wrecked reward car is back on return; arriving with 2 stars and nobody in sight clears them. Test `test/rewards.test.js`: every reward id in the story table resolves, a grant never charges, a granted weapon survives the wallet sanitizer; `test/wallet.test.js` and `test/shop.test.js` unchanged | 1, 4 |
| 8 | Chain B: Pink Slips | B1 to B4: up to three rivals on lane lines (the job rival made plural), grid, rematch in 2 s, the Lincoln Road finish, the B4 checkpoints, Hot Wire's three cars. Pip's lines. | `src/world/sbstory.js`, `src/core/jobs.js` (rival helpers reused, not changed), `src/systems/story.js`, `src/render/jobprops.js` (two more rival cars) | seen `play-b`: the scripted driver wins B1 and B3 and finishes B4; a forced loss rematches in under 2 s; rivals never leave the roadway (the measure of `caraudit`). Test: rival pace floor, B2 clock keeps delivered cars | 4, 7 |
| 9 | Chain C: Saturday Smash | C1 to C4: ramp truck and bus row from existing bodies, style total across jumps, the cabana dominoes, the wrong-way count, the pier ramp with the moving boat, replay clip saved on C4. Kip's lines. Heat Wave (3.1). | `src/world/sbstory.js`, `src/systems/stunts.js` (mission ramps), `src/core/flow.js` and `src/systems/flow.js` (Heat Wave), `src/systems/replay.js` (save call) | seen `play-c`: C1 reaches 3,000 with a scripted run, C4 lands, a short C4 jump is back at the run-up in under 2.5 s; Heat Wave picture at x5. Test: Heat Wave timing in fixed steps, flow caps unchanged for x1 to x4 (the pinned numbers of `test/loop-systems.test.js` hold) | 4, 7 |
| 10 | Wanted payoffs and two side jobs | Trophy vehicles per star level, turf from escapes, Most Wanted record; Fare Streak and Night Shift ladders with saved bests; the phone list regrouped as Contacts and Odd jobs. | `src/systems/story.js`, `src/core/records.js`, new `src/core/sidejobs.js`, new `src/systems/sidejobs.js`, `src/systems/phone.js`, `src/core/phone.js` | seen `play-side`: three fares in a row with the tip rising, two Night Shift cars stopped, a 2 star escape parks a patrol car in the bay. Test: ladders, tip math, trophies once only. Pins to update on purpose: the phone job row count in `scripts/seen/d4.mjs` | 6, 7 |
| 11 | Chain D: Front Page | D1 to D4: runners after the shutter, the tail meter, the beside-for-2-s chase, drive-through newsstand rings, Gullspeak headline captions. Nia's lines. | `src/world/sbstory.js`, `src/systems/story.js`, `src/core/photo.js` (zoom cap), `src/core/radio.js` (headline lines) | seen `play-d`: D1 three photos with the real shutter, D2 followed to the handoff without a spot, D3 three holds. Test: tail distance rule, headline line lengths under the caption limit | 4, 7 |
| 12 | Chain E: Low Tide | E1 to E3: floating crates, a wave ramp, crew boats on a shore line, the ferry and the three waves. Brine's lines. Safehouse 2. | `src/world/sbstory.js`, `src/systems/story.js`, `src/systems/crew.js` (boats as crew craft, if not already possible), `src/world/stunts.js` (one water ramp) | seen `play-e`: all three finished by a scripted boat; a stalled ferry restarts the wave only; budgets on the water not above the pier baseline. Test: wave schedule, ferry health floor | 4, 7 |
| 13 | Chain F: Air Mail | F1 to F4: low rings and roof hovers (the sky course code), the roof fight and three-star flight, beam-on-target time, paint bombs on the convoy. Toad's lines. Safehouse 3. | `src/world/sbstory.js`, `src/systems/story.js`, `src/systems/helipilot.js` (read), `src/systems/combat.js` (a paint tint for the existing bomb, no new program) | seen `play-f`: all four finished by a scripted pilot; the roof fight ends with four crew out and the actor cap of 40 never passed; programs unchanged. Test: beam time adds up across gaps, convoy restart position | 4, 7 |
| 14 | A4, the finale and the first-hour proof | A4 Counting Night, A5 High Tide in three acts with the cast showing up, Marla's taunts, post-game raids and the last three encounters, nightly fireworks. A balance pass on every par, clock and mercy step from the seen numbers. Docs: STATUS.md, and the "3 things to try" for the owner. | `src/world/sbstory.js`, `src/systems/story.js`, `src/systems/encounters.js`, `src/systems/daynight.js` (fireworks hook), docs | seen `play-hour`: one scripted new game goes from A1 to A5 by the shortest path in under 80 minutes of game time with 0 page errors and no mission needing SKIP; `npm run gate` green; a table of every mission's time, misses and medal written to `docs/seen/play-hour.json` | 8, 9, 11, 12, 13 |

### Build order

Two helpers at a time at most (the owner's rule).

| Step | In parallel | The game after it |
|---|---|---|
| 1 | Packages 1 and 2 (both pure, node only) | No visible change |
| 2 | Package 3 | A test mission can be played, missed and retried |
| 3 | Package 4 and package 5 | **The vertical slice: first release to the owner.** A new game opens on a playable highlight reel, meets Oda, gets a room and a gun, plays two more missions, and sees Ocean Drive start to turn pastel. About 12 minutes of led play where there were 3 |
| 4 | Package 7 and package 6 | Rewards are real things in a bay; the streets between pins throw encounters at you. Second release |
| 5 | Package 8 and package 9 | Two full chains, races and stunts, Heat Wave. The first 30 minutes are done. Third release |
| 6 | Package 10 and package 11 | Wanted payoffs, taxi and patrol ladders, the photo chain |
| 7 | Package 12 and package 13 | Boats and helicopters finally have a job. Fourth release |
| 8 | Package 14 | The finale and the measured first hour. Fifth release |

Each release keeps the owner's proof rule: seen in the running game, version bumped, three things to try.

## 5. Risks and owner decisions

### 5.1 Risks

| Risk | Why it is real here | What the plan does about it |
|---|---|---|
| Phone performance | Low tier draw calls are already over their cap in a drive (141 against 130, STATUS 0.19.0). Actor cap is 40, crew at most 8, pursuers are capped per star level. | Missions add no material kind and no shader: markers, job props, existing bodies and paint codes only. Every chain's seen script compares calls, triangles and programs with the `_example` baseline and fails on a rise. Convoys are at most 3 crew cars; boat waves at most 2; the roof fight 4 crew. Traffic is thinned by the mission where a set piece needs room. |
| Save format | The save is version 4 with a strict sanitizer; a past release already broke best times by changing event ids. | One new field, no version bump, allow-listed ids, absent means new. Mission and reward ids are fixed in this document and never renamed. Package 1 proves a 0.19.0 save loads whole. |
| Tests that pin counts | `test/jobs.test.js` pins 6 jobs and 6 map markers; `test/loop-systems.test.js` pins 30 gates and intro lines of 30 characters and 9 words; `scripts/ui-test.mjs` pins button caps (9, 8, 6); `scripts/seen/d4.mjs` pins the phone's job rows; flow numbers are pinned. | The story is a separate system with its own markers, so the six jobs and thirty gates keep their counts. No new button. Every new line obeys the 30 character rule (a test in package 3). The only pins changed on purpose are the phone row count (package 10) and the intro steps (package 4), each named in its package and in STATUS.md. |
| Scripted proof is not fun | STATUS.md says of the jobs: "Nobody has played them by hand." A bot finishing a mission says nothing about feel. | Five releases instead of one, the slice first, three things to try each time, and the mercy rule so a badly tuned par can never block the owner. Pars are set from seen numbers plus 30 percent, then cut after feedback. |
| Police and traffic AI | The c2 siren and c3 police proofs are still open; cars still end up in odd places. | No mission needs the police to drive well: stars are held at a ceiling and every scripted pursuer, rival and convoy runs on a lane line. Chases against the police are optional flavor on top. |
| On foot near traffic | Walkers in the Ocean Drive lane get knocked down (it cost two job proofs). | On-foot stages are on the lawn, the walking streets and a roof. None crosses a live lane. |
| Boats and aircraft are thin | One pier, one pad, one roof pad; the bay side is not in the map. | Chains E and F are the shortest, come last in the order, and use only the ocean shore and the towers that exist. If the crew system cannot crew a boat cheaply, E falls back to boats on fixed lines (the same trick as the race rival). |
| Tone and originality | The genre has famous examples. | Seven invented people, an invented crew, no criminal empire: the player is a hotel guest helping locals against a property-flipping party crew. Enemies fall over and run off in cards; nobody in the cast dies. Names in this document were chosen to match nothing known; package 14 re-checks every name before release. |
| Scope creep | 24 missions is a lot of content. | The mission table is data; packages 8 to 13 are mostly rows plus one or two new stage behaviors each. Anything not done by package 14 ships as a stub contact who says "Come back next week", and the finale's needs drop by one chain. |

### 5.2 Decisions needed from the owner (five)

| # | Question | Recommended answer | If the answer is no |
|---|---|---|---|
| 1 | May the story give things that no shop sells (The Big Tide, the Varga Special, the jumpsuits, the penthouse)? Points stay free and nothing you have now is taken away. | Yes. This is the only way "everything is free" and "something to earn" can both be true. | Rewards become early free copies of shop items only; the unlock curve is weaker but the story still works. |
| 2 | May the playable cold open (A1 Check-In) replace the 20 s camera reel and the five-gate intro on South Beach? SKIP stays. | Yes. It is the highlight reel you asked for, played instead of watched, and it ends at a place (the old one ends at a garage that does not exist here). | The reel and gate intro stay and A1 starts at a pin after them; the first story beat arrives at minute 4, not second 20. |
| 3 | Should the pistol be handed to a new player in the first two minutes, with later weapons given by the story, while the shop keeps selling them all? | Yes. A new player today holds a wrench until they find a store on foot. | Weapons stay shop-only; the story hands out cars and outfits, and A1 loses its last beat. |
| 4 | Radio: is one new synthesized station (Dispatch After Dark) worth a package later, or are story headlines on the talk station enough for now? | Headlines only for now (they are text and cost almost nothing). Decide on the station after the fourth release. | Not applicable; a station is about one extra package of audio work. |
| 5 | The 30 gates and 6 old jobs: keep them all open from the start but dim their pins in a district until its first mission is done? | Yes, dim and never lock. The map reads as one clear next step instead of 40 equal dots, and nothing is withheld. | All pins stay bright; the gold pin has to fight for attention. |

## 6. Owner decisions (answered 2026-12-07)

1. The story may give things no shop sells (cars, outfits, safehouses). Shops keep selling everything. YES.
2. A playable cold open replaces the camera reel and gate intro on South Beach; SKIP stays visible. YES.
3. The pistol is handed over in the first two minutes; later weapons unlock by story; shops still sell all weapons. YES.
4. Radio: story headlines on the talk station only for now (default, not asked). 
5. Old gate and job pins are dimmed (never locked) in a district until its first story mission is done, so there is one gold next pin. YES.
