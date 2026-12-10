// Seen script: the real Biscayne Bay shore west of Alton Road on South Beach.
// Stands at Sunset Harbor Marina's pier (boats and the seaplane), then looks
// out over the bay from West Avenue. Passes when the marina has boats and a
// seaplane within 80 m and no page errors were thrown.
export const item = 'bay-marina';

export async function run(h) {
  await h.steps(60, 10);
  const info = await h.page.evaluate(() => {
    const g = window.__rw, c = g.city;
    const p = (c.piers || []).find((q) => q.label === 'Sunset Harbor Marina');
    if (!p) return null;
    const near = (g.vehicles || g.fleet?.vehicles || []).filter((v) => Math.hypot(v.x - (p.x0 + p.x1) / 2, v.z - (p.z0 + p.z1) / 2) < 80);
    return { pier: [p.x0, p.z0, p.x1, p.z1].map(Math.round), boats: near.filter((v) => v.kind === 'boat').length, planes: near.filter((v) => v.kind === 'plane').length };
  });
  if (!info) return { numbers: { pier: 0 }, pass: false };
  // The marina from the land end of the pier, facing out west over the bay.
  await h.at(info.pier[2] + 12, (info.pier[1] + info.pier[3]) / 2, Math.PI);
  await h.steps(120, 10);
  await h.shot('marina');
  // The bay from the shore further north, facing west.
  await h.at(3560, -2300, Math.PI);
  await h.steps(120, 10);
  await h.shot('bay');
  return { numbers: { boats: info.boats, planes: info.planes, pierX: info.pier[0], pierZ: info.pier[1] }, pass: info.boats >= 2 && info.planes >= 1 && h.errors.length === 0 };
}
