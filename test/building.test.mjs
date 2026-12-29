import test from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Vector3, Mesh, Raycaster } from 'three';
import * as ytra from '../dist/index.js';
const recipe={schemaVersion:1,type:'house',seed:42,width:10,depth:8,floors:1,floorHeight:2.7,roof:{type:'gable',pitchDegrees:30}};
test('building geometry has metre-scale footprint and roof height; explicit empty openings preserved',()=>{
 const b=ytra.createBuilding({...recipe,openings:[]},{resolution:32});
 const box=new Box3().setFromObject(b.group);const size=box.getSize(new Vector3());
 assert.ok(size.x>=10&&size.x<11);assert.ok(size.z>=8&&size.z<9);assert.ok(size.y>4.8&&size.y<6);
 assert.equal(b.openings.length,0);b.dispose();
});
test('automatic openings and additional storey change real geometry',()=>{
 const a=ytra.createBuilding(recipe,{resolution:32}),b=ytra.createBuilding({...recipe,floors:2},{resolution:32});
 assert.ok(a.openings.length>0);assert.ok(b.openings.some(o=>o.floor===1));assert.ok(new Box3().setFromObject(b.group).max.y-new Box3().setFromObject(a.group).max.y>2.6);
 a.dispose();b.dispose();
});
test('actual facade hole and opaque glazing at explicit window',()=>{
 const r={...recipe,openings:[{id:'w',kind:'window',style:'double-casement',wall:'front',floor:0,offset:2,bottom:0.8,width:1.6,height:1.4}]};
 const b=ytra.createBuilding(r,{resolution:32});b.group.updateMatrixWorld(true);
 const ray=new Raycaster(new Vector3(-2.8,1.65,10),new Vector3(0,0,-1));
 const hits=ray.intersectObjects(b.group.children,true);
 assert.ok(hits.length);assert.equal(hits[0].object.userData.role,'glass');
 assert.equal(hits[0].object.material.transparent,false);assert.equal(hits[0].object.material.opacity,1);
 b.dispose();
});
test('flat and shed roof builders have distinct heights and release geometry',()=>{
 for(const type of ['flat','shed']){
  const b=ytra.createBuilding({...recipe,roof:{type,pitchDegrees:type==='flat'?0:20}},{resolution:32});
  const max=new Box3().setFromObject(b.group).max.y;
  assert.ok(type==='flat'?max<3.6:max>5.5);let disposed=0;
  b.group.traverse(o=>{if(o instanceof Mesh)o.geometry.addEventListener('dispose',()=>disposed++)});
  b.dispose();assert.ok(disposed>0);const n=disposed;b.dispose();assert.equal(disposed,n);
 }
});
test('explicit invalid or extreme recipe rejects before expensive geometry',()=>{
 assert.throws(()=>ytra.createBuilding({...recipe,width:Infinity}));
 assert.throws(()=>ytra.createBuilding({...recipe,floors:100000}));
});
test('shared material cache reuses unchanged textures and releases entries on disposal',()=>{
 const cache=new ytra.BuildingMaterialCache(),a=ytra.createBuilding(recipe,{resolution:32,materialCache:cache});
 const count=cache.size;assert.ok(count>0);
 const b=ytra.createBuilding({...recipe,width:12},{resolution:32,materialCache:cache});assert.equal(cache.size,count);
 a.dispose();assert.equal(cache.size,count);b.dispose();assert.equal(cache.size,0);
});
test('rotated gable ridge changes its real axis for rectangular footprints',()=>{
 const base={...recipe,width:12,depth:6,openings:[]};
 const a=ytra.createBuilding({...base,roof:{type:'gable',pitchDegrees:30,rotationDegrees:0}},{resolution:32});
 const b=ytra.createBuilding({...base,roof:{type:'gable',pitchDegrees:30,rotationDegrees:90}},{resolution:32});
 function ridgeSpan(building){building.group.updateMatrixWorld(true);let ridge;building.group.traverse(o=>{if(o.userData.role==='ridge')ridge=o;});return new Box3().setFromObject(ridge).getSize(new Vector3());}
 const x=ridgeSpan(a),z=ridgeSpan(b);assert.ok(x.x>x.z*3);assert.ok(z.z>z.x*3);assert.ok(new Box3().setFromObject(b.group).max.y>new Box3().setFromObject(a.group).max.y+1);
 a.dispose();b.dispose();
});
test('shed roof orientation flips the high wall, including 90 degree rotation',()=>{
 const highPoint=(rotationDegrees)=>{const b=ytra.createBuilding({...recipe,roof:{type:'shed',pitchDegrees:25,rotationDegrees},openings:[]},{resolution:32});b.group.updateMatrixWorld(true);const ray=(x,z)=>new Raycaster(new Vector3(x,20,z),new Vector3(0,-1,0)).intersectObjects(b.group.children,true)[0].point.y;
 const result={front:ray(0,3.8),back:ray(0,-3.8),left:ray(-4.8,0),right:ray(4.8,0)};b.dispose();return result;};
 const a=highPoint(0),b=highPoint(180),c=highPoint(90);assert.ok(a.back>a.front+2);assert.ok(b.front>b.back+2);assert.ok(c.left>c.right+2);
});
test('roof rotation is optional and only accepts cardinal turns',()=>{
 assert.ok(ytra.isBuildingRecipe({...recipe,roof:{type:'gable',pitchDegrees:30,rotationDegrees:90}}));
 assert.equal(ytra.isBuildingRecipe({...recipe,roof:{type:'gable',pitchDegrees:30,rotationDegrees:45}}),false);
});
test('custom window and door dimensions are retained for every supported opening style',()=>{
 const windowStyles=['fixed','casement','double-casement','picture','sliding','arched','bay'];
 const doorStyles=['single','double','french','sliding','garage-sectional','garage-roller','barn'];
 for(const [kind,styles] of [['window',windowStyles],['door',doorStyles]])for(const style of styles){
  const opening={id:'custom',kind,style,wall:'front',floor:0,offset:1,bottom:kind==='door'?0:.6,width:1.75,height:kind==='door'?2.25:1.55};
  const b=ytra.createBuilding({...recipe,openings:[opening]},{resolution:32});assert.deepEqual(b.openings[0],opening);b.dispose();
 }
});
test('ground-level entrance has no elevated foundation or steps',()=>{
 const b=ytra.createBuilding({...recipe,foundationHeight:0,entranceAccess:'auto'},{resolution:32});
 const box=new Box3().setFromObject(b.group);assert.ok(box.min.y>=-1e-6);
 let foundations=0,steps=0;b.group.traverse(o=>{if(o.userData.role==='foundation')foundations++;if(o.userData.role==='entry-step')steps++;});assert.equal(foundations,0);assert.equal(steps,0);b.dispose();
});
test('raised house stairs reach the door threshold from ground',()=>{
 const b=ytra.createBuilding({...recipe,foundationHeight:.85,entranceAccess:'straight'},{resolution:32});
 b.group.updateMatrixWorld(true);const stairs=[];b.group.traverse(o=>{if(o.userData.role==='entry-step')stairs.push(o);});
 assert.ok(stairs.length>=5);const extents=stairs.map(o=>new Box3().setFromObject(o));assert.ok(Math.abs(Math.min(...extents.map(x=>x.min.y)))<1e-6);assert.ok(Math.abs(Math.max(...extents.map(x=>x.max.y))-.85)<1e-5);
 assert.ok(extents.every(x=>x.min.z>=4-.001));b.dispose();
});
test('raised garage automatic access uses a ramp rather than stairs',()=>{
 const b=ytra.createBuilding({...recipe,type:'garage',foundationHeight:.45,entranceAccess:'auto'},{resolution:32});
 const ramps=[];b.group.traverse(o=>{if(o.userData.role==='entry-ramp')ramps.push(o);});assert.equal(ramps.length,1);const box=new Box3().setFromObject(b.group);assert.ok(box.min.y>=-1e-6);b.dispose();
});
test('foundation/access options are validated',()=>{
 assert.ok(ytra.isBuildingRecipe({...recipe,foundationHeight:0,entranceAccess:'wide'}));
 for(const r of [{...recipe,foundationHeight:-.5},{...recipe,foundationHeight:3},{...recipe,entranceAccess:'bad'}])assert.equal(ytra.isBuildingRecipe(r),false);
});
test('window counts control each facade and floor independently for every building kind',()=>{
 const counts={front:[3,1],back:[0,2],left:[2,0],right:[1,3]};
 for(const type of ['house','garage','shed','carport','accessory-dwelling']){
  const r={...recipe,type,width:12,depth:10,floors:2,windowCounts:counts};
  const b=ytra.createBuilding(r,{resolution:32});
  for(const [wall,byFloor] of Object.entries(counts))for(let floor=0;floor<2;floor++){
   assert.equal(b.openings.filter(o=>o.kind==='window'&&o.wall===wall&&o.floor===floor).length,byFloor[floor],type+' '+wall+' '+floor);
  }
  assert.ok(ytra.isBuildingRecipe({...r,openings:b.openings}));b.dispose();
 }
});
test('window counts cannot silently overfill narrow walls',()=>{
 const r={...recipe,width:2,depth:2,windowCounts:{front:[12]}};
 assert.throws(()=>ytra.createBuilding(r,{resolution:32}),/windows.*fit|fit.*windows/i);
 assert.equal(ytra.isBuildingRecipe({...recipe,windowCounts:{front:[-1]}}),false);
 assert.equal(ytra.isBuildingRecipe({...recipe,windowCounts:{left:[13]}}),false);
});
test('window layout respects multiple custom doors on the same facade',()=>{
 const doors=[{id:'door-a',wall:'front',floor:0,kind:'door',style:'double',offset:1,bottom:0,width:2,height:2.1},{id:'door-b',wall:'front',floor:0,kind:'door',style:'single',offset:7,bottom:0,width:1,height:2.1}];
 const windows=ytra.layoutFacadeWindows(recipe,'front',0,3,doors);assert.equal(windows.length,3);assert.ok(ytra.isBuildingRecipe({...recipe,openings:[...doors,...windows]}));
});
test('garage automatic ports use a standard size and centered multiple doors',()=>{
 const base={...recipe,type:'garage',width:8,depth:6,foundationHeight:0,entranceAccess:'auto'};
 const a=ytra.createBuilding(base,{resolution:32});const single=a.openings.find(o=>o.kind==='door');
 assert.equal(single.width,2.5);assert.equal(single.height,2.125);assert.ok(Math.abs(single.offset+single.width/2-4)<1e-8);a.dispose();
 const b=ytra.createBuilding({...base,garageDoors:{count:2,width:2.8,height:2.3,style:'garage-roller'}},{resolution:32});
 const doors=b.openings.filter(o=>o.kind==='door').sort((x,y)=>x.offset-y.offset);assert.equal(doors.length,2);
 assert.ok(doors.every(o=>o.width===2.8&&o.height===2.3&&o.style==='garage-roller'));
 assert.ok(Math.abs((doors[0].offset+doors[1].offset+doors[1].width)/2-4)<1e-8);
 assert.ok(ytra.isBuildingRecipe({...base,openings:b.openings}));b.dispose();
});
test('garage door count and dimensions validate and cannot overfill facade',()=>{
 const r={...recipe,type:'garage',width:5,garageDoors:{count:3,width:2.5,height:2.125}};
 assert.throws(()=>ytra.createBuilding(r,{resolution:32}),/garage doors.*fit/i);
 assert.ok(!ytra.isBuildingRecipe({...r,garageDoors:{count:9,width:2.5,height:2.125}}));
 assert.ok(!ytra.isBuildingRecipe({...r,garageDoors:{count:1,width:0,height:2.125}}));
});
test('shed corner trim follows the high side to the underside of rotated roof',()=>{
 for(const rotationDegrees of [0,90,180,270]){
  const r={...recipe,roof:{type:'shed',pitchDegrees:30,rotationDegrees},openings:[]};
  const b=ytra.createBuilding(r,{resolution:32});b.group.updateMatrixWorld(true);
  const trims=[];b.group.traverse(o=>{if(o.userData.role==='corner-trim')trims.push(new Box3().setFromObject(o));});
  const height=Math.max(...trims.map(t=>t.max.y));assert.ok(height>r.floorHeight+3,rotationDegrees+' high corner trim stops at wall height');
  assert.ok(new Box3().setFromObject(b.group).max.y-height<.5);b.dispose();
 }
});

