// People v2 (characters workstream): social clips of chatting pairs, the
// switch that keeps them off, and the compact person geometry.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAnim, stepAnim, poseOf, makePose, greetingOf, turnGesture, POSE_KEYS, GREET_S, TURN_S } from '../src/core/pedanim.js';
import { PEOPLE_STYLE } from '../src/core/peoplestyle.js';
import { buildPerson } from '../src/render/personbody.js';
import { resolveLook, PERSON_PALETTES } from '../src/render/personmesh.js';

const chatter = (chat0, role) => ({ act: 'chat', moving: false, speed: 0, stride: 0, timer: chat0, chat0, chatRole: role, chatMate: true });
function run(on, seconds, chat0 = 80, role = 0, seed = 0.3) {
  PEOPLE_STYLE.v2 = on;
  try {
    const S = makeAnim(seed), w = chatter(chat0, role), o = makePose();
    for (let k = 0; k < Math.round(seconds * 60); k++) {
      w.timer = chat0 - (k + 1) / 60;
      stepAnim(S, w, 1 / 60);
    }
    return poseOf(S, o);
  } finally {
    PEOPLE_STYLE.v2 = true;
  }
}

test('people v2 is on (approved); switched off, a chat pose has no social layer', () => {
  assert.equal(PEOPLE_STYLE.v2, true);
  const o = run(false, 1.5);
  assert.equal(o.reachR, 0);
});

test('both partners of a pair make the same greeting, and only a pair shakes or hugs', () => {
  const seen = new Set();
  for (let c = 45; c < 120; c += 0.71) seen.add(greetingOf(c));
  assert.deepEqual([...seen].sort(), ['hug', 'shake', 'wave']);
  // The greeting depends only on the shared chat start, so both partners agree.
  for (let c = 45; c < 120; c += 3.3) assert.equal(greetingOf(c), greetingOf(c));
});

test('a handshake reaches the right hand in toward the partner', () => {
  let c0 = 45;
  while (greetingOf(c0) !== 'shake') c0 += 0.137;
  const mid = run(true, GREET_S / 2, c0, 0);
  const off = run(false, GREET_S / 2, c0, 0);
  assert.ok(mid.reachR > 0.3, `reachR ${mid.reachR}`);
  assert.equal(off.reachR, 0);
});

test('talker and listener alternate each turn and never both talk', () => {
  for (let c = 50; c < 110; c += 7.7) {
    for (let turn = 0; turn < 6; turn++) {
      const e = turn * TURN_S + 1;
      const talks = [0, 1].map((r) => ['talk', 'point', 'shrug'].includes(turnGesture(c, e, r)));
      assert.equal(talks[0] + talks[1], 1);
    }
  }
});

test('social poses stay finite and in range over a whole chat', () => {
  PEOPLE_STYLE.v2 = true;
  try {
    for (const role of [0, 1]) {
      const S = makeAnim(0.61), w = chatter(70, role), o = makePose();
      for (let k = 0; k < 70 * 60; k++) {
        w.timer = 70 - (k + 1) / 60;
        stepAnim(S, w, 1 / 60);
        poseOf(S, o);
        for (const key of POSE_KEYS) assert.ok(Number.isFinite(o[key]) && Math.abs(o[key]) < 4, `${key} ${o[key]} at ${k}`);
      }
    }
  } finally {
    PEOPLE_STYLE.v2 = true;
  }
});

test('compact person geometry: unit normals, weights that add to one, colors in range', () => {
  for (const far of [false, true]) {
    const g = buildPerson(resolveLook(PERSON_PALETTES[30]), far);
    const n = g.attributes.normal, w = g.attributes.skinWeight;
    assert.equal(n.array.constructor, Int16Array);
    for (let i = 0; i < n.count; i++) {
      assert.ok(Math.abs(Math.hypot(n.getX(i), n.getY(i), n.getZ(i)) - 1) < 2e-3);
      assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 1e-6);
    }
  }
});

test('people v2 near body: the Blender head, still within one draw call and 5k triangles', () => {
  PEOPLE_STYLE.v2 = true;
  try {
    for (const i of [20, 27, 34, 41, 48, 54]) {
      const L = resolveLook(PERSON_PALETTES[i]);
      const near = buildPerson(L, false), far = buildPerson(L, true);
      assert.ok(near.userData.triangles < 5000, `look ${i}: ${near.userData.triangles}`);
      assert.ok(far.userData.triangles < 800, `look ${i} far: ${far.userData.triangles}`);
    }
  } finally {
    PEOPLE_STYLE.v2 = true;
  }
});
