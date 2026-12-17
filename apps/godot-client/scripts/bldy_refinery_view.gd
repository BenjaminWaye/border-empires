class_name BldyRefineryView
extends RefCounted
## The refinery rules (refinery_rules*.gd) over the live session, and the
## client's one status per refinery (client-refineries/refinery-client-status.ts).
## Every client view of a refinery (supply line, goods, refined deposits, the
## Town screen's "Gives") reads `status`. The owner's refinery is evaluated
## locally from the client's own tiles, as on the web: the server's derived
## `refinery` status only refreshes when the refinery tile itself is re-sent.
## The wire status is the fallback when the town tile has not streamed in yet.
## Memos live until `reset` (the next tile change).

var session: LiveSession
var world: WorldData
var rules: RefineryRules
var resolve: Callable
var _tiles := {}
var _status := {}


func _init(live: LiveSession, world_data: WorldData = null) -> void:
	session = live
	world = world_data if world_data != null else live.world
	rules = RefineryRules.new(_read, world.width, world.height)
	resolve = _town_of


func reset() -> void:
	_tiles.clear()
	_status.clear()


func me() -> String:
	return session.self_id


## The rules' view of one tile: terrain from the world, the rest as the server last said.
func _read(x: int, y: int) -> Dictionary:
	var index := world.index_of(x, y)
	if _tiles.has(index):
		return _tiles[index]
	var state: Dictionary = session.tiles.get(index, {})
	var tile := {}
	if not state.is_empty():
		var code: int = world.terrain[index]
		tile = {"x": x, "y": y, "terrain": "LAND" if code == WorldData.TERRAIN_LAND else ("MOUNTAIN" if code == WorldData.TERRAIN_MOUNTAIN else "SEA")}
		var resource := String(state.get("resource", ""))
		if resource == "":
			var named: int = world.resource[index]
			resource = String(WorldData.RESOURCE_NAMES[named]).to_upper() if named < WorldData.RESOURCE_NAMES.size() else ""
		tile["resource"] = resource
		for key: String in ["ownerId", "ownershipState"]:
			if state.has(key):
				tile[key] = String(state[key])
		if state.get("town") is Dictionary:
			tile["town"] = {"populationTier": String(state["town"].get("populationTier", state.get("townPopulationTier", "SETTLEMENT")))}
		elif state.has("townName") or state.has("townType"):
			tile["town"] = {"populationTier": String(state.get("townPopulationTier", "SETTLEMENT"))}
		if state.get("economicStructure") is Dictionary:
			tile["economicStructure"] = state["economicStructure"]
	_tiles[index] = tile
	return tile


## clientRefineryTownResolver: the town of the owner's a support tile serves
## ("x,y"), its wire supportAnchor, else the nearest grown town that rings it.
func _town_of(owner: String, x: int, y: int) -> String:
	var tile := rules.tile_at(x, y)
	if tile.is_empty():
		return ""
	var record: Variant = tile.get("economicStructure")
	var town := {}
	if record is Dictionary and String(record.get("ownerId", "")) == owner and record.get("supportAnchor") is Dictionary:
		town = rules.tile_at(int(record["supportAnchor"].get("x", 0)), int(record["supportAnchor"].get("y", 0)))
	else:
		town = _assigned_town(tile, owner)
	if town.is_empty() or not (town.get("town") is Dictionary) or String(town.get("ownerId", "")) != owner or String(town.get("ownershipState", "")) != "SETTLED" \
			or String(town["town"].get("populationTier", "")) == "SETTLEMENT":
		return ""
	return RefineryRules.key_of(int(town["x"]), int(town["y"]))


## assignedTownForSupportTile: the closest grown town of the owner whose own ring holds the tile (ties by x, then y).
func _assigned_town(support: Dictionary, owner: String) -> Dictionary:
	var best := {}
	var best_distance := 99
	for entry: Dictionary in rules.ring_candidates(int(support["x"]), int(support["y"]), RefineryRules.MAX_SUPPORT_RING_RADIUS):
		var tile: Dictionary = entry["tile"]
		if not (tile.get("town") is Dictionary) or String(tile["town"].get("populationTier", "")) == "SETTLEMENT" or not RefineryRules.is_settled_of(tile, owner):
			continue
		var distance := maxi(absi(int(entry["dx"])), absi(int(entry["dy"])))
		if distance > RefineryRules.ring_radius(String(tile["town"].get("populationTier", ""))):
			continue
		if best.is_empty() or distance < best_distance or (distance == best_distance and RefineryRules.tile_before(tile, best)):
			best = tile
			best_distance = distance
	return best


## refineryClientStatus: the refinery on tile `index` as the viewer sees it,
## or {} when it holds none. {key, x, y, type, resource, ownerId, townKey,
## fieldTiles [{x, y}], fieldId, anchor, linked, working, boosted,
## processedTileKeys, needsField ("NO_FIELD" | "FIELD_LOST" | "FIELD_TAKEN" |
## "UNLINKED" | ""), source ("local" | "wire")}.
func status(index: int) -> Dictionary:
	if _status.has(index):
		return _status[index]
	var tile := rules.tile_at(index % world.width, index / world.width)
	var record: Variant = tile.get("economicStructure")
	var out := {}
	if record is Dictionary and RefineryRules.is_refinery_type(String(record.get("type", ""))):
		var owner := String(record.get("ownerId", "")) == me()
		var wire: Variant = record.get("refinery")
		if owner:
			var local := RefineryRulesChoice.evaluate_at(rules, tile, resolve)
			# A resolved town means the local evaluation saw the whole link: at least as new as the wire.
			if not local.is_empty() and (String(local["townKey"]) != "" or not (wire is Dictionary) or String(local["unassignedReason"]) != ""):
				out = _from_local(local, String(record.get("status", "")))
		if out.is_empty():
			out = _from_wire(tile, wire, owner)
	_status[index] = out
	return out


