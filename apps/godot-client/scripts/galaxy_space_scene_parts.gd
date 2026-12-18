class_name GalaxySpaceSceneParts
extends RefCounted
## The procedural pieces of the 3D galaxy, ported from the web's three.js
## builders in client-space-view/client-space-map-3d/: starfield and nebula
## (client-space-starfield.ts), a solar system and its planet
## (client-space-solar-system.ts, client-space-planet-mesh.ts), smoke, build
## and Probe markers (client-space-system-markers.ts) and fleet hulls
## (client-space-fleet-hull-mesh.ts). Nothing here is loaded art.

const STATE_COLOR := {"owned": Color("38bdf8"), "contested": Color("f97316"), "other": Color("64748b"), "frontier": Color("334155"), "unknown": Color("1e293b")}
const STATE_RADIUS := {"owned": 1.6, "contested": 1.3, "other": 1.1, "frontier": 0.6, "unknown": 0.4}
const GLOW := {"owned": 1.6, "contested": 1.4, "other": 0.7, "frontier": 0.3, "unknown": 0.12}
const SPIN := {"owned": 0.12, "contested": 0.2}
const BODY_KINDS := ["GAS_GIANT", "ASTEROID_BELT", "ICE_MOON"]
const BODY_COLOR := {"GAS_GIANT": Color("d9a35b"), "ASTEROID_BELT": Color("8b8578"), "ICE_MOON": Color("9ed8f0")}
const HULL_IDS := ["SCOUT", "RAIDER", "BATTLELINE", "DREADNOUGHT", "TANKER"]
const HULL_COLOR := {"SCOUT": Color("60a5fa"), "RAIDER": Color("fb923c"), "BATTLELINE": Color("94a3b8"), "DREADNOUGHT": Color("f87171"), "TANKER": Color("a3e635")}
const FORMATION := [Vector3.ZERO, Vector3(0, 0.5, 0.4), Vector3(0, -0.5, 0.4), Vector3(0, 0.4, -0.5), Vector3(0, -0.4, -0.5)]
const GOLD := Color("d9b25c")
## The web's glow shell: a back-face sphere whose rim term is 1 everywhere
## (the normal faces away from the eye), so it adds colour x intensity evenly.
const FRESNEL := "shader_type spatial;\nrender_mode unshaded, blend_add, cull_front, depth_draw_never;\nuniform vec3 glow_color;\nuniform float intensity;\nvoid fragment() {\n\tALBEDO = glow_color * intensity;\n}\n"

static var _fresnel: Shader


## galaxyLayoutPosition: a point on a sphere of `radius` from the id's FNV-1a hash.
static func layout(season_id: String, radius := 40.0) -> Vector3:
	var seed_value := GalaxySpaceMap.hash_seed(season_id)
	var theta := acos(float(seed_value & 0xffff) / 65535.0 * 2.0 - 1.0)
	var phi := float((seed_value >> 16) & 0xffff) / 65535.0 * TAU
	return Vector3(radius * sin(theta) * cos(phi), radius * cos(theta), radius * sin(theta) * sin(phi))


static func _lit(color: Color, emissive: float, roughness: float, metallic: float) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.emission_enabled = true
	material.emission = color * emissive
	material.roughness = roughness
	material.metallic = metallic
	return material


static func _flat(color: Color, opacity: float) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.albedo_color = Color(color, opacity)
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	return material


static func _sphere(radius: float, material: Material, segments := 32) -> MeshInstance3D:
	var mesh := SphereMesh.new()
	mesh.radius = radius
	mesh.height = radius * 2.0
	mesh.radial_segments = segments
	mesh.rings = maxi(4, segments / 2)
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = material
	return node


