// B2 Better people: the clip math (core/pedanim.js), the looks and the far crowd.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CLIPS, POSE_KEYS, makePose, makeAnim, stepAnim, poseOf, clipFor, cycleLength, walkClip, runClip, idleClip, sitClip, getinClip, blendPose } from '../src/core/pedanim.js';
import { createPersonMesh, updatePersonMesh, personPose, setPersonCheap, personGeometry, resolveLook, PERSON_PALETTES, PERSON_LOD_M } from '../src/render/personmesh.js';
import { createCrowd, crowdFigure, CROWD_TRIANGLES, CROWD_BONES, CROWD_REGION } from '../src/render/crowd.js';

const TAU = Math.PI * 2;
const finite = (o) => POSE_KEYS.every((k) => Number.isFinite(o[k]));

test('clips: every pose key is finite, knees never bend forward', () => {
  const o = makePose();
  for (let k = 0; k < 40; k++) {
    const ph = (k / 40) * TAU;
    for (const clip of [walkClip, runClip]) {
      clip(ph, o);
      assert.ok(finite(o));
      assert.ok(o.kneeL <= 0 && o.kneeR <= 0);
      assert.ok(o.bob >= 0);
    }
    for (const clip of [idleClip, sitClip, getinClip]) {
      clip(k * 0.37, k / 40, o);
      assert.ok(finite(o));
      assert.ok(o.kneeL <= 0.01 && o.kneeR <= 0.01);
    }
  }
  assert.ok(CLIPS.includes('sit') && CLIPS.includes('getin'));
});

test('walk and run: arms swing against the legs, run leans and reaches further', () => {
  const w = makePose(), r = makePose();
  walkClip(Math.PI / 2, w);
  runClip(Math.PI / 2, r);
  assert.ok(w.legL > 0.3 && w.legR < -0.3 && w.armL < 0 && w.armR > 0);
  assert.ok(r.legL > w.legL && r.armR > w.armR);
  assert.ok(r.lean < w.lean && w.lean < 0);
  assert.ok(r.elbowL > 1 && w.elbowL < 0.6);
  // A walking step covers about the logic's 0.75 m on a 0.9 m leg.
  const step = 0.9 * (Math.sin(w.legL) - Math.sin(w.legR));
  assert.ok(step > 0.6 && step < 0.9, `step ${step}`);
  assert.equal(cycleLength(1.4), 1.5);
  assert.ok(cycleLength(5) > 2.8);
});

test('idle moves a little and differs from person to person', () => {
  const a = makePose(), b = makePose(), c = makePose();
  idleClip(1, 0.1, a);
  idleClip(2.5, 0.1, b);
  idleClip(1, 0.7, c);
  const diff = (p, q) => POSE_KEYS.reduce((s, k) => s + Math.abs(p[k] - q[k]), 0);
  assert.ok(diff(a, b) > 0.01 && diff(a, b) < 1.5);
  assert.ok(diff(a, c) > 0.01);
  assert.ok(Math.abs(a.legL) < 0.1 && Math.abs(a.lean) < 0.05);
});

test('sit: thighs level, shins down, hips lowered to a bench', () => {
  const o = sitClip(3, 0.2, makePose());
  assert.ok(o.legL > 1.3 && o.legR > 1.3);
  assert.ok(Math.abs(o.legL + o.kneeL) < 0.2); // shin near vertical
  assert.ok(o.bob < -0.3 && o.bob > -0.45);
  assert.ok(o.lean > 0);
});

