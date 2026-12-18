class_name FxRecipeAegisDome
extends RefCounted
## Port of packages/client/src/client-fx-physics/ability-recipes/fx-aegis-lock-dome.ts (fx script recipe).


# Aegis Lock cast, phases 3-4 (fx-aegis-lock.ts runs the cast and the spread):
#
#   3. rise: a wall of light flares round the whole perimeter, then streams
#      of motes climb meridian arcs of a flattened dome from the perimeter to
#      the apex, leaving a lattice of motes (meridians plus a few latitude
#      rings) behind them; the apex flashes when they meet;
#   4. settle: the lattice shimmers and goes out top-down while glitter
#      drifts down through it, leaving only the long-lived boundary ring
#      (client-map-3d-aegis-lock-fx).
#
# The dome is a paraboloid y = H·(1 − (r/R)²): flat enough (H ≪ R) to stay on
# camera and off the map, and exactly the path of a mote thrown from the rim
# at constant inward speed under constant gravity, so the climbing streams
# and the lattice they leave behind share one curve.

## Protected radius in tiles; matches AEGIS_LOCK_FIELD_RADIUS_TILES (client-map-3d-fx-cast-overlays). 
const AEGIS_FIELD_RADIUS := 30.0
## Dome apex height in tiles: a flattened dome, not a 30-tile hemisphere. 
const AEGIS_DOME_HEIGHT := 9.0
## When the wave reaches the perimeter and the wall flares. 
const AEGIS_WALL_SEC := 1.55
## When the meridian streams leave the rim, and how long they take to reach the apex. 
const AEGIS_RISE_SEC := 1.8
const AEGIS_CLIMB_SEC := 1.3
const AEGIS_APEX_SEC := AEGIS_RISE_SEC + AEGIS_CLIMB_SEC
## Lattice goes out top-down: the apex at SETTLE_SEC, the rim SETTLE_SPREAD_SEC later. 
const SETTLE_SEC := 3.9
const SETTLE_SPREAD_SEC := 1.1

const AEGIS_CYAN := Color("#7fe6ff")
const AEGIS_ICE := Color("#bff6ff")
const AEGIS_WHITE := Color("#f2fdff")
const AEGIS_DEEP := Color("#2a9dff")
const AEGIS_GOLD := Color("#ffd88a")
## Normal-blend tint laid under the additive glow so it reads over green ground. 
const AEGIS_TINT := Color("#3f9fc4")

const R := AEGIS_FIELD_RADIUS
const H := AEGIS_DOME_HEIGHT

## Dome surface at climb fraction s (0 = rim, 1 = apex) along bearing theta. 

static func dome_at(theta, s):
	var radius = R * (1.0 - s)
	return {"x": cos(theta) * radius, "y": H * (1.0 - (1.0 - s) * (1.0 - s)), "z": sin(theta) * radius}

## Seconds a lattice mote at height y stays alive, so the lattice goes out from the apex down. 

static func lattice_life(birthSec, y):
	var outAt = SETTLE_SEC + (1.0 - y / H) * SETTLE_SPREAD_SEC
	# Fading is the last 35% of a life; let it start just before outAt.
	return maxf(0.6, (outAt + 0.3 - birthSec) / 0.9)


static func emit_wall(sim, rand, density):
	var n = FxScript.count(36.0, density)
	for i in range(int(n)):
		var theta = ((i + rand.randf() * 0.5) / n) * PI * 2.0
		var x = cos(theta) * R
		var z = sin(theta) * R
		var delay = AEGIS_WALL_SEC + FxScript.between(rand, 0.0, 0.12)
		# A pale tint first so the flare reads over grass.
		sim.emit({"kind": "smoke", "x": x, "y": 0.4, "z": z, "vx": 0.0, "vy": 0.4, "vz": 0.0, "delay": delay, "life": 1.4, "size": 1.1, "grow": 1.6, "drag": 1.5, "color": AEGIS_TINT, "colorEnd": Color("#9fd8ea"), "alpha": 0.32})
		sim.emit({"kind": "fire", "x": x, "y": 0.6, "z": z, "vx": 0.0, "vy": 1.4, "vz": 0.0, "delay": delay, "life": 0.8, "size": 1.3, "grow": 1.5, "drag": 2.0, "color": AEGIS_ICE, "colorEnd": AEGIS_DEEP, "alpha": 0.7, "collides": false})
		# A tall streak of light shooting up out of the wall.
		sim.emit({"kind": "spark", "x": x, "y": 0.4, "z": z, "vx": 0.0, "vy": FxScript.between(rand, 7.0, 10.0), "vz": 0.0, "delay": delay + 0.05, "life": 0.75, "size": 0.5, "grow": 0.4, "drag": 2.4, "color": AEGIS_WHITE, "colorEnd": AEGIS_CYAN, "alpha": 0.9, "collides": false})

## One stream per meridian: a chain of bright head motes climbing the arc, each leaving a lattice mote. 

