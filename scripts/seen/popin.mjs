// Cars popping in and out of view (owner report 2026-12-10: "as you're
// driving down the street, you see cars appear and disappear, just
// glitching in and out of frame").
//
// Drives a long route at city speed after the quiet first minute, a draw
// and a sample every other step, and counts, for every moving or parked car
// (a real vehicle), the frames where it
//   appears   is drawn this frame, was not there (or not drawable) the
//             frame before, and stands in the picture within POP_M of the
//             camera with a clear line to it (a fade-in counts: a car
//             dissolving in the middle of the street is still a car that
//             was not there; the dissolve at the draw distance is not a
//             pop, so a car counts once over a quarter of it is drawn);
//   vanishes  was drawn and in the picture within POP_M last frame, with a
//             clear line to it, and is gone or hidden now.
// Also prints the static (instanced) curb and lot cars that turn up in view.
// Pass: no appear and no vanish events.
export const item = 'popin';

const POP_M = 150;

export async function run(h) {
  const page = h.page;
  const meters = h.quick ? 600 : 1500;
  const mph = Number(h.flags.mph) || 40;
  // Past the quiet first minute, so traffic is at its full count.
  await page.evaluate(() => { window.__rw.quietUntil = 0; });
  await h.steps(60 * 20, 6);
  await page.evaluate(([POP_M]) => {
    const g = window.__rw;
    const P = (g.__pop = { frames: 0, appear: 0, vanish: 0, staticAppear: 0, log: [], prev: new Map(), prevStatic: new Set() });
    const clip = [0, 0, 0, 0];
    const project = (x, y, z) => {
      const cam = g.camera, e = cam.matrixWorldInverse.elements, p = cam.projectionMatrix.elements;
      const vx = e[0] * x + e[4] * y + e[8] * z + e[12], vy = e[1] * x + e[5] * y + e[9] * z + e[13], vz = e[2] * x + e[6] * y + e[10] * z + e[14];
      clip[0] = p[0] * vx + p[8] * vz; clip[1] = p[5] * vy + p[9] * vz; clip[3] = -vz;
      return clip;
    };
    const inView = (x, z) => {
      const c = project(x, 0.7, z);
      return c[3] > 1 && Math.abs(c[0]) < c[3] && Math.abs(c[1]) < c[3];
    };
    const col = g.collision;
    const clearLine = (x, z) => !col || !col.lineClear || col.lineClear(g.camera.position.x, g.camera.position.z, x, z);
    // Who took a car away (printed with a vanish).
    const stacks = new Map();
    const rm = g.removeVehicle;
    g.removeVehicle = function (v) {
      if (v && v.kind === 'car') stacks.set(v.id, String(new Error().stack).split('\n').slice(2, 5).map((l) => l.trim().replace(/\(.*\//, '(')).join(' < '));
      return rm.apply(this, arguments);
    };
    const kindOf = (v) => (v.traffic ? 'traffic' : v.parked ? 'parked' : v.ai ? 'ai' : 'other');
    P.sample = () => {
      const cam = g.camera, own = g.player.vehicle;
      const now = new Map();
      P.frames++;
      for (const v of g.vehicles) {
        if (v.kind !== 'car' || !v.mesh || v === own) continue;
        const ud = v.mesh.userData;
        const d = Math.hypot(v.x - cam.position.x, v.z - cam.position.z);
        const drawable = v.mesh.visible && v.mesh.parent != null && (ud.fadeNow === undefined || ud.fadeNow > 0.26);
        const seen = drawable && d < POP_M && inView(v.x, v.z) && clearLine(v.x, v.z);
        now.set(v.id, { seen, drawable, kind: kindOf(v), spec: v.spec.id, d, x: v.x, z: v.z, vis: v.mesh.visible ? 1 : 0, fade: ud.fadeNow === undefined ? -1 : +ud.fadeNow.toFixed(2) });
        const was = P.prev.get(v.id);
        if (seen && (!was || !was.drawable) && P.frames > 1) {
          P.appear++;
          if (P.log.length < 80) P.log.push({ f: P.frames, ev: 'appear', kind: kindOf(v), spec: v.spec.id, d: +d.toFixed(1), new: !was, moved: was ? +Math.hypot(v.x - was.x, v.z - was.z).toFixed(1) : -1, vis: was ? was.vis : -1, fade: was ? was.fade : -1, role: v.role || '' });
        }
      }
      for (const [id, w] of P.prev) {
        if (!w.seen) continue;
        const n = now.get(id);
        if (n && n.drawable) continue;
        P.vanish++;
        if (P.log.length < 80) P.log.push({ f: P.frames, ev: 'vanish', kind: w.kind, spec: w.spec, d: +w.d.toFixed(1), removed: !n, by: n ? '' : stacks.get(id) || '' });
      }
      P.prev = now;
      const st = new Set();
      const scan = (o) => {
        if (!o.isInstancedMesh || !o.visible || !o.count || /wheel/.test(o.name)) return;
        const a = o.instanceMatrix.array;
        for (let i = 0; i < o.count; i++) {
          const x = a[i * 16 + 12], z = a[i * 16 + 14];
          const key = Math.round(x * 4) + ':' + Math.round(z * 4);
          st.add(key);
          if (P.frames > 1 && !P.prevStatic.has(key)) {
            const d = Math.hypot(x - cam.position.x, z - cam.position.z);
            const mu = o.material.userData || {};
            const cover = mu.rwFadeFar ? Math.max(0, Math.min(1, (mu.rwFadeFar - d) / mu.rwFadeBand)) : 1;
            if (d < POP_M && cover > 0.26 && inView(x, z) && clearLine(x, z)) {
              P.staticAppear++;
              if (P.log.length < 80) P.log.push({ f: P.frames, ev: 'static', spec: o.name, d: +d.toFixed(1) });
            }
          }
        }
      };
      for (const root of g.scene.children) if (/^(lotcars|curbcars)/.test(root.name)) root.traverse(scan);
      P.prevStatic = st;
    };
  }, [POP_M]);
  const route = await h.routeAhead(meters);
  const r = await page.evaluate(([route, mph]) => {
    const g = window.__rw, v = g.player.vehicle, P = g.__pop;
    const target = mph * 0.44704;
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    let i = 0, steps = 0, dist = 0, px = v.x, pz = v.z;
    while (i < route.length && steps < 60 * 240) {
      const p = route[i];
      if (Math.hypot(p.x - v.x, p.z - v.z) < 6) { i++; continue; }
      let d = Math.atan2(p.z - v.z, p.x - v.x) - v.heading;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      src.steer = Math.max(-1, Math.min(1, d * 2));
      const sp = Math.hypot(v.vx || 0, v.vz || 0) || Math.abs(v.speed || 0);
      src.throttle = sp < target ? 1 : 0;
      src.brake = sp > target * 1.15 ? 1 : 0;
      g.step(1 / 60);
      if (steps % 3 === 1) {
        g.draw(1, 1 / 20);
        P.sample();
      }
      dist += Math.hypot(v.x - px, v.z - pz); px = v.x; pz = v.z;
      steps++;
    }
    src.steer = src.throttle = src.brake = 0;
    return { meters: Math.round(dist), frames: P.frames, appear: P.appear, vanish: P.vanish, staticAppear: P.staticAppear, log: P.log };
  }, [route, mph]);
  for (const l of r.log) console.log(JSON.stringify(l));
  const numbers = { meters: r.meters, frames: r.frames, appear: r.appear, vanish: r.vanish, staticAppear: r.staticAppear };
  return { numbers, pass: r.meters >= meters * 0.7 && r.appear === 0 && r.vanish === 0 };
}
