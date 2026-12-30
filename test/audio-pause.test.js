// The pause menu silences the game through the master gain and keeps the
// audio context running; only a hidden app suspends it (0.36.1, owner: "if
// you pause to go into the main menu, when you go back into the game,
// there's no more audio. If you pause again and go back again, then it
// works"). A fake Web Audio graph stands in for the browser's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEvents } from '../src/core/events.js';

function param(v = 0) {
  const p = { value: v, target: v };
  for (const k of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'setValueCurveAtTime']) {
    p[k] = (x) => { if (typeof x === 'number') p.target = x; return p; };
  }
  p.cancelScheduledValues = () => p;
  p.cancelAndHoldAtTime = () => p;
  return p;
}
function node(ctx) {
  const base = { context: ctx, connect: (d) => d, disconnect() {}, start() {}, stop() {}, addEventListener() {}, removeEventListener() {} };
  return new Proxy(base, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k !== 'string') return undefined;
      // AudioParams (gain, frequency, pan, ...) on first read; other fields plain.
      if (['buffer', 'curve', 'onended', 'loop', 'type', 'oversample', 'normalize', 'channelCount', 'loopStart', 'loopEnd', 'panningModel', 'distanceModel', 'fftSize'].includes(k)) return undefined;
      t[k] = param(k === 'gain' ? 1 : 0);
      return t[k];
    },
    set(t, k, v) { t[k] = v; return true; },
  });
}
class FakeCtx {
  constructor() {
    this.state = 'suspended';
    this.currentTime = 0;
    this.sampleRate = 48000;
    this.calls = [];
    this.destination = node(this);
    this.listener = node(this);
  }
  resume() { this.calls.push('resume'); this.state = 'running'; return Promise.resolve(); }
  suspend() { this.calls.push('suspend'); this.state = 'suspended'; return Promise.resolve(); }
  close() { return Promise.resolve(); }
  createBuffer(ch, len, rate) { const d = Array.from({ length: ch }, () => new Float32Array(len)); return { length: len, sampleRate: rate, numberOfChannels: ch, duration: len / rate, getChannelData: (i) => d[i] }; }
  addEventListener() {}
}
FakeCtx.prototype.createGain = function () { const n = node(this); (this.gains || (this.gains = [])).push(n); return n; };
for (const m of ['createOscillator', 'createBufferSource', 'createBiquadFilter', 'createDynamicsCompressor', 'createWaveShaper', 'createConvolver', 'createStereoPanner', 'createPanner', 'createDelay', 'createAnalyser', 'createChannelMerger', 'createChannelSplitter', 'createConstantSource']) {
  FakeCtx.prototype[m] = function () { return node(this); };
}

