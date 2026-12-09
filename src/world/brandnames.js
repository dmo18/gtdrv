// Real commercial names of Miami landmarks mapped to original invented
// names. Pure module: no three.js, no DOM. scripts/fetch-map.mjs applies
// renameBrands to every feature name it writes, so a map refetch keeps the
// original names. Longest strings first so a long name wins over its parts.
export const BRAND_RENAMES = [
  ['Adrienne Arsht Center for the Performing Arts', 'Opal Opera House'],
  ['Adrienne Arsht Center', 'Opal Opera'],
  ['James L. Knight Center Theater', 'Riverfront Hall Theater'],
  ['James L. Knight Center', 'Riverfront Hall'],
  ['Knight Center Complex', 'Riverfront Hall Complex'],
  ['Brickell City Centre', 'Twin Spires'],
  ['Brickell City Ctr.', 'Twin Spires'],
  ['Pérez Art Museum Miami', 'Bayview Art Museum'],
  ['Frost Museum of Science', 'Starlight Science Museum'],
  ['Wynwood Walls', 'Wynwood Mural Yard'],
  ['College Bayside', 'College Bayfront'],
  ['Bayside Marketplace', 'Bayfront Market'],
  ['Versace Mansion', 'Casa Coral'],
  ['Eden Roc Resort Miami Beach', 'Palm Rock Resort'],
  ['The Wolfsonian - FIU', 'The Deco Vault'],
  ['The Wolfsonian', 'The Deco Vault'],
  ['Bass Museum of Art', 'Sandbar Museum of Art'],
  ['New World Center', 'Sound Garden Hall'],
  ['Knight Center', 'Riverfront Hall'],
  ['Kaseya Center', 'Tidewater Arena'],
  ['Fontainebleau', 'Grand Crescent Hotel'],
  ['Eden Roc', 'Palm Rock'],
  ['The Colony Hotel', 'Coral Crown Hotel'],
  ['News Cafe', 'Sunrise Cafe'],
  ['Hotel Breakwater South Beach', 'Hotel Seabreak South Beach'],
  ['Hotel Breakwater', 'Hotel Seabreak'],
  ['Park Central Hotel', 'Parkside Hotel'],
  ['Avalon Hotel', 'Seashell Hotel'],
  ['Beach Park Hotel', 'Beachfront Arms'],
  ['Clevelander South Beach Hotel and Bar', 'Flamingo Club'],
  ['Clevelander', 'Flamingo Club'],
  ['The Carlyle', 'The Larkspur'],
  ['Cardozo Hotel South Beach', 'The Cordelia'],
  ['The Cardozo', 'The Cordelia'],
  ['Cardozo', 'The Cordelia'],
  ['The Villa Casa Casuarina', 'Casa Coral'],
  ['The Betsy South Beach', 'The Bluebird'],
  ['Penguin Hotel', 'Puffin Hotel'],
];

const ESC = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Not preceded by a letter, so "McKnight Center" is left alone.
const RULES = BRAND_RENAMES.map(([real, fake]) => [new RegExp('(?<![A-Za-z])' + ESC(real), 'g'), fake]);

export function renameBrands(name) {
  if (typeof name !== 'string') return name;
  let out = name;
  for (const [re, fake] of RULES) out = out.replace(re, fake);
  return out;
}
