import { isMaterialRecipe } from './recipe.js';
import type { MaterialRecipe } from './recipe.js';
export type MaterialCategory = 'wall'|'roof'|'window'|'door'|'glass'|'foundation';
export interface MaterialPreset { readonly id:string; readonly label:string; readonly category:MaterialCategory; readonly recipe: MaterialRecipe }
const p=(id:string,label:string,category:MaterialCategory,pattern:MaterialRecipe['pattern'],baseColor:string,tileSize:[number,number],options:Partial<MaterialRecipe>={}):MaterialPreset=>({id,label,category,recipe:{pattern,baseColor,tileSize,...options}});
const presets:readonly MaterialPreset[]=[
 p('wall-falu-batten','Board-and-batten timber','wall','wood-batten','#923C32',[1.05,1],{repeats:[7,1],reliefMeters:.010}),
 p('wall-painted-vertical','Vertical tongue-and-groove timber','wall','painted-wood','#C8A56B',[1.02,1],{repeats:[8,1],reliefMeters:.0025}),
 p('wall-horizontal-lap','Horizontal lap siding','wall','wood-lap','#E3D8C1',[1,1.05],{repeats:[1,7],reliefMeters:.006}),
 p('wall-red-brick','Running-bond brick','wall','brick','#A75B43',[1.04,.576],{repeats:[4,8],reliefMeters:.006}),
 p('wall-mineral-plaster','Fine mineral render','wall','plaster','#DDD8CC',[.9,.9],{reliefMeters:.0013}),
 p('roof-double-pan','Double-pan concrete tile','roof','roof-tile','#954132',[1.2,1.32],{repeats:[4,4],reliefMeters:.038,roughness:.67}),
 p('roof-single-pan','Single-pan clay tile','roof','roof-single-pan','#AC563D',[1.08,1.32],{repeats:[4,4],reliefMeters:.052,roughness:.65}),
 p('roof-flat-interlock','Flat interlocking concrete tile','roof','roof-flat','#514B49',[1.2,1.32],{repeats:[4,4],reliefMeters:.014}),
 p('roof-standing-seam','Standing-seam steel','roof','roof-standing-seam','#41484B',[1.2,1],{repeats:[2,1],reliefMeters:.025,metalness:0,roughness:.36}),
 p('roof-slate','Staggered natural slate','roof','roof-slate','#697075',[1.0,1.2],{repeats:[4,6],reliefMeters:.008}),
 p('window-white-wood','Painted timber frame','window','painted-trim','#EFEDE7',[.45,.6],{roughness:.39}),
 p('window-natural-oak','Natural oak frame','window','wood-grain','#AD8150',[.32,.8],{roughness:.44}),
 p('window-charcoal-aluminum','Powder-coated aluminum frame','window','powder-coat','#363A3C',[.35,.35],{roughness:.34,metalness:0}),
 p('window-anodized-aluminum','Anodized aluminum frame','window','anodized-metal','#A6A9A9',[.25,.5],{roughness:.31,metalness:1}),
 p('window-white-upvc','uPVC frame','window','plastic','#E5E7E4',[.35,.35],{roughness:.42,metalness:0}),
 p('door-painted-green','Painted timber door','door','painted-trim','#385444',[.9,1.8],{roughness:.43}),
 p('door-oiled-oak','Oiled oak door','door','wood-grain','#956737',[.75,1.8],{roughness:.39}),
 p('door-vertical-timber','Grooved timber door','door','painted-wood','#654433',[.9,1.8],{repeats:[7,1],reliefMeters:.005}),
 p('door-powder-coated','Powder-coated steel door','door','powder-coat','#4D5659',[.8,1.6],{roughness:.34,metalness:0}),
 p('door-composite','Textured composite door','door','plastic','#7B7770',[.6,.6],{roughness:.58,reliefMeters:.00016}),
 p('glass-neutral','Neutral reflective glazing','glass','glass','#465861',[.6,.6],{roughness:.05}),
 p('glass-blue','Blue-tinted glazing','glass','glass','#293E53',[.6,.6],{roughness:.10}),
 p('glass-bronze','Bronze-tinted glazing','glass','glass','#46372B',[.6,.6],{roughness:.11}),
 p('glass-green','Green-tinted glazing','glass','glass','#2D433D',[.6,.6],{roughness:.095}),
 p('glass-frosted','Frosted privacy glazing','glass','glass','#B9C1BF',[.6,.6],{roughness:.55}),
 p('foundation-cast','Cast concrete','foundation','concrete','#A2A29C',[1,1],{reliefMeters:.0008}),
 p('foundation-granite','Rough granite','foundation','rough-stone','#787C7C',[1.05,.72],{repeats:[3,4],reliefMeters:.024}),
 p('foundation-lime','Lime render','foundation','plaster','#88887E',[.75,.75],{reliefMeters:.0016}),
 p('foundation-dark-brick','Brick masonry','foundation','brick','#67504A',[1.04,.576],{repeats:[4,8],reliefMeters:.007}),
 p('foundation-concrete-block','Concrete blockwork','foundation','rough-stone','#989994',[1.2,.8],{repeats:[3,4],reliefMeters:.008,roughness:.9})
];
function copy(recipe:MaterialRecipe):MaterialRecipe {return {...recipe,tileSize:[...recipe.tileSize],...(recipe.repeats?{repeats:[...recipe.repeats] as [number,number]}:{})};}
/** Curated, generic original material recipes; no downloaded scans or stock textures. */
export function listMaterialPresets(category?:MaterialCategory):MaterialPreset[] {return presets.filter(item=>category===undefined||item.category===category).map(item=>({...item,recipe:copy(item.recipe)}));}
export function getMaterialPreset(id:string,overrides:Partial<Omit<MaterialRecipe,'pattern'>>={}):MaterialRecipe {
 const preset=presets.find(item=>item.id===id);if(!preset)throw new RangeError(`Unknown material preset: ${id}`);
 const recipe={...copy(preset.recipe),...overrides,pattern:preset.recipe.pattern};if(!isMaterialRecipe(recipe))throw new RangeError('Invalid preset overrides');return copy(recipe);
}

