class_name FxwRecipeSiege
extends RefCounted
## A siege structure firing on a new battle (client-fx-physics/siege-fire-recipes/
## fx-siege-fire.ts and fx-siege-fire-parts.ts). Scripts are centred on the
## TARGET tile; the firing structure sits `source` tiles away. Siege Battery:
## one heavy shell lobbed from the cannon mouth (muzzle blast, shell arc with
## smoke and ember trail, impact). Siege Tower and Dread Tower fire a beam
## (FxwRecipeBeam). With no known source the shell drops in, or the beam comes
## down steeply from off-screen, and the tier's impact plays. All in the
## purple Umbrite "siege palette".

const CORE := Color("f6ecff")
const FLASH := Color("c79bff")
const HOT := Color("7a3bff")
const DEEP := Color("3a1170")
const SMOKE_DARK := Color(0.17, 0.13, 0.22)
const SMOKE_LIGHT := Color(0.46, 0.41, 0.52)
const ROCK := Color(0.5, 0.45, 0.4)
const ROCK_DARK := Color(0.24, 0.21, 0.2)
const DUST := Color(0.6, 0.54, 0.46)

## Muzzle height and forward offset (3D values, open artillery models; one model unit = one tile).
const MUZZLE_HEIGHT := {"SIEGE_BATTERY": 0.27, "SIEGE_TOWER": 1.09, "DREAD_TOWER": 1.0}
const MUZZLE_FORWARD := {"SIEGE_BATTERY": 0.35, "SIEGE_TOWER": 0.35, "DREAD_TOWER": 0.0}
## Beat between the aim turning the model and the first shot.
const FIRE_DELAY_SEC := 0.18
const BATTERY_GRAVITY := 10.0
const BATTERY_IMPACT := {"power": 1.0, "rocks": 14, "bounce": [0.25, 0.45], "shards": 4, "smoke": 8, "smokeLifeSec": 2.8}


static func _b(rand: RandomNumberGenerator, lo: float, hi: float) -> float:
	return FxScript.between(rand, lo, hi)


## The script for one siege structure firing on its battle tile. `has_source`
## false = the structure is unknown; `source` is its offset (dx, dy) in tiles,
## `rise` its ground height above the target's. Bind the last four arguments.
static func fire(sim: FxParticleSim, rand: RandomNumberGenerator, density: float, tier: String, has_source: bool, source: Vector2, rise: float) -> Array:
	if tier == "SIEGE_BATTERY" or not MUZZLE_HEIGHT.has(tier):
		return _battery_shot(sim, rand, density, has_source, source, rise)
	var lens: Variant = muzzle_for(tier, source, rise) if has_source else null
	return FxwRecipeBeam.strike(sim, rand, density, tier, lens, FIRE_DELAY_SEC)


static func muzzle_for(tier: String, source: Vector2, rise: float) -> Vector3:
	var length := source.length()
	# A structure standing on the battle tile itself fires "south", the model's default pose.
	var f := -source / length if length > 1e-6 else Vector2(0, 1)
	var forward: float = MUZZLE_FORWARD[tier]
	return Vector3(source.x + f.x * forward, float(MUZZLE_HEIGHT[tier]) + rise, source.y + f.y * forward)


static func _battery_shot(sim: FxParticleSim, rand: RandomNumberGenerator, density: float, has_source: bool, source: Vector2, rise: float) -> Array:
	var from := muzzle_for("SIEGE_BATTERY", source, rise) if has_source else Vector3(-1.1, 4.0, -0.7)
	var launch := FIRE_DELAY_SEC if has_source else 0.0
	var flight := 0.7 + Vector2(from.x, from.z).length() * 0.08 if has_source else 0.42
	var arc := solve_arc(from, 0.0, 0.0, launch, flight, BATTERY_GRAVITY if has_source else 4.0)
	var marks: Array = []
	if has_source:
		marks.append_array(muzzle_blast(sim, rand, density, arc, 1.0, true))
	shell(sim, rand, density, arc, 0.13, 16 if has_source else 6)
	marks.append_array(impact(sim, rand, density, 0.0, 0.0, launch + flight, BATTERY_IMPACT))
	return marks


## A shell that leaves `from` at `launch` and lands on (to_x, 0.05, to_z) after `flight` under `gravity`.
static func solve_arc(from: Vector3, to_x: float, to_z: float, launch: float, flight: float, gravity: float) -> Dictionary:
	var v := Vector3((to_x - from.x) / flight, (0.05 - from.y + 0.5 * gravity * flight * flight) / flight, (to_z - from.z) / flight)
	return {"from": from, "v": v, "gravity": gravity, "launch": launch, "flight": flight}


