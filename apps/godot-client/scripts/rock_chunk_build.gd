class_name RockChunkBuild
extends RefCounted
## Turns one baked rock chunk file into a mesh and its two maps. Runs on a
## worker thread (see scripts/rock_chunks.gd); touches nothing but its request.
## The mesh is the one scripts/rock_massif.gd builds from the demo bake: a grid
## of quads per tile, kept only where rock stands, its foot sunk in the ground.

const MIN_RISE := 0.1
const HEADER := 32


## request: path, world (WorldData, read only), height_scale, size (tiles a
## chunk side), origin (Vector2i, the chunk's first tile), flags (1 per tile of
## the chunk square that may be drawn: holds rock and is explored), textures
## (false to rebuild the mesh only). Fills request["result"].
static func run(request: Dictionary) -> void:
	var started := Time.get_ticks_usec()
	var file := FileAccess.get_file_as_bytes(request["path"])
	if file.size() < 8:
		request["result"] = {"ok": false}
		return
	var raw := file.slice(4).decompress(file.decode_u32(0), FileAccess.COMPRESSION_ZSTD)
	if raw.size() < HEADER or raw.slice(0, 4).get_string_from_ascii() != "BRC1":
		request["result"] = {"ok": false}
		return
	var cells := raw.decode_u16(6)
	var x0 := raw.decode_s32(8)
	var z0 := raw.decode_s32(12)
	var tiles_x := raw.decode_u16(16)
	var tiles_z := raw.decode_u16(18)
	var margin := raw.decode_u16(20)
	var w := raw.decode_u16(22)
	var h := raw.decode_u16(24)
	if raw.size() != HEADER + w * h * 11:
		request["result"] = {"ok": false}
		return
	var result := {"ok": true}
	if request["textures"]:
		var shape := Image.create_from_data(w, h, false, Image.FORMAT_RGBAH, raw.slice(HEADER + w * h * 2, HEADER + w * h * 10))
		var tone := Image.create_from_data(w, h, false, Image.FORMAT_R8, raw.slice(HEADER + w * h * 10))
		result["shape"] = ImageTexture.create_from_image(shape)
		result["tone"] = ImageTexture.create_from_image(tone)
		# Point c of the grid sits at the centre of texel c + margin.
		result["origin"] = Vector2(x0 - (margin + 0.5) / cells, z0 - (margin + 0.5) / cells)
		result["size"] = Vector2(float(w) / cells, float(h) / cells)
	var rises := PackedFloat32Array()
	rises.resize(w * h)
	var scale: float = WorldData.ROCK_SCALE / float(request["height_scale"])
	for i in w * h:
		rises[i] = raw.decode_u16(HEADER + i * 2) * scale
	var world: WorldData = request["world"]
	var flags: PackedByteArray = request["flags"]
	var size: int = request["size"]
	var origin: Vector2i = request["origin"]
	var positions := PackedVector3Array()
	var normals := PackedVector3Array()
	var indices := PackedInt32Array()
	for tz in range(z0, z0 + tiles_z):
		for tx in range(x0, x0 + tiles_x):
			if flags[(tz - origin.y) * size + tx - origin.x] == 1:
				_tile(world, rises, w, (tz - z0) * cells + margin, (tx - x0) * cells + margin, cells, tx, tz, positions, normals, indices)
	if not indices.is_empty():
		var arrays := []
		arrays.resize(Mesh.ARRAY_MAX)
		arrays[Mesh.ARRAY_VERTEX] = positions
		arrays[Mesh.ARRAY_NORMAL] = normals
		arrays[Mesh.ARRAY_INDEX] = indices
		var mesh := ArrayMesh.new()
		mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
		result["mesh"] = mesh
	result["triangles"] = indices.size() / 3
	result["msec"] = (Time.get_ticks_usec() - started) / 1000.0
	request["result"] = result


## One tile of rock: `cells` x `cells` quads, kept only where rock stands.
## Vertices just outside the rock are sunk, so its foot goes into the ground.
## Normals come from the heights one ring past the tile, so neighbouring tiles
## (and chunks: the margin holds that ring) agree along their shared edge.
static func _tile(world: WorldData, rises: PackedFloat32Array, w: int, row: int, column: int, cells: int, tx: int, tz: int, positions: PackedVector3Array, normals: PackedVector3Array, indices: PackedInt32Array) -> void:
	var any := false
	for j in range(-1, cells + 2):
		var k := (row + j) * w + column - 1
		for i in cells + 3:
			if rises[k + i] > MIN_RISE:
				any = true
				break
		if any:
			break
	if not any:
		return
	var side := cells + 1
	var step := 1.0 / cells
	# The ground under rock is nearly level: its corners are enough.
	var g00 := world.height_at(tx, tz, false)
	var g10 := world.height_at(tx + 1.0, tz, false)
	var g01 := world.height_at(tx, tz + 1.0, false)
	var g11 := world.height_at(tx + 1.0, tz + 1.0, false)
	var base := positions.size()
	for j in side:
		var v := j * step
		var left := lerpf(g00, g01, v)
		var right := lerpf(g10, g11, v)
		var k := (row + j) * w + column
		for i in side:
			var u := i * step
			var ground := lerpf(left, right, u)
			var rise := rises[k]
			positions.append(Vector3(tx + u, ground - WorldData.ROCK_SEAT + rise if rise > 0.002 else ground - 0.3, tz + v))
			normals.append(Vector3(rises[k - 1] - rises[k + 1], 2.0 * step, rises[k - w] - rises[k + w]).normalized())
			k += 1
	for j in cells:
		var k := (row + j) * w + column
		var a := base + j * side
		for i in cells:
			# Keep every quad that touches rock, down to the sunk rim, so the
			# foot runs into the ground instead of ending in square notches.
			if rises[k] > 0.002 or rises[k + 1] > 0.002 or rises[k + w] > 0.002 or rises[k + w + 1] > 0.002:
				indices.append_array([a, a + 1, a + side, a + 1, a + side + 1, a + side])
			k += 1
			a += 1
