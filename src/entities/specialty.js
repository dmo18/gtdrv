import { LAB_FLEET } from '../entities/labfleet.js';
const labEyes = {
  sports: { x: .1, y: .95, z: -.3 },
  muscle: { x: -.37, y: 1.11, z: -.35 },
  suv: { x: -.05, y: 1.58, z: -.4 },
  sedan: { x: -.23, y: 1.19, z: -.34 },
  police: { x: -.31, y: 1.19, z: -.35 },
  compact: { x: -.18, y: 1.13, z: -.32 },
  pickup: { x: .05, y: 1.58, z: -.39 },
};
// Lab bodies drawn for a donor's earlier height keep it: the Tallgrass went
// from 1.92 m to 1.72 m (D, 2026-12-22) but the Causeway XL model did not.
const labHeights = { suv: 1.92 };
// Keep each donor wheelbase and gearbox. Match the eye to the new cabin.
// Apply after the production handling and eye calibrations.
export const SPECIALTY = {
  // dims: a trial build's candidate keeps its own production chassis size (asset-lab/promote.mjs).
  ...Object.fromEntries(Object.entries(LAB_FLEET).map(([id, { base, label, color, factoryFinish, dims }]) =>
    [id, { base, label, factoryFinish, colors: [color], feel: base, ...(labEyes[base] && !dims && { eye: labEyes[base] }), ...(labHeights[base] && !dims && { height: labHeights[base] }), ...dims }])),
  vesper: { eye: { x: 0.19, y: 0.99, z: -0.3 }, factoryFinish: 4, base: 'sports', label: 'Vesper GT', colors: [0x00aabc], power: 278, length: 4.73 },
  outlaw: { eye: { x: -0.44, y: 1.1, z: -0.35 }, factoryFinish: 1, base: 'muscle', label: 'Outlaw 728', colors: [0x870c22], power: 231, length: 4.726 },
  solstice: { eye: { x: -0.28, y: 1.12, z: -0.33 }, base: 'convertible', label: 'Solstice RS', colors: [0xd4523a], power: 143, length: 4.69 },
};

export function registerSpecialty(specs) {
  for (const [id, { base, ...trim }] of Object.entries(SPECIALTY)) {
    const donor = specs[base];
    specs[id] = { ...donor, ...trim, id };
  }
}

// Only the closest parked specialty car competes for a high-detail slot.
// Negative distance denotes the player's car, which has its own budget.
export function parkedSpecialtyIndex(cars, indices, distances, count) {
  let best = -1, nearest = Infinity;
  for (let j = 0; j < count; j++) {
    const car = cars[indices[j]], d = distances[j];
    if (d < 0 || !car.parked || !SPECIALTY[car.spec?.id]) continue;
    if (d < nearest || (d === nearest && indices[j] < best)) {
      nearest = d;
      best = indices[j];
    }
  }
  return best;
}