static func arc_point(arc: Dictionary, t: float) -> Vector3:
	var from: Vector3 = arc["from"]
	var v: Vector3 = arc["v"]
	return Vector3(from.x + v.x * t, from.y + v.y * t - 0.5 * float(arc["gravity"]) * t * t, from.z + v.z * t)


## Muzzle flash, a forward jet of fire, a recoil smoke ring round the barrel,
## ejected sparks that fall and bounce, and dust kicked up at the structure's feet.
static func muzzle_blast(sim: FxParticleSim, rand: RandomNumberGenerator, density: float, arc: Dictionary, power: float, smoke_ring: bool) -> Array:
	var m: Vector3 = arc["from"]
	var at: float = arc["launch"]
	var dir := (arc["v"] as Vector3).normalized()
	var flat := Vector2(dir.x, dir.z).length() > 1e-4
	var side := Vector3(-dir.z, 0.0, dir.x).normalized() if flat else Vector3(1, 0, 0)
	var up := side.cross(dir).normalized()
	for i in FxScript.count(5, density):
		var s := _b(rand, 0.6, 2.2) * power
		sim.emit({"kind": "fire", "x": m.x, "y": m.y, "z": m.z, "vx": dir.x * s, "vy": dir.y * s, "vz": dir.z * s,
			"delay": at, "life": _b(rand, 0.16, 0.3), "size": _b(rand, 0.22, 0.3) * sqrt(power), "grow": 2.0, "drag": 5.0,
			"color": CORE if i == 0 else FLASH, "colorEnd": HOT, "alpha": 0.9 if i == 0 else 0.7})
	for i in FxScript.count(14, density):
		var a := _b(rand, -0.35, 0.35)
		var b := _b(rand, -0.35, 0.35)
		var s := _b(rand, 3.0, 6.0) * sqrt(power)
		sim.emit({"kind": "fire", "x": m.x, "y": m.y, "z": m.z,
			"vx": (dir.x + side.x * a + up.x * b) * s, "vy": (dir.y + up.y * b) * s, "vz": (dir.z + side.z * a + up.z * b) * s,
			"delay": at, "life": _b(rand, 0.16, 0.3), "size": _b(rand, 0.1, 0.16) * power, "grow": 1.7, "drag": 7.0,
			"color": FLASH, "colorEnd": DEEP, "alpha": 0.85})
	if smoke_ring:
		var ring := FxScript.count(16, density)
		for i in ring:
			var theta := float(i) / ring * TAU + _b(rand, -0.1, 0.1)
			var c := cos(theta)
			var s := sin(theta)
			var out := _b(rand, 1.4, 1.9) * sqrt(power)
			sim.emit({"kind": "smoke", "x": m.x + dir.x * 0.15, "y": m.y + dir.y * 0.15, "z": m.z + dir.z * 0.15,
				"vx": (side.x * c + up.x * s) * out + dir.x * 1.1, "vy": up.y * s * out + dir.y * 1.1, "vz": (side.z * c + up.z * s) * out + dir.z * 1.1,
				"delay": at + 0.02, "life": _b(rand, 1.3, 1.9), "size": 0.14 * power, "grow": 3.6, "drag": 3.2, "gravity": -0.12,
				"color": FxScript.mix(SMOKE_LIGHT, FLASH, 0.3), "colorEnd": FxScript.mix(SMOKE_LIGHT, Color(0.7, 0.68, 0.72), 0.5), "alpha": 0.62})
		for i in FxScript.count(5, density):
			var s := _b(rand, 1.2, 2.4)
			sim.emit({"kind": "smoke", "x": m.x, "y": m.y, "z": m.z,
				"vx": dir.x * s + _b(rand, -0.2, 0.2), "vy": dir.y * s + 0.2, "vz": dir.z * s + _b(rand, -0.2, 0.2),
				"delay": at + 0.03 + i * 0.02, "life": _b(rand, 1.4, 2.1), "size": 0.2 * power, "grow": 3.2, "drag": 2.4, "gravity": -0.18,
				"color": SMOKE_DARK, "colorEnd": SMOKE_LIGHT, "alpha": 0.6})
	for i in FxScript.count(14, density):
		var s := _b(rand, 2.0, 4.5) * sqrt(power)
		sim.emit({"kind": "spark", "x": m.x, "y": m.y, "z": m.z,
			"vx": dir.x * s + side.x * _b(rand, -1.6, 1.6), "vy": dir.y * s + _b(rand, 0.4, 2.0), "vz": dir.z * s + side.z * _b(rand, -1.6, 1.6),
			"delay": at, "life": _b(rand, 0.5, 1.1), "size": _b(rand, 0.045, 0.07), "grow": 0.4, "gravity": 8.0, "drag": 1.0,
			"restitution": 0.35, "friction": 0.35, "collides": true, "color": CORE, "colorEnd": HOT})
	var sx := m.x - dir.x * 0.4
	var sz := m.z - dir.z * 0.4
	for i in FxScript.count(8, density):
		var theta := _b(rand, 0.0, TAU)
		var s := _b(rand, 0.6, 1.3) * sqrt(power)
		sim.emit({"kind": "smoke", "x": sx, "y": 0.06, "z": sz, "vx": cos(theta) * s, "vy": _b(rand, 0.15, 0.45), "vz": sin(theta) * s,
			"delay": at + 0.03, "life": _b(rand, 0.9, 1.4), "size": 0.12 * power, "grow": 2.6, "drag": 2.6,
			"color": DUST, "colorEnd": FxScript.mix(DUST, SMOKE_LIGHT, 0.5), "alpha": 0.45})
	return [{"kind": "flash", "x": sx, "z": sz, "atSec": at, "durationSec": 0.2, "radius": 0.45 * power, "color": HOT, "alpha": 0.45}]


