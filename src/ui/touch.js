// On-screen touch controls. Feeds one source on the shared input object.
// Every control tracks its own pointerId so several fingers work at once.
//
// HUD modes (setHudMode, settings.hud): 'minimal' (default) keeps the
// primary controls on screen (steering, pedals/thrust, FIRE, LOCK, ENTER,
// EXIT, pause), draws them a little smaller and dimmer while untouched, and
// folds the secondary ones (VIEW on foot and flying, SWAP, RELOAD, RUN, MAP) into
// one round "more" button that fans them out for a few seconds. 'full'
// shows everything un-collapsed. docs/UI.md has the layout rules.
//
// Extension point, see registerAction() below and docs/UI.md:
//   const h = touch.registerAction({ id: 'grenade', label: 'Throw grenade',
//     icon: '<path d="..."/>' (24x24 line art) | a built-in icon name,
//     text: 'NADE', group: 'primary' | 'secondary', modes: ['foot'],
//     slot: 'gun' (optional: a fixed arc slot from styles.js instead of the
//     extra-primary stack), press() {}, release() {}, visible() { return true; } });
//   h.remove();
// Modes: foot car boat plane heli tank. Armed-craft buttons are registered
// by src/ui/armsctl.js (docs/ARMS.md "Touch in armed aircraft").
//
// Car and boat steering comes in four styles (setSteering):
//   wheel   an on-screen steering wheel turned by the thumb (default)
//   buttons two arrow pads; holding ramps toward full lock
//   tilt    turn the phone like a wheel (DeviceOrientation)
//   slider  a wide floating horizontal pad
// All of them go through shapeSteer() (src/core/input.js), which applies
// the sensitivity and the response curve. Buttons and tilt are smoothed in
// update(dt), which the game calls once per simulation step.
import { injectStyles } from './styles.js';
import {
  wheelCurve, steerTravel, rampSteer, angleDelta, tiltAngle, tiltToSteer, tiltFilter, sliderRaw,
  clampSensitivity, STEER_STYLES, TILT_WAIT, stickSprint,
} from '../core/input.js';
import { WEAPONS, WEAPON_IDS } from '../core/weapons.js';
import { hudScale, hudSizeName, DEFAULT_HUD_SIZE } from '../core/hudsize.js';
import {
  HOLD_MS, RING_PX, WHEEL_KEEP, WHEEL_CANCEL, WHEEL_SHOW_DEG, WHEEL_MODES, wheelIndex, placeWheel, createDragSteer, driveWeapons, nextInList,
} from './wheel.js';

const STICK_RANGE = 56; // px of drag for full stick
const STICK_DEAD = 0.1;
const PAD_H = 56; // the slider pad is the steering slot wide (160, or 140 at 780x360; docs/REVAMP.md 6.5)
const PAD_KNOB_RANGE = 56; // px of knob travel drawn inside the pad
const STICK_W = 128; // 112 on short screens (300 px high or less), see stickW()
const TILT_WAIT_MS = TILT_WAIT * 1000; // no orientation events by then: no sensor

// Hand-drawn 24x24 line icons.
const ICONS = {
  phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M10.5 18h3"/>',
  boost: '<path d="M13 3L5 13h6l-1 8 8-11h-6z"/>',
  handbrake: '<path d="M5 19l9-11"/><circle cx="16" cy="6" r="2.5"/><path d="M4 21h9"/>',
  horn: '<path d="M4 9h4l6-4v14l-6-4H4z"/><path d="M17 9c1.6 1.6 1.6 4.4 0 6"/>',
  exit: '<path d="M10 4H5v16h5"/><path d="M9 12h11M16 8l4 4-4 4"/>',
  // VIEW (cycle the camera): an eye, so it is not mistaken for the Photo mode camera.
  view: '<path d="M2.5 12s3.6-6 9.5-6 9.5 6 9.5 6-3.6 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="2.8"/>',
  camera: '<rect x="3" y="7" width="18" height="12" rx="3"/><circle cx="12" cy="13" r="3.4"/><path d="M9 7l1.5-2h3L15 7"/>',
  enter: '<path d="M3 16v-4l2-5h12l3 5v4z"/><circle cx="7.5" cy="17" r="1.6"/><circle cx="15.5" cy="17" r="1.6"/>',
  run: '<circle cx="14" cy="5" r="2"/><path d="M6 21l4-6 3 2 3-6-3-2-3 3-3-1M13 10l4 2 3-1"/>',
  down: '<path d="M6 9l6 6 6-6"/><path d="M6 4l6 6 6-6"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
  radio: '<rect x="3" y="9" width="18" height="11" rx="2"/><path d="M7 9l10-5"/><circle cx="8.5" cy="14.5" r="2.2"/><path d="M14 13h4M14 16.5h4"/>',
  gas: '<path d="M6 15l6-6 6 6"/><path d="M6 20l6-6 6 6"/>',
  brake: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  left: '<path d="M15 5l-7 7 7 7"/><path d="M20 5l-7 7 7 7" opacity="0.5"/>',
  right: '<path d="M9 5l7 7-7 7"/><path d="M4 5l7 7-7 7" opacity="0.5"/>',
  fire: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/><circle cx="12" cy="12" r="1.2"/>',
  lock: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><circle cx="12" cy="12" r="3"/>',
  swap: '<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
  reload: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  respawn: '<circle cx="12" cy="7" r="2.4"/><path d="M8 20v-5a4 4 0 0 1 8 0v5"/><path d="M4 11a8 8 0 0 1 3-6M20 11a8 8 0 0 0-3-6" opacity="0.6"/>',
  more: '<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>',
  // Armed craft (original line drawings).
  gun: '<path d="M3 10h12l2-2h4v8h-4l-2-2H3z"/><path d="M6 14v3M10 14v3"/>',
  missile: '<path d="M4 18l9-9 4-1-1 4-9 9z"/><path d="M6 14l-3 1 2 2M10 18l-1 3-2-2M17 4l3 3"/>',
  bomb: '<path d="M12 3v3"/><path d="M8 6h8l1 3v5a5 5 0 0 1-10 0V9z"/><path d="M9 21l3-2 3 2"/>',
  detonate: '<rect x="5" y="9" width="14" height="11" rx="2"/><path d="M9 9V6h6v3M12 4V2M8 14h8"/>',
  siren: '<path d="M7 18v-6a5 5 0 0 1 10 0v6"/><path d="M5 18h14v3H5zM12 3v2M4 7l1.5 1M20 7l-1.5 1"/>',
  extra: '<path d="M12 3c3 4 5 6.5 5 10a5 5 0 0 1-10 0c0-2 1-3.6 2-5 .6 1.2 1.2 1.8 2 2 .6-2.4 0-4.6 1-7z"/>',
  cannon: '<circle cx="8" cy="15" r="5"/><path d="M11 12l9-6M12 14l9-5"/>',
};
const FAN_S = 4; // the fan folds away this long after the last use (simulation time, counted in update)
const FAN_ROWS = 2; // fan items per column; at most 4 columns (8 items: HAND and the drive-by SWAP joined in 0.49.0)
const LOW_AMMO = 0.25; // show the reload chip at or below this magazine fraction
// Weapon icons (24x24, original line drawings).
export const WEAPON_ICONS = {
  wrench: '<path d="M14.5 4.5a4 4 0 0 0-4.8 5.3L4 15.5 6.5 18l5.7-5.7a4 4 0 0 0 5.3-4.8l-2.4 2.4-2.3-.5-.5-2.3z"/>',
  pistol: '<path d="M3 8h17v4h-8l-1 2h-3l-1 5H4l1-7H3z"/><path d="M12 12v-1"/>',
  smg: '<path d="M2 9h19v3h-6v2h-3l-1 5H8l1-5H6l-1-2H2z"/><path d="M14 14l1 4h-2"/>',
  scatter: '<path d="M2 10h14l5-1v4l-5-1H8l-2 6H3l2-6H2z"/><path d="M10 10v2"/>',
  lobber: '<rect x="3" y="9" width="15" height="5" rx="2"/><path d="M18 10l3-1v5l-3-1M7 14v4M12 14v3"/>',
  fizz: '<rect x="7" y="7" width="10" height="13" rx="2"/><path d="M9 7V5h6v2M10 4l1-2M7 11h10"/>',
  sticky: '<path d="M6 12a6 6 0 0 1 12 0v5H6z"/><path d="M4 17h16M9 12h6M12 6V3"/><circle cx="12" cy="3" r="1"/>',
};

