// Seen: street encounters (docs/DESIGN_PLAY.md 3.5 and 4, package 6). A
// scripted free roam of 5 minutes of game time: half on Washington Avenue
// northbound, half on Collins Avenue, at city speed, stopping now and then
// as at a light. The kinds come in a fixed order through the encounters'
// `only` hook (runaway, convoy, sprint, runaway), so every run meets the
// same ones; the director still picks when and where. The driver rams the
// runaway and the convoy's van and races the Dune Rat to the cross street
// (it waits at a stop for the Dune Rat to pull up). The police are off by
// design for both drives (the rams would raise the stars past 2, which
// holds the director off). Passes when at least 3 encounters are met, one
// each of two kinds is won, every win paid turf and flow, no page error,
// and every step in which the director worked (placing, starting or ending
// one: its own fixedUpdate over 0.5 ms) is within 10 percent of the worst
// step of the same drive with the director off (that drive runs second, on
// the same streets for the same time at the same speeds: fast where the
// first drive chased or raced, stopped where it stopped). The worst step of
// the whole drive and the 99.9th percentile of each drive are printed but
// not judged: on this shared machine a load spike lands in either drive
// (up to 170 ms, also before the first offer, when both drives do the same
// work), so that comparison flipped between runs.
// Pictures: a runaway with its marker, the start of the sprint. `--quick`
// runs the same (the proof needs the 5 minutes; about 3 minutes to run).
export const item = 'play-street';

const ROAM_S = 300; // game seconds of free roam
const CHUNK = 60; // steps per call into the page (one drawn frame each: swiftshader draws cost far more than steps)
const MAX_PROGRAMS = 58; // the street's count (docs/STATUS.md, budget 60)
const WORST_RATIO = 1.1;

