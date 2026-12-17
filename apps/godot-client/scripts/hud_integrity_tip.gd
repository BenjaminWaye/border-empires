class_name HudIntegrityTip
extends PanelContainer
## The Integrity drop tip (client-hud-v2-integrity-tip.ts, -tip.css): a small
## dropdown pinned under the bar's Integrity chip saying how far Integrity fell
## and why. It shows the session's drop notice (HudFigures.integrity_drop) for
## SHOW_MS of time the player can see it (on the map, window not minimised);
## one never seen within STALE_MS is old news. Opening the Integrity panel
## dismisses it. Tapping it opens the panel with weak tiles shown; × closes it.

const SHOW_MS := 12000.0
const STALE_MS := 600000.0
const PANEL := "Integrity"

var _hud: Hud
var _head := HudKit.mono("", HudKit.RED_HI, 12)
var _cause := HudKit.mono("", HudKit.MUTED, 11)
## Per notice (keyed by its `at`): when it first could be seen, and whether it was closed.
var _at := -1.0
var _shown_from := -1.0
var _dismissed := false
var _arrow_right := 22.0
## hud-v2-integrity-tip-in: 180ms ease-out from 4px up and transparent.
var _slide := 0.0


func _init(hud: Hud) -> void:
	_hud = hud


func _ready() -> void:
	visible = false
	mouse_filter = Control.MOUSE_FILTER_STOP
	_hud.blockers.append(self)  # the camera ignores clicks on it
	var face := HudKit.box(HudKit.INK_SOLID, HudKit.RED, 0, 6)
	face.shadow_color = Color(0, 0, 0, 0.5)
	face.shadow_size = 20
	face.shadow_offset = Vector2(0, 8)
	add_theme_stylebox_override("panel", face)
	var row := HudKit.row(0)
	var open := Button.new()
	open.flat = true
	open.focus_mode = Control.FOCUS_NONE
	open.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	open.pressed.connect(_open)
	var pad := MarginContainer.new()
	for side: Array in [["left", 10], ["right", 4], ["top", 7], ["bottom", 7]]:
		pad.add_theme_constant_override("margin_" + side[0], side[1])
	pad.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var lines := HudKit.column(3)
	lines.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_cause.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_cause.custom_minimum_size.x = 200
	lines.add_child(_head)
	lines.add_child(_cause)
	pad.add_child(lines)
	open.add_child(pad)
	row.add_child(open)
	var close := Button.new()
	close.flat = true
	close.text = "×"
	close.focus_mode = Control.FOCUS_NONE
	close.tooltip_text = "Dismiss"
	close.add_theme_font_size_override("font_size", 15)
	for state: String in ["font_color", "font_pressed_color", "font_focus_color"]:
		close.add_theme_color_override(state, HudKit.MUTED)
	close.add_theme_color_override("font_hover_color", HudKit.GOLD_HI)
	close.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	close.pressed.connect(_close)
	row.add_child(close)
	add_child(row)
	open.custom_minimum_size = lines.get_combined_minimum_size() + Vector2(14, 14)
	lines.resized.connect(func() -> void: open.custom_minimum_size = lines.get_combined_minimum_size() + Vector2(14, 14))


func _notice() -> Dictionary:
	return _hud._figures.integrity_drop.notice if _hud != null else {}


func _screens() -> HudScreens:
	for child in _hud.get_children():
		if child is HudScreens:
			return child
	return null


func _process(_delta: float) -> void:
	var notice := _notice()
	var session: LiveSession = _hud._session() if not notice.is_empty() else null
	var show := session != null and _visible_now(notice, session.now_ms())
	if show and String(notice["cause"]) != _cause.text:
		_head.text = "Integrity %d%% → %d%%" % [notice["fromPct"], notice["toPct"]]
		_cause.text = String(notice["cause"])
		reset_size()
	if show and not visible:
		_slide_in()
	visible = show
	if show:
		_pin()


## integrityDropTipVisible: starts its clock on the first frame it can be seen.
func _visible_now(notice: Dictionary, now: float) -> bool:
	if float(notice["at"]) != _at:
		_at = float(notice["at"])
		_shown_from = -1.0
		_dismissed = false
	var screens := _screens()
	var panel_open := screens != null and screens.visible
	if panel_open and screens._name == PANEL:
		_dismissed = true  # the panel's "Why it fell" card shows it
	var can_see := not panel_open and _hud._screen == "" and DisplayServer.window_get_mode() != DisplayServer.WINDOW_MODE_MINIMIZED
	if _dismissed or not can_see:
		return false
	if _shown_from < 0.0:
		if now - _at >= STALE_MS:
			return false
		_shown_from = now
	return now - _shown_from < SHOW_MS


## Under the chip, right edges aligned, 8px below; the arrow over the chip's centre.
func _pin() -> void:
	var chip := _hud._integrity_chip.get_global_rect()
	size = get_combined_minimum_size()
	global_position = Vector2(chip.end.x - size.x, chip.end.y + 8.0 + _slide)
	var arrow := maxf(8.0, roundf(chip.size.x / 2.0 - 6.0))
	if arrow != _arrow_right:
		_arrow_right = arrow
		queue_redraw()


## The ::before arrow: a 10px square turned 45°, its top two sides edged red.
func _draw() -> void:
	var centre := Vector2(size.x - _arrow_right - 5.0, 0.0)
	var half := 7.07
	var top := centre + Vector2(0, -half)
	var left := centre + Vector2(-half, 0)
	var right := centre + Vector2(half, 0)
	draw_colored_polygon(PackedVector2Array([top, right, centre + Vector2(0, half), left]), HudKit.INK_SOLID)
	draw_polyline(PackedVector2Array([left, top, right]), HudKit.RED, 1.0, true)


## integrityDropTipClick "open": the Integrity panel with weak tiles shown, never toggled shut.
func _open() -> void:
	_dismissed = true
	visible = false
	var screens := _screens()
	if screens == null or not (screens.visible and screens._name == PANEL):
		_hud._open_panel(PANEL)
	_show_weak.call_deferred()


func _show_weak() -> void:
	var screens := _screens()
	var panel := screens._current as HudPanelIntegrity if screens != null else null
	if panel != null and not panel.show_weak:
		panel.show_weak = true
		HudLens.set_weak(_hud, true)
		screens.refresh()


func _close() -> void:
	_dismissed = true
	visible = false


func _slide_in() -> void:
	_slide = -4.0
	modulate.a = 0.0
	var tween := create_tween().set_parallel().set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_CUBIC)
	tween.tween_property(self, "_slide", 0.0, 0.18)
	tween.tween_property(self, "modulate:a", 1.0, 0.18)
