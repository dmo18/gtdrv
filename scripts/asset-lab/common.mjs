// Small shared helpers for the Asset Lab command-line tools. No heavy imports.

export const SETUP_HINT='Missing lab dependencies. Run once from the repository root: sh scripts/asset-lab/setup.sh --v3';

// Exit with one line when packages installed by setup are absent.
export function requireSetup(){
  for(const name of ['esbuild','playwright']){
    try{ import.meta.resolve(name); }catch{ console.error(SETUP_HINT+' ('+name+' not found)'); process.exit(1); }
  }
}

// Keep console output to one short line, whatever an error carries.
export const short=(text,max=160)=>String(text??'').trim().split('\n')[0].slice(0,max);

// "coral-440" -> "Coral 440". An explicit name wins; lowercase labels are treated as ids.
export function displayName(id,name){
  const source=(name||'').trim();
  if(source && source!==source.toLowerCase()) return source;
  // Trim suffixes (GT, XL, RS...) stay upper case; other words are capitalized.
  return (source||id).split(/[-\s]+/).filter(Boolean)
    .map(w=>/^(gt|gts|gtx|gti|rs|ss|st|sx|xl|xlt|xt|lx|ex|se|le|sl|slx|r\/t|v6|v8|v12)$/i.test(w)?w.toUpperCase():w[0].toUpperCase()+w.slice(1)).join(' ');
}

// Brand palette from the Palmjacked brand kit: turquoise, coral, sunset orange, yellow, deep purple (body tone).
const BRAND=['19c3c0','ff5e5b','ff8a2b','ffd23f','5b2a86'].map(rgb);
function rgb(hex){ const n=parseInt(hex,16); return [n>>16&255,n>>8&255,n&255]; }

// Look score in [0,1], higher is better. Paint near a brand colour scores high;
// near-black, grey and off-palette bodies are penalised. Pure function of the preset.
export function paletteFit(preset){
  const c=rgb(preset.paint);
  let near=Infinity;
  for(const b of BRAND) near=Math.min(near,Math.hypot(c[0]-b[0],c[1]-b[1],c[2]-b[2]));
  let score=Math.max(0,1-near/220);
  const max=Math.max(...c),min=Math.min(...c);
  const luma=(.2126*c[0]+.7152*c[1]+.0722*c[2])/255;
  if(luma<.15) score-=.5;
  if(!max || (max-min)/max<.25) score-=.3;
  if(preset.blackout) score-=.05;
  return Math.round(Math.max(0,score)*1000)/1000;
}