## A flat ring in the XZ plane (three's RingGeometry laid down).
static func ring(inner: float, outer: float, color: Color, opacity: float, additive := false) -> MeshInstance3D:
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in 48:
		var a := TAU * i / 48.0
		var b := TAU * (i + 1) / 48.0
		var p := [Vector3(cos(a) * inner, 0, sin(a) * inner), Vector3(cos(a) * outer, 0, sin(a) * outer), Vector3(cos(b) * outer, 0, sin(b) * outer), Vector3(cos(b) * inner, 0, sin(b) * inner)]
		for index: int in [0, 1, 2, 0, 2, 3]:
			tool.add_vertex(p[index])
	var node := MeshInstance3D.new()
	node.mesh = tool.commit()
	var material := _flat(color, opacity)
	if additive:
		material.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	node.material_override = material
	return node


## Dark-to-violet sky sphere and 4000 stars (mulberry32, seed 0x5eed).
static func starfield() -> Node3D:
	var group := Node3D.new()
	var state := [0x5eed]
	var rand := func() -> float:
		state[0] = (state[0] + 0x6d2b79f5) & 0xffffffff
		var t: int = state[0]
		t = ((t ^ (t >> 15)) * (t | 1)) & 0xffffffff
		t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & 0xffffffff)) & 0xffffffff
		return float((t ^ (t >> 14)) & 0xffffffff) / 4294967296.0
	var points := PackedVector3Array()
	var colors := PackedColorArray()
	for i in 4000:
		var theta := acos(float(rand.call()) * 2.0 - 1.0)
		var phi := float(rand.call()) * TAU
		var radius := 900.0 * (0.25 + float(rand.call()) * 0.75)
		points.append(Vector3(radius * sin(theta) * cos(phi), radius * cos(theta), radius * sin(theta) * sin(phi)))
		var tint := 0.75 + float(rand.call()) * 0.25
		colors.append(Color(tint, tint, 1.0, 0.9))
	var arrays := []
	arrays.resize(Mesh.ARRAY_MAX)
	arrays[Mesh.ARRAY_VERTEX] = points
	arrays[Mesh.ARRAY_COLOR] = colors
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_POINTS, arrays)
	var dots := StandardMaterial3D.new()
	dots.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	dots.vertex_color_use_as_albedo = true
	dots.use_point_size = true
	dots.point_size = 2.0
	dots.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	dots.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	var stars := MeshInstance3D.new()
	stars.mesh = mesh
	stars.material_override = dots
	group.add_child(stars)
	var sky := StandardMaterial3D.new()
	sky.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	sky.cull_mode = BaseMaterial3D.CULL_FRONT
	sky.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	var ramp := Gradient.new()
	ramp.set_color(0, Color("030712"))  # sphere top (v = 0)
	ramp.set_color(1, Color("1b0f3a"))  # sphere bottom
	var texture := GradientTexture2D.new()
	texture.gradient = ramp
	texture.fill_from = Vector2(0, 0)
	texture.fill_to = Vector2(0, 1)
	sky.albedo_texture = texture
	group.add_child(_sphere(950.0, sky, 24))
	return group


