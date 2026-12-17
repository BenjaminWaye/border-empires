class_name WeakOverlay
extends Node3D
## "Show weak tiles" on the map (web: client-map-3d-defensibility-overlay.ts
## via client-map-3d-tile-intel.ts; 2D parity client-map-2d-tile-intel.ts).
## While on, each of your land tiles with 2 open sides gets a translucent
## orange square and a small floating pip, 3+ open sides and every hole a red
## one. The tiles come from HudPanelIntegrityShape, the same rule the
## Integrity panel lists. Cost: rebuilt when switched on and at most every
## 0.5 s while tiles change; nothing runs per frame otherwise.

const PLANE_SIZE := 0.94
const PLANE_RISE := 0.014
const PIP_SIZE := Vector3(0.18, 0.04, 0.18)
const PIP_RISE := 0.32

var session: LiveSession
var world: WorldData
var on := false
var _meshes := {}
var _dirty := false
var _built_at := -10.0


func setup(live: LiveSession, world_data: WorldData) -> void:
	session = live
	world = world_data
	name = "WeakOverlay"
	var plane := PlaneMesh.new()
	plane.size = Vector2(PLANE_SIZE, PLANE_SIZE)
	var pip := BoxMesh.new()
	pip.size = PIP_SIZE
	_meshes["warning_plane"] = _layer(plane, Color("#ffad5c"), 0.45)
	_meshes["critical_plane"] = _layer(plane, Color("#ff5454"), 0.55)
	_meshes["warning_pip"] = _layer(pip, Color("#ffc45c"), 0.95)
	_meshes["critical_pip"] = _layer(pip, Color("#ff5454"), 0.98)
	visible = false
	session.tiles_changed.connect(func(_indices: PackedInt32Array) -> void: _dirty = on)


func _layer(mesh: Mesh, color: Color, alpha: float) -> MultiMeshInstance3D:
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	material.albedo_color = Color(color, alpha)
	material.render_priority = 1
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.mesh = mesh
	var instance := MultiMeshInstance3D.new()
	instance.multimesh = multimesh
	instance.material_override = material
	instance.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(instance)
	return instance


func set_on(value: bool) -> void:
	on = value
	visible = on
	if on:
		_rebuild()


func _process(_delta: float) -> void:
	var now := Time.get_ticks_msec() / 1000.0
	if _dirty and now - _built_at >= 0.5:
		_rebuild()


func _rebuild() -> void:
	_dirty = false
	_built_at = Time.get_ticks_msec() / 1000.0
	var shape := HudPanelIntegrityShape.new(session)
	var tiles := shape.own_tiles()
	var spots := {"warning": [], "critical": []}
	for entry: Dictionary in shape.weak_entries(tiles):
		spots["critical" if entry["critical"] else "warning"].append(Vector2i(entry["x"], entry["y"]))
	# A hole (land in sight that is not yours) shows as critical, as in the web.
	for hole: Vector2i in shape.holes(tiles):
		if not bool(session.tile(shape.index_at(hole.x, hole.y)).get("fogged", true)):
			spots["critical"].append(hole)
	for severity: String in spots:
		var at: Array = spots[severity]
		var planes: MultiMesh = (_meshes[severity + "_plane"] as MultiMeshInstance3D).multimesh
		var pips: MultiMesh = (_meshes[severity + "_pip"] as MultiMeshInstance3D).multimesh
		planes.instance_count = at.size()
		pips.instance_count = at.size()
		for i in at.size():
			var tile: Vector2i = at[i]
			var x := tile.x + 0.5
			var z := tile.y + 0.5
			var ground := maxf(world.height_at(x, z), 0.0)
			planes.set_instance_transform(i, Transform3D(Basis(), Vector3(x, ground + PLANE_RISE, z)))
			pips.set_instance_transform(i, Transform3D(Basis(), Vector3(x, ground + PIP_RISE, z)))
