// Stunt jumps: ramps on quiet streets and at the airfield dock
// (world/stunts.js). A car or boat that crests a ramp fast enough flies:
// ballistic flight with pitch and roll kept on the vehicle (`air`,
// `airPitch`, `airRoll`), brake for a backflip and steer for a barrel
// roll. On landing the jump is judged (core/stunt.js): air time,
// distance, height, flips and rolls make points and a medal (bronze,
// silver, gold) for that ramp in game.progress.medals. A wreck, a crash
// into a wall, or landing sideways or on the roof scores nothing.
// No money: points and medals only.
//
// Logic runs in node tests. The ramp meshes, map icons and start
// markers are made only when game.scene / game.map exist.
// Docs: docs/SPEC.md "Stunt jumps".
import * as THREE from 'three';
import { cityPatch } from '../render/citypatch.js';
import { generateStuntSpots, rampHeight } from '../world/stunts.js';
import { createAirState, beginAir, stepAir, judgeLanding, medalRank, STUNT_G } from '../core/stunt.js';
import { createMarkers } from '../render/markers.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createGridIndex } from '../core/spatial.js';
import { collideStatic, bodyPush, damageVehicle, impactDamage } from '../entities/vehicle.js';
import { staticTouch } from '../core/contact.js';

export const LAUNCH_VY = 1.6; // m/s climb rate at the crest that throws a craft into the air (about 23 km/h)
export const BAD_LANDING_DAMAGE = 0.3; // share of full health
const MAX_FLIGHT = 12; // s: safety net
// The sides of a ramp (the owner's 0.19.0 report "the ramp is glitching"):
export const SIDE_STEP = 0.45; // m: a ramp's side this far above a craft is a wall to it (a lower one is a step it takes)
export const SIDE_BODY = 0.9; // m: at most this much of a craft's half width is kept out as well
const FALL_EASE = 0.25; // m a step a craft that fell onto a low solid is moved off it
const SIDE_OUT = 2; // m/s a craft whose body reaches in over a side is eased out
const SIDE_TURN = 2.5; // rad/s a craft driving into a side at an angle is turned along it, at most
const DROP_MIN = 0.3; // m: a craft that leaves a ramp higher than this falls to the ground
const CLIMB_MIN = 3; // m/s a craft found below a ramp's surface climbs to it, at least
const CENTER_Y = 0.7; // m: the craft turns about this height in the air
// A hit in the air (carHit, hullHit):
export const AIR_HIT_MIN = 1; // m/s of closing speed: under it a touch is a brush (no crash, the jump still counts)
const AIR_HIT_FULL = 20; // m/s: the full tumble below from here up
const AIR_HIT_ROLL = 2.6, AIR_HIT_PITCH = 2.2; // rad/s the hit rolls the car and dips its struck end
const AIR_YAW_FADE = 0.5; // 1/s: how fast the spin of a hit dies in the air
const HULL_BOUNCE = 0.15, HULL_SLIDE = 0.85; // a boat: share of the closing speed thrown back, of the sliding speed kept
const PUSH = { x: 0, z: 0 };
const MAP_COLOR = '#b48cff';

const cap = (m) => m.charAt(0).toUpperCase() + m.slice(1);

