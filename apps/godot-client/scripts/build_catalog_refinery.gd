class_name BuildCatalogRefinery
extends RefCounted
## The refinery field search (client-refineries/refinery-field-options.ts on
## the shared rules of packages/shared/src/refineries/): for a town and a
## refinery type, every field of that resource within REACH land steps of
## the town: eligible (linked to the town by our land and free), taken (another
## of our refineries processes it) or unlinked (in reach over any land only),
## eligible first, then nearest. The same walk as the "Change field" sheet
## (orders_refinery_sheet.gd), here for building one.

const REACH := 10  # REFINERY_REACH_LAND_TILES
const SLOTS_PER_TILE := 2  # REFINERY_SLOTS_PER_TILE
const BOOSTER_SLOTS_PER_TILE := 1  # REFINERY_BOOSTER_SLOTS_PER_TILE
const FIELDS := {"TITANIUM_REFINERY": "TITANIUM", "UMBRITE_REFINERY": "UMBRITE", "CRYSTAL_REFINERY": "GEMS"}
const BOOSTERS := {"TITANIUM_REFINERY": "TITANIUM_SMELTER", "UMBRITE_REFINERY": "UMBRITE_DISTILLERY", "CRYSTAL_REFINERY": "CRYSTAL_CUTTER"}
const NAMES := {"TITANIUM": "Titanium", "UMBRITE": "Umbrite", "GEMS": "Gems"}
const STEPS := [Vector2i(-1, -1), Vector2i(0, -1), Vector2i(1, -1), Vector2i(-1, 0), Vector2i(1, 0), Vector2i(-1, 1), Vector2i(0, 1), Vector2i(1, 1)]

var state: BuildCatalogState
var session: LiveSession
var world: WorldData


func _init(st: BuildCatalogState) -> void:
	state = st
	session = st.session
	world = st.session.world


## refineryPerTileSlots: the refinery's slots per processed tile, plus the booster's while the town has an active one.
func per_tile(type: String, town: int) -> int:
	return SLOTS_PER_TILE + (BOOSTER_SLOTS_PER_TILE if _active_booster(String(BOOSTERS.get(type, "")), town) else 0)


## refineryGivesFact (client-hud-v2-refinery-gives.ts) from the wire status
## (economicStructure.refinery): [value, tone], or [] when `index` holds no refinery.
func gives(index: int) -> Array:
	var works: Variant = session.tile(index).get("economicStructure")
	var type := String(works.get("type", "")) if works is Dictionary else ""
	if not FIELDS.has(type):
		return []
	var resource: String = FIELDS[type]
	var name := "Crystal" if resource == "GEMS" else String(NAMES[resource])
	var boosted := _active_booster(String(BOOSTERS[type]), state.assigned_town(index))
	var rate := ["+%d %s slots per garrisoned field tile" % [SLOTS_PER_TILE + (BOOSTER_SLOTS_PER_TILE if boosted else 0), name], ""]
	var status := String(works.get("status", ""))
	var wire: Variant = works.get("refinery")
	if not _mine(index) or not (wire is Dictionary):
		return ["+%d %s slots per garrisoned field tile" % [SLOTS_PER_TILE, name], ""] if not _mine(index) else rate
	if status == "inactive":
		return ["Nothing · switched off", "warn"]
	if status != "active":
		return rate
	if wire.has("unassigned"):
		return ["Nothing · no field", "warn"]
	if not bool(wire.get("linked", false)):
		return ["Nothing · link broken", "warn"]
	if not wire.has("fieldX"):
		return rate
	var field := _field(world.index_of(int(wire["fieldX"]), int(wire["fieldY"])), resource)
	var processed := field.filter(func(at: int) -> bool: return _mine(at) and String(session.tile(at).get("ownershipState", "")) == "SETTLED").size()
	if processed == 0:
		return ["Nothing · garrison its %s field" % name, "warn"]
	return ["+%d %s slots · %d/%d field tiles garrisoned" % [processed * (SLOTS_PER_TILE + (BOOSTER_SLOTS_PER_TILE if boosted else 0)), name, processed, field.size()], ""]


