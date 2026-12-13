// Where the motorcycles stand (docs/FEEL.md "Vehicles": motorcycles).
// Pure, no rng. Two bikes wait in the curb lane of the car showroom's
// street front, one after the other along the traffic (a few meters past
// the spot where a bought car is delivered, so the two never meet): the
// street bike first, the sport bike behind it. A map without a showroom
// (no walk-in places) has none.
// Spots are { x, z, heading, spec }, as the aircraft spots of the city.
export const BIKE_GAP = 6.5; // m from the showroom's car spot to the first bike
export const BIKE_STEP = 2.6; // m between the two bikes (center to center)
export const BIKE_SPEC_ORDER = ['streetbike', 'sportbike'];

export function planBikeSpots(city) {
  const places = city && Array.isArray(city.places) ? city.places : [];
  const shop = places.find((p) => p && p.id === 'showroom' && p.car);
  if (!shop) return [];
  const c = shop.car, h = c.heading, fx = Math.cos(h), fz = Math.sin(h);
  if (!Number.isFinite(c.x + c.z + h)) return [];
  const out = [];
  for (let i = 0; i < BIKE_SPEC_ORDER.length; i++) {
    const d = BIKE_GAP + i * BIKE_STEP;
    out.push({ x: Math.round((c.x + fx * d) * 10) / 10, z: Math.round((c.z + fz * d) * 10) / 10, heading: h, spec: BIKE_SPEC_ORDER[i], bike: true });
  }
  return out;
}

// The three specialty cars (Vesper GT, Outlaw 728, Solstice RS) wait in the
// same curb lane, behind the delivery spot (the bikes are ahead of it), one
// car length and a gap apart.
export const SHOWROOM_CAR_ORDER = ['vesper', 'outlaw', 'solstice'];
export const SHOWROOM_CAR_GAP = 6.5; // m behind the delivery spot to the first car
export const SHOWROOM_CAR_STEP = 6.0; // m between cars (center to center)

export function planShowroomCars(city) {
  const places = city && Array.isArray(city.places) ? city.places : [];
  const shop = places.find((p) => p && p.id === 'showroom' && p.car);
  if (!shop) return [];
  const c = shop.car, h = c.heading, fx = Math.cos(h), fz = Math.sin(h);
  if (!Number.isFinite(c.x + c.z + h)) return [];
  return SHOWROOM_CAR_ORDER.map((spec, i) => {
    const d = -(SHOWROOM_CAR_GAP + i * SHOWROOM_CAR_STEP);
    return { x: Math.round((c.x + fx * d) * 10) / 10, z: Math.round((c.z + fz * d) * 10) / 10, heading: h, spec };
  });
}
