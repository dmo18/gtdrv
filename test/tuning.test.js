// Full tuning (src/core/tuning.js): the rules, the save, and the cap. A
// maxed car of every tunable class is driven through the band checks of
// test/handling-bands.test.js and test/feel.test.js with the numbers of
// src/entities/handlingbands.js (none of them changed for tuning): it is
// never past the best stock car of its kind, and it stays planted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VEHICLE_SPECS, createVehicle, stepVehicle, setHandlingMode, setHandlingPreset
, LIGHT_MASS } from '../src/entities/vehicle.js';
import {
  BANDS, LAT_SHARE, LAT_TEST_SPEEDS, LAT_G_LINE, ORDINARY_CARS, MODE_BRAKE_DIFF, MODE_STRAIGHT_DIFF, B2, A4_DRIFT, PLANTED, LIFT_OFF, ASK,
  arcadeFactor, curbCircleFt,
} from '../src/entities/handlingbands.js';
import {
  TUNE_STATS, MAX_LEVEL, LEVEL_PRICES, SPOILERS, BUMPERS, TUNE_CAPS, defaultTune, isDefaultTune, sanitizeTune, tunable, tunedSpec, tunedValues,
  stockSpec, figures, fit, levelPrice, kitPrice, statView, kitView, partsOf, kitOf, isBike, levelsKey,
} from '../src/core/tuning.js';
import { defaultProgress, sanitizeProgress, sanitizeLoop } from '../src/core/save.js';
import { feelOf } from '../src/core/feelprofile.js';

const DT = 1 / 60, G = 9.81, MPH = 2.23694, DEG = Math.PI / 180;
const W = {};
const IDS = Object.keys(VEHICLE_SPECS).filter((id) => tunable(id));
const MAX = Object.fromEntries(TUNE_STATS.map((k) => [k, MAX_LEVEL]));
const maxed = (id) => tunedSpec(VEHICLE_SPECS[id], MAX);
const inMode = (mode, fn) => {
  setHandlingMode(mode);
  setHandlingPreset('standard');
  try { return fn(); } finally { setHandlingMode('arcade'); }
};
const inBand = (x, [lo, hi]) => x >= lo && x <= hi;
const ctl = (o) => ({ steer: 0, throttle: 0, brake: 0, handbrake: false, ...o });
function car(spec, u = 0) {
  const v = createVehicle(spec.id, 0, 0, 0);
  v.spec = spec;
  v.vx = v.speed = u;
  return v;
}
function hold(v, c, u) {
  const e = u - v.speed;
  c.throttle = Math.max(0, Math.min(1, e * 0.8 + 0.15));
  c.brake = e < -0.5 ? Math.min(1, -e * 0.3) : 0;
}
function moving(spec, u) {
  const v = car(spec, u), c = ctl({});
  for (let i = 0; i < 60; i++) { hold(v, c, u); stepVehicle(v, c, DT, W); }
  return { v, c };
}
function straight(spec) {
  const v = car(spec), c = ctl({ throttle: 1 });
  let t60 = Infinity, top = 0;
  for (let i = 1; i < 90 * 60; i++) {
    stepVehicle(v, c, DT, W);
    if (t60 === Infinity && v.speed >= 26.82) t60 = i * DT;
    if (v.speed > top) top = v.speed;
  }
  const b = car(spec, 26.82), cb = ctl({ brake: 1 });
  for (let i = 0; i < 1200 && b.speed > 1e-6; i++) stepVehicle(b, cb, DT, W);
  return { t60, top: top * MPH, stop: Math.hypot(b.x, b.z), side: Math.abs(b.z), turn: Math.abs(b.heading) };
}
function latShare(spec, u) {
  const { v, c } = moving(spec, u);
  c.steer = 1;
  let s = 0, n = 0;
  for (let i = 0; i < 60 * 4; i++) {
    hold(v, c, u);
    stepVehicle(v, c, DT, W);
    if (i >= 120) { s += v.yawRate * v.speed; n++; }
  }
  return s / n / G / spec.grip;
}
function r0(spec) {
  const v = car(spec), c = ctl({});
  for (let i = 0; i < 300; i++) { hold(v, c, 2); stepVehicle(v, c, DT, W); }
  c.steer = 1;
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < 60 * 30; i++) {
    hold(v, c, 2);
    stepVehicle(v, c, DT, W);
    if (i > 600) { minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x); minZ = Math.min(minZ, v.z); maxZ = Math.max(maxZ, v.z); }
  }
  return (maxX - minX + maxZ - minZ) / 4;
}
function rearSlipDeg(v) {
  const s = v.spec, cg = Math.min(0.7, Math.max(0.3, s.cgFront || 0.55)), b = s.wheelBase * cg;
  const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
  const vf = v.vx * ch + v.vz * sh, vl = -v.vx * sh + v.vz * ch;
  if (Math.abs(vf) < 3) return 0;
  const deg = Math.atan2(Math.abs(vl - b * v.yawRate), Math.abs(vf)) / DEG;
  // The power slide's own slip is asked for, not lost (owner 2026-12-09, deliberate).
  return v.psOn ? Math.max(0, deg - Math.abs(v.slide) / DEG) : deg;
}
const bodySlip = (v) => {
  const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
  return Math.atan2(-v.vx * sh + v.vz * ch, v.vx * ch + v.vz * sh);
};
// The fleet limits of each kind: the quickest, fastest and shortest-stopping bands.
const bikeIds = IDS.filter((id) => isBike(VEHICLE_SPECS[id])), carIds = IDS.filter((id) => !isBike(VEHICLE_SPECS[id]));
const limits = (ids) => ({
  t60: Math.min(...ids.map((id) => BANDS[id].t60[0])),
  top: Math.max(...ids.map((id) => BANDS[id].top[1])),
  stop: Math.min(...ids.map((id) => BANDS[id].stop[0])),
});
const LIMIT = { car: limits(carIds), bike: limits(bikeIds) };

