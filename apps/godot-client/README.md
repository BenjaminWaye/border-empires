# Border Empires — Godot client spike

A Godot 4.7 client that renders one real Border Empires world with the game's
production 3D models, to judge whether a native client is worth pursuing. It is
a spike and is not part of any deploy. It can play on a real game server (see Live play below); without `--live` it shows a demo world.

## What is real and what is demo

| Real | Demo or approximate |
|---|---|
| World: terrain, biomes, hills, forests, resources, towns, docks, rivers and relic sites from the shared worldgen (`tools/export-world.mts`) | Territory: empires grow from real fair-spawn sites by a toy loop in `scripts/territory.gd`, not the game's rules |
| Models: towns (all five tiers), forests, mountains, docks, deposits, AFC and every structure, exported from the three.js client's own factories (`tools/export-models.mts`) | Town tiers and the structures around each capital are picked by hash, not from game state |
| Camera, tile picking, HUD, minimap, tap-to-select and "Expand here" | |
| | Terrain, water and rivers are new Godot shaders, not ports of the three.js ones, in a stylised faceted look that matches the low-poly models |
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

sh apps/godot-client/tools/convert-audio.sh   # music and effects; needs ffmpeg

godot --path apps/godot-client --import     # first run only
godot --path apps/godot-client              # play
godot --headless --path apps/godot-client -s tests/run_tests.gd
godot --path apps/godot-client -- --showcase=/tmp/shots   # scripted screenshots
```

### Generated assets (fresh checkout)

`models/`, `audio/`, `rock_chunks/` and `baked/` are git-ignored. Rebuild
them from the repo root, in this order, then run `--import`:

1. `models/`: `apps/realtime-gateway/node_modules/.bin/tsx apps/godot-client/tools/export-models.mts`.
   It exports the three.js client's models and copies every authored GLB the
   client loads from `packages/client/public/models` (farmland, fishing site,
   the Insurgent camp and banner, the patrolling marine). A new authored GLB
   goes in that script's `authored` list, never copied by hand.
2. `audio/`: `sh apps/godot-client/tools/convert-audio.sh` (needs ffmpeg).
3. `rock_chunks/` (optional; without it the client reads the device cache or
   fetches the chunks from the server's `/rock-chunks/`): with a local server
   running, `node apps/godot-client/tools/bake-rock-chunks.mjs
   "http://127.0.0.1:3101/world-layers?seed=<seed>&style=<style>&version=<v>"`
   (Node 24+).
4. `baked/` (demo world only, optional): `node apps/godot-client/tools/bake-rock.mjs`.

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

It runs the massif code kept from the retired web Diorama spike (`tools/rock-source/`:
flat-sided crags carved by droplet erosion, then chipped pieces) over the
mountain tiles of `data/world.json`, breaks the rock into upright slabs,
rebuilds it as peaks with crests, gullies, beds and a scree foot
(`tools/rock-carve.mjs`), cuts it into flat faces (`tools/rock-facets.mjs`),
and writes height, lighting, shade and face maps. `scripts/rock_massif.gd` builds the
mesh; `shaders/rock_massif.gdshader` paints it. The default rectangle (tiles
92,124 to 176,188) covers the showcase views of empire 9 only; outside it, and
without `baked/` or with `--no-rock-bake`, the older height-function mountains
are drawn. A mountain that straddles the rectangle's edge is cut there.

### Any world: rock in chunks

A live world (640x320 tiles, any seed) gets the same rock, streamed:

    node apps/godot-client/tools/bake-rock-chunks.mjs \
      "http://127.0.0.1:3101/world-layers?seed=22&style=continents&version=14"

writes `rock_chunks/world-<seed>-<style>-v<version>/` (not committed; 191 MB
for seed 22: 7,078 mountain tiles in 178 ranges, about five minutes of one
core). The carve and sculpt are the ones above
(`tools/rock-sculpt.mjs` is shared by both tools); what differs:

- **Carve per mountain range.** Erosion draws its droplets from one random
  sequence over the carved rectangle, so it cannot be cut into pieces that
  match at the seams, and a whole world in one piece needs gigabytes. Mountain
  tiles more than eight tiles apart cannot reach each other's rock or water,
  so each such range is carved alone, in its own rectangle.
- **Four levels of detail.** 48, 24, 12 and 6 points a tile, in chunks of 8,
  16, 32 and 64 tiles (each level halves the one above). A chunk is cropped
  to its mountain tiles plus one tile round them, has a two-point margin so
  lighting matches across seams, and is zstd-compressed: heights (16-bit),
  the shape map (half floats, as in `baked/`) and the piece shade. Chunks
  without mountains are not written. `index.json` lists the chunks;
  `coarse.bin` is the rock's height over the whole world at 4 points a tile,
  which the client uses for picking and to keep trees off the rock.
- **Client.** `scripts/rock_chunk_store.gd` finds the files
  (`--rock-chunks=<folder>`, `res://rock_chunks/<world>`, the device cache
  `user://rock/<world>-f<format>`, then HTTP at `<--rock-url or the game
  server>/rock-chunks/<world>/`, keeping what it fetches).
  `scripts/rock_chunks.gd` loads the chunks in view that hold explored
  mountain tiles, at a level set by the camera distance (finest up to 48,
  30 on phones; one level coarser per doubling), builds meshes and textures on
  worker threads (`scripts/rock_chunk_build.gd`), puts one chunk on screen per
  frame and frees chunks out of view. `shaders/rock_massif.gdshader` is
  unchanged. Without chunks for its world a live game draws the older
  height-function mountains.
- Serving: the folder is static files; put it behind Caddy at
  `/rock-chunks/<world>/` (immutable per season). The gateway has no route
  for it.
