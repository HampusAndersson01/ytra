# Building blueprint

The JSON recipe is an editable description of a building, independent of any host application. The minimal v1 contract is unchanged. The extended fields are validated and rendered by the exterior generator. See the building playground for live examples.

## Global shape

| Field | Meaning |
| --- | --- |
| `schemaVersion` | `1`, explicitly versioned. |
| `type` | `house`, `garage`, `shed`, `carport`, `accessory-dwelling`. |
| `seed` | Nonnegative safe integer; deterministic variation. |
| `width`, `depth` | Overall bounding dimensions in metres, including any wings. |
| `footprint` | Optional parametric outline: omitted or `{ "type": "rectangle" }`, L, U or side wing. |
| `floors`, `floorHeight` | Storeys (positive integer) and height in metres (default 2.7). |
| `foundationHeight` | Foundation height above ground in metres (0–2, default .32). 0 aligns doors to grade. |
| `entranceAccess` | auto, none, straight, wide, ramp. Automatic samples garage ramps and ordinary door stairs. Visual only, not a regulated accessibility design. |
| `condition` | Optional default visual weathering, 1 new, 0 heavily weathered. |
| `roof` | `type`: gable, flat or shed; `pitchDegrees` in degrees (flat = 0). Optional rotationDegrees: 0, 90, 180 or 270 (0 = ridge along width, shed high at back). |
| `materials` | Named [procedural material recipes](materials.md), applied by stable ID. |
| `surfaces` | `walls`, `roof`, `foundation`, `trim`, `gutters`, and `facades` overrides indexed by valid façade IDs for the selected footprint. Values refer to named material IDs. |
| `openings` | Each explicit exterior window/door. Omit for an automatic starter layout; use `[]` for intentionally no openings. |

### Parametric footprints

The model always occupies an overall `width × depth` bounding box centered on the origin. +Z is the front. Omit `footprint` for the unchanged four-sided rectangular generator. New outlines use metres throughout:

| Outline | Footprint object | Meaning |
| --- | --- | --- |
| Rectangle | `{ "type": "rectangle" }` | Full rectangular box (default; can be omitted). |
| L | `{ "type": "l", "notchWidth": 4, "notchDepth": 4 }` | Cuts a rectangle out of the back-right corner. |
| U | `{ "type": "u", "notchWidth": 4, "notchDepth": 4 }` | Cuts a centered courtyard out of the back edge. |
| Side wing | `{ "type": "wing", "wingWidth": 4, "wingDepth": 4, "wingOffset": 3 }` | Main rectangle to the left; connected right-side extension within the overall box. Offset is measured from the front edge toward the back. |

Every exterior segment of a non-rectangular outline must be at least 1 m long. For U shapes both side arms must be at least 1 m wide; for wing shapes the front and back returns must be at least 1 m long. The shared storey count, height, foundation and material registry apply to the entire footprint. Open carports use only rectangular footprints for now. There is no support for arbitrary polygons, disconnected buildings or wings with separate floor heights.

The named exterior façades are stable across edits of the same outline. `listBuildingFacades(recipe)` returns their IDs, display labels, oriented start/end X/Z points (left/right as viewed from outside), length, outward unit normal and perimeter UV offset. No hidden internal dividing walls are created.

| Outline | Façade IDs |
| --- | --- |
| Rectangle | `front`, `back`, `left`, `right` |
| L | `front`, `right`, `notch-back`, `notch-right`, `back`, `left` |
| U | `front`, `right`, `back` (right arm), `courtyard-right`, `courtyard-back`, `courtyard-left`, `back-left`, `left` |
| Side wing | `front`, `wing-front-return`, `wing-front`, `right`, `wing-back`, `wing-back-return`, `back`, `left` |

Flat and single-plane shed roofs follow all outlines, preserving the recesses and courtyards. Shed roofs accept all four cardinal directions. Connected gables use crossing rectangular roof sections with a single clipped upper-envelope shell, forming actual valleys without intersecting roof boxes. In L/U layouts the main front ridge follows the overall width (rotation 0° or 180°); in a wing layout it follows the depth (90° or 270°). Other gable directions are explicitly rejected for these outlines. Gable sections use perpendicular wing ridges; detailed valley flashing, ridge caps and physical tile tessellation for new outlines remain future work. The shaped roof uses metre-scaled PBR texture normals; rectangular pitched roofs retain the existing bounded physical relief. Foundation and fascia follow the exterior perimeter, and pitched roofs place gutters/downspouts along horizontal exposed downhill edges, not gable ends or the high shed edge.

See the [U-shaped courtyard example](../examples/courtyard-house.json) for a complete recipe. The playground regenerates automatic openings when selecting a different outline type. Editing its dimensions retains custom opening IDs, proportions and placement wherever possible; invalid or overlapping results are rejected, not silently shrunk.

### Named material presets

Use `getMaterialPreset(id, overrides)` to produce a complete material recipe before serializing it into the `materials` registry. The 30 presets have stable IDs and can be recolored or aged; see [material catalog](material-catalog.md). For example `getMaterialPreset("roof-double-pan", {condition: 0.6, baseColor: "#894437"})`. JSON contains the expanded recipe and does not rely on an external asset.

## Custom openings

Every opening has a stable `id`, `kind` (`window` or `door`), `style`, `wall`, zero-based `floor`, `offset`, `bottom`, `width` and `height` in metres. Offset is measured from the left edge while facing that wall from outside. `bottom` is above the floor; external doors generally use zero. Openings must fit their actual named façade/storey and cannot overlap. Non-rectangular outlines require 0.10 m horizontal edge clearance for the casing/corner geometry. The renderer rejects stairs or ramps intersecting an adjoining wing; choose `entranceAccess: "none"` if the geometry does not fit. Maximum 512 explicit openings per building in this initial validator.

