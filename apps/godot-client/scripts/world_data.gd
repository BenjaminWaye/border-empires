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
## Seamless relief noise, sampled identically here and in the terrain shader.
var relief_image: Image
var smooth_image: Image
var facet_image: Image
var _facet: PackedByteArray
var _smooth: PackedByteArray
const SMOOTH_SIZE := 256
var _relief := PackedByteArray()

const RELIEF_SIZE := 512
## Diorama look: connected, sloped massifs (see terrain_height.gdshaderinc).
var diorama_relief := false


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


## Base height between tile centres: bilinear with a smoothstep weight, which
## is what the shader gets from a linear-filtered texture lookup.
func base_height(wx: float, wz: float) -> float:
	var fx := clampf(wx - 0.5, 0.0, width - 1.001)
	var fz := clampf(wz - 0.5, 0.0, height - 1.001)
	var x0 := int(fx)
	var z0 := int(fz)
	var tx := smoothstep(0.0, 1.0, fx - x0)
	var tz := smoothstep(0.0, 1.0, fz - z0)
	var a := lerpf(heights[z0 * width + x0], heights[z0 * width + x0 + 1], tx)
	var b := lerpf(heights[(z0 + 1) * width + x0], heights[(z0 + 1) * width + x0 + 1], tx)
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


## Cliff bands: a slope broken into steep steps and narrow ledges.
func _cliffs(m: float) -> float:
	var t := m * 3.2
	return lerpf(m, (floorf(t) + smoothstep(0.2, 0.8, t - floorf(t))) / 3.2, 0.6)


## Height of the rendered surface. Keep in step with surface_height() in
## shaders/terrain_height.gdshaderinc: picking and prop placement rely on it.
func height_at(wx: float, wz: float) -> float:
	var base := base_height(wx, wz)
	var broad := relief(wx * 0.011, wz * 0.011)
	var mid := relief(wx * 0.047 + 0.37, wz * 0.047 + 0.11)
	var fine := relief(wx * 0.19 + 0.71, wz * 0.19 + 0.53)
	var ridge := 1.0 - absf(mid * 2.0 - 1.0)
	var ridge_fine := 1.0 - absf(fine * 2.0 - 1.0)
	var land := smoothstep(0.06, 0.2, base)
	var hill := smoothstep(0.25, 0.5, base)
	var mountain := smoothstep(0.7, 1.4, base)
	var h := base
	h += land * ((broad - 0.5) * 0.24 + (mid - 0.5) * 0.1)
	h += hill * (ridge - 0.45) * (0.08 if diorama_relief else 0.4)
	if diorama_relief:
		var px := wx + (smooth_relief(wx * 0.11 + 0.4, wz * 0.11 + 0.4) - 0.5) * 1.5
		var pz := wz + (smooth_relief(wx * 0.11 + 0.9, wz * 0.11 + 0.1) - 0.5) * 1.5
		var spread := (base_height(px, pz) + base_height(px + 0.7, pz) + base_height(px - 0.7, pz) + base_height(px, pz + 0.7) + base_height(px, pz - 0.7)) * 0.2
		var rise := smoothstep(0.25, 1.45, spread)
		var qx := wx + (smooth_relief(wx * 0.05 + 0.13, wz * 0.05 + 0.57) - 0.5) * 2.4
		var qz := wz + (smooth_relief(wx * 0.05 + 0.61, wz * 0.05 + 0.29) - 0.5) * 2.4
		var spur := 1.0 - absf(smooth_relief(qx * 0.07 + 0.21, qz * 0.07 + 0.83) * 2.0 - 1.0)
		var rib := 1.0 - absf(smooth_relief(qx * 0.21 + 0.67, qz * 0.21 + 0.35) * 2.0 - 1.0)
		var chip := 1.0 - absf(smooth_relief(qx * 0.62 + 0.09, qz * 0.62 + 0.44) * 2.0 - 1.0)
		var flute := 1.0 - absf(smooth_relief(wx * 1.1 + 0.52, wz * 1.1 + 0.18) * 2.0 - 1.0)
		var wall := smoothstep(0.02, 0.8, rise)
		var flank := 4.0 * wall * (1.0 - wall)
		var block := smoothstep(0.0, 0.9, 1.0 - facet_relief(qx * 0.085 + 0.31, qz * 0.085 + 0.77))
		var shard := 1.0 - facet_relief(wx * 0.27 + 0.15, wz * 0.27 + 0.48)
		var peak := 0.36 + spur * spur * 0.85 + rib * 0.3 + block * 0.3 + shard * 0.14 + wall * wall * spur * 0.3 + wall * wall * wall * 0.4
		h = lerpf(h, 0.22 + (broad - 0.5) * 0.2, smoothstep(0.3, 1.55, base)) + _cliffs(wall * peak * 1.1 + flank * ((flute - 0.5) * 0.08 + (shard - 0.5) * 0.16))
	else:
		h += mountain * (ridge * ridge * 1.7 + ridge_fine * 0.55 - 0.5)
	h += smoothstep(-0.1, -0.5, base) * (mid - 0.5) * 0.2
	return h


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
