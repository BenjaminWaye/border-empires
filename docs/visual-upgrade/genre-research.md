# How other strategy games draw their map

Status: research note, 2026-12-14. Input to [art-directions-2.md](art-directions-2.md).

Method: two web passes over twelve games. Each claim is tagged:

- **[S]** stated in the linked source.
- **[V]** seen in Steam store screenshots by the researcher. Civ VII and
  Anno 1800 shots were closer than true strategic zoom.
- **[U]** not verified.

Developer sources on terrain construction are thin. No conference talk or
art-team post on terrain was found for Civ VI, Civ VII, Humankind, Old World
or Anno 1800, so most terrain detail for those is [V]. Total War: Warhammer
III had no campaign-map shots on its store page, so Three Kingdoms stands in.

## The five axes that separate these games

Colour grading is not one of them. Games with similar palettes look nothing
alike, and the first round of directions failed because it varied only
palette and light.

| Axis | Options seen |
|---|---|
| Height model | Flat with prop mountains (Civ VI, Dorfromantik). Stepped plateaus with cliff bands (Humankind, Endless Legend, Bad North). Sculpted multi-tile cliffs (Civ VII). Smooth authored heightfield (Anno, Total War). |
| Grid expression | Physical steps (Endless Legend, Bad North). Visible flat pieces (Dorfromantik). Hidden (Northgard, Total War, Ara, Anno). |
| Ground surface | Flat colour fields (Civ VI, Dorfromantik). Untextured (Bad North). Painterly washes (Humankind). Mottled diorama paint (Civ VII). Photographic noise (Old World, Anno). |
| What carries form | Silhouette (Civ VI). Cast shadow from a low sun (Humankind, Endless Legend 2). Material and ambient occlusion (Civ VII, Anno). Palette alone (Dorfromantik). |
| Unknown land | Inked parchment (Civ VI). Pale wash (Humankind). Cloud mass (Northgard, Old World). Black (Songs of Conquest, Civ VII per forum reports). |

A sixth, smaller axis is scale honesty: toy-exaggerated props (Civ VI, Total
War), semi-realistic (Civ VII, Humankind), true scale (Anno, Ara).

## Per game