- Test flags: `--rock-level=<n>`, `--rock-lod=<distance>`,
  `--rock-cam=<x>,<z>,<distance>[,<yaw>]`. With `--region=minX,minZ,maxX,maxZ`
  the tool carves one rectangle in one piece; over the demo rectangle its
  level-0 chunks hold the same values as `baked/`.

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
  stones and deposits as tiles are revealed, and draws towns, docks, AFCs
  and structures (`scripts/sites.gd`) and relic sites (`scripts/wld_relics.gd`).
- **Tile panel**: `scripts/tile_actions.gd` decides what to offer; the
  structure catalogue is `data/structures.json`, exported with
  `tools/export-catalog.mts`.
- **Orders**: `scripts/orders_hub.gd` and its parts: `orders_state.gd` (flags,
  the development and waypoint queues, claims and attacks in flight, walls,
  the scout), `orders_map.gd` (map markers), `orders_targeting.gd` (two-step
  targeting), `orders_battle.gd` (action markers), `orders_tracker.gd` (the
  tracker under the crest), `orders_sheet.gd` (flag orders and march
  commitment), `tile_actions_more.gd` (the tile actions for all of these).
  Test flag: `--orders-do=<action id>@x,y;tap@x,y;go;fold`.
- **Screens**: `scripts/hud_screens.gd` (Manifest, AFC, Towns, Diplomacy,
  Ranks, Chronicle, Profile).

- **Getting in and out**: `scripts/flow_*.gd`. Without `--live` on a phone, in
  an exported build, or with `--signin`, `flow_start.gd` shows the title and
  sign-in screens first (Firebase email and password or a guest session over
  Firebase's REST API, `flow_auth.gd`; the refresh token is kept in
  `user://flow.cfg`). Development builds also offer a server choice and
  "Local dev server". Once the map is up `flow_game.gd` adds the join card
  (`flow_lobby.gd`), founding card (`flow_found.gd`), fall and redeploy
  notices (`flow_fallen.gd`), the contest's end (`flow_season_end.gd`), the
  connection banner and reconnect (`flow_link.gd`) and sound
  (`flow_audio.gd`). Settings is the web's own dialog (`flow_settings*.gd`),
  opened from the gear on the resource bar or with Esc; it reaches the bug
  report and suggestion dialogs (`flow_report.gd`), rally link
  (`flow_rally.gd`), account deletion (`flow_deletion.gd`), guest save
  (`flow_guest_save.gd`) and photo mode (`flow_photo.gd`). Also: AFC recovery
  (`flow_afc.gd`), last contest recap and House Charges (`flow_recap.gd`),
  the native update prompt (`flow_update.gd`, needs an `AppUpdate` plugin),
  the load-error card in exported builds (`flow_error_guard.gd`) and the
  sector waitlist (`flow_waitlist.gd`). `--settings-page=<hub|account|...>`
  opens Settings; `--flow-test=<found|join|lost|recap|report|rally|delete|photo>`
  with `--flow-test-shot=<png>` drives one flow for a test shot.
- **Sound**: `tools/convert-audio.sh` turns the web client's audio into
  `audio/*.mp3` (not committed; needs ffmpeg). Without them the game is silent.
- `--live` skips sign-in and joins the contest by itself, as tests expect;
  add `--flow` to get the join and founding cards. `--snap` runs are muted.
  `godot --headless --path apps/godot-client -s tests/flow_tests.gd` checks
  the sign-in, join wording and reconnect code without any server.

Test flags: `--autoplay` (researches, garrisons, builds and expands by itself),
`--select=x,y` (opens the tile panel), `--screen=<name>` (opens a screen),
`--snap=<png> --snap-frames=<n> --snap-quit`.

Social and account screens (`scripts/social_*.gd`): Diplomacy opens a Deal
screen per House (truce, fealty, resource trades, gifts) and its Messages
thread; AI envoys arrive as a card over the map; the guide card and its
"?n/17" launcher sit above the minimap with the discovery tips; Profile's
"EDIT CREST" opens "Update your empire". Their catalogues are
exported from live source with `tools/export-social.mts` into
`data/social.json` and `data/changelog.json`. `--house=<player id>` picks the
House the Deal and Messages screens open on; `--draft=<json>` with `--act=send`
sends that deal, `--act=say:<text>` sends a letter, `--press=A|B` presses the
first visible button starting with each label, `--act=tip` opens the first
tip pin, `--act=envoy` asks for first-contact cards for every House in view,
and `--act=envoy-replay:<file.json>` shows a saved AI_ENVOY card.

Who is whose liege always comes from the oath the server recorded
(`social_fealty.gd`), never from current sizes. A new truce offer's time left
is worked out in one place (`social_truce_offers.gd`) for the offer pop-up,
Diplomacy, the notices and the Chronicle.

`tests/run_tests.gd` also runs the web-parity checks: `social_parity_test.gd`
(fealty, truces, letters), `town_parity_test.gd` (upgrades, plots, losses) and
`march_parity_test.gd` (marches, flags, AFC), plus `march_late_result_test.gd`
(a march that ends before its last strike's result arrives).

Not ported yet: the muster attack gate (a manual attack waiting on a flag to fill),
dragging a march target, the free AFC call-down and AFC module redeploy, buying cosmetics (needs the platform store),
another House's profile, the galaxy layer, sign-in with Google, Apple,
Twitch or Discord (each needs the platform's own sign-in sheet),
soldiers, crews and scaffolding on tiles in progress (plates and countdowns stand in), and the carved mountain for worlds whose
rock chunks have not been baked (see "Any world: rock in chunks").
