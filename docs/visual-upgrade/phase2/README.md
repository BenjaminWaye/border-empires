# Phase 2: Diorama slice, first pass (2026-12-14)

Status: retired 2026-12-17; historical record of the web Diorama slice

> Retired 2026-12-17: the web slice, its Storybook stories and textures were
> deleted. The massif code the Godot mountain bake uses lives on unchanged in
> `apps/godot-client/tools/rock-source/`. Paths below are historical.

A fixed 20x20-tile coastline in the three.js client, in the picked Diorama
direction. Style reference: `../key-art/round2/3-diorama-frontier.jpg`.

- Code: `packages/client/src/client-map-3d-diorama/`
- Preview: `packages/storybook`, story `Map/Diorama/DioramaSlice`, one story per
  fixed camera (Overview, Coast, Mountains, Rivals).
- Captures here are 1600x900 from those cameras, scaled to 1400 wide.

## What is in

- One continuous sculpted ground with no tile steps; beach sloping into the sea;
  a rock massif that crests along its middle line.
- Translucent shallows over a sand bed, deepening to blue, with a foam line.
- Drifting cloud shadows on ground, water, trees and boulders (owner request).
- Dense mixed forest, copses, lone trees and boulders, all instanced.
- Ownership overlay drawn by the renderer: diagonal dashes, solid garrison fill,
  one outline on the territory edge only, never on sea or mountain, unlit so
  shadows cannot dim it.
- The game's own town, AFC and dock models, unchanged, on levelled ground.

## Mountain pass (2026-12-14, owner: "start with getting the mountains right")

- The massif is a range with a far side; it crests along its middle line, with
  spurs, crags and steep faces, not a plateau.
- Rock faces are crisp planes with fine relief in the lighting, dark seams that
  run downhill, soft shade in hollows, and grass on gentle ledges.
- A scree apron with many small stones and a few blocks spreads onto the plain.
- Mist drifts at the foot of the rock.
- Land and sea continue far past the slice so no camera sees an edge.
- Second pass, same day (owner: "still not satisfactory"): the massif is now
  carved by a droplet erosion simulation (`diorama-erosion.ts`,
  `diorama-massif.ts`), which gives branching gullies and ridges and lays
  gravel fans at the foot. Cliffs are darker than slopes and carry cracks
  that run down the face.
