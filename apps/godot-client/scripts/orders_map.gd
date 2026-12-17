class_name OrdersMap
extends Node3D
## What orders look like on the map, following the web client's true-3D
## overlays: muster standards with soldiers and the fill badge
## (client-map-3d-muster-overlay.ts), march-target and waypoint flags with
## the route (client-map-3d-waypoint-flag.ts, client-map-3d.ts
## syncWaypointMarkers), claim plates whose stripes draw in from the launch
## side (client-map-3d-frontier-claim-plates.ts), settles
## (client-map-3d-settle-overlay.ts), construction sites
## (client-map-3d-construction/), incoming attacks
## (client-map-3d-attack-overlay.ts), Aether walls and bridges
## (OrdersMapAether), and targeting highlights. The pieces are built in
## OrdersMapKit / OrdersMapAether / OrdersMapCrowd. Only tiles with something
## on them get a node; nothing here loops over the map.

const PLATE_SHADER := """
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled;
uniform vec4 tint : source_color = vec4(1.0);
uniform float fill = 1.0;
uniform float reverse = 0.0;
uniform int shape = 0;
uniform float pulse = 0.0;
void fragment() {
	vec2 p = UV - 0.5;
	float a = 0.0;
	if (shape == 0) {
		// client-claim-stripes.ts CLAIM_STRIPES_GLSL: 4 stripe pairs drawn in
		// one at a time from the corner the claim comes from.
		vec2 cu = vec2(0.03) + 0.94 * UV;
		float pairs = 4.0;
		float count = 9.0;
		float spread = 2.0;
		float prog = clamp(fill, 0.0, 1.0);
		float t = (cu.x + cu.y) * pairs;
		float m = floor(t + 0.5);
		float order = reverse > 0.5 ? count - 1.0 - m : m;
		float drawn = clamp((prog * (count - 1.0 + spread) - order) / spread, 0.0, 1.0);
		float c = m / pairs;
		float lo = max(0.0, c - 1.0);
		float hi = min(1.0, c);
		float along = (cu.x - cu.y - (2.0 * lo - c)) / max(0.0001, 2.0 * (hi - lo));
		float on_stroke = drawn <= 0.0 ? 0.0 : (drawn >= 1.0 ? 1.0 : step(along, drawn));
		float tri = abs(fract(t) - 0.5);
		float aa = fwidth(t);
		float stripe = smoothstep(0.25 - aa * 0.75, 0.25 + aa * 0.75, tri) * on_stroke;
		float claimed = mix(0.1 * prog, 0.55, stripe);
		a = mix(claimed, 0.325 * prog, smoothstep(0.2, 0.5, aa));
	} else if (shape == 1) {
		a = step(0.43, max(abs(p.x), abs(p.y)));
	} else if (shape == 2) {
		float bar = step(min(abs(p.x - p.y), abs(p.x + p.y)), 0.06) * step(max(abs(p.x), abs(p.y)), 0.4);
		a = max(bar, 0.28);
	} else {
		float r = length(p) * 2.0;
		a = step(fill - 0.14, r) * step(r, fill) * (1.0 - fill * 0.8);
	}
	if (pulse > 0.0) {
		a *= 0.55 + 0.45 * sin(TIME * pulse);
	}
	ALBEDO = tint.rgb;
	ALPHA = a * tint.a;
}
"""
const LOST_MS := 1400.0
const MARCH_RED := Color("ef4444")
const QUEUED_GREY := Color("8b93a0")
const HALT := Color("f59e0b")
## The finished height of a structure the scaffold climbs to (scene units).
const SITE_HEIGHT := 0.4

var orders: Orders
var state: OrdersState
var session: LiveSession
var world: WorldData
var crowd := OrdersMapCrowd.new()
var _shader := Shader.new()
var _quad := PlaneMesh.new()
## key -> node; a key is "<kind>:<tile or id>".
var _nodes := {}
var _highlight := MultiMeshInstance3D.new()
var _lost: Array = []
## Incoming attacks have no start time on the wire: first seen, per tile.
var _incoming_seen := {}
var _clock := 0.0


