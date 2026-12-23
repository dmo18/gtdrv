// The player on foot: a small circle that walks, sprints, slides along
// walls and shorelines, and can find a craft to climb into. Pure logic.
import { angleDiff, clamp, TAU } from '../core/rng.js';
import { groundFn } from '../world/ground.js';
import { walkSurface } from '../world/landmarkshapes.js';
import { lineOfSight } from '../core/aim.js';
import { pushOutOfRect } from '../world/footprint.js';
import { PLAYER_WALK, PLAYER_RUN } from '../core/realfeel.js';
import { SOFT_Y } from '../world/propsolid.js';
import { rampAt, rampHeight } from '../world/stunts.js';

// m/s at full stick (docs/DESIGN_SB.md 2.5, A1: were 2.4 and 6)
const WALK = PLAYER_WALK;
const SPRINT = PLAYER_RUN;
const ACCEL = 10; // 1/s, how quickly velocity follows the stick
const TURN = 10; // 1/s, how quickly the body faces the travel direction
const DRAIN = 1 / 20; // stamina per second of sprint (about 20 s from full; was 8 s, owner 2026-12-09: the run gave out while RUN was held)
const REGEN = 1 / 5; // stamina per second while not sprinting
const WINDED_UNTIL = 0.25; // after running dry, sprint again above this (once the sprint is asked for afresh)
const SPRINT_BLEND = 6; // 1/s (was 4: the run came in late), how quickly the gait eases between walk and sprint (no 2.5x jump)
const MAG_TAU = 0.06; // s, the stick's magnitude is eased this much, so a thumb's wobble is not a pace wobble
const SLIDE_MIN = 0.7; // sliding along a wall, a post or a car keeps at least this share of the wanted speed (was 0.55)
const SPEED_CAP = SPRINT * 1.2; // reported speed never exceeds this (a push-out is not a run)
const STRIDE_LEN = 1.5; // meters per full walk cycle (two steps)
const STEP_UP = 0.6; // m, the walker steps onto a walkable surface (a landmark stair) this far above or below its feet
const STEP_REACH = 1.5; // m ahead that a surface's edge is looked for
const STEP_CLEAR = 1.6; // m, on such a surface only what stands this far above it is a wall

export function createWalker(x, z, heading = 0) {
  return {
    x, z, y: 0, up: 0, heading, // up: 1 on a walkable landmark surface (y is then its height)
    px: x, pz: z, pheading: heading,
    vx: 0, vz: 0, speed: 0,
    moving: false, sprinting: false,
    stride: 0, radius: 0.35, stamina: 1,
    winded: false, gait: 0,
    mag: 0, // the eased stick magnitude (0..1)
    letGo: false, // the sprint input was let go since running dry (a winded walker runs again only on a fresh ask)
    col: null, // the collision world of the last step (findEnterable)
    // Combat actor fields (docs/COMBAT.md; systems/combat.js runs them).
    team: 'player', hp: 100, maxHp: 100, height: 1.8,
    life: 'ok', lifeT: 0, fade: 0, hitT: 0, kx: 0, kz: 0,
    lastHitBy: null, sinceHit: 99, bonks: 0, bumpBy: null, bumpV: 0,
    arms: null,
    // The rest of combat.js resetActor's fields, declared up front so a
    // respawn, a blast or a stumble never gives the walker a new shape.
    ky: 0, spin: 0, spinV: 0, rag: null, ragDone: false, ragYaw: 0, ragPitch: 0, ragRoll: 0, stumbleT: 0,
  };
}

// A craft the walker meets as its rectangle (a car or a tank on its wheels),
// not as a circle (boats, aircraft).
const PUSH = { x: 0, z: 0, nx: 0, nz: 0, depth: 0 };
export function craftBox(c) {
  const s = c.spec;
  return !!s && (c.kind === 'car' || c.kind === 'tank') && s.length > 0 && s.width > 0 && Number.isFinite(c.heading);
}

function groundAt(world, x, z) {
  const city = world && world.city;
  return !city || !city.isGround || city.isGround(x, z);
}

