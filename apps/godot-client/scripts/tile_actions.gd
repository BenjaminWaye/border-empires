class_name TileActions
extends RefCounted
## What the player can do on a tile, and the server message each choice
## sends. This only decides what to offer: the server validates every command
## and its refusal is shown to the player.
##
## Each action is {id, label, detail, disabled, reason, group}. Build actions
## have the id "build:<STRUCTURE_TYPE>".

const FORT_TIERS := ["FORT", "TITANIUM_BASTION", "THUNDER_BASTION"]
const SIEGE_TIERS := ["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"]
## Great Projects and their three parts open with one technology each
## (packages/shared/src/monument-tech-unlocks.ts).
const MONUMENT_TECH := {"IMPERIAL_EXCHANGE": "urban-mintworks", "SOVEREIGN_SIEGE_ENGINE": "world-engine", "AEGIS_DOME": "aegis-dome", "ASTRAL_DOCK": "astral-dock", "CENSUS_DIRECTORATE": "demographic-registry", "TITANIUM_LEVY": "grand-levy-doctrine"}
const OVERLAYS := {"fort": "CANCEL_FORT_BUILD", "siegeBattery": "CANCEL_SIEGE_BATTERY_BUILD", "observatory": "CANCEL_STRUCTURE_BUILD", "economicStructure": "CANCEL_STRUCTURE_BUILD"}

var session: LiveSession
var world: WorldData
var territory: Territory
var catalog := {}


func setup(live: LiveSession, world_data: WorldData, territory_state: Territory) -> void:
	session = live
	world = world_data
	territory = territory_state
	var parsed: Variant = JSON.parse_string(FileAccess.get_file_as_string("res://data/structures.json"))
	if parsed is Dictionary:
		catalog = parsed.get("structures", {})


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


func _cost_text(spec: Dictionary) -> String:
	var cost: Dictionary = spec.get("cost", {})
	var parts := PackedStringArray()
	if float(cost.get("manpower", 0)) > 0:
		parts.append("%d manpower" % int(cost["manpower"]))
	for resource: String in cost.get("strategic", {}):
		parts.append("%d %s" % [int(cost["strategic"][resource]), resource.to_lower()])
	if float(cost.get("gold", 0)) > 0:
		parts.append("%d coin" % int(cost["gold"]))
	return ", ".join(parts)


func list(index: int) -> Array:
	var out: Array = []
	var state := session.tile(index)
	var terrain := world.terrain[index]
	if terrain != WorldData.TERRAIN_LAND:
		return out
	var me := session.self_id
	var owner := String(state.get("ownerId", ""))
	var player := session.player
	if owner == "":
		var from := _own_neighbor(index)
		if from >= 0:
			out.append(_row("expand", "Expand here", "%d manpower" % int(player.get("expandManpowerCost", 10))))
		else:
			out.append(_row("expand_to", "Expand to here", "path claimed step by step"))
		out.append(_row("scout", "Send scout", "", "act", "" if _has_afc() else "Needs an AFC"))
		return out
	if owner != me:
		var from := _own_neighbor(index)
		var ally: bool = owner in session.social.get("allies", [])
		if not ally:
			out.append(_row("attack", "Attack", "", "act", "" if from >= 0 else "No land of ours beside it"))
		if not owner.begins_with("barbarian"):
			out.append(_row("diplomacy", "Diplomacy", session.name_of(owner)))
		return out
	# Our own tile.
	var frontier := String(state.get("ownershipState", "")) == "FRONTIER"
	var settling := false
	for pending: Variant in player.get("pendingSettlements", []):
		if pending is Dictionary and int(pending.get("x", -1)) == index % world.width and int(pending.get("y", -1)) == index / world.width:
			settling = true
	if settling:
		out.append(_row("cancel_settle", "Cancel garrison"))
	elif frontier:
		out.append(_row("settle", "Garrison", "%d manpower" % int(player.get("settleManpowerCost", 20))))
	var standing := structure_on(state)
	if not standing.is_empty():
		var status := String(standing[2].get("status", ""))
		if status == "under_construction":
			out.append(_row("cancel_build", "Cancel build", structure_name(standing[1])))
			out.append(_row("rush", "Rush", "pay to finish now"))
		elif status != "removing":
			out.append(_row("remove", "Remove", structure_name(standing[1])))
			if standing[0] == "observatory":
				out.append(_row("tower_off" if status == "active" else "tower_on", "Switch off" if status == "active" else "Switch on", "Aether Tower"))
			elif standing[2].has("converterMode"):
				out.append(_row("converter_off" if status == "active" else "converter_on", "Switch off" if status == "active" else "Switch on", structure_name(standing[1])))
	var town: Dictionary = state.get("town", {})
	var growth: Variant = town.get("nextPopulationTierUpgrade")
	if growth is Dictionary:
		out.append(_row("grow_town", "Grow to %s" % String(growth.get("targetTier", "")).capitalize(), "%d coin" % int(growth.get("goldCost", 0)), "act", "" if bool(growth.get("available", false)) else "Needs %d people" % int(growth.get("requiredPopulation", 0))))
	var waystation: Variant = state.get("waystation")
	if waystation is Dictionary and not bool(waystation.get("activated", false)):
		out.append(_row("waystation", "Activate waystation"))
	if state.has("muster"):
		var mode := String(state["muster"].get("mode", "HOLD"))
		out.append(_row("muster_advance" if mode == "HOLD" else "muster_hold", "Advance from flag" if mode == "HOLD" else "Hold at flag", "%d mustered" % int(state["muster"].get("amount", 0)), "muster"))
		out.append(_row("muster_clear", "Clear flag", "", "muster"))
	else:
		out.append(_row("muster_hold", "Set muster flag", "", "muster"))
	if not state.has("afc") and not _has_afc():
		out.append(_row("build_afc", "Build AFC", "", "act", "" if _afc_site_clear(index) else "Needs clear ground 3 by 3"))
	out.append_array(_builds(index, state, standing))
	if not state.has("afc"):
		out.append(_row("abandon", "Abandon", "", "danger"))
	return out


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


