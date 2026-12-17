class_name LiveGame
extends Node
## Live play on top of the map scene: clears the storm and brings in scenery
## as the server reveals tiles, draws towns and buildings from server state,
## and runs the tile panel. `host` is main.gd.

const SCENERY_PER_FRAME := 500
const SCENERY_MIN_BATCH := 48
const SCENERY_MAX_WAIT_MS := 20000
var _scenery_since := 0
const TOWN_MODELS := {"SETTLEMENT": "town-settlement", "TOWN": "town-town", "CITY": "town-city", "GREAT_CITY": "town-great_city", "METROPOLIS": "town-metropolis"}
const SLOTS := ["town", "dock", "afc", "wonder", "econ", "tower", "siege", "fort"]

var host: Node
var session: LiveSession
var world: WorldData
var territory: Territory
var sites := Sites.new()
var actions := TileActions.new()
var screens: Node
var _scenery_queue := PackedInt32Array()
var _scenery_head := 0
var _labels := {}
var _autoplay_clock := 0.0
var _preview_for := -1
var _preview_text := ""


func setup(main: Node) -> void:
	host = main
	session = main.live
	world = main.world
	territory = main.territory
	add_child(sites)
	sites.setup(world, main.props.library)
	actions.setup(session, world, territory)
	session.revealed.connect(_on_revealed)
	session.tiles_changed.connect(_on_tiles_changed)
	session.player_changed.connect(_refresh_figures)
	session.rejected.connect(func(text: String) -> void:
		print("server refused: ", text)
		# Logged in as an AI-run empire (tests), its own planner's refusals arrive too.
		if not session.self_id.begins_with("ai-"):
			host.hud.toast(text))
	session.notice.connect(func(text: String, kind: String, _tile: int) -> void:
		print("chronicle [%s]: %s" % [kind, text])
		if kind == "combat" or kind == "alliance" or kind == "tech":
			host.hud.toast(text))
	session.attack_preview.connect(_on_attack_preview)
	host.hud.set_storm(host.fog.texture)
	host.hud.action_pressed.connect(_on_action)
	host.hud.destination_pressed.connect(open_screen)
	if ClassDB.class_exists("HudScreens") or ResourceLoader.exists("res://scripts/hud_screens.gd"):
		screens = (load("res://scripts/hud_screens.gd") as GDScript).new()
		host.hud.add_child(screens)
		screens.call("setup", session, self)
	_refresh_figures()


func open_screen(screen: String) -> void:
	if screens != null:
		screens.call("open", screen)


## Moves the camera to a tile; screens call this from their lists.
func fly_to(index: int) -> void:
	host.rig.fly_to(Vector3(index % world.width + 0.5, 0, index / world.width + 0.5), 30.0)


func _on_revealed(indices: PackedInt32Array) -> void:
	host.fog.reveal(indices)
	if _scenery_queue.is_empty():
		_scenery_since = Time.get_ticks_msec()
	_scenery_queue.append_array(indices)


## Brings in trees, stones and deposits a slice at a time so a large reveal
## does not stall a frame.
func _grow_scenery() -> void:
	if _scenery_head >= _scenery_queue.size():
		if not _scenery_queue.is_empty():
			_scenery_queue = PackedInt32Array()
			_scenery_head = 0
		return
	# A handful of tiles (one claim's worth) waits for more, so a long session
	# does not pile up thousands of tiny batches.
	if _scenery_head == 0 and _scenery_queue.size() < SCENERY_MIN_BATCH and Time.get_ticks_msec() - _scenery_since < SCENERY_MAX_WAIT_MS:
		return
	var slice := _scenery_queue.slice(_scenery_head, _scenery_head + SCENERY_PER_FRAME)
	_scenery_head += slice.size()
	host.props.add_tiles(slice)
	if host.trees != null:
		host.trees.add_tiles(slice)
	if host.rocks != null:
		host.rocks.add_tiles(slice)


func _on_tiles_changed(indices: PackedInt32Array) -> void:
	for index in indices:
		if index >= 0:
			_draw_site(index)
	sites.flush()
	if host.selected >= 0 and host.selected in indices:
		select(host.selected)


