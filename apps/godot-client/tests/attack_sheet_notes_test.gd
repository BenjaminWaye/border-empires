extends RefCounted
## The attack sheet's notes against client-attack-sheet-notes.test.ts (fast playtest run 9, pt-warlord).

const P := preload("res://tests/march_parity_test.gd")
const Region := preload("res://tests/region_attack_test.gd")


class NoBuildings extends OrdersSelectConfirm:
	func building_name(_state: Dictionary) -> String:
		return ""


static func run(check: Callable) -> void:
	var text := AttackSheetNotes.compose(["Spends 20 MP", ""], ["Risk one\nRisk two", ""], ["Flag fills in ~6m", "", "Growth"])
	check.call(text == "Spends 20 MP\n⚠ Risk one\n⚠ Risk two\nFlag fills in ~6m · Growth", "price first, warnings marked, the rest on one line: %s" % text)
	var label := AttackSheetNotes.new()
	label.show_notes(text)
	check.call(label.raw == text and label.text.count("[color=") == 2 and label.visible, "only the warnings are amber")
	label.show_notes("")
	check.call(not label.visible, "nothing to say hides the notes")
	label.free()

	var hub := Region._strip(3)
	var targets := [P._at(6, 5), P._at(7, 5)]
	var flag: Dictionary = hub.session.tiles[P._at(5, 5)]["muster"]
	var commits := {targets[0]: 25, targets[1]: 60}
	check.call(not hub.launch._notes(targets, commits).contains("May draw on"), "a waiting flag is no warning")
	flag.merge({"mode": "MARCH", "commitManpower": 594, "targetX": 30, "targetY": 10, "amount": 480}, true)
	check.call(hub.launch._notes(targets, commits).contains("⚠ May draw on your flag marching to (30, 10)"), "an attack that eats a marching flag says so")
	flag.merge({"targetX": 6, "targetY": 5}, true)
	check.call(not hub.launch._notes([targets[0]], commits).contains("May draw on"), "attacking the march's own target is no warning")
	check.call(hub.launch._notes(targets, commits).contains("May draw on"), "but the other tiles of that attack may drain it")
	hub.session.tiles[P._at(4, 5)] = {"ownerId": hub.session.self_id, "ownershipState": "SETTLED", "muster": {"ownerId": hub.session.self_id, "mode": "HOLD", "amount": 200}}
	hub.launch.gate.orders.state.flags[P._at(4, 5)] = hub.session.tiles[P._at(4, 5)]["muster"]
	check.call(not hub.launch._notes(targets, commits).contains("May draw on"), "a waiting flag that can pay covers it")
	hub.launch.gate.orders.state.incoming[P._at(4, 5)] = {"resolvesAt": hub.session.now_ms() + 60000.0, "attackerName": "Foe"}
	check.call(hub.launch._notes(targets, commits).contains("May draw on"), "not while it is under siege")
	hub.launch.gate.orders.state.incoming.erase(P._at(4, 5))
	hub.launch.gate.orders.state.flags.erase(P._at(4, 5))
	hub.session.tiles.erase(P._at(4, 5))
	for target: int in targets:
		hub.session.tiles[target]["reachOwnerId"] = "foe"
	check.call(hub.launch._notes(targets, commits).split("\n")[1].begins_with("Can't be garrisoned until "), "land in a rival's reach says it can't be garrisoned yet")
	hub.session.tiles[targets[0]]["economicStructure"] = {"type": "RELAY_BEACON"}
	check.call(hub.launch._notes(targets, commits).contains("1 of 2 tiles can't be garrisoned"), "a beacon garrisons anywhere, so it isn't counted")
	check.call(not hub.launch._notes(targets, commits).contains("Out of reach"), "no reach warning before a sheet opened")
	hub.launch._reachable = [targets[0]]
	hub.session.tiles[P._at(5, 5)]["ownerId"] = "foe"
	check.call(hub.launch._notes(targets, commits).contains("⚠ Out of reach"), "losing the launch land while the sheet is open warns")
	hub.session.tiles[P._at(5, 5)]["ownerId"] = hub.session.self_id
	check.call(not hub.launch._notes(targets, commits).contains("Out of reach"), "taking it back clears the warning")
	check.call(not hub.launch._notes(targets, commits).contains("coin"), "a House's land promises no camp coin")
	var gate: OrdersAttackGate = hub.launch.gate
	var camp_flag := P._at(5, 5)
	hub.session.tiles[camp_flag]["muster"].merge({"amount": 98, "inFlightCount": 3}, true)
	hub.session.tiles[targets[0]]["ownershipState"] = "SETTLED"
	gate.set_commit(targets[0], 60)
	gate._sent["c-busy"] = targets[0]
	gate._sent_from["c-busy"] = camp_flag
	gate._on_raw("ERROR", {"commandId": "c-busy", "code": "INSUFFICIENT_MUSTER"})
	check.call(gate.available_at(camp_flag) == 59, "a flag refused for its own fights can't give that much yet")
	hub.session.tiles[camp_flag]["muster"]["inFlightCount"] = 2
	check.call(gate.available_at(camp_flag) == 98, "one of its fights over, it can")
	hub.session.tiles[targets[0]].erase("economicStructure")
	var real := hub.select.confirm
	hub.select.confirm = NoBuildings.new()
	hub.session.tiles[targets[0]].merge({"ownerId": "barbarian-1", "ownershipState": "SETTLED"}, true)
	check.call(hub.launch._notes(targets, commits).contains("Camp taken: +10 coin"), "a camp says what it pays")
	hub.select.confirm.free()
	hub.select.confirm = real
	P._drop(hub)
