import { DataTexture, MeshStandardMaterial, MeshPhysicalMaterial, EquirectangularReflectionMapping, RepeatWrapping, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, NoColorSpace, RGBAFormat, UnsignedByteType } from 'three';
import type { Texture } from 'three';
import type { MaterialMaps } from './materials.js';
export interface ThreeMaterialOptions {
  /** Set to renderer.capabilities.getMaxAnisotropy() or a lower quality budget. */
  readonly anisotropy?: number;
  readonly mipmaps?: boolean;
  /** Opt-in only on sufficiently tessellated meshes. Normal relief alone is the default. */
  readonly displacement?: boolean;
  /** Optional caller-owned environment. Opaque glass uses a lightweight procedural sky otherwise. */
  readonly environmentMap?: Texture;
}
export interface PbrMaterialHandle { readonly material: MeshStandardMaterial; dispose():void }
// A small math-generated sky/ground reflection panorama, shared until the last glass handle
// is disposed. The caller can supply a real scene environment or HDR texture instead.
let fallbackSky: DataTexture | undefined;
let skyUsers=0;
function acquireSky():DataTexture {
  if(!fallbackSky){
    const w=128,h=64, data=new Uint8Array(w*h*4);
    const smooth=(x:number)=>{const a=Math.max(0,Math.min(1,x));return a*a*(3-2*a);};
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const u=(x+.5)/w,v=(y+.5)/h,azimuth=2*Math.PI*u,elevation=Math.PI*(v-.5);
      const horizon=smooth((elevation+.12)/.24),skyAmount=smooth(elevation/(Math.PI/2)),
        cloud=.5+.5*Math.sin(azimuth*3+Math.sin(azimuth*2)*.7+elevation*8),
        cloudBand=smooth((cloud-.64)/.30)*smooth((elevation-.08)/.25)*(1-smooth((elevation-.7)/.5)),
        groundVariation=.5+.5*Math.sin(azimuth*7+Math.sin(azimuth*3));
      const ground=[.16+groundVariation*.10,.21+groundVariation*.11,.17+groundVariation*.09];
      const sky=[.78-.38*skyAmount,.84-.24*skyAmount,.90-.08*skyAmount];
      const i=(y*w+x)*4;
      for(let j=0;j<3;j++){const lit=sky[j]!+(1-sky[j]!)*cloudBand*.38;data[i+j]=Math.round(255*(ground[j]!*(1-horizon)+lit*horizon));}
      data[i+3]=255;
    }
    fallbackSky=new DataTexture(data,w,h,RGBAFormat,UnsignedByteType);
    fallbackSky.mapping=EquirectangularReflectionMapping;fallbackSky.colorSpace=SRGBColorSpace;fallbackSky.wrapS=RepeatWrapping;fallbackSky.minFilter=LinearFilter;fallbackSky.magFilter=LinearFilter;fallbackSky.generateMipmaps=false;fallbackSky.needsUpdate=true;
  }
  skyUsers++;return fallbackSky;
}
function releaseSky():void {if(--skyUsers===0){fallbackSky?.dispose();fallbackSky=undefined;}}
/** Owns its generated GPU textures; dispose the handle when no longer used. UVs are in metres. */
export function createPbrMaterial(source:MaterialMaps,options:ThreeMaterialOptions={}):PbrMaterialHandle {
  const anisotropy=options.anisotropy??4, mipmaps=options.mipmaps??true;
  if(!Number.isInteger(anisotropy)||anisotropy<1||anisotropy>16)throw new RangeError('anisotropy must be an integer from 1 to 16');
  const textures:DataTexture[]=[];
  function tex(data:Uint8Array,color:boolean):DataTexture {
    const t=new DataTexture(data,source.width,source.height,RGBAFormat,UnsignedByteType);
    t.colorSpace=color?SRGBColorSpace:NoColorSpace;t.wrapS=RepeatWrapping;t.wrapT=RepeatWrapping;
    t.generateMipmaps=mipmaps;t.minFilter=mipmaps?LinearMipmapLinearFilter:LinearFilter;t.magFilter=LinearFilter;t.anisotropy=anisotropy;
    t.repeat.set(1/source.tileSize[0],1/source.tileSize[1]); t.needsUpdate=true;textures.push(t);return t;
  }
  const map=tex(source.maps.baseColor,true),normalMap=tex(source.maps.normal,false),orm=tex(source.maps.orm,false);
  const isGlass=source.pattern==='glass',displacement=!!options.displacement&&!isGlass;
  const displacementMap=displacement?tex(source.maps.height,false):null;
  const params={map,normalMap,aoMap:orm,roughnessMap:orm,metalnessMap:orm,roughness:1,metalness:1,displacementMap,displacementScale:displacement?source.reliefMeters:0,displacementBias:displacement?-source.reliefMeters*.5:0};
  const ownsSky=isGlass&&!options.environmentMap;
  const envMap=options.environmentMap??(isGlass?acquireSky():null);
  const material=isGlass?new MeshPhysicalMaterial({...params,envMap,envMapIntensity:2,metalness:0,transparent:false,opacity:1,transmission:0,ior:1.52,clearcoat:1,clearcoatRoughness:Math.max(.05,source.maps.roughness[0]!/255)}):new MeshStandardMaterial({...params,envMap});
  let disposed=false;
  return {material,dispose(){if(disposed)return;disposed=true;for(const texture of textures)texture.dispose();material.dispose();if(ownsSky)releaseSky();}};
}
