class_name Rocks
extends Node3D
## Diorama look: CC0 scanned rock models (Poly Haven, in rocks/) dress the
## mountains. The terrain gives each range its mass; these give it crags,
## cliff faces and loose boulders. Purely visual, placed from tile data.

const CRAGS := ["rock_face_01", "rock_face_02", "mountainside"]
const BOULDERS := ["rock_07", "rock_09"]
const VISIBLE_DISTANCE := 230.0
## Warm painted stone over the grey scans.
const TINT := Color(1.18, 1.0, 0.76)

var world: WorldData
var fog: FogOfWar
## False leaves the ranges to the terrain alone (boulders stay).
var crags := false
var _meshes := {}
var _pending := {}


func setup(world_data: WorldData, fog_of_war: FogOfWar) -> void:
	world = world_data
	fog = fog_of_war
	for model: String in CRAGS + BOULDERS:
		_meshes[model] = _unit_mesh(model)
	for index in world.width * world.height:
		if fog != null and not fog.is_explored(index):
			continue
		var x := index % world.width
		var y := index / world.width
		if world.terrain[index] == WorldData.TERRAIN_MOUNTAIN:
			if crags:
				_place_crags(x, y)
		elif world.is_land(index) and _clear_of_storm(x, y):
			_place_boulders(x, y)
	for model: String in _pending:
		_flush(model)


func _clear_of_storm(x: int, y: int) -> bool:
	if fog == null:
		return true
	for offset in Territory.NEIGHBORS:
		if world.in_bounds(x + offset.x * 2, y + offset.y * 2) and not fog.is_explored(world.index_of(x + offset.x * 2, y + offset.y * 2)):
			return false
	return true


func _mountain(x: int, y: int) -> bool:
	return world.in_bounds(x, y) and world.terrain[world.index_of(x, y)] == WorldData.TERRAIN_MOUNTAIN


func _place_crags(x: int, y: int) -> void:
	var ring := 0
	for offset in Territory.NEIGHBORS:
		if _mountain(x + offset.x, y + offset.y):
			ring += 1
	var pick := WorldData.hash01(x, y, 61)
	var model: String = CRAGS[2] if ring >= 6 and pick < 0.34 else CRAGS[int(pick * 2.0) % 2]
	# Several outcrops per tile, sunk into the massif so no base seam shows.
	for i in 2:
		var px := x + 0.3 + WorldData.hash01(x, y, 62 + i * 7) * 0.4
		var pz := y + 0.3 + WorldData.hash01(x, y, 63 + i * 7) * 0.4
		var ground := world.height_at(px, pz)
		var width := (1.25 if i == 0 else 0.85) + WorldData.hash01(x, y, 64 + i * 7) * 0.35 + ring * 0.04
		var tall := 0.95 + WorldData.hash01(x, y, 65 + i * 7) * 0.4
		_add(CRAGS[(i + int(pick * 2.0)) % 2], Vector3(px, ground - width * 0.36, pz), WorldData.hash01(x, y, 66 + i * 7) * TAU, Vector3(width, width * tall, width))


func _place_boulders(x: int, y: int) -> void:
	var near := 0
	for offset in Territory.NEIGHBORS:
		if _mountain(x + offset.x, y + offset.y):
			near += 1
	var index := world.index_of(x, y)
	if world.town_set.has(index) or world.dock_set.has(index):
		return
	var count := 0
	if near > 0:
		count = 1 + int(WorldData.hash01(x, y, 71) * 2.0)
	elif not world.is_forest(index) and WorldData.hash01(x, y, 72) < 0.04:
		count = 1
	# Rubble spilled at the foot of a range.
	if near > 0:
		for i in 44:
			var rx := x + WorldData.hash01(x * 7 + i, y * 3 - i, 2110 + i * 37)
			var rz := y + WorldData.hash01(x * 5 - i, y * 11 + i, 5111 + i * 53)
			var rs := 0.018 + pow(WorldData.hash01(x, y, 130 + i), 4.0) * 0.11
			# Loose stones lie at the foot, never up on the flank.
			if world.height_at(rx, rz) > 0.6:
				continue
			_add(BOULDERS[i % 2], Vector3(rx, world.height_at(rx, rz) - rs * 0.2, rz), WorldData.hash01(x, y, 140 + i) * TAU, Vector3(rs, rs * 0.75, rs) * 2.2)
	for i in count:
		var px := x + WorldData.hash01(x, y, 73 + i * 3)
		var pz := y + WorldData.hash01(x, y, 74 + i * 3)
		var size := 0.14 + pow(WorldData.hash01(x, y, 75 + i * 3), 2.0) * (0.2 if near > 0 else 0.2)
		var model: String = BOULDERS[i % 2]
		if world.height_at(px, pz) > 0.45:
			continue
		_add(model, Vector3(px, world.height_at(px, pz) - size * 0.2, pz), WorldData.hash01(x, y, 90 + i) * TAU, Vector3(size, size * 1.3, size) * 2.2)


func _add(model: String, at: Vector3, yaw: float, scale: Vector3) -> void:
	if not _pending.has(model):
		_pending[model] = []
	_pending[model].append(Transform3D(Basis(Vector3.UP, yaw).scaled(scale), at))


## The model's mesh re-centred on its footprint, base at y = 0, one unit wide.
func _unit_mesh(model: String) -> Array:
	var scene: Node = (load("res://rocks/%s/%s_1k.gltf" % [model, model]) as PackedScene).instantiate()
	var found: Array = []
	_find(scene, Transform3D.IDENTITY, found)
	var mesh: Mesh = found[0][0]
	var box: AABB = (found[0][1] as Transform3D) * mesh.get_aabb()
	var unit := 1.0 / maxf(box.size.x, box.size.z)
	var fit := Transform3D(Basis.IDENTITY.scaled(Vector3(unit, unit, unit)), Vector3.ZERO) * Transform3D(Basis.IDENTITY, -Vector3(box.get_center().x, box.position.y, box.get_center().z)) * (found[0][1] as Transform3D)
	var scan := mesh.surface_get_material(0) as BaseMaterial3D
	var material := ShaderMaterial.new()
	material.shader = load("res://shaders/rock_model.gdshader")
	material.set_shader_parameter("albedo_tex", scan.albedo_texture)
	material.set_shader_parameter("normal_tex", scan.normal_texture)
	scene.free()
	return [mesh, fit, material]


func _find(node: Node, parent: Transform3D, found: Array) -> void:
	var transform := parent
	if node is Node3D:
		transform = parent * (node as Node3D).transform
	if node is MeshInstance3D and (node as MeshInstance3D).mesh != null and found.is_empty():
		found.append([(node as MeshInstance3D).mesh, transform])
	for child in node.get_children():
		_find(child, transform, found)


func _flush(model: String) -> void:
	var transforms: Array = _pending[model]
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.mesh = _meshes[model][0]
	multimesh.instance_count = transforms.size()
	for i in transforms.size():
		multimesh.set_instance_transform(i, (transforms[i] as Transform3D) * (_meshes[model][1] as Transform3D))
	var instance := MultiMeshInstance3D.new()
	instance.multimesh = multimesh
	instance.material_override = _meshes[model][2]
	instance.visibility_range_end = VISIBLE_DISTANCE
	add_child(instance)
	print("rocks: %d x %s" % [transforms.size(), model])
