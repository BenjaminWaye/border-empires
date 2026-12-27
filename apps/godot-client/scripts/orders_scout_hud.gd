class_name OrdersScoutHud
extends Node
## The scout drone's flight pill and landing report card (client-scout-drone-hud.ts
## and .css). The pill shows the drone in the air with the time until it is
## back (tap: frame the drone), or in the first days offers it ("Explore 3/8",
## tap: open a plan), greyed with "next in …" while every charge is out. The
## card shows what the flight found as icons with counts; a chip with places
## steps the camera through them.

const FLIGHT_TEXT := Color("dff8ff")
const READY_TEXT := Color("ffe7a6")
const EMPTY_TEXT := Color("c9c9c9")
const CYAN := Color("6fe3ff")
const AMBER := Color("ffd479")
const WARN := Color("ffb38a")
const CHIP_LABEL := Color(0.965, 0.894, 0.706, 0.8)
const LINE := Color(0.847, 0.698, 0.353)

var scout: OrdersScout
var _pill := Button.new()
var _pill_row := HBoxContainer.new()
var _pill_drone: TextureRect
var _pill_word := Label.new()
var _pill_time := Label.new()
var _pill_mode := ""
var _card := PanelContainer.new()
var _finds := HFlowContainer.new()
var _card_at := -1.0
var _shown_pill := ""
## The pill's "+1" after a town gives back a charge (sdp-gain), from `_gain_at`.
var _gain := PanelContainer.new()
var _gain_at := -1.0
## "+1 drone · Town found" (#scout-refill-notice).
var _notice := PanelContainer.new()
var _notice_text := Label.new()
var _notice_shown := ""
## The Tiles chip's count-up: its label, target and start (ticks ms).
var _count_label: Label
var _count_target := 0
var _count_start := 0


func setup(owner_scout: OrdersScout) -> void:
	scout = owner_scout
	var hud: Hud = scout.select.hud
	_pill.visible = false
	_pill.focus_mode = Control.FOCUS_NONE
	_pill.custom_minimum_size.y = 44
	_pill.pressed.connect(func() -> void: scout.pill_pressed())
	_pill_row.add_theme_constant_override("separation", 8)
	_pill_row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_pill_drone = OrdersScoutIcons.node("drone", CYAN, 26)
	_pill_drone.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_pill_row.add_child(_pill_drone)
	_pill_word = HudKit.label("Explore", HudKit.title_font, 15, READY_TEXT)
	HudKit.track(_pill_word, 0.6)
	_pill_time = HudKit.label("", HudKit.mono_bold_font, 15, FLIGHT_TEXT)
	for label: Label in [_pill_word, _pill_time]:
		label.mouse_filter = Control.MOUSE_FILTER_IGNORE
		label.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		_pill_row.add_child(label)
	_pill.add_child(_pill_row)
	hud.add_child(_pill)
	hud.blockers.append(_pill)
	_gain.add_theme_stylebox_override("panel", _chip_box(Color(0.949, 0.776, 0.42, 0.9), Color(0.188, 0.141, 0.071, 0.97), 7, 3))
	_gain.add_child(HudKit.label("+1", HudKit.mono_bold_font, 13, READY_TEXT))
	_gain.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_gain.visible = false
	_gain.z_index = 41
	hud.add_child(_gain)
	var notice_style := FlowGradientBox.make(Color(0.188, 0.141, 0.071, 0.95), Color(0.094, 0.067, 0.035, 0.97), Color(0.949, 0.776, 0.42, 0.85), 999.0, 14.0, 8.0)
	_notice.add_theme_stylebox_override("panel", notice_style)
	_notice_text = HudKit.label("", HudKit.mono_bold_font, 14, READY_TEXT)
	_notice.add_child(_notice_text)
	_notice.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_notice.visible = false
	_notice.z_index = 41
	hud.add_child(_notice)
	_card.visible = false
	_card.z_index = 42
	var style := FlowGradientBox.make(Color(0.188, 0.141, 0.071, 0.97), Color(0.094, 0.067, 0.035, 0.98), Color(0.949, 0.776, 0.42, 0.85), 18.0)
	style.content_margin_left = 12
	style.content_margin_right = 10
	style.content_margin_top = 10
	style.content_margin_bottom = 10
	style.shadow = Color(0.949, 0.776, 0.42, 0.35)
	style.shadow_size = 26.0
	_card.add_theme_stylebox_override("panel", style)
	hud.add_child(_card)
	hud.blockers.append(_card)