// Push (x, z) out of every craft body near the ground; writes the spot and
// the last push's outward normal to CP. True when one pushed.
const CP = { x: 0, z: 0, nx: 0, nz: 0 };
function pushCrafts(w, crafts, nx, nz) {
  let pushed = false;
  CP.nx = 0;
  CP.nz = 0;
  for (let i = 0; i < crafts.length; i++) {
    const c = crafts[i];
    if (!c || !(c.y < 2)) continue;
    const ex = nx - c.x, ez = nz - c.z;
    if (ex > 8 || ex < -8 || ez > 8 || ez < -8) continue;
    if (craftBox(c)) {
      const o = pushOutOfRect(nx, nz, w.radius, c.x, c.z, c.heading, c.spec.length / 2, c.spec.width / 2, PUSH);
      if (!(o.depth > 0)) continue;
      // Remember a hit for combat: the car's own speed toward the walker
      // from its middle (never the walker's, docs/PLAN_V3.md 2.3 item 5).
      const ed = Math.sqrt(ex * ex + ez * ez) || 1;
      const closing = (c.vx || 0) * (ex / ed) + (c.vz || 0) * (ez / ed);
      if (closing > w.bumpV) {
        w.bumpBy = c;
        w.bumpV = closing;
      }
      nx = o.x;
      nz = o.z;
      CP.nx = o.nx;
      CP.nz = o.nz;
      pushed = true;
      continue;
    }
    const rr = c.radius * 0.6 + w.radius;
    const d2 = ex * ex + ez * ez;
    if (d2 >= rr * rr) continue;
    const d = Math.sqrt(d2);
    if (d > 1e-6) {
      // Remember a hit for combat: the car's own speed toward the walker
      // (never the walker's, docs/PLAN_V3.md 2.3 item 5).
      const closing = (c.vx || 0) * (ex / d) + (c.vz || 0) * (ez / d);
      if (closing > w.bumpV) {
        w.bumpBy = c;
        w.bumpV = closing;
      }
      CP.nx = ex / d;
      CP.nz = ez / d;
      nx = c.x + CP.nx * rr;
      nz = c.z + CP.nz * rr;
    } else {
      nx = c.x + rr;
      CP.nx = 1;
      CP.nz = 0;
    }
    pushed = true;
  }
  CP.x = nx;
  CP.z = nz;
  return pushed;
}

