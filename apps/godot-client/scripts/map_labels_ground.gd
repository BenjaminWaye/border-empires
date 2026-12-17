class_name MapLabelsGround
extends Node3D
## Names painted on the ground like a cartographer's ink (client-map-name-labels.ts,
## client-map-3d-name-decal.ts): realm names across held land when zoomed far
## out, island names when zoomed in, crossfading in four steps between 14 and
## 18 px per tile. Dark lettering with a parchment halo, drawn into a canvas
## laid on a mesh that follows the ground under the inked tiles only; it
## depth-tests, so towns and units stand in front of it.
##
## Cost: placement walks tiles, so it runs at most every 1.5 s while tiles
## change, and only for the kind that shows at this zoom; the canvas is
## redrawn (one SubViewport render) only when the names, the fade step or
## the canvas area change; each frame only reads the zoom.

const FULL_PLAYERS_AT := 14.0
const FULL_ISLANDS_AT := 18.0
const FADE_STEPS := 4.0
const PLACEMENT_MIN_INTERVAL_MS := 1500
const CANVAS_MARGIN_TILES := 12.0
const MAX_CANVAS_PX := 2048
const MAX_PX_PER_TILE := 40
const MIN_GLYPH_TILES := 0.3
const MAX_GLYPH_TILES := {"player": 7.0, "island": 3.5}
const HALO := Color(246 / 255.0, 236 / 255.0, 210 / 255.0, 0.6)
const HALO_EM := 0.08
const LIFT := 0.04
const ISLAND_INK := {"held": [Color8(46, 26, 8), 0.85], "contested": [Color8(92, 30, 18), 0.8], "fading": [Color8(46, 34, 20), 0.35], "": [Color8(30, 22, 14), 0.6]}
const PLAYER_INK := Color8(26, 18, 10)

var labels: MapLabels
var session: LiveSession
var world: WorldData
var islands: Array = []
var _decorative: FontFile = load("res://fonts/cinzel-decorative-latin-700-normal.woff2")
var _plain: FontFile = load("res://fonts/cinzel-latin-600-normal.woff2")
var _players: Array = []
var _island_paths: Array = []
var _version := 0
var _placed_at := -100000
var _tiles_dirty := true
var _islands_dirty := true
var _drawn_key := ""
var _area := Rect2()
var _ppt := 4
var _viewport := SubViewport.new()
var _canvas := Control.new()
var _mesh := MeshInstance3D.new()
var _paths: Array = []


func setup(owner_labels: MapLabels) -> void:
	labels = owner_labels
	session = owner_labels.session
	world = owner_labels.world
	name = "MapLabelsGround"
	var known: Variant = session.init.get("islandNames", session.init.get("islands", []))
	islands = known if known is Array else []
	session.raw.connect(func(type: String, body: Dictionary) -> void:
		if type == "ISLAND_NAMES" and body.get("islands") is Array:
			islands = body["islands"]
			_islands_dirty = true)
	session.tiles_changed.connect(func(_indices: PackedInt32Array) -> void: _tiles_dirty = true)
	_viewport.transparent_bg = true
	_viewport.disable_3d = true
	_viewport.render_target_update_mode = SubViewport.UPDATE_DISABLED
	_viewport.add_child(_canvas)
	_canvas.draw.connect(_draw_names)
	add_child(_viewport)
	var material := StandardMaterial3D.new()
	material.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	material.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	material.depth_draw_mode = BaseMaterial3D.DEPTH_DRAW_DISABLED
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	material.albedo_texture = _viewport.get_texture()
	material.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR
	material.render_priority = 1
	_mesh.material_override = material
	_mesh.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_mesh.visible = false
	add_child(_mesh)


## nameLabelAlphasForZoom, stepped: zoom is the on-screen px of a tile at the camera's focus.
static func alphas(zoom: float) -> Vector2:
	var band := FULL_ISLANDS_AT - FULL_PLAYERS_AT
	var players := clampf((FULL_ISLANDS_AT - zoom) / band, 0.0, 1.0)
	var isles := clampf((zoom - FULL_PLAYERS_AT) / band, 0.0, 1.0)
	return Vector2(round(players * FADE_STEPS) / FADE_STEPS, round(isles * FADE_STEPS) / FADE_STEPS)


func _zoom() -> float:
	var focus: Vector3 = labels.game.host.rig.focus
	var a := labels.project(labels.ground_at(focus.x, focus.z))
	var b := labels.project(labels.ground_at(focus.x + 1.0, focus.z))
	var c := labels.project(labels.ground_at(focus.x, focus.z + 1.0))
	return maxf(a.distance_to(b), a.distance_to(c)) if a.x >= 0.0 else 0.0


