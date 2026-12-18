class_name FxRecipeRevealEmpireStats
extends RefCounted
## Port of packages/client/src/client-fx-physics/ability-recipes/fx-reveal-empire-stats.ts (fx script recipe).


# Reveal Empire Stats cast (revealEmpireStatsFxQueue): an Aether Tower shot
# that reads a rival House's ledger. A lighter, quicker sibling of Reveal
# Empire (fx-reveal-empire.ts), in blue-violet. Physics recipe:
#
#   1. a sharp read-pulse: a small blue-white flash, a ring, and a violet
#      veil puff under the target;
#   2. scan bands: three rings of motes lift off the ground one after another
#      and widen as they rise, like lines of a dossier being read;
#   3. data motes fountain up, then air drag turns their fall into a slow
#      flutter, glinting between cyan, blue-violet and the odd gold figure;
#   4. a few small crystal chips hop out, bounce and settle.
#
# Cyan and gold glints match the existing stats layer
# (client-map-3d-reveal-empire-stats-fx/).

const BLUE_VIOLET := Color("#5a5cff")
const BLUE_PALE := Color("#b4bfff")
const INDIGO := Color("#2e2ba8")
## Azure rather than true cyan: additive cyan turns mint-green over grass. 
const CYAN := Color("#4f9dff")
const GOLD := Color("#ffb52e")
const GOLD_PALE := Color("#ffdc7a")
const CHIP_TINTS := [Color("#a9b6ff"), Color("#7480e8"), Color("#dfe6ff"), Color("#8fd8ff")]

## Seconds until the read-pulse fires. 
const PULSE_AT := 0.1
const BAND_DELAYS := [0.14, 0.34, 0.54]
const BAND_RADIUS := 0.6


static func emit_pulse(sim, rand, density):
	# Bright core: a couple of quick additive blobs.
	var n_1: int = int(FxScript.count(4.0, density))
	for i in range(n_1):
		sim.emit({
			"kind": "fire",
			"x": 0.0,
			"y": 0.15,
			"z": 0.0,
			"vx": 0.0,
			"vy": FxScript.between(rand, 0.6, 1.2),
			"vz": 0.0,
			"delay": PULSE_AT + i * 0.03,
			"life": FxScript.between(rand, 0.35, 0.5),
			"size": FxScript.between(rand, 0.22, 0.3),
			"grow": 1.9,
			"drag": 3.0,
			"color": ([1.0, 1.0, 1.0] if i == 0.0 else FxScript.mix(BLUE_PALE, CYAN, 0.3)),
			"colorEnd": BLUE_VIOLET,
			"alpha": 0.6
		})
	# Veil: alpha-blended indigo puffs so the blue-violet holds its colour on grass.
	var n_2: int = int(FxScript.count(6.0, density))
	for i in range(n_2):
		var a = (float(i) / n_2) * PI * 2.0
		sim.emit({
			"kind": "smoke",
			"x": cos(a) * 0.2,
			"y": 0.08,
			"z": sin(a) * 0.2,
			"vx": cos(a) * 0.35,
			"vy": FxScript.between(rand, 0.15, 0.4),
			"vz": sin(a) * 0.35,
			"delay": PULSE_AT + 0.02,
			"life": FxScript.between(rand, 1.1, 1.5),
			"size": FxScript.between(rand, 0.22, 0.28),
			"grow": 2.2,
			"drag": 1.4,
			"color": INDIGO,
			"colorEnd": FxScript.mix(BLUE_VIOLET, BLUE_PALE, 0.5),
			"alpha": 0.6
		})


static func emit_scan_bands(sim, rand, density):
	for band in BAND_DELAYS.size():
		var delay: float = BAND_DELAYS[band]
		var n = FxScript.count(18.0, density)
		var spin = (0.6 if band % 2 == 0.0 else -0.6)
		for i in range(int(n)):
			var a = (float(i) / n) * PI * 2.0
			var tint = (CYAN if band == 1.0 else BLUE_PALE)
			sim.emit({
				"kind": "spark",
				"x": cos(a) * BAND_RADIUS,
				"y": 0.08,
				"z": sin(a) * BAND_RADIUS,
				# Widen and twist slightly as the band lifts.
				"vx": cos(a) * 0.45 - sin(a) * spin,
				"vy": 1.5 + band * 0.15,
				"vz": sin(a) * 0.45 + cos(a) * spin,
				"delay": PULSE_AT + delay,
				"life": FxScript.between(rand, 0.85, 1.0),
				"size": 0.1,
				"grow": 0.6,
				"drag": 0.6,
				"color": tint,
				"colorEnd": BLUE_VIOLET,
				"alpha": 0.9
			})


