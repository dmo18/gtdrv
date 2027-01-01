// Earning model (docs/ECONOMY.md). Combines the measured driving rates
// (scripts/earn-rate.mjs JSON files, one per seed) with the pay of the
// activities computed from the game's own tables and functions (the South
// Beach jobs from world/sbjobs.js and core/jobs.js jobPay, the fare streak
// from core/sidejobs.js farePay, encounters from core/encounters.js PAY,
// discoveries from world/*.js bonuses), and plays many 15 minute sessions
// per player type with a seeded createRng stream. Deterministic: the same
// inputs give the same report.
//
//   node scripts/earn-model.mjs [--rates a.json,b.json] [--sessions 400] [--json out.json] [--md out.md]
import { readFileSync, writeFileSync } from 'node:fs';
import { createRng } from '../src/core/rng.js';
import { jobPay } from '../src/core/jobs.js';
import { farePay, fareLimit, FARE_MIN_M, FARE_MAX_M } from '../src/core/sidejobs.js';
import { PAY as ENC_PAY } from '../src/core/encounters.js';
import { GARAGE_BONUS } from '../src/world/garages.js';
import { SECRET_BONUS, FINALE_BONUS } from '../src/world/secrets.js';
import { SPOT_BONUS } from '../src/world/hiddenspots.js';
import { buildJobs } from '../src/world/sbjobs.js';
import { buildWorld } from './collision-sweep.mjs';
import { PRICES, MEASURED, STARTER_CARS } from '../src/core/wallet.js';
import { FULL_RANGE_M, refillPrice, defaultFuel } from '../src/core/fuel.js';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SESSIONS = +arg('--sessions', 400);
const SESSION_S = 15 * 60;

// ---- measured driving (median over the seeds) ----
const files = String(arg('--rates', '')).split(',').filter(Boolean);
const drives = { cruise: [], spirited: [] };
for (const f of files) for (const s of JSON.parse(readFileSync(f, 'utf8')).styles) if (drives[s.style]) drives[s.style].push(s);
const median = (a) => { const b = a.slice().sort((x, y) => x - y); const n = b.length; return n ? (n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2) : NaN; };
// Points for a map square seen for the first time ("Explored", systems/adventures.js) are paid once per
// square and run out; a ten minute drive over new streets is full of them. They are not a rate, so the
// per minute figure leaves them out (2027-01-01: they had tripled the casual player's measured rate).
const rate = (s) => Math.max(0, Math.round(((s.banked || 0) - ((s.by && s.by.Explored) || 0)) / ((s.simS || 600) / 60)));
for (const k of Object.keys(drives)) for (const s of drives[k]) s.pointsPerMin = rate(s);
const drive = {};
for (const k of Object.keys(drives)) {
  const a = drives[k];
  drive[k] = a.length
    ? { pointsPerMin: median(a.map((s) => s.pointsPerMin)), metersPerMin: median(a.map((s) => s.m / (s.simS / 60))), min: Math.min(...a.map((s) => s.pointsPerMin)), max: Math.max(...a.map((s) => s.pointsPerMin)), runs: a.length }
    : { pointsPerMin: MEASURED[k], metersPerMin: MEASURED[k + 'MetersPerMin'], min: NaN, max: NaN, runs: 0 };
}

// ---- activities from the game's tables ----
const W = buildWorld('south-beach');
const jobs = buildJobs(W.city).filter((d) => d && d.limit > 0);
const R = createRng(20261216);
const rng = R.next;
const between = (a, b) => a + (b - a) * rng();

// One job: travel to its start (driving), then the job. skill 0 (casual) to 1 (good).
function playJob(skill) {
  const def = jobs[Math.floor(rng() * jobs.length)];
  const travel = between(40, 110);
  const fail = rng() < 0.25 - 0.15 * skill;
  if (fail) return { s: travel + def.limit * 0.6, pts: 0 };
  const t = between(def.par, def.par + (def.limit - def.par) * (1 - 0.6 * skill));
  const hits = Math.floor(rng() * (3 - 2 * skill));
  return { s: travel + t, pts: jobPay(def, t, hits) };
}
// A fare streak: 3 to 6 fares, each well inside its clock.
function playFares(skill) {
  const n = 3 + Math.floor(rng() * 4);
  let s = between(20, 60), pts = 0;
  const out = { base: 0, tip: 0, total: 0 };
  for (let k = 0; k < n; k++) {
    const m = between(FARE_MIN_M, FARE_MAX_M);
    s += fareLimit(m) * between(0.75 - 0.15 * skill, 0.95 - 0.15 * skill);
    pts += farePay(m, between(0.3, 0.5 + 0.4 * skill), k, out).total;
  }
  return { s, pts };
}
// An encounter offer (one every GAP_MIN to GAP_MAX s of free roam): taken or not, won or not.
function playEncounter(skill) {
  const kinds = Object.keys(ENC_PAY);
  const k = kinds[Math.floor(rng() * kinds.length)];
  const won = rng() < 0.45 + 0.35 * skill;
  return { s: between(30, 60), pts: won ? ENC_PAY[k] : 0 };
}