// The steering wheel: an original three-spoke design drawn here.
// 0.13.7: a dark glass rim with thin light edges, grips that light up under the thumb, an accent top mark.
// The view ring's slices (hold VIEW): a pictogram and a short name per camera view; the middle of the
// ring spells the name out. A view without one here shows the eye and its own name.
const CAR_SIDE = '<path d="M9 18h12v-3.2l-2.6-.8-1.6-3h-4.6L10.4 14 9 14.4z"/>';
const VIEW_ICONS = {
  Chase: CAR_SIDE + '<circle cx="4" cy="11" r="1.8"/><path d="M6.4 12l1.8 .9"/>',
  'Far chase': CAR_SIDE + '<circle cx="3.2" cy="5" r="1.8"/><path d="M5 6.6l1.2 1.1M7.6 9l1.2 1.1"/>',
  Cinematic: '<rect x="3" y="10" width="18" height="10" rx="2"/><path d="M3 10l1.5-4.5L21 4.2 20.6 7 3 10M8.4 5.2l1.6 3M13.6 4.8l1.6 3"/>',
  Overhead: '<rect x="8" y="3.5" width="8" height="17" rx="3"/><path d="M8.6 9h6.8M8.6 15.5h6.8"/>',
  Bumper: '<path d="M2.5 12h19v4.5h-19zM6 16.5V19M18 16.5V19M2.5 8.5c3-2 16-2 19 0"/>',
  Hood: '<path d="M2.5 19c1.5-7 17.5-7 19 0M12 13.8V10M4 6.5h16"/>',
  Cockpit: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.2"/><path d="M3.8 11h6M14.2 11h6M12 14.2v6.2"/>',
  Close: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20.5c0-4.4 3.2-7 7.5-7s7.5 2.6 7.5 7"/>',
  Bow: '<path d="M12 3.5l5.5 12h-11zM3 19.5c1.5 1.3 3 1.3 4.5 0s3-1.3 4.5 0 3 1.3 4.5 0 3-1.3 4.5 0"/>',
  Gunner: '<circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/>',
};
const VIEW_SHORT = { 'Far chase': 'FAR', Cinematic: 'CINEMA', Overhead: 'TOP' };
const WHEEL_SVG = '<svg viewBox="0 0 150 150" aria-hidden="true">'
  + '<path d="M19 82 L57 78 L75 90 L93 78 L131 82" class="rw-w-spoke"/>'
  + '<path d="M75 90 L75 131" class="rw-w-spoke"/>'
  + '<circle cx="75" cy="75" r="64" class="rw-w-rim"/>'
  + '<circle cx="75" cy="75" r="70.5" class="rw-w-edge"/>'
  + '<circle cx="75" cy="75" r="57.5" class="rw-w-edge"/>'
  + '<path d="M14.5 62 A62 62 0 0 1 36 27" class="rw-w-grip"/>'
  + '<path d="M114 27 A62 62 0 0 1 135.5 62" class="rw-w-grip"/>'
  + '<circle cx="75" cy="80" r="17" class="rw-w-hub"/>'
  + '<path d="M67 83 l8 -7 l8 7" class="rw-w-mark"/>'
  + '<rect x="70" y="4" width="10" height="17" rx="3" class="rw-w-top"/>'
  + '</svg>';

function svg(name) {
  const body = Object.prototype.hasOwnProperty.call(ICONS, name) ? ICONS[name] : ''; // never write an unknown name as markup
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
}