test('clip choice follows act and speed; the state eases between clips', () => {
  assert.equal(clipFor({ act: 'sit', moving: false, speed: 0 }), 'sit');
  assert.equal(clipFor({ act: 'walk', moving: true, speed: 1.4 }), 'walk');
  assert.equal(clipFor({ act: 'flee', moving: true, speed: 5 }), 'run');
  assert.equal(clipFor({ moving: true, speed: 5 }), 'run');
  assert.equal(clipFor({ moving: false, speed: 0 }), 'idle');
  assert.equal(clipFor({ act: 'chat', moving: false, speed: 0 }), 'chat');
  assert.equal(clipFor({ act: 'wait', moving: false, speed: 0 }), 'wait');
  const S = makeAnim(0.3), o = makePose();
  const w = { act: 'sit', moving: false, speed: 0, stride: 0 };
  let prev = poseOf(stepAnim(S, w, 1 / 60), makePose()).bob;
  for (let i = 0; i < 120; i++) {
    const bob = poseOf(stepAnim(S, w, 1 / 60), o).bob;
    assert.ok(Math.abs(bob - prev) < 0.03, 'no jump while sitting down');
    prev = bob;
  }
  assert.ok(S.sit > 0.98 && o.bob < -0.33);
  // Walking: the drawn phase follows the logic stride.
  const S2 = makeAnim(0), w2 = { act: 'walk', moving: true, speed: 1.4, stride: 0 };
  stepAnim(S2, w2, 1 / 60);
  const p0 = S2.phase;
  w2.stride = 0.2;
  stepAnim(S2, w2, 1 / 60);
  assert.ok(Math.abs(S2.phase - p0 - 0.2) < 1e-9);
  // Running: the drawn cycle is longer than the logic's 1.5 m.
  w2.speed = 5;
  w2.stride = 0.6;
  const p1 = S2.phase;
  stepAnim(S2, w2, 1 / 60);
  assert.ok(S2.phase - p1 < 0.25 && S2.phase - p1 > 0.15);
  const b = blendPose(makePose(), walkClip(1, makePose()), runClip(1, makePose()), 0.5);
  assert.ok(finite(b));
});

test('looks: twenty palettes, shorts, tank tops, bellies, heights; budgets hold', () => {
  assert.ok(PERSON_PALETTES.length >= 20);
  const tris = (g) => g.index.count / 3;
  const shapes = new Set(), skins = new Set();
  for (const p of PERSON_PALETTES) {
    const L = resolveLook(p);
    shapes.add([L.build, L.belly, L.height, L.girth, L.legs, L.outfit].join(':'));
    skins.add(L.skin);
    const near = tris(personGeometry(p, 0)), far = tris(personGeometry(p, 1));
    assert.ok(near >= 1500 && near <= 5000, `near ${near}`);
    assert.ok(far >= 250 && far <= 800, `far ${far}`);
    assert.ok(L.height >= 0.88 && L.height <= 1.12 && L.girth >= 0.9 && L.girth <= 1.2);
  }
  assert.ok(shapes.size >= 16, `shapes ${shapes.size}`);
  assert.ok(skins.size >= 12, `skins ${skins.size}`);
  assert.ok(PERSON_PALETTES.some((p) => p.legs === 'shorts') && PERSON_PALETTES.some((p) => p.outfit === 'tank') && PERSON_PALETTES.some((p) => p.belly >= 0.9));
  const tall = createPersonMesh(PERSON_PALETTES[18]);
  assert.ok(tall.scale.y > 1.05);
});

test('skinned person: sit lowers the body, the Low tier draws the coarse body up close', () => {
  const m = createPersonMesh(PERSON_PALETTES[2]);
  const P = m.userData.person;
  const w = { x: 3, z: 4, px: 3, pz: 4, heading: 1, pheading: 1, moving: false, speed: 0, stride: 0, act: 'sit', life: 'ok' };
  for (let i = 0; i < 90; i++) updatePersonMesh(m, w, 1);
  assert.ok(P.body.position.y < -0.32 && P.legL.rotation.z > 1.3 && P.kneeL.rotation.z < -1);
  assert.equal(m.position.x, 3);
  w.act = 'idle';
  const ys = [];
  for (let i = 0; i < 240; i++) {
    updatePersonMesh(m, w, 1);
    if (i > 120) ys.push(P.head.rotation.y);
  }
  assert.ok(Math.max(...ys) - Math.min(...ys) > 0.001, 'idle head moves');
  assert.ok(Math.abs(P.body.position.y) < 0.03);
  assert.equal(P.lod.levels[1].distance, PERSON_LOD_M);
  setPersonCheap(m, true);
  assert.equal(P.lod.levels[1].distance, 0);
  setPersonCheap(m, false);
  assert.equal(P.lod.levels[1].distance, PERSON_LOD_M);
});

