class_name BldyDistrict
extends RefCounted
## M56: the district's service links, buildDistrictNetwork
## (client-town-district/district-network.ts) and district-catalog.ts. Every
## settled, visible district building (or Great Project) with a support anchor
## runs a line to its town: from a socket on the building through the tile
## corridors the owner holds to the town's port; where no corridor is free
## (a fort, an AFC, a wonder or a project in the way) the line is buried.
## Edges: {id, townKey, from, to (Vector2, tile units, wrapped), active,
## buried, traceable}. Pure over the session; the drawing is bldy_links.gd.

const PORT_RADIUS := 0.341  # DISTRICT_PORT_RADIUS
const BUILDINGS := [
	"MANUFACTORY", "INCUBATION_ENGINE", "CENSUS_HALL", "CLEARING_HOUSE", "TRADE_NEXUS",
	"ANCILLARY_DEPOT", "NEURAL_WORKS", "ANCILLARY_FACTORY", "RESERVE_LATTICE", "VIVARIUM",
	"TITANIUM_WORKS", "HIGH_YIELD_TITANIUM_WORKS", "UMBRITE_WORKS", "HIGH_YIELD_UMBRITE_WORKS",
	"AETHER_CONDENSER", "HIGH_YIELD_AETHER_CONDENSER", "TITANIUM_WEAPONS_FACTORY", "UMBRITE_WEAPONS_FACTORY",
	"IMPERIAL_EXCHANGE_PART_1", "IMPERIAL_EXCHANGE_PART_2", "IMPERIAL_EXCHANGE_PART_3",
	"SOVEREIGN_SIEGE_ENGINE_PART_1", "SOVEREIGN_SIEGE_ENGINE_PART_2", "SOVEREIGN_SIEGE_ENGINE_PART_3",
	"AEGIS_DOME_PART_1", "AEGIS_DOME_PART_2", "AEGIS_DOME_PART_3",
	"ASTRAL_DOCK_PART_1", "ASTRAL_DOCK_PART_2", "ASTRAL_DOCK_PART_3",
	"CENSUS_DIRECTORATE_PART_1", "CENSUS_DIRECTORATE_PART_2", "CENSUS_DIRECTORATE_PART_3",
	"TITANIUM_LEVY_PART_1", "TITANIUM_LEVY_PART_2", "TITANIUM_LEVY_PART_3",
	"HYDROWORKS", "MINISTRY_HALL", "FARM_PLOT", "HYDROGARDEN_PLOT",
	"TITANIUM_REFINERY", "UMBRITE_REFINERY", "CRYSTAL_REFINERY", "TITANIUM_SMELTER", "UMBRITE_DISTILLERY", "CRYSTAL_CUTTER",
	"RESONANCE_GRID", "SKY_DOCK", "AMBARIC_TRANSFORMER", "WEAPONS_WORKSHOP"
]
const PROJECTS := ["IMPERIAL_EXCHANGE", "SOVEREIGN_SIEGE_ENGINE", "AEGIS_DOME", "ASTRAL_DOCK", "CENSUS_DIRECTORATE", "TITANIUM_LEVY"]
const CORRIDOR_STEPS := [Vector2(0, -1), Vector2(-1, 0), Vector2(1, 0), Vector2(0, 1)]

var session: LiveSession
var world: WorldData
var _size: Vector2
## Tile index -> its state, memoised for one build.
var _dormant := {}


func _init(live: LiveSession, world_data: WorldData = null) -> void:
	session = live
	world = world_data if world_data != null else live.world
	_size = Vector2(world.width, world.height)


static func is_district_type(type: String) -> bool:
	return type in BUILDINGS or type in PROJECTS


static func is_project(type: String) -> bool:
	return type in PROJECTS


## districtRecord: the tile's economic structure when it is a district building or project.
static func record_of(state: Dictionary) -> Dictionary:
	var record: Variant = state.get("economicStructure")
	return record if record is Dictionary and is_district_type(String(record.get("type", ""))) else {}


func _state(x: int, y: int) -> Dictionary:
	return session.tile(world.index_of(posmod(x, world.width), posmod(y, world.height)))


