class_name WorldShoreTest
extends RefCounted
## Land tiles are 100% land (the web's rule): in the Diorama ground no point of a
## land or mountain tile is ever below the waterline, so nothing placed on land
## can end up in the water, whatever the coast shape; the shore shaping lives
## in the sea tiles. Regression for "things end up in the water".


static func run(world: WorldData, check: Callable) -> void:
	var diorama := WorldData.load_from("res://data/world.json", "res://data/world.bin.gz")
	diorama.diorama_relief = true
	diorama.prepare_diorama_ground()
	var w := diorama.width
	var h := diorama.height
	var coast_tiles := 0
	var lowest := 9.0
	var offsets := [0.02, 0.25, 0.5, 0.75, 0.98]
	for index in range(0, w * h, 3):
		if not diorama.is_land(index) and diorama.terrain[index] != WorldData.TERRAIN_MOUNTAIN:
			continue
		var x := index % w
		var y := index / w
		var wet := false
		for d: Vector2i in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1), Vector2i(1, 1), Vector2i(-1, -1), Vector2i(1, -1), Vector2i(-1, 1)]:
			var t := diorama.terrain[WorldWrap.index(diorama, x + d.x, y + d.y)]
			wet = wet or t == WorldData.TERRAIN_SEA or t == WorldData.TERRAIN_COASTAL_SEA
		if not wet:
			continue
		coast_tiles += 1
		for ox: float in offsets:
			for oy: float in offsets:
				lowest = minf(lowest, diorama.height_at(x + ox, y + oy, false))
	check.call(coast_tiles > 200, "the world has coast land tiles to check (%d)" % coast_tiles)
	check.call(lowest > 0.0, "every point of a coastal land tile is above the water (lowest %.3f)" % lowest)
	# The guard field is 1 on land and 0 away from the coast.
	var land := diorama.towns[0]
	check.call(WorldShore.ramp(diorama, land % w + 0.5, land / w + 0.5) > 0.99, "the shore guard is full on a land tile")
	check.call(WorldShore.ramp(diorama, 0.5, 0.5) < 0.01 or diorama.terrain[0] != WorldData.TERRAIN_SEA, "the shore guard is empty in open sea")
