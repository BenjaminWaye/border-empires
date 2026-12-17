class_name FxwRecipeBeamCharge
extends RefCounted
## Charge-up stages for the tower beam strikes (client-fx-physics/
## siege-fire-recipes/fx-siege-beam-charge.ts). Siege Tower, a split-rail beam
## accelerator: its rails light from the emission chamber to the forked muzzle
## and a little beyond, arcs crackle across the gap, charge packets race down
## it (distance ~ t²), the fork flares on discharge, the breech puffs recoil
## smoke and the rails sputter out. Dread Tower, a reactor pylon: the core
## swells, light spins up round its four tilted rings, and a column of light
## shoots skyward out of the core before the main beam fires.

const WHITE := Color(1, 1, 1)
## Tilts of the Dread Tower's four containment rings.
const RING_TILTS := [0.3, 0.55, 0.85, 1.15]


static func _b(rand: RandomNumberGenerator, lo: float, hi: float) -> float:
	return FxScript.between(rand, lo, hi)


## A chain of glows along `at(t)` (t 0..1), each link overlapping the next so it reads as one streak
## (emitAlongPath in fx-siphon.ts). `color(t)` gives the link colour.
static func along_path(sim: FxParticleSim, kind: String, at: Callable, start_sec: float, duration_sec: float, segments: int, size: float, color: Callable, alpha := 1.0) -> void:
	var slice := duration_sec / segments
	for i in segments:
		var t0 := float(i) / segments
		var t1 := float(i + 1) / segments
		var a: Vector3 = at.call(t0)
		var b: Vector3 = at.call(t1)
		sim.emit({"kind": kind, "x": a.x, "y": a.y, "z": a.z, "vx": (b.x - a.x) / slice, "vy": (b.y - a.y) / slice, "vz": (b.z - a.z) / slice,
			"delay": start_sec + i * slice, "life": slice * 2.6, "size": size, "color": color.call(t0), "colorEnd": color.call(t1), "alpha": alpha, "collides": false})


## Siege Tower accelerator. `r`: muzzle, dir, side (Vector3), channelLen, projectLen, breechBack, halfGap, chargeSec, fireAt, scale.
static func rail(sim: FxParticleSim, rand: RandomNumberGenerator, density: float, c: Dictionary, r: Dictionary) -> void:
	var muzzle: Vector3 = r["muzzle"]
	var dir: Vector3 = r["dir"]
	var side: Vector3 = r["side"]
	var channel: float = r["channelLen"]
	var project: float = r["projectLen"]
	var half_gap: float = r["halfGap"]
	var fire_at: float = r["fireAt"]
	var charge: float = r["chargeSec"]
	var scale: float = r["scale"]
	var start := fire_at - charge
	var extend := 0.14
	var chamber := muzzle - dir * channel
	var rail_len := channel + project
	var out_at := fire_at + 0.4
	var stations := maxi(4, roundi(rail_len / 0.07))
	var gen := 0.09
	for sign: float in [-1.0, 1.0]:
		for s in stations:
			var f := (s + 0.5) / stations
			var p := chamber + dir * (f * rail_len) + side * (sign * half_gap)
			var on := start + f * extend
			var gens := FxScript.count((out_at - on) / gen, density)
			for g in gens:
				var at := on + (out_at - on) * g / gens
				# After the discharge the rails sputter; past the fork the projected rails thin toward their tips.
				var reach := 1.0 - 0.6 * (f * rail_len - channel) / maxf(1e-3, project) if f * rail_len > channel else 1.0
				var fade := (1.0 - (at - fire_at) / (out_at - fire_at) if at > fire_at else 1.0) * reach
				if fade < 1.0 and rand.randf() > fade + 0.2:
					continue
				sim.emit({"kind": "spark", "x": p.x, "y": p.y, "z": p.z, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": at, "life": gen * 2.2,
					"size": 0.05 * scale * _b(rand, 0.85, 1.15), "color": WHITE if rand.randf() < 0.25 else c["bright"], "colorEnd": c["violet"],
					"alpha": _b(rand, 0.65, 1.0) * maxf(0.3, fade), "collides": false})
	# Dark rail underlay so the cyan rails hold their colour over bright ground.
	var under := maxi(2, roundi(stations / 2.0))
	for s in under:
		var p := chamber + dir * ((s + 0.5) / under * rail_len)
		sim.emit({"kind": "smoke", "x": p.x, "y": p.y, "z": p.z, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": start + 0.05, "life": out_at - start,
			"size": (half_gap + 0.06) * scale * 1.6, "color": c["deep"], "alpha": 0.4, "collides": false})
	# Arcs jumping the gap: short zigzags of tiny glows from one rail to the other.
	for i in FxScript.count(30, density):
		var f := _b(rand, 0.05, 1.0)
		var at := _b(rand, start + extend, fire_at + 0.3)
		var base := chamber + dir * (f * rail_len)
		for k in 4:
			var across := -1.0 + 2.0 * k / 3.0
			var jitter := 0.0 if k == 0 or k == 3 else _b(rand, -0.6, 0.6) * half_gap
			var p := base + side * (across * half_gap) + dir * jitter + Vector3.UP * (jitter * 0.6)
			sim.emit({"kind": "spark", "x": p.x, "y": p.y, "z": p.z, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": at, "life": 0.08,
				"size": 0.042 * scale, "color": WHITE, "colorEnd": c["violet"], "alpha": 1.0, "collides": false})
	# Charge packets: bright motes accelerating down the gap.
	var packets := FxScript.count(7, density)
	for i in packets:
		var travel := 0.24
		var start_sec := start + extend + (charge - extend - travel) * i / maxi(1, packets - 1)
		along_path(sim, "fire", func(t: float) -> Vector3: return chamber + dir * (t * t * rail_len), start_sec, travel, FxScript.count(6, density),
			0.06 * scale, func(t: float) -> Color: return FxScript.mix(c["bright"], WHITE, t))
	# The fork mouth brightens as the charge builds, then flares as the slug leaves.
	sim.emit({"kind": "fire", "x": muzzle.x, "y": muzzle.y, "z": muzzle.z, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": start + extend, "life": charge - extend + 0.05,
		"size": 0.05 * scale, "grow": 2.6, "color": c["violet"], "colorEnd": WHITE, "alpha": 0.9, "collides": false})
	for i in FxScript.count(5, density):
		var s := _b(rand, 0.5, 2.2)
		sim.emit({"kind": "fire", "x": muzzle.x, "y": muzzle.y, "z": muzzle.z, "vx": dir.x * s, "vy": dir.y * s, "vz": dir.z * s, "delay": fire_at,
			"life": _b(rand, 0.12, 0.22), "size": _b(rand, 0.1, 0.16) * scale, "grow": 1.8, "drag": 6.0, "color": WHITE if i == 0 else c["core"],
			"colorEnd": c["violet"], "alpha": 0.9, "collides": false})
	var breech := muzzle - dir * float(r["breechBack"])
	for i in FxScript.count(6, density):
		var s := _b(rand, 0.3, 0.8)
		sim.emit({"kind": "smoke", "x": breech.x, "y": breech.y, "z": breech.z,
			"vx": -dir.x * s + side.x * _b(rand, -0.5, 0.5), "vy": _b(rand, 0.15, 0.45), "vz": -dir.z * s + side.z * _b(rand, -0.5, 0.5),
			"delay": fire_at + 0.02 + i * 0.02, "life": _b(rand, 1.0, 1.5), "size": 0.07 * scale, "grow": 3.2, "drag": 2.0, "gravity": -0.15,
			"color": FxScript.mix(c["deep"], Color(0.45, 0.42, 0.5), 0.6), "colorEnd": Color(0.6, 0.58, 0.64), "alpha": 0.55})