test('tuning: six parts at levels 0 to 5, prices in points, a body kit; bikes have no drop or kit; service vehicles are not tuned', () => {
  assert.deepEqual(TUNE_STATS, ['engine', 'brakes', 'tires', 'susp', 'weight', 'turbo']);
  assert.equal(MAX_LEVEL, 5);
  assert.equal(LEVEL_PRICES.length, MAX_LEVEL + 1);
  for (let i = 1; i <= MAX_LEVEL; i++) assert.ok(LEVEL_PRICES[i] > LEVEL_PRICES[i - 1]);
  assert.ok(SPOILERS.length >= 3 && BUMPERS.length >= 3 && SPOILERS[0][1] === 0 && BUMPERS[0][1] === 0);
  assert.ok(!tunable('ambulance') && !tunable('firetruck') && !tunable('nope') && tunable('sedan') && tunable('sportbike'));
  assert.deepEqual(partsOf(VEHICLE_SPECS.sportbike), ['engine', 'brakes', 'tires', 'weight', 'turbo']);
  assert.deepEqual(kitOf(VEHICLE_SPECS.streetbike), []);
  assert.deepEqual(partsOf(VEHICLE_SPECS.sedan), TUNE_STATS);
  // Stock levels are the stock spec itself; a tune is one cached copy that keeps the id, the class feel and the body.
  assert.equal(tunedSpec(VEHICLE_SPECS.sedan, defaultTune().lv), VEHICLE_SPECS.sedan);
  const s = tunedSpec(VEHICLE_SPECS.sedan, { ...defaultTune().lv, engine: 3 });
  assert.equal(s, tunedSpec(VEHICLE_SPECS.sedan, { ...defaultTune().lv, engine: 3 }), 'cached');
  assert.equal(s.id, 'sedan');
  assert.equal(s.body, VEHICLE_SPECS.sedan.body);
  assert.equal(feelOf(s), feelOf(VEHICLE_SPECS.sedan));
  assert.equal(stockSpec(s), VEHICLE_SPECS.sedan);
  assert.ok(Math.abs(s.power / VEHICLE_SPECS.sedan.power - 1.18) < 1e-9);
  assert.equal(levelsKey(MAX), '555555');
  // A heavy vehicle never drops under the light-vehicle lock line.
  assert.ok(maxed('truck').mass > LIGHT_MASS && maxed('citybus').mass > LIGHT_MASS);
});

