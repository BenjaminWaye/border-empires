class_name CombatMapQueued
extends Node3D
## Tile outlines for actions under way (client-map-3d.ts syncQueueMarkers with
## client-map-3d-queued-marker-pool.ts / line-marker-pool.ts): a violet
## (#a78bfa at 0.93) outline drawn over the terrain (no depth test) on the
## target of every action in flight. The pool holds 64 outlines, one
## MultiMesh. Queued settlements and builds (#fbbf24 / #7dd3fc) are drawn by
## OrdersMap from the development queue.

const POOL := 64
const ACTION_COLOR := Color("a78bfa")
const ACTION_OPACITY := 0.93
const RISE := 0.03

var layer: CombatMapLayer
var _mesh := MultiMeshInstance3D.new()
var _clock := 0.0


func setup(owner_layer: CombatMapLayer) -> void:
	layer = owner_layer
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.no_depth_test = true
	material.albedo_color = Color(ACTION_COLOR, ACTION_OPACITY)
	material.render_priority = 10
	var points := PackedVector3Array()
	var corners := [Vector2(-0.5, -0.5), Vector2(0.5, -0.5), Vector2(0.5, 0.5), Vector2(-0.5, 0.5)]
	for c in 4:
		var a: Vector2 = corners[c]
		var b: Vector2 = corners[(c + 1) % 4]
		points.append(Vector3(a.x, 0, a.y))
		points.append(Vector3(b.x, 0, b.y))
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = points
	var lines := ArrayMesh.new()
	lines.add_surface_from_arrays(Mesh.PRIMITIVE_LINES, arrays)
	lines.surface_set_material(0, material)
	_mesh.multimesh = MultiMesh.new()
	_mesh.multimesh.transform_format = MultiMesh.TRANSFORM_3D
	_mesh.multimesh.mesh = lines
	_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_mesh)


func _process(delta: float) -> void:
	_clock += delta
	if _clock < 0.2:
		return
	_clock = 0.0
	var targets: Array[int] = []
	var actions: Dictionary = layer.session.actions
	for id: String in actions:
		var target := int(actions[id].get("target", -1))
		if target >= 0 and not targets.has(target) and targets.size() < POOL:
			targets.append(target)
	var multimesh := _mesh.multimesh
	multimesh.instance_count = targets.size()
	for i in targets.size():
		var at := layer.ground(targets[i], RISE)
		# The outline sits on the highest of the tile's corners, so it never dips under a slope.
		for corner: Vector2 in [Vector2(-0.5, -0.5), Vector2(0.5, -0.5), Vector2(0.5, 0.5), Vector2(-0.5, 0.5)]:
			at.y = maxf(at.y, layer.world.height_at(at.x + corner.x, at.z + corner.y) + RISE)
		multimesh.set_instance_transform(i, Transform3D(Basis.IDENTITY, at))
