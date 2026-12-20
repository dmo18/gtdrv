// Approved baselines (docs/VISUAL_REGRESSION.md). Baselines live on the
// `visual-baselines` branch (never in the game tree), one PNG per tier and
// scene plus manifest.json, where every picture has a documented review.
// Nothing here writes to that branch: `propose` fills a working folder that
// the workflow pushes to a proposal branch, and a person merges the proposal
// after review. Comparisons only read.
//
// usage:
//   node scripts/visual-regress/baseline.mjs propose --from CAPTURE_DIR --to BASELINE_DIR
//        --review URL --reason TEXT [--by NAME] [--scenes id,id] [--tiers low,normal,high]
//   node scripts/visual-regress/baseline.mjs verify --base BASELINE_DIR
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { TIER_NAMES } from './scenes.mjs';
import { pixelHash, magickVersion } from './magick.mjs';
import { checkProposal } from './policy.mjs';

const arg = (n, d) => {
  const i = process.argv.indexOf('--' + n);
  return i > 0 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : d;
};
const cmd = process.argv[2];
const readJson = (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } };

if (cmd === 'propose') {
  const from = resolve(arg('from', '')), to = resolve(arg('to', ''));
  const p = { review: arg('review', ''), reason: arg('reason', ''), by: arg('by', process.env.GITHUB_ACTOR || '') };
  const bad = checkProposal(p);
  if (bad.length) { console.error('refused: ' + bad.join('; ')); process.exit(2); }
  const want = arg('scenes', '') ? new Set(arg('scenes', '').split(',')) : null;
  const tiers = arg('tiers', TIER_NAMES.join(',')).split(',');
  const cap = readJson(join(from, 'capture.json'), {});
  if (cap.defect) { console.error('refused: the capture has a canary defect injected'); process.exit(2); }
  if (cap.subset) { console.error('refused: a subset capture (--scenes) is not comparable with full runs; propose from a full capture and pick pictures with --scenes here'); process.exit(2); }
  const man = readJson(join(to, 'manifest.json'), { about: 'Approved visual regression baselines (docs/VISUAL_REGRESSION.md). Each picture needs a documented review.', images: {} });
  const changed = [];
  for (const t of tiers) {
    const d = join(from, t);
    if (!existsSync(d)) continue;
    mkdirSync(join(to, t), { recursive: true });
    for (const f of readdirSync(d).filter((x) => x.endsWith('.png'))) {
      if (want && !want.has(f.slice(0, -4))) continue;
      const key = `${t}/${f}`, px = pixelHash(join(d, f));
      if (man.images[key] && man.images[key].pixels === px) continue;
      copyFileSync(join(d, f), join(to, key));
      man.images[key] = { pixels: px, review: p.review, reason: p.reason, by: p.by, at: new Date().toISOString(), commit: cap.commit || null, version: cap.version || null, chromium: cap.chromium || null, magick: magickVersion(), previous: man.images[key] ? man.images[key].pixels : null };
      changed.push(key);
    }
  }
  man.source = `v${cap.version || '?'} ${String(cap.commit || '').slice(0, 7)}`;
  writeFileSync(join(to, 'manifest.json'), JSON.stringify(man, null, 1) + '\n');
  writeFileSync(join(to, 'PROPOSAL.md'), `# Baseline proposal\n\nReview: ${p.review}\nReason: ${p.reason}\nBy: ${p.by}\nFrom: ${man.source}\n\nPictures (${changed.length}):\n${changed.map((c) => '- ' + c).join('\n')}\n`);
  console.log(`${changed.length} pictures proposed`);
} else if (cmd === 'verify') {
  const base = resolve(arg('base', ''));
  const man = readJson(join(base, 'manifest.json'), null);
  const bad = [];
  if (!man) bad.push('no manifest.json');
  else {
    for (const [k, e] of Object.entries(man.images)) {
      if (!existsSync(join(base, k))) bad.push(`${k}: missing`);
      else if (pixelHash(join(base, k)) !== e.pixels) bad.push(`${k}: changed without review`);
      if (checkProposal(e).length) bad.push(`${k}: ${checkProposal(e).join(', ')}`);
    }
  }
  console.log(bad.length ? bad.join('\n') : `ok: ${Object.keys(man.images).length} reviewed pictures`);
  process.exitCode = bad.length ? 1 : 0;
} else {
  console.error('usage: baseline.mjs propose|verify (see the header)');
  process.exitCode = 2;
}