static func _needs_field(status: String, reason: String, linked: bool) -> String:
	if status != "active":
		return ""
	return reason if reason != "" else ("" if linked else "UNLINKED")


func _from_local(evaluation: Dictionary, building_status: String) -> Dictionary:
	var field_tiles: Array = []
	if not evaluation["field"].is_empty():
		for tile: Dictionary in evaluation["field"]["tiles"]:
			field_tiles.append({"x": int(tile["x"]), "y": int(tile["y"])})
	return {
		"key": evaluation["key"], "x": evaluation["x"], "y": evaluation["y"], "type": evaluation["type"], "resource": evaluation["resource"],
		"ownerId": evaluation["ownerId"], "townKey": evaluation["townKey"], "fieldTiles": field_tiles,
		"fieldId": evaluation["field"].get("id", ""), "anchor": evaluation["anchor"], "linked": evaluation["linked"], "working": evaluation["working"],
		"boosted": evaluation["boosted"], "processedTileKeys": evaluation["processedTileKeys"],
		"needsField": _needs_field(building_status, String(evaluation["unassignedReason"]), evaluation["linked"]), "source": "local"
	}


func _from_wire(tile: Dictionary, wire: Variant, owner: bool) -> Dictionary:
	var record: Dictionary = tile["economicStructure"]
	var type := String(record["type"])
	var resource: String = RefineryRules.RESOURCE_BY_TYPE[type]
	var base := {
		"key": RefineryRules.key_of(int(tile["x"]), int(tile["y"])), "x": int(tile["x"]), "y": int(tile["y"]), "type": type, "resource": resource,
		"ownerId": String(record.get("ownerId", "")), "townKey": "", "fieldTiles": [], "fieldId": "", "anchor": {}, "linked": false, "working": false,
		"boosted": false, "processedTileKeys": [], "needsField": "", "source": "wire"
	}
	if not (wire is Dictionary):
		return base
	if wire.has("unassigned"):
		base["needsField"] = _needs_field(String(record.get("status", "")), "NO_FIELD", false) if owner else ""
		return base
	var linked := bool(wire.get("linked", false))
	var working := linked and String(record.get("status", "")) == "active"
	base["linked"] = linked
	base["working"] = working
	if not wire.has("fieldX"):
		return base
	var field := rules.field_at(int(wire["fieldX"]), int(wire["fieldY"]), resource)
	var processed: Array = []
	if working and not field.is_empty():
		for field_tile: Dictionary in field["tiles"]:
			if String(field_tile.get("ownerId", "")) == String(record.get("ownerId", "")) and String(field_tile.get("ownershipState", "")) == "SETTLED":
				processed.append(RefineryRules.key_of(int(field_tile["x"]), int(field_tile["y"])))
	base["processedTileKeys"] = processed
	base["anchor"] = {"x": int(wire["fieldX"]), "y": int(wire["fieldY"])}
	if not field.is_empty():
		for field_tile: Dictionary in field["tiles"]:
			base["fieldTiles"].append({"x": int(field_tile["x"]), "y": int(field_tile["y"])})
		base["fieldId"] = field["id"]
	if owner:
		base["needsField"] = _needs_field(String(record.get("status", "")), "", linked)
	return base


const YIELD_NAME := {"TITANIUM": "Titanium", "UMBRITE": "Umbrite", "GEMS": "Crystal"}
const NEEDS_FIELD_TEXT := {
	"NO_FIELD": "Nothing · no field", "FIELD_LOST": "Nothing · field lost", "FIELD_TAKEN": "Nothing · field taken", "UNLINKED": "Nothing · link broken"
}


## refineryGivesFact (client-hud-v2-refinery-gives.ts): [value, tone] for the
## "Gives" line of a refinery of `type` in `building_status`, or [] for any
## other building. `status` is `status(index)` ({} when the wire/field is unknown).
static func gives(type: String, mine: bool, building_status: String, status: Dictionary) -> Array:
	if not RefineryRules.is_refinery_type(type):
		return []
	var name: String = YIELD_NAME[RefineryRules.RESOURCE_BY_TYPE[type]]
	var rate := func(boosted: bool) -> Array:
		return ["+%d %s slots per garrisoned field tile" % [RefineryRules.SLOTS_PER_TILE + (RefineryRules.BOOSTER_SLOTS_PER_TILE if boosted else 0), name], ""]
	if not mine or status.is_empty():
		return rate.call(false)
	if building_status == "inactive":
		return ["Nothing · switched off", "warn"]
	if building_status != "active":
		return rate.call(status["boosted"])
	if String(status["needsField"]) != "":
		return [NEEDS_FIELD_TEXT[status["needsField"]], "warn"]
	# A wire status whose field tiles have not streamed in cannot count them yet.
	if not status["working"] or status["fieldTiles"].is_empty():
		return rate.call(status["boosted"])
	var processed: int = status["processedTileKeys"].size()
	if processed == 0:
		return ["Nothing · garrison its %s field" % name, "warn"]
	var per := RefineryRules.SLOTS_PER_TILE + (RefineryRules.BOOSTER_SLOTS_PER_TILE if status["boosted"] else 0)
	return ["+%d %s slots · %d/%d field tiles garrisoned" % [processed * per, name, processed, status["fieldTiles"].size()], ""]
