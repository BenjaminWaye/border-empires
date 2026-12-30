class_name TileActions
extends RefCounted
## What the player can do on a tile, and the server message each choice
## sends. This only decides what to offer: the server validates every command
## and its refusal is shown to the player. Labels, cost lines and greyed
## reasons follow the web's tile panel (client-tile-action-logic.ts
## menuActionsForSingleTile and the files it calls; see TileActionCosts,
## TileActionAbilities); TileBarRoles then orders them as the HUD v2 bar.
##
## Each action is {id, label, detail, disabled, reason, group, role} plus,
## where the web has one, "description" (its longer text, shown as the Build
## list's description line and as a tooltip). "detail" is the web's cost line,
## the note under a button. Build actions have the id "build:<STRUCTURE_TYPE>".

const FORT_TIERS := ["FORT", "TITANIUM_BASTION", "THUNDER_BASTION"]
const SIEGE_TIERS := ["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"]
const OVERLAYS := {"fort": "CANCEL_FORT_BUILD", "siegeBattery": "CANCEL_SIEGE_BATTERY_BUILD", "observatory": "CANCEL_STRUCTURE_BUILD", "economicStructure": "CANCEL_STRUCTURE_BUILD"}
## Strikes launched from one of our Great Projects at a tile: id -> [label, message, structure].
const STRIKES := {
	"bombard": ["Bombard", "SKY_DOCK_BOMBARD", "SKY_DOCK"],
	"levy": ["Levy", "IMPERIAL_EXCHANGE_LEVY", "IMPERIAL_EXCHANGE"],
	"siege_strike": ["Siege Engine strike", "SOVEREIGN_SIEGE_ENGINE_STRIKE", "SOVEREIGN_SIEGE_ENGINE"],
}
## Powers used on the Great Project itself: structure -> [label, message, cost line].
const PROJECT_POWERS := {
	"AEGIS_DOME": ["Aegis Lock", "AEGIS_LOCK", "Free • 15m regional lockdown • 60m cooldown"],
	"ASTRAL_DOCK": ["Launch Satellite", "ASTRAL_DOCK_LAUNCH", "full-map vision for 24h • wait for current satellite to come down before relaunching"],
}
const GROWTH_LABELS := {"TOWN": "Upgrade Settlement to Town", "CITY": "Upgrade Town to City", "GREAT_CITY": "Upgrade City to Great City", "METROPOLIS": "Upgrade Great City to Monumental City"}
## Counterphase Emitter (AFC Oracle IV) and Resonance Hijack (Oracle V): id -> [domain, label, description].
const TOWER_SUPPRESSION := {
	"suppress_tower": ["afc-oracle-4", "Suppress Aether Tower", "Disable casting and shielding for 5 minutes, opening it to Resonance Hijack. Uses 1 of your tower's shots; Aegis Domes block it."],
	"hijack_tower": ["afc-oracle-5", "Hijack Aether Tower", "Take the tower over in 10 minutes. Your casting tower is revealed to its owner until then; if they take, suppress or unpower it, the hijack fails. Uses 1 shot; once per 24h."],
}
const TOWER_MESSAGES := {"suppress_tower": "SUPPRESS_AETHER_TOWER", "hijack_tower": "HIJACK_AETHER_TOWER"}
const ABANDON_TEXT := "Give this tile up. The land goes neutral; anything built on it (fort, Aether Tower, economic structure) stays standing and is picked up by whoever claims the tile next. Siege Batteries and Relay Beacons are razed, and any mustered manpower is returned to your pool."
const EXPLORE_TEXT := "Send your scout drone to look this way. It reveals land around it as it flies and claims nothing."

var session: LiveSession
var world: WorldData
var territory: Territory
var catalog := {}
## Orders, queues and the remaining abilities (tile_actions_more.gd).
var more: TileActionsMore
var builds := TileActionBuilds.new()
## Rival / ally attack rows and the break-pact card (tile_action_attack.gd).
var attack := TileActionAttack.new()


func setup(live: LiveSession, world_data: WorldData, territory_state: Territory) -> void:
	session = live
	world = world_data
	territory = territory_state
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://data/structures.json"))
	if parsed is Dictionary:
		catalog = parsed.get("structures", {})
	builds.setup(self)
	attack.setup(self)


func structure_name(type: String) -> String:
	return String(catalog.get(type, {}).get("name", type.capitalize()))


