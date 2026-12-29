class_name OrdersPill
extends Node
## The tap confirm pill (T5): select first, then confirm. A tap on a tile
## that can be claimed or attacked shows a brass plate above the tap with
## the action and its cost; pressing it, or tapping the tile again, sends
## it (client-tap-confirm-button.ts and its CSS, client-tile-interaction.ts).
## On the phone layout only the second tap confirms; no plate is drawn.

const K := preload("res://scripts/orders_select_kit.gd")
const FINGER_GAP := 28.0
const TOP_SAFE := 78.0
const EDGE := 8.0
const CONFIRM_IDS := ["expand", "expand_to", "attack"]

var select: OrdersSelect
var session: LiveSession
var world: WorldData
var _root := Control.new()
var _ring := Panel.new()
var _fill := TextureRect.new()
var _rim := Panel.new()
var _shine := ColorRect.new()
var _shade := ColorRect.new()
var _texts := HudKit.column(3)
var _label := HudKit.label("", HudKit.title_font, 18, K.IRON)
var _cost := HudKit.label("", HudKit.mono_bold_font, 13, Color("120f0b"))
var _hit := Button.new()
var _armed := -1
var _view := ""
var _point := Vector2.ZERO
var _source := Callable()
var _go := Callable()
var _shown := ""
var _clock := 0.0


func setup(hub: OrdersSelect) -> void:
	select = hub
	session = hub.session
	world = hub.world
	_root.visible = false
	_root.z_index = 40
	_fill.texture = K.gradient([[0.0, K.BRASS_100], [0.38, K.BRASS_300], [1.0, K.BRASS_500]])
	_fill.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_fill.stretch_mode = TextureRect.STRETCH_SCALE
	_shine.color = Color(1.0, 0.973, 0.89, 0.6)
	_shade.color = Color(0, 0, 0, 0.22)
	HudKit.track(_label, 1.44)
	for label: Label in [_label, _cost]:
		label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		label.clip_text = true
	_texts.alignment = BoxContainer.ALIGNMENT_CENTER
	_texts.add_child(_label)
	_texts.add_child(_cost)
	_hit.flat = true
	_hit.focus_mode = Control.FOCUS_NONE
	_hit.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	for look: String in ["normal", "hover", "pressed", "disabled", "focus"]:
		_hit.add_theme_stylebox_override(look, StyleBoxEmpty.new())
	_hit.pressed.connect(press)
	for node: Control in [_ring, _fill, _shine, _shade, _rim, _texts, _hit]:
		node.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_root.add_child(node)
	_hit.mouse_filter = Control.MOUSE_FILTER_STOP
	hub.hud.add_child(_root)
	hub.hud.blockers.append(_root)


func visible() -> bool:
	return _root.visible


func hide() -> void:
	_root.visible = false
	_source = Callable()
	_go = Callable()


## An action button ran, or the selection was dropped: the next tap selects.
func disarm() -> void:
	_armed = -1
	hide()


func _view_key() -> String:
	var rig: StrategyCamera = select.orders.rig
	return "%.2f,%.2f,%.2f" % [rig.focus.x, rig.focus.z, rig.distance]


func _truce_with(owner: String) -> bool:
	for truce: Variant in session.social.get("activeTruces", []):
		if truce is Dictionary:
			for key: String in ["playerAId", "playerBId", "otherPlayerId"]:
				if String(truce.get(key, "")) == owner:
					return true
	return false


## The claim or attack a confirming tap fires on this tile: {} when there
## is none (our own land, an ally or truce partner, nothing enabled).
func action_for(index: int) -> Dictionary:
	var owner := String(session.tile(index).get("ownerId", ""))
	if owner == session.self_id or (owner != "" and (owner in session.social.get("allies", []) or _truce_with(owner))):
		return {}
	for row: Dictionary in select.orders.game.actions.list(index):
		var id := String(row["id"])
		if id not in CONFIRM_IDS or bool(row.get("disabled", false)):
			continue
		# tapConfirmPromptForAction: the row's own label and cost line (an
		# attack's comes with its preview, so it may land a moment later).
		var offer := {"id": id, "label": String(row["label"])}
		var cost := String(row.get("detail", ""))
		if id == "attack":  # the bar's note: the manpower estimate, never the odds (those are the tooltip)
			var game: Variant = select.orders.game
			cost = TileActionAttack.estimate(session.tile(index), game._preview_body if game._preview_for == index else {}, session.now_ms())
		if cost != "":
			offer["cost"] = cost
		return offer
	return {}


## formatWaypointSummary: "2 expand — 20 manpower (10 per tile), ~23s",
## from the waypoint planner's route.
func _route_summary(index: int) -> String:
	var plan: Dictionary = select.orders.state.route.plan(index)
	var steps: Array = plan.get("steps", [])
	var parts := PackedStringArray()
	if int(plan.get("expandCount", 0)) > 0:
		parts.append("%d expand" % int(plan["expandCount"]))
	if int(plan.get("attackCount", 0)) > 0:
		parts.append("%d attack" % int(plan["attackCount"]))
	var prices := {}
	for step: Dictionary in steps:
		prices[int(step["manpowerCost"])] = true
	var costs := PackedStringArray()
	var manpower := int(plan.get("totalManpower", 0))
	if manpower > 0:
		costs.append("%d manpower (%d per tile)" % [manpower, prices.keys()[0]] if steps.size() > 1 and prices.size() == 1 else "%d manpower" % manpower)
	costs.append("~%ds" % maxi(1, int(round(float(plan.get("totalDurationMs", 0.0)) / 1000.0))))
	# A route over unexplored ground assumes land there; the price moves when it turns out to be sea.
	var unexplored := int(plan.get("unexploredCount", 0))
	if unexplored > 0:
		return "%s (%d unexplored) — about %s" % [" + ".join(parts), unexplored, ", ".join(costs)]
	return "%s — %s" % [" + ".join(parts), ", ".join(costs)]