func _process(_delta: float) -> void:
	var fade := alphas(_zoom())
	if fade.x <= 0.0 and fade.y <= 0.0:
		_mesh.visible = false
		return
	var now := Time.get_ticks_msec()
	if (_islands_dirty or _tiles_dirty) and now - _placed_at >= PLACEMENT_MIN_INTERVAL_MS:
		_place(fade, now)
	var rig: Node = labels.game.host.rig
	var focus: Vector3 = rig.focus
	var need := float(rig.distance) * 1.3 + 2.0
	var covers := _area.has_area() and absf(focus.x - _area.get_center().x) + need <= _area.size.x * 0.5 and absf(focus.z - _area.get_center().y) + need <= _area.size.y * 0.5 and _area.size.x <= 2.0 * (need + CANVAS_MARGIN_TILES) + 2.0
	if not covers:
		var half := minf(need + CANVAS_MARGIN_TILES, world.width / 2.0)
		_area = Rect2(round(focus.x) - half, round(focus.z) - half, half * 2.0, half * 2.0)
		_ppt = clampi(int(MAX_CANVAS_PX / _area.size.x), 2, MAX_PX_PER_TILE)
	var key := "%s|%d|%s|%d" % [fade, _version, _area, _flip_key()]
	if key != _drawn_key:
		_drawn_key = key
		_redraw(fade)


## Placement for the kinds that show now (islands first, players on top).
func _place(fade: Vector2, now: int) -> void:
	_placed_at = now
	if fade.x > 0.0:
		_tiles_dirty = false
		_players = _player_paths()
	if fade.y > 0.0:
		_islands_dirty = false
		_island_paths = _island_paths_now()
	_version += 1


## One tile in from unexplored ground (the storm spills over the outer ring).
func _explored(x: int, y: int) -> bool:
	for step: Vector2i in [Vector2i.ZERO, Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]:
		var t := WorldWrap.tile(Vector2i(x, y) + step, Vector2i(world.width, world.height))
		if not session.explored.has(world.index_of(t.x, t.y)):
			return false
	return true


func _tile_at(x: int, y: int) -> Dictionary:
	var t := WorldWrap.tile(Vector2i(x, y), Vector2i(world.width, world.height))
	return session.tile(world.index_of(t.x, t.y))


func _player_paths() -> Array:
	var owners := {}
	for index: int in session.tiles:
		var tile: Dictionary = session.tiles[index]
		var owner := String(tile.get("ownerId", ""))
		if owner != "" and not owner.begins_with("barbarian") and MapLabelsNames.is_territory_land(tile):
			owners[index] = owner
	var out: Array = []
	for label: Dictionary in MapLabelsNames.territories(owners, world.width, world.height):
		var owner := String(label["owner"])
		var text := session.name_of(owner)
		if text == "" or text == owner and owner != session.self_id:
			continue
		var inside := func(x: int, y: int) -> bool:
			if not _explored(x, y):
				return false
			var tile := _tile_at(x, y)
			return String(tile.get("ownerId", "")) == owner and MapLabelsNames.is_territory_land(tile)
		var preferred := {"text": text, "points": label["points"], "height": label["height"], "span": label["span"]}
		var path := MapLabelsNames.fit(preferred, inside)
		if path.is_empty():
			path = MapLabelsNames.fit_through_core(preferred, label["core"], inside, world.width, world.height)
		if not path.is_empty():
			path["kind"] = "player"
			out.append(path)
	return out


func _island_paths_now() -> Array:
	var out: Array = []
	for label: Variant in islands:
		if not (label is Dictionary):
			continue
		var namer := String(label.get("namerId", ""))
		var inside := func(x: int, y: int) -> bool:
			if not _explored(x, y):
				return false
			var tile := _tile_at(x, y)
			var owner := String(tile.get("ownerId", ""))
			if String(tile.get("terrain", "")) != "LAND" or String(tile.get("ownershipState", "")) != "SETTLED" or owner == "":
				return false
			return owner == namer if namer != "" else not owner.begins_with("barbarian")
		var line := MapLabelsNames.island_line(label)
		var region := MapLabelsNames.region(MapLabelsNames.island_seeds(line), inside)
		if region.is_empty():
			continue
		var path := MapLabelsNames.fit({"text": line["text"], "points": region["points"], "height": minf(float(region["height"]), float(line["height"])), "span": region["span"]}, inside)
		if not path.is_empty():
			path["kind"] = "island"
			path["status"] = String(label.get("status", ""))
			out.append(path)
	return out


