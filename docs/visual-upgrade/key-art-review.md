# Key art review (critic pass, 2026-12-14)

Status: review record (2026-12-14)

Reviewed against `art-directions.md`, `key-art-prompts.json` and the four source
screenshots in `apps/godot-client/docs/`. Nothing was generated or edited.

Result: 1 ACCEPT, 2 ACCEPT WITH NOTE, 9 REJECT.

Criteria: a style guide · b models preserved · c ownership rule · d scale ·
e no UI/text/debris · f in-game camera, phone-plausible · g distinctness ·
h not a rejected look (incl. square facets / stair-stepped biome edges).

## Verdicts

| Image | Verdict | a | b | c | d | e | f | g | h | Main reasons |
|---|---|---|---|---|---|---|---|---|---|---|
| A-capital | REJECT (near miss) | pass | pass | partial | pass | fail | pass | pass | fail | Best style match of the set and all three buildings intact, but an invented yellow hatched rectangle with a dashed outline sits right of the station, the whole ground carries an inked square tile grid with hachure patches per tile, and the salmon stripes beyond the fill have no outline. |
| A-frontier | ACCEPT | pass | pass | pass | pass | pass | pass | pass | pass | Town, forest and cliff kept; contour-shelf cliff with paper cap is on spec; magenta stripes inside a cased outline, no fill; white quads removed. Flatter and more comic-inked than A-capital's watercolour. |
| A-pass | REJECT | fail | pass | fail | pass | pass | pass | pass | partial | Mountains are jagged inked peaks, not stacked contour shelves (and do not match A-frontier/A-empire). Ownership is a teal line with a tick fringe, not a dashed region inside an outline. Rectangular terrace steps of the source still read on the sand. |
| A-empire | ACCEPT WITH NOTE | pass | pass | pass | pass | pass | pass | pass | partial | Label gone, buildings and mountain footprints kept, contour-shelf mountains, salmon fill plus magenta and blue claims all readable. Notes: magenta is long hatching while blue is short broken dashes (two dash styles); coast still slightly stair-stepped; sea is a soft 3D gradient rather than a flat wash; unsurveyed edge is a large dull brown slab. |
| B-capital | ACCEPT WITH NOTE | pass | pass | pass | pass | pass | pass | pass | partial | Buildings intact, gouache look, solid salmon with cream casing. Notes: the sand is a patchwork of square tile-sized brush blocks (facet grid still visible); the grey stone apron replaces the garrison fill under the capital, so the most important tile shows no owner colour. |
| B-frontier | REJECT (near miss) | partial | pass | fail | pass | pass | pass | pass | pass | Fields, hedges, path, rounded massif and apron all on spec, but the magenta dashes vanish over most of the owned field patchwork (visible only on sand and in shadow), and the yellow tree crowns are brighter than the owner colour. |
| B-pass | REJECT | pass | pass | fail | pass | pass | partial | pass | pass | Good painted terrain, hedged fields and tracks; footprints kept. Ownership is a plain orange line with a short tick fringe in one stretch, running on to the coast: no dashed region. Mountains still peak-jagged rather than rounded; leans poster. |
| B-empire | REJECT | pass | fail | pass | fail | pass | pass | pass | pass | Sells B well and overlays read (salmon fill, magenta and blue dashes in cased outlines). But a navy building was added beside the two small spires left of centre, the bare tree right of the capital became a building on an apron, the central sand plain was repainted as fields, and fields and foam curls are as large as the whole capital block (fields are one tile in B-frontier). |
| C-capital | REJECT | fail | pass | fail | pass | pass | pass | partial | fail | Buildings and cyan/brass lighting are right, but the terrain is a checkerboard of square shaded facets (the rejected faceted look), the garrison fill is a muddy shadowed orange with no casing, and the sun streak reads as a tan slab on the water. |
| C-frontier | REJECT | fail | pass | fail | pass | fail | pass | fail | fail | Minimap and its text are still in the frame, the stray white quads remain, the cliff is the original faceted low-poly mesh, forest is still bright yellow-green, and the dashes have no outline. It is the source screenshot with a colour grade. |
| C-pass | REJECT | fail | pass | fail | pass | fail | pass | partial | fail | Minimap and text left in. Mountains are faceted low-poly sitting on banded plinths, not layered slabs. Sun streak is an opaque orange bar across the sea. Ownership is a line with a tick fringe, not a dashed region. |
| C-empire | REJECT | partial | pass | fail | pass | fail | pass | partial | fail | "House Veyra" label left in. Sand/grass edges are stair-stepped pixel squares. Magenta outline and all dashes are too faint to read; a white sky corner shows top left; sea is near-black and fills half the frame. Long shadows and mid-value land are good. |

