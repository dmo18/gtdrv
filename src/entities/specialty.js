// Keep each donor wheelbase and gearbox. Match the eye to the new cabin.
// Apply after the production handling and eye calibrations.
export const SPECIALTY = {
  vesper: { eye: { x: 0.19, y: 0.99, z: -0.3 }, factoryFinish: 4, base: 'sports', label: 'Vesper GT', colors: [0x00aabc], power: 278, length: 4.73 },
  outlaw: { eye: { x: -0.44, y: 1.1, z: -0.35 }, factoryFinish: 1, base: 'muscle', label: 'Outlaw 728', colors: [0x870c22], power: 231, length: 4.726 },
  solstice: { eye: { x: -0.28, y: 1.12, z: -0.33 }, base: 'convertible', label: 'Solstice RS', colors: [0xff6957], power: 143, length: 4.69 },
};

export function registerSpecialty(specs) {
  for (const [id, { base, ...trim }] of Object.entries(SPECIALTY)) {
    const donor = specs[base];
    specs[id] = { ...donor, ...trim, id };
  }
}
