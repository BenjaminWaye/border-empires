class_name FxRecipeAegisLock
extends RefCounted
## Port of packages/client/src/client-fx-physics/ability-recipes/fx-aegis-lock.ts (fx script recipe).

const AEGIS_APEX_SEC := FxRecipeAegisDome.AEGIS_APEX_SEC
const AEGIS_CYAN := FxRecipeAegisDome.AEGIS_CYAN
const AEGIS_DEEP := FxRecipeAegisDome.AEGIS_DEEP
const AEGIS_FIELD_RADIUS := FxRecipeAegisDome.AEGIS_FIELD_RADIUS
const AEGIS_GOLD := FxRecipeAegisDome.AEGIS_GOLD
const AEGIS_ICE := FxRecipeAegisDome.AEGIS_ICE
const AEGIS_TINT := FxRecipeAegisDome.AEGIS_TINT
const AEGIS_WALL_SEC := FxRecipeAegisDome.AEGIS_WALL_SEC
const AEGIS_WHITE := FxRecipeAegisDome.AEGIS_WHITE

# Aegis Lock cast (aegisLockFxQueue): the moment the protective field locks
# over the whole 30-tile area. The long-lived field itself is only a thin
# boundary ring (client-map-3d-aegis-lock-fx); this one-shot shows the field
# forming, in the same cyan and ice-white with gold accents:
#
#   1. cast (0-0.4 s): a crystal flash and core burst on the caster's tile;
#   2. spread (0.3-1.55 s): a wave races out across the ground to the
#      perimeter, glints skimming along its front on every spoke;
#   3. rise (1.55-3.1 s): the perimeter flares into a wall of light and
#      streams of motes climb a flattened dome to meet at the apex;
#   4. settle (3.1-5.5 s): the dome lattice goes out top-down as glitter
#      drifts down, leaving the boundary ring layer.
#
# Phases 3-4 live in fx-aegis-lock-dome.ts.

const R := AEGIS_FIELD_RADIUS
## The spreading wave: a ground ring from WAVE_FROM tiles to the perimeter, eased out. 
const WAVE_AT := 0.3
const WAVE_DUR := AEGIS_WALL_SEC - WAVE_AT
const WAVE_FROM := 0.6

## Seconds until the wave ring (fxMarkFrame's ease-out growth) reaches radius r. 

static func wave_time(r):
	return WAVE_AT + WAVE_DUR * (1.0 - sqrt(maxf(0.0, 1.0 - (r - WAVE_FROM) / (R - WAVE_FROM))))

## The wave front's outward speed at radius r, tiles/s. 

static func wave_speed(r):
	return (2.0 * (R - WAVE_FROM) * sqrt(maxf(0.0, 1.0 - (r - WAVE_FROM) / (R - WAVE_FROM)))) / WAVE_DUR


static func emit_cast(sim, rand, density):
	var n_1: int = int(FxScript.count(6.0, density))
	for i in range(n_1):
		sim.emit({"kind": "fire", "x": 0.0, "y": 0.3 + i * 0.15, "z": 0.0, "vx": 0.0, "vy": FxScript.between(rand, 0.4, 1.2), "vz": 0.0, "delay": i * 0.03, "life": FxScript.between(rand, 0.5, 0.75), "size": FxScript.between(rand, 0.4, 0.6), "grow": 2.0, "drag": 2.5, "color": AEGIS_WHITE, "colorEnd": AEGIS_DEEP, "alpha": 0.75, "collides": false})
	# A shaft of crystal light shot straight up from the tile.
	var n_2: int = int(FxScript.count(8.0, density))
	for i in range(n_2):
		sim.emit({"kind": "spark", "x": FxScript.between(rand, -0.1, 0.1), "y": 0.3, "z": FxScript.between(rand, -0.1, 0.1), "vx": 0.0, "vy": FxScript.between(rand, 7.0, 12.0), "vz": 0.0, "delay": 0.02 + i * 0.02, "life": 0.6, "size": 0.3, "grow": 0.5, "drag": 2.2, "color": (AEGIS_GOLD if i % 3 == 0.0 else AEGIS_WHITE), "colorEnd": AEGIS_CYAN, "collides": false})
	# Crystal shards bursting out of the tile and tumbling down.
	var n_3: int = int(FxScript.count(16.0, density))
	for i in range(n_3):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var speed = FxScript.between(rand, 2.0, 4.5)
		sim.emit({
			"kind": "debris",
			"x": 0.0,
			"y": 0.2,
			"z": 0.0,
			"vx": cos(theta) * speed,
			"vy": FxScript.between(rand, 3.0, 6.0),
			"vz": sin(theta) * speed,
			"delay": 0.05,
			"life": FxScript.between(rand, 1.3, 1.8),
			"size": FxScript.between(rand, 0.1, 0.16),
			"gravity": 10.0,
			"drag": 0.4,
			"restitution": 0.4,
			"friction": 0.4,
			"spin": FxScript.between(rand, -14.0, 14.0),
			"color": Color("#a6e9ff"),
			"colorEnd": Color("#5a9ed8"),
			"collides": true
		})