// In the page: the scripted driver. One call runs `n` steps.
function installDriver() {
  const g = window.__rw;
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  const c = g.city, N = c.nodes, E = c.edges;
  const adj = N.map(() => []);
  for (const e of E) { adj[e.a].push(e); adj[e.b].push(e); }
  // The street ahead of the car as a list of lane points every 10 m (scripts/seen.mjs routeAhead).
  function routeAhead(v, meters) {
    const at = c.streetAt(v.x, v.z, undefined, v.heading);
    if (!at || at.edge < 0) return [];
    let e = E[at.edge];
    let from = Math.cos(v.heading) * e.ux + Math.sin(v.heading) * e.uz >= 0 ? e.a : e.b;
    const pts = [];
    const seen = new Set();
    let total = 0, d0 = Math.max(0, Math.min(e.length, (v.x - N[from].x) * (e.a === from ? e.ux : -e.ux) + (v.z - N[from].z) * (e.a === from ? e.uz : -e.uz)));
    while (total < meters && seen.size < 200) {
      seen.add(e.id);
      const to = e.a === from ? e.b : e.a, a = N[from], b = N[to];
      const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
      const lw = e.laneW || 3.3, ctr = e.center || 0;
      const sdiv = (e.off || 0) - e.width / 2 + 0.3 + (e.parkL || 0) + (e.lanesB || 0) * lw + ctr / 2;
      const fwd = e.a === from, legal = fwd || !e.oneway;
      const o = !legal ? -(sdiv + 0.5 * lw) : fwd ? sdiv + ctr / 2 + 0.5 * lw : -sdiv + ctr / 2 + 0.5 * lw;
      for (let d = d0 + 10; d < e.length; d += 10) pts.push({ x: a.x + ux * d - uz * o, z: a.z + uz * d + ux * o });
      total += e.length - d0; d0 = 0;
      let best = null, bs = -1e9;
      for (const q of adj[to]) {
        if (q === e || q.bridge || q.ped || q.length < 1) continue;
        if (q.oneway && q.b === to) continue;
        const dot = ((N[q.a === to ? q.b : q.a].x - b.x) * ux + (N[q.a === to ? q.b : q.a].z - b.z) * uz) / q.length;
        if (dot < -0.2) continue;
        const s = dot * 3 + (q.name && q.name === e.name ? 3 : 0) - (seen.has(q.id) ? 8 : 0);
        if (s > bs) { bs = s; best = q; }
      }
      if (!best) break;
      from = to; e = best;
    }
    return pts;
  }
  const st = g.__drv = {
    route: [], ri: 0, mode: 'route', stopT: 0, raceT: 0, driveT: 0, lastKind: '', events: [], stopEvery: 37,
    on: true, cancels: 0, reroutes: 0, rams: 0, backT: 0, slow: [], prof: [], k: 0,
    // The kinds asked for, in turn (the encounters' `only` hook): the drive meets the same ones every run.
    seq: ['runaway', 'convoy', 'sprint', 'runaway'], metN: 0, holdT: 0, progN: 0, progLog: [],
  };
  st.paid = [];
  // The director's own cost a step (its fixedUpdate, placing included), worst seen.
  st.ownWorst = 0;
  const fu = g.encounters.fixedUpdate;
  st.ownMs = 0; st.dirStepWorst = 0; st.dirSteps = 0;
  g.encounters.fixedUpdate = (dt) => { const t0 = performance.now(); fu(dt); const ms = performance.now() - t0; st.ownMs = ms; if (ms > st.ownWorst) st.ownWorst = ms; };
  if (g.flow && g.flow.feed) {
    const feed = g.flow.feed;
    g.flow.feed = (kind, pts, text, ...rest) => {
      if (text === 'Runaway' || text === 'Convoy' || text === 'Hot car' || text === 'Sprint') st.paid.push({ text, pts });
      return feed(kind, pts, text, ...rest);
    };
  }
  g.events.on('encounterOffer', (e) => { st.events.push({ t: +g.time.toFixed(1), kind: e.kind, what: 'offer' }); st.metN++; });
  g.events.on('encounterEnd', (e) => st.events.push({ t: +g.time.toFixed(1), kind: e.kind, what: e.result }));
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  function steerTo(v, x, z, mph, brakeHard = false) {
    const d = wrap(Math.atan2(z - v.z, x - v.x) - v.heading);
    src.steer = Math.max(-1, Math.min(1, d * 2.2));
    const want = mph * 0.44704 * (Math.abs(d) > 0.5 ? 0.6 : 1);
    const sp = Math.abs(v.speed || 0);
    src.throttle = sp < want ? 1 : 0;
    src.brake = sp > want * 1.15 || brakeHard ? 1 : 0;
    src.handbrake = false;
  }
  function follow(v, mph) {
    if (st.ri >= st.route.length - 2 || (st.route[st.ri] && Math.hypot(st.route[st.ri].x - v.x, st.route[st.ri].z - v.z) > 30)) {
      st.route = routeAhead(v, 900);
      st.ri = 0;
      st.reroutes++;
    }
    while (st.ri < st.route.length - 1 && Math.hypot(st.route[st.ri].x - v.x, st.route[st.ri].z - v.z) < 9) st.ri++;
    const p = st.route[Math.min(st.route.length - 1, st.ri + 1)] || { x: v.x + Math.cos(v.heading) * 10, z: v.z + Math.sin(v.heading) * 10 };
    steerTo(v, p.x, p.z, mph);
  }
  g.__drive = (n) => {
    const enc = g.encounters;
    for (let i = 0; i < n; i++) {
      const v = g.player.vehicle;
      if (g.streetEvents && g.streetEvents.active) { g.streetEvents.cancel('Seen'); st.cancels++; }
      if (!v) { g.__tick(1, i === 0 ? 1 : 0, true); continue; }
      const kind = st.on && enc ? enc.active : null;
      if (enc) enc.only = st.on ? st.seq[Math.min(st.metN, st.seq.length - 1)] : null;
      if (kind) st.holdT = 0;
      if (kind !== st.lastKind) { st.lastKind = kind; st.raceT = 0; st.route = []; st.rams = 0; st.backT = 0; }
      st.driveT += 1 / 60;
      const k = st.k++;
      if (!st.on && st.prof.length) {
        // The drive without the director: the same speeds at the same times (a chase or race fast, a stop a stop).
        const mph = k < st.prof.length ? st.prof[k] : 31;
        if (mph <= 0) { src.throttle = 0; src.brake = 1; src.steer = 0; } else follow(v, mph);
      } else if (kind === 'runaway' || kind === 'convoy') {
        // Close in, ram, fall back a few meters, ram again (a ram counts from 3 m/s of impact).
        const t = enc.target;
        const d = Math.hypot(t.x - v.x, t.z - v.z);
        if (st.backT > 0) {
          st.backT -= 1 / 60;
          steerTo(v, t.x, t.z, 0, true);
          if (Math.abs(v.speed) < 0.5) { src.brake = 0; src.throttle = -1; }
          st.prof[k] = 0;
        } else {
          const lead = Math.min(0.6, d / 40);
          steerTo(v, t.x + (t.vx || 0) * lead, t.z + (t.vz || 0) * lead, 70);
          src.throttle = 1; src.brake = 0;
          if (d < 6 && enc.rams > st.rams) { st.rams = enc.rams; st.backT = 0.8; }
          st.prof[k] = 70;
        }
      } else if (kind === 'sprint') {
        st.raceT += 1 / 60;
        if (enc.enc.phase === 'grid' && st.raceT < 0.8) { src.throttle = 0; src.brake = 1; src.steer = 0; st.prof[k] = 0; } else { follow(v, 75); st.prof[k] = 75; }
      } else if (st.on && !kind && enc.only === 'sprint' && enc.wait < 2.1 && st.holdT < 20 && Math.abs(v.speed) < 8) {
        // A Dune Rat only pulls up beside a car that waits (under 5 m/s): wait for it, as at a light.
        st.holdT += 1 / 60;
        src.throttle = 0; src.brake = 1; src.steer = 0;
        st.prof[k] = 0;
      } else if (st.stopT > 0) {
        st.stopT -= 1 / 60;
        src.throttle = 0; src.brake = 1; src.steer = 0;
        if (st.on) st.prof[k] = 0;
      } else {
        // Now and then a stop, as at a light (and when an offer is about due: a Dune Rat waits at lights).
        if ((st.driveT > st.stopEvery || (st.on && enc && !kind && enc.wait > 0 && enc.wait < 1.2)) && Math.abs(v.speed) > 3) {
          st.driveT = 0;
          st.stopT = 3.5;
        }
        follow(v, 31);
        if (st.on) st.prof[k] = 31;
      }
      g.__tick(1, i === 0 ? 1 : 0, true);
      { const ms = g.__stepMs[g.__stepMs.length - 1]; if (st.ownMs > 0.5) { st.dirSteps++; if (ms > st.dirStepWorst) st.dirStepWorst = ms; } st.ownMs = 0; if (ms > 6) st.slow.push([+ms.toFixed(1), +g.time.toFixed(2), kind || '', st.on ? 1 : 0]); }
    }
    // Programs compiled during the drive: when, and during what (a new one is named).
    const pr = g.renderer && g.renderer.info && g.renderer.info.programs;
    if (pr && pr.length !== st.progN) {
      const seen = st.progIds || (st.progIds = new Set());
      const fresh = new Set();
      for (const q of pr) if (!seen.has(q.id)) { seen.add(q.id); fresh.add(q); }
      // The objects drawn with a new program: name and the names up the tree, material type and flags.
      const std = [];
      if (st.progN && g.scene && g.renderer.properties) {
        const props = g.renderer.properties;
        g.scene.traverse((o) => {
          const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
          for (const m of ms) {
            const pp = props.get(m);
            if (!pp || !pp.currentProgram || !fresh.has(pp.currentProgram) || std.length >= 8) continue;
            const up = [];
            for (let q = o; q && up.length < 5; q = q.parent) up.push(q.name || q.type);
            std.push([up.join('<'), m.type, m.name || '', m.map ? 'map' : '', m.vertexColors ? 'vc' : '', m.transparent ? 'tr' : '', o.isInstancedMesh ? 'inst' : '', o.isSkinnedMesh ? 'skin' : '', o.visible ? 'vis' : 'hid'].join('/'));
          }
        });
      }
      const added = [...fresh].map((q) => q.name);
      if (st.progN) st.progLog.push({ t: +g.time.toFixed(1), n: pr.length, kind: enc ? enc.active || '' : '', on: st.on, added: added.join(','), std });
      st.progN = pr.length;
    }
    const v = g.player.vehicle;
    return { t: g.time, x: v ? v.x : g.player.x, z: v ? v.z : g.player.z, kind: enc ? enc.active : null, held: enc ? enc.director.held : '', wait: enc ? +enc.director.wait.toFixed(1) : 0, why: enc ? Object.values(enc.stats.why).join('|') : '', mode: g.player.mode };
  };
}

