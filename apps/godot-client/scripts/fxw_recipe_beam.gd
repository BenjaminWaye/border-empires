class_name FxwRecipeBeam
extends RefCounted
## Beam strikes for the two siege towers (client-fx-physics/siege-fire-recipes/
## fx-siege-beam.ts). A charge stage at the emitter (FxwRecipeBeamCharge), then
## a beam slug discharges to the target, the beam burns the ground while it is
## on and the strike pops when it cuts out. The sim draws round glows, so a
## beam is a fast stream of small bright glows merging into a line, wider
## flickering halo glows standing along it, and a dark underlay so the violet
## still reads over bright ground. The Dread Tower's beam is a thick double
## core that sweeps the target, erupts on contact and throws a field of rock
## and shards with a double shockwave and lingering purple smoke.

const WHITE := Color(1, 1, 1)
const LOOKS := {
	"SIEGE_TOWER": {
		"chargeSec": 0.5, "durationSec": 0.8, "speed": 22.0, "coreSize": 0.085, "cores": [0.0], "coreSpacing": 0.13,
		"haloSize": 0.26, "haloSpacing": 0.28, "haloAlpha": 0.6, "sweep": 0.08, "wobble": 0.04, "shedSparks": 26, "burnSparks": 34,
		"core": Color("c8f6ff"), "bright": Color("2fd6ff"), "violet": Color("a85cff"), "deep": Color("2a0f5c"),
		"finale": {"power": 0.75, "rocks": 8, "bounce": [0.25, 0.45], "shards": 6, "smoke": 5, "smokeLifeSec": 2.4},
	},
	"DREAD_TOWER": {
		"chargeSec": 1.05, "durationSec": 1.25, "speed": 24.0, "coreSize": 0.12, "cores": [-0.07, 0.07], "coreSpacing": 0.17,
		"haloSize": 0.42, "haloSpacing": 0.34, "haloAlpha": 0.7, "sweep": 0.42, "wobble": 0.09, "shedSparks": 50, "burnSparks": 52,
		"core": Color("fff0fb"), "bright": Color("ff9cf0"), "violet": Color("ff41d9"), "deep": Color("3a0d52"),
		"finale": {"power": 2.6, "rocks": 56, "bounce": [0.4, 0.62], "shards": 30, "smoke": 18, "smokeLifeSec": 4.4},
	},
}
## Eruption where the Dread beam first touches the ground.
const DREAD_CONTACT := {"power": 1.5, "rocks": 22, "bounce": [0.35, 0.55], "shards": 12, "smoke": 6, "smokeLifeSec": 3.0}
## 3D view sizes (fx-siege-beam.ts VIEW["3d"]).
const SCALE := 1.0
const HALF_GAP := 0.05
const OFFSCREEN_Y := 7.0
const SKY_HEIGHT := 2.6
const RING_RADII := [0.2, 0.25, 0.3, 0.35]


static func _b(rand: RandomNumberGenerator, lo: float, hi: float) -> float:
	return FxScript.between(rand, lo, hi)


## The beam's ground point at u (0..1 through the burn): a sideways sweep plus a fast wobble.
class Path:
	var from := Vector3.ZERO
	var side := Vector2(1, 0)
	var sweep := 0.0
	var wobble := 0.0
	var fire_at := 0.0

	func to(u: float) -> Vector3:
		var off := sweep * (u * 2.0 - 1.0) + wobble * sin(u * 31.0)
		return Vector3(side.x * off, 0.08, side.y * off)


