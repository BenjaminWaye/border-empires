class_name FxRecipeSiegeCharge
extends RefCounted
## Port of packages/client/src/client-fx-physics/ability-recipes/fx-sovereign-siege-engine-charge.ts (fx script recipe).


# Worldbreaker Shot, first act: the Sovereign Siege Engine charging and then
# firing, played on the engine's own tile. The target half (lance, shell,
# crater) is FxRecipeSiegeStrike; both follow WorldbreakerTimeline.
#
#   1. charge: aether streams spiral in from all round and pour into the
#      bore, faster and brighter as it fills, and the ground around it
#      starts to shed dust;
#   2. fire: a white flash and a jet of fire along the barrel, smoke rolling
#      out of the mouth, dust kicked up behind the recoiling gun, and the
#      shell's trail of fire and smoke.
#
# `shot` ties it to the gun drawn there (FxWorldbreakerGun): {to: the target's
# ground point from the gun's, arrives: the shell is drawn all the way, scale,
# still: the map's unmoving model stands there}. Empty: an unmoving gun.

const FIRE_SEC := WorldbreakerTimeline.CHARGE_SEC
const BEAM_SPEED := 9.0

const AETHER := Color(0.55, 0.85, 1.0)
const CORE := Color(1.0, 0.97, 0.9)
const SIEGE_RED := Color(1.0, 0.33, 0.2)
const FLAME := Color(1.0, 0.62, 0.22)
const EMBER_END := Color(0.4, 0.06, 0.02)
const SMOKE_DARK := Color(0.14, 0.13, 0.12)
const SMOKE_LIGHT := Color(0.45, 0.43, 0.4)
const DUST := Color(0.6, 0.53, 0.42)


static func emit_charge_streams(sim, rand, density, shot: Dictionary):
	# Motes launched from a wide ring straight at the bore, timed to arrive
	# there; spawns bunch up towards the end so the charge visibly accelerates.
	var n_1: int = int(FxScript.count(90.0, density))
	for i in range(n_1):
		var f = sqrt((i + 0.5) / n_1)
		var travel = FxScript.between(rand, 0.35, 0.6) * (1.0 - f * 0.5)
		var arrive = 0.2 + f * (FIRE_SEC - 0.25)
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var radius = FxScript.between(rand, 1.4, 2.4)
		var sx = cos(theta) * radius
		var sz = sin(theta) * radius
		var sy = FxScript.between(rand, 0.1, 1.8)
		var bore := _mouth(shot, arrive)
		sim.emit({
			"kind": "fire",
			"x": sx,
			"y": sy,
			"z": sz,
			"vx": (bore.x - sx) / travel,
			"vy": (bore.y - sy) / travel,
			"vz": (bore.z - sz) / travel,
			"delay": maxf(0.0, arrive - travel),
			"life": travel,
			"size": FxScript.between(rand, 0.06, 0.1) * (0.8 + f * 0.6),
			"grow": 0.4,
			"color": FxScript.mix(AETHER, CORE, f * 0.6),
			"colorEnd": CORE,
			"alpha": 0.55 + f * 0.4,
			"collides": false
		})
	# The bore itself glowing hotter as it fills.
	var n_2: int = int(FxScript.count(16.0, density))
	for i in range(n_2):
		var f = float(i) / maxf(1.0, n_2 - 1.0)
		var bore := _mouth(shot, 0.25 + f * (FIRE_SEC - 0.35))
		sim.emit({
			"kind": "fire",
			"x": bore.x,
			"y": bore.y,
			"z": bore.z,
			"vx": 0.0,
			"vy": 0.0,
			"vz": 0.0,
			"delay": 0.15 + f * (FIRE_SEC - 0.35),
			"life": 0.35,
			"size": (0.1 + f * 0.2) * _size(shot),
			"grow": 1.4,
			"color": FxScript.mix(AETHER, CORE, f),
			"colorEnd": AETHER,
			"alpha": 0.35 + f * 0.5,
			"collides": false
		})
	# Dust shaken loose from the ground as the charge peaks.
	var n_3: int = int(FxScript.count(18.0, density))
	for i in range(n_3):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var radius = FxScript.between(rand, 0.5, 1.6)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * radius,
			"y": 0.05,
			"z": sin(theta) * radius,
			"vx": cos(theta) * 0.2,
			"vy": FxScript.between(rand, 0.25, 0.6),
			"vz": sin(theta) * 0.2,
			"delay": FxScript.between(rand, FIRE_SEC * 0.45, FIRE_SEC),
			"life": FxScript.between(rand, 1.0, 1.6),
			"size": FxScript.between(rand, 0.12, 0.18),
			"grow": 2.2,
			"drag": 1.6,
			"color": DUST,
			"colorEnd": SMOKE_LIGHT,
			"alpha": 0.45,
			"collides": false
		})