export function stepWalker(w, controls, dt, world, camHeading = 0) {
  w.px = w.x;
  w.pz = w.z;
  w.pheading = w.heading;
  w.col = (world && world.collision) || null;

  // Knocked down (or getting up): no walking of our own.
  if (w.life && w.life !== 'ok') {
    w.vx = w.vz = w.speed = 0;
    w.moving = false;
    w.sprinting = false;
    return w;
  }

  // Stick to a world direction, relative to the camera.
  let mx = 0, my = 0;
  if (controls) {
    mx = clamp(+controls.moveX || 0, -1, 1);
    my = clamp(+controls.moveY || 0, -1, 1);
  }
  let mag = Math.hypot(mx, my);
  let dx = 0, dz = 0;
  if (mag > 0.05) {
    const c = Math.cos(camHeading), s = Math.sin(camHeading);
    // forward (c, s) * my + right (-s, c) * mx
    dx = (c * my - s * mx) / mag;
    dz = (s * my + c * mx) / mag;
    if (mag > 1) mag = 1;
  } else mag = 0;

  // The pace follows an eased magnitude (the direction stays the stick's):
  // a thumb wobbling a few percent at 20 or 60 touch events a second is a
  // steady pace, not a surge and a lag.
  if (mag > 0) w.mag += (mag - w.mag) * Math.min(1, dt / MAG_TAU);
  else w.mag = 0;
  mag = w.mag > 1 ? 1 : w.mag;

  // Sprint and stamina. Run dry, the walker walks until the sprint is let go
  // and asked for again (the stick eased back off its ring, or RUN lifted):
  // held all along, it walks on steadily instead of running two seconds,
  // stalling one and running again (the owner's "runs, then slows, then
  // runs").
  // A fresh press of RUN is a fresh ask too, even while the stick's ring
  // still asks (owner 2026-12-20, "the run button doesn't do anything": the
  // stick held at full after a long run left the walker winded at a walk,
  // RUN dead, until the thumb lifted).
  const ask = !!(controls && controls.sprint);
  const fresh = !!(controls && typeof controls.pressed === 'function' && controls.pressed('run'));
  if (!ask || fresh) w.letGo = true;
  if (w.winded && w.stamina >= WINDED_UNTIL && w.letGo) w.winded = false;
  const wantSprint = ask && mag > 0.1;
  w.sprinting = wantSprint && !w.winded && w.stamina > 0;
  if (w.sprinting) {
    w.stamina -= DRAIN * dt;
    if (w.stamina <= 0) {
      w.stamina = 0;
      w.winded = true;
      w.letGo = false;
    }
  } else {
    w.stamina = Math.min(1, w.stamina + REGEN * dt);
  }
  // The gait eases between walk and sprint instead of jumping, so a thumb
  // crossing the sprint threshold or running out of breath is a smooth
  // change of pace, never a surge and a stall (H4).
  const gk = Math.min(1, SPRINT_BLEND * dt);
  w.gait += ((w.sprinting ? 1 : 0) - w.gait) * gk;
  // Sprinting is the full run whatever the stick's reach (owner 2026-12-09,
  // "the run button doesn't make him run": RUN held with the thumb half way
  // out ran at 3 m/s, a jog; the stick's own sprint ring is past full anyway).
  const runShare = 1;
  const target = WALK * mag + (SPRINT * runShare - WALK * mag) * w.gait;

  // Smooth acceleration toward the wanted velocity.
  const k = Math.min(1, ACCEL * dt);
  w.vx += (dx * target - w.vx) * k;
  w.vz += (dz * target - w.vz) * k;

  const ox = w.x, oz = w.z;
  let nx = ox + w.vx * dt, nz = oz + w.vz * dt;

  // A walkable landmark surface (world/landmarkshapes.js walkSurface: a
  // stair, a terrace) within a step of the feet is stood on, and only what
  // rises above it is a wall; so is whatever is higher than the feet when
  // the walker steps off its edge. Otherwise everything is a wall (fy 0).
  const wcity = world && world.city;
  let fy = 0;
  if (wcity && wcity.landmarkSites) {
    let s = walkSurface(wcity, nx, nz), reach = STEP_UP;
    // (Its solid edge is boxed on 2 m cells: also looked for a stride
    // ahead, where a stair has risen a little more.)
    if (s < 0 && mag > 0) { s = walkSurface(wcity, nx + dx * STEP_REACH, nz + dz * STEP_REACH); reach = 2 * STEP_UP; }
    if (s >= 0 && Math.abs(s - w.y) <= reach) fy = Math.max(s, w.y) + STEP_CLEAR;
    else if (w.up) fy = w.y + STEP_CLEAR;
  }

  // Static obstacles (from SOFT_Y up: a soft fence, 1 cm of shape, is walked through).
  const cy = fy > SOFT_Y ? fy : SOFT_Y;
  const col = world && world.collision;
  if (col) {
    const r = col.resolveCircle(nx, nz, w.radius, cy);
    nx = r.x;
    nz = r.z;
    if (r.hit && mag > 0) {
      // Slide: keep the sideways part of the wanted move, with a floor so a
      // shallow push into a wall still glides instead of crawling.
      const mx2 = nx - ox, mz2 = nz - oz;
      const wx = dx * target * dt, wz = dz * target * dt;
      const want = Math.hypot(wx, wz);
      const got = Math.hypot(mx2, mz2);
      const nrx = r.nx, nrz = r.nz;
      if (want > 1e-6 && got < want * SLIDE_MIN && (nrx !== 0 || nrz !== 0)) {
        const dn = wx * nrx + wz * nrz;
        let tx = wx - dn * nrx, tz = wz - dn * nrz;
        const tl = Math.hypot(tx, tz);
        if (tl > 1e-6) {
          const sc = (want * SLIDE_MIN) / tl;
          tx *= sc;
          tz *= sc;
          const r2 = col.resolveCircle(ox + tx, oz + tz, w.radius, cy);
          nx = r2.x;
          nz = r2.z;
          if (r2.hit) {
            // A glide that ends against a second solid (a lot car's corner)
            // is pushed out once more, never left inside it.
            const r3 = col.resolveCircle(nx, nz, w.radius, cy);
            nx = r3.x;
            nz = r3.z;
          }
        }
      }
    }
  }

  // Craft bodies (only ones near the ground and nearby). A car or a tank is
  // its rectangle (R6: the walker slides along its side, never into its
  // nose); then the walls again, so a car never pushes the walker into one.
  const crafts = world && world.crafts;
  if (crafts && pushCrafts(w, crafts, nx, nz)) {
    nx = CP.x;
    nz = CP.z;
    // Slide along a car as along a wall (head on into a parked car's end
    // it crawled at a seventh of the pace): keep the sideways part of the
    // wanted move, at least SLIDE_MIN of it.
    if (mag > 0 && (CP.nx !== 0 || CP.nz !== 0)) {
      const wx = dx * target * dt, wz = dz * target * dt;
      const want = Math.hypot(wx, wz);
      const got = Math.hypot(nx - ox, nz - oz);
      if (want > 1e-6 && got < want * SLIDE_MIN) {
        const dn = wx * CP.nx + wz * CP.nz;
        let tx = wx - dn * CP.nx, tz = wz - dn * CP.nz;
        const tl = Math.hypot(tx, tz);
        if (tl > 1e-6) {
          const sc = (want * SLIDE_MIN) / tl;
          tx *= sc;
          tz *= sc;
          // The glide is pushed out of every craft once more, never left in one.
          if (pushCrafts(w, crafts, ox + tx, oz + tz)) {
            nx = CP.x;
            nz = CP.z;
          } else {
            nx = ox + tx;
            nz = oz + tz;
          }
        }
      }
    }
    if (col) {
      const r = col.resolveCircle(nx, nz, w.radius, cy);
      nx = r.x;
      nz = r.z;
    }
  }

  // Walkable ground: slide along edges component-wise. If we already
  // stand off the ground (spawned badly), let any move through.
  if (!groundAt(world, nx, nz) && groundAt(world, ox, oz)) {
    if (groundAt(world, nx, oz)) nz = oz;
    else if (groundAt(world, ox, nz)) nx = ox;
    else {
      nx = ox;
      nz = oz;
    }
  }

  if (!Number.isFinite(nx) || !Number.isFinite(nz)) {
    nx = ox;
    nz = oz;
  }
  w.x = nx;
  w.z = nz;
  // Feet on the ground (curbs, the sea floor at a beach).
  const city = world && world.city;
  const g = city ? groundFn(city) : null;
  const gy = g ? g(nx, nz) : 0;
  let on = 0;
  if (fy > 0) {
    const s = walkSurface(city, nx, nz);
    if (s > gy && Math.abs(s - w.y) <= STEP_UP + 0.2) { w.y = s; on = 1; }
  }
  if (!on && g) w.y = gy;
  w.up = on;
  // Up and over a stunt ramp on land, never through it (D 2026-12-13:
  // "you just go right through the ramp"). w.ramp: the deck height under
  // the feet, 0 off a ramp (game.js lifts the player and the camera).
  w.ramp = 0;
  const ramps = !on && city ? city.rampSpots : null;
  if (ramps && ramps.length) {
    const r = rampAt(ramps, nx, nz, false);
    const rh = r ? rampHeight(r, nx, nz) : 0;
    if (rh > w.y) {
      w.y = rh;
      w.ramp = rh;
    }
  }

  // Velocity is what actually happened, so walls stop the walk cycle.
  if (dt > 0) {
    w.vx = (nx - ox) / dt;
    w.vz = (nz - oz) / dt;
    const sp = Math.hypot(w.vx, w.vz);
    if (sp > SPEED_CAP) {
      w.vx *= SPEED_CAP / sp;
      w.vz *= SPEED_CAP / sp;
    }
  }
  const dist = Math.hypot(nx - ox, nz - oz);
  w.speed = dt > 0 ? Math.min(SPEED_CAP, dist / dt) : 0;
  w.moving = w.speed > 0.2;
  w.stride = (w.stride + (dist / STRIDE_LEN) * TAU) % TAU;

  // Body turns toward the travel direction.
  if (mag > 0) {
    const want = Math.atan2(dz, dx);
    const diff = angleDiff(want, w.heading);
    w.heading = angleDiff(w.heading + diff * Math.min(1, TURN * dt), 0);
  }
  return w;
}

