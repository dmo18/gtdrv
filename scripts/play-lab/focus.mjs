// Narrow replay of the unresolved 0.54.4 checks. Only test files are read.
import fs from 'node:fs';
const read=p=>fs.readFileSync('scripts/'+p+'-test.mjs','utf8').split('\n');
const ui=read('ui'),m=read('menu');
if(!ui[661].includes('HG-3')||!m[726].includes('soundtest')||!ui[949].includes('photoReplay'))throw Error('Use extended mode for changed test layout');
const U=[...ui.slice(0,571),...ui.slice(661,803),'    await pg.close();',ui[949],ui[952],...ui.slice(953,1121)].join('\n').replace("timeout: 20000 }).catch(() => null)","timeout: 100000 }).catch(() => null)").replace('await pg.waitForTimeout(200);\n      shots.push','await pg.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));\n      shots.push').replace("const dl = pg.waitForEvent","pg.on('download',x=>console.log('DOWNLOAD',x.suggestedFilename()));\n    const dl = pg.waitForEvent");
const M=[...m.slice(0,205),m[250],...m.slice(668,684),m[724],m[725],"    console.log('DISPLAY',size,await probe());",...m.slice(726,730),"    await page.locator('.rw-menu-back').tap(); await load();","  }",...m.slice(749)].join('\n').replaceAll("await pg.screenshot({","await pg.screenshot({ timeout:120000,");
fs.writeFileSync('scripts/qa-ui.mjs',U);
fs.writeFileSync('scripts/qa-menu.mjs',M);
