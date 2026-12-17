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

## Abilities aimed at one tile: id -> [label, message, technology that unlocks it].
const TILE_ABILITIES := {
	"aether_purge": ["Aether Purge", "AETHER_LANCE", "crystal-lattices"],
	"aether_emp": ["Aether EMP", "AETHER_EMP", "cryptography"],
	"siphon": ["Siphon", "SIPHON_TILE", "logistics"],
	"survey": ["Survey sweep", "SURVEY_SWEEP", "beacon-towers"],
	"make_mountain": ["Raise mountain", "CREATE_MOUNTAIN", "terrain-engineering"],
	"remove_mountain": ["Level mountain", "REMOVE_MOUNTAIN", "terrain-engineering"],
	"aether_bridge": ["Aether bridge", "CAST_AETHER_BRIDGE", "navigation"],
	"suppress_tower": ["Suppress tower", "SUPPRESS_AETHER_TOWER", "crystal-lattices"],
	"hijack_tower": ["Hijack tower", "HIJACK_AETHER_TOWER", "crystal-lattices"],
}
## Strikes launched from one of our Great Projects at a tile: id -> [label, message, structure].
const STRIKES := {
	"bombard": ["Bombard", "SKY_DOCK_BOMBARD", "SKY_DOCK"],
	"levy": ["Levy", "IMPERIAL_EXCHANGE_LEVY", "IMPERIAL_EXCHANGE"],
	"siege_strike": ["Siege Engine strike", "SOVEREIGN_SIEGE_ENGINE_STRIKE", "SOVEREIGN_SIEGE_ENGINE"],
}
## Powers used on the Great Project itself: structure -> [label, message].
const PROJECT_POWERS := {"AEGIS_DOME": ["Aegis lock", "AEGIS_LOCK"], "ASTRAL_DOCK": ["Launch", "ASTRAL_DOCK_LAUNCH"], "TITANIUM_LEVY": ["Levy muster", "TITANIUM_LEVY_MUSTER"]}
const TOWN_FOCUSES := ["BALANCED", "GROWTH", "LEVY", "COMMERCE"]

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


func _cost_text(spec: Dictionary, resource_cost: Variant = null) -> String:
	var cost: Dictionary = spec.get("cost", {})
	var parts := PackedStringArray()
	if float(cost.get("manpower", 0)) > 0:
		parts.append("%d manpower" % int(cost["manpower"]))
	var strategic: Dictionary = cost.get("strategic", {}).duplicate()
	if resource_cost is Dictionary and resource_cost.has("resource"):
		strategic[String(resource_cost["resource"])] = resource_cost.get("amount", 0)
	for resource: String in strategic:
		parts.append("%d %s" % [int(strategic[resource]), resource.to_lower()])
	if float(cost.get("gold", 0)) > 0:
		parts.append("%d coin" % int(cost["gold"]))
	return ", ".join(parts)


func _ability(out: Array, id: String) -> void:
	var entry: Array = TILE_ABILITIES[id]
	if session.has_tech(entry[2]):
		out.append(_row(id, entry[0], "", "ability"))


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


func list(index: int) -> Array:
	var out: Array = []
	var state := session.tile(index)
	var terrain := world.terrain[index]
	if terrain == WorldData.TERRAIN_MOUNTAIN:
		_ability(out, "remove_mountain")
		_ability(out, "survey")
		return out
	if terrain != WorldData.TERRAIN_LAND:
		_ability(out, "aether_bridge")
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
		_ability(out, "survey")
		_ability(out, "make_mountain")
		return out
	if owner != me:
		var from := _own_neighbor(index)
		var ally: bool = owner in session.social.get("allies", [])
		if not ally:
			out.append(_row("attack", "Attack", "", "act", "" if from >= 0 else "No land of ours beside it"))
		if not owner.begins_with("barbarian"):
			out.append(_row("diplomacy", "Diplomacy", session.name_of(owner)))
		if not ally:
			for id: String in ["aether_purge", "aether_emp", "siphon"]:
				_ability(out, id)
			if state.has("observatory"):
				_ability(out, "suppress_tower")
				_ability(out, "hijack_tower")
			for id: String in STRIKES:
				if _own_active(STRIKES[id][2], index) >= 0:
					out.append(_row(id, STRIKES[id][0], "", "ability"))
			if not owner.begins_with("barbarian") and session.has_tech("beacon-towers"):
				out.append(_row("reveal_empire", "Reveal empire", "", "ability"))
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
			elif PROJECT_POWERS.has(standing[1]) and status == "active":
				out.append(_row("project_power", PROJECT_POWERS[standing[1]][0], "", "ability"))
			elif standing[2].has("converterMode"):
				var mode := String(standing[2]["converterMode"])
				out.append(_row("mode_exchange" if mode == "SYNTHESIZE" else "mode_synthesize", "Switch to exchange" if mode == "SYNTHESIZE" else "Switch to synthesis"))
				out.append(_row("converter_off" if status == "active" else "converter_on", "Switch off" if status == "active" else "Switch on", structure_name(standing[1])))
	var town: Dictionary = state.get("town", {})
	var growth: Variant = town.get("nextPopulationTierUpgrade")
	if growth is Dictionary:
		out.append(_row("grow_town", "Grow to %s" % String(growth.get("targetTier", "")).capitalize(), "%d coin" % int(growth.get("goldCost", 0)), "act", "" if bool(growth.get("available", false)) else "Needs %d people" % int(growth.get("requiredPopulation", 0))))
	if not town.is_empty():
		for focus: String in TOWN_FOCUSES:
			if String(town.get("focus", "BALANCED")) != focus:
				out.append(_row("focus:" + focus, "Focus: " + focus.capitalize(), "", "muster"))
	var waystation: Variant = state.get("waystation")
	if waystation is Dictionary and not bool(waystation.get("activated", false)):
		out.append(_row("waystation", "Activate waystation"))
	if state.has("muster"):
		var mode := String(state["muster"].get("mode", "HOLD"))
		out.append(_row("muster_advance" if mode == "HOLD" else "muster_hold", "Advance from flag" if mode == "HOLD" else "Hold at flag", "%d mustered" % int(state["muster"].get("amount", 0)), "muster"))
		out.append(_row("muster_upgrade", "Upgrade flag", "", "muster"))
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
	return not session.own_afcs.is_empty()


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
		elif not standing.is_empty() and not _is_upgrade(type, standing[1]):
			reason = "%s stands here" % structure_name(standing[1])
		elif slots_used >= slots:
			reason = "All %d development slots are busy" % slots
		out.append(_row("build:" + type, structure_name(type), _cost_text(spec, entry.get("cost", {}).get("resourceCost")), "build", reason))
	return out


## A higher tier of the fort or siege line that already stands here.
func _is_upgrade(type: String, standing_type: String) -> bool:
	var fort_line := ["PALISADE"] + FORT_TIERS
	for line: Array in [fort_line, SIEGE_TIERS]:
		if type in line and standing_type in line:
			return line.find(type) > line.find(standing_type)
	return false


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
	if TILE_ABILITIES.has(id):
		session.tile_command(TILE_ABILITIES[id][1], index)
		return true
	if STRIKES.has(id):
		session.advance(STRIKES[id][1], _own_active(STRIKES[id][2], index), index)
		return true
	if id.begins_with("focus:"):
		session.command("SET_TOWN_FOCUS", {"tiles": [{"x": index % world.width, "y": index / world.width}], "focus": id.trim_prefix("focus:")})
		return true
	match id:
		"project_power":
			session.command(PROJECT_POWERS[structure_on(state)[1]][1], {"fromX": index % world.width, "fromY": index / world.width})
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
