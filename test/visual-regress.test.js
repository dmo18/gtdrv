// Visual regression (docs/VISUAL_REGRESSION.md): scene selection, verdicts,
// baseline policy and, where ImageMagick is installed, the comparison itself
// on synthetic pictures with known defects.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { SCENES, TIER_NAMES, COMPONENTS, selectScenes, toleranceFor, sceneById } from '../scripts/visual-regress/scenes.mjs';
import { judgeScene, judgeLevels, renderSummary, zoneOf, place } from '../scripts/visual-regress/judge.mjs';
import { checkProposal } from '../scripts/visual-regress/policy.mjs';
import { parseMetric, parseComponents } from '../scripts/visual-regress/magick.mjs';

test('scenes cover every component and all three tiers', () => {
  assert.deepEqual(TIER_NAMES, ['low', 'normal', 'high']);
  const ids = new Set();
  for (const s of SCENES) {
    assert.ok(!ids.has(s.id), 'unique id ' + s.id);
    ids.add(s.id);
    assert.ok(/^[a-z0-9-]+$/.test(s.id));
  }
  const covered = new Set(SCENES.flatMap((s) => s.components));
  for (const c of COMPONENTS) assert.ok(covered.has(c), 'a scene covers ' + c);
});

test('targeted runs pick scenes from the changed paths', () => {
  assert.equal(selectScenes(['docs/STATUS.md', 'test/x.test.js']).scope, 'none');
  const ui = selectScenes(['src/ui/menu.js']);
  assert.equal(ui.scope, 'targeted');
  assert.deepEqual(ui.scenes, ['hud-drive', 'menu-pause']);
  const car = selectScenes(['src/render/models/baywood-grand.gen.js']);
  assert.ok(car.scenes.includes('starter-studio-fq') && !car.scenes.includes('menu-pause'));
  // A level scene brings its whole group.
  for (const id of ['starter-level-near', 'starter-level-medium', 'starter-level-distant']) assert.ok(car.scenes.includes(id));
  assert.deepEqual(ui.tiers, ['low', 'normal']);
  assert.equal(selectScenes(['src/systems/daynight.js']).scope, 'full');
  assert.deepEqual(selectScenes(['src/systems/daynight.js']).tiers, ['low', 'normal', 'high']);
  assert.deepEqual(selectScenes(['docs/X.md']).tiers, []);
  assert.equal(selectScenes(['scripts/visual-regress/scenes.mjs']).scenes.length, SCENES.length);
});

test('a scene inside tolerance passes, a large change fails with its component', () => {
  const sc = sceneById('starter-studio-side');
  const zones = [{ name: 'vehicle', part: 'body', x: 100, y: 100, w: 600, h: 200 }, { name: 'vehicle wheel 1', part: 'wheel', x: 150, y: 230, w: 80, h: 80 }];
  const ok = judgeScene(sc, { w: 915, h: 412, share: 0.0001, regions: [{ x: 10, y: 10, w: 3, h: 3, area: 9 }], paint: [] }, zones);
  assert.equal(ok.status, 'pass');
  const wheel = judgeScene(sc, { w: 915, h: 412, share: 0.012, regions: [{ x: 160, y: 240, w: 60, h: 60, area: 3000 }], paint: [] }, zones);
  assert.equal(wheel.status, 'fail');
  assert.ok(wheel.findings.some((f) => f.kind === 'wheels'));
  const paint = judgeScene(sc, { w: 915, h: 412, share: 0.001, regions: [], paint: [{ zone: 'vehicle', base: { r: 60, g: 50, b: 140 }, current: { r: 60, g: 120, b: 70 } }] }, zones);
  assert.equal(paint.status, 'fail');
  assert.ok(paint.findings.some((f) => f.kind === 'paint'));
  const hole = judgeScene(sc, { w: 915, h: 412, share: 0.01, background: { r: 150, g: 152, b: 156 }, regions: [{ x: 300, y: 120, w: 80, h: 50, area: 4000 }], regionColors: [{ base: { r: 50, g: 40, b: 120 }, current: { r: 148, g: 150, b: 155 } }], paint: [] }, zones);
  assert.ok(hole.findings.some((f) => f.kind === 'geometry' && /background shows through/.test(f.text)));
  const off = judgeScene(sc, { w: 915, h: 412, share: 0.004, regions: [{ x: 800, y: 20, w: 40, h: 40, area: 1600 }], paint: [] }, zones);
  assert.ok(off.findings.some((f) => f.kind === 'floating'));
  const mid = judgeScene(sc, { w: 915, h: 412, share: toleranceFor(sc).share * 0.7, regions: [], paint: [] }, zones);
  assert.equal(mid.status, 'ambiguous');
});

