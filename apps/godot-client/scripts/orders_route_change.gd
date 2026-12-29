class_name OrdersRouteChange
extends RefCounted
## Why an Expand To costs more than agreed (client-waypoint-route-change.ts):
## read off the last route agreed, what stands on it now that didn't.


## The order's own steps ({origin, target, action} with x/y points) as tile indices.
static func from_wire(steps: Variant, index_of: Callable) -> Array:
	var out: Array = []
	for step: Variant in steps if steps is Array else []:
		if step is Dictionary and step.get("origin") is Dictionary and step.get("target") is Dictionary:
			out.append({"action": String(step.get("action", "")), "origin": int(index_of.call(step["origin"])), "target": int(index_of.call(step["target"]))})
	return out


## The reason as a clause ("House Ash holds land on the way"), or "" when the agreed route itself is still open.
static func reason(session: LiveSession, terrain_at: Callable, agreed: Array) -> String:
	if agreed.is_empty():
		return ""
	for step: Dictionary in agreed:
		var ground := String(terrain_at.call(int(step["target"])))  # "" where never explored
		if ground in ["SEA", "COASTAL_SEA"]:
			return "there is sea on the way"
		if ground == "MOUNTAIN":
			return "there is a mountain on the way"
	for step: Dictionary in agreed:
		var owner := String(session.tile(int(step["target"])).get("ownerId", ""))
		if String(step["action"]) == "EXPAND" and owner != "" and owner != session.self_id:
			var whose := "Insurgents" if owner.begins_with("barbarian-") else session.name_of(owner)
			return ("%s hold land on the way" if whose == "Insurgents" else "%s holds land on the way") % (whose if whose not in ["", owner] else "another empire")
	var origin := int(agreed[0]["origin"])
	if session.tiles.has(origin) and String(session.tile(origin).get("ownerId", "")) != session.self_id:
		return "you lost the land it started from"
	return ""
