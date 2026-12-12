# Frontier infrastructure models

The current battery and Siege Tower use the accepted [open artillery design](siege-artillery-models.md).
The rig foreground tray is removed. Earlier siege studies below describe the preceding revisions.

> Mine and Umbrite Rig were removed from play with town refineries
> (territory-development-plan.md Phase 2). Their models and art now mark fields processed by town refineries in both
> renderers; they are no longer built separately.

Status: implementation reference

The production 3D models and **Map / Structures / Infrastructure / Identity
Review** share the same renderer factories. This phase replaces the Mine,
Harbor Exchange, Relay Beacon and Aether Tower architecture. Umbrite Rig was subsequently remodelled alongside siege installations (see below).
The fortifications, siege structures and completed Great Projects are unchanged.

| Structure | Visual identity | Preserved behavior |
|---|---|---|
| Mine | Mechanised drill gantry, extraction mouth, separation housing and material tray | Titanium loads are ingots; Crystal loads are crystalline; construction/removal clipping |
| Harbor Exchange | Customs hall, watch drum, bonded cargo, gantry crane and bollards | Connected-dock Coin effect; construction/removal clipping |
| Relay Beacon | Three nested octagonal gravity-sensing frames, suspended instrument and local field projectors | Closed frame assembly, calibration motion, fixed animation slots, disabled poses and staged construction |
| Aether Tower (`OBSERVATORY`) | Swept containment piers, energy column, moving field rings and transmission crown | Native links, clusters, cooldown/siphon badges, frozen/disabled machinery and dimmed core |
| Umbrite Rig | Enclosed drill gantry and sealed receivers on a marble platform | Retained catalogue model; no longer buildable |

Roles, names and powers come from the current shared registry, modifier
catalogue and simulation handlers, not visual inference. No capability, cost,
resource meaning or gameplay rule is changed. Relay Beacon lore now explains
a gravitational link to the Mothership's onboard AI in orbit, relayed to the
ancillaries around the beacon; the ground the relayed signal covers is
settlement reach;
see the canonical world bible §10.

`client-infrastructure/infrastructure-models.ts` owns the new merged geometry.
Mine and Harbor Exchange are routed through the existing generic overlay API;
Relay and Aether retain their dedicated overlays and native animation/network
contracts. The shared district renderer batches static architecture and its
platforms, clips staged models, dims per-instance lights and disposes resources.
Internal housing IDs are visual-only; they are not added to gameplay types or
the town-support replacement/connection catalogue.

Aether Tower retains its existing frozen construction presentation: this art
change does not introduce new staged clipping for its native field machinery.
Relay, Mine and Harbor Exchange use their existing construction/removal sites.
Relay housing and its native sensing assembly share one construction height;
rigid sensing frames remain hidden until their full height has been built.

`node scripts/generate-infrastructure-icons.mjs` projects the production meshes
into all thirteen existing overlay filenames, including Titanium/Crystal Mine
and Umbrite variants. It also writes exact menu crops. Versions on map and
menu URLs invalidate earlier art. Numbered variants currently share the same
model within each resource family; resource loads remain different.

Run client TypeScript, infrastructure/model/overlay tests and Storybook checks.
Regression coverage includes resource identity, exact SVG agreement, menu crops,
construction gates, disabled-state animation, bounded draw calls, triangle and
upload budgets, disposal and the Umbrite platform. Keep both 2D canvas assets
and true-3D models in agreement whenever any of these models changes.

## Harbour (dock quay and landing slipways)

