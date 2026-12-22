import { LAB_FLEET } from '../entities/labfleet.js';
// Procedural car bodies lofted from a few control curves per style.
// A body is a lower shell (plan-view superellipse, side profile curves,
// wheel arches cut into the sill line, a section with a tucked sill, a
// character line and a crisp shoulder, a flat crowned deck) and a
// greenhouse lofted on top of it (windshield, roof, rear glass, side
// glass between pillars, with tumblehome). Panel details (lamps, grille,
// shut lines with depth, livery) are picked per face from the same grid,
// so nothing floats or cracks.
//
// Near model: body (paint, trim, cabin), glass (tinted, see-through, plus
// the contact shadow), lamps (head and tail in one mesh). Mid model: a
// light body with opaque glass, light lamps, the contact shadow. Far
// model: one light body with baked lamp blocks and tires.
// All styles are invented; none copies a real vehicle.
import { specialtyStyles, specialtyFaces, specialtyTrim } from './specialty.js';
import * as THREE from 'three';
import { Acc, emitGrid, curve, uniqSorted, lin, spow, lathe } from './loft.js';
import { CLS, SIGN_TEXT, signUV } from './vehiclemats.js';

const WHITE = 0xffffff;
const SEAM = 0x060607;
const TRIM = 0x141517;
const GRILLE = 0x0b0c0d;
const GLASS = 0x0b1116;
const TINT = 0x141c24;
const LINER = 0x262626;
const CHROME = 0xd8dade;
const ARCH = 0x0b0b0b;
// Cabin colors (dark but not black: they show through the tint).
const SEAT = 0x3c3935;
const DASH = 0x1e1f21;
const HEADLINER = 0x55514c;
const FLOOR = 0x242321;
// An open car's cockpit: oxblood leather seats over a darker tub.
const SEAT_OPEN = 0x7a3328;
const OPEN_TUB = 0x4a3d33;

// ---- styles -------------------------------------------------------------------
// Curves are over t = x / L (rear -0.5 .. front 0.5); heights are
// fractions of H. top: deck center line; belt (optional): the shoulder
// line (else top minus drop). gh: greenhouse stations (t) xC rear base,
// xR0 roof rear, xR1 roof front, xA windshield base; side: side-glass
// span; b: B-pillar span; base: glass base width share; tumble: inward
// lean of the glass (m per m of height). seams: door shut lines (t).
// q: deck superellipse exponent (higher is flatter with a tighter edge).
const SEDAN = {
  pF: 6, pR: 7, flare: 0.032, q: 3.4, lean: [0.13, 0.07, 0.07, 0.1], hoodCrease: [0.22, 0.44, 0.012],
  top: [[-0.5, 0.56], [-0.492, 0.64], [-0.475, 0.675], [-0.44, 0.682], [-0.36, 0.672], [-0.3, 0.665], [0.2, 0.615], [0.3, 0.59], [0.4, 0.56], [0.46, 0.535], [0.49, 0.5], [0.5, 0.44]],
  belt: [[-0.5, 0.52], [-0.49, 0.6], [-0.465, 0.635], [-0.4, 0.645], [-0.3, 0.64], [0, 0.605], [0.2, 0.575], [0.38, 0.535], [0.46, 0.505], [0.49, 0.47], [0.5, 0.42]],
  bottom: [[-0.5, 0.24], [-0.465, 0.135], [0.44, 0.125], [0.5, 0.2]],
  gh: { xC: -0.35, xR0: -0.205, xR1: -0.015, xA: 0.205, roof: 1, base: 0.885, tumble: 0.42, crown: 0.035, side: [-0.29, 0.168], b: [-0.088, -0.062], rear: true },
  seams: [0.205, -0.07, -0.215], hood: 0.235, boot: -0.37, lip: true, exhaust: { n: 2, z: 0.3 },
};
const STYLES = {
  sedan: SEDAN,
  // Four-door fastback: the roof runs long and low into a short tail.
  nightheron: {
    ...SEDAN, lean: [0.12, 0.07, 0.05, 0.1], flare: 0.04, face: 'policeOld',
    top: [[-0.5, 0.55], [-0.49, 0.62], [-0.47, 0.645], [-0.44, 0.65], [-0.38, 0.648], [0.2, 0.6], [0.3, 0.575], [0.4, 0.545], [0.46, 0.52], [0.49, 0.49], [0.5, 0.43]],
    belt: [[-0.5, 0.51], [-0.49, 0.585], [-0.465, 0.615], [-0.4, 0.625], [-0.3, 0.62], [0, 0.6], [0.2, 0.565], [0.38, 0.525], [0.46, 0.495], [0.49, 0.46], [0.5, 0.41]],
    gh: { xC: -0.425, xR0: -0.13, xR1: -0.01, xA: 0.2, roof: 0.96, base: 0.86, tumble: 0.5, crown: 0.035, side: [-0.33, 0.165], b: [-0.088, -0.062], rear: true },
    boot: -0.45, wingLip: true,
  },
  // Classic cab: a squarer three-box body, upright glass, flat hood.
  taxi: {
    pF: 10, pR: 11, flare: 0.012, q: 4.6, lean: [0.05, 0.05, 0.03, 0.05],
    top: [[-0.5, 0.6], [-0.495, 0.645], [-0.48, 0.66], [-0.35, 0.665], [-0.3, 0.665], [0.2, 0.63], [0.42, 0.61], [0.48, 0.598], [0.5, 0.56]],
    belt: [[-0.5, 0.58], [-0.49, 0.625], [-0.47, 0.64], [-0.3, 0.64], [0.2, 0.61], [0.42, 0.592], [0.48, 0.58], [0.5, 0.54]],
    bottom: [[-0.5, 0.23], [-0.47, 0.15], [0.45, 0.14], [0.5, 0.21]],
    gh: { xC: -0.315, xR0: -0.215, xR1: 0.065, xA: 0.2, roof: 1, base: 0.9, tumble: 0.26, crown: 0.022, side: [-0.29, 0.168], b: [-0.075, -0.05], rear: true },
    seams: [0.195, -0.06, -0.21], hood: 0.22, boot: -0.335, exhaust: { n: 1, z: 0.3 },
  },
  // Patrol interceptor: the sedan stretched, flatter roof, push bar.
  police: {
    ...SEDAN, lean: [0.09, 0.06, 0.06, 0.08], flare: 0.028, pushBar: true, lip: false, face: 'police',
    top: [[-0.5, 0.58], [-0.492, 0.65], [-0.475, 0.672], [-0.44, 0.676], [-0.36, 0.668], [-0.3, 0.662], [0.2, 0.62], [0.3, 0.6], [0.4, 0.575], [0.46, 0.55], [0.49, 0.52], [0.5, 0.47]],
    belt: [[-0.5, 0.55], [-0.49, 0.61], [-0.465, 0.635], [-0.4, 0.64], [-0.3, 0.635], [0, 0.61], [0.2, 0.585], [0.38, 0.55], [0.46, 0.525], [0.49, 0.495], [0.5, 0.45]],
    gh: { xC: -0.34, xR0: -0.215, xR1: 0.0, xA: 0.205, roof: 0.985, base: 0.89, tumble: 0.36, crown: 0.025, side: [-0.29, 0.168], b: [-0.088, -0.062], rear: true },
  },
  compact: {
    pF: 5, pR: 9, flare: 0.03, q: 3.2, lean: [0.12, 0.06, 0.03, 0.08], hoodCrease: [0.26, 0.42, 0.01],
    top: [[-0.5, 0.62], [-0.49, 0.665], [-0.47, 0.68], [-0.42, 0.685], [0.2, 0.635], [0.3, 0.6], [0.4, 0.56], [0.46, 0.52], [0.49, 0.48], [0.5, 0.43]],
    belt: [[-0.5, 0.6], [-0.48, 0.65], [-0.44, 0.665], [-0.3, 0.66], [0, 0.625], [0.2, 0.59], [0.38, 0.54], [0.46, 0.5], [0.49, 0.46], [0.5, 0.41]],
    bottom: [[-0.5, 0.26], [-0.46, 0.14], [0.44, 0.13], [0.5, 0.2]],
    gh: { xC: -0.487, xR0: -0.445, xR1: 0.02, xA: 0.24, roof: 1, base: 0.885, tumble: 0.38, crown: 0.035, side: [-0.405, 0.19], b: [-0.075, -0.05], rear: true },
    seams: [0.215, -0.07, -0.3], hood: 0.25, boot: null, exhaust: { n: 1, z: 0.32 }, roofSpoiler: true,
  },
  // Low mid-engine wedge: the cabin sits forward, wide hips, a wing.
  sports: {
    pF: 4.5, pR: 6, flare: 0.06, q: 3.0, lean: [0.06, 0.04, 0.05, 0.1], valley: true,
    top: [[-0.5, 0.54], [-0.49, 0.6], [-0.46, 0.63], [-0.4, 0.64], [-0.3, 0.63], [-0.15, 0.6], [0.1, 0.52], [0.25, 0.48], [0.38, 0.45], [0.46, 0.42], [0.49, 0.38], [0.5, 0.34]],
    belt: [[-0.5, 0.5], [-0.49, 0.57], [-0.46, 0.6], [-0.4, 0.61], [-0.25, 0.6], [-0.1, 0.57], [0.1, 0.5], [0.3, 0.45], [0.45, 0.4], [0.49, 0.36], [0.5, 0.32]],
    bottom: [[-0.5, 0.2], [-0.46, 0.1], [0.44, 0.1], [0.5, 0.12]],
    gh: { xC: -0.33, xR0: -0.13, xR1: -0.02, xA: 0.2, roof: 1, base: 0.82, tumble: 0.55, crown: 0.03, side: [-0.27, 0.15], b: null, rear: true },
    seams: [0.15, -0.19], hood: 0.22, boot: -0.37, exhaust: { n: 2, z: 0.2 }, wing: true, skirt: true,
  },
  // Long hood, short deck, fastback, upright square nose.
  muscle: {
    pF: 8, pR: 7, flare: 0.045, q: 3.6, lean: [0.04, 0.05, 0.03, 0.06],
    top: [[-0.5, 0.56], [-0.49, 0.62], [-0.47, 0.655], [-0.42, 0.66], [-0.34, 0.655], [-0.1, 0.64], [0.1, 0.62], [0.3, 0.615], [0.44, 0.6], [0.48, 0.585], [0.5, 0.55]],
    belt: [[-0.5, 0.54], [-0.49, 0.6], [-0.46, 0.625], [-0.35, 0.63], [-0.1, 0.6], [0.1, 0.58], [0.3, 0.58], [0.44, 0.575], [0.48, 0.56], [0.5, 0.53]],
    bottom: [[-0.5, 0.22], [-0.46, 0.12], [0.44, 0.12], [0.5, 0.18]],
    gh: { xC: -0.36, xR0: -0.17, xR1: -0.06, xA: 0.09, roof: 1, base: 0.86, tumble: 0.42, crown: 0.025, side: [-0.27, 0.06], b: null, rear: true },
    seams: [0.085, -0.225], hood: 0.09, boot: -0.37, exhaust: { n: 2, z: 0.36 }, scoop: true, ducktail: true,
  },
  // Speedster: a long hood and a low chopped cabin set far back.
  sunchaser: {
    pF: 6, pR: 6, flare: 0.055, q: 3.2, lean: [0.08, 0.05, 0.06, 0.08], face: 'muscleOld',
    top: [[-0.5, 0.56], [-0.49, 0.62], [-0.47, 0.645], [-0.42, 0.65], [-0.3, 0.645], [-0.1, 0.63], [0.1, 0.6], [0.3, 0.58], [0.44, 0.55], [0.48, 0.52], [0.5, 0.47]],
    belt: [[-0.5, 0.53], [-0.49, 0.59], [-0.46, 0.615], [-0.35, 0.62], [-0.1, 0.6], [0.1, 0.57], [0.3, 0.555], [0.44, 0.53], [0.48, 0.5], [0.5, 0.45]],
    bottom: [[-0.5, 0.2], [-0.46, 0.11], [0.44, 0.11], [0.5, 0.16]],
    gh: { xC: -0.3, xR0: -0.24, xR1: -0.15, xA: -0.02, roof: 0.9, base: 0.84, tumble: 0.5, crown: 0.02, side: [-0.27, -0.04], b: null, rear: true },
    seams: [-0.02, -0.26], hood: -0.01, boot: -0.38, exhaust: { n: 2, z: 0.34 }, ducktail: true, humps: true,
  },
  // The secret car: a teardrop canopy far forward, a long tapering tail
  // with two fins.
  ghostwake: {
    pF: 3.8, pR: 3.4, flare: 0.07, q: 2.8, lean: [0.05, 0.03, 0.06, 0.05], valley: true,
    top: [[-0.5, 0.42], [-0.47, 0.5], [-0.4, 0.55], [-0.25, 0.58], [-0.1, 0.56], [0.1, 0.48], [0.3, 0.42], [0.45, 0.36], [0.5, 0.3]],
    belt: [[-0.5, 0.38], [-0.47, 0.46], [-0.4, 0.52], [-0.25, 0.55], [-0.1, 0.52], [0.1, 0.45], [0.3, 0.4], [0.45, 0.34], [0.5, 0.28]],
    bottom: [[-0.5, 0.18], [-0.45, 0.1], [0.44, 0.1], [0.5, 0.12]],
    gh: { xC: -0.31, xR0: -0.12, xR1: 0.0, xA: 0.24, roof: 0.98, base: 0.72, tumble: 0.7, crown: 0.06, side: [-0.23, 0.2], b: null, rear: true },
    seams: [0.2, -0.17], hood: 0.27, boot: null, exhaust: { n: 2, z: 0.14 }, skirt: true, fins: true,
  },
  pickup: {
    pF: 9, pR: 14, flare: 0.04, q: 4.5, lean: [0.06, 0.08, 0.0, 0.04],
    top: [[-0.5, 0.6], [-0.495, 0.615], [-0.48, 0.62], [-0.1, 0.62], [0.1, 0.612], [0.3, 0.6], [0.44, 0.585], [0.48, 0.57], [0.5, 0.54]],
    belt: [[-0.5, 0.58], [-0.495, 0.6], [-0.48, 0.605], [-0.1, 0.6], [0.1, 0.59], [0.3, 0.58], [0.44, 0.565], [0.48, 0.55], [0.5, 0.52]],
    bottom: [[-0.5, 0.26], [-0.47, 0.2], [0.44, 0.2], [0.5, 0.25]],
    bed: [-0.478, -0.2], floor: 0.45,
    gh: { xC: -0.194, xR0: -0.186, xR1: 0.07, xA: 0.2, roof: 1, base: 0.9, tumble: 0.2, crown: 0.02, side: [-0.18, 0.15], b: [-0.015, 0.005], rear: true },
    seams: [0.165, -0.005, -0.185], hood: 0.19, boot: null, exhaust: { n: 1, z: 0.5 }, skirt: true,
  },
  // Off-road wagon: the pickup's nose with a long closed roof, a roof
  // rack and a spare wheel on the tailgate.
  tidewinder: {
    pF: 9, pR: 12, flare: 0.05, q: 4.5, lean: [0.06, 0.08, 0.02, 0.05], face: 'pickupOld',
    top: [[-0.5, 0.6], [-0.495, 0.615], [-0.48, 0.62], [-0.1, 0.62], [0.1, 0.612], [0.3, 0.6], [0.44, 0.585], [0.48, 0.57], [0.5, 0.54]],
    belt: [[-0.5, 0.58], [-0.495, 0.6], [-0.48, 0.605], [-0.1, 0.6], [0.1, 0.59], [0.3, 0.58], [0.44, 0.565], [0.48, 0.55], [0.5, 0.52]],
    bottom: [[-0.5, 0.27], [-0.47, 0.21], [0.44, 0.21], [0.5, 0.26]],
    gh: { xC: -0.49, xR0: -0.482, xR1: 0.06, xA: 0.19, roof: 1, base: 0.92, tumble: 0.14, crown: 0.02, side: [-0.18, 0.14], b: [-0.02, 0.0], rear: true, rearSide: [-0.46, -0.2] },
    seams: [0.16, -0.01, -0.19], hood: 0.18, boot: null, exhaust: { n: 1, z: 0.5 }, skirt: true, rack: true, spare: true,
  },
  van: {
    pF: 5, pR: 14, flare: 0.015, q: 5, lean: [0.1, 0.05, 0.0, 0.03],
    top: [[-0.5, 0.47], [-0.495, 0.49], [0.25, 0.49], [0.32, 0.47], [0.4, 0.42], [0.46, 0.37], [0.49, 0.33], [0.5, 0.3]],
    belt: [[-0.5, 0.45], [-0.495, 0.47], [0.25, 0.47], [0.32, 0.45], [0.4, 0.4], [0.46, 0.35], [0.49, 0.31], [0.5, 0.28]],
    bottom: [[-0.5, 0.17], [-0.47, 0.14], [0.44, 0.13], [0.5, 0.18]],
    gh: { xC: -0.497, xR0: -0.49, xR1: 0.17, xA: 0.34, roof: 1, base: 0.94, tumble: 0.1, crown: 0.02, side: [0.12, 0.31], b: null, rear: true, rearSide: [-0.46, -0.3] },
    seams: [0.15, 0.1, -0.2], hood: 0.355, boot: null, exhaust: { n: 1, z: 0.5 }, cargo: true,
  },
  truck: {
    range: [0.2, 0.5], pF: 12, pR: 14, flare: 0.02, q: 5, lean: [0.06, 0.03, 0, 0],
    top: [[0.2, 0.47], [0.45, 0.47], [0.48, 0.455], [0.5, 0.42]],
    belt: [[0.2, 0.45], [0.45, 0.45], [0.48, 0.44], [0.5, 0.4]],
    bottom: [[0.2, 0.22], [0.5, 0.22]],
    gh: { xC: 0.207, xR0: 0.213, xR1: 0.44, xA: 0.487, roof: 0.88, base: 0.95, tumble: 0.06, crown: 0.02, side: [0.36, 0.445], b: null, rear: false },
    seams: [0.36, 0.265], hood: null, boot: null, exhaust: null,
  },
};
STYLES.hatch = STYLES.compact;
STYLES.coupe = STYLES.sports;
// The retired cab-over and one-box van bodies, kept as the fallback of a
// truck or van spec with no style of its own.
STYLES.truckOld = STYLES.truck;
STYLES.vanOld = STYLES.van;

