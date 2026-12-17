class_name OrdersScoutDrone
extends Node3D
## The scout drone in flight (client-map-3d-scout-drone-overlay.ts and -pose.ts):
## its props spool up on the AFC, it lifts out, climbs to cruise and flies its
## route banking into turns and pitching nose-down with speed, then settles
## back. Under it the vision footprint with its radar sweep and a soft shadow
## (client-map-3d-scout-drone-ground-fx.ts). The model is the web's own
## Sentinel (ScoutDroneModel); trails, rotor wash and running lights are in
## ScoutDroneFx. Nothing is made per frame.

const LAUNCH_MS := 2_400.0
const SPOOL_MS := 700.0
const LAND_MS := 1_800.0
const SPIN_DOWN_MS := 450.0
const DOCK_HEIGHT := 0.4
const MAX_BANK := 0.55
const SWEEP_PER_MS := 0.0016
const ROTOR_PER_MS := 0.06
const LAUNCH_LEAN := 0.14
const LANDING_FLARE := 0.17
const VISION_RADIUS := 3.5
const SCALE := 2.2
const CRUISE := 1.95
const FAR_FROM := 9.0
const FAR_SPAN := 16.0
const EYE_MAX_TILT := 0.24
const EYE_PAN := 0.18
const GROUND_SHADER := """
shader_type spatial;
render_mode unshaded, blend_add, cull_disabled, depth_draw_never, shadows_disabled;
uniform vec4 tint : source_color = vec4(0.31, 0.847, 1.0, 1.0);
uniform float sweep = 0.0;
uniform float strength = 1.0;
uniform float pulse = 0.5;
void fragment() {
	vec2 p = (UV - 0.5) * 2.0;
	float r = length(p);
	if (r > 1.0) discard;
	// Vision footprint: a bright rim, a faint fill and a dotted inner ring.
	float rim = smoothstep(0.86, 0.95, r) * (1.0 - smoothstep(0.97, 1.0, r));
	float fill = 0.05 * (1.0 - r);
	float inner = smoothstep(0.02, 0.0, abs(r - 0.55)) * step(0.5, fract(atan(p.y, p.x) * 6.0));
	// Radar sweep: a wedge trailing behind the turning arm.
	float a = mod(atan(p.y, p.x) - sweep, 6.2831853);
	float wedge = (1.0 - smoothstep(0.0, 1.2, 6.2831853 - a)) * step(a, 6.2831853) * (1.0 - r * 0.6);
	float arm = smoothstep(0.06, 0.0, 6.2831853 - a) * (1.0 - r * 0.4);
	float alpha = (rim * (0.75 + 0.25 * pulse) + fill + inner * 0.35) * 0.9 + (wedge * 0.35 + arm * 0.6) * 0.75;
	ALBEDO = tint.rgb * alpha * strength;
}
"""
const SHADOW_SHADER := """
shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never, shadows_disabled;
uniform float opacity = 0.5;
void fragment() {
	float r = length((UV - 0.5) * 2.0);
	ALBEDO = vec3(0.0);
	ALPHA = opacity * (1.0 - smoothstep(0.35, 1.0, r));
}
"""

var map: OrdersScoutMap
var _model := ScoutDroneModel.new()
var _fx := ScoutDroneFx.new()
var _ground := MeshInstance3D.new()
var _ground_material := ShaderMaterial.new()
var _shadow := MeshInstance3D.new()
var _shadow_material := ShaderMaterial.new()
var _ground_y := 0.0
var _yaw := 0.0
var _bank := 0.0
var _pitch := 0.0
var _sweep := 0.0
var _rotor_angle := [0.0, 0.0, 0.0, 0.0]
var _last := 0.0
var _visible := false
var _far := 0.0
## The pose for this frame (scoutDronePoseAt): x, y, dir, speed, lift,
## rotor, launch_t, land_t, returning, step.
var pose := {}


func setup(owner_map: OrdersScoutMap) -> void:
	map = owner_map
	_model.scale = Vector3.ONE * SCALE
	add_child(_model)
	add_child(_fx)
	var quad := PlaneMesh.new()
	quad.size = Vector2(VISION_RADIUS * 2.0, VISION_RADIUS * 2.0)
	_ground.mesh = quad
	var shader := Shader.new()
	shader.code = GROUND_SHADER
	_ground_material.shader = shader
	_ground_material.render_priority = 6
	_ground.material_override = _ground_material
	_ground.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_ground)
	var small := PlaneMesh.new()
	small.size = Vector2(1.0, 1.0)
	_shadow.mesh = small
	var shadow_shader := Shader.new()
	shadow_shader.code = SHADOW_SHADER
	_shadow_material.shader = shadow_shader
	_shadow_material.render_priority = 5
	_shadow.material_override = _shadow_material
	_shadow.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(_shadow)
	visible = false


static func _smooth(v: float) -> float:
	var t := clampf(v, 0.0, 1.0)
	return t * t * (3.0 - 2.0 * t)


