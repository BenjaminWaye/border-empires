class_name WorldData
extends RefCounted
## One exported Border Empires world: the same layers the simulation's worldgen
## produces (see tools/export-world.mts). Tile (x, y) maps to world (x + 0.5, z = y + 0.5).

const TERRAIN_SEA := 0
const TERRAIN_LAND := 1
const TERRAIN_MOUNTAIN := 2
const TERRAIN_COASTAL_SEA := 3

const BIOME_GRASS := 0
const BIOME_JUNGLE := 5

const TERRAIN_NAMES := ["Open sea", "Land", "Mountain", "Coastal sea"]
const BIOME_NAMES := {
	0: "Grass", 1: "Sand", 2: "Coastal sand", 3: "Tundra", 4: "Plains",
	5: "Jungle", 6: "Marsh", 7: "Snow", 8: "Grassland", 9: "Plains",
}
const RESOURCE_NAMES := ["", "Umbrite", "Farm", "Gems", "Titanium", "Fish"]

var width := 0
var height := 0
var seed := 0
var terrain := PackedByteArray()
var biome := PackedByteArray()
var region := PackedByteArray()
var shade := PackedByteArray()
var hills := PackedByteArray()
var resource := PackedByteArray()
var towns := PackedInt32Array()
var docks := PackedInt32Array()
var spawn_sites := PackedInt32Array()
var wonders: Array = []
var rivers: Array = []
var town_set := {}
var dock_set := {}
## Tile-centre base heights in world units; sea level is 0. The rendered
## surface adds noise relief on top (see surface_height).
var heights := PackedFloat32Array()
## The same, but with baked-rock mountain tiles lowered to plain land.
var ground_heights := PackedFloat32Array()
## Share of land round each tile: near, far. See prepare_diorama_ground.
var coast := PackedFloat32Array()
## Seamless relief noise, sampled identically here and in the terrain shader.
var relief_image: Image
var smooth_image: Image
var facet_image: Image
## Diorama look: how far inside a mountain range each point is, in tiles.
var range_image: Image
var _range: PackedFloat32Array
const RANGE_RES := 4
var _facet: PackedByteArray
var _smooth: PackedByteArray
const SMOOTH_SIZE := 256
var _relief := PackedByteArray()

const RELIEF_SIZE := 512
## Diorama look: connected, sloped massifs (see terrain_height.gdshaderinc).
var diorama_relief := false
## Diorama look: sculpted rock baked by tools/bake-rock.mjs. Inside its
## rectangle the ground stays low and the rock stands on it as its own mesh
## (scripts/rock_massif.gd); rock_rise is its height above the ground.
const ROCK_SCALE := 1.0
const ROCK_SEAT := 0.12
var rock_meta := {}
var _rock_height := PackedFloat32Array()


func load_rock_bake(folder: String) -> bool:
	if not FileAccess.file_exists(folder + "/rock.json"):
		return false
	rock_meta = JSON.parse_string(FileAccess.get_file_as_string(folder + "/rock.json"))
	_rock_height = FileAccess.get_file_as_bytes(folder + "/rock_height.bin").to_float32_array()
	if _rock_height.size() != int(rock_meta["width"]) * int(rock_meta["depth"]):
		rock_meta = {}
		return false
	# The rock stands on level ground: its tiles count as plain land below it,
	# or the ground would climb toward each mountain tile and ring it with a bank.
	if ground_heights.is_empty():
		ground_heights = heights.duplicate()
	for y in range(int(rock_meta["minZ"]), int(rock_meta["minZ"] + rock_meta["sizeZ"])):
		for x in range(int(rock_meta["minX"]), int(rock_meta["minX"] + rock_meta["sizeX"])):
			if in_bounds(x, y) and terrain[y * width + x] == TERRAIN_MOUNTAIN:
				ground_heights[y * width + x] = 0.2
	return true


func in_rock_region(wx: float, wz: float) -> bool:
	if rock_meta.is_empty():
		return false
	var gx: float = wx - rock_meta["minX"]
	var gz: float = wz - rock_meta["minZ"]
	return gx >= 0.0 and gz >= 0.0 and gx < rock_meta["sizeX"] and gz < rock_meta["sizeZ"]


