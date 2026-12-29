import { Group, Mesh, BoxGeometry, PlaneGeometry, BufferGeometry, Float32BufferAttribute, MeshStandardMaterial, DoubleSide, Shape, ExtrudeGeometry, TubeGeometry, CurvePath, LineCurve3, QuadraticBezierCurve3, Vector3, CylinderGeometry } from 'three';
import type { Material, Object3D } from 'three';
import { isBuildingRecipe, resolveMaterialRecipe } from './recipe.js';
import type { BuildingRecipeV1, OpeningRecipe, WindowRecipe, DoorRecipe, Wall, MaterialRecipe } from './recipe.js';
import { resolveBuildingFootprint, listBuildingFacades, getBuildingFacade, facadePoint, facadeCoordinates, offsetFootprintOutline } from './footprint.js';
import type { BuildingFacade, FootprintPoint } from './footprint.js';
import { createFootprintRoofField, pointInFootprint } from './roof-field.js';
import { footprintPrismGeometry, footprintRoofGeometry, footprintFasciaGeometry } from './footprint-geometry.js';
import { generateMaterialMaps, createMaterialSurfaceSampler } from './materials.js';
import { createPbrMaterial } from './three-material.js';
import type { PbrMaterialHandle } from './three-material.js';
import { getMaterialPreset } from './presets.js';

export interface BuildingOptions { readonly resolution?:number; readonly anisotropy?:number; readonly materialCache?:BuildingMaterialCache }
export interface OpeningObject { readonly recipe:OpeningRecipe; readonly group:Group }
export interface BuildingHandle {
 readonly group:Group;
 readonly facades:readonly BuildingFacade[];
 readonly openings:readonly OpeningRecipe[];
 /** Individual window and door groups indexed by blueprint ID (unique within this building). */
 readonly openingObjects:ReadonlyMap<string,OpeningObject>;
 /** Resolve a raycast intersection's object, including any component of a window or door. */
 resolveOpening(object:Object3D):OpeningObject|undefined;
 dispose():void;
}
export interface BuildingHit {
 readonly building:BuildingHandle;
 readonly opening?:OpeningObject;
 readonly facade?:BuildingFacade;
}
/** Identify the owner of a Three.js raycast hit among building handles. This
 * uses ancestry, not global state, mesh names or host-specific scene logic. */
export function resolveBuildingHit(buildings:Iterable<BuildingHandle>,object:Object3D):BuildingHit|undefined{
 const owners=new Map<Object3D,BuildingHandle>(Array.from(buildings,b=>[b.group,b]));let facadeId:string|undefined;
 for(let current:Object3D|null=object;current;current=current.parent){
  if(current.userData.role==='facade')facadeId=current.userData.facadeId as string;
  const building=owners.get(current);if(!building)continue;
  const opening=building.resolveOpening(object),facade=building.facades.find(f=>f.id===(opening?.recipe.wall??facadeId));
  return {building,...(opening?{opening}:{}),...(facade?{facade}:{})};
 }return undefined;
}
/** Convert a building-local XYZ point into precise opening coordinates on a
 * selected facade. Optionally keep the original storey while moving vertically. */
export function openingCoordinatesAtPoint(recipe:BuildingRecipeV1,wall:Wall,point:readonly [number,number,number],storey?:number):{offset:number;bottom:number;floor:number;normalOffset:number}{
 if(!point.every(Number.isFinite))throw new RangeError('Point coordinates must be finite.');
 const h=recipe.floorHeight??2.7,y=point[1]-(recipe.foundationHeight??.32),floor=storey??Math.floor(y/h);
 if(!Number.isInteger(floor)||floor<0||floor>=recipe.floors)throw new RangeError('Point is outside the building storeys; provide a valid storey for an exact movement.');
 return {...facadeCoordinates(getBuildingFacade(recipe,wall),[point[0],point[2]]),floor,bottom:y-floor*h};
}
interface CacheEntry { handle:PbrMaterialHandle; refs:number }
/** Share immutable materials across simultaneous building handles; entries release at zero references. */
export class BuildingMaterialCache {
  private entries=new Map<string,CacheEntry>();
  acquire(recipe:MaterialRecipe,resolution:number,anisotropy:number):{material:Material;release:()=>void}{
    const key=JSON.stringify([recipe.pattern,recipe.baseColor,recipe.tileSize,recipe.repeats,recipe.roughness,recipe.metalness,recipe.reliefMeters,recipe.condition,recipe.seed,resolution,anisotropy]);
    let e=this.entries.get(key);
    if(!e){e={handle:createPbrMaterial(generateMaterialMaps(recipe,{resolution}),{anisotropy}),refs:0};this.entries.set(key,e);}
    e.refs++;const entry=e;let released=false;
    return {material:entry.handle.material,release:()=>{if(released)return;released=true;if(--entry.refs===0){entry.handle.dispose();this.entries.delete(key);}}};
  }
  get size():number{return this.entries.size;}
}
const cap=(x:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,x));
/** Create an exact number of evenly distributed windows on one exterior face/storey,
 * avoiding doors provided by the caller. Throws when the requested count cannot fit.
 */
export function layoutFacadeWindows(recipe:BuildingRecipeV1,wall:Wall,floor:number,count:number,existingDoors:readonly OpeningRecipe[]=[]):OpeningRecipe[]{
 const length=getBuildingFacade(recipe,wall).length,h=recipe.floorHeight??2.7;
 if(!Number.isInteger(count)||count<0||count>12||!Number.isInteger(floor)||floor<0||floor>=recipe.floors)throw new RangeError('Invalid window count or storey');
 if(count===0)return [];
 const margin=.15,gap=.18,minWidth=.35;
 const doors=existingDoors.filter(o=>o.kind==='door'&&o.wall===wall&&o.floor===floor).sort((a,b)=>a.offset-b.offset);
 const available:Array<[number,number]>=[];let cursor=margin;
 for(const door of doors){available.push([cursor,door.offset-margin]);cursor=Math.max(cursor,door.offset+door.width+margin);}
 available.push([cursor,length-margin]);
 const spans=available.filter(([l,r])=>r-l>=minWidth).map(([l,r])=>({l,r,n:0}));
 for(let i=0;i<count;i++){
  const best=spans.filter(s=>(s.r-s.l-s.n*gap)/(s.n+1)>=minWidth).sort((a,b)=>(b.r-b.l-b.n*gap)/(b.n+1)-(a.r-a.l-a.n*gap)/(a.n+1))[0];
  if(!best)throw new RangeError('Too many windows to fit '+wall+' wall, storey '+(floor+1));
  best.n++;
 }
 const result:OpeningRecipe[]=[];let i=0;
 for(const span of spans){
  if(!span.n)continue;const width=Math.min(1.2,(span.r-span.l-(span.n-1)*gap)/span.n),wh=Math.min(1.5,h*.56),bottom=Math.min(.9,h-wh-.30);
  const spacing=(span.r-span.l-span.n*width)/(span.n+1);
  for(let j=0;j<span.n;j++)result.push({id:wall+'-'+floor+'-'+i++,kind:'window',style:'double-casement',wall,floor,offset:span.l+spacing+j*(width+spacing),bottom,width,height:wh});
 }
 return result;
}
/** Centered standard-size garage port layout. No implicit shrinking: invalid
 * lengths or heights fail with an actionable message instead of silent changes. */
