class_name OrdersRegionAttack
extends Node
## Carries a multi-tile attack (Attack Connected Region, a box selection)
## inward and says how it ended. Ports client-region-attack.ts: at launch only
## the tiles touching our land can be queued, so the rest follow as the front
## reaches them, each at the effort chosen for it. Stops at a truce, an oath or
## a new supply trade, when the pool and nearby flags can't pay for one more,
## or on a cancel. Kept here only, never saved.

const CAP := 4
const TICK_S := 1.0
## Results and tile updates arrive apart, so an attack is over only after this long with nothing under way.
const QUIET_MS := 4000.0
## A fight whose result is late still counts as under way this long after it should have ended.
const LATE_RESULT_GRACE_MS := 60000.0

var orders: Orders
var session: LiveSession
## {targets: tile -> {owner, effort, tried, failed}, trades: House -> true, quiet_since (-1 while busy)}.
var attacks: Array = []
var _clock := 0.0


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	hub.add_child(self)
	session.raw.connect(_on_raw)


## Follows a launch of several tiles; one that shares a tile with an earlier
## launch joins it, and so does one past CAP (with the newest).
func follow(launched: Array, queued: Array, effort: float) -> void:
	var targets := {}
	var trades := {}
	for tile: int in launched:
		var owner := String(session.tile(tile).get("ownerId", ""))
		if owner == "" or owner == session.self_id:
			continue
		targets[tile] = {"owner": owner, "effort": effort, "tried": tile in queued, "failed": false}
		if _trades_with(owner):
			trades[owner] = true
	if targets.size() < 2:
		return
	var joined := attacks.filter(func(attack: Dictionary) -> bool: return targets.keys().any(func(tile: int) -> bool: return attack["targets"].has(tile)))
	if joined.is_empty() and attacks.size() >= CAP:
		joined = [attacks[-1]]
	for earlier: Dictionary in joined:
		attacks.erase(earlier)
		targets.merge(earlier["targets"])  # a tile named again takes the new order, the others keep theirs
		trades.merge(earlier["trades"])
	attacks.append({"targets": targets, "trades": trades, "quiet_since": -1.0})


## The player cancelled attacks: nothing more is sent and nothing is announced.
func stop() -> void:
	attacks.clear()


## Disbanding a flag calls off the attacks it could pay for, or its refund would raise a new one for them.
func stop_near_flag(flag: int) -> void:
	attacks = attacks.filter(func(attack: Dictionary) -> bool:
		return not attack["targets"].keys().any(func(tile: int) -> bool: return orders.gate.distance(tile, flag) <= OrdersAttackGate.FUNDING_RADIUS + 1))


## noteRegionAttackResult: our attack on a followed tile that left it with its House was lost.
func _on_raw(type: String, body: Dictionary) -> void:
	if type != "COMBAT_RESULT" or bool(body.get("attackerWon", false)):
		return
	var tile := session._spot(body)
	for attack: Dictionary in attacks:
		var target: Dictionary = attack["targets"].get(tile, {})
		if not target.is_empty() and String(session.tile(tile).get("ownerId", "")) == String(target["owner"]):
			target["failed"] = true


func _process(delta: float) -> void:
	if attacks.is_empty():
		return
	_clock += delta
	if _clock < TICK_S:
		return
	_clock = 0.0
	tick(session.now_ms())


func tick(now: float) -> void:
	for attack: Dictionary in attacks.duplicate():
		var why: Variant = _advance(attack, now)
		if why is Array and attack in attacks:
			attacks.erase(attack)
			_announce(attack, why)


## Sends what the front has reached; why it ended (an Array) once nothing is under way or left to send, else null.
func _advance(attack: Dictionary, now: float) -> Variant:
	var gate := orders.gate
	var next: Array = []
	var why := {}
	var busy := false
	var reserved := 0
	var unreached := 0
	for tile: int in attack["targets"]:
		var target: Dictionary = attack["targets"][tile]
		var seen := session.tile(tile)
		if String(seen.get("ownerId", "")) != String(target["owner"]):
			continue
		if _under_way(tile, now):
			busy = true
			target["tried"] = true
			reserved += _cost(tile, target)
			continue
		if bool(target["tried"]):
			continue
		var pact := _pact_with(attack, String(target["owner"]), now)
		if pact != "":
			why[pact] = true
		elif not bool(seen.get("fogged", false)) and orders.launch.origin_for(tile) >= 0:
			next.append(tile)
		else:
			unreached += 1
	for tile: int in next:
		var target: Dictionary = attack["targets"][tile]
		var from := orders.launch.origin_for(tile)
		var cost := _cost(tile, target)
		if reserved + cost > _manpower_for(from, tile):
			continue
		reserved += cost
		target["tried"] = true
		if float(target["effort"]) > 1.0 and gate.effort_eligible(tile):
			gate.set_commit(tile, cost)
		gate.launch(from, tile)
		busy = true
	if busy:
		attack["quiet_since"] = -1.0
		return null
	if float(attack["quiet_since"]) < 0.0:
		attack["quiet_since"] = now
	if now - float(attack["quiet_since"]) < QUIET_MS:
		return null
	if not next.is_empty():
		why["out of manpower"] = true
	if unreached > 0:
		why["%d out of reach" % unreached] = true
	return why.keys()


