class_name HudScreenTownKit
extends RefCounted
## Small builders the Town screen's panels share (client-hud-v2-town-battle.css
## colours and boxes), and the build list's cropped art.

const TEAL := Color("3fb0a6")
const PANEL_FILL := Color(0.059, 0.051, 0.039, 0.95)
const PANEL_EDGE := Color("5a4828")       # rgb(90, 72, 40)
const ICO_FILL := Color("2a2216")
const ROW_ON := Color("221c13")
const ROW_RULE := Color("241f17")
const PLACE_FILL := Color("1a1610")
const BAR_TRACK := Color("2a241b")

static var _art := {}


## A box with per-side borders and the panels' drop shadow.
static func style(fill: Color, edge: Color, borders: Array, shadow := false) -> StyleBoxFlat:
	var box := StyleBoxFlat.new()
	box.bg_color = fill
	box.border_color = edge
	box.border_width_top = borders[0]
	box.border_width_right = borders[1]
	box.border_width_bottom = borders[2]
	box.border_width_left = borders[3]
	box.set_content_margin_all(0)
	if shadow:
		box.shadow_color = Color(0, 0, 0, 0.5)
		box.shadow_size = 14
		box.shadow_offset = Vector2(0, 10)
	return box


static func panel(fill: Color, edge: Color, borders: Array, shadow := false) -> PanelContainer:
	var node := PanelContainer.new()
	node.add_theme_stylebox_override("panel", style(fill, edge, borders, shadow))
	node.mouse_filter = Control.MOUSE_FILTER_STOP
	return node


## Padding around `child` (top, right, bottom, left).
static func pad(child: Control, sides: Array) -> MarginContainer:
	var box := MarginContainer.new()
	box.add_theme_constant_override("margin_top", sides[0])
	box.add_theme_constant_override("margin_right", sides[1])
	box.add_theme_constant_override("margin_bottom", sides[2])
	box.add_theme_constant_override("margin_left", sides[3])
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	box.add_child(child)
	return box


static func text(words: String, font: Font, size: int, color: Color, wrap := false) -> Label:
	var node := HudKit.label(words, font, size, color)
	node.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if wrap:
		node.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return node


static func spectral(words: String, size: int, color: Color, wrap := false) -> Label:
	return text(words, HudKit.body_regular_font, size, color, wrap)


static func mono(words: String, size: int, color: Color, bold := false) -> Label:
	return text(words, HudKit.mono_bold_font if bold else HudKit.mono_font, size, color)


static func cinzel(words: String, size: int, color: Color, spacing := 0.0) -> Label:
	var node := text(words, HudKit.title_font, size, color)
	if spacing > 0.0:
		HudKit.track(node, spacing)
	return node


## A flat button with a border that lights on hover.
static func button(fill: Color, edge: Color, hover_edge: Color, size := Vector2.ZERO) -> Button:
	var node := Button.new()
	node.focus_mode = Control.FOCUS_NONE
	node.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	for state: String in ["normal", "hover", "pressed", "disabled", "focus"]:
		var box := HudKit.box(fill, hover_edge if state in ["hover", "pressed"] else edge, 0)
		node.add_theme_stylebox_override(state, box)
	if size != Vector2.ZERO:
		node.custom_minimum_size = size
	return node


static func label_button(words: String, font: Font, size: int, color: Color, fill: Color, edge: Color, hover_edge: Color) -> Button:
	var node := button(fill, edge, hover_edge)
	node.text = words
	node.add_theme_font_override("font", font)
	node.add_theme_font_size_override("font_size", size)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		node.add_theme_color_override(state, color)
	node.add_theme_color_override("font_disabled_color", Color(color, 0.45))
	return node


## The row's art: the overlay SVG cut to its crop box (BUILD_MENU_ART_CROP), about `pixels` across.
static func art(path: String, crop: Rect2, pixels: int) -> Texture2D:
	var key := "%s@%d" % [path, pixels]
	if _art.has(key):
		return _art[key]
	var texture: Texture2D = null
	if path != "" and FileAccess.file_exists(path):
		var source := FileAccess.get_file_as_string(path)
		var probe := Image.new()
		if probe.load_svg_from_string(source, 1.0) == OK:
			var side := maxf(crop.size.x * probe.get_width(), crop.size.y * probe.get_height())
			var scale := clampf(pixels * 2.0 / maxf(side, 1.0), 0.05, 8.0)
			var image := Image.new()
			if image.load_svg_from_string(source, scale) == OK:
				var full := Vector2(image.get_width(), image.get_height())
				var region := Rect2(crop.position * full, crop.size * full).intersection(Rect2(Vector2.ZERO, full))
				var atlas := AtlasTexture.new()
				atlas.atlas = ImageTexture.create_from_image(image)
				atlas.region = region
				texture = atlas
	_art[key] = texture
	return texture


## The press (not drag) on `node` calls `on_tap`: lists still scroll by drag.
static func on_tap(node: Control, tap: Callable) -> void:
	var down := [Vector2.INF]
	node.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT:
			if event.pressed:
				down[0] = event.global_position
			elif down[0].distance_to(event.global_position) < 10.0:
				down[0] = Vector2.INF
				tap.call())


## A vertical scroll area with the HUD's thin bar.
static func scroller(content: Control) -> ScrollContainer:
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	HudKit.thin_scrollbar(scroll.get_v_scroll_bar())
	content.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(content)
	return scroll
