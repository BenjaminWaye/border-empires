class_name CombatMapSupply
extends Node3D
## Frontier supply lines in 3D (client-map-3d-frontier-supply-overlay.ts in
## the look of client-frontier-supply-style.ts): every route from
## CombatMapSupplyModel is one ribbon 0.12 of a tile wide (plus a soft dark
## shadow edge) 0.035 over the ground, pale at rest (0.1) and lit by pulses
## travelling outward at 1.2 tiles/s, 2.4 tiles apart, a sharp head and a soft
## tail; the empire colour lifted toward white (0.2 body, 0.55 core). Each cut
## tile gets a flat ring (radius 0.32, width 0.06) breathing 0.3..0.65 at the
## pulses' pace. The model is recomputed at most once a second, only when
## tiles or reach changed; per frame only the shader's clock moves.

const RISE := 0.035
const ROUTE_WIDTH := 0.12
const RIBBON_EXTENT := 1.9
const BODY_WHITE := 0.2
const CORE_WHITE := 0.55
const RING_RADIUS := 0.32
const RING_WIDTH := 0.06
const RING_SEGMENTS := 24
const PERIOD_MS := 2000.0  # SUPPLY_PULSE_SPACING / SUPPLY_PULSE_SPEED
const SHADER := """
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled;
uniform vec4 body : source_color;
uniform vec4 core : source_color;
uniform float clock_s = 0.0;
uniform float ring_alpha = 0.5;
varying float kind;
void vertex() { kind = CUSTOM0.x; }
void fragment() {
	if (kind > 0.5) {
		ALBEDO = core.rgb;
		ALPHA = ring_alpha;
	} else {
		float across = abs(UV.y) * %f;
		float t = (UV.x - clock_s * 1.2) / 2.4;
		float behind = 1.0 - fract(t);
		float pulse = min(1.0, behind / 0.04) * max(0.0, 1.0 - behind / 0.45);
		float lit = mix(0.1, 1.0, pulse);
		if (across < 0.4) {
			ALBEDO = core.rgb;
			ALPHA = 0.7 * lit;
		} else if (across < 1.0) {
			ALBEDO = mix(core.rgb, body.rgb, smoothstep(0.4, 0.6, across));
			ALPHA = 0.7 * lit;
		} else {
			ALBEDO = vec3(0.0);
			ALPHA = 0.7 * (0.05 + pulse * 0.3) * (1.0 - smoothstep(1.0, %f, across));
		}
	}
}
"""

var dirty := true
var layer: CombatMapLayer
var _mesh := MeshInstance3D.new()
var _material := ShaderMaterial.new()
var _clock := 0.0
var _reach_size := -1
var _focus := Vector3(INF, 0, INF)


func setup(owner_layer: CombatMapLayer) -> void:
	layer = owner_layer
	var shader := Shader.new()
	shader.code = SHADER % [RIBBON_EXTENT, RIBBON_EXTENT]
	_material.shader = shader
	_material.render_priority = 6
	_mesh.material_override = _material
	_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_mesh)


func _process(delta: float) -> void:
	var now := float(Time.get_ticks_msec())
	_material.set_shader_parameter("clock_s", fmod(now, PERIOD_MS * 30.0) / 1000.0)
	_material.set_shader_parameter("ring_alpha", 0.3 + 0.35 * (0.5 - 0.5 * cos(fmod(now, PERIOD_MS) / PERIOD_MS * TAU)))
	_clock += delta
	if _clock < 1.0:
		return
	_clock = 0.0
	var focus := layer.focus()
	var moved := Vector2(focus.x - _focus.x, focus.z - _focus.z).length() > 24.0
	if not dirty and not moved and layer.session.reach.size() == _reach_size:
		return
	dirty = false
	_focus = focus
	_reach_size = layer.session.reach.size()
	_rebuild()