func _model_for(type: String) -> String:
	return "structure-" + type.to_lower().replace("_", "-")


## Draws what stands on a tile: town, dock, AFC, wonder and any structures.
## Several things on one tile share it, each a little smaller.
func _draw_site(index: int) -> void:
	var state := session.tile(index)
	var x := index % world.width
	var y := index / world.width
	if state.has("combat"):
		# The server marks a tile once when a fight resolves on it.
		_flash(index, bool(state["combat"].get("attackerWon", false)))
		state.erase("combat")
	var wanted := {}
	var town: Dictionary = state.get("town", {})
	var tier := String(town.get("populationTier", state.get("townPopulationTier", "")))
	if TOWN_MODELS.has(tier):
		wanted["town"] = [TOWN_MODELS[tier], floorf(WorldData.hash01(x, y, 53) * 4.0) * PI * 0.5, 1.0]
	if state.has("dockId"):
		var yaw := 0.0
		for offset: Vector2i in [Vector2i(0, 1), Vector2i(1, 0), Vector2i(0, -1), Vector2i(-1, 0)]:
			if world.in_bounds(x + offset.x, y + offset.y) and world.terrain[world.index_of(x + offset.x, y + offset.y)] != WorldData.TERRAIN_LAND:
				yaw = atan2(offset.x, offset.y)
				break
		wanted["dock"] = ["dock", yaw, 1.0]
	if state.has("afc"):
		wanted["afc"] = ["afc", 0.0, 1.0]
	var wonder: Variant = state.get("naturalWonder")
	if wonder is Dictionary:
		wanted["wonder"] = ["wonder-" + String(wonder.get("type", "")).to_lower().replace("_", "-"), 0.0, 1.0]
	for pair: Array in [["economicStructure", "econ", ""], ["observatory", "tower", "OBSERVATORY"], ["siegeBattery", "siege", "SIEGE_BATTERY"], ["fort", "fort", "FORT"]]:
		var overlay: Variant = state.get(pair[0])
		if overlay is Dictionary:
			var type := String(overlay.get("type", overlay.get("variant", pair[2])))
			# A building still going up stands at two thirds height.
			wanted[pair[1]] = [_model_for(type), 0.0, 0.66 if String(overlay.get("status", "")) == "under_construction" else 1.0]
	var crowd := wanted.size()
	var place := 0
	for slot: String in SLOTS:
		if not wanted.has(slot):
			sites.put(slot, index, "")
			continue
		var entry: Array = wanted[slot]
		var offset := Vector2.ZERO
		var scale: float = entry[2]
		if crowd > 1:
			var angle := TAU * place / crowd + 0.6
			offset = Vector2(cos(angle), sin(angle)) * 0.24
			scale *= 0.58
		sites.put(slot, index, entry[0], entry[1], scale, offset)
		place += 1
	if crowd > 0 and host.trees != null:
		host.trees.open_site(index)


var _screen_clock := 0.0
var _researched := false


## A fight just resolved here: a burst that rises and fades.
func _flash(index: int, attacker_won: bool) -> void:
	var mark := Label3D.new()
	mark.text = "✦"
	mark.font_size = 96
	mark.modulate = Color(1.0, 0.82, 0.35) if attacker_won else Color(0.95, 0.35, 0.25)
	mark.outline_modulate = Color(0.05, 0.03, 0.02, 0.9)
	mark.outline_size = 14
	mark.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	mark.no_depth_test = true
	mark.pixel_size = 0.012
	var x := index % world.width + 0.5
	var z := index / world.width + 0.5
	mark.position = Vector3(x, maxf(world.height_at(x, z), 0.0) + 0.6, z)
	add_child(mark)
	var tween := create_tween()
	tween.set_parallel(true)
	tween.tween_property(mark, "position:y", mark.position.y + 0.9, 1.4)
	tween.tween_property(mark, "modulate:a", 0.0, 1.4)
	tween.chain().tween_callback(mark.queue_free)