// Player types: share of time in each, and how well they play.
const TYPES = {
  casual: { label: 'Casual: just drives, obeys the lanes', skill: 0, mix: { cruise: 1 } },
  relaxed: { label: 'Relaxed: drives, takes some encounters', skill: 0.2, mix: { cruise: 0.7, encounter: 0.3 } },
  typical: { label: 'Typical: drives hard, jobs, fares, encounters', skill: 0.5, mix: { spirited: 0.45, job: 0.3, fares: 0.1, encounter: 0.15 } },
  grinder: { label: 'Grinder: back to back jobs and fares', skill: 0.8, mix: { job: 0.6, fares: 0.4 } },
};
const PLAY = { job: playJob, fares: playFares, encounter: playEncounter };

function session(type) {
  const T = TYPES[type];
  let pts = 0, meters = 0;
  for (const [what, share] of Object.entries(T.mix)) {
    let left = SESSION_S * share;
    if (drive[what]) {
      pts += drive[what].pointsPerMin * left / 60;
      meters += drive[what].metersPerMin * left / 60;
      continue;
    }
    while (left > 0) {
      const r = PLAY[what](T.skill);
      const f = Math.min(1, left / r.s); // a part played at the end of the session pays its share
      pts += r.pts * f;
      meters += drive.cruise.metersPerMin * Math.min(left, r.s) / 60 * 0.9;
      left -= r.s;
    }
  }
  return { pts, meters };
}

const types = {};
for (const type of Object.keys(TYPES)) {
  const per = [];
  let m = 0;
  for (let i = 0; i < SESSIONS; i++) { const s = session(type); per.push(s.pts / 15); m += s.meters; }
  per.sort((a, b) => a - b);
  const metersPerMin = m / SESSIONS / 15;
  const ppm = Math.round(median(per));
  types[type] = {
    label: TYPES[type].label,
    pointsPerMin: ppm,
    p10: Math.round(per[Math.floor(per.length * 0.1)]),
    p90: Math.round(per[Math.floor(per.length * 0.9)]),
    tankMinutes: +(FULL_RANGE_M / metersPerMin).toFixed(1),
  };
  types[type].earnedPerTank = Math.round(ppm * types[type].tankMinutes);
}

// One-off discoveries: what South Beach's content pays once (counts as given or the campaign targets).
const counts = { garages: +arg('--garages', 3), secrets: +arg('--secrets', 6), spots: +arg('--spots', 3) };
const oneOff = counts.garages * GARAGE_BONUS + counts.secrets * SECRET_BONUS + (counts.secrets >= 6 ? FINALE_BONUS : 0) + counts.spots * SPOT_BONUS;

// ---- what things cost in minutes of play ----
const fullRefill = refillPrice({ ...defaultFuel(), level: 0 });
const priceMin = (p, t) => +(p / types[t].pointsPerMin).toFixed(1);
const items = Object.entries(PRICES).map(([key, price]) => ({ key, price, casualMin: priceMin(price, 'casual'), typicalMin: priceMin(price, 'typical') }));
const report = {
  drive, jobs: jobs.map((d) => ({ id: d.id, par: d.par, limit: d.limit, payAtPar: jobPay(d, d.par), payAtLimit: jobPay(d, d.limit) })),
  types, oneOff: { counts, points: oneOff },
  fuel: { fullRange: FULL_RANGE_M, fullRefill, shareOfCasualTank: +(fullRefill / types.casual.earnedPerTank).toFixed(2), shareOfTypicalTank: +(fullRefill / types.typical.earnedPerTank).toFixed(2) },
  starters: STARTER_CARS,
  items,
};

const out = arg('--json', '');
if (out) writeFileSync(out, JSON.stringify(report, null, 2) + '\n');
const md = arg('--md', '');
if (md) {
  const L = [];
  L.push('| Player type | Points a minute (median) | 10th to 90th percentile | Tank lasts (min) |', '|---|---|---|---|');
  for (const t of Object.values(types)) L.push(`| ${t.label} | ${t.pointsPerMin} | ${t.p10} to ${t.p90} | ${t.tankMinutes} |`);
  L.push('', `Driving measured in the real game: cruise ${drive.cruise.pointsPerMin} (${drive.cruise.min} to ${drive.cruise.max}), spirited ${drive.spirited.pointsPerMin} (${drive.spirited.min} to ${drive.spirited.max}) points a minute over ${drive.cruise.runs} runs.`);
  L.push(`A full refill costs ${fullRefill} points: ${Math.round(report.fuel.shareOfCasualTank * 100)}% of what a casual player earns on that tank, ${Math.round(report.fuel.shareOfTypicalTank * 100)}% for a typical one.`);
  L.push(`One-off discoveries (${counts.garages} garages, ${counts.secrets} secrets, ${counts.spots} hidden spots): ${oneOff} points.`);
  L.push('', '| Item | Price | Minutes, casual | Minutes, typical |', '|---|---|---|---|');
  for (const it of items) L.push(`| ${it.key} | ${it.price} | ${it.casualMin} | ${it.typicalMin} |`);
  writeFileSync(md, L.join('\n') + '\n');
}
console.log(JSON.stringify({ drive, types, fuel: report.fuel, oneOff: report.oneOff }, null, 2));