// Nearest craft the walker can reach and climb into, or null. Not one
// on the far side of a fence or a wall (0.13.5: ENTER took the player
// through a garden wall into a car parked behind it, and the step out
// left them on the other side): the collision world is `collision`,
// else the one the walker last stepped in.
// A floating craft is reached from AFLOAT_REACH m further: a boat rides
// off a dock edge or a ramp on its lines and the water between can't be
// walked (D 2026-12-13: walking up to a boat did not get the player in).
export const AFLOAT_REACH = 1.5;
export function findEnterable(w, crafts, maxDist = 3.2, accept = null, collision = null) {
  let best = null, bestD = maxDist;
  if (!crafts) return null;
  const col = collision || w.col;
  for (let i = 0; i < crafts.length; i++) {
    const c = crafts[i];
    if (!c || c.wrecked || c.loanDone || !(Math.abs(c.speed) < 4) || !(c.y < 1.5)) continue; // loanDone: a loaned car handed back stays shut (systems/loaner.js)
    if (accept && !accept(c)) continue;
    const d = Math.hypot(c.x - w.x, c.z - w.z) - c.radius * 0.7 - (afloat(c) ? AFLOAT_REACH : 0);
    if (d < bestD && col && !reachable(col, w, c)) continue;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

// A step out may cross what is under STEP_OVER m (a curb post, a sea
// wall), never a taller fence, hedge or wall: the spot past a garden
// fence beside a parked car shut the player in the yard (0.13.5). From a
// boat's deck the climb is BOAT_STEP_OVER (a pier rail, a dock edge).
export const STEP_OVER = 0.95, BOAT_STEP_OVER = 1.25;

// Nothing over a step between the walker and the craft's center.
// A floating craft (a boat, a seaplane on its floats) is boarded over the
// pier rail like a boat: the seaplane moored beside a pier sat behind the
// rail out of reach (2026-12-10).
const afloat = (c) => c.kind === 'boat' || (c.spec && c.spec.floats === true && c.y < 1.5);
function reachable(col, w, c) {
  const over = afloat(c) ? BOAT_STEP_OVER : STEP_OVER;
  return lineOfSight(col, w.x, over, w.z, c.x, over, c.z);
}

// Where someone stepping out of `craft` should stand. Tries the left
// (driver) side, then right, rear and front. Writes { x, z, ok } to out.
// `extra` m further out on every side (a boat stopped a stride off a dock).
export function exitPosition(craft, world, out = { x: 0, z: 0, ok: false }, extra = 0) {
  const c = Math.cos(craft.heading), s = Math.sin(craft.heading);
  const side = craft.spec.width / 2 + 0.8 + extra;
  const end = craft.spec.length / 2 + 0.8 + extra;
  const col = world && world.collision;
  const over = afloat(craft) ? BOAT_STEP_OVER : STEP_OVER;
  for (let i = 0; i < 4; i++) {
    let ax, az;
    if (i === 0) { ax = s * side; az = -c * side; } // left
    else if (i === 1) { ax = -s * side; az = c * side; } // right
    else if (i === 2) { ax = -c * end; az = -s * end; } // rear
    else { ax = c * end; az = s * end; } // front
    const x = craft.x + ax, z = craft.z + az;
    if (!groundAt(world, x, z)) continue;
    if (col && col.resolveCircle(x, z, 0.35, 0).hit) continue;
    if (col && !lineOfSight(col, craft.x, over, craft.z, x, over, z)) continue;
    out.x = x;
    out.z = z;
    out.ok = true;
    return out;
  }
  out.x = craft.x;
  out.z = craft.z;
  out.ok = false;
  return out;
}
