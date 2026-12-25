// Sounds a player on a phone has to hear while driving (found with the
// recorded drive, scripts/audio-drive.mjs): a crash must have power a
// phone speaker plays, an idling engine fires, a hit dips the engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAll } from '../scripts/audio-analyze.mjs';
import { phoneBand, rmsDb } from '../src/audio/analyze.js';
import { hitDip, HIT_DIP, IDLE_LOAD, FOOT_WORLD, SHIFT_LOAD } from '../src/systems/audio.js';

const bank = buildAll(22050);

test('the crash thud keeps its level on a phone speaker', () => {
  for (const name of ['thud0', 'thud1', 'thud2']) {
    const b = bank.buffers[name];
    const d = b.getChannelData(0);
    const lost = rmsDb(d) - rmsDb(phoneBand(d, b.sampleRate));
    // (it lost 11 to 13 dB when 85 % of its power sat under 100 Hz)
    assert.ok(lost < 6, `${name} loses ${lost.toFixed(1)} dB through a phone speaker`);
  }
});

test('a hit dips the engine more the harder it is, never to silence', () => {
  assert.ok(hitDip(2) > 0.15 && hitDip(2) < hitDip(8) && hitDip(8) < hitDip(18));
  assert.equal(hitDip(18), HIT_DIP);
  assert.equal(hitDip(200), HIT_DIP);
  assert.ok(HIT_DIP <= 0.65, 'the engine keeps at least a third of its level');
});

test('an idling engine fires lightly; the street comes up on foot', () => {
  assert.ok(IDLE_LOAD > 0.1 && IDLE_LOAD < 0.35, 'idle stays well under a part-throttle load (0.35 and up)');
  assert.ok(FOOT_WORLD > 1 && FOOT_WORLD <= 1.6);
});

test('a gear change eases the engine load, it does not cut it', () => {
  // (cut to nothing, every shift was a 0.16 s hole of 13 to 15 dB on a
  // phone speaker: D, 0.58.86, "choppy sound")
  assert.ok(SHIFT_LOAD >= 0.4 && SHIFT_LOAD < 0.8, 'at least 0.4 of the load stays, and the shift is still heard');
});
