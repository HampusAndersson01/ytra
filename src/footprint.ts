/** Renderer-neutral orthogonal building footprints. All coordinates are metres
 * in the X/Z plane with +Z toward the front of the building. */
export type FacadeId = 'front'|'back'|'left'|'right'|'notch-back'|'notch-right'|'courtyard-right'|'courtyard-back'|'courtyard-left'|'back-left'|'wing-front-return'|'wing-front'|'wing-back'|'wing-back-return';
export type FootprintRecipe = { readonly type:'rectangle' }
 | { readonly type:'l'|'u'; readonly notchWidth:number; readonly notchDepth:number }
 | { readonly type:'wing'; readonly wingWidth:number; readonly wingDepth:number; /** Metres behind the front bounding edge. */ readonly wingOffset:number };
export type FootprintPoint = readonly [number,number];
export interface FootprintDimensions { readonly width:number; readonly depth:number; readonly footprint?:FootprintRecipe }
export interface BuildingFacade {
 readonly id:FacadeId;
 readonly label:string;
 /** Left / right edge, as seen from outside. */
 readonly start:FootprintPoint; readonly end:FootprintPoint;
 readonly outward:FootprintPoint;
 readonly length:number;
 /** UV offset in metres around the exterior perimeter (front edge first). */
 readonly perimeterOffset:number;
}
export interface BuildingFootprint {
 readonly type:FootprintRecipe['type'];
 /** Ordered exterior boundary. No repeated closing point or interior edges. */
 readonly outline:readonly FootprintPoint[];
 readonly area:number;
 readonly facades:readonly BuildingFacade[];
}
const MIN_SEGMENT=1;
const labels:Record<FacadeId,string>={front:'Front',back:'Back',left:'Left',right:'Right','notch-back':'Notch back','notch-right':'Notch right','courtyard-right':'Courtyard right','courtyard-back':'Courtyard back','courtyard-left':'Courtyard left','back-left':'Back left','wing-front-return':'Wing front return','wing-front':'Wing front','wing-back':'Wing back','wing-back-return':'Wing back return'};
const validNumber=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
function shapeRecord(shape:unknown):shape is Record<string,unknown>{return !!shape&&typeof shape==='object'&&!Array.isArray(shape)&&(Object.getPrototypeOf(shape)===Object.prototype||Object.getPrototypeOf(shape)===null);}
function keys(value:Record<string,unknown>,allowed:readonly string[]){return Object.keys(value).every(k=>allowed.includes(k));}
/** Validate dimensions of a supported parametric outline. For non-rectangular
 * footprints each exterior segment must be at least one metre long. Width and
 * depth always describe the total bounding box (not the main rectangle). */
export function isFootprintRecipe(value:unknown,width:number,depth:number):value is FootprintRecipe{
 if(!validNumber(width)||!validNumber(depth)||width<=0||depth<=0||!shapeRecord(value))return false;
 switch(value.type){
  case 'rectangle': return keys(value,['type']);
  case 'l': case 'u': {
   const {notchWidth:nw,notchDepth:nd}=value;
   return keys(value,['type','notchWidth','notchDepth'])&&validNumber(nw)&&validNumber(nd)&&nw>=MIN_SEGMENT&&nd>=MIN_SEGMENT&&depth-nd>=MIN_SEGMENT&&width-nw>=(value.type==='u'?2:1)*MIN_SEGMENT;
  }
  case 'wing': {
   const {wingWidth:ww,wingDepth:wd,wingOffset:wo}=value;
   return keys(value,['type','wingWidth','wingDepth','wingOffset'])&&validNumber(ww)&&validNumber(wd)&&validNumber(wo)&&ww>=MIN_SEGMENT&&width-ww>=MIN_SEGMENT&&wd>=MIN_SEGMENT&&wo>=MIN_SEGMENT&&depth-wo-wd>=MIN_SEGMENT;
  }
  default:return false;
 }
}
/** Stable facade IDs and oriented segments suitable for exact opening placement,
 * selection, or independent consumers. The legacy rectangle facade ordering
 * is preserved, while non-rectangular shapes use ordered perimeter facades. */
