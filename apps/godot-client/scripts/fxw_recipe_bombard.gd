class_name FxwRecipeBombard
extends RefCounted
## Bombard impact choreography (client-fx-physics/fx-bombard-recipes.ts). Each
## call scripts one tile's whole timeline into a particle sim with spawn
## delays: a glowing shell streaks in from high up trailing smoke; on a hit it
## detonates into a fireball, sparks and rock that falls, bounces and tumbles,
## then a smoke column billows up; on a miss it ploughs into open ground in a
## dirt geyser and dust. Tiles of one barrage land a little apart, so a 3x3
## strike reads as a volley.

const SHELL_FLIGHT_SEC := 0.32
const SHELL_HEIGHT := 3.2
const SHELL_SIDE_OFFSET := 1.4
const MAX_STAGGER_SEC := 0.26
const SMOKE_COLUMN_PUFFS := 8
const SMOKE_COLUMN_STAGGER_SEC := 0.06
const SMOKE_COLUMN_MAX_LIFE_SEC := 3.0
## Latest moment any bombard particle can still be alive, seconds from spawn.
const MAX_SEC := SHELL_FLIGHT_SEC + MAX_STAGGER_SEC + 0.08 + (SMOKE_COLUMN_PUFFS - 1) * SMOKE_COLUMN_STAGGER_SEC + SMOKE_COLUMN_MAX_LIFE_SEC

const HOT := Color(1, 0.4, 0.13)
const FLASH := Color(1, 0.67, 0.27)
const ROCK := Color(0.52, 0.46, 0.38)
const ROCK_DARK := Color(0.3, 0.26, 0.22)
const DIRT := Color(0.55, 0.42, 0.28)
const SMOKE_DARK := Color(0.16, 0.15, 0.14)
const SMOKE_LIGHT := Color(0.42, 0.4, 0.37)
const DUST := Color(0.62, 0.55, 0.44)
const EMBER_END := Color(0.35, 0.05, 0.02)


static func _b(rand: RandomNumberGenerator, lo: float, hi: float) -> float:
	return FxScript.between(rand, lo, hi)


## Scripts one bombarded tile centred on local (x, z), ground at y = 0. Returns
## when its shell lands (seconds), so the caller syncs flash, ring and scorch to it.
static func tile(sim: FxParticleSim, rand: RandomNumberGenerator, x: float, z: float, hit: bool, density: float) -> float:
	var impact := SHELL_FLIGHT_SEC + _b(rand, 0.0, MAX_STAGGER_SEC)
	_shell(sim, rand, x, z, impact, density)
	if hit:
		_detonation(sim, rand, x, z, impact, density)
	else:
		_dirt_geyser(sim, rand, x, z, impact, density)
	return impact


static func _shell(sim: FxParticleSim, rand: RandomNumberGenerator, x: float, z: float, land_at: float, density: float) -> void:
	var angle := _b(rand, 0.0, TAU)
	var sx := x + cos(angle) * SHELL_SIDE_OFFSET
	var sz := z + sin(angle) * SHELL_SIDE_OFFSET
	var launch := maxf(0.0, land_at - SHELL_FLIGHT_SEC)
	var flight := land_at - launch
	var vx := (x - sx) / flight
	var vy := -SHELL_HEIGHT / flight
	var vz := (z - sz) / flight
	sim.emit({"kind": "fire", "x": sx, "y": SHELL_HEIGHT, "z": sz, "vx": vx, "vy": vy, "vz": vz, "delay": launch, "life": flight, "size": 0.14, "color": Color(1, 0.95, 0.8), "colorEnd": HOT, "collides": false})
	var trail := FxScript.count(7, density)
	for i in trail:
		var f := (i + 0.5) / trail
		sim.emit({"kind": "smoke", "x": sx + vx * flight * f, "y": SHELL_HEIGHT + vy * flight * f, "z": sz + vz * flight * f,
			"vx": _b(rand, -0.05, 0.05), "vy": 0.12, "vz": _b(rand, -0.05, 0.05), "delay": launch + flight * f,
			"life": _b(rand, 0.6, 0.9), "size": 0.08, "grow": 3.0, "drag": 1.5, "color": SMOKE_LIGHT, "alpha": 0.45})


