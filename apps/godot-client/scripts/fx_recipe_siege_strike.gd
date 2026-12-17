class_name FxRecipeSiegeStrike
extends RefCounted
## Port of packages/client/src/client-fx-physics/ability-recipes/fx-sovereign-siege-engine-strike.ts (fx script recipe).


# Sovereign Siege Engine Strike landing on its target
# (sovereignSiegeEngineStrikeFxQueue). The heaviest hit in the game, scripted
# as one timeline:
#
#   1. a thin red targeting lance flickers down onto the tile;
#   2. a searing white-hot projectile slams in along it, trailing fire and smoke;
#   3. impact: a white flash, three staggered shockwave rings, a towering
#      fireball, a ground-hugging dust skirt racing outward, a storm of
#      bouncing sparks, and boulders (some still burning) thrown 2-3 tiles
#      that crash, bounce and tumble to rest;
#   4. aftermath: a dark smoke pillar climbs and spreads while embers drift
#      up out of the crater.

const IMPACT_SEC := 0.62
const LANCE_TOP := 7.0
const METEOR_FLIGHT_SEC := 0.36
const METEOR_HEIGHT := 7.5
const METEOR_SIDE := 2.6

const HOT_WHITE := Color(1.0, 0.97, 0.88)
const SIEGE_RED := Color(1.0, 0.33, 0.2)
const FLAME := Color(1.0, 0.62, 0.22)
const EMBER_END := Color(0.4, 0.06, 0.02)
const ROCK := Color(0.5, 0.44, 0.37)
const ROCK_DARK := Color(0.24, 0.21, 0.18)
const SCORCHED := Color(0.16, 0.12, 0.1)
const SMOKE_DARK := Color(0.12, 0.11, 0.1)
const SMOKE_LIGHT := Color(0.4, 0.38, 0.35)
const DUST := Color(0.6, 0.53, 0.42)

const GRAVITY := 9.0
const BOULDER_DRAG := 0.25


static func emit_targeting_lance(sim, rand, density):
	# A column of thin red motes that lights from the sky down to the tile,
	# flickering until the strike arrives.
	var n = FxScript.count(40.0, density)
	for i in range(int(n)):
		var f = float(i) / maxf(1.0, n - 1.0)
		var y = LANCE_TOP * (1.0 - f)
		sim.emit({
			"kind": "fire",
			"x": FxScript.between(rand, -0.03, 0.03),
			"y": y,
			"z": FxScript.between(rand, -0.03, 0.03),
			"vx": 0.0,
			"vy": 0.0,
			"vz": 0.0,
			"delay": 0.04 + f * 0.18,
			"life": IMPACT_SEC - (0.04 + f * 0.18) + FxScript.between(rand, 0.0, 0.08),
			"size": FxScript.between(rand, 0.09, 0.13),
			"grow": 0.6,
			"color": FxScript.mix(SIEGE_RED, HOT_WHITE, 0.15),
			"colorEnd": FxScript.mix(SIEGE_RED, EMBER_END, 0.3),
			"alpha": 0.8,
			"collides": false
		})
	# Heat sparks spitting off the lance's foot while it locks on.
	var m_1: int = int(FxScript.count(10.0, density))
	for i in range(m_1):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var speed = FxScript.between(rand, 0.8, 1.8)
		sim.emit({
			"kind": "spark",
			"x": 0.0,
			"y": 0.05,
			"z": 0.0,
			"vx": cos(theta) * speed,
			"vy": FxScript.between(rand, 0.8, 1.6),
			"vz": sin(theta) * speed,
			"delay": FxScript.between(rand, 0.15, IMPACT_SEC - 0.1),
			"life": FxScript.between(rand, 0.3, 0.5),
			"size": 0.04,
			"grow": 0.5,
			"gravity": 6.0,
			"drag": 1.0,
			"restitution": 0.3,
			"collides": true,
			"color": HOT_WHITE,
			"colorEnd": SIEGE_RED
		})


