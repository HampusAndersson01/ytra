# Procedural PBR materials

Ytra generates the material maps together from one deterministic, periodic surface function. No external images, network requests or prebuilt large texture bundle are required. The catalog includes 30 presets across six categories, with separate physical profile functions (see [material catalog](material-catalog.md)). Clay/concrete pan profiles have actual curved cross-sections and overlapping course lips in the height/normal fields, not just squares. For close-range use tessellated displacement (or future matching geometric profiles); map-only distant LOD is appropriate. Glass intentionally stays opaque: no transparency, no transmission pass or interior rendering. It uses a glossy physical material over a dark tinted base, with a tiny shared math-generated sky/ground panorama or a caller-owned scene environment. Condition can add subtle surface smudges. Solid stays uniform. No product-specific reproduction or photorealism claim.

## Recipe

```json
{
  "pattern": "brick",
  "baseColor": "#AB4F35",
  "tileSize": [1.2, 0.6],
  "repeats": [4, 8],
  "roughness": 0.82,
  "metalness": 0,
  "reliefMeters": 0.006,
  "condition": 0.65,
  "seed": 42
}
```

`tileSize` is the physical size of the repeating image, not one brick or plank. `repeats` is the number of main structural units across U/V: choose an even row count for staggered brickwork so the bond repeats seamlessly. The seed fixes variations; a condition of 1 represents new and 0 heavily weathered. Wear is a stylized combination of fading/oxidation, roughness, micro-relief and cavity changes, not actual structural condition or environmental simulation. Use `resolveMaterialRecipe` to inherit building condition, then override by material/component. Explicit material settings override pattern defaults.

## Map contract

`generateMaterialMaps` returns `width`, `height`, `tileSize`, measured `texelDensity`, `reliefMeters` and RGBA8 `Uint8Array` maps. The same geometry/material feature coordinates drive all channels:

| Channel | Meaning | Color space |
| --- | --- | --- |
| `baseColor` | Pigment/material variation, no baked AO, shadow or highlights | sRGB |
| `normal` | Tangent-space normal calculated from wrapped physical-height gradient (OpenGL +Y) including micro relief | data/linear |
| `roughness` | Smooth 0 to matte 1 | data/linear |
| `metalness` | Dielectric 0 to metal 1 | data/linear |
| `ambientOcclusion` | Local procedural cavity approximation (not scene AO) | data/linear |
| `height` | Normalized surface elevation, scaled by `reliefMeters` for displacement | data/linear |
| `orm` | Occlusion R, roughness G, metalness B, alpha 255 | data/linear |
| `detailNormal` | Separate high-frequency normal derived from micro-height; available for a future close-range detail shader | data/linear |

All patterns use periodic noise and modulo indexing at edges. No duplicate border texel is needed; normal differences wrap. Tests verify periodicity and continuity across opposite edges. `resolution` overrides size with a power of two 16–1024. Otherwise `texelsPerMeter` (default 256) independently rounds physical width and height upward to power-of-two sizes, clamps each to 16–1024 and returns actual density; display/detail quality budgets can choose lower sizes. Six channels and two auxiliary maps use 32 bytes per raw pixel in CPU memory (2 MiB at 256², 8 MiB at 512², 32 MiB at 1024²). The Three adapter uploads just three surface textures normally: base color, combined normal and packed ORM; optional displacement adds height. Glass additionally shares one low-resolution procedurally generated reflection environment by reference counting. Do not retain all maps or regenerate them during ordinary geometry or color edits without measuring.

## Three.js adapter

`createPbrMaterial(maps, { anisotropy: 4, mipmaps: true, displacement: false })` returns a `MeshStandardMaterial` and idempotent `dispose()` handle. It uses metre-scaled UVs and repeat wrapping; base color uses `SRGBColorSpace`, non-color uses `NoColorSpace`. `orm` is shared by AO, roughness and metalness map inputs. Roughness/metalness factors are 1 because values are already encoded in maps. Anisotropy defaults to 4; set it to the lower of your quality budget (max 16) and hardware capability. Mipmaps default to enabled with trilinear minification, linear magnification. Height displacement is optional and requires adequate mesh tessellation; normal mapping is the default. The separate detail normal is not independently blended by the standard adapter; the main normal already includes micro-relief. Glass uses `MeshPhysicalMaterial` with opacity 1, transmission 0, `transparent: false` and clearcoat; the fallback reflection panorama is generated from periodic trigonometric gradients, or supply `environmentMap` to use your own environment (caller retains ownership). Avoid using height displacement on every wall at low detail.

References: [Three.js MeshStandardMaterial](https://threejs.org/docs/pages/MeshStandardMaterial.html), [Three.js color management](https://threejs.org/manual/pages/color-management.html), [glTF material specification](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html).

## Optimization techniques and status

- **Implemented:** seamless periodic patterns and derivatives, all six PBR maps, condition, seed, physical texel density, ORM packing, mipmap parameters, anisotropic filter parameters, detail normal generation, bounded power-of-two sizes and texture disposal.
- **Next:** cache by resolved recipe/quality/seed, reuse for identical materials and dispose at last-use, separate color/tint updates from height/normal texture generation, worker generation and cancellation, GPU/frame-time profiling. Initial cloud CPU sample for brick: 256² ~39–52 ms, 512² ~163–196 ms, 1024² ~707–812 ms across three runs; not a mobile or end-to-end rendering benchmark. Prefer quick preview and asynchronously upgrade quality, and don't regenerate unchanged textures.
- **Stochastic tiling:** optional world-coherent variation on broad non-directional surfaces such as concrete/plaster, preserving aligned normal/roughness/height/ORM sampling. For brick/boards/roof tiles use seeded per-part variation and directional UVs rather than random rotating structural patterns.
- **Triplanar mapping:** optional shader for non-directional stone/plaster on irregular geometry, with consistent map and normal blending. Directional UVs are essential for boards/brick courses. Not implemented yet; defer until geometry/shader stage.
- **KTX2/Basis Universal:** optional offline compressed texture/export cache; evaluate quality and transcoder cost, avoid heavyweight compression during every live edit. No compressor or runtime loader currently included.
- **Texture atlases:** useful for non-repeating trim/detail assets; avoid atlas bleeding for repeating PBR maps. ORM saves channels without atlas ambiguity.
- **Photogrammetry:** not required for the procedural core; optional properly licensed scanned materials only if justified later. No third-party maps used.

Material map arrays, adapter properties, mipmap/wrap settings, disposal and deterministic outputs are covered by unit tests. A standalone local Three.js gallery (`npm run gallery`) selects materials, condition, color, quality and displacement and permits orbiting. Browser smoke testing runs on GitHub Actions with Playwright/Chromium; actual real-device GPU performance and complete building realism remain acceptance gates.

The building generator uses a bounded tessellated roof surface for pitched pan
tile, interlock, slate, and standing-seam finishes. Geometry follows the
procedural height profile with metre-space UVs, rather than relying solely on
normal maps. This is relief geometry, not a separate mesh per physical tile.
