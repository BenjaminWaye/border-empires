class_name MarchParityTest
extends RefCounted
## March results and lost AFC alerts, the March and attack sheets' checks
## before Go, and what muster flags give back, hold and need, against the
## web's own tests (client-march-summary, client-afc-lost-alert,
## client-march-sheet-truth, client-muster-disband-refund,
## client-muster-blocked-fill, client-launch-attack-flag-holds,
## client-muster-attack-gate paused-flag regression).

const W := 80
const H := 80


## A session that records what it would send.
class FakeSession extends LiveSession:
	var out: Array = []

	func command(type: String, fields := {}) -> String:
		out.append([type, fields])
		return "cmd-%d" % out.size()

	func send(type: String, fields := {}) -> void:
		out.append([type, fields])

	func types() -> Array:
		return out.map(func(entry: Array) -> String: return entry[0])


static func _session() -> FakeSession:
	var session := FakeSession.new()
	var world := WorldData.new()
	world.width = W
	world.height = H
	world.terrain.resize(W * H)
	world.terrain.fill(WorldData.TERRAIN_LAND)
	world.hills.resize(W * H)
	world.shade.resize(W * H)
	world.biome.resize(W * H)
	session.world = world
	session.self_id = "me"
	session.player = {"id": "me", "manpower": 1000.0, "manpowerCap": 1000.0, "musterFlagLimit": 2}
	return session


static func _at(x: int, y: int) -> int:
	return y * W + x


static func _own(session: LiveSession, x: int, y: int, extra := {}) -> void:
	var tile := {"terrain": "LAND", "ownerId": "me", "ownershipState": "SETTLED"}
	tile.merge(extra, true)
	session.tiles[_at(x, y)] = tile


static func _enemy(session: LiveSession, x: int, y: int, extra := {}) -> void:
	var tile := {"terrain": "LAND", "ownerId": "foe", "ownershipState": "SETTLED"}
	tile.merge(extra, true)
	session.tiles[_at(x, y)] = tile


## One bare hub for every check (making its parts is slow), with fresh orders
## state, attack gate and launch for this session, and no HUD.
static var _shared: Orders


static func _hub(session: FakeSession) -> Orders:
	if _shared == null:
		_shared = Orders.new()
	var hub := _shared
	for part: Node in [hub.state, hub.gate, hub.launch]:
		part.free()
	hub.state = OrdersState.new()
	hub.gate = OrdersAttackGate.new()
	hub.launch = OrdersLaunch.new()
	hub.session = session
	hub.world = session.world
	hub.state.setup(session, session.world)
	for part: Object in [hub.gate, hub.launch]:
		part.set("orders", hub)
		part.set("session", session)
		part.set("world", session.world)
	hub.launch.gate = hub.gate
	return hub


static func _drop(hub: Orders) -> void:
	hub.session.client.free()
	hub.session.free()


static func _free_shared() -> void:
	for part: Node in [_shared.state, _shared.targeting, _shared.map, _shared.battle, _shared.tracker, _shared.sheet._card, _shared.sheet, _shared.reports, _shared.alerts, _shared.select, _shared.gate, _shared.effort, _shared.launch, _shared.battle_screen, _shared.results]:
		part.free()
	_shared.free()
	_shared = null


static func run(check: Callable) -> void:
	_march_results(check)
	_strike_matching(check)
	_lost_afcs(check)
	_route(check)
	_truth(check)
	_march_sheet(check)
	_attack_sheet(check)
	_flag_figures(check)
	_gate(check)
	_free_shared()


## Marks, cards and the session behind one OrdersMarchResults.
class Desk:
	var session: FakeSession
	var state := OrdersState.new()
	var results := OrdersMarchResults.new()
	var marks: Array = []
	var cards: Array = []

	func _init(live: FakeSession) -> void:
		session = live
		state.setup(live, live.world)
		results.setup(live, state, func(index: int, label: String) -> void: marks.append([index, label]), func(text: String, title: String, tone: String) -> void: cards.append([title, text, tone]))

	## A tile update as LiveSession hands it out: raw first, then the applied tiles.
	func delta(changes: Dictionary, type := "TILE_DELTA_BATCH") -> void:
		session.raw.emit(type, {"type": type})
		for index: int in changes:
			var tile: Dictionary = session.tiles.get(index, {})
			for key: String in changes[index]:
				if changes[index][key] == null:
					tile.erase(key)
				else:
					tile[key] = changes[index][key]
			session.tiles[index] = tile
		session.tiles_changed.emit(PackedInt32Array(changes.keys()))

	func log_line(at := 0) -> String:
		return String(session.chronicle[at]["text"]) if session.chronicle.size() > at else ""

	func done() -> void:
		results.free()
		state.free()
		session.client.free()
		session.free()


