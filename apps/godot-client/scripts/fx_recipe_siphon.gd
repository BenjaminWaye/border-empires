class_name FxRecipeSiphon
extends RefCounted
## Port of packages/client/src/client-fx-physics/ability-recipes/fx-siphon.ts (fx script recipe).


# Siphon cast on a target tile (siphonFxQueue). A siphon drains the tile's
# output to the caster's tower, so the cast is an implosion, not a blast:
#
#   1. the ground cracks: chunks of the tile are torn up and dragged inward
#      and upward toward a point above the tile, kicking up a ring of dust
#      that is sucked in after them;
#   2. motes stream out of the ground and spiral in and up, red as they leave
#      the victim's land and teal as they reach the drain (the bespoke layer in
#      client-map-3d-siphon-fx uses the same pair);
#   3. collapse: everything crushes into a dense knot that pulses once and
#      shoots up toward the caster as a teal stream, while the crushed husks
#      drop back onto the drained tile.
#
# The sim has no force fields, so the spiralling motes are keyframed: each
# mote is a chain of short overlapping glows, each one moving along the
# spiral's tangent for its slice of the path.

const COLLAPSE_SEC := 1.55
const KNOT_Y := 1.6

const RED := Color("#ff2a6a")
const RED_DEEP := Color("#8a0a2a")
const TEAL := Color("#2ff0c8")
const TEAL_LIGHT := Color("#9bfff0")
const GOLD := Color("#ff9ad0")
const EARTH := Color("#6b4a36")
const EARTH_DARK := Color("#2a1712")
const HUSK := Color("#5a4440")
const DUST := Color("#5a1a2a")
const DUST_END := Color("#2a1420")


## A path spawn: {kind, at: Callable(t) -> {x, y, z}, startSec, durationSec,
## segments, size, color: Callable(t) -> Color, alpha? (1)}.
## Emits one mote that follows a curved path, as a chain of short overlapping straight-line glows. 

static func emit_along_path(sim, path):
	var slice = path.durationSec / path.segments
	for i in range(int(path.segments)):
		var t0 = float(i) / path.segments
		var t1 = float(i + 1.0) / path.segments
		var a = path.at.call(t0)
		var b = path.at.call(t1)
		sim.emit({
			"kind": path.kind,
			"x": a.x,
			"y": a.y,
			"z": a.z,
			"vx": (b.x - a.x) / slice,
			"vy": (b.y - a.y) / slice,
			"vz": (b.z - a.z) / slice,
			"delay": path.startSec + i * slice,
			# Overlap the next link so the chain reads as one continuous streak.
			"life": slice * 2.6,
			"size": path.size,
			"color": path.color.call(t0),
			"colorEnd": path.color.call(t1),
			"alpha": path.get("alpha", 1.0),
			"collides": false
		})


static func emit_spiral_motes(sim, rand, density):
	var n_1: int = int(FxScript.count(22.0, density))
	for i in range(n_1):
		var theta0 = (float(i) / n_1) * PI * 2.0 + FxScript.between(rand, -0.2, 0.2)
		var r0 = FxScript.between(rand, 1.1, 1.8)
		var turns = FxScript.between(rand, 0.7, 1.1)
		var startSec = FxScript.between(rand, 0.05, 0.6)
		var durationSec = COLLAPSE_SEC - startSec
		var spiral := func(t: float) -> Dictionary:
			var ease = t * t * (3.0 - 2.0 * t)
			var radius = r0 * (1.0 - ease)
			var theta = theta0 + turns * PI * 2.0 * ease
			return {"x": cos(theta) * radius, "y": 0.08 + (KNOT_Y - 0.08) * ease * ease, "z": sin(theta) * radius}
		emit_along_path(sim, {
			"kind": "spark",
			"at": spiral,
			"startSec": startSec,
			"durationSec": durationSec,
			"segments": FxScript.count(10.0, density),
			"size": FxScript.between(rand, 0.08, 0.12),
			"color": func(t: float) -> Color: return FxScript.mix(RED, GOLD, t * 0.6) if t < 0.5 else FxScript.mix(GOLD, TEAL, (t - 0.5) * 2.0),
			"alpha": 0.95,
		})


