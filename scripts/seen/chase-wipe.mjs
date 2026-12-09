// Seen: a chasing police car that crashes on its own pays "Cop wiped out"
// (systems/score.js copShaken). Free roam, three stars, the player drives the
// street ahead at 70 mph for up to 2 km (the police may box the car in); counts police car impacts above
// COP_SHAKE near the player and the awards. Game time only (fixed steps).
// `--quick` drives 1 km.
export const item = 'chase-wipe';

export async function run(h) {
  const page = h.page;
  await h.steps(60, 10);
  await page.evaluate(() => {
    const g = window.__rw, heat = g.police.heat;
    g.__wipe = { awards: 0, copHits: 0, pts: 0 };
    g.events.on('scored', (a, r) => { if (r === 'Cop wiped out') { g.__wipe.awards++; g.__wipe.pts += a; } });
    const hit = (v, imp) => { if (v && v.police && v.driver && imp > 9) g.__wipe.copHits++; };
    g.events.on('vehicleImpact', hit);
    g.events.on('vehicleCrash', (a, b, imp) => { hit(a, imp); hit(b, imp); });
    heat.level = 3; heat.points = 0; heat.grace = 0; heat.unseen = 0;
  });
  await h.steps(60 * 6, 10);
  const meters = h.quick ? 1000 : 2000;
  const route = await h.routeAhead(meters);
  const d = await h.drive(route, 70);
  const w = await page.evaluate(() => ({ ...window.__rw.__wipe, stars: window.__rw.police.heat.level, cars: window.__rw.police.cars.length }));
  await h.shot('end');
  const numbers = { metersDriven: d.meters, copHits: w.copHits, awards: w.awards, points: w.pts, stars: w.stars, policeCars: w.cars };
  // Every hard cop crash while wanted pays (a cop can pay once in 4 s).
  const pass = d.meters >= 300 && w.awards <= w.copHits && (w.copHits === 0 || w.awards > 0);
  return { numbers, pass };
}