// ---- the American fleet (docs/FLEET.md) ------------------------------------------
// Three bodies of the 0.10.0 fleet, at three levels each (buildCar near,
// buildCarL1, buildCarL2). Long hoods, high belt lines, real trunks and
// beds, wheels pushed to the corners. `fleet` lowers the near model's
// station density so a whole near car stays near 6,000 triangles.
// Body-side sections per character (surface pass, 2026-12-09; see
// SIDE.fleetCar): [height share, width share] under the shoulder, a third
// element marking a crease; top: the shoulder's round-over.
const SEC = {
  // Sedans: a crisp line high on the door, a gently barrelled door.
  sedan: { pts: [[0, 0.86], [0.07, 0.925], [0.16, 0.956, 1], [0.47, 0.99], [0.76, 1, 1]], top: [0.885, 0.5] },
  // The compact: a softer, lower line and a rounder door.
  compact: { pts: [[0, 0.85], [0.08, 0.92], [0.18, 0.955, 1], [0.46, 0.993], [0.72, 1, 1]], top: [0.87, 0.52] },
  // SUV and crossover: a tall door, the line high and a deep rocker crease
  // over the dark cladding.
  suv: { pts: [[0, 0.88], [0.06, 0.94], [0.2, 0.968, 1], [0.5, 0.993], [0.8, 1, 1]], top: [0.905, 0.48] },
  // Pickups: a near flat slab with a hard shoulder line close to the top.
  truck: { pts: [[0, 0.9], [0.06, 0.95], [0.15, 0.975, 1], [0.5, 0.996], [0.84, 1, 1]], top: [0.93, 0.45] },
  // Muscle coupe: a deep barrelled door under a strong high shoulder.
  muscle: { pts: [[0, 0.84], [0.08, 0.915], [0.2, 0.955, 1], [0.5, 0.993], [0.74, 1, 1]], top: [0.875, 0.52] },
  // Mid-engine car: a low wide hip line, the side sucked in under it.
  sports: { pts: [[0, 0.84], [0.1, 0.9], [0.24, 0.94, 1], [0.48, 0.985], [0.7, 1, 1]], top: [0.86, 0.55] },
};
const FLEET_STYLES = {
  // Full-size SUV: tall flat hood, upright windshield, a long flat roof to
  // an upright tailgate, three side windows, running boards, roof rails.
  // Redesign: a tall flat hood to an upright face, the body short of the
  // box at the nose, dark arch flares and lower cladding.
  suv: {
    fleet: true, section: SEC.suv, span: [-0.5, 0.4776], flare: 0.036, q: 4.2, lean: [0.03, 0.07, 0.02, 0.05], clad: true, l1Tips: [0, 0.6, 0.9],
    plan: { f: [[0, 0], [0.012, 0.55], [0.035, 0.8], [0.09, 0.92], [0.2, 0.975], [0.4, 0.996], [0.6, 1]], r: [[0, 0], [0.008, 0.6], [0.03, 0.84], [0.08, 0.94], [0.18, 0.98], [0.35, 1]] },
    top: [[-0.5, 0.62], [-0.496, 0.645], [-0.488, 0.658], [-0.45, 0.664], [0.1, 0.668], [0.3, 0.66], [0.42, 0.648], [0.455, 0.637], [0.47, 0.625], [0.4776, 0.6]],
    belt: [[-0.5, 0.6], [-0.496, 0.628], [-0.488, 0.64], [-0.45, 0.647], [0.1, 0.65], [0.3, 0.643], [0.42, 0.63], [0.455, 0.618], [0.47, 0.606], [0.4776, 0.58]],
    bottom: [[-0.5, 0.26], [-0.475, 0.19], [0.44, 0.19], [0.4776, 0.25]],
    gh: { xC: -0.493, xR0: -0.481, xR1: 0.065, xA: 0.21, roof: 1, base: 0.94, tumble: 0.15, crown: 0.018, side: [-0.225, 0.183], b: [-0.03, -0.006], rear: true, rearSide: [-0.462, -0.245] },
    seams: [0.19, -0.018, -0.24], hood: 0.215, boot: null, exhaust: { n: 2, z: 0.36 }, steps: true, rails: true, bumper: 'dark',
  },
  // Full-size crew-cab pickup: the tallest hood of the three, a four-door
  // cab and a short bed with a tailgate. Redesign: a near vertical face
  // under a flat hood, a separate bed (gap, rail caps, tailgate).
  crewcab: {
    fleet: true, section: SEC.truck, span: [-0.5, 0.4864], flare: 0.036, q: 4.4, lean: [0.03, 0.06, 0.0, 0.03], l1Tips: [0, 0.6, 0.9],
    plan: { f: [[0, 0], [0.01, 0.6], [0.03, 0.82], [0.08, 0.93], [0.18, 0.98], [0.35, 0.997], [0.5, 1]], r: [[0, 0], [0.006, 0.7], [0.02, 0.88], [0.05, 0.95], [0.12, 0.985], [0.25, 1]] },
    top: [[-0.5, 0.655], [-0.497, 0.668], [-0.49, 0.672], [-0.2, 0.675], [0.1, 0.678], [0.3, 0.672], [0.42, 0.664], [0.46, 0.655], [0.475, 0.645], [0.4864, 0.61]],
    belt: [[-0.5, 0.635], [-0.497, 0.65], [-0.49, 0.655], [-0.2, 0.658], [0.1, 0.66], [0.3, 0.655], [0.42, 0.646], [0.46, 0.636], [0.475, 0.625], [0.4864, 0.59]],
    bottom: [[-0.5, 0.27], [-0.48, 0.21], [0.44, 0.21], [0.4864, 0.26]],
    bed: [-0.484, -0.218], floor: 0.44,
    gh: { xC: -0.212, xR0: -0.205, xR1: 0.045, xA: 0.18, roof: 1, base: 0.94, tumble: 0.13, crown: 0.016, side: [-0.2, 0.155], b: [-0.03, -0.01], rear: true },
    seams: [0.165, -0.02, -0.2], hood: 0.19, boot: null, exhaust: { n: 1, z: 0.42 }, steps: true, tailgate: true, bumper: 'chrome',
  },
};
// The other thirteen (task FLEET). Sedans first: the compact is the Avenel
// a size down and rounder; the full-size sedan (also the police car and the
// taxi) is longer, squarer in plan and more formal, with a longer trunk.
// Compact hatchback (class hatch): a short nose, the roof carried almost
// to the tail, a steep hatch with a roof spoiler, a thick rear pillar, a
// tall rounded tail and small wheels in short overhangs.
FLEET_STYLES.compact = {
  fleet: true, section: SEC.compact, span: [-0.485, 0.482], flare: 0.036, q: 2.9, lean: [0.04, 0.07, 0.06, 0.07], hoodCrease: [0.24, 0.43, 0.008],
  plan: { f: [[0, 0], [0.015, 0.45], [0.05, 0.72], [0.12, 0.87], [0.25, 0.955], [0.45, 0.99], [0.7, 1]], r: [[0, 0], [0.01, 0.55], [0.04, 0.8], [0.1, 0.92], [0.22, 0.97], [0.4, 0.995], [0.6, 1]] },
  top: [[-0.485, 0.6], [-0.48, 0.67], [-0.472, 0.7], [-0.455, 0.712], [-0.42, 0.71], [-0.3, 0.695], [0.2, 0.655], [0.3, 0.632], [0.4, 0.605], [0.45, 0.585], [0.47, 0.57], [0.482, 0.54]],
  belt: [[-0.485, 0.57], [-0.478, 0.64], [-0.465, 0.675], [-0.43, 0.69], [-0.3, 0.682], [0, 0.66], [0.2, 0.635], [0.38, 0.59], [0.45, 0.565], [0.47, 0.55], [0.482, 0.51]],
  bottom: [[-0.485, 0.24], [-0.455, 0.14], [0.44, 0.13], [0.482, 0.2]],
  gh: { xC: -0.455, xR0: -0.33, xR1: 0.03, xA: 0.235, roof: 1, drop: 0.06, base: 0.88, tumble: 0.34, crown: 0.034, side: [-0.35, 0.205], b: [-0.075, -0.05], posts: [[-0.285, -0.245]], rear: true },
  seams: [0.215, -0.062, -0.28], hood: 0.24, boot: null, exhaust: { n: 1, z: 0.3 }, roofSpoiler: true,
};
// Large sedan (class large): long and formal, a long hood, an upright
// rear glass over a long flat trunk, a small third side window, square
// ends, chrome round the glass and along the sill.
// Redesign (docs/CARDESIGN.md): the plan keeps its width to near the ends
// (a wide blunt American face), the hood edge stands high, the body is
// drawn a little short at the nose (a shorter front overhang).
const FULLSIZE = {
  fleet: true, section: SEC.sedan, span: [-0.5, 0.4824], flare: 0.036, q: 3.4, lean: [0.035, 0.07, 0.04, 0.07], hoodCrease: [0.19, 0.44, 0.008],
  plan: { f: [[0, 0], [0.012, 0.5], [0.04, 0.76], [0.1, 0.9], [0.22, 0.965], [0.42, 0.993], [0.7, 1]], r: [[0, 0], [0.01, 0.55], [0.035, 0.8], [0.09, 0.92], [0.2, 0.975], [0.4, 0.996], [0.6, 1]] },
  top: [[-0.5, 0.6], [-0.494, 0.668], [-0.482, 0.695], [-0.46, 0.702], [-0.3, 0.698], [0.15, 0.672], [0.3, 0.652], [0.4, 0.634], [0.45, 0.62], [0.468, 0.607], [0.4824, 0.57]],
  belt: [[-0.5, 0.56], [-0.492, 0.64], [-0.475, 0.672], [-0.42, 0.68], [-0.3, 0.678], [0, 0.667], [0.15, 0.655], [0.38, 0.619], [0.45, 0.6], [0.468, 0.59], [0.4824, 0.55]],
  bottom: [[-0.5, 0.24], [-0.468, 0.125], [0.44, 0.118], [0.4824, 0.2]],
  gh: { xC: -0.3235, xR0: -0.196, xR1: 0.022, xA: 0.167, roof: 1, base: 0.9, tumble: 0.24, crown: 0.022, side: [-0.29, 0.15], b: [-0.072, -0.048], posts: [[-0.238, -0.222]], rear: true },
  seams: [0.162, -0.06, -0.212], hood: 0.19, boot: -0.33, exhaust: { n: 2, z: 0.3 }, chrome: true,
};
// Midsize sedan (class midsize): the family sedan: a blunt face, a fast
// rear glass running into a short high deck, the belt rising to the rear.
const MIDSIZE = {
  fleet: true, section: SEC.sedan, span: [-0.5, 0.4837], flare: 0.036, q: 2.9, lean: [0.04, 0.07, 0.05, 0.08], hoodCrease: [0.2, 0.44, 0.008],
  plan: { f: [[0, 0], [0.015, 0.45], [0.05, 0.72], [0.12, 0.88], [0.25, 0.962], [0.45, 0.993], [0.7, 1]], r: [[0, 0], [0.012, 0.5], [0.04, 0.76], [0.1, 0.9], [0.22, 0.968], [0.4, 0.995], [0.6, 1]] },
  top: [[-0.5, 0.6], [-0.493, 0.665], [-0.478, 0.69], [-0.45, 0.697], [-0.36, 0.693], [0.17, 0.66], [0.3, 0.637], [0.4, 0.612], [0.45, 0.596], [0.47, 0.583], [0.4837, 0.55]],
  belt: [[-0.5, 0.56], [-0.49, 0.63], [-0.47, 0.664], [-0.42, 0.675], [-0.3, 0.672], [0, 0.656], [0.17, 0.638], [0.38, 0.598], [0.45, 0.582], [0.47, 0.57], [0.4837, 0.53]],
  bottom: [[-0.5, 0.22], [-0.468, 0.125], [0.44, 0.118], [0.4837, 0.19]],
  gh: { xC: -0.345, xR0: -0.19, xR1: 0.008, xA: 0.174, roof: 1, base: 0.88, tumble: 0.33, crown: 0.03, side: [-0.325, 0.157], b: [-0.074, -0.05], rear: true },
  seams: [0.168, -0.062, -0.22], hood: 0.195, boot: -0.37, exhaust: { n: 2, z: 0.31 },
};
FLEET_STYLES.midsize = MIDSIZE;
// The Brigham (the player's full-size sedan), surface pass 2026-12-09: a
// modern full-size sedan's proportions on the same box: the greenhouse
// longer (the windshield base 20 cm further forward and more raked, a
// longer roof, the rear glass base a little further back), the nose drawn
// 3 cm shorter (a shorter front overhang look), the glass leaning in more
// (tumblehome), the doors and pillars moved with the glass. The police car
// and the taxi keep the formal cabin (their eye points are pinned).
// (The front of the side curves pulled in with the shorter nose.)
const noseIn = (pts, x1) => pts.map(([t, v]) => [t > 0.3 ? 0.3 + ((t - 0.3) * (x1 - 0.3)) / (0.4824 - 0.3) : t, v]);
FLEET_STYLES.sedan = {
  ...FULLSIZE, span: [-0.5, 0.4765], top: noseIn(FULLSIZE.top, 0.4765), belt: noseIn(FULLSIZE.belt, 0.4765), bottom: noseIn(FULLSIZE.bottom, 0.4765), lean: [0.045, 0.075, 0.04, 0.07], hoodCrease: [0.215, 0.435, 0.008],
  gh: { xC: -0.345, xR0: -0.212, xR1: 0.028, xA: 0.203, roof: 1, base: 0.9, tumble: 0.34, crown: 0.024, side: [-0.312, 0.183], b: [-0.062, -0.038], posts: [[-0.262, -0.246]], rear: true },
  seams: [0.196, -0.05, -0.238], hood: 0.212, boot: -0.352,
};
// Police: the full-size sedan in black and white (white doors and roof),
// a push bar, a spotlight, the light bar on the roof (src/render/lightbar.js).
// (It keeps the squarer plan the sedan had before the design pass: an
// interceptor's blunt corners, and the push bar and spotlight need the
// triangles the rounder corners' extra sections take.)
FLEET_STYLES.police = { ...FULLSIZE, pF: 8.5, pR: 10, lean: [0.1, 0.07, 0.05, 0.08], lip: false, pushBar: true, livery: 'police', chrome: false };
// Taxi: the full-size sedan in cab yellow with a lit TAXI sign on the roof
// and a black-and-white check band along the doors.
FLEET_STYLES.taxi = { ...FULLSIZE, chrome: false, sign: 'taxi', livery: 'taxi' };
// Crossover SUV: car-like, a raked windshield and liftgate, rounder than
// the Tallgrass, three side windows.
FLEET_STYLES.crossover = {
  fleet: true, section: SEC.suv, pF: 6.5, pR: 7.5, flare: 0.036, q: 3.2, lean: [0.13, 0.1, 0.1, 0.08],
  top: [[-0.5, 0.6], [-0.494, 0.64], [-0.48, 0.66], [-0.42, 0.668], [0.12, 0.655], [0.3, 0.638], [0.42, 0.615], [0.47, 0.594], [0.49, 0.568], [0.5, 0.52]],
  belt: [[-0.5, 0.58], [-0.494, 0.622], [-0.48, 0.642], [-0.3, 0.65], [0.12, 0.636], [0.3, 0.618], [0.42, 0.595], [0.47, 0.574], [0.49, 0.548], [0.5, 0.5]],
  bottom: [[-0.5, 0.29], [-0.47, 0.2], [0.44, 0.19], [0.5, 0.26]],
  gh: { xC: -0.48, xR0: -0.375, xR1: 0.03, xA: 0.222, roof: 1, base: 0.91, tumble: 0.28, crown: 0.026, side: [-0.27, 0.2], b: [-0.04, -0.016], rear: true, rearSide: [-0.425, -0.3] },
  seams: [0.2, -0.028, -0.24], hood: 0.235, boot: null, exhaust: { n: 2, z: 0.33 }, rails: true,
};
// Coupe (class coupe): the longest hood, the cabin set back, a fastback
// roof sloping in one line to a short deck with a ducktail, two long
// doors, a pointed rear side window, a power dome on the hood.
FLEET_STYLES.muscle = {
  // Redesign: an upright blunt face, a long flat hood, the belt rising to
  // wide hips over the rear wheels, a short high deck.
  fleet: true, section: SEC.muscle, flare: 0.05, q: 3.2, lean: [0.025, 0.06, 0.03, 0.06], dome: true,
  plan: { f: [[0, 0], [0.01, 0.5], [0.035, 0.78], [0.09, 0.91], [0.2, 0.97], [0.4, 0.995], [0.6, 1]], r: [[0, 0], [0.008, 0.6], [0.03, 0.84], [0.08, 0.94], [0.18, 0.98], [0.35, 1]] },
  top: [[-0.5, 0.62], [-0.495, 0.69], [-0.485, 0.72], [-0.47, 0.727], [-0.44, 0.722], [-0.4, 0.716], [-0.1, 0.7], [0.12, 0.69], [0.3, 0.68], [0.42, 0.663], [0.46, 0.65], [0.48, 0.638], [0.5, 0.6]],
  belt: [[-0.5, 0.58], [-0.494, 0.65], [-0.48, 0.69], [-0.44, 0.705], [-0.3, 0.7], [-0.15, 0.69], [0, 0.675], [0.12, 0.668], [0.3, 0.66], [0.42, 0.646], [0.46, 0.636], [0.48, 0.622], [0.5, 0.58]],
  bottom: [[-0.5, 0.23], [-0.465, 0.12], [0.44, 0.11], [0.5, 0.2]],
  gh: { xC: -0.44, xR0: -0.15, xR1: -0.045, xA: 0.115, roof: 1, base: 0.86, tumble: 0.38, crown: 0.03, side: [-0.3, 0.095], b: null, rear: true },
  seams: [0.11, -0.2], hood: 0.135, boot: -0.452, exhaust: { n: 2, z: 0.34 },
};
// Supercar (class supercar): mid-engine. A short low nose, the cabin set
// well forward under a fast windshield, the engine behind it under a long
// dark cover, wide rear haunches, an intake ahead of each rear wheel, a
// short chopped tail with a lip.
FLEET_STYLES.sports = {
  // Redesign: a low wedge. A low pointed nose, the canopy forward under a
  // very raked windshield, the belt rising to the rear, a long engine
  // cover to a high short tail.
  fleet: true, section: SEC.sports, flare: 0.05, q: 2.6, crownDrop: 0, lean: [0.06, 0.05, 0.04, 0.07],
  plan: { f: [[0, 0], [0.02, 0.4], [0.07, 0.66], [0.16, 0.82], [0.32, 0.93], [0.55, 0.985], [0.85, 1]], r: [[0, 0], [0.01, 0.55], [0.04, 0.8], [0.1, 0.92], [0.22, 0.975], [0.4, 0.997], [0.6, 1]] },
  top: [[-0.5, 0.6], [-0.495, 0.7], [-0.485, 0.75], [-0.46, 0.765], [-0.4, 0.77], [-0.3, 0.76], [-0.15, 0.725], [0, 0.7], [0.15, 0.672], [0.25, 0.65], [0.35, 0.612], [0.42, 0.57], [0.46, 0.53], [0.48, 0.5], [0.5, 0.44]],
  belt: [[-0.5, 0.56], [-0.494, 0.66], [-0.48, 0.715], [-0.45, 0.735], [-0.3, 0.735], [-0.18, 0.71], [-0.1, 0.67], [0.0, 0.655], [0.1, 0.64], [0.2, 0.62], [0.3, 0.6], [0.4, 0.555], [0.46, 0.5], [0.485, 0.465], [0.5, 0.4]],
  bottom: [[-0.5, 0.2], [-0.46, 0.09], [0.44, 0.09], [0.5, 0.14]],
  gh: { xC: -0.24, xR0: 0.0, xR1: 0.075, xA: 0.29, roof: 1, base: 0.8, tumble: 0.62, crown: 0.04, side: [-0.2, 0.26], b: null, rear: true, louver: true },
  seams: [0.24, -0.14], hood: 0.29, boot: -0.4, exhaust: { n: 2, z: 0.16 }, skirt: true, lip: true, dashBack: 0.015, eyeDrop: 0.19,
};
// Convertible (class convertible): long and low, the top down. A raked
// windshield in a thin frame, an open cockpit with four seats in light
// leather, a long flat deck behind them, two long doors.
FLEET_STYLES.convertible = {
  fleet: true, section: SEC.sedan, span: [-0.5, 0.4838], flare: 0.036, q: 3.0, lean: [0.035, 0.07, 0.05, 0.07], hoodCrease: [0.2, 0.43, 0.008],
  plan: { f: [[0, 0], [0.015, 0.45], [0.05, 0.72], [0.12, 0.88], [0.25, 0.962], [0.45, 0.993], [0.7, 1]], r: [[0, 0], [0.012, 0.5], [0.04, 0.76], [0.1, 0.9], [0.22, 0.968], [0.4, 0.995], [0.6, 1]] },
  top: [[-0.5, 0.6], [-0.493, 0.665], [-0.478, 0.7], [-0.45, 0.71], [-0.3, 0.71], [-0.2, 0.705], [0.17, 0.672], [0.3, 0.652], [0.4, 0.628], [0.45, 0.61], [0.47, 0.595], [0.4838, 0.56]],
  belt: [[-0.5, 0.56], [-0.49, 0.64], [-0.468, 0.675], [-0.4, 0.69], [-0.2, 0.685], [0, 0.668], [0.17, 0.652], [0.38, 0.615], [0.45, 0.59], [0.47, 0.575], [0.4838, 0.54]],
  bottom: [[-0.5, 0.22], [-0.468, 0.125], [0.44, 0.118], [0.4838, 0.19]],
  gh: { xC: -0.255, xR0: -0.235, xR1: 0.035, xA: 0.165, roof: 0.93, base: 0.88, tumble: 0.3, crown: 0.012, side: null, b: null, rear: false },
  open: true, bed: [-0.252, 0.12], floor: 0.36, eyeDrop: 0.17,
  seams: [0.13, -0.17], hood: 0.19, boot: -0.3, exhaust: { n: 2, z: 0.3 },
};
// Minivan: a short sloping hood under a long raked windshield, a long flat
// roof to an upright liftgate, three side windows, a sliding door.
FLEET_STYLES.minivan = {
  fleet: true, pF: 6, pR: 11, flare: 0.028, q: 3.5, lean: [0.14, 0.1, 0.04, 0.07],
  top: [[-0.5, 0.56], [-0.494, 0.6], [-0.48, 0.615], [-0.4, 0.62], [0.15, 0.6], [0.28, 0.575], [0.4, 0.548], [0.46, 0.524], [0.49, 0.496], [0.5, 0.45]],
  belt: [[-0.5, 0.54], [-0.494, 0.585], [-0.48, 0.6], [-0.3, 0.605], [0.15, 0.585], [0.28, 0.555], [0.4, 0.528], [0.46, 0.504], [0.49, 0.476], [0.5, 0.43]],
  bottom: [[-0.5, 0.2], [-0.47, 0.12], [0.44, 0.11], [0.5, 0.18]],
  gh: { xC: -0.492, xR0: -0.481, xR1: 0.09, xA: 0.255, roof: 1, base: 0.93, tumble: 0.17, crown: 0.02, side: [-0.43, 0.23], posts: [[0.035, 0.058], [-0.205, -0.183]], rear: true },
  seams: [0.235, 0.035, -0.205], hood: 0.26, boot: null, exhaust: { n: 1, z: 0.3 }, slider: true, eyeDrop: 0.3,
};
// Cargo van: conventional, a long nose ahead of the windshield, a tall
// windowless load box, rear doors with windows.
FLEET_STYLES.van = {
  fleet: true, flare: 0.036, q: 4.0, lean: [0.06, 0.08, 0.02, 0.04], cargo: true, ghK: 0.985,
  plan: { f: [[0, 0], [0.015, 0.45], [0.05, 0.72], [0.12, 0.87], [0.25, 0.95], [0.45, 0.99], [0.7, 1]], r: [[0, 0], [0.006, 0.75], [0.02, 0.9], [0.05, 0.96], [0.12, 0.99], [0.25, 1]] },
  top: [[-0.5, 0.5], [-0.496, 0.53], [-0.485, 0.545], [-0.3, 0.556], [0.2, 0.56], [0.3, 0.556], [0.4, 0.546], [0.46, 0.53], [0.49, 0.508], [0.5, 0.47]],
  belt: [[-0.5, 0.48], [-0.496, 0.515], [-0.485, 0.53], [-0.3, 0.538], [0.2, 0.54], [0.3, 0.536], [0.4, 0.526], [0.46, 0.51], [0.49, 0.488], [0.5, 0.45]],
  bottom: [[-0.5, 0.17], [-0.47, 0.12], [0.44, 0.12], [0.5, 0.18]],
  gh: { xC: -0.497, xR0: -0.49, xR1: 0.12, xA: 0.285, roof: 1, base: 0.96, tumble: 0.1, crown: 0.014, side: [0.15, 0.27], b: null, rear: false },
  seams: [0.27, 0.15, -0.1], hood: 0.29, boot: null, exhaust: { n: 1, z: 0.35 }, eyeDrop: 0.44, bumper: 'dark',
};
// Box truck: a conventional medium-duty cab (range: the cab is lofted, the
// box behind it is a rounded box), dual-look rear wheels under the box.
FLEET_STYLES.truck = {
  // Cab layout of the construction-kit Stockman (scripts/blender-kit/truck-style.mjs).
  fleet: true, heavy: true, range: [0.134, 0.5], pF: 10, pR: 14, flare: 0.02, q: 5, lean: [0.08, 0.07, 0, 0],
  top: [[0.134, 0.48], [0.29, 0.48], [0.36, 0.476], [0.43, 0.466], [0.47, 0.454], [0.49, 0.436], [0.5, 0.41]],
  belt: [[0.134, 0.46], [0.29, 0.46], [0.36, 0.456], [0.43, 0.446], [0.47, 0.434], [0.49, 0.416], [0.5, 0.39]],
  bottom: [[0.134, 0.2], [0.5, 0.19]],
  gh: { xC: 0.138, xR0: 0.145, xR1: 0.218, xA: 0.263, roof: 0.78, base: 0.95, tumble: 0.05, crown: 0.012, rail: 0.2, hdr: 0.16, side: [0.158, 0.245], b: null, rear: true },
  seams: [0.249, 0.147], hood: 0.272, boot: null, exhaust: null, box: { x0: -0.5, x1: 0.124, y0: 1.02, y1: 1 }, eyeDrop: 0.45, bumper: 'chrome',
};
// Semi tractor: a long-nose day cab, chrome stacks, a fifth wheel on the
// frame behind the cab, a tandem rear axle (the second one drawn only).
FLEET_STYLES.semi = {
  fleet: true, heavy: true, range: [-0.112, 0.5], pF: 12, pR: 14, flare: 0.02, q: 5.5, lean: [0.05, 0.06, 0, 0],
  top: [[-0.112, 0.6], [0.15, 0.6], [0.25, 0.598], [0.35, 0.594], [0.42, 0.586], [0.46, 0.576], [0.485, 0.562], [0.497, 0.542], [0.5, 0.515]],
  belt: [[-0.112, 0.58], [0.15, 0.58], [0.25, 0.576], [0.35, 0.57], [0.42, 0.562], [0.46, 0.552], [0.485, 0.538], [0.497, 0.518], [0.5, 0.49]],
  bottom: [[-0.112, 0.2], [0.5, 0.19]],
  gh: { xC: -0.106, xR0: -0.1, xR1: 0.138, xA: 0.2, roof: 0.93, base: 0.95, tumble: 0.05, crown: 0.012, rail: 0.24, hdr: 0.2, side: [-0.08, 0.14], b: null, rear: true },
  seams: [0.145, -0.07], hood: 0.205, boot: null, exhaust: null, frame: true, eyeDrop: 0.42,
};
// Flat-front school bus: one long loft, a band of side windows between
// posts under a deep header, the windshield under a header with the sign.
FLEET_STYLES.schoolbus = {
  fleet: true, heavy: true, bus: 'school', pF: 16, pR: 18, flare: 0.008, q: 6, lean: [0.07, 0.06, 0.05, 0.05],
  top: [[-0.5, 0.48], [-0.497, 0.5], [-0.49, 0.505], [0.44, 0.505], [0.47, 0.48], [0.485, 0.445], [0.495, 0.425], [0.5, 0.39]],
  belt: [[-0.5, 0.47], [-0.497, 0.49], [-0.49, 0.495], [0.44, 0.495], [0.47, 0.47], [0.485, 0.435], [0.495, 0.415], [0.5, 0.38]],
  bottom: [[-0.5, 0.15], [-0.49, 0.13], [0.48, 0.13], [0.5, 0.15]],
  gh: { xC: -0.4975, xR0: -0.493, xR1: 0.489, xA: 0.4945, roof: 0.985, base: 1.03, tumble: 0.035, crown: 0.03, rail: 0.52, hdr: 0.42, side: [-0.455, 0.462], posts: 'school', rear: false },
  seams: [], hood: null, boot: null, exhaust: { n: 1, z: 0.4 }, eyeDrop: 0.95, rows: 0.82,
};
// City bus: low floor, tall windows, a big windshield under the route
// sign, two doors on the curb side, the engine at the back, roof pods.
FLEET_STYLES.citybus = {
  fleet: true, heavy: true, bus: 'city', pF: 14, pR: 18, flare: 0.006, q: 6, lean: [0.08, 0.06, 0.05, 0.05],
  top: [[-0.5, 0.37], [-0.497, 0.385], [-0.49, 0.39], [0.45, 0.39], [0.475, 0.37], [0.488, 0.33], [0.496, 0.3], [0.5, 0.26]],
  belt: [[-0.5, 0.36], [-0.497, 0.375], [-0.49, 0.38], [0.45, 0.38], [0.475, 0.36], [0.488, 0.32], [0.496, 0.29], [0.5, 0.25]],
  bottom: [[-0.5, 0.12], [-0.49, 0.095], [0.48, 0.095], [0.5, 0.12]],
  gh: { xC: -0.4975, xR0: -0.493, xR1: 0.4895, xA: 0.4945, roof: 0.93, base: 1.03, tumble: 0.03, crown: 0.022, rail: 0.42, hdr: 0.36, side: [-0.4, 0.47], posts: 'city', rear: false },
  seams: [], hood: null, boot: null, exhaust: null, eyeDrop: 0.78, rows: 0.9,
};
// Work pickup (the old pickup chassis, task FLEET): the Ironbark's nose on a
// regular two-door cab and a long bed.
FLEET_STYLES.pickup = {
  ...FLEET_STYLES.crewcab,
  bed: [-0.484, -0.104],
  gh: { xC: -0.096, xR0: -0.089, xR1: 0.062, xA: 0.198, roof: 1, base: 0.94, tumble: 0.13, crown: 0.016, side: [-0.085, 0.17], b: null, rear: true },
  seams: [0.17, -0.085], hood: 0.208,
};
Object.assign(FLEET_STYLES, specialtyStyles(FLEET_STYLES));
for (const [id, car] of Object.entries(LAB_FLEET)) {
  // Lab chassis without a tuned donor fall back to the stock style of the same chassis.
  const base = FLEET_STYLES[{sports:'vesper', muscle:'outlaw', suv:'suv'}[car.base]] || FLEET_STYLES[car.base] || STYLES[car.base];
  const gh = {
    sports: { xA: .213, roof: .97 },
    muscle: { xA: .133, xR0: -.141, xC: -.33, roof: .97 },
    suv: { xA: .228, xR0: -.4615, xC: -.463, roof: .97 },
  }[car.base] || {};
  const top = car.base === 'sports' ? base.top.map(([x, h]) => [x, h + Math.max(0, x) * .16]) : base.top;
  FLEET_STYLES[id] = { ...base, top, eyeDrop: car.base === 'muscle' ? .19 : base.eyeDrop, gh: { ...base.gh, ...gh } };
}
Object.assign(STYLES, FLEET_STYLES);
// Spec ids of the bodies built at three levels (L0, L1, L2).
// ---- car classes (B1b) -----------------------------------------------------------
// Every car spec id drawn by this kit belongs to one of ten classes in three
// groups; heavy vehicles (box truck, semi, buses, service trucks) are not
// cars and keep their own bodies. The four reward cars keep their older
// bodies, each already of its class.
export const CLASS_GROUPS = Object.freeze({
  basic: ['hatch', 'midsize', 'taxi', 'pickup', 'van'],
  luxury: ['large', 'suv', 'convertible'],
  sport: ['coupe', 'supercar'],
});
export const CAR_CLASSES = Object.freeze({
  compact: 'hatch', midsize: 'midsize', taxi: 'taxi', pickup: 'pickup', crewcab: 'pickup', van: 'van', minivan: 'van',
  sedan: 'large', police: 'large', nightheron: 'large', suv: 'suv', crossover: 'suv', tidewinder: 'suv', convertible: 'convertible',
  vesper: 'supercar', outlaw: 'coupe', solstice: 'convertible',
  muscle: 'coupe', sunchaser: 'coupe', sports: 'supercar', ghostwake: 'supercar',
});
/** Class of a spec ('hatch' ... 'supercar'), or 'heavy' for a truck or bus. */
export function classOf(spec) {
  return CAR_CLASSES[LAB_FLEET[spec.id]?.base || spec.id] || 'heavy';
}
export const FLEET_MODELS = ['compact', 'midsize', 'sedan', 'police', 'taxi', 'crossover', 'suv', 'crewcab', 'muscle', 'sports', 'convertible', 'minivan', 'van', 'truck', 'semi', 'schoolbus', 'citybus', 'pickup', 'vesper', 'outlaw', 'solstice', ...Object.keys(LAB_FLEET)];
export function isFleetModel(spec) {
  return !!(spec && FLEET_STYLES[spec.id]);
}

// Kit hook for other vehicle builders (service vehicles): register a body
// style (same fields as STYLES above) and optionally its nose and tail
// graphics (same fields as FACES below) under a spec id.
export function addCarStyle(id, style, face = null) {
  STYLES[id] = style;
  if (face) FACES[id] = face;
}

export function styleFor(spec) {
  return STYLES[spec.id] || STYLES[spec.body === 'truck' || spec.body === 'van' ? spec.body + 'Old' : spec.body] || STYLES.sedan;
}
// Name of the style a spec resolves to (for tests and tools).
export function styleName(spec) {
  const S = styleFor(spec);
  for (const k in STYLES) if (STYLES[k] === S) return k;
  return 'sedan';
}

// Tire width per spec.
export function tireWidth(spec) {
  if (FLEET_STYLES[spec.id]?.tire) return FLEET_STYLES[spec.id].tire;
  if (spec.model === 'swat') return 0.38; // the armored truck's off-road tires
  if (spec.id === 'truck' || spec.id === 'semi' || spec.body === 'bus') return 0.32;
  if (spec.body === 'truck') return 0.4;
  if (spec.id === 'sports') return 0.3;
  if (spec.id === 'van' || spec.id === 'minivan' || spec.id === 'crossover') return 0.26;
  if (spec.id === 'suv' || spec.id === 'crewcab') return 0.29;
  if (spec.id === 'sports' || spec.id === 'ghostwake' || spec.id === 'muscle') return 0.3;
  if (spec.body === 'pickup' || spec.body === 'van') return 0.28;
  return 0.25;
}

export function wheelLayout(spec) {
  const wr = spec.wheelRadius || 0.33;
  const tw = tireWidth(spec);
  const ax = spec.wheelBase / 2;
  // Fleet cars stand on a wide track: the tire's face 1 cm outside the
  // plain body side, so it fills the fender blister (the lip stands about
  // 4 cm further out) instead of hiding 9 cm under the body.
  const S = STYLES[spec.id];
  const az = spec.width / 2 - tw / 2 + (S && S.fleet && !S.heavy ? 0.01 : -0.03);
  return { wr, tw, ax, az };
}

// Resolve a style against a spec into absolute functions of x.
function shape(spec) {
  const S = styleFor(spec);
  const L = spec.length, W = spec.width, H = spec.height;
  const hw = W / 2;
  const { wr, ax, az: wz, tw: wt } = wheelLayout(spec);
  // span: a car body drawn a little short of its box (within 0.15 m).
  const range = S.range || S.span || [-0.5, 0.5];
  const x0 = range[0] * L, x1 = range[1] * L;
  const mid = (x0 + x1) / 2;
  const hf = x1 - mid, hr = mid - x0;
  const topC = curve(S.top), botC = curve(S.bottom);
  const beltC = S.belt ? curve(S.belt) : null;
  const R = wr * 1.04 + 0.025; // arch radius: hugs the tire
  const wheels = [ax, -ax].filter((wx) => wx - R > x0 + 0.05 && wx + R < x1 - 0.05);
  const bed = S.bed ? [S.bed[0] * L, S.bed[1] * L] : null;
  // S.plan (the redesign, docs/CARDESIGN.md): the plan outline near each
  // end as [meters from the tip, share of the half width] points, so the
  // body keeps its width to near the ends and the face is as wide and
  // blunt (or as pointed) as the class wants. Else a superellipse over the
  // whole half length (the older bodies).
  const planF = S.plan ? curve(S.plan.f) : null, planR = S.plan ? curve(S.plan.r) : null;
  const plan0 = planF ? (x) => hw * Math.max(0, Math.min(1, x >= mid ? planF(x1 - x) : planR(x - x0))) : (x) => {
    const t = x >= mid ? (x - mid) / hf : (mid - x) / hr;
    const p = x >= mid ? S.pF : S.pR;
    return hw * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, t), p)), 1 / p);
  };
  // The fenders swell over the wheels (plan view): this much wider there.
  const flareAt = (x) => {
    let f = 0;
    for (const wx of wheels) {
      // Fleet cars: a longer, softer swell that fades out over the doors
      // (it ended in a hard edge just behind the front wheel).
      const u = (x - wx) / (R * (S.fleet && !S.heavy ? 2.0 : 1.6));
      if (Math.abs(u) < 1) f += S.flare * W * (1 - u * u) * (1 - u * u);
    }
    return f ? f * (plan0(x) / hw) : 0;
  };
  const planW = (x) => plan0(x) + flareAt(x);
  const drop = (S.drop || 0.07) * H;
  // Fenders rise over the wheels where the body is lower than the arch.
  const archTop = wr + R;
  const need = (x) => {
    let n = 0;
    for (const wx of wheels) {
      const u = Math.abs(x - wx) / (R * 1.7);
      if (u < 1) {
        const f = Math.max(0, (u - 0.3) / 0.7);
        const k = 1 - f * f * (3 - 2 * f);
        n = Math.max(n, (archTop + 0.05) * k);
      }
    }
    return n;
  };
  // A fleet pickup's bed is its own box: its rails stand a little under
  // the cab's belt, from the middle of the gap between cab and bed back.
  const bedDrop = S.fleet && bed && !S.open ? 0.035 : 0;
  const bedAt = bedDrop ? (x) => (x < bed[1] + 0.011 ? bedDrop : 0) : () => 0;
  const topAt = bedDrop ? (x) => topC(x / L) * H - bedAt(x) : (x) => topC(x / L) * H;
  const ycBase = beltC ? (x) => beltC(x / L) * H - bedAt(x)
    : (x) => topC(x / L) * H - drop * Math.min(1, 0.4 + 0.6 * Math.min(1, planW(x) / (hw * 0.5)));
  // Fleet cars: the fender tops fall away from the hood (and from the trunk
  // lid of a car with a trunk), so the deck crowns over its width and the
  // fenders round into it; under the glass the shoulder stays where it is.
  const ghS = S.gh;
  const crownD = S.fleet && !S.heavy && !S.open && !S.valley && ghS ? (S.crownDrop == null ? 0.024 : S.crownDrop) * H : 0;
  const sm = (a, b, v) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const crownAt = crownD ? (x) => crownD * Math.max(sm(ghS.xA * L + 0.02, ghS.xA * L + 0.5, x) * (1 - sm(x1 - 0.5, x1 - 0.1, x)),
    S.boot != null ? sm(ghS.xC * L - 0.02, ghS.xC * L - 0.4, x) * (1 - sm(x0 + 0.45, x0 + 0.1, x)) : 0) : () => 0;
  // Fleet: where the shoulder is lower than a wheel arch, the fender rises
  // over the wheel as a bell on the shoulder line (the older bodies keep
  // the steeper lift of `need`, which stood as a hard-edged peak once the
  // loft had enough stations to show it).
  const bell = (x) => {
    let k = 0;
    for (const wx of wheels) {
      const u = Math.abs(x - wx) / R;
      if (u < 1) {
        // Level over the tire, then a soft fall on each side.
        const t = Math.max(0, (u - 0.25) / 0.75);
        k = Math.max(k, (1 - t * t) * (1 - t * t));
      }
    }
    return k;
  };
  const yc = S.fleet ? (x) => {
    const b = ycBase(x) - crownAt(x);
    const k = bell(x);
    return k > 0 ? b + Math.max(0, archTop + 0.05 - b) * k : b;
  } : (x) => Math.max(ycBase(x), need(x));
  // S.valley: the hood may sit below the fender peaks (a dip between
  // raised wheel arches) instead of being lifted with them.
  const top = beltC ? (S.valley ? (x) => Math.max(topC(x / L) * H, ycBase(x) + 0.012, yc(x) - 0.2) : (x) => Math.max(topAt(x), yc(x) + 0.012))
    : (x) => Math.max(topC(x / L) * H, yc(x) - 0.1);
  const bottom = (x) => {
    let y = botC(x / L) * H;
    for (const wx of wheels) {
      const d = x - wx;
      if (Math.abs(d) <= R) y = Math.max(y, wr + Math.sqrt(Math.max(0, R * R - d * d)));
    }
    return Math.min(y, yc(x) - 0.06);
  };
  // Inverse of the plan superellipse: x where w = f * hw (front/rear).
  const tipX = planF ? (f, front) => {
    if (f <= 0) return front ? x1 : x0;
    const C = front ? planF : planR;
    let lo = 0, hi = front ? hf : hr;
    for (let k = 0; k < 40; k++) {
      const m = (lo + hi) / 2;
      if (C(m) < f) lo = m; else hi = m;
    }
    const d = (lo + hi) / 2;
    return front ? x1 - d : x0 + d;
  } : (f, front) => {
    const p = front ? S.pF : S.pR;
    const e = Math.pow(Math.max(0, 1 - Math.pow(f, p)), 1 / p);
    return front ? mid + hf * e : mid - hr * e;
  };
  const q = S.q || 2.6;
  // Fleet cars (not trucks or buses): the sculpted section (SIDE.fleetCar)
  // with its shoulder 10 percent inboard; the greenhouse keeps its width
  // (ghK), so the shoulder reads as a ledge beside the glass.
  // A wide glass base (the vans and trucks) keeps its glass on the shoulder.
  const car = !!(S.fleet && !S.heavy);
  const shoulder = car ? Math.max(0.9, (0.95 * S.gh.base) / 0.975) : S.belt ? 0.95 : 0.985;
  // (S.ghK: a van's load box stands nearly flush with its sides.)
  const ghK = car ? (S.ghK || 0.95) / shoulder : 1;
  // The car section with its top at this shoulder.
  // Near: the style's own section (S.section, else SIDE.fleetCar): the
  // points under the shoulder, then the shoulder's round-over (sec.top:
  // [height share, share of the step in]) and the shoulder itself.
  // Points marked with a third element are creases (one-sided normals:
  // the rocker crease, the character line).
  const sec = car ? (S.section || SIDE.fleetCar) : null;
  const carSide = car ? [...sec.pts.map(([f, k]) => [f, k]), [sec.top[0], shoulder + (1 - shoulder) * sec.top[1]], [1, shoulder]] : null;
  const carCrease = car ? sec.pts.map((p, i) => (p[2] ? i : -1)).filter((i) => i >= 0) : null;
  const barrel = car ? sec.barrel || 0 : 0;
  const carMid = car ? SIDE.midCar.map(([f, k], i, a) => [f, i === a.length - 1 ? shoulder : i === a.length - 2 ? shoulder + (1 - shoulder) * 0.62 : k]) : null;
  const carFar = car ? SIDE.farCar.map(([f, k], i, a) => [f, i === a.length - 1 ? shoulder + 0.01 : k]) : null;
  // Fleet bodies: the swell is a blister on the body side. It fades toward
  // the shoulder, and the deck, the hood and the cabin above keep (most of)
  // the plain plan width, so each fender stands out of the body as a
  // rounded form over its wheel instead of the whole car growing wider.
  const blister = S.fleet && !S.heavy ? BLISTER : 0;
  const deckW = (x) => (planW(x) - blister * flareAt(x)) * shoulder;
  // Nose and tail lean (S.lean = [nose top, chin, tail top, tail chin],
  // meters): near the ends the upper and lower edges are pulled in toward
  // the middle, so the fascias round over in side view instead of
  // standing as vertical walls. Returns the x shift toward the center.
  const ln = S.lean;
  const zone = 0.6;
  const ends = ln ? [[x1, bottom(x1 - 0.06), top(x1 - 0.08), ln[0], ln[1]], [x0, bottom(x0 + 0.06), top(x0 + 0.08), ln[2], ln[3]]] : [];
  const sstep = (a, b, v) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const lean = ln ? (x, y) => {
    for (const [xe, yb, yt, rt, rb] of ends) {
      const k = sstep(zone, 0, Math.abs(xe - x));
      if (k <= 0) continue;
      const u = (y - yb) / Math.max(0.1, yt - yb);
      const d = rt * Math.pow(sstep(0.45, 1, u), 1.6) + rb * sstep(0.35, 0, u);
      return d * k;
    }
    return 0;
  } : () => 0;
  // The sill without the arch cut-outs (the L2 shell: a straight sill with
  // dark arcs laid over the wheels, so the wheels sit in the body).
  const sill = (x) => Math.min(botC(x / L) * H, yc(x) - 0.06);
  // Near cars: the character line clears each wheel arch (face pass,
  // 2026-12-09). Where the arch's top stood over the line, the line ran
  // into the arch: its points were pinned onto the arch's edge, the crease
  // stopped there, and the fender over and ahead of the wheel shaded as
  // blotchy facets. Over an arch the line now kicks up to 3.5 cm over the
  // arch's top (the shoulder's round-over with it) and eases back over
  // half a meter either side; where that would push it into the shoulder
  // (a low line: the mid-engine car, the muscle car's nose) the crease
  // fades out round that arch instead (kick -1, see loftNormals).
  const cHi = car && carCrease.length > 1 ? carCrease[carCrease.length - 1] : -1;
  const kicks = [];
  if (cHi >= 0) {
    const fC = carSide[cHi][0];
    for (const wx of wheels) {
      let need = 0;
      for (let k = -4; k <= 4; k++) {
        const x = wx + (k / 4) * R;
        const s = sill(x), c = yc(x);
        need = Math.max(need, (wr + R + 0.035 - s) / Math.max(0.1, c - s));
      }
      kicks.push(wx, need <= fC ? 0 : need <= 0.88 ? need - fC : -1);
    }
  }
  const charLift = (x) => {
    let d = 0;
    for (let k = 0; k < kicks.length; k += 2) {
      if (kicks[k + 1] <= 0) continue;
      const u = (Math.abs(x - kicks[k]) - R * 0.9) / 0.5;
      d = Math.max(d, kicks[k + 1] * (1 - sstep(0, 1, u)));
    }
    return d;
  };
  // 1 where the line fades out round an arch it cannot clear.
  const charDive = (x) => {
    for (let k = 0; k < kicks.length; k += 2) if (kicks[k + 1] < 0 && Math.abs(x - kicks[k]) < R + 0.5) return true;
    return false;
  };
  return { S, L, W, H, hw, wr, R, face: wz + wt / 2, wheels, x0, x1, mid, planW, flareAt, blister, deckW, top, yc, bottom, sill, tipX, bed, q, shoulder, ghK, car, carSide, carCrease, cHi, charLift, charDive, barrel, carMid, carFar, lean, cache: new Map(), inBed: (x) => bed && x > bed[0] && x < bed[1] };
}

// Side sections (fraction of the sill-to-shoulder height, fraction of the
// plan half width). New-style bodies: tucked sill, full lower door, a
// crisp character line (a small step in), then the upper door leaning in
// to the shoulder. Old-style bodies keep their softer section.
const SIDE = {
  near: [[0, 0.905], [0.06, 0.952], [0.2, 0.986], [0.44, 1], [0.52, 1], [0.56, 0.988], [0.78, 0.972], [1, 0.95]],
  // The fleet's near section: the same shape with one point fewer.
  fleet: [[0, 0.905], [0.07, 0.955], [0.24, 0.99], [0.5, 1], [0.55, 0.988], [0.78, 0.972], [1, 0.95]],
  mid: [[0, 0.93], [0.15, 0.982], [0.5, 1], [0.56, 0.988], [1, 0.95]],
  far: [[0, 0.95], [0.48, 1], [1, 0.96]],
  // Fleet cars (design pass, 2026-12-07): a sculpted side, not a slab. The
  // rocker tucks well under, the lower door rounds out to the character
  // line at mid height (the widest point), then the upper door leans in
  // hard to a shoulder 10 percent inboard (tumblehome): the upper band
  // catches the sky, the lower band falls into shade, as on a real car.
  // Smooth pass: the widest point sits low (a third of the way up), so the
  // door above it leans in gently and catches the sky over most of its
  // height, and only the rocker's tuck falls into shade; no step at the
  // character line (the loft's own normals round the section).
  // Surface pass (2026-12-09): a modern car side. The rocker tucks under
  // to a crisp rocker crease, the door barrels out to a sharp character
  // line (the widest point, a quarter of the way under the shoulder), and
  // over it the shoulder leans in hard to the belt: the band over the
  // line catches the sky as one bright stripe, the door under it shades
  // darker, so the side reads as a sculpted surface, not a slab.
  // (barrel, where the door between the creases is one band: radians the
  // normals turn down at the rocker crease and up at the character line.)
  fleetCar: { pts: [[0, 0.86], [0.07, 0.925], [0.16, 0.956, 1], [0.47, 0.99], [0.76, 1, 1]], top: [0.885, 0.5] },
  midCar: [[0, 0.87], [0.13, 0.96], [0.38, 1], [0.84, 0.962], [1, 0.9]],
  farCar: [[0, 0.9], [0.4, 1], [1, 0.91]],
  oldNear: [[0, 0.92], [0.07, 0.96], [0.18, 0.985], [0.36, 0.997], [0.54, 1], [0.7, 0.998], [0.735, 0.986], [0.86, 0.988], [1, 0.972]],
  oldFar: [[0, 0.96], [1, 0.985]],
};
function sideOf(sh, lod) {
  if (sh.car) return lod === 0 ? sh.carSide : lod === 1 ? sh.carMid : sh.carFar;
  if (sh.S.belt) return lod === 0 ? (sh.S.fleet ? SIDE.fleet : SIDE.near) : lod === 1 ? SIDE.mid : SIDE.far;
  return lod === 0 ? SIDE.oldNear : lod === 1 ? SIDE.mid : SIDE.oldFar;
}
const LOD_NEAR = 0, LOD_MID = 1, LOD_FAR = 2;
// Share of a fender's swell that stays below the shoulder (shape: blister).
const BLISTER = 0.8;
// Crease limit (cosine) of the coarse levels: their few big panels meet at
// wide angles, and with the near level's limit every such edge shaded as a
// hard fold (a faceted car). Rounded over, the shoulder, the hood edge and
// the roof rail shade as the near body's curves do.
const MID_CREASE = 0.12, FAR_CREASE = 0.1;

