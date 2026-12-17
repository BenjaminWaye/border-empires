class_name FlowKit
extends RefCounted
## Building blocks that copy the web client's look for the sign-in, lobby,
## season-end and settings screens: the steampunk theme tokens
## (client-steampunk-theme-style.css), the lobby tokens
## (client-season-lobby-style.css) and the season-end palette
## (client-season-end-overlay.css). Sizes are CSS pixels.

# Steampunk theme.
const BRASS_100 := Color("f4dfa6")
const BRASS_300 := Color("d9ad52")
const BRASS_500 := Color("b8862f")
const BRASS_700 := Color("8a611f")
const PARCH_100 := Color("f2e8d3")
const PARCH_300 := Color("e6d6ae")
const PARCH_MUTED := Color("bda880")
const EMBER_400 := Color("e2793a")
const EMBER_600 := Color("b8501f")
const VERDIGRIS := Color("7fb8a4")
## The 175deg panel gradient, top and bottom.
const PANEL_TOP := Color(43 / 255.0, 32 / 255.0, 21 / 255.0, 0.96)
const PANEL_BOTTOM := Color(20 / 255.0, 16 / 255.0, 10 / 255.0, 0.98)
# Season lobby.
const INK := Color(15 / 255.0, 13 / 255.0, 10 / 255.0, 0.94)
const WELL := Color("16130e")
const LINE := Color("3a3125")
const EDGE := Color("5a4828")
const EDGE_STRONG := Color("8a6f35")
const GOLD := Color("d9b25c")
const GOLD_HI := Color("f0cf82")
const TEXT := Color("ece2cc")
const MUTED := Color("a8997c")
const GREEN := Color("8fd99a")
# Season end.
const SE_BRASS := Color("c9a24b")
const SE_BRASS_HI := Color("f0d79a")
const SE_COPPER := Color("a9612f")
const SE_PARCH := Color("ecdcb4")
const SE_PATINA := Color("5fae7d")
const SE_PLATE_1 := Color("241809")
const SE_PLATE_2 := Color("160e05")
const PHONE_WIDTH := 900.0

static var cinzel: FontFile = load("res://fonts/cinzel-latin-700-normal.woff2")
static var spectral: FontFile = load("res://fonts/spectral-latin-400-normal.woff2")
static var spectral_600: FontFile = load("res://fonts/spectral-latin-600-normal.woff2")
static var spectral_700: FontFile = load("res://fonts/spectral-latin-700-normal.woff2")
static var spectral_italic: FontFile = load("res://fonts/spectral-latin-400-italic.woff2")
static var mono: FontFile = load("res://fonts/space-mono-latin-400-normal.woff2")
static var mono_bold: FontFile = load("res://fonts/space-mono-latin-700-normal.woff2")


## A font with CSS letter-spacing (in em of `size`).
static func spaced(font: Font, em: float, size: int) -> Font:
	if em == 0.0:
		return font
	var variation := FontVariation.new()
	variation.base_font = font
	variation.spacing_glyph = int(round(em * size))
	return variation


static func text(content: String, font: Font, size: int, color: Color, em := 0.0, upper := false) -> Label:
	var node := Label.new()
	node.text = content.to_upper() if upper else content
	node.add_theme_font_override("font", spaced(font, em, size))
	node.add_theme_font_size_override("font_size", size)
	node.add_theme_color_override("font_color", color)
	node.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return node


static func wrap(node: Label, center := false) -> Label:
	node.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	node.custom_minimum_size.x = 40
	if center:
		node.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	return node


## A wrapped paragraph where **bold** runs take `strong` (the web's <strong>).
static func para(content: String, size: int, color: Color, strong: Color, center := false, font: Font = null) -> RichTextLabel:
	var node := RichTextLabel.new()
	node.bbcode_enabled = true
	node.fit_content = true
	node.scroll_active = false
	node.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	node.mouse_filter = Control.MOUSE_FILTER_IGNORE
	node.add_theme_font_override("normal_font", font if font != null else spectral)
	node.add_theme_font_override("bold_font", spectral_700)
	node.add_theme_font_size_override("normal_font_size", size)
	node.add_theme_font_size_override("bold_font_size", size)
	node.add_theme_color_override("default_color", color)
	node.add_theme_constant_override("line_separation", int(size * 0.3))
	var parts := content.split("**")
	var out := "[center]" if center else ""
	for i in parts.size():
		var piece := parts[i].replace("[", "[lb]")
		out += "[b][color=#%s]%s[/color][/b]" % [strong.to_html(false), piece] if i % 2 == 1 else piece
	node.text = out
	return node


