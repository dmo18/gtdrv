// Compare captured pictures with the approved baselines (ImageMagick) and
// write the report (docs/VISUAL_REGRESSION.md). Never writes a baseline.
//
// usage: node scripts/visual-regress/compare.mjs --current DIR [--base DIR]
//          [--out build/visual-regress/report] [--scope full|targeted|given]
//          [--self-baseline] (a second capture of the same build as baseline:
//          the determinism check, no manifest needed)
//          [--expected id,id] (scenes the change was expected to touch;
//          failures elsewhere are marked as side effects)
//          [--expect KIND] (canary: pass only if the run fails with a finding
//          of this kind: paint, wheels, geometry, interface, levels...)
// DIR layouts: <dir>/<tier>/<scene>.png (+ .json zones beside current ones);
// the baseline dir holds manifest.json (scripts/visual-regress/baseline.mjs).
// Writes <out>/report.json, <out>/summary.md and <out>/evidence/*.jpg for
// failed or ambiguous scenes. Exit 1 on a failure.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';
import { sceneById, TIER_NAMES } from './scenes.mjs';
import { judgeScene, judgeLevels, renderSummary, colorDelta } from './judge.mjs';
import { compareImages, meanColor, boxShare, evidenceSheet, strip, pixelHash, checkPinnedVersion } from './magick.mjs';
import { toleranceFor } from './scenes.mjs';

const arg = (n, d) => {
  const i = process.argv.indexOf('--' + n);
  return i > 0 && process.argv[i + 1] !== undefined && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : d;
};
const cur = resolve(arg('current', 'build/visual-regress/current'));
const baseArg = arg('base', '');
const base = baseArg ? resolve(baseArg) : null;
const out = resolve(arg('out', 'build/visual-regress/report'));
const selfBase = process.argv.includes('--self-baseline');
rmSync(join(out, 'evidence'), { recursive: true, force: true });
mkdirSync(join(out, 'evidence'), { recursive: true });
const tmp = join(out, 'masks');
mkdirSync(tmp, { recursive: true });

const expected = arg('expected', '') ? new Set(arg('expected', '').split(',')) : null;
const pin = checkPinnedVersion();
const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const manifest = base && !selfBase ? readJson(join(base, 'manifest.json')) : null;
const haveBase = !!(base && existsSync(base) && (selfBase || manifest));

const rep = {
  current: cur, baseline: haveBase ? (manifest ? `${manifest.source || 'manifest'} (${Object.keys(manifest.images || {}).length} pictures)` : basename(base) + ' (same build, determinism)') : null,
  scope: arg('scope', 'given'), magick: pin.have, pinned: pin.ok, tiers: [], results: [], levels: [], integrity: [], at: new Date().toISOString(),
};

const capture = readJson(join(cur, 'capture.json')) || {};
if (manifest && capture.subset) rep.integrity.push('the capture is a subset of the scenes (--scenes): pictures depend on the scenes drawn before them, so only full captures are compared with baselines');
if (manifest && capture.defect) rep.integrity.push('the capture has a canary defect injected');

// Baseline integrity: every baseline picture must be the one its reviewed
// manifest entry names (no silent overwrite).
if (manifest) {
  for (const [key, e] of Object.entries(manifest.images || {})) {
    const f = join(base, key);
    if (!existsSync(f)) continue;
    if (!e.review || !e.reason) rep.integrity.push(`${key}: manifest entry has no documented review`);
    else if (pixelHash(f) !== e.pixels) rep.integrity.push(`${key}: picture does not match its reviewed manifest entry (changed without review)`);
  }
  for (const t of TIER_NAMES) {
    if (!existsSync(join(base, t))) continue;
    for (const f of readdirSync(join(base, t))) if (f.endsWith('.png') && !manifest.images[`${t}/${f}`]) rep.integrity.push(`${t}/${f}: baseline picture with no manifest entry (unreviewed)`);
  }
}