static func emit_meteor(sim, rand, density):
	var angle = FxScript.between(rand, 0.0, PI * 2.0)
	var startX = cos(angle) * METEOR_SIDE
	var startZ = sin(angle) * METEOR_SIDE
	var launchAt = IMPACT_SEC - METEOR_FLIGHT_SEC
	var vx = -startX / METEOR_FLIGHT_SEC
	var vy = -METEOR_HEIGHT / METEOR_FLIGHT_SEC
	var vz = -startZ / METEOR_FLIGHT_SEC
	sim.emit({"kind": "fire", "x": startX, "y": METEOR_HEIGHT, "z": startZ, "vx": vx, "vy": vy, "vz": vz, "delay": launchAt, "life": METEOR_FLIGHT_SEC, "size": 0.26, "color": HOT_WHITE, "colorEnd": FLAME, "alpha": 1.0, "collides": false})
	sim.emit({"kind": "fire", "x": startX, "y": METEOR_HEIGHT, "z": startZ, "vx": vx, "vy": vy, "vz": vz, "delay": launchAt, "life": METEOR_FLIGHT_SEC, "size": 0.5, "color": FLAME, "colorEnd": SIEGE_RED, "alpha": 0.45, "collides": false})
	# Fire and smoke shed along the path: each puff appears where the projectile
	# was at that moment and lingers behind it.
	var trail = FxScript.count(14.0, density)
	for i in range(int(trail)):
		var f = (i + 0.5) / trail
		var t = METEOR_FLIGHT_SEC * f
		var px = startX + vx * t
		var py = METEOR_HEIGHT + vy * t
		var pz = startZ + vz * t
		sim.emit({
			"kind": "fire",
			"x": px,
			"y": py,
			"z": pz,
			"vx": FxScript.between(rand, -0.2, 0.2),
			"vy": FxScript.between(rand, -0.1, 0.3),
			"vz": FxScript.between(rand, -0.2, 0.2),
			"delay": launchAt + t,
			"life": FxScript.between(rand, 0.22, 0.34),
			"size": FxScript.between(rand, 0.16, 0.22),
			"grow": 0.4,
			"drag": 2.0,
			"color": FLAME,
			"colorEnd": EMBER_END,
			"alpha": 0.7,
			"collides": false
		})
		sim.emit({
			"kind": "smoke",
			"x": px,
			"y": py,
			"z": pz,
			"vx": FxScript.between(rand, -0.08, 0.08),
			"vy": 0.15,
			"vz": FxScript.between(rand, -0.08, 0.08),
			"delay": launchAt + t + 0.03,
			"life": FxScript.between(rand, 0.9, 1.3),
			"size": 0.12,
			"grow": 3.2,
			"drag": 1.4,
			"color": SMOKE_DARK,
			"colorEnd": SMOKE_LIGHT,
			"alpha": 0.5,
			"collides": false
		})


static func emit_fireball(sim, rand, density):
	# Core blast: big hot blobs bursting outward and up.
	var n_2: int = int(FxScript.count(14.0, density))
	for i in range(n_2):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var out = FxScript.between(rand, 0.6, 1.6)
		sim.emit({
			"kind": "fire",
			"x": FxScript.between(rand, -0.12, 0.12),
			"y": 0.15,
			"z": FxScript.between(rand, -0.12, 0.12),
			"vx": cos(theta) * out,
			"vy": FxScript.between(rand, 0.8, 2.2),
			"vz": sin(theta) * out,
			"delay": IMPACT_SEC + i * 0.015,
			"life": FxScript.between(rand, 0.75, 1.15),
			"size": FxScript.between(rand, 0.42, 0.6),
			"grow": 2.4,
			"drag": 2.6,
			"gravity": -1.0,
			"color": (HOT_WHITE if i < 4.0 else FLAME),
			"colorEnd": FxScript.mix(SIEGE_RED, EMBER_END, 0.6),
			"alpha": 0.7
		})
	# Rising head: slower blobs that climb the pillar like a mushroom cap.
	var n_3: int = int(FxScript.count(8.0, density))
	for i in range(n_3):
		sim.emit({
			"kind": "fire",
			"x": FxScript.between(rand, -0.2, 0.2),
			"y": 0.4,
			"z": FxScript.between(rand, -0.2, 0.2),
			"vx": FxScript.between(rand, -0.3, 0.3),
			"vy": FxScript.between(rand, 2.4, 3.4),
			"vz": FxScript.between(rand, -0.3, 0.3),
			"delay": IMPACT_SEC + 0.06 + i * 0.03,
			"life": FxScript.between(rand, 1.0, 1.4),
			"size": FxScript.between(rand, 0.36, 0.5),
			"grow": 2.2,
			"drag": 1.8,
			"gravity": -0.6,
			"color": FLAME,
			"colorEnd": EMBER_END,
			"alpha": 0.6
		})