test('crowd: forty people are one draw of one shared skinned figure on the near bodies\' material, at most 500 triangles each', () => {
  const c = createCrowd(40);
  const near = createPersonMesh(PERSON_PALETTES[0]).userData.person.skin;
  assert.ok(c.mesh.isSkinnedMesh && !c.mesh.isInstancedMesh, 'one skinned mesh');
  assert.equal(c.mesh.material, near.material, 'the crowd adds no shader program: it draws with the near bodies\' material');
  // (The program also follows these: the same attributes as a near body's.)
  for (const a of ['position', 'normal', 'color', 'skinIndex', 'skinWeight']) assert.equal(c.mesh.geometry.attributes[a].itemSize, near.geometry.attributes[a].itemSize, a);
  assert.deepEqual(Object.keys(c.mesh.geometry.attributes).sort(), Object.keys(near.geometry.attributes).sort());
  assert.equal(c.mesh.castShadow, near.castShadow);
  assert.equal(c.mesh.receiveShadow, near.receiveShadow);
  assert.ok(CROWD_TRIANGLES > 300 && CROWD_TRIANGLES <= 500, 'triangles per person: ' + CROWD_TRIANGLES);
  assert.equal(c.mesh.geometry.attributes.position.count, CROWD_TRIANGLES * 3 * 40);
  assert.equal(crowdFigure().count, CROWD_TRIANGLES * 3);
  assert.ok(c.bones.length >= 40 * CROWD_BONES * 16);
  c.begin();
  const meshes = PERSON_PALETTES.map((p) => createPersonMesh(p));
  for (let i = 0; i < 40; i++) {
    const m = meshes[i % meshes.length];
    const w = { moving: i % 3 > 0, speed: i % 3 === 2 ? 5 : 1.4, stride: i * 0.4, act: i % 7 === 0 ? 'sit' : 'walk' };
    assert.ok(c.add(i * 2, 0, -i, i * 0.5, personPose(m, w), m.userData.person.look));
  }
  assert.equal(c.add(0, 0, 0, 0, personPose(meshes[0], {}), meshes[0].userData.person.look), false);
  c.end();
  assert.equal(c.people, 40);
  assert.equal(c.mesh.geometry.drawRange.count, 40 * CROWD_TRIANGLES * 3, 'only the people there are drawn');
  assert.ok(c.mesh.visible);
  for (let i = 0; i < 40 * CROWD_BONES * 16; i++) assert.ok(Number.isFinite(c.bones[i]));
  // Every corner hangs on its own person's bones, weights summing to one.
  const si = c.mesh.geometry.attributes.skinIndex, sw = c.mesh.geometry.attributes.skinWeight, V = CROWD_TRIANGLES * 3;
  for (let i = 0; i < si.count; i += 7) {
    const p = Math.floor(i / V);
    assert.ok(si.getX(i) >= p * CROWD_BONES && si.getX(i) < (p + 1) * CROWD_BONES && si.getY(i) >= p * CROWD_BONES && si.getY(i) < (p + 1) * CROWD_BONES);
    assert.ok(Math.abs(sw.getX(i) + sw.getY(i) + sw.getZ(i) + sw.getW(i) - 1) < 1e-6);
  }
  c.begin();
  c.end();
  assert.equal(c.mesh.geometry.drawRange.count, 0);
  assert.equal(c.mesh.visible, false);
});

