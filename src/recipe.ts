import { isFootprintRecipe, listBuildingFacades } from './footprint.js';
import type { FacadeId, FootprintRecipe } from './footprint.js';
export type BuildingType = 'house' | 'garage' | 'shed' | 'carport' | 'accessory-dwelling';
export type RoofType = 'gable' | 'flat' | 'shed';
export type RoofRotation = 0 | 90 | 180 | 270;
export type EntranceAccess = 'auto' | 'none' | 'straight' | 'wide' | 'ramp';
export type Wall = FacadeId;
export type WindowStyle = 'fixed' | 'casement' | 'double-casement' | 'triple-casement' | 'traditional-cross' | 'georgian' | 'picture' | 'sliding' | 'arched' | 'bay';
export type DoorStyle = 'single' | 'double' | 'french' | 'sliding' | 'garage-sectional' | 'garage-roller' | 'barn';
export type MaterialPattern = 'painted-wood' | 'wood-batten' | 'wood-lap' | 'wood-grain' | 'brick' | 'rough-stone' | 'roof-tile' | 'roof-single-pan' | 'roof-flat' | 'roof-standing-seam' | 'roof-slate' | 'plaster' | 'concrete' | 'metal' | 'painted-trim' | 'powder-coat' | 'anodized-metal' | 'plastic' | 'glass' | 'solid';

/** A tileable, deterministic procedural material. Hex colors are sRGB. */
export interface MaterialRecipe {
  readonly pattern: MaterialPattern;
  readonly baseColor: string;
  /** Physical dimensions of an entire repeating tile in metres, U then V. */
  readonly tileSize: readonly [number, number];
  /** Integer repetitions of the main pattern across the tile. Brick requires an even row count. */
  readonly repeats?: readonly [number, number];
  readonly roughness?: number;
  readonly metalness?: number;
  readonly reliefMeters?: number;
  /** 1: new; 0: extensively weathered. Does not represent structural condition. */
  readonly condition?: number;
  readonly seed?: number;
}
export interface SurfaceMaterials {
  readonly walls?: string;
  readonly roof?: string;
  readonly foundation?: string;
  readonly trim?: string;
  readonly gutters?: string;
  readonly facades?: Readonly<Partial<Record<Wall, string>>>;
}
interface OpeningBase {
  readonly id: string;
  readonly wall: Wall;
  /** Zero-based storey. */
  readonly floor: number;
  /** Horizontal distance from the left edge, facing the wall from outside (metres). */
  readonly offset: number;
  readonly bottom: number;
  readonly width: number;
  readonly height: number;
  readonly condition?: number;
  readonly frameColor?: string;
  readonly trimColor?: string;
  readonly glassColor?: string;
  readonly frameMaterial?: string;
  readonly trimMaterial?: string;
  readonly glassMaterial?: string;
}
export interface WindowRecipe extends OpeningBase {
  readonly kind: 'window';
  readonly style: WindowStyle;
}
export interface DoorRecipe extends OpeningBase {
  readonly kind: 'door';
  readonly style: DoorStyle;
  readonly leafColor?: string;
  readonly leafMaterial?: string;
}
export type OpeningRecipe = WindowRecipe | DoorRecipe;
export interface BuildingRecipeV1 {
  readonly schemaVersion: 1;
  readonly type: BuildingType;
  readonly seed: number;
  readonly width: number;
  readonly depth: number;
  /** Optional parametric outline; omitted means the legacy rectangular footprint. */
  readonly footprint?: FootprintRecipe;
  readonly floors: number;
  readonly floorHeight?: number;
  /** Height of exterior foundation above the ground in metres (0 = ground level). */
  readonly foundationHeight?: number;
  /** Automatic uses steps for ordinary doors and ramps for garage doors. */
  readonly entranceAccess?: EntranceAccess;
  /** Optional automatic garage port configuration, applied to the front ground storey. */
  readonly garageDoors?: { readonly count:number; readonly width:number; readonly height:number; readonly style?: 'garage-sectional'|'garage-roller'|'barn'|'double' };
  /** Default visual condition for referenced materials. Individual overrides take precedence. */
  readonly condition?: number;
  readonly roof: { readonly type: RoofType; readonly pitchDegrees: number; /** Cardinal rotation around vertical axis; 0 = ridge along width, shed high at back. */ readonly rotationDegrees?: RoofRotation };
  readonly materials?: Readonly<Record<string, MaterialRecipe>>;
  readonly surfaces?: SurfaceMaterials;
  /** Omit for a future automatic preset; [] explicitly requests no openings. */
  readonly openings?: readonly OpeningRecipe[];
  /** Optional exact automatic window counts per facade, indexed by zero-based storey. */
  readonly windowCounts?: Readonly<Partial<Record<Wall, readonly number[]>>>;
}

