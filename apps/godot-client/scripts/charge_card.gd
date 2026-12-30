class_name ChargeCard
extends RefCounted
## One House Charge card as the deck shows it, with the CSS values of
## client-house-charge-cards.css, client-house-charges-deck.css and
## -deck-motion.css (client-house-charges-deck.ts): a #0f0d0a case (9 px, 14 px
## corners) round a kind-coloured frame (6 px, gap 6) holding the parchment
## title bar with difficulty pips, the 16:7 emblem window (3:1 on desktop), the
## kind and reward bar, the parchment text and the Keep and Show on map buttons.
## A kept card has a gold ring (green when held), a card set aside dims its
## bars, art and text. On desktop the card is 2:3 and its text scrolls.

const INK := Color("2a2116")
const INK_DARK := Color("3d2d16")
const FLAVOUR := Color("5b4a33")
const STATUS := Color("5e4d33")
const CASE := Color("0f0d0a")
const BRASS_300 := Color("d9ad52")

static var _semibold: FontFile = load("res://fonts/spectral-latin-600-normal.woff2")
static var _italic: FontFile = load("res://fonts/spectral-latin-400-italic.woff2")
static var _title_semibold: FontFile = load("res://fonts/cinzel-latin-600-normal.woff2")


## `opts`: width (card width), desktop, height (desktop card height), choosing, ticked.
static func build(st: ChargeState, charge: Dictionary, opts: Dictionary, on_pick: Callable, on_show: Callable) -> Control:
	var kind := String(charge["kind"])
	var tones := ChargeArt.frame(kind)
	var choosing: bool = opts["choosing"]
	var ticked: bool = opts["ticked"]
	var kept: bool = ticked if choosing else charge["kept"] == true
	var held: bool = kept and charge["kept"] == true and charge["held"] == true
	var broken: bool = kept and charge["kept"] == true and charge["held"] != true and charge.get("lostAt") != null
	var desktop: bool = opts["desktop"]
	var width: float = opts["width"]
	var case := PanelContainer.new()
	var ring := Color("5fa553") if held else BRASS_300
	var case_box := FlowGradientBox.make(CASE, CASE, ring if kept else Color(0, 0, 0, 0), 14.0, 9.0, 9.0)
	case_box.border_width = 2.0 if kept else 0.0
	case_box.shadow = Color(ring.r, ring.g, ring.b, 0.5) if kept else Color(0, 0, 0, 0.55 if desktop else 0.0)
	case_box.shadow_size = 14.0 if kept else (16.0 if desktop else 0.0)
	case_box.shadow_offset = Vector2(0, 10)
	case.add_theme_stylebox_override("panel", case_box)
	case.custom_minimum_size = Vector2(width, float(opts.get("height", 0.0)))
	case.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	case.mouse_filter = Control.MOUSE_FILTER_PASS
	var frame := PanelContainer.new()
	var frame_box := ChargeFrame.make(tones, 6.0)
	frame.add_theme_stylebox_override("panel", frame_box)
	frame.size_flags_vertical = Control.SIZE_EXPAND_FILL
	frame.mouse_filter = Control.MOUSE_FILTER_PASS
	case.add_child(frame)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 6)
	column.mouse_filter = Control.MOUSE_FILTER_PASS
	frame.add_child(column)
	var inner := width - 2.0 * (9.0 + 6.0)
	var dim := Color(1, 1, 1, 1.0 if kept or not choosing else 0.6)
	var title := _title_bar(charge, width)
	title.modulate = dim
	column.add_child(title)
	var art := _art(kind, inner, 3.0 if desktop else 16.0 / 7.0, held, broken)
	art.modulate = dim
	column.add_child(art)
	var kind_bar := _kind_bar(charge, kept)
	kind_bar.modulate = dim
	column.add_child(kind_bar)
	var text := _text_panel(st, charge, choosing, ticked, desktop)
	text.modulate = dim
	text.mouse_filter = Control.MOUSE_FILTER_PASS
	column.add_child(text)
	column.add_child(_buttons(st, charge, opts, on_pick, on_show, tones))
	if choosing:
		_tap_keeps(case, on_pick)
	return case


## The whole card keeps it too: on a small phone the Keep button is below the screen. A drag still scrolls.
static func _tap_keeps(case: Control, on_pick: Callable) -> void:
	var pressed_at := [Vector2.INF]
	case.gui_input.connect(func(event: InputEvent) -> void:
		var press := event as InputEventMouseButton
		if press == null or press.button_index != MOUSE_BUTTON_LEFT:
			return
		if press.pressed:
			pressed_at[0] = press.global_position
		elif press.global_position.distance_to(pressed_at[0]) < 12.0:
			on_pick.call())


