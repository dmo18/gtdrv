// D2 walk-in places, seen in the running game (docs/DESIGN_SB.md D2).
// For each of the three shops on Ocean Drive the player walks on foot from
// the sidewalk to the door, presses ENTER (the F key, the same input the
// ENTER button sends), walks to the counter, opens the buy panel, buys
// something with taps on the panel, and walks back out through the door.
// Checked: the balance drops by exactly the price, the item is owned, the
// player is back at the street door, the room is gone, the shader program
// count did not grow, and after a page reload the purchases are still there.
// Pictures of each door, room and panel go to docs/preview/seen-d2-*.png.
import { PRICES } from '../../src/core/wallet.js';

export const item = 'd2';

const MAX_ROOM_CALLS = 30, MAX_ROOM_TRIANGLES = 25000, MAX_ENTER_MS = 120;
const CAR = 'compact', PAINT = 6, WEAPON = 'pistol', OUTFIT = 'beach';

const state = (page) => page.evaluate(() => {
  const g = window.__rw, it = g.interiors, w = g.player.walker, wal = g.progress.wallet;
  const prompt = document.querySelector('.rw-prompt, [class*="prompt"]');
  return {
    inside: it.inside, prompt: it.prompt, promptShown: prompt ? prompt.textContent : '', x: w.x, z: w.z, mode: g.player.mode,
    balance: g.wallet.balance, owned: wal.owned.slice(), outfit: it.outfit, hand: w.arms ? w.arms.weapon : '', paused: g.paused,
    local: it.local(), panel: it.panelOpen, shop: g.wallet.open, roomOnly: g.camera.layers.mask !== 1, programs: g.renderer.info.programs.length,
    garage: g.garage.map((e) => ({ spec: e.spec, color: e.color })), vehicles: g.vehicles.length, stars: g.police ? g.police.stars : 0,
  };
});

