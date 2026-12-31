class_name TownPlotPick
extends Control
## Choosing a building's plot on the map (client-hud-v2-town-plot-pick.ts and
## client-plot-yields.ts): the Town screen steps aside, every open plot shows
## what the building would give there, the best in gold, and the bar at the
## foot builds on the chosen one. For every building with a figure.
## After a build the next best plot is framed, so each more is one tap.

const K := preload("res://scripts/hud_screen_town_kit.gd")
const BEST := Color("f0c75e")
const BEST_INK := Color("ffe9a8")
const QUIET := Color("8a7a55")
const FILL := Color(0x1a / 255.0, 0x16 / 255.0, 0x10 / 255.0, 0.9)
const REACHED := Color("50dc6e")
const PHONE := 640.0
## Screen distance between two plots below which only the figure shows, and below which only the best keep one.
const TIGHT := 58.0
const FAR := 32.0

var game: LiveGame
var screens: HudScreens
var row := {}
var town := -1
var chosen := -1
var built := 0
## Plots ordered here: taken, though the server has not shown the building yet.
var _ordered: Array = []
var _plots: Array = []
var _figures := {}
var _pills := {}
var _bar := PanelContainer.new()
var _stale := false


## Starts the pick for `build` in `at`; false when it has no figure or there is no choice to make.
static func begin(host: HudScreens, at: int, build: Dictionary) -> bool:
	var type := String(build.get("structure", ""))
	if host.game == null or not (BuildingSite.matters(type) or FoodReach.handles(type) or not BuildingSite.plain_figure(String(build.get("id", ""))).is_empty()):
		return false
	var state := BuildCatalogState.new(host.session)
	if not BuildingSite.new(state, at).known():
		return false
	var plots := open_plots(state, at, type)
	if plots.size() < 2:
		return false
	var pick := TownPlotPick.new()
	pick.game = host.game
	pick.screens = host
	pick.row = build
	pick.town = at
	host.game.host.hud.add_child(pick)
	host.close()
	host.game.fly_to(at)
	host.game.orders.select.plot_pick = pick
	return true


## The open plots of `town` that can take `type`.
static func open_plots(state: BuildCatalogState, at: int, type: String) -> Array:
	var plain := bool(BuildCatalogState.structure(type).get("excludesResourceTiles", false))
	return BuildCatalogTown.plots(state, at).filter(func(plot: Dictionary) -> bool: return plot["state"] == "open" and not (plain and String(state.tile(plot["index"]).get("resource", "")) != "")).map(func(plot: Dictionary) -> int: return plot["index"])


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	z_index = 51
	add_child(_bar)
	game.host.hud.blockers.append(_bar)
	screens.session.tiles_changed.connect(func(_indices: PackedInt32Array) -> void: _stale = true)
	_read()


func _exit_tree() -> void:
	game.host.hud.blockers.erase(_bar)


## Reads the plots again: figures, the chosen one kept while it is still open.
func _read() -> void:
	_stale = false
	var state := BuildCatalogState.new(screens.session)
	var type := String(row["structure"])
	_plots = open_plots(state, town, type).filter(func(index: int) -> bool: return index not in _ordered)
	var site := BuildingSite.new(state, town)
	for index: int in _ordered:
		site.sites[index] = type
	_figures.clear()
	for index: int in _plots:
		_figures[index] = site.figure(type, index, String(row["id"]))
	if chosen not in _plots:
		chosen = site.best(type, _plots)
	if _plots.is_empty():
		stop()
		return
	_draw_pills()
	_draw_bar()
	game.orders.select.redraw()


## The farms or towns the chosen plot would reach, washed green (orders_select_hub.gd redraw).
func marks() -> Array:
	return _figures.get(chosen, {}).get("reached", []).map(func(index: int) -> Array: return [index, REACHED, 0.42, 0.9, 1.0])


func _process(_delta: float) -> void:
	if screens.is_open():
		stop(false)
		return
	if _stale:
		_read()
	var world := screens.session.world
	var camera: Camera3D = game.host.rig.camera
	var home := WorldWrap.near(Vector3(town % world.width + 0.5, 0.0, town / world.width + 0.5))
	var apart := camera.unproject_position(home).distance_to(camera.unproject_position(home + Vector3.RIGHT))
	for index: int in _pills:
		var pill: Control = _pills[index]
		var at := Vector2(index % world.width + 0.5, index / world.width + 0.5)
		var ground := WorldWrap.near(Vector3(at.x, maxf(world.height_at(at.x, at.y), 0.0), at.y))
		pill.visible = not camera.is_position_behind(ground) and (apart >= FAR or pill.has_meta("best"))
		var icon: Control = pill.get_child(0).get_child(0)
		if icon.visible != (apart >= TIGHT):
			icon.visible = apart >= TIGHT
			pill.reset_size()
		if pill.visible:
			pill.position = (camera.unproject_position(ground) - pill.size * 0.5).round()


