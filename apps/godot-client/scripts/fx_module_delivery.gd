class_name FxModuleDelivery
extends FxEffect
## "A Module arrives at your AFC", the web's client-map-3d-afc-module-delivery-fx:
## a streak burns down from 2.7 tiles up shedding embers, then lands in a
## flash, ring and shockwave with a low smoke bank billowing over the AFC's
## 3x3 footprint and a warm glow that powers on through it. The web lands it on
## the module's socket when that module family is drawn; Godot draws no AFC
## modules yet (map row M58), so it lands at the AFC's centre, which is the
## web's own fallback for a module without a drawn family.
## Godot draws the modules now (bld_afc.gd), so `socket` puts the drop on the new module's socket.

const DROP_HEIGHT := 2.7
const DESCEND_MS := 700.0
const IMPACT_FLASH_MS := 160.0
const SHOCKWAVE_MS := 900.0
const SMOKE_MS := 2200.0
const REVEAL_GLOW_MS := 1400.0
const TOTAL_MS := DESCEND_MS + SMOKE_MS + 50.0
const EMBER_COUNT := 5
const SMOKE_PUFF_COUNT := 16
const SMOKE_SPREAD_RADIUS := 1.3
const SMOKE_DRIFT_HEIGHT := 0.7

var _streak: MeshInstance3D
var _streak_core: MeshInstance3D
var _head: MeshInstance3D
## [mesh, delay_ms, drift_x, drift_z]
var _embers: Array = []
var _ring: MeshInstance3D
var _flash: MeshInstance3D
var _shock: MeshInstance3D
## [mesh, delay_ms, rise, drift_x, drift_z]
var _smoke: Array = []
var _reveal: MeshInstance3D
## Offset of the module's socket from the AFC centre (x, z); the drop, flash and rings sit there, the smoke bank stays on the AFC.
var socket := Vector3.ZERO


func begin() -> void:
	duration_ms = TOTAL_MS
	_streak = kit.textured(root, FxKitMeshes.cylinder(0.05, 0.05, 1.0, 8, true), "#ffb066", FxKit.STREAK)
	_streak_core = kit.textured(root, FxKitMeshes.cylinder(0.02, 0.02, 1.0, 8, true), "#ffb066", FxKit.STREAK)
	_head = kit.billboard(root, "#ffe0b0")
	_head.scale = Vector3.ONE * 0.3
	var ember_mesh := FxKitMeshes.box(0.03, 0.03, 0.03)
	for i in EMBER_COUNT:
		var ember := kit.part(root, ember_mesh, "#ffcf8a", FxKit.ADD, true)
		_embers.append([ember, float(i) / EMBER_COUNT * DESCEND_MS * 0.75, (randf() - 0.5) * 0.5, (randf() - 0.5) * 0.5])
	_ring = kit.part(root, FxKitMeshes.ring(0.08, 0.32, 24), "#ff9a3d")
	_ring.rotation.x = -PI / 2.0
	_ring.position.y = 0.005
	_flash = kit.part(root, FxKitMeshes.cylinder(0.38, 0.38, 0.04, 16), "#ffe0a8", FxKit.ADD, true)
	_flash.position.y = 0.02
	_shock = kit.part(root, FxKitMeshes.ring(0.1, 0.2, 28), "#d99a5c")
	_shock.rotation.x = -PI / 2.0
	_shock.position.y = 0.004
	var puff_mesh := FxKitMeshes.sphere(0.24, 8, 6)
	for i in SMOKE_PUFF_COUNT:
		var puff := kit.part(root, puff_mesh, "#9a8c7c", FxKit.MIX, true)
		puff.position.y = 0.04
		# Evenly spaced round the AFC plus jitter, out to SMOKE_SPREAD_RADIUS: the bank wraps the complex.
		var angle := float(i) / SMOKE_PUFF_COUNT * TAU + (randf() - 0.5) * 0.6
		var radius := SMOKE_SPREAD_RADIUS * (0.35 + randf() * 0.65)
		_smoke.append([puff, i * 22.0 + randf() * 40.0, SMOKE_DRIFT_HEIGHT * (0.55 + randf() * 0.6), cos(angle) * radius, sin(angle) * radius])
	_reveal = kit.billboard(root, "#ffcf8a")
	_reveal.scale = Vector3.ONE * 0.5
	_reveal.position.y = 0.05
	for part: MeshInstance3D in [_streak, _streak_core, _head, _ring, _flash, _shock, _reveal]:
		part.position.x = socket.x
		part.position.z = socket.z