static func _bar(pad_x: float, pad_y: float) -> PanelContainer:
	var bar := PanelContainer.new()
	bar.add_theme_stylebox_override("panel", ChargeArt.bar_box(pad_x, pad_y))
	bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return bar


static func _label(text: String, font: Font, size: int, color: Color) -> Label:
	var label := HudKit.label(text, font, size, color)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


static func _title_bar(charge: Dictionary, width: float) -> Control:
	var bar := _bar(9.0, 6.0)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 6)
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	# .hc-name: clamp(15px, 4.6cqi, 19px) of the card's width.
	var name := _label(String(charge["title"]), HudKit.title_font, int(clampf(0.046 * (width - 18.0), 15.0, 19.0)), INK)
	name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	name.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	name.custom_minimum_size.x = 40
	row.add_child(name)
	var pips := _label("◆".repeat(ChargeText.pips(charge)), HudKit.body_font, 14, Color("b48a33"))
	pips.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	pips.tooltip_text = "Difficulty %d of 4" % ChargeText.pips(charge)
	row.add_child(pips)
	bar.add_child(row)
	return bar


static func _art(kind: String, art_w: float, aspect: float, held: bool, broken: bool) -> Control:
	var height := floorf(art_w / aspect)
	var holder := Control.new()
	holder.custom_minimum_size = Vector2(art_w, height)
	holder.clip_contents = true
	holder.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var back := TextureRect.new()
	back.texture = ChargeArt.backdrop()
	back.stretch_mode = TextureRect.STRETCH_SCALE
	back.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	back.set_anchors_preset(Control.PRESET_FULL_RECT)
	back.mouse_filter = Control.MOUSE_FILTER_IGNORE
	holder.add_child(back)
	# .hc-art-svg: 92% of the window, centred.
	var emblem := TextureRect.new()
	emblem.texture = ChargeArt.emblem(kind)
	emblem.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	emblem.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	emblem.set_anchors_preset(Control.PRESET_FULL_RECT)
	emblem.anchor_left = 0.04
	emblem.anchor_right = 0.96
	emblem.anchor_top = 0.04
	emblem.anchor_bottom = 0.96
	emblem.mouse_filter = Control.MOUSE_FILTER_IGNORE
	holder.add_child(emblem)
	var edge := Panel.new()
	var box := StyleBoxFlat.new()
	box.bg_color = Color(0, 0, 0, 0)
	box.border_color = Color(0, 0, 0, 0.6)
	box.set_border_width_all(2)
	box.set_corner_radius_all(3)
	edge.add_theme_stylebox_override("panel", box)
	edge.set_anchors_preset(Control.PRESET_FULL_RECT)
	edge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	holder.add_child(edge)
	if held or broken:
		holder.add_child(_stamp("✓ Held" if held else "Broken", Color("2f6b2a") if held else Color("9c3a22"), art_w))
	return holder


## .hcd-stamp: parchment label, 2 px edge in its colour, tilted -6 degrees, 8 px from the top right.
static func _stamp(text: String, color: Color, art_w: float) -> Control:
	var stamp := PanelContainer.new()
	var box := FlowGradientBox.make(Color(0.949, 0.91, 0.827, 0.92), Color(0.949, 0.91, 0.827, 0.92), color, 6.0, 12.0, 5.0)
	box.border_width = 2.0
	box.shadow = Color(0, 0, 0, 0.45)
	box.shadow_size = 4.0
	stamp.add_theme_stylebox_override("panel", box)
	stamp.add_child(_label(text.to_upper(), HudKit.title_font, 15, color))
	stamp.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var text_size := HudKit.title_font.get_string_size(text.to_upper(), HORIZONTAL_ALIGNMENT_LEFT, -1, 15)
	stamp.size = Vector2(text_size.x + 28.0, text_size.y + 10.0)
	stamp.position = Vector2(art_w - stamp.size.x - 8.0, 8.0)
	stamp.pivot_offset = stamp.size * 0.5
	stamp.rotation = deg_to_rad(-6.0)
	return stamp


static func _kind_bar(charge: Dictionary, kept: bool) -> Control:
	var bar := _bar(9.0, 6.0)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 6)
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var left := _label(String(ChargeText.KIND_LABEL.get(String(charge["kind"]), "")), _title_semibold, 12, INK)
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	left.custom_minimum_size.x = 40
	row.add_child(left)
	var tone := INK_DARK
	if charge["rarity"] == "RARE":
		tone = Color("7a5410")
	elif charge["rarity"] == "MYTHIC":
		tone = Color("9c3a14")
	var reward := "✦ " + String(ChargeText.RARITY_LABEL.get(String(charge["rarity"]), ""))
	if kept:
		reward += " · +%d Domain" % ChargeText.domain(charge)
	var right := _label(reward, _semibold, 12, tone)
	right.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(right)
	bar.add_child(row)
	return bar