func setup(hub: Orders) -> void:
	orders = hub
	state = hub.state
	session = hub.session
	world = hub.world
	_shader.code = PLATE_SHADER
	_quad.size = Vector2(0.94, 0.94)
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.vertex_color_use_as_albedo = true
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	var mesh := PlaneMesh.new()
	mesh.size = Vector2(0.9, 0.9)
	mesh.material = material
	_highlight.multimesh = MultiMesh.new()
	_highlight.multimesh.transform_format = MultiMesh.TRANSFORM_3D
	_highlight.multimesh.use_colors = true
	_highlight.multimesh.mesh = mesh
	_highlight.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_highlight)
	add_child(crowd)
	hub.targeting.changed.connect(_draw_targets)
	add_child(CombatMapLayer.new(hub))  # wrecks, marines, marches, arrow, insignia, supply, in-flight outlines


func ground(index: int, lift := 0.1) -> Vector3:
	var x := index % world.width + 0.5
	var z := index / world.width + 0.5
	return WorldWrap.near(Vector3(x, maxf(world.height_at(x, z), 0.0) + lift, z))  # the copy nearest the camera: the world wraps


## A tile lost to an enemy: a red flash with a widening ring.
func flash_lost(index: int) -> void:
	_lost.append([index, Time.get_ticks_msec()])


func _plate(key: String, index: int, shape: int, color: Color, fill := 1.0, pulse := 0.0, lift := 0.1, reverse := false) -> MeshInstance3D:
	var node: MeshInstance3D = _nodes.get(key)
	if node == null:
		node = MeshInstance3D.new()
		node.mesh = _quad
		node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		var material := ShaderMaterial.new()
		material.shader = _shader
		node.material_override = material
		add_child(node)
		_nodes[key] = node
		node.position = ground(index, lift)
	var mat: ShaderMaterial = node.material_override
	mat.set_shader_parameter("tint", color)
	mat.set_shader_parameter("fill", fill)
	mat.set_shader_parameter("shape", shape)
	mat.set_shader_parameter("pulse", pulse)
	mat.set_shader_parameter("reverse", 1.0 if reverse else 0.0)
	return node


## A pooled node made by `make` the first time `key` is drawn.
func _node(key: String, make: Callable) -> Node3D:
	var node: Node3D = _nodes.get(key)
	if node == null:
		node = make.call()
		add_child(node)
		_nodes[key] = node
	return node


func _color_of(player_id: String) -> Color:
	var territory := session.territory
	return territory.colors[territory.empire_for(player_id)] if player_id != "" else Color.WHITE


static func remaining(ms: float) -> String:
	var seconds := maxi(0, int(ceil(ms / 1000.0)))
	if seconds < 60:
		return "%ds" % seconds
	var minutes := int(ceil(seconds / 60.0))
	if minutes < 60:
		return "%dm" % minutes
	return "%dh %dm" % [minutes / 60, minutes % 60]


func _process(delta: float) -> void:
	_clock += delta
	if _clock < 1.0 / 30.0:
		return
	_clock = 0.0
	var keep := {}
	var now := session.now_ms()
	var mine := _color_of(session.self_id)
	crowd.begin()
	_draw_flags(keep, now)
	_draw_queues(keep, mine, now)
	_draw_progress(keep, now, mine)
	_draw_walls(keep, now)
	# The scout drone is drawn by OrdersScoutMap (select-place helper).
	for entry: Array in _lost.duplicate():
		var age := float(Time.get_ticks_msec() - int(entry[1]))
		if age > LOST_MS:
			_lost.erase(entry)
			continue
		var t := age / LOST_MS
		keep["lostp:%d" % entry[0]] = _plate("lostp:%d" % entry[0], entry[0], 2, Color(Color("ff3a30"), 1.0 - t), 1.0, 0.0, 0.14)
		keep["lostr:%d" % entry[0]] = _plate("lostr:%d" % entry[0], entry[0], 3, Color("ff7a6e"), 0.1 + t * 0.9, 0.0, 0.16)
	crowd.commit()
	for key: String in _nodes.keys():
		if not keep.has(key):
			(_nodes[key] as Node).queue_free()
			_nodes.erase(key)


