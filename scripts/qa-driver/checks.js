// Autonomous gameplay QA (Agent 7): invariants over game snapshots, and
// the deduplication of what they find. Pure, runs in node tests.
//
// A snapshot (scripts/qa-driver/page.js snap()) is plain data read from the
// running game: time, mode, the player's craft, the wallet, ownership,
// secrets found, fuel, error count, scene and DOM sizes. checkState() looks
// at one snapshot; checkStep() at the change between two, given the action
// that ran between them. A finding: { kind, owner, detail, key }.
// `owner` is the campaign agent who owns the fix:
//   1 memory, streaming, collisions, traffic   2 South Beach content and missions
//   3 vehicles and models                      4 economy, progression, saves
//   5 UI and menus                             7 the QA harness itself
// `key` is what makes two findings the same defect (deduplicate()).

export const KINDS = {
  'frozen-sim': 1, 'exception': 1, 'nan-state': 1, 'stuck': 1, 'fell-through': 1, 'missing-geometry': 1,
  'render-collision-mismatch': 1, 'resource-leak': 1, 'model-substitution': 3, 'paint-changed': 3,
  'negative-balance': 4, 'lost-ownership': 4, 'lost-progress': 4, 'duplicate-reward': 4, 'fuel-range': 4,
  'save-restore': 4, 'unreachable-objective': 2, 'activation-failed': 2, 'region-leak': 2,
  'inaccessible-control': 5, 'stale-ui': 5, 'harness': 7,
  // Owner playtest P0s (2026-12-16): through buildings, sparks and fire with nothing hit.
  'building-entered': 1, 'phantom-sparks': 1, 'unexpected-fire': 3,
  // Overnight section 10: vehicle parts out of place or see-through, HUD widgets over each other.
  'vehicle-visual': 3, 'hud-overlap': 5,
  // The interaction lab (controls redesign): controls a finger cannot use, inputs left held, exits by accident.
  'touch-control': 5, 'stuck-input': 5, 'accidental-exit': 5,
};

const finite = (x) => typeof x === 'number' && Number.isFinite(x);
const f = (kind, detail, sub = '') => ({ kind, owner: KINDS[kind] ?? 7, detail, key: kind + (sub ? ':' + sub : '') });

// The system named in an error report ('traffic.fixedUpdate: ...'): who owns it.
const SYSTEM_OWNER = {
  traffic: 1, parked: 1, fleet: 1, graphics: 1, effects: 1, renderFrame: 1, police: 1, peds: 1, session: 4, economy: 4,
  wallet: 4, fuel: 4, rewards: 4, daily: 4, garages: 2, secrets: 2, adventures: 2, jobs: 2, sidejobs: 2, missions: 2,
  interiors: 5, menu: 5, hud: 5, map: 5, tuning: 5, phone: 5, mapui: 5,
};
export function ownerOfError(where) {
  const sys = String(where || '').split(/[.:\s]/)[0];
  return SYSTEM_OWNER[sys] ?? 1;
}

// One snapshot on its own.
export function checkState(s) {
  const out = [];
  if (!s) return [f('harness', 'no snapshot')];
  for (const k of ['t', 'px', 'pz']) if (!finite(s[k])) out.push(f('nan-state', `${k} is ${s[k]}`, k));
  const v = s.veh;
  if (v) {
    for (const k of ['x', 'z', 'y', 'speed']) if (!finite(v[k])) out.push(f('nan-state', `vehicle ${v.spec} ${k} is ${v[k]}`, 'veh-' + k));
    if (v.removed) out.push(f('missing-geometry', `player is inside a removed ${v.spec}`, 'removed-' + v.kind));
    if (!v.mesh) out.push(f('missing-geometry', `player's ${v.spec} has no mesh`, 'nomesh-' + v.spec));
    if (finite(v.meshDx) && v.meshDx > 4) out.push(f('render-collision-mismatch', `${v.spec} drawn ${v.meshDx.toFixed(1)} m from its physics position`, 'mesh-' + v.kind));
    if (v.kind === 'car' && finite(v.y) && finite(v.ground) && v.y < v.ground - 1.5) out.push(f('fell-through', `${v.spec} ${(v.ground - v.y).toFixed(1)} m under the ground at ${Math.round(v.x)},${Math.round(v.z)}`, 'under-' + Math.round(v.x / 50) + ',' + Math.round(v.z / 50)));
  }
  if (finite(s.balance) && s.balance < 0) out.push(f('negative-balance', `balance ${s.balance}`));
  if (s.balance !== undefined && !finite(s.balance)) out.push(f('negative-balance', `balance is ${s.balance}`, 'nan'));
  if (finite(s.fuel) && (s.fuel < 0 || s.fuel > 100.001)) out.push(f('fuel-range', `fuel ${s.fuel}`));
  if (Array.isArray(s.secrets) && new Set(s.secrets).size !== s.secrets.length) out.push(f('duplicate-reward', `secret found twice: ${s.secrets.join(',')}`, 'secret'));
  if (Array.isArray(s.owned) && new Set(s.owned).size !== s.owned.length) out.push(f('duplicate-reward', `owned twice: ${s.owned.join(',')}`, 'owned'));
  return out;
}

