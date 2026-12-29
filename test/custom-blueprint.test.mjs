import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { isBuildingRecipe } from '../dist/index.js';
const base = JSON.parse(await readFile(new URL('../examples/swedish-house.json', import.meta.url), 'utf8'));
const material = { pattern:'painted-wood', baseColor:'#9D332D', tileSize:[1,1], condition:.8, repeats:[8,1] };
const recipe = {...base, floorHeight:2.8, materials:{cladding:material,frame:{...material,baseColor:'#FFFFFF'}}, surfaces:{walls:'cladding',facades:{front:'cladding'}}, openings:[{id:'front-window',kind:'window',style:'double-casement',wall:'front',floor:0,offset:1,bottom:.9,width:1.2,height:1.3,frameColor:'#FFFFFF',glassColor:'#B9CFDA',frameMaterial:'frame'},{id:'front-door',kind:'door',style:'single',wall:'front',floor:0,offset:3,bottom:0,width:.9,height:2.1,leafColor:'#304D3C',leafMaterial:'cladding'}]};
test('accepts distinct doors, windows, surface finishes and per-part colors',()=>assert.equal(isBuildingRecipe(recipe),true));
test('accepts explicit no openings and preserves legacy recipe compatibility',()=>{assert.equal(isBuildingRecipe(base),true);assert.equal(isBuildingRecipe({...base,openings:[]}),true)});
test('rejects invalid opening type, dimensions, floor, overlap and material references',()=>{
 const bad = [
  {...recipe,openings:[{...recipe.openings[0],style:'single'}]},
  {...recipe,openings:[{...recipe.openings[0],frameColor:'red'}]},
  {...recipe,openings:[{...recipe.openings[0],offset:12}]},
  {...recipe,openings:[{...recipe.openings[0],bottom:2}]},
  {...recipe,openings:[{...recipe.openings[0],floor:2}]},
  {...recipe,openings:[recipe.openings[0],{...recipe.openings[1],offset:1.3}]},
  {...recipe,openings:[recipe.openings[0],{...recipe.openings[1],id:'front-window'}]},
  {...recipe,openings:[{...recipe.openings[0],frameMaterial:'missing'}]},
  {...recipe,surfaces:{roof:'missing'}},
  {...recipe,materials:{cladding:{...material,condition:1.01},frame:material}},
  {...recipe,materials:{cladding:{...material,repeats:[0,1]},frame:material}},
  {...recipe,materials:{cladding:{...material,tileSize:[1,0]},frame:material}},
  {...recipe,materials:{cladding:{...material,pattern:'mystery'},frame:material}},
  {...recipe,materials:JSON.parse('{"__proto__":{"pattern":"solid","baseColor":"#FFFFFF","tileSize":[1,1]}}')}
 ];
 for(const val of bad) assert.equal(isBuildingRecipe(val),false,JSON.stringify(val));
});

test('resolves building-wide wear with material and individual-part overrides',async()=>{
 const {resolveMaterialRecipe}=await import('../dist/index.js');
 const value={...recipe,condition:.3,materials:{cladding:{pattern:'brick',baseColor:'#AB4F35',tileSize:[1,1]},frame:{...material,condition:.8}}};
 assert.equal(isBuildingRecipe(value),true);
 assert.equal(resolveMaterialRecipe(value,'cladding').condition,.3);
 assert.equal(resolveMaterialRecipe(value,'frame').condition,.8);
 const part=resolveMaterialRecipe(value,'frame',{baseColor:'#000000',condition:0});assert.equal(part.condition,0);assert.equal(part.baseColor,'#000000');
 assert.equal(value.materials.frame.condition,.8);
 assert.equal(resolveMaterialRecipe(value,'cladding').seed,resolveMaterialRecipe(value,'cladding').seed);
 assert.notEqual(resolveMaterialRecipe(value,'cladding').seed,resolveMaterialRecipe(value,'frame').seed);
 assert.throws(()=>resolveMaterialRecipe(value,'missing'),RangeError);
 assert.equal(isBuildingRecipe({...value,condition:-.3}),false);
});

test('validates the documented custom villa',async()=>assert.equal(isBuildingRecipe(JSON.parse(await readFile(new URL('../examples/custom-villa.json',import.meta.url),'utf8'))),true));