## visibilityAt == "visible": a tile we know and see now.
func _visible(x: int, y: int) -> bool:
	var state := _state(x, y)
	return not state.is_empty() and String(state.get("visibilityState", "")) != "FOG"


static func tier_of(state: Dictionary) -> String:
	if state.get("town") is Dictionary:
		return String(state["town"].get("populationTier", state.get("townPopulationTier", "SETTLEMENT")))
	if state.has("townType") or state.has("townName"):
		return String(state.get("townPopulationTier", "SETTLEMENT"))
	return ""


## districtOperational: active, not dormant, not disabled for a while.
func operational(state: Dictionary, index: int) -> bool:
	var record := record_of(state)
	return String(record.get("status", "")) == "active" and not _dormant.has("%d,%d:economicStructure" % [index % world.width, index / world.width]) \
		and float(record.get("disabledUntil", 0)) <= session.now_ms()


func _toroid(from: int, to: int, size: int) -> int:
	return int(WorldWrap.delta(Vector2(from, 0), Vector2(to, 0), Vector2(size, size)).x)


## corridorAllowed: the boundary between two junctions must border visible,
## passable ground, none of it another player's, a project, an AFC or a wonder,
## and at least one side must be the town owner's land.
func _corridor_allowed(town: Vector2i, owner: String, from: Vector2, to: Vector2) -> bool:
	var mid := (from + to) / 2.0
	var samples: Array = [Vector2(mid.x - 0.5, mid.y), Vector2(mid.x + 0.5, mid.y)] if from.x == to.x else [Vector2(mid.x, mid.y - 0.5), Vector2(mid.x, mid.y + 0.5)]
	var supported := false
	for sample: Vector2 in samples:
		var x := posmod(town.x + int(floor(sample.x)), world.width)
		var y := posmod(town.y + int(floor(sample.y)), world.height)
		var state := _state(x, y)
		if not _visible(x, y) or world.terrain[world.index_of(x, y)] == WorldData.TERRAIN_MOUNTAIN:
			return false
		var other := String(state.get("ownerId", ""))
		if other != "" and other != owner:
			return false
		if is_project(String(state.get("economicStructure", {}).get("type", "")) if state.get("economicStructure") is Dictionary else "") or state.get("afc") is Dictionary or state.get("naturalWonder") is Dictionary:
			return false
		if world.terrain[world.index_of(x, y)] == WorldData.TERRAIN_LAND and other == owner:
			supported = true
	return supported


## corridorRoute: the shortest run of junction steps from `start` to `target` inside the ring (at most 36 visited).
func _route(town: Vector2i, owner: String, start: Vector2, target: Vector2, radius: int) -> Array:
	var queue: Array = [[start]]
	var seen := {_id(start): true}
	var head := 0
	while head < queue.size() and head < 36:
		var path: Array = queue[head]
		head += 1
		var at: Vector2 = path[path.size() - 1]
		if at == target:
			return path
		for step: Vector2 in CORRIDOR_STEPS:
			var next := at + step
			if absf(next.x) > radius + 0.5 or absf(next.y) > radius + 0.5 or seen.has(_id(next)):
				continue
			if not _corridor_allowed(town, owner, at, next):
				continue
			seen[_id(next)] = true
			queue.append(path + [next])
	return []


func _id(p: Vector2) -> String:
	return "%s,%s" % [p.x, p.y]


