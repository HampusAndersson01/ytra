import { isBuildingRecipe, layoutFacadeWindows, listBuildingFacades } from '../dist/index.js';

export const facadeNames=['front','back','left','right'];
const countOn=(openings,wall,floor)=>openings.filter(o=>o.kind==='window'&&o.wall===wall&&o.floor===floor).length;

/** A null value signals different counts (or no selected storeys). */
export function summarizeWindowCounts(openings,floors,facades=facadeNames){
 return Object.fromEntries(facades.map(wall=>{
  const values=floors.map(floor=>countOn(openings,wall,floor));
  return [wall,values.length&&values.every(n=>n===values[0])?values[0]:null];
 }));
}

/** Apply counts transactionally, regenerating only changed wall/storey pairs. */
export function applyWindowCounts(recipe,oldOpenings,floors,requested,style){
 const selected=[...new Set(floors)];
 if(!selected.length||selected.some(f=>!Number.isInteger(f)||f<0||f>=recipe.floors))throw new Error('Select at least one valid storey.');
 const walls=listBuildingFacades(recipe).map(f=>f.id);
 const counts=Object.fromEntries(walls.map(wall=>[wall,Array.from({length:recipe.floors},(_,floor)=>countOn(oldOpenings,wall,floor))]));
 let openings=[...oldOpenings],changed=false;
 const doors=oldOpenings.filter(o=>o.kind==='door');
 for(const wall of walls){
  const count=requested[wall];
  if(count==null)continue;
  if(!Number.isInteger(count)||count<0||count>12)throw new Error('Check '+wall+' window count (0–12).');
  for(const floor of selected){
   if(count===counts[wall][floor])continue;
   changed=true;counts[wall][floor]=count;
   const source=oldOpenings.find(o=>o.kind==='window'&&o.wall===wall&&o.floor===floor)??oldOpenings.find(o=>o.kind==='window');
   openings=openings.filter(o=>!(o.kind==='window'&&o.wall===wall&&o.floor===floor));
   for(const o of layoutFacadeWindows(recipe,wall,floor,count,doors)){
    const ref=source?.frameMaterial??recipe.surfaces?.trim,glass=source?.glassMaterial??(recipe.materials?.glass?'glass':undefined);
    let id=o.id;while(openings.some(existing=>existing.id===id))id+='-w';
    openings.push({...o,id,style,...(ref?{frameMaterial:ref,trimMaterial:source?.trimMaterial??ref}:{}),...(glass?{glassMaterial:glass}:{}),...(source?.frameColor?{frameColor:source.frameColor}:{}),...(source?.glassColor?{glassColor:source.glassColor}:{})});
   }
  }
 }
 if(!changed)return null;
 const next={...recipe,windowCounts:counts,openings};
 if(!isBuildingRecipe(next))throw new Error('Window positions overlap another opening or exceed building limits. Reduce counts or adjust the door position.');
 return next;
}
