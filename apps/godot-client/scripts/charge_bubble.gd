class_name ChargeBubble
extends Control
## The sealed-charges bubble and the crest pointer (client-house-charges-
## bubble.ts, -crest-pointer.ts). A bobbing orb of three face-down cards with a
## note, "Your House has handed you N sealed charges. Keep K. See charges ›",
## until the charges are opened or the note's x is pressed; after that the orb
## stays docked and still with "x/K held", and while Show on map highlights a
## charge the note names it with "‹ Back to cards". After the x a note hovers
## over the crest for a few seconds: "You can find your charges again here".

const PARCHMENT := Color("f2e8d3")
const NOTE_WIDTH := 200.0
const ORB := 58.0
const DOCKED_ORB := 46.0

var game: LiveGame
var _state: ChargeState
var _orb := Control.new()
var _note := PanelContainer.new()
var _note_label := Label.new()
var _note_extra := RichTextLabel.new()
var _extra_box := PanelContainer.new()
var _close := Button.new()
var _pointer := PanelContainer.new()
var _tail := Control.new()
var _clock := 0.0
var _key := ""


static func attach(live: LiveGame) -> ChargeBubble:
	var bubble := ChargeBubble.new()
	bubble.game = live
	bubble.name = "ChargeBubble"
	live.host.hud.add_child(bubble)
	ChargeTestInject.attach(live)
	return bubble


func _ready() -> void:
	_state = ChargeState.of(game.session)
	_state.game = game
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_orb.mouse_filter = Control.MOUSE_FILTER_STOP
	_orb.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	_orb.draw.connect(_draw_orb)
	_orb.gui_input.connect(_orb_input)
	add_child(_orb)
	_build_note()
	_note.add_to_group(SocialGuideCard.AVOID_GROUP)
	_build_pointer()
	_state.changed.connect(func() -> void: _key = "")
	visible = false


func _callout_box() -> FlowGradientBox:
	var box := FlowGradientBox.make(Color("241812"), Color("241812"), ChargeArt.BRASS_300, 5.0, 9.0, 6.0)
	box.shadow = Color(0, 0, 0, 0.53)
	box.shadow_size = 6.0
	return box


func _build_note() -> void:
	_note.add_theme_stylebox_override("panel", _callout_box())
	_note.mouse_filter = Control.MOUSE_FILTER_STOP
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 4)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 3)
	column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_note_label.add_theme_font_override("font", HudKit.body_font)
	_note_label.add_theme_font_size_override("font_size", 12)
	_note_label.add_theme_color_override("font_color", ChargeArt.BRASS_100)
	_note_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_note_label.custom_minimum_size.x = 150
	_note_label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_child(_note_label)
	# .hcb-speech-cta: parchment, underlined; while a charge is shown, .hcb-focus-back: a brass pill.
	_note_extra.bbcode_enabled = true
	_note_extra.fit_content = true
	_note_extra.scroll_active = false
	_note_extra.autowrap_mode = TextServer.AUTOWRAP_OFF
	_note_extra.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_note_extra.add_theme_font_override("normal_font", HudKit.body_bold_font)
	_note_extra.add_theme_font_size_override("normal_font_size", 12)
	_note_extra.add_theme_color_override("default_color", PARCHMENT)
	_extra_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_extra_box.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	_extra_box.add_child(_note_extra)
	column.add_child(_extra_box)
	row.add_child(column)
	_close.text = "×"
	_close.flat = true
	_close.focus_mode = Control.FOCUS_NONE
	_close.custom_minimum_size = Vector2(30, 30)
	_close.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	_close.add_theme_color_override("font_color", PARCHMENT)
	_close.add_theme_font_size_override("font_size", 16)
	_close.pressed.connect(_dismiss)
	row.add_child(_close)
	_note.add_child(row)
	_note.gui_input.connect(_note_input)
	add_child(_note)
	_tail.size = Vector2(12, 12)
	_tail.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_tail.draw.connect(_draw_tail)
	add_child(_tail)