static func _bump(t: float) -> float:
	return 0.0 if t <= 0.0 or t >= 1.0 else sin(PI * t)


## scoutDronePoseAt: false when nothing is in the air.
func pose_at(flight: Dictionary, now: float) -> bool:
	var steps: Array = flight.get("steps", [])
	if steps.is_empty() or now >= float(flight.get("landsAt", 0)):
		return false
	var launched := float(flight.get("launchedAt", now))
	var since := now - launched
	# The drawn route clock starts SPOOL_MS behind and closes the gap over the launch.
	var route_now := maxf(launched, now - SPOOL_MS * (1.0 - _smooth(since / LAUNCH_MS)))
	var index := 0
	for i in steps.size():
		if float(steps[i]["at"]) > route_now:
			break
		index = i
	var from: Dictionary = steps[index]
	var to: Dictionary = steps[mini(index + 1, steps.size() - 1)]
	var span := float(to["at"]) - float(from["at"])
	var t := clampf((route_now - float(from["at"])) / span, 0.0, 1.0) if span > 0.0 else 0.0
	var width := map.world.width
	var height := map.world.height
	var dx := float(_wrap_delta(int(from["x"]), int(to["x"]), width))
	var dy := float(_wrap_delta(int(from["y"]), int(to["y"]), height))
	var length := sqrt(dx * dx + dy * dy)
	var first: Dictionary = steps[0]
	var launch_t := clampf((since - SPOOL_MS) / (LAUNCH_MS - SPOOL_MS), 0.0, 1.0)
	var lands := float(flight["landsAt"])
	var spool := clampf(since / SPOOL_MS, 0.0, 1.0)
	pose = {
		"x": float(first["x"]) + _wrap_delta(int(first["x"]), int(from["x"]), width) + dx * t,
		"y": float(first["y"]) + _wrap_delta(int(first["y"]), int(from["y"]), height) + dy * t,
		"dir": Vector2(dx, dy) / length if length > 0.0 else Vector2.ZERO,
		"speed": 1000.0 * length / span if span > 0.0 and length > 0.0 else 0.0,
		"lift": minf(_smooth(launch_t), _smooth((lands - now) / LAND_MS)),
		"rotor": minf(spool * spool * (2.0 - spool), clampf((lands - now) / SPIN_DOWN_MS, 0.0, 1.0)),
		"launch_t": launch_t,
		"land_t": clampf(1.0 - (lands - now) / LAND_MS, 0.0, 1.0),
		"returning": index >= int(flight.get("turnIndex", 0)),
		"step": index,
	}
	return true


static func _wrap_delta(from: int, to: int, size: int) -> int:
	var delta := to - from
	if delta > size / 2:
		delta -= size
	if delta < -size / 2:
		delta += size
	return delta


## Poses the drone, its footprint and shadow for `now`, or hides them.
## `still` (reduced motion or a struggling device) holds every decorative
## motion; `os_reduced` (the OS setting only) also stops the radar sweep.
## `home` answers whether a tile index is the player's or an ally's land.
func sync(flight: Dictionary, now: float, still: bool, os_reduced: bool, home: Callable) -> bool:
	if flight.is_empty() or not pose_at(flight, now):
		if _visible:
			_visible = false
			visible = false
			_fx.reset()
		return false
	var reduced := still
	var first := not _visible
	var dt := 16.0 if first else minf(100.0, maxf(0.0, now - _last))
	_last = now
	var at := map.scene_at(float(pose["x"]), float(pose["y"]))
	_ground_y = at.y if first else _ground_y + (at.y - _ground_y) * minf(1.0, dt / 350.0)
	var lift := float(pose["lift"])
	var bob := 0.0 if reduced else 0.05 * sin(now * 0.0021) * lift
	var settle := 0.0 if reduced else 0.045 * _bump((float(pose["land_t"]) - 0.8) / 0.2)
	var altitude := _ground_y + DOCK_HEIGHT + (CRUISE - DOCK_HEIGHT) * lift + bob - settle
	var yaw_rate := 0.0
	var dir: Vector2 = pose["dir"]
	if dir != Vector2.ZERO:
		var target := atan2(dir.x, dir.y)
		if first:
			_yaw = target
		var delta := atan2(sin(target - _yaw), cos(target - _yaw)) * minf(1.0, dt / 420.0)
		_yaw += delta
		yaw_rate = delta / dt if dt > 0.0 else 0.0
	var ease := minf(1.0, dt / 250.0)
	_bank += (clampf(-yaw_rate * 260.0, -MAX_BANK, MAX_BANK) * lift - _bank) * ease
	var speed := minf(1.0, float(pose["speed"]) / 0.6)
	_pitch += ((0.07 + 0.2 * speed) * _smooth(lift * 1.4 - 0.4) - _pitch) * ease
	var lean := 0.0 if reduced else LAUNCH_LEAN * _bump((float(pose["launch_t"]) - 0.25) / 0.45) - LANDING_FLARE * _bump((float(pose["land_t"]) - 0.1) / 0.62)
	var jitter_pitch := 0.0 if reduced else (0.009 * sin(now * 0.0031) + 0.005 * sin(now * 0.0077 + 1.3)) * lift
	var jitter_roll := 0.0 if reduced else (0.009 * sin(now * 0.0027 + 0.7) + 0.005 * sin(now * 0.0069)) * lift
	_model.position = Vector3(at.x, altitude, at.z)
	_model.rotation_order = EULER_ORDER_YXZ
	_model.rotation = Vector3(_pitch + lean + jitter_pitch, _yaw, _bank + jitter_roll)
	_pose_parts(dt, now, reduced, altitude - _ground_y)
	if not os_reduced:
		_sweep = fmod(_sweep + dt * SWEEP_PER_MS, TAU)
	var pulse := 0.75 if reduced else 0.5 + 0.5 * sin(now * 0.004)
	_ground.position = Vector3(at.x, _ground_y + 0.04, at.z)
	_ground_material.set_shader_parameter("sweep", _sweep)
	_ground_material.set_shader_parameter("strength", lift)
	_ground_material.set_shader_parameter("pulse", pulse)
	# The shadow tightens and darkens as the drone comes down to the ground.
	var height := altitude - _ground_y
	var spread := 0.5 + 0.35 * height
	_shadow.position = Vector3(at.x, _ground_y + 0.046, at.z)
	_shadow.scale = Vector3(spread, 1.0, spread)
	_shadow_material.set_shader_parameter("opacity", 0.5 / (1.0 + height * 0.6))
	_effects(now, reduced, pulse, home, first, speed)
	_visible = true
	visible = true
	return true


