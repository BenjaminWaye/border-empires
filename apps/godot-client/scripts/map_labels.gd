class_name MapLabels
extends Control
## Labels the web draws over the map (client-town-nameplates.ts): a plate over
## every town in sight, ranked (own > any owner > neutral, then size) and
## culled so no two overlap, growing as you zoom in like Civ banners. Also
## hosts the opening-move arrows (map_labels_arrows.gd) and the names inked
## on the ground (map_labels_ground.gd).
##
## Cost: town tiles are tracked as tiles change (no scan of every tile); a
## plate's content is rebuilt only when what it says changes; each frame only
## the known towns near the camera are projected, and at most MAX_PLATES
## pooled nodes are moved.

const MAX_PLATES := 160
const PLATE_GAP := 4.0
const NEUTRAL_LINE := Color("#5a4828")
## Towns this far (tiles) past the camera's ground window are not projected.
const WINDOW_PAD := 6.0

var game: Node
var session: LiveSession
var world: WorldData
var territory: Territory
var arrows: MapLabelsArrows
var ground: Node
var state: MapLabelsPlateState
var _towns := {}
var _models := {}
var _models_dirty := true
var _models_at := 0
var _nodes := {}


## Hook: live_game.gd setup.
static func attach(live_game: Node) -> MapLabels:
	var labels := MapLabels.new()
	labels.game = live_game
	labels.session = live_game.session
	labels.world = live_game.world
	labels.territory = live_game.territory
	labels.name = "MapLabels"
	labels.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	labels.mouse_filter = Control.MOUSE_FILTER_IGNORE
	live_game.host.hud.add_child(labels)
	live_game.host.hud.move_child(labels, 0)  # under every HUD panel, as the web's plate layer
	labels.z_index = -1  # a plate's badge (z_index 1) stays under the HUD and Town panels too
	live_game.host.rig.plate_at = labels.town_at
	return labels


func _ready() -> void:
	state = MapLabelsPlateState.new(session)
	arrows = MapLabelsArrows.new()
	arrows.setup(self)
	add_child(arrows)
	if ResourceLoader.exists("res://scripts/map_labels_ground.gd"):
		ground = (load("res://scripts/map_labels_ground.gd") as GDScript).new()
		ground.call("setup", self)
		game.add_child(ground)
	for index: int in session.tiles:
		_track(index)
	session.tiles_changed.connect(func(indices: PackedInt32Array) -> void:
		for index in indices:
			_track(index)
		_models_dirty = true
		arrows.dirty = true)
	session.player_changed.connect(func() -> void: _models_dirty = true)


func _track(index: int) -> void:
	var tile := session.tile(index)
	state.track(index, tile)
	if tile.has("town") or tile.has("townType"):
		_towns[index] = true
	else:
		_towns.erase(index)
		_models.erase(index)


func camera() -> Camera3D:
	return game.host.rig.camera


## A point on the ground at a tile-space position.
func ground_at(x: float, z: float) -> Vector3:
	return Vector3(x, maxf(world.height_at(x, z), 0.0), z)


## Screen position of a ground point (its copy nearest the camera: the world
## wraps), or (-1, -1) behind the camera.
func project(at: Vector3) -> Vector2:
	at = WorldWrap.near(at)
	var cam := camera()
	return Vector2(-1, -1) if cam.is_position_behind(at) else cam.unproject_position(at)


## The ground the camera can see, in tiles, padded.
func window() -> Rect2:
	var rig: Node = game.host.rig
	var half := float(rig.distance) * 1.6 + WINDOW_PAD
	var focus: Vector3 = rig.focus
	return Rect2(focus.x - half, focus.z - half, half * 2.0, half * 2.0)


func _owner_color(owner: String) -> Color:
	return territory.colors[territory.empire_for(owner)] if owner != "" else NEUTRAL_LINE


## Whole-frame refresh of the plate models: at most a few times a second,
## and only after tiles or the player changed (growth/pause marks also
## depend on the clock, which this re-reads then).
func _refresh_models() -> void:
	var now := Time.get_ticks_msec()
	if not _models_dirty and now - _models_at < 5000:
		return
	if now - _models_at < 250:
		return
	_models_dirty = false
	_models_at = now
	var me := session.self_id
	var now_ms := session.now_ms()
	state.refresh(game)
	for index: int in _towns:
		var plate := MapLabelsPlate.model(session.tile(index), index, world.width, me, now_ms, state)
		if not plate.is_empty():
			plate["key"] = str(plate)
		_models[index] = plate


func _process(_delta: float) -> void:
	_refresh_models()
	var view := get_viewport_rect().size
	var area := window()
	var candidates: Array = []
	for index: int in _towns:
		var plate: Dictionary = _models.get(index, {})
		if plate.is_empty():
			continue
		var near := WorldWrap.near(Vector3(index % world.width, 0.0, index / world.width))
		var tx := near.x
		var ty := near.z
		if not area.has_point(Vector2(tx, ty)):
			continue
		var centre := ground_at(tx + 0.5, ty + 0.5)
		var at := project(centre)
		if at.x < 0.0:
			continue
		# The plate's bottom sits on the town tile's back (upper) edge.
		var back := minf(project(ground_at(tx + 0.5, ty)).y, project(ground_at(tx + 0.5, ty + 1.0)).y)
		var y := back - PLATE_GAP
		if at.x < 0.0 or y < 0.0 or at.x > view.x or y > view.y:
			continue
		var tile_px := absf(project(ground_at(tx + 1.5, ty + 0.5)).x - at.x)
		candidates.append([index, plate, at.x, y, clampf(0.7 + tile_px / 160.0, 1.0, 1.6), "%d,%d" % [int(tx), int(ty)]])
	var shown := {}
	var marks := _guide_marks()
	for entry: Array in place(candidates):
		var index: int = entry[0]
		shown[index] = true
		var plate: Dictionary = entry[1]
		var key := String(plate["key"])
		var held: Array = _nodes.get(index, [])
		if held.is_empty() or held[0] != key:
			if not held.is_empty():
				(held[1] as Node).queue_free()
			var node := MapLabelsPlate.build(plate, _owner_color(String(plate["owner"])), func() -> void: state.run_fix(game), _open_capture.bind(index))
			add_child(node)
			held = [key, node]
			_nodes[index] = held
		var control: Control = held[1]
		var scale_by: float = entry[4]
		control.pivot_offset = Vector2(control.size.x * 0.5, control.size.y)
		control.scale = Vector2(scale_by, scale_by)
		control.position = Vector2(entry[2], entry[3]) - control.pivot_offset
		var aside := covers_mark(entry, marks)
		control.modulate.a = 0.22 if aside else 1.0
		control.set_meta("aside", aside)
	for index: int in _nodes.keys():
		if not shown.has(index):
			(_nodes[index][1] as Node).queue_free()
			_nodes.erase(index)


