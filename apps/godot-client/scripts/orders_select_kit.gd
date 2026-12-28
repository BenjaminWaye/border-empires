class_name OrdersSelectKit
extends RefCounted
## Looks shared by the confirm surfaces: the effort card and its buttons
## (client-effort-confirm-sheet-style.css), the steampunk tokens the
## Garrison Many bar and the confirm pill use (client-steampunk-theme-style.css).

const EDGE := Color("8a6f35")        # --v2-edge-strong
const LINE := Color("3a3125")        # --v2-line
const WELL := Color("16130e")        # --v2-well
const GOLD := Color("d9b25c")        # --v2-gold
const GOLD_HI := Color("f0cf82")     # --v2-gold-hi
const SOFT := Color("bda880")        # --v2-soft
const MUTED := Color("a8997c")       # --v2-muted
const TEXT := Color("ece2cc")        # --v2-text
const INK := Color(0.059, 0.051, 0.039, 0.94)
const PARCHMENT := Color("f2e8d3")   # --sp-parchment-100
const PARCHMENT_300 := Color("e6d6ae")
const BRASS_100 := Color("f4dfa6")
const BRASS_300 := Color("d9ad52")
const BRASS_500 := Color("b8862f")
const BRASS_700 := Color("8a611f")
const IRON := Color("0c0906")


## .effort-confirm-card: flat ink, brass edge, 14px padding, soft shadow.
static func card() -> PanelContainer:
	var node := PanelContainer.new()
	var style := HudKit.box(INK, EDGE, 14)
	style.shadow_color = Color(0, 0, 0, 0.45)
	style.shadow_size = 16
	style.shadow_offset = Vector2(0, 8)
	node.add_theme_stylebox_override("panel", style)
	return node