test('crowd: the far figure is the near body (same bones, same pose, one smooth surface)', () => {
  const c = createCrowd(4);
  const F = crowdFigure();
  const g = c.mesh.geometry, pos = g.attributes.position, nor = g.attributes.normal, C = g.attributes.color;
  // The rest figure: a standing person's box, unit normals, every bone and region in range.
  let top = 0, wide = 0;
  const regions = new Set();
  for (let i = 0; i < F.count; i++) {
    if (i < F.hair) {
      top = Math.max(top, pos.getY(i));
      wide = Math.max(wide, Math.abs(pos.getZ(i)));
      assert.ok(pos.getY(i) > -0.02 && Math.abs(pos.getX(i)) < 0.4);
      regions.add(F.region(i));
    }
    assert.ok(Math.abs(Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i)) - 1) < 2e-3);
    assert.ok(F.bone(i) >= 0 && F.bone(i) <= 10 && F.bone2(i) >= 0 && F.bone2(i) <= 10 && F.weight2(i) >= 0 && F.weight2(i) <= 1);
  }
  assert.ok(top > 1.6 && top < 1.9, 'head height ' + top);
  assert.ok(wide > 0.2 && wide < 0.45, 'shoulder half width ' + wide);
  for (const r of Object.values(CROWD_REGION)) if (r !== CROWD_REGION.hair) assert.ok(regions.has(r), 'region ' + r + ' has triangles');
  // A triangle is one region: a hem is a clean line.
  for (let t = 0; t < F.count; t += 3) assert.ok(F.region(t) === F.region(t + 1) && F.region(t) === F.region(t + 2));

  const D = c.bones;
  const by = (test) => createPersonMesh(PERSON_PALETTES.find(test));
  const stand = (m, w = {}) => { c.begin(); c.add(3, 0, -2, 0, personPose(m, w), m.userData.person.look); c.end(); };
  // A region's color on the first person: its hue (the brightest corner's, whatever the baked shade).
  const col = (name) => {
    let best = -1, out = null;
    for (let v = 0; v < F.count; v++) {
      if (F.region(v) !== CROWD_REGION[name]) continue;
      const s = C.getX(v) + C.getY(v) + C.getZ(v);
      if (s > best) { best = s; out = [C.getX(v), C.getY(v), C.getZ(v)]; }
    }
    const m = Math.max(out[0], out[1], out[2], 1e-9);
    return out.map((x) => Math.round((x / m) * 200));
  };
  // The bones are the near body's own (personmesh.js poseBones): the root bone's matrix holds the place.
  const tee = by((p) => p.outfit === 'tee' && !p.legs && p.hairStyle === 'short');
  stand(tee);
  assert.ok(Math.abs(D[12] - 3) < 1e-6 && Math.abs(D[14] + 2) < 1e-6, 'the body bone carries the person to its place');
  const still = Array.from(D.subarray(0, CROWD_BONES * 16));
  stand(tee, { moving: true, speed: 1.4, stride: 1.1 });
  let moved = 0;
  for (let i = 0; i < still.length; i++) moved = Math.max(moved, Math.abs(still[i] - D[i]));
  assert.ok(moved > 0.05, 'a walking pose moves the bones');
  // A tee: shirt on the chest and upper arms, skin forearms, trousers to the shoes.
  stand(tee);
  assert.deepEqual(col('chest'), col('upperArm'));
  assert.deepEqual(col('forearm'), col('head'));
  assert.deepEqual(col('thigh'), col('shin'));
  assert.notDeepEqual(col('chest'), col('thigh'));
  // A sun hat is a wide brim; short hair is not.
  const hairW = () => { let w = 0; for (let v = F.hair; v < F.count; v++) w = Math.max(w, Math.abs(pos.getZ(v))); return w; };
  const shortW = hairW();
  stand(by((p) => p.hairStyle === 'sunhat'));
  assert.ok(hairW() > shortW * 1.5);
  stand(tee);
  assert.ok(Math.abs(hairW() - shortW) < 1e-9, 'the place goes back to short hair with its next person');
  // A two-piece: its top on the chest, skin belly and legs, its bottom on the hips.
  stand(by((p) => p.outfit === 'bikini'));
  assert.deepEqual(col('belly'), col('head'));
  assert.deepEqual(col('thigh'), col('head'));
  assert.notDeepEqual(col('chest'), col('head'));
  assert.notDeepEqual(col('pelvis'), col('head'));
  // A sundress: the dress to the thighs, bare arms and shins.
  stand(by((p) => p.outfit === 'sundress'));
  assert.deepEqual(col('thigh'), col('chest'));
  assert.deepEqual(col('upperArm'), col('head'));
  assert.deepEqual(col('shin'), col('head'));
});

