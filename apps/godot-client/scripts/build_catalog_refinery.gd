class_name BuildCatalogRefinery
extends RefCounted
## The refinery field search (client-refineries/refinery-field-options.ts on
## the shared rules of packages/shared/src/refineries/, ported in
## refinery_rules*.gd; the Gives line reads the local status of
## bldy_refinery_view.gd): for a town and a
## refinery type, every field of that resource within REACH land steps of
## the town: eligible (linked to the town by our land and free), taken (another
## of our refineries processes it) or unlinked (in reach over any land only),
## eligible first, then nearest. The same walk as the "Change field" sheet
## (orders_refinery_sheet.gd), here for building one.

const REACH := 10  # REFINERY_REACH_LAND_TILES
const SLOTS_PER_TILE := 2  # REFINERY_SLOTS_PER_TILE
const BOOSTER_SLOTS_PER_TILE := 1  # REFINERY_BOOSTER_SLOTS_PER_TILE
const FIELDS := {"TITANIUM_REFINERY": "TITANIUM", "UMBRITE_REFINERY": "UMBRITE", "CRYSTAL_REFINERY": "GEMS"}
const BOOSTERS := {"TITANIUM_REFINERY": "TITANIUM_SMELTER", "UMBRITE_REFINERY": "UMBRITE_DISTILLERY", "CRYSTAL_REFINERY": "CRYSTAL_CUTTER"}
const NAMES := {"TITANIUM": "Titanium", "UMBRITE": "Umbrite", "GEMS": "Gems"}

var state: BuildCatalogState
var session: LiveSession
var world: WorldData


func _init(st: BuildCatalogState) -> void:
	state = st
	session = st.session
	world = st.session.world


## refineryPerTileSlots: the refinery's slots per processed tile, plus the booster's while the town has an active one.
func per_tile(type: String, town: int) -> int:
	return SLOTS_PER_TILE + (BOOSTER_SLOTS_PER_TILE if _active_booster(String(BOOSTERS.get(type, "")), town) else 0)


## refineryGivesFact (client-hud-v2-refinery-gives.ts) on the local refinery
## status (bldy_refinery_view.gd, the shared rules): [value, tone], or [] when
## `index` holds no refinery.
func gives(index: int) -> Array:
	var works: Variant = session.tile(index).get("economicStructure")
	var type := String(works.get("type", "")) if works is Dictionary else ""
	if not FIELDS.has(type):
		return []
	var view := BldyRefineryView.new(session)
	return BldyRefineryView.gives(type, _mine(index), String(works.get("status", "")), view.status(index))


## refineryFieldOptions on the shared rules (refinery_rules*.gd):
## {id, anchor, count, garrisoned, distance, status, reason, gain, full, per_tile},
## eligible first, then taken, then unlinked, each nearest first.
func options(type: String, town: int, exclude := -1) -> Array:
	var resource := String(FIELDS.get(type, ""))
	var view := BldyRefineryView.new(session)
	var rules := view.rules
	var centre := xy(town)
	var town_key := RefineryRules.key_of(centre.x, centre.y)
	if rules.tile_at(centre.x, centre.y).is_empty() or resource == "":
		return []
	var near: Array = []  # myRefineriesNearTown: ours within REACH * 2 + the widest ring
	var span := RefineryRules.REACH_LAND_TILES * 2 + RefineryRules.MAX_SUPPORT_RING_RADIUS
	for index: int in session.own_works:
		if not RefineryRules.is_refinery_type(String(session.own_works[index])):
			continue
		var at := xy(index)
		if absi(WorldWrap.delta(Vector2(centre), Vector2(at), Vector2(world.width, world.height)).x) <= span and absi(WorldWrap.delta(Vector2(centre), Vector2(at), Vector2(world.width, world.height)).y) <= span:
			near.append(rules.tile_at(at.x, at.y))
	var exclude_key := RefineryRules.key_of(xy(exclude).x, xy(exclude).y) if exclude >= 0 else ""
	var me_id := session.self_id
	var taken := RefineryRulesChoice.taken_field_ids(rules, me_id, near, view.resolve, exclude_key)
	var holders := {}
	for tile: Dictionary in near:
		var record: Dictionary = tile["economicStructure"]
		if not (record.get("refineryField") is Dictionary) or RefineryRules.key_of(int(tile["x"]), int(tile["y"])) == exclude_key or not RefineryRulesEval.can_hold_field(tile, view.resolve):
			continue
		var resolved := RefineryRulesEval.effective_field(rules, me_id, record["refineryField"], RefineryRules.RESOURCE_BY_TYPE[String(record["type"])])
		if not resolved.is_empty() and not holders.has(resolved["field"]["id"]):
			holders[resolved["field"]["id"]] = tile
	var boosted := RefineryRulesEval.town_has_booster(rules, me_id, town_key, RefineryRules.BOOSTER_BY_RESOURCE[resource], view.resolve)
	var slots := SLOTS_PER_TILE + (BOOSTER_SLOTS_PER_TILE if boosted else 0)
	var out: Array = []
	var seen := {}
	var make := func(field: Dictionary, anchor_x: int, anchor_y: int, distance: int) -> Dictionary:
		var garrisoned := 0
		for tile: Dictionary in field["tiles"]:
			if RefineryRules.is_settled_of(tile, me_id):
				garrisoned += 1
		return {"id": field["id"], "anchor": at_xy(anchor_x, anchor_y), "count": field["tiles"].size(), "garrisoned": garrisoned, "distance": distance, "status": "eligible", "reason": "",
			"gain": garrisoned * slots, "full": field["tiles"].size() * slots, "per_tile": slots}
	for eligible: Dictionary in RefineryRulesChoice.eligible_fields(rules, me_id, type, town_key, taken):
		var field := rules.field_at(eligible["anchorX"], eligible["anchorY"], resource)
		seen[field["id"]] = true
		var option: Dictionary = make.call(field, eligible["anchorX"], eligible["anchorY"], eligible["distance"])
		if eligible["taken"]:
			option["status"] = "taken"
			var holder: Variant = holders.get(field["id"])
			option["reason"] = "Processed by your refinery at (%d, %d)" % [holder["x"], holder["y"]] if holder is Dictionary else "Processed by another of your refineries"
		out.append(option)
	var reach := _land_reach(rules, centre)
	var reached: Array = []
	for key: String in reach:
		var tile := rules.tile_by_key(key)
		if String(tile.get("resource", "")) == resource:
			reached.append({"tile": tile, "distance": int(reach[key])})
	reached.sort_custom(func(a: Dictionary, b: Dictionary) -> bool: return a["distance"] < b["distance"] or (a["distance"] == b["distance"] and RefineryRules.tile_before(a["tile"], b["tile"])))
	for entry: Dictionary in reached:
		var field := rules.field_at(int(entry["tile"]["x"]), int(entry["tile"]["y"]), resource)
		if seen.has(field["id"]):
			continue
		seen[field["id"]] = true
		var option: Dictionary = make.call(field, int(entry["tile"]["x"]), int(entry["tile"]["y"]), entry["distance"])
		var any_held := false
		for tile: Dictionary in field["tiles"]:
			any_held = any_held or RefineryRules.held_by(tile, me_id)
		option["status"] = "unlinked"
		option["reason"] = "Not linked: join it to this town with your land within %d tiles" % REACH if any_held else "Not linked: claim the field and a land path to it"
		out.append(option)
	var rank := {"eligible": 0, "taken": 1, "unlinked": 2}
	out.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		if rank[a["status"]] != rank[b["status"]]:
			return rank[a["status"]] < rank[b["status"]]
		return a["distance"] < b["distance"] if a["distance"] != b["distance"] else String(a["id"]) < String(b["id"]))
	return out


