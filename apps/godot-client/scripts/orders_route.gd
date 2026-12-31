class_name OrdersRoute
extends RefCounted
## The Expand To route, as the web plans it: an A* over (tile, heading) from
## every tile we own to the target, through neutral land (EXPAND legs, timed
## by their claim) and enemy land (ATTACK legs, one combat lock each), with
## dock-pair crossings to the far dock's landing ground seeded up front.
## Ground we have never seen counts as neutral land. Port of planWaypoint in
## packages/shared/src/waypoint-planner/waypoint-planner.ts (+ -types.ts) and
## dockLandingGroundCoords in packages/shared/src/dock-landing/dock-landing.ts.
## Tiles are world indices; steps are {origin, target, action, durationMs,
## manpowerCost, viaDock}.

const FRONTIER_CLAIM_MS := 7500.0
const COMBAT_LOCK_MS := 15000.0
const TURN_PENALTY_MS := 1.0
const ENCIRCLEMENT_DECAY_MS := 60000.0
const EXPAND_COST := 10
const EXPAND_FREE_DISTANCE := 3
const EXPAND_PER_TILE := 5
const ATTACK_MUSTER := {"": 60, "PALISADE": 150, "FORT": 300, "TITANIUM_BASTION": 480, "THUNDER_BASTION": 960}
## The web stops after 200,000 expanded states. GDScript is far slower, so
## this budget is lower (listed under "Differs from web").
const MAX_EXPANDED := 40000
const NO_DIR := -1
const NEIGHBORS: Array[Vector2i] = [
	Vector2i(-1, -1), Vector2i(0, -1), Vector2i(1, -1),
	Vector2i(-1, 0), Vector2i(1, 0),
	Vector2i(-1, 1), Vector2i(0, 1), Vector2i(1, 1),
]
const CARDINALS: Array[Vector2i] = [Vector2i(0, -1), Vector2i(1, 0), Vector2i(0, 1), Vector2i(-1, 0)]
const DIR_CODES := 9

var session: LiveSession
var world: WorldData
var _me := ""
var _now := 0.0
var _allies := {}
var _truced := {}
var _expand_only := false
var _target := -1
var _sea_only := false
## Why the last plan found no route ("" when it did); "CAPPED" when the search gave up before it could tell.
var last_block := ""
## What the tile panel says for each; other blocks show no row.
const NO_ROUTE := {"NO_PATH": "No way there by land", "CAPPED": "No way found from your land"}
var _reach_gated := false
# Min-heap of (f-score, state).
var _heap_score := PackedFloat64Array()
var _heap_node := PackedInt64Array()


func _init(live: LiveSession, world_data: WorldData) -> void:
	session = live
	world = world_data


## planWaypoint: {target, steps, reachable, blockReason, expandCount,
## attackCount, totalManpower, totalDurationMs}.
func plan(target: int) -> Dictionary:
	_target = target
	last_block = ""
	_sea_only = false
	var found := _plan(target)
	# A mountain can have been cleared since the season began, so ground behind one still gets its route.
	if last_block == "NO_PATH":
		last_block = ""
		_sea_only = true
		found = _plan(target)
	return found


