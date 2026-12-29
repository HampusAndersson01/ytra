import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { RepeatWrapping, LinearMipmapLinearFilter, LinearFilter, SRGBColorSpace, NoColorSpace } from 'three';
import * as ytra from '../dist/index.js';
const material={pattern:'brick',baseColor:'#AB4F35',tileSize:[1.2,.6],repeats:[4,8],condition:.7,reliefMeters:.006,seed:42};
const channels=['baseColor','normal','roughness','metalness','ambientOcclusion','height','orm','detailNormal'];
test('produces deterministic, complete PBR maps and standard ORM packing',()=>{
 const a=ytra.generateMaterialMaps(material,{resolution:32}); const b=ytra.generateMaterialMaps(material,{resolution:32});
 assert.equal(a.width,32);assert.equal(a.height,32);
 for(const name of channels){assert.equal(a.maps[name].length,32*32*4);assert.deepEqual(a.maps[name],b.maps[name]);}
 for(let i=0;i<a.maps.orm.length;i+=4){assert.equal(a.maps.orm[i],a.maps.ambientOcclusion[i]);assert.equal(a.maps.orm[i+1],a.maps.roughness[i+1]);assert.equal(a.maps.orm[i+2],a.maps.metalness[i+2]);assert.equal(a.maps.orm[i+3],255);}
 assert.notDeepEqual(a.maps.baseColor,ytra.generateMaterialMaps({...material,seed:43},{resolution:32}).maps.baseColor);
});
test('samples repeat continuously across tile boundaries for every pattern',()=>{
 for(const pattern of ['painted-wood','brick','roof-tile','plaster','concrete','metal','glass','solid']){
 const m={...material,pattern};
 for(const [u,v] of [[.13,.37],[-.02,.92],[0,0],[.99999,.5]]){
  const a=ytra.sampleMaterialSurface(m,u,v);const b=ytra.sampleMaterialSurface(m,u+1,v-1);
  for(const key of ['height','roughness','metalness','ao','microHeight']) assert.ok(Math.abs(a[key]-b[key])<1e-8,`${pattern} ${key}`);
  for(let i=0;i<3;i++) assert.ok(Math.abs(a.color[i]-b.color[i])<1e-8,`${pattern} color`);
 }
 }
});
test('condition influences pigment, roughness and height, but stays reproducible',()=>{
 const fresh=ytra.generateMaterialMaps({...material,condition:1},{resolution:32}); const worn=ytra.generateMaterialMaps({...material,condition:0},{resolution:32});
 for(const channel of ['baseColor','roughness','height']) assert.notDeepEqual(worn.maps[channel],fresh.maps[channel]);
 assert.deepEqual(worn.maps.height,ytra.generateMaterialMaps({...material,condition:0},{resolution:32}).maps.height);
});
test('flat material has neutral normals, no occlusion and controllable metalness',()=>{
 const a=ytra.generateMaterialMaps({pattern:'solid',baseColor:'#445566',tileSize:[1,1],roughness:.5,metalness:0},{resolution:16});
 assert.deepEqual(Array.from(a.maps.normal.slice(0,4)),[128,128,255,255]);assert.equal(a.maps.ambientOcclusion[0],255);assert.equal(a.maps.metalness[0],0);assert.deepEqual(Array.from(a.maps.baseColor.slice(0,4)),[68,85,102,255]);
});
test('texel density preserves physical aspect and is power-of-two bounded',()=>{
 const a=ytra.generateMaterialMaps({...material,tileSize:[2,1]},{texelsPerMeter:128});
 assert.equal(a.width,256);assert.equal(a.height,128);assert.deepEqual(a.texelDensity,[128,128]);
});
test('Three adapter sets repeat wrapping, mipmaps, requested anisotropy and color spaces',()=>{
 const maps=ytra.generateMaterialMaps(material,{resolution:32});const p=ytra.createPbrMaterial(maps,{anisotropy:4});
 assert.equal(p.material.map.colorSpace,SRGBColorSpace);assert.equal(p.material.normalMap.colorSpace,NoColorSpace);assert.equal(p.material.map.wrapS,RepeatWrapping);assert.equal(p.material.map.wrapT,RepeatWrapping);assert.equal(p.material.map.generateMipmaps,true);assert.equal(p.material.map.minFilter,LinearMipmapLinearFilter);assert.equal(p.material.map.anisotropy,4);assert.equal(p.material.map.repeat.x,1/1.2);assert.equal(p.material.aoMap,p.material.roughnessMap);assert.equal(p.material.roughnessMap,p.material.metalnessMap);assert.equal(p.material.displacementMap,null);let disposed=0;p.material.map.addEventListener('dispose',()=>disposed++);p.dispose();p.dispose();assert.equal(disposed,1);
 const q=ytra.createPbrMaterial(maps,{mipmaps:false,displacement:true});assert.equal(q.material.map.minFilter,LinearFilter);assert.equal(q.material.map.anisotropy,4);assert.equal(q.material.displacementScale,.006);q.dispose();
});
test('rejects invalid procedural recipes, nonsensical resolution and density',()=>{
 for(const m of [{...material,condition:-.1},{...material,roughness:2},{...material,pattern:'unrecognized'},{...material,repeats:[4,7]},{...material,tileSize:[1,Infinity]}]) assert.throws(()=>ytra.generateMaterialMaps(m,{resolution:32}),RangeError);
 for(const options of [{resolution:30},{resolution:2048},{texelsPerMeter:0},{texelsPerMeter:Infinity}]) assert.throws(()=>ytra.generateMaterialMaps(material,options),RangeError);
});

