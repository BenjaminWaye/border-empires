class_name HudScreenTown
extends HudScreenBase
## The Town screen (client-hud-v2-town.ts, -runtime.ts; layout from
## client-hud-v2-town-battle.css and client-hud-v2-compact-screens.css):
## the town's panel on the left, its build list on the right, and the action
## bar at the foot, over the live map. Opened from a Towns list row
## (show_town). Builds go out as the web's own BUILD_* commands via
## BuildCatalog; focus as SET_TOWN_FOCUS. Nothing is shown before the server
## confirms it.

const K := preload("res://scripts/hud_screen_town_kit.gd")
const LEFT_WIDTH := 362.0
const RIGHT_WIDTH := 422.0
const PHONE_TOP := 56.0

## The town the next open shows, and its selected tile (set by show_town / show_focus).
static var pending := -1
static var pending_focus := -1
## A building the next open picks (the Farm Plot pointer).
static var pending_pick := ""

var town := -1
## The selected tile: the town itself, or one of its support tiles (the build target).
var focus := -1
var category := ""
var picked := ""
var placed_before := false
var flash := ""
var focus_open := false
var focus_pick := ""
var _scrolls := {}
## Set by a link that picked a building: its row, often far down the list, is scrolled into view once.
var _show_pick := false
var _actions: Array = []
var _panels: Array = []


## Opens the Town screen on our town at `index`, moving the camera there (openTownAt).
static func show_town(host_screens: HudScreens, index: int) -> void:
	show_focus(host_screens, index, index)


## Opens (or moves) the screen on `town` with `tile` selected. The camera closes in
## on the town only from the town itself, and only when the town changes.
static func show_focus(host_screens: HudScreens, index: int, tile: int) -> void:
	var open := host_screens.is_open() and host_screens._name == "Town"
	var current: int = (host_screens._current as HudScreenTown).town if open else -1
	pending = index
	pending_focus = tile
	if host_screens.game != null and tile == index and current != index:
		host_screens.game.fly_to(index)
	if open:
		(host_screens._current as HudScreenTown).opened()
		host_screens.refresh()
	else:
		host_screens.open("Town")


func bare() -> bool:
	return true


func fills() -> bool:
	return true


func max_width() -> float:
	return 0.0


## The web town screen drops the nav (its bar takes the foot) and keeps the manpower orb.
func chrome() -> int:
	return Hud.CHROME_NO_NAV | Hud.CHROME_ORB


func title() -> String:
	return "Town"


func listens() -> Array:
	return ["player", "tiles", "tech"]


func interval() -> float:
	return 1.0


func opened() -> void:
	if pending >= 0 and pending != town:
		town = pending
		_reset()
	if pending >= 0:
		if pending_focus != focus:
			category = ""
			_scrolls.erase("build")
		focus = pending_focus if pending_focus >= 0 else town
	if pending_pick != "":
		picked = pending_pick
		_show_pick = true
		category = String(BuildCatalogState.action(pending_pick).get("category", ""))
		pending_pick = ""
	pending = -1
	pending_focus = -1


func _reset() -> void:
	category = ""
	picked = ""
	placed_before = false
	flash = ""
	focus_pick = ""
	_scrolls.clear()


## Our towns in the web's order (myTowns: by name, then x, then y).
func town_list() -> Array:
	var list: Array = []
	for index: int in session.own_towns:
		var tile: Dictionary = session.tiles.get(index, {})
		if tile.get("town") is Dictionary:
			list.append(index)
	var width := session.world.width
	list.sort_custom(func(a: int, b: int) -> bool:
		var na := String(session.tiles[a]["town"].get("name", ""))
		var nb := String(session.tiles[b]["town"].get("name", ""))
		if na != nb:
			return na < nb
		return a % width < b % width or (a % width == b % width and a / width < b / width))
	return list


func step(by: int) -> void:
	var list := town_list()
	var at := list.find(town)
	if list.is_empty():
		return
	show_town(host, list[posmod(at + by, list.size())])


func toggle_focus() -> void:
	focus_open = not focus_open
	host.refresh()


func pick_focus(choice: String) -> void:
	focus_open = true
	focus_pick = "" if focus_pick == choice else choice
	host.refresh()


func confirm_focus(choice: String) -> void:
	focus_pick = ""
	session.command("SET_TOWN_FOCUS", {"tiles": [{"x": town % session.world.width, "y": town / session.world.width}], "focus": choice})
	host.refresh()


func pick_category(id: String) -> void:
	category = id
	host.refresh()


## Picks `id` in the town's own build list (the biota fix's "Build Vivarium").
func pick_build(id: String) -> void:
	focus = town
	picked = id
	category = String(BuildCatalogState.action(id).get("category", ""))
	host.refresh()


## A pointer's tap: the Town screen on `index`, with `pick` picked when given.
func open_town(index: int, pick := "") -> void:
	pending_pick = pick
	show_town(host, index)


