class_name Hud
extends CanvasLayer
## Map HUD laid out as the web client's HUD v2 (packages/client/src/
## client-hud-v2/*.ts, client-hud-v2.css, client-hud-v2-compact.css).
## Desktop: resource bar, then the crest and screen bubbles top-left, the
## tracker under them, the victory line and rival tokens top-right, minimap
## bottom-left, tile panel bottom-centre, manpower orb bottom-right. Phone
## (max-width 900px): one-row resource ribbon, folded tracker and victory pill
## under it, orb above a tab bar of the crest and the six screens; a selected
## tile's sheet replaces the tab bar. No minimap or rivals on a phone.

signal expand_pressed
signal home_pressed
signal pause_toggled(paused: bool)
signal minimap_picked(world_position: Vector2)
## Live play: a tile action button ("expand", "build:FORT"...) was pressed.
signal action_pressed(id: String)
## One of the screen bubbles (Manifest, Towns...), the crest ("Profile"), a
## rival ("Deal"), or a chip / the orb once their panels exist.
signal destination_pressed(name: String)
## Something happened while the player was away: the Chronicle opens itself, once a session.
signal briefing_ready

## Bubble key, caption, icon (client-hud-v2-nav.ts).
const BUBBLES := [["manifest", "Manifest", "manifest.svg"], ["towns", "Towns", "towns.svg"], ["afc", "AFC", "afc.svg"], ["diplomacy", "Diplomacy", "alliance.svg"], ["ranks", "Ranks", "leaderboard.svg"], ["chronicle", "Chronicle", "activity.svg"]]
const SCREEN_OF := {"self": "Profile", "manifest": "Manifest", "towns": "Towns", "afc": "AFC", "diplomacy": "Diplomacy", "ranks": "Ranks", "chronicle": "Chronicle"}
## The web's compact layout: `(max-width: 900px)`.
const PHONE_WIDTH := 900.0

var _root := Control.new()
## Bar and nav: kept above an open screen (keep_chrome_above).
var _chrome := Control.new()
var _bar_panel := PanelContainer.new()
## Its last child is the gear (FlowGame wires it to Settings).
var _resource_bar := HudKit.row(4)
var _coin := HudChip.new()
var _food := HudChip.new()
var _integrity_chip := HudChip.new()
var _separator := ColorRect.new()
var _gear := PanelContainer.new()
var _destinations := HudKit.row(4)
var _tab_bar := PanelContainer.new()
var _bubbles: Array[HudBubble] = []
var _coords := HudKit.mono("Minimap", HudKit.MUTED, 10)
var _tracker: PanelContainer
var _tracker_line: PanelContainer
var _right := HudRight.new()
var _right_column := HudKit.column(10)
## The victory line (.hud-v2-season); GalaxySectorBoard writes its first label.
var _clock: PanelContainer
var _minimap_frame: PanelContainer
var _minimap: Minimap
var _tile := HudTile.new()
var _side := HudTileSide.new()
var _orb := ManpowerOrb.new()
var _stats := HudKit.mono("", Color(1, 1, 1, 0.7), 10)
var _toast := HudToast.new()
var _paused := false
var _phone := false
var _screen := ""
var _drawer := false
## set_screen chrome flags: a screen with its own foot bar drops the nav (desktop
## bubbles, phone tab bar); CHROME_ORB keeps the desktop manpower orb (the web Town screen).
const CHROME_NO_NAV := 1
const CHROME_ORB := 2
## CHROME_HIDE: a desktop screen that covers the bar and nav (the House Charges hand).
const CHROME_HIDE := 4
var _chrome_flags := 0
var _show_stats := OS.get_cmdline_user_args().has("--stats")
## Food and Integrity read "…" until the first full player update or 15 s
## (client-player-freshness.ts); then Integrity falls back to 100%.
var _fresh_at := Time.get_ticks_msec() + 15000
var _integrity_pct := -1.0
## Food chip and orb countdown figures (hud_figures.gd).
var _figures := HudFigures.new()
## Screens opened over the map; the camera ignores clicks on them.
var blockers: Array[Control] = []
## Live play: the player's real figures from the server.
var live := false


