class_name FxRecipeRevealEmpire
extends RefCounted
## Port of packages/client/src/client-fx-physics/ability-recipes/fx-reveal-empire.ts (fx script recipe).


# Reveal Empire cast (revealEmpireFxQueue): the Augury Office tears the veil
# off a rival House's territory. Physics recipe:
#
#   1. gathering: violet motes are drawn in from a wide circle and converge
#      on the target in a tightening spiral;
#   2. the veil breaks: a white-violet detonation, a ground eye opens (an
#      almond of light with a gold iris and a dark pupil) and stares for a
#      moment before closing;
#   3. glittering crystal shards fountain high, tumble, fall back and skitter
#      to rest, while a cloud of glitter drifts down slowly on air drag;
#   4. a twisting wisp column rises from the spot and thins out.
#
# Violet carries "seeing into a rival"; gold accents tie it to the existing
# reveal layer (client-map-3d-reveal-empire-fx/).

const VIOLET := Color("#8a2cff")
const VIOLET_PALE := Color("#c79bff")
const VIOLET_DEEP := Color("#4a12a0")
const MAGENTA := Color("#c33cff")
const GOLD := Color("#ff9f1a")
const GOLD_PALE := Color("#ffd36b")
const PUPIL := Color("#1c0b33")
const WISP := Color("#8a6bc9")
const WISP_END := Color("#cdbde8")
const SHARD_TINTS := [Color("#c9a7ff"), Color("#9b6dea"), Color("#efe2ff"), Color("#7c4fd6")]

## Seconds of gathering before the veil breaks. 
const BURST_AT := 0.42
## The eye: half-length and half-height (tiles) of the almond, and how long it stays open. 
const EYE_HALF_LENGTH := 1.4
const EYE_HALF_HEIGHT := 0.6
const EYE_OPEN_SEC := 1.1
## The eye opens once the burst glow has died down enough to see it. 
const EYE_AT := BURST_AT + 0.22


static func emit_gathering(sim, rand, density):
	var n_1: int = int(FxScript.count(44.0, density))
	for i in range(n_1):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var r = FxScript.between(rand, 1.6, 2.6)
		var start = FxScript.between(rand, 0.0, 0.12)
		var travel = BURST_AT - start
		var y = FxScript.between(rand, 0.2, 1.1)
		# Aim at the centre with a sideways swirl; drag-free so the mote lands on time.
		var swirl = FxScript.between(rand, 0.8, 1.6)
		var vx = (-cos(theta) * r) / travel - sin(theta) * swirl
		var vz = (-sin(theta) * r) / travel + cos(theta) * swirl
		sim.emit({
			"kind": "spark",
			"x": cos(theta) * r,
			"y": y,
			"z": sin(theta) * r,
			"vx": vx,
			"vy": (0.2 - y) / travel,
			"vz": vz,
			"delay": start,
			"life": travel,
			"size": FxScript.between(rand, 0.09, 0.13),
			"grow": 1.2,
			"color": MAGENTA,
			"colorEnd": VIOLET,
			"alpha": 0.75
		})

## Violet veil puffs drawn inward with the motes (alpha-blended, so the colour holds on green ground). 

static func emit_veil(sim, rand, density):
	var n_2: int = int(FxScript.count(8.0, density))
	for i in range(n_2):
		var theta = (float(i) / n_2) * PI * 2.0 + FxScript.between(rand, -0.3, 0.3)
		var r = FxScript.between(rand, 0.7, 1.0)
		var start = FxScript.between(rand, 0.0, 0.1)
		var travel = BURST_AT - start
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * r,
			"y": 0.1,
			"z": sin(theta) * r,
			"vx": (-cos(theta) * r * 0.85) / travel,
			"vy": 0.0,
			"vz": (-sin(theta) * r * 0.85) / travel,
			"delay": start,
			"life": travel + 0.1,
			"size": FxScript.between(rand, 0.24, 0.3),
			"grow": 0.7,
			"color": VIOLET_DEEP,
			"colorEnd": VIOLET,
			"alpha": 0.55
		})


static func emit_burst_core(sim, rand, density):
	var n_3: int = int(FxScript.count(7.0, density))
	for i in range(n_3):
		sim.emit({
			"kind": "fire",
			"x": FxScript.between(rand, -0.08, 0.08),
			"y": 0.18,
			"z": FxScript.between(rand, -0.08, 0.08),
			"vx": FxScript.between(rand, -0.4, 0.4),
			"vy": FxScript.between(rand, 0.8, 1.8),
			"vz": FxScript.between(rand, -0.4, 0.4),
			"delay": BURST_AT + i * 0.025,
			"life": FxScript.between(rand, 0.4, 0.6),
			"size": FxScript.between(rand, 0.24, 0.32),
			"grow": 2.1,
			"drag": 2.8,
			"gravity": -0.6,
			"color": ([1.0, 1.0, 1.0] if i == 0.0 else FxScript.mix(VIOLET_PALE, VIOLET, 0.4)),
			"colorEnd": VIOLET_DEEP,
			"alpha": (0.7 if i == 0.0 else 0.5)
		})

