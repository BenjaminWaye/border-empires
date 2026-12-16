class_name Grass
extends Node3D
## Wind-blown grass around the camera at close zoom. Blades are instanced in
## sparse tufts, in small cells that are created as the camera approaches and freed behind it,
## so the cost is bounded by the view, not by the size of the world.

const CELL_TILES := 4
const RADIUS_CELLS := 2
const CLUMPS_PER_TILE := 30
const MAX_CAMERA_DISTANCE := 22.0
const CELLS_BUILT_PER_FRAME := 2
const GRASSY_BIOMES := [0, 4, 5, 6, 8, 9]

var world: WorldData
var _material: ShaderMaterial
var _mesh: ArrayMesh
var _cells := {}


func setup(world_data: WorldData, color_texture: Texture2D, detail_texture: Texture2D) -> void:
	world = world_data
	_material = ShaderMaterial.new()
	_material.shader = load("res://shaders/grass.gdshader")
	_material.set_shader_parameter("color_tex", color_texture)
	_material.set_shader_parameter("detail_tex", detail_texture)
	_material.set_shader_parameter("world_size", Vector2(world.width, world.height))
	_mesh = _clump_mesh()


## One clump: a fan of tapered blades. Vertex colour red is the height along
## the blade (0 at the root), which drives the sway and the tip highlight.
func _clump_mesh() -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for blade in 4:
		var angle := blade * 2.399
		var lean := Vector3(cos(angle), 0, sin(angle))
		var side := Vector3(-lean.z, 0, lean.x) * 0.02
		var root := lean * (0.012 + 0.006 * (blade % 3))
		var height := 0.075 + 0.02 * (blade % 4)
		var mid := root + lean * 0.012 + Vector3(0, height * 0.55, 0)
		var tip := root + lean * 0.04 + Vector3(0, height, 0)
		var points := [[root - side, 0.0], [root + side, 0.0], [mid + side * 0.6, 0.55], [root - side, 0.0], [mid + side * 0.6, 0.55], [mid - side * 0.6, 0.55], [mid - side * 0.6, 0.55], [mid + side * 0.6, 0.55], [tip, 1.0]]
		for point: Array in points:
			st.set_color(Color(point[1], 0, 0))
			st.set_normal(Vector3.UP)
			st.add_vertex(point[0])
	var mesh := st.commit()
	mesh.surface_set_material(0, _material)
	return mesh


func update(focus: Vector3, camera_distance: float) -> void:
	visible = camera_distance < MAX_CAMERA_DISTANCE
	if not visible:
		return
	_material.set_shader_parameter("fade", smoothstep(MAX_CAMERA_DISTANCE, MAX_CAMERA_DISTANCE * 0.7, camera_distance))
	var centre := Vector2i(floori(focus.x / CELL_TILES), floori(focus.z / CELL_TILES))
	for cell: Vector2i in _cells.keys():
		if maxi(absi(cell.x - centre.x), absi(cell.y - centre.y)) > RADIUS_CELLS + 1:
			if _cells[cell] != null:
				_cells[cell].queue_free()
			_cells.erase(cell)
	var built := 0
	for ring in RADIUS_CELLS + 1:
		for dy in range(-ring, ring + 1):
			for dx in range(-ring, ring + 1):
				var cell := centre + Vector2i(dx, dy)
				if maxi(absi(dx), absi(dy)) != ring or _cells.has(cell):
					continue
				_cells[cell] = _build_cell(cell)
				built += 1
				if built >= CELLS_BUILT_PER_FRAME:
					return


## Builds every cell in range at once (used before a screenshot).
func fill(focus: Vector3, camera_distance: float) -> void:
	for pass_index in (RADIUS_CELLS * 2 + 1) * (RADIUS_CELLS * 2 + 1):
		update(focus, camera_distance)


func _is_grassy(x: int, y: int) -> bool:
	if not world.in_bounds(x, y):
		return false
	var index := world.index_of(x, y)
	return world.is_land(index) and world.biome[index] in GRASSY_BIOMES and world.resource[index] == 0 and not world.town_set.has(index) and not world.dock_set.has(index)


func _build_cell(cell: Vector2i) -> MultiMeshInstance3D:
	var transforms: Array[Transform3D] = []
	var rng := RandomNumberGenerator.new()
	for ty in CELL_TILES:
		for tx in CELL_TILES:
			var x := cell.x * CELL_TILES + tx
			var y := cell.y * CELL_TILES + ty
			if not _is_grassy(x, y):
				continue
			rng.seed = x * 73856093 ^ y * 19349663
			for clump in CLUMPS_PER_TILE:
				var px := x + rng.randf()
				var pz := y + rng.randf()
				var ground := world.height_at(px, pz)
				if ground < 0.09 or (world.diorama_relief and (world.coast_share(px, pz).x < 0.93 or world.coast_share(px, pz).y < 0.9)):
					continue
				# Sized against the town models: blades reach about a fifth of a house.
				var size := 0.36 + rng.randf() * 0.26
				var basis := Basis(Vector3.UP, rng.randf() * TAU).scaled(Vector3(size, size * (0.6 + rng.randf() * 0.5), size))
				transforms.append(Transform3D(basis, Vector3(px, ground, pz)))
	if transforms.is_empty():
		return null
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.mesh = _mesh
	multimesh.instance_count = transforms.size()
	for i in transforms.size():
		multimesh.set_instance_transform(i, transforms[i])
	var instance := MultiMeshInstance3D.new()
	instance.multimesh = multimesh
	instance.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(instance)
	return instance
