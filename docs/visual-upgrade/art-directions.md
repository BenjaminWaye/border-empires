# Border Empires — three art directions

Status: first round, superseded for comparison by [art-directions-2.md](art-directions-2.md) (2026-12-14). Shared rules and acceptance checklist below still apply. Nothing here is canon or built.
Lore reviewed ([world bible](../lore/galactic-lore.md)); no canon change proposed.

Three different bets, not three grades of one idea:

| | A. The Court's Survey | B. The Prize World | C. Last Light | D. The Command Table |
|---|---|---|---|---|
| The world is… | a living survey chart | a lush painted diorama | a frontier at dusk, lit by its machines | the commander's painted relief board aboard the Mothership |
| Palette logic | warm paper, low chroma; colour belongs to the Houses | full natural colour, warm/cool complement | cold neutral ground, colour only from light sources | mid-value gouache, moderate chroma; darks belong to the pieces, peak colour to the Houses |
| Shape language | line: contours, hachures, terraces | mass: rounded clumps, soft folds | strata: long horizontals, hard rim-lit silhouettes | relief: smooth modelled swells, a few fine chart lines |
| Lighting | flat, high-key, almost shadowless | golden afternoon, violet shadows | sun on the horizon, long shadows, lamps on | steady overhead room light, short soft shadows, no time of day |
| Cheapest on phones | yes | mid | mid (needs bloom substitute) | low to mid (no bloom, shadow map optional; needs smooth relief mesh) |

None of them is a polish of the three rejected looks (noisy procedural, flat
faceted, photo-scanned). The "What it is NOT" bullets of each say how to tell.

## What the live game looks like today (staging, 2026-12-14)

Seen in the browser, beyond the reference images:

- Terrain is flat per-tile colour: olive grass, mustard sand, a stair-stepped
  biome edge on the square grid. Mountains are near-black charcoal spikes and
  are the darkest, heaviest thing on screen, heavier than the navy models.
- Fog of war is a sepia-brown cloud with a glowing amber rim around surveyed
  land; water darkens to almost black under it.
- Own border is a thick, glowing cream-yellow line; rival land is tinted in the
  rival colour, so a green House on green grass nearly disappears.
- Place names float as dark plaques with gold serif caps; zoomed out, the map
  already reads as a labelled chart.
- Support structures are pale grey boxes with cyan strips, lighter than the
  navy-brass AFC and towns.

Rules shared by all three directions:

- **Overlay casing.** Every ownership outline and dash is drawn as owner colour
  plus a thin casing line (dark or light, set per direction). This is what
  makes 8+ colours survive on any ground, including green on grass.
- **Value slots.** Terrain owns the mid values; models own the darks plus brass
  highlights; overlays own peak saturation. Mountains must never be darker than
  the navy models.
- **Scale.** Ground detail is drawn at the size of fields, hedges and tree
  crowns seen from the air. No blade, pebble or leaf is ever resolvable.
- **Models.** Geometry and silhouettes are untouched. Only textures, shader
  response and what the terrain does under them change.
- **Models sit on the ground (owner rule, 2026-12-14).** No model, tree or
  structure may sink into or be cut by the terrain. The whole base is visible
  and rests on the surface; terrain is flattened under a footprint if needed.
- **Ownership lines are never covered (owner rule, 2026-12-14).** Dashes,
  outlines and garrison fill are drawn over every ground feature: fields,
  hedges, paths, sand, forest floor, shadows. Only models and tree crowns
  standing on a tile may overlap them. A dash pattern with gaps where the
  ground changes is a defect.
- **Solid lines only at territory edges (owner rule, 2026-12-14).** Inside
  owned land the only line work is the dashes. The solid outline runs round
  the perimeter of a territory and nowhere else. Ground features that read as
  solid lines (hedges, paths, field edges, contour ink, tile seams) are
  suppressed or strongly subdued under owned land so they cannot be mistaken
  for a border. This bears hardest on direction B's hedged fields.

