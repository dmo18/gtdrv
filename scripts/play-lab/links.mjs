import {buildWorld} from '../collision-sweep.mjs';
import {REGIONS} from '../longdrive.mjs';
import {createRouter,createRoute} from '../../src/core/route.js';
for(const id of [...REGIONS,'south-beach']){
 const {city}=buildWorld(id),router=createRouter(city),r=createRoute(),p=city.spawn;
 let ok=0,partial=0,bad=0;
 for(const pad of city.travelPads){
 for(const [from,to] of [[p,pad],[pad.arrive,p]]){
 if(!router.search(from.x,from.z,from.heading,to.x,to.z,r)){bad++;console.log('NO ROUTE',id,pad.id,from.x,from.z,to.x,to.z)}
 else if(r.partial){partial++;console.log('PARTIAL',id,pad.id,from.x,from.z,to.x,to.z)}
 else ok++;
 }}
 console.log('LINKS',id,city.travelPads.length,{ok,partial,bad});
 if(bad||partial)process.exitCode=1;
}
