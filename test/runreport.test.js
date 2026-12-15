import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlightProbe } from '../src/core/flightprobe.js';
import { reportZip } from '../src/core/reportzip.js';
import { createFlagShots } from '../src/ui/flagshots.js';

test('early flags preserve their own scene and timing after the frame ring wraps', () => {
  const car = { x: 1, z: 2, kind: 'car', speed: 20, spec: { id: 'sedan' } };
  const game = { player: { vehicle: car }, vehicles: [car], camTarget: car, city: { mapId: 'downtown' } };
  const probe = createFlightProbe(game);
  probe.frame(0.15);
  const first = probe.mark();
  first.note = 'tree';
  car.x = 801;
  for (let i = 0; i < 1500; i++) probe.frame(0.02);
  const last = probe.mark();
  assert.equal(first.vehicle.x, 1);
  assert.equal(first.before.worstMs, 150);
  assert.equal(last.before.worstMs, 20);
  assert.equal(last.id, 2);
  assert.equal(probe.summary().marks.length, 0);
  const report = probe.report();
  assert.match(report, /Run flags: 2/);
  assert.match(report, /#1 .*tree/);
  assert.match(report, /#2 .*801/);
  assert.equal(probe.report(), report);
});

test('same-frame taps, image budget and canvas failures preserve numbered evidence', async () => {
  const doc = { createElement: () => ({
    getContext: () => ({ drawImage() {} }),
    toBlob(cb) { cb(new Blob(['abc'])); },
  }) };
  const game = {}, shots = createFlagShots(game, doc, 4);
  const flags = [{ id: 1 }, { id: 2 }];
  for (const flag of flags) shots.request(flag);
  game.captureFlag({ width: 800, height: 400 });
  await shots.ready();
  assert.equal(game.captureFlag, null);
  assert.equal(flags[0].image, 'flag-001.jpg');
  assert.equal(flags[1].image, 'image limit reached');
  const bad = createFlagShots(game, { createElement() { throw Error('canvas'); } });
  const third = { id: 3 };
  bad.request(third);
  game.captureFlag({});
  await bad.ready();
  assert.equal(third.image, 'image unavailable');
  const zip = reportZip('hello', flags, shots.pictures);
  const data = new DataView(await zip.arrayBuffer());
  assert.equal(data.getUint32(0, true), 0x04034b50);
  assert.equal(data.getUint32(14, true), 0x3610a686); // CRC32 of hello
  assert.equal(data.getUint16(data.byteLength - 12, true), 3);
  const index = data.getUint32(data.byteLength - 6, true);
  assert.equal(data.getUint32(index, true), 0x02014b50);
  assert.match(await zip.text(), /flag-001.jpg/);
});

test('a failed asynchronous encoder retries the same scaled frame', async () => {
  const game = {}, flag = { id: 5 };
  let late;
  const shots = createFlagShots(game, { createElement: () => ({
    getContext: () => ({ drawImage() {} }),
    toBlob(cb) { late = cb; cb(null); },
    toDataURL() { return 'data:image/jpeg;base64,YWJj'; },
  }) });
  shots.request(flag);
  game.captureFlag({ width: 915, height: 412 });
  await shots.ready();
  await late(new Blob(['late']));
  assert.equal(flag.image, 'flag-005.jpg');
  assert.deepEqual([...shots.pictures.get(5)], [97, 98, 99]);
});

test('a flag compares impact paint with the current finish and includes nearby parked cars', () => {
  const car = { x: 1, z: 2, kind: 'car' }, handlers = {};
  let paint = 123;
  const body = { material: { color: { getHex: () => paint } } };
  const other = { id: 42, x: 4, z: 2, mesh: { userData: { body } } };
  const carField = { n: 2, x: [2, 200], z: [2, 2], spec: [0, 0], color: [123, 444] };
  const probe = createFlightProbe({ player: { vehicle: car }, vehicles: [car, other],
    events: { on(name, fn) { handlers[name] = fn; } }, parkedCars: { carField, carSpecs: ['sedan'] } });
  handlers.vehicleCrash(other, car);
  paint = 456;
  const flag = probe.mark();
  assert.equal(flag.contact.hit.paint[0], 123);
  assert.equal(flag.contact.now.paint[0], 456);
  assert.deepEqual(flag.parked, [{ x: 2, z: 2, model: 'sedan', color: 123 }]);
});
