class_name RefineryRulesTest
extends RefCounted
## refinery-fields.test.ts, refinery-processing.test.ts and
## refinery-field-choice.test.ts of packages/shared/src/refineries/, case for
## case, against the GDScript port (refinery_rules*.gd).

const G := preload("res://tests/refinery_rules_grid.gd")
const TITANIUM := "TITANIUM_REFINERY"


static func run(check: Callable) -> void:
	_fields(check)
	_processing(check)
	_choice(check)
	_gives(check)


static func _linked(check: Callable, label: String, rows: Array, field_column: int, expected: bool, field_row := 0) -> void:
	var grid := G.new(rows)
	var anchor := G.at(field_column, field_row)
	var field := grid.rules.field_at(anchor["x"], anchor["y"], "TITANIUM")
	var town := G.at(0, 0)
	var reach := grid.rules.reach_from_town_key(G.OWNER, "%d,%d" % [town["x"], town["y"]])
	check.call(not field.is_empty() and grid.rules.field_linked(field, reach) == expected, "refinery link: " + label)


static func _keys(field: Dictionary) -> Array:
	var keys: Array = field["keys"].keys()
	keys.sort()
	return keys


static func _fields(check: Callable) -> void:
	var grid := G.new(["t.._", ".t._", "..xt"])
	var a := G.at(0, 0)
	var field := grid.rules.field_at(a["x"], a["y"], "TITANIUM")
	var expected := ["10,10", "11,11", "12,12", "13,12"]
	check.call(_keys(field) == expected, "field joins diagonal neighbours into one 8-connected field")
	check.call(field["id"] == "10,10", "field id is its smallest tile")
	var far := G.at(3, 2)
	check.call(grid.rules.field_at(far["x"], far["y"], "TITANIUM")["id"] == field["id"], "any tile of the field yields the same field")

	var split := G.new(["tg..t", "....."])
	var t0 := G.at(0, 0)
	var g1 := G.at(1, 0)
	var gap := G.at(2, 0)
	check.call(_keys(split.rules.field_at(t0["x"], t0["y"], "TITANIUM")) == ["10,10"], "titanium field is just its own tile")
	check.call(_keys(split.rules.field_at(g1["x"], g1["y"], "GEMS")) == ["11,10"], "gems stay apart from titanium")
	check.call(split.rules.field_at(g1["x"], g1["y"], "TITANIUM").is_empty(), "a gems tile is not a titanium field")
	check.call(split.rules.field_at(gap["x"], gap["y"], "TITANIUM").is_empty(), "a plain tile is not a field")

	_linked(check, "reaches a field 10 land tiles away", ["T.........t"], 10, true)
	_linked(check, "but not 11", ["T..........t"], 11, false)
	_linked(check, "broken by water", ["T..~..t"], 6, false)
	_linked(check, "broken by a mountain", ["T..^..t"], 6, false)
	_linked(check, "broken by unowned land", ["T.._..t"], 6, false)
	_linked(check, "broken by another player's land", ["T..e..t"], 6, false)
	_linked(check, "crosses the owner's frontier land", ["T.ff.t"], 5, true)
	_linked(check, "steps diagonally", ["T~~", "~.~", "~~t"], 2, true, 2)
	_linked(check, "reaches an owned deposit tile with the rest of the field unowned", ["T..tx"], 4, true)
	_linked(check, "an unowned lone field is never reached", ["T..x"], 3, false)
	var steps := G.new(["T.f"])
	var town := G.at(0, 0)
	var reach := steps.rules.reach_from_town(G.OWNER, town["x"], town["y"])
	check.call(reach.get("10,10") == 0 and reach.get("12,10") == 2, "reach measures land steps from the town tile")


static func _base() -> G:
	return G.new(["T..tt.", "....r.", "......"])


static func _field_of(column: int, row: int, assigned_at: int) -> Dictionary:
	var p := G.at(column, row)
	return {"x": p["x"], "y": p["y"], "assignedAt": assigned_at}