export function resolveBuildingFootprint(recipe:FootprintDimensions):BuildingFootprint{
 const {width:w,depth:d}=recipe,shape=recipe.footprint??{type:'rectangle'};
 if(!isFootprintRecipe(shape,w,d))throw new RangeError('Invalid footprint dimensions or shape; non-rectangular facade segments must be at least 1 m long.');
 const l=-w/2,r=w/2,f=d/2,b=-d/2;
 let outline:FootprintPoint[],ids:FacadeId[];
 if(shape.type==='l'){
  const x=r-shape.notchWidth,z=b+shape.notchDepth;
  outline=[[l,f],[r,f],[r,z],[x,z],[x,b],[l,b]];ids=['front','right','notch-back','notch-right','back','left'];
 }else if(shape.type==='u'){
  const x=shape.notchWidth/2,z=b+shape.notchDepth;
  outline=[[l,f],[r,f],[r,b],[x,b],[x,z],[-x,z],[-x,b],[l,b]];ids=['front','right','back','courtyard-right','courtyard-back','courtyard-left','back-left','left'];
 }else if(shape.type==='wing'){
  const x=r-shape.wingWidth,z=f-shape.wingOffset,z2=z-shape.wingDepth;
  outline=[[l,f],[x,f],[x,z],[r,z],[r,z2],[x,z2],[x,b],[l,b]];ids=['front','wing-front-return','wing-front','right','wing-back','wing-back-return','back','left'];
 }else{outline=[[l,f],[r,f],[r,b],[l,b]];ids=['front','right','back','left'];}
 let perimeterOffset=0,twiceArea=0;
 let facades=ids.map((id,i)=>{
  const start=outline[i]!,end=outline[(i+1)%outline.length]!;
  const dx=end[0]-start[0],dz=end[1]-start[1],length=Math.hypot(dx,dz);
  const outward:FootprintPoint=[-dz/length||0,dx/length||0];
  const facade:BuildingFacade={id,label:labels[id],start,end,length,outward,perimeterOffset};
  perimeterOffset+=length;twiceArea+=start[0]*end[1]-end[0]*start[1];return facade;
 });
 if(shape.type==='rectangle')facades=['front','back','left','right'].map(id=>facades.find(f=>f.id===id)!);
 return {type:shape.type,outline,area:Math.abs(twiceArea)/2,facades};
}
export function listBuildingFacades(recipe:FootprintDimensions):readonly BuildingFacade[]{return resolveBuildingFootprint(recipe).facades;}
export function getBuildingFacade(recipe:FootprintDimensions,id:FacadeId):BuildingFacade{
 const facade=listBuildingFacades(recipe).find(f=>f.id===id);if(!facade)throw new RangeError('Unknown facade '+id+' for this footprint.');return facade;
}
/** Map the local opening offset to world X/Z; normalOffset is positive outward. */
export function facadePoint(facade:BuildingFacade,offset:number,normalOffset=0):FootprintPoint{
 const {start,end,length,outward}=facade;
 return [start[0]+(end[0]-start[0])*offset/length+outward[0]*normalOffset,start[1]+(end[1]-start[1])*offset/length+outward[1]*normalOffset];
}
/** Convert a building-local X/Z point into distances along and normal to a
 * facade. Coordinates are deliberately not clamped, so a host can preview an
 * out-of-bounds movement and validate it transactionally. */
export function facadeCoordinates(facade:BuildingFacade,point:FootprintPoint):{offset:number;normalOffset:number}{
 if(!Number.isFinite(point[0])||!Number.isFinite(point[1]))throw new RangeError('Point coordinates must be finite.');
 const dx=point[0]-facade.start[0],dz=point[1]-facade.start[1];
 return {offset:(dx*(facade.end[0]-facade.start[0])+dz*(facade.end[1]-facade.start[1]))/facade.length,normalOffset:dx*facade.outward[0]+dz*facade.outward[1]};
}
/** Parallel outward expansion of an orthogonal outline. Mitered right-angle
 * corners preserve the cutouts and do not produce overlaps or seams. */
export function offsetFootprintOutline(outline:readonly FootprintPoint[],distance:number):FootprintPoint[]{
 return outline.map((p,i)=>{const prev=outline[(i+outline.length-1)%outline.length]!,next=outline[(i+1)%outline.length]!;
  const lengths=[Math.hypot(p[0]-prev[0],p[1]-prev[1]),Math.hypot(next[0]-p[0],next[1]-p[1])];
  return [p[0]+distance*((prev[1]-p[1])/lengths[0]!+(p[1]-next[1])/lengths[1]!),p[1]+distance*((p[0]-prev[0])/lengths[0]!+(next[0]-p[0])/lengths[1]!)];
 });
}
