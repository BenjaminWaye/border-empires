class_name FxRecipeAstralLaunch
extends RefCounted
## Port of packages/client/src/client-fx-physics/ability-recipes/fx-astral-dock-launch.ts (fx script recipe).


# Astral Dock launch (astralDockLaunchFxQueue): a ship lifting off skyward.
#
#   1. ignition: vents hiss steam and the drive spits sparks onto the pad
#      while a pale glow builds under the dock;
#   2. lift-off: a launch flash and shockwave, a skirt of dust and gravel
#      blasted outward along the ground, exhaust sparks skittering across
#      the pad;
#   3. the ship's drive climbs, accelerating, shedding a white-cyan exhaust
#      plume and leaving a pale contrail column that lingers and spreads.

const LIFTOFF_SEC := 0.5
const ASCENT_SEC := 1.15
const SHIP_START_Y := 0.35
const SHIP_V0 := 0.6
const SHIP_ACCEL := 9.0

const CORE := Color(0.92, 0.99, 1.0)
const CYAN := Color(0.47, 0.91, 1.0)
const ASTRAL := Color(0.88, 0.83, 1.0)
const VIOLET := Color(0.45, 0.32, 0.85)
const STEAM := Color(0.85, 0.88, 0.92)
const CONTRAIL := Color(0.78, 0.8, 0.86)
const DUST := Color(0.62, 0.56, 0.47)
const GRAVEL := Color(0.5, 0.46, 0.4)
const GRAVEL_DARK := Color(0.28, 0.26, 0.24)

## Height of the ship `t` seconds after lift-off. 

static func ship_y(t):
	return SHIP_START_Y + SHIP_V0 * t + 0.5 * SHIP_ACCEL * t * t

static func ship_vy(t):
	return SHIP_V0 + SHIP_ACCEL * t


