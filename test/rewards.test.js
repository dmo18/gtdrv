// Work package 7 of docs/DESIGN_PLAY.md: rewards and safehouses. Every
// reward id of the story table resolves to a real thing, a grant never
// charges, a granted weapon (and outfit) survives the wallet sanitizer; the
// three safehouses on the real South Beach map with a fake game (no
// document, no scene): bays, a wreck back on return, a reload, the
// hideout, the wardrobe, respawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts } from '../src/world/sbfronts.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';
import { createRng } from '../src/core/rng.js';
import { createHeat } from '../src/core/heat.js';
import { MAX_TEXT } from '../src/core/mission.js';
import { REWARD_IDS, MISSIONS } from '../src/world/sbstory.js';
import { REWARDS, REWARD_WHERE, rewardOf, rewardWalletKey, grantedOfKind, room6Bays, cameraZoom, defaultStory, createStory } from '../src/core/story.js';
import { REWARD_NAMES, rewardCardName, resultLines } from '../src/core/storyhost.js';
import { WEAPON_IDS, WEAPONS } from '../src/core/weapons.js';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { BOAT_SPECS } from '../src/entities/boat.js';
import { AIRCRAFT_SPECS } from '../src/entities/aircraft.js';
import { STORY_OUTFITS, OUTFITS, outfitOf, outfitLook, wornOutfit, panelView, carDeal, outfitDeal, nextOutfit, shopItems } from '../src/core/shopstock.js';
import { GRANT_ONLY, PRICES, FREE, START_POINTS, defaultWallet, sanitizeWallet, balance, owns, grantOwned, ownable, buy, BUY_UNKNOWN, BUY_OWNED } from '../src/core/wallet.js';
import { PAINTS, STORY_PAINTS, BRAND_PAINTS, LOOK_SIZE, STORY_OPENS, FINISHES, WHEELS, unlocked, sanitizeLook, paintRgb, VARGA_CODE, BIGTIDE_CODE, codeRgb, codeFinish, codeDecal } from '../src/core/custom.js';
import { nextZoom, zoomRect, ZOOMS, ZOOM_TOP } from '../src/core/photo.js';
import { HOUSES, HOUSE_BY_ID, housePlaces, houseLines, HIDEOUT_R } from '../src/world/safehouses.js';
import { resolveLook } from '../src/render/personmesh.js';
import { createStorySystem } from '../src/systems/story.js';
import { createStorySlice } from '../src/systems/storyslice.js';
import { BAY_FAR, HIDE_SPEED } from '../src/systems/safehouses.js';

const DT = 1 / 60;
const city = regionCity('south-beach');
if (!city.fronts) city.fronts = planFronts(city);
const DASH = /[\u2013\u2014]/;

// ---- the table resolves ----

