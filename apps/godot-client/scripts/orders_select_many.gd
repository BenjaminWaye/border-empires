class_name OrdersSelectMany
extends Node
## Garrison Many (T7): pick own frontier tiles on the map, then confirm the
## total (client-garrison-many.ts, -model.ts, -view.ts, .css). Confirm
## queues one garrison per tile; the server's queue and replies drive the rest.

const K := preload("res://scripts/orders_select_kit.gd")
## DEV_QUEUE_TOTAL_CAP (shared dev-queue.ts): 20 server + 40 client.
const LIMIT := 60
const BUTTON := Color("302518")
const BUTTON_HOVER := Color("463721")
const SELECTED := Color("ffd166")
const INVALID := Color("ff8a3d")
const MESSAGE := Color("ffc582")

var select: OrdersSelect
var session: LiveSession
var world: WorldData
var active := false
var keys: Array[int] = []
var invalid := {}
var _note := ""
var _card := PanelContainer.new()
var _box := HudKit.column(8)
var _count := HudKit.label("", HudKit.body_font, 16, K.PARCHMENT)
var _message := HudKit.label("", HudKit.body_font, 16, MESSAGE)
var _buttons := GridContainer.new()
var _confirm: Button
var _clock := 0.0
var _shown := ""


func setup(hub: OrdersSelect) -> void:
	select = hub
	session = hub.session
	world = hub.world
	_card.visible = false
	_card.z_index = 40
	# One line at every width the bar takes (a flow container measures its
	# height at its minimum width, which left a gap under the buttons).
	var head := HBoxContainer.new()
	head.add_theme_constant_override("separation", 16)
	var title := HudKit.label("Garrison Many", HudKit.body_bold_font, 20, K.BRASS_300)
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(title)
	head.add_child(_count)
	_box.add_child(head)
	var content := HudKit.column(8)
	content.add_child(K.gap(0))
	content.add_child(HudKit.label("Tap tiles to select or deselect.", HudKit.body_font, 16, K.PARCHMENT))
	_message.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_message.custom_minimum_size.x = 120
	content.add_child(_message)
	content.add_child(K.gap(0))
	_box.add_child(content)
	_buttons.columns = 2
	_buttons.add_theme_constant_override("h_separation", 8)
	_buttons.add_theme_constant_override("v_separation", 8)
	_confirm = _button("Confirm", true)
	_confirm.pressed.connect(confirm)
	_buttons.add_child(_confirm)
	var cancel_button := _button("Cancel", false)
	cancel_button.pressed.connect(cancel)
	_buttons.add_child(cancel_button)
	_box.add_child(_buttons)
	_card.add_child(_box)
	hub.hud.add_child(_card)
	hub.hud.blockers.append(_card)
	_card.get_viewport().size_changed.connect(_layout)


## .garrison-many-sheet button: 44px, brass edge; the primary one in gold.
func _button(text: String, primary: bool) -> Button:
	var node := Button.new()
	node.text = text
	node.focus_mode = Control.FOCUS_NONE
	node.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	node.custom_minimum_size = Vector2(0, 44)
	node.add_theme_font_override("font", HudKit.body_font)
	node.add_theme_font_size_override("font_size", 16)
	var ink := SELECTED if primary else K.PARCHMENT
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		var style := HudKit.box(BUTTON_HOVER if state in ["hover", "pressed"] else BUTTON, SELECTED if primary else K.BRASS_700, 8, 4)
		style.content_margin_left = 12
		style.content_margin_right = 12
		if state == "disabled":
			style.bg_color = Color(BUTTON, 0.45)
			style.border_color = Color(style.border_color, 0.45)
		node.add_theme_stylebox_override(state, style)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		node.add_theme_color_override(state, ink)
	node.add_theme_color_override("font_disabled_color", Color(ink, 0.45))
	return node


## Why a tile can't join the selection, "" when it can (garrisonTileReason).
func reason(index: int) -> String:
	var state := session.tile(index)
	if not session.explored.has(index) or String(state.get("visibilityState", "VISIBLE")) == "FOGGED":
		return "Tile is not visible"
	if world.terrain[index] != WorldData.TERRAIN_LAND or String(state.get("ownerId", "")) != session.self_id:
		return "Not your land"
	if String(state.get("ownershipState", "")) != "FRONTIER":
		return "Already garrisoned"
	var orders_state: OrdersState = select.orders.state
	for pending: Variant in orders_state.settles():
		if orders_state.index_of(pending) == index:
			return "Garrison already in progress"
	for entry: Variant in orders_state.dev_queue():
		if entry is Dictionary and String(entry.get("kind", "")) == "SETTLE" and String(entry.get("tileKey", "")) == select.key(index):
			return "Garrison already queued"
	for id: String in orders_state.captures:
		if int(orders_state.captures[id]["target"]) == index:
			return "Waiting for combat or tile sync"
	if not select.rows.in_reach(index) and not select.rows.ignores_reach(state):
		var held := TileActionCosts.rival_reach_reason(session, state)
		return held if held != "" else "Outside your reach"
	return ""


