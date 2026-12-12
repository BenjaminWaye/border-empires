class_name HudKit
extends RefCounted
## Building blocks in the HUD v2 look: near-black warm panels, thin gilt
## borders, square corners, Cinzel titles, Space Mono labels, Spectral body.

const PANEL := Color(0.047, 0.039, 0.027, 0.93)
const PANEL_RAISED := Color(0.075, 0.063, 0.043, 0.96)
const GILT := Color(0.49, 0.4, 0.19)
const GOLD := Color(0.91, 0.77, 0.42)
const TEXT := Color(0.93, 0.9, 0.82)
const MUTED := Color(0.64, 0.6, 0.5)
const ALERT := Color(0.86, 0.38, 0.3)

static var title_font: FontFile = load("res://fonts/cinzel-latin-700-normal.woff2")
static var body_font: FontFile = load("res://fonts/spectral-latin-500-normal.woff2")
static var mono_font: FontFile = load("res://fonts/space-mono-latin-400-normal.woff2")
static var mono_bold_font: FontFile = load("res://fonts/space-mono-latin-700-normal.woff2")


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
	return label(text.to_upper(), mono_bold_font, 10, color)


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
	node.text = text.to_upper()
	node.focus_mode = Control.FOCUS_NONE
	node.add_theme_font_override("font", title_font)
	node.add_theme_font_size_override("font_size", 12)
	node.custom_minimum_size = Vector2(0, 44)
	var fills := {
		"normal": Color(0.5, 0.41, 0.2) if primary else PANEL_RAISED,
		"hover": Color(0.6, 0.5, 0.25) if primary else Color(0.13, 0.11, 0.07),
		"pressed": Color(0.4, 0.33, 0.16) if primary else Color(0.03, 0.03, 0.02),
		"disabled": Color(0.1, 0.09, 0.07),
	}
	for state: String in fills:
		var style := box(fills[state], GILT if state != "disabled" else Color(0.25, 0.22, 0.15), 6)
		style.content_margin_left = 18
		style.content_margin_right = 18
		node.add_theme_stylebox_override(state, style)
	var ink := Color(0.08, 0.06, 0.03) if primary else GOLD
	for state: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		node.add_theme_color_override(state, ink)
	node.add_theme_color_override("font_disabled_color", Color(0.42, 0.39, 0.31))
	return node