test('resizing custom openings preserves aperture sizes and centered entrance even with asymmetric windows',()=>{
 const door={id:'door',kind:'door',style:'single',wall:'front',floor:0,offset:4.3,bottom:0,width:1.4,height:2.1};
 const win={id:'manual',kind:'window',style:'fixed',wall:'front',floor:0,offset:1,bottom:.8,width:1.25,height:1};
 const side={...win,id:'side',wall:'left',offset:3.375};
 const before={...recipe,openings:[door,win,side]},after={...before,width:14,depth:12};
 const openings=ytra.resizeOpeningLayout(before,after);
 assert.ok(Math.abs(openings[0].offset+door.width/2-7)<1e-8);
 assert.ok(Math.abs(openings[2].offset+side.width/2-6)<1e-8);
 assert.equal(openings[1].width,win.width);assert.equal(openings[0].height,door.height);
 assert.ok(openings[1].offset>win.offset);assert.ok(ytra.isBuildingRecipe({...after,openings}));
 const back=ytra.resizeOpeningLayout({...after,openings},before);assert.ok(back.every((o,i)=>Math.abs(o.offset-before.openings[i].offset)<1e-8));
});
test('resizing garage ports and windows keeps the centered group and rejects impossible fit',()=>{
 const prior={...recipe,type:'garage',garageDoors:{count:2,width:2.5,height:2.125}};
 const before={...prior,openings:ytra.defaultBuildingOpenings(prior)};
 const after={...before,width:14,depth:5};
 const openings=ytra.resizeOpeningLayout(before,after),doors=openings.filter(o=>o.kind==='door');
 assert.equal(doors.length,2);assert.ok(Math.abs((doors[0].offset+doors[1].offset+doors[1].width)/2-7)<1e-8);
 assert.ok(doors.every(o=>o.width===2.5));assert.ok(ytra.isBuildingRecipe({...after,openings}));
 assert.throws(()=>ytra.resizeOpeningLayout(before,{...after,width:4}),/fit/i);
});
test('resizing preserves wall order and vertical stacked apertures without overlap',()=>{
 const a={id:'low',kind:'window',style:'fixed',wall:'left',floor:0,offset:1,bottom:.1,width:1,height:.65};
 const b={...a,id:'high',offset:1.2,bottom:1.1};
 const c={...a,id:'other',offset:5};
 const before={...recipe,openings:[a,b,c]};
 const after={...before,depth:3.5,floorHeight:2.1};
 const openings=ytra.resizeOpeningLayout(before,after);
 assert.ok(ytra.isBuildingRecipe({...after,openings}));
 assert.ok(Math.abs(openings[1].offset-openings[0].offset-.2)<1e-8);
 assert.ok(openings[2].offset>openings[1].offset);
});