const sample = (file) => meanColor(file, { x: 2, y: 2, w: 16, h: 16 });
for (const tier of TIER_NAMES) {
  const dir = join(cur, tier);
  if (!existsSync(dir)) continue;
  rep.tiers.push(tier);
  const files = readdirSync(dir).filter((f) => f.endsWith('.png')).sort();
  for (const f of files) {
    const id = f.slice(0, -4), scene = sceneById(id) || { id, components: [], area: 'default', kind: 'world' };
    const meta = readJson(join(dir, id + '.json')) || {};
    const zones = meta.zones || [];
    const row = { scene: id, tier, components: scene.components, status: 'new', share: 0, findings: [] };
    const bf = haveBase ? join(base, tier, f) : null;
    if (!bf || !existsSync(bf)) { rep.results.push(row); continue; }
    const tol = toleranceFor(scene);
    const mask = join(tmp, `${tier}-${id}.png`);
    const m = compareImages(bf, join(dir, f), { fuzz: tol.fuzz, mask });
    if (!m.sizeMismatch) {
      m.paint = zones.filter((z) => z.part === 'body').map((z) => ({ zone: z.name, base: meanColor(bf, z), current: meanColor(join(dir, f), z) }));
      m.regionColors = (m.regions || []).slice(0, 6).map((r) => ({ base: meanColor(bf, r), current: meanColor(join(dir, f), r) }));
      if (scene.kind === 'vehicle' && /studio/.test(scene.shot || '')) m.background = sample(join(dir, f));
    }
    const v = judgeScene(scene, m, zones);
    if (expected && v.status !== 'pass' && !expected.has(id)) v.findings.push({ kind: 'side-effect', text: 'outside the areas the changed files touch: look for a side effect' });
    Object.assign(row, { status: v.status, share: m.share, changed: m.changed, rmse: m.rmse, regions: (m.regions || []).slice(0, 8), findings: v.findings, tolerance: v.tolerance });
    if (v.status !== 'pass' && !m.sizeMismatch) {
      const ev = join(out, 'evidence', `${tier}-${id}.jpg`);
      evidenceSheet(bf, join(dir, f), mask, m.regions || [], ev, { title: `${(m.share * 100).toFixed(2)} %` });
      row.evidence = 'evidence/' + basename(ev);
    }
    rep.results.push(row);
  }
  // Detail levels of one vehicle, same camera: neighbors must match. (Not in
  // a determinism run: that one judges only whether two captures agree.)
  if (selfBase && rep.scope === 'determinism') continue;
  const groups = {};
  for (const f of files) {
    const meta = readJson(join(dir, f.slice(0, -4) + '.json'));
    if (meta && meta.group) (groups[meta.group] ||= []).push({ file: join(dir, f), meta });
  }
  const ORDER = ['near', 'medium', 'distant'];
  for (const [g, list] of Object.entries(groups)) {
    list.sort((a, b) => ORDER.indexOf(a.meta.level) - ORDER.indexOf(b.meta.level));
    const body = (list[0].meta.zones || []).find((z) => z.part === 'body');
    if (!body || list.length < 2) { rep.levels.push({ group: g, tier, status: 'fail', findings: [{ kind: 'levels', text: 'the vehicle zone was not found' }] }); continue; }
    const fuzz = toleranceFor(sceneById(list[0].meta.id) || {}).fuzz;
    const steps = [];
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i];
      steps.push({ from: a.meta.level, to: b.meta.level, share: boxShare(a.file, b.file, body, fuzz), a: meanColor(a.file, body), b: meanColor(b.file, body) });
    }
    const v = judgeLevels(g, steps);
    v.tier = tier;
    v.steps = steps.map((s) => ({ from: s.from, to: s.to, share: +s.share.toFixed(4), color: Math.round(colorDelta(s.a, s.b)) }));
    if (v.status !== 'pass') {
      const ev = join(out, 'evidence', `${tier}-${g}.jpg`);
      strip(list.map((x) => x.file), list.map((x) => x.meta.level), ev);
      v.evidence = 'evidence/' + basename(ev);
    }
    rep.levels.push(v);
  }
}
rmSync(tmp, { recursive: true, force: true });
if (!rep.results.length) rep.integrity.push('no captured pictures were found (a required check did not run)');
rep.pass = !rep.integrity.length && !rep.results.some((r) => r.status === 'fail') && !rep.levels.some((g) => g.status === 'fail');
rep.escalate = [...rep.results.filter((r) => r.status === 'ambiguous' || r.status === 'new').map((r) => `${r.tier}/${r.scene}`), ...rep.levels.filter((g) => g.status === 'ambiguous').map((g) => `${g.tier}/${g.group}`)];
writeFileSync(join(out, 'report.json'), JSON.stringify(rep, null, 1));
const md = renderSummary(rep, { artifactUrl: process.env.VR_ARTIFACT_URL || '' });
writeFileSync(join(out, 'summary.md'), md);
console.log(md);
// GitHub annotations for failures (one line each).
if (process.env.GITHUB_ACTIONS) {
  for (const r of rep.results.filter((x) => x.status === 'fail')) console.log(`::error title=Visual regression ${r.tier}/${r.scene}::${r.findings.map((f) => f.text).join('; ')}`);
  for (const g of rep.levels.filter((x) => x.status === 'fail')) console.log(`::error title=Detail levels ${g.tier}/${g.group}::${g.findings.map((f) => f.text).join('; ')}`);
  for (const t of rep.integrity) console.log(`::error title=Baseline integrity::${t}`);
}
const expect = arg('expect', '');
if (expect) {
  const kinds = new Set([...rep.results, ...rep.levels].filter((r) => r.status === 'fail').flatMap((r) => r.findings.map((f) => f.kind)));
  const ok = !rep.pass && kinds.has(expect);
  console.log(ok ? `canary caught: ${expect}` : `canary MISSED: expected a ${expect} failure, got ${rep.pass ? 'a pass' : [...kinds].join(', ')}`);
  process.exitCode = ok ? 0 : 1;
} else process.exitCode = rep.pass ? 0 : 1;
