class_name FxRecipeSurveySweep
extends RefCounted
## Port of packages/client/src/client-fx-physics/ability-recipes/fx-survey-sweep.ts (fx script recipe).


# Survey Sweep cast (surveySweepFxQueue): the Augury Office pings the ground
# for gems, titanium, umbrite and towns. Physics recipe:
#
#   1. a bright sonar "ping" at the tower's target: a cyan core flash and a
#      short glowing column;
#   2. a sequence of sonar rings rolls out across the ground. Each wave front
#      is scripted with delays proportional to distance, so as it passes it
#      kicks up a skirt of dust and skitters cyan sparks outward;
#   3. prospecting specks (gold glints and ore pebbles) jump up wherever the
#      first front passes, arc, fall back and bounce to rest;
#   4. a few "finds" answer the ping: a gold flash and a short rising flare
#      out in the swept area, then a thin mist settles.
#
# Colours match the existing sweep layer (client-map-3d-survey-sweep-fx/):
# cyan scan, gold prospecting.

const CYAN := Color("#5fe6ff")
const CYAN_PALE := Color("#c4f8ff")
const DEEP_CYAN := Color("#1a9fc4")
const GOLD := Color("#ffb321")
const GOLD_PALE := Color("#fff0b0")
const EMBER_GOLD := Color("#b86a10")
const DUST := Color("#b8a27c")
const DUST_LIGHT := Color("#ddd2bd")
const ORE := [Color("#8a7f72"), Color("#b39556"), Color("#6f8f9a"), Color("#5c534a")]

## Sweep reach in tiles (the existing layer's wave expands to about four tiles). 
const SWEEP_RADIUS := 3.6
## Sonar pulses: when each ring starts and how long it takes to reach SWEEP_RADIUS. 
const PULSES := [
	{"at": 0.12, "dur": 1.25, "strength": 1.0},
	{"at": 0.55, "dur": 1.3, "strength": 0.75},
	{"at": 1.0, "dur": 1.35, "strength": 0.5}
]

## 
## Seconds after a pulse starts until its ring reaches `r`. Ground rings grow
## with ease-out (grow = 1 - (1 - t)²; fxMarkFrame), so the particle wave
## front inverts the same curve to stay locked to the drawn ring.
## 

static func front_time(r, dur):
	return dur * (1.0 - sqrt(maxf(0.0, 1.0 - minf(1.0, r / SWEEP_RADIUS))))

## Outward speed of an eased front at `r` (tiles/s); used to fling dust with the wave. 

static func front_speed(r, dur):
	return (2.0 * SWEEP_RADIUS * sqrt(maxf(0.02, 1.0 - r / SWEEP_RADIUS))) / dur


static func emit_ping(sim, rand, density):
	# Core glow: stacked additive blobs that bloom and lift slightly.
	var n_1: int = int(FxScript.count(5.0, density))
	for i in range(n_1):
		sim.emit({
			"kind": "fire",
			"x": FxScript.between(rand, -0.05, 0.05),
			"y": 0.12,
			"z": FxScript.between(rand, -0.05, 0.05),
			"vx": 0.0,
			"vy": FxScript.between(rand, 0.3, 0.9),
			"vz": 0.0,
			"delay": i * 0.03,
			"life": FxScript.between(rand, 0.45, 0.7),
			"size": FxScript.between(rand, 0.28, 0.38),
			"grow": 1.9,
			"drag": 2.5,
			"color": FxScript.mix(CYAN_PALE, CYAN, 0.25),
			"colorEnd": DEEP_CYAN,
			"alpha": 0.7
		})
	# Ping column: a short stack of glow motes shot straight up that slow and fade.
	var n_2: int = int(FxScript.count(10.0, density))
	for i in range(n_2):
		sim.emit({
			"kind": "spark",
			"x": FxScript.between(rand, -0.06, 0.06),
			"y": 0.1,
			"z": FxScript.between(rand, -0.06, 0.06),
			"vx": FxScript.between(rand, -0.15, 0.15),
			"vy": FxScript.between(rand, 2.5, 5.5),
			"vz": FxScript.between(rand, -0.15, 0.15),
			"delay": FxScript.between(rand, 0.0, 0.12),
			"life": FxScript.between(rand, 0.5, 0.8),
			"size": FxScript.between(rand, 0.09, 0.14),
			"grow": 0.5,
			"drag": 3.2,
			"color": CYAN_PALE,
			"colorEnd": CYAN,
			"alpha": 0.9
		})