## Glints riding the wave front out along every spoke, a normal-blend tint trailing them over the grass. 

static func emit_spread(sim, rand, density):
	var spokes = FxScript.count(32.0, density)
	var samples = 8.0
	var r0 = 2.5
	var step = (R - r0) / (samples - 1.0)
	for s in range(int(spokes)):
		var theta = ((s + FxScript.between(rand, -0.2, 0.2)) / spokes) * PI * 2.0
		var cs = cos(theta)
		var sn = sin(theta)
		for j in range(int(samples)):
			var r = r0 + j * step
			var next = minf(R, r + step)
			var at = wave_time(r)
			var speed = wave_speed(r)
			# Overlapping links so each spoke reads as one streak running with the front.
			var life = maxf(0.25, (wave_time(next) - at) * 2.2)
			sim.emit({"kind": "spark", "x": cs * r, "y": 0.25, "z": sn * r, "vx": cs * speed * 0.8, "vy": 0.0, "vz": sn * speed * 0.8, "delay": at, "life": life, "size": 0.5 + 0.12 * (float(j) / samples), "grow": 0.6, "drag": 1.5, "color": (AEGIS_GOLD if j == samples - 1.0 or s % 8 == 0.0 else AEGIS_WHITE), "colorEnd": AEGIS_CYAN, "alpha": 0.95, "collides": false})
			if j % 4 == 2.0:
				sim.emit({"kind": "smoke", "x": cs * r, "y": 0.15, "z": sn * r, "vx": cs * speed * 0.3, "vy": 0.1, "vz": sn * speed * 0.3, "delay": at, "life": 0.9, "size": 0.9, "grow": 1.8, "drag": 2.0, "color": AEGIS_TINT, "colorEnd": FxScript.mix(AEGIS_TINT, AEGIS_ICE, 0.5), "alpha": 0.28})
		# One crystal shard per spoke kicked up by the front as it passes.
		var kick = FxScript.between(rand, 6.0, R - 3.0)
		sim.emit({
			"kind": "debris",
			"x": cs * kick,
			"y": 0.15,
			"z": sn * kick,
			"vx": cs * FxScript.between(rand, 1.0, 2.5),
			"vy": FxScript.between(rand, 2.5, 4.5),
			"vz": sn * FxScript.between(rand, 1.0, 2.5),
			"delay": wave_time(kick),
			"life": FxScript.between(rand, 1.0, 1.4),
			"size": FxScript.between(rand, 0.12, 0.18),
			"gravity": 10.0,
			"drag": 0.4,
			"restitution": 0.35,
			"friction": 0.5,
			"spin": FxScript.between(rand, -12.0, 12.0),
			"color": AEGIS_ICE,
			"colorEnd": Color("#5a9ed8"),
			"collides": true
		})


static func aegis_lock_fx(sim, rand, density):
	emit_cast(sim, rand, density)
	emit_spread(sim, rand, density)
	FxRecipeAegisDome.emit_aegis_dome(sim, rand, density)
	return [
			# 1. cast flash on the tile.
			{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": 0.0, "durationSec": 0.6, "radius": 2.4, "color": AEGIS_ICE, "alpha": 0.4},
			# 2. the wave: a crisp front plus a soft wash just behind it.
			{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": WAVE_AT, "durationSec": WAVE_DUR, "fromRadius": WAVE_FROM, "radius": R, "width": 0.8, "sustain": 0.7, "color": AEGIS_ICE, "alpha": 1.0},
			{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": WAVE_AT + 0.05, "durationSec": WAVE_DUR, "fromRadius": WAVE_FROM, "radius": R - 0.6, "width": 3.0, "sustain": 0.5, "color": AEGIS_DEEP, "alpha": 0.35},
			# 3. the perimeter locks: a bright band at the rim.
			{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": AEGIS_WALL_SEC - 0.05, "durationSec": 1.8, "fromRadius": R - 0.6, "radius": R + 0.2, "width": 0.7, "sustain": 0.4, "color": AEGIS_CYAN, "alpha": 0.85},
			# Apex light falling on the ground, and an echo pulse out to the rim.
			{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": AEGIS_APEX_SEC, "durationSec": 0.9, "radius": 8.0, "color": AEGIS_ICE, "alpha": 0.1},
			{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": AEGIS_APEX_SEC, "durationSec": 1.4, "fromRadius": 2.0, "radius": R, "width": 0.5, "sustain": 0.3, "color": AEGIS_CYAN, "alpha": 0.6}
		]