export function garageDoorOpenings(recipe:BuildingRecipeV1,wall:Wall=(recipe.footprint?.type==='wing'&&recipe.type!=='garage'?'wing-front':'front')):OpeningRecipe[]{
 const length=getBuildingFacade(recipe,wall).length,h=recipe.floorHeight??2.7,{count,width,height,style}=recipe.garageDoors??{count:1,width:2.5,height:2.125,style:'garage-sectional'};const gap=.30,total=count*width+Math.max(0,count-1)*gap;
 if(count===0)return [];
 if(total>length-.30||height>h-.08)throw new RangeError('Garage doors do not fit the facade or storey height. Increase the building dimensions, reduce count, or choose smaller doors.');
 return Array.from({length:count},(_,i)=>({id:wall==='front'?(count===1?'entrance':'garage-door-'+(i+1)):'wing-garage-door-'+(i+1),kind:'door',style:style??'garage-sectional',wall,floor:0,offset:(length-total)/2+i*(width+gap),bottom:0,width,height}));
}
/** A deterministic starter layout. Explicit openings (including empty []) take precedence. */
export function defaultBuildingOpenings(recipe:BuildingRecipeV1):OpeningRecipe[]{
 const h=recipe.floorHeight??2.7,result:OpeningRecipe[]=[];
 for(const facade of listBuildingFacades(recipe)){
   const {id:wall,length}=facade;
   for(let floor=0;floor<recipe.floors;floor++){
     const entrance=wall==='front'&&floor===0&&recipe.type!=='carport';
     if(entrance){
       if(recipe.type==='garage')result.push(...garageDoorOpenings(recipe,wall));
       else {const dw=Math.min(1.04,length*.48),dh=Math.min(2.1,h-.14);result.push({id:'entrance',wall,floor,kind:'door',style:'single',offset:(length-dw)/2,bottom:0,width:dw,height:dh});}
     }
     if(wall==='wing-front'&&recipe.type!=='garage'&&floor===0&&recipe.garageDoors)result.push(...garageDoorOpenings(recipe,wall));
     const count=recipe.windowCounts?.[wall]?.[floor];
     if(count!==undefined){
       result.push(...layoutFacadeWindows(recipe,wall,floor,count,result.filter(o=>o.kind==='door')));
       continue;
     }
     if(recipe.type==='carport')continue;
     if(recipe.type==='garage'||recipe.type==='shed'){
       if(wall!=='front'&&length>=2.3&&floor===0){
        // Keep the customary centered fixed window on an unoccupied wall.
        // On walls with garage ports find a legal gap beside the ports, or
        // omit this optional default rather than overlap or shrink it.
        const width=.8,margin=.18,centered=(length-width)/2;
        const doors=result.filter(o=>o.kind==='door'&&o.wall===wall&&o.floor===floor).sort((a,b)=>a.offset-b.offset);
        const spans:Array<[number,number]>=[];let cursor=margin;
        for(const door of doors){spans.push([cursor,door.offset-margin]);cursor=Math.max(cursor,door.offset+door.width+margin);}
        spans.push([cursor,length-margin]);
        const candidates=spans.filter(([left,right])=>right-left>=width-1e-9)
          .map(([left,right])=>Math.max(left,Math.min(centered,right-width)))
          .sort((a,b)=>Math.abs(a-centered)-Math.abs(b-centered)||a-b);
        if(candidates.length)result.push({id:wall+'-window',wall,floor,kind:'window',style:'fixed',width,height:Math.min(.65,h*.35),offset:candidates[0]!,bottom:h*.48});
       }
       continue;
     }
     const ww=Math.min(1.2,length*.22),wh=Math.min(1.5,h*.56),bottom=Math.min(.9,h-wh-.30);
     const centers=length>=4.8?[length*.23,length*.77]:entrance?[]:[length*.5];
     for(let i=0;i<centers.length;i++){
       const offset=centers[i]!-ww/2;
       if(result.some(door=>door.wall===wall&&door.floor===floor&&door.kind==='door'&&offset<door.offset+door.width+.18&&offset+ww>door.offset-.18))continue;
       result.push({id:wall+'-'+floor+'-'+i,wall,floor,kind:'window',style:'double-casement',offset,bottom,width:ww,height:wh});
     }
   }
 }
 return result;
}
/** Resize a customized facade layout without stretching its openings.
 * Free spaces between groups scale, while a centered entrance (or centered
 * group of garage ports) stays centered. Overlapping projections, e.g.
 * vertically stacked windows, move as one group so their relative alignment
 * and non-overlap survive. Exact authored offsets are unchanged until the
 * corresponding wall/storey dimension changes. */
