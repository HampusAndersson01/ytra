import { isMaterialRecipe } from './recipe.js';
import type { MaterialRecipe, MaterialPattern } from './recipe.js';

export interface SurfaceSample {
  readonly color: readonly [number, number, number]; // sRGB, unit range
  readonly height: number; // normalized elevation
  readonly roughness: number;
  readonly metalness: number;
  readonly ao: number; // artist-style micro-occlusion approximation
  readonly microHeight: number;
}
export interface MaterialMapOptions { readonly resolution?: number; readonly texelsPerMeter?: number; readonly seed?: number }
export const mapChannels = ['baseColor','normal','roughness','metalness','ambientOcclusion','height','orm','detailNormal'] as const;
export type MapChannel = typeof mapChannels[number];
export interface MaterialMaps {
  readonly pattern: MaterialPattern;
  readonly width: number;
  readonly height: number;
  readonly tileSize: readonly [number,number];
  readonly texelDensity: readonly [number,number];
  readonly reliefMeters: number;
  readonly maps: Readonly<Record<MapChannel,Uint8Array>>;
}
const clamp = (x:number) => Math.min(1,Math.max(0,x));
const fract = (x:number) => x-Math.floor(x);
const mix = (a:number,b:number,t:number) => a+(b-a)*t;
const smooth = (t:number) => {const a=clamp(t);return a*a*(3-2*a);};
const mod = (x:number,n:number) => (x%n+n)%n;
function hash(x:number,y:number,seed:number):number {
  let a = Math.imul(x+0x9e3779b9,0x85ebca6b)^Math.imul(y+0x27d4eb2d,0xc2b2ae35)^(seed|0)^Math.imul(Math.floor(seed/4294967296),0x9e3779b9);
  a=Math.imul(a^(a>>>16),0x7feb352d);a=Math.imul(a^(a>>>15),0x846ca68b);
  return ((a^(a>>>16))>>>0)/4294967295;
}
function noise(u:number,v:number,nx:number,ny:number,seed:number):number {
  const x=fract(u)*nx,y=fract(v)*ny,ix=Math.floor(x),iy=Math.floor(y),tx=smooth(fract(x)),ty=smooth(fract(y));
  const corner=(a:number,b:number)=>hash(mod(a,nx),mod(b,ny),seed);
  return mix(mix(corner(ix,iy),corner(ix+1,iy),tx),mix(corner(ix,iy+1),corner(ix+1,iy+1),tx),ty);
}
const defaults: Record<MaterialPattern,{repeats:[number,number];roughness:number;metalness:number;relief:number}> = {
 'painted-wood':{repeats:[8,1],roughness:.7,metalness:0,relief:.003},
 'wood-batten':{repeats:[7,1],roughness:.73,metalness:0,relief:.010},
 'wood-lap':{repeats:[1,6],roughness:.72,metalness:0,relief:.006},
 'wood-grain':{repeats:[1,1],roughness:.45,metalness:0,relief:.0008},
 brick:{repeats:[4,8],roughness:.8,metalness:0,relief:.008},
 'rough-stone':{repeats:[3,4],roughness:.88,metalness:0,relief:.024},
 'roof-tile':{repeats:[4,4],roughness:.65,metalness:0,relief:.038},
 'roof-single-pan':{repeats:[4,4],roughness:.63,metalness:0,relief:.052},
 'roof-flat':{repeats:[4,4],roughness:.74,metalness:0,relief:.014},
 'roof-standing-seam':{repeats:[2,1],roughness:.38,metalness:0,relief:.025},
 'roof-slate':{repeats:[4,6],roughness:.82,metalness:0,relief:.008},
 plaster:{repeats:[1,1],roughness:.9,metalness:0,relief:.001},
 concrete:{repeats:[1,1],roughness:.85,metalness:0,relief:.002},
 metal:{repeats:[5,1],roughness:.4,metalness:1,relief:.001},
 'painted-trim':{repeats:[1,1],roughness:.37,metalness:0,relief:.00018},
 'powder-coat':{repeats:[1,1],roughness:.38,metalness:0,relief:.00009},
 'anodized-metal':{repeats:[1,1],roughness:.28,metalness:1,relief:.00004},
 plastic:{repeats:[1,1],roughness:.42,metalness:0,relief:.00005},
 glass:{repeats:[1,1],roughness:.08,metalness:0,relief:0},
 solid:{repeats:[1,1],roughness:.5,metalness:0,relief:0}
};
function sampler(recipe: MaterialRecipe, fallbackSeed:number) {
  if (!isMaterialRecipe(recipe) || !Number.isSafeInteger(fallbackSeed) || fallbackSeed<0) throw new RangeError('Invalid procedural material or seed');
  const d=defaults[recipe.pattern], [rx,ry]=recipe.repeats??d.repeats;
  const seed=recipe.seed??fallbackSeed, wear=1-(recipe.condition??1), rough=recipe.roughness??d.roughness, metallic=recipe.metalness??d.metalness;
  const colorInt=Number.parseInt(recipe.baseColor.slice(1),16);
  const base:[number,number,number]=[(colorInt>>16&255)/255,(colorInt>>8&255)/255,(colorInt&255)/255];
  return (u0:number,v0:number):SurfaceSample=>{
    const u=fract(u0),v=fract(v0);
    if (recipe.pattern==='solid') return {color:base,height:.5,roughness:rough,metalness:metallic,ao:1,microHeight:.5};
    if (recipe.pattern==='glass') {const etch=wear*(.88+.12*noise(u,v,7,2,seed+29)),grey=base[0]*.2126+base[1]*.7152+base[2]*.0722;return {color:base.map(c=>clamp(mix(c,grey+.04,etch*.13))) as [number,number,number],height:.5,roughness:clamp(rough+etch*.09),metalness:0,ao:1,microHeight:.5};}
    const fine=noise(u,v,48,48,seed+11),coarse=noise(u,v,5,5,seed+7);
    // Broad, directional UV chalking and erosion. High-frequency circular dirt
    // spots are deliberately avoided; wear affects the entire exposed finish.
    const vertical=recipe.pattern!=='wood-lap';
    const streak=vertical?noise(u,v,13,2,seed+29):noise(u,v,2,13,seed+29);
    const age=wear*(.86+.14*streak), micro=clamp(.5+(fine-.5)*(.5+age*.5));
    let h=.55+(coarse-.5)*.13, joint=0, variation=(coarse-.5)*.12+(fine-.5)*.045, tint:[number,number,number]=[...base];
    if(recipe.pattern==='painted-wood') {
      const x=fract(u*rx),edge=Math.min(x,1-x), board=mod(Math.floor(u*rx),rx);
      joint=1-smooth(edge/.07); const grain=noise(u,v,rx*12,4,seed+12);
      h=.24+.66*(1-joint)+(grain-.5)*.075;variation=(coarse-.5)*.035+(hash(board,0,seed+2)-.5)*.035*(1-joint)+(grain-.5)*.035;
    } else if(recipe.pattern==='wood-batten'||recipe.pattern==='wood-lap'||recipe.pattern==='wood-grain') {
      const horizontal=recipe.pattern==='wood-lap', q=horizontal?v:u, across=horizontal?ry:rx;
      const local=fract(q*across),edge=Math.min(local,1-local),board=Math.floor(q*across);
      // Narrow raised cover strips and lapped horizontal boards use different real relief profiles.
      const grain=horizontal?noise(u,v,5,across*20,seed+12):noise(u,v,Math.max(14,across*16),4,seed+12);
      if(recipe.pattern==='wood-batten') {const batten=1-smooth((edge-.075)/.035);h=.24+.66*batten+(grain-.5)*.045;joint=(1-smooth(Math.abs(edge-.115)/.025))*.75;}
      else if(horizontal){const lip=smooth(local/.05)*(1-smooth((local-.88)/.12));h=.18+.64*lip*(.55+.45*local)+(grain-.5)*.045;joint=1-lip;}
      else {h=.5+(grain-.5)*.26;}
      const warp=noise(u,v,5,3,seed+61);
      const woodRing=(.5+.5*Math.sin(2*Math.PI*(u*24+1.6*warp+.65*noise(u,v,16,5,seed+33))))**5;
      variation=recipe.pattern==='wood-grain'?(grain-.5)*.13-woodRing*.085+(coarse-.5)*.09:(grain-.5)*.025+(hash(board,0,seed+3)-.5)*.025*smooth(edge/.09)+(coarse-.5)*.027;
    } else if(recipe.pattern==='roof-tile'||recipe.pattern==='roof-single-pan') {
      // A periodic cross-section through actual pan-tile rolls. u is across the roof;
      // v runs up the slope, one course per row. The rounded crests and overlapping nose
      // belong in height/normal (and eventually geometry), never in baked shadows.
      const x=fract(u*rx),y=fract(v*ry),edge=Math.min(x,1-x);
      const waves=recipe.pattern==='roof-tile'?2:1;
      const curvedX=waves===1?x+.045*(1-Math.cos(2*Math.PI*x)):x;
      const rolled=Math.sin(Math.PI*waves*curvedX)**2;
      const course=smooth(y/.085)*(1-smooth((y-.9)/.10));
      const nose=smooth(y/.07)*(1-smooth((y-.10)/.12));
      const bevel=smooth(edge/.055);
      h=.13+.52*rolled*(.75+.25*course)+.23*course+.075*nose+(fine-.5)*.035;
      joint=Math.max((1-course)*.65,(1-bevel)*.4);
      const row=Math.floor(v*ry),column=Math.floor(u*rx);
      variation=(coarse-.5)*.055+(fine-.5)*.052+(hash(mod(column,rx),mod(row,ry),seed+3)-.5)*.085*course*bevel;
      tint=tint.map(c=>mix(c,c*.83,(1-bevel)*.42)) as [number,number,number];
    } else if(recipe.pattern==='roof-flat'||recipe.pattern==='roof-slate') {
      const row=Math.floor(v*ry),shift=row%2===1?.5:0,x=fract(u*rx+shift),y=fract(v*ry);
      const face=smooth(Math.min(x,1-x)/.055)*smooth(y/.06)*(1-smooth((y-.92)/.08));
      const lap=smooth(y/.045)*(1-smooth((y-.18)/.15));
      joint=1-face;const tile=hash(mod(Math.floor(u*rx+shift),rx),mod(row,ry),seed+6);
      h=.19+.53*face+.16*lap*face+(fine-.5)*(recipe.pattern==='roof-slate'?.15:.04);
      variation=(coarse-.5)*.06+(tile-.5)*.11*face+(fine-.5)*.035;
      if(recipe.pattern==='roof-slate') variation+=(noise(u,v,24,5,seed+26)-.5)*.055;
      tint=tint.map(c=>mix(c,c*.72,joint*.35)) as [number,number,number];
    } else if(recipe.pattern==='roof-standing-seam') {
      const edge=Math.min(fract(u*rx),1-fract(u*rx));const rib=1-smooth(edge/.035);
      const folded=1-smooth(Math.abs(edge-.039)/.012);h=.22+.68*rib+.14*folded+(fine-.5)*.012;
      joint=folded*.3;variation=(noise(u,v,rx*8,2,seed+2)-.5)*.025;
    } else if(recipe.pattern==='brick'||recipe.pattern==='rough-stone') {
      const row=Math.floor(v*ry),shift=row%2===1?.5:0,wiggle=recipe.pattern==='rough-stone'?(noise(u,v,rx*2,ry*2,seed+19)-.5)*.22:0,x=fract(u*rx+shift+wiggle),y=fract(v*ry);
      const edgeX=Math.min(x,1-x),edgeY=Math.min(y,1-y),face=smooth(edgeX/.09)*smooth(edgeY/.09);
      joint=1-face;const column=mod(Math.floor(u*rx+shift+wiggle),rx);
      h=.18+.72*face+(fine-.5)*.075;variation+=(hash(column,mod(row,ry),seed+3)-.5)*.14*face;
      if(recipe.pattern==='rough-stone') {h=clamp(h+(noise(u,v,rx*4,ry*4,seed+20)-.5)*.28*face);variation+=(fine-.5)*.12;}
      const mortar=[.59,.57,.53];
      tint=tint.map((c,i)=>mix(c,mortar[i]!,joint)) as [number,number,number];
    } else if(recipe.pattern==='metal') {
      const x=fract(u*rx);joint=1-smooth(Math.min(x,1-x)/.055);h=.55+.22*joint+(fine-.5)*.025;
      variation+=(noise(u,v,rx*6,2,seed+3)-.5)*.055;
      joint*=.4;
    } else if(recipe.pattern==='painted-trim'||recipe.pattern==='powder-coat'||recipe.pattern==='anodized-metal'||recipe.pattern==='plastic') {
      const brushed=recipe.pattern==='anodized-metal',grain=brushed?noise(u,v,64,3,seed+19):fine;
      const scale=recipe.pattern==='powder-coat'?.18:recipe.pattern==='painted-trim'?.09:.035;
      h=.5+(grain-.5)*scale;variation=(grain-.5)*(brushed?.065:recipe.pattern==='painted-trim'?.015:.012);
      joint=0;
    } else if(recipe.pattern==='plaster'||recipe.pattern==='concrete') {
      h=.5+(fine-.5)*.17+(coarse-.5)*.10;variation=(coarse-.5)*.045+(fine-.5)*.025;
    }
    // Distinct aging mechanisms: paint chalks, timber silvers, clay/stone
    // lose pigment contrast, and metal dulls. Preserve joints and board rhythm
    // without injecting dark AO-like stains into the color map.
    const wood=recipe.pattern==='wood-grain'||recipe.pattern==='wood-batten'||recipe.pattern==='painted-wood'||recipe.pattern==='wood-lap';
    const painted=wood||recipe.pattern==='painted-trim'||recipe.pattern==='powder-coat'||recipe.pattern==='plastic';
    const clay=recipe.pattern==='roof-tile'||recipe.pattern==='roof-single-pan'||recipe.pattern==='roof-flat';
    const masonry=recipe.pattern==='brick'||recipe.pattern==='rough-stone'||recipe.pattern==='plaster'||recipe.pattern==='concrete';
    const fadeStrength=painted?.67:clay?.59:masonry?.44:.42;
    const faded=age*fadeStrength;
    const luma=tint[0]*.2126+tint[1]*.7152+tint[2]*.0722;
    const neutralTarget=mix(luma,recipe.pattern==='wood-grain'?.69:wood?.81:painted?.78:clay?.68:masonry?.70:.64,painted||clay?.52:.32);
    // Silvered wood and chalky paint remain subtly textured; pigment variation
    // becomes less pronounced as a formerly saturated coating weathers.
    const grainWear=wood?wear*(streak-.5)*.018:0;
    tint=tint.map(c=>clamp(mix(c,neutralTarget,faded)+variation*(1-age*.48)+grainWear)) as [number,number,number];
    const height=clamp(h+(micro-.5)*.06-age*(.015+.025*fine));
    return {color:tint,height,roughness:clamp(rough+(fine-.5)*.08+age*(painted?.27:.16)),metalness:clamp(metallic*(1-age*.4)),ao:clamp(1-joint*.38),microHeight:micro};
  };
}

