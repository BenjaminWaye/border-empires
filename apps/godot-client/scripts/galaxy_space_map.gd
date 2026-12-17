class_name GalaxySpaceMap
extends Control
## The flat galaxy map behind Space View, after the web's
## client-strategic-map-renderer.ts and client-strategic-map-layout.ts: the
## Court at the centre, every Planet and Outpost the gateway lists
## (GET /hq/galaxy) at its strategicPosition, starlanes, territory patches,
## orbiting Probes and raids in flight. Models are classified as the web's
## toSpacePlanetViewModels does (client-space-view-state.ts).

signal system_picked(season_id: String)
signal court_picked

## state -> [patch fill, patch halo, glow, dot]
const PAINT := {
	"owned": [Color(0.839, 0.588, 0.267, 0.32), Color(0.839, 0.588, 0.267, 0.10), Color(1, 0.839, 0.561, 0.55), Color("ffd68f")],
	"contested": [Color(0.784, 0.235, 0.196, 0.30), Color(0.784, 0.235, 0.196, 0.10), Color(1, 0.431, 0.353, 0.55), Color("ff6b58")],
	"other": [Color(0.275, 0.667, 0.627, 0.26), Color(0.275, 0.667, 0.627, 0.09), Color(0.431, 0.824, 0.784, 0.45), Color("6fd2c6")],
	"frontier": [Color.TRANSPARENT, Color.TRANSPARENT, Color.TRANSPARENT, Color("7f8a99")],
	"unknown": [Color.TRANSPARENT, Color.TRANSPARENT, Color.TRANSPARENT, Color("3d4654")],
}
const DOT := {"owned": 6.0, "unknown": 2.5, "frontier": 3.0}
const CORE := 0.16

## [{seasonId, tier, label, state, ownerKey, underThreat, holderName}], sorted by seasonId.
var models: Array = []
var orbiting := {}
var raids: Array = []
var clock := Callable()
## {seasonId: {smoking, building, ...}} (systemMarkersFromStatus).
var markers := {}
var zoom := 1.0
var pan := Vector2.ZERO
var _pointers := {}
var _dragged := 0.0
var _points: Array[Vector2] = []
var _lanes: Array = []
var _patches: Array = []


func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	resized.connect(queue_redraw)


func _process(_delta: float) -> void:
	if is_visible_in_tree():
		queue_redraw()


static func hash_seed(text: String) -> int:
	var value := 0x811c9dc5
	for i in text.length():
		value = ((value ^ text.unicode_at(i)) * 0x01000193) & 0xffffffff
	return value


static func _unit(text: String) -> float:
	var x := hash_seed(text)
	x ^= x >> 16
	x = (x * 0x85ebca6b) & 0xffffffff
	x ^= x >> 13
	x = (x * 0xc2b2ae35) & 0xffffffff
	x ^= x >> 16
	return float(x) / float(0xffffffff)


static func position_of(season_id: String) -> Vector2:
	var angle := _unit("sm:angle:%s" % season_id) * TAU
	var radius := CORE + (1.0 - CORE) * 0.97 * sqrt(_unit("sm:radius:%s" % season_id))
	return Vector2(cos(angle), sin(angle)) * radius


## Classifies the public listing. `charted` is null until the account's
## exploration has loaded (everything then reads as charted, as on the web).
static func models_from(listing: Dictionary, mine: Dictionary, charted: Variant, threatened: Dictionary) -> Array:
	var out: Array = []
	for kind: String in ["planets", "outposts"]:
		var listed: Variant = listing.get(kind)
		for planet: Variant in (listed if listed is Array else []):
			if not planet is Dictionary:
				continue
			var id := String(planet.get("seasonId", ""))
			var house := String(planet.get("aiHouse", "")) if planet.get("aiHouse") != null else ""
			var holder := String(planet.get("holderName", "")) if planet.get("holderName") != null else ""
			var state := "other"
			if mine.has(id):
				state = "owned"
			elif charted is Dictionary and not charted.has(id):
				state = "unknown"
			elif String(planet.get("tier", "")) == "PLANET" and planet.get("claimed") == false and house == "":
				state = "frontier"
			var owner := ""
			if state == "owned":
				owner = "me"
			elif state != "unknown" and house != "":
				owner = "house:%s" % house
			elif state != "unknown" and holder != "":
				owner = "duke:%s" % holder
			out.append({"seasonId": id, "tier": String(planet.get("tier", "PLANET")), "label": "Unknown System" if state == "unknown" else GalaxyFormat.planet_label(planet), "state": state, "ownerKey": owner, "underThreat": threatened.has(id), "holderName": holder, "name": GalaxyFormat.planet_label(planet)})
	out.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return String(a["seasonId"]) < String(b["seasonId"]))
	return out


func set_models(next: Array) -> void:
	models = next
	_points.clear()
	for model: Dictionary in models:
		_points.append(position_of(String(model["seasonId"])))
	_lanes = _starlanes()
	_patches = _territories()
	queue_redraw()


