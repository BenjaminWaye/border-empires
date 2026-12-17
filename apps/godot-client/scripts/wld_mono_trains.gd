class_name WldMonoTrains
extends Node3D
## Maglev freight haulers (client-map-3d-monorail-trains.ts): both ways along
## every line, one per beam: a drive unit pulling four cargo modules (containers,
## tanks or energy canisters, one kind per line) in the owner's livery. A
## train's place is a pure function of the clock and the line. Simplified from
## the web: boxes and capsules, no levitation glow, halos or thrust. Only cars
## near the camera on drawn track are placed; capped for phones.

const LOCO_LEN := 0.17
const MODULE_LEN := 0.135
const MODULES := 4
const COUPLING := 0.014
const CAR_W := 0.058
const CAR_H := 0.05
const HOVER := 0.012
const HEADWAY := 3.6
const BASE_SPEED := 0.4
const RIDE := WldMonoGuideway.BEAM_H * 0.5 + HOVER + CAR_H * 0.5
const FADE := 0.16
const MAX_CARS := 240
const NEAR := 60.0
const TONES: Array[Color] = [Color("#d98a2b"), Color("#3d8fa8"), Color("#d3d8dc"), Color("#5b6670"), Color("#b5452f")]
const CARGO := ["containers", "tanks", "cells"]

var _offsets: Array[float] = []
var _consist := 0.0
var _runs: Array = []
var _hull := WldMonoPool.new(BoxMesh.new(), _std(Color("#d6dce1"), 0.5, 0.3), true)
var _frame := WldMonoPool.new(BoxMesh.new(), _std(Color("#181c21"), 0.5, 0.45))
var _module := WldMonoPool.new(BoxMesh.new(), _std(Color.WHITE, 0.35, 0.5), true)
var _tank := WldMonoPool.new(_capsule(), _std(Color("#d4d9de"), 0.7, 0.2))
var _pod := WldMonoPool.new(_capsule(), _std(Color("#8d98a3"), 0.6, 0.3))
var _livery := WldMonoPool.new(BoxMesh.new(), _std(Color.WHITE, 0.2, 0.35), true)
var _lit := WldMonoPool.new(BoxMesh.new(), WldMonoGuideway._glow(Color("#7ff3ff")))
var _marker := WldMonoPool.new(BoxMesh.new(), WldMonoGuideway._glow(Color("#ff3d33")))
var _field := WldMonoPool.new(BoxMesh.new(), _blend(Color("#3fd8ff"), 0.5, true, 26))
var _halo := WldMonoPool.new(_disc(), _blend(Color("#bff8ff"), 0.35, true, 27))
var _thrust := WldMonoPool.new(_disc(), _blend(Color("#ff5a3c"), 0.5, true, 27))
var _under := WldMonoPool.new(_disc(), _blend(Color("#05080b"), 0.18, false, 24))
var _pos := Vector3.ZERO
var _fwd := Vector3.RIGHT
var _cars := 0


static func _std(color: Color, metallic: float, rough: float) -> StandardMaterial3D:
	var m := WldMonoGuideway._mat(color, metallic, rough)
	m.vertex_color_use_as_albedo = true
	return m


## A translucent unshaded glow (additive) or soft shadow (mixed).
static func _blend(color: Color, alpha: float, additive: bool, priority: int) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.albedo_color = Color(color, alpha)
	m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD if additive else BaseMaterial3D.BLEND_MODE_MIX
	m.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	m.render_priority = priority
	return m


## A flat disc of diameter 1 lying on the ground plane.
static func _disc() -> CylinderMesh:
	var mesh := CylinderMesh.new()
	mesh.top_radius = 0.5
	mesh.bottom_radius = 0.5
	mesh.height = 0.001
	mesh.radial_segments = 16
	mesh.rings = 1
	return mesh