## The structure standing on a tile, as [overlay key, type, state] or [].
func structure_on(state: Dictionary) -> Array:
	if state.has("economicStructure"):
		return ["economicStructure", String(state["economicStructure"].get("type", "")), state["economicStructure"]]
	if state.has("observatory"):
		return ["observatory", "OBSERVATORY", state["observatory"]]
	if state.has("siegeBattery"):
		return ["siegeBattery", String(state["siegeBattery"].get("variant", "SIEGE_BATTERY")), state["siegeBattery"]]
	if state.has("fort"):
		return ["fort", String(state["fort"].get("variant", "FORT")), state["fort"]]
	return []


func _own_neighbor(index: int) -> int:
	var x := index % world.width
	var y := index / world.width
	var me := session.self_empire()
	for offset in Territory.NEIGHBORS:
		var nx := x + offset.x
		var ny := y + offset.y
		if world.in_bounds(nx, ny) and territory.owners[world.index_of(nx, ny)] == me:
			return world.index_of(nx, ny)
	return -1


func _neighbor_has(index: int, key: String) -> bool:
	var x := index % world.width
	var y := index / world.width
	for offset in Territory.NEIGHBORS:
		var nx := x + offset.x
		var ny := y + offset.y
		if world.in_bounds(nx, ny):
			var near := session.tile(world.index_of(nx, ny))
			if near.get("ownerId", "") == session.self_id and near.has(key):
				return true
	return false


func _row(id: String, label: String, detail := "", group := "act", reason := "") -> Dictionary:
	return {"id": id, "label": label, "detail": detail, "group": group, "disabled": reason != "", "reason": reason}


## Our nearest working structure of a type, or -1.
func _own_active(type: String, near: int) -> int:
	var best := -1
	var best_distance := INF
	for index: int in session.own_structures:
		if session.own_structures[index] != type:
			continue
		var distance := Vector2(index % world.width - near % world.width, index / world.width - near / world.width).length()
		if distance < best_distance:
			best_distance = distance
			best = index
	return best


func _tower(index: int) -> bool:
	return more != null and more._tower_in_range(index)


func list(index: int) -> Array:
	var rows := more.amend(index, _list(index)) if more != null else _list(index)
	attack.gate(index, rows)
	TileAttackEnRoute.gate(session, more.orders if more != null else null, index, rows)  # "Attack En Route"
	if not session.explored.has(index):
		# Unexplored ground offers Explore (and Expand To, Cancel Waypoint) only.
		rows = rows.filter(func(row: Dictionary) -> bool: return String(row.get("group", "")) != "ability")
	return TileBarRoles.arrange(rows)


## The bar's header: {title, subtitle, help_kind, help, status}. "help" is the
## subtitle's expandable ownership help ([{name, text, current}]); "status" is
## the header chip ("Unexplored — terrain unknown"), or "".
func header(index: int) -> Dictionary:
	var x := index % world.width
	var y := index / world.width
	if not session.explored.has(index):
		return {"title": "Unexplored", "subtitle": "(%d, %d)" % [x, y], "help_kind": "", "help": [], "status": {"text": "Unexplored — terrain unknown", "tone": "neutral", "help": ""}}
	var state := session.tile(index)
	var owner := String(state.get("ownerId", ""))
	var name := territory.empire_name(territory.empire_for(owner)) if owner != "" else ""
	var kind := TileTitle.help_kind(world, state, index, session.self_id)
	return {"title": TileTitle.place_or_label(session, world, state, index), "subtitle": TileTitle.owner_label(world, state, index, session.self_id, name), "help_kind": kind, "help": TileTitle.ownership_help(kind), "status": TileHeaderStatus.for_tile(session, world, territory, index)}


