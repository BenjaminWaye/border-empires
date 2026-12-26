class_name FxRecipeWorldbreakerBlast
extends RefCounted
## The Worldbreaker Shot's impact at planet scale (owner, 2026-12-24: "this
## blows up part of a planet, the effect should be massive"). Everything is
## volume, nothing a flat disc: a fireball swelling out of the crater, a
## burning stem climbing into a mushroom cloud that spreads over the land, a
## wall of dust and rock racing out along the ground, a curtain of ejecta
## thrown up to ten tiles that rains down still burning, and smoke and
## embers rising off the crater long after (the crater itself is cut into
## the ground: CraterGround). The real light of it is FxWorldbreakerLight.

const IMPACT_SEC := WorldbreakerTimeline.IMPACT_SEC
const HOT_WHITE := Color(1.0, 0.97, 0.88)
const FLAME := Color(1.0, 0.58, 0.2)
const DEEP_RED := Color(0.85, 0.2, 0.08)
const EMBER_END := Color(0.35, 0.05, 0.02)
const ROCK := Color(0.5, 0.44, 0.37)
const ROCK_DARK := Color(0.22, 0.19, 0.16)
const SCORCHED := Color(0.13, 0.1, 0.08)
const SMOKE_BLACK := Color(0.07, 0.065, 0.06)
const SMOKE_DARK := Color(0.16, 0.14, 0.13)
const SMOKE_GREY := Color(0.42, 0.39, 0.36)
const DUST := Color(0.62, 0.55, 0.44)
const GRAVITY := 9.0
## Where the mushroom cloud's cap spreads, in tiles over the ground.
const CAP_HEIGHT := 6.5


static func emit(sim, rand, density) -> void:
	emit_fireball(sim, rand, density)
	emit_mushroom(sim, rand, density)
	emit_dust_wall(sim, rand, density)
	emit_ejecta(sim, rand, density)
	emit_aftermath(sim, rand, density)


static func emit_fireball(sim, rand, density) -> void:
	# The first instant: white-hot blobs swelling out of the whole crater.
	for i in range(int(FxScript.count(42.0, density))):
		var theta = FxScript.between(rand, 0.0, TAU)
		var out = FxScript.between(rand, 1.0, 3.2)
		sim.emit({
			"kind": "fire",
			"x": FxScript.between(rand, -0.6, 0.6), "y": 0.3, "z": FxScript.between(rand, -0.6, 0.6),
			"vx": cos(theta) * out, "vy": FxScript.between(rand, 1.4, 4.2), "vz": sin(theta) * out,
			"delay": IMPACT_SEC + i * 0.008,
			"life": FxScript.between(rand, 1.2, 2.0),
			"size": FxScript.between(rand, 0.4, 0.65), "grow": 2.2,
			"drag": 2.2, "gravity": -1.2,
			"color": HOT_WHITE if i < 6 else FLAME,
			"colorEnd": FxScript.mix(DEEP_RED, EMBER_END, 0.5),
			"alpha": 0.45, "collides": false
		})