test('no discontinuity at the tile boundary beyond intentional surface gradient',()=>{
 for(const pattern of ['painted-wood','brick','roof-tile','plaster','concrete','metal']){
  const m={...material,pattern};const eps=1e-8;
  for(const [a,b] of [[[eps,.37],[1-eps,.37]],[[.27,eps],[.27,1-eps]]]){
   const first=ytra.sampleMaterialSurface(m,...a),last=ytra.sampleMaterialSurface(m,...b);
   for(const k of ['height','roughness','metalness','ao','microHeight'])assert.ok(Math.abs(first[k]-last[k])<1e-5,`${pattern} ${k}`);
   for(let i=0;i<3;i++)assert.ok(Math.abs(first.color[i]-last.color[i])<1e-5,`${pattern} color`);
  }
 }
});
test('large integer seeds do not truncate to their low 32 bits',()=>{
 const a=ytra.generateMaterialMaps({...material,seed:42},{resolution:16});
 const b=ytra.generateMaterialMaps({...material,seed:42+2**32},{resolution:16});
 assert.notDeepEqual(a.maps.baseColor,b.maps.baseColor);
});
test('weathered pigment fades across a surface instead of isolated dark spots',()=>{
 const samples=(recipe,condition)=>Array.from({length:256},(_,i)=>ytra.sampleMaterialSurface({...recipe,condition},((i%16)+.5)/16,(Math.floor(i/16)+.5)/16));
 const chroma=a=>a.reduce((s,p)=>s+Math.max(...p.color)-Math.min(...p.color),0)/a.length;
 const luma=a=>a.reduce((s,p)=>s+.2126*p.color[0]+.7152*p.color[1]+.0722*p.color[2],0)/a.length;
 for(const id of ['wall-falu-batten','wall-painted-vertical','roof-single-pan','door-painted-green']){
  const r=ytra.getMaterialPreset(id),fresh=samples(r,1),worn=samples(r,0);
  assert.ok(chroma(worn)<chroma(fresh)*.63,id+' retains too much saturation');
  assert.ok(luma(worn)>luma(fresh)+.03,id+' should fade lighter');
  assert.ok(worn.filter((p,i)=>Math.max(...p.color)-Math.min(...p.color)<(Math.max(...fresh[i].color)-Math.min(...fresh[i].color))*.8).length>210,id+' fade must cover most of surface');
 }
 const cream=ytra.getMaterialPreset('wall-horizontal-lap'),a=samples(cream,1),b=samples(cream,0);
 assert.ok(chroma(b)<chroma(a)*.65,'pale paint loses warm pigment');
 const spread=points=>{const values=points.map(p=>p.color.reduce((s,c)=>s+c,0)/3),mean=values.reduce((s,c)=>s+c,0)/values.length;return Math.sqrt(values.reduce((s,c)=>s+(c-mean)**2,0)/values.length);};
 assert.ok(spread(b)<spread(a)+.025,'worn cream should not acquire repetitive blotches');
});