func setup(world: WorldData, territory: Territory) -> void:
	for layer: Control in [_root, _chrome]:
		layer.set_anchors_preset(Control.PRESET_FULL_RECT)
		layer.mouse_filter = Control.MOUSE_FILTER_IGNORE
		add_child(layer)
	_build_bar()
	_build_nav()
	_chrome.add_child(HudIntegrityTip.new(self))  # the drop tip under the Integrity chip
	_tracker = HudKit.panel(12)
	_tracker.add_child(HudKit.mono("", HudKit.GOLD, 11))  # OrdersTracker replaces this with the real tracker
	_root.add_child(_tracker)
	_tracker_line = HudKit.panel(6)
	_tracker_line.add_child(HudKit.mono("", HudKit.TAN, 11))  # OrdersTracker writes the folded line
	_root.add_child(_tracker_line)
	_right_column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_right.build(self, _right_column)
	_clock = _right.clock
	_root.add_child(_right_column)
	_build_minimap(world, territory)
	_tile.action.connect(_on_tile_action)
	_tile.closed.connect(func() -> void:
		hide_tile()
		if get_parent() != null and "selected" in get_parent():
			get_parent().set("selected", -1))
	_orb.pressed.connect(_open_panel.bind("Manpower"))
	_root.add_child(_orb)
	_root.add_child(_tile)  # over the orb: the phone's sheet covers it
	_side.wire(self, _tile)
	_stats.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.9))
	_stats.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_stats.visible = false
	_root.add_child(_stats)
	_root.add_child(_toast)
	get_viewport().size_changed.connect(_layout)
	_layout.call_deferred()


## .hud-v2-bar: Coin, Food (free slots), a rule, Integrity and the gear.
func _build_bar() -> void:
	_coin.setup("coin", "Coin", "gold-96.png")
	_food.setup("food", "Food", "food-96.png")
	_integrity_chip.setup("integrity", "Integrity", "")
	_coin.pressed.connect(_open_panel.bind("Economy"))
	_food.pressed.connect(_open_panel.bind("Economy"))
	_integrity_chip.pressed.connect(_open_panel.bind("Integrity"))
	for chip: HudChip in [_coin, _food, _integrity_chip]:
		chip.show_value("…", HudKit.MUTED)
	_separator.color = HudKit.LINE
	_separator.custom_minimum_size = Vector2(1, 24)
	_separator.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_separator.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_gear.mouse_filter = Control.MOUSE_FILTER_STOP
	var cog := HudKit.label("⚙", HudKit.sans_font(), 16, HudKit.GOLD)
	cog.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	cog.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	cog.name = "Cog"
	var sliders := HudKit.icon("settings.svg", 20)
	sliders.name = "Sliders"
	for node: Control in [cog, sliders]:
		node.mouse_filter = Control.MOUSE_FILTER_IGNORE
		_gear.add_child(node)
	for node: Control in [_coin, _food, _separator, _integrity_chip, _gear]:
		_resource_bar.add_child(node)
	_resource_bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_bar_panel.add_child(_resource_bar)
	_bar_panel.mouse_filter = Control.MOUSE_FILTER_STOP
	_chrome.add_child(_bar_panel)


