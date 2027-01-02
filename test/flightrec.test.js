// The flight recorder (core/flightrec.js) and its probe (core/flightprobe.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlightRecorder, summarize, formatReport, tagNames, TAG, LONG_MS, FLOAT_FIELDS } from '../src/core/flightrec.js';
import { createFlightProbe } from '../src/core/flightprobe.js';
import { createEvents } from '../src/core/events.js';

// Drives straight east at `speed` for `frames` frames of `ms` each.
function drive(rec, frames, ms = 1000 / 60, speed = 15, edit = null) {
  let x = rec.count ? rec.x[(rec.head - 1 + rec.capacity) % rec.capacity] : 0;
  for (let i = 0; i < frames; i++) {
    const f = rec.next;
    f.ms = ms; f.moved = ms / 1000; f.steps = 1; f.heading = 0; f.speed = speed;
    x += speed * ms / 1000;
    f.x = x; f.z = 0; f.cx = x - 7; f.cz = 0; f.calls = 100; f.tris = 150000; f.programs = 59; f.car = 40; f.ped = 30;
    if (edit) edit(f, i);
    x = f.x;
    rec.commit();
  }
}

test('flight recorder: fixed typed arrays, the ring wraps and keeps the newest frames', () => {
  const rec = createFlightRecorder({ seconds: 20, capacity: 100 });
  const arrays = FLOAT_FIELDS.map((k) => rec[k]);
  for (const a of arrays) assert.ok(a instanceof Float32Array && a.length === 100);
  drive(rec, 250);
  assert.equal(rec.count, 100);
  assert.equal(rec.head, 50);
  FLOAT_FIELDS.forEach((k, i) => assert.equal(rec[k], arrays[i], k + ' was not replaced'));
  assert.equal(rec.total.frames, 250);
  const s = summarize(rec);
  assert.equal(s.frames, 100);
  assert.ok(Math.abs(s.seconds - 100 / 60) < 0.01);
  assert.equal(s.jumps.length, 0, 'a steady drive has no jumps');
});

test('flight recorder: the report window is the last 20 seconds', () => {
  const rec = createFlightRecorder(); // 2400 frames
  drive(rec, 2400, 1000 / 60);
  const s = summarize(rec);
  assert.ok(s.seconds <= 20 && s.seconds > 19.9, String(s.seconds));
  assert.equal(s.frames, 1200);
  // At 120 Hz the whole buffer is 20 s.
  const r2 = createFlightRecorder();
  drive(r2, 3000, 1000 / 120);
  assert.equal(summarize(r2).frames, 2400);
});

test('flight recorder: long frames are tagged and the worst ten come out longest first', () => {
  const rec = createFlightRecorder();
  drive(rec, 600, 1000 / 60, 15, (f, i) => { if (i % 50 === 7) { f.ms = 40 + i / 10; f.moved = 1 / 60; } });
  const s = summarize(rec);
  assert.equal(s.worst.length, 10);
  for (let i = 1; i < 10; i++) assert.ok(s.worst[i - 1].ms >= s.worst[i].ms);
  assert.ok(s.worst[0].ms > LONG_MS && (s.worst[0].tags & TAG.long));
  assert.equal(s.slow, 12);
  assert.equal(s.long, rec.total.long);
  assert.ok(s.worstMs >= s.p95Ms && s.p95Ms >= s.medianMs);
});

test('flight recorder: a car drawn ahead and back again is reported as jumps, a crash is not', () => {
  const rec = createFlightRecorder();
  drive(rec, 300, 1000 / 60, 15, (f, i) => {
    if (i === 100) f.x += 1.5; // 5 ft ahead
    if (i === 101) f.x -= 1.5 + 2 * 0.25; // and back behind where it was
  });
  let s = summarize(rec);
  const kinds = s.jumps.map((j) => j.kind);
  assert.ok(kinds.includes('ahead') && kinds.includes('back'), kinds.join());
  assert.ok(Math.abs(s.jumps.find((j) => j.kind === 'ahead').m - 1.5) < 0.05);
  assert.ok(Math.abs(s.jumps.find((j) => j.kind === 'back').m - 1.75) < 0.05);
  // The same step right after a collision is the crash, not a glitch.
  const r2 = createFlightRecorder();
  drive(r2, 300, 1000 / 60, 15, (f, i) => {
    if (i === 100) { r2.tag(TAG.collision); f.x -= 1; }
    if (i === 105) f.x += 1;
  });
  s = summarize(r2);
  assert.equal(s.jumps.length, 0);
  assert.equal(s.events.length, 1);
  assert.equal(tagNames(s.events[0].tags), 'collision');
});

