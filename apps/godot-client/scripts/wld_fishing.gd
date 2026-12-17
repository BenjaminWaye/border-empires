class_name WldFishing
extends RefCounted
## Where a fishing site stands and which way it faces
## (client-food-tile-placement.ts, client-map-3d-fishing.ts): its water side
## (model +x) turns toward an edge-adjacent sea tile, else a corner one, else a
## quarter turn stable per tile; the whole site moves 0.132 tiles toward that
## water (0.01 on a diagonal so the turned apron stays in its tile).

const CARDINALS: Array[Vector2i] = [Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0), Vector2i(0, -1)]
const DIAGONALS: Array[Vector2i] = [Vector2i(1, 1), Vector2i(-1, 1), Vector2i(-1, -1), Vector2i(1, -1)]


## [yaw, offset (Vector2, tiles)] for the site on world tile (x, y).
static func placement(world: WorldData, x: int, y: int) -> Array:
	var turn := quarter(x, y)
	for group: Array[Vector2i] in [CARDINALS, DIAGONALS]:
		var wet: Array[Vector2i] = []
		for d in group:
			var terrain := world.terrain[WorldWrap.index(world, x + d.x, y + d.y)]
			if terrain == WorldData.TERRAIN_SEA or terrain == WorldData.TERRAIN_COASTAL_SEA:
				wet.append(d)
		if not wet.is_empty():
			var water := wet[turn % wet.size()]
			var shift := 0.01 if water.x != 0 and water.y != 0 else 0.132
			return [atan2(-water.y, water.x), Vector2(water) * shift]
	return [turn * PI * 0.5, Vector2.ZERO]


## farmlandYawAt as a quarter-turn count 0..3.
static func quarter(x: int, y: int) -> int:
	var h := ((x * 374761393) ^ (y * 668265263)) & 0xFFFFFFFF
	h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
	h = (h ^ (h >> 16)) & 0xFFFFFFFF
	return h % 4