## One tower strike on the target tile (script origin). `lens` null: the tower is unknown,
## the beam comes down steeply from off-screen with no charge.
static func strike(sim: FxParticleSim, rand: RandomNumberGenerator, density: float, tier: String, lens: Variant, start_at: float) -> Array:
	var look: Dictionary = LOOKS[tier]
	var heavy := tier == "DREAD_TOWER"
	var from: Vector3 = lens if lens is Vector3 else Vector3(-0.9, OFFSCREEN_Y, -0.6)
	var flat := Vector2(from.x, from.z).length()
	var path := Path.new()
	path.from = from
	path.side = Vector2(-from.z / flat, from.x / flat) if flat > 1e-4 else Vector2(1, 0)
	path.sweep = look["sweep"]
	path.wobble = look["wobble"]
	var start := start_at + float(look["chargeSec"]) if lens is Vector3 else 0.05
	path.fire_at = start
	var colors := {"core": look["core"], "bright": look["bright"], "violet": look["violet"], "deep": look["deep"]}
	if lens is Vector3 and heavy:
		FxwRecipeBeamCharge.reactor(sim, rand, density, colors, from, look["chargeSec"], start, SKY_HEIGHT, RING_RADII, SCALE)
	elif lens is Vector3:
		var dir := (path.to(0.0) - from).normalized()
		var side := Vector3(path.side.x, 0.0, path.side.y) if flat > 1e-4 else Vector3(1, 0, 0)
		# Channel and breech lengths from the open artillery accelerator (local z 0.037..0.34 and -0.26, x1.05).
		FxwRecipeBeamCharge.rail(sim, rand, density, colors, {"muzzle": from, "dir": dir, "side": side, "channelLen": 0.31, "projectLen": 0.45,
			"breechBack": 0.6, "halfGap": HALF_GAP, "chargeSec": look["chargeSec"], "fireAt": start, "scale": SCALE})
	_beam(sim, rand, density, look, path)
	var length := Vector3(from.x, from.y - 0.08, from.z).length()
	var contact := start + length / float(look["speed"])
	var end := contact + float(look["durationSec"])
	var marks := _burn(sim, rand, density, look, path, contact, heavy)
	if heavy:
		var first := path.to(0.0)
		marks.append_array(FxwRecipeSiege.impact(sim, rand, density, first.x, first.z, contact, DREAD_CONTACT))
	var last := path.to(1.0)
	marks.append_array(FxwRecipeSiege.impact(sim, rand, density, last.x, last.z, end, look["finale"]))
	if heavy:
		marks.append_array(_dread_aftermath(sim, rand, density, last.x, last.z, end))
	return marks


