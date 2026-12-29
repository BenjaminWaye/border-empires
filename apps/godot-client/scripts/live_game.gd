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
const SLOTS := ["town", "dock", "afc", "econ", "tower", "siege", "fort"]

var host: Node
var session: LiveSession
var world: WorldData
var territory: Territory
var sites := Sites.new()
var actions := TileActions.new()
var orders := Orders.new()
var screens: Node
var meadow: Meadow
var _scenery_queue := PackedInt32Array()
var _scenery_head := 0
var _autoplay_clock := 0.0
var _preview_for := -1
var _preview_text := ""
var _preview_body := {}


func setup(main: Node) -> void:
	host = main
	session = main.live
	world = main.world
	territory = main.territory
	add_child(sites)
	sites.setup(world, main.props.library)
	add_child(InsurgentPatrols.new(self))  # soldiers patrolling each Insurgent camp
	actions.setup(session, world, territory)
	session.revealed.connect(_on_revealed)
	session.tiles_changed.connect(_on_tiles_changed)
	session.player_changed.connect(_refresh_figures)
	session.rejected.connect(func(text: String) -> void:
		if host._args.has("snap"):  # scripted test runs log what the server refused
			print("server refused: ", text)
		# Logged in as an AI-run empire (tests), its own planner's refusals arrive too.
		if not session.self_id.begins_with("ai-") and not orders.gate.requeued_last():
			host.hud.toast(orders.gate.explain(text), "Action failed", "warn"))
	session.notice.connect(func(text: String, kind: String, _tile: int) -> void:
		if host._args.has("snap"):  # scripted test runs log the chronicle
			print("chronicle [%s]: %s" % [kind, text])
		# An ATTACK_ALERT line is feedOnly on the web (client-network.ts): the banner says it.
		if (kind == "combat" and not text.begins_with("Under attack: ")) or kind == "alliance" or kind == "tech":
			host.hud.toast(text))
	session.attack_preview.connect(_on_attack_preview)
	host.hud.set_storm(host.fog.texture)
	host.hud.action_pressed.connect(_on_action)
	host.hud.destination_pressed.connect(open_screen)
	host.hud.briefing_ready.connect(func() -> void:
		if screens == null or not bool(screens.call("is_open")):  # never over a screen the player opened
			open_screen("Chronicle"))
	host.hud._tile.owner_pressed.connect(func(id: String) -> void:  # a rival's name (Insurgents too): their profile
		HudScreenPlayer.show(screens as HudScreens, id))
	if ClassDB.class_exists("HudScreens") or ResourceLoader.exists("res://scripts/hud_screens.gd"):
		screens = (load("res://scripts/hud_screens.gd") as GDScript).new()
		host.hud.add_child(screens)
		screens.call("setup", session, self)
		SocialState.of(session).attach_ui(screens)  # threads, trades, envoy, cosmetics, guide
	GalaxySpaceView.attach(session, self, host.hud)  # sector number line; galaxy launchers for accounts the server says hold one
	HudLens.attach(self)  # map lens button, lens menu, phone map overview, world map
	BuildCatalogPlan.of(session)  # dev queue's planned tier: drains to the server as its 20 free up
	ReachBorder.attach(self)  # every empire's reach border (Aether Survey Line)
	MapLabels.attach(self)  # town plates, opening-move arrows, names on the ground
	FullscreenCards.attach(self)  # Town Captured, Waystation Activated, survey and unlock cards; waystation Activate toasts
	add_child(orders)  # muster orders, queues, in-flight markers, targeting, battles
	orders.setup(self)
	AfcJoinDrop.attach(self)  # a freshly landed AFC of ours drops from orbit
	FxCasts.attach(self)  # cast effects, survey pings, module deliveries, strike camera shake
	FxwLayer.attach(self)  # map layer M13-M21: bombard, siege fire, scorch, unsettle, town growth, floating text, battle flash
	DockRouteOverlay.attach(self)  # a selected dock's dashed sea routes
	HudDone.attach(self)  # the manpower orb's action button and "I'm done"
	ChargeBubble.attach(self)  # sealed-charges bubble, docked orb, crest pointer (charge_*.gd)
	AmbientLayers.attach(self)  # smoke, border dust, expand crews, tints, range rings, badges (ambient_*.gd)
	WldLayers.attach(self)  # map layer M65-M79: waystations, harbours, support plots, fog wash...
	BldSites.attach(self)  # map layer M57-M64: AFC modules, forts, siege, Aether Tower, Umbrite rig
	_refresh_figures()


func open_screen(screen: String) -> void:
	if screen == "Settings" and FlowGame.current != null:
		FlowGame.current.open_settings()  # the web's own Settings dialog
		return
	if screens != null:
		screens.call("open", screen)