## Every visible flag gets the standard and its soldiers; our own flags also
## get the fill badge, and a marching flag a red flag on its target.
func _draw_flags(keep: Dictionary, now: float) -> void:
	var march_stack := {}
	for index: int in state.flags:
		var muster: Dictionary = state.flags[index]
		var owner := String(muster.get("ownerId", ""))
		var mode := String(muster.get("mode", "HOLD"))
		var advance := mode == "ADVANCE"
		var wx := index % world.width
		var wy := index / world.width
		var banner := _node("flag:%d" % index, func() -> Node3D: return OrdersMapKit.muster_banner(OrdersMapCrowd.hash01(wx, wy, 0, 99)))
		banner.position = ground(index, 0.016)
		OrdersMapKit.tint_banner(banner, _color_of(owner), advance)
		keep["flag:%d" % index] = banner
		var cap := state.flag_cap(int(muster.get("capLevel", 0)))
		var fill := clampf(float(muster.get("amount", 0)) / maxf(cap, 1.0), 0.0, 1.0)
		crowd.soldiers(ground(index, 0.0), wx, wy, fill, advance, Time.get_ticks_msec())
		if owner != session.self_id:
			continue
		# An attack commitment fills the badge in brass, else it fills to the cap.
		var attack := mode == "MARCH" and float(muster.get("commitManpower", 0)) > 0.0
		var goal := float(muster.get("commitManpower", 0)) if attack else float(cap)
		var badge := _node("flagb:%d" % index, func() -> Node3D: return OrdersMapKit.badge())
		var bob := sin((Time.get_ticks_msec() / 2600.0 + OrdersMapCrowd.hash01(wx, wy, 0, 41)) * TAU) * 0.035
		badge.position = ground(index, 0.016 + OrdersMapKit.BADGE_Y + bob)
		OrdersMapKit.set_badge(badge, clampf(float(muster.get("amount", 0)) / maxf(goal, 1.0), 0.0, 1.0), "attack" if attack else "capacity")
		keep["flagb:%d" % index] = badge
		if mode == "MARCH" and muster.has("targetX"):
			var target := state.index_of(muster, "targetX", "targetY")
			if target >= 0:
				var stack: int = march_stack.get(target, 0)
				march_stack[target] = stack + 1
				var key := "march:%d:%d" % [target, stack]
				var flag := _node(key, func() -> Node3D: return OrdersMapKit.waypoint_flag())
				OrdersMapKit.tint_waypoint(flag, MARCH_RED, MARCH_RED, 1.0, false)
				OrdersMapKit.queue_badge(flag, stack + 1 if stack > 0 else 0)
				var offset := Vector3.ZERO if stack == 0 else Vector3(cos(stack * TAU / 6.0), 0, sin(stack * TAU / 6.0)) * 0.16
				_wave_flag(flag, ground(target, 0.01) + offset)
				keep[key] = flag
		if bool(muster.get("inFlight", false)) and muster.has("fightX"):
			var fight := state.index_of(muster, "fightX", "fightY")
			if fight >= 0:
				keep["fight:%d" % fight] = _plate("fight:%d" % fight, fight, 1, Color("d9ad52"), 1.0, 6.0, 0.12)


func _wave_flag(flag: Node3D, at: Vector3) -> void:
	var t := Time.get_ticks_msec() / 1000.0
	flag.position = at + Vector3(0, sin(t * 1.4) * 0.02, 0)
	flag.get_child(0).rotation.y = t * 0.2
	(flag.get_child(3) as Node3D).rotation.y = sin(t * 2.4) * 0.18


func _draw_queues(keep: Dictionary, mine: Color, _now: float) -> void:
	var queue := state.waypoints()
	var blocked: bool = not state.waypoint_status.is_empty() and bool(state.waypoint_status[0][1])
	for i in queue.size():
		var target := state.index_of(queue[i])
		if target < 0 or _capturing(target):
			continue
		var active := i == 0
		var flag := _node("way:%d" % target, func() -> Node3D: return OrdersMapKit.waypoint_flag())
		var banner := (HALT if blocked else mine) if active else QUEUED_GREY
		var glow := (HALT if blocked else mine.lerp(Color.WHITE, 0.45)) if active else QUEUED_GREY
		OrdersMapKit.tint_waypoint(flag, banner, glow, 1.0 if active else maxf(0.3, 0.65 - (i - 1) * 0.12), active and blocked)
		OrdersMapKit.queue_badge(flag, 0 if active else i + 1)
		_wave_flag(flag, ground(target, 0.01))
		keep["way:%d" % target] = flag
	for step in state.waypoint_route:
		keep["route:%d" % step] = _plate("route:%d" % step, step, 1, Color(HALT if blocked else mine, 0.5), 1.0, 0.0, 0.08)
	for entry: Variant in state.dev_queue():
		var index := state.index_of(entry)
		if index >= 0:
			keep["dq:%d" % index] = _plate("dq:%d" % index, index, 1, Color("fbbf24") if String(entry.get("kind", "")) == "SETTLE" else Color("7dd3fc"), 1.0, 0.0, 0.09)


