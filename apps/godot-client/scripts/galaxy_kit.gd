class_name GalaxyKit
extends RefCounted
## Building blocks in the web Space View's brass look. Colours, radii and type
## sizes are taken from client-space-view-html.ts (.sv-*), client-duke-style.ts
## (.dk-*) and client-senate-panel-html.ts (.sn-*).

const BG := Color("050302")
const TEXT := Color("f0e0c8")
const GOLD := Color("ffd68f")
const TAN := Color("b9926a")
const NOTE := Color("c9b08a")
const TEAL := Color("6fd2c6")
const RED := Color("ff6b58")
const BRASS := Color(0.839, 0.588, 0.267)

static var _bold: Font
static var _plain: Font


## The web's stack is "Rajdhani", "Segoe UI", system-ui, sans-serif, and the
## web ships no Rajdhani file or @font-face, so a browser falls through to the
## device's own sans unless Rajdhani happens to be installed. Same stack here.
static func font(bold := false) -> Font:
	if _bold == null:
		for weight: int in [400, 700]:
			var face := SystemFont.new()
			face.font_names = PackedStringArray(["Rajdhani", "Segoe UI", "system-ui", "sans-serif"])
			face.font_weight = weight
			if weight == 400:
				_plain = face
			else:
				_bold = face
	return _bold if bold else _plain


static func box(fill: Color, border: Color, radius := 8, pad_x := 12, pad_y := 10) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = fill
	style.border_color = border
	style.set_border_width_all(1 if border.a > 0.0 else 0)
	style.set_corner_radius_all(radius)
	style.content_margin_left = pad_x
	style.content_margin_right = pad_x
	style.content_margin_top = pad_y
	style.content_margin_bottom = pad_y
	style.anti_aliasing = true
	return style


static func text(value: String, size := 13, color := TEXT, bold := false, wrap := true) -> Label:
	var label := Label.new()
	label.text = value
	label.add_theme_font_override("font", font(bold))
	label.add_theme_font_size_override("font_size", size)
	label.add_theme_color_override("font_color", color)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if wrap:
		label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		label.custom_minimum_size.x = 40
	return label


## Text with <b> runs, as the panels' lines carry.
static func rich(bbcode: String, size := 13, color := TEXT) -> RichTextLabel:
	var label := RichTextLabel.new()
	label.bbcode_enabled = true
	label.fit_content = true
	label.scroll_active = false
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.add_theme_font_override("normal_font", font())
	label.add_theme_font_override("bold_font", font(true))
	label.add_theme_font_size_override("normal_font_size", size)
	label.add_theme_font_size_override("bold_font_size", size)
	label.add_theme_color_override("default_color", color)
	label.text = bbcode
	return label


## Server and player text must not be read as BBCode.
static func esc(value: Variant) -> String:
	return String(value).replace("[", "[lb]")


## .dk-line
static func line(bbcode: String) -> RichTextLabel:
	return rich(bbcode, 13, TEXT)


## .dk-note
static func note(value: String) -> Label:
	return text(value, 12, NOTE)


## .dk-card with its h4 and the <small> beside it; returns the body column.
static func card(parent: Control, title: String, small := "", offer := false) -> VBoxContainer:
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", box(Color(1, 1, 1, 0.04), TEAL if offer else Color(BRASS, 0.22)))
	panel.mouse_filter = Control.MOUSE_FILTER_PASS
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 6)
	if title != "":
		column.add_child(heading(title, small))
	panel.add_child(column)
	parent.add_child(panel)
	return column


static func heading(title: String, small := "", size := 14) -> Control:
	return rich("[b]%s[/b]%s" % [esc(title), ("  [color=#b9926a]%s[/color]" % esc(small)) if small != "" else ""], size, GOLD)


