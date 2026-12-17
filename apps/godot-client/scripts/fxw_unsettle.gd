class_name FxwUnsettle
extends FxEffect
## A garrison lost to a rival's reach: one of our-or-anyone's SETTLED tiles
## flips to FRONTIER under the same owner (unsettleFxQueue in
## client-tile-delta-batch-handler.ts). Two layers, as on the web:
## client-map-3d-unsettle-fx.ts (this effect): an amber warning ring flashes
## up, then collapses inward while a red pylon sinks into the ground and dims;
## and fx-unsettle.ts (script(), played by FxScriptEffect): glowing fissures
## race out from the centre, the ground heaves along them, a central upheaval
## throws earth, turf and splintered timber, and a low dust cloud rolls out.

const DURATION_MS := 1600.0
const FLASH_END_MS := 260.0
const SINK_DEPTH := 0.9

const CRACK_START_SEC := 0.12
const CRACK_RUN_SEC := 0.45
const HEAVE_SEC := 0.32
const AMBER := Color(1, 0.7, 0.28)
const WARN_RED := Color(1, 0.33, 0.2)
const EMBER_END := Color(0.35, 0.08, 0.02)
const DIRT := Color(0.5, 0.37, 0.24)
const DIRT_DARK := Color(0.28, 0.2, 0.13)
const TURF := Color(0.34, 0.44, 0.2)
const TIMBER := Color(0.55, 0.38, 0.22)
const DUST := Color(0.6, 0.52, 0.4)
const DUST_LIGHT := Color(0.55, 0.52, 0.47)

var _ring: MeshInstance3D
var _pylon: MeshInstance3D


## Plays both layers at a tile's surface point.
static func play(kit: FxKit, at: Vector3) -> void:
	kit.play(FxwUnsettle.new(), at + Vector3(0, 0.02, 0))
	kit.play(FxScriptEffect.new(Callable(FxwUnsettle, "script")), at)


func begin() -> void:
	duration_ms = DURATION_MS
	_ring = kit.part(root, FxKitMeshes.ring(0.1, 0.42, 32), "#ffb347")
	_ring.rotation.x = -PI / 2.0
	_ring.position.y = 0.01
	_pylon = kit.part(root, FxKitMeshes.cone(0.28, 0.7, 6), "#ff5533")
	_pylon.position.y = 0.45


func update(age: float, _now: float) -> bool:
	var flash := FxKit.clamp01(age / FLASH_END_MS)
	var collapse := FxKit.clamp01((age - FLASH_END_MS) / (DURATION_MS - FLASH_END_MS))
	# Ring: flashes up to full size, then shrinks inward to nothing.
	_ring.scale = Vector3.ONE * maxf(0.02, 1.0 - FxKit.ease_in(collapse))
	FxKit.fade(_ring, 0.9 * flash if age < FLASH_END_MS else 0.9 * (1.0 - collapse))
	# Pylon: sinks straight down into the ground while dimming out.
	_pylon.position.y = 0.45 - FxKit.ease_out(collapse) * SINK_DEPTH
	FxKit.fade(_pylon, 0.85 * flash if age < FLASH_END_MS else 0.85 * (1.0 - collapse))
	return true


static func _b(rand: RandomNumberGenerator, lo: float, hi: float) -> float:
	return FxScript.between(rand, lo, hi)