test('tuning: buying levels and kit parts, refunds none, a level bought stays bought', () => {
  const t = defaultTune();
  let pts = 30000;
  const spend = (p) => (p <= pts ? ((pts -= p), true) : false);
  assert.equal(levelPrice(t, 'engine', 2), LEVEL_PRICES[1] + LEVEL_PRICES[2]);
  let r = fit(t, 'engine', 2, spend);
  assert.ok(r.ok && r.charged === 12000 && t.lv.engine === 2 && t.top.engine === 2);
  r = fit(t, 'engine', 0, spend);
  assert.ok(r.ok && r.charged === 0 && t.lv.engine === 0 && t.top.engine === 2, 'back to stock is free');
  r = fit(t, 'engine', 2, spend);
  assert.ok(r.ok && r.charged === 0, 'levels bought are free again');
  r = fit(t, 'engine', 5, spend);
  assert.ok(!r.ok && r.reason === 'poor' && t.lv.engine === 2 && pts === 18000);
  assert.equal(fit(t, 'engine', 2, spend).reason, 'same');
  assert.equal(fit(t, 'engine', 6, spend).reason, 'bad');
  assert.equal(fit(t, 'nitro', 1, spend).reason, 'bad');
  r = fit(t, 'spoiler', 2, spend);
  assert.ok(r.ok && r.charged === SPOILERS[2][1] && t.spoiler === 2);
  assert.equal(kitPrice(t, 'spoiler', 2), 0);
  assert.ok(fit(t, 'spoiler', 0, spend).ok && fit(t, 'spoiler', 2, spend).charged === 0);
  // The view: the button and the figures before and after.
  const v = statView(VEHICLE_SPECS.sedan, t, 'engine', 3, 1e9);
  assert.equal(v.action.label, 'BUY 15,000');
  assert.equal(statView(VEHICLE_SPECS.sedan, t, 'engine', 3, pts).action.enabled, false, 'short of points');
  assert.ok(v.action.enabled);
  assert.equal(v.rows[0].label, 'Power');
  assert.ok(v.rows.every((row) => row.better >= 0), 'more engine is never worse');
  assert.ok(v.rows.some((row) => row.better > 0));
  assert.equal(statView(VEHICLE_SPECS.sedan, t, 'engine', 2, pts).action.label, 'FITTED');
  assert.equal(statView(VEHICLE_SPECS.sedan, t, 'engine', 5, 0).action.enabled, false);
  assert.equal(kitView(t, 'bumper', 1, pts).action.label, 'BUY 4,000');
  assert.ok(!isDefaultTune(t));
});

test('tuning: kept per car class in the save; old saves load with none; junk is dropped', () => {
  const p = defaultProgress();
  assert.deepEqual(p.loop.tunes, {});
  // A save from before tuning (no tunes field) loads with an empty table.
  const old = JSON.parse(JSON.stringify(p));
  delete old.loop.tunes;
  assert.deepEqual(sanitizeProgress(old).loop.tunes, {});
  const good = { lv: { engine: 3, brakes: 1, tires: 0, susp: 5, weight: 2, turbo: 4 }, top: { engine: 4, brakes: 1, tires: 2, susp: 5, weight: 2, turbo: 4 }, spoiler: 2, bumper: 1, kitOwn: 4 | 32 };
  const loop = sanitizeLoop({ tunes: { sedan: good, ambulance: good, nope: good, __proto__: good, sports: { lv: { engine: 9, brakes: -1, tires: 1.5, turbo: '3' }, spoiler: 7 } } });
  assert.deepEqual(Object.keys(loop.tunes), ['sedan'], 'only tunable classes; a stock tune is not kept');
  assert.deepEqual(loop.tunes.sedan, good);
  const fixed = sanitizeTune({ lv: { engine: 4 }, top: { engine: 1 }, spoiler: 3 });
  assert.equal(fixed.top.engine, 4, 'a fitted level counts as bought');
  assert.ok(fixed.kitOwn & (1 << 3), 'a fitted spoiler counts as bought');
  for (const junk of [null, 3, 'x', [1]]) assert.deepEqual(sanitizeTune(junk), defaultTune());
  // Round trip through JSON.
  const q = defaultProgress();
  q.loop.tunes.sedan = good;
  assert.deepEqual(sanitizeProgress(JSON.parse(JSON.stringify(q))).loop.tunes.sedan, good);
});

