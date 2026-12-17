class_name RockChunkStore
extends RefCounted
## The carved rock of one world, baked in chunks by tools/bake-rock-chunks.mjs:
## which chunks exist at each level of detail, where their files are, and the
## rock's height over the whole world at low detail (for picking and props).
## scripts/rock_chunks.gd streams the chunks in round the camera.
##
## Files: <folder>/index.json, coarse.bin, L<level>/<cx>_<cz>.rock. A level-n
## chunk is (chunk_tiles << n) tiles square at (cells >> n) points a tile.
## Looked for, in order: --rock-chunks=<folder>, res://rock_chunks/<world>
## (a development checkout), the device's cache user://rock/<world>-f<format>, then
## over HTTP at <--rock-url or the game server>/rock-chunks/<world>/ (static
## files; fetched chunks are kept in the cache).

const FORMAT := 1
const FETCH_SECONDS := 8.0

## Where chunk files are read from, and where missing ones come from ("" when
## everything is local).
var folder := ""
var url := ""
var cells := 48
var chunk_tiles := 8
var levels := 1
var height_scale := 16384.0
var region := Rect2i()
## Per level: Vector2i chunk -> true.
var chunks: Array[Dictionary] = []
## 1 where a tile can hold rock: a mountain tile or one beside it.
var rock_tiles := PackedByteArray()
var _index := {}
var _coarse := PackedByteArray()
var _coarse_width := 0
var _coarse_cells := 4.0
var _coarse_scale := 100.0


static func world_key(seed_value: int, style: String, version: int) -> String:
	return "world-%d-%s-v%d" % [seed_value, style, version]


## Opens a folder that holds index.json and coarse.bin, or returns null.
static func open(from: String, fetch_url := "") -> RockChunkStore:
	if not FileAccess.file_exists(from + "/index.json") or not FileAccess.file_exists(from + "/coarse.bin"):
		return null
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string(from + "/index.json"))
	if not (parsed is Dictionary) or int(parsed.get("format", 0)) != FORMAT:
		return null
	var store := RockChunkStore.new()
	store.folder = from
	store.url = fetch_url
	store._index = parsed
	store.cells = int(parsed["cells"])
	store.chunk_tiles = int(parsed["chunkTiles"])
	store.levels = int(parsed["levels"])
	store.height_scale = float(parsed["heightScale"])
	var bounds: Array = parsed["region"]
	store.region = Rect2i(int(bounds[0]), int(bounds[1]), int(bounds[2]) - int(bounds[0]), int(bounds[3]) - int(bounds[1]))
	for level in store.levels:
		var listed: Array = parsed["chunks"][level]
		var held := {}
		for i in range(0, listed.size(), 2):
			held[Vector2i(int(listed[i]), int(listed[i + 1]))] = true
		store.chunks.append(held)
	var packed := FileAccess.get_file_as_bytes(from + "/coarse.bin")
	store._coarse_cells = float(parsed["coarse"]["cells"])
	store._coarse_scale = float(parsed["coarse"]["scale"])
	store._coarse_width = int(parsed["width"]) * int(store._coarse_cells) + 1
	store._coarse = packed.slice(4).decompress(packed.decode_u32(0), FileAccess.COMPRESSION_ZSTD)
	if store._coarse.size() != store._coarse_width * (int(parsed["height"]) * int(store._coarse_cells) + 1):
		return null
	return store


func fits(world: WorldData) -> bool:
	return int(_index["width"]) == world.width and int(_index["height"]) == world.height and int(_index["seed"]) == world.seed


func covers(wx: float, wz: float) -> bool:
	return wx >= region.position.x and wz >= region.position.y and wx < region.end.x and wz < region.end.y


## Height of the rock above the ground it stands on, in tiles, at low detail.
func rise(wx: float, wz: float) -> float:
	var gx := wx * _coarse_cells
	var gz := wz * _coarse_cells
	var cx := int(gx)
	var cz := int(gz)
	var i := cz * _coarse_width + cx
	if gx < 0.0 or gz < 0.0 or cx >= _coarse_width - 1 or i + _coarse_width + 1 >= _coarse.size():
		return 0.0
	var u := gx - cx
	var v := gz - cz
	return lerpf(lerpf(_coarse[i], _coarse[i + 1], u), lerpf(_coarse[i + _coarse_width], _coarse[i + _coarse_width + 1], u), v) / _coarse_scale