// opts.spots: use these ramps instead of the city's (tests).
export function createStunts(game, opts = {}) {
  const spots = Array.isArray(opts.spots) ? opts.spots : game.city ? generateStuntSpots(game.city) : [];
  const events = game.events;
  const EV = { spot: null, points: 0, medal: null, air: 0, dist: 0, flips: 0, rolls: 0, ok: false, best: false, player: false };
  // The ramps in a grid (core/spatial.js): a craft looks only at the ramps
  // whose reach covers its cell, the same answer as rampAt / groundUnder.
  const rampBox = (i, b) => {
    const sp = spots[i], r = (sp.r > 0 ? sp.r : 0) + SIDE_BODY;
    b.x0 = sp.x - r; b.x1 = sp.x + r; b.z0 = sp.z - r; b.z1 = sp.z + r;
  };
  let rampIndex = createGridIndex(spots.length, rampBox, 64);
  const rampIds = [];
  // The highest ramp under (x, z): where a mission's pad runs into its ramp
  // (C4's pier deck) the craft climbs the ramp. Ramps that do not overlap
  // give the same answer as before.
  function rampNear(x, z, water) {
    rampIndex.near(x, z, 0, rampIds);
    let best = null, bh = 0;
    for (let j = 0; j < rampIds.length; j++) {
      const sp = spots[rampIds[j]];
      if (sp.water !== water) continue;
      const dx = x - sp.x, dz = z - sp.z;
      if (dx * dx + dz * dz > sp.r * sp.r) continue;
      const y = rampHeight(sp, x, z);
      if (y > bh) { bh = y; best = sp; }
    }
    return best;
  }
  function groundNear(x, z, water) {
    rampIndex.near(x, z, 0, rampIds);
    let h = 0;
    for (let j = 0; j < rampIds.length; j++) {
      const sp = spots[rampIds[j]];
      if (sp.water !== water) continue;
      const dx = x - sp.x, dz = z - sp.z;
      if (dx * dx + dz * dz > sp.r * sp.r) continue;
      const y = rampHeight(sp, x, z);
      if (y > h) h = y;
    }
    return h;
  }

  // ---- map icons, start markers and ramp meshes (browser only) ----
  const marks = spots.map((s) => ({ x: s.x, z: s.z, type: 'stunt', color: MAP_COLOR, label: s.name }));
  if (game.map && game.map.addMarker) for (const m of marks) game.map.addMarker(m);
  let markers = null, root = null;
  if (game.scene) {
    const seaY = game.seaY ?? -0.6;
    markers = createMarkers(game.scene, { seaY, maxStarts: spots.length, slots: 0 });
    const C = { type: 'stunt', start: { x: 0, z: 0, y: 0 } };
    spots.forEach((s, i) => {
      // A street event's jump ramp has its violet gate 95 m before it: no pillar of its own.
      if (s.event) return;
      // Beside the ramp, so the pillar never hides the jump.
      const side = s.width / 2 + 2.5;
      C.start.x = s.x - s.az * side;
      C.start.z = s.z + s.ax * side;
      C.start.y = s.water ? seaY + 0.1 : 0;
      markers.showStart(i, C, 1.8);
    });
    root = buildRamps(game.scene, spots, seaY);
  }

  const toast = (text, t = 2.2) => { if (game.hud && game.hud.toast) game.hud.toast(text, t); };

  function award(v, r, spot) {
    const prog = game.progress;
    let best = false;
    // A story mission's ramp (addSpot with spot.mission) scores but keeps no medal of its own.
    if (r.medal && prog && prog.medals && !spot.mission) {
      const prev = prog.medals[spot.id] || null;
      if (medalRank(r.medal) > medalRank(prev)) {
        prog.medals[spot.id] = r.medal;
        best = true;
      }
    }
    let label = spot.name + (r.medal ? '  ' + cap(r.medal) : '') + '  ' + r.air.toFixed(1) + ' s';
    if (r.flips) label += r.flips > 1 ? '  ' + r.flips + ' flips' : '  flip';
    if (r.rolls) label += r.rolls > 1 ? '  ' + r.rolls + ' rolls' : '  roll';
    const sc = game.score;
    if (sc && sc.add) {
      sc.add(r.points, label, v.x, v.z, true);
      if (sc.recordCourse) sc.recordCourse(spot.id, r.points);
    } else toast(label + '  +' + r.points);
    EV.best = best;
    if (best && events) events.emit('progress');
  }

  function land(v, ground) {
    const st = v.air;
    st.on = false;
    const r = judgeLanding(st, !!v.wrecked);
    v.y = ground;
    v.vy = 0;
    v.airPitch = 0;
    v.airRoll = 0;
    v.heading = st.heading;
    v.rampH = ground;
    v.stuntRamp = ground > 0;
    v.meshDirty = true;
    // A jolt in the springs on touchdown.
    if (Number.isFinite(v.pitchV)) v.pitchV -= Math.min(2, 0.4 + Math.abs(st.vy) * 0.15);
    if (v.suspension !== undefined) v.suspension = Math.max(v.suspension || 0, Math.min(1, Math.abs(st.vy) / 10));
    const player = !!game.player && v === game.player.vehicle;
    if (!r.ok && !r.tipped && !v.wrecked) {
      // It hit something in the air and came down on its wheels: the hit took its toll
      // there (carHit). It keeps the speed it lands with and drives on.
      if (player) toast('Crashed: no points', 1.8);
    } else if (!r.ok) {
      v.vx *= 0.35;
      v.vz *= 0.35;
      const hp = (v.spec && v.spec.health) || 0;
      if (game.combat && game.combat.damage && hp > 0 && !v.wrecked) game.combat.damage(v, hp * BAD_LANDING_DAMAGE, null, 'ram');
      if (player) toast(r.upsideDown ? 'Landed on the roof: no points' : 'Bad landing: no points', 1.8);
    } else if (player && r.points > 0) {
      award(v, r, st.spot);
    }
    if (events) {
      EV.spot = st.spot;
      EV.points = r.points;
      EV.medal = r.medal;
      EV.air = r.air;
      EV.dist = r.dist;
      EV.flips = r.flips;
      EV.rolls = r.rolls;
      EV.ok = r.ok;
      EV.player = player;
      if (!player) EV.best = false;
      events.emit('stunt', EV);
      EV.best = false;
    }
  }

  function launch(v, spot, vy) {
    if (!v.air) v.air = createAirState();
    const st = v.air;
    const dir = v.vx * spot.ax + v.vz * spot.az;
    const fwd = v.vx * Math.cos(v.heading) + v.vz * Math.sin(v.heading);
    // A mission ramp's boost (mercy: the speed needed drops) throws the craft as if it came faster.
    const k = spot.boost > 0 ? spot.boost : 1;
    // Nose up the slope; a car going up backwards tips the other way.
    beginAir(st, v.x, v.y || 0, v.z, v.vx * k, vy * k, v.vz * k, fwd >= 0 ? spot.angle : -spot.angle, 0);
    st.spot = spot;
    st.heading = v.heading;
    st.dir = dir;
    v.stuntRamp = true;
  }

  // A car in the air against the solids around it (the owner, 2026-12-25:
  // off a ramp into a tree "you just pause in the air and fall down"; the
  // flight took four fifths of its speed a step, with no bounce, no turn
  // and no sound of its own). Now the hit is the street's own
  // (vehicle.js collideStatic: the whole body, the bounce off the
  // contact, the spin of an off-center hit, props that shear), and the
  // car flies on with what the hit left it: a glancing tree turns it and
  // lets it by, a square one throws it back a little, nose down. One hit
  // makes one 'vehicleImpact' (the crash sound, the camera kick) and the
  // damage of its closing speed.
  function carHit(v, st, col, y0) {
    const sx = st.vx, sz = st.vz;
    v.x = st.x; v.z = st.z;
    v.vx = sx; v.vz = sz;
    v.heading = st.heading;
    v.yawRate = st.wy;
    let close = 0;
    if (!st.easing) {
      // What stands beside it: solids as tall as the higher of this step's two heights.
      v.y = y0 > st.y ? y0 : st.y;
      close = collideStatic(v, col);
    }
    v.y = st.y;
    // Coming down onto a low solid it was clear above a step ago (a planter, a low
    // wall): it is eased off it (FALL_EASE a step), not put beside it in one step
    // (1.4 m in the burn-in soak). That crash takes its speed once.
    if (st.easing || st.y < y0) {
      const d = bodyPush(v, col, st.y, PUSH);
      if (d > 0) {
        const k = d > FALL_EASE ? FALL_EASE / d : 1;
        v.x += PUSH.x * k;
        v.z += PUSH.z * k;
        if (!st.easing) {
          st.easing = true;
          v.vx *= 0.2;
          v.vz *= 0.2;
        }
        st.crashed = true;
      } else st.easing = false;
    }
    if (close > 0) {
      const turned = v.yawRate - st.wy;
      st.wy = v.yawRate;
      if (close > AIR_HIT_MIN) {
        st.crashed = true;
        const k = close < AIR_HIT_FULL ? close / AIR_HIT_FULL : 1;
        // It rolls away from the side that was struck and the struck end dips.
        const side = turned > 0.05 ? 1 : turned < -0.05 ? -1 : v.id % 2 ? 1 : -1;
        const fwd = sx * Math.cos(st.heading) + sz * Math.sin(st.heading);
        st.wr += side * AIR_HIT_ROLL * k;
        st.wp -= (fwd >= 0 ? 1 : -1) * AIR_HIT_PITCH * k;
        // A hit that stops it stops its climb as well.
        if (st.vy > 0) {
          const was = sx * sx + sz * sz;
          const keep = was > 0 ? Math.sqrt((v.vx * v.vx + v.vz * v.vz) / was) : 1;
          st.vy *= keep < 1 ? 0.3 + 0.7 * keep : 1;
        }
        if (!v.wrecked) damageVehicle(v, impactDamage(close), 'crash', null);
        v.impact = close;
        if (events && staticTouch(v, game.time || 0, close)) events.emit('vehicleImpact', v, close);
      }
    }
    st.x = v.x; st.z = v.z;
    st.vx = v.vx; st.vz = v.vz;
  }

  // A boat (or a craft with no body size) in the air: one circle. It
  // bounces off what it meets and slides along it; it used to lose four
  // fifths of its speed a step there.
  function hullHit(v, st, col, y0) {
    const r = (v.radius || 2) * 0.5;
    let res = col.resolveCircle(st.x, st.z, r, st.y);
    // A prop that gives way (a bench, a fence, a sign) gives way to a craft in the air as
    // it does to one on the street: it used to stop a falling car like a wall.
    for (let tries = 0; tries < 3 && res.brk && col.breakShape; tries++) {
      const b = res.brk;
      if (b.brk.car || !(Math.sqrt(st.vx * st.vx + st.vz * st.vz) > b.brk.breakSpeed)) break;
      col.breakShape(b, st.vx, st.vz, v);
      const keep = 1 - (b.brk.slow || 0);
      st.vx *= keep;
      st.vz *= keep;
      v.propHits = (v.propHits || 0) + 1;
      res = col.resolveCircle(st.x, st.z, r, st.y);
    }
    if (res.x === st.x && res.z === st.z) {
      st.easing = false;
      return;
    }
    if (!st.easing && st.y < y0 && !col.resolveCircle(st.x, st.z, r, y0).hit) {
      st.easing = true;
      st.vx *= 0.2;
      st.vz *= 0.2;
    }
    let ex = res.x - st.x, ez = res.z - st.z;
    const d = Math.sqrt(ex * ex + ez * ez);
    if (st.easing) {
      if (d > FALL_EASE) {
        ex *= FALL_EASE / d;
        ez *= FALL_EASE / d;
      }
    } else if (d > 0) {
      const nx = ex / d, nz = ez / d;
      const vn = st.vx * nx + st.vz * nz;
      if (vn < 0) {
        const close = -vn;
        const tx = -nz, tz = nx;
        const vt = (st.vx * tx + st.vz * tz) * HULL_SLIDE;
        st.vx = tx * vt + nx * close * HULL_BOUNCE;
        st.vz = tz * vt + nz * close * HULL_BOUNCE;
        v.impact = close;
        if (events && close > AIR_HIT_MIN && staticTouch(v, game.time || 0, close)) events.emit('vehicleImpact', v, close);
      }
    }
    st.x += ex;
    st.z += ez;
    st.crashed = true;
  }

  function stepFlight(v, dt) {
    const st = v.air;
    const p = game.player;
    let inP = 0, inR = 0;
    if (p && v === p.vehicle && game.input) {
      const inp = game.input;
      if ((+inp.brake || 0) > 0.3) inP = 1;
      const s = +inp.steer || 0;
      if (s > 0.35) inR = 1;
      else if (s < -0.35) inR = -1;
    }
    const y0 = st.y;
    stepAir(st, dt, inP, inR);
    // Walls, trees and buildings taller than the craft's height are hit, not flown through.
    const col = v.kind === 'boat' ? game.waterCollision : game.collision;
    if (col && col.resolveCircle) {
      if (v.kind === 'car' && v.spec && v.spec.width > 0 && v.spec.length > 0) carHit(v, st, col, y0);
      else hullHit(v, st, col, y0);
    }
    // The spin a hit gave it carries on through the air and fades slowly.
    if (st.wy) {
      st.heading += st.wy * dt;
      st.wy *= 1 - AIR_YAW_FADE * dt;
      if (st.wy < 0.01 && st.wy > -0.01) st.wy = 0;
    }
    v.x = st.x;
    v.z = st.z;
    v.y = st.y;
    v.vy = st.vy;
    v.vx = st.vx;
    v.vz = st.vz;
    v.heading = st.heading;
    v.yawRate = st.wy; // it lands still turning
    v.speed = st.vx * Math.cos(st.heading) + st.vz * Math.sin(st.heading);
    v.airPitch = st.pitch;
    v.airRoll = st.roll;
    v.asleep = false;
    v.meshDirty = true;
    const ground = groundNear(st.x, st.z, v.kind === 'boat');
    if ((st.y <= ground && st.vy < 0) || st.t > MAX_FLIGHT) land(v, ground);
  }

  // A craft that left a ramp's top or slope over its side: it falls to
  // the ground (it used to be put there in one step). Leaving over the
  // foot of a slope is a step of a few cm, as before.
  function offRamp(v, water, dt) {
    if (!v.stuntRamp) return;
    if (!water && (v.rampH > DROP_MIN || (v.vy < 0 && v.rampH > 0))) {
      const vy = (v.vy < 0 ? v.vy : 0) - STUNT_G * dt;
      const h = v.rampH + vy * dt;
      if (h > 0) {
        v.vy = vy;
        v.rampH = h;
        v.y = h;
        v.airPitch = 0;
        v.meshDirty = true;
        return;
      }
      // Touchdown: a jolt in the springs.
      if (Number.isFinite(v.pitchV)) v.pitchV -= Math.min(1.2, -vy * 0.15);
      if (v.suspension !== undefined) v.suspension = Math.max(v.suspension || 0, Math.min(1, -vy / 10));
    }
    // Back on the ground.
    if (v.rampH > 0 && !water) v.y = 0;
    if (!water) v.vy = 0;
    v.rampH = 0;
    v.stuntRamp = false;
    v.airPitch = 0;
    v.meshDirty = true;
  }

  // The sides of a ramp are walls: a craft on the ground (or the sea)
  // beside a part of the ramp more than SIDE_STEP above it does not get
  // onto it there (it used to be lifted onto the surface in one step, up to
  // the full height, and dropped as fast on the far side). Its center is
  // held at the side it came from, and while its body reaches in over the
  // side it is eased out. True when a wall held it (it is not on a ramp).
  function sideWall(v, water, y0, dt) {
    rampIndex.near(v.x, v.z, 0, rampIds);
    let held = false;
    const m = v.spec && v.spec.width > 0 ? Math.min(SIDE_BODY, v.spec.width / 2) : SIDE_BODY;
    for (let j = 0; j < rampIds.length; j++) {
      const sp = spots[rampIds[j]];
      if (sp.water !== water) continue;
      const dx = v.x - sp.x, dz = v.z - sp.z;
      const u = dx * sp.ax + dz * sp.az;
      const au = u < 0 ? -u : u;
      if (au >= sp.half) continue;
      const t2 = sp.top / 2;
      const prof = au <= t2 ? sp.height : sp.height * (1 - (au - t2) / sp.slope);
      if (prof - y0 <= SIDE_STEP) continue; // low enough to drive onto
      const lat = -dx * sp.az + dz * sp.ax;
      const al = lat < 0 ? -lat : lat, w2 = sp.width / 2;
      if (al >= w2 + m) continue;
      let side = lat < 0 ? -1 : 1, to;
      if (al < w2) {
        // Inside: only when it came in over the side in this step (a craft
        // put there, or under a ramp that has just appeared, rides it).
        const px = Number.isFinite(v.px) ? v.px : v.x, pz = Number.isFinite(v.pz) ? v.pz : v.z;
        const latP = -(px - sp.x) * sp.az + (pz - sp.z) * sp.ax;
        if (latP > -w2 && latP < w2) continue;
        side = latP < 0 ? -1 : 1;
        to = w2 + 0.01;
      } else {
        to = al + SIDE_OUT * dt;
        if (to > w2 + m) to = w2 + m;
      }
      const d = side * to - lat;
      v.x -= sp.az * d;
      v.z += sp.ax * d;
      // No speed into the wall.
      const vl = (-v.vx * sp.az + v.vz * sp.ax) * side;
      if (vl < 0) {
        v.vx += sp.az * vl * side;
        v.vz -= sp.ax * vl * side;
        // It glances off: a nose that points in at an angle turns along the
        // side (as off a wall), so a car held into it with the gas goes on
        // beside the ramp. Square on, it stands as at any wall.
        const hx = Math.cos(v.heading), hz = Math.sin(v.heading);
        const t = hx * sp.ax + hz * sp.az, n = (-hx * sp.az + hz * sp.ax) * side;
        if (n < 0 && (t > 0.1 || t < -0.1)) {
          const tx = t > 0 ? sp.ax : -sp.ax, tz = t > 0 ? sp.az : -sp.az;
          const turn = (n < -1 ? 1 : -n) * SIDE_TURN * dt;
          v.heading += hx * tz - hz * tx > 0 ? turn : -turn;
        }
      }
      v.meshDirty = true;
      held = true;
    }
    return held;
  }

  function stepCraft(v, dt) {
    if (v.air && v.air.on) {
      stepFlight(v, dt);
      return;
    }
    const water = v.kind === 'boat';
    // The craft's height over the ground (or the sea) as the ramps left it.
    const y0 = v.stuntRamp && v.rampH > 0 ? v.rampH : 0;
    const spot = sideWall(v, water, y0, dt) ? null : rampNear(v.x, v.z, water);
    if (!spot) {
      offRamp(v, water, dt);
      return;
    }
    const t2 = spot.top / 2;
    const uNow = (v.x - spot.x) * spot.ax + (v.z - spot.z) * spot.az;
    const px = Number.isFinite(v.px) ? v.px : v.x, pz = Number.isFinite(v.pz) ? v.pz : v.z;
    const uPrev = (px - spot.x) * spot.ax + (pz - spot.z) * spot.az;
    const aNow = Math.abs(uNow), aPrev = Math.abs(uPrev);
    const along = Math.abs(v.vx * spot.ax + v.vz * spot.az);
    // Cresting the slope onto the top: fast enough, it flies.
    if (aPrev > t2 && aNow <= t2 && !v.wrecked) {
      const vy = along * Math.tan(spot.angle);
      if (vy >= LAUNCH_VY) {
        v.y = spot.height;
        launch(v, spot, vy);
        return;
      }
    }
    // Riding the ramp: the craft follows its surface and tilts on the slopes.
    let h = rampHeight(spot, v.x, v.z);
    // Never up faster than the slope asks at this speed (plus a little): a
    // craft found low on the ramp climbs to its surface, it does not pop up.
    const rise = CLIMB_MIN * dt + along * dt * Math.tan(spot.angle) * 1.5;
    if (h - y0 > rise) h = y0 + rise;
    v.y = h;
    v.rampH = h;
    if (!water) v.vy = 0;
    v.stuntRamp = true;
    let tilt = 0;
    if (aNow > t2 && h > 0) {
      const toCenter = uNow < 0 ? 1 : -1;
      tilt = spot.angle * toCenter * (Math.cos(v.heading) * spot.ax + Math.sin(v.heading) * spot.az);
    }
    v.airPitch = tilt;
    v.airRoll = 0;
    v.meshDirty = true;
  }

  let indexDirty = false;
  const sys = {
    name: 'stunts',
    spots,
    markers: marks,
    /**
     * A story mission's ramp (or landing pad) from world/stunts.js makeSpot,
     * live until removeSpot. No map icon, start pillar or medal; its mesh is
     * the mission's own (render/jobprops.js makeRampTrailer). spot.boost > 0
     * scales the launch (mercy). Returns the spot.
     */
    addSpot(spot) {
      if (!spot || spots.indexOf(spot) >= 0) return spot;
      spot.mission = true;
      spots.push(spot);
      indexDirty = true;
      return spot;
    },
    removeSpot(spot) {
      const i = spot ? spots.indexOf(spot) : -1;
      if (i < 0) return false;
      spots.splice(i, 1);
      indexDirty = true;
      // A craft still in the air off it lands by the ground under it (the spot is only read at launch and landing).
      return true;
    },
    fixedUpdate(dt) {
      const vs = game.vehicles;
      if (!vs || !spots.length) return;
      if (indexDirty || rampIndex.n !== spots.length) { indexDirty = false; rampIndex = createGridIndex(spots.length, rampBox, 64); } // ramps added or removed
      for (let i = 0; i < vs.length; i++) {
        const v = vs[i];
        if (!v || v.removed || v.tossing || (v.kind !== 'car' && v.kind !== 'boat')) continue;
        if (v.asleep && !(v.air && v.air.on)) continue;
        stepCraft(v, dt);
      }
    },
    // After the vehicle meshes are placed (game.js draws them first):
    // turn a flying craft about its center by its air pitch and roll.
    render() {
      if (markers) markers.update(game.time || 0, game.camera ? game.camera.position : null);
      const vs = game.vehicles;
      if (!vs) return;
      for (let i = 0; i < vs.length; i++) {
        const v = vs[i];
        const m = v && v.mesh;
        if (!m) continue;
        if (v.airPitch || v.airRoll) tiltMesh(m, v.heading, v.airPitch || 0, v.airRoll || 0);
        else if (m.rotation.order === 'YZX') m.rotation.order = 'XYZ'; // back to the mesh's own order
      }
    },
    dispose() {
      if (game.map && game.map.removeMarker) for (const m of marks) game.map.removeMarker(m);
      if (root && root.parent) root.parent.remove(root);
    },
  };
  return sys;
}

