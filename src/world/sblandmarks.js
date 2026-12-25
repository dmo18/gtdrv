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
  // The white resort tower on Collins Avenue at 15th Street: white walls, a projecting balcony at every window, a pale yellow green top band.
  [22543, { style: 'stucco', wall: 0xf3f3ee, trim: 0xffffff, roof: 0xd8d89a, balconies: 2, fins: 0 }],
  // Three white hotels side by side on Collins Avenue at 17th Street. The tall one with the winged crown: white, fins up the top, no balconies.
  [21245, { style: 'stucco', wall: 0xf6f6f2, trim: 0xffffff, balconies: 0, fins: 3 }],
  // Its neighbor with the small domed tower: white, flat walls of single windows.
  [21246, { style: 'stucco', wall: 0xf4f4ef, trim: 0xffffff, balconies: 0, fins: 0 }],
  // The low white streamline one beside them.
  [21247, { style: 'stucco', wall: 0xf5f5f1, trim: 0xffffff, balconies: 0, fins: 0 }],
  // The 1957 office building on 41st Street (975): a pale mint tile wall, white balcony slabs on every floor.
  [18761, { style: 'stucco', wall: 0xcfe6d4, trim: 0xffffff, balconies: 2, fins: 0 }],
  // The north side of 41st Street east of the 945 row, from the same 2017 street photos. The six floor office building at Meridian Avenue: white concrete bands, strip windows.
  [21200, { style: 'office', wall: 0xf0efe9, trim: 0xffffff, balconies: 0, fins: 0 }],
  // The four floor office building east of it: tan brown walls, bands of dark glass.
  [21213, { style: 'office', wall: 0x9a8a74, trim: 0x6e6254, balconies: 0, fins: 0 }],
  // The low white shops between the two rows, and the beige one with the red awnings.
  [21205, { style: 'stucco', wall: 0xf1efe8, trim: 0xffffff, balconies: 0, fins: 0 }],
  [21228, { style: 'stucco', wall: 0xefede6, trim: 0xffffff, balconies: 0, fins: 0 }],
  [21344, { style: 'stucco', wall: 0xe9e0cc, trim: 0xf4eedf, balconies: 0, fins: 0 }],
  // The domed temple on Washington Avenue at 17th Street: cream walls, a green copper roof.
  [21379, { style: 'stucco', wall: 0xe8dcc0, trim: 0xf3ecd8, roof: 0x4f9a8a, tile: false, balconies: 0, fins: 0 }],
]);

/** The landmark row of a footprint, or null. */
export const landmarkLook = (fp) => LANDMARK_LOOK.get(fp) || null;