## Re-roll prompt additions

**A-capital**
> Do not draw a tile grid: no straight ink lines forming squares on the sand or inside the salmon area, and no hachure patches shaped like square tiles; ink follows only contours, slopes and the coast. The salmon garrison wash is one unbroken flat shape right up to the buildings, with no inset rectangle, no yellow or orange patch, and no dashed box anywhere. Outside the salmon area, the owned land shows straight salmon diagonal dashes enclosed by a solid salmon outline with a dark ink casing.

**A-pass**
> Redraw every mountain as a stack of smooth horizontal contour shelves like a layered topographic model, each shelf edge one clean ink line, with a flat paper-white cap; no jagged peaks, no spikes, no faceted planes. Remove the rectangular stepped terraces from the sand; flat ground is one calm wash with a few curved contour lines. The territory is a filled region, not a line: all the land on the right-hand side of the pass is covered edge to edge with evenly spaced teal diagonal dashes, and that whole region is enclosed by one solid teal outline with a thin dark ink casing. No tick marks hanging off a line.

**B-frontier**
> The magenta diagonal dashes cover every part of the owned land at the same strength, including across all fields, hedges and paths; they are drawn on top of the terrain, opaque, each with a cream casing, and never fade or disappear over grass. Mute the grass under them by a quarter. Tree crowns are muted olive and deepwood green, sunlit side only slightly warmer; no bright yellow or lime foliage, and nothing in the terrain is more saturated than the magenta.

**B-pass**
> The territory is a filled region, not a line: all the land on the right-hand side of the pass is covered edge to edge with evenly spaced orange diagonal dashes drawn over fields and sand alike, and the whole region is enclosed by one solid orange outline with a cream casing. No tick marks hanging off a line, and the outline does not run on as a road to the coast. Round off the mountain tops into chunky soft-planed massifs with broad snow fields; no sharp pointed peaks.

**B-empire**
> Do not add, move or invent any building: only the buildings visible in the reference exist, in the same places and at the same tiny size; the small bare tree to the right of the capital stays a tree; there are no pale stone aprons at this distance. Keep the large central plain as strand sand exactly where the reference shows sand; fields and hedges appear only where the reference shows green. Fields are very small at this zoom, many of them fitting inside the area of the salmon capital block, and shore foam is a single thin line, not large curling waves.

**C-capital**
> The ground is perfectly smooth: no square tiles, no checkerboard, no faceted or polygonal shading, no visible grid; only long soft horizontal gradient bands and a few thin amber-lit ridge lines. The garrisoned area is one flat, evenly bright, saturated salmon coat that is not darkened by shadows or terrain shading, with a crisp dark teal outline around its whole edge. The sun streak is a soft, narrow, translucent amber shimmer on the water surface, not a solid band or sandbar. Keep the cyan light pools small, close under the strips.

**C-frontier**
> Remove the minimap in the bottom-left corner completely and paint ground there; remove every white rectangle and white outline lying on the ground. Repaint the cliff as smooth layered horizontal slabs of blue-grey basalt with clean amber-lit ledges and a pale snow cap; no triangular facets or polygon planes. All trees are dark pine slate with only a thin amber rim on the sunward edge; no yellow-green foliage. Grass is pale desaturated sage. The owned land is glowing magenta diagonal dashes enclosed by one solid magenta outline with a dark teal casing, the same magenta as the ring round the town.