## Height of the baked rock above the ground it stands on, in world units.
func rock_rise(wx: float, wz: float) -> float:
	if not in_rock_region(wx, wz):
		return 0.0
	var cells: float = rock_meta["cells"]
	var w := int(rock_meta["width"])
	var gx: float = (wx - rock_meta["minX"]) * cells
	var gz: float = (wz - rock_meta["minZ"]) * cells
	var cx := int(gx)
	var cz := int(gz)
	var u := gx - cx
	var v := gz - cz
	var i := cz * w + cx
	return ROCK_SCALE * lerpf(lerpf(_rock_height[i], _rock_height[i + 1], u), lerpf(_rock_height[i + w], _rock_height[i + w + 1], u), v)


static func load_from(json_path: String, bin_path: String) -> WorldData:
	var world := WorldData.new()
	var meta: Dictionary = JSON.parse_string(FileAccess.get_file_as_string(json_path))
	world.width = int(meta["width"])
	world.height = int(meta["height"])
	world.seed = int(meta["seed"])
	var raw := FileAccess.get_file_as_bytes(bin_path).decompress_dynamic(-1, FileAccess.COMPRESSION_GZIP)
	var size := world.width * world.height
	assert(raw.size() == size * 6, "world.bin.gz does not match world.json dimensions")
	world.terrain = raw.slice(0, size)
	world.biome = raw.slice(size, size * 2)
	world.region = raw.slice(size * 2, size * 3)
	world.shade = raw.slice(size * 3, size * 4)
	world.hills = raw.slice(size * 4, size * 5)
	world.resource = raw.slice(size * 5, size * 6)
	for index in meta["towns"]:
		world.towns.append(int(index))
		world.town_set[int(index)] = true
	for index in meta["docks"]:
		world.docks.append(int(index))
		world.dock_set[int(index)] = true
	for index in meta["spawnSites"]:
		world.spawn_sites.append(int(index))
	world.wonders = meta["wonders"]
	world.rivers = meta["rivers"]
	world._build_heights()
	return world


## A world from the server's /world-layers reply: the seed-made layers only.
## Towns, docks, resources and wonders arrive later, tile by tile, as the
## player explores.
static func from_layers(meta: Dictionary) -> WorldData:
	var world := WorldData.new()
	world.width = int(meta["width"])
	world.height = int(meta["height"])
	world.seed = int(meta["seed"])
	var raw := Marshalls.base64_to_raw(String(meta["data"])).decompress_dynamic(-1, FileAccess.COMPRESSION_GZIP)
	var size := world.width * world.height
	if raw.size() != size * 5:
		return null
	world.terrain = raw.slice(0, size)
	world.biome = raw.slice(size, size * 2)
	world.region = raw.slice(size * 2, size * 3)
	world.shade = raw.slice(size * 3, size * 4)
	world.hills = raw.slice(size * 4, size * 5)
	world.resource.resize(size)
	world.rivers = meta.get("rivers", [])
	world._build_heights()
	return world


## Forgets what an exported map knows but a player has not seen yet.
func forget_unseen() -> void:
	towns.clear()
	town_set.clear()
	docks.clear()
	dock_set.clear()
	spawn_sites.clear()
	wonders = []
	resource.fill(0)


func index_of(x: int, y: int) -> int:
	return y * width + x


func in_bounds(x: int, y: int) -> bool:
	return x >= 0 and y >= 0 and x < width and y < height


func is_land(index: int) -> bool:
	return terrain[index] == TERRAIN_LAND


func is_forest(index: int) -> bool:
	# Mirrors isForestTileAt in packages/shared (dark grass), plus jungle canopy.
	if terrain[index] != TERRAIN_LAND or hills[index] == 1:
		return false
	return (biome[index] == BIOME_GRASS and shade[index] == 0) or biome[index] == BIOME_JUNGLE


