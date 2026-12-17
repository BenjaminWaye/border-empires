class_name BldxPodLayers
extends Node3D
## Row M34: the meshes of the parts deliveries (client-map-3d-construction-pod-assets.ts
## and -pod-writer.ts): the pod and the courier drone that carries it. Every
## part of every delivery is an instance of one of these MultiMeshes, so the
## whole effect costs the same handful of draw calls whether one delivery is
## flying or six. Glows and rings are additive, so an instance's colour doubles
## as its opacity (black is invisible); the ground shadow is subtractive for
## the same reason. begin() / put() / put_at() / end() fill one frame.

const MAX_PODS := 6
const POD_HALF := 0.095
const POD_HEIGHT := 0.14
const POST := 0.022
const PLATE := 0.016
const PANEL_WIDTH := 0.15
const PANEL_HEIGHT := POD_HEIGHT - 2.0 * PLATE
const PANEL_THICKNESS := 0.012
const DUCT_RADIUS := 0.075
const HULL := Vector3(0.15, 0.05, 0.2)
## Instances one delivery can write per mesh.
const PER_POD := {"frame": 12, "panel": 4, "beacon": 1, "drone": 13, "duct": 4, "line": 1, "puff": 4, "glow": 7, "ring": 2, "shadow": 2, "dust": 14}
const COLORED := ["puff", "glow", "ring", "shadow"]

var _nodes := {}
var _counts := {}
var _soft: GradientTexture2D


func _init() -> void:
	_soft = GradientTexture2D.new()
	var gradient := Gradient.new()
	gradient.offsets = PackedFloat32Array([0.0, 0.35, 1.0])
	gradient.colors = PackedColorArray([Color(1, 1, 1, 1), Color(1, 1, 1, 0.55), Color(1, 1, 1, 0)])
	_soft.gradient = gradient
	_soft.fill = GradientTexture2D.FILL_RADIAL
	_soft.fill_from = Vector2(0.5, 0.5)
	_soft.fill_to = Vector2(1.0, 0.5)
	_soft.width = 64
	_soft.height = 64
	var brass := _metal(Color("a8844a"), 0.4, 0.75)
	_make("frame", _box(Vector3.ONE), brass, 0)
	var panel_mesh := _box(Vector3(PANEL_WIDTH, PANEL_HEIGHT, PANEL_THICKNESS))
	var panel_material := _metal(Color("46505c"), 0.5, 0.55)
	panel_material.emission_enabled = true
	panel_material.emission = Color("4fd8ff")
	panel_material.emission_energy_multiplier = 0.4
	_make("panel", panel_mesh, panel_material, 0)
	var beacon := StandardMaterial3D.new()
	beacon.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	beacon.albedo_color = Color("bdf6ff")
	_make("beacon", _box(Vector3(0.026, 0.016, 0.026)), beacon, 0)
	_make("drone", _box(Vector3.ONE), _metal(Color("2a3038"), 0.45, 0.7), 0)
	var duct := CylinderMesh.new()
	duct.top_radius = DUCT_RADIUS
	duct.bottom_radius = DUCT_RADIUS * 0.88
	duct.height = 0.034
	duct.radial_segments = 18
	duct.rings = 1
	duct.cap_top = false
	duct.cap_bottom = false
	var duct_material := _metal(Color("a8844a"), 0.4, 0.75)
	duct_material.cull_mode = BaseMaterial3D.CULL_DISABLED
	_make("duct", duct, duct_material, 0)
	var line := CylinderMesh.new()  # unit length, centred (drawn shifted down so it hangs from its top)
	line.top_radius = 0.0045
	line.bottom_radius = 0.0045
	line.height = 1.0
	line.radial_segments = 5
	line.rings = 1
	line.cap_top = false
	line.cap_bottom = false
	_make("line", line, _metal(Color("1c2026"), 0.8, 0.3), 0)
	_make("dust", _ball(), _dust_material(), 1)
	var disc := PlaneMesh.new()
	disc.size = Vector2.ONE
	_make("shadow", disc, _glow(Color.WHITE, true, BaseMaterial3D.BLEND_MODE_SUB), 2)
	_make("glow", disc, _glow(Color.WHITE, true), 3)
	_make("ring", _ring(), _glow(Color.WHITE, false), 3)
	_make("puff", _ball(), _glow(Color.WHITE, false), 4)
	set_process(false)
	visible = false


static func _box(size: Vector3) -> BoxMesh:
	var mesh := BoxMesh.new()
	mesh.size = size
	return mesh


static func _ball() -> SphereMesh:
	var mesh := SphereMesh.new()
	mesh.radius = 1.0
	mesh.height = 2.0
	mesh.radial_segments = 6
	mesh.rings = 3
	return mesh


static func _ring() -> ArrayMesh:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	var n := 40
	for i in n:
		var a0 := TAU * i / n
		var a1 := TAU * (i + 1) / n
		var quad := [Vector3(cos(a0), 0, sin(a0)) * 0.9, Vector3(cos(a0), 0, sin(a0)), Vector3(cos(a1), 0, sin(a1)), Vector3(cos(a1), 0, sin(a1)) * 0.9]
		for k: int in [0, 1, 2, 0, 2, 3]:
			tool.set_normal(Vector3.UP)
			tool.add_vertex(quad[k])
	return tool.commit()


static func _metal(color: Color, roughness: float, metallic: float) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.roughness = roughness
	material.metallic = metallic
	return material


## Unshaded, tinted by the instance colour; additive unless `blend` says otherwise.
func _glow(color: Color, textured: bool, blend := BaseMaterial3D.BLEND_MODE_ADD) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.albedo_color = color
	material.vertex_color_use_as_albedo = true
	material.blend_mode = blend
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	if textured:
		material.albedo_texture = _soft
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	return material


static func _dust_material() -> StandardMaterial3D:
	var material := _metal(Color("a39886", 0.85), 1.0, 0.0)
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	return material


func _make(key: String, mesh: Mesh, material: Material, _order: int) -> void:
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_colors = key in COLORED
	multimesh.mesh = mesh
	multimesh.instance_count = MAX_PODS * int(PER_POD[key])
	multimesh.visible_instance_count = 0
	var node := MultiMeshInstance3D.new()
	node.multimesh = multimesh
	node.material_override = material
	node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	node.custom_aabb = AABB(Vector3(-4000, -10, -4000), Vector3(8000, 40, 8000))
	add_child(node)
	_nodes[key] = node
	_counts[key] = 0


func begin() -> void:
	for key: String in _counts:
		_counts[key] = 0


## One instance with a full transform; `color` tints it (additive meshes: colour is opacity).
func put(key: String, xf: Transform3D, color := Color.WHITE) -> void:
	var node: MultiMeshInstance3D = _nodes[key]
	var at: int = _counts[key]
	if at >= node.multimesh.instance_count:
		return
	node.multimesh.set_instance_transform(at, xf)
	if node.multimesh.use_colors:
		node.multimesh.set_instance_color(at, color)
	_counts[key] = at + 1


## An unrotated instance at a point, uniformly scaled, tinted `color` at `strength` (0..1).
func put_at(key: String, at: Vector3, size: float, color: Color, strength: float) -> void:
	if strength <= 0.003 or size <= 0.0:
		return
	var s := minf(1.0, strength)
	put(key, Transform3D(Basis.from_scale(Vector3(size, size, size)), at), Color(color.r * s, color.g * s, color.b * s, 1.0))


func end() -> void:
	var any := false
	for key: String in _counts:
		(_nodes[key] as MultiMeshInstance3D).multimesh.visible_instance_count = _counts[key]
		any = any or _counts[key] > 0
	visible = any