static func _ring_point(m: Vector3, radius: float, tilt: float, theta: float) -> Vector3:
	return Vector3(m.x + cos(theta) * radius, m.y + sin(theta) * radius * sin(tilt), m.z + sin(theta) * radius * cos(tilt))


## Dread Tower reactor: core swell, ring light spinning up and the sky column.
static func reactor(sim: FxParticleSim, rand: RandomNumberGenerator, density: float, c: Dictionary, m: Vector3, charge: float, fire_at: float, sky_height: float, ring_radii: Array, scale: float) -> void:
	var start := fire_at - charge
	sim.emit({"kind": "smoke", "x": m.x, "y": m.y, "z": m.z, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": start, "life": charge + 0.15,
		"size": 0.3 * scale, "grow": 2.4, "color": c["deep"], "alpha": 0.5, "collides": false})
	var swells := FxScript.count(5, density)
	for i in swells:
		var at := start + float(i) / swells * charge * 0.7
		sim.emit({"kind": "fire", "x": m.x, "y": m.y, "z": m.z, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": at, "life": fire_at - at + 0.1,
			"size": 0.2 * scale, "grow": 2.6, "color": c["violet"], "colorEnd": c["core"], "alpha": 0.8, "collides": false})
	for ri in ring_radii.size():
		var radius: float = ring_radii[ri]
		var tilt: float = RING_TILTS[ri % RING_TILTS.size()]
		var spin := 1.0 if ri % 2 == 0 else -1.0
		var motes := FxScript.count(3, density)
		for k in motes:
			var phase := float(k) / motes * TAU + ri
			var on_ring := func(t: float) -> Vector3: return _ring_point(m, radius, tilt, phase + spin * TAU * 2.2 * t * t)
			along_path(sim, "spark", on_ring, start + 0.05, charge - 0.05, FxScript.count(11, density), 0.06 * scale,
				func(t: float) -> Color: return FxScript.mix(c["violet"], c["core"], t), 0.95)
	# Sky column: a fast stream of light shooting straight up, then a flare at its head.
	var sky_at := fire_at - 0.4
	var speed := 30.0
	var travel := sky_height / speed
	var n := FxScript.count(55, density)
	for i in n:
		sim.emit({"kind": "fire", "x": m.x, "y": m.y, "z": m.z, "vx": 0.0, "vy": speed, "vz": 0.0, "delay": sky_at + float(i) / n * 0.42, "life": travel,
			"size": 0.1 * scale * _b(rand, 0.85, 1.15), "grow": 1.3, "color": WHITE if rand.randf() < 0.15 else c["bright"], "colorEnd": c["violet"], "alpha": 0.9, "collides": false})
	for s in 9:
		var f := (s + 0.5) / 9.0
		sim.emit({"kind": "smoke", "x": m.x, "y": m.y + f * sky_height, "z": m.z, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": sky_at + f * travel, "life": 0.55,
			"size": 0.24 * scale, "grow": 1.2, "color": c["deep"], "alpha": 0.5, "collides": false})
		for g in 3:
			sim.emit({"kind": "spark", "x": m.x, "y": m.y + f * sky_height, "z": m.z, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": sky_at + f * travel + g * 0.14, "life": 0.3,
				"size": 0.26 * scale, "grow": 1.3, "color": c["violet"], "colorEnd": c["deep"], "alpha": 0.55 * (1.0 - g * 0.25), "collides": false})
	sim.emit({"kind": "fire", "x": m.x, "y": m.y + sky_height, "z": m.z, "vx": 0.0, "vy": 0.0, "vz": 0.0, "delay": sky_at + travel, "life": 0.5,
		"size": 0.22 * scale, "grow": 3.0, "color": c["bright"], "colorEnd": c["violet"], "alpha": 0.8, "collides": false})
