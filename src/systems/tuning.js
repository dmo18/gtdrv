// Tuning in the game (core/tuning.js rules, ui/tuning.js screen,
// render/tunekit.js kit). The tune of a car class goes on whatever car of
// that class the player gets into: the physics swaps in the tuned copy of
// the spec (made once per tune), the mesh gets the kit and the ride height.
// The screen opens from a garage (the pause menu's Garage screen) or from
// the showroom counter (Coral Motors), for the car the player is in or the
// last car they drove. Paint and wheels are the free looks of game.custom.
// The meshes and the panel are only touched when they exist, so the rules
// run in node tests (game.scene and document may be missing).
import {
  TUNE_STATS, STAT_INFO, MAX_LEVEL, MAX_TUNES, KIT, defaultTune, isDefaultTune, sanitizeTune, tunable, tunedSpec, stockSpec,
  partsOf, kitOf, fit, statView, kitView, usefulMax, levelPrice,
} from '../core/tuning.js';
import { PAINTS, STORY_PAINTS, SEASON_BASE, PAINT_LIST, FINISHES, WHEELS, TINTS, DECALS, LOOK_BUY, lookKey, lockText, paintRgb, paintName, lookFinish } from '../core/custom.js';
import { BUY_OK } from '../core/wallet.js';
import { encodeLook, decodeLook, lookToShare, planLook, lookMessage } from '../core/lookcode.js';
import { loopOf } from '../core/records.js';
import { VEHICLE_SPECS } from '../entities/vehicle.js';
import { applyKit, keepKits } from '../render/tunekit.js';
import { applyLook } from '../render/vehiclemats.js';
import { UPGRADES, upgradeBar } from '../core/carcard.js';
import {
  TUNE_CAM, createTuneCam, dragTuneCam, zoomTuneCam, facePart, stepTuneCam, clearReach, createRev, holdRev, stepRev, stopRev, revPull,
} from '../core/tunecam.js';

const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const NAMES = { spoiler: 'Spoiler', bumper: 'Bumpers', paint: 'Paint', finish: 'Finish', wheels: 'Wheels', tint: 'Window tint', decal: 'Stripes', code: 'Look code' };
// The free looks picked from a plain list (core/custom.js): the same ones the pause menu's Customize page offers.
const LISTS = { tint: TINTS, decal: DECALS };

