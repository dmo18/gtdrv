// The real parking garages of Miami Beach: which buildings are open parking decks, from OpenStreetMap
// (parking=multi-storey, building=parking) and the county records' garage use (docs/REAL_BUILDINGS.md
// "The ground"). Footprint id -> parking levels (0: counted from the height). Pure data.
const DECKS = new Map([
  [19247, 0], [20664, 0], // Mount Sinai's garages (Sidman Family Parking)
  [20765, 0], // 7th Street (G1)
  [9863, 5], // the Shoppes at West Avenue
  [21251, 5], // Pennsylvania Avenue
  [18726, 5], // Municipal Garage No. 7
  [18727, 0], // 17th Street (G5)
  [18728, 7], // 1111 Lincoln Road
  [18733, 0], [19030, 6], // Lincoln Center, the Lincoln
  [22067, 0], [21005, 0], [21308, 7], [22090, 4], // Lincoln Road's east end, the Pelican, 16th and Collins
  [10581, 0], [22095, 6], [21271, 0], [21750, 0], [19191, 0],
  [9971, 0], [21688, 5], [22096, 5], // from the county records
]);

/** Parking levels of a footprint's open deck garage, or 0 for any other building. h: its height, m. */
export function parkDeck(fp, h) {
  const n = DECKS.get(fp);
  if (n === undefined || h < 5) return 0;
  return n && h / n > 2.6 && h / n < 6 ? n : Math.max(2, Math.round(h / 3.2));
}