// The fender's lip round a wheel arch (near cars): within ARCH_FLARE of
// the arch's edge the side stands out to just past the tire's face, so
// the arch hugs the wheel all the way round whatever the section does
// there, and falls back to the plain side as a soft roll.
const ARCH_FLARE = 0.17, ARCH_COVER = 0.014;
function archFlare(sh, x, y, z, f) {
  let g = 0;
  for (const wx of sh.wheels) {
    const dx = Math.abs(x - wx);
    const d = (y > sh.wr ? Math.hypot(dx, y - sh.wr) : dx) - sh.R;
    const u = Math.max(0, d) / ARCH_FLARE;
    if (u < 1) g = Math.max(g, 1 - u * u * (3 - 2 * u));
  }
  if (!g) return z;
  // Full up to the height of the arch's top (never under 0.72 of the
  // side), none at the shoulder: the fender top rounds into the deck.
  const s = sh.sill(x), f0 = Math.min(0.95, Math.max(0.72, (sh.wr + sh.R - s) / Math.max(0.1, sh.yc(x) - s)));
  const t = Math.max(0, Math.min(1, (f - f0) / (1 - f0)));
  return z + Math.max(0, sh.face + ARCH_COVER - z) * g * (1 - t * t * (3 - 2 * t));
}
// The side of a near car's section at x, sill to shoulder, every point at
// its own height (the section is not squeezed over a wheel arch: the arch
// is a hole cut in the side, see lowerHalf).
function carSide(sh, x, y0 = -1) {
  const w = sh.planW(x), c = sh.yc(x), s = sh.sill(x);
  const fl = sh.blister * sh.flareAt(x);
  let side = sh.carSide;
  const lift = sh.cHi >= 0 ? sh.charLift(x) : 0;
  if (lift > 0) {
    // The line kicks up over the arch; the round-over keeps 4 cm of share over it.
    side = side.map((p) => p.slice());
    side[sh.cHi][0] += lift;
    const t = side[sh.cHi + 1];
    t[0] = Math.max(t[0], Math.min(0.95, side[sh.cHi][0] + 0.045));
  }
  const zAt = (f, k) => {
    const t = fl ? Math.max(0, Math.min(1, (f - 0.5) / 0.5)) : 0;
    return archFlare(sh, x, s + (c - s) * f, (w - fl * t * t * (3 - 2 * t)) * k, f);
  };
  const out = [];
  for (const [f, k] of side) out.push([zAt(f, k), s + (c - s) * f]);
  if (y0 > out[0][1] + 1e-6) {
    // The points under the arch's edge stand on the edge, at the side's
    // own (flared) width there.
    const fa = Math.min(1, (y0 - s) / Math.max(1e-6, c - s));
    let ka = side[side.length - 1][1];
    for (let j = 1; j < side.length; j++) {
      if (fa <= side[j][0]) {
        const u = (fa - side[j - 1][0]) / Math.max(1e-6, side[j][0] - side[j - 1][0]);
        ka = side[j - 1][1] + (side[j][1] - side[j - 1][1]) * u;
        break;
      }
    }
    const ze = zAt(fa, ka);
    for (const p of out) if (p[1] < y0) { p[0] = ze; p[1] = y0; }
  }
  return out;
}

// Half ring of the lower body at x: [[z, y], ...] bottom to top center.
// cut: 1 dents the side (door shut line), 2 the deck (hood / boot line).
// raw (near cars): the ring before the wheel arch is cut out of it.
function lowerHalf(sh, x, lod, cut = 0, raw = false) {
  const w = sh.planW(x);
  const top = sh.top(x);
  const c = sh.yc(x);
  const y0 = sh.bottom(x);
  const out = [];
  const side = sideOf(sh, lod);
  const dz = cut === 1 ? 0.006 : 0;
  const fl = sh.blister ? sh.blister * sh.flareAt(x) : 0;
  // The fleet's one-draw level keeps every section point at its own height
  // through a wheel arch and lifts the ones under the arch onto its edge
  // (spreading them between the arch and the shoulder, as the near level's
  // close stations can, twisted the few big panels beside each arch and
  // their shading with them).
  const pin = lod === LOD_MID && sh.S.fleet ? sh.sill(x) : null;
  const carNear = lod === LOD_NEAR && sh.car;
  if (carNear) {
    // The near car: the side keeps its section through a wheel arch; the
    // points under the arch's edge stand on the edge (empty faces there
    // are not drawn), so the arch is a clean round hole in a smooth side.
    const ring = carSide(sh, x, raw ? -1 : y0);
    for (const p of ring) out.push(p);
  }
  for (const [f0, k0] of carNear ? [] : side) {
    let f = f0, k = k0, ya = y0;
    if (pin != null && y0 > pin + 1e-6) {
      ya = pin;
      const fa = (y0 - pin) / Math.max(1e-6, c - pin);
      if (f < fa) {
        f = fa;
        // Width of the section at the arch's height.
        k = side[side.length - 1][1];
        for (let j = 1; j < side.length; j++) {
          if (fa <= side[j][0]) {
            const u = (fa - side[j - 1][0]) / Math.max(1e-6, side[j][0] - side[j - 1][0]);
            k = side[j - 1][1] + (side[j][1] - side[j - 1][1]) * u;
            break;
          }
        }
      }
    }
    // The blister: full swell up to mid height, none at the shoulder.
    const t = fl ? Math.max(0, Math.min(1, (f - 0.5) / 0.5)) : 0;
    out.push([(w - fl * t * t * (3 - 2 * t)) * k - (f > 0.03 && f < 0.99 ? dz : 0), ya + (c - ya) * f]);
  }
  const ws = sh.deckW(x);
  const K = lod === LOD_NEAR ? (HERO && !sh.bed ? 10 : sh.S.fleet ? 5 : sh.S.belt ? 6 : 8) : lod === LOD_MID ? 3 : 2;
  if (sh.inBed(x)) {
    const floor = sh.S.floor * sh.H;
    const ww = Math.max(0.01, ws - 0.07);
    if (lod === LOD_NEAR) {
      const fw = Math.max(0.005, ws - 0.1);
      // As many points as the deck rings either side (K): the grid takes
      // the first ring's length, so the fleet's 8-point bed against its
      // 5-point deck lost the right half of the bed and stretched a big
      // paint-colored triangle over the bed floor (0.13.7).
      if (K === 5) out.push([ws * 0.975, top], [ww, top], [ww, floor + 0.04], [fw, floor], [0, floor]);
      else if (K === 6) out.push([ws * 0.975, top], [ww, top], [ww, floor + 0.04], [fw, floor], [fw * 0.5, floor], [0, floor]);
      else out.push([ws * 0.975, top], [ww, top], [ww, (top + floor) / 2], [ww, floor + 0.04], [fw, floor], [fw * 0.6, floor], [fw * 0.25, floor], [0, floor]);
    } else {
      out.push([ws * 0.975, top], [ws * 0.5, top - 0.05], [0, top - 0.06]);
    }
    return out;
  }
  const Q = sh.q;
  const dy = cut === 2 ? 0.006 : 0;
  // Two raised creases along the hood (near model, new styles).
  const hc = lod === LOD_NEAR && sh.S.hoodCrease && x > sh.S.hoodCrease[0] * sh.L && x < sh.S.hoodCrease[1] * sh.L ? sh.S.hoodCrease[2] : 0;
  for (let k = 1; k <= K; k++) {
    const a = (k / K) * Math.PI / 2;
    out.push([ws * spow(Math.cos(a), 2 / Q), c + (top - c) * spow(Math.sin(a), 2 / Q) - (k > 1 ? dy : 0) + (k === K - 2 ? hc : 0)]);
  }
  out[out.length - 1][0] = 0;
  return out;
}

// Height of the lower body's top surface at (x, z).
function surfY(sh, x, z) {
  const ws = sh.deckW(x);
  const top = sh.top(x), c = sh.yc(x);
  const u = Math.min(1, Math.abs(z) / Math.max(ws, 1e-4));
  return c + (top - c) * Math.pow(Math.max(0, 1 - Math.pow(u, sh.q)), 1 / sh.q);
}

function mirror(half, x) {
  const J = half.length;
  const ring = [];
  for (let r = 0; r <= 2 * (J - 1); r++) {
    if (r <= J - 1) ring.push([x, half[r][1], half[r][0]]);
    else {
      const h = half[2 * (J - 1) - r];
      ring.push([x, h[1], -h[0]]);
    }
  }
  return ring;
}
// Half-ring band of face r in a mirrored ring of J half points.
function bandOf(r, J) {
  return r < J - 1 ? r : 2 * (J - 1) - r - 1;
}

// Station list of the lower shell; `cuts` collects the x of shut-line
// stations (side or deck dents).
function lowerStations(sh, lod, cuts) {
  const xs = [];
  const near = lod === LOD_NEAR;
  const econ = near && sh.S.fleet;
  // Redesign (fleet cars, docs/CARDESIGN.md): the shut lines are drawn as
  // strips on the surface (seamStrips), so their stations go to the ends
  // (more width steps round the corners), the arches (ten segments) and
  // the doors.
  const redo = econ && sh.car;
  const tips = redo ? [0, 0.25, 0.45, 0.6, 0.72, 0.82, 0.89, 0.94, 0.975, 0.993] : econ ? [0, 0.3, 0.5, 0.68, 0.8, 0.88, 0.93, 0.985] : near ? [0, 0.22, 0.42, 0.6, 0.74, 0.85, 0.93, 0.975, 0.995]
    : lod === LOD_MID ? (sh.S.l1Tips || (sh.car ? [0, 0.55, 0.85, 0.96] : [0, 0.5, 0.8, 0.95])) : [0, 0.45, 0.75, 0.93];
  for (const f of tips) xs.push(sh.tipX(f, true), sh.tipX(f, false));
  // Long bodies (buses) space their middle stations further apart.
  const fill = near && HERO ? 0.2 : redo ? 0.6 : econ ? Math.max(0.5, sh.L / 16) : near ? 0.3 : Math.max(lod === LOD_MID && sh.S.fleet ? 0.78 : 0.6, sh.L / 10);
  const n = Math.max(2, Math.ceil((sh.x1 - sh.x0) / fill));
  for (let i = 1; i < n; i++) xs.push(sh.x0 + ((sh.x1 - sh.x0) * i) / n);
  // The one-draw level rounds its arches over six segments (they were a
  // half octagon: the first thing that read as a toy at 100 ft).
  const ka = near && HERO ? 20 : redo ? 10 : econ ? 6 : near ? 8 : lod === LOD_MID && sh.S.fleet ? 6 : 4;
  for (const wx of sh.wheels) {
    if (near) xs.push(wx + sh.R + 0.004, wx + sh.R - 0.002, wx - sh.R + 0.002, wx - sh.R - 0.004);
    // The coarse levels' arch feet stand just outside the arch, on the
    // sill: the arch drops to the sill at its ends (it ended at axle height
    // and the sill ran on as a slanted wedge to the next station).
    const foot = lod === LOD_MID && sh.S.fleet ? sh.R + 0.004 : sh.R;
    for (let k = near ? 1 : 0; k < (near ? ka : ka + 1); k++) xs.push(wx + (k === 0 || k === ka ? foot : sh.R) * Math.cos((k / ka) * Math.PI));
  }
  if (near && !redo) {
    const S = sh.S, L = sh.L;
    for (const s of S.seams || []) {
      xs.push(s * L, s * L + 0.012);
      if (cuts) {
        cuts.set(Math.round((s * L + 0.006) * 1e4), 1);
        xs.push(s * L + 0.006);
      }
    }
    for (const s of [S.hood, S.boot]) {
      if (s == null) continue;
      const a = s === S.boot ? s * L - 0.012 : s * L;
      xs.push(a, a + 0.012);
      if (cuts && S.belt) {
        cuts.set(Math.round((a + 0.006) * 1e4), 2);
        xs.push(a + 0.006);
      }
    }
  }
  if (near) {
    if (sh.bed) xs.push(sh.bed[0], sh.bed[0] - 0.006, sh.bed[1], sh.bed[1] + (sh.S.open ? 0.006 : 0.022));
    // A fleet pickup's bed walls stand upright at both ends (they sloped
    // to the next station inside the bed).
    if (sh.bed && redo && !sh.S.open) xs.push(sh.bed[0] + 0.02, sh.bed[1] - 0.02);
  }
  const inside = xs.filter((x) => x >= sh.x0 - 1e-6 && x <= sh.x1 + 1e-6);
  const out = uniqSorted(inside, 0.0012);
  // The merge must not drop the closed tips (square plans put the next
  // stations within a millimeter of them): the ends are the tips.
  out[0] = sh.tipX(0, false);
  out[out.length - 1] = sh.tipX(0, true);
  return out;
}

// ---- greenhouse --------------------------------------------------------------
function ghShape(sh) {
  const g = sh.S.gh;
  const L = sh.L;
  const xC = g.xC * L, xR0 = g.xR0 * L, xR1 = g.xR1 * L, xA = g.xA * L;
  const crown = g.crown * sh.H;
  const roofY = g.roof * sh.H - crown;
  const baseW = (x) => sh.deckW(x) * g.base * sh.ghK;
  // On a valley hood the deck dips toward the middle: the glass starts
  // at the lower of the two so no gap opens under the windshield.
  const baseY = (x) => Math.min(surfY(sh, x, baseW(x)), sh.top(x)) - 0.03;
  const yA = baseY(xA), yC = baseY(xC);
  // g.drop: the roof falls this share of H from its middle to its rear edge.
  const dr = (g.drop || 0) * sh.H;
  const roofC = curve([
    [xC, yC], [xC + (xR0 - xC) * 0.5, yC + (roofY - dr - yC) * 0.62], [xR0, roofY - 0.012 - dr],
    [(xR0 + xR1) / 2, roofY - dr * 0.3], [xR1, roofY - (sh.S.heavy && !sh.S.bus ? 0.035 : 0.01)], [xR1 + (xA - xR1) * 0.5, yA + (roofY - yA) * 0.55], [xA, yA],
  ]);
  // A header over the windshield (buses): the glass starts where the
  // front face has dropped `hdr` meters below the roof.
  let xH = xR1;
  if (g.hdr) {
    let lo = xR1, hi = xA;
    for (let k = 0; k < 30; k++) {
      const m = (lo + hi) / 2;
      if (roofC(m) > roofY - g.hdr) lo = m; else hi = m;
    }
    xH = (lo + hi) / 2;
  }
  return { g, xC, xR0, xR1, xA, xH, crown, roofY, baseW, baseY, roof: roofC, posts: postsOf(g, L) };
}

// Window posts of a greenhouse in meters ([[x0, x1], ...]): the B pillar,
// a style's own list, or a bus's even run of windows along the side span.
function postsOf(g, L) {
  const out = [];
  if (g.b) out.push([g.b[0] * L, g.b[1] * L]);
  if (Array.isArray(g.posts)) for (const p of g.posts) out.push([p[0] * L, p[1] * L]);
  else if (g.posts) {
    const pitch = g.posts === 'school' ? 0.8 : 1.45, w = g.posts === 'school' ? 0.09 : 0.12;
    const a = g.side[0] * L, b = g.side[1] * L - (g.posts === 'school' ? 1.1 : 0.4);
    const n = Math.max(1, Math.round((b - a) / pitch));
    for (let k = 1; k <= n; k++) {
      const x = a + ((b - a) * k) / n;
      out.push([x - w / 2, x + w / 2]);
    }
  }
  return out;
}
const inPost = (gs, x) => {
  for (const p of gs.posts) if (x > p[0] && x < p[1]) return true;
  return false;
};

// Greenhouse half section. Bands (near): 0 seal, 1..3 side glass, 4 roof
// rail, 5.. roof (windshield / rear glass). Mid and far: 0 side glass,
// 1 rail, 2.. roof.
function ghHalf(sh, gs, x, lod) {
  const wb = gs.baseW(x);
  const gb = gs.baseY(x);
  const R = Math.max(gb, gs.roof(x));
  const h = R - gb;
  const hmax = gs.roofY - gb;
  const lean = gs.g.tumble * Math.max(0, Math.min(1, h / Math.max(0.05, hmax))) * hmax;
  const wt = wb - (sh.S.belt ? lean * Math.min(1, h / Math.max(0.05, hmax)) * 1.0 : lean);
  const rail = gs.g.rail ? Math.min(gs.g.rail, h * 0.45) : Math.min(h * 0.18, 0.06);
  const crown = gs.crown * Math.min(1, h / Math.max(0.05, hmax));
  const bul = sh.S.belt ? Math.min(0.018, h * 0.04) : 0;
  const at = (v) => [wb + (wt - wb) * v + bul * Math.sin(Math.PI * v), gb + v * (h - rail)];
  const out = [];
  out.push([wb, gb]);
  if (lod === LOD_NEAR) {
    const seal = Math.min(h, 0.05) / Math.max(h - rail, 1e-4);
    const s0 = Math.min(1, seal);
    out.push(at(s0), at(s0 + (1 - s0) * 0.45), at(1));
  } else {
    out.push(at(1));
  }
  out.push([wt * 0.985 + bul * 0.3, R - rail * 0.25]);
  const K = lod === LOD_NEAR ? 4 : 2;
  for (let k = 1; k <= K; k++) {
    const a = (k / K) * Math.PI / 2;
    out.push([wt * 0.97 * spow(Math.cos(a), 0.55), R + crown * spow(Math.sin(a), 0.8)]);
  }
  out[out.length - 1][0] = 0;
  return out;
}

function ghStations(sh, gs, lod) {
  const g = gs.g, L = sh.L;
  const xs = [gs.xC, gs.xR0, gs.xR1, gs.xA];
  const near = lod === LOD_NEAR;
  const n = near ? (sh.S.fleet ? 8 : 14) : 4;
  for (let i = 1; i < n; i++) xs.push(gs.xC + ((gs.xA - gs.xC) * i) / n);
  for (const v of g.side || []) xs.push(v * L);
  if (g.hdr) xs.push(gs.xH);
  if (near) for (const p of gs.posts) xs.push(p[0], p[1]);
  if (near) {
    if (g.rearSide) xs.push(g.rearSide[0] * L, g.rearSide[1] * L);
    // Extra stations on the windshield and rear glass curves.
    for (const f of [0.25, 0.5, 0.75]) xs.push(gs.xR1 + (gs.xA - gs.xR1) * f, gs.xC + (gs.xR0 - gs.xC) * f);
    // Fleet: the roof's front and rear edges round over two more stations.
    if (sh.S.fleet) xs.push(gs.xR1 + 0.07, gs.xR1 + 0.15, gs.xR1 - 0.1, gs.xR1 - 0.22, gs.xR0 + 0.1, gs.xR0 + 0.22);
    // A truck's upright windshield rounds over into its roof on more stations.
    if (sh.S.heavy && !sh.S.bus) xs.push(gs.xR1 - 0.05, gs.xR1 - 0.025, gs.xR1 + 0.025, gs.xR1 + 0.045);
    // A raked liftgate (the crossover) or a soft top rounds into the roof too.
    if (sh.S.fleet && gs.xR0 - gs.xC > 0.3 && (!sh.S.boot || gs.g.softTop)) xs.push(gs.xR0 - 0.05, gs.xR0 - 0.12);
  } else if (lod === LOD_MID) {
    xs.push(gs.xR1 + (gs.xA - gs.xR1) * 0.5, gs.xC + (gs.xR0 - gs.xC) * 0.5);
  }
  return uniqSorted(xs.filter((x) => x >= gs.xC && x <= gs.xA), 0.002);
}

// ---- parts -----------------------------------------------------------------------
const M = new THREE.Matrix4();
const E = new THREE.Euler();
const Qn = new THREE.Quaternion();
const V1 = new THREE.Vector3(), V2 = new THREE.Vector3();
function place(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  E.set(rx, ry, rz);
  Qn.setFromEuler(E);
  V1.set(x, y, z);
  V2.set(sx, sy, sz);
  return M.compose(V1, Qn, V2);
}
function box(acc, hex, cls, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) {
  acc.geo(new THREE.BoxGeometry(sx, sy, sz), hex, cls, place(x, y, z, rx, ry, rz));
}
// Rounded little blob (mirror housings, lamps).
function blob(acc, hex, cls, sx, sy, sz, x, y, z, seg = 8) {
  acc.geo(new THREE.SphereGeometry(0.5, seg, Math.max(4, seg - 2)), hex, cls, place(x, y, z, 0, 0, 0, sx, sy, sz));
}
function cylX(acc, hex, cls, r, len, x, y, z, seg = 10, open = false) {
  acc.geo(new THREE.CylinderGeometry(r, r, len, seg, 1, open), hex, cls, place(x, y, z, 0, 0, -Math.PI / 2));
}

// Wheel-well liners: an upside-down U tube inside each arch plus an
// inner wall, so you never see through the body.
function archLiners(acc, sh, N = 10, near = false) {
  // A near car's liner starts on the arch's own edge, just inside the
  // fender's skin there (it stood proud of a fender that leans in).
  const own = near && sh.car;
  const R = own ? sh.R : sh.R + 0.01;
  const skin = (x, y) => {
    if (!own) return sh.planW(x) * 0.965;
    const w = halfWidthAt(sh, x, y);
    return (w > 0 ? w : sh.planW(x) * 0.965) - 0.004;
  };
  const col = lin(ARCH);
  for (const wx of sh.wheels) {
    for (const s of [1, -1]) {
      const zi = (sh.hw - 0.42) * s;
      // The fleet's liners stop at the body's own bottom (no flap below a
      // high bumper).
      const yb = sh.S.fleet ? Math.max(sh.wr * 0.5, Math.min(sh.bottom(wx + R + 0.02), sh.bottom(wx - R - 0.02))) : Math.min(sh.wr * 0.5, sh.bottom(wx + R + 0.02));
      // Profile around the arch, rear foot -> over the top -> front foot.
      const prof = [[wx - R, yb]];
      for (let k = 0; k <= N; k++) {
        const a = Math.PI - (k / N) * Math.PI;
        prof.push([wx + Math.cos(a) * R, sh.wr + Math.sin(a) * R]);
      }
      prof.push([wx + R, yb]);
      // Inner tube faces point toward the wheel (down / inward).
      for (let k = 0; k < prof.length - 1; k++) {
        const [ax_, ay] = prof[k], [bx, by] = prof[k + 1];
        let nx = -(by - ay), ny = bx - ax_; // left normal of the path (points to arch center)
        const l = Math.hypot(nx, ny) || 1;
        nx /= l; ny /= l;
        const za = s * skin(ax_, ay + 0.003), zb = s * skin(bx, by + 0.003);
        const a = acc.vert(ax_, ay, za, nx, ny, 0, col, CLS.TRIM);
        const b = acc.vert(bx, by, zb, nx, ny, 0, col, CLS.TRIM);
        const c = acc.vert(bx, by, zi, nx, ny, 0, col, CLS.TRIM);
        const d = acc.vert(ax_, ay, zi, nx, ny, 0, col, CLS.TRIM);
        if (s > 0) { acc.tri(a, c, b); acc.tri(a, d, c); } else { acc.tri(a, b, c); acc.tri(a, c, d); }
      }
      // Inner wall facing outward (fan from the axle point).
      const cIdx = acc.vert(wx, sh.wr, zi, 0, 0, s, col, CLS.TRIM);
      const ids = prof.map(([px, py]) => acc.vert(px, py, zi, 0, 0, s, col, CLS.TRIM));
      for (let k = 0; k < ids.length - 1; k++) {
        if (s > 0) acc.tri(cIdx, ids[k], ids[k + 1]);
        else acc.tri(cIdx, ids[k + 1], ids[k]);
      }
    }
  }
}

// Flat dark underside.
function underside(acc, sh, xs) {
  const col = lin(ARCH);
  const y = sh.S.bottom ? curve(sh.S.bottom)(0) * sh.H + 0.02 : 0.2;
  const ids = [];
  for (const x of [xs[1], xs[xs.length - 2]]) {
    const w = sh.planW(x) * 0.9;
    ids.push(acc.vert(x, y, -w, 0, -1, 0, col, CLS.TRIM), acc.vert(x, y, w, 0, -1, 0, col, CLS.TRIM));
  }
  acc.tri(ids[0], ids[2], ids[3]);
  acc.tri(ids[0], ids[3], ids[1]);
}

// ---- conformal patches -----------------------------------------------------------
// Lamps, grilles, intakes and plates are thin shells laid on the body by
// casting plan-view rays from inside the nose or tail, so their outlines
// are smooth curves instead of steps of the body grid.

// Half width of the lower body at (x, y), or -1 outside its height span.
// Sections are cached per millimeter while one car is built.
function halfWidthAt(sh, x, y) {
  if (x < sh.x0 || x > sh.x1) return -1;
  const d = sh.lean(x, y);
  if (d) {
    x += x > sh.mid ? d : -d;
    if (x < sh.x0 || x > sh.x1) return -1;
  }
  // A near car (sh.stations, set while it is built): the width of the
  // lofted grid itself, between the two stations either side of x, not of
  // the exact section at x. Where the plan curves between two stations
  // (a fender's swell fading over a door, the nose's corners) the grid's
  // flat faces stand up to a centimeter off the exact surface, and what
  // was laid on that (grilles, check bands, shut lines) sank into the body.
  const xs = sh.stations;
  if (xs) {
    let lo = 0, hi = xs.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (xs[m] <= x) lo = m; else hi = m;
    }
    const a = ringWidth(stationRing(sh, lo), y), b = ringWidth(stationRing(sh, hi), y);
    if (a >= 0 && b >= 0) return a + (b - a) * Math.max(0, Math.min(1, (x - xs[lo]) / Math.max(1e-6, xs[hi] - xs[lo])));
  }
  const key = Math.round(x * 1000);
  let h = sh.cache.get(key);
  if (!h) {
    h = lowerHalf(sh, key / 1000, LOD_NEAR);
    sh.cache.set(key, h);
  }
  return ringWidth(h, y);
}
function stationRing(sh, i) {
  let h = sh.cache.get(-1 - i);
  if (!h) {
    h = lowerHalf(sh, sh.stations[i], LOD_NEAR);
    sh.cache.set(-1 - i, h);
  }
  return h;
}
// Half width of a half ring at height y, or -1 outside its height span.
function ringWidth(h, y) {
  if (y < h[0][1] || y > h[h.length - 1][1]) return -1;
  for (let k = 1; k < h.length; k++) {
    if (y <= h[k][1]) {
      const p = h[k - 1], q = h[k];
      const t = (y - p[1]) / Math.max(1e-6, q[1] - p[1]);
      return p[0] + (q[0] - p[0]) * t;
    }
  }
  return -1;
}

// Distance along a level ray from (ox, y, oz) to where it leaves the body.
function castBody(sh, ox, y, oz, ux, uz) {
  let lo = 0, hi = 4;
  for (let k = 0; k < 22; k++) {
    const t = (lo + hi) / 2;
    const w = halfWidthAt(sh, ox + ux * t, y);
    if (w >= 0 && Math.abs(oz + uz * t) <= w) lo = t;
    else hi = t;
  }
  return lo;
}

// Ray origin and reference heights for the nose (front) or tail.
function faceFrame(sh, front) {
  let archF = sh.mid, archR = sh.mid;
  for (const wx of sh.wheels) {
    archF = Math.max(archF, wx + sh.R);
    archR = Math.min(archR, wx - sh.R);
  }
  if (front) {
    const od = Math.max(0.12, Math.min(0.6, sh.x1 - archF - 0.05));
    return { front, ox: sh.x1 - od, sx: 1, yb: sh.bottom(sh.x1 - 0.06), yt: sh.yc(sh.x1 - 0.22) };
  }
  let od = Math.max(0.12, Math.min(0.6, archR - sh.x0 - 0.05));
  if (sh.bed) od = Math.min(od, Math.max(0.03, sh.bed[0] - sh.x0 - 0.03));
  return { front, ox: sh.x0 + od, sx: -1, yb: sh.bottom(sh.x0 + 0.06), yt: sh.yc(sh.x0 + 0.22) };
}

// Grid of a lens-shaped patch: outline index (closed loop) by rings from
// the outline (`levels[0]`) inward. o.q: lateral span as signed fractions of
// the half width, o.f: height span as fractions between the frame's bottom
// and shoulder, o.e: superellipse exponent (2 oval .. 8 nearly square),
// o.slant: height change across the span, o.taper: taller at the outer end.
export function patchGrid(sh, fr, o, side, levels, N = 24) {
  const e = o.e || 3;
  const qc = (o.q[0] + o.q[1]) / 2, qa = (o.q[1] - o.q[0]) / 2;
  const fc = (o.f[0] + o.f[1]) / 2, fa = (o.f[1] - o.f[0]) / 2;
  const P = [];
  for (let k = 0; k <= N; k++) {
    const ph = ((k % N) / N) * Math.PI * 2;
    const ca = spow(Math.cos(ph), 2 / e), sb = spow(Math.sin(ph), 2 / e);
    const row = [];
    for (const s of levels) {
      const a = ca * s, b = sb * s;
      const q = qc + qa * a;
      const f = fc + fa * b * (1 + (o.taper || 0) * a) + (o.slant || 0) * a;
      const y = fr.yb + f * (fr.yt - fr.yb);
      // Aim at the plan outline, but never behind the origin (that would
      // run the ray back into the wheel well).
      const tx = sh.tipX(Math.min(0.995, Math.abs(q)), fr.front);
      const px = fr.front ? Math.max(tx, fr.ox + 0.14) : Math.min(tx, fr.ox - 0.14);
      const dx = px - fr.ox, dz = q * sh.hw * side;
      const l = Math.hypot(dx, dz) || 1;
      const ux = dx / l, uz = dz / l;
      const t = castBody(sh, fr.ox, y, 0, ux, uz);
      const lift = (o.lift || 0.004) + (o.bulge || 0) * Math.max(0, 1 - s * s);
      row.push([fr.ox + ux * (t + lift), y, uz * (t + lift)]);
    }
    P.push(row);
  }
  return P;
}

// Emit a grid with its faces turned toward `out(c)` (a rough outward
// direction at a face center).
function emitOut(acc, P, fn, out, opts = {}) {
  let flip = false;
  search: for (let i = 0; i < P.length - 1; i++) {
    for (let r = 0; r < P[0].length - 1; r++) {
      const a = P[i][r], b = P[i + 1][r], c = P[i + 1][r + 1], d = P[i][r + 1];
      const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2];
      const vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const o = out(a);
      const dot = nx * o[0] + ny * o[1] + nz * o[2];
      if (Math.abs(dot) > 1e-9) {
        flip = dot < 0;
        break search;
      }
    }
  }
  emitGrid(acc, P, fn, { ...opts, flip });
}