func _has_afc() -> bool:
	for index: int in session.tiles:
		var state: Dictionary = session.tiles[index]
		if state.has("afc") and state.get("ownerId", "") == session.self_id:
			return true
	return false


## Structures that may go on this tile: the catalogue's placement rule, and
## the technology that unlocks each.
func _builds(index: int, state: Dictionary, standing: Array) -> Array:
	var out: Array = []
	var surfaces := {}
	var ownership := String(state.get("ownershipState", ""))
	if ownership == "SETTLED":
		surfaces["settled"] = true
	if ownership == "FRONTIER":
		surfaces["frontier"] = true
	var resource := String(state.get("resource", ""))
	if resource != "":
		surfaces["resource"] = true
	if state.has("dockId"):
		surfaces["dock"] = true
	if state.has("town") or state.has("townPopulationTier"):
		surfaces["town"] = true
	# The game counts the tiles a town or dock supports; beside one is the
	# same thing for every case seen so far.
	if _neighbor_has(index, "town"):
		surfaces["support"] = true
	if _neighbor_has(index, "dockId"):
		surfaces["dock_support"] = true
	var slots_used := int(session.player.get("activeDevelopmentProcessCount", 0))
	var slots := int(session.player.get("developmentProcessLimit", 3))
	var afc := _has_afc()
	var types: Array = catalog.keys()
	types.sort()
	for type: String in types:
		var entry: Dictionary = catalog[type]
		var placement: Variant = entry.get("placement")
		if not (placement is Dictionary):
			continue
		var kinds: Array = placement.get("resourceTypes", [])
		if (not kinds.is_empty() and not (resource in kinds)) or (bool(placement.get("excludesResourceTiles", false)) and resource != ""):
			continue
		var shows := false
		for surface: String in placement.get("showOn", []):
			if surfaces.has(surface):
				shows = true
		if not shows:
			continue
		var spec: Dictionary = entry.get("spec", {})
		var locked := false
		var monument := type.split("_PART_")[0]
		if MONUMENT_TECH.has(monument) and not session.has_tech(MONUMENT_TECH[monument]):
			locked = true
		for tech: String in spec.get("techIds", []):
			if not session.has_tech(tech):
				locked = true
		# Locked structures stay off the list: the Manifest shows what unlocks them.
		if locked:
			continue
		var reason := ""
		if not afc:
			reason = "Needs an AFC"
		elif not standing.is_empty() and not (type in FORT_TIERS and standing[0] != "fort" and standing[0] != "siegeBattery"):
			reason = "%s stands here" % structure_name(standing[1])
		elif slots_used >= slots:
			reason = "All %d development slots are busy" % slots
		out.append(_row("build:" + type, structure_name(type), _cost_text(spec), "build", reason))
	return out


## Sends the command for an action id from `list`. Returns false if the id
## needs something the caller must supply (diplomacy opens a screen).
func run(index: int, id: String) -> bool:
	var state := session.tile(index)
	if id.begins_with("build:"):
		var type := id.trim_prefix("build:")
		if type in FORT_TIERS:
			session.tile_command("BUILD_FORT", index, {"tier": type})
		elif type in SIEGE_TIERS:
			session.tile_command("BUILD_SIEGE_BATTERY", index, {"tier": type})
		elif type == "OBSERVATORY":
			session.tile_command("BUILD_OBSERVATORY", index)
		else:
			session.tile_command("BUILD_ECONOMIC_STRUCTURE", index, {"structureType": type})
		return true
	match id:
		"expand":
			session.advance("EXPAND", _own_neighbor(index), index)
		"attack":
			session.advance("ATTACK", _own_neighbor(index), index)
		"expand_to":
			session.send("WAYPOINT_ENQUEUE", {"x": index % world.width, "y": index / world.width})
		"scout":
			session.send("EXPLORE", {"x": index % world.width, "y": index / world.width})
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
			session.tile_command("UPGRADE_TOWN_TIER", index)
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
