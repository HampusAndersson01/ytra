import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Raycaster, Vector3 } from 'three';
import { isBuildingRecipe, listBuildingFacades, resolveBuildingFootprint, createBuilding, defaultBuildingOpenings, resizeOpeningLayout, addBuildingOpening, updateBuildingOpening, removeBuildingOpening } from '../dist/index.js';

const base={schemaVersion:1,type:'house',seed:42,width:12,depth:10,floors:1,foundationHeight:.32,roof:{type:'flat',pitchDegrees:0}};
const variants=[
 {footprint:{type:'l',notchWidth:4,notchDepth:4},area:104,ids:['front','right','notch-back','notch-right','back','left'],hole:[4,-3]},
 {footprint:{type:'u',notchWidth:4,notchDepth:4},area:104,ids:['front','right','back','courtyard-right','courtyard-back','courtyard-left','back-left','left'],hole:[0,-3]},
 {footprint:{type:'wing',wingWidth:4,wingDepth:4,wingOffset:3},area:96,ids:['front','wing-front-return','wing-front','right','wing-back','wing-back-return','back','left'],hole:[4,3.8]},
];
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
const meshes=(group,role)=>{const a=[];group.traverse(o=>{if(o.isMesh&&o.userData.role===role)a.push(o)});return a};
function hit(group,origin,direction){group.updateMatrixWorld(true);return new Raycaster(new Vector3(...origin),new Vector3(...direction)).intersectObjects(group.children,true)}

