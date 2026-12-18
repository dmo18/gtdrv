// Car radio: the station list, the saved-setting check and the DJ caption
// lines (docs/AUDIO.md, "Radio"). Pure logic, runs in node tests. The
// talk station has no speech: these lines are shown as captions while a
// stylised synthesised texture plays. Everything here is original; no
// real station, song, brand or person is named.

// Florida and Caribbean stations (D, 2026-12-18: "the radio should be
// Florida sounding and Caribbean sounding"). Each name carries an invented
// dial frequency; `slogan` is the station ident shown at the top of every
// track while its jingle plays.
export const STATIONS = [
  { id: 'off', name: 'Radio off', tag: 'Off' },
  { id: 'steel', name: 'Coral Steel 101.7', tag: 'Calypso and steel pan', slogan: 'Coral Steel 101.7. Steel pans and sunshine, all day long.' },
  { id: 'latin', name: 'Brisa Caliente 94.3', tag: 'Salsa and Latin dance', slogan: 'Brisa Caliente 94.3. La musica de la playa.' },
  { id: 'riddim', name: 'Isla Riddim 88.5', tag: 'Island reggae', slogan: 'Isla Riddim 88.5. Easy skanking from the Keys to the causeway.' },
  { id: 'wave', name: 'Neon Causeway 105.9', tag: 'Miami night synth', slogan: 'Neon Causeway 105.9. Pink lights, warm nights.' },
  { id: 'lounge', name: 'Sandbar Lounge 92.1', tag: 'Keys beach lounge', slogan: 'Sandbar Lounge 92.1. Slow down, it is island time.' },
  { id: 'talk', name: 'Gullspeak 1340 AM', tag: 'Florida talk and jingles' },
];
export const STATION_IDS = STATIONS.map((s) => s.id);
export const DEFAULT_STATION = 'off';
// The station a player who never touched the radio hears in a car or boat
// (a save without a station setting): the radio is on from the first drive.
export const FIRST_STATION = 'steel';

// Stations of earlier versions, and the one each now tunes to.
export const LEGACY_STATIONS = { chill: 'lounge', dance: 'latin', jazz: 'lounge' };

// Strict allow-list: anything that is not exactly a known id (or an id of
// an earlier version) is 'off'.
export function sanitizeStation(v) {
  if (typeof v !== 'string') return DEFAULT_STATION;
  if (STATION_IDS.includes(v)) return v;
  return Object.prototype.hasOwnProperty.call(LEGACY_STATIONS, v) ? LEGACY_STATIONS[v] : DEFAULT_STATION;
}

// The saved setting as the radio starts it: absent means the first station.
export function initialStation(v) {
  return v === undefined ? FIRST_STATION : sanitizeStation(v);
}

export function stationInfo(id) {
  return STATIONS[STATION_IDS.indexOf(sanitizeStation(id))];
}

// The next (dir 1) or previous (dir -1) station in the list, wrapping.
export function nextStation(id, dir = 1) {
  const i = STATION_IDS.indexOf(sanitizeStation(id));
  const n = STATION_IDS.length;
  return STATION_IDS[(((i + (dir < 0 ? -1 : 1)) % n) + n) % n];
}

// The radio plays in a car or a boat only.
export const canListen = (mode) => mode === 'car' || mode === 'boat';

