class_name ChargeRoadGap
extends RefCounted
## How many tiles a Charter of Passage's road still lacks: the count, never
## where they are (client-house-charges-road-gap.ts).

const GAP_MAX := 20
const TOWN_TIERS := ["TOWN", "CITY", "GREAT_CITY", "METROPOLIS"]


## "1 tile of the road is not garrisoned." for a kept Charter close to done, else "".
static func hint(st: ChargeState, charge: Dictionary) -> String:
	if charge.get("kept") != true or st.session == null:
		return ""
	var count := gap(charge, st.session, st.session.world)
	if count == 0:
		return ""
	return "%d %s not garrisoned." % [count, "tile of the road is" if count == 1 else "tiles of the road are"]


static func _garrisoned(state: Dictionary, me: String) -> bool:
	return String(state.get("ownerId", "")) == me and String(state.get("ownershipState", "")) == "SETTLED"


## Fewest tiles to garrison between the two held towns, or 0 when there is no such count to give.
static func gap(charge: Dictionary, session: Object, world: WorldData) -> int:
	var targets: Array = charge["targets"]
	if String(charge["kind"]) != "CHARTER" or charge.get("held") == true or charge.get("crossWater") == true or targets.size() < 2:
		return 0
	var ends: Array[int] = []
	for target: Dictionary in targets.slice(0, 2):
		var index := world.index_of(int(target["x"]), int(target["y"]))
		var state: Dictionary = session.tile(index)
		var town: Dictionary = state["town"] if state.get("town") is Dictionary else {}
		var tier := String(town.get("populationTier", state.get("townPopulationTier", "")))
		if not _garrisoned(state, session.self_id) or not tier in TOWN_TIERS:
			return 0
		ends.append(index)
	var lanes := OrdersMarchRoute._links(session, world, [])
	var seen := {}
	var reached: Array[int] = [ends[0]]
	for missing in GAP_MAX + 1:
		var next: Array[int] = []
		var at := 0
		# `reached` grows while garrisoned land goes on; every other known land tile waits for the next count.
		while at < reached.size():
			var index := reached[at]
			at += 1
			if seen.has(index):
				continue
			seen[index] = true
			if index == ends[1]:
				return missing
			var around: Array = lanes.get(index, []).duplicate()
			for dy in range(-1, 2):
				for dx in range(-1, 2):
					around.append(world.index_of(posmod(index % world.width + dx, world.width), posmod(index / world.width + dy, world.height)))
			for near: int in around:
				if seen.has(near) or not session.explored.has(near) or world.terrain[near] != WorldData.TERRAIN_LAND:
					continue
				if _garrisoned(session.tile(near), session.self_id):
					reached.append(near)
				else:
					next.append(near)
		reached = next
	return 0