static func hash01(x: int, y: int, salt: int) -> float:
	var h := (x * 374761393 + y * 668265263 + salt * 2147483647) & 0x7fffffff
	h = ((h ^ (h >> 13)) * 1274126177) & 0x7fffffff
	return float(h ^ (h >> 16)) / 2147483647.0


func _build_heights() -> void:
	heights.resize(width * height)
	for y in height:
		for x in width:
			var index := y * width + x
			var h := -0.9
			match terrain[index]:
				TERRAIN_COASTAL_SEA:
					h = -0.16
				TERRAIN_LAND:
					h = 0.55 if hills[index] == 1 else 0.16
				TERRAIN_MOUNTAIN:
					h = 1.5 + hash01(x, y, 7) * 0.6
			heights[index] = h
	var noise := FastNoiseLite.new()
	noise.seed = seed
	noise.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	noise.frequency = 0.012
	noise.fractal_octaves = 5
	noise.fractal_gain = 0.55
	relief_image = noise.get_seamless_image(RELIEF_SIZE, RELIEF_SIZE)
	relief_image.convert(Image.FORMAT_L8)
	_relief = relief_image.get_data()
	var smooth := FastNoiseLite.new()
	smooth.seed = seed + 11
	smooth.noise_type = FastNoiseLite.TYPE_SIMPLEX_SMOOTH
	smooth.frequency = 1.0 / 64.0
	smooth.fractal_octaves = 2
	smooth.fractal_gain = 0.35
	smooth_image = smooth.get_seamless_image(SMOOTH_SIZE, SMOOTH_SIZE)
	smooth_image.convert(Image.FORMAT_L8)
	_smooth = smooth_image.get_data()
	# Cell noise: flat-sided pyramids with hard creases, for chiselled rock.
	var facet := FastNoiseLite.new()
	facet.seed = seed + 23
	facet.noise_type = FastNoiseLite.TYPE_CELLULAR
	facet.cellular_distance_function = FastNoiseLite.DISTANCE_EUCLIDEAN
	facet.cellular_return_type = FastNoiseLite.RETURN_DISTANCE
	facet.cellular_jitter = 1.0
	facet.frequency = 1.0 / 32.0
	facet.fractal_type = FastNoiseLite.FRACTAL_NONE
	facet_image = facet.get_seamless_image(SMOOTH_SIZE, SMOOTH_SIZE)
	facet_image.convert(Image.FORMAT_L8)
	_facet = facet_image.get_data()
	_build_range_depth()


## Base height between tile centres: bilinear with a smoothstep weight, which
## is what the shader gets from a linear-filtered texture lookup.
func base_height(wx: float, wz: float, from_ground := false) -> float:
	var source := ground_heights if from_ground and not ground_heights.is_empty() else heights
	var fx := clampf(wx - 0.5, 0.0, width - 1.001)
	var fz := clampf(wz - 0.5, 0.0, height - 1.001)
	var x0 := int(fx)
	var z0 := int(fz)
	var tx := smoothstep(0.0, 1.0, fx - x0)
	var tz := smoothstep(0.0, 1.0, fz - z0)
	var a := lerpf(source[z0 * width + x0], source[z0 * width + x0 + 1], tx)
	var b := lerpf(source[(z0 + 1) * width + x0], source[(z0 + 1) * width + x0 + 1], tx)
	return lerpf(a, b, tz)


## Bilinear, wrapping sample of the relief noise in 0..1 (matches the GPU).
func relief(u: float, v: float) -> float:
	var fx := u * RELIEF_SIZE - 0.5
	var fy := v * RELIEF_SIZE - 0.5
	var x0 := floori(fx)
	var y0 := floori(fy)
	var tx := fx - x0
	var ty := fy - y0
	var xa := posmod(x0, RELIEF_SIZE)
	var xb := posmod(x0 + 1, RELIEF_SIZE)
	var ya := posmod(y0, RELIEF_SIZE) * RELIEF_SIZE
	var yb := posmod(y0 + 1, RELIEF_SIZE) * RELIEF_SIZE
	var top := lerpf(_relief[ya + xa], _relief[ya + xb], tx)
	var bottom := lerpf(_relief[yb + xa], _relief[yb + xb], tx)
	return lerpf(top, bottom, ty) / 255.0