test('pause mutes through the master gain, keeps the context running, and resume brings the sound back at once', async () => {
  const made = [];
  const vis = [];
  globalThis.document = { hidden: false, addEventListener: (t, f) => { if (t === 'visibilitychange') vis.push(f); }, removeEventListener() {} };
  globalThis.window = { AudioContext: class extends FakeCtx { constructor(o) { super(o); made.push(this); } }, addEventListener() {}, removeEventListener() {} };
  try {
    const { createAudio } = await import('../src/systems/audio.js');
    const game = { events: createEvents(), paused: false, player: { mode: 'foot', x: 0, z: 0, vehicle: null }, vehicles: [], seed: 1 };
    const audio = createAudio(game);
    audio.unlock();
    const ctx = made[0];
    assert.ok(ctx, 'a context was made');
    // The first gain node made is the master (systems/audio.js unlock): its scheduled target.
    const master = () => { assert.equal(ctx.gains[0].gain.target, audio.masterLevel); return audio.masterLevel; };
    audio.render(0, 1 / 60);
    assert.equal(ctx.state, 'running');
    const on = master();
    assert.ok(on > 0, `master ${on}`);
    for (let round = 0; round < 3; round++) {
      game.paused = true;
      game.events.emit('pause', true);
      audio.render(0, 1 / 60);
      assert.equal(ctx.state, 'running', 'a pause does not suspend');
      assert.equal(master(), 0, 'paused: silent');
      game.paused = false;
      game.events.emit('pause', false);
      audio.render(0, 1 / 60);
      assert.equal(ctx.state, 'running');
      assert.equal(master(), on, `round ${round}: the sound is back on the first resume`);
    }
    // Hold to rev in the Tuning screen (systems/tuning.js): heard over the pause, on its own, then silent again.
    game.paused = true;
    game.tuning = { isOpen: true, rev: { active: true, held: true, car: { kind: 'car', id: 1, spec: { id: 'sedan' } }, rpm: 0.5, load: 1, level: 1 } };
    audio.render(0, 1 / 60);
    assert.equal(master(), on, 'rev: heard while paused');
    game.tuning.rev.active = false;
    audio.render(0, 1 / 60);
    assert.equal(master(), 0, 'rev over: the pause is silent again');
    game.paused = false;
    audio.render(0, 1 / 60);
    assert.equal(master(), on, 'and the game sounds as before');
    assert.ok(!ctx.calls.includes('suspend'), ctx.calls.join(','));
    // The app going to the background still suspends the context, paused or not, and coming back resumes it.
    for (const paused of [false, true]) {
      game.paused = paused;
      globalThis.document.hidden = true;
      for (const f of vis) f();
      audio.render(0, 1 / 60);
      assert.equal(ctx.state, 'suspended', `hidden (paused ${paused}): suspended`);
      globalThis.document.hidden = false;
      for (const f of vis) f();
      audio.render(0, 1 / 60);
      assert.equal(ctx.state, 'running', `visible again (paused ${paused})`);
      assert.equal(master(), paused ? 0 : on);
    }
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});

test('the Cockpit view closes the cabin filter over engine, tires and world; outside views open it', async () => {
  const made = [];
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  globalThis.window = { AudioContext: class extends FakeCtx { constructor(o) { super(o); made.push(this); } }, addEventListener() {}, removeEventListener() {} };
  try {
    const { createAudio, CABIN } = await import('../src/systems/audio.js');
    const { VEHICLE_SPECS } = await import('../src/entities/vehicle.js');
    let view = 'Chase';
    const car = { kind: 'car', id: 1, spec: VEHICLE_SPECS['baywood-grand'] || VEHICLE_SPECS.sedan, x: 0, y: 0, z: 0, heading: 0, speed: 10, throttle: 0.5, rpm: 2000, gear: 2 };
    const game = { events: createEvents(), paused: false, player: { mode: 'car', x: 0, z: 0, vehicle: car }, vehicles: [car], seed: 1, chase: { getView: () => view } };
    const audio = createAudio(game);
    audio.unlock();
    for (let i = 0; i < 2000 && !audio.ready; i++) await new Promise((r) => setTimeout(r, 2));
    assert.ok(audio.ready, 'the sound bank was built');
    for (let k = 0; k < 4; k++) audio.render(0, 1 / 60);
    assert.equal(audio.inCabin, false, 'chase view: outside');
    view = 'Cockpit';
    for (let k = 0; k < 4; k++) audio.render(0, 1 / 60);
    assert.equal(audio.inCabin, true, 'cockpit: inside');
    assert.ok(CABIN.closedHz < 4000 && CABIN.openHz >= 16000 && CABIN.worldIn < 1);
    view = 'Hood';
    for (let k = 0; k < 4; k++) audio.render(0, 1 / 60);
    assert.equal(audio.inCabin, false, 'hood camera is outside the cabin');
    view = 'Cockpit';
    for (let k = 0; k < 4; k++) audio.render(0, 1 / 60);
    game.player.mode = 'foot';
    game.player.vehicle = null;
    for (let k = 0; k < 4; k++) audio.render(0, 1 / 60);
    assert.equal(audio.inCabin, false, 'on foot: open again');
  } finally {
    delete globalThis.window;
    delete globalThis.document;
  }
});

test('the title screen builds the sound bank before Start, so play starts with sound (owner: delayed audio)', async () => {
  const made = [];
  globalThis.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  globalThis.window = { AudioContext: class extends FakeCtx { constructor(o) { super(o); made.push(this); } }, addEventListener() {}, removeEventListener() {} };
  globalThis.AudioBuffer = class {
    constructor({ numberOfChannels = 1, length, sampleRate }) {
      this.numberOfChannels = numberOfChannels; this.length = length; this.sampleRate = sampleRate; this.duration = length / sampleRate;
      this.d = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
    }
    getChannelData(i) { return this.d[i]; }
  };
  try {
    const { createAudio, RPM_FOLLOW, ENGINE_TC } = await import('../src/systems/audio.js');
    const game = { events: createEvents(), paused: false, player: { mode: 'foot', x: 0, z: 0, vehicle: null }, vehicles: [], seed: 1 };
    const audio = createAudio(game);
    assert.equal(audio.prewarm(), true);
    assert.equal(made.length, 0, 'no audio context before a tap');
    for (let i = 0; i < 4000 && !(audio.debug.genWallMs > 0); i++) await new Promise((r) => setTimeout(r, 2));
    assert.ok(audio.debug.genWallMs > 0, 'the bank finished on the title screen');
    assert.equal(audio.ready, false, 'nothing plays without a context');
    audio.unlock();
    assert.equal(audio.ready, true, 'ready on the Start tap itself');
    assert.equal(made.length, 1);
    assert.equal(audio.debug.reverb !== null, true);
    assert.equal(audio.prewarm(), false, 'once only');
    // The engine follows the gearbox rpm within about 50 ms (it was 100 ms + 40 ms ramps).
    assert.ok(1 / RPM_FOLLOW + ENGINE_TC <= 0.05, `${1 / RPM_FOLLOW + ENGINE_TC}`);
  } finally {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.AudioBuffer;
  }
});

test('?audio=interactive asks for the smallest output buffer; balanced stays the default', async () => {
  const { latencyHintFor } = await import('../src/systems/audio.js');
  assert.equal(latencyHintFor(''), 'balanced');
  assert.equal(latencyHintFor('?corner=grip'), 'balanced');
  assert.equal(latencyHintFor('?audio=interactive'), 'interactive');
  assert.equal(latencyHintFor('?corner=grip&audio=interactive'), 'interactive');
  assert.equal(latencyHintFor('?audio=interactiveX'), 'balanced');
});

test('Android asks for a 50 ms output buffer (D: "sounds lock up and chop"); ?audio=balanced and interactive still override', async () => {
  const { latencyHintFor, ANDROID_LATENCY } = await import('../src/systems/audio.js');
  const android = 'Mozilla/5.0 (Linux; Android 14; SM-S928U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
  const desktop = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
  // Chrome on Android makes 'balanced' a 20 ms buffer: ask for more than twice that
  assert.ok(ANDROID_LATENCY >= 0.04 && ANDROID_LATENCY <= 0.08, String(ANDROID_LATENCY));
  assert.equal(latencyHintFor('', android), ANDROID_LATENCY);
  assert.equal(latencyHintFor('?audio=balanced', android), 'balanced');
  assert.equal(latencyHintFor('?audio=interactive', android), 'interactive');
  assert.equal(latencyHintFor('', desktop), 'balanced');
  assert.equal(latencyHintFor('?audio=balanced'), 'balanced');
});

// 0.58.114, a second phone: 505 dropouts in 10 minutes with the browser not
// compiling the code. Slow code asks for twice the buffer on Android, and
// dropouts the browser counts turn the lighter sound on.
test('slow code: Android gets twice the output buffer, nothing else changes', async () => {
  const { latencyHintFor, ANDROID_LATENCY, SLOW_LATENCY } = await import('../src/systems/audio.js');
  const android = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/159.0.0.0 Mobile Safari/537.36';
  assert.equal(SLOW_LATENCY, 2 * ANDROID_LATENCY);
  assert.equal(latencyHintFor('', android, true), SLOW_LATENCY);
  assert.equal(latencyHintFor('', android, false), ANDROID_LATENCY);
  assert.equal(latencyHintFor('', '', true), 'balanced');
  assert.equal(latencyHintFor('?audio=interactive', android, true), 'interactive');
  assert.equal(latencyHintFor('?audio=balanced', android, true), 'balanced');
});

test('lighter sound: three dropouts inside the window turn it on, fewer do not', async () => {
  const { lightDue, LIGHT_AFTER, codeSpeedMs } = await import('../src/systems/audio.js');
  assert.equal(LIGHT_AFTER, 3);
  assert.equal(lightDue(0), false);
  assert.equal(lightDue(2), false);
  assert.equal(lightDue(3), true);
  // the speed reading uses only the clock it is given: best of three rounds
  let t = 0;
  const steps = [0, 5, 5, 6, 6, 9];
  assert.equal(codeSpeedMs(() => steps[t++]), 1);
});