test('beach city looks: zones, swimwear, prints, hats, accessories; a pooled figure re-dresses cleanly', async () => {
  const { LOOKS_BY_ZONE, dressPerson, lookReady } = await import('../src/render/personmesh.js');
  const { SKIN_TONES } = await import('../src/render/personlooks.js');
  assert.ok(PERSON_PALETTES.length >= 40);
  for (const z of ['beach', 'city', 'park']) assert.ok(LOOKS_BY_ZONE[z].length >= 3, z);
  const has = (f) => PERSON_PALETTES.some(f);
  for (const o of ['swim', 'bikini', 'sundress', 'jacket']) assert.ok(has((p) => p.outfit === o), o);
  for (const h of ['sunhat', 'curly', 'bun', 'bald', 'cap', 'long']) assert.ok(has((p) => p.hairStyle === h), h);
  assert.ok(has((p) => p.pattern === 'floral') && has((p) => p.glasses) && has((p) => p.bag === 'back') && has((p) => p.bag === 'hand') && has((p) => p.tie));
  assert.ok(new Set(PERSON_PALETTES.map((p) => p.skin)).size >= 20 && SKIN_TONES.length >= 14);
  // Swimwear only in the beach zone.
  for (const p of PERSON_PALETTES) if (p.outfit === 'swim' || p.outfit === 'bikini') assert.equal(p.zone, 'beach');
  // Re-dress: same bind state as a figure made in the new look.
  const a = PERSON_PALETTES[LOOKS_BY_ZONE.city[0]], b = PERSON_PALETTES[LOOKS_BY_ZONE.beach[0]];
  const m = createPersonMesh(a);
  updatePersonMesh(m, { x: 5, z: 2, px: 5, pz: 2, heading: 0.7, pheading: 0.7, moving: true, speed: 1.4, stride: 1, act: 'walk', life: 'ok' }, 1);
  assert.ok(lookReady(b));
  assert.equal(dressPerson(m, b), true);
  assert.equal(dressPerson(m, b), false, 'already dressed');
  assert.equal(m.position.x, 5);
  const fresh = createPersonMesh(b);
  const P = m.userData.person, F = fresh.userData.person;
  assert.equal(P.skin.geometry, F.skin.geometry);
  assert.ok(Math.abs(m.scale.y - fresh.scale.y) < 1e-9 && Math.abs(P.az - F.az) < 1e-9);
  const ia = P.skin.skeleton.boneInverses, ib = F.skin.skeleton.boneInverses;
  for (let i = 0; i < ia.length; i++) for (let k = 0; k < 16; k++) assert.ok(Math.abs(ia[i].elements[k] - ib[i].elements[k]) < 1e-6);
});

