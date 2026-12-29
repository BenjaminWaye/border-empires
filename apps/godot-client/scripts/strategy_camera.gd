class_name StrategyCamera
extends Node3D
## Map camera for mouse and touch. Pan drags the ground under the pointer,
## zoom keeps the point under the cursor or pinch centre fixed.

signal tile_tapped(tile: Vector2i)

const MIN_DISTANCE := 5.0
const MAX_DISTANCE := 330.0
const TAP_MAX_PIXELS := 12.0
const TAP_MAX_MSEC := 350

var world: WorldData
var camera := Camera3D.new()
var focus := Vector3.ZERO
var distance := 60.0
var yaw := 0.0
var _goal_focus := Vector3.ZERO
var _goal_distance := 60.0
var _goal_yaw := 0.0
var _touches := {}
var _press_position := Vector2.ZERO
var _press_msec := 0
var _moved := 0.0
var _mouse_pan := false
var _mouse_rotate := false
## Whole worlds the camera has travelled across the seams (the world wraps on
## both axes, as on the web; see WorldWrap). The focus stays inside the world.
var lap := Vector2.ZERO
## Returns true when a screen point is covered by HUD, so map gestures skip it.
var ui_blocker := func(_point: Vector2) -> bool: return false
## The town whose name plate covers a screen point, or (-1, -1): a tap on a plate means its town (map_labels.gd).
var plate_at := func(_point: Vector2) -> Vector2i: return Vector2i(-1, -1)


func _tapped(point: Vector2) -> void:
	var town: Vector2i = plate_at.call(point)
	tile_tapped.emit(town if town.x >= 0 else tile_at(point))


func setup(world_data: WorldData, start_tile: Vector2i) -> void:
	world = world_data
	camera.fov = 38.0
	camera.near = 0.5
	camera.far = 1400.0
	add_child(camera)
	RenderingServer.global_shader_parameter_set("world_wrap", Vector4(lap.x, lap.y, world.width, world.height))
	jump_to(Vector3(start_tile.x + 0.5, 0, start_tile.y + 0.5), 42.0, 0.35)


func jump_to(target: Vector3, new_distance: float, new_yaw: float) -> void:
	target = _nearest(target)
	focus = target
	distance = new_distance
	yaw = new_yaw
	_goal_focus = target
	_goal_distance = new_distance
	_goal_yaw = new_yaw
	_apply()


func fly_to(target: Vector3, new_distance: float) -> void:
	_goal_focus = _nearest(target)
	_goal_distance = new_distance


## Tilts toward top-down as the camera pulls out, like a strategy map.
func pitch() -> float:
	var t := inverse_lerp(MIN_DISTANCE, MAX_DISTANCE, distance)
	return lerpf(deg_to_rad(38.0), deg_to_rad(74.0), pow(t, 0.6))


func _apply() -> void:
	var p := pitch()
	var offset := Vector3(sin(yaw) * cos(p), sin(p), cos(yaw) * cos(p)) * distance
	camera.position = focus + offset
	camera.look_at(focus, Vector3.UP)


func _process(delta: float) -> void:
	var keys := Vector2(Input.get_axis("ui_left", "ui_right"), Input.get_axis("ui_up", "ui_down"))
	if keys != Vector2.ZERO:
		_goal_focus += Vector3(keys.x, 0, keys.y).rotated(Vector3.UP, yaw) * distance * delta
	_goal_distance = clampf(_goal_distance, MIN_DISTANCE, MAX_DISTANCE)
	var blend := 1.0 - exp(-14.0 * delta)
	focus = focus.lerp(_goal_focus, blend)
	distance = lerpf(distance, _goal_distance, blend)
	yaw = lerp_angle(yaw, _goal_yaw, blend)
	_wrap()
	_apply()


## The world wraps: once the focus crosses a seam, the camera jumps a whole
## world back. What it sees does not change (WorldWrap draws the world past
## each seam), and the shaders' lap keeps their patterns from jumping.
func _wrap() -> void:
	var shift := Vector3(-floorf(focus.x / world.width) * world.width, 0.0, -floorf(focus.z / world.height) * world.height)
	if shift == Vector3.ZERO:
		return
	focus += shift
	_goal_focus += shift
	lap -= Vector2(shift.x, shift.z)
	RenderingServer.global_shader_parameter_set("world_wrap", Vector4(lap.x, lap.y, world.width, world.height))


## The copy of a point (on this side of a seam or past it) nearest the focus,
## so flights take the short way round.
func _nearest(target: Vector3) -> Vector3:
	var d := WorldWrap.delta(Vector2(focus.x, focus.z), Vector2(target.x, target.z), Vector2(world.width, world.height))
	return Vector3(focus.x + d.x, target.y, focus.z + d.y)


