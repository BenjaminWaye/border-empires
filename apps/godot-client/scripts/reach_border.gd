class_name ReachBorder
extends Node3D
## Every empire's reach border as the Aether Survey Line (web: client-map-3d.ts
## renderReachOverlay3DPylons and the reach3D* caches). The viewer's border is
## emphasised (thicker line, white-hot core, taller pylons, 2.4 s breathing);
## rivals' are thinner, dimmer and still. Where my border runs along a rival's,
## that stretch turns a faint pale beam. Plus dormant-frontier and incursion
## tile marks (reach_border_tiles.gd).
##
## Cost: the border shape is traced only when reach or tiles change (at most
## every DATA_INTERVAL), placement only when that changes or the camera window
## moves, and while a border change is animating (every PLACE_INTERVAL).
## Animation otherwise runs in shaders. Draw calls: draw_calls().

const DATA_INTERVAL_MS := 250
const PLACE_INTERVAL_MS := 48
const MAX_PYLONS := 240
const MAX_CHORDS := 900
const CULL_MARGIN := 4.0
const OVERLAY_RISE := 0.012
const PIECES_PER_TILE := 3
const CONTACT_COLOR := Color("#f5f0ff")
const CONTACT_OPACITY_MULT := 0.2

var game: Node
var session: LiveSession
var world: WorldData
var territory: Territory
var meshes := ReachBorderMeshes.new()
var tiles_layer := ReachBorderTiles.new()
var _pylon_moves := ReachBorderTransitions.new()
var _chord_moves := ReachBorderTransitions.new()
## owner -> {pylons: Array[Vector2i], chords: Array}
var _borders := {}
var _my_reach := {}
## Unit edges ("x,y|x,y", low corner first) where my border runs along a rival's.
var _contact_edges := {}
var _contact_corners := {}
var _data_dirty := true
var _tiles_dirty := true
var _reach_owner_of := {}
var _data_at := -100000
var _placed_at := -100000
var _placed_window := Rect2()
var _place_dirty := true
var _heights := {}
var _lens: Node


## Hook: live_game.gd setup.
static func attach(live_game: Node) -> ReachBorder:
	var border := ReachBorder.new()
	border.game = live_game
	border.session = live_game.session
	border.world = live_game.world
	border.territory = live_game.territory
	live_game.add_child(border)
	return border


func _ready() -> void:
	name = "ReachBorder"
	add_child(meshes)
	tiles_layer.world = world
	add_child(tiles_layer)
	session.tiles_changed.connect(_on_tiles_changed)
	session.raw.connect(func(type: String, _body: Dictionary) -> void:
		if type == "REACH_UPDATE" or type == "INIT":
			_data_dirty = true)


## Only a change of who holds a tile's reach re-traces borders; any change
## refreshes the tile marks (ownership moves incursions and dormant land).
func _on_tiles_changed(indices: PackedInt32Array) -> void:
	_tiles_dirty = true
	for index in indices:
		var owner := String(session.tile(index).get("reachOwnerId", ""))
		if String(_reach_owner_of.get(index, "")) != owner:
			_data_dirty = true
			if owner == "":
				_reach_owner_of.erase(index)
			else:
				_reach_owner_of[index] = owner


func _process(_delta: float) -> void:
	var now := Time.get_ticks_msec()
	var hidden := _lens_hides()
	if hidden != not visible:
		visible = not hidden
	if hidden:
		return
	if _data_dirty and now - _data_at >= DATA_INTERVAL_MS:
		_data_dirty = false
		_data_at = now
		_trace()
		_place_dirty = true
	if _tiles_dirty and not _data_dirty and now - _data_at >= DATA_INTERVAL_MS:
		_data_at = now
		_place_dirty = true
	var window := _window()
	var moved := not _placed_window.has_area() or absf(window.get_center().x - _placed_window.get_center().x) > 2.0 or absf(window.get_center().y - _placed_window.get_center().y) > 2.0 or absf(window.size.x - _placed_window.size.x) > _placed_window.size.x * 0.1
	var animating := _pylon_moves.busy() or _chord_moves.busy()
	if (_place_dirty or moved or animating) and now - _placed_at >= PLACE_INTERVAL_MS:
		var tiles_too := _place_dirty or moved
		_tiles_dirty = _tiles_dirty and not tiles_too
		_place_dirty = false
		_placed_at = now
		_placed_window = window
		_place(window, float(now))
		if tiles_too:
			_place_tiles(window)
		if game.host._args.has("reach-stats"):  # test flag: what placement drew
			print("reach border: owners %s · reach %d · contact edges %d · draw calls %d · %s" % [_borders.keys(), _my_reach.size(), _contact_edges.size(), draw_calls(), meshes.counts()])