// ---- the hero: the player's own body and motion ----
test('hero: every outfit builds with the hero extras inside the budget, one draw', async () => {
  const { ALL_OUTFITS, outfitLook } = await import('../src/core/shopstock.js');
  const tris = (g) => g.index.count / 3;
  for (const o of ALL_OUTFITS) {
    const L = outfitLook(o.id);
    assert.equal(resolveLook(L).hero, true, o.id);
    const near = tris(personGeometry(L, 0)), far = tris(personGeometry(L, 1));
    // One figure on screen: a pedestrian's 2.5k near plus the Blender head
    // (about 1.9k, approved by D on 2026-12-18 knowing its cost; the Low
    // boot budget is unchanged and still has to hold).
    assert.ok(near >= 1500 && near <= 5700, `${o.id} near ${near}`);
    assert.ok(far >= 250 && far <= 900 && far < near * 0.3, `${o.id} far ${far}`);
  }
  const street = resolveLook(outfitLook('street'));
  assert.ok(street.camp && street.chain != null && street.shades != null && street.hairStyle === 'quiff');
  // A pedestrian look never turns into the hero by accident.
  assert.ok(PERSON_PALETTES.every((p) => !resolveLook(p).hero));
  const m = createPersonMesh(outfitLook('street'));
  let skins = 0;
  m.traverse((x) => { if (x.isMesh) skins++; });
  assert.equal(skins, 2); // near and far body under one LOD, one drawn
});

test('hero clips: finite, knees never forward, pelvis and shoulders counter-rotate, head steadies', async () => {
  const { heroWalkClip, heroRunClip, heroIdleClip } = await import('../src/core/pedanim.js');
  const o = makePose();
  for (let k = 0; k < 40; k++) {
    const ph = (k / 40) * TAU;
    for (const clip of [heroWalkClip, heroRunClip]) {
      clip(ph, o);
      assert.ok(finite(o));
      assert.ok(o.kneeL <= 0 && o.kneeR <= 0 && o.bob >= 0);
      if (Math.abs(Math.sin(ph)) > 0.5) assert.ok(o.hipYaw * o.twist < 0, 'shoulders against the pelvis');
      assert.ok(Math.abs(o.hipYaw + o.twist + o.headYaw) < Math.abs(o.hipYaw + o.twist) + 1e-9, 'the head turns back toward the travel');
    }
    heroIdleClip(k * 0.37, 0.3, o);
    assert.ok(finite(o) && o.kneeL <= 0.01 && o.kneeR <= 0.01);
  }
  const w = heroWalkClip(Math.PI / 2, makePose()), r = heroRunClip(Math.PI / 2, makePose());
  assert.ok(w.legL > 0.3 && w.armR > 0 && r.legL > w.legL && r.lean < w.lean && r.elbowL > 1);
  const step = 0.9 * (Math.sin(w.legL) - Math.sin(w.legR));
  assert.ok(step > 0.6 && step < 0.9, `step ${step}`);
});

