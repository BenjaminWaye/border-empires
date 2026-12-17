class_name RefineryRulesEval
extends RefCounted
## packages/shared/src/refineries/refinery-processing.ts: which refineries
## work and which deposit tiles they process. Pure over a RefineryRules map;
## nothing is cached or persisted. A refinery works only while it is active,
## on SETTLED land its owner holds, on the ring of a town the same player
## holds (`resolve(owner, x, y) -> town key or ""`), it wins its field (one
## refinery per field per owner, oldest assignment first), and the field is
## linked to the town.
##
## An evaluation is {key, x, y, type, ownerId, resource, field ({} while
## unassigned), anchor ({x, y} or {}), unassignedReason ("NO_FIELD" |
## "FIELD_LOST" | "FIELD_TAKEN" | ""), townKey, linked, working, boosted,
## processedTileKeys}.


## effectiveRefineryField: the field an assignment points at now, as
## {field, anchor}; {} when no owned tile is left. The anchor stays while it is
## still a matching deposit the owner holds; otherwise another owned tile of
## the same component takes over (or of one next to a stale anchor).
static func effective_field(r: RefineryRules, owner: String, assignment: Dictionary, resource: String) -> Dictionary:
	var anchor_tile := r.tile_at(int(assignment["x"]), int(assignment["y"]))
	var seeds: Array = []
	if not anchor_tile.is_empty() and String(anchor_tile.get("resource", "")) == resource:
		seeds.append(anchor_tile)
	else:
		for key: String in r.neighbor_keys(int(assignment["x"]), int(assignment["y"])):
			var tile := r.tile_by_key(key)
			if not tile.is_empty() and String(tile.get("resource", "")) == resource:
				seeds.append(tile)
		RefineryRules.sort_tiles(seeds)
	var seen := {}
	for seed: Dictionary in seeds:
		var seed_key := RefineryRules.key_of(int(seed["x"]), int(seed["y"]))
		if seen.has(seed_key):
			continue
		var field := r.field_at(int(seed["x"]), int(seed["y"]), resource)
		if field.is_empty():
			continue
		for key: String in field["keys"]:
			seen[key] = true
		if not anchor_tile.is_empty() and anchor_tile["x"] == seed["x"] and anchor_tile["y"] == seed["y"] and RefineryRules.held_by(anchor_tile, owner):
			return {"field": field, "anchor": {"x": int(anchor_tile["x"]), "y": int(anchor_tile["y"])}}
		for tile: Dictionary in field["tiles"]:
			if RefineryRules.held_by(tile, owner):
				return {"field": field, "anchor": {"x": int(tile["x"]), "y": int(tile["y"])}}
	return {}


## townHasActiveRefineryBooster: an active booster of this type stands on the town's ring for the same owner.
static func town_has_booster(r: RefineryRules, owner: String, town_key: String, booster: String, resolve: Callable) -> bool:
	var town := r.tile_by_key(town_key)
	if town.is_empty():
		return false
	var tier := ""
	if town.get("town") is Dictionary:
		tier = String(town["town"].get("populationTier", ""))
	for entry: Dictionary in r.ring_candidates(int(town["x"]), int(town["y"]), RefineryRules.ring_radius(tier)):
		var tile: Dictionary = entry["tile"]
		var record: Variant = tile.get("economicStructure")
		if not (record is Dictionary) or String(record.get("type", "")) != booster or String(record.get("ownerId", "")) != owner or String(record.get("status", "")) != "active":
			continue
		if not RefineryRules.is_settled_of(tile, owner):
			continue
		if String(resolve.call(owner, int(tile["x"]), int(tile["y"]))) == town_key:
			return true
	return false


## refineryTownKeyOf: the town a refinery serves, only while its tile is SETTLED land its owner holds.
static func town_key_of(tile: Dictionary, owner: String, resolve: Callable) -> String:
	return String(resolve.call(owner, int(tile["x"]), int(tile["y"]))) if RefineryRules.is_settled_of(tile, owner) else ""


## refineryCanHoldField: not being removed, on its owner's SETTLED tile serving a town that owner holds.
static func can_hold_field(tile: Dictionary, resolve: Callable) -> bool:
	var record: Variant = tile.get("economicStructure")
	return record is Dictionary and RefineryRules.is_refinery_type(String(record.get("type", ""))) and String(record.get("status", "")) != "removing" \
		and town_key_of(tile, String(record.get("ownerId", "")), resolve) != ""


## `a` beats `b` for a field: one that can work first, then the oldest assignment, then the smaller tile.
static func _beats(a: Dictionary, b: Dictionary) -> bool:
	if a["canHold"] != b["canHold"]:
		return a["canHold"]
	if a["assignedAt"] != b["assignedAt"]:
		return a["assignedAt"] < b["assignedAt"]
	return RefineryRules.tile_before(a["tile"], b["tile"])