// DJ chatter for the talk station: funny, about Miami, the Florida weather
// and the people who live here. Short, so a caption fits a small strip.
export const DJ_LINES = [
  'Good evening, Miami. The gulls have voted and they want your fries.',
  'It is ninety degrees with ninety percent humidity. Your hair has already given up.',
  'Traffic on the causeway is moving at the speed of a sunbathing iguana.',
  'The afternoon storm is right on schedule. Like every day at four. Bring a towel.',
  'An iguana fell out of a palm tree on Collins this morning. He is fine. He is embarrassed.',
  'Cafecito report: the window on Washington is open and the line is already six cousins long.',
  'Weather: sunny, with a forty percent chance of a pelican stealing your sandwich.',
  'A manatee has been spotted in the marina, moving slower than the bridge traffic. Respect.',
  'Reminder: flip flops are not driving shoes. We have all learned this the hard way.',
  'Hurricane season tip: if your patio chair can fly, bring it inside before it gets a pilot license.',
  'The flamingos in the park are standing on one leg again. They say it is a protest.',
  'That was a song. This is a pause. Both are free, unlike parking on Ocean Drive.',
  'Somebody parked a jet ski in a hotel lobby. The hotel says it adds character.',
  'A shout out to the night shift at the stone crab shack. You smell wonderful. We mean heroic.',
  'Your horoscope: a left turn will go better than expected. A right turn will also be fine.',
  'Beach report: sand, still hot. Water, still wet. Tourists, still pink.',
  'Our traffic helicopter is a pigeon named Wendell. Today he is stuck behind a parade.',
  'The drawbridge is up. The drawbridge is always up when you are late. Science cannot explain it.',
  'Please do not feed the alligators. They have a diet plan and it is going well.',
  'If your air conditioning makes a strange noise, it is probably singing. Let it finish.',
  'Fun fact: Florida has more lizards than people, and the lizards drive better.',
  'Doreen the dock cat has been elected harbor inspector again. No one ran against her.',
  'The key lime pie at the corner bakery is tart enough to fix your posture.',
  'This next tune goes out to everyone who has ever honked at a pelican.',
  'Mango season is here. Watch out for falling fruit and neighbors who want to share.',
  'Remember, a handbrake turn is a hobby, not a commute.',
  'Lifeguard tower seven reports one rogue beach ball and two very serious sandcastles.',
  'Listener Pip asks: is it legal to race a golf cart? We asked the golf cart. It declined.',
  'Gullspeak: broadcasting from a shed with excellent acoustics and a leaky roof.',
  'A small boat with a big speaker is circling the bay. If it is your boat, we love the song.',
  'The sunset tonight is rated five stars. Bring sunglasses and a friend.',
  'Scooter riders, please stop racing the trolley. The trolley does not know it is a race.',
  'Our sponsor tonight is the color coral. Thank you, coral.',
  'Mosquito forecast: hungry. Wear the spray, not the cologne.',
  'In sports: a parrot on Espanola Way beat the street magician at cards. Rematch Friday.',
  'The ocean is warm, the breeze is warm, and the steering wheel is a griddle. Drive gently.',
  'Somebody keeps teaching the hotel parrots to say honk. It is working.',
  'Back after this song, which has a steel pan. We were told there would be a steel pan.',
  'Keep both hands on the wheel and one eye on the pelican. Two if the pelican is large.',
  'This is the only coast where the lighthouse has its own fan club. Hi, fan club.',
];

// Short ad breaks (a jingle plays first). Invented products only.
export const AD_LINES = [
  'Brinebrite Sunscreen: for tourists, for locals, for the occasional sunburned seagull.',
  'Wobble and Sons Tires: round, black and mostly legal.',
  'Visit Salty Sal\'s Conch Shack. Fritters are encouraged, splashing is tolerated.',
  'Gullguard hats: because the sky is rude.',
  'Palmetto Ice Cold Coconuts: we chop, you sip, nobody talks about the machete.',
  'Harbor Mutual Boat Insurance: we cover waves, but not feelings.',
  'Breezeway Air Conditioning: because ninety degrees is a temperature, not a personality.',
  'Rattlebolt Garage: we fix it, or we politely hide it.',
];

// ---- Story headlines (docs/DESIGN_PLAY.md 3.3, package 11) ----
// After Tail Light (D2) the talk station reads headlines about what the
// player did: one per story mission done and one per chain finished. Caption
// lines only (owner decision 4: no new station). Each fits a caption with
// its prefix: at most CAPTION_MAX characters.
export const CAPTION_MAX = 100; // characters a talk caption holds (the DJ and ad lines keep to it)
export const HEADLINE_PREFIX = 'Headline: ';
export const HEADLINES = {
  A1: 'A tangerine convertible jumped a truck on Ocean Drive. Witnesses say it stuck the landing.',
  A2: 'Three hotels got cake today. The scooters that chased it got frosting.',
  A3: 'A bookkeeper\'s sports car went missing at Club Undertow. The valet is not answering.',
  A4: 'The Anchors\' cash van took a wrong turn to the pier. Counting night is canceled.',
  A5: 'Marla\'s yacht is in the sea, and so is Marla. She says this is not over. Probably.',
  B1: 'Lincoln Road planters lost a race to a muscle car. The planters want a rematch.',
  B2: 'Three cars vanished on Washington Avenue and turned up at a lift. Nobody saw anything.',
  B3: 'A midnight sprint down Ocean Drive woke every neon sign. The signs are thrilled.',
  B4: 'Marla\'s champion lost the Collins run by a bumper. The bumper is framed.',
  C1: 'Four buses were jumped in Lummus Park today. The buses are fine. The crowd is not.',
  C2: 'Twelve violet cabanas fell like dominoes on the beach. Lifeguards gave it a ten.',
  C3: 'Somebody drove Collins Avenue the wrong way and missed everyone. We do not recommend it.',
  C4: 'A car flew over a boat off Lummus Landing and landed on sand. Brine says she saw nothing.',
  D1: 'Anchors caught on camera nailing SOLD boards to hotels. The boards are coming down.',
  D2: 'A courier led a photographer to the Anchors\' stash on Espanola Way. Oops.',
  D3: 'The Anchors\' publicist tried to shake the press at the red carpet. The press won.',
  D4: 'The Deco Dispatch expose is out. One copy went through a window at Club Undertow.',
  E1: 'Five crates of Anchors loot washed back to the pier. Auntie Brine is keeping the crates.',
  E2: 'A smuggling boat beached itself at the Grand Crescent. The crew ran up the sand.',
  E3: 'The old ferry made it out. The Anchors\' party barge did not.',
  F1: 'Flyers fell on three hotel roofs. Oda Ferro would like her broom back.',
  F2: 'A helicopter left an oceanfront roof with three cases and two stars. Then no stars.',
  F3: 'A searchlight followed a getaway car down Collins. The car gave up first.',
  F4: 'Five violet trucks are tangerine now. The rally at 44th Street has been rained off.',
};
export const CHAIN_HEADLINES = {
  A: 'Ocean Drive is pastel again. The Anchors checked out without paying.',
  B: 'Washington Avenue belongs to Varga\'s Lift. The Anchors take the bus now.',
  C: 'Lummus Park is back to Saturday shows. The violet cabanas are firewood.',
  D: 'Violet flags come down on Lincoln Road. Nobody is sad.',
  E: 'The pier and the shore are free. Auntie Brine is feeding everyone.',
  F: 'The Collins hotels fly tangerine flags. The Anchors fly economy.',
};