static func _marching(aim_x := 7, aim_y := 5, extra := {}) -> Dictionary:
	var muster := {"ownerId": "me", "amount": 400, "mode": "MARCH", "targetX": aim_x, "targetY": aim_y, "setAt": 1.0}
	muster.merge(extra, true)
	return muster


static func _ended(extra: Dictionary, aim_y := 5) -> Dictionary:
	var muster := _marching(7, aim_y, {"mode": "HOLD"})
	muster.merge(extra, true)
	return muster


static func _strike(n: int, x: int, extra := {}) -> Dictionary:
	var body := {"commandId": "territory-auto:muster-march:me:%d" % n, "attackType": "ATTACK", "attackerWon": true, "origin": {"x": x - 1, "y": 5}, "target": {"x": x, "y": 5}, "manpowerDelta": -300.0, "changes": [{"x": x, "y": 5, "ownerId": "me"}]}
	body.merge(extra, true)
	return body


static func _desk(muster := {}) -> Desk:
	var session := _session()
	_own(session, 4, 5, {"muster": muster if not muster.is_empty() else _marching()})
	return Desk.new(session)


static func _march_results(check: Callable) -> void:
	var flag := _at(4, 5)
	var desk := _desk()
	for body: Dictionary in [_strike(1, 5), _strike(2, 6), _strike(2, 6)]:
		desk.session.raw.emit("COMBAT_RESULT", body)
	check.call(desk.cards.is_empty() and desk.marks.is_empty(), "a march's strikes announce nothing by themselves")
	desk.delta({flag: {"muster": _ended({"awaitingOrders": {"at": 99, "x": 7, "y": 5}})}})
	check.call(desk.log_line() == "March complete · Took (7, 5). +2 tiles · −600 manpower · +2 score once garrisoned", "a won march logs its totals, a resent strike once: %s" % desk.log_line())
	check.call(desk.marks == [[_at(7, 5), "March: +2 tiles, −600 MP · +2 score once garrisoned"]] and desk.cards.is_empty(), "a won march marks its target and takes no card")
	desk.delta({flag: {"muster": _ended({"awaitingOrders": {"at": 99, "x": 7, "y": 5}})}})
	check.call(desk.session.chronicle.size() == 1, "an ended march is announced once")
	desk.done()

	desk = _desk(_marching(7, 5, {"marchStopped": {"x": 1, "y": 1, "at": 5}}))
	desk.session.raw.emit("COMBAT_RESULT", _strike(1, 5))
	desk.delta({flag: {"muster": _ended({"marchStopped": {"x": 7, "y": 5, "at": 99}})}})
	check.call(desk.cards == [["March stopped short", "Couldn't reach (7, 5). +1 tile · −300 manpower · +1 score once garrisoned", "warn"]], "a march that stopped short takes the warn card")
	desk.done()

	desk = _desk(_marching(7, 5, {"marchStopped": {"x": 1, "y": 1, "at": 5}}))
	desk.delta({flag: {"muster": _ended({"marchStopped": {"x": 1, "y": 1, "at": 5}, "awaitingOrders": {"at": 99}})}})
	check.call(desk.log_line() == "March complete · Took (7, 5)." and desk.marks == [[_at(7, 5), "March reached"]], "a stale stop stamp is ignored and unseen strikes give no numbers")
	desk.done()

	desk = _desk()
	desk.delta({flag: {"ownerId": "foe", "ownershipState": "FRONTIER"}})
	check.call(desk.cards == [["Lost your flag at (4, 5)", "Its march on (7, 5) is over.", "warn"]], "a flag tile that changed hands is a lost flag, even with the muster left out")
	desk.done()

	desk = _desk()
	desk.session.raw.emit("COMBAT_RESULT", _strike(1, 5, {"attackerWon": false, "changes": [{"x": 4, "y": 5, "ownerId": "foe"}]}))
	desk.delta({flag: {"muster": null}})
	check.call(desk.cards == [["Lost your flag at (4, 5)", "Its march on (7, 5) is over. +0 tiles · 1 tile lost · −300 manpower", "warn"]], "a failed strike from the flag tile loses the flag")
	desk.done()

	desk = _desk()
	desk.delta({flag: {"muster": _ended({})}})
	check.call(desk.session.chronicle.is_empty() and desk.marks.is_empty(), "a march cancelled before it struck says nothing")
	desk.done()

	desk = _desk()
	desk.session.raw.emit("COMBAT_RESULT", _strike(1, 5))
	desk.delta({flag: {"muster": _marching(9, 9)}})
	desk.delta({flag: {"muster": _marching(9, 9, {"mode": "HOLD", "awaitingOrders": {"at": 99}})}})
	check.call(desk.session.chronicle.size() == 1 and desk.log_line() == "March complete · Took (9, 9).", "a re-aimed march drops the old totals")
	desk.done()

	desk = _desk()
	desk.delta({flag: {"muster": _ended({"awaitingOrders": {"at": 99}})}}, "CHUNK_FULL")
	check.call(desk.session.chronicle.is_empty(), "a map snapshot announces nothing")
	desk.done()

	var tally := MarchTally.new()
	tally.add(_strike(1, 5), "me", Vector2i(4, 5), {"ownerId": "foe", "town": {}, "afc": {"ownerId": "foe"}})
	tally.add(_strike(2, 6, {"changes": null, "manpowerDelta": -13.4}), "me", Vector2i(4, 5), {})
	tally.add(_strike(3, 6, {"attackerWon": false, "changes": [{"x": 5, "y": 5, "ownerId": "foe"}]}), "me", Vector2i(4, 5), {})
	var said := tally.summary(Vector2i(4, 5), Vector2i(7, 5), "reached")
	check.call(String(said["detail"]) == "Took (7, 5). +2 tiles · 1 town taken · 1 AFC taken · 1 tile lost · −613 manpower · +2 score once garrisoned" and bool(said["bad"]), "towns, AFCs and lost ground are counted: %s" % said["detail"])
	var open := tally.garrisonable(func(spot: Vector2i) -> bool: return spot == tally.won_spots[0])
	check.call(open == 1 and String(tally.summary(Vector2i(4, 5), Vector2i(7, 5), "reached", open)["detail"]).contains("+1 score once garrisoned"), "land a rival's reach still holds promises no score")
	check.call(not String(tally.summary(Vector2i(4, 5), Vector2i(7, 5), "reached", 0)["detail"]).contains("score"), "with none to garrison no score is promised")
	check.call(MarchTally.tiles_won(_strike(1, 5, {"changes": [{"x": 5, "y": 5, "ownerId": "foe"}]}), "me").is_empty(), "a won strike whose changes hand us nothing counts no tile")


