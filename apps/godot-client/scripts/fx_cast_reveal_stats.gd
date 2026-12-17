class_name FxCastRevealStats
extends FxEffect
## Reveal Empire Stats intel-scan pulse, the bespoke layer of the web's
## client-map-3d-reveal-empire-stats-fx: a target ring, two scan rings, a scan
## comb sweeping the tile, a dossier card with three lines rising, a gold
## flash and data shards lifting. FxCasts plays FxRecipeRevealEmpireStats on top.

const DURATION_MS := 2200.0
const LOCK_END_MS := 420.0
const SCAN_END_MS := 1250.0
const DOSSIER_END_MS := 1680.0
const SHARD_COUNT := 7
const FRAME_MS := 1000.0 / 60.0

var _target: MeshInstance3D
var _scan_a: MeshInstance3D
var _scan_b: MeshInstance3D
var _comb: MeshInstance3D
var _dossier: MeshInstance3D
var _lines: Array[MeshInstance3D] = []
var _flash: MeshInstance3D
## [mesh, offset_x, offset_z, delay]
var _shards: Array = []


func begin() -> void:
	duration_ms = DURATION_MS
	_target = kit.part(root, FxKitMeshes.torus(0.48, 0.011, 8, 42), "#a7f3ff")
	_target.rotation.x = PI / 2.0
	var scan := FxKitMeshes.ring(0.16, 0.22, 36)
	_scan_a = kit.part(root, scan, "#72e8ff")
	_scan_a.rotation.x = -PI / 2.0
	_scan_a.position.y = 0.018
	_scan_b = kit.part(root, scan, "#f7cf75")
	_scan_b.rotation.x = -PI / 2.0
	_scan_b.position.y = 0.024
	_comb = kit.part(root, FxKitMeshes.plane(0.8, 0.04), "#bff8ff")
	_comb.rotation.x = -PI / 2.0
	_comb.position.y = 0.05
	_dossier = kit.part(root, FxKitMeshes.plane(0.36, 0.48), "#dffbff")
	_dossier.position.y = 0.78
	_dossier.rotation.x = -0.15
	var line_mesh := FxKitMeshes.plane(0.22, 0.018)
	for spec: Array in [[0.88, 0.75], [0.78, 0.92], [0.68, 0.55]]:
		var line := kit.part(root, line_mesh, "#0e2b35")
		line.position = Vector3(0.0, spec[0], 0.006)
		line.scale.x = spec[1]
		line.rotation.x = -0.15
		_lines.append(line)
	_flash = kit.part(root, FxKitMeshes.ring(0.12, 0.46, 36), "#f6d27a")
	_flash.rotation.x = -PI / 2.0
	_flash.position.y = 0.04
	var shard_mesh := FxKitMeshes.box(0.035, 0.18, 0.01)
	for i in SHARD_COUNT:
		var t := float(i) / maxi(1, SHARD_COUNT - 1)
		var mesh := kit.part(root, shard_mesh, "#9df3ff" if i % 2 == 0 else "#f5d27a", FxKit.ADD, true)
		mesh.position = Vector3(-0.28 + t * 0.56, 0.1, (i % 3 - 1) * 0.05)
		_shards.append([mesh, -0.28 + t * 0.56, (i % 3 - 1) * 0.05, i * 42.0])


func update(age: float, _now: float) -> bool:
	root.position.y += 0.025
	var lock_t := FxKit.clamp01(age / LOCK_END_MS)
	var scan_t := FxKit.phase(age, LOCK_END_MS, SCAN_END_MS)
	var dossier_t := FxKit.phase(age, SCAN_END_MS, DOSSIER_END_MS)
	var fade_t := FxKit.phase(age, DOSSIER_END_MS, DURATION_MS)
	_target.scale = Vector3.ONE * (1.2 - FxKit.ease_out(lock_t) * 0.2)
	_target.rotation.z = age / 520.0
	FxKit.fade(_target, 0.88 * (1.0 - dossier_t * 0.45) if age < DOSSIER_END_MS else 0.45 * (1.0 - fade_t))
	_scan_a.scale = Vector3.ONE * (0.7 + FxKit.ease_out(scan_t) * 2.2)
	_scan_b.scale = Vector3.ONE * (0.45 + FxKit.ease_out(FxKit.clamp01(scan_t - 0.2)) * 2.4)
	FxKit.fade(_scan_a, 0.42 * (1.0 - scan_t) if age >= LOCK_END_MS else 0.0)
	FxKit.fade(_scan_b, 0.36 * (1.0 - scan_t) if age >= LOCK_END_MS + 160.0 else 0.0)
	_comb.position.z = -0.42 + scan_t * 0.84
	_comb.scale.x = 0.65 + sin(age / 80.0) * 0.08
	FxKit.fade(_comb, 0.7 if age >= LOCK_END_MS and age < SCAN_END_MS else 0.0)
	var dossier := 0.86 * (1.0 - fade_t) if age >= SCAN_END_MS else 0.0
	_dossier.position.y = 0.64 + FxKit.ease_out(dossier_t) * 0.18
	_dossier.scale = Vector3.ONE * (0.75 + FxKit.ease_out(dossier_t) * 0.25)
	FxKit.fade(_dossier, dossier)
	for line in _lines:
		FxKit.fade(line, dossier * 0.9)
	_flash.scale = Vector3.ONE * (0.8 + dossier_t * 1.9)
	FxKit.fade(_flash, 0.5 * (1.0 - dossier_t) if age >= SCAN_END_MS else 0.0)
	for shard: Array in _shards:
		var mesh: MeshInstance3D = shard[0]
		var shard_t := FxKit.clamp01((age - LOCK_END_MS - shard[3]) / 760.0)
		mesh.position = Vector3(shard[1] * (1.0 - dossier_t * 0.55), 0.1 + FxKit.ease_out(shard_t) * 0.68, shard[2] * (1.0 - dossier_t))
		mesh.rotation = Vector3(0.25 + shard_t * 0.55, 0.07 * age / FRAME_MS, 0.0)
		FxKit.fade(mesh, 0.78 * (1.0 - fade_t) if age >= LOCK_END_MS + shard[3] else 0.0)
	return true
