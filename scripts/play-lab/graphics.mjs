// Run against the built game in the existing Playwright smoke session.
// The last probe advances only the streamer, at a simulated 30 frames/s.
// It measures tile readiness along a path, not device frame rate.
export async function graphicsRun(page, check) {
  const result = await page.evaluate(async () => {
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
    // Out of view while it waits: a car already drawn with its fallback swaps only off screen (PR 177).
    v.x = cam.position.x;
    v.z = cam.position.z + 400;
    while (!u.modelFamily && performance.now() - t0 < 60000) {
      g.graphics.render(1, 1 / 30);
      await new Promise((r) => setTimeout(r, 100));
    }
    const familyMs = Math.round(performance.now() - t0), fallback = !!u.fallbackShown;
    let missing = 0, mismatched = 0;
    const levels = new Set();
    for (const d of [120, 80, 61, 59, 55, 35, 15, 4, 15, 45, 70, 120]) {
      v.x = cam.position.x + d;
      v.z = cam.position.z;
      g.graphics.render(1, 1 / 30);
      levels.add(u.level);
      if (!v.mesh.visible || !(u.body.visible || u.bodyMid.visible || u.far.visible)) missing++;
      if (!family || u.far.geometry !== family.far ||
          (u.bodyMid.geometry !== family.low && u.bodyMid.geometry !== family.mid)) mismatched++;
    }
    g.player.vehicle = v;
    v.driver = 'player';
    v.speed = v.vx = 80;
    v.vz = 0;
    g.graphics.render(1, 1 / 30);
    g.kinds.car.updateMesh(v.mesh, v, 1, g.time);
    levels.add(u.level);
    if (!family || u.level !== 0 || (u.body.geometry !== family.near && u.body.geometry !== family.model.body)) mismatched++;
    const start = s.stats.built;
    const sign = x < (g.city.bounds.x0 + g.city.bounds.x1) / 2 ? 1 : -1;
    let held = 0, gaps = 0, unrevealed = 0, frames = 0;
    const camera = { position: { x, y: 3, z } }, lead = { x, z };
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
    // Park the title far from a saved position. Its prebuilt tile must
    // stay cached, even when the camera is beyond the eviction radius.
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
      frames, built: s.stats.built - start, speed: s.stats.speed };
  });
  console.log('PLAY_LAB_GRAPHICS ' + JSON.stringify(result));
  check(result.retained, 'the title camera retains the distant saved street');
  check(result.levels.length === 3 && !result.mismatched && !result.missing,
    'traffic sedan keeps its model family across distance changes');
  check(result.speed === 80 && !result.held && !result.gaps && !result.unrevealed,
    '80 m/s ground stream never holds or enters an unfinished tile');
  return result;
}