func _rebuild() -> void:
	var session := layer.session
	var world := layer.world
	var bridges: Array = []
	var now := session.now_ms()
	for bridge: Variant in layer.orders.state.bridges:
		if bridge is Dictionary and String(bridge.get("ownerId", session.self_id)) == session.self_id and float(bridge.get("endsAt", INF)) > now:
			var a := layer.orders.state.index_of(bridge.get("from"))
			var b := layer.orders.state.index_of(bridge.get("to"))
			if a >= 0 and b >= 0:
				bridges.append([a, b])
	var model := CombatMapSupplyModel.compute(session.tiles, session.self_id, session.reach, bridges, world.width, world.height)
	if model["links"].is_empty():
		_mesh.mesh = null
		return
	var mine := layer.color_of(session.self_id)
	_material.set_shader_parameter("body", mine.lerp(Color.WHITE, BODY_WHITE))
	_material.set_shader_parameter("core", mine.lerp(Color.WHITE, CORE_WHITE))
	var tool := SurfaceTool.new()
	tool.begin(Mesh.PRIMITIVE_TRIANGLES)
	tool.set_custom_format(0, SurfaceTool.CUSTOM_R_FLOAT)
	for route: Array in CombatMapSupplyModel.routes(model, world.width, world.height):
		_ribbon(tool, route)
	for cut: Vector2i in model["cuts"]:
		_ring(tool, cut)
	_mesh.mesh = tool.commit()


## Places a route's first point at the copy nearest the camera; the rest follow it.
func _ribbon(tool: SurfaceTool, route: Array) -> void:
	var first: Vector3 = route[0]
	var anchor := layer.ground_at(first.x + 0.5, first.y + 0.5)
	var shift := Vector2(anchor.x - first.x, anchor.z - first.y)
	var half := ROUTE_WIDTH / 2.0 * RIBBON_EXTENT
	var previous_l := Vector3.ZERO
	var previous_r := Vector3.ZERO
	var previous_d := 0.0
	for i in route.size():
		var p: Vector3 = route[i]
		var a: Vector3 = route[maxi(0, i - 1)]
		var b: Vector3 = route[mini(route.size() - 1, i + 1)]
		var dir := Vector2(b.x - a.x, b.y - a.y).normalized()
		var side := Vector2(-dir.y, dir.x) * half
		var x := p.x + shift.x
		var z := p.y + shift.y
		var y := maxf(layer.world.height_at(x, z), 0.0) + RISE
		var left := Vector3(x + side.x, y, z + side.y)
		var right := Vector3(x - side.x, y, z - side.y)
		if i > 0:
			_vertex(tool, previous_l, previous_d, -1.0, 0.0)
			_vertex(tool, previous_r, previous_d, 1.0, 0.0)
			_vertex(tool, right, p.z, 1.0, 0.0)
			_vertex(tool, previous_l, previous_d, -1.0, 0.0)
			_vertex(tool, right, p.z, 1.0, 0.0)
			_vertex(tool, left, p.z, -1.0, 0.0)
		previous_l = left
		previous_r = right
		previous_d = p.z


func _ring(tool: SurfaceTool, cut: Vector2i) -> void:
	var centre := layer.ground_at(cut.x + 0.5, cut.y + 0.5, RISE)
	var inner := RING_RADIUS - RING_WIDTH / 2.0
	var outer := RING_RADIUS + RING_WIDTH / 2.0
	for s in RING_SEGMENTS:
		var a0 := TAU * s / RING_SEGMENTS
		var a1 := TAU * (s + 1) / RING_SEGMENTS
		var points := [Vector3(cos(a0) * inner, 0, sin(a0) * inner), Vector3(cos(a0) * outer, 0, sin(a0) * outer), Vector3(cos(a1) * outer, 0, sin(a1) * outer), Vector3(cos(a1) * inner, 0, sin(a1) * inner)]
		for k: int in [0, 1, 2, 0, 2, 3]:
			_vertex(tool, centre + points[k], 0.0, 0.0, 1.0)


func _vertex(tool: SurfaceTool, at: Vector3, distance: float, across: float, kind: float) -> void:
	tool.set_uv(Vector2(distance, across))
	tool.set_custom(0, Color(kind, 0, 0, 0))
	tool.add_vertex(at)
