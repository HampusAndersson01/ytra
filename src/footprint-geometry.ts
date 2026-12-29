import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three';
import type { FootprintPoint } from './footprint.js';
import { evalRoofPlane } from './roof-field.js';
import type { RoofField, RoofPlane } from './roof-field.js';

type Point3=readonly [number,number,number];
type UV=readonly [number,number];
const EPS=1e-8;
/** Small mesh writer with independently indexed planar faces. Normals stay
 * sharp along fascia/valley edges; UV coordinates are metres, not stretched. */
class SurfaceBuilder {
 private pos:number[]=[];private uv:number[]=[];private indices:number[]=[];
 face(points:readonly Point3[],uvs:readonly UV[],triangles:readonly number[][]){
  const offset=this.pos.length/3;
  for(let i=0;i<points.length;i++){this.pos.push(...points[i]!);this.uv.push(...uvs[i]!);}
  for(const tri of triangles){const a=points[tri[0]!]!,b=points[tri[1]!]!,c=points[tri[2]!]!;
   const ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
   if(Math.hypot(uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx)>EPS)this.indices.push(...tri.map(v=>v+offset));
  }
 }
 quad(points:readonly Point3[],uvs:readonly UV[],reverse=false){this.face(points,uvs,reverse?[[0,2,1],[0,3,2]]:[[0,1,2],[0,2,3]]);}
 cap(poly:readonly FootprintPoint[],height:(p:FootprintPoint)=>number,tex:(p:FootprintPoint)=>UV,up=true){
  const points=poly.map(p=>[p[0],height(p),p[1]] as Point3);
  const triangles=ShapeUtils.triangulateShape(poly.map(p=>new Vector2(...p)),[]).map(([a,b,c])=>{
   const p=poly[a!]!,q=poly[b!]!,r=poly[c!]!,cross=(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
   return (cross<0)===up?[a!,b!,c!]:[a!,c!,b!];
  });
  this.face(points,poly.map(tex),triangles);
 }
 geometry(){const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(this.pos,3));g.setAttribute('uv',new Float32BufferAttribute(this.uv,2));g.setIndex(this.indices);g.computeVertexNormals();g.computeBoundingBox();return g;}
}
const point=(p:FootprintPoint,y:number):Point3=>[p[0],y,p[1]];
const mix=(a:FootprintPoint,b:FootprintPoint,t:number):FootprintPoint=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const distance=(a:FootprintPoint,b:FootprintPoint)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
/** Solid polygonal foundation with no internal rectangular cells or shared
 * faces. Roof slabs use the same construction but include joined top patches. */
export function footprintPrismGeometry(outline:readonly FootprintPoint[],bottom:number,top:number|((p:FootprintPoint)=>number)):BufferGeometry{
 const s=new SurfaceBuilder(),tex=([x,z]:FootprintPoint):UV=>[x,z],height=typeof top==='number'?()=>top:top;
 s.cap(outline,height,tex);s.cap(outline,()=>bottom,tex,false);
 let u=0;for(let i=0;i<outline.length;i++){
  const a=outline[i]!,b=outline[(i+1)%outline.length]!,len=distance(a,b);
  s.quad([point(a,bottom),point(b,bottom),point(b,height(b)),point(a,height(a))],[[u,0],[u+len,0],[u+len,height(b)-bottom],[u,height(a)-bottom]]);u+=len;
 }return s.geometry();
}
/** Connected roof shell. All interior seams are surface intersections; only
 * the outline has vertical sides. No intersecting roof boxes. */
export function footprintRoofGeometry(outline:readonly FootprintPoint[],field:RoofField,bottom:number,thickness:number):BufferGeometry{
 const s=new SurfaceBuilder();
 const texture=(p:RoofPlane,[x,z]:FootprintPoint):UV=>p.ridgeAxis==='x'?[x,z*Math.hypot(1,p.b)]:[z,x*Math.hypot(1,p.a)];
 for(const {polygon,plane} of field.patches){
  const height=(p:FootprintPoint)=>bottom+evalRoofPlane(plane,p),tex=(p:FootprintPoint)=>texture(plane,p);
  s.cap(polygon,p=>height(p)+thickness,tex);s.cap(polygon,height,tex,false);
 }
 let u=0;
 for(let i=0;i<outline.length;i++){
  const a=outline[i]!,b=outline[(i+1)%outline.length]!,len=distance(a,b),profile=field.profile(a,b);
  for(let j=0;j<profile.length-1;j++){
   const p=profile[j]!,q=profile[j+1]!,yp=bottom+p.height,yq=bottom+q.height;
   s.quad([point(p.point,yp),point(q.point,yq),point(q.point,yq+thickness),point(p.point,yp+thickness)],[[u+p.t*len,p.height],[u+q.t*len,q.height],[u+q.t*len,q.height+thickness],[u+p.t*len,p.height+thickness]]);
  }u+=len;
 }return s.geometry();
}
/** Continuous mitered ring around the roof outline. Each strip owns its
 * external faces; neighboring strips meet only at a shared corner edge. */
export function footprintFasciaGeometry(inner:readonly FootprintPoint[],outer:readonly FootprintPoint[],field:RoofField,bottom:number,top:number):BufferGeometry{
 const s=new SurfaceBuilder();let u=0;
 for(let i=0;i<inner.length;i++){
  const a=inner[i]!,b=inner[(i+1)%inner.length]!,c=outer[i]!,d=outer[(i+1)%outer.length]!,len=distance(a,b),profile=field.profile(a,b);
  for(let j=0;j<profile.length-1;j++){
   const p=profile[j]!,q=profile[j+1]!,o=mix(c,d,p.t),r=mix(c,d,q.t),u1=u+p.t*len,u2=u+q.t*len,yp=bottom+p.height,yq=bottom+q.height,tp=top+p.height,tq=top+q.height;
   // Top and bottom rings, inside lower face and outside full-height face.
   s.quad([point(p.point,tp),point(q.point,tq),point(r,tq),point(o,tp)],[[u1,0],[u2,0],[u2,distance(q.point,r)],[u1,distance(p.point,o)]],true);
   s.quad([point(p.point,yp),point(q.point,yq),point(r,yq),point(o,yp)],[[u1,0],[u2,0],[u2,distance(q.point,r)],[u1,distance(p.point,o)]]);
   s.quad([point(o,yp),point(r,yq),point(r,tq),point(o,tp)],[[u1,p.height],[u2,q.height],[u2,q.height+top-bottom],[u1,p.height+top-bottom]]);
   // Inner faces are visible only where the ring protrudes beyond the slab.
   s.quad([point(p.point,yp),point(q.point,yq),point(q.point,yq+.045),point(p.point,yp+.045)],[[u1,0],[u2,0],[u2,.045],[u1,.045]],true);
   s.quad([point(p.point,tp-.004),point(q.point,tq-.004),point(q.point,tq),point(p.point,tp)],[[u1,0],[u2,0],[u2,.004],[u1,.004]],true);
  }u+=len;
 }return s.geometry();
}