static func emit_data_motes(sim, rand, density):
	var n_3: int = int(FxScript.count(80.0, density))
	for i in range(n_3):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var out = FxScript.between(rand, 0.4, 2.0)
		var pick = rand.randf()
		var color = (GOLD_PALE if pick < 0.12 else (CYAN if pick < 0.5 else BLUE_PALE))
		var colorEnd = (GOLD if pick < 0.12 else BLUE_VIOLET)
		sim.emit({
			"kind": "spark",
			"x": FxScript.between(rand, -0.1, 0.1),
			"y": 0.15,
			"z": FxScript.between(rand, -0.1, 0.1),
			"vx": cos(theta) * out,
			"vy": FxScript.between(rand, 4.5, 7.5),
			"vz": sin(theta) * out,
			"delay": PULSE_AT + FxScript.between(rand, 0.0, 0.35),
			"life": FxScript.between(rand, 1.8, 2.8),
			"size": FxScript.between(rand, 0.065, 0.1),
			"grow": 0.5,
			# Strong drag and light gravity: a slow terminal fall that reads as fluttering.
			"gravity": 2.6,
			"drag": 2.1,
			"restitution": 0.25,
			"friction": 0.5,
			"collides": true,
			"color": color,
			"colorEnd": colorEnd,
			"alpha": 0.85
		})


static func emit_chips(sim, rand, density):
	var n_4: int = int(FxScript.count(14.0, density))
	for i in range(n_4):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var out = FxScript.between(rand, 0.5, 1.4)
		sim.emit({
			"kind": "debris",
			"x": FxScript.between(rand, -0.06, 0.06),
			"y": 0.1,
			"z": FxScript.between(rand, -0.06, 0.06),
			"vx": cos(theta) * out,
			"vy": FxScript.between(rand, 3.0, 4.8),
			"vz": sin(theta) * out,
			"delay": PULSE_AT,
			"life": FxScript.between(rand, 1.8, 2.4),
			"size": FxScript.between(rand, 0.055, 0.08),
			"gravity": 9.0,
			"drag": 0.3,
			"restitution": FxScript.between(rand, 0.35, 0.5),
			"friction": 0.3,
			"spin": FxScript.between(rand, -16.0, 16.0),
			"color": CHIP_TINTS[i % CHIP_TINTS.size()],
			"collides": true
		})
	# Low skittering glints racing out with the ring.
	var n_5: int = int(FxScript.count(18.0, density))
	for i in range(n_5):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var speed = FxScript.between(rand, 2.2, 3.8)
		sim.emit({
			"kind": "spark",
			"x": 0.0,
			"y": 0.06,
			"z": 0.0,
			"vx": cos(theta) * speed,
			"vy": FxScript.between(rand, 0.6, 1.6),
			"vz": sin(theta) * speed,
			"delay": PULSE_AT,
			"life": FxScript.between(rand, 0.4, 0.65),
			"size": FxScript.between(rand, 0.055, 0.08),
			"grow": 0.4,
			"gravity": 8.0,
			"drag": 1.6,
			"restitution": 0.35,
			"friction": 0.35,
			"collides": true,
			"color": BLUE_PALE,
			"colorEnd": CYAN
		})


static func reveal_empire_stats_fx(sim, rand, density):
	emit_pulse(sim, rand, density)
	emit_scan_bands(sim, rand, density)
	emit_data_motes(sim, rand, density)
	emit_chips(sim, rand, density)
	return [
			{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": PULSE_AT, "durationSec": 0.25, "radius": 0.75, "color": BLUE_PALE, "alpha": 0.85},
			{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": PULSE_AT + 0.02, "durationSec": 0.6, "radius": 2.1, "color": BLUE_VIOLET, "alpha": 0.95},
			{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": PULSE_AT + 0.16, "durationSec": 0.7, "radius": 2.6, "color": BLUE_PALE, "alpha": 0.45}
		]

