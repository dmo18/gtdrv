// Verdicts and reports for visual regression (pure: no DOM, no ImageMagick;
// node tests import it). compare.mjs measures, this decides and names.
import { toleranceFor, AMBIGUOUS, LEVEL_PAINT, LEVEL_SHARE } from './scenes.mjs';

const overlap = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
export const colorDelta = (a, b) => (a && b ? Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b) : 0);

// Where in the picture a region is, in words (3x3 grid).
export function place(r, w, h) {
  const cx = (r.x + r.w / 2) / w, cy = (r.y + r.h / 2) / h;
  const col = cx < 1 / 3 ? 'left' : cx < 2 / 3 ? 'center' : 'right';
  const row = cy < 1 / 3 ? 'top' : cy < 2 / 3 ? 'middle' : 'bottom';
  return row === 'middle' && col === 'center' ? 'center' : `${row} ${col}`;
}

// The zone a region falls in most (a wheel before the body that holds it).
export function zoneOf(r, zones) {
  let best = null, bo = 0;
  for (const z of zones || []) {
    const o = overlap(r, z) * (z.part === 'wheel' ? 2 : 1);
    if (o > bo) { bo = o; best = z; }
  }
  return best;
}

/**
 * Verdict for one scene. m: compareImages() result plus
 *   paint: [{ zone, base, current }] mean colors of vehicle body zones,
 *   regionColors: [{ base, current }] per region (first few),
 *   background: { r, g, b } studio background sampled from the picture.
 * Returns { status: pass|ambiguous|fail, findings: [{ kind, text }], components }.
 */
export function judgeScene(scene, m, zones = []) {
  const tol = toleranceFor(scene);
  const findings = [];
  const add = (kind, text) => findings.push({ kind, text });
  if (m.sizeMismatch) {
    add('size', `picture size changed: ${m.base.w}x${m.base.h} to ${m.current.w}x${m.current.h}`);
    return { status: 'fail', findings, components: scene.components, tolerance: tol };
  }
  let fail = false, ambiguous = false;
  const pct = (x) => (x * 100).toFixed(2) + ' %';
  if (m.share > tol.share) { fail = true; add('area', `${pct(m.share)} of the picture changed (at most ${pct(tol.share)})`); }
  else if (m.share > tol.share * AMBIGUOUS) { ambiguous = true; add('area', `${pct(m.share)} of the picture changed (fails above ${pct(tol.share)})`); }
  const big = (m.regions || []).filter((r) => r.area > tol.region);
  if (big.length) fail = true;
  // Name each large region by the zone it falls in.
  const named = (m.regions || []).slice(0, 6).map((r, i) => {
    const z = zoneOf(r, zones);
    return { ...r, i, zone: z, where: z ? z.name : place(r, m.w, m.h), big: r.area > tol.region };
  });
  for (const r of named) {
    if (!r.big && !(ambiguous && r.i < 3)) continue;
    const z = r.zone;
    const rc = (m.regionColors || [])[r.i];
    let kind, what;
    if (z && z.part === 'wheel') { kind = 'wheels'; what = 'wheel inconsistency'; }
    else if (z && z.part === 'ui') { kind = 'interface'; what = 'interface change'; }
    else if (z && z.part === 'body') {
      kind = 'geometry';
      // The body now shows what is behind it (the studio grey): missing or see-through.
      if (rc && m.background && colorDelta(rc.current, m.background) + 20 < colorDelta(rc.base, m.background)) what = 'missing geometry or transparency (the background shows through)';
      else what = 'vehicle shape or surface change';
    } else if (scene.kind === 'vehicle' && zones.some((x) => x.part === 'body')) {
      kind = 'floating'; what = 'change outside the vehicle body (a part moved off it: floating or misplaced component)';
    } else if (scene.area === 'ui') { kind = 'interface'; what = 'interface change'; }
    else { kind = 'environment'; what = 'environment rendering change'; }
    add(kind, `${what}: ${r.area} px at ${r.where} (${r.w}x${r.h}+${r.x}+${r.y})${r.big ? `, larger than ${tol.region} px` : ''}`);
  }
  for (const p of m.paint || []) {
    const d = colorDelta(p.base, p.current);
    if (d > tol.paint) { fail = true; add('paint', `vehicle paint change on ${p.zone}: mean color moved ${Math.round(d)} (at most ${tol.paint})`); }
    else if (d > tol.paint * AMBIGUOUS && m.share > 0) { ambiguous = true; add('paint', `vehicle paint shifted ${Math.round(d)} on ${p.zone} (fails above ${tol.paint})`); }
  }
  const status = fail ? 'fail' : ambiguous ? 'ambiguous' : 'pass';
  return { status, findings, components: scene.components, tolerance: tol };
}

