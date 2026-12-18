// South Beach launch content (v0.58, docs/SOUTH_BEACH_LAUNCH.md 1): the
// garages, adventures, locked routes and secrets of the only launch map.
// Before this the slice held none of them (every hand-placed one lies in
// another region, or in the Beach preview through `leaves`). Plain data,
// read by world/garages.js, world/adventures.js and world/regioncontent.js
// in the shapes of their own tables, so the existing systems run them.
//
// Every id here is South Beach only: the Beach preview (whose crop covers
// the slice) lists them in its `leaves` (world/regions.js), so each still
// lives in exactly one region. The whole box (`?map=miami`) builds them
// too. Names are invented; the anchors are points on the real streets,
// shore and water of the slice data (x east, z south, meters).
//
// Pure: no three.js, no DOM.

export const SB_REGION = 'south-beach';

// ---- Garages (GARAGE_DEFS shape, appended after the twelve) -------------
// Anchors keep 1,200 m from g-beach (3900, -1200) so the whole box, which
// builds every garage, still finds each a spot GARAGE_APART from the rest.
export const SB_GARAGE_DEFS = [
  // The first garage: a lock-up off Ocean Drive, on the map from the start
  // (known), a short walk from the spawn: storage and the paint shop from
  // the first minute.
  { id: 'g-sb-deco', name: 'Deco Lock-up', hood: 'Miami Beach', x: 4868, z: -413, known: true, locked: null },
  // Found by driving near it: the quiet blocks by Chase Avenue and 41st.
  { id: 'g-sb-nautilus', name: 'Nautilus Yard', hood: 'Miami Beach', x: 4450, z: -3350, known: false, locked: null },
  // Opened by the Creekside adventure: a boathouse shed by Indian Creek.
  { id: 'g-sb-creek', name: 'Creekside Boathouse', hood: 'Miami Beach', x: 5250, z: -2700, known: false, locked: 'a-sb-creekside' },
];

// ---- Adventures (ADVENTURE_DEFS shape, appended after the sixteen) ------
const S = (clue, at, o = {}) => ({ clue, at, r: o.r || 15, minY: o.minY ?? null, mode: o.mode || 'any', stunt: o.stunt || null, hint: o.hint || 120 });
const R = (score, o = {}) => ({ score, garage: o.garage || null, car: o.car || null, route: o.route || null });
// KIND_SCORE of world/adventures.js (kept in step by test/sbcontent.test.js).
const SCORE = { lookout: 1000, hidden: 1000, clue: 1500, tour: 1500 };

export const SB_ADVENTURE_DEFS = [
  {
    // Reward car 1 of 3 at launch: Sunchaser.
    id: 'a-sb-sunchaser', name: 'Pastel Trail', kind: 'clue', order: 'seq', needs: [],
    giver: { type: 'talker', x: 4930, z: 120, garage: null, line: 'A muralist left her car to whoever follows her colors through the Deco blocks. Start on Española Way.' },
    steps: [
      S('Start under the arches of Española Way, where her pink is on every wall.', { anchor: { x: 4600, z: -770 } }, { r: 18, hint: 120 }),
      S('Her mint green leads north to the walking street of shops.', { anchor: { x: 4300, z: -1175 } }, { r: 20, hint: 140 }),
      S('The last mark is on the lawn in front of the concert hall with the big screen.', { anchor: { x: 4610, z: -1300 } }, { r: 22, hint: 120 }),
    ],
    reward: R(SCORE.clue, { car: 'sunchaser' }),
  },
  {
    // Reward car 2 of 3: Tidewinder, the pickup under a tarp.
    id: 'a-sb-tidewinder', name: 'Under the Tarp', kind: 'hidden', order: 'seq', needs: [],
    giver: { type: 'sign', x: 3800, z: -1500, garage: null, line: 'Notice: a boat mechanic swears a pickup has sat under a tarp in a parking lot on the bay for years. Finders keepers.' },
    steps: [S('At the back of a parking lot on the bay side, near the boat yards.', { lot: ['carpark'], near: { x: 3650, z: -1650 }, within: 300 }, { r: 10, hint: 170 })],
    reward: R(SCORE.hidden, { car: 'tidewinder' }),
  },
  {
    // Reward car 3 of 3: Night Heron (helicopters only; one waits on the
    // Lummus Park pad).
    id: 'a-sb-nightheron', name: 'Heron\'s Perch', kind: 'lookout', order: 'seq', needs: [],
    giver: { type: 'sign', x: 4980, z: -560, garage: null, line: 'Notice: land on the roof of a tower up the beach and a dark sedan is yours. Helicopters only.' },
    steps: [S('Land on the roof of a tall tower on the beach, north of the canal.', { roof: { x: 5450, z: -2550 } }, { r: 15, mode: 'air', hint: 120 })],
    reward: R(SCORE.lookout, { car: 'nightheron' }),
  },
  {
    // The tour: three ends of the beach. Opens the Ocean Drive Dash.
    id: 'a-sb-pointe', name: 'Pointe to Park', kind: 'tour', order: 'any', needs: [],
    giver: { type: 'start', x: 0, z: 0, garage: null, line: 'Locals say you have not seen South Beach until you have stood at all three ends of it.' },
    steps: [
      S('The far south tip, where the ships come in through the cut.', { anchor: { x: 4720, z: 1330 } }, { r: 18, hint: 140 }),
      S('The lifeguard stands on the sand across from Ocean Drive.', { anchor: { x: 5080, z: -350 } }, { r: 18, hint: 140 }),
      S('The boardwalk behind the museum park, up the beach.', { anchor: { x: 5160, z: -1950 } }, { r: 18, hint: 160 }),
    ],
    reward: R(SCORE.tour, { route: 'street-x-sb-ocean' }),
  },
  {
    // The boat one: the ship channel and the bay south of the causeway
    // (boats wait at Pointe Marina; the causeway fill closes this water
    // off from the rest of the bay).
    id: 'a-sb-cutwater', name: 'Cutwater', kind: 'clue', order: 'seq', needs: [],
    giver: { type: 'talker', x: 4560, z: 1180, garage: null, line: 'The harbor pilots take a boat down the ship channel and out past the islands at dusk. Fancy it?' },
    steps: [
      S('Take a boat into the ship channel off the south tip.', { water: { x: 4260, z: 1600 } }, { r: 22, mode: 'boat', hint: 140 }),
      S('West down the channel, past the end of the marina.', { water: { x: 3650, z: 1450 } }, { r: 22, mode: 'boat', hint: 160 }),
      S('Out to the open bay at the far west end of the channel.', { water: { x: 3250, z: 1600 } }, { r: 22, mode: 'boat', hint: 160 }),
    ],
    reward: R(SCORE.clue, { route: 'boat-x-sb-channel' }),
  },
  {
    // Opens the third garage.
    id: 'a-sb-creekside', name: 'Creekside', kind: 'clue', order: 'seq', needs: [],
    giver: { type: 'sign', x: 5050, z: -2150, garage: null, line: 'Notice: the old boathouse on Indian Creek has a new lock and a spare key. Follow the creek.' },
    steps: [
      S('Start where 41st Street crosses the creek, up the beach.', { anchor: { x: 5420, z: -3700 } }, { r: 22, hint: 140 }),
      S('Follow the creek south, past the little bridges on the drive.', { anchor: { x: 5450, z: -3150 } }, { r: 20, hint: 160 }),
      S('Where the creek bends toward the canal, find the boathouse.', { garage: 'g-sb-creek' }, { r: 18, hint: 140 }),
    ],
    reward: R(SCORE.clue, { garage: 'g-sb-creek' }),
  },
];

