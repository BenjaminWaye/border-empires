class_name LandmarkTap
extends RefCounted
## landmarkFootprintTapTarget (client-afc-footprint-tap.ts): a tap on one of the
## eight tiles around your own AFC, or around a relic no other House holds, opens
## the landmark itself. A relic's ruin covers all nine tiles, and a tap on it
## opened plain "Snow Hills" (fast playtest 2026-12-27).

## followsLandmarkOwnership: ground with one of these is a place of its own.
const OWN_PLACE := ["muster", "town", "townName", "dockId", "fort", "observatory", "siegeBattery", "economicStructure", "afc", "naturalWonder"]


## The tile a map tap on `index` should open: a landmark's centre, or `index`.
static func target(session: LiveSession, index: int) -> int:
	var world := session.world
	if world.terrain[index] != WorldData.TERRAIN_LAND:
		return index
	var tapped: Dictionary = session.tiles.get(index, {})
	if not session.explored.has(index) or bool(tapped.get("fogged", false)):
		return index  # unexplored or out of sight: that ground keeps its own panel, as on the web
	for mark: String in OWN_PLACE:
		if _present(tapped, mark):
			return index
	for dy: int in range(-1, 2):
		for dx: int in range(-1, 2):
			var at := posmod(index / world.width + dy, world.height) * world.width + posmod(index % world.width + dx, world.width)
			var state: Dictionary = session.tiles.get(at, {})
			var relic := _present(state, "naturalWonder")
			if not relic and not _present(state, "afc"):
				continue
			var owner := String(state.get("ownerId", ""))
			var opens := owner == session.self_id or (relic and owner == "")
			return at if opens and not bool(state.get("fogged", false)) else index
	return index


static func _present(state: Dictionary, mark: String) -> bool:
	var value: Variant = state.get(mark)
	return value != null and not (value is bool and value == false)