func _plan(target: int) -> Dictionary:
	_me = session.self_id
	_now = session.now_ms()
	_allies = {}
	for id: Variant in session.social.get("allies", []):
		_allies[String(id)] = true
	_truced = {}
	for truce: Variant in session.social.get("activeTruces", []):
		if truce is Dictionary and not (truce.has("endsAt") and float(truce["endsAt"]) > 0.0 and float(truce["endsAt"]) < _now):
			_truced[String(truce.get("otherPlayerId", ""))] = true
	if _me == "" or target < 0:
		return _blocked(target, "NO_OWNED_TERRITORY")
	var goal: Dictionary = _known(target)
	if not goal.is_empty():
		if _terrain(target) != "LAND":
			return _blocked(target, "TARGET_BARRIER")
		var owner := String(goal.get("ownerId", ""))
		if owner == _me:
			return _blocked(target, "TARGET_OWN")
		if owner != "" and _allies.has(owner):
			return _blocked(target, "TARGET_ALLIED")
		if owner != "" and _truced.has(owner):
			return _blocked(target, "TARGET_TRUCED")
	_expand_only = _classify(target)[0] == "NEUTRAL"
	_reach_gated = not session.reach.is_empty()
	var sources := PackedInt32Array()
	var pre_owned := {}
	for index: int in session.tiles:
		var tile: Dictionary = session.tiles[index]
		if String(tile.get("ownerId", "")) != _me or _terrain(index) != "LAND" or _cut_off(tile):
			continue
		sources.append(index)
		pre_owned[index] = true
	if sources.is_empty():
		return _blocked(target, "NO_OWNED_TERRITORY")
	var g := {}
	var came := {}
	var via_dock := {}
	_heap_score.clear()
	_heap_node.clear()
	for source in sources:
		g[source * DIR_CODES] = 0.0
		_push(_h(source, target), source * DIR_CODES)
	# Dock-pair jumps are seeded from g = 0, so h() stays admissible.
	var links := _dock_links()
	for source in sources:
		for landing: int in links.get(source, []):
			var kind: Array = _passable(landing)
			if kind.is_empty():
				continue
			var tentative: float = 0.0 if kind[0] == "OWN" else kind[1]
			var landed := landing * DIR_CODES
			if tentative >= float(g.get(landed, INF)):
				continue
			g[landed] = tentative
			came[landed] = source * DIR_CODES
			via_dock[landed] = true
			_push(tentative + _h(landing, target), landed)
	var expanded := 0
	var goal_state := -1
	while not _heap_score.is_empty() and expanded < MAX_EXPANDED:
		var popped := _pop()
		var current_state := int(popped[1])
		var current := current_state / DIR_CODES
		var current_g: float = g.get(current_state, INF)
		if float(popped[0]) > current_g + _h(current, target):
			continue
		if current == target:
			goal_state = current_state
			break
		expanded += 1
		var code := current_state % DIR_CODES
		var parent_dir := NO_DIR if code == 0 else code - 1
		var cx := current % world.width
		var cy := current / world.width
		for dir in NEIGHBORS.size():
			var near := _wrap(cx + NEIGHBORS[dir].x, cy + NEIGHBORS[dir].y)
			var kind: Array = _passable(near)
			if kind.is_empty():
				continue
			var cost: float = 0.0 if kind[0] == "OWN" else kind[1]
			var turn := 0.0 if parent_dir == NO_DIR or parent_dir == dir else TURN_PENALTY_MS
			var tentative := current_g + cost + turn
			var near_state := near * DIR_CODES + dir + 1
			if tentative >= float(g.get(near_state, INF)):
				continue
			g[near_state] = tentative
			came[near_state] = current_state
			via_dock.erase(near_state)
			_push(tentative + _h(near, target), near_state)
	if goal_state < 0:
		return _blocked(target, "NO_PATH" if expanded < MAX_EXPANDED else "CAPPED")
	var path_states: Array[int] = []
	var cursor := goal_state
	while true:
		path_states.push_front(cursor)
		if pre_owned.has(cursor / DIR_CODES) or not came.has(cursor):
			break
		cursor = came[cursor]
	if path_states.size() < 2:
		return _blocked(target, "NO_PATH")
	var steps: Array = []
	var out := {"target": target, "steps": steps, "reachable": true, "expandCount": 0, "attackCount": 0, "totalManpower": 0, "totalDurationMs": 0.0}
	for i in range(1, path_states.size()):
		var prev := path_states[i - 1] / DIR_CODES
		var next := path_states[i] / DIR_CODES
		var kind: Array = _classify(next)
		if kind[0] == "OWN" or kind[0] == "IMPASSABLE":
			continue
		var action := "ATTACK" if kind[0] == "ENEMY" else "EXPAND"
		var dock := via_dock.has(path_states[i])
		var manpower := muster_for(next) if action == "ATTACK" else (EXPAND_COST if dock else expand_cost(next, prev))
		var step := {"origin": prev, "target": next, "action": action, "durationMs": kind[1], "manpowerCost": manpower, "viaDock": dock}
		if action == "ATTACK":
			step["ownerId"] = String(session.tile(next).get("ownerId", ""))
		steps.append(step)
		if _known(next).is_empty():
			out["unexploredCount"] = int(out.get("unexploredCount", 0)) + 1
		out["totalManpower"] = int(out["totalManpower"]) + manpower
		out["totalDurationMs"] = float(out["totalDurationMs"]) + float(kind[1])
		if action == "ATTACK":
			out["attackCount"] = int(out["attackCount"]) + 1
			if not out.has("firstAttackFromExistingFrontier"):
				out["firstAttackFromExistingFrontier"] = pre_owned.has(prev)
		else:
			out["expandCount"] = int(out["expandCount"]) + 1
	return out


## wireStepsForPlan: what WAYPOINT_ENQUEUE carries so the server can replay
## the route while we are offline.
func wire_steps(route: Dictionary) -> Array:
	var out: Array = []
	for step: Dictionary in route.get("steps", []):
		var wire := {"origin": _xy(int(step["origin"])), "target": _xy(int(step["target"])), "action": step["action"]}
		if String(step.get("ownerId", "")) != "":
			wire["ownerId"] = step["ownerId"]
		out.append(wire)
	return out


