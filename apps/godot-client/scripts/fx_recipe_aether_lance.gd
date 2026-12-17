class_name FxRecipeAetherLance
extends RefCounted
## Port of packages/client/src/client-fx-physics/ability-recipes/fx-aether-lance.ts (fx script recipe).


# Aether Purge / Aether Lance cast (aetherLanceFxQueue). The purge neutralises
# an enemy tile, so the cast reads as a strike from above:
#
#   1. charge: cyan motes are drawn in from around the tile and spiral up into
#      a point of light above it;
#   2. the lance: a white-hot spear of aether drives straight down and slams
#      into the tile, timed to the bespoke beam in client-map-3d-aether-purge-fx
#      (its CHARGE_END_MS);
#   3. impact: crystalline shards are blasted out and tumble, bounce and skid
#      to rest, cyan sparks ricochet, shockwave rings race outward;
#   4. aftermath: a cold aether frost-mist rolls out along the ground and a
#      few embers drift upward while the beam's afterglow fades.

const IMPACT_SEC := 0.72
const LANCE_TOP := 6.0
const LANCE_SPEED := 42.0

const WHITE := Color(1.0, 1.0, 1.0)
const CORE := Color("#f3fdff")
const CYAN := Color("#2fb8ff")
const CYAN_DEEP := Color("#1f6dff")
const ICE := Color("#9fe8ff")
const CRYSTAL := Color("#a8ecff")
const CRYSTAL_DARK := Color("#4a9fd8")
const GOLD := Color("#f6d27a")
const MIST := Color("#cdf3ff")
const MIST_END := Color("#7fb6cc")


