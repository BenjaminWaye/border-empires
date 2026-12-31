class_name HudScreenManifestDetail
extends RefCounted
## The Manifest screen's legend (.v2m-legend) and the detail panel for the
## picked Manifest (.v2m-detail, manifestDetailHtml): name, what it unlocks,
## where those are built, what it requires and the Commission button.

const INK := Color(0.059, 0.051, 0.039, 0.96)
const BUTTON_INK := Color(0.071, 0.059, 0.043)


class Drawn extends Control:
	var paint: Callable

	func _draw() -> void:
		paint.call(self)


static func drawn(size: Vector2, paint: Callable) -> Drawn:
	var node := Drawn.new()
	node.paint = paint
	node.custom_minimum_size = size
	node.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return node


static func legend() -> Control:
	return drawn(Vector2(0, 32), func(canvas: Control) -> void:
		var x := 4.0
		for item: Array in [["owned", "Commissioned"], ["available", "Available"], ["locked", "Locked"]]:
			HudScreenManifestTree.pip(canvas, Vector2(x, 11), item[0])
			x += 15.0
			HudScreenManifestTree.text(canvas, HudKit.mono_font, 11, item[1], Rect2(x, 8, 200, 16), HudKit.TAN)
			x += HudKit.mono_font.get_string_size(item[1], HORIZONTAL_ALIGNMENT_LEFT, -1, 11).x + 14.0)


