class_name Hud
extends CanvasLayer
## Map HUD laid out like the live game's: resource chips and the crest with
## its destination tiles top-left, development slots under them, the victory
## race top-right, minimap bottom-left, tile panel bottom-centre and the
## manpower orb bottom-right. Phones fold the destinations into a tab bar.
##
## Figures other than tiles, towns and rivals are placeholder values: this
## spike has no economy behind it.

signal expand_pressed
signal home_pressed
signal pause_toggled(paused: bool)
signal minimap_picked(world_position: Vector2)
## Live play: a tile action button ("expand", "build:FORT"...) was pressed.
signal action_pressed(id: String)
## One of the destination tiles (Manifest, Towns...) or the crest ("Profile").
signal destination_pressed(name: String)

const DESTINATIONS := [["Manifest", "▤"], ["Towns", "▥"], ["AFC", "♜"], ["Diplomacy", "♥"], ["Ranks", "♛"], ["Chronicle", "☰"]]
const TABS := ["Manifest", "Towns", "AFC", "Diplo", "Ranks", "Chron", "Me"]
const TAB_SCREENS := {"Diplo": "Diplomacy", "Chron": "Chronicle", "Me": "Profile"}

var _root := Control.new()
var _resource_bar: HBoxContainer
var _coin := HudKit.mono("", HudKit.TEXT, 12)
var _food := HudKit.mono("", HudKit.TEXT, 12)
var _coords := HudKit.mono("Minimap", HudKit.MUTED, 10)
var _destinations: HBoxContainer
var _crest := Label.new()
var _crest_panel := PanelContainer.new()
var _tracker: PanelContainer
var _tracker_line: PanelContainer
var _clock: PanelContainer
var _rivals: PanelContainer
var _rival_rows := HudKit.column(3)
var _minimap_frame: PanelContainer
var _minimap: Minimap
var _tile_panel: PanelContainer
var _tile_title := HudKit.label("", HudKit.title_font, 14, HudKit.GOLD)
var _tile_detail := HudKit.mono("", HudKit.MUTED)
var _tile_owner := HudKit.label("", HudKit.body_font, 14, HudKit.TEXT)
var _tile_swatch := HudKit.swatch(Color.WHITE)
var _expand_button := HudKit.button("Expand here", true)
var _pause_button := HudKit.button("Pause", false)
var _orb := ManpowerOrb.new()
var _lens_row: PanelContainer
var _tab_bar: PanelContainer
var _stats := HudKit.mono("", Color(1, 1, 1, 0.7), 10)
var _paused := false
var _demo_actions: Control
var _action_scroll := ScrollContainer.new()
var _action_flow := HFlowContainer.new()
var _toast := HudKit.panel(8)
var _toast_text := HudKit.label("", HudKit.body_font, 13, HudKit.TEXT)
var _toast_until := 0
var _slots := HudKit.mono("", HudKit.GOLD, 11)
var _integrity := HudKit.mono("Integrity 100%", HudKit.TEXT, 12)
## Screens opened over the map; the camera ignores clicks on them.
var blockers: Array[Control] = []


func setup(world: WorldData, territory: Territory) -> void:
	_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_root)
	_build_resource_bar()
	_build_destinations()
	_build_tracker()
	_build_clock_and_rivals()
	_minimap = Minimap.new()
	_minimap.setup(world, territory)
	_minimap.picked.connect(func(at: Vector2) -> void: minimap_picked.emit(at))
	_minimap.custom_minimum_size = Vector2(240, 120)
	_minimap_frame = HudKit.panel(1)
	var map_column := HudKit.column(0)
	map_column.add_child(_minimap)
	var caption := MarginContainer.new()
	for side: String in ["left", "top", "right", "bottom"]:
		caption.add_theme_constant_override("margin_" + side, 6)
	caption.add_child(_coords)
	map_column.add_child(caption)
	_minimap_frame.add_child(map_column)
	_root.add_child(_minimap_frame)
	_build_tile_panel()
	_root.add_child(_orb)
	_build_phone_chrome()
	_stats.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.9))
	_stats.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_root.add_child(_stats)
	get_viewport().size_changed.connect(_layout)
	_layout.call_deferred()


