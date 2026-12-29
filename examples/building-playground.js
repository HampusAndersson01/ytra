import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {createBuilding,defaultBuildingOpenings,garageDoorOpenings,resizeOpeningLayout,listBuildingFacades,getBuildingFacade,facadePoint,BuildingMaterialCache,getMaterialPreset,listMaterialPresets,isBuildingRecipe,isMaterialRecipe} from '../dist/index.js';
import { createColorPalette } from './material-palette.js';
import { applyOpeningBatch } from './opening-batch.js';
import { summarizeWindowCounts, applyWindowCounts } from './window-counts.js';
const $=id=>document.getElementById(id);
const categories=['wall','roof','window','door','glass','foundation'];
const defaults=['wall-falu-batten','roof-double-pan','window-white-wood','door-painted-green','glass-neutral','foundation-cast'];
const surfaceIds={wall:'walls',roof:'roof',window:'trim',foundation:'foundation'};
const materialPanel=$('materials');
const selected={};const imported={};const palettes={};
const inspectorTabs=[...document.querySelectorAll('[role=tab]')];
function activateInspector(tab,focus=false){
 for(const item of inspectorTabs){const active=item===tab;item.setAttribute('aria-selected',String(active));item.tabIndex=active?0:-1;document.getElementById(item.getAttribute('aria-controls')).hidden=!active;}
 document.querySelector('.inspector-scroll').scrollTop=0;if(focus)tab.focus();updateSelectionHighlight();
}
for(const [i,tab] of inspectorTabs.entries()){
 tab.addEventListener('click',()=>activateInspector(tab));
 tab.addEventListener('keydown',e=>{let next;if(e.key==='ArrowRight')next=(i+1)%inspectorTabs.length;else if(e.key==='ArrowLeft')next=(i+inspectorTabs.length-1)%inspectorTabs.length;else if(e.key==='Home')next=0;else if(e.key==='End')next=inspectorTabs.length-1;else return;e.preventDefault();activateInspector(inspectorTabs[next],true)});
}
for(let i=0;i<categories.length;i++){
 const c=categories[i],row=document.createElement('div');row.className='material-row';
 const label=document.createElement('label');label.textContent=c[0].toUpperCase()+c.slice(1)+' material';
 const select=document.createElement('select');select.id=c+'-preset';select.replaceChildren(...listMaterialPresets(c).map(p=>new Option(p.label,p.id)));select.value=defaults[i];label.append(select);
 const colorLabel=document.createElement('label');colorLabel.textContent='Custom';const color=document.createElement('input');color.type='color';color.id=c+'-color';color.value=getMaterialPreset(defaults[i]).baseColor;color.setAttribute('aria-label',c+' color');colorLabel.append(color);
 const palette=document.createElement('div');palette.id=c+'-palette';palette.setAttribute('aria-label','Recommended '+c+' colors');
 row.append(label,colorLabel,palette);materialPanel.append(row);selected[c]=defaults[i];palettes[c]=createColorPalette(palette,color,defaults[i]);
 select.addEventListener('change',()=>{selected[c]=select.value;delete imported[c];color.value=getMaterialPreset(select.value).baseColor;palettes[c].setPreset(select.value);queue()});
 color.addEventListener('input',queue);
}
const viewport=$('viewer'),status=$('build-status'),error=$('error'),editor=$('recipe');
const cache=new BuildingMaterialCache();let current,handle,timer,customOpenings=null,customBase=null,configuredCounts=null,renderer,controls,scene,camera,fitNext=true,dirty=true,selectionMesh;const batchSelection=new Set();
function readNumber(id,min,max,integer=false){const n=Number($(id).value);if(!Number.isFinite(n)||$(id).value===''||n<min||n>max||(integer&&!Number.isInteger(n)))throw new Error('Check '+id.replaceAll('-',' '));return n}
const windowStyles=['fixed','casement','double-casement','triple-casement','traditional-cross','georgian','picture','sliding','arched','bay'];
const doorStyles=['single','double','french','sliding','garage-sectional','garage-roller','barn'];
const garageSizes={standard:[2.5,2.125],wide:[3,2.25],double:[4.8,2.25]};
const currentFacades=()=>current?listBuildingFacades(current):[];
const currentWalls=()=>currentFacades().map(f=>f.id);
const garageTarget=r=>r.type==='garage'?'front':r.footprint?.type==='wing'?'wing-front':null;
function readFootprint(){
 const type=$('footprint-type').value;
 if(type==='l'||type==='u')return {type,notchWidth:readNumber('notch-width',1,69),notchDepth:readNumber('notch-depth',1,69)};
 if(type==='wing')return {type,wingWidth:readNumber('wing-width',1,69),wingDepth:readNumber('wing-depth',1,68),wingOffset:readNumber('wing-offset',1,68)};
 return undefined;
}
function showFootprintControls(footprintType){
 $('notch-settings').hidden=!['l','u'].includes(footprintType);$('wing-settings').hidden=footprintType!=='wing';$('footprint-type').disabled=$('type').value==='carport';
 $('footprint-note').textContent=$('type').value==='carport'?'Open carports currently use rectangular outlines.':footprintType==='wing'?'Overall bounds include the right-side extension. Wing offset is measured from the front. Changing outline type regenerates opening placement.':'Width and depth are overall bounds. Changing outline type regenerates opening placement.';
}
function syncFootprintControls(r){
 const type=r.footprint?.type??'rectangle';$('footprint-type').value=type;showFootprintControls(type);
 if(type==='l'||type==='u'){$('notch-width').value=r.footprint.notchWidth;$('notch-depth').value=r.footprint.notchDepth;}
 if(type==='wing'){$('wing-width').value=r.footprint.wingWidth;$('wing-depth').value=r.footprint.wingDepth;$('wing-offset').value=r.footprint.wingOffset;}
}
function changeFootprint(){
 const type=$('footprint-type').value,w=Number($('width').value)||10,d=Number($('depth').value)||8;
 const rounded=v=>Math.max(1,Math.round(v*10)/10);
 if(type==='l'||type==='u'){$('notch-width').value=rounded(w*.4);$('notch-depth').value=rounded(d*.4);}
 if(type==='wing'){$('wing-width').value=rounded(w*.35);$('wing-depth').value=rounded(d*.5);$('wing-offset').value=rounded(d*.25);}
 // Topology changes can remove named facades. Start a deliberate automatic layout
 // on the selected shape rather than silently moving a removed opening elsewhere.
 batchSelection.clear();customOpenings=null;configuredCounts=null;
 if(customBase){const {openings:_,windowCounts:__,...rest}=customBase;customBase={...rest,surfaces:{...rest.surfaces}};}
 $('opening-note').textContent='Outline changed. Automatic opening layout regenerated.';
 showFootprintControls(type);syncGarageControls({type:$('type').value,footprint:{type}});updateRoofDirection();fitNext=true;queue();
}