func chunk_file(level: int, at: Vector2i) -> String:
	return "%s/L%d/%d_%d.rock" % [folder, level, at.x, at.y]


func chunk_url(level: int, at: Vector2i) -> String:
	return "%s/L%d/%d_%d.rock" % [url, level, at.x, at.y]


## Makes this the world's rock: the ground under mountain tiles stays low (the
## rock stands on it as its own mesh) and the terrain shader draws no
## height-function mountains inside the baked region.
func use_for(world: WorldData) -> void:
	world.rock_store = self
	if world.ground_heights.is_empty():
		world.ground_heights = world.heights.duplicate()
	rock_tiles.resize(world.width * world.height)
	for y in range(region.position.y, region.end.y):
		for x in range(region.position.x, region.end.x):
			if not world.in_bounds(x, y) or world.terrain[y * world.width + x] != WorldData.TERRAIN_MOUNTAIN:
				continue
			world.ground_heights[y * world.width + x] = 0.2
			for ny in range(maxi(y - 1, region.position.y), mini(y + 2, region.end.y)):
				for nx in range(maxi(x - 1, region.position.x), mini(x + 2, region.end.x)):
					if world.in_bounds(nx, ny):
						rock_tiles[ny * world.width + nx] = 1
	RenderingServer.global_shader_parameter_set("rock_region", Vector4(region.position.x, region.position.y, region.end.x, region.end.y))


## Scene building: true when the world has chunked rock (found by `resolve`,
## or named with --rock-chunks=<folder>), which is then put to use.
static func attach(world: WorldData, args: Dictionary) -> bool:
	if world.rock_store == null and args.has("rock-chunks"):
		var named := open(String(args["rock-chunks"]))
		if named != null and named.fits(world):
			world.rock_store = named
	if world.rock_store == null:
		return false
	world.rock_store.use_for(world)
	return true


## Live play: finds the chunked rock of the server's world before the scene is
## built. Leaves world.rock_store unset when there is none (the mountains are
## then drawn by the terrain's height function, as before).
static func resolve(host: Node, world: WorldData, ws_url: String, season: Dictionary, args: Dictionary) -> void:
	if args.has("no-rock-bake") or args.has("rock-chunks"):
		return
	var key := world_key(int(season.get("worldSeed", 0)), String(season.get("mapStyle", "continents")), int(season.get("worldgenVersion", 1)))
	# A new file format gets a new cache folder, so old chunks are never mixed in.
	var cache := "user://rock/%s-f%d" % [key, FORMAT]
	var base := ws_url.replace("wss://", "https://").replace("ws://", "http://")
	var slash := base.find("/", base.find("://") + 3)
	var remote := "%s/%s" % [String(args.get("rock-url", (base.substr(0, slash) if slash >= 0 else base) + "/rock-chunks")), key]
	var store: RockChunkStore = null if args.has("rock-url") else open("res://rock_chunks/" + key)
	if store == null:
		store = open(cache, remote)
	if store == null:
		DirAccess.make_dir_recursive_absolute(cache)
		for file: String in ["index.json", "coarse.bin"]:
			var request := HTTPRequest.new()
			request.timeout = FETCH_SECONDS
			request.download_file = "%s/%s.part" % [cache, file]
			host.add_child(request)
			var ok := request.request("%s/%s" % [remote, file]) == OK
			var reply: Array = await request.request_completed if ok else []
			request.queue_free()
			if not ok or reply[0] != HTTPRequest.RESULT_SUCCESS or reply[1] != 200:
				DirAccess.remove_absolute("%s/%s.part" % [cache, file])
				return
			DirAccess.rename_absolute("%s/%s.part" % [cache, file], "%s/%s" % [cache, file])
		store = open(cache, remote)
	if store != null and store.fits(world):
		world.rock_store = store