export function createMaterialSurfaceSampler(recipe:MaterialRecipe,seed=0):(u:number,v:number)=>SurfaceSample {return sampler(recipe,seed);}

export function sampleMaterialSurface(recipe: MaterialRecipe,u:number,v:number,seed=0):SurfaceSample {
  if(!Number.isFinite(u)||!Number.isFinite(v)) throw new RangeError('Texture coordinates must be finite');
  return sampler(recipe,seed)(u,v);
}
function resolutionFor(physical:number,density:number):number {
  return Math.min(1024,Math.max(16,2**Math.ceil(Math.log2(physical*density))));
}
const byte=(x:number)=>Math.round(clamp(x)*255);
function gray(target:Uint8Array,index:number,x:number):void {const v=byte(x);target[index]=v;target[index+1]=v;target[index+2]=v;target[index+3]=255;}
export function generateMaterialMaps(recipe:MaterialRecipe,options:MaterialMapOptions={}):MaterialMaps {
  const sample=sampler(recipe,options.seed??0);
  const density=options.texelsPerMeter??256;
  if(!Number.isFinite(density)||density<=0||density>16384) throw new RangeError('texelsPerMeter must be in (0, 16384]');
  const r=options.resolution;
  if(r!==undefined&&(!Number.isInteger(r)||r<16||r>1024||(r&(r-1))!==0))throw new RangeError('resolution must be a power of two from 16 to 1024');
  const [tileW,tileH]=recipe.tileSize, width=r??resolutionFor(tileW,density), height=r??resolutionFor(tileH,density), pixels=width*height;
  const relief=recipe.reliefMeters??defaults[recipe.pattern].relief;
  const maps=Object.fromEntries(mapChannels.map(key=>[key,new Uint8Array(pixels*4)])) as Record<MapChannel,Uint8Array>;
  const elevations=new Float32Array(pixels),micro=new Float32Array(pixels);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const k=y*width+x,i=k*4,s=sample((x+.5)/width,(y+.5)/height);
    elevations[k]=s.height;micro[k]=s.microHeight;
    maps.baseColor.set([byte(s.color[0]),byte(s.color[1]),byte(s.color[2]),255],i);
    gray(maps.height,i,s.height);gray(maps.roughness,i,s.roughness);gray(maps.metalness,i,s.metalness);gray(maps.ambientOcclusion,i,s.ao);
    maps.orm.set([byte(s.ao),byte(s.roughness),byte(s.metalness),255],i);
  }
  const get=(buf:Float32Array,x:number,y:number)=>buf[mod(y,height)*width+mod(x,width)]!;
  function normal(buf:Float32Array,target:Uint8Array,amplitude:number,x:number,y:number,i:number){
    const dx=(get(buf,x+1,y)-get(buf,x-1,y))*amplitude/(2*tileW/width);
    const dy=(get(buf,x,y+1)-get(buf,x,y-1))*amplitude/(2*tileH/height);
    const len=Math.hypot(dx,dy,1); target.set([byte(.5-.5*dx/len),byte(.5-.5*dy/len),byte(.5+.5/len),255],i);
  }
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){const i=(y*width+x)*4;normal(elevations,maps.normal,relief,x,y,i);normal(micro,maps.detailNormal,relief*.06,x,y,i);}
  return {pattern:recipe.pattern,width,height,tileSize:[tileW,tileH],texelDensity:[width/tileW,height/tileH],reliefMeters:relief,maps};
}
