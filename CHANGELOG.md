# Changelog

## 0.3.0 — 2026-12-29

- Added connected L, U and side-wing footprints with stable facade IDs, precise openings and continuous foundation/exterior geometry.
- Added joined gable roofs with valley intersections, flat and shed roofs, trim and external drainage for nonrectangular outlines.
- Exposed facade descriptors, model-local opening coordinates, immutable opening mutations and multi-building raycast ownership.
- Playground supports footprint dimensions, per-facade layouts and direct raycast opening selection with transient highlighting.
- Gables use shape-specific ridge directions; open carports remain rectangular. Nonrectangular roofs do not yet include physical tile relief or detailed ridge caps/valley flashing.

## 0.2.0 — 2026-12-29

- Individual window and door groups, stable blueprint IDs and raycast-to-opening lookup.

## 0.1.0 — 2026-12-29

- First npm registry release under the MIT license.
- The library retains the blueprint schema and public API of the GitHub alpha.
- Updated playground with individual and batch opening edits, batch storey window layouts, responsive navigation and material previews.
- Installation and TypeScript examples in the README use the npm package.

Pre-1.0 release; APIs may change.

## 0.1.0-alpha.0 — 2026-12-29

- Versioned building blueprints, deterministic rectangular geometry and Three.js lifecycle.
- Five building types, three roof shapes and cardinal orientations.
- Automatic/exact opening layouts, window and garage-port configuration, foundation and entrance access.
- Layered window components, opaque reflective glazing, door details and bounded physical roof relief.
- Half-round roof drainage with independently configurable colors.
- 30 procedural material presets, weathering, eight PBR channels and shared texture caching.
- Building playground and material generator, JSON and PNG exports.
- TypeScript, unit, package-consumer and Chromium WebGL integration tests.

Early preview; APIs may change. No structural, legal or CAD compliance claims.