func _titled(title: String, note: String, body: Control) -> PanelContainer:
	var panel := HudKit.panel(8)
	var column := HudKit.column(5)
	var head := HudKit.row(8)
	head.add_child(HudKit.heading(title))
	head.add_child(HudKit.mono(note, HudKit.MUTED, 9))
	column.add_child(head)
	column.add_child(body)
	panel.add_child(column)
	_root.add_child(panel)
	return panel


func _chip(content: Control) -> PanelContainer:
	var chip := HudKit.panel(7)
	chip.add_child(content)
	return chip


func _build_resource_bar() -> void:
	_resource_bar = HudKit.row(4)
	_resource_bar.add_child(_chip(_coin))
	_resource_bar.add_child(_chip(_food))
	_resource_bar.add_child(_chip(_integrity))
	_resource_bar.add_child(_chip(HudKit.label("⚙", HudKit.mono_bold_font, 12, HudKit.GOLD)))
	_root.add_child(_resource_bar)


func _build_destinations() -> void:
	_destinations = HudKit.row(4)
	_crest_panel.custom_minimum_size = Vector2(66, 64)
	_crest.add_theme_font_override("font", HudKit.title_font)
	_crest.add_theme_font_size_override("font_size", 20)
	_crest.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_crest.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_crest_panel.add_child(_crest)
	_crest_panel.mouse_filter = Control.MOUSE_FILTER_STOP
	_crest_panel.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			destination_pressed.emit("Profile"))
	_destinations.add_child(_crest_panel)
	for destination: Array in DESTINATIONS:
		var tile := PanelContainer.new()
		tile.custom_minimum_size = Vector2(68, 64)
		tile.add_theme_stylebox_override("panel", HudKit.box(HudKit.PANEL, HudKit.GILT, 4, 5))
		var column := HudKit.column(1)
		column.alignment = BoxContainer.ALIGNMENT_CENTER
		var glyph := HudKit.label(destination[1], HudKit.mono_bold_font, 20, HudKit.GOLD)
		glyph.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		column.add_child(glyph)
		var caption := HudKit.label(destination[0], HudKit.body_font, 12, Color.WHITE)
		caption.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		column.add_child(caption)
		tile.add_child(column)
		tile.mouse_filter = Control.MOUSE_FILTER_STOP
		tile.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		var destination_name: String = destination[0]
		tile.gui_input.connect(func(event: InputEvent) -> void:
			if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
				destination_pressed.emit(destination_name))
		_destinations.add_child(tile)
	_root.add_child(_destinations)


func _build_tracker() -> void:
	_tracker = HudKit.panel(12)
	var slots := HudKit.row(8)
	slots.add_child(HudKit.heading("Dev slots"))
	_slots.text = "◇◇◇ 0/3 · 3 free"
	slots.add_child(_slots)
	_tracker.add_child(slots)
	_root.add_child(_tracker)
	_tracker_line = HudKit.panel(6)
	_tracker_line.add_child(HudKit.mono("DEV SLOTS ◇◇◇ 0/3 · 3 free", HudKit.GOLD, 10))
	_root.add_child(_tracker_line)


func _build_clock_and_rivals() -> void:
	_clock = HudKit.panel(12)
	var column := HudKit.column(4)
	for line: Label in [HudKit.label("Sector #004 · Imperial Sector", HudKit.body_font, 11, HudKit.MUTED), HudKit.label("VICTORY RACE", HudKit.title_font, 14, HudKit.GOLD), HudKit.label("Nobody holding a path", HudKit.body_font, 13, HudKit.TEXT)]:
		line.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		column.add_child(line)
	_clock.add_child(column)
	_root.add_child(_clock)
	_rivals = _titled("Rivals", "by land held", _rival_rows)


