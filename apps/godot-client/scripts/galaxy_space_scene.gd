class_name GalaxySpaceScene
extends SubViewportContainer
## The 3D galaxy behind Space View, after the web's
## client-space-view/client-space-map-3d/client-space-map-3d.ts and
## client-space-camera.ts: every listed Planet and Outpost as a small solar
## system on a sphere of radius 40, an orbit camera (drag to turn, wheel or
## pinch to zoom, 3..400), a 700 ms fly-in to a pressed system, fleets in
## flight, smoke/build/Probe markers, and the zoom-out that hands over to the
## flat map. Systems, fleets and markers are whatever the gateway last sent.

signal system_selected(season_id: String)
signal focus_changed(focused: bool)
signal zoomed_out

const P = preload("res://scripts/galaxy_space_scene_parts.gd")
const GALAXY_DISTANCE := 92.19544  # hypot(20, 90)
const FOCUS_DISTANCE := 16.0
const STRATEGIC_DISTANCE := GALAXY_DISTANCE * 1.6
const FLIGHT_MS := 700.0
const DAMPING := 0.08

var focused := ""
var clock := Callable()
var _view := SubViewport.new()
var _camera := Camera3D.new()
var _systems_root := Node3D.new()
var _fleets_root := Node3D.new()
var _systems: Array = []
var _fleets: Array = []
var _markers := {}
var _marker_objects := {}
var _markers_key := ""
var _target := Vector3.ZERO
var _offset := Vector3(0, 20, 90)
var _spin := Vector2.ZERO
var _flight := {}
var _armed := true
var _down: Variant = null
var _elapsed := 0.0
var _touches := {}


func _ready() -> void:
	stretch = true
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	_view.own_world_3d = true
	_view.msaa_3d = Viewport.MSAA_4X
	_view.handle_input_locally = false
	add_child(_view)
	var environment := Environment.new()
	environment.background_mode = Environment.BG_COLOR
	environment.background_color = Color("030712")
	environment.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	environment.ambient_light_color = Color("404060")
	environment.ambient_light_energy = 1.2
	# UnrealBloomPass(strength 0.85, radius 0.4, threshold 0.15) on the web.
	environment.glow_enabled = true
	environment.glow_intensity = 0.85
	environment.glow_bloom = 0.15
	environment.glow_hdr_threshold = 0.15
	var world := WorldEnvironment.new()
	world.environment = environment
	_view.add_child(world)
	var key := DirectionalLight3D.new()
	key.light_energy = 1.4
	_view.add_child(key)
	key.look_at_from_position(Vector3(60, 80, 40), Vector3.ZERO)
	_camera.fov = 55.0
	_camera.near = 0.1
	_camera.far = 2000.0
	_view.add_child(_camera)
	_view.add_child(P.starfield())
	_view.add_child(_systems_root)
	_view.add_child(_fleets_root)
	_place_camera()


func _place_camera() -> void:
	_camera.position = _target + _offset
	if _offset.length_squared() > 0.000001:
		_camera.look_at(_target, Vector3.UP)


func set_planets(models: Array) -> void:
	_clear_markers()
	for entry: Dictionary in _systems:
		(entry["group"] as Node).queue_free()
	_systems = []
	for model: Dictionary in models:
		var entry := P.solar_system(model)
		_systems_root.add_child(entry["group"])
		_systems.append(entry)
	_apply_markers()


func set_threats(threatened: Dictionary) -> void:
	for entry: Dictionary in _systems:
		P.set_threat(entry, threatened.has(entry["seasonId"]))


## {seasonId: {smoking, building, watched, bodies}}
func set_markers(next: Dictionary) -> void:
	var key := JSON.stringify(next)
	if key == _markers_key:
		return
	_markers_key = key
	_markers = next
	_clear_markers()
	_apply_markers()


func _clear_markers() -> void:
	for objects: Dictionary in _marker_objects.values():
		P.free_markers(objects)
	_marker_objects.clear()


func _apply_markers() -> void:
	for entry: Dictionary in _systems:
		if _markers.has(entry["seasonId"]):
			_marker_objects[entry["seasonId"]] = P.markers(entry, _markers[entry["seasonId"]])


## Keeps the meshes of orders already in flight; adds and drops the rest.
func set_fleet_orders(orders: Array) -> void:
	var wanted := {}
	for order: Dictionary in orders:
		wanted[String(order.get("id", ""))] = order
	var kept := {}
	for entry: Dictionary in _fleets:
		if wanted.has(entry["id"]):
			kept[entry["id"]] = entry
		else:
			(entry["group"] as Node).queue_free()
	_fleets = []
	for id: String in wanted:
		if not kept.has(id):
			kept[id] = P.fleet(wanted[id])
			_fleets_root.add_child(kept[id]["group"])
		_fleets.append(kept[id])


func _fly_to(point: Vector3, distance: float) -> void:
	var direction := _offset
	if direction.length_squared() < 0.000001:
		direction = Vector3(0, 0.3, 1)
	_spin = Vector2.ZERO
	_flight = {"from_target": _target, "to_target": point, "from_offset": _offset, "to_offset": direction.normalized() * distance, "at": Time.get_ticks_msec()}