- **Ground detail never looks like a resource (owner rule, 2026-12-14).**
  Farms and fish are food resources on specific tiles. Painted fields, crop
  rows, orchards, herds or fishing boats on ordinary land or sea would tell the
  player there is food where there is none. Fields appear only on tiles that
  hold the farm resource. Ordinary terrain gets its life from tone, relief,
  water and motion, not from objects that read as something to harvest. This
  overrides direction B's "field patchwork" grass and its "land without fields
  reads as empty" line.

### Acceptance checklist (owner, 2026-12-14)

Any image or screenshot shown to the owner is checked against every line
below first. One miss means it is not shown as a candidate.

Ownership overlay
- Fill is flat on the ground. Never a raised block, box or slab with sides.
- Owned land is short straight diagonal dashes with gaps. Not continuous
  stripes, not wavy lines, not cross-hatch, not two dash styles in one image.
- One dash direction, weight and spacing across the whole territory.
- Dashes stop at the outline. None outside the territory.
- Dashes are never dimmed or hidden by shadows, fields, paths or terrain colour.
- Exactly one solid outline per territory, on its outer edge. No inner steps,
  no small boxes, no outline round a mountain or tile inside the territory, no
  doubled outline.
- Nothing else in the picture reads as a solid border line inside owned land.

Models and props
- Every building, tower and tree stands on the surface with its base visible.
  None in a pit, half-buried, cut by terrain or flattened into a blob.
- Buildings keep the game model's geometry and silhouette. None added, removed,
  merged or redesigned.
- Mountains sit on the ground, not on a vertical-walled plinth.

Frame
- No UI, text, minimap, table rim or leftover source debris.

---

## A. The Court's Survey

**Pitch.** The world is the Court's own survey chart brought to life: inked
relief and watercolour washes on warm paper, with the Houses' machines standing
on it like gilt instruments.

### Lore grounding

- §10 "Charting the land": "The Court's survey charts name every notable
  island, waste and ice field"; "From high above, the charts also write each
  House's name across its heartland". The game already draws these names.
- §12 orbital drop clearance: an AFC lands on "any ground the expedition has
  surveyed". Surveyed versus unsurveyed is already how the fiction describes
  fog of war.
- §11: the House commands from a Mothership in orbit; the player's view is the
  command view, a chart, not a walk through the land.
- §10 beacon: "precision gravity sensors", "calibration blocks, brass edge
  inlays". The models are instruments; a chart is where instruments sit.

### Palette

| Name | Hex | Role |
|---|---|---|
| Meadow wash | `#A9B07C` | grass |
| Canopy ink-green | `#5F7350` | forest |
| Vellum sand | `#DCC79A` | sand |
| Sepia stone | `#8C7B66` | rock |
| Paper white | `#F1EAD8` | snow |
| Shoal wash | `#9DBDB4` | shallow water |
| Chart blue | `#4D7186` | deep water |
| Iron-gall ink | `#3A2E26` | shadow tint, all line work |
| Lamp cream | `#FFF3D6` | sun tint |
| Gilt | `#C8A24A` | accent (brass, names, own border) |
| Unsurveyed | `#6B5A45` | fog of war |

### Shape language

Line carries form. Height is shown by ink contour lines and short hachure
strokes on slopes; hills are gentle terraces, mountains are stacked contour
shelves with a paper-white cap. Coasts get two or three parallel "water lines"
fading seaward. Forests are rows of small rounded tree signs. Nothing is noisy:
between the lines the paper is calm.

### Material rules

- **Terrain.** Matte watercolour wash per biome with soft pigment pooling at
  the edges. A faint paper grain, fixed in world space, sits over everything.
- **Water.** Flat wash, darker with depth, inked water lines at the coast, no
  reflection, a very slow drift of the lines.
- **Vegetation.** Existing forest models get the canopy colour and a single
  ink shade on the lee side; grass is stipple marks in the wash.
