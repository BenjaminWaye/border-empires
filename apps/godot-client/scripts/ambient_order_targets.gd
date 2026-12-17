class_name AmbientOrderTargets
extends RefCounted
## orderPreview's tiles (client-muster-order-preview.ts) and the Insurgent walk
## (client-muster-order-reach.ts reachableTowns): what a flag's order goes
## after, as tile indexes, most wanted first, at most 12.
##   hold     enemy frontier / Insurgent tiles touching your land (3 steps)
##   advance  hostile tiles touching your land, nearest first (10 steps)
##   towns    known hostile towns (also remembered in the fog) of Houses whose
##            land touches yours, Insurgent ones only where a walk over your,
##            allied, neutral and Insurgent land reaches them; none: where it
##            digs into the pinned / bordering / largest House
##   losses   the House's flags and active beacons in sight, else its border

const MAX := 12


static func targets(hub: Orders, flag: int, order: String, house: String) -> Array:
	if order == "stay" or order == "":
		return []
	var session := hub.session
	var world := hub.world
	var me := session.self_id
	var skip := {me: true}
	for ally: Variant in session.social.get("allies", []):
		skip[String(ally)] = true
	var truced := {}
	for truce: Variant in session.social.get("activeTruces", []):
		if truce is Dictionary and float(truce.get("endsAt", 0)) > session.now_ms():
			truced[String(truce.get("otherPlayerId", ""))] = true
	var reach := OrdersFlagMenu.HOLD_BORDER_RANGE_STEPS if order == "hold" else OrdersFlagMenu.MUSTER_ADVANCE_RANGE_STEPS
	var fx := flag % world.width
	var fy := flag / world.width
	var seen: Array = []
	var fog_towns: Array = []
	for dy in range(-reach, reach + 1):
		for dx in range(-reach, reach + 1):
			var index := AmbientKit.wrap_index(world, fx + dx, fy + dy)
			var state := session.tile(index)
			var owner := String(state.get("ownerId", ""))
			if world.terrain[index] != WorldData.TERRAIN_LAND or owner == "" or skip.has(owner) or truced.has(owner):
				continue
			if not bool(state.get("fogged", false)):
				seen.append(index)
			elif state.has("town"):
				fog_towns.append(index)
	var border := seen.filter(func(index: int) -> bool: return OrdersFlagMenu._touches(hub, index, me))
	var from := Vector2(fx, fy)
	var size := Vector2(world.width, world.height)
	var cheb := func(index: int) -> float:
		var d := WorldWrap.delta(from, Vector2(index % world.width, index / world.width), size)
		return maxf(absf(d.x), absf(d.y))
	var nearest := func(list: Array) -> Array:
		var out := list.duplicate()
		out.sort_custom(func(a: int, b: int) -> bool: return cheb.call(a) < cheb.call(b))
		return out
	var dig_score := func(index: int) -> float:  # digInRank * 3 + distance
		var own_around := 0
		var owner := String(session.tile(index).get("ownerId", ""))
		for dy in range(-1, 2):
			for dx in range(-1, 2):
				if dx == 0 and dy == 0:
					continue
				var near := AmbientKit.wrap_index(world, index % world.width + dx, index / world.width + dy)
				if world.terrain[near] == WorldData.TERRAIN_LAND and String(session.tile(near).get("ownerId", "")) == owner:
					own_around += 1
		return (8 - own_around) * 3.0 + cheb.call(index)
	var deepest := func(list: Array) -> Array:
		var out := list.duplicate()
		out.sort_custom(func(a: int, b: int) -> bool: return dig_score.call(a) < dig_score.call(b))
		return out
	var picked: Array = []
	match order:
		"hold":
			picked = nearest.call(border.filter(func(index: int) -> bool: return String(session.tile(index).get("ownershipState", "")) in ["FRONTIER", "BARBARIAN"]))
		"advance":
			picked = nearest.call(border)
		"towns":
			picked = _towns(hub, seen, fog_towns, border, house, flag, nearest, deepest, skip)
		"losses":
			if house != "":
				var held := seen.filter(func(index: int) -> bool: return String(session.tile(index).get("ownerId", "")) == house)
				var keys := held.filter(func(index: int) -> bool:
					var state := session.tile(index)
					var muster: Variant = hub.state.flags.get(index)
					var built: Variant = state.get("economicStructure")
					return (muster is Dictionary and String(muster.get("ownerId", "")) == house) or (state.get("muster") is Dictionary and String(state["muster"].get("ownerId", "")) == house) or (built is Dictionary and String(built.get("type", "")) == "RELAY_BEACON" and String(built.get("status", "")) == "active"))
				picked = nearest.call(keys) if not keys.is_empty() else deepest.call(held.filter(func(index: int) -> bool: return border.has(index)))
	return picked.slice(0, MAX)