test('backwards-compatible rectangle facade IDs and outward orientation',()=>{
 const f=listBuildingFacades(base);assert.deepEqual(f.map(x=>x.id),['front','back','left','right']);
 const front=f.find(x=>x.id==='front');assert.deepEqual(front.start,[-6,5]);assert.deepEqual(front.end,[6,5]);assert.deepEqual(front.outward,[0,1]);near(front.length,12);
 const left=f.find(x=>x.id==='left');assert.deepEqual(left.start,[-6,-5]);assert.deepEqual(left.end,[-6,5]);assert.deepEqual(left.outward,[-1,0]);near(left.length,10);
});
test('parametric outlines expose stable facade IDs and exact non-overlapping area',()=>{
 for(const v of variants){const recipe={...base,footprint:v.footprint};assert.ok(isBuildingRecipe(recipe));const outline=resolveBuildingFootprint(recipe);near(outline.area,v.area);assert.deepEqual(outline.facades.map(x=>x.id),v.ids);assert.equal(new Set(outline.facades.map(x=>x.id)).size,v.ids.length);for(const f of outline.facades){assert.ok(f.length>=1);near(Math.hypot(...f.outward),1);near((f.end[0]-f.start[0])*f.outward[0]+(f.end[1]-f.start[1])*f.outward[1],0)}}
});
test('invalid footprint dimensions, inaccurate wall names and unsupported carports are rejected',()=>{
 for(const footprint of [{type:'l',notchWidth:12,notchDepth:4},{type:'u',notchWidth:11,notchDepth:4},{type:'wing',wingWidth:4,wingDepth:6,wingOffset:5},{type:'u',notchWidth:4,notchDepth:0},{type:'l',notchWidth:NaN,notchDepth:4},{type:'other'}])assert.equal(isBuildingRecipe({...base,footprint}),false);
 assert.equal(isBuildingRecipe({...base,type:'carport',footprint:variants[0].footprint}),false);
 assert.equal(isBuildingRecipe({...base,openings:[{id:'x',kind:'window',style:'fixed',wall:'courtyard-back',floor:0,offset:1,bottom:0,width:1,height:1}]}),false);
});
test('exterior foundation, flat roof and walls follow outline without filling recesses',()=>{
 for(const v of variants){const b=createBuilding({...base,footprint:v.footprint,openings:[]},{resolution:16});
  assert.equal(meshes(b.group,'foundation').length,1);assert.equal(meshes(b.group,'roof').length,1);
  assert.equal(hit(b.group,[...v.hole.slice(0,1),20,v.hole[1]],[0,-1,0]).length,0);
  assert.ok(hit(b.group,[0,20,3],[0,-1,0]).some(x=>x.object.userData.role==='roof'));
  for(const id of v.ids){const facet=b.group.getObjectByName(id);assert.ok(facet);assert.ok(meshes(facet,'wall').length)}
  assert.equal(b.group.children.filter(o=>v.ids.includes(o.name)).length,v.ids.length);b.dispose();
 }
});
test('facade-local aperture placement, styles, selection and resizing remain stable',()=>{
 const recipe={...base,footprint:variants[1].footprint,openings:[]};
 const opening={id:'courtyard-window',kind:'window',style:'fixed',wall:'courtyard-back',floor:0,offset:1,bottom:.7,width:1.2,height:1.2};
 const withOpening=addBuildingOpening(recipe,opening);assert.equal(withOpening.openings.length,1);
 const adjusted=updateBuildingOpening(withOpening,opening.id,{offset:.5,style:'double-casement'});assert.equal(adjusted.openings[0].id,opening.id);assert.equal(adjusted.openings[0].offset,.5);assert.equal(adjusted.openings[0].style,'double-casement');
 assert.throws(()=>updateBuildingOpening(adjusted,opening.id,{offset:3.5}),/fit|overlap|invalid/i);assert.throws(()=>addBuildingOpening(adjusted,{...opening,id:'overlap'}),/fit|overlap|invalid/i);
 const resized={...adjusted,width:14,footprint:{type:'u',notchWidth:5,notchDepth:4}};const layout=resizeOpeningLayout(adjusted,resized);assert.equal(layout[0].id,opening.id);assert.equal(layout[0].width,1.2);assert.equal(layout[0].style,'double-casement');assert.ok(isBuildingRecipe({...resized,openings:layout}));
 const b=createBuilding(adjusted,{resolution:16});const o=b.openingObjects.get(opening.id);assert.ok(o);assert.equal(b.resolveOpening(o.group.children[0]).recipe.wall,'courtyard-back');b.group.updateMatrixWorld(true);const p=o.group.getWorldPosition(new Vector3());near(p.z,-1);near(p.x,.9);b.dispose();
 assert.deepEqual(removeBuildingOpening(adjusted,opening.id).openings,[]);
 assert.throws(()=>resizeOpeningLayout(adjusted,base),/facade|footprint|wall/i);
});
test('automatic openings and explicit per-facade counts honor the shaped facade lengths',()=>{
 for(const v of variants){const recipe={...base,footprint:v.footprint,floors:2,windowCounts:{[v.ids[2]]:[1,0]}};const openings=defaultBuildingOpenings(recipe);assert.ok(isBuildingRecipe({...recipe,openings}));assert.equal(openings.filter(o=>o.wall===v.ids[2]&&o.floor===0&&o.kind==='window').length,1);assert.equal(openings.filter(o=>o.wall===v.ids[2]&&o.floor===1&&o.kind==='window').length,0);assert.equal(new Set(openings.map(o=>o.id)).size,openings.length)}
});
test('shed roof uses continuous slopes over polygon and gutters only on actual exposed eaves',()=>{
 for(const v of variants)for(const rotationDegrees of [0,90,180,270]){const recipe={...base,footprint:v.footprint,roof:{type:'shed',pitchDegrees:18,rotationDegrees},openings:[]};const b=createBuilding(recipe,{resolution:16});assert.ok(meshes(b.group,'roof').length);assert.ok(meshes(b.group,'gutter').length);assert.equal(hit(b.group,[v.hole[0],30,v.hole[1]],[0,-1,0]).length,0);const a=hit(b.group,[0,30,3],[0,-1,0]).find(x=>x.object.userData.role==='roof');assert.ok(a);b.dispose();}
});

test('connected gables form continuous roof envelopes with crossing ridges and no courtyard fill',()=>{
 for(const v of variants){const rotationDegrees=v.footprint.type==='wing'?90:0;const recipe={...base,footprint:v.footprint,roof:{type:'gable',pitchDegrees:30,rotationDegrees},openings:[]};assert.ok(isBuildingRecipe(recipe));assert.equal(isBuildingRecipe({...recipe,roof:{...recipe.roof,rotationDegrees:(rotationDegrees+90)%180}}),false);const b=createBuilding(recipe,{resolution:16});assert.ok(meshes(b.group,'roof').length);assert.ok(meshes(b.group,'gutter').length);assert.equal(hit(b.group,[v.hole[0],30,v.hole[1]],[0,-1,0]).length,0);
  // Entire interior footprint has exactly one top surface at every sample;
  // top and bottom have opposing winding, no stacked volumes from the join.
  for(let z=-4.5;z<5;z+=.73)for(let x=-5.5;x<6;x+=.71){const point=[x,z];const onRoof=hit(b.group,[x,30,z],[0,-1,0]).filter(h=>h.object.userData.role==='roof');assert.ok(onRoof.length<=1,`${v.footprint.type} overlapping roof at ${point}`);}
  b.dispose();}
});

