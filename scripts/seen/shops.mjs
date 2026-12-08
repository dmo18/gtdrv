// Shop interiors, looked at (docs/DESIGN_SB.md D2): each walk-in place is
// entered on foot and photographed from the room camera at the door, at the
// counter and turned toward the display, at the size given (--size).
// Checked: the room stays under its triangle budget, no new shader program
// compared with the street, the shop HUD is clean (no FIRE, SWAP, RUN, LOCK,
// minimap) and ENTER is lit at the counter.
// Pictures: docs/preview/seen-shops-<W>x<H>-<shop>-<view>.png.
// Owner feedback 2026-12-08, proven here too: in each room the player walks
// with the stick from the door to the counter, to the car on show and back
// out of the door in a few seconds each, the camera never inside a solid;
// the showroom panel draws a picture of every car (no new shader program),
// a picked car up close with its bars, the "how to use it" card after a buy,
// and the Tuning screen's sentence, bar and what changed after a buy.
export const item = 'shops';

const MAX_ROOM_TRIANGLES = 15000, MAX_PROGRAMS = 60;
const WALK_MAX_S = { counter: 8, show: 8, door: 8 }; // s of walking with the stick, at most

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
  const n2 = {};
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
  // Walk with the stick (camera relative) toward a world point until within r or the room changes.
  const walkTo = (to, r = 0.6, max = 900) => page.evaluate(([to, r, max]) => {
    const g = window.__rw, w = g.player.walker, it = g.interiors;
    const src = g.__shopsrc || (g.__shopsrc = g.input.addSource({ steer: 0, throttle: 0, moveX: 0, moveY: 0 }));
    const was = it.inside;
    let n = 0, camBad = 0;
    while (Math.hypot(to.x - w.x, to.z - w.z) > r && n < max && it.inside === was) {
      const dx = to.x - w.x, dz = to.z - w.z, l = Math.hypot(dx, dz) || 1;
      const c = Math.cos(g.camHeading), s = Math.sin(g.camHeading);
      src.moveY = (dx * c + dz * s) / l;
      src.moveX = (-dx * s + dz * c) / l;
      g.__tick(1, n % 3 === 0 ? 1 : 0);
      // The room camera: never inside a wall or a tall prop.
      if (it.inside && n % 3 === 0) {
        const cam = g.camera.position, col = it.world.collision;
        if (col.resolveCircle(cam.x, cam.z, 0.15, Math.max(0, cam.y - (w.y || 0) - 0.2)).hit) camBad++;
      }
      n++;
    }
    src.moveX = src.moveY = 0;
    g.__tick(2, 1);
    return { s: +(n / 60).toFixed(2), left: +Math.hypot(to.x - w.x, to.z - w.z).toFixed(2), changed: it.inside !== was, camBad };
  }, [to, r, max]);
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
    // Walking: to the counter, to the car on show (the showroom), along the front wall to the door.
    {
      const lay = await page.evaluate(() => { const L = window.__rw.interiors.layout; return { customer: L.customer, display: L.display, w: L.w }; });
      const hint = await page.evaluate(() => { const e = document.querySelector('[data-role="shop-hint"]'); return e && e.classList.contains('rw-on') ? e.textContent : ''; });
      need(/yellow ring/.test(hint), pl.id + ': the hint line is shown away from the counter (' + hint + ')');
      const toC = await walkTo(wpt(pl.frame, lay.customer.u, lay.customer.v), 0.6);
      n.walkCounterS = toC.s;
      need(toC.left <= 0.6 && toC.s <= WALK_MAX_S.counter, pl.id + ': walked to the counter in ' + toC.s + ' s (' + toC.left + ' m left)');
      await h.shot(tag + '-' + pl.id + '-walk-counter');
      let camBad = toC.camBad;
      if (lay.display) {
        const toS = await walkTo(wpt(pl.frame, lay.display.u + 3.4, lay.display.v - 1.2), 0.6);
        n.walkShowS = toS.s;
        camBad += toS.camBad;
        need(toS.left <= 0.6 && toS.s <= WALK_MAX_S.show, pl.id + ': walked to the car on show in ' + toS.s + ' s');
        const sh = await page.evaluate(() => { const t = document.querySelector('[data-role="shop-show-tag"]'); const r = t.getBoundingClientRect(); return r.x > -100 && r.x < innerWidth ? t.textContent : ''; });
        need(/Cars on show/.test(sh), pl.id + ': the car on show has its tag (' + sh + ')');
        await h.shot(tag + '-' + pl.id + '-walk-show');
      }
      // Toward the front wall beside the door, then on toward the wall: the pull takes the player out.
      const side = lay.w / 2 > 4.5 ? 2.2 : 1.8;
      await walkTo(wpt(pl.frame, side, 1.4), 0.5);
      const ex = await page.evaluate(() => { const t = document.querySelector('[data-role="shop-exit-tag"]'); return t ? t.textContent : ''; });
      need(/Door/.test(ex), pl.id + ': the door has its tag (' + ex + ')');
      await h.shot(tag + '-' + pl.id + '-walk-door');
      const out = await walkTo(wpt(pl.frame, side * 0.6, -1.5), 0.3);
      camBad += out.camBad;
      n.walkDoorS = out.s;
      n.cameraInSolid = camBad;
      need(out.changed && out.s <= WALK_MAX_S.door, pl.id + ': walking at the wall beside the door led out in ' + out.s + ' s');
      need(camBad === 0, pl.id + ': the room camera was inside a solid ' + camBad + ' times');
      // Back in for the rest of the checks.
      await h.at(pl.door.x + pl.frame.nx * 1.5, pl.door.z + pl.frame.nz * 1.5, Math.atan2(-pl.frame.nz, -pl.frame.nx));
      need(await page.evaluate((id) => window.__rw.interiors.enter(id), pl.id), pl.id + ': entered again');
      await h.steps(20, 3);
    }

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
    if (pl.id === 'showroom') await showroomPanel(pl, n);
    await page.evaluate(() => { window.__rw.interiors.leave(true); });
    await h.steps(20, 4);
    const hOut = await hud();
    need(hOut.minimap, pl.id + ': minimap back on the street');
  }
  // The tuning screen: the part's sentence, its picture, the bar before and after, and what changed after a buy.
  await tuningCheck();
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

  // ---- the showroom panel: pictures, a car up close, the card after a buy ----
  async function showroomPanel(pl, n) {
    const cust = await page.evaluate(() => window.__rw.interiors.layout.customer);
    const c = wpt(pl.frame, cust.u, cust.v);
    await page.evaluate(([x, z]) => { const g = window.__rw, w = g.player.walker; w.x = w.px = g.player.x = x; w.z = w.pz = g.player.z = z; }, [c.x, c.z]);
    await h.steps(10, 2);
    need(await page.evaluate(() => window.__rw.interiors.openPanel()), 'showroom: panel opens');
    await h.steps(40, 1);
    const pics = await page.evaluate(() => {
      // A picture counts when it is not one flat color (the car drawn over the backdrop).
      const vary = (cv) => {
        const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        let diff = 0;
        for (let i = 0; i < d.length; i += 16) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 40) diff++;
        return diff / (d.length / 16);
      };
      const all = [...document.querySelectorAll('.rw-store-pic')];
      const shares = all.map(vary);
      const items = [...document.querySelectorAll('.rw-store-item')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
      return { n: all.length, drawn: shares.filter((v) => v > 0.05).length, minW: Math.min(...items.map((r) => r.width)), minH: Math.min(...items.map((r) => r.height)), programs: window.__rw.renderer.info.programs.length };
    });
    n.pictures = pics.drawn;
    n.programsPictures = pics.programs;
    need(pics.n === 16 && pics.drawn === 16, 'showroom: ' + pics.drawn + ' of ' + pics.n + ' car pictures drawn');
    need(pics.minW >= 48 && pics.minH >= 48, 'showroom: car tiles at least 48 px (' + pics.minW + ' x ' + pics.minH + ')');
    need(pics.programs <= programsStreet, 'showroom: ' + pics.programs + ' programs with the pictures (street ' + programsStreet + ')');
    await h.shot(tag + '-showroom-panel');
    await page.click('.rw-store-item[data-item="sports"]');
    await page.click('.rw-store-paint[data-paint="6"]');
    await h.steps(30, 1);
    const up = await page.evaluate(() => {
      const big = document.querySelector('.rw-store-big'), r = big.getBoundingClientRect();
      const bars = [...document.querySelectorAll('.rw-store-stats [data-stat]')].map((e) => e.dataset.stat);
      const buy = document.querySelector('.rw-store-dfoot .rw-store-buy').getBoundingClientRect();
      const back = document.querySelector('.rw-store-back').getBoundingClientRect();
      const fonts = [...document.querySelectorAll('.rw-store-detail *')].filter((e) => e.childElementCount === 0 && e.textContent.trim() && e.getClientRects().length).map((e) => parseFloat(getComputedStyle(e).fontSize));
      const box = document.querySelector('.rw-store-box').getBoundingClientRect();
      const d = big.getContext('2d').getImageData(0, 0, big.width, big.height).data;
      let diff = 0;
      for (let i = 0; i < d.length; i += 16) if (Math.abs(d[i] - d[0]) + Math.abs(d[i + 1] - d[1]) + Math.abs(d[i + 2] - d[2]) > 40) diff++;
      return { bigShare: diff / (d.length / 16), bigW: r.width, bigH: r.height, bars, buyH: buy.height, backH: back.height, buyIn: buy.bottom <= innerHeight && buy.right <= innerWidth, minFont: Math.min(...fonts), boxIn: box.bottom <= innerHeight + 1 };
    });
    n.bigPictureH = Math.round(up.bigH);
    need(up.bigH >= 60 && up.bigW >= 120, 'showroom: the big picture is ' + Math.round(up.bigW) + ' x ' + Math.round(up.bigH));
    need(up.bigShare > 0.05, 'showroom: the big picture shows the car (' + up.bigShare.toFixed(3) + ')');
    need(up.bars.join(',') === 'speed,handling,toughness,room', 'showroom: four bars (' + up.bars + ')');
    need(up.buyH >= 48 && up.backH >= 48 && up.buyIn && up.boxIn, 'showroom: BUY and BACK on screen, 48 px');
    need(up.minFont >= 14, 'showroom: smallest text ' + up.minFont + ' px');
    await h.shot(tag + '-showroom-car');
    await page.click('.rw-store-dfoot .rw-store-buy');
    await h.steps(10, 1);
    const card = await page.evaluate(() => {
      const e = document.querySelector('[data-role="store-howto"]'), r = e.getBoundingClientRect();
      const go = document.querySelector('[data-role="store-go"]').getBoundingClientRect();
      return { on: e.classList.contains('rw-on'), text: e.textContent, fits: r.bottom <= innerHeight + 1 && e.scrollHeight <= e.clientHeight + 2, goH: go.height };
    });
    n.howtoShown = card.on ? 1 : 0;
    need(card.on && /ENTER/.test(card.text) && /GAS/.test(card.text) && /BRAKE/.test(card.text) && /HORN/.test(card.text), 'showroom: the how to use it card after the buy');
    need(card.fits && card.goH >= 48, 'showroom: the card fits the screen (no cut text), GO TO IT 48 px');
    await h.shot(tag + '-showroom-howto');
    await page.click('[data-role="store-go"]');
    await h.steps(20, 4);
    need(await page.evaluate(() => window.__rw.interiors.inside === ''), 'showroom: GO TO IT leads out of the door');
    await h.shot(tag + '-showroom-outside-car');
    // Back in, for the night picture and the other checks.
    await h.at(pl.door.x + pl.frame.nx * 1.5, pl.door.z + pl.frame.nz * 1.5, Math.atan2(-pl.frame.nz, -pl.frame.nx));
    await page.evaluate(() => window.__rw.interiors.enter('showroom'));
    await h.steps(10, 2);
  }

  async function tuningCheck() {
    const ok = await page.evaluate(() => {
      const g = window.__rw, v = g.interiors.lastCar;
      if (!v || v.removed) return false;
      if (g.interiors.inside) g.interiors.leave(true);
      g.enterVehicle(v);
      g.__tick(30, 4);
      return !!g.player.vehicle && g.tuning.open('garage');
    });
    if (!need(ok, 'tuning: opens for the bought car')) return;
    await page.evaluate(() => { const g = window.__rw; g.tuning.pick('engine'); g.tuning.setDraft(2); });
    await h.steps(4, 1);
    const pre = await page.evaluate(() => {
      const t = (r) => (document.querySelector('[data-role="' + r + '"]') || {}).textContent || '';
      const icons = document.querySelectorAll('.rw-tune-part .rw-tune-line svg').length;
      const fonts = [...document.querySelectorAll('.rw-tune *')].filter((e) => e.childElementCount === 0 && e.textContent.trim() && e.getClientRects().length).map((e) => parseFloat(getComputedStyle(e).fontSize));
      const act = document.querySelector('[data-role="tune-action"]').getBoundingClientRect();
      return { say: t('tune-say'), stat: t('tune-stat'), icons, minFont: Math.min(...fonts), actIn: act.bottom <= innerHeight + 1 && act.height >= 48 };
    });
    n2.tuneIcons = pre.icons;
    need(pre.say.length > 10 && pre.stat.includes('→'), 'tuning: the sentence and the bar before and after (' + pre.say + ' | ' + pre.stat + ')');
    need(pre.icons >= 10, 'tuning: a picture on every part (' + pre.icons + ')');
    need(pre.minFont >= 14 && pre.actIn, 'tuning: text 14 px or more (' + pre.minFont + '), BUY on screen');
    await h.shot(tag + '-tuning-engine');
    await page.click('[data-role="tune-action"]');
    await h.steps(4, 1);
    const after = await page.evaluate(() => (document.querySelector('[data-role="tune-message"]') || {}).textContent || '');
    const actAfter = await page.evaluate(() => { const r = document.querySelector('[data-role="tune-action"]').getBoundingClientRect(); return r.bottom <= innerHeight + 1; });
    need(actAfter, 'tuning: the button stays on screen after the buy');
    need(/^Fitted! Engine level 2/.test(after), 'tuning: what changed after the buy (' + after + ')');
    await h.shot(tag + '-tuning-fitted');
    await page.evaluate(() => { const g = window.__rw; g.tuning.close(); if (g.player.vehicle) { g.input.press('enter'); g.__tick(60, 8); g.input.release('enter'); g.__tick(10, 5); } });
  }

  Object.assign(numbers, n2);
  return { numbers: flat(numbers), pass: problems.length === 0 };
}

function flat(o, pre = '', out = {}) {
  for (const [k, v] of Object.entries(o)) {
    if (v && typeof v === 'object') flat(v, pre + k + '.', out);
    else if (typeof v === 'number') out[pre + k] = v;
  }
  return out;
}
