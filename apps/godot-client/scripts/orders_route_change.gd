class_name OrdersRouteChange
extends RefCounted
## Why an Expand To costs more than agreed (client-waypoint-route-change.ts):
## read off the last route agreed, what stands on it now that didn't.


## The reason as a clause ("House Ash took land on the way"), or "" when the agreed route itself is still open.
static func reason(session: LiveSession, world: WorldData, agreed: Array) -> String:
	if agreed.is_empty():
		return ""
	for step: Dictionary in agreed:
		var ground := world.terrain[int(step["target"])]
		if ground == WorldData.TERRAIN_SEA or ground == WorldData.TERRAIN_COASTAL_SEA:
			return "there is sea on the way"
		if ground == WorldData.TERRAIN_MOUNTAIN:
			return "there is a mountain on the way"
	for step: Dictionary in agreed:
		var owner := String(session.tile(int(step["target"])).get("ownerId", ""))
		if String(step["action"]) == "EXPAND" and owner != "" and owner != session.self_id:
			var whose := "Insurgents" if owner.begins_with("barbarian-") else session.name_of(owner)
			return "%s took land on the way" % (whose if whose != "" else "another empire")
	if String(session.tile(int(agreed[0]["origin"])).get("ownerId", "")) != session.self_id:
		return "you lost the land it started from"
	return ""
