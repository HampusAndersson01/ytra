import { isBuildingRecipe } from '../dist/index.js';

/** Playground-only transaction: selected openings change together or not at all. */
export function applyOpeningBatch(recipe,openings,ids,patch){
 const selected=new Set(ids);
 if(!selected.size)throw new Error('Select openings to edit.');
 if([...selected].some(id=>!openings.some(o=>o.id===id)))throw new Error('Unknown opening in batch selection.');
 const {width,height,dx=0,dy=0,style}=patch;
 if(width===undefined&&height===undefined&&!dx&&!dy&&!style)throw new Error('Set at least one field to change.');
 const next={...recipe,openings:openings.map(o=>{
  if(!selected.has(o.id))return o;
  const w=width??o.width;
  return {...o,width:w,height:height??o.height,offset:o.offset+(o.width-w)/2+dx,bottom:o.bottom+dy,...(style?{style}:{})};
 })};
 if(!isBuildingRecipe(next))throw new Error('Batch edit would create an overlap or out-of-bounds opening. No openings were changed.');
 return next;
}