static func emit_mushroom(sim, rand, density) -> void:
	# The stem: fire boiling straight up, black smoke rolling up round it.
	for i in range(int(FxScript.count(34.0, density))):
		sim.emit({
			"kind": "fire",
			"x": FxScript.between(rand, -0.5, 0.5), "y": 0.6, "z": FxScript.between(rand, -0.5, 0.5),
			"vx": FxScript.between(rand, -0.3, 0.3), "vy": FxScript.between(rand, 4.5, 6.5), "vz": FxScript.between(rand, -0.3, 0.3),
			"delay": IMPACT_SEC + 0.08 + i * 0.02,
			"life": FxScript.between(rand, 1.3, 1.9),
			"size": FxScript.between(rand, 0.35, 0.5), "grow": 2.0,
			"drag": 0.9, "gravity": -0.6,
			"color": FLAME, "colorEnd": EMBER_END,
			"alpha": 0.4, "collides": false
		})
	for i in range(int(FxScript.count(40.0, density))):
		var theta = FxScript.between(rand, 0.0, TAU)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * 0.6, "y": 0.5, "z": sin(theta) * 0.6,
			"vx": cos(theta) * 0.3, "vy": FxScript.between(rand, 2.6, 4.6), "vz": sin(theta) * 0.3,
			"delay": IMPACT_SEC + 0.25 + i * 0.05,
			"life": FxScript.between(rand, 6.0, 8.5),
			"size": FxScript.between(rand, 0.6, 0.85), "grow": 3.2,
			"drag": 0.75, "gravity": -0.35,
			"color": SMOKE_BLACK, "colorEnd": SMOKE_DARK,
			"alpha": 0.88, "collides": false
		})
	# The cap: lit orange from below while the fire climbs, then a dark
	# cloud spreading out over the land.
	for i in range(int(FxScript.count(64.0, density))):
		var theta = FxScript.between(rand, 0.0, TAU)
		var spread = FxScript.between(rand, 0.4, 1.0)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * spread, "y": CAP_HEIGHT + FxScript.between(rand, -0.6, 0.6), "z": sin(theta) * spread,
			"vx": cos(theta) * spread * FxScript.between(rand, 2.0, 3.4), "vy": FxScript.between(rand, 0.2, 0.9), "vz": sin(theta) * spread * FxScript.between(rand, 2.0, 3.4),
			"delay": IMPACT_SEC + FxScript.between(rand, 0.7, 1.5),
			"life": FxScript.between(rand, 7.0, 10.0),
			"size": FxScript.between(rand, 0.9, 1.3), "grow": 3.4,
			"drag": 0.55, "gravity": -0.05,
			"color": FxScript.mix(FLAME, SMOKE_DARK, FxScript.between(rand, 0.55, 0.8)), "colorEnd": SMOKE_GREY,
			"alpha": 0.9, "collides": false
		})
	for i in range(int(FxScript.count(16.0, density))):
		var theta = FxScript.between(rand, 0.0, TAU)
		sim.emit({
			"kind": "fire",
			"x": cos(theta) * 0.8, "y": CAP_HEIGHT - 0.5, "z": sin(theta) * 0.8,
			"vx": cos(theta) * 1.8, "vy": 0.3, "vz": sin(theta) * 1.8,
			"delay": IMPACT_SEC + FxScript.between(rand, 0.7, 1.1),
			"life": FxScript.between(rand, 1.2, 1.8),
			"size": FxScript.between(rand, 0.6, 0.8), "grow": 1.8,
			"drag": 1.0,
			"color": FLAME, "colorEnd": EMBER_END,
			"alpha": 0.25, "collides": false
		})


static func emit_dust_wall(sim, rand, density) -> void:
	# The blast wave: two walls of dust and grit racing out along the
	# ground, slowing as they spread, swallowing the land round the crater.
	for wave in range(2):
		var n := int(FxScript.count(70.0 if wave == 0 else 50.0, density))
		for i in range(n):
			var theta = (float(i) / n) * TAU + FxScript.between(rand, -0.08, 0.08)
			var speed = FxScript.between(rand, 7.0, 10.0) * (1.0 if wave == 0 else 0.7)
			sim.emit({
				"kind": "smoke",
				"x": cos(theta) * 1.6, "y": FxScript.between(rand, 0.15, 0.5), "z": sin(theta) * 1.6,
				"vx": cos(theta) * speed, "vy": FxScript.between(rand, 0.2, 0.9), "vz": sin(theta) * speed,
				"delay": IMPACT_SEC + 0.04 + wave * 0.35,
				"life": FxScript.between(rand, 2.6, 4.0),
				"size": FxScript.between(rand, 0.35, 0.55), "grow": 3.6,
				"drag": 1.15, "gravity": -0.08,
				"color": DUST if wave == 0 else FxScript.mix(DUST, SMOKE_DARK, 0.45), "colorEnd": FxScript.mix(DUST, SMOKE_GREY, 0.6),
				"alpha": 0.55, "collides": false
			})