## Bilinear, wrapping sample of the smooth ridge noise in 0..1 (matches the GPU).
func smooth_relief(u: float, v: float) -> float:
	var fx := u * SMOOTH_SIZE - 0.5
	var fy := v * SMOOTH_SIZE - 0.5
	var x0 := floori(fx)
	var y0 := floori(fy)
	var tx := fx - x0
	var ty := fy - y0
	var xa := posmod(x0, SMOOTH_SIZE)
	var xb := posmod(x0 + 1, SMOOTH_SIZE)
	var ya := posmod(y0, SMOOTH_SIZE) * SMOOTH_SIZE
	var yb := posmod(y0 + 1, SMOOTH_SIZE) * SMOOTH_SIZE
	var top := lerpf(_smooth[ya + xa], _smooth[ya + xb], tx)
	var bottom := lerpf(_smooth[yb + xa], _smooth[yb + xb], tx)
	return lerpf(top, bottom, ty) / 255.0


## Bilinear, wrapping sample of the facet noise in 0..1 (matches the GPU).
func facet_relief(u: float, v: float) -> float:
	var fx := u * SMOOTH_SIZE - 0.5
	var fy := v * SMOOTH_SIZE - 0.5
	var x0 := floori(fx)
	var y0 := floori(fy)
	var tx := fx - x0
	var ty := fy - y0
	var xa := posmod(x0, SMOOTH_SIZE)
	var xb := posmod(x0 + 1, SMOOTH_SIZE)
	var ya := posmod(y0, SMOOTH_SIZE) * SMOOTH_SIZE
	var yb := posmod(y0 + 1, SMOOTH_SIZE) * SMOOTH_SIZE
	var top := lerpf(_facet[ya + xa], _facet[ya + xb], tx)
	var bottom := lerpf(_facet[yb + xa], _facet[yb + xb], tx)
	return lerpf(top, bottom, ty) / 255.0


## Distance from each point inside a mountain range to the range's edge
## (a chamfer distance transform at RANGE_RES samples per tile). Raising the
## ground by it gives every range one continuous crest along its middle.
func _build_range_depth() -> void:
	var w := width * RANGE_RES
	var h := height * RANGE_RES
	_range = PackedFloat32Array()
	_range.resize(w * h)
	var rows: Array = []
	for ty in height:
		var row := PackedInt32Array()
		for tx in width:
			if terrain[ty * width + tx] == TERRAIN_MOUNTAIN:
				row.append(tx)
		rows.append(row)
		for tx: int in row:
			for sy in RANGE_RES:
				for sx in RANGE_RES:
					_range[(ty * RANGE_RES + sy) * w + tx * RANGE_RES + sx] = 1e6
	for y in h:
		for tx: int in rows[y / RANGE_RES]:
			for x in range(tx * RANGE_RES, (tx + 1) * RANGE_RES):
				var i := y * w + x
				var best := _range[i]
				if x > 0:
					best = minf(best, _range[i - 1] + 1.0)
				if y > 0:
					best = minf(best, _range[i - w] + 1.0)
					if x > 0:
						best = minf(best, _range[i - w - 1] + 1.414)
					if x < w - 1:
						best = minf(best, _range[i - w + 1] + 1.414)
				_range[i] = best if x > 0 and y > 0 else 0.5
	for y in range(h - 1, -1, -1):
		var row: PackedInt32Array = rows[y / RANGE_RES]
		for k in range(row.size() - 1, -1, -1):
			var tx := row[k]
			for x in range((tx + 1) * RANGE_RES - 1, tx * RANGE_RES - 1, -1):
				var i := y * w + x
				var best := _range[i]
				if x < w - 1:
					best = minf(best, _range[i + 1] + 1.0)
				if y < h - 1:
					best = minf(best, _range[i + w] + 1.0)
					if x < w - 1:
						best = minf(best, _range[i + w + 1] + 1.414)
					if x > 0:
						best = minf(best, _range[i + w - 1] + 1.414)
				_range[i] = best if x < w - 1 and y < h - 1 else 0.5
	for i in _range.size():
		_range[i] = maxf(_range[i] - 0.5, 0.0) / RANGE_RES
	range_image = Image.create_from_data(w, h, false, Image.FORMAT_RF, _range.to_byte_array())


