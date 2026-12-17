class_name OrdersScoutMap
extends Node3D
## The scout drone on the true-3D map (client-map-3d-scout-drone-plan-overlay.ts
## with -overlay.ts): while planning, cyan beads flowing from the AFC through
## each stop with a numbered disc on every stop (an outer ring when it was
## pulled back to the range), fainter beads for the flight home, the dotted
## range ring, a ghost leg to the tile under the pointer, and the orange
## "too far" line and stubs. In the air: the drone, the rest of its route and a
## glow under it, a white badge when zoomed out. Finds pop over the map; a
## framed find breathes a gold ring with a pin; a fresh report's main find
## bursts gold. Beads and rings are two MultiMeshes refilled at 30 Hz.

const CYAN := Color("4fd8ff")
const CYAN_DIM := Color("2a7f99")
const GHOST := Color("cfe9f2")
const BRASS := Color("f2c66b")
const RANGE_EDGE := Color("7fd0e6")
const LIMIT_RING := Color("2f9fc2")
const TOO_FAR := Color("ff8a5c")
const RANGE_EDGE_SCALE := 0.45
const LIMIT_RING_SCALE := 1.75
const TOO_FAR_MS := 1_400.0
const STUB_TILES := 6
const BEAD_SPACING := 0.42
const FLOW_PER_SECOND := 1.4
const MAX_BEADS := 4000
const MAX_RINGS := 72
const RISE := 0.09
const BURST_MS := 3_000.0
const BADGE_MAX_ZOOM := 16.0
## The strategy camera's field of view (StrategyCamera), for screen-sized marks.
const CAMERA_FOV := 38.0
## Pop text: the web paints 800 60px with a 12px stroke on a 96px canvas
## 0.042 of the screen high; drawn near 1:1 here so the outline survives
## minification.
const POP_FONT := 32
const GLOW_SHADER := """
shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, depth_test_disabled, shadows_disabled;
uniform int shape = 0;
varying vec4 tint;
vec3 to_linear(vec3 c) { return mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, step(c, vec3(0.04045))); }
void vertex() { tint = vec4(to_linear(COLOR.rgb), COLOR.a); }
void fragment() {
	float r = length(UV - 0.5) * 2.0;
	float a;
	if (shape == 0) {
		a = pow(max(0.0, 1.0 - r), 1.6);
	} else {
		// RingGeometry(0.55, 0.95) on a 1.9-wide quad.
		a = smoothstep(0.56, 0.6, r) * (1.0 - smoothstep(0.96, 1.0, r));
	}
	ALBEDO = tint.rgb * a * tint.a * 0.95;
}
"""

var scout: OrdersScout
var world: WorldData
var drone := OrdersScoutDrone.new()
var _beads := MultiMeshInstance3D.new()
var _rings := MultiMeshInstance3D.new()
var _numbers: Array[Sprite3D] = []
var _number_count := 0
var _badge := Sprite3D.new()
var _pin := Sprite3D.new()
var _gate := ScoutMotionGate.new()
## Test hook (orders-do sel_scout_look): keep the camera on the drone.
var follow := false
var _pops := {}
var _bead_count := 0
var _ring_count := 0
var _clock := 0.0
var _hover := -1
var _ghost_stale := -2
var _ghost_open := false
var _ghost_stops := 0


func setup(owner_scout: OrdersScout) -> void:
	scout = owner_scout
	world = scout.select.world
	_beads.multimesh = _layer(0.7, 0, MAX_BEADS)
	_rings.multimesh = _layer(1.9, 1, MAX_RINGS)
	for node: MultiMeshInstance3D in [_beads, _rings]:
		node.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		node.extra_cull_margin = 16384.0
		add_child(node)
	for i in OrdersScoutPlan.MAX_ROUTE_STOPS:
		var disc := Sprite3D.new()
		disc.texture = ScoutMapMarks.stop_disc()
		_mark(disc, ScoutMapMarks.SCREEN_SIZE, ScoutMapMarks.SIZE, 31)
		var number := Label3D.new()
		number.font = HudKit.sans_font()
		number.font_size = 72
		number.outline_size = 0
		number.modulate = Color.WHITE
		_fixed(number)
		number.pixel_size = disc.pixel_size
		number.render_priority = 32
		disc.add_child(number)
		disc.visible = false
		add_child(disc)
		_numbers.append(disc)
	_badge.texture = OrdersScoutIcons.texture("drone", Color.WHITE, 48)
	_badge.modulate = Color(1, 1, 1, 0.95)
	_badge.fixed_size = true
	_badge.pixel_size = 0.0009
	_badge.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	_badge.no_depth_test = true
	_badge.render_priority = 30
	_badge.visible = false
	add_child(_badge)
	_pin.texture = ScoutMapMarks.find_pin()
	_mark(_pin, ScoutMapMarks.SCREEN_SIZE * 2.6, ScoutMapMarks.SIZE * 2, 33)
	# Anchored at the stem's foot (web sprite centre 0.5, 0.02).
	_pin.offset = Vector2(0, ScoutMapMarks.SIZE * 2 * (0.5 - 0.02))
	_pin.visible = false
	add_child(_pin)
	add_child(drone)
	drone.setup(self)