## landReachFromTown: land steps from the town over any LAND (ownership ignored) within REACH.
func _land_reach(rules: RefineryRules, town: Vector2i) -> Dictionary:
	var distances := {RefineryRules.key_of(town.x, town.y): 0}
	var queue: Array = [rules.tile_at(town.x, town.y)]
	var head := 0
	while head < queue.size():
		var tile: Dictionary = queue[head]
		head += 1
		var distance := int(distances[RefineryRules.key_of(int(tile["x"]), int(tile["y"]))])
		if distance >= REACH:
			continue
		for key: String in rules.neighbor_keys(int(tile["x"]), int(tile["y"])):
			if distances.has(key):
				continue
			var neighbor := rules.tile_by_key(key)
			if neighbor.is_empty() or String(neighbor.get("terrain", "")) != "LAND":
				continue
			distances[key] = distance + 1
			queue.append(neighbor)
	return distances


func at_xy(x: int, y: int) -> int:
	return world.index_of(posmod(x, world.width), posmod(y, world.height))


func xy(index: int) -> Vector2i:
	return Vector2i(index % world.width, index / world.width)


## The field sheet's rows (refinery-choice-sheet.ts): label and slot gain, the field's facts, why not.
func sheet_rows(list: Array) -> Array:
	var out: Array = []
	var slots := func(n: int) -> String: return "+%d slot%s" % [n, "" if n == 1 else "s"]
	for option: Dictionary in list:
		var stat: String = "%s now · %s garrisoned" % [slots.call(option["gain"]), slots.call(option["full"])] if option["full"] > option["gain"] else slots.call(option["gain"])
		var facts := "%d tile%s · %d garrisoned · +%d per garrisoned tile · %d land tiles from the town" % [option["count"], "" if option["count"] == 1 else "s", option["garrisoned"], option["per_tile"], option["distance"]]
		out.append({"label": "Field at %s" % _at(option["anchor"]), "stat": stat, "cost": facts, "disabled": option["status"] != "eligible", "reason": option["reason"], "anchor": option["anchor"]})
	return out


func _mine(index: int) -> bool:
	return String(session.tile(index).get("ownerId", "")) == session.self_id


func _at(index: int) -> String:
	return "(%d, %d)" % [index % world.width, index / world.width]


func _before(a: int, b: int) -> bool:
	return a % world.width < b % world.width or (a % world.width == b % world.width and a / world.width < b / world.width)


func _active_booster(booster: String, town: int) -> bool:
	if booster == "" or town < 0:
		return false
	for entry: Array in state.ring(town, state.ring_radius(state.tier_of(state.tile(town)))):
		var tile := state.tile(entry[0])
		var works: Variant = tile.get("economicStructure")
		if works is Dictionary and String(works.get("type", "")) == booster and String(works.get("status", "")) == "active" and _mine(entry[0]) and String(tile.get("ownershipState", "")) == "SETTLED" and state.assigned_town(entry[0]) == town:
			return true
	return false