## Bilinear sample of the range depth, in tiles (matches the GPU).
func range_depth(wx: float, wz: float) -> float:
	var w := width * RANGE_RES
	var fx := clampf(wx * RANGE_RES - 0.5, 0.0, w - 1.001)
	var fy := clampf(wz * RANGE_RES - 0.5, 0.0, height * RANGE_RES - 1.001)
	var x0 := int(fx)
	var y0 := int(fy)
	var tx := fx - x0
	var ty := fy - y0
	var top := lerpf(_range[y0 * w + x0], _range[y0 * w + x0 + 1], tx)
	var bottom := lerpf(_range[(y0 + 1) * w + x0], _range[(y0 + 1) * w + x0 + 1], tx)
	return lerpf(top, bottom, ty)


## Ridged multifractal, 0..1: creased noise layered at five sizes, each layer
## strongest on the crests of the one before, so a range breaks into
## sub-peaks, spurs and gullies with knife edges.
func _ridged(x: float, z: float) -> float:
	var total := 0.0
	var weight := 1.0
	var amplitude := 0.5
	var frequency := 0.075
	for octave in 5:
		var crease := 1.0 - absf(smooth_relief(x * frequency + 0.21 + octave * 0.37, z * frequency + 0.83 - octave * 0.19) * 2.0 - 1.0)
		crease *= crease * weight
		total += crease * amplitude
		weight = clampf(crease * 2.2, 0.0, 1.0)
		amplitude *= 0.5
		frequency *= 2.1
	return total


## Cliff bands: a slope broken into steep steps and narrow ledges.
func _cliffs(m: float) -> float:
	var t := m * 3.2
	return lerpf(m, (floorf(t) + smoothstep(0.2, 0.8, t - floorf(t))) / 3.2, 0.25)


## Height of the rendered surface. Keep in step with surface_height() in
## shaders/terrain_height.gdshaderinc: picking and prop placement rely on it.
## Hill tiles, exactly as the live game builds them; mirrors hill_rise in
## shaders/terrain_height.gdshaderinc. `hill_flags` holds, a tile: 1 hill,
## 2/4/8/16 hill to the north/south/west/east, 32 built on.
var hill_flags := PackedByteArray()

const HILL_MOUNDS: Array[Vector4] = [
	Vector4(0.0, -0.18, 0.13, 0.28), Vector4(0.16, 0.10, 0.12, 0.25), Vector4(-0.15, 0.11, 0.12, 0.23),
	Vector4(0.05, -0.19, 0.12, 0.25), Vector4(0.17, 0.08, 0.13, 0.29), Vector4(-0.18, 0.07, 0.12, 0.23),
	Vector4(-0.06, -0.17, 0.13, 0.29), Vector4(0.14, 0.12, 0.12, 0.23), Vector4(-0.16, 0.09, 0.13, 0.26),
]


func _is_hill(x: int, y: int) -> bool:
	if x < 0 or y < 0 or x >= width or y >= height:
		return false
	return hills[y * width + x] == 1 and terrain[y * width + x] == TERRAIN_LAND


func build_hill_flags() -> void:
	hill_flags.resize(width * height)
	hill_flags.fill(0)
	for y in height:
		for x in width:
			if not _is_hill(x, y):
				continue
			hill_flags[y * width + x] = 1 | (2 if _is_hill(x, y - 1) else 0) | (4 if _is_hill(x, y + 1) else 0) | (8 if _is_hill(x - 1, y) else 0) | (16 if _is_hill(x + 1, y) else 0)
	for index in towns:
		hill_flags[index] |= 32
	for index in docks:
		hill_flags[index] |= 32