const patterns = ['painted-wood','wood-batten','wood-lap','wood-grain','brick','rough-stone','roof-tile','roof-single-pan','roof-flat','roof-standing-seam','roof-slate','plaster','concrete','metal','painted-trim','powder-coat','anodized-metal','plastic','glass','solid'] as const;
const windows = ['fixed', 'casement', 'double-casement', 'triple-casement', 'traditional-cross', 'georgian', 'picture', 'sliding', 'arched', 'bay'] as const;
const doors = ['single', 'double', 'french', 'sliding', 'garage-sectional', 'garage-roller', 'barn'] as const;
function isRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function oneOf<T extends string>(value: unknown, values: readonly T[]): value is T {
  return typeof value === 'string' && (values as readonly string[]).includes(value);
}
function finite(value: unknown): value is number { return typeof value === 'number' && Number.isFinite(value); }
function positive(value: unknown): value is number { return finite(value) && value > 0; }
function nonnegative(value: unknown): value is number { return finite(value) && value >= 0; }
function uint(value: unknown): value is number { return nonnegative(value) && Number.isSafeInteger(value); }
function unit(value: unknown): value is number { return nonnegative(value) && value <= 1; }
function hex(value: unknown): value is string { return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value); }
function id(value: unknown): value is string { return typeof value === 'string' && /^[a-z][a-z0-9_-]{0,63}$/i.test(value) && !['__proto__','constructor','prototype'].includes(value); }
function pair(value: unknown, predicate: (x: unknown) => boolean): value is [number, number] {
  return Array.isArray(value) && value.length === 2 && predicate(value[0]) && predicate(value[1]);
}
function knownKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every(key => keys.includes(key));
}

export function isMaterialRecipe(value: unknown): value is MaterialRecipe {
  if (!isRecord(value) || !knownKeys(value,['pattern','baseColor','tileSize','repeats','roughness','metalness','reliefMeters','condition','seed'])) return false;
  if (!oneOf(value.pattern, patterns) || !hex(value.baseColor) || !pair(value.tileSize, x => finite(x) && x >= .001 && x <= 100)) return false;
  if (value.repeats !== undefined && (!pair(value.repeats, x => uint(x) && x >= 1 && x <= 64) || ((value.pattern === 'brick' || value.pattern === 'roof-flat' || value.pattern === 'roof-slate' || value.pattern === 'rough-stone') && value.repeats[1] % 2 !== 0))) return false;
  for (const key of ['roughness','metalness','condition'] as const) if (value[key] !== undefined && !unit(value[key])) return false;
  if (value.reliefMeters !== undefined && (!nonnegative(value.reliefMeters) || value.reliefMeters > 1)) return false;
  return value.seed === undefined || uint(value.seed);
}