test('flight recorder: the camera closing on the car on a straight is a camera jump', () => {
  const rec = createFlightRecorder();
  drive(rec, 200, 1000 / 60, 15, (f, i) => { if (i === 120) f.cx += 1; });
  const s = summarize(rec);
  assert.ok(s.jumps.length >= 1 && s.jumps.every((j) => j.kind === 'camera'));
});

test('flight recorder: a mark carries the worst frame and jump of the 2 s before it', () => {
  const rec = createFlightRecorder();
  drive(rec, 400, 1000 / 60, 15, (f, i) => {
    if (i === 300) { f.ms = 80; f.moved = 2 / 60; f.x += 15 / 60; }
    if (i === 330) rec.tag(TAG.mark);
  });
  const s = summarize(rec);
  assert.equal(s.marks.length, 1);
  assert.ok(Math.abs(s.marks[0].worstMs - 80) < 0.01);
  assert.equal(rec.total.marks, 1);
  assert.ok(Math.abs(s.marks[0].ago - 69 / 60) < 0.05);
});

test('flight recorder: the report is short plain text in US units with no long dashes', () => {
  const rec = createFlightRecorder();
  drive(rec, 900, 1000 / 60, 13.4, (f, i) => { if (i === 500) { f.ms = 70; f.moved = 1 / 60; rec.tag(TAG.tile); } });
  const text = formatReport(rec, { version: '0.17.1', map: 'south-beach', width: 915, height: 412, dpr: 3.5, tier: 'Normal', ratio: 2.25, shed: 0, mode: 'car', settings: { steering: 'wheel', quality: 1, nested: { a: 1 } }, ua: 'test' });
  assert.match(text, /^PALMJACKED FEEDBACK v0\.17\.1 south-beach\n/);
  assert.match(text, /screen 915x412 at 3\.5x, tier Normal drawn at 2\.25x/);
  assert.match(text, /last 15\.\d s: 900 frames, 60 fps/);
  assert.match(text, /speed avg 30 max 30 mph/);
  assert.match(text, / -6\.\d 70 1 0 30 \d+ 0 tile,long/);
  assert.match(text, /0 with steps over 12 ms/);
  assert.match(text, /settings: quality=1 steering=wheel/);
  assert.doesNotMatch(text, /nested/);
  assert.doesNotMatch(text, /[–—]/);
  assert.ok(text.length < 2500, 'report is ' + text.length + ' characters');
  assert.match(formatReport(createFlightRecorder(), {}), /no frames recorded yet/);
});

test('flight recorder: a frame made late by its own steps is counted apart', () => {
  const rec = createFlightRecorder();
  drive(rec, 300, 1000 / 60, 15, (f, i) => { f.work = i === 200 ? 41 : 2; if (i === 200) { f.ms = 50.1; f.moved = 3 / 60; f.x += 15 * 2 / 60; } });
  const s = summarize(rec);
  assert.equal(s.busy, 1);
  assert.ok(Math.abs(s.worst[0].work - 41) < 0.01);
  assert.match(formatReport(rec, {}), / -1\.\d 50 1 41 34 /);
});