static func box(fill: Color, border: Color, radius := 0, width := 1, pad_x := 0, pad_y := 0) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = fill
	style.border_color = border
	style.set_border_width_all(width)
	style.set_corner_radius_all(radius)
	style.content_margin_left = pad_x
	style.content_margin_right = pad_x
	style.content_margin_top = pad_y
	style.content_margin_bottom = pad_y
	style.anti_aliasing = radius > 0
	return style


static func panel(style: StyleBox) -> PanelContainer:
	var node := PanelContainer.new()
	node.add_theme_stylebox_override("panel", style)
	return node


static func column(gap := 8) -> VBoxContainer:
	var node := VBoxContainer.new()
	node.add_theme_constant_override("separation", gap)
	return node


static func row(gap := 8) -> HBoxContainer:
	var node := HBoxContainer.new()
	node.add_theme_constant_override("separation", gap)
	return node


static func pad(child: Control, left: int, top: int, right: int, bottom: int) -> MarginContainer:
	var node := MarginContainer.new()
	node.add_theme_constant_override("margin_left", left)
	node.add_theme_constant_override("margin_top", top)
	node.add_theme_constant_override("margin_right", right)
	node.add_theme_constant_override("margin_bottom", bottom)
	node.add_child(child)
	return node


static func _button(label: String, font: Font, size: int, ink: Color, states: Dictionary, min_height: float) -> Button:
	var node := Button.new()
	node.text = label
	node.focus_mode = Control.FOCUS_NONE
	node.add_theme_font_override("font", font)
	node.add_theme_font_size_override("font_size", size)
	node.custom_minimum_size.y = min_height
	node.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	for state: String in states:
		node.add_theme_stylebox_override(state, states[state])
	for key: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color", "font_disabled_color"]:
		node.add_theme_color_override(key, ink)
	return node


## The web's panel background (--sp-panel-bg) with its brass edge.
static func panel_box(radius := 6.0, pad_x := 0.0, pad_y := 0.0) -> FlowGradientBox:
	return FlowGradientBox.make(PANEL_TOP, PANEL_BOTTOM, BRASS_700, radius, pad_x, pad_y)


## `.card` in the steampunk theme.
static func card_box(border := BRASS_700) -> FlowGradientBox:
	return FlowGradientBox.make(Color(60 / 255.0, 41 / 255.0, 25 / 255.0, 0.55), Color(28 / 255.0, 20 / 255.0, 12 / 255.0, 0.7), border, 10, 10, 10)


## `.panel-btn` as the steampunk theme leaves it: brass-edged leather with
## the web's top-to-bottom gradient, Spectral 600 12px.
static func panel_button(label: String, on_press := Callable(), size := 12, min_height := 0.0) -> Button:
	var rest := FlowGradientBox.make(Color(60 / 255.0, 41 / 255.0, 25 / 255.0, 0.9), Color(28 / 255.0, 20 / 255.0, 12 / 255.0, 0.94), BRASS_700, 4, 10, 8)
	var hover := FlowGradientBox.make(Color(90 / 255.0, 61 / 255.0, 32 / 255.0, 0.95), Color(40 / 255.0, 28 / 255.0, 16 / 255.0, 0.96), BRASS_300, 4, 10, 8)
	var off := FlowGradientBox.make(Color(60 / 255.0, 41 / 255.0, 25 / 255.0, 0.45), Color(28 / 255.0, 20 / 255.0, 12 / 255.0, 0.47), Color(BRASS_700, 0.5), 4, 10, 8)
	var node := _button(label, spectral_600, size, PARCH_300, {"normal": rest, "hover": hover, "pressed": hover, "disabled": off}, min_height)
	node.add_theme_color_override("font_disabled_color", Color(PARCH_300, 0.5))
	if on_press.is_valid():
		node.pressed.connect(on_press)
	return node


## The season lobby's buttons: square, Cinzel 700; the primary
## (`season-lobby-lets-go-btn`) is a full-width gold slab.
static func lobby_button(label: String, primary: bool, on_press := Callable()) -> Button:
	var size := 15 if primary else 13
	var rest := box(GOLD if primary else WELL, GOLD if primary else EDGE_STRONG, 0, 1, 18, 0)
	var hover := box(GOLD_HI if primary else WELL, GOLD_HI if primary else GOLD, 0, 1, 18, 0)
	var off: StyleBoxFlat = rest.duplicate()
	off.bg_color.a = 0.55
	off.border_color.a = 0.55
	var ink := Color("120f0b") if primary else TEXT
	var node := _button(label, spaced(cinzel, 0.08 if primary else 0.06, size), size, ink, {"normal": rest, "hover": hover, "pressed": hover, "disabled": off}, 48.0 if primary else 44.0)
	node.add_theme_color_override("font_disabled_color", Color(ink, 0.55))
	if primary:
		node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if on_press.is_valid():
		node.pressed.connect(on_press)
	return node


