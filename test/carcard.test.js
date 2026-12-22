// Owner feedback 2026-12-08: the motor shop shows no pictures, a bought car
// comes with no instructions, and the upgrades do not say what they do.
// The data behind the fixes (core/carcard.js): the four plain bars of each
// car on sale, the "how to use it" card per vehicle class, and each upgrade's
// sentence, icon and before and after bar; plus the systems that use them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  carStats, statRows, STAT_BARS, barWord, showColor, howToUse, controlClass, CONTROL_CLASSES, HOWTO_CONTROLS, HOWTO_WHERE,
  UPGRADES, UPGRADE_BARS, upgradeBar, figureBar,
} from '../src/core/carcard.js';
import { CAR_IDS, panelView } from '../src/core/shopstock.js';
import { defaultWallet } from '../src/core/wallet.js';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { TUNE_STATS, KIT_PARTS, MAX_LEVEL, defaultTune, partsOf, tunable } from '../src/core/tuning.js';
import { TUNE_ICON } from '../src/ui/tuning.js';
import { createTuning } from '../src/systems/tuning.js';
import { createCustom } from '../src/systems/custom.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { balance, spend } from '../src/core/wallet.js';
import { createVehicle } from '../src/entities/vehicle.js';
const FUND = 1000000; // points a player has earned (a new wallet holds none since the launch plan)

const DASH = /[–—]/;

test('car card: every car on sale has four bars between 0.1 and 1 and a room line', () => {
  for (const id of CAR_IDS) {
    const s = carStats(id);
    for (const k of STAT_BARS) assert.ok(s[k] >= 0.1 && s[k] <= 1, id + ' ' + k + ' ' + s[k]);
    assert.ok(s.roomText.length > 0 && s.roomText.length <= 16, id + ' room "' + s.roomText + '"');
    const rows = statRows(id);
    assert.deepEqual(rows.map((r) => r.label), ['Speed', 'Handling', 'Toughness', 'Room']);
    for (const r of rows) assert.ok(r.text && !DASH.test(r.text), id + ' ' + r.label);
  }
  // The bars rank the cars the way they drive.
  const st = (id) => carStats(id);
  assert.ok(st('sports').speed > st('compact').speed && st('sports').speed > st('van').speed);
  assert.ok(st('sportbike').speed > st('truck').speed);
  assert.ok(st('truck').toughness > st('sports').toughness && st('truck').toughness > st('streetbike').toughness);
  assert.ok(st('sports').handling > st('van').handling);
  assert.ok(st('minivan').room > st('convertible').room && st('van').room > st('sportbike').room);
  assert.equal(barWord(0.9), 'Top');
  assert.equal(barWord(0.2), 'Low');
  // A picture tile uses a stock color of the car, the most colorful one.
  for (const id of CAR_IDS) assert.ok(VEHICLE_SPECS[id].colors.includes(showColor(id)), id);
});

test('car card: the showroom panel gives the picked car its card, nothing else does', () => {
  const w = defaultWallet();
  assert.equal(panelView('showroom', w, 0, '', 0).card, null);
  const v = panelView('showroom', w, 0, 'sports', 0);
  assert.equal(v.card.id, 'sports');
  assert.equal(v.card.name, VEHICLE_SPECS.sports.label);
  assert.match(v.card.priceText, /^[\d,]+ pts$/);
  assert.equal(v.card.stats.length, 4);
  assert.equal(panelView('clothing', w, 0, 'beach', 0).card, null);
});

test('how to use it: every class has where, ENTER and three short control lines', () => {
  for (const c of CONTROL_CLASSES) {
    const h = howToUse('Thing', c, 'door');
    assert.equal(h.cls, c);
    assert.equal(h.controls.length, 3, c);
    assert.match(h.enter, /ENTER/);
    assert.match(h.title, /Thing/);
    assert.ok(h.where.length > 0 && h.gps.length > 0);
    for (const line of [h.title, h.where, h.enter, h.gps, ...h.controls]) {
      assert.ok(line.length <= 70, c + ': "' + line + '" is ' + line.length + ' letters');
      assert.ok(!DASH.test(line), c + ': a dash in "' + line + '"');
    }
    assert.equal(/RADIO/.test(h.controls.join(' ')), ['car', 'bike', 'boat'].includes(c), c + ': RADIO is offered in cars and boats only (ui/touch.js)');
    assert.ok(!/PHONE/.test(h.controls.join(' ')), c + ': the phone was removed');
  }
  // Cars and bikes: the wheel, GAS, BRAKE, HAND and HORN by their on-screen names.
  for (const c of ['car', 'bike']) {
    const all = HOWTO_CONTROLS[c].join(' ');
    for (const word of ['wheel', 'GAS', 'BRAKE', 'HAND', 'HORN', 'RADIO']) assert.ok(all.includes(word), c + ' names ' + word);
  }
  assert.ok(HOWTO_CONTROLS.boat.join(' ').includes('HORN'));
  assert.match(HOWTO_CONTROLS.heli.join(' '), /UP.*DOWN/);
  assert.match(HOWTO_CONTROLS.plane.join(' '), /THRUST/);
  // The class follows the spec: a bike is told to get on.
  assert.equal(controlClass(VEHICLE_SPECS.streetbike), 'bike');
  assert.equal(controlClass(VEHICLE_SPECS.sedan), 'car');
  assert.equal(controlClass('sportbike'), 'bike');
  assert.match(howToUse('Tern', VEHICLE_SPECS.streetbike).enter, /get on/);
  for (const k in HOWTO_WHERE) assert.ok(!DASH.test(HOWTO_WHERE[k]));
  assert.equal(howToUse('X', 'car', 'nowhere').where, HOWTO_WHERE.door);
});

