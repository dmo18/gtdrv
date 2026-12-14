import fs from 'node:fs';
let fail=false;
const groups={};
for(const name of fs.readdirSync('../reports').filter(n=>n.endsWith('.json'))){
 const r=JSON.parse(fs.readFileSync('../reports/'+name));
 const rows=Object.values(r.summary).flatMap(x=>x.runs);
 const counts={};
 for(const g of r.glitches){
 counts[g.type]=(counts[g.type]||0)+1;
 if(name.startsWith('game')){
 const key=[g.region,g.driverEdge??g.edge,g.type,g.tag??g.other??g.surface??g.cause.split(' ')[0],g.shapeAt?.join(',')??''].join('/');
 (groups[key]??=[]).push(g);
 }}
 const line=[name,rows.length,rows.reduce((s,r)=>s+r.km,0).toFixed(1),r.glitches.length,JSON.stringify(counts)].join(' ');
 console.log('TOTAL',line);fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY,line+'\n\n');
 if(r.glitches.length||rows.length!==(name.includes('five')?10:2)||rows.some(r=>r.km<(r.spec==='truck'?Math.max(2,82/4):82)-.1))fail=true;
}
const sorted=Object.entries(groups).sort((a,b)=>b[1].length-a[1].length);
fs.writeFileSync('../reports/clusters.json',JSON.stringify(sorted));
for(const [key,a] of sorted)if(a.length>1||a[0].type==='stuck'||/Watson|Alton|MacArthur/.test(a[0].street))console.log('SITE',a.length,key,JSON.stringify(a[0]));
if(fail)process.exitCode=1;
