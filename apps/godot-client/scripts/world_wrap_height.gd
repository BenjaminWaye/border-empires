class_name WorldWrapHeight
extends RefCounted
## The ground's height on a world that wraps on both axes (the web's
## wrapX/wrapY). Mirrors surface_with() in shaders/terrain_height.gdshaderinc:
## the last WRAP_BAND tiles before each seam fade the ground's noise into the
## noise just past the start of the world, so the surface meets itself at the
## seam and picking and props agree with what is drawn there.

const WRAP_BAND := 8.0


## Height at any point, inside the world or on one of its copies past a seam.
static func height(world: WorldData, wx: float, wz: float, with_rock: bool) -> float:
	var cx := fposmod(wx, world.width)
	var cz := fposmod(wz, world.height)
	var tx := smoothstep(world.width - WRAP_BAND, world.width, cx)
	var tz := smoothstep(world.height - WRAP_BAND, world.height, cz)
	var h := world.height_raw(cx, cz, with_rock)
	if tx > 0.0:
		h = lerpf(h, world.height_raw(cx - world.width, cz, with_rock), tx)
	if tz > 0.0:
		var below := world.height_raw(cx, cz - world.height, with_rock)
		if tx > 0.0:
			below = lerpf(below, world.height_raw(cx - world.width, cz - world.height, with_rock), tx)
		h = lerpf(h, below, tz)
	return h


## Same blend for the Diorama coast's share of land (coast_share in the shader).
static func coast(world: WorldData, wx: float, wz: float) -> Vector2:
	var cx := fposmod(wx, world.width)
	var cz := fposmod(wz, world.height)
	var tx := smoothstep(world.width - WRAP_BAND, world.width, cx)
	var tz := smoothstep(world.height - WRAP_BAND, world.height, cz)
	var s := world.coast_share_raw(cx, cz)
	if tx > 0.0:
		s = s.lerp(world.coast_share_raw(cx - world.width, cz), tx)
	if tz > 0.0:
		var below := world.coast_share_raw(cx, cz - world.height)
		if tx > 0.0:
			below = below.lerp(world.coast_share_raw(cx - world.width, cz - world.height), tx)
		s = s.lerp(below, tz)
	return s