static func emit_spark_storm(sim, rand, density):
	var n_4: int = int(FxScript.count(64.0, density))
	for i in range(n_4):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var speed = FxScript.between(rand, 3.4, 7.5)
		var up = FxScript.between(rand, 0.25, 0.95)
		sim.emit({
			"kind": "spark",
			"x": 0.0,
			"y": 0.1,
			"z": 0.0,
			"vx": cos(theta) * speed * (1.0 - up * 0.5),
			"vy": speed * up,
			"vz": sin(theta) * speed * (1.0 - up * 0.5),
			"delay": IMPACT_SEC + FxScript.between(rand, 0.0, 0.08),
			"life": FxScript.between(rand, 0.6, 1.3),
			"size": FxScript.between(rand, 0.05, 0.08),
			"grow": 0.4,
			"gravity": 8.0,
			"drag": 1.1,
			"restitution": 0.35,
			"friction": 0.4,
			"collides": true,
			"color": HOT_WHITE,
			"colorEnd": SIEGE_RED
		})

## Seconds a ballistic body launched upward at `vy` takes to come back to the ground (drag ignored). 

static func airtime(vy, y0):
	return (vy + sqrt(vy * vy + 2.0 * GRAVITY * y0)) / GRAVITY


static func emit_boulders(sim, rand, density):
	# Heavy chunks flung 2-3 tiles. A few are still burning: a fire particle
	# launched with the boulder's exact velocity, gravity and drag rides the
	# same arc and burns out just before the boulder lands.
	var n_5: int = int(FxScript.count(24.0, density))
	for i in range(n_5):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var outward = FxScript.between(rand, 1.3, 2.6)
		var vy = FxScript.between(rand, 4.0, 6.0)
		var vx = cos(theta) * outward
		var vz = sin(theta) * outward
		var delay = IMPACT_SEC + FxScript.between(rand, 0.0, 0.05)
		var y = 0.15
		sim.emit({
			"kind": "debris",
			"x": cos(theta) * 0.15,
			"y": y,
			"z": sin(theta) * 0.15,
			"vx": vx,
			"vy": vy,
			"vz": vz,
			"delay": delay,
			"life": FxScript.between(rand, 2.8, 3.6),
			"size": FxScript.between(rand, 0.1, 0.18),
			"gravity": GRAVITY,
			"drag": BOULDER_DRAG,
			"restitution": FxScript.between(rand, 0.22, 0.4),
			"friction": 0.4,
			"spin": FxScript.between(rand, -10.0, 10.0),
			"color": FxScript.mix(ROCK, (SCORCHED if rand.randf() < 0.4 else ROCK_DARK), rand.randf()),
			"collides": true
		})
		if i % 3 == 0.0:
			sim.emit({
				"kind": "fire",
				"x": cos(theta) * 0.15,
				"y": y,
				"z": sin(theta) * 0.15,
				"vx": vx,
				"vy": vy,
				"vz": vz,
				"delay": delay,
				"life": airtime(vy, y) * 0.85,
				"size": 0.13,
				"grow": 0.5,
				"gravity": GRAVITY,
				"drag": BOULDER_DRAG,
				"color": FLAME,
				"colorEnd": SIEGE_RED,
				"alpha": 0.85,
				"collides": false
			})
	# Gravel: smaller, faster, lower spray.
	var n_6: int = int(FxScript.count(30.0, density))
	for i in range(n_6):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var outward = FxScript.between(rand, 1.5, 3.4)
		sim.emit({
			"kind": "debris",
			"x": 0.0,
			"y": 0.1,
			"z": 0.0,
			"vx": cos(theta) * outward,
			"vy": FxScript.between(rand, 2.2, 4.4),
			"vz": sin(theta) * outward,
			"delay": IMPACT_SEC + FxScript.between(rand, 0.0, 0.06),
			"life": FxScript.between(rand, 2.0, 2.8),
			"size": FxScript.between(rand, 0.05, 0.08),
			"gravity": GRAVITY,
			"drag": 0.4,
			"restitution": FxScript.between(rand, 0.25, 0.45),
			"friction": 0.35,
			"spin": FxScript.between(rand, -16.0, 16.0),
			"color": FxScript.mix(ROCK, ROCK_DARK, rand.randf()),
			"collides": true
		})


