// Sticky mines: how a group of mines that go off together adds up
// (docs/ARMS.md section 1). Pure: no three.js, no DOM, no allocation in
// the per-step calls. One mine is the plain Barnacle blast; every mine
// more in the same cluster makes the one merged blast wider, harder and
// taller, up to MINE_MAX mines.

export const MINE_MAX = 12; // placed mines per player
export const MINE_LINK = 12; // m: mines this close to another one of the group merge
export const MINE_R1 = 6; // blast radius of one mine (m)
export const MINE_SCALE1 = 1.4; // damage scale of one mine (x 120 at the center)
// Particle pools the blast may use at most (render/combatfx.js makes
// 420 alpha and 300 additive; the rest is left for everything else).
export const FX_ALPHA_MAX = 150, FX_ADD_MAX = 90, FX_CHUNKS_MAX = 24;

const clampN = (n) => Math.max(1, Math.min(MINE_MAX, Math.floor(+n) || 1));

// Blast radius in meters: 6, 14, 32, 44 for 1, 3, 8, 12 mines.
export const mineRadius = (n) => MINE_R1 * Math.pow(clampN(n), 0.8);
// Damage scale (x BLAST_DMG at the center): 1.4 up to 9 (a Pelican bomb).
export const mineScale = (n) => MINE_SCALE1 * Math.pow(clampN(n), 0.75);
// 0 for one mine, 1 at the cap.
export const mineLevel = (n) => (clampN(n) - 1) / (MINE_MAX - 1);
// Visual scale (render/blastplan.js: 1 = a car blast): 0.6 up to 3.4.
export const mineVisual = (n) => 0.6 * Math.pow(clampN(n), 0.7);
// Stand at least this far away (m): the blast radius plus a margin.
export const mineSafe = (n) => mineRadius(n) * 1.15 + 2;

// Everything about a merged blast of n mines, written into `out`.
// tier: 'single' (1), 'cluster' (2..3), 'big' (4..7), 'mega' (8 and up).
export function mineBlast(n, out = {}) {
  const c = clampN(n);
  const level = mineLevel(c);
  out.count = c;
  out.radius = mineRadius(c);
  out.scale = mineScale(c);
  out.level = level;
  out.vs = mineVisual(c);
  out.safe = mineSafe(c);
  out.tier = c >= 8 ? 'mega' : c >= 4 ? 'big' : c >= 2 ? 'cluster' : 'single';
  // Cars: lift multiplier for the toss and how many may be thrown at once.
  out.toss = 1 + 0.9 * level;
  // Breakable street props cleared at most, and the reach they clear in.
  out.props = Math.round(4 + 20 * level);
  out.propReach = out.radius * 0.8;
  // Seconds the smoke column keeps feeding, and how high the cap forms (m).
  out.columnT = 2.5 + 6.5 * level;
  out.capY = 6 + 26 * level;
  return out;
}

// Extra particles of the merged blast on top of the plain blast layers, by
// level (0..1) and graphics quality (game.quality: 0.75 is the Low tier, 1
// Normal and up). The Low tier gets half, the floor is 30%. Written into
// `out`; always inside the FX_*_MAX budgets.
export function mineFx(level, quality, out = {}) {
  const l = Math.max(0, Math.min(1, +level || 0));
  const q = Math.max(0.25, Math.min(1, +quality || 1));
  const k = q >= 1 ? 1 : Math.max(0.3, (0.5 * q) / 0.75);
  const on = l > 0 ? 1 : 0;
  out.stem = on * Math.round((6 + 30 * l) * k); // rising column puffs (alpha)
  out.cap = on * Math.round((6 + 34 * l) * k); // mushroom cap puffs (alpha)
  out.skirt = on * Math.round((4 + 20 * l) * k); // ground dust wall (alpha)
  out.core = on * Math.round((3 + 5 * l) * k); // fire billows that read in daylight (alpha)
  out.fire = on * Math.round((3 + 13 * l) * k); // rising fireball (additive)
  out.embers = on * Math.round((6 + 34 * l) * k); // thrown burning bits (additive)
  out.rings = on * (l >= 0.6 ? 3 : 2); // shockwave rings (additive)
  out.chunks = on * Math.round((4 + 20 * l) * k); // dark debris chunks (part pool)
  out.alpha = out.stem + out.cap + out.skirt + out.core;
  out.add = out.fire + out.embers + out.rings + 2 * on;
  return out;
}

// Single-link clusters over the first n points (x[i], z[i]): two mines
// are in one group when they are within `link` m, directly or through
// other mines. Writes the group lead (lowest index of the group) of each
// point into `group` and returns the number of groups. n <= MINE_MAX.
export function clusterMines(x, z, n, link, group) {
  const l2 = link * link;
  for (let i = 0; i < n; i++) group[i] = i;
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        if (group[i] === group[j]) continue;
        const dx = x[i] - x[j], dz = z[i] - z[j];
        if (dx * dx + dz * dz > l2) continue;
        const a = Math.min(group[i], group[j]), b = Math.max(group[i], group[j]);
        for (let k = 0; k < n; k++) if (group[k] === b) group[k] = a;
        changed = true;
      }
    }
  }
  let groups = 0;
  for (let i = 0; i < n; i++) if (group[i] === i) groups++;
  return groups;
}