## The shell (a glowing core inside a softer halo) and the smoke and ember trail along its arc.
static func shell(sim: FxParticleSim, rand: RandomNumberGenerator, density: float, arc: Dictionary, size: float, trail: int) -> void:
	var m: Vector3 = arc["from"]
	var v: Vector3 = arc["v"]
	var launch: float = arc["launch"]
	var flight: float = arc["flight"]
	var ballistic := {"x": m.x, "y": m.y, "z": m.z, "vx": v.x, "vy": v.y, "vz": v.z, "gravity": arc["gravity"], "delay": launch, "life": flight, "collides": false}
	var core := ballistic.duplicate()
	core.merge({"kind": "fire", "size": size, "color": CORE, "colorEnd": FLASH, "alpha": 1.0})
	sim.emit(core)
	var halo := ballistic.duplicate()
	halo.merge({"kind": "fire", "size": size * 3.0, "color": HOT, "alpha": 0.5})
	sim.emit(halo)
	var puffs := FxScript.count(trail, density)
	for i in puffs:
		var t := (i + 0.5) / puffs * flight * 0.97
		var at := arc_point(arc, t)
		sim.emit({"kind": "smoke", "x": at.x, "y": at.y, "z": at.z, "vx": _b(rand, -0.08, 0.08), "vy": 0.1, "vz": _b(rand, -0.08, 0.08),
			"delay": launch + t, "life": _b(rand, 0.9, 1.4), "size": size * 0.95, "grow": 3.4, "drag": 1.5,
			"color": FxScript.mix(SMOKE_LIGHT, FLASH, 0.35), "colorEnd": SMOKE_LIGHT, "alpha": 0.5})
		if rand.randf() < 0.75:
			sim.emit({"kind": "spark", "x": at.x, "y": at.y, "z": at.z,
				"vx": _b(rand, -0.5, 0.5) - v.x * 0.08, "vy": _b(rand, -0.2, 0.4), "vz": _b(rand, -0.5, 0.5) - v.z * 0.08,
				"delay": launch + t, "life": _b(rand, 0.3, 0.6), "size": size * 0.4, "grow": 0.3, "gravity": 3.0, "drag": 1.5,
				"color": FLASH, "colorEnd": DEEP})


