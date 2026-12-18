class_name BldySupply
extends RefCounted
## M56: a town refinery's supply line (client-refineries/refinery-scene.ts):
## a linked refinery continues the district service line from its port to the
## nearest tile of its field over its owner's land, and a working refinery's
## goods ride it (bldy_goods.gd). A broken link or a refinery without a field
## gets no line. The 2D canvas twin is not needed here.

## A supply path never needs more steps than the ring offset plus the town's reach.
const MAX_PATH_STEPS := RefineryRules.REACH_LAND_TILES + RefineryRules.MAX_SUPPORT_RING_RADIUS + 2


## refinerySupplySteps: tile steps from the refinery to the nearest tile of its
## field over the owner's land (town tiles are not crossed). Among the shortest
## routes it takes the one heading most directly at the field; a straight line
## to the nearest field tile when no route exists. -> Array of Vector2i (unwrapped).
static func steps(rules: RefineryRules, status: Dictionary) -> Array:
	var fields: Array = status["fieldTiles"]
	if fields.is_empty():
		return []
	var size := Vector2(rules.width, rules.height)
	var start := Vector2i(int(status["x"]), int(status["y"]))
	var target := start
	var target_distance := INF
	for field: Dictionary in fields:
		var delta := WorldWrap.delta(Vector2(start), Vector2(int(field["x"]), int(field["y"])), size)
		if delta.length() < target_distance:
			target_distance = delta.length()
			target = start + Vector2i(delta)
	# Land steps to the field from every tile near it (multi-source search from the field tiles).
	var depth_of := {}
	var queue: Array = []
	for field: Dictionary in fields:
		depth_of[RefineryRules.key_of(int(field["x"]), int(field["y"]))] = 0
		queue.append(Vector2i(int(field["x"]), int(field["y"])))
	var head := 0
	var key: String = status["key"]
	while head < queue.size() and not depth_of.has(key):
		var at: Vector2i = queue[head]
		head += 1
		var depth: int = depth_of[RefineryRules.key_of(at.x, at.y)]
		if depth >= MAX_PATH_STEPS:
			continue
		for step: Vector2i in RefineryRules.NEIGHBORS:
			var next := Vector2i(posmod(at.x + step.x, rules.width), posmod(at.y + step.y, rules.height))
			var next_key := RefineryRules.key_of(next.x, next.y)
			if depth_of.has(next_key):
				continue
			var tile := rules.tile_at(next.x, next.y)
			if next_key != key and (tile.is_empty() or String(tile.get("terrain", "")) != "LAND" or not RefineryRules.held_by(tile, String(status["ownerId"])) or tile.get("town") is Dictionary):
				continue
			depth_of[next_key] = depth + 1
			queue.append(next)
	if not depth_of.has(key):
		return [start, target]
	# Walk down the step counts from the refinery, preferring the step nearest the target.
	var route: Array = [start]
	var here := start
	var remaining: int = depth_of[key]
	while remaining > 0:
		var best := Vector2i.ZERO
		var best_score := INF
		var found := false
		for step: Vector2i in RefineryRules.NEIGHBORS:
			var next := here + step
			if int(depth_of.get(RefineryRules.key_of(posmod(next.x, rules.width), posmod(next.y, rules.height)), -1)) != remaining - 1:
				continue
			var score := Vector2(target - next).length()
			if score < best_score:
				best_score = score
				best = next
				found = true
		if not found:
			break
		route.append(best)
		here = best
		remaining -= 1
	return route


## refinerySupplyPoints: tile steps to world points (unwrapped, tile units),
## straight runs merged, starting at the refinery model's port and ending in
## the field tile's centre.
static func points(step_list: Array) -> Array:
	if step_list.size() < 2:
		return []
	var corners: Array = [step_list[0]]
	for i in range(1, step_list.size() - 1):
		var a: Vector2i = step_list[i - 1]
		var b: Vector2i = step_list[i]
		var c: Vector2i = step_list[i + 1]
		if b.x - a.x != c.x - b.x or b.y - a.y != c.y - b.y:
			corners.append(b)
	corners.append(step_list[step_list.size() - 1])
	var out: Array = []
	for corner: Vector2i in corners:
		out.append(Vector2(corner) + Vector2(0.5, 0.5))
	var length: float = (out[1] - out[0]).length()
	out[0] = out[0] + (out[1] - out[0]) / (length if length > 0.0 else 1.0) * BldyDistrict.PORT_RADIUS
	return out


## buildRefineryScene (paths and edges): for each own refinery status with a
## linked field, {paths: [{key, townKey, resource, points, working}], edges}.
## `traceable` says whether a segment lies on visible ground.
static func scene(rules: RefineryRules, statuses: Array, traceable: Callable) -> Dictionary:
	var paths: Array = []
	var edges: Array = []
	for status: Dictionary in statuses:
		if not status["linked"] or status["fieldTiles"].is_empty():
			continue
		var line := points(steps(rules, status))
		if line.size() < 2:
			continue
		var town_key: String = status["townKey"] if String(status["townKey"]) != "" else String(status["key"])
		paths.append({"key": status["key"], "townKey": town_key, "resource": status["resource"], "points": line, "working": status["working"]})
		for i in range(1, line.size()):
			var from := Vector2(fposmod(line[i - 1].x, rules.width), fposmod(line[i - 1].y, rules.height))
			var to := Vector2(fposmod(line[i].x, rules.width), fposmod(line[i].y, rules.height))
			edges.append({"id": "refinery:%s:%d" % [status["key"], i], "townKey": town_key, "from": from, "to": to, "active": status["working"], "buried": false, "traceable": traceable.call(line[i - 1], line[i])})
	return {"paths": paths, "edges": edges}
