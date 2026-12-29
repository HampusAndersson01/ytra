import type { BuildingRecipeV1 } from './recipe.js';
import type { FootprintPoint } from './footprint.js';
/** The roof field is the upper envelope of continuous joined planar roof
 * portions. No interior faces are created at their intersections. */
export interface RoofPlane { readonly a:number; readonly b:number; readonly c:number; readonly ridgeAxis:'x'|'z'; readonly bounds:readonly [number,number,number,number] }
export interface RoofPatch { readonly plane:RoofPlane; readonly polygon:readonly FootprintPoint[] }
export interface RoofProfilePoint { readonly t:number; readonly point:FootprintPoint; readonly height:number }
export interface RoofField {
 readonly patches:readonly RoofPatch[];
 heightAt(point:FootprintPoint):number;
 profile(start:FootprintPoint,end:FootprintPoint):readonly RoofProfilePoint[];
 planeAt(point:FootprintPoint):RoofPlane;
}
const EPS=1e-8;
export const evalRoofPlane=(p:RoofPlane,[x,z]:FootprintPoint)=>p.a*x+p.b*z+p.c;
const inBounds=([x,z]:FootprintPoint,[x0,x1,z0,z1]:RoofPlane['bounds'])=>x>=x0-EPS&&x<=x1+EPS&&z>=z0-EPS&&z<=z1+EPS;
export function polygonArea(poly:readonly FootprintPoint[]):number{let a=0;for(let i=0;i<poly.length;i++){const p=poly[i]!,q=poly[(i+1)%poly.length]!;a+=p[0]*q[1]-q[0]*p[1];}return Math.abs(a)/2;}
export function pointInFootprint([x,z]:FootprintPoint,poly:readonly FootprintPoint[]):boolean{
 let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){
  const a=poly[i]!,b=poly[j]!;
  if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
 }return inside;
}
function clip(poly:readonly FootprintPoint[],own:RoofPlane,other:RoofPlane):FootprintPoint[]{
 const d=(p:FootprintPoint)=>evalRoofPlane(own,p)-evalRoofPlane(other,p),out:FootprintPoint[]=[];
 for(let i=0;i<poly.length;i++){
  const a=poly[i]!,b=poly[(i+1)%poly.length]!,da=d(a),db=d(b),ai=da>=-EPS,bi=db>=-EPS;
  if(ai)out.push(a);
  if(ai!==bi){const t=da/(da-db);out.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]);}
 }return out;
}
function uniqueSorted(values:number[]):number[]{return values.sort((a,b)=>a-b).filter((v,i,a)=>i===0||Math.abs(v-a[i-1]!)>EPS);}
/** Rectangular sections overlap into the main roof so their upper envelope
 * forms actual valleys, not stacked/intersecting volumes. Every internal
 * domain boundary is an eave, and the crossing domain continues under it. */