func reset_view() -> void:
	_fly_to(Vector3.ZERO, GALAXY_DISTANCE)
	focused = ""
	focus_changed.emit(false)


func focus_system(season_id: String) -> void:
	for entry: Dictionary in _systems:
		if entry["seasonId"] == season_id:
			_fly_to((entry["group"] as Node3D).position, FOCUS_DISTANCE)
			focused = season_id
			focus_changed.emit(true)
			return


func _process(delta: float) -> void:
	if not is_visible_in_tree():
		return
	_elapsed += delta
	for entry: Dictionary in _systems:
		P.animate_system(entry, _elapsed, delta)
		if _marker_objects.has(entry["seasonId"]):
			P.animate_markers(_marker_objects[entry["seasonId"]], float(entry["radius"]), _elapsed)
	var now_ms: float = clock.call() if clock.is_valid() else Time.get_unix_time_from_system() * 1000.0
	for entry: Dictionary in _fleets:
		P.animate_fleet(entry, now_ms)
	if not _flight.is_empty():
		var t := minf(1.0, float(Time.get_ticks_msec() - int(_flight["at"])) / FLIGHT_MS)
		var eased := 4.0 * t * t * t if t < 0.5 else 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0
		_target = (_flight["from_target"] as Vector3).lerp(_flight["to_target"], eased)
		# The web lerps camera position and target; their difference is this offset.
		_offset = (_flight["from_offset"] as Vector3).lerp(_flight["to_offset"], eased)
		if t >= 1.0:
			_flight = {}
	elif _spin.length_squared() > 0.0000001:
		_turn(_spin)
		_spin *= 1.0 - DAMPING
	_place_camera()
	var distance := _offset.length()
	if distance > STRATEGIC_DISTANCE:
		if _armed:
			_armed = false
			zoomed_out.emit()
	elif distance < STRATEGIC_DISTANCE * 0.9:
		_armed = true


## Orbits by `by` radians (x around the up axis, y over the pole), as OrbitControls.
func _turn(by: Vector2) -> void:
	var radius := _offset.length()
	var polar := clampf(acos(clampf(_offset.y / radius, -1.0, 1.0)) - by.y, 0.001, PI - 0.001)
	var azimuth := atan2(_offset.x, _offset.z) - by.x
	_offset = Vector3(sin(polar) * sin(azimuth), cos(polar), sin(polar) * cos(azimuth)) * radius


func _zoom(factor: float) -> void:
	if _flight.is_empty():
		_offset = _offset.normalized() * clampf(_offset.length() * factor, 3.0, 400.0)


## The system whose planet (with its glow shell) the pointer is over, nearest first.
func _pick(at: Vector2) -> String:
	var scale_to_view := Vector2(_view.size) / size
	var origin := _camera.project_ray_origin(at * scale_to_view)
	var direction := _camera.project_ray_normal(at * scale_to_view)
	var best := ""
	var best_along := INF
	for entry: Dictionary in _systems:
		var centre := (entry["planet"] as Node3D).global_position
		var along := (centre - origin).dot(direction)
		if along <= 0.0 or along >= best_along:
			continue
		if (origin + direction * along).distance_to(centre) <= float(entry["radius"]) * 1.35:
			best = String(entry["seasonId"])
			best_along = along
	return best


func _press(at: Vector2) -> void:
	var season_id := _pick(at)
	if season_id == "":
		if focused != "":
			reset_view()
		return
	system_selected.emit(season_id)
	# A second press on the focused system "enters" it on the web; nothing is
	# wired to that there (onEnterSeason is never passed), so nothing happens.
	if season_id != focused:
		focus_system(season_id)


func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		if event.button_index == MOUSE_BUTTON_WHEEL_UP and event.pressed:
			_zoom(0.95)
		elif event.button_index == MOUSE_BUTTON_WHEEL_DOWN and event.pressed:
			_zoom(1.0 / 0.95)
		elif event.button_index == MOUSE_BUTTON_LEFT:
			if event.pressed:
				_down = event.position
				_spin = Vector2.ZERO
			else:
				var down: Variant = _down
				_down = null
				if down != null and (event.position - down).length() <= 6.0:
					_press(event.position)
	elif event is InputEventMouseMotion and _down != null and _flight.is_empty() and _touches.size() < 2:
		_spin = event.relative * TAU / maxf(1.0, size.y)
		_turn(_spin)
	elif event is InputEventMagnifyGesture:
		_zoom(1.0 / maxf(0.01, event.factor))
	elif event is InputEventScreenTouch:
		if event.pressed:
			_touches[event.index] = event.position
		else:
			_touches.erase(event.index)
	elif event is InputEventScreenDrag and _touches.has(event.index):
		var before: Vector2 = _touches[event.index]
		_touches[event.index] = event.position
		if _touches.size() == 2:
			var other: Vector2 = _touches[_touches.keys().filter(func(k: int) -> bool: return k != event.index)[0]]
			var was := before.distance_to(other)
			if was > 0.0:
				_zoom(was / maxf(1.0, event.position.distance_to(other)))