func tick(delta: float) -> void:
	# --screen=<name>: opens a HUD screen a few seconds in, for test shots.
	if _screen_clock >= 0.0:
		_screen_clock += delta
		if host._args.has("screen") and _screen_clock > 4.0:
			_screen_clock = -1.0
			open_screen(String(host._args["screen"]))
	# --select=x,y: opens the tile panel on a tile, for test shots.
	if host._args.has("select") and _screen_clock > 3.0:
		var at := String(host._args["select"]).split(",")
		host._args.erase("select")
		host._select_tile(Vector2i(int(at[0]), int(at[1])))
	session.watch(host.rig.focus)
	_grow_scenery()
	if host._args.has("autoplay"):
		_autoplay(delta)


## Name plates over each known capital, added as capitals come into view.
func _refresh_labels() -> void:
	for empire in range(1, territory.empire_count() + 1):
		var capital := territory.capitals[empire]
		if capital < 0 or _labels.get(empire, -1) == capital:
			continue
		_labels[empire] = capital
		var label := Label3D.new()
		label.text = territory.empire_name(empire)
		label.font = load("res://fonts/cinzel-latin-700-normal.woff2")
		label.font_size = 40
		label.outline_size = 12
		label.modulate = territory.colors[empire].lightened(0.45)
		label.outline_modulate = Color(0.03, 0.04, 0.07, 0.9)
		label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		label.fixed_size = true
		label.pixel_size = 0.00042
		label.no_depth_test = true
		label.position = Vector3(capital % world.width + 0.5, 2.6, capital / world.width + 0.5)
		add_child(label)


func _refresh_figures() -> void:
	var player := session.player
	var food: Variant = player.get("strategicResources", {}).get("FOOD", 0)
	host.hud.set_resources(float(player.get("gold", 0)), float(player.get("incomePerMinute", 0)) * 1440.0, float(food), float(player.get("manpower", 0)), float(player.get("manpowerCap", 0)))
	host.hud.set_slots(int(player.get("activeDevelopmentProcessCount", 0)), int(player.get("developmentProcessLimit", 3)))
	if player.has("integrityPct"):
		host.hud.set_integrity(float(player["integrityPct"]))


## Crest, rivals and name plates; main.gd calls this a few times a second.
func refresh_hud() -> void:
	var me := session.self_empire()
	var towns := session.own_towns.size()
	host.hud.set_empire(territory.empire_name(me), territory.colors[me], territory.tile_counts[me], towns, 1, territory.empire_count())
	var rivals: Array = []
	for row: Variant in session.leaderboard.get("overall", []):
		if row is Dictionary and String(row.get("id", "")) != session.self_id:
			var empire := territory.empire_for(String(row.get("id", "")))
			rivals.append([String(row.get("name", "")), territory.colors[empire], int(row.get("tiles", 0))])
	host.hud.set_rivals(rivals.slice(0, 4))
	_refresh_labels()


func select(index: int) -> void:
	var state := session.tile(index)
	var info := world.describe(index)
	var title: String = info["terrain"]
	var lines := PackedStringArray(["(%d,%d)" % [info["x"], info["y"]]])
	if not session.explored.has(index):
		host.hud.show_tile_live("Unexplored", lines[0], "", Color.TRANSPARENT, [])
		return
	if info["biome"] != "":
		lines.append(info["biome"])
	if state.has("resource"):
		lines.append("%s" % String(state["resource"]).capitalize())
	var town: Dictionary = state.get("town", {})
	if state.has("townName"):
		title = String(state["townName"])
		if town.has("population"):
			lines.append("%s people" % String.num_int64(int(town["population"])))
		if town.has("goldPerMinute"):
			lines.append("+%d coin/day" % int(round(float(town["goldPerMinute"]) * 1440.0)))
	elif state.has("afc"):
		title = "AFC"
	elif state.has("dockId"):
		title = "Dock"
	var standing := actions.structure_on(state)
	if not standing.is_empty():
		var status := String(standing[2].get("status", ""))
		var text := actions.structure_name(standing[1])
		if status == "under_construction" and standing[2].has("completesAt"):
			text += " (%s left)" % _span(float(standing[2]["completesAt"]) - session.now_ms())
		elif status != "active":
			text += " (%s)" % status.replace("_", " ")
		lines.append(text)
	if String(state.get("ownershipState", "")) == "SETTLED":
		lines.append("Garrisoned")
	for id: String in session.actions:
		if int(session.actions[id]["target"]) == index:
			lines.append("%s lands in %s" % ["Claim" if session.actions[id]["type"] == "EXPAND" else "Attack", _span(float(session.actions[id]["resolvesAt"]) - session.now_ms())])
	var owner := String(state.get("ownerId", ""))
	var empire := territory.empire_for(owner) if owner != "" else 0
	var offered := actions.list(index)
	for action: Dictionary in offered:
		if action["id"] == "attack" and not bool(action["disabled"]):
			if _preview_for != index:
				_preview_for = index
				_preview_text = ""
				var from := actions._own_neighbor(index)
				session.send("ATTACK_PREVIEW", {"fromX": from % world.width, "fromY": from / world.width, "toX": index % world.width, "toY": index / world.width, "requestId": str(index)})
			action["detail"] = _preview_text
	host.hud.show_tile_live(title, " · ".join(lines), "Yours" if owner == session.self_id else ("Unclaimed" if owner == "" else territory.empire_name(empire)), territory.colors[empire], offered)