## Point on the almond outline: the upper and lower lids are sine arcs meeting at the corners. 

static func almond(t):
	# t in [0, 2): 0..1 upper lid left→right, 1..2 lower lid right→left.
	var upper = t < 1.0
	var u = (t if upper else t - 1.0)
	var x = (-EYE_HALF_LENGTH + 2.0 * EYE_HALF_LENGTH * u if upper else EYE_HALF_LENGTH - 2.0 * EYE_HALF_LENGTH * u)
	var z = sin(u * PI) * EYE_HALF_HEIGHT * ((-1.0 if upper else 1.0))
	return {"x": x, "z": z}


static func emit_eye(sim, rand, density):
	var open = EYE_AT
	# Lids: glow beads that trace the almond and drift shut toward the centre line.
	var n_4: int = int(FxScript.count(40.0, density))
	for i in range(n_4):
		var t = (float(i) / n_4) * 2.0
		var p = almond(t)
		sim.emit({
			"kind": "spark",
			"x": p.x,
			"y": 0.06,
			"z": p.z,
			"vx": 0.0,
			"vy": 0.0,
			# Lids close at the end: each bead drifts toward the eye's midline.
			"vz": (-p.z / EYE_OPEN_SEC) * 0.55,
			"delay": open + abs(p.x) * 0.06,
			"life": EYE_OPEN_SEC,
			"size": FxScript.between(rand, 0.09, 0.12),
			"grow": 0.8,
			"color": FxScript.mix(VIOLET_PALE, MAGENTA, 0.5),
			"colorEnd": VIOLET,
			"alpha": 0.7
		})
	# Iris: a gold ring of glow that spins a quarter-turn while the eye is open.
	var n_5: int = int(FxScript.count(16.0, density))
	for i in range(n_5):
		var a = (float(i) / n_5) * PI * 2.0
		var r = 0.38
		sim.emit({
			"kind": "spark",
			"x": cos(a) * r,
			"y": 0.07,
			"z": sin(a) * r,
			"vx": -sin(a) * 0.5,
			"vy": 0.0,
			"vz": cos(a) * 0.5,
			"delay": open + 0.05,
			"life": EYE_OPEN_SEC * 0.9,
			"size": 0.11,
			"grow": 0.7,
			"color": GOLD_PALE,
			"colorEnd": GOLD,
			"alpha": 0.95
		})
	# Socket: a violet veil under the eye (alpha-blended, so it stays violet on green ground).
	var n_6: int = int(FxScript.count(5.0, density))
	for i in range(n_6):
		var x = ((float(i) / maxf(1.0, n_6 - 1.0)) * 2.0 - 1.0) * EYE_HALF_LENGTH * 0.55
		sim.emit({"kind": "smoke", "x": x, "y": 0.04, "z": 0.0, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": open, "life": EYE_OPEN_SEC, "size": 0.42, "grow": 0.8, "color": VIOLET_DEEP, "colorEnd": VIOLET, "alpha": 0.6})
	# Pupil: a dark alpha disc in the middle of the iris (alpha-blended, so it reads over the glow).
	sim.emit({"kind": "smoke", "x": 0.0, "y": 0.09, "z": 0.0, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": open + 0.08, "life": EYE_OPEN_SEC * 0.85, "size": 0.22, "grow": 0.6, "color": PUPIL, "alpha": 0.9})


static func emit_shards(sim, rand, density):
	# Crystal shards: lit tumbling chunks thrown high that fall, bounce and skitter.
	var n_7: int = int(FxScript.count(26.0, density))
	for i in range(n_7):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var out = FxScript.between(rand, 0.5, 1.6)
		sim.emit({
			"kind": "debris",
			"x": FxScript.between(rand, -0.08, 0.08),
			"y": 0.15,
			"z": FxScript.between(rand, -0.08, 0.08),
			"vx": cos(theta) * out,
			"vy": FxScript.between(rand, 5.0, 7.5),
			"vz": sin(theta) * out,
			"delay": BURST_AT + FxScript.between(rand, 0.0, 0.06),
			"life": FxScript.between(rand, 2.6, 3.4),
			"size": FxScript.between(rand, 0.06, 0.1),
			"gravity": 8.5,
			"drag": 0.35,
			"restitution": FxScript.between(rand, 0.35, 0.5),
			"friction": 0.3,
			"spin": FxScript.between(rand, -18.0, 18.0),
			"color": SHARD_TINTS[i % SHARD_TINTS.size()],
			"collides": true
		})
	# Glitter: a high fountain that air drag turns into a slow, drifting fall.
	var n_8: int = int(FxScript.count(80.0, density))
	for i in range(n_8):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var out = FxScript.between(rand, 0.6, 2.6)
		var gold = rand.randf() < 0.15
		sim.emit({
			"kind": "spark",
			"x": 0.0,
			"y": 0.2,
			"z": 0.0,
			"vx": cos(theta) * out,
			"vy": FxScript.between(rand, 6.0, 10.0),
			"vz": sin(theta) * out,
			"delay": BURST_AT + FxScript.between(rand, 0.0, 0.15),
			"life": FxScript.between(rand, 2.2, 3.4),
			"size": FxScript.between(rand, 0.08, 0.12),
			"grow": 0.55,
			"gravity": 3.2,
			"drag": 1.7,
			"restitution": 0.3,
			"friction": 0.5,
			"collides": true,
			"color": (GOLD_PALE if gold else FxScript.mix(VIOLET_PALE, MAGENTA, rand.randf() * 0.6)),
			"colorEnd": (GOLD if gold else VIOLET),
			"alpha": 0.85
		})
	# Ground splash: fast low sparks racing out with the shockwave, hopping as they go.
	var n_9: int = int(FxScript.count(28.0, density))
	for i in range(n_9):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var speed = FxScript.between(rand, 3.0, 5.5)
		sim.emit({
			"kind": "spark",
			"x": 0.0,
			"y": 0.08,
			"z": 0.0,
			"vx": cos(theta) * speed,
			"vy": FxScript.between(rand, 0.8, 2.0),
			"vz": sin(theta) * speed,
			"delay": BURST_AT,
			"life": FxScript.between(rand, 0.5, 0.8),
			"size": FxScript.between(rand, 0.06, 0.09),
			"grow": 0.4,
			"gravity": 8.0,
			"drag": 1.6,
			"restitution": 0.35,
			"friction": 0.35,
			"collides": true,
			"color": VIOLET_PALE,
			"colorEnd": VIOLET
		})


static func emit_wisp_column(sim, rand, density):
	# Glowing wisps spiral up out of the spot.
	var n_10: int = int(FxScript.count(22.0, density))
	for i in range(n_10):
		var a = i * 0.9 + FxScript.between(rand, -0.3, 0.3)
		var r = FxScript.between(rand, 0.08, 0.22)
		sim.emit({
			"kind": "fire",
			"x": cos(a) * r,
			"y": 0.2,
			"z": sin(a) * r,
			"vx": -sin(a) * 0.7,
			"vy": FxScript.between(rand, 1.8, 3.0),
			"vz": cos(a) * 0.7,
			"delay": BURST_AT + 0.25 + i * 0.07,
			"life": FxScript.between(rand, 1.3, 1.9),
			"size": FxScript.between(rand, 0.12, 0.18),
			"grow": 1.6,
			"drag": 0.9,
			"gravity": -0.4,
			"color": FxScript.mix(MAGENTA, VIOLET_PALE, rand.randf() * 0.5),
			"colorEnd": VIOLET_DEEP,
			"alpha": 0.55
		})
	# Soft violet haze that rises behind the wisps and spreads.
	var n_11: int = int(FxScript.count(12.0, density))
	for i in range(n_11):
		sim.emit({
			"kind": "smoke",
			"x": FxScript.between(rand, -0.15, 0.15),
			"y": 0.2,
			"z": FxScript.between(rand, -0.15, 0.15),
			"vx": FxScript.between(rand, -0.2, 0.2),
			"vy": FxScript.between(rand, 0.6, 1.1),
			"vz": FxScript.between(rand, -0.2, 0.2),
			"delay": BURST_AT + 0.15 + i * 0.09,
			"life": FxScript.between(rand, 2.2, 3.0),
			"size": FxScript.between(rand, 0.22, 0.3),
			"grow": 3.0,
			"drag": 1.0,
			"gravity": -0.2,
			"color": WISP,
			"colorEnd": WISP_END,
			"alpha": 0.5
		})


static func reveal_empire_fx(sim, rand, density):
	emit_gathering(sim, rand, density)
	emit_veil(sim, rand, density)
	emit_burst_core(sim, rand, density)
	emit_eye(sim, rand, density)
	emit_shards(sim, rand, density)
	emit_wisp_column(sim, rand, density)
	return [
			{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": BURST_AT, "durationSec": 0.28, "radius": 1.1, "color": VIOLET_PALE, "alpha": 0.8},
			{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": BURST_AT + 0.02, "durationSec": 0.75, "radius": 2.8, "color": MAGENTA, "alpha": 0.95},
			{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": BURST_AT + 0.14, "durationSec": 0.95, "radius": 3.6, "color": GOLD, "alpha": 0.45},
			{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": EYE_AT, "durationSec": EYE_OPEN_SEC, "radius": EYE_HALF_LENGTH * 0.75, "color": VIOLET_DEEP, "alpha": 0.4}
		]

