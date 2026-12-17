class_name ReachBorderMeshes
extends Node3D
## The Aether Survey Line's geometry (web: client-map-3d-aether-survey-line.ts
## and -segments.ts): brass survey pylons and the thin glowing aether line.
## Everything is a MultiMesh written in one buffer when the placement changes:
## pylon body (iron + brass surfaces), spinning ring, glow core, line pieces,
## dormant stubs. Animation (ring spin, core pulse, own-line breathing) runs in
## the shaders, so nothing here loops per frame.

const BRASS := Color("#b08d55")
const IRON := Color("#26282e")
const AETHER_CORE := Color("#bdf3ff")
const DEAD_METAL := Color("#3a3d45")

const PYLON_SCALE := 0.25
const POST_HEIGHT := 0.5 * PYLON_SCALE
const POST_BASE_LIFT := 0.045 * PYLON_SCALE
const RING_HEIGHT := POST_HEIGHT + POST_BASE_LIFT
const LINE_LIFT := RING_HEIGHT
const SINK_DEPTH := RING_HEIGHT
const LINE_RADIUS := 0.026
const LINE_BASE_OPACITY := 0.8
const CORE_BASE_OPACITY := 0.9
const OWN_CORE_RADIUS_SCALE := 0.42
const OWN_CORE_COLOR := Color.WHITE
## client-reach-border-emphasis.ts OWN_STYLE / RIVAL_STYLE.
const OWN_STYLE := {"line": 2.1, "opacity": 1.0, "pylon": 1.35}
const RIVAL_STYLE := {"line": 0.65, "opacity": 0.5, "pylon": 0.8}

var _body := MultiMeshInstance3D.new()
var _ring := MultiMeshInstance3D.new()
var _core := MultiMeshInstance3D.new()
var _line := MultiMeshInstance3D.new()
var _dead := MultiMeshInstance3D.new()


static func style(own: bool) -> Dictionary:
	return OWN_STYLE if own else RIVAL_STYLE


func _ready() -> void:
	name = "ReachBorderMeshes"
	_setup(_body, _body_mesh(), null, false)
	_setup(_ring, _ring_mesh(), _shader_material("res://shaders/reach_border_ring.gdshader"), false)
	_setup(_core, _core_mesh(), _shader_material("res://shaders/reach_border_core.gdshader"), true)
	var line_mesh := CylinderMesh.new()
	line_mesh.top_radius = 1.0
	line_mesh.bottom_radius = 1.0
	line_mesh.height = 1.0
	line_mesh.radial_segments = 5
	line_mesh.rings = 1
	_setup(_line, line_mesh, _shader_material("res://shaders/reach_border_line.gdshader"), true)
	_setup(_dead, _dead_mesh(), null, false)


func _setup(node: MultiMeshInstance3D, mesh: Mesh, material: Material, colored: bool) -> void:
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_colors = colored
	multimesh.use_custom_data = colored or material != null
	multimesh.mesh = mesh
	node.multimesh = multimesh
	node.material_override = material
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.extra_cull_margin = 16384.0  # placement already culls to the camera window
	add_child(node)


func _shader_material(path: String) -> ShaderMaterial:
	var material := ShaderMaterial.new()
	material.shader = load(path)
	material.set_shader_parameter("ring_height", RING_HEIGHT)
	return material


static func _metal(color: Color, metallic: float, roughness: float, flat := false) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.metallic = metallic
	material.roughness = roughness
	if flat:
		material.shading_mode = BaseMaterial3D.SHADING_MODE_PER_VERTEX
	return material


static func _cylinder(top: float, bottom: float, height: float, segments: int) -> CylinderMesh:
	var mesh := CylinderMesh.new()
	mesh.top_radius = top * PYLON_SCALE
	mesh.bottom_radius = bottom * PYLON_SCALE
	mesh.height = height * PYLON_SCALE
	mesh.radial_segments = segments
	mesh.rings = 1
	return mesh


static func _lifted(y: float) -> Transform3D:
	return Transform3D(Basis.IDENTITY, Vector3(0.0, y, 0.0))


## Base plate, foot, post, collar and emitter: iron and brass surfaces.
func _body_mesh() -> ArrayMesh:
	var iron := SurfaceTool.new()
	iron.begin(Mesh.PRIMITIVE_TRIANGLES)
	iron.append_from(_cylinder(0.1, 0.115, 0.03, 14), 0, _lifted(0.015 * PYLON_SCALE))
	iron.append_from(_cylinder(0.075, 0.09, 0.06, 12), 0, _lifted(0.022 * PYLON_SCALE))
	iron.append_from(_cylinder(0.058, 0.058, 0.03, 12), 0, _lifted(POST_BASE_LIFT + POST_HEIGHT * 0.62))
	var mesh := iron.commit()
	mesh.surface_set_material(0, _metal(IRON, 0.6, 0.45))
	var brass := SurfaceTool.new()
	brass.begin(Mesh.PRIMITIVE_TRIANGLES)
	brass.append_from(_cylinder(0.032, 0.05, 0.55, 12), 0, _lifted(POST_HEIGHT / 2.0 + POST_BASE_LIFT))
	brass.append_from(_octahedron(0.075 * PYLON_SCALE), 0, _lifted(RING_HEIGHT))
	brass.commit(mesh)
	mesh.surface_set_material(1, _metal(BRASS, 0.75, 0.28))
	return mesh


