// The story table (docs/DESIGN_PLAY.md sections 2.3, 2.4, 3.3): six chains,
// 24 missions, the contacts and the turf districts. Plain data only, no
// three.js, no DOM. The rules that read it are in src/core/story.js.
//
// Mission: { id, chain, giver, title, brief: [line, line], needs, start,
//   stages, par: { time, style, clean? }, reward: [ids] }. `stub: true` marks the
// missions whose brief, start and stages are filled by their own package.
//
// `needs` is a list, all of it must hold. A term is one of
//   'A2'                       that mission has a medal
//   { any: ['B1', 'C1'] }      at least one of these has a medal
//   { chains: 2, min: 2 }      two OTHER chains have at least `min` missions done
//   { finished: 3 }            three OTHER chains are done to the last mission
// Missions inside a chain also open one after the other (the builder adds the
// previous mission to `needs` for every row that is not first).
//
// `start` (PLACE) names streets and fronts, never coordinates; a later package
// resolves it from the map the way src/world/sbjobs.js does.

export const STAGE_KINDS = [
  'go', 'stop', 'board', 'park', 'photo', 'safe',
  'beat', 'race', 'chase', 'tail', 'escape', 'wreck', 'defend', 'collect', 'rings', 'hold', 'clear',
];

// Turf districts: one per chain, in chain order. Ids are rows of SB_DISTRICTS
// where one exists (world/sbstyle.js); the pier has none.
export const TURF_DISTRICTS = ['oceandrive', 'washington', 'lummus', 'lincoln', 'pier', 'collins'];
export const DISTRICT_NAMES = {
  oceandrive: 'Ocean Drive', washington: 'Washington Avenue', lummus: 'Lummus Park',
  lincoln: 'Lincoln Road', pier: 'The pier', collins: 'Collins hotels',
};

export const CHAINS = {
  A: { id: 'A', name: 'Front Desk', giver: 'oda', district: 'oceandrive' },
  B: { id: 'B', name: 'Pink Slips', giver: 'pip', district: 'washington' },
  C: { id: 'C', name: 'Saturday Smash', giver: 'kip', district: 'lummus' },
  D: { id: 'D', name: 'Front Page', giver: 'nia', district: 'lincoln' },
  E: { id: 'E', name: 'Low Tide', giver: 'brine', district: 'pier' },
  F: { id: 'F', name: 'Air Mail', giver: 'toad', district: 'collins' },
};
export const CHAIN_IDS = Object.keys(CHAINS);

// The cast that gives missions (Marla is the rival, not a contact).
export const CONTACTS = {
  oda: { id: 'oda', initials: 'OF', name: 'Oda Ferro', chain: 'A' },
  pip: { id: 'pip', initials: 'PV', name: 'Pip Varga', chain: 'B' },
  kip: { id: 'kip', initials: 'KD', name: 'Kip Dufresne', chain: 'C' },
  nia: { id: 'nia', initials: 'NC', name: 'Nia Castellane', chain: 'D' },
  brine: { id: 'brine', initials: 'AB', name: 'Auntie Brine', chain: 'E' },
  toad: { id: 'toad', initials: 'TL', name: 'Toad Lisk', chain: 'F' },
};
export const CONTACT_IDS = Object.keys(CONTACTS);

// The order the gold pin follows when several missions are open (a direct
// player; A5 jumps the queue as soon as it opens).
export const NEXT_ORDER = [
  'A1', 'A2', 'B1', 'C1', 'A3', 'D1', 'B2', 'E1', 'C2', 'F1', 'D2', 'A4',
  'B3', 'C3', 'D3', 'E2', 'F2', 'B4', 'C4', 'D4', 'E3', 'F3', 'F4', 'A5',
];

