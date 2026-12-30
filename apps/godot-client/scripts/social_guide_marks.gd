class_name SocialGuideMarks
extends RefCounted
## The tiles the guide marks for its current step, and the food-slot count in
## its titles (the web client's tutorial-guide-foothold-targets.ts,
## tutorial-guide-food-marks.ts and client-onboarding-checklist.ts): the
## nearest town not yet ours, the nearest grain and fish, our own town. The
## web client's further cases (a drone lead to fly to, dock leads, the Farm
## Plot site, the camp and its flag tiles) are not marked.

const FOOD_SLOTS := {"FARM": 1, "FISH": 2}
const FOOD_TARGET := 4
const FOOD_STEPS := ["foothold-take-food", "build-food-slot"]


static func _home(session: LiveSession) -> Vector2:
	for index: int in session.own_towns:
		return Vector2(index % session.world.width, index / session.world.width)
	for index: int in session.tiles:
		if String(session.tiles[index].get("ownerId", "")) == session.self_id:
			return Vector2(index % session.world.width, index / session.world.width)
	return Vector2(-1, -1)


static func _nearest(session: LiveSession, limit: int, test: Callable) -> Array:
	var home := _home(session)
	if home.x < 0.0:
		return []
	var found: Array = []
	for index: int in session.tiles:
		if test.call(session.tiles[index]):
			found.append([home.distance_squared_to(Vector2(index % session.world.width, index / session.world.width)), index])
	found.sort_custom(func(a: Array, b: Array) -> bool: return a[0] < b[0])
	return found.slice(0, limit).map(func(entry: Array) -> int: return entry[1])


static func tiles(session: LiveSession, step_id: String) -> Array:
	if session.world == null:
		return []
	var me := session.self_id
	match step_id:
		"foothold-take-town":
			return _nearest(session, 1, func(tile: Dictionary) -> bool: return tile.get("town") != null and String(tile.get("ownerId", "")) != me)
		"foothold-take-food", "build-food-slot":
			return _nearest(session, 3, func(tile: Dictionary) -> bool:
				return FOOD_SLOTS.has(String(tile.get("resource", ""))) and not (String(tile.get("ownerId", "")) == me and String(tile.get("ownershipState", "")) == "SETTLED"))
		"grow-expand":
			return expand_targets(session)
		"build-first", "grow-watch", "grow-garrison":
			return session.own_towns.keys().slice(0, 1)
	return []


## guideGrowExpandTargets (tutorial-guide-grow-input.ts): neutral land inside reach three tiles straight out from
## our land over known neutral land, or two when nothing is that far out.
static func expand_targets(session: LiveSession) -> Array:
	return _expand_targets(session, true)


## No land left to claim inside reach, only past it, where it can't be garrisoned: the step is done.
static func reach_claimed(session: LiveSession) -> bool:
	return not session.reach.is_empty() and _expand_targets(session, true).is_empty() and not _beside_targets(session, false).is_empty()


static func _expand_targets(session: LiveSession, inside: bool) -> Array:
	for distance: int in [3, 2]:
		var found := {}
		for index: int in session.tiles:
			if String(session.tiles[index].get("ownerId", "")) != session.self_id:
				continue
			for step: Vector2i in [Vector2i.RIGHT, Vector2i.LEFT, Vector2i.DOWN, Vector2i.UP]:
				var target := _straight_out(session, index, step, distance, inside)
				if target >= 0:
					found[target] = true
		if not found.is_empty():
			return _by_distance(session, found.keys()).slice(0, 3)
	return _beside_targets(session, true) if inside and not session.reach.is_empty() else []


## besideTargets: free land beside our own, docks included, which no line of two or three reaches; only inside reach with `inside`.
static func _beside_targets(session: LiveSession, inside: bool) -> Array:
	var world := session.world
	var found := {}
	for index: int in session.tiles:
		if String(session.tiles[index].get("ownerId", "")) != session.self_id:
			continue
		for dx in range(-1, 2):
			for dy in range(-1, 2):
				var at := _wrapped(world, index % world.width + dx, index / world.width + dy)
				if _neutral_land(session, at, true) and not bool(session.tiles.get(at, {}).get("fogged", false)) and (not inside or TileActionCosts.in_reach(session, world, at)):
					found[at] = true
	return _by_distance(session, found.keys()).slice(0, 3)


static func _straight_out(session: LiveSession, from: int, step: Vector2i, distance: int, inside: bool) -> int:
	var world := session.world
	var at := -1
	for n in range(1, distance + 1):
		at = _wrapped(world, from % world.width + step.x * n, from / world.width + step.y * n)
		if not _neutral_land(session, at):
			return -1
	if bool(session.tiles.get(at, {}).get("fogged", false)) or (inside and not TileActionCosts.in_reach(session, world, at)):
		return -1
	for dx in range(-1, 2):
		for dy in range(-1, 2):
			if String(session.tiles.get(_wrapped(world, at % world.width + dx, at / world.width + dy), {}).get("ownerId", "")) == session.self_id:
				return -1
	return at


static func _wrapped(world: WorldData, x: int, y: int) -> int:
	return world.index_of(posmod(x, world.width), posmod(y, world.height))


static func _neutral_land(session: LiveSession, index: int, docks := false) -> bool:
	if session.world.terrain[index] != WorldData.TERRAIN_LAND or not (session.tiles.has(index) or session.explored.has(index)):
		return false
	var tile: Dictionary = session.tiles.get(index, {})
	return String(tile.get("ownerId", "")) == "" and tile.get("town") == null and (docks or String(tile.get("dockId", "")) == "")


static func _by_distance(session: LiveSession, found: Array) -> Array:
	var home := _home(session)
	var width := session.world.width
	found.sort_custom(func(a: int, b: int) -> bool:
		return home.distance_squared_to(Vector2(a % width, a / width)) < home.distance_squared_to(Vector2(b % width, b / width)))
	return found


## " (2/4 slots)" for the food steps.
static func food_progress(session: LiveSession, step_id: String) -> String:
	if not (step_id in FOOD_STEPS):
		return ""
	var claimed := 0
	for index: int in session.tiles:
		var tile: Dictionary = session.tiles[index]
		if String(tile.get("ownerId", "")) == session.self_id:
			claimed += int(FOOD_SLOTS.get(String(tile.get("resource", "")), 0))
	return " (%d/%d slots)" % [mini(claimed, FOOD_TARGET), FOOD_TARGET]
