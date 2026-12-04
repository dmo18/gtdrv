// Props quarters at the start place: how many are drawn, their bounds, and
// the draw calls of one frame. Run: node scripts/props-cull.mjs [--map=miami]
// (after npm run build). Used to prove the PROPS_R culling (render/realcity.js).
import { openGame } from './seen.mjs';

const map = (process.argv.find((a) => a.startsWith('--map=')) || '').slice(6) || undefined;
const h = await openGame(map ? { map } : {});
await h.steps(120, 10);
const out = await h.page.evaluate(() => {
  const g = window.__rw;
  g.draw(1, 1 / 60);
  const cam = g.camera.position;
  let total = 0, on = 0, wide = 0, widest = 0, tris = 0;
  g.scene.traverse((o) => {
    if (o.name !== 'props' || !o.isMesh) return;
    let shown = o.visible;
    for (let p = o.parent; p && shown; p = p.parent) shown = p.visible;
    const bb = o.geometry.boundingBox, w = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    total++;
    if (w > widest) widest = w;
    if (w > 200) wide++;
    if (shown) { on++; const dr = o.geometry.drawRange; tris += Math.min(dr.count, o.geometry.index.count) / 3; }
  });
  g.draw(1, 1 / 60);
  const info = g.renderer.info;
  return { camera: [Math.round(cam.x), Math.round(cam.z)], propsQuarters: total, shown: on, widerThan200m: wide, widestMeters: Math.round(widest), propsTriangles: Math.round(tris), calls: info.render.calls, triangles: info.render.triangles, programs: info.programs.length };
});
console.log(JSON.stringify(out));
await h.close();