test('upgrades: every part has an icon, one short plain sentence and says whether it moves a bar', () => {
  const parts = TUNE_STATS.concat(KIT_PARTS, ['paint', 'finish', 'wheels', 'code']);
  for (const p of parts) {
    const u = UPGRADES[p];
    assert.ok(u, p);
    assert.ok(TUNE_ICON[u.icon], p + ' has a picture');
    assert.ok(u.say.length >= 20 && u.say.length <= 60, p + ': "' + u.say + '"');
    assert.match(u.say, /\.$/);
    assert.ok(!DASH.test(u.say));
    if (TUNE_STATS.includes(p)) assert.ok(UPGRADE_BARS[u.bar], p + ' moves a bar');
    else { assert.equal(u.bar, ''); assert.match(u.say, /[Ll]ooks only/); }
  }
});

test('upgrades: the bar before and after, for every tunable car and part, never goes down and stays in 0..1', () => {
  let moved = 0, total = 0;
  for (const id in VEHICLE_SPECS) {
    const base = VEHICLE_SPECS[id];
    if (!tunable(base)) continue;
    const lv = defaultTune().lv;
    for (const p of partsOf(base)) {
      const b = upgradeBar(base, lv, p, MAX_LEVEL);
      assert.ok(b, id + ' ' + p);
      assert.ok(b.before >= 0.05 && b.before <= 1 && b.after >= 0.05 && b.after <= 1, id + ' ' + p);
      assert.ok(b.after >= b.before, id + ' ' + p + ' ' + b.before + ' > ' + b.after);
      assert.ok(!DASH.test(b.beforeText + b.afterText));
      total++;
      if (b.after > b.before) moved++;
    }
  }
  // Most parts visibly move their bar (a car already at the cap moves little or not at all).
  assert.ok(moved / total > 0.7, moved + ' of ' + total + ' bars move');
  // The cheap car shows a change for every part.
  for (const p of partsOf(VEHICLE_SPECS.compact)) {
    const b = upgradeBar(VEHICLE_SPECS.compact, defaultTune().lv, p, MAX_LEVEL);
    assert.ok(b.after > b.before, 'compact ' + p);
  }
  assert.equal(upgradeBar(VEHICLE_SPECS.compact, defaultTune().lv, 'spoiler', 1), null);
  assert.equal(figureBar('accel', NaN), 0.05);
});

function tuningWorld() {
  const events = createEvents();
  const progress = defaultProgress();
  progress.wallet.grant = FUND;
  const game = { events, progress, player: { vehicle: null }, paused: false };
  game.wallet = {
    get balance() { return balance(progress.wallet, 0); },
    spendPoints(p) { return spend(progress.wallet, 0, p); },
  };
  game.custom = createCustom(game);
  game.tuning = createTuning(game);
  return game;
}

test('tuning screen: icons and states on the tiles, the sentence, the bar, and what changed after a buy', () => {
  const game = tuningWorld();
  const v = createVehicle('compact', 0, 0, 0);
  v.driver = 'player';
  game.player.vehicle = v;
  game.events.emit('enter', v);
  assert.ok(game.tuning.open('garage'));
  let view = game.tuning.view();
  for (const p of view.parts) {
    assert.ok(TUNE_ICON[p.icon], p.id);
    if (p.id === 'code') assert.equal(p.state, 'share this look or load another');
    else assert.equal(p.state, 'Stock', p.id);
  }
  game.tuning.pick('brakes');
  game.tuning.setDraft(2);
  let d = game.tuning.view().detail;
  assert.equal(d.say, UPGRADES.brakes.say);
  assert.equal(d.state, 'Stock: none fitted');
  assert.ok(d.bar && d.bar.after > d.bar.before, 'the bar shows what level 2 adds');
  assert.equal(d.changed, '');
  assert.ok(game.tuning.fit().ok);
  d = game.tuning.view().detail;
  assert.match(d.changed, /^Fitted! Brakes level 2\. Stopping: \d+ ft to stop, now \d+ ft to stop$/);
  assert.equal(d.message, d.changed);
  assert.ok(d.bar.after > d.bar.before, 'after the buy the bar still shows the change');
  assert.equal(d.state, 'Fitted: level 2');
  view = game.tuning.view();
  assert.equal(view.parts.find((p) => p.id === 'brakes').state, 'Level 2 of 5');
  // Looking at another level forgets the change; a kit part says it is looks only.
  game.tuning.setDraft(3);
  assert.equal(game.tuning.view().detail.changed, '');
  game.tuning.pick('spoiler');
  d = game.tuning.view().detail;
  assert.equal(d.looksOnly, true);
  assert.equal(d.bar, null);
  game.tuning.setDraft(1);
  assert.ok(game.tuning.fit().ok);
  assert.match(game.tuning.view().detail.changed, /^Fitted! None is now Lip$/);
  assert.equal(game.tuning.view().parts.find((p) => p.id === 'spoiler').state, 'Fitted: Lip');
});

