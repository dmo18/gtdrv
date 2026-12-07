// Car radio: the station list, the saved-setting check and the DJ caption
// lines (docs/AUDIO.md, "Radio"). Pure logic, runs in node tests. The
// talk station has no speech: these lines are shown as captions while a
// stylised synthesised texture plays. Everything here is original; no
// real station, song, brand or person is named.

export const STATIONS = [
  { id: 'off', name: 'Radio off', tag: 'Off' },
  { id: 'latin', name: 'Brisa Caliente', tag: 'Latin dance' },
  { id: 'wave', name: 'Neon Causeway', tag: 'Night drive synth' },
  { id: 'lounge', name: 'Sandbar Lounge', tag: 'Beach lounge' },
  { id: 'talk', name: 'Gullspeak', tag: 'Talk and jingles' },
];
export const STATION_IDS = STATIONS.map((s) => s.id);
export const DEFAULT_STATION = 'off';

// Stations of earlier versions, and the one each now tunes to.
export const LEGACY_STATIONS = { chill: 'lounge', dance: 'latin', jazz: 'lounge' };

// Strict allow-list: anything that is not exactly a known id (or an id of
// an earlier version) is 'off'.
export function sanitizeStation(v) {
  if (typeof v !== 'string') return DEFAULT_STATION;
  if (STATION_IDS.includes(v)) return v;
  return Object.prototype.hasOwnProperty.call(LEGACY_STATIONS, v) ? LEGACY_STATIONS[v] : DEFAULT_STATION;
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

// DJ chatter for the talk station: funny, about the island and the people
// who live on it. Short, so a caption fits a small strip.
export const DJ_LINES = [
  'Good evening, Rustwater. The gulls have voted and they want your fries.',
  'Traffic on the Long Causeway is moving at the speed of a thoughtful snail.',
  'Reminder: the lighthouse is not a drive-through, no matter what Big Hollis says.',
  'That was a song. This is a pause. Both are free.',
  'Doreen the dock cat has been elected harbor inspector again. No one ran against her.',
  'If you can read this caption, you are driving too slowly, or I am typing too fast.',
  'The ferry is late. The ferry has always been late. It is part of its charm.',
  'Weather: sunny, with a forty percent chance of seagulls on your windshield.',
  'Marla at the fish stand says today is the freshest fish of the week. She says that daily.',
  'A pothole on Salt Street has been named Gerald. Please wave when you pass.',
  'Tonight on Gullspeak: tide tables, bad poetry and one very long argument about bridges.',
  'Remember, a handbrake turn is a hobby, not a commute.',
  'The mayor of the old quarter has lost his hat. It is on his head. We checked.',
  'Our traffic helicopter is a pigeon named Wendell. He is doing his best.',
  'Rustwater Harbor reminds boaters that water is deeper in the middle. You are welcome.',
  'Somebody has parked a boat on the traffic circle again. The traffic circle is fine, thank you.',
  'This next tune is dedicated to everyone who has ever honked at a pelican.',
  'Fun fact: the island has more lighthouses than lighthouse keepers. They are all on break.',
  'The bakery on Cog Lane has sold out of rolls and is now selling rumours.',
  'Seen a rusty van with a mattress on top? That is not a van, that is Tuesday.',
  'A shout out to the night shift at the cannery. You smell wonderful, we mean heroic.',
  'Old Tide Bridge will be closed for repairs. By repairs we mean a nap.',
  'Listener Pip asks: is it legal to race a tractor? We asked the tractor. It declined.',
  'Gullspeak: broadcasting from a shed with excellent acoustics and a leaky roof.',
  'If your engine makes a strange noise, it is probably singing. Let it finish.',
  'The beach café now serves soup in a hubcap. Reviews are mixed and warm.',
  'Local inventor Ottoline has built a car that runs on optimism. It is parked a lot.',
  'The tunnel under the hill is very long and very dark. Sing, it helps.',
  'Please do not feed the sharks. They have a diet plan and it is going well.',
  'Our sponsor tonight is the color orange. Thank you, orange.',
  'In sports: the dock crane beat the lamppost in a staring contest. No winner was declared.',
  'Today is national Honk Gently Day. We invented it just now. Join us.',
  'The airfield wants you to know the runway is for planes. The cows have been told.',
  'A fog is rolling in. It has no destination, it just likes the view.',
  'Your horoscope: a left turn will go better than expected. A right turn will also be fine.',
  'The harbor master asks that boats stop waving at the bigger boats. It is unsettling.',
  'Somewhere out there, a donkey on Ferry Road is having the best day of his life.',
  'Back after this song, which has a trumpet. We were told there would be a trumpet.',
  'Keep both hands on the wheel and one eye on the pelican. Two if the pelican is large.',
  'Rustwater is the only island where the lighthouse has its own fan club. Hi, fan club.',
];

// Short ad breaks (a jingle plays first). Invented products only.
export const AD_LINES = [
  'Brinebrite Soap: for sailors, for sinks, for the occasional sea monster.',
  'Wobble and Sons Tires: round, black and mostly legal.',
  'Visit Salty Sal\'s Noodle Dock. Slurping is encouraged, splashing is tolerated.',
  'Gullguard hats: because the sky is rude.',
  'Cog Lane Bakery: now with rolls. We found some.',
  'Harbor Mutual Boat Insurance: we cover waves, but not feelings.',
  'Dr. Kelp\'s Cough Syrup: tastes like the sea, works like a nap.',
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
  E2: 'A smuggling boat beached itself at the Fontainebleau. The crew ran up the sand.',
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
