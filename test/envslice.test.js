import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
  envSlicePlan, envClockJump, PMREM_LOD_MIN, PMREM_GGX_SAMPLES, PMREM_INTEGRATION_SIZE, PMREM_INTEGRATION_LEVELS,
} from '../src/render/envslice.js';

test('the sliced sky map redraw covers every pixel of every level and face once', () => {
  for (const size of [256, 512]) {
    const plan = envSlicePlan(size);
    const maxLod = Math.log2(size) - PMREM_LOD_MIN;
    const rows = new Map();
    for (const s of plan) {
      const w = size >> s.lod;
      assert.ok(s.y0 >= 0 && s.y1 <= w && s.y1 > s.y0);
      for (const f of s.faces) {
        const k = s.lod * 6 + f;
        const r = rows.get(k) || new Uint8Array(w);
        for (let y = s.y0; y < s.y1; y++) r[y]++;
        rows.set(k, r);
      }
    }
    assert.equal(rows.size, (maxLod + 1) * 6);
    for (const r of rows.values()) assert.ok(r.every((n) => n === 1));
    // Levels in order (a blurred level reads only the source, but the
    // sharp level first keeps the change visible soonest).
    for (let i = 1; i < plan.length; i++) assert.ok(plan[i].lod >= plan[i - 1].lod);
  }
});

test('the sky map redraw is split into about 20 small slices, the sky drawn in the first', () => {
  const plan = envSlicePlan(256);
  assert.ok(plan[0].source && plan[0].lod === 0);
  assert.ok(plan.slice(1).every((s) => !s.source));
  const total = plan.reduce((a, s) => a + s.cost, 0);
  const worst = Math.max(...plan.map((s) => s.cost));
  assert.ok(plan.length >= 12 && plan.length <= 30, `${plan.length} slices`);
  assert.ok(worst <= total / 10, `worst slice ${worst} of ${total}`);
});

test('the slicer mirrors the installed three.js PMREMGenerator', () => {
  const req = createRequire(import.meta.url);
  const src = readFileSync(req.resolve('three/src/extras/PMREMGenerator.js'), 'utf8');
  const num = (name) => Number((src.match(new RegExp(`const ${name} = (\\d+);`)) || [])[1]);
  assert.equal(num('LOD_MIN'), PMREM_LOD_MIN);
  assert.equal(num('GGX_SAMPLES'), PMREM_GGX_SAMPLES);
  assert.equal(num('INTEGRATION_SIZE'), PMREM_INTEGRATION_SIZE);
  assert.equal(num('INTEGRATION_LEVELS'), PMREM_INTEGRATION_LEVELS);
  // The passes envslice.js repeats one slice at a time (three.js r187 _applyPMREM).
  for (const line of [
    'if ( lod > maxLod - INTEGRATION_LEVELS ) {',
    'integrationUniforms.sourceLod.value = Math.log2( size / INTEGRATION_SIZE );',
    'const lodBias = roughness > 0 ? Math.log2( size ) + 0.5 * Math.log2( 6 / ( GGX_SAMPLES * Math.pow( roughness, 4 ) ) ) + 0.5 : 0;',
    'return maxLod > 0 ? 1 - Math.sqrt( 1 - lod / maxLod ) : 0;',
    'this._renderCube( pmremTarget, lod, this._ggxMaterial );',
  ]) assert.ok(src.includes(line), line);
});

test('a jump in the clock redraws the sky map whole, the normal drift goes in slices (sea seam)', () => {
  // The normal drift: just over a step (0.6 h by day, 0.12 h at dawn).
  assert.equal(envClockJump(0.61, 0.6), false);
  assert.equal(envClockJump(0.13, 0.12), false);
  // A new hour set (the seam repro: start to 13:00), a save, a time skip.
  assert.equal(envClockJump(3, 0.6), true);
  assert.equal(envClockJump(1, 0.12), true);
  assert.equal(envClockJump(12, 0.6), true);
});
