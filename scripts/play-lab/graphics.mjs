// Run against the built game in the existing Playwright smoke session.
// The last probe advances only the streamer, at a simulated 30 frames/s.
// It measures tile readiness along a path, not device frame rate.
// fixedWork: the streamer's frame budget counts work steps (0.05 ms a clock
// reading, as ?fixedwork) instead of the runner's clock, so the result does
// not depend on how fast the machine is (smoke on CI runners; D 2026-12-22).
// The Android and mobile labs keep the real clock: there it is the device.
// One clock reading counts as WORK_STEP_MS of work. Measured on the real
// clock (smoke, 2026-12-22): 280,000 to 350,000 readings in 1.7 s of tile
// building, about 0.006 ms a reading on a dev container that builds 14 to
// 17 tiles on this path; a CI runner built 8 to 9 (about 1.5x slower).
// 0.01 ms stands for a machine about 1.7x slower than that container, a
// little slower than the runners, so the check is no easier than before.
const WORK_STEP_MS = 0.01;
// The fixedWork drives' start (see there): the tiles within START_REACH m
// of the start point built, and the car standing for these many frames
// before each drive.
const START_REACH = 150, STANDING_FRAMES = [0, 20, 30, 60];
export async function graphicsRun(page, check, { fixedWork = false } = {}) {
  const result = await page.evaluate(async ([fixedWork, WORK_STEP_MS, STANDING_FRAMES, START_REACH]) => {
    const g = window.__rw, s = g.cityMesh.userData.stream;
    g.loop.stop();
    const { x, z } = g.city.spawn;
    const v = g.debug.spawnCar('sedan', x, z);
    const u = v.mesh.userData, family = u.modelFamily;
    const cam = g.camera;
    // A slow phone streams the sedan's model from a worker after spawn.
    // Wait for it (up to 60 s, reported as familyMs; a queue of fleet models can take 20 s on an emulator) so the check judges
    // distance swaps, not the first load.
    const t0 = performance.now();
    // Out of view while it waits (the checks below judge distance swaps, not the first load).
    v.x = cam.position.x;
    v.z = cam.position.z + 400;
    while (!u.modelFamily && performance.now() - t0 < 60000) {
      g.graphics.render(1, 1 / 30);
      await new Promise((r) => setTimeout(r, 100));
    }
    const familyMs = Math.round(performance.now() - t0), fallback = !!u.fallbackShown;
    let missing = 0, mismatched = 0;
    const levels = new Set();
    // A second car 6 m beside the camera. Low draws one car in full, the
    // nearest: the sedan at 15 m takes the middle level only while another
    // car is nearer. Until 0.58.109 that was whatever traffic stood there
    // when the page got here, so on a slow runner with an empty street the
    // sedan rightly stayed in full and the middle level was never seen
    // (smoke, levels [2,0]).
    const nearer = g.debug.spawnCar('sedan', x, z);
    nearer.x = cam.position.x;
    nearer.z = cam.position.z - 6;
    for (const d of [120, 80, 61, 59, 55, 35, 15, 4, 15, 45, 70, 120]) {
      v.x = cam.position.x + d;
      v.z = cam.position.z;
      g.graphics.render(1, 1 / 30);
      levels.add(u.level);
      if (!v.mesh.visible || !(u.body.visible || u.bodyMid.visible || u.far.visible)) missing++;
      if (!family || u.far.geometry !== family.far ||
          (u.bodyMid.geometry !== family.low && u.bodyMid.geometry !== family.mid)) mismatched++;
    }
    nearer.z = cam.position.z + 400;
    g.player.vehicle = v;
    v.driver = 'player';
    v.speed = v.vx = 80;
    v.vz = 0;
    g.graphics.render(1, 1 / 30);
    g.kinds.car.updateMesh(v.mesh, v, 1, g.time);
    levels.add(u.level);
    if (!family || u.level !== 0 || (u.body.geometry !== family.near && u.body.geometry !== family.model.body)) mismatched++;
    const sign = x < (g.city.bounds.x0 + g.city.bounds.x1) / 2 ? 1 : -1;
    let held = 0, gaps = 0, unrevealed = 0, frames = 0, built = 0, work = 0, workT = 0;
    const camera = { position: { x, y: 3, z } }, lead = { x, z }, drives = [];
    const drive = () => {
      const start = s.stats.built, bad = held + gaps + unrevealed;
      for (let i = 0; i <= 360; i++) {
        camera.position.x = x + sign * i * 80 / 30;
        lead.x = camera.position.x + sign * 220;
        s.update(camera, 3, undefined, false, lead);
        if (s.stats.hold) held++;
        const k = s.tileOf(camera.position.x, z);
        const tile = s.tiles[k];
        if (!tile.group || !tile.shown) gaps++;
        if (!s.nearMask[k]) unrevealed++;
        frames++;
      }
      built += s.stats.built - start;
      drives.push([s.stats.built - start, held + gaps + unrevealed - bad]);
    };
    const tier = g.cityMesh.userData.tier, startTiles = s.tiles.filter((t) => t.group).length;
    let settled = 0, settledTiles = startTiles;
    if (!fixedWork) {
      // A defined start on the real clock too: the tiles round the start
      // point and round the point the streamer leads to (220 m ahead, as in
      // the drive) are built first, as a car that drove up to this spot at
      // speed would find them. Until then the drive began from the flush
      // before this call plus whatever the live page streamed between the
      // two calls: 9 tiles on a slow emulator, 11 to 13 on the others, and
      // those 2 to 4 tiles ahead decided the result (every failure began
      // with 9). The 960 m at 80 m/s are judged as before, on the device's
      // own clock.
      s.flush({ position: { x, y: 3, z } });
      s.flush({ position: { x: x + sign * 220, y: 3, z } });
      settled = 1;
      settledTiles = s.tiles.filter((t) => t.group).length;
      drive();
    }
    else {
      // A defined start, so the count is the same on every machine and in
      // every run. Until 0.58.72 the drive began from whatever the page had
      // streamed in real time before it: the same four tiles round the start
      // on this path, but with a tile to the side half built, as far along as
      // the machine had got, and caches as warm as it had got them. That tile
      // decided the result (finished first, it left the street ahead 9 to 16
      // frames to be shown in; it needs about 15).
      // Each drive now starts cold (stream.cold: no tile, nothing kept from
      // an earlier draw, so never easier than a start that had something
      // warm), with the tiles within START_REACH of the start built (those
      // same four) and the car standing there for some frames first, the
      // streamer at work on the tile to the side as it was then: none, two
      // counts at which the 0.58.72 streamer finished that tile too late
      // (20 and 60: 2 and 10 frames in an unfinished tile) and one between
      // them. The rule is the same for every drive.
      // Normal tier, not shedding: the page's own state on a machine that
      // keeps up (a slow runner sheds to Low, a shorter near distance).
      const ud = g.cityMesh.userData, busy = s.stats.busy, speed = s.stats.speed;
      const at = { position: { x, y: 3, z } };
      ud.tier = 1;
      s.stats.busy = false;
      s.setWorkClock(() => (workT += WORK_STEP_MS));
      for (const standing of STANDING_FRAMES) {
        // (The count from 0 for each drive: as it grows its rounding moves
        // a slice's end by a reading, and a drive would depend on the one before.)
        work += workT;
        workT = 0;
        s.cold();
        s.flush(at, START_REACH);
        s.stats.speed = 0;
        for (let i = 0; i < standing; i++) s.update(at, 3, undefined, false, null);
        s.stats.speed = speed;
        drive();
      }
      work += workT;
      ud.tier = tier;
      s.stats.busy = busy;
    }
    s.setWorkClock(null);
    // Park the title far from a saved position. Its prebuilt tile must
    // stay cached, even when the camera is beyond the eviction radius.
    // The tile is finished first: on the work count the drive can end with
    // its road net still owed, and filling that in builds a new group,
    // which is not the eviction this asks about.
    s.flush(camera);
    const destination = { x: camera.position.x, z, destination: true };
    const saved = s.tiles[s.tileOf(destination.x, z)].group;
    camera.position.x -= sign * 1400;
    s.stats.busy = true;
    let retained = !!saved;
    for (let i = 0; i < 12; i++) {
      s.update(camera, 1, undefined, false, destination);
      if (s.tiles[s.tileOf(destination.x, z)].group !== saved) retained = false;
    }
    return { familyMs, fallback, levels: [...levels], mismatched, missing, held, gaps, unrevealed, retained,
      frames, built, speed: s.stats.speed, fixedWork, work: Math.round(work), drives, tier, startTiles, settled, settledTiles };
  }, [fixedWork, WORK_STEP_MS, STANDING_FRAMES, START_REACH]);
  console.log('PLAY_LAB_GRAPHICS ' + JSON.stringify(result));
  check(result.retained, 'the title camera retains the distant saved street');
  check(result.levels.length === 3 && !result.mismatched && !result.missing,
    'traffic sedan keeps its model family across distance changes');
  check(result.speed === 80 && !result.held && !result.gaps && !result.unrevealed,
    '80 m/s ground stream never holds or enters an unfinished tile');
  return result;
}