## A drawn mark: `fraction` of the screen height for `texels`, over everything.
func _mark(sprite: Sprite3D, fraction: float, texels: int, priority: int) -> void:
	sprite.fixed_size = true
	sprite.pixel_size = ScoutMapMarks.pixel_size(fraction, texels, CAMERA_FOV)
	sprite.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	sprite.no_depth_test = true
	sprite.render_priority = priority
	sprite.double_sided = true


func _fixed(label: Label3D) -> void:
	label.fixed_size = true
	label.pixel_size = 0.00042
	label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	label.no_depth_test = true
	label.render_priority = 31
	label.outline_render_priority = 30
	label.double_sided = true


func _layer(size: float, shape: int, count: int) -> MultiMesh:
	var mesh := PlaneMesh.new()
	mesh.size = Vector2(size, size)
	var shader := Shader.new()
	shader.code = GLOW_SHADER
	var material := ShaderMaterial.new()
	material.shader = shader
	material.render_priority = 7
	material.set_shader_parameter("shape", shape)
	mesh.material = material
	var multimesh := MultiMesh.new()
	multimesh.transform_format = MultiMesh.TRANSFORM_3D
	multimesh.use_colors = true
	multimesh.mesh = mesh
	multimesh.instance_count = count
	multimesh.visible_instance_count = 0
	return multimesh


## A possibly fractional tile in scene space, on the ground.
func scene_at(x: float, y: float) -> Vector3:
	return Vector3(x + 0.5, maxf(world.height_at(x + 0.5, y + 0.5), 0.0), y + 0.5)


func _tile_point(index: int) -> Vector3:
	return scene_at(index % world.width, index / world.width)


func _bead(at: Vector3, color: Color, scale: float) -> void:
	if _bead_count >= MAX_BEADS:
		return
	_beads.multimesh.set_instance_transform(_bead_count, Transform3D(Basis.IDENTITY.scaled(Vector3(scale, 1, scale)), at + Vector3(0, RISE, 0)))
	_beads.multimesh.set_instance_color(_bead_count, color)
	_bead_count += 1


func _ring(index: int, color: Color, scale: float) -> void:
	if _ring_count >= MAX_RINGS:
		return
	_rings.multimesh.set_instance_transform(_ring_count, Transform3D(Basis.IDENTITY.scaled(Vector3(scale, 1, scale)), _tile_point(index) + Vector3(0, RISE + 0.01, 0)))
	_rings.multimesh.set_instance_color(_ring_count, color)
	_ring_count += 1


## Beads along a path of tiles, flowing forward (`phase` 0..1 of a gap).
func _bead_path(path: Array, color: Color, scale: float, phase: float) -> void:
	var carry := phase * BEAD_SPACING
	for i in range(1, path.size()):
		var a := _point(path[i - 1])
		var b := _point(path[i])
		var length := Vector2(b.x - a.x, b.z - a.z).length()
		if length > 3.0:
			continue
		var t := carry
		while t < length:
			_bead(a.lerp(b, t / length), color, scale)
			t += BEAD_SPACING
		carry = t - length


func _point(value: Variant) -> Vector3:
	if value is Vector2:
		return scene_at(value.x, value.y)
	return _tile_point(int(value))


func _number(n: int, index: int) -> void:
	if _number_count >= _numbers.size():
		return
	var disc := _numbers[_number_count]
	disc.position = _tile_point(index) + Vector3(0, RISE + 0.35, 0)
	(disc.get_child(0) as Label3D).text = str(n)
	(disc.get_child(0) as Label3D).font_size = 56 if n > 9 else 72
	disc.visible = true
	_number_count += 1