func update(age: float, _now: float) -> bool:
	var descend_t := FxKit.clamp01(age / DESCEND_MS)
	var bottom := DROP_HEIGHT * (1.0 - FxKit.ease_in(descend_t))
	var height := maxf(0.02, DROP_HEIGHT - bottom)
	var mid := (DROP_HEIGHT + bottom) / 2.0
	var in_descent := age < DESCEND_MS
	for streak: MeshInstance3D in [_streak, _streak_core]:
		streak.position.y = mid
		streak.scale = Vector3(1.0, height, 1.0)
	_head.position.y = bottom
	var impact := age - DESCEND_MS
	var streak_fade := 0.0 if impact < 0.0 else FxKit.clamp01(impact / IMPACT_FLASH_MS)
	var streak_on := in_descent or impact < IMPACT_FLASH_MS
	FxKit.fade(_streak, 0.6 * (1.0 - streak_fade) if streak_on else 0.0)
	FxKit.fade(_streak_core, 0.95 * (1.0 - streak_fade) if streak_on else 0.0)
	FxKit.fade(_head, 0.8 if in_descent else 0.8 * (1.0 - streak_fade))
	for ember: Array in _embers:
		var mesh: MeshInstance3D = ember[0]
		var ember_age: float = age - ember[1]
		if ember_age <= 0.0 or ember_age > 260.0:
			FxKit.fade(mesh, 0.0)
			continue
		var t := FxKit.clamp01(ember_age / 260.0)
		mesh.position = Vector3(socket.x + ember[2] * t, bottom + t * 0.15, socket.z + ember[3] * t)
		FxKit.fade(mesh, 0.85 * (1.0 - t))
	if impact < 0.0:
		for mesh: MeshInstance3D in [_flash, _ring, _shock, _reveal]:
			FxKit.fade(mesh, 0.0)
		for puff: Array in _smoke:
			FxKit.fade(puff[0], 0.0)
		return true
	var flash_t := FxKit.clamp01(impact / IMPACT_FLASH_MS)
	FxKit.fade(_flash, 0.9 * (1.0 - flash_t) if impact < IMPACT_FLASH_MS else 0.0)
	var ring_t := FxKit.clamp01(impact / (IMPACT_FLASH_MS * 3.0))
	_ring.scale = Vector3.ONE * (1.0 + FxKit.ease_out(ring_t) * 1.6)
	FxKit.fade(_ring, 0.9 if impact < IMPACT_FLASH_MS else 0.9 * (1.0 - ring_t))
	var shock_t := FxKit.clamp01(impact / SHOCKWAVE_MS)
	_shock.scale = Vector3.ONE * (1.0 + FxKit.ease_out(shock_t) * 5.0)
	FxKit.fade(_shock, 0.35 * (1.0 - shock_t))
	for puff: Array in _smoke:
		var mesh: MeshInstance3D = puff[0]
		var puff_age: float = impact - puff[1]
		if puff_age <= 0.0:
			FxKit.fade(mesh, 0.0)
			continue
		# Fast outward billow (most of the spread in the first third), then a slow fade.
		var spread := FxKit.ease_out(FxKit.clamp01(puff_age / (SMOKE_MS * 0.35)))
		mesh.position = Vector3(spread * puff[3], 0.04 + spread * puff[2], spread * puff[4])
		mesh.scale = Vector3.ONE * (0.7 + spread * 1.9)
		FxKit.fade(mesh, 0.62 * FxKit.clamp01(puff_age / 150.0) * (1.0 - FxKit.ease_in(FxKit.clamp01(puff_age / SMOKE_MS))))
	var glow_t := FxKit.clamp01(impact / REVEAL_GLOW_MS)
	FxKit.fade(_reveal, 0.55 * FxKit.clamp01(impact / 120.0) * (1.0 - FxKit.ease_in(glow_t)))
	return true
