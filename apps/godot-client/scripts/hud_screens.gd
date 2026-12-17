class_name HudScreens
extends Control
## The screens the HUD's crest and bubbles open, framed as the web client
## frames them (client-hud-v2-screens.css): the resource bar and the bubbles
## stay, the map dims behind a title row with a "◁ Map" button, and the
## screen's own panels fill the rest. Chronicle is a drawer over the live
## map instead. Each screen's content is a HudScreenBase in its own file.

const PHONE_WIDTH := 900.0
const SCRIPTS := {
	"Manifest": "res://scripts/hud_screen_manifest.gd",
	"AFC": "res://scripts/hud_screen_afc.gd",
	"Towns": "res://scripts/hud_screen_towns.gd",
	"Town": "res://scripts/hud_screen_town.gd",
	"Diplomacy": "res://scripts/hud_screen_diplomacy.gd",
	"Ranks": "res://scripts/hud_screen_ranks.gd",
	"Chronicle": "res://scripts/hud_screen_chronicle.gd",
	"Profile": "res://scripts/hud_screen_profile.gd",
	"Player": "res://scripts/hud_screen_player.gd",
	"Deal": "res://scripts/hud_screen_deal.gd",
	"Messages": "res://scripts/hud_screen_messages.gd",
	"Crest": "res://scripts/hud_screen_cosmetics.gd",
	"Charges": "res://scripts/hud_screen_charges.gd",
	"Economy": "res://scripts/hud_panel_economy.gd",
	"Integrity": "res://scripts/hud_panel_integrity.gd",
	"Manpower": "res://scripts/hud_panel_manpower.gd",
}

## Bubble the HUD lights for each screen (client-hud-v2-nav.ts).
const BUBBLES := {"Manifest": "manifest", "Towns": "towns", "Town": "towns", "AFC": "afc", "Diplomacy": "diplomacy", "Deal": "diplomacy", "Messages": "diplomacy", "Ranks": "ranks", "Chronicle": "chronicle", "Profile": "self", "Crest": "self", "Charges": "self"}

var session: LiveSession
var game: LiveGame
var _backdrop := TextureRect.new()
var _head := Control.new()
var _title := HudKit.label("", HudKit.title_font, 24, HudKit.GOLD)
var _hint := HudKit.label("", HudKit.body_regular_font, 12, HudKit.MUTED)
## The right-hand figures; a screen may style them with note_rich() BBCode.
var _note := RichTextLabel.new()
var _back: Button
var _close: Button
var _drawer := PanelContainer.new()
var _frame := VBoxContainer.new()
var _scroll := ScrollContainer.new()
var _body := HudKit.column(6)
var _footer := HudKit.column(6)
var _made := {}
var _current: HudScreenBase
var _name := ""
var _dirty := false
var _clock := 0.0


func setup(live_session: LiveSession, live_game: LiveGame) -> void:
	session = live_session
	game = live_game
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	visible = false
	_backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_backdrop.stretch_mode = TextureRect.STRETCH_SCALE
	_backdrop.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	_backdrop.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(_backdrop)
	_build_frame()
	var hud := _hud()
	if hud != null:
		hud.blockers.append(_backdrop)
		hud.blockers.append(_drawer)
		hud.blockers.append(_frame)  # a docked side panel has no drawer behind it
		_frame.set_meta("covers", func(point: Vector2) -> bool: return not (_current != null and _current.has_method("covers")) or _current.call("covers", point))
		hud.keep_chrome_above.call_deferred(self)
	session.player_changed.connect(_heard.bind("player"))
	session.tech_changed.connect(_heard.bind("tech"))
	session.social_changed.connect(_heard.bind("social"))
	session.standings_changed.connect(_heard.bind("standings"))
	session.tiles_changed.connect(func(_indices: PackedInt32Array) -> void: _heard("tiles"))
	session.notice.connect(func(_text: String, _kind: String, _tile: int) -> void: _heard("notice"))
	get_viewport().size_changed.connect(_layout)


func _hud() -> Hud:
	return game.host.hud as Hud if game != null and game.host != null else null