## World position on the sea-level plane under a screen point.
func ground_point(screen: Vector2) -> Vector3:
	var origin := camera.project_ray_origin(screen)
	var direction := camera.project_ray_normal(screen)
	if absf(direction.y) < 0.0001:
		return focus
	return origin + direction * (-origin.y / direction.y)


## Tile under a screen point, marching the ray against the height field.
func tile_at(screen: Vector2) -> Vector2i:
	var origin := camera.project_ray_origin(screen)
	var direction := camera.project_ray_normal(screen)
	var hit := ground_point(screen)
	if direction.y < -0.0001:
		var start := origin + direction * ((3.0 - origin.y) / direction.y)
		var end_t := (start.y + 1.0) / -direction.y
		var t := 0.0
		while t < end_t:
			var point := start + direction * t
			if point.y <= maxf(world.height_at(point.x, point.z), 0.0):
				hit = point
				break
			t += 0.05
	return Vector2i(posmod(floori(hit.x), world.width), posmod(floori(hit.z), world.height))


func _zoom(factor: float, anchor_screen: Vector2) -> void:
	var before := ground_point(anchor_screen)
	_goal_distance = clampf(_goal_distance * factor, MIN_DISTANCE, MAX_DISTANCE)
	# Shift focus so the anchor stays under the pointer once the zoom settles.
	var applied := _goal_distance / distance
	_goal_focus = before + (focus - before) * applied


func _pan(from_screen: Vector2, to_screen: Vector2) -> void:
	var shift := ground_point(from_screen) - ground_point(to_screen)
	_goal_focus += shift
	focus += shift


func _unhandled_input(event: InputEvent) -> void:
	# Touches also arrive as emulated mouse events (the HUD needs those); the
	# map handles the real touch events only.
	if event is InputEventMouse and event.device == InputEvent.DEVICE_ID_EMULATION:
		return
	if event is InputEventMouseButton:
		_mouse_button(event)
	elif event is InputEventMouseMotion:
		if _mouse_pan:
			_moved += event.relative.length()
			_pan(event.position - event.relative, event.position)
		elif _mouse_rotate:
			_goal_yaw -= event.relative.x * 0.006
	elif event is InputEventScreenTouch:
		_screen_touch(event)
	elif event is InputEventScreenDrag:
		_screen_drag(event)
	elif event is InputEventMagnifyGesture:
		_zoom(1.0 / event.factor, event.position)


func _mouse_button(event: InputEventMouseButton) -> void:
	match event.button_index:
		MOUSE_BUTTON_LEFT:
			_mouse_pan = event.pressed
			if event.pressed:
				_begin_press(event.position)
			elif _is_tap():
				_tapped(event.position)
		MOUSE_BUTTON_RIGHT, MOUSE_BUTTON_MIDDLE:
			_mouse_rotate = event.pressed
		MOUSE_BUTTON_WHEEL_UP:
			_zoom(0.88, event.position)
		MOUSE_BUTTON_WHEEL_DOWN:
			_zoom(1.0 / 0.88, event.position)


func _begin_press(at: Vector2) -> void:
	_press_position = at
	_press_msec = Time.get_ticks_msec()
	_moved = 0.0


func _is_tap() -> bool:
	return _moved <= TAP_MAX_PIXELS and Time.get_ticks_msec() - _press_msec <= TAP_MAX_MSEC


func _screen_touch(event: InputEventScreenTouch) -> void:
	if event.pressed:
		if ui_blocker.call(event.position):
			return
		_touches[event.index] = event.position
		if _touches.size() == 1:
			_begin_press(event.position)
		else:
			_moved = TAP_MAX_PIXELS + 1.0
	else:
		if _touches.size() == 1 and _touches.has(event.index) and _is_tap():
			_tapped(event.position)
		_touches.erase(event.index)


func _screen_drag(event: InputEventScreenDrag) -> void:
	if not _touches.has(event.index):
		return
	if _touches.size() == 1:
		_moved += event.relative.length()
		_pan(_touches[event.index], event.position)
		_touches[event.index] = event.position
		return
	var other_index: int = -1
	for index: int in _touches:
		if index != event.index:
			other_index = index
			break
	var other: Vector2 = _touches[other_index]
	var before: Vector2 = _touches[event.index]
	var old_span := before - other
	var new_span := event.position - other
	if old_span.length() > 1.0 and new_span.length() > 1.0:
		var centre := (event.position + other) * 0.5
		_pan((before + other) * 0.5, centre)
		_zoom(old_span.length() / new_span.length(), centre)
		_goal_yaw -= old_span.angle_to(new_span)
	_touches[event.index] = event.position
