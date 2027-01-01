class_name HudScreenTownsIcons
extends RefCounted
## The town-focus buttons of the Towns table (.v2lf-btn, .v2lf-end,
## .v2lf-all in client-hud-v2-town-focus.css) and their 16px line icons
## (client-hud-v2-town-focus.ts ICONS): scales, sprout, helmet, coin.

const PATHS := {
	"BALANCED": '<path d="M8 2v12M4 14h8M3 5h10M3 5 1 9h4L3 5Zm10 0-2 4h4l-2-4Z"/>',
	"GROWTH": '<path d="M8 14V7m0 0C8 4 6 2.5 3 2.5 3 5.5 5 7 8 7Zm0 2c0-3 2-4.5 5-4.5 0 3-2 4.5-5 4.5ZM4 14h8"/>',
	"LEVY": '<path d="M3 9a5 5 0 0 1 10 0v2H3V9Zm0 2v2.5h3V11m7 0v2.5h-3V11M8 4V2"/>',
	"COMMERCE": '<circle cx="8" cy="8" r="6"/><path d="M10 5.8C9.6 5.3 8.9 5 8 5c-1.2 0-2 .6-2 1.5S6.8 8 8 8s2 .5 2 1.5S9.2 11 8 11c-.9 0-1.6-.3-2-.8M8 3.8V5m0 6v1.2"/>',
	"lock": '<rect x="3.5" y="7" width="9" height="7" rx="1"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>',
	"attack": '<path d="M13.5 2.5 6 10M13.5 2.5H10M13.5 2.5V6M3.5 8.5l4 4M5.5 10.5l-3 3"/>',
	"defense": '<path d="M8 1.8 13 4v4c0 3-2 5-5 6.2C5 13 3 11 3 8V4l5-2.2Z"/>',
	"other": '<path d="M8 2.5 9.6 6.4 13.5 8 9.6 9.6 8 13.5 6.4 9.6 2.5 8l3.9-1.6L8 2.5Z"/>',
	"check": '<path d="m3.5 8.5 3 3 6-7"/>',
}
## --v2tf-accent per focus.
const ACCENTS := {"BALANCED": Color("c9bb9c"), "GROWTH": Color(0.561, 0.851, 0.604), "LEVY": Color("8fb8e6"), "COMMERCE": Color(0.941, 0.812, 0.51)}
const ACTIVE_EDGE := Color("efe6d2")
const ACTIVE_FILL := Color("2a2418")
const HOVER_FILL := Color("241e15")
const DARK := Color("0b0a07")

static var _textures := {}


static func texture(shape: String, color: Color, pixels: int) -> Texture2D:
	var key := "%s#%s@%d" % [shape, color.to_html(false), pixels]
	if not _textures.has(key):
		var svg := '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="#%s" stroke-width="%s" stroke-linecap="round" stroke-linejoin="round">%s</svg>' % [color.to_html(false), "2" if shape == "check" else "1.4", PATHS[shape]]
		var image := Image.new()
		_textures[key] = ImageTexture.create_from_image(image) if image.load_svg_from_string(svg, pixels / 16.0 * 2.0) == OK else null
	return _textures[key]


static func icon(shape: String, color: Color, pixels: int) -> TextureRect:
	var rect := TextureRect.new()
	rect.texture = texture(shape, color, pixels)
	rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	rect.custom_minimum_size = Vector2(pixels, pixels)
	rect.size = Vector2(pixels, pixels)
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return rect


static func _centred(parent: Control, child: Control, size: Vector2) -> void:
	child.position = ((size - child.size) * 0.5).round()
	parent.add_child(child)


static func _button(size: Vector2, fill: Color, border: Color, hover_fill: Color, hover_border: Color) -> Button:
	var button := Button.new()
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.custom_minimum_size = size
	button.size = size
	for state: String in ["normal", "hover", "pressed", "disabled", "focus"]:
		var lit: bool = state in ["hover", "pressed"]
		button.add_theme_stylebox_override(state, HudKit.box(hover_fill if lit else fill, hover_border if lit else border, 0))
	return button