func _build_pointer() -> void:
	_pointer.add_theme_stylebox_override("panel", _callout_box())
	_pointer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var label := Label.new()
	label.text = "You can find your charges again here"
	label.add_theme_font_override("font", HudKit.body_font)
	label.add_theme_font_size_override("font_size", 12)
	label.add_theme_color_override("font_color", ChargeArt.BRASS_100)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.custom_minimum_size.x = 170
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_pointer.add_child(label)
	_pointer.visible = false
	_pointer.z_index = 60  # over the tracker and the bars, as the web's z 60
	add_child(_pointer)


func _phone() -> bool:
	return get_viewport_rect().size.x <= HudScreens.PHONE_WIDTH


# ---- input -----------------------------------------------------------------

func _orb_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed:
		_open()


func _note_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and event.pressed and not _close.get_global_rect().has_point(event.global_position):
		_open()


func _open() -> void:
	_state.clear_focus()
	game.open_screen("Charges")


func _dismiss() -> void:
	if not _state.focused().is_empty():
		_state.clear_focus()
		return
	_state.mark_handled()
	_state.pointer_showing()


# ---- layout and state --------------------------------------------------------

func _process(delta: float) -> void:
	_clock += delta
	var screens := game.screens as HudScreens
	var shown := _state.has_payload() and not _state.charges().is_empty() and not (screens != null and screens.is_open())
	visible = shown
	if not shown:
		_pointer.visible = false
		return
	var docked := _state.docked()
	var focus := not _state.focused().is_empty()
	var size_px := DOCKED_ORB if docked else ORB
	_orb.size = Vector2(size_px, size_px)
	var phone := _phone()
	var base := phone_spot(docked, get_viewport_rect().size.y) if phone else Vector2(312.0, 157.0)
	if not phone:  # beside the tracker column, never under it (the web's is 280 wide)
		var tracker: Variant = game.host.hud.get("_tracker")
		if tracker is Control and tracker.visible:
			base.x = maxf(base.x, (tracker as Control).get_global_rect().end.x + 16.0)
	var bob := 0.0 if docked else -3.0 - sin(_clock * TAU / 2.4) * 3.0
	_orb.position = base + Vector2(0.0, bob)
	var note_on := not docked or focus
	_note.visible = note_on
	_tail.visible = note_on
	if note_on:
		_note_label.text = _note_text(docked, focus)
		_note_extra.text = "‹ Back to cards" if focus else "[u]See charges ›[/u]"
		var pill: StyleBox = FlowGradientBox.make(Color("241812"), Color("241812"), ChargeArt.BRASS_300, 999.0, 10.0, 4.0) if focus else StyleBoxEmpty.new()
		_extra_box.add_theme_stylebox_override("panel", pill)
		_note.custom_minimum_size = Vector2(0, 0)
		_note.size = Vector2(0, 0)
		_note.position = _orb.position + Vector2(size_px + 8.0, 0.0)
		_note_label.custom_minimum_size.x = 164 if not focus else 190
		_note.reset_size()
		_tail.position = _note.position + Vector2(-8.0, _note.size.y * 0.5 - 6.0)
	_orb.queue_redraw()
	_place_pointer()


## Docked, the cards show what the map has just centred on: they stand near the bottom, off it (.is-below-map).
static func phone_spot(docked: bool, height: float) -> Vector2:
	return Vector2(14.0, height - 58.0 - 68.0 - DOCKED_ORB if docked else 282.0)


func _note_text(docked: bool, focus: bool) -> String:
	if focus:
		return "Showing: " + String(_state.focused()["title"])
	var count := _state.charges().size()
	return "Your House has handed you %d sealed charges. Keep %d." % [count, _state.wanted()]