Window styles: `fixed`, `casement`, `double-casement`, `triple-casement`, `traditional-cross`, `georgian`, `picture`, `sliding`, `arched`, `bay`.
Door styles: `single`, `double`, `french`, `sliding`, `garage-sectional`, `garage-roller`, `barn`.

Optional `frameColor`, `trimColor`, `glassColor` and for doors `leafColor` are six-digit sRGB hex. Named `frameMaterial`, `trimMaterial`, `glassMaterial` and door `leafMaterial` are references to `materials`. Opening `condition` overrides material/building condition in rendering. The helper `resolveMaterialRecipe(building, materialId, { baseColor, condition })` implements per-component color/condition precedence and gives each material a stable seed; it does not mutate the blueprint.

```json
{
  "id": "entrance",
  "kind": "door",
  "style": "single",
  "wall": "front",
  "floor": 0,
  "offset": 5.2,
  "bottom": 0,
  "width": 1.1,
  "height": 2.15,
  "leafMaterial": "door-leaf",
  "leafColor": "#27453B",
  "condition": 0.75
}
```

See the complete [custom villa example](../examples/custom-villa.json). The renderer handles supported parametric footprints and gable/shed/flat roofs, opaque window glass, trim and doors. Arched and bay windows remain rectangular approximations; arbitrary footprints and advanced opening geometry are future work. This is not a CAD or construction drawing schema.

In the building playground click/tap a visible window or door directly (or choose it from the inspector) to freely adjust its width, height, style, horizontal offset and bottom above its storey. The editor validates that it fits and does not overlap another opening, then updates the JSON. Roof direction is a cardinal rotation, including the high side for shed roofs.

Optional `windowCounts` maps each exterior wall to an array of counts by zero-based storey (0–12 each, omitted entries use the default automatic layout). Explicit `openings` still override automatic generation. The playground changes individual façade/storey counts without overriding other façades or doors. New windows adapt to available space; invalid counts are rejected.

Optional `garageDoors` controls the automatic front-ground-storey garage port group on garages, or the wing-front ground storey on a non-garage side-wing outline: `{count:1,width:2.5,height:2.125,style:'garage-sectional'}`. Counts 0–4 are evenly centered, and exact dimensions are respected. Optional default shed/garage fixed windows are centered where possible, moved beside doors when a full-sized window fits, or omitted when no legal gap remains. Explicit window counts are still validated without silently omitting requested windows. Invalid configurations are rejected. The studio offers standard, wide-single and double sizes or custom metre dimensions. Resizing an individual opening preserves its center unless advanced positioning is explicitly applied. Corner trim follows the roof profile.

### Resizing a customized layout

When an editor changes an existing building's dimensions, call
`resizeOpeningLayout(previousRecipe, nextRecipe)` and assign its result to
`nextRecipe.openings`. The library preserves opening widths, heights, styles,
IDs and materials. Free gaps between openings scale with the wall, and a
centered entrance or centered group of garage ports stays centered. Shaped façades reserve their fixed 0.10 m edge clearance on both sides when resizing, and impossible fits still fail transactionally. Exact JSON
offsets are honored at the original size; relative positions adapt on resize.
Openings on removed storeys disappear, and new storeys receive default windows
unless the original layout was explicitly empty. If a changed outline removes a façade containing an opening, the helper throws; explicitly move/remove that opening or regenerate the layout rather than losing it silently. Impossible fits throw rather
than silently shrinking a door or window.

### Host editing and selection API

`getBuildingFacade(recipe, id)` returns a specific descriptor. `facadePoint(facade, offset, normalOffset?)` maps façade-local coordinates to building-local X/Z; `facadeCoordinates(facade, [x,z])` performs the inverse without clamping. `openingCoordinatesAtPoint(recipe, wall, [x,y,z], storey?)` returns `offset`, `bottom`, `floor` and `normalOffset`; with an explicit storey, out-of-bounds movement can be previewed before validation. Use the group’s `worldToLocal` transform for world-space raycast/drag points.

`addBuildingOpening(recipe, opening)`, `updateBuildingOpening(recipe, id, patch)`, and `removeBuildingOpening(recipe, id)` return a new validated recipe with explicit openings; unchanged records retain their IDs. `updateBuildingOpening` cannot mutate an ID or change a window into a door. The `BuildingHandle.openingObjects` map exposes the original resolved `OpeningRecipe` and group. `resolveBuildingHit(handles, object)` identifies the owning handle, optional façade and opening among several buildings. This is a geometry/selection interface only; the host controls camera, gestures, building placement, UI and persistence.

### Roof drainage

Rectangular gables have half-round gutters along both eaves and one downspout per
channel; rectangular shed roofs use the low eave. Shaped roofs use actual exposed downhill horizontal edge segments. Flat roofs remain parapet/drainage-neutral
(no exposed gutter). The material reference `surfaces.gutters` sets the finish
on both the channels and downspouts, independently of `surfaces.trim`.
Without a reference, drainage is white powder-coated metal. The playground
offers white, dark, black, zinc-grey, brown and custom color options. Drainage
geometry is illustrative, not a hydraulic sizing or building-compliance check.

### Window layouts and visual defaults

The `casement` (single), `double-casement`, `triple-casement`,
`traditional-cross`, `picture`, and `georgian` styles are distinct
parametric pane layouts. Fixed, sliding, arched and bay identifiers remain
supported; arched and bay use a rectangular baseline. The exterior model uses
a casing, stationary frame, separate sashes and mullions, recessed opaque
glazing and projecting sill. Default residential windows are up to 1.20 ×
1.50 m with at least 0.30 m of headroom under the storey top. All individual
opening widths and heights remain configurable. The standard style is double
casement.
