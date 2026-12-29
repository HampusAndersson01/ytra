import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { EquirectangularReflectionMapping, MeshPhysicalMaterial } from 'three';
import * as ytra from '../dist/index.js';
const categories=['wall','roof','window','door','glass','foundation'];
test('at least five distinct valid material presets in every exterior category',()=>{
 for(const category of categories){const presets=ytra.listMaterialPresets(category);assert.equal(presets.length,5,category);assert.equal(new Set(presets.map(x=>x.id)).size,5);const outputs=new Set();for(const p of presets){assert.equal(ytra.isMaterialRecipe(p.recipe),true,p.id);const m=ytra.generateMaterialMaps(p.recipe,{resolution:32});outputs.add(Buffer.from(m.maps.baseColor).toString('base64')+Buffer.from(m.maps.height).toString('base64'));}assert.equal(outputs.size,5,category);}
 assert.equal(ytra.listMaterialPresets().length,30);
});
test('preset resolution accepts color, seed and condition overrides without mutating defaults',()=>{
 const p=ytra.getMaterialPreset('roof-double-pan');const r=ytra.getMaterialPreset('roof-double-pan',{baseColor:'#243B48',condition:0,seed:777});assert.equal(r.baseColor,'#243B48');assert.equal(r.condition,0);assert.equal(r.seed,777);assert.equal(p.baseColor,ytra.getMaterialPreset('roof-double-pan').baseColor);assert.notEqual(r.baseColor,p.baseColor);assert.throws(()=>ytra.getMaterialPreset('nonexistent'),RangeError);assert.throws(()=>ytra.getMaterialPreset('roof-double-pan',{condition:2}),RangeError);
});
test('double-pan roof tile has two smooth longitudinal crests, not flat square faces',()=>{
 const p={...ytra.getMaterialPreset('roof-double-pan'),tileSize:[.3,.33],repeats:[1,1],condition:1};
 const h=x=>ytra.sampleMaterialSurface(p,x,.5).height;
 assert.ok(h(.25)>h(.5)+.2,`first roll ${h(.25)} vs valley ${h(.5)}`);
 assert.ok(h(.75)>h(.5)+.2,`second roll ${h(.75)} vs valley ${h(.5)}`);
 assert.ok(Math.abs(h(.25)-h(.31))>.025,'curved roll has meaningful gradient');
 assert.ok(Math.abs(ytra.sampleMaterialSurface(p,.25,.5).height-ytra.sampleMaterialSurface(p,.25,.02).height)>.06,'overlapping course lip');
});
test('all curated patterns have repeat-edge continuity for height, color and roughness',()=>{
 const e=1e-8;
 for(const {id,recipe} of ytra.listMaterialPresets())for(const [a,b] of [[[e,.373],[1-e,.373]],[[.271,e],[.271,1-e]]]){const x=ytra.sampleMaterialSurface(recipe,...a),y=ytra.sampleMaterialSurface(recipe,...b);for(const k of ['height','roughness','metalness','ao','microHeight'])assert.ok(Math.abs(x[k]-y[k])<1e-5,`${id} ${k}`);for(let i=0;i<3;i++)assert.ok(Math.abs(x.color[i]-y.color[i])<1e-5,`${id} color`);}
});
test('window glass uses opaque reflective physical material and a procedural fallback environment',()=>{
 const m=ytra.generateMaterialMaps(ytra.getMaterialPreset('glass-neutral'),{resolution:32});
 const p=ytra.createPbrMaterial(m); assert.ok(p.material instanceof MeshPhysicalMaterial);assert.equal(p.material.transparent,false);assert.equal(p.material.opacity,1);assert.equal(p.material.transmission,0);assert.ok(p.material.clearcoat>0);assert.equal(p.material.envMap.mapping,EquirectangularReflectionMapping);assert.ok(p.material.envMap.image.data.length>0);assert.equal(m.maps.baseColor[3],255);let disposed=0;p.material.envMap.addEventListener('dispose',()=>disposed++);p.dispose();p.dispose();assert.equal(disposed,1);
});

test('opaque glass shares and releases the generated panorama only after the last owner',()=>{
 const m=ytra.generateMaterialMaps(ytra.getMaterialPreset('glass-blue'),{resolution:16});
 const a=ytra.createPbrMaterial(m),b=ytra.createPbrMaterial(m);assert.equal(a.material.envMap,b.material.envMap);let count=0;a.material.envMap.addEventListener('dispose',()=>count++);a.dispose();assert.equal(count,0);b.dispose();assert.equal(count,1);
});

test('all material presets expose unique recommended colors including their default',async()=>{
 const {listMaterialColors,listMaterialPresets,getMaterialPreset}=await import('../dist/index.js');
 for(const preset of listMaterialPresets()){
   const colors=listMaterialColors(preset.id);
   assert.ok(colors.length>=5&&colors.length<=10,preset.id);
   assert.equal(colors[0].hex.toLowerCase(),preset.recipe.baseColor.toLowerCase());
   assert.equal(new Set(colors.map(c=>c.hex.toLowerCase())).size,colors.length);
   for(const color of colors){assert.match(color.hex,/^#[0-9a-f]{6}$/i);assert.ok(color.label.length>0);assert.equal(getMaterialPreset(preset.id,{baseColor:color.hex}).baseColor,color.hex);}
 }
 assert.notDeepEqual(listMaterialColors('roof-single-pan'),listMaterialColors('wall-falu-batten'));
 assert.notDeepEqual(listMaterialColors('window-natural-oak'),listMaterialColors('window-white-wood'));
 assert.throws(()=>listMaterialColors('unknown'));
});