- **Existing models.** Navy is re-shaded as blue-black ink with a two-step
  shade; brass as gilt with one hard highlight; cyan strips stay emissive.
  A thin ink contact line grounds each model. They read as gilded pieces set
  on the chart, which is what a House's instruments are to the Court.
- **Biome borders.** A wet-edge bleed: the two washes overlap in an irregular
  band about a fifth of a tile wide, with a darker pigment line where they
  meet. It hides the square stair-step without geometry.

### Lighting mood

Conventional map light from the upper left, about 55° high, used only to pick
which slopes get hachures. High-key and nearly shadowless; models cast a short
soft sepia shadow. No atmospheric haze. Fog of war stays sepia, as blank
unsurveyed vellum, with the existing amber rim. No time of day.

### Overlay readability

The strongest of the three: the ground is low-chroma paper, so every House
colour reads as map colouring. Dashes are owner colour with an iron-gall
casing; garrison fill is a flat opaque wash of the owner colour with terrain
line work still visible through it at low strength. Pale owner colours
(yellow, lime) rely on the ink casing. Contour ink is dropped inside garrison
fills so it never fights the dashes.

### Technical approach and biggest risk

One shader, no shadow map required. Biome wash from the tile data texture,
contours and hachures computed from height and slope in world space, a single
tiling paper-grain texture and a small set of AI-generated wash-edge masks.
Models use a toon ramp. Cheapest of the three on phones.

**Biggest risk:** it reads as a map, not as a place. That is the furthest from
the Anno/Civ 7 aspiration, and close-up views may feel empty. It also needs
line work that stays stable when the camera moves; shimmering hachures would
kill it.

### Touchstones (mood only)

- Civilization VI's hand-drawn map for unexplored land.
- The Dufour map of Switzerland (hachured relief).
- Sable (ink line over calm colour in 3D).

### What it is NOT

- Not a flat-shaded faceted mesh in beige: if you can see polygons instead of
  drawn lines, it is the rejected stylised look.
- Not a parchment texture pasted over 3D terrain with stains, burnt edges or
  fantasy-map clichés (compass roses, sea monsters).
- Not grey or dull: the washes are clean and the gilt and House colours are
  vivid against them.

---

## B. The Prize World

**Pitch.** A lush, hand-painted world worth fighting over: soft gouache hills,
tended fields and bright shallows, shown at its best for the audience in the
Core, with dark House machinery landed in the middle of it.

### Lore grounding

- §2: the campaigns are "the Planetary Games, a spectacle for the people of
  the Core". The world is shown as a prize, and should look like one.
- §11 "Coin and local production": "farmland feeds people, coasts carry trade,
  mountains yield ore, arid ground yields salvage". Each biome is a livelihood
  and should look worked and valuable.
- §11: Cultivation Estates grow "in warm, wet grassland and marsh"; Farm Plots
  are "kitchen beds on plain ground beside the town".
- §2 and §4: frontier towns run on "plain machinery"; the AFC is "the House's
  imported industrial seed" (§12). Dark navy and brass arriving on a green
  world is the story, not a clash to hide.
- §10 harbour: "Polished black stone quay veined with gold, brass inlay".

### Palette

| Name | Hex | Role |
|---|---|---|
| Pasture | `#7FA650` | grass |
| Deepwood | `#2F5B3C` | forest |
| Strand | `#E3CE98` | sand |
| Warm granite | `#8E867C` | rock |
| High snow | `#F4F6F2` | snow |
| Lagoon | `#3FB6A8` | shallow water |
| Sound blue | `#14506E` | deep water |
| Violet shade | `#4A4570` | shadow tint |
| Afternoon gold | `#FFE2A8` | sun tint |
| Brass | `#D9A441` | accent |
| Tilled umber | `#8A6A45` | fields, paths, bare earth |
| Marsh teal-green | `#5E8F74` | marsh and wet grassland |

### Shape language