test('flat roof has four perimeter fascia boards with clean butt joints and no roof overlap',()=>{
 const b=ytra.createBuilding({...recipe,roof:{type:'flat',pitchDegrees:0},openings:[]},{resolution:32});
 b.group.updateMatrixWorld(true);const boards=[],roof=[];
 b.group.traverse(o=>{if(o.userData.role==='fascia')boards.push(new Box3().setFromObject(o));if(o.userData.role==='roof')roof.push(new Box3().setFromObject(o));});
 assert.equal(boards.length,4);assert.equal(roof.length,1);
 const positiveOverlap=(a,b)=>['x','y','z'].every(axis=>Math.min(a.max[axis],b.max[axis])-Math.max(a.min[axis],b.min[axis])>1e-6);
 for(let i=0;i<boards.length;i++){assert.ok(!positiveOverlap(boards[i],roof[0]));for(let j=i+1;j<boards.length;j++)assert.ok(!positiveOverlap(boards[i],boards[j]));}
 assert.ok(boards.every(a=>a.max.y>=roof[0].max.y-1e-6&&a.min.y<=roof[0].min.y+1e-6));b.dispose();
});
test('shed roof uses two sloped side boards and two end fascia boards without crossing the roof panel',()=>{
 for(const rotationDegrees of [0,90,180,270]){
  const b=ytra.createBuilding({...recipe,roof:{type:'shed',pitchDegrees:25,rotationDegrees},openings:[]},{resolution:32});b.group.updateMatrixWorld(true);
  let panel;const boards=[];
  b.group.traverse(o=>{if(o.userData.role==='roof')panel=o;if(['fascia','bargeboard'].includes(o.userData.role))boards.push(o);});
  assert.equal(boards.length,4);
  const localBox=o=>{o.geometry.computeBoundingBox();const {min,max}=o.geometry.boundingBox,box=new Box3();for(const x of [min.x,max.x])for(const y of [min.y,max.y])for(const z of [min.z,max.z])box.expandByPoint(panel.worldToLocal(o.localToWorld(new Vector3(x,y,z))));return box;};
  const r=localBox(panel),boxes=boards.map(localBox);
  const overlap=(a,b)=>['x','y','z'].every(axis=>Math.min(a.max[axis],b.max[axis])-Math.max(a.min[axis],b.min[axis])>1e-6);
  for(let i=0;i<boxes.length;i++){assert.ok(!overlap(boxes[i],r));for(let j=i+1;j<boxes.length;j++)assert.ok(!overlap(boxes[i],boxes[j]));}
  assert.ok(boxes.every(box=>box.max.y>=r.max.y-1e-6&&box.min.y<=r.min.y+1e-6));b.dispose();
 }
});

