// The car radio on D's phone (0.58.38: "the radio wasn't working"): a
// station chosen soon after Start stayed silent for tens of seconds,
// because its samples were the very last sounds the bank made (about 40 s
// after Start at 4x CPU). They are now made right after the playable set,
// from their own generator, and the strip says "Tuning in" until then.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBank, TUNE_FIRST } from '../src/audio/banks.js';
import { INST, RADIO_BUFFERS } from '../src/audio/radioplayer.js';
import { createRadio, TUNING } from '../src/systems/radio.js';

const fakeCtx = () => ({
  sampleRate: 48000,
  createBuffer: (c, n, sr) => {
    const d = new Float32Array(n);
    return { length: n, sampleRate: sr, copyToChannel: (x) => d.set(x), getChannelData: () => d };
  },
});

// Steps the bank to the end; calls onStep(bank) after every step.
async function runBank(bank, onStep) {
  for (let i = 0; i < 100000; i++) {
    const r = bank.step(1);
    if (r && typeof r.then === 'function') await r;
    if (onStep) onStep(bank);
    if (r === true) return;
  }
  throw new Error('bank never finished');
}

const hash = (b) => createHash('md5').update(Buffer.from(b.getChannelData(0).buffer)).digest('hex');

test('every sample a station plays is made by the bank, in the first-made group', () => {
  const used = new Set(Object.values(INST).map((d) => d.b));
  for (const b of RADIO_BUFFERS) assert.ok(used.has(b), b + ' is played by an instrument');
  for (const b of used) assert.ok(TUNE_FIRST.includes(b), b + ' is made right after the playable set');
});

test('radio samples are made right after the playable set, before the other extras', async () => {
  const bank = createBank(fakeCtx(), {});
  const need = [...new Set(Object.values(INST).map((d) => d.b))];
  // the extras that used to come first: sirens, guns, turbines, ambience calls
  const later = ['sirenWail', 'gunPistol', 'gull', 'lockOn'];
  let essentialStep = -1, radioStep = -1, laterStep = -1, step = 0;
  await runBank(bank, (b) => {
    step++;
    if (essentialStep < 0 && b.essential) essentialStep = step;
    if (radioStep < 0 && need.every((k) => b.buffers[k])) radioStep = step;
    if (laterStep < 0 && later.some((k) => Object.keys(b.buffers).some((n) => n.startsWith(k)))) laterStep = step;
  });
  assert.ok(essentialStep > 0 && radioStep > 0 && laterStep > 0, `${essentialStep} ${radioStep} ${laterStep}`);
  assert.ok(radioStep < laterStep, `radio ready at step ${radioStep}, before the first other extra at ${laterStep}`);
});

test('radio samples are the same whatever else the bank was asked for first', async () => {
  const plain = createBank(fakeCtx(), {});
  await runBank(plain);
  const busy = createBank(fakeCtx(), {});
  let asked = false;
  // a different engine heard while the bank works: its jobs join the queue
  await runBank(busy, (b) => { if (!asked && b.essential) asked = b.request('v8'); });
  assert.ok(asked, 'an engine was queued mid-way');
  for (const name of TUNE_FIRST) {
    const a = plain.buffers[name] || plain.buffers[name + '0'];
    const b = busy.buffers[name] || busy.buffers[name + '0'];
    assert.ok(a && b, name);
    assert.equal(hash(a), hash(b), name);
  }
});

test('the strip says Tuning in while a chosen station has no samples yet', () => {
  const game = {
    progress: { settings: {} },
    player: { mode: 'car' },
    audio: { setStation() {}, radioTrack: 'Some Track', radioReady: false },
  };
  const r = createRadio(game, null);
  r.setStation('latin');
  r.fixedUpdate(1 / 60);
  assert.equal(r.line, TUNING);
  game.audio.radioReady = true;
  r.fixedUpdate(1 / 60);
  assert.equal(r.line, 'Some Track');
  r.setStation('off');
  game.audio.radioReady = false;
  r.fixedUpdate(1 / 60);
  assert.equal(r.line, '', 'radio off: no line');
  r.dispose();
});
