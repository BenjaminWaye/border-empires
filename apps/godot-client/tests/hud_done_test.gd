class_name HudDoneTest
extends RefCounted
## The orb button's suggestions, its words and where it takes presses, and this visit's results against the
## web's rules (client-visit-done.test.ts).

const TOWN := TownParityTest.TOWN
const ME := TownParityTest.ME



## The real button press, without a running game behind it.
class PressProbe extends HudDone:
	func _next() -> Dictionary:
		return {}
	func _press() -> void:
		pass


## A flight plan without the map behind it.
class ScoutProbe extends OrdersScout:
	func _refresh() -> void:
		pass
	var ended := 0
	func _end_other_picks() -> void:
		ended += 1


static func run(check: Callable) -> void:
	_nothing_left(check)
	_danger_first(check)
	_garrison(check)
	_build(check)
	_results(check)
	_presses(check)
	_press_ticks_guide(check)
	_face(check)
	_with_build(check)
	_seen(check)
	_offer_holds(check)
	_build_due(check)
	_drones(check)
	_spend(check)
	_tabs_hold_still(check)
	_recap(check)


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
	check.call(rows.map(func(row: Dictionary) -> String: return row["kind"]) == ["attack", "flag", "flag", "food"], "I'm done: attacks, then stopped flags, and nothing after them is dropped")
	check.call(rows[3]["focus"] == 7 and not rows[3].has("fix"), "I'm done: FOOD goes to the place and orders nothing")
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
	check.call(HudDoneData.results(cards, 100.0, "me") == ["+12 tiles", "−1 tile", "1 town taken", "1 built"], "I'm done: what came of this visit")
	check.call(HudDoneData.results(cards, 100.0, "me", 4).has("4 Manifests"), "I'm done: Manifests count too")
	check.call(HudDoneData.manifest_count(["trade", "urban-mintworks", "plastics"]) == 2, "I'm done: a Transformer that came along is no Manifest")
	check.call([[1.0, 3], [1.0, 5], [2.0, 5], [2.0, 6]].map(func(at: Array) -> int: return HudDoneData.manifests_this_visit(at[0], at[1])) == [0, 2, 0, 1], "I'm done: Manifests count from what the visit began with")
	check.call(HudDoneData.results(cards, 1000.0, "me").is_empty(), "I'm done: nothing from before the visit")
	var fights := [
		{"kind": "COMBAT", "occurredAt": 200, "attackerId": "me", "attackerWon": true, "pillagedGold": 35},
		{"kind": "COMBAT", "occurredAt": 202, "attackerId": "ai-1", "attackerWon": true, "pillagedGold": 9},
		{"kind": "COMBAT", "occurredAt": 201, "attackerId": "me", "attackerWon": false, "pillagedGold": 0},
		{"kind": "COMBAT_GROUP", "occurredAt": 203, "role": "ATTACKER", "attempts": 5, "captures": 2, "pillagedGold": 0},
		{"kind": "COMBAT_GROUP", "occurredAt": 204, "role": "DEFENDER", "captures": 4, "pillagedGold": 7},
	]
	check.call(HudDoneData.results(fights, 100.0, "me") == ["3 attacks won", "4 attacks beaten back", "+35 coin plundered"], "I'm done: the fights won and lost, and their plunder")


## The ring and plate open Manpower; everything inside is the action button's.
static func _presses(check: Callable) -> void:
	for phone: bool in [false, true]:
		var orb := ManpowerOrb.new()
		orb.set_compact(phone)
		orb.set_pool(692, 870)
		var face := HudDoneFace.new()
		orb.add_child(face)
		face.fit(orb)
		var middle := orb.size * 0.5
		var ring := Vector2(0, -orb.size.y * 0.43)
		var plate := orb.plate_rect().get_center()
		check.call(face._has_point(middle - face.position) and not orb._has_point(middle), "orb: the middle is the action button")
		check.call(orb._has_point(middle + ring) and not face._has_point(middle + ring - face.position), "orb: the ring opens Manpower")
		check.call(orb._has_point(plate) and not face._has_point(plate - face.position), "orb: the plate opens Manpower")
		orb.free()


## Fast playtest run 10 (pt-warlord): the middle said Manifest, so the guide's gauge step never ticked.
static func _press_ticks_guide(check: Callable) -> void:
	var was := HudPanelManpower.ever_opened
	HudPanelManpower.ever_opened = false
	var done := PressProbe.new()
	done._press_face()
	check.call(HudPanelManpower.ever_opened, "orb button: pressing it ticks the guide's gauge step")
	done.free()
	HudPanelManpower.ever_opened = was