Mass and softness. Hills are rounded folds, forests are clumped crowns that
read as one canopy with a scalloped edge, mountains are chunky rounded-plane
massifs with painted snow fields, never spikes. Fields, hedgerows and paths
give the grass a human-scale pattern sized to the town models.

### Material rules

- **Terrain.** Hand-painted tiling textures with visible broad brush strokes
  and no photographic detail, plus a large-scale colour drift so no repeat is
  seen from far out. Grass is a field patchwork: two or three greens with
  hedge lines.
- **Water.** Painted depth gradient from lagoon to sound blue, a soft foam
  line at the shore, gentle animated highlights, no realistic waves.
- **Vegetation.** Existing forest models take a gradient from sunlit
  yellow-green crown to violet-green base; a painted undergrowth ring on the
  ground ties them down.
- **Existing models.** Kept dark navy and brass, with painted edge highlights,
  a warm sun side and a violet shade side so they belong to the same light.
  Under each, the terrain shows a pale stone apron and worn earth (the beacon's
  "pale stone platform", the AFC site that "stays clear of other buildings"),
  with painted contact shadow.
- **Biome borders.** Height-blended and painted: sand creeps into grass along
  low ground, forest edges break into scattered trees. The transition band is
  about half a tile and follows a painted mask, never the square grid.

### Lighting mood

Late afternoon, sun about 35° above the horizon from the south-west. Warm
light, violet-blue shadows, baked ambient occlusion in folds and under tree
lines. A light warm haze toward the far edge of the view. Fog of war as a warm
cloud bank, keeping the existing amber rim.

### Overlay readability

The hardest of the three, because the ground is saturated green and blue.
Rules: terrain saturation is capped (no pure greens) and drops by a further
quarter under any owned tile; dashes and outlines carry a cream casing so
green, teal and blue Houses separate from grass and water; garrison fill is an
opaque matte coat at high strength with only terrain shading showing through.
Every candidate terrain texture is tested with all owner colours on it before
it is accepted.

### Technical approach and biggest risk

AI-generated hand-painted tiling textures (512–1024 px), blended by the tile
data texture with painted blend masks; baked AO and large-scale colour drift
in vertex colours or a low-resolution map; one directional shadow map on
capable devices and blob contact shadows on the rest; mild colour grade, no
other post-processing.

**Biggest risk:** consistency of AI-painted textures. A set that mixes brush
sizes, or drifts toward photo detail, becomes the rejected photo-scanned look
with a filter. It needs one fixed style reference, a strict accept/reject
check, and the most texture memory of the three.

### Touchstones (mood only)

- Anno 1800 (the worked, valuable island).
- Civilization VII (terrain as painted diorama).
- Kazuo Oga's gouache backgrounds.

### What it is NOT

- Not photographic: no scanned grass, gravel or rock detail, no realistic PBR
  ground; brush strokes must be visible at mid zoom.
- Not neon or candy-coloured: if the grass is brighter than a House colour, it
  is off-brief.
- Not a wilderness: land without fields, paths or hedges reads as empty
  procedural terrain, the first rejected look.

---

## C. Last Light

**Pitch.** The frontier in the last minutes of daylight: a cold, quiet, ash-pale
land under a low amber sun, where the only strong colour comes from lamps,
cyan signal strips, brass catching the light and the Houses' claims.

### Lore grounding

- §4: "the Court purges the world: it strips away the government"; the
  Insurgents are what survived. This is an occupied world, not a garden.
- §2: the Court is "a dictatorship forged in the war"; the Games exist so
  "nobody is looking at the dictatorship at home".
- §10 "Battle damage": "furrows of fused dark glass, glassed pits and charred
  earth… glowing and smoking at first"; forests left as "blackened, beam-cut
  trunks". Glow on dark ground is canon.
