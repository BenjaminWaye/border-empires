class_name FxSurveyPings
extends FxEffect
## The 12 s survey-sweep pings over found resources and towns, the web's
## client-map-3d-survey-sweep-ping-overlay: a spinning cyan crystal (resource)
## or a gold block (town) hovering half a tile up, pulsing and fading in and
## out over its life, over a flat ring on the ground. Four MultiMeshes (up to
## MAX_PINGS each); lives only while a ping is showing. Pings arrive in
## SURVEY_SWEEP_RESULT.pings ({x, y, kind: "resource" | "town"}).

const MAX_PINGS := 256
const HOVER_BASE_Y := 0.46
const LIFE_MS := 12000.0

## [x, y, kind, created_ms, expires_ms, surface_y]
var pings: Array = []
var _meshes := {}


func add(x: int, y: int, kind: String, surface_y: float, now_ms: float) -> void:
	pings.append([x, y, kind, now_ms, now_ms + LIFE_MS, surface_y])
	duration_ms = maxf(duration_ms, now_ms + LIFE_MS - started_ms)


func begin() -> void:
	var specs := {
		"resource": [FxKitMeshes.octahedron(0.11), "#8ff1ff", 0.86],
		"town": [FxKitMeshes.box(0.2, 0.14, 0.06), "#f2c86a", 0.88],
		"resource_ring": [FxKitMeshes.ring(0.18, 0.22, 28), "#5edff4", 0.34],
		"town_ring": [FxKitMeshes.ring(0.18, 0.22, 28), "#f2c86a", 0.32],
	}
	for key: String in specs:
		var spec: Array = specs[key]
		var node := MultiMeshInstance3D.new()
		node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var mm := MultiMesh.new()
		mm.transform_format = MultiMesh.TRANSFORM_3D
		mm.mesh = spec[0]
		mm.instance_count = MAX_PINGS
		mm.visible_instance_count = 0
		node.multimesh = mm
		node.material_override = FxKit.material(FxKit.ADD, FxKit.NONE, false, false)
		var c := Color(spec[1])
		node.set_instance_shader_parameter("fx_color", Color(c.r, c.g, c.b, spec[2]))
		node.custom_aabb = AABB(Vector3(-1e5, -100, -1e5), Vector3(2e5, 200, 2e5))
		root.add_child(node)
		_meshes[key] = node


func update(_age: float, now: float) -> bool:
	# Pings are placed one by one at the copy nearest the camera, so the root stays at the origin.
	root.position = Vector3.ZERO
	var counts := {"resource": 0, "town": 0}
	var kept := []
	for ping: Array in pings:
		if ping[4] <= now:
			continue
		kept.append(ping)
		var kind: String = "resource" if ping[2] == "resource" else "town"
		var i: int = counts[kind]
		if i >= MAX_PINGS:
			continue
		var at := WorldWrap.near(Vector3(ping[0] + 0.5, 0.0, ping[1] + 0.5))
		var surface: float = ping[5]
		var life_t := FxKit.clamp01((now - ping[3]) / maxf(1.0, ping[4] - ping[3]))
		var fade := sin(life_t * PI)
		var pulse := 0.86 + sin(now / 180.0 + at.x * 0.7 + at.z * 0.3) * 0.1
		var hover := surface + HOVER_BASE_Y + sin(now / 420.0 + at.x) * 0.045
		var spin_x := now / 520.0 if kind == "resource" else 0.08
		var basis := Basis.from_euler(Vector3(spin_x, now / 360.0, 0.0), EULER_ORDER_XYZ).scaled(Vector3.ONE * maxf(0.05, fade) * pulse)
		(_meshes[kind] as MultiMeshInstance3D).multimesh.set_instance_transform(i, Transform3D(basis, Vector3(at.x, hover, at.z)))
		var ring_basis := Basis(Vector3.RIGHT, -PI / 2.0).scaled(Vector3.ONE * (0.8 + fade * 0.5))
		(_meshes[kind + "_ring"] as MultiMeshInstance3D).multimesh.set_instance_transform(i, Transform3D(ring_basis, Vector3(at.x, surface + 0.085, at.z)))
		counts[kind] = i + 1
	pings = kept
	for kind: String in counts:
		(_meshes[kind] as MultiMeshInstance3D).multimesh.visible_instance_count = counts[kind]
		(_meshes[kind + "_ring"] as MultiMeshInstance3D).multimesh.visible_instance_count = counts[kind]
	return not pings.is_empty()


func finish() -> void:
	for node: Node in _meshes.values():
		node.queue_free()
	_meshes.clear()