### Civilization VII (2025)
- Terrain [V]: one continuous sculpted mesh. Cliffs are multi-tile rock walls
  with waterfalls, the largest relief of the set. Biome edges blend softly.
  [S] patch 1.3.1 made biomes "more organically shaped"
  ([patch notes](https://civilization.2k.com/civ-vii/game-update-notes/2025-dec-09-patch-1-3-1/)).
- Ground [V]: mottled painted ground, clumped broad trees about house height,
  boulders, mist at cliff bases.
- Colour [S]: Civ VI's vibrancy plus Civ V's realism without the "gritty
  muddiness"
  ([TechRadar](https://www.techradar.com/gaming/consoles-pc/civilization-7-interview-preview-gamescom-art-direction)).
- Light [V]: soft high sun, soft shadows, visible ambient occlusion.
- Water [V]: translucent shallows showing the bed, deep blue sea, light foam.
- Goal [S]: "readable realism", "museum dioramas", "the best looking tabletop
  game on the planet" (TechRadar); "less rows of bricks so that it's readable
  from the camera out here"
  ([Hooked Gamers](https://hookedgamers.com/features/2024/10/23/the_art_of_civilization_vii_-_an_interview.html)).
- In one line: a museum diorama with realistic materials and big cliffs.

### Civilization VI (2016)
- Terrain [V]: near-flat ground with per-hex texture blending. Mountains are
  separate oversized peak models, one per hex.
- Ground [V]: flat saturated colour fields, little texture noise. Interest
  comes from chunky tree clusters and districts, all exaggerated in scale.
- Colour [V]: the most saturated of the set. Biome is told by hue alone.
- Water [V]: opaque stylised blue, distinct shallow and deep bands, foam arcs.
- Unknown land [S]: old parchment map with hand-sketched landscape that
  returns when vision is lost
  ([Digital Trends](https://www.digitaltrends.com/gaming/art-civilization-vi/),
  [Wccftech](https://wccftech.com/civilization-vi-interview-with-sarah-darney-and-brian-busatti/)).
- Borders [V]: thick line on hex edges with an inner glow band. Reads easily
  because the ground is flat-coloured.
- Goal [S]: "readable from that distance… put an emphasis on shape and form"
  ([Game Developer](https://www.gamedeveloper.com/art/making-i-civilization-vi-i-both-playable-and-beautiful)).
- In one line: a bright board game sitting on an inked parchment map.

### Humankind (2021)
- Terrain [S]: "each tile has an elevation"; neighbours decide slope or cliff
  ([Amplitude](https://community.amplitude-studios.com/amplitudestudios/humankind/blogs/722-humankind-feature-focus-02-reimagining-terrain)).
  [V] flat tops at discrete heights joined by striated cliff bands or ramps.
- Ground [V]: broad painterly washes, many small bushes and trees.
- Colour [V]: golden and green land against very dark navy water.
- Light [V]: low sun, long hard shadows from cliffs. This is what makes
  height readable.
- Unknown land [V]: pale, desaturated wash of the terrain.
- Borders [V]: thin smooth curve draped over terrain; a flat political view
  at far zoom.
- Goal [S]: flatlands, hills and mountains "feeling clearly distinct"; "not
  necessarily realistic, but plausible"
  ([GameWatcher](https://www.gamewatcher.com/news/humankind-terrain-second-developer-diary)).
- In one line: terraced mesas modelled by long shadows.

### Old World (2020)
- All [V]: continuous low rolling mesh, craggy ridge meshes, noisy
  photographic ground, muted olive and ochre, flat overcast light, white cloud
  bank over unknown land, atlas-style names lettered on terrain.
- In one line: a naturalistic, muted relief map with atlas labels.

### Anno 1800 (2019)
- Terrain [S]: hand-authored islands, about 80 hours per large island
  ([Anno Union](http://www.anno-union.com/devblog-island-creation/)).
  No tile steps; flat buildable shelves with unbuildable rock massifs.
- Ground [V]: dense grass texture, full canopy masses, props at true scale.
- Light [V]: warm sun, crisp shadows, strong ambient occlusion, haze.
- Water [V]: physically shaded ocean with waves and turquoise shallows.
- Borders: none. Ownership is per island.
- In one line: a realistic landscape model, not a tile map.

### Endless Legend (2014) and Endless Legend 2 (2025)
- Terrain [V]: hex-stepped plateaus with vertical rock walls; the grid shows
  in cliff silhouettes while ground texture blends across tiles. [S] built as
  "three-dimensional/hexagonal terrain"
  ([Game Developer](https://gamedeveloper.com/design/beyond-strategy-catching-up-with-amplitude-studios-and-i-endless-legend-i-)).
- Ground [V]: one tree clump or rock pile roughly fills a tile.
- Light [V]: low warm sun with long soft shadows in the sequel.
- Borders [V]: line on tile edges, thin in the first game, thick and pale in
  the second.
- In one line: the grid expressed as physical cliff steps, not a drawn grid.

### Northgard (2018)
- [V]: continuous soft mesh with no tiles; conifer clumps and boulders at
  building height; saturated seasonal palettes against near-black sea; dark
  cloud over unknown zones; glowing player-colour line on the owned edge.
- In one line: organic zones with glowing edge lines.

### Bad North (2018)
- Terrain [S]: square grid, over 300 hand-built tiles assembled by Wave
  Function Collapse and merged into one mesh
  ([Game Developer](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making)).
  [V] stepped terraces with pale cliff faces and rounded corners.
- Ground [V]: almost none. Flat pastel tops, dark blob forests.
- Colour [V]: low-saturation pastels; units carry the only strong colour.
- Goal [S]: "The core value behind the art of Bad North is readability"
  ([Nintendo](https://www.nintendo.com/en-gb/News/2018/April/Interview-Taking-on-hordes-of-invading-Vikings-in-Bad-North-1368315.html)).
- In one line: untextured blocks on a square grid, softened into a clay model.

### Dorfromantik (2022)
- Terrain [V]: flat tiles with visible edges and no relief.
- Colour and light [S]: hand-painted greyscale texture tinted by hand-picked
  colour sets per biome, palettes checked in greyscale first; one sun with
  lifted shadows; night is a palette swap
  ([80 Level](https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design)).
- Goal [S]: a painted look that resembles board games
  ([Game Developer](https://www.gamedeveloper.com/disciplines/sparking-joy-through-tile-placement-in-idyllic-village-builder-i-dorfromantik-i-)).
- In one line: a board of painted flat pieces where palette does the lighting.

### Total War: Three Kingdoms (2019)
- [V]: continuous sculpted heightfield with exaggerated spires; settlements
  and characters hugely over-scaled.
- Light [S]: fog and depth of field add "subtle blur at a distance" and unify
  the zoomed-out map
  ([GamesBeat](https://gamesbeat.com/how-creative-assembly-conceived-the-art-for-total-war-three-kingdoms/)).
- In one line: a painterly diorama with theatrical scale and haze.

### Ara: History Untold (2024)
- Terrain [S]: irregular regions following rivers and coasts, "they're not
  hexes"
  ([80 Level](https://80.lv/articles/ara-history-untold-devs-shared-how-they-created-game-s-map)).
- [V]: near-realistic land filled with true-scale buildings and roads.
- In one line: a simulated living landscape with cartographic regions.

### Songs of Conquest (2024)
- [S]: 3D ground from marching squares with low-resolution blended textures;
  trees, buildings and units are 2D pixel billboards; a top-down projected
  lightmap adds cloud shadows
  ([80 Level](https://80.lv/articles/mixing-2d-billboards-and-3d-environments-in-a-game/)).
- In one line: pixel sprites on low-resolution 3D ground.

## What this means for Border Empires

These are our own inferences, not sourced.

- Border Empires has a square grid, tile-level ownership and existing 3D
  models that must stay. That rules out hidden-grid approaches (Northgard,
  Ara, Anno) and sprite approaches (Songs of Conquest) as whole directions.
- Every game that shows borders on tile edges keeps the ground under them
  calm: flat colour (Civ VI) or flat plateau tops (Endless Legend, Humankind).
  Busy ground plus borders appears nowhere in the set.
- No game in the set fills plain land with crop fields unless they are farms.
  Plain land is kept alive by relief and shadow (Humankind), tree and rock
  clumps at building height (Civ VII, Northgard, Endless Legend 2), or is
  left calm on purpose (Civ VI, Bad North).
- Rough cost for a small WebGL team on a square grid: flat colour fields with
  prop mountains and a parchment fog pass are cheap; integer tile heights
  with cliff walls and one low-sun shadow map are medium and change the look
  most per unit of work; sculpted multi-tile cliffs, translucent water over a
  visible bed and screen-space ambient occlusion are expensive.