## Which names read reversed on screen right now (they flip as the camera turns).
func _flip_key() -> int:
	var bits := 0
	var i := 0
	for path: Dictionary in _island_paths + _players:
		if _reads_backwards(path):
			bits |= 1 << (i % 30)
		i += 1
	return bits


func _reads_backwards(path: Dictionary) -> bool:
	var points: Array = path["points"]
	var a: Vector2 = points[0]
	var b: Vector2 = points[points.size() - 1]
	return labels.project(labels.ground_at(b.x + 0.5, b.y + 0.5)).x < labels.project(labels.ground_at(a.x + 0.5, a.y + 0.5)).x


func _redraw(fade: Vector2) -> void:
	_paths.clear()
	if fade.y > 0.0:
		for path: Dictionary in _near_paths(_island_paths):
			var ink: Array = ISLAND_INK.get(String(path.get("status", "")), ISLAND_INK[""])
			_paths.append([path, _plain, ink[0], fade.y * float(ink[1]), 0.9])
	if fade.x > 0.0:
		for path: Dictionary in _near_paths(_players):
			_paths.append([path, _decorative, PLAYER_INK, fade.x, 2.2])
	var size := Vector2i(_area.size * _ppt)
	if _viewport.size != size:
		_viewport.size = size
	_canvas.size = Vector2(size)
	_canvas.queue_redraw()
	_viewport.render_target_update_mode = SubViewport.UPDATE_ONCE
	_build_mesh()


## Each name moved to its copy nearest the camera (the world wraps), so names
## past a seam are inked there.
func _near_paths(paths: Array) -> Array:
	var out: Array = []
	for path: Dictionary in paths:
		var points: Array = path["points"]
		if points.is_empty():
			continue
		var first: Vector2 = points[0]
		var near := WorldWrap.near(Vector3(first.x, 0.0, first.y))
		var shift := Vector2(near.x - first.x, near.z - first.y)
		if shift == Vector2.ZERO:
			out.append(path)
			continue
		var moved := path.duplicate()
		moved["points"] = points.map(func(p: Vector2) -> Vector2: return p + shift)
		out.append(moved)
	return out


func _to_canvas(p: Vector2) -> Vector2:
	return (p + Vector2(0.5, 0.5) - _area.position) * _ppt


## drawNameAlongPath, in canvas pixels (a tile is _ppt px).
func _draw_names() -> void:
	for entry: Array in _paths:
		var path: Dictionary = entry[0]
		var points: Array = path["points"]
		if path.get("text", "") == "" or points.size() < 2:
			continue
		var line: Array = []
		for p: Vector2 in points:
			line.append(_to_canvas(p))
		if _reads_backwards(path):
			line.reverse()
		MapLabelsGroundInk.draw_path(_canvas, line, path, entry[1], entry[2], entry[3], entry[4], float(_ppt), MIN_GLYPH_TILES * _ppt, float(MAX_GLYPH_TILES[path["kind"]]) * _ppt, HALO, HALO_EM)


## Ground mesh under the inked tiles only, following the terrain (corners
## and centre of each tile), with the canvas laid on it.
func _build_mesh() -> void:
	var tiles := {}
	for entry: Array in _paths:
		var path: Dictionary = entry[0]
		var reach := ceili(float(path["height"]) * 0.5 + 1.0)
		var low := Vector2(INF, INF)
		var high := Vector2(-INF, -INF)
		for p: Vector2 in path["points"]:
			low = low.min(p)
			high = high.max(p)
		var span_pad := ceili(maxf(0.0, float(path["span"]) - low.distance_to(high)) * 0.5)
		for y in range(int(floor(low.y)) - reach - span_pad, int(ceil(high.y)) + reach + span_pad + 1):
			for x in range(int(floor(low.x)) - reach - span_pad, int(ceil(high.x)) + reach + span_pad + 1):
				if _area.has_point(Vector2(x + 0.5, y + 0.5)):
					tiles[Vector2i(x, y)] = true
	if tiles.is_empty():
		_mesh.visible = false
		return
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for t: Vector2i in tiles:
		var c := [Vector2(t.x, t.y), Vector2(t.x + 1, t.y), Vector2(t.x + 1, t.y + 1), Vector2(t.x, t.y + 1)]
		var mid := Vector2(t.x + 0.5, t.y + 0.5)
		for i in 4:
			for p: Vector2 in [mid, c[i], c[(i + 1) % 4]]:
				st.set_uv((p - _area.position) / _area.size)
				st.add_vertex(Vector3(p.x, maxf(world.height_at(p.x, p.y), 0.0) + LIFT, p.y))
	_mesh.mesh = st.commit()
	_mesh.visible = true