## .v2s-head (title, hint, ◁ Map, right-hand figures), the chronicle drawer's
## frame, and the body both share (client-hud-v2-screens.css).
func _build_frame() -> void:
	_head.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_head)
	HudKit.track(_title, 2.88)
	_note.bbcode_enabled = true
	_note.fit_content = true
	_note.scroll_active = false
	_note.autowrap_mode = TextServer.AUTOWRAP_OFF
	_note.add_theme_font_override("normal_font", HudKit.mono_font)
	_note.add_theme_font_override("bold_font", HudKit.mono_bold_font)
	for kind: String in ["normal_font_size", "bold_font_size"]:
		_note.add_theme_font_size_override(kind, 12)
	_note.add_theme_color_override("default_color", HudKit.TAN)
	_note.mouse_filter = Control.MOUSE_FILTER_IGNORE
	# A long hint ends in "…" before ◁ Map instead of running under it.
	_hint.clip_text = true
	_hint.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	for node: Control in [_title, _hint, _note]:
		_head.add_child(node)
	_back = HudKit.back_button()
	_back.pressed.connect(close)
	_head.add_child(_back)
	_close = HudKit.close_button()
	_close.pressed.connect(close)
	_head.add_child(_close)
	var edge := HudKit.box(Color(0.059, 0.051, 0.039, 0.96), HudKit.GILT, 0)
	_drawer.add_theme_stylebox_override("panel", edge)
	_drawer.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(_drawer)
	move_child(_drawer, _head.get_index())
	_frame.add_theme_constant_override("separation", 8)
	add_child(_frame)
	_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	HudKit.thin_scrollbar(_scroll.get_v_scroll_bar())
	_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_scroll.add_child(_body)
	_frame.add_child(_scroll)
	_frame.add_child(_footer)


## Opens a screen by its HUD name; opening the one already open closes it.
func open(screen: String) -> void:
	if not SCRIPTS.has(screen):
		push_warning("HudScreens: no screen named %s" % screen)
		return
	if visible and _name == screen:
		close()
		return
	if not _made.has(screen):
		var made: HudScreenBase = (load(SCRIPTS[screen]) as GDScript).new()
		made.session = session
		made.game = game
		made.host = self
		made.name = screen
		_made[screen] = made
	_name = screen
	_current = _made[screen]
	_clear(_footer)
	_current.opened()
	(_back.get_node("Row").get_child(1) as Label).text = _current.call("back_label") if _current.has_method("back_label") else "Map"  # "◁ Diplomacy" (HudScreenPlayer)
	_current.build_footer(_footer)
	_footer.visible = _footer.get_child_count() > 0
	visible = true
	_scroll.scroll_vertical = 0
	var hud := _hud()
	if hud != null:
		# A docked side panel keeps all the map chrome and lights no bubble (a phone's sheet covers it).
		var chrome: int = _current.call("chrome") if _current.has_method("chrome") else 0
		hud.set_screen("" if _current.dock() and not is_phone() else String(BUBBLES.get(screen, "other")), _current.drawer(), chrome)
	_layout()
	_rebuild(false)


func close() -> void:
	var back: String = _current.call("back_to") if _current != null and _current.has_method("back_to") else ""
	if back != "":  # a rival's profile goes back to the screen it was opened from (HudScreenPlayer)
		open(back)
		return
	visible = false
	_current = null
	_name = ""
	_clear(_body)
	_clear(_footer)
	var hud := _hud()
	if hud != null:
		hud.set_screen("", false)
	var focused := get_viewport().gui_get_focus_owner()
	if focused != null:
		focused.release_focus()


func is_open() -> bool:
	return visible


## The web client's compact layout: `(max-width: 900px)`.
func is_phone() -> bool:
	return get_viewport_rect().size.x <= PHONE_WIDTH


## Width and height the body has to work with, in logical pixels.
func body_width() -> float:
	return _frame.size.x - (0.0 if _current != null and _current.fills() else 8.0)


## Asks for the open screen to be drawn again on the next frame.
func refresh() -> void:
	_dirty = true


func _heard(what: String) -> void:
	if _current != null and what in _current.listens():
		_dirty = true


func _clear(box: Control) -> void:
	for child in box.get_children():
		box.remove_child(child)
		child.queue_free()


func _rebuild(keep_scroll := true) -> void:
	_dirty = false
	_clock = 0.0
	if _current == null:
		return
	var at := _scroll.scroll_vertical
	_clear(_body)
	_title.text = _current.title()
	_hint.text = _current.hint()
	var rich := _current.note_rich()
	_note.text = rich if rich != "" else _current.note().replace("[", "[lb]")
	# The head's height depends on these texts (a phone's figures row), so the
	# frame is laid out again now that they are set, before the body is built.
	_layout()
	_dirty = false
	_current.build(_body)
	if keep_scroll and at > 0:
		await get_tree().process_frame
		_scroll.scroll_vertical = at