static func emit_wave_front(sim, rand, density, pulse):
	# Dust skirt: kicked up and flung outward by the front, then it hangs and settles.
	var n_3: int = int(FxScript.count(34.0 * pulse.strength, density))
	for i in range(n_3):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var r = FxScript.between(rand, 0.7, SWEEP_RADIUS * 0.95)
		var push = front_speed(r, pulse.dur) * FxScript.between(rand, 0.25, 0.45)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * r,
			"y": 0.06,
			"z": sin(theta) * r,
			"vx": cos(theta) * push,
			"vy": FxScript.between(rand, 0.35, 0.8),
			"vz": sin(theta) * push,
			"delay": pulse.at + front_time(r, pulse.dur),
			"life": FxScript.between(rand, 1.2, 1.8),
			"size": FxScript.between(rand, 0.18, 0.26),
			"grow": 2.8,
			"drag": 2.2,
			"gravity": 0.35,
			"color": DUST,
			"colorEnd": FxScript.mix(DUST_LIGHT, CYAN_PALE, 0.25),
			"alpha": 0.72 * (0.55 + 0.45 * pulse.strength)
		})
	# Skittering sparks riding the front: low, fast, they hop and slide along the ground.
	var n_4: int = int(FxScript.count(44.0 * pulse.strength, density))
	for i in range(n_4):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var r = FxScript.between(rand, 0.4, SWEEP_RADIUS * 0.9)
		var push = front_speed(r, pulse.dur) * FxScript.between(rand, 0.5, 0.9)
		sim.emit({
			"kind": "spark",
			"x": cos(theta) * r,
			"y": 0.05,
			"z": sin(theta) * r,
			"vx": cos(theta) * push,
			"vy": FxScript.between(rand, 0.8, 2.2),
			"vz": sin(theta) * push,
			"delay": pulse.at + front_time(r, pulse.dur),
			"life": FxScript.between(rand, 0.4, 0.75),
			"size": FxScript.between(rand, 0.065, 0.1),
			"grow": 0.45,
			"gravity": 8.0,
			"drag": 1.4,
			"restitution": 0.35,
			"friction": 0.3,
			"collides": true,
			"color": FxScript.mix(CYAN_PALE, CYAN, rand.randf() * 0.5),
			"colorEnd": DEEP_CYAN
		})


static func emit_prospecting(sim, rand, density):
	var first = PULSES[0]
	# Gold glints: tossed up as the first front passes, fall back and bounce twice or thrice.
	var n_5: int = int(FxScript.count(60.0, density))
	for i in range(n_5):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var r = sqrt(rand.randf()) * SWEEP_RADIUS * 0.92
		var out = FxScript.between(rand, 0.2, 0.9)
		sim.emit({
			"kind": "spark",
			"x": cos(theta) * r,
			"y": 0.06,
			"z": sin(theta) * r,
			"vx": cos(theta) * out + FxScript.between(rand, -0.3, 0.3),
			"vy": FxScript.between(rand, 2.4, 4.6),
			"vz": sin(theta) * out + FxScript.between(rand, -0.3, 0.3),
			"delay": first.at + front_time(r, first.dur) + FxScript.between(rand, 0.0, 0.08),
			"life": FxScript.between(rand, 1.3, 2.1),
			"size": FxScript.between(rand, 0.07, 0.1),
			"grow": 0.6,
			"gravity": 7.5,
			"drag": 0.6,
			"restitution": FxScript.between(rand, 0.4, 0.55),
			"friction": 0.25,
			"collides": true,
			"color": GOLD_PALE,
			"colorEnd": FxScript.mix(GOLD, EMBER_GOLD, 0.5)
		})
	# Ore pebbles: lit tumbling chunks popped out of the soil, rolling to rest.
	var n_6: int = int(FxScript.count(34.0, density))
	for i in range(n_6):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var r = sqrt(rand.randf()) * SWEEP_RADIUS * 0.85
		var out = FxScript.between(rand, 0.3, 1.1)
		sim.emit({
			"kind": "debris",
			"x": cos(theta) * r,
			"y": 0.08,
			"z": sin(theta) * r,
			"vx": cos(theta) * out,
			"vy": FxScript.between(rand, 2.0, 3.6),
			"vz": sin(theta) * out,
			"delay": first.at + front_time(r, first.dur),
			"life": FxScript.between(rand, 2.0, 2.8),
			"size": FxScript.between(rand, 0.06, 0.1),
			"gravity": 9.0,
			"drag": 0.3,
			"restitution": FxScript.between(rand, 0.3, 0.45),
			"friction": 0.35,
			"spin": FxScript.between(rand, -14.0, 14.0),
			"color": ORE[int(floor(rand.randf() * ORE.size())) % ORE.size()],
			"collides": true
		})

## Places the "finds" that answer the ping and scripts their flare; returns their ground flashes. 

