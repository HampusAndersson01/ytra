import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const dir=mkdtempSync(join(tmpdir(),'ytra-consumer-'));
const npm=process.platform==='win32'?'npm.cmd':'npm';
const env={...process.env,npm_config_cache:join(dir,'cache')};
const run=(args,cwd=root)=>execFileSync(npm,args,{cwd,env,stdio:'pipe',encoding:'utf8'}).trim();
try{
 const packages=['three','@types/three','typescript','@dimforge/rapier3d-compat','@tweenjs/tween.js','@types/stats.js','@types/webxr','fflate','meshoptimizer'];
 run(['pack','--pack-destination',dir,'--json']);
 writeFileSync(join(dir,'package.json'),JSON.stringify({name:'ytra-consumer-smoke',private:true,type:'module'}));
 const specs=packages.map(id=>id+'@'+JSON.parse(readFileSync(resolve(root,'node_modules',id,'package.json'),'utf8')).version);
 const archive=join(dir,readdirSync(dir).find(name=>name.startsWith('hampusandersson01-ytra-')&&name.endsWith('.tgz')));
 // CI exercises a clean npm install of the actual registry peer packages.
 // In the restricted local workspace, npm >=11 can pack its installed
 // registry copies offline without invoking their original prepare scripts.
 if(process.env.YTRA_PACKAGE_OFFLINE==='1'){
  for(const id of packages)run(['pack',resolve(root,'node_modules',id),'--ignore-scripts','--pack-destination',dir,'--json']);
  const archives=readdirSync(dir).filter(name=>name.endsWith('.tgz')).map(name=>join(dir,name));
  run(['install','--offline','--ignore-scripts','--no-audit','--no-fund',...archives],dir);
 }else run(['install','--ignore-scripts','--no-audit','--no-fund',archive,...specs],dir);
 writeFileSync(join(dir,'index.ts'),`import { Scene, Box3 } from 'three';
import { createBuilding, BuildingMaterialCache, resizeOpeningLayout, isBuildingRecipe, listBuildingFacades, resolveBuildingHit, openingCoordinatesAtPoint } from '@hampusandersson01/ytra';
import type { BuildingRecipeV1 } from '@hampusandersson01/ytra';
const recipe:BuildingRecipeV1={schemaVersion:1,type:'house',seed:42,width:10,depth:8,floors:1,roof:{type:'gable',pitchDegrees:30}};
if(!isBuildingRecipe(recipe))throw new Error('Recipe validation failed');
const scene=new Scene(),cache=new BuildingMaterialCache();
const model=createBuilding(recipe,{materialCache:cache,resolution:32});
scene.add(model.group);
const first=model.openings[0]!;
const opening=model.openingObjects.get(first.id);
if(!opening||model.resolveOpening(opening.group)?.recipe.id!==first.id)throw new Error('Opening lookup failed');
const size=new Box3().setFromObject(model.group);
if(!Number.isFinite(size.max.y)||size.max.y<=2.7)throw new Error('Invalid building');
const next={...recipe,width:14};
const openings=resizeOpeningLayout({...recipe,openings:model.openings},next);
const replacement=createBuilding({...next,openings},{materialCache:cache,resolution:32});
scene.add(replacement.group);scene.remove(model.group);model.dispose();
scene.remove(replacement.group);replacement.dispose();
const shaped:BuildingRecipeV1={...recipe,footprint:{type:'u',notchWidth:4,notchDepth:3}};
const courtyard=listBuildingFacades(shaped).find(f=>f.id==='courtyard-back');
if(!courtyard||courtyard.length!==4)throw new Error('Public facade descriptors failed');
const shapedModel=createBuilding(shaped,{materialCache:cache,resolution:32});
const shapedOpening=shapedModel.openingObjects.get(shapedModel.openings[0]!.id)!;
if(resolveBuildingHit([shapedModel],shapedOpening.group)?.opening?.recipe.id!==shapedOpening.recipe.id)throw new Error('Public opening ownership failed');
const local=openingCoordinatesAtPoint(shaped, 'courtyard-back', [0,1.32,-1],0);
if(!Number.isFinite(local.offset)||Math.abs(local.bottom-1)>1e-8)throw new Error('Public opening coordinates failed');
shapedModel.dispose();
if(cache.size!==0)throw new Error('Leaked material cache');
console.log('Installed npm package: TypeScript + Node ESM Three.js consumer passed');`);
 execFileSync(process.execPath,[join(dir,'node_modules','typescript','bin','tsc'),'--strict','--target','ES2022','--module','NodeNext','--moduleResolution','NodeNext','--outDir','build','index.ts'],{cwd:dir,stdio:'inherit'});
 execFileSync(process.execPath,[join(dir,'build','index.js')],{cwd:dir,stdio:'inherit'});
}finally{rmSync(dir,{recursive:true,force:true});}
