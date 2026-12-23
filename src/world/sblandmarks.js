// Well known Miami Beach buildings off Ocean Drive, matched to the real
// one's look (docs/REAL_BUILDINGS.md "Landmark looks"). Pure data: no
// three.js, no DOM, no randomness.
//
// One row per real building, keyed by its footprint id in the whole map
// file (building.fp). A row overrides the seeded look of
// render/miamilook.js for every box of that footprint: wall, trim and roof
// colors and the facade type. Shape and height stay the map's and the
// county 3D model's. Like world/sbmatch.js, each row is written from
// openly licensed photos (docs/REAL_BUILDINGS_PHOTOS.md), never from
// memory, and nothing here is a name, a logo or a sign.
//
// Keys: style ('stucco' painted masonry, 'glass' curtain wall, 'office'
// concrete and ribbon windows, 'havana' Mediterranean), wall, trim, roof
// (colors), tile (clay tile roof), fins (0 to 3 vertical fins), balconies
// (0 none, 2 every floor, 3 wrap-round glass).
export const LANDMARK_LOOK = new Map([
  // The tall white oceanfront hotel on Collins Avenue at 16th Street: white walls, a balcony on every floor.
  [20973, { style: 'stucco', wall: 0xf4f3ee, trim: 0xffffff, balconies: 2, fins: 0 }],
  // The white streamline hotel at Lincoln Road and James Avenue: smooth white walls, no balconies.
  [21249, { style: 'stucco', wall: 0xf5f4ef, trim: 0xffffff, balconies: 0, fins: 0 }],
  // The two blue glass towers at South Pointe: blue glass, white balcony slabs.
  [20763, { style: 'glass', wall: 0x6fa8c8, trim: 0xf6f6f2, balconies: 3, fins: 0 }],
  [20764, { style: 'glass', wall: 0x6fa8c8, trim: 0xf6f6f2, balconies: 3, fins: 0 }],
  // The domed temple on Washington Avenue at 17th Street: cream walls, a green copper roof.
  [21379, { style: 'stucco', wall: 0xe8dcc0, trim: 0xf3ecd8, roof: 0x4f9a8a, tile: false, balconies: 0, fins: 0 }],
]);

/** The landmark row of a footprint, or null. */
export const landmarkLook = (fp) => LANDMARK_LOOK.get(fp) || null;