static func _strike_matching(check: Callable) -> void:
	var session := _session()
	_own(session, 4, 5, {"muster": _marching()})
	_own(session, 4, 9, {"muster": _marching(7, 9)})
	var desk := Desk.new(session)
	# Neither strike starts on a flag tile, so only the start message can name the flag.
	var claim := _strike(1, 6, {"attackType": "EXPAND", "manpowerDelta": -20.0})
	session.raw.emit("ACTION_ACCEPTED", {"commandId": claim["commandId"], "actionType": "EXPAND", "origin": {"x": 5, "y": 5}, "target": {"x": 6, "y": 5}, "musterOrigin": {"x": 4, "y": 9}})
	session.raw.emit("COMBAT_RESULT", claim)
	session.raw.emit("COMBAT_RESULT", _strike(2, 6))
	session.raw.emit("COMBAT_RESULT", _strike(3, 5, {"commandId": "territory-auto:muster-advance:me:3"}))
	desk.delta({_at(4, 5): {"muster": _ended({"marchStopped": {"at": 99}})}, _at(4, 9): {"muster": _ended({"marchStopped": {"at": 99}}, 9)}})
	check.call(desk.log_line(0) == "March stopped short · Couldn't reach (7, 9). +1 tile · −20 manpower · +1 score once garrisoned", "a strike counts for the flag its start named")
	check.call(desk.log_line(1) == "March stopped short · Couldn't reach (7, 5).", "a strike no flag can be sure of, and an Advance strike, are dropped")
	check.call(desk.cards == [["March stopped short (+1 more)", "Couldn't reach (7, 5).", "warn"]], "several bad marches share one card")
	desk.done()


