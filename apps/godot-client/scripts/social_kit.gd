class_name SocialKit
extends RefCounted
## Pieces the social screens share, sized and coloured as the web client's
## Diplomacy screens are (client-hud-v2-screens.css): House crests, the empire
## card, request rows, links and text inputs.

const CREST_INK := "#f6ecd4"
const AMBER := Color(0.91, 0.69, 0.29)
const RED := Color(0.86, 0.38, 0.3)
const GREEN := Color(0.56, 0.78, 0.47)
const WELL := Color(0.035, 0.03, 0.022, 0.96)
const LINE := Color(0.27, 0.23, 0.13)

static var _textures := {}


## The crest drawing for a cosmetic id at `pixels` square, or null.
static func crest_texture(crest_id: String, pixels: int) -> Texture2D:
	var key := "%s@%d" % [crest_id, pixels]
	if _textures.has(key):
		return _textures[key]
	var glyph := String(SocialState.data().get("crests", {}).get(crest_id, ""))
	var texture: Texture2D = null
	if glyph != "":
		var svg := "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 24 24\" width=\"24\" height=\"24\" fill=\"%s\">%s</svg>" % [CREST_INK, glyph.replace("currentColor", CREST_INK)]
		var image := Image.new()
		if image.load_svg_from_string(svg, pixels / 24.0 * 2.0) == OK:
			texture = ImageTexture.create_from_image(image)
	_textures[key] = texture
	return texture


## A House emblem: its colour, with its crest or its initial (.v2d-crest).
static func crest(state: SocialState, id: String, named: String, color: Color, size := 30, dashed := false) -> Control:
	var panel := PanelContainer.new()
	var style := HudKit.box(color, Color(HudKit.TEXT, 0.55 if dashed else 1.0), 0, 10 if size > 40 else 7)
	style.set_border_width_all(2)
	panel.add_theme_stylebox_override("panel", style)
	panel.custom_minimum_size = Vector2(size, size)
	panel.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	panel.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var texture := crest_texture(state.crest_of(id), size)
	if texture != null:
		var face := TextureRect.new()
		face.texture = texture
		face.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		face.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		face.custom_minimum_size = Vector2(size - 10, size - 10)
		face.mouse_filter = Control.MOUSE_FILTER_IGNORE
		panel.add_child(face)
	else:
		var letter := HudKit.label(named.strip_edges().left(1).to_upper() if named.strip_edges() != "" else "?", HudKit.title_font, 24 if size > 40 else 14, Color.html(CREST_INK))
		letter.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		letter.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		letter.mouse_filter = Control.MOUSE_FILTER_IGNORE
		panel.add_child(letter)
	return panel


## A grid whose columns are at least 150 wide (.v2d-grid).
static func grid(width: float) -> GridContainer:
	var node := GridContainer.new()
	node.columns = 3 if width < 520.0 else int(floor((width + 10.0) / 160.0))  # phone: 3 per row
	node.add_theme_constant_override("h_separation", 10)
	node.add_theme_constant_override("v_separation", 10)
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return node


static func activity_text(state: SocialState, id: String) -> String:
	var bucket := "today" if id.begins_with("ai-") else String(state.activity.get(id, ""))
	return "Active today" if bucket == "today" else ("Active this week" if bucket == "week" else "")


static func tiles_label(tiles: int) -> String:
	return "%s garrisoned tile%s" % [HudScreenBase.num(tiles), "" if tiles == 1 else "s"]


## The unread bubble (.v2h-unread).
static func badge(text: String) -> Control:
	var panel := PanelContainer.new()
	var style := HudKit.box(RED, RED, 0, 8)
	style.content_margin_left = 6
	style.content_margin_right = 6
	panel.add_theme_stylebox_override("panel", style)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	panel.add_child(HudKit.label(text, HudKit.mono_bold_font, 10, Color.WHITE))
	return panel


## A text link ("◁ All empires").
static func link(text: String, on_press: Callable) -> Button:
	var button := Button.new()
	button.text = text
	button.flat = true
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.add_theme_font_override("font", HudKit.mono_font)
	button.add_theme_font_size_override("font_size", 12)
	button.add_theme_color_override("font_color", HudKit.GOLD)
	button.add_theme_color_override("font_hover_color", HudKit.TEXT)
	button.custom_minimum_size = Vector2(0, 34)
	button.pressed.connect(on_press)
	return button