const FACE_DEF = {
  head: { q: [0.5, 0.97], f: [0.6, 0.86], e: 3, slant: 0.05, taper: 0.25, bulge: 0.012, lift: 0.006, ind: 0.9 },
  grille: { q: [-0.44, 0.44], f: [0.27, 0.5], e: 5, lift: 0.004, bezel: CHROME },
  intake: { q: [-0.62, 0.62], f: [0.07, 0.3], e: 5, lift: 0.003 },
  tail: { q: [0.52, 0.98], f: [0.62, 0.84], e: 3.4, slant: 0.04, taper: 0.2, bulge: 0.008, lift: 0.006, rev: 0.66, bar: true },
  // Florida: a rear plate only, on every body.
  plateF: null, plateR: 0.4,
};
// Per style overrides of the nose and tail graphics.
const FACES = {
  sedan: {
    head: { q: [0.38, 0.975], f: [0.62, 0.92], e: 3.2, slant: 0.1, taper: 0.55, bulge: 0.008, lift: 0.006, ind: 0.9, drl: 'L' },
    grille: { q: [-0.48, 0.48], f: [0.34, 0.68], e: 5, lift: 0.004, bezel: CHROME, slats: 3, slatHex: 0x2a2c30 },
    intake: { q: [-0.6, 0.6], f: [0.08, 0.26], e: 7, lift: 0.003 },
    fog: { q: [0.75, 0.87], f: [0.13, 0.22], e: 2.6 },
    tail: { q: [0.36, 0.985], f: [0.7, 0.9], e: 4, slant: 0.04, taper: 0.35, bulge: 0.006, lift: 0.006, rev: 0.5, bar: true },
    plateF: 0.24, plateR: 0.45,
  },
  compact: {
    head: { q: [0.44, 0.97], f: [0.6, 0.88], e: 3.4, slant: 0.06, taper: 0.25, bulge: 0.01, lift: 0.006, ind: 0.9 },
    grille: { q: [-0.4, 0.4], f: [0.46, 0.64], e: 6, lift: 0.004, slats: 2, slatHex: 0x2a2c30 },
    intake: { q: [-0.64, 0.64], f: [0.08, 0.32], e: 6, lift: 0.003 },
    tail: { q: [0.5, 0.985], f: [0.62, 0.9], e: 3.5, taper: 0.2, bulge: 0.008, lift: 0.006, rev: 0.66, bar: false },
    plateR: 0.4,
  },
  taxi: {
    head: { q: [0.52, 0.95], f: [0.5, 0.84], e: 7, bulge: 0.006, lift: 0.006, ind: 0.9 },
    grille: { q: [-0.48, 0.48], f: [0.34, 0.76], e: 8, lift: 0.005, bezel: CHROME, slats: 4 },
    intake: null,
    tail: { q: [0.58, 0.985], f: [0.5, 0.86], e: 7, bulge: 0.004, lift: 0.006, rev: 0.7, bar: false },
    plateF: 0.2, plateR: 0.3,
  },
  ghostwake: {
    head: { q: [0.45, 0.96], f: [0.55, 0.8], e: 2.4, slant: 0.12, taper: 0.5, bulge: 0.01, lift: 0.006, ind: 0.9, drl: 'L' },
    grille: null, intake: { q: [-0.7, 0.7], f: [0.1, 0.36], e: 4, lift: 0.004 },
    tail: { q: [0.3, 0.985], f: [0.6, 0.76], e: 6, slant: 0.03, bulge: 0.004, lift: 0.006, rev: 0.4, bar: true },
    plateF: 0.2,
  },
  sports: { head: { q: [0.48, 0.97], f: [0.62, 0.8], e: 2.6, slant: 0.1, taper: 0.4, bulge: 0.01, lift: 0.006, ind: 0.9 }, grille: null, intake: { q: [-0.62, 0.62], f: [0.12, 0.38], e: 4, lift: 0.004 }, tail: { q: [0.4, 0.98], f: [0.62, 0.8], e: 4, slant: 0.05, bulge: 0.006, lift: 0.006, rev: 0.5, bar: true }, plateF: 0.2 },
  muscle: { head: { q: [0.52, 0.94], f: [0.5, 0.82], e: 6, lift: 0.006, bulge: 0.008, ind: 2 }, grille: { q: [-0.5, 0.5], f: [0.4, 0.82], e: 6, lift: 0.004, bezel: CHROME }, intake: { q: [-0.5, 0.5], f: [0.08, 0.26], e: 6, lift: 0.003 }, tail: { q: [0.3, 0.97], f: [0.56, 0.84], e: 6, bulge: 0.006, lift: 0.006, rev: 0.4, bar: true } },
  pickup: { head: { q: [0.56, 0.96], f: [0.55, 0.88], e: 5, bulge: 0.01, lift: 0.006, ind: 0.9 }, grille: { q: [-0.54, 0.54], f: [0.36, 0.86], e: 7, lift: 0.005, bezel: CHROME }, intake: { q: [-0.6, 0.6], f: [0.08, 0.24], e: 6, lift: 0.003 }, tail: { q: [0.74, 0.95], f: [0.55, 0.92], e: 6, bulge: 0.004, lift: 0.006, rev: 0.83, bar: false }, plateR: 0.3 },
  van: { head: { q: [0.5, 0.96], f: [0.62, 0.92], e: 3, slant: 0.04, taper: 0.2, bulge: 0.012, lift: 0.006, ind: 0.88, drl: 'L' }, grille: { q: [-0.42, 0.42], f: [0.42, 0.7], e: 5, lift: 0.004, slats: 2, slatHex: 0x2a2c30 }, intake: { q: [-0.6, 0.6], f: [0.08, 0.3], e: 6, lift: 0.003 }, tail: { q: [0.8, 0.95], f: [0.45, 0.92], e: 5, bulge: 0.004, lift: 0.006, rev: 0.86, bar: false }, plateR: 0.3 },
  truck: { head: { q: [0.6, 0.94], f: [0.1, 0.25], e: 5, bulge: 0.01, lift: 0.008, ind: 0.88 }, grille: { q: [-0.5, 0.5], f: [0.32, 0.7], e: 8, lift: 0.006, bezel: CHROME }, intake: null, tail: null, plateF: 0.06 },
};
FACES.police = { ...FACES.sedan, fog: null, grille: { ...FACES.sedan.grille, bezel: 0x1a1c1f } };
// The retired bodies' faces, kept under their own names for the styles
// that borrow them (the reward cars and the service cabs); the fleet takes
// over the ids (docs/FLEET.md).
FACES.policeOld = FACES.police;
FACES.pickupOld = FACES.pickup;
FACES.muscleOld = FACES.muscle;
FACES.vanOld = { ...FACES.van, plateF: null };
FACES.truckOld = { ...FACES.truck, plateF: null };
// The fleet: rear plate only (Florida), wide chrome grilles, wide lamps.
FACES.midsize = {
  head: { q: [0.5, 0.94], f: [0.6, 0.88], e: 5, slant: 0.04, taper: 0.2, bulge: 0.006, lift: 0.006, ind: 0.9, units: 'proj', drl: true, rim: 0.05 },
  grille: { q: [-0.48, 0.48], f: [0.28, 0.76], e: 6, lift: 0.005, bezel: CHROME, slats: 4 },
  intake: { q: [-0.6, 0.6], f: [0.07, 0.22], e: 7, lift: 0.003 },
  tail: { q: [0.42, 0.95], f: [0.66, 0.9], e: 6, slant: 0.0, taper: 0.1, bulge: 0.005, lift: 0.006, rev: 0.5, bar: true, units: 'ring' },
  plateF: null, plateR: 0.42,
};
FACES.suv = {
  head: { q: [0.56, 0.97], f: [0.64, 0.86], e: 7, bulge: 0.008, lift: 0.006, ind: 0.9, drl: 'L' },
  grille: { q: [-0.54, 0.54], f: [0.3, 0.88], e: 9, lift: 0.006, bezel: CHROME, slats: 3 },
  intake: { q: [-0.6, 0.6], f: [0.06, 0.22], e: 7, lift: 0.003 },
  tail: { q: [0.74, 0.985], f: [0.5, 0.95], e: 7, bulge: 0.004, lift: 0.006, rev: 0.76, bar: false, units: 'blocks' },
  plateF: null, plateR: 0.34,
};
FACES.pickup = {
  head: { q: [0.6, 0.97], f: [0.55, 0.86], e: 7, bulge: 0.008, lift: 0.006, ind: 0.9, units: 'quad', drl: true, rim: 0.06 },
  grille: { q: [-0.55, 0.55], f: [0.3, 0.88], e: 9, lift: 0.006, bezel: 0x2a2c30, slats: 3, rings: true },
  intake: { q: [-0.62, 0.62], f: [0.05, 0.2], e: 7, lift: 0.003 },
  tail: { q: [0.75, 0.975], f: [0.5, 0.95], e: 7, bulge: 0.004, lift: 0.006, rev: 0.84, bar: false, units: 'blocks' },
  plateF: null, plateR: 0.3,
};
FACES.crewcab = {
  head: { q: [0.58, 0.97], f: [0.55, 0.88], e: 7, bulge: 0.008, lift: 0.006, ind: 0.9, units: 'proj', drl: true, rim: 0.06 },
  grille: { q: [-0.56, 0.56], f: [0.3, 0.9], e: 9, lift: 0.006, bezel: CHROME, slats: 2 },
  intake: { q: [-0.62, 0.62], f: [0.05, 0.2], e: 7, lift: 0.003 },
  tail: { q: [0.75, 0.975], f: [0.5, 0.95], e: 7, bulge: 0.004, lift: 0.006, rev: 0.84, bar: false, units: 'blocks' },
  plateF: null, plateR: 0.3,
};
// The other thirteen (task FLEET): wide grilles, wide lamps, rear plates.
FACES.compact = {
  head: { q: [0.46, 0.975], f: [0.58, 0.86], e: 3.6, slant: 0.07, taper: 0.45, bulge: 0.008, lift: 0.006, ind: 0.9, drl: 'L' },
  grille: { q: [-0.44, 0.44], f: [0.32, 0.7], e: 5, lift: 0.005, bezel: CHROME, slats: 3 },
  intake: { q: [-0.6, 0.6], f: [0.07, 0.24], e: 6, lift: 0.003 },
  // Tall lamps up the hatch's corners.
  tail: { q: [0.66, 0.985], f: [0.5, 0.95], e: 4, slant: 0.03, taper: 0.2, bulge: 0.006, lift: 0.006, rev: 0.74, bar: false, units: 'ring' },
  plateF: null, plateR: 0.42,
};
// The Brigham's face (face pass, 2026-12-09): slim wide head lamps, each
// with two projector units under an L-shaped LED signature, joined by a
// thin light guide across the nose in a gloss-black band; under them a
// wide low grille of fine dark blades in a thin chrome surround, fog lamp
// pockets either side and a dark splitter line along the chin.
FACES.sedan = {
  head: { q: [0.44, 0.97], f: [0.68, 0.86], e: 6, slant: 0.03, taper: 0.15, bulge: 0.005, lift: 0.006, ind: 0.9, units: 'blade', rim: 0.07 },
  grille: { q: [-0.6, 0.6], f: [0.2, 0.56], e: 7, lift: 0.005, bezel: CHROME, rim: 0.035, slats: 6, slatHex: 0x4a4e55, slatH: 0.007, fan: true },
  intake: null,
  brow: { f: 0.775, h: 0.028 },
  pocket: { q: [0.68, 0.88], f: [0.17, 0.36], e: 5 },
  fog: { q: [0.71, 0.85], f: [0.23, 0.29], e: 6 },
  splitter: { q: [-0.74, 0.74], f: [0.05, 0.1], e: 8 },
  tail: { q: [0.4, 0.95], f: [0.62, 0.9], e: 7, slant: 0.0, taper: 0.05, bulge: 0.005, lift: 0.006, rev: 0.46, bar: true, units: true },
  plateF: null, plateR: 0.4,
};
FACES.police = { ...FACES.sedan, fog: null, grille: { ...FACES.sedan.grille, bezel: 0x1a1c1f } };
FACES.taxi = FACES.sedan;
FACES.crossover = {
  head: { q: [0.5, 0.975], f: [0.66, 0.86], e: 5, slant: 0.05, taper: 0.3, bulge: 0.008, lift: 0.006, ind: 0.9, drl: 'L' },
  grille: { q: [-0.48, 0.48], f: [0.3, 0.8], e: 7, lift: 0.005, bezel: CHROME, slats: 3 },
  intake: { q: [-0.62, 0.62], f: [0.06, 0.22], e: 7, lift: 0.003 },
  tail: { q: [0.55, 0.93], f: [0.6, 0.9], e: 6, bulge: 0.005, lift: 0.006, rev: 0.7, bar: true, units: 'bar' },
  plateF: null, plateR: 0.36,
};
FACES.muscle = {
  head: { q: [0.58, 0.95], f: [0.5, 0.82], e: 6, bulge: 0.008, lift: 0.006, ind: 2, units: 'round', rim: 0.06 },
  grille: { q: [-0.58, 0.58], f: [0.42, 0.86], e: 8, lift: 0.004, bezel: 0x1a1c1f, slats: 2 },
  intake: { q: [-0.56, 0.56], f: [0.08, 0.28], e: 6, lift: 0.003 },
  tail: { q: [0.16, 0.97], f: [0.56, 0.86], e: 8, bulge: 0.006, lift: 0.006, rev: 0.12, bar: false, units: 'bar' },
  plateF: null, plateR: 0.36,
};
FACES.sports = {
  head: { q: [0.5, 0.97], f: [0.58, 0.8], e: 3, slant: 0.12, taper: 0.4, bulge: 0.01, lift: 0.006, ind: 0.9, drl: 'L' },
  grille: { q: [-0.4, 0.4], f: [0.2, 0.46], e: 6, lift: 0.004, bezel: 0x1a1c1f, slats: 2, slatHex: 0x2a2c30 },
  intake: { q: [-0.66, 0.66], f: [0.07, 0.2], e: 6, lift: 0.003 },
  tail: { q: [0.44, 0.98], f: [0.6, 0.82], e: 4, slant: 0.05, bulge: 0.006, lift: 0.006, rev: 0.5, bar: false, units: 'ring' },
  plateF: null, plateR: 0.34,
};
FACES.convertible = {
  head: { q: [0.5, 0.975], f: [0.58, 0.86], e: 4, slant: 0.05, taper: 0.4, bulge: 0.008, lift: 0.006, ind: 0.9, drl: 'L' },
  grille: { q: [-0.46, 0.46], f: [0.3, 0.74], e: 5, lift: 0.005, bezel: CHROME, slats: 4 },
  intake: { q: [-0.56, 0.56], f: [0.07, 0.22], e: 7, lift: 0.003 },
  tail: { q: [0.4, 0.985], f: [0.64, 0.9], e: 6, slant: 0.02, taper: 0.2, bulge: 0.006, lift: 0.006, rev: 0.52, bar: true, units: true },
  plateF: null, plateR: 0.4,
};
FACES.minivan = {
  head: { q: [0.48, 0.975], f: [0.62, 0.9], e: 3.4, slant: 0.06, taper: 0.35, bulge: 0.01, lift: 0.006, ind: 0.9, drl: 'L' },
  grille: { q: [-0.42, 0.42], f: [0.4, 0.74], e: 5, lift: 0.005, bezel: CHROME, slats: 2 },
  intake: { q: [-0.62, 0.62], f: [0.06, 0.28], e: 6, lift: 0.003 },
  tail: { q: [0.74, 0.94], f: [0.6, 0.96], e: 5, bulge: 0.005, lift: 0.006, rev: 0.82, bar: false, units: 'ring' },
  plateF: null, plateR: 0.36,
};
FACES.van = {
  head: { q: [0.56, 0.97], f: [0.56, 0.9], e: 7, bulge: 0.008, lift: 0.006, ind: 0.9, units: 'proj', drl: true, rim: 0.06 },
  grille: { q: [-0.52, 0.52], f: [0.32, 0.88], e: 8, lift: 0.006, bezel: CHROME, slats: 3 },
  intake: { q: [-0.62, 0.62], f: [0.06, 0.22], e: 7, lift: 0.003 },
  tail: { q: [0.8, 0.95], f: [0.45, 0.95], e: 7, bulge: 0.004, lift: 0.006, rev: 0.86, bar: false, units: 'blocks' },
  plateF: null, plateR: 0.3,
};
FACES.truck = {
  head: { q: [0.6, 0.96], f: [0.5, 0.82], e: 7, bulge: 0.008, lift: 0.007, ind: 0.9 },
  grille: { q: [-0.56, 0.56], f: [0.3, 0.92], e: 9, lift: 0.006, bezel: CHROME, slats: 4, rings: true },
  intake: null, tail: null, plateF: null,
};
FACES.semi = {
  head: { q: [0.7, 0.97], f: [0.3, 0.56], e: 7, bulge: 0.008, lift: 0.007, ind: 0.9 },
  grille: { q: [-0.6, 0.6], f: [0.12, 0.94], e: 12, lift: 0.006, bezel: CHROME, slats: 7, rings: true },
  intake: null, tail: null, plateF: null,
};
FACES.schoolbus = {
  head: { q: [0.6, 0.94], f: [0.32, 0.5], e: 5, bulge: 0.006, lift: 0.006, ind: 0.9 },
  grille: { q: [-0.32, 0.32], f: [0.3, 0.56], e: 7, lift: 0.005, bezel: 0x1a1c1f, slats: 3 },
  intake: null,
  tail: { q: [0.62, 0.92], f: [0.28, 0.5], e: 5, bulge: 0.004, lift: 0.006, rev: 0.74, bar: false },
  plateF: null, plateR: 0.36,
};
FACES.citybus = {
  head: { q: [0.58, 0.95], f: [0.3, 0.62], e: 4, slant: 0.06, bulge: 0.008, lift: 0.006, ind: 0.9, drl: 'L' },
  grille: null, intake: null,
  tail: { q: [0.66, 0.95], f: [0.36, 0.72], e: 5, bulge: 0.004, lift: 0.006, rev: 0.78, bar: false },
  plateF: null, plateR: 0.3,
};
// Florida plates: rear only on every body, the older ones included.
Object.assign(FACES, specialtyFaces(FACES));
for (const [id, car] of Object.entries(LAB_FLEET)) FACES[id] = FACES[car.base];
for (const k in FACES) if (FACES[k].plateF != null) FACES[k] = { ...FACES[k], plateF: null };
function faceFor(spec) {
  const n = styleName(spec);
  return { ...FACE_DEF, ...(FACES[n] || FACES[styleFor(spec).face] || {}) };
}

function lens(acc, sh, fr, o, side, cellFn, hex, cls, N = 24) {
  // Domed lenses get a few rings; flat ones are a fan.
  // Domed lenses and big flat panels (rings: true) follow the body in rings.
  // (Smooth pass: a tall flat panel, a grille, on a near car takes one ring
  // inside its outline: a plain fan from its center cut through the nose's
  // curve, and the paint showed through the grille.)
  const tall = sh.stations && !o.bulge && o.f[1] - o.f[0] > 0.36 && o.q[1] - o.q[0] > 0.5;
  const P = patchGrid(sh, fr, o, side, (o.bulge && N > 16) || o.rings ? [1, 0.72, 0.38, 0] : tall ? [1, 0.5, 0] : [1, 0], N);
  const res = { col: lin(hex), cls, u: 0, v: 0 };
  emitOut(acc, P, (i, r, c) => {
    if (cellFn) {
      res.u = (cellFn(c) + 0.5) / 8;
      res.v = 0.5;
    }
    return res;
  }, (c) => [c[0] - fr.ox, 0, c[2]], { crease: 0.3, cull: !!o.fan });
}
// A ring around a patch outline (bezel, housing).
function bezel(acc, sh, fr, o, side, width, hex, cls, N = 24) {
  const P = patchGrid(sh, fr, { ...o, lift: (o.lift || 0.004) * 0.5, bulge: 0 }, side, [1 + width, 1], N);
  const res = { col: lin(hex), cls };
  emitOut(acc, P, () => res, (c) => [c[0] - fr.ox, 0, c[2]], { crease: 0.3 });
}

// Flat plate with invented text from the lamp atlas (u 0.625..1).
function plateQuad(acc, sh, fr, f, hw2, hh) {
  const y = fr.yb + f * (fr.yt - fr.yb);
  let x = fr.front ? -1e9 : 1e9;
  for (const z of [-hw2, 0, hw2]) {
    for (const dy of [-hh, hh]) {
      const t = castBody(sh, fr.ox, y + dy, z, fr.sx, 0);
      const px = fr.ox + fr.sx * t;
      x = fr.front ? Math.max(x, px) : Math.min(x, px);
    }
  }
  x += fr.sx * 0.008;
  const col = lin(WHITE);
  const s = fr.sx;
  const ids = [];
  for (const [zz, yy, u, v] of [[-hw2, -hh, 0, 0], [hw2, -hh, 1, 0], [hw2, hh, 1, 1], [-hw2, hh, 0, 1]]) {
    const uu = 1 - u; // reads left to right from outside, front and rear
    ids.push(acc.vert(x, y + yy, zz * s, s, 0, 0, col, 0, 0.625 + uu * 0.375, 0.25 + v * 0.5));
  }
  acc.tri(ids[0], ids[2], ids[1]);
  acc.tri(ids[0], ids[3], ids[2]);
  return { x, y };
}

// Nose and tail: lamps with lens shapes, DRL strips, grille, intakes,
// light bar and plates. lod LOD_MID: lenses and plates only.
function fascia(acc, headAcc, tailAcc, sh, spec, lod, trim = 0) {
  let F = faceFor(spec);
  if (sh.car && sh.S.plan) {
    // Redesign: the rounded plan corners start inside 0.9 of the half
    // width; a lamp (and its bezel) further out was cast onto the side at
    // a grazing angle and drawn as a long dark wedge down the flank. (Tall
    // narrow corner lamps of the trucks and vans stay: the cap would leave
    // only their reverse cell.)
    const cap = (o) => (o && o.q[1] > 0.88 && o.q[0] < 0.7 ? { ...o, q: [o.q[0], 0.88] } : o);
    F = { ...F, head: cap(F.head), tail: cap(F.tail) };
  }
  const hw = sh.hw;
  const ff = faceFrame(sh, true);
  const S = sh.S;
  const near = lod === LOD_NEAR;
  const dark = spec.id === 'sports' || spec.id === 'ghostwake' || spec.id === 'police';
  // Trim level 3 and up (a heavy fleet near body, see FLEET_TRIM): 12-segment lamp and bezel rings.
  const lean = near && trim >= 3;
  const N = near ? (S.fleet ? (lean ? 12 : 16) : 18) : 10;
  // Bezels, grilles and intakes: lighter on the fleet bodies.
  const NB = S.fleet ? (lean ? 12 : 16) : 24;
  if (F.head) {
    const h = F.head;
    const fr = h.f[1] - h.f[0], qr = h.q[1] - h.q[0];
    const top = h.lift + (h.bulge || 0) + 0.003;
    for (const side of [1, -1]) {
      if (near) bezel(acc, sh, ff, h, side, h.rim != null ? h.rim : 0.1, 0x16181b, CLS.CHROME, NB);
      // Smoked housing (cell 4: never lit), round projectors (cells 0 / 1)
      // and an LED strip along the top edge (cell 2).
      const cell = side < 0 ? 0 : 1;
      if (!near) {
        // The rays find the near surface; the coarser one-draw body can
        // stand proud of it at the corners and bury the lens edges (spiky
        // lamps), so the lens sits a little further out and stops short of
        // the corner. A dark rim (cell 4, never lit) round a lit core, as
        // the near lamp's smoked housing: the lamp reads on white paint.
        const P = patchGrid(sh, ff, { ...h, q: [h.q[0], Math.min(h.q[1], 0.93)], bulge: 0, lift: 0.02 }, side, [1, 0.5, 0], 6);
        const res = { col: lin(WHITE), cls: 0, u: 0, v: 0.5 };
        emitOut(headAcc, P, (i, r) => { res.u = ((r === 0 ? 4 : cell) + 0.5) / 8; return res; }, (c) => [c[0] - ff.ox, 0, c[2]], { crease: 0.3 });
        continue;
      }
      lens(headAcc, sh, ff, h.units === 'blade' ? { ...h, fan: true } : h, side, () => 4, WHITE, 0, N);
      if (h.units === 'blade') {
        // Two projector units side by side in the lamp's lower half, an
        // LED strip along the top edge turning down the outer end (an L).
        for (const t of [0.24, 0.5]) {
          const rq = 0.036 / sh.hw, rf = 0.036 / Math.max(0.1, ff.yt - ff.yb);
          const qc = h.q[0] + qr * t;
          const fc = h.f[0] + fr * 0.4 + (h.slant || 0) * (t * 2 - 1) * 0.5;
          lens(headAcc, sh, ff, { q: [qc - rq, qc + rq], f: [fc - rf, fc + rf], e: 2, bulge: 0.005, lift: top, fan: true }, side, () => cell, WHITE, 0, 10);
        }
        lens(headAcc, sh, ff, { q: [h.q[0] + qr * 0.03, h.q[1] - qr * 0.03], f: [h.f[1] - fr * 0.2, h.f[1] - fr * 0.06], e: 10, slant: h.slant, taper: (h.taper || 0) * 0.3, lift: top, fan: true }, side, () => 2, WHITE, 0, 12);
        lens(headAcc, sh, ff, { q: [h.q[1] - qr * 0.15, h.q[1] - qr * 0.05], f: [h.f[0] + fr * 0.12, h.f[1] - fr * 0.1], e: 10, lift: top, fan: true }, side, () => 2, WHITE, 0, 8);
        continue;
      }
      if (h.units) {
        // Redesign: lit units inside the clear lens: 'quad' two wide
        // rounded rectangles (the American four-lamp face), 'proj' one,
        // 'round' two round lamps (the muscle car), 'slim' one thin strip.
        const units = h.units === 'quad' || h.units === 'round' ? [[0.05, 0.47], [0.53, 0.94]] : h.units === 'slim' ? [[0.08, 0.9]] : [[0.06, 0.58]];
        const fa = h.units === 'slim' ? [0.3, 0.62] : h.units === 'round' ? [0.12, 0.88] : [0.14, h.drl ? 0.68 : 0.86];
        for (const [a, b] of units) {
          const lo = { q: [h.q[0] + qr * a, h.q[0] + qr * b], f: [h.f[0] + fr * fa[0], h.f[0] + fr * fa[1]], e: h.units === 'round' ? 2 : 4, slant: (h.slant || 0) * (b - a), lift: top, bulge: 0.004 };
          lens(headAcc, sh, ff, lo, side, () => cell, WHITE, 0, h.units === 'round' ? 12 : 10);
        }
        if (h.drl) {
          const drl = { q: [h.q[0] + qr * 0.04, h.q[1] - qr * 0.04], f: [h.f[1] - fr * 0.22, h.f[1] - fr * 0.08], e: 8, slant: h.slant, taper: (h.taper || 0) * 0.3, lift: top };
          lens(headAcc, sh, ff, drl, side, () => 2, WHITE, 0, 12);
        }
        continue;
      }
      const rq = 0.042 / sh.hw, rf = 0.042 / Math.max(0.1, ff.yt - ff.yb);
      for (const t of [0.3, 0.6]) {
        const qc = h.q[0] + qr * t;
        const fc = h.f[0] + fr * 0.4 + (h.slant || 0) * (t * 2 - 1) * 0.9;
        lens(headAcc, sh, ff, { q: [qc - rq, qc + rq], f: [fc - rf, fc + rf], e: 2, bulge: 0.006, lift: top }, side, () => cell, WHITE, 0, 10);
      }
      if (h.drl === 'L') {
        // An L-shaped light guide: along the top edge and down the outer end.
        lens(headAcc, sh, ff, { q: [h.q[0] + qr * 0.06, h.q[1] - qr * 0.04], f: [h.f[1] - fr * 0.2, h.f[1] - fr * 0.06], e: 8, slant: h.slant, taper: h.taper * 0.3, lift: top }, side, () => 2, WHITE, 0, 16);
        lens(headAcc, sh, ff, { q: [h.q[1] - qr * 0.12, h.q[1] - qr * 0.04], f: [h.f[0] + fr * 0.25, h.f[1] - fr * 0.1], e: 8, lift: top }, side, () => 2, WHITE, 0, 12);
      } else {
        const drl = { q: [h.q[0] + qr * 0.04, h.q[1] - qr * 0.05], f: [h.f[1] - fr * 0.24, h.f[1] - fr * 0.1], e: 6, slant: h.slant, lift: top };
        lens(headAcc, sh, ff, drl, side, () => 2, WHITE, 0, 16);
      }
    }
  }
  if (F.grille && !near && S.fleet) {
    // The fleet's one-draw level keeps its grille (a chrome frame round a
    // dark mesh): the face of an American car.
    bezel(acc, sh, ff, F.grille, 1, 0.07, F.grille.bezel || 0x1a1c1f, CLS.CHROME, 10);
    lens(acc, sh, ff, { ...F.grille, bulge: 0 }, 1, null, GRILLE, CLS.TRIM, 10);
  }
  if (F.grille && near) {
    const g = F.grille;
    bezel(acc, sh, ff, g, 1, g.rim || 0.06, dark ? 0x1a1c1f : g.bezel || 0x1a1c1f, dark ? CLS.TRIM : CLS.CHROME, NB);
    lens(acc, sh, ff, g.fan ? { ...g, fan: true } : g, 1, null, GRILLE, CLS.TRIM, NB);
    // Horizontal slats.
    const n = g.slats || 3;
    const sh2 = g.slatH || 0.011;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.8) / (n + 0.6);
      const fy = g.f[0] + (g.f[1] - g.f[0]) * t;
      const sl = { q: [g.q[0] * 0.94, g.q[1] * 0.94], f: [fy - sh2, fy + sh2], e: 8, lift: (g.lift || 0.004) + 0.006, fan: !!g.fan };
      lens(acc, sh, ff, sl, 1, null, dark || g.slatHex ? g.slatHex || 0x2a2c30 : 0x9a9ea4, dark || g.slatHex ? CLS.TRIM : CLS.CHROME, 12);
    }
  }
  if (F.intake && near) {
    lens(acc, sh, ff, F.intake, 1, null, GRILLE, CLS.TRIM, NB);
    if (spec.id === 'sports' || spec.id === 'ghostwake' || spec.id === 'muscle' || spec.id === 'police') {
      for (const side of [1, -1]) lens(acc, sh, ff, { q: [0.7, 0.93], f: [0.14, 0.32], e: 4, lift: 0.004 }, side, null, GRILLE, CLS.TRIM, 12);
    }
  }
  if (F.brow && near && F.head) {
    // A gloss-black band between the head lamps with a thin light guide
    // in it: the full-width signature joining the two lamps' LED strips.
    const b = F.brow, qi = F.head.q[0] + 0.03;
    lens(acc, sh, ff, { q: [-qi, qi], f: [b.f - b.h, b.f + b.h], e: 8, lift: 0.004, fan: true }, 1, null, 0x0e0f11, CLS.TRIM, 14);
    lens(headAcc, sh, ff, { q: [-qi + 0.01, qi - 0.01], f: [b.f + b.h * 0.1, b.f + b.h * 0.55], e: 10, lift: 0.007, fan: true }, 1, () => 2, WHITE, 0, 12);
  }
  if (F.pocket && near) for (const side of [1, -1]) lens(acc, sh, ff, { ...F.pocket, lift: 0.004, fan: true }, side, null, GRILLE, CLS.TRIM, 10);
  if (F.splitter && near) lens(acc, sh, ff, { ...F.splitter, lift: 0.004, fan: true }, 1, null, 0x1d1f22, CLS.TRIM, 12);
  if (F.fog && near && F.pocket) {
    // Slim LED fog lamps in the pockets.
    for (const side of [1, -1]) lens(headAcc, sh, ff, { ...F.fog, lift: 0.007, fan: true }, side, () => (side < 0 ? 0 : 1), WHITE, 0, 8);
  } else if (F.fog && near) {
    for (const side of [1, -1]) {
      const fo = { ...F.fog, lift: 0.005 };
      bezel(acc, sh, ff, fo, side, 0.25, GRILLE, CLS.TRIM, 12);
      lens(headAcc, sh, ff, { ...fo, lift: 0.007 }, side, () => (side < 0 ? 0 : 1), WHITE, 0, 12);
    }
  }
  if (F.plateF != null) plateQuad(headAcc, sh, ff, F.plateF, S.range ? 0.26 : 0.24, S.range ? 0.06 : 0.058);
  if (F.tail) {
    const fr = faceFrame(sh, false);
    const t = F.tail;
    const redCell = (c) => (c[2] > 0 ? 3 : 0);
    for (const side of [1, -1]) {
      if (near) bezel(acc, sh, fr, t, side, 0.06, 0x18090a, CLS.CHROME, NB);
      if (near && t.units) {
        tailUnits(tailAcc, sh, fr, t, side, N);
        continue;
      }
      // Cells: 0 red (left), 3 red (right), 1 reverse, 2 indicator.
      lens(tailAcc, sh, fr, near ? t : { ...t, bulge: 0 }, side, (c) => {
        const az = Math.abs(c[2]);
        if (az < t.rev * hw + 0.02 * hw && az > t.rev * hw - 0.1 * hw) return 1;
        if (az > 0.95 * hw) return 2;
        return c[2] > 0 ? 3 : 0;
      }, WHITE, 0, N);
    }
    if (t.bar) {
      const fy = t.f[0] + (t.f[1] - t.f[0]) * 0.55;
      // With lamp units the bar is a thin light guide joining the inner strips.
      const bh = near && t.units ? (t.units === 'bar' ? 0.016 : 0.012) : 0.022;
      lens(tailAcc, sh, fr, { q: [-t.q[0] - 0.02, t.q[0] + 0.02], f: [fy - bh, fy + bh], e: 8, lift: 0.006 }, 1, redCell, WHITE, 0, near ? 16 : 8);
    }
    plateQuad(tailAcc, sh, fr, F.plateR, 0.24, 0.058);
    // Dark diffuser under the bumper.
    if (near) lens(acc, sh, fr, { q: [-0.62, 0.62], f: [0.06, 0.22], e: 6, lift: 0.004 }, 1, null, TRIM, CLS.TRIM, NB);
  }
}

// Visual upgrade: modern tail lamp units at near LOD. A smoked red housing
// (cell 4, never lit) with lit parts inside it. Cells: 0 / 3 red (by
// side), 1 reverse, 2 indicator. Variants (t.units):
//   true     two horizontal light-guide strips (0.24.0, the sedan),
//   'ring'   a C-shaped guide open toward the car's center,
//   'bar'    one strip at the light bar's height (joins the trunk bar),
//   'blocks' stacked blocks up a tall corner lamp (trucks, vans) with a
//            light guide down the outer edge.
const redCellT = (c) => (c[2] > 0 ? 3 : 0);
function tailUnits(tailAcc, sh, fr, t, side, N) {
  lens(tailAcc, sh, fr, t, side, () => 4, WHITE, 0, N);
  const qr = t.q[1] - t.q[0], fr2 = t.f[1] - t.f[0];
  const top = t.lift + (t.bulge || 0) + 0.003;
  const Q = (a) => t.q[0] + qr * a, F = (a) => t.f[0] + fr2 * a;
  const u = t.units;
  if (u === 'ring') {
    // A lit ring, then a smoked core on top of it that runs out past the
    // ring's inner end: a C open toward the center.
    const rq = 0.028 / sh.hw, rf = 0.028 / Math.max(0.1, fr.yt - fr.yb);
    const q0 = Q(0.2), q1 = Q(0.93), f0 = F(0.14), f1 = F(0.88);
    lens(tailAcc, sh, fr, { q: [q0, q1], f: [f0, f1], e: 4, slant: t.slant, taper: (t.taper || 0) * 0.6, lift: top }, side, redCellT, WHITE, 0, 16);
    lens(tailAcc, sh, fr, { q: [Q(0.12), q1 - rq], f: [f0 + rf, f1 - rf], e: 5, slant: t.slant, taper: (t.taper || 0) * 0.6, lift: top + 0.002 }, side, () => 4, WHITE, 0, 12);
    // Reverse block inside the C, indicator at the inner end.
    lens(tailAcc, sh, fr, { q: [Q(0.38), Q(0.72)], f: [F(0.4), F(0.62)], e: 6, lift: top + 0.004 }, side, () => 1, WHITE, 0, 8);
    lens(tailAcc, sh, fr, { q: [Q(0.03), Q(0.15)], f: [F(0.22), F(0.78)], e: 5, lift: top }, side, () => 2, WHITE, 0, 8);
    return;
  }
  if (u === 'bar') {
    // One bright strip at the trunk bar's height (fascia: 0.55), a lower
    // outline strip, reverse and indicator blocks under it.
    const fy = F(0.55), h = 0.016 / Math.max(0.1, fr.yt - fr.yb);
    lens(tailAcc, sh, fr, { q: [t.q[0] - 0.02, Q(0.95)], f: [fy - h, fy + h], e: 8, slant: t.slant, lift: top }, side, redCellT, WHITE, 0, 12);
    lens(tailAcc, sh, fr, { q: [Q(0.5), Q(0.92)], f: [F(0.74), F(0.86)], e: 8, slant: t.slant, lift: top }, side, redCellT, WHITE, 0, 8);
    lens(tailAcc, sh, fr, { q: [Q(0.06), Q(0.3)], f: [F(0.14), F(0.4)], e: 6, lift: top }, side, () => 1, WHITE, 0, 8);
    lens(tailAcc, sh, fr, { q: [Q(0.6), Q(0.92)], f: [F(0.14), F(0.34)], e: 6, lift: top }, side, () => 2, WHITE, 0, 8);
    return;
  }
  if (u === 'blocks') {
    lens(tailAcc, sh, fr, { q: [Q(0.74), Q(0.93)], f: [F(0.05), F(0.95)], e: 8, lift: top }, side, redCellT, WHITE, 0, 10);
    for (const [a, b, cell] of BLOCKS) {
      lens(tailAcc, sh, fr, { q: [Q(0.1), Q(0.64)], f: [F(a), F(b)], e: 6, lift: top }, side, cell, WHITE, 0, 8);
    }
    return;
  }
  // true: two light-guide strips, a clear reverse block at the inner end
  // and an amber indicator at the outer end.
  const qs = Q(0.24), qe = t.q[1] - qr * 0.13;
  for (const [a, b] of [[0.2, 0.36], [0.56, 0.72]]) {
    lens(tailAcc, sh, fr, { q: [qs, qe], f: [F(a), F(b)], e: 8, slant: t.slant, lift: top }, side, redCellT, WHITE, 0, 12);
  }
  lens(tailAcc, sh, fr, { q: [Q(0.04), Q(0.19)], f: [F(0.18), F(0.78)], e: 5, lift: top }, side, () => 1, WHITE, 0, 10);
  lens(tailAcc, sh, fr, { q: [t.q[1] - qr * 0.1, t.q[1] - qr * 0.03], f: [F(0.18), F(0.78)], e: 5, lift: top }, side, () => 2, WHITE, 0, 10);
}
// Stacked blocks of the 'blocks' tail: red top, clear reverse, amber.
const BLOCKS = [[0.6, 0.94, redCellT], [0.36, 0.54, () => 1], [0.06, 0.3, () => 2]];

