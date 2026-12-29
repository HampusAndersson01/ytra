import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultBuildingOpenings } from '../dist/index.js';
import { applyOpeningBatch } from '../examples/opening-batch.js';
const recipe={schemaVersion:1,type:'house',seed:42,width:10,depth:8,floors:1,roof:{type:'gable',pitchDegrees:30}};
test('batch opening edits preserve each center, individual ID, and other openings',()=>{
 const openings=defaultBuildingOpenings(recipe),selected=openings.filter(o=>o.kind==='window'&&o.wall==='front');
 const before=JSON.stringify(openings);
 const edited=applyOpeningBatch(recipe,openings,selected.map(o=>o.id),{width:1.111,height:1.222,style:'triple-casement',dx:.1});
 for(const o of selected){const next=edited.openings.find(x=>x.id===o.id);assert.equal(next.width,1.111);assert.equal(next.height,1.222);assert.equal(next.style,'triple-casement');assert.ok(Math.abs(next.offset+next.width/2-o.offset-o.width/2-.1)<1e-8);}
 assert.deepEqual(edited.openings.filter(o=>!selected.some(c=>c.id===o.id)),openings.filter(o=>!selected.some(c=>c.id===o.id)));
 assert.equal(JSON.stringify(openings),before);
});
test('batch rejects collision, invalid style, and unknown IDs without partially applying edits',()=>{
 const openings=defaultBuildingOpenings(recipe),selected=openings.filter(o=>o.kind==='window'&&o.wall==='front').map(o=>o.id),before=JSON.stringify(openings);
 assert.throws(()=>applyOpeningBatch(recipe,openings,selected,{width:9}),/overlap|out-of-bounds/i);
 assert.throws(()=>applyOpeningBatch(recipe,openings,selected,{style:'garage-roller'}),/overlap|out-of-bounds/i);
 assert.throws(()=>applyOpeningBatch(recipe,openings,['missing'],{width:1.2}),/unknown/i);
 assert.equal(JSON.stringify(openings),before);
});