## {seasonId, state, group, planet, body, radius, spin, orbit, decoratives:[{pivot, mesh, size, speed}], ring, threat}
static func solar_system(model: Dictionary) -> Dictionary:
	var id := String(model["seasonId"])
	var state := String(model["state"])
	var fogged := state == "unknown"
	var group := Node3D.new()
	group.position = layout(id)
	if not fogged:
		group.add_child(_sphere(1.0, _lit(Color("fbbf24"), 1.1, 0.4, 0.0), 20))
	var orbit := Node3D.new()
	group.add_child(orbit)
	var color: Color = STATE_COLOR[state]
	var radius := float(STATE_RADIUS[state])
	var planet := Node3D.new()
	planet.position = Vector3(0.0 if fogged else 3.2, 0, 0)
	orbit.add_child(planet)
	var body := _sphere(radius, _lit(color, 0.05 if state in ["frontier", "unknown"] else 0.25, 0.55, 0.15))
	planet.add_child(body)
	if _fresnel == null:
		_fresnel = Shader.new()
		_fresnel.code = FRESNEL
	var glow := ShaderMaterial.new()
	glow.shader = _fresnel
	glow.set_shader_parameter("glow_color", Vector3(color.r, color.g, color.b))
	glow.set_shader_parameter("intensity", float(GLOW[state]))
	planet.add_child(_sphere(radius * 1.35, glow))
	var entry := {"seasonId": id, "state": state, "group": group, "planet": planet, "body": body, "radius": radius, "spin": float(SPIN.get(state, 0.05)), "orbit": orbit, "orbit_speed": 0.0 if fogged else 0.04, "decoratives": [], "ring": null, "threat": null}
	if state == "contested":
		entry["ring"] = ring(radius * 1.7, radius * 1.95, color, 1.0, true)
		planet.add_child(entry["ring"])
	set_threat(entry, bool(model.get("underThreat", false)))
	if fogged:
		return entry
	var count := 2 + GalaxySpaceMap.hash_seed("orbit:%s" % id) % 3
	for i in count:
		var seed_value := GalaxySpaceMap.hash_seed("orbit:%s:%d" % [id, i])
		var pivot := Node3D.new()
		var size := 0.35 + float((seed_value >> 8) % 100) / 220.0
		var mesh := _sphere(size, _lit(BODY_COLOR[BODY_KINDS[seed_value % 3]], 0.08, 0.7, 0.1), 16)
		mesh.position = Vector3(5.0 + i * 2.1 + float(seed_value % 100) / 100.0, 0, 0)
		pivot.rotation.y = deg_to_rad(float((seed_value >> 4) % 360))
		pivot.add_child(mesh)
		group.add_child(pivot)
		entry["decoratives"].append({"pivot": pivot, "mesh": mesh, "size": size, "speed": (0.03 + float((seed_value >> 16) % 100) / 4000.0) * (1.0 if seed_value % 2 == 0 else -1.0)})
	return entry


## The red warning ring of a system with a fleet inbound.
static func set_threat(entry: Dictionary, on: bool) -> void:
	if on == (entry["threat"] != null):
		return
	if on:
		var radius := float(entry["radius"])
		entry["threat"] = ring(radius * 2.1, radius * 2.3, Color("ef4444"), 1.0, true)
		(entry["planet"] as Node3D).add_child(entry["threat"])
	else:
		(entry["threat"] as Node).queue_free()
		entry["threat"] = null


static func _pulse(node: MeshInstance3D, elapsed: float, speed: float) -> void:
	var pulse := 0.5 + 0.5 * sin(elapsed * speed)
	(node.material_override as StandardMaterial3D).albedo_color.a = 0.4 + pulse * 0.6
	node.scale = Vector3.ONE * (1.0 + pulse * 0.08)


static func animate_system(entry: Dictionary, elapsed: float, delta: float) -> void:
	var step := delta  # the web adds speed x 0.016 a frame at 60 fps
	(entry["body"] as Node3D).rotation.y += float(entry["spin"]) * step
	(entry["orbit"] as Node3D).rotation.y += float(entry["orbit_speed"]) * step
	for body: Dictionary in entry["decoratives"]:
		(body["pivot"] as Node3D).rotation.y += float(body["speed"]) * step
	if entry["ring"] != null:
		_pulse(entry["ring"], elapsed, 3.2)
	if entry["threat"] != null:
		_pulse(entry["threat"], elapsed, 5.5)


