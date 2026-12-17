class_name Meadow
extends Node3D
## Small life on open grassland: grass tufts, low shrubs and patches of
## wildflowers, sized against the town models (a town fills a tile; a tuft is
## a tenth of one). Nothing is placed in the middle of a tile, so markers and
## ownership dashes stay clear. Tiles are added as the storm clears; each map
## block keeps one MultiMesh per kind, rebuilt when the block gains tiles.

const BLOCK := 24
const VISIBLE_DISTANCE := 120.0
const GRASSY_BIOMES := [0, 4, 6, 8, 9]
const KINDS := ["tuft", "shrub", "flower"]
const FLOWER_TINTS := [Color(0.92, 0.7, 0.14), Color(0.8, 0.28, 0.2)]

var world: WorldData
var _meshes := {}
var _materials := {}
## "kind:bx:by" -> Array of [Transform3D, Color]
var _held := {}
var _nodes := {}
var _dirty := {}
var _done := {}


func setup(world_data: WorldData) -> void:
	world = world_data
	_meshes["tuft"] = _tuft_mesh()
	_meshes["shrub"] = _shrub_mesh()
	_meshes["flower"] = _flower_mesh()
	for kind: String in KINDS:
		var material := StandardMaterial3D.new()
		material.vertex_color_use_as_albedo = true
		material.roughness = 1.0
		material.cull_mode = BaseMaterial3D.CULL_DISABLED
		if kind == "flower":
			material.emission_enabled = true
			material.emission = Color(1, 1, 1)
			material.emission_energy_multiplier = 0.0
			material.shading_mode = BaseMaterial3D.SHADING_MODE_PER_VERTEX
		_materials[kind] = material


## Decorates newly revealed tiles; returns how many pieces were placed.
func add_tiles(indices: PackedInt32Array) -> int:
	var placed := 0
	for index in indices:
		if _done.has(index):
			continue
		_done[index] = true
		placed += _tile(index)
	for key: String in _dirty:
		_rebuild(key)
	_dirty.clear()
	return placed


func _tile(index: int) -> int:
	if not world.is_land(index) or world.is_forest(index) or not (int(world.biome[index]) in GRASSY_BIOMES):
		return 0
	var x := index % world.width
	var y := index / world.width
	var placed := 0
	# Grass grows in loose clumps of a few tufts with bare turf between.
	var lush := world.relief(x * 0.11 + 0.37, y * 0.11 + 0.82)
	for group in 2:
		if WorldData.hash01(x, y, 2090 + group) > lerpf(0.4, 0.75, smoothstep(0.3, 0.7, lush)):
			continue
		var centre := _spot(x, y, 2100 + group * 7)
		if centre.x < 0.0:
			continue
		for i in 3 + int(WorldData.hash01(x, y, 2120 + group) * 3.0):
			var salt := 2130 + group * 40 + i * 3
			var spot := centre + Vector2(WorldData.hash01(x, y, salt) - 0.5, WorldData.hash01(x, y, salt + 1) - 0.5) * 0.2
			if not _clear(x, y, spot):
				continue
			var size := lerpf(0.07, 0.11, WorldData.hash01(x, y, salt + 2))
			var shade := lerpf(0.8, 1.05, WorldData.hash01(x, y, salt + 60))
			placed += _put("tuft", x, y, spot, size, Color(shade, shade, shade * 0.85), salt + 90)
	# Shrubs gather in loose thickets.
	var thicket := world.relief(x * 0.23 + 0.11, y * 0.23 + 0.57)
	if thicket > 0.56 and WorldData.hash01(x, y, 2299) < 0.6:
		var centre := _spot(x, y, 2310)
		if centre.x >= 0.0:
			for i in 3 + int(WorldData.hash01(x, y, 2300) * 3.0):
				var spot := centre + Vector2(WorldData.hash01(x, y, 2320 + i) - 0.5, WorldData.hash01(x, y, 2330 + i) - 0.5) * 0.4
				if not _clear(x, y, spot):
					continue
				var size := lerpf(0.2, 0.34, WorldData.hash01(x, y, 2340 + i))
				var shade := lerpf(0.75, 1.0, WorldData.hash01(x, y, 2360 + i))
				placed += _put("shrub", x, y, spot, size, Color(shade * 0.9, shade, shade * 0.8), 2380 + i)
	# Wildflowers: a drift of one warm colour, here and there.
	var bloom := world.relief(x * 0.31 + 0.66, y * 0.31 + 0.29)
	if bloom > 0.6 and WorldData.hash01(x, y, 2399) < 0.55:
		var centre := _spot(x, y, 2410)
		if centre.x >= 0.0:
			var tint: Color = FLOWER_TINTS[int(WorldData.hash01(x / 3, y / 3, 2405) * 1.99)]
			for i in 9 + int(WorldData.hash01(x, y, 2400) * 6.0):
				var spot := centre + Vector2(WorldData.hash01(x, y, 2420 + i) - 0.5, WorldData.hash01(x, y, 2440 + i) - 0.5) * 0.26
				if not _clear(x, y, spot):
					continue
				placed += _put("flower", x, y, spot, lerpf(0.04, 0.055, WorldData.hash01(x, y, 2450 + i)), tint, 2480 + i)
	return placed