func _build_tile_panel() -> void:
	_tile_panel = HudKit.panel(10)
	_tile_panel.visible = false
	var column := HudKit.column(6)
	var head := HudKit.row(10)
	head.add_child(HudKit.heading("Tile"))
	head.add_child(_tile_title)
	column.add_child(head)
	column.add_child(_tile_detail)
	var owner := HudKit.row(6)
	owner.add_child(_tile_swatch)
	owner.add_child(_tile_owner)
	column.add_child(owner)
	var actions := HudKit.row(8)
	_expand_button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_expand_button.pressed.connect(func() -> void: expand_pressed.emit())
	actions.add_child(_expand_button)
	var home := HudKit.button("Capital", false)
	home.pressed.connect(func() -> void: home_pressed.emit())
	actions.add_child(home)
	_pause_button.pressed.connect(_toggle_pause)
	actions.add_child(_pause_button)
	column.add_child(actions)
	_demo_actions = actions
	_action_scroll.custom_minimum_size = Vector2(0, 0)
	_action_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_action_flow.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_action_flow.add_theme_constant_override("h_separation", 6)
	_action_flow.add_theme_constant_override("v_separation", 6)
	_action_scroll.add_child(_action_flow)
	_action_scroll.visible = false
	column.add_child(_action_scroll)
	_tile_panel.add_child(column)
	_root.add_child(_tile_panel)
	_toast.visible = false
	_toast.add_child(_toast_text)
	_root.add_child(_toast)


func _build_phone_chrome() -> void:
	_lens_row = HudKit.panel(7)
	var lens := HudKit.row(10)
	lens.add_child(HudKit.mono("▦ map · ◐ lenses", HudKit.MUTED, 10))
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	lens.add_child(spacer)
	lens.add_child(HudKit.label("◉ 412", HudKit.mono_bold_font, 11, HudKit.GOLD))
	_lens_row.add_child(lens)
	_root.add_child(_lens_row)
	_tab_bar = HudKit.panel(5)
	var tabs := HudKit.row(5)
	for index in TABS.size():
		var tab := PanelContainer.new()
		tab.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		tab.custom_minimum_size = Vector2(0, 40)
		tab.add_theme_stylebox_override("panel", HudKit.box(HudKit.PANEL_RAISED, HudKit.GILT, 4))
		var screen: String = TAB_SCREENS.get(TABS[index], TABS[index])
		tab.mouse_filter = Control.MOUSE_FILTER_STOP
		tab.gui_input.connect(func(event: InputEvent) -> void:
			if (event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed):
				destination_pressed.emit(screen))
		var caption := HudKit.label(TABS[index], HudKit.mono_bold_font, 9, HudKit.GOLD)
		caption.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		caption.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		tab.add_child(caption)
		tabs.add_child(tab)
	_tab_bar.add_child(tabs)
	_root.add_child(_tab_bar)


func _toggle_pause() -> void:
	_paused = not _paused
	_pause_button.text = "RESUME" if _paused else "PAUSE"
	pause_toggled.emit(_paused)


func _place(control: Control, at: Vector2, width := 0.0) -> Vector2:
	control.size = Vector2(width, 0)
	control.reset_size()
	if width > 0.0:
		control.size.x = width
	control.position = at
	return control.size