test('facade coordinates and multi-building hit ownership work in local and transformed scenes',async()=>{
 const {facadePoint,facadeCoordinates,openingCoordinatesAtPoint,resolveBuildingHit}=await import('../dist/index.js');
 const r={...base,footprint:variants[1].footprint,openings:[{id:'one',kind:'window',style:'fixed',wall:'courtyard-right',floor:0,offset:1,bottom:.7,width:1,height:1}]};
 const side=listBuildingFacades(r).find(f=>f.id==='courtyard-right');const p=facadePoint(side,1.3,.14);const c=facadeCoordinates(side,p);near(c.offset,1.3);near(c.normalOffset,.14);
 const a=createBuilding(r,{resolution:16}),b=createBuilding(r,{resolution:16});b.group.position.set(25,2,7);b.group.rotation.y=Math.PI/2;b.group.updateMatrixWorld(true);
 const child=b.openingObjects.get('one').group.children[0];const own=resolveBuildingHit([a,b],child);assert.equal(own.building,b);assert.equal(own.opening.recipe.id,'one');assert.equal(own.facade.id,'courtyard-right');
 const wall=meshes(a.group.getObjectByName('left'),'wall')[0];const wallHit=resolveBuildingHit([a,b],wall);assert.equal(wallHit.building,a);assert.equal(wallHit.facade.id,'left');assert.equal(wallHit.opening,undefined);
 const wp=b.group.localToWorld(new Vector3(p[0],.32+.7,p[1])),local=b.group.worldToLocal(wp);const o=openingCoordinatesAtPoint(r,side.id,[local.x,local.y,local.z]);near(o.offset,1.3);near(o.bottom,.7);assert.equal(o.floor,0);near(o.normalOffset,.14);
 a.dispose();b.dispose();assert.equal(resolveBuildingHit([a,b],child),undefined);
});
test('shaped recesses reject corner-overlapping aperture trim and intersecting access ramps',()=>{
 const r={...base,footprint:variants[1].footprint,entranceAccess:'wide',openings:[{id:'door',kind:'door',style:'single',wall:'courtyard-back',floor:0,offset:.10,bottom:0,width:1,height:2}]};
 assert.ok(isBuildingRecipe(r));assert.throws(()=>createBuilding(r,{resolution:16}),/access.*intersect/i);
 assert.equal(isBuildingRecipe({...r,openings:[{...r.openings[0],offset:0}]}),false);
 assert.doesNotThrow(()=>createBuilding({...r,entranceAccess:'none'},{resolution:16}).dispose());
});
test('gable patches cover the whole expanded footprint exactly once and join continuously',async()=>{
 const {offsetFootprintOutline}=await import('../dist/index.js');const {createFootprintRoofField,polygonArea,pointInFootprint}=await import('../dist/roof-field.js');
 for(const v of variants){const rotationDegrees=v.footprint.type==='wing'?90:0;const r={...base,footprint:v.footprint,roof:{type:'gable',pitchDegrees:30,rotationDegrees},openings:[]};const outline=offsetFootprintOutline(resolveBuildingFootprint(r).outline,.25),field=createFootprintRoofField(r,outline,.25);near(field.patches.reduce((a,p)=>a+polygonArea(p.polygon),0),polygonArea(outline));
  const b=createBuilding(r,{resolution:16}),roof=meshes(b.group,'roof')[0];b.group.updateMatrixWorld(true);
  for(let z=-5.15;z<5.2;z+=.473)for(let x=-6.17;x<6.2;x+=.617){const hs=new Raycaster(new Vector3(x,25,z),new Vector3(0,-1,0)).intersectObject(roof);assert.equal(hs.length,pointInFootprint([x,z],outline)?1:0,`${v.footprint.type} at ${x}, ${z}`);}
  // Every emitted polygon vertex agrees with the global upper envelope.
  for(const p of field.patches)for(const [x,z] of p.polygon)near(p.plane.a*x+p.plane.b*z+p.plane.c,field.heightAt([x,z]),1e-5);
  b.dispose();
 }
});