test('panels: no text under 14 px, the new pieces in the showroom and the tuning screen', () => {
  for (const f of ['../src/ui/shop.js', '../src/ui/tuning.js']) {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    for (const m of src.matchAll(/font-size: (\d+)px/g)) assert.ok(Number(m[1]) >= 14, f + ' has a ' + m[1] + ' px font');
    for (const m of src.matchAll(/font: [^;]*?(\d+)px/g)) assert.ok(Number(m[1]) >= 14, f + ' has a ' + m[1] + ' px font');
    assert.ok(!DASH.test(src), f + ' has a long dash');
  }
  const shop = readFileSync(new URL('../src/ui/shop.js', import.meta.url), 'utf8');
  for (const k of ['rw-store-pic', 'rw-store-big', 'rw-store-stats', 'rw-store-howto', 'store-tune', 'store-go']) assert.ok(shop.includes(k), k);
});

test('showroom system: a bought car comes with its card, the GPS on it, a picture per car, BACK and GO TO IT', async () => {
  const { regionCity } = await import('./regionfixture.js');
  const { planFronts } = await import('../src/world/sbfronts.js');
  const { createInteriors } = await import('../src/systems/interiors.js');
  const { createWalker } = await import('../src/entities/onfoot.js');
  const city = regionCity('south-beach');
  city.fronts = planFronts(city);
  const events = createEvents();
  const waypoints = [], shown = [], drawn = [];
  const game = {
    city, events, progress: (() => { const p = defaultProgress(); p.wallet.grant = FUND; return p; })(), clock: 12,
    hud: { toast() {} },
    map: { setWaypoint(p) { waypoints.push(p); } },
    player: { x: 0, z: 0, y: 0, heading: 0, vehicle: null, mode: 'foot', wanted: 0, walker: createWalker(0, 0, 0) },
    vehicles: [], garage: [],
    addVehicle(v) { game.vehicles.push(v); return v; },
    removeVehicle(v) { v.removed = true; game.vehicles.splice(game.vehicles.indexOf(v), 1); },
  };
  // A stand-in panel and picture maker: what the system asks them to do.
  let view = null;
  const thumbsByCar = Object.fromEntries(CAR_IDS.map((id) => [id, { n: id }]));
  const big = { n: 'big' };
  const panel = {
    show(v) { view = v; }, hide() {}, isOpen: () => true,
    pics: () => ({ thumbs: thumbsByCar, big, card: view && view.card ? view.card.id : '' }),
    showHowTo(h) { shown.push(h); },
  };
  let handlers = null;
  const it = createInteriors(game, {}, {
    createPanel: (root, h) => { handlers = h; return panel; },
    createThumbs: () => ({ draw(id, color, canvas) { drawn.push([id, canvas.n]); return true; }, release() {} }),
  });
  assert.ok(it.enter('showroom'));
  assert.ok(it.openPanel());
  // One picture a frame: every car's tile, each once.
  for (let i = 0; i < CAR_IDS.length + 4; i++) it.render(0, 1 / 60);
  assert.deepEqual(drawn.map((d) => d[0]).sort(), CAR_IDS.slice().sort());
  // Picked: the big picture first, then it turns every few frames.
  handlers.onPick('sports');
  assert.equal(view.card.id, 'sports');
  drawn.length = 0;
  for (let i = 0; i < 10; i++) it.render(0, 1 / 60);
  assert.deepEqual(drawn[0], ['sports', 'big']);
  assert.ok(drawn.length >= 3 && drawn.length <= 5, drawn.length + ' draws in 10 frames');
  handlers.onBack();
  assert.equal(view.card, null);
  // Buy: the card names the car, the door, ENTER and the controls; the GPS points to the car.
  handlers.onPick('compact');
  handlers.onAction();
  assert.equal(shown.length, 1);
  const h = shown[0];
  assert.match(h.title, new RegExp(VEHICLE_SPECS.compact.label));
  assert.match(h.where, /outside the door/);
  assert.match(h.enter, /ENTER/);
  assert.equal(h.controls.length, 3);
  const car = game.vehicles[0];
  assert.equal(waypoints.length, 1);
  assert.deepEqual([waypoints[0].x, waypoints[0].z], [car.x, car.z]);
  assert.match(waypoints[0].label, /Your /);
  // GO TO IT: the panel closes and the player is out at the door.
  handlers.onGo();
  assert.equal(it.inside, '');
  assert.equal(it.panelOpen, false);
});
