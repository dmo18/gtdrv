// Sticky mines (docs/ARMS.md section 1): the proof in the running game.
// Run: npm run seen -- mines
//   - the mine is locked until bought (wallet), then thrown for real
//     (combat.fire, the same call the FIRE button makes);
//   - 1, 3, 8 and 12 mines at a parked car beside a building, each at a
//     fresh spot; DETONATE with the V key;
//   - numbers per count: blast radius, cars thrown, props cleared, frame
//     time (step + draw) before and during the blast, draw calls, programs,
//     particles; the 12 mine blast again on the Low tier;
//   - the DETONATE button: shown only with mines out, live count, 44 px or
//     more, no overlap with another button at the three phone sizes;
//   - pictures per count from where the player stands (safe distance).
import { MINE_MAX, mineRadius, mineSafe } from '../../src/core/mines.js';

export const item = 'mines';
const ALL = [1, 3, 8, MINE_MAX];
const SIZES = [[780, 360], [748, 285], [690, 280]];
const MAX_PROGRAMS = 60; // docs/PERF.md

// Spots: a street with a building 8 to 16 m to one side and 80 m of clear
// street behind, at least 150 m apart. Returns [{x, z, ux, uz, nx, nz, wall}].
const findSpots = (page, want) => page.evaluate((want) => {
  const g = window.__rw, c = g.city, col = g.collision, N = c.nodes, out = [];
  const sp = g.player;
  const edges = c.edges.filter((e) => !e.bridge && !e.ped && e.length > 60).map((e) => ({ e, d: Math.hypot((N[e.a].x + N[e.b].x) / 2 - sp.x, (N[e.a].z + N[e.b].z) / 2 - sp.z) })).sort((a, b) => a.d - b.d);
  for (const { e } of edges) {
    if (out.length >= want) break;
    const a = N[e.a], b = N[e.b];
    const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
    const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
    if (out.some((o) => Math.hypot(o.x - mx, o.z - mz) < 150)) continue;
    if (c.inBuilding && c.inBuilding(mx, mz)) continue;
    for (const s of [1, -1]) {
      const nx = -uz * s, nz = ux * s;
      const wall = col.raycast(mx, mz, nx, nz, 30);
      const wall2 = col.raycast(mx + ux * 3, mz + uz * 3, nx, nz, 30);
      if (!(wall > 8 && wall < 13) || Math.abs(wall2 - wall) > 1) continue;
      if (!c.inBuilding || !c.inBuilding(mx + nx * (wall + 3), mz + nz * (wall + 3))) continue; // a real building, not a fence
      for (const t of [1, -1]) {
        if (col.raycast(mx, mz, -ux * t, -uz * t, 80) < 79.9) continue;
        out.push({ x: mx, z: mz, ux: ux * t, uz: uz * t, nx, nz, wall });
        break;
      }
      if (out.length && out[out.length - 1].x === mx) break;
    }
  }
  return out;
}, want);

// Throw n mines for real from the spot: every other one at the car, the
// rest past it at the wall. Returns where they stuck.
const throwMines = (page, spot, n) => page.evaluate(([s, n]) => {
  const g = window.__rw, w = g.player.walker;
  const car = g.debug.spawnCar('sedan', s.x + s.nx * (s.wall - 3.2), s.z + s.nz * (s.wall - 3.2), Math.atan2(s.uz, s.ux));
  const row = [];
  for (let k = 1; k <= 6; k++) row.push(g.debug.spawnCar(k % 2 ? 'sedan' : 'pickup', s.x + s.ux * (-2 + k * 9) + s.nx * 1.5, s.z + s.uz * (-2 + k * 9) + s.nz * 1.5, Math.atan2(s.uz, s.ux)) || null);
  g.__tick(30, 10);
  w.arms.weapon = 'sticky';
  const live = () => g.combat.stickies.filter((m) => m.active).length;
  // A throw that misses (falls short of sticking) is thrown again, as a player would.
  for (let i = 0, tries = 0; live() < n && tries < n + 8; i++, tries++) {
    const atWall = i % 2 === 1;
    const yaw = Math.atan2(s.nz, s.nx) + (atWall ? (i % 4 === 1 ? 0.42 : -0.42) : ((i >> 1) % 3 - 1) * 0.08);
    const pitch = atWall ? 0.5 : 0.12 + 0.03 * (i % 3);
    w.arms.cool = 0;
    w.heading = w.pheading = yaw;
    g.combat.fire(w, Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch), Math.sin(yaw) * Math.cos(pitch));
    g.__tick(100, 20);
  }
  const st = g.combat.stickies.filter((m) => m.active);
  g.__mine = { car, row: row.filter(Boolean) };
  return { placed: st.length, onCar: st.filter((m) => m.craft === car).length, onWall: st.filter((m) => !m.craft && !m.actor && m.y > 0.4).length, onGround: st.filter((m) => !m.craft && !m.actor && m.y <= 0.4).length, cars: g.__mine.row.length + 1 };
}, [spot, n]);

