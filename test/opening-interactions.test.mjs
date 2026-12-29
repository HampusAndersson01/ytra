import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, Raycaster, Vector3 } from 'three';
import { createBuilding } from '../dist/index.js';

const openings=[
 {id:'window-a',kind:'window',style:'double-casement',wall:'front',floor:0,offset:1,bottom:.8,width:1.6,height:1.4},
 {id:'window-b',kind:'window',style:'picture',wall:'front',floor:0,offset:6,bottom:.8,width:1.2,height:1.4},
 {id:'door-a',kind:'door',style:'single',wall:'back',floor:0,offset:4,bottom:0,width:1,height:2.1},
];
const recipe={schemaVersion:1,type:'house',seed:42,width:10,depth:8,floors:1,roof:{type:'gable',pitchDegrees:30},openings};
const build=()=>createBuilding(recipe,{resolution:32});

test('each opening is a named group with its original recipe and selectable child meshes',()=>{
 const b=build();
 try {
  assert.equal(b.openingObjects.size,openings.length);
  for(const o of openings){
   const entry=b.openingObjects.get(o.id);
   assert.ok(entry.group instanceof Group);
   assert.equal(entry.group.name,o.id);
   assert.deepEqual(entry.recipe,o);
   assert.equal(entry.group.userData.openingId,o.id);
   assert.equal(b.resolveOpening(entry.group),entry);
   let count=0;
   entry.group.traverse(m=>{
    if(!(m instanceof Mesh))return;
    count++;assert.equal(m.userData.openingId,o.id);
    assert.ok(typeof m.userData.role==='string');
    assert.equal(b.resolveOpening(m),entry);
   });
   assert.ok(count>0);
  }
 } finally {b.dispose();}
});

test('real raycaster intersections distinguish adjacent windows and ignore facade wall',()=>{
 const b=build();
 try {
  b.group.position.set(7,2,-3);
  b.group.rotation.y=Math.PI/2;
  b.group.updateMatrixWorld(true);
  const cast=(x,y)=>{
   const start=b.group.localToWorld(new Vector3(x,y,10));
   const end=b.group.localToWorld(new Vector3(x,y,0));
   return new Raycaster(start,end.sub(start).normalize()).intersectObject(b.group,true)[0];
  };
  const a=cast(-3.55,1.8),frame=cast(-3.2,2.56),other=cast(1.6,1.8),wall=cast(0,1.8);
  assert.equal(a.object.userData.role,'glass');
  assert.equal(b.resolveOpening(a.object).recipe.id,'window-a');
  assert.equal(frame.object.userData.role,'casing');
  assert.equal(b.resolveOpening(frame.object).recipe.id,'window-a');
  assert.equal(b.resolveOpening(other.object).recipe.id,'window-b');
  assert.equal(b.resolveOpening(wall.object),undefined);
 } finally {b.dispose();}
});

test('lookup is scoped to one building and clears when disposed',()=>{
 const a=build(),b=build();
 try {
  const opening=a.openingObjects.get('window-a');
  const foreign=b.openingObjects.get('window-a');
  assert.notEqual(opening.group,foreign.group);
  assert.equal(a.resolveOpening(foreign.group),undefined);
  assert.equal(a.resolveOpening(new Group()),undefined);
  const mesh=opening.group.children.find(c=>c instanceof Mesh);
  a.dispose();
  assert.equal(a.openingObjects.size,0);
  assert.equal(a.resolveOpening(mesh),undefined);
 } finally {a.dispose();b.dispose();}
});

test('generated upper-storey windows maintain IDs across a resized building',()=>{
 const r={...recipe,floors:2,openings:undefined};
 const a=createBuilding(r,{resolution:32}),b=createBuilding({...r,width:12},{resolution:32});
 try {
  const upper=a.openings.find(o=>o.kind==='window'&&o.floor===1);
  assert.ok(upper);
  const x=a.openingObjects.get(upper.id),y=b.openingObjects.get(upper.id);
  assert.equal(x.recipe.floor,1);assert.equal(y.recipe.floor,1);
  assert.notEqual(x.group,y.group);
 } finally {a.dispose();b.dispose();}
});

test('door leaf is selectable from the rear facade',()=>{
 const b=build();
 try {
  b.group.updateMatrixWorld(true);
  const hit=new Raycaster(new Vector3(.5,1.4,-10),new Vector3(0,0,1)).intersectObject(b.group,true)[0];
  assert.equal(hit.object.userData.role,'door');
  assert.equal(b.resolveOpening(hit.object).recipe.id,'door-a');
 } finally {b.dispose();}
});