## Underlined text that acts as a button ("Switch account", "Report a bug").
static func link_button(label: String, color: Color, size: int, on_press: Callable) -> LinkButton:
	var node := LinkButton.new()
	node.text = label
	node.underline = LinkButton.UNDERLINE_MODE_ALWAYS
	node.focus_mode = Control.FOCUS_NONE
	node.add_theme_font_override("font", spectral)
	node.add_theme_font_size_override("font_size", size)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		node.add_theme_color_override(key, color)
	node.pressed.connect(on_press)
	return node


## A text field in the steampunk look (`#hud input` + theme).
static func field(placeholder: String, secret := false) -> LineEdit:
	var node := LineEdit.new()
	node.placeholder_text = placeholder
	node.secret = secret
	node.add_theme_font_override("font", spectral_700)
	node.add_theme_font_size_override("font_size", 16)
	node.add_theme_color_override("font_color", PARCH_100)
	node.add_theme_color_override("font_placeholder_color", Color("6e7788"))
	node.add_theme_color_override("caret_color", BRASS_300)
	node.custom_minimum_size.y = 44
	node.add_theme_stylebox_override("normal", box(Color(20 / 255.0, 16 / 255.0, 10 / 255.0, 0.92), Color("55371f"), 4, 1, 10, 8))
	node.add_theme_stylebox_override("focus", box(Color(20 / 255.0, 16 / 255.0, 10 / 255.0, 0.92), BRASS_300, 4, 1, 10, 8))
	return node


## A full-rect vertical gradient (the web's linear-gradient backgrounds).
static func gradient(top: Color, bottom: Color) -> TextureRect:
	var ramp := Gradient.new()
	ramp.set_color(0, top)
	ramp.set_color(1, bottom)
	var texture := GradientTexture2D.new()
	texture.gradient = ramp
	texture.fill_from = Vector2(0, 0)
	texture.fill_to = Vector2(0, 1)
	texture.width = 4
	texture.height = 64
	var node := TextureRect.new()
	node.texture = texture
	node.stretch_mode = TextureRect.STRETCH_SCALE
	node.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	node.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	node.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return node


## A scroll area with the thin gilt bar the web panels show.
static func scroll(child: Control) -> ScrollContainer:
	var node := ScrollContainer.new()
	node.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	node.size_flags_vertical = Control.SIZE_EXPAND_FILL
	child.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	node.add_child(child)
	return node


## The player dot + bold name used in ledgers and medallions (`playerBadge`).
static func badge(name: String, color: Color, size: int, ink: Color) -> HBoxContainer:
	var line := row(7)
	var dot := Panel.new()
	var style := box(color, Color(0, 0, 0, 0.5), 6, 2)
	style.shadow_color = Color(color, 0.6)
	style.shadow_size = 4
	dot.add_theme_stylebox_override("panel", style)
	dot.custom_minimum_size = Vector2(11, 11)
	dot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	line.add_child(dot)
	var label := text(name, spectral_700, size, ink)
	label.clip_text = true
	label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	line.add_child(label)
	line.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return line


## A badge as wide as its name (never cut short).
static func badge_whole(name: String, color: Color, size: int, ink: Color) -> HBoxContainer:
	var line := badge(name, color, size, ink)
	line.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	var label := line.get_child(1) as Label
	label.clip_text = false
	label.text_overrun_behavior = TextServer.OVERRUN_NO_TRIMMING
	label.size_flags_horizontal = Control.SIZE_FILL
	return line


## en-US grouping with `decimals` places ("1,234.5").
static func number(value: float, decimals := 0) -> String:
	var whole := String.num(absf(value), decimals)
	var parts := whole.split(".")
	var digits := parts[0]
	var out := ""
	while digits.length() > 3:
		out = "," + digits.substr(digits.length() - 3) + out
		digits = digits.substr(0, digits.length() - 3)
	out = digits + out
	if decimals > 0:
		out += "." + (parts[1] if parts.size() > 1 else "").rpad(decimals, "0")
	return ("-" if value < 0.0 else "") + out


static func clear(node: Node) -> void:
	for child in node.get_children():
		node.remove_child(child)
		child.queue_free()


static func is_phone(node: Control) -> bool:
	return node.get_viewport_rect().size.x <= PHONE_WIDTH
