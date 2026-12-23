// Automated interaction lab (owner's controls redesign, section 7): real
// multitouch on the game's own on-screen controls, at each phone size,
// through the browser's touch input (Chrome DevTools Input.dispatchTouchEvent,
// so the page sees the same pointer events a finger makes). The checks read
// what the game itself reads from its inputs (game.input after each step).
//
// Per size: an inventory of the essential controls (tier 1 and tier 2 of the
// brief: visible without a menu, big enough, not covered, on screen, apart
// from each other, EXIT away from the pedals), then two-thumb scenarios in
// the starting car, other craft, menus, and held inputs across pause and
// backgrounding. Every result goes to coverage; every failure is a find with
// its size, scenario and the input state, and a screenshot. One contact sheet
// per run shows each layout at each size.

// Essential controls by the brief's tiers (aria-label of the on-screen control).
export const TIER1_CAR = { gas: 'Gas', brake: 'Brake / reverse', handbrake: 'Handbrake', exit: 'Exit car' };
export const TIER2_CAR = { camera: 'Change camera', horn: 'Horn', boost: 'Boost', dbfire: 'Drive-by fire' };
const OTHER = { pause: 'Pause', more: 'More controls', enter: 'Enter car', fire: 'Fire', map: 'Map', climb: 'Climb', descend: 'Descend', thrust: 'Thrust', exitAir: 'Exit aircraft' };
export const MIN_TIER1_PX = 44; // Apple 44 pt, Material 48 dp
export const MIN_TIER2_PX = 40;
export const EXIT_GAP_PX = 12; // EXIT this far from any pedal: no exit on a slipped thumb

// In the page: every named control that a finger can press now.
const CONTROLS = (labels) => {
  const out = {};
  const usable = (e) => {
    if (e.closest('.rw-off')) return false;
    if (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const cs = getComputedStyle(e);
    if (cs.pointerEvents === 'none' || +cs.opacity < 0.05) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  for (const [k, label] of Object.entries(labels)) {
    const e = [...document.querySelectorAll(`[aria-label="${label}"]`)].find(usable);
    if (!e) continue;
    const r = e.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const top = document.elementFromPoint(Math.min(Math.max(cx, 0), innerWidth - 1), Math.min(Math.max(cy, 0), innerHeight - 1));
    out[k] = { x: Math.round(cx), y: Math.round(cy), w: Math.round(r.width), h: Math.round(r.height), l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom),
      hit: !!top && (top === e || e.contains(top)), cover: top && top !== e && !e.contains(top) ? String(top.getAttribute('aria-label') || top.className || top.tagName).slice(0, 40) : null };
  }
  // The steering wheel (or the slider pad when that steering style is chosen).
  // It is a drawing over a touch zone (pointer-events none), so only its visibility counts.
  const wheel = [...document.querySelectorAll('.rw-wheel, .rw-pad')].find((e) => !e.closest('.rw-off') && (!e.checkVisibility || e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) && e.getBoundingClientRect().width > 0);
  if (wheel) {
    const r = wheel.getBoundingClientRect();
    out.steer = { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height), l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), hit: true, style: wheel.classList.contains('rw-wheel') ? 'wheel' : 'slider' };
  }
  return out;
};

const gapOf = (a, b) => Math.max(a.l - b.r, b.l - a.r, a.t - b.b, b.t - a.b);
const overlapOf = (a, b) => {
  const ox = Math.min(a.r, b.r) - Math.max(a.l, b.l), oy = Math.min(a.b, b.b) - Math.max(a.t, b.t);
  return ox > 2 && oy > 2 ? Math.round(ox * oy) : 0;
};

