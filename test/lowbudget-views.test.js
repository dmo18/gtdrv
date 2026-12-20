// The Low tier's triangle budget (core/tiers.js, 120k on screen) at the two
// start views, measured on the node side: the city's own share (near street
// tiles, far level, trees, signal lamps) as the Low tier draws it from the
// chase camera at the South Beach start (Ocean Drive) and the Downtown start,
// with three.js's own frustum test per mesh. Cars, people, effects, sky and
// sea come on top in the game (about 30k to 40k in scripts/perf-views.mjs,
// which measures the whole frame in Chromium); the city share is held to
// CITY_SHARE so the whole frame stays near 90 % of the budget. New city art
// that does not scale down on Low fails here before it reaches a phone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { buildRealCity } from '../src/render/realcity.js';
import { TIERS } from '../src/core/tiers.js';

// 120k Low budget: 90 % of it, less a reserve for cars, people, effects,
// sky and sea (the Downtown street view: about 37k of them in perf-views).
export const DYNAMIC_RESERVE = 30000;
export const CITY_SHARE = TIERS.Low.triangles * 0.9 - DYNAMIC_RESERVE;

// eye, look: a camera of its own (default: the chase camera at the start).
function cityView(region, eye = null, look = null) {
  const city = createMiamiCity(JSON.parse(fs.readFileSync(new URL(`../src/world/data/${region}.json`, import.meta.url), 'utf8')), { region });
  const rect = { u0: 0, u1: 1, v0: 0, v1: 1, w: 64, h: 64 };
  const rects = new Proxy({}, { get: (o, k) => (typeof k === 'string' ? rect : undefined) });
  const tex = new Proxy({}, { get: (o, k) => (k === 'decals' || k === 'details' ? { rects } : {}) });
  const warn = console.warn;
  console.warn = () => {};
  let group;
  try {
    group = buildRealCity(city, createCollisionWorld(), { textures: tex, startNear: -1 });
  } finally {
    console.warn = warn;
  }
  group.userData.tier = 0; // Low, as graphics.js sets it
  group.userData.fogFar = 1050; // the clear sky's fog limit (the farthest; graphics.js sets it)
  // The chase camera behind the start car (perf-views: fov 51 to 53, 915 x 412).
  const s = city.spawn, fx = Math.cos(s.heading), fz = Math.sin(s.heading);
  const cam = new THREE.PerspectiveCamera(52, 915 / 412, 0.5, 1800);
  if (eye) {
    cam.position.set(eye[0], eye[1], eye[2]);
    cam.lookAt(look[0], look[1], look[2]);
  } else {
    cam.position.set(s.x - fx * 6, 2.9, s.z - fz * 6);
    cam.lookAt(s.x + fx * 20, 1.4, s.z + fz * 20);
  }
  cam.updateMatrixWorld();
  const st = group.userData.stream;
  st.flush(cam);
  for (let i = 0; i < 4; i++) st.update(cam, 0); // (the fog check runs every 4th update)
  group.updateMatrixWorld(true);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  const shown = (o) => {
    for (let p = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  };
  const by = {};
  let tris = 0;
  group.traverse((o) => {
    if (!o.isMesh || o.isBatchedMesh || !shown(o) || !o.layers.test(cam.layers)) return;
    const g = o.geometry;
    if (!g.boundingSphere && g.attributes.position) g.computeBoundingSphere();
    if (o.frustumCulled && g.boundingSphere && !frustum.intersectsObject(o)) return;
    const n = g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0;
    let t = Math.min(n, g.drawRange.count) / 3;
    if (o.isInstancedMesh) t *= o.count;
    const k = o.name || o.userData.key || '-';
    by[k] = (by[k] || 0) + t;
    tris += t;
  });
  // Trees (one batch): every drawn tree, frustum or not (an upper bound).
  const trees = st.trees();
  if (trees) {
    const t = trees.stats.tris[0] + trees.stats.tris[1] + trees.stats.tris[2];
    by.trees = t;
    tris += t;
  }
  return { tris: Math.round(tris), by };
}

for (const [region, name] of [['south-beach', 'South Beach start (Ocean Drive)'], ['miami-downtown', 'Downtown start']]) {
  test(`Low budget: city triangles at the ${name} keep within ${CITY_SHARE / 1000}k`, () => {
    const r = cityView(region);
    const top = Object.entries(r.by).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${Math.round(v / 1000)}k`).join(', ');
    assert.ok(r.tris > 20000, `the view draws a city (${r.tris})`);
    assert.ok(r.tris <= CITY_SHARE, `${name}: ${Math.round(r.tris / 1000)}k city triangles on Low (${top})`);
  });
}

// From a helicopter 65 m over the South Beach rooftops, looking down the
// beach (scripts/perf-views.mjs 'roofs'): 132k of 120k on Low in Chromium
// before the street props went by the camera's height (0.58.59).
test(`Low budget: city triangles from 65 m over the South Beach rooftops keep within ${CITY_SHARE / 1000}k`, () => {
  const r = cityView('south-beach', [4880, 65, -40], [4990, 0, -200]);
  const top = Object.entries(r.by).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${Math.round(v / 1000)}k`).join(', ');
  assert.ok(r.tris > 20000, `the view draws a city (${r.tris})`);
  assert.ok(r.tris <= CITY_SHARE, `rooftops: ${Math.round(r.tris / 1000)}k city triangles on Low (${top})`);
});
