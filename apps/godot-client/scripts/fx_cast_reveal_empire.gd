class_name FxCastRevealEmpire
extends FxEffect
## Reveal Empire pulse (also the Astral Dock launch), the bespoke layer of the
## web's client-map-3d-reveal-empire-fx: a target ring, a beacon that climbs
## three tiles trailing light with two halos, reveal rings rolling out, a map
## band sweeping the tile and map fragments spiralling up. FxCasts plays
## FxRecipeRevealEmpire (or FxRecipeAstralLaunch) on top.

const DURATION_MS := 2600.0
const LOCK_END_MS := 280.0
const BEACON_END_MS := 1540.0
const REVEAL_END_MS := 2120.0
const FRAGMENT_COUNT := 8
const FRAME_MS := 1000.0 / 60.0

var _target: MeshInstance3D
var _trail: MeshInstance3D
var _core: MeshInstance3D
var _glow: MeshInstance3D
var _halo_a: MeshInstance3D
var _halo_b: MeshInstance3D
var _ring_a: MeshInstance3D
var _ring_b: MeshInstance3D
var _band: MeshInstance3D
## [mesh, angle, radius, delay]
var _fragments: Array = []


func begin() -> void:
	duration_ms = DURATION_MS
	_target = kit.part(root, FxKitMeshes.torus(0.46, 0.012, 8, 42), "#9df3ff")
	_target.rotation.x = PI / 2.0
	_trail = kit.part(root, FxKitMeshes.cylinder(0.025, 0.09, 1.0, 10, true), "#79e9ff")
	_trail.position.y = 0.5
	_core = kit.part(root, FxKitMeshes.sphere(0.095, 16, 10), "#d8fbff", FxKit.ADD, true)
	_core.position.y = 0.24
	_glow = kit.part(root, FxKitMeshes.sphere(0.18, 16, 10), "#6be8ff", FxKit.ADD, true)
	_glow.position.y = 0.24
	var halo := FxKitMeshes.torus(0.34, 0.012, 8, 36)
	_halo_a = kit.part(root, halo, "#d8fbff")
	_halo_b = kit.part(root, halo, "#f4ca6a")
	for h: MeshInstance3D in [_halo_a, _halo_b]:
		h.position.y = 0.24
		h.rotation.x = PI / 2.0
	var ring := FxKitMeshes.ring(0.18, 0.23, 42)
	_ring_a = kit.part(root, ring, "#8af1ff")
	_ring_a.rotation.x = -PI / 2.0
	_ring_a.position.y = 0.045
	_ring_b = kit.part(root, ring, "#f2cc72")
	_ring_b.rotation.x = -PI / 2.0
	_ring_b.position.y = 0.052
	_band = kit.part(root, FxKitMeshes.plane(0.74, 0.06), "#c8f8ff")
	_band.rotation.x = -PI / 2.0
	_band.position.y = 0.07
	var fragment_mesh := FxKitMeshes.box(0.08, 0.012, 0.06)
	for i in FRAGMENT_COUNT:
		var mesh := kit.part(root, fragment_mesh, "#9af3ff" if i % 2 == 0 else "#f0c86d", FxKit.ADD, true)
		mesh.position.y = 0.1
		_fragments.append([mesh, float(i) / FRAGMENT_COUNT * TAU, 0.24 + (i % 3) * 0.08, i * 48.0])


func update(age: float, _now: float) -> bool:
	root.position.y += 0.025
	var lock_t := FxKit.clamp01(age / LOCK_END_MS)
	var beacon_t := FxKit.phase(age, LOCK_END_MS, BEACON_END_MS)
	var reveal_t := FxKit.phase(age, BEACON_END_MS, REVEAL_END_MS)
	var fade_t := FxKit.phase(age, REVEAL_END_MS, DURATION_MS)
	_target.scale = Vector3.ONE * (1.18 - FxKit.ease_out(lock_t) * 0.18)
	_target.rotation.z = age / 420.0
	FxKit.fade(_target, 0.82 * (1.0 - reveal_t * 0.25) if age < REVEAL_END_MS else 0.42 * (1.0 - fade_t))
	var lift := FxKit.ease_out(beacon_t)
	var beacon_y := 0.22 + lift * 3.05
	var beacon_fade := 1.0 if age < REVEAL_END_MS else 1.0 - fade_t
	var beacon := sin(beacon_t * PI * 0.86) * 0.92 * beacon_fade if age >= LOCK_END_MS else 0.0
	_trail.position.y = beacon_y / 2.0
	_trail.scale = Vector3(0.72 + beacon_t * 0.55, maxf(0.08, beacon_y), 0.72 + beacon_t * 0.55)
	FxKit.fade(_trail, beacon * 0.62)
	_core.position.y = beacon_y
	_core.scale = Vector3.ONE * (0.82 + sin(age / 78.0) * 0.18)
	FxKit.fade(_core, beacon)
	_glow.position.y = beacon_y
	_glow.scale = Vector3.ONE * (0.85 + lift * 1.35 + sin(age / 96.0) * 0.16)
	FxKit.fade(_glow, beacon * 0.36)
	_halo_a.rotation.z = age / 360.0
	_halo_b.rotation.z = -age / 480.0
	_halo_a.scale = Vector3.ONE * (0.74 + lift * 0.3)
	_halo_b.scale = Vector3.ONE * (0.58 + lift * 0.42)
	_halo_a.position.y = beacon_y - 0.035
	_halo_b.position.y = beacon_y + 0.05
	FxKit.fade(_halo_a, 0.68 * (1.0 - fade_t) if age >= LOCK_END_MS else 0.0)
	FxKit.fade(_halo_b, 0.48 * (1.0 - fade_t) if age >= LOCK_END_MS + 120.0 else 0.0)
	_ring_a.scale = Vector3.ONE * (0.7 + FxKit.ease_out(reveal_t) * 3.3)
	_ring_b.scale = Vector3.ONE * (0.42 + FxKit.ease_out(FxKit.clamp01(reveal_t - 0.18)) * 3.4)
	FxKit.fade(_ring_a, 0.52 * (1.0 - reveal_t) if age >= BEACON_END_MS else 0.0)
	FxKit.fade(_ring_b, 0.38 * (1.0 - reveal_t) if age >= BEACON_END_MS + 160.0 else 0.0)
	_band.position.z = -0.39 + reveal_t * 0.78
	_band.scale.x = 0.75 + sin(age / 70.0) * 0.08
	FxKit.fade(_band, 0.58 * (1.0 - fade_t * 0.35) if age >= LOCK_END_MS and age < REVEAL_END_MS else 0.0)
	for fragment: Array in _fragments:
		var mesh: MeshInstance3D = fragment[0]
		var fragment_lift := FxKit.ease_out(FxKit.clamp01((age - LOCK_END_MS - fragment[3]) / 980.0))
		var orbit: float = fragment[1] + age / 900.0
		var radius: float = fragment[2] + fragment_lift * 0.34
		mesh.position = Vector3(cos(orbit) * radius, 0.12 + fragment_lift * 1.62, sin(orbit) * radius)
		mesh.rotation = Vector3(0.04 * age / FRAME_MS, -orbit, 0.0)
		FxKit.fade(mesh, 0.72 * (1.0 - fade_t) if age >= LOCK_END_MS + fragment[3] else 0.0)
	return true
