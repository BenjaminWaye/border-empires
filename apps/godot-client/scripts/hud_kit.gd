class_name HudKit
extends RefCounted
## Building blocks in the web client's HUD look (client-hud-v2.css tokens):
## near-black warm panels, thin gilt edges, square corners, Cinzel titles,
## Space Mono figures, Spectral body.

const INK := Color(0.059, 0.051, 0.039, 0.94)        # --v2-ink
const INK_SOLID := Color(0.059, 0.051, 0.039)        # --v2-ink-solid
const CHIP := Color(0.114, 0.098, 0.075)             # --v2-chip
const WELL := Color(0.086, 0.075, 0.055)             # --v2-well
const LINE := Color(0.227, 0.192, 0.145)             # --v2-line
const EDGE := Color(0.353, 0.282, 0.157)             # --v2-edge
const GOLD_HI := Color(0.941, 0.812, 0.51)           # --v2-gold-hi
const TAN := Color(0.741, 0.659, 0.502)              # --v2-soft
const AMBER := Color(0.878, 0.659, 0.271)            # --v2-amber
const RED := Color(0.816, 0.416, 0.353)              # --v2-red
const RED_HI := Color(0.91, 0.565, 0.498)            # --v2-red-hi
const GREEN := Color(0.435, 0.749, 0.451)            # --v2-green
const GREEN_HI := Color(0.561, 0.851, 0.604)         # --v2-green-hi
const BLUE := Color(0.49, 0.655, 0.851)              # --v2-blue
const PANEL := INK
const PANEL_RAISED := Color(0.086, 0.075, 0.055, 0.97)
const GILT := Color(0.541, 0.435, 0.208)             # --v2-edge-strong
const GOLD := Color(0.851, 0.698, 0.361)             # --v2-gold
const TEXT := Color(0.925, 0.886, 0.8)               # --v2-text
const MUTED := Color(0.659, 0.6, 0.486)              # --v2-muted
const ALERT := RED

static var title_font: FontFile = load("res://fonts/cinzel-latin-700-normal.woff2")
static var body_font: FontFile = load("res://fonts/spectral-latin-500-normal.woff2")
static var body_regular_font: FontFile = load("res://fonts/spectral-latin-400-normal.woff2")
static var body_bold_font: FontFile = load("res://fonts/spectral-latin-700-normal.woff2")
static var mono_font: FontFile = load("res://fonts/space-mono-latin-400-normal.woff2")
static var mono_bold_font: FontFile = load("res://fonts/space-mono-latin-700-normal.woff2")
static var _sans: SystemFont
static var _tracked := {}
static var _icons := {}
static var _washes := {}


static func box(fill: Color, border: Color, margin := 10, radius := 0) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = fill
	style.border_color = border
	style.set_border_width_all(1)
	style.set_corner_radius_all(radius)
	style.set_content_margin_all(margin)
	style.anti_aliasing = radius > 0
	return style


static func panel(margin := 10) -> PanelContainer:
	var container := PanelContainer.new()
	container.add_theme_stylebox_override("panel", box(PANEL, GILT, margin))
	return container


static func label(text: String, font: Font, size: int, color: Color) -> Label:
	var node := Label.new()
	node.text = text
	node.add_theme_font_override("font", font)
	node.add_theme_font_size_override("font_size", size)
	node.add_theme_color_override("font_color", color)
	return node


## Small caps heading in Space Mono, as used for panel titles.
static func heading(text: String, color := GOLD) -> Label:
	var node := label(text, title_font, 13, color)
	track(node, 1.56)
	return node


static func mono(text: String, color := TEXT, size := 11) -> Label:
	return label(text, mono_font, size, color)


static func column(separation := 4) -> VBoxContainer:
	var node := VBoxContainer.new()
	node.add_theme_constant_override("separation", separation)
	return node


static func row(separation := 8) -> HBoxContainer:
	var node := HBoxContainer.new()
	node.add_theme_constant_override("separation", separation)
	return node


static func swatch(color: Color, size := 10) -> ColorRect:
	var rect := ColorRect.new()
	rect.color = color
	rect.custom_minimum_size = Vector2(size, size)
	rect.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	return rect


## Primary buttons are filled gilt with dark text; secondary are outlined.
static func button(text: String, primary: bool) -> Button:
	var node := Button.new()
	node.text = text
	node.focus_mode = Control.FOCUS_NONE
	node.add_theme_font_override("font", title_font)
	node.add_theme_font_size_override("font_size", 13)
	node.custom_minimum_size = Vector2(0, 44)
	var fills := {
		"normal": GOLD if primary else WELL,
		"hover": GOLD_HI if primary else WELL,
		"pressed": GOLD if primary else INK_SOLID,
		"disabled": Color(0.1, 0.09, 0.07),
	}
	for state: String in fills:
		var style := box(fills[state], GILT if state != "disabled" else Color(0.25, 0.22, 0.15), 6)
		style.content_margin_left = 18
		style.content_margin_right = 18
		node.add_theme_stylebox_override(state, style)
	var ink := Color(0.071, 0.059, 0.043) if primary else TEXT
	for state: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		node.add_theme_color_override(state, ink)
	node.add_theme_color_override("font_disabled_color", Color(0.42, 0.39, 0.31))
	return node


