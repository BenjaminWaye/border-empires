# Border Empires — Godot client spike

A Godot 4.7 client that renders one real Border Empires world with the game's
production 3D models, to judge whether a native client is worth pursuing. It is
a spike and is not part of any deploy. It can play on a real game server (see Live play below); without `--live` it shows a demo world.

## What is real and what is demo

| Real | Demo or approximate |
|---|---|
| World: terrain, biomes, hills, forests, resources, towns, docks, rivers and natural wonders from the shared worldgen (`tools/export-world.mts`) | Territory: empires grow from real fair-spawn sites by a toy loop in `scripts/territory.gd`, not the game's rules |
| Models: towns (all five tiers), forests, mountains, docks, deposits, AFC and every structure, exported from the three.js client's own factories (`tools/export-models.mts`) | Town tiers and the structures around each capital are picked by hash, not from game state |
| Camera, tile picking, HUD, minimap, tap-to-select and "Expand here" | Natural wonders keep their exact geometry but their animated shaders are replaced by flat materials |
| | Terrain, water and rivers are new Godot shaders, not ports of the three.js ones, in a stylised faceted look that matches the low-poly models; the map does not wrap |
| | Ownership is drawn as diagonal dashes inside a solid outline; garrisoned tiles get a solid fill. Which tiles are garrisoned is a demo rule (within 3 tiles of the capital) |
| | Grass tufts are off by default; pass `--grass` to draw them |
| | Mountains are sculpted terrain relief (ridged noise, rock strata, snow line). The game's low-poly mountain models are still exported; pass `--mountain-models` to draw them instead |
| | HUD mirrors the live game's layout and style (resource chips, crest and destination tiles, dev slots, victory race, minimap, tile panel, manpower orb; tab bar on phones). Only tiles, towns, rivals and coordinates are live; the other figures are placeholders and the destination tiles do nothing |
| | No fog of war: the whole world is visible |

## Run it

Godot 4.7.1 and its export templates come from the `godotengine/godot-builds`
GitHub releases.

```sh
# From the repo root. Models are generated, not committed.
pnpm install --frozen-lockfile
pnpm --filter @border-empires/shared --filter @border-empires/game-domain build
apps/realtime-gateway/node_modules/.bin/tsx apps/godot-client/tools/export-models.mts
# Optional: regenerate the world (seed, then continents|islands).
apps/realtime-gateway/node_modules/.bin/tsx apps/godot-client/tools/export-world.mts 20261212 continents

godot --path apps/godot-client --import     # first run only
godot --path apps/godot-client              # play
godot --headless --path apps/godot-client -s tests/run_tests.gd
godot --path apps/godot-client -- --showcase=/tmp/shots   # scripted screenshots
```

## How the terrain is built

- `scripts/world_data.gd` `height_at` and `shaders/terrain_height.gdshaderinc`
  `surface` are the same function on CPU and GPU: tile base heights plus
  seamless noise relief. Picking, props and grass use the CPU copy. Change both
  together; `tests/run_tests.gd` checks that relief keeps land above water.
- One flat grid mesh per level of detail is shared by every chunk and lifted
  in the vertex shader, so there is no per-chunk mesh building.
- Per-tile data (colour, masks, ownership) lives in small textures. A tile
  changing owner is one texture update.
- Grass is instanced in 4x4-tile cells around the camera at close zoom only.

Controls: drag to pan, wheel or pinch to zoom, right-drag or two-finger twist
to rotate, tap a tile to select it.

## Export

`export_presets.cfg` has Linux, Windows, macOS, Android and iOS presets.

```sh
godot --headless --path apps/godot-client --export-release Linux
godot --headless --path apps/godot-client --export-release Windows
godot --headless --path apps/godot-client --export-release macOS
godot --headless --path apps/godot-client --export-debug Android
godot --headless --path apps/godot-client --export-release iOS
```

- Android needs a JDK, an Android SDK path with `build-tools` and
  `platform-tools`, and a debug keystore set in Godot's editor settings.
- iOS exports an Xcode project (`export_project_only`). Building and signing it
  needs a Mac with Xcode and a real team id in the preset.
- The macOS build is unsigned; signing and notarization need Apple credentials.

Output goes to `build/`, which is not committed.

## Realistic test slice

`--realistic` swaps the flat-painted terrain for photo-scanned ground
materials (grass, sand, rock, snow, forest floor) blended by biome, slope and
height, with natural colour grading. Models are unchanged: it always draws the
production models.

```sh
godot --path apps/godot-client -- --realistic
```

- Ground textures in `realistic/textures/` are CC0 scans from Poly Haven
  (`leafy_grass`, `coast_sand_01`, `rock_face_03`, `snow_02`,
  `forest_ground_04`), reduced to 1k JPEG. The scans supply surface detail;
  colour still comes from the game's biome palette.