test('every reward id in the story table resolves to a real thing with a name and a place', () => {
  for (const id of REWARD_IDS) {
    const r = rewardOf(id);
    assert.ok(r, id + ' has no reward');
    assert.ok(REWARD_NAMES[id], id + ' has no name');
    assert.ok(REWARD_WHERE[r.kind], id + ': unknown kind ' + r.kind);
    switch (r.kind) {
      case 'weapon': assert.ok(WEAPON_IDS.includes(r.weapon) && r.weapon !== 'wrench', id); assert.equal(WEAPONS[r.weapon].name.split(' ')[0], REWARD_NAMES[id].split(' ')[0], id + ' names its weapon'); break;
      case 'car': assert.ok(VEHICLE_SPECS[r.spec], id + ' spec ' + r.spec); break;
      case 'boat': assert.ok(BOAT_SPECS[r.spec], id + ' spec ' + r.spec); break;
      case 'heli': assert.ok(AIRCRAFT_SPECS[r.spec] && AIRCRAFT_SPECS[r.spec].kind === 'heli', id); break;
      case 'outfit': assert.ok(STORY_OUTFITS.some((o) => o.id === r.outfit), id); break;
      case 'look':
        if (r.key === 'paint') assert.ok(STORY_PAINTS.some((p) => p[2] === id), id);
        else assert.equal(STORY_OPENS[r.key][r.index], id);
        break;
      case 'safehouse': assert.equal(HOUSE_BY_ID[r.house].reward, id); break;
      case 'zoom': assert.ok(r.zoom > ZOOMS[ZOOMS.length - 1] && r.zoom <= ZOOM_TOP); break;
      default: assert.equal(r.kind, 'radio', id);
    }
    const name = rewardCardName(id);
    assert.ok(name.startsWith(REWARD_NAMES[id]) && name.length > REWARD_NAMES[id].length, name);
    assert.ok(!DASH.test(name), name);
  }
  // Nothing in REWARDS the table does not hand over; every story paint and opened option is a reward.
  for (const id of Object.keys(REWARDS)) assert.ok(REWARD_IDS.includes(id), id + ' is no mission reward');
  for (const p of STORY_PAINTS) assert.ok(REWARD_IDS.includes(p[2]), p[0]);
  for (const h of HOUSES) assert.ok(REWARD_IDS.includes(h.reward), h.id);
  // 3.3 by mission: the pistol after A1, the zoom and the press vest after D1.
  const by = Object.fromEntries(MISSIONS.map((m) => [m.id, m.reward]));
  assert.ok(by.A1.includes('weapon-rattler') && by.A1.includes('safehouse-1'));
  assert.deepEqual(by.D1, ['outfit-press', 'camera-zoom']);
  // The result card says where the thing is.
  assert.deepEqual(resultLines({ medal: 'gold' }, 61, ['weapon-rattler', 'car-van'], rewardCardName)[2], 'You got: Pocket Rattler in hand, Hotel van in your bay');
});

test('wallet keys: weapons, outfits and sold cars are marked owned; the story outfits are the grant-only keys', () => {
  assert.equal(rewardWalletKey('weapon-rattler'), 'weapon-pistol');
  assert.equal(rewardWalletKey('weapon-gull'), 'weapon-lobber');
  assert.equal(rewardWalletKey('car-sports'), 'car-sports');
  assert.equal(rewardWalletKey('bike-sport'), 'car-sportbike');
  assert.equal(rewardWalletKey('car-varga'), '', 'a story paint makes it the story\'s own car');
  assert.equal(rewardWalletKey('car-ghostwake'), '');
  assert.equal(rewardWalletKey('outfit-bowling'), 'outfit-bowling');
  assert.equal(rewardWalletKey('look-chrome'), '');
  assert.equal(rewardWalletKey('nope'), '');
  assert.deepEqual([...GRANT_ONLY].sort(), STORY_OUTFITS.map((o) => 'outfit-' + o.id).sort());
  for (const k of GRANT_ONLY) assert.ok(!Object.hasOwn(PRICES, k), k + ' is never sold');
  for (const id of REWARD_IDS) { const k = rewardWalletKey(id); if (k) assert.ok(ownable(k), k); }
  // Never sold: not on the shop's stock, not buyable.
  const sold = shopItems('clothing').map((i) => i.id);
  for (const o of STORY_OUTFITS) {
    assert.ok(!sold.includes(o.id), o.id);
    assert.equal(buy(defaultWallet(), 0, 'outfit-' + o.id), BUY_UNKNOWN);
    assert.ok(!OUTFITS.includes(o));
    const l = resolveLook(outfitLook(o.id));
    assert.ok(['tee', 'tank', 'jacket', 'hoodie', 'long', 'dress'].includes(l.outfit), o.id);
    assert.ok(o.name.length <= MAX_TEXT && !DASH.test(o.name));
  }
});