func _place_pointer() -> void:
	var show := _state.docked() and _state.pointer_active()
	_pointer.visible = show
	if not show:
		return
	for bubble: Variant in game.host.hud._bubbles:
		if bubble is Control and bubble.get("key") == "self" and bubble.is_visible_in_tree():
			var box: Rect2 = bubble.get_global_rect()
			_pointer.reset_size()
			var above := box.position.y > get_viewport_rect().size.y / 2.0
			var left := maxf(8.0, box.position.x + box.size.x / 2.0 - 22.0)
			var top := box.position.y - _pointer.size.y - 10.0 if above else box.end.y + 10.0
			_pointer.position = Vector2(left, top)
			return
	_pointer.visible = false


# ---- drawing -----------------------------------------------------------------

func _draw_orb() -> void:
	var s := _orb.size
	var centre := s * 0.5
	var r := s.x * 0.5
	_orb.draw_circle(centre + Vector2(0, 3), r, Color(0, 0, 0, 0.35))
	_orb.draw_circle(centre, r, ChargeArt.BRASS_300)
	_orb.draw_circle(centre, r - 1.0, Color("241812"))
	_orb.draw_circle(centre + Vector2(-r * 0.2, -r * 0.25), r * 0.7, Color("3c2919"))
	var scale := 0.8 if _state.docked() else 1.0
	var width := 20.0 * scale
	var height := floorf(width * 88.0 / 63.0)
	var pivot := centre + Vector2(0.0, height * 0.55)
	var face_kind := ""
	var focus := _state.focused()
	if not focus.is_empty():
		face_kind = String(focus["kind"])
	for i in 3:
		var angle := deg_to_rad((i - 1) * 16.0)
		_orb.draw_set_transform(pivot, angle, Vector2.ONE)
		var rect := Rect2(Vector2(-width * 0.5, -height * 1.1), Vector2(width, height))
		if i == 1 and face_kind != "":
			continue
		_draw_back(rect)
	_orb.draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)
	if face_kind != "":
		var tones := ChargeArt.frame(face_kind)
		var face := Rect2(centre + Vector2(-12.0 * scale, -17.0 * scale), Vector2(24.0 * scale, 34.0 * scale))
		_orb.draw_rect(face.grow(2), Color("0f0d0a"))
		_orb.draw_rect(face, tones[0])
		_orb.draw_rect(face.grow(-2), ChargeArt.ART_BOTTOM)
		var emblem := ChargeArt.emblem(face_kind)
		if emblem != null:
			_orb.draw_texture_rect(emblem, face.grow(-3), false)
	if _state.docked():
		var held := _state.charges().filter(func(c: Dictionary) -> bool: return c["kept"] == true and c["held"] == true).size()
		var text := "%d/%d held" % [held, _state.wanted()]
		var font := HudKit.mono_bold_font
		var tw := font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, 10).x
		var tag := Rect2(Vector2(s.x - tw - 10.0 + 6.0, s.y - 14.0), Vector2(tw + 10.0, 17.0))
		var badge := HudKit.box(Color("241812"), ChargeArt.BRASS_300, 0, 8)
		badge.set_border_width_all(1)
		_orb.draw_style_box(badge, tag)
		_orb.draw_string(font, tag.position + Vector2(5.0, 12.0), text, HORIZONTAL_ALIGNMENT_LEFT, -1, 10, ChargeArt.BRASS_100)


func _draw_back(rect: Rect2) -> void:
	_orb.draw_texture_rect(ChargeArt.back_texture(), rect, false)


## .sp-callout-tail-left: an 8 px square turned 45 degrees on the note's left edge, brass on its outer two sides.
func _draw_tail() -> void:
	var c := Vector2(6, 6)
	var r := 5.66
	var points := PackedVector2Array([c + Vector2(0, -r), c + Vector2(r, 0), c + Vector2(0, r), c + Vector2(-r, 0)])
	_tail.draw_colored_polygon(points, Color("241812"))
	_tail.draw_line(points[3], points[2], ChargeArt.BRASS_300, 1.0)
	_tail.draw_line(points[3], points[0], ChargeArt.BRASS_300, 1.0)