# ---- the pill ---------------------------------------------------------------

func hide_pill() -> void:
	_pill.visible = false
	_gain.visible = false
	_pill_mode = ""


## mode "flight", "ready" or "empty"; text is the clock, the count, or "next in …".
func _chip_box(edge: Color, fill: Color, pad_x: int, pad_y: int) -> StyleBoxFlat:
	var box := HudKit.box(fill, edge, 0, 999)
	box.content_margin_left = pad_x
	box.content_margin_right = pad_x
	box.content_margin_top = pad_y
	box.content_margin_bottom = pad_y
	return box


## The refill notice: a brass chip just above the bottom slot, never taking taps.
func show_notice(text: String) -> void:
	if text == "":
		_notice.visible = false
		_notice_shown = ""
		return
	if text != _notice_shown:
		_notice_shown = text
		_notice_text.text = text
		_notice.reset_size()
		_notice.set_meta("in", Time.get_ticks_msec())
	_notice.visible = true
	var view := _notice.get_viewport_rect().size
	var rise := clampf((Time.get_ticks_msec() - int(_notice.get_meta("in", 0))) / 220.0, 0.0, 1.0)
	_notice.modulate.a = rise
	_notice.position = Vector2((view.x - _notice.size.x) * 0.5, view.y - 18.0 - 64.0 - _notice.size.y + 8.0 * (1.0 - rise))


## mode "flight", "ready" or "empty"; text is the clock, the count, or
## "next in …"; `gain_at` starts the "+1" (server ms), or -1.
func show_pill(mode: String, text: String, gain_at := -1.0) -> void:
	if gain_at >= 0.0 and gain_at != _gain_at:
		_gain_at = gain_at
		_gain.set_meta("start", Time.get_ticks_msec())
	var phone := scout.select.phone()
	var key := "%s|%s|%s" % [mode, text, phone]
	_pill.visible = true
	_pill_mode = mode
	if key == _shown_pill:
		return
	_shown_pill = key
	var ink := {"flight": FLIGHT_TEXT, "ready": READY_TEXT, "empty": EMPTY_TEXT}[mode] as Color
	var drone := {"flight": CYAN, "ready": AMBER, "empty": Color("9a9a9a")}[mode] as Color
	var top := {"flight": Color(0.055, 0.157, 0.212, 0.95), "ready": Color(0.188, 0.141, 0.071, 0.95), "empty": Color(0.141, 0.141, 0.149, 0.95)}[mode] as Color
	var bottom := {"flight": Color(0.031, 0.086, 0.122, 0.97), "ready": Color(0.094, 0.067, 0.035, 0.97), "empty": Color(0.078, 0.078, 0.086, 0.97)}[mode] as Color
	var edge := {"flight": Color(0.486, 0.886, 1.0, 0.7), "ready": Color(0.949, 0.776, 0.42, 0.85), "empty": Color(0.667, 0.667, 0.667, 0.5)}[mode] as Color
	var style := FlowGradientBox.make(top, bottom, edge, 999.0, 0.0, 0.0)
	style.content_margin_left = 10
	style.content_margin_right = 16
	style.shadow = Color(0.31, 0.847, 1.0, 0.35) if mode == "flight" else (Color(0.949, 0.776, 0.42, 0.45) if mode == "ready" else Color(0, 0, 0, 0.45))
	style.shadow_size = 14.0 if mode != "empty" else 20.0
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		_pill.add_theme_stylebox_override(state, style)
	_pill.add_theme_stylebox_override("focus", StyleBoxEmpty.new())
	_pill.disabled = mode == "empty"
	_pill.mouse_default_cursor_shape = Control.CURSOR_ARROW if mode == "empty" else Control.CURSOR_POINTING_HAND
	_pill_drone.texture = OrdersScoutIcons.texture("drone", drone, 26)
	_pill_word.visible = mode != "flight"
	_pill_word.add_theme_color_override("font_color", ink)
	_pill_time.text = text
	_pill_time.add_theme_font_size_override("font_size", 15 if mode == "flight" else 13)
	_pill_time.add_theme_color_override("font_color", Color(ink, 1.0 if mode == "flight" else (0.75 if mode == "ready" else 0.8)))
	_pill_row.reset_size()
	var width := _pill_row.get_combined_minimum_size().x + 26.0
	_pill.size = Vector2(width, 44)
	_pill_row.position = Vector2(10, (44 - _pill_row.get_combined_minimum_size().y) * 0.5)
	_layout_pill()