## The Resources lens hides borders, as on the web.
func _lens_hides() -> bool:
	if _lens == null:
		_lens = game.host.hud.find_child("HudLens", true, false)
	return _lens != null and _lens.get("overlay") != null and String(_lens.overlay.mode) == "resources"


## The ground around the camera focus that placement covers, plus a margin.
func _window() -> Rect2:
	var rig: Node = game.host.rig
	var half := clampf(float(rig.distance) * 1.1, 12.0, 170.0) + CULL_MARGIN
	var focus: Vector3 = rig.focus
	return Rect2(focus.x - half, focus.z - half, half * 2.0, half * 2.0)


func _owner_color(owner: String) -> Color:
	return territory.colors[territory.empire_for(owner)]


## Re-traces every owner's border from the reach sets.
func _trace() -> void:
	var me := session.self_id
	var mine := ReachBorderTrace.from_keys(session.reach)
	if mine.is_empty():
		mine = ReachBorderTrace.sets_by_owner(session.tiles, world.width, "").get(me, {})
	_my_reach = mine
	var sets := ReachBorderTrace.sets_by_owner(session.tiles, world.width, me)
	sets[me] = mine
	_borders.clear()
	for owner: String in sets:
		var land := ReachBorderTrace.land_only(sets[owner], session.tiles, world.width)
		if land.is_empty():
			continue
		_borders[owner] = ReachBorderTrace.sample(ReachBorderTrace.loops(land, Vector2i(world.width, world.height)))
	_find_contacts(me)


## Unit edges covered by both my chords and a rival's chords.
func _find_contacts(me: String) -> void:
	_contact_edges.clear()
	_contact_corners.clear()
	if not _borders.has(me):
		return
	var rival_edges := {}
	for owner: String in _borders:
		if owner != me:
			for chord: Array in _borders[owner]["chords"]:
				for edge: Array in _unit_edges(chord[0], chord[1]):
					rival_edges[_edge_key(edge[0], edge[1])] = true
	for chord: Array in _borders[me]["chords"]:
		for edge: Array in _unit_edges(chord[0], chord[1]):
			var key := _edge_key(edge[0], edge[1])
			if rival_edges.has(key):
				_contact_edges[key] = true
				_contact_corners[edge[0]] = true
				_contact_corners[edge[1]] = true


static func _unit_edges(from: Vector2i, to: Vector2i) -> Array:
	var step := Vector2i(signi(to.x - from.x), signi(to.y - from.y))
	var out: Array = []
	var at := from
	var guard := 0
	while at != to and guard < 10000:
		out.append([at, at + step])
		at += step
		guard += 1
	return out


static func _edge_key(a: Vector2i, b: Vector2i) -> String:
	var low := a if a.x < b.x or (a.x == b.x and a.y < b.y) else b
	var high := b if low == a else a
	return "%d,%d|%d,%d" % [low.x, low.y, high.x, high.y]


## A corner shows when any of its four tiles is in sight (or explored and not
## streamed), as client-reach-overlay-corner-visibility.ts.
func _corner_visible(c: Vector2i) -> bool:
	for offset: Vector2i in [Vector2i(0, 0), Vector2i(-1, 0), Vector2i(0, -1), Vector2i(-1, -1)]:
		var t := WorldWrap.tile(c + offset, Vector2i(world.width, world.height))
		var index := world.index_of(t.x, t.y)
		var state: Variant = session.tiles.get(index)
		if state is Dictionary and not state.is_empty():
			if not bool(state.get("fogged", false)):
				return true
		elif session.explored.has(index):
			return true
	return false