func _list(index: int) -> Array:
	if not session.explored.has(index):
		return _unexplored(index)
	var state := session.tile(index)
	var terrain := world.terrain[index]
	var tower := _tower(index)
	if terrain == WorldData.TERRAIN_MOUNTAIN:
		return TileActionAbilities.mountain(session, tower)
	if terrain != WorldData.TERRAIN_LAND:
		return []
	var out: Array = []
	var owner := String(state.get("ownerId", ""))
	var ally: bool = owner in session.social.get("allies", [])
	if owner == "" and bool(state.get("fogged", false)):
		# foggedTileActions: Expand To, and only beside it the beacon toward here.
		var claim := _expand_row(index)
		if not claim.is_empty():
			out.append(claim)
			var toward := _toward(index)
			if not toward.is_empty():
				out.append(toward)
	elif owner == "":
		var expand := _expand_row(index)
		if not expand.is_empty():
			out.append(expand)
		if TileActionCosts.in_reach(session, world, index):
			out.append(_beacon_row(index))
		else:
			var toward := _toward(index)
			if not toward.is_empty():
				out.append(toward)
		out.append_array(_core(index, state, tower, false))
	elif owner == session.self_id:
		out.append_array(_own(index, state, tower))
	elif ally:
		out.append(_diplomacy(owner))
		out.append(attack.ally_row(index, owner))
		out.append_array(_core(index, state, tower, true))
	else:
		out.append_array(attack.rival_rows(index, owner))
		var core := _core(index, state, tower, false)
		var mountain: Array = core.filter(func(row: Dictionary) -> bool: return row["id"] == "make_mountain")
		out.append_array(core.filter(func(row: Dictionary) -> bool: return row["id"] != "make_mountain"))
		if not owner.begins_with("barbarian"):
			out.append(_diplomacy(owner))
			out.append_array(attack.break_truce_row(owner))
			if session.has_tech("beacon-towers"):
				out.append(_row("reveal_empire", "Reveal Empire", "Free • toggle, no cooldown"))
			out.append_array(TileActionAbilities.siphon(session, state))
		out.append_array(mountain)
	out.append_array(_waystation(state, owner))
	return out


## openUnexploredTileActionMenu: Explore with the drone's charges; with no
## AFC, Expand To comes back and Explore is greyed.
func _unexplored(index: int) -> Array:
	var charges := HudScreenAfcText.scout_status(session.afc.charges, session.now_ms()).split(" · ")
	var explore := _row("scout", "Explore", charges[0], "act", "")
	explore["description"] = EXPLORE_TEXT
	if charges.size() > 1 and charges[0].begins_with("0/"):
		explore["disabled"] = true
		explore["reason"] = charges[1]
	if not TileActionCosts.afc_offline(session):
		return [explore]
	explore["disabled"] = true
	explore["reason"] = "Scout drones launch from an AFC, and you have none right now"
	var expand := _expand_row(index)
	return [explore] if expand.is_empty() else [expand, explore]


## expandToAction: a direct claim beside our land inside our reach, else a
## waypoint route walked there step by step; nothing when no route exists.
func _expand_row(index: int) -> Dictionary:
	var have := TileActionCosts.manpower(session)
	if _own_neighbor(index) >= 0 and TileActionCosts.in_reach(session, world, index):
		var cost := TileActionCosts.expand_cost(session, world, index)
		return _row("expand", "Expand To", TileActionCosts.claim_label(world, index, cost), "act", "Need %d manpower" % cost if have < cost else "")
	if more == null:
		return {}
	var route: PackedInt32Array = more.orders.state._route_to(index, session.self_empire())
	if route.is_empty():
		return _row("expand_to", "Expand To", "", "act", OrdersRoute.NO_ROUTE[more.orders.state.route.last_block]) if OrdersRoute.NO_ROUTE.has(more.orders.state.route.last_block) else {}
	var total := 0
	for step in route:
		total += TileActionCosts.expand_cost(session, world, step) if String(session.tile(step).get("ownerId", "")) == "" else int(OrdersState.ATTACK_COST)
	return _row("expand_to", "Expand To", more.orders.select.pill._route_summary(index), "act", TileActionCosts.route_short(session, route, total, _own_neighbor(route[0]) < 0) if have < total else "")


## build_relay_beacon_frontier: claim, garrison and build a Relay Beacon in one go.
func _beacon_row(index: int) -> Dictionary:
	var expand := TileActionCosts.expand_cost(session, world, index)
	var settle := TileActionCosts.settle_manpower(session)
	var beacon := TileActionCosts.beacon_manpower(session)
	var total := expand + settle + beacon
	var split := "(%d expand + %d garrison + %d build)" % [expand, settle, beacon]
	var ms := TileActionCosts.settle_ms(session, world, index) + TileActionCosts.beacon_build_ms(session)
	var slot := TileActionCosts.beacon_slot_reason(session)
	var reason := "Need %d manpower %s" % [total, split] if TileActionCosts.manpower(session) < total else slot
	if TileActionCosts.afc_offline(session):
		reason = TileActionCosts.AFC_OFFLINE
	var row := _row("beacon_frontier", "Build Relay Beacon", "%d m.p. %s • %s total" % [total, split, TileActionCosts.build_time(ms)], "act", reason)
	row["description"] = "Expand your borders • +%d vision" % TileActionCosts.BEACON_VISION_BONUS
	return row