// Mesh rotation R = Ry(-heading) Rz(pitch) Rx(roll) (order 'YZX'), and
// the position shifted so it turns about a point CENTER_Y up.
export function tiltMesh(m, heading, pitch, roll) {
  if (m.rotation.order !== 'YZX') m.rotation.order = 'YZX';
  m.rotation.set(roll, -heading, pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(pitch), sp = Math.sin(pitch);
  // Up vector after Rz(pitch) Rx(roll): (-cr sp, cr cp, sr), then yaw.
  const lx = -cr * sp, ly = cr * cp, lz = sr;
  const ch = Math.cos(heading), sh = Math.sin(heading);
  m.position.x -= (lx * ch - lz * sh) * CENTER_Y;
  m.position.y += CENTER_Y - ly * CENTER_Y;
  m.position.z -= (lx * sh + lz * ch) * CENTER_Y;
}

// Tabletop ramp meshes: rust-orange deck with pale chevrons and dark side
// rails, baked into one vertex-colored geometry per shape, so a ramp is one
// draw call (it was seven: the street events' jump ramps put more of them in
// view, docs/LOOP.md). Water ramps sit on floats.
function buildRamps(scene, spots, seaY) {
  const root = new THREE.Group();
  root.name = 'stunt-ramps';
  // The city patch with every feature off: one program with the street solids.
  const mat = cityPatch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.15 }));
  const DECK = new THREE.Color(0xb8612f), FRAME = new THREE.Color(0x3a3330), STRIPE = new THREE.Color(0xf2e6c8);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), t = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const part = (geo, color, x = 0, y = 0, z = 0, rz = 0) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (geo.index) geo.dispose();
    g.applyMatrix4(m.compose(t.set(x, y, z), q.setFromEuler(e.set(0, 0, rz)), one));
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = color.r; c[i * 3 + 1] = color.g; c[i * 3 + 2] = color.b; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  };
  const geos = new Map();
  for (const s of spots) {
    const key = [s.slope, s.top, s.height, s.width, s.water].join(':');
    let geo = geos.get(key);
    if (!geo) {
      const t2 = s.top / 2, half = s.half, base = s.water ? -0.7 : 0;
      const sh = new THREE.Shape();
      sh.moveTo(-half, base);
      if (base < 0) sh.lineTo(-half, 0);
      sh.lineTo(-t2, s.height);
      sh.lineTo(t2, s.height);
      sh.lineTo(half, 0);
      if (base < 0) sh.lineTo(half, base);
      sh.closePath();
      const body = new THREE.ExtrudeGeometry(sh, { depth: s.width, bevelEnabled: false });
      body.translate(0, 0, -s.width / 2);
      const parts = [part(body, DECK)];
      // Chevrons on both slopes and dark side rails.
      for (const side of [-1, 1]) {
        for (let k = 0; k < 2; k++) {
          const u = side * (s.top / 2 + s.slope * (0.3 + k * 0.35));
          const y = s.height * (1 - (Math.abs(u) - s.top / 2) / s.slope) + 0.03;
          parts.push(part(new THREE.BoxGeometry(0.7, 0.04, s.width * 0.8), STRIPE, u, y, 0, side * s.angle));
        }
        parts.push(part(new THREE.BoxGeometry(s.half * 2, 0.25, 0.2), FRAME, 0, s.water ? -0.6 : 0.12, side * (s.width / 2 + 0.05)));
      }
      geo = mergeGeometries(parts);
      for (const g of parts) g.dispose();
      geos.set(key, geo);
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(s.x, s.water ? seaY : 0, s.z);
    mesh.rotation.y = -s.heading;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
  scene.add(root);
  return root;
}