## The tile under the pointer while planning (desktop): it draws the ghost leg.
func _input(event: InputEvent) -> void:
	if event is InputEventMouseMotion and scout.plan.active and scout.select.orders.rig != null:
		var tile: Vector2i = scout.select.orders.rig.tile_at(event.position)
		_hover = world.index_of(posmod(tile.x, world.width), posmod(tile.y, world.height))


## createScoutGhostHoverGate: only a pointer that moved since the plan opened.
func _ghost_allowed() -> bool:
	var plan := scout.plan
	if not plan.active:
		_ghost_open = false
		return false
	if not _ghost_open or plan.stops.size() < _ghost_stops:
		_ghost_stale = _hover
	_ghost_open = true
	_ghost_stops = plan.stops.size()
	if _ghost_stale == _hover:
		return false
	_ghost_stale = -2
	return _hover >= 0


func _process(delta: float) -> void:
	_gate.record_frame(Time.get_ticks_msec())
	_clock += delta
	if _clock < 1.0 / 30.0:
		return
	_clock = 0.0
	var now := scout.session.now_ms()
	_bead_count = 0
	_ring_count = 0
	_number_count = 0
	_badge.visible = false
	_pin.visible = false
	var state := scout.state
	var plan := scout.plan
	var air := plan.flying(state.flight, now)
	var phase := fmod(now / 1000.0 * FLOW_PER_SECOND, 1.0)
	var flying := drone.sync(state.flight, now, not _gate.should_animate(), ScoutMotionGate.prefers_reduced_motion(), plan.is_home_land)
	if follow and flying:
		scout.select.orders.rig.jump_to(drone.ground_point(), 7.0, scout.select.orders.rig.yaw)
	if plan.active:
		_draw_plan(now, phase)
	elif flying:
		_draw_flight(air, now, phase)
	_draw_finds(now)
	_beads.multimesh.visible_instance_count = _bead_count
	_rings.multimesh.visible_instance_count = _ring_count
	for i in range(_number_count, _numbers.size()):
		_numbers[i].visible = false


func _draw_plan(now: float, phase: float) -> void:
	var plan := scout.plan
	var flight := scout.state.flight
	for tile in scout.range.edge(flight, now):
		_bead(_tile_point(tile), RANGE_EDGE, RANGE_EDGE_SCALE)
	var current := plan.preview(flight, now)
	var stops: Array = []
	var legs: Array = []
	if not current.is_empty():
		legs = current["route"]["legs"]
		stops = current["route"]["stops"]
		var outbound: Array = [int(current["launch"])]
		for leg: Dictionary in legs:
			for tile: Array in leg["tiles"]:
				outbound.append(int(tile[0]))
		_bead_path(outbound, CYAN, 1.0, phase)
		if plan.flying(flight, now).is_empty() and not stops.is_empty():
			_bead_path(plan.line(int(stops[-1]), int(current["launch"])), CYAN_DIM, 0.7, phase)
	if _ghost_allowed() and plan.stops.size() < plan.capacity(flight, now) and not plan.is_home_ground(_hover):
		var from: int = int(stops[-1]) if not stops.is_empty() else (plan.plan_launch(_hover, flight, now) if plan.can_plan() else -1)
		if from >= 0 and not (not stops.is_empty() and from == _hover):
			var leg := plan.leg(from, _hover)
			var ghost: Array = [from]
			for tile: Array in leg["tiles"]:
				ghost.append(int(tile[0]))
			_bead_path(ghost, GHOST, 0.75, phase)
			_bead(_tile_point(int(leg["end"])), GHOST * Color(0.6, 0.6, 0.6, 1.0), 1.1)
	var bump := maxf(0.0, 1.0 - (now - plan.bump_at) / 350.0)
	var added: int = (plan.flying(flight, now).get("waypoints", []) as Array).size()
	for i in stops.size():
		var pulse := 1.0 + 0.12 * sin(now / 220.0) + 0.5 * bump if i == stops.size() - 1 else 1.0
		if bool(legs[i]["clamped"]):
			_ring(int(stops[i]), LIMIT_RING, pulse * LIMIT_RING_SCALE)
		_number(added + i + 1, int(stops[i]))
	var since := now - plan.bump_at
	for i in stops.size():
		if not bool(legs[i]["clamped"]) or i >= plan.stops.size():
			continue
		var line := plan.line(int(stops[i]), plan.stops[i])
		if i == stops.size() - 1 and since >= 0.0 and since < TOO_FAR_MS:
			_bead_path(line, TOO_FAR * Color(1, 1, 1, 1.0 - since / TOO_FAR_MS), 0.6, phase)
			continue
		var stub := line.slice(0, STUB_TILES + 1)
		_bead_path(stub, TOO_FAR, 0.8, phase)
		_ring(stub[-1], TOO_FAR, 0.4)