func _under_way(tile: int, now: float) -> bool:
	if TileAttackEnRoute.en_route(session, orders, tile) or orders.gate.held.any(func(entry: Dictionary) -> bool: return int(entry["target"]) == tile):
		return true
	# en_route lets go when the fight should have ended; its result can still be on the way.
	return session.actions.values().any(func(action: Dictionary) -> bool:
		return int(action.get("target", -1)) == tile and String(action.get("type", "")) == "ATTACK" and now <= float(action.get("resolvesAt", 0)) + LATE_RESULT_GRACE_MS)


func _cost(tile: int, target: Dictionary) -> int:
	return int(ceil(orders.gate.floor_for(tile) * (float(target["effort"]) if orders.gate.effort_eligible(tile) else 1.0)))


## Why a tile that could be attacked is left alone: a pact made since the launch.
func _pact_with(attack: Dictionary, owner: String, now: float) -> String:
	if owner in session.social.get("allies", []):
		return "oath sworn"
	for truce: Variant in session.social.get("activeTruces", []):
		if truce is Dictionary and float(truce.get("endsAt", 0)) > now and owner in [String(truce.get("otherPlayerId", "")), String(truce.get("playerAId", "")), String(truce.get("playerBId", ""))]:
			return "truce agreed"
	return "supply trade agreed" if not attack["trades"].has(owner) and _trades_with(owner) else ""


func _trades_with(owner: String) -> bool:
	var rows: Variant = session.player.get("resourceTradeAgreements")
	return rows is Array and rows.any(func(row: Variant) -> bool: return row is Dictionary and owner in [String(row.get("proposerId", "")), String(row.get("targetId", ""))])


## What can pay for an attack from `from`: the pool, and the flags the server lets fund it.
func _manpower_for(from: int, tile: int) -> int:
	var held := 0.0
	for flag: int in orders.state.own_flags():
		if orders.gate.distance(flag, from) <= OrdersAttackGate.FUNDING_RADIUS or orders.gate.distance(flag, tile) <= 1:
			held += float(session.tile(flag).get("muster", {}).get("amount", 0))
	return int(float(session.player.get("manpower", 0)) + held)


## regionAttackText.
static func text(taken: int, total: int, failed: int, why: Array, from: String) -> Dictionary:
	var whose := " from %s" % from if from != "" else ""
	if taken >= total:
		return {"title": "Region taken", "detail": "All %d tiles%s" % [total, whose], "label": "Region taken · %d tiles" % total}
	var parts: Array = ["Took %d of %d tiles%s" % [taken, total, whose]]
	if failed > 0:
		parts.append("%d attack%s failed" % [failed, "" if failed == 1 else "s"])
	return {"title": "Region attack over", "detail": " · ".join(parts + why), "label": "Took %d of %d" % [taken, total]}


## All taken is good news: marker and feed. Anything left is why the front stopped, so it shows its card.
func _announce(attack: Dictionary, why: Array) -> void:
	var targets: Dictionary = attack["targets"]
	var left := targets.keys().filter(func(tile: int) -> bool: return String(session.tile(tile).get("ownerId", "")) != session.self_id)
	var failed := left.filter(func(tile: int) -> bool: return bool(targets[tile]["failed"])).size()
	var houses := {}
	for target: Dictionary in targets.values():
		houses[target["owner"]] = true
	var from := ""
	if houses.size() == 1:
		var owner := String(houses.keys()[0])
		from = "Insurgents" if owner.begins_with("barbarian") else session.name_of(owner)
	var said := text(targets.size() - left.size(), targets.size(), failed, why, from)
	var focus: int = left[0] if not left.is_empty() else targets.keys()[-1]
	session._note("%s · %s" % [said["title"], said["detail"]], "combat", focus, left.is_empty())
	orders.battle.mark(focus, said["label"])
