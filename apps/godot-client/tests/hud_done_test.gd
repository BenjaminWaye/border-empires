class_name HudDoneTest
extends RefCounted
## The "I'm done" lamp's suggestions and this visit's results against the
## web's rules (client-visit-done.test.ts).

const TOWN := TownParityTest.TOWN
const ME := TownParityTest.ME


static func run(check: Callable) -> void:
	_nothing_left(check)
	_danger_first(check)
	_garrison(check)
	_build(check)
	_results(check)
	_crown(check)


static func _ask(session: LiveSession, needs: Array = [], incoming := {}, fix := {}, builds := false) -> Array:
	return HudDoneData.suggestions(session, HudScreenTownsData.rows(session), needs, incoming, fix, builds)


## Every plot garrisoned and built on: nothing to do.
static func _full() -> LiveSession:
	var session := TownParityTest._session()
	for index: int in session.tiles:
		if index != TOWN:
			session.tiles[index] = TownParityTest._mine(TownParityTest._works("AETHER_CONDENSER"))
	return session


static func _nothing_left(check: Callable) -> void:
	var session := _full()
	check.call(_ask(session, [], {}, {}, true).is_empty(), "I'm done: nothing to suggest with nothing to do, however much manpower is left")
	session.free()


static func _danger_first(check: Callable) -> void:
	var session := _full()
	var soon := session.now_ms() + 60000.0
	var rival := TownParityTest._at(20, 20)
	session.tiles[rival] = {"ownerId": "p2", "ownershipState": "SETTLED", "terrain": "LAND"}
	var incoming := {
		TownParityTest._at(11, 10): {"attackerName": "Mira", "resolvesAt": soon + 5000.0},
		TownParityTest._at(9, 10): {"attackerName": "Konrad", "resolvesAt": soon},
		rival: {"attackerName": "Konrad", "resolvesAt": soon},
		TownParityTest._at(9, 9): {"attackerName": "Konrad", "resolvesAt": session.now_ms() - 1000.0},
	}
	var needs := [["AFC upgrade ready", "", -2], ["Flag (8, 9) stalled", "No target in range", 5], ["Flag (3, 3) stopped", "", 6]]
	var rows := _ask(session, needs, incoming, {"label": "Garrison grain", "index": 7})
	check.call(rows.map(func(row: Dictionary) -> String: return row["kind"]) == ["attack", "flag", "flag"], "I'm done: attacks, then stopped flags, three at most")
	check.call(rows[0]["title"] == "2 of your tiles are under attack" and rows[0]["sub"] == "Konrad at (9, 10)" and rows[0]["focus"] == TownParityTest._at(9, 10), "I'm done: the soonest attack on our own land")
	session.free()


static func _garrison(check: Callable) -> void:
	var session := _full()
	for dx in range(-1, 2):
		session.tiles[TownParityTest._at(10 + dx, 9)] = {"ownerId": ME, "ownershipState": "FRONTIER", "terrain": "LAND"}
		session.reach["%d,9" % (10 + dx)] = true
	var rows := _ask(session)
	check.call(rows.size() == 1 and rows[0]["title"] == "Garrison 3 plots by Aelwatch" and rows[0]["sub"] == "60 manpower" and rows[0]["focus"] == TOWN, "I'm done: garrison the town's open plots")
	session.player["manpower"] = 45
	check.call(_ask(session)[0]["title"] == "Garrison 2 plots by Aelwatch", "I'm done: only as many as the pool pays for")
	session.player["manpower"] = 19
	check.call(_ask(session).is_empty(), "I'm done: no garrison the pool can't pay for")
	session.free()


static func _build(check: Callable) -> void:
	var session := TownParityTest._session()
	check.call(_ask(session).is_empty(), "I'm done: the slow build check is skipped unless asked for")
	var rows := _ask(session, [], {}, {}, true)
	check.call(rows.size() == 1 and rows[0]["title"] == "Build at Aelwatch" and rows[0]["focus"] == TOWN, "I'm done: a building to start on an open plot")
	session.player["activeDevelopmentProcessCount"] = 3
	check.call(_ask(session, [], {}, {}, true).is_empty(), "I'm done: no building with every slot busy")
	session.free()


static func _results(check: Callable) -> void:
	var cards := [
		{"kind": "TERRITORY_FLIP_GROUP", "occurredAt": 200, "direction": "GAINED", "tileCount": 12},
		{"kind": "TERRITORY_FLIP_GROUP", "occurredAt": 210, "direction": "LOST", "tileCount": 1},
		{"kind": "BUILDING_COMPLETED", "occurredAt": 220},
		{"kind": "TOWN_CAPTURED", "occurredAt": 230},
		{"kind": "BUILDING_COMPLETED", "occurredAt": 50},
	]
	check.call(HudDoneData.results(cards, 100.0) == ["+12 tiles", "−1 tile", "1 town taken", "1 built"], "I'm done: what came of this visit")
	check.call(HudDoneData.results(cards, 1000.0).is_empty(), "I'm done: nothing from before the visit")


## The crown takes presses on its own band, never on the orb's face or beside it.
static func _crown(check: Callable) -> void:
	for phone: bool in [false, true]:
		var orb := ManpowerOrb.new()
		orb.set_compact(phone)
		orb.position = Vector2(300, 500)
		var lamp := HudDoneLamp.new()
		lamp.fit(orb)
		var middle := orb.position + orb.size * 0.5 - lamp.position
		var above := Vector2(0, -(orb.size.y * 0.5 + 8.0))
		check.call(lamp._has_point(middle + above), "I'm done: the band above the orb is pressed")
		check.call(not lamp._has_point(middle) and not lamp._has_point(middle + Vector2(0, -orb.size.y * 0.4)), "I'm done: the orb's face still opens Manpower")
		check.call(not lamp._has_point(middle - above) and not lamp._has_point(Vector2(1, 1)), "I'm done: nothing below or in the corners")
		orb.free()
		lamp.free()
