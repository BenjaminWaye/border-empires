class_name RefineryRulesChoice
extends RefCounted
## packages/shared/src/refineries/refinery-field-choice.ts (choosing a
## refinery's field at build time and on ASSIGN_REFINERY_FIELD) and
## refinery-local.ts (evaluating one refinery without a per-owner list).


## takenRefineryFieldIds: field ids held by the owner's refineries that could
## work (one under construction counts, so its field is reserved), except the
## one at `exclude_key`. -> {field id: true}
static func taken_field_ids(r: RefineryRules, owner: String, refinery_tiles: Array, resolve: Callable, exclude_key := "") -> Dictionary:
	var taken := {}
	for tile: Dictionary in refinery_tiles:
		var record: Variant = tile.get("economicStructure")
		if not (record is Dictionary) or String(record.get("ownerId", "")) != owner or not RefineryRules.is_refinery_type(String(record.get("type", ""))) or not (record.get("refineryField") is Dictionary):
			continue
		if RefineryRules.key_of(int(tile["x"]), int(tile["y"])) == exclude_key or not RefineryRulesEval.can_hold_field(tile, resolve):
			continue
		var resolved := RefineryRulesEval.effective_field(r, owner, record["refineryField"], RefineryRules.RESOURCE_BY_TYPE[String(record["type"])])
		if not resolved.is_empty():
			taken[resolved["field"]["id"]] = true
	return taken


## eligibleRefineryFields: every field of the refinery's resource the town
## links, nearest first: [{anchorX, anchorY, distance, fieldId, tileCount, taken}].
static func eligible_fields(r: RefineryRules, owner: String, refinery_type: String, town_key: String, taken: Dictionary, reach := {}) -> Array:
	var resource: String = RefineryRules.RESOURCE_BY_TYPE[refinery_type]
	if reach.is_empty():
		reach = r.reach_from_town_key(owner, town_key)
	var reached: Array = []
	for key: String in reach:
		var tile := r.tile_by_key(key)
		if String(tile.get("resource", "")) == resource:
			reached.append({"tile": tile, "distance": int(reach[key])})
	reached.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		return a["distance"] < b["distance"] or (a["distance"] == b["distance"] and RefineryRules.tile_before(a["tile"], b["tile"])))
	var seen := {}
	var fields: Array = []
	for entry: Dictionary in reached:
		var tile: Dictionary = entry["tile"]
		if seen.has(RefineryRules.key_of(int(tile["x"]), int(tile["y"]))):
			continue
		var field := r.field_at(int(tile["x"]), int(tile["y"]), resource)
		for key: String in field["keys"]:
			seen[key] = true
		fields.append({
			"anchorX": int(tile["x"]), "anchorY": int(tile["y"]), "distance": entry["distance"], "fieldId": field["id"],
			"tileCount": field["tiles"].size(), "taken": taken.has(field["id"])
		})
	return fields


## chooseRefineryField: validates an explicit field (`requested` {x, y}, any
## tile of it the owner holds) or auto-picks the nearest free one. -> {ok,
## x, y, fieldId} or {ok: false, code, message}. A tile the owner does not
## hold is rejected first, before any resource or link check.
static func choose_field(r: RefineryRules, owner: String, refinery_type: String, town_key: String, taken: Dictionary, requested := {}, reach := {}) -> Dictionary:
	var fields := eligible_fields(r, owner, refinery_type, town_key, taken, reach)
	var resource: String = RefineryRules.RESOURCE_BY_TYPE[refinery_type]
	if requested.is_empty():
		for field: Dictionary in fields:
			if not field["taken"]:
				return {"ok": true, "x": field["anchorX"], "y": field["anchorY"], "fieldId": field["fieldId"]}
		return {"ok": false, "code": "REFINERY_NO_FIELD", "message": "no unclaimed %s field is linked within %d land tiles of this town" % [resource.to_lower(), RefineryRules.REACH_LAND_TILES]}
	var chosen := r.tile_at(int(requested["x"]), int(requested["y"]))
	if chosen.is_empty() or not RefineryRules.held_by(chosen, owner):
		return {"ok": false, "code": "REFINERY_FIELD_INVALID", "message": "choose a deposit tile you hold"}
	var field := r.field_at(int(requested["x"]), int(requested["y"]), resource)
	if field.is_empty():
		return {"ok": false, "code": "REFINERY_FIELD_INVALID", "message": "that tile is not a %s deposit" % resource.to_lower()}
	var eligible := {}
	for candidate: Dictionary in fields:
		if candidate["fieldId"] == field["id"]:
			eligible = candidate
	if eligible.is_empty():
		return {"ok": false, "code": "REFINERY_FIELD_UNLINKED", "message": "that field is not linked to this town by your land within %d tiles" % RefineryRules.REACH_LAND_TILES}
	if eligible["taken"]:
		return {"ok": false, "code": "REFINERY_FIELD_TAKEN", "message": "another of your refineries already processes that field"}
	return {"ok": true, "x": int(requested["x"]), "y": int(requested["y"]), "fieldId": field["id"]}


## refineryRivalTiles: every refinery within REACH + MAX_SUPPORT_RING_RADIUS of some tile of the field.
static func rival_tiles(r: RefineryRules, field_tiles: Array) -> Array:
	var radius := RefineryRules.REACH_LAND_TILES + RefineryRules.MAX_SUPPORT_RING_RADIUS
	var found := {}
	for field_tile: Dictionary in field_tiles:
		for entry: Dictionary in r.ring_candidates(int(field_tile["x"]), int(field_tile["y"]), radius):
			var tile: Dictionary = entry["tile"]
			var record: Variant = tile.get("economicStructure")
			if record is Dictionary and RefineryRules.is_refinery_type(String(record.get("type", ""))):
				found[RefineryRules.key_of(int(tile["x"]), int(tile["y"]))] = tile
	return found.values()


## evaluateRefineryAt: the refinery on `tile`, evaluated against every refinery
## that could hold its field; {} when the tile has none.
static func evaluate_at(r: RefineryRules, tile: Dictionary, resolve: Callable) -> Dictionary:
	var record: Variant = tile.get("economicStructure")
	if not (record is Dictionary) or not RefineryRules.is_refinery_type(String(record.get("type", ""))):
		return {}
	var resolved := {}
	if record.get("refineryField") is Dictionary:
		resolved = RefineryRulesEval.effective_field(r, String(record.get("ownerId", "")), record["refineryField"], RefineryRules.RESOURCE_BY_TYPE[String(record["type"])])
	var rivals: Array = rival_tiles(r, resolved["field"]["tiles"]) if not resolved.is_empty() else []
	var key := RefineryRules.key_of(int(tile["x"]), int(tile["y"]))
	var list: Array = [tile]
	for rival: Dictionary in rivals:
		if RefineryRules.key_of(int(rival["x"]), int(rival["y"])) != key:
			list.append(rival)
	return RefineryRulesEval.evaluate(r, list, resolve).get(key, {})
