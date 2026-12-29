# Ytra

**Procedural building exteriors for Three.js.**

Turn a compact JSON blueprint into a textured 3D building, entirely in the browser. Ytra generates the architectural geometry and materials, while your application remains responsible for the scene, camera, lighting and interaction.

[Open the building playground](https://ytra.nmless.xyz/) · [Explore procedural materials](https://ytra.nmless.xyz/materials) · [Blueprint reference](docs/blueprint.md)

![Ytra building playground showing a two-storey timber house](docs/assets/playground.webp)

> **Early preview (0.1 alpha).** The API is experimental. Ytra creates visual models, not architectural plans, structural calculations or certified buildings.

## What you can build

- Houses, garages, sheds, carports and accessory dwellings with rectangular footprints.
- Gable, shed and flat roofs, with adjustable pitch and cardinal orientation.
- Exact window and door dimensions, façade layouts, standard garage port sizes, multiple storeys, foundations and entrance steps/ramps.
- Layered window frames, sashes, mullions and recessed opaque glazing; six common window layouts.
- Profiled roof surfaces, half-round gutters and downspouts; independently colored materials.
- 30 mathematically generated, seamless PBR material presets with configurable colors, wear, seed and resolution.

No external texture assets, API keys, model downloads, database or server-side rendering are required. The same blueprint and seed produce the same procedural geometry and materials.

## Installation

The package is prepared for npm as an ESM library with TypeScript declarations. Until the first registry release is published, test it from a local checkout:

```sh
npm ci
npm run build
npm pack
```

Install the generated `ytra-0.1.0-alpha.0.tgz` and Three.js in a consumer project:

```sh
npm install ./ytra-0.1.0-alpha.0.tgz three@~0.188.0
```

For TypeScript consumers also install `npm install -D @types/three@~0.188.0`. The supported Three.js peer range is `>=0.188.0 <0.189.0`. After the npm prerelease is published, install it with `npm install ytra@next three@~0.188.0`. Development and Node.js consumers require Node.js 22 or newer.

## Quick start

```ts
import { Scene } from "three";
import { createBuilding, getMaterialPreset } from "ytra";
import type { BuildingRecipeV1 } from "ytra";

const scene = new Scene();

const recipe: BuildingRecipeV1 = {
  schemaVersion: 1,
  type: "house",
  seed: 42,
  width: 10,
  depth: 8,
  floors: 2,
  floorHeight: 2.7,
  foundationHeight: 0.32,
  condition: 0.95,
  roof: { type: "gable", pitchDegrees: 32, rotationDegrees: 0 },
  materials: {
    walls: getMaterialPreset("wall-falu-batten"),
    roof: getMaterialPreset("roof-double-pan"),
    trim: getMaterialPreset("window-white-wood"),
  },
  surfaces: { walls: "walls", roof: "roof", trim: "trim" },
};

const building = createBuilding(recipe, { resolution: 128 });
scene.add(building.group); // Add your own camera, renderer and lights.

// When removing a building:
scene.remove(building.group);
building.dispose();
```

Dimensions are in metres, with Y pointing up and the ground at Y = 0. The footprint is centered on the origin. Position or rotate `building.group` to place it in your scene.

### Interactive updates

Reuse a material cache when regenerating geometry. Create the replacement before disposing the previous handle so unchanged GPU textures are retained.

```ts
import { createBuilding, BuildingMaterialCache, resizeOpeningLayout } from "ytra";

const cache = new BuildingMaterialCache();
let activeRecipe = recipe;
let model = createBuilding(activeRecipe, { materialCache: cache });
scene.add(model.group);

function resize(width: number) {
  const next = { ...activeRecipe, width };
  // Preserve custom opening sizes and relative placement when resizing.
  const layout = resizeOpeningLayout(
    { ...activeRecipe, openings: model.openings },
    next,
  );
  const updated = { ...next, openings: layout };
  const replacement = createBuilding(updated, { materialCache: cache });
  scene.add(replacement.group);
  scene.remove(model.group);
  model.dispose();
  model = replacement;
  activeRecipe = updated;
}
```

For automatic layouts, omit `openings` and regenerate using the updated dimensions. Explicit openings override the automatic layout; an empty array requests no openings. Call `isBuildingRecipe` before accepting untrusted JSON. Invalid dimensions and layouts that cannot fit throw errors rather than silently distorting openings.

### Procedural materials

Materials can also be used independently of the building generator:

```ts
import { generateMaterialMaps, createPbrMaterial, getMaterialPreset } from "ytra";

const recipe = getMaterialPreset("wall-red-brick", {
  baseColor: "#A75B43",
  condition: 0.75,
  seed: 42,
});
const maps = generateMaterialMaps(recipe, { resolution: 256 });
const material = createPbrMaterial(maps, { anisotropy: 4 });
// Apply material.material to a mesh with metre-scaled UVs.
// Dispose the handle when you no longer need it.
material.dispose();
```

The eight generated channels include base color, normal, roughness, metalness, ambient occlusion, height, packed ORM and detail normal. The Three.js adapter uses repeat wrapping, mipmaps, and configurable anisotropic filtering. AO is a local cavity approximation. Use `listMaterialPresets(category)` and `listMaterialColors(presetId)` to populate a host application's material picker. Opaque glazing simulates reflections without modeling an interior.

## Playground

The [building playground](https://ytra.nmless.xyz/) is a live demonstration of the library, not a required dependency. It lets you configure a building, inspect it from several angles, select an individual window and edit its exact wall, storey, position and dimensions, or batch-edit selected openings, and copy or export the JSON blueprint.

The [material generator](https://ytra.nmless.xyz/materials) previews all material presets, generates PBR maps for PNG export, offers plane/sphere/box previews and physical tiling and PBR controls, and transfers the exact material recipe to the building editor.

Run either locally:

```sh
npm ci
npm run gallery
# http://localhost:4173/
```

## Quality and limitations

Ytra is designed for browser-based exterior visualization rather than CAD or BIM. Current supported buildings have rectangular footprints; arched and bay styles use a rectangular baseline. Glazing is intentionally opaque. Relief is a bounded tessellated surface, not an individual mesh for every roof tile. Swedish-inspired dimensions and styles are visual defaults, not checks against Swedish building regulations. No automatic interiors, structural/hydraulic calculation, collision-free furniture design or permit approval is implied.

Rendering performance depends on building size, resolution, device and renderer. The library shares reference-counted materials and limits roof tessellation; the playground renders on demand. Physical-device benchmarks and more complex footprints are on the roadmap.

## Development

```sh
npm ci
npm run check
npx playwright install --with-deps --only-shell chromium
npm run test:browser
npm pack --dry-run
npm run test:package
```

The CI workflow runs TypeScript checks, unit tests, package checks on Node.js 22/24, and Chromium WebGL integration tests. To deploy only the playground, use the included Dockerfile (container port 4173, health endpoint `/healthz`).

### Documentation

- [Blueprint and recipe fields](docs/blueprint.md)
- [Material generation and maps](docs/materials.md)
- [Material catalog](docs/material-catalog.md)
- [Architecture](docs/architecture.md)
- [Roadmap](docs/roadmap.md)

## License

Ytra is released under the [MIT License](LICENSE), allowing use, modification, redistribution and commercial use subject to its notice requirements. Copyright 2026 Hampus Andersson.

Three.js is an external peer dependency subject to its own MIT license; see [Third-party notices](examples/third-party-notices.txt).
