// People v2 (characters workstream): before and after pictures in the
// running game on South Beach, the same staged figures and cameras both ways.
//   npm run seen -- people                 the game as it is
//   npm run seen -- people --people=v2     the People v2 lab style (core/peoplestyle.js)
// Pictures: docs/preview/seen-people-<v1|v2>-<name>.png
//   - close: five pedestrians at on-foot camera distance (faces, clothes, hands);
//   - pairs: chatting pairs caught mid handshake, hug, point, laugh and wave;
//   - street: walkers and pairs at the chase camera's distance.
// Numbers: triangles and draw calls of the close scene.
import { join } from 'node:path';
import { greetingOf, turnGesture, GREET_S } from '../../src/core/pedanim.js';

export const item = 'people';

export async function run(h) {
  const page = h.page;
  const tag = h.flags && h.flags.people === 'v2' ? 'v2' : 'v1';
  const pic = (name) => join(process.cwd(), `docs/preview/seen-people-${tag}-${name}.png`);
  const numbers = {};
  const od = await page.evaluate(() => { const s = window.__rw.city.spawn; return { x: s.x, z: s.z, h: s.heading || 0 }; });
  await h.at(od.x, od.z, od.h);
  await h.steps(120, 20);

  const shot = async (name, list, c, settle = 120) => {
    await page.evaluate(([list, settle]) => {
      const g = window.__rw, p = g.player, hd = p.walker && p.mode === 'foot' ? p.walker.heading : p.vehicle ? p.vehicle.heading : 0;
      const fx = Math.cos(hd), fz = Math.sin(hd);
      window.__pp = { x: p.x, z: p.z, fx, fz };
      if (list) g.peds.stage(list.map((it) => ({ ...it, x: p.x + fx * it.f - fz * it.r, z: p.z + fz * it.f + fx * it.r, heading: hd + (it.turn || 0) })));
      g.draw(1, 1 / 60);
      for (let i = 0; i < settle; i++) g.peds.render(1);
    }, [list, settle]);
    const info = await page.evaluate(([c]) => {
      const g = window.__rw, o = window.__pp;
      g.draw(1, 1 / 60);
      const at = (f, r) => [o.x + o.fx * f - o.fz * r, o.z + o.fz * f + o.fx * r];
      const [cx, cz] = at(c.cf, c.cr), [tx, tz] = at(c.tf, c.tr);
      g.camera.position.set(cx, c.cy, cz);
      g.camera.lookAt(tx, c.ty, tz);
      g.camera.updateMatrixWorld(true);
      if (g.renderFrame) g.renderFrame(1 / 60);
      else g.renderer.render(g.scene, g.camera);
      const r = g.renderer.info.render;
      return { calls: r.calls, triangles: r.triangles };
    }, [c]);
    const path = pic(name);
    // The game view alone: the HUD is not part of a look comparison.
    await page.addStyleTag({ content: '* { visibility: hidden !important; } canvas { visibility: visible !important; }' });
    await page.screenshot({ path });
    h.pics.push(path);
    return info;
  };

  // Behind the car, the camera looking back down the street with the sun
  // behind it (faces lit), the figures turned toward it. Offsets are along
  // the view: F meters away, r to the right of it.
  const F0 = Number((h.flags && h.flags.front) || -7.5), D = Math.sign(F0) || 1;
  const T = D > 0 ? Math.PI : 0;
  const F = Math.abs(F0);
  // View coordinates (a ahead, b right as the camera sees it) to the car's (f, r).
  // The scene stands SIDE meters to the right of the car's line (off the road).
  const SIDE = Number((h.flags && h.flags.side) || 5.5);
  const V = (it) => ({ ...it, f: D * it.f, r: D * (it.r + SIDE) });
  const C = (c) => ({ ...c, cf: D * c.cf, cr: D * (c.cr + SIDE), tf: D * c.tf, tr: D * (c.tr + SIDE) });
  const RIGHT = D > 0 ? Math.PI / 2 : -Math.PI / 2; // turned to the view's right
  const close = await shot('close', ([
    { f: F + 0.2, r: -1.7, act: 'idle', look: 41, turn: T + 0.35 },
    { f: F, r: -0.85, act: 'wait', look: 23, turn: T + 0.15 },
    { f: F + 0.15, r: 0, act: 'idle', look: 33, turn: T },
    { f: F, r: 0.85, act: 'idle', look: 44, turn: T - 0.15 },
    { f: F + 0.2, r: 1.7, act: 'idle', look: 50, turn: T - 0.35 },
  ]).map(V), C({ cf: F - 3.1, cr: 0, cy: 1.62, tf: F, tr: 0, ty: 1.3 }));
  await shot('faces', null, C({ cf: F - 1.25, cr: 0, cy: 1.66, tf: F, tr: 0, ty: 1.58 }), 0);
  numbers.closeCalls = close.calls;
  numbers.closeTriangles = close.triangles;

  // Chat starts that give each greeting, and a turn with a laugh.
  const find = (test) => { for (let c = 45; c < 120; c += 0.137) if (test(c)) return +c.toFixed(3); return 60; };
  // A pair stands across the view (role 0 on the left facing right), at f ahead.
  const pair = (r, f, c0, e, looks) => [0, 1].map((role) => ({
    f, r: r + (role ? 0.45 : -0.45), act: 'chat', look: looks[role], turn: role ? -RIGHT : RIGHT,
    chat0: c0, timer: c0 - e, chatRole: role, chatMate: true,
  }));
  const shake = find((c) => greetingOf(c) === 'shake'), hug = find((c) => greetingOf(c) === 'hug');
  const laugh = find((c) => turnGesture(c, 1.2, 1) === 'laugh');
  const point = find((c) => turnGesture(c, 2.2, 0) === 'point');
  const pairs = [
    ...pair(-3.3, F + 1.2, shake, 1.5, [23, 30]),
    ...pair(-1.1, F + 1.6, hug, 1.5, [27, 41]),
    ...pair(1.1, F + 1.2, laugh, GREET_S + 1.2, [36, 47]),
    ...pair(3.3, F + 1.6, point, GREET_S + 2.2, [52, 38]),
  ];
  await shot('pairs', pairs.map(V), C({ cf: F - 4.2, cr: 0, cy: 1.9, tf: F + 1.4, tr: 0, ty: 1.05 }), 60);
  // The chase camera's distance: the pairs and walkers about 9 m from the camera.
  const walkers = [0, 1, 2, 3].map((i) => ({ f: F + 4.5, r: -3.2 + i * 2.1, act: 'walk', speed: 1.4, look: 24 + i * 7, turn: i & 1 ? RIGHT : -RIGHT }));
  await shot('street', [...pairs, ...walkers].map(V), C({ cf: F - 7.5, cr: 0.5, cy: 2.4, tf: F + 2, tr: 0, ty: 1.0 }), 60);
  await page.evaluate(() => window.__rw.peds.stage([]));
  return { numbers, pass: true };
}