func pick_row(id: String) -> void:
	picked = "" if picked == id else id
	flash = ""
	host.refresh()


## Place: Fortify / Siege open their tier picker and a refinery its field
## choice (sent at once with one eligible field); anything else sends the
## row's BUILD_* command for the plot it targets, or queues it.
func place(row: Dictionary, variant: String, extra := {}) -> void:
	var at := int(row.get("target", town))
	var width := session.world.width
	if row.has("tiers") and variant == "":
		HudScreenTownSheet.show_over(host, String(row["label"]), "Choose a tier for (%d, %d)" % [at % width, at / width], row["tiers"], func(tier: Dictionary) -> void: place(row, String(tier["variant"])))
		return
	if row.has("refinery_town") and extra.is_empty():
		var search := BuildCatalogRefinery.new(BuildCatalogState.new(session))
		var options := search.options(String(row["structure"]), int(row["refinery_town"]))
		var eligible := options.filter(func(o: Dictionary) -> bool: return o["status"] == "eligible")
		var pick := func(option: Dictionary) -> void: place(row, "", {"fieldX": int(option["anchor"]) % width, "fieldY": int(option["anchor"]) / width})
		if eligible.size() == 1:
			pick.call(eligible[0])
			return
		var name := String(BuildCatalogState.structure(String(row["structure"])).get("name", row["structure"]))
		var resource := String(BuildCatalogRefinery.FIELDS.get(String(row["structure"]), "")).to_lower()
		var town_name := String(session.tile(int(row["refinery_town"])).get("town", {}).get("name", "Town"))
		HudScreenTownSheet.show_over(host, "Choose a field for the %s" % name, "%s: %s fields within reach" % [town_name, resource], search.sheet_rows(options), pick)
		return
	if focus == town and TownPlotPick.begin(host, town, row):
		return
	var queued := BuildCatalog.queues(session)
	if BuildCatalog.send(session, row, variant, extra) == "":
		return
	placed_before = true
	flash = "✓ Queued" if queued else "✓ Placed"
	host.refresh()
	get_tree_timer(1.5, func() -> void:
		flash = ""
		host.refresh())


func get_tree_timer(seconds: float, done: Callable) -> void:
	host.get_tree().create_timer(seconds).timeout.connect(done)


## Opens the Manifest on the research a locked row waits for.
func open_tech(tech: String) -> void:
	host.open("Manifest")
	var manifest: Variant = host._made.get("Manifest")
	if manifest != null:
		manifest.set("_selected", tech)
		host.refresh()


## A tile action of the town (TileActions rows), or {}.
func action(id: String) -> Dictionary:
	for row: Dictionary in _actions:
		if row.get("id") == id:
			return row
	return {}


func run_action(id: String) -> void:
	run_action_on(town, id)


func run_action_on(index: int, id: String) -> void:
	if game != null and index >= 0:
		game.actions.run(index, id)
		host.refresh()


## The selected support tile's tile actions ([] while the town itself is selected).
func focus_actions() -> Array:
	return game.actions.list(focus) if game != null and focus != town and focus >= 0 else []


## The rows the build panel lists: the town's (each placed on a free plot), or the selected tile's.
func build_rows() -> Array:
	if focus == town or focus < 0:
		return BuildCatalog.rows_for_town(session, town)
	return BuildCatalog.rows_for_tile(session, focus)


func build(body: VBoxContainer) -> void:
	if town < 0:
		# Opened by name (--screen=Town): our first town once the map has it.
		var list := town_list()
		if list.is_empty():
			return
		town = list[0]
		for arg: String in OS.get_cmdline_user_args():
			if arg.begins_with("--town="):
				var at := arg.trim_prefix("--town=").split(",")
				town = session.world.index_of(int(at[0]), int(at[1]))
				focus = town
	_test_steps()
	var tile: Dictionary = session.tiles.get(town, {})
	if not (tile.get("town") is Dictionary) or String(tile.get("ownerId", "")) != session.self_id:
		host.close.call_deferred()
		return
	_actions = game.actions.list(town) if game != null else []
	var phone := host.is_phone()
	var view := host.get_viewport_rect().size
	var root := Control.new()
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.size_flags_vertical = Control.SIZE_EXPAND_FILL
	root.custom_minimum_size = view
	body.add_child(root)
	var hud := host._hud()
	var top := (hud.safe_top() if hud != null else 0.0) + (PHONE_TOP if phone else 74.0)
	if focus < 0 or HudScreenTownTap.town_for(session, focus) != town:
		focus = town
	var bar := HudScreenTownBar.new(self, phone).build()
	root.add_child(bar)
	var bar_size := bar.get_combined_minimum_size()
	var bar_rect := Rect2(0, view.y - bar_size.y, view.x, bar_size.y) if phone else Rect2(((view.x - bar_size.x) * 0.5), view.y - 16.0 - bar_size.y, bar_size.x, bar_size.y)
	bar.position = bar_rect.position.round()
	bar.size = bar_rect.size
	var left := _left(phone)
	root.add_child(left)
	var left_content: Control = left.get_meta("content")
	if phone:
		var height := minf(left_content.get_combined_minimum_size().y + 4.0, roundf(view.y * 0.34) + 4.0)
		left.position = Vector2(0, top)
		left.size = Vector2(view.x, height)
	else:
		left.position = Vector2(16, top)
		left.size = Vector2(LEFT_WIDTH, view.y - top - 16.0)
	# The teal top edge (border-top: 3px #3fb0a6) over the panel's own edge.
	var edge := ColorRect.new()
	edge.color = K.TEAL
	edge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	edge.position = left.position
	edge.size = Vector2(left.size.x, 3)
	root.add_child(edge)
	var right := _right(phone)
	root.add_child(right)
	if phone:
		right.position = Vector2(0, left.position.y + left.size.y)
		right.size = Vector2(view.x, bar.position.y - right.position.y)
	else:
		right.position = Vector2(view.x - 16.0 - RIGHT_WIDTH, top)
		right.size = Vector2(RIGHT_WIDTH, view.y - top - 212.0)
	_panels = [bar, left, right]


