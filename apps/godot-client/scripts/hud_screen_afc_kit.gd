class_name HudScreenAfcKit
extends RefCounted
## The look of the web's "Campaign Loadout" panel (client-afc-upgrades.css and
## the steampunk panel tokens it uses): colours, text, edged boxes, the card
## wash and the panel button.

const BRASS_100 := Color(0.957, 0.875, 0.651)
const BRASS_300 := Color(0.851, 0.678, 0.322)
const BRASS_700 := Color(0.541, 0.38, 0.122)
const PARCHMENT := Color(0.949, 0.91, 0.827)
const SOFT := Color(0.741, 0.659, 0.502)
const IRON := Color(0.078, 0.063, 0.039)
const SCOUT := Color(0.914, 0.839, 0.659, 0.8)
const BUTTON_TEXT := Color(0.902, 0.839, 0.682)
const PANEL := Color(0.059, 0.051, 0.039, 0.97)

static var bold_font: FontFile = load("res://fonts/spectral-latin-700-normal.woff2")
static var semi_font: FontFile = load("res://fonts/spectral-latin-600-normal.woff2")
static var _washes := {}


static func text(value: String, size: int, color: Color, font: Font = HudKit.body_regular_font) -> Label:
	var label := HudKit.label(value, font, size, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.custom_minimum_size.x = 20
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return label


static func edged(fill: Color, border: Color, radius: int, margin: int, sides := [true, true, true, true]) -> PanelContainer:
	var panel := PanelContainer.new()
	var style := HudKit.box(fill, border, margin, radius)
	style.border_width_left = 1 if sides[0] else 0
	style.border_width_top = 1 if sides[1] else 0
	style.border_width_right = 1 if sides[2] else 0
	style.border_width_bottom = 1 if sides[3] else 0
	panel.add_theme_stylebox_override("panel", style)
	return panel


static func wash() -> StyleBoxTexture:
	if not _washes.has("card"):
		var gradient := Gradient.new()
		gradient.set_color(0, Color(0.169, 0.125, 0.082, 0.96))
		gradient.set_color(1, Color(0.078, 0.063, 0.039, 0.98))
		var texture := GradientTexture2D.new()
		texture.gradient = gradient
		texture.fill_from = Vector2(0.54, 0)
		texture.fill_to = Vector2(0.46, 1)
		texture.width = 64
		texture.height = 64
		var style := StyleBoxTexture.new()
		style.texture = texture
		style.set_content_margin_all(12)
		_washes["card"] = style
	return _washes["card"]


## .panel-btn.afc-upgrade-install.
static func button(label: String) -> Button:
	var button := Button.new()
	button.text = label
	button.focus_mode = Control.FOCUS_NONE
	button.custom_minimum_size.y = 44
	button.add_theme_font_override("font", semi_font)
	button.add_theme_font_size_override("font_size", 12)
	for state: String in ["normal", "hover", "pressed", "disabled", "focus"]:
		var face := HudKit.box(Color(0.173, 0.122, 0.075, 0.92), BRASS_300 if state == "hover" else BRASS_700, 8, 4)
		button.add_theme_stylebox_override(state, face)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color", "font_disabled_color"]:
		button.add_theme_color_override(state, BUTTON_TEXT)
	return button