## Crest then the six bubbles: a row under the bar, and the phone's tab bar.
func _build_nav() -> void:
	for phone: bool in [false, true]:
		var row := _destinations if not phone else HudKit.row(2)
		var made: Array[HudBubble] = [HudBubble.new().setup_crest()]
		row.add_child(made[0])
		var group := row if phone else HudKit.row(4)
		for entry: Array in BUBBLES:
			var bubble := HudBubble.new().setup(entry[0], entry[1], entry[2])
			bubble.tooltip_text = entry[1]
			made.append(bubble)
			group.add_child(bubble)
		if not phone:
			row.add_child(group)
		for bubble in made:
			bubble.set_compact(phone)
			bubble.pressed.connect(func(key: String) -> void: destination_pressed.emit(String(SCREEN_OF[key])))
			_bubbles.append(bubble)
		if phone:
			_tab_bar.add_child(row)
	_destinations.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_chrome.add_child(_destinations)
	var bar := HudKit.box(HudKit.INK_SOLID, HudKit.INK_SOLID, 4)
	bar.set_border_width_all(0)
	_tab_bar.add_theme_stylebox_override("panel", bar)
	_tab_bar.mouse_filter = Control.MOUSE_FILTER_STOP
	_chrome.add_child(_tab_bar)


func _build_minimap(world: WorldData, territory: Territory) -> void:
	_minimap = Minimap.new()
	_minimap.setup(world, territory)
	_minimap.picked.connect(func(at: Vector2) -> void: minimap_picked.emit(at))
	_minimap.custom_minimum_size = Vector2(200, 200)
	_minimap.follow_explored = true
	_minimap_frame = PanelContainer.new()
	_minimap_frame.add_theme_stylebox_override("panel", HudKit.box(HudKit.INK, HudKit.EDGE, 0))
	var column := HudKit.column(0)
	column.add_child(_minimap)
	var caption := MarginContainer.new()
	for side: String in ["left", "top", "right", "bottom"]:
		caption.add_theme_constant_override("margin_" + side, 6)
	caption.add_child(_coords)
	column.add_child(caption)
	_minimap_frame.add_child(column)
	_root.add_child(_minimap_frame)


## Economy / Integrity / Manpower open their panels once a helper builds them.
func _open_panel(panel: String) -> void:
	if HudScreens.SCRIPTS.has(panel):
		destination_pressed.emit(panel)


func _on_tile_action(id: String) -> void:
	match id:
		"demo:expand":
			expand_pressed.emit()
		"demo:home":
			home_pressed.emit()
		"demo:pause":
			_paused = not _paused
			pause_toggled.emit(_paused)
		_:
			action_pressed.emit(id)


## HudScreens: the bar and the nav stay over an open screen, as on the web
## (.hud-v2-screen-frame keeps the resource bar and the bubbles).
func keep_chrome_above(screens: Control) -> void:
	if is_instance_valid(screens) and screens.get_parent() == self and _chrome.get_index() < screens.get_index():
		move_child(_chrome, screens.get_index())


## HudScreens: which bubble is lit ("" when no screen is open) and whether the
## screen is the Chronicle drawer over the live map. Frame screens hide the
## right column, tracker, tile panel, orb and minimap (client-hud-v2-screens.css).
func set_screen(bubble: String, drawer: bool, chrome := 0) -> void:
	_screen = bubble
	_drawer = drawer
	_chrome_flags = chrome if bubble != "" else 0
	for item in _bubbles:
		item.set_active(item.key == bubble)
	_layout()


func _place(control: Control, at: Vector2, width := 0.0) -> Vector2:
	control.size = Vector2(width, 0)
	control.reset_size()
	if width > 0.0:
		control.size.x = width
	control.position = at
	return control.size


## Safe-area insets in logical pixels (left, top, right, bottom as x, y, w, h).
func _insets() -> Rect2:
	var view := _root.get_viewport_rect().size
	if not OS.has_feature("mobile"):
		return Rect2()
	var pixel := float(get_viewport().get_window().size.x) / maxf(view.x, 1.0)
	var safe := DisplayServer.get_display_safe_area()
	var screen := Vector2(DisplayServer.screen_get_size())
	if safe.size.y <= 0:
		return Rect2()
	return Rect2(safe.position.x / pixel, safe.position.y / pixel, maxf(screen.x - safe.end.x, 0.0) / pixel, maxf(screen.y - safe.end.y, 0.0) / pixel)