static func emit_meridians(sim, rand, density, meridians):
	var segments = 9.0
	var slice = AEGIS_CLIMB_SEC / segments
	for m in range(int(meridians)):
		var theta = (float(m) / meridians) * PI * 2.0
		var start = AEGIS_RISE_SEC + FxScript.between(rand, -0.08, 0.12)
		for k in range(int(segments)):
			var s0 = float(k) / segments
			var s1 = float(k + 1.0) / segments
			var a = dome_at(theta, s0)
			var b = dome_at(theta, s1)
			var birth = start + k * slice
			# Head: one link of the climbing streak, overlapping the next.
			sim.emit({
				"kind": "spark",
				"x": a.x,
				"y": a.y,
				"z": a.z,
				"vx": (b.x - a.x) / slice,
				"vy": (b.y - a.y) / slice,
				"vz": (b.z - a.z) / slice,
				"delay": birth,
				"life": slice * 3.2,
				"size": 0.5 - 0.15 * s0,
				"color": AEGIS_WHITE,
				"colorEnd": (AEGIS_GOLD if m % 6 == 0.0 else AEGIS_ICE),
				"alpha": 0.95,
				"collides": false
			})
			# Lattice: a dimmer mote left where the head passed (skip the rim, the wall covers it).
			if k == 0.0 or (density < 0.6 and k % 2 == 1.0): continue
			sim.emit({
				"kind": "spark",
				"x": a.x,
				"y": a.y,
				"z": a.z,
				"vx": 0.0,
				"vy": 0.0,
				"vz": 0.0,
				"delay": birth + slice * 0.5,
				"life": lattice_life(birth, a.y),
				"size": 0.32,
				"grow": 0.7,
				"color": AEGIS_ICE,
				"colorEnd": AEGIS_CYAN,
				"alpha": 0.8,
				"collides": false
			})

## Latitude rings of the lattice, lighting up as the streams climb past them. 

static func emit_latitudes(sim, rand, density):
	for s: float in [0.3, 0.55, 0.78]:
		var radius = R * (1.0 - s)
		var n = FxScript.count(round(radius * 1.5), density)
		var birth = AEGIS_RISE_SEC + s * AEGIS_CLIMB_SEC
		for i in range(int(n)):
			var p = dome_at(((i + 0.5) / n) * PI * 2.0, s)
			sim.emit({
				"kind": "spark",
				"x": p.x,
				"y": p.y,
				"z": p.z,
				"vx": 0.0,
				"vy": 0.0,
				"vz": 0.0,
				"delay": birth + FxScript.between(rand, 0.0, 0.12),
				"life": lattice_life(birth, p.y),
				"size": 0.3,
				"grow": 0.7,
				"color": AEGIS_WHITE,
				"colorEnd": AEGIS_CYAN,
				"alpha": 0.6,
				"collides": false
			})


static func emit_apex(sim, rand, density):
	var n_1: int = int(FxScript.count(6.0, density))
	for i in range(n_1):
		sim.emit({"kind": "fire", "x": 0.0, "y": H, "z": 0.0, "vx": 0.0, "vy": 0.3, "vz": 0.0, "delay": AEGIS_APEX_SEC + i * 0.03, "life": FxScript.between(rand, 0.6, 0.9), "size": 0.8 + i * 0.15, "grow": 1.8, "drag": 2.0, "color": AEGIS_WHITE, "colorEnd": (AEGIS_GOLD if i % 2 == 0.0 else AEGIS_DEEP), "alpha": 0.45, "collides": false})
	# Sparks burst from the apex and slide down over the dome.
	var n_2: int = int(FxScript.count(36.0, density))
	for i in range(n_2):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var speed = FxScript.between(rand, 4.0, 9.0)
		sim.emit({
			"kind": "spark",
			"x": 0.0,
			"y": H,
			"z": 0.0,
			"vx": cos(theta) * speed,
			"vy": FxScript.between(rand, 0.5, 3.0),
			"vz": sin(theta) * speed,
			"delay": AEGIS_APEX_SEC,
			"life": FxScript.between(rand, 0.8, 1.3),
			"size": FxScript.between(rand, 0.22, 0.34),
			"grow": 0.5,
			"gravity": 5.0,
			"drag": 1.6,
			"color": (AEGIS_GOLD if i % 4 == 0.0 else AEGIS_WHITE),
			"colorEnd": AEGIS_CYAN,
			"collides": false
		})


static func emit_glitter(sim, rand, density):
	var n_3: int = int(FxScript.count(90.0, density))
	for i in range(n_3):
		var p = dome_at(FxScript.between(rand, 0.0, PI * 2.0), 1.0 - sqrt(rand.randf()))
		# Shed from the dome as it goes out above them, so the glitter also falls top-down.
		var delay = SETTLE_SEC - 0.2 + (1.0 - p.y / H) * SETTLE_SPREAD_SEC + FxScript.between(rand, 0.0, 0.3)
		sim.emit({
			"kind": "spark",
			"x": p.x,
			"y": p.y,
			"z": p.z,
			"vx": FxScript.between(rand, -0.2, 0.2),
			"vy": FxScript.between(rand, -0.6, 0.0),
			"vz": FxScript.between(rand, -0.2, 0.2),
			"delay": delay,
			"life": FxScript.between(rand, 1.1, 1.7),
			"size": FxScript.between(rand, 0.16, 0.26),
			"grow": 0.6,
			"gravity": 1.2,
			"drag": 1.2,
			"color": (AEGIS_GOLD if i % 5 == 0.0 else AEGIS_ICE),
			"colorEnd": FxScript.mix(AEGIS_CYAN, AEGIS_DEEP, 0.4),
			"collides": false
		})

## Phases 3-4: wall, meridian streams and lattice, apex flash, top-down fade and glitter. 

static func emit_aegis_dome(sim, rand, density):
	emit_wall(sim, rand, density)
	emit_meridians(sim, rand, density, FxScript.count(36.0, density))
	emit_latitudes(sim, rand, density)
	emit_apex(sim, rand, density)
	emit_glitter(sim, rand, density)

