// Ocean Drive fronts matched to the real street (docs/REAL_BUILDINGS.md
// "Hand-matched fronts"). Pure data: no three.js, no DOM, no randomness.
//
// One row per real building between 5th and 15th Street, keyed by its
// footprint id in the whole map file (building.fp, stable: the map tools
// never reorder buildings). A row overrides the seeded pick of
// world/sbfronts.js makeRecipe with what the real front looks like from
// the street. Every row was checked against openly licensed photos of
// the building on Wikimedia Commons (docs/REAL_BUILDINGS_PHOTOS.md lists
// the photo of each row); a building without a usable photo has no row
// and keeps the look of its recorded era.
//
// Likeness only: type, look, style, height, shape and placement. Names
// on the signs stay the game's invented ones, and nothing here is a logo,
// a mural or a sign of a real business.
//
// Keys. `at`: the street number, for the reader. `conf`: 'high' (seen
// square on in a recent photo) or 'medium' (seen at an angle, at night or
// on an old postcard). Look: style, body, trim, accent, accent2, neon,
// neon2, eyebrows, portholes, glassBlock, stripes, porch, awnings, tables.
// Shape keys (world/sbfronts.js emitFront):
//   floors     storeys seen in the photo, the ground floor included
//   deck       m, the roof deck: the building's boxes and the face stop
//              here (the map's height is the highest point of the county
//              scan, a sign pylon or a stair head; the deck is the scan's
//              median roof height, checked against the storeys)
//   base       m, with `deck`: the lower wing's height when the deck is a
//              tower's (MATCH_STEPS holds the tower's box)
//   bays       windows across
//   fin, finW, finUp, finAt, finBody, finEdge, finCap
//              the sign pylon: width and rise over the parapet in m, place
//              along the face (0 south end, 1 north end), its color, the
//              color of a lower pylon either side, false for no cap
//   center     { w, color, up, stripes, steps }: the middle bay in its own
//              color, `up` m over the parapet, with vertical stripes and
//              `steps` narrower blocks stepping up over it
//   tower      { side: 'left' | 'right', w, color, up }: the end bay as a
//              corner tower ('left' is the south end, seen from the park)
//   brow       the color of the eyebrow ledges
//   panel      the color of the wall between the windows of a floor
//   ground     the color of the ground floor
//   ribbon     true: one window band a floor
//   crown      true or false: the stepped crown in the middle of the parapet
//   tint, pilasters   false: no tinted panels, no corner pilasters
//   tubes      false: a plain front by day, no neon lines along its edges
//   piers      { n, w, span, up, color } tall piers up the face and past
//              the roof line, each with a cap
//   court      street level, in front of and beside the building:
//              wall { style: 'plain' | 'pierced' | 'arches' | 'rail' |
//              'lattice', h, color, ring, ringR, urns } the low wall along
//              the sidewalk (slots, arched bays, a pipe rail, a tall garden
//              fence), `ring` a round opening standing on it at that place
//              along the lot (0 to 1), `urns` end piers with a ball; steps:
//              n wide steps at the door; canopy { color, h, d } one long
//              canopy on posts; umbrella: color, bigUmbrellas; annex { side, w, h, d, color,
//              terrace } a one storey glass fronted store beside the
//              building with a roof terrace; hedge: true
//   rounded, roundSide, roundR   rounded corners, one side only, radius in m
const WHITE = 0xf6f5f0, CREAM = 0xf3eccf;