static func emit_finds(sim, rand, density):
	var marks = []
	var second = PULSES[1]
	var finds = maxf(2.0, round(4.0 * minf(1.0, density + 0.25)))
	var startAngle = FxScript.between(rand, 0.0, PI * 2.0)
	for f in range(int(finds)):
		var theta = startAngle + (float(f) / finds) * PI * 2.0 + FxScript.between(rand, -0.4, 0.4)
		var r = FxScript.between(rand, 1.4, SWEEP_RADIUS * 0.85)
		var x = cos(theta) * r
		var z = sin(theta) * r
		var at = second.at + front_time(r, second.dur) + 0.05
		marks.append({"kind": "flash", "x": x, "z": z, "atSec": at, "durationSec": 0.7, "radius": 0.42, "color": GOLD, "alpha": 0.75})
		marks.append({"kind": "ring", "x": x, "z": z, "atSec": at + 0.04, "durationSec": 0.8, "radius": 0.75, "color": GOLD_PALE, "alpha": 0.7})
		# Flare: a gold glow that lifts off the find.
		var n_7: int = int(FxScript.count(3.0, density))
		for i in range(n_7):
			sim.emit({
				"kind": "fire",
				"x": x,
				"y": 0.12,
				"z": z,
				"vx": 0.0,
				"vy": FxScript.between(rand, 0.6, 1.2),
				"vz": 0.0,
				"delay": at + i * 0.07,
				"life": FxScript.between(rand, 0.6, 0.9),
				"size": FxScript.between(rand, 0.2, 0.28),
				"grow": 1.6,
				"drag": 1.8,
				"color": GOLD_PALE,
				"colorEnd": EMBER_GOLD,
				"alpha": 0.7
			})
		# A small fountain of gold sparks that pours back onto the find.
		var n_8: int = int(FxScript.count(9.0, density))
		for i in range(n_8):
			var a = FxScript.between(rand, 0.0, PI * 2.0)
			var s = FxScript.between(rand, 0.3, 0.9)
			sim.emit({
				"kind": "spark",
				"x": x,
				"y": 0.1,
				"z": z,
				"vx": cos(a) * s,
				"vy": FxScript.between(rand, 2.4, 3.8),
				"vz": sin(a) * s,
				"delay": at + FxScript.between(rand, 0.0, 0.12),
				"life": FxScript.between(rand, 0.9, 1.4),
				"size": FxScript.between(rand, 0.065, 0.09),
				"grow": 0.5,
				"gravity": 7.0,
				"drag": 0.8,
				"restitution": 0.4,
				"friction": 0.3,
				"collides": true,
				"color": GOLD_PALE,
				"colorEnd": GOLD
			})
	return marks

## Low cyan mist that the sweep leaves hanging over the surveyed ground. 

static func emit_mist(sim, rand, density):
	var n_9: int = int(FxScript.count(14.0, density))
	for i in range(n_9):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var r = FxScript.between(rand, 0.3, SWEEP_RADIUS * 0.8)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * r,
			"y": 0.08,
			"z": sin(theta) * r,
			"vx": cos(theta) * 0.12,
			"vy": FxScript.between(rand, 0.05, 0.15),
			"vz": sin(theta) * 0.12,
			"delay": 1.1 + FxScript.between(rand, 0.0, 0.6),
			"life": FxScript.between(rand, 2.0, 2.8),
			"size": FxScript.between(rand, 0.25, 0.32),
			"grow": 2.6,
			"drag": 1.0,
			"color": FxScript.mix(CYAN_PALE, DUST_LIGHT, 0.4),
			"colorEnd": DUST_LIGHT,
			"alpha": 0.28
		})


static func survey_sweep_fx(sim, rand, density):
	emit_ping(sim, rand, density)
	for pulse: Dictionary in PULSES:
		emit_wave_front(sim, rand, density, pulse)
	emit_prospecting(sim, rand, density)
	var finds = emit_finds(sim, rand, density)
	emit_mist(sim, rand, density)
	var rings = []
	for i in PULSES.size():
		var pulse: Dictionary = PULSES[i]
		rings.append({"kind": "ring", "x": 0.0, "z": 0.0, "atSec": pulse.at, "durationSec": pulse.dur, "radius": SWEEP_RADIUS, "color": (GOLD if i == 1 else CYAN), "alpha": 0.85 * pulse.strength + 0.1})
		rings.append({"kind": "ring", "x": 0.0, "z": 0.0, "atSec": pulse.at + 0.06, "durationSec": pulse.dur * 0.9, "radius": SWEEP_RADIUS * 0.82, "color": CYAN_PALE, "alpha": 0.35 * pulse.strength})
	return [
			{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": 0.0, "durationSec": 0.45, "radius": 0.85, "color": CYAN_PALE, "alpha": 0.9},
			{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": 0.05, "durationSec": 1.1, "radius": SWEEP_RADIUS * 0.55, "color": DEEP_CYAN, "alpha": 0.14},
		] + rings + finds