- §10 harbour: "lamp posts", "cyan status strips (signal lamps, not
  aether-work)", "A beacon at the pier head"; §11 maglev: "The cyan lights are
  induction coils"; beacon: "restrained status lights"; scout drone: "Running
  lights on over House ground, dark past the border".
- §11 Umbrite rounds: "violet-cored rounds in an orange glow".

### Palette

| Name | Hex | Role |
|---|---|---|
| Sage ash | `#7E8B6E` | grass |
| Pine slate | `#34493F` | forest |
| Pale dune | `#B9AA8C` | sand |
| Basalt blue | `#5A6470` | rock |
| Dusk snow | `#D8DEE6` | snow |
| Tin water | `#6F97A0` | shallow water |
| Night sound | `#18303F` | deep water |
| Teal shade | `#1F3A44` | shadow tint |
| Low amber | `#FFB56B` | sun tint |
| Signal cyan | `#4FE3E6` | accent (status strips, coils) |
| Lamp brass | `#E0A84A` | second accent (windows, brass rim light) |

### Shape language

Long horizontals and hard silhouettes. Terrain is laid in broad smooth strata
with clean ridge lines that catch a thin rim of amber; mountains are layered
slabs, not spikes and not facets. Forests are dense dark bands with a lit top
edge. Small points of light mark everything that is inhabited or working.

### Material rules

- **Terrain.** Smooth gradient shading with a restrained hand-painted tiling
  texture for large forms only; ground is kept pale and desaturated so dark
  models stand out on it. Low ground holds thin mist.
- **Water.** Dark and calm with one broad amber sun streak and a pale tin
  shallows band; no wave detail.
- **Vegetation.** Existing forest models nearly monochrome pine slate with an
  amber rim on the sunward edge.
- **Existing models.** This is the direction they were built for: navy stays
  dark, brass takes a strong amber rim highlight, cyan strips and windows are
  emissive and cast a small pool of light on the ground texture. Towns get a
  warm lamp glow at their base.
- **Biome borders.** Blend by value, not hue: a soft mist-like gradient about
  half a tile wide, with ridge lines breaking it up.

### Lighting mood

Sun 10–12° above the horizon, amber, from the west; very long teal shadows.
Cool ambient from a clear dusk sky. Thin ground mist in valleys and on water.
Fog of war as a dark storm bank with the existing amber rim reading as its lit
edge. The scene is dusk, not night: ground luminance stays in the middle range.

### Overlay readability

House colours are the only saturated hues on a near-neutral ground, so all of
them read, and overlays are drawn lightly emissive so they look like projected
claims. Dashes carry a dark teal casing; dark owner colours (navy, purple,
maroon) are lifted in brightness for the map and get a pale inner line.
Garrison fill is a solid, slightly emissive coat. Orange and yellow Houses are
checked against the sun streak and lamp glow, which are kept small and warm
white-amber to avoid confusion.

### Technical approach and biggest risk

Gradient and rim terms in the terrain shader, a baked long-shadow and AO map
per terrain chunk (the sun never moves), emissive masks on existing model
textures, light pools as additive decals, height fog in the shader. Glow is
additive sprites by default, with half-resolution bloom only on capable
devices. Few textures; memory is low.

**Biggest risk:** darkness. A dim world behind a dark HUD on a phone outdoors
is unreadable, and the long shadows can hide tiles. It only works if the
ground stays mid-value and shadows stay translucent; pushed darker it fails.
Second risk: it is the least "pleasant garden" of the three for a 30-day game.

### Touchstones (mood only)

- Simon Stålenhag's paintings (machines in a quiet dusk landscape).
- Frostpunk (warm lights as the only life in a cold scene).
- Dune (2021), the dusk exteriors.

### What it is NOT

- Not night and not black: if terrain is darker than the navy models, or the
  HUD panels merge with the map, it is off-brief.
- Not cyberpunk: no neon grids, no purple-pink haze, no glow on anything that
  is not a lamp, signal strip, beam scar or House claim.
- Not grimdark or ruined: the land is quiet and intact except where the game's
  own battle damage applies.