export const OCEAN_DRIVE_MATCH = new Map([
  [20733, { at: 640, conf: 'high', style: 'streamline', floors: 7, deck: 23, body: WHITE, trim: 0xffffff, accent: 0x4f7fd0, accent2: 0xa9b1e0, neon: 0x4a9cff, neon2: 0xb46aff, fin: false, rounded: false, eyebrows: 'none', portholes: false, stripes: 0, tint: false, pilasters: false, center: { w: 7.4, color: 0xa9b1e0, up: 0.8, stripes: 4, steps: 1 }, awnings: true, awning: 0x2c5aa0, court: { wall: { style: 'rail', h: 1.0, color: 0x9aa0a8 }, steps: 3, umbrella: 0xa83a2a } }],
  [20719, { at: 650, conf: 'high', style: 'streamline', floors: 3, deck: 12, body: 0xf0eef4, trim: 0xffffff, accent: 0x7fd0b0, accent2: 0xc9c4e6, neon: 0x4a9cff, neon2: 0x59ff9a, fin: false, rounded: false, eyebrows: 'each', brow: 0x5fae96, portholes: false, stripes: 0, pilasters: false, center: { w: 6.6, color: 0x4a63c8, up: 0.5, stripes: 2 }, awnings: true, awning: 0x2c4a90, court: { wall: { style: 'rail', h: 0.9, color: 0xf7f7f3 }, umbrella: 0xe8e0c8, bigUmbrellas: true } }],
  [20704, { at: 660, conf: 'medium', style: 'streamline', floors: 3, deck: 12, body: 0xf5efe6, trim: 0xffffff, accent: 0xe0b45a, accent2: 0xe8a0a0, neon: 0x59ff9a, neon2: 0xffb02e, fin: false, rounded: false, eyebrows: 'none', portholes: false, stripes: 0, tint: 0xeccf8a, center: { w: 4.2, color: 0xf7f2ea, up: 1.0, stripes: 3, steps: 2 }, awning: 0x4f8f6a, awnings: false, court: { canopy: { color: 0x4f7a5a, h: 3.3, d: 4 }, umbrella: 0xe8b84a } }],
  [20778, { at: 700, conf: 'high', style: 'streamline', floors: 3, deck: 11.5, body: WHITE, trim: 0xffffff, accent: 0xe8b4b8, accent2: 0xa8d8c4, neon: 0x59ff9a, neon2: 0xff3a8c, fin: false, rounded: false, eyebrows: 'band', brow: 0xa8d8c4, portholes: false, stripes: 0, tint: false, pilasters: false, tower: { side: 'left', w: 3.8, color: 0xf2dc9a, up: 2.6 }, awnings: false, court: { wall: { style: 'pierced', h: 0.9, color: 0xf7f7f3 }, steps: 2, umbrella: 0xf4f0e4 } }],
  [20779, { at: 720, conf: 'high', style: 'streamline', floors: 5, deck: 16, body: 0xf7f5ee, trim: 0xffffff, accent: 0x4f7fc8, accent2: 0xe6d29a, neon: 0x4a9cff, neon2: 0xfff06a, fin: false, rounded: false, eyebrows: 'none', portholes: false, stripes: 2, tint: false, pilasters: false, center: { w: 6.4, color: 0xf7f5ee, up: 1.4, stripes: 2 }, awnings: false, court: { canopy: { color: 0xf4f2ec, h: 3.2, d: 3 }, umbrella: 0xf4f0e4, bigUmbrellas: true } }],
  [20855, { at: 736, conf: 'high', style: 'streamline', floors: 3, deck: 11, body: 0xf4f3ee, trim: 0xffffff, accent: 0x4a78c8, accent2: 0x8fb0e8, neon: 0x4a9cff, neon2: 0x2ee6ff, fin: true, finW: 1.7, finUp: 3.2, finBody: 0xd9c7e6, finCap: false, rounded: false, eyebrows: 'band', brow: 0x3fa79a, panel: 0xbcd3ea, portholes: false, glassBlock: false, stripes: 0, tint: false, pilasters: false, crown: false, awnings: false, court: { umbrella: 0xe8e2d2, bigUmbrellas: true } }],
  [20780, { at: 740, conf: 'high', style: 'streamline', floors: 3, deck: 10.5, body: 0xf3ecd2, trim: 0xfbf6ea, accent: 0xd6e0a8, accent2: 0xe8c040, neon: 0xff5a3a, neon2: 0xffb02e, fin: false, rounded: false, eyebrows: 'none', portholes: false, stripes: 0, pilasters: false, center: { w: 3.6, color: 0xd6e0a8, up: 1.2, steps: 2 }, awnings: false, court: { umbrella: 0xcdb89a, bigUmbrellas: true } }],
  [20794, { at: 750, conf: 'medium', style: 'streamline', floors: 3, deck: 12, body: WHITE, trim: 0xffffff, accent: 0xf08a70, accent2: 0x5fc4b8, neon: 0x2ee6ff, neon2: 0xff5a3a, fin: false, rounded: false, eyebrows: 'band', brow: 0x5fc4b8, portholes: false, stripes: 0, pilasters: false, center: { w: 3.4, color: 0xc9bfe6, up: 0 }, awnings: false, court: { umbrella: 0xd8b070, bigUmbrellas: true } }],
  [20788, { at: 826, conf: 'medium', style: 'streamline', floors: 4, deck: 14, body: 0xf3ecd6, trim: 0xfbf6ea, accent: 0x2f6b4f, accent2: 0x38b08a, neon: 0x59ff9a, neon2: 0x59ff9a, fin: false, rounded: false, ribbon: true, eyebrows: 'band', brow: 0x2f6b4f, portholes: false, stripes: 0, tint: false, pilasters: false, awnings: false, court: { steps: 2 } }],
  [20793, { at: 860, conf: 'high', style: 'streamline', floors: 3, deck: 12, body: WHITE, trim: 0xffffff, accent: 0xf2a04a, accent2: 0xf4c08a, neon: 0xffb02e, neon2: 0xff5a3a, fin: false, rounded: true, roundSide: 'right', roundR: 3, eyebrows: 'band', brow: 0xf2a04a, portholes: false, stripes: 0, tint: false, tower: { side: 'right', w: 3.6, color: 0xf4c08a, up: 3.4 }, awnings: true, awning: 0xf07a30, court: { wall: { style: 'plain', h: 0.45, color: 0xf2c9a0 }, hedge: true, umbrella: 0xd8c8a8, bigUmbrellas: true } }],
  [20752, { at: 918, conf: 'high', style: 'mediterranean', floors: 3, deck: 13, body: 0xedd3c4, trim: 0xf6f0e8, accent: 0xd9b0a0, accent2: 0xc8a878, neon: 0x4a9cff, awnings: false, court: { wall: { style: 'plain', h: 0.6, color: 0x9a7a52 }, hedge: true, umbrella: 0x2c6ad0, bigUmbrellas: true } }],
  [20798, { at: 940, conf: 'high', style: 'streamline', floors: 3, deck: 12.5, body: CREAM, trim: 0xfbf6ea, accent: 0x3559a8, accent2: 0xe8d27a, neon: 0x4a9cff, neon2: 0xfff06a, fin: true, finW: 2.4, finUp: 6, finBody: 0x3559a8, finEdge: 0xf0e2a0, finCap: false, rounded: false, ribbon: true, eyebrows: 'band', brow: 0x3559a8, portholes: false, glassBlock: false, stripes: 3, tint: false, pilasters: false, crown: false, awnings: false, court: { canopy: { color: 0xf4f2ec, h: 3.2, d: 3.5 }, steps: 2, stepColor: 0x9a4a3a } }],
  [21303, { at: 960, conf: 'high', style: 'mediterranean', floors: 5, deck: 17, body: 0xf1efe9, trim: 0x8f9bb8, accent: 0xd9863c, accent2: 0xe9c98a, neon: 0xff5a3a, ground: 0xe9c98a, awnings: false, court: { umbrella: 0xe8502a, bigUmbrellas: true } }],
  [22368, { at: 1020, conf: 'high', style: 'stepped', floors: 5, deck: 17.5, bays: 3, body: 0xf4f3ef, trim: 0xffffff, accent: 0xe4e2da, accent2: 0xd8d6ce, neon: 0x2ee6ff, neon2: 0x59ff9a, fin: false, eyebrows: 'each', brow: 0xf4f3ef, portholes: false, stripes: 0, tint: false, pilasters: false, crown: false, center: { w: 3.4, color: 0xf4f3ef, up: 0.5, steps: 2 }, awnings: false, court: { wall: { style: 'rail', h: 0.9, color: 0x3a3a3a } } }],
  [21297, { at: 1052, conf: 'medium', style: 'stepped', floors: 3, deck: 11.5, body: 0xf7f6f1, trim: 0xffffff, accent: 0x9cc4e4, accent2: 0xcfe0ee, neon: 0x4a9cff, neon2: 0x2ee6ff, fin: true, finW: 2.6, finUp: 2.4, finBody: 0xf7f6f1, finCap: false, eyebrows: 'each', brow: 0xf7f6f1, portholes: false, glassBlock: false, stripes: 0, tint: false, pilasters: false, crown: false, center: { w: 4.4, color: 0xf7f6f1, up: 1.2, steps: 2 }, awnings: false, court: { wall: { style: 'plain', h: 0.55, color: 0xf7f7f3 }, hedge: true, steps: 2, umbrella: 0x2f7a5a } }],
  [21296, { at: 1116, conf: 'high', style: 'mediterranean', floors: 3, deck: 11, body: 0xf0e9d8, trim: 0xf3ede0, accent: 0xb4583c, accent2: 0xc8a878, neon: 0xffb02e, porch: false, awnings: false, tables: 0, court: { wall: { style: 'lattice', h: 1.9, color: 0x2a2a2a }, hedge: true, steps: 3, umbrella: 0xf4f0e4 } }],
  [21269, { at: 1144, conf: 'high', style: 'streamline', floors: 8, deck: 26, base: 16, body: 0xf4f4f0, trim: 0xffffff, accent: 0xf0f0ec, accent2: 0xe8eae6, neon: 0x2ee6ff, neon2: 0x59ff9a, fin: true, finAt: 0.08, finW: 1.8, finUp: 3, finBody: 0xf4f4f0, finCap: false, rounded: false, ribbon: true, eyebrows: 'band', brow: 0xf4f4f0, portholes: false, glassBlock: false, stripes: 0, tint: false, pilasters: false, crown: false, awnings: false, tubes: false, court: { annex: { side: 'left', w: 13, h: 4.2, d: 9, color: 0xf4f4f0 }, wall: { style: 'pierced', h: 1.0, color: 0xf7f7f3, ring: 0.42, ringR: 1.5 }, hedge: true } }],
  [21491, { at: 1220, conf: 'high', style: 'streamline', body: 0xf2efe6, trim: 0xf7f2e6, accent: 0xd9d2c0, accent2: 0xc8b890, neon: 0xffb02e, fin: false, ribbon: false, bays: 7, rounded: false, portholes: true, eyebrows: 'none', stripes: 0, tint: false, awnings: false, center: { w: 9, color: 0xe9e4d6, up: 1.5, stripes: 4, steps: 1 }, court: { wall: { style: 'pierced', h: 1.0, color: 0xf2efe6, urns: true }, steps: 3, umbrella: 0xe8b020, bigUmbrellas: true } }],
  [21290, { at: 1244, conf: 'high', style: 'streamline', floors: 3, deck: 12, body: 0xf7f5ee, trim: 0xffffff, accent: 0xf2d94a, accent2: 0xf6e27a, neon: 0xfff06a, neon2: 0xffb02e, fin: false, rounded: false, eyebrows: 'each', brow: 0xf2d94a, portholes: false, stripes: 0, pilasters: false, porch: true, center: { w: 4.4, color: 0xf7f5ee, up: 1.1, stripes: 3 }, awnings: false }],
  [21294, { at: 1250, conf: 'high', style: 'streamline', floors: 3, deck: 12.5, body: WHITE, trim: 0xffffff, accent: 0xdfe6d6, accent2: 0xcfe0c0, neon: 0xff3a8c, neon2: 0x59ff9a, fin: false, rounded: true, roundR: 3.4, eyebrows: 'band', brow: 0xdfe6d6, portholes: false, stripes: 0, tint: false, awnings: false, tubes: false, piers: { n: 3, w: 1.0, span: 0.3, up: 1.6 }, court: { umbrella: 0xd8ccb8, bigUmbrellas: true } }],
  [21284, { at: 1300, conf: 'high', style: 'streamline', floors: 3, deck: 11, body: 0xf1ede2, trim: 0xfbf6ea, accent: 0xe8d9b0, accent2: 0xd9c9a8, neon: 0xffb02e, fin: false, rounded: true, roundSide: 'left', roundR: 3.6, eyebrows: 'band', brow: 0xe6dcc4, portholes: false, stripes: 0, pilasters: false, center: { w: 3, color: 0xcdbcae, up: 0.4 }, awnings: false, court: { umbrella: 0xb8a890, bigUmbrellas: true } }],
  [21047, { at: 1320, conf: 'high', style: 'streamline', floors: 3, deck: 12, body: 0xeef2f4, trim: 0xffffff, accent: 0xd8a85a, accent2: 0x5fb0a8, neon: 0xffb02e, neon2: 0x2ee6ff, fin: false, rounded: false, eyebrows: 'none', portholes: false, stripes: 0, tint: false, center: { w: 4.6, color: 0xf6f5f0, up: 0.6, stripes: 2 }, awnings: true, awning: 0x2a2a30, court: { wall: { style: 'rail', h: 1.0, color: 0x2a2a2a }, umbrella: 0xf4f0e4 } }],
  [21295, { at: 1400, conf: 'high', style: 'streamline', floors: 6, deck: 19.5, body: WHITE, trim: 0xffffff, accent: 0xf0b89a, accent2: 0xf6ecb0, neon: 0xffb02e, neon2: 0xfff06a, fin: false, rounded: true, roundSide: 'left', roundR: 2.6, eyebrows: 'band', brow: 0xf6f5f0, panel: 0xf6ecb0, portholes: false, stripes: 0, tint: false, center: { w: 2.8, color: WHITE, up: 1.6, stripes: 3 }, awnings: false, court: { wall: { style: 'rail', h: 0.9, color: 0xf7f7f3 }, hedge: true } }],
  [21286, { at: 1410, conf: 'medium', style: 'mediterranean', floors: 3, deck: 13.5, body: 0xf4f1ea, trim: 0xfbf6ea, accent: 0xb4583c, accent2: 0xd9c9a8, neon: 0xb46aff, awnings: true, awning: 0x5a4aa8, court: { wall: { style: 'lattice', h: 1.1, color: 0xf7f7f3 }, umbrella: 0x5a4a8a } }],
  [21285, { at: 1418, conf: 'high', style: 'streamline', floors: 3, deck: 10.5, body: WHITE, trim: 0xffffff, accent: 0x8fd6d6, accent2: 0xbfe6e6, neon: 0x2ee6ff, neon2: 0x2ee6ff, fin: false, rounded: false, ribbon: true, eyebrows: 'band', brow: 0x8fd6d6, portholes: false, stripes: 0, tint: false, pilasters: false, porch: true, awnings: true, awning: 0xf4f0e4, court: { wall: { style: 'pierced', h: 1.0, color: 0xf7f7f3 }, umbrella: 0xf4f0e4, bigUmbrellas: true } }],
  [21291, { at: 1420, conf: 'high', style: 'streamline', floors: 3, deck: 11.5, body: 0xf6f4ec, trim: 0xffffff, accent: 0xbfdde6, accent2: 0xf3e3a0, neon: 0xff3a8c, neon2: 0x2ee6ff, fin: true, finAt: 0.64, finW: 1.3, finUp: 0.9, finBody: 0xf3e3a0, finCap: false, rounded: false, eyebrows: 'band', brow: 0xbfdde6, panel: 0xf3e3a0, portholes: false, glassBlock: false, stripes: 0, tint: false, pilasters: false, crown: false, porch: true, awnings: false, court: { wall: { style: 'arches', h: 1.0, color: 0xf3e3a0 }, steps: 3 } }],
  [21288, { at: 1424, conf: 'high', style: 'streamline', floors: 3, deck: 11.5, body: 0xf6eef0, trim: 0xffffff, accent: 0xe8907a, accent2: 0x8fd0b0, neon: 0x59ff9a, neon2: 0xff5a3a, fin: true, finW: 1.1, finUp: 4, finBody: 0x8fd0b0, finCap: false, rounded: false, eyebrows: 'each', brow: 0xe8907a, portholes: false, glassBlock: false, stripes: 3, tint: false, pilasters: false, crown: false, porch: true, awnings: true, awning: 0xd8b890, court: { wall: { style: 'arches', h: 0.9, color: 0x8fd0b0 } } }],
  [21292, { at: 1430, conf: 'high', style: 'streamline', floors: 3, deck: 12, body: WHITE, trim: 0xffffff, accent: 0x8fb89c, accent2: 0xb8c0b4, neon: 0x59ff9a, neon2: 0x2ee6ff, fin: false, rounded: false, ribbon: true, eyebrows: 'band', brow: 0x8fb89c, portholes: false, stripes: 0, tint: false, pilasters: false, porch: true, center: { w: 4.6, color: 0xb8c0b4, up: 1.4, steps: 2 }, awnings: false, court: { wall: { style: 'pierced', h: 0.9, color: 0xf7f7f3, urns: true } } }],
  [21279, { at: 1440, conf: 'medium', style: 'mediterranean', floors: 3, deck: 12, body: 0xf7f6f1, trim: 0xffffff, accent: 0x5a6a7a, accent2: 0x8fb0e8, neon: 0x4a9cff, porch: true, awnings: false }],
]);