func _layout_pill() -> void:
	var view := _pill.get_viewport_rect().size
	# The offer sits under sheets and screens; the flight pill over the map.
	_pill.z_index = 25 if _pill_mode != "flight" else 40
	if scout.select.phone():
		var up := 66.0 if _pill_mode != "flight" else 10.0
		_pill.position = Vector2(8, view.y - scout.select.hud.nav_inset() - up - 44.0)
	else:
		_pill.position = Vector2((view.x - _pill.size.x) * 0.5, view.y - 18.0 - 44.0)


# ---- the report card ------------------------------------------------------

func hide_card() -> void:
	_card.visible = false
	_card_at = -1.0


## Builds the card once per report (its `at`), then keeps it placed.
func show_card(report: Dictionary, chips: Array) -> void:
	_card.visible = true
	if float(report.get("at", 0)) != _card_at:
		_card_at = float(report.get("at", 0))
		_build(report, chips)
	_layout_card()


func _build(report: Dictionary, chips: Array) -> void:
	OrdersSelectKit.clear(_card)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	var drone := OrdersScoutIcons.node("drone", CYAN, 30)
	drone.size_flags_vertical = Control.SIZE_SHRINK_BEGIN if scout.select.phone() else Control.SIZE_SHRINK_CENTER
	row.add_child(drone)
	_finds = HFlowContainer.new()
	_finds.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var phone := scout.select.phone()
	_finds.add_theme_constant_override("h_separation", 14 if phone else 10)
	_finds.add_theme_constant_override("v_separation", 8 if phone else 6)
	if chips.is_empty():
		_finds.add_child(HudKit.label("Nothing new", HudKit.body_bold_font, 14, Color(0.965, 0.894, 0.706, 0.75)))
	for chip: Dictionary in chips:
		_finds.add_child(_chip(chip))
	if String(report.get("blockedBy", "")) != "":
		_finds.add_child(HudKit.label("⟲ Turned back · %s border" % scout.name_of(String(report["blockedBy"])), HudKit.body_bold_font, 14, WARN))
	row.add_child(_finds)
	var close := Button.new()
	close.text = "✕"
	close.focus_mode = Control.FOCUS_NONE
	close.custom_minimum_size = Vector2(34, 34)
	close.size_flags_vertical = Control.SIZE_SHRINK_BEGIN if phone else Control.SIZE_SHRINK_CENTER
	close.add_theme_font_override("font", HudKit.sans_font())
	close.add_theme_font_size_override("font_size", 15)
	for state: String in ["normal", "hover", "pressed"]:
		close.add_theme_stylebox_override(state, HudKit.box(Color(1, 1, 1, 0.04), Color(LINE, 0.45), 0, 999))
	close.add_theme_stylebox_override("focus", StyleBoxEmpty.new())
	for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		close.add_theme_color_override(state, Color("e9d6a8"))
	close.pressed.connect(func() -> void: scout.close_report())
	row.add_child(close)
	_card.add_child(row)