export interface MaterialColor { readonly label:string; readonly hex:string }
const colors=(...pairs:readonly [string,string][]):MaterialColor[]=>pairs.map(([label,hex])=>({label,hex}));
const timberPaint=colors(['Falun red','#923C32'],['Golden ochre','#C8A56B'],['Warm ivory','#E3D8C1'],['Chalk white','#F3F0E7'],['Sage green','#879583'],['Muted blue','#71818B'],['Graphite','#3D4545'],['Earth brown','#795E4B']);
const brickColors=colors(['Deep brick red','#874837'],['Terracotta brick','#BB7257'],['Buff brick','#C7A47D'],['Sand brick','#D9C2A3'],['Brown brick','#775749'],['Dark masonry','#655755'],['Grey brick','#8A8780']);
const plasterColors=colors(['Warm white','#EEE9DD'],['Limestone','#D6CDB8'],['Sand beige','#C2B49C'],['Light grey','#B7BAB4'],['Soft yellow','#D7C48F'],['Muted rose','#C4A39A'],['Slate grey','#757B76']);
const concreteTile=colors(['Brick red','#954132'],['Rust red','#A95943'],['Brown','#745044'],['Graphite','#514B49'],['Dark charcoal','#373A39'],['Weathered grey','#757573']);
const clayTile=colors(['Natural terracotta','#AC563D'],['Deep clay red','#874234'],['Orange clay','#BF7954'],['Antique brown','#8A5E49'],['Dark engobe','#5D4840'],['Sand clay','#C4A27B']);
const sheetMetal=colors(['Charcoal','#41484B'],['Black','#252B2C'],['Zinc grey','#969C9D'],['Dark green','#405A4E'],['Oxide red','#854E43'],['Slate blue','#657780'],['Warm silver','#BCBDB8']);
const slate=colors(['Slate grey','#697075'],['Blue grey','#566575'],['Graphite','#3F454D'],['Green slate','#626E64'],['Purple grey','#777079'],['Light slate','#959B9D']);
const framePaint=colors(['White timber','#EFEDE7'],['Warm white','#F3F0E7'],['Light grey','#C8C9C4'],['Sage green','#7B8C78'],['Dark green','#385444'],['Deep charcoal','#363A3C'],['Dark brown','#655246']);
const oak=colors(['Natural oak','#AD8150'],['Pale oak','#CAAC79'],['Honey oak','#B8894E'],['Smoked oak','#8C694A'],['Walnut brown','#795739'],['Dark oiled timber','#654633']);
const anodized=colors(['Satin aluminum','#A6A9A9'],['Bright aluminum','#C6C9C8'],['Titanium grey','#7D8589'],['Champagne','#B0A18D'],['Bronze','#846F5D'],['Dark anodized','#505456']);
const doorPaint=colors(['Forest green','#385444'],['Nordic red','#923C32'],['Warm ochre','#C8A56B'],['Soft white','#EFEDE7'],['Slate blue','#516B7E'],['Graphite','#363A3C'],['Muted sage','#879583'],['Deep burgundy','#603938']);
const glassColors=colors(['Neutral smoke','#465861'],['Cool blue','#293E53'],['Bronze tint','#46372B'],['Forest tint','#2D433D'],['Silver grey','#6A777A'],['Soft frosted','#B9C1BF']);
const foundationColors=colors(['Natural concrete','#A2A29C'],['Pale grey','#C4C5BF'],['Weathered grey','#88887E'],['Granite grey','#787C7C'],['Dark stone','#575D60'],['Warm beige','#B5A68D'],['Stone brown','#8B8071']);
/** Generic recommended sRGB aesthetic swatches, not exact manufacturer or NCS/RAL matches.
 * The preset's original color is always first. Custom valid hex colors remain supported.
 */
export function listMaterialColors(presetId:string):MaterialColor[]{
 const preset=presets.find(p=>p.id===presetId);if(!preset)throw new RangeError('Unknown material preset: '+presetId);
 const pattern=preset.recipe.pattern;
 let palette:MaterialColor[];
 switch(preset.category){
  case 'wall':palette=pattern==='brick'?brickColors:pattern==='plaster'?plasterColors:timberPaint;break;
  case 'roof':palette=pattern==='roof-single-pan'?clayTile:pattern==='roof-standing-seam'?sheetMetal:pattern==='roof-slate'?slate:concreteTile;break;
  case 'window':palette=pattern==='wood-grain'?oak:pattern==='anodized-metal'?anodized:framePaint;break;
  case 'door':palette=pattern==='wood-grain'||pattern==='painted-wood'?oak:doorPaint;break;
  case 'glass':palette=glassColors;break;
  case 'foundation':palette=pattern==='brick'?brickColors:foundationColors;break;
 }
 const current=preset.recipe.baseColor.toLowerCase(), first=palette.find(c=>c.hex.toLowerCase()===current)??{label:'Default finish',hex:preset.recipe.baseColor};
 return [first,...palette.filter(c=>c.hex.toLowerCase()!==current)].map(c=>({...c,hex:c.hex.toUpperCase()}));
}
