class_name FxRecipeExchangeLevy
extends RefCounted
## Port of packages/client/src/client-fx-physics/ability-recipes/fx-imperial-exchange-levy.ts (fx script recipe).


# Imperial Exchange Levy fired from the monument (imperialExchangeLevyFxQueue).
# The empire's tribute pouring into the treasury, scripted as one timeline:
#
#   1. a golden flash and a pillar of light shooting up from the monument;
#   2. a fountain of spinning gold coins and cut gem shards erupts, arcs
#      out, rains back down and rings off the ground in bouncing, sliding
#      heaps;
#   3. a second shower of coins tumbles in from above as the levy is
#      collected, while golden glints twinkle and drift in the air.

const ERUPT_SEC := 0.12
const RAIN_SEC := 0.75

const GOLD := Color(1.0, 0.84, 0.34)
const GOLD_DEEP := Color(0.95, 0.66, 0.16)
const COIN_BRIGHT := Color(1.0, 0.92, 0.5)
const GOLD_PALE := Color(1.0, 0.95, 0.72)
const WHITE := Color(1.0, 1.0, 1.0)
const GEMS := [
	[0.25, 0.9, 0.55],
	[0.95, 0.22, 0.35],
	[0.3, 0.55, 1.0],
	[0.75, 0.4, 1.0]
]


static func coin(rand):
	return FxScript.mix(COIN_BRIGHT, GOLD_DEEP, rand.randf() * 0.6)


static func emit_light_pillar(sim, rand, density):
	var n_1: int = int(FxScript.count(28.0, density))
	for i in range(n_1):
		sim.emit({
			"kind": "fire",
			"x": FxScript.between(rand, -0.1, 0.1),
			"y": 0.15,
			"z": FxScript.between(rand, -0.1, 0.1),
			"vx": FxScript.between(rand, -0.15, 0.15),
			"vy": FxScript.between(rand, 4.0, 8.0),
			"vz": FxScript.between(rand, -0.15, 0.15),
			"delay": i * 0.02,
			"life": FxScript.between(rand, 0.5, 0.9),
			"size": FxScript.between(rand, 0.2, 0.3),
			"grow": 0.5,
			"drag": 1.2,
			"color": (WHITE if i % 3 == 0.0 else GOLD_PALE),
			"colorEnd": GOLD_DEEP,
			"alpha": 0.7,
			"collides": false
		})
	# A swelling golden glow at the base.
	var n_2: int = int(FxScript.count(5.0, density))
	for i in range(n_2):
		sim.emit({
			"kind": "fire",
			"x": 0.0,
			"y": 0.2,
			"z": 0.0,
			"vx": 0.0,
			"vy": FxScript.between(rand, 0.3, 0.7),
			"vz": 0.0,
			"delay": i * 0.05,
			"life": 0.7,
			"size": 0.32,
			"grow": 2.0,
			"drag": 2.0,
			"color": GOLD_PALE,
			"colorEnd": GOLD_DEEP,
			"alpha": 0.55
		})


static func emit_coin_fountain(sim, rand, density):
	# Coins: flat-ish bright chunks spinning fast, bouncing lively and sliding
	# a little before they settle.
	var n_3: int = int(FxScript.count(46.0, density))
	for i in range(n_3):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var outward = FxScript.between(rand, 0.4, 1.7)
		var launch = {
			"x": FxScript.between(rand, -0.08, 0.08),
			"y": 0.2,
			"z": FxScript.between(rand, -0.08, 0.08),
			"vx": cos(theta) * outward,
			"vy": FxScript.between(rand, 3.6, 6.2),
			"vz": sin(theta) * outward,
			"delay": ERUPT_SEC + FxScript.between(rand, 0.0, 0.35),
			"gravity": 9.0,
			"drag": 0.35,
			"restitution": FxScript.between(rand, 0.45, 0.6),
			"friction": 0.25,
			"collides": true
		}
		sim.emit(launch.merged({
			"kind": "debris",
			"life": FxScript.between(rand, 2.6, 3.4),
			"size": FxScript.between(rand, 0.06, 0.085),
			"spin": FxScript.between(rand, 14.0, 24.0) * (-1.0 if rand.randf() < 0.5 else 1.0),
			"color": coin(rand)
		}, true))
		# Every third coin carries a glint: a spark with the coin's exact physics
		# rides the same arc and bounces, so the coin seems to catch the light.
		if i % 3 == 0.0:
			sim.emit(launch.merged({"kind": "spark", "life": FxScript.between(rand, 1.0, 1.6), "size": 0.04, "grow": 0.5, "color": WHITE, "colorEnd": GOLD, "alpha": 0.85}, true))
	# Gem shards: fewer, harder, more colourful, a little heavier.
	var n_4: int = int(FxScript.count(16.0, density))
	for i in range(n_4):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var outward = FxScript.between(rand, 0.6, 1.9)
		sim.emit({
			"kind": "debris",
			"x": 0.0,
			"y": 0.2,
			"z": 0.0,
			"vx": cos(theta) * outward,
			"vy": FxScript.between(rand, 3.0, 5.0),
			"vz": sin(theta) * outward,
			"delay": ERUPT_SEC + FxScript.between(rand, 0.02, 0.3),
			"life": FxScript.between(rand, 2.4, 3.2),
			"size": FxScript.between(rand, 0.06, 0.085),
			"gravity": 9.0,
			"drag": 0.3,
			"restitution": FxScript.between(rand, 0.3, 0.45),
			"friction": 0.35,
			"spin": FxScript.between(rand, -18.0, 18.0),
			"color": GEMS[i % GEMS.size()],
			"collides": true
		})