func _toward(index: int) -> Dictionary:
	return _placer().toward_row(index) if _placer() != null else {}


## The beacon placement helper (owned by the placement bar).
func _placer() -> BeaconPlace:
	if more == null:
		return null
	var place: OrdersPlace = more.orders.select.place
	if place.beacon == null:
		place.beacon = BeaconPlace.new()
		place.beacon.setup(self, more.orders.game.host)
	return place.beacon


func _diplomacy(owner: String) -> Dictionary:
	var row := _row("diplomacy", "Diplomacy")
	row["description"] = "Offer a truce or fealty" if not owner in session.social.get("allies", []) else ""
	return row


## crystalCoreActions and createMountainAction, plus the AFC tower rows on a rival's working tower.
func _core(index: int, state: Dictionary, tower: bool, friendly: bool) -> Array:
	var out: Array = []
	var owner := String(state.get("ownerId", ""))
	var hostile := owner != "" and owner != session.self_id and not friendly
	var watch: Variant = state.get("observatory")
	if hostile and watch is Dictionary and String(watch.get("status", "")) == "active":
		for id: String in TOWER_SUPPRESSION:
			if TOWER_SUPPRESSION[id][0] in session.player.get("domainIds", []):
				var row := _row(id, TOWER_SUPPRESSION[id][1], "", "ability", "" if tower else "Need an active Aether Tower in range")
				row["description"] = TOWER_SUPPRESSION[id][2]
				out.append(row)
	out.append_array(TileActionAbilities.core(session, world, index, state, tower, owner == session.self_id or friendly))
	out.append_array(TileActionAbilities.create_mountain(session, state, tower))
	return out


## Our own tile, in the web's order: survey and project powers, removal,
## town growth, builds, the frontier beacon, Garrison, abilities, Abandon.
func _own(index: int, state: Dictionary, tower: bool) -> Array:
	var out: Array = []
	out.append_array(TileActionAbilities.survey(session, state))
	var standing := structure_on(state)
	var status := String(standing[2].get("status", "")) if not standing.is_empty() else ""
	if not standing.is_empty() and PROJECT_POWERS.has(standing[1]):
		var power: Array = PROJECT_POWERS[standing[1]]
		var offline := "Monument still offline" if status != "active" else ("Needs nearby Aether Tower" if standing[2].get("powered", true) == false else "")
		out.append(_row("project_power", power[0], power[2], "ability", offline))
	if not standing.is_empty() and status not in ["under_construction", "removing"]:
		var removal := _row("remove", "Remove %s" % ("Siege Battery" if standing[0] == "siegeBattery" else structure_name(standing[1])), "%s • disables structure effects during removal" % TileActionCosts.build_time(TileActionCosts.STRUCTURE_REMOVAL_MS), "act", "" if String(state.get("ownershipState", "")) == "SETTLED" else "Requires garrisoned owned tile")
		out.append(removal)
		if standing[0] == "observatory":
			out.append(_row("tower_off" if status == "active" else "tower_on", "Disable Aether Tower" if status == "active" else "Enable Aether Tower"))
		elif standing[2].has("converterMode"):
			var mode := String(standing[2]["converterMode"])
			out.append(_row("mode_exchange" if mode == "SYNTHESIZE" else "mode_synthesize", "Switch to exchange" if mode == "SYNTHESIZE" else "Switch to synthesis"))
			out.append(_row("converter_off" if status == "active" else "converter_on", "Switch off" if status == "active" else "Switch on", structure_name(standing[1])))
	elif status == "under_construction":
		# The web keeps these in the tile's Progress view.
		out.append(_row("cancel_build", "Cancel build", structure_name(standing[1])))
		out.append(_row("rush", "Rush", "pay to finish now"))
	var growth := _growth(index, state)
	if not growth.is_empty():
		out.append(growth)
	out.append_array(builds.rows(index, state, standing))
	var frontier := String(state.get("ownershipState", "")) == "FRONTIER"
	if frontier:
		# isFrontierRelayBeacon: the settle-then-build beacon is on the bar too, not only in Build.
		for row: Dictionary in out.duplicate():
			if row["id"] == "build:RELAY_BEACON":
				var copy := row.duplicate()
				copy["group"] = "act"
				out.append(copy)
	out.append_array(_garrison(index, state, frontier))
	out.append_array(_core(index, state, tower, false))
	var town: Dictionary = state.get("town", {}) if state.get("town") is Dictionary else {}
	if String(town.get("populationTier", state.get("townPopulationTier", ""))) != "SETTLEMENT" and not state.has("afc"):
		var abandon := _row("abandon", "Abandon Territory")
		abandon["description"] = ABANDON_TEXT
		out.append(abandon)
	return out


