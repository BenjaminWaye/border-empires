class_name HudScreens
extends Control
## The full-screen sheets the HUD's destination buttons open: one modal sheet
## at a time over a dimmed map, with a title bar, a close button and a
## scrolling body. Each sheet's content is a HudScreenBase in its own file.

const SHEET_MAX := Vector2(900, 600)
const PHONE_WIDTH := 640.0
const SCRIPTS := {
	"Manifest": "res://scripts/hud_screen_research.gd",
	"AFC": "res://scripts/hud_screen_research.gd",
	"Towns": "res://scripts/hud_screen_towns.gd",
	"Diplomacy": "res://scripts/hud_screen_diplomacy.gd",
	"Ranks": "res://scripts/hud_screen_ranks.gd",
	"Chronicle": "res://scripts/hud_screen_chronicle.gd",
	"Profile": "res://scripts/hud_screen_profile.gd",
}

var session: LiveSession
var game: LiveGame
var _backdrop := ColorRect.new()
var _sheet := PanelContainer.new()
var _title := HudKit.label("", HudKit.title_font, 17, HudKit.GOLD)
var _note := HudKit.mono("", HudKit.MUTED, 11)
var _scroll := ScrollContainer.new()
var _body := HudKit.column(6)
var _footer := HudKit.column(6)
var _footer_wrap := PanelContainer.new()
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
	_backdrop.color = Color(0.01, 0.01, 0.02, 0.55)
	_backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	_backdrop.mouse_filter = Control.MOUSE_FILTER_STOP
	_backdrop.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			close())
	add_child(_backdrop)
	_build_sheet()
	if game != null and game.host != null and game.host.hud != null:
		game.host.hud.blockers.append(_backdrop)
	session.player_changed.connect(_heard.bind("player"))
	session.tech_changed.connect(_heard.bind("tech"))
	session.social_changed.connect(_heard.bind("social"))
	session.standings_changed.connect(_heard.bind("standings"))
	session.tiles_changed.connect(func(_indices: PackedInt32Array) -> void: _heard("tiles"))
	session.notice.connect(func(_text: String, _kind: String, _tile: int) -> void: _heard("notice"))
	get_viewport().size_changed.connect(_layout)


func _build_sheet() -> void:
	_sheet.add_theme_stylebox_override("panel", HudKit.box(Color(HudKit.PANEL, 0.98), HudKit.GILT, 0))
	_sheet.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(_sheet)
	var column := HudKit.column(0)
	_sheet.add_child(column)
	var bar := PanelContainer.new()
	var bar_style := HudKit.box(HudKit.PANEL_RAISED, HudKit.GILT, 8)
	bar_style.set_border_width_all(0)
	bar_style.border_width_bottom = 1
	bar_style.content_margin_left = 16
	bar.add_theme_stylebox_override("panel", bar_style)
	var head := HudKit.row(12)
	_title.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	head.add_child(_title)
	_note.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_note.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_note.clip_text = true
	head.add_child(_note)
	var shut := HudKit.button("×", false)
	shut.add_theme_font_override("font", HudKit.mono_bold_font)
	shut.add_theme_font_size_override("font_size", 18)
	shut.custom_minimum_size = Vector2(44, 40)
	shut.pressed.connect(close)
	head.add_child(shut)
	bar.add_child(head)
	column.add_child(bar)
	_scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	var grabber := HudKit.box(HudKit.GILT, HudKit.GILT, 0)
	grabber.content_margin_left = 3
	grabber.content_margin_right = 3
	var bar_node := _scroll.get_v_scroll_bar()
	for state: String in ["grabber", "grabber_highlight", "grabber_pressed"]:
		bar_node.add_theme_stylebox_override(state, grabber)
	bar_node.add_theme_stylebox_override("scroll", HudKit.box(Color(0, 0, 0, 0.25), Color.TRANSPARENT, 0))
	var pad := MarginContainer.new()
	pad.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for side: String in ["left", "top", "right", "bottom"]:
		pad.add_theme_constant_override("margin_" + side, 12)
	_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	pad.add_child(_body)
	_scroll.add_child(pad)
	column.add_child(_scroll)
	var footer_style := HudKit.box(HudKit.PANEL_RAISED, HudKit.GILT, 12)
	footer_style.set_border_width_all(0)
	footer_style.border_width_top = 1
	_footer_wrap.add_theme_stylebox_override("panel", footer_style)
	_footer_wrap.add_child(_footer)
	column.add_child(_footer_wrap)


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
	_current.build_footer(_footer)
	_footer_wrap.visible = _footer.get_child_count() > 0
	visible = true
	_scroll.scroll_vertical = 0
	_layout()
	_rebuild(false)


func close() -> void:
	visible = false
	_current = null
	_name = ""
	_clear(_body)
	_clear(_footer)
	var focused := get_viewport().gui_get_focus_owner()
	if focused != null:
		focused.release_focus()


func is_open() -> bool:
	return visible


func is_phone() -> bool:
	return get_viewport_rect().size.x < PHONE_WIDTH


## Width the body's rows have to work with, in logical pixels.
func body_width() -> float:
	return _sheet.size.x - 36.0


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
	_title.text = _current.title().to_upper()
	_note.text = _current.note()
	_current.build(_body)
	if keep_scroll and at > 0:
		await get_tree().process_frame
		_scroll.scroll_vertical = at


func _layout() -> void:
	if not visible:
		return
	var view := get_viewport_rect().size
	var margin := 8.0 if view.x < PHONE_WIDTH else 24.0
	var top := margin
	var bottom := margin
	if OS.has_feature("mobile"):
		var pixel := float(get_viewport().get_window().size.x) / maxf(view.x, 1.0)
		var safe := DisplayServer.get_display_safe_area()
		if safe.size.y > 0:
			top += safe.position.y / pixel
			bottom += maxf(float(DisplayServer.screen_get_size().y - safe.end.y), 0.0) / pixel
	var room := Vector2(view.x - margin * 2.0, view.y - top - bottom)
	var size := room if view.x < PHONE_WIDTH else Vector2(minf(room.x, SHEET_MAX.x), minf(room.y, SHEET_MAX.y))
	_sheet.custom_minimum_size = Vector2.ZERO
	_sheet.size = size
	_sheet.position = Vector2((view.x - size.x) * 0.5, top + (room.y - size.y) * 0.5).floor()
	_dirty = true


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