static func _hill_tile_hash(x: int, y: int, salt: int) -> int:
	return ((x * 73856093) ^ (y * 19349663) ^ (salt * 83492791)) & 0xFFFFFFFF


static func _hill_cell(x: int, y: int, salt: int) -> float:
	return float(((x * 374761393) ^ (y * 668265263) ^ (salt * 2246822519)) & 0xFFFFFFFF) / 4294967295.0


static func _hill_grain(px: float, pz: float, salt: int) -> float:
	var gx := floori(px)
	var gz := floori(pz)
	var fx := px - gx
	var fz := pz - gz
	fx = fx * fx * (3.0 - 2.0 * fx)
	fz = fz * fz * (3.0 - 2.0 * fz)
	return lerpf(lerpf(_hill_cell(gx, gz, salt), _hill_cell(gx + 1, gz, salt), fx), lerpf(_hill_cell(gx, gz + 1, salt), _hill_cell(gx + 1, gz + 1, salt), fx), fz)


static func _hill_mound(at: Vector2, centre: Vector2, radius: float, weight: float) -> float:
	var core := radius * 0.35
	var t := clampf(1.0 - (at.distance_to(centre) - core) / (radius - core), 0.0, 1.0)
	return t * t * (3.0 - 2.0 * t) * weight


func _hill_shape(tx: int, tz: int, flags: int, at: Vector2) -> float:
	var mounds := 0.0
	var variant := _hill_tile_hash(tx, tz, 97) % 3
	for i in 3:
		var m := HILL_MOUNDS[variant * 3 + i]
		var salt := 53 + i * 5
		var jitter := (Vector2(float(_hill_tile_hash(tx, tz, salt) % 21), float(_hill_tile_hash(tx, tz, salt + 1) % 21)) / 21.0 - Vector2(0.5, 0.5)) * 0.08
		var weight := m.w * (0.85 + float(_hill_tile_hash(tx, tz, salt + 2) % 21) / 21.0 * 0.3)
		mounds = maxf(mounds, _hill_mound(at, Vector2(m.x, m.y) + jitter, m.z, weight))
	if flags & 2 != 0:
		mounds = maxf(mounds, _hill_mound(at, Vector2(0.0, -0.49), 0.2, 0.34))
	if flags & 4 != 0:
		mounds = maxf(mounds, _hill_mound(at, Vector2(0.0, 0.49), 0.2, 0.34))
	if flags & 8 != 0:
		mounds = maxf(mounds, _hill_mound(at, Vector2(-0.49, 0.0), 0.2, 0.34))
	if flags & 16 != 0:
		mounds = maxf(mounds, _hill_mound(at, Vector2(0.49, 0.0), 0.2, 0.34))
	var r := at.length()
	var cx := (tx + at.x) / 0.22
	var cz := (tz + at.y) / 0.22
	var plateau := 0.0
	if r < 0.44:
		plateau = 0.2 + (_hill_grain(cx, cz, 61) - 0.5) * 0.12
		if r > 0.32:
			var k := clampf(1.0 - (r - 0.32) / 0.12, 0.0, 1.0)
			plateau *= k * k * (3.0 - 2.0 * k)
	var rough := 0.0
	if r < 0.4:
		var k := 1.0 - r / 0.4
		rough = (_hill_grain(cx, cz, 79) - 0.5) * 0.08 * k * k * (3.0 - 2.0 * k)
	return maxf(0.0, plateau + mounds + rough) * 0.45 * (0.3 if flags & 32 != 0 else 1.0)