## A point in the tile that passes _clear; x < 0 when it does not.
func _spot(x: int, y: int, salt: int) -> Vector2:
	var spot := Vector2(x + WorldData.hash01(x, y, salt), y + WorldData.hash01(x, y, salt + 1))
	return spot if _clear(x, y, spot) else Vector2(-1, -1)


## Clear of the tile's middle (markers), of beach, water, rock and steep ground.
func _clear(x: int, y: int, spot: Vector2) -> bool:
	if Vector2(spot.x - x - 0.5, spot.y - y - 0.5).length() < 0.3:
		return false
	var ground := world.height_at(spot.x, spot.y)
	return ground > 0.07 and ground < 0.4 and world.rock_rise(spot.x, spot.y) < 0.02


func _put(kind: String, x: int, y: int, spot: Vector2, size: float, tint: Color, salt: int) -> int:
	var key := "%s:%d:%d" % [kind, x / BLOCK, y / BLOCK]
	if not _held.has(key):
		_held[key] = []
	var basis := Basis(Vector3.UP, WorldData.hash01(x, y, salt) * TAU).scaled(Vector3(size, size * lerpf(0.8, 1.25, WorldData.hash01(x, y, salt + 50)), size))
	_held[key].append([Transform3D(basis, Vector3(spot.x, world.height_at(spot.x, spot.y) - 0.004, spot.y)), tint])
	_dirty[key] = true
	return 1


func _rebuild(key: String) -> void:
	var kind := key.get_slice(":", 0)
	var held: Array = _held[key]
	var instance: MultiMeshInstance3D = _nodes.get(key)
	if instance == null:
		instance = MultiMeshInstance3D.new()
		instance.material_override = _materials[kind]
		instance.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON if kind == "shrub" else GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		instance.visibility_range_end = VISIBLE_DISTANCE if kind != "flower" else VISIBLE_DISTANCE * 0.7
		instance.visibility_range_end_margin = 12.0
		instance.visibility_range_fade_mode = GeometryInstance3D.VISIBILITY_RANGE_FADE_SELF
		add_child(instance)
		_nodes[key] = instance
	var multi := MultiMesh.new()
	multi.transform_format = MultiMesh.TRANSFORM_3D
	multi.use_colors = true
	multi.mesh = _meshes[kind]
	multi.instance_count = held.size()
	for i in held.size():
		multi.set_instance_transform(i, held[i][0])
		multi.set_instance_color(i, held[i][1])
	instance.multimesh = multi


func _commit(tool: SurfaceTool) -> ArrayMesh:
	tool.generate_normals()
	return tool.commit()


## A rounded clump of short blades one unit across, darker than the turf.
func _tuft_mesh() -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	var root := Color(0.05, 0.12, 0.03)
	var tip := Color(0.17, 0.3, 0.08)
	for blade in 14:
		var turn := blade * 2.39996
		var reach := 0.12 + 0.36 * sqrt(float(blade) / 14.0)
		var out := Vector3(cos(turn), 0.0, sin(turn))
		var side := Vector3(-out.z, 0.0, out.x) * 0.2
		# Tall in the middle, low at the rim: a dome, not a starburst.
		var top := out * (reach * 1.25) + Vector3.UP * (0.62 - reach * 0.85)
		for corner: Array in [[out * reach * 0.5 - side, root], [out * reach * 0.5 + side, root], [top, tip]]:
			tool.set_color(corner[1])
			tool.add_vertex(corner[0])
	return _commit(tool)


## A low rounded bush one unit across, lighter on top.
func _shrub_mesh() -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	var rings := 4
	var around := 7
	var point := func(ring: int, step: int) -> Vector3:
		var up := float(ring) / rings
		var radius := sin(up * PI * 0.5 + PI * 0.5) if ring > 0 else 1.0
		radius *= 0.5 * (0.85 + 0.3 * fmod(step * 0.47 + ring * 0.31, 1.0))
		var turn := step * TAU / around + ring * 0.35
		return Vector3(cos(turn) * radius, up * 0.62, sin(turn) * radius)
	for ring in rings:
		for step in around:
			var a: Vector3 = point.call(ring, step)
			var b: Vector3 = point.call(ring, step + 1)
			var c: Vector3 = point.call(ring + 1, step)
			var d: Vector3 = point.call(ring + 1, step + 1)
			for corner: Vector3 in [a, c, b, b, c, d]:
				var light := corner.y / 0.62
				tool.set_color(Color(0.05, 0.13, 0.04).lerp(Color(0.2, 0.36, 0.1), light))
				tool.add_vertex(corner)
	return _commit(tool)


## A flower head: two crossed petals a unit wide on a short stalk.
func _flower_mesh() -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	for turn: float in [0.0, PI * 0.5]:
		var out := Vector3(cos(turn), 0.0, sin(turn)) * 0.5
		var low := Vector3.UP * 1.0
		var high := Vector3.UP * 1.9
		for corner: Vector3 in [low - out, low + out, high + out, low - out, high + out, high - out]:
			tool.set_color(Color(0.55, 0.55, 0.55))
			tool.add_vertex(corner)
	return _commit(tool)