function syncGarageControls(r){
 const target=garageTarget(r);$('garage-settings').hidden=!target;$('garage-title').textContent=target==='wing-front'?'Wing garage ports':'Garage ports';$('garage-note').textContent=target==='wing-front'?'Ports are evenly spaced and centered on the wing front facade.':'Ports are evenly spaced and centered on the front wall.';
 const g=r.garageDoors??{count:target==='wing-front'?0:1,width:2.5,height:2.125,style:'garage-sectional'};
 $('garage-count').value=g.count;$('garage-width').value=g.width;$('garage-height').value=g.height;$('garage-style').value=g.style??'garage-sectional';
 $('garage-size').value=Object.keys(garageSizes).find(key=>garageSizes[key][0]===g.width&&garageSizes[key][1]===g.height)??'custom';
 $('garage-error').textContent='';
}
function readGarage(){
 return {count:Number($('garage-count').value),width:readNumber('garage-width',.2,12),height:readNumber('garage-height',.2,6),style:$('garage-style').value};
}
function applyGarage(){
 clearTimeout(timer);timer=null;
 try{
  if(!garageTarget({type:$('type').value,footprint:{type:$('footprint-type').value}}))return;
  const config=readGarage();
  const resized=recipeFromControls(true);
  const base={...resized,garageDoors:config};delete base.openings;
  const generated=garageDoorOpenings(base).map(o=>({...o,frameMaterial:base.surfaces?.trim??'window',trimMaterial:base.surfaces?.trim??'window',leafMaterial:'door'}));
  let next;
  if(customOpenings&&current&&garageTarget(current)){
    const retained=resized.openings;
    next={...resized,garageDoors:config,openings:[...retained,...generated]};
    if(!isBuildingRecipe(next))throw new Error('Garage ports overlap an existing opening. Reduce port width/count or move the other opening.');
    const oldBase=customBase,oldOpenings=customOpenings;customBase=next;customOpenings=next.openings;
    try{renderRecipe(next)}catch(e){customBase=oldBase;customOpenings=oldOpenings;throw e}
  }else renderRecipe(recipeFromControls());
  $('garage-error').textContent='';
 }catch(e){$('garage-error').textContent=e.message;error.textContent=e.message;}
}

const countFloorSelection=new Set([0]);
let lastCountMode='0';
function selectedCountFloors(total=current?.floors??1){
 const mode=$('window-count-floor').value;
 if(mode==='all')return Array.from({length:total},(_,i)=>i);
 if(mode==='custom')return [...countFloorSelection].filter(i=>i<total).sort((a,b)=>a-b);
 return [Math.min(Number(mode||0),total-1)];
}
function fillCounts(openings){
 const floors=selectedCountFloors(),mixedMode=$('window-count-floor').value==='custom'||$('window-count-floor').value==='all';
 const values=summarizeWindowCounts(openings,floors,currentWalls());
 for(const wall of currentWalls()){
  const input=$('count-'+wall);input.value=values[wall]??'';input.placeholder=floors.length?'Mixed':'';input.disabled=!floors.length;
 }
 $('apply-counts').disabled=!floors.length;
 $('apply-counts').textContent=floors.length>1?'Apply to '+floors.length+' storeys':'Apply window counts';
 $('window-count-note').textContent=mixedMode?'Blank fields keep existing counts. Only changed walls and selected storeys are regenerated. Doors are kept.':'Only walls with changed counts are regenerated. Other openings are kept.';
 $('window-count-error').textContent='';
}
function renderCountSelection(total){
 const root=$('window-count-selection');root.hidden=$('window-count-floor').value!=='custom';
 root.replaceChildren(...Array.from({length:total},(_,i)=>{
  const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.checked=countFloorSelection.has(i);label.append(check,'Storey '+(i+1));
  check.addEventListener('change',()=>{if(check.checked)countFloorSelection.add(i);else countFloorSelection.delete(i);fillCounts(handle?.openings??[]);});return label;
 }));
}
function changeCountMode(){
 const total=current?.floors??1,mode=$('window-count-floor').value;
 if(mode==='custom'&&lastCountMode!=='custom'){
  countFloorSelection.clear();
  if(lastCountMode==='all')for(let i=0;i<total;i++)countFloorSelection.add(i);
  else countFloorSelection.add(Math.min(Number(lastCountMode||0),total-1));
 }
 lastCountMode=mode;renderCountSelection(total);fillCounts(handle?.openings??[]);
}
function refreshCounts(recipe,openings){
 const select=$('window-count-floor'),previous=select.value||'0';
 for(const floor of countFloorSelection)if(floor>=recipe.floors)countFloorSelection.delete(floor);
 select.replaceChildren(...Array.from({length:recipe.floors},(_,i)=>new Option('Storey '+(i+1),String(i))));
 if(recipe.floors>1)select.append(new Option('All storeys','all'),new Option('Select storeys…','custom'));
 select.value=recipe.floors>1&&['all','custom'].includes(previous)?previous:String(Math.min(Number(previous)||0,recipe.floors-1));
 lastCountMode=select.value;renderCountSelection(recipe.floors);
 const fields=$('window-count-facades');fields.replaceChildren(...listBuildingFacades(recipe).map(f=>{const label=document.createElement('label'),input=document.createElement('input');input.type='number';input.min='0';input.max='12';input.step='1';input.id='count-'+f.id;label.append(f.label,input);return label;}));
 fillCounts(openings);
}
function applyCounts(){
 clearTimeout(timer);timer=null;
 try{
  if(!current||!handle)throw new Error('No building selected');
  const mode=$('window-count-floor').value,allowBlank=mode==='all'||mode==='custom',floors=selectedCountFloors();
  const requested=Object.fromEntries(currentWalls().map(wall=>{
   const id='count-'+wall,input=$(id);
   if(input.validity.badInput)throw new Error('Check '+wall+' window count (0–12).');
   return [wall,allowBlank&&input.value===''?null:readNumber(id,0,12,true)];
  }));
  const next=applyWindowCounts(current,handle.openings,floors,requested,$('window-style').value);
  if(!next){$('window-count-error').textContent='';error.textContent='';return;}
  const oldBase=customBase,previous=customOpenings,oldCounts=configuredCounts;customBase=next;customOpenings=next.openings;configuredCounts=next.windowCounts;
  try{renderRecipe(next);$('opening-note').textContent='Custom layout. Window counts and opening sizes are retained when resizing.';}catch(e){customBase=oldBase;customOpenings=previous;configuredCounts=oldCounts;throw e;}
 }catch(e){$('window-count-error').textContent=e.message;error.textContent=e.message;}
}