// Fender lips: a rolled edge around each wheel arch, so the fenders read
// as pressed panels that hug the tires.
function archLips(acc, sh, N = 10) {
  const col = lin(WHITE);
  const res = { col, cls: CLS.PAINT };
  for (const wx of sh.wheels) {
    for (const s of [1, -1]) {
      const P = [];
      for (let k = 0; k <= N; k++) {
        const a = (k / N) * Math.PI;
        const ca = Math.cos(a), sa = Math.sin(a);
        const row = [];
        for (const [dr, dz] of sh.car ? [[-0.008, -0.025], [0.012, 0.008], [0.04, 0.0]] : [[-0.01, -0.03], [0.02, 0.016], [0.065, 0.001]]) {
          const r = sh.R + dr;
          const x = wx + ca * r, y = sh.wr + sa * r;
          let w = halfWidthAt(sh, x, Math.min(y, sh.yc(x) - 0.01));
          if (w < 0) w = sh.planW(x) * 0.99;
          row.push([x, y, s * (w + dz)]);
        }
        P.push(row);
      }
      emitOut(acc, P, () => res, (c) => [c[0] - wx, c[1] - sh.wr, s * 2], { crease: 0.2 });
    }
  }
}

// ---- cabin -------------------------------------------------------------------------
// Front seat station: a little behind the roof's front edge; on the fleet
// bodies 0.95 to 1.35 m behind the windshield base (long roofs).
function seatX(sh, gs) {
  const x = Math.min(gs.xR1 - (gs.xR1 - gs.xR0) * 0.45, gs.xA - 0.95);
  return sh.S.fleet ? Math.max(x, gs.xA - 1.35) : x;
}
// Seats, dashboard, steering wheel and a headliner: seen dimly through the
// tinted glass. The lower shell's top inside the greenhouse is the floor.
function cabin(acc, sh, gs, spec) {
  const g = gs.g;
  const xA = gs.xA, xC = gs.xC;
  const len = xA - xC;
  if (len < 0.6) return;
  const xm = (xA + xC) / 2;
  const belt = gs.baseY(xm);
  const zw = gs.baseW(xm) - 0.06;
  // Dashboard under the windshield with a dark top.
  // It stands wholly behind the raked glass and inside the A pillars (it
  // was as wide as the mid cabin with its front at the glass base, so a
  // black plank stuck out through the cowl and the pillars, 0.13.7).
  const dx = Math.min(0.42, len * 0.25);
  const xg = ghFaceX(gs, gs.baseY(xA) + 0.14 + (sh.S.dashBack || 0), true);
  const xf = Math.min(xA - 0.02, xg - 0.03);
  const zd = Math.min(zw, gs.baseW(xf) - 0.1 - gs.g.tumble * 0.14);
  box(acc, DASH, CLS.CABIN, dx, 0.16, zd * 2, xf - dx * 0.5, gs.baseY(xf - dx * 0.5) + 0.02, 0, 0, 0, 0.12);
  // Front seats sit a little behind the roof's front edge; a rear bench
  // under the rear glass when the cabin is long enough.
  const fx = seatX(sh, gs);
  // Seat backs and headrests fit under the roof line (chopped roofs).
  const open = !!sh.S.open;
  const room = (x) => (open ? 0.6 : Math.max(0.2, gs.roof(x) - belt - 0.08));
  const floorY = open ? sh.S.floor * sh.H : 0;
  const seat = open ? (x, z, w) => {
    // A bucket seat on the tub floor: cushion, a back raked rearward, a
    // headrest, all in light leather.
    // Design pass: the back and headrest are padded (rounded), not boxes:
    // they are what shows over the doors of the open car.
    box(acc, sh.S.seat ?? SEAT_OPEN, CLS.CABIN, 0.46, 0.14, w, x + 0.24, floorY + 0.2, z);
    // One tall padded back with its headrest worked in (a separate round
    // headrest over a light back read as a passenger's head).
    const bh = belt + 0.22 - floorY;
    acc.geo(new THREE.CapsuleGeometry(0.5, 0.6, 2, 6), sh.S.seat ?? SEAT_OPEN, CLS.CABIN, place(x - 0.02, floorY + 0.06 + bh * 0.5, z, 0, 0, 0.14, 0.19, bh / 1.6, w * 0.92));
  } : (x, z, w) => {
    const k = Math.min(1, room(x) / 0.62);
    const yb = belt - 0.12;
    box(acc, sh.S.seat ?? SEAT, CLS.CABIN, 0.13, 0.5 * k, w, x, yb + 0.25 * k, z, 0, 0, 0.2);
    box(acc, sh.S.seat ?? SEAT, CLS.CABIN, 0.1, 0.16 * k, Math.min(w, 0.26) * 0.95, x - 0.07, yb + 0.58 * k, z, 0, 0, 0.12);
  };
  const two = len > 2.0 && (g.rear || open) && !sh.S.cargo;
  if (spec.body !== 'truck') {
    for (const s of [1, -1]) seat(fx, s * zw * 0.47, Math.min(0.5, zw * 0.8));
  } else {
    for (const s of [1, -1]) seat(fx, s * zw * 0.5, 0.5);
  }
  if (sh.S.cargo) {
    // Bulkhead behind the front seats; the load space stays dark.
    const bx = fx - 0.3, top = gs.roof(bx) - 0.06;
    const lean = g.tumble * (top - belt);
    box(acc, DASH, CLS.CABIN, 0.05, top - belt + 0.12, (zw - lean) * 2, bx, (top + belt) / 2 - 0.06, 0);
  }
  if (two && open) {
    const rx = Math.max(xC + 0.4, fx - 0.85);
    for (const s of [1, -1]) seat(rx, s * zw * 0.45, Math.min(0.46, zw * 0.75));
  } else if (two) {
    const rx = Math.max(xC + 0.35, fx - 0.85);
    const k = Math.min(1, room(rx) / 0.56);
    box(acc, SEAT, CLS.CABIN, 0.14, 0.42 * k, zw * 1.8, rx, belt - 0.12 + 0.21 * k, 0, 0, 0, 0.26);
    for (const s of [1, -1]) box(acc, SEAT, CLS.CABIN, 0.1, 0.14 * k, 0.24, rx - 0.08, belt - 0.12 + 0.48 * k, s * zw * 0.5, 0, 0, 0.2);
  }
  // Steering wheel (driver on the left: -z) on a short column.
  const sx = xf - dx - 0.1;
  const sy = gs.baseY(sx) + 0.08;
  const sz = -zw * 0.47;
  // Ring axis along x, tilted so the rim leans back toward the driver.
  M.makeRotationY(Math.PI / 2).premultiply(new THREE.Matrix4().makeRotationZ(-0.45)).setPosition(sx, sy, sz);
  acc.geo(new THREE.TorusGeometry(0.17, 0.02, 4, 10), 0x121314, CLS.CABIN, M);
  box(acc, 0x121314, CLS.CABIN, 0.24, 0.05, 0.05, sx + 0.1, sy - 0.03, sz, 0, 0, 0.5);
}

// Inside of the roof and pillars (the outer shell is one-sided): the
// greenhouse grid again, faces turned inward and pulled in a little,
// without the glass.
function headliner(acc, G, isGlass, GJ) {
  const P = G.map((ring) => ring.map((p) => [p[0], p[1] - 0.012, p[2] * 0.985]));
  const res = { col: lin(HEADLINER), cls: CLS.CABIN };
  emitGrid(acc, P, (i, r, c) => {
    const jj = bandOf(r, GJ);
    if (isGlass(c[0], jj)) return null;
    return res;
  }, { flip: true, crease: 0.4 });
}

// ---- contact shadow ---------------------------------------------------------------
// Soft rings under the car (D 2026-12-20: the old rings, a near-square
// superellipse at 0.56 to 0.8 out to the body's edge and gone 0.32 m
// past it, read as a dark rectangle round every car). Now: darkest in
// the core between the wheels and under the sills, already faint at the
// body's edge, then a long thin tail to nothing half a meter past it;
// the corners round off ring by ring (exponent 4 under the car to 2.6 at
// the tail), so the footprint follows the car's plan, not its bounding
// box. Same rings and triangles as before, so it costs nothing more. A
// darker patch stays under each tire. Drawn by the glass material (class
// SHADOW, u = opacity), pressed onto the ground there.
// Each ring: [length scale, width scale, pad (m past the body), opacity, exponent].
export const CONTACT_RINGS = [
  [0.7, 0.75, 0, 0.88, 4],
  [0.97, 1.0, 0.04, 0.86, 4],
  [1.0, 1.0, 0.28, 0.6, 3.2],
  [1.0, 1.0, 0.85, 0, 2.6],
];
export const CONTACT_CORE = 0.88;
function contactShadow(acc, sh, spec, near, trim = 0) {
  const hl = spec.length / 2 + 0.02, hw = spec.width / 2 + 0.01;
  const N = near ? (sh.S.fleet ? (trim >= 3 ? 12 : 16) : 20) : 12;
  const rings = CONTACT_RINGS;
  const col = lin(0);
  const P = [];
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * Math.PI * 2;
    const c0 = Math.cos(a), s0 = Math.sin(a);
    const row = [];
    for (let r = 0; r < rings.length; r++) {
      const [sx, sz, pad, op, e] = rings[r];
      row.push([spow(c0, 2 / e) * (hl * sx + pad), spow(s0, 2 / e) * (hw * sz + pad), op]);
    }
    P.push(row);
  }
  const ids = [];
  for (let k = 0; k <= N; k++) ids.push(P[k].map(([x, z, a]) => acc.vert(x, 0.02, z, 0, 1, 0, col, CLS.SHADOW, a, 0)));
  const c = acc.vert(0, 0.02, 0, 0, 1, 0, col, CLS.SHADOW, CONTACT_CORE, 0);
  for (let k = 0; k < N; k++) {
    acc.tri(c, ids[k + 1][0], ids[k][0]);
    for (let r = 0; r < rings.length - 1; r++) {
      acc.tri(ids[k][r], ids[k + 1][r], ids[k + 1][r + 1]);
      acc.tri(ids[k][r], ids[k + 1][r + 1], ids[k][r + 1]);
    }
  }
  // Tire contact patches.
  if (!near) return;
  const { wr, tw, ax, az } = wheelLayout(spec);
  for (const wx of [ax, -ax]) {
    for (const s of [1, -1]) {
      const z = s * az, lx = wr * 0.9, lz = tw * 0.5 + 0.1;
      const m = acc.vert(wx, 0.02, z, 0, 1, 0, col, CLS.SHADOW, 0.7, 0);
      const o = [];
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        o.push(acc.vert(wx + Math.cos(a) * lx, 0.02, z + Math.sin(a) * lz, 0, 1, 0, col, CLS.SHADOW, 0, 0));
      }
      for (let k = 0; k < 6; k++) acc.tri(m, o[(k + 1) % 6], o[k]);
    }
  }
}

// The contact shadow's clearance channel (0.13.7): one relative morph
// target that lifts every SHADOW vertex 1 m. vehiclemesh.js sets its
// influence to the car's height over the surface under it (0 on the road,
// a ramp deck or a bridge); the glass shader reads the lift back, keeps
// the shadow on that surface, and shrinks and fades it from 0.3 m to
// 1.5 m. Every glass geometry carries the target, so the glass keeps one
// shader program.
export const SHADOW_FULL_M = 0.3, SHADOW_GONE_M = 1.5;
function shadowLift(g) {
  const K = g.attributes.aCls, n = K.count;
  const d = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) if (K.getX(i) === CLS.SHADOW) d[i * 3 + 1] = 1;
  g.morphAttributes.position = [new THREE.Float32BufferAttribute(d, 3)];
  g.morphTargetsRelative = true;
  return g;
}

// Join the head and tail lamp builders into one lamp geometry: the front
// half of the atlas and strip for the head lamps, the rear half for the
// tail (u halved / offset), and two relative morph targets that push the
// head lamps back and the tail lamps forward with front / rear crumple.
function joinLamps(head, tail) {
  const acc = new Acc();
  const add = (src, off) => {
    const base = acc.count;
    for (let i = 0; i < src.count; i++) {
      acc.vert(src.p[i * 3], src.p[i * 3 + 1], src.p[i * 3 + 2], src.n[i * 3], src.n[i * 3 + 1], src.n[i * 3 + 2],
        [src.c[i * 3], src.c[i * 3 + 1], src.c[i * 3 + 2]], src.k[i], off + src.uv[i * 2] * 0.5, src.uv[i * 2 + 1]);
    }
    for (const j of src.i) acc.i.push(base + j);
    return acc.count - base;
  };
  const nh = head ? add(head, 0) : 0;
  const nt = tail ? add(tail, 0.5) : 0;
  if (!acc.count) return null;
  const g = acc.build();
  const n = acc.count;
  const dF = new Float32Array(n * 3), dR = new Float32Array(n * 3);
  // Only lamps in their own end of the car follow its crumple (a roof
  // sign or a sign word on the far end stays put).
  for (let i = 0; i < nh; i++) if (acc.p[i * 3] > 0) dF[i * 3] = -0.9;
  for (let i = nh; i < nh + nt; i++) if (acc.p[i * 3] < 0) dR[i * 3] = 0.9;
  g.morphAttributes.position = [new THREE.Float32BufferAttribute(dF, 3), new THREE.Float32BufferAttribute(dR, 3)];
  g.morphTargetsRelative = true;
  return g;
}

// ---- the near car's own normals ------------------------------------------------
// The lower shell of a near car shades as the curved surface its rings
// stand for: each vertex gets the normal of that surface (its slope along
// the car from the uncut rings 1 cm either side, its slope round the
// section from the circle through the neighbors), not the average of the
// faces round it, so the hood, the deck and the doors shade smooth however
// far apart their stations are, and a wheel arch is a hole in a smooth
// fender. Returns NV[i][r] for emitGrid (null where the ring is a real
// fold: the walls of a bed or an open cockpit).
const sm01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
// 1 on a wheel arch's flared lip, 0 clear of it (archFlare's reach).
function archNear(sh, x, y) {
  let g = 0;
  for (const wx of sh.wheels) {
    const dx = Math.abs(x - wx);
    const d = (y > sh.wr ? Math.hypot(dx, y - sh.wr) : dx) - sh.R;
    g = Math.max(g, 1 - sm01(Math.max(0, d) / (ARCH_FLARE * 1.2)));
  }
  return g;
}
function loftNormals(sh, xs, P, J, LO = null) {
  const e = 0.01;
  const nS = sh.carSide.length;
  const crease = new Set(sh.carCrease || []);
  const cLo = sh.carCrease && sh.carCrease.length > 1 ? sh.carCrease[0] : -1;
  const cHi = sh.carCrease && sh.carCrease.length > 1 ? sh.carCrease[sh.carCrease.length - 1] : -1;
  const barrel = cLo >= 0 && cHi === cLo + 1 ? sh.barrel : 0;
  const lean3 = (half, x) => half.map(([z, y]) => {
    const d = sh.S.lean ? sh.lean(x, y) : 0;
    return [x + (x > sh.mid ? -d : d), y, z];
  });
  const raw = (x) => lean3(lowerHalf(sh, Math.max(sh.x0 + 1e-4, Math.min(sh.x1 - 1e-4, x)), LOD_NEAR, 0, true), x);
  const nearBed = (x) => sh.bed && (sh.inBed(x - 0.03) || sh.inBed(x + 0.03) || sh.inBed(x));
  const NV = [];
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const A = raw(x - e), B = raw(x + e), C = raw(x);
    const bed = nearBed(x);
    const N = [];
    for (let j = 0; j < J; j++) {
      if (bed && j >= nS - 1) { N.push(null); continue; }
      const p = C[j];
      const a = j > 0 ? C[j - 1] : null;
      const b = j < J - 1 ? C[j + 1] : [C[j - 1][0], C[j - 1][1], -C[j - 1][2]];
      let sx = 0, sy = 0, sz = 0;
      for (const [u, v] of [[a, p], [p, b]]) {
        if (!u) continue;
        const dx = v[0] - u[0], dy = v[1] - u[1], dz = v[2] - u[2];
        const l2 = dx * dx + dy * dy + dz * dz;
        if (l2 < 1e-10) continue;
        sx += dx / l2; sy += dy / l2; sz += dz / l2;
      }
      const tx = B[j][0] - A[j][0], ty = B[j][1] - A[j][1], tz = B[j][2] - A[j][2];
      const nx = ty * sz - tz * sy, ny = tz * sx - tx * sz, nz = tx * sy - ty * sx;
      const l = Math.hypot(nx, ny, nz);
      N.push(l > 1e-9 ? [nx / l, ny / l, nz / l] : null);
    }
    // Crease points (rocker crease, character line): one normal for the
    // face under them (from the point below) and one for the face over
    // them (from the point above), so the line shades as a sharp edge.
    const one = (j, u, v) => {
      const dx = v[0] - u[0], dy = v[1] - u[1], dz = v[2] - u[2];
      const tx = B[j][0] - A[j][0], ty = B[j][1] - A[j][1], tz = B[j][2] - A[j][2];
      const nx = ty * dz - tz * dy, ny = tz * dx - tx * dz, nz = tx * dy - ty * dx;
      const l = Math.hypot(nx, ny, nz);
      return l > 1e-9 ? [nx / l, ny / l, nz / l] : null;
    };
    const rowLo = LO ? new Array(2 * J - 1).fill(null) : null;
    // Points standing on an arch's edge take the surface's normal there.
    const row = new Array(2 * J - 1);
    for (let j = 0; j < J; j++) {
      let n = N[j];
      const y = P[i][j][1];
      if (j < nS - 1 && y > C[j][1] + 1e-6) {
        n = N[nS - 1];
        for (let k = j + 1; k < nS; k++) {
          if (y <= C[k][1]) {
            const u = (y - C[k - 1][1]) / Math.max(1e-6, C[k][1] - C[k - 1][1]);
            const p0 = N[k - 1], p1 = N[k];
            if (p0 && p1) {
              const mx = p0[0] + (p1[0] - p0[0]) * u, my = p0[1] + (p1[1] - p0[1]) * u, mz = p0[2] + (p1[2] - p0[2]) * u;
              const l = Math.hypot(mx, my, mz) || 1;
              n = [mx / l, my / l, mz / l];
            } else n = p0 || p1;
            break;
          }
        }
      }
      row[j] = n;
      row[2 * (J - 1) - j] = n ? [n[0], n[1], -n[2]] : null;
      if (LO && crease.has(j) && n && y <= C[j][1] + 1e-6 && Math.abs(P[i][j][2] - C[j][2]) < 0.004) {
        const below = one(j, C[j - 1], C[j]), above = one(j, C[j], C[j + 1]);
        // The line fades out round the nose and tail corners (it wrapped
        // them as a hard fold); the rocker crease over the arch lips.
        // (The character line too, round an arch it cannot clear.)
        const fade = Math.min(sm01((Math.min(x - sh.x0, sh.x1 - x) - 0.12) / 0.26), j === cLo || sh.charDive(x) ? 1 - archNear(sh, x, C[j][1]) : 1);
        if (below && above && fade > 0.01) {
          if (fade < 0.999) {
            for (const v of [below, above]) {
              const mx = n[0] + (v[0] - n[0]) * fade, my = n[1] + (v[1] - n[1]) * fade, mz = n[2] + (v[2] - n[2]) * fade;
              const ml = Math.hypot(mx, my, mz) || 1;
              v[0] = mx / ml; v[1] = my / ml; v[2] = mz / ml;
            }
          }
          // The barrel: the door's own band (from the rocker crease up to
          // the character line) bows out, in the normals only.
          if (barrel) {
            const sec = (n, s) => {
              const q = n === above ? C[j + 1] : C[j - 1];
              let dx = q[0] - C[j][0], dy = q[1] - C[j][1], dz = q[2] - C[j][2];
              const l = Math.hypot(dx, dy, dz) || 1;
              dx /= l; dy /= l; dz /= l;
              // (q - p) points along the section away from p: up for the
              // band over the point, down for the band under it.
              const c = Math.cos(barrel), sn = Math.sin(barrel) * s;
              const mx = n[0] * c + dx * sn, my = n[1] * c + dy * sn, mz = n[2] * c + dz * sn;
              const ml = Math.hypot(mx, my, mz) || 1;
              n[0] = mx / ml; n[1] = my / ml; n[2] = mz / ml;
            };
            // The band over the rocker crease turns down (toward the
            // band's far end, up the door: minus), the band under the
            // character line turns up (toward the far end, down: minus).
            if (j === cLo) sec(above, -1);
            if (j === cHi) sec(below, -1);
          }
          rowLo[j] = below;
          row[j] = above;
          const m = 2 * (J - 1) - j;
          rowLo[m] = [above[0], above[1], -above[2]];
          row[m] = [below[0], below[1], -below[2]];
        }
      }
    }
    NV.push(row);
    if (LO) LO.push(rowLo);
  }
  return NV;
}

// ---- main builder ------------------------------------------------------------
// buildCar(spec, near, lite, trim):
//   near (default): { body, glass, lamps } of the near model (trim: the
//   fleet's lighter lamp, bezel and shadow rings from 3 up, near only);
//   lite (mid distance): { body (opaque glass), glass (contact shadow
//   only), lamps (light) };
//   near = false (far): { body } with baked lamp blocks and tires.
// The hero level (buildCar's `hero`): the near model of the car the player
// drives, on Normal and High, at about three times the traffic model's
// stations, side sections and arch segments (the chase camera looks at it
// all game; owner 2026-12-10: "a long way from being game-level").
let HERO = 0;
export function buildCar(spec, near = true, lite = false, trim = 0, hero = false) {
  const lod = !near ? LOD_FAR : lite ? LOD_MID : LOD_NEAR;
  HERO = hero && lod === LOD_NEAR ? 1 : 0;
  let a;
  try {
    a = buildAccs(spec, lod, lod === LOD_NEAR && !HERO ? trim : 0);
  } finally {
    HERO = 0;
  }
  const res = { body: a.acc.build(), shape: a.sh, gh: a.gs };
  if (lod !== LOD_FAR) {
    res.glass = shadowLift(a.glassAcc.build());
    res.lamps = joinLamps(a.headAcc.count ? a.headAcc : null, a.tailAcc.count ? a.tailAcc : null);
  }
  return res;
}

// Roof color of a livery (the police car's white roof), else null (paint).
function roofColor(S) {
  return S.livery === 'police' || S.bus === 'school' ? 0xf2f2f0 : null;
}
// Livery of a lower-body face of a fleet body: x along the car, jj the
// section band (bands under nSide are the side), y its height, n its
// normal. Returns pick(...) or null for plain paint.
function liveryOf(S, L, x, jj, nSide, y, n, pick) {
  const side = Math.abs(n[2]) > 0.3;
  if (S.livery === 'police' && side && jj >= 1 && jj < nSide) {
    // White front and rear doors, from the sill to the shoulder.
    if (x > S.seams[2] * L - 0.03 && x < S.seams[0] * L + 0.03) return pick(0xf2f2f0, CLS.LIVERY);
  }
  if (S.bus === 'city') {
    // A teal band along the lower sides, the skirt dark.
    if (side && jj === 1) return pick(0x1d2226, CLS.TRIM);
    if (side && y > 0.55 && y < 0.95 && jj < nSide) return pick(0x12868a, CLS.LIVERY);
  }
  return null;
}

// The builders' accumulators for one level: body, glass (with the contact
// shadow), head and tail lamps (none on the far level).
function buildAccs(spec, lod, trim = 0) {
  const sh = shape(spec);
  const S = sh.S;
  const L = sh.L, hw = sh.hw;
  const acc = new Acc();
  const glassAcc = lod !== LOD_FAR ? new Acc() : null;
  const headAcc = lod !== LOD_FAR ? new Acc() : null;
  const tailAcc = lod !== LOD_FAR ? new Acc() : null;
  const id = spec.id;
  const paint = lin(WHITE);
  const nearM = lod === LOD_NEAR;

  // Contact shadow first, so the glass draws over it.
  if (glassAcc) contactShadow(glassAcc, sh, spec, nearM, trim);

  const gs = ghShape(sh);
  // Lower shell.
  const cuts = nearM && S.belt ? new Map() : null;
  const xs = lowerStations(sh, lod, cuts);
  if (nearM && sh.car) sh.stations = xs;
  const P = xs.map((x) => mirror(lowerHalf(sh, x, lod, cuts ? cuts.get(Math.round(x * 1e4)) || 0 : 0), x));
  if (S.lean) {
    for (const ring of P) {
      for (const p of ring) {
        const d = sh.lean(p[0], p[1]);
        p[0] += p[0] > sh.mid ? -d : d;
      }
    }
  }
  const J = (P[0].length + 1) / 2;
  const NL = nearM && sh.car ? [] : null;
  const NV = nearM && sh.car ? loftNormals(sh, xs, P, J, NL) : null;
  const nSide = sideOf(sh, lod).length - 1; // bands 0..nSide-1 are the side
  const seamAt = (x) => {
    if (sh.car) return false; // (strips, seamStrips)
    for (const s of S.seams || []) if (x > s * L && x < s * L + 0.012) return true;
    return false;
  };
  const hoodSeam = (x) => !sh.car && (S.hood != null && x > S.hood * L && x < S.hood * L + 0.012) || (S.boot != null && x < S.boot * L && x > S.boot * L - 0.012);
  const bedGap = (x) => sh.bed && ((x > sh.bed[0] - 0.007 && x < sh.bed[0] + 0.001) || (x > sh.bed[1] - 0.001 && x < sh.bed[1] + (S.open ? 0.007 : 0.023)));
  // A pickup's bed is a separate box: the 2 cm gap between it and the cab
  // reads dark down the whole side.
  const cabGap = (x) => sh.bed && !S.open && x > sh.bed[1] + 0.001 && x < sh.bed[1] + 0.021;
  const out = { col: paint, cls: CLS.PAINT };
  const pick = (col, cls) => {
    out.col = lin(col);
    out.cls = cls;
    return out;
  };
  // S.bumper: 'chrome' or 'dark' bars round the nose and the tail (trucks,
  // vans): the section's second band (the lowest at the one-draw level),
  // from the end back to just short of the wheel arch.
  const bumperHex = S.bumper === 'chrome' ? CHROME : S.bumper === 'dark' ? 0x2a2c30 : null;
  const bumperCls = S.bumper === 'chrome' ? CLS.CHROME : CLS.TRIM;
  const endF = Math.min(0.42, sh.x1 - (sh.wheels.length ? sh.wheels[0] + sh.R : sh.mid) - 0.06);
  const endR = Math.min(0.42, (sh.wheels.length > 1 ? sh.wheels[sh.wheels.length - 1] - sh.R : sh.mid) - sh.x0 - 0.06);
  const atEnd = (x) => x > sh.x1 - endF || (!S.range && x < sh.x0 + endR);
  const front = (n, x) => n[0] > 0.55 && x > sh.mid;
  const rear = (n, x) => n[0] < -0.55 && x < sh.mid;
  const inCabin = (x, az) => x > gs.xC + 0.02 && x < gs.xA - 0.02 && az < gs.baseW(x) - 0.015;
  emitGrid(acc, P, (i, r, c, n) => {
    const jj = bandOf(r, J);
    const x = c[0], az = Math.abs(c[2]);
    out.col = paint;
    out.cls = CLS.PAINT;
    if (lod === LOD_FAR) {
      if (jj === 0 && Math.abs(n[1]) < 0.7 && c[1] < sh.bottom(x) + 0.08) return pick(TRIM, CLS.TRIM);
      if (front(n, x) && jj === 1 && az < hw * 0.55) return pick(GRILLE, CLS.TRIM);
      if (front(n, x) && jj === 2 && az > hw * 0.45) return pick(0xdfe6ee, CLS.GLOW);
      if (rear(n, x) && jj === 2 && az > hw * 0.4) return pick(0xc01414, CLS.GLOW);
      return out;
    }
    if (lod === LOD_MID) {
      if (jj === 0) return bumperHex != null && atEnd(x) ? pick(bumperHex, bumperCls) : pick(TRIM, CLS.TRIM);
      // The bed reads open: its dipped floor in the liner color (it was
      // a paint deck, a pickup at range looked like a hatchback).
      if (sh.inBed(x) && jj >= nSide + 1) return S.open ? pick(OPEN_TUB, CLS.CABIN) : pick(LINER, CLS.TRIM);
      if (front(n, x) && jj <= 2 && az < hw * 0.5 && c[1] < sh.yc(x) - 0.05) return pick(GRILLE, CLS.TRIM);
      // (No skirt band here: the mid section's band 1 is a third of the
      // side, so the sports cars went black up to the door handles.)
      if (!S.fleet && id === 'police' && jj >= 1 && jj <= 2 && Math.abs(n[2]) > 0.3 && x > -0.205 * L && x < 0.205 * L) return pick(0xf4f4f2, CLS.LIVERY);
      if (S.fleet) return liveryOf(S, L, x, jj, 4, c[1], n, pick) || out;
      return out;
    }
    if (sh.inBed(x) || bedGap(x)) {
      if (jj >= nSide + 2) return S.open ? pick(OPEN_TUB, CLS.CABIN) : pick(LINER, CLS.TRIM);
      // A fleet pickup's rail caps: the top of each bed side in dark trim.
      if (jj === nSide + 1 && sh.car && !S.open && sh.inBed(x)) return pick(0x1d1f22, CLS.TRIM);
    }
    if (jj < nSide + 1 && (seamAt(x) || cabGap(x)) && c[1] > sh.bottom(x) + 0.02) return pick(SEAM, CLS.TRIM);
    if (jj >= nSide + 1 && hoodSeam(x)) return pick(SEAM, CLS.TRIM);
    // The floor of the cabin (the shell's top inside the greenhouse).
    if (S.belt && jj >= nSide + 1 && n[1] > 0.3 && inCabin(x, az)) return pick(FLOOR, CLS.CABIN);
    // Dark lower sill and bumper lip all round.
    if (jj === 0) return pick(TRIM, CLS.TRIM);
    // A truck's bumper bar: a bright or dark band round each end.
    if (bumperHex != null && jj === 1 && atEnd(x)) return pick(bumperHex, bumperCls);
    // The end walls of each wheel arch read as dark wheel-well liner.
    if (jj < nSide && Math.abs(n[0]) > 0.5 && c[1] < sh.wr + 0.12) {
      for (const wx of sh.wheels) if (Math.abs(Math.abs(x - wx) - sh.R) < 0.012) return pick(ARCH, CLS.TRIM);
    }
    if (S.skirt && jj === 1 && Math.abs(n[2]) > 0.3) return pick(TRIM, CLS.TRIM);
    if (S.fleet) return liveryOf(S, L, x, jj, nSide, c[1], n, pick) || out;
    if (id === 'police' && jj >= 2 && jj <= 5 && Math.abs(n[2]) > 0.3 && x > -0.205 * L && x < 0.205 * L) return pick(0xf4f4f2, CLS.LIVERY);
    if (id === 'taxi' && jj === 3 && Math.abs(n[2]) > 0.3 && x > -0.205 * L && x < 0.205 * L) return pick(0x161616, CLS.LIVERY);
    return out;
  }, { crease: lod === LOD_MID ? MID_CREASE : 0.62, normals: NV, normalsLo: NL, cull: !!NV, diag: !!NV });
  out.u = 0;
  out.v = 0;

  // Greenhouse.
  // An open car keeps only the windshield part of the greenhouse.
  const open = !!S.open;
  const gx = ghStations(sh, gs, lod).filter((x) => !open || x >= gs.xR1 - 1e-6);
  const G = gx.map((x) => mirror(ghHalf(sh, gs, x, lod), x));
  const GJ = (G[0].length + 1) / 2;
  const g = S.gh;
  const inSpan = (x, s) => s && x > s[0] * L && x < s[1] * L;
  const sideLo = nearM ? 1 : 0, sideHi = nearM ? 2 : 0, railB = nearM ? 3 : 1;
  const xFront = g.hdr ? gs.xH : gs.xR1;
  const isGlass = (x, jj) => {
    if (jj >= sideLo && jj <= sideHi) return !inPost(gs, x) && (inSpan(x, g.side) || inSpan(x, g.rearSide));
    if (jj > railB) return x > xFront + 0.005 || (x < gs.xR0 - 0.005 && g.rear);
    return false;
  };
  const tint = { col: lin(TINT), cls: CLS.GLASS };
  const roofHex = roofColor(S);
  emitGrid(acc, G, (i, r, c) => {
    const jj = bandOf(r, GJ);
    const x = c[0];
    out.col = paint;
    out.cls = CLS.PAINT;
    // Open car: no side walls; the edge band is the windshield frame.
    if (open && jj < railB) return null;
    if (open && jj === railB) return pick(TRIM, CLS.TRIM);
    // (A cargo van's load box has no window seal: paint down to the side.)
    if (nearM && jj === 0) return S.ghK && g.side && x < g.side[0] * L ? out : pick(S.chrome ? CHROME : TRIM, S.chrome ? CLS.CHROME : CLS.TRIM);
    if (isGlass(x, jj)) return glassAcc && nearM ? null : pick(GLASS, CLS.GLASS);
    if (jj >= sideLo && jj <= sideHi && inPost(gs, x)) return S.bus === 'school' ? out : pick(TRIM, CLS.TRIM);
    // A canvas soft top: the roof, and the quarters behind the side glass.
    if (g.softTop && (jj >= railB || (jj >= sideLo && x < g.side[0] * L))) return pick(0x1b1c1e, CLS.TRIM);
    if (roofHex != null && jj > railB && x > gs.xR0 - 0.02 && x < gs.xR1 + 0.02) return pick(roofHex, CLS.LIVERY);
    return out;
  }, { crease: lod === LOD_MID ? MID_CREASE : 0.62 });
  if (open) {
    // The frame and the glass seen from the cockpit (one-sided faces), and
    // the header across the top of the windshield.
    const frame = { col: lin(TRIM), cls: CLS.TRIM };
    emitGrid(acc, G, (i, r) => {
      const jj = bandOf(r, GJ);
      if (jj === railB) return frame;
      return !nearM && jj > railB ? pick(GLASS, CLS.GLASS) : null;
    }, { flip: true });
    if (nearM) emitGrid(glassAcc, G, (i, r) => (bandOf(r, GJ) > railB ? tint : null), { flip: true });
    let zt = 0, yt = 0;
    for (const p of G[0]) if (p[2] > zt) { zt = p[2]; yt = p[1]; }
    box(acc, TRIM, CLS.TRIM, 0.05, 0.045, zt * 2, gs.xR1 + 0.01, Math.max(yt, gs.roofY - 0.01), 0);
  }
  if (nearM) {
    emitGrid(glassAcc, G, (i, r, c) => (isGlass(c[0], bandOf(r, GJ)) ? tint : null));
    if (S.belt) {
      // The headliner uses the mid-distance greenhouse grid (it is only
      // seen dimly through the glass).
      const Gm = ghStations(sh, gs, LOD_MID).map((x) => mirror(ghHalf(sh, gs, x, LOD_MID), x));
      const GmJ = (Gm[0].length + 1) / 2;
      if (!open) headliner(acc, Gm, (x, jj) => (jj === 0 ? !inPost(gs, x) && (inSpan(x, g.side) || inSpan(x, g.rearSide)) : jj > 1 && (x > xFront + 0.005 || (x < gs.xR0 - 0.005 && g.rear))), GmJ);
      cabin(acc, sh, gs, spec);
    }
  }

  if (lod !== LOD_FAR) {
    archLiners(acc, sh, nearM ? (sh.car ? 10 : 8) : 4, nearM);
    // (Near cars: the arch is the body's own flared edge, see carSide.)
    if (nearM && !sh.car) archLips(acc, sh, S.fleet ? 8 : 10);
    underside(acc, sh, xs);
    fascia(acc, headAcc, tailAcc, sh, spec, lod, trim);
    details(acc, headAcc, tailAcc, sh, gs, spec, lod);
    if (nearM && S.rimSpec) specialtyTrim(acc, sh, ribbon, surfY, deckNormal, box);
  } else {
    farDetails(acc, sh, spec);
  }
  return { acc, glassAcc, headAcc, tailAcc, sh, gs, xs };
}