static func _detonation(sim: FxParticleSim, rand: RandomNumberGenerator, x: float, z: float, at: float, density: float) -> void:
	for i in FxScript.count(6, density):
		sim.emit({"kind": "fire", "x": x + _b(rand, -0.08, 0.08), "y": 0.12, "z": z + _b(rand, -0.08, 0.08),
			"vx": _b(rand, -0.5, 0.5), "vy": _b(rand, 0.6, 1.4), "vz": _b(rand, -0.5, 0.5), "delay": at + i * 0.02,
			"life": _b(rand, 0.4, 0.7), "size": _b(rand, 0.26, 0.38), "grow": 2.2, "drag": 3.0, "gravity": -0.8,
			"color": FLASH, "colorEnd": FxScript.mix(HOT, EMBER_END, 0.6), "alpha": 0.65})
	for i in FxScript.count(20, density):
		var theta := _b(rand, 0.0, TAU)
		var speed := _b(rand, 2.6, 5.0)
		var up := _b(rand, 0.35, 0.95)
		sim.emit({"kind": "spark", "x": x, "y": 0.08, "z": z,
			"vx": cos(theta) * speed * (1.0 - up * 0.5), "vy": speed * up, "vz": sin(theta) * speed * (1.0 - up * 0.5),
			"delay": at, "life": _b(rand, 0.45, 0.9), "size": _b(rand, 0.045, 0.07), "grow": 0.4, "gravity": 7.0, "drag": 1.2,
			"restitution": 0.3, "friction": 0.4, "collides": true, "color": Color(1, 0.95, 0.75), "colorEnd": HOT})
	_rock_burst(sim, rand, x, z, at, FxScript.count(12, density), 3.4, ROCK)
	for i in FxScript.count(SMOKE_COLUMN_PUFFS, density):
		sim.emit({"kind": "smoke", "x": x + _b(rand, -0.15, 0.15), "y": 0.15, "z": z + _b(rand, -0.15, 0.15),
			"vx": _b(rand, -0.25, 0.25), "vy": _b(rand, 0.35, 0.8), "vz": _b(rand, -0.25, 0.25),
			"delay": at + 0.08 + i * SMOKE_COLUMN_STAGGER_SEC, "life": _b(rand, 2.2, SMOKE_COLUMN_MAX_LIFE_SEC),
			"size": _b(rand, 0.22, 0.3), "grow": 3.0, "drag": 1.1, "gravity": -0.15, "color": SMOKE_DARK, "colorEnd": SMOKE_LIGHT, "alpha": 0.78})


static func _rock_burst(sim: FxParticleSim, rand: RandomNumberGenerator, x: float, z: float, at: float, n: int, power: float, tint: Color) -> void:
	for i in n:
		var theta := _b(rand, 0.0, TAU)
		var outward := _b(rand, 0.8, 2.0)
		sim.emit({"kind": "debris", "x": x + _b(rand, -0.06, 0.06), "y": 0.1, "z": z + _b(rand, -0.06, 0.06),
			"vx": cos(theta) * outward, "vy": _b(rand, power * 0.7, power * 1.25), "vz": sin(theta) * outward,
			"delay": at, "life": _b(rand, 1.8, 2.6), "size": _b(rand, 0.07, 0.12), "gravity": 9.0, "drag": 0.3,
			"restitution": _b(rand, 0.25, 0.45), "friction": 0.35, "spin": _b(rand, -14.0, 14.0),
			"color": FxScript.mix(tint, ROCK_DARK, rand.randf()), "collides": true})


static func _dirt_geyser(sim: FxParticleSim, rand: RandomNumberGenerator, x: float, z: float, at: float, density: float) -> void:
	_rock_burst(sim, rand, x, z, at, FxScript.count(9, density), 2.6, DIRT)
	for i in FxScript.count(6, density):
		var theta := _b(rand, 0.0, TAU)
		sim.emit({"kind": "smoke", "x": x, "y": 0.08, "z": z,
			"vx": cos(theta) * _b(rand, 0.4, 0.9), "vy": _b(rand, 0.5, 1.1), "vz": sin(theta) * _b(rand, 0.4, 0.9),
			"delay": at + i * 0.03, "life": _b(rand, 1.2, 1.8), "size": _b(rand, 0.16, 0.24), "grow": 2.6, "drag": 2.0, "gravity": 0.4,
			"color": DUST, "colorEnd": FxScript.mix(DUST, SMOKE_LIGHT, 0.5), "alpha": 0.6})