export async function run(h) {
  const page = h.page;
  const tick = (n = 6) => h.steps(n, 2);
  const tap = async (sel) => { await page.click(sel); await tick(); };
  const key = async (code) => { await page.keyboard.down(code); await tick(4); await page.keyboard.up(code); await tick(4); };
  // Walk on foot toward a point with the move stick (camera relative), until within r or the place changes.
  const walkTo = (to, r = 0.5, max = 1500) => page.evaluate(([to, r, max]) => {
    const g = window.__rw, w = g.player.walker, it = g.interiors;
    const src = g.__d2src || (g.__d2src = g.input.addSource({ steer: 0, throttle: 0, moveX: 0, moveY: 0 }));
    const was = it.inside;
    let n = 0;
    while (Math.hypot(to.x - w.x, to.z - w.z) > r && n < max && it.inside === was) {
      const dx = to.x - w.x, dz = to.z - w.z, l = Math.hypot(dx, dz) || 1;
      const c = Math.cos(g.camHeading), s = Math.sin(g.camHeading);
      src.moveY = (dx * c + dz * s) / l;
      src.moveX = (-dx * s + dz * c) / l;
      g.__tick(1, n % 4 === 0 ? 1 : 0);
      n++;
    }
    src.moveX = src.moveY = 0;
    g.__tick(2, 1);
    return { steps: n, left: Math.hypot(to.x - w.x, to.z - w.z), changed: it.inside !== was };
  }, [to, r, max]);
  const local = (id, u, v) => page.evaluate(([id, u, v]) => {
    const f = window.__rw.interiors.places.find((p) => p.id === id).frame;
    return { x: f.ox + f.tx * u - f.nx * v, z: f.oz + f.tz * u - f.nz * v };
  }, [id, u, v]);

  await h.steps(90, 10);
  // Out of the starter car, a fresh balance.
  if ((await state(page)).mode !== 'foot') { await key('KeyF'); await h.steps(60, 6); }
  const places = await page.evaluate(() => window.__rw.interiors.places.map((p) => ({ id: p.id, name: p.name, door: p.door, car: p.car, frame: p.frame })));
  const first = await state(page);
  const numbers = { places: places.length, startBalance: first.balance, programsBefore: first.programs, shops: {} };
  const problems = [];
  const need = (ok, what) => { if (!ok) problems.push(what); return ok; };
  need(places.length === 3, 'three places');
  need(first.mode === 'foot', 'on foot');

  // The street side: a pin for each shop on both maps, one sign mesh, and the big map with the pins.
  const street = await page.evaluate(() => {
    const g = window.__rw, it = g.interiors;
    const pins = g.map.markers;
    return {
      pins: it.pins.length, onMap: it.pins.filter((p) => pins.includes(p)).length, labels: it.pins.map((p) => p.label).join(', '),
      signTriangles: it.signs ? it.signs.triangles : 0, signShown: !!(it.signs && it.signs.mesh.visible && it.signs.mesh.parent),
    };
  });
  numbers.pins = street.pins; numbers.pinsOnMap = street.onMap; numbers.signTriangles = street.signTriangles;
  console.log('d2 pins:', street.labels);
  need(street.pins === 3 && street.onMap === 3, 'three shop pins on the map (' + street.onMap + ')');
  need(street.signShown && street.signTriangles > 100 && street.signTriangles < 3000, 'the sign mesh is in the scene (' + street.signTriangles + ' triangles)');
  await h.at(places[0].door.x + places[0].frame.nx * 5, places[0].door.z + places[0].frame.nz * 5, 0);
  await h.steps(20, 4);
  await h.shot('minimap-pins');
  await page.evaluate(() => { const g = window.__rw; g.input.press('map'); g.__tick(3, 1); g.input.release('map'); g.__tick(6, 1); });
  numbers.mapOpened = await page.evaluate(() => (window.__rw.map.fullMap.isOpen() ? 1 : 0));
  await h.shot('map-pins');
  // At the opening zoom the doors nearer than 30 px share one pin; zoomed in to street level each has its own.
  numbers.pinsMergedAtOpen = await page.evaluate(() => window.__rw.map.fullMap.getStats().shopsMerged);
  for (let i = 0; i < 8; i++) await page.click('[data-role="map-zoom-in"]');
  await tick(6);
  numbers.pinsMergedZoomedIn = await page.evaluate(() => window.__rw.map.fullMap.getStats().shopsMerged);
  await h.shot('map-pins-zoomed');
  need(numbers.pinsMergedAtOpen >= 1 && numbers.pinsMergedZoomedIn === 0, 'shop pins: the overlapping ones are one pin at the opening zoom, all three show zoomed in (' + numbers.pinsMergedAtOpen + ', ' + numbers.pinsMergedZoomedIn + ' merged away)');
  await page.evaluate(() => { const g = window.__rw; if (g.map.fullMap.isOpen()) g.map.fullMap.close(); g.__tick(6, 1); });
  need((await state(page)).paused === false, 'the map closed and the game runs');
  // ROUTE on a shop line of the phone: the destination is that shop's door.
  const routed = await page.evaluate(() => {
    const g = window.__rw, pl = g.interiors.places[1];
    const ok = g.phone.routeShop(pl.id);
    g.__tick(4, 1);
    const w = g.waypoint;
    const out = { ok, far: w ? Math.hypot(w.x - pl.door.x, w.z - pl.door.z) : -1 };
    g.map.clearWaypoint();
    return out;
  });
  numbers.routeToShop = routed.ok && routed.far >= 0 && routed.far < 0.5 ? 1 : 0;
  need(numbers.routeToShop === 1, 'ROUTE sets the destination at the shop door (' + routed.far + ' m off)');

  for (const pl of places) {
    const n = (numbers.shops[pl.id] = { front: pl.name });
    // The front with its sign, from across the sidewalk.
    await h.at(pl.door.x + pl.frame.nx * 11, pl.door.z + pl.frame.nz * 11, Math.atan2(-pl.frame.nz, -pl.frame.nx));
    await h.steps(40, 4);
    await h.shot('front-' + pl.id);
    // From the sidewalk, 5 m out from the door, on foot to the door.
    await h.at(pl.door.x + pl.frame.nx * 5, pl.door.z + pl.frame.nz * 5, Math.atan2(-pl.frame.nz, -pl.frame.nx));
    await h.steps(40, 4);
    const w1 = await walkTo(pl.door, 0.5);
    let s = await state(page);
    n.walkToDoorSteps = w1.steps;
    n.doorPrompt = s.prompt;
    need(w1.left <= 0.6, pl.id + ': reached the door (' + w1.left.toFixed(2) + ' m left)');
    need(/^Tap ENTER: /.test(s.prompt || ''), pl.id + ': door prompt');
    await h.shot('door-' + pl.id);
    const outside = await h.budget();
    // ENTER.
    const t0 = Date.now();
    await page.keyboard.down('KeyF');
    const enterMs = await page.evaluate(() => { const g = window.__rw; const t = performance.now(); g.step(1 / 60); g.draw(1, 1 / 60); return performance.now() - t; });
    await page.keyboard.up('KeyF');
    await tick(20);
    s = await state(page);
    n.enterStepAndDrawMs = +enterMs.toFixed(1);
    n.enterWallMs = Date.now() - t0;
    if (!need(s.inside === pl.id, pl.id + ': inside after ENTER')) { console.log('d2 state at the door:', JSON.stringify({ ...s, owned: undefined }), JSON.stringify(w1)); continue; }
    need(s.roomOnly === true, pl.id + ': only the room is drawn inside');
    const b = await h.budget();
    n.callsInside = b.calls; n.trianglesInside = b.triangles; n.programsInside = b.programs;
    n.callsOutside = outside.calls; n.trianglesOutside = outside.triangles;
    n.roomDraws = await page.evaluate(() => window.__rw.interiors.mesh.stats.draws);
    n.roomTriangles = await page.evaluate(() => window.__rw.interiors.mesh.stats.triangles);
    await h.shot('inside-' + pl.id);
    // To the counter.
    const cust = await page.evaluate(() => window.__rw.interiors.layout.customer);
    const c = await local(pl.id, cust.u, cust.v);
    const w2 = await walkTo(c, 0.6);
    s = await state(page);
    n.walkToCounterSteps = w2.steps;
    n.counterPrompt = s.prompt;
    need(w2.left <= 0.8 && !!s.prompt, pl.id + ': counter reached and offered (' + w2.left.toFixed(2) + ' m left)');
    await h.shot('counter-' + pl.id);
    const before = s.balance;
    await key('KeyF');
    s = await state(page);
    need(pl.id === 'gear' ? s.shop : s.panel, pl.id + ': panel open');
    await h.shot('panel-' + pl.id);
    let price, ownedKey;
    if (pl.id === 'showroom') {
      price = PRICES['car-' + CAR]; ownedKey = 'car-' + CAR;
      await tap(`.rw-store-item[data-item="${CAR}"]`);
      await tap(`.rw-store-paint[data-paint="${PAINT}"]`);
      await h.shot('panel-showroom-picked');
      await tap('.rw-store-buy');
      await h.shot('panel-showroom-bought');
      await tap('.rw-store-ok'); // the how-to card
      await tap('.rw-store-close'); // back to all the cars
      await tap('.rw-store-close');
    } else if (pl.id === 'gear') {
      price = PRICES['weapon-' + WEAPON]; ownedKey = 'weapon-' + WEAPON;
      await tap(`.rw-shop-item[data-weapon="${WEAPON}"]`);
      await h.shot('panel-gear-bought');
      await tap('.rw-shop-close');
    } else {
      price = PRICES['outfit-' + OUTFIT]; ownedKey = 'outfit-' + OUTFIT;
      await tap(`.rw-store-item[data-item="${OUTFIT}"]`);
      await h.shot('panel-clothing-picked');
      await tap('.rw-store-buy');
      await h.shot('panel-clothing-bought');
      await tap('.rw-store-close');
    }
    await tick(10);
    s = await state(page);
    n.price = price;
    n.balanceDrop = before - s.balance;
    n.owned = s.owned.includes(ownedKey);
    need(n.balanceDrop === price, pl.id + ': balance dropped by ' + n.balanceDrop + ', price ' + price);
    need(n.owned, pl.id + ': ' + ownedKey + ' owned');
    need(!s.paused && !s.panel && !s.shop, pl.id + ': panel closed and the game runs');
    if (pl.id === 'gear') { n.inHand = s.hand; need(s.hand === WEAPON, 'gear: the bought weapon is in the hand'); }
    if (pl.id === 'clothing') { n.wearing = s.outfit; need(s.outfit === OUTFIT, 'clothing: wearing the bought outfit'); await h.shot('inside-clothing-dressed'); }
    // Back out through the door.
    await walkTo(await local(pl.id, 0, 1.6), 0.5);
    const w3 = await walkTo(await local(pl.id, 0, -0.6), 0.3);
    await tick(20);
    s = await state(page);
    n.outAtDoorM = +Math.hypot(s.x - pl.door.x, s.z - pl.door.z).toFixed(2);
    n.programsAfter = s.programs;
    need(w3.changed && s.inside === '', pl.id + ': walked out');
    need(n.outAtDoorM <= 1, pl.id + ': back at the street door (' + n.outAtDoorM + ' m)');
    need(s.roomOnly === false, pl.id + ': street drawn again');
    need(await page.evaluate(() => window.__rw.interiors.mesh === null), pl.id + ': room disposed');
    need(b.calls <= MAX_ROOM_CALLS, pl.id + ': ' + b.calls + ' draw calls inside');
    need(b.triangles <= MAX_ROOM_TRIANGLES, pl.id + ': ' + b.triangles + ' triangles inside');
    need(enterMs <= MAX_ENTER_MS, pl.id + ': entry took ' + enterMs.toFixed(0) + ' ms');
    need(b.programs <= numbers.programsBefore && s.programs <= numbers.programsBefore, pl.id + ': shader programs ' + numbers.programsBefore + ' to ' + b.programs);
    await h.shot('out-' + pl.id);
    if (pl.id === 'showroom') {
      // The car is at the curb in front of the door, in the picked paint, and in the garage list.
      const car = await page.evaluate(() => { const v = window.__rw.interiors.lastCar; return v ? { spec: v.spec.id, color: v.color, x: v.x, z: v.z, listed: !!v.garageEntry } : null; });
      n.car = car ? { spec: car.spec, color: car.color, metersFromDoor: +Math.hypot(car.x - pl.door.x, car.z - pl.door.z).toFixed(1), inGarageList: car.listed } : null;
      need(car && car.spec === CAR && car.listed, 'showroom: the car is at the door and in the garage list');
      if (car) {
        // Seen from the street side, looking at the shop front.
        await h.at(car.x + pl.frame.nx * 4 + pl.frame.tx * 2, car.z + pl.frame.nz * 4 + pl.frame.tz * 2, Math.atan2(-pl.frame.nz, -pl.frame.nx));
        await h.steps(30, 4);
        await h.shot('car-delivered');
      }
    }
  }

  // The door stays shut with a wanted level (the rule, asked directly; no police are called).
  numbers.wantedRefused = await page.evaluate(() => {
    const g = window.__rw, it = g.interiors, pl = it.places[1], w = g.player.walker;
    w.x = w.px = pl.door.x; w.z = w.pz = pl.door.z;
    g.step(1 / 60);
    g.player.wanted = 2;
    const took = it.use();
    const stayedOut = it.inside === '';
    g.player.wanted = 0;
    return took && stayedOut;
  });
  need(numbers.wantedRefused, 'door refused with a wanted level');
  await tick(30);

  // Reload the page: the purchases, the outfit, the car and the balance are kept.
  const end = await state(page);
  numbers.endBalance = end.balance;
  numbers.spent = first.balance - end.balance;
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running && window.__rw.interiors, null, { timeout: 150000 });
  await page.evaluate(() => {
    const g = window.__rw;
    g.loop.stop();
    g.daynight.setHour(13);
    g.__stepMs = [];
    g.__tick = (n, drawEvery) => { for (let i = 0; i < n; i++) { g.step(1 / 60); if (drawEvery && i % drawEvery === 0) g.draw(1, 1 / 60); } };
    if (g.paused && g.menu && g.menu.close) g.menu.close();
  });
  await h.steps(60, 10);
  const re = await state(page);
  numbers.reload = {
    balance: re.balance, ownsCar: re.owned.includes('car-' + CAR), ownsWeapon: re.owned.includes('weapon-' + WEAPON), ownsOutfit: re.owned.includes('outfit-' + OUTFIT),
    wearing: re.outfit, carInGarage: re.garage.some((e) => e.spec === CAR), mode: re.mode,
  };
  need(re.balance === end.balance, 'reload: balance ' + re.balance + ' was ' + end.balance);
  need(numbers.reload.ownsCar && numbers.reload.ownsWeapon && numbers.reload.ownsOutfit, 'reload: purchases kept');
  need(re.outfit === OUTFIT, 'reload: outfit worn');
  need(numbers.reload.carInGarage, 'reload: the bought car is in the garage list');
  if (re.mode !== 'foot') { await key('KeyF'); await h.steps(60, 6); }
  await h.shot('reload');
  // Night: the room is lit by its own surfaces.
  await page.evaluate(() => { const g = window.__rw; g.daynight.setHour(23); g.__tick(10, 2); g.interiors.enter('clothing'); g.__tick(20, 2); });
  await h.shot('inside-clothing-night');
  await page.evaluate(() => { const g = window.__rw; g.interiors.leave(); g.daynight.setHour(13); g.__tick(10, 2); });

  // The harness keeps finite numbers only: flatten, yes/no as 1/0, texts to the log.
  const flat = {};
  const put = (k, v) => {
    if (typeof v === 'boolean') flat[k] = v ? 1 : 0;
    else if (typeof v === 'number') flat[k] = v;
    else if (v && typeof v === 'object') for (const [kk, vv] of Object.entries(v)) put(k + '_' + kk, vv);
    else console.log('d2 text:', k, '=', v);
  };
  for (const [k, v] of Object.entries(numbers)) put(k, v);
  flat.problems = problems.length;
  for (const p of problems) console.log('d2 problem:', p);
  return { numbers: flat, pass: problems.length === 0 };
}