test('a grant never charges: grantOwned and every reward through the story', () => {
  for (const k of [...Object.keys(PRICES), ...GRANT_ONLY]) {
    if (FREE.includes(k)) continue; // the starter cars are owned from the start: nothing to grant
    const w = defaultWallet();
    w.spent = 1234;
    const before = balance(w, 777);
    assert.equal(grantOwned(w, k), true, k);
    assert.equal(balance(w, 777), before, k + ' charged');
    assert.deepEqual([w.grant, w.spent], [START_POINTS, 1234]);
    assert.ok(owns(w, k));
    assert.equal(grantOwned(w, k), false, 'once');
  }
  assert.equal(grantOwned(defaultWallet(), 'weapon-nope'), false);
  assert.equal(grantOwned(defaultWallet(), '__proto__'), false);
  assert.equal(grantOwned(null, 'weapon-smg'), false);
  // Every reward id through the running story: the balance never moves.
  const f = fakeGame();
  const w = f.game.progress.wallet;
  const b0 = balance(w, 0);
  for (const id of REWARD_IDS) {
    assert.ok(f.story.grant(id), id);
    assert.equal(balance(w, 0), b0, id + ' charged');
    step(f, 2);
  }
  assert.equal(w.spent, 0);
  // A granted shop car is delivered for nothing; a granted story outfit is worn for nothing.
  const r = carDeal(w, 0, 'sports', 2);
  assert.deepEqual([r.result, r.charged, r.deliver], [BUY_OWNED, 0, true]);
  const o = outfitDeal(w, 0, 'gold');
  assert.deepEqual([o.result, o.charged, o.worn], [BUY_OWNED, 0, true]);
  assert.equal(balance(w, 0), b0);
  // Owned story outfits hang on the Seagrape Threads rail, never priced.
  const v = panelView('clothing', w, 0, 'gold', 0);
  const line = v.lines.find((l) => l.id === 'gold');
  assert.ok(line && line.owned && line.on && line.state === 'WEARING');
  assert.deepEqual([v.action.label, v.action.enabled], ['Wear', false]);
});

test('a granted weapon and a worn story outfit survive the wallet sanitizer and a save round trip', () => {
  const f = fakeGame();
  const g = f.game;
  assert.ok(f.story.grant('weapon-rattler'));
  assert.ok(f.story.grant('outfit-valet'));
  const w = g.progress.wallet;
  assert.ok(w.owned.includes('weapon-pistol'));
  assert.equal(g.player.walker.arms.weapon, 'pistol', 'in hand at once');
  assert.equal(wornOutfit(w), 'valet', 'worn at once');
  const back = sanitizeWallet(JSON.parse(JSON.stringify(w)), 0);
  assert.ok(back.owned.includes('weapon-pistol') && back.owned.includes('outfit-valet'));
  assert.equal(back.hand, 'pistol');
  assert.equal(wornOutfit(back), 'valet');
  const p = sanitizeProgress(JSON.parse(JSON.stringify(g.progress)));
  assert.ok(p.wallet.owned.includes('weapon-pistol'));
  assert.equal(p.wallet.hand, 'pistol');
  assert.equal(wornOutfit(p.wallet), 'valet');
  assert.ok(p.story.granted.includes('weapon-rattler'));
  // A story outfit nobody granted is never worn after a load.
  assert.equal(wornOutfit(sanitizeWallet({ owned: [], outfit: 'gold' })), 'street');
  // An old save: granted by package 4, never marked in the wallet: marked on load, not put on, nothing charged.
  const old = defaultProgress();
  old.story.done.A1 = 'silver';
  old.story.granted.push('safehouse-1', 'weapon-rattler', 'outfit-bowling');
  const h = fakeGame(old);
  assert.ok(h.game.progress.wallet.owned.includes('outfit-bowling') && h.game.progress.wallet.owned.includes('weapon-pistol'));
  assert.equal(wornOutfit(h.game.progress.wallet), 'street');
  assert.equal(h.game.progress.wallet.spent, 0);
});

