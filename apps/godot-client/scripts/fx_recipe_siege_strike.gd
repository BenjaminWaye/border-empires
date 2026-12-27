class_name FxRecipeSiegeStrike
extends RefCounted
## Port of packages/client/src/client-fx-physics/ability-recipes/fx-sovereign-siege-engine-strike.ts (fx script recipe).


# Worldbreaker Shot (Sovereign Siege Engine Strike) landing on its target,
# second act of the shot: the engine's charge and firing play at the engine
# (FxRecipeSiegeCharge), both on WorldbreakerTimeline. The heaviest hit in the game:
#
#   1. while the engine charges, a red targeting lance locks onto the tile,
#      flickering harder as the shot nears;
#   2. a searing white-hot shell falls out of the sky along it, trailing fire and smoke;
#   3. impact: a blinding instant and its shock front, blasts tearing up the
#      whole 3x3 (FxRecipeWorldbreakerCrater), a storm of bouncing sparks,
#      boulders, and the planet-scale blast (FxRecipeWorldbreakerBlast): a
#      fireball, a mushroom cloud, a wall of dust racing out along the ground
#      and ejecta raining down up to ten tiles off;
#   4. aftermath: smoke pouring off the crater and embers lifting out of it.

const IMPACT_SEC := WorldbreakerTimeline.IMPACT_SEC
const LANCE_START_SEC := minf(0.5, WorldbreakerTimeline.CHARGE_SEC * 0.2)
const LANCE_TOP := 16.0
## The shell's last stretch, out of the sky; a near one is drawn all the way from the gun instead.
const METEOR_FLIGHT_SEC := 0.5
const METEOR_HEIGHT := 18.0
const METEOR_SIDE := 4.0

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
			"delay": LANCE_START_SEC + f * 0.3,
			"life": IMPACT_SEC - (LANCE_START_SEC + f * 0.3) + FxScript.between(rand, 0.0, 0.08),
			"size": FxScript.between(rand, 0.09, 0.13),
			"grow": 0.6,
			"color": FxScript.mix(SIEGE_RED, HOT_WHITE, 0.15),
			"colorEnd": FxScript.mix(SIEGE_RED, EMBER_END, 0.3),
			"alpha": 0.8,
			"collides": false
		})
	# Heat sparks spitting off the lance's foot while it locks on.
	var m_1: int = int(FxScript.count(22.0, density))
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
			"delay": FxScript.between(rand, LANCE_START_SEC + 0.3, IMPACT_SEC - 0.1),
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


static func emit_meteor(sim, rand, density, from := Vector2.ZERO):
	var angle = from.angle() if from != Vector2.ZERO else FxScript.between(rand, 0.0, PI * 2.0)
	var startX = cos(angle) * METEOR_SIDE
	var startZ = sin(angle) * METEOR_SIDE
	var launchAt = IMPACT_SEC - METEOR_FLIGHT_SEC
	var vx = -startX / METEOR_FLIGHT_SEC
	var vy = -METEOR_HEIGHT / METEOR_FLIGHT_SEC
	var vz = -startZ / METEOR_FLIGHT_SEC
	sim.emit({"kind": "fire", "x": startX, "y": METEOR_HEIGHT, "z": startZ, "vx": vx, "vy": vy, "vz": vz, "delay": launchAt, "life": METEOR_FLIGHT_SEC, "size": 0.55, "color": HOT_WHITE, "colorEnd": FLAME, "alpha": 1.0, "collides": false})
	sim.emit({"kind": "fire", "x": startX, "y": METEOR_HEIGHT, "z": startZ, "vx": vx, "vy": vy, "vz": vz, "delay": launchAt, "life": METEOR_FLIGHT_SEC, "size": 1.2, "color": FLAME, "colorEnd": SIEGE_RED, "alpha": 0.45, "collides": false})
	# Fire and smoke shed along the path: each puff appears where the projectile
	# was at that moment and lingers behind it.
	var trail = FxScript.count(26.0, density)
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
			"size": FxScript.between(rand, 0.32, 0.46),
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
			"size": 0.3,
			"grow": 3.2,
			"drag": 1.4,
			"color": SMOKE_DARK,
			"colorEnd": SMOKE_LIGHT,
			"alpha": 0.5,
			"collides": false
		})


static func emit_spark_storm(sim, rand, density):
	var n_4: int = int(FxScript.count(110.0, density))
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
			"size": FxScript.between(rand, 0.05, 0.1),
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


const MARKS := [
	# Lock-on: the target glowing red, then a ring closing in on it as the engine fires.
	{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": LANCE_START_SEC, "durationSec": IMPACT_SEC - LANCE_START_SEC, "radius": 0.9, "color": SIEGE_RED, "alpha": 0.5, "sustain": 0.9},
	{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": WorldbreakerTimeline.CHARGE_SEC - 0.3, "durationSec": WorldbreakerTimeline.FLIGHT_SEC + 0.3, "radius": 0.5, "fromRadius": 3.0, "color": SIEGE_RED, "alpha": 0.8},
	# Impact: one blinding instant, and the shock front racing out (thin, fast).
	# The rest is volume (FxRecipeWorldbreakerBlast) and real light (FxWorldbreakerLight).
	{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": IMPACT_SEC, "durationSec": 0.22, "radius": 3.0, "color": HOT_WHITE, "alpha": 0.8},
	{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": IMPACT_SEC, "durationSec": 0.6, "radius": 12.0, "color": HOT_WHITE, "alpha": 0.55, "width": 0.25}
]


## `from`: the way to the gun that fired, so the shell falls from its side.
## `arrives`: FxWorldbreakerGun already flies the shell all the way here.
static func sovereign_siege_engine_strike_fx(sim, rand, density, from := Vector2.ZERO, arrives := false):
	emit_targeting_lance(sim, rand, density)
	if not arrives:
		emit_meteor(sim, rand, density, from)
	emit_spark_storm(sim, rand, density)
	emit_boulders(sim, rand, density)
	FxRecipeWorldbreakerCrater.emit_crater_blasts(sim, rand, density)
	FxRecipeWorldbreakerBlast.emit(sim, rand, density)
	return MARKS.duplicate()