// Pars (docs/PLAYTEST.md 9). The medal rule
// (core/mission.js) wants two targets for gold: a time and a style score,
// and counts a missing one as not met. Style points come from landed jumps
// only, so a style score is asked only where the mission is about jumps (A1,
// C1). Every other row asks for a clean run instead: `clean(time)` sets the
// style target to CLEAN_STYLE, and the host (systems/story.js) scores
// CLEAN_STYLE while the run has no miss and no skip, else 0. So: bronze
// finished, silver under the time or clean, gold both.
// Times: the seen bot's time (docs/seen/play-*.json) plus at least 15
// percent, never tighter than the first guess; rows the bot has not timed
// keep the first guess (test/pars.test.js lists them).
export const CLEAN_STYLE = 1;
export const clean = (time) => ({ time, style: CLEAN_STYLE, clean: true });
const ROWS = [
  // Chain A: A1 to A3 (package 4), A4 and A5 (package 14).
  {
    id: 'A1', chain: 'A', giver: 'oda', title: 'Check-In',
    brief: ['Welcome to South Beach.', 'Room 6 is yours. Get here in one piece.'],
    needs: [], start: { street: 'Ocean Drive', cross: '5th Street' },
    stages: [
      { kind: 'beat', text: 'Floor it', checkpoint: true, limit: 0 },
      { kind: 'beat', text: 'Skim two cars', checkpoint: true, limit: 0 },
      { kind: 'beat', text: 'Jump the ramp at 8th', checkpoint: true, limit: 0 },
      { kind: 'escape', text: 'Shake the star', checkpoint: true, limit: 0 },
      { kind: 'park', text: 'Park at the Tangerine Court', checkpoint: true, limit: 0 },
    ],
    par: { time: 240, style: 300 }, reward: ['safehouse-1', 'weapon-rattler', 'outfit-bowling', 'car-firstkeys'],
  },
  {
    id: 'A2', chain: 'A', giver: 'oda', title: 'Room Service',
    brief: ['A four tier cake, three hotels.', 'Three minutes. Mind the scooters.'],
    needs: [], start: { street: 'Ocean Drive', front: 'Tangerine Court' },
    stages: [
      { kind: 'board', text: 'Take the hotel van', checkpoint: true, limit: 0 },
      { kind: 'stop', text: 'First hotel', checkpoint: true, limit: 180 },
      { kind: 'stop', text: 'Second hotel', checkpoint: true, limit: 180 },
      { kind: 'stop', text: 'Third hotel', checkpoint: true, limit: 180 },
    ],
    par: clean(180), reward: ['car-van'],
  },
  {
    id: 'A3', chain: 'A', giver: 'oda', title: 'Valet Roulette',
    brief: ['Valet jacket, Club Undertow.', 'Take the bookkeeper\'s car. Park it at Varga\'s.'],
    needs: [], start: { street: 'Collins Avenue', front: 'Club Undertow' },
    stages: [
      { kind: 'board', text: 'Take the sports car', checkpoint: true, limit: 0 },
      { kind: 'escape', text: 'Lose two stars', checkpoint: true, limit: 0 },
      { kind: 'park', text: 'Park inside Varga\'s Lift', checkpoint: true, limit: 0 },
    ],
    par: clean(185), reward: ['car-sports', 'outfit-valet'],
  },
  // A4 and A5 (package 14): the content (places, cars, boats, the
  // helicopter) is src/world/sbfinale.js and src/systems/storyfinale.js.
  // Pars: the first guesses (210 s, 330 s) kept, as the table's rule asks;
  // the seen bot (docs/seen/play-hour.json) is well under both.
  {
    id: 'A4', chain: 'A', giver: 'oda', title: 'Counting Night',
    brief: ['Their cash van leaves the club.', 'Stop it before 23rd. Bring it to the pier.'],
    needs: [], start: { street: 'Collins Avenue', front: 'Club Undertow' },
    stages: [
      { kind: 'board', text: 'Get in Oda\'s car', checkpoint: true, limit: 0 },
      { kind: 'chase', text: 'Ram the cash van', checkpoint: true, limit: 0, need: 3 },
      { kind: 'board', text: 'Take the cash van', checkpoint: true, limit: 0 },
      { kind: 'park', text: 'Van to Lummus Landing', checkpoint: false, limit: 0 },
    ],
    par: clean(210), reward: ['weapon-buzzbox'],
  },
  {
    id: 'A5', chain: 'A', giver: 'oda', title: 'High Tide',
    brief: ['Marla is leaving town. Everyone helps.', 'Car, copter, boat. Send her for a swim.'],
    needs: [], start: { street: 'Collins Avenue', cross: '23rd Street' },
    stages: [
      { kind: 'board', text: 'Get in Oda\'s car', checkpoint: true, limit: 0 },
      { kind: 'chase', text: 'Act 1: catch Marla\'s limo', checkpoint: true, limit: 0 },
      { kind: 'board', text: 'Act 2: Toad\'s copter', checkpoint: true, limit: 0, vehicle: 'heli' },
      { kind: 'chase', text: 'Follow her speedboat', checkpoint: true, limit: 0 },
      { kind: 'board', text: 'Drop into Brine\'s boat', checkpoint: false, limit: 0 },
      { kind: 'wreck', text: 'Act 3: ram the yacht', checkpoint: true, limit: 0, need: 3 },
      { kind: 'hold', text: 'Marla takes a dip', limit: 0 },
    ],
    par: clean(330), reward: ['car-bigtide', 'look-chrome'],
  },
  // Chain B: filled (package 8; its content is src/world/sbpinks.js, run by src/systems/storypinks.js).
  {
    id: 'B1', chain: 'B', giver: 'pip', title: 'Shakedown Lap',
    brief: ['Two laps against three Anchors.', 'Finish first. Lincoln Road is the last stretch.'],
    needs: [], start: { street: 'Washington Avenue', cross: '15th Street' },
    stages: [
      { kind: 'board', text: 'Take the muscle car', checkpoint: true, limit: 0 },
      { kind: 'race', text: 'Two laps, finish first', checkpoint: true, limit: 0, laps: 2, rivals: 3 },
    ],
    par: clean(160), reward: ['car-varga', 'look-varga'],
  },
  {
    id: 'B2', chain: 'B', giver: 'pip', title: 'Hot Wire',
    brief: ['Three marked cars, six minutes.', 'To my lift, under half damage.'],
    needs: [], start: { street: 'Washington Avenue', front: 'Varga\'s Lift' },
    stages: [
      { kind: 'board', text: 'Steal the green compact', checkpoint: true, limit: 0 },
      { kind: 'park', text: 'Bring it to Pip\'s lift', checkpoint: false, limit: 0 },
      { kind: 'board', text: 'Steal the yellow sedan', checkpoint: true, limit: 0 },
      { kind: 'park', text: 'Bring it to Pip\'s lift', checkpoint: false, limit: 0 },
      { kind: 'board', text: 'Jack the valet\'s car', checkpoint: true, limit: 0 },
      { kind: 'park', text: 'Bring it to Pip\'s lift', checkpoint: false, limit: 0 },
    ],
    par: clean(180), reward: ['bike-sport'],
  },
  {
    id: 'B3', chain: 'B', giver: 'pip', title: 'Midnight Mile',
    brief: ['Ocean Drive, 14th to 5th, at night.', 'Boost refills at every cross street.'],
    needs: [], start: { street: 'Ocean Drive', cross: '14th Street' },
    stages: [
      { kind: 'board', text: 'Get in a car', checkpoint: true, limit: 0 },
      { kind: 'race', text: 'Through the speed line first', checkpoint: true, limit: 0, rivals: 3 },
    ],
    par: clean(75), reward: ['car-sunchaser', 'look-goldwheels'],
  },
  {
    id: 'B4', chain: 'B', giver: 'pip', title: 'Title Fight',
    brief: ['Marla\'s champion, up Collins.', 'Cops at 17th, a roadblock at 30th.'],
    needs: [], start: { street: 'Collins Avenue', cross: '5th Street' },
    stages: [
      { kind: 'board', text: 'Get in a car', checkpoint: true, limit: 0 },
      { kind: 'race', text: 'Beat him to 17th Street', checkpoint: true, limit: 0, rivals: 1 },
      { kind: 'race', text: 'Beat him to 30th Street', checkpoint: true, limit: 0, rivals: 1 },
      { kind: 'race', text: 'Beat him to the Grand Crescent', checkpoint: true, limit: 0, rivals: 1 },
    ],
    par: clean(300), reward: ['car-ghostwake'],
  },
  // Chain C
  {
    id: 'C1', chain: 'C', giver: 'kip', title: 'Opening Act',
    brief: ['Three jumps, ninety seconds.', 'Reach 3,000 style points.'],
    needs: [], start: { street: 'Ocean Drive', front: 'Lummus Park lawn' },
    stages: [
      { kind: 'hold', text: 'Park kicker', checkpoint: true, limit: 90, style: 3000 },
      { kind: 'hold', text: 'Ramp truck on the promenade', checkpoint: true, limit: 90, style: 3000 },
      { kind: 'hold', text: 'Over the four buses', checkpoint: true, limit: 90, style: 3000 },
    ],
    par: { time: 75, style: 3000 }, reward: ['bike-street', 'outfit-stunt'],
  },
  // C2 to C4: filled by package 9 (content in world/sbchainc.js, systems/storychainc.js).
  {
    id: 'C2', chain: 'C', giver: 'kip', title: 'Wrecking Hour',
    brief: ['The Anchors put cabanas on my sand.', 'Sixty seconds in a crew cab. Flatten it.'],
    needs: [], start: { street: 'Ocean Drive', cross: '12th Street' },
    stages: [
      { kind: 'board', text: 'Take the crew cab', checkpoint: true, limit: 0 },
      { kind: 'go', text: 'Onto the sand', checkpoint: true, limit: 0 },
      { kind: 'hold', text: 'Smash 25 props, wreck 3 cars', checkpoint: true, limit: 60, need: 25 },
    ],
    par: clean(60), reward: ['weapon-thumper'],
  },
  {
    id: 'C3', chain: 'C', giver: 'kip', title: 'Wrong Way Derby',
    brief: ['Collins at sunset. The wrong way.', 'Ten head on misses in sixty seconds.'],
    needs: [], start: { street: 'Collins Avenue', cross: '15th Street' },
    stages: [
      { kind: 'board', text: 'Take Kip\'s muscle car', checkpoint: true, limit: 0 },
      { kind: 'hold', text: '10 head on misses', checkpoint: true, limit: 60, need: 10 },
    ],
    par: clean(50), reward: ['weapon-fizzpop', 'outfit-gold'],
  },
  {
    id: 'C4', chain: 'C', giver: 'kip', title: 'The Big Splash',
    brief: ['A ramp on the pier. Brine\'s boat below.', 'Land on the sand bar. Everyone is watching.'],
    needs: [], start: { street: 'Ocean Drive', cross: '10th Street' },
    stages: [
      { kind: 'board', text: 'Take Kip\'s stunt car', checkpoint: true, limit: 0 },
      { kind: 'go', text: 'Run up on the beach', checkpoint: true, limit: 0 },
      { kind: 'hold', text: 'Jump to the sand bar', checkpoint: true, limit: 0 },
      { kind: 'hold', text: 'Stuck it!', limit: 0 },
    ],
    par: clean(60), reward: ['car-tidewinder'],
  },
  // Chain D (package 11): the content (places, people, cars, the camera
  // checks) is src/world/sbchaind.js and src/systems/storychaind.js.
  {
    id: 'D1', chain: 'D', giver: 'nia', title: 'Money Shot',
    brief: ['Anchors are nailing SOLD boards.', 'Three hotels. Get them in the act.'],
    needs: [], start: { street: 'Washington Avenue', front: 'Lincoln Road' },
    stages: [
      { kind: 'photo', text: 'Snap the Anchor: the Starfish', checkpoint: true, limit: 0, need: 1 },
      { kind: 'photo', text: 'Snap the Anchor: the Bluebird', checkpoint: true, limit: 0, need: 1 },
      { kind: 'photo', text: 'Snap the Anchor: the Puffin', checkpoint: true, limit: 0, need: 1 },
    ],
    par: clean(240), reward: ['outfit-press', 'camera-zoom'],
  },
  {
    id: 'D2', chain: 'D', giver: 'nia', title: 'Tail Light',
    brief: ['A courier goes to the stash.', 'Stay 80 to 230 ft back. Shoot the handoff.'],
    needs: [], start: { street: 'Washington Avenue', front: 'Lincoln Road' },
    stages: [
      { kind: 'tail', text: 'Tail the courier', checkpoint: true, limit: 0 },
      { kind: 'tail', text: 'Keep tailing him', checkpoint: true, limit: 0 },
      { kind: 'tail', text: 'Tail him to the stash', checkpoint: true, limit: 0 },
      { kind: 'tail', text: 'Follow him on foot', checkpoint: true, limit: 0 },
      { kind: 'photo', text: 'Shoot the handoff', checkpoint: true, limit: 0, need: 1 },
    ],
    par: clean(260), reward: [],
  },
  {
    id: 'D3', chain: 'D', giver: 'nia', title: 'Paparazzi Run',
    brief: ['I ride with you. Get me beside him.', 'Two seconds, three times.'],
    needs: [], start: { street: 'Washington Avenue', front: 'Lincoln Road' },
    stages: [
      { kind: 'chase', text: 'Pull up beside him', checkpoint: true, limit: 0 },
      { kind: 'chase', text: 'Beside him again', checkpoint: true, limit: 0 },
      { kind: 'chase', text: 'One more, beside him', checkpoint: true, limit: 0 },
    ],
    par: clean(200), reward: ['car-nightheron'],
  },
  {
    id: 'D4', chain: 'D', giver: 'nia', title: 'Extra Edition',
    brief: ['The expose is printed.', 'Five newsstands, no stopping. Then lose them.'],
    needs: [], start: { street: 'Washington Avenue', front: 'Lincoln Road' },
    stages: [
      { kind: 'rings', text: 'Five newsstands', checkpoint: true, limit: 180 },
      { kind: 'escape', text: 'Lose two stars', checkpoint: true, limit: 180 },
    ],
    par: clean(240), reward: ['radio-station'],
  },
  // Chain E: filled by package 12 (content in world/sbchaine.js, systems/storychaine.js).
  {
    id: 'E1', chain: 'E', giver: 'brine', title: 'Catch of the Day',
    brief: ['The Anchors dumped five crates.', 'Bring them to my pier. Two minutes.'],
    needs: [], start: { street: 'Ocean Drive', front: 'Lummus Landing' },
    stages: [
      { kind: 'board', text: 'Take Brine\'s speedboat', checkpoint: true, limit: 0 },
      { kind: 'hold', text: 'Land five crates at the pier', checkpoint: true, limit: 120, need: 5 },
    ],
    par: clean(100), reward: ['boat-speed', 'safehouse-brine'],
  },
  {
    id: 'E2', chain: 'E', giver: 'brine', title: 'Wake Up Call',
    brief: ['Smugglers running north from 5th.', 'Ram them three times. Not past Palm Rock.'],
    needs: [], start: { street: 'Ocean Drive', front: 'Lummus Landing' },
    stages: [
      { kind: 'board', text: 'Take Brine\'s speedboat', checkpoint: true, limit: 0 },
      { kind: 'go', text: 'Out to 5th Street', checkpoint: true, limit: 0 },
      { kind: 'hold', text: 'Ram the smuggler three times', checkpoint: true, limit: 0, need: 3 },
      { kind: 'hold', text: 'They beached it', limit: 0 },
    ],
    par: clean(240), reward: ['boat-fast'],
  },
  {
    id: 'E3', chain: 'E', giver: 'brine', title: 'Slow Boat',
    brief: ['My old ferry takes the stock out.', 'Guard her three minutes, dear.'],
    needs: [], start: { street: 'Ocean Drive', front: 'Lummus Landing' },
    stages: [
      { kind: 'board', text: 'Take Brine\'s speedboat', checkpoint: true, limit: 0 },
      { kind: 'go', text: 'Meet the ferry', checkpoint: true, limit: 0 },
      { kind: 'hold', text: 'Wave 1 of 3: guard her', checkpoint: true, limit: 60 },
      { kind: 'hold', text: 'Wave 2 of 3: guard her', checkpoint: true, limit: 60 },
      { kind: 'hold', text: 'Wave 3 of 3: the barge', checkpoint: true, limit: 60 },
    ],
    par: clean(230), reward: ['boat-big'],
  },
  // Chain F (package 13): the content (the crafts, rings, roofs, people and
  // cars) is src/world/sbchainf.js and src/systems/storychainf.js.
  {
    id: 'F1', chain: 'F', giver: 'toad', title: 'Banner Day',
    brief: ['You fly. I will hold on and narrate.', 'Six low rings, then flyers on three roofs.'],
    needs: [], start: { street: 'Ocean Drive', front: 'Toad\'s helipad' },
    stages: [
      { kind: 'board', text: 'Get in Toad\'s helicopter', checkpoint: true, limit: 0, vehicle: 'heli' },
      { kind: 'rings', text: 'Six low rings', checkpoint: true, limit: 180 },
      { kind: 'hold', text: 'Flyers: hover over Coral Crown', checkpoint: true, limit: 0 },
      { kind: 'hold', text: 'Flyers: hover over Seashell', checkpoint: true, limit: 0 },
      { kind: 'hold', text: 'Flyers: the Tangerine Court', checkpoint: true, limit: 0 },
    ],
    par: clean(150), reward: ['weapon-mines', 'outfit-aviator'],
  },
  {
    id: 'F2', chain: 'F', giver: 'toad', title: 'Roof Service',
    brief: ['Four Anchors on a tower roof.', 'Three cases. Then lose three stars.'],
    needs: [], start: { street: 'Ocean Drive', front: 'Toad\'s helipad' },
    stages: [
      { kind: 'board', text: 'Get in Toad\'s helicopter', checkpoint: true, limit: 0, vehicle: 'heli' },
      { kind: 'go', text: 'Land on the tower roof', checkpoint: true, limit: 0 },
      { kind: 'clear', text: 'Knock out the roof crew', checkpoint: true, limit: 0, need: 4 },
      { kind: 'collect', text: 'Pick up the cases', checkpoint: true, limit: 0, need: 3 },
      { kind: 'board', text: 'Back in the helicopter', checkpoint: true, limit: 0, vehicle: 'heli' },
      { kind: 'escape', text: 'Lose three stars at the pad', checkpoint: false, limit: 0 },
    ],
    par: clean(240), reward: ['weapon-gull'],
  },
  {
    id: 'F3', chain: 'F', giver: 'toad', title: 'Eye in the Sky',
    brief: ['Searchlight on their getaway car.', 'Forty five seconds lit. Pip does the rest.'],
    needs: [], start: { street: 'Ocean Drive', front: 'Toad\'s helipad' },
    stages: [
      { kind: 'board', text: 'Get in the searchlight copter', checkpoint: true, limit: 0, vehicle: 'patrolheli' },
      { kind: 'go', text: 'Find the getaway car', checkpoint: true, limit: 0 },
      { kind: 'hold', text: 'Beam on the car: 45 s', checkpoint: true, limit: 0, hold: 45 },
      { kind: 'go', text: 'Land in front of him', checkpoint: false, limit: 0 },
    ],
    par: clean(180), reward: ['heli-search'],
  },
  {
    id: 'F4', chain: 'F', giver: 'toad', title: 'Paint the Town',
    brief: ['Five violet trucks up Collins.', 'Paint bombs on all five before the rally.'],
    needs: [], start: { street: 'Ocean Drive', front: 'Toad\'s helipad' },
    stages: [
      { kind: 'board', text: 'Get in the bomber copter', checkpoint: true, limit: 0, vehicle: 'heavyheli' },
      { kind: 'go', text: 'Catch the parade on Collins', checkpoint: true, limit: 0 },
      { kind: 'wreck', text: 'Paint the trucks', checkpoint: true, limit: 0, need: 5 },
    ],
    par: clean(220), reward: ['safehouse-penthouse'],
  },
];

// What opens a mission beyond "the one before it in its chain" (2.4).
const OPENS = {
  A4: [{ chains: 2, min: 2 }], A5: [{ finished: 3 }],
  B1: ['A2'], C1: ['A2'], D1: ['A3'],
  E1: [{ any: ['B1', 'C1'] }], F1: [{ any: ['D1', 'E1'] }],
};

function build() {
  const out = [];
  const lastOf = {};
  for (const row of ROWS) {
    const m = { ...row, needs: [] };
    if (lastOf[m.chain]) m.needs.push(lastOf[m.chain]);
    if (OPENS[m.id]) m.needs.push(...OPENS[m.id]);
    lastOf[m.chain] = m.id;
    out.push(m);
  }
  return out;
}

export const MISSIONS = build();
export const MISSION_IDS = MISSIONS.map((m) => m.id);
export const MISSION_BY_ID = Object.fromEntries(MISSIONS.map((m) => [m.id, m]));

// Every id a mission can hand over (core/story.js keeps the granted ones).
export const REWARD_IDS = [...new Set(MISSIONS.flatMap((m) => m.reward))];