func _on_attack_preview(body: Dictionary) -> void:
	if str(_preview_for) != String(body.get("requestId", "")):
		return
	_preview_text = "%d%% to win" % int(round(float(body.get("winChance", 0)) * 100.0)) if bool(body.get("valid", true)) and body.has("winChance") else String(body.get("reason", ""))
	if host.selected == _preview_for:
		select(_preview_for)


func _span(ms: float) -> String:
	var seconds := maxi(int(ms / 1000.0), 0)
	if seconds >= 3600:
		return "%dh %02dm" % [seconds / 3600, seconds % 3600 / 60]
	return "%dm %02ds" % [seconds / 60, seconds % 60]


func _on_action(id: String) -> void:
	if host.selected < 0:
		return
	if id == "diplomacy":
		open_screen("Diplomacy")
		return
	actions.run(host.selected, id)


## --autoplay: plays a simple opening without a hand on the mouse, to test
## the round trip: garrison the frontier, build what is on offer, expand.
func _autoplay(delta: float) -> void:
	_autoplay_clock += delta
	if _autoplay_clock < 2.0 or session.home < 0:
		return
	_autoplay_clock = 0.0
	if session.current_research == null and int(session.player.get("availableTechPicks", 0)) > 0 and not session.tech_choices.is_empty() and not _researched:
		_researched = true
		print("autoplay: research ", session.tech_choices[0])
		session.command("CHOOSE_TECH", {"techId": session.tech_choices[0]})
		return
	var me := session.self_empire()
	var home := Vector2i(session.home % world.width, session.home / world.width)
	for radius in range(0, 14):
		for dy in range(-radius, radius + 1):
			for dx in range(-radius, radius + 1):
				var at := home + Vector2i(dx, dy)
				if maxi(absi(dx), absi(dy)) != radius or not world.in_bounds(at.x, at.y):
					continue
				var index := world.index_of(at.x, at.y)
				var offered := actions.list(index)
				var pick := ""
				for action: Dictionary in offered:
					if bool(action["disabled"]):
						continue
					if action["id"] == "build_afc" and territory.owners[index] == me:
						pick = "build_afc"
						break
					if action["id"] == "expand" and territory.owners[index] == 0 and not _in_flight(index):
						pick = "expand"
					elif territory.owners[index] == me and action["id"] == "settle" and WorldData.hash01(at.x, at.y, int(Time.get_ticks_msec() / 20000)) < 0.3:
						pick = "settle"
					elif territory.owners[index] == me and String(action["id"]).begins_with("build:") and WorldData.hash01(at.x, at.y, int(Time.get_ticks_msec() / 30000) + 7) < 0.15:
						pick = action["id"]
				if pick != "":
					print("autoplay: %s at %s · tiles held %d" % [pick, at, territory.tile_counts[me]])
					actions.run(index, pick)
					return


func _in_flight(index: int) -> bool:
	for id: String in session.actions:
		if int(session.actions[id]["target"]) == index:
			return true
	return false