**C-pass**
> Remove the minimap in the bottom-left corner completely and paint ground there. Repaint every mountain as smooth stacked horizontal slabs like layered slate, flat-topped with a pale snow cap and a thin amber line on each west-facing ledge; no triangular facets, no polygon planes, no jagged peaks. The sun streak is a soft translucent amber shimmer on the water, not a solid orange bar. The territory is a filled region, not a line: all the land on the right-hand side of the pass is covered edge to edge with lightly glowing orange-red diagonal dashes, enclosed by one solid orange-red outline with a dark teal casing. No tick marks hanging off a line.

**C-empire**
> Remove the floating name label over the capital; there are no letters anywhere. Biome edges are soft blurred value gradients with no pixel steps, no square notches and no stair-stepped outlines; the coastline is a smooth curve. Both claims are clearly visible from this distance: bright, lightly glowing magenta dashes inside a bold solid magenta outline on the left, bright cobalt dashes inside a bold solid cobalt outline on the right, each with a dark teal casing, as strong as the salmon block. The sea is deep blue-teal, clearly lighter than the navy buildings, with a pale tin shallows band; the top-left corner is storm bank, not white sky.

## Per-direction assessment

**A. The Court's Survey.** The accepted frontier and empire frames sell it convincingly: calm ground, the strongest ownership readability of the three, and models that sit well as inked pieces. Biggest weakness: the four frames are not one style yet (watercolour in capital, flat comic ink in frontier, jagged sketch mountains in pass), and the look tends to draw the square tile grid in ink, so the owner would be picking a direction whose exact rendering is still undecided.

**B. The Prize World.** The most appealing set and the closest to the Anno/Civ 7 aspiration; fields, hedges and painted water make the land look worth owning. Biggest weakness: it is the direction where the generator took the most liberties (invented buildings, sand turned to farmland, field size changing between views) and where dashes disappear on green fields, which is exactly the overlay risk the style guide warns about.

**C. Last Light.** Not sold at all by this set: all four frames are the existing faceted terrain with a dusk grade and long shadows, two with UI left in, so the owner would be judging a relight, not the smooth strata look the guide describes. Biggest weakness: the long shadows and dark sea already swallow the garrison fill and the claim dashes at mid-value, which confirms the guide's own darkness risk before any HUD is laid over it.

## Distinctness (g)

A and B are clearly different bets. C is distinct in lighting only; its terrain is the current game's, so side by side it reads as "today's build at sunset" until re-rolled.

## Re-roll round (2026-12-14)

Six of the nine rejects were re-rolled with the additions above (the approved
image budget covered six). Checked by the session lead, not by the critic agent.

| Image | Result |
|---|---|
| A-capital-v2 | Pass. Tile grid gone; fill is one clean shape; dashes outside it. |
| B-frontier-v2 | Pass with note. Dashes hold across fields; outline still stair-stepped; fields large beside the town. |
| B-pass-v2 | Pass with note. Dashed region correct; peaks rounder but still slightly pointed. |
| C-capital-v2 | Pass with note. Ground smooth, fill bright; long shadows still cross the fill. |
| C-frontier-v2 | Fail again. Faceted terrain with a dusk grade, tile lines, lime trees. |
| C-pass-v2 | Pass with note. Slab mountains on-brief but read as stacked blocks. |

Not re-rolled (still rejected): A-pass, B-empire, C-empire.

## Direction D review

Critic pass, 2026-12-14. Reviewed against section D of `art-directions.md`,
`key-art-prompts-D.json` and the four source screenshots. Nothing was generated
or edited. Same criteria a to h as above.

Result: 0 ACCEPT, 1 ACCEPT WITH NOTE, 3 REJECT.

