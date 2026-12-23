class_name BuildCatalogSlots
extends RefCounted
## Resource slots that builds still waiting in the development queue will
## take, which the server's slot figures don't hold yet
## (client-resource-slot-pending.ts): with one free FOOD slot and a Vivarium
## queued, a Manufactory would still look buildable and then fail when its
## turn came. A build already sent has left the queue and is in the server's
## figures. Applied to the rows that go on a town's build plots, on the town
## and on the plot alike (client-town-tile-support-gate.ts).

const FORTS := ["PALISADE", "FORT", "TITANIUM_BASTION", "THUNDER_BASTION"]


## Every build waiting: the server's queue, then the ones planned on this device.
static func queued(session: LiveSession) -> Array:
	return BuildCatalogPlan.server_queue(session) + BuildCatalogPlan.of(session).entries


## The tile an entry of a queue is for ("x", "y" or "tileKey"); -1 without one.
static func entry_index(state: BuildCatalogState, entry: Variant) -> int:
	if not (entry is Dictionary):
		return -1
	if entry.has("x") and entry.has("y"):
		return state.at(int(entry["x"]), int(entry["y"]))
	var parts := String(entry.get("tileKey", "")).split(",")
	return state.at(int(parts[0]), int(parts[1])) if parts.size() == 2 else -1


## queuedBuildSlotTypes: [what goes up, what it replaces or ""]; [] for anything but a building.
static func types_of(state: BuildCatalogState, entry: Dictionary) -> Array:
	var type := String(entry.get("structureType", ""))
	if String(entry.get("kind", "")) != "BUILD" or type == "":
		return []
	var tile := state.tile(entry_index(state, entry))
	var tier := String(entry.get("tier", ""))
	if type in ["FORT", "PALISADE"]:
		var current := String(tile["fort"].get("variant", "FORT")) if tile.get("fort") is Dictionary else ""
		if type == "FORT":
			type = tier if tier != "" else ("THUNDER_BASTION" if state.has_build_tech("steelworking") else ("TITANIUM_BASTION" if state.has_build_tech("fortified-walls") else "FORT"))
		return [type, current]
	if type == "SIEGE_BATTERY":
		var current := String(tile["siegeBattery"].get("variant", "SIEGE_BATTERY")) if tile.get("siegeBattery") is Dictionary else ""
		if tier != "":
			return [tier, current]
		if state.has_build_tech("standing-army") and state.has_slots("DREAD_TOWER", current):
			return ["DREAD_TOWER", current]
		return ["SIEGE_TOWER" if state.has_build_tech("siegecraft") and state.has_slots("SIEGE_TOWER", current) else type, current]
	if type == "OBSERVATORY":
		return [type, ""]
	return [type, _works(tile)]


static func _works(tile: Dictionary) -> String:
	return String(tile["economicStructure"].get("type", "")) if tile.get("economicStructure") is Dictionary else ""


## pendingSlotUse: {used: {resource: slots}, ahead: {observatories, forts}}, in queue
## order (each Aether Tower costs more after the ones ahead of it).
static func pending(state: BuildCatalogState) -> Dictionary:
	var used := {}
	var ahead := {"observatories": 0, "forts": 0}
	for entry: Variant in queued(state.session):
		var types := types_of(state, entry) if entry is Dictionary else []
		if types.is_empty():
			continue
		for need: Dictionary in state.slot_needs(types[0], types[1], ahead):
			used[need["resource"]] = int(used.get(need["resource"], 0)) + int(need["count"])
		if types[0] == "OBSERVATORY":
			ahead["observatories"] += 1
		elif types[1] == "" and types[0] in FORTS:
			ahead["forts"] += 1
	return {"used": used, "ahead": ahead}


## slotFitAfterPending's reason: "" when one more `type` fits after the queued builds.
static func reason(state: BuildCatalogState, type: String, waiting: Dictionary, current := "") -> String:
	for need: Dictionary in state.slot_needs(type, current, waiting["ahead"]):
		var resource := String(need["resource"])
		var count := int(need["count"])
		var server_free := state.free_slots(resource)
		var free := server_free - int(waiting["used"].get(resource, 0))
		if free >= count:
			continue
		if server_free >= count:
			return "%s slots held by queued builds" % resource if count > 1 else "%s slot held by a queued build" % resource
		return BuildCatalogState.slot_text(resource, count, free)
	return ""


## Greys the rows of buildings that go on a town's plots when queued builds
## hold the slots they need. `index` is the town, or one of its plots.
static func gate(state: BuildCatalogState, rows: Array, index: int) -> void:
	var tile := state.tile(index)
	if String(tile.get("ownershipState", "")) != "SETTLED":
		return
	var town := index if state.tier_of(tile) != "" else state.assigned_town(index)
	if town < 0 or state.tier_of(state.tile(town)) == "SETTLEMENT" or BuildCatalogTown.plots(state, town).is_empty():
		return
	var waiting := pending(state)
	if waiting["used"].is_empty():
		return
	var current := "" if town == index else _works(tile)
	for row: Dictionary in rows:
		var type := String(row["structure"])
		if row["disabled"] or not bool(BuildCatalogState.structure(type).get("requiresTownOrSupport", false)):
			continue
		var why := reason(state, type, waiting, current)
		if why != "":
			row["disabled"] = true
			row["reason"] = why
