// Ocean Drive fronts matched to the real street (docs/REAL_BUILDINGS.md
// "Hand-matched fronts"). Pure data: no three.js, no DOM, no randomness.
//
// One row per real building between 5th and 15th Street, keyed by its
// footprint id in the whole map file (building.fp, stable: the map tools
// never reorder buildings). A row overrides the seeded pick of
// world/sbfronts.js makeRecipe with what the real front looks like from
// the street: its style, wall and accent colors, and its signature
// features (fin, rounded corners, eyebrows, portholes, porch). Width,
// height, floors and bays stay the map's and the county record's.
//
// Likeness only: type, look, style, height, shape and placement. Names
// on the signs stay the game's invented ones, and nothing here is a logo,
// a mural or a sign of a real business.
//
// `at` is the street number on Ocean Drive, for the reader. `conf` is how
// sure the row is: 'high' (a well known front, colors and features sure),
// 'medium' (style and main color sure), 'low' (style from the era, color
// a best estimate). Rows are from general knowledge of the district and
// are to be checked against licensed photos or D's eye; a wrong row is
// one line to fix.
const WHITE = 0xfdfbf6, CREAM = 0xfbf6ea, IVORY = 0xf3ead6;

export const OCEAN_DRIVE_MATCH = new Map([
  [20795, { at: 530, conf: 'low', style: 'streamline', body: WHITE, accent: 0x2a9d9d, accent2: 0x8fdcda, neon: 0x2ee6ff }],
  [20733, { at: 640, conf: 'medium', style: 'stepped', body: WHITE, trim: 0xffffff, accent: 0x7d8fd6, accent2: 0x9fb4e6, neon: 0x4a9cff, neon2: 0xb46aff, fin: true, portholes: true, eyebrows: 'none' }],
  [20704, { at: 660, conf: 'low', style: 'streamline', body: WHITE, accent: 0xf2a08a, accent2: 0xffc08e, neon: 0xff5a3a, eyebrows: 'band' }],
  [20778, { at: 700, conf: 'medium', style: 'streamline', body: WHITE, trim: 0xffffff, accent: 0xf6c83a, accent2: 0xffe08a, neon: 0xfff06a, neon2: 0xffb02e, rounded: true, eyebrows: 'band', fin: false }],
  [20779, { at: 720, conf: 'medium', style: 'stepped', body: CREAM, accent: 0x38b08a, accent2: 0xf2a03c, neon: 0x59ff9a, neon2: 0xffb02e, fin: true, eyebrows: 'each' }],
  [20855, { at: 736, conf: 'high', style: 'stepped', body: WHITE, trim: 0xffffff, accent: 0x4a78c8, accent2: 0x8fb0e8, neon: 0x4a9cff, neon2: 0x2ee6ff, fin: true, eyebrows: 'each', portholes: false }],
  [20780, { at: 740, conf: 'low', style: 'mediterranean', body: 0xf6e7c4, accent: 0xb4583c, accent2: 0xe8c040, neon: 0xffb02e }],
  [20794, { at: 750, conf: 'low', style: 'streamline', body: WHITE, accent: 0x2a9d9d, accent2: 0x8fdcda, neon: 0x2ee6ff, eyebrows: 'band' }],
  [20788, { at: 826, conf: 'low', style: 'stepped', body: 0xfdf3c8, accent: 0x2a9d9d, accent2: 0xf2a03c, neon: 0xff5a3a, fin: true }],
  [20781, { at: 834, conf: 'low', style: 'mediterranean', body: 0xf3e6c8, accent: 0xb4583c, accent2: 0xd9c9a8, neon: 0xffb02e }],
  [20793, { at: 860, conf: 'medium', style: 'streamline', body: CREAM, accent: 0xf2a03c, accent2: 0xf6c83a, neon: 0xffb02e, neon2: 0xfff06a, rounded: true, glassBlock: true, eyebrows: 'band', fin: false }],
  [20798, { at: 940, conf: 'high', style: 'stepped', body: WHITE, trim: 0xffffff, accent: 0x2c5aa0, accent2: 0xf6c83a, neon: 0x4a9cff, neon2: 0xfff06a, fin: true, finScale: 1.35, eyebrows: 'each', portholes: false }],
  [21303, { at: 960, conf: 'medium', style: 'mediterranean', body: 0xf6cfb0, accent: 0xb4583c, accent2: 0xe8c040, neon: 0xffb02e }],
  [22368, { at: 1020, conf: 'medium', style: 'streamline', body: WHITE, accent: 0xe8607a, accent2: 0x2a9d9d, neon: 0xff3a8c, neon2: 0x2ee6ff, eyebrows: 'band', fin: true }],
  [21297, { at: 1052, conf: 'low', style: 'stepped', body: CREAM, accent: 0x38b08a, accent2: 0x8fdcc0, neon: 0x59ff9a, fin: true }],
  [21296, { at: 1116, conf: 'high', style: 'mediterranean', body: 0xead8b4, trim: 0xf3ede0, accent: 0xb4583c, accent2: 0xc8a878, neon: 0xffb02e, porch: false, awnings: false, tables: 0 }],
  [21269, { at: 1144, conf: 'medium', style: 'stepped', body: 0xfbf9f2, accent: 0x8fd0c0, accent2: 0x38b08a, neon: 0x59ff9a, fin: true, eyebrows: 'none' }],
  [21491, { at: 1220, conf: 'high', style: 'streamline', body: IVORY, trim: 0xf7f2e6, accent: 0xd9c9a8, accent2: 0xc8b890, neon: 0xffb02e, fin: false, rounded: false, portholes: true, eyebrows: 'none', awnings: false }],
  [21290, { at: 1244, conf: 'high', style: 'stepped', body: 0xffe27a, trim: 0xffffff, accent: 0xfffaf0, accent2: 0xf6c83a, neon: 0xfff06a, neon2: 0xffb02e, fin: true, eyebrows: 'each' }],
  [21294, { at: 1250, conf: 'medium', style: 'streamline', body: 0xfbfaf4, trim: 0xffffff, accent: 0x9fd8c4, accent2: 0x38b08a, neon: 0x59ff9a, neon2: 0x2ee6ff, rounded: true, eyebrows: 'band', fin: false }],
  [21284, { at: 1300, conf: 'high', style: 'streamline', body: 0xf6ecd2, trim: 0xfbf6ea, accent: 0xe8d9b0, accent2: 0xd9c9a8, neon: 0xffb02e, rounded: true, eyebrows: 'band', fin: false, portholes: false }],
  [21047, { at: 1320, conf: 'medium', style: 'stepped', body: WHITE, accent: 0x2a9d9d, accent2: 0xf6c83a, neon: 0x2ee6ff, neon2: 0xfff06a, fin: true, stripes: 3 }],
  [21295, { at: 1400, conf: 'low', style: 'stepped', body: WHITE, accent: 0x8fb0e8, accent2: 0x4a78c8, neon: 0x4a9cff, fin: true }],
  [21291, { at: 1420, conf: 'low', style: 'streamline', body: CREAM, accent: 0xf2a03c, accent2: 0xffc08e, neon: 0xffb02e, rounded: true, eyebrows: 'band' }],
  [21288, { at: 1424, conf: 'high', style: 'stepped', body: WHITE, trim: 0xffffff, accent: 0xf48fb1, accent2: 0x40c8c0, neon: 0xff3a8c, neon2: 0x2ee6ff, fin: true, eyebrows: 'each' }],
  [21292, { at: 1430, conf: 'low', style: 'stepped', body: CREAM, accent: 0xe8607a, accent2: 0xffa9a6, neon: 0xff3a8c, fin: true }],
  [21279, { at: 1440, conf: 'medium', style: 'mediterranean', body: WHITE, trim: 0xffffff, accent: 0x2c5aa0, accent2: 0x8fb0e8, neon: 0x4a9cff, porch: true, awnings: false }],
]);

/** The hand-matched row of a footprint, or null. */
export const frontMatch = (fp) => OCEAN_DRIVE_MATCH.get(fp) || null;
