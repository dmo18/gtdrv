// Quality tier table (docs/DESIGN_SB.md 2.2). Pure data: no three.js, no DOM.
// Low is the 2022 budget phone floor (30 frames a second), High the top end.
// `game.quality` maps to a tier: below 1 is Low, 1 is Normal, above 1 is High.

export const TIER_NAMES = Object.freeze(['Low', 'Normal', 'High']);

export const TIERS = Object.freeze({
  Low: Object.freeze({
    calls: 130, triangles: 120000, programs: 48,
    shadows: 'blob', bloom: false, neonGlow: false,
    trafficAlive: 8, carsLod0: 1,
    peopleAlive: 12, peopleSkinned: 2,
    litNeonSigns: 12, textureCap: 512,
    // Lot caches (world/lots.js dressing, world/collision.js lot shapes):
    // about 4.5 KB a dressed lot and 420 B a shape (South Beach). Low: the
    // lowest heap of four 2 h soaks (run 49886665860, cache-compare.md).
    lotDress: 1024, lotShapes: 6000,
  }),
  Normal: Object.freeze({
    calls: 230, triangles: 330000, programs: 64,
    shadows: 'map1024', bloom: true, neonGlow: true,
    trafficAlive: 14, carsLod0: 3,
    peopleAlive: 28, peopleSkinned: 6,
    litNeonSigns: 40, textureCap: 1024,
    lotDress: 1536, lotShapes: 10000,
  }),
  High: Object.freeze({
    calls: 300, triangles: 470000, programs: 64,
    shadows: 'map2048soft', bloom: true, neonGlow: true,
    trafficAlive: 20, carsLod0: 5,
    peopleAlive: 40, peopleSkinned: 10,
    litNeonSigns: 80, textureCap: 1024,
    lotDress: 1536, lotShapes: 10000,
  }),
});

/** Tier name for a game.quality value (0.75 Low, 1 Normal, 1.25 High). */
export function tierName(quality) {
  return quality < 1 ? 'Low' : quality > 1 ? 'High' : 'Normal';
}

const TIER_QUALITY = [0.75, 1, 1.25];
/**
 * The quality the picture is drawn at now: the setting, or lower while the
 * graphics have stepped down by themselves (render/graphics.js keeps the drawn
 * tier in cityMesh.userData.tier). People, traffic and parked cars follow this,
 * so a step down reaches that tier's whole load, not only its scenery.
 */
export function drawnQuality(game) {
  const q = game.quality, mesh = game.cityMesh, t = mesh && mesh.userData ? TIER_QUALITY[mesh.userData.tier] : undefined;
  return t < (Number.isFinite(q) ? q : 1) ? t : q;
}

/** The row of the table for a game.quality value. */
export function tierFor(quality) {
  return TIERS[tierName(quality)];
}
