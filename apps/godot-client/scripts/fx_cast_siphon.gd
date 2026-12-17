class_name FxCastSiphon
extends FxEffect
## Siphon drain on the target tile, the bespoke layer of the web's
## client-map-3d-siphon-fx: a red target ring, a teal drain ring, a dark
## pool, a gold sink core rising above it, six hooks closing in and motes
## spiralling up. FxCasts plays FxRecipeSiphon on top.

const DURATION_MS := 2400.0
const LOCK_END_MS := 430.0
const DRAIN_END_MS := 1600.0
const RELEASE_END_MS := DURATION_MS
const MOTE_COUNT := 12

var _target: MeshInstance3D
var _drain: MeshInstance3D
var _pool_disc: MeshInstance3D
var _core: MeshInstance3D
var _hooks: Array[MeshInstance3D] = []
## [mesh, angle, radius, delay]
var _motes: Array = []


func begin() -> void:
	duration_ms = DURATION_MS
	_target = kit.part(root, FxKitMeshes.torus(0.48, 0.012, 8, 44), "#ff6d73")
	_target.rotation.x = PI / 2.0
	_drain = kit.part(root, FxKitMeshes.ring(0.18, 0.44, 36), "#46f0d2")
	_drain.rotation.x = -PI / 2.0
	_drain.position.y = 0.018
	_pool_disc = kit.part(root, FxKitMeshes.disc(0.5, 36), "#2a0711")
	_pool_disc.rotation.x = -PI / 2.0
	_pool_disc.position.y = 0.01
	_core = kit.part(root, FxKitMeshes.sphere(0.09, 12, 8), "#f7d38a", FxKit.ADD, true)
	_core.position.y = 0.46
	var hook_mesh := FxKitMeshes.cone(0.045, 0.22, 3)
	for i in 6:
		var hook := kit.part(root, hook_mesh, "#ff5d68" if i % 2 == 0 else "#44e4cd", FxKit.ADD, true)
		hook.rotation.x = PI / 2.0
		_hooks.append(hook)
	var mote_mesh := FxKitMeshes.sphere(0.026, 8, 6)
	for i in MOTE_COUNT:
		var mote := kit.part(root, mote_mesh, "#f7d38a" if i % 3 == 0 else "#84fff0", FxKit.ADD, true)
		_motes.append([mote, float(i) / MOTE_COUNT * TAU, 0.28 + (i % 4) * 0.055, i * 34.0])


func update(age: float, _now: float) -> bool:
	root.position.y += 0.024
	var lock_t := FxKit.clamp01(age / LOCK_END_MS)
	var drain_t := FxKit.phase(age, LOCK_END_MS, DRAIN_END_MS)
	var release_t := FxKit.phase(age, DRAIN_END_MS, RELEASE_END_MS)
	var lock_ease := FxKit.ease_out(lock_t)
	var drain_ease := FxKit.ease_in(drain_t)
	_target.scale = Vector3.ONE * (1.28 - lock_ease * 0.28 + sin(age / 95.0) * 0.035)
	_target.rotation.z = -age / 520.0
	FxKit.fade(_target, 0.88 if age < DRAIN_END_MS else 0.88 * (1.0 - release_t))
	_drain.scale = Vector3.ONE * (1.05 - drain_ease * 0.34)
	_drain.rotation.z = age / 360.0
	FxKit.fade(_drain, 0.56 * (1.0 - release_t * 0.7) if age >= LOCK_END_MS else 0.0)
	_pool_disc.scale = Vector3.ONE * (0.45 + lock_ease * 0.8)
	FxKit.fade(_pool_disc, 0.5 * lock_t * (1.0 - release_t))
	_core.position.y = 0.26 + sin(age / 115.0) * 0.035 + drain_t * 0.2
	_core.scale = Vector3.ONE * (0.45 + drain_t * 1.1 + sin(age / 85.0) * 0.06)
	FxKit.fade(_core, 0.9 * (1.0 - release_t) if age >= LOCK_END_MS else 0.0)
	for i in _hooks.size():
		var hook := _hooks[i]
		var angle := float(i) / _hooks.size() * TAU - age / 520.0
		var radius := 0.44 - drain_t * 0.16
		hook.position = Vector3(cos(angle) * radius, 0.08 + drain_t * 0.08, sin(angle) * radius)
		hook.rotation.z = -angle + PI / 2.0
		hook.scale = Vector3.ONE * (0.55 + lock_t * 0.45)
		FxKit.fade(hook, 0.7 * (1.0 - release_t) if age >= LOCK_END_MS else 0.0)
	for mote: Array in _motes:
		var mesh: MeshInstance3D = mote[0]
		var mote_t := FxKit.clamp01((age - LOCK_END_MS - mote[3]) / 920.0)
		var angle: float = mote[1] + age / 260.0
		var radius: float = mote[2] * (1.0 - mote_t * 0.82)
		mesh.position = Vector3(cos(angle) * radius, 0.06 + FxKit.ease_out(mote_t) * 0.56, sin(angle) * radius)
		mesh.scale = Vector3.ONE * (0.55 + mote_t * 0.8)
		FxKit.fade(mesh, 0.82 * (1.0 - release_t) if age >= LOCK_END_MS + mote[3] else 0.0)
	return true
