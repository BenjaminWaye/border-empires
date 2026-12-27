class_name LiveSession
extends Node
## A player's session on a real game server: logs in, keeps everything the
## server tells this player (tiles, figures, standings, tech, diplomacy), and
## sends the player's commands. The server decides every outcome; nothing here
## is applied before the server says so.

signal joined
signal lost(reason: String)
signal login_phase(text: String)
signal player_changed
## A command was refused, or the server reported a problem.
signal rejected(text: String)
## Tiles whose state changed (ownership, buildings, towns).
signal tiles_changed(indices: PackedInt32Array)
## Tiles seen for the first time; the storm clears over them.
signal revealed(indices: PackedInt32Array)
signal standings_changed
signal tech_changed
signal social_changed
## A line for the chronicle: kind is "combat", "info", "alliance", "tech"...
signal notice(text: String, kind: String, tile: int)
## Any server message, for screens that follow something specific.
signal raw(type: String, body: Dictionary)
signal attack_preview(body: Dictionary)
## A message went out on an open socket (type and its own fields); cast effects start from it.
signal sent(type: String, fields: Dictionary)

const CHUNK_SIZE := 64
const RESOURCE_CODES := {"UMBRITE": 1, "FARM": 2, "GEMS": 3, "TITANIUM": 4, "FISH": 5, "LUXURY_BIOTA": 6, "PRECURSOR_SALVAGE": 7}
## Messages the hosted servers expect on the second ("bulk") socket.
const BULK_TYPES := ["SUBSCRIBE_CHUNKS", "REQUEST_TILE_DETAIL", "REQUEST_REVEAL_MAP", "SET_FOG_DISABLED"]
## One-off messages worth a chronicle line: type -> [kind, text].
const NOTICES := {
	"TOWN_LOST": ["combat", "A town was lost"], "AFC_LOST": ["combat", "The AFC was lost"],
	"MANPOWER_FULL_ALERT": ["info", "Manpower is full"],
	"ACHIEVEMENT_EARNED": ["info", "Achievement earned"], "MONUMENT_CLAIMED": ["info", "A Great Project was claimed"],
	"NATURAL_WONDER_CLAIMED": ["info", "A wonder was claimed"], "MARCH_COMPLETE": ["combat", "March complete"],
	"AREA_CLEARED": ["combat", "Area cleared"], "MUSTER_CAPTURED": ["combat", "A muster flag was captured"],
	"MUSTER_LOST": ["combat", "A muster flag was lost"], "ALLIANCE_FORMED": ["alliance", "Alliance formed"],
	"ALLIANCE_BROKEN": ["alliance", "Alliance broken"],
	"SEASON_WINNER_CROWNED": ["info", "The season has a winner"], "WAYSTATION_ACTIVATED": ["info", "Waystation activated"],
	"AETHER_PURGE_ALERT": ["combat", "Aether Purge incoming"],
	"SERVER_DEPLOYING": ["info", "The server is restarting"],
}

var client := LiveClient.new()
var bulk: LiveClient
var init := {}
var self_id := ""
## The player's figures, merged from the login message and every update.
var player := {}
var world: WorldData
var territory: Territory
## Tile index of our capital: where the camera starts.
var home := -1
## Tile index -> the server's latest word on that tile, overlays parsed
## (town, fort, observatory, siegeBattery, economicStructure, afc, muster...).
var tiles := {}
## Tile index -> true for every tile this player has ever seen.
var explored := {}
var leaderboard := {}
var season_victory: Array = []
var season_winner: Variant = null
var tech_catalog: Array = []
var tech_choices: Array = []
var domain_catalog: Array = []
var domain_choices: Array = []
var current_research: Variant = null
## allies, allianceRequests, outgoingAllianceRequests, truceRequests,
## outgoingTruceRequests, activeTruces, as the server last sent them.
var social := {}
## Newest first: {text, kind, at (server ms), tile}.
var chronicle: Array = []
## In-flight claims and attacks: commandId -> {target: int, resolvesAt: ms}.
var actions := {}
## The newest WELCOME_BACK the server sent (the Chronicle's "Since you last looked").
var welcome_back := {}
## Houses that saw our land first (HOUSES_SAW_YOU comes right after INIT, before SocialEnvoy exists).
var houses_saw_us: Array = []
var reach := {}
## Kept as tiles change by LiveTileBooks, so nothing scans every tile: our
## AFC, town, working-structure (index -> type), any-structure (index -> type),
## muster-flag and Relay Beacon tiles; every known FOOD-resource, AFC, town and
## waystation tile.
var own_afcs := {}
var own_towns := {}
var own_structures := {}
var own_musters := {}
var own_beacons := {}
var food_tiles := {}
var afc_tiles := {}
var own_works := {}
var town_tiles := {}
var waystation_tiles := {}
var observatory_tiles := {}
var prospect_tiles := {}
## AFC upgrade state and scout charges (the AFC screen reads them).
var afc := HudScreenAfcState.new()
var _joined := false
var _clock_offset := 0.0
var _seq := 1
var _subscribed := Vector3i(-1, -1, -1)
var _pending: Array = []
var _seen_log := {}