func _add_lane(lanes: Dictionary, a: int, b: int) -> void:
	if a != b:
		lanes["%d:%d" % [mini(a, b), maxi(a, b)]] = [mini(a, b), maxi(a, b)]


## A spanning tree plus each system's two nearest neighbours (buildStarlanes).
func _starlanes() -> Array:
	var lanes := {}
	var count := _points.size()
	if count > 1:
		var in_tree: Array[bool] = []
		var best: Array[float] = []
		var from: Array[int] = []
		for i in count:
			in_tree.append(false)
			best.append(INF)
			from.append(-1)
		best[0] = 0.0
		for step in count:
			var pick := -1
			for i in count:
				if not in_tree[i] and (pick == -1 or best[i] < best[pick]):
					pick = i
			in_tree[pick] = true
			if from[pick] >= 0:
				_add_lane(lanes, from[pick], pick)
			for i in count:
				var d := _points[pick].distance_to(_points[i])
				if not in_tree[i] and d < best[i]:
					best[i] = d
					from[i] = pick
	for i in count:
		var near: Array = []
		for j in count:
			if j != i:
				near.append([_points[i].distance_to(_points[j]), j])
		near.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0] or (a[0] == b[0] and a[1] < b[1]))
		for k in mini(2, near.size()):
			_add_lane(lanes, i, int(near[k][1]))
	return lanes.values()


func _root(parent: Array[int], i: int) -> int:
	while parent[i] != i:
		i = parent[i]
	return i


## Systems of one owner joined by lanes (computeTerritoryPatches): [[state, [indices]]].
func _territories() -> Array:
	var parent: Array[int] = []
	for i in models.size():
		parent.append(i)
	for lane: Array in _lanes:
		var key := String(models[lane[0]]["ownerKey"])
		if key != "" and key == String(models[lane[1]]["ownerKey"]):
			parent[_root(parent, lane[0])] = _root(parent, lane[1])
	var groups := {}
	for i in models.size():
		if String(models[i]["ownerKey"]) == "":
			continue
		var root := _root(parent, i)
		if not groups.has(root):
			groups[root] = [String(models[i]["state"]), []]
		groups[root][1].append(i)
	return groups.values()


func _fit() -> float:
	return maxf(1.0, minf(size.x, size.y) * 0.5 - 28.0)


func _screen(point: Vector2) -> Vector2:
	return size * 0.5 + pan + point * _fit() * zoom


## show(): the whole galaxy again (DEFAULT_MAP_VIEW).
func reset_view() -> void:
	zoom = 1.0
	pan = Vector2.ZERO


## The Court button zooms the map onto the core.
func focus_core() -> void:
	zoom = 2.2
	pan = Vector2.ZERO


func _clamp_view() -> void:
	zoom = clampf(zoom, 1.0, 6.0)
	var reach := _fit() * zoom
	pan = pan.clamp(Vector2(-reach, -reach), Vector2(reach, reach))


func _zoom_about(factor: float, at: Vector2) -> void:
	var next := clampf(zoom * factor, 1.0, 6.0)
	var ratio := next / zoom
	var from_centre := at - size * 0.5
	zoom = next
	pan = from_centre - (from_centre - pan) * ratio
	_clamp_view()


func _draw_markers(now_ms: float) -> void:
	var t := fmod(now_ms / 1000.0, 3600.0)
	for i in models.size():
		var mark: Variant = markers.get(models[i]["seasonId"])
		if not mark is Dictionary:
			continue
		var at := _screen(_points[i])
		if bool(mark.get("smoking", false)):
			for puff in 5:
				var phase := float(puff) / 5.0
				var k := fmod(t * 0.3 + phase, 1.0)
				draw_circle(at + Vector2(sin(phase * 6.283 + t * 0.6) * 4.0 * k, -6.0 - k * 22.0), 2.5 + k * 5.0, Color(0.471, 0.439, 0.408, 0.55 * (1.0 - k)))
			draw_circle(at + Vector2(0, -4), 2.5, Color(1, 0.416, 0.239, 0.5 + 0.3 * sin(t * 7.0)))
		if bool(mark.get("building", false)):
			draw_arc(at, 11.0, t * 1.2, t * 1.2 + PI * 1.2, 24, Color(0.851, 0.698, 0.361, 0.9), 2.0, true)


func _index_of(season_id: String) -> int:
	for i in models.size():
		if models[i]["seasonId"] == season_id:
			return i
	return -1


func _patch_pass(patch: Array, fill: Color, lane_width: float, node_radius: float) -> void:
	var members: Array = patch[1]
	for lane: Array in _lanes:
		if lane[0] in members and lane[1] in members:
			draw_line(_screen(_points[lane[0]]), _screen(_points[lane[1]]), fill, lane_width, true)
	for index: int in members:
		draw_circle(_screen(_points[index]), node_radius, fill)


