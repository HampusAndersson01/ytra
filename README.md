# Ytra

**Generate realistic building exteriors from JSON, directly in Three.js.**

Ytra is a lightweight TypeScript library for procedural architecture. Given a building blueprint, it creates the geometry, openings, roof details and physically based materials as a Three.js group. Your application controls the scene, lighting, camera and user interaction.

[Live playground](https://ytra.nmless.xyz/) · [Material generator](https://ytra.nmless.xyz/materials) · [Documentation](#documentation) · [Releases](https://github.com/HampusAndersson01/ytra/releases)

[![CI](https://github.com/HampusAndersson01/ytra/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/HampusAndersson01/ytra/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/@hampusandersson01/ytra)](https://www.npmjs.com/package/@hampusandersson01/ytra) [MIT License](https://github.com/HampusAndersson01/ytra/blob/main/LICENSE)

![Ytra building playground showing a two-storey timber house](https://raw.githubusercontent.com/HampusAndersson01/ytra/main/docs/assets/playground.webp)

## Why Ytra?

Build configurators, property visualizations or interactive 3D environments without creating a separate model for every building variation. Store a blueprint as JSON, edit its dimensions or materials, and generate the result in your own scene.

- **Geometry:** houses, garages, sheds, carports and accessory dwellings; multiple storeys, rectangle/L/U/side-wing outlines, gable/shed/flat roofs, foundations, stairs and ramps.
- **Openings:** automatic layouts or exact per-window and per-door dimensions, styles and placement. Configurable garage ports and façade layouts.
- **Materials:** 30 deterministic, seamless procedural presets. Adjustable color, wear, texture scale and seed; eight PBR map channels.
- **Browser-first:** no remote service, API key, external texture download or server-side rendering. Geometry and texture generation run locally.
- **Integration:** typed, versioned blueprints, Three.js material caching, resource disposal and an independently usable material generator.

## Install

Install Ytra and its compatible Three.js peer dependency:

```sh
npm install @hampusandersson01/ytra three@~0.188.0
```

For TypeScript, also install `@types/three@~0.188.0` as a development dependency. Ytra ships ESM and TypeScript declarations; Node.js 22+ is required for Node consumers and development. Three.js is an external peer dependency.

## Quick start

Create a building with automatic opening placement and default materials:

```ts
import { Scene } from "three";
import { createBuilding } from "@hampusandersson01/ytra";
import type { BuildingRecipeV1 } from "@hampusandersson01/ytra";

const scene = new Scene();
const recipe: BuildingRecipeV1 = {
  schemaVersion: 1,
  type: "house",
  seed: 42,
  width: 10,
  depth: 8,
  floors: 2,
  roof: { type: "gable", pitchDegrees: 32 },
};

const building = createBuilding(recipe, { resolution: 128 });
scene.add(building.group);
```

All dimensions are in metres, with Y pointing up and the ground at Y = 0. The footprint is centered on the origin. Position or rotate the group like any other Three.js object and render it using your own camera, lights and renderer.

When removing the building, call `scene.remove(building.group)` followed by `building.dispose()` to release its resources.

### Customize a blueprint

Use named procedural materials and override their properties directly:

```ts
import { getMaterialPreset } from "@hampusandersson01/ytra";

const customized: BuildingRecipeV1 = {
  ...recipe,
  materials: {
    walls: getMaterialPreset("wall-falu-batten", {
      baseColor: "#A74234",
      condition: 0.8,
    }),
    roof: getMaterialPreset("roof-double-pan"),
    trim: getMaterialPreset("window-white-wood"),
  },
  surfaces: { walls: "walls", roof: "roof", trim: "trim" },
};

const customizedBuilding = createBuilding(customized);
```

For precise placement, specify an `openings` array with each opening's wall, storey, offset, bottom, dimensions and style. Omit the array for an automatic layout; use `[]` for no openings. See the [complete blueprint example](https://github.com/HampusAndersson01/ytra/blob/main/examples/custom-villa.json) and [schema reference](https://github.com/HampusAndersson01/ytra/blob/main/docs/blueprint.md).

For live editors, `resizeOpeningLayout(previousRecipe, nextRecipe)` preserves opening sizes, IDs and relative positioning when building dimensions change. Reuse a `BuildingMaterialCache` when regenerating and dispose the previous model after creating its replacement, so unchanged GPU textures are retained. The validator rejects invalid dimensions and overlapping or out-of-bounds openings. Use `isBuildingRecipe` before accepting untrusted JSON.

### Select individual openings

Each opening is a Three.js group named after its unique blueprint ID. Its glass, frame, trim, door leaf and other components keep their own mesh roles while sharing the opening ID. Use a standard Three.js raycaster and resolve its closest intersection:

```ts
import { Raycaster } from "three";

const raycaster = new Raycaster();
raycaster.setFromCamera(pointerNdc, camera);
const hit = raycaster.intersectObject(building.group, true)[0];
const selected = hit && building.resolveOpening(hit.object);

if (selected) {
  console.log(selected.recipe.id, selected.recipe.kind, selected.recipe.wall);
  // selected.group contains the whole opening, with its pivot at the opening center.
}
```

Look up an opening directly with `building.openingObjects.get(id)`. IDs are scoped to a single building. The helper returns `undefined` for walls, roof, unrelated objects or disposed buildings. To move or resize an opening, update its blueprint by ID and regenerate the building, so the wall hole, frame and attached details stay in sync. Pointer events, highlighting and editing controls belong to the host application.

## Complex footprints and precise editing

Ytra supports connected L- and U-shaped houses and side extensions in addition to rectangles. Overall width and depth remain the same bounding dimensions; the blueprint controls the cutout or wing geometry:

```ts
const courtyard: BuildingRecipeV1 = {
  ...recipe,
  footprint: { type: "u", notchWidth: 4, notchDepth: 3 },
  roof: { type: "gable", pitchDegrees: 30, rotationDegrees: 0 },
};
const courtyardBuilding = createBuilding(courtyard);
```

Enumerate actual external façades with `listBuildingFacades(recipe)`. Edit exact window and door recipes through `addBuildingOpening`, `updateBuildingOpening` and `removeBuildingOpening`; preserve them across dimension changes with `resizeOpeningLayout`. The [blueprint reference](https://github.com/HampusAndersson01/ytra/blob/main/docs/blueprint.md#parametric-footprints) lists the supported footprint parameters and stable façade IDs. Connected gable valleys follow the natural primary axis of each footprint; shed and flat roofs follow the same outline.

The inverse placement and hit helpers are portable across host Three.js scenes:

```ts
import { resolveBuildingHit, openingCoordinatesAtPoint } from "@hampusandersson01/ytra";

// Given a Three.js intersection and the corresponding building records:
const hit = resolveBuildingHit(handles, intersection.object);
if (hit?.opening && hit.facade) {
  const local = hit.building.group.worldToLocal(intersection.point.clone());
  // Use the owning blueprint from your application state.
  const position = openingCoordinatesAtPoint(blueprint, hit.facade.id,
    [local.x, local.y, local.z], hit.opening.recipe.floor);
  // position.offset and position.bottom are exact metres on this façade.
}
```

## Procedural materials

Generate and use materials independently of any building:

![Ytra material generator previewing a roof tile material and its normal map](https://raw.githubusercontent.com/HampusAndersson01/ytra/main/docs/assets/materials.webp)

```ts
import { createPbrMaterial, generateMaterialMaps, getMaterialPreset } from "@hampusandersson01/ytra";

const recipe = getMaterialPreset("wall-red-brick", {
  baseColor: "#A75B43",
  condition: 0.75,
  seed: 42,
});

const maps = generateMaterialMaps(recipe, { resolution: 256 });
const handle = createPbrMaterial(maps, { anisotropy: 4 });

// Use handle.material on a mesh with metre-scaled UVs.
// Call handle.dispose() when no longer needed.
```

Generated maps: base color, normal, roughness, metalness, ambient occlusion, height, packed ORM and detail normal. The Three.js adapter uses repeat wrapping, mipmaps and configurable anisotropic filtering; ambient occlusion is a local cavity approximation. Opaque glazing simulates reflections without modeling an interior.

Use `listMaterialPresets(category)` and `listMaterialColors(presetId)` to populate your own material picker. Explore the [material catalog](https://github.com/HampusAndersson01/ytra/blob/main/docs/material-catalog.md) for all available presets.

## Interactive playground

| Building editor | Material generator |
| --- | --- |
| [Open playground](https://ytra.nmless.xyz/) | [Open material generator](https://ytra.nmless.xyz/materials) |
| Configure buildings and roof shapes, select and batch-edit openings and storey window layouts, assign materials and export JSON. | Adjust presets, color, wear and scale; inspect PBR maps on a plane, sphere or box; export PNGs or transfer a recipe to the editor. |

The playground is a demonstration of the library, not a required dependency. Clone the repository to run it locally:

```sh
git clone https://github.com/HampusAndersson01/ytra.git
cd ytra
npm ci
npm run gallery
# http://localhost:4173/
```

## Documentation

| Guide | Contents |
| --- | --- |
| [Blueprint reference](https://github.com/HampusAndersson01/ytra/blob/main/docs/blueprint.md) | Building dimensions, roof orientation, openings and surface assignments |
| [Materials](https://github.com/HampusAndersson01/ytra/blob/main/docs/materials.md) | Texture generation, map channels, PBR adapter and resource lifecycle |
| [Material catalog](https://github.com/HampusAndersson01/ytra/blob/main/docs/material-catalog.md) | All 30 presets and their intended use |
| [Architecture](https://github.com/HampusAndersson01/ytra/blob/main/docs/architecture.md) | Library design and integration boundaries |
| [Roadmap](https://github.com/HampusAndersson01/ytra/blob/main/docs/roadmap.md) | Current scope and planned improvements |

## Scope and limitations

Ytra is an early-stage, pre-1.0 library for exterior visualization, not CAD, BIM or construction design. The supported parametric footprints are rectangle, L, U and a side wing; open carports remain rectangular. All wings share the same storey elevations. L/U gables require the main ridge along width; side-wing gables require the main ridge along depth. New outlines use continuous PBR-mapped roof shells, without physical tile relief or detailed ridge caps/valley flashing yet. Arched and bay windows use rectangular approximations, and glazing is opaque. Swedish-inspired visual defaults are not building-regulation checks. It does not generate interiors, structural calculations or permit-ready drawings.

Performance depends on the device, building complexity and material resolution. The library uses shared, reference-counted materials and bounded roof tessellation, but physical-device benchmarks, arbitrary polygons and further geometric detail remain future work.

## Development

```sh
npm ci
npm run check
npx playwright install --with-deps --only-shell chromium
npm run test:browser
npm run test:package
```

CI runs TypeScript checks, unit tests, installed-package tests on Node.js 22 / 24 and Chromium WebGL integration tests. The included Dockerfile hosts the demo on port 4173 with a `/healthz` endpoint.

## License

[MIT](https://github.com/HampusAndersson01/ytra/blob/main/LICENSE) © 2026 Hampus Andersson. Three.js is an external MIT-licensed dependency; see [third-party notices](https://github.com/HampusAndersson01/ytra/blob/main/examples/third-party-notices.txt).