## .dk-btn / .sv-btn; `quiet` is .dk-btn-quiet, `sub` the <small> under the name.
static func button(label: String, on_press: Callable, quiet := false, sub := "", disabled := false, min_height := 0.0, wrap := false) -> Button:
	var node := Button.new()
	node.text = label if sub == "" else "%s\n%s" % [label, sub]
	node.focus_mode = Control.FOCUS_NONE
	node.alignment = HORIZONTAL_ALIGNMENT_LEFT
	if wrap:
		node.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	node.add_theme_font_override("font", font(sub == ""))
	node.add_theme_font_size_override("font_size", 13 if sub == "" else 12)
	node.custom_minimum_size = Vector2(0, min_height)
	node.disabled = disabled
	var fills := {
		"normal": Color(0, 0, 0, 0) if quiet else Color(0.176, 0.125, 0.071, 0.9),
		"hover": Color(0.25, 0.18, 0.1, 0.9),
		"pressed": Color(0.12, 0.085, 0.05, 0.95),
		"disabled": Color(0, 0, 0, 0) if quiet else Color(0.176, 0.125, 0.071, 0.4),
	}
	for state: String in fills:
		node.add_theme_stylebox_override(state, box(fills[state], Color(BRASS, 0.2 if state == "disabled" else 0.45), 6, 10, 7))
	for state: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		node.add_theme_color_override(state, TEXT)
	node.add_theme_color_override("font_disabled_color", Color(TEXT, 0.45))
	if on_press.is_valid():
		node.pressed.connect(on_press)
	return node


## Restyles a button's three live states with one box.
static func skin(node: Button, style: StyleBoxFlat, ink: Color) -> void:
	for state: String in ["normal", "hover", "pressed"]:
		node.add_theme_stylebox_override(state, style)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		node.add_theme_color_override(state, ink)


## .dk-row: wraps its children like a flex row.
static func row() -> HFlowContainer:
	var flow := HFlowContainer.new()
	flow.add_theme_constant_override("h_separation", 8)
	flow.add_theme_constant_override("v_separation", 8)
	return flow


## .dk-stab / .dk-bar / .dk-progress: a rounded track with one fill, or a
## left-to-right gradient when `fill_to` is given.
static func bar(fraction: float, fill: Color, height := 8.0, fill_to: Variant = null) -> ProgressBar:
	var node := ProgressBar.new()
	node.min_value = 0.0
	node.max_value = 1.0
	node.value = clampf(fraction, 0.0, 1.0)
	node.show_percentage = false
	node.custom_minimum_size = Vector2(0, height)
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	node.mouse_filter = Control.MOUSE_FILTER_IGNORE
	node.add_theme_stylebox_override("background", box(Color(1, 1, 1, 0.12), Color.TRANSPARENT, int(height / 2.0), 0, 0))
	if fill_to is Color:
		var gradient := Gradient.new()
		gradient.set_color(0, fill)
		gradient.set_color(1, fill_to)
		var texture := GradientTexture1D.new()
		texture.gradient = gradient
		var painted := StyleBoxTexture.new()
		painted.texture = texture
		node.add_theme_stylebox_override("fill", painted)
	else:
		node.add_theme_stylebox_override("fill", box(fill, Color.TRANSPARENT, int(height / 2.0), 0, 0))
	return node


## A <select>: [[value, label], ...]; read the pick with selected_value().
static func select(options: Array, min_height := 0.0) -> OptionButton:
	var node := OptionButton.new()
	node.focus_mode = Control.FOCUS_NONE
	node.fit_to_longest_item = false
	node.clip_text = true
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	node.custom_minimum_size = Vector2(120, min_height)
	node.add_theme_font_override("font", font(true))
	node.add_theme_font_size_override("font_size", 13)
	node.add_theme_color_override("font_color", TEXT)
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		node.add_theme_stylebox_override(state, box(Color(0, 0, 0, 0.35), Color(BRASS, 0.35), 6, 8, 6))
	for i in options.size():
		node.add_item(String(options[i][1]))
		node.set_item_metadata(i, String(options[i][0]))
	node.disabled = options.is_empty()
	return node


static func selected_value(node: OptionButton) -> String:
	return String(node.get_item_metadata(node.selected)) if node.selected >= 0 else ""


## .sn-pill and the galaxy overlay's badges.
static func pill(label: String, color: Color, fill: Color, border: Color, size := 11) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", box(fill, border, 999, 8, 2))
	panel.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	panel.add_child(text(label, size, color, true, false))
	return panel


## .dk-message / .dk-alert-bad, or .dk-alert-ok.
static func alert(value: String, ok := false) -> PanelContainer:
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", box(Color(0.157, 0.431, 0.392, 0.3) if ok else Color(0.627, 0.196, 0.157, 0.38), Color(0.435, 0.824, 0.776, 0.5) if ok else Color(1, 0.431, 0.353, 0.5), 6, 10, 6))
	panel.add_child(text(value, 13, Color("dff7f2") if ok else Color("ffe4dc")))
	return panel
