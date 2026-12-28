// Owner, 2026-12-25: "This is an American game and everything needs to be
// imperial." The game keeps meters and m/s inside (CLAUDE.md), but no text a
// player can read may name a metric unit. This reads every quoted text in the
// game's source and fails on one that does. Show distances with core/units.js
// (formatDistance, formatMiles, speedMph), never with a hand-made ' m' or ' km'.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatDistance, formatMiles } from '../src/core/units.js';
import { metersText, contactLine } from '../src/core/phone.js';
import { tailLine, NIA } from '../src/world/sbchaind.js';
import { saveLine } from '../src/ui/cloudsync.js';

const ROOT = fileURLToPath(new URL('../src/', import.meta.url));
// Generated model data and map data hold no text for the player.
const SKIP_DIRS = new Set(['models', 'data']);

// A number with a metric unit after it ("200 m", "1.3 km", "40kg"), or a metric word anywhere.
const NUMBER_UNIT = /\d\s?(?:km\/h|kmh|kph|km|cm|mm|m\/s|m|kg|kW|l)\b(?![\w/'-])/;
const WORD = /\b(?:km\/h|kmh|kph|km|m\/s|kilomet(?:er|re)s?|met(?:er|re)s|metres?|centimet(?:er|re)s?|millimet(?:er|re)s?|metric|kg|kilos?|kilograms?|lit(?:er|re)s?|celsius|centigrade|tonnes?|hectares?)\b|\u00b0C/i;
// A text that is only a unit, glued to a number in code: + ' m', + " km".
const BARE = /^\s?(?:km\/h|kmh|kph|km|m\/s|m|cm|mm|kg|kW)\.?\s?$/;

// Quoted words that are not units: the parking meter prop, ARIA's role="meter", object keys.
const ALLOWED = [
  /^meters?$/, // prop type 'meter', object key 'meters'
  /bike racks, meters/, // parking meters in the district style table
  /^m$/, // a one-letter code, never beside a number (checked below)
];

/** The quoted texts of one line of code: ['text', ...]. Comments are left out. */
export function quotedTexts(line) {
  const out = [];
  let i = 0;
  while (i < line.length) {
    const c = line[i];
    if (c === '/' && line[i + 1] === '/') break;
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1, s = '';
      while (j < line.length && line[j] !== c) { if (line[j] === '\\') j++; s += line[j] || ''; j++; }
      if (j >= line.length && c !== '`') { i++; continue; } // an apostrophe in a comment or a regular expression
      out.push(s);
      i = j + 1;
    } else i++;
  }
  return out;
}

export function metricIn(text) {
  if (ALLOWED.some((rx) => rx.test(text))) return false;
  if (/^\s*<|viewBox|^M[\d\s-]|[{;]\s*$|uniform |varying |gl_/.test(text)) return false; // SVG paths, CSS, shader code
  return NUMBER_UNIT.test(text) || WORD.test(text) || BARE.test(text);
}

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (!SKIP_DIRS.has(name)) files(p, out); } else if (/\.(js|html)$/.test(name) && !name.endsWith('.gen.js')) out.push(p);
  }
  return out;
}

test('the checker itself: finds metric text, passes American text', () => {
  for (const bad of ['It got 200 m ahead', ' km', ' m', '1.3 km', 'Top speed 120 km/h', '80 km driven', 'two kilometers north', 'Weight 1,400 kg', '12 liters'])
    assert.equal(metricIn(bad), true, bad);
  for (const ok of ['It got 650 ft ahead', ' mph', ' mi', '0.8 mi', '3 min', '12 medals', 'meter', 'AM', ' ft', 'Tail, 160 ft. Good'])
    assert.equal(metricIn(ok), false, ok);
  assert.deepEqual(quotedTexts("toast('GPS: ' + d + ' m'); // 5 m 'x'"), ['GPS: ', ' m']);
});

test('no text in the game names a metric unit', () => {
  const found = [];
  for (const f of files(ROOT)) {
    const lines = readFileSync(f, 'utf8').split('\n');
    let block = false;
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n], t = line.trim();
      if (block) { if (t.includes('*/')) block = false; continue; }
      if (t.startsWith('/*')) { if (!t.includes('*/')) block = true; continue; }
      if (t.startsWith('//') || t.startsWith('*')) continue;
      // (A packed data string, thousands of characters without a space, is no text.)
      for (const s of quotedTexts(line)) if (!(s.length > 2000 && !s.includes(' ')) && metricIn(s)) found.push(relative(ROOT, f) + ':' + (n + 1) + ' ' + JSON.stringify(s.slice(0, 80)));
    }
  }
  assert.deepEqual(found, [], 'metric units in player text (use core/units.js):\n' + found.join('\n'));
});

test('the texts that used to be metric read in feet and miles', () => {
  assert.equal(formatDistance(120), '394 ft');
  assert.equal(formatDistance(1300), '0.8 mi');
  assert.equal(formatMiles(16093.44), '10.0 mi');
  assert.equal(metersText(900), '0.6 mi');
  assert.equal(contactLine({ title: 'Room Service', meters: 900 }), 'Next: Room Service \u00b7 0.6 mi');
  assert.equal(tailLine(25, 0), 'Tail, 80 ft. Good');
  assert.equal(tailLine(70, 0), 'Tail, 230 ft. Good');
  assert.equal(NIA.d2, 'Stay 80 to 230 ft back.');
  assert.match(saveLine({ points: 0, score: 0, cars: 0, medals: 0, miles: 1 }), /1 mile driven$/);
});