test('detail levels: a shade jump between neighbors fails', () => {
  const same = { r: 60, g: 50, b: 140 };
  assert.equal(judgeLevels('g', [{ from: 'near', to: 'medium', share: 0.05, a: same, b: same }]).status, 'pass');
  assert.equal(judgeLevels('g', [{ from: 'medium', to: 'distant', share: 0.05, a: same, b: { r: 120, g: 120, b: 120 } }]).status, 'fail');
});

test('zones and places name regions', () => {
  assert.equal(place({ x: 0, y: 0, w: 10, h: 10 }, 900, 400), 'top left');
  assert.equal(place({ x: 440, y: 190, w: 20, h: 20 }, 900, 400), 'center');
  const z = zoneOf({ x: 10, y: 10, w: 10, h: 10 }, [{ name: 'a', part: 'body', x: 0, y: 0, w: 100, h: 100 }, { name: 'w', part: 'wheel', x: 5, y: 5, w: 20, h: 20 }]);
  assert.equal(z.name, 'w');
});

test('baselines change only with a documented review', () => {
  assert.ok(checkProposal({}).length >= 3);
  assert.ok(checkProposal({ review: 'looked fine', reason: 'new headlights on purpose', by: 'x' }).length);
  assert.deepEqual(checkProposal({ review: 'https://github.com/dmo18/gtdrv/pull/270', reason: 'new headlights on purpose', by: 'claude' }), []);
});

test('ImageMagick output parsing', () => {
  assert.deepEqual(parseMetric('441'), { abs: 441, norm: null });
  assert.deepEqual(parseMetric('6269.48 (0.0956661)'), { abs: 6269.48, norm: 0.0956661 });
  const cc = parseComponents('Objects (id: bounding-box centroid area mean-color):\n  0: 200x100+0+0 101.1,49.9 19559 gray(0)\n  1: 21x21+20+20 30.0,30.0 441 gray(255)\n  2: 5x5+1+1 3,3 25 srgb(255,255,255)\n');
  assert.deepEqual(cc.map((r) => r.area), [441, 25]);
  assert.deepEqual(cc[0], { x: 20, y: 20, w: 21, h: 21, area: 441 });
});

test('summary lists failures, escalations and the approval rule', () => {
  const md = renderSummary({ pass: false, tiers: ['low'], baseline: 'v1', magick: '6.9.12-98', pinned: true, results: [
    { scene: 'hud-drive', tier: 'low', status: 'fail', share: 0.01, regions: [{ area: 900 }], findings: [{ text: 'interface change' }], components: ['interface'], evidence: 'evidence/low-hud-drive.jpg' },
    { scene: 'cockpit', tier: 'low', status: 'ambiguous', share: 0.002, findings: [{ text: 'x' }], components: ['cockpit'] },
    { scene: 'street-day', tier: 'low', status: 'pass', share: 0, findings: [] },
  ], levels: [] });
  assert.match(md, /\*\*Failed\*\*/);
  assert.match(md, /hud-drive \| low/);
  assert.match(md, /For Claude or Codex/);
  assert.match(md, /never owner approval/);
});

const hasMagick = spawnSync('convert', ['-version']).status === 0 || spawnSync('magick', ['-version']).status === 0;
test('ImageMagick finds a planted defect and ignores faint noise', { skip: !hasMagick && 'ImageMagick not installed' }, async () => {
  const { compareImages, meanColor } = await import('../scripts/visual-regress/magick.mjs');
  const d = mkdtempSync(join(tmpdir(), 'vr-'));
  const cv = spawnSync('magick', ['-version']).status === 0 ? ['magick'] : ['convert'];
  const im = (...a) => { const r = spawnSync(cv[0], [...cv.slice(1), ...a]); assert.equal(r.status, 0, String(r.stderr)); };
  try {
    im('-size', '320x160', 'xc:#3366aa', join(d, 'a.png'));
    im(join(d, 'a.png'), '-fill', '#3467ab', '-draw', 'rectangle 0,0 319,159', join(d, 'noise.png'));
    im(join(d, 'a.png'), '-fill', '#ff2020', '-draw', 'rectangle 40,40 69,69', join(d, 'b.png'));
    const n = compareImages(join(d, 'a.png'), join(d, 'noise.png'), { fuzz: 4, mask: join(d, 'm0.png') });
    assert.equal(n.changed, 0);
    const r = compareImages(join(d, 'a.png'), join(d, 'b.png'), { fuzz: 4, mask: join(d, 'm.png') });
    assert.equal(r.changed, 900);
    assert.equal(r.regions.length, 1);
    assert.deepEqual([r.regions[0].x, r.regions[0].y, r.regions[0].w, r.regions[0].h], [40, 40, 30, 30]);
    const c = meanColor(join(d, 'b.png'), { x: 40, y: 40, w: 30, h: 30 });
    assert.ok(c.r > 250 && c.g < 40);
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});
