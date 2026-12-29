import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createPbrMaterial, generateMaterialMaps, getMaterialPreset, listMaterialPresets } from '../dist/index.js';
import { createColorPalette } from './material-palette.js';
const byId=id=>document.getElementById(id);
const viewport=byId('viewport'), status=byId('status');
const tabs=[...document.querySelectorAll('.material-tabs [role=tab]')];function activate(tab,focus=false){for(const t of tabs){const on=t===tab;t.setAttribute('aria-selected',String(on));t.tabIndex=on?0:-1;byId(t.getAttribute('aria-controls')).hidden=!on;}if(focus)tab.focus();}
for(const [i,t] of tabs.entries()){t.addEventListener('click',()=>activate(t));t.addEventListener('keydown',e=>{const next=e.key==='ArrowRight'?(i+1)%tabs.length:e.key==='ArrowLeft'?(i+tabs.length-1)%tabs.length:e.key==='Home'?0:e.key==='End'?tabs.length-1:null;if(next!==null){e.preventDefault();activate(tabs[next],true)}});}
try {
 const renderer=new THREE.WebGLRenderer({antialias:true});
 renderer.setPixelRatio(Math.min(window.devicePixelRatio,2));renderer.outputColorSpace=THREE.SRGBColorSpace;
 renderer.setClearColor(0x101418);viewport.prepend(renderer.domElement);
 const scene=new THREE.Scene();const camera=new THREE.PerspectiveCamera(42,1,.05,30);camera.position.set(1.9,1.2,3.8);
 const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.target.set(0,0,0);controls.minDistance=1.1;controls.maxDistance=8;
 scene.add(new THREE.HemisphereLight(0xefefff,0x69716a,2.1));const sun=new THREE.DirectionalLight(0xffe6ca,3.0);sun.position.set(-4,5,5);scene.add(sun);
 let sample,handle,timer,generated,palette,previewShape,dirty=true;controls.addEventListener('change',()=>{dirty=true});
 const resize=()=>{const {width,height}=viewport.getBoundingClientRect();renderer.setSize(width,height,false);camera.aspect=width/Math.max(1,height);camera.updateProjectionMatrix();dirty=true;};new ResizeObserver(resize).observe(viewport);resize();
 function rebuild(){
  clearTimeout(timer);timer=null;
  const id=byId('preset').value,cond=Number(byId('condition').value)/100,resolution=Number(byId('quality').value),seed=Number(byId('seed').value);
  byId('condition-value').value=`${Math.round(cond*100)}%`;
  try{
   const start=performance.now(),roughness=byId('roughness').value,metalness=byId('metalness').value,tileSize=[Number(byId('tile-width').value),Number(byId('tile-height').value)];
   const recipe=getMaterialPreset(id,{baseColor:byId('color').value,condition:cond,seed,tileSize,...(roughness!==''?{roughness:Number(roughness)}:{}),...(metalness!==''&&!byId('metalness').disabled?{metalness:Number(metalness)}:{})});
   const maps=generateMaterialMaps(recipe,{resolution});
   const next=createPbrMaterial(maps,{anisotropy:Math.max(1,Math.min(16,renderer.capabilities.getMaxAnisotropy())),displacement:byId('displacement').checked});
   const shape=byId('preview-shape').value,w=shape==='sphere'?Math.PI*1.8:shape==='box'?1.5:2.2,h=shape==='sphere'?Math.PI*.9:shape==='box'?1.5:1.65;const geometry=shape==='sphere'?new THREE.SphereGeometry(.9,128,64):shape==='box'?new THREE.BoxGeometry(1.5,1.5,1.5,48,48,48):new THREE.PlaneGeometry(w,h,160,120);const uv=geometry.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*w,uv.getY(i)*h);uv.needsUpdate=true;
   if(sample){scene.remove(sample);sample.geometry.dispose();handle.dispose()}
   handle=next;sample=new THREE.Mesh(geometry,next.material);scene.add(sample);previewShape=shape;dirty=true;
   generated={recipe,maps,id,category:byId("category").value};byId("material-json").value=JSON.stringify(recipe,null,2);status.dataset.preset=id;status.dataset.condition=String(cond);
   status.textContent=`${maps.width} × ${maps.height} • ${Math.round(performance.now()-start)} ms CPU setup • ${recipe.pattern==='glass'?'opaque reflection':'tiled material'}`;
   byId('material-validation').classList.remove('invalid');byId('material-validation').textContent='Valid · 8 maps';drawMap();
  }catch(error){status.textContent=String(error);byId('material-validation').classList.add('invalid');byId('material-validation').textContent='Validation error';}
 }
 function choosePreset(){const defaults=getMaterialPreset(byId('preset').value);byId('color').value=defaults.baseColor;byId('roughness').value=defaults.roughness??'';byId('metalness').value=defaults.metalness??'';byId('metalness').disabled=defaults.pattern==='glass';byId('tile-width').value=defaults.tileSize[0];byId('tile-height').value=defaults.tileSize[1];if(palette)palette.setPreset(byId('preset').value);else palette=createColorPalette(byId('recommended-palette'),byId('color'),byId('preset').value);rebuild()}
 function chooseCategory(){const category=byId('category').value;byId('preset').replaceChildren(...listMaterialPresets(category).map(x=>new Option(x.label,x.id)));choosePreset()}
 byId('category').addEventListener('change',chooseCategory);byId('preset').addEventListener('change',choosePreset);
 for(const id of ['color','condition','quality','seed','displacement','roughness','metalness','tile-width','tile-height','preview-shape'])byId(id).addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(rebuild,80)});
 const flushPending=()=>{if(timer!==null&&timer!==undefined)rebuild()};
 byId('fit-material').addEventListener('click',()=>{camera.position.set(1.9,1.2,3.8);controls.target.set(0,0,0);controls.update();dirty=true;});
 byId('copy-material').addEventListener('click',async()=>{flushPending();try{await navigator.clipboard.writeText(byId('material-json').value);byId('copy-material').textContent='Copied';setTimeout(()=>byId('copy-material').textContent='Copy material JSON',1200)}catch{byId('material-json').select()}});
 byId('use-in-building').addEventListener('click',()=>{flushPending();if(!generated)return;sessionStorage.setItem('ytra-material-transfer',JSON.stringify({category:generated.category,id:generated.id,recipe:generated.recipe}));location.href='/playground'});
 function mapPixels(m,channel){const pixels=new Uint8ClampedArray(m.maps[channel]);for(let y=0;y<Math.floor(m.height/2);y++){let top=y*m.width*4,bottom=(m.height-1-y)*m.width*4;const row=pixels.slice(top,top+m.width*4);pixels.copyWithin(top,bottom,bottom+m.width*4);pixels.set(row,bottom);}return new ImageData(pixels,m.width,m.height);}
 function drawMap(){if(!generated)return;const m=generated.maps,c=byId('map-preview');c.width=m.width;c.height=m.height;c.getContext('2d').putImageData(mapPixels(m,byId('map-channel').value),0,0);}
 byId('map-channel').addEventListener('change',drawMap);
 function downloadMap(){flushPending();if(!generated)return;const channel=byId('map-channel').value,m=generated.maps,c=document.createElement('canvas');c.width=m.width;c.height=m.height;c.getContext('2d').putImageData(mapPixels(m,channel),0,0);c.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=generated.id+'-'+channel+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)},'image/png');}
 byId('download-texture').addEventListener('click',downloadMap);byId('toolbar-export-material').addEventListener('click',downloadMap);
 chooseCategory();renderer.setAnimationLoop(()=>{const moved=controls.update();if(dirty||moved){renderer.render(scene,camera);status.dataset.previewShape=previewShape;dirty=false}});
 window.addEventListener('pagehide',()=>{clearTimeout(timer);renderer.setAnimationLoop(null);controls.dispose();sample?.geometry.dispose();handle?.dispose();renderer.dispose()},{once:true});
}catch(error){status.textContent=`Unable to start WebGL: ${error.message}`;throw error}
