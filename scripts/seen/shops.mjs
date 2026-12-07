// Shop interiors, looked at (docs/DESIGN_SB.md D2): each walk-in place is
// entered on foot and photographed from the room camera at the door, at the
// counter and turned toward the display, at the size given (--size).
// Checked: the room stays under its triangle budget, no new shader program
// compared with the street, the shop HUD is clean (no FIRE, SWAP, RUN, LOCK,
// minimap) and ENTER is lit at the counter.
// Pictures: docs/preview/seen-shops-<W>x<H>-<shop>-<view>.png.
export const item = 'shops';

const MAX_ROOM_TRIANGLES = 15000, MAX_PROGRAMS = 60;

export async function run(h) {
  const page = h.page;
  const tag = h.size.join('x');
  await h.steps(90, 10);
  await page.evaluate(() => {
    const g = window.__rw;
    if (g.player.mode !== 'foot') { g.input.press('enter'); g.__tick(60, 8); g.input.release('enter'); g.__tick(10, 5); }
  });
  await h.steps(30, 6);
  const places = await page.evaluate(() => window.__rw.interiors.places.map((p) => ({ id: p.id, door: p.door, frame: p.frame })));
  const numbers = { places: places.length };
  const problems = [];
  const need = (ok, what) => { if (!ok) problems.push(what); return ok; };
  const programsStreet = (await h.budget()).programs;
  numbers.programsStreet = programsStreet;
  // Where a local (u, v) point of a room is in the world.
  const wpt = (f, u, v) => ({ x: f.ox + f.tx * u - f.nx * v, z: f.oz + f.tz * u - f.nz * v });
  const hud = () => page.evaluate(() => {
    const vis = (sel) => {
      const e = document.querySelector(sel);
      if (!e) return false;
      const r = e.getBoundingClientRect(), s = getComputedStyle(e);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05;
    };
    const enter = document.querySelector('.rw-enter');
    const tag = document.querySelector('.rw-shophud-tag');
    const tr = tag ? tag.getBoundingClientRect() : null;
    return {
      fire: vis('.rw-fire'), lock: vis('.rw-lock'), swap: vis('.rw-a-swap'), run: vis('.rw-a-run'), more: vis('.rw-more'),
      minimap: vis('.rw-minimap, canvas.rw-mini'), enterLit: !!enter && vis('.rw-enter') && !enter.classList.contains('rw-dim'),
      prompt: (document.querySelector('.rw-prompt:not(.rw-none)') || {}).textContent || '',
      tag: tr && tr.x > -100 && tr.x < innerWidth ? (tag.textContent + ' @' + Math.round(tr.x) + ',' + Math.round(tr.y)) : '',
    };
  });
  for (const pl of places) {
    const n = (numbers[pl.id] = {});
    await h.at(pl.door.x + pl.frame.nx * 1.5, pl.door.z + pl.frame.nz * 1.5, Math.atan2(-pl.frame.nz, -pl.frame.nx));
    const ok = await page.evaluate((id) => window.__rw.interiors.enter(id), pl.id);
    if (!need(ok, pl.id + ': entered')) continue;
    await h.steps(30, 3);
    const b = await h.budget();
    n.triangles = await page.evaluate(() => window.__rw.interiors.mesh.stats.triangles);
    n.draws = await page.evaluate(() => window.__rw.interiors.mesh.stats.draws);
    n.callsInside = b.calls;
    n.programsInside = b.programs;
    need(n.triangles <= MAX_ROOM_TRIANGLES, pl.id + ': ' + n.triangles + ' room triangles');
    need(b.programs <= MAX_PROGRAMS && b.programs <= programsStreet + 1, pl.id + ': ' + b.programs + ' programs inside (street ' + programsStreet + ')');
    const hIn = await hud();
    need(!hIn.fire && !hIn.lock && !hIn.swap && !hIn.run && !hIn.minimap, pl.id + ': combat and driving HUD hidden inside ' + JSON.stringify(hIn));
    console.log(pl.id, 'door tag:', hIn.tag || 'off screen');
    await h.shot(tag + '-' + pl.id + '-door');
    // At the counter, facing it.
    const cust = await page.evaluate(() => window.__rw.interiors.layout.customer);
    const c = wpt(pl.frame, cust.u, cust.v);
    await page.evaluate(([x, z, hd]) => {
      const g = window.__rw, w = g.player.walker;
      w.x = w.px = g.player.x = x; w.z = w.pz = g.player.z = z; w.heading = w.pheading = hd;
      g.snapCam();
    }, [c.x, c.z, Math.atan2(-pl.frame.nz, -pl.frame.nx)]);
    await h.steps(40, 4);
    const hC = await hud();
    n.counterPrompt = hC.prompt ? 1 : 0;
    need(hC.enterLit, pl.id + ': ENTER lit at the counter');
    need(/Tap ENTER/.test(hC.prompt), pl.id + ': counter prompt shown (' + hC.prompt + ')');
    await h.shot(tag + '-' + pl.id + '-counter');
    // Over by the left wall (the paint wall, the shelves, the rail): the room camera looks along it.
    const side = { showroom: [-4.6, 3.0], gear: [-2.6, 2.4], clothing: [-2.4, 2.4] }[pl.id] || [0, 3];
    const m = wpt(pl.frame, side[0], side[1]);
    await page.evaluate(([x, z, hd]) => {
      const g = window.__rw, w = g.player.walker;
      w.x = w.px = g.player.x = x; w.z = w.pz = g.player.z = z; w.heading = w.pheading = hd;
      g.snapCam();
    }, [m.x, m.z, Math.atan2(-pl.frame.nz, -pl.frame.nx) - 0.7]);
    await h.steps(40, 4);
    await h.shot(tag + '-' + pl.id + '-side');
    await page.evaluate(() => { window.__rw.interiors.leave(true); });
    await h.steps(20, 4);
    const hOut = await hud();
    need(hOut.minimap, pl.id + ': minimap back on the street');
  }
  // The showroom at night: the windows go dark, the room keeps its own light.
  const sr = places.find((p) => p.id === 'showroom');
  if (sr) {
    await page.evaluate(() => window.__rw.daynight.setHour(22.5));
    await h.at(sr.door.x + sr.frame.nx * 1.5, sr.door.z + sr.frame.nz * 1.5, Math.atan2(-sr.frame.nz, -sr.frame.nx));
    await page.evaluate(() => window.__rw.interiors.enter('showroom'));
    await h.steps(30, 3);
    numbers.programsNight = (await h.budget()).programs;
    need(numbers.programsNight <= programsStreet + 1, 'night: ' + numbers.programsNight + ' programs');
    await h.shot(tag + '-showroom-night');
    await page.evaluate(() => { window.__rw.interiors.leave(true); window.__rw.daynight.setHour(13); });
  }
  if (problems.length) console.log('shops problems:\n  ' + problems.join('\n  '));
  return { numbers: flat(numbers), pass: problems.length === 0 };
}

function flat(o, pre = '', out = {}) {
  for (const [k, v] of Object.entries(o)) {
    if (v && typeof v === 'object') flat(v, pre + k + '.', out);
    else if (typeof v === 'number') out[pre + k] = v;
  }
  return out;
}