func _draw() -> void:
	var now_ms: float = clock.call() if clock.is_valid() else Time.get_unix_time_from_system() * 1000.0
	draw_rect(Rect2(Vector2.ZERO, size), GalaxyKit.BG)
	for lane: Array in _lanes:
		draw_line(_screen(_points[lane[0]]), _screen(_points[lane[1]]), Color(0.627, 0.549, 0.431, 0.22), 1.0, true)
	for patch: Array in _patches:
		var paint: Array = PAINT[String(patch[0])]
		_patch_pass(patch, paint[1], 26.0 * 1.9, 15.0 * 1.9)
		_patch_pass(patch, paint[0], 26.0, 15.0)
	var centre := size * 0.5
	var pulse := 0.5 + 0.5 * sin(fmod(now_ms, 900.0 * TAU) / 900.0)
	for ring in 12:
		draw_circle(centre, 46.0 - ring * 3.6, Color(1, 0.839, 0.561, (0.35 + 0.15 * pulse) / 12.0))
	draw_circle(centre, 7.0, GalaxyKit.GOLD)
	draw_arc(centre, 13.0, 0.0, TAU, 40, Color(1, 0.839, 0.561, 0.5), 1.5, true)
	var font := GalaxyKit.font(true)
	var court_width := font.get_string_size("THE COURT", HORIZONTAL_ALIGNMENT_LEFT, -1, 11).x
	draw_string(font, centre + Vector2(-court_width * 0.5, 30), "THE COURT", HORIZONTAL_ALIGNMENT_LEFT, -1, 11, Color("e8cf9f"))
	for i in models.size():
		var state := String(models[i]["state"])
		var at := _screen(_points[i])
		var radius := float(DOT.get(state, 4.5))
		if state == "owned" or state == "contested":
			draw_circle(at, radius + 5.0, PAINT[state][2])
		draw_circle(at, radius, PAINT[state][3])
		if bool(models[i]["underThreat"]):
			draw_arc(at, 10.0 + 3.0 * (0.5 + 0.5 * sin(fmod(now_ms, 250.0 * TAU) / 250.0)), 0.0, TAU, 32, Color(1, 0.353, 0.275, 0.85), 2.0, true)
		if orbiting.has(models[i]["seasonId"]):
			draw_set_transform(at, -0.5, Vector2(1.0, 0.5))
			draw_arc(Vector2.ZERO, 14.0, 0.0, TAU, 32, Color(0.588, 0.784, 1, 0.9), 1.5, true)
			draw_set_transform(Vector2.ZERO)
			draw_circle(at + Vector2(11, -5), 2.5, Color(0.588, 0.784, 1, 0.95))
	for raid: Dictionary in raids:
		var from := _index_of(String(raid.get("fromSeasonId", "")))
		var to := _index_of(String(raid.get("seasonId", "")))
		if from < 0 or to < 0:
			continue
		var a := _screen(_points[from])
		var b := _screen(_points[to])
		draw_dashed_line(a, b, Color(1, 0.353, 0.275, 0.7), 1.5, 6.0)
		var span := float(raid["arrivesAt"]) - float(raid["launchedAt"])
		draw_circle(a.lerp(b, 1.0 if span <= 0.0 else clampf((now_ms - float(raid["launchedAt"])) / span, 0.0, 1.0)), 4.0, GalaxyKit.RED)
	_draw_markers(now_ms)
	for i in models.size():
		var state := String(models[i]["state"])
		if state != "owned" and state != "contested" and not bool(models[i]["underThreat"]):
			continue
		var at := _screen(_points[i])
		var text := String(models[i]["label"])
		var width := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, 12).x
		draw_rect(Rect2(at + Vector2(10, -18), Vector2(width + 8.0, 16)), Color(0.02, 0.012, 0.008, 0.7))
		draw_string(font, at + Vector2(14, -6), text, HORIZONTAL_ALIGNMENT_LEFT, -1, 12, GalaxyKit.TEXT)


func _pick(at: Vector2) -> void:
	var best := -1
	var best_distance := 16.0
	for i in models.size():
		var distance := _screen(_points[i]).distance_to(at)
		if distance <= best_distance:
			best_distance = distance
			best = i
	if best >= 0:
		system_picked.emit(String(models[best]["seasonId"]))
	elif _screen(Vector2.ZERO).distance_to(at) <= 22.0:
		court_picked.emit()


## Wheel and pinch zoom about the pointer, drag pans, a still press picks
## (client-strategic-map-controller.ts, DRAG_THRESHOLD_PX = 6).
func _gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		if event.pressed and event.button_index == MOUSE_BUTTON_WHEEL_UP:
			_zoom_about(1.15, event.position)
		elif event.pressed and event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
			_zoom_about(1.0 / 1.15, event.position)
		elif event.button_index == MOUSE_BUTTON_LEFT:
			if event.pressed:
				_pointers["mouse"] = event.position
				_dragged = 0.0
			elif _pointers.has("mouse"):
				var start: Vector2 = _pointers["mouse"]
				_pointers.erase("mouse")
				if _dragged <= 6.0:
					_pick(start)
	elif event is InputEventMouseMotion and _pointers.has("mouse"):
		_dragged += event.relative.length()
		if _dragged > 6.0:
			pan += event.relative
			_clamp_view()
	elif event is InputEventMagnifyGesture:
		_zoom_about(event.factor, event.position)