## The web's unstyled button face (Arial 600), used by the screen bubbles.
static func sans_font() -> Font:
	if _sans == null:
		_sans = SystemFont.new()
		_sans.font_names = PackedStringArray(["Arial", "Helvetica Neue", "Helvetica", "Roboto", "sans-serif"])
		_sans.font_weight = 600
	return _sans


## CSS letter-spacing: the label's font with `pixels` between glyphs.
static func track(node: Control, pixels: float) -> void:
	var base: Font = node.get_theme_font("font")
	while base is FontVariation:
		base = (base as FontVariation).base_font
	var key := "%d@%.2f" % [base.get_instance_id(), pixels]
	if not _tracked.has(key):
		var spaced := FontVariation.new()
		spaced.base_font = base
		spaced.spacing_glyph = int(round(pixels))
		_tracked[key] = spaced
	node.add_theme_font_override("font", _tracked[key])


## An icon from res://icons (the web client's own files), drawn at `pixels`.
## `black` is the lit bubble's `filter: brightness(0)`.
static func icon(file: String, pixels: int, black := false) -> TextureRect:
	var key := "%s@%d%s" % [file, pixels, "b" if black else ""]
	if not _icons.has(key):
		var texture: Texture2D = null
		var path := "res://icons/" + file
		if file.ends_with(".svg") and FileAccess.file_exists(path):
			var image := Image.new()
			var source := FileAccess.get_file_as_string(path)
			if black:
				source = source.replace("#d9b25c", "#000000").replace("#ece2cc", "#000000")
			if image.load_svg_from_string(source, pixels / 24.0 * 2.0) == OK:
				texture = ImageTexture.create_from_image(image)
		elif ResourceLoader.exists(path):
			texture = load(path)
		_icons[key] = texture
	var rect := TextureRect.new()
	rect.texture = _icons[key]
	rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	rect.custom_minimum_size = Vector2(pixels, pixels)
	rect.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	rect.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return rect


## .v2s-backdrop: near-black to 200px, easing to 66% by 260px; solid on a phone.
static func wash(phone: bool) -> Texture2D:
	if not _washes.has(phone):
		var gradient := Gradient.new()
		gradient.set_color(0, Color(0.035, 0.031, 0.024, 1.0 if phone else 0.95))
		gradient.set_color(1, Color(0.035, 0.031, 0.024, 1.0 if phone else 0.66))
		gradient.set_offset(0, 200.0 / 900.0)
		gradient.set_offset(1, 260.0 / 900.0)
		var texture := GradientTexture2D.new()
		texture.gradient = gradient
		texture.fill_from = Vector2(0, 0)
		texture.fill_to = Vector2(0, 1)
		texture.width = 4
		texture.height = 900
		_washes[phone] = texture
	return _washes[phone]


static func plain_button(fill: Color, border: Color, hover_border: Color, margin_x: int) -> Button:
	var node := Button.new()
	node.focus_mode = Control.FOCUS_NONE
	node.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	for state: String in ["normal", "hover", "pressed", "disabled", "focus"]:
		var style := box(fill, hover_border if state in ["hover", "pressed"] else border, 0)
		style.content_margin_left = margin_x
		style.content_margin_right = margin_x
		node.add_theme_stylebox_override(state, style)
	return node


## .v2s-back: "◁ Map [Esc]". The key cap is named "Key" so phones can drop it.
static func back_button() -> Button:
	var node := plain_button(WELL, GILT, GOLD, 0)
	var row := row(8)
	row.name = "Row"
	row.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	row.offset_left = 10
	row.offset_right = -14
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(label("◁", mono_bold_font, 13, GOLD))
	var word := label("Map", title_font, 12, TEXT)
	track(word, 0.96)
	row.add_child(word)
	var key := PanelContainer.new()
	key.name = "Key"
	var cap := box(Color.TRANSPARENT, LINE, 0)
	cap.content_margin_left = 4
	cap.content_margin_right = 4
	key.add_theme_stylebox_override("panel", cap)
	key.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	key.add_child(mono("Esc", MUTED, 10))
	row.add_child(key)
	node.add_child(row)
	node.custom_minimum_size = Vector2(114, 38)
	row.minimum_size_changed.connect(func() -> void: node.custom_minimum_size.x = row.get_combined_minimum_size().x + 24.0)
	return node


## .v2c-close: "Esc ✕".
static func close_button() -> Button:
	var node := plain_button(WELL, GILT, GOLD, 10)
	node.text = "Esc ✕"
	node.add_theme_font_override("font", mono_font)
	node.add_theme_font_size_override("font_size", 11)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		node.add_theme_color_override(state, TAN)
	node.custom_minimum_size = Vector2(0, 30)
	return node


static func thin_scrollbar(bar: ScrollBar) -> void:
	var grabber := box(GILT, GILT, 0)
	grabber.content_margin_left = 3
	grabber.content_margin_right = 3
	for state: String in ["grabber", "grabber_highlight", "grabber_pressed"]:
		bar.add_theme_stylebox_override(state, grabber)
	bar.add_theme_stylebox_override("scroll", box(Color(0, 0, 0, 0.25), Color.TRANSPARENT, 0))