static func _eval(grid: G, resolve: Callable) -> Dictionary:
	return RefineryRulesEval.evaluate(grid.rules, grid.tiles.values(), resolve)


static func _slots(grid: G, resolve: Callable) -> Dictionary:
	return RefineryRulesEval.slot_bonuses_by_tile(_eval(grid, resolve).values())


static func _processing(check: Callable) -> void:
	var resolve := G.ring_resolver(0, 0)
	var refinery := func(status: String, column: int, row: int, assigned_at: int) -> Dictionary:
		return {"type": TITANIUM, "status": status, "refineryField": _field_of(column, row, assigned_at)}

	# +2 to every garrisoned tile of a linked field, not to its frontier tiles.
	var grid := _base()
	grid.place(1, 1, refinery.call("active", 3, 0, 1))
	var plain := {"sourceId": TITANIUM, "slots": 2}
	check.call(_slots(grid, resolve) == {"13,10": [plain], "14,10": [plain]}, "refinery gives +2 per garrisoned field tile, not the frontier one")

	# +1 more while an active booster stands on the town's ring.
	grid = _base()
	grid.place(1, 1, refinery.call("active", 3, 0, 1))
	var booster := grid.place(0, 1, {"type": "TITANIUM_SMELTER", "status": "active"})
	var boosted := [plain, {"sourceId": "TITANIUM_SMELTER", "slots": 1}]
	check.call(_slots(grid, resolve).get("13,10") == boosted, "an active booster on the ring adds +1 per tile")
	booster["economicStructure"] = {"ownerId": G.OWNER, "type": "UMBRITE_DISTILLERY", "status": "active"}
	check.call(_slots(grid, resolve).get("13,10") == [plain], "a booster of another resource does nothing")
	booster["economicStructure"] = {"ownerId": G.OWNER, "type": "TITANIUM_SMELTER", "status": "under_construction"}
	check.call(_slots(grid, resolve).get("13,10") == [plain], "a booster still being built does nothing")

	# Nothing while unlinked, inactive, unfinished, or captured.
	var unlinked := G.new(["T.~tt.", "......"])
	unlinked.place(1, 1, refinery.call("active", 3, 0, 1))
	unlinked.tile(2, 1)["terrain"] = "SEA"
	var unlinked_eval: Dictionary = _eval(unlinked, resolve)[G.key(1, 1)]
	check.call(not unlinked_eval["linked"] and RefineryRulesEval.slot_bonuses_by_tile([unlinked_eval]).is_empty(), "an unlinked refinery gives nothing")
	for status: String in ["inactive", "under_construction"]:
		var other := _base()
		other.place(1, 1, refinery.call(status, 3, 0, 1))
		check.call(_slots(other, resolve).is_empty(), "a %s refinery gives nothing" % status)
	var captured := _base()
	var held := captured.place(1, 1, refinery.call("active", 3, 0, 1))
	held["ownerId"] = G.ENEMY
	check.call(_slots(captured, resolve).is_empty(), "a refinery whose tile is held by another player gives nothing")

	# The older assignment holds a shared field.
	grid = _base()
	grid.place(1, 1, refinery.call("active", 4, 0, 50))
	grid.place(1, 0, refinery.call("active", 3, 0, 20))
	var result := _eval(grid, resolve)
	var older: Dictionary = result[G.key(1, 0)]
	var newer: Dictionary = result[G.key(1, 1)]
	check.call(older["working"] and not newer["working"] and newer["unassignedReason"] == "FIELD_TAKEN", "the older assignment holds a shared field; the newer is taken")
	check.call(RefineryRulesEval.wire_status(newer, true) == {"unassigned": true}, "the newer refinery reports unassigned")
	check.call(RefineryRulesEval.slot_bonuses_by_tile(result.values()).get("13,10") == [plain], "each processed tile is counted once")

	# A refinery that cannot work never beats (or reserves the field from) one that can.
	for label: String in ["being removed", "on a FRONTIER tile", "off any town it holds"]:
		var rival_grid := _base()
		var working := rival_grid.place(1, 1, refinery.call("active", 4, 0, 50))
		var rival: Dictionary
		if label == "being removed":
			rival = rival_grid.place(1, 0, refinery.call("removing", 3, 0, 1))
		elif label == "on a FRONTIER tile":
			rival = rival_grid.place(1, 0, refinery.call("active", 3, 0, 1))
			rival["ownershipState"] = "FRONTIER"
		else:
			rival = rival_grid.place(2, 2, refinery.call("active", 3, 0, 1))
		var all := _eval(rival_grid, resolve)
		var rival_key := G.key(int(rival["x"]) - G.ORIGIN, int(rival["y"]) - G.ORIGIN)
		var working_key := G.key(int(working["x"]) - G.ORIGIN, int(working["y"]) - G.ORIGIN)
		check.call(all[working_key]["working"], "rival %s: the working one works" % label)
		check.call(all[rival_key]["unassignedReason"] == "FIELD_TAKEN", "rival %s: it is taken" % label)
		check.call(RefineryRulesChoice.evaluate_at(rival_grid.rules, working, resolve)["working"], "rival %s: evaluating it alone still works" % label)
		check.call(RefineryRulesChoice.taken_field_ids(rival_grid.rules, G.OWNER, [rival], resolve).is_empty(), "rival %s: it reserves nothing" % label)
		check.call(RefineryRulesChoice.taken_field_ids(rival_grid.rules, G.OWNER, [working], resolve) == {"13,10": true}, "rival %s: the working one reserves the field" % label)

	# Every refinery of one town gets the same result as evaluating it alone (shared reach).
	grid = G.new(["T..tt.", "......", "...m.."])
	grid.place(1, 1, refinery.call("active", 3, 0, 1))
	grid.place(1, 0, {"type": "UMBRITE_REFINERY", "status": "active", "refineryField": _field_of(3, 2, 2)})
	grid.place(0, 1, refinery.call("active", 4, 0, 3))
	var together := _eval(grid, resolve)
	var same := together.size() == 3
	for key: String in together:
		var rec: String = grid.tiles[key]["economicStructure"]["type"]
		var rivals: Array = []
		for other: Dictionary in grid.tiles.values():
			if other.get("economicStructure") is Dictionary and other["economicStructure"]["type"] == rec:
				rivals.append(other)
		same = same and RefineryRulesEval.evaluate(grid.rules, rivals, resolve)[key] == together[key]
	check.call(same, "every refinery of one town matches evaluating it alone")
	var summary: Array = []
	for evaluation: Dictionary in together.values():
		summary.append([evaluation["working"], evaluation["processedTileKeys"].size()])
	check.call(summary == [[true, 1], [false, 0], [true, 2]], "map order: umbrite, the newer titanium (field taken), titanium")

	# Re-anchors to another owned tile of the field, unassigned once none is left.
	grid = _base()
	grid.place(1, 1, refinery.call("active", 4, 0, 1))
	var anchor := grid.tile(4, 0)
	anchor.erase("ownerId")
	anchor.erase("ownershipState")
	var re: Dictionary = _eval(grid, resolve)[G.key(1, 1)]
	check.call(re["anchor"] == {"x": G.at(3, 0)["x"], "y": G.at(3, 0)["y"]} and re["processedTileKeys"] == ["13,10"], "it re-anchors to another owned tile of the field")
	anchor.erase("resource")
	check.call(_eval(grid, resolve)[G.key(1, 1)]["anchor"] == {"x": G.at(3, 0)["x"], "y": G.at(3, 0)["y"]}, "a neighbouring field takes over when the anchor stops being a deposit")
	for key: String in ["13,10", "14,11"]:
		grid.tiles[key].erase("ownerId")
	var lost: Dictionary = _eval(grid, resolve)[G.key(1, 1)]
	check.call(lost["unassignedReason"] == "FIELD_LOST" and RefineryRulesEval.wire_status(lost, true) == {"unassigned": true}, "no owned tile left: field lost, unassigned")

	# The owner gets the field and output, others only the link.
	grid = _base()
	var mine := grid.place(1, 1, refinery.call("active", 3, 0, 1))
	var evaluation := RefineryRulesChoice.evaluate_at(grid.rules, mine, resolve)
	var f := G.at(3, 0)
	check.call(RefineryRulesEval.wire_status(evaluation, true) == {"fieldX": f["x"], "fieldY": f["y"], "linked": true, "processedTiles": 2}, "the owner sees field and output")
	check.call(RefineryRulesEval.wire_status(evaluation, false) == {"linked": true}, "others see only the link")

	# A rival on the same field is found without a per-owner list.
	grid = _base()
	grid.place(1, 0, refinery.call("active", 3, 0, 20))
	var later := grid.place(1, 1, refinery.call("active", 4, 0, 50))
	check.call(RefineryRulesChoice.evaluate_at(grid.rules, later, resolve)["unassignedReason"] == "FIELD_TAKEN", "a rival on the same field is found locally")


