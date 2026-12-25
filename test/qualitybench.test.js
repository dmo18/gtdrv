import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQualityBench, pickQuality, neverChosen, LOW, NORMAL, HIGH, BENCH_MS } from '../src/core/qualitybench.js';
import { sanitizeProgress } from '../src/core/save.js';
import { createTitle, progressText } from '../src/ui/title.js';

function run(ms, perFrame) {
  const b = createQualityBench();
  let t = 0, i = 0;
  while (!b.push(typeof perFrame === 'function' ? perFrame(i++) : perFrame)) {
    t += 1;
    assert.ok(t < 5000, 'ends');
  }
  assert.ok(ms === undefined || t > 0);
  return b.result();
}

test('a phone holding 60 fps keeps full resolution (Normal)', () => {
  const r = run(undefined, 16.7);
  assert.equal(r.quality, NORMAL);
});
test('a phone far short of 60 fps drops to Low', () => {
  assert.equal(run(undefined, 40).quality, LOW);
});
test('stutter alone is not slowness: one frame in ten held up behind the title stays Normal', () => {
  // The owner's Galaxy S24 Ultra was put on Low (720 lines) by a slow 95th percentile alone.
  const r = run(undefined, (i) => (i % 10 === 0 ? 90 : 8.3));
  assert.ok(r.p95 > 45 && r.median < 9.5);
  assert.equal(r.quality, NORMAL);
  assert.equal(pickQuality(16.7, 200), NORMAL);
  assert.equal(pickQuality(25, 30), LOW);
});
test('a Low an older benchmark left on a strong phone is not believed; a chosen or a weak phone\'s Low is', async () => {
  const { distrustLow, bootQuality } = await import('../src/core/qualitybench.js');
  const strong = { memory: 8, cores: 8, width: 915, height: 412, dpr: 3.5 };
  const mid = { memory: 4, cores: 8, width: 915, height: 412, dpr: 2.6 };
  assert.equal(distrustLow({ quality: LOW, qualityBenchmarked: true }, strong), true);
  // (Owner 2026-12-25: an unchosen level starts on High on every device.)
  assert.equal(bootQuality({ quality: LOW, qualityBenchmarked: true }, strong), HIGH);
  assert.equal(distrustLow({ quality: LOW, qualityBenchmarked: true, qualityChosen: true }, strong), false);
  assert.equal(distrustLow({ quality: LOW, qualityChosen: true }, strong), false);
  assert.equal(distrustLow({ quality: LOW, qualityBenchmarked: true }, mid), false);
  // (Owner 2026-12-25 14:34 UTC: 4 GB starts on Normal.)
  assert.equal(bootQuality({ quality: LOW, qualityBenchmarked: true }, mid), NORMAL);
  assert.equal(distrustLow({ quality: NORMAL }, strong), false);
  assert.equal(distrustLow(null, null), false);
});
test('a display well ahead of 60 fps is offered High', () => {
  assert.equal(run(undefined, 8.3).quality, HIGH);
});
test('single spikes and long stalls do not decide the verdict', () => {
  const r = run(undefined, (i) => (i % 40 === 0 ? 120 : i === 7 ? 900 : 16.7));
  assert.equal(r.quality, NORMAL);
});
test('too few frames give no verdict, the warm-up is not counted', () => {
  const b = createQualityBench();
  assert.equal(b.push(1000), false);
  assert.equal(b.push(1000), false);
  assert.equal(b.push(1000), true);
  assert.equal(b.result(), null);
  const w = createQualityBench();
  for (let i = 0; i < 20; i++) w.push(16.7); // 334 ms: all warm-up
  assert.equal(w.frames, 0);
  assert.ok(BENCH_MS === 3000);
});
test('pickQuality on missing numbers stays Normal', () => {
  assert.equal(pickQuality(NaN, 10), NORMAL);
  assert.equal(pickQuality(0, 0), NORMAL);
});

test('only a player who never chose one is measured', () => {
  assert.equal(neverChosen({ quality: 1 }), true);
  assert.equal(neverChosen({ quality: 1, qualityChosen: true }), false);
  assert.equal(neverChosen({ quality: 1, qualityBenchmarked: true }), false);
  assert.equal(neverChosen({ quality: 0.75 }), false);
  assert.equal(neverChosen({ quality: 1.25 }), false);
  assert.equal(neverChosen(null), false);
});

test('a benchmark that left Normal is measured again; a player choice never', () => {
  assert.equal(neverChosen({ quality: 0.75, qualityBenchmarked: true }), true);
  assert.equal(neverChosen({ quality: 1.25, qualityBenchmarked: true }), true);
  assert.equal(neverChosen({ quality: 0.75, qualityBenchmarked: true, qualityChosen: true }), false);
  assert.equal(neverChosen({ quality: 1.25, qualityChosen: true }), false);
});

