import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultBuildingOpenings } from '../dist/index.js';
import { summarizeWindowCounts, applyWindowCounts } from '../examples/window-counts.js';
const recipe={schemaVersion:1,type:'house',seed:42,width:10,depth:8,floors:3,roof:{type:'gable',pitchDegrees:30}};
const count=(openings,wall,floor)=>openings.filter(o=>o.kind==='window'&&o.wall===wall&&o.floor===floor).length;
test('mixed counts are blank and same counts are displayed',()=>{
 const openings=defaultBuildingOpenings(recipe).filter(o=>o.id!=='back-1-0');
 assert.deepEqual(summarizeWindowCounts(openings,[0,1]),{front:2,back:null,left:2,right:2});
});
test('batch counts change only selected walls and storeys and keep doors and matching custom windows',()=>{
 const openings=defaultBuildingOpenings(recipe).map(o=>o.id==='front-2-0'?{...o,style:'picture',height:1.1}:o);
 const before=JSON.stringify(openings);
 const edited=applyWindowCounts(recipe,openings,[0,2],{front:2,back:3},'double-casement');
 assert.equal(count(edited.openings,'back',0),3);assert.equal(count(edited.openings,'back',2),3);assert.equal(count(edited.openings,'back',1),2);
 assert.deepEqual(edited.openings.filter(o=>o.wall!=='back'||o.floor===1),openings.filter(o=>o.wall!=='back'||o.floor===1));
 assert.deepEqual(edited.windowCounts.back,[3,2,3]);assert.equal(JSON.stringify(openings),before);
});
test('batch counts reject impossible layouts atomically; zero clears and blank keeps existing counts',()=>{
 const narrow={...recipe,width:3,depth:3};const openings=defaultBuildingOpenings(narrow),before=JSON.stringify(openings);
 assert.throws(()=>applyWindowCounts(narrow,openings,[0,2],{back:0,front:12},'fixed'),/Too many windows/);
 assert.equal(JSON.stringify(openings),before);
 const edited=applyWindowCounts(narrow,openings,[0,2],{back:0,front:null},'fixed');
 assert.equal(count(edited.openings,'back',0),0);assert.equal(count(edited.openings,'back',2),0);assert.equal(count(edited.openings,'back',1),1);
 assert.deepEqual(edited.openings.filter(o=>o.wall!=='back'),openings.filter(o=>o.wall!=='back'));
 assert.equal(applyWindowCounts(narrow,openings,[0,2],{front:null},'fixed'),null);
});

test('courtyard count controls target the precise named facade independently',()=>{
 const shaped={...recipe,footprint:{type:'u',notchWidth:4,notchDepth:3}};
 const openings=defaultBuildingOpenings(shaped),edited=applyWindowCounts(shaped,openings,[0],{'courtyard-back':2},'fixed');
 assert.equal(count(edited.openings,'courtyard-back',0),2);
 assert.deepEqual(edited.openings.filter(o=>o.wall!=='courtyard-back'||o.floor!==0),openings.filter(o=>o.wall!=='courtyard-back'||o.floor!==0));
 assert.equal(edited.windowCounts['courtyard-back'][0],2);
});
