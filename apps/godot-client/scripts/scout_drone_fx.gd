class_name ScoutDroneFx
extends Node3D
## The scout drone's moving effects, ported from client-map-3d-scout-drone-trails.ts,
## the rotor wash in -ground-fx.ts and -running-lights.ts: short glowing
## trails behind the two front nav lights (a ring buffer of recent positions,
## one MultiMesh of camera-facing quads that shrink and fade with age), faint
## expanding ripples on the ground under each prop while the drone is low, and
## the running-lights level that fades out past the border. Buffers are made
## once; nothing scans tiles per frame.

const SAMPLES := 22
const SAMPLE_EVERY_MS := 45.0
const HEAD_SIZE := 0.06
const WASH_PER_ROTOR := 2
const WASH_MAX := 8
const WASH_TINT := Color("c9d2c4")
const GROUND_RISE := 0.04
const LIGHTS_FADE_MS := 500.0
const HOME_RECHECK_MS := 1000.0

var _trails := MultiMeshInstance3D.new()
var _wash := MultiMeshInstance3D.new()
var _history := [PackedVector3Array(), PackedVector3Array()]
var _colors: Array[Color] = [ScoutDroneModel.NAV_RED, ScoutDroneModel.NAV_GREEN]
var _head := 0
var _filled := 0
var _last_sample := -INF
var _wash_count := 0
var _wash_strength := 0.0
var _wash_now := 0.0
## Running lights: level 1 = lit (home), 0 = dark.
var level := 1.0
var _home := true
var _tile := -1
var _checked_at := 0.0
var _last_ms := 0.0
var _primed := false


func _init() -> void:
	for side in 2:
		_history[side].resize(SAMPLES)
	var quad := QuadMesh.new()
	var trail_mat := ScoutDroneLook.halo(Color.WHITE, ScoutDroneLook.texture("glow"))
	trail_mat.vertex_color_use_as_albedo = true
	_trails.multimesh = _multimesh(quad, SAMPLES * 2)
	_trails.material_override = trail_mat
	var ring := ArrayMesh.new()
	var wash_mat := ScoutDroneLook.unshaded(Color.WHITE, null, true)
	wash_mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	wash_mat.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	wash_mat.vertex_color_use_as_albedo = true
	ScoutDroneShapes.surface(ring, ScoutDroneShapes.ring(0.4, 0.5, 32), wash_mat)
	_wash.multimesh = _multimesh(ring, WASH_MAX)
	for node: MultiMeshInstance3D in [_trails, _wash]:
		node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(node)


static func _multimesh(mesh: Mesh, count: int) -> MultiMesh:
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_colors = true
	multimesh.mesh = mesh
	multimesh.instance_count = count
	multimesh.visible_instance_count = 0
	return multimesh


func reset() -> void:
	_filled = 0
	_trails.multimesh.visible_instance_count = 0
	_wash.multimesh.visible_instance_count = 0
	_primed = false


## updateScoutRunningLights: `home` is asked only when the drone enters a new
## tile or every HOME_RECHECK_MS while it stays on one.
func update_level(tile: int, now_ms: float, home: Callable) -> float:
	if not _primed or tile != _tile or now_ms - _checked_at >= HOME_RECHECK_MS:
		_home = bool(home.call(tile))
		_tile = tile
		_checked_at = now_ms
	var target := 1.0 if _home else 0.0
	if not _primed:
		level = target
		_primed = true
	else:
		var step := maxf(0.0, now_ms - _last_ms) / LIGHTS_FADE_MS
		level = minf(target, level + step) if target > level else maxf(target, level - step)
	_last_ms = now_ms
	return level


## Records the nav lights' positions (at a fixed rate) and redraws the trails.
func trails(now_ms: float, left: Vector3, right: Vector3, strength: float, show: bool) -> void:
	_trails.visible = show
	if not show:
		return
	if now_ms - _last_sample >= SAMPLE_EVERY_MS:
		_last_sample = now_ms
		_head = (_head + 1) % SAMPLES
		_history[0][_head] = left
		_history[1][_head] = right
		_filled = mini(SAMPLES, _filled + 1)
	var multimesh := _trails.multimesh
	var count := 0
	for side in 2:
		for age in _filled:
			var slot := (_head - age + SAMPLES) % SAMPLES
			var fade := 1.0 - float(age) / SAMPLES
			var size := HEAD_SIZE * (0.35 + 0.65 * fade)
			multimesh.set_instance_transform(count, Transform3D(Basis.from_scale(Vector3.ONE * size), _history[side][slot]))
			var c := _colors[side] * (fade * fade * fade * 0.7 * strength)
			multimesh.set_instance_color(count, Color(c.r, c.g, c.b, 1.0))
			count += 1
	multimesh.visible_instance_count = count


## Starts this frame's rotor wash at `strength` (0 hides it).
func begin_wash(strength: float, now_ms: float) -> void:
	_wash_strength = strength
	_wash_now = now_ms
	_wash_count = 0


func wash_point(x: float, ground_y: float, z: float) -> void:
	for i in WASH_PER_ROTOR:
		if _wash_count >= WASH_MAX:
			return
		var phase := fmod(_wash_now * 0.0011 + float(i) / WASH_PER_ROTOR + _wash_count * 0.13, 1.0)
		var size := 0.35 + 0.75 * phase
		_wash.multimesh.set_instance_transform(_wash_count, Transform3D(Basis.from_scale(Vector3(size, 1, size)), Vector3(x, ground_y + GROUND_RISE + 0.002, z)))
		var c := WASH_TINT * (0.22 * _wash_strength * (1.0 - phase) * (1.0 - phase))
		_wash.multimesh.set_instance_color(_wash_count, Color(c.r, c.g, c.b, 1.0))
		_wash_count += 1


func end_wash() -> void:
	_wash.multimesh.visible_instance_count = _wash_count if _wash_strength > 0.01 else 0