## Fast playtest run 15 (pt-predator, pt-warlord): the button changed job between the look and the press.
static func _offer_holds(check: Callable) -> void:
	var done := HudDone.new()
	var garrison := {"kind": "garrison", "title": "Garrison 6 plots by Bromhall"}
	var flag := {"kind": "attack", "title": "You are under attack"}
	done._rows.assign([garrison])
	done._note_offer(HudDoneData.key(done._next()))
	check.call(not done._changed_under_press(), "orb button: the first offer can be pressed at once")
	done._note_offer(HudDoneData.key(garrison))
	done._rows.assign([flag, garrison])
	check.call(done._next() == garrison, "orb button: keeps its offer when something comes up ahead of it")
	done._rows.assign([flag])
	done._note_offer(HudDoneData.key(done._next()))
	check.call(done._changed_under_press(), "orb button: a press right after it changed by itself is let go")
	done.free()


static func _face(check: Callable) -> void:
	var said := func(row: Dictionary) -> String:
		var face := HudDoneData.face(row, 100)
		return "%s|%s" % [face["word"], face["sub"]]
	check.call(said.call({"kind": "attack", "title": "You are under attack", "sub": "Konrad at (3, 4)", "focus": 403}) == "Attacked|(3, 4)", "orb button: defend")
	check.call(said.call({"kind": "garrison", "title": "Garrison 6 plots by Bromhall", "sub": ""}) == "Garrison|6 by Bromhall", "orb button: garrison plots")
	check.call(said.call({"kind": "garrison", "title": "Garrison a plot by Bromhall", "sub": ""}) == "Garrison|by Bromhall", "orb button: garrison one plot")
	check.call(said.call({"kind": "build", "title": "Build at Bromhall", "sub": ""}) == "Build|at Bromhall", "orb button: build")
	check.call(said.call({"kind": "waystation", "title": "A Waystation is unopened", "sub": "", "focus": 403}) == "Activate|Waystation", "orb button: an unopened waystation")
	check.call(said.call({"kind": "town_ungarrisoned", "title": "Bromhall is not garrisoned", "sub": ""}) == "Garrison|Bromhall", "orb button: ungarrisoned town")
	check.call(said.call({"kind": "town_upgrade", "title": "Bromhall can become a City", "sub": ""}) == "Upgrade|Bromhall", "orb button: town upgrade")
	for icon: String in ["attack", "flag", "food", "garrison", "build", "upgrade", "manifest", "afc", "explore", "expand"]:
		check.call(HudKit.icon("actions/%s.svg" % icon, 34).texture != null, "orb button: %s icon" % icon)


## A finished job must not linger from the slow building check.
static func _with_build(check: Callable) -> void:
	var garrison := {"kind": "garrison", "title": "g"}
	var build := {"kind": "build", "title": "b"}
	check.call(HudDoneData.with_build([garrison], [{"kind": "attack", "title": "a"}, build]) == [build, garrison], "orb button: only the building outlives the slow check")


static func _seen(check: Callable) -> void:
	var six := {"kind": "garrison", "title": "Garrison 6 plots by Bromhall", "focus": 7}
	var five := {"kind": "garrison", "title": "Garrison 5 plots by Bromhall", "focus": 7}
	var seen := {HudDoneData.key(six): true}
	check.call(HudDoneData.still_seen(seen, [five], false) == seen, "orb button: stays looked at while flags draw the pool down")
	check.call(HudDoneData.still_seen(seen, [five], true).is_empty() and HudDoneData.still_seen(seen, [], false).is_empty(), "orb button: offered again once something started, or after it went away")


## A building already found is checked again before it is offered ahead of a garrison.
static func _build_due(check: Callable) -> void:
	var garrison := {"kind": "garrison", "title": "g", "focus": 7}
	var flag := {"kind": "flag", "title": "f", "focus": 8}
	var build := [{"kind": "build", "title": "b", "focus": 9}]
	check.call(not HudDoneData.build_check_due([garrison], [], {}), "orb button: towns are asked once the garrison was looked at")
	check.call(HudDoneData.build_check_due([garrison], build, {}), "orb button: a building found earlier is checked again")
	check.call(not HudDoneData.build_check_due([flag, garrison], build, {}), "orb button: not while a flag comes first")