test('centered entrance stays anchored when a stacked transom extends beyond its sides',()=>{
 const door={id:'door',kind:'door',style:'single',wall:'front',floor:0,offset:4.5,bottom:0,width:1,height:1.9};
 const transom={id:'transom',kind:'window',style:'fixed',wall:'front',floor:0,offset:3,bottom:2,width:3,height:.6};
 const before={...recipe,openings:[door,transom]};
 const after={...before,width:14};
 const result=ytra.resizeOpeningLayout(before,after);
 assert.ok(Math.abs(result[0].offset+.5-7)<1e-8);
 assert.ok(Math.abs(result[1].offset-result[0].offset+1.5)<1e-8);
 assert.ok(ytra.isBuildingRecipe({...after,openings:result}));
});

test('gable and shed roof drainage has rounded channels and downspouts at the low eaves',()=>{
 for(const type of ['gable','shed'])for(const rotationDegrees of [0,90,180,270]){
  const r={...recipe,roof:{type,pitchDegrees:25,rotationDegrees},openings:[]};
  const b=ytra.createBuilding(r,{resolution:32});b.group.updateMatrixWorld(true);
  const gutters=[],pipes=[],fascias=[];
  b.group.traverse(o=>{if(o.userData.role==='gutter')gutters.push(o);if(o.userData.role==='downspout')pipes.push(o);if(o.userData.role==='fascia')fascias.push(new Box3().setFromObject(o));});
  assert.equal(gutters.length,type==='gable'?2:1);assert.equal(pipes.length,gutters.length);
  for(const g of gutters){assert.notEqual(g.geometry.type,'BoxGeometry');const box=new Box3().setFromObject(g);
   for(const f of fascias)assert.ok(!['x','y','z'].every(axis=>Math.min(box.max[axis],f.max[axis])-Math.max(box.min[axis],f.min[axis])>1e-6));
   assert.ok(pipes.some(p=>p.material===g.material));
  }
  assert.ok(pipes.every(p=>new Box3().setFromObject(p).min.y<.3));b.dispose();
 }
});
test('drainage material is white by default and customizable separately from white trim',()=>{
 const plain=ytra.createBuilding(recipe,{resolution:32});
 const custom=ytra.createBuilding({...recipe,materials:{gutter:ytra.getMaterialPreset('window-charcoal-aluminum',{baseColor:'#172a3d'})},surfaces:{gutters:'gutter'}},{resolution:32});
 const texture=b=>{let m;b.group.traverse(o=>{if(o.userData.role==='gutter')m=o.material;});return m.map.image.data;};
 const mean=a=>{let v=0;for(let i=0;i<a.length;i+=4)v+=a[i]+a[i+1]+a[i+2];return v/(a.length/4*3);};
 assert.ok(mean(texture(plain))>180);assert.ok(mean(texture(custom))<90);
 plain.dispose();custom.dispose();
});