test('tuning cap: every maxed car is better than stock and never past the best stock car of its kind', () => {
  for (const id of IDS) {
    const st = VEHICLE_SPECS[id], s = maxed(id), c = TUNE_CAPS[isBike(st) ? 'bike' : 'car'];
    assert.ok(s.power >= st.power && s.maxSpeed >= st.maxSpeed && s.mass <= st.mass && s.grip >= st.grip, id);
    assert.ok(s.power / s.mass <= Math.max(c.pw, st.power / st.mass) + 1e-9, `${id} power to weight`);
    assert.ok(s.maxSpeed <= Math.max(c.top, st.maxSpeed) + 1e-9 && s.grip <= Math.max(c.grip, st.grip) + 1e-9, id);
    assert.ok(s.gripLong <= Math.max(c.long, st.gripLong || st.grip * 1.08) + 1e-9, id);
    assert.ok(s.steerMax === st.steerMax && s.wheelBase === st.wheelBase && s.lockRate === st.lockRate, `${id}: the steering is untouched`);
    const tv = tunedValues(st, MAX);
    assert.equal(tv.power, s.power);
  }
  // The slow cars gain the most.
  assert.ok(maxed('sedan').power / VEHICLE_SPECS.sedan.power > 1.4);
  assert.ok(maxed('sports').power / VEHICLE_SPECS.sports.power < maxed('sedan').power / VEHICLE_SPECS.sedan.power);
});

test('tuning cap, measured: a maxed car stays inside the fleet bands in both modes (0-60, top, 60-0, straight stop, same in both modes)', () => {
  const rows = [];
  const res = {};
  for (const mode of ['arcade', 'sim']) {
    inMode(mode, () => {
      for (const id of IDS) {
        const st = VEHICLE_SPECS[id], s = maxed(id), lim = LIMIT[isBike(st) ? 'bike' : 'car'], m = straight(s), m0 = straight(st), tag = `${mode} ${id}`;
        (res[id] = res[id] || {})[mode] = m;
        assert.ok(m.t60 >= lim.t60, `${tag} 0-60 ${m.t60.toFixed(2)} s under the quickest band ${lim.t60}`);
        assert.ok(m.top <= lim.top, `${tag} top ${m.top.toFixed(1)} mph over ${lim.top}`);
        assert.ok(m.stop >= lim.stop, `${tag} stop ${m.stop.toFixed(1)} m under ${lim.stop}`);
        assert.ok(m.t60 <= m0.t60 + 1e-9 && m.stop <= m0.stop + 1e-9 && m.top >= m0.top - 0.5, `${tag} no worse than stock: 0-60 ${m0.t60} > ${m.t60}, stop ${m0.stop} > ${m.stop}, top ${m0.top} > ${m.top}`);
        assert.ok(m.turn < B2.deg * DEG && m.side < B2.side, `${tag} straight stop`);
        if (mode === 'arcade' && (id === 'sedan' || id === 'sports' || id === 'pickup' || id === 'streetbike')) rows.push(`${id} 0-60 ${m0.t60.toFixed(1)}>${m.t60.toFixed(1)} s, top ${m0.top.toFixed(0)}>${m.top.toFixed(0)} mph, 60-0 ${m0.stop.toFixed(1)}>${m.stop.toFixed(1)} m`);
      }
    });
  }
  for (const id of IDS) {
    const a = res[id].arcade, s = res[id].sim;
    assert.ok(Math.abs(a.t60 / s.t60 - 1) <= MODE_STRAIGHT_DIFF && Math.abs(a.top / s.top - 1) <= MODE_STRAIGHT_DIFF, `${id} straight line the same in both modes`);
    assert.ok(Math.abs(a.stop / s.stop - 1) <= MODE_BRAKE_DIFF, `${id} stop the same in both modes`);
  }
  console.log(`# maxed: ${rows.join('; ')}`);
});