test('hero layer: leans into turns and pushes off, dips on a landing, looks around when idle', async () => {
  const { heroLand } = await import('../src/core/pedanim.js');
  const S = makeAnim(0.2);
  S.hero = true;
  const o = makePose();
  const w = { moving: true, speed: 6, stride: 0, heading: 0, pheading: 0, y: 0, life: 'ok' };
  // Speeding up from a stand: the chest goes forward of the plain run.
  for (let i = 0; i < 20; i++) { w.stride = (w.stride + 0.07) % TAU; stepAnim(S, w, 1 / 60); }
  const pushing = poseOf(S, o).lean;
  for (let i = 0; i < 240; i++) { w.stride = (w.stride + 0.07) % TAU; stepAnim(S, w, 1 / 60); }
  const steady = poseOf(S, o).lean;
  assert.ok(pushing < steady - 0.03, `push ${pushing} steady ${steady}`);
  // Turning toward +z (heading growing): the body tips toward +z (positive bank).
  for (let i = 0; i < 40; i++) { w.pheading = w.heading; w.heading += 0.03; stepAnim(S, w, 1 / 60); }
  const bank = poseOf(S, o).bank;
  assert.ok(bank > 0.08 && bank <= 0.2 + 1e-9, `bank ${bank}`);
  // A drop off a ledge: the hips dip, then come back.
  w.pheading = w.heading;
  w.y = 0.6;
  stepAnim(S, w, 1 / 60);
  w.y = 0;
  const before = poseOf(S, o).bob;
  let low = 9;
  for (let i = 0; i < 8; i++) { stepAnim(S, w, 1 / 60); low = Math.min(low, poseOf(S, o).bob); }
  assert.ok(low < before - 0.04, `dip ${before} -> ${low}`);
  for (let i = 0; i < 60; i++) stepAnim(S, w, 1 / 60);
  assert.ok(S.landT > 0.6);
  heroLand(S, 0.5);
  assert.equal(S.landT, 0);
  // Standing a while: the head turns well over a shoulder at some point, smoothly.
  w.moving = false;
  w.speed = 0;
  let maxYaw = 0, prev = null;
  for (let i = 0; i < 60 * 14; i++) {
    stepAnim(S, w, 1 / 60);
    const yaw = poseOf(S, o).headYaw;
    if (prev !== null) assert.ok(Math.abs(yaw - prev) < 0.05, 'no snap');
    prev = yaw;
    maxYaw = Math.max(maxYaw, Math.abs(yaw));
  }
  assert.ok(maxYaw > 0.5, `look ${maxYaw}`);
  // Pedestrians keep the plain clips: no pelvis turn, no bank.
  const P = makeAnim(0.2);
  poseOf(stepAnim(P, { moving: true, speed: 1.4, stride: 0.3 }, 1 / 60), o);
  assert.equal(o.hipYaw, 0);
  assert.equal(o.bank, 0);
});

test('each walker has its own gait, the same every run, within natural limits', async () => {
  const { gaitOf, gaitLayer } = await import('../src/core/pedanim.js');
  assert.deepEqual(gaitOf(0.37), gaitOf(0.37));
  const swings = new Set();
  for (let i = 0; i < 40; i++) {
    const g = gaitOf(i / 40);
    swings.add(g.swing.toFixed(2));
    const o = gaitLayer(g, 1.1, walkClip(1.1, makePose()));
    for (const k of POSE_KEYS) assert.ok(Number.isFinite(o[k]), k);
    assert.ok(Math.abs(o.armL) < 0.6 && Math.abs(o.lean) < 0.12 && Math.abs(o.roll) < 0.07, 'no extreme pose');
  }
  assert.ok(swings.size > 25, 'arm swing differs between walkers');
  // Two walkers on the same step now look different.
  const a = poseOf(Object.assign(makeAnim(0.1), { move: 1, phase: 1 }), makePose());
  const b = poseOf(Object.assign(makeAnim(0.6), { move: 1, phase: 1 }), makePose());
  assert.notEqual(a.armL.toFixed(3), b.armL.toFixed(3));
});