static func _text_panel(st: ChargeState, charge: Dictionary, choosing: bool, ticked: bool, desktop: bool) -> Control:
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", ChargeArt.text_box(11.0, 9.0))
	panel.size_flags_vertical = Control.SIZE_EXPAND_FILL
	panel.clip_contents = true
	panel.mouse_filter = Control.MOUSE_FILTER_PASS
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 8)
	column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	column.mouse_filter = Control.MOUSE_FILTER_PASS
	var size := 14 if desktop else 15
	column.add_child(_wrap(ChargeText.objective(charge), HudKit.body_regular_font, size, INK))
	var progress := ChargeText.progress(charge)
	if progress != "":
		column.add_child(_wrap("◇ " + progress, _semibold, size, INK_DARK))
	var hint := ChargeGuide.correction_hint(st, charge)
	if hint == "":
		hint = ChargeGuide.unscouted_hint(st, charge)
	if hint == "":
		hint = ChargeRoadGap.hint(st, charge)
	if hint != "" and charge["held"] != true:
		column.add_child(_wrap("◇ " + hint, _italic, size, INK_DARK))
	var tip := ChargeText.garrison_tip(charge)
	if tip != "" and not choosing:
		column.add_child(_wrap("◇ " + tip, _semibold, size, INK_DARK))
	var status := _status(charge, choosing, ticked)
	if status != null:
		column.add_child(status)
	var rule := ColorRect.new()
	rule.color = Color(0.353, 0.275, 0.157, 0.25)
	rule.custom_minimum_size = Vector2(0, 1)
	rule.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_child(rule)
	var letter := ChargeLetters.letter(charge)
	if letter != "":
		column.add_child(_wrap("“%s”" % letter, _italic, 13 if desktop else 14, FLAVOUR))
	if desktop:
		var scroll := ScrollContainer.new()
		scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
		scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
		HudKit.thin_scrollbar(scroll.get_v_scroll_bar())
		scroll.add_child(column)
		panel.add_child(scroll)
	else:
		panel.add_child(column)
	return panel


static func _status(charge: Dictionary, choosing: bool, ticked: bool) -> Label:
	if choosing and ticked != (charge["kept"] == true):
		return _wrap("Will be kept" if ticked else "Will be dropped", _italic, 13, Color("8a5a2b"))
	var status := ChargeText.held_status(charge)
	if status["kind"] == "held":
		return _wrap(String(status["text"]), _semibold, 13, Color("2f6b2a"))
	if charge["kept"] != true:
		return null
	return _wrap(String(status["text"]), _semibold if status["kind"] == "lost" else HudKit.body_regular_font, 13, Color("9c3a22") if status["kind"] == "lost" else STATUS)


static func _wrap(text: String, font: Font, size: int, color: Color) -> Label:
	var label := _label(text, font, size, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.custom_minimum_size.x = 40
	label.add_theme_constant_override("line_spacing", -3)
	label.mouse_filter = Control.MOUSE_FILTER_PASS
	return label


static func _buttons(st: ChargeState, charge: Dictionary, opts: Dictionary, on_pick: Callable, on_show: Callable, tones: Array) -> Control:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	if opts["choosing"]:
		var ticked: bool = opts["ticked"]
		var keep := _button("✦ Kept" if ticked else "Tap to keep", Color("e0bd6a") if ticked else Color("1b140c"), Color("a8812f") if ticked else Color("1b140c"), BRASS_300, Color("21170a") if ticked else Color("f0cf82"), true, on_pick)
		keep.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(keep)
	var focused := st.focus_id == String(charge["id"])
	var fill: Color = tones[2] if focused else Color("1b140c")
	var show := _button("Hide on map" if focused else "Show on map", fill, fill, tones[1], Color("f2e8d3"), false, on_show)
	show.size_flags_horizontal = Control.SIZE_EXPAND_FILL if not opts["choosing"] else Control.SIZE_SHRINK_END
	row.add_child(show)
	return row


## .hcd-keep / .hcd-map: 44 px high, 9 px corners.
static func _button(text: String, top: Color, bottom: Color, edge: Color, ink: Color, display: bool, on_press: Callable) -> Button:
	var button := Button.new()
	button.text = text.to_upper() if display else text
	button.focus_mode = Control.FOCUS_NONE
	button.custom_minimum_size = Vector2(0, 44)
	button.add_theme_font_override("font", HudKit.title_font if display else _semibold)
	button.add_theme_font_size_override("font_size", 14)
	for state in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		button.add_theme_color_override(state, ink)
	for state in ["normal", "hover", "pressed", "focus"]:
		button.add_theme_stylebox_override(state, FlowGradientBox.make(top, bottom, edge, 9.0, 14.0, 6.0))
	button.pressed.connect(on_press)
	return button