| Image | Verdict | a | b | c | d | e | f | g | h | Main reasons |
|---|---|---|---|---|---|---|---|---|---|---|
| D-capital | ACCEPT WITH NOTE | pass | pass | partial | pass | pass | pass | pass | pass | The frame that shows D: smooth matte relief, calm glazed water with one coast line, lacquer-and-brass pieces intact, one flat salmon coat with a dark casing, no tile facets. Notes: the owned land beyond is long wavy unbroken stripes that read as dune ripples, not straight dashes, and has no salmon outline or casing; the snow field top left is far larger than the source's two small grey mounds; the beacon still throws the source's long shadow instead of a short one. |
| D-frontier | REJECT | fail | partial | partial | partial | fail | pass | fail | fail | The source screenshot with the UI removed. Cliff is still the faceted low-poly mesh, trees are still lime low-poly, grass is saturated lime (nowhere near board meadow), sea is flat saturated blue, tile squares show through the ground and the sand/grass edge is stair-stepped. The town piece is about half its source size. The white quads became an invented hedged field block and a tan rectangle with a black outline (bottom left). Dashes are continuous lines; the outline top left is stair-stepped. |
| D-pass | REJECT | partial | fail | pass | pass | pass | pass | pass | partial | Best ownership of the set (bold orange dashes, solid outline, dark casing) and good painted sand, but a five-building settlement with a brass dome was invented where the source has one tiny ringed marker, and bare trees were added beside the top mountain and in the forest. Mountains are softer but still pointed, and sit on vertical-walled blocks. The source's rectangular stepped terraces still read on the sand, and the claim outline follows tile steps. |
| D-empire | REJECT (near miss) | partial | pass | partial | pass | pass | partial | pass | partial | The only frame that reads as a board, and the dashes plus cased outlines are bold and equal. But the sea was cut to a narrow ribbon and the lower half of the frame is graphite, so the land reads as a slab lying on a dark table (the "table edge" bullet); the salmon garrison block is several times its source size and runs up to the far mountains; grass was repainted over much of the sand; both claim outlines are stair-stepped with square notches. |

### Re-roll prompt additions

**D-frontier**
> Repaint everything; do not keep any of the reference's rendering. The cliff is one smooth rounded clay-like massif in warm grey #857C74 with a broad soft painted snow field; no triangular facets, no polygon planes, no hard creases. Every tree is a small smooth rounded crown in muted pine green #466B4C with a slightly lighter top; no lime or yellow-green foliage and no low-poly cones. Grass is a calm muted sage #8FA864, clearly less saturated than the magenta. The sea is a still painted glaze from teal #6FB3AE at the shore to #2A5F7C, with one thin pale coast line. The grass-to-sand edge is one soft brushed curve with no square steps or notches. The town keeps exactly its size in the reference. Where the reference has white rectangles, paint plain grass or sand: no hedge blocks, no outlined rectangles, no boxes. The magenta marks are short straight diagonal dashes with gaps, not continuous lines, and the magenta outline is a smooth curve.

**D-pass**
> There is exactly one building in this view: the single very small structure at the foot of the mountain beside the forest, at the same tiny size as in the reference, smaller than one tree clump. Do not paint a village, a dome, towers or any group of buildings. Do not add bare trees; only the trees in the reference exist. The sand is smooth, gently swelling relief with no rectangular steps, terraces or ridges. Each mountain rises from the ground in one soft slope with a rounded top and a broad snow field; no pointed peaks and no vertical-walled block underneath. The orange outline is a smooth flowing curve with no right-angle steps.

**D-empire**
> Keep the sea exactly as large as in the reference: open painted water #2A5F7C fills the whole lower half of the frame down to the bottom edge, with a teal #6FB3AE band along the shore. The dark graphite #2B2E34 appears only along the far top edge where the reference is pale; none at the bottom or sides, so the land never looks like a slab lying on a table. The salmon block is small: only the few tiles around the capital, the same size and place as the salmon patch in the reference, not reaching the mountains. Keep sand where the reference shows sand, with green only in the reference's green patches. The magenta and blue outlines are smooth curves with no square notches or stair steps.