// The change from a to b over one action. ctx: { action, steps, reloaded,
// repaint (a paint change was asked for), switched (a new craft was entered on purpose) }.
export function checkStep(a, b, ctx = {}) {
  const out = [];
  if (!a || !b) return out;
  const act = ctx.action || '?';
  if (!ctx.reloaded && ctx.steps > 30 && !b.paused && !a.paused && !(b.t > a.t)) {
    out.push(f('frozen-sim', `game time stuck at ${a.t.toFixed(2)} s over ${ctx.steps} steps (${act})`, act));
  }
  if (b.errCount > (ctx.reloaded ? 0 : a.errCount)) {
    for (const e of b.errLast || []) out.push({ ...f('exception', `${e} (during ${act})`, e.replace(/\d+(\.\d+)?/g, '#').slice(0, 90)), owner: ownerOfError(e) });
    if (!(b.errLast || []).length) out.push(f('exception', `${b.errCount - a.errCount} errors (during ${act})`, act));
  }
  // Ownership and found secrets only ever grow (no reset action exists in the plan).
  const lost = (x, y) => (x || []).filter((k) => !(y || []).includes(k));
  const lo = lost(a.owned, b.owned);
  if (lo.length) out.push(f('lost-ownership', `lost ${lo.join(',')} during ${act}`, lo.sort().join(',')));
  const ls = lost(a.secrets, b.secrets);
  if (ls.length) out.push(f('lost-progress', `secrets forgotten: ${ls.join(',')} during ${act}`, 'secrets'));
  const lg = lost(a.garageKeys, b.garageKeys);
  if (lg.length && act !== 'garage-takeout' && !ctx.garageUsed) out.push(f('lost-progress', `garage cars gone: ${lg.join(',')} during ${act}`, 'garage'));
  if (finite(a.scoreTotal) && finite(b.scoreTotal) && b.scoreTotal < a.scoreTotal) out.push(f('lost-progress', `lifetime points fell ${a.scoreTotal} -> ${b.scoreTotal} during ${act}`, 'score'));
  if (finite(a.spent) && finite(b.spent) && b.spent < a.spent) out.push(f('lost-progress', `points spent fell ${a.spent} -> ${b.spent} during ${act} (refund or rollback)`, 'spent'));
  // The same craft object changing model or paint behind the player's back.
  if (a.veh && b.veh && a.veh.uid === b.veh.uid && !ctx.switched) {
    if (a.veh.spec !== b.veh.spec) out.push(f('model-substitution', `${a.veh.spec} became ${b.veh.spec} during ${act}`, a.veh.spec + '>' + b.veh.spec));
    if (a.veh.color !== b.veh.color && !ctx.repaint) out.push(f('paint-changed', `${a.veh.spec} paint ${a.veh.color} -> ${b.veh.color} during ${act}`, a.veh.spec));
  }
  // P0 detectors (scripts/qa-driver/page.js monitor): counters only grow within one page.
  const fa = (!ctx.reloaded && a.fx) || { inside: 0, openScrapeSteps: 0, openImpacts: 0, fireSteps: 0 }, fb = b.fx;
  if (fb) {
    if (fb.inside > fa.inside && b.insideLast) {
      const x = b.insideLast;
      const find = f('building-entered', `${x.spec} at ${x.speed} m/s is inside building box ${x.box.join(',')} (h ${x.h} m, ${x.kind}${x.osm ? ', ' + x.osm : ''}); collision ${x.collision}; at ${x.x},${x.z} during ${act}`, x.collision.split(' ')[0] + '@' + x.box.join(','));
      // The first sample of the run keeps the 6 s car trace and toasts (how it got in).
      if (b.insideFirst) find.evidence = b.insideFirst;
      out.push(find);
    }
    const sparks = fb.openScrapeSteps - fa.openScrapeSteps, hits = fb.openImpacts - fa.openImpacts;
    if (sparks >= 6 || hits > 0) {
      const l = fb.last || {};
      out.push(f('phantom-sparks', `${sparks} spark samples and ${hits} hard impacts with no wall or craft within reach during ${act}; last: ${JSON.stringify(l)}`, (l.spec || '?') + ':' + (l.what || '').split(' ')[0]));
    }
    if (fb.fireSteps > fa.fireSteps) out.push(f('unexpected-fire', `the player's car burned (not wrecked) during ${act}: ${JSON.stringify(fb.last)}`, (fb.last && fb.last.spec) || '?'));
  }
  if (ctx.reloaded) {
    // A save and a restart keep progress (the reload snapshot was taken after Continue).
    if (finite(a.scoreTotal) && b.scoreTotal !== a.scoreTotal) out.push(f('save-restore', `points ${a.scoreTotal} -> ${b.scoreTotal} after reload`, 'score'));
    if (finite(a.fuel) && finite(b.fuel) && Math.abs(a.fuel - b.fuel) > 2) out.push(f('save-restore', `fuel ${a.fuel.toFixed(1)} -> ${b.fuel.toFixed(1)} after reload`, 'fuel'));
    if (a.veh && b.mode !== a.mode && !ctx.offline) out.push(f('save-restore', `mode ${a.mode} -> ${b.mode} after reload`, 'mode'));
    if (a.veh && b.veh && a.veh.spec !== b.veh.spec) out.push(f('save-restore', `car ${a.veh.spec} -> ${b.veh.spec} after reload`, 'car'));
    if (a.veh && b.veh && a.veh.spec === b.veh.spec && a.veh.color !== b.veh.color) out.push(f('save-restore', `paint ${a.veh.color} -> ${b.veh.color} after reload`, 'paint'));
  }
  return out;
}