func _draw_pills() -> void:
	for pill: Node in _pills.values():
		pill.queue_free()
	_pills.clear()
	var top := 0.0
	for figure: Dictionary in _figures.values():
		top = maxf(top, figure["value"])
	for index: int in _plots:
		var figure: Dictionary = _figures[index]
		var best: bool = not figure.has("same") and figure["value"] > 0.0 and figure["value"] >= top - 0.05
		var pill := PanelContainer.new()
		var style := HudKit.box(Color("4a3a12") if index == chosen else FILL, BEST if best or index == chosen else QUIET, 6, 14)
		style.set_border_width_all(2 if best or index == chosen else 1)
		style.content_margin_top = 3
		style.content_margin_bottom = 3
		pill.add_theme_stylebox_override("panel", style)
		pill.mouse_filter = Control.MOUSE_FILTER_IGNORE  # the tap is the tile's (tap())
		var line := HudKit.row(3)
		line.mouse_filter = Control.MOUSE_FILTER_IGNORE
		line.add_child(_icon(String(figure["icon"])))
		line.add_child(HudKit.label(String(figure["text"]), HudKit.body_bold_font, 15 if best else 14, BEST_INK if best else HudKit.TEXT))
		pill.add_child(line)
		add_child(pill)
		if best:
			pill.set_meta("best", true)
		pill.reset_size()
		_pills[index] = pill


func _icon(kind: String) -> TextureRect:
	match kind:
		"food":
			return HudKit.icon("food-96.png", 16)
		"coin":
			return HudKit.icon("gold-96.png", 16)
		"biota":
			return HudKit.icon("resources/luxury-biota-96.png", 16)
		"manpower":
			return HudScreenTownsIcons.icon("LEVY", HudKit.TEXT, 16)
		"growth":
			return HudScreenTownsIcons.icon("GROWTH", HudKit.TEXT, 16)
	return HudScreenTownsIcons.icon(kind, HudKit.TEXT, 16)


## A map tap while the pick runs: chooses the plot tapped. Always eaten, so nothing else opens under the bar.
func tap(index: int) -> bool:
	if index in _plots and index != chosen:
		chosen = index
		_draw_pills()
		_draw_bar()
		game.orders.select.redraw()
	return true


func effect_text() -> String:
	var figure: Dictionary = _figures.get(chosen, {})
	if figure.is_empty():
		return ""
	if figure.has("line"):
		return String(figure["line"])
	if figure.has("arms"):
		var parts := ["Empire attack +%s%%" % BuildingSite.part(figure["arms"]["attack"]), "Empire defense +%s%%" % BuildingSite.part(figure["arms"]["defense"])]
		if figure["icon"] == "defense":
			parts.reverse()
		return " · ".join(parts)
	if figure["icon"] == "food":
		return "%s food%s" % [figure["text"], " · halves add up" if String(figure["text"]).contains(".") else ""]
	return "%s coin/day" % figure["text"] if figure["value"] > 0.0 else "No coin from this town until it is fed"


func _draw_bar() -> void:
	for child in _bar.get_children():
		child.queue_free()
	var view := get_viewport_rect().size
	var phone := view.x <= PHONE
	var style := HudKit.box(HudKit.INK, HudKit.GILT, 14, 0)
	_bar.add_theme_stylebox_override("panel", style)
	var column := HudKit.column(6)
	column.add_child(K.cinzel(String(row["label"]), 16, HudKit.GOLD_HI, 0.8))
	column.add_child(K.mono(String(row.get("cost", "")), 12, HudKit.TAN))
	column.add_child(HudKit.label(effect_text(), HudKit.body_bold_font, 14, Color("8fd99a")))
	var buttons := HudKit.row(10)
	var leave := HudKit.button("Done" if built > 0 else "Cancel", false)
	leave.pressed.connect(stop)
	var go := HudKit.button("Build another" if built > 0 else "Build here", true)
	go.pressed.connect(confirm)
	for press: Button in [leave, go]:
		press.custom_minimum_size.y = 44
		press.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		buttons.add_child(press)
	column.add_child(buttons)
	_bar.add_child(column)
	_bar.custom_minimum_size.x = view.x if phone else 420.0
	_bar.reset_size()
	_place_bar.call_deferred()


func _place_bar() -> void:
	var view := get_viewport_rect().size
	_bar.position = Vector2((view.x - _bar.size.x) * 0.5, view.y - _bar.size.y - (0.0 if view.x <= PHONE else 24.0))


## Build here: the row is read again first, as coin, manpower or a slot may have gone since.
func confirm() -> void:
	var fresh := {}
	for other: Dictionary in BuildCatalog.rows_for_town(screens.session, town):
		if other["id"] == row["id"]:
			fresh = other
	if fresh.is_empty() or fresh["disabled"]:
		game.host.hud.toast(String(fresh.get("reason", "This can't be built here now.")), "", "warn")
		stop()
		return
	fresh["target"] = chosen
	if BuildCatalog.send(screens.session, fresh) == "":
		return
	row = fresh
	if String(row["structure"]) == "TRADE_NEXUS" or FoodReach.handles(String(row["structure"])):  # one per town
		stop()
		return
	built += 1
	_ordered.append(chosen)
	chosen = -1
	_read()


## Ends the pick, back to the Town screen unless another screen took over.
func stop(back := true) -> void:
	if is_queued_for_deletion():
		return
	game.orders.select.plot_pick = null
	game.orders.select.redraw()
	queue_free()
	if back:
		HudScreenTown.show_town(screens, town)