**D-capital (optional, only if budget allows; not a reject)**
> Beyond the salmon coat, the owned land is marked with short straight salmon diagonal dashes with clear gaps, all parallel, not wavy lines and not following the dunes, enclosed by one solid salmon outline with a dark casing. Keep the two hills top left as small rounded grey mounds with a little snow, the same size as in the reference. Shadows are short and soft and stay close to each building.

### Assessment

One frame (D-capital) shows the painted-relief ground convincingly and D-empire alone carries the "board" idea, but D-frontier is the untouched current game and D-pass invents a village, so the set does not yet sell a consistent Command Table. Biggest weakness: the board identity only appears when the dark resting surface is in frame, and there it tips straight into the slab-on-a-table look the guide forbids; in close views nothing says "pieces on a commander's board" rather than "smooth stylised terrain".

### Distinctness from A and B

D-capital and D-pass are distinguishable from B at a glance: plain calm sand, no field patchwork, no brush-block texture, muted teal water, flat overhead feel against B's golden light and violet shadows. They are also clearly not A (no ink line, no paper). But the difference reads as "B with the detail and sunlight taken out" (a cleaner, plainer render), not as a different physical object; only D-empire reads as a board, and D-frontier reads as neither.

### Direction D re-roll round (2026-12-14)

Two of the three rejects were re-rolled (budget covered two). Checked by the
session lead, not by the critic agent.

| Image | Result |
|---|---|
| D-frontier-v2 | Still weak. Resting swarm shown at the surveyed edge and the cliff is smooth, but lime low-poly trees, tile lines, the white town pad and continuous lines instead of dashes remain. |
| D-empire-v2 | Partial. Sea restored, overlays correct and bold; but a raised table rim appears along the top (forbidden) and peaks are jagged. |

Not re-rolled (still rejected): D-pass (invented village).

## Owner-rule fix pass (2026-12-14)

All 12 frames on the comparison page were edited (image-to-image from the
existing frame) to enforce: models sit on the ground; ownership lines are never
covered. Checked by the session lead. Result: 3 improved, 3 unchanged, 6 worse.

| Frame | Result |
|---|---|
| B-capital-fix | Improved. Fill unbroken under the capital. Used on the page. |
| C-capital-fix | Improved. Flat unbroken fill. Used on the page. |
| D-frontier-fix | Improved. Dashes everywhere, outline only at the edge. Used on the page. |
| A-frontier-fix, B-frontier-fix, C-pass-fix | Unchanged. B-frontier still has fields over the dashes and hedge/path lines inside the territory. |
| A-capital-fix | Worse: invented trees and a second outline. |
| A-empire-fix | Worse: salmon block became a raised box. |
| B-pass-fix | Worse: dashes spread over land outside the territory. |
| C-frontier-fix | Worse: extra solid lines inside the territory. |
| D-capital-fix | Worse: dashes became a cross-hatch. |
| D-empire-fix | Worse: invented buildings; table rim still present. |

Conclusion: this image model cannot be steered to rule-exact overlays or
placement by editing. Those rules are guarantees of the renderer, not of key
art, and should be judged in the Phase 2 slice.

## B redone without fields (2026-12-14)

Owner: B's painted fields read as the farm resource, so B was not being judged
fairly. Three frames regenerated (27 credits) with no fields, hedges, paths or
crops, and the ownership checklist written into each prompt. No re-rolls.

- `B-capital-nf`: pass. Open meadow, flat fill, models on the ground. Fill
  picks up faint shading.
- `B-frontier-nf`: pass after cropping a leftover minimap
  (`B-frontier-nf-crop`). One dash style, one outer outline. Faint tile grid on
  the sand; faceted mountain.
- `B-pass-nf`: rejected. Whole HUD left in, outline wraps a mountain, dashes
  dimmed by shadow. Moved to `key-art/rejected/`.