func _ground(x: float, z: float) -> float:
	var key := Vector2(x, z)
	var cached: Variant = _heights.get(key)
	if cached == null:
		cached = maxf(world.height_at(x, z), 0.0) + OVERLAY_RISE
		_heights[key] = cached
	return cached


## The whole-world shift that brings a corner nearest the camera.
func _near(p: Vector2i, centre: Vector2) -> Vector2i:
	var d := WorldWrap.delta(centre, Vector2(p), Vector2(world.width, world.height))
	return Vector2i(roundi(centre.x + d.x - p.x), roundi(centre.y + d.y - p.y))


static func _nearest(items: Array, centre: Vector2, cap: int, point_of: Callable) -> Array:
	if items.size() <= cap:
		return items
	items.sort_custom(func(a: Variant, b: Variant) -> bool: return (point_of.call(a) - centre).length_squared() < (point_of.call(b) - centre).length_squared())
	return items.slice(0, cap)


func _place(window: Rect2, now: float) -> void:
	var me := session.self_id
	var centre := window.get_center()
	var pylon_list: Array = []
	var chord_list: Array = []
	for owner: String in _borders:
		# The world wraps: each piece is drawn on its copy nearest the camera.
		for p: Vector2i in _borders[owner]["pylons"]:
			var near := _near(p, centre)
			if window.has_point(Vector2(p + near)) and _corner_visible(p):
				pylon_list.append([owner, p + near, p])
		for chord: Array in _borders[owner]["chords"]:
			var near := _near(chord[0], centre)
			var a: Vector2i = chord[0] + near
			var b: Vector2i = chord[1] + near
			if (window.has_point(Vector2(a)) or window.has_point(Vector2(b))) and (_corner_visible(a) or _corner_visible(b)):
				chord_list.append([owner, a, b, chord[0], chord[1]])
	pylon_list = _nearest(pylon_list, centre, MAX_PYLONS, func(e: Array) -> Vector2: return Vector2(e[1]))
	chord_list = _nearest(chord_list, centre, MAX_CHORDS, func(e: Array) -> Vector2: return Vector2(e[1]) if (Vector2(e[1]) - centre).length_squared() <= (Vector2(e[2]) - centre).length_squared() else Vector2(e[2]))
	var current_pylons := {}
	for e: Array in pylon_list:
		current_pylons["%s:%d,%d" % [e[0], e[2].x, e[2].y]] = e
	var current_chords := {}
	for e: Array in chord_list:
		current_chords["%s:%d,%d|%d,%d" % [e[0], e[3].x, e[3].y, e[4].x, e[4].y]] = e
	var pylons: Array = []
	var ordinal := 0
	var pylon_frames := _pylon_moves.diff(current_pylons, now)
	for key: String in pylon_frames:
		var e: Array = pylon_frames[key][0]
		var frame: Vector2 = pylon_frames[key][1]
		var own: bool = e[0] == me
		var look := ReachBorderMeshes.style(own)
		var at: Vector2i = e[1]
		var contact := _contact_corners.has(e[2])
		var laser := frame.y * (CONTACT_OPACITY_MULT if contact else 1.0)
		pylons.append([Vector3(at.x, _ground(at.x, at.y), at.y), float(look["pylon"]), CONTACT_COLOR if contact else _owner_color(e[0]), ordinal * 0.9, laser * float(look["opacity"]), (1.0 - frame.x) * ReachBorderMeshes.SINK_DEPTH * float(look["pylon"])])
		ordinal += 1
	meshes.set_pylons(pylons)
	var pieces: Array = []
	var chord_frames := _chord_moves.diff(current_chords, now)
	for key: String in chord_frames:
		var e: Array = chord_frames[key][0]
		var frame: Vector2 = chord_frames[key][1]
		if frame.y <= 0.001:
			continue
		_add_chord(pieces, e, frame, e[0] == me)
	meshes.set_lines(pieces)