## Fireball, sparks, rock and Umbrite shards that fly, bounce and tumble, a
## ground-hugging dust ring and a rising smoke column. `spec`: power, rocks,
## bounce [lo, hi], shards, smoke, smokeLifeSec.
static func impact(sim: FxParticleSim, rand: RandomNumberGenerator, density: float, x: float, z: float, at: float, spec: Dictionary) -> Array:
	var p: float = spec["power"]
	var root := sqrt(p)
	for i in FxScript.count(7.0 * root, density):
		sim.emit({"kind": "fire", "x": x + _b(rand, -0.1, 0.1) * p, "y": 0.14, "z": z + _b(rand, -0.1, 0.1) * p,
			"vx": _b(rand, -0.7, 0.7) * root, "vy": _b(rand, 0.7, 1.6) * root, "vz": _b(rand, -0.7, 0.7) * root,
			"delay": at + i * 0.018, "life": _b(rand, 0.45, 0.8), "size": _b(rand, 0.34, 0.48) * root, "grow": 2.4, "drag": 3.0, "gravity": -0.8,
			"color": CORE if i < 2 else FxScript.mix(FLASH, HOT, 0.5), "colorEnd": FxScript.mix(HOT, DEEP, 0.7), "alpha": 0.55})
	for i in FxScript.count(22.0 * root, density):
		var theta := _b(rand, 0.0, TAU)
		var speed := _b(rand, 2.8, 5.4) * root
		var upward := _b(rand, 0.35, 0.95)
		sim.emit({"kind": "spark", "x": x, "y": 0.1, "z": z,
			"vx": cos(theta) * speed * (1.0 - upward * 0.5), "vy": speed * upward, "vz": sin(theta) * speed * (1.0 - upward * 0.5),
			"delay": at, "life": _b(rand, 0.5, 1.0), "size": _b(rand, 0.055, 0.085), "grow": 0.4, "gravity": 7.0, "drag": 1.1,
			"restitution": 0.35, "friction": 0.4, "collides": true, "color": CORE, "colorEnd": HOT})
	var bounce: Array = spec["bounce"]
	for i in FxScript.count(float(spec["rocks"]), density):
		var theta := _b(rand, 0.0, TAU)
		var outward := _b(rand, 0.8, 2.3) * root
		sim.emit({"kind": "debris", "x": x + _b(rand, -0.08, 0.08), "y": 0.12, "z": z + _b(rand, -0.08, 0.08),
			"vx": cos(theta) * outward, "vy": _b(rand, 2.6, 4.4) * root, "vz": sin(theta) * outward,
			"delay": at, "life": _b(rand, 2.0, 3.0), "size": _b(rand, 0.07, 0.15) * minf(1.4, root), "gravity": 9.0, "drag": 0.3,
			"restitution": _b(rand, float(bounce[0]), float(bounce[1])), "friction": 0.32, "spin": _b(rand, -15.0, 15.0),
			"color": FxScript.mix(ROCK, ROCK_DARK, rand.randf()), "collides": true})
	var shards := FxScript.count(float(spec["shards"]), density) if int(spec["shards"]) > 0 else 0
	for i in shards:
		var theta := _b(rand, 0.0, TAU)
		var outward := _b(rand, 1.2, 2.8) * root
		sim.emit({"kind": "spark", "x": x, "y": 0.12, "z": z, "vx": cos(theta) * outward, "vy": _b(rand, 2.2, 4.0) * root, "vz": sin(theta) * outward,
			"delay": at, "life": _b(rand, 1.4, 2.2), "size": _b(rand, 0.06, 0.09), "grow": 0.55, "gravity": 9.0, "drag": 0.3,
			"restitution": 0.5, "friction": 0.3, "collides": true, "color": FLASH, "colorEnd": DEEP})
	var dust := FxScript.count(10.0 * root, density)
	for i in dust:
		var theta := float(i) / maxi(1, dust) * TAU + _b(rand, -0.2, 0.2)
		var s := _b(rand, 1.6, 2.6) * root
		sim.emit({"kind": "smoke", "x": x, "y": 0.08, "z": z, "vx": cos(theta) * s, "vy": _b(rand, 0.05, 0.3), "vz": sin(theta) * s,
			"delay": at + 0.02, "life": _b(rand, 1.1, 1.7), "size": 0.14 * root, "grow": 2.8, "drag": 2.4,
			"color": DUST, "colorEnd": FxScript.mix(DUST, SMOKE_LIGHT, 0.6), "alpha": 0.5})
	var life: float = spec["smokeLifeSec"]
	for i in FxScript.count(float(spec["smoke"]), density):
		sim.emit({"kind": "smoke", "x": x + _b(rand, -0.18, 0.18) * root, "y": 0.18, "z": z + _b(rand, -0.18, 0.18) * root,
			"vx": _b(rand, -0.25, 0.25), "vy": _b(rand, 0.35, 0.85) * root, "vz": _b(rand, -0.25, 0.25),
			"delay": at + 0.08 + i * 0.05, "life": _b(rand, life * 0.7, life), "size": _b(rand, 0.22, 0.32) * root,
			"grow": 3.0, "drag": 1.1, "gravity": -0.15, "color": SMOKE_DARK, "colorEnd": FxScript.mix(SMOKE_LIGHT, HOT, 0.15), "alpha": 0.75})
	return [
		{"kind": "flash", "x": x, "z": z, "atSec": at, "durationSec": 0.35, "radius": 0.9 * minf(root, 1.3), "color": HOT, "alpha": 0.75},
		{"kind": "ring", "x": x, "z": z, "atSec": at, "durationSec": 0.7, "radius": 2.2 * root, "color": HOT, "alpha": 0.8},
	]
