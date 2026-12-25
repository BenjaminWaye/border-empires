class_name MarchApprovalTest
extends RefCounted
## Expand To attacks only what the player approved, and the March sheet names
## the building a beaten-back fight could cost (fix check 2026-12-24).


static func run(check: Callable) -> void:
	var owners := {"11,10": "foe", "12,10": "me"}
	var owner_at := func(point: Dictionary) -> String: return String(owners.get("%d,%d" % [point["x"], point["y"]], ""))
	var steps := [
		{"action": "EXPAND", "target": {"x": 10, "y": 10}},
		{"action": "ATTACK", "target": {"x": 11, "y": 10}},
		{"action": "ATTACK", "target": {"x": 12, "y": 10}},
	]
	var approval := OrdersAttackApproval.from_steps(steps, "me", owner_at)
	check.call(approval == {"remaining": 1, "owners": ["foe"]}, "an attack already won is not approved again")
	check.call(OrdersAttackApproval.covers(approval, "ATTACK", "foe", false), "the approved attack goes")
	check.call(not OrdersAttackApproval.covers(approval, "ATTACK", "other", false), "another House needs a new yes")
	OrdersAttackApproval.spend(approval, "EXPAND")
	check.call(int(approval["remaining"]) == 1, "a claim spends no attack")
	OrdersAttackApproval.spend(approval, "ATTACK")
	check.call(not OrdersAttackApproval.covers(approval, "ATTACK", "foe", false), "a quote of one attack allows one")
	check.call(OrdersAttackApproval.covers(approval, "EXPAND", "", false), "claims always go")
	check.call(OrdersAttackApproval.covers({}, "ATTACK", "barbarian-1", true) and not OrdersAttackApproval.covers({}, "ATTACK", "foe", true), "a chase hits only Insurgents freely")

	check.call(OrdersAttackApproval.from_steps(steps, "me", owner_at, 2) == {"remaining": 0, "owners": []}, "an attack the server already fought is spent")
	var named := [{"action": "ATTACK", "ownerId": "foe", "target": {"x": 11, "y": 10}}]
	check.call(OrdersAttackApproval.from_steps(named, "me", func(_point: Dictionary) -> String: return "other") == {"remaining": 1, "owners": ["foe"]}, "the yes stays with the House it named")
	var two := [{"action": "EXPAND"}, {"action": "ATTACK", "ownerId": "foe"}, {"action": "ATTACK", "ownerId": "foe"}]
	var one := {"remaining": 1, "owners": ["foe"]}
	check.call(OrdersAttackApproval.covered_steps(two, one, false).size() == 2 and one["remaining"] == 1, "the server gets only the approved attacks")
	check.call(not OrdersAttackApproval.spend(one, "ATTACK", "barbarian-1", true) and OrdersAttackApproval.spend(one, "ATTACK", "foe", true), "a chase's fights with Insurgents spend nothing")
	var risk: String = MarchNotes.MARCH_LAUNCH_TILE_RISK
	check.call(MarchNotes.sheet_note("me", {}, 0.0, -1.0, 0.0, "", 1.0, "", "", true).contains(risk) and not MarchNotes.sheet_note("me", {}, 0.0, -1.0, 0.0, "", 1.0, "").contains(risk), "rival land on the way to an empty target is a risk too")

	var depot := {"ownerId": "me", "economicStructure": {"type": "ANCILLARY_DEPOT", "ownerId": "me"}}
	var forted := depot.duplicate(true)
	forted["fort"] = {"ownerId": "me", "status": "active"}
	var building_at := func(tile: Dictionary) -> String: return "Ancillary Depot" if tile.has("economicStructure") else ""
	var stakes := func(tiles: Dictionary) -> String:
		return MarchStakes.line("me", [Vector2i(5, 5), Vector2i(6, 5)], Vector2i(20, 20), func(x: int, y: int) -> Dictionary: return tiles.get(Vector2i(x, y), {}), building_at, 0.0)
	check.call(stakes.call({Vector2i(4, 5): depot}) == "\nCould lose Ancillary Depot (4, 5)", "the building next to the fight is named")
	check.call(stakes.call({Vector2i(5, 4): depot, Vector2i(4, 6): {"ownerId": "me", "town": {"name": "Varn"}}}) == "\nCould lose Varn (4, 6) and 1 more", "a town comes first")
	check.call(stakes.call({Vector2i(4, 5): forted, Vector2i(1, 5): depot, Vector2i(4, 4): {"ownerId": "me"}}) == "", "forts, distance and bare land name nothing")