static func style_input(node: Control) -> void:
	node.add_theme_font_override("font", HudKit.body_font)
	node.add_theme_font_size_override("font_size", 15)
	node.add_theme_color_override("font_color", HudKit.TEXT)
	node.add_theme_color_override("font_placeholder_color", Color(HudKit.MUTED, 0.7))
	node.add_theme_color_override("caret_color", HudKit.GOLD)
	node.add_theme_stylebox_override("normal", HudKit.box(Color(0.02, 0.02, 0.015), LINE, 8))
	node.add_theme_stylebox_override("focus", HudKit.box(Color(0.02, 0.02, 0.015), HudKit.GOLD, 8))


static func line_edit(placeholder: String, max_length: int) -> LineEdit:
	var edit := LineEdit.new()
	edit.placeholder_text = placeholder
	edit.max_length = max_length
	edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	edit.custom_minimum_size = Vector2(60, 36)
	style_input(edit)
	return edit


## A small labelled chip (envoy traits, trade item tags).
static func chip(text: String, color := HudKit.GOLD) -> Control:
	var panel := PanelContainer.new()
	var style := HudKit.box(Color(0, 0, 0, 0.3), Color(color, 0.6), 3)
	style.content_margin_left = 8
	style.content_margin_right = 8
	panel.add_theme_stylebox_override("panel", style)
	panel.add_child(HudKit.mono(text.to_upper(), color, 10))
	return panel


## A flow row for buttons that wraps on a phone.
static func flow() -> HFlowContainer:
	var node := HFlowContainer.new()
	node.add_theme_constant_override("h_separation", 6)
	node.add_theme_constant_override("v_separation", 6)
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return node


## The offer note row of the Deal screen (client-diplomacy-offer-note.ts):
## "Add a message", the treaty's preset lines as chips, and the "Optional" box.
const NOTE_TEXT := {"grow-in-peace": "Truce while we both grow?", "stop-the-bleeding": "This fight costs us both. Let's stop.", "quiet-border": "Let's keep our border quiet.",
	"common-enemy": "Join me against our common enemy?", "hold-the-region": "Together we hold this region.", "grow-together": "Let's grow side by side."}
const NOTES_FOR := {"truce": ["grow-in-peace", "stop-the-bleeding", "quiet-border"], "alliance": ["common-enemy", "hold-the-region", "grow-together"], "trade": []}


static func note_row() -> VBoxContainer:
	var row := HudKit.column(4)
	row.visible = false
	row.add_child(HudKit.mono("Add a message", HudKit.MUTED, 11))
	var chips := flow()
	chips.name = "Chips"
	row.add_child(chips)
	var edit := line_edit("Optional", 140)
	edit.name = "Edit"
	edit.text_changed.connect(func(_text: String) -> void: _mark_chips(row))
	row.add_child(edit)
	return row


static func _mark_chips(row: Control) -> void:
	var value := (row.get_node("Edit") as LineEdit).text.strip_edges()
	for chip: Button in row.get_node("Chips").get_children():
		chip.button_pressed = chip.text == value


## Shows the preset lines of the treaty on offer; a preset line of the other treaty is cleared, typed text stays.
static func sync_note(row: Control, kind: String) -> void:
	if not NOTES_FOR.has(kind) or String(row.get_meta("kind", "")) == kind:
		return
	row.set_meta("kind", kind)
	var edit := row.get_node("Edit") as LineEdit
	var chips := row.get_node("Chips")
	var lines: Array = (NOTES_FOR[kind] as Array).map(func(id: String) -> String: return NOTE_TEXT[id])
	if edit.text.strip_edges() in NOTE_TEXT.values() and not (edit.text.strip_edges() in lines):
		edit.text = ""
	for chip in chips.get_children():
		chips.remove_child(chip)
		chip.queue_free()
	chips.visible = not lines.is_empty()
	for text: String in lines:
		var chip := HudKit.button(text, false)
		chip.toggle_mode = true
		chip.add_theme_font_size_override("font_size", 11)
		chip.custom_minimum_size = Vector2(0, 28)
		chip.pressed.connect(func() -> void:
			edit.text = "" if edit.text.strip_edges() == text and not chip.button_pressed else text
			_mark_chips(row))
		chips.add_child(chip)
	_mark_chips(row)
