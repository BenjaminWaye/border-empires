class_name Rocks
extends Node3D
## Diorama look: CC0 scanned rock models (Poly Haven, in rocks/) dress the
## mountains. The terrain gives each range its mass; these give it crags,
## cliff faces and loose boulders. Purely visual, placed from tile data.

const CRAGS := ["rock_face_01", "rock_face_02", "mountainside"]
const BOULDERS := ["rock_07", "rock_09"]
const VISIBLE_DISTANCE := 230.0
const CRAG_GRID := 4
const CRAG_MIN_RISE := 0.13
const CRAG_SIZE := 0.66
## How much of a crag's height is sunk into the massif under it.
const CRAG_SINK := 0.5
const CRAG_TURN := 0.0
## How far a crag leans from upright toward the slope it stands on (0..1).
const CRAG_LEAN := 0.0
## Warm painted stone over the grey scans.
const TINT := Color(1.18, 1.0, 0.76)

var world: WorldData
var fog: FogOfWar
## Live play: nothing is placed at setup; add_tiles places as tiles appear.
var live := false
var _done := {}
## False leaves the ranges to the terrain alone (boulders stay).
var crags := false
## Over the baked massif: sculpted crags set into its faces (see _place_massif_crags).
var massif_crags := false
## How soon the cliff pieces swap to their simplified meshes (1 = engine default; lower = sooner).
var crag_detail := 1.0
var _meshes := {}
var _pending := {}


func setup(world_data: WorldData, fog_of_war: FogOfWar) -> void:
	world = world_data
	fog = fog_of_war
	for model: String in CRAGS + BOULDERS:
		_meshes[model] = _unit_mesh(model)
	if live:
		return
	var all := PackedInt32Array()
	for index in world.width * world.height:
		all.append(index)
	add_tiles(all, 0)


## Places the rocks of tiles not done before. Loose stones wait until the
## ground two tiles round them is clear of storm, so `reach` 2 looks again at
## the neighbours of newly cleared tiles.
func add_tiles(indices: PackedInt32Array, reach := 2) -> void:
	for origin in indices:
		for dy in range(-reach, reach + 1):
			for dx in range(-reach, reach + 1):
				var x := origin % world.width + dx
				var y := origin / world.width + dy
				if not world.in_bounds(x, y):
					continue
				var index := world.index_of(x, y)
				if _done.has(index) or (fog != null and not fog.is_explored(index)):
					continue
				if world.terrain[index] == WorldData.TERRAIN_MOUNTAIN:
					_done[index] = true
					if crags:
						_place_crags(x, y)
					elif massif_crags and not world.rock_meta.is_empty():
						_place_massif_crags(x, y)
				elif not world.is_land(index) or world.hills[index] == 1:
					_done[index] = true
				elif _clear_of_storm(x, y):
					_done[index] = true
					_place_boulders(x, y)
	for model: String in _pending:
		_flush(model)
	_pending.clear()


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


## The baked massif gives a mountain its build; scanned cliff pieces set into
## its steep faces give it broken, layered stone. Each stands on the massif's
## own surface, turned to face down the slope and sunk in so no base shows.
func _place_massif_crags(x: int, y: int) -> void:
	for j in CRAG_GRID:
		for i in CRAG_GRID:
			var salt := 300 + (j * CRAG_GRID + i) * 11
			var px := x + (i + WorldData.hash01(x, y, salt)) / CRAG_GRID
			var pz := y + (j + WorldData.hash01(x, y, salt + 1)) / CRAG_GRID
			var rise := world.rock_rise(px, pz)
			if rise < CRAG_MIN_RISE:
				continue
			var reach := 0.08
			var fall := Vector2(world.rock_rise(px - reach, pz) - world.rock_rise(px + reach, pz), world.rock_rise(px, pz - reach) - world.rock_rise(px, pz + reach))
			# Smaller pieces low on the flank, so the foot is not a wall.
			var size := CRAG_SIZE * (0.75 + 0.6 * WorldData.hash01(x, y, salt + 2)) * (0.55 + 0.45 * smoothstep(0.13, 0.8, rise))
			# Low on the flank the pieces are broad and squat; toward a summit they
			# narrow and stand tall, so high rock ends in spires, not a level top.
			var high := smoothstep(0.7, 1.9, rise)
			size *= 1.0 - 0.12 * high
			var tall := (1.05 + 0.35 * WorldData.hash01(x, y, salt + 3) + (0.25 + 1.3 * pow(WorldData.hash01(x, y, salt + 6), 2.0)) * high) * lerpf(0.8, 1.0, smoothstep(0.13, 0.55, rise))
			# Facing down the slope where there is one; on level rock there is
			# no downhill, and pieces all turned one way stand in rows like
			# fence boards, so there they face every way.
			var sloped := smoothstep(0.05, 0.35, fall.length() / reach)
			var yaw := atan2(fall.x, fall.y) + CRAG_TURN + (WorldData.hash01(x, y, salt + 4) - 0.5) * lerpf(TAU, 0.4, sloped)
			var top := world.height_at(px, pz, false) - WorldData.ROCK_SEAT + rise
			var model: String = CRAGS[int(WorldData.hash01(x, y, salt + 5) * 2.0) % 2]
			# Leaned part of the way onto the slope, so a face of the mountain
			# stays a face and its crest stays a crest.
			var up := Vector3.UP.lerp(Vector3(fall.x, 2.0 * reach, fall.y).normalized(), CRAG_LEAN).normalized()
			var basis := Basis(Quaternion(Vector3.UP, up)) * Basis(Vector3.UP, yaw) * Basis.from_scale(Vector3(size, size * tall, size))
			# Set deep into the flanks so the slope stays a slope; standing proud
			# only toward the summit.
			var sink := size * tall * lerpf(lerpf(0.62, 0.72, smoothstep(0.13, 0.5, rise)), CRAG_SINK, high)
			_add_turned(model, Transform3D(basis, Vector3(px, top, pz) - up * sink))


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


func _add_turned(model: String, placed: Transform3D) -> void:
	if not _pending.has(model):
		_pending[model] = []
	_pending[model].append(placed)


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
	if model in CRAGS:
		# The massif's own stone (shaders/rock_massif.gdshader).
		material.set_shader_parameter("stone_dark", Vector3(0.13, 0.105, 0.082))
		material.set_shader_parameter("stone_light", Vector3(0.45, 0.36, 0.24))
		# Measured from each scan: its 10th and 90th percentile brightness
		# land on the same two tones.
		material.set_shader_parameter("scan_from", -0.048 if model == CRAGS[0] else 0.022)
		material.set_shader_parameter("scan_to", 0.28 if model == CRAGS[0] else 0.26)
		material.set_shader_parameter("relief", 1.0)
		material.set_shader_parameter("moss", 1.0)
		material.set_shader_parameter("sky_light", 0.85)
		material.set_shader_parameter("fill", 0.16)
		if scan.ao_texture != null:
			material.set_shader_parameter("shade_tex", scan.ao_texture)
			material.set_shader_parameter("shade", 1.0)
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
	if model in CRAGS:
		instance.lod_bias = crag_detail
	add_child(instance)