export function createFootprintRoofField(recipe:BuildingRecipeV1,outline:readonly FootprintPoint[],overhang:number):RoofField{
 const {width:w,depth:d,roof}=recipe,shape=recipe.footprint,angle=roof.pitchDegrees*Math.PI/180,slope=Math.tan(angle),planes:RoofPlane[]=[];
 const l=-w/2,r=w/2,f=d/2,b=-d/2;
 const wide:RoofPlane['bounds']=[l-overhang,r+overhang,b-overhang,f+overhang];
 const gable=(x0:number,x1:number,z0:number,z1:number,ridgeAxis:'x'|'z')=>{
  if(ridgeAxis==='x'){const center=(z0+z1)/2;
   planes.push({a:0,b:slope,c:-slope*z0,ridgeAxis,bounds:[x0-overhang,x1+overhang,z0-overhang,center]},{a:0,b:-slope,c:slope*z1,ridgeAxis,bounds:[x0-overhang,x1+overhang,center,z1+overhang]});
  }else{const center=(x0+x1)/2;
   planes.push({a:slope,b:0,c:-slope*x0,ridgeAxis,bounds:[x0-overhang,center,z0-overhang,z1+overhang]},{a:-slope,b:0,c:slope*x1,ridgeAxis,bounds:[center,x1+overhang,z0-overhang,z1+overhang]});
  }
 };
 if(roof.type==='flat')planes.push({a:0,b:0,c:0,ridgeAxis:'x',bounds:wide});
 else if(roof.type==='shed'){
  const rotation=(roof.rotationDegrees??0)*Math.PI/180,sin=Math.round(Math.sin(rotation)),cos=Math.round(Math.cos(rotation));
  planes.push({a:-slope*sin,b:-slope*cos,c:slope*(sin!==0?w:d)/2,ridgeAxis:sin!==0?'z':'x',bounds:wide});
 }else if(shape?.type==='l'){
  gable(l,r,b+shape.notchDepth,f,'x');gable(l,r-shape.notchWidth,b,f,'z');
 }else if(shape?.type==='u'){
  gable(l,r,b+shape.notchDepth,f,'x');gable(l,-shape.notchWidth/2,b,f,'z');gable(shape.notchWidth/2,r,b,f,'z');
 }else if(shape?.type==='wing'){
  gable(l,r-shape.wingWidth,b,f,'z');gable(l,r,f-shape.wingOffset-shape.wingDepth,f-shape.wingOffset,'x');
 }else throw new RangeError('Connected gable fields require a supported non-rectangular footprint.');
 const planeAt=(p:FootprintPoint)=>{
  let highest:RoofPlane|undefined,max=-Infinity;
  for(const plane of planes)if(inBounds(p,plane.bounds)){const value=evalRoofPlane(plane,p);if(value>max){max=value;highest=plane;}}
  if(!highest)throw new RangeError('Point lies outside the roof field.');return highest;
 };
 const heightAt=(p:FootprintPoint)=>evalRoofPlane(planeAt(p),p);
 const profile=(start:FootprintPoint,end:FootprintPoint):RoofProfilePoint[]=>{
  const dx=end[0]-start[0],dz=end[1]-start[1],t=[0,1],p=(u:number):FootprintPoint=>[start[0]+dx*u,start[1]+dz*u];
  const add=(u:number)=>{if(u>EPS&&u<1-EPS)t.push(u);};
  for(const plane of planes){const [x0,x1,z0,z1]=plane.bounds;if(Math.abs(dx)>EPS){add((x0-start[0])/dx);add((x1-start[0])/dx);}if(Math.abs(dz)>EPS){add((z0-start[1])/dz);add((z1-start[1])/dz);}}
  // Distances at every crossing of two candidate planes, including valleys.
  for(let i=0;i<planes.length;i++)for(let j=i+1;j<planes.length;j++){
   const a=planes[i]!,b=planes[j]!,d0=evalRoofPlane(a,start)-evalRoofPlane(b,start),d1=evalRoofPlane(a,end)-evalRoofPlane(b,end);
   if(Math.abs(d1-d0)>EPS)add(-d0/(d1-d0));
  }
  return uniqueSorted(t).map(u=>({t:u,point:p(u),height:heightAt(p(u))}));
 };
 if(planes.length===1)return {patches:[{polygon:outline,plane:planes[0]!}],heightAt,profile,planeAt};
 // The axis-aligned arrangement partitions the footprint without leaving
 // overlaps. Each cell shares a fixed set of eligible planes. Clip each
 // candidate against the others so exactly the highest surface is emitted.
 const xs=uniqueSorted([...outline.map(p=>p[0]),...planes.flatMap(p=>[p.bounds[0],p.bounds[1]])]);
 const zs=uniqueSorted([...outline.map(p=>p[1]),...planes.flatMap(p=>[p.bounds[2],p.bounds[3]])]);
 const patches:RoofPatch[]=[];
 for(let i=0;i<xs.length-1;i++)for(let j=0;j<zs.length-1;j++){
  const x0=xs[i]!,x1=xs[i+1]!,z0=zs[j]!,z1=zs[j+1]!,mid:FootprintPoint=[(x0+x1)/2,(z0+z1)/2];
  if(!pointInFootprint(mid,outline))continue;
  const active=planes.filter(p=>inBounds(mid,p.bounds));
  const cell:FootprintPoint[]=[[x0,z1],[x1,z1],[x1,z0],[x0,z0]];
  for(let n=0;n<active.length;n++){
   const plane=active[n]!;
   if(active.slice(0,n).some(p=>Math.abs(p.a-plane.a)<EPS&&Math.abs(p.b-plane.b)<EPS&&Math.abs(p.c-plane.c)<EPS))continue;
   let poly=cell;for(const other of active)if(other!==plane&&poly.length>=3)poly=clip(poly,plane,other);
   if(poly.length>=3&&polygonArea(poly)>EPS)patches.push({polygon:poly,plane});
  }
 }
 return {patches,heightAt,profile,planeAt};
}