## Rotors (blades while spooling, then blades over a faint blur disc at
## speed) and the eye's inner rings glancing down and panning.
func _pose_parts(dt: float, now: float, reduced: bool, height: float) -> void:
	var camera := get_viewport().get_camera_3d() if is_inside_tree() else null
	_far = _smooth((camera.global_position.distance_to(_model.position) - FAR_FROM) / FAR_SPAN) if camera != null else 0.0
	var disc_facing := 1.0
	if camera != null:
		var view := (camera.global_position - _model.position).normalized()
		var up := (_model.transform.basis.y).normalized()
		disc_facing = _smooth((absf(view.dot(up)) - 0.08) / 0.3)
	var rotor := float(pose["rotor"])
	var blur := 0.0 if reduced else _smooth((rotor - 0.35) / 0.5)
	(_model.mats["blades"] as StandardMaterial3D).albedo_color.a = 1.0 - 0.4 * blur
	for i in _model.rotors.size():
		if not reduced:
			_rotor_angle[i] = fmod(_rotor_angle[i] + dt * ROTOR_PER_MS * rotor * (1.0 + 0.035 * sin(i * 1.9 + now * 0.0004)), TAU)
		_model.rotors[i].rotation.y = (1 if i % 2 == 0 else -1) * _rotor_angle[i] + i
		_model.discs[i].albedo_color.a = 0.26 * blur * (1.0 + 0.9 * _far) * disc_facing
	var lift := float(pose["lift"])
	_model.eye.rotation_order = EULER_ORDER_YXZ
	_model.eye.rotation.x = minf(EYE_MAX_TILT, maxf(0.0, 0.3 * (atan2(height, 1.1) - _pitch))) * lift
	_model.eye.rotation.y = 0.0 if reduced else EYE_PAN * sin(now * 0.0008) * lift


## Lights (lit over home land, dark past the border), nav-light trails and
## the rotor wash while the drone is low.
func _effects(now: float, reduced: bool, pulse: float, home: Callable, first: bool, speed: float) -> void:
	var width := map.world.width
	var height := map.world.height
	var tile := posmod(roundi(float(pose["y"])), height) * width + posmod(roundi(float(pose["x"])), width)
	var level := _fx.update_level(tile, now, home)
	_model.apply_lights(level, pulse, not reduced, now, not bool(pose["returning"]), _far)
	var xform := _model.transform
	if first:
		_fx.reset()
		_fx.update_level(tile, now, home)
	var lift := float(pose["lift"])
	_fx.trails(now, xform * _model.nav_left_local, xform * _model.nav_right_local, lift * level * (0.15 + 0.85 * speed), not reduced and level > 0.005)
	var wash := 0.0 if reduced else float(pose["rotor"]) * (1.0 - _smooth((lift - 0.15) / 0.6))
	_fx.begin_wash(wash, now)
	if wash > 0.01:
		for local: Vector3 in _model.rotor_local:
			var point := xform * local
			_fx.wash_point(point.x, _ground_y, point.z)
	_fx.end_wash()


## Where the drone is now (scene space), for the marker under it.
func ground_point() -> Vector3:
	return Vector3(_model.position.x, _ground_y, _model.position.z)