static func _choice(check: Callable) -> void:
	var town := "%d,%d" % [G.ORIGIN, G.ORIGIN]
	var rows := ["T..t....", "........", "..g...tt"]
	var grid := G.new(rows)
	var eligible := RefineryRulesChoice.eligible_fields(grid.rules, G.OWNER, TITANIUM, town, {})
	var listed: Array = []
	for field: Dictionary in eligible:
		listed.append([field["anchorX"], field["anchorY"], field["distance"]])
	check.call(listed == [[13, 10, 3], [16, 12, 6]], "eligible fields are listed nearest first")
	var pick := RefineryRulesChoice.choose_field(grid.rules, G.OWNER, TITANIUM, town, {})
	check.call(pick["ok"] and pick["x"] == 13 and pick["y"] == 10, "auto-pick takes the nearest free field")
	pick = RefineryRulesChoice.choose_field(grid.rules, G.OWNER, TITANIUM, town, {"13,10": true})
	check.call(pick["ok"] and pick["x"] == 16 and pick["y"] == 12, "auto-pick skips a taken field")
	pick = RefineryRulesChoice.choose_field(grid.rules, G.OWNER, "CRYSTAL_REFINERY", town, {})
	check.call(pick["ok"] and pick["x"] == 12 and pick["y"] == 12, "auto-pick finds the gems field")

	var tie := G.new(["t.T.t"])
	pick = RefineryRulesChoice.choose_field(tie.rules, G.OWNER, TITANIUM, "%d,%d" % [G.ORIGIN + 2, G.ORIGIN], {})
	check.call(pick["ok"] and pick["x"] == 10, "equal distances break by the smaller tile")

	pick = RefineryRulesChoice.choose_field(grid.rules, G.OWNER, TITANIUM, town, {}, G.at(7, 2))
	check.call(pick["ok"] and pick["x"] == 17 and pick["y"] == 12, "any tile of an explicit, linked, free field is accepted")

	var code := func(requested: Dictionary, taken := {}) -> String:
		var out := RefineryRulesChoice.choose_field(grid.rules, G.OWNER, TITANIUM, town, taken, requested)
		return "" if out["ok"] else String(out["code"])
	check.call(code.call(G.at(1, 0)) == "REFINERY_FIELD_INVALID", "choosing a non-deposit is rejected")
	var wrong := RefineryRulesChoice.choose_field(grid.rules, G.OWNER, "UMBRITE_REFINERY", town, {}, G.at(3, 0))
	check.call(not wrong["ok"] and wrong["code"] == "REFINERY_FIELD_INVALID", "choosing another resource's deposit is rejected")
	check.call(code.call(G.at(7, 2), {"16,12": true}) == "REFINERY_FIELD_TAKEN", "a taken field is rejected")
	grid.tile(5, 2)["terrain"] = "SEA"
	grid.tile(5, 1)["terrain"] = "SEA"
	grid.tile(5, 0)["terrain"] = "SEA"
	check.call(code.call(G.at(6, 2)) == "REFINERY_FIELD_UNLINKED", "an unlinked field is rejected")

	# Every tile the owner does not hold gets one code, before any resource check.
	var probe := G.new(["T..tx.Ee", "........", "x._....."])
	var all_invalid := true
	for spot: Array in [[4, 0], [0, 2], [2, 2], [6, 0], [7, 0], [30, 30]]:
		var out := RefineryRulesChoice.choose_field(probe.rules, G.OWNER, TITANIUM, town, {}, G.at(spot[0], spot[1]))
		all_invalid = all_invalid and not out["ok"] and out["code"] == "REFINERY_FIELD_INVALID" and out["message"] == "choose a deposit tile you hold"
	check.call(all_invalid, "tiles the owner does not hold are all rejected the same way (no deposit probing)")
	pick = RefineryRulesChoice.choose_field(probe.rules, G.OWNER, TITANIUM, town, {}, G.at(3, 0))
	check.call(pick["ok"] and pick["x"] == 13, "the owned tile of a mixed field is accepted")

	var none := RefineryRulesChoice.choose_field(G.new(rows).rules, G.OWNER, "UMBRITE_REFINERY", town, {})
	check.call(not none["ok"] and none["code"] == "REFINERY_NO_FIELD", "no free field linked")

	# Fields held by the owner's other refineries count as taken, except the one being reassigned.
	var held := G.new(rows)
	held.place(1, 1, {"type": TITANIUM, "status": "under_construction", "refineryField": _field_of(3, 0, 1)})
	var resolve := G.ring_resolver(0, 0)
	check.call(RefineryRulesChoice.taken_field_ids(held.rules, G.OWNER, held.tiles.values(), resolve) == {"13,10": true}, "a building refinery reserves its field")
	check.call(RefineryRulesChoice.taken_field_ids(held.rules, G.OWNER, held.tiles.values(), resolve, G.key(1, 1)).is_empty(), "except the one being reassigned")


