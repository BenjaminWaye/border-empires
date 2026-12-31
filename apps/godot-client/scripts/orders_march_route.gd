class_name OrdersMarchRoute
extends RefCounted
## Every way to march on a deep enemy tile, ranked by real route length
## (client-march-attack-actions.ts marchAttackOptions over
## client-march-route.ts marchRouteStepsFromTarget): a flood out from the
## target over the 8 neighbours on land, plus dock links and our live aether
## bridges, so a flag across water with no crossing is never offered. A tile
## not yet explored is judged by the season's terrain: sea blocks it, as on the
## server's map; a mountain may have been cleared there, so it stays passable.

const MAX_ROUTE_STEPS := 2 * OrdersState.MARCH_MAX_TILES  # MUSTER_MARCH_MAX_ROUTE_STEPS
const MAX_FLAG_ROWS := 3
## The server floods two steps past the cap (muster-march-route-plan.ts), so a sheet never refuses a march it would take.
const SHEET_ROUTE_STEPS := MAX_ROUTE_STEPS + 2


static func _is_sea(world: WorldData, index: int) -> bool:
	return world.terrain[index] in [WorldData.TERRAIN_SEA, WorldData.TERRAIN_COASTAL_SEA]


## Whether we have never seen `index` and the season's terrain is sea there.
static func unseen_sea(session: LiveSession, world: WorldData, index: int) -> bool:
	return session.tile(index).is_empty() and not session.explored.has(index) and _is_sea(world, index)


static func passable(session: LiveSession, world: WorldData, index: int) -> bool:
	var told := String(session.tile(index).get("terrain", ""))
	if told != "":
		return told == "LAND"
	if session.explored.has(index):
		return world.terrain[index] == WorldData.TERRAIN_LAND
	return not _is_sea(world, index)


## The 8 tiles round `index`, then its dock and bridge crossings.
static func _next(world: WorldData, links: Dictionary, index: int) -> Array:
	var next: Array = []
	var cx := index % world.width
	var cy := index / world.width
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			if dx != 0 or dy != 0:
				next.append(posmod(cy + dy, world.height) * world.width + posmod(cx + dx, world.width))
	next.append_array(links.get(index, []))
	return next


## marchRouteSteps: route steps from `origin` to `target`, or -1 with no land
## route within the cap. Run once per sheet: with no route it floods the whole cap.
static func steps_to(session: LiveSession, world: WorldData, bridges: Array, origin: int, target: int) -> int:
	var way := path_to(session, world, bridges, origin, target)
	return way.size() if not way.is_empty() or origin == target else -1


## marchRoutePath: the tiles a march walks from `origin` to `target`, the target included; [] with no land route.
static func path_to(session: LiveSession, world: WorldData, bridges: Array, origin: int, target: int) -> Array:
	if origin == target:
		return []
	var links := _links(session, world, bridges)
	var steps := {target: 0}
	var queue: Array = [target]
	var head := 0
	while head < queue.size():
		var current: int = queue[head]
		head += 1
		var level: int = steps[current] + 1
		for index: int in _next(world, links, current):
			if steps.has(index) or not passable(session, world, index):
				continue
			if index == origin:
				return _trace(world, links, steps, origin, target, level)
			steps[index] = level
			if level < SHEET_ROUTE_STEPS:
				queue.append(index)
	return []


## Each step the neighbour one step closer, nearest the straight line when several are (traceMarchPath on the server).
static func _trace(world: WorldData, links: Dictionary, steps: Dictionary, origin: int, target: int, left: int) -> Array:
	var way: Array = []
	var line := _offset(world, origin, target)
	var at := origin
	while left > 0:
		left -= 1
		var best := -1
		var best_off := 0
		for index: int in _next(world, links, at):
			if int(steps.get(index, -1)) != left:
				continue
			var from := _offset(world, origin, index)
			var off := absi(from.x * line.y - from.y * line.x)
			if best < 0 or off < best_off:
				best = index
				best_off = off
		if best < 0:
			return []
		way.append(best)
		at = best
	return way


static func _offset(world: WorldData, from: int, to: int) -> Vector2i:
	return Vector2i(MarchNotes._delta(from % world.width, to % world.width, world.width), MarchNotes._delta(from / world.width, to / world.width, world.height))