static func emit_torn_ground(sim, rand, density):
	# Chunks ripped out of the tile, dragged in and up toward the knot, tumbling.
	var n_2: int = int(FxScript.count(20.0, density))
	for i in range(n_2):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var radius = FxScript.between(rand, 0.5, 1.4)
		var x = cos(theta) * radius
		var z = sin(theta) * radius
		var delay = FxScript.between(rand, 0.1, 0.75)
		var life = COLLAPSE_SEC - delay + 0.05
		# A little sideways swirl on the way in.
		var swirl = 0.35
		sim.emit({
			"kind": "debris",
			"x": x,
			"y": 0.06,
			"z": z,
			"vx": (-x - z * swirl) / life,
			"vy": (KNOT_Y - 0.06) / life,
			"vz": (-z + x * swirl) / life,
			"delay": delay,
			"life": life,
			"size": FxScript.between(rand, 0.07, 0.12),
			"spin": FxScript.between(rand, -10.0, 10.0),
			"color": FxScript.mix(EARTH, EARTH_DARK, rand.randf()),
			"colorEnd": RED_DEEP,
			"collides": false
		})
	# Dust ring: kicked up around the edge, then dragged inward along the ground.
	var n_3: int = int(FxScript.count(12.0, density))
	for i in range(n_3):
		var theta = (float(i) / n_3) * PI * 2.0 + FxScript.between(rand, -0.2, 0.2)
		var radius = FxScript.between(rand, 1.3, 1.8)
		var life = FxScript.between(rand, 1.4, 1.9)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * radius,
			"y": 0.1,
			"z": sin(theta) * radius,
			"vx": -cos(theta) * radius * 0.75,
			"vy": 0.15,
			"vz": -sin(theta) * radius * 0.75,
			"delay": FxScript.between(rand, 0.0, 0.3),
			"life": life,
			"size": FxScript.between(rand, 0.22, 0.3),
			"grow": 1.8,
			"drag": 0.4,
			"color": DUST,
			"colorEnd": DUST_END,
			"alpha": 0.7
		})
	# Red glow bleeding up through the cracks while the tile is drained.
	var n_4: int = int(FxScript.count(5.0, density))
	for i in range(n_4):
		sim.emit({
			"kind": "smoke",
			"x": FxScript.between(rand, -0.35, 0.35),
			"y": 0.06,
			"z": FxScript.between(rand, -0.35, 0.35),
			"vx": 0.0,
			"vy": 0.05,
			"vz": 0.0,
			"delay": 0.05 + i * 0.1,
			"life": COLLAPSE_SEC + 0.4 - i * 0.1,
			"size": 0.32,
			"grow": 1.8,
			"color": RED_DEEP,
			"colorEnd": DUST_END,
			"alpha": 0.6,
			"collides": false
		})