## Positions every panel for the current shape (desktop or phone).
func _layout() -> void:
	var view := _root.get_viewport_rect().size
	var inset := _insets()
	_phone = view.x <= PHONE_WIDTH
	var framed := _screen != "" and not _drawer
	var tile_open := _tile.visible or bool(_tile.get_meta("wanted", false))
	for chip: HudChip in [_coin, _food, _integrity_chip]:
		chip.set_compact(_phone, chip == _coin)
	_separator.visible = not _phone
	_gear.get_node("Cog").visible = not _phone
	_gear.get_node("Sliders").visible = _phone
	_right.set_compact(_phone)
	_tile.set_compact(_phone)
	_orb.set_compact(_phone)
	_destinations.visible = not _phone and not (_chrome_flags & CHROME_NO_NAV)
	_chrome.visible = _phone or not (_chrome_flags & CHROME_HIDE)
	_tab_bar.visible = _phone and not (tile_open and not framed) and not (_chrome_flags & CHROME_NO_NAV)
	_minimap_frame.visible = not _phone and _screen == ""
	_right_column.visible = not framed
	_orb.visible = not framed or (bool(_chrome_flags & CHROME_ORB) and not _phone)
	_tile.visible = tile_open and not framed
	_tracker.visible = not _phone and _screen == ""
	_tracker_line.visible = _phone and _screen == ""
	var gear := HudKit.box(HudKit.WELL, HudKit.GILT, 0)
	if _phone:
		gear = HudKit.box(Color.TRANSPARENT, Color.TRANSPARENT, 0)
	_gear.add_theme_stylebox_override("panel", gear)
	_gear.custom_minimum_size = Vector2(44, 44) if _phone else Vector2(34, 34)
	_gear.size_flags_vertical = Control.SIZE_FILL if _phone else Control.SIZE_SHRINK_CENTER
	var bar_style := HudKit.box(HudKit.INK_SOLID if _phone else HudKit.INK, HudKit.EDGE, 0, 8 if _phone else 0)
	if not _phone:
		bar_style.border_color = HudKit.EDGE
		bar_style.border_width_bottom = 1
		bar_style.content_margin_left = 6
		bar_style.content_margin_right = 6
		bar_style.shadow_color = Color(0, 0, 0, 0.5)
		bar_style.shadow_size = 14
		bar_style.shadow_offset = Vector2(0, 10)
	_bar_panel.add_theme_stylebox_override("panel", bar_style)
	_resource_bar.add_theme_constant_override("separation", 0 if _phone else 4)
	if _phone:
		_layout_phone(view, inset)
	else:
		_layout_desktop(view)
	_side.follow(self, view, _phone, framed or not _tile.visible, inset.position.y)
	_toast.place(view, _phone, _screen != "", inset.position.y)


func _layout_desktop(view: Vector2) -> void:
	_bar_panel.custom_minimum_size = Vector2(0, 46)
	_place(_bar_panel, Vector2(16, 12))
	_place(_destinations, Vector2(16, 12 + 46 + 10))
	_tracker.position = Vector2(16, 156)
	_right_column.reset_size()
	_right_column.position = Vector2(view.x - _right_column.size.x - 16, 12)
	var map := _place(_minimap_frame, Vector2(16, 0), 200)
	_minimap_frame.position.y = view.y - 16 - map.y
	_orb.position = view - _orb.size - Vector2(16, 16)
	var width := clampf(view.x - 720.0, 420.0, 660.0)
	var sheet := _place(_tile, Vector2((view.x - width) * 0.5, 0), width)
	_tile.position.y = view.y - 16 - sheet.y
	_stats.position = Vector2(_right_column.position.x, _right_column.position.y + _right_column.size.y + 8)