test('the stored flags are validated by the save sanitiser', () => {
  const ok = sanitizeProgress({ settings: { quality: 0.75, qualityBenchmarked: true, qualityChosen: true } });
  assert.equal(ok.settings.quality, 0.75);
  assert.equal(ok.settings.qualityBenchmarked, true);
  assert.equal(ok.settings.qualityChosen, true);
  const bad = sanitizeProgress({ settings: { quality: 3, qualityBenchmarked: 'yes', qualityChosen: 1 } });
  assert.equal(bad.settings.quality, 1);
  assert.equal(bad.settings.qualityBenchmarked, undefined);
  assert.equal(bad.settings.qualityChosen, undefined);
});

test('the title writes progress as text only and clamps it', () => {
  const els = {};
  const mk = () => ({ textContent: '', style: {}, hidden: false, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener() {} });
  for (const id of ['boot', 'play', 'continue', 'bootmsg', 'bootbar', 'bootbarfill']) els[id] = mk();
  const title = createTitle({ getElementById: (id) => els[id] || null });
  title.setProgress('Building streets', 40);
  assert.equal(els.bootmsg.textContent, 'Building streets 40 percent');
  assert.equal(els.bootbarfill.style.width, '40%');
  assert.equal(els.bootbar.attrs['aria-valuenow'], '40');
  title.setProgress('<b>x</b>', 250);
  assert.equal(els.bootmsg.textContent, '<b>x</b> 100 percent');
  assert.equal(progressText('', -5), 'Loading 0 percent');
  title.endProgress();
  assert.equal(els.bootbar.hidden, true);
});

// ---- A2: device signals and the automatic tier ----
test('device ceiling: a 2 GB or 2 core phone is Low, a 4 GB 8 core phone Normal, a flagship High', async () => {
  const { deviceCeiling } = await import('../src/core/qualitybench.js');
  assert.equal(deviceCeiling({ memory: 2, cores: 8, width: 780, height: 360, dpr: 2 }), LOW);
  assert.equal(deviceCeiling({ memory: 8, cores: 2, width: 780, height: 360, dpr: 2 }), LOW);
  assert.equal(deviceCeiling({ memory: 4, cores: 4, width: 780, height: 360, dpr: 2 }), LOW);
  assert.equal(deviceCeiling({ memory: 4, cores: 8, width: 800, height: 360, dpr: 2 }), NORMAL);
  assert.equal(deviceCeiling({ memory: 8, cores: 6, width: 915, height: 412, dpr: 3 }), NORMAL);
  assert.equal(deviceCeiling({ memory: 8, cores: 8, width: 640, height: 360, dpr: 2 }), NORMAL, 'a 720 line screen');
  assert.equal(deviceCeiling({ memory: 8, cores: 8, width: 915, height: 412, dpr: 3.5 }), HIGH);
});
test('device ceiling: missing or odd signals set no limit', async () => {
  const { deviceCeiling, readDevice } = await import('../src/core/qualitybench.js');
  assert.equal(deviceCeiling(undefined), HIGH);
  assert.equal(deviceCeiling({}), HIGH);
  assert.equal(deviceCeiling({ memory: NaN, cores: -1, width: 'x' }), HIGH);
  assert.deepEqual(readDevice(null, null), { memory: 0, cores: 0, width: 0, height: 0, dpr: 1 });
  assert.deepEqual(readDevice({ deviceMemory: 4, hardwareConcurrency: 8 }, { innerWidth: 780, innerHeight: 360, devicePixelRatio: 2 }), { memory: 4, cores: 8, width: 780, height: 360, dpr: 2 });
});
test('automatic tier: the probe never lifts a device over its ceiling, and may lower it', async () => {
  const { pickTier, startQuality } = await import('../src/core/qualitybench.js');
  const weak = { memory: 2, cores: 4 }, mid = { memory: 4, cores: 8 }, top = { memory: 8, cores: 8, width: 915, height: 412, dpr: 3 };
  assert.equal(pickTier(weak, HIGH), LOW);
  assert.equal(pickTier(mid, HIGH), NORMAL);
  assert.equal(pickTier(top, HIGH), HIGH);
  assert.equal(pickTier(top, LOW), LOW);
  assert.equal(pickTier(top, null), NORMAL, 'no verdict: never High unmeasured');
  assert.equal(pickTier(weak, null), LOW);
  assert.equal(startQuality(weak), LOW);
  assert.equal(startQuality(top), NORMAL);
});
test('no Low cap is above Normal, no Normal cap above High (tier table)', async () => {
  const { TIERS } = await import('../src/core/tiers.js');
  for (const k of Object.keys(TIERS.Low)) {
    if (typeof TIERS.Low[k] !== 'number') continue;
    assert.ok(TIERS.Low[k] <= TIERS.Normal[k], k);
    assert.ok(TIERS.Normal[k] <= TIERS.High[k], k);
  }
});
test('Low draws at most 720 lines; other tiers have no line cap', async () => {
  const { linesCapFor, LOW_LINES } = await import('../src/render/adaptres.js');
  assert.equal(linesCapFor(1280, 800, 0.75), 0.9);
  assert.ok(800 * linesCapFor(1280, 800, 0.75) <= LOW_LINES);
  assert.ok(linesCapFor(780, 360, 0.75) >= 1.5, 'a phone keeps its 1.5 cap');
  assert.equal(linesCapFor(1280, 800, 1), Infinity);
  assert.equal(linesCapFor(1280, 800, 1.25), Infinity);
});