// The pure part (node tests): what is wrong with one inventory at one size.
export function judgeLayout(ctl, size, { tier1 = TIER1_CAR, tier2 = TIER2_CAR, mode = 'car' } = {}) {
  const [W, H] = size.split('x').map(Number);
  const finds = [];
  const add = (kind, detail, sub) => finds.push({ kind, owner: 5, detail: `${size} ${mode}: ${detail}`, key: `${kind}:${mode}-${sub}` });
  for (const [k, label] of Object.entries(tier1)) {
    const c = ctl[k];
    if (!c) { add('touch-control', `${label} is not on screen (tier 1: must need no menu or gesture)`, 'hidden-' + k); continue; }
    if (!c.hit) add('touch-control', `${label} is covered by ${c.cover}`, 'covered-' + k);
    if (Math.min(c.w, c.h) < MIN_TIER1_PX) add('touch-control', `${label} is ${c.w}x${c.h} px (tier 1 needs ${MIN_TIER1_PX})`, 'small-' + k);
  }
  for (const [k, label] of Object.entries(tier2)) {
    const c = ctl[k];
    if (!c) continue; // tier 2 may sit one tap away (reported in the matrix, not a defect)
    if (!c.hit) add('touch-control', `${label} is covered by ${c.cover}`, 'covered-' + k);
    if (Math.min(c.w, c.h) < MIN_TIER2_PX) add('touch-control', `${label} is ${c.w}x${c.h} px (tier 2 needs ${MIN_TIER2_PX})`, 'small-' + k);
  }
  if (!ctl.steer && mode === 'car') add('touch-control', 'no steering control on screen', 'hidden-steer');
  const names = Object.keys(ctl);
  for (const k of names) {
    const c = ctl[k];
    if (c.l < 0 || c.t < 0 || c.r > W || c.b > H) add('touch-control', `${k} reaches past the screen edge (${c.l},${c.t} to ${c.r},${c.b})`, 'edge-' + k);
  }
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = ctl[names[i]], b = ctl[names[j]];
      if (names[i] === 'steer' || names[j] === 'steer') continue; // the steering zone is a drag area, judged by its own scenario
      const o = overlapOf(a, b);
      if (o) add('touch-control', `${names[i]} and ${names[j]} touch targets overlap (${o} px2)`, `overlap-${names[i]}-${names[j]}`);
    }
  }
  if (ctl.exit) {
    for (const k of ['gas', 'brake', 'handbrake', 'boost']) {
      if (!ctl[k]) continue;
      const gap = gapOf(ctl.exit, ctl[k]);
      if (gap < EXIT_GAP_PX) add('accidental-exit', `EXIT is ${gap} px from ${k} (needs ${EXIT_GAP_PX}: a slipped thumb leaves the car)`, 'exit-near-' + k);
    }
  }
  return finds;
}

// Shared controls must keep their place across craft and modes (muscle memory).
export function judgePlacement(layouts, size, keys = ['gas', 'brake', 'exit', 'camera', 'pause', 'map', 'steer']) {
  const finds = [];
  const ref = {};
  for (const [mode, ctl] of Object.entries(layouts)) {
    for (const k of keys) {
      const c = ctl[k];
      if (!c) continue;
      if (!ref[k]) { ref[k] = { mode, c }; continue; }
      const d = Math.hypot(c.x - ref[k].c.x, c.y - ref[k].c.y);
      if (d > 8) finds.push({ kind: 'touch-control', owner: 5, detail: `${size}: ${k} moves ${Math.round(d)} px between ${ref[k].mode} and ${mode}`, key: `touch-control:moves-${k}-${ref[k].mode}-${mode}` });
    }
  }
  return finds;
}