func _layout_phone(view: Vector2, inset: Rect2) -> void:
	var left := inset.position.x + 4.0
	var right := inset.size.x + 4.0
	_bar_panel.custom_minimum_size = Vector2(0, 46)
	_place(_bar_panel, Vector2(left, inset.position.y + 4.0), view.x - left - right)
	var top := inset.position.y + 4.0 + 46.0 + 6.0
	var tabs_height := 58.0 + inset.size.y
	_tab_bar.custom_minimum_size = Vector2(0, tabs_height)
	_place(_tab_bar, Vector2(0, view.y - tabs_height), view.x)
	var line := _place(_tracker_line, Vector2(left, top))
	_tracker_line.size.x = minf(line.x, view.x * 0.56 - left - right - 4.0)
	_right_column.reset_size()
	_right_column.size.x = minf(_right_column.size.x, view.x * 0.44)
	_right_column.position = Vector2(view.x - right - _right_column.size.x, top)
	_orb.position = Vector2(view.x - inset.size.x - 10.0 - _orb.size.x, view.y - tabs_height - 12.0 - _orb.size.y)
	var sheet := _place(_tile, Vector2(0, 0), view.x)
	_tile.size.y = minf(sheet.y, view.y * 0.62)
	_tile.position.y = view.y - _tile.size.y
	_stats.position = Vector2(left + 6.0, top + 44.0)


func set_resources(coin: float, coin_per_day: float, _food_stock: float, manpower: float, manpower_cap: float) -> void:
	var session := _session()
	var per_day := coin_per_day
	if session != null:  # net: income less coin upkeep (empireCoinIncome)
		var upkeep: Variant = session.player.get("upkeepPerMinute", {})
		per_day -= float(upkeep.get("gold", 0.0) if upkeep is Dictionary else 0.0) * 1440.0
	var rate := "%s%.1f/day" % ["+" if per_day >= 0.0 else "−", absf(per_day)]
	_coin.show_value(_thousands(int(floorf(coin))), HudKit.TEXT, "", rate, HudKit.GREEN if per_day >= 0.0 else HudKit.RED)
	_orb.set_pool(int(floorf(manpower)), int(floorf(manpower_cap)))
	if session != null and not _pending():
		_figures.food(session, _food)


func set_empire(name: String, color: Color, tiles: int, towns: int, _rank: int, _total: int) -> void:
	if not live:
		_coin.show_value(_thousands(tiles * 3 + towns * 40), HudKit.TEXT, "", "+%d.0/day" % (tiles / 4 + towns * 6))
		_food.show_value(str(towns), HudKit.GREEN_HI if towns > 0 else HudKit.MUTED, " free")
	var session := _session()
	var crest: Texture2D = null
	if session != null:
		crest = SocialKit.crest_texture(SocialState.of(session).crest_of(session.self_id), 34)
	for item in _bubbles:
		if item.key == "self":
			item.set_face(name.strip_edges().left(1).to_upper() if name.strip_edges() != "" else "?", crest, color)
			item.tooltip_text = "%s, your profile" % name
	_orb.set_color(color)
	if live and _integrity_pct < 0.0 and not _pending():
		set_integrity(100.0)
	if session != null:
		_figures.refill(session, _orb)
		if not _pending():
			_figures.food(session, _food)
		_right.update(session)
		_badges(session)
	_layout()


func _badges(session: LiveSession) -> void:
	var counts := HudRight.badges(session, _figures)
	if _figures.chronicle.opens:
		_figures.chronicle.opens = false
		briefing_ready.emit()
	for item in _bubbles:
		item.set_badge(str(counts.get(item.key, 0)), item.key in ["chronicle", "ranks"])


## The live session through main.gd, when this is a live game.
func _session() -> LiveSession:
	var parent := get_parent()
	return parent.get("live") as LiveSession if live and parent != null and "live" in parent else null


## Rivals come from the session (met empires, pacts, wars), not this list.
func set_rivals(_entries: Array) -> void:
	pass


