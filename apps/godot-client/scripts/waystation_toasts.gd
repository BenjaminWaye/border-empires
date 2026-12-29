class_name WaystationToasts
extends Control
## The waystation Activate cards over the map (client-waystation-ready-
## toasts.ts and its CSS): one above every visible, unopened waystation on a
## tile we own, "◇ Waystation" | "Reward available" | "Activate". 168 px
## wide, hung above the tile by its arrow, kept 88 px in from the sides,
## 108 px down from the top, and moved below the tracker when it would sit
## under it (client-waystation-toast-clearance.ts). Activate sends
## ACTIVATE_WAYSTATION; nothing changes until the server answers.

const WIDTH := 168.0
const HEIGHT := 76.0
const GAP := 6.0
const MAX_TOASTS := 64
const FILL := Color("171b20")
const EDGE := Color("b99450")
const NOTE := Color("c7c4bb")
const GOLD := Color("d9b25c")

var cards: FullscreenCards
## Waystation tile index -> true (unopened caches we have seen).
var _sites := {}
## Tile index -> the toast's PanelContainer.
var _toasts := {}


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	for index: int in cards.session.tiles:
		_track(index)
	cards.session.tiles_changed.connect(func(indices: PackedInt32Array) -> void:
		for index in indices:
			_track(index))


func _track(index: int) -> void:
	var way: Variant = cards.session.tile(index).get("waystation")
	if way is Dictionary and not bool(way.get("activated", false)):
		_sites[index] = true
	else:
		_sites.erase(index)


## The tiles showing a toast now.
func tiles() -> Array:
	return _toasts.keys()


func _process(_delta: float) -> void:
	var session := cards.session
	var me := session.self_id
	var camera: Camera3D = cards.game.host.rig.camera
	var view := get_viewport_rect().size
	var shown := {}
	var obstacles := _obstacles()
	for index: int in _sites:
		if shown.size() >= MAX_TOASTS:
			break
		var tile := session.tile(index)
		if me == "" or String(tile.get("ownerId", "")) != me or bool(tile.get("fogged", false)):
			continue
		var x := index % session.world.width
		var y := index / session.world.width
		var ground := WorldWrap.near(Vector3(x + 0.5, maxf(session.world.height_at(x + 0.5, y + 0.5), 0.0), y + 0.5))  # the world wraps
		if camera.is_position_behind(ground):
			continue
		var at := camera.unproject_position(ground)
		var size := absf(camera.unproject_position(ground + Vector3(1, 0, 0)).x - at.x)
		var lift := maxf(24.0, size * 1.4)
		var anchor := Vector2(at.x, at.y - lift)
		if anchor.x < 0 or anchor.y < 0 or anchor.x > view.x or anchor.y > view.y:
			continue
		shown[index] = true
		var toast: PanelContainer = _toasts.get(index)
		if toast == null:
			toast = _make(index)
			toast.add_to_group(SocialGuideCard.AVOID_GROUP)
			_toasts[index] = toast
			add_child(toast)
		var cx := clampf(anchor.x, 88.0, view.x - 88.0)
		var bottom := _clear_of(cx, maxf(108.0, anchor.y), obstacles)
		toast.reset_size()
		toast.position = Vector2(cx - WIDTH * 0.5, bottom - toast.size.y).round()
	for index: int in _toasts.keys():
		if not shown.has(index):
			(_toasts[index] as Node).queue_free()
			_toasts.erase(index)


## toastAnchorClearOf: moves the anchor below every tracker box it meets.
func _clear_of(x: float, anchor: float, obstacles: Array) -> float:
	for _pass in obstacles.size():
		var box := Rect2(x - WIDTH * 0.5, anchor - HEIGHT, WIDTH, HEIGHT)
		var hit := false
		for obstacle: Rect2 in obstacles:
			if box.intersects(obstacle):
				anchor = obstacle.end.y + GAP + HEIGHT
				hit = true
				break
		if not hit:
			return anchor
	return anchor