static func emit_charge(sim, rand, density):
	# Motes drawn in from a ring around the tile toward the gathering point above it.
	var gatherY = 1.4
	var n_1: int = int(FxScript.count(30.0, density))
	for i in range(n_1):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var radius = FxScript.between(rand, 0.9, 1.5)
		var x = cos(theta) * radius
		var z = sin(theta) * radius
		var y = FxScript.between(rand, 0.05, 0.4)
		var delay = FxScript.between(rand, 0.0, 0.32)
		var life = IMPACT_SEC - delay - 0.04
		# Aim at the gathering point with a sideways twist so the motes swirl in.
		var twist = 0.55
		var dx = -x - z * twist
		var dz = -z + x * twist
		sim.emit({
			"kind": "spark",
			"x": x,
			"y": y,
			"z": z,
			"vx": dx / life,
			"vy": (gatherY - y) / life,
			"vz": dz / life,
			"delay": delay,
			"life": life,
			"size": FxScript.between(rand, 0.07, 0.11),
			"grow": 0.6,
			"color": (GOLD if i % 5 == 0.0 else ICE),
			"colorEnd": CYAN,
			"collides": false
		})
	# The gathering point: a swelling cyan glow above the tile.
	var n_2: int = int(FxScript.count(4.0, density))
	for i in range(n_2):
		sim.emit({"kind": "fire", "x": 0.0, "y": gatherY, "z": 0.0, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": 0.25 + i * 0.08, "life": IMPACT_SEC - 0.2 - i * 0.08 + 0.08, "size": 0.12, "grow": 3.0, "color": CYAN, "colorEnd": CORE, "alpha": 0.7, "collides": false})


static func emit_lance(sim, rand, density):
	# The spear: a stack of glows falling together at lance speed, each vanishing as it hits the ground.
	var segments = FxScript.count(28.0, density)
	var spacing = 0.14
	var travel = LANCE_TOP / LANCE_SPEED
	for i in range(int(segments)):
		var height = LANCE_TOP + i * spacing
		var life = height / LANCE_SPEED
		sim.emit({
			"kind": "fire",
			"x": 0.0,
			"y": height,
			"z": 0.0,
			"vx": 0.0,
			"vy": -LANCE_SPEED,
			"vz": 0.0,
			"delay": IMPACT_SEC - travel,
			"life": life,
			"size": (0.36 if i == 0.0 else 0.26 - (0.12 * i) / segments),
			"color": (WHITE if i < 3.0 else (CORE if i < 8.0 else ICE)),
			"colorEnd": CYAN_DEEP,
			"alpha": 0.95,
			"collides": false
		})
	# The burnt-in column of light the lance leaves for a heartbeat after it lands.
	var n_3: int = int(FxScript.count(16.0, density))
	for i in range(n_3):
		sim.emit({
			"kind": "fire",
			"x": FxScript.between(rand, -0.02, 0.02),
			"y": 0.15 + i * 0.2,
			"z": FxScript.between(rand, -0.02, 0.02),
			"vx": 0.0,
			"vy": 0.2,
			"vz": 0.0,
			"delay": IMPACT_SEC,
			"life": 0.5 - i * 0.015,
			"size": 0.24,
			"grow": 0.3,
			"color": CORE,
			"colorEnd": CYAN_DEEP,
			"alpha": 0.85,
			"collides": false
		})


static func emit_impact(sim, rand, density):
	# Flash of aether at the point of impact.
	var n_4: int = int(FxScript.count(6.0, density))
	for i in range(n_4):
		sim.emit({
			"kind": "fire",
			"x": FxScript.between(rand, -0.06, 0.06),
			"y": 0.15,
			"z": FxScript.between(rand, -0.06, 0.06),
			"vx": FxScript.between(rand, -0.6, 0.6),
			"vy": FxScript.between(rand, 0.3, 1.1),
			"vz": FxScript.between(rand, -0.6, 0.6),
			"delay": IMPACT_SEC + i * 0.02,
			"life": FxScript.between(rand, 0.4, 0.65),
			"size": FxScript.between(rand, 0.26, 0.38),
			"grow": 2.2,
			"drag": 3.0,
			"gravity": -0.6,
			"color": (WHITE if i == 0.0 else ICE),
			"colorEnd": CYAN_DEEP,
			"alpha": 0.7
		})
	# Crystal shards: thrown low and wide, tumbling, bouncing and skidding to rest.
	var n_5: int = int(FxScript.count(22.0, density))
	for i in range(n_5):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var outward = FxScript.between(rand, 1.4, 3.2)
		sim.emit({
			"kind": "debris",
			"x": cos(theta) * 0.08,
			"y": 0.1,
			"z": sin(theta) * 0.08,
			"vx": cos(theta) * outward,
			"vy": FxScript.between(rand, 1.8, 3.8),
			"vz": sin(theta) * outward,
			"delay": IMPACT_SEC,
			"life": FxScript.between(rand, 2.0, 2.9),
			"size": FxScript.between(rand, 0.08, 0.13),
			"gravity": 9.0,
			"drag": 0.3,
			"restitution": FxScript.between(rand, 0.35, 0.5),
			"friction": 0.3,
			"spin": FxScript.between(rand, -18.0, 18.0),
			"color": FxScript.mix(CRYSTAL, CRYSTAL_DARK, rand.randf()),
			"collides": true
		})
	# Sparks: fast cyan streaks that ricochet off the ground.
	var n_6: int = int(FxScript.count(30.0, density))
	for i in range(n_6):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var speed = FxScript.between(rand, 2.8, 5.6)
		var up = FxScript.between(rand, 0.25, 0.9)
		sim.emit({
			"kind": "spark",
			"x": 0.0,
			"y": 0.08,
			"z": 0.0,
			"vx": cos(theta) * speed * (1.0 - up * 0.5),
			"vy": speed * up,
			"vz": sin(theta) * speed * (1.0 - up * 0.5),
			"delay": IMPACT_SEC,
			"life": FxScript.between(rand, 0.5, 1.0),
			"size": FxScript.between(rand, 0.055, 0.085),
			"grow": 0.4,
			"gravity": 7.0,
			"drag": 1.2,
			"restitution": 0.35,
			"friction": 0.4,
			"collides": true,
			"color": (GOLD if i % 6 == 0.0 else ICE),
			"colorEnd": CYAN
		})


static func emit_aftermath(sim, rand, density):
	# Frost mist: rolls outward along the ground, swelling and lingering.
	var n_7: int = int(FxScript.count(12.0, density))
	for i in range(n_7):
		var theta = (float(i) / n_7) * PI * 2.0 + FxScript.between(rand, -0.25, 0.25)
		var speed = FxScript.between(rand, 0.9, 1.6)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * 0.15,
			"y": 0.12,
			"z": sin(theta) * 0.15,
			"vx": cos(theta) * speed,
			"vy": FxScript.between(rand, 0.05, 0.25),
			"vz": sin(theta) * speed,
			"delay": IMPACT_SEC + 0.04 + i * 0.015,
			"life": FxScript.between(rand, 2.0, 2.8),
			"size": FxScript.between(rand, 0.2, 0.28),
			"grow": 3.0,
			"drag": 1.4,
			"color": MIST,
			"colorEnd": MIST_END,
			"alpha": 0.55
		})
	# Embers of aether drifting up out of the purged tile.
	var n_8: int = int(FxScript.count(14.0, density))
	for i in range(n_8):
		sim.emit({
			"kind": "spark",
			"x": FxScript.between(rand, -0.45, 0.45),
			"y": 0.1,
			"z": FxScript.between(rand, -0.45, 0.45),
			"vx": FxScript.between(rand, -0.15, 0.15),
			"vy": FxScript.between(rand, 0.4, 0.9),
			"vz": FxScript.between(rand, -0.15, 0.15),
			"delay": IMPACT_SEC + 0.35 + FxScript.between(rand, 0.0, 1.1),
			"life": FxScript.between(rand, 1.0, 1.6),
			"size": FxScript.between(rand, 0.04, 0.06),
			"grow": 0.5,
			"gravity": -0.3,
			"drag": 0.6,
			"color": ICE,
			"colorEnd": CYAN_DEEP,
			"collides": false
		})


static func aether_lance_fx(sim, rand, density):
	emit_charge(sim, rand, density)
	emit_lance(sim, rand, density)
	emit_impact(sim, rand, density)
	emit_aftermath(sim, rand, density)
	return [
			{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": 0.1, "durationSec": IMPACT_SEC - 0.1, "radius": 0.55, "color": CYAN_DEEP, "alpha": 0.35},
			{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": IMPACT_SEC, "durationSec": 0.35, "radius": 0.9, "color": ICE, "alpha": 0.95},
			{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": IMPACT_SEC, "durationSec": 0.55, "radius": 1.8, "color": CYAN, "alpha": 0.95},
			{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": IMPACT_SEC + 0.1, "durationSec": 0.9, "radius": 2.8, "color": CYAN_DEEP}
		]