## One find: icon and count over a one-word label; a button when it has places.
func _chip(chip: Dictionary) -> Control:
	var ink := WARN if String(chip.get("tone", "")) == "warn" else READY_TEXT
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 2)
	column.alignment = BoxContainer.ALIGNMENT_CENTER
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var top := HBoxContainer.new()
	top.add_theme_constant_override("separation", 4)
	top.alignment = BoxContainer.ALIGNMENT_CENTER
	top.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var art: TextureRect = OrdersScoutIcons.deposit(String(chip.get("resource", "")), 24) if String(chip["kind"]) == "resource-icon" else null
	top.add_child(art if art != null else OrdersScoutIcons.node("resource" if String(chip["kind"]) == "resource-icon" else String(chip["kind"]), ink, 24))
	var count := HudKit.label(("+" if String(chip["kind"]) in ["explored", "coin"] else "") + str(int(chip["count"])), HudKit.mono_bold_font, 18, ink)
	top.add_child(count)
	if String(chip["kind"]) == "explored":
		_count_label = count
		_count_target = int(chip["count"])
		_count_start = Time.get_ticks_msec()
		count.text = "+0"
	column.add_child(top)
	var label := HudKit.label(String(chip["label"]), HudKit.body_bold_font, 11, CHIP_LABEL)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(label)
	if int(chip.get("paid", 0)) > 0:
		column.add_child(HudKit.label(scout.refill_label(int(chip["paid"])), HudKit.mono_bold_font, 11, AMBER))
	for node: Control in column.find_children("*", "Control", true, false):
		node.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if not bool(chip.get("framable", false)):
		return column
	# button.srs-chip: the label underlined (dotted), a soft fill on hover.
	var underline := ColorRect.new()
	underline.color = Color(0.965, 0.894, 0.706, 0.6)
	underline.custom_minimum_size = Vector2(0, 1)
	underline.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_child(underline)
	var button := Button.new()
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.add_theme_stylebox_override("normal", StyleBoxEmpty.new())
	button.add_theme_stylebox_override("focus", StyleBoxEmpty.new())
	for state: String in ["hover", "pressed"]:
		button.add_theme_stylebox_override(state, HudKit.box(Color(1.0, 0.906, 0.651, 0.1), Color.TRANSPARENT, 0, 8))
	button.add_child(column)
	button.custom_minimum_size = column.get_combined_minimum_size()
	button.pressed.connect(func() -> void: scout.frame_chip(chip))
	return button


## Desktop: centred 18px up, at most the width less 24px; with the tile sheet
## open it moves to the top. Phone: across the width, above the tab bar.
func _layout_card() -> void:
	var view := _card.get_viewport_rect().size
	var tile_open := scout.tile_sheet_open()
	if scout.select.phone():
		var width := view.x - 24.0
		_finds.custom_minimum_size.x = 0
		_card.custom_minimum_size.x = width
		_card.reset_size()
		var y := 80.0 if tile_open else view.y - scout.select.hud.nav_inset() - 102.0 - _card.size.y
		_card.position = Vector2(12, y)
		return
	# A flex row that wraps: the finds take their natural width, up to the
	# card's max-width (100vw - 24px) less the drone, the close and the padding.
	var natural := 0.0
	var gap := float(_finds.get_theme_constant("h_separation"))
	for child: Control in _finds.get_children():
		natural += child.get_combined_minimum_size().x + gap
	_finds.custom_minimum_size.x = minf(maxf(0.0, natural - gap), view.x - 24.0 - 22.0 - 30.0 - 34.0 - 20.0)
	_card.custom_minimum_size.x = 0
	_card.reset_size()
	var top := 80.0 if tile_open else view.y - 18.0 - _card.size.y
	_card.position = Vector2((view.x - _card.size.x) * 0.5, top)


## The "+1" over the pill (sdp-gain, 1.4 s) and the Tiles count-up (cubic
## ease-out over 0.9 s after 0.25 s).
func _process(_delta: float) -> void:
	var ms := Time.get_ticks_msec()
	if is_instance_valid(_count_label) and _count_label.is_visible_in_tree():
		var t := clampf((ms - _count_start - 250) / 900.0, 0.0, 1.0)
		_count_label.text = "+%d" % roundi(_count_target * (1.0 - pow(1.0 - t, 3.0)))
		if t >= 1.0:
			_count_label = null
	var since := (ms - int(_gain.get_meta("start", -100000))) / 1400.0
	if not _pill.visible or since < 0.0 or since >= 1.0:
		_gain.visible = false
		return
	_gain.visible = true
	_gain.reset_size()
	var lift := 0.0
	var grow := 1.0
	var alpha := 1.0
	if since < 0.15:
		alpha = since / 0.15
		lift = 6.0 * (1.0 - alpha)
		grow = 0.8 + 0.35 * alpha
	elif since < 0.3:
		grow = 1.15 - 0.15 * (since - 0.15) / 0.15
	elif since < 0.8:
		lift = -4.0 * (since - 0.3) / 0.5
	else:
		lift = -4.0 - 4.0 * (since - 0.8) / 0.2
		alpha = 1.0 - (since - 0.8) / 0.2
	_gain.modulate.a = alpha
	_gain.pivot_offset = _gain.size * 0.5
	_gain.scale = Vector2.ONE * grow
	_gain.position = _pill.position + Vector2(_pill.size.x + 6.0 - _gain.size.x, -10.0 + lift)
