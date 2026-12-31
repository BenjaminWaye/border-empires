class_name FxSurveyPings
extends FxEffect
## The minute-long survey-sweep pings over found resources and towns, the web's
## client-map-3d-survey-sweep-ping-overlay: a spinning cyan crystal (resource)
## or a gold block (town) hovering half a tile up, pulsing, over a flat ring on
## the ground, drawn over the clouds of unexplored land. Four MultiMeshes (up to
## MAX_PINGS each); lives only while a ping is showing. Pings arrive in
## SURVEY_SWEEP_RESULT.pings ({x, y, kind: "resource" | "town"}).

const MAX_PINGS := 256
const HOVER_BASE_Y := 0.46
## SURVEY_SWEEP_PING_MS and its fades (client-survey-sweep-pings.ts).
const LIFE_MS := 60000.0
const FADE_IN_MS := 400.0
const FADE_OUT_MS := 4000.0

## [x, y, kind, created_ms, expires_ms, surface_y]
var pings: Array = []
var _meshes := {}


func add(x: int, y: int, kind: String, surface_y: float, now_ms: float) -> void:
	pings.append([x, y, kind, now_ms, now_ms + LIFE_MS, surface_y])
	duration_ms = maxf(duration_ms, now_ms + LIFE_MS - started_ms)


func begin() -> void:
	var specs := {
		"resource": [FxKitMeshes.octahedron(0.3), "#8ff1ff", 0.92],
		"town": [FxKitMeshes.box(0.5, 0.4, 0.5), "#f2c86a", 0.92],
		"resource_ring": [FxKitMeshes.ring(0.42, 0.52, 32), "#5edff4", 0.7],
		"town_ring": [FxKitMeshes.ring(0.42, 0.52, 32), "#f2c86a", 0.7],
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
		var c := Color(spec[1])
		var mat := StandardMaterial3D.new()
		mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		mat.cull_mode = BaseMaterial3D.CULL_DISABLED
		mat.no_depth_test = true
		mat.render_priority = 28
		mat.albedo_color = Color(c.r, c.g, c.b, spec[2])
		node.material_override = mat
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
		var fade := strength(now, ping[3], ping[4])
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


## surveySweepPingStrength: full strength but for a quick start and the last seconds.
static func strength(now: float, created: float, expires: float) -> float:
	return clampf(minf((now - created) / FADE_IN_MS, (expires - now) / FADE_OUT_MS), 0.0, 1.0)


## surveySweepLabel: what the sweep found, or that there was nothing.
static func label(list: Array) -> String:
	var counts := {"town": 0, "resource": 0}
	var unidentified := 0
	for ping: Variant in list:
		if ping is Dictionary and counts.has(String(ping.get("kind", ""))):
			counts[String(ping["kind"])] += 1
			unidentified += 1 if bool(ping.get("unidentified", false)) else 0
	var parts := PackedStringArray()
	for kind: String in counts:
		if counts[kind] > 0:
			parts.append("%d %s%s" % [counts[kind], kind, "" if counts[kind] == 1 else "s"])
	if unidentified > 0:
		parts[-1] += " (%d unidentified)" % unidentified
	return "Nothing new found" if parts.is_empty() else " · ".join(parts)


func finish() -> void:
	for node: Node in _meshes.values():
		node.queue_free()
	_meshes.clear()