test('looks: the two paint codes, story paints and opened options in Customize', () => {
  assert.deepEqual([codeRgb(VARGA_CODE), FINISHES[codeFinish(VARGA_CODE)][0], codeDecal(VARGA_CODE)], [STORY_PAINTS[0][1], 'Candy', 1]);
  assert.deepEqual([codeRgb(BIGTIDE_CODE), FINISHES[codeFinish(BIGTIDE_CODE)][0], codeDecal(BIGTIDE_CODE)], [STORY_PAINTS[1][1], 'Chrome', 0]);
  const none = () => false, all = () => true;
  const i = PAINTS.length;
  assert.ok(!unlocked('paint', i, 99, 99) && !unlocked('paint', i, 0, 0, none) && unlocked('paint', i, 0, 0, (id) => id === 'look-varga'));
  assert.ok(!unlocked('paint', i + 1, 0, 0, (id) => id === 'look-varga') && unlocked('paint', i + 1, 0, 0, (id) => id === 'car-bigtide'));
  // The brand paints follow the story paints and are open to everyone; nothing past them.
  assert.ok(unlocked('paint', i + 2, 0, 0, none) && paintRgb(i + 2) === BRAND_PAINTS[0][1]);
  assert.ok(!unlocked('paint', LOOK_SIZE.paint, 0, 0, all));
  assert.ok(!unlocked('finish', 5, 0, 0, none) && unlocked('finish', 5, 0, 0, (id) => id === 'look-chrome') && unlocked('finish', 5, 15, 0));
  assert.ok(!unlocked('wheels', 5, 0, 0, none) && unlocked('wheels', 5, 0, 0, (id) => id === 'look-goldwheels') && WHEELS[5][0] === 'Gold');
  assert.ok(!unlocked('finish', 6, 0, 0, all), 'Candy stays a medal unlock');
  assert.equal(sanitizeLook({ paint: i + 1 }).paint, i + 1, 'a saved story paint reads back');
  assert.equal(sanitizeLook({ paint: LOOK_SIZE.paint }).paint, -1);
  assert.deepEqual([paintRgb(-1), paintRgb(0), paintRgb(i), paintRgb(LOOK_SIZE.paint)], [-1, PAINTS[0][1], STORY_PAINTS[0][1], -1]);
});

test('camera zoom: 3 steps, 5 with the D1 reward', () => {
  const s = defaultStory();
  assert.equal(cameraZoom(s), 3);
  const seen = [];
  let z = 1;
  for (let k = 0; k < 6; k++) { z = nextZoom(z, cameraZoom(s)); seen.push(z); }
  assert.deepEqual(seen, [2, 3, 1, 2, 3, 1]);
  createStory(s).grant('camera-zoom');
  assert.equal(cameraZoom(s), 5);
  z = 1; seen.length = 0;
  for (let k = 0; k < 6; k++) { z = nextZoom(z, cameraZoom(s)); seen.push(z); }
  assert.deepEqual(seen, [2, 3, 4, 5, 1, 2]);
  assert.deepEqual(zoomRect(1000, 500, 5), { w: 200, h: 100, x: 400, y: 200 });
  assert.equal(nextZoom(5, 99), 1);
});

test('bays: newest car first, Room 6 grows to three after A4', () => {
  const s = defaultStory();
  const t = createStory(s);
  assert.equal(room6Bays(s), 1);
  for (const id of ['safehouse-1', 'car-van', 'outfit-valet', 'car-sports', 'car-varga', 'boat-speed']) t.grant(id);
  assert.deepEqual(grantedOfKind(s, 'car'), ['car-varga', 'car-sports', 'car-van']);
  assert.deepEqual(grantedOfKind(s, 'boat'), ['boat-speed']);
  t.grant('weapon-buzzbox');
  assert.equal(room6Bays(s), 3);
});

// ---- the safehouses on the map ----