func _capturing(index: int) -> bool:
	for id: String in state.captures:
		if int(state.captures[id]["target"]) == index:
			return true
	return false


func _draw_progress(keep: Dictionary, now: float, mine: Color) -> void:
	for id: String in state.captures:
		var capture: Dictionary = state.captures[id]
		var target := int(capture["target"])
		if target < 0:
			continue
		var done := clampf((now - float(capture["startAt"])) / maxf(float(capture["resolvesAt"]) - float(capture["startAt"]), 1.0), 0.0, 1.0)
		var origin := int(capture["origin"])
		var from := Vector2i(origin % world.width - target % world.width, origin / world.width - target / world.width) if origin >= 0 else Vector2i.ZERO
		# The stripes draw in from the side the claim comes from (claimStripesReversed).
		keep["cap:" + id] = _plate("cap:" + id, target, 0, mine, done, 0.0, 0.11, from.x + from.y > 0)
	for pending: Variant in state.settles():
		var index := state.index_of(pending)
		if index < 0:
			continue
		var started := float(pending.get("startedAt", 0))
		var progress := clampf((now - started) / maxf(float(pending.get("resolvesAt", 0)) - started, 1.0), 0.0, 1.0)
		var marker := _node("set:%d" % index, func() -> Node3D: return OrdersMapKit.settle_marker())
		marker.position = ground(index, 0.0)
		OrdersMapKit.fill_settle(marker, mine, maxf(0.04, progress))
		keep["set:%d" % index] = marker
		crowd.wanderers(ground(index, 0.0), index % world.width, index / world.width, maxi(2, roundi(2 + progress * 16)), 0.84, Time.get_ticks_msec())
	var drawn := 0
	for index: int in state.sites:
		drawn += 1
		if drawn > 96:  # MAX_CONSTRUCTION_SITES
			break
		var overlay: Dictionary = state.sites[index][1]
		var ends := float(overlay.get("completesAt", 0))
		var began := float(overlay.get("startedAt", ends - 300000.0))
		if ends <= began:
			continue
		var paused := overlay.has("pausedAt")
		var at := float(overlay.get("pausedAt", now))
		var fraction := clampf((at - began) / (ends - began), 0.0, 1.0)
		var phase := mini(3, int(floor(fraction * 4.0)))
		var building := String(overlay.get("status", "")) != "removing"
		var steps_done := mini(15, int(floor(fraction * 16.0)))
		var crates := 4 - steps_done % 4 if building else steps_done % 4 + 1
		var crew := clampi(roundi(float(overlay.get("manpower", 50)) / 12.5), 4, 12)
		var stalled := paused or fraction >= 1.0
		BldxPods.track(index, state.sites[index][0], overlay, phase, building, stalled, ground(index, 0.0), began, ends)  # M34: the AFC flies a parts pod at each new phase
		var fort: bool = state.sites[index][0] == "fort"  # FORT_CONSTRUCTION_LAYOUT: the stack and crew stay inside the walls
		crowd.site(ground(index, 0.0), index % world.width, index / world.width, BldxSites.height_at(index, SITE_HEIGHT), phase + 1 if building else 4 - phase, 0 if BldxPods.awaiting(index) else crates, crew, float(overlay.get("pausedAt", ends)) if stalled else now, Vector2(-0.17, -0.33) if fort else Vector2(-0.4, -0.4), 0.56 if fort else 0.84)
	for index: int in state.incoming:
		var left := float(state.incoming[index]["resolvesAt"]) - now
		if not _incoming_seen.has(index):
			_incoming_seen[index] = [now, float(state.incoming[index]["resolvesAt"])]
		var seen: Array = _incoming_seen[index]
		var from := int(state.incoming[index].get("from", -1))
		var attacker := String((session.tiles.get(from, {}) as Dictionary).get("ownerId", "")) if from >= 0 else ""
		var claim := clampf((now - float(seen[0])) / maxf(float(seen[1]) - float(seen[0]), 1.0), 0.0, 1.0)
		var dir := Vector2i(from % world.width - index % world.width, from / world.width - index / world.width) if from >= 0 else Vector2i.ZERO
		keep["incp:%d" % index] = _plate("incp:%d" % index, index, 0, _color_of(attacker) if attacker != "" else Color("8a8f98"), claim, 0.0, 0.1, dir.x + dir.y > 0)
		var marker := _node("inc:%d" % index, func() -> Node3D: return OrdersMapKit.attack_x())
		marker.position = ground(index, 0.0)
		OrdersMapKit.pulse_attack_x(marker, left, Time.get_ticks_msec())
		keep["inc:%d" % index] = marker
	for index: int in _incoming_seen.keys():
		if not state.incoming.has(index):
			_incoming_seen.erase(index)