/** The hand-matched row of a footprint, or null. */
export const frontMatch = (fp) => OCEAN_DRIVE_MATCH.get(fp) || null;
/**
 * The height (m) a matched footprint's outline is drawn to, or 0: its roof
 * deck, or its `base` when the building is a tower over a lower wing
 * (MATCH_STEPS holds the tower).
 */
export const deckOf = (fp) => { const m = OCEAN_DRIVE_MATCH.get(fp); return m && m.deck ? m.base || m.deck : 0; };

// Height steps of matched buildings the county model's own steps miss (an
// L-shaped tower over a wing), as the rows of world/sbsteps.gen.js: base
// height, then height, x0, z0, x1, z1 per box, in decimeters. Read off the
// model's roof heights on a 2 m grid.
export const MATCH_STEPS = new Map([
  // 1144: an eight storey slab along the north side, its narrow end on the street, over a wing round a court.
  [21269, [160, 260, 49367, -2835, 49747, -2635]],
]);

// Lots without a color photo, corrected from words only: the National
// Register nomination of the district (reference 79000667, 1979) gives each
// Ocean Drive lot its use, floor count and style. A row here sets the style
// and nothing else, so the colors stay the seeded ones
// ("color unconfirmed" in docs/REAL_BUILDINGS_PHOTOS.md). Only lots whose
// county record shows a building from before 1979 and whose address is
// settled by the map's own name for it.
export const REGISTER_ROWS = new Map([
  [20687, { at: 626, style: 'mediterranean' }], // apartments, 3-story, Med. Rev. (built 1930; the map already gives it three floors)
  [20964, { at: 760, style: 'streamline', body: 0xfad7b0 }], // hotel, 2-story, Internat'l: a plain flat front (built 1925). body: the seeded color it had, kept
]);
export const registerRow = (fp) => REGISTER_ROWS.get(fp) || null;