static func emit_ignition(sim, rand, density):
	# Steam venting sideways from under the dock.
	var n_1: int = int(FxScript.count(10.0, density))
	for i in range(n_1):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var speed = FxScript.between(rand, 0.6, 1.2)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * 0.25,
			"y": 0.08,
			"z": sin(theta) * 0.25,
			"vx": cos(theta) * speed,
			"vy": FxScript.between(rand, 0.3, 0.7),
			"vz": sin(theta) * speed,
			"delay": FxScript.between(rand, 0.0, LIFTOFF_SEC - 0.1),
			"life": FxScript.between(rand, 0.9, 1.4),
			"size": FxScript.between(rand, 0.12, 0.18),
			"grow": 2.6,
			"drag": 2.0,
			"gravity": -0.2,
			"color": STEAM,
			"colorEnd": CONTRAIL,
			"alpha": 0.5,
			"collides": false
		})
	# The drive coughing sparks onto the pad.
	var n_2: int = int(FxScript.count(14.0, density))
	for i in range(n_2):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var speed = FxScript.between(rand, 1.0, 2.2)
		sim.emit({
			"kind": "spark",
			"x": 0.0,
			"y": 0.2,
			"z": 0.0,
			"vx": cos(theta) * speed,
			"vy": FxScript.between(rand, 0.4, 1.4),
			"vz": sin(theta) * speed,
			"delay": FxScript.between(rand, 0.1, LIFTOFF_SEC),
			"life": FxScript.between(rand, 0.35, 0.6),
			"size": 0.04,
			"grow": 0.5,
			"gravity": 6.0,
			"drag": 1.0,
			"restitution": 0.35,
			"friction": 0.3,
			"collides": true,
			"color": CORE,
			"colorEnd": CYAN
		})
	# Glow building beneath the hull.
	var n_3: int = int(FxScript.count(4.0, density))
	for i in range(n_3):
		sim.emit({"kind": "fire", "x": 0.0, "y": 0.18, "z": 0.0, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": 0.1 + i * 0.08, "life": LIFTOFF_SEC - i * 0.08, "size": 0.18 + i * 0.05, "grow": 1.4, "color": CYAN, "colorEnd": CORE, "alpha": 0.5, "collides": false})


static func emit_ship_and_plume(sim, rand, density):
	# The ship's drive: a bright core with a soft halo, rising on the exact
	# same accelerating curve the exhaust below is shed along.
	for drive: Array in [[0.2, CORE, 1.0], [0.42, CYAN, 0.6]]:
		sim.emit({"kind": "fire", "x": 0.0, "y": SHIP_START_Y, "z": 0.0, "vx": 0.0, "vy": SHIP_V0, "vz": 0.0, "gravity": -SHIP_ACCEL, "delay": LIFTOFF_SEC, "life": ASCENT_SEC, "size": drive[0], "color": drive[1], "colorEnd": ASTRAL, "alpha": drive[2], "collides": false})
	# Exhaust: each burst appears at the drive's position at that instant and
	# is blown downward, so the plume stretches out under the climbing ship.
	var plume = FxScript.count(60.0, density)
	for i in range(int(plume)):
		var t = ASCENT_SEC * (float(i) / plume) * (float(i) / plume) * 0.9 + FxScript.between(rand, 0.0, 0.02)
		sim.emit({
			"kind": "fire",
			"x": FxScript.between(rand, -0.04, 0.04),
			"y": ship_y(t) - 0.12,
			"z": FxScript.between(rand, -0.04, 0.04),
			"vx": FxScript.between(rand, -0.35, 0.35),
			"vy": ship_vy(t) * 0.2 - FxScript.between(rand, 2.0, 3.4),
			"vz": FxScript.between(rand, -0.35, 0.35),
			"delay": LIFTOFF_SEC + t,
			"life": FxScript.between(rand, 0.3, 0.5),
			"size": FxScript.between(rand, 0.15, 0.24),
			"grow": 1.8,
			"drag": 3.0,
			"color": (CORE if i % 4 == 0.0 else CYAN),
			"colorEnd": VIOLET,
			"alpha": 0.7,
			"collides": false
		})
	# Contrail: pale puffs left hanging along the climb, drifting and swelling.
	var trail = FxScript.count(28.0, density)
	for i in range(int(trail)):
		var t = ASCENT_SEC * 0.85 * (float(i) / trail)
		sim.emit({
			"kind": "smoke",
			"x": FxScript.between(rand, -0.06, 0.06),
			"y": ship_y(t) - 0.2,
			"z": FxScript.between(rand, -0.06, 0.06),
			"vx": FxScript.between(rand, -0.25, 0.25),
			"vy": FxScript.between(rand, -0.1, 0.15),
			"vz": FxScript.between(rand, -0.25, 0.25),
			"delay": LIFTOFF_SEC + t + 0.05,
			"life": FxScript.between(rand, 2.2, 3.0),
			"size": FxScript.between(rand, 0.18, 0.26),
			"grow": 3.4,
			"drag": 1.5,
			"color": CONTRAIL,
			"colorEnd": FxScript.mix(CONTRAIL, ASTRAL, 0.5),
			"alpha": 0.55,
			"collides": false
		})


static func emit_liftoff_blast(sim, rand, density):
	# Dust skirt shoved outward along the ground by the drive wash.
	var n_4: int = int(FxScript.count(30.0, density))
	for i in range(n_4):
		var theta = (float(i) / n_4) * PI * 2.0 + FxScript.between(rand, -0.3, 0.3)
		var speed = FxScript.between(rand, 1.6, 3.8)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * 0.25,
			"y": 0.1,
			"z": sin(theta) * 0.25,
			"vx": cos(theta) * speed,
			"vy": FxScript.between(rand, 0.1, 0.4),
			"vz": sin(theta) * speed,
			"delay": LIFTOFF_SEC + FxScript.between(rand, 0.0, 0.25),
			"life": FxScript.between(rand, 1.6, 2.4),
			"size": FxScript.between(rand, 0.16, 0.24),
			"grow": 3.0,
			"drag": 2.2,
			"gravity": -0.05,
			"color": DUST,
			"colorEnd": FxScript.mix(DUST, CONTRAIL, 0.5),
			"alpha": 0.6,
			"collides": false
		})
	# Launch cloud: heavy pale billows rolling out of the pad and hanging there.
	var n_5: int = int(FxScript.count(12.0, density))
	for i in range(n_5):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var speed = FxScript.between(rand, 0.5, 1.2)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * 0.2,
			"y": 0.15,
			"z": sin(theta) * 0.2,
			"vx": cos(theta) * speed,
			"vy": FxScript.between(rand, 0.3, 0.8),
			"vz": sin(theta) * speed,
			"delay": LIFTOFF_SEC + 0.1 + i * 0.05,
			"life": FxScript.between(rand, 2.2, 3.0),
			"size": FxScript.between(rand, 0.24, 0.32),
			"grow": 3.0,
			"drag": 1.2,
			"gravity": -0.1,
			"color": STEAM,
			"colorEnd": CONTRAIL,
			"alpha": 0.55,
			"collides": false
		})
	# Gravel kicked low and fast off the pad.
	var n_6: int = int(FxScript.count(20.0, density))
	for i in range(n_6):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var outward = FxScript.between(rand, 1.6, 3.0)
		sim.emit({
			"kind": "debris",
			"x": cos(theta) * 0.2,
			"y": 0.08,
			"z": sin(theta) * 0.2,
			"vx": cos(theta) * outward,
			"vy": FxScript.between(rand, 1.2, 2.6),
			"vz": sin(theta) * outward,
			"delay": LIFTOFF_SEC + FxScript.between(rand, 0.0, 0.1),
			"life": FxScript.between(rand, 1.6, 2.2),
			"size": FxScript.between(rand, 0.05, 0.08),
			"gravity": 9.0,
			"drag": 0.4,
			"restitution": FxScript.between(rand, 0.25, 0.4),
			"friction": 0.35,
			"spin": FxScript.between(rand, -14.0, 14.0),
			"color": FxScript.mix(GRAVEL, GRAVEL_DARK, rand.randf()),
			"collides": true
		})
	# Exhaust sparks skittering across the pad.
	var n_7: int = int(FxScript.count(34.0, density))
	for i in range(n_7):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var speed = FxScript.between(rand, 2.5, 5.0)
		sim.emit({
			"kind": "spark",
			"x": 0.0,
			"y": 0.12,
			"z": 0.0,
			"vx": cos(theta) * speed,
			"vy": FxScript.between(rand, 0.3, 1.6),
			"vz": sin(theta) * speed,
			"delay": LIFTOFF_SEC + FxScript.between(rand, 0.0, 0.35),
			"life": FxScript.between(rand, 0.5, 0.9),
			"size": FxScript.between(rand, 0.04, 0.06),
			"grow": 0.4,
			"gravity": 7.0,
			"drag": 1.4,
			"restitution": 0.35,
			"friction": 0.3,
			"collides": true,
			"color": CORE,
			"colorEnd": VIOLET
		})
	# Flash of the drive lighting at full burn.
	var n_8: int = int(FxScript.count(5.0, density))
	for i in range(n_8):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		sim.emit({
			"kind": "fire",
			"x": 0.0,
			"y": 0.15,
			"z": 0.0,
			"vx": cos(theta) * 0.9,
			"vy": FxScript.between(rand, 0.2, 0.6),
			"vz": sin(theta) * 0.9,
			"delay": LIFTOFF_SEC + i * 0.02,
			"life": FxScript.between(rand, 0.4, 0.6),
			"size": FxScript.between(rand, 0.28, 0.36),
			"grow": 2.0,
			"drag": 3.0,
			"color": CORE,
			"colorEnd": VIOLET,
			"alpha": 0.6
		})

const MARKS := [
	{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": 0.08, "durationSec": LIFTOFF_SEC, "radius": 0.45, "color": CYAN, "alpha": 0.45},
	{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": LIFTOFF_SEC, "durationSec": 0.45, "radius": 1.3, "color": CORE, "alpha": 0.85},
	{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": LIFTOFF_SEC, "durationSec": 0.8, "radius": 2.4, "color": CYAN, "alpha": 0.85},
	{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": LIFTOFF_SEC + 0.15, "durationSec": 1.2, "radius": 3.2, "color": ASTRAL, "alpha": 0.5}
]


static func astral_dock_launch_fx(sim, rand, density):
	emit_ignition(sim, rand, density)
	emit_liftoff_blast(sim, rand, density)
	emit_ship_and_plume(sim, rand, density)
	return MARKS.duplicate()

