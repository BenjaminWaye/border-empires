class_name RockChunksTest
extends RefCounted
## Checks for the chunked rock (scripts/rock_chunk_store.gd, rock_chunk_build.gd)
## against a tiny store written here: one mountain tile under a pyramid.

const FOLDER := "user://test-rock"
const CELLS := 48
const MARGIN := 2


static func run(world: WorldData, check: Callable) -> void:
	var tile := -1
	for index in world.terrain.size():
		if world.terrain[index] == WorldData.TERRAIN_MOUNTAIN and index % world.width > 8 and index / world.width > 8:
			tile = index
			break
	var tx := tile % world.width
	var tz := tile / world.width
	_write(world, tx, tz)
	var store := RockChunkStore.open(FOLDER)
	check.call(store != null and store.fits(world), "a baked rock folder opens for its own world")
	check.call(RockChunkStore.open(FOLDER + "/missing") == null, "a folder without an index is no store")
	check.call(store.chunks[0].has(Vector2i(tx / 8, tz / 8)) and store.chunks[0].size() == 1, "the index lists the chunk")
	check.call(absf(store.rise(tx + 0.5, tz + 0.5) - 1.0) < 0.02 and store.rise(tx + 3.5, tz + 0.5) == 0.0, "low-detail height: the summit and bare ground")
	var flags := PackedByteArray()
	flags.resize(64)
	var request := {"path": store.chunk_file(0, Vector2i(tx / 8, tz / 8)), "world": world, "height_scale": store.height_scale, "size": 8, "origin": Vector2i(tx / 8, tz / 8) * 8, "flags": flags, "textures": true}
	RockChunkBuild.run(request)
	check.call(request["result"]["ok"] and not request["result"].has("mesh"), "an unexplored tile gets no rock")
	flags[(tz % 8) * 8 + tx % 8] = 1
	RockChunkBuild.run(request)
	var result: Dictionary = request["result"]
	check.call(result["ok"] and result["triangles"] == CELLS * CELLS * 2, "an explored mountain tile is meshed in full (%d triangles)" % result.get("triangles", 0))
	var size := CELLS + 1 + MARGIN * 2
	check.call((result["shape"] as Texture2D).get_width() == size and (result["tone"] as Texture2D).get_height() == size, "its maps cover the tile and the margin")
	var bounds: AABB = (result["mesh"] as ArrayMesh).get_aabb()
	check.call(bounds.position.x >= tx - 0.001 and bounds.end.x <= tx + 1.001 and bounds.size.y > 0.9, "the mesh stands on its tile, a tile high")
	# The grid point of the summit sits at the centre of its texel.
	var uv: Vector2 = (Vector2(tx + 0.5, tz + 0.5) - result["origin"]) / result["size"]
	check.call(absf(uv.x * size - (CELLS / 2 + MARGIN + 0.5)) < 0.001, "world positions map to texel centres")
	# No stray geometry: every vertex is a real number inside its own tile, no
	# index points past the vertices, and no triangle is a sliver.
	var arrays := (result["mesh"] as ArrayMesh).surface_get_arrays(0)
	var vertices: PackedVector3Array = arrays[Mesh.ARRAY_VERTEX]
	var indices: PackedInt32Array = arrays[Mesh.ARRAY_INDEX]
	var low := INF
	var high := -INF
	for corner: Vector2 in [Vector2(0, 0), Vector2(1, 0), Vector2(0, 1), Vector2(1, 1)]:
		low = minf(low, world.height_at(tx + corner.x, tz + corner.y, false))
		high = maxf(high, world.height_at(tx + corner.x, tz + corner.y, false))
	var sound := indices.size() % 3 == 0
	for vertex in vertices:
		sound = sound and vertex.is_finite() and vertex.x >= tx - 0.001 and vertex.x <= tx + 1.001 and vertex.z >= tz - 0.001 and vertex.z <= tz + 1.001 and vertex.y >= low - 0.301 and vertex.y <= high + 1.001
	for i in range(0, indices.size() - 2, 3):
		sound = sound and maxi(indices[i], maxi(indices[i + 1], indices[i + 2])) < vertices.size()
		if sound:
			var a := vertices[indices[i]]
			var b := vertices[indices[i + 1]]
			var c := vertices[indices[i + 2]]
			sound = (b - a).cross(c - a).length() > 1e-7 and maxf(a.distance_to(b), maxf(b.distance_to(c), c.distance_to(a))) < 0.5 + high - low
	check.call(sound, "no vertex is outside its tile or not a number, and no triangle is degenerate")
	# A river that leaves the map at the bottom and returns at the top is two
	# runs, not one ribbon across the map.
	var runs := Props.river_runs([{"wx": 5, "wy": 318}, {"wx": 5, "wy": 319}, {"wx": 5, "wy": 0}, {"wx": 6, "wy": 1}])
	check.call(runs.size() == 2 and runs[0].size() == 2 and runs[1].size() == 2, "a river that wraps round the map is cut at the edge")
	request["path"] = FOLDER + "/L0/none.rock"
	RockChunkBuild.run(request)
	check.call(not request["result"]["ok"], "a missing chunk file fails cleanly")


## One level-0 chunk in the tool's format: a pyramid one tile high on (tx, tz).
static func _write(world: WorldData, tx: int, tz: int) -> void:
	DirAccess.make_dir_recursive_absolute(FOLDER + "/L0")
	var size := CELLS + 1 + MARGIN * 2
	var raw := PackedByteArray()
	raw.resize(32 + size * size * 11)
	for i in 4:
		raw[i] = "BRC1".unicode_at(i)
	raw.encode_u16(6, CELLS)
	raw.encode_s32(8, tx)
	raw.encode_s32(12, tz)
	raw.encode_u16(16, 1)
	raw.encode_u16(18, 1)
	raw.encode_u16(20, MARGIN)
	raw.encode_u16(22, size)
	raw.encode_u16(24, size)
	var coarse := PackedByteArray()
	var coarse_width := world.width * 4 + 1
	coarse.resize(coarse_width * (world.height * 4 + 1))
	for r in size:
		for c in size:
			var x := float(c - MARGIN) / CELLS - 0.5
			var z := float(r - MARGIN) / CELLS - 0.5
			var rise := clampf(1.0 - 2.0 * maxf(absf(x), absf(z)), 0.0, 1.0)
			raw.encode_u16(32 + (r * size + c) * 2, int(rise * 8192.0))
			if (c - MARGIN) % 12 == 0 and (r - MARGIN) % 12 == 0 and c >= MARGIN and r >= MARGIN:
				coarse[(tz * 4 + (r - MARGIN) / 12) * coarse_width + tx * 4 + (c - MARGIN) / 12] = int(rise * 40.0)
	_store(FOLDER + "/L0/%d_%d.rock" % [tx / 8, tz / 8], raw)
	_store(FOLDER + "/coarse.bin", coarse)
	var index := {"format": 1, "seed": world.seed, "width": world.width, "height": world.height, "region": [0, 0, world.width, world.height], "cells": CELLS, "chunkTiles": 8, "levels": 1, "margin": MARGIN, "heightScale": 8192, "coarse": {"file": "coarse.bin", "cells": 4, "scale": 40}, "chunks": [[tx / 8, tz / 8]]}
	FileAccess.open(FOLDER + "/index.json", FileAccess.WRITE).store_string(JSON.stringify(index))


static func _store(path: String, raw: PackedByteArray) -> void:
	var file := FileAccess.open(path, FileAccess.WRITE)
	file.store_32(raw.size())
	file.store_buffer(raw.compress(FileAccess.COMPRESSION_ZSTD))
