class_name WldRoadNet
extends RefCounted
## The town road network (client-road-network.ts buildRoadNetwork): inside one
## owner's connected SETTLED land, every non-Settlement town is linked to the
## network by the shortest 8-way path, biggest towns first. Result: tile index
## -> bitmask of arms (bit i = DIRS[i]) with TERMINAL set on a town end of a
## link. Rebuilt only when a town or a settled tile changes (WldMonorail).

const TERMINAL := 256
## north, northeast, east, southeast, south, southwest, west, northwest.
const STEPS: Array[Vector2i] = [Vector2i(0, -1), Vector2i(1, -1), Vector2i(1, 0), Vector2i(1, 1), Vector2i(0, 1), Vector2i(-1, 1), Vector2i(-1, 0), Vector2i(-1, -1)]
const TIER_WEIGHT := {"TOWN": 1, "CITY": 2, "GREAT_CITY": 3, "METROPOLIS": 4}


static func opposite(dir: int) -> int:
	return (dir + 4) % 8


static func arms(mask: int) -> Array[int]:
	var out: Array[int] = []
	for i in 8:
		if mask & (1 << i):
			out.append(i)
	return out


static func is_through(mask: int) -> bool:
	return mask & TERMINAL == 0 and arms(mask).size() == 2


## The tier of a road town (anything above Settlement), else "".
static func town_tier(state: Dictionary) -> String:
	var town: Variant = state.get("town")
	if not (town is Dictionary):
		return ""
	var tier := String(town.get("populationTier", state.get("townPopulationTier", "")))
	return tier if TIER_WEIGHT.has(tier) else ""


static func settled_land(world: WorldData, session: LiveSession, index: int) -> bool:
	if world.terrain[index] != WorldData.TERRAIN_LAND:
		return false
	var state: Dictionary = session.tiles.get(index, {})
	return String(state.get("ownerId", "")) != "" and String(state.get("ownershipState", "")) == "SETTLED"


static func build(session: LiveSession, world: WorldData) -> Dictionary:
	var roads := {}
	var seen := {}
	for start: int in session.town_tiles:
		if seen.has(start) or town_tier(session.tiles.get(start, {})) == "" or not settled_land(world, session, start):
			continue
		var owner_id := String(session.tiles[start].get("ownerId", ""))
		# The owner's connected settled land round this town.
		var component := {}
		var queue: Array[int] = [start]
		var head := 0
		while head < queue.size():
			var at := queue[head]
			head += 1
			if seen.has(at) or not settled_land(world, session, at) or String(session.tiles[at].get("ownerId", "")) != owner_id:
				continue
			seen[at] = true
			component[at] = true
			for step in STEPS:
				queue.append(WorldWrap.index(world, at % world.width + step.x, at / world.width + step.y))
		var towns: Array[int] = []
		for at: int in component:
			if town_tier(session.tiles[at]) != "":
				towns.append(at)
		if towns.size() < 2:
			continue
		towns.sort_custom(func(a: int, b: int) -> bool:
			var wa: int = TIER_WEIGHT[town_tier(session.tiles[a])]
			var wb: int = TIER_WEIGHT[town_tier(session.tiles[b])]
			if wa != wb:
				return wa > wb
			var ya := a / world.width
			var yb := b / world.width
			return ya < yb if ya != yb else a % world.width < b % world.width)
		var linked := {towns[0]: true}
		for i in range(1, towns.size()):
			var path := _path_to_network(world, towns[i], component, linked)
			if path.is_empty():
				continue
			for edge: Array in path:
				_link(roads, edge[0], edge[2], linked.has(edge[0]) or edge[0] == towns[i])
				_link(roads, edge[1], opposite(edge[2]), linked.has(edge[1]) or edge[1] == towns[i])
			linked[towns[i]] = true
	return roads


static func _link(roads: Dictionary, index: int, dir: int, terminal: bool) -> void:
	roads[index] = int(roads.get(index, 0)) | (1 << dir) | (TERMINAL if terminal else 0)


## [[from, to, dir], ...] from `start` to the nearest linked town, through the component.
static func _path_to_network(world: WorldData, start: int, component: Dictionary, linked: Dictionary) -> Array:
	var queue: Array[int] = [start]
	var previous := {start: [-1, -1]}
	var head := 0
	while head < queue.size():
		var at := queue[head]
		head += 1
		if at != start and linked.has(at):
			var path: Array = []
			var cursor := at
			while cursor != start:
				var prev: Array = previous[cursor]
				path.append([prev[0], cursor, prev[1]])
				cursor = prev[0]
			path.reverse()
			return path
		for dir in 8:
			var next := WorldWrap.index(world, at % world.width + STEPS[dir].x, at / world.width + STEPS[dir].y)
			if previous.has(next) or not component.has(next):
				continue
			previous[next] = [at, dir]
			queue.append(next)
	return []
