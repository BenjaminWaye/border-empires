class_name RefineryRules
extends RefCounted
## packages/shared/src/refineries/ (refinery-constants, refinery-types,
## refinery-fields), ported line for line: the constants, deposit fields (the
## 8-connected same-resource component of a tile) and the land reach from a
## town. The evaluation lives in refinery_rules_eval.gd, field choice and the
## local evaluation in refinery_rules_choice.gd.
##
## A rules object reads the map through `lookup(x, y) -> Dictionary` (an empty
## dictionary when the tile is not known; the web's `tiles.get(key)`), so the
## same code runs on the live session and on a test grid. A tile is
## {x, y, terrain ("LAND" | "SEA" | "MOUNTAIN"), resource (""), ownerId,
## ownershipState, town ({populationTier}), economicStructure ({ownerId, type,
## status, refineryField {x, y, assignedAt}})}. Keys are "x,y" strings.

## Land steps from the town within which a field is in reach.
const REACH_LAND_TILES := 10
## Extra slots each processed, garrisoned field tile gives.
const SLOTS_PER_TILE := 2
## Further slots per processed tile while the town has the matching booster.
const BOOSTER_SLOTS_PER_TILE := 1
const MAX_SUPPORT_RING_RADIUS := 2

const TYPE_BY_RESOURCE := {"TITANIUM": "TITANIUM_REFINERY", "UMBRITE": "UMBRITE_REFINERY", "GEMS": "CRYSTAL_REFINERY"}
const BOOSTER_BY_RESOURCE := {"TITANIUM": "TITANIUM_SMELTER", "UMBRITE": "UMBRITE_DISTILLERY", "GEMS": "CRYSTAL_CUTTER"}
const RESOURCE_BY_TYPE := {"TITANIUM_REFINERY": "TITANIUM", "UMBRITE_REFINERY": "UMBRITE", "CRYSTAL_REFINERY": "GEMS"}
const NEIGHBORS := [
	Vector2i(-1, -1), Vector2i(0, -1), Vector2i(1, -1), Vector2i(-1, 0), Vector2i(1, 0), Vector2i(-1, 1), Vector2i(0, 1), Vector2i(1, 1)
]

var lookup: Callable
var width := 640
var height := 320


func _init(read: Callable, world_width := 640, world_height := 320) -> void:
	lookup = read
	width = world_width
	height = world_height


static func is_refinery_type(type: String) -> bool:
	return RESOURCE_BY_TYPE.has(type)


static func is_booster_type(type: String) -> bool:
	return BOOSTER_BY_RESOURCE.values().has(type)


static func is_field_resource(resource: String) -> bool:
	return TYPE_BY_RESOURCE.has(resource)


static func key_of(x: int, y: int) -> String:
	return "%d,%d" % [x, y]


## supportRingRadiusForTier.
static func ring_radius(tier: String) -> int:
	return 2 if tier in ["CITY", "GREAT_CITY", "METROPOLIS"] else 1


func tile_at(x: int, y: int) -> Dictionary:
	return lookup.call(posmod(x, width), posmod(y, height))


func tile_by_key(key: String) -> Dictionary:
	var parts := key.split(",")
	return lookup.call(int(parts[0]), int(parts[1])) if parts.size() == 2 else {}


## refineryNeighborKeys: wrap-aware 8-neighbour keys of (x, y).
func neighbor_keys(x: int, y: int) -> Array:
	var keys: Array = []
	for step: Vector2i in NEIGHBORS:
		keys.append(key_of(posmod(x + step.x, width), posmod(y + step.y, height)))
	return keys


## compareRefineryTiles: smaller tile first, by x then y.
static func tile_before(a: Dictionary, b: Dictionary) -> bool:
	return int(a["x"]) < int(b["x"]) or (int(a["x"]) == int(b["x"]) and int(a["y"]) < int(b["y"]))


static func sort_tiles(list: Array) -> void:
	list.sort_custom(tile_before)


