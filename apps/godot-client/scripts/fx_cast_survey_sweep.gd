class_name FxCastSurveySweep
extends FxEffect
## Survey Sweep pulse at the tower's target, the bespoke layer of the web's
## client-map-3d-survey-sweep-fx: a lock ring, two counter-rotating compass
## rings, a reveal disc, crossed sweep beams, two expanding waves, eight tick
## marks and orbiting markers. FxCasts plays FxRecipeSurveySweep on top.

const DURATION_MS := 2600.0
const LOCK_END_MS := 360.0
const SWEEP_END_MS := 1680.0
const RESOLVE_END_MS := 2180.0
const MARKER_COUNT := 10
const FRAME_MS := 1000.0 / 60.0

var _lock: MeshInstance3D
var _compass_a: MeshInstance3D
var _compass_b: MeshInstance3D
var _reveal: MeshInstance3D
var _beam_a: MeshInstance3D
var _beam_b: MeshInstance3D
var _wave_a: MeshInstance3D
var _wave_b: MeshInstance3D
var _ticks: Array[MeshInstance3D] = []
## [mesh, angle, radius, delay]
var _markers: Array = []


func begin() -> void:
	duration_ms = DURATION_MS
	_lock = kit.part(root, FxKitMeshes.torus(0.48, 0.012, 8, 48), "#b8f8ff")
	_lock.rotation.x = PI / 2.0
	var compass := FxKitMeshes.ring(0.22, 0.25, 48)
	_compass_a = _flat(compass, "#88ecff", 0.034)
	_compass_b = _flat(compass, "#f2d26f", 0.04)
	_reveal = _flat(FxKitMeshes.disc(0.54, 48), "#1fb6d8", 0.018)
	var beam := FxKitMeshes.plane(1.25, 0.08)
	_beam_a = _flat(beam, "#cbfbff", 0.052)
	_beam_b = _flat(beam, "#f5d778", 0.058)
	var wave := FxKitMeshes.ring(0.18, 0.22, 54)
	_wave_a = _flat(wave, "#92f1ff", 0.046)
	_wave_b = _flat(wave, "#f4d06d", 0.05)
	var tick_mesh := FxKitMeshes.box(0.035, 0.018, 0.16)
	for i in 8:
		var angle := float(i) / 8.0 * TAU
		var tick := kit.part(root, tick_mesh, "#dffcff" if i % 2 == 0 else "#f5d778", FxKit.ADD, true)
		tick.position = Vector3(cos(angle) * 0.43, 0.07, sin(angle) * 0.43)
		tick.rotation.y = -angle
		_ticks.append(tick)
	var marker_mesh := FxKitMeshes.box(0.055, 0.12, 0.055)
	for i in MARKER_COUNT:
		var marker := kit.part(root, marker_mesh, "#f5d778" if i % 3 == 0 else "#8ff1ff", FxKit.ADD, true)
		_markers.append([marker, float(i) / MARKER_COUNT * TAU + (i % 2) * 0.18, 0.26 + (i % 4) * 0.08, i * 58.0])


func _flat(mesh: Mesh, rgb: String, y: float) -> MeshInstance3D:
	var mi := kit.part(root, mesh, rgb)
	mi.rotation.x = -PI / 2.0
	mi.position.y = y
	return mi


func update(age: float, _now: float) -> bool:
	root.position.y += 0.025
	var lock_t := FxKit.clamp01(age / LOCK_END_MS)
	var sweep_t := FxKit.phase(age, LOCK_END_MS, SWEEP_END_MS)
	var resolve_t := FxKit.phase(age, SWEEP_END_MS, RESOLVE_END_MS)
	var fade_t := FxKit.phase(age, RESOLVE_END_MS, DURATION_MS)
	var sweep_ease := FxKit.ease_out(sweep_t)
	_lock.scale = Vector3.ONE * (1.22 - FxKit.ease_out(lock_t) * 0.22)
	_lock.rotation.z = age / 520.0
	FxKit.fade(_lock, 0.86 * (1.0 - sweep_t * 0.18) if age < SWEEP_END_MS else 0.52 * (1.0 - fade_t))
	_compass_a.rotation.z = age / 460.0
	_compass_b.rotation.z = -age / 640.0
	_compass_a.scale = Vector3.ONE * (0.72 + sweep_ease * 1.55)
	_compass_b.scale = Vector3.ONE * (0.56 + FxKit.ease_out(FxKit.clamp01(sweep_t - 0.15)) * 1.65)
	FxKit.fade(_compass_a, 0.52 * (1.0 - resolve_t * 0.5) if age >= LOCK_END_MS else 0.0)
	FxKit.fade(_compass_b, 0.42 * (1.0 - resolve_t * 0.5) if age >= LOCK_END_MS + 120.0 else 0.0)
	_reveal.scale = Vector3.ONE * (0.35 + sweep_ease * 2.75)
	FxKit.fade(_reveal, 0.18 * (1.0 - fade_t) if age >= LOCK_END_MS else 0.0)
	var spin := age / 310.0
	_beam_a.rotation.z = spin
	_beam_b.rotation.z = spin + PI / 2.0
	_beam_a.scale.x = 0.55 + sweep_ease * 1.65
	_beam_b.scale.x = 0.42 + sweep_ease * 1.3
	FxKit.fade(_beam_a, 0.68 * (1.0 - resolve_t * 0.4) if age >= LOCK_END_MS and age < RESOLVE_END_MS else 0.0)
	FxKit.fade(_beam_b, 0.42 * (1.0 - resolve_t * 0.3) if age >= LOCK_END_MS + 180.0 and age < RESOLVE_END_MS else 0.0)
	_wave_a.scale = Vector3.ONE * (0.55 + sweep_ease * 4.1)
	_wave_b.scale = Vector3.ONE * (0.34 + FxKit.ease_out(FxKit.clamp01(sweep_t - 0.28)) * 4.25)
	FxKit.fade(_wave_a, 0.48 * (1.0 - sweep_t) if age >= LOCK_END_MS else 0.0)
	FxKit.fade(_wave_b, 0.36 * (1.0 - sweep_t) if age >= LOCK_END_MS + 260.0 else 0.0)
	for i in _ticks.size():
		var tick := _ticks[i]
		tick.scale.y = 0.65 + sin(age / 90.0 + i) * 0.22
		FxKit.fade(tick, FxKit.clamp01((age - i * 35.0) / 520.0) * 0.72 * (1.0 - fade_t))
	for marker: Array in _markers:
		var mesh: MeshInstance3D = marker[0]
		var marker_ease := FxKit.ease_out(FxKit.clamp01((age - LOCK_END_MS - marker[3]) / 920.0))
		var radius: float = marker[2] + marker_ease * 0.58
		var orbit: float = marker[1] + age / 1200.0
		mesh.position = Vector3(cos(orbit) * radius, 0.08 + marker_ease * 0.34, sin(orbit) * radius)
		mesh.rotation = Vector3(0.05 * age / FRAME_MS, -orbit, 0.0)
		FxKit.fade(mesh, 0.82 * (1.0 - fade_t) if age >= LOCK_END_MS + marker[3] else 0.0)
	return true
