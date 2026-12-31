class_name MarchLateResultTest
extends RefCounted
## A march whose end overtakes its last strike's result: results come on the
## control socket and tile updates on the bulk one, in no fixed order
## (client-march-held-end.test.ts).

const P := preload("res://tests/march_parity_test.gd")


static func run(check: Callable) -> void:
	_overtaken(check)
	_flag_lost(check)
	_no_result(check)
	_claims(check)


## A desk with a march on Aelwatch at (6, 5), and one strike on it already due.
static func _desk(start := {}, due_in := 0.0) -> P.Desk:
	var session := P._session()
	P._own(session, 4, 5, {"muster": P._marching(6, 5)})
	P._enemy(session, 6, 5, {"town": {"name": "Aelwatch"}})
	var desk := P.Desk.new(session)
	var body := {"commandId": P._strike(1, 6)["commandId"], "origin": {"x": 5, "y": 5}, "target": {"x": 6, "y": 5}, "musterOrigin": {"x": 4, "y": 5}, "resolvesAt": session.now_ms() + due_in}
	body.merge(start, true)
	session.raw.emit("COMBAT_START", body)
	return desk


static func _reached() -> Dictionary:
	return {"muster": P._marching(6, 5, {"mode": "HOLD", "awaitingOrders": {"at": 99}})}


static func _overtaken(check: Callable) -> void:
	var flag := P._at(4, 5)
	var town := P._at(6, 5)
	var whole := "March complete · Took (6, 5). +1 tile · 1 town taken · −300 manpower · +1 score once garrisoned"
	var desk := _desk()
	desk.delta({town: {"ownerId": "me"}, flag: _reached()})
	desk.results._process(0.0)
	check.call(desk.session.chronicle.is_empty(), "a march waits for its last strike's result")
	desk.session.raw.emit("COMBAT_RESULT", P._strike(1, 6))
	desk.results._process(0.0)
	desk.results._process(0.0)
	check.call(desk.log_line() == whole and desk.session.chronicle.size() == 1, "then counts its tile, manpower and town, once: %s" % desk.log_line())
	desk.done()

	desk = _desk()
	desk.delta({town: {"ownerId": "me"}})
	desk.session.raw.emit("COMBAT_RESULT", P._strike(1, 6))
	desk.delta({flag: _reached()})
	check.call(desk.log_line() == whole, "a town whose tile turned ours first still counts: %s" % desk.log_line())
	desk.done()

	desk = _desk()
	desk.delta({flag: _reached()})
	desk.delta({flag: {"muster": P._marching(9, 5)}})
	desk.session.raw.emit("COMBAT_RESULT", P._strike(1, 6))
	desk.results._process(0.0)
	desk.delta({flag: {"muster": P._marching(9, 5, {"mode": "HOLD", "awaitingOrders": {"at": 200}})}})
	check.call(desk.log_line(1) == whole and desk.log_line(0) == "March complete · Took (9, 5).", "a late result stays out of the flag's next march")
	desk.done()


static func _flag_lost(check: Callable) -> void:
	# No travel time: the start names no flag, and the strike launches from the flag tile.
	var desk := _desk({"musterOrigin": null, "origin": {"x": 4, "y": 5}})
	desk.delta({P._at(4, 5): {"ownerId": "foe", "muster": null}})
	check.call(desk.cards.is_empty(), "a lost flag waits for the strike that lost it")
	desk.session.raw.emit("COMBAT_RESULT", P._strike(1, 6, {"attackerWon": false, "origin": {"x": 4, "y": 5}, "changes": [{"x": 4, "y": 5, "ownerId": "foe"}]}))
	desk.results._process(0.0)
	check.call(desk.cards == [["Lost your flag at (4, 5)", "Its march on (6, 5) is over. +0 tiles · 1 tile lost · −300 manpower", "warn"]], "then counts the tile it lost: %s" % [desk.cards])
	desk.done()


static func _no_result(check: Callable) -> void:
	var desk := _desk()
	desk.delta({P._at(4, 5): _reached()})
	for held: Dictionary in desk.results._held:
		held["until"] = 0
	desk.results._process(0.0)
	check.call(desk.log_line() == "March complete · Took (6, 5).", "a result that never comes is not waited for forever")
	var flag := P._at(4, 5)
	desk.delta({flag: {"muster": P._marching(9, 5)}})
	desk.session.raw.emit("COMBAT_RESULT", P._strike(1, 6))
	desk.delta({flag: {"muster": P._marching(9, 5, {"mode": "HOLD", "awaitingOrders": {"at": 200}})}})
	check.call(desk.log_line() == "March complete · Took (9, 5).", "and once it does, it is not the next march's: %s" % desk.log_line())
	desk.done()
	for due: float in [60000.0, -60000.0]:
		desk = _desk({}, due)
		desk.delta({P._at(4, 5): _reached()})
		check.call(desk.log_line() == "March complete · Took (6, 5).", "a strike not due, or long dropped, holds nothing up")
		desk.done()


## A step that claims open ground is answered with FRONTIER_RESULT, never COMBAT_RESULT.
static func _claims(check: Callable) -> void:
	var desk := _desk()
	desk.session.raw.emit("FRONTIER_RESULT", {"commandId": P._strike(1, 6)["commandId"], "actionType": "EXPAND", "origin": {"x": 5, "y": 5}, "target": {"x": 6, "y": 5}, "manpowerDelta": -10.0})
	desk.delta({P._at(4, 5): _reached()})
	check.call(desk.log_line() == "March complete · Took (6, 5). +1 tile · 1 town taken · −10 manpower · +1 score once garrisoned", "a landed claim counts and holds nothing up: %s" % desk.log_line())
	desk.done()
	# Launched from its own flag tile, a step names no flag; that flag is gone when it lands, and the march isn't its.
	desk = _desk({"musterOrigin": null, "origin": {"x": 20, "y": 20}}, 60000.0)
	desk.session.raw.emit("FRONTIER_RESULT", {"commandId": P._strike(1, 6)["commandId"], "actionType": "EXPAND", "origin": {"x": 20, "y": 20}, "target": {"x": 6, "y": 5}, "manpowerDelta": -10.0})
	desk.delta({P._at(4, 5): _reached()})
	check.call(desk.log_line() == "March complete · Took (6, 5).", "another flag's claim is never guessed into a march: %s" % desk.log_line())
	desk.done()