export async function touchLab(env) {
  const { browser, newSession, enterGame, qa, step, shot, record, coverage, notes, sizes, log } = env;
  const sheet = [];
  const matrix = [];
  for (const size of sizes) {
    const [w, h] = size.split('x').map(Number);
    const sess = await newSession(browser, [w, h]);
    const { page } = sess;
    const results = [];
    const finds = [];
    try {
      await enterGame(page, 'play');
      await step(page, 240); // past the intro swoop
      await qa(page, 'stop');
      const cdp = await page.context().newCDPSession(page);
      const active = new Map();
      const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...active.entries()].map(([id, p]) => ({ x: p.x, y: p.y, id, radiusX: 8, radiusY: 8, force: 1 })) });
      const down = async (id, p) => { active.set(id, { x: p.x, y: p.y }); await send('touchStart'); };
      const move = async (id, p) => { active.set(id, { x: p.x, y: p.y }); await send('touchMove'); };
      // touchEnd names the points that lift (DevTools protocol; checked: listing the ones still down lifts those instead).
      const up = async (id) => { const p = active.get(id); if (!p) return; active.delete(id); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ x: p.x, y: p.y, id, radiusX: 8, radiusY: 8, force: 1 }] }); };
      const upAll = async () => { for (const id of [...active.keys()]) await up(id); };
      const cancelAll = async () => { active.clear(); await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); };
      const tap = async (id, p) => { await down(id, p); await step(page, 2); await up(id); await step(page, 2); };
      const inp = () => qa(page, 'inputs');
      const controls = (labels) => page.evaluate(CONTROLS, labels);
      const all = { ...TIER1_CAR, ...TIER2_CAR, ...OTHER };
      // Steering: a thumb on the wheel's top turned clockwise (right) or counterclockwise by `deg`.
      const steerTo = async (id, c, deg) => {
        const R = Math.min(c.w, c.h) * 0.38;
        if (c.style === 'slider') { await down(id, { x: c.x, y: c.y }); await move(id, { x: c.x + Math.sign(deg) * c.w * 0.35, y: c.y }); return; }
        await down(id, { x: c.x, y: c.y - R });
        for (let a = 15; a <= Math.abs(deg); a += 15) {
          const t = (Math.sign(deg) * a * Math.PI) / 180;
          await move(id, { x: c.x + Math.sin(t) * R, y: c.y - Math.cos(t) * R });
        }
      };
      const res = (name, ok, detail, kind = 'touch-control', sub = name) => {
        results.push({ name, ok, detail });
        if (!ok) finds.push({ kind, owner: 5, detail: `${size} ${name}: ${detail}`, key: `${kind}:${sub}` });
      };

      // 1. Inventory and layout rules, the fan closed (what a driver sees).
      const car = await controls(all);
      finds.push(...judgeLayout(car, size));
      const layouts = { car };
      // How many taps each tier 1 and tier 2 control takes from driving: 1 on screen, 2 behind More.
      const reach = {};
      for (const k of Object.keys({ ...TIER1_CAR, ...TIER2_CAR })) reach[k] = car[k] ? 1 : null;
      if (car.more && Object.values(reach).some((v) => v === null)) {
        await tap(9, car.more);
        const fan = await controls({ ...TIER1_CAR, ...TIER2_CAR });
        for (const k of Object.keys(reach)) if (reach[k] === null && fan[k]) reach[k] = 2;
        sheet.push({ size, label: 'car, More open', path: await shot(page, `touch-${size}-car-more`) });
        await tap(9, car.more);
      }
      matrix.push({ size, mode: 'car', reach, sizes: Object.fromEntries(Object.entries(car).map(([k, c]) => [k, `${c.w}x${c.h}`])) });
      sheet.push({ size, label: 'car', path: await shot(page, `touch-${size}-car`) });
      const hbKey = car.handbrake ? 'handbrake' : null;

      // 2. Gas while steering right: both register together, the car moves and turns.
      if (car.gas && car.steer) {
        const s0 = await inp();
        await down(1, car.gas);
        await steerTo(2, car.steer, 75);
        await step(page, 90);
        const s1 = await inp();
        res('gas + steer', s1.thr > 0.9 && s1.steer > 0.3 && s1.speed > 2 && s1.mode === 'car', `throttle ${s1.thr}, steer ${s1.steer}, speed ${s1.speed}, heading ${s0.heading} to ${s1.heading}, mode ${s1.mode}`, 'touch-control', 'gas-steer');
        await upAll(); await step(page, 3);
        const s2 = await inp();
        res('release gas + steer', s2.thr === 0 && s2.steer === 0, `after lifting both thumbs: throttle ${s2.thr}, steer ${s2.steer}`, 'stuck-input', 'release-gas-steer');
      }
      // 3. Gas and handbrake together (a handbrake turn): both held at once.
      if (car.gas && hbKey) {
        await down(1, car.gas); await step(page, 40);
        await down(3, car[hbKey]); await step(page, 20);
        const s = await inp();
        res('gas + handbrake', s.thr > 0.9 && s.hb, `throttle ${s.thr}, handbrake ${s.hb}`, 'touch-control', 'gas-handbrake');
        await steerTo(2, car.steer, -60); await step(page, 20);
        const s3 = await inp();
        res('gas + handbrake + steer', s3.thr > 0.9 && s3.hb && s3.steer < -0.2, `three thumbs: throttle ${s3.thr}, handbrake ${s3.hb}, steer ${s3.steer}`, 'touch-control', 'gas-handbrake-steer');
        await upAll(); await step(page, 3);
        const s4 = await inp();
        res('release handbrake', !s4.hb && s4.thr === 0, `handbrake ${s4.hb}, throttle ${s4.thr}`, 'stuck-input', 'release-handbrake');
      } else res('gas + handbrake', false, 'no handbrake button on screen while driving (it is behind More or missing)', 'touch-control', 'gas-handbrake-hidden');
      // 4. Brake while steering, then reverse and turn.
      if (car.brake && car.steer) {
        await down(1, car.gas); await step(page, 60); await up(1);
        await down(1, car.brake); await steerTo(2, car.steer, 60); await step(page, 30);
        const s = await inp();
        res('brake + steer', s.brake > 0.9 && s.steer > 0.2, `brake ${s.brake}, steer ${s.steer}, speed ${s.speed}`, 'touch-control', 'brake-steer');
        let minSpeed = 0, r = null;
        for (let k = 0; k < 10; k++) { await step(page, 20); r = await inp(); minSpeed = Math.min(minSpeed, r.speed); }
        res('reverse + turn', minSpeed < -1 && r.steer > 0.2, `held brake 4 s: lowest speed ${minSpeed} (negative is reverse), last ${r.speed}, steer ${r.steer}`, 'touch-control', 'reverse-turn');
        await upAll(); await step(page, 3);
      }
      // 5. Camera and drive-by fire while the gas thumb stays down: no lost touch, no exit.
      if (car.gas) {
        await down(1, car.gas); await step(page, 30);
        if (car.camera) {
          const v0 = (await inp()).view;
          await tap(4, car.camera);
          const s = await inp();
          res('camera while driving', s.view !== v0 && s.thr > 0.9 && s.mode === 'car', `view ${v0} to ${s.view}, throttle still ${s.thr}, mode ${s.mode}`, 'touch-control', 'camera-driving');
        }
        if (car.boost) {
          await down(5, car.boost); await step(page, 20); await up(5); await step(page, 3);
          const s = await inp();
          res('lift BOOST, gas held', s.thr > 0.9, `gas thumb still down after the boost thumb lifts: throttle ${s.thr}`, 'touch-control', 'lift-boost-gas');
          if (s.thr < 0.9) { await up(1); await down(1, car.gas); await step(page, 10); }
        }
        if (car.dbfire) {
          const b = await inp();
          await down(5, car.dbfire); await step(page, 40);
          const d = await inp();
          await up(5); await step(page, 2);
          const s = await inp();
          res('fire while driving', s.shots > b.shots && d.thr > 0.9 && s.thr > 0.9 && s.mode === 'car', `${s.shots - b.shots} shots; throttle ${b.thr} before, ${d.thr} while firing, ${s.thr} after; mode ${s.mode}`, 'touch-control', 'fire-driving');
        }
        // 6. An interrupted touch (the system takes it: a notification shade, a call): nothing stays held.
        await cancelAll(); await step(page, 3);
        const s = await inp();
        res('touch cancelled', s.thr === 0 && s.brake === 0 && !s.hb && s.steer === 0, `after touchcancel: throttle ${s.thr}, brake ${s.brake}, handbrake ${s.hb}, steer ${s.steer}`, 'stuck-input', 'touch-cancel');
      }
      // 7. Pause with the gas held, lift the thumb on the pause menu, resume: the car must not drive on.
      if (car.gas && car.pause) {
        await down(1, car.gas); await step(page, 20);
        await tap(6, car.pause); await step(page, 5);
        const p = await inp();
        await up(1); await step(page, 3);
        await page.evaluate(() => { const b = [...document.querySelectorAll('.rw-menu-open button')].find((e) => /resume|play|back/i.test(e.textContent + (e.getAttribute('aria-label') || ''))); if (b) b.click(); else window.__rwBack && window.__rwBack(); });
        await step(page, 10);
        const s = await inp();
        res('pause with gas held', p.paused && !s.paused && s.thr === 0, `paused ${p.paused}, after resume paused ${s.paused}, throttle ${s.thr}`, 'stuck-input', 'pause-gas');
        if (s.paused) { await page.keyboard.press('Escape'); await step(page, 5); }
      }
      // 8. Backgrounded with the gas held (home button): released at once, and after coming back.
      if (car.gas) {
        await down(1, car.gas); await step(page, 20);
        await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
        await step(page, 3);
        const s = await inp();
        await page.evaluate(() => { delete document.hidden; delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
        active.clear(); await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
        await step(page, 5);
        const s2 = await inp();
        res('backgrounded with gas held', s.thr === 0 && s2.thr === 0, `hidden: throttle ${s.thr}; back: throttle ${s2.thr}, paused ${s2.paused}`, 'stuck-input', 'background-gas');
        if (s2.paused) { await page.keyboard.press('Escape'); await step(page, 5); }
      }
      // 9. Exit and enter with the on-screen buttons.
      await qa(page, 'stop');
      const c2 = await controls(all);
      if (c2.exit) {
        await tap(7, c2.exit); await step(page, 40);
        const s = await inp();
        const foot = await controls(all);
        layouts.foot = foot;
        sheet.push({ size, label: 'on foot', path: await shot(page, `touch-${size}-foot`) });
        finds.push(...judgeLayout(foot, size, { tier1: { enter: 'Enter car' }, tier2: {}, mode: 'foot' }));
        if (foot.enter) { await tap(8, foot.enter); await step(page, 60); }
        const s2 = await inp();
        res('exit and enter', s.mode === 'foot' && s2.mode === 'car', `EXIT gave ${s.mode}, ENTER gave ${s2.mode}`, 'touch-control', 'exit-enter');
        if (s2.mode !== 'car') await qa(page, 'ensureCar');
      }
      // 10. Other craft: the same pedals in the same places, and they work.
      for (const spec of ['pickup', 'streetbike', 'boat', 'heli', 'plane']) {
        const b = await qa(page, 'board', spec);
        if (b.error || !b.entered) { notes.push(`touch ${size} ${spec}: could not board (${b.error || `${b.mode}, ${b.gap} m from the ${b.kind}, craft at y ${b.craftY}`})`); continue; }
        await step(page, 20);
        const c = await controls(all);
        layouts[b.kind === spec ? spec : b.kind + ' ' + spec] = c;
        sheet.push({ size, label: `${spec} (${b.kind})`, path: await shot(page, `touch-${size}-${spec}`) });
        const air = b.kind === 'heli' || b.kind === 'plane';
        if (air && (c.gas || c.brake)) finds.push({ kind: 'touch-control', owner: 5, detail: `${size} ${spec}: the car pedals show in the ${b.kind}`, key: 'touch-control:air-car-pedals-' + b.kind });
        if (!air) finds.push(...judgeLayout(c, size, { tier1: { gas: 'Gas', brake: 'Brake / reverse', exit: 'Exit car' }, tier2: {}, mode: spec }));
        const go = air ? (c.climb || c.thrust) : c.gas;
        if (go) {
          const s0 = await inp();
          await down(1, go); await step(page, 120); await up(1); await step(page, 3);
          const s1 = await inp();
          const moved = b.kind === 'heli' ? s1.y - s0.y > 1 : Math.abs(s1.speed) > 1;
          res(`${spec} go`, moved && s1.thr === 0, `${spec}: speed ${s0.speed} to ${s1.speed}, height ${s0.y} to ${s1.y}, throttle after release ${s1.thr}`, 'touch-control', 'craft-' + spec);
        } else res(`${spec} go`, false, `no gas, thrust or climb control in the ${spec}`, 'touch-control', 'craft-nogas-' + spec);
      }
      finds.push(...judgePlacement(Object.fromEntries(Object.entries(layouts).filter(([k]) => !/heli|plane/.test(k))), size));
      // 11. Menus: Pause, and back to driving (Android Back) with no input left held.
      await qa(page, 'ensureCar'); await step(page, 10);
      const c3 = await controls(all);
      if (c3.pause) {
        await tap(6, c3.pause); await step(page, 5);
        sheet.push({ size, label: 'pause menu', path: await shot(page, `touch-${size}-pause`) });
        const tiles = await page.evaluate(() => [...document.querySelectorAll('.rw-menu-open button')].filter((e) => e.offsetParent !== null).map((e) => (e.getAttribute('aria-label') || e.textContent).trim().slice(0, 24)));
        // Into one sub-screen (Settings) and Android Back: back on the hub, then Resume by touch.
        // (The shown Settings tile: the first match in the page is a hidden tab with no box, and a tap at 0,0 opened nothing.)
        const sub = await page.evaluate(() => { const b = [...document.querySelectorAll('.rw-menu-open button')].find((e) => e.offsetParent !== null && /^settings/i.test((e.getAttribute('aria-label') || e.textContent).trim())); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
        let backAnswer = 'no Settings';
        if (sub) { await tap(6, sub); await step(page, 5); sheet.push({ size, label: 'settings', path: await shot(page, `touch-${size}-settings`) }); backAnswer = await page.evaluate(() => (window.__rwBack ? window.__rwBack() : 'none')); await step(page, 5); }
        const resume = await page.evaluate(() => { const b = [...document.querySelectorAll('.rw-menu-open button')].find((e) => e.offsetParent !== null && /^resume/i.test((e.getAttribute('aria-label') || e.textContent).trim())); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
        if (resume) { await tap(6, resume); await step(page, 5); }
        const s2 = await inp();
        res('pause, settings, back, resume', backAnswer === 'paused' && !!resume && !s2.paused && s2.mode === 'car' && s2.thr === 0, `pause hub: ${tiles.length} buttons; Settings then Back answered "${backAnswer}"; Resume ${resume ? 'found' : 'MISSING'}; after: paused ${s2.paused}, mode ${s2.mode}, throttle ${s2.thr}`, 'touch-control', 'pause-resume');
      }
    } catch (e) {
      notes.push(`touch ${size}: ${String(e).slice(0, 200)}`);
    }
    const bad = results.filter((r) => !r.ok);
    coverage.push({ seed: 0, kind: 'touch-lab', id: size, reached: results.length > 0, reacted: finds.length === 0, used: true, note: `${results.length - bad.length}/${results.length} scenarios pass; ${results.map((r) => `${r.ok ? 'ok' : 'FAIL'} ${r.name}: ${r.detail}`).join('; ')}` });
    if (finds.length) await record(page, 0, [{ id: 'touch ' + size }], 0, finds, { size, results });
    if (log) log(`touch ${size}: ${results.length - bad.length}/${results.length} pass, ${finds.length} finds`);
    await sess.context.close().catch(() => {});
  }
  return { sheet, matrix };
}

// One contact sheet (JPEG) of every layout at every size: an HTML grid of
// the shots, photographed by the same browser (no image library needed).
export async function contactSheet(browser, sheet, path, readFile) {
  const cells = [];
  for (const s of sheet) {
    if (!s.path) continue;
    const b64 = (await readFile(s.path)).toString('base64');
    cells.push(`<figure><img src="data:image/jpeg;base64,${b64}"><figcaption>${s.size} ${s.label}</figcaption></figure>`);
  }
  if (!cells.length) return null;
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await page.setContent(`<style>body{margin:8px;background:#1d1230;font:14px sans-serif;color:#fff}main{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}figure{margin:0}img{width:100%;display:block;border:1px solid #444}figcaption{padding:2px 0}</style><main>${cells.join('')}</main>`);
  await page.screenshot({ path, type: 'jpeg', quality: 70, fullPage: true });
  await page.close();
  return path;
}