- Third pass, same day (owner: "you need a mask"): the massif is built from
  a few large flat-sided crags, lightly eroded, on a 24-cells-per-tile grid.
  From that grid the client bakes two mask textures (`dioramaMassifMasks`):
  lighting normal, hollowness, water flow, gravel and rock cover. The shader
  lights the rock from the baked normal, shades hollows, lays gravel where
  erosion dropped it, and adds chipped-rock shards in lighting and colour.
  Fourth pass (owner: "slab details, flat surfaces, small details; no white
  cloud at the foot"): mist removed for good; the mist in the reference is an
  artefact of the fog next to it. Rock faces are now flat slabs in three
  sizes, each with its own lean and shade, dark cracks between them, and
  pitting on the faces.
  Fifth pass (owner: "patches of different greys, some lines too much"):
  whole areas of pale, mid and dark grey; cracks thinner and broken along
  their length; sparse rubble painted into the scree; loose stones kept off
  owned land.
  Sixth pass (owner: "more lighting and other effects, more stone"): slab
  edges are chiselled so one side catches the sun; fine stone grain in the
  lighting; sunlit rock is warm, shaded rock takes the blue of the sky;
  crevices are deeper. Tried and dropped: steering the slab pattern by the
  face normal, which smeared the slabs into swirls.
- New tactic (owner: "we are not getting any closer"): what was missing is
  geometry. A dense smooth surface can only have slabs painted on it. The
  rock is now its own coarse, flat-shaded mesh (`diorama-rock.ts`): each
  face is a real plane with hard edges, triangles in one plane share a
  shade so they read as one slab, and cracks, grain and bedding are laid
  out per face so they never stretch on a cliff. The ground under it is a
  scree pedestal (`DIORAMA_ROCK_PEDESTAL`).
- Researched how studios do it (owner asked): sculpt a high-detail rock with
  flat-plane and edge-chipping brushes, slice it into strata, bake the
  sculpt into normal and cavity maps, colour from those maps (dark
  cavities, pale worn edges). Sources: 80.lv Paragon rock workflow and
  "Procedural rock generation in Houdini" breakdown; Polycount rock threads.
  Done procedurally in `diorama-rock-sculpt.ts`: strata ledges, big and
  small chipped pieces trimmed to flat planes, grooves between them, baked
  at 48 cells per tile. `diorama-rock.ts` is now a 24-cells-per-tile mesh
  displaced by the sculpt and lit and coloured from the bake. The coarse
  flat-shaded mesh of the pass before is replaced by this.
- Owner: "a wavy pattern along the rock". Cause: the strata ledges follow
  height contours, which wobble. Ledges removed (strata only tint the shade
  slightly); near-vertical rock is lit from the real mesh surface, because
  the bake, laid flat from above, smears there.
- Owner: "it looks pixelated". Cause: broken pieces met in abrupt height
  jumps, which the mesh drew as staircases. A piece's plane now fades out
  toward its edge so pieces meet in a groove; rock mesh 40 and bake 64
  cells per tile.
- Owner: "too many pebbles, too big; groups of rocks where ravines are".
  Loose rock is now placed from the erosion flow data (`dioramaRavineAt`):
  tight clumps of small stones at ravine mouths, almost none elsewhere.
- Owner: "make it AAA, 10x more realistic". Owner chose free CC0 downloads.
  Two photo-scanned PBR sets from Poly Haven live in
  `packages/client/public/textures/diorama/` (10.7 MB, licence in its
  README): `rock_face_03` on the rock, `gray_rocks` on scree. The rock is
  textured from three sides (triplanar) at two sizes, with the scan's
  normal, occlusion and roughness; the sculpt bake still drives the large
  lighting, cavities and worn edges.
- Owner: "don't hate it, don't love it; figure out what is wrong". Found:
  flat muddy light, texture too busy, gravel like static with a hard edge,
  rock not grounded. Fixed: sun lowered and strengthened (long cast
  shadows), scan contrast eased so shapes lead, cool deep shade against
  warm lit faces, dust at the rock foot, gravel softened and feathered
  into the grass. NOTE: these textures ship with the client build if this
  branch is ever merged; decide then whether to keep them in `public/`.
- Owner: "make it rise more naturally out of the ground". The ground now
  swells into foothills around the massif (`foothill` on the surface) and
  the rock mesh stands on the plain underneath, so scree and grass bank up
  over its foot unevenly. The gravel apron is narrower; grass climbs to
  the cliffs. Known: the owned corner tile nearest the rock rides the
  swell, so its outline bends slightly there.

## Does the recipe generalise? (mountain shapes test)

Owner: "is this something we can accurately generate now, for ridges that
follow the same look?" Tested with a second layout, `shapes`
(`setDioramaLayout`, stories `Shapes*`): a one-tile-wide ridge, a lone
peak, a diagonal chain, an L-shaped chain, a mountain on the coast and a
3x3 block. Captures: `shapes*.jpg`.

First run failed as feared: thin ridges were a low wall, the lone peak a
square pyramid, diagonal tiles separate blocks, all with tile-straight
edges. Fixes:

- **Spines.** Mountain tile centres are joined to every neighbouring
  mountain tile, diagonals included (`dioramaSpineAt`). Where the mountain
  is thin (few mountain tiles in the 3x3 around the spine) rock stands
  along the spine with a ragged edge and the tile squares are ignored.
  Broad blocks keep the old depth-from-edge rule, so the coast massif is
  unchanged.
- **Foothills and scree apron** for thin shapes are measured from the
  spine; the tile average is too weak to register a one-tile ridge.
- **Buried rock is not meshed**, so no thin plate of rock lies on grass.
- **Coarse far-land mesh** is sunk under the detailed ground; it was
  poking through steep foothills as flat gravel plates.

Still open before this could go in the game:

- Broad blocks still show a squarish footprint when small (see the 3x3).
- Carving is one fixed rectangle per layout. The real 450x450 map needs
  carving in chunks with seams handled; untested.
- Cost: carving the 21x22-tile shapes area took about 4.6 s in Node on
  this Mac (roughly 10 ms per tile), before the sculpt bake. Too slow to
  do while scrolling; it would need a worker, caching, or a cheaper carve.
- Snow, and mountains inside owned territory, are untried.
- Still short of the reference: its rock has photographic detail and its
  shards all run one way here; this is procedural colour and lighting only.

## Not in yet

- Cloud over unexplored land.
- The live game does not use any of this; it is only in the preview.
- Phone performance is untested.

## Measured

Headless Chrome on the development Mac at 1600x900: 60 frames per second
(capped), 63 draw calls, about 1.77 million triangles, most of them trees.

## Overnight pass toward the reference (2026-12-14, owner: "a completed demo of the reference image")

New story `Reference` frames the slice like the style reference; capture
`reference.jpg`.

- **Mountains, final pass** (owner: "still look a bit off", "bulgy mould on
  the mountain base"). Faults found against the reference: faces fluted into
  narrow vertical ribs, stretched streaks on cliffs, soft detail, pale grey
  colour, and a foothill that was a smooth lump painted with fake rock.
  Fixes: erosion droplets cut from 30 to 12 per tile so faces are broad
  planes; shades baked from above no longer apply on cliffs; a third, fine
  copy of the scan gives close-up grain; warmer, darker stone; the ground
  inside the massif is plain scanned scree (all the old painted-rock code in
  the terrain shader is gone); foothill lumps flattened.
- **Cloud bank** over unexplored land (`diorama-fog-bank.ts`,
  `dioramaUnexploredDepth`): about 900 lit puffs with dithered fading rims,
  wisps at the edge, breathing slowly. The unexplored area is the
  north-east corner, clear of every owned tile, so it cannot cover an
  ownership line. This is fog of war, not the mist at the mountain foot the
  owner ruled out.
- **Trees** (`diorama-flora.ts`): lumpy six-part broadleaf crowns lit as one
  rounded mass, five-tier conifers, dark-to-light shading, about 1.5 times
  the old size so a tree is roughly house-high. Fewer instances per tile.
  These are the slice's own scatter pieces; no game model was replaced.
- **Boulders**: angular cut shapes with the scanned rock relief; the odd
  house-sized block on unowned land only.
- **Ground**: slightly less saturated grass, sun-bleached streaks, pale
  earth patches with broken edges.

Not done, on purpose or for lack of approval:

- No game model was re-textured (the one-model test needs the owner's eye
  before going further) and no Meshy credits were spent.
- The HUD is untouched; the slice has no HUD of its own.
- The reference shows a watch tower; the slice uses the game's own town,
  AFC and dock models instead.
- Cloud rims are dithered, which shows as fine grain up close.

### Cloud rework (2026-12-15, owner: "The clouds are not close")

The ball puffs are gone. The bank is now one continuous sheet
(`diorama-fog-bank.ts`): a height field of packed round domes with pinched
blue-grey creases, lit softly from the sun side, sinking and fraying into
transparent mist at its edge. It also wraps round behind the mountain as in
the reference. It no longer casts a shadow and is one draw call.

### Beach toward the Diorama coast key art (2026-12-15, owner: "Make the beach look identical to reference")

Target: `key-art/round2/3-diorama-coast.jpg` (the frontier reference shows
only a sliver of shore). Pale smooth sand with a slightly darker wet band;
a seabed shelf about twice as wide (radius-3 land blur); pale aqua over the
sand, a broad turquoise shelf with thin sunlight nets, then deep blue; a
crisp white line at the water's edge with a thin wash behind it and faint
broken surf at the drop-off. Ground under the cloud bank is now shaded.

### Scanned ground and foliage, softer sea (2026-12-15, owner approved the free Poly Haven download)

- Two more CC0 Poly Haven scans at 1K (`leafy_grass`, `aerial_beach_01`,
  3.1 MB): scanned turf as a detail and relief layer over the painted grass
  and earth, scanned sand on the beach, and the turf scan projected onto
  tree crowns with leaf-clump light and shade.
- Sea: gentler seabed fall so turquoise fades into deep blue, soft wind
  streaks and the odd foam fleck on open water.
- Not changed: the shoreline outline (its wiggle comes from the same warp
  that places the approved mountain) and the tree shapes themselves.

### Scanned trees as baked sprites (2026-12-15, owner approved the free Poly Haven tree models)

The Poly Haven tree models are 1 to 8 million triangles each, far too heavy
to place thousands of. Instead each was rendered once in Blender from the
game's viewing angle (50 degrees, sun from the left) into a strip of four
turns (`tools/bake_tree.py`), and a tree is one camera-facing card
(`diorama-tree-sprites.ts`). The old lumpy tree meshes are kept invisible,
only to cast shadows. Limits: the lighting is baked for this camera heading,
the fir is a thin sapling, and shadows come from the old lump shapes.

Also: the shallows are now opaque from the waterline (owner: "I don't want
to see that sand under water").

### Thicker trees, rolling surf (2026-12-15, owner: "Beach and trees look weak")

- Trees: the scanned models are sparse, so `tools/bake_tree.py` now layers
  rotated copies of the same tree round one trunk (10 for the broadleaf, 9
  for the fir) with a dark core, under stronger sunlight, at 448 px a view.
  Crowns are dense and rounded and the fir is a full conifer.
- Beach: waves roll in along the shape of the coast (fronts are bands of
  water depth) with a sharp white edge and a lacy tail; lacy swash at the
  waterline; soft dappled light instead of the drawn light nets; sand in low
  dunes with a darker wet band, a broken high-water line of weed, and a
  ragged, tufted edge where grass meets sand.

### Smooth shoreline (2026-12-15, owner: "fix the shoreline")

The coast outline now comes from a bell-curve average of nearby tiles
(`coastField` in `diorama-height.ts`) on a broader, calmer bend, so the
shore is one smooth curve instead of a row of scallops. The mountain is
placed by its own lookup and did not move.

### Second comparison with the reference (2026-12-15, owner: "Check ref pic and fix")

Lighter, greyer rock and scree; brighter yellow-green grass and paler earth;
trees greener, about a quarter larger and less crowded, firs kept dark;
more house-sized boulders, now also on owned land as in the reference;
larger, softer cloud billows with gentler shading.

### Beach ledge removed (2026-12-15, owner: "Remove the ledge on the beach")

The sand used to stay at grass height and then drop to the water over a
short band, which lit as a ledge along the beach. The beach now climbs from
the water to the grass in one long gentle slope (`beachRise` in
`diorama-height.ts`). The dark weed line is removed and the wet band is paler.

### Softer waterline (2026-12-15, owner: "See how the beach touches the water")

Matched to the coast reference: the water thins to a pale sandy aqua at the
edge and fades into the sand over a hair-thin film, with one thin foam line
instead of heavy white surf bands. Rolling fronts are fainter and stay close
inshore; the wet sand band is no longer darker than the dry sand.

The wet-sand band is now wide and faint, so it no longer draws a tan line
beside the foam.

### Polish pass (2026-12-15, owner: "make this pop even more")

- Mountain: paler grey-tan rock with lighter shaded faces, close to the
  reference at last (the shade tint, not the base colour, had held it dark).
- Light: slightly stronger, warmer sun and a bluer sky fill.
- Forests: ragged edges with outlying trees instead of tile-shaped blocks;
  crowns have more light-to-shade contrast.
- Towns stand on a worn patch of bare earth.
- Sea: broad lighter reaches drift over the deep water, with soft glints.

### Leftovers fixed (2026-12-15, owner: "Fix the rest")

- Trees no longer stand on solid garrison fills or on ownership edges, so
  outlines and fills stay readable; only crowns lean over a line.
- Tree shadows are cast by shapes sized to the sprites (a wide low dome for
  the broadleaf, one full cone for the fir); the old lumpy tree meshes are gone.
- Grass a touch less vivid under the stronger sun.

## One-model re-shade test: the town (2026-12-15)

`diorama-town-reshade.ts`, off by default (story arg `townReshade`; stories
`TownBefore`, `TownAfter`, `TownAfterWide`). Geometry, silhouette and
animation are the shipped town's, and the game's own town overlay code is not
edited; one colour step is appended to its materials from outside.

A first, pale version (limestone towers on flagstone) was rejected by the
owner: "someone dropped a 3d model in a semi realistic world". The style
reference in fact keeps the town dark, navy with gold trim, standing straight
on worn earth. Second version: dark slate-blue stone with scanned rock grain,
deep navy glass, aged brass; dust at the feet of the walls; the land's cloud shadows on the town; a soft shade on the ground at
its feet (terrain, on for every view). AFC, dock and beacon are untouched
until the owner has judged the town.

Owner, same day: "maybe it is that the trees are too realistic". The tree
sprites are now drawn stylised: colour from a blurred read of the scan (big
lit and shaded clumps, no single leaves) with a rounded outline, so they sit
with the clean low-poly models. Their outlines are feathered (alpha to
coverage, so no sorting; it needs an antialiased canvas, which the game's
renderer must be checked for). This is on in every view.

Owner rule, same day: every model is a marker on the same marble base, so the
base is never re-coloured. The town's base is as shipped.

Also: the tower in the style reference is the game's relay beacon (owner), so
the shipped relay beacon model now stands in the slice at tile (9, 5), on its
own small worn patch. The earlier note that the slice lacks the reference's
watch tower is superseded. The owner judged the mountain colour close enough;
it is left as is.

## Trees rebuilt as leaf-card crowns (2026-12-15)

Owner: the blurred sprite trees "look a bit odd"; research how it is properly
done. Findings: stylised game trees are a cloud of small leaf-cluster cards on
a blob, each card billboarded in the shader, with every card's normal pointing
out from the crown's middle so the crown lights as one soft rounded volume;
the card picture is drawn, not photographed; edges use alpha to coverage.
Sources: douges.dev/blog/threejs-trees-1, simonschreibt.de (Airborn trees),
the Unreal forum thread "Stylized/Fluffy Tree style", godotshaders.com
"Stylized Fluffy Tree Leaves", lisyarus.github.io on mip-mapping alpha-tested
textures.

`diorama-leaf-card-trees.ts` does this in code, with no scans: a broadleaf is
five puffs (about 80 cards), a fir seven tiers (about 45), each with dark core
cards so the crown is never see-through. They are lit by the scene's own sun
from any camera heading and take the cloud shadows. The earlier sprite trees
stay behind the story arg `spriteTrees` (story `TreesSprites`) for comparison.
Shadows are still cast by the simple dome and cone shapes.

Cost: about 205,000 more triangles in the slice (1.65 M against 1.45 M). Six
of seven views held 60 fps; the overview read 57 in one capture. Trees do not
receive shadows from other things, as before. The cut-out edges need an
antialiased canvas.

## Mountain painted to match the trees (2026-12-15)

Owner: use the same style on the mountain as on the trees; research how.
Findings: stylised rock is big clean planes in a few tones, a light-to-dark
run from top to foot, raised edges worn pale and cracks dark from baked
curvature and cavity masks (broken up, never a plain curvature map), and no
photographic grain. Sources: 80.lv "Rock shader pipeline from ZBrush to
Unreal" and "Stylized PBR weapons workflow", Marmoset's stylised crystal
tutorial (baked maps plus gradients), the s&box cliff shader notes.

The massif already had the baked masks, so this is a shading change only
(`uRockPainted` in `diorama-rock.ts`, `uPaintedRock` in `diorama-terrain.ts`):
colour by height with broad warm and cool washes and faint beds, pale edges
and dark cavities from the sculpt bake, the scan's coarsest shadows kept only
as drawn cracks, light in three flat tones, the scan's surface bumps almost
off. The gravel apron is a soft tan wash with scattered stones instead of
scanned rubble. Shapes are unchanged. The scanned look stays behind the story
arg `scannedRock` (story `MountainsScanned`).

Frame rate in this capture run: coast and rivals 60, mountains, close and
reference 56 to 59, overview 52. The scanned-rock comparison read 56 too, so
the dip is the leaf-card trees (or the machine), not the rock.

## Whole-frame pass and the game's storm fog (2026-12-15)

Owner: the slice was not good enough element by element; do one pass on the
whole frame. And unexplored land cannot be white cloud: use what the game
uses today, the dark etched storm cloud with the golden border.

- **Unexplored land** is now the shipped storm layer itself
  (`client-map-3d-unexplored-storm`, through `diorama-storm.ts`, which only
  tells it which slice tiles are unexplored). The white cloud deck stays
  behind the story arg `whiteClouds`. Trees and stones no longer stand in
  unexplored land. Not done: the shipped layer also presses hills and clips
  features under the storm on the game's own materials; the slice's materials
  are not wired to that, so a mountain in unexplored land would poke through.
- **Ground**: with the painted style, the scanned turf and beach are only a
  faint texture under the painted colour, and their bumps are turned down.
- **Trees**: crowns are shaded more strongly and lit from above as well as
  from the sun, broadleaves are a deeper green, both kinds have trunks, and
  the card counts are lower (about 55 and 35 per tree).
- **Mountain**: drawn cracks are fewer and fainter so the big planes read;
  the gravel apron has light and dark washes.

Frame rate: every view 60 fps except the overview at 53.

## Board-game logic: polished pieces, fog as a mass, walled territory (2026-12-15)

A second agent judged the slice four styles, not one (cartoon landscape,
semi-realistic mountain, dark glossy buildings, flat unlit graphics). The
owner's answers set the rules:

- **Buildings are chess pieces.** They stay polished and dark, as shipped,
  on their shared marble base. The matte town re-shade test is shelved (still
  behind `townReshade`, off).
- **The storm fog must make sense on the board**: an unformed mass that
  follows the terrain partly. `diorama-storm-drape.ts`: the fog's surface
  rises by half the height of what it hides, with soft lumps of its own, and
  real ground and rock sink under it (to about a fifth of their height two
  tiles in), so a mountain at the fog's edge rises out of it and one deep
  inside is only a swelling. The shipped storm sheet is draped on that
  surface and lit by the scene's sun (`diorama-storm.ts`; the shipped shader
  is patched for the slice only, the game's files are untouched). The slice's
  unexplored area now takes in the mountain's east end to show it.
  Not done: the fog casts and receives no shadow, and the brass edge still
  runs at ground level where the fog meets a slope.
- **Territory, trial: one kind, inside a wall.** Owned and garrisoned land
  both show diagonal dashes; the solid outline is a low polished wall with a
  post at each tile corner in the owner's colour, lit and casting shadow
  (`diorama-territory-wall.ts`). This departs from the brief's "garrisoned is
  a solid saturated fill" at the owner's suggestion; the earlier look stays
  behind the story arg `flatTerritory`. Open: garrisoned tiles are no longer
  told apart on the map.

Lore reviewed: `docs/lore/galactic-lore.md` does not describe unexplored land
as nanobots or an unformed mass; no canon change was made here.

Frame rate: all six main views 59 to 60 fps.

## Reach line beside the territory wall (2026-12-15)

The first wall (a line with a post at every tile corner) looked like the
game's reach border, the Aether Survey Line: pylons joined by a line in the
owner's colour. Reach is where an empire may expand; territory is what it
holds; the two often run close together.

- The slice now draws the reach border with the game's own overlay
  (`diorama-reach.ts` calls `createReachOverlay3D` and the shipped boundary
  trace; no game file changed). Reach in the slice is a stand-in: land within
  about five tiles of an empire's town, dock, AFC or beacon. Off with the
  story arg `hideReach`.
- The wall lost its posts and is lower and broader: one solid polished curb.
  Only the reach has pylons and glow.

Frame rate: 60 fps in five views, 53 in the overview (it was 59 before the
reach line). The reach overlay adds draw calls (80 to about 430 to 445 in the
wide views), as it does in the game.

## All land in reach shown as owned; wall only, no dashes (2026-12-15)

Owner: tiles within reach should come up as owned too ("otherwise it is hell
to fill all the gaps"), and the dash effect can go entirely.

- The slice's default now draws one border per empire: the solid wall round
  everything it holds or has in reach (`dioramaHeldOrReachOwnerAt`). No
  dashes, no fill, no separate reach line. Land inside is clean ground.
- Comparison args: `reachSeparate` (dashes inside the wall, reach as the
  game's glowing line), `flatTerritory` (the original dashes and solid fill).
- This is a picture of the idea only. Whether land in reach actually becomes
  owned is a rule change in the simulation (frontier, settling, defence,
  income); nothing in the game's rules was changed or checked here.
- Open: with no fill, nothing tells settled from unsettled or garrisoned
  land, and two empires' walls run side by side where their reach meets.

Frame rate: 60 fps in five views, 54 in the overview.

## No territory walls: signal line for reach, settled glow for garrisons (2026-12-15)

Owner: not two wall heights, and a territory wall means several walls inside
one territory (a fort wall and this one). Look at the lore.

Lore (`docs/lore/galactic-lore.md` section 10): reach is the ground a Relay
Beacon's signal covers, where the House's ancillaries can take its orders;
garrisoned ground is ground its levies hold. Neither is a wall. Walls in this
world are forts. So the slice's default is now:

- **Reach** (all land the House may use): the game's own glowing signal line
  with pylons round it (`diorama-reach.ts`), clean ground inside. No dashes.
- **Garrisoned land**: the game's own settled look (`client-settled-edge-glow`
  values: owner colour 0.85 at the rim fading to 0.35 inside, thin darker
  boundary line), drawn by `diorama-ownership.ts`.
- **No territory wall.** The wall trial is kept behind `walledTerritory`, the
  original dashes and fill behind `flatTerritory`.

Lore reviewed; no canon change. Open: the garrison glow is a flat unlit
colour on the ground, the kind of mark the style review called out; on the
slice's 3x3 garrison blocks it is nearly all rim.

Frame rate: 60 fps in five views, 56 in the overview.

## Territory as the live game draws it today (2026-12-15)

Owner: "let's just have it like it works today", then move on to other
things. The slice's default territory now copies the live true-3D map's
values: frontier is diagonal stripes over a faint wash
(`DEFAULT_FRONTIER_HATCH`, 4 pairs a tile, 0.55 on 0.1, no outline), settled
land is the edge glow (`DEFAULT_SETTLED_EDGE_GLOW`), and reach is the game's
signal line. The territory experiments are closed; `walledTerritory` and
`flatTerritory` remain as story args only.

Frame rate: 60 fps in five views, 53 in the overview.

## Stripes across reach; fog shape, sea and mountain pass (2026-12-15)

- **Territory**: all land in reach that is not garrisoned carries the
  frontier stripes (owner: "all the territory inside reach that isn't
  garrisoned should be marked"). Display only; no rule was changed.
- **Fog**: at its edge the sheet now lies on the slope, so the brass border
  climbs the mountain instead of vanishing behind it; deeper in it sags to
  0.6 of the hidden height. Its own lumps are about twice as tall and its
  high parts are lighter, so the mass reads from the overview. Still no cast
  or received shadow.
- **Sea**: open water desaturated by about a third (shallows unchanged).
- **Mountain**: rock and gravel foot shifted a little warmer, toward the
  land's sand.
- **Frame rate**: 59 to 60 fps this run. The overview has read 53 to 59
  across runs since the reach line went in; its cost is the shipped
  overlay's draw calls (80 to about 430), which the slice does not change.

## Fog shadows, the living map, and clean-up before the verdict (2026-12-15)

- **Framing (owner)**: we are looking at a map. The player is a general on a
  ship coordinating the House's Ancillary armies on this living map. Written
  into `docs/lore/galactic-lore.md` ("The living map"): buildings are polished
  markers on it, and uncharted ground is a dark unshaped mass edged in brass.
- **Fog shadows**: the mountain (and any taller swell of fog) now shades the
  fog behind it, worked out once per vertex along the sun's direction
  (`shadeSheet` in `diorama-storm.ts`). The solid part of the fog also casts
  a shadow onto the land beside it through an unseen caster mesh; the fog is
  low there, so that shadow is slight.
- **Shelved experiments deleted**: the matte town re-shade, the sprite trees,
  the white cloud deck, the territory wall and the old dashes-and-fill
  territory, with their story args and stories. The slice has one look and
  one option left (`hideReach`). Stories: six main views, Town, Trees, and
  the five mountain shape sheets. Left in place: the rock and ground shaders
  still carry their scanned-texture branch behind a uniform now fixed to the
  painted look. Earlier captures of removed stories stay in this folder as a
  record.

Frame rate: 60 fps in six views, 52 in the overview (the reach overlay's
draw calls, as noted above).

## Fixes after the owner's look (2026-12-15)

- **Blocky shadow under the fog**: the unseen shadow-caster mesh threw
  tile-sized dark blocks on the land along the fog's edge. Removed; the fog
  casts no shadow on the land.
- **Shadow on the fog**: was blotchy (nearest-vertex lookups). Now marched
  in half steps over a bilinear height field, with a wide falloff and a
  blur, at lower strength.
- **Mountain breaking through the fog**: the fog is laid over the highest
  rock within 0.16 tiles of each vertex with more clearance, and the ground
  starts sinking sooner past the fog's edge.
- **Territory marks painted over the towns**: the marks sat 0.022 above the
  ground, above the top of a town's marble base (0.016). They now sit at the
  game's own 0.012, without polygon offset.

## Marks cut away over town bases; independent review (2026-12-15)

- Lowering the marks to 0.012 cleared the top of the town's base but still
  tinted its brass band and flared wall, which sit below the top. The marks
  are now cut away over each town base's octagonal footprint
  (`TOWN_BASE_CUT` in `diorama-ownership.ts`), so nothing is painted on a
  marker.
- An independent agent reviewed the eight views against the style
  reference. Verdict: not one style yet. Its ranked problems: territory
  stripes swamp the ground; fog reads as flat brown; garrison glow is an
  opaque carpet; shadows long, hard and near black; reach line too bright
  and thick; small artefacts (a ring on the ground right of the beacon, the
  town's steam puffs reading as debug shapes); ground too smooth and too
  saturated; deep sea a flat cobalt slab. It would leave alone: mountain,
  boulders, shore foam, building materials, the town's marble base, forest
  massing. Several of its fixes touch owner decisions (the live game's
  territory marks, model sizes), so none were applied without the owner.

## Charcoal fog on the real ground; shadows, grass, deep sea (2026-12-15)

Owner, after the independent review:

- **Fog**: charcoal (neutral dark grey) cloud instead of the game's
  brass-brown, slice only; the brass edge and lantern glow keep the game's
  colours. No invented lumps, and the land under it is no longer sunk: the
  fog is a skin over the real ground, so its only relief is the land's.
  Consequence to decide before rollout: a mountain in unexplored land shows
  its shape through the fog.
- **Shadows** (review item 4): sun raised from about 35 to about 50 degrees,
  softer edge, more and bluer sky light, so shadows are shorter and no
  longer near black. This is the story's lighting, not the game's.
- **Ground** (item 7): a third of the grass's saturation taken out, toward
  olive; two finer sizes of mottle; bare earth breaks into the turf along a
  ragged edge. Broadleaf crowns a little less lime.
- **Deep sea** (item 8): darker, less saturated blue (#1f4e7a); hard streaks
  and glints cut back in favour of a slow broad swell. The shelf-to-deep
  edge still follows baked depth, not distance to shore.
- The "ring on the ground right of the beacon" the review flagged is the
  shadow of the beacon's own mirror frame, not an artefact.

## Lighting test: is the gap to the reference lighting? (2026-12-15)

Owner asked whether Godot would reach the reference more easily. Godot's
advantage is built-in soft lighting, so the test adds the three.js
equivalents to the slice as a switchable post-process
(`packages/storybook/src/map/diorama/diorama-soft-light.ts`, stories
`*-lit`): ground-truth ambient occlusion for soft contact shadow, plus a
faint glow, on a 4x multisampled HDR target.

- **Result: the picture barely changes.** Compare `reference.jpg` with
  `reference-lit.jpg` and `town.jpg` with `town-lit.jpg`: a little more
  depth between tree crowns and at the foot of buildings, nothing that moves
  the slice toward the reference. The gap is content (sculpt, paint, shapes,
  colour), not engine lighting.
- **Cost on this desktop:** reference view 52 to 41 fps, overview to 37;
  close views hold 60.
- See-through sheets (fog, sea, territory marks) have to be kept out of the
  occlusion pass or they count as solid and bury the land.
- Not adopted; left in as a story switch for comparison only.