static func emit_collapse(sim, rand, density):
	# The knot: a dense teal core that swells as the drain fills it, then pops.
	var n_5: int = int(FxScript.count(5.0, density))
	for i in range(n_5):
		sim.emit({
			"kind": "fire",
			"x": 0.0,
			"y": KNOT_Y,
			"z": 0.0,
			"vx": 0.0,
			"vy": 0.0,
			"vz": 0.0,
			"delay": 0.6 + i * 0.12,
			"life": COLLAPSE_SEC - 0.6 - i * 0.12 + 0.2,
			"size": 0.14,
			"grow": 3.0,
			"color": RED_DEEP,
			"colorEnd": TEAL,
			"alpha": 0.5,
			"collides": false
		})
	# The drained essence shoots off upward toward the caster's tower.
	var n_6: int = int(FxScript.count(26.0, density))
	for i in range(n_6):
		sim.emit({
			"kind": "spark",
			"x": FxScript.between(rand, -0.05, 0.05),
			"y": KNOT_Y,
			"z": FxScript.between(rand, -0.05, 0.05),
			"vx": FxScript.between(rand, -0.35, 0.35),
			"vy": FxScript.between(rand, 4.5, 8.0),
			"vz": FxScript.between(rand, -0.35, 0.35),
			"delay": COLLAPSE_SEC + i * 0.014,
			"life": FxScript.between(rand, 0.6, 0.9),
			"size": FxScript.between(rand, 0.1, 0.15),
			"grow": 0.5,
			"drag": 0.8,
			"color": TEAL_LIGHT,
			"colorEnd": TEAL,
			"collides": false
		})
	# Collapse flash: a short inward-feeling crush of glow at the knot.
	var n_7: int = int(FxScript.count(3.0, density))
	for i in range(n_7):
		sim.emit({"kind": "fire", "x": 0.0, "y": KNOT_Y, "z": 0.0, "vx": 0.0, "vy": 0.6, "vz": 0.0, "delay": COLLAPSE_SEC + i * 0.04, "life": 0.35, "size": 0.45, "grow": 0.25, "color": TEAL_LIGHT, "colorEnd": TEAL, "alpha": 0.7, "collides": false})
	# A teal plume carries the stream's body up and away.
	var n_8: int = int(FxScript.count(8.0, density))
	for i in range(n_8):
		sim.emit({
			"kind": "fire",
			"x": FxScript.between(rand, -0.06, 0.06),
			"y": KNOT_Y + 0.1,
			"z": FxScript.between(rand, -0.06, 0.06),
			"vx": 0.0,
			"vy": FxScript.between(rand, 2.6, 3.6),
			"vz": 0.0,
			"delay": COLLAPSE_SEC + 0.03 + i * 0.05,
			"life": FxScript.between(rand, 0.6, 0.8),
			"size": FxScript.between(rand, 0.2, 0.26),
			"grow": 0.4,
			"drag": 0.6,
			"color": TEAL,
			"colorEnd": TEAL_LIGHT,
			"alpha": 0.65,
			"collides": false
		})
	# Husks: the crushed, drained matter drops back onto the tile and bounces to rest.
	var n_9: int = int(FxScript.count(12.0, density))
	for i in range(n_9):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var outward = FxScript.between(rand, 0.4, 1.4)
		sim.emit({
			"kind": "debris",
			"x": 0.0,
			"y": KNOT_Y,
			"z": 0.0,
			"vx": cos(theta) * outward,
			"vy": FxScript.between(rand, 0.3, 1.4),
			"vz": sin(theta) * outward,
			"delay": COLLAPSE_SEC + 0.02,
			"life": FxScript.between(rand, 1.8, 2.5),
			"size": FxScript.between(rand, 0.06, 0.1),
			"gravity": 9.0,
			"drag": 0.3,
			"restitution": FxScript.between(rand, 0.25, 0.4),
			"friction": 0.4,
			"spin": FxScript.between(rand, -14.0, 14.0),
			"color": FxScript.mix(HUSK, EARTH_DARK, rand.randf()),
			"collides": true
		})
	# A few spent embers drifting down after it.
	var n_10: int = int(FxScript.count(10.0, density))
	for i in range(n_10):
		sim.emit({
			"kind": "spark",
			"x": FxScript.between(rand, -0.5, 0.5),
			"y": KNOT_Y + FxScript.between(rand, -0.2, 0.3),
			"z": FxScript.between(rand, -0.5, 0.5),
			"vx": FxScript.between(rand, -0.2, 0.2),
			"vy": FxScript.between(rand, -0.1, 0.3),
			"vz": FxScript.between(rand, -0.2, 0.2),
			"delay": COLLAPSE_SEC + FxScript.between(rand, 0.05, 0.4),
			"life": FxScript.between(rand, 1.0, 1.6),
			"size": FxScript.between(rand, 0.04, 0.06),
			"gravity": 0.6,
			"drag": 1.5,
			"color": TEAL,
			"colorEnd": RED_DEEP
		})


static func siphon_fx(sim, rand, density):
	emit_torn_ground(sim, rand, density)
	emit_spiral_motes(sim, rand, density)
	emit_collapse(sim, rand, density)
	return [
						{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": COLLAPSE_SEC, "durationSec": 0.5, "radius": 0.6, "color": TEAL, "alpha": 0.7},
			{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": COLLAPSE_SEC, "durationSec": 0.7, "radius": 1.6, "color": TEAL, "alpha": 0.7}
		]