## WAYSTATION_TOAST_OBSTACLES (.hud-v2-tracker, .hud-v2-slots, .v2c-track-line,
## .v2c-track-next): the desktop tracker, which holds the Dev slots pill,
## and the phone's folded tracker line, which holds its Next pill.
func _obstacles() -> Array:
	var boxes: Array = []
	for control: Variant in [cards.hud.get("_tracker"), cards.hud.get("_tracker_line")]:
		if control is Control and (control as Control).is_visible_in_tree() and (control as Control).size.x > 0:
			boxes.append((control as Control).get_global_rect())
	return boxes


func _make(index: int) -> PanelContainer:
	var toast := PanelContainer.new()
	var style := FlowKit.box(FILL, EDGE, 4, 1, 8, 8)
	style.shadow_color = Color(0, 0, 0, 0.4)
	style.shadow_size = 4
	style.shadow_offset = Vector2(0, 3)
	toast.add_theme_stylebox_override("panel", style)
	toast.custom_minimum_size.x = WIDTH
	toast.mouse_filter = Control.MOUSE_FILTER_STOP
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 4)
	toast.add_child(column)
	var title := RichTextLabel.new()
	title.bbcode_enabled = true
	title.fit_content = true
	title.scroll_active = false
	title.autowrap_mode = TextServer.AUTOWRAP_OFF
	title.mouse_filter = Control.MOUSE_FILTER_IGNORE
	title.add_theme_font_override("normal_font", FlowKit.spectral_700)
	title.add_theme_font_size_override("normal_font_size", 13)
	title.add_theme_color_override("default_color", FlowKit.PARCH_100)
	title.text = "[center][color=#5adceb]◇ [/color]Waystation[/center]"
	column.add_child(title)
	var note := FlowKit.text("Reward available", FlowKit.spectral, 11, NOTE)
	note.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(note)
	var button := Button.new()
	button.text = "Activate"
	button.focus_mode = Control.FOCUS_NONE
	button.custom_minimum_size.y = 36
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.tooltip_text = "Collect one random reward"
	button.add_theme_font_override("font", FlowKit.spectral_700)
	button.add_theme_font_size_override("font_size", 12)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		button.add_theme_color_override(key, Color("17130d"))
	button.add_theme_stylebox_override("normal", FlowKit.box(GOLD, GOLD, 3))
	button.add_theme_stylebox_override("hover", FlowKit.box(Color("f0cf82"), GOLD, 3))
	button.add_theme_stylebox_override("pressed", FlowKit.box(Color("bf9441"), GOLD, 3))
	var top_gap := Control.new()
	top_gap.custom_minimum_size.y = 2
	top_gap.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_child(top_gap)
	column.add_child(button)
	button.pressed.connect(func() -> void: _activate(index))
	# The arrow: an 8 px square turned 45°, its lower edges outlined.
	toast.draw.connect(func() -> void:
		var mid := toast.size.x * 0.5
		var base := toast.size.y - 1.0
		var tip := Vector2(mid, base + 5.5)
		toast.draw_colored_polygon(PackedVector2Array([Vector2(mid - 5.5, base), Vector2(mid + 5.5, base), tip]), FILL)
		toast.draw_polyline(PackedVector2Array([Vector2(mid - 5.5, base + 0.5), tip, Vector2(mid + 5.5, base + 0.5)]), EDGE, 1.0, true))
	cards.hud.blockers.append(toast)
	toast.tree_exiting.connect(func() -> void: cards.hud.blockers.erase(toast))
	return toast


## activateWaystationSite: re-read the tile when pressed; the server checks again.
func _activate(index: int) -> void:
	var tile := cards.session.tile(index)
	var way: Variant = tile.get("waystation")
	if not (way is Dictionary) or bool(way.get("activated", false)) or bool(tile.get("fogged", false)) or String(tile.get("ownerId", "")) != cards.session.self_id:
		return
	cards.session.tile_command("ACTIVATE_WAYSTATION", index)