function el(tag, cls, parent) {
  const e = document.createElement(tag);
  e.className = cls;
  if (parent) parent.appendChild(e);
  return e;
}

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// opts.onSteerFallback(style, reason): tilt was asked for but cannot work
// (no sensor, permission denied); the controls have switched to 'wheel'.
export function createTouchControls(root, input, opts = {}) {
  injectStyles();
  if (getComputedStyle(root).position === 'static') root.style.position = 'relative';

  const src = input.addSource({
    steer: 0, throttle: 0, brake: 0, handbrake: false,
    moveX: 0, moveY: 0, sprint: false, pitch: 0, boost: false,
  });
  // On foot the stick's ring and the RUN button each ask for the sprint; a
  // stick move never cancels a held RUN (it did: run, then a walk at the
  // next touch move).
  // held: the stick is under a thumb on foot. RUN alone (owner 2026-12-20,
  // "the run button doesn't do anything": it only sped up a walk the stick
  // asked for) runs straight ahead, the way the camera looks.
  const run = { stick: false, button: false, held: false };
  const layer = el('div', 'rw-touch rw-mode-car rw-steer-wheel', root);
  const MODES = ['foot', 'car', 'boat', 'plane', 'heli', 'tank'];
  // Gated elements show only in the modes listed by their rw-m-* classes.
  const gate = (b, ...modes) => { b.classList.add('rw-gated', ...modes.map((m) => 'rw-m-' + m)); return b; };
  const cleanups = []; // functions run on releaseAll()
  const listeners = [];

  function on(target, type, fn, o) {
    target.addEventListener(type, fn, o);
    listeners.push([target, type, fn, o]);
  }

  // Generic tracker: one pointer per control, with capture.
  // handlers: { down(e), move(e), up() }
  // A finger that lifts or is canceled anywhere ends its control even if the
  // element missed the event (capture refused, the element hidden meanwhile):
  // nothing stays held. `enders` holds one (pointerId, end) pair per control.
  const enders = [];
  function track(target, handlers) {
    let id = null;
    const end = (e) => {
      if (id === null) return;
      id = null;
      handlers.up(e);
    };
    cleanups.push(end);
    enders.push((e) => { if (id !== null && e.pointerId === id) end(e); });
    on(target, 'pointerdown', (e) => {
      if (id !== null) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      id = e.pointerId;
      try { target.setPointerCapture(id); } catch { /* pointer already gone */ }
      handlers.down(e);
    });
    on(target, 'pointermove', (e) => {
      if (e.pointerId !== id) return;
      e.preventDefault();
      handlers.move(e);
    });
    const finish = (e) => { if (e.pointerId === id) end(e); };
    on(target, 'pointerup', finish);
    on(target, 'pointercancel', finish);
    on(target, 'lostpointercapture', finish);
  }

  function vibrate() {
    if (navigator.vibrate) navigator.vibrate(8);
  }

  // A round/pedal button. onDown/onUp do the actual input work.
  function makeButton(cls, label, icon, text, onDown, onUp, buzz = true, hooks = null) {
    const b = el('button', 'rw-btn ' + cls, layer);
    b.type = 'button';
    b.tabIndex = -1;
    b.setAttribute('aria-label', label);
    // The button box is the hit area and never changes size; the face
    // inside is what shrinks and dims while idle.
    const f = el('span', 'rw-face', b);
    f.innerHTML = (icon ? svg(icon) : '') + (text ? `<span>${text}</span>` : '');
    track(b, {
      down(e) { b.classList.add('rw-down'); if (buzz) vibrate(); onDown(e); },
      move(e) { if (hooks && hooks.move) hooks.move(e); },
      up(e) { b.classList.remove('rw-down'); onUp(e); },
    });
    return b;
  }

  // A button that maps to a named input button.
  function nameButton(cls, label, icon, text, name) {
    return makeButton(cls, label, icon, text, () => input.press(name), () => input.release(name));
  }

  // ----- state -----
  let mode = 'car';
  let style = 'wheel';
  let sensitivity = 1;
  let leftHanded = false;
  let raw = 0; // raw steering -1..1 before the response curve
  const steerMode = () => mode === 'car' || mode === 'boat';
  const setRaw = (x) => {
    raw = clamp(x, -1, 1);
    src.steer = steerMode() ? wheelCurve(raw) : 0; // sensitivity changes the travel, not the curve (docs/REVAMP.md 6.3)
  };

  // ----- camera drag (60% of the screen away from the stick, under the buttons) -----
  const look = el('div', 'rw-zone rw-look', layer);
  const lastLook = { x: 0, y: 0 };
  // `lookHeld` tells the first-person views (chasecam.js) a finger is on
  // the look area, so the head stays turned until it lifts, then springs back.
  input.lookHeld = false;
  track(look, {
    down(e) { lastLook.x = e.clientX; lastLook.y = e.clientY; input.lookHeld = true; },
    move(e) {
      input.lookX += e.clientX - lastLook.x;
      input.lookY += e.clientY - lastLook.y;
      lastLook.x = e.clientX;
      lastLook.y = e.clientY;
    },
    up() { input.lookHeld = false; },
  });

  // ----- steering / stick zone: mode and style decide what it does -----
  // The zone is the whole left 40 percent of the screen below the minimap
  // (right 40 percent when left-handed): a thumb may start anywhere in it.
  // The drawn wheel, pad and arrow pads only show it.
  const zone = el('div', 'rw-zone rw-stickzone', layer);
  const pad = gate(el('div', 'rw-pad rw-st-slider', layer), 'car', 'boat');
  const padKnob = el('div', 'rw-knob', pad);
  const wheel = gate(el('div', 'rw-wheel rw-st-wheel', layer), 'car', 'boat');
  const wheelRot = el('div', 'rw-wheel-rot', wheel);
  wheelRot.innerHTML = WHEEL_SVG;
  const stick = gate(el('div', 'rw-stick', layer), 'foot', 'plane', 'heli', 'tank');
  const stickKnob = el('div', 'rw-knob', stick);
  const origin = { x: 0, y: 0 };
  // Wheel style: a relative drag (src/ui/wheel.js createDragSteer).
  const drag = createDragSteer();
  input.wheelRead = drag; // the feedback report reads its stroke counts and the style it learned (core/steertrace.js)
  // Slider: relative to where the thumb landed (like the wheel, only horizontal travel).
  const slide = { x0: 0 };
  // Buttons style: a thumb on the zone (not on an arrow pad) steers by side.
  let zoneSide = 0;
  let wheelShown = 0; // drawn wheel angle, deg

  // The inset in px. The custom property holds an unevaluated max(env(...)),
  // so a probe element resolves it.
  const insetProbe = el('div', 'rw-inset-probe', layer);
  insetProbe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:0;height:0';
  function safeInset(name) {
    insetProbe.style.paddingLeft = `var(${name})`;
    return parseFloat(getComputedStyle(insetProbe).paddingLeft) || 0;
  }
  // Rest positions (bottom corner) so the control is visible before touching.
  // 120 on short screens (Chrome's bars showing), so MORE's fan clears it left-handed.
  const slotSize = (r) => (r.height <= 300 ? 120 : r.height < 380 ? 140 : 160);
  const stickW = (r) => (r.height <= 300 ? 112 : STICK_W);
  // The HUD size (core/hudsize.js): the pad and the stick are zoomed by k in CSS like every control, so
  // their sizes and offsets here are k times the layout values and the translate is divided back by k.
  let hudK = 1;
  let hudSize = ''; // set by setHudSize below; '' while the controls are built (folding actions start in the fan)
  function restPosition(k = hudK) {
    const r = root.getBoundingClientRect();
    const slider = steerMode();
    // The steering slot (docs/REVAMP.md 6.5): 160 square at 915x412, 140 at 780x360.
    const slot = slotSize(r) * k;
    const gap = (r.height < 380 ? 16 : 12) * k;
    const h = (slider ? PAD_H : stickW(r)) * k;
    const y = r.bottom - safeInset('--rw-sb') - gap - (slider ? h / 2 : slot / 2);
    if (leftHanded) return { x: r.right - safeInset('--rw-sr') - 16 * k - slot / 2, y };
    return { x: r.left + safeInset('--rw-sl') + 16 * k + slot / 2, y };
  }
  function placeBase(base, cx, cy) {
    const r = root.getBoundingClientRect();
    const w = (base === pad ? slotSize(r) : stickW(r)) * hudK;
    const h = (base === pad ? PAD_H : stickW(r)) * hudK;
    base.style.transform = `translate(${Math.round((cx - r.left - w / 2) / hudK)}px, ${Math.round((cy - r.top - h / 2) / hudK)}px)`;
  }
  function placeRest() {
    const p = restPosition();
    placeBase(steerMode() ? pad : stick, p.x, p.y);
  }

  // The drawn wheel follows the input (deg); spring: ease back to center.
  function setWheelAngle(deg, spring) {
    const a = Math.round(clamp(deg, -WHEEL_SHOW_DEG, WHEEL_SHOW_DEG) * 10) / 10;
    wheel.classList.toggle('rw-spring', !!spring);
    if (a === wheelShown && !spring) return;
    wheelShown = a;
    wheelRot.style.transform = a ? `rotate(${a.toFixed(1)}deg)` : '';
  }
  function zoneSideOf(x) {
    const b = wheelSlot();
    return x < b ? -1 : 1;
  }
  // Center x of the steering slot (the arrow pads sit either side of it).
  function wheelSlot() {
    const p = restPosition();
    return p.x;
  }

  track(zone, {
    down(e) {
      maybeAskTilt();
      if (steerMode()) {
        if (style === 'tilt') {
          // A touch in the steering zone re-centers tilt (the bar is a display).
          tilt.zero += tilt.smooth;
          tilt.smooth = 0;
          vibrate();
        } else if (style === 'wheel') {
          // The drag reads rotation about the steering slot's center at the Large size, whatever the
          // HUD size draws: the tuned wheel feel (src/ui/wheel.js) does not change with the drawing.
          const r = root.getBoundingClientRect();
          const c = restPosition(1);
          drag.down(e.clientX, e.clientY, c.x, r.bottom - safeInset('--rw-sb') - (r.height < 380 ? 16 : 12) - slotSize(r) / 2);
          wheel.classList.add('rw-active');
          setRaw(0);
          setWheelAngle(0, false);
        } else if (style === 'slider') {
          // Relative: where the thumb lands is the center, the travel from
          // there is the value (no jump wherever it lands); the knob shows it.
          slide.x0 = e.clientX;
          pad.classList.add('rw-active');
          applySlider(e.clientX);
        } else if (style === 'buttons') {
          zoneSide = zoneSideOf(e.clientX);
          if (zoneSide) btn.last = zoneSide;
        }
        return;
      }
      const r = root.getBoundingClientRect();
      origin.x = e.clientX;
      origin.y = e.clientY;
      const half = stickW(r) * hudK / 2;
      const zl = leftHanded ? r.left + r.width * 0.6 : r.left;
      const zr = leftHanded ? r.right : r.left + r.width * 0.4;
      placeBase(stick,
        clamp(e.clientX, zl + half + 6, zr - half - 6),
        clamp(e.clientY, r.top + half + 6, r.bottom - half - 6));
      stick.classList.add('rw-active');
      applyStick(e.clientX, e.clientY);
    },
    move(e) {
      if (steerMode()) {
        if (style === 'wheel') {
          setRaw(drag.move(e.clientX, e.clientY, sensitivity));
          setWheelAngle(wheelCurve(raw) * WHEEL_SHOW_DEG, false); // the drawn wheel shows the steer sent, curve and all
        } else if (style === 'slider') applySlider(e.clientX);
        else if (style === 'buttons') {
          const sd = zoneSideOf(e.clientX);
          if (sd !== zoneSide) { zoneSide = sd; btn.last = sd; }
        }
        return;
      }
      applyStick(e.clientX, e.clientY);
    },
    up() {
      if (style === 'wheel' || style === 'slider') setRaw(0);
      drag.up();
      zoneSide = 0;
      src.moveX = 0; src.moveY = 0; src.pitch = 0;
      run.stick = false;
      run.held = false;
      src.sprint = run.button; // RUN may still be held
      if (run.button && mode === 'foot') src.moveY = 1; // and runs on straight ahead
      if (!steerMode()) src.steer = 0;
      if (mode === 'tank') { src.throttle = 0; src.brake = 0; }
      wheel.classList.remove('rw-active');
      setWheelAngle(0, true);
      padKnob.style.transform = '';
      stickKnob.style.transform = '';
      pad.classList.remove('rw-active');
      stick.classList.remove('rw-active', 'rw-sprint');
      placeRest();
    },
  });

  function applySlider(x) {
    // past full lock the anchor follows, so turning back answers at once
    const full = steerTravel('slider', sensitivity);
    if (x - slide.x0 > full) slide.x0 = x - full;
    else if (x - slide.x0 < -full) slide.x0 = x + full;
    const v = sliderRaw(x, slide.x0, sensitivity);
    setRaw(v);
    padKnob.style.transform = `translateX(${(v * PAD_KNOB_RANGE).toFixed(1)}px)`;
  }

  function applyStick(x, y) {
    const dx = x - origin.x;
    const dy = y - origin.y;
    const rawMag = Math.hypot(dx, dy) / STICK_RANGE;
    const k = rawMag > 1 ? 1 / rawMag : 1; // clamp vector to the unit circle
    const nx = dx / STICK_RANGE * k;
    const ny = dy / STICK_RANGE * k;
    const mag = Math.min(rawMag, 1);
    const live = mag >= STICK_DEAD;
    if (mode === 'foot') {
      run.held = true;
      src.moveX = live ? nx : 0;
      src.moveY = live ? -ny : 0; // screen y grows downward; up is forward
      run.stick = stickSprint(rawMag, run.stick);
      src.sprint = run.stick || run.button;
      stick.classList.toggle('rw-sprint', run.stick);
    } else if (mode === 'tank') {
      // Twin-stick tank (docs/ARMS.md section 3): up = forward demand,
      // down = brake then reverse, sideways = turn (pivot when |y| < 0.2).
      const fy = live ? -ny : 0;
      src.throttle = fy > 0 ? fy : 0;
      src.brake = fy < 0 ? -fy : 0;
      src.steer = live ? nx : 0;
      src.pitch = 0;
    } else {
      src.steer = live ? nx : 0;
      src.pitch = live ? -ny : 0; // stick up the screen = +1
    }
    stickKnob.style.transform = `translate(${(nx * STICK_RANGE).toFixed(1)}px, ${(ny * STICK_RANGE).toFixed(1)}px)`;
  }

  // ----- steering buttons (style 'buttons') -----
  const btn = { left: false, right: false, last: 0 };
  const btnTarget = () => {
    const l = btn.left || zoneSide < 0, r = btn.right || zoneSide > 0;
    if (l && r) return btn.last;
    return r ? 1 : l ? -1 : 0;
  };
  const sb = (b) => { b.classList.add('rw-st-buttons', 'rw-pri'); return gate(b, 'car', 'boat'); };
  sb(makeButton('rw-steerbtn rw-sleft', 'Steer left', 'left', '',
    () => { btn.left = true; btn.last = -1; }, () => { btn.left = false; }, false));
  sb(makeButton('rw-steerbtn rw-sright', 'Steer right', 'right', '',
    () => { btn.right = true; btn.last = 1; }, () => { btn.right = false; }, false));

  // ----- tilt (style 'tilt') -----
  const tiltBar = gate(el('button', 'rw-btn rw-tiltbar rw-st-tilt rw-pri', layer), 'car', 'boat');
  tiltBar.type = 'button';
  tiltBar.tabIndex = -1;
  tiltBar.setAttribute('aria-label', 'Tilt steering (tap the steering area to re-center)');
  tiltBar.setAttribute('aria-disabled', 'true');
  const tiltFace = el('span', 'rw-face', tiltBar);
  const tiltTrack = el('span', 'rw-tilt-track', tiltFace);
  const tiltDot = el('span', 'rw-tilt-dot', tiltTrack);
  el('span', 'rw-tilt-label', tiltFace).textContent = 'TILT';
  const tilt = {
    listening: false, gotEvent: false, asked: false, timer: 0,
    deg: 0, smooth: 0, zero: 0, onFallback: opts.onSteerFallback || null,
  };
  function onOrientation(e) {
    if (e.beta == null && e.gamma == null) return;
    tilt.gotEvent = true;
    const so = typeof screen !== 'undefined' && screen.orientation && Number.isFinite(screen.orientation.angle)
      ? screen.orientation.angle : Number(window.orientation) || 0;
    tilt.deg = tiltAngle(e.beta, e.gamma, so);
  }
  function stopTilt() {
    if (tilt.listening) window.removeEventListener('deviceorientation', onOrientation);
    tilt.listening = false;
    clearTimeout(tilt.timer);
  }
  function tiltFails(reason) {
    stopTilt();
    if (style !== 'tilt') return;
    applyStyle('wheel');
    if (tilt.onFallback) tilt.onFallback('wheel', reason);
  }
  function listenTilt() {
    if (tilt.listening) return;
    tilt.listening = true;
    tilt.gotEvent = false;
    window.addEventListener('deviceorientation', onOrientation);
    clearTimeout(tilt.timer);
    tilt.timer = setTimeout(() => { if (!tilt.gotEvent) tiltFails('no-sensor'); }, TILT_WAIT_MS);
  }
  // iOS-style permission needs a user gesture: called from taps and the menu.
  function maybeAskTilt() {
    if (style !== 'tilt' || tilt.listening) return;
    const D = window.DeviceOrientationEvent;
    if (!D) { tiltFails('unsupported'); return; }
    if (typeof D.requestPermission === 'function') {
      if (tilt.asked) return;
      // The browser only shows the question during a tap: wait for one.
      const ua = navigator.userActivation;
      if (ua && !ua.isActive) return;
      tilt.asked = true;
      let p;
      try { p = D.requestPermission(); } catch { tilt.asked = false; return; }
      Promise.resolve(p).then((res) => {
        if (style !== 'tilt') return;
        if (res === 'denied') tiltFails('denied');
        else listenTilt(); // 'granted' or undecided: the event timeout decides
      }, () => { tilt.asked = false; }); // no gesture after all: ask on the next tap
      return;
    }
    listenTilt();
  }
  function drawTilt(x) {
    tiltDot.style.transform = `translateX(${(x * 60).toFixed(1)}px)`;
  }

  // ----- action registry, the "more" fan and the layout slots -----
  // pri: stays on screen. sec: folds into the fan behind the "more" button.
  // Positions come from CSS slots (see styles.js): the code only numbers
  // the fan items (--c column, --r row).
  const pri = (b) => { b.classList.add('rw-pri'); return b; };
  const actions = [];
  let fanOpen = false, fanLeft = 0, fanHeld = 0, hudFull = false;
  let fanDirty = true;
  let compact = false; // setCompact: the reworked menu preview trims the fan
  const more = pri(makeButton('rw-more', 'More controls', 'more', '', () => {
    setFan(!fanOpen);
    armFan();
  }, () => {}, false));
  more.setAttribute('aria-expanded', 'false');
  more.setAttribute('aria-haspopup', 'true');
  function setFan(open) {
    if (open === fanOpen) return;
    fanOpen = open;
    layer.classList.toggle('rw-fan-open', open);
    more.setAttribute('aria-expanded', String(open));
    if (!open) fanLeft = 0;
  }
  // (Re)start the fold-away timer; it waits while a fan button is held.
  function armFan() {
    // Counted down in update() in simulation steps, not a wall-clock timer (CLAUDE.md: no wall clock in
    // logic): a slow frame or a paused game never folds the fan under a thumb on its way to it.
    fanLeft = fanOpen && !fanHeld ? FAN_S : 0;
  }
  // Keyboard users: Enter or Space on the focused more button.
  on(more, 'click', (e) => { if (e.detail === 0) { setFan(!fanOpen); armFan(); } });
  // A touch anywhere else folds the fan; the touch itself still goes through.
  on(document, 'pointerdown', (e) => {
    if (!fanOpen || fanHeld) return; // a held fan button keeps it open
    const t = e.target;
    if (t && t.closest && t.closest('.rw-more, .rw-sec')) return;
    setFan(false);
  }, true);

  // Register a control. Returns { id, el, remove() }. See docs/UI.md.
  function addAction(def) {
    // def.fold (HAND, the drive-by SWAP; 0.49.0): a slotted primary at the Large HUD size, a fan
    // cell at Small and Medium (setHudSize re-files it). Everything else keeps its group.
    const fold = def.group === 'primary' && !!def.slot && !!def.fold;
    const sec = def.group !== 'primary' || (fold && hudSize !== 'large');
    const named = def.input;
    const press = def.press || (named ? () => input.press(named) : () => {});
    const release = def.release || (named ? () => input.release(named) : () => {});
    const a = {
      id: String(def.id), sec, visible: typeof def.visible === 'function' ? def.visible : null,
      hideWhen: typeof def.hideWhen === 'function' ? def.hideWhen : null, // hidden while this is true (BOOST yields its cell)
      modes: Array.isArray(def.modes) && def.modes.length ? def.modes.filter((m) => MODES.includes(m)) : MODES.slice(),
      vis: true, c: -1, r: -1, el: null, fold,
    };
    // def.pointer { down(e), move(e), up(e) } replaces press/release for
    // fingers (keyboard clicks still use press/release): the SWAP wheel.
    const ptr = def.pointer || null;
    const idc = a.id.replace(/[^a-z0-9_-]/gi, '');
    a.slotName = def.slot ? String(def.slot).replace(/[^a-z0-9_-]/gi, '') : '';
    const slot = !sec ? a.slotName : '';
    a.slot = slot;
    const b = makeButton(`rw-act ${sec ? 'rw-sec' : slot ? `rw-pri rw-slot rw-slot-${slot}` : 'rw-pri rw-extra'} rw-a-${idc}`,
      def.label || a.id, def.icon || null, def.text || '',
      (e) => { if (a.sec) { fanHeld++; armFan(); } if (ptr) ptr.down(e); else press(); },
      (e) => {
        if (ptr) ptr.up(e); else release();
        // keepFan (VIEW, QA 0.48.4): the fan stays open for the next tap (it folds on its timer),
        // since the folded VIEW sits under the more button and a second tap there closed the fan.
        if (a.sec) { fanHeld = Math.max(0, fanHeld - 1); if (!fanHeld) { if (def.keepFan) armFan(); else setFan(false); } }
      }, def.buzz !== false, ptr);
    b.dataset.action = a.id;
    gate(b, ...a.modes);
    b.tabIndex = sec ? 0 : -1;
    // Keyboard: Enter or Space is a quick press.
    on(b, 'click', (e) => {
      if (e.detail !== 0) return;
      press();
      setTimeout(release, 60);
      if (a.sec && !def.keepFan) setFan(false);
    });
    a.el = b;
    if (a.visible) a.vis = !!a.visible();
    if (a.hideWhen && a.hideWhen()) a.vis = false;
    b.classList.toggle('rw-off', !a.vis);
    actions.push(a);
    fanDirty = true;
    refreshActions(); // BOOST yields its cell at once to a new offer
    return {
      id: a.id,
      el: b,
      remove() {
        const i = actions.indexOf(a);
        if (i < 0) return;
        actions.splice(i, 1);
        b.remove();
        fanDirty = true;
        refreshActions();
      },
    };
  }

  // Re-evaluate visible() callbacks (cheap; allocation free), then renumber.
  // Actions with hideWhen run in a second pass so they see this step's state.
  function refreshActions() {
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < actions.length; i++) {
        const a = actions[i];
        if ((pass === 1) !== !!a.hideWhen) continue;
        if (!a.visible && !a.hideWhen) continue;
        let v = a.visible ? !!a.visible() : true;
        if (v && a.hideWhen && a.hideWhen()) v = false;
        if (v !== a.vis) {
          a.vis = v;
          a.el.classList.toggle('rw-off', !v);
          fanDirty = true;
        }
      }
    }
    if (fanDirty) layoutActions();
  }

  // An unslotted primary (GARAGE, TALK) is on offer: it takes the BOOST cell.
  function offerShowing() {
    for (let i = 0; i < actions.length; i++) {
      const a = actions[i];
      if (!a.sec && !a.slot && a.vis && a.modes.includes(mode)) return true;
    }
    return false;
  }

  // Number the fan items; unslotted primaries share the one cell above MORE
  // (the BOOST cell, docs/REVAMP.md 6.12): a second one waits, nothing ever
  // uses the cell above it.
  function layoutActions() {
    fanDirty = false;
    let n = 0, e = 0;
    // The fan is 3 columns by 2 rows (docs/REVAMP.md 6.5); slot actions
    // (HAND, SWAP, RUN, the weapon arc) have fixed rectangles of their own.
    for (const a of actions) {
      if (!a.vis || !a.modes.includes(mode) || a.slot) continue;
      if (a.sec) {
        const r = n % FAN_ROWS, c = (n / FAN_ROWS) | 0;
        n++;
        if (c !== a.c) { a.c = c; a.el.style.setProperty('--c', c); }
        if (r !== a.r) { a.r = r; a.el.style.setProperty('--r', r); }
      } else {
        a.el.classList.toggle('rw-spare', e > 0);
        e++;
      }
    }
    more.classList.toggle('rw-off', n === 0);
  }

  // ----- primary: car / boat buttons -----
  const cb = (b) => gate(pri(b), 'car', 'boat');
  cb(makeButton('rw-pedal rw-brake', 'Brake / reverse', 'brake', 'BRAKE',
    () => { src.brake = 1; }, () => { src.brake = 0; }, false));
  // First drive: GAS glows until its first press (setGasHint; first-player QA: at rest it was the faintest control).
  const gasBtn = cb(makeButton('rw-pedal rw-gas', 'Gas', 'gas', 'GAS',
    () => { src.throttle = 1; gasBtn.classList.remove('rw-gas-hint'); }, () => { src.throttle = 0; }, false));
  // One EXIT for car and boat; setMode names it for the craft (screen readers, the touch lab matrix).
  const carExit = cb(nameButton('rw-exit', 'Exit car', 'exit', 'EXIT', 'enter'));

  // ----- primary: plane / heli buttons -----
  const pedals = (mode2, cls, label, icon, text, axis, value) => gate(pri(makeButton(
    `rw-pedal ${cls}`, label, icon, text,
    () => { src[axis] = value; }, () => { src[axis] = 0; }, false)), mode2);
  pedals('plane', 'rw-brake', 'Plane brake', 'brake', 'BRAKE', 'brake', 1);
  pedals('plane', 'rw-gas', 'Thrust', 'gas', 'THRUST', 'throttle', 1);
  pedals('heli', 'rw-brake rw-tall', 'Descend', 'down', 'DOWN', 'brake', 1);
  pedals('heli', 'rw-gas rw-tall', 'Climb', 'gas', 'UP', 'throttle', 1);
  for (const m of ['plane', 'heli']) gate(pri(nameButton('rw-exit', 'Exit aircraft', 'exit', 'EXIT', 'enter')), m);
  // Tank: the left stick drives, the right half aims (camera drag); its
  // CANNON, COAX and LOCK come from armsctl.js.
  gate(pri(nameButton('rw-exit rw-texit', 'Exit tank', 'exit', 'EXIT', 'enter')), 'tank');

  // ----- primary: foot -----
  const enterBtn = gate(pri(nameButton('rw-enter', 'Enter car', 'enter', 'ENTER', 'enter')), 'foot');
  let enterReady = null;

  // ----- combat (docs/COMBAT.md "Touch controls", "Drive-by") -----
  // FIRE: hold for automatic fire. The same finger may slide to aim:
  // moving it feeds the camera drag like the look area does.
  function fireButton(cls, label, text) {
    const b = el('button', 'rw-btn rw-cmb rw-pri ' + cls, layer);
    b.type = 'button';
    b.tabIndex = -1;
    b.setAttribute('aria-label', label);
    el('span', 'rw-face', b).innerHTML = svg('fire') + `<span>${text}</span><b class="rw-fire-mag"></b>`;
    const last = { x: 0, y: 0 };
    track(b, {
      down(e) { b.classList.add('rw-down'); vibrate(); last.x = e.clientX; last.y = e.clientY; input.press('fire'); },
      move(e) {
        input.lookX += e.clientX - last.x;
        input.lookY += e.clientY - last.y;
        last.x = e.clientX;
        last.y = e.clientY;
      },
      up(e) {
        b.classList.remove('rw-down');
        // Lifted over the weapon icon (SWAP, or the more button it folds
        // into): cancel a throw being aimed.
        if (e && Number.isFinite(e.clientX) && overCancel(e.clientX, e.clientY)) {
          input.press('cancel');
          input.release('cancel');
        }
        input.release('fire');
      },
    });
    return b;
  }
  function overCancel(x, y) {
    for (const t of cancelTargets) {
      if (!t || !t.offsetParent) continue;
      const r = t.getBoundingClientRect();
      if (r.width > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
    }
    return false;
  }
  const cancelTargets = [];
  const fireFoot = gate(fireButton('rw-fire', 'Fire', 'FIRE'), 'foot');
  const fireCar = gate(fireButton('rw-dbfire', 'Drive-by fire', 'FIRE'), 'car', 'boat');
  const lockBtn = gate(pri(nameButton('rw-cmb rw-lock', 'Lock on', 'lock', 'LOCK', 'lock')), 'foot');
  // Reload chip next to FIRE: only while the magazine is low or empty.
  gate(pri(nameButton('rw-cmb rw-chipbtn', 'Reload (magazine low)', 'reload', 'RELOAD', 'reload')), 'foot');
  // The ammo counter (HUD Full only): tap to reload early. Shows the weapon too.
  const ammoBtn = gate(nameButton('rw-cmb rw-ammo', 'Ammo', null, '', 'reload'), 'foot', 'car', 'boat');
  ammoBtn.querySelector('.rw-face').innerHTML = '<i class="rw-ammo-icon"></i><span class="rw-ammo-txt"><b class="rw-ammo-n">-</b><small class="rw-ammo-of"></small></span>'
    + '<em class="rw-ammo-name"></em><i class="rw-ammo-bar"><i></i></i>';
  const ammoIcon = ammoBtn.querySelector('.rw-ammo-icon');
  const ammoN = ammoBtn.querySelector('.rw-ammo-n');
  const ammoOf = ammoBtn.querySelector('.rw-ammo-of');
  const ammoName = ammoBtn.querySelector('.rw-ammo-name');
  const ammoBar = ammoBtn.querySelector('.rw-ammo-bar i');
  const fireMags = [fireFoot.querySelector('.rw-fire-mag'), fireCar.querySelector('.rw-fire-mag')];
  // Last shown values, so per-frame calls only touch the DOM on change.
  const shown = { weapon: '', mag: -2, max: -2, reload: -1, locked: null, show: null, drive: null, chip: null };

  // ----- weapon wheel: hold SWAP, drag to a slice, lift to choose -----
  // A tap (under HOLD_MS) still cycles. The wheel is only open while the
  // SWAP finger is down; docs/UI.md "Weapon wheel". On foot it holds every
  // weapon; in a car or boat too, with the ones that cannot be fired from the
  // seat marked ON FOOT ONLY (WEAPONS[id].driveBy), never hidden.
  const footList = WEAPON_IDS.slice();
  const driveList = driveWeapons(WEAPONS, WEAPON_IDS);
  let wheelList = footList;
  let wheelN = footList.length;
  const wheelEl = el('div', 'rw-ww', layer);
  wheelEl.setAttribute('aria-hidden', 'true');
  el('div', 'rw-ww-disc', wheelEl);
  const wheelSlices = {}; // weapon id -> slice element
  for (const id of WEAPON_IDS) {
    const sl = el('div', 'rw-ww-slice', wheelEl);
    sl.setAttribute('role', 'img');
    sl.setAttribute('aria-label', WEAPONS[id].name);
    sl.dataset.weapon = id;
    sl.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${WEAPON_ICONS[id] || ICONS.fire}</svg><span>${id.toUpperCase()}</span>`;
    wheelSlices[id] = sl;
  }
  // Lay the slices of a list round the ring (slice 0 up, clockwise); the others hide.
  let laidList = null;
  function layWheel(list) {
    wheelList = list;
    wheelN = list.length;
    if (laidList === list) return;
    laidList = list;
    for (const id of WEAPON_IDS) wheelSlices[id].style.display = list.includes(id) ? '' : 'none';
    for (let i = 0; i < wheelN; i++) {
      const a = (i * Math.PI * 2) / wheelN;
      const sl = wheelSlices[list[i]];
      sl.style.left = `${(RING_PX + Math.sin(a) * 74).toFixed(1)}px`;
      sl.style.top = `${(RING_PX - Math.cos(a) * 74).toFixed(1)}px`;
    }
  }
  layWheel(footList);
  const wheelLabel = el('div', 'rw-ww-label', wheelEl);
  const wheelCtr = { x: 0, y: 0 }; // ring center in client px
  const wheelPos = { x: 0, y: 0 };
  const wheelAvoid = [{ l: 0, t: 0, r: 0, b: 0 }, { l: 0, t: 0, r: 0, b: 0 }];
  let wheelOpen = false, wheelSel = WHEEL_KEEP, swapTimer = 0, picker = null, swapFrom = null;
  let lockOf = null; // weapon id -> price while locked, 0 when owned (setWeaponLock)
  const drivingMode = () => mode === 'car' || mode === 'boat';
  function wheelText() {
    if (wheelSel === WHEEL_CANCEL) return 'Cancel';
    const id = wheelSel >= 0 ? wheelList[wheelSel] : shown.weapon;
    const price = lockOf ? lockOf(id) : 0;
    const foot = drivingMode() && wheelSel >= 0 && WEAPONS[id] && !WEAPONS[id].driveBy;
    return ((WEAPONS[id] && WEAPONS[id].name) || '') + (price > 0 ? '\nLOCKED ' + price.toLocaleString('en-US') : foot ? '\nON FOOT ONLY' : '');
  }
  function wheelPaint() {
    for (let i = 0; i < wheelN; i++) {
      const sl = wheelSlices[wheelList[i]];
      sl.classList.toggle('rw-lock', !!lockOf && lockOf(wheelList[i]) > 0); // locked until bought (systems/wallet.js)
      sl.classList.toggle('rw-foot', drivingMode() && !WEAPONS[wheelList[i]].driveBy); // cannot be fired from the seat
      sl.classList.toggle('rw-sel', i === wheelSel);
      sl.classList.toggle('rw-cur', wheelList[i] === shown.weapon);
    }
    wheelEl.classList.toggle('rw-ww-cancel', wheelSel === WHEEL_CANCEL);
    wheelLabel.textContent = wheelText();
  }
  function wheelClose() {
    clearTimeout(swapTimer);
    swapTimer = 0;
    if (!wheelOpen) return;
    wheelOpen = false;
    wheelEl.classList.remove('rw-ww-open');
    wheelEl.setAttribute('aria-hidden', 'true');
  }
  function wheelShow() {
    swapTimer = 0;
    const from = swapFrom;
    if (!from || !from.offsetParent) return; // SWAP is not on screen: no wheel
    layWheel(footList);
    if (wheelN < 2) return;
    const r = root.getBoundingClientRect();
    const sb = from.getBoundingClientRect();
    const keep = [layer.querySelector(drivingMode() ? '.rw-dbfire' : '.rw-fire'), layer.querySelector('.rw-pause')];
    for (let i = 0; i < 2; i++) {
      const q = keep[i] && keep[i].getBoundingClientRect();
      if (!q || !q.width) { wheelAvoid[i].l = wheelAvoid[i].r = -1e4; wheelAvoid[i].t = wheelAvoid[i].b = -1e4; continue; }
      wheelAvoid[i].l = q.left - r.left; wheelAvoid[i].r = q.right - r.left;
      wheelAvoid[i].t = q.top - r.top; wheelAvoid[i].b = q.bottom - r.top;
    }
    placeWheel(sb.left + sb.width / 2 - r.left, sb.top + sb.height / 2 - r.top, RING_PX, r.width, r.height, wheelAvoid, wheelPos);
    wheelCtr.x = wheelPos.x + r.left;
    wheelCtr.y = wheelPos.y + r.top;
    wheelEl.style.transform = `translate(${Math.round(wheelPos.x - RING_PX)}px, ${Math.round(wheelPos.y - RING_PX)}px)`;
    wheelSel = WHEEL_KEEP;
    wheelPaint();
    wheelOpen = true;
    wheelEl.classList.add('rw-ww-open');
    wheelEl.setAttribute('aria-hidden', 'false');
    vibrate();
    // A throw being aimed is canceled; the wheel then picks the weapon.
    input.press('cancel');
    input.release('cancel');
  }
  // The pointer hooks of one SWAP button (foot, or car and boat).
  function swapHooks(btnRef) {
    return {
      down() {
        swapFrom = btnRef();
        clearTimeout(swapTimer);
        swapTimer = setTimeout(wheelShow, HOLD_MS);
      },
      move(e) {
        if (!wheelOpen) return;
        const i = wheelIndex(e.clientX - wheelCtr.x, e.clientY - wheelCtr.y, wheelN);
        if (i === wheelSel) return;
        wheelSel = i;
        wheelPaint();
      },
      // e is undefined when releaseAll closes it (blur, mode change, hidden):
      // that never changes the weapon.
      up(e) {
        const lifted = !!e && e.type === 'pointerup';
        if (wheelOpen) {
          let i = wheelSel;
          if (lifted && Number.isFinite(e.clientX)) i = wheelIndex(e.clientX - wheelCtr.x, e.clientY - wheelCtr.y, wheelN);
          wheelClose();
          if (lifted && i >= 0 && picker) picker(wheelList[i]);
          return;
        }
        const held = swapTimer !== 0;
        wheelClose();
        if (!(lifted && held)) return;
        // quick tap: cycle (on foot through the combat system's 'swap'; in a
        // car or boat to the next drive-by weapon through the picker)
        if (drivingMode()) {
          // the next owned drive-by weapon; with none owned the pick opens the buy panel
          let nx = nextInList(driveList, shown.weapon);
          for (let n = 0; lockOf && nx && n < driveList.length && lockOf(nx) > 0; n++) nx = nextInList(driveList, nx);
          if (nx && picker) picker(nx);
        } else { input.press('swap'); input.release('swap'); }
      },
    };
  }

  // ----- view ring: hold VIEW, drag to a camera view, lift to choose (owner 2026-12-22) -----
  // A tap still goes to the next view. The ring is the weapon wheel's (same parts and classes, so one
  // restyle covers both); its slices are the views of the craft now, asked from the game when it opens.
  const VIEW_MAX = 8;
  const viewEl = el('div', 'rw-ww rw-vw', layer);
  viewEl.setAttribute('aria-hidden', 'true');
  el('div', 'rw-ww-disc', viewEl);
  const viewSlices = [];
  for (let i = 0; i < VIEW_MAX; i++) {
    const sl = el('div', 'rw-ww-slice', viewEl);
    sl.setAttribute('role', 'img');
    viewSlices.push(sl);
  }
  const viewLabel = el('div', 'rw-ww-label', viewEl);
  const viewCtr = { x: 0, y: 0 }, viewPos = { x: 0, y: 0 };
  const viewAvoid = [{ l: 0, t: 0, r: 0, b: 0 }];
  let viewSrc = null; // { names(), current(), pick(name) } from the game (setViewPicker)
  let viewNames = [], viewN = 0, viewCur = '', viewOpen = false, viewSel = WHEEL_KEEP, viewTimer = 0, viewFrom = null;
  function viewPaint() {
    for (let i = 0; i < viewN; i++) {
      viewSlices[i].classList.toggle('rw-sel', i === viewSel);
      viewSlices[i].classList.toggle('rw-cur', viewNames[i] === viewCur);
    }
    viewEl.classList.toggle('rw-ww-cancel', viewSel === WHEEL_CANCEL);
    viewLabel.textContent = viewSel === WHEEL_CANCEL ? 'Cancel' : viewSel >= 0 ? viewNames[viewSel] : viewCur;
  }
  function viewClose() {
    clearTimeout(viewTimer);
    viewTimer = 0;
    if (!viewOpen) return;
    viewOpen = false;
    layer.classList.remove('rw-vw-on');
    viewEl.classList.remove('rw-ww-open');
    viewEl.setAttribute('aria-hidden', 'true');
  }
  function viewShow() {
    viewTimer = 0;
    const from = viewFrom;
    if (!viewSrc || !from || !from.offsetParent) return; // VIEW is not on screen: no ring
    viewNames = viewSrc.names().slice(0, VIEW_MAX);
    viewN = viewNames.length;
    if (viewN < 2) return;
    viewCur = viewSrc.current();
    for (let i = 0; i < VIEW_MAX; i++) {
      const sl = viewSlices[i];
      sl.style.display = i < viewN ? '' : 'none';
      if (i >= viewN) continue;
      const name = viewNames[i], a = (i * Math.PI * 2) / viewN;
      if (sl.dataset.view !== name) {
        sl.dataset.view = name;
        sl.setAttribute('aria-label', name);
        sl.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${VIEW_ICONS[name] || ICONS.view}</svg><span>${VIEW_SHORT[name] || name.toUpperCase()}</span>`;
      }
      sl.style.left = `${(RING_PX + Math.sin(a) * 74).toFixed(1)}px`;
      sl.style.top = `${(RING_PX - Math.cos(a) * 74).toFixed(1)}px`;
    }
    const r = root.getBoundingClientRect();
    const sb = from.getBoundingClientRect();
    const q = layer.querySelector('.rw-pause') && layer.querySelector('.rw-pause').getBoundingClientRect();
    if (q && q.width) { viewAvoid[0].l = q.left - r.left; viewAvoid[0].r = q.right - r.left; viewAvoid[0].t = q.top - r.top; viewAvoid[0].b = q.bottom - r.top; } else viewAvoid[0].l = viewAvoid[0].r = viewAvoid[0].t = viewAvoid[0].b = -1e4;
    placeWheel(sb.left + sb.width / 2 - r.left, sb.top + sb.height / 2 - r.top, RING_PX, r.width, r.height, viewAvoid, viewPos);
    viewCtr.x = viewPos.x + r.left;
    viewCtr.y = viewPos.y + r.top;
    viewEl.style.transform = `translate(${Math.round(viewPos.x - RING_PX)}px, ${Math.round(viewPos.y - RING_PX)}px)`;
    viewSel = WHEEL_KEEP;
    viewPaint();
    viewOpen = true;
    layer.classList.add('rw-vw-on'); // the HUD's photo button and radio line step aside (styles.js)
    viewEl.classList.add('rw-ww-open');
    viewEl.setAttribute('aria-hidden', 'false');
    vibrate();
  }
  // The pointer hooks of one VIEW button (car and boat, or the fan's).
  function viewHooks(btnRef) {
    return {
      down() {
        viewFrom = btnRef();
        clearTimeout(viewTimer);
        viewTimer = setTimeout(viewShow, HOLD_MS);
      },
      move(e) {
        if (!viewOpen) return;
        const i = wheelIndex(e.clientX - viewCtr.x, e.clientY - viewCtr.y, viewN);
        if (i === viewSel) return;
        viewSel = i;
        viewPaint();
      },
      // e is undefined when releaseAll closes it (blur, mode change, hidden): the view stays.
      up(e) {
        const lifted = !!e && e.type === 'pointerup';
        if (viewOpen) {
          let i = viewSel;
          if (lifted && Number.isFinite(e.clientX)) i = wheelIndex(e.clientX - viewCtr.x, e.clientY - viewCtr.y, viewN);
          viewClose();
          if (lifted && i >= 0 && viewSrc && viewNames[i] !== viewCur) viewSrc.pick(viewNames[i]);
          return;
        }
        const held = viewTimer !== 0;
        viewClose();
        if (lifted && held) { input.press('camera'); input.release('camera'); } // quick tap: the next view
      },
    };
  }

  // ----- secondary: folded into the fan -----
  const armed = () => shown.show !== false;
  // Handbrake: its own slot above BRAKE at every HUD size, in reach of the right thumb while it holds GAS
  // (owner, overnight redesign P0: "essential driving controls, including the handbrake, have been moved out
  // of immediate reach". 0.49.0 had folded it into the fan at Small and Medium).
  addAction({ id: 'handbrake', group: 'primary', slot: 'hand', label: 'Handbrake', icon: 'handbrake', text: 'HAND', modes: ['car'],
    press() { src.handbrake = true; }, release() { src.handbrake = false; } });
  // BOOST (turbo, planing surge, afterburner, heli surge): hold. Its own slot
  // above MORE (docs/REVAMP.md 6.12). GARAGE and TALK take this cell while they
  // are offered, so BOOST hides then.
  addAction({ id: 'boost', group: 'primary', slot: 'boost', label: 'Boost', icon: 'boost', text: 'BOOST', modes: ['car', 'boat', 'plane', 'heli'],
    press() { src.boost = true; }, release() { src.boost = false; }, buzz: false, hideWhen: offerShowing });
  // SIREN (a stolen police car, later any emergency vehicle): toggles the siren
  // and lights. Its own slot, 8 px beside the steering slot (docs/REVAMP.md
  // 6.12). src/systems/police.js calls setSiren().
  let sirenCan = false, sirenLit = false;
  const sirenAct = addAction({ id: 'carsiren', group: 'primary', slot: 'siren', label: 'Siren and lights', icon: 'siren', text: 'SIREN',
    modes: ['car'], input: 'siren', visible: () => sirenCan });
  // EXTRA (a service vehicle's one working extra, docs/REVAMP.md 6.11): the
  // LOCK rect in car mode. src/systems/service.js calls setExtra().
  let extraCan = false, extraText = '', extraFill = -1, extraWeak = false;
  const extraAct = addAction({ id: 'extra', group: 'primary', slot: 'extra', label: 'Vehicle extra', icon: 'extra', text: 'EXTRA',
    modes: ['car'], input: 'extra', visible: () => extraCan, buzz: true });
  const extraCap = extraAct.el.querySelector('.rw-face span');
  const extraBar = el('i', 'rw-xbar', extraAct.el.querySelector('.rw-face'));
  extraBar.appendChild(document.createElement('i'));
  // Tier 2 while driving (owner controls brief, 2026-12-17): HORN and VIEW are one tap, beside the
  // steering slot toward the screen center (the SIREN rect and the one above it), not behind MORE.
  // On foot and in aircraft and the tank VIEW stays in the fan (their arcs fill that side).
  addAction({ id: 'horn', group: 'primary', slot: 'horn', label: 'Horn', icon: 'horn', text: 'HORN', modes: ['car', 'boat'], input: 'horn' });
  // VIEW: tap for the next camera view, hold for the ring of them all (viewHooks).
  addAction({ id: 'carview', group: 'primary', slot: 'view', label: 'Change camera', icon: 'view', text: 'VIEW', modes: ['car', 'boat'], input: 'camera',
    pointer: viewHooks(() => carViewBtn) });
  // RADIO (car, boat): one tap opens the station picker, with Radio off in it (systems/radio.js
  // press, ui/radiopicker.js; D 2026-12-18). Owner 2026-12-18: picking a station had taken MORE,
  // PHONE, Radio and a station (four taps); now MORE, RADIO and the station. The fan holds 6: in a car or boat at
  // most SWAP, RELOAD, MAP, RADIO and RESPAWN show (VIEW has its own slot).
  addAction({ id: 'view', label: 'Change camera', icon: 'view', text: 'VIEW', modes: ['foot', 'plane', 'heli', 'tank'], input: 'camera', keepFan: true,
    pointer: viewHooks(() => fanViewBtn) });
  addAction({ id: 'swap', group: 'primary', slot: 'hand', label: 'Swap weapon', icon: 'swap', text: 'SWAP', modes: ['foot'], input: 'swap', visible: armed,
    pointer: swapHooks(() => swapBtn) });
  // SWAP while driving (car, boat): the LOCK rect, the free cell above the
  // drive-by FIRE (docs/REVAMP.md 6.12 row "SWAP (car, boat)"). In a service
  // vehicle EXTRA keeps that rect and SWAP sits 8 px above SIREN instead.
  // Hold for the wheel of the drive-by weapons, tap for the next one.
  // 0.49.0 to 0.58.40 it folded into the fan at Small and Medium; owner 2026-12-18: weapon swap needs
  // quick access while playing, so it keeps its own cell above FIRE at every HUD size.
  addAction({ id: 'carswap', group: 'primary', slot: 'cswap', label: 'Swap drive-by weapon', icon: 'swap', text: 'SWAP', modes: ['car', 'boat'],
    press() { const nx = nextInList(driveList, shown.weapon); if (nx && picker) picker(nx); },
    visible: () => armed() && shown.drive === true && driveList.length > 1,
    pointer: swapHooks(() => carSwapBtn) });
  addAction({ id: 'reload', label: 'Reload', icon: 'reload', text: 'RELOAD', modes: ['foot', 'car', 'boat'], input: 'reload',
    visible: () => armed() && (mode === 'foot' || shown.drive === true) });
  addAction({ id: 'run', group: 'primary', slot: 'run', label: 'Run', icon: 'run', text: 'RUN', modes: ['foot'],
    press() { run.button = true; src.sprint = true; input.press('run'); if (!run.held) src.moveY = 1; },
    release() { run.button = false; src.sprint = run.stick; input.release('run'); if (!run.held) src.moveY = 0; }, buzz: false });
  // Compact (the reworked menu, settings.newMenu, on unless switched off): MAP and RESPAWN leave the fan. The minimap
  // opens the map (tap, tap again) and Respawn is in the pause menu's You column.
  addAction({ id: 'map', label: 'Map', icon: 'map', text: 'MAP', input: 'map', visible: () => !compact });
  // RADIO takes the cell PHONE had (owner 2026-12-18: the phone is gone; its jobs are the pause
  // menu's Jobs tile, its camera is photo mode), so MAP and RESPAWN keep their cells in a car or boat.
  addAction({ id: 'radio', label: 'Radio: choose a station', icon: 'radio', text: 'RADIO', modes: ['car', 'boat'], input: 'radio', keepFan: true });
  addAction({ id: 'respawn', label: 'Respawn', icon: 'respawn', text: 'RESPAWN', modes: ['foot', 'car', 'boat', 'plane', 'heli', 'tank'], input: 'respawn', visible: () => !compact });
  const swapBtn = actions.find((a) => a.id === 'swap').el;
  const carSwapBtn = actions.find((a) => a.id === 'carswap').el;
  const carViewBtn = actions.find((a) => a.id === 'carview').el;
  const fanViewBtn = actions.find((a) => a.id === 'view').el;
  cancelTargets.push(swapBtn, more);

  // ----- pause: always on screen -----
  pri(nameButton('rw-pause', 'Pause', 'pause', '', 'pause'));

  // ----- global guards -----
  function releaseAll() {
    for (const c of cleanups) c();
    src.steer = 0; src.throttle = 0; src.brake = 0; src.handbrake = false; src.boost = false;
    src.moveX = 0; src.moveY = 0; src.sprint = false; src.pitch = 0;
    run.stick = false; run.button = false; run.held = false;
    raw = 0;
    btn.left = false; btn.right = false; zoneSide = 0;
    drag.up();
    tilt.smooth = 0;
    setWheelAngle(0, false);
    padKnob.style.transform = '';
    stickKnob.style.transform = '';
    drawTilt(0);
  }
  const endAll = (e) => { for (let i = 0; i < enders.length; i++) enders[i](e); };
  on(document, 'pointerup', endAll, true);
  on(document, 'pointercancel', endAll, true);
  const stop = (e) => e.preventDefault();
  on(layer, 'contextmenu', stop);
  on(layer, 'touchstart', stop, { passive: false });
  on(layer, 'touchmove', stop, { passive: false });
  on(layer, 'dblclick', stop);
  // Any touch is a user gesture: the moment to ask for tilt permission.
  on(layer, 'pointerdown', maybeAskTilt, true);
  on(window, 'blur', releaseAll);
  on(window, 'resize', placeRest);
  on(document, 'visibilitychange', () => { if (document.hidden) releaseAll(); });

  function applyStyle(next) {
    releaseAll();
    style = next;
    for (const k of STEER_STYLES) layer.classList.toggle('rw-steer-' + k, k === style);
    if (style !== 'tilt') stopTilt();
    placeRest();
  }

  // HUD size (core/hudsize.js): 'small' (default), 'medium', 'large' (the layout before 0.49.0).
  // Sets the two zoom factors on <html> (styles.js "HUD size") and re-places the resting pad or stick.
  function setHudSize(name) {
    const n = hudSizeName(name);
    if (n === hudSize) return hudSize;
    hudSize = n;
    for (const a of actions) {
      if (!a.fold) continue;
      const sec = n !== 'large';
      if (sec === a.sec) continue;
      a.sec = sec;
      a.slot = sec ? '' : a.slotName;
      a.c = -1; a.r = -1;
      a.el.classList.toggle('rw-sec', sec);
      a.el.classList.toggle('rw-pri', !sec);
      a.el.classList.toggle('rw-slot', !sec);
      a.el.classList.toggle('rw-slot-' + a.slotName, !sec);
      a.el.tabIndex = sec ? 0 : -1;
      fanDirty = true;
    }
    if (fanDirty) layoutActions();
    const sc = hudScale(n);
    hudK = sc.k;
    const de = document.documentElement;
    de.dataset.rwHudSize = n;
    de.style.setProperty('--rw-hk', String(sc.k));
    de.style.setProperty('--rw-ht', String(sc.t));
    de.style.setProperty('--rw-hw', String(sc.w));
    placeRest();
    return hudSize;
  }
  setHudSize(DEFAULT_HUD_SIZE);
  refreshActions();

  return {
    setHudSize,
    getHudSize: () => hudSize,
    // ENTER is dimmed and inert until a craft is in reach (game.js sets it).
    setEnterReady(on) {
      const v = !!on;
      if (v === enterReady) return;
      enterReady = v;
      enterBtn.classList.toggle('rw-dim', !v);
      enterBtn.setAttribute('aria-disabled', v ? 'false' : 'true');
    },
    setMode(m) {
      const next = MODES.includes(m) ? m : 'car';
      if (next === mode) return;
      releaseAll();
      mode = next;
      for (const k of MODES) layer.classList.toggle('rw-mode-' + k, k === mode);
      carExit.setAttribute('aria-label', mode === 'boat' ? 'Exit boat' : 'Exit car');
      stick.classList.toggle('rw-flight', mode === 'plane' || mode === 'heli' || mode === 'tank');
      setFan(false);
      fanDirty = true;
      refreshActions();
      placeRest();
    },
    // style: 'wheel' | 'buttons' | 'tilt' | 'slider'; sensitivity 0.5..1.5.
    // Returns the style in use: 'wheel' at once if tilt has no API here.
    // A later tilt failure (no sensor events, permission denied) switches
    // to 'wheel' and calls onFallback (or opts.onSteerFallback).
    setSteering(nextStyle, nextSens, onFallback) {
      const st = STEER_STYLES.includes(nextStyle) ? nextStyle : 'wheel';
      if (nextSens !== undefined) sensitivity = clampSensitivity(+nextSens);
      if (typeof onFallback === 'function') tilt.onFallback = onFallback;
      if (st !== style) applyStyle(st);
      else setRaw(raw);
      if (st === 'tilt') {
        tilt.asked = false;
        maybeAskTilt();
      }
      return style;
    },
    getSteering: () => ({ style, sensitivity, leftHanded, wheelMode: drag.mode }),
    /** How the wheel style reads the thumb: 'turn' (round the wheel's center, the default) or 'slide' (sideways). */
    setWheelMode(m) { drag.mode = WHEEL_MODES.includes(m) ? m : WHEEL_MODES[0]; return drag.mode; },
    registerAction: addAction,
    // fn(weaponId): called when the weapon wheel picks a weapon.
    setWeaponPicker(fn) { picker = typeof fn === 'function' ? fn : null; },
    // The view ring's source: { names(): the views of the craft now, current(): the one on, pick(name) }.
    setViewPicker(src2) { viewSrc = src2 && typeof src2.names === 'function' && typeof src2.current === 'function' && typeof src2.pick === 'function' ? src2 : null; },
    setWeaponLock(fn) { lockOf = typeof fn === 'function' ? fn : null; },
    isWheelOpen: () => wheelOpen,
    // 'minimal' (default): idle-shrunk primaries and the "more" fan.
    // 'full': every control shown, nothing folded or dimmed.
    setHudMode(m) {
      const full = m === 'full';
      if (full === hudFull) return;
      hudFull = full;
      setFan(false);
      layer.classList.toggle('rw-full', full);
    },
    getHudMode: () => (hudFull ? 'full' : 'minimal'),
    // The "more" fan, for the game and tests.
    isFanOpen: () => fanOpen,
    // Combat panel state, called each frame by the combat HUD (cheap when
    // nothing changed). c: { show, weapon (id), name, mag, max (0 = no
    // magazine), reload (0..1 progress, 0 = not reloading), locked,
    // drive (drive-by available in this craft) }.
    setCombat(c) {
      const show = !!c.show;
      let flipped = false;
      if (show !== shown.show) {
        shown.show = show;
        flipped = true;
        layer.classList.toggle('rw-nocombat', !show);
      }
      const drive = !!c.drive;
      if (drive !== shown.drive) {
        shown.drive = drive;
        flipped = true;
        layer.classList.toggle('rw-nodrive', !drive);
      }
      if (flipped) refreshActions();
      if (!show) wheelClose();
      if (c.weapon !== shown.weapon) {
        shown.weapon = c.weapon;
        const ic = (Object.hasOwn(WEAPON_ICONS, c.weapon) && WEAPON_ICONS[c.weapon]) || ICONS.fire;
        ammoIcon.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg>`;
        swapBtn.querySelector('svg').innerHTML = ic;
        carSwapBtn.querySelector('svg').innerHTML = ic;
        if (wheelOpen) wheelPaint();
        ammoName.textContent = c.name || '';
      }
      const mag = c.max > 0 ? Math.max(0, c.mag | 0) : -1;
      if (mag !== shown.mag || c.max !== shown.max) {
        shown.mag = mag;
        shown.max = c.max;
        const t = mag < 0 ? '' : String(mag);
        ammoN.textContent = mag < 0 ? '\u221e' : t;
        ammoOf.textContent = c.max > 0 ? '/' + c.max : '';
        for (const m of fireMags) m.textContent = t;
        ammoBtn.classList.toggle('rw-empty', mag === 0);
      }
      const r = c.reload > 0 ? Math.round(Math.min(1, c.reload) * 40) / 40 : 0;
      if (r !== shown.reload) {
        shown.reload = r;
        ammoBtn.classList.toggle('rw-reloading', r > 0);
        ammoBar.style.transform = `scaleX(${r.toFixed(3)})`;
      }
      // Reload chip: only when the magazine is low or empty (or reloading).
      const chip = show && c.max > 0 && (c.mag <= c.max * LOW_AMMO || r > 0);
      if (chip !== shown.chip) {
        shown.chip = chip;
        layer.classList.toggle('rw-chip-on', chip);
      }
      const locked = !!c.locked;
      if (locked !== shown.locked) {
        shown.locked = locked;
        lockBtn.classList.toggle('rw-on', locked);
      }
    },
    // The player's car can sound a siren (can) and whether it is on (on).
    setSiren(can, on) {
      can = !!can;
      on = !!on;
      if (can !== sirenCan) { sirenCan = can; refreshActions(); }
      if (on !== sirenLit) {
        sirenLit = on;
        sirenAct.el.classList.toggle('rw-on', on);
        sirenAct.el.setAttribute('aria-pressed', String(on));
      }
    },
    // The player's vehicle has an extra (can) and how it stands: text is the
    // caption (WATER, TREAT, LIFT, HOOK, DROP), fill 0..1 the 4 px bar along the
    // bottom (below 0 hides it), weak dims it to 40 % when it cannot act now.
    setExtra(c) {
      const can = !!(c && c.can);
      if (can !== extraCan) { extraCan = can; layer.classList.toggle('rw-extra-on', can); refreshActions(); }
      if (!can) return;
      const text = (c.text || 'EXTRA').slice(0, 6);
      if (text !== extraText) { extraText = text; if (extraCap) extraCap.textContent = text; }
      const fill = c.fill >= 0 ? Math.round(Math.min(1, c.fill) * 50) / 50 : -1;
      if (fill !== extraFill) {
        extraFill = fill;
        extraBar.style.display = fill < 0 ? 'none' : '';
        if (fill >= 0) extraBar.firstChild.style.transform = `scaleX(${fill.toFixed(2)})`;
      }
      const weak = !!c.weak;
      if (weak !== extraWeak) { extraWeak = weak; extraAct.el.classList.toggle('rw-weak', weak); extraAct.el.setAttribute('aria-disabled', String(weak)); }
    },
    // Button opacity (Settings > Controls, 0.4 to 1): untouched controls are drawn this see-through.
    setOpacity(v) {
      layer.style.setProperty('--rw-ctl-op', String(Number.isFinite(v) ? Math.max(0.4, Math.min(1, v)) : 1));
    },
    // A save that has never driven: GAS glows until it is first pressed.
    setGasHint(on) { gasBtn.classList.toggle('rw-gas-hint', !!on); },
    // The reworked menu (settings.newMenu, default on): MAP and RESPAWN leave the MORE fan.
    setCompact(v) {
      const c = v === true;
      if (c === compact) return compact;
      compact = c;
      refreshActions();
      return compact;
    },
    setLeftHanded(v) {
      const next = !!v;
      if (next === leftHanded) return;
      releaseAll();
      leftHanded = next;
      layer.classList.toggle('rw-lefty', leftHanded);
      placeRest();
    },
    // Once per simulation step: ramps the arrow buttons and smooths tilt.
    update(dt) {
      refreshActions();
      if (fanLeft > 0 && dt > 0) { fanLeft -= dt; if (fanLeft <= 0) { fanLeft = 0; setFan(false); } }
      if (!(dt > 0) || !steerMode()) return;
      if (style === 'buttons') {
        setRaw(rampSteer(raw, btnTarget(), dt, sensitivity));
      } else if (style === 'tilt') {
        const target = tilt.gotEvent ? angleDelta(tilt.deg * Math.PI / 180, tilt.zero * Math.PI / 180) * 180 / Math.PI : 0;
        tilt.smooth = tiltFilter(tilt.smooth, target, dt);
        setRaw(tiltToSteer(tilt.smooth, sensitivity));
        drawTilt(raw);
      }
    },
    setVisible(v) {
      if (!v) { releaseAll(); setFan(false); }
      layer.classList.toggle('rw-hidden', !v);
      if (v) placeRest();
    },
    dispose() {
      releaseAll();
      clearTimeout(swapTimer);
      stopTilt();
      for (const [t, type, fn, o] of listeners) t.removeEventListener(type, fn, o);
      listeners.length = 0;
      layer.remove();
    },
  };
}