---

## D. The Command Table

Added 2026-12-14 at the owner's request, after A, B and C.

**Pitch.** The player looks down at the House commander's great map board
aboard the Mothership: a hand-painted relief model of the world, with the
House's machines standing on it as solid navy-and-brass miniature pieces, under
steady command-deck light.

### Lore grounding

- §11 "Landings": the House "arrives in its **Mothership**, which stays in
  orbit for the whole contest. The Mothership's onboard AI coordinates the
  House's ancillaries and fabrication." The commander never walks the land;
  a board on the command deck is the honest picture of where the player sits.
- §10: the beacon "receives the AI's command stream through modulated
  gravitational waves" and relays it. Orders go down from orbit; the board is
  where they are decided.
- §10 "Charting the land": "The Court's survey charts name every notable
  island, waste and ice field"; "From high above, the charts also write each
  House's name across its heartland". The board is that chart given relief.
- §12 orbital drop clearance: an AFC lands on "any ground the expedition has
  surveyed". Surveyed ground is formed and painted; unsurveyed ground is not.
- §4 "Surviving relic installations": relic families include "fabrication
  coordinators, nanofabrication reserves" and "survey arrays", and a relic may
  hold "a nanofabricator's material". Nanofabrication exists in this world, as
  Concordance relic technology.