/** Neighbouring detail levels of one vehicle (same camera). */
export function judgeLevels(group, steps) {
  const findings = [];
  let fail = false, ambiguous = false;
  for (const s of steps) {
    const d = colorDelta(s.a, s.b);
    const txt = `${s.from} to ${s.to}: ${(s.share * 100).toFixed(1)} % of the vehicle changed, mean color moved ${Math.round(d)}`;
    if (s.share > LEVEL_SHARE || d > LEVEL_PAINT) { fail = true; findings.push({ kind: 'levels', text: `distance-level discontinuity ${txt} (at most ${LEVEL_SHARE * 100} % and ${LEVEL_PAINT})` }); }
    else if (s.share > LEVEL_SHARE * AMBIGUOUS || d > LEVEL_PAINT * AMBIGUOUS) { ambiguous = true; findings.push({ kind: 'levels', text: txt }); }
  }
  return { group, status: fail ? 'fail' : ambiguous ? 'ambiguous' : 'pass', findings, steps };
}

const ICON = { fail: 'FAIL', ambiguous: 'LOOK', new: 'NEW', pass: 'ok', baseline: 'FAIL' };

/** Concise Markdown for the GitHub job summary. */
export function renderSummary(rep, { artifactUrl = '' } = {}) {
  const L = [];
  const rows = rep.results;
  const n = (s) => rows.filter((r) => r.status === s).length;
  const fails = rows.filter((r) => r.status === 'fail'), look = rows.filter((r) => r.status === 'ambiguous'), fresh = rows.filter((r) => r.status === 'new');
  const lf = (rep.levels || []).filter((g) => g.status === 'fail'), la = (rep.levels || []).filter((g) => g.status === 'ambiguous');
  const integ = rep.integrity || [];
  L.push('## Visual regression (ImageMagick)');
  L.push('');
  L.push(`${rep.pass ? 'Passed' : '**Failed**'}: ${rows.length} pictures (${rep.scope || 'given'} run, tiers ${rep.tiers.join(', ')}); ${n('pass')} unchanged within tolerance, ${fails.length} failed, ${look.length} ambiguous, ${fresh.length} without a baseline.`);
  L.push(`Baseline: ${rep.baseline || 'none'}. ImageMagick ${rep.magick || '?'}${rep.pinned === false ? ' (**not the pinned version**)' : ''}.` + (artifactUrl ? ` Evidence: [artifact](${artifactUrl}).` : ''));
  if (!rep.baseline) L.push('', 'No approved baselines yet: nothing was compared. Seed them with the `propose` mode (docs/VISUAL_REGRESSION.md).');
  L.push('');
  if (integ.length) {
    L.push('### Baseline integrity');
    for (const t of integ) L.push(`- ${t}`);
    L.push('');
  }
  if (fails.length || lf.length) {
    L.push('### Failed');
    L.push('| Scene | Tier | Changed | Largest region | Findings | Evidence |');
    L.push('|---|---|---|---|---|---|');
    for (const r of fails) L.push(`| ${r.scene} | ${r.tier} | ${(r.share * 100).toFixed(2)} % | ${r.regions && r.regions[0] ? r.regions[0].area + ' px' : '-'} | ${r.findings.map((f) => f.text).join('; ').replace(/\|/g, '/')} | ${r.evidence || '-'} |`);
    for (const g of lf) L.push(`| ${g.group} | ${g.tier} | levels | - | ${g.findings.map((f) => f.text).join('; ')} | ${g.evidence || '-'} |`);
    L.push('');
  }
  if (look.length || la.length || fresh.length) {
    L.push('### For Claude or Codex to interpret');
    for (const r of look) L.push(`- ${ICON.ambiguous} ${r.tier}/${r.scene}: ${r.findings.map((f) => f.text).join('; ')} (${r.evidence || 'no sheet'})`);
    for (const g of la) L.push(`- ${ICON.ambiguous} ${g.tier}/${g.group}: ${g.findings.map((f) => f.text).join('; ')}`);
    if (fresh.length) L.push(`- ${ICON.new} no baseline (review, then propose): ${fresh.map((r) => r.tier + '/' + r.scene).join(', ')}`);
    L.push('');
  }
  const comp = {};
  for (const r of fails) for (const c of r.components || []) comp[c] = (comp[c] || 0) + 1;
  if (Object.keys(comp).length) L.push(`Affected components: ${Object.entries(comp).map(([k, v]) => `${k} (${v})`).join(', ')}.`, '');
  L.push('A passing comparison is never owner approval of a vehicle; baselines change only by a reviewed proposal.');
  return L.join('\n') + '\n';
}