// Growth over repeated, balanced actions (open and close a menu N times,
// switch cars back and forth): a leak when a count keeps rising.
// series: numbers sampled after each round; returns a finding or null.
export function checkLeak(name, series, { slack = 0, rounds = 3 } = {}) {
  if (!Array.isArray(series) || series.length < rounds + 1) return null;
  const tail = series.slice(-rounds - 1);
  let rising = true;
  for (let i = 1; i < tail.length; i++) if (!(tail[i] > tail[i - 1] + slack)) rising = false;
  if (!rising) return null;
  return f('resource-leak', `${name} rises every round: ${series.join(' ')}`, name);
}

// Stuck: the craft barely moved over a window where the plan held the throttle,
// even after the game's own respawn. samples: [{ x, z, throttle }].
export function checkStuck(samples, minMove = 3) {
  if (!samples || samples.length < 2) return null;
  if (!samples.every((s) => s.throttle > 0.5)) return null;
  const a = samples[0], b = samples[samples.length - 1];
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  return d < minMove ? f('stuck', `moved ${d.toFixed(1)} m with the throttle held at ${Math.round(a.x)},${Math.round(a.z)}`, Math.round(a.x / 40) + ',' + Math.round(a.z / 40)) : null;
}

// Many runs find the same defect: keep one record per key, with the
// count, every seed that hit it and the first (shortest) reproduction.
export function deduplicate(failures) {
  const by = new Map();
  for (const x of failures) {
    const k = x.key;
    const cur = by.get(k);
    if (!cur) {
      by.set(k, { ...x, hits: 1, seeds: [x.seed] });
      continue;
    }
    cur.hits++;
    if (!cur.seeds.includes(x.seed)) cur.seeds.push(x.seed);
    const len = (r) => (r.actions ? r.actions.length : Infinity);
    if (len(x) < len(cur)) Object.assign(cur, { seed: x.seed, actions: x.actions, state: x.state, shot: x.shot, detail: x.detail });
  }
  return [...by.values()].sort((a, b) => a.owner - b.owner || b.hits - a.hits);
}