## Capsule 2 long and 1 wide along X (the web's, turned from Y).
static func _capsule() -> ArrayMesh:
	var source := CapsuleMesh.new()
	source.radius = 0.5
	source.height = 2.0
	source.radial_segments = 10
	source.rings = 3
	var arrays := source.get_mesh_arrays()
	for key in [Mesh.ARRAY_VERTEX, Mesh.ARRAY_NORMAL]:
		var data: PackedVector3Array = arrays[key]
		for i in data.size():
			data[i] = Vector3(data[i].y, -data[i].x, data[i].z)
		arrays[key] = data
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
	return mesh


func _init() -> void:
	name = "WldMonoTrains"
	_offsets.append(LOCO_LEN * 0.5)
	var end := LOCO_LEN
	for i in MODULES:
		_offsets.append(end + COUPLING + MODULE_LEN * 0.5)
		end += COUPLING + MODULE_LEN
	_consist = end
	for pool in _pools():
		add_child(pool)
	set_process(false)


func _pools() -> Array[WldMonoPool]:
	return [_hull, _frame, _module, _tank, _pod, _livery, _lit, _marker, _field, _halo, _thrust, _under]


static func _hash01(text: String, salt: int) -> float:
	return float(hash(text + str(salt)) % 100000) / 100000.0


## Lines come from WldMonoLines; owner_color(index) is the livery.
func set_lines(lines: Array, owner_color: Callable) -> void:
	_runs.clear()
	for line: Dictionary in lines:
		var id: String = line["id"]
		var shift := int(_hash01(id, 5) * TONES.size())
		var tones: Array[Color] = []
		for i in TONES.size():
			tones.append(TONES[(i + shift) % TONES.size()])
		_runs.append({"line": line, "speed": BASE_SPEED * (0.85 + _hash01(id, 1) * 0.3),
			"phase": [_hash01(id, 2) * HEADWAY, _hash01(id, 3) * HEADWAY],
			"livery": owner_color.call(line["owner"]), "cargo": CARGO[int(_hash01(id, 4) * CARGO.size())], "tones": tones})
	set_process(not _runs.is_empty())


## Slower near both stops, faster mid-line; monotonic so cars never reorder.
static func _ease(x: float) -> float:
	return x - (sin(TAU * x) / TAU) * 0.6


## Place and heading at arc length s; false where that stretch is not drawn.
func _sample(line: Dictionary, s: float) -> bool:
	var cum: PackedFloat32Array = line["cum"]
	var vis: PackedByteArray = line["vis"]
	var pts: PackedVector3Array = line["pts"]
	var lo := 0
	var hi := cum.size() - 1
	while hi - lo > 1:
		var mid := (lo + hi) >> 1
		if cum[mid] <= s:
			lo = mid
		else:
			hi = mid
	if vis[lo] == 0 or vis[hi] == 0:
		return false
	var seg := cum[hi] - cum[lo]
	_pos = pts[lo].lerp(pts[hi], (s - cum[lo]) / seg if seg > 0.0 else 0.0)
	_fwd = (pts[hi] - pts[lo]).normalized()
	return true


func _at(dx: float, dy: float) -> Vector3:
	return _pos + _fwd * dx + Vector3(0, dy, 0)


func _process(_delta: float) -> void:
	var camera := get_viewport().get_camera_3d()
	if camera == null:
		return
	var focus: Vector3 = WorldWrap.current.rig.focus if WorldWrap.current != null else camera.global_position
	for pool in _pools():
		pool.begin()
	_cars = 0
	var t := Time.get_ticks_msec() * 0.001
	for run: Dictionary in _runs:
		var line: Dictionary = run["line"]
		var length: float = line["length"]
		if length < 0.3 or _cars >= MAX_CARS:
			continue
		var pts: PackedVector3Array = line["pts"]
		var mid := WorldWrap.near(pts[pts.size() / 2])
		if Vector2(mid.x - focus.x, mid.z - focus.z).length() > NEAR + length * 0.5:
			continue
		var travel := length + _consist
		for dir in [1, -1]:
			var head0 := fposmod(t * float(run["speed"]) + float(run["phase"][0 if dir > 0 else 1]), HEADWAY)
			var head := head0
			while head < travel:
				var eased := travel * _ease(head / travel)
				for k in _offsets.size():
					var s := eased - _offsets[k]
					if s < 0.0 or s > length or _cars >= MAX_CARS:
						continue
					var along := s if dir > 0 else length - s
					if along < float(line["from"]) or along > float(line["to"]):
						continue
					var edge := minf(s, length - s)
					if _car(run, along, dir, k, maxf(0.05, edge / FADE) if edge < FADE else 1.0):
						_cars += 1
				head += HEADWAY
	for pool in _pools():
		pool.flush()


