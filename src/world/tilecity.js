// What a map needs before any of its street tiles is built, in one place:
// the page (game.js) and the street tiles' worker (render/tileworker.js)
// each build the map themselves, and a tile must come out the same from
// both. Until 0.58.121 the worker's copy had neither: a tile it filled
// drew no deck on a region's dock (the car stood over open water), whole
// buildings behind the street fronts and the lots of a garage's ground
// (D 2026-12-31: "solid surfaces are not solid... the dock sinks").
// Add here whatever else changes what a tile draws; test/tilefill.test.js
// builds a tile both ways.
import { attachExplore } from './adventures.js';
import { planFronts } from './sbfronts.js';

export function dressForTiles(city) {
  // Garages, adventures, the region's pier and docks, ramps and locked
  // routes (lot dressing skips the garage rects).
  attachExplore(city);
  // SB:B3 street fronts (buildings.js leaves the fronted boxes plain).
  if (!city.fronts) city.fronts = planFronts(city);
  return city;
}