static func _lost_afcs(check: Callable) -> void:
	var session := _session()
	_own(session, 4, 5, {"muster": _marching()})
	_own(session, 1, 2, {"afc": {"ownerId": "me"}})
	_own(session, 3, 2, {"afc": {"ownerId": "me"}})
	session.own_afcs = {_at(1, 2): true, _at(3, 2): true}
	var desk := Desk.new(session)
	var taken := {"ownerId": "foe", "ownershipState": "FRONTIER"}
	desk.delta({_at(1, 2): taken, _at(4, 5): {"muster": _ended({"marchStopped": {"at": 99}})}})
	check.call(desk.cards.back() == ["Lost your AFC at (1, 2)", "", "error"] and desk.log_line() == "Lost your AFC at (1, 2).", "a lost AFC takes the error card, over a march's")
	desk.delta({_at(4, 5): {"muster": _marching()}})
	desk.delta({_at(4, 5): {"muster": _ended({"marchStopped": {"at": 120}})}})
	check.call(String(desk.cards.back()[2]) == "error", "a march's card never covers a lost AFC's")
	desk.delta({_at(3, 2): taken})
	check.call(desk.cards.back() == ["Lost your AFC at (3, 2)", MarchTally.AFC_REPLACEMENT, "error"], "the last AFC lost says how to rebuild")
	check.call(desk.log_line() == "Lost your AFC at (3, 2). " + MarchTally.AFC_REPLACEMENT, "the log keeps the place and the rebuild note")
	desk.done()
	session = _session()
	_own(session, 1, 2, {"afc": {"ownerId": "me"}})
	session.own_afcs = {_at(1, 2): true}
	desk = Desk.new(session)
	desk.delta({_at(1, 2): taken})
	check.call(desk.cards == [["Lost your AFC at (1, 2)", "", "error"]], "with no land left there is no rebuild note")
	desk.done()
	check.call(MarchTally.lost_afc_title([Vector2i(1, 2), Vector2i(3, 4)]) == "Lost your AFCs at (1, 2), (3, 4)", "two lost AFCs are listed")
	check.call(MarchTally.lost_afc_title([Vector2i(1, 2), Vector2i(3, 4), Vector2i(5, 6), Vector2i(7, 8)]) == "Lost your AFCs at (1, 2) and 3 more", "past three, the first and a count")


## Two columns of sea at x 30 and 60 cut the map in two (it wraps).
static func _strait(session: LiveSession) -> void:
	for y in H:
		session.world.terrain[_at(30, y)] = WorldData.TERRAIN_SEA
		session.world.terrain[_at(60, y)] = WorldData.TERRAIN_COASTAL_SEA


## Expand To plans round unexplored sea, as marches do (client-remembered-terrain.test.ts).
static func _expand_route(check: Callable, hub: Orders, session: LiveSession, from: int) -> void:
	var docks: Variant = session.init
	session.init = {}
	var beyond := _at(33, 14)
	check.call(not bool(hub.state.route.plan(beyond)["reachable"]) and hub.state.route.last_block == "NO_PATH", "Expand To finds no way across unseen sea")
	var guess := hub.state.route.plan(_at(30, 14))
	check.call(bool(guess["reachable"]), "an unseen sea tile itself is not given away")
	var near := hub.state.route.plan(_at(28, 14))
	check.call(bool(near["reachable"]) and hub.state.route.last_block == "" and int(near.get("unexploredCount", 0)) > 0, "a route over unseen land counts it")
	session.init = docks