test('windows use recessed separate frame, sashes, mullions and glazing with distinct layouts',()=>{
 const styles=[['casement',1],['double-casement',2],['triple-casement',3],['traditional-cross',4],['picture',1],['georgian',6]];
 for(const [style,panes] of styles){
  const opening={id:'w',kind:'window',wall:'front',floor:0,offset:4.4,width:1.2,bottom:.8,height:1.5,style};
  const b=ytra.createBuilding({...recipe,openings:[opening]},{resolution:32});b.group.updateMatrixWorld(true);
  const elements=role=>{const out=[];b.group.traverse(o=>{if(o.userData.role===role)out.push(new Box3().setFromObject(o));});return out;};
  assert.equal(elements('glass').length,panes,style);
  assert.ok(elements('frame').length>=4);assert.ok(elements('casing').length>=3);
  assert.ok(elements('glass').every(box=>box.max.z<recipe.depth/2-.05));
  if(style!=='picture')assert.ok(elements('sash').length>=4,style);
  if(panes>1)assert.ok(elements('mullion').length>0,style);
  assert.equal(elements('sill').length,1);b.dispose();
 }
});
test('standard windows leave a visible lintel below the top of every storey',()=>{
 const r={...recipe,floors:2};
 const windows=ytra.defaultBuildingOpenings(r).filter(o=>o.kind==='window');
 assert.ok(windows.every(o=>o.width<=1.2+1e-8&&o.height<=1.5+1e-8&&r.floorHeight-o.bottom-o.height>=.30-1e-8));
});
test('pan-tile roofs use bounded physical relief rather than only a flat surface',()=>{
 const r={...recipe,materials:{roof:ytra.getMaterialPreset('roof-double-pan')},surfaces:{roof:'roof'},openings:[]};
 const b=ytra.createBuilding(r,{resolution:32});const roofSurfaces=[];
 b.group.traverse(o=>{if(o.userData.role==='roof-relief')roofSurfaces.push(o);});
 assert.equal(roofSurfaces.length,2);
 for(const mesh of roofSurfaces){const p=mesh.geometry.attributes.position,y=Array.from({length:p.count},(_,i)=>p.getY(i));assert.ok(p.count>100&&p.count<=100000);assert.ok(Math.max(...y)-Math.min(...y)>.012);}
 b.dispose();
});