## The chord as short pieces that follow the ground, at ring height.
func _add_chord(pieces: Array, e: Array, frame: Vector2, own: bool) -> void:
	var look := ReachBorderMeshes.style(own)
	var lift := ReachBorderMeshes.LINE_LIFT * float(look["pylon"]) - (1.0 - frame.x) * ReachBorderMeshes.SINK_DEPTH * float(look["pylon"])
	var sheath_radius := ReachBorderMeshes.LINE_RADIUS * float(look["line"])
	var core_radius := ReachBorderMeshes.LINE_RADIUS * ReachBorderMeshes.OWN_CORE_RADIUS_SCALE * float(look["line"])
	var color := _owner_color(e[0])
	for edge: Array in _unit_edges(e[1], e[2]):
		var a: Vector2i = edge[0]
		var b: Vector2i = edge[1]
		var shift: Vector2i = e[3] - e[1]
		var contact := _contact_edges.has(_edge_key(a + shift, b + shift))
		var laser := frame.y * (CONTACT_OPACITY_MULT if contact else 1.0)
		var sheath := Color(CONTACT_COLOR if contact else color, ReachBorderMeshes.LINE_BASE_OPACITY * float(look["opacity"]) * laser)
		var core := Color(ReachBorderMeshes.OWN_CORE_COLOR, ReachBorderMeshes.CORE_BASE_OPACITY * laser)
		var prev := Vector3(a.x, _ground(a.x, a.y) + lift, a.y)
		for i in range(1, PIECES_PER_TILE + 1):
			var t := float(i) / PIECES_PER_TILE
			var x := lerpf(a.x, b.x, t)
			var z := lerpf(a.y, b.y, t)
			var next := Vector3(x, _ground(x, z) + lift, z)
			pieces.append([prev, next, sheath_radius, sheath, own])
			if own:
				pieces.append([prev, next, core_radius, core, true])
			prev = next


## Dormant-frontier and incursion marks on tiles in the window.
func _place_tiles(window: Rect2) -> void:
	var me := session.self_id
	var dormant: Array = []
	var dead: Array = []
	var pockets: Array = []
	var centre := window.get_center()
	for index: int in session.tiles:
		var x := index % world.width
		var y := index / world.width
		# Tiles past a seam count too; WorldWrap draws their marks there.
		if not window.has_point(Vector2(Vector2i(x, y) + _near(Vector2i(x, y), centre))):
			continue
		var tile: Dictionary = session.tiles[index]
		if tile.is_empty() or bool(tile.get("fogged", false)):
			continue
		var at := Vector2i(x, y)
		if String(tile.get("ownerId", "")) == me and ReachBorderTiles.is_dormant(tile):
			dormant.append(at)
			dead.append(Vector3(x + 0.5, _ground(x + 0.5, y + 0.5), y + 0.5))
		var pocket := ReachBorderTiles.pocket(tile, at, me, _my_reach)
		if pocket.is_empty():
			continue
		var theirs := _owner_color(pocket[0])
		var edges: Array = []
		for offset: Vector2i in [Vector2i(0, -1), Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0)]:
			var n := at + offset
			n = WorldWrap.tile(n, Vector2i(world.width, world.height))
			var held: bool = String(session.tile(world.index_of(n.x, n.y)).get("ownerId", "")) == pocket[0]
			edges.append(not held)
		var front: Array = ReachIncursionFront.pieces(Vector2i(world.width, world.height), x, y, _kind_at.bind(at, String(pocket[0]), String(pocket[1])))
		pockets.append([at, theirs, ReachBorderTiles.hatch_mine(theirs, _owner_color(pocket[1])), ReachBorderTiles.mark_color(theirs), edges, front])
	meshes.set_dead(dead)
	tiles_layer.rebuild(dormant, pockets)


## incursionNeighbourKindAt: what sits (dx, dy) from a pocket tile held by `pusher`.
func _kind_at(dx: int, dy: int, at: Vector2i, pusher: String, me: String) -> String:
	var n := WorldWrap.tile(at + Vector2i(dx, dy), Vector2i(world.width, world.height))
	var index := world.index_of(n.x, n.y)
	var owner := String(session.tile(index).get("ownerId", ""))
	if owner == pusher:
		var in_reach := _my_reach.has(n) if me == session.self_id else String(session.tile(index).get("reachOwnerId", "")) == me
		return "pocket" if in_reach else "rival"
	return "mine" if owner == me else "other"


func draw_calls() -> int:
	return meshes.draw_calls() + tiles_layer.draw_calls() if visible else 0
