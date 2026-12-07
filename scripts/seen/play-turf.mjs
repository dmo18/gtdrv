// Seen: turf on the map and in the street (docs/DESIGN_PLAY.md 4, package 5).
// On Ocean Drive: a banked 10,000 flow run moves the district's meter by 2;
// the big map (tint, "Ocean Drive N", the percent line) and the street with
// the Anchors' flags are pictured at turf 0, 50 and 100; the flags in view
// drop (half at 50) to 0 at 100; draw calls with the flags up are not above
// the same view with them gone (the props are one instanced draw at most)
// nor the _example cap, and no shader program is added. `--quick` runs
// the same (it is short).
export const item = 'play-turf';

const MAX_CALLS = 230; // scripts/seen/_example.mjs
const MAX_PROGRAMS = 58; // the street's count (docs/STATUS.md, budget 60)
const VIEW_BACK = 18; // m from the flag to the car, along the street

export async function run(h) {
  const page = h.page;
  const nums = {};
  await h.steps(60, 10);
  // Standing Ocean Drive flags (tier 0, the ones that leave at 50) and spots on the street looking at them.
  const spot = await page.evaluate((back) => {
    const g = window.__rw, t = g.turf, c = g.city;
    if (g.streetEvents && g.streetEvents.active) g.streetEvents.cancel('Seen');
    const spots = [];
    t.props.forEach((p, i) => {
      if (p.district !== 'oceandrive' || p.kind !== 'flag' || p.tier !== 0 || !t.standsAt(i)) return;
      const cx = Math.cos(p.heading), cz = Math.sin(p.heading);
      for (const side of [1, -1]) {
        for (const off of [6, 8, 10, 4]) {
          const x = p.x + cx * off - cz * back * side, z = p.z + cz * off + cx * back * side;
          if (!c.onRoad(x, z)) continue;
          spots.push({ x, z, heading: Math.atan2(p.z - z, p.x - x), fx: p.x, fz: p.z });
          return;
        }
      }
    });
    return { ok: !!t && t.on, spots, turf: t ? t.turf('oceandrive') : -1, flags: t ? t.standing('flag') : 0 };
  }, VIEW_BACK);
  nums.turfOn = spot.ok ? 1 : 0;
  nums.flagsPlaced = spot.flags;
  if (!spot.spots.length) {
    console.log('play-turf: no Ocean Drive flag with a street view', JSON.stringify(spot));
    return { numbers: nums, pass: false };
  }
  const look = async (at) => {
    await page.evaluate(([x, z]) => { const tr = window.__rw.traffic; if (tr && tr.clearNear) tr.clearNear(x, z, 70); }, [at.x, at.z]);
    await h.at(at.x, at.z, at.heading);
    await h.steps(4, 1);
    return page.evaluate(() => {
      const g = window.__rw;
      g.draw(1, 1 / 60);
      return { flags: g.turf.inView(g.camera, 'flag', 250, 'oceandrive'), cabanas: g.turf.inView(g.camera, 'cabana', 250, 'oceandrive'), any: g.turf.inView(g.camera, 'flag'), turf: g.turf.turf('oceandrive'), shown: !!(g.turf.mesh && g.turf.mesh.visible) };
    });
  };
  const mapShot = async (name) => {
    const m = await page.evaluate(() => {
      const g = window.__rw, L = g.turf.view.labels.find((l) => l.district === 'oceandrive');
      g.map.fullMap.open({ x: g.player.x, z: g.player.z, heading: 0, zoomMeters: 190, blips: [], blipCount: 0, waypoint: null, markers: g.map.allMarkers, route: null, routeSeg: 0, northUp: false, legend: false, turf: g.map.turf });
      const vw = g.map.fullMap.getView();
      g.map.fullMap.setZoom(vw.zoom * 0.7 / vw.ppm); // about 0.7 px a meter: Ocean Drive from about 7th to 12th Street
      g.map.fullMap.centerOn(L.x, L.z);
      g.map.fullMap.renderNow();
      const el = document.querySelector('[data-role="map-turf"]');
      return { label: L.text, line: el && !el.hidden ? el.textContent : '', labels: g.map.fullMap.getStats().turfLabels };
    });
    await page.waitForTimeout(150);
    await h.shot(name);
    await page.evaluate(() => window.__rw.map.fullMap.close());
    return m;
  };

  // Turf 0: the spot that sees the most Ocean Drive flags (of the first four).
  let v0 = null;
  for (const at of spot.spots.slice(0, 4)) {
    const v = await look(at);
    if (!v0 || v.flags > v0.flags) { v0 = v; spot.best = at; }
  }
  v0 = await look(spot.best);
  await h.shot('street-0');
  const b0 = await h.budget();
  // The baseline: the same frame with the props' mesh left out.
  // (Drawn twice each way, the second draw counted, so streaming settles in between.)
  const base = await page.evaluate(() => {
    const g = window.__rw, m = g.turf.mesh, was = m.visible, info = g.renderer.info;
    const count = () => {
      g.draw(1, 1 / 60); g.draw(1, 1 / 60);
      const gr = g.graphics || {};
      return { calls: gr.calls || info.render.calls, triangles: gr.triangles || info.render.triangles };
    };
    m.visible = true;
    const on = count();
    m.visible = false;
    const off = count();
    m.visible = was;
    return { calls: off.calls, triangles: off.triangles, onCalls: on.calls, onTriangles: on.triangles };
  });
  const m0 = await mapShot('map-0');
  nums.turf0 = v0.turf;
  nums.flagsInView0 = v0.flags;
  nums.callsTurf0 = b0.calls;
  nums.callsBaseline = base.calls;
  nums.callsOverBaseline = base.onCalls - base.calls;
  nums.trianglesProps = base.onTriangles - base.triangles;
  nums.mapLabels0 = m0.labels;
  nums.lineShown = /^South Beach \d+ percent yours$/.test(m0.line) ? 1 : 0;

  // A banked 10,000 run on Ocean Drive (no tier bonus: banked as gone cold).
  const bank = await page.evaluate(() => {
    const g = window.__rw, f = g.flow.core;
    const before = g.turf.turf('oceandrive');
    f.run = 10000; f.tier = 1; f.meter = 0;
    const banked = f.bank('cool');
    return { banked, before, after: g.turf.turf('oceandrive'), district: g.turf.districtOf(g.player.x, g.player.z) };
  });
  nums.banked = bank.banked;
  nums.bankMove = bank.after - bank.before;

  // Turf 50: three missions (36) and 14 from flow.
  await page.evaluate(() => {
    const g = window.__rw, st = g.progress.story;
    st.done.A1 = 'bronze'; st.done.A2 = 'bronze'; st.done.A3 = 'bronze';
    st.extra.oceandrive.flow = 14 * 5000;
    g.turf.refresh();
  });
  const v50 = await look(spot.best);
  await h.shot('street-50');
  const m50 = await mapShot('map-50');
  nums.turf50 = v50.turf;
  nums.flagsInView50 = v50.flags;

  // Turf 100: the chain in gold (70), flow 15, gates 10, encounters 5.
  await page.evaluate(() => {
    const g = window.__rw, st = g.progress.story;
    for (const id of ['A1', 'A2', 'A3', 'A4', 'A5']) st.done[id] = 'gold';
    st.extra.oceandrive.flow = 15 * 5000; st.extra.oceandrive.gate = 10; st.extra.oceandrive.enc = 5;
    g.turf.refresh();
  });
  const v100 = await look(spot.best);
  await h.shot('street-100');
  const b100 = await h.budget();
  const m100 = await mapShot('map-100');
  nums.turf100 = v100.turf;
  nums.flagsInView100 = v100.flags;
  nums.cabanasInView100 = v100.cabanas;
  nums.callsTurf100 = b100.calls;
  nums.oceanDriveStanding100 = await page.evaluate(() => {
    const t = window.__rw.turf;
    return t.props.filter((p, i) => p.district === 'oceandrive' && t.standsAt(i)).length;
  });
  nums.triangles = b0.triangles;
  nums.programs = Math.max(b0.programs, b100.programs);
  const labelMoved = m0.label !== m100.label && /100$/.test(m100.label) ? 1 : 0;
  nums.mapNumberTo100 = labelMoved;

  const pass = nums.turfOn === 1 && bank.district === 'oceandrive' && nums.bankMove === 2
    && nums.turf0 === 0 && nums.turf50 === 50 && nums.turf100 === 100
    && nums.flagsInView0 >= 1 && nums.flagsInView50 < nums.flagsInView0 && nums.flagsInView100 === 0 && nums.cabanasInView100 === 0
    && nums.oceanDriveStanding100 === 0 && nums.callsOverBaseline <= 1 && b0.calls <= MAX_CALLS && nums.programs <= MAX_PROGRAMS
    && nums.mapLabels0 >= 1 && nums.lineShown === 1 && labelMoved === 1;
  if (!pass) console.log('play-turf:', JSON.stringify({ spot, v0, v50, v100, bank, m0, m50, m100, b0, b100 }));
  return { numbers: nums, pass };
}