test('safehouse places: three houses, bays clear of buildings and props, lines short', () => {
  const pl = housePlaces(city);
  for (const h of HOUSES) {
    const p = pl[h.id];
    assert.ok(p, h.id + ' has a place');
    assert.equal(p.bays.length, h.bays, h.id + ' bays');
    assert.ok(!city.inBuilding(p.door.x, p.door.z), h.id + ' door');
    for (const b of p.bays) {
      assert.ok(!city.inBuilding(b.x, b.z) && city.isLand(b.x, b.z), h.id + ' bay on land');
      assert.ok(!city.props.some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 2.5), h.id + ' bay clear of props');
      assert.ok(Math.hypot(b.x - p.door.x, b.z - p.door.z) < 30, h.id + ' bay near the door');
    }
    for (let i = 1; i < p.bays.length; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(p.bays[i].x - p.bays[j].x, p.bays[i].z - p.bays[j].z) >= 6, 'bays apart');
    if (p.slip) assert.ok(!city.isLand(p.slip.x, p.slip.z) || city.shoreDist(p.slip.x, p.slip.z) < 0, 'the slip is on the water');
  }
  assert.ok(pl.kiosk.slip && !pl.kiosk.pad && pl.penthouse.pad && !pl.penthouse.slip);
  for (const l of houseLines()) assert.ok(l.length <= MAX_TEXT && !DASH.test(l), l);
  assert.equal(HIDEOUT_R, 12);
});

function fakeGame(progress = null) {
  const events = createEvents();
  const sp = city.spawn;
  const toasts = [];
  const game = {
    city, events, time: 0, rng: createRng(5), progress: progress || defaultProgress(),
    vehicles: [],
    hud: { toast: (t) => toasts.push(t), setEvent() {} },
    traffic: { clearNear() {} },
    map: { markers: [], addLayer: () => ({ remove() {} }) },
    police: { heat: createHeat(), cars: [], get stars() { return game.police.heat.level; } },
    flow: { passes: 0 },
    stunts: { spots: [] },
    addVehicle(v) { game.vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; const i = game.vehicles.indexOf(v); if (i >= 0) game.vehicles.splice(i, 1); },
    enterVehicle(v) { v.driver = 'player'; game.player.vehicle = v; game.player.mode = v.kind; return true; },
    setPlayerMode(m) { game.player.mode = m; },
  };
  const car = { kind: 'car', spec: { id: 'sedan', health: 1000 }, x: sp.x, z: sp.z, heading: sp.heading, speed: 0, health: 1000, starter: true, driver: 'player' };
  game.vehicles.push(car);
  game.player = { mode: 'car', vehicle: car, walker: { x: sp.x, z: sp.z, heading: 0, speed: 0, life: 'ok', arms: { weapon: 'wrench' } }, x: sp.x, z: sp.z, heading: sp.heading, wanted: 0 };
  const story = createStorySystem(game, null);
  const slice = createStorySlice(game);
  return { game, story, slice, toasts, houses: game.safehouses };
}
function step(f, n = 1) {
  for (let i = 0; i < n; i++) {
    f.game.time += DT;
    f.story.fixedUpdate(DT);
    f.slice.fixedUpdate(DT);
  }
}
function place(g, x, z, speed = 0) {
  const p = g.player, v = p.vehicle;
  if (v) { v.x = x; v.z = z; v.speed = speed; }
  if (p.walker) { p.walker.x = x; p.walker.z = z; p.walker.speed = v ? 0 : speed; }
  p.x = x; p.z = z;
}
function exitCar(g) {
  const p = g.player, v = p.vehicle;
  if (!v) return;
  v.driver = null; p.vehicle = null; p.mode = 'foot';
}
const inBay = (v, s) => !!v && !v.removed && Math.hypot(v.x - s.x, v.z - s.z) < 0.5;