function fillOpeningFields(openings){
 const o=openings.find(item=>item.id===$('opening-select').value);
 const fields=['opening-style','opening-width','opening-height','opening-offset','opening-bottom','opening-wall','opening-floor','apply-opening','apply-position'];
 for(const id of fields)$(id).disabled=!o;
 $('active-opening-id').textContent=o?.id??'';
 if(!o){$('opening-style').replaceChildren();for(const id of fields.slice(1,5))$(id).value='';return;}
 $('opening-style').replaceChildren(...(o.kind==='window'?windowStyles:doorStyles).map(style=>new Option(style.replaceAll('-',' '),style)));$('opening-style').value=o.style;
 $('opening-width').value=o.width;$('opening-height').value=o.height;$('opening-offset').value=o.offset;$('opening-bottom').value=o.bottom;$('opening-wall').replaceChildren(...currentFacades().map(f=>new Option(f.label,f.id)));$('opening-wall').value=o.wall;$('opening-floor').replaceChildren(...Array.from({length:current.floors},(_,i)=>new Option('Storey '+(i+1),String(i))));$('opening-floor').value=String(o.floor);
 const window=o.kind==='window';$('opening-placement').open=window;$('apply-position').hidden=window;$('apply-opening').textContent=window?'Apply changes':'Apply size';$('opening-size-note').textContent=window?'Adjust dimensions and wall coordinates together, then apply.':'Size changes keep the door centered. Exact placement is optional.';
}
function refreshOpeningEditor(openings){
 const previous=$('opening-select').value;$('opening-select').replaceChildren(new Option('Select an opening…',''),...openings.map(o=>new Option(o.kind+' · '+o.wall+' · floor '+(o.floor+1)+' · '+o.id,o.id)));
 $('opening-select').value=openings.some(o=>o.id===previous)?previous:'';
 $('opening-select').disabled=!openings.length;fillOpeningFields(openings);
 for(const id of batchSelection)if(!openings.some(o=>o.id===id))batchSelection.delete(id);renderOpeningList(openings);updateSelectionHighlight();
}
function visibleOpenings(openings=handle?.openings??[]){
 const filter=$('opening-filter').value;return openings.filter(o=>filter==='all'||o.kind===filter);
}
function renderOpeningList(openings=handle?.openings??[]){
 $('opening-total').textContent='('+openings.length+')';
 const root=$('opening-list');root.replaceChildren(...visibleOpenings(openings).map(o=>{
  const row=document.createElement('div');row.className='opening-list-row';row.classList.toggle('active',o.id===$('opening-select').value);
  const check=document.createElement('input');check.type='checkbox';check.checked=batchSelection.has(o.id);check.setAttribute('aria-label','Select '+o.id+' for batch edit');
  check.addEventListener('change',()=>{if(check.checked)batchSelection.add(o.id);else batchSelection.delete(o.id);renderBatchControls();updateSelectionHighlight();});
  const select=document.createElement('button');select.type='button';select.className='opening-list-select';select.setAttribute('aria-pressed',String(o.id===$('opening-select').value));
  const title=document.createElement('span');title.className='opening-id';title.textContent=o.id;
  const subtitle=document.createElement('span');subtitle.className='opening-meta';subtitle.textContent=o.wall+' · storey '+(o.floor+1)+' · '+o.kind;
  const labels=document.createElement('span');labels.className='opening-labels';labels.append(title,subtitle);
  const size=document.createElement('span');size.className='opening-dimensions';size.textContent=o.width.toFixed(2)+' × '+o.height.toFixed(2)+' m';
  select.append(labels,size);select.addEventListener('click',()=>{$('opening-select').value=o.id;fillOpeningFields(openings);renderOpeningList(openings);updateSelectionHighlight();});
  row.append(check,select);return row;
 }));
 if(!root.childElementCount){const note=document.createElement('p');note.className='note';note.textContent='No openings match this filter.';root.append(note);}
 renderBatchControls();
}
function renderBatchControls(){
 const selected=(handle?.openings??[]).filter(o=>batchSelection.has(o.id));
 $('batch-selected-count').textContent=selected.length+' selected';const details=$('batch-editor');const previous=details.hidden;details.hidden=!selected.length;if(previous&&selected.length)details.open=true;
 const style=$('batch-style'),old=style.value;
 const kinds=new Set(selected.map(o=>o.kind));const options=kinds.size===1?(kinds.has('window')?windowStyles:doorStyles):[];
 style.replaceChildren(new Option('Unchanged',''),...options.map(s=>new Option(s.replaceAll('-',' '),s)));style.value=options.includes(old)?old:'';
 style.disabled=kinds.size!==1;$('apply-batch').disabled=!selected.length;
}
function optionalNumber(id,min,max){
 return $(id).value.trim()===''?undefined:readNumber(id,min,max);
}
function applyBatch(){
 clearTimeout(timer);timer=null;
 try{
  if(!current||!handle||!batchSelection.size)throw new Error('Select openings to edit.');
  const width=optionalNumber('batch-width',.2,70),height=optionalNumber('batch-height',.2,6),dx=optionalNumber('batch-offset',-70,70)??0,dy=optionalNumber('batch-bottom',-6,6)??0,style=$('batch-style').value;
  const next=applyOpeningBatch(current,handle.openings,batchSelection,{width,height,dx,dy,style});
  const oldBase=customBase,oldOpenings=customOpenings;customBase=next;customOpenings=next.openings;
  try{renderRecipe(next);$('opening-note').textContent='Custom layout. Batch edits preserve individual opening IDs.';for(const id of ['batch-width','batch-height','batch-offset','batch-bottom','batch-style'])$(id).value='';$('batch-error').textContent='';}catch(e){customBase=oldBase;customOpenings=oldOpenings;throw e;}
 }catch(e){$('batch-error').textContent=e.message;error.textContent=e.message;}
}
function updateSelectionHighlight(){
 if(!selectionMesh||!current||!handle)return;
 const active=$('tab-openings').getAttribute('aria-selected')==='true';
 const selected=handle.openings.filter(o=>batchSelection.size?batchSelection.has(o.id):o.id===$('opening-select').value);
 selectionMesh.visible=active&&selected.length>0;
 const pts=[],h=current.floorHeight??2.7,f=current.foundationHeight??.32;
 for(const o of selected){
  const y=f+o.floor*h+o.bottom,offset=o.offset,p=.145;
  const side=getBuildingFacade(current,o.wall),at=(x,yy)=>{const [wx,wz]=facadePoint(side,x,p);return new THREE.Vector3(wx,yy,wz);};
  const corner=[at(offset,y),at(offset+o.width,y),at(offset+o.width,y+o.height),at(offset,y+o.height)];
  for(let i=0;i<4;i++)pts.push(corner[i],corner[(i+1)%4]);
 }
 selectionMesh.geometry.dispose();selectionMesh.geometry=new THREE.BufferGeometry().setFromPoints(pts);selectionMesh.frustumCulled=false;
 const badge=$('selection-label');badge.hidden=!selectionMesh.visible;badge.textContent=selected.length===1?selected[0].id+' · '+selected[0].width.toFixed(2)+' × '+selected[0].height.toFixed(2)+' m':selected.length+' openings selected';dirty=true;
}
/** Select the closest generated opening component on a deliberate tap.
 * OrbitControls continues to own all gestures; we only observe pointer travel
 * and never prevent default or replace control events. */
