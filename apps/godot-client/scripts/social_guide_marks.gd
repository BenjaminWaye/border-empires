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
		"build-first", "grow-watch", "grow-garrison":
			return session.own_towns.keys().slice(0, 1)
	return []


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