// The DETONATE button now: shown, size, count on it, overlap with others.
const button = (page) => page.evaluate(() => {
  const g = window.__rw;
  if (g.touch && g.touch.update) g.touch.update(1 / 60);
  g.draw(1, 1 / 60);
  const el = document.querySelector('[data-action="detonate"]');
  if (!el) return { shown: false, w: 0, h: 0, count: '', overlap: -1, close: false };
  const r = el.getBoundingClientRect();
  const shown = !!el.offsetParent && r.width > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none';
  let overlap = 0;
  for (const b of document.querySelectorAll('.rw-btn')) {
    if (b === el || !b.offsetParent) continue;
    const q = b.getBoundingClientRect();
    if (q.width > 0 && r.left < q.right - 0.5 && q.left < r.right - 0.5 && r.top < q.bottom - 0.5 && q.top < r.bottom - 0.5) overlap++;
  }
  const pip = el.querySelector('.rw-pip');
  return { shown, w: Math.round(r.width), h: Math.round(r.height), count: pip ? pip.textContent : '', overlap, close: el.classList.contains('rw-close'), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
});

// n frames of step + draw, timed together (ms each).
const frames = (page, n) => page.evaluate((n) => {
  const g = window.__rw, t = [];
  let maxY = 0, peakA = 0, peakG = 0, peakD = 0;
  for (let i = 0; i < n; i++) {
    const t0 = performance.now();
    g.step(1 / 60);
    g.draw(1, 1 / 60);
    t.push(performance.now() - t0);
    const m = g.__mine;
    if (m) for (const c of [m.car, ...m.row]) maxY = Math.max(maxY, c.y || 0);
    const k = g.combatFx.counts();
    peakA = Math.max(peakA, k.alpha); peakG = Math.max(peakG, k.additive); peakD = Math.max(peakD, k.debris);
  }
  const s = t.slice().sort((a, b) => a - b);
  return { median: +s[s.length >> 1].toFixed(2), worst: +s[s.length - 1].toFixed(2), maxY: +maxY.toFixed(2), peakA, peakG, peakD };
}, n);

const tag = (n) => (n === MINE_MAX ? 'max' : String(n));

export async function run(h) {
  const page = h.page;
  const numbers = {};
  let pass = true;
  const need = (ok, why) => { if (!ok) { pass = false; console.log('  FAIL ' + why); } };
  await h.steps(60, 10);
  await page.evaluate(() => { const g = window.__rw; g.input.press('enter'); g.__tick(60, 8); g.input.release('enter'); g.__tick(30, 8); });

  // Locked until bought.
  const lock = await page.evaluate(() => {
    const g = window.__rw, w = g.player.walker;
    const before = g.wallet.weaponLocked('sticky');
    const picked = g.combat.pickWeapon('sticky');
    const shop = !!g.wallet.open;
    if (g.wallet.closeShop) g.wallet.closeShop();
    const b0 = g.wallet.balance;
    g.progress.wallet.grant += 100000; g.wallet.buy('weapon-sticky'); // no starting points since the launch plan
    return { before, picked, shop, price: b0 - g.wallet.balance, after: g.wallet.weaponLocked('sticky'), pickedAfter: g.combat.pickWeapon('sticky'), weapon: w.arms.weapon, mode: g.player.mode };
  });
  numbers.lockedBeforeBuying = lock.before ? 1 : 0;
  numbers.pickRefusedWhileLocked = lock.picked ? 0 : 1;
  numbers.price = lock.price;
  numbers.lockedAfterBuying = lock.after ? 1 : 0;
  need(lock.before && !lock.picked && lock.price > 0 && !lock.after && lock.weapon === 'sticky', 'lock: ' + JSON.stringify(lock));

  const hidden = await button(page);
  numbers.buttonShownWithNoMines = hidden.shown ? 1 : 0;
  need(!hidden.shown, 'DETONATE hidden with no mines');

  const COUNTS = h.quick ? [MINE_MAX] : ALL;
  const spots = await findSpots(page, COUNTS.length + 1);
  numbers.spots = spots.length;
  need(spots.length >= COUNTS.length, 'spots found: ' + spots.length);
  if (spots.length < COUNTS.length) return { numbers, pass: false };

  // Picture from the player's own camera spot, with the view tilted up at
  // the blast (the player drags the view to do the same).
  const look = async (name, lm) => {
    await page.evaluate(([x, y, z]) => {
      const g = window.__rw;
      g.draw(1, 1 / 60);
      g.camera.lookAt(x, y, z);
      g.camera.updateMatrixWorld(true);
      g.renderer.setRenderTarget(null);
      g.renderer.render(g.scene, g.camera);
    }, [lm.x, 4 + lm.radius * 0.35, lm.z]);
    const p = `docs/preview/seen-${h.item}-${name}.png`;
    await page.screenshot({ path: p });
    h.pics.push(p);
  };
  const blast = async (n, spot, name, low) => {
    await h.at(spot.x, spot.z, Math.atan2(spot.nz, spot.nx));
    if (low) await page.evaluate(() => { window.__rw.quality = 0.75; });
    const placed = await throwMines(page, spot, n);
    numbers[`${name}_placed`] = placed.placed;
    numbers[`${name}_onCar`] = placed.onCar;
    numbers[`${name}_onWall`] = placed.onWall;
    numbers[`${name}_onGround`] = placed.onGround;
    need(placed.placed === n, `${name}: placed ${placed.placed} of ${n}`);
    // Too close here (12 m from the car): the button says so from 3 mines up.
    const near = await button(page);
    numbers[`${name}_buttonCount`] = Number(near.count) || 0;
    numbers[`${name}_closeWarning`] = near.close ? 1 : 0;
    need(near.shown && Number(near.count) === n, `${name}: button ${JSON.stringify(near)}`);
    if (n === MINE_MAX && !low) {
      await h.shot('placed-max');
      for (const [w, hh] of SIZES) {
        await page.setViewportSize({ width: w, height: hh });
        await h.steps(4, 2);
        const b = await button(page);
        numbers[`button_${w}x${hh}_min`] = Math.min(b.w, b.h);
        numbers[`button_${w}x${hh}_overlap`] = b.overlap;
        need(b.shown && Math.min(b.w, b.h) >= 44 && b.overlap === 0 && b.inside, `button at ${w}x${hh}: ${JSON.stringify(b)}`);
      }
      await page.setViewportSize({ width: h.size[0], height: h.size[1] });
      await h.steps(4, 2);
    }
    // Walk back to the safe distance along the street and look at it.
    const back = Math.max(24, mineSafe(n) + 6);
    await h.at(spot.x - spot.ux * back, spot.z - spot.uz * back, Math.atan2(spot.uz, spot.ux));
    const far = await button(page);
    numbers[`${name}_closeWarningAtSafe`] = far.close ? 1 : 0;
    need(!far.close, `${name}: no warning at the safe distance`);
    const base = await frames(page, 60);
    const b0 = await h.budget();
    await page.keyboard.press('KeyV');
    const f1 = await frames(page, 4);
    const lm = await page.evaluate(() => ({ ...window.__rw.combat.lastMine, left: window.__rw.combat.countStickies(window.__rw.player.walker), hp: window.__rw.player.walker.hp, fx: { ...window.__rw.combatFx.lastBlast } }));
    const b1 = await h.budget();
    if (!low) await look(`${tag(n)}-a-flash`, lm);
    const f2 = await frames(page, 65);
    await look(low ? 'max-low-b-rise' : `${tag(n)}-b-rise`, lm);
    const b2 = await h.budget();
    const f3 = await frames(page, 110);
    if (!low) await look(`${tag(n)}-c-column`, lm);
    const f4 = await frames(page, 120);
    const after = await page.evaluate(() => {
      const g = window.__rw, m = g.__mine, all = [m.car, ...m.row];
      return { wrecked: all.filter((c) => c.wrecked).length, burning: all.filter((c) => c.burning).length, hp: g.player.walker.hp };
    });
    numbers[`${name}_mines`] = lm.count;
    numbers[`${name}_radius`] = +lm.radius.toFixed(1);
    numbers[`${name}_damageScale`] = +lm.scale.toFixed(2);
    numbers[`${name}_carsHit`] = lm.craftHit;
    numbers[`${name}_carsThrown`] = lm.tossed;
    numbers[`${name}_carMaxHeight`] = Math.max(f1.maxY, f2.maxY, f3.maxY);
    numbers[`${name}_carsWreckedOrBurning`] = after.wrecked + after.burning;
    numbers[`${name}_propsCleared`] = lm.props;
    numbers[`${name}_playerDistance`] = +lm.playerD.toFixed(1);
    numbers[`${name}_frameMsBefore`] = base.median;
    numbers[`${name}_frameMsBlastMedian`] = [f1.median, f2.median, f3.median].sort((a, b) => a - b)[1];
    numbers[`${name}_frameMsBlastWorst`] = Math.max(f1.worst, f2.worst, f3.worst);
    numbers[`${name}_callsBefore`] = b0.calls;
    numbers[`${name}_callsBlast`] = Math.max(b1.calls, b2.calls);
    numbers[`${name}_programsBefore`] = b0.programs;
    numbers[`${name}_programs`] = Math.max(b1.programs, b2.programs);
    numbers[`${name}_particlesAlphaPeak`] = Math.max(f1.peakA, f2.peakA, f3.peakA, f4.peakA);
    numbers[`${name}_particlesAddPeak`] = Math.max(f1.peakG, f2.peakG, f3.peakG);
    numbers[`${name}_debrisPeak`] = Math.max(f1.peakD, f2.peakD, f3.peakD);
    need(lm.count === n && lm.left === 0, `${name}: one blast of ${n}, got ${lm.count}, left ${lm.left}`);
    need(Math.abs(lm.radius - mineRadius(n)) < 0.01, `${name}: radius ${lm.radius}`);
    need(lm.tossed >= 1, `${name}: the mined car is thrown`);
    need(Math.max(b1.programs, b2.programs) <= MAX_PROGRAMS, `${name}: programs ${b1.programs}`);
    need(Math.max(b1.calls, b2.calls) <= b0.calls + 12, `${name}: draw calls ${b0.calls} -> ${Math.max(b1.calls, b2.calls)}`);
    need(after.hp === lm.hp && lm.playerD > lm.radius, `${name}: the player at the safe distance is outside the blast`);
    if (low) await page.evaluate(() => { window.__rw.quality = 1; });
    return lm;
  };

  let prev = 0, prevTossed = 0;
  for (let i = 0; i < COUNTS.length; i++) {
    const n = COUNTS[i];
    const lm = await blast(n, spots[i], `n${tag(n)}`, false);
    need(lm.radius > prev, `radius grows at ${n}`);
    need(lm.tossed >= prevTossed, `cars thrown does not drop at ${n}`);
    prev = lm.radius;
    prevTossed = lm.tossed;
  }
  if (!h.quick) need(numbers.nmax_carsThrown > numbers.n1_carsThrown, 'the max blast throws more cars than one mine');
  if (spots.length > COUNTS.length && !h.quick) {
    await blast(MINE_MAX, spots[COUNTS.length], 'lowMax', true);
    need(numbers.lowMax_particlesAlphaPeak < numbers.nmax_particlesAlphaPeak, 'Low tier uses fewer particles');
  }
  return { numbers, pass };
}