// ---- Locked routes (ROUTE_SPECS shape): repeatable record runs ---------
export const SB_ROUTE_SPECS = {
  street: [
    { id: 'street-x-sb-ocean', name: 'Ocean Drive Dash', laps: 1, locked: 'a-sb-pointe',
      blurb: 'One fast lap of the Deco blocks: down Ocean Drive to the point and back up Washington Avenue.',
      via: [{ x: 4990, z: -800 }, { x: 4880, z: 1150 }, { x: 4600, z: 1050 }, { x: 4640, z: -800 }] },
  ],
  boats: [
    { id: 'boat-x-sb-channel', name: 'Channel Slalom', r: 12, locked: 'a-sb-cutwater',
      blurb: 'From Pointe Marina down the ship channel and back, round the buoys.',
      start: { x: 3880, z: 1180 },
      gates: [{ x: 3650, z: 1300 }, { x: 3400, z: 1450 }, { x: 3600, z: 1620 }, { x: 3950, z: 1620 }, { x: 4250, z: 1560 }] },
  ],
};

// ---- Secrets (placeSecrets spec): the six, hidden in South Beach --------
// Same six ids as everywhere (saves keep one found list), new places and
// notes. The Ghostwake garage is the reward for all six.
export const SB_SECRET_SPEC = {
  // Sinking just off the north shore of the ship channel.
  'drowned-box': { x: 4500, z: 1330 },
  // A lounge on a mid-beach hotel roof.
  'roof-garden': { region: { x0: 5350, z0: -3700, x1: 5800, z1: -2700 } },
  // An arch in the bay seawall off West Avenue.
  'the-gullet': { x: 3700, z: -250 },
  // A rusty light on the tip of an island along Venetian Way.
  rustlamp: { x: 3280, z: -1230 },
  // The service alleys between Ocean Drive, Collins and Washington.
  'tag-alley': { region: { x0: 4560, z0: -760, x1: 4980, z1: 360 } },
  // Flamingo Park.
  'lone-ride': { x: 4300, z: -720 },
  // Ghostwake: a lock-up on the bay side by the Sunset islands.
  garage: { x: 3700, z: -2600 },
};

export const SB_SECRET_NOTES = {
  'drowned-box': 'A shipping container sinking off the south tip, in the ship channel.',
  'roof-garden': 'Somebody keeps a lounge on a mid-beach hotel roof nobody can walk up to.',
  'the-gullet': 'A dark arch in the bay seawall off West Avenue.',
  rustlamp: 'A rusted little light on the tip of an island along Venetian Way.',
  'tag-alley': 'A Deco service alley with a tag that was not there yesterday.',
  'lone-ride': 'A playground in Flamingo Park with one ride too many.',
};

export const SB_GARAGE_IDS = SB_GARAGE_DEFS.map((d) => d.id);
export const SB_ADVENTURE_IDS = SB_ADVENTURE_DEFS.map((d) => d.id);
export const SB_ROUTE_IDS = [...SB_ROUTE_SPECS.street, ...SB_ROUTE_SPECS.boats].map((r) => r.id);
// What the Beach preview leaves to the slice (world/regions.js).
export const SB_ONLY = [...SB_GARAGE_IDS, ...SB_ADVENTURE_IDS, ...SB_ROUTE_IDS];