func hill_rise(wx: float, wz: float) -> float:
	var tx := floori(wx)
	var tz := floori(wz)
	if hill_flags.is_empty() or tx < 0 or tz < 0 or tx >= width or tz >= height:
		return 0.0
	var flags := hill_flags[tz * width + tx]
	if flags & 1 == 0:
		return 0.0
	var gx := (wx - tx) * 10.0
	var gz := (wz - tz) * 10.0
	var cx := minf(floorf(gx), 9.0)
	var cz := minf(floorf(gz), 9.0)
	var fx := gx - cx
	var fz := gz - cz
	var at := Vector2(cx / 10.0 - 0.5, cz / 10.0 - 0.5)
	var right := _hill_shape(tx, tz, flags, at + Vector2(0.1, 0.0))
	var below := _hill_shape(tx, tz, flags, at + Vector2(0.0, 0.1))
	if fx + fz < 1.0:
		var here := _hill_shape(tx, tz, flags, at)
		return here + (right - here) * fx + (below - here) * fz
	var far := _hill_shape(tx, tz, flags, at + Vector2(0.1, 0.1))
	return far + (below - far) * (1.0 - fx) + (right - far) * (1.0 - fz)


func height_at(wx: float, wz: float, with_rock := true) -> float:
	var base := base_height(wx, wz)
	var broad := relief(wx * 0.011, wz * 0.011)
	var mid := relief(wx * 0.047 + 0.37, wz * 0.047 + 0.11)
	var fine := relief(wx * 0.19 + 0.71, wz * 0.19 + 0.53)
	var ridge := 1.0 - absf(mid * 2.0 - 1.0)
	var ridge_fine := 1.0 - absf(fine * 2.0 - 1.0)
	if diorama_relief:
		# The land as if there were no sea; the coast is cut into it below.
		var level := base_height(wx, wz, true)
		var h := level + smoothstep(0.06, 0.2, level) * ((broad - 0.5) * 0.24 + (mid - 0.5) * 0.1) + hill_rise(wx, wz)
		if in_rock_region(wx, wz):
			h += maxf(0.0, rock_rise(wx, wz) - ROCK_SEAT) if with_rock else 0.0
		else:
			var px := wx + (smooth_relief(wx * 0.11 + 0.4, wz * 0.11 + 0.4) - 0.5) * 1.2
			var pz := wz + (smooth_relief(wx * 0.11 + 0.9, wz * 0.11 + 0.1) - 0.5) * 1.2
			var inside := range_depth(px, pz)
			var qx := wx + (smooth_relief(wx * 0.05 + 0.13, wz * 0.05 + 0.57) - 0.5) * 2.4
			var qz := wz + (smooth_relief(wx * 0.05 + 0.61, wz * 0.05 + 0.29) - 0.5) * 2.4
			var crags := _ridged(qx, qz)
			var summit := 0.55 + 0.9 * smooth_relief(wx * 0.09 + 0.3, wz * 0.09 + 0.6)
			var depth := (inside + 0.32 * smoothstep(0.0, 0.5, inside)) * summit
			depth = depth / (1.0 + 0.45 * depth)
			var mass := 3.5 * depth * depth / (depth + 0.1) * (0.38 + 0.8 * crags)
			h = lerpf(h, 0.22 + (broad - 0.5) * 0.2, smoothstep(0.3, 1.55, level)) + maxf(mass, 0.0)
		return shore_cut(wx, wz, h)
	var land := smoothstep(0.06, 0.2, base)
	var hill := smoothstep(0.25, 0.5, base)
	var mountain := smoothstep(0.7, 1.4, base)
	var h := base
	h += land * ((broad - 0.5) * 0.24 + (mid - 0.5) * 0.1)
	h += hill * (ridge - 0.45) * 0.4
	h += mountain * (ridge * ridge * 1.7 + ridge_fine * 0.55 - 0.5)
	h += smoothstep(-0.1, -0.5, base) * (mid - 0.5) * 0.2
	return h


## The Diorama coast: one smooth shoreline on a calm bend, a beach climbing
## from the water to the grass in one long slope, and a shelf under the
## shallows that falls away to the open-sea floor. Mirrors shore_cut in
## shaders/terrain_height.gdshaderinc.
func shore_cut(wx: float, wz: float, land_height: float) -> float:
	var share := coast_share(wx, wz)
	# A wide shallow shelf, then a short decisive drop to the open-sea floor.
	var seabed := -0.04 - 0.26 * (1.0 - smoothstep(0.12, 0.5, share.y)) - 1.4 * pow(1.0 - smoothstep(0.02, 0.14, share.y), 1.2)
	return seabed + (land_height - seabed) * smoothstep(0.3, 0.86, share.x)