static func emit_firing(sim, rand, density, shot: Dictionary):
	var size := _size(shot)
	var gun: Array = _muzzle(shot, FIRE_SEC)
	var mouth: Vector3 = gun[0] * size
	var along: Vector3 = gun[1]
	# The jet: white-hot fire driven out along the barrel behind the shell.
	var n_4: int = int(FxScript.count(44.0, density))
	for i in range(n_4):
		var speed = BEAM_SPEED * FxScript.between(rand, 0.25, 1.0)
		var wide := _scatter(rand, 0.09 * speed)
		_puff(sim, "fire", mouth, along * speed + wide, FIRE_SEC + i * 0.003, FxScript.between(rand, 0.22, 0.42), FxScript.between(rand, 0.14, 0.26) * size,
			{"grow": 1.6, "drag": 4.0, "color": CORE if i % 3 != 0 else FLAME, "colorEnd": SIEGE_RED if i % 2 == 0 else FLAME, "alpha": 0.95})
	# Muzzle blast: fire bursting sideways off the mouth in a disc square to the barrel.
	var side := along.cross(Vector3.UP).normalized()
	var over := side.cross(along).normalized()
	var n_5: int = int(FxScript.count(26.0, density))
	for i in range(n_5):
		var theta = TAU * i / n_5
		var out: Vector3 = side * cos(theta) + over * sin(theta)
		_puff(sim, "fire", mouth, out * FxScript.between(rand, 1.8, 3.6) + along * FxScript.between(rand, 0.2, 1.4), FIRE_SEC, FxScript.between(rand, 0.3, 0.55), FxScript.between(rand, 0.18, 0.28) * size,
			{"grow": 1.8, "drag": 4.0, "color": FLAME, "colorEnd": EMBER_END, "alpha": 0.8})
	# Smoke rolling out of the mouth, then a thread of it off the hot bore for seconds after.
	var n_6: int = int(FxScript.count(26.0, density))
	for i in range(n_6):
		var theta = TAU * i / n_6
		var out: Vector3 = side * cos(theta) + over * sin(theta)
		_puff(sim, "smoke", mouth, out * FxScript.between(rand, 0.8, 1.7) + along * FxScript.between(rand, 0.8, 3.2), FIRE_SEC + 0.05, FxScript.between(rand, 1.6, 2.5), FxScript.between(rand, 0.16, 0.24) * size,
			{"grow": 2.8, "drag": 2.4, "gravity": -0.25, "color": SMOKE_DARK, "colorEnd": SMOKE_LIGHT, "alpha": 0.6})
	var n_7: int = int(FxScript.count(22.0, density))
	for i in range(n_7):
		var at = FIRE_SEC + 0.5 + i * 0.1
		_puff(sim, "smoke", _mouth(shot, at), Vector3(FxScript.between(rand, -0.06, 0.06), FxScript.between(rand, 0.35, 0.55), FxScript.between(rand, -0.06, 0.06)), at, FxScript.between(rand, 1.2, 1.8), 0.07 * size,
			{"grow": 3.0, "drag": 0.4, "color": SMOKE_DARK, "colorEnd": SMOKE_LIGHT, "alpha": 0.45})
	# Sparks spat out ahead of the smoke.
	var n_8: int = int(FxScript.count(34.0, density))
	for i in range(n_8):
		_puff(sim, "spark", mouth, along * FxScript.between(rand, 2.0, 7.0) + _scatter(rand, 1.8), FIRE_SEC + FxScript.between(rand, 0.0, 0.06), FxScript.between(rand, 0.6, 1.1), 0.045,
			{"grow": 0.4, "gravity": 8.0, "drag": 1.0, "restitution": 0.35, "collides": true, "color": CORE, "colorEnd": SIEGE_RED})
	# The recoil driving the gun into its footing: dust and grit thrown out behind it.
	var back := -Vector3(along.x, 0.0, along.z).normalized()
	var n_9: int = int(FxScript.count(34.0, density))
	for i in range(n_9):
		var way: Vector3 = back.rotated(Vector3.UP, FxScript.between(rand, -1.5, 1.5))
		_puff(sim, "smoke", way * 0.42 * size + Vector3.UP * 0.05, way * FxScript.between(rand, 1.4, 3.2) + Vector3.UP * FxScript.between(rand, 0.1, 0.7), FIRE_SEC + 0.03, FxScript.between(rand, 1.0, 1.7), FxScript.between(rand, 0.1, 0.17),
			{"grow": 3.0, "drag": 3.2, "color": DUST, "colorEnd": SMOKE_LIGHT, "alpha": 0.6})
	var n_10: int = int(FxScript.count(14.0, density))
	for i in range(n_10):
		var way: Vector3 = back.rotated(Vector3.UP, FxScript.between(rand, -1.2, 1.2))
		_puff(sim, "debris", way * 0.4 * size + Vector3.UP * 0.06, way * FxScript.between(rand, 0.8, 2.2) + Vector3.UP * FxScript.between(rand, 1.2, 2.8), FIRE_SEC + 0.03, FxScript.between(rand, 1.0, 1.5), FxScript.between(rand, 0.02, 0.045),
			{"gravity": 9.0, "restitution": 0.3, "color": DUST, "collides": true})