test('three reward cars stand in Room 6\'s bays, also after a reload with the player at the door', () => {
  const f = fakeGame();
  const g = f.game;
  for (const id of ['safehouse-1', 'car-van', 'car-sports', 'car-varga', 'weapon-buzzbox']) f.story.grant(id);
  step(f, 31);
  const bays = f.houses.places.room6.bays;
  const specs = [0, 1, 2].map((i) => f.houses.craftAt('room6', i));
  assert.deepEqual(specs.map((v) => v && v.spec.id), ['muscle', 'sports', 'van'], 'newest first');
  for (let i = 0; i < 3; i++) assert.ok(inBay(specs[i], bays[i]), 'bay ' + i);
  assert.equal(specs[0].color, VARGA_CODE, 'the Varga Special in its paint code');
  assert.equal(f.slice.bayCar, specs[0]);
  // A reload: the same progress in a new game, the player standing at the door.
  const saved = sanitizeProgress(JSON.parse(JSON.stringify(g.progress)));
  const r = fakeGame(saved);
  const door = r.houses.places.room6.door;
  place(r.game, door.x, door.z);
  step(r, 1);
  for (let i = 0; i < 3; i++) assert.ok(inBay(r.houses.craftAt('room6', i), bays[i]), 'after the reload, bay ' + i);
  assert.equal(r.game.vehicles.filter((v) => v.bay).length, 3);
  // Room 6 is the respawn and the Play start (in the lane by the bays).
  const out = {};
  assert.ok(r.game.homeSpot(out) && out.house === 'room6');
  assert.ok(Math.hypot(out.x - door.x, out.z - door.z) < 0.01);
  assert.ok(Math.min(...bays.map((b) => Math.hypot(out.sx - b.x, out.sz - b.z))) < 6, 'the start is beside the bays');
  assert.ok(bays.every((b) => Math.hypot(out.sx - b.x, out.sz - b.z) > 2.5), 'and in none of them');
});

test('a wrecked reward car is back in its bay on return; one driven off stays where it is left', () => {
  const f = fakeGame();
  const g = f.game;
  f.story.grant('safehouse-1'); f.story.grant('car-sports');
  step(f, 31);
  const bay = f.houses.places.room6.bays[0];
  const v = f.houses.craftAt('room6', 0);
  assert.ok(inBay(v, bay));
  // Driven off and wrecked 400 m away.
  exitCar(g);
  g.enterVehicle(v);
  place(g, bay.x + 400, bay.z, 0);
  v.x = bay.x + 400; v.wrecked = true;
  step(f, 31);
  const again = f.houses.craftAt('room6', 0);
  assert.ok(again && again !== v && !again.wrecked && again.spec.id === 'sports' && inBay(again, bay), 'a fresh one in the bay');
  // Not while the player stands near (no car pops up in view).
  again.removed = true;
  place(g, bay.x + 10, bay.z, 0);
  step(f, 31);
  assert.equal(f.houses.craftAt('room6', 0), null);
  place(g, bay.x + BAY_FAR + 5, bay.z, 0);
  step(f, 31);
  assert.ok(inBay(f.houses.craftAt('room6', 0), bay));
});

test('the other two houses: a boat at the kiosk slip, the helicopter on the pad, the bays dealt newest first', () => {
  const f = fakeGame();
  for (const id of ['safehouse-1', 'car-van', 'car-sports', 'safehouse-brine', 'boat-speed', 'safehouse-penthouse', 'heli-search', 'car-ghostwake']) f.story.grant(id);
  step(f, 31);
  assert.deepEqual(f.houses.open(), ['room6', 'kiosk', 'penthouse']);
  assert.equal(f.houses.craftAt('room6', 0).spec.id, 'ghostwake');
  assert.equal(f.houses.craftAt('room6', 1), null, 'one bay before A4');
  assert.equal(f.houses.craftAt('kiosk', 0).spec.id, 'sports');
  assert.equal(f.houses.craftAt('penthouse', 0).spec.id, 'van');
  const boat = f.houses.craftAt('kiosk', 0, 'boat'), heli = f.houses.craftAt('penthouse', 0, 'heli');
  assert.ok(boat && boat.kind === 'boat' && boat.spec.id === 'speedboat');
  assert.ok(heli && heli.kind === 'heli');
  assert.equal(f.houses.pins.length, 3);
  // A new car pushes the oldest out of the deal.
  f.story.grant('car-varga');
  f.game.player.x += 2000; f.game.player.vehicle.x += 2000;
  step(f, 31);
  assert.equal(f.houses.craftAt('room6', 0).spec.id, 'muscle');
  assert.equal(f.houses.craftAt('penthouse', 0).spec.id, 'sports');
  assert.equal(f.game.vehicles.filter((v) => v.bay && !v.removed).length, 5, 'three cars, a boat, a helicopter');
  // Respawn at the nearest house.
  const pl = f.houses.places, out = {};
  assert.ok(f.game.homeSpot(out, pl.kiosk.door.x + 5, pl.kiosk.door.z));
  assert.equal(out.house, 'kiosk');
});

