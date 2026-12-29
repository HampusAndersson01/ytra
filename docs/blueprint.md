# Building blueprint

The JSON recipe is an editable description of a building, independent of any host application. The minimal v1 contract is unchanged. The extended fields are validated and rendered by the initial rectangular exterior generator. See the building playground for live examples.

## Global shape

| Field | Meaning |
| --- | --- |
| `schemaVersion` | `1`, explicitly versioned. |
| `type` | `house`, `garage`, `shed`, `carport`, `accessory-dwelling`. |
| `seed` | Nonnegative safe integer; deterministic variation. |
| `width`, `depth` | Exterior dimensions in metres. |
| `floors`, `floorHeight` | Storeys (positive integer) and height in metres (default 2.7). |
| `foundationHeight` | Foundation height above ground in metres (0–2, default .32). 0 aligns doors to grade. |
| `entranceAccess` | auto, none, straight, wide, ramp. Automatic samples garage ramps and ordinary door stairs. Visual only, not a regulated accessibility design. |
| `condition` | Optional default visual weathering, 1 new, 0 heavily weathered. |
| `roof` | `type`: gable, flat or shed; `pitchDegrees` in degrees (flat = 0). Optional rotationDegrees: 0, 90, 180 or 270 (0 = ridge along width, shed high at back). |
| `materials` | Named [procedural material recipes](materials.md), applied by stable ID. |
| `surfaces` | `walls`, `roof`, `foundation`, `trim`, `gutters`, and `facades` overrides for front/back/left/right. Values refer to named material IDs. |
| `openings` | Each explicit exterior window/door. Omit for an automatic starter layout; use `[]` for intentionally no openings. |

### Named material presets

Use `getMaterialPreset(id, overrides)` to produce a complete material recipe before serializing it into the `materials` registry. The 30 presets have stable IDs and can be recolored or aged; see [material catalog](material-catalog.md). For example `getMaterialPreset("roof-double-pan", {condition: 0.6, baseColor: "#894437"})`. JSON contains the expanded recipe and does not rely on an external asset.

## Custom openings

Every opening has a stable `id`, `kind` (`window` or `door`), `style`, `wall`, zero-based `floor`, `offset`, `bottom`, `width` and `height` in metres. Offset is measured from the left edge while facing that wall from outside. `bottom` is above the floor; external doors generally use zero. Openings must fit their rectangular wall/storey and cannot overlap; touching edges are allowed, although the eventual generator may warn about clearance. Maximum 512 explicit openings per building in this initial validator.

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

See the complete [custom villa example](../examples/custom-villa.json). The baseline renderer handles rectangular dimensions and gable/shed/flat roofs, opaque window glass, trim and doors. Arched and bay windows remain rectangular approximations; custom footprints and advanced opening geometry are future work. This is not a CAD or construction drawing schema.

In the building playground select an individual opening to freely adjust its width, height, style, horizontal offset and bottom above its storey. The editor validates that it fits and does not overlap another opening, then updates the JSON. Roof direction is a cardinal rotation, including the high side for shed roofs.

Optional `windowCounts` maps each exterior wall to an array of counts by zero-based storey (0–12 each, omitted entries use the default automatic layout). Explicit `openings` still override automatic generation. The playground changes individual façade/storey counts without overriding other façades or doors. New windows adapt to available space; invalid counts are rejected.

Optional `garageDoors` controls the automatic front-ground-storey garage port group: `{count:1,width:2.5,height:2.125,style:'garage-sectional'}`. Counts 0–4 are evenly centered, and exact dimensions are respected. Invalid configurations are rejected. The studio offers standard, wide-single and double sizes or custom metre dimensions. Resizing an individual opening preserves its center unless advanced positioning is explicitly applied. Corner trim follows the roof profile.

### Resizing a customized layout

When an editor changes an existing building's dimensions, call
`resizeOpeningLayout(previousRecipe, nextRecipe)` and assign its result to
`nextRecipe.openings`. The library preserves opening widths, heights, styles,
IDs and materials. Free gaps between openings scale with the wall, and a
centered entrance or centered group of garage ports stays centered. Exact JSON
offsets are honored at the original size; relative positions adapt on resize.
Openings on removed storeys disappear, and new storeys receive default windows
unless the original layout was explicitly empty. Impossible fits throw rather
than silently shrinking a door or window.

### Roof drainage

Gable roofs have half-round gutters along both eaves and one downspout per
channel; shed roofs use the low eave. Flat roofs remain parapet/drainage-neutral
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