static func wrapped(text: String, font: Font, size: int, color: Color, line_height := 0.0) -> Label:
	var label := HudKit.label(text, font, size, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.custom_minimum_size.x = 120
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if line_height > 0.0:
		label.add_theme_constant_override("line_spacing", int(round(size * line_height - font.get_height(size))))
	return label


## .effort-confirm-title
static func title(text: String) -> Label:
	var label := wrapped(text, HudKit.title_font, 15, GOLD_HI)
	HudKit.track(label, 0.9)
	return label


## .effort-confirm-subtitle (drawn 8px closer to the title than the grid gap).
static func subtitle(text: String) -> Label:
	return wrapped(text, HudKit.body_font, 13, MUTED, 1.35)


## .break-pact-consequences: a bulleted list, 12px, 6px between items.
static func bullets(lines: Array) -> VBoxContainer:
	var list := HudKit.column(6)
	for line: String in lines:
		var row := HudKit.row(0)
		var dot := HudKit.label("•", HudKit.body_font, 12, PARCHMENT)
		dot.custom_minimum_size.x = 18
		dot.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		dot.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		row.add_child(dot)
		row.add_child(wrapped(line, HudKit.body_font, 12, PARCHMENT, 1.45))
		list.add_child(row)
	return list


static func _button(text: String, fill: Color, edge: Color, ink: Color, hover_fill: Color, hover_edge: Color, hover_ink: Color) -> Button:
	var node := Button.new()
	node.text = text
	node.focus_mode = Control.FOCUS_NONE
	node.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	node.add_theme_font_override("font", HudKit.title_font)
	node.add_theme_font_size_override("font_size", 13)
	node.custom_minimum_size = Vector2(0, 44)
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		var lit := state in ["hover", "pressed"]
		var style := HudKit.box(hover_fill if lit else fill, hover_edge if lit else edge, 0)
		style.content_margin_left = 18
		style.content_margin_right = 18
		node.add_theme_stylebox_override(state, style)
	node.add_theme_color_override("font_color", ink)
	node.add_theme_color_override("font_hover_color", hover_ink)
	node.add_theme_color_override("font_pressed_color", hover_ink)
	node.add_theme_color_override("font_disabled_color", Color(ink, 0.45))
	return node


## .effort-confirm-cancel
static func cancel_button(text := "Cancel") -> Button:
	return _button(text, WELL, LINE, SOFT, WELL, EDGE, TEXT)


## .effort-confirm-go
static func go_button(text: String) -> Button:
	var node := _button(text, GOLD, GOLD, Color("120f0b"), GOLD_HI, GOLD_HI, Color("120f0b"))
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return node


## .break-pact-danger: gives something away for good, so it isn't gold.
static func danger_button(text: String) -> Button:
	var node := _button(text, Color.TRANSPARENT, Color("b5523f"), Color("f0a898"), Color.TRANSPARENT, Color("b5523f"), Color("f0a898"))
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return node


## .effort-confirm-actions: Cancel, then the gold button taking the rest.
static func actions(on_cancel: Callable, go_text: String, on_go: Callable, danger := false) -> HBoxContainer:
	var row := HudKit.row(8)
	var cancel := cancel_button()
	cancel.pressed.connect(on_cancel)
	row.add_child(cancel)
	var go := danger_button(go_text) if danger else go_button(go_text)
	go.pressed.connect(on_go)
	row.add_child(go)
	return row


static func gap(pixels: float) -> Control:
	var node := Control.new()
	node.custom_minimum_size.y = pixels
	return node


static func clear(node: Node) -> void:
	for child in node.get_children():
		node.remove_child(child)
		child.queue_free()


## A vertical gradient as a texture (CSS linear-gradient(180deg, ...)).
static func gradient(stops: Array) -> GradientTexture2D:
	var ramp := Gradient.new()
	ramp.offsets = PackedFloat32Array(stops.map(func(stop: Array) -> float: return stop[0]))
	ramp.colors = PackedColorArray(stops.map(func(stop: Array) -> Color: return stop[1]))
	var texture := GradientTexture2D.new()
	texture.gradient = ramp
	texture.fill_from = Vector2(0, 0)
	texture.fill_to = Vector2(0, 1)
	texture.width = 4
	texture.height = 64
	return texture


## web formatCooldownShort: "45s", "1m 30s", "2h 5m".
static func short_span(ms: float) -> String:
	var seconds := maxi(1, int(ceil(ms / 1000.0)))
	if seconds < 60:
		return "%ds" % seconds
	var minutes := seconds / 60
	if minutes < 60:
		return "%dm %ds" % [minutes, seconds % 60] if seconds % 60 > 0 else "%dm" % minutes
	return "%dh %dm" % [minutes / 60, minutes % 60] if minutes % 60 > 0 else "%dh" % (minutes / 60)


## .sp-check with its label (the tile panel's auto-garrison row): an 18px
## box, brass with a dark tick when on.
## --sp-panel-bg: linear-gradient(175deg, rgba(43,32,21,.96), rgba(20,16,10,.98)).
static func panel_bg(edge: Color, radius: float, pad_x: float, pad_y: float) -> FlowGradientBox:
	return FlowGradientBox.make(Color(0.169, 0.125, 0.082, 0.96), Color(0.078, 0.063, 0.039, 0.98), edge, radius, pad_x, pad_y)


static func checkbox(action: Dictionary, on_toggle: Callable) -> Control:
	if bool(action.get("ask", false)):
		return OrdersSelectAuto.ask(action, on_toggle)
	var node := Button.new()
	node.flat = true
	node.focus_mode = Control.FOCUS_NONE
	node.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	for look: String in ["normal", "hover", "pressed", "focus"]:
		node.add_theme_stylebox_override(look, StyleBoxEmpty.new())
	var row := HudKit.row(8)
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var on := bool(action.get("checked", false))
	var mark := Panel.new()
	mark.mouse_filter = Control.MOUSE_FILTER_IGNORE
	mark.custom_minimum_size = Vector2(18, 18)
	mark.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	# .sp-check: dark well, brass when checked (both CSS gradients).
	mark.add_theme_stylebox_override("panel", FlowGradientBox.make(BRASS_300 if on else Color("0b0805"), BRASS_500 if on else Color("2a2016"), Color("d9ad52") if on else BRASS_700, 3.0))
	if on:
		var tick := Polygon2D.new()
		tick.color = Color("241812")
		var points := PackedVector2Array()
		for point: Vector2 in [Vector2(0.14, 0.44), Vector2(0, 0.65), Vector2(0.5, 1), Vector2(1, 0.16), Vector2(0.8, 0), Vector2(0.43, 0.62)]:
			points.append(Vector2(4, 4) + point * 10.0)
		tick.polygon = points
		mark.add_child(tick)
	row.add_child(mark)
	var text := HudKit.label(String(action.get("label", "")), HudKit.body_font, 12, MUTED)
	text.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(text)
	node.add_child(row)
	node.custom_minimum_size = Vector2(row.get_combined_minimum_size().x, 24)
	node.pressed.connect(on_toggle)
	if OrdersSelectAuto.highlighted(String(action.get("id", "")).trim_prefix("auto_settle:")):
		return OrdersSelectAuto.highlight(node)
	return node