## A map tap on a tile. True when it was the confirming second tap.
func tapped(index: int) -> bool:
	var again := _armed == index and _view == _view_key()
	_armed = -1
	var action := action_for(index)
	if again and not action.is_empty():
		hide()
		select.orders.game.actions.run(index, String(action["id"]))
		return true
	_armed = index
	_view = _view_key()
	_point = _screen_point(index)
	if action.is_empty() or select.phone():
		hide()
		return false
	_offer(func() -> Dictionary: return action_for(index), func() -> void:
		_armed = -1
		select.orders.game.actions.run(index, String(action["id"])))
	return false


## The call-down placement's prompt (shown on phones too).
func offer_fixed(index: int, offer: Dictionary, go: Callable) -> void:
	_point = _screen_point(index)
	_offer(func() -> Dictionary: return offer, go)


## Where the tap landed: the pointer when it is on the tile, else the
## tile's centre on screen.
func _screen_point(index: int) -> Vector2:
	var rig: StrategyCamera = select.orders.rig
	var mouse := _root.get_viewport().get_mouse_position()
	var under := rig.tile_at(mouse)
	if world.in_bounds(under.x, under.y) and world.index_of(under.x, under.y) == index:
		return mouse
	return rig.camera.unproject_position(select.orders.map.ground(index, 0.0))


func _offer(source: Callable, go: Callable) -> void:
	hide()
	var offer: Dictionary = source.call()
	if offer.is_empty():
		return
	_source = source
	_go = go
	_shown = ""
	_paint(offer)
	_root.visible = true


## Presses the plate (also the test step `pill`).
func press() -> void:
	var go := _go
	if not _root.visible or not go.is_valid() or _hit.disabled:
		return
	hide()
	go.call()


func _paint(offer: Dictionary) -> void:
	var text := JSON.stringify(offer)
	if text == _shown:
		return
	_shown = text
	var off := bool(offer.get("disabled", false))
	_label.text = String(offer.get("label", ""))
	_cost.text = String(offer.get("cost", ""))
	_cost.visible = _cost.text != ""
	_hit.disabled = off
	_label.add_theme_color_override("font_color", K.PARCHMENT_300 if off else K.IRON)
	_cost.add_theme_color_override("font_color", K.PARCHMENT_300 if off else Color("120f0b"))
	_fill.texture = K.gradient([[0.0, Color(0.169, 0.125, 0.082)], [1.0, Color(0.078, 0.063, 0.039)]]) if off else K.gradient([[0.0, K.BRASS_100], [0.38, K.BRASS_300], [1.0, K.BRASS_500]])
	_shine.visible = not off
	_shade.visible = not off
	# The dark ring, the brass hairline round it and the drop shadow.
	var ring := HudKit.box(Color(0.078, 0.063, 0.039, 0.85), K.BRASS_700, 0, 7)
	ring.set_expand_margin_all(3)
	ring.shadow_color = Color(0, 0, 0, 0.5)
	ring.shadow_size = 14
	ring.shadow_offset = Vector2(0, 8)
	_ring.add_theme_stylebox_override("panel", ring)
	var rim := HudKit.box(Color.TRANSPARENT, K.BRASS_500 if off else K.BRASS_700, 0, 4)
	rim.draw_center = false
	_rim.add_theme_stylebox_override("panel", rim)
	var view := _root.get_viewport_rect().size
	var font_label: Font = _label.get_theme_font("font")
	var wide := maxf(font_label.get_string_size(_label.text, HORIZONTAL_ALIGNMENT_LEFT, -1, 18).x, HudKit.mono_bold_font.get_string_size(_cost.text, HORIZONTAL_ALIGNMENT_LEFT, -1, 13).x)
	var size := Vector2(clampf(ceilf(wide) + 46.0, 180.0, view.x - 16.0), 64.0)
	_root.size = size
	for node: Control in [_ring, _fill, _rim, _texts, _hit]:
		node.position = Vector2.ZERO
		node.size = size
	_shine.position = Vector2(1, 1)
	_shine.size = Vector2(size.x - 2.0, 1)
	_shade.position = Vector2(1, size.y - 3.0)
	_shade.size = Vector2(size.x - 2.0, 2)
	# tapConfirmButtonPosition: above the tap, below it when there is no room.
	var above := _point.y - FINGER_GAP - size.y
	var top := above if above >= TOP_SAFE else _point.y + FINGER_GAP
	_root.position = Vector2(clampf(_point.x - size.x * 0.5, EDGE, view.x - size.x - EDGE), clampf(top, EDGE, view.y - size.y - EDGE))


## A live offer is re-read while the plate is up (an attack's cost lands
## with its preview; a claim can stop being possible).
func _process(delta: float) -> void:
	if not _root.visible or not _source.is_valid():
		return
	_clock += delta
	if _clock < 0.25:
		return
	_clock = 0.0
	var offer: Dictionary = _source.call()
	if offer.is_empty():
		hide()
	else:
		_paint(offer)


## Any press elsewhere, or a wheel zoom, hides the plate; the tile stays
## armed, so tapping it again still confirms.
func _input(event: InputEvent) -> void:
	if not _root.visible or not (event is InputEventMouseButton) or not event.pressed:
		return
	if event.button_index in [MOUSE_BUTTON_WHEEL_UP, MOUSE_BUTTON_WHEEL_DOWN] or not _root.get_global_rect().has_point(event.position):
		hide()