export function resizeOpeningLayout(previous:BuildingRecipeV1,next:BuildingRecipeV1):OpeningRecipe[]{
 const original=previous.openings??defaultBuildingOpenings(previous);
 const result=original.filter(o=>o.floor<next.floors).map(o=>({...o}));
 type Cluster={start:number;end:number;indices:number[]};
 const eps=1e-8;
 function resizeAxis(indices:number[],axis:'offset'|'bottom',size:'width'|'height',oldLength:number,newLength:number,anchorDoors:boolean,oldInset=0,newInset=0){
  if((Math.abs(oldLength-newLength)<eps&&Math.abs(oldInset-newInset)<eps)||!indices.length)return;
  const oldStart=oldInset,oldEnd=oldLength-oldInset,newStart=newInset,newEnd=newLength-newInset;
  const clusters:Cluster[]=[];
  const centeredDoors=anchorDoors?indices.filter(i=>result[i]!.kind==='door'):[];
  let anchorStart=Infinity,anchorEnd=-Infinity;
  for(const i of centeredDoors){const o=result[i]!;anchorStart=Math.min(anchorStart,o[axis]);anchorEnd=Math.max(anchorEnd,o[axis]+o[size]);}
  const centered=centeredDoors.length>0&&Math.abs((anchorStart+anchorEnd)/2-oldLength/2)<eps;
  // Keep the relative spacing of a centered set of garage doors.
  const intervals=indices.map(i=>({start:result[i]![axis],end:result[i]![axis]+result[i]![size],indices:[i]}));
  if(centered)intervals.push({start:anchorStart,end:anchorEnd,indices:[]});
  intervals.sort((a,b)=>a.start-b.start);
  for(const interval of intervals){const last=clusters.at(-1);if(last&&interval.start<last.end+eps){last.end=Math.max(last.end,interval.end);last.indices.push(...interval.indices);}else clusters.push({...interval,indices:[...interval.indices]});}
  const anchor=centered?clusters.find(c=>c.start<=anchorStart+eps&&c.end>=anchorEnd-eps):undefined;
  const fitError=()=>new RangeError('Openings do not fit the resized wall or storey. Increase the building dimension or reduce opening sizes/counts.');
  function place(items:Cluster[],oldStart:number,oldEnd:number,newStart:number,newEnd:number){
   const occupied=items.reduce((sum,c)=>sum+c.end-c.start,0),oldFree=oldEnd-oldStart-occupied,newFree=newEnd-newStart-occupied;
   if(newFree<-eps)throw fitError();
   let oldCursor=oldStart,newCursor=newStart;
   const factor=oldFree>eps?Math.max(0,newFree)/oldFree:0;
   for(const c of items){
    // If the original intervals filled the span, expand around the group
    // horizontally, or leave the bottom anchored on a vertical resize.
    const delta=oldFree>eps?(c.start-oldCursor)*factor:axis==='offset'&&c===items[0]?Math.max(0,newFree)/2:0;
    newCursor+=delta;const shift=newCursor-c.start;
    for(const i of c.indices){const o=result[i]!;result[i]={...o,[axis]:Math.max(0,o[axis]+shift)};}
    oldCursor=c.end;newCursor+=c.end-c.start;
   }
  }
  if(anchor){
   const delta=(newLength-oldLength)/2,start=anchor.start+delta,end=anchor.end+delta;
   if(start<newStart-eps||end>newEnd+eps)throw fitError();
   place(clusters.filter(c=>c!==anchor&&c.end<=anchor.start+eps),oldStart,anchor.start,newStart,start);
   place([anchor],anchor.start,anchor.end,start,end);
   place(clusters.filter(c=>c!==anchor&&c.start>=anchor.end-eps),anchor.end,oldEnd,end,newEnd);
  }else place(clusters,oldStart,oldEnd,newStart,newEnd);
 }
 const oldInset=previous.footprint&&previous.footprint.type!=='rectangle' ? .10 : 0,newInset=next.footprint&&next.footprint.type!=='rectangle' ? .10 : 0;
 const oldFacades=new Map(listBuildingFacades(previous).map(f=>[f.id,f]));
 const newFacades=new Map(listBuildingFacades(next).map(f=>[f.id,f]));
 if(result.some(o=>!newFacades.has(o.wall)))throw new RangeError('The next footprint removes a facade with openings. Remove or move those openings before changing its type.');
 for(const [wall,facade] of newFacades)for(let floor=0;floor<Math.min(previous.floors,next.floors);floor++){
  const indices=result.flatMap((o,i)=>o.wall===wall&&o.floor===floor?[i]:[]);
  if(!oldFacades.has(wall)||!indices.length)continue;
  resizeAxis(indices,'offset','width',oldFacades.get(wall)!.length,facade.length,true,oldInset,newInset);
  resizeAxis(indices,'bottom','height',previous.floorHeight??2.7,next.floorHeight??2.7,false);
 }
 // New storeys receive default windows; an explicitly empty layout stays empty.
 if(next.floors>previous.floors&&original.length){
  for(const o of defaultBuildingOpenings(next).filter(o=>o.floor>=previous.floors)){
   let id=o.id;while(result.some(existing=>existing.id===id))id+='-w';
   result.push({...o,id});
  }
 }
 if(!isBuildingRecipe({...next,openings:result}))throw new RangeError('Openings do not fit the resized building. Adjust opening sizes or counts.');
 return result;
}
/** Immutable, validated transactions for precise opening edits. The host may
 * display or move an opening via its stable ID without manipulating meshes. */
