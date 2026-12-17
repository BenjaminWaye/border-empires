class_name GalaxySpaceStage
extends Control
## What sits behind Space View's chrome: the 3D galaxy, the flat strategic map
## over it (hidden until asked for) and that map's "Galaxy View" way back,
## wired as the web's client-space-view.ts wires them. Also keeps the fleets in
## flight and the threat rings fresh (client-space-view-fleet-fetch.ts, every
## 20 s) and turns the Duke status into markers (client-space-view-markers.ts).

signal relabel

const K = preload("res://scripts/galaxy_kit.gd")

var view: GalaxySpaceView
var scene := GalaxySpaceScene.new()
var map := GalaxySpaceMap.new()
var exit: Button
var focused := false
## {seasonId: true} for systems with a fleet inbound (/hq/galaxy/fleets/incoming).
var threatened := {}
var _legacy: Array = []
var _raids: Array = []
var _since := 0.0


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(scene)
	map.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	map.clock = view.now
	map.visible = false
	add_child(map)
	exit = K.button("Galaxy View", func() -> void:
		hide_map()
		scene.reset_view())
	exit.alignment = HORIZONTAL_ALIGNMENT_CENTER
	exit.visible = false
	add_child(exit)
	scene.system_selected.connect(view.open_system)
	scene.focus_changed.connect(func(on: bool) -> void:
		focused = on
		if not on:
			view.cards.show_stop("")
		relabel.emit())
	scene.zoomed_out.connect(show_map)
	map.system_picked.connect(func(id: String) -> void:
		hide_map()
		scene.focus_system(id)
		view.open_system(id))
	map.court_picked.connect(func() -> void: view.show_tab("COURT"))
	# A press outside an open panel closes it (mountPanelDismissal).
	for surface: Control in [scene, map]:
		surface.gui_input.connect(func(event: InputEvent) -> void:
			if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT and view.panel_kind != "":
				view.close_panel())
	view.api.changed.connect(_on_reply)


func label() -> String:
	return "Galaxy View" if map.visible or focused else "Galaxy Map"


## The top bar's map button: back out of the flat map, else out of a focused
## system, else open the flat map.
func press_map_button() -> void:
	if map.visible:
		hide_map()
		scene.reset_view()
	elif focused:
		scene.reset_view()
	else:
		show_map()


func show_map() -> void:
	map.reset_view()
	map.visible = true
	exit.visible = true
	place()
	relabel.emit()


func hide_map() -> void:
	map.visible = false
	exit.visible = false
	relabel.emit()


func place() -> void:
	var phone := view.is_phone()
	exit.add_theme_font_size_override("font_size", 12 if phone else 13)
	exit.custom_minimum_size = Vector2(0, 40 if phone else 0)
	exit.size = exit.get_combined_minimum_size()
	exit.position = Vector2((size.x - exit.size.x) * 0.5, size.y - exit.size.y - ((GalaxySpaceView.NAV_HEIGHT + 8.0 + 12.0) if phone else 18.0))


func refresh_fleets() -> void:
	_since = 0.0
	view.api.need("threats", "/hq/galaxy/fleets/incoming", 0.0)
	view.api.need("fleets", "/hq/galaxy/fleets", 0.0)


func _on_reply(key: String) -> void:
	if key == "threats" and view.api.code("threats") == 200:
		threatened = {}
		var threats: Variant = view.api.body("threats").get("threats")
		for threat: Variant in (threats if threats is Array else []):
			if threat is Dictionary:
				threatened[String(threat.get("targetSeasonId", ""))] = true
		scene.set_threats(threatened)
	elif key == "fleets" and view.api.code("fleets") == 200:
		var orders: Variant = view.api.body("fleets").get("orders")
		_legacy = (orders if orders is Array else []).filter(func(o: Variant) -> bool: return o is Dictionary and o.get("status") == "TRAVELING")
		scene.set_fleet_orders(_legacy + _raids)


## Fresh listing models and Duke status ({} when not a Duke).
func apply(models: Array, status: Dictionary) -> void:
	var marks := markers_from(status)
	scene.set_planets(models)
	scene.set_markers(marks)
	map.markers = marks
	map.orbiting.clear()
	for probe: Dictionary in status.get("orbiting", []):
		map.orbiting[String(probe.get("seasonId", ""))] = true
	map.raids = status.get("raids", []) if status.get("raids") is Array else []
	map.set_models(models)
	_raids = []
	for raid: Dictionary in map.raids:
		_raids.append({"id": "duke-raid:%s:%s:%s" % [raid.get("fromSeasonId"), raid.get("seasonId"), raid.get("launchedAt")], "ownerAuthUid": "", "originSeasonId": raid.get("fromSeasonId"), "targetSeasonId": raid.get("seasonId"), "composition": {"RAIDER": 1}, "departsAt": raid.get("launchedAt"), "sentAt": raid.get("launchedAt"), "arrivesAt": raid.get("arrivesAt")})
	scene.set_fleet_orders(_legacy + _raids)


## systemMarkersFromStatus: {seasonId: {smoking, building, watched, bodies}}.
static func markers_from(status: Dictionary) -> Dictionary:
	var out := {}
	var slot := func(id: Variant) -> Dictionary:
		if not out.has(String(id)):
			out[String(id)] = {"smoking": false, "building": false, "watched": false, "bodies": []}
		return out[String(id)]
	for hit: Dictionary in (status.get("recentHits") if status.get("recentHits") is Array else []):
		slot.call(hit.get("seasonId"))["smoking"] = true
	for orbit: Dictionary in status.get("orbiting", []):
		slot.call(orbit.get("seasonId"))["watched"] = true
	for system: Dictionary in status.get("systems", []):
		var mark: Dictionary = slot.call(system.get("seasonId"))
		var building: Variant = system.get("slot")
		mark["building"] = building != null
		for body: Dictionary in system.get("bodies", []):
			mark["bodies"].append({"base": bool(body.get("base", false)), "developed": body.get("development") != null, "building": building is Dictionary and building.get("bodyIndex") == body.get("index")})
	return out


func _process(delta: float) -> void:
	if not is_visible_in_tree():
		return
	_since += delta
	if _since >= 20.0:
		refresh_fleets()
	if map.visible:
		place()
