class_name RockMassif
extends Node3D
## Diorama look: the mountains as sculpted rock. The shapes come from the web
## client's massif code (flat-sided crags carved by droplet erosion, then
## broken into chipped pieces), baked by tools/bake-rock.mjs. This builds a
## mesh over the baked height and lights and colours it from the baked maps:
## hollows fall dark, raised edges are worn pale, light falls in flat tones.
## Ported from packages/client/src/client-map-3d-diorama/diorama-rock.ts.

const CELLS := 48
const CHUNK := 8
const MIN_RISE := 0.1
## How far each point is blended with its neighbours (0 keeps creases hard).
const SOFTEN := 0.0

var world: WorldData
var _material: ShaderMaterial


func setup(world_data: WorldData, fog: FogOfWar, sun: DirectionalLight3D, scan: Texture2D) -> void:
	world = world_data
	var meta := world.rock_meta
	var w := int(meta["width"])
	var d := int(meta["depth"])
	var shape := Image.create_from_data(w, d, false, Image.FORMAT_RGBAH, FileAccess.get_file_as_bytes("res://baked/rock_shape.bin"))
	var tone := Image.create_from_data(w, d, false, Image.FORMAT_RGBA8, FileAccess.get_file_as_bytes("res://baked/rock_tone.bin"))
	var material := ShaderMaterial.new()
	_material = material
	material.shader = load("res://shaders/rock_massif.gdshader")
	material.set_shader_parameter("shape_tex", ImageTexture.create_from_image(shape))
	material.set_shader_parameter("tone_tex", ImageTexture.create_from_image(tone))
	material.set_shader_parameter("scan_tex", scan)
	material.set_shader_parameter("relief_tex", Terrain._scan("rock_nor"))
	var facets: Dictionary = meta["facets"]
	var faces := Image.create_from_data(int(facets["width"]), int(facets["depth"]), false, Image.FORMAT_RGBAH, FileAccess.get_file_as_bytes("res://baked/rock_facets.bin"))
	material.set_shader_parameter("facet_tex", ImageTexture.create_from_image(faces))
	material.set_shader_parameter("facet_origin", Vector2i(int(facets["originX"]), int(facets["originZ"])))
	material.set_shader_parameter("facet_cells", float(facets["perTile"]))
	material.set_shader_parameter("rock_origin", Vector2(meta["minX"], meta["minZ"]))
	material.set_shader_parameter("rock_size", Vector2(meta["sizeX"], meta["sizeZ"]))
	material.set_shader_parameter("rock_scale", WorldData.ROCK_SCALE)
	material.set_shader_parameter("sun_direction", sun.global_transform.basis.z)
	var min_x := int(meta["minX"])
	var min_z := int(meta["minZ"])
	var triangles := 0
	for chunk_z in range(min_z, min_z + int(meta["sizeZ"]), CHUNK):
		for chunk_x in range(min_x, min_x + int(meta["sizeX"]), CHUNK):
			var positions := PackedVector3Array()
			var normals := PackedVector3Array()
			var indices := PackedInt32Array()
			for tz in range(chunk_z, mini(chunk_z + CHUNK, min_z + int(meta["sizeZ"]))):
				for tx in range(chunk_x, mini(chunk_x + CHUNK, min_x + int(meta["sizeX"]))):
					if _near_mountain(tx, tz) and (fog == null or fog.is_explored(world.index_of(tx, tz))):
						_tile(tx, tz, positions, normals, indices)
			if indices.is_empty():
				continue
			var arrays := []
			arrays.resize(Mesh.ARRAY_MAX)
			arrays[Mesh.ARRAY_VERTEX] = positions
			arrays[Mesh.ARRAY_NORMAL] = normals
			arrays[Mesh.ARRAY_INDEX] = indices
			var mesh := ArrayMesh.new()
			mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
			var instance := MeshInstance3D.new()
			instance.mesh = mesh
			instance.material_override = material
			add_child(instance)
			triangles += indices.size() / 3
	print("rock massif: %d triangles" % triangles)


## Draws the massif in under the cliff pieces set into it.
func tuck(amount: float) -> void:
	_material.set_shader_parameter("tuck", amount)