## Fast playtest run 10 (pt-techtree): it said "I'm done" with 8 drones never sent.
static func _drones(check: Callable) -> void:
	var session := _full()
	var rows := HudDoneData.suggestions(session, HudScreenTownsData.rows(session), [], {}, {}, true, 8)
	session.free()
	check.call(rows.size() == 1 and rows[0]["title"] == "8 drones ready" and not rows[0].has("focus"), "I'm done: drones left are offered, with no place to send them")
	var face := HudDoneData.face(rows[0], 100)
	check.call(face["word"] == "Explore" and face["sub"] == "8 drones", "orb button: explore")
	var seen := {HudDoneData.key(rows[0]): true}
	var after := {"kind": "explore", "title": "5 drones ready", "sub": ""}
	check.call(HudDoneData.still_seen(seen, [after], false).is_empty(), "orb button: Explore comes back after a flight that leaves drones")
	check.call(HudDoneData.build_check_due(rows, [], {}), "orb button: drones left don't hold up the building check")
	var build := {"kind": "build", "title": "b"}
	check.call(HudDoneData.with_build(rows, [build]) == [build, rows[0]], "orb button: a building comes before drones")
	var scout := ScoutProbe.new()
	scout.plan = OrdersScoutPlan.new(null, null)
	scout.open_plan()
	check.call(scout.plan.active and scout.plan.stops.is_empty() and scout.ended == 1, "orb button: Explore opens an empty flight plan and ends other map picks")
	scout.plan.stops.append(5)
	scout.open_plan()
	check.call(scout.plan.stops.size() == 1, "orb button: an open flight plan keeps its stops")
	for part: Node in [scout.dock, scout.hud_parts, scout.map]:
		part.free()
	scout.free()


## Owner, 2026-12-29: "I'm done" lit up gold over a full pool with land and beacons to buy.
static func _spend(check: Callable) -> void:
	var session := _full()
	var open := TownParityTest._at(13, 10)
	var grain := TownParityTest._at(13, 11)
	session.tiles[open] = {"terrain": "LAND"}
	session.tiles[grain] = {"ownerId": ME, "ownershipState": "FRONTIER", "terrain": "LAND", "resource": "FARM"}
	session.reach["13,10"] = true
	session.reach["13,11"] = true
	var rows := HudDoneData.suggestions(session, HudScreenTownsData.rows(session), [], {}, {}, true, 0, {"index": open, "manpower": 80})
	check.call(rows.map(func(row: Dictionary) -> String: return row["kind"]) == ["beacon", "garrison", "expand"], "I'm done: a beacon, a held deposit and open land come before it: %s" % [rows])
	if rows.size() == 3:
		check.call(rows[1]["title"] == "Garrison your grain" and rows[1]["focus"] == grain and rows[2]["title"] == "1 open tile in reach" and not rows[2].has("focus"), "I'm done: open land is counted, never pointed at")
		check.call(HudDoneData.face(rows[2], 100)["sub"] == "1 open tile" and HudDoneData.face(rows[1], 100)["sub"] == "grain", "orb button: expand and a deposit")
	var next: Dictionary = rows[0].duplicate()
	next["owned"] = 1
	check.call(HudDoneData.key(rows[0]) != HudDoneData.key(next), "I'm done: the next beacon is offered once one more stands")
	var fewer: Dictionary = rows[2].duplicate()
	fewer["title"] = "9 open tiles in reach"
	check.call(HudDoneData.key(rows[2]) == HudDoneData.key(fewer), "I'm done: the count of open land alone is nothing new")
	session.tiles[grain] = {"ownerId": ME, "ownershipState": "SETTLED", "terrain": "LAND"}
	session.tiles[TownParityTest._at(30, 30)] = {"ownerId": ME, "ownershipState": "FRONTIER", "terrain": "LAND", "dockId": "d"}
	check.call(HudDoneData.open_land(session, 100.0, 20.0).get("name", "") == "dock", "I'm done: a held dock outside reach garrisons too")
	session.player["developmentProcessLimit"] = 3
	check.call(HudDone.can_build_beacon(session), "I'm done: a beacon can be built")
	session.player["afcRecovery"] = {"requiredSince": 1}
	check.call(not HudDone.can_build_beacon(session), "I'm done: no beacon without an AFC")
	session.player.erase("afcRecovery")
	session.player["activeDevelopmentProcessCount"] = 3
	check.call(not HudDone.can_build_beacon(session), "I'm done: no beacon with every slot busy")
	session.player["activeDevelopmentProcessCount"] = 0
	session.tiles.erase(TownParityTest._at(30, 30))
	session.player["manpower"] = 5
	check.call(_ask(session).is_empty(), "I'm done: nothing the pool can't pay for")
	session.free()