The dock tile's quay and the slipways on its landing ground are not a built
structure, but they are drawn in the same palette as the models above
(`TOWN_COLORS`): a black-and-gold marble quay on a charcoal course with a
brass inlay (the marble finish shared with town plinths), lamp posts along
the sea edge, a glazed control office with a sensor mast, an iron-plated
pier, a powered gantry crane with cyan status strips and its cell bank,
sealed containers and an armoured troop carrier. The models are written with a
small builder (`client-map-3d-harbour/harbour-model-builder.ts`: boxes,
cylinders, domes, bands and rods in the piece's frame) in
`harbour-quay-model.ts`, `harbour-slipway-model.ts` and `harbour-props.ts`,
then merged once into one geometry per material for each piece (quay, full
slipway, shrunk slipway). A placed piece is one instance on each of its
material meshes, so added detail costs triangles, never per-tile instance
memory. The capture fire (`client-wreck-models/dock-fire-model.ts`) burns on
the same layout.

The 2D sprites `dock-overlay-{south,east,north,west}.svg` are flat
projections of the production quay turned to each facing
(`client-map-3d-harbour/harbour-overlay-svg.ts`, shared projector
`client-structure-info-catalog/mesh-projection-svg.ts`), all at one scale with
the tile centre at the sprite centre (`dock-sprite-frame.ts`). The 2D map
picks the sprite with the same `harbourFacingAt` rule that turns the 3D quay,
and the 2D capture fire places its flames by projecting the 3D fire's anchors
onto that sprite (`client-capture-aftermath/dock-fire-2d-layout.ts`). Faces
below a quarter of a square sprite unit are dropped to keep the files small.
Regenerate with `node scripts/generate-dock-overlay-icons.mjs` after changing
the models and bump `overlayAssetVersion`; regression tests fail while the
sprites disagree with the model or the scale no longer fits.
The 2D slipway glyph (`client-harbour-slipways-2d.ts`) uses the same colours.

## Rig and siege remodel (2026-12-12)

The retained Umbrite Rig now uses the refinery primitive kit: a marble platform,
an enclosed drill gantry, a captive shaft, sealed receiver drums and connected
manifolds. `client-siege-models/installation-models.ts` owns this geometry and
three military housings. These replace the old rig's separate piece draws with
merged material layers. The rig remains removed from the gameplay catalogue.

The Siege Battery sits in a marble gun emplacement with side parapets. Siege
Tower and Dread Tower use octagonal armoured casemates; the Dread Tower adds
four capacitor pylons around its reactor. Their native machinery retains aiming,
rotation modes, battle beam fading and frozen construction/fog poses. Compact
rings and restrained glow keep the architecture visible at map scale. The shared
housings stay planted while native machinery traverses in structure rotation mode.

Both renderer branches are covered. `node scripts/generate-siege-installation-icons.mjs`
regenerates each siege tier's 2D projection and all three retained rig sprites.
The 2D fortification dispatcher and build menu now distinguish the siege tiers.
The shared projection also includes grouped battery machinery. Existing gameplay
roles, progression and resources are unchanged. Lore reviewed; no canon change.

**Map / Structures / Siege Installations / Identity Review** compares the live
siege models against Umbrite refinery and weapons-factory architecture. The
existing **Map / Structures / Umbrite Rig** stories use the rebuilt retained rig.
Tests enforce footprint, height, geometry and draw budgets, exact sprite agreement,
2D tier dispatch, native aiming/animation and disposal. A renderable-position check
also covers the previously missing inner beam geometry.

The follow-up detail review adds shared chamfered armour primitives, a recessed
lathed gun bore, aligned barrel collars, trunnion bearings and inset radiator
bays. Tower service plates follow the octagonal casing's taper rather than
floating outside it. The fixed Dread crown sits below the moving rings' full
vertical envelope; its central reactor post remains connected to the core.
The rig's continuous four-turn auger is captured by a drive collar, with
orthogonal receiver plumbing, coupling flanges and valve wheels.

Battery geometry and materials now belong to each overlay instance, so an
independent preview cannot inherit another scene's environment texture or
resource disposal. Review regressions cover these assembly and ownership
issues. Each complete opaque siege model stays under 9,000 triangles and 40
material draws; merged housings remain under 6,000 triangles and the rig uses
at most six material draws. Both 2D exports and 3D models share this detail.
Lore reviewed; no canon change.
The battery carriage also sits on a raised, corbelled circular barbette, so
its traversing undercarriage clears the fixed parapet caps at every heading.
The corbel supports its outrigger feet rather than leaving them in the air.