## townAtPlate (client-town-nameplate-tap.ts): the plate stands on the ground behind its town, so a tap on the name
## opened that ground. While a tile is being picked for something, a tap means the ground.
func town_at(point: Vector2) -> Vector2i:
	if _picking():
		return Vector2i(-1, -1)
	for index: int in _nodes:
		if (_nodes[index][1] as Node).get_meta("aside", false):
			continue
		var body: Control = (_nodes[index][1] as Node).get_meta("body")
		if body.get_global_rect().has_point(point):
			return Vector2i(index % world.width, index / world.width)
	return Vector2i(-1, -1)


## Where the tiles the guide marks are on screen, and the label of a fight's result: {tile index: point or box}.
func _guide_marks() -> Dictionary:
	var out := {}
	for index: Variant in SocialGuideCard.live._marks if is_instance_valid(SocialGuideCard.live) else []:
		var near := WorldWrap.near(Vector3(int(index) % world.width, 0.0, int(index) / world.width))
		out[int(index)] = project(ground_at(near.x + 0.5, near.z + 0.5))
	# What happened in a fight beside a town lay behind the town's name (fast playtest run 14, pt-warlord).
	for marker: Dictionary in game.orders.battle._markers if game != null else []:
		if String(marker["label"]) != "":
			var near := WorldWrap.near(Vector3(int(marker["index"]) % world.width, 0.0, int(marker["index"]) / world.width))
			out[int(marker["index"])] = result_box(project(ground_at(near.x + 0.5, near.z + 0.5)), String(marker["label"]))
	return out


## The pill OrdersBattle draws over the tile at `at` (its _draw_pill).
static func result_box(at: Vector2, label: String) -> Rect2:
	var prize := OrdersBattle.is_prize(label)
	var font: Font = HudKit.title_font if prize else HudKit.body_font
	var points := 17 if prize else 13
	var wrap := minf(OrdersBattle.PILL_WIDTH, ceilf(font.get_string_size(label, HORIZONTAL_ALIGNMENT_LEFT, -1, points).x) + 1.0)
	var size := Vector2(wrap + 18.0, font.get_multiline_string_size(label, HORIZONTAL_ALIGNMENT_CENTER, wrap, points).y + 6.0)
	return Rect2(at - Vector2(size.x * 0.5, 18.0 + size.y), size)


## coversMark (client-town-nameplates.ts): a plate over a marked tile other than its own town's steps aside.
static func covers_mark(entry: Array, marks: Dictionary) -> bool:
	for index: int in marks:
		var box: Rect2 = marks[index] if marks[index] is Rect2 else Rect2(marks[index], Vector2.ZERO)
		if index != int(entry[0]) and (absf(box.get_center().x - float(entry[2])) - box.size.x * 0.5) * 2.0 < MapLabelsPlate.footprint(entry[1]) * float(entry[4]) \
			and box.position.y < float(entry[3]) and box.end.y > float(entry[3]) - MapLabelsPlate.PLATE_H * float(entry[4]):
			return true
	return false


func _picking() -> bool:
	var scout: Variant = game.orders.select.scout if game != null else null
	return scout != null and (scout._modes_busy() or scout.plan.active)


func _open_capture(index: int) -> void:
	state.open_capture(game, index)
	_models_dirty = true
	_models_at = 0


## placeNameplates: highest rank first (ties by tile), dropping any that
## would overlap one already placed. Entries: [index, plate, x, y, scale, key].
static func place(candidates: Array) -> Array:
	candidates.sort_custom(func(a: Array, b: Array) -> bool:
		var ra: int = a[1]["rank"]
		var rb: int = b[1]["rank"]
		return ra > rb if ra != rb else String(a[5]) < String(b[5]))
	var placed: Array = []
	for candidate: Array in candidates:
		if placed.size() >= MAX_PLATES:
			break
		var clear := true
		for other: Array in placed:
			if _overlaps(candidate, other):
				clear = false
				break
		if clear:
			placed.append(candidate)
	return placed


static func _overlaps(a: Array, b: Array) -> bool:
	var wa: float = MapLabelsPlate.footprint(a[1]) * float(a[4])
	var wb: float = MapLabelsPlate.footprint(b[1]) * float(b[4])
	var ay: float = a[3]
	var by: float = b[3]
	return absf(float(a[2]) - float(b[2])) * 2.0 < wa + wb \
		and ay - MapLabelsPlate.PLATE_H * float(a[4]) < by and by - MapLabelsPlate.PLATE_H * float(b[4]) < ay