## Share of land round a point on the bent coast: x close up, y far out.
func coast_share(wx: float, wz: float) -> Vector2:
	var cx := wx + (smooth_relief(wx * 0.03 + 0.17, wz * 0.03 + 0.71) - 0.5) * 1.4 + (smooth_relief(wx * 0.13 + 0.51, wz * 0.13 + 0.07) - 0.5) * 0.6
	var cz := wz + (smooth_relief(wx * 0.03 + 0.63, wz * 0.03 + 0.29) - 0.5) * 1.4 + (smooth_relief(wx * 0.13 + 0.23, wz * 0.13 + 0.83) - 0.5) * 0.6
	var fx := clampf(cx - 0.5, 0.0, width - 1.001)
	var fz := clampf(cz - 0.5, 0.0, height - 1.001)
	var x0 := int(fx)
	var z0 := int(fz)
	var tx := fx - x0
	var tz := fz - z0
	var i := (z0 * width + x0) * 2
	var row := width * 2
	var near := lerpf(lerpf(coast[i], coast[i + 2], tx), lerpf(coast[i + row], coast[i + row + 2], tx), tz)
	var far := lerpf(lerpf(coast[i + 1], coast[i + 3], tx), lerpf(coast[i + row + 1], coast[i + row + 3], tx), tz)
	return Vector2(near, far)


## Builds the Diorama ground: tile heights with the sea filled in as land
## (`ground_heights`) and the share of land round every tile, close up and
## far out (`coast`, two values a tile), both bell-curve averages so the
## shoreline they draw is a smooth curve and not a row of tile corners.
func prepare_diorama_ground() -> void:
	ground_heights = heights.duplicate()
	build_hill_flags()
	var land := PackedFloat32Array()
	land.resize(width * height)
	for index in width * height:
		var dry := terrain[index] == TERRAIN_LAND or terrain[index] == TERRAIN_MOUNTAIN
		land[index] = 1.0 if dry else 0.0
		if not dry or hills[index] == 1:
			# Hill tiles stand on level ground; hill_rise shapes them.
			ground_heights[index] = 0.16
	coast.resize(width * height * 2)
	for pass_index in 2:
		var reach := 3 if pass_index == 0 else 5
		var spread := 2.2 if pass_index == 0 else 8.0
		var weights := PackedFloat32Array()
		var total := 0.0
		for d in range(-reach, reach + 1):
			weights.append(exp(-d * d / spread))
			total += weights[-1]
		var across := PackedFloat32Array()
		across.resize(width * height)
		for y in height:
			for x in width:
				var sum := 0.0
				for d in range(-reach, reach + 1):
					sum += land[y * width + clampi(x + d, 0, width - 1)] * weights[d + reach]
				across[y * width + x] = sum / total
		for y in height:
			for x in width:
				var sum := 0.0
				for d in range(-reach, reach + 1):
					sum += across[clampi(y + d, 0, height - 1) * width + x] * weights[d + reach]
				coast[(y * width + x) * 2 + pass_index] = sum / total


func describe(index: int) -> Dictionary:
	var info := {
		"x": index % width,
		"y": index / width,
		"terrain": TERRAIN_NAMES[terrain[index]],
		"biome": "",
		"resource": RESOURCE_NAMES[resource[index]] if resource[index] < RESOURCE_NAMES.size() else "",
		"town": town_set.has(index),
		"dock": dock_set.has(index),
		"wonder": "",
	}
	if terrain[index] == TERRAIN_LAND:
		info["biome"] = BIOME_NAMES.get(biome[index], "")
		if hills[index] == 1:
			info["terrain"] = "Hills"
		elif is_forest(index):
			info["terrain"] = "Forest"
	for wonder in wonders:
		if int(wonder["index"]) == index:
			info["wonder"] = String(wonder["type"]).capitalize()
	return info