static func _route(check: Callable) -> void:
	var session := _session()
	_own(session, 25, 10)
	_enemy(session, 35, 10)
	var hub := _hub(session)
	var from := _at(25, 10)
	var to := _at(35, 10)
	check.call(OrdersMarchRoute.steps_to(session, session.world, [], from, to) == 10, "route steps over land")
	_strait(session)
	check.call(OrdersMarchRoute.steps_to(session, session.world, [], from, to) == -1, "unseen sea blocks the route")
	var found := OrdersMarchRoute.options(session, session.world, hub.state, to)
	check.call(Array(found["flags"]).is_empty() and Dictionary(found["new_flag"]).is_empty(), "no march is offered across unseen sea")
	check.call(OrdersMarchRoute.unavailable(hub.state, found) == "No land route (water)", "land in range but no route says water")
	var rows := hub.launch.amend(to, [{"id": "attack", "disabled": true, "reason": "No land route (water)"}])
	check.call(String(rows[0]["reason"]) == "No land route (water)", "Launch Attack keeps the march's reason")
	session.tiles.erase(from)
	found = OrdersMarchRoute.options(session, session.world, hub.state, to)
	check.call(OrdersMarchRoute.unavailable(hub.state, found) == "No muster flag or owned tile within march range (30 tiles)", "with no land in range, the range is the reason")
	_own(session, 25, 10)
	session.world.terrain[_at(30, 12)] = WorldData.TERRAIN_MOUNTAIN
	check.call(OrdersMarchRoute.steps_to(session, session.world, [], from, to) == 10, "an unseen mountain may have been cleared")
	session.explored[_at(30, 12)] = true
	check.call(OrdersMarchRoute.steps_to(session, session.world, [], from, to) == -1, "a seen mountain blocks")
	session.init = {"mapMeta": {"dockPairs": [{"ax": 29, "ay": 10, "bx": 31, "by": 10}]}}
	check.call(OrdersMarchRoute.steps_to(session, session.world, [], from, to) == 9, "a dock pair crosses in one step")
	var no_tile := func(_x: int, _y: int) -> Dictionary: return {}
	var sea := func(x: int, _y: int) -> bool: return x == 30
	_expand_route(check, hub, session, from)
	check.call(MarchNotes.claim_tiles(Vector2i(28, 10), Vector2i(32, 10), Vector2i(W, H), no_tile, sea) == [Vector2i(29, 9), Vector2i(29, 10), Vector2i(29, 11), Vector2i(31, 9), Vector2i(31, 10), Vector2i(31, 11)], "a march claims three abreast, and unseen sea on the way is not a claim")
	_drop(hub)


static func _block(session: LiveSession) -> void:
	for y in 4:
		for x in 4:
			_own(session, 10 + x, 10 + y)
	session.player.merge({"T": 16, "Ts": 16, "Es": 16, "integrityPct": 100.0}, true)


static func _tail() -> Array:
	return range(12).map(func(i: int) -> Vector2i: return Vector2i(14 + i, 10))


static func _truth(check: Callable) -> void:
	check.call(MarchTruth.go_gate(-1) == {"reason": "No land route (water)", "override": "Send anyway"} and MarchTruth.go_gate(6).is_empty(), "no route holds Go behind Send anyway")
	check.call(MarchTruth.pool_need(300.0, 100.0, [10.0, 12.4, 15.0]) == 238 and MarchTruth.pool_need(60.0, 100.0, [10.0]) == 10, "the draw is the flag's top-up plus the claims")
	check.call(MarchTruth.pool_line(3500, 3276.0) == "Needs ~3,500 MP · pool 3,276 · may stop short", "above the pool it may stop short")
	check.call(MarchTruth.pool_line(1910, 3276.6) == "Needs ~1,910 MP · pool 3,276" and MarchTruth.pool_line(10, -1.0) == "", "within the pool; unknown pool says nothing")
	var session := _session()
	_block(session)
	var shape := HudPanelIntegrityShape.new(session)
	check.call(MarchNotes.claim_tiles(Vector2i(10, 10), Vector2i(20, 20), Vector2i(64, 64), func(_x: int, _y: int) -> Dictionary: return {}).size() <= 30, "a diagonal march is three abreast too, not five")
	check.call(MarchTruth.open_sides_delta(shape, [Vector2i(14, 10)]) == 2, "one tile on the block's side opens three and closes one")
	# 28 tiles, 40 open sides against an ideal 22: 0.55 / 0.64 = 85.9%.
	var line := MarchTruth.integrity_line(session.player, shape, _tail())
	check.call(line == "Integrity 100% → 86%", "a long tail warns: %s" % line)
	check.call(MarchTruth.integrity_line(session.player, shape, [Vector2i(14, 10)]) == "" and MarchTruth.integrity_line(session.player, shape, [Vector2i(10, 10)]) == "", "a small change, or none, says nothing")
	session.player.erase("T")
	check.call(MarchTruth.integrity_line(session.player, shape, _tail()) == "", "nothing until the owned count is known")
	session.client.free()
	session.free()


static func _root() -> Window:
	return (Engine.get_main_loop() as SceneTree).root