## settleActionsForFrontierTile: Garrison (Garrison Many… is the orders' row).
func _garrison(index: int, state: Dictionary, frontier: bool) -> Array:
	var x := index % world.width
	var y := index / world.width
	for pending: Variant in session.player.get("pendingSettlements", []):
		if pending is Dictionary and int(pending.get("x", -1)) == x and int(pending.get("y", -1)) == y:
			return [_row("cancel_settle", "Cancel garrison")]
	if not frontier:
		return []
	var cost := TileActionCosts.settle_manpower(session)
	var reason := "Need %d manpower" % cost if TileActionCosts.manpower(session) < cost else ""
	var toward := {}
	if not TileActionCosts.in_reach(session, world, index) and not TileActionCosts.ignores_reach(state):
		toward = _toward(index)
		reason = TileActionCosts.garrison_reach_reason(session, state, not toward.is_empty())
	var row := _row("settle", "Garrison", "%d coin, %d manpower • %s" % [TileActionCosts.SETTLE_COST, cost, TileActionCosts.settle_time_label(session, world, index)], "act", reason)
	if state.has("town") or state.has("townName") or state.has("dockId") or state.has("resource") or state.has("naturalWonder") or _neighbor_has(index, "town"):
		row["recommended"] = true
	return [row] if toward.is_empty() else [row, toward]


## townGrowthActionForUpgrade: only once the town has grown enough.
func _growth(index: int, state: Dictionary) -> Dictionary:
	var town: Dictionary = state.get("town", {}) if state.get("town") is Dictionary else {}
	var growth: Variant = town.get("nextPopulationTierUpgrade")
	if not (growth is Dictionary) or not bool(growth.get("available", false)):
		return {}
	var target := String(growth.get("targetTier", ""))
	var books := BuildCatalogState.new(session)
	var gold := HudScreenTownUpgradeRules.gold(target, HudScreenTownUpgradeRules.has_hall(books, index))
	var free := TileActionCosts.free_slots(session, "FOOD")
	var reason := "Need %d coin" % gold if TileActionCosts.gold(session) < gold else (TileActionCosts.slot_reason("FOOD", free) if free < 1 else "")
	var row := _row("grow_town", String(GROWTH_LABELS.get(target, "Upgrade")), "%d coin + 1 FOOD slot" % gold, "act", reason)
	row["description"] = HudScreenTownUpgradeRules.short_warning(HudScreenTownUpgradeRules.forecast(books, index, target))
	return row


## waystationActions: on any seen tile with an unopened cache; only its owner can open it.
func _waystation(state: Dictionary, owner: String) -> Array:
	var waystation: Variant = state.get("waystation")
	if not (waystation is Dictionary) or bool(waystation.get("activated", false)):
		return []
	var row := _row("waystation", "Activate", "", "act", "" if owner == session.self_id else "Claim this tile to activate")
	row["description"] = "Unlock the crates and collect one random waystation reward. The cache is beamed away afterwards."
	if owner == session.self_id:
		row["recommended"] = true
	return [row]


## The AFC's footprint rule (packages/shared/src/afc-landing-site): the 3 by 3
## round the site is bare land or mountain, and no AFC or wonder within two.
func _afc_site_clear(index: int) -> bool:
	var x := index % world.width
	var y := index / world.width
	for dy in range(-2, 3):
		for dx in range(-2, 3):
			if not world.in_bounds(x + dx, y + dy):
				return false
			var near_index := world.index_of(x + dx, y + dy)
			var near := session.tile(near_index)
			if near.has("afc") or near.has("naturalWonder"):
				return false
			if absi(dx) <= 1 and absi(dy) <= 1:
				var terrain := world.terrain[near_index]
				if terrain != WorldData.TERRAIN_LAND and terrain != WorldData.TERRAIN_MOUNTAIN:
					return false
				for key: String in ["town", "townName", "dockId", "fort", "siegeBattery", "observatory", "economicStructure", "resource"]:
					if near.has(key):
						return false
	return true