## UNSETTLE_FX (fx-unsettle.ts).
static func script(sim: FxParticleSim, rand: RandomNumberGenerator, density: float) -> Array:
	var cracks: Array = []
	for i in 5:
		cracks.append([float(i) / 5.0 * TAU + _b(rand, -0.35, 0.35), _b(rand, 0.55, 0.85)])
	_fissures(sim, rand, density, cracks)
	_heaves(sim, rand, density, cracks)
	_upheaval(sim, rand, density)
	return [
		{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": 0.0, "durationSec": 0.3, "radius": 0.7, "color": AMBER, "alpha": 0.75},
		{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": CRACK_START_SEC, "durationSec": 1.4, "radius": 0.85, "color": WARN_RED, "alpha": 0.3},
		{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": HEAVE_SEC + CRACK_RUN_SEC * 0.6, "durationSec": 1.1, "radius": 1.6, "color": DUST, "alpha": 0.6},
	]


## Each crack: glowing points lit one after another outward, with a slight wander, spitting grit.
static func _fissures(sim: FxParticleSim, rand: RandomNumberGenerator, density: float, cracks: Array) -> void:
	var per := FxScript.count(9, density)
	for crack: Array in cracks:
		var wobble := 0.0
		for j in per:
			var f := float(j + 1) / per
			wobble += _b(rand, -0.18, 0.18)
			var theta: float = crack[0] + wobble * 0.35
			var r: float = crack[1] * f
			var at := CRACK_START_SEC + CRACK_RUN_SEC * f
			sim.emit({"kind": "fire", "x": cos(theta) * r, "y": 0.03, "z": sin(theta) * r, "vx": 0.0, "vy": 0.05, "vz": 0.0, "delay": at,
				"life": _b(rand, 0.9, 1.4), "size": _b(rand, 0.08, 0.11), "grow": 0.5, "color": AMBER, "colorEnd": EMBER_END, "alpha": 0.85, "collides": false})
			if j % 2 == 0:
				sim.emit({"kind": "spark", "x": cos(theta) * r, "y": 0.04, "z": sin(theta) * r,
					"vx": _b(rand, -0.5, 0.5), "vy": _b(rand, 0.8, 1.6), "vz": _b(rand, -0.5, 0.5), "delay": at, "life": _b(rand, 0.3, 0.5),
					"size": 0.035, "grow": 0.5, "gravity": 6.0, "drag": 1.0, "restitution": 0.3, "collides": true, "color": AMBER, "colorEnd": WARN_RED})


static func _clod(sim: FxParticleSim, rand: RandomNumberGenerator, x: float, z: float, at: float, power: float, size: float, color: Color) -> void:
	var outward := _b(rand, 0.2, 0.8)
	var length := Vector2(x, z).length()
	if length == 0.0:
		length = 1.0
	sim.emit({"kind": "debris", "x": x, "y": 0.06, "z": z,
		"vx": x / length * outward + _b(rand, -0.25, 0.25), "vy": _b(rand, power * 0.7, power * 1.2), "vz": z / length * outward + _b(rand, -0.25, 0.25),
		"delay": at, "life": _b(rand, 1.8, 2.5), "size": size, "gravity": 9.0, "drag": 0.4, "restitution": _b(rand, 0.15, 0.3),
		"friction": 0.55, "spin": _b(rand, -9.0, 9.0), "color": color, "collides": true})


static func _dust_puff(sim: FxParticleSim, rand: RandomNumberGenerator, x: float, z: float, at: float, size: float) -> void:
	sim.emit({"kind": "smoke", "x": x, "y": 0.06, "z": z, "vx": _b(rand, -0.3, 0.3), "vy": _b(rand, 0.3, 0.7), "vz": _b(rand, -0.3, 0.3),
		"delay": at, "life": _b(rand, 1.2, 1.8), "size": size, "grow": 2.6, "drag": 2.0, "gravity": -0.05,
		"color": DUST, "colorEnd": DUST_LIGHT, "alpha": 0.6, "collides": false})


## Ground bursting along the fissures, one pop shortly after the glow reaches each point.
static func _heaves(sim: FxParticleSim, rand: RandomNumberGenerator, density: float, cracks: Array) -> void:
	var per := FxScript.count(6, density)
	for crack: Array in cracks:
		for j in per:
			var f := (j + 0.6) / per
			var r: float = crack[1] * f
			var theta: float = crack[0] + _b(rand, -0.2, 0.2)
			var x := cos(theta) * r
			var z := sin(theta) * r
			var at := CRACK_START_SEC + CRACK_RUN_SEC * f + _b(rand, 0.05, 0.2)
			if rand.randf() < 0.25:
				_clod(sim, rand, x, z, at, 2.2, _b(rand, 0.09, 0.13), FxScript.mix(TURF, DIRT_DARK, rand.randf() * 0.5))
			else:
				_clod(sim, rand, x, z, at, 2.6, _b(rand, 0.06, 0.09), FxScript.mix(DIRT, DIRT_DARK, rand.randf()))
			if j % 2 == 0:
				_dust_puff(sim, rand, x, z, at, _b(rand, 0.14, 0.2))


static func _upheaval(sim: FxParticleSim, rand: RandomNumberGenerator, density: float) -> void:
	var at := HEAVE_SEC + CRACK_RUN_SEC * 0.6
	for i in FxScript.count(10, density):
		var theta := _b(rand, 0.0, TAU)
		var r := _b(rand, 0.05, 0.3)
		_clod(sim, rand, cos(theta) * r, sin(theta) * r, at + _b(rand, 0.0, 0.08), 3.6, _b(rand, 0.1, 0.15), FxScript.mix(DIRT, TURF if i % 3 == 0 else DIRT_DARK, rand.randf()))
	for i in FxScript.count(7, density):
		var theta := _b(rand, 0.0, TAU)
		var r := _b(rand, 0.1, 0.4)
		_clod(sim, rand, cos(theta) * r, sin(theta) * r, at + _b(rand, 0.0, 0.12), 3.2, _b(rand, 0.05, 0.08), FxScript.mix(TIMBER, DIRT_DARK, rand.randf() * 0.4))
	for i in FxScript.count(18, density):
		var theta := _b(rand, 0.0, TAU)
		var outward := _b(rand, 0.8, 2.0)
		sim.emit({"kind": "debris", "x": 0.0, "y": 0.08, "z": 0.0, "vx": cos(theta) * outward, "vy": _b(rand, 2.0, 3.4), "vz": sin(theta) * outward,
			"delay": at + _b(rand, 0.0, 0.06), "life": _b(rand, 1.4, 2.0), "size": _b(rand, 0.035, 0.055), "gravity": 9.0, "drag": 0.5,
			"restitution": 0.25, "friction": 0.5, "spin": _b(rand, -14.0, 14.0), "color": FxScript.mix(DIRT, DIRT_DARK, rand.randf()), "collides": true})
	var n := FxScript.count(16, density)
	for i in n:
		var theta := float(i) / n * TAU + _b(rand, -0.3, 0.3)
		var speed := _b(rand, 0.8, 1.8)
		sim.emit({"kind": "smoke", "x": cos(theta) * 0.15, "y": 0.08, "z": sin(theta) * 0.15, "vx": cos(theta) * speed, "vy": _b(rand, 0.2, 0.6), "vz": sin(theta) * speed,
			"delay": at + 0.05 + _b(rand, 0.0, 0.2), "life": _b(rand, 1.8, 2.6), "size": _b(rand, 0.2, 0.28), "grow": 2.8, "drag": 1.8, "gravity": 0.05,
			"color": DUST, "colorEnd": DUST_LIGHT, "alpha": 0.65, "collides": false})