## Moves the camera to a tile; screens call this from their lists.
func fly_to(index: int) -> void:
	host.rig.fly_to(Vector3(index % world.width + 0.5, 0, index / world.width + 0.5), 30.0)


func _on_revealed(indices: PackedInt32Array) -> void:
	host.fog.reveal(indices)
	if RockChunks.current != null:
		RockChunks.current.reveal(indices)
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
	if meadow == null:
		meadow = Meadow.new()
		add_child(meadow)
		meadow.setup(world)
	meadow.add_tiles(slice)


func _on_tiles_changed(indices: PackedInt32Array) -> void:
	for index in indices:
		if index >= 0:
			_draw_site(index)
	sites.flush()
	# A hidden bar (hideTileActionMenu, e.g. after Launch Attack) stays hidden on later updates.
	if host.selected >= 0 and host.selected in indices and bool(host.hud._tile.get_meta("wanted", false)):
		select(host.selected)


func _model_for(type: String) -> String:
	return "structure-" + type.to_lower().replace("_", "-")


## Draws what stands on a tile: town, dock, AFC and any structures.
## Several things on one tile share it, each a little smaller.
func _draw_site(index: int) -> void:
	var state := session.tile(index)
	var x := index % world.width
	var y := index / world.width
	if state.has("combat"):
		# The server marks a tile once when a fight resolves on it.
		orders.battle.resolved(index, state["combat"])
		state.erase("combat")
	var wanted := {}
	var town: Dictionary = state.get("town", {})
	var tier := String(town.get("populationTier", state.get("townPopulationTier", "")))
	if TOWN_MODELS.has(tier) and not FxwTownGrowth.hides(index):  # the growth (M17) owns the town while it plays
		wanted["town"] = [TOWN_MODELS[tier], floorf(WorldData.hash01(x, y, 53) * 4.0) * PI * 0.5, 1.0]
	if state.has("dockId"):
		var facing := WldHarbour.facing(world, x, y)  # harbourFacingAt: first sea side S, E, N, W (wraps)
		wanted["dock"] = ["dock", atan2(facing.x, facing.y), 1.0]
	if state.has("afc") and not AfcJoinDrop.hides(index):  # the join drop owns the AFC while it plays
		wanted["afc"] = ["afc", 0.0, 1.0]
	for pair: Array in [["economicStructure", "econ", ""], ["observatory", "tower", "OBSERVATORY"], ["siegeBattery", "siege", "SIEGE_BATTERY"], ["fort", "fort", "FORT"]]:
		var overlay: Variant = state.get(pair[0])
		if overlay is Dictionary:
			var type := String(overlay.get("type", overlay.get("variant", pair[2])))
			# A building still going up stands at two thirds height.
			wanted[pair[1]] = [_model_for(type), 0.0, 0.66 if String(overlay.get("status", "")) == "under_construction" else 1.0]
	BldSites.adjust(index, state, wanted)  # M57-M64: fort walls, dimmed tower, battery facing, AFC modules, Umbrite rig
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
		if entry.size() > 3:
			offset += entry[3]  # M61: a siege battery's recoil kick
		sites.put(slot, index, entry[0], entry[1], scale, offset)
		place += 1
	# planetary-defense-camp-overlay.ts: an Insurgent camp (its SETTLED tile) is the pillbox
	# outpost on open land; in a captured town or dock only the war banner, at the front edge.
	var camp := String(state.get("ownerId", "")).begins_with("barbarian") and String(state.get("ownershipState", "")) == "SETTLED"
	var banner := camp and (wanted.has("town") or wanted.has("dock") or state.has("townType"))
	sites.put("camp", index, "" if not camp else ("planetary-defense-banner" if banner else "planetary-defense-camp"), 0.0, 0.55 if banner else 1.0, Vector2(0.3, 0.45) if banner and not wanted.has("dock") else Vector2.ZERO)
	crowd += 1 if camp and not banner else 0
	if crowd > 0 and host.trees != null:
		host.trees.open_site(index)


var _screen_clock := 0.0
var _researched := false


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
		if not " --cam=" in " " + " ".join(OS.get_cmdline_args() + OS.get_cmdline_user_args()):  # without --cam, look at the tile
			host.rig.jump_to(Vector3(int(at[0]) + 0.5, 0.0, int(at[1]) + 0.5), host.rig.distance, host.rig.yaw)
		host._select_tile(Vector2i(int(at[0]), int(at[1])))
	session.watch(host.rig.focus)
	_grow_scenery()
	if host._args.has("cam") and _screen_clock > 2.0:
		# --cam=x,z,distance: test flag, puts the camera somewhere.
		var at := String(host._args["cam"]).split_floats(",")
		host._args.erase("cam")
		host.rig.jump_to(Vector3(at[0], 0.0, at[1]), at[2], host.rig.yaw)
	if host._args.has("autoplay"):
		_autoplay(delta)


