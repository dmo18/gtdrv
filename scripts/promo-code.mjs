// Make a row for the promo code table (src/core/promo.js PROMO_CODES).
// The table holds only the SHA-256 of a code, so the word itself never has
// to be written in this (public) repository. Keep the word out of commits.
//
//   node scripts/promo-code.mjs WORD "Shown name" points=2500 fuel ammo own=car-compact until=2027-01-31
//   node scripts/promo-code.mjs --dev WORD     the id of a developer code (DEV_CODES)
//   node scripts/promo-code.mjs --new-dev      a fresh random developer code and its id
import { randomBytes } from 'node:crypto';
import { codeId, normalizeCode, tableProblems, RESERVED_PREFIXES, CODE_MIN } from '../src/core/promo.js';

const args = process.argv.slice(2);
const fail = (msg) => { console.error(msg); process.exit(1); };
const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

if (args[0] === '--new-dev') {
  const b = randomBytes(16);
  let s = '';
  for (let i = 0; i < 16; i++) s += ABC[b[i] & 31] + (i % 4 === 3 && i < 15 ? '-' : '');
  console.log('code (give it only to the owner, never commit it): ' + s);
  console.log("DEV_CODES row: '" + codeId(s) + "',");
} else if (args[0] === '--dev') {
  if (!normalizeCode(args[1] || '')) fail('A developer code needs at least ' + CODE_MIN + ' letters or digits.');
  console.log("DEV_CODES row: '" + codeId(args[1]) + "',");
} else {
  const [word, name, ...rest] = args;
  if (!word || !name) fail('Usage: node scripts/promo-code.mjs WORD "Shown name" points=2500 fuel ammo own=car-compact until=2027-01-31');
  if (!normalizeCode(word)) fail('The code needs ' + CODE_MIN + ' or more letters or digits.');
  if (RESERVED_PREFIXES.some((p) => word.toUpperCase().startsWith(p))) fail('Codes that start with ' + RESERVED_PREFIXES.join(' or ') + ' belong to car looks and places.');
  const row = { id: codeId(word), name, until: '', rewards: [] };
  for (const a of rest) {
    const [k, v] = a.split('=');
    if (k === 'points') row.rewards.push(['points', Number(v)]);
    else if (k === 'own') row.rewards.push(['own', v]);
    else if (k === 'fuel' || k === 'ammo') row.rewards.push([k]);
    else if (k === 'until') row.until = v;
    else fail('Unknown part: ' + a);
  }
  const bad = tableProblems([row], []);
  if (bad.length) fail(bad.join('\n'));
  const q = (s) => "'" + String(s).replace(/'/g, "\\'") + "'";
  console.log('  { id: ' + q(row.id) + ', name: ' + q(row.name) + ', until: ' + q(row.until) + ', rewards: [' + row.rewards.map((r) => '[' + r.map((x) => (typeof x === 'number' ? x : q(x))).join(', ') + ']').join(', ') + '] },');
}
