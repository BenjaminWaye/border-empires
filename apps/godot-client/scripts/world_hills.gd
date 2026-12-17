class_name WorldHills
extends RefCounted

## Hill tiles, exactly as the live game builds them; mirrors hill_rise in
## shaders/terrain_height.gdshaderinc. `WorldData.hill_flags` holds, a tile:
## 1 hill, 2/4/8/16 hill to the north/south/west/east, 32 built on.

const HILL_MOUNDS: Array[Vector4] = [
	Vector4(0.0, -0.18, 0.13, 0.28), Vector4(0.16, 0.10, 0.12, 0.25), Vector4(-0.15, 0.11, 0.12, 0.23),
	Vector4(0.05, -0.19, 0.12, 0.25), Vector4(0.17, 0.08, 0.13, 0.29), Vector4(-0.18, 0.07, 0.12, 0.23),
	Vector4(-0.06, -0.17, 0.13, 0.29), Vector4(0.14, 0.12, 0.12, 0.23), Vector4(-0.16, 0.09, 0.13, 0.26),
]


static func _is_hill(world: WorldData, x: int, y: int) -> bool:
	x = posmod(x, world.width)
	y = posmod(y, world.height)
	return world.hills[y * world.width + x] == 1 and world.terrain[y * world.width + x] == WorldData.TERRAIN_LAND


static func build_flags(world: WorldData) -> PackedByteArray:
	var width := world.width
	var flags := PackedByteArray()
	flags.resize(width * world.height)
	flags.fill(0)
	for y in world.height:
		for x in width:
			if not _is_hill(world, x, y):
				continue
			flags[y * width + x] = 1 | (2 if _is_hill(world, x, y - 1) else 0) | (4 if _is_hill(world, x, y + 1) else 0) | (8 if _is_hill(world, x - 1, y) else 0) | (16 if _is_hill(world, x + 1, y) else 0)
	for index in world.towns:
		flags[index] |= 32
	for index in world.docks:
		flags[index] |= 32
	return flags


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


static func _hill_shape(tx: int, tz: int, flags: int, at: Vector2) -> float:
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


## M59 (client-map-3d-afc-hill-cut.ts): AFC pad centres (world coordinates); the
## hill is cut to ground within PAD_FULL tiles of one and fades back to the
## normal dome by PAD_FADE (smoothstep). Mirrored in hill_bake.gdshader.
const PAD_FULL := 1.65
const PAD_FADE := 1.85
const MAX_PADS := 48
static var pads := PackedVector2Array()


static func pad_mask(world: WorldData, wx: float, wz: float) -> float:
	var best := 0.0
	for pad in pads:
		var dx := wx - pad.x
		var dz := wz - pad.y
		dx -= roundf(dx / world.width) * world.width
		dz -= roundf(dz / world.height) * world.height
		var d := sqrt(dx * dx + dz * dz)
		if d <= PAD_FULL:
			return 1.0
		if d < PAD_FADE:
			var t := 1.0 - (d - PAD_FULL) / (PAD_FADE - PAD_FULL)
			best = maxf(best, t * t * (3.0 - 2.0 * t))
	return best


static func rise(world: WorldData, wx: float, wz: float) -> float:
	var raw := _rise(world, wx, wz)
	return raw if pads.is_empty() or raw <= 0.0 else raw * (1.0 - pad_mask(world, wx, wz))


static func _rise(world: WorldData, wx: float, wz: float) -> float:
	var tx := floori(wx)
	var tz := floori(wz)
	if world.hill_flags.is_empty():
		return 0.0
	tx = posmod(tx, world.width)
	tz = posmod(tz, world.height)
	wx = fposmod(wx, world.width)
	wz = fposmod(wz, world.height)
	var flags := world.hill_flags[tz * world.width + tx]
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