static func _march_sheet(check: Callable) -> void:
	var session := _session()
	_block(session)
	session.tiles[_at(13, 10)]["muster"] = {"ownerId": "me", "amount": 20, "mode": "HOLD", "setAt": 1.0}
	_enemy(session, 26, 10)
	session.player["manpower"] = 100.0
	var hub := _hub(session)
	var sheet := hub.sheet
	sheet.orders = hub
	sheet.session = session
	sheet.world = session.world
	sheet._card.add_child(sheet._body)
	_root().add_child(sheet)
	_root().add_child(sheet._card)
	sheet.open_march(_at(13, 10), _at(26, 10))
	# 60 - 20 held, plus 36 claims (three abreast) at 10 each.
	var notes := sheet._march_note().split("\n")
	check.call(notes[0] == "Needs ~400 MP · pool 100 · may stop short", "the March sheet says its whole draw: %s" % notes[0])
	check.call(notes[1].begins_with("Integrity 100% → "), "the March sheet warns of the Integrity drop: %s" % notes[1])
	check.call("ATTACK_PREVIEW" in session.types() and not sheet._go.is_null(), "a march with a route asks for its odds and may go")
	session.out.clear()
	for y in H:
		session.world.terrain[_at(18, y)] = WorldData.TERRAIN_SEA
		session.world.terrain[_at(60, y)] = WorldData.TERRAIN_SEA
	sheet.open_march(_at(13, 10), _at(26, 10))
	check.call(sheet._march_win_line() == "Odds unknown without a route" and sheet._march_note() == "" and session.out.is_empty(), "across water the sheet quotes no odds and asks for none")
	sheet.confirm()
	check.call(session.out.is_empty() and sheet._card.visible, "Go does nothing while there is no route")
	_root().remove_child(sheet._card)
	_root().remove_child(sheet)
	# The gate on its own: the override frees Go, a new reason holds it again.
	var go := Button.new()
	var gate := OrdersGoGate.new(go)
	gate.update(MarchTruth.go_gate(-1))
	check.call(go.disabled and not gate.allows_go() and gate.visible, "the gate disables Go and shows why")
	gate._override.pressed.emit()
	check.call(not go.disabled and gate.allows_go(), "Send anyway frees Go")
	gate.update({"reason": "Other", "override": "Send anyway"})
	check.call(go.disabled, "a new reason needs a new press")
	gate.update({})
	check.call(not go.disabled and not gate.visible, "no gate, no hold")
	gate.free()
	go.free()
	_drop(hub)


static func _attack_sheet(check: Callable) -> void:
	var effort := OrdersEffort.new()
	_root().add_child(effort)
	var sent: Array = []
	effort.open({"title": "Attack (1, 1)", "floor": 60, "cap": 1000, "mode": "slider", "on_confirm": func(commit: int, preset: String) -> void: sent.append([commit, preset])})
	check.call(effort.efforts().size() == 3 and effort._slider != null and effort._slider.max_value == 1000.0, "a single target gets presets and a slider to the cap")
	effort._slider.value = 400.0
	check.call(effort.commit() == 400 and effort._readout.text == "400 MP" and not effort.efforts().any(func(e: Dictionary) -> bool: return e["active"]), "the slider goes past Double")
	effort.pick("double")
	check.call(effort._slider.value == 120.0, "a preset moves the slider")
	effort._slider.value = 90.0
	check.call(bool(effort.efforts()[1]["active"]), "landing on a preset lights it")
	effort._slider.value = 400.0
	effort.confirm()
	check.call(sent == [[400, ""]], "the slider's amount is what goes out")
	effort.open({"title": "Attack 2 tiles", "floor": 60, "cap": 1000, "mode": "presets"})
	check.call(effort._slider == null, "several targets keep presets only")
	effort.free()