- `--shots=02-close,06-capital` limits a `--showcase` run to the named shots.

## Known flaws

- A few stray white quads appear beside some mountain-side props (seen in
  `docs/desktop-mountains.jpg`); the source model has not been tracked down.
- Biome boundaries follow the square tiles with a soft edge, which shows as
  blocky patches in wide views; there is no fog of war to frame the scene.
- No frame-rate figure exists yet. This spike was rendered in a container
  without a GPU (software Vulkan, about 1 fps), so performance on phones and
  desktops is unmeasured.
- The Windows, macOS and Android builds were exported but not run; the iOS
  export is an Xcode project that still needs a Mac, Xcode and a team id.

Screenshots from the last render are in `docs/`.

## To settle before the assets go in: level of detail by zoom

Owner request (2026-12-16): once the look is picked and we get to the assets,
decide how each one is drawn at each zoom so the map stays fast on phones.
Nothing here is built or measured yet. To cover then:

- Rock: the massif mesh is 48 cells a tile at every zoom (about half a
  million triangles in the showcase rectangle). Far out it needs coarser
  meshes, and the per-pixel face lookup and scanned relief in
  `shaders/rock_massif.gdshader` should drop away with distance.
- Buildings and markers: simpler versions, then flat icons, as the camera
  pulls back; where each switch happens.
- Trees, loose rocks, grass: thinner counts and simpler shapes with distance
  (grass already shows at close zoom only).
- Textures: sizes per platform, and which maps a phone can skip.
- A frame-rate budget per platform (Android, iOS, Steam) measured on real
  devices, so the choices above are made against numbers.

## Diorama look: sculpted rock (bake step)

With `--diorama`, mountains are drawn as sculpted rock when `baked/` exists
(not committed; about 190 MB). Make it from the repo root with Node 24+:

    node apps/godot-client/tools/bake-rock.mjs [minX minZ maxX maxZ]

It runs the web slice's massif code (`packages/client/src/client-map-3d-diorama`:
flat-sided crags carved by droplet erosion, then chipped pieces) over the
mountain tiles of `data/world.json`, breaks the rock into upright slabs,
rebuilds it as peaks with crests, gullies, beds and a scree foot
(`tools/rock-carve.mjs`), cuts it into flat faces (`tools/rock-facets.mjs`),
and writes height, lighting, shade and face maps. `scripts/rock_massif.gd` builds the
mesh; `shaders/rock_massif.gdshader` paints it. The default rectangle (tiles
92,124 to 176,188) covers the showcase views of empire 9 only; outside it, and
without `baked/` or with `--no-rock-bake`, the older height-function mountains
are drawn. A mountain that straddles the rectangle's edge is cut there.

## Live play

`--live[=<ws url>] --token=<token>` logs in to a game server and plays on it
(default `ws://127.0.0.1:3101/ws` as `player-1`, the local dev login). A `wss://`
URL, or `--hosted`, opens the two sockets (control and bulk) and asks for the
cut-up login message, as staging and production expect.

- **Map**: the gateway serves the season's seed-made layers at
  `GET /world-layers?seed=&style=&version=` (`apps/realtime-gateway/src/world-layers/`);
  the client caches them under `user://worlds/`. A server without that route
  falls back to a bundled `data/world-<seed>-<style>` export if there is one.
- **State**: `scripts/live_session.gd` keeps tiles (overlays parsed), the
  player's figures, standings, tech, diplomacy and a chronicle, and sends
  commands. Nothing is applied before the server says so.
- **Scene**: `scripts/live_game.gd` clears the storm and brings in trees,
  stones and deposits as tiles are revealed, and draws towns, docks, AFCs,
  wonders and structures (`scripts/sites.gd`).
- **Tile panel**: `scripts/tile_actions.gd` decides what to offer; the
  structure catalogue is `data/structures.json`, exported with
  `tools/export-catalog.mts`.
- **Screens**: `scripts/hud_screens.gd` (Manifest, AFC, Towns, Diplomacy,
  Ranks, Chronicle, Profile).

Test flags: `--autoplay` (researches, garrisons, builds and expands by itself),
`--select=x,y` (opens the tile panel), `--screen=<name>` (opens a screen),
`--snap=<png> --snap-frames=<n> --snap-quit`.

Not ported yet: Aether walls, matter recasting, refinery fields, resource
trades, gifts, house threads, AI envoy, march orders, the development and
waypoint queues' own panels, cosmetics, hints and the guide, season lobby and season-end screens,
the galaxy layer, sign-in (a Firebase token must be passed with `--token`),
battle presentation beyond a marker, and the carved mountain for worlds that
have no rock bake.
