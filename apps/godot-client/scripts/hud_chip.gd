class_name HudChip
extends PanelContainer
## One chip of the HUD's resource bar (client-hud-v2-resource-bar.ts,
## client-hud-v2.css .hud-v2-chip): desktop "Coin 1 +10.0/day" on a 34px
## chip; on a phone (client-hud-v2-compact.css) an equal cell of the ribbon
## with the icon (or the word) over the value and "free" under it.

signal pressed(key: String)

var key := ""
var _wide := HudKit.row(7)
var _name := HudKit.mono("", HudKit.MUTED, 11)
var _value := HudKit.label("", HudKit.mono_bold_font, 13, HudKit.TEXT)
var _unit := HudKit.label("", HudKit.mono_bold_font, 10, HudKit.TEXT)
var _rate := HudKit.mono("", HudKit.GREEN, 11)
var _tall := HudKit.column(3)
var _tall_head: Control
var _tall_value := HudKit.label("", HudKit.mono_bold_font, 13, HudKit.TEXT)
var _tall_unit := HudKit.label("", HudKit.mono_bold_font, 8, HudKit.TEXT)
var _compact := false
var _hover := false
var _first := false


## `icon` is the phone's 15px picture (res://icons file), "" to show the word.
func setup(chip_key: String, word: String, icon: String) -> HudChip:
	key = chip_key
	_name.text = word
	mouse_filter = Control.MOUSE_FILTER_STOP
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	_wide.alignment = BoxContainer.ALIGNMENT_CENTER
	_unit.add_theme_font_size_override("font_size", 10)
	var amount := HudKit.row(0)
	amount.mouse_filter = Control.MOUSE_FILTER_IGNORE
	amount.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	for node: Control in [_name, amount, _rate]:
		node.mouse_filter = Control.MOUSE_FILTER_IGNORE
		node.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		_wide.add_child(node)
	for node: Control in [_value, _unit]:
		node.mouse_filter = Control.MOUSE_FILTER_IGNORE
		node.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		amount.add_child(node)
	_wide.add_theme_constant_override("separation", 7)
	_unit.visible = false
	_rate.visible = false
	_wide.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_wide)
	_tall.alignment = BoxContainer.ALIGNMENT_CENTER
	_tall.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if icon != "":
		_tall_head = HudKit.icon(icon, 15)
	else:
		_tall_head = HudKit.label(word, HudKit.sans_font(), 10, HudKit.TAN)
		(_tall_head as Label).horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	for node: Control in [_tall_head, _tall_value, _tall_unit]:
		node.mouse_filter = Control.MOUSE_FILTER_IGNORE
		node.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
		_tall.add_child(node)
	_tall_value.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_tall_unit.visible = false
	_tall.visible = false
	add_child(_tall)
	mouse_entered.connect(func() -> void:
		_hover = true
		_style())
	mouse_exited.connect(func() -> void:
		_hover = false
		_style())
	gui_input.connect(func(event: InputEvent) -> void:
		if (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed):
			accept_event()
			pressed.emit(key))
	_style()
	return self


## Value, its colour, an optional unit ("free"/"short") and coin's rate line.
func show_value(value: String, tint := HudKit.TEXT, unit := "", rate := "", rate_tint := HudKit.GREEN) -> void:
	_value.text = value
	_tall_value.text = value
	_value.add_theme_color_override("font_color", tint)
	_tall_value.add_theme_color_override("font_color", tint)
	_unit.text = unit
	_tall_unit.text = unit.strip_edges()
	_unit.visible = unit != ""
	_tall_unit.visible = unit != ""
	for node: Label in [_unit, _tall_unit]:
		node.add_theme_color_override("font_color", Color(tint, 0.8))
	_rate.text = rate
	_rate.add_theme_color_override("font_color", rate_tint)
	_rate.visible = rate != "" and not _compact


func set_compact(phone: bool, first := false) -> void:
	_compact = phone
	_first = first
	_wide.visible = not phone
	_tall.visible = phone
	_rate.visible = _rate.text != "" and not phone
	size_flags_horizontal = Control.SIZE_EXPAND_FILL if phone else Control.SIZE_FILL
	size_flags_vertical = Control.SIZE_FILL if phone else Control.SIZE_SHRINK_CENTER
	custom_minimum_size = Vector2(0, 44 if phone else 34)
	_style()


func _style() -> void:
	var style: StyleBoxFlat
	if _compact:
		style = HudKit.box(HudKit.CHIP if _hover else Color.TRANSPARENT, HudKit.LINE, 0)
		style.set_border_width_all(0)
		style.border_width_right = 1
		if _first:
			style.corner_radius_top_left = 7
			style.corner_radius_bottom_left = 7
	else:
		style = HudKit.box(HudKit.CHIP, HudKit.GOLD if _hover else HudKit.LINE, 0)
		style.content_margin_left = 11
		style.content_margin_right = 11
	add_theme_stylebox_override("panel", style)