## `hosted` opens the two sockets (control and bulk) and asks for a cut-up
## login message, as the staging and production servers expect.
func start(url: String, token: String, hosted := false) -> void:
	set_meta("url", url)  # GalaxyApi reads these
	set_meta("token", token)
	add_child(client)
	client.message.connect(_on_message)
	client.closed.connect(func(reason: String) -> void: lost.emit(reason))
	var joiner := "&" if url.contains("?") else "?"
	var error := client.connect_to(url + (joiner + "channel=control" if hosted else ""), token, hosted)
	if error != OK:
		lost.emit("could not open %s" % url)
		return
	if hosted:
		bulk = LiveClient.new()
		add_child(bulk)
		bulk.message.connect(_on_message)
		bulk.connect_to(url + joiner + "channel=bulk", token, true)


## The world's seed, map style and worldgen version, from the login message.
func season() -> Dictionary:
	return init.get("config", {}).get("season", {})


func self_empire() -> int:
	return int(territory.ids.get(self_id, 1)) if territory != null else 1


## Server time in milliseconds, for countdowns.
func now_ms() -> float:
	return Time.get_unix_time_from_system() * 1000.0 + _clock_offset


func tile(index: int) -> Dictionary:
	return tiles.get(index, {})


func has_tech(id: String) -> bool:
	return id in player.get("techIds", [])


func name_of(player_id: String) -> String:
	if territory != null and territory.ids.has(player_id):
		return territory.names[int(territory.ids[player_id])]
	return player_id


## Hands over the world once it is loaded; tiles received so far are applied.
func bind(world_data: WorldData, territory_state: Territory) -> void:
	world = world_data
	territory = territory_state
	var seen := ExploredRuns.decode(player.get("exploredTiles", {}), world.width, world.height)
	for index in seen:
		explored[index] = true
	if not seen.is_empty():
		revealed.emit(seen)
	var home_tile: Variant = player.get("homeTile")
	if home_tile is Dictionary:
		home = world.index_of(int(home_tile["x"]), int(home_tile["y"]))
	LiveFogMemory.take_login(self, init)
	for batch: Array in _pending:
		_apply(batch[0], batch[1])
	_pending.clear()
	if home < 0:
		for index: int in tiles:
			if tiles[index].get("ownerId", "") == self_id:
				home = index
				break


## Asks for the map round a point; the server sends what we may see there.
func watch(focus: Vector3, radius := 1) -> void:
	var want := Vector3i(int(floor(focus.x / CHUNK_SIZE)), int(floor(focus.z / CHUNK_SIZE)), radius)
	if want == _subscribed or not client.is_open():
		return
	_subscribed = want
	send("SUBSCRIBE_CHUNKS", {"cx": want.x, "cy": want.y, "radius": radius})


## Sends a message that needs no ordering (queries, settings, diplomacy).
func send(type: String, fields := {}) -> void:
	var body := fields.duplicate()
	body["type"] = type
	if bulk != null and bulk.is_open() and type in BULK_TYPES:
		bulk.send(body)
	else:
		client.send(body)
	if client.is_open():
		sent.emit(type, fields)


## Sends a game command with its sequence number and id; returns the id.
func command(type: String, fields := {}) -> String:
	var body := fields.duplicate()
	body["type"] = type
	body["clientSeq"] = _seq
	var id := "godot-%d-%d-%d" % [Time.get_unix_time_from_system(), Time.get_ticks_msec(), _seq]
	body["commandId"] = id
	_seq += 1
	client.send(body)
	if client.is_open():
		sent.emit(type, fields)
	return id