func _refresh_figures() -> void:
	var player := session.player
	var food: Variant = player.get("strategicResources", {}).get("FOOD", 0)
	host.hud.set_resources(float(player.get("gold", 0)), float(player.get("incomePerMinute", 0)) * 1440.0, float(food), float(player.get("manpower", 0)), float(player.get("manpowerCap", 0)))
	host.hud.set_slots(int(player.get("activeDevelopmentProcessCount", 0)), int(player.get("developmentProcessLimit", 3)))
	if player.has("integrityPct"):
		host.hud.set_integrity(float(player["integrityPct"]))


## Crest and rivals; main.gd calls this a few times a second.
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


## The player picked this tile, on the map or by a link to it: a new selection,
## where select() also repaints the panel.
func tap(index: int) -> void:
	orders.more.flag_menu.tapped()
	select(index)


## A side panel's row picked this tile. The panel's buttons act on
## host.selected, so it moves too: Disband must hit the flag on show.
func focus(index: int) -> void:
	host.selected = index
	host.terrain.set_selected_tile(index % world.width, index / world.width)
	tap(index)


func select(index: int) -> void:
	orders.more.flag_menu.showing(index, bool(host.hud._tile.get_meta("wanted", false)))
	var state := session.tile(index)
	var info := world.describe(index)
	var title: String = info["terrain"]
	var lines := PackedStringArray(["(%d,%d)" % [info["x"], info["y"]]])
	host.hud._tile.set_status(actions.header(index)["status"])  # the header chip (TileHeaderStatus)
	if not session.explored.has(index):
		host.hud.show_tile_live("Unexplored", lines[0] + " · This tile has not been explored yet.", "", Color.TRANSPARENT, actions.list(index))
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
	title = TileTitle.place_or_label(session, world, state, index)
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
		if action["id"] == "attack" and not bool(action["disabled"]) and not action.has("pact"):
			if _preview_for != index:
				_preview_for = index
				_preview_text = ""
				_preview_body = {}
				var from := actions._own_neighbor(index)
				session.send("ATTACK_PREVIEW", {"fromX": from % world.width, "fromY": from / world.width, "toX": index % world.width, "toY": index / world.width, "requestId": str(index)})
			# The web's note is the cost (attackPreviewManpowerCostForTarget); the odds are the tooltip.
			action["detail"] = TileActionAttack.estimate(state, _preview_body, session.now_ms())
			action["description"] = _preview_text if _preview_text != "" else "Calculating win chance..."
	host.hud._tile.set_extras(_extras(index, state, owner, territory.empire_name(empire), offered))
	host.hud.show_tile_live(title, " · ".join(lines), TileTitle.owner_label(world, state, index, session.self_id, territory.empire_name(empire)), territory.colors[empire], offered)


## The tile panel's stance tag, linked owner name and fact strip (TileFacts).
func _extras(index: int, state: Dictionary, owner: String, owner_name: String, offered: Array) -> Dictionary:
	var sea := world.terrain[index] == WorldData.TERRAIN_SEA or world.terrain[index] == WorldData.TERRAIN_COASTAL_SEA
	var kind := "" if sea else TileFacts.stance(owner, session.self_id, session.social)
	# The odds only beside a Launch Attack (TileMenuView.combatBreakdown), not a march.
	var preview := _preview_body if _preview_for == index and offered.any(func(row: Dictionary) -> bool: return row["id"] == "attack") else {}
	var risk := {}
	if not preview.is_empty() and orders.launch._risk_line(index, float(preview.get("winChance", -1.0))) != "":
		var from := orders.launch.origin_for(index)
		if from >= 0:
			risk = {"x": from % world.width, "y": from / world.width}
	return {"tag": kind, "tag_words": TileFacts.stance_label(kind, owner, session.social, session.now_ms()), "owner_id": owner,
		"owner_name": owner_name if owner != "" and owner != session.self_id else "", "facts": TileFacts.facts_for(state, session.self_id, orders.state, index, preview, risk, self),
		"help": TileTitle.ownership_help(TileTitle.help_kind(world, state, index, session.self_id))}  # the subtitle's dotted help


func _on_attack_preview(body: Dictionary) -> void:
	if str(_preview_for) != String(body.get("requestId", "")):
		return
	_preview_body = body
	_preview_text = "%d%% win chance" % int(round(float(body.get("winChance", 0)) * 100.0)) if bool(body.get("valid", true)) and body.has("winChance") else ("Attack " + String(body.get("reason", "")) if String(body.get("reason", "")) != "" else "")
	if host.selected == _preview_for and bool(host.hud._tile.get_meta("wanted", false)):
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