## WAYPOINT_ENQUEUE fields for Expand To on `index`, with the planned steps
## (waypointEnqueueWirePayload). `route`: the plan the player said yes to, so
## the order holds exactly what the prompt showed. `queued`: the entry this
## replaces; its chase and commitment carry over.
func enqueue_fields(index: int, route := {}, queued := {}) -> Dictionary:
	if route.is_empty():
		route = plan(index)
	var fields := {"x": index % world.width, "y": index / world.width, "plannedAt": maxf(session.now_ms(), float(queued.get("plannedAt", 0)) + 1.0)}
	for kept: String in ["trackBarbarian", "commitManpower"]:
		if queued.has(kept):
			fields[kept] = queued[kept]
	# Always sent, even none: without steps the server would take a guess at the
	# target itself, attack included.
	fields["steps"] = wire_steps(route).slice(0, 256)
	if bool(route.get("reachable", false)) and int(route.get("totalManpower", 0)) > 0:
		fields["quotedManpower"] = int(route["totalManpower"])
	return fields


## requiredMusterForTarget: the attack's manpower, by the fort defending it.
func muster_for(index: int) -> int:
	var fort: Variant = session.tile(index).get("fort")
	var variant := ""
	if fort is Dictionary:
		if String(fort.get("status", "")) == "active":
			variant = String(fort.get("variant", ""))
		elif String(fort.get("status", "")) == "under_construction":
			variant = String(fort.get("upgradingFrom", ""))
	var mult := float(fort.get("attackCommitmentMult", 1.0)) if fort is Dictionary and variant != "" else 1.0
	return maxi(1, int(ceil(float(ATTACK_MUSTER.get(variant, 60)) * mult)))


## expandManpowerCostForClaim: the base price within 3 tiles of a home
## anchor, +5 a tile beyond; a step that is not a neighbour pays the base.
func expand_cost(index: int, from := -1) -> int:
	if from >= 0 and _distance(from, index) > 1:
		return EXPAND_COST
	var anchors: Variant = session.player.get("expandPriceAnchors")
	if not (anchors is Array) or anchors.is_empty():
		return EXPAND_COST
	var best := 1 << 30
	for anchor: Variant in anchors:
		if anchor is Dictionary and anchor.has("x") and anchor.has("y"):
			best = mini(best, _distance(index, world.index_of(int(anchor["x"]), int(anchor["y"]))))
	if best <= EXPAND_FREE_DISTANCE:
		return EXPAND_COST
	var mult := clampf(float(session.player.get("expandDistanceCostMult", 1.0)), 0.0, 1.0)
	return EXPAND_COST + int(floor((best - EXPAND_FREE_DISTANCE) * EXPAND_PER_TILE * mult))


func _blocked(target: int, reason: String) -> Dictionary:
	last_block = reason
	return {"target": target, "steps": [], "reachable": false, "blockReason": reason, "expandCount": 0, "attackCount": 0, "totalManpower": 0, "totalDurationMs": 0.0}


## The tile as we know it: the server's record, or bare ground we have seen;
## empty for ground never explored.
func _known(index: int) -> Dictionary:
	if session.tiles.has(index):
		return session.tiles[index]
	if session.explored.has(index):
		return {"explored": true}
	return {}


func _terrain(index: int) -> String:
	var tile: Dictionary = session.tiles.get(index, {})
	if tile.has("terrain"):
		return String(tile["terrain"])
	match world.terrain[index]:
		WorldData.TERRAIN_LAND: return "LAND"
		WorldData.TERRAIN_MOUNTAIN: return "MOUNTAIN"
		WorldData.TERRAIN_COASTAL_SEA: return "COASTAL_SEA"
	return "SEA"


## Known terrain only: ground never explored is undefined, as on the web.
func _known_terrain(index: int) -> String:
	return _terrain(index) if session.tiles.has(index) or session.explored.has(index) else ""


func _unexplored_blocks(index: int) -> bool:
	return OrdersMarchRoute._is_sea(world, index) if _sea_only else world.terrain[index] != WorldData.TERRAIN_LAND


func _cut_off(tile: Dictionary) -> bool:
	if String(tile.get("ownershipState", "")) != "FRONTIER" or String(tile.get("frontierDecayKind", "")) != "ENCIRCLEMENT":
		return false
	if not tile.has("frontierDecayAt"):
		return false
	var left := float(tile["frontierDecayAt"]) - _now
	return left > 0.0 and left <= ENCIRCLEMENT_DECAY_MS


func _claim_ms(index: int) -> float:
	return FRONTIER_CLAIM_MS * (1.5 if world.is_forest(index) or world.hills[index] == 1 else 1.0)


