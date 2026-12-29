import { listMaterialColors } from '../dist/index.js';

/** Shared palette for both playgrounds. The native custom picker remains canonical. */
export function createColorPalette(root,colorInput,presetId){
 const swatches=document.createElement('div');swatches.className='palette-swatches';
 const caption=document.createElement('span');caption.className='palette-caption';caption.setAttribute('aria-live','polite');
 root.classList.add('color-palette');root.append(swatches,caption);
 let options=[];
 function sync(){
  const hex=colorInput.value.toLowerCase(),selected=options.find(c=>c.hex.toLowerCase()===hex);
  for(const button of swatches.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.color===hex));
  caption.textContent=selected?selected.label+' · '+hex.toUpperCase():'Custom · '+hex.toUpperCase();
 }
 function setPreset(id){
  options=listMaterialColors(id);
  swatches.replaceChildren(...options.map(option=>{
   const button=document.createElement('button');button.type='button';button.className='color-swatch';
   button.dataset.color=option.hex.toLowerCase();button.style.setProperty('--swatch',option.hex);
   button.setAttribute('aria-label',option.label);button.title=option.label+' ('+option.hex+')';
   button.addEventListener('click',()=>{colorInput.value=option.hex; colorInput.dispatchEvent(new Event('input',{bubbles:true}));});
   return button;
  }));sync();
 }
 colorInput.addEventListener('input',sync);setPreset(presetId);
 return {sync,setPreset};
}