## The lance: core stream(s), flickering halo, dark underlay, lens glare and sparks shed along the line.
static func _beam(sim: FxParticleSim, rand: RandomNumberGenerator, density: float, look: Dictionary, path: Path) -> void:
	var m := path.from
	var fire_at := path.fire_at
	var d := path.to(0.5) - m
	var length := d.length() if d.length() > 0.0 else 1.0
	var speed: float = look["speed"]
	var travel := length / speed
	var flat := Vector2(d.x, d.z).length()
	var side := Vector3(-d.z / flat, 0.0, d.x / flat) if flat > 1e-4 else Vector3(1, 0, 0)
	var dur: float = look["durationSec"]
	var core_size: float = look["coreSize"]
	for offset: float in look["cores"]:
		var n := FxScript.count(dur * speed / float(look["coreSpacing"]), density)
		for i in n:
			var u := float(i) / n
			var to := path.to(u)
			var a := m + side * offset * 0.4
			var b := to + side * offset
			sim.emit({"kind": "fire", "x": a.x, "y": a.y, "z": a.z, "vx": (b.x - a.x) / travel, "vy": (b.y - a.y) / travel, "vz": (b.z - a.z) / travel,
				"delay": fire_at + u * dur, "life": travel, "size": core_size * SCALE * _b(rand, 0.85, 1.15),
				"color": WHITE if rand.randf() < 0.15 else look["core"], "colorEnd": look["bright"], "alpha": 0.9, "collides": false})
	# The slug: a white-hot head with a short tapering tail riding the beam front.
	for k in 4:
		var to := path.to(0.0)
		sim.emit({"kind": "fire", "x": m.x, "y": m.y, "z": m.z, "vx": (to.x - m.x) / travel, "vy": (to.y - m.y) / travel, "vz": (to.z - m.z) / travel,
			"delay": fire_at + k * 0.012, "life": travel, "size": core_size * SCALE * (2.6 - k * 0.5), "color": WHITE, "colorEnd": look["core"], "alpha": 1.0, "collides": false})
	var stations := maxi(3, roundi(length / float(look["haloSpacing"])))
	var gens := FxScript.count(dur / 0.1, density)
	var halo: float = look["haloSize"]
	for s in stations:
		var f := (s + 0.5) / stations
		for g in gens:
			var u := float(g) / gens
			var p := m.lerp(path.to(u), f)
			var surge := 1.35 if rand.randf() < 0.15 else 1.0
			sim.emit({"kind": "spark", "x": p.x, "y": p.y, "z": p.z, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": fire_at + f * travel + u * dur, "life": dur / gens * 2.4,
				"size": halo * SCALE * _b(rand, 0.8, 1.1) * surge, "grow": 1.15,
				"color": FxScript.mix(look["violet"], look["bright"], rand.randf() * 0.25), "colorEnd": look["violet"],
				"alpha": float(look["haloAlpha"]) * _b(rand, 0.6, 1.0) * surge, "collides": false})
		var under := FxScript.count(3, density)
		for g in under:
			var u := (g + 0.5) / under
			var p := m.lerp(path.to(u), f)
			sim.emit({"kind": "smoke", "x": p.x, "y": p.y, "z": p.z, "vx": 0.0, "vy": 0.04, "vz": 0.0, "delay": fire_at + f * travel + float(g) / under * dur,
				"life": dur / under + 0.25, "size": halo * SCALE * 1.05, "grow": 1.3, "color": look["deep"], "alpha": 0.55, "collides": false})
	var glare := FxScript.count(dur / 0.1, density)
	for g in glare:
		sim.emit({"kind": "fire", "x": m.x, "y": m.y, "z": m.z, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": fire_at + float(g) / glare * dur, "life": 0.2,
			"size": halo * SCALE * _b(rand, 0.9, 1.3), "grow": 0.8, "color": look["core"], "colorEnd": look["violet"], "alpha": 0.8, "collides": false})
	for i in FxScript.count(float(look["shedSparks"]), density):
		var u := rand.randf()
		var f := _b(rand, 0.15, 0.95)
		var p := m.lerp(path.to(u), f)
		var kick := _b(rand, -1.4, 1.4)
		sim.emit({"kind": "spark", "x": p.x, "y": p.y, "z": p.z,
			"vx": side.x * kick + _b(rand, -0.3, 0.3), "vy": _b(rand, -0.2, 0.8), "vz": side.z * kick + _b(rand, -0.3, 0.3),
			"delay": fire_at + f * travel + u * dur, "life": _b(rand, 0.4, 0.9), "size": _b(rand, 0.035, 0.055), "grow": 0.4,
			"gravity": 6.0, "drag": 0.8, "restitution": 0.35, "friction": 0.4, "collides": true, "color": look["core"], "colorEnd": look["violet"]})


