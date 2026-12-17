class_name OrdersMarchRoute
extends RefCounted
## Every way to march on a deep enemy tile, ranked by real route length
## (client-march-attack-actions.ts marchAttackOptions over
## client-march-route.ts marchRouteStepsFromTarget): a flood out from the
## target over the 8 neighbours on land, plus dock links and our live aether
## bridges, so a flag across water with no crossing is never offered. A tile
## not yet explored counts as passable, as the server routes into the unknown.

const MAX_ROUTE_STEPS := 2 * OrdersState.MARCH_MAX_TILES  # MUSTER_MARCH_MAX_ROUTE_STEPS
const MAX_FLAG_ROWS := 3


## {flags: [{index, distance}] (nearest first, at most 3), new_flag: {index, distance} or {}}.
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
		var next: Array = []
		var cx := current % world.width
		var cy := current / world.width
		for dy in range(-1, 2):
			for dx in range(-1, 2):
				if dx != 0 or dy != 0:
					next.append(posmod(cy + dy, world.height) * world.width + posmod(cx + dx, world.width))
		next.append_array(links.get(current, []))
		for index: int in next:
			if steps.has(index):
				continue
			if session.explored.has(index) and world.terrain[index] != WorldData.TERRAIN_LAND:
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
	return {"flags": flags.slice(0, MAX_FLAG_ROWS), "new_flag": new_flag if can_raise else {}}


## Why there is no way to march here ("" when there is one): marchUnavailableReason.
static func unavailable(state: OrdersState, found: Dictionary) -> String:
	if not Array(found["flags"]).is_empty() or not Dictionary(found["new_flag"]).is_empty():
		return ""
	var count := state.own_flags().size()
	if count >= state.flag_limit():
		return "Muster flags full (%d/%d) and none can march here" % [count, state.flag_limit()]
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