test('tuning cap, measured: steady grip on full lock in band, ordinary cars on the Arcade line, circle unchanged, hands off runs true', () => {
  for (const mode of ['arcade', 'sim']) {
    inMode(mode, () => {
      for (const id of IDS) {
        const s = maxed(id);
        for (const u0 of LAT_TEST_SPEEDS) {
          const u = u0 === 30 && s.maxSpeed < 36 ? 0.8 * s.maxSpeed : u0;
          const k = latShare(s, u), f = mode === 'arcade' ? arcadeFactor(u, s) : 1;
          assert.ok(inBand(k / f, LAT_SHARE), `${mode} ${id} at ${u.toFixed(1)} m/s: ${(k / f).toFixed(3)} of the curve`);
          if (mode === 'arcade' && ORDINARY_CARS.includes(id)) assert.ok(inBand(k * s.grip, LAT_G_LINE), `arcade ${id} ${(k * s.grip).toFixed(3)} g, line ${LAT_G_LINE}`);
        }
        if (mode === 'sim') {
          const rs = r0(s);
          if (BANDS[id].circle) assert.ok(inBand(curbCircleFt(s, rs), BANDS[id].circle), `${id} circle ${curbCircleFt(s, rs).toFixed(1)} ft`);
          else assert.ok(inBand(rs, BANDS[id].r0), `${id} r0 ${rs.toFixed(2)} m`);
        }
        // A4: hands off at 30 m/s (or 0.8 of the top) runs true.
        const u = Math.min(30, 0.8 * s.maxSpeed), { v, c } = moving(s, u);
        const z0 = v.z;
        for (let i = 0; i < 300; i++) { hold(v, c, u); stepVehicle(v, c, DT, W); }
        assert.ok(Math.abs(v.z - z0) < A4_DRIFT, `${mode} ${id} drift ${Math.abs(v.z - z0).toFixed(3)} m`);
      }
    });
  }
});

test('tuning cap, measured: the player\'s full wheel stays planted and a lift-off at 80 mph never snaps (Arcade)', () => {
  inMode('arcade', () => {
    for (const id of IDS) {
      const s = maxed(id);
      for (const mph of [30, 70, 100]) {
        const u = Math.min(mph / MPH, s.maxSpeed * 0.98), v = car(s, u), c = ctl({ steerShape: true });
        for (let i = 0; i < 30; i++) { hold(v, c, u); stepVehicle(v, c, DT, W); }
        c.steer = 1;
        let slip = 0;
        for (let i = 0; i < 60; i++) { hold(v, c, u); stepVehicle(v, c, DT, W); slip = Math.max(slip, rearSlipDeg(v)); }
        assert.ok(slip < PLANTED.slipDeg, `${id} at ${mph} mph: rear slip ${slip.toFixed(2)} deg`);
      }
      const u = LIFT_OFF.mph / MPH;
      if (s.maxSpeed < u + 1) continue;
      const { v, c } = moving(s, u);
      c.steer = LIFT_OFF.share / ASK.arcade;
      for (let i = 0; i < 180; i++) { hold(v, c, u); stepVehicle(v, c, DT, W); }
      const y0 = v.yawRate;
      c.throttle = 0; c.brake = 0;
      let yMax = y0, bMax = 0;
      for (let i = 0; i < 120; i++) { stepVehicle(v, c, DT, W); yMax = Math.max(yMax, v.yawRate); bMax = Math.max(bMax, Math.abs(bodySlip(v))); }
      assert.ok(yMax / y0 - 1 <= LIFT_OFF.yawRise.arcade, `${id} lift-off yaw rose ${((yMax / y0 - 1) * 100).toFixed(0)} %`);
      assert.ok(bMax < LIFT_OFF.slipDeg.arcade * DEG, `${id} lift-off body slip ${(bMax / DEG).toFixed(1)} deg`);
    }
  });
});

test('tuning: the figures on the screen come from the model and are steady', () => {
  const a = figures(VEHICLE_SPECS.sedan), b = figures(maxed('sedan'));
  assert.equal(a, figures(VEHICLE_SPECS.sedan), 'cached per spec');
  assert.ok(a.t60 > 6.5 && a.t60 < 8.5, `stock sedan 0-60 ${a.t60}`);
  assert.ok(b.t60 < a.t60 && b.stop < a.stop && b.hp > a.hp && b.lb < a.lb && b.roll < a.roll && b.ride > 0 && a.ride === 0);
  // Deterministic: a fresh copy of the same numbers measures the same.
  const copy = Object.assign({}, maxed('sedan'));
  assert.deepEqual({ ...figures(copy) }, { ...b });
  // Nothing in the figures run leaks to the handling mode or the car list.
  assert.equal(createVehicle('sedan', 0, 0, 0).spec, VEHICLE_SPECS.sedan);
});