- §10 beacon ("calibration blocks, brass edge inlays", "restrained status
  lights") and harbour ("Polished black stone quay veined with gold, brass
  inlay", "cyan status strips"). The models are already dark lacquer, brass
  and small lights; as board pieces they need no change.

**New detail, not canon.** "The command board is formed by a fabricator swarm"
(nanobots that take the physical shape of the map and of the pieces) was
proposed by the owner on 2026-12-14. The lore does not say the Mothership has a
command board, nor that a House owns a swarm: canon nanofabrication is relic
equipment (§4), and the Mothership's AI "coordinates ... fabrication" (§11)
without saying how. If this direction is chosen, both points must be added to
`docs/lore/galactic-lore.md` in the same branch. The lore files are untouched
by this proposal.

### Palette

| Name | Hex | Role |
|---|---|---|
| Board meadow | `#8FA864` | grass |
| Model pine | `#466B4C` | forest |
| Biscuit sand | `#CDB486` | sand |
| Modelled stone | `#857C74` | rock |
| Gesso snow | `#EEF0EA` | snow |
| Glaze shoal | `#6FB3AE` | shallow water |
| Sounding blue | `#2A5F7C` | deep water |
| Deck shade | `#3D4658` | shadow tint, fine line work, overlay casing |
| Deck lamp | `#FFF1DC` | light tint (warm key) |
| Piece brass | `#CFA348` | accent (brass, own-House marks) |
| Navy lacquer | `#1B2740` | body colour of the pieces; nothing in the terrain goes this dark |
| Swarm at rest | `#2B2E34` | unsurveyed board (fog of war) |

Richer than A's paper washes, a clear step calmer than B's greens and lagoon.
All terrain sits in the middle values so navy pieces and House colours carry
the extremes.

### Shape language

Relief. Height is real and sculpted, as on a museum terrain model: hills are
smooth swells, mountains are rounded, modelled massifs with broad painted snow
fields, with no facets, no spikes and no stacked shelves. Flat ground is calm.
Line is used sparingly and only as a chart would: a few fine contour lines on
slopes, one thin coast line, nothing on flat land. Formed land meets the
resting board with a soft bevelled edge. The pieces are the only hard-edged
things on screen.

### Material rules

- **Terrain.** Matte gouache paint over smooth relief: broad, quiet brush
  strokes, no photographic detail, slow large-scale colour drift. The swarm is
  too fine to see; it shows only as a faint satin grain at the bevelled edges
  of formed land. Grass carries small fields and hedge lines at the scale of
  the town pieces; sand stays plain.
- **Water.** A still, painted glaze, glaze shoal to sounding blue, slightly
  glossier than the land so it catches one soft highlight from the deck light.
  A single thin pale line at the coast. No waves, no foam curls.
- **Vegetation.** Existing forest models read as small modelled crowns in
  model pine with a lighter top; a painted darker ring ties them to the board.
- **Existing models.** Geometry and silhouettes unchanged. Navy becomes smooth
  dark lacquer with one soft highlight, brass a satin metal, cyan strips and
  lamp windows stay small and emissive with no glow spill. Each piece gets a
  short soft contact shadow. No bases, plinths or aprons are added.
- **Biome borders.** Smooth painted curves, as a model-maker would paint them:
  a soft brushed overlap about a third of a tile wide, following a painted
  mask, never the square grid.

### Lighting mood

Command-deck light: one soft, steady key from above and slightly to one side,
a little warm (deck lamp), with a cool fill (deck shade). Shadows are short and
soft and never cross a neighbouring tile. No time of day, no sunset, no haze,
no weather. Unsurveyed ground is the swarm at rest: a flat, dark, matte
graphite surface with a very fine grain, keeping the existing amber rim where
formed, painted land ends.

### Overlay readability

Second only to A. Ownership is paint on the board: owned land is bold diagonal
dashes inside one solid outline in the owner colour; garrisoned land is a flat,
saturated, opaque coat like enamel, unshaded by relief and slightly glossier
than the gouache around it. Dashes and outlines carry a deck-shade casing,
which holds on sand, grass and water alike. Terrain chroma is capped below
every House colour, and contour lines are dropped inside fills. Dark House
colours (navy, purple, maroon) are lifted for the map and get a pale inner line
so they never merge with the pieces or the resting board. Green and teal
Houses are the test case on board meadow and glaze shoal; the casing and the
chroma cap are what separate them, and every terrain texture is checked
against all owner colours before it is accepted.

### Technical approach and biggest risk

A smoothed heightfield with averaged normals replaces per-tile facets, and
mountains get new rounded relief meshes or a displaced height map (terrain
work, not building models). A small set of AI-generated hand-painted tiling
textures is blended by the tile data texture with painted masks; sparse
contours and the coast line come from height and a coast distance field in the
shader. One fixed directional light plus hemisphere fill; blob contact shadows
by default, one short-range shadow map on capable devices. Pieces use a matcap
or a single fixed highlight for the lacquer, so no environment map. Fog of war
is a flat colour with grain and the amber rim, cheaper than today's cloud. No
post-processing.

Animation opportunity: newly surveyed land, new buildings and captured tiles
assemble by rising out of the resting surface, and destroyed ones sink back.
This is a vertex offset or dissolve driven per tile and per model in the
shader; it needs no new models.

**Biggest risk:** it reads as a toy or a board game instead of a world. A still
board has no weather, no sun and no moving sea, so it can feel lifeless next to
Anno or Civilization 7; the rise-and-sink assembly and the paint quality have
to carry it. Second risk: the swarm idea drifts into visible cubes or shimmer,
which would be the rejected faceted and noisy looks again.

### Touchstones (mood only)

- Eduard Imhof's painted Swiss relief models.
- Civilization VII (painted relief terrain, at its zoomed-out strategic view).
- Crusader Kings III's map, where the world turns into a chart as you pull back.

### What it is NOT

- Not a board game or a toy: no table edge, room, hands, wood grain, dice,
  tokens, bases under the pieces or visible grid; if it looks like a
  photographed miniature set, it is off-brief.
- Not a hologram or a visible swarm: no projection beams, neon, scan lines,
  glowing particle clouds, grey goo, voxels, visible cubes or chrome; the
  surface is matte paint and the pieces are solid lacquer and brass.
- Not faceted, spiky or photographic: relief is smooth and rounded with quiet
  brushwork; polygon planes, jagged peaks or scanned ground textures make it
  one of the rejected looks.