## Fire and smoke shed along the shell's path, each puff where the shell was then.
static func emit_shell_trail(sim, rand, density, shot: Dictionary):
	var path := WorldbreakerGun.flight(shot["to"], _size(shot), bool(shot.get("arrives", true)))
	var n: int = int(FxScript.count(70.0, density))
	for i in range(n):
		# Bunched up at the start, where the camera is.
		var sec: float = pow((i + 0.5) / n, 1.5) * float(path["seconds"])
		var at := WorldbreakerGun.shell_at(path, sec)
		var with: Vector3 = WorldbreakerGun.shell_heading(path, sec) * 0.8
		_puff(sim, "fire", at, with + _scatter(rand, 0.15), FIRE_SEC + sec, FxScript.between(rand, 0.16, 0.3), FxScript.between(rand, 0.12, 0.2),
			{"grow": 0.4, "drag": 2.0, "color": FLAME, "colorEnd": EMBER_END, "alpha": 0.8})
		_puff(sim, "smoke", at, _scatter(rand, 0.12), FIRE_SEC + sec + 0.03, FxScript.between(rand, 1.0, 1.7), 0.09,
			{"grow": 3.0, "drag": 1.4, "color": SMOKE_DARK, "colorEnd": SMOKE_LIGHT, "alpha": 0.5})


static func _puff(sim, kind: String, at: Vector3, velocity: Vector3, delay: float, life: float, size: float, more: Dictionary) -> void:
	var spawn := {"kind": kind, "x": at.x, "y": at.y, "z": at.z, "vx": velocity.x, "vy": velocity.y, "vz": velocity.z, "delay": delay, "life": life, "size": size, "collides": false}
	spawn.merge(more, true)
	sim.emit(spawn)


static func _scatter(rand, reach: float) -> Vector3:
	return Vector3(FxScript.between(rand, -reach, reach), FxScript.between(rand, -reach, reach), FxScript.between(rand, -reach, reach))


static func _size(shot: Dictionary) -> float:
	return float(shot.get("scale", 1.0))


static func _yaw(shot: Dictionary) -> float:
	var to: Vector3 = shot.get("to", Vector3.ZERO)
	return WorldbreakerGun.yaw_to(Vector2(to.x, to.z))


## The mouth of the barrel `sec` into the shot.
static func _mouth(shot: Dictionary, sec: float) -> Vector3:
	return _muzzle(shot, sec)[0] * _size(shot)


## [mouth, direction]; a gun that does not move keeps the pose the map draws.
static func _muzzle(shot: Dictionary, sec: float) -> Array:
	if bool(shot.get("still", not shot.has("to"))):
		return WorldbreakerGun.muzzle(0.0, 0.0)
	return WorldbreakerGun.muzzle(sec * 1000.0, _yaw(shot))


## Thin rings only: the ground is lit by the gun's own light (FxWorldbreakerGun), never by flat discs.
const MARKS := [
	{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": 0.2, "durationSec": FIRE_SEC - 0.2, "radius": 0.45, "fromRadius": 2.2, "color": AETHER, "alpha": 0.35, "width": 0.05},
	{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": FIRE_SEC, "durationSec": 0.5, "radius": 6.0, "color": CORE, "alpha": 0.5, "width": 0.18}
]


static func sovereign_siege_engine_charge_fx(sim, rand, density, shot := {}):
	emit_charge_streams(sim, rand, density, shot)
	emit_firing(sim, rand, density, shot)
	if shot.has("to") and not bool(shot.get("still", false)):
		emit_shell_trail(sim, rand, density, shot)
	return MARKS.duplicate()