## Positions every panel inside the display safe area for the current shape.
func _layout() -> void:
	var size := _root.get_viewport_rect().size
	var pixel := float(get_viewport().get_window().size.x) / maxf(size.x, 1.0)
	var top := 8.0
	var bottom := 8.0
	if OS.has_feature("mobile"):
		var safe := DisplayServer.get_display_safe_area()
		if safe.size.y > 0:
			top += safe.position.y / pixel
			bottom += maxf(float(DisplayServer.screen_get_size().y - safe.end.y), 0.0) / pixel
	var phone := size.x < 640.0
	for control: Control in [_destinations, _tracker, _clock, _rivals, _minimap_frame, _orb]:
		control.visible = not phone
	for control: Control in [_tracker_line, _lens_row, _tab_bar]:
		control.visible = phone
	var bar := _place(_resource_bar, Vector2(8 if phone else 16, top + (0.0 if phone else 4.0)))
	var below := top + bar.y + 8.0
	var tile_width := minf(size.x - 16.0, 520.0)
	if phone:
		var line := _place(_tracker_line, Vector2(8, below), size.x - 16)
		_stats.position = Vector2(10, below + line.y + 6)
		var tabs := _place(_tab_bar, Vector2(8, 0), size.x - 16)
		_tab_bar.position.y = size.y - bottom - tabs.y
		var lens := _place(_lens_row, Vector2(8, 0), size.x - 16)
		_lens_row.position.y = _tab_bar.position.y - lens.y - 6
		var sheet := _place(_tile_panel, Vector2(8, 0), tile_width)
		_tile_panel.position.y = _lens_row.position.y - sheet.y - 6
		return
	below += 4.0
	var crest := _place(_destinations, Vector2(16, below))
	_place(_tracker, Vector2(16, below + crest.y + 20))
	var clock := _place(_clock, Vector2(0, top + 4.0))
	_clock.position.x = size.x - clock.x - 16
	var rivals := _place(_rivals, Vector2(0, top + clock.y + 14), 210)
	_rivals.position.x = size.x - rivals.x - 16
	_stats.position = Vector2(_rivals.position.x, _rivals.position.y + rivals.y + 8)
	var map := _place(_minimap_frame, Vector2(16, 0))
	_minimap_frame.position.y = size.y - bottom - map.y
	_orb.size = _orb.custom_minimum_size
	_orb.position = size - _orb.size - Vector2(14, bottom + 6)
	var sheet := _place(_tile_panel, Vector2((size.x - tile_width) * 0.5, 0), tile_width)
	_tile_panel.position.y = size.y - bottom - sheet.y


## Live play: the player's real figures from the server.
var live := false


func set_resources(coin: float, coin_per_day: float, food: float, manpower: float, manpower_cap: float) -> void:
	_coin.text = "Coin %s  +%d/day" % [_thousands(int(coin)), int(round(coin_per_day))]
	_food.text = "Food %d" % int(food)
	_orb.set_pool(int(manpower), int(manpower_cap))


func set_empire(name: String, color: Color, tiles: int, towns: int, _rank: int, _total: int) -> void:
	if not live:
		_coin.text = "Coin %s  +%d/day" % [_thousands(tiles * 3 + towns * 40), tiles / 4 + towns * 6]
		_food.text = "Food %d free" % towns
	var words := name.split(" ")
	_crest.text = (words[0].left(1) + (words[1].left(1) if words.size() > 1 else "")).to_upper()
	_crest.add_theme_color_override("font_color", Color.WHITE)
	_crest_panel.add_theme_stylebox_override("panel", HudKit.box(color.darkened(0.45), HudKit.GILT, 0, 5))
	_layout()


## Rivals: the largest other empires, each with its colour, name and land.
func set_rivals(entries: Array) -> void:
	for child in _rival_rows.get_children():
		child.queue_free()
	for entry: Array in entries:
		var row := HudKit.row(6)
		row.add_child(HudKit.swatch(entry[1]))
		var name := HudKit.mono(entry[0], HudKit.TEXT, 10)
		name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(name)
		row.add_child(HudKit.mono("%d" % entry[2], HudKit.MUTED, 10))
		_rival_rows.add_child(row)


func _thousands(value: int) -> String:
	var text := str(value)
	return text if text.length() < 4 else "%s,%s" % [text.left(text.length() - 3), text.right(3)]