## Convenience for commands aimed at one tile.
func tile_command(type: String, index: int, extra := {}) -> String:
	var fields := extra.duplicate()
	fields["x"] = index % world.width
	fields["y"] = index / world.width
	return command(type, fields)


## Claims or attacks `to` from `from` (both tile indices).
func advance(type: String, from: int, to: int, extra := {}) -> String:
	var fields := extra.duplicate()
	fields.merge({"fromX": from % world.width, "fromY": from / world.width, "toX": to % world.width, "toY": to / world.width})
	return command(type, fields)


func _note(text: String, kind := "info", index := -1, quiet := false) -> void:
	chronicle.push_front({"text": text, "kind": kind, "at": now_ms(), "tile": index})
	if chronicle.size() > 200:
		chronicle.resize(200)
	if not quiet:
		notice.emit(text, kind, index)


func _spot(body: Dictionary, key := "target") -> int:
	var at: Variant = body.get(key)
	if world != null and at is Dictionary and at.has("x"):
		return world.index_of(int(at["x"]), int(at["y"]))
	return -1


func _take_player(body: Dictionary) -> void:
	for key: String in body:
		if key != "type":
			player[key] = body[key]
	for key: String in ["techChoices", "techCatalog", "domainChoices", "domainCatalog", "currentResearch", "leaderboard", "seasonVictory", "seasonWinner"]:
		if body.has(key):
			_take_shared(key, body[key])
	for entry: Variant in body.get("eventLog", []):
		if entry is Dictionary and not _seen_log.has(entry.get("id", "")):
			_seen_log[entry.get("id", "")] = true
			var index := world.index_of(int(entry["x"]), int(entry["y"])) if world != null and entry.has("x") and entry.has("y") else -1
			_note(String(entry.get("text", "")), String(entry.get("type", "info")).to_lower(), index)


func _take_shared(key: String, value: Variant) -> void:
	match key:
		"techChoices", "nextChoices":
			tech_choices = value if value is Array else []
		"techCatalog":
			tech_catalog = value if value is Array else tech_catalog
		"domainChoices":
			domain_choices = value if value is Array else []
		"domainCatalog":
			domain_catalog = value if value is Array else domain_catalog
		"currentResearch":
			current_research = value
		"leaderboard":
			leaderboard = value if value is Dictionary else leaderboard
		"seasonVictory":
			season_victory = value if value is Array else season_victory
			HudScreenChronicleAway.record(self)
		"seasonWinner":
			season_winner = value