static func emit_ejecta(sim, rand, density) -> void:
	# The planet's crust thrown out of the hole: rock flung 3-10 tiles on
	# high arcs, a third of it still burning, landing in a ring round the rim.
	for i in range(int(FxScript.count(90.0, density))):
		var theta = FxScript.between(rand, 0.0, TAU)
		var pitch = FxScript.between(rand, 0.75, 1.2)
		var speed = FxScript.between(rand, 6.0, 10.5)
		var big = rand.randf() < 0.22
		var vx = cos(theta) * cos(pitch) * speed
		var vy = sin(pitch) * speed
		var vz = sin(theta) * cos(pitch) * speed
		var at = IMPACT_SEC + FxScript.between(rand, 0.0, 0.12)
		var life = FxScript.between(rand, 3.0, 4.2)
		sim.emit({
			"kind": "debris",
			"x": cos(theta) * 1.0, "y": 0.3, "z": sin(theta) * 1.0,
			"vx": vx, "vy": vy, "vz": vz,
			"delay": at, "life": life,
			"size": FxScript.between(rand, 0.09, 0.15) if big else FxScript.between(rand, 0.03, 0.07),
			"gravity": GRAVITY, "drag": 0.15,
			"restitution": FxScript.between(rand, 0.15, 0.35), "friction": 0.5,
			"spin": FxScript.between(rand, -12.0, 12.0),
			"color": FxScript.mix(ROCK, SCORCHED if rand.randf() < 0.5 else ROCK_DARK, rand.randf()),
			"collides": true
		})
		if rand.randf() < 0.34:
			# A fire riding the same arc: it burns out just before the rock lands.
			sim.emit({
				"kind": "fire",
				"x": cos(theta) * 1.0, "y": 0.3, "z": sin(theta) * 1.0,
				"vx": vx, "vy": vy, "vz": vz,
				"delay": at, "life": 2.0 * vy / GRAVITY * 0.9,
				"size": FxScript.between(rand, 0.1, 0.16), "grow": 1.0,
				"gravity": GRAVITY, "drag": 0.15,
				"color": FLAME, "colorEnd": DEEP_RED,
				"alpha": 0.85, "collides": false
			})


static func emit_aftermath(sim, rand, density) -> void:
	# Long after: smoke pouring up off the crater floor and embers lifting
	# out of it, while the cloud overhead drifts and thins.
	for i in range(int(FxScript.count(44.0, density))):
		var theta = FxScript.between(rand, 0.0, TAU)
		var spread = FxScript.between(rand, 0.0, 1.4)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * spread, "y": 0.2, "z": sin(theta) * spread,
			"vx": FxScript.between(rand, -0.2, 0.2), "vy": FxScript.between(rand, 1.0, 2.0), "vz": FxScript.between(rand, -0.2, 0.2),
			"delay": IMPACT_SEC + 2.0 + i * 0.2,
			"life": FxScript.between(rand, 5.0, 7.0),
			"size": FxScript.between(rand, 0.45, 0.65), "grow": 3.6,
			"drag": 0.6, "gravity": -0.2,
			"color": SMOKE_BLACK, "colorEnd": SMOKE_GREY,
			"alpha": 0.8, "collides": false
		})
	for i in range(int(FxScript.count(56.0, density))):
		var theta = FxScript.between(rand, 0.0, TAU)
		var spread = FxScript.between(rand, 0.0, 1.6)
		sim.emit({
			"kind": "spark",
			"x": cos(theta) * spread, "y": 0.1, "z": sin(theta) * spread,
			"vx": FxScript.between(rand, -0.3, 0.3), "vy": FxScript.between(rand, 0.6, 1.6), "vz": FxScript.between(rand, -0.3, 0.3),
			"delay": IMPACT_SEC + 0.6 + FxScript.between(rand, 0.0, 9.0),
			"life": FxScript.between(rand, 1.2, 2.2),
			"size": FxScript.between(rand, 0.04, 0.07), "grow": 0.4,
			"gravity": -0.3, "drag": 0.8,
			"color": FLAME, "colorEnd": EMBER_END,
			"collides": false
		})