## Markers for one system: {smoking, building, watched, bodies:[{base, developed, building}]}.
## Returns {roots, smoke, ember, build_ring, probe, pulses, brightened}.
static func markers(entry: Dictionary, marks: Dictionary) -> Dictionary:
	var r := float(entry["radius"])
	var root := Node3D.new()
	var out := {"roots": [root], "smoke": [], "ember": null, "build_ring": null, "probe": null, "pulses": [], "brightened": []}
	if bool(marks.get("smoking", false)):
		for i in 7:
			var puff := _sphere(r * 0.35, _flat(Color("6b6560"), 0.5), 8)
			puff.set_meta("phase", float(i) / 7.0)
			root.add_child(puff)
			out["smoke"].append(puff)
		var ember := _sphere(r * 0.3, _flat(Color("ff6a3d"), 0.7), 10)
		ember.position = Vector3(0, r * 0.85, 0)
		root.add_child(ember)
		out["ember"] = ember
	if bool(marks.get("building", false)):
		var torus := TorusMesh.new()
		torus.inner_radius = r * 1.55
		torus.outer_radius = r * 1.65
		torus.rings = 48
		torus.ring_segments = 6
		var build_ring := MeshInstance3D.new()
		build_ring.mesh = torus
		build_ring.material_override = _flat(GOLD, 0.9)
		root.add_child(build_ring)
		out["build_ring"] = build_ring
	if bool(marks.get("watched", false)):
		var pivot := Node3D.new()
		var dot := _sphere(r * 0.16, _flat(Color("8fb8e0"), 1.0), 8)
		dot.position = Vector3(r * 2.3, r * 0.4, 0)
		pivot.add_child(dot)
		root.add_child(pivot)
		out["probe"] = pivot
	(entry["planet"] as Node3D).add_child(root)
	var bodies: Array = marks.get("bodies", [])
	for i in mini(bodies.size(), entry["decoratives"].size()):
		var mark: Dictionary = bodies[i]
		var body: Dictionary = entry["decoratives"][i]
		var size := float(body["size"])
		var body_root := Node3D.new()
		if bool(mark.get("base", false)) or bool(mark.get("developed", false)):
			body_root.add_child(ring(size * 1.5, size * 1.7, GOLD, 0.85))
		if bool(mark.get("building", false)):
			var pulse := ring(size * 1.9, size * 2.05, GOLD, 0.6)
			body_root.add_child(pulse)
			out["pulses"].append(pulse)
		if bool(mark.get("developed", false)):
			var material := (body["mesh"] as MeshInstance3D).material_override as StandardMaterial3D
			material.emission_energy_multiplier = 3.0
			out["brightened"].append(material)
		(body["mesh"] as Node3D).add_child(body_root)
		out["roots"].append(body_root)
	return out


static func free_markers(objects: Dictionary) -> void:
	for root: Node in objects["roots"]:
		if is_instance_valid(root):
			root.queue_free()
	for material: StandardMaterial3D in objects["brightened"]:
		material.emission_energy_multiplier = 1.0


static func animate_markers(objects: Dictionary, r: float, elapsed: float) -> void:
	for puff: MeshInstance3D in objects["smoke"]:
		var phase := float(puff.get_meta("phase"))
		var p := fmod(elapsed * 0.3 + phase, 1.0)
		puff.position = Vector3(sin(phase * 6.283 + elapsed * 0.6) * r * 0.35 * p, r * 0.8 + p * r * 3.2, cos(phase * 6.283) * r * 0.25 * p)
		puff.scale = Vector3.ONE * (0.5 + p * 1.8)
		(puff.material_override as StandardMaterial3D).albedo_color.a = 0.55 * (1.0 - p)
	if objects["ember"] != null:
		((objects["ember"] as MeshInstance3D).material_override as StandardMaterial3D).albedo_color.a = 0.45 + 0.3 * sin(elapsed * 7.0)
	if objects["build_ring"] != null:
		(objects["build_ring"] as Node3D).rotation.y = elapsed * 0.8
	if objects["probe"] != null:
		(objects["probe"] as Node3D).rotation.y = elapsed * 1.2
	for pulse: Node3D in objects["pulses"]:
		pulse.scale = Vector3.ONE * (1.0 + 0.15 * sin(elapsed * 4.0))


static func _cone_x(radius: float, height: float, color: Color, x: float, emissive := 0.35) -> MeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.top_radius = 0.0
	mesh.bottom_radius = radius
	mesh.height = height
	mesh.radial_segments = 12
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = _lit(color, emissive, 0.5, 0.25)
	node.rotation.z = -PI / 2.0
	node.position.x = x
	return node