func _draw_flight(air: Dictionary, now: float, phase: float) -> void:
	var steps: Array = air["steps"]
	var turn := int(air["turnIndex"])
	var from := maxi(0, scout.plan.step_index_at(air, now))
	var path := func(a: int, b: int) -> Array:
		var out: Array = []
		for i in range(a, b):
			out.append(world.index_of(int(steps[i]["x"]), int(steps[i]["y"])))
		return out
	_bead_path(path.call(from, turn + 1), CYAN, 0.85, phase)
	_bead_path(path.call(maxi(from, turn), steps.size()), CYAN_DIM, 0.65, phase)
	var n := 0
	for stop: Variant in air.get("waypoints", []):
		n += 1
		var index := world.index_of(int(stop["x"]), int(stop["y"]))
		for i in range(from + 1, turn + 1):
			if world.index_of(int(steps[i]["x"]), int(steps[i]["y"])) == index:
				_number(n, index)
				break
	var under := drone.ground_point()
	var beat := 0.5 + 0.5 * sin(now / 260.0)
	_bead(under, CYAN, 1.6 + 0.3 * beat)
	if _zoom() < BADGE_MAX_ZOOM:
		_badge.position = under + Vector3(0, RISE + 0.6, 0)
		_badge.visible = true


## Pixels per tile at the camera's focus.
func _zoom() -> float:
	var camera := get_viewport().get_camera_3d()
	if camera == null:
		return 22.0
	var distance := camera.global_position.distance_to(drone.ground_point())
	return get_viewport().get_visible_rect().size.y / (2.0 * distance * tan(deg_to_rad(camera.fov) * 0.5))


func _draw_finds(now: float) -> void:
	var state := scout.state
	var live := {}
	for pop: Dictionary in state.pops:
		var t := (now - float(pop["at"])) / OrdersScoutState.POP_MS
		if t < 0.0 or t >= 1.0:
			continue
		var key := "%d|%d|%d" % [int(pop["at"]), int(pop["x"]), int(pop["y"])]
		live[key] = true
		var label: Label3D = _pops.get(key)
		if label == null:
			label = Label3D.new()
			label.text = String(pop["text"])
			label.font = HudKit.sans_font()
			label.font_size = POP_FONT
			label.modulate = Color("ffd76a")
			label.outline_modulate = Color(0.094, 0.055, 0.016, 0.95)
			label.outline_size = 14
			_fixed(label)
			add_child(label)
			_pops[key] = label
		var grow := minf(1.0, t / 0.1)
		label.pixel_size = ScoutMapMarks.pixel_size(0.042, 96.0, CAMERA_FOV) * 60.0 / POP_FONT * (0.6 + 0.4 * grow)
		label.modulate.a = 1.0 if t < 0.66 else 1.0 - (t - 0.66) / 0.34
		label.position = scene_at(int(pop["x"]), int(pop["y"])) + Vector3(0, 0.8 + 1.6 * t, 0)
		var ring := (now - float(pop["at"])) / 700.0
		if ring >= 0.0 and ring < 1.0:
			_ring(world.index_of(int(pop["x"]), int(pop["y"])), BRASS * Color(1, 1, 1, 1.0 - ring), 0.8 + 0.9 * ring)
	for key: String in _pops.keys():
		if not live.has(key):
			(_pops[key] as Node).queue_free()
			_pops.erase(key)
	if state.pops.size() > 0 and live.is_empty():
		state.pops.clear()
	if state.focus >= 0 and scout.card_up():
		_ring(state.focus, BRASS, 1.8 + 0.2 * sin(now / 240.0))
		_pin.position = _tile_point(state.focus) + Vector3(0, RISE + 0.15 * absf(sin(now / 300.0)), 0)
		_pin.visible = true
	var report := state.report
	var since := now - float(report.get("at", -1e12))
	if not report.is_empty() and since >= 0.0 and since < BURST_MS and not scout.plan.active:
		var focus := world.index_of(int(report.get("focusX", report.get("targetX", 0))), int(report.get("focusY", report.get("targetY", 0))))
		for k in 2:
			var t := fposmod(since / 1000.0 + k * 0.5, 1.0)
			_ring(focus, BRASS * Color(1, 1, 1, 1.0 - t), 1.0 + 1.2 * t)