func _car(run: Dictionary, along: float, dir: int, index: int, scale: float) -> bool:
	if not _sample(run["line"], along):
		return false
	if dir < 0:
		_fwd = -_fwd
	var side := Vector3(-_fwd.z, 0, _fwd.x).normalized()
	_pos += side * (WldMonoGuideway.TRACK_GAP * 0.5)
	_pos = WorldWrap.near(_pos)
	var length := (LOCO_LEN if index == 0 else MODULE_LEN) * scale
	# The levitation field in the gap under the car, and its soft shadow on the ground.
	_field.place(_pos + Vector3(0, WldMonoGuideway.BEAM_H * 0.5 + HOVER * 0.45, 0), _fwd, Vector3.UP, length * 0.9, HOVER * 0.7, CAR_W * scale * 0.7)
	_under.place(_pos + side * 0.012 + Vector3(0, 0.008 - WldMonoGuideway.RAIL_HEIGHT, 0), _fwd, Vector3.UP, length * 1.3, 1.0, CAR_W * scale * 1.25)
	_pos.y += RIDE
	var h := CAR_H * scale
	var w := CAR_W * scale
	var up := Vector3.UP
	if index == 0:
		var l := LOCO_LEN * scale
		_hull.place(_pos, _fwd, up, l, h, w, Color.WHITE)
		_livery.place(_at(-l * 0.12, -h * 0.18), _fwd, up, l * 0.6, h * 0.16, w * 1.03, run["livery"])
		_lit.place(_at(l * 0.36, h * 0.02), _fwd, up, l * 0.05, h * 0.1, w * 0.62)
		_lit.place(_at(-l * 0.2, h * 0.5 + 0.001), _fwd, up, l * 0.45, 0.003, w * 0.12)
		for k in [-0.28, 0.28]:  # soft halos round the twin headlamps
			_halo.place(_pos + _fwd * (l * 0.5) + side * (w * k) + Vector3(0, -h * 0.18, 0), _fwd, up, 0.05 * scale, 1.0, 0.05 * scale)
		return true
	var l := MODULE_LEN * scale
	_frame.place(_at(0, -h * 0.4), _fwd, up, l, h * 0.2, w)
	match run["cargo"]:
		"containers":
			_module.place(_at(0, h * 0.1), _fwd, up, l * 0.94, h * 0.8, w * 0.96, run["tones"][(index - 1) % run["tones"].size()])
		"tanks":
			_tank.place(_at(0, h * 0.12), _fwd, up, l * 0.47, h * 0.72, w * 0.8)
		_:
			_pod.place(_at(0, h * 0.1), _fwd, up, l * 0.47, h * 0.62, w * 0.66)
			for k in [-0.24, 0.0, 0.24]:
				_lit.place(_at(l * k, h * 0.1), _fwd, up, l * 0.03, h * 0.66, w * 0.7)
	if index == MODULES:
		_marker.place(_at(-l * 0.5 - 0.002, 0), _fwd, up, 0.006, h * 0.18, w * 0.7)
		_thrust.place(_at(-l * 0.5 - 0.02, -h * 0.05), _fwd, up, 0.05 * scale, 1.0, w * 0.9)
	return true