test('automatic garage and shed fixed windows never overlap wing or front garage ports',()=>{
 const smallWing={...base,type:'shed',footprint:{type:'wing',wingWidth:4,wingDepth:4,wingOffset:3},garageDoors:{count:1,width:2.5,height:2.125}};
 // There is insufficient space beside a centered standard garage port.
 const narrow=defaultBuildingOpenings(smallWing);
 assert.ok(isBuildingRecipe({...smallWing,openings:narrow}));
 assert.equal(narrow.filter(o=>o.wall==='wing-front'&&o.kind==='door').length,1);
 assert.equal(narrow.filter(o=>o.wall==='wing-front'&&o.kind==='window').length,0);
 const wider={...smallWing,width:14,footprint:{...smallWing.footprint,wingWidth:6}};
 const wide=defaultBuildingOpenings(wider),fixed=wide.find(o=>o.wall==='wing-front'&&o.kind==='window'),port=wide.find(o=>o.wall==='wing-front'&&o.kind==='door');
 assert.ok(fixed);assert.equal(fixed.width,.8);assert.equal(fixed.style,'fixed');
 assert.ok(fixed.offset+fixed.width<=port.offset-.18+1e-8||fixed.offset>=port.offset+port.width+.18-1e-8);
 assert.ok(isBuildingRecipe({...wider,openings:wide}));
 for(const type of ['house','garage','shed','accessory-dwelling'])for(const footprint of [undefined,...variants.map(v=>v.footprint)]){
  const r={...base,type,footprint,garageDoors:{count:1,width:2.5,height:2.125}};
  const openings=defaultBuildingOpenings(r);
  assert.ok(isBuildingRecipe({...r,openings}),type+' '+(footprint?.type??'rectangle'));
  const model=createBuilding(r,{resolution:16});model.dispose();
 }
 const centered=defaultBuildingOpenings({...smallWing,garageDoors:{...smallWing.garageDoors,count:0}}).find(o=>o.wall==='wing-front'&&o.kind==='window');
 assert.equal(centered.offset,1.6);
});

test('resizing shaped facade openings preserves mandatory inset clearance and legal exact fits',()=>{
 const r={...base,footprint:{type:'u',notchWidth:4,notchDepth:4},openings:[
  {id:'left-edge',kind:'window',style:'fixed',wall:'courtyard-back',floor:0,offset:.10,bottom:.4,width:1.2,height:1},
  {id:'right-edge',kind:'window',style:'fixed',wall:'courtyard-back',floor:0,offset:2.7,bottom:.4,width:1.2,height:1}
 ]};
 assert.ok(isBuildingRecipe(r));
 for(const notchWidth of [3.9,3,2.6,4.2]){
  const n={...r,footprint:{...r.footprint,notchWidth}},opened=resizeOpeningLayout(r,n);
  assert.ok(isBuildingRecipe({...n,openings:opened}));near(opened[0].offset,.10);near(opened[1].offset+opened[1].width,notchWidth-.10);
  assert.deepEqual(opened.map(o=>[o.id,o.width]),r.openings.map(o=>[o.id,o.width]));
 }
 assert.throws(()=>resizeOpeningLayout(r,{...r,footprint:{...r.footprint,notchWidth:2.59}}),/fit/i);
 const rect={...base,openings:[{...r.openings[0],wall:'front',offset:0}]};
 const shaped={...rect,footprint:r.footprint};
 near(resizeOpeningLayout(rect,shaped)[0].offset,.10);
 const centered={...r,openings:[{id:'door',kind:'door',style:'single',wall:'courtyard-back',floor:0,offset:1.5,bottom:0,width:1,height:2}]};
 near(resizeOpeningLayout(centered,{...centered,footprint:{...r.footprint,notchWidth:3.9}})[0].offset,1.45);
 const mixed={...r,openings:[{...r.openings[0],width:1.1},{...centered.openings[0]},{...r.openings[1],width:1.2}]};
 for(const notchWidth of [3.8,4.4]){
  const n={...mixed,footprint:{...mixed.footprint,notchWidth}},opened=resizeOpeningLayout(mixed,n);
  assert.ok(isBuildingRecipe({...n,openings:opened}));
  near(opened[0].offset,.10);near(opened[1].offset+opened[1].width/2,notchWidth/2);near(opened[2].offset+opened[2].width,notchWidth-.10);
  assert.deepEqual(opened.map(o=>[o.id,o.width]),mixed.openings.map(o=>[o.id,o.width]));
 }
});
