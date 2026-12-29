class_name HudBubble
extends PanelContainer
## One of the HUD's screen buttons (client-hud-v2-nav.ts, client-hud-v2.css):
## a 68x66 ink tile with the nav icon and an Arial label, lit gold while its
## screen is open, with a red count badge; or the crest, the House colour with
## its emblem. On a phone the same buttons fill the tab bar
## (client-hud-v2-compact.css: flex 1, 22px icons, 10-11px labels).

signal pressed(key: String)

var key := ""
var _label: Label
var _icon: TextureRect
var _icon_lit: TextureRect
var _face: Control
var _overlay := Control.new()
var _badge := PanelContainer.new()
var _badge_text := HudKit.mono("", Color.WHITE, 10)
var _active := false
var _compact := false
var _hover := false
var _color := HudKit.GILT
var _info := false


## A screen bubble: `icon` is a file under res://icons.
func setup(bubble_key: String, caption: String, icon: String) -> HudBubble:
	key = bubble_key
	var column := HudKit.column(5)
	column.alignment = BoxContainer.ALIGNMENT_CENTER
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var art := Control.new()
	art.custom_minimum_size = Vector2(24, 24)
	art.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_icon = HudKit.icon(icon, 24)
	_icon_lit = HudKit.icon(icon, 24, true)
	for rect: TextureRect in [_icon, _icon_lit]:
		rect.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		art.add_child(rect)
	column.add_child(art)
	_label = HudKit.label(caption, HudKit.sans_font(), 12, HudKit.TEXT)
	_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(_label)
	add_child(column)
	_finish()
	return self


## The crest: the House colour with its emblem (a crest drawing or the initial).
func setup_crest() -> HudBubble:
	key = "self"
	_finish()
	return self


func set_face(initial: String, crest: Texture2D, color: Color) -> void:
	if _face != null and String(_face.get_meta("face", "")) == "%s|%s" % [initial, crest] and color == _color:
		return
	_color = color
	if _face != null:
		remove_child(_face)
		_face.queue_free()
	if crest != null:
		var rect := TextureRect.new()
		rect.texture = crest
		rect.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		rect.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		rect.custom_minimum_size = Vector2(32, 32)
		_face = rect
	else:
		var letter := HudKit.label(initial, HudKit.title_font, 25, Color.WHITE)
		letter.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.9))
		letter.add_theme_constant_override("shadow_offset_y", 1)
		letter.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		letter.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		_face = letter
	_face.set_meta("face", "%s|%s" % [initial, crest])
	_face.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_face.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	_face.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	add_child(_face)
	move_child(_overlay, -1)
	_style()


func _finish() -> void:
	custom_minimum_size = Vector2(68, 66)
	mouse_filter = Control.MOUSE_FILTER_STOP
	mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	_badge.visible = false
	_badge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_badge_text.add_theme_font_override("font", HudKit.mono_bold_font)
	_badge_text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_badge_text.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_badge.add_child(_badge_text)
	_overlay.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_overlay.add_child(_badge)
	add_child(_overlay)
	mouse_entered.connect(func() -> void:
		_hover = true
		_style())
	mouse_exited.connect(func() -> void:
		_hover = false
		_style())
	gui_input.connect(func(event: InputEvent) -> void:
		if (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed):
			accept_event()
			pressed.emit(key))
	_style()


func set_active(on: bool) -> void:
	if on != _active:
		_active = on
		_style()


## A count, or a short text such as a gained rank; "" and "0" hide it. `info` is
## the quiet chip style of Chronicle and Ranks instead of red.
func set_badge(what: String, info := false) -> void:
	_badge.visible = what != "" and what != "0"
	if not _badge.visible or (_badge_text.text == what and info == _info):
		return
	_info = info
	_badge_text.text = what
	var style := HudKit.box(HudKit.CHIP if info else HudKit.RED, HudKit.EDGE if info else HudKit.RED, 0, 9)
	style.set_border_width_all(1 if info else 0)
	style.content_margin_left = 4
	style.content_margin_right = 4
	_badge.add_theme_stylebox_override("panel", style)
	_badge.custom_minimum_size = Vector2(18, 18)
	_badge_text.add_theme_color_override("font_color", HudKit.TAN if info else Color.WHITE)


func set_compact(phone: bool) -> void:
	if phone == _compact:
		return
	_compact = phone
	custom_minimum_size = Vector2(0, 0) if phone else Vector2(68, 66)
	size_flags_horizontal = Control.SIZE_EXPAND_FILL if phone else Control.SIZE_FILL
	if _label != null:
		_label.add_theme_font_size_override("font_size", 11 if phone else 12)
		(_label.get_parent() as VBoxContainer).add_theme_constant_override("separation", 3 if phone else 5)
		var art := _icon.get_parent() as Control
		art.custom_minimum_size = Vector2(22, 22) if phone else Vector2(24, 24)
	if _face is Label:
		(_face as Label).add_theme_font_size_override("font_size", 22 if phone else 25)
	_style()


func _process(_delta: float) -> void:
	if _badge.visible:
		# Badge sits over the top-right corner (top: -3px; right: 6px, 1px on a phone).
		_badge.reset_size()
		# A text is about as wide as the bubble, so it is centred.
		var is_text := not _badge_text.text.is_valid_int()
		var x := (size.x - _badge.size.x) * 0.5 if is_text else size.x - _badge.size.x - (1.0 if _compact else 6.0)
		# On a phone it is wider: above the bar, clear of the Diplomacy count and the Chronicle button.
		if is_text and _compact:
			x = -_badge.size.x  # and left of its bubble, where the manpower orb ends
		_badge.position = Vector2(x, -_badge.size.y - 4.0 if is_text and _compact else -3.0) - _overlay.position
		_badge.z_index = 1 if is_text else 0


func _style() -> void:
	var style: StyleBoxFlat
	if key == "self":
		style = HudKit.box(_color, HudKit.GOLD_HI, 0, 5 if _compact else 8)
		style.set_border_width_all(2 if _active else 0)
	elif _active:
		style = HudKit.box(HudKit.GOLD, HudKit.GOLD_HI, 0, 5 if _compact else 8)
	else:
		style = HudKit.box(HudKit.CHIP if _hover else HudKit.INK_SOLID, HudKit.GOLD if _hover else HudKit.GILT, 0, 5 if _compact else 8)
	style.content_margin_top = 4 if not _compact else 2
	style.content_margin_bottom = 4 if not _compact else 2
	style.content_margin_left = 2 if not _compact else 1
	style.content_margin_right = 2 if not _compact else 1
	add_theme_stylebox_override("panel", style)
	if _label != null:
		_label.add_theme_color_override("font_color", HudKit.INK_SOLID if _active else HudKit.TEXT)
		_icon.visible = not _active
		_icon_lit.visible = _active