## hud.covers(): only the Town panels hide the map; the map between them takes taps.
func covers(point: Vector2) -> bool:
	return _panels.any(func(panel: Variant) -> bool: return is_instance_valid(panel) and (panel as Control).is_visible_in_tree() and (panel as Control).get_global_rect().has_point(point))


func _remember(scroll: ScrollContainer, key: String) -> void:
	var at := int(_scrolls.get(key, 0))
	scroll.scroll_vertical = at
	scroll.ready.connect(func() -> void: scroll.set_deferred("scroll_vertical", at))
	scroll.get_v_scroll_bar().value_changed.connect(func(value: float) -> void: _scrolls[key] = int(value))
	if key == "build" and _show_pick:
		scroll.ready.connect(_scroll_to_pick.bind(scroll))


func _scroll_to_pick(scroll: ScrollContainer) -> void:
	# Two frames: the list has its row heights only once it has been laid out.
	for _frame in 2:
		await scroll.get_tree().process_frame
		if not is_instance_valid(scroll) or not scroll.is_inside_tree():
			return
	_show_pick = false
	var row := scroll.find_child(HudScreenTownBuild.PICKED_ROW, true, false) as Control
	if row != null:
		scroll.scroll_vertical += int(row.global_position.y - scroll.global_position.y)


func _left(phone: bool) -> PanelContainer:
	var panel := K.panel(K.PANEL_FILL, K.PANEL_EDGE, [3, 0, 1, 0] if phone else [3, 1, 1, 1], not phone)
	var content := HudScreenTownLeft.new(self, town, phone).build()
	var scroll := K.scroller(content)
	panel.add_child(scroll)
	panel.set_meta("content", content)
	_remember(scroll, "left")
	return panel


func _right(phone: bool) -> PanelContainer:
	var panel := K.panel(K.PANEL_FILL, K.PANEL_EDGE, [1, 0, 1, 0] if phone else [1, 1, 1, 1], not phone)
	var rows := build_rows()
	var parts := HudScreenTownBuild.new(self, town, phone, rows).build()
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 0)
	if phone:
		# The whole build panel scrolls as one column on a phone.
		var all := VBoxContainer.new()
		all.add_theme_constant_override("separation", 0)
		all.add_child(parts[0])
		all.add_child(parts[1])
		var scroll := K.scroller(all)
		scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
		column.add_child(scroll)
		_remember(scroll, "build")
	else:
		column.add_child(parts[0])
		var scroll := K.scroller(parts[1])
		scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
		column.add_child(scroll)
		_remember(scroll, "build")
	if parts[2] != null:
		column.add_child(parts[2])
	panel.add_child(column)
	return panel


## --town-do=open,focus:LEVY,confirm,cat:infrastructure,pick:build_relay_beacon,place
## presses the screen's own controls 1.5s apart, for test shots.
var _steps_started := false


func _test_steps() -> void:
	if _steps_started:
		return
	for arg: String in OS.get_cmdline_user_args():
		if arg.begins_with("--town-do="):
			_steps_started = true
			var delay := 2.0
			for step: String in arg.trim_prefix("--town-do=").split(","):
				get_tree_timer(delay, _test_step.bind(step))
				delay += 1.5


func _test_step(step: String) -> void:
	var at := step.find(":")
	var verb := step.substr(0, at) if at >= 0 else step
	var value := step.substr(at + 1) if at >= 0 else ""
	match verb:
		"open":
			toggle_focus()
		"focus":
			pick_focus(value)
		"confirm":
			confirm_focus(focus_pick)
		"cat":
			pick_category(value)
		"pick":
			pick_row(value)
		"tap":
			var where := value.split(";")
			if game != null:
				game.host._select_tile(Vector2i(int(where[0]), int(where[1])))
		"place":
			for row: Dictionary in build_rows():
				if row["id"] == picked:
					place(row, value)