export function createTuning(game, uiRoot = null, opts = {}) {
  const events = game.events;
  const toast = (t, s = 3) => { if (game.hud && game.hud.toast) game.hud.toast(t, s); };
  const tunes = () => {
    const L = loopOf(game.progress);
    if (!L.tunes) L.tunes = {};
    return L.tunes;
  };
  /** The saved tune of a class (a fresh default when there is none). */
  const tuneFor = (id) => (Object.hasOwn(tunes(), id) ? sanitizeTune(tunes()[id]) : defaultTune());
  function store(id, t) {
    const all = tunes();
    if (isDefaultTune(t)) { delete all[id]; return true; }
    if (!Object.hasOwn(all, id) && Object.keys(all).length >= MAX_TUNES) return false;
    all[id] = t;
    return true;
  }
  const balance = () => (game.wallet ? game.wallet.balance : Infinity);
  const spend = (p) => (game.wallet && game.wallet.spendPoints ? game.wallet.spendPoints(p, 'Tuning') : true);

  // ---- the tune on a car -------------------------------------------------------
  /** Put the class tune on a car: the tuned spec and, when it has a mesh, the kit. */
  function apply(v, t = null) {
    if (!v || v.kind !== 'car' || !v.spec) return false;
    const base = stockSpec(v.spec);
    if (!tunable(base)) return false;
    const tn = t || tuneFor(base.id);
    const s = tunedSpec(base, tn.lv);
    if (v.spec !== s) v.spec = s;
    if (v.mesh) {
      applyKit(v.mesh, kitOf(base).length ? tn.spoiler : 0, kitOf(base).length ? tn.bumper : 0, s.ride || 0);
      v.meshDirty = true;
    }
    return true;
  }
  let lastCar = null, appliedTo = null;
  const usable = (v) => !!v && v.kind === 'car' && !v.removed && !v.wrecked && tunable(stockSpec(v.spec));
  if (events) {
    events.on('enter', (v) => { if (usable(v)) { lastCar = v; apply(v); appliedTo = v; } });
    events.on('progressReset', () => { const v = game.player && game.player.vehicle; if (v) apply(v); });
  }

  // ---- the screen --------------------------------------------------------------
  let panel = null, isOpen = false, pausedHere = false, sel = 'engine', draft = 0, carV = null, specId = '';
  // What the last fit changed (shown until another part or level is looked at): { part, text, bar }.
  let changed = null;
  // The view round the car (on the street; the showroom has its own, systems/interiors.js) and hold to rev.
  const view3 = createTuneCam(), rev = createRev();
  let turned = false, heldChase = false, showColor = null;
  // The look code typed or pasted (core/lookcode.js), and whether its look is on the car for a preview.
  let codeText = '', codeShown = false;
  // A finish or a wheel that is still locked and that points can open (core/custom.js LOOK_BUY), looked at before buying; -1: none.
  let lookDraft = -1;
  const lookPrice = (key, i) => (game.custom && game.wallet && game.wallet.priceOf && Object.hasOwn(LOOK_BUY, key) && LOOK_BUY[key].includes(i) && !game.custom.open(key, i) ? game.wallet.priceOf(lookKey(key, i)) : 0);
  const inShowroom = () => !!(game.interiors && game.interiors.inside);
  // Only round a car that is here: the last car driven may be streets away.
  const viewOn = () => isOpen && !!carV && !carV.standIn && !carV.removed && !inShowroom()
    && (game.player.vehicle === carV || Math.hypot(carV.x - game.player.x, carV.z - game.player.z) < 120);
  const solidAt = (x, z) => (game.world && game.world.collision && game.world.collision.heightAt ? game.world.collision.heightAt(x, z) : 0);
  const reachAt = (yaw, pitch, dist) => clearReach(carV.x, carV.y || 0, carV.z, yaw, pitch, dist, solidAt, game.vehicles, carV);
  const roomAt = (yaw, pitch) => reachAt(yaw, pitch, TUNE_CAM.dist);
  const calm = () => !!(game.progress && game.progress.settings && game.progress.settings.reduceMotion);
  function face(snap) {
    if (viewOn()) facePart(view3, sel, carV.heading || 0, roomAt, snap || calm());
  }
  function turnView(dx, dy) {
    turned = true;
    if (inShowroom()) { if (game.interiors.turnCar) game.interiors.turnCar(dx); } else dragTuneCam(view3, dx, dy);
  }
  function zoomView(ratio) {
    if (inShowroom()) { if (game.interiors.zoomCar) game.interiors.zoomCar(ratio); } else zoomTuneCam(view3, ratio);
  }
  /** Hold to rev: the engine of the car on show, with the level looked at. */
  function setRev(on) {
    if (on && isOpen && carV) {
      const lv = Object.assign({}, tuneFor(specId).lv);
      if (TUNE_STATS.includes(sel)) lv[sel] = draft;
      holdRev(rev, carV, revPull(tunedSpec(VEHICLE_SPECS[specId], lv)));
    } else rev.held = false;
  }
  /** The car the screen is for: the one the player is in, else the last one they drove. */
  function target() {
    // A car on loan (the opening's, a test drive) is not the player's to tune, also after it was handed back.
    const v = game.player && game.player.vehicle;
    if (v) return usable(v) && !v.loan ? v : null;
    return usable(lastCar) && !lastCar.loan ? lastCar : null;
  }
  // The mesh the preview shows on: the car itself, or the showroom's display car when the player stands inside.
  function previewMesh() {
    const it = game.interiors;
    if (!(game.player && game.player.vehicle) && it && it.inside === 'showroom' && it.mesh && it.mesh.setCar && carV) {
      const color = showColor != null ? showColor : carV.color == null ? VEHICLE_SPECS[specId].colors[0] : carV.color;
      it.mesh.setCar(specId, color);
      const m = it.mesh.carMesh;
      if (m && game.custom) applyLook(m, game.custom.lookFor(specId), color);
      return m || null;
    }
    return carV ? carV.mesh || null : null;
  }
  // Show a kit or a ride height on the preview (the draft), without fitting it.
  function preview(spoiler, bumper, ride, mesh = null) {
    const m = mesh || previewMesh();
    if (m) applyKit(m, spoiler, bumper, ride);
  }
  function showFitted() {
    const t = tuneFor(specId), base = VEHICLE_SPECS[specId];
    const k = kitOf(base).length > 0;
    preview(k ? t.spoiler : 0, k ? t.bumper : 0, tunedSpec(base, t.lv).ride || 0);
  }
  // ---- look codes: share this look, load a friend's (core/lookcode.js) ---------
  const lookNow = (t) => Object.assign(game.custom.lookFor(specId), { spoiler: t.spoiler, bumper: t.bumper });
  const carColor = () => (showColor != null ? showColor : carV && Number.isFinite(carV.color) ? carV.color : null);
  /** The code of the look on the car now. */
  const shareCode = () => encodeLook(specId, lookToShare(game.custom.lookFor(specId), tuneFor(specId), carColor()));
  /** What the typed code would do to this car: { code (decodeLook), plan (planLook, or null) }. */
  function codePlan() {
    const code = decodeLook(codeText), t = tuneFor(specId);
    return { code, plan: code.ok ? planLook(VEHICLE_SPECS[specId], lookNow(t), code.look, t, game.custom.open) : null };
  }
  // The look a code would give, on the car before it is loaded; hideCode puts the player's own back.
  function showCode() {
    const { plan } = codePlan();
    if (!plan || plan.same) { hideCode(); return; }
    const m = previewMesh();
    if (!m) return;
    const color = carColor();
    applyLook(m, plan.look, color == null ? VEHICLE_SPECS[specId].colors[0] : color);
    codeShown = true;
    preview(plan.look.spoiler, plan.look.bumper, tunedSpec(VEHICLE_SPECS[specId], tuneFor(specId).lv).ride || 0, m);
    if (carV) carV.meshDirty = true;
  }
  // A locked finish or wheel on the car before it is bought (hideCode puts the player's own back).
  function showLook(key, i) {
    const m = previewMesh();
    if (!m) return;
    const color = carColor();
    applyLook(m, Object.assign(game.custom.lookFor(specId), { [key]: i }), color == null ? VEHICLE_SPECS[specId].colors[0] : color);
    codeShown = true;
    if (carV) carV.meshDirty = true;
  }
  function hideCode() {
    lookDraft = -1;
    if (!codeShown) return;
    codeShown = false;
    if (carV && carV.mesh) game.custom.apply(carV);
    showFitted();
  }
  function setCode(text) {
    if (sel !== 'code') return;
    codeText = String(text || '');
    changed = null;
    showCode();
    paint();
  }
  /** Put the typed code's look on this car class: only what the player has opened or bought, and never for points. */
  function loadCode() {
    const out = { ok: false, charged: 0, reason: 'bad' };
    const { plan } = codePlan();
    if (!plan) return out;
    if (plan.same) { out.reason = 'same'; return out; }
    const t = tuneFor(specId), done = [], kit = [];
    for (const s of plan.set) {
      if (KIT[s.key]) {
        if (!fit(t, s.key, s.i, () => false).ok) continue;
        kit.push(s.text);
      } else if (game.custom.set(specId, s.key, s.i)) done.push(s.text);
    }
    if (kit.length && store(specId, t)) done.push(...kit);
    codeShown = true; // the preview gives way to what is saved now
    hideCode();
    if (!done.length) {
      out.reason = 'full';
      toast('Too many tuned cars', 2.5);
    } else {
      out.ok = true; out.reason = '';
      codeText = '';
      changed = { part: 'code', text: 'Loaded. ' + done.join(', '), bar: null };
      const v = game.player && game.player.vehicle;
      if (v && v.spec && stockSpec(v.spec).id === specId) apply(v);
      toast('Look loaded', 2.5);
      if (events) events.emit('progress');
    }
    paint();
    return out;
  }
  const CODE_SAYS = { empty: 'Type or paste a code to load its look.', short: 'A code has 10 letters and digits.', bad: 'That code is not right. Check each letter.', newer: 'Made in a newer version. Update the game first.' };
  function codeDetail(base) {
    const { code, plan } = codePlan();
    const mine = shareCode();
    let message = CODE_SAYS[code.reason] || '';
    if (plan) {
      const from = code.specId && code.specId !== specId ? 'From a ' + VEHICLE_SPECS[code.specId].label + '. ' : '';
      const kept = plan.kept.map((k) => k.text + ' (' + k.why + ')').join(', ');
      if (!plan.same) message = from + (viewOn() || inShowroom() ? 'Shown on the car.' : 'Ready to load.') + (kept ? ' Not yours yet: ' + kept + '.' : '');
      else message = kept ? from + 'Not yours yet: ' + kept + '.' : 'This ' + base.label + ' has that look already.';
    }
    return {
      kind: 'code', name: NAMES.code, code: mine, shareText: lookMessage(base.label, mine), text: codeText, message,
      warn: code.reason === 'bad' || code.reason === 'newer', action: { label: 'Load look', enabled: !!plan && !plan.same }, bar: null, state: 'This look',
    };
  }
  function partList(base) {
    return partsOf(base).concat(kitOf(base), ['paint', 'finish', 'wheels'], game.custom ? ['tint', 'decal', 'code'] : []);
  }
  function draftOf(t, part) {
    if (TUNE_STATS.includes(part)) return t.lv[part];
    if (KIT[part]) return t[part];
    return 0;
  }

  /** What the screen shows now (also read by tests). */
  const ownPaint = () => (carV && Number.isFinite(carV.color) ? carV.color : -1); // the paint code the car itself carries
  function view() {
    const base = VEHICLE_SPECS[specId];
    const t = tuneFor(specId);
    const bal = balance();
    const look = game.custom ? game.custom.lookFor(specId) : { paint: -1, finish: 0, wheels: 0, tint: 0, decal: 0 };
    const fin = lookFinish(look, ownPaint());
    // Each part: its icon, and its state in words (the tile shows the level pips or the choice).
    const parts = partList(base).map((id) => {
      const icon = UPGRADES[id].icon;
      if (TUNE_STATS.includes(id)) return { id, name: STAT_INFO[id].name, icon, kind: 'level', level: t.lv[id], max: MAX_LEVEL, state: t.lv[id] ? 'Level ' + t.lv[id] + ' of ' + MAX_LEVEL : 'Stock' };
      if (KIT[id]) return { id, name: NAMES[id], icon, kind: 'choice', value: KIT[id][t[id]][0], state: t[id] ? 'Fitted: ' + KIT[id][t[id]][0] : 'Stock' };
      if (id === 'paint') return { id, name: NAMES.paint, icon, kind: 'choice', value: paintName(look.paint), state: look.paint < 0 ? 'Stock' : 'Fitted: ' + paintName(look.paint) };
      if (id === 'finish') return { id, name: NAMES.finish, icon, kind: 'choice', value: FINISHES[fin][0], state: fin ? 'Fitted: ' + FINISHES[fin][0] : 'Stock' };
      if (id === 'code') return { id, name: NAMES.code, icon, kind: 'choice', value: 'Share', state: 'share this look or load another' };
      if (LISTS[id]) return { id, name: NAMES[id], icon, kind: 'choice', value: LISTS[id][look[id]][0], state: look[id] ? 'Fitted: ' + LISTS[id][look[id]][0] : 'Stock' };
      return { id, name: NAMES.wheels, icon, kind: 'choice', value: WHEELS[look.wheels][0], state: look.wheels ? 'Fitted: ' + WHEELS[look.wheels][0] : 'Stock' };
    });
    let detail;
    if (TUNE_STATS.includes(sel)) {
      const d = statView(base, t, sel, draft, bal);
      detail = { kind: 'level', name: d.name, now: d.now, draft: d.draft, max: d.max, rows: d.rows, message: d.message, action: d.action, capped: d.capped };
      // The bar it moves, before (fitted) and after (the level looked at); just after a fit, before and after the fit.
      detail.bar = changed && changed.part === sel && draft === t.lv[sel] ? changed.bar : upgradeBar(base, t.lv, sel, draft);
      detail.state = d.now ? 'Fitted: level ' + d.now : 'Stock: none fitted';
    } else if (KIT[sel]) {
      const d = kitView(t, sel, draft, bal);
      detail = {
        kind: 'choice', name: NAMES[sel],
        options: d.options.map((o) => ({ name: o.name, sub: o.on ? (d.now ? 'Fitted' : 'Stock') : o.price > 0 ? fmt(o.price) + ' pts' : 'Yours', picked: o.picked })),
        message: d.message, action: d.action, bar: null, state: d.now ? 'Fitted: ' + KIT[sel][d.now][0] : 'Stock',
      };
    } else if (sel === 'paint') {
      detail = {
        kind: 'choice', name: NAMES.paint, swatch: true, message: 'Free, kept for every ' + base.label,
        // Every paint in look-index order (option k is paint k - 1); a story paint not handed over yet is locked.
        options: [{ name: 'Stock', color: null, picked: look.paint < 0 }].concat(PAINT_LIST.map((p, i) => {
          const open = i < PAINTS.length || !game.custom || game.custom.open('paint', i);
          return { name: p[0], color: open ? p[1] : null, picked: look.paint === i, locked: !open, sub: open ? '' : i >= SEASON_BASE ? 'Season reward' : 'Story reward' };
        })),
        lockNote: STORY_PAINTS.some((p, j) => game.custom && !game.custom.open('paint', PAINTS.length + j)) ? 'Story reward' : '',
        action: null, bar: null, state: look.paint < 0 ? 'Stock color' : 'Fitted: ' + paintName(look.paint),
      };
    } else if (sel === 'finish') {
      // Each finish as a chip in the car's own color (ui/tuning.js draws how it takes the light).
      const rgb = look.paint >= 0 ? paintRgb(look.paint) : carV && Number.isFinite(carV.color) ? carV.color & 0xffffff : base.colors[0];
      detail = {
        kind: 'choice', name: NAMES.finish, message: 'Free, kept for every ' + base.label, action: null, bar: null, state: 'Fitted: ' + FINISHES[fin][0],
        options: FINISHES.map((f, i) => {
          const open = !game.custom || game.custom.open('finish', i), price = open ? 0 : lookPrice('finish', i);
          return { name: f[0], sub: open ? (fin === i ? 'Fitted' : 'Free') : (price ? fmt(price) + ' pts' : lockText('finish', i)), picked: lookDraft >= 0 ? lookDraft === i : fin === i, locked: !open && !price, finish: i, color: rgb };
        }),
      };
      buyLook(detail, bal);
    } else if (sel === 'code') detail = codeDetail(base);
    else if (LISTS[sel]) {
      const now = look[sel];
      detail = {
        kind: 'choice', name: NAMES[sel], message: 'Free, kept for every ' + base.label, action: null, bar: null, state: now ? 'Fitted: ' + LISTS[sel][now][0] : 'Stock',
        options: LISTS[sel].map((o, i) => ({ name: o[0], sub: now === i ? 'Fitted' : 'Free', picked: now === i })),
      };
    } else {
      detail = {
        kind: 'choice', name: NAMES.wheels, message: 'Free, kept for every ' + base.label, action: null, bar: null, state: 'Fitted: ' + WHEELS[look.wheels][0],
        options: WHEELS.map((w, i) => {
          const open = !game.custom || game.custom.open('wheels', i), price = open ? 0 : lookPrice('wheels', i);
          return { name: w[0], sub: open ? (look.wheels === i ? 'Fitted' : 'Free') : (price ? fmt(price) + ' pts' : lockText('wheels', i)), picked: lookDraft >= 0 ? lookDraft === i : look.wheels === i, locked: !open && !price, rim: w[1] };
        }),
      };
      buyLook(detail, bal);
    }
    // One plain sentence of what the part changes, its icon, and what the last fit changed.
    detail.say = UPGRADES[sel].say;
    detail.icon = UPGRADES[sel].icon;
    detail.looksOnly = !UPGRADES[sel].bar;
    detail.changed = changed && changed.part === sel ? changed.text : '';
    if (detail.changed) detail.message = detail.changed;
    return { car: base.label, specId, balanceText: bal === Infinity ? '' : fmt(bal) + ' pts', parts, sel, detail };
  }
  // The buy button of a locked finish or wheel being looked at: medals open it for free, points open it now.
  function buyLook(detail, bal) {
    if (lookDraft < 0) return;
    const price = lookPrice(sel, lookDraft), name = (sel === 'finish' ? FINISHES : WHEELS)[lookDraft][0];
    if (!price) return;
    const poor = price > bal;
    detail.action = { label: poor ? 'BUY' : 'Buy ' + fmt(price), enabled: !poor };
    detail.message = poor ? 'Not enough points (' + fmt(price) + '). ' + lockText(sel, lookDraft) + ' open it for free.'
      : name + ' for ' + fmt(price) + ' points, or free with ' + lockText(sel, lookDraft) + '. Shown on the car.';
  }
  function paint() {
    if (panel && isOpen) panel.show(view());
  }
  function pick(part) {
    const base = VEHICLE_SPECS[specId];
    if (!partList(base).includes(part)) return false;
    if (part !== sel) changed = null;
    hideCode();
    codeText = '';
    sel = part;
    draft = draftOf(tuneFor(specId), part);
    face(false);
    showFitted();
    paint();
    return true;
  }
  function setDraft(i) {
    if (sel === 'code') return; // no levels or options: setCode
    changed = null;
    if (TUNE_STATS.includes(sel)) {
      draft = Math.max(0, Math.min(MAX_LEVEL, i | 0));
      if (sel === 'susp') {
        const t = tuneFor(specId), lv = Object.assign({}, t.lv, { susp: draft }), base = VEHICLE_SPECS[specId];
        const k = kitOf(base).length > 0;
        preview(k ? t.spoiler : 0, k ? t.bumper : 0, tunedSpec(base, lv).ride || 0);
      }
    } else if (KIT[sel]) {
      draft = Math.max(0, Math.min(KIT[sel].length - 1, i | 0));
      const t = tuneFor(specId), base = VEHICLE_SPECS[specId];
      preview(sel === 'spoiler' ? draft : t.spoiler, sel === 'bumper' ? draft : t.bumper, tunedSpec(base, t.lv).ride || 0);
    } else if (game.custom) {
      // Paint and wheels are free looks: on at once (game.custom keeps them).
      hideCode();
      if ((sel === 'finish' || sel === 'wheels') && lookPrice(sel, i | 0) > 0) {
        // Locked, and points can open it: on the car to look at, bought with the button.
        lookDraft = i | 0;
        showLook(sel, lookDraft);
      } else if (sel === 'paint') game.custom.set(specId, 'paint', (i | 0) - 1);
      else if (sel === 'finish') game.custom.setFinish(specId, i | 0, ownPaint());
      else game.custom.set(specId, sel, i | 0);
      if (!(game.player && game.player.vehicle)) previewMesh();
    }
    paint();
  }
  /** Buy the locked finish or wheel looked at (the wallet's look key) and fit it. */
  function buyDraftLook() {
    const out = { ok: false, charged: 0, reason: 'bad' };
    const key = sel, i = lookDraft, price = i >= 0 ? lookPrice(key, i) : 0;
    if (!price) { out.reason = 'same'; return out; }
    if (game.wallet.buy(lookKey(key, i)) !== BUY_OK) {
      out.reason = 'poor';
      toast('Not enough points', 2);
      paint();
      return out;
    }
    hideCode();
    if (key === 'finish') game.custom.setFinish(specId, i, ownPaint()); else game.custom.set(specId, key, i);
    if (!(game.player && game.player.vehicle)) previewMesh();
    const name = (key === 'finish' ? FINISHES : WHEELS)[i][0];
    out.ok = true; out.charged = price; out.reason = '';
    changed = { part: key, bar: null, text: 'Yours now! ' + name + ' fitted, and open for every car.' };
    toast(name + ' bought for ' + fmt(price) + ' points', 2.5);
    paint();
    return out;
  }
  /** Fit the draft of the picked part. Returns the fit result. */
  function fitDraft() {
    if (sel === 'code') return loadCode();
    if (sel === 'finish' || sel === 'wheels') return buyDraftLook();
    const t = tuneFor(specId);
    const was = Object.assign({}, t.lv), wasKit = KIT[sel] ? t[sel] : 0;
    // A level that would cost points and change nothing on this car is not sold (core/tuning.js usefulMax).
    if (TUNE_STATS.includes(sel) && levelPrice(t, sel, draft) > 0 && draft > usefulMax(VEHICLE_SPECS[specId], t.lv, sel)) {
      toast('No gain on this car: nothing charged', 2.5);
      paint();
      return { ok: false, charged: 0, reason: 'capped' };
    }
    const r = fit(t, sel, draft, spend);
    if (r.ok) {
      if (!store(specId, t)) {
        toast('Too many tuned cars', 2.5);
        changed = { part: sel, bar: null, text: 'Too many tuned cars' };
        paint();
        return r;
      }
      // What changed, in plain words, with the bar before and after the fit.
      const base = VEHICLE_SPECS[specId];
      if (TUNE_STATS.includes(sel)) {
        const bar = upgradeBar(base, was, sel, draft);
        changed = { part: sel, bar, text: 'Fitted! ' + STAT_INFO[sel].name + ' level ' + draft + (bar ? '. ' + bar.label + ': ' + bar.beforeText + ', now ' + bar.afterText : '') };
      } else if (KIT[sel]) changed = { part: sel, bar: null, text: 'Fitted! ' + KIT[sel][wasKit][0] + ' is now ' + KIT[sel][draft][0] };
      if (carV) apply(carV, t);
      showFitted();
      toast((TUNE_STATS.includes(sel) ? STAT_INFO[sel].name + ' level ' + draft : KIT[sel][draft][0]) + (r.charged ? ' fitted for ' + fmt(r.charged) + ' points' : ' fitted'), 2.5);
      if (events) events.emit('progress');
    } else if (r.reason === 'poor') toast('Not enough points', 2);
    paint();
    return r;
  }
  const handlers = {
    onPart: (id) => pick(id),
    onStep: (d) => setDraft(draft + d),
    onLevel: (i) => setDraft(i),
    onOption: (i) => setDraft(i),
    onAction: () => fitDraft(),
    onCode: setCode,
    onClose: () => close(),
    onTurn: turnView,
    onZoom: zoomView,
    onZoomStep: (d) => zoomView(d > 0 ? TUNE_CAM.step : 1 / TUNE_CAM.step),
    onRev: setRev,
  };
  /** Open the screen for the current car. from: 'garage' | 'showroom' | 'menu'. False (with a word) when there is no car.
   *  want: { specId, color }: that class instead (the showroom's pick; tunes are kept per class, so no car of it has to be on the street). */
  function open(from = 'menu', want = null) {
    let v = target();
    showColor = null;
    if (want) {
      const s = Object.hasOwn(VEHICLE_SPECS, want.specId) ? VEHICLE_SPECS[want.specId] : null;
      if (!s || !tunable(s)) { toast('This one cannot be tuned', 3); return false; }
      if (Number.isFinite(want.color)) showColor = want.color;
      if (!v || stockSpec(v.spec).id !== s.id) v = { kind: 'car', id: 'tune-' + s.id, spec: s, color: showColor, standIn: true, x: 0, y: 0, z: 0, heading: 0, speed: 0 };
    }
    if (!v) {
      toast(game.player && game.player.vehicle ? 'This one cannot be tuned' : 'Drive a car here first, then tune it', 3);
      return false;
    }
    carV = v;
    specId = stockSpec(v.spec).id;
    changed = null;
    codeText = '';
    codeShown = false;
    if (!partList(VEHICLE_SPECS[specId]).includes(sel)) sel = 'engine';
    draft = draftOf(tuneFor(specId), sel);
    if (game.menu && game.menu.isOpen && game.menu.isOpen()) game.menu.close();
    if (!panel && opts.createPanel && uiRoot) panel = opts.createPanel(uiRoot, handlers);
    if (!game.paused) { game.paused = true; pausedHere = true; }
    isOpen = true;
    if (game.touch && game.touch.setVisible) game.touch.setVisible(false);
    // From the Hood or Cockpit view the body is hidden: the chase view while the screen is open.
    if (viewOn() && game.chase && game.chase.holdChase) heldChase = game.chase.holdChase(true);
    turned = false;
    view3.toDist = TUNE_CAM.dist;
    face(true);
    showFitted();
    paint();
    if (events) events.emit('tuning', from, true);
    return true;
  }
  function close() {
    if (!isOpen) return false;
    isOpen = false;
    stopRev(rev);
    if (heldChase) game.chase.holdChase(false);
    heldChase = false;
    hideCode();
    codeText = '';
    if (specId) showFitted();
    if (panel) panel.hide();
    if (game.touch && game.touch.setVisible) game.touch.setVisible(true);
    if (pausedHere && !(game.menu && game.menu.isOpen && game.menu.isOpen())) game.paused = false;
    pausedHere = false;
    if (events) events.emit('tuning', '', false);
    return true;
  }

  return {
    name: 'tuning',
    tuneFor,
    apply,
    open,
    close,
    view,
    pick,
    setDraft,
    fit: fitDraft,
    setCode,
    get isOpen() { return isOpen; },
    get target() { return target(); },
    get lastCar() { return lastCar; },
    /** The pause key: true when the open screen took it (it closes). */
    pauseKey() { return close(); },
    get changed() { return changed; },
    /** The rev preview, read by systems/audio.js: { active, car, rpm, load, level }. */
    rev,
    setRev,
    turnView,
    zoomView,
    get camera() { return view3; },
    get turned() { return turned; },
    // Runs while the screen holds the game paused.
    always(dt) {
      if (rev.active) stepRev(rev, dt);
    },
    fixedUpdate() {
      // A car the player sits in without an 'enter' (a load, a respawn into it) gets its tune once.
      const v = game.player && game.player.vehicle;
      if (v !== appliedTo) {
        appliedTo = v;
        if (usable(v)) { lastCar = v; apply(v); }
      }
    },
    render(alpha, dt) {
      keepKits();
      const cam = game.camera;
      if (!isOpen || !cam || !viewOn()) return;
      // After the chase camera has placed its frame (systems render after it).
      stepTuneCam(view3, dt);
      const y = carV.y || 0, clear = reachAt(view3.yaw, view3.pitch, view3.dist);
      // In at once, out gently.
      view3.reach = clear < view3.reach ? clear : view3.reach + (clear - view3.reach) * Math.min(1, (dt || 0) * TUNE_CAM.ease);
      const flat = Math.cos(view3.pitch) * view3.reach;
      // The panes are not equally wide: a step sideways puts the car in the middle of the gap between them.
      const side = panel ? -panel.gapShift * 2 * view3.reach * Math.tan(TUNE_CAM.fov * Math.PI / 360) * (cam.aspect || 2) : 0;
      const sx = Math.sin(view3.yaw) * side, sz = -Math.cos(view3.yaw) * side;
      cam.position.set(carV.x + sx + Math.cos(view3.yaw) * flat, y + TUNE_CAM.look + Math.sin(view3.pitch) * view3.reach, carV.z + sz + Math.sin(view3.yaw) * flat);
      cam.lookAt(carV.x + sx, y + TUNE_CAM.look, carV.z + sz);
      if (Math.abs(cam.fov - TUNE_CAM.fov) > 0.01) {
        cam.fov = TUNE_CAM.fov;
        cam.updateProjectionMatrix();
      }
    },
  };
}