test('hideout: slow at a granted house with stars clears them; the wardrobe changes the outfit', () => {
  const f = fakeGame();
  const g = f.game, H = f.houses;
  const bay = H.places.room6.bays[0];
  assert.equal(g.police.hideout(bay.x, bay.z, 0), '', 'not before Room 6 is granted');
  f.story.grant('safehouse-1');
  assert.equal(g.police.hideout, H.hideout, 'the police hook');
  assert.equal(H.hideout(bay.x, bay.z, 0), HOUSE_BY_ID.room6.hideout);
  assert.equal(H.hideout(bay.x, bay.z, HIDE_SPEED + 1), '', 'driving through at speed');
  assert.equal(H.hideout(bay.x + 200, bay.z, 0), '');
  assert.equal(H.hideout(H.places.kiosk.door.x, H.places.kiosk.door.z, 0), '', 'the kiosk is not granted');
  // The wardrobe: on foot at the door, ENTER puts on the next owned outfit.
  f.story.grant('outfit-bowling');
  f.story.grant('outfit-valet');
  const w = g.progress.wallet;
  assert.equal(wornOutfit(w), 'valet');
  exitCar(g);
  const door = H.places.room6.door;
  place(g, door.x + 40, door.z);
  step(f, 1);
  assert.equal(H.prompt, null);
  assert.equal(H.use(), false);
  place(g, door.x, door.z);
  step(f, 1);
  assert.equal(H.prompt, 'Tap ENTER: change clothes');
  const seen = [];
  for (let k = 0; k < 3; k++) { assert.ok(H.use()); seen.push(wornOutfit(w)); }
  assert.deepEqual(seen, ['street', 'bowling', 'valet']);
  assert.equal(nextOutfit(w), 'street');
  assert.ok(f.toasts.includes('Wearing: ' + outfitOf('bowling').name));
  assert.equal(w.spent, 0);
});

test('the A3 finish still puts the sports car in the bay; the rewards step does not allocate', () => {
  const f = fakeGame();
  const g = f.game;
  for (const id of ['safehouse-1', 'car-van', 'car-sports', 'weapon-buzzbox', 'car-varga', 'safehouse-brine', 'boat-speed']) f.story.grant(id);
  exitCar(g);
  place(g, f.houses.places.room6.door.x, f.houses.places.room6.door.z);
  for (let i = 0; i < 6000; i++) { f.story.fixedUpdate(DT); f.slice.fixedUpdate(DT); }
  // Warm the step up (the optimizer's code and feedback are heap too), then
  // collect, so the measure sees only what the step itself keeps.
  for (let i = 0; i < 60000; i++) f.slice.fixedUpdate(DT);
  // Up to three measures of the same 200,000 steps, the smallest counts: a
  // step that allocates grows the heap in every one, while a one-time event
  // (optimized code from a background compile installed mid-measure, on a
  // busy CI runner: +2.08 MB once, 2026-12-22, 5 of 5 local runs about
  // 0.13 MB) shows in one. The limit is the same.
  let grew = Infinity;
  for (let k = 0; k < 3 && !(grew < 1.5e6); k++) {
    if (global.gc) global.gc();
    const before = process.memoryUsage().heapUsed;
    for (let i = 0; i < 200000; i++) f.slice.fixedUpdate(DT);
    grew = Math.min(grew, process.memoryUsage().heapUsed - before);
  }
  assert.ok(grew < 1.5e6, 'heap grew ' + grew);
  assert.equal(g.vehicles.filter((v) => v.bay && !v.removed).length, 4);
});
