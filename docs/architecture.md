# Architecture

## Intent

A standalone, renderer-friendly procedural building generator: pass a compact JSON recipe and receive a complete exterior with realistic details and materials. The first target is Swedish architectural presets, extensible to other regions. Keep geometry, textures, materials, caching and lifecycle inside Ytra. No dependency on a proprietary site planner or its data.

## Approach

- **Chosen:** browser-first TypeScript core and Three.js adapter. Generate deterministic geometry from metres and a seed; expose a ready-to-place object. Stable component IDs allow incremental edits.
- Alternative: server or Blender generated GLB per edit. Valuable as an eventual offline export path, but unsuitable for near-instant interaction and independent browser use.
- Alternative: bundled model catalogue. Useful for references but increases download size and cannot cover arbitrary dimensions. Use original procedural geometry first.

## Component boundaries and future directions

| Module | Responsibility |
| --- | --- |
| Recipe/core | Versioned JSON, validation, normalization, deterministic building description, stable part IDs. |
| Geometry | Footprint, exterior walls, openings, roof, trim and foundation. Produce renderer-neutral mesh data, including UVs/normals. |
| Materials | Tileable PBR maps, material presets, deterministic variation and texture cache; independent provider interface. |
| Three adapter | Convert data to Three.js objects/materials, resource disposal, stable group identity, instancing, LOD and selective updates. Three.js is a peer dependency. |
| Region rules | Explicit versioned advisory checks, source references, contextual inputs and `pass`, `warn`, `unknown` diagnostics. No claim of permit or engineering compliance. |
| Playground | Independent demo with editable recipe, visual preview, benchmark and download. Optional GLB export later. |

## Current API

`createBuilding(recipe, options?)` synchronously returns a building handle with a Three.js Group `group`, resolved `openings`, and `dispose()`. Regenerate by creating the new handle before removing and disposing the previous one; `BuildingMaterialCache` shares immutable materials while handles overlap. `resizeOpeningLayout(previous, next)` adapts explicit layouts. Stable root updates and worker cancellation remain future work. No network dependency in the normal path.

`BuildingRecipeV1` remains backward compatible with the minimal recipe and now supports floor height, condition, named procedural materials, per-surface/per-facade finishes, parametric orthogonal footprints, and explicit window/door styles, dimensions, coordinates, colors, material references and wear overrides. See [blueprint reference](blueprint.md). Runtime validation checks actual façade-local placement/collisions but does not check building regulations. Common window and door styles now produce distinguishable geometry; arched and bay styles use a rectangular baseline.

## Connected footprints

`resolveBuildingFootprint` constructs an oriented exterior polygon and stable, renderer-neutral façade descriptors. Geometry uses each exposed segment directly; the polygon foundation and overhanging roof are triangulated without internal divider faces. A shaped shed roof is a single plane. Crossing gable sections join via the clipped upper envelope of piecewise-linear planes: the emitted cells partition the full roof projection, rather than stacking overlapping roof boxes. Only exposed perimeter edges receive vertical roof sides, fascia or drainage. Material UV coordinates are metres; the perimeter cladding uses a continuous offset around the footprint.

Editing and hit utilities (`openingCoordinatesAtPoint`, `resolveBuildingHit`, immutable add/update/remove operations, and `resizeOpeningLayout`) preserve stable opening IDs and local coordinates. The host owns pointing gestures, dragging, scene placement and persistence. Parametric geometry does not make regulatory, hydraulic or structural suitability conclusions.

## Browser performance

Benchmark on representative laptop/phone hardware; target <100 ms p95 on common geometry edits after warmup, not a verified claim. Separate geometry regeneration from texture generation; batch or instance repeated details, reuse textures and materials, bound caches, use workers for expensive calculations with cancellation, and profile CPU/frame time, GPU memory, draw calls, triangle count and package size. Avoid expensive CSG where deterministic openings can be generated directly. Add LOD and quality presets after a measured baseline.

## Realism and material rights

The first implemented material generator produces tileable base color, normal, roughness, metalness, local AO and height maps, plus ORM and detail normals; see [materials](materials.md). Texture coordinates are in metres, resolution is derived from texels per metre or explicit power-of-two settings. The Three.js adapter uses proper color space, repeat wrapping, trilinear mipmaps, anisotropy and opt-in displacement. Match reference architectural details rather than merely crate-like boxes. Investigate MapSynth (https://github.com/xirtus/Mapsynth) for precomputed/cached procedural PBR textures and possible future adapter, not a required runtime dependency. Confirm the pinned version, MPL-2.0 obligations and assets before incorporating/distributing anything. No external material code or scans included at setup.

## Swedish regional rules

Use distinct versioned rules/presets, facts from official Boverket sources, and contextual uncertainty when parcel, planning status or surrounding buildings are missing. See [building regulations](https://www.boverket.se/sv/PBL-kunskapsbanken/regler-om-byggande/nya-byggregler/) and [complementary buildings](https://www.boverket.se/sv/PBL-kunskapsbanken/lov--byggande/anmalningsplikt/byggnader/nybyggnad/komplementbyggnad/). Do not promise legal compliance or construction readiness. Geometry is visual; structural, energy, fire and legal determinations belong outside this engine.

## Independence

Ytra has its own generic API and release history. A future host owns plot placement, coordinate system, user interface, geodata, persistence, accounts and collaboration. Do not import host application code. Record dependency versions and provenance when integrating later.