function installOpeningPicking(canvas){
 const raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2(),active=new Set();let tap=null;
 canvas.addEventListener('pointerdown',e=>{
  active.add(e.pointerId);
  if(active.size!==1||!e.isPrimary||(e.pointerType!=='touch'&&e.button!==0)){tap=null;return;}
  tap={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
 });
 canvas.addEventListener('pointermove',e=>{if(tap?.id===e.pointerId&&Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>6)tap.moved=true;});
 canvas.addEventListener('pointercancel',e=>{active.delete(e.pointerId);if(tap?.id===e.pointerId)tap=null;});
 canvas.addEventListener('pointerup',e=>{
  active.delete(e.pointerId);const pick=tap;tap=null;
  if(!pick||pick.id!==e.pointerId||pick.moved||Math.hypot(e.clientX-pick.x,e.clientY-pick.y)>6||active.size||!handle)return;
  const rect=canvas.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)return;
  pointer.set((e.clientX-rect.left)/rect.width*2-1,-((e.clientY-rect.top)/rect.height)*2+1);
  camera.updateMatrixWorld();handle.group.updateMatrixWorld(true);
  raycaster.setFromCamera(pointer,camera);const hit=raycaster.intersectObject(handle.group,true)[0];
  const opening=hit?handle.resolveOpening(hit.object):undefined;if(!opening)return;
  batchSelection.clear();$('opening-select').value=opening.recipe.id;
  if($('tab-openings').getAttribute('aria-selected')!=='true')activateInspector($('tab-openings'));
  fillOpeningFields(handle.openings);$('opening-error').textContent='';renderOpeningList(handle.openings);updateSelectionHighlight();
  const scroll=document.querySelector('.inspector-scroll'),editorSection=document.querySelector('.individual-opening-section');
  scroll.scrollTop+=editorSection.getBoundingClientRect().top-scroll.getBoundingClientRect().top;
 });
 // A lost pointer outside the canvas must not strand stale multi-touch state.
 canvas.addEventListener('lostpointercapture',e=>{active.delete(e.pointerId);if(tap?.id===e.pointerId)tap=null;});
}
function applyOpening(explicitPosition=false){
 clearTimeout(timer);timer=null;
 try{
  if(!current||!handle)throw new Error('No building selected');
  const id=$('opening-select').value,opening=handle.openings.find(o=>o.id===id);if(!opening)throw new Error('Select an opening');
  const width=readNumber('opening-width',.2,70),height=readNumber('opening-height',.2,6);
  const wallWidth=getBuildingFacade(current,opening.wall).length,floorHeight=current.floorHeight??2.7,margin=current.footprint&&current.footprint.type!=='rectangle' ? .10 : 0;
  const offset=explicitPosition?readNumber('opening-offset',0,70):Math.max(margin,Math.min(wallWidth-width-margin,opening.offset+opening.width/2-width/2));
  const bottom=explicitPosition?readNumber('opening-bottom',0,6):Math.max(0,Math.min(opening.bottom,floorHeight-height));
  const updated={...opening,style:$('opening-style').value,width,height,offset,bottom,...(explicitPosition?{wall:$('opening-wall').value,floor:Number($('opening-floor').value)}:{})};
  const next={...current,openings:handle.openings.map(o=>o.id===id?updated:o)};
  if(current.windowCounts)next.windowCounts=Object.fromEntries(currentWalls().map(wall=>[wall,Array.from({length:current.floors},(_,floor)=>next.openings.filter(o=>o.kind==='window'&&o.wall===wall&&o.floor===floor).length)]));
  if(!isBuildingRecipe(next))throw new Error('Opening does not fit its wall/storey or overlaps another opening. Adjust its size or offset.');
  const oldBase=customBase,oldOpenings=customOpenings,oldCounts=configuredCounts;customBase=next;customOpenings=next.openings;configuredCounts=next.windowCounts??null;
  try{renderRecipe(next);$('opening-note').textContent='Custom layout. Opening sizes are retained when resizing.';$('opening-error').textContent='';}catch(e){customBase=oldBase;customOpenings=oldOpenings;configuredCounts=oldCounts;throw e;}
 }catch(e){error.textContent=e.message;$('opening-error').textContent=e.message;}
}
function updateRoofDirection(desiredRotation){
 const select=$('roof-rotation'),type=$('roof-type').value,prior=desiredRotation===undefined?(select.value||'0'):String(desiredRotation);
 const labels=type==='shed'?['0° — high at back','90° — high on left','180° — high at front','270° — high on right']:['0° — ridge along width','90° — ridge along depth','180° — ridge along width','270° — ridge along depth'];
 const footprint=$('footprint-type').value,shaped=footprint!=='rectangle',natural=footprint==='wing'?90:0;
 const options=labels.map((label,i)=>new Option(label,String(i*90))).filter(o=>type!=='gable'||!shaped||Number(o.value)%180===natural);
 select.replaceChildren(...options);select.value=options.some(o=>o.value===prior)?prior:options[0].value;select.disabled=type==='flat';
 $('roof-shape-note').textContent=type==='gable'&&shaped?'Connected gables follow the primary outline axis, with perpendicular wing ridges and joined valleys.':type==='shed'&&shaped?'One continuous sloped roof follows the selected direction.':'';
}
function recipeFromControls(replaceGarage=false){
 const condition=readNumber('condition',0,100)/100,seed=readNumber('seed',0,2147483647,true);
 const material={...customBase?.materials};
 for(const c of categories){
   const overrides={baseColor:$(c+'-color').value,condition,seed};
   const id=customBase?.surfaces?.[surfaceIds[c]]??(c==='glass'?customBase?.openings?.find(o=>o.glassMaterial)?.glassMaterial:undefined)??(c==='door'?customBase?.openings?.find(o=>o.kind==='door'&&o.leafMaterial)?.leafMaterial:undefined)??c;
   material[id]=imported[c]?{...imported[c],baseColor:overrides.baseColor}:getMaterialPreset(selected[c],overrides);
 }
 const type=$('type').value,roofType=$('roof-type').value;
 const originalGutter=customBase?.surfaces?.gutters;
 const used=new Set([...Object.entries(customBase?.surfaces??{}).filter(([key])=>key!=='gutters'&&key!=='facades').map(([,value])=>value),...Object.values(customBase?.surfaces?.facades??{}),...(customBase?.openings??[]).flatMap(o=>[o.frameMaterial,o.trimMaterial,o.glassMaterial,o.leafMaterial]),'wall','roof','window','door','glass','foundation']);
 let gutterId=originalGutter??'gutters';
 if(used.has(gutterId)||(!originalGutter&&Object.hasOwn(material,gutterId))){let i=1;do{gutterId='gutters-'+i++;}while(used.has(gutterId)||Object.hasOwn(material,gutterId));}
 const sourceGutter=originalGutter?customBase?.materials?.[originalGutter]:undefined;
 material[gutterId]={...(sourceGutter??getMaterialPreset('window-charcoal-aluminum')),baseColor:$('gutter-color').value,condition,seed};
 const footprint=readFootprint();
 const base={...customBase,schemaVersion:1,type,seed,width:readNumber('width',1,70),depth:readNumber('depth',1,70),floors:readNumber('floors',1,8,true),floorHeight:readNumber('floor-height',1.9,6),foundationHeight:readNumber('foundation-height',0,2),entranceAccess:$('entrance-access').value,condition,roof:{type:roofType,pitchDegrees:roofType==='flat'?0:readNumber('pitch',1,70),rotationDegrees:roofType==='flat'?0:Number($('roof-rotation').value)},materials:material,surfaces:{walls:'wall',roof:'roof',foundation:'foundation',trim:'window',...customBase?.surfaces,gutters:gutterId}};
 if(footprint)base.footprint=footprint;else delete base.footprint;
 if(base.surfaces.facades&&(customBase?.footprint?.type??'rectangle')!==(footprint?.type??'rectangle')){const valid=new Set(listBuildingFacades(base).map(f=>f.id));base.surfaces.facades=Object.fromEntries(Object.entries(base.surfaces.facades).filter(([id])=>valid.has(id)));}
 if(garageTarget(base))base.garageDoors=readGarage();else delete base.garageDoors;
 if(configuredCounts)base.windowCounts=Object.fromEntries(Object.entries(configuredCounts).map(([wall,counts])=>[wall,counts.slice(0,base.floors)]));
 if(type==='carport'&&customOpenings===null&&!Object.values(base.windowCounts??{}).some(counts=>counts.some(n=>n>0))){delete base.openings;return base;}
 const target=garageTarget(base);
 const sourceOpenings=replaceGarage&&customOpenings?customOpenings.filter(o=>!(o.kind==='door'&&o.wall===target&&o.floor===0)):customOpenings;
 const original=sourceOpenings?resizeOpeningLayout({...customBase,openings:sourceOpenings},base):defaultBuildingOpenings(base);
 base.openings=original.map(o=>{
  if(customOpenings&&customOpenings.some(prior=>prior.id===o.id))return o;
  return {...o,style:o.kind==='window'?$('window-style').value:o.wall===target?o.style:$('door-style').value,frameMaterial:base.surfaces.trim??'window',trimMaterial:base.surfaces.trim??'window',glassMaterial:'glass',...(o.kind==='door'?{leafMaterial:'door'}:{})};
 });
 return base;
}
function fit(){
 if(!handle)return;
 const box=new THREE.Box3().setFromObject(handle.group),center=box.getCenter(new THREE.Vector3()),s=box.getSize(new THREE.Vector3()),radius=Math.max(s.x,s.y,s.z);
 const view=$('view-angle').value,directions={perspective:[1,.75,1.3],front:[0,.035,1],back:[0,.035,-1],left:[-1,.035,0],right:[1,.035,0],top:[0,1,.001]};
 const direction=new THREE.Vector3(...directions[view]).normalize(),right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),direction).normalize(),up=new THREE.Vector3().crossVectors(direction,right).normalize();
 const tangent=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));let distance=0;
 for(const x of [-s.x/2,s.x/2])for(const y of [-s.y/2,s.y/2])for(const z of [-s.z/2,s.z/2]){
  const corner=new THREE.Vector3(x,y,z),required=corner.dot(direction)+1.2*Math.max(Math.abs(corner.dot(up))/tangent,Math.abs(corner.dot(right))/(tangent*Math.max(.1,camera.aspect)));distance=Math.max(distance,required);
 }
 const previousDamping=controls.enableDamping;controls.enableDamping=false;controls.update();
 controls.target.copy(center);camera.position.copy(center).addScaledVector(direction,Math.max(radius*.5,distance));camera.near=.04;camera.far=Math.max(150,radius*8);camera.updateProjectionMatrix();controls.maxDistance=radius*6;controls.update();controls.enableDamping=previousDamping;viewport.dataset.view=view;dirty=true;
}
function renderRecipe(recipe,updateEditor=true){
 if(!isBuildingRecipe(recipe))throw new Error('Invalid building recipe or overlapping/out-of-bounds openings. See blueprint documentation.');
 const start=performance.now(),next=createBuilding(recipe,{resolution:Number($('quality').value),anisotropy:Math.max(1,Math.min(8,renderer.capabilities.getMaxAnisotropy())),materialCache:cache});
 const old=handle;const oldRecipe=current;scene.add(next.group);handle=next;current=recipe;dirty=true;renderer.shadowMap.needsUpdate=true;
 if(oldRecipe&&(Math.max(recipe.width/oldRecipe.width,oldRecipe.width/recipe.width,recipe.depth/oldRecipe.depth,oldRecipe.depth/recipe.depth,recipe.floors/oldRecipe.floors,oldRecipe.floors/recipe.floors)>1.75))fitNext=true;if(old){scene.remove(old.group);old.dispose();}
 if(fitNext){fit();fitNext=false;}
 if(updateEditor)editor.value=JSON.stringify(recipe,null,2);refreshOpeningEditor(next.openings);refreshCounts(recipe,next.openings);
 status.textContent=recipe.width+' × '+recipe.depth+' m · '+recipe.floors+' storey'+(recipe.floors===1?'':'s')+' · '+next.openings.length+' openings · '+Math.round(performance.now()-start)+' ms setup';
 status.dataset.footprint=recipe.footprint?.type??'rectangle';status.dataset.floors=String(recipe.floors);status.dataset.roof=recipe.roof.type;status.dataset.rotation=String(recipe.roof.rotationDegrees??0);status.dataset.width=String(recipe.width);status.dataset.foundation=String(recipe.foundationHeight??.32);status.dataset.entranceAccess=recipe.entranceAccess??'auto';status.dataset.wall=recipe.materials?.[recipe.surfaces?.walls]?.pattern??'wood-batten';
 $('condition-label').value=Math.round((recipe.condition??1)*100)+'% · '+((recipe.condition??1)>.8?'new':(recipe.condition??1)>.4?'weathered':'worn');
 error.textContent='';
 try{sessionStorage.setItem('ytra-building-session',JSON.stringify({recipe,automatic:customOpenings===null,custom:customBase!==null,windowStyle:$('window-style').value,doorStyle:$('door-style').value}));}catch{}
}
function flushControls(){clearTimeout(timer);timer=null;try{renderRecipe(recipeFromControls());$('garage-error').textContent='';return true;}catch(e){error.textContent=e.message;if($('type').value==='garage')$('garage-error').textContent=e.message;return false;}}
function queue(){clearTimeout(timer);timer=null;timer=setTimeout(flushControls,110)}
function syncGutterColor(color='#efede7'){
 $('gutter-color').value=color;const hex=$('gutter-color').value;
 $('gutter-preset').value=[...$('gutter-preset').options].some(o=>o.value===hex)?hex:'custom';
}
function syncControls(r){
 syncGutterColor(r.materials?.[r.surfaces?.gutters]?.baseColor);
 $('type').value=r.type;syncFootprintControls(r);syncGarageControls(r);$('width').value=r.width;$('depth').value=r.depth;$('floors').value=String(r.floors);if(!$('floors').value){$('floors').append(new Option(String(r.floors),String(r.floors)));$('floors').value=String(r.floors);}
 $('floor-height').value=r.floorHeight??2.7;$('foundation-height').value=r.foundationHeight??.32;$('entrance-access').value=r.entranceAccess??'auto';$('roof-type').value=r.roof.type;$('pitch').value=r.roof.pitchDegrees||32;$('pitch').disabled=r.roof.type==='flat';updateRoofDirection(r.roof.rotationDegrees??0);$('condition').value=Math.round((r.condition??1)*100);$('seed').value=r.seed;
 for(const c of categories){
   let id=surfaceIds[c]?r.surfaces?.[surfaceIds[c]]:c==='glass'?r.openings?.find(o=>o.glassMaterial)?.glassMaterial:r.openings?.find(o=>o.kind==='door'&&o.leafMaterial)?.leafMaterial;
   const m=r.materials?.[id];if(!m)continue;const match=listMaterialPresets(c).find(p=>p.recipe.pattern===m.pattern);if(match){selected[c]=match.id;$(c+'-preset').value=match.id;}$(c+'-color').value=m.baseColor;imported[c]=m;palettes[c].setPreset(selected[c]);
 }
 customBase=r;customOpenings=r.openings??null;configuredCounts=r.windowCounts??null;$('opening-note').textContent=customOpenings?'Custom JSON layout. Openings retain their relative placement when resizing.':'Automatic layout.';
}
function applyJSON(){
 clearTimeout(timer);timer=null;
 let r;try{r=JSON.parse(editor.value);}catch{error.textContent='Invalid JSON. Check punctuation and try again.';return;}
 try{renderRecipe(r);syncControls(r);try{sessionStorage.setItem('ytra-building-session',JSON.stringify({recipe:r,automatic:customOpenings===null,custom:customBase!==null,windowStyle:$('window-style').value,doorStyle:$('door-style').value}));}catch{}}catch(e){error.textContent=e.message;}
}
function download(name,data,type){const url=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
function reset(){
 batchSelection.clear();syncGutterColor();activateInspector($('tab-building'));$('view-angle').value='perspective';customOpenings=null;customBase=null;configuredCounts=null;$('type').value='house';syncFootprintControls({});syncGarageControls({type:'house'});$('width').value=10;$('depth').value=8;$('floors').value='1';$('floor-height').value=2.7;$('foundation-height').value=.32;$('entrance-access').value='auto';$('roof-type').value='gable';$('pitch').value=32;$('pitch').disabled=false;updateRoofDirection(0);$('condition').value=95;$('seed').value=42;$('window-style').value='double-casement';$('door-style').value='single';
 for(let i=0;i<categories.length;i++){const c=categories[i];delete imported[c];selected[c]=defaults[i];$(c+'-preset').value=defaults[i];$(c+'-color').value=getMaterialPreset(defaults[i]).baseColor;palettes[c].setPreset(selected[c]);}
 $('opening-note').textContent='Automatic layout. Use JSON for exact positions and sizes.';fitNext=true;queue();
}
try{
 renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.type=THREE.PCFSoftShadowMap;viewport.prepend(renderer.domElement);
 scene=new THREE.Scene();scene.background=new THREE.Color(0xd0dedb);scene.fog=new THREE.Fog(0xd0dedb,65,125);camera=new THREE.PerspectiveCamera(42,1,.04,180);controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.addEventListener('change',()=>{dirty=true});controls.maxPolarAngle=Math.PI*.49;controls.minDistance=2;installOpeningPicking(renderer.domElement);
 scene.add(new THREE.HemisphereLight(0xebf6ff,0x899083,2.4));const sun=new THREE.DirectionalLight(0xffe6c8,3.0);sun.position.set(-16,25,18);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-25,right:25,top:25,bottom:-25,near:1,far:90});sun.shadow.normalBias=.04;scene.add(sun);
 const ground=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({color:0x9ba991,roughness:.98}));ground.rotation.x=-Math.PI/2;ground.position.y=-.018;ground.receiveShadow=true;scene.add(ground);
 const grid=new THREE.GridHelper(120,120,0x879681,0x879681);grid.material.opacity=.13;grid.material.transparent=true;grid.position.y=-.009;scene.add(grid);selectionMesh=new THREE.LineSegments(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0xA0CAFF,depthTest:true}));selectionMesh.visible=false;scene.add(selectionMesh);
 const resize=()=>{const {width,height}=viewport.getBoundingClientRect();renderer.setSize(width,height,false);camera.aspect=width/Math.max(1,height);camera.updateProjectionMatrix();dirty=true};new ResizeObserver(resize).observe(viewport);resize();
 for(const id of ['notch-width','notch-depth','wing-width','wing-depth','wing-offset','width','depth','floors','floor-height','foundation-height','entrance-access','quality','pitch','roof-rotation','window-style','door-style'])$(id).addEventListener('input',queue);
 $('gutter-preset').addEventListener('change',()=>{if($('gutter-preset').value!=='custom'){syncGutterColor($('gutter-preset').value);queue()}});
 $('gutter-color').addEventListener('input',()=>{syncGutterColor($('gutter-color').value);queue()});
 for(const id of ['condition','seed'])$(id).addEventListener('input',()=>{for(const c of categories)if(imported[c])imported[c]={...imported[c],...(id==='condition'?{condition:Number($('condition').value)/100}:{seed:Number($('seed').value)})};queue()});
 $('footprint-type').addEventListener('change',changeFootprint);
 $('type').addEventListener('change',()=>{batchSelection.clear();customOpenings=null;customBase=null;configuredCounts=null;if($('type').value==='carport')$('footprint-type').value='rectangle';showFootprintControls($('footprint-type').value);syncGarageControls({type:$('type').value,footprint:{type:$('footprint-type').value}});updateRoofDirection();$('door-style').value=$('type').value==='garage'?'garage-sectional':'single';fitNext=true;queue()});$('roof-type').addEventListener('change',()=>{$('pitch').disabled=$('roof-type').value==='flat';updateRoofDirection();queue()});
 $('auto-openings').addEventListener('click',()=>{customOpenings=null;customBase=null;$('opening-note').textContent='Automatic layout.';queue()});$('window-count-floor').addEventListener('change',changeCountMode);$('apply-counts').addEventListener('click',applyCounts);$('opening-select').addEventListener('change',()=>{fillOpeningFields(handle?.openings??[]);$('opening-error').textContent='';renderOpeningList();updateSelectionHighlight()});$('apply-opening').addEventListener('click',()=>applyOpening(handle?.openings.find(o=>o.id===$('opening-select').value)?.kind==='window'));$('apply-position').addEventListener('click',()=>applyOpening(true));
 for(const id of ['opening-width','opening-height','opening-style'])$(id).addEventListener('change',()=>{if(handle?.openings.find(o=>o.id===$('opening-select').value)?.kind==='door')applyOpening(false)});
 $('garage-size').addEventListener('change',()=>{const size=garageSizes[$('garage-size').value];if(size){$('garage-width').value=size[0];$('garage-height').value=size[1];applyGarage()}});
 for(const id of ['garage-width','garage-height'])$(id).addEventListener('change',()=>{$('garage-size').value=Object.keys(garageSizes).find(key=>garageSizes[key][0]===Number($('garage-width').value)&&garageSizes[key][1]===Number($('garage-height').value))??'custom';applyGarage()});
 for(const id of ['garage-count','garage-style'])$(id).addEventListener('change',applyGarage);$('fit').addEventListener('click',fit);$('view-angle').addEventListener('change',fit);$('reset').addEventListener('click',reset);$('mobile-reset').addEventListener('click',reset);$('apply-json').addEventListener('click',applyJSON);
 $('opening-filter').addEventListener('change',()=>renderOpeningList());$('select-openings').addEventListener('click',()=>{for(const o of visibleOpenings())batchSelection.add(o.id);renderOpeningList();updateSelectionHighlight()});$('clear-openings').addEventListener('click',()=>{batchSelection.clear();renderOpeningList();updateSelectionHighlight()});$('apply-batch').addEventListener('click',applyBatch);
 $('toolbar-export').addEventListener('click',()=>{if(timer&&!flushControls())return;if(current&&!error.textContent)download('ytra-building.json',JSON.stringify(current,null,2),'application/json')});
 const updateValidation=()=>{const badge=$('validation-status');badge.classList.toggle('invalid',!!error.textContent);badge.textContent=error.textContent?'Validation error':handle?'Valid · '+handle.openings.length+' openings':'Starting…';};new MutationObserver(updateValidation).observe(error,{childList:true,characterData:true,subtree:true});new MutationObserver(updateValidation).observe(status,{childList:true,characterData:true,subtree:true});
 $('copy-json').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(editor.value);$('copy-json').textContent='Copied';setTimeout(()=>$('copy-json').textContent='Copy JSON',1200)}catch{editor.select();error.textContent='Select and copy the JSON manually.'}});
 $('download-json').addEventListener('click',()=>download('ytra-building.json',editor.value,'application/json'));
 let initialRecipe=null;
 try{
  const saved=JSON.parse(sessionStorage.getItem('ytra-building-session')??'null');if(saved&&isBuildingRecipe(saved.recipe)){initialRecipe=saved.recipe;syncControls(initialRecipe);if(saved.automatic)customOpenings=null;if(!saved.custom)customBase=null;$('window-style').value=saved.windowStyle??'double-casement';$('door-style').value=saved.doorStyle??'single';}
  const item=JSON.parse(sessionStorage.getItem('ytra-material-transfer')??'null');if(item&&categories.includes(item.category)&&isMaterialRecipe(item.recipe)){
    sessionStorage.removeItem('ytra-material-transfer');const c=item.category;const match=listMaterialPresets(c).find(p=>p.id===item.id);if(match){selected[c]=match.id;$(c+'-preset').value=match.id;}$(c+'-color').value=item.recipe.baseColor;imported[c]=item.recipe;palettes[c].setPreset(selected[c]);
    if(initialRecipe){
      const id=(surfaceIds[c]?initialRecipe.surfaces?.[surfaceIds[c]]:undefined)??(c==='glass'?initialRecipe.openings?.find(o=>o.glassMaterial)?.glassMaterial:undefined)??(c==='door'?initialRecipe.openings?.find(o=>o.kind==='door'&&o.leafMaterial)?.leafMaterial:undefined)??c;
      initialRecipe={...initialRecipe,materials:{...initialRecipe.materials,[id]:item.recipe},surfaces:{...initialRecipe.surfaces,...(surfaceIds[c]?{[surfaceIds[c]]:id}:{})}};
      if(c==='door'||c==='glass')initialRecipe.openings=initialRecipe.openings?.map(o=>({...o,...(c==='door'&&o.kind==='door'?{leafMaterial:id}:c==='glass'&&o.kind==='window'?{glassMaterial:id}:{})}));
      if(customBase){customBase=initialRecipe;if(customOpenings!==null)customOpenings=initialRecipe.openings??null;}
    }else{$('condition').value=Math.round((item.recipe.condition??1)*100);$('seed').value=item.recipe.seed??42;}
    $('import-note').textContent='Applied generated '+c+' material.';$('import-note').classList.add('show');
  }
 }catch{}
 updateRoofDirection();renderRecipe(initialRecipe??recipeFromControls());renderer.setAnimationLoop(()=>{const moved=controls.update();if(dirty||moved){renderer.render(scene,camera);dirty=false}});
 window.addEventListener('pagehide',()=>{clearTimeout(timer);timer=null;renderer.setAnimationLoop(null);controls.dispose();handle?.dispose();selectionMesh?.geometry.dispose();selectionMesh?.material.dispose();ground.geometry.dispose();ground.material.dispose();grid.geometry.dispose();grid.material.dispose();renderer.dispose()},{once:true});
}catch(e){status.textContent='Unable to start 3D preview: '+e.message;console.error(e);}