## A badge clearing moved the Chronicle's next tabs under the finger.
static func _tabs_hold_still(check: Callable) -> void:
	var widths := func(baseline: float) -> Array:
		var chronicle := HudScreenChronicle.new()
		chronicle.updates_baseline = baseline
		var row: Control = chronicle._tabs(true)
		var badges := row.find_children("Badge", "", true, false).size()
		var out := row.find_children("*", "Button", true, false).map(func(tab: Button) -> float: return tab.get_combined_minimum_size().x)
		row.free()
		return [badges, out]
	var with_badge: Array = widths.call(0.0)
	var without: Array = widths.call(9.0e15)
	check.call(with_badge[0] == 1 and without[0] == 0 and with_badge[1].size() == 4, "Chronicle tabs: the badge shows and clears")
	check.call(with_badge[1] == without[1], "Chronicle tabs: a badge clearing moves no tab")


## The full-screen recap, against client-visit-recap.test.ts.
static func _recap(check: Callable) -> void:
	var hour := 3600000.0
	check.call([40 * 60000.0, hour, 14.63 * hour, 53 * hour].map(HudDoneRecap.headline_ahead) == ["40m", "1h", "14h", "2d"], "recap: the headline is in whole hours and days")
	var list := HudDoneRecap.stats(["+1,271 tiles", "−3 tiles", "1 town lost", "8 built"])
	check.call(list.map(func(stat: Dictionary) -> int: return stat["value"]) == [1271, 8, 3, 1] and not list[1]["loss"] and list[2]["loss"] and list[3]["loss"], "recap: every result is a figure, losses last")
	var title := func(results: Array) -> String: return HudDoneRecap.title(HudDoneRecap.stats(results))
	check.call(title.call(["+271 tiles", "2 towns taken"]) == "Conqueror" and title.call(["+2 tiles", "8 built"]) == "A bigger empire" and title.call(["−2 tiles"]) == "Until next time", "recap: named after the best thing in it")
	check.call(title.call(["+2 tiles", "8 built", "−300 tiles"]) == "Hard fought" and title.call(["1 attack won", "3 towns lost"]) == "Hard fought" and title.call(["2 towns taken", "−3 tiles"]) == "Conqueror", "recap: no boast over a visit that lost more than it took")
	check.call(HudDoneRecap.close_label("Android") == "Close app" and HudDoneRecap.close_label("macOS") == "Close game" and HudDoneRecap.close_label("iOS") == "", "recap: the way out each system has")
	# Owner, 2026-12-29: it said 14h 38m with the next batch due in 2h 54m.
	var session := TownParityTest._session()
	session.player.merge({"manpower": 126.0, "manpowerCap": 1818.0, "manpowerRegenPerMinute": 1.5, "nextManpowerBatchAmount": 353.0}, true)
	session._clock_offset += HudScreenTownsData.next_refill_at(session.self_id, session.now_ms()) - session.now_ms() - 2.9 * hour
	var ahead := HudScreenChronicleAhead.forecast(session, [], null)
	check.call(HudDoneRecap.headline_ahead(float(ahead["return_in"])) == "2h" and ahead["reason"] == "the next manpower batch lands", "recap: see you when the next manpower batch lands")
	session.free()


## Review of PR #3434: the recap was rebuilt every 5 s, which lost presses and jumped the scroll to the top.
static func run_live(tree: SceneTree, check: Callable) -> void:
	var recap := HudDoneRecap.new()
	tree.root.add_child(recap)
	recap.start()
	var ahead := func(batch: String) -> Dictionary:
		var items: Array = [{"text": batch, "in": 7200000.0}]
		for i in 40:
			items[0]["text"] += "\nline"  # taller than any window
		return {"items": items, "return_in": 7200000.0}
	recap.fill(ahead.call("in 2h"), ["+271 tiles"], 126)
	for i in 3:
		await tree.process_frame
	var buttons := recap.find_children("*", "Button", true, false)
	recap._scroll.scroll_vertical = 200
	var at := recap._scroll.scroll_vertical
	recap.fill(ahead.call("in 1h 59m"), ["+271 tiles"], 126)
	for i in 3:
		await tree.process_frame
	check.call(at > 0 and recap._scroll.scroll_vertical == at, "recap: the scroll stays put when the times change")
	check.call(not buttons.is_empty() and recap.find_children("*", "Button", true, false) == buttons, "recap: so do its buttons")
	recap.queue_free()