## refineryGivesFact (client-hud-v2-refinery-gives.ts) wording on a local status.
static func _gives(check: Callable) -> void:
	var working := {"needsField": "", "working": true, "boosted": false, "fieldTiles": [1, 2, 3], "processedTileKeys": ["a", "b"]}
	var gives := func(type: String, mine: bool, building: String, status: Dictionary) -> Array: return BldyRefineryView.gives(type, mine, building, status)
	check.call(gives.call(TITANIUM, true, "active", working) == ["+4 Titanium slots · 2/3 field tiles garrisoned", ""], "gives: slots and garrisoned field tiles")
	var boosted := working.duplicate()
	boosted["boosted"] = true
	check.call(gives.call("CRYSTAL_REFINERY", true, "active", boosted) == ["+6 Crystal slots · 2/3 field tiles garrisoned", ""], "gives: a booster adds one per tile, gems read as Crystal")
	check.call(gives.call(TITANIUM, false, "active", working) == ["+2 Titanium slots per garrisoned field tile", ""], "gives: another player's refinery shows the rate")
	check.call(gives.call(TITANIUM, true, "inactive", working) == ["Nothing · switched off", "warn"], "gives: switched off")
	var cut := working.duplicate()
	cut["needsField"] = "UNLINKED"
	check.call(gives.call(TITANIUM, true, "active", cut) == ["Nothing · link broken", "warn"], "gives: link broken")
	var bare := working.duplicate()
	bare["processedTileKeys"] = []
	check.call(gives.call("UMBRITE_REFINERY", true, "active", bare) == ["Nothing · garrison its Umbrite field", "warn"], "gives: nothing garrisoned")
	check.call(gives.call("MANUFACTORY", true, "active", working).is_empty(), "gives: any other building has no refinery line")