## Pylons at both corners of every walled tile edge with a bolt between them
## (client-map-3d-aether-wall-pylon-sync.ts); a pylon at each bridge end,
## turned to face the other (client-map-3d-aether-bridge-pylon-sync.ts).
func _draw_walls(keep: Dictionary, now: float) -> void:
	var clock := float(Time.get_ticks_msec())
	var slot := 0
	for wall: Variant in state.walls:
		if not (wall is Dictionary) or float(wall.get("endsAt", INF)) <= now:
			continue
		var origin := state.index_of(wall.get("origin"))
		var direction := String(wall.get("direction", "N"))
		if origin < 0 or not OrdersTargeting.WALL_STEPS.has(direction):
			continue
		var span := Vector2(1, 0) if direction in ["N", "S"] else Vector2(0, 1)
		for i in int(wall.get("length", 1)):
			var base := Vector2(origin % world.width, origin / world.width) + span * i
			var corners: Array[Vector2] = []
			match direction:
				"N": corners = [base, base + Vector2(1, 0)]
				"E": corners = [base + Vector2(1, 0), base + Vector2(1, 1)]
				"S": corners = [base + Vector2(0, 1), base + Vector2(1, 1)]
				_: corners = [base, base + Vector2(0, 1)]
			var face := atan2(corners[1].x - corners[0].x, corners[1].y - corners[0].y)
			var points: Array[Vector3] = []
			for c in 2:
				var at := Vector3(corners[c].x, maxf(world.height_at(corners[c].x, corners[c].y), 0.0) + 0.01, corners[c].y)
				points.append(at)
				var key := "wallp:%s:%d:%d" % [str(wall.get("wallId", origin)), i, c]
				var pylon := _node(key, func() -> Node3D: return OrdersMapAether.wall_pylon())
				pylon.rotation.y = face
				OrdersMapAether.pulse_wall_pylon(pylon, at, slot, clock)
				slot += 1
				keep[key] = pylon
			var bolt_key := "wallb:%s:%d" % [str(wall.get("wallId", origin)), i]
			var bolt := _node(bolt_key, func() -> Node3D: return OrdersMapAether.wall_bolt(i))
			OrdersMapAether.place_bolt(bolt as MeshInstance3D, points[0] + Vector3(0, 0.08, 0), points[1] + Vector3(0, 0.08, 0), clock)
			keep[bolt_key] = bolt
	var end_slot := 0
	for bridge: Variant in state.bridges:
		if not (bridge is Dictionary) or float(bridge.get("endsAt", INF)) <= now:
			continue
		var ends := [state.index_of(bridge.get("from")), state.index_of(bridge.get("to"))]
		if ends[0] < 0 or ends[1] < 0:
			continue
		var a := ground(ends[0], 0.1)
		var b := ground(ends[1], 0.1)
		for e in 2:
			var key := "bridge:%s:%d" % [str(bridge.get("bridgeId", "")), e]
			var pylon := _node(key, func() -> Node3D: return OrdersMapAether.bridge_pylon())
			pylon.rotation.y = atan2(b.x - a.x, b.z - a.z) + (PI if e == 1 else 0.0)
			OrdersMapAether.pulse_bridge_pylon(pylon, a if e == 0 else b, end_slot, clock)
			end_slot += 1
			keep[key] = pylon


## Valid target tiles while an ability is armed, as one MultiMesh; the wall's
## arrow tiles as plates with an arrow.
func _draw_targets() -> void:
	var targeting := orders.targeting
	var tone: Color = OrdersTargeting.TONE_STATUS[String(OrdersTargeting.TONES.get(targeting.ability, "red"))]
	var tiles: Array = targeting.valid.keys() + targeting.arrows.keys()
	var multimesh := _highlight.multimesh
	multimesh.instance_count = tiles.size()
	for i in tiles.size():
		var index: int = tiles[i]
		multimesh.set_instance_transform(i, Transform3D(Basis.IDENTITY, ground(index, 0.07)))
		multimesh.set_instance_color(i, Color(tone, 0.75 if targeting.arrows.has(index) else (0.5 if index == targeting.source else 0.3)))