## evaluateRefineries: every refinery among `refinery_tiles` (other tiles are
## ignored) -> {key: evaluation}, in the order given. Exclusivity is decided
## among the refineries passed in.
static func evaluate(r: RefineryRules, refinery_tiles: Array, resolve: Callable) -> Dictionary:
	var candidates: Array = []
	for tile: Dictionary in refinery_tiles:
		var record: Variant = tile.get("economicStructure")
		if not (record is Dictionary) or not RefineryRules.is_refinery_type(String(record.get("type", ""))):
			continue
		var owner := String(record.get("ownerId", ""))
		var resource: String = RefineryRules.RESOURCE_BY_TYPE[String(record["type"])]
		var assignment: Variant = record.get("refineryField")
		var resolved := effective_field(r, owner, assignment, resource) if assignment is Dictionary else {}
		var town_key := town_key_of(tile, owner, resolve)
		candidates.append({
			"tile": tile, "type": String(record["type"]), "ownerId": owner, "townKey": town_key, "resolved": resolved,
			"assignedAt": float(assignment.get("assignedAt", 0)) if assignment is Dictionary else 0.0,
			"canHold": town_key != "" and String(record.get("status", "")) != "removing"
		})
	var winners := {}
	for candidate: Dictionary in candidates:
		if candidate["resolved"].is_empty():
			continue
		var group := "%s|%s|%s" % [candidate["ownerId"], candidate["resolved"]["field"]["resource"], candidate["resolved"]["field"]["id"]]
		if not winners.has(group) or _beats(candidate, winners[group]):
			winners[group] = candidate
	var winning := {}
	for candidate: Dictionary in winners.values():
		winning[RefineryRules.key_of(int(candidate["tile"]["x"]), int(candidate["tile"]["y"]))] = true
	# One reach BFS per (owner, town) per call, shared by every refinery of that town.
	var reach_by_owner := {}
	var reach_of := func(owner: String, town_key: String) -> Dictionary:
		if not reach_by_owner.has(owner):
			reach_by_owner[owner] = r.reach_memo(owner)
		return reach_by_owner[owner].call(town_key)
	var result := {}
	for candidate: Dictionary in candidates:
		var key := RefineryRules.key_of(int(candidate["tile"]["x"]), int(candidate["tile"]["y"]))
		result[key] = _evaluate_candidate(r, candidate, winning.has(key), reach_of, resolve)
	return result


static func _evaluate_candidate(r: RefineryRules, candidate: Dictionary, wins: bool, reach_of: Callable, resolve: Callable) -> Dictionary:
	var tile: Dictionary = candidate["tile"]
	var owner: String = candidate["ownerId"]
	var town_key: String = candidate["townKey"]
	var record: Dictionary = tile["economicStructure"]
	var base := {
		"key": RefineryRules.key_of(int(tile["x"]), int(tile["y"])), "x": int(tile["x"]), "y": int(tile["y"]), "type": candidate["type"], "ownerId": owner,
		"resource": RefineryRules.RESOURCE_BY_TYPE[candidate["type"]], "field": {}, "anchor": {}, "unassignedReason": "", "townKey": town_key,
		"linked": false, "working": false, "boosted": false, "processedTileKeys": []
	}
	if candidate["resolved"].is_empty():
		base["unassignedReason"] = "FIELD_LOST" if record.get("refineryField") is Dictionary else "NO_FIELD"
		return base
	if not wins:
		base["unassignedReason"] = "FIELD_TAKEN"
		return base
	var field: Dictionary = candidate["resolved"]["field"]
	base["field"] = field
	base["anchor"] = candidate["resolved"]["anchor"]
	base["linked"] = town_key != "" and r.field_linked(field, reach_of.call(owner, town_key))
	base["working"] = base["linked"] and String(record.get("status", "")) == "active"
	if not base["working"] or town_key == "":
		return base
	var processed: Array = []
	for field_tile: Dictionary in field["tiles"]:
		if RefineryRules.is_settled_of(field_tile, owner):
			processed.append(RefineryRules.key_of(int(field_tile["x"]), int(field_tile["y"])))
	base["processedTileKeys"] = processed
	base["boosted"] = town_has_booster(r, owner, town_key, RefineryRules.BOOSTER_BY_RESOURCE[base["resource"]], resolve)
	return base


## refinerySlotBonusesByTile: per processed tile key, [{sourceId, slots}] each working refinery (and its booster) adds.
static func slot_bonuses_by_tile(evaluations: Array) -> Dictionary:
	var bonuses := {}
	for evaluation: Dictionary in evaluations:
		if not evaluation["working"]:
			continue
		for key: String in evaluation["processedTileKeys"]:
			var list: Array = bonuses.get(key, [])
			list.append({"sourceId": evaluation["type"], "slots": RefineryRules.SLOTS_PER_TILE})
			if evaluation["boosted"]:
				list.append({"sourceId": RefineryRules.BOOSTER_BY_RESOURCE[evaluation["resource"]], "slots": RefineryRules.BOOSTER_SLOTS_PER_TILE})
			bonuses[key] = list
	return bonuses


## refineryWireStatus: the owner gets the field and output, others only the link.
static func wire_status(evaluation: Dictionary, viewer_is_owner: bool) -> Dictionary:
	if not viewer_is_owner:
		return {"linked": evaluation["linked"]}
	if evaluation["anchor"].is_empty():
		return {"unassigned": true}
	return {"fieldX": evaluation["anchor"]["x"], "fieldY": evaluation["anchor"]["y"], "linked": evaluation["linked"], "processedTiles": evaluation["processedTileKeys"].size()}