static func emit_glints(sim, rand, density):
	# Bright sparkles thrown up with the fountain; floaty, they hang and twinkle.
	var n_5: int = int(FxScript.count(40.0, density))
	for i in range(n_5):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var outward = FxScript.between(rand, 0.5, 2.2)
		sim.emit({
			"kind": "spark",
			"x": 0.0,
			"y": 0.25,
			"z": 0.0,
			"vx": cos(theta) * outward,
			"vy": FxScript.between(rand, 2.0, 4.5),
			"vz": sin(theta) * outward,
			"delay": ERUPT_SEC + FxScript.between(rand, 0.0, 0.4),
			"life": FxScript.between(rand, 1.0, 1.8),
			"size": FxScript.between(rand, 0.04, 0.065),
			"grow": 0.3,
			"gravity": 2.4,
			"drag": 1.6,
			"restitution": 0.3,
			"collides": true,
			"color": GOLD_PALE,
			"colorEnd": GOLD_DEEP
		})
	# Late glints winking over the heap as the coins settle.
	var n_6: int = int(FxScript.count(18.0, density))
	for i in range(n_6):
		sim.emit({
			"kind": "spark",
			"x": FxScript.between(rand, -1.0, 1.0),
			"y": FxScript.between(rand, 0.05, 0.3),
			"z": FxScript.between(rand, -1.0, 1.0),
			"vx": 0.0,
			"vy": FxScript.between(rand, 0.1, 0.4),
			"vz": 0.0,
			"delay": FxScript.between(rand, 1.2, 2.8),
			"life": FxScript.between(rand, 0.35, 0.6),
			"size": FxScript.between(rand, 0.05, 0.08),
			"grow": 0.2,
			"drag": 1.0,
			"color": WHITE,
			"colorEnd": GOLD,
			"collides": false
		})


static func emit_coin_rain(sim, rand, density):
	# The levy coming in: coins dropping from overhead across the monument's
	# surroundings, each with a faint golden streak above it.
	var n_7: int = int(FxScript.count(34.0, density))
	for i in range(n_7):
		var r = sqrt(rand.randf()) * 1.3
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var x = cos(theta) * r
		var z = sin(theta) * r
		var delay = RAIN_SEC + FxScript.between(rand, 0.0, 0.9)
		var vy = FxScript.between(rand, -2.5, -1.0)
		sim.emit({
			"kind": "debris",
			"x": x,
			"y": FxScript.between(rand, 3.0, 4.2),
			"z": z,
			"vx": FxScript.between(rand, -0.3, 0.3),
			"vy": vy,
			"vz": FxScript.between(rand, -0.3, 0.3),
			"delay": delay,
			"life": FxScript.between(rand, 2.4, 3.0),
			"size": FxScript.between(rand, 0.045, 0.07),
			"gravity": 9.0,
			"drag": 0.3,
			"restitution": FxScript.between(rand, 0.45, 0.6),
			"friction": 0.25,
			"spin": FxScript.between(rand, 12.0, 22.0) * (-1.0 if rand.randf() < 0.5 else 1.0),
			"color": coin(rand),
			"collides": true
		})
		if i % 2 == 0.0:
			sim.emit({
				"kind": "spark",
				"x": x,
				"y": 3.6,
				"z": z,
				"vx": 0.0,
				"vy": vy - 1.0,
				"vz": 0.0,
				"delay": delay,
				"life": 0.5,
				"size": 0.05,
				"grow": 0.4,
				"gravity": 9.0,
				"drag": 0.3,
				"color": GOLD_PALE,
				"colorEnd": GOLD_DEEP,
				"alpha": 0.6,
				"collides": false
			})


static func emit_gold_dust(sim, rand, density):
	# Warm shimmering haze kicked up around the base, lingering.
	var n_8: int = int(FxScript.count(12.0, density))
	for i in range(n_8):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var speed = FxScript.between(rand, 0.6, 1.4)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * 0.2,
			"y": 0.1,
			"z": sin(theta) * 0.2,
			"vx": cos(theta) * speed,
			"vy": FxScript.between(rand, 0.2, 0.6),
			"vz": sin(theta) * speed,
			"delay": ERUPT_SEC + i * 0.04,
			"life": FxScript.between(rand, 1.8, 2.6),
			"size": FxScript.between(rand, 0.2, 0.28),
			"grow": 2.6,
			"drag": 1.6,
			"gravity": -0.1,
			"color": [0.95, 0.82, 0.5],
			"colorEnd": [0.85, 0.78, 0.62],
			"alpha": 0.32,
			"collides": false
		})

const MARKS := [
	{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": 0.0, "durationSec": 0.45, "radius": 1.1, "color": GOLD_PALE, "alpha": 0.9},
	{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": ERUPT_SEC, "durationSec": 0.9, "radius": 2.2, "color": GOLD, "alpha": 0.85},
	{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": RAIN_SEC + 0.3, "durationSec": 1.2, "radius": 1.6, "color": GOLD_DEEP, "alpha": 0.5},
	{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": RAIN_SEC, "durationSec": 1.8, "radius": 1.4, "color": GOLD, "alpha": 0.35}
]


static func imperial_exchange_levy_fx(sim, rand, density):
	emit_light_pillar(sim, rand, density)
	emit_coin_fountain(sim, rand, density)
	emit_glints(sim, rand, density)
	emit_coin_rain(sim, rand, density)
	emit_gold_dust(sim, rand, density)
	return MARKS.duplicate()