static func line(text: String, font: Font, color: Color) -> Label:
	var label := HudKit.label(text, font, 12, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.custom_minimum_size.x = 40
	label.add_theme_constant_override("line_spacing", 0)
	return label


static func panel(session: LiveSession, techs: Array, tech: Dictionary, owned: Array, choices: Array, gold: float, net_per_minute: float, pending: String, phone: bool, commission: Callable, go := Callable(), town := -1, sweep := Callable()) -> PanelContainer:
	var data := HudScreenManifestData
	var id := String(tech.get("id", ""))
	var state := data.state_of(tech, owned, choices)
	var box := PanelContainer.new()
	var style := HudKit.box(INK, HudKit.GILT, 0)
	style.content_margin_left = 12 if phone else 20
	style.content_margin_right = 12 if phone else 20
	style.content_margin_top = 10 if phone else 8
	style.content_margin_bottom = 10 if phone else 8
	box.add_theme_stylebox_override("panel", style)
	box.custom_minimum_size.y = 68

	var name := HudKit.column(4)
	name.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var heading := HudKit.label(String(tech.get("name", "")), HudKit.title_font, 17, HudKit.GOLD_HI)
	HudKit.track(heading, 1.02)
	heading.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	heading.custom_minimum_size.x = 40
	heading.add_theme_constant_override("line_spacing", 0)
	name.add_child(heading)
	var category := String(data.CATEGORY_NAME.get(String(tech.get("manifestCategory", "")), "Manifest"))
	name.add_child(HudKit.mono("%s · %s · Tier %s" % [category, data.lane_name(tech), data.roman(int(tech.get("tier", 0)))], HudKit.TAN, 12))

	var mid := HudKit.column(6)
	mid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	mid.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var unlocks := data.unlocks(tech)
	var slot_needs: Dictionary = {} if state == "owned" else data.slot_needs(session, unlocks)
	var chips := HFlowContainer.new()
	chips.add_theme_constant_override("h_separation", 6)
	chips.add_theme_constant_override("v_separation", 6)
	for unlock: Dictionary in unlocks:
		chips.add_child(_chip(unlock, String(slot_needs.get(unlock["key"], ""))))
	mid.add_child(chips)
	for unlock: Dictionary in unlocks:
		if slot_needs.has(unlock["key"]):
			mid.add_child(line(slot_needs[unlock["key"]], HudKit.mono_font, HudKit.AMBER))
	for unlock: Dictionary in unlocks:
		if unlock.get("gain") is String and unlock["gain"] != "":
			mid.add_child(line(unlock["gain"], HudKit.body_regular_font, HudKit.TEXT))
	for unlock: Dictionary in unlocks:
		if unlock.get("where") is String and unlock["where"] != "":
			mid.add_child(line(unlock["where"], HudKit.body_regular_font, HudKit.TAN))
	var parents := data.prereqs(tech)
	var locked_reason := String(tech.get("lockedReason", ""))
	var missing := locked_reason != "" or parents.any(func(parent: Variant) -> bool: return not (parent in owned))
	var requires := "No requirements"
	if locked_reason != "":
		requires = locked_reason
	elif not parents.is_empty():
		var names := PackedStringArray()
		for parent: Variant in parents:
			var parent_name := String(parent)
			for other: Dictionary in techs:
				if other.get("id") == parent:
					parent_name = String(other.get("name", parent))
			names.append(data.short_name(parent_name) + (" ✓" if parent in owned else ""))
		requires = "Requires " + " · ".join(names)
	mid.add_child(line(requires, HudKit.mono_font, HudKit.AMBER if missing else HudKit.TAN))
	var cost := float(data.needs(tech).get("gold", 0))
	var price := HudScreenBase.num(cost)
	if state == "available":
		var discount := data.discount_note(tech)
		if discount != "":
			mid.add_child(line("Price %s Coin (%s)" % [price, discount], HudKit.mono_font, HudKit.TAN))
		var short := data.coin_short(gold, cost, net_per_minute, session.now_ms())
		if short != "":
			mid.add_child(line(short, HudKit.mono_font, HudKit.TAN))
			if town >= 0 and go.is_valid():
				mid.add_child(_pointer(town, go))
		var fraction: Variant = data.needs(tech).get("goldDiscountFraction")
		var after := data.gold_cost(HudScreenManifestData.priced_count(data.needs(tech)) + HudScreenManifestData.count_after(owned, String(tech.get("id", ""))) - owned.size(), float(fraction) if (fraction is float or fraction is int) else 0.0)
		mid.add_child(line("Next after this: %s Coin" % HudScreenBase.num(after), HudKit.mono_font, HudKit.TAN))

	var button: Button
	if state == "owned" and sweep.is_valid() and unlocks.any(func(unlock: Dictionary) -> bool: return unlock["key"] == "survey_sweep"):
		button = _button("Survey Sweep ›", true, false)
		button.pressed.connect(sweep)
	elif state == "owned":
		button = _button("Commissioned", false, true)
	elif pending == id:
		button = _button("Commissioning…", true, true)
	elif state == "available":
		var can := data.affordable(tech, gold)
		button = _button("Commission · %s Coin" % price, true, not can)
		button.tooltip_text = "" if can else "Need %s Coin" % price
		button.pressed.connect(func() -> void: commission.call(id))
	else:
		button = _button("Locked", false, true)

	var grid: BoxContainer = HudKit.column(8) if phone else HudKit.row(20)
	if phone:
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	else:
		name.custom_minimum_size.x = 320
		button.custom_minimum_size.x = 260
		button.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	for part: Control in [name, mid, button]:
		grid.add_child(part)
	box.add_child(grid)
	return box


## .v2m-chip: the unlock's framed art and its name; greyed (with the reason
## as its tip) when the building's resource slots can't be spared.
static func _chip(unlock: Dictionary, need: String) -> Control:
	var chip := PanelContainer.new()
	var plain := HudKit.box(HudKit.WELL, HudKit.LINE, 3)
	plain.content_margin_right = 8
	var lit: StyleBoxFlat = plain.duplicate()
	lit.border_color = HudKit.GOLD
	chip.add_theme_stylebox_override("panel", plain)
	var row := HudKit.row(6)
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(drawn(Vector2(24, 24), func(canvas: Control) -> void: HudScreenManifestTree.icon(canvas, Vector2.ZERO, unlock)))
	var label := HudKit.label(String(unlock["label"]), HudKit.body_regular_font, 13, HudKit.TEXT)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(label)
	chip.add_child(row)
	chip.mouse_filter = Control.MOUSE_FILTER_PASS
	chip.mouse_entered.connect(func() -> void:
		chip.add_theme_stylebox_override("panel", lit)
		label.add_theme_color_override("font_color", HudKit.GOLD_HI))
	chip.mouse_exited.connect(func() -> void:
		chip.add_theme_stylebox_override("panel", plain)
		label.add_theme_color_override("font_color", HudKit.TEXT))
	if need != "":
		chip.modulate.a = 0.5
		chip.tooltip_text = need
	elif unlock["kind"] != "resource":
		chip.tooltip_text = "About %s" % unlock["label"]
	return chip


## .v2s-btn: a disabled one keeps its face at 55%.
static func _button(text: String, primary: bool, disabled: bool) -> Button:
	var button := HudKit.button(text, primary)
	HudKit.track(button, 0.78)
	button.disabled = disabled
	button.mouse_default_cursor_shape = Control.CURSOR_ARROW if disabled else Control.CURSOR_POINTING_HAND
	var face := HudKit.box(HudKit.GOLD if primary else HudKit.WELL, HudKit.GOLD if primary else HudKit.GILT, 6)
	face.content_margin_left = 18
	face.content_margin_right = 18
	button.add_theme_stylebox_override("disabled", face)
	if primary:
		button.add_theme_stylebox_override("normal", face)
	button.add_theme_color_override("font_disabled_color", BUTTON_INK if primary else HudKit.TEXT)
	if disabled:
		button.modulate.a = 0.55
	return button


## .v2m-manufactory: gold mono text, brighter and underlined on hover.
static func _pointer(town: int, go: Callable) -> Button:
	var pointer := Button.new()
	pointer.text = "%s →" % String(HudScreenManifestData.tables().get("manufactoryPointerLabel", ""))
	pointer.flat = true
	pointer.alignment = HORIZONTAL_ALIGNMENT_LEFT
	pointer.focus_mode = Control.FOCUS_NONE
	pointer.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	pointer.add_theme_font_override("font", HudKit.mono_font)
	pointer.add_theme_font_size_override("font_size", 12)
	for state: String in ["normal", "hover", "pressed", "focus"]:
		var box := StyleBoxEmpty.new()
		pointer.add_theme_stylebox_override(state, box)
	pointer.add_theme_color_override("font_color", HudKit.GOLD)
	pointer.add_theme_color_override("font_hover_color", HudKit.GOLD_HI)
	pointer.add_theme_color_override("font_pressed_color", HudKit.GOLD_HI)
	pointer.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	# text-decoration: underline on hover.
	pointer.mouse_entered.connect(pointer.queue_redraw)
	pointer.mouse_exited.connect(pointer.queue_redraw)
	pointer.draw.connect(func() -> void:
		if pointer.is_hovered():
			var font_height := HudKit.mono_font.get_height(12)
			var top := (pointer.size.y + font_height) * 0.5 - 2.0
			var wide := HudKit.mono_font.get_string_size(pointer.text, HORIZONTAL_ALIGNMENT_LEFT, -1, 12).x
			pointer.draw_line(Vector2(0, top), Vector2(wide, top), HudKit.GOLD_HI, 1.0))
	pointer.pressed.connect(func() -> void: go.call(town))
	return pointer