test('eye level: the hero\'s own body loses its head, turns with the look and its hands rise into view at a run', async () => {
  const { eyeBody, EYE_BACK, updatePersonMesh } = await import('../src/render/personmesh.js');
  const { makeAnim, stepAnim, poseOf, makePose } = await import('../src/core/pedanim.js');
  const pose = (eye, speed) => {
    const S = makeAnim(0.3);
    S.hero = true;
    S.eye = eye;
    const w = { moving: speed > 0, speed, stride: 0, heading: 0, pheading: 0 };
    for (let i = 0; i < 240; i++) { w.stride = (w.stride + (speed / 60 / 1.5) * Math.PI * 2) % (Math.PI * 2); stepAnim(S, w, 1 / 60); }
    return poseOf(S, makePose());
  };
  // Standing: the arms as in the chase view (nothing waved in front of the eye), the head's own turns dropped.
  const still = pose(true, 0), stillChase = pose(false, 0);
  assert.equal(still.armL, stillChase.armL);
  assert.equal(still.elbowR, stillChase.elbowR);
  assert.equal(still.headYaw, 0);
  // Running: the forearms carry higher than in the chase view, within a jog's range; the chest more upright.
  const run = pose(true, 5), runChase = pose(false, 5);
  assert.ok(run.armL + run.armR > runChase.armL + runChase.armR);
  assert.ok(run.elbowL > 1.2 && run.elbowL < 2.2);
  assert.ok(pose(true, 1.4).elbowL > pose(false, 1.4).elbowL, 'a walk bends the elbows more than in the chase view');
  assert.ok(Math.abs(run.lean) < Math.abs(runChase.lean));
  for (const k of POSE_KEYS) assert.ok(Number.isFinite(run[k]), k);

  const m = createPersonMesh(PERSON_PALETTES[0]);
  const P = m.userData.person;
  const w = { x: 10, z: 5, px: 10, pz: 5, heading: 0, pheading: 0, moving: false, speed: 0, stride: 0 };
  updatePersonMesh(m, w, 1);
  eyeBody(m, true, Math.PI / 2); // looking toward +z while the body faced +x
  assert.ok(P.head.scale.x < 0.01, 'the head is out of the view');
  assert.ok(Math.abs(m.rotation.y + Math.PI / 2) < 1e-9, 'the body turns with the look');
  assert.ok(Math.abs(m.position.x - 10) < 1e-9 && Math.abs(m.position.z - (5 - EYE_BACK)) < 1e-9, 'the body stands behind the eye');
  assert.equal(P.anim.eye, true);
  updatePersonMesh(m, w, 1);
  eyeBody(m, false, 0);
  assert.equal(P.head.scale.x, 1);
  assert.equal(P.anim.eye, false);
  assert.ok(Math.abs(m.position.z - 5) < 1e-9);
});

test('street life: scrolling, a selfie and a dance are finite pose layers; only phone people scroll, the hero never', async () => {
  const { makeAnim, stepAnim, poseOf, makePose, vibeLayer, scrollLayer, selfieLayer, danceLayer, dancer, POSE_KEYS } = await import('../src/core/pedanim.js');
  const o = makePose();
  for (const layer of [scrollLayer, selfieLayer, danceLayer]) {
    for (let t = 0; t < 12; t += 0.37) {
      for (const k of POSE_KEYS) o[k] = 0;
      layer(o, 1, t, 0.3);
      for (const k of POSE_KEYS) assert.ok(Number.isFinite(o[k]) && Math.abs(o[k]) < 3, `${layer.name} ${k} ${o[k]}`);
      assert.ok(o.kneeL <= 0 && o.kneeR <= 0, 'knees never bend forward');
    }
  }
  // Waiting at the curb with a phone: the head goes down to it and the right hand comes up.
  const settle = (S, w) => { for (let i = 0; i < 240; i++) stepAnim(S, w, 1 / 60); return poseOf(S, makePose()); };
  const wait = { moving: false, speed: 0, stride: 0, act: 'wait' };
  const plain = makeAnim(0.9);
  assert.equal(dancer(0.9), false);
  const base = settle(plain, wait);
  const phone = makeAnim(0.9);
  phone.phone = true;
  phone.t = 0;
  const scroll = settle(phone, wait);
  assert.ok(scroll.elbowR > base.elbowR + 0.8 && scroll.head < base.head - 0.15, 'scrolling: hand up, head down');
  // Without a phone one seed in three dances while waiting.
  let seed = 0.01;
  while (!dancer(seed)) seed += 0.01;
  const d = settle(makeAnim(seed), wait);
  assert.ok(d.elbowL > 0.4 && d.elbowR > 0.4, 'a dancer\'s arms are up');
  // The hero and a walker without a phone are untouched.
  const hero = makePose();
  const H = makeAnim(seed);
  H.hero = true; H.wait = 1; H.phone = true;
  for (const k of POSE_KEYS) hero[k] = 0;
  vibeLayer(H, hero);
  for (const k of POSE_KEYS) assert.equal(hero[k], 0);
});
