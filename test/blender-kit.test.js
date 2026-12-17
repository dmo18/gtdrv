// Construction-kit truck (scripts/blender-kit): the promotion patch still fits
// carbody.js, and the promote script refuses to run without an approval image.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { applyTruckStyle, PATCHED } from '../scripts/blender-kit/truck-style.mjs';

test('kit truck style patch applies to the current carbody.js (in a copy only)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kit-'));
  mkdirSync(join(dir, 'src/render'), { recursive: true });
  copyFileSync('src/render/carbody.js', join(dir, 'src/render/carbody.js'));
  assert.equal(applyTruckStyle(dir), true);
  assert.ok(readFileSync(join(dir, 'src/render/carbody.js'), 'utf8').includes(PATCHED));
  assert.equal(applyTruckStyle(dir), false);
  assert.ok(!readFileSync('src/render/carbody.js', 'utf8').includes(PATCHED), 'the repository stays unpromoted');
});

test('kit promotion needs an approval image', () => {
  assert.throws(() => execFileSync('node', ['scripts/blender-kit/promote.mjs', 'stockman'], { stdio: 'pipe' }));
  assert.throws(() => execFileSync('node', ['scripts/blender-kit/promote.mjs', 'stockman', '--approved', 'docs/approvals/missing.jpg'], { stdio: 'pipe' }));
});