## One of a town's four focus icons: "active", "picked" (preview) or "idle".
static func focus_button(focus: String, state: String, size: Vector2, pixels: int, locked: bool, paused: bool) -> Button:
	var accent: Color = ACCENTS[focus]
	var fill := HudKit.CHIP
	var border := HudKit.LINE
	if state == "active":
		fill = ACTIVE_FILL
		border = ACTIVE_EDGE
	elif state == "picked":
		fill = Color("1c1a14").lerp(accent, 0.14)
		border = Color.TRANSPARENT
	var button := _button(size, fill, border, fill if locked else HOVER_FILL, border if locked or state == "picked" else accent)
	if state == "active":
		# box-shadow: inset 0 0 0 1px rgba(239, 230, 210, 0.4)
		var inset := Panel.new()
		inset.add_theme_stylebox_override("panel", HudKit.box(Color.TRANSPARENT, Color(ACTIVE_EDGE, 0.4), 0))
		inset.position = Vector2(1, 1)
		inset.size = size - Vector2(2, 2)
		inset.mouse_filter = Control.MOUSE_FILTER_IGNORE
		button.add_child(inset)
	elif state == "picked":
		# border: 1px dashed accent
		button.draw.connect(func() -> void:
			var w := size.x - 0.5
			var h := size.y - 0.5
			for line: Array in [[Vector2(0.5, 0.5), Vector2(w, 0.5)], [Vector2(w, 0.5), Vector2(w, h)], [Vector2(w, h), Vector2(0.5, h)], [Vector2(0.5, h), Vector2(0.5, 0.5)]]:
				button.draw_dashed_line(line[0], line[1], accent, 1.0, 3.0))
	var glyph := icon(focus, accent, pixels)
	if paused:
		glyph.modulate.a = 0.4
	_centred(button, glyph, size)
	if locked:
		button.disabled = true
		button.mouse_default_cursor_shape = Control.CURSOR_ARROW
		if state != "active":
			button.modulate.a = 0.4
	return button


## .v2lf-end: an empty space, or the padlock.
static func plain_slot(size: Vector2, shape: String, color: Color, pixels: int) -> Control:
	var slot := Control.new()
	slot.custom_minimum_size = size
	slot.size = size
	if shape != "":
		_centred(slot, icon(shape, color, pixels), size)
	else:
		slot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return slot


## .v2lf-confirm(-wide): "✓ Lock 3h 58m" on the previewed focus's colour.
static func confirm_button(focus: String, size: Vector2, pixels: int, words: String) -> Button:
	var accent: Color = ACCENTS[focus]
	var label := HudKit.label(words, HudKit.sans_font(), 11, DARK)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var need := HudKit.sans_font().get_string_size(words, HORIZONTAL_ALIGNMENT_LEFT, -1, 11).ceil()
	var wide := Vector2(8.0 + pixels + 4.0 + need.x + 8.0 + 2.0, size.y)
	var button := _button(wide, accent, accent, accent.lightened(0.12), accent.lightened(0.12))
	var glyph := icon("check", DARK, pixels)
	glyph.position = Vector2(9, (size.y - pixels) * 0.5).round()
	button.add_child(glyph)
	label.size = need
	label.position = Vector2(9.0 + pixels + 4.0, (size.y - need.y) * 0.5).round()
	button.add_child(label)
	return button


## .v2lf-all: icon and name; `arming` reads "Again: …" in gold.
static func all_button(focus: String, text: String, arming: bool, disabled: bool, phone: bool, half: float) -> Button:
	var accent: Color = ACCENTS[focus]
	var label := HudKit.label(text, HudKit.body_regular_font, 13, HudKit.GOLD_HI if arming else HudKit.TEXT)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var need := HudKit.body_regular_font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, 13).ceil()
	label.size = need
	var content := 15.0 + 6.0 + need.x
	var size := Vector2(content + 22.0, 32.0)
	if phone:
		size = Vector2(maxf(size.x, half), 44.0)
	var fill := Color(0.851, 0.698, 0.361, 0.18) if arming else HudKit.CHIP
	var border := HudKit.GOLD if arming else HudKit.LINE
	var button := _button(size, fill, border, fill if arming or disabled else HOVER_FILL, border if arming or disabled else accent)
	var at := ((size.x - content) * 0.5) if phone else 11.0
	var glyph := icon(focus, accent, 15)
	glyph.position = Vector2(at, (size.y - 15.0) * 0.5).round()
	button.add_child(glyph)
	label.position = Vector2(at + 21.0, (size.y - need.y) * 0.5).round()
	button.add_child(label)
	if disabled:
		button.disabled = true
		button.modulate.a = 0.45
		button.mouse_default_cursor_shape = Control.CURSOR_ARROW
	return button