func _dead_mesh() -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	tool.append_from(_cylinder(0.1, 0.115, 0.03, 14), 0, _lifted(0.015 * PYLON_SCALE))
	tool.append_from(_cylinder(0.075, 0.09, 0.06, 12), 0, _lifted(0.022 * PYLON_SCALE))
	tool.append_from(_cylinder(0.032, 0.05, 0.32, 12), 0, _lifted(0.16 * PYLON_SCALE))
	var mesh := tool.commit()
	mesh.surface_set_material(0, _metal(DEAD_METAL, 0.3, 0.85, true))
	return mesh


static func _octahedron(radius: float) -> ArrayMesh:
	var tips := [Vector3(radius, 0, 0), Vector3(-radius, 0, 0), Vector3(0, radius, 0), Vector3(0, -radius, 0), Vector3(0, 0, radius), Vector3(0, 0, -radius)]
	var faces := [[0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2], [1, 2, 5], [1, 5, 3], [1, 3, 4], [1, 4, 2]]
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	for face: Array in faces:
		for i in [0, 2, 1]:  # Godot winds clockwise
			var at: Vector3 = tips[face[i]]
			tool.set_normal(at.normalized())
			tool.add_vertex(at)
	return tool.commit()


func _ring_mesh() -> ArrayMesh:
	var torus := TorusMesh.new()
	torus.inner_radius = (0.11 - 0.014) * PYLON_SCALE
	torus.outer_radius = (0.11 + 0.014) * PYLON_SCALE
	torus.rings = 24
	torus.ring_segments = 8
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	tool.append_from(torus, 0, _lifted(RING_HEIGHT))
	return tool.commit()


func _core_mesh() -> ArrayMesh:
	var sphere := SphereMesh.new()
	sphere.radius = 0.045 * PYLON_SCALE
	sphere.height = 0.09 * PYLON_SCALE
	sphere.radial_segments = 12
	sphere.rings = 10
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	tool.append_from(sphere, 0, _lifted(RING_HEIGHT))
	return tool.commit()


## pylons: [position (ground), scale, owner colour, phase, glow alpha, sink].
func set_pylons(pylons: Array) -> void:
	var body := PackedFloat32Array()
	var ring := PackedFloat32Array()
	var core := PackedFloat32Array()
	body.resize(pylons.size() * 12)
	ring.resize(pylons.size() * 16)
	core.resize(pylons.size() * 20)
	for i in pylons.size():
		var p: Array = pylons[i]
		var s: float = p[1]
		var at: Vector3 = p[0] - Vector3(0.0, p[5], 0.0)
		var color: Color = p[2]
		_put_scaled(body, i * 12, at, s)
		_put_scaled(ring, i * 16, at, s)
		ring[i * 16 + 12] = p[3]
		_put_scaled(core, i * 20, at, s)
		var linear := color.srgb_to_linear()
		core[i * 20 + 12] = linear.r; core[i * 20 + 13] = linear.g; core[i * 20 + 14] = linear.b; core[i * 20 + 15] = 1.0
		core[i * 20 + 16] = p[3]; core[i * 20 + 17] = p[4]
	_upload(_body, body, pylons.size())
	_upload(_ring, ring, pylons.size())
	_upload(_core, core, pylons.size())


## Dormant-frontier stubs: positions on the ground.
func set_dead(points: Array) -> void:
	var data := PackedFloat32Array()
	data.resize(points.size() * 12)
	for i in points.size():
		_put_scaled(data, i * 12, points[i], 1.0)
	_upload(_dead, data, points.size())


## pieces: [from, to, radius, colour with alpha, own (pulses)].
func set_lines(pieces: Array) -> void:
	var data := PackedFloat32Array()
	data.resize(pieces.size() * 20)
	for i in pieces.size():
		var piece: Array = pieces[i]
		var from: Vector3 = piece[0]
		var to: Vector3 = piece[1]
		var r: float = piece[2]
		var axis := to - from
		var side := axis.cross(Vector3.UP)
		if side.length_squared() < 1e-8:
			side = Vector3.RIGHT
		side = side.normalized() * r
		var depth := side.cross(axis).normalized() * r
		var mid := (from + to) * 0.5
		var o := i * 20
		data[o] = side.x; data[o + 1] = axis.x; data[o + 2] = depth.x; data[o + 3] = mid.x
		data[o + 4] = side.y; data[o + 5] = axis.y; data[o + 6] = depth.y; data[o + 7] = mid.y
		data[o + 8] = side.z; data[o + 9] = axis.z; data[o + 10] = depth.z; data[o + 11] = mid.z
		var color: Color = piece[3]
		var linear := color.srgb_to_linear()
		data[o + 12] = linear.r; data[o + 13] = linear.g; data[o + 14] = linear.b; data[o + 15] = color.a
		data[o + 16] = 1.0 if piece[4] else 0.0
	_upload(_line, data, pieces.size())


static func _put_scaled(data: PackedFloat32Array, o: int, at: Vector3, s: float) -> void:
	data[o] = s; data[o + 3] = at.x
	data[o + 5] = s; data[o + 7] = at.y
	data[o + 10] = s; data[o + 11] = at.z


func _upload(node: MultiMeshInstance3D, data: PackedFloat32Array, count: int) -> void:
	var multimesh := node.multimesh
	multimesh.instance_count = count
	if count > 0:
		multimesh.buffer = data
	node.visible = count > 0


func counts() -> String:
	return "pylons %d · line pieces %d · dormant %d" % [_body.multimesh.instance_count, _line.multimesh.instance_count, _dead.multimesh.instance_count]


## Draw calls this layer adds right now (each visible MultiMesh surface).
func draw_calls() -> int:
	var calls := 0
	for node: MultiMeshInstance3D in [_body, _ring, _core, _line, _dead]:
		if node.visible:
			calls += node.multimesh.mesh.get_surface_count()
	return calls
