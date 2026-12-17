class_name OrdersSelectBox
extends Node
## Multi-select (T11, desktop only): shift+drag a box over the map, release
## to open "Tile Selection" with "Garrison (N)" for the neutral land in it
## and "Launch Attack (N)" for the enemy land (client-map-input.ts,
## client-drag-selection.ts, openBulkTileActionMenu in
## client-tile-action-menu-ui.ts, the bulk branches of client-action-flow.ts).

const PREVIEW := Color(0.506, 0.902, 0.851)
const MAX_AREA := 2500
const CLAIM_HOLD_MS := 2500.0

var select: OrdersSelect
var session: LiveSession
var world: WorldData
var _dragging := false
var _engaged := false
var _start := Vector2i.ZERO
var _current := Vector2i.ZERO
var _preview: Array[int] = []
## The tiles the open "Tile Selection" panel acts on.
var _keys: Array[int] = []
## Neutral tiles still to claim, one at a time, nearest our border first.
var _claims: Array[int] = []
var _hold_until := 0.0
var _clock := 0.0


func setup(hub: OrdersSelect) -> void:
	select = hub
	session = hub.session
	world = hub.world
	hub.hud.action_pressed.connect(_on_action)
	hub.orders.rig.tile_tapped.connect(func(_tile: Vector2i) -> void: _keys.clear())


func escape() -> bool:
	if _keys.is_empty():
		return false
	_keys.clear()
	select.hud.hide_tile()
	return true


func marks() -> Array:
	var out: Array = []
	for index in _preview:
		out.append([index, PREVIEW, 0.0, 0.9, 1.0])
	return out


func _allied(owner: String) -> bool:
	return owner in session.social.get("allies", [])


## computeDragPreview: visible land in the box that is not ours.
func _compute() -> void:
	_preview.clear()
	var low := Vector2i(mini(_start.x, _current.x), mini(_start.y, _current.y))
	var high := Vector2i(maxi(_start.x, _current.x), maxi(_start.y, _current.y))
	if (high.x - low.x + 1) * (high.y - low.y + 1) <= MAX_AREA:
		for y in range(low.y, high.y + 1):
			for x in range(low.x, high.x + 1):
				if not world.in_bounds(x, y):
					continue
				var index := world.index_of(x, y)
				var state := session.tile(index)
				if not session.explored.has(index) or String(state.get("visibilityState", "VISIBLE")) == "FOGGED":
					continue
				if world.terrain[index] == WorldData.TERRAIN_LAND and String(state.get("ownerId", "")) != session.self_id:
					_preview.append(index)
	select.redraw()


## Shift+drag with the left button draws the box; the camera never sees it.
func _input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
		if event.pressed:
			if not event.shift_pressed or select.phone() or select.many.active or select.place.active or select.hud.covers(event.position):
				return
			_dragging = true
			_engaged = false
			_start = select.orders.rig.tile_at(event.position)
			_current = _start
			get_viewport().set_input_as_handled()
		elif _dragging:
			_dragging = false
			var picked := _preview.duplicate()
			_preview.clear()
			select.redraw()
			if _engaged and not picked.is_empty():
				_open(picked)
			get_viewport().set_input_as_handled()
	elif event is InputEventMouseMotion and _dragging:
		var tile: Vector2i = select.orders.rig.tile_at(event.position)
		if tile != _current or not _engaged:
			_engaged = true
			_current = tile
			_compute()
		get_viewport().set_input_as_handled()


## Opens the panel for a selection (also the test step `box`).
func _open(picked: Array) -> void:
	var neutral := 0
	var manpower := 0
	var enemy := 0
	for index: int in picked:
		var owner := String(session.tile(index).get("ownerId", ""))
		if owner == "":
			neutral += 1
			manpower += select.rows.expand_cost(index)
		elif owner != session.self_id and not _allied(owner):
			enemy += 1
	var rows: Array = []
	if neutral > 0:
		rows.append({"id": "bulk_settle", "label": "Garrison (%d)" % neutral, "detail": "0 coin each, %d manpower total" % manpower, "group": "act", "disabled": false, "reason": ""})
	if enemy > 0:
		rows.append({"id": "bulk_attack", "label": "Launch Attack (%d)" % enemy, "detail": "", "group": "act", "disabled": false, "reason": ""})
	select.pill.disarm()
	select.drop_selection()
	_keys.assign(picked)
	select.hud.show_tile_live("Tile Selection", "%d selected" % picked.size(), "", Color.TRANSPARENT, rows)


func open_rect(from: Vector2i, to: Vector2i) -> void:
	_start = from
	_current = to
	_compute()
	var picked := _preview.duplicate()
	_preview.clear()
	select.redraw()
	if not picked.is_empty():
		_open(picked)


func _on_action(id: String) -> void:
	if _keys.is_empty() or not id.begins_with("bulk_"):
		return
	var keys := _keys.duplicate()
	_keys.clear()
	select.hud.hide_tile()
	if id == "bulk_attack":
		# launchAttacksWithEffort(scope "bulk"): the attack sheet takes it
		# from here, focused on the tile the drag ended on.
		var focus := world.index_of(_current.x, _current.y) if world.in_bounds(_current.x, _current.y) else -1
		select.orders.launch.start(keys, "bulk", focus if focus in keys else int(keys[0]), false)
		return
	for index: int in keys:
		if String(session.tile(index).get("ownerId", "")) == "" and index not in _claims:
			_claims.append(index)


## Claims the queued neutral tiles one at a time, each from a tile of ours
## beside it, once the claim before it has landed (the web's frontier
## queue). Tiles nothing of ours ever touches are dropped.
func _process(delta: float) -> void:
	if _claims.is_empty():
		return
	_clock += delta
	if _clock < 0.5:
		return
	_clock = 0.0
	var now := session.now_ms()
	if not session.actions.is_empty() or now < _hold_until:
		return
	var actions: TileActions = select.orders.game.actions
	for index: int in _claims.duplicate():
		if String(session.tile(index).get("ownerId", "")) != "":
			_claims.erase(index)
			continue
		var from := actions._own_neighbor(index)
		if from >= 0:
			_claims.erase(index)
			_hold_until = now + CLAIM_HOLD_MS
			session.advance("EXPAND", from, index)
			return
	_claims.clear()