export async function run(h) {
  const page = h.page;
  const nums = {};
  await h.steps(60, 10);
  // Starts: Washington Avenue northbound near its south end, Collins Avenue in the middle of the Beach.
  const starts = await page.evaluate(() => {
    const g = window.__rw, c = g.city, N = c.nodes;
    if (g.streetEvents && g.streetEvents.active) g.streetEvents.cancel('Seen');
    const pick = (name, zLo, zHi) => {
      let best = null;
      for (const e of c.edges) {
        if (e.name !== name || e.length < 60) continue;
        const a = N[e.a], b = N[e.b];
        if (!(b.z < a.z) && e.oneway) continue;
        const from = b.z < a.z ? e.a : e.b, A = N[from], B = N[from === e.a ? e.b : e.a];
        if (A.z < zLo || A.z > zHi) continue;
        if (!best || A.z > best.az) best = { x: A.x + (B.x - A.x) * 0.3, z: A.z + (B.z - A.z) * 0.3, heading: Math.atan2(B.z - A.z, B.x - A.x), edge: e.id, az: A.z };
      }
      return best;
    };
    return { wash: pick('Washington Avenue', -200, 260), collins: pick('Collins Avenue', -1400, -700) };
  });
  if (!starts.wash || !starts.collins) {
    console.log('play-street: no start', JSON.stringify(starts));
    return { numbers: { started: 0 }, pass: false };
  }
  // Police off for both drives: the scripted rams and scrapes would raise the stars past 2, which holds the director off (test/encounters.test.js covers that rule).
  await page.evaluate(() => { window.__rw.progress.settings.police = false; });
  await page.evaluate(installDriver);
  // Onto the lane: the street's own lane point nearest the start.
  const place = async (s) => {
    await h.at(s.x, s.z, s.heading);
    await page.evaluate(([x, z]) => { const tr = window.__rw.traffic; if (tr && tr.clearNear) tr.clearNear(x, z, 60); }, [s.x, s.z]);
  };
  const roam = async (on) => {
    await page.evaluate((on) => {
      const g = window.__rw;
      g.encounters.enabled = on;
      g.__drv.on = on;
      g.__drv.route = [];
      g.__drv.k = 0;
      if (on) {
        // A fresh director clock: the first offer 60 to 90 s into this roam.
        const d = g.encounters.director;
        d.wait = 60 + 30 * ((d.seed % 997) / 997);
      }
    }, on);
    await h.stepStats();
    await page.evaluate(() => { window.__rw.__drv.t0 = window.__rw.time; });
    const half = ROAM_S / 2;
    const trace = [];
    for (const s of [starts.wash, starts.collins]) {
      await place(s);
      await page.evaluate(() => { window.__rw.__drv.route = []; });
      for (let t = 0; t < half; t += CHUNK / 60) {
        const r = await page.evaluate((n) => window.__rw.__drive(n), CHUNK);
        if (Math.round(r.t) % 15 === 0) trace.push([Math.round(r.x), Math.round(r.z), r.kind || '', r.held, r.wait, r.why, r.mode]);
        if (on && !nums.shotDone && r.kind === 'runaway') {
          const near = await page.evaluate(() => { const g = window.__rw, t = g.encounters.target, v = g.player.vehicle; return t && v ? Math.hypot(t.x - v.x, t.z - v.z) : 999; });
          if (near < 45) { nums.shotDone = 1; await h.shot('runaway'); }
        }
        if (on && !nums.sprintShot && r.kind === 'sprint') { nums.sprintShot = 1; await h.shot('sprint'); }
      }
    }
    const p999 = await page.evaluate(() => { const t = window.__rw.__stepMs.slice().sort((a, b) => a - b); return t.length ? +t[Math.floor(t.length * 0.999)].toFixed(2) : 0; });
    const top = await page.evaluate(() => { const g = window.__rw, ms = g.__stepMs, idx = ms.map((m, i) => i).sort((a, b) => ms[b] - ms[a]).slice(0, 6); return idx.map((i) => [+ms[i].toFixed(1), +(g.__drv.t0 + i / 60).toFixed(1)]); });
    console.log('play-street top steps (' + (on ? 'on' : 'off') + '):', JSON.stringify(top));
    return { stats: await h.stepStats(), p999, trace };
  };

  const a = await roam(true);
  const enc = await page.evaluate(() => {
    const g = window.__rw, e = g.encounters;
    return { ownWorst: g.__drv.ownWorst, dirStepWorst: g.__drv.dirStepWorst, dirSteps: g.__drv.dirSteps, log: e.stats.log, stats: e.stats, paid: g.__drv.paid, events: g.__drv.events, cancels: g.__drv.cancels, story: g.progress.story ? g.progress.story.extra : null, stars: g.police ? g.police.stars : -1 };
  });
  const b0 = await h.budget();
  const off = await roam(false);
  const kindsWon = Object.values(enc.stats.won).filter((n) => n > 0).length;
  let encTurf = 0;
  for (const d of Object.values(enc.story || {})) encTurf += d.enc || 0;
  const flowWins = enc.paid.length;
  Object.assign(nums, {
    met: enc.stats.offers, wins: enc.stats.wins, kindsWon, gone: enc.stats.gone,
    metRunaway: enc.stats.met.runaway, metConvoy: enc.stats.met.convoy, metHotcar: enc.stats.met.hotcar, metSprint: enc.stats.met.sprint,
    wonRunaway: enc.stats.won.runaway, wonConvoy: enc.stats.won.convoy, wonHotcar: enc.stats.won.hotcar, wonSprint: enc.stats.won.sprint,
    encTurf, flowWins, gateCancels: enc.cancels,
    stepWorstOn: a.stats.worst, stepWorstOff: off.stats.worst, stepMedianOn: a.stats.median, stepMedianOff: off.stats.median,
    worstRatio: +(a.stats.worst / Math.max(1e-6, off.stats.worst)).toFixed(3),
    dirSteps: enc.dirSteps, dirStepWorst: +enc.dirStepWorst.toFixed(2),
    dirRatio: +(enc.dirStepWorst / Math.max(1e-6, off.stats.worst)).toFixed(3),
    step999On: a.p999, step999Off: off.p999, directorWorstMs: +enc.ownWorst.toFixed(2),
    programs: b0.programs, calls: b0.calls,
  });
  delete nums.shotDone; delete nums.sprintShot;
  console.log('play-street log:', JSON.stringify(enc.stats.log));
  console.log('play-street programs compiled while driving:', JSON.stringify(await page.evaluate(() => window.__rw.__drv.progLog)));
  console.log('play-street slow steps:', JSON.stringify(await page.evaluate(() => window.__rw.__drv.slow)));
  console.log('play-street trace on:', JSON.stringify(a.trace));
  console.log('play-street slow steps, both:', JSON.stringify(await page.evaluate(() => window.__rw.__drv.slow)));
  const pass = nums.met >= 3 && kindsWon >= 2 && encTurf === nums.wins && flowWins === nums.wins && nums.dirSteps > 0 && nums.dirRatio <= WORST_RATIO && nums.programs <= MAX_PROGRAMS;
  return { numbers: nums, pass };
}