func _thousands(value: int) -> String:
	var text := str(absi(value))
	var out := ""
	while text.length() > 3:
		out = "," + text.right(3) + out
		text = text.left(text.length() - 3)
	return ("-" if value < 0 else "") + text + out


## Offline showcase: the demo tile panel (no server behind it).
func show_tile(info: Dictionary, owner_name: String, _owner_color: Color, can_expand: bool, is_own: bool) -> void:
	var title: String = info["terrain"]
	if info["town"]:
		title = "Town"
	elif info["wonder"] != "":
		title = info["wonder"]
	elif info["dock"]:
		title = "Dock"
	var rows := [
		{"id": "demo:expand", "label": "Expand here" if can_expand else ("Your land" if is_own else "Not adjacent"), "group": "act", "disabled": not can_expand, "reason": ""},
		{"id": "demo:home", "label": "Capital", "group": "", "disabled": false, "reason": ""},
		{"id": "demo:pause", "label": "Resume" if _paused else "Pause", "group": "", "disabled": false, "reason": ""},
	]
	show_tile_live(title, "(%d,%d)" % [info["x"], info["y"]], "Yours" if is_own else owner_name, Color.TRANSPARENT, rows)


## Live play: the tile panel with what the player can do there. Each action
## is {id, label, detail, disabled, reason, group} from TileActions.
func show_tile_live(title: String, detail: String, owner_name: String, _owner_color: Color, actions: Array) -> void:
	_tile.show_tile(title, detail, owner_name, actions)
	_tile.set_meta("wanted", true)
	_layout.call_deferred()


func set_storm(explored: Texture2D) -> void:
	_minimap.set_storm(explored)


func hide_tile() -> void:
	_tile.visible = false
	_tile.set_meta("wanted", false)
	_layout.call_deferred()


## A short line the player should see now: a refusal, a battle result.
## kind: the web's alert tone, "warn" / "error" / "success" / "info" ("" = plain).
func toast(text: String, title := "", kind := "") -> void:
	_toast.show_text(text, title, kind)
	_layout()


func set_slots(_used: int, _limit: int) -> void:
	pass  # OrdersTracker draws the Dev slots row from the server's figures


func set_integrity(percent: float) -> void:
	_integrity_pct = clampf(percent, 0.0, 100.0)
	_integrity_chip.show_value("%d%%" % int(round(_integrity_pct)))


func _pending() -> bool:
	return _integrity_pct < 0.0 and Time.get_ticks_msec() < _fresh_at


## Frame figures: only with --stats (test runs); the web shows none.
func set_stats(text: String) -> void:
	_stats.text = text
	_stats.visible = _show_stats and text != ""


func set_view(focus: Vector3, extent: float) -> void:
	_minimap.set_view(focus, extent)
	var session := _session()
	if session != null:
		_minimap.frame_explored(session.explored)
	_coords.text = "Minimap (%d, %d)" % [int(focus.x), int(focus.z)]


## True when a screen point (in viewport coordinates) is over a HUD panel.
func covers(point: Vector2) -> bool:
	for control: Control in [_bar_panel, _destinations, _tracker, _tracker_line, _clock, _right.rivals, _minimap_frame, _tile, _orb, _tab_bar, _toast]:
		if control.is_visible_in_tree() and control.get_global_rect().has_point(point):
			return true
	for control in blockers:
		if is_instance_valid(control) and control.is_visible_in_tree() and control.get_global_rect().has_point(point):
			if control.has_meta("covers") and not (control.get_meta("covers") as Callable).call(point):
				continue  # e.g. a bare screen's frame: only its own panels cover the map
			return true
	return false


## hud_screens.gd lays its frame out between these: the display's safe-area
## top, and the height the phone's tab bar takes at the bottom (logical px).
func safe_top() -> float:
	return _insets().position.y


func nav_inset() -> float:
	return 58.0 + _insets().size.y if _phone else 16.0
