extends RefCounted
## A region attack follows its front inward and says how it ended, against
## the web's client-region-attack.test.ts (fast playtest run 7, pt-warlord).

const P := preload("res://tests/march_parity_test.gd")


class Launch extends OrdersLaunch:
	func origin_for(target: int) -> int:
		for step: int in [-1, 1]:
			if String(session.tile(target + step).get("ownerId", "")) == "me":
				return target + step
		return -1


## Records what is launched; an attack is under way until the test lands it.
class Gate extends OrdersAttackGate:
	var launched: Array = []

	func launch(from: int, target: int) -> void:
		launched.append(target)
		pending.append({"target": target, "from": from, "flag": from})


static func _strip(depth: int) -> Orders:
	var session := P._session()
	P._own(session, 5, 5, {"muster": {"ownerId": "me", "amount": 50, "mode": "HOLD"}})
	for i in depth:
		P._enemy(session, 6 + i, 5, {"ownershipState": "FRONTIER"})
	var hub := P._hub(session)
	hub.gate.free()
	hub.launch.free()
	hub.gate = Gate.new()
	hub.launch = Launch.new()
	for part: Object in [hub.gate, hub.launch, hub.region]:
		part.set("orders", hub)
		part.set("session", session)
	for part: Object in [hub.gate, hub.launch]:
		part.set("world", session.world)
	hub.launch.gate = hub.gate
	hub.region.attacks.clear()
	hub.launch._queue_and_report(range(P._at(6, 5), P._at(6 + depth, 5)))
	return hub


static func _land(hub: Orders, won: bool) -> void:
	var target := int(hub.gate.pending.pop_front()["target"])
	if won:
		hub.session.tiles[target]["ownerId"] = "me"


static func _finish(hub: Orders) -> String:
	hub.region.tick(1000.0)
	hub.region.tick(1000.0 + OrdersRegionAttack.QUIET_MS)
	return String(hub.session.chronicle[0]["text"])


static func run(check: Callable) -> void:
	var first := P._at(6, 5)
	var hub := _strip(3)
	check.call(hub.gate.launched == [first], "only the tile touching our land goes out at first")
	for i in 3:
		_land(hub, true)
		hub.region.tick(float(i))
	check.call(hub.gate.launched == [first, first + 1, first + 2], "a region attack carries on inward: %s" % [hub.gate.launched])
	var said := _finish(hub)
	check.call(said.begins_with("Region taken · All 3 tiles") and hub.region.attacks.is_empty(), "and says the region is taken: %s" % said)
	P._drop(hub)

	hub = _strip(3)
	_land(hub, true)
	hub.region.tick(0.0)
	_land(hub, false)
	said = _finish(hub)
	check.call(said.contains("Took 1 of 3 tiles") and said.ends_with("1 attack failed") and hub.gate.launched.size() == 2, "a failed attack ends it, untried again: %s" % said)
	P._drop(hub)

	hub = _strip(3)
	hub.session.player["manpower"] = 0.0
	hub.session.tiles[P._at(5, 5)]["muster"]["amount"] = 0
	_land(hub, true)
	said = _finish(hub)
	check.call(said.ends_with("out of manpower") and hub.gate.launched == [first], "it stops when nothing can pay for one more: %s" % said)
	P._drop(hub)

	hub = _strip(3)
	hub.session.social = {"activeTruces": [{"otherPlayerId": "foe", "endsAt": hub.session.now_ms() + 3600000.0}]}
	_land(hub, true)
	hub.region.tick(hub.session.now_ms())
	check.call(hub.gate.launched == [first], "a truce agreed meanwhile stops it")
	P._drop(hub)

	hub = _strip(3)
	hub.gate.cancel_parked(P._at(5, 5))
	hub.session.tiles[first]["ownerId"] = "me"
	hub.region.tick(0.0)
	check.call(hub.region.attacks.is_empty() and hub.gate.launched == [first], "a cancel stops it")
	P._drop(hub)
	P._free_shared()