## buildDistrictNetwork over the district tiles `candidates` (indexes).
func build(candidates: Array) -> Array:
	_dormant.clear()
	for entry: Variant in session.player.get("dormantStructures", []):
		if entry is Dictionary:
			_dormant[String(entry.get("key", ""))] = true
	var edges := {}
	for index: int in candidates:
		var tile := session.tile(index)
		var record := record_of(tile)
		var anchor: Variant = record.get("supportAnchor")
		var x := index % world.width
		var y := index / world.width
		if record.is_empty() or not (anchor is Dictionary) or world.terrain[index] != WorldData.TERRAIN_LAND or String(tile.get("ownershipState", "")) != "SETTLED" or not _visible(x, y):
			continue
		var ax := posmod(int(anchor.get("x", 0)), world.width)
		var ay := posmod(int(anchor.get("y", 0)), world.height)
		var town := _state(ax, ay)
		var tier := tier_of(town)
		var owner := String(tile.get("ownerId", ""))
		if town.is_empty() or tier == "" or String(town.get("ownerId", "")) != owner or String(record.get("ownerId", "")) != owner or String(town.get("ownershipState", "")) != "SETTLED":
			continue
		if tier == "SETTLEMENT" or not _visible(ax, ay):
			continue
		var dx := _toroid(ax, x, world.width)
		var dy := _toroid(ay, y, world.height)
		var radius := RefineryRules.ring_radius(tier)
		if (dx == 0 and dy == 0) or maxi(absi(dx), absi(dy)) > radius:
			continue
		var sx := signi(dx) if dx != 0 else 1
		var sy := signi(dy) if dy != 0 else 1
		var length := Vector2(signi(dx), signi(dy)).length()
		var socket := Vector2(dx - signi(dx) * PORT_RADIUS / length, dy - signi(dy) * PORT_RADIUS / length)
		var start := Vector2(dx - sx * 0.5 if dx != 0 else 0.5, dy - sy * 0.5 if dy != 0 else 0.5)
		var root := Vector2(sx * 0.5, sy * 0.5)
		var active := operational(tile, index)
		var town_radius := 0.36 if tier == "TOWN" else (0.4 if tier == "CITY" else 0.427)
		var port := Vector2(sx * town_radius, 0) if absi(dx) >= absi(dy) else Vector2(0, sy * town_radius)
		var ctx := {"town": Vector2i(ax, ay), "key": "%d,%d" % [ax, ay], "active": active, "edges": edges}
		var route := _route(Vector2i(ax, ay), owner, start, root, radius)
		var blocked := tile.get("fort") is Dictionary or tile.get("afc") is Dictionary or tile.get("naturalWonder") is Dictionary or is_project(String(record.get("type", "")))
		if route.is_empty() or blocked:
			_add(ctx, socket, port, true)
			continue
		if dx == 0 or dy == 0:
			var turn := Vector2(0, start.y) if dx == 0 else Vector2(start.x, 0)
			_add(ctx, socket, turn)
			_add(ctx, turn, start)
		else:
			_add(ctx, socket, start)
		for i in range(1, route.size()):
			_add(ctx, route[i - 1], route[i])
		var turn_root := Vector2(root.x, 0) if absi(dx) >= absi(dy) else Vector2(0, root.y)
		_add(ctx, root, turn_root)
		_add(ctx, turn_root, port)
	var out: Array = edges.values()
	out.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return String(a["id"]) < String(b["id"]))
	return out


func _world_point(town: Vector2i, p: Vector2) -> Vector2:
	return Vector2(fposmod(town.x + 0.5 + p.x, world.width), fposmod(town.y + 0.5 + p.y, world.height))


func _add(ctx: Dictionary, a: Vector2, b: Vector2, buried := false) -> void:
	if a == b:
		return
	var town: Vector2i = ctx["town"]
	var from := _world_point(town, a)
	var to := _world_point(town, b)
	var ends := PackedStringArray(["%.4f,%.4f" % [from.x, from.y], "%.4f,%.4f" % [to.x, to.y]])
	ends.sort()
	var id := "%s:%s:%s" % [ctx["key"], ends[0], ends[1]]
	var edges: Dictionary = ctx["edges"]
	var previous: Variant = edges.get(id)
	var traceable := true
	for n in 9:
		var t := float(n) / 8.0
		if not _visible(int(floor(town.x + 0.5 + a.x + (b.x - a.x) * t)), int(floor(town.y + 0.5 + a.y + (b.y - a.y) * t))):
			traceable = false
	edges[id] = {"id": id, "townKey": ctx["key"], "from": from, "to": to, "active": bool(ctx["active"]) or (previous is Dictionary and bool(previous["active"])), "buried": buried, "traceable": traceable}
