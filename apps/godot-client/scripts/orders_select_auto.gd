class_name OrdersSelectAuto
extends RefCounted
## The auto-garrison question on a frontier tile (client-auto-settle-ask.ts,
## client-auto-settle-tile-option.ts and its CSS): until a category is
## answered, a Yes/No box replaces the checkbox. "Yes" turns the category on
## (SET_AUTO_SETTLE_PREFS); "No" swaps in the checkbox, lit for 20 s with
## "Change anytime". Answered categories are remembered on this device, as
## the web keeps them in localStorage.

const K := preload("res://scripts/orders_select_kit.gd")
const ASKED_FILE := "user://auto_garrison_asked.cfg"
## DECLINED_HIGHLIGHT_MS
const HIGHLIGHT_MS := 20000
const GOLD := Color(1.0, 0.82, 0.4)

static var _asked: Dictionary = {}
static var _loaded := false
static var _declined := ""
static var _declined_until := 0


static func _load() -> void:
	if _loaded:
		return
	_loaded = true
	var file := ConfigFile.new()
	if file.load(ASKED_FILE) == OK:
		for category: Variant in file.get_value("asked", "categories", []):
			_asked[String(category)] = true


static func asked(category: String) -> bool:
	_load()
	return _asked.has(category)


static func mark_asked(category: String) -> void:
	_load()
	if _asked.has(category):
		return
	_asked[category] = true
	var file := ConfigFile.new()
	file.set_value("asked", "categories", _asked.keys())
	file.save(ASKED_FILE)


static func highlighted(category: String) -> bool:
	return category == _declined and Time.get_ticks_msec() < _declined_until


## The question box. `on_yes` sends the pref; the box swaps itself for the
## checkbox once answered, as the web does in place.
static func ask(action: Dictionary, on_yes: Callable) -> Control:
	var category := String(action["id"]).trim_prefix("auto_settle:")
	var box := PanelContainer.new()
	var style := HudKit.box(Color(GOLD, 0.12), Color(GOLD, 0.85), 0, 6)
	style.content_margin_left = 10
	style.content_margin_right = 10
	style.content_margin_top = 8
	style.content_margin_bottom = 8
	style.shadow_color = Color(GOLD, 0.22)
	style.shadow_size = 12
	box.add_theme_stylebox_override("panel", style)
	var flow := HFlowContainer.new()
	flow.add_theme_constant_override("h_separation", 12)
	flow.add_theme_constant_override("v_separation", 8)
	var question := HudKit.label(String(action.get("label", "")) + "?", HudKit.body_bold_font, 13, Color("f3e6c4"))
	question.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	question.custom_minimum_size.x = 220
	question.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	flow.add_child(question)
	var buttons := HudKit.row(8)
	for answer: String in ["Yes", "No"]:
		var button := HudKit.button(answer, answer == "Yes")
		button.custom_minimum_size.x = 64
		button.pressed.connect(func() -> void: _answer(box, action, category, answer == "Yes", on_yes))
		buttons.add_child(button)
	flow.add_child(buttons)
	box.add_child(flow)
	return box


static func _answer(box: Control, action: Dictionary, category: String, yes: bool, on_yes: Callable) -> void:
	if yes:
		on_yes.call()
	mark_asked(category)
	if not yes:
		_declined = category
		_declined_until = Time.get_ticks_msec() + HIGHLIGHT_MS
	var parent := box.get_parent()
	if parent == null:
		return
	# The box shows the live pref once the server's PLAYER_UPDATE lands; until
	# then the checkbox keeps the value the tile was drawn with.
	var swapped := action.duplicate()
	swapped.erase("ask")
	var replacement := K.checkbox(swapped, on_yes)
	parent.add_child(replacement)
	parent.move_child(replacement, box.get_index())
	box.queue_free()


## .tile-auto-settle-option.is-highlighted: gold frame and "Change anytime".
static func highlight(check: Control) -> Control:
	var frame := PanelContainer.new()
	var style := HudKit.box(Color(GOLD, 0.1), Color(GOLD, 0.85), 0, 6)
	style.content_margin_left = 8
	style.content_margin_right = 8
	style.content_margin_top = 6
	style.content_margin_bottom = 6
	frame.add_theme_stylebox_override("panel", style)
	var row := HudKit.row(8)
	check.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(check)
	row.add_child(HudKit.label("Change anytime", HudKit.body_bold_font, 11, Color(GOLD, 0.95)))
	frame.add_child(row)
	return frame