## Sends the command for an action id from `list`. Returns false if the id
## needs something the caller must supply (diplomacy opens a screen).
func run(index: int, id: String) -> bool:
	if more != null and attack.run(index, id, more.orders.select.confirm, more.orders.select.hud):
		return true
	if more != null and id == "attack_connected_region":
		more.orders.launch.start(attack.region(index), "region", index, true)
		return true
	if more != null and id in ["beacon_frontier", "relay_beacon_toward"]:
		# Reach preview + Confirm before anything is spent (triggerBuildForStructureType).
		var at := index if id == "beacon_frontier" else _placer().start_tile(index)
		if at >= 0:
			more.orders.select.place.begin("RELAY_BEACON", at)
			if at != index:
				more.orders.fly_to(at)
		return true
	if more != null and more.run(index, id):
		return true
	var state := session.tile(index)
	var x := index % world.width
	var y := index / world.width
	if id.begins_with("build:"):
		builds.run(index, id.trim_prefix("build:"))
		return true
	if TileActionAbilities.ROWS.has(id):
		session.tile_command(TileActionAbilities.message(id), index)
		return true
	if TOWER_MESSAGES.has(id):
		session.tile_command(TOWER_MESSAGES[id], index)
		return true
	if STRIKES.has(id):
		session.advance(STRIKES[id][1], _own_active(STRIKES[id][2], index), index)
		return true
	if id.begins_with("focus:"):
		session.command("SET_TOWN_FOCUS", {"tiles": [{"x": x, "y": y}], "focus": id.trim_prefix("focus:")})
		return true
	match id:
		"project_power":
			session.command(PROJECT_POWERS[structure_on(state)[1]][1], {"fromX": x, "fromY": y})
		"mode_exchange", "mode_synthesize":
			session.tile_command("SET_CONVERTER_STRUCTURE_MODE", index, {"mode": "EXCHANGE" if id == "mode_exchange" else "SYNTHESIZE"})
		"muster_upgrade":
			session.tile_command("UPGRADE_MUSTER_CAP", index)
		"reveal_empire":
			session.command("REVEAL_EMPIRE", {"targetPlayerId": String(state.get("ownerId", ""))})
		"expand":
			session.advance("EXPAND", _own_neighbor(index), index)
		"attack":
			session.advance("ATTACK", _own_neighbor(index), index)
		"expand_to":
			session.send("WAYPOINT_ENQUEUE", more.orders.state.route.enqueue_fields(index) if more != null else {"x": x, "y": y})
		"scout":
			session.send("EXPLORE", {"x": x, "y": y})
		"settle":
			session.tile_command("SETTLE", index)
		"cancel_settle":
			session.tile_command("CANCEL_SETTLE", index)
		"abandon":
			session.tile_command("UNCAPTURE_TILE", index)
		"cancel_build":
			session.tile_command(OVERLAYS[structure_on(state)[0]], index)
		"rush":
			session.tile_command("RUSH_BUY", index)
		"remove":
			session.tile_command("REMOVE_STRUCTURE", index)
		"tower_on", "tower_off":
			session.tile_command("SET_OBSERVATORY_ENABLED", index, {"enabled": id == "tower_on"})
		"converter_on", "converter_off":
			session.tile_command("SET_CONVERTER_STRUCTURE_ENABLED", index, {"enabled": id == "converter_on"})
		"grow_town":
			var upgrade := session.tile_command.bind("UPGRADE_TOWN_TIER", index)
			if more != null:
				HudScreenTownUpgradeConfirm.ask(session, index, more.orders.select.confirm.show_card, upgrade)
			else:
				upgrade.call()
		"waystation":
			session.tile_command("ACTIVATE_WAYSTATION", index)
		"muster_hold":
			session.tile_command("SET_MUSTER", index, {"mode": "HOLD"})
		"muster_advance":
			session.tile_command("SET_MUSTER", index, {"mode": "ADVANCE"})
		"muster_clear":
			session.tile_command("CLEAR_MUSTER", index)
		"build_afc":
			session.tile_command("BUILD_AFC", index)
		_:
			return false
	return true