/**
 * The headlines a story has earned, newest chain first: `done` is the
 * story's done map ({ id: medal }), `chainsDone` the chain ids finished.
 * Fills `out` (cleared) and returns it.
 */
export function headlinesFor(done, chainsDone, out = []) {
  out.length = 0;
  if (!done || typeof done !== 'object') return out;
  for (const c of chainsDone || []) if (Object.hasOwn(CHAIN_HEADLINES, c)) out.push(CHAIN_HEADLINES[c]);
  for (const id of Object.keys(HEADLINES)) if (Object.hasOwn(done, id)) out.push(HEADLINES[id]);
  return out;
}

// The talk station's news desk: the story (systems/storychaind.js) sets the
// earned headlines; the talk composer (audio/radio.js) asks for one at each
// DJ slot. With `every` 2 a headline takes every other DJ slot, with 1 all of
// them (the late edition after D4). Empty: the DJ lines as before.
const desk = { lines: [], every: 2, slot: 0, next: 0 };
export function setNews(lines, every = 2) {
  desk.lines = Array.isArray(lines) ? lines.filter((l) => typeof l === 'string' && l.length > 0 && l.length + HEADLINE_PREFIX.length <= CAPTION_MAX) : [];
  desk.every = every === 1 ? 1 : 2;
  if (desk.next >= desk.lines.length) desk.next = 0;
}
/** The next headline for a DJ slot, or '' (the slot keeps its DJ line). */
export function nextNews() {
  if (!desk.lines.length) return '';
  desk.slot++;
  if (desk.slot % desk.every !== 0) return '';
  const l = desk.lines[desk.next % desk.lines.length];
  desk.next = (desk.next + 1) % desk.lines.length;
  return l;
}
/** How many headlines the desk holds (tests, seen). */
export const newsCount = () => desk.lines.length;

// Pick a line index with the rng that is never the same as `last`
// (and so never the same line twice in a row). Deterministic per rng.
export function pickIndex(rng, count, last = -1) {
  if (count <= 1) return 0;
  let i = Math.floor(rng.next() * count);
  if (i >= count) i = count - 1;
  if (i === last) i = (i + 1 + Math.floor(rng.next() * (count - 1))) % count;
  return i;
}

// A caption picker over a list of lines: next() gives text, never the
// same line twice in a row, and also avoids the last few recent lines
// while the list is long enough, so the show feels varied.
export function createCaptionPicker(rng, lines = DJ_LINES, memory = 6) {
  const recent = [];
  let last = -1;
  const keep = Math.max(0, Math.min(memory, lines.length - 2));
  return {
    next() {
      let i = pickIndex(rng, lines.length, last);
      for (let tries = 0; tries < 12 && keep > 0 && recent.includes(i); tries++) i = pickIndex(rng, lines.length, last);
      last = i;
      if (keep > 0) {
        recent.push(i);
        if (recent.length > keep) recent.shift();
      }
      return lines[i];
    },
  };
}

// Rough syllable count of an English word (vowel groups, minus a silent e).
export function syllables(word) {
  const w = String(word).toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  let n = (w.match(/[aeiouy]+/g) || []).length;
  if (n > 1 && /[^aeiou]e$/.test(w) && !/le$/.test(w)) n--;
  return Math.max(1, n);
}