## {id, anchor, count, garrisoned, distance, status, reason, gain, full, per_tile}, eligible first.
func options(type: String, town: int) -> Array:
	var resource := String(FIELDS.get(type, ""))
	var taken := {}
	for index: int in session.own_structures:
		var other: Variant = session.tile(index).get("economicStructure")
		if not (other is Dictionary) or String(other.get("type", "")) != type or not (other.get("refineryField") is Dictionary):
			continue
		var id := _field_id(world.index_of(int(other["refineryField"].get("x", 0)), int(other["refineryField"].get("y", 0))), resource)
		if id != "":
			taken[id] = index
	var slots := per_tile(type, town)
	var out: Array = []
	var seen := {}
	for held: bool in [true, false]:
		var reach := _reach(town, held)
		var tiles := reach.keys().filter(func(index: int) -> bool: return _resource(index) == resource)
		tiles.sort_custom(func(a: int, b: int) -> bool: return reach[a] < reach[b] or (reach[a] == reach[b] and _before(a, b)))
		for index: int in tiles:
			var id := _field_id(index, resource)
			if seen.has(id):
				continue
			seen[id] = true
			var field := _field(index, resource)
			var garrisoned := field.filter(func(tile: int) -> bool: return _mine(tile) and String(session.tile(tile).get("ownershipState", "")) == "SETTLED").size()
			var option := {"id": id, "anchor": index, "count": field.size(), "garrisoned": garrisoned, "distance": int(reach[index]), "status": "eligible", "reason": "", "gain": garrisoned * slots, "full": field.size() * slots, "per_tile": slots}
			if not held:
				option["status"] = "unlinked"
				option["reason"] = "Not linked: join it to this town with your land within %d tiles" % REACH if field.any(_mine) else "Not linked: claim the field and a land path to it"
			elif taken.has(id):
				option["status"] = "taken"
				option["reason"] = "Processed by your refinery at %s" % _at(taken[id])
			out.append(option)
	var rank := {"eligible": 0, "taken": 1, "unlinked": 2}
	out.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return rank[a["status"]] < rank[b["status"]] or (rank[a["status"]] == rank[b["status"]] and int(a["distance"]) < int(b["distance"])))
	return out


## The field sheet's rows (refinery-choice-sheet.ts): label and slot gain, the field's facts, why not.
func sheet_rows(list: Array) -> Array:
	var out: Array = []
	var slots := func(n: int) -> String: return "+%d slot%s" % [n, "" if n == 1 else "s"]
	for option: Dictionary in list:
		var stat: String = "%s now · %s garrisoned" % [slots.call(option["gain"]), slots.call(option["full"])] if option["full"] > option["gain"] else slots.call(option["gain"])
		var facts := "%d tile%s · %d garrisoned · +%d per garrisoned tile · %d land tiles from the town" % [option["count"], "" if option["count"] == 1 else "s", option["garrisoned"], option["per_tile"], option["distance"]]
		out.append({"label": "Field at %s" % _at(option["anchor"]), "stat": stat, "cost": facts, "disabled": option["status"] != "eligible", "reason": option["reason"], "anchor": option["anchor"]})
	return out


func _mine(index: int) -> bool:
	return String(session.tile(index).get("ownerId", "")) == session.self_id


func _at(index: int) -> String:
	return "(%d, %d)" % [index % world.width, index / world.width]


func _before(a: int, b: int) -> bool:
	return a % world.width < b % world.width or (a % world.width == b % world.width and a / world.width < b / world.width)


func _active_booster(booster: String, town: int) -> bool:
	if booster == "" or town < 0:
		return false
	for entry: Array in state.ring(town, state.ring_radius(state.tier_of(state.tile(town)))):
		var tile := state.tile(entry[0])
		var works: Variant = tile.get("economicStructure")
		if works is Dictionary and String(works.get("type", "")) == booster and String(works.get("status", "")) == "active" and _mine(entry[0]) and String(tile.get("ownershipState", "")) == "SETTLED" and state.assigned_town(entry[0]) == town:
			return true
	return false


func _resource(index: int) -> String:
	var given := String(session.tile(index).get("resource", ""))
	if given != "":
		return given
	var code: int = world.resource[index]
	return String(WorldData.RESOURCE_NAMES[code]).to_upper() if code < WorldData.RESOURCE_NAMES.size() else ""


func _step(index: int, step: Vector2i) -> int:
	return world.index_of(posmod(index % world.width + step.x, world.width), posmod(index / world.width + step.y, world.height))


## Land steps from the town over our held land (`held`) or over any land.
func _reach(town: int, held: bool) -> Dictionary:
	var distances := {town: 0}
	var queue: Array = [town]
	var head := 0
	while head < queue.size():
		var index: int = queue[head]
		head += 1
		if int(distances[index]) >= REACH:
			continue
		for step: Vector2i in STEPS:
			var next := _step(index, step)
			if distances.has(next) or world.terrain[next] != WorldData.TERRAIN_LAND:
				continue
			if held and not (_mine(next) and String(session.tile(next).get("ownershipState", "")) in ["FRONTIER", "SETTLED"]):
				continue
			distances[next] = int(distances[index]) + 1
			queue.append(next)
	return distances


## refineryFieldAt: the 8-connected deposit tiles of one resource.
func _field(index: int, resource: String) -> Array:
	var found: Array = [index]
	var keys := {index: true}
	var head := 0
	while head < found.size():
		var tile: int = found[head]
		head += 1
		for step: Vector2i in STEPS:
			var next := _step(tile, step)
			if not keys.has(next) and _resource(next) == resource:
				keys[next] = true
				found.append(next)
	return found


## A field's id: its lowest tile (x, then y).
func _field_id(index: int, resource: String) -> String:
	if _resource(index) != resource:
		return ""
	var best := -1
	for tile: int in _field(index, resource):
		if best < 0 or _before(tile, best):
			best = tile
	return _at(best)