static func emit_dust_skirt(sim, rand, density):
	# The blast wave shoving dust out along the ground.
	var n_7: int = int(FxScript.count(26.0, density))
	for i in range(n_7):
		var theta = (float(i) / n_7) * PI * 2.0 + FxScript.between(rand, -0.12, 0.12)
		var speed = FxScript.between(rand, 3.6, 5.2)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * 0.3,
			"y": 0.12,
			"z": sin(theta) * 0.3,
			"vx": cos(theta) * speed,
			"vy": FxScript.between(rand, 0.15, 0.5),
			"vz": sin(theta) * speed,
			"delay": IMPACT_SEC + 0.03,
			"life": FxScript.between(rand, 1.8, 2.6),
			"size": FxScript.between(rand, 0.24, 0.32),
			"grow": 3.0,
			"drag": 2.4,
			"gravity": -0.05,
			"color": DUST,
			"colorEnd": FxScript.mix(DUST, SMOKE_LIGHT, 0.6),
			"alpha": 0.72,
			"collides": false
		})


static func emit_smoke_pillar(sim, rand, density):
	var n_8: int = int(FxScript.count(30.0, density))
	for i in range(n_8):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var spread = FxScript.between(rand, 0.1, 0.6)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * spread * 0.6,
			"y": 0.2,
			"z": sin(theta) * spread * 0.6,
			"vx": cos(theta) * spread,
			"vy": FxScript.between(rand, 0.9, 2.0),
			"vz": sin(theta) * spread,
			"delay": IMPACT_SEC + 0.1 + i * 0.05,
			"life": FxScript.between(rand, 3.0, 4.2),
			"size": FxScript.between(rand, 0.32, 0.44),
			"grow": 3.2,
			"drag": 0.7,
			"gravity": -0.2,
			"color": SMOKE_DARK,
			"colorEnd": SMOKE_LIGHT,
			"alpha": 0.8,
			"collides": false
		})
	# Embers drifting up out of the crater while the smoke climbs.
	var n_9: int = int(FxScript.count(22.0, density))
	for i in range(n_9):
		sim.emit({
			"kind": "spark",
			"x": FxScript.between(rand, -0.4, 0.4),
			"y": 0.08,
			"z": FxScript.between(rand, -0.4, 0.4),
			"vx": FxScript.between(rand, -0.25, 0.25),
			"vy": FxScript.between(rand, 0.4, 1.1),
			"vz": FxScript.between(rand, -0.25, 0.25),
			"delay": IMPACT_SEC + 0.4 + FxScript.between(rand, 0.0, 1.8),
			"life": FxScript.between(rand, 0.9, 1.6),
			"size": FxScript.between(rand, 0.035, 0.055),
			"grow": 0.4,
			"gravity": -0.3,
			"drag": 0.8,
			"color": FLAME,
			"colorEnd": EMBER_END,
			"collides": false
		})

const MARKS := [
	{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": 0.12, "durationSec": IMPACT_SEC - 0.1, "radius": 0.35, "color": SIEGE_RED, "alpha": 0.5},
	{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": IMPACT_SEC, "durationSec": 0.35, "radius": 1.8, "color": HOT_WHITE, "alpha": 0.8},
	{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": IMPACT_SEC + 0.05, "durationSec": 1.1, "radius": 1.3, "color": FLAME, "alpha": 0.7},
	{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": IMPACT_SEC, "durationSec": 0.7, "radius": 2.4, "color": HOT_WHITE, "alpha": 0.95},
	{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": IMPACT_SEC + 0.12, "durationSec": 1.1, "radius": 3.6, "color": SIEGE_RED, "alpha": 0.85},
	{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": IMPACT_SEC + 0.3, "durationSec": 1.6, "radius": 4.8, "color": DUST, "alpha": 0.6}
]


static func sovereign_siege_engine_strike_fx(sim, rand, density):
	emit_targeting_lance(sim, rand, density)
	emit_meteor(sim, rand, density)
	emit_fireball(sim, rand, density)
	emit_spark_storm(sim, rand, density)
	emit_boulders(sim, rand, density)
	emit_dust_skirt(sim, rand, density)
	emit_smoke_pillar(sim, rand, density)
	return MARKS.duplicate()