export type OpeningPatch = Partial<Omit<WindowRecipe,'id'|'kind'>> | Partial<Omit<DoorRecipe,'id'|'kind'>>;
function withOpenings(recipe:BuildingRecipeV1,openings:OpeningRecipe[]):BuildingRecipeV1{
 const next:BuildingRecipeV1={...recipe,openings,...(recipe.windowCounts?{windowCounts:Object.fromEntries(listBuildingFacades(recipe).map(f=>[f.id,Array.from({length:recipe.floors},(_,floor)=>openings.filter(o=>o.kind==='window'&&o.wall===f.id&&o.floor===floor).length)]))}:{})};
 if(!isBuildingRecipe(next))throw new RangeError('Invalid, overlapping or out-of-bounds opening. No changes were made.');return next;
}
export function addBuildingOpening(recipe:BuildingRecipeV1,opening:OpeningRecipe):BuildingRecipeV1{
 return withOpenings(recipe,[...(recipe.openings??defaultBuildingOpenings(recipe)),{...opening}]);
}
export function updateBuildingOpening(recipe:BuildingRecipeV1,id:string,patch:OpeningPatch):BuildingRecipeV1{
 const openings=recipe.openings??defaultBuildingOpenings(recipe);if(!openings.some(o=>o.id===id))throw new RangeError('Unknown opening '+id);
 if(Object.hasOwn(patch,'id')||Object.hasOwn(patch,'kind'))throw new RangeError('Opening ID and kind are immutable.');
 return withOpenings(recipe,openings.map(o=>o.id===id?{...o,...patch,id:o.id,kind:o.kind} as OpeningRecipe:o));
}
export function removeBuildingOpening(recipe:BuildingRecipeV1,id:string):BuildingRecipeV1{
 const openings=recipe.openings??defaultBuildingOpenings(recipe);if(!openings.some(o=>o.id===id))throw new RangeError('Unknown opening '+id);
 return withOpenings(recipe,openings.filter(o=>o.id!==id));
}
function rectGeometry(w:number,h:number,x=0,y=0):PlaneGeometry{
 const g=new PlaneGeometry(w,h);const uv=g.attributes.uv!;
 for(let i=0;i<uv.count;i++)uv.setXY(i,x+uv.getX(i)*w,y+uv.getY(i)*h);
 return g;
}
function metersBox(w:number,h:number,d:number):BoxGeometry{
 const g=new BoxGeometry(w,h,d);const uv=g.attributes.uv!;
 const scales=[[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]];
 for(let k=0;k<6;k++)for(let j=0;j<4;j++){const i=k*4+j;const [u,v]=scales[k]!;uv.setXY(i,uv.getX(i)*u!,uv.getY(i)*v!);}
 return g;
}
/** Procedural exterior shell. No interiors or compliance claims. All units metres. */
export function createBuilding(recipe:BuildingRecipeV1,options:BuildingOptions={}):BuildingHandle{
 if(!isBuildingRecipe(recipe)||recipe.width<1||recipe.depth<1||recipe.width>70||recipe.depth>70||recipe.floors>8||(recipe.floorHeight??2.7)<1.9||(recipe.floorHeight??2.7)>6||recipe.roof.pitchDegrees>70)throw new RangeError('Invalid or unsupported building dimensions');
 const group=new Group(),cache=options.materialCache??new BuildingMaterialCache(),resolution=options.resolution??128,anisotropy=options.anisotropy??4;
 const local=new Map<string,Material>(), releases:Array<()=>void>=[], geometries:BufferGeometry[]=[];
 const foundationHeight=recipe.foundationHeight??.32;
 const h=recipe.floorHeight??2.7, wallTop=foundationHeight+h*recipe.floors,w=recipe.width,d=recipe.depth,angle=recipe.roof.pitchDegrees*Math.PI/180,overhang=.25;
 const rotation=(recipe.roof.rotationDegrees??0)*Math.PI/180,rotated=(recipe.roof.rotationDegrees??0)%180===90;
 const roofWidth=rotated?d:w,roofDepth=rotated?w:d;
 const footprint=resolveBuildingFootprint(recipe),shaped=footprint.type!=='rectangle';
 const roofOutline=shaped?offsetFootprintOutline(footprint.outline,overhang):null;
 const roofField=roofOutline?createFootprintRoofField(recipe,roofOutline,overhang):null;
 const openings=recipe.openings??defaultBuildingOpenings(recipe);
 if(!isBuildingRecipe({...recipe,openings}))throw new RangeError('Automatic openings overlap or do not fit this footprint.');
 const openingObjects=new Map<string,OpeningObject>();
 const openingGroups=new WeakMap<Object3D,OpeningObject>();
 const resolveOpening=(object:Object3D):OpeningObject|undefined=>{
  if(disposed)return undefined;
  let found:OpeningObject|undefined;
  for(let current:Object3D|null=object;current;current=current.parent){
   if(current===group)return found;
   found??=openingGroups.get(current);
  }
  return undefined;
 };
 const roofGroup=new Group();roofGroup.name='roof';roofGroup.rotation.y=shaped?0:rotation;group.add(roofGroup);
 const roofExtra=(facade:BuildingFacade,offset:number)=>{
  const [x,z]=facadePoint(facade,offset+facade.length/2);
  if(roofField)return Math.max(0,roofField.heightAt([x,z]));
  const localZ=Math.sin(rotation)*x+Math.cos(rotation)*z,half=roofDepth/2;
  return recipe.roof.type==='flat'?0:Math.max(0,(recipe.roof.type==='gable'?half-Math.abs(localZ):half-localZ)*Math.tan(angle));
 };
 const metal=new MeshStandardMaterial({color:0x343b3e,roughness:.52,metalness:.18});
 const dark=new MeshStandardMaterial({color:0x222522,roughness:.95}); const edge=new MeshStandardMaterial({color:0x5f554a,roughness:.8});
 let disposed=false;
 const dispose=()=>{if(disposed)return;disposed=true;for(const g of geometries)g.dispose();for(const release of releases)release();metal.dispose();dark.dispose();edge.dispose();openingObjects.clear();group.clear();};
 const mat=(id:string|undefined,preset:string,color?:string,condition?:number):Material=>{
  const overrides={...(color?{baseColor:color}:{}),...(condition===undefined?{}:{condition})};
  const m=id?resolveMaterialRecipe(recipe,id,overrides):getMaterialPreset(preset,{condition:condition??recipe.condition??1,seed:recipe.seed,...overrides});
  const key=JSON.stringify(m);let found=local.get(key);if(!found){const next=cache.acquire(m,resolution,anisotropy);found=next.material;local.set(key,found);releases.push(next.release);}return found;
 };
 const mesh=(parent:Group|Mesh,geometry:BufferGeometry,material:Material,x:number,y:number,z:number,role:string)=>{geometries.push(geometry);const m=new Mesh(geometry,material);m.position.set(x,y,z);m.userData.role=role;m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;};
 const block=(p:Group,m:Material,x:number,y:number,z:number,bw:number,bh:number,bd:number,role:string)=>mesh(p,metersBox(bw,bh,bd),m,x,y,z,role);
 const plane=(p:Group,m:Material,x:number,y:number,z:number,bw:number,bh:number,role:string,ux=0,uy=0)=>mesh(p,rectGeometry(bw,bh,ux,uy),m,x,y,z,role);
 const occupied:Array<[number,number,number,number]>=[];
 if(shaped){
  const xs=[...new Set(footprint.outline.map(p=>p[0]))].sort((a,b)=>a-b),zs=[...new Set(footprint.outline.map(p=>p[1]))].sort((a,b)=>a-b);
  for(let i=0;i<xs.length-1;i++)for(let j=0;j<zs.length-1;j++){
   const x0=xs[i]!,x1=xs[i+1]!,z0=zs[j]!,z1=zs[j+1]!;
   if(pointInFootprint([(x0+x1)/2,(z0+z1)/2],footprint.outline))occupied.push([x0,x1,z0,z1]);
  }
 }
 const requireAccessClearance=(side:BuildingFacade,offset:number,width:number,depth:number)=>{
  if(!shaped)return;const corners=[facadePoint(side,offset,.03),facadePoint(side,offset+width,depth+.03)];
  const x0=Math.min(corners[0]![0],corners[1]![0]),x1=Math.max(corners[0]![0],corners[1]![0]),z0=Math.min(corners[0]![1],corners[1]![1]),z1=Math.max(corners[0]![1],corners[1]![1]);
  if(occupied.some(([a,b,c,d])=>Math.min(x1,b)-Math.max(x0,a)>1e-7&&Math.min(z1,d)-Math.max(z0,c)>1e-7))throw new RangeError('Entrance access would intersect another wing of the building on '+side.id+'. Move the door or choose no entrance access.');
 };
 const roofMat=()=>mat(recipe.surfaces?.roof,'roof-double-pan');
 try{
  const foundation=mat(recipe.surfaces?.foundation,'foundation-cast');
  if(foundationHeight>0){if(shaped)mesh(group,footprintPrismGeometry(offsetFootprintOutline(footprint.outline,.03),0,foundationHeight),foundation,0,0,0,'foundation');else block(group,foundation,0,foundationHeight/2,0,w+.06,foundationHeight,d+.06,'foundation');}
  const fascia=mat(recipe.surfaces?.trim,'window-white-wood');
  const gutter=mat(recipe.surfaces?.gutters,'window-charcoal-aluminum',recipe.surfaces?.gutters?undefined:'#EFEDE7');
  for(const side of footprint.facades){
   const {id:wall,length:len,start,end,outward}=side;
   const facade=new Group();facade.name=wall;facade.userData.role='facade';facade.userData.facadeId=wall;
   facade.position.set((start[0]+end[0])/2,0,(start[1]+end[1])/2);facade.rotation.y=Math.atan2(outward[0],outward[1]);
   const wallUv=shaped?side.perimeterOffset:0;
   group.add(facade);
   const wallMat=mat(recipe.surfaces?.facades?.[wall]??recipe.surfaces?.walls,'wall-falu-batten');
   const wo=openings.filter(o=>o.wall===wall);
   if(recipe.type==='carport'&&wo.length===0){
     for(const x of [-len/2+.12,len/2-.12])block(facade,wallMat,x,(wallTop+foundationHeight)/2,-.09,.24,wallTop-foundationHeight,.24,'post');
     block(facade,wallMat,0,wallTop-.12,-.09,len,.24,.24,'beam');
   }else{
    // Split only at x/y boundaries; omit cells within explicit opening.
    const xs=[...new Set([0,len,...wo.flatMap(o=>[o.offset,o.offset+o.width])])].sort((a,b)=>a-b);
    const ys=[...new Set([0,wallTop-foundationHeight,...wo.flatMap(o=>[o.floor*h+o.bottom,o.floor*h+o.bottom+o.height])])].sort((a,b)=>a-b);
    for(let i=0;i<xs.length-1;i++)for(let j=0;j<ys.length-1;j++){
      const l=xs[i]!,r=xs[i+1]!,b=ys[j]!,t=ys[j+1]!,cx=(l+r)/2,cy=(b+t)/2;
      if(r-l<1e-8||t-b<1e-8||wo.some(o=>cx>o.offset&&cx<o.offset+o.width&&cy>o.floor*h+o.bottom&&cy<o.floor*h+o.bottom+o.height))continue;
      plane(facade,wallMat,cx-len/2,foundationHeight+cy,0,r-l,t-b,'wall',wallUv+l,b);
    }
    for(const o of wo){
      const x=o.offset+o.width/2-len/2,y=foundationHeight+o.floor*h+o.bottom+o.height/2,ow=o.width,oh=o.height;
      const openingGroup=new Group();openingGroup.name=o.id;
      Object.assign(openingGroup.userData,{role:'opening',openingId:o.id,openingKind:o.kind,wall:o.wall,floor:o.floor});
      facade.add(openingGroup);
      const entry:OpeningObject={recipe:o,group:openingGroup};
      openingObjects.set(o.id,entry);openingGroups.set(openingGroup,entry);
      const frame=mat(o.frameMaterial??recipe.surfaces?.trim,'window-white-wood',o.frameColor,o.condition);
      const trim=mat(o.trimMaterial??recipe.surfaces?.trim,'window-white-wood',o.trimColor,o.condition);
      const glass=()=>mat(o.glassMaterial,'glass-neutral',o.glassColor,o.condition);
      const border=Math.min(.055,ow*.11,oh*.11),trimWidth=Math.min(.095,ow*.12,oh*.12);
      const rail=(m:Material,xx:number,yy:number,ww:number,hh:number,zz=.025,depth=.065,role='frame')=>block(openingGroup,m,xx,yy,zz,ww,hh,depth,role);
      // A butt-jointed rectangular frame: no equal-depth overlapping rails.
      const rectangle=(m:Material,xx:number,yy:number,ww:number,hh:number,b:number,zz:number,depth:number,role:string)=>{
       for(const side of [-1,1]){
        rail(m,xx+side*(ww/2-b/2),yy,b,hh,zz,depth,role);
        rail(m,xx,yy+side*(hh/2-b/2),ww-2*b,b,zz,depth,role);
       }
      };
      block(openingGroup,dark,x,y,-.15,ow,oh,.06,'recess');
      for(const side of [-1,1])rail(trim,x+side*(ow/2+trimWidth/2),y+(o.kind==='door'?trimWidth/2:0),trimWidth,oh+trimWidth*(o.kind==='door'?1:2),.035,.075,'casing');
      rail(trim,x,y+oh/2+trimWidth/2,ow,trimWidth,.035,.075,'casing');
      rectangle(frame,x,y,ow,oh,border,-.020,.10,'frame');
      if(o.kind==='window'){
       // Projecting metal sill, with a shallower edge and drip lip. Frame,
       // sashes and opaque reflective panes have independent depth.
       rail(trim,x,y-oh/2-trimWidth/2,ow+trimWidth*2,trimWidth*.65,.044,.16,'sill');
       const iw=ow-2*border,ih=oh-2*border;
       const columns=o.style==='triple-casement'||o.style==='georgian'?3:o.style==='double-casement'||o.style==='traditional-cross'||o.style==='sliding'||o.style==='bay'?2:1;
       const rows=o.style==='traditional-cross'||o.style==='georgian'?2:1;
       const mullion=Math.min(o.style==='georgian'?.035:.07,iw/(columns*4),ih/(rows*4));
       const rowFractions=rows===2&&o.style==='traditional-cross'?[.64,.36]:Array(rows).fill(1/rows);
       const paneW=(iw-(columns-1)*mullion)/columns;
       const clearH=ih-(rows-1)*mullion;
       let bottom=y-ih/2;
       for(let row=0;row<rows;row++){
        const paneH=clearH*rowFractions[row]!,cy=bottom+paneH/2;
        for(let col=0;col<columns;col++){
         const cx=x-iw/2+paneW/2+col*(paneW+mullion),sash=o.style==='picture'||o.style==='fixed'?0:Math.min(.045,paneW*.14,paneH*.14);
         if(sash>0)rectangle(frame,cx,cy,paneW,paneH,sash,-.038,.052,'sash');
         plane(openingGroup,glass(),cx,cy,-.070,paneW-2*sash,paneH-2*sash,'glass');
         if(col<columns-1)rail(frame,cx+paneW/2+mullion/2,cy,mullion,paneH,-.027,.085,'mullion');
        }
        if(row<rows-1)rail(frame,x,bottom+paneH+mullion/2,iw,mullion,-.027,.085,'mullion');
        bottom+=paneH+mullion;
       }
      }else{
       const leaf=mat(o.leafMaterial,o.style.startsWith('garage')?'door-powder-coated':'door-painted-green',o.leafColor,o.condition);
       block(openingGroup,leaf,x,y,-.035,ow-2*border,oh-2*border,.07,'door');
       if(o.style==='french'){plane(openingGroup,glass(),x,y+oh*.06,.015,ow-4*border,oh*.67,'glass');rail(frame,x,y+oh*.06,border,oh*.67,.035,.05);}
       if(o.style==='double'||o.style==='barn'||o.style==='sliding')rail(frame,x,y,border*.55,oh-2*border,.032,.04);
       if(o.style==='garage-sectional'||o.style==='garage-roller'){
        const rows=o.style==='garage-sectional'?5:15;for(let i=1;i<rows;i++)rail(dark,x,y-oh/2+oh*i/rows,ow-2*border,.012,.008,.012,'door-seam');
       }else{
        if(o.style==='single'&&ow>.55&&oh>1.3){
         const pw=ow*.62,ph=oh*.28,b=.014;
         for(const dy of [-oh*.24,oh*.19]){rectangle(dark,x,y+dy,pw,ph,b,.003,.008,'door-panel-reveal');rail(leaf,x,y+dy,pw-2*b,ph-2*b,.008,.016,'door-panel');}
        }
        const hx=x+ow*.30,hy=y-oh*.06;
        const rosette=mesh(openingGroup,new CylinderGeometry(.027,.027,.014,16),metal,hx,hy,.018,'handle-rosette');rosette.rotation.x=Math.PI/2;
        const stalk=mesh(openingGroup,new CylinderGeometry(.012,.012,.048,12),metal,hx,hy,.046,'handle');stalk.rotation.x=Math.PI/2;
        const lever=mesh(openingGroup,new CylinderGeometry(.013,.013,Math.min(.115,ow*.22),14),metal,hx-.045,hy,.068,'handle');lever.rotation.z=Math.PI/2;
       }
       const entryHeight=foundationHeight+o.floor*h+o.bottom;
       if(entryHeight>.025)rail(trim,x,entryHeight-.02,ow+.12,.04,.08,.24,'threshold');
       else rail(trim,x,.012,ow+.10,.024,.05,.18,'threshold');
       // Exterior entry access is modeled to the threshold only for ground-floor
       // doors. Geometry is visual, not a certified stair/ramp design.
       if(o.floor===0&&entryHeight>.025){
        const access=recipe.entranceAccess===undefined||recipe.entranceAccess==='auto'?(o.style.startsWith('garage')?'ramp':'straight'):recipe.entranceAccess;
        if(access==='straight'||access==='wide'){
          const n=Math.max(1,Math.ceil(entryHeight/.17)),riser=entryHeight/n,tread=.29,stepWidth=ow+(access==='wide'?.84:.30),landing=access==='wide'?.50:.31;
          requireAccessClearance(side,o.offset+(ow-stepWidth)/2,stepWidth,landing+tread*(n-1));
          for(let i=0;i<n;i++){
            const top=i===n-1,depth=top?landing:tread,height=riser*(i+1);
            // Adjacent solid treads avoid overlapping coplanar faces.
            const z=.03+(top?0:landing+tread*(n-i-2))+depth/2;
            block(openingGroup,foundation,x,height/2,z,stepWidth,height,depth,'entry-step');
          }
        }else if(access==='ramp'){
          const width=ow+.28,depth=Math.max(.55,entryHeight*6),left=x-width/2,right=x+width/2,z0=.03,z1=depth+.03;
          requireAccessClearance(side,o.offset+(ow-width)/2,width,depth);
          const vertices=[left,0,z0,right,0,z0,right,entryHeight,z0,left,entryHeight,z0,left,0,z1,right,0,z1];
          const geo=new BufferGeometry();geo.setAttribute('position',new Float32BufferAttribute(vertices,3));
          geo.setIndex([0,2,1,0,3,2,3,4,5,3,5,2,0,4,3,1,2,5,0,1,5,0,5,4]);
          const uvs=[];for(let i=0;i<vertices.length;i+=3)uvs.push(vertices[i]!-left,vertices[i+2]!-z0);
          geo.setAttribute('uv',new Float32BufferAttribute(uvs,2));geo.computeVertexNormals();mesh(openingGroup,geo,foundation,0,0,0,'entry-ramp');
        }
       }
      }
      // Center the group's pivot on the opening without altering the existing geometry.
      openingGroup.position.set(x,y,0);
      for(const child of openingGroup.children){
       child.position.x-=x;child.position.y-=y;
       Object.assign(child.userData,{openingId:o.id,openingKind:o.kind,wall:o.wall,floor:o.floor});
      }
    }
   }
   if(recipe.roof.type!=='flat'){
    // Fill each wall up to the rotated roof's actual underside. The midpoint
    // captures gable peaks without assuming the ridge is always along X.
    const positions=roofField?roofField.profile(side.start,side.end).map(p=>p.t*len-len/2):[-len/2,0,len/2],pos:number[]=[],uv:number[]=[],idx:number[]=[];
    for(const x of positions){const rise=roofExtra(side,x);pos.push(x,wallTop,0,x,wallTop+rise,0);uv.push(wallUv+x+len/2,wallTop-foundationHeight,wallUv+x+len/2,wallTop+rise-foundationHeight);}
    for(let i=0;i<positions.length-1;i++){if(roofExtra(side,positions[i]!)>1e-8||roofExtra(side,positions[i+1]!)>1e-8)idx.push(i*2,i*2+2,i*2+3,i*2,i*2+3,i*2+1);}
    if(idx.length){const geo=new BufferGeometry();geo.setAttribute('position',new Float32BufferAttribute(pos,3));geo.setAttribute('uv',new Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();mesh(facade,geo,wallMat,0,0,0,'gable');}
   }
   if(!shaped&&(recipe.type!=='carport'||wo.length>0))for(const x of [-len/2+.06,len/2-.06]){
     const top=wallTop+roofExtra(side,x);block(facade,fascia,x,(top+foundationHeight)/2,.035,.12,top-foundationHeight,.07,'corner-trim');
   }
  }
  if(shaped){
   // One L-profile corner molding per boundary vertex. Convex corners have
   // a closed outer cap and concave corners union their two legs into one
   // section, avoiding overlapping perpendicular trim boards.
   for(let i=0;i<footprint.outline.length;i++){
    const p=footprint.outline[i]!,prev=footprint.facades[(i+footprint.facades.length-1)%footprint.facades.length]!,next=footprint.facades[i]!;
    const tx=(prev.end[0]-prev.start[0])/prev.length,tz=(prev.end[1]-prev.start[1])/prev.length,[nx,nz]=prev.outward;
    const nextTx=(next.end[0]-next.start[0])/next.length,nextTz=(next.end[1]-next.start[1])/next.length;
    const convex=nextTx*nx+nextTz*nz<0;
    const local:FootprintPoint[]=convex?[[-.12,0],[-.12,.07],[.07,.07],[.07,-.12],[0,-.12],[0,0]]:[[-.12,0],[-.12,.07],[-.07,.07],[-.07,.12],[0,.12],[0,0]];
    const outline=local.map(([u,v]):FootprintPoint=>[p[0]+u*tx+v*nx,p[1]+u*tz+v*nz]);
    const top=(q:FootprintPoint)=>wallTop+(roofField?.heightAt(q)??0)-.005;
    mesh(group,footprintPrismGeometry(outline,foundationHeight,top),fascia,0,0,0,'corner-trim');
   }
  }
  // The roof is closed with a material-mapped top and eaves. Gable ridge along X.
  const roof=roofMat(), roofLength=roofWidth+2*overhang;
  // A bounded tessellated top sheet reproduces the mathematical tile profile
  // in geometry as well as textures. Vertices are physically spaced, UVs in
  // metres. Avoid thousands of individual tile meshes or texture downloads.
  function addRoofRelief(panel:Mesh,length:number,slope:number,thickness:number,eaveSide:number){
   const material=recipe.surfaces?.roof?resolveMaterialRecipe(recipe,recipe.surfaces.roof):getMaterialPreset('roof-double-pan',{condition:recipe.condition??1,seed:recipe.seed});
   if(!['roof-tile','roof-single-pan','roof-flat','roof-slate','roof-standing-seam'].includes(material.pattern))return;
   const relief=material.reliefMeters??.025;if(relief<=0)return;
   const [u,v]=material.tileSize,[rx,ry]=material.repeats??[4,4];
   const nx=Math.min(240,Math.max(8,Math.ceil(length/u*rx*9))),ny=Math.min(240,Math.max(8,Math.ceil(slope/v*ry*6)));
   const geo=new PlaneGeometry(length,slope,nx,ny);geo.rotateX(-Math.PI/2);
   const coords=geo.attributes.position!,uv=geo.attributes.uv!,sample=createMaterialSurfaceSampler(material,recipe.seed);
   for(let i=0;i<coords.count;i++){
    const x=uv.getX(i)*length,z=(eaveSide===1?uv.getY(i):1-uv.getY(i))*slope;
    coords.setY(i,thickness/2+.001+sample(x/u,z/v).height*relief);
    uv.setXY(i,x,z);
   }
   coords.needsUpdate=true;uv.needsUpdate=true;geo.computeVertexNormals();geo.computeBoundingBox();
   mesh(panel,geo,roof,0,0,0,'roof-relief');
  }
  // Half-round open channel, with a thin sheet profile and closed end caps.
  // The gutter is outside the fascia, not a coplanar box crossing it.
  function addDrainage(side:number,eaveZ:number,eaveY:number){
   const radius=.065,thickness=.009,z=side*(eaveZ+radius+.006),length=roofLength+.16;
   function profile(inner:boolean){
    const shape=new Shape();
    for(let i=0;i<=24;i++){const a=Math.PI+i*Math.PI/24,x=radius*Math.cos(a),y=radius*Math.sin(a);if(i===0)shape.moveTo(x,y);else shape.lineTo(x,y);}
    if(inner)for(let i=24;i>=0;i--){const a=Math.PI+i*Math.PI/24;shape.lineTo((radius-thickness)*Math.cos(a),(radius-thickness)*Math.sin(a));}
    shape.closePath();return shape;
   }
   function extrude(shape:Shape,span:number){const g=new ExtrudeGeometry(shape,{depth:span,bevelEnabled:false,steps:1});g.translate(0,0,-span/2);g.rotateY(Math.PI/2);return g;}
   mesh(roofGroup,extrude(profile(true),length),gutter,0,eaveY,z,'gutter');
   for(const x of [-length/2-thickness/2,length/2+thickness/2])mesh(roofGroup,extrude(profile(false),thickness),gutter,x,eaveY,z,'gutter-cap');
   // The downspout follows the eave to the façade using two rounded bends,
   // remains away from the cladding, then kicks outward near ground level.
   const x=-roofWidth/2+.24,wallZ=side*(roofDepth/2+.10),startY=eaveY-radius+.012,elbowY=Math.max(.55,startY-.34);
   const v=(y:number,zz:number)=>new Vector3(x,y,zz);
   const path=new CurvePath<Vector3>();
   const p0=v(startY,z),p1=v(startY-.09,z),p2=v(elbowY,wallZ),p3=v(.29,wallZ),p4=v(.12,wallZ+side*.19);
   path.add(new LineCurve3(p0,p1));path.add(new QuadraticBezierCurve3(p1,v(elbowY,z),p2));path.add(new LineCurve3(p2,p3));path.add(new QuadraticBezierCurve3(p3,v(.12,wallZ),p4));
   mesh(roofGroup,new TubeGeometry(path,40,.04,12,false),gutter,0,0,0,'downspout');
  }
  function addPolygonDrainage(parent:Group,length:number,eaveY:number,offsetFromWall:number,pipeX:number){
   const radius=.065,thickness=.009,z=.08+radius+.006;
   function profile(inner:boolean){
    const shape=new Shape();
    for(let i=0;i<=24;i++){const a=Math.PI+i*Math.PI/24,x=radius*Math.cos(a),y=radius*Math.sin(a);if(i===0)shape.moveTo(x,y);else shape.lineTo(x,y);}
    if(inner)for(let i=24;i>=0;i--){const a=Math.PI+i*Math.PI/24;shape.lineTo((radius-thickness)*Math.cos(a),(radius-thickness)*Math.sin(a));}shape.closePath();return shape;
   }
   function extrude(shape:Shape,span:number){const g=new ExtrudeGeometry(shape,{depth:span,bevelEnabled:false,steps:1});g.translate(0,0,-span/2);g.rotateY(Math.PI/2);return g;}
   mesh(parent,extrude(profile(true),length),gutter,0,eaveY,z,'gutter');
   for(const x of [-length/2-thickness/2,length/2+thickness/2])mesh(parent,extrude(profile(false),thickness),gutter,x,eaveY,z,'gutter-cap');
   const wallZ=.10-offsetFromWall,startY=eaveY-radius+.012,elbowY=Math.max(.55,startY-.34),v=(y:number,zz:number)=>new Vector3(pipeX,y,zz);
   const path=new CurvePath<Vector3>(),p0=v(startY,z),p1=v(startY-.09,z),p2=v(elbowY,wallZ),p3=v(.29,wallZ),p4=v(.12,wallZ+.19);
   path.add(new LineCurve3(p0,p1));path.add(new QuadraticBezierCurve3(p1,v(elbowY,z),p2));path.add(new LineCurve3(p2,p3));path.add(new QuadraticBezierCurve3(p3,v(.12,wallZ),p4));
   mesh(parent,new TubeGeometry(path,40,.04,12,false),gutter,0,0,0,'downspout');
  }
  // Boards are positioned in the pitched panel's local basis. On gable
  // slopes the side boards are mitered at the vertical ridge plane.
  function pitchedTrim(centerY:number,centerZ:number,rotationX:number,slope:number,eaveSide:number,bargeAtRidge:boolean){
   const t=.08,localY=-.037;
   const trim=(x:number,z:number,bw:number,bd:number,role:string)=>{
    const board=block(roofGroup,fascia,x,centerY+localY*Math.cos(rotationX)-z*Math.sin(rotationX),centerZ+localY*Math.sin(rotationX)+z*Math.cos(rotationX),bw,.23,bd,role);
    board.rotation.x=rotationX;return board;
   };
   trim(0,eaveSide*(slope/2+t/2),roofLength+2*t,t,'fascia');
   for(const side of [-1,1]){
    const board=trim(side*(roofLength/2+t/2),0,t,slope,'bargeboard');
    if(bargeAtRidge){
     const positions=board.geometry.attributes.position!;
     for(let i=0;i<positions.count;i++)if(Math.abs(positions.getZ(i)+eaveSide*slope/2)<1e-4){
      positions.setZ(i,-eaveSide*slope/2-(localY+positions.getY(i))*Math.tan(rotationX));
     }
     positions.needsUpdate=true;board.geometry.computeVertexNormals();board.geometry.computeBoundingBox();
    }
   }
  }
  if(roofField&&roofOutline){
    const bottom=wallTop-.005,thickness=.15;
    mesh(roofGroup,footprintRoofGeometry(roofOutline,roofField,bottom,thickness),roof,0,0,0,'roof');
    mesh(roofGroup,footprintFasciaGeometry(roofOutline,offsetFootprintOutline(roofOutline,.08),roofField,bottom-.045,bottom+thickness+.004),fascia,0,0,0,'fascia');
    if(recipe.roof.type!=='flat')for(let i=0;i<roofOutline.length;i++){
     const start=roofOutline[i]!,end=roofOutline[(i+1)%roofOutline.length]!,side=footprint.facades[i]!,profile=roofField.profile(start,end);
     const length=Math.hypot(end[0]-start[0],end[1]-start[1]),dx=(end[0]-start[0])/length,dz=(end[1]-start[1])/length;
     // A horizontal boundary section is an eave only when its plane drops
     // toward the exterior, not at a gable end or raised shed edge.
     const spans:Array<{a:number;b:number;height:number}>=[];
     for(let j=0;j<profile.length-1;j++){
      const p=profile[j]!,q=profile[j+1]!,mid:FootprintPoint=[(p.point[0]+q.point[0])/2,(p.point[1]+q.point[1])/2],plane=roofField.planeAt(mid);
      if(Math.abs(q.height-p.height)>1e-7||plane.a*side.outward[0]+plane.b*side.outward[1]>=-1e-8)continue;
      const prev=spans.at(-1);if(prev&&Math.abs(prev.b-p.t*length)<1e-7&&Math.abs(prev.height-p.height)<1e-7)prev.b=q.t*length;
      else spans.push({a:p.t*length,b:q.t*length,height:p.height});
     }
     for(const span of spans){
      const a=span.a+.15,b=span.b-.15;if(b-a<.35)continue;
      const run=b-a,mid=(a+b)/2,drainGroup=new Group();drainGroup.name='drainage-'+side.id;
      drainGroup.position.set(start[0]+dx*mid,0,start[1]+dz*mid);drainGroup.rotation.y=Math.atan2(side.outward[0],side.outward[1]);roofGroup.add(drainGroup);
      const offsetFromWall=(drainGroup.position.x-(side.start[0]+side.end[0])/2)*side.outward[0]+(drainGroup.position.z-(side.start[1]+side.end[1])/2)*side.outward[1];
      const wallLocalX=(side.start[0]-drainGroup.position.x)*dx+(side.start[1]-drainGroup.position.z)*dz;
      const pipeMin=Math.max(-run/2+.12,wallLocalX+.18),pipeMax=Math.min(run/2-.12,wallLocalX+side.length-.18);
      const pipeX=pipeMin<=pipeMax?pipeMin:(pipeMin+pipeMax)/2;
      addPolygonDrainage(drainGroup,run,bottom+thickness+span.height-.025,offsetFromWall,pipeX);
     }
    }
  }else if(recipe.roof.type==='flat'){
    const depth=roofDepth+2*overhang,t=.08,top=wallTop+.204,bottom=wallTop-.045,mid=(top+bottom)/2;
    block(roofGroup,roof,0,wallTop+.10,0,roofLength,.20,depth,'roof');
    // Front/back boards cover the ends of the side boards. The thickness
    // projects outward, not into the roof slab, so exposed corners have no
    // coplanar overlapping faces or uncovered dark sides.
    for(const side of [-1,1]){
     block(roofGroup,fascia,0,mid,side*(depth/2+t/2),roofLength+2*t,top-bottom,t,'fascia');
     block(roofGroup,fascia,side*(roofLength/2+t/2),mid,0,t,top-bottom,depth,'fascia');
    }
  }else if(recipe.roof.type==='gable'){
    const run=roofDepth/2+overhang,rise=run*Math.tan(angle),slope=run/Math.cos(angle),ridge=wallTop+roofDepth/2*Math.tan(angle)+.07;
    for(const side of [-1,1]){
      const roofPanel=mesh(roofGroup,metersBox(roofLength,.13,slope),roof,0,ridge-rise/2,side*run/2,'roof');
      roofPanel.rotation.x=side*angle;addRoofRelief(roofPanel,roofLength,slope,.13,side);
      pitchedTrim(ridge-rise/2,side*run/2,side*angle,slope,side,true);
      addDrainage(side,run+.08*Math.cos(angle)+.078*Math.sin(angle),ridge-rise-.025);
    }
    block(roofGroup,roof,0,ridge+.07,0,roofLength,.12,.23,'ridge');
  }else{
    const run=roofDepth+2*overhang,rise=roofDepth*Math.tan(angle),slope=run/Math.cos(angle),t=.08,centerY=wallTop+rise/2+.09;
    const roofPanel=block(roofGroup,roof,0,centerY,0,roofLength,.15,slope,'roof');roofPanel.rotation.x=angle;addRoofRelief(roofPanel,roofLength,slope,.15,1);
    // Frames lie just outside the roof in panel-local coordinates. Rotate
    // together to follow the pitch, even after cardinal roof rotation.
    const trim=(x:number,z:number,bw:number,bd:number,role:string)=>{
     const localY=-.037;
     const board=block(roofGroup,fascia,x,centerY+localY*Math.cos(angle)-z*Math.sin(angle),localY*Math.sin(angle)+z*Math.cos(angle),bw,.23,bd,role);
     board.rotation.x=angle;
    };
    for(const side of [-1,1]){
     trim(0,side*(slope/2+t/2),roofLength+2*t,t,'fascia');
     trim(side*(roofLength/2+t/2),0,t,slope,'bargeboard');
    }
    addDrainage(1,run/2+t*Math.cos(angle)+.078*Math.sin(angle),centerY-slope/2*Math.sin(angle)-.025);
  }
  return {group,facades:footprint.facades,openings,openingObjects,resolveOpening,dispose};
 }catch(error){dispose();throw error;}
}