test('flight probe: samples play only, counts steps, tags events, never throws on a bare game', () => {
  const events = createEvents();
  const car = { kind: 'car', x: 0, z: 0 };
  const game = {
    events, paused: false, quality: 1, vehicles: [car, { kind: 'car', x: 30, z: 40 }],
    player: { vehicle: car, x: 0, z: 0, heading: 0, mode: 'car' },
    camTarget: { x: 0, z: 0, heading: 0, speed: 10, dt: 1 / 60 },
    camera: { position: { x: -7, y: 3, z: 0 } },
    peds: { slots: [{ ped: { active: true, x: 0, z: 12 } }, { ped: { active: false, x: 0, z: 1 } }] },
    progress: { settings: { steering: 'wheel' } },
    errors: { list: [{ where: 'x.render', message: 'boom', n: 3 }] },
  };
  const probe = createFlightProbe(game);
  const frame = () => { game.camTarget.x += 10 / 60; probe.step(); probe.frame(1 / 60); };
  for (let i = 0; i < 60; i++) frame();
  assert.equal(probe.rec.count, 60);
  assert.equal(probe.rec.steps[10], 1);
  assert.ok(Math.abs(probe.rec.car[10] - 50) < 2.1);
  assert.ok(Math.abs(probe.rec.ped[10] - 12) < 0.3);
  game.paused = true;
  for (let i = 0; i < 30; i++) frame();
  assert.equal(probe.rec.count, 60, 'nothing is recorded while paused');
  game.paused = false;
  events.emit('vehicleImpact', car, 3);
  events.emit('vehicleImpact', game.vehicles[1], 3); // somebody else's crash
  probe.mark();
  frame();
  const tags = probe.rec.tags[60];
  assert.equal(tagNames(tags), 'collision,mark,resume');
  game.camTarget.x += 500; // a teleport
  frame();
  assert.ok(probe.rec.tags[61] & TAG.respawn);
  const text = probe.report({ version: '0.17.1', width: 780, height: 360, dpr: 1, ua: 'node' });
  assert.match(text, /PALMJACKED FEEDBACK v0\.17\.1/);
  assert.match(text, /errors: x\.render: boom \(x3\)/);
  assert.match(text, /marks \(s ago/);
  // A game with almost nothing on it still records.
  const bare = createFlightProbe({ player: { x: 1, z: 2, heading: 0 } });
  bare.step();
  bare.frame(1 / 60);
  assert.equal(bare.rec.count, 1);
  assert.match(bare.report(), /PALMJACKED FEEDBACK/);
});

test('flight probe: the report names the slowest system call', () => {
  let clock = 0;
  const slowOne = { name: 'peds', fixedUpdate() { clock += this.cost; }, cost: 2 };
  const quick = { name: 'traffic', always() { clock += 1; } };
  const game = { systems: [slowOne, quick], player: { x: 0, z: 0, heading: 0 }, quality: 1, vehicles: [] };
  const probe = createFlightProbe(game, { now: () => clock, sampleEvery: 1 });
  for (let i = 0; i < 600; i++) {
    probe.frame(1 / 60); // wraps on the first frame
    slowOne.cost = i === 100 ? 1660.6 : 2;
    slowOne.fixedUpdate(1 / 60);
    quick.always(1 / 60);
    probe.step();
  }
  const q = probe.slowest();
  assert.equal(q.allName, 'peds');
  assert.ok(Math.abs(q.allMs - 1660.6) < 1e-6);
  assert.match(probe.report({ version: 't' }), /slowest part \(one call\): peds 1660\.6 ms in the last 20 s; since start peds 1660\.6 ms at 2 s played/);
  // Past the window the old spike leaves the "last 20 s" figure and stays in "since start".
  for (let i = 0; i < 1500; i++) { probe.frame(1 / 60); slowOne.fixedUpdate(1 / 60); quick.always(1 / 60); }
  assert.ok(probe.slowest().ms <= 2);
  assert.match(probe.report({ version: 't' }), /since start peds 1660\.6 ms/);
});

test('flight recorder: the longest frames since the start are kept with their slowest part', () => {
  const rec = createFlightRecorder({ seconds: 20, capacity: 100 });
  // Ten long frames spread over 2000 frames (most leave the 100-frame ring).
  drive(rec, 2000, 1000 / 60, 20, (f, i) => {
    f.sys = 'peds';
    f.sysMs = 1;
    if (i % 200 === 50) { f.ms = 110 + i / 20; f.sys = 'police'; f.sysMs = 80 + i / 100; f.steps = 3; f.work = 90; }
  });
  const top = rec.top;
  assert.equal(top.n, 6);
  const kept = Array.from(top.ms.slice(0, top.n)).sort((a, b) => b - a).map((v) => Math.round(v));
  // The six longest of 110 + i / 20 for i = 50, 250, ..., 1850.
  assert.deepEqual(kept, [203, 193, 183, 173, 163, 153]);
  for (let k = 0; k < top.n; k++) assert.equal(top.sys[k], 'police');
  const text = formatReport(rec, { version: 't' });
  assert.match(text, /longest frames since start \(s played, ms, steps, step ms, mph, map x z, tags, slowest part\):\n 32\.1 203 3 90 45 \d+ 0 long police 99\n/);
  assert.equal(text.split('\n').filter((l) => / police \d+$/.test(l)).length, 6);
  // Recording allocates nothing new: the same arrays after more frames.
  const ms = top.ms;
  drive(rec, 50);
  assert.equal(rec.top.ms, ms);
  rec.reset();
  assert.equal(rec.top.n, 0);
  assert.doesNotMatch(formatReport(rec, { version: 't' }), /longest frames/);
});

test('flight probe: a slow call behind the title says so, and a frame carries its slowest part', () => {
  let clock = 0;
  const slowOne = { name: 'police', fixedUpdate() { clock += this.cost; }, cost: 1, render() { clock += this.draw; }, draw: 0 };
  const title = { active: true };
  const game = { systems: [slowOne], player: { x: 0, z: 0, heading: 0 }, quality: 1, vehicles: [], titleCam: title };
  const probe = createFlightProbe(game, { now: () => clock, sampleEvery: 1 });
  probe.frame(1 / 60); // wraps
  slowOne.cost = 92;
  slowOne.fixedUpdate(1 / 60);
  slowOne.cost = 1;
  probe.frame(1 / 60);
  title.active = false;
  for (let i = 0; i < 30; i++) {
    // (The calls between two recorded frames go with the later one: the
    // frame interval it measures is theirs.)
    slowOne.draw = i === 21 ? 40 : 0.5;
    slowOne.fixedUpdate(1 / 60);
    slowOne.render(1, 1 / 60);
    probe.frame(i === 21 ? 0.12 : 1 / 60);
  }
  const text = probe.report({ version: 't' });
  assert.match(text, /since start police 92\.0 ms behind the title/);
  assert.match(text, /longest frames since start[^\n]*\n \d+\.\d 120 \d+ \d+ 0 0 0 long police draw 40\n/);
  // Where a played frame goes (the 92 ms behind the title is not counted):
  // police steps 1 ms a frame, its drawing (29 x 0.5 + 40) / 30.
  assert.match(text, /\naverage frame since start: [\d.]+ ms, own work [\d.]+ ms; largest parts \(ms a frame\): police draw 1\.8, police 1\.0\n/);
});

test('flight recorder: the report has a load line when the page knows its times', () => {
  const rec = createFlightRecorder({ seconds: 20, capacity: 100 });
  drive(rec, 30);
  const text = formatReport(rec, { version: 't', load: { titleMs: 8283, shadersMs: 9120, playMs: 412.4, programs: 46 } });
  assert.match(text, /\nload: title ready at 8\.3 s, every shader ready at 9\.1 s, Play took 412 ms, 46 programs(\n|$)/);
  assert.doesNotMatch(formatReport(rec, { version: 't', load: { titleMs: 0 } }), /load:/);
  assert.match(formatReport(rec, { version: 't', load: { titleMs: 5000, shadersMs: 0, playMs: -1, programs: 0 } }), /\nload: title ready at 5\.0 s(\n|$)/);
});

test('flight recorder: each of the worst frames names its slowest part (0.54.2), the craft steps too', () => {
  const rec = createFlightRecorder({ seconds: 20, capacity: 200 });
  drive(rec, 120, 1000 / 60, 20, (f, i) => {
    f.sys = 'peds';
    f.sysMs = 1;
    if (i === 60) { f.ms = 92; f.steps = 3; f.work = 105; f.sys = 'craft steps'; f.sysMs = 88; }
  });
  const text = formatReport(rec, { version: 't' });
  assert.match(text, /worst frames \(s ago, ms, steps, step ms, mph, map x z, tags, slowest part\):\n -\d+\.\d 92 3 105 \d+ -?\d+ -?\d+ long craft steps 88\n/);
  assert.deepEqual(rec.names, ['', 'peds', 'craft steps']);
});

test('flight probe: by default the system timers run on one drawn frame in SAMPLE_EVERY', async () => {
  const { SAMPLE_EVERY } = await import('../src/core/flightprobe.js');
  let clock = 0, reads = 0;
  const sys = { name: 'peds', fixedUpdate() { clock += 2; } };
  const game = { systems: [sys], player: { x: 0, z: 0, heading: 0 }, quality: 1, vehicles: [] };
  const probe = createFlightProbe(game, { now: () => (reads++, clock) });
  const N = 400;
  for (let i = 0; i < N; i++) { probe.frame(1 / 60); sys.fixedUpdate(1 / 60); }
  // Two clock reads a timed call, on about one frame in SAMPLE_EVERY.
  assert.ok(reads <= (2 * N) / SAMPLE_EVERY + 4, String(reads));
  assert.ok(reads >= (2 * N) / SAMPLE_EVERY - 4, String(reads));
  // The parts average is still per frame: peds takes 2 ms on every frame.
  const m = probe.report({ version: 't' }).match(/peds (\d+(\.\d+)?)/);
  assert.ok(m && Math.abs(Number(m[1]) - 2) < 0.05, probe.report({ version: 't' }).split('\n').filter((l) => /peds/.test(l)).join(' | '));
});

test('the report names the audio output buffer and its underruns (D: "sounds lock up and chop")', () => {
  const rec = createFlightRecorder();
  drive(rec, 60, 1000 / 60, 10);
  const audio = { hint: 0.05, rate: 48000, state: 'running', baseMs: 20, outMs: 61, underruns: 3, underrunMs: 42, parked: 9, woken: 2 };
  const text = formatReport(rec, { audio });
  assert.match(text, /audio: running, 48000 Hz, asked 50 ms, base 20 ms, output 61 ms, underruns 3 \(42 ms\), loops parked 9, woken 2/);
  assert.match(formatReport(rec, { audio: { ...audio, hint: 'balanced', underruns: -1 } }), /asked balanced, .*underruns not counted/);
  assert.doesNotMatch(formatReport(rec, {}), /audio:/);
});

test('flight probe: parts no system owns, and how much of a frame is in no part', () => {
  let clock = 0;
  const sys = { name: 'traffic', fixedUpdate() { clock += 1; } };
  const game = { systems: [sys], player: { x: 0, z: 0, heading: 0 }, quality: 1, vehicles: [] };
  const probe = createFlightProbe(game, { now: () => clock, sampleEvery: 1 });
  probe.frame(1 / 60); // wraps
  assert.equal(probe.sampling, true);
  const cam = probe.part('camera'), tiles = probe.part('street tiles');
  for (let i = 0; i < 20; i++) {
    // Steps: the system's 1 ms inside 3 ms of stepping.
    const s0 = clock;
    sys.fixedUpdate(1 / 60);
    clock += 2;
    probe.whole(0, clock - s0);
    // Drawing: 2 ms of camera, 0.5 ms of tiles, 4 ms nobody times.
    const d0 = clock;
    let t = clock;
    clock += 2;
    t = probe.lap(cam, t);
    clock += 0.5;
    t = probe.lap(tiles, t);
    assert.equal(t, clock);
    clock += 4;
    probe.whole(1, clock - d0);
    probe.frame(1 / 60);
  }
  const text = probe.report({ version: 't' });
  // (21 played frames: the wrapping one did no work, so each is 20 / 21.)
  assert.match(text, /largest parts \(ms a frame\): camera 1\.9, traffic 1\.0, street tiles 0\.5\n/);
  assert.match(text, /\nof a frame: steps 2\.9 ms, drawing 6\.2 ms, all named parts 3\.3 ms, in no part 5\.7 ms\n/);
});

// Owner reports 0.58.108: on the phone our own code took 13 to 16 ms of a
// frame on Low, the same as a lab browser with its JavaScript compiler off
// (five times the normal). The report now says how fast the browser runs code.
test('the report carries the processor line, and the speed test marks a browser that only interprets', async () => {
  const { speedTestMs, SLOW_CODE_MS } = await import('../src/ui/feedback.js');
  let t = 0;
  assert.equal(speedTestMs(() => (t += 3)), 3, 'best of five, on the clock it is given');
  assert.ok(speedTestMs() < SLOW_CODE_MS, 'a compiling runtime is well under the mark');
  // The WebAssembly twin: the same sum to the last bit, and timed the same way.
  const { wasmSpeedTestMs } = await import('../src/ui/feedback.js');
  let u = 0;
  assert.equal(wasmSpeedTestMs(() => (u += 2)), 2, 'best of five, on the clock it is given');
  const w = wasmSpeedTestMs();
  assert.ok(w >= 0 && w < SLOW_CODE_MS, `compiled here (${w})`);
  const rec = createFlightRecorder();
  drive(rec, 120, 1000 / 60, 13.4);
  const text = formatReport(rec, { ua: 'test', cpu: 'speed test 14.8 ms, 8 cores, SLOW CODE' });
  assert.match(text, /\nbrowser: test\nprocessor: speed test 14\.8 ms, 8 cores, SLOW CODE$/);
  assert.doesNotMatch(formatReport(rec, { ua: 'test' }), /processor/);
});

test('the report says which picture rate the game chose', () => {
  const rec = createFlightRecorder();
  drive(rec, 120, 25, 16);
  assert.match(formatReport(rec, { tier: 'High', ratio: 2.25, fps: 40, mode: 'car' }), /tier High drawn at 2\.25x, paced at 40 a second, in car/);
  assert.doesNotMatch(formatReport(rec, { tier: 'High', ratio: 2.25, fps: 0 }), /paced/);
});

// Coordinator 2026-12-30: the lab draws a street picture in about 6 ms of
// uncompiled JavaScript where the owner's phones report 14 to 21 ms of
// drawing, so the report must say where the phone's draw goes, and call
// what the browser cannot time unknown instead of guessing.
test('flight probe: the final draw split, and GPU time only where the browser can time it', () => {
  let clock = 0;
  const game = { systems: [], player: { x: 0, z: 0, heading: 0 }, quality: 1, vehicles: [] };
  const run = (gpu) => {
    const probe = createFlightProbe(game, { now: () => clock, sampleEvery: 1 });
    probe.frame(1 / 60);
    for (let i = 0; i < 10; i++) {
      probe.drawSplit(1.5, 6, 0.5);
      probe.whole(1, 9);
      if (gpu) gpu(probe, i);
      clock += 16;
      probe.frame(1 / 60);
    }
    return probe.report({ version: 't' });
  };
  // No timer: the number is not made up.
  let text = run((p, i) => { if (i === 0) p.gpuTime('unknown', -1); });
  assert.match(text, /\nof the final draw, JavaScript time \(ms a frame\): shadow pass 1\.5, picture 6\.0, final effects 0\.5; GPU time: unknown \(this browser has no GPU timer\)\n/);
  assert.match(text, /\noutside the game's JavaScript: [\d.]+ ms a frame \(browser, graphics driver, GPU and the wait for the screen together; the browser cannot split these\)\n/);
  // A timer with readings: their average, and how many.
  text = run((p, i) => p.gpuTime('timer', i < 4 ? 8 : -1));
  assert.match(text, /GPU time: 8\.0 ms a draw \(GPU timer, 4 draws\)\n/);
  // A timer that never answered is still unknown.
  text = run((p) => p.gpuTime('timer', -1));
  assert.match(text, /GPU time: unknown \(GPU timer present, no reading yet\)\n/);
  // Never asked at all (no graphics module): no split lines.
  const probe = createFlightProbe(game, { now: () => clock, sampleEvery: 1 });
  probe.frame(1 / 60); probe.whole(1, 5); clock += 16; probe.frame(1 / 60);
  assert.doesNotMatch(probe.report({ version: 't' }), /of the final draw/);
});

// The start on the owner's phones is 14 to 22 s to the title: the report says
// which part of it is our own code, stage by stage, and which is waiting.
test('flight report: the start split into its parts', () => {
  const rec = createFlightRecorder({ seconds: 5, capacity: 60 });
  const boot = { scriptMs: 900, cityMs: 2400, stages: { Preparing: 120, 'Painting textures': 1250, 'Building streets': 3100, 'Placing traffic': 30, Lighting: 2000 }, waitMs: 800, modelsMs: 400, firstDrawMs: 650 };
  const text = formatReport(rec, { version: 't', load: { titleMs: 13700, shadersMs: 10100, playMs: 1, programs: 60, boot } });
  // (Stages under 0.05 s are left out; "the rest" is what no part names: 13.7 - 11.65.)
  assert.match(text, /\nload parts \(s\): script began at 0\.9, map 2\.4, Preparing 0\.1, Painting textures 1\.3, Building streets 3\.1, Lighting 2\.0, waits between stages 0\.8, waiting for car models 0\.4, first picture 0\.7, the rest 2\.1(\n|$)/);
  // The lab start of 2027-01-01: each model took 0.15 s, yet the wait was 7 s,
  // because the thread was held by other work (the shader warm-up for one).
  // The line says how much of the wait the shaders were still building.
  const busy = formatReport(rec, { version: 't', load: { titleMs: 19900, shadersMs: 17800, playMs: 1, programs: 60, boot: { ...boot, modelsMs: 7300, modelsFromMs: 12000 } } });
  assert.match(busy, /waiting for car models 7\.3 \(shaders still building for 5\.8 of it\), first picture/);
  const free = formatReport(rec, { version: 't', load: { titleMs: 19900, shadersMs: 9000, playMs: 1, programs: 60, boot: { ...boot, modelsMs: 7300, modelsFromMs: 12000 } } });
  assert.match(free, /waiting for car models 7\.3, first picture/);
  // Without the parts (an older page, a test page): the load line alone.
  assert.doesNotMatch(formatReport(rec, { version: 't', load: { titleMs: 5000, shadersMs: 0, playMs: -1, programs: 0 } }), /load parts/);
});

// Owner's app report 0.58.123: a steady 40 with 9.2 ms of own work, and no way
// to tell from the report whether 60 had been tried. The picker's own numbers.
test('flight report: the rate picker\'s own numbers', () => {
  const rec = createFlightRecorder({ seconds: 5, capacity: 60 });
  const down = { level: 1, downs: 2, workMs: 9.64, frameMs: 25.02, late: 0.004, holding: true, upUnderMs: 10, upHeld: 7.6, upNeeds: 40, downOverMs: 12.5 };
  assert.match(formatReport(rec, { version: 't', pick: down }), /\nrate picker: own work 9\.6 ms and frame 25\.0 ms \(smoothed\), late frames 0%, stepped down 2 times; back up when own work stays under 10\.0 ms for 40 s \(8 s so far\)\n/);
  const top = { level: 0, downs: 0, workMs: 6.1, frameMs: 16.7, late: 0, holding: false, upUnderMs: 0, upHeld: 0, upNeeds: 20, downOverMs: 8.33 };
  assert.match(formatReport(rec, { version: 't', pick: top }), /\nrate picker: own work 6\.1 ms and frame 16\.7 ms \(smoothed\), late frames 0%, stepped down 0 times; steps down when frames come late with own work over 8\.3 ms\n/);
  assert.doesNotMatch(formatReport(rec, { version: 't' }), /rate picker/);
});

// Owner's app report 0.58.123: one 58 ms draw and one 208 ms frame with no
// word on the cause. A first-time shader or a GPU upload now tags its frame.
test('flight report: shader and upload tags name a hitch', () => {
  assert.equal(tagNames(TAG.shader | TAG.upload | TAG.long), 'long,shader,upload');
  const rec = createFlightRecorder({ seconds: 5, capacity: 60 });
  for (let i = 0; i < 30; i++) {
    if (i === 20) rec.tag(TAG.shader);
    rec.next.ms = i === 20 ? 208 : 16.7;
    rec.commit();
  }
  assert.match(formatReport(rec, { version: 't' }), /longest frames since start[^\n]*\n [^\n]* long,shader /);
});