The earlier B frames with fields are also in `key-art/rejected/`.
- `B-pass-nf2` (retry, 9 credits): pass. No UI, rounded mountains, one dash style, outline follows the foot of the mountains. Thin dashes; shadow darkens ground under some.

## Cloud shadow test (2026-12-14)

Owner asked to try cloud shadows; one fresh frame per direction (36 credits).
Shown on the page in a separate test section, not as direction candidates.

- `A-capital-cloud`: effect reads well. Fails checklist: no outline round the
  dashed land; dashes dimmer in shadow.
- `B-pass-cloud`: pass. Dashes stay bright. Mountains faceted again.
- `C-pass-cloud`: rejected. Clouds drawn in frame, dusk look lost, stripes not
  dashes. In `key-art/rejected/`.
- `D-frontier-cloud`: best cloud shadows. Fails checklist: continuous stripes,
  inner box at left edge, stripes dim in shadow, faceted cliff.

Finding: the model dims the overlay under cloud shadow despite the prompt. In
a renderer the shadow term is applied to terrain before the overlay is drawn.

## Daytime, B contrast round (2026-12-14)

Owner: viewers preferred B for its colour contrast; A, C and D regenerated in
daylight with B's palette strength, three views each (81 credits).

- Pass: `A-capital-day`; `A-pass-day` (jagged mountains, shadow over a few
  dashes); `D-pass-day` (faceted mountains, blocky sand).
- Shown with a flaw noted: `C-capital-day`, `D-capital-day` (faint tile grid
  on the ground and through the fill).
- Rejected: `A-frontier-day` (changed the view and redrew the town as a walled
  medieval town); `C-frontier-day` and `D-frontier-day` (inner boxes, box round
  the town); `C-pass-day` (continuous stripes, grey slabs on the ground).

The earlier pale and dusk frames are in `key-art/earlier/`.

## Round 2: directions that differ in terrain construction (2026-12-14)

Eight pictures, nano-banana-pro, 72 credits. Page: `directions-2.html`.
Files in `key-art/round2/`. Spike screenshots were given only as a reference
for the building designs; each prompt told the model to build a new scene and
put the terrain construction first ("the map is a painted game board",
"the land is terraced", "one continuous sculpted diorama", "untextured clay
model"). Same two scenes and the same colour values for all four.

| Picture | Result |
|---|---|
| 1-board-coast | On page. Outline runs over the sea; sparse dashes. |
| 1-board-frontier | Rejected: town and tower redrawn as medieval buildings. Parchment fog worked. |
| 2-terraces-coast | On page. Dashes on the sea; outline thin and broken at the cliff. |
| 2-terraces-frontier | Rejected: old UI painted in; dashes on cliff faces. |
| 3-diorama-coast | On page. Doubled, wavy outline; dashes on the sea. |
| 3-diorama-frontier | On page. Outline does not close at the forest and along the top. |
| 4-clay-coast | On page. Octagonal territory; dashes on the sea. |
| 4-clay-frontier | On page. Reads as photographed plasticine; added the station unasked. |

Finding: putting terrain construction first in the prompt does produce four
visibly different looks, which the first round never did. No picture passes
the full acceptance checklist; ownership overlay defects are labelled on the
page.

## Round 2b: Diorama from one style reference (2026-12-14)

Owner chose `3-diorama-frontier` as the closest single picture. Two more views
generated with that picture as the style reference, 18 credits. Page:
`directions-3-diorama.html`.

| Picture | Result |
|---|---|
| 3b-diorama-coast | Style matches. One closed outline, nothing on the sea. Garrison fill translucent, dashes steeper than the reference, territory edge slanted. |
| 3b-diorama-wide | Style matches, blue rival reads well. Territories slanted, mist dims a few dashes. |

Finding: generating from a chosen picture as style reference holds rock,
ground, forest, water and light across views. This is the method to use for
any further concept pictures.