func _on_message(type: String, body: Dictionary) -> void:
	afc.take(type, body)
	if type == "WELCOME_BACK" and float(body.get("at", now_ms())) > float(welcome_back.get("at", -1.0)):
		welcome_back = body.duplicate()
		welcome_back["at"] = float(body.get("at", now_ms()))
	if type == "HOUSES_SAW_YOU" and body.get("houseIds") is Array:
		houses_saw_us = body["houseIds"]
	raw.emit(type, body)
	match type:
		"LOGIN_PHASE":
			login_phase.emit(String(body.get("title", "")))
		"LOGIN_QUEUED", "LOGIN_QUEUE_PROGRESS":
			login_phase.emit("In the login queue: place %d" % int(body.get("position", 0)))
		"INIT":
			init = body
			player = body.get("player", {})
			self_id = String(player.get("id", ""))
			_clock_offset = float(body.get("serverNow", Time.get_unix_time_from_system() * 1000.0)) - Time.get_unix_time_from_system() * 1000.0
			_seq = maxi(1, int(body.get("recovery", {}).get("nextClientSeq", 1)))
			for key: String in ["techChoices", "techCatalog", "domainChoices", "domainCatalog", "leaderboard", "seasonVictory", "seasonWinner"]:
				if body.has(key):
					_take_shared(key, body[key])
			for key: String in ["allianceRequests", "outgoingAllianceRequests", "truceRequests", "outgoingTruceRequests", "activeTruces", "allianceFealty", "resourceTradeOffers"]:
				social[key] = body.get(key, [])
			social["allies"] = player.get("allies", [])
			_take_player({"eventLog": player.get("eventLog", [])})
			_joined = true
			joined.emit()
		"PLAYER_UPDATE":
			_take_player(body)
			player_changed.emit()
			if body.has("leaderboard") or body.has("seasonVictory"):
				standings_changed.emit()
			if body.has("techCatalog") or body.has("techChoices") or body.has("currentResearch"):
				tech_changed.emit()
		"TECH_UPDATE", "DOMAIN_UPDATE":
			for key: String in body:
				if key in ["techIds", "domainIds", "availableTechPicks", "mods", "gold", "strategicResources", "incomePerMinute", "developmentProcessLimit", "activeDevelopmentProcessCount"]:
					player[key] = body[key]
				else:
					_take_shared(key, body[key])
			if body.get("status", "") == "completed":
				_note("Research complete", "tech")
			tech_changed.emit()
			player_changed.emit()
		"GLOBAL_STATUS_UPDATE", "SEASON_VICTORY_UPDATE":
			for key: String in ["leaderboard", "seasonVictory", "seasonWinner"]:
				if body.has(key):
					_take_shared(key, body[key])
			standings_changed.emit()
		"TILE_DELTA":
			_take(body.get("updates", body.get("tiles", [])), false)
		"TILE_DELTA_BATCH", "REVEAL_MAP_CHUNK":
			_take(body.get("tiles", []), false)
		"TILE_SNAPSHOT_REPLACE":
			_replace_all(body.get("tiles", []))
		"CHUNK_FULL":
			_take(body.get("tilesMaskedByFog", []), false)
		"CHUNK_BATCH":
			for chunk: Dictionary in body.get("chunks", []):
				_take(chunk.get("tilesMaskedByFog", []), false)
		"REACH_UPDATE":
			reach.clear()
			for key: String in body.get("tileKeys", []):
				reach[key] = true
		"ACTION_ACCEPTED", "COMBAT_START":
			actions[String(body.get("commandId", ""))] = {"target": _spot(body), "resolvesAt": float(body.get("resolvesAt", 0)), "type": String(body.get("actionType", "ATTACK"))}
			tiles_changed.emit(PackedInt32Array([_spot(body)]))
		"FRONTIER_RESULT":
			actions.erase(String(body.get("commandId", "")))
		"COMBAT_RESULT":
			actions.erase(String(body.get("commandId", "")))
			# A flag strikes every few seconds: Chronicle only, unless it lost the ground it struck from (OrdersMarchResults sums up the march).
			var quiet := String(body.get("commandId", "")).begins_with("territory-auto:muster-") and not MarchTally.lost_origin(body)
			_note(OrdersBattle.result_line(self, body), "combat", _spot(body), quiet)
		"RAID_RESULT":
			_note("%s raided us" % name_of(String(body.get("attackerId", ""))), "combat", _spot(body))
		"COMBAT_CANCELLED":
			# The server names one command and a count; like the web client,
			# drop every attack in flight.
			for id: String in actions.keys():
				if actions[id]["type"] != "EXPAND":
					actions.erase(id)
		"ATTACK_PREVIEW_RESULT":
			attack_preview.emit(body)
		"ALLIANCE_UPDATE":
			social["allies"] = body.get("allies", [])
			social["allianceRequests"] = body.get("incomingAllianceRequests", [])
			social["outgoingAllianceRequests"] = body.get("outgoingAllianceRequests", [])
			social["allianceFealty"] = body.get("allianceFealty", {})
			social_changed.emit()
		"TRUCE_UPDATE":
			social["activeTruces"] = body.get("activeTruces", [])
			social["truceRequests"] = body.get("incomingTruceRequests", [])
			social["outgoingTruceRequests"] = body.get("outgoingTruceRequests", [])
			social_changed.emit()
		"REVEAL_EMPIRE_UPDATE":
			player["activeRevealTargets"] = body.get("activeTargets", [])
			player_changed.emit()
		"RESOURCE_TRADE_UPDATE":
			social["resourceTradeOffers"] = body.get("offers", body.get("resourceTradeOffers", []))
			social_changed.emit()
		"PLAYER_STYLE":
			if territory != null and body.has("id"):
				territory.style_player(String(body["id"]), String(body.get("name", body["id"])), String(body.get("tileColor", "")))
		"SEASON_ROLLOVER", "WORLD_REGENERATED":
			lost.emit("The season ended; restart to join the new one.")
		"ERROR":
			actions.erase(String(body.get("commandId", "")))
			if not _joined:
				# Refused at the door (bad or expired token, server starting).
				lost.emit(String(body.get("message", body.get("code", "login refused"))))
			else:
				rejected.emit(String(body.get("message", body.get("code", "rejected"))))
	if NOTICES.has(type):
		var line: Array = NOTICES[type]
		var who := String(body.get("fromPlayerName", body.get("playerName", "")))
		_note(line[1] + (": " + who if who != "" else ""), line[0], _spot(body, "tile") if body.has("tile") else -1)
		if line[0] == "alliance":
			social_changed.emit()