static func held_by(tile: Dictionary, owner: String) -> bool:
	return String(tile.get("ownerId", "")) == owner and String(tile.get("ownershipState", "")) in ["FRONTIER", "SETTLED"]


static func is_settled_of(tile: Dictionary, owner: String) -> bool:
	return String(tile.get("ownerId", "")) == owner and String(tile.get("ownershipState", "")) == "SETTLED"


## supportRingCandidates: [{tile, dx, dy}] for every known tile within `radius` (Chebyshev, wrapped), the centre excluded.
func ring_candidates(x: int, y: int, radius: int) -> Array:
	var out: Array = []
	for dy in range(-radius, radius + 1):
		for dx in range(-radius, radius + 1):
			if dx == 0 and dy == 0:
				continue
			var tile := tile_at(x + dx, y + dy)
			if not tile.is_empty():
				out.append({"tile": tile, "dx": dx, "dy": dy})
	return out


## refineryFieldAt: the field (8-connected same-resource component) holding
## (x, y) as {resource, tiles (ascending), keys, id}; {} when that tile is not
## such a deposit.
func field_at(x: int, y: int, resource: String) -> Dictionary:
	var start := tile_at(x, y)
	if start.is_empty() or String(start.get("resource", "")) != resource:
		return {}
	var keys := {key_of(int(start["x"]), int(start["y"])): true}
	var found: Array = [start]
	var head := 0
	while head < found.size():
		var tile: Dictionary = found[head]
		head += 1
		for key: String in neighbor_keys(int(tile["x"]), int(tile["y"])):
			if keys.has(key):
				continue
			var neighbor := tile_by_key(key)
			if String(neighbor.get("resource", "")) != resource or neighbor.is_empty():
				continue
			keys[key] = true
			found.append(neighbor)
	sort_tiles(found)
	return {"resource": resource, "tiles": found, "keys": keys, "id": key_of(int(found[0]["x"]), int(found[0]["y"]))}


func _passable(tile: Dictionary, owner: String) -> bool:
	return not tile.is_empty() and String(tile.get("terrain", "")) == "LAND" and held_by(tile, owner)


## refineryReachFromTown: land-step distance (key -> steps) from the town tile
## over the owner's FRONTIER/SETTLED land within `reach`; empty when the town
## itself is not passable for the owner.
func reach_from_town(owner: String, town_x: int, town_y: int, reach := REACH_LAND_TILES) -> Dictionary:
	var distances := {}
	var town := tile_at(town_x, town_y)
	if not _passable(town, owner):
		return distances
	var queue: Array = [town]
	distances[key_of(int(town["x"]), int(town["y"]))] = 0
	var head := 0
	while head < queue.size():
		var tile: Dictionary = queue[head]
		head += 1
		var distance := int(distances[key_of(int(tile["x"]), int(tile["y"]))])
		if distance >= reach:
			continue
		for key: String in neighbor_keys(int(tile["x"]), int(tile["y"])):
			if distances.has(key):
				continue
			var neighbor := tile_by_key(key)
			if not _passable(neighbor, owner):
				continue
			distances[key] = distance + 1
			queue.append(neighbor)
	return distances


func reach_from_town_key(owner: String, town_key: String) -> Dictionary:
	var town := tile_by_key(town_key)
	return reach_from_town(owner, int(town["x"]), int(town["y"])) if not town.is_empty() else {}


## refineryFieldLinked: the owner's land joins the town to any tile of the field within reach.
func field_linked(field: Dictionary, reach: Dictionary) -> bool:
	for key: String in field["keys"]:
		if reach.has(key):
			return true
	return false


## refineryReachMemo: reach_from_town_key remembered per town for one pass over unchanged tiles.
func reach_memo(owner: String) -> Callable:
	var by_town := {}
	return func(town_key: String) -> Dictionary:
		if not by_town.has(town_key):
			by_town[town_key] = reach_from_town_key(owner, town_key)
		return by_town[town_key]