## buildGarrisonManyPlan: the tiles that still qualify, the total and what
## blocks Confirm ("" when nothing does).
func plan() -> Dictionary:
	var tiles: Array[int] = []
	var excluded: Array[int] = []
	for index in keys:
		if reason(index) == "":
			tiles.append(index)
		else:
			excluded.append(index)
	var queue: Array = select.orders.state.dev_queue()
	var queued := queue.filter(func(entry: Variant) -> bool: return entry is Dictionary and String(entry.get("kind", "")) == "SETTLE").size()
	var each := int(session.player.get("settleManpowerCost", 20))
	var manpower := keys.size() * each
	var have := float(session.player.get("manpower", 0))
	var blocked := ""
	if keys.is_empty():
		blocked = "Tap your frontier tiles inside your reach"
	elif not excluded.is_empty():
		blocked = "%s no longer available. Deselect the orange %s." % ["A selected tile is" if excluded.size() == 1 else "%d selected tiles are" % excluded.size(), "tile" if excluded.size() == 1 else "tiles"]
	elif tiles.size() + queue.size() > LIMIT:
		blocked = "Queue has room for %d more tiles" % maxi(0, LIMIT - queue.size())
	elif have < manpower + queued * each:
		blocked = "Need %d manpower including existing queued garrisons; %d available" % [manpower + queued * each, int(floor(have))]
	return {"tiles": tiles, "excluded": excluded, "manpower": manpower, "blocked": blocked}


func begin(index: int) -> void:
	cancel()
	active = true
	select.pill.hide()
	select.drop_selection()
	# The tile it was opened from may not qualify: say why.
	var start := reason(index)
	if start == "":
		keys.append(index)
	_note = "%s: %s" % [select.at(index), start] if start != "" else ""
	_shown = ""
	_card.visible = true
	_render()


## A map tap while the bar is up: adds the tile or takes it out.
func toggle(index: int) -> void:
	if not active:
		return
	if index in keys:
		keys.erase(index)
		_note = ""
	else:
		var why := reason(index)
		if why != "":
			_note = why
		elif keys.size() >= LIMIT:
			_note = "Select up to %d tiles at a time" % LIMIT
		else:
			keys.append(index)
			_note = ""
	_render()


func cancel() -> void:
	if not active:
		return
	active = false
	keys.clear()
	invalid.clear()
	_card.visible = false
	select.redraw()


func escape() -> bool:
	if not active:
		return false
	cancel()
	return true


func confirm() -> void:
	if not active:
		return
	var current := plan()
	if String(current["blocked"]) != "":
		_render()
		return
	var tiles: Array = current["tiles"]
	cancel()
	for index: int in tiles:
		select.pace("DEV_QUEUE_ENQUEUE", {"x": index % world.width, "y": index / world.width, "tileKey": select.key(index), "kind": "SETTLE"})
	select.hud.toast("Queued %d garrisons." % tiles.size())


func marks() -> Array:
	var out: Array = []
	if active:
		for index in keys:
			out.append([index, INVALID if invalid.has(index) else SELECTED, 0.28, 1.0, 1.0])
	return out


func _process(delta: float) -> void:
	if not active:
		return
	_clock += delta
	if _clock >= 0.25:
		_clock = 0.0
		_render()


func _render() -> void:
	var current := plan()
	invalid.clear()
	for index: int in current["excluded"]:
		invalid[index] = true
	var blocked := String(current["blocked"])
	var message := blocked if blocked != "" and not keys.is_empty() else (_note if _note != "" else blocked)
	var text := "%d selected · %d manpower|%s|%s|%s" % [keys.size(), int(current["manpower"]), message, blocked, str(invalid.keys())]
	if text == _shown:
		return
	_shown = text
	_count.text = "%d selected · %d manpower" % [keys.size(), int(current["manpower"])]
	_message.text = message
	_message.visible = message != ""
	_confirm.disabled = blocked != ""
	select.redraw()
	_layout.call_deferred()


## Bottom centre, min(520, 100vw - 24) wide, 16px up (8px and 12px padding
## under 600px, where the two buttons share the width evenly).
func _layout() -> void:
	if not _card.visible:
		return
	var view := _card.get_viewport_rect().size
	var narrow := view.x <= 600.0
	_card.add_theme_stylebox_override("panel", _panel(12 if narrow else 16))
	var width := minf(520.0, view.x - 24.0)
	# Wrapping labels measure their height at their minimum width.
	_message.custom_minimum_size.x = width - (24.0 if narrow else 32.0) - 2.0
	_card.custom_minimum_size.x = width
	_card.reset_size()
	_card.position = Vector2((view.x - width) * 0.5, view.y - _card.size.y - (8.0 if narrow else 16.0))


func _panel(padding: int) -> StyleBox:
	var style := K.panel_bg(K.BRASS_500, 8.0, padding, padding)
	style.shadow = Color(0, 0, 0, 0.53)
	style.shadow_size = 32.0
	style.shadow_offset = Vector2(0, 8)
	return style