func show_tile(info: Dictionary, owner_name: String, owner_color: Color, can_expand: bool, is_own: bool) -> void:
	var title: String = info["terrain"]
	if info["town"]:
		title = "Town"
	elif info["wonder"] != "":
		title = info["wonder"]
	elif info["dock"]:
		title = "Dock"
	_tile_title.text = title.to_upper()
	var parts := PackedStringArray(["(%d,%d)" % [info["x"], info["y"]]])
	if info["biome"] != "":
		parts.append(info["biome"])
	if info["resource"] != "":
		parts.append("%s deposit" % info["resource"])
	_tile_detail.text = " · ".join(parts)
	_tile_owner.text = "yours" if is_own else owner_name
	_tile_swatch.color = owner_color if owner_color.a > 0.0 else Color(0.45, 0.43, 0.38)
	_expand_button.disabled = not can_expand
	_expand_button.text = "EXPAND HERE" if can_expand else ("YOUR LAND" if is_own else "NOT ADJACENT")
	_tile_panel.visible = true
	_layout.call_deferred()


## Live play: the tile panel with what the player can do there. Each action
## is {id, label, detail, disabled, reason, group} from TileActions.
func show_tile_live(title: String, detail: String, owner_name: String, owner_color: Color, actions: Array) -> void:
	_tile_title.text = title.to_upper()
	_tile_detail.text = detail
	_tile_owner.text = owner_name
	_tile_swatch.color = owner_color if owner_color.a > 0.0 else Color(0.45, 0.43, 0.38)
	_demo_actions.visible = false
	for child in _action_flow.get_children():
		_action_flow.remove_child(child)
		child.queue_free()
	for action: Dictionary in actions:
		var text: String = action["label"]
		if String(action.get("detail", "")) != "":
			text += " · " + String(action["detail"])
		var button := HudKit.button(text, action.get("group", "act") == "act")
		button.disabled = bool(action.get("disabled", false))
		button.tooltip_text = String(action.get("reason", ""))
		var id: String = action["id"]
		button.pressed.connect(func() -> void: action_pressed.emit(id))
		_action_flow.add_child(button)
	_action_scroll.visible = not actions.is_empty()
	_action_scroll.custom_minimum_size.y = minf(34.0 * ceilf(actions.size() / 3.0), 150.0)
	_tile_panel.visible = true
	_layout.call_deferred()


func set_storm(explored: Texture2D) -> void:
	_minimap.set_storm(explored)


func hide_tile() -> void:
	_tile_panel.visible = false


## A short line the player should see now: a refusal, a battle result.
func toast(text: String) -> void:
	_toast_text.text = text
	_toast.visible = text != ""
	_toast_until = Time.get_ticks_msec() + 4500
	_toast.reset_size()
	_toast.position = Vector2((_root.get_viewport_rect().size.x - _toast.size.x) * 0.5, 132)


func _process(_delta: float) -> void:
	if _toast.visible and Time.get_ticks_msec() > _toast_until:
		_toast.visible = false


func set_slots(used: int, limit: int) -> void:
	_slots.text = "%s%s %d/%d · %d free" % ["◆".repeat(used), "◇".repeat(maxi(limit - used, 0)), used, limit, maxi(limit - used, 0)]


func set_integrity(percent: float) -> void:
	_integrity.text = "Integrity %d%%" % int(round(percent))


func set_stats(text: String) -> void:
	_stats.text = text


func set_view(focus: Vector3, extent: float) -> void:
	_minimap.set_view(focus, extent)
	_coords.text = "Minimap (%d, %d)" % [int(focus.x), int(focus.z)]


## True when a screen point (in viewport coordinates) is over a HUD panel.
func covers(point: Vector2) -> bool:
	for control: Control in [_resource_bar, _destinations, _tracker, _tracker_line, _clock, _rivals, _minimap_frame, _tile_panel, _orb, _lens_row, _tab_bar]:
		if control.visible and control.get_global_rect().has_point(point):
			return true
	for control in blockers:
		if is_instance_valid(control) and control.is_visible_in_tree() and control.get_global_rect().has_point(point):
			return true
	return false
