class_name HudWorldHint
extends PanelContainer
## The nudge to the World map (web: client-world-map-hint.ts, .world-map-nudge
## in client-world-map.css): when a zoom-out is asked for with the camera
## already at its limit, "Zoomed out all the way" with "See the whole world"
## shows at the top centre for 6 s, then stays quiet for 90 s.
## It stays away while a card it would lie on is up, and goes on zooming back in.
## Watches wheel and trackpad-pinch zoom-outs; no camera code is changed.

const SHOW_MS := 15000
const COOLDOWN_MS := 90000

var lens: HudLens
var _shown_at := -COOLDOWN_MS
## Diagnostics, as the web's worldMapHintDiagnostics.
var shown := 0
var cooled_down := 0
var covered_card := 0
var _touches := {}


func setup(owner_lens: HudLens) -> void:
	lens = owner_lens
	visible = false
	var style := HudKit.box(Color(13 / 255.0, 11 / 255.0, 8 / 255.0, 0.92), Color("#6b5630"), 0, 999)
	style.content_margin_left = 12
	style.content_margin_right = 6
	style.content_margin_top = 6
	style.content_margin_bottom = 6
	style.shadow_color = Color(0, 0, 0, 0.5)
	style.shadow_size = 12
	style.shadow_offset = Vector2(0, 8)
	add_theme_stylebox_override("panel", style)
	var row := HudKit.row(10)
	row.add_child(HudKit.label("Zoomed out all the way", HudKit.body_font, 13, Color("#c9bfa8")))
	var open := HudKit.plain_button(Color("#2a2112"), HudKit.GOLD, HudKit.GOLD, 12)
	for state: String in ["normal", "hover", "pressed", "focus"]:
		(open.get_theme_stylebox(state) as StyleBoxFlat).set_corner_radius_all(999)
	open.text = "See the whole world"
	open.add_theme_font_override("font", HudKit.body_bold_font)
	open.add_theme_font_size_override("font_size", 13)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		open.add_theme_color_override(state, HudKit.GOLD_HI)
	open.custom_minimum_size = Vector2(0, 32)
	open.pressed.connect(func() -> void:
		visible = false
		lens.world_map.open())
	row.add_child(open)
	add_child(row)


## showWorldMapHint: unless shown within the cooldown.
func show_hint() -> void:
	var now := Time.get_ticks_msec()
	if now - _shown_at < COOLDOWN_MS:
		cooled_down += 1
		return
	if _would_cover():
		covered_card += 1
		return
	_shown_at = now
	shown += 1
	visible = true
	await get_tree().create_timer(SHOW_MS / 1000.0).timeout
	if Time.get_ticks_msec() - _shown_at >= SHOW_MS - 50 and not has_meta("hold"):
		visible = false


## The flight report, a full-screen card, or a building or drone being placed (client-world-map-hint.ts).
func _would_cover() -> bool:
	if FullscreenCards.showing() or FullscreenCards.report_up(lens.game):
		return true
	var select: OrdersSelect = lens.game.orders.select if lens.game.orders != null else null
	return select != null and (select.place.active or select.scout.plan.active)


func _process(_delta: float) -> void:
	if not visible:
		return
	var rig: StrategyCamera = lens.game.host.rig
	if rig != null and rig._goal_distance < StrategyCamera.MAX_DISTANCE - 1.0:
		visible = false
		return
	var view := get_viewport_rect().size
	var inset: Rect2 = lens.hud._insets()
	reset_size()
	size.x = minf(size.x, view.x - 32.0)
	position = Vector2((view.x - size.x) * 0.5, inset.position.y + 72.0)


## noteZoomOutAttempt: a zoom-out asked for while the camera is at its limit.
## Two-finger pinch is tracked as strategy_camera.gd does (_screen_touch,
## _screen_drag): fingers drawing together zoom out.
func _input(event: InputEvent) -> void:
	var out := false
	var at := Vector2.ZERO
	if event is InputEventScreenTouch:
		if event.pressed and not lens.hud.covers(event.position):
			_touches[event.index] = event.position
		elif not event.pressed:
			_touches.erase(event.index)
		return
	if event is InputEventScreenDrag:
		if not _touches.has(event.index):
			return
		var before: Vector2 = _touches[event.index]
		_touches[event.index] = event.position
		if _touches.size() < 2:
			return
		var other := Vector2.ZERO
		for index: int in _touches:
			if index != event.index:
				other = _touches[index]
				break
		var old_span := (before - other).length()
		var new_span: float = (event.position - other).length()
		if old_span <= 1.0 or new_span >= old_span:
			return
		out = true
		at = (event.position + other) * 0.5
	elif event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_WHEEL_DOWN:
		out = true
		at = event.position
	elif event is InputEventMagnifyGesture and event.factor < 1.0:
		out = true
		at = event.position
	if not out or lens.world_map.visible or lens.overview.visible or lens.hud.covers(at):
		return
	var rig: StrategyCamera = lens.game.host.rig
	if rig != null and rig._goal_distance >= StrategyCamera.MAX_DISTANCE - 0.01:
		show_hint()