function details(acc, headAcc, tailAcc, sh, gs, spec, lod) {
  const S = sh.S;
  const L = sh.L;
  const id = spec.id;
  const near = lod === LOD_NEAR;
  // Brake calipers at the top of each disc, seen through the spokes. They
  // live in the body so they do not spin; at the top of the disc they
  // stay put when the front wheels steer.
  // (Not on the police car: its dark calipers never show behind its black
  // steel wheels, and its push bar and spotlight need the triangles.)
  if (near && id !== 'police') {
    const { wr, tw, ax, az } = wheelLayout(spec);
    const rimR = wr * RIM;
    const hex = id === 'ghostwake' ? 0x17e0cb : id === 'sports' ? 0xc81e28 : id === 'muscle' ? 0xd88a18 : id === 'police' ? 0x2a2c30 : id === 'sedan' ? 0x9a1c22 : 0x55585e;
    for (const wx of [ax, -ax]) {
      for (const s of [1, -1]) {
        const a = Math.PI * 0.62;
        const r = rimR * 0.68;
        box(acc, hex, CLS.TRIM, rimR * 0.42, rimR * 0.22, tw * 0.2, wx + Math.cos(a) * r, wr + Math.sin(a) * r, s * (az + tw * 0.08), 0, 0, a - Math.PI / 2);
      }
    }
  }
  // Mirrors at the base of the A pillar (trucks and buses: big mirrors on
  // arms, fleetParts).
  if (!S.range && !S.heavy) {
    const mx = gs.xA - 0.16;
    for (const s of [1, -1]) {
      const w = gs.baseW(mx) + 0.04;
      const y = gs.baseY(mx) + 0.1;
      if (near) {
        // Fleet: a full-size door mirror (taller on the trucks) on its foot.
        const tall = S.fleet && sh.H > 1.65, mk = S.fleet ? (tall ? 1.3 : 1.15) : 1;
        box(acc, TRIM, CLS.TRIM, 0.08, 0.04, 0.12, mx + 0.03, y - 0.03, (w + 0.02) * s);
        blob(acc, WHITE, CLS.PAINT, 0.15 * mk, (tall ? 0.19 : 0.1 * mk), 0.21 * mk, mx, y + (tall ? 0.03 : 0), (w + 0.11 * mk) * s, S.fleet ? 6 : 7);
        box(acc, CHROME, CLS.CHROME, 0.01, (tall ? 0.15 : 0.075 * mk), 0.16 * mk, mx - 0.075 * mk, y + (tall ? 0.03 : 0), (w + 0.115 * mk) * s);
      } else {
        // One box from inside the glass out, swept back a little (a box
        // standing clear of the coarse glass read as a brick floating off
        // the car).
        box(acc, WHITE, CLS.PAINT, 0.11, 0.085, 0.3, mx, y - 0.03, (w + 0.02) * s, 0, s * 0.22, 0);
      }
    }
  }
  if (!near) {
    // Mid distance: only what changes the outline.
    if (id === 'taxi' && !S.fleet) box(acc, 0xf2e8b0, CLS.GLOW, 0.5, 0.17, 0.26, -0.08 * L, gs.roofY + gs.crown + 0.12, 0);
    if (S.wing) {
      const x = sh.x0 + 0.2, y = sh.top(x) + 0.17;
      box(acc, TRIM, CLS.TRIM, 0.3, 0.035, sh.W * 0.92, x, y, 0, 0, 0, 0.12);
      for (const s of [1, -1]) box(acc, TRIM, CLS.TRIM, 0.08, 0.17, 0.03, x + 0.04, y - 0.085, s * sh.hw * 0.62);
    }
    if (S.pushBar) box(acc, TRIM, CLS.TRIM, 0.06, 0.62, 0.86, Math.max(sh.x1 + 0.1, sh.L / 2 + 0.09), 0.55, 0);
    if (S.open) {
      // Seat backs and headrests stand out of the open cockpit.
      const xm = (gs.xA + gs.xC) / 2, belt = gs.baseY(xm), zw = gs.baseW(xm) - 0.06, fl = S.floor * sh.H;
      const fx = seatX(sh, gs);
      for (const x of [fx, Math.max(gs.xC + 0.4, fx - 0.85)]) {
        for (const s of [1, -1]) {
          box(acc, SEAT_OPEN, CLS.CABIN, 0.14, belt + 0.12 - fl, 0.46, x, (belt + 0.12 + fl) / 2 + 0.04, s * zw * 0.46, 0, 0, 0.14);
          box(acc, SEAT_OPEN, CLS.CABIN, 0.11, 0.16, 0.24, x - 0.05, belt + 0.25, s * zw * 0.46);
        }
      }
    }
    if (S.fins) {
      for (const s of [1, -1]) {
        const x = sh.x0 + 0.45;
        acc.geo(new THREE.CylinderGeometry(0.02, 0.09, 0.5, 3, 1), WHITE, CLS.PAINT, place(x, sh.top(x) + 0.1, s * sh.planW(x) * 0.62, 0, Math.PI / 4, 1.15, 1, 1, 0.35));
      }
    }
    if (S.humps) box(acc, WHITE, CLS.PAINT, 0.8, 0.14, 0.9, gs.xC - 0.35, sh.top(gs.xC - 0.35) + 0.02, 0);
    if (S.rack) box(acc, TRIM, CLS.TRIM, gs.xR1 - gs.xR0 - 0.2, 0.06, gs.baseW(0) * 1.6, (gs.xR0 + gs.xR1) / 2, gs.roofY + gs.crown + 0.07, 0);
    if (S.spare) {
      const { wr, tw } = wheelLayout(spec);
      acc.geo(new THREE.CylinderGeometry(wr * 0.95, wr * 0.95, tw * 0.9, 8, 1), 0x161617, CLS.RUBBER, place(sh.x0 + sh.lean(sh.x0 + 0.05, 1.0) - tw * 0.5, sh.yc(sh.x0 + 0.2) - 0.05, 0, 0, 0, Math.PI / 2));
    }
    if (id === 'van' && !S.fleet) box(acc, TRIM, CLS.TRIM, 2.6, 0.08, sh.hw * 1.45, -0.12 * L, gs.roofY + gs.crown + 0.07, 0);
    if (id === 'truck' && !S.fleet) truckParts(acc, tailAcc, sh, spec, false);
    fleetParts(acc, headAcc, tailAcc, sh, gs, spec, false);
    return;
  }
  fleetParts(acc, headAcc, tailAcc, sh, gs, spec, true);
  if (sh.car) seamStrips(acc, sh, gs);
  // Door handles: flush dark pulls with a chrome top.
  for (const s of S.seams || []) {
    const x = s * L - 0.12;
    if (x < sh.x0 + 0.4 || x > sh.x1 - 0.6) continue;
    // (Fleet cars: tucked under the character line, on the door's face.)
    const cl = sh.car && sh.carCrease.length ? sh.carSide[sh.carCrease[sh.carCrease.length - 1]][0] : -1;
    for (const side of [1, -1]) {
      const y = cl > 0.5 ? sh.sill(x) + (sh.yc(x) - sh.sill(x)) * cl - 0.045 : sh.yc(x) - 0.07;
      const w = halfWidthAt(sh, x, y);
      box(acc, CHROME, CLS.CHROME, 0.14, 0.022, 0.016, x, y, ((w > 0 ? w : sh.planW(x)) + 0.002) * side);
    }
  }
  // Wipers at the windshield base.
  if (!S.range || id === 'truck' || S.fleet) {
    const wx = gs.xA - 0.06;
    const y = gs.baseY(wx) + 0.05;
    for (const s of [0.18, -0.32]) box(acc, SEAM, CLS.TRIM, 0.02, 0.015, sh.hw * 0.55, wx, y, s * sh.hw * 0.9, 0, 0.12, 0);
  }
  // Exhaust tips.
  // Face pass (2026-12-09): the tips stand in the rear bumper's dark
  // diffuser band (they hung under the bumper: their height came from the
  // sill ahead of the rear wheel's arch, and the tail's chin is tucked up
  // and leaned in), each mouth 2 cm out of the bumper's own surface.
  if (S.exhaust) {
    const fr = faceFrame(sh, false);
    const y = Math.max(fr.yb + 0.055, fr.yb + 0.15 * (fr.yt - fr.yb));
    const zs = S.exhaust.n === 2 ? [S.exhaust.z, -S.exhaust.z] : [-S.exhaust.z];
    for (const zf of zs) {
      const z = zf * sh.hw * 2;
      let reach = 0;
      for (const dy of [-0.04, 0, 0.04]) reach = Math.max(reach, castBody(sh, fr.ox, y + dy, Math.abs(z) + 0.04, -1, 0));
      const x = fr.ox - reach + 0.05;
      for (const dz of id === 'sports' || id === 'ghostwake' ? [-0.055, 0.055] : [0]) {
        // An open chrome tube with a dark plug (a disc) inside its mouth.
        cylX(acc, CHROME, CLS.CHROME, 0.04, 0.14, x, y, z + dz, S.fleet ? 8 : 10, true);
        if (S.fleet) acc.geo(new THREE.CircleGeometry(0.035, 8), 0x050505, CLS.TRIM, place(x - 0.04, y, z + dz, 0, -Math.PI / 2, 0));
        else cylX(acc, 0x050505, CLS.TRIM, 0.033, 0.02, x + 0.02, y, z + dz, 10);
      }
    }
  }
  // Style extras.
  if (S.wing) {
    const x = sh.x0 + 0.2;
    const y = sh.top(x) + 0.17;
    box(acc, TRIM, CLS.TRIM, 0.3, 0.035, sh.W * 0.92, x, y, 0, 0, 0, 0.12);
    for (const s of [1, -1]) {
      box(acc, TRIM, CLS.TRIM, 0.08, 0.17, 0.03, x + 0.04, y - 0.085, s * sh.hw * 0.62);
      box(acc, TRIM, CLS.TRIM, 0.32, 0.12, 0.012, x, y + 0.02, s * sh.W * 0.46);
    }
  }
  if (S.ducktail) {
    const x = sh.x0 + 0.1;
    box(acc, WHITE, CLS.PAINT, 0.12, 0.045, sh.W * 0.86, x, sh.top(x) + 0.015, 0, 0, 0, 0.25);
  }
  if (id === 'ghostwake') {
    // The black half of the teal-and-black livery: two stripes down the
    // hood and the boot, a black roof, in short flat pieces that follow the curve.
    const stripe = (xa, xb, top) => {
      for (let x = xa; x < xb; x += 0.28) {
        const y = top(x + 0.14) + 0.004;
        const dy = top(x + 0.28) - top(x);
        for (const s of [1, -1]) box(acc, 0x0b0d0e, CLS.TRIM, 0.3, 0.012, 0.15, x + 0.14, y, s * 0.11, 0, 0, Math.atan2(dy, 0.28));
      }
    };
    stripe(gs.xA + 0.05, sh.x1 - 0.3, sh.top);
    stripe(sh.x0 + 0.1, gs.xR0 - 0.15, sh.top);
    box(acc, 0x0b0d0e, CLS.TRIM, Math.max(0.4, gs.xR1 - gs.xR0), 0.012, gs.baseW(gs.xR0) * 1.5, (gs.xR0 + gs.xR1) / 2, gs.roofY + gs.crown * 0.8 + 0.006, 0);
  }
  if (S.roofSpoiler) {
    const x = gs.xR0 - 0.02;
    const rw = gs.baseW(x) - S.gh.tumble * (gs.roofY - gs.baseY(x));
    box(acc, WHITE, CLS.PAINT, 0.24, 0.035, rw * 1.9, x - 0.04, gs.roof(x) + gs.crown * 0.5, 0, 0, 0, 0.1);
  }
  if (S.scoop) {
    const x = 0.27 * L;
    const y = sh.top(x);
    acc.geo(new THREE.BoxGeometry(0.7, 0.09, 0.62), WHITE, CLS.PAINT, place(x, y + 0.02, 0, 0, 0, -0.03));
    box(acc, GRILLE, CLS.TRIM, 0.02, 0.06, 0.5, x + 0.352, y + 0.03, 0);
  }
  if (S.lip || S.wingLip) {
    // A thin lip spoiler on the boot edge and a shark-fin aerial.
    const x0 = sh.x0 + 0.09;
    const x = x0 + sh.lean(x0, sh.top(x0));
    box(acc, WHITE, CLS.PAINT, 0.1, 0.022, sh.planW(x0) * 1.5, x, sh.top(x0) + 0.008, 0, 0, 0, 0.18);
  }
  if (S.belt && !S.heavy && !S.open) {
    const x = gs.xR0 + 0.06;
    acc.geo(new THREE.ConeGeometry(0.035, 0.07, 4, 1), TRIM, CLS.TRIM, place(x, gs.roof(x) + gs.crown + 0.025, 0, 0, Math.PI / 4, 0.45, 1.6, 1, 0.5));
  }
  if (S.pushBar) {
    // Push bar ahead of the nose: two uprights, two rails, rubber pads.
    const x = Math.max(sh.x1 + 0.1, sh.L / 2 + 0.09);
    // (Up to the hood edge, like a real push bar.)
    for (const zz of [0.32, -0.32]) box(acc, TRIM, CLS.TRIM, 0.06, 0.62, 0.07, x, 0.55, zz);
    for (const yy of [0.34, 0.8]) box(acc, TRIM, CLS.TRIM, 0.05, 0.07, 0.86, x + 0.01, yy, 0);
    for (const zz of [0.32, -0.32]) box(acc, TRIM, CLS.TRIM, 0.16, 0.05, 0.05, x - 0.09, 0.42, zz);
    // A spotlight at the driver's A pillar.
    blob(acc, CHROME, CLS.CHROME, 0.12, 0.1, 0.1, gs.xA - 0.1, gs.baseY(gs.xA - 0.1) + 0.14, -(gs.baseW(gs.xA - 0.1) + 0.08), 6);
  }
  if (S.fins) {
    // Two tail fins rising from the rear haunches.
    for (const s of [1, -1]) {
      const x = sh.x0 + 0.45;
      const z = s * sh.planW(x) * 0.62;
      acc.geo(new THREE.CylinderGeometry(0.02, 0.09, 0.5, 4, 1), WHITE, CLS.PAINT, place(x, sh.top(x) + 0.1, z, 0, Math.PI / 4, 1.15, 1, 1, 0.35));
    }
  }
  if (S.humps) {
    // Speedster humps behind the seats, faired into the deck.
    for (const s of [1, -1]) {
      const x = gs.xC - 0.35;
      blob(acc, WHITE, CLS.PAINT, 0.9, 0.22, 0.42, x, sh.top(x) - 0.03, s * 0.38, 8);
    }
  }
  if (S.rack) {
    // Roof rack rails and bars.
    const y = gs.roofY + gs.crown + 0.06;
    const x0 = gs.xR0 + 0.1, x1 = gs.xR1 - 0.1;
    for (const s of [1, -1]) box(acc, TRIM, CLS.TRIM, x1 - x0, 0.04, 0.05, (x0 + x1) / 2, y, s * gs.baseW(0) * 0.78);
    for (let k = 0; k < 4; k++) box(acc, TRIM, CLS.TRIM, 0.05, 0.035, gs.baseW(0) * 1.6, x0 + ((x1 - x0) * (k + 0.5)) / 4, y + 0.02, 0);
  }
  if (S.spare) {
    // Spare wheel on the tailgate.
    const { wr, tw } = wheelLayout(spec);
    const x = sh.x0 + sh.lean(sh.x0 + 0.05, 1.0) - tw * 0.5;
    acc.geo(new THREE.CylinderGeometry(wr * 0.95, wr * 0.95, tw * 0.9, 12, 1), 0x161617, CLS.RUBBER, place(x, sh.yc(sh.x0 + 0.2) - 0.05, 0, 0, 0, Math.PI / 2));
    acc.geo(new THREE.CircleGeometry(wr * 0.6, 10), 0x4a4d52, CLS.ALLOY, place(x - tw * 0.46, sh.yc(sh.x0 + 0.2) - 0.05, 0, 0, -Math.PI / 2, 0));
  }
  if (id === 'pickup' && !S.fleet) {
    // Roll bar behind the cab and a tailgate handle.
    const bx = sh.bed[1] - 0.12;
    const top = sh.top(bx);
    for (const s of [1, -1]) box(acc, TRIM, CLS.TRIM, 0.07, 0.36, 0.07, bx, top + 0.18, s * (sh.hw - 0.12));
    box(acc, TRIM, CLS.TRIM, 0.07, 0.07, sh.W - 0.2, bx, top + 0.36, 0);
    box(acc, TRIM, CLS.TRIM, 0.015, 0.05, 0.26, sh.x0 - 0.002, sh.top(sh.x0) - 0.12, 0);
    // Step bars.
    for (const s of [1, -1]) box(acc, CHROME, CLS.CHROME, 1.3, 0.05, 0.1, 0.02 * L, sh.bottom(0) - 0.05, s * (sh.hw - 0.02));
  }
  if (id === 'van' && !S.fleet) {
    // Sliding-door rail and a roof rack.
    for (const s of [1, -1]) box(acc, TRIM, CLS.TRIM, 2.0, 0.03, 0.02, -0.06 * L, gs.baseY(-0.06 * L) + 0.02, (gs.baseW(-0.06 * L) + 0.01) * s);
    for (const s of [1, -1]) box(acc, TRIM, CLS.TRIM, 2.6, 0.04, 0.05, -0.12 * L, gs.roofY + gs.crown + 0.05, s * sh.hw * 0.7);
    for (const xx of [-0.35, -0.12, 0.1]) box(acc, TRIM, CLS.TRIM, 0.05, 0.04, sh.hw * 1.45, xx * L, gs.roofY + gs.crown + 0.08, 0);
  }
  if (id === 'taxi' && !S.fleet) {
    const x = -0.08 * L;
    const y = gs.roofY + gs.crown;
    box(acc, TRIM, CLS.TRIM, 0.56, 0.04, 0.3, x, y + 0.02, 0);
    // The lit sign itself lives in the head-lamp mesh (cell 2) so it glows.
    headAcc.geo(new THREE.BoxGeometry(0.5, 0.17, 0.26), WHITE, 0, place(x, y + 0.12, 0), (2 + 0.5) / 8, 0.5);
  }
  if (id === 'truck' && !S.fleet) truckParts(acc, tailAcc, sh, spec, true);
}

// ---- shut lines (redesign) ------------------------------------------------------
// A dark ribbon `w` meters wide along the points `pts` ([x, y, z]), lifted
// `off` along each point's normal `nrm` ([x, y, z], unit).
function ribbon(acc, pts, nrm, w = 0.0045, off = 0.0025, hex = SEAM, cls = CLS.TRIM) {
  const col = lin(hex);
  const ids = [];
  for (let k = 0; k < pts.length; k++) {
    const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
    const tl = Math.hypot(tx, ty, tz) || 1;
    tx /= tl; ty /= tl; tz /= tl;
    const n = nrm[k];
    // Side vector: tangent x normal.
    let sx = ty * n[2] - tz * n[1], sy = tz * n[0] - tx * n[2], sz = tx * n[1] - ty * n[0];
    const sl = Math.hypot(sx, sy, sz) || 1;
    sx *= w / sl; sy *= w / sl; sz *= w / sl;
    const p = pts[k];
    const px = p[0] + n[0] * off, py = p[1] + n[1] * off, pz = p[2] + n[2] * off;
    ids.push(acc.vert(px - sx, py - sy, pz - sz, n[0], n[1], n[2], col, cls), acc.vert(px + sx, py + sy, pz + sz, n[0], n[1], n[2], col, cls));
  }
  for (let k = 0; k + 1 < pts.length; k++) {
    const a = ids[k * 2], b = ids[k * 2 + 1], c = ids[k * 2 + 3], d = ids[k * 2 + 2];
    // Wind toward the normal: (b - a) x (c - a) is side x tangent, the normal.
    acc.tri(a, b, c);
    acc.tri(a, c, d);
  }
}
// Unit normal of the lower body's deck at (x, z) (finite differences).
function deckNormal(sh, x, z) {
  const e = 0.01;
  const dx = (surfY(sh, x + e, z) - surfY(sh, x - e, z)) / (2 * e);
  const dz = (surfY(sh, x, Math.abs(z) + e) - surfY(sh, x, Math.abs(z) - e)) / (2 * e) * Math.sign(z || 1);
  const l = Math.hypot(dx, 1, dz);
  return [-dx / l, 1 / l, -dz / l];
}
// The fleet cars' shut lines as ribbons on the surface: each door cut
// down the side from the sill to the shoulder, the hood's rear edge across
// the deck and its sides along the fenders to the nose, the trunk lid's
// front edge and sides (it was three loft stations a line, 2 cm of dented
// faces each).
function seamStrips(acc, sh, gs) {
  const S = sh.S, L = sh.L;
  const nSide = sideOf(sh, LOD_NEAR).length - 1;
  for (const s of S.seams || []) {
    const x = s * L + 0.006;
    if (x < sh.x0 + 0.3 || x > sh.x1 - 0.3) continue;
    const half = lowerHalf(sh, x, LOD_NEAR);
    for (const side of [1, -1]) {
      const pts = [], nrm = [];
      for (let k = 1; k <= nSide; k++) {
        const [z, y] = half[k];
        if (y < sh.bottom(x) + 0.03) continue;
        const a = half[k - 1], b = half[Math.min(nSide, k + 1)];
        let nz = b[1] - a[1], ny = -(b[0] - a[0]);
        const l = Math.hypot(nz, ny) || 1;
        nz /= l; ny /= l;
        pts.push([x, y, side * z]);
        nrm.push([0, ny, side * nz]);
      }
      if (pts.length > 1) ribbon(acc, pts, nrm);
    }
  }
  // Hood and trunk lid outlines on the deck.
  const lid = (xa, xb, k0) => {
    // Across at xa, then along both sides to xb.
    const n = 6, across = [], an = [];
    const za = sh.deckW(xa) * k0;
    for (let i = 0; i <= n; i++) {
      const z = -za + (2 * za * i) / n;
      across.push([xa, surfY(sh, xa, z), z]);
      an.push(deckNormal(sh, xa, z));
    }
    ribbon(acc, across, an);
    for (const side of [1, -1]) {
      const pts = [], nrm = [];
      const m = 6;
      for (let i = 0; i <= m; i++) {
        const x = xa + ((xb - xa) * i) / m;
        const z = side * sh.deckW(x) * k0;
        const y = surfY(sh, x, z);
        const d = sh.lean(x, y);
        pts.push([x + (x > sh.mid ? -d : d), y, z]);
        nrm.push(deckNormal(sh, x, z));
      }
      ribbon(acc, pts, nrm);
    }
  };
  if (S.hood != null) lid(Math.max(S.hood * L, gs.xA + 0.06), sh.x1 - 0.14, 0.9);
  if (S.boot != null) lid(Math.min(S.boot * L, gs.xC - 0.06), sh.x0 + 0.12, 0.9);
}

// Running boards, roof rails and a tailgate handle of the fleet bodies.
function fleetParts(acc, headAcc, tailAcc, sh, gs, spec, near) {
  const S = sh.S;
  if (S.fleet) fleetExtras(acc, headAcc, tailAcc, sh, gs, spec, near);
  if (S.steps) {
    // A running board between the arches, on two short hangers.
    const xa = -sh.wheels[0] + sh.R + 0.08, xb = sh.wheels[0] - sh.R - 0.08;
    const len = xb - xa, y = sh.bottom((xa + xb) / 2) - 0.04;
    for (const s of [1, -1]) {
      const z = s * (sh.planW(0) - 0.08);
      box(acc, near ? 0x2b2d31 : TRIM, CLS.TRIM, len, 0.045, 0.16, (xa + xb) / 2, y, z);
      // (A strip on the board's top edge: 2 triangles, was a 12-triangle bar.)
      if (near) ribbon(acc, [[xa, y + 0.024, s * (sh.planW(0) - 0.01)], [xb, y + 0.024, s * (sh.planW(0) - 0.01)]], [[0, 1, 0], [0, 1, 0]], 0.012, 0, CHROME, CLS.CHROME);
    }
  }
  if (S.rails) {
    // Two roof rails along the roof edges, standing on short feet.
    const x0 = gs.xR0 + 0.15, x1 = gs.xR1 - 0.12;
    const y = gs.roofY + gs.crown * 0.5 + 0.034;
    const zr = (gs.baseW(0) - S.gh.tumble * (gs.roofY - gs.baseY(0))) * 0.8;
    for (const s of [1, -1]) {
      box(acc, TRIM, CLS.TRIM, x1 - x0, 0.035, 0.045, (x0 + x1) / 2, y, s * zr);
      if (near) for (const x of [x0 + 0.05, x1 - 0.05]) box(acc, TRIM, CLS.TRIM, 0.08, 0.05, 0.05, x, y - 0.03, s * zr);
    }
  }
  // (A fleet pickup's rail caps are the bed ring's own top band, buildAccs.)
  if (near && S.fleet && S.cargo && S.seams && S.seams.length > 2) {
    // Redesign: the sliding door's track on the curb side (+z), behind the
    // door at the height of its top roller.
    const xd = S.seams[2] * sh.L, len = 0.75, xm = xd - len / 2;
    const y = sh.yc(xm) - 0.06;
    ribbon(acc, [[xd - len, y, halfWidthAt(sh, xd - len, y)], [xd, y, halfWidthAt(sh, xd, y)]], [[0, 0, 1], [0, 0, 1]], 0.014, 0.004, 0x2a2c30);
  }
  if (S.clad && near) {
    // Dark cladding round the wheel arches (the SUV's flares): a band
    // 6 cm wide from the arch's own edge out, on the stations of the arch
    // (so it lies on the flared fender), down both feet to the sill.
    const N = 10, wd = 0.06, col = lin(0x26282b);
    for (const wx of sh.wheels) {
      for (const s of [1, -1]) {
        const rows = [];
        // (The inner edge hangs 1 cm into the opening, over the fender's edge.)
        const put = (xi, yi, xo, yo, xe = xi, ye = yi) => {
          const wi = halfWidthAt(sh, xe, ye), wo = halfWidthAt(sh, xo, yo);
          if (wi < 0 || wo < 0) return;
          rows.push([acc.vert(xi, yi, s * (wi + 0.007), 0, 0.2, s * 0.98, col, CLS.TRIM), acc.vert(xo, yo, s * (wo + 0.007), 0, 0.2, s * 0.98, col, CLS.TRIM)]);
        };
        const yf = (x) => sh.sill(x) + 0.03;
        put(wx + sh.R - 0.01, yf(wx + sh.R), wx + sh.R + wd, yf(wx + sh.R + wd), wx + sh.R + 0.006);
        for (let k = 0; k <= N; k++) {
          const a = (k / N) * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
          const ri = sh.R - 0.01, re = sh.R + 0.004;
          put(wx + ri * ca, sh.wr + ri * sa, wx + (sh.R + wd) * ca, sh.wr + (sh.R + wd) * sa, wx + re * ca, sh.wr + re * sa + 0.002);
        }
        put(wx - sh.R + 0.01, yf(wx - sh.R), wx - sh.R - wd, yf(wx - sh.R - wd), wx - sh.R - 0.006);
        for (let k = 0; k + 1 < rows.length; k++) {
          const [a, b] = rows[k], [c, d] = rows[k + 1];
          if (s > 0) { acc.tri(a, b, d); acc.tri(a, d, c); } else { acc.tri(a, d, b); acc.tri(a, c, d); }
        }
      }
    }
  }
  if (S.tailgate && near) {
    // Tailgate handle and the tailgate's top cap.
    box(acc, TRIM, CLS.TRIM, 0.02, 0.05, 0.3, sh.x0 - 0.002, sh.top(sh.x0) - 0.13, 0);
    box(acc, TRIM, CLS.TRIM, 0.07, 0.025, sh.W - 0.16, sh.x0 + 0.05, sh.top(sh.x0 + 0.05) + 0.012, 0);
  }
}