## Burn point while the beam is on: molten glow, sparks, scorched smoke and glowing fragments.
static func _burn(sim: FxParticleSim, rand: RandomNumberGenerator, density: float, look: Dictionary, path: Path, contact: float, heavy: bool) -> Array:
	var dur: float = look["durationSec"]
	var scale := (1.7 if heavy else 1.0) * SCALE
	var n := FxScript.count(dur / 0.08, density)
	for g in n:
		var u := float(g) / n
		var p := path.to(u)
		if g % 3 == 0:
			sim.emit({"kind": "smoke", "x": p.x, "y": 0.05, "z": p.z, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": contact + u * dur, "life": 0.5,
				"size": 0.3 * scale, "grow": 1.3, "color": Color(0.1, 0.05, 0.12), "alpha": 0.6, "collides": false})
		sim.emit({"kind": "fire", "x": p.x + _b(rand, -0.04, 0.04), "y": 0.1, "z": p.z + _b(rand, -0.04, 0.04),
			"vx": 0.0, "vy": _b(rand, 0.2, 0.6), "vz": 0.0, "delay": contact + u * dur, "life": 0.22,
			"size": _b(rand, 0.2, 0.28) * scale, "grow": 1.4, "color": WHITE if g % 3 == 0 else look["bright"], "colorEnd": look["violet"], "alpha": 0.8, "collides": false})
	for i in FxScript.count(float(look["burnSparks"]), density):
		var u := rand.randf()
		var p := path.to(u)
		var theta := _b(rand, 0.0, TAU)
		var speed := _b(rand, 1.6, 3.6) * sqrt(1.7 if heavy else 1.0)
		sim.emit({"kind": "spark", "x": p.x, "y": 0.1, "z": p.z, "vx": cos(theta) * speed * 0.7, "vy": speed * _b(rand, 0.5, 1.0), "vz": sin(theta) * speed * 0.7,
			"delay": contact + u * dur, "life": _b(rand, 0.5, 1.0), "size": _b(rand, 0.045, 0.07), "grow": 0.4, "gravity": 7.0, "drag": 1.0,
			"restitution": 0.4, "friction": 0.4, "collides": true, "color": WHITE if rand.randf() < 0.4 else look["bright"], "colorEnd": look["violet"]})
	for i in FxScript.count(14 if heavy else 7, density):
		var u := rand.randf()
		var p := path.to(u)
		var theta := _b(rand, 0.0, TAU)
		var out := _b(rand, 0.6, 1.6) * (1.7 if heavy else 1.0)
		sim.emit({"kind": "spark", "x": p.x, "y": 0.1, "z": p.z, "vx": cos(theta) * out, "vy": _b(rand, 1.8, 3.2), "vz": sin(theta) * out,
			"delay": contact + u * dur, "life": _b(rand, 1.2, 1.9), "size": _b(rand, 0.06, 0.085), "grow": 0.5, "gravity": 9.0, "drag": 0.3,
			"restitution": 0.5, "friction": 0.3, "collides": true, "color": FxwRecipeSiege.FLASH, "colorEnd": FxwRecipeSiege.DEEP})
	var puffs := FxScript.count(10 if heavy else 6, density)
	for i in puffs:
		var u := (i + 0.5) / puffs
		var p := path.to(u)
		sim.emit({"kind": "smoke", "x": p.x + _b(rand, -0.1, 0.1), "y": 0.15, "z": p.z + _b(rand, -0.1, 0.1),
			"vx": _b(rand, -0.15, 0.15), "vy": _b(rand, 0.4, 0.8), "vz": _b(rand, -0.15, 0.15),
			"delay": contact + u * dur, "life": _b(rand, 1.6, 2.4), "size": 0.16 * scale, "grow": 3.0, "drag": 0.9, "gravity": -0.1,
			"color": FxwRecipeSiege.SMOKE_DARK, "colorEnd": FxScript.mix(FxwRecipeSiege.SMOKE_LIGHT, look["violet"], 0.15), "alpha": 0.65})
	var mid := path.to(0.5)
	return [{"kind": "flash", "x": mid.x, "z": mid.z, "atSec": contact, "durationSec": dur, "radius": (0.8 if heavy else 0.45) + float(look["sweep"]),
		"color": look["violet"], "alpha": 0.35 if heavy else 0.3}]


## Dread Tower aftermath: a second, wider shockwave and low purple smoke that rolls out and lingers.
static func _dread_aftermath(sim: FxParticleSim, rand: RandomNumberGenerator, density: float, x: float, z: float, at: float) -> Array:
	var n := FxScript.count(18, density)
	for i in n:
		var theta := float(i) / n * TAU + _b(rand, -0.15, 0.15)
		var s := _b(rand, 1.6, 2.6)
		sim.emit({"kind": "smoke", "x": x + cos(theta) * 0.3, "y": 0.12, "z": z + sin(theta) * 0.3,
			"vx": cos(theta) * s, "vy": _b(rand, 0.05, 0.25), "vz": sin(theta) * s,
			"delay": at + 0.1, "life": _b(rand, 3.0, 4.2), "size": 0.26, "grow": 3.6, "drag": 1.4,
			"color": FxwRecipeSiege.HOT, "colorEnd": FxwRecipeSiege.SMOKE_DARK, "alpha": 0.5})
	return [
		{"kind": "ring", "x": x, "z": z, "atSec": at + 0.12, "durationSec": 1.2, "radius": 5.4, "color": FxwRecipeSiege.HOT, "alpha": 0.65},
		{"kind": "flash", "x": x, "z": z, "atSec": at + 0.05, "durationSec": 1.6, "radius": 1.6, "color": FxwRecipeSiege.HOT, "alpha": 0.35},
	]
