class_name FxRecipeRetortRecast
extends RefCounted
## Port of packages/client/src/client-fx-physics/ability-recipes/fx-retort-recast.ts (fx script recipe).


# Matterwright Retort recast of a resource tile (retortRecastFxQueue). The
# retort transmutes what the tile yields, so the cast takes the old matter
# apart and rains the new one down:
#
#   1. lift: chunks of the old deposit tear loose and float up, tumbling,
#      while white-gold motes orbit them like a crucible's stirring;
#   2. transmute: the chunks crush into a flash above the tile and a
#      shockwave washes over it;
#   3. recast: fragments in the new resource's colours rain down, bounce and
#      settle, with glittering sparks and a low mist of the new matter.
#
# Colours follow the bespoke layer in client-map-3d-retort-recast-fx. FARM
# is a golden yellow-green rather than leaf green, with more dark olive
# pieces among the fragments, so the new matter reads against grass.


## Palette per target resource: primary, secondary, dark; optional primaryShare /
## darkShare (share of recast fragments in primary / dark) and mistEnd (defaults to dark).
const PALETTE := {
	"FARM": {"primary": Color("#e2f04e"), "secondary": Color("#ffc53a"), "dark": Color("#4a3f12"), "primaryShare": 0.45, "darkShare": 0.25, "mistEnd": Color("#a88a24")},
	"UMBRITE": {"primary": Color("#d2a45f"), "secondary": Color("#78e0a0"), "dark": Color("#4a3520")},
	"TITANIUM": {"primary": Color("#c7d2dc"), "secondary": Color("#6f89a2"), "dark": Color("#3a4552")},
	"GEMS": {"primary": Color("#71e9ff"), "secondary": Color("#cc8cff"), "dark": Color("#2a4a6a")}
}

const TRANSMUTE_SEC := 1.15
const CRUCIBLE_Y := 1.3

const WHITE := Color(1.0, 1.0, 1.0)
const RETORT_GLOW := Color("#dffaff")
const AMBER := Color("#ffb347")
const OLD_MATTER := Color("#7c7672")
const OLD_MATTER_DARK := Color("#3a3634")