func _take(incoming: Array, full: bool) -> void:
	if territory == null:
		_pending.append([incoming, full])
	else:
		_apply(incoming, full)


## The server replaced our whole view: what it no longer lists is forgotten.
func _replace_all(incoming: Array) -> void:
	if territory == null:
		_pending.append([incoming, true])
		return
	var old := PackedInt32Array(tiles.keys())
	tiles.clear()
	for index in old:
		tiles[index] = {}
		_show(index)
	_apply(incoming, true)
	for index in old:
		if tiles[index].is_empty():
			tiles.erase(index)
	tiles_changed.emit(old)


## A `full` tile states everything; a delta changes only the fields it
## carries, and a field sent empty is cleared. Overlays arrive as JSON text
## in "<name>Json" and are kept parsed under "<name>".
func _apply(incoming: Array, full: bool) -> void:
	var changed := PackedInt32Array()
	var fresh := PackedInt32Array()
	for entry: Variant in incoming:
		if not (entry is Dictionary) or not entry.has("x") or not entry.has("y"):
			continue
		var x := int(entry["x"])
		var y := int(entry["y"])
		if not world.in_bounds(x, y):
			continue
		var index := world.index_of(x, y)
		if bool(entry.get("ownershipClearOnly", false)):
			if tiles.has(index):
				tiles[index].erase("ownerId")
				tiles[index].erase("ownershipState")
				_show(index)
				changed.append(index)
			continue
		if String(entry.get("visibilityState", "")) == "UNEXPLORED":
			continue
		var state: Dictionary = {} if full or not tiles.has(index) else tiles[index]
		state.erase("visibilityState")  # VISIBLE or omitted clears FOG (client-gateway-sync.ts)
		state.erase("fogged")
		for key: String in entry:
			var value: Variant = entry[key]
			var empty: bool = value == null or (value is String and value == "")
			if key.ends_with("Json"):
				var parsed: Variant = null if empty else JSON.parse_string(value)
				if parsed is Dictionary:
					state[key.trim_suffix("Json")] = parsed
				else:
					state.erase(key.trim_suffix("Json"))
					if key == "townJson":
						# The town is gone: its summary fields go with it.
						for field: String in ["townName", "townType", "townPopulationTier"]:
							state.erase(field)
			elif empty:
				state.erase(key)
			else:
				state[key] = value
		if String(state.get("visibilityState", "")) == "FOG":
			state["fogged"] = true  # what the screens and the tracker read
		tiles[index] = state
		_show(index)
		changed.append(index)
		if not explored.has(index):
			explored[index] = true
			fresh.append(index)
	territory.flush()
	if not fresh.is_empty():
		revealed.emit(fresh)
	if not changed.is_empty():
		tiles_changed.emit(changed)


## Writes one tile's state into the world and territory the map draws from.
func _show(index: int) -> void:
	var state: Dictionary = tiles[index]
	world.resource[index] = int(RESOURCE_CODES.get(state.get("resource", ""), 0))
	if state.has("town") or state.has("townName"):
		world.town_set[index] = true
	else:
		world.town_set.erase(index)
	if state.has("dockId"):
		world.dock_set[index] = true
	var owner: Variant = state.get("ownerId")
	var mine: bool = owner is String and owner == self_id
	LiveTileBooks.take(self, index, state, mine)
	var empire := territory.empire_for(owner) if owner is String else 0
	territory.set_tile(index, empire, String(state.get("ownershipState", "")) == "SETTLED")
	if empire != 0 and territory.capitals[empire] < 0 and (bool(state.get("capital", false)) or state.has("afc")):
		territory.capitals[empire] = index