test('bootQuality: the quality a page starts on, before the game is built', async () => {
  const { bootQuality } = await import('../src/core/qualitybench.js');
  const strong = { memory: 8, cores: 8, width: 915, height: 412, dpr: 3 };
  const weak = { memory: 2, cores: 4, width: 780, height: 360, dpr: 2 };
  // A stored choice is kept, whatever the device.
  assert.equal(bootQuality({ quality: LOW, qualityChosen: true }, strong), LOW);
  assert.equal(bootQuality({ quality: HIGH, qualityChosen: true }, weak), HIGH);
  assert.equal(bootQuality({ quality: NORMAL, qualityChosen: true }, weak), NORMAL);
  // Never chosen: High, whatever the device and whatever an old benchmark
  // left (owner 2026-12-25: "It must no matter what always start on high
  // graphics mode"). Until then a weak phone started on Low, a strong one
  // on Normal, and a benchmark's Low was kept on a mid phone.
  // (Owner 2026-12-25 14:34 UTC, "Weak hardware starts lower": 2 GB or 2
  // cores start on Low, 4 GB or 6 cores on Normal, all others on High.
  // No speed is measured, and a missing signal lowers nothing.)
  assert.equal(bootQuality({}, weak), LOW);
  assert.equal(bootQuality({}, { memory: 8, cores: 2 }), LOW);
  assert.equal(bootQuality({}, { memory: 4, cores: 8 }), NORMAL);
  assert.equal(bootQuality({}, { memory: 8, cores: 6 }), NORMAL);
  assert.equal(bootQuality({}, { memory: 8, cores: 8 }), HIGH);
  assert.equal(bootQuality({}, { memory: 0, cores: 8 }), HIGH);
  assert.equal(bootQuality({}, { memory: 8, cores: 0 }), HIGH);
  assert.equal(bootQuality({}, { memory: 4, cores: 4 }), NORMAL);
  assert.equal(bootQuality({}, strong), HIGH);
  assert.equal(bootQuality(null, null), HIGH);
  assert.equal(bootQuality({ quality: LOW, qualityBenchmarked: true }, { memory: 4, cores: 8, width: 915, height: 412, dpr: 3 }), NORMAL);
  assert.equal(bootQuality({ quality: NORMAL, qualityBenchmarked: true }, strong), HIGH);
  // The one exception: no graphics chip at all (software WebGL) starts on
  // Low, unless the player picked a level.
  assert.equal(bootQuality({}, { ...strong, software: true }), LOW);
  assert.equal(bootQuality({ quality: HIGH, qualityBenchmarked: true }, { software: true }), LOW);
  assert.equal(bootQuality({ quality: HIGH, qualityChosen: true }, { software: true }), HIGH);
  assert.equal(bootQuality({}, { ...strong, software: false }), HIGH);
  // A chosen value that is not a tier reads as High.
  assert.equal(bootQuality({ quality: 3, qualityChosen: true }, strong), HIGH);
});

test('applyStartTier: the stored settings are put on High unless the player picked a level', async () => {
  const { applyStartTier } = await import('../src/core/qualitybench.js');
  const fresh = {};
  assert.equal(applyStartTier(fresh), true);
  assert.deepEqual(fresh, { quality: HIGH });
  assert.equal(applyStartTier(fresh), false, 'nothing to change the second time');
  // What an old benchmark left is not a pick: High, and its mark goes.
  const old = { quality: LOW, qualityBenchmarked: true };
  assert.equal(applyStartTier(old), true);
  assert.deepEqual(old, { quality: HIGH });
  // A pick in Settings is kept, Low included.
  const low = { quality: LOW, qualityChosen: true };
  assert.equal(applyStartTier(low), false);
  assert.equal(low.quality, LOW);
  assert.equal(applyStartTier(null), false);
});

test('softwareRenderer: only a renderer name that says software', async () => {
  const { softwareRenderer, applyStartTier } = await import('../src/core/qualitybench.js');
  for (const n of ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'Google SwiftShader', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'Android Emulator OpenGL ES Translator (Google SwiftShader)', 'Software Rasterizer']) assert.equal(softwareRenderer(n), true, n);
  for (const n of ['Adreno (TM) 750', 'Samsung Xclipse 940', 'Mali-G78', 'ANGLE (Qualcomm, Adreno (TM) 740, OpenGL ES 3.2)', 'Apple GPU', 'WebKit WebGL', '', null, undefined]) assert.equal(softwareRenderer(n), false, String(n));
  const fresh = {};
  assert.equal(applyStartTier(fresh, { software: true }), true);
  assert.equal(fresh.quality, LOW);
  assert.equal(fresh.qualityChosen, undefined, 'not a pick: a later start on a real chip is High again');
  assert.equal(applyStartTier(fresh, { software: false }), true);
  assert.equal(fresh.quality, HIGH);
});