## {flags: [{index, distance}] (nearest first, at most 3), new_flag: {index, distance} or {},
## land_near: with neither, whether land of ours is in straight-line range all the same}.
static func options(session: LiveSession, world: WorldData, state: OrdersState, target: int) -> Dictionary:
	var me := session.self_id
	var can_raise := state.own_flags().size() < state.flag_limit()
	var links := _links(session, world, state.bridges)
	var now := session.now_ms()
	var steps := {target: 0}
	var queue: Array = [target]
	var flags: Array = []
	var new_flag := {}
	var done_at := -1
	var head := 0
	while head < queue.size():
		var current: int = queue[head]
		head += 1
		var level: int = steps[current]
		if done_at >= 0 and level >= done_at:
			break
		for index: int in _next(world, links, current):
			if steps.has(index) or not passable(session, world, index):
				continue
			steps[index] = level + 1
			if level + 1 < MAX_ROUTE_STEPS:
				queue.append(index)
			var tile := session.tile(index)
			if String(tile.get("ownerId", "")) != me or world.terrain[index] != WorldData.TERRAIN_LAND:
				continue
			if state.march_distance(index, target) > OrdersState.MARCH_MAX_TILES or _besieged(state, index, now):
				continue
			var candidate := {"index": index, "distance": level + 1}
			if state.flags.has(index) and String(state.flags[index].get("ownerId", "")) == me:
				flags.append(candidate)
			elif new_flag.is_empty():
				new_flag = candidate
			if done_at < 0 and flags.size() >= MAX_FLAG_ROWS and (not new_flag.is_empty() or not can_raise):
				done_at = level + 1
	flags.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return int(a["distance"]) < int(b["distance"]) or (int(a["distance"]) == int(b["distance"]) and int(a["index"]) < int(b["index"])))
	var offered := new_flag if can_raise else {}
	return {"flags": flags.slice(0, MAX_FLAG_ROWS), "new_flag": offered, "land_near": flags.is_empty() and offered.is_empty() and _land_near(session, world, state, target, now)}


## ownedLandInMarchRange: own land, not under attack, within the straight-line cap, route or not.
static func _land_near(session: LiveSession, world: WorldData, state: OrdersState, target: int, now: float) -> bool:
	var reach := OrdersState.MARCH_MAX_TILES
	for dy in range(-reach, reach + 1):
		for dx in range(-reach, reach + 1):
			var index := posmod(target / world.width + dy, world.height) * world.width + posmod(target % world.width + dx, world.width)
			if String(session.tile(index).get("ownerId", "")) == session.self_id and world.terrain[index] == WorldData.TERRAIN_LAND and not _besieged(state, index, now):
				return true
	return false


## Why there is no way to march here ("" when there is one): marchUnavailableReason.
static func unavailable(state: OrdersState, found: Dictionary) -> String:
	if not Array(found["flags"]).is_empty() or not Dictionary(found["new_flag"]).is_empty():
		return ""
	var count := state.own_flags().size()
	if count >= state.flag_limit():
		return "Muster flags full (%d/%d) and none can march here" % [count, state.flag_limit()]
	# Land in range but water in the way: say that rather than offer a march that would stop.
	if bool(found.get("land_near", false)):
		return MarchTruth.NO_LAND_ROUTE
	return "No muster flag or owned tile within march range (%d tiles)" % OrdersState.MARCH_MAX_TILES


## ownTileSiegeAt: the server refuses to march a flag from a tile under attack.
static func _besieged(state: OrdersState, index: int, now: float) -> bool:
	var hit: Variant = state.incoming.get(index)
	return hit is Dictionary and float(hit.get("resolvesAt", 0)) > now


## Dock pairs and our live aether bridges, both ways (crossingLinks).
static func _links(session: LiveSession, world: WorldData, bridges: Array) -> Dictionary:
	var out := {}
	var meta: Variant = session.init.get("mapMeta", {})
	var pairs: Variant = meta.get("dockPairs", []) if meta is Dictionary else []
	var ends: Array = []
	for pair: Variant in (pairs if pairs is Array else []):
		if pair is Dictionary:
			ends.append([int(pair.get("ax", 0)), int(pair.get("ay", 0)), int(pair.get("bx", 0)), int(pair.get("by", 0))])
	for bridge: Variant in bridges:
		if bridge is Dictionary and String(bridge.get("ownerId", "")) == session.self_id and float(bridge.get("endsAt", 0)) > session.now_ms() and bridge.get("from") is Dictionary and bridge.get("to") is Dictionary:
			ends.append([int(bridge["from"].get("x", 0)), int(bridge["from"].get("y", 0)), int(bridge["to"].get("x", 0)), int(bridge["to"].get("y", 0))])
	for end: Array in ends:
		var a := world.index_of(int(end[0]), int(end[1]))
		var b := world.index_of(int(end[2]), int(end[3]))
		out[a] = out.get(a, []) + [b]
		out[b] = out.get(b, []) + [a]
	return out
