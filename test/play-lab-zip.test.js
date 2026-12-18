// The Play Lab's strict Save ZIP reader (scripts/play-lab/suites.mjs readZip)
// accepts the game's own archive and rejects a damaged one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reportZip } from '../src/core/reportzip.js';
import { readZip } from '../scripts/play-lab/suites.mjs';

async function bytes(parts) {
  return Buffer.from(await new Blob(parts).arrayBuffer());
}

test('the Lab reads the Save ZIP the game writes, with every CRC intact', async () => {
  const jpg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
  const out = reportZip('report', [{ id: 1, image: 'flag-001.jpg', note: 'x' }], new Map([[1, jpg]]));
  const buf = await bytes([out]);
  const files = readZip(buf);
  assert.ok(files.length >= 3, files.map((f) => f.name).join());
  assert.ok(files.every((f) => f.crcOk));
  const bad = Buffer.from(buf);
  const at = bad.indexOf(Buffer.from([0xff, 0xd8, 1, 2, 3])) + 2;
  bad[at] ^= 0xff;
  assert.ok(readZip(bad).some((f) => !f.crcOk), 'a flipped byte fails its CRC');
});