static func _flag_figures(check: Callable) -> void:
	check.call(MusterFill.disband_refund(130, 948.0, 1000.0) == 52 and MusterFill.disband_refund(130, 200.0, 1000.0) == 130 and MusterFill.disband_refund(150, 1200.0, 1000.0) == 0, "the refund stops at the pool's ceiling")
	check.call(MusterFill.disband_cost(130, 52) == "Returns 52 MP · pool near full" and MusterFill.disband_cost(150, 0) == "Returns 0 MP · pool full" and MusterFill.disband_cost(130, 130) == "Returns 130 MP", "Disband says what comes back")
	check.call(MusterFill.disband_detail(130, 52) == "Return 52 of 130 manpower and remove the flag. Your pool is near its cap, so 78 is lost.", "and what is lost")
	check.call(MusterFill.holds_line(4000.0, {}, 60.0) == "Flag holds up to 400 MP from your pool", "a new flag fills to its cap")
	check.call(MusterFill.holds_line(4000.0, {"amount": 0, "mode": "HOLD"}, 500.0) == "Flag holds up to 800 MP from your pool", "a bigger commitment grows the flag")
	check.call(MusterFill.holds_line(4000.0, {"amount": 0, "mode": "HOLD", "spendCap": 120}, 15.0) == "Flag holds up to 120 MP from your pool", "a spending limit stops it lower")
	check.call(MarchNotes.base_rate(1350.0, 3999.0) == 180.0 and MarchNotes.base_rate(1350.0, 11173.0) == 550.0 and MarchNotes.base_rate(11000.0, 200.0) == 550.0, "a big reserve fills flags in about one visit (musterFillRatePerMin)")
	check.call(MusterFill.attack_rate({"ratePerMin": 0, "awaitingOrders": {"at": 1}}, 2) == 90.0 and MusterFill.attack_rate({"ratePerMin": 30}, 2) == 30.0, "an attack resumes a paused flag, so its fill is quoted at its share")


static func _gate(check: Callable) -> void:
	var refusal := "need 120 mustered manpower to launch attack"
	for case: Array in [
		[{"ratePerMin": 30}, 5000.0, " Flag fills in ~3m."],
		[{"ratePerMin": 30}, 0.0, " Flag waits for manpower."],
		[{"ratePerMin": 0, "awaitingOrders": {"at": 1}}, 5000.0, " Flag paused: give it orders."],
		[{"ratePerMin": 0, "marchStopped": {"x": 9, "y": 9, "at": 1}}, 5000.0, " Flag paused: give it orders."],
	]:
		var session := _session()
		session.player["manpower"] = case[1]
		var muster := {"ownerId": "me", "amount": 30, "mode": "HOLD", "setAt": 1.0}
		muster.merge(case[0], true)
		_own(session, 5, 5, {"muster": muster})
		_enemy(session, 6, 5)
		var hub := _hub(session)
		hub.gate._fire(_at(5, 5), _at(6, 5))
		hub.gate._on_raw("ERROR", {"commandId": "cmd-1", "code": "INSUFFICIENT_MUSTER", "message": refusal})
		var said := hub.gate.explain(refusal)
		check.call(said == "Attack blocked: needs 120 manpower mustered on a flag within 10 tiles." + String(case[2]), "a blocked attack says when its flag has enough: %s" % said)
		check.call(hub.gate.requeued_last() and hub.gate.pending.size() == 1 and int(hub.gate.pending[0]["target"]) == _at(6, 5), "a refused attack waits on its flag again")
		hub.gate._on_raw("ERROR", {"code": "LOCKED", "message": "tile locked"})
		check.call(not hub.gate.requeued_last(), "another refusal is shown")
		check.call(hub.gate.explain("tile locked") == "tile locked", "other refusals keep the server's words")
		hub.gate._on_raw("ERROR", {"commandId": "cmd-2", "code": "MUSTER_UNDER_SIEGE", "message": "muster under siege"})
		check.call(hub.gate.explain("muster under siege").begins_with("Your muster is under attack"), "a besieged flag's refusal says why its troops can't move")
		_drop(hub)
	# Launch Attack reusing a flag: a paused one is sent Stay so it fills, a filling one is left alone.
	for paused: bool in [true, false]:
		var session := _session()
		var muster := {"ownerId": "me", "amount": 1, "mode": "HOLD", "setAt": 1.0}
		if paused:
			muster["awaitingOrders"] = {"at": 1}
		_own(session, 17, 5, {"muster": muster})
		_own(session, 20, 5)
		_enemy(session, 21, 5)
		var hub := _hub(session)
		hub.gate._park(_at(20, 5), _at(21, 5), {})
		var stay := session.out.filter(func(entry: Array) -> bool: return entry[0] == "SET_MUSTER")
		check.call(int(hub.gate.pending[0]["flag"]) == _at(17, 5) and stay.size() == (1 if paused else 0), "a reused flag is resumed only when paused")
		if paused:
			check.call(stay[0][1] == {"mode": "HOLD", "focus": "NONE", "x": 17, "y": 5}, "it is resumed with Stay")
		_drop(hub)


## Tile actions whose launch tile is fixed.
class FixedOrigin extends TileActions:
	var origin := -1

	func _own_neighbor(_index: int) -> int:
		return origin


## The rows and notes as the player sees them.