func _layout() -> void:
	if not visible or _current == null:
		return
	var view := get_viewport_rect().size
	var phone := is_phone()
	var hud := _hud()
	var top := (hud.safe_top() if hud != null else 0.0) + (56.0 if phone else 140.0)
	var bottom := (hud.nav_inset() if hud != null and phone else 16.0)
	# Phone screens: .v2s-body sits 6px in from the sides and 6px above the tab bar.
	var side := 6.0 if phone else 16.0
	if phone:
		bottom += 6.0
	var drawer := _current.drawer()
	var dock := _current.dock()
	# A bare screen (the Town screen) lays out its own panels over the whole view.
	var bare: bool = _current.has_method("bare") and _current.call("bare")
	_backdrop.visible = not drawer and not dock and not bare
	# A bare screen's own panels take taps; the map between them gets the rest (the web town screen).
	for node: Control in [_frame, _scroll, _body]:
		node.mouse_filter = Control.MOUSE_FILTER_IGNORE if bare else Control.MOUSE_FILTER_PASS
	_drawer.visible = drawer
	_head.visible = not dock and not bare
	_back.visible = not drawer
	_close.visible = drawer
	_backdrop.texture = HudKit.wash(phone)
	_title.add_theme_font_size_override("font_size", 20 if drawer else (17 if phone else 24))
	_hint.add_theme_font_size_override("font_size", 11 if phone else 12)
	HudKit.track(_title, 2.0 if drawer else (1.36 if phone else 2.88))
	var area := Rect2(side, top, view.x - side * 2.0, view.y - top - bottom)
	if drawer and phone:
		# A bottom sheet over the map (client-hud-v2-compact-screens.css).
		var height := minf(505.0, view.y - bottom - 120.0)
		area = Rect2(0, view.y - bottom - height, view.x, height)
	elif drawer:
		area = Rect2(16, top, minf(432.0, view.x - 32.0), view.y - top - 16.0)
	elif dock:
		area = HudPanelDock.area(view, phone, hud)
	elif bare:
		area = Rect2(Vector2.ZERO, view)
	area.size.y -= SocialGuideCard.screen_cut(_name) if phone else 0.0  # the guide's foot strip
	var edge: StyleBoxFlat = _drawer.get_theme_stylebox("panel")
	edge.set_border_width_all(1)
	edge.set_corner_radius_all(0)
	if drawer and phone:
		edge.set_border_width_all(0)
		edge.border_width_top = 1
		edge.corner_radius_top_left = 14
		edge.corner_radius_top_right = 14
	_drawer.position = area.position
	_drawer.size = area.size
	_head.position = area.position + (Vector2(14, 12) if drawer else Vector2.ZERO)
	_head.size = Vector2(area.size.x - (28.0 if drawer else 0.0), 0)
	_place_head()
	var head_height := 50.0 if drawer else (104.0 if phone and _note.text != "" else 52.0)
	if drawer and phone:
		head_height = 56.0
	elif dock or bare:
		head_height = 0.0
	var cap := _current.max_width()
	var width := area.size.x if cap <= 0.0 else minf(area.size.x, cap)
	_frame.position = Vector2(area.position.x + (area.size.x - width) * 0.5, area.position.y + head_height).floor()
	_frame.size = Vector2(width, area.size.y - head_height)
	var fills := _current.fills()
	_scroll.vertical_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED if fills else ScrollContainer.SCROLL_MODE_AUTO
	_body.size_flags_vertical = Control.SIZE_EXPAND_FILL if fills else Control.SIZE_FILL
	_dirty = true


## Title, hint and ◁ Map in a row; the figures right-aligned, or on a second
## row on a phone (.v2s-head).
func _place_head() -> void:
	if _current == null:
		return
	var phone := is_phone()
	var drawer := _current.drawer()
	var width := _head.size.x
	var row := 30.0 if drawer else (44.0 if phone else 38.0)
	for node: Control in [_title, _hint, _note, _back, _close]:
		node.reset_size()
	_title.position = Vector2(0, (row - _title.size.y) * 0.5)
	var gap := 10.0 if phone or drawer else 18.0
	_hint.position = Vector2(_title.size.x + gap, (row - _hint.size.y) * 0.5 + 1.0)
	_hint.visible = _hint.text != ""
	var hint_font := _hint.get_theme_font("font")
	_hint.size.x = hint_font.get_string_size(_hint.text, HORIZONTAL_ALIGNMENT_LEFT, -1, _hint.get_theme_font_size("font_size")).x + 2.0
	if drawer:
		_close.position = Vector2(width - _close.size.x, 0)
		_hint.size.x = clampf(_close.position.x - _hint.position.x - gap, 0.0, _hint.size.x)
		_note.visible = false
		return
	_back.custom_minimum_size.y = row
	_back.get_node("Row/Key").visible = not phone
	_back.reset_size()
	_note.visible = _note.text != ""
	if phone:
		_back.position = Vector2(width - _back.size.x, 0)
		_hint.size.x = clampf(_back.position.x - _hint.position.x - gap, 0.0, _hint.size.x)
		_note.position = Vector2(0, 54.0 + (24.0 - _note.size.y) * 0.5)
	else:
		_back.position = Vector2(_hint.position.x + (_hint.size.x + gap if _hint.visible else 0.0), 0)
		_note.position = Vector2(width - _note.size.x, (row - _note.size.y) * 0.5)


func _process(delta: float) -> void:
	if not visible or _current == null:
		return
	_clock += delta
	var every := _current.interval()
	if every > 0.0 and _clock >= every:
		_dirty = true
	# A redraw replaces the buttons, so it waits while one is held down.
	if _dirty and not Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT):
		_rebuild()


func _input(event: InputEvent) -> void:
	if visible and event.is_action_pressed("ui_cancel"):
		close()
		get_viewport().set_input_as_handled()