// ---- fleet extras (task FLEET) ------------------------------------------------------
// A box with rounded edges: a rounded-rectangle section (corner radius r,
// k segments a corner) lofted from x0 to x1, its ends rounded over r too
// and closed by flat caps. fn(c, n) styles a face (as emitGrid's fn).
function roundBox(acc, x0, x1, y0, y1, hz, r, k, fn, cz = 0) {
  const cy = (y0 + y1) / 2, hy = (y1 - y0) / 2;
  r = Math.min(r, hy * 0.9, hz * 0.9, (x1 - x0) * 0.45);
  const sec = (s) => {
    const a = Math.max(0.001, hy - s), b = Math.max(0.001, hz - s), rc = Math.max(0.001, r - s * 0.5);
    const out = [];
    // Quadrants in order round the section: (+y, +z), (+y, -z), (-y, -z), (-y, +z).
    for (const [qy, qz, q] of [[1, 1, 0], [1, -1, 1], [-1, -1, 2], [-1, 1, 3]]) {
      for (let j = 0; j <= k; j++) {
        const t = ((q + j / k) * Math.PI) / 2;
        out.push([cy + qy * (a - rc) + Math.sin(t) * rc, qz * (b - rc) + Math.cos(t) * rc]);
      }
    }
    out.push(out[0]);
    return out;
  };
  const steps = k > 1 ? [[0, r], [r * 0.3, r * 0.29], [r, 0]] : [[0, r * 0.6], [r, 0]];
  const xs = [];
  for (const [dx, s] of steps) xs.push([x0 + dx, s]);
  for (let i = steps.length - 1; i >= 0; i--) xs.push([x1 - steps[i][0], steps[i][1]]);
  const P = xs.map(([x, s]) => sec(s).map(([y, z]) => [x, y, z + cz]));
  emitOut(acc, P, fn, (c) => [c[0] - (x0 + x1) / 2, c[1] - cy, c[2] - cz], { crease: 0.55 });
  // End caps: fans from the center of the end rings.
  const n = [0, 0, 0];
  for (const [ring, nx] of [[P[0], -1], [P[P.length - 1], 1]]) {
    n[0] = nx;
    const f = fn([ring[0][0], cy, cz], n);
    if (!f) continue;
    const c = acc.vert(ring[0][0], cy, cz, nx, 0, 0, f.col, f.cls);
    for (let j = 0; j < ring.length - 1; j++) {
      const a = acc.vert(ring[j][0], ring[j][1], ring[j][2], nx, 0, 0, f.col, f.cls);
      const b = acc.vert(ring[j + 1][0], ring[j + 1][1], ring[j + 1][2], nx, 0, 0, f.col, f.cls);
      if (nx > 0) acc.tri(c, b, a); else acc.tri(c, a, b);
    }
  }
}
const solid = (hex, cls) => {
  const o = { col: lin(hex), cls };
  return () => o;
};
// A sign word (vehiclemats SIGN_TEXT) as a flat quad facing (nx, 0, nz),
// read left to right from outside, w by h meters, into the lamp mesh of its
// atlas half (no light of its own: those cells never glow).
function signQuad(headAcc, tailAcc, key, x, y, z, nx, nz, w, h) {
  const t = signUV(key);
  const acc = t.half ? tailAcc : headAcc;
  if (!acc) return;
  const rx = nz, rz = -nx;
  const col = lin(WHITE);
  const ids = [[-1, -1, t.u0, t.v0], [1, -1, t.u1, t.v0], [1, 1, t.u1, t.v1], [-1, 1, t.u0, t.v1]]
    .map(([a, b, u, v]) => acc.vert(x + (rx * a * w) / 2, y + (b * h) / 2, z + (rz * a * w) / 2, nx, 0, nz, col, 0, u, v));
  acc.tri(ids[0], ids[1], ids[2]);
  acc.tri(ids[0], ids[2], ids[3]);
}
// The rear plate as a flat quad at x facing -x (trucks: on the bumper).
function plateFlat(tailAcc, x, y, z) {
  const col = lin(WHITE);
  const ids = [];
  for (const [zz, yy, u, v] of [[-0.15, -0.075, 0, 0], [0.15, -0.075, 1, 0], [0.15, 0.075, 1, 1], [-0.15, 0.075, 0, 1]]) {
    ids.push(tailAcc.vert(x, y + yy, z - zz, -1, 0, 0, col, 0, 0.625 + (1 - u) * 0.375, 0.25 + v * 0.5));
  }
  acc3(tailAcc, ids);
}
function acc3(acc, ids) {
  acc.tri(ids[0], ids[2], ids[1]);
  acc.tri(ids[0], ids[3], ids[2]);
}
// A lamp block in the lamp mesh (cell: 0..3 of the head or tail half).
function lampBox(acc, cell, sx, sy, sz, x, y, z) {
  if (acc) acc.geo(new THREE.BoxGeometry(sx, sy, sz), WHITE, 0, place(x, y, z), (cell + 0.5) / 8, 0.5);
}
// A tire and a plain hub that do not turn (a tandem axle's second pair).
function fixedWheel(acc, wx, wr, tw, z, side, near) {
  const seg = near ? 14 : 8;
  acc.geo(new THREE.CylinderGeometry(wr, wr, tw, seg, 1, false), 0x151516, CLS.RUBBER, place(wx, wr, z, Math.PI / 2, 0, 0));
  acc.geo(new THREE.CircleGeometry(wr * 0.62, near ? 10 : 6), 0x8a8e94, CLS.ALLOY, place(wx, wr, z + side * (tw / 2 + 0.004), 0, side > 0 ? 0 : Math.PI, 0));
}
// A fender over a wheel: a half tube along z, open below.
function fender(acc, hex, cls, wx, wr, z, w, near) {
  acc.geo(new THREE.CylinderGeometry(wr + 0.1, wr + 0.1, w, near ? 12 : 6, 1, true, -Math.PI / 2, Math.PI), hex, cls, place(wx, wr, z, Math.PI / 2, 0, 0));
}
// x of the greenhouse's front (or rear) face at height y (buses).
function ghFaceX(gs, y, front) {
  let lo = front ? gs.xR1 : gs.xC, hi = front ? gs.xA : gs.xR0;
  for (let k = 0; k < 30; k++) {
    const m = (lo + hi) / 2;
    const above = gs.roof(m) > y;
    if (front === above) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
}

function fleetExtras(acc, headAcc, tailAcc, sh, gs, spec, near) {
  const S = sh.S, L = sh.L, H = sh.H, hw = sh.hw;
  const { wr, tw, ax, az } = wheelLayout(spec);
  const roofTop = gs.roofY + gs.crown;
  const dark = solid(TRIM, CLS.TRIM);
  if (S.dome) {
    // The muscle coupe's power dome on the hood.
    const x = (gs.xA + sh.x1) / 2 - 0.05;
    blob(acc, WHITE, CLS.PAINT, 1.15, 0.075, 0.62, x, sh.top(x) - 0.014, 0, near ? 12 : 6);
  }
  if (S.sign === 'taxi') {
    // The roof sign: a dark pad, a cream body across the roof, TAXI front
    // and back.
    const x = (gs.xR0 + gs.xR1) / 2 - 0.08, y = roofTop - 0.005;
    box(acc, TRIM, CLS.TRIM, 0.3, 0.045, 0.68, x, y + 0.022, 0);
    if (near) roundBox(acc, x - 0.12, x + 0.12, y + 0.04, y + 0.25, 0.4, 0.05, 1, solid(0xf6e9b0, CLS.LIVERY));
    else box(acc, 0xf6e9b0, CLS.LIVERY, 0.24, 0.21, 0.8, x, y + 0.145, 0);
    for (const s of [1, -1]) signQuad(headAcc, tailAcc, 'taxi', x + s * 0.123, y + 0.145, 0, s, 0, 0.5, 0.14);
    if (near) {
      // A check band along the doors: two rows of black and white squares.
      const xa = S.seams[2] * L + 0.05, xb = S.seams[0] * L - 0.05;
      const c = 0.12, n = Math.floor((xb - xa) / c);
      const yb = sh.yc(0) - 0.2;
      const cols = [lin(0x141414), lin(0xf2f2f0)];
      for (const side of [1, -1]) {
        for (let i = 0; i < n; i++) {
          for (let r = 0; r < 1; r++) {
            const x0 = xa + i * c, x1 = x0 + c, y0 = yb + r * c, y1 = y0 + c * 0.8;
            const col = cols[(i + r) % 2];
            const pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([px, py]) => {
              const w = halfWidthAt(sh, px, py);
              return acc.vert(px, py, side * ((w > 0 ? w : sh.planW(px)) + 0.006), 0, 0, side, col, CLS.LIVERY);
            });
            if (side > 0) { acc.tri(pts[0], pts[1], pts[2]); acc.tri(pts[0], pts[2], pts[3]); } else { acc.tri(pts[0], pts[2], pts[1]); acc.tri(pts[0], pts[3], pts[2]); }
          }
        }
      }
    }
  }
  if (S.sideIntake) {
    // A dark scoop in each flank, ahead of the rear wheel: its top edge
    // runs back and down from the door, its rear edge follows the arch.
    // Design pass: a scoop that opens toward the wheel (narrow at the door,
    // its top edge sweeping up and its foot down toward the arch), laid on
    // the curved side in four strips so no corner sinks into the body.
    const xa = -ax + sh.R + 0.03, xb = S.seams[1] * L - 0.03;
    const col = lin(0x0c0d0e);
    const n = 4;
    for (const side of [1, -1]) {
      const ids = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n, x = xb + (xa - xb) * u, c = sh.yc(x);
        for (const y of [c - 0.15 - 0.15 * u * u, c - 0.12 + 0.03 * u]) {
          const w = halfWidthAt(sh, x, y);
          // (The one-draw body's coarser side can stand proud of the near
          // surface the rays find: the scoop sits further out there.)
          ids.push(acc.vert(x, y, side * ((w > 0 ? w : sh.planW(x)) + (near ? 0.014 : 0.03)), 0, 0, side, col, CLS.TRIM));
        }
      }
      for (let i = 0; i < n; i++) {
        const a = ids[i * 2], b = ids[i * 2 + 1], c2 = ids[i * 2 + 3], d = ids[i * 2 + 2];
        // x falls along i (front to rear): the winding flips with the side.
        if (side > 0) { acc.tri(a, b, c2); acc.tri(a, c2, d); } else { acc.tri(a, c2, b); acc.tri(a, d, c2); }
      }
    }
  }
  if (S.gh.louver && near) {
    // Louvers across the engine cover behind the cabin.
    for (let k = 1; k <= 4; k++) {
      const x = gs.xC + ((gs.xR0 - gs.xC) * k) / 5;
      const y = gs.roof(x), dy = gs.roof(x + 0.05) - gs.roof(x - 0.05);
      const zw = (gs.baseW(x) - S.gh.tumble * (y - gs.baseY(x))) * 0.78;
      box(acc, TRIM, CLS.TRIM, 0.05, 0.014, zw * 2, x, y + 0.012, 0, 0, 0, Math.atan2(dy, 0.1));
    }
  }
  if (S.slider && near) {
    // The sliding door's track under the middle side window.
    const xa = S.gh.posts[1][1] * L - 0.05, xb = S.gh.posts[0][0] * L - 0.05;
    for (const s of [1, -1]) {
      const xm = (xa + xb) / 2;
      box(acc, TRIM, CLS.TRIM, xb - xa, 0.025, 0.02, xm, gs.baseY(xm) - 0.01, s * (sh.deckW(xm) + 0.006));
    }
  }
  if (S.cargo && !S.heavy) {
    // The cargo van's rear doors: two windows up top, the center seam.
    const yw = gs.roofY - 0.42;
    const xw = ghFaceX(gs, yw, false) - 0.008;
    for (const s of [1, -1]) box(acc, 0x18202a, CLS.TRIM, 0.012, 0.42, hw * 0.78, xw, yw, s * hw * 0.46);
    if (near) {
      const yb = gs.baseY(gs.xC) + 0.04;
      box(acc, SEAM, CLS.TRIM, 0.014, gs.roofY - 0.1 - yb, 0.012, ghFaceX(gs, (gs.roofY + yb) / 2, false) - 0.01, (gs.roofY - 0.1 + yb) / 2, 0);
      for (const s of [1, -1]) box(acc, CHROME, CLS.CHROME, 0.03, 0.04, 0.16, xw, yw - 0.42, s * 0.12);
    }
  }
  if (S.heavy) {
    // Clearance lamps over the windshield (amber, five on trucks), big
    // mirrors on arms.
    const nl = S.bus ? 2 : 5;
    const lx = S.bus ? ghFaceX(gs, gs.roofY - 0.06, true) + 0.02 : gs.xR1 + 0.04;
    for (let i = 0; i < nl; i++) {
      const z = S.bus ? (i ? 1 : -1) * (hw - 0.2) : (i - 2) * 0.16;
      lampBox(headAcc, 3, 0.05, 0.05, 0.09, lx, S.bus ? gs.roofY - 0.06 : roofTop + 0.02, z);
    }
    const mx = S.bus ? sh.x1 + 0.15 : gs.xA - 0.2;
    const my = S.bus ? 2.05 : gs.baseY(gs.xA) + 0.45;
    for (const s of [1, -1]) {
      const zb = S.bus ? s * (hw - 0.15) : s * (gs.baseW(gs.xA - 0.2) + 0.02);
      const zm = s * (hw + 0.2);
      box(acc, TRIM, CLS.TRIM, 0.04, 0.04, Math.abs(zm - zb) + 0.04, (S.bus ? (mx + sh.x1 - 0.1) / 2 : mx), my + 0.18, (zb + zm) / 2);
      if (S.bus) box(acc, TRIM, CLS.TRIM, 0.3, 0.04, 0.04, (mx + sh.x1 - 0.1) / 2, my + 0.18, zb);
      roundBox(acc, mx - 0.05, mx + 0.05, my - 0.25, my + 0.25, 0.1, 0.03, 1, dark, zm);
      // The mirror head stands on the arm's outer end.
      if (near) box(acc, CHROME, CLS.CHROME, 0.01, 0.42, 0.16, mx - 0.055, my, s * (hw + 0.2));
    }
  }
  if (S.heavy && !S.bus) {
    // Chrome bumper across the nose, steps under the doors.
    const bx = sh.x1;
    roundBox(acc, bx - 0.18, bx + 0.06, 0.42, 0.74, hw * 0.99, 0.05, near ? 2 : 1, solid(CHROME, CLS.CHROME));
    if (near) {
      for (const s of [1, -1]) {
        const x = (S.seams[0] + S.seams[1]) * L / 2;
        box(acc, 0x2a2b2e, CLS.TRIM, 0.5, 0.04, 0.24, x, 0.62, s * (hw - 0.1));
        box(acc, 0x2a2b2e, CLS.TRIM, 0.5, 0.04, 0.2, x, 0.95, s * (hw - 0.06));
      }
    }
  }
  if (S.box) {
    // The cargo box: rounded edges, white sides, an aluminum roll-up door,
    // corner posts and side ribs, marker lamps, a rear bumper bar.
    const x0 = S.box.x0 * L, x1 = S.box.x1 * L, y0 = S.box.y0, y1 = S.box.y1 * H;
    const side = { col: lin(0xf0f0ec), cls: CLS.LIVERY }, door = { col: lin(0xb9bec4), cls: CLS.ALLOY }, under = { col: lin(0x2a2b2d), cls: CLS.TRIM };
    roundBox(acc, x0, x1, y0, y1, hw, 0.06, near ? 2 : 1, (c, n) => (n[0] < -0.9 ? door : n[1] < -0.9 ? under : side));
    // Chassis rails and the rear bumper bar.
    for (const s of [1, -1]) box(acc, 0x1c1c1d, CLS.TRIM, x1 - x0 + 0.6, 0.22, 0.1, (x0 + x1 + 0.6) / 2, y0 - 0.15, s * 0.46);
    roundBox(acc, x0 - 0.03, x0 + 0.12, 0.42, 0.58, hw * 0.92, 0.03, 1, dark);
    for (const s of [1, -1]) {
      fender(acc, 0x1c1c1d, CLS.TRIM, -ax, wr, s * az, tw + 0.18, near);
      if (near) box(acc, 0x1c1c1d, CLS.TRIM, 0.02, 0.4, tw + 0.12, -ax - wr - 0.18, wr + 0.05, s * az);
    }
    // Rear lamps (tail half) on the bumper ends, the plate in the middle.
    for (const s of [1, -1]) {
      const z = s * (hw - 0.25);
      lampBox(tailAcc, s > 0 ? 3 : 0, 0.04, 0.14, 0.22, x0 - 0.035, 0.74, z);
      lampBox(tailAcc, 1, 0.04, 0.1, 0.1, x0 - 0.035, 0.74, z - s * 0.18);
      lampBox(tailAcc, 2, 0.04, 0.1, 0.1, x0 - 0.035, 0.74, z + s * 0.17);
      // Clearance lamps at the box's top corners: red at the back, amber in front.
      lampBox(tailAcc, s > 0 ? 3 : 0, 0.03, 0.07, 0.1, x0 - 0.01, y1 - 0.12, s * (hw - 0.12));
      lampBox(headAcc, 3, 0.03, 0.07, 0.1, x1 + 0.01, y1 - 0.12, s * (hw - 0.12));
    }
    if (tailAcc) plateFlat(tailAcc, x0 - 0.04, 0.74, 0);
    if (near) {
      // Roll-up door slats, its frame, latch and handle; side posts.
      const dw = hw * 2 - 0.24;
      for (let y = y0 + 0.25; y < y1 - 0.1; y += 0.26) box(acc, 0x8f949a, CLS.ALLOY, 0.012, 0.018, dw, x0 - 0.006, y, 0);
      for (const s of [1, -1]) box(acc, 0x9a9ea4, CLS.CHROME, 0.04, y1 - y0 - 0.1, 0.1, x0 + 0.01, (y0 + y1) / 2, s * (hw - 0.07));
      box(acc, 0x9a9ea4, CLS.CHROME, 0.04, 0.12, dw, x0 + 0.01, y1 - 0.08, 0);
      box(acc, 0x2a2b2e, CLS.TRIM, 0.04, 0.05, 0.3, x0 - 0.02, y0 + 0.2, 0);
      for (const s of [1, -1]) {
        for (let x = x0 + 0.6; x < x1 - 0.3; x += 0.62) box(acc, 0xd2d2ce, CLS.LIVERY, 0.05, y1 - y0 - 0.14, 0.012, x, (y0 + y1) / 2, s * (hw + 0.004));
        box(acc, 0xbfc3c8, CLS.CHROME, x1 - x0 - 0.1, 0.06, 0.016, (x0 + x1) / 2, y0 + 0.05, s * (hw + 0.006));
      }
      // A fuel tank on the frame behind the cab, left side.
      cylX(acc, 0xb8bcc2, CLS.CHROME, 0.24, 0.9, x1 + 0.1 - 0.9, 0.7, -(hw - 0.35), 12);
    }
  }
  if (S.frame) {
    // Semi tractor: frame rails to the back, the fifth wheel, the tandem's
    // second axle, stacks, fuel tanks, rear fenders and mudflaps, lamps.
    const xr = -L / 2, xc = sh.x0;
    for (const s of [1, -1]) box(acc, 0x1c1c1d, CLS.TRIM, xc - xr + 0.4, 0.26, 0.12, (xc + xr + 0.4) / 2, 0.98, s * 0.44);
    const fx = -ax - 0.55;
    roundBox(acc, fx - 0.65, fx + 0.65, 1.1, 1.24, 1.05, 0.05, near ? 2 : 1, solid(0x2c2d30, CLS.TRIM));
    if (near) acc.geo(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 16, 1), 0x3a3b3e, CLS.TRIM, place(fx, 1.26, 0));
    const x2 = -ax - 1.08;
    for (const s of [1, -1]) {
      fixedWheel(acc, x2, wr, tw, s * az, s, near);
      // One fender over both rear axles, mudflaps behind.
      roundBox(acc, x2 - wr - 0.12, -ax + wr + 0.12, wr * 2 + 0.12, wr * 2 + 0.17, (tw + 0.16) / 2, 0.02, 1, dark, s * az);
      box(acc, 0x111112, CLS.TRIM, 0.02, 0.55, tw + 0.1, x2 - wr - 0.18, 0.5, s * az);
      // Stacks behind the cab corners.
      acc.geo(new THREE.CylinderGeometry(0.085, 0.085, H + 0.4 - 1.2, near ? 12 : 6, 1, true), CHROME, CLS.CHROME, place(xc - 0.14, (H + 0.4 + 1.2) / 2, s * (hw - 0.16)));
      // Fuel tanks under the doors.
      cylX(acc, 0xc8ccd2, CLS.CHROME, 0.3, 1.3, (xc + sh.wheels[0] - sh.R) / 2, 0.75, s * (hw - 0.3), near ? 14 : 8);
      lampBox(tailAcc, s > 0 ? 3 : 0, 0.04, 0.14, 0.2, xr - 0.02, 0.86, s * (hw - 0.3));
      lampBox(tailAcc, 2, 0.04, 0.1, 0.1, xr - 0.02, 0.86, s * (hw - 0.12));
    }
    roundBox(acc, xr, xr + 0.14, 0.78, 0.94, hw * 0.8, 0.03, 1, dark);
    if (tailAcc) plateFlat(tailAcc, xr - 0.03, 0.62, 0);
    box(acc, TRIM, CLS.TRIM, 0.04, 0.1, 0.34, xr + 0.02, 0.62, 0);
    // An air deflector on the cab roof.
    roundBox(acc, xc + 0.1, gs.xR1 - 0.1, roofTop - 0.02, roofTop + 0.12, (gs.baseW(0) - 0.08), 0.06, near ? 2 : 1, solid(WHITE, CLS.PAINT));
  }
  if (S.bus) busParts(acc, headAcc, tailAcc, sh, gs, spec, near);
}

// School and city bus parts: rub rails, bumpers, doors, signs, warning
// lamps, the stop arm, rear windows, roof pods.
function busParts(acc, headAcc, tailAcc, sh, gs, spec, near) {
  const S = sh.S, L = sh.L, hw = sh.hw;
  const { ax } = wheelLayout(spec);
  const school = S.bus === 'school';
  const R = sh.R;
  const zs = (x) => sh.planW(x) + 0.004;
  // Bumpers front and back (black on the school bus, gray on the city bus).
  const bhex = school ? 0x121314 : 0x3a3d42;
  roundBox(acc, sh.x1 - 0.12, sh.x1 + 0.1, 0.3, 0.62, hw * 0.98, 0.06, near ? 2 : 1, solid(bhex, CLS.TRIM));
  roundBox(acc, sh.x0 - 0.1, sh.x0 + 0.12, 0.3, 0.62, hw * 0.98, 0.06, near ? 2 : 1, solid(bhex, CLS.TRIM));
  // Sign header front and back.
  const yS = gs.roofY - (S.gh.hdr || 0.3) * 0.5;
  const xf = ghFaceX(gs, yS, true) + 0.012;
  const xb = ghFaceX(gs, yS, false) - 0.012;
  if (school) {
    for (const [x, nx] of [[xf, 1], [xb, -1]]) {
      // Black frame, then SCHOOL BUS (two words side by side).
      box(acc, 0x141414, CLS.TRIM, 0.01, 0.27, 1.72, x - nx * 0.006, yS, 0);
      signQuad(headAcc, tailAcc, 'school', x, yS, nx * 0.27, nx, 0, 1.0, 0.19);
      signQuad(headAcc, tailAcc, 'bus', x, yS, -nx * 0.53, nx, 0, 0.51, 0.19);
      // Warning lamps: amber inside, red outside.
      for (const s of [1, -1]) {
        const a = nx > 0 ? headAcc : null;
        lampBox(a || tailAcc, a ? 3 : 2, 0.06, 0.17, 0.17, x, yS, s * 0.98);
        lampBox(tailAcc, s > 0 ? 3 : 0, 0.06, 0.17, 0.17, x + nx * 0.001, yS, s * (hw - 0.1));
      }
    }
    // Black rub rails along the sides, cut round the wheel wells.
    const spans = [[sh.x0 + 0.3, -ax - R - 0.06], [-ax + R + 0.06, ax - R - 0.06], [ax + R + 0.06, sh.x1 - 0.3]];
    for (const s of [1, -1]) {
      if (near) for (const y of [0.62, 0.98]) for (const [a, b] of spans) box(acc, 0x111112, CLS.TRIM, b - a, 0.05, 0.03, (a + b) / 2, y, s * zs((a + b) / 2));
      box(acc, 0x111112, CLS.TRIM, sh.x1 - sh.x0 - 0.7, 0.05, 0.03, (sh.x1 + sh.x0) / 2, 1.33, s * zs(0));
    }
    // The stop arm, folded on the driver's side behind his window.
    const sx = ax + R + 0.45, sy = 1.42, sz = -(zs(sx) + 0.05);
    acc.geo(new THREE.CircleGeometry(0.24, 8), 0xc4121c, CLS.LIVERY, place(sx, sy, sz, 0, Math.PI, Math.PI / 8));
    acc.geo(new THREE.CircleGeometry(0.265, 8), 0xf4f4f4, CLS.LIVERY, place(sx, sy, sz + 0.004, 0, Math.PI, Math.PI / 8));
    signQuad(headAcc, tailAcc, 'stop', sx, sy, sz - 0.004, 0, -1, 0.33, 0.1);
    box(acc, 0x2a2b2e, CLS.TRIM, 0.3, 0.06, 0.04, sx + 0.3, sy, sz + 0.02);
    // Rear: the emergency door's windows and the corner windows.
    const yw = gs.baseY(gs.xC) + 0.5;
    const xw = ghFaceX(gs, yw, false) - 0.006;
    box(acc, 0x1a222b, CLS.TRIM, 0.01, 0.62, 0.62, xw, yw + 0.1, 0);
    for (const s of [1, -1]) box(acc, 0x1a222b, CLS.TRIM, 0.01, 0.6, 0.55, xw, yw + 0.1, s * 0.82);
    box(acc, 0x0c0c0d, CLS.TRIM, 0.012, gs.roofY - gs.baseY(gs.xC) - 0.3, 0.012, xw - 0.001, (gs.roofY + gs.baseY(gs.xC)) / 2 - 0.1, 0.4);
  } else {
    // Route sign: a dark panel with a lit band (cell 2 of the head half).
    box(acc, 0x111214, CLS.TRIM, 0.012, 0.3, 1.9, xf - 0.004, yS, 0);
    lampBox(headAcc, 3, 0.012, 0.13, 1.6, xf + 0.004, yS, 0);
    box(acc, 0x111214, CLS.TRIM, 0.012, 0.22, 0.9, xb - 0.004, yS, 0);
    // The engine grille low at the back, a rear window up top.
    const yw = gs.baseY(gs.xC) + 0.7;
    box(acc, 0x1a222b, CLS.TRIM, 0.01, 0.55, hw * 1.5, ghFaceX(gs, yw, false) - 0.006, yw, 0);
    box(acc, 0x1d1e20, CLS.TRIM, 0.02, 0.45, hw * 1.4, sh.x0 + 0.02, 0.9, 0);
    // Roof pods: the air conditioning and the battery pack.
    const rt = gs.roofY + gs.crown;
    roundBox(acc, -0.32 * L, -0.08 * L, rt - 0.05, rt + 0.24, hw * 0.75, 0.1, near ? 2 : 1, solid(0xe8e8e4, CLS.LIVERY));
    roundBox(acc, 0.05 * L, 0.22 * L, rt - 0.05, rt + 0.16, hw * 0.6, 0.08, near ? 2 : 1, solid(0xe8e8e4, CLS.LIVERY));
    if (near) {
      // A bike rack folded up in front of the bumper.
      const x = sh.x1 + 0.16;
      for (const zz of [-0.4, 0.4]) box(acc, 0x2a2b2e, CLS.TRIM, 0.04, 0.5, 0.04, x, 0.85, zz);
      for (const yy of [0.62, 1.08]) box(acc, 0x2a2b2e, CLS.TRIM, 0.04, 0.04, 0.84, x, yy, 0);
    }
  }
  if (school && !near) {
    // L1 keeps the window posts as painted strips over the glass band.
    const col = lin(WHITE);
    for (const [a, b] of gs.posts) {
      const x = (a + b) / 2, gb = gs.baseY(x) + 0.02, gt = gs.roof(x) - S.gh.rail;
      const z = gs.baseW(x) + 0.008;
      for (const sd of [1, -1]) {
        const ids = [[a, gb], [b, gb], [b, gt], [a, gt]].map(([px, py]) => acc.vert(px, py, sd * z, 0, 0, sd, col, CLS.PAINT));
        if (sd > 0) { acc.tri(ids[0], ids[1], ids[2]); acc.tri(ids[0], ids[2], ids[3]); } else { acc.tri(ids[0], ids[2], ids[1]); acc.tri(ids[0], ids[3], ids[2]); }
      }
    }
  }
  // Doors on the curb side (+z): tall dark glass leaves with a center seam.
  const doors = school ? [[ax + R + 0.1, sh.x1 - 0.55]] : [[ax + R + 0.12, sh.x1 - 0.45], [-0.06 * L, 0.06 * L]];
  for (const [a, b] of doors) {
    const ytop = gs.baseY((a + b) / 2) + 0.75, ybot = sh.bottom((a + b) / 2) + 0.06;
    const z = zs((a + b) / 2) + 0.004;
    box(acc, 0x18202a, CLS.TRIM, b - a, ytop - ybot, 0.012, (a + b) / 2, (ytop + ybot) / 2, z);
    if (near) box(acc, school ? 0x111112 : 0x9a9ea4, school ? CLS.TRIM : CLS.CHROME, 0.04, ytop - ybot, 0.016, (a + b) / 2, (ytop + ybot) / 2, z + 0.002);
  }
}

function truckParts(acc, tailAcc, sh, spec, near) {
  const L = sh.L, W = sh.W, H = sh.H;
  const xb0 = -L / 2, xb1 = sh.x0 - 0.12;
  const y0 = 1.08, y1 = H;
  const len = xb1 - xb0;
  const bw = W * 0.995;
  // Cargo box: slightly bevelled panels, corner posts, rib seams, doors.
  box(acc, 0xe9e8e2, CLS.LIVERY, len, y1 - y0, bw, xb0 + len / 2, (y0 + y1) / 2, 0);
  // Chassis rails, rear bumper, mudguards over the rear wheels.
  for (const s of [1, -1]) box(acc, 0x1a1a1a, CLS.TRIM, L * 0.9, 0.26, 0.12, -0.02 * L, 0.78, s * 0.45);
  box(acc, 0x1a1a1a, CLS.TRIM, 0.14, 0.18, W * 0.96, xb0 + 0.12, 0.55, 0);
  const ax = spec.wheelBase / 2;
  const { wr, tw, az } = wheelLayout(spec);
  for (const s of [1, -1]) box(acc, 0x141414, CLS.TRIM, wr * 2.6, 0.05, tw + 0.16, -ax, wr * 2 + 0.08, s * az);
  // Cab roof deflector.
  const cx = sh.x0 + 0.5;
  acc.geo(new THREE.BoxGeometry(1.0, 0.3, W * 0.86), WHITE, CLS.PAINT, place(cx + 0.2, H * 0.88 + 0.12, 0, 0, 0, 0.18));
  if (!near) return;
  for (const s of [1, -1]) {
    for (let i = 0; i <= 8; i++) {
      const x = xb0 + 0.05 + (len - 0.1) * (i / 8);
      box(acc, 0xbdbcb6, CLS.TRIM, 0.05, y1 - y0 - 0.04, 0.012, x, (y0 + y1) / 2, s * (bw / 2 + 0.004));
    }
    box(acc, 0x9a9a96, CLS.CHROME, len, 0.08, 0.02, xb0 + len / 2, y0 + 0.04, s * (bw / 2 + 0.006));
    box(acc, 0x9a9a96, CLS.CHROME, len, 0.06, 0.02, xb0 + len / 2, y1 - 0.03, s * (bw / 2 + 0.006));
  }
  // Rear doors with hinges and a lamp bar.
  box(acc, 0xd5d4ce, CLS.LIVERY, 0.02, y1 - y0 - 0.1, bw - 0.12, xb0 - 0.01, (y0 + y1) / 2, 0);
  box(acc, SEAM, CLS.TRIM, 0.025, y1 - y0 - 0.1, 0.02, xb0 - 0.012, (y0 + y1) / 2, 0);
  for (const s of [1, -1]) {
    box(acc, CHROME, CLS.CHROME, 0.03, 1.5, 0.04, xb0 - 0.03, (y0 + y1) / 2, s * 0.18);
    for (const yy of [y0 + 0.35, y1 - 0.35]) box(acc, TRIM, CLS.TRIM, 0.03, 0.06, 0.14, xb0 - 0.02, yy, s * (bw / 2 - 0.1));
  }
  for (const s of [1, -1]) {
    box(acc, 0x141414, CLS.TRIM, 0.03, 0.4, tw + 0.1, -ax - wr * 1.25, wr * 1.6, s * az);
    // Fuel tank and side guard.
    cylX(acc, 0xb8bcc2, CLS.CHROME, 0.26, 1.1, 0.4, 0.62, s * (W / 2 - 0.42), 12);
    box(acc, 0x2a2a2a, CLS.TRIM, 1.8, 0.06, 0.04, -0.8, 0.55, s * (W / 2 - 0.08));
  }
  // Sun visor.
  box(acc, TRIM, CLS.TRIM, 0.22, 0.05, W * 0.84, sh.x1 - 0.1, H * 0.88 - 0.04, 0, 0, 0, -0.15);
  for (const s of [1, -1]) {
    // Big truck mirrors on arms.
    const mx = sh.x1 - 0.35, my = 2.1;
    box(acc, TRIM, CLS.TRIM, 0.04, 0.04, 0.32, mx, my, s * (W / 2 + 0.12));
    box(acc, TRIM, CLS.TRIM, 0.07, 0.42, 0.18, mx - 0.02, my - 0.05, s * (W / 2 + 0.3));
    box(acc, CHROME, CLS.CHROME, 0.01, 0.38, 0.15, mx - 0.06, my - 0.05, s * (W / 2 + 0.3));
    // Step below the door.
    box(acc, 0x2a2a2a, CLS.TRIM, 0.5, 0.04, 0.22, sh.x1 - 0.85, 0.62, s * (W / 2 - 0.08));
  }
  // Rear lamps on the bumper ends (tail mesh: red, reverse, indicator).
  for (const s of [1, -1]) {
    const z = s * (W / 2 - 0.22);
    tailAcc.geo(new THREE.BoxGeometry(0.04, 0.12, 0.2), WHITE, 0, place(xb0 + 0.04, 0.55, z), (s > 0 ? 3.5 : 0.5) / 8, 0.5);
    tailAcc.geo(new THREE.BoxGeometry(0.04, 0.1, 0.1), WHITE, 0, place(xb0 + 0.04, 0.55, z - s * 0.17), 1.5 / 8, 0.5);
    tailAcc.geo(new THREE.BoxGeometry(0.04, 0.1, 0.1), WHITE, 0, place(xb0 + 0.04, 0.55, z + s * 0.16), 2.5 / 8, 0.5);
    // Clearance lamps on the box top corners.
    tailAcc.geo(new THREE.BoxGeometry(0.03, 0.06, 0.08), WHITE, 0, place(xb0 - 0.02, H - 0.08, s * (W / 2 - 0.08)), 0.5 / 8, 0.5);
  }
}

function farDetails(acc, sh, spec) {
  const { wr, tw, ax, az } = wheelLayout(spec);
  // Simple tires with a gray rim face.
  for (const wx of [ax, -ax]) {
    for (const s of [1, -1]) {
      acc.geo(new THREE.CylinderGeometry(wr, wr, tw, 10, 1, false), 0x151516, CLS.RUBBER, place(wx, wr, s * az, Math.PI / 2, 0, 0));
      acc.geo(new THREE.CircleGeometry(wr * RIM, 8), 0x9a9ea4, CLS.ALLOY, place(wx, wr, s * (az + tw / 2 + 0.003), 0, s > 0 ? 0 : Math.PI, 0));
    }
  }
  // Tail lamp blocks (glow at night through the shared lamp uniform).
  if (spec.body !== 'truck') {
    const x = sh.x0 + 0.03;
    const y = sh.yc(sh.x0 + 0.1) - 0.06;
    for (const s of [1, -1]) box(acc, 0xd01818, CLS.GLOW, 0.06, 0.1, sh.W * 0.22, x, y, s * sh.hw * 0.66);
  } else {
    box(acc, 0xe9e8e2, CLS.LIVERY, sh.L / 2 + sh.x0 - 0.12, sh.H - 1.08, sh.W, (-sh.L / 2 + sh.x0 - 0.12) / 2, (sh.H + 1.08) / 2, 0);
  }
  if (spec.id === 'taxi') box(acc, 0xf2e8b0, CLS.GLOW, 0.5, 0.17, 0.26, -0.08 * sh.L, sh.H + 0.1, 0);
}

// ---- wheels -----------------------------------------------------------------------
const RIM = 0.72; // rim radius / tire radius