static func emit_lift(sim, rand, density):
	# Old matter: chunks rip loose, rise with a swirl and converge on the crucible point.
	var n_1: int = int(FxScript.count(18.0, density))
	for i in range(n_1):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var radius = FxScript.between(rand, 0.4, 1.05)
		var x = cos(theta) * radius
		var z = sin(theta) * radius
		var delay = FxScript.between(rand, 0.0, 0.35)
		var life = TRANSMUTE_SEC - delay + 0.08
		var swirl = 0.8
		sim.emit({
			"kind": "debris",
			"x": x,
			"y": 0.08,
			"z": z,
			"vx": (-x * 0.85 - z * swirl) / life,
			"vy": (CRUCIBLE_Y + FxScript.between(rand, -0.25, 0.25) - 0.08) / life,
			"vz": (-z * 0.85 + x * swirl) / life,
			"delay": delay,
			"life": life,
			"size": FxScript.between(rand, 0.1, 0.15),
			"spin": FxScript.between(rand, -9.0, 9.0),
			"color": FxScript.mix(OLD_MATTER, OLD_MATTER_DARK, rand.randf()),
			"colorEnd": AMBER,
			"collides": false
		})
	# Grit shaken loose as they lift, falling back to the tile.
	var n_2: int = int(FxScript.count(10.0, density))
	for i in range(n_2):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		sim.emit({
			"kind": "debris",
			"x": cos(theta) * 0.4,
			"y": 0.06,
			"z": sin(theta) * 0.4,
			"vx": cos(theta) * FxScript.between(rand, 0.2, 0.7),
			"vy": FxScript.between(rand, 1.4, 2.4),
			"vz": sin(theta) * FxScript.between(rand, 0.2, 0.7),
			"delay": FxScript.between(rand, 0.0, 0.4),
			"life": FxScript.between(rand, 1.0, 1.4),
			"size": FxScript.between(rand, 0.04, 0.06),
			"gravity": 9.0,
			"restitution": 0.3,
			"friction": 0.5,
			"spin": FxScript.between(rand, -12.0, 12.0),
			"color": OLD_MATTER_DARK,
			"collides": true
		})
	# The crucible: a heat glow gathering where the old matter is drawn together.
	var n_3: int = int(FxScript.count(4.0, density))
	for i in range(n_3):
		var delay = 0.3 + i * 0.12
		sim.emit({"kind": "fire", "x": 0.0, "y": CRUCIBLE_Y, "z": 0.0, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": delay, "life": TRANSMUTE_SEC - delay + 0.06, "size": 0.1, "grow": 3.0, "color": AMBER, "colorEnd": RETORT_GLOW, "alpha": 0.6, "collides": false})
	# Orbiting motes stirring the crucible.
	var n_4: int = int(FxScript.count(8.0, density))
	for i in range(n_4):
		var theta0 = (float(i) / n_4) * PI * 2.0
		var r0 = FxScript.between(rand, 0.8, 1.2)
		var orbit := func(t: float) -> Dictionary:
			var theta = theta0 + t * PI * 2.4
			var radius = r0 * (1.0 - 0.75 * t * t)
			return {"x": cos(theta) * radius, "y": 0.2 + (CRUCIBLE_Y - 0.2) * t, "z": sin(theta) * radius}
		FxRecipeSiphon.emit_along_path(sim, {
			"kind": "spark",
			"at": orbit,
			"startSec": 0.1,
			"durationSec": TRANSMUTE_SEC - 0.1,
			"segments": FxScript.count(8.0, density),
			"size": 0.1,
			"color": func(t: float) -> Color: return FxScript.mix(AMBER, RETORT_GLOW, t),
			"alpha": 0.9,
		})


static func emit_transmute(sim, rand, palette, density):
	# The crucible flash: brief white-hot core cooling into the new matter's colour.
	var n_5: int = int(FxScript.count(6.0, density))
	for i in range(n_5):
		sim.emit({
			"kind": "fire",
			"x": FxScript.between(rand, -0.05, 0.05),
			"y": CRUCIBLE_Y,
			"z": FxScript.between(rand, -0.05, 0.05),
			"vx": FxScript.between(rand, -0.5, 0.5),
			"vy": FxScript.between(rand, -0.3, 0.5),
			"vz": FxScript.between(rand, -0.5, 0.5),
			"delay": TRANSMUTE_SEC + i * 0.025,
			"life": FxScript.between(rand, 0.35, 0.55),
			"size": FxScript.between(rand, 0.26, 0.36),
			"grow": 2.0,
			"drag": 3.0,
			"color": (WHITE if i == 0.0 else FxScript.mix(palette.primary, WHITE, 0.3)),
			"colorEnd": palette.primary,
			"alpha": 0.75,
			"collides": false
		})
	# Sparks flung out of the flash, falling and bouncing off the tile.
	var n_6: int = int(FxScript.count(24.0, density))
	for i in range(n_6):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var speed = FxScript.between(rand, 1.8, 3.6)
		sim.emit({
			"kind": "spark",
			"x": 0.0,
			"y": CRUCIBLE_Y,
			"z": 0.0,
			"vx": cos(theta) * speed,
			"vy": FxScript.between(rand, -0.5, 2.2),
			"vz": sin(theta) * speed,
			"delay": TRANSMUTE_SEC,
			"life": FxScript.between(rand, 0.7, 1.1),
			"size": FxScript.between(rand, 0.05, 0.08),
			"grow": 0.4,
			"gravity": 6.0,
			"drag": 1.2,
			"restitution": 0.35,
			"friction": 0.4,
			"collides": true,
			"color": FxScript.mix(palette.secondary, WHITE, 0.4),
			"colorEnd": palette.secondary
		})


static func emit_recast(sim, rand, palette, density):
	# New matter rains down from above the flash, bouncing and tumbling to rest on the tile.
	var n_7: int = int(FxScript.count(30.0, density))
	for i in range(n_7):
		var theta = FxScript.between(rand, 0.0, PI * 2.0)
		var radius = FxScript.between(rand, 0.5, 1.6)
		var pick = rand.randf()
		var primaryCut = palette.get("primaryShare", 0.55)
		var secondaryCut = 1.0 - palette.get("darkShare", 0.1)
		sim.emit({
			"kind": "debris",
			"x": cos(theta) * radius * 0.4,
			"y": CRUCIBLE_Y + FxScript.between(rand, 0.0, 0.6),
			"z": sin(theta) * radius * 0.4,
			"vx": cos(theta) * radius,
			"vy": FxScript.between(rand, 1.0, 3.0),
			"vz": sin(theta) * radius,
			"delay": TRANSMUTE_SEC + 0.02 + FxScript.between(rand, 0.0, 0.35),
			"life": FxScript.between(rand, 2.0, 2.7),
			"size": FxScript.between(rand, 0.08, 0.14),
			"gravity": 9.0,
			"drag": 0.3,
			"restitution": FxScript.between(rand, 0.3, 0.5),
			"friction": 0.35,
			"spin": FxScript.between(rand, -14.0, 14.0),
			"color": (palette.primary if pick < primaryCut else (palette.secondary if pick < secondaryCut else FxScript.mix(palette.dark, palette.primary, 0.35))),
			"collides": true
		})
	# Glitter falling with the fragments.
	var n_8: int = int(FxScript.count(18.0, density))
	for i in range(n_8):
		sim.emit({
			"kind": "spark",
			"x": FxScript.between(rand, -0.7, 0.7),
			"y": CRUCIBLE_Y + FxScript.between(rand, 0.2, 1.0),
			"z": FxScript.between(rand, -0.7, 0.7),
			"vx": 0.0,
			"vy": FxScript.between(rand, -0.6, 0.0),
			"vz": 0.0,
			"delay": TRANSMUTE_SEC + FxScript.between(rand, 0.1, 0.9),
			"life": FxScript.between(rand, 0.9, 1.4),
			"size": FxScript.between(rand, 0.04, 0.06),
			"gravity": 1.2,
			"drag": 1.5,
			"color": FxScript.mix(palette.primary, WHITE, 0.5),
			"colorEnd": palette.primary,
			"collides": false
		})
	# Mist of the new matter settling over the tile.
	var n_9: int = int(FxScript.count(9.0, density))
	for i in range(n_9):
		var theta = (float(i) / n_9) * PI * 2.0 + FxScript.between(rand, -0.3, 0.3)
		sim.emit({
			"kind": "smoke",
			"x": cos(theta) * 0.2,
			"y": 0.1,
			"z": sin(theta) * 0.2,
			"vx": cos(theta) * FxScript.between(rand, 0.5, 0.9),
			"vy": FxScript.between(rand, 0.05, 0.25),
			"vz": sin(theta) * FxScript.between(rand, 0.5, 0.9),
			"delay": TRANSMUTE_SEC + 0.3 + i * 0.03,
			"life": FxScript.between(rand, 1.8, 2.5),
			"size": FxScript.between(rand, 0.2, 0.26),
			"grow": 2.6,
			"drag": 1.4,
			"color": FxScript.mix(palette.primary, WHITE, 0.25),
			"colorEnd": palette.get("mistEnd", palette.dark),
			"alpha": 0.45
		})


## The recipe for a recast to `target` (FARM / UMBRITE / TITANIUM / GEMS; GEMS when unknown).
static func retort_recast_fx(sim, rand, density, target := "GEMS"):
	var palette = PALETTE.get(target, PALETTE["GEMS"])
	emit_lift(sim, rand, density)
	emit_transmute(sim, rand, palette, density)
	emit_recast(sim, rand, palette, density)
	return [
			{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": 0.0, "durationSec": TRANSMUTE_SEC, "radius": 0.7, "color": AMBER, "alpha": 0.3},
			{"kind": "flash", "x": 0.0, "z": 0.0, "atSec": TRANSMUTE_SEC, "durationSec": 0.45, "radius": 0.85, "color": FxScript.mix(palette.primary, WHITE, 0.3), "alpha": 0.85},
			{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": TRANSMUTE_SEC, "durationSec": 0.7, "radius": 1.8, "color": palette.primary, "alpha": 0.85},
			{"kind": "ring", "x": 0.0, "z": 0.0, "atSec": TRANSMUTE_SEC + 0.12, "durationSec": 0.9, "radius": 2.4, "color": palette.secondary, "alpha": 0.6}
		]