## classifyForSearch: [kind, durationMs].
func _classify(index: int) -> Array:
	var tile := _known(index)
	if tile.is_empty():
		# No line is planned over unexplored sea or mountains, as for marches: its price then jumps far less. The target itself
		# is never judged, so this gives nothing away (unexploredBlockedAt, waypoint-planner-types.ts).
		if index != _target and _unexplored_blocks(index):
			return ["IMPASSABLE", 0.0]
		return ["NEUTRAL", _claim_ms(index)]
	if _terrain(index) != "LAND":
		return ["IMPASSABLE", 0.0]
	var owner := String(tile.get("ownerId", ""))
	if owner == _me:
		return ["IMPASSABLE", 0.0] if _cut_off(tile) else ["OWN", 0.0]
	if owner == "":
		return ["NEUTRAL", _claim_ms(index)]
	if _allies.has(owner) or _truced.has(owner):
		return ["IMPASSABLE", 0.0]
	return ["ENEMY", COMBAT_LOCK_MS]


## classifyIfPassable: empty when the tile can't be entered; neutral ground
## outside our reach is closed unless the whole chain only expands.
func _passable(index: int) -> Array:
	var kind := _classify(index)
	if kind[0] == "IMPASSABLE":
		return []
	if kind[0] == "NEUTRAL" and _reach_gated and not _expand_only and not session.reach.has("%d,%d" % [index % world.width, index / world.width]):
		return []
	return kind


## dockPairLinks: each dock end jumps to the far dock's landing ground.
func _dock_links() -> Dictionary:
	var out := {}
	var meta: Variant = session.init.get("mapMeta", {})
	var pairs: Variant = meta.get("dockPairs", []) if meta is Dictionary else []
	if not (pairs is Array):
		return out
	for pair: Variant in pairs:
		if not (pair is Dictionary):
			continue
		var a := _wrap(int(pair.get("ax", 0)), int(pair.get("ay", 0)))
		var b := _wrap(int(pair.get("bx", 0)), int(pair.get("by", 0)))
		out[a] = out.get(a, []) + _landing(b)
		out[b] = out.get(b, []) + _landing(a)
	return out


## dockLandingGroundCoords: the dock, then coastal non-water ground within
## one tile of it.
func _landing(dock: int) -> Array:
	var out: Array = [dock]
	var x := dock % world.width
	var y := dock / world.width
	for dy in range(-1, 2):
		for dx in range(-1, 2):
			if dx == 0 and dy == 0:
				continue
			var near := _wrap(x + dx, y + dy)
			if _coastal(near):
				out.append(near)
	return out


func _coastal(index: int) -> bool:
	var terrain := _known_terrain(index)
	if terrain == "" or terrain in ["SEA", "COASTAL_SEA"]:
		return false
	for offset in CARDINALS:
		if _known_terrain(_wrap(index % world.width + offset.x, index / world.width + offset.y)) in ["SEA", "COASTAL_SEA"]:
			return true
	return false


func _wrap(x: int, y: int) -> int:
	return world.index_of(posmod(x, world.width), posmod(y, world.height))


func _xy(index: int) -> Dictionary:
	return {"x": index % world.width, "y": index / world.width}


func _distance(a: int, b: int) -> int:
	var dx := absi(a % world.width - b % world.width)
	var dy := absi(a / world.width - b / world.width)
	return maxi(mini(dx, world.width - dx), mini(dy, world.height - dy))


func _h(index: int, goal: int) -> float:
	return _distance(index, goal) * FRONTIER_CLAIM_MS


func _push(score: float, node: int) -> void:
	_heap_score.append(score)
	_heap_node.append(node)
	var i := _heap_score.size() - 1
	while i > 0:
		var parent := (i - 1) >> 1
		if _heap_score[parent] <= _heap_score[i]:
			break
		_swap(i, parent)
		i = parent


func _pop() -> Array:
	var top := [_heap_score[0], _heap_node[0]]
	var last := _heap_score.size() - 1
	_heap_score[0] = _heap_score[last]
	_heap_node[0] = _heap_node[last]
	_heap_score.resize(last)
	_heap_node.resize(last)
	var i := 0
	while true:
		var left := 2 * i + 1
		var right := left + 1
		var smallest := i
		if left < last and _heap_score[left] < _heap_score[smallest]:
			smallest = left
		if right < last and _heap_score[right] < _heap_score[smallest]:
			smallest = right
		if smallest == i:
			break
		_swap(i, smallest)
		i = smallest
	return top


func _swap(i: int, j: int) -> void:
	var score := _heap_score[i]
	_heap_score[i] = _heap_score[j]
	_heap_score[j] = score
	var node := _heap_node[i]
	_heap_node[i] = _heap_node[j]
	_heap_node[j] = node