// Wheel look per spec: spoke count, spoke style and rim color.
export function wheelStyle(spec) {
  if (FLEET_STYLES[spec.id]?.rimSpec) return FLEET_STYLES[spec.id].rimSpec;
  const id = spec.id;
  if (id === 'schoolbus') return { spokes: 10, kind: 'steel', rim: 0x2a2c30 };
  if (id === 'citybus' || id === 'semi') return { spokes: 10, kind: 'steel', rim: 0xc8ccd2 };
  if (id === 'truck') return { spokes: 10, kind: 'steel', rim: 0xe2e2de };
  if (spec.body === 'truck') return { spokes: 10, kind: 'steel', rim: 0xb4b8be };
  if (id === 'compact') return { spokes: 5, kind: 'plain', rim: 0xb4b8be };
  if (id === 'sedan') return { spokes: 8, kind: 'thin', rim: 0xdcdee2 };
  if (id === 'taxi') return { spokes: 6, kind: 'plain', rim: 0xa9adb2 };
  if (id === 'police') return { spokes: 5, kind: 'steel', rim: 0x26282c };
  if (id === 'crossover') return { spokes: 5, kind: 'wide', rim: 0x8e9298 };
  if (id === 'muscle') return { spokes: 5, kind: 'wide', rim: 0x2c2e32 };
  if (id === 'sports') return { spokes: 10, kind: 'thin', rim: 0x34373c };
  if (id === 'convertible') return { spokes: 7, kind: 'thin', rim: 0xd6d8dc };
  if (id === 'minivan') return { spokes: 6, kind: 'plain', rim: 0xa9adb2 };
  if (id === 'van') return { spokes: 8, kind: 'steel', rim: 0x9a9ea4 };
  if (id === 'midsize') return { spokes: 6, kind: 'plain', rim: 0xc4c8cd };
  if (id === 'suv') return { spokes: 6, kind: 'wide', rim: 0xb9bdc3 };
  if (id === 'crewcab') return { spokes: 6, kind: 'wide', rim: 0x60646a };
  if (id === 'sports') return { spokes: 10, kind: 'thin', rim: 0x34373c };
  if (id === 'ghostwake') return { spokes: 10, kind: 'thin', rim: 0x1b2a2c };
  if (id === 'muscle') return { spokes: 5, kind: 'wide', rim: 0xd6d8dc };
  if (id === 'compact') return { spokes: 8, kind: 'thin', rim: 0xc6cad0 };
  if (id === 'pickup') return { spokes: 8, kind: 'steel', rim: 0xd2d4d8 };
  if (id === 'van') return { spokes: 7, kind: 'plain', rim: 0xa9adb2 };
  if (id === 'police') return { spokes: 7, kind: 'plain', rim: 0x8e9298 };
  if (id === 'taxi') return { spokes: 6, kind: 'plain', rim: 0xb9bdc3 };
  return { spokes: 5, kind: 'twin', rim: 0xc9cdd2 };
}

// Tire half profile [[radius, z], ...] from the inner bead round the
// tread to the outer bead: bulging sidewalls and rounded shoulders.
export function tireProfile(wr, tw) {
  const h = tw / 2, rb = wr * RIM;
  return [[rb * 0.99, -h * 0.86], [wr * 0.9, -h * 1.0], [wr * 0.985, -h * 0.74], [wr, -h * 0.32],
    [wr, h * 0.32], [wr * 0.985, h * 0.74], [wr * 0.9, h * 1.0], [rb * 0.99, h * 0.86]];
}

// Tire (tread blocks alternate shade so spin is visible), alloy rim with
// concave spokes over a brake disc that shows through them. Axle along
// local z; the outer face looks toward +z. lite: a plain tire and rim
// face for the mid distance. trim (0 to 5, fleet cars over their near cap
// only, see FLEET_TRIM in vehiclemesh.js): 1 drops one spoke side and
// lightens the hub, 2 a lighter barrel and disc, 4 the inner sidewall
// (under the body); 3 and 5 are the body's rings and the segment count.
// tireSeg: segments of the tire and the rim's bright lip (the round
// outline the eye reads), when finer than seg (the fleet: 16 over 12).
export function buildWheel(wr, tw, spokes = 5, rimHex = 0xc9cdd2, kind = 'plain', lite = false, seg = 16, trim = 0, tireSeg = seg) {
  const acc = new Acc();
  const rimR = wr * RIM;
  const h = tw / 2;
  const rimC = lin(rimHex);
  if (lite) {
    const o = { col: lin(0x161617), cls: CLS.RUBBER };
    lathe(acc, [[rimR, -h * 0.9], [wr, -h * 0.7], [wr, h * 0.7], [rimR * 1.02, h * 0.96]], 8, () => o, { crease: 0.5 });
    // Rim face: a dished disc with a darker center.
    const rc = { col: rimC, cls: CLS.ALLOY };
    lathe(acc, [[rimR * 1.02, h * 0.96], [rimR * 0.55, h * 0.8], [0.001, h * 0.9]], 8, (i, r) => (r === 1 && i % 2 ? { col: lin(0x2a2b2e), cls: CLS.ALLOY } : rc), { crease: 0.2 });
    return acc.build();
  }
  const tread = [lin(0x1e1e1f), lin(0x0d0d0e)];
  const wall = lin(0x222224), wallHi = lin(0x333336);
  const o = { col: wall, cls: CLS.RUBBER };
  // The light wheel (seg under 16): the tire's shoulders merged; trim 4
  // also drops the inner sidewall.
  const prof = tireProfile(wr, tw);
  // (Smooth pass: a fleet car's tire is rounder, 18 segments or more, and
  // pays for it with the inner sidewall, which stands under the body.)
  const noInner = trim >= 4 || tireSeg >= 18;
  const tp = seg < 16 ? (noInner ? [prof[1], prof[3], prof[4], prof[6], prof[7]] : [prof[0], prof[1], prof[3], prof[4], prof[6], prof[7]]) : prof;
  const tr = seg < 16 ? (noInner ? 1 : 2) : 3;
  lathe(acc, tp, tireSeg, (i, r) => {
    if (r === tr) o.col = tread[i % 2];
    else if (r === tr - 1 || r === tr + 1) o.col = tread[(i + 1) % 2];
    else o.col = r === tr + 2 && i % 6 < 3 ? wallHi : wall;
    return o;
  }, { crease: 0.5 });
  const dark = lin(0x1a1b1d), disc = lin(0x8a8d92), hat = lin(0x4a4c50);
  const rc = { col: rimC, cls: CLS.ALLOY };
  // Polished outer lip, then the dark barrel and back wall.
  lathe(acc, seg < 16 ? [[rimR * 1.03, h * 0.9], [rimR * 0.92, h * 0.93]] : [[rimR * 1.03, h * 0.84], [rimR * 1.0, h * 0.97], [rimR * 0.92, h * 0.93]], tireSeg, () => rc, { crease: 0.4 });
  const back = seg < 16 ? (trim >= 2 ? 6 : 8) : 10;
  lathe(acc, [[rimR * 0.92, h * 0.93], [rimR * 0.9, -h * 0.7], [rimR * 0.3, -h * 0.7]], back, () => ({ col: dark, cls: CLS.ALLOY }), { crease: 0.4 });
  // Brake disc set well back from the spoke face, with a darker hat.
  lathe(acc, seg < 16 ? [[rimR * 0.8, h * 0.02], [rimR * 0.42, h * 0.02], [rimR * 0.3, h * 0.12]] : [[rimR * 0.8, -h * 0.25], [rimR * 0.8, h * 0.02], [rimR * 0.42, h * 0.02], [rimR * 0.3, h * 0.12]], back, (i, r) => ({ col: r === (seg < 16 ? 1 : 2) ? hat : disc, cls: CLS.ALLOY }), { crease: 0.4 });
  // Spokes: tapered bars, concave from the lip down to a recessed hub.
  const rh = rimR * 0.22;
  const wide = kind === 'wide' ? 0.3 : kind === 'thin' ? 0.12 : kind === 'steel' ? 0.2 : 0.17;
  const arms = kind === 'twin' ? 2 : 1;
  const sidesC = lin(0x8d9096);
  const sc = { col: sidesC, cls: CLS.ALLOY };
  for (let k = 0; k < spokes; k++) {
    const a0 = (k / spokes) * Math.PI * 2;
    for (let m = 0; m < arms; m++) {
      const off = arms === 2 ? (m ? 1 : -1) * 0.12 : 0;
      const P = [];
      for (const u of [0, 0.5, 1]) {
        const r = rh + (rimR * 0.93 - rh) * u;
        const a = a0 + off * u;
        const ca = Math.cos(a), sa = Math.sin(a);
        const half = rimR * wide * (1 - 0.3 * u) * (arms === 2 ? 0.55 : 1) * 0.5;
        const dish = kind === 'steel' ? 0.1 : 0.26;
        const zf = h * (0.95 - dish * (1 - u) * (1 - u * 0.4));
        const zb = zf - h * 0.24;
        const tx = -sa, ty = ca; // tangential
        const ring = [[half, zf], [-half, zf], [-half, zb], [half, zb], [half, zf]].map(([t, z]) => [ca * r + tx * t, sa * r + ty * t, z]);
        P.push(ring);
      }
      // Face (ring band 0) bright, sides a shade darker; the light wheel
      // has no back (band 2: never seen through the rim).
      // Trim 1 also drops one side (band 3).
      emitOut(acc, P, (i, r) => (r === 0 ? rc : (r === 2 && seg < 16) || (r === 3 && trim >= 1) ? null : sc), (c) => [c[0] * 0.2, c[1] * 0.2, 1], { crease: 0.6 });
    }
  }
  if (kind === 'steel') {
    lathe(acc, [[rimR * 0.92, h * 0.78], [rimR * 0.5, h * 0.7]], 12, () => rc, { crease: 0.4 });
  }
  // Recessed hub with a dark cap and a bright ring.
  const hubZ = kind === 'steel' ? h * 0.9 : h * 0.72;
  const hubLean = trim >= 1;
  const hub = hubLean ? [[rh * 1.2, hubZ - 0.01], [rh * 0.6, hubZ + 0.018], [0.001, hubZ + 0.02]] : [[rh * 1.2, hubZ - 0.01], [rh * 1.05, hubZ + 0.012], [rh * 0.6, hubZ + 0.018], [0.001, hubZ + 0.02]];
  lathe(acc, hub, hubLean ? 5 : seg < 16 ? 6 : 8, (i, r) => (r === (hubLean ? 1 : 2) ? { col: lin(0x2a2b2e), cls: CLS.CHROME } : rc), { crease: 0.5 });
  return acc.build();
}

// ---- fleet levels L1 and L2 (docs/FLEET.md) ------------------------------------------
// L1 (20 to 60 m): the mid-level body with its glass drawn opaque, the lamp
// lenses and the plate recolored into vertex color bands (lamps in class
// GLOW, lit at night by the shared lamp level) and four plain wheels, all
// in one geometry: one draw with the car's paint material.
const L1_HEAD = 0xe6ebf0, L1_TAIL = 0xb3161a, L1_REV = 0xc9c9c9, L1_IND = 0xd99a2a;
export function buildCarL1(spec) {
  const a = buildAccs(spec, LOD_MID);
  const acc = a.acc;
  // Windows as a dark blue-gray band: at range a window must read dark,
  // whatever the sky it would mirror.
  const gc = lin(0x1a222b);
  for (let i = 0; i < acc.count; i++) {
    if (acc.k[i] !== CLS.GLASS) continue;
    acc.k[i] = CLS.TRIM;
    acc.c[i * 3] = gc[0]; acc.c[i * 3 + 1] = gc[1]; acc.c[i * 3 + 2] = gc[2];
  }
  const add = (src, colorOf) => {
    const base = acc.count;
    const o = [0, 0];
    for (let i = 0; i < src.count; i++) {
      colorOf(src.uv[i * 2], src.uv[i * 2 + 1], o);
      acc.vert(src.p[i * 3], src.p[i * 3 + 1], src.p[i * 3 + 2], src.n[i * 3], src.n[i * 3 + 1], src.n[i * 3 + 2], lin(o[0]), o[1]);
    }
    for (const j of src.i) acc.i.push(base + j);
  };
  // Atlas u: lens cells (cell + 0.5) / 8 below 0.625, the plate above
  // (v 0.25 to 0.75), sign words above and below the plate (their
  // background color here).
  const sign = (half, v, o) => {
    for (const k in SIGN_TEXT) {
      const t = SIGN_TEXT[k];
      if (t.half === half && (t.row === 'top') === (v < 0.5)) { o[0] = t.bg; o[1] = CLS.LIVERY; return; }
    }
    o[0] = 0x202224; o[1] = CLS.TRIM;
  };
  add(a.headAcc, (u, v, o) => {
    if (u >= 0.6 && (v < 0.25 || v > 0.75)) sign(0, v, o);
    else if (u >= 0.6) { o[0] = WHITE; o[1] = CLS.PLATE; } else if (u > 0.5) { o[0] = 0x16181b; o[1] = CLS.TRIM; } else { o[0] = L1_HEAD; o[1] = CLS.GLOW; }
  });
  add(a.tailAcc, (u, v, o) => {
    const cell = Math.floor(u * 8);
    if (u >= 0.6 && (v < 0.25 || v > 0.75)) sign(1, v, o);
    else if (u >= 0.6) { o[0] = WHITE; o[1] = CLS.PLATE; } else if (cell === 1) { o[0] = L1_REV; o[1] = CLS.TRIM; } else if (cell === 2) { o[0] = L1_IND; o[1] = CLS.GLOW; } else { o[0] = L1_TAIL; o[1] = CLS.GLOW; }
  });
  // Wheels: a twelve-sided tire (the tread only where it shows under the
  // body), a domed sidewall and a rim face of six spokes over dark gaps
  // (alternate wedges), dished to the hub.
  const { wr, tw, ax, az } = wheelLayout(spec);
  const rim = wheelStyle(spec).rim;
  const tc = lin(0x161617), tread = lin(0x121213), rf = lin(0x55585d);
  // Dark rims a little lighter than the tire, so the wheel still reads.
  const rc = lin(rim).map((v, k) => Math.max(v, rf[k])), gap = rc.map((v) => v * 0.22 + 0.006), hc = rc.map((v) => v * 0.6);
  const NW = 12;
  for (const wx of [ax, -ax]) {
    for (const s of [1, -1]) {
      const zo = s * (az + tw / 2 - 0.022), zi = s * (az - tw / 2);
      const zf = s * (az + tw / 2), zr = s * (az + tw / 2 - 0.03);
      for (let k = 0; k < NW; k++) {
        const a0 = (k / NW) * Math.PI * 2, a1 = ((k + 1) / NW) * Math.PI * 2, am = (a0 + a1) / 2;
        const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
        if (Math.sin(am) < 0.3) {
          // Tread, smooth round the tire.
          const p = [[c0, s0, zo], [c1, s1, zo], [c1, s1, zi], [c0, s0, zi]].map(([c, sn, z]) => acc.vert(wx + c * wr, wr + sn * wr, z, c, sn, 0, tread, CLS.RUBBER));
          if (s > 0) { acc.tri(p[0], p[3], p[2]); acc.tri(p[0], p[2], p[1]); } else { acc.tri(p[0], p[1], p[2]); acc.tri(p[0], p[2], p[3]); }
        }
        // Sidewall: from the tread's shoulder in to the rim, leaning out.
        const rr = wr * RIM;
        const q = [[c0, s0, wr, zo], [c1, s1, wr, zo], [c1, s1, rr, zf], [c0, s0, rr, zf]].map(([c, sn, r, z]) => acc.vert(wx + c * r, wr + sn * r, z, c * 0.55, sn * 0.55, s * 0.83, tc, CLS.RUBBER));
        if (s > 0) { acc.tri(q[0], q[1], q[2]); acc.tri(q[0], q[2], q[3]); } else { acc.tri(q[0], q[2], q[1]); acc.tri(q[0], q[3], q[2]); }
        // Rim: a spoke or the dark gap between two.
        const col = k % 2 ? gap : rc;
        const h = acc.vert(wx, wr, zr, 0, 0, s, k % 2 ? gap : hc, CLS.ALLOY);
        const ra = acc.vert(wx + c0 * rr, wr + s0 * rr, zf, 0, 0, s, col, CLS.ALLOY), rb = acc.vert(wx + c1 * rr, wr + s1 * rr, zf, 0, 0, s, col, CLS.ALLOY);
        if (s > 0) acc.tri(h, ra, rb); else acc.tri(h, rb, ra);
      }
    }
  }
  return acc.build();
}

// L2 (60 to 170 m, and every static parked car): a lofted shell of 8
// sections from the same style as the near body: hood, a cabin with
// tumblehome, a dark glass band, the trunk deck or the bed, dark wheel
// arcs, wheels as discs with a lighter hub, lamp dots in class GLOW. About
// 260 triangles. Paint faces are class PAINT and white (the material or
// the instance color tints them).
const L2_GLASS = 0x18202a, L2_LINER = 0x1d1e20;
export function shellStations(spec) {
  const sh = shape(spec);
  const gs = ghShape(sh);
  const capR = sh.tipX(0.72, false), capF = sh.tipX(0.72, true);
  const xs = [capR, gs.xC, gs.xR0, gs.xR1, gs.xA, capF];
  const rear = sh.tipX(0.965, false), front = sh.tipX(0.965, true);
  const extra = [];
  if (rear < gs.xC - 0.12) extra.push(rear);
  if (front > gs.xA + 0.12) extra.push(front);
  extra.push((gs.xA + front) / 2, (gs.xR0 + gs.xR1) / 2);
  for (const x of extra) if (xs.length < (sh.S.open ? 7 : 8)) xs.push(x);
  // An open car: the tub runs up to just behind the windshield's top.
  if (sh.S.open) xs.push(gs.xR1 - 0.03);
  return { sh, gs, xs: uniqSorted(xs, 0.02) };
}

// Half ring of the shell at x (bottom center outward, up to the top center).
function shellHalf(sh, gs, x) {
  const w = sh.planW(x);
  // A straight sill: with only 8 stations the arch cut-outs of sh.bottom
  // would tilt whole panels up into wedges over the wheels.
  const y0 = sh.sill(x);
  const c = sh.yc(x);
  const ws = sh.deckW(x);
  const out = [[w * 0.88, y0], [w, y0 + Math.min(0.14, (c - y0) * 0.3)], [ws * 0.995, c]];
  const g = gs.g;
  if (sh.S.open && x >= gs.xC - 1e-6 && x < gs.xR1 - 0.01) {
    // The open cockpit: a tub down to the floor.
    const top = sh.top(x), floor = sh.S.floor * sh.H;
    out.push([ws - 0.07, top], [ws - 0.08, floor + 0.05], [ws * 0.5, floor], [0, floor]);
  } else if (x >= gs.xC - 1e-6 && x <= gs.xA + 1e-6) {
    const wb = gs.baseW(x), gb = gs.baseY(x);
    const R = Math.max(gb, gs.roof(x));
    const hmax = gs.roofY - gb;
    const h = R - gb;
    const k = Math.max(0, Math.min(1, h / Math.max(0.05, hmax)));
    const wt = Math.max(wb - g.tumble * k * hmax, wb * 0.5);
    // Glass base, glass top, roof edge (a strip of paint over the side
    // glass), crown.
    const rail = Math.min(0.07, h * 0.15);
    if (h > 0.05) out.push([wb, gb], [wb + (wt - wb) * 0.9, R - rail], [wt * 0.95, R], [0, R + gs.crown * k]);
    else out.push([wb, gb], [wb * 0.8, gb + 0.004], [wb * 0.5, gb + 0.008], [0, gb + 0.012]);
  } else if (sh.inBed(x)) {
    const top = sh.top(x), floor = sh.S.floor * sh.H;
    out.push([ws - 0.07, top], [ws - 0.08, floor + 0.05], [ws * 0.5, floor], [0, floor]);
  } else {
    out.push([ws * 0.86, surfY(sh, x, ws * 0.86)], [ws * 0.6, surfY(sh, x, ws * 0.6)], [ws * 0.3, surfY(sh, x, ws * 0.3)], [0, sh.top(x)]);
  }
  return out;
}

export function buildCarL2(spec) {
  const { sh, gs, xs } = shellStations(spec);
  const acc = new Acc();
  const P = xs.map((x) => mirror(shellHalf(sh, gs, x), x));
  // Ends round over: the nose and tail lean in at the top and the chin.
  if (sh.S.lean) for (const ring of P) for (const p of ring) { const d = sh.lean(p[0], p[1]); p[0] += p[0] > sh.mid ? -d : d; }
  const J = (P[0].length + 1) / 2;
  const g = gs.g, L = sh.L;
  const paint = { col: lin(WHITE), cls: CLS.PAINT };
  const dark = { col: lin(TRIM), cls: CLS.TRIM };
  // Glass as dark trim (no mirror shine: at range a window must read dark).
  const glass = { col: lin(L2_GLASS), cls: CLS.TRIM };
  const liner = { col: lin(L2_LINER), cls: CLS.TRIM };
  const inSpan = (x, s) => s && x > s[0] * L && x < s[1] * L;
  const roofHex = roofColor(sh.S);
  const roofPaint = roofHex != null ? { col: lin(roofHex), cls: CLS.LIVERY } : paint;
  // The police car's white doors.
  const doors = sh.S.livery === 'police' ? { col: lin(0xf2f2f0), cls: CLS.LIVERY } : null;
  emitGrid(acc, P, (i, r) => {
    const jj = bandOf(r, J);
    // The station's own x (the ends' lean moves the points, not the plan).
    const x = (xs[i] + xs[i + 1]) / 2;
    if (jj === 0) return dark;
    if (sh.inBed(x) && jj >= 3) return liner;
    if (doors && jj === 1 && x > sh.S.seams[2] * L && x < sh.S.seams[0] * L) return doors;
    const cab = x > gs.xC && x < gs.xA;
    if (cab && jj === 3) return inSpan(x, g.side) || inSpan(x, g.rearSide) || x > gs.xR1 ? glass : paint;
    if (cab && jj >= 4) return x > gs.xR1 + 0.01 || (x < gs.xR0 - 0.01 && g.rear) ? glass : jj >= 5 || !g.rail ? roofPaint : paint;
    return paint;
  }, { crease: FAR_CREASE });
  // End caps: a fan round each end ring, paint with a dark lower band.
  for (const end of [0, 1]) {
    const ring = P[end ? P.length - 1 : 0];
    const nx = end ? 1 : -1;
    let cx = 0, cy = 0;
    for (const p of ring) { cx += p[0] / ring.length; cy += p[1] / ring.length; }
    for (let k = 0; k < ring.length; k++) {
      // The last triangle closes the ring along the bottom.
      const a = ring[k], b = ring[(k + 1) % ring.length];
      const col = paint;
      const h = acc.vert(cx, cy, 0, nx, 0, 0, col.col, col.cls);
      const ia = acc.vert(a[0], a[1], a[2], nx, 0, 0, col.col, col.cls);
      const ib = acc.vert(b[0], b[1], b[2], nx, 0, 0, col.col, col.cls);
      if (end) acc.tri(h, ib, ia); else acc.tri(h, ia, ib);
    }
  }
  // Lamp dots, grille and plate: flat quads just off the end caps.
  const quad = (x, ya, yb, za, zb, nx, hex, cls) => {
    const col = lin(hex);
    // Just off the end cap, following the nose's and tail's lean (a quad
    // on the unleaned station would float ahead of a rounded nose).
    const d = (y) => (x === xf || x === xr ? x - Math.sign(nx) * sh.lean(x, y) : x);
    const sx = Math.sign(nx);
    const v = [[d(ya), ya, za], [d(ya), ya, zb], [d(yb), yb, zb], [d(yb), yb, za]].map((p) => acc.vert(p[0] + nx * 0.012, p[1], p[2], sx, 0, 0, col, cls));
    const flip = (nx > 0) === (zb > za);
    if (flip) { acc.tri(v[0], v[2], v[1]); acc.tri(v[0], v[3], v[2]); } else { acc.tri(v[0], v[1], v[2]); acc.tri(v[0], v[2], v[3]); }
  };
  const xf = xs[xs.length - 1], xr = xs[0];
  const wf = sh.planW(xf), wrr = sh.planW(xr);
  const F = faceFor(spec);
  const ffr = { yb: sh.bottom(sh.x1 - 0.06), yt: sh.yc(sh.x1 - 0.22) };
  const rfr = { yb: sh.bottom(sh.x0 + 0.06), yt: sh.yc(sh.x0 + 0.22) };
  const fy = (fr, f) => fr.yb + f * (fr.yt - fr.yb);
  const hd = F.head, tl = F.tail, gr = F.grille;
  // Head lamps reach in to the grille, so the face reads as one wide band
  // (lamps, chrome frame, dark mesh) and not as dots on a flat panel. The
  // lamps stop short of the cap's corners so they never overhang it.
  const q0 = Math.max(0.42, hd.q[0]);
  const hy0 = fy(ffr, hd.f[0] + (hd.f[1] - hd.f[0]) * 0.3), hy1 = fy(ffr, Math.min(0.96, hd.f[1]));
  // A dark band behind lamps and grille (the lamp housings): white lamps
  // must read on white paint too.
  quad(xf, hy0 - 0.03, hy1 + 0.02, -wf * 0.95, wf * 0.95, 0.35, 0x202326, CLS.TRIM);
  for (const s of [1, -1]) {
    quad(xf, hy0, hy1, s * wf * q0, s * wf * 0.93, 1, 0xdfe6ee, CLS.GLOW);
    if (tl) quad(xr, fy(rfr, tl.f[0]), fy(rfr, Math.min(0.96, tl.f[1])), s * wrr * Math.max(0.42, tl.q[0]), s * wrr * 0.93, -1, 0xc01414, CLS.GLOW);
  }
  if (gr) {
    const gq = Math.min(gr.q[1], q0 - 0.03), b = 0.035;
    const g0 = fy(ffr, gr.f[0]), g1 = Math.min(fy(ffr, Math.min(0.95, gr.f[1])), hy1);
    if (gr.bezel) quad(xf, g0 - b, g1 + b, -wf * (gq + b), wf * (gq + b), 0.65, gr.bezel, gr.bezel === CHROME ? CLS.CHROME : CLS.TRIM);
    quad(xf, g0, g1, -wf * gq, wf * gq, 1, 0x1a1c1f, CLS.TRIM);
  }
  // Wheels: a dark arc in the side over each wheel, the tire face (a fan
  // from a gray hub out to the black tread) and the lower half of the tread.
  const { wr, tw, ax, az } = wheelLayout(spec);
  const hub = lin(0x6a6e74), tire = lin(0x121213), arc = lin(ARCH);
  const wheelsAt = sh.S.frame ? [ax, -ax, -ax - 1.08] : [ax, -ax];
  for (const wx of wheelsAt) {
    // Wheels under the body get a dark arc in its side; the ones behind a
    // cab (box truck, semi) stand free.
    const inBody = sh.wheels.some((w) => Math.abs(w - wx) < 0.01);
    for (const s of [1, -1]) {
      if (inBody) {
        const zs = s * (sh.planW(wx) + 0.006);
        const c0 = acc.vert(wx, wr, zs, 0, 0, s, arc, CLS.TRIM);
        const ar = [];
        for (let k = 0; k <= 4; k++) {
          const a = (k / 4) * Math.PI;
          // A little wider than the arch so a dark rim reads round the tire
          // over the straight sill.
          const ra = sh.R + 0.05;
          ar.push(acc.vert(wx + Math.cos(a) * ra, wr + Math.sin(a) * ra, zs, 0, 0, s, arc, CLS.TRIM));
        }
        for (let k = 0; k < 4; k++) if (s > 0) acc.tri(c0, ar[k], ar[k + 1]); else acc.tri(c0, ar[k + 1], ar[k]);
      }
      const zf = s * (inBody ? Math.max(az + tw / 2, sh.planW(wx) + 0.012) : az + tw / 2);
      const h = acc.vert(wx, wr, zf, 0, 0, s, hub, CLS.ALLOY);
      const rim = [];
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        rim.push(acc.vert(wx + Math.cos(a) * wr, wr + Math.sin(a) * wr, zf, 0, 0, s, tire, CLS.RUBBER));
      }
      for (let k = 0; k < 8; k++) if (s > 0) acc.tri(h, rim[k], rim[(k + 1) % 8]); else acc.tri(h, rim[(k + 1) % 8], rim[k]);
      // Tread: the lower half, seen from the front and the back.
      const zi = zf - s * tw;
      for (let k = 4; k < 8; k++) {
        const a0 = (k / 8) * Math.PI * 2 + Math.PI / 8, a1 = ((k + 1) / 8) * Math.PI * 2 + Math.PI / 8;
        const am = (a0 + a1) / 2;
        const n = [Math.cos(am), Math.sin(am), 0];
        const p = [[a0, zf], [a1, zf], [a1, zi], [a0, zi]].map(([a, z]) => acc.vert(wx + Math.cos(a) * wr, wr + Math.sin(a) * wr, z, n[0], n[1], 0, tire, CLS.RUBBER));
        if (s > 0) { acc.tri(p[0], p[3], p[2]); acc.tri(p[0], p[2], p[1]); } else { acc.tri(p[0], p[1], p[2]); acc.tri(p[0], p[2], p[3]); }
      }
    }
  }
  heavyL2(acc, sh, gs, spec, quad);
  return acc.build();
}

// L2 extras: the taxi's sign; the box truck's box and the semi's frame
// behind the cab, and their rear lamps.
function heavyL2(acc, sh, gs, spec, quad) {
  const S = sh.S, L = sh.L, H = sh.H, hw = sh.hw;
  // The taxi's roof sign stays at range (it tells a cab from a sedan).
  if (S.sign === 'taxi') box(acc, 0xf6e9b0, CLS.LIVERY, 0.24, 0.2, 0.78, (gs.xR0 + gs.xR1) / 2 - 0.08, gs.roofY + gs.crown + 0.13, 0);
  if (S.box) {
    const x0 = S.box.x0 * L, x1 = S.box.x1 * L, y0 = S.box.y0, y1 = S.box.y1 * H;
    const side = { col: lin(0xf0f0ec), cls: CLS.LIVERY }, door = { col: lin(0xb9bec4), cls: CLS.ALLOY };
    roundBox(acc, x0, x1, y0, y1, hw, 0.06, 1, (c, n) => (n[0] < -0.9 ? door : side));
    box(acc, 0x1c1c1d, CLS.TRIM, x1 - x0 + 0.6, 0.3, 1.0, (x0 + x1 + 0.6) / 2, y0 - 0.15, 0);
    for (const s of [1, -1]) quad(x0 - 0.04, 0.66, 0.82, s * (hw - 0.15), s * (hw - 0.4), -1, 0xc01414, CLS.GLOW);
  }
  if (S.frame) {
    const xr = -L / 2, xc = sh.x0;
    box(acc, 0x1c1c1d, CLS.TRIM, xc - xr + 0.3, 0.3, 1.0, (xc + xr + 0.3) / 2, 0.98, 0);
    box(acc, 0x2c2d30, CLS.TRIM, 1.3, 0.14, 2.0, -spec.wheelBase / 2 - 0.55, 1.17, 0);
    for (const s of [1, -1]) quad(xr - 0.04, 0.78, 0.94, s * (hw - 0.2), s * (hw - 0.45), -1, 0xc01414, CLS.GLOW);
  }
}

// The driver's eye in the car frame (x ahead, y up, z right; the driver
// sits on the left, -z), from the cabin layout of the near body.
export function eyePoint(spec) {
  const sh = shape(spec);
  const gs = ghShape(sh);
  const fx = seatX(sh, gs);
  const zw = gs.baseW((gs.xA + gs.xC) / 2) - 0.06;
  const x = fx + 0.08;
  const y = gs.roof(x) - (sh.S.eyeDrop || 0.24);
  const r = (v) => Math.round(v * 100) / 100;
  return { x: r(x), y: r(y), z: r(-zw * 0.47) };
}

// ---- for tests and tools ------------------------------------------------------------
// The body's shape functions (shape) and greenhouse (gh) of a spec.
export function bodyShape(spec) {
  const sh = shape(spec);
  return { sh, gs: ghShape(sh) };
}

// The lofted rings of a level (0 near, 1 mid, 2 the L2 shell): `lower`
// (stations by ring points, mirrored, leaned as built), `gh` (greenhouse
// rings, none for L2: its rings hold the cabin), `creases` (x of the
// stations where the surface is meant to turn sharply: shut-line cuts,
// the greenhouse ends, the bed edges), `half` (points per half ring).
export function loftRings(spec, level) {
  const sh = shape(spec);
  const gs = ghShape(sh);
  const creases = [];
  const lean = (P) => {
    if (sh.S.lean) for (const ring of P) for (const p of ring) { const d = sh.lean(p[0], p[1]); p[0] += p[0] > sh.mid ? -d : d; }
    return P;
  };
  if (level === 2) {
    const { xs } = shellStations(spec);
    return { sh, gs, lower: lean(xs.map((x) => mirror(shellHalf(sh, gs, x), x))), gh: null, creases: [gs.xC, gs.xR0, gs.xR1, gs.xA], half: shellHalf(sh, gs, 0).length };
  }
  const lod = level === 0 ? LOD_NEAR : LOD_MID;
  const cuts = lod === LOD_NEAR && sh.S.belt ? new Map() : null;
  const xs = lowerStations(sh, lod, cuts);
  const lower = lean(xs.map((x) => mirror(lowerHalf(sh, x, lod, cuts ? cuts.get(Math.round(x * 1e4)) || 0 : 0), x)));
  const L = sh.L, S = sh.S;
  if (!sh.car) {
    for (const s of S.seams || []) creases.push(s * L, s * L + 0.006, s * L + 0.012);
    for (const s of [S.hood, S.boot]) if (s != null) creases.push(s * L - 0.012, s * L, s * L + 0.006, s * L + 0.012);
  }
  if (sh.bed) creases.push(sh.bed[0], sh.bed[0] - 0.006, sh.bed[1], sh.bed[1] + (S.open ? 0.006 : 0.022));
  creases.push(gs.xC, gs.xA);
  // An open car's greenhouse is its windshield only (as buildAccs draws it).
  const gx = ghStations(sh, gs, lod).filter((x) => !S.open || x >= gs.xR1 - 1e-6);
  return { sh, gs, lower, gh: gx.map((x) => mirror(ghHalf(sh, gs, x, lod), x)), creases, half: (lower[0].length + 1) / 2 };
}
