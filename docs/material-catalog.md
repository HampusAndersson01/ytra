# Original architectural material catalog

Thirty curated procedural material recipes, deliberately split into six groups of five. Presets are generic approximations rather than manufacturer products or copied texture images. Each recipe has editable color, physical scale/repetitions, condition, seed, roughness, metallic factor and relief. Distinct finish types matter more than changing the color five times.

| Category | ID | Visual intent |
| --- | --- | --- |
| Wall | `wall-falu-batten` | Traditional red vertical cladding with raised cover strips. |
| | `wall-painted-vertical` | Fine ochre vertical tongue-and-groove boards. |
| | `wall-horizontal-lap` | Cream lapped horizontal siding with raised overlapping edges. |
| | `wall-red-brick` | Running bond in classic Swedish brick scale. |
| | `wall-mineral-plaster` | Fine mineral render, subtle granular relief. |
| Roof | `roof-double-pan` | Concrete double-roll pan tile; two actual curved crests per tile and course overlap. |
| | `roof-single-pan` | Rounded asymmetric single-roll clay tile with overlapping courses. |
| | `roof-flat-interlock` | Staggered restrained flat interlocking concrete pans. |
| | `roof-standing-seam` | Charcoal coated steel panels with raised longitudinal folded seams. |
| | `roof-slate` | Staggered overlapping slate, subtle layered stone grain. |
| Window detail | `window-white-wood` | Smooth painted timber. |
| | `window-natural-oak` | Grain visible through a clear finish. |
| | `window-charcoal-aluminum` | Dark powder-coated aluminum, nonmetallic paint surface. |
| | `window-anodized-aluminum` | Fine brushed satin metal. |
| | `window-white-upvc` | Satin white plastic. |
| Door | `door-painted-green` | Satin painted entrance leaf. |
| | `door-oiled-oak` | Oiled wood with natural directionality. |
| | `door-vertical-timber` | Grooved vertical timber. |
| | `door-powder-coated` | Smooth coated steel. |
| | `door-composite` | Textured composite skin. |
| Glass | `glass-neutral` | Neutral, dark clear-glass appearance. |
| | `glass-blue` | Cool blue tint. |
| | `glass-bronze` | Bronze tint. |
| | `glass-green` | Green tint. |
| | `glass-frosted` | Higher roughness privacy-glass appearance. |
| Foundation | `foundation-cast` | Cast concrete. |
| | `foundation-granite` | Rough stone masonry. |
| | `foundation-lime` | Grey mineral render. |
| | `foundation-dark-brick` | Dark brick plinth. |
| | `foundation-concrete-block` | Blockwork with restrained relief. |

## Reference research

These first-party references informed generic profile shape, scale or finish. None supplied copied or downloaded pixel data, branded assets, or engineering claims:

- [Benders: concrete tile profiles](https://www.benders.se/om-oss/artikelarkiv/2014/betongpannans-form/) describes single-pan, double-pan and flat tile shape families; [double-pan product example](https://benders.se/sortiment/tak/betongtakpannor/palema/?model=020026). Our original sine-based forms approximate these families, not exact products.
- [Svenskt Trä: exterior timber cladding](https://shop.svenskttra.se/media/1264/utva-%C3%AAndiga-tra-%C3%AApaneler.pdf) for covering strips, timber board sizes and lapped profile concepts.
- [Tegelmäster: Swedish brick format](https://www.tegelmaster.se/produkter/fasadtegel/svenskt-format/) for the classic 250 × 120 × 62 mm brick; the recipe's approximate visible unit includes mortar.
- [Lindab: standing-seam profile](https://www.lindab.se/produkter/byggprodukter/plat--metaller/bandtackningsprofil-lsp/) for longitudinal folded metal panels.
- [Elitfönster: aluminum finishes](https://www.elitfonster.se/vara-produkter/tillval/kulor--yta/ytbehandling-aluminium---original-traalu/), [wood finishes](https://www.elitfonster.se/vara-produkter/tillval/kulor--yta/ytbehandling-invandigt-tra-aluminium-retro/) for painted, metal and translucent wood finishes.
- [Swedoor maintenance and construction materials](https://www.swedoor.se/getmedia/edd1abdb-73d1-4b4e-bef4-098b10b7396b/MoF_SV_2022_januari.pdf) for timber, grooved faces and aluminum door construction.
- [Pilkington tinted glass](https://www.pilkington.com/sv-SE/gbl/architectural-and-technical-glass/product-categories/solar-control/pilkington-optifloat-tint) for neutral, blue/green and bronze appearance. The Ytra glazing is opaque visual simulation, not a measurement of those products' optical performance.

## Efficient procedural roof and glass

Double/single pan tiles use continuous sine-based curved cross sections, rounded course ends and periodic per-tile pigment variation. Flat/slate profiles model separate overlapping edges; standing seam has relatively wide bays and narrow raised folds. Height/normal maps encode the relief instead of baking shadows into the albedo; detailed tessellation/displacement is appropriate at short distances; using the normal map at lower LOD avoids mesh-heavy individual tiles. Test crest shape and continuity across tile edges. A later building roof generator must integrate ridge, eave, flashing and verge geometry, silhouette detail and actual slope UV orientation (U across the roof, V up the slope).

Glazing requests an opaque `MeshPhysicalMaterial` (transmission = 0, opacity = 1, transparent = false). A shared 128 × 64 procedural sky/ground equirectangular texture adds view-dependent reflection with clearcoat, or use a scene-provided environment. The dark tinted base and optional smudging/frosted roughness suggest depth without showing internal geometry. No transparency-sort or expensive screen-space transmission rendering. The small generated environment is released only after the last dependent handle is disposed.

View the local interactive material gallery with `npm ci && npm run gallery`. The presets are generated from formulas and compact parameters, not packaged bitmaps. High-resolution map generation may still need a worker/caching; actual device performance should be measured before declaring photorealistic results.