static func _cylinder_x(top: float, bottom: float, height: float, color: Color, x: float, emissive := 0.35, sides := 12) -> MeshInstance3D:
	var mesh := CylinderMesh.new()
	mesh.top_radius = top
	mesh.bottom_radius = bottom
	mesh.height = height
	mesh.radial_segments = sides
	var node := MeshInstance3D.new()
	node.mesh = mesh
	node.material_override = _lit(color, emissive, 0.5, 0.25)
	node.rotation.z = PI / 2.0
	node.position.x = x
	return node


## One hull, nose along +X.
static func hull(id: String) -> Node3D:
	var group := Node3D.new()
	var color: Color = HULL_COLOR[id]
	match id:
		"SCOUT":
			group.add_child(_cone_x(0.14, 0.7, color, 0.175))
			group.add_child(_cylinder_x(0.08, 0.08, 0.35, color, -0.15))
		"RAIDER":
			group.add_child(_cone_x(0.2, 0.55, color, 0.1))
			group.add_child(_cylinder_x(0.16, 0.16, 0.5, color, -0.3))
		"BATTLELINE":
			group.add_child(_cylinder_x(0.26, 0.3, 1.1, color, 0.0, 0.2, 8))
			group.add_child(_cone_x(0.26, 0.3, color, 0.7))
		"DREADNOUGHT":
			group.add_child(_cylinder_x(0.42, 0.48, 1.7, color, 0.0, 0.3, 8))
			group.add_child(_cone_x(0.42, 0.4, color, 1.05))
			for side: float in [1.0, -1.0]:
				var spike := _cone_x(0.1, 0.5, color, -0.1, 0.3)
				spike.rotation.z = side * (PI / 2.4)
				spike.position.y = side * 0.35
				group.add_child(spike)
		"TANKER":
			group.add_child(_cylinder_x(0.22, 0.22, 1.3, color, 0.0))
			for x: float in [-0.5, 0.5]:
				var tank := _sphere(0.28, _lit(color, 0.15, 0.5, 0.25), 10)
				tank.position.x = x
				group.add_child(tank)
	return group


## A fleet in flight: {id, group, origin, target, departsAt, arrivesAt, hulls}.
## `order` is one entry of /hq/galaxy/fleets or a Duke raid (see GalaxySpaceScene).
static func fleet(order: Dictionary) -> Dictionary:
	var group := Node3D.new()
	var hulls: Array = []
	var composition: Dictionary = order.get("composition", {}) if order.get("composition") is Dictionary else {}
	for id: String in HULL_IDS:
		if float(composition.get(id, 0)) > 0.0:
			var node := hull(id)
			node.position = FORMATION[hulls.size() % FORMATION.size()]
			group.add_child(node)
			hulls.append(node)
	var origin_key := String(order["originSeasonId"]) if order.get("originSeasonId") != null else "fleet-origin:%s" % String(order.get("ownerAuthUid", ""))
	var origin := layout(origin_key)
	var target := layout(String(order.get("targetSeasonId", "")))
	group.position = origin
	var direction := target - origin
	if direction.length_squared() > 0.0:
		group.quaternion = Quaternion(Vector3.RIGHT, direction.normalized())
	var departs: float = float(order["departsAt"]) if order.get("departsAt") != null else float(order.get("sentAt", 0))
	return {"id": String(order.get("id", "")), "group": group, "origin": origin, "target": target, "departsAt": departs, "arrivesAt": float(order.get("arrivesAt", 0)), "hulls": hulls}


static func animate_fleet(entry: Dictionary, now_ms: float) -> void:
	var span := float(entry["arrivesAt"]) - float(entry["departsAt"])
	var fraction := clampf((now_ms - float(entry["departsAt"])) / span, 0.0, 1.0) if span > 0.0 else 1.0
	(entry["group"] as Node3D).position = (entry["origin"] as Vector3).lerp(entry["target"], fraction)
	for node: Node3D in entry["hulls"]:
		node.rotation.x += 0.01