static func _towns(hub: Orders, seen: Array, fog_towns: Array, border: Array, house: String, flag: int, nearest: Callable, deepest: Callable, skip: Dictionary) -> Array:
	var session := hub.session
	var world := hub.world
	var me := session.self_id
	var owner_of := func(index: int) -> String: return String(session.tile(index).get("ownerId", ""))
	var insurgent := func(index: int) -> bool: return String(owner_of.call(index)).begins_with("barbarian")
	var houses := seen.filter(func(index: int) -> bool: return not insurgent.call(index))
	var front := {}
	for index: int in houses:
		if border.has(index):
			front[owner_of.call(index)] = true
	var known := (seen + fog_towns).filter(func(index: int) -> bool: return session.tile(index).has("town"))
	var walk := _reachable(hub, flag, known.filter(func(index: int) -> bool: return insurgent.call(index)), skip)
	var towns := known.filter(func(index: int) -> bool: return walk.has(index) if insurgent.call(index) else front.has(owner_of.call(index)))
	if not towns.is_empty():
		return nearest.call(towns)
	var counts := func(list: Array) -> String:
		var tally := {}
		for index: int in list:
			tally[owner_of.call(index)] = int(tally.get(owner_of.call(index), 0)) + 1
		var best := ""
		for owner: String in tally:
			if best == "" or tally[owner] > tally[best] or (tally[owner] == tally[best] and owner < best):
				best = owner
		return best
	var pinned := house != "" and (front.has(house) or (front.is_empty() and houses.any(func(index: int) -> bool: return owner_of.call(index) == house)))
	var dig: String = house if pinned else counts.call(houses.filter(func(index: int) -> bool: return border.has(index)))
	if dig == "":
		dig = counts.call(houses)
	var insurgents := border.filter(func(index: int) -> bool: return insurgent.call(index))
	if dig == "":
		return deepest.call(insurgents)
	return deepest.call(border.filter(func(index: int) -> bool: return owner_of.call(index) == dig or insurgent.call(index)))


## reachableTowns: a walk from the flag over your, allied, neutral and
## Insurgent land, up to the advance reach, that stops at the wanted towns.
static func _reachable(hub: Orders, flag: int, wanted: Array, skip: Dictionary) -> Dictionary:
	var reached := {}
	if wanted.is_empty():
		return reached
	var session := hub.session
	var world := hub.world
	var want := {}
	for index: int in wanted:
		want[index] = true
	var visited := {flag: true}
	var queue: Array = [[flag, 0]]
	var head := 0
	while head < queue.size() and reached.size() < want.size():
		var node: Array = queue[head]
		head += 1
		var x: int = node[0] % world.width
		var y: int = node[0] / world.width
		for dy in range(-1, 2):
			for dx in range(-1, 2):
				if dx == 0 and dy == 0:
					continue
				var index := AmbientKit.wrap_index(world, x + dx, y + dy)
				if visited.has(index):
					continue
				visited[index] = true
				if world.terrain[index] != WorldData.TERRAIN_LAND:
					continue
				if want.has(index):
					reached[index] = true
					continue
				var owner := String(session.tile(index).get("ownerId", ""))
				var road := owner == "" or skip.has(owner) or owner.begins_with("barbarian")
				if road and int(node[1]) + 1 < OrdersFlagMenu.MUSTER_ADVANCE_RANGE_STEPS:
					queue.append([index, int(node[1]) + 1])
	return reached