func _near_mountain(tx: int, tz: int) -> bool:
	for dz in range(-2, 3):
		for dx in range(-2, 3):
			if world.in_bounds(tx + dx, tz + dz) and world.terrain[world.index_of(tx + dx, tz + dz)] == WorldData.TERRAIN_MOUNTAIN:
				return true
	return false


## One tile of rock: a grid of CELLS x CELLS quads, kept only where rock stands.
## Vertices just outside the rock are sunk, so its foot goes into the ground.
## Normals are smooth and taken from the heights (one ring past the tile, so
## neighbouring tiles agree along their shared edge).
func _tile(tx: int, tz: int, positions: PackedVector3Array, normals: PackedVector3Array, indices: PackedInt32Array) -> void:
	var side := CELLS + 1
	var wide := side + 2
	var raw_wide := wide + 2
	var step := 1.0 / CELLS
	var raw := PackedFloat32Array()
	raw.resize(raw_wide * raw_wide)
	var any := false
	for j in raw_wide:
		for i in raw_wide:
			var rise := world.rock_rise(tx + (i - 2) * step, tz + (j - 2) * step)
			raw[j * raw_wide + i] = rise
			any = any or rise > MIN_RISE
	if not any:
		return
	# The bake leaves rows of tiny teeth along ridges, one sample wide,
	# and each throws a streak of shadow down the face. Blend each point with
	# its neighbours so a crest is a clean line; the ground line is
	# kept as it is.
	var rises := _soften(raw, raw_wide, SOFTEN)
	# The ground under rock is nearly level: its corners are enough.
	var g00 := world.height_at(tx, tz, false)
	var g10 := world.height_at(tx + 1.0, tz, false)
	var g01 := world.height_at(tx, tz + 1.0, false)
	var g11 := world.height_at(tx + 1.0, tz + 1.0, false)
	var base := positions.size()
	for j in side:
		for i in side:
			var u := i * step
			var v := j * step
			var ground := lerpf(lerpf(g00, g10, u), lerpf(g01, g11, u), v)
			var k := (j + 1) * wide + i + 1
			var rise := rises[k]
			positions.append(Vector3(tx + u, ground - WorldData.ROCK_SEAT + rise if rise > 0.002 else ground - 0.3, tz + v))
			normals.append(Vector3(rises[k - 1] - rises[k + 1], 2.0 * step, rises[k - wide] - rises[k + wide]).normalized())
	for j in CELLS:
		for i in CELLS:
			var k := (j + 1) * wide + i + 1
			# Keep every quad that touches rock, down to the sunk rim, so the
			# foot runs into the ground instead of ending in square notches.
			if rises[k] <= 0.002 and rises[k + 1] <= 0.002 and rises[k + wide] <= 0.002 and rises[k + wide + 1] <= 0.002:
				continue
			var a := base + j * side + i
			# Split each quad along its more level diagonal, so a crease that
			# runs across the grid is a line and not a row of teeth.
			if absf(rises[k] - rises[k + wide + 1]) < absf(rises[k + 1] - rises[k + wide]):
				indices.append_array([a, a + 1, a + side + 1, a, a + side + 1, a + side])
			else:
				indices.append_array([a, a + 1, a + side, a + 1, a + side + 1, a + side])


## One pass of blending each point with its eight neighbours. Returns a grid
## one ring smaller on every side.
static func _soften(from: PackedFloat32Array, from_wide: int, amount: float) -> PackedFloat32Array:
	var wide := from_wide - 2
	var out := PackedFloat32Array()
	out.resize(wide * wide)
	for j in wide:
		for i in wide:
			var k := (j + 1) * from_wide + i + 1
			var here := from[k]
			if here <= 0.002:
				out[j * wide + i] = here
				continue
			out[j * wide + i] = here * (1.0 - amount) + amount * (here * 0.25 + (from[k - 1] + from[k + 1] + from[k - from_wide] + from[k + from_wide]) * 0.125 + (from[k - from_wide - 1] + from[k - from_wide + 1] + from[k + from_wide - 1] + from[k + from_wide + 1]) * 0.0625)
	return out
