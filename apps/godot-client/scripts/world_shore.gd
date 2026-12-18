class_name WorldShore
extends RefCounted
## Land tiles are 100% land (the web's rule: client-map-3d-heightfield draws every
## land tile whole, above the water, and its shore fringe lives in the sea tiles
## beside it). The Diorama coast used to cut a smoothed shoreline straight
## through land tiles, so a beach, a town or a dock on the last land tile could
## end up under water. This is the land guard: a field, RES texels a tile, that
## is 1 on every land tile, stays 1 for FLAT tiles into the sea tile beside it
## and eases to 0 over FAR (distance to the nearest land tile's square), so the
## beach slope and the waterline curve exist only inside water tiles.
## Mirrored by shore_ramp() in shaders/terrain_height.gdshaderinc.

const RES := 4
const FLAT := 0.1
const FAR := 0.72
## Land never dips below this near the coast (the web pins coast corners a hair above the water).
const LAND_FLOOR := 0.03


static func build(world: WorldData) -> PackedByteArray:
	var w := world.width
	var h := world.height
	var dry := PackedByteArray()
	dry.resize(w * h)
	for i in w * h:
		dry[i] = 1 if world.terrain[i] == WorldData.TERRAIN_LAND or world.terrain[i] == WorldData.TERRAIN_MOUNTAIN else 0
	var field := PackedByteArray()
	field.resize(w * h * RES * RES)
	for ty in h:
		for tx in w:
			var base := ty * w + tx
			if dry[base] == 1:
				for sy in RES:
					var row := (ty * RES + sy) * w * RES + tx * RES
					for sx in RES:
						field[row + sx] = 255
				continue
			var near: Array[Vector2i] = []
			for dy in range(-1, 2):
				for dx in range(-1, 2):
					if (dx != 0 or dy != 0) and dry[posmod(ty + dy, h) * w + posmod(tx + dx, w)] == 1:
						near.append(Vector2i(dx, dy))
			if near.is_empty():
				continue
			for sy in RES:
				for sx in RES:
					var px := (sx + 0.5) / RES
					var pz := (sy + 0.5) / RES
					var best := 9.0
					for n in near:
						var gx := maxf(maxf(float(n.x) - px, px - float(n.x + 1)), 0.0)
						var gz := maxf(maxf(float(n.y) - pz, pz - float(n.y + 1)), 0.0)
						best = minf(best, sqrt(gx * gx + gz * gz))
					field[(ty * RES + sy) * w * RES + tx * RES + sx] = int(round(255.0 * (1.0 - smoothstep(FLAT, FAR, best))))
	return field


## Bilinear, wrapping, as the GPU reads the field.
static func ramp(world: WorldData, wx: float, wz: float) -> float:
	var field := world.shore_ramp
	if field.is_empty():
		return 0.0
	var w := world.width * RES
	var h := world.height * RES
	var fx := wx * RES - 0.5
	var fz := wz * RES - 0.5
	var tx := fx - floorf(fx)
	var tz := fz - floorf(fz)
	var x0 := posmod(floori(fx), w)
	var x1 := (x0 + 1) % w
	var z0 := posmod(floori(fz), h) * w
	var z1 := (posmod(floori(fz), h) + 1) % h * w
	return lerpf(lerpf(field[z0 + x0], field[z0 + x1], tx), lerpf(field[z1 + x0], field[z1 + x1], tx), tz) / 255.0


static func image(world: WorldData) -> Image:
	return Image.create_from_data(world.width * RES, world.height * RES, false, Image.FORMAT_R8, world.shore_ramp)