/** Checks recipe shape and facade-local opening placement, not legal/engineering compliance. */
export function isBuildingRecipe(value: unknown): value is BuildingRecipeV1 {
  if (!isRecord(value) || value.schemaVersion !== 1) return false;
  if (!oneOf(value.type,['house','garage','shed','carport','accessory-dwelling']) || !uint(value.seed) || !positive(value.width) || !positive(value.depth) || !uint(value.floors) || value.floors === 0 || !isRecord(value.roof)) return false;
  const {type,pitchDegrees,rotationDegrees} = value.roof;
  if(rotationDegrees!==undefined&&(typeof rotationDegrees!=='number'||![0,90,180,270].includes(rotationDegrees)))return false;
  if (type === 'flat' ? pitchDegrees !== 0 : !(oneOf(type,['gable','shed']) && positive(pitchDegrees) && pitchDegrees < 90)) return false;
  if(value.footprint!==undefined&&!isFootprintRecipe(value.footprint,value.width,value.depth))return false;
  const footprint=value.footprint as FootprintRecipe|undefined;
  if(footprint&&footprint.type!=='rectangle'){
    if(value.type==='carport')return false;
    if(type==='gable'){
      const alongDepth=(rotationDegrees??0)===90||(rotationDegrees??0)===270;
      if(alongDepth!==(footprint.type==='wing'))return false;
    }
  }
  const facades=listBuildingFacades({width:value.width,depth:value.depth,...(footprint?{footprint}:{})});
  const facadeById=new Map<string,(typeof facades)[number]>(facades.map(f=>[f.id,f]));
  if(value.garageDoors!==undefined&&(!isRecord(value.garageDoors)||!uint(value.garageDoors.count)||value.garageDoors.count>4||!positive(value.garageDoors.width)||value.garageDoors.width>12||!positive(value.garageDoors.height)||value.garageDoors.height>6||(value.garageDoors.style!==undefined&&!oneOf(value.garageDoors.style,['garage-sectional','garage-roller','barn','double']))))return false;
  if(value.foundationHeight!==undefined&&(!nonnegative(value.foundationHeight)||value.foundationHeight>2))return false;
  if(value.entranceAccess!==undefined&&!oneOf(value.entranceAccess,['auto','none','straight','wide','ramp']))return false;
  const floorHeight = value.floorHeight === undefined ? 2.7 : value.floorHeight;
  if (!positive(floorHeight) || !Number.isFinite(floorHeight * value.floors) || (value.condition !== undefined && !unit(value.condition))) return false;
  const materials = value.materials === undefined ? {} : value.materials;
  if (!isRecord(materials) || !Object.entries(materials).every(([key,recipe]) => id(key) && isMaterialRecipe(recipe))) return false;
  const materialRef = (ref:unknown): boolean => id(ref) && Object.hasOwn(materials,ref);
  if (value.surfaces !== undefined) {
    if (!isRecord(value.surfaces) || !knownKeys(value.surfaces,['walls','roof','foundation','trim','gutters','facades'])) return false;
    for (const key of ['walls','roof','foundation','trim','gutters'] as const) if (value.surfaces[key] !== undefined && !materialRef(value.surfaces[key])) return false;
    if (value.surfaces.facades !== undefined && (!isRecord(value.surfaces.facades) || !Object.entries(value.surfaces.facades).every(([wall,ref])=>facadeById.has(wall)&&materialRef(ref)))) return false;
  }
  if(value.windowCounts!==undefined&&(!isRecord(value.windowCounts)||!Object.entries(value.windowCounts).every(([wall,counts])=>facadeById.has(wall)&&Array.isArray(counts)&&counts.length<=(value.floors as number)&&counts.every(c=>uint(c)&&c<=12))))return false;
  if (value.openings === undefined) return true;
  if (!Array.isArray(value.openings) || value.openings.length > 512) return false;
  const seen = new Set<string>();
  const rectangles: Array<{wall: string;floor: number;x:number;y:number;right:number;top:number}> = [];
  for (const o of value.openings) {
    if (!isRecord(o) || !id(o.id) || seen.has(o.id) || (typeof o.wall!=='string'||!facadeById.has(o.wall)) || !uint(o.floor) || o.floor >= value.floors || !nonnegative(o.offset) || !nonnegative(o.bottom) || !positive(o.width) || !positive(o.height)) return false;
    if (o.kind === 'window' ? !oneOf(o.style,windows) : o.kind === 'door' ? !oneOf(o.style,doors) : true) return false;
    const allowed = ['id','kind','style','wall','floor','offset','bottom','width','height','condition','frameColor','trimColor','glassColor','frameMaterial','trimMaterial','glassMaterial',...(o.kind==='door'?['leafColor','leafMaterial']:[])];
    if (!knownKeys(o,allowed) || (o.condition !== undefined && !unit(o.condition))) return false;
    for (const key of ['frameColor','trimColor','glassColor','leafColor']) if (o[key] !== undefined && !hex(o[key])) return false;
    for (const key of ['frameMaterial','trimMaterial','glassMaterial','leafMaterial']) if (o[key] !== undefined && !materialRef(o[key])) return false;
    const wallWidth = facadeById.get(o.wall)!.length;
    const right = o.offset+o.width, top=o.bottom+o.height;
    if (right>wallWidth+1e-9 || top>floorHeight+1e-9) return false;
    if(footprint&&footprint.type!=='rectangle'&&(o.offset<.10-1e-9||right>wallWidth-.10+1e-9))return false;
    for (const other of rectangles) if (other.wall===o.wall && other.floor===o.floor && o.offset<other.right-1e-9 && right>other.x+1e-9 && o.bottom<other.top-1e-9 && top>other.y+1e-9) return false;
    seen.add(o.id); rectangles.push({wall:o.wall,floor:o.floor,x:o.offset,y:o.bottom,right,top});
  }
  return true;
}


export interface MaterialOverrides { readonly baseColor?: string; readonly condition?: number }
/** Apply per-part overrides, material values, then the building-wide condition. No input is mutated. */
export function resolveMaterialRecipe(building: BuildingRecipeV1, materialId: string, overrides: MaterialOverrides = {}): MaterialRecipe {
  if (!isBuildingRecipe(building) || !building.materials || !Object.hasOwn(building.materials, materialId)) throw new RangeError('Unknown material or invalid building recipe');
  const material = building.materials[materialId]!;
  let hash = (building.seed ^ Math.imul(Math.floor(building.seed/4294967296),0x9e3779b9) ^ 2166136261) >>> 0;
  for (const char of materialId) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  const resolved: MaterialRecipe = {...material, baseColor: overrides.baseColor ?? material.baseColor, condition: overrides.condition ?? material.condition ?? building.condition ?? 1, seed: material.seed ?? hash};
  if (!isMaterialRecipe(resolved)) throw new RangeError('Invalid material override');
  return resolved;
}
