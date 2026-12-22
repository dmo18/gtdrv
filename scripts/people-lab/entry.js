// Browser harness for scripts/people-lab/run.mjs (People Lab): a line-up of
// pedestrian looks and the player under a studio sky, near and far bodies,
// face close-ups and the social clips. window.shot(name) draws one shot.
import * as THREE from 'three';
import { createPersonMesh, updatePersonMesh, PERSON_PALETTES, personGeometry, resolveLook } from '../../src/render/personmesh.js';
import { PLAYER_BASE } from '../../src/core/shopstock.js';
import { greetingOf, turnGesture, GREET_S, TURN_S } from '../../src/core/pedanim.js';

const qs = new URLSearchParams(location.search);
const W = +qs.get('w') || 1600, H = +qs.get('h') || 900;
const canvas = document.getElementById('c');
canvas.width = W; canvas.height = H;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfd9ec);
const hemi = new THREE.HemisphereLight(0xe4f1ff, 0x8a7f6a, 1.4);
const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
sun.position.set(3, 5, 2);
scene.add(hemi, sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshLambertMaterial({ color: 0xd8cdb4 }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
const camera = new THREE.PerspectiveCamera(30, W / H, 0.05, 500);

// One walker record per figure (entities/onfoot.js shape).
function walker(x, z, heading, act = null, speed = 0) {
  return { x, z, px: x, pz: z, y: 0, heading, pheading: heading, act, speed, vx: 0, vz: 0, life: 'ok', hitT: 0, fade: 0 };
}
const people = [];
function clear() {
  for (const p of people) scene.remove(p.mesh);
  people.length = 0;
}
function add(palette, x, z, heading, act, speed, steps = 90) {
  const mesh = createPersonMesh(palette);
  const w = walker(x, z, heading, act, speed);
  scene.add(mesh);
  w.moving = speed > 0;
  w.stride = 0;
  for (let i = 0; i < steps; i++) {
    if (speed > 0) w.stride = (w.stride + (speed / 60) * (Math.PI * 2 / 1.5)) % (Math.PI * 2);
    updatePersonMesh(mesh, w, 1);
  }
  people.push({ mesh, w });
  return mesh;
}
// A spread of looks: one of each archetype from the generated set plus the player.
const PICK = [qs.get('looks') ? qs.get('looks').split(',').map(Number) : [20, 23, 26, 29, 32, 35, 38, 41, 44, 47, 50, 54]][0];

const shots = {
  lineup(far = false) {
    clear();
    const n = PICK.length + 1;
    const all = [PLAYER_BASE, ...PICK.map((i) => PERSON_PALETTES[i])];
    all.forEach((p, i) => {
      const m = add(p, 0, (i - (n - 1) / 2) * 0.9, 0.45, null, 0);
      if (far) m.userData.person.lod.levels[0].distance = 1e9;
    });
    camera.fov = 30;
    camera.position.set(14.5, 1.6, 0);
    camera.lookAt(0, 0.95, 0);
  },
  lineupFar() { shots.lineup(true); },
  // The body's build, large: one look (?body=<index>) standing from the
  // front, three-quarter and behind, at a walk and a run from the side, and
  // from behind at three-quarter. `far` shows the coarse body the same way.
  body(far = false) {
    clear();
    const look = PERSON_PALETTES[+(qs.get('body') || 21)];
    [0, 0.75, Math.PI, Math.PI / 2, Math.PI / 2, 0.75 - Math.PI].forEach((t, c) => {
      const m = add(look, 0, (c - 2.5) * 0.95, t, null, c === 3 ? 1.4 : c === 4 ? 5 : 0, c === 3 ? 100 : 97);
      if (far) m.userData.person.lod.levels[0].distance = 1e9;
    });
    camera.fov = 16.5;
    camera.position.set(7.4, 1.25, 0);
    camera.lookAt(0, 0.94, 0);
  },
  bodyFar() { shots.body(true); },
  // Portraits: five pedestrians' heads close up (?body=<first look>), for the faces.
  bodyHeads() {
    clear();
    const first = Number(new URLSearchParams(location.search).get('body') || 0);
    const hat = new URLSearchParams(location.search).get('hat'); // ?hat=cap|beanie: the player in that hat first
    for (let i = 0; i < 5; i++) add(hat && i < 2 ? { ...PLAYER_BASE, hairStyle: i ? 'beanie' : hat, shirt: 0xff5e5b, outfit: 'hoodie' } : PERSON_PALETTES[(first + i) % PERSON_PALETTES.length], 0, (i - 2) * 0.25, 0.35 + (i - 2) * 0.12, null, 0);
    camera.fov = 14;
    camera.position.set(1.9, 1.66, 0);
    camera.lookAt(0, 1.6, 0);
  },
  // Street life: scrolling on the walk, scrolling, a selfie and two dances at the curb (?body=<first look>).
  bodyVibes() {
    clear();
    const first = Number(new URLSearchParams(location.search).get('body') || 0);
    const pick = (phone, k) => { let n = 0; for (let i = 0; i < 200; i++) { const p = PERSON_PALETTES[(first + i) % PERSON_PALETTES.length]; if (!!resolveLook(p).phone === phone && n++ === k) return p; } return PERSON_PALETTES[0]; };
    const put = (p, z, act, speed, seed, t) => { const m = add(p, 0, z, 0.5, act, speed, 0); const P = m.userData.person; P.anim.seed = seed; P.anim.t = t; const w = walker(0, z, 0.5, act, speed); w.moving = speed > 0; for (let i = 0; i < 90; i++) { w.stride = (i * 0.07) % 6.283; updatePersonMesh(m, w, 1); } };
    put(pick(true, 0), -1.6, 'walk', 1.4, 0.6, 3);
    put(pick(true, 1), -0.8, 'wait', 0, 0.2, 1);
    put(pick(true, 2), 0, 'wait', 0, 0.0, 6.5);
    put(pick(false, 0), 0.8, 'wait', 0, 0.01, 0.3);
    put(pick(false, 1), 1.6, 'wait', 0, 0.02, 4.4);
    camera.fov = 19;
    camera.position.set(6.2, 1.3, 0);
    camera.lookAt(0, 0.98, 0);
  },
  heads() {
    clear();
    const all = [PLAYER_BASE, ...PICK.slice(0, 3).map((i) => PERSON_PALETTES[i])];
    all.forEach((p, i) => add(p, 0, (i - 1.5) * 0.3, 0.35, null, 0));
    camera.fov = 22;
    camera.position.set(1.9, 1.67, 0);
    camera.lookAt(0, 1.63, 0);
  },
  faces() {
    clear();
    const all = [PLAYER_BASE, ...PICK.slice(0, 7).map((i) => PERSON_PALETTES[i])];
    all.forEach((p, i) => add(p, 0, (i - 3.5) * 0.34, 0.3, null, 0));
    camera.fov = 30;
    camera.position.set(3.2, 1.68, 0);
    camera.lookAt(0, 1.6, 0);
  },
  // Chatting pairs, each caught in one social clip (people v2: on with --v2).
  pairs() {
    clear();
    // A chat start for each wanted moment: [label, chat0 test, seconds into the chat].
    const find = (test) => { for (let c = 45; c < 120; c += 0.137) if (test(c)) return c; return 60; };
    const into = (k) => GREET_S + TURN_S * k + 2.2;
    const want = [
      ['shake', find((c) => greetingOf(c) === 'shake'), 1.5],
      ['hug', find((c) => greetingOf(c) === 'hug'), 1.5],
      ['point', find((c) => turnGesture(c, 2.2, 0) === 'point'), into(0)],
      ['laugh', find((c) => turnGesture(c, 1.2, 1) === 'laugh' && turnGesture(c, 1.2, 0) === 'shrug'), GREET_S + 1.2],
      ['wave', 80, 80 - 1.0],
    ];
    want.forEach(([, c0, e], i) => {
      const z = (i - (want.length - 1) / 2) * 1.9;
      const looks = [PICK[(i * 2) % PICK.length], PICK[(i * 2 + 5) % PICK.length]];
      for (const role of [0, 1]) {
        const mesh = createPersonMesh(PERSON_PALETTES[looks[role]]);
        const dx = role === 0 ? -0.45 : 0.45;
        const w = walker(0, z + dx, role === 0 ? Math.PI / 2 : -Math.PI / 2, 'chat', 0);
        Object.assign(w, { chat0: c0, timer: c0, chatRole: role, chatMate: true });
        scene.add(mesh);
        const steps = Math.round(e * 60);
        for (let k = 0; k < steps; k++) {
          w.timer = c0 - (k + 1) / 60;
          updatePersonMesh(mesh, w, 1);
        }
        people.push({ mesh, w });
      }
    });
    const v = qs.get('view') || 'side';
    camera.fov = 34;
    if (v === 'side') camera.position.set(9.5, 2.1, 0);
    else if (v === 'top') camera.position.set(0.01, 14, 0);
    else camera.position.set(7.5, 2.4, -6);
    camera.lookAt(0, 1.0, 0);
  },
  social() {
    clear();
    const acts = (qs.get('acts') || 'chat,chat,wait,sit,idle,walk').split(',');
    acts.forEach((a, i) => {
      const z = (i - (acts.length - 1) / 2) * 1.6;
      add(PERSON_PALETTES[PICK[i % PICK.length]], 0, z - 0.45, a === 'walk' ? 0.4 : Math.PI / 2 - 0.5, a === 'walk' ? null : a, a === 'walk' ? 1.4 : 0, 37);
      add(PERSON_PALETTES[PICK[(i + 5) % PICK.length]], 0, z + 0.45, a === 'walk' ? 0.4 : -Math.PI / 2 + 0.5, a === 'walk' ? null : a, a === 'walk' ? 1.4 : 0, 71);
    });
    camera.fov = 32;
    camera.position.set(11, 2.4, 0);
    camera.lookAt(0, 0.9, 0);
  },
};
window.shotNames = Object.keys(shots);
window.shot = (name) => {
  shots[name]();
  if (name.startsWith('body')) camera.updateProjectionMatrix(); // the other shots keep the 30 degree lens they were approved with
  renderer.render(scene, camera);
  return true;
};
window.stats = () => {
  const out = {};
  for (const i of [0, ...PICK]) {
    const p = i === 0 ? PLAYER_BASE : PERSON_PALETTES[i];
    out[i === 0 ? 'player' : 'look' + i] = [personGeometry(p, 0).userData.triangles, personGeometry(p, 1).userData.triangles];
  }
  return out;
};
window.__ready = true;
