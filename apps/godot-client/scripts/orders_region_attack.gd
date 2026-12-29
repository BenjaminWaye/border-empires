class_name OrdersRegionAttack
extends Node
## Carries a multi-tile attack (Attack Connected Region, a box selection)
## inward and says how it ended. Ports client-region-attack.ts: at launch only
## the tiles touching our land can be queued, so the rest follow as the front
## reaches them. Stops at a truce or an oath, when the pool and flags can't pay
## for one more, or on a cancel. Kept here only, never saved.

const CAP := 4
const TICK_S := 1.0
## Results and tile updates arrive apart, so an attack is over only after this long with nothing under way.
const QUIET_MS := 4000.0

var orders: Orders
var session: LiveSession
## {owners: target -> House, sent: target -> true, effort, quiet_since (-1 while busy)}.
var attacks: Array = []
var _clock := 0.0


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	hub.add_child(self)


## Follows a launch of several tiles; one that shares a tile with an earlier launch joins it.
func follow(targets: Array, queued: Array, effort: float) -> void:
	var owners := {}
	for target: int in targets:
		var owner := String(session.tile(target).get("ownerId", ""))
		if owner != "" and owner != session.self_id:
			owners[target] = owner
	if owners.size() < 2:
		return
	var sent := {}
	for target: int in queued:
		sent[target] = true
	for earlier: Dictionary in attacks.duplicate():
		if not targets.any(func(target: int) -> bool: return earlier["owners"].has(target)):
			continue
		attacks.erase(earlier)
		owners.merge(earlier["owners"])
		for target: int in earlier["sent"]:
			if target not in targets:
				sent[target] = true
	attacks.append({"owners": owners, "sent": sent, "effort": effort, "quiet_since": -1.0})
	while attacks.size() > CAP:
		attacks.pop_front()


## The player cancelled attacks: nothing more is sent and nothing is announced.
func stop() -> void:
	attacks.clear()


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
		var end := _advance(attack, now)
		if not end.is_empty() and attack in attacks:
			attacks.erase(attack)
			_announce(attack, bool(end["out_of_manpower"]))


## Sends what the front has reached; {out_of_manpower} once nothing is under way or left to send.
func _advance(attack: Dictionary, now: float) -> Dictionary:
	var gate := orders.gate
	var next: Array = []
	var busy := false
	var reserved := 0
	for target: int in attack["owners"]:
		var tile := session.tile(target)
		if String(tile.get("ownerId", "")) != String(attack["owners"][target]):
			continue
		if _under_way(target):
			busy = true
			reserved += _cost(target, attack)
			continue
		if not attack["sent"].has(target) and not bool(tile.get("fogged", false)) and not _under_pact(String(tile["ownerId"]), now) and orders.launch.origin_for(target) >= 0:
			next.append(target)
	var on_hand := _on_hand() - reserved
	for target: int in next:
		var cost := _cost(target, attack)
		if cost > on_hand:
			continue
		on_hand -= cost
		attack["sent"][target] = true
		if float(attack["effort"]) > 1.0 and gate.effort_eligible(target):
			gate.set_commit(target, cost)
		gate.launch(orders.launch.origin_for(target), target)
		busy = true
	if busy:
		attack["quiet_since"] = -1.0
		return {}
	if float(attack["quiet_since"]) < 0.0:
		attack["quiet_since"] = now
	return {"out_of_manpower": not next.is_empty()} if now - float(attack["quiet_since"]) >= QUIET_MS else {}


func _under_way(target: int) -> bool:
	return TileAttackEnRoute.en_route(session, orders, target) or orders.gate.held.any(func(entry: Dictionary) -> bool: return int(entry["target"]) == target)


func _cost(target: int, attack: Dictionary) -> int:
	return int(ceil(orders.gate.floor_for(target) * (float(attack["effort"]) if orders.gate.effort_eligible(target) else 1.0)))


func _under_pact(owner: String, now: float) -> bool:
	if owner in session.social.get("allies", []):
		return true
	for truce: Variant in session.social.get("activeTruces", []):
		if truce is Dictionary and float(truce.get("endsAt", 0)) > now and owner in [String(truce.get("otherPlayerId", "")), String(truce.get("playerAId", "")), String(truce.get("playerBId", ""))]:
			return true
	return false


func _on_hand() -> int:
	var held := 0.0
	for flag: int in orders.state.own_flags():
		held += float(session.tile(flag).get("muster", {}).get("amount", 0))
	return int(float(session.player.get("manpower", 0)) + held)


## regionAttackText.
static func text(taken: int, total: int, failed: int, out_of_manpower: bool, from: String) -> Dictionary:
	var whose := " from %s" % from if from != "" else ""
	if taken >= total:
		return {"title": "Region taken", "detail": "All %d tiles%s" % [total, whose], "label": "Region taken · %d tiles" % total}
	var detail := "Took %d of %d tiles%s" % [taken, total, whose]
	if failed > 0:
		detail += " · %d attack%s failed" % [failed, "" if failed == 1 else "s"]
	if out_of_manpower:
		detail += " · out of manpower"
	return {"title": "Region attack over", "detail": detail, "label": "Took %d of %d" % [taken, total]}


## All taken is good news: marker and feed. Anything left is why the front stopped, so it shows its card.
func _announce(attack: Dictionary, out_of_manpower: bool) -> void:
	var targets: Array = attack["owners"].keys()
	var left := targets.filter(func(target: int) -> bool: return String(session.tile(target).get("ownerId", "")) != session.self_id)
	var failed := left.filter(func(target: int) -> bool: return attack["sent"].has(target)).size()
	var houses := {}
	for owner: String in attack["owners"].values():
		houses[owner] = true
	var from := ""
	if houses.size() == 1:
		var owner := String(houses.keys()[0])
		from = "Insurgents" if owner.begins_with("barbarian") else session.name_of(owner)
	var said := text(targets.size() - left.size(), targets.size(), failed, out_of_manpower, from)
	var focus: int = left[0] if not left.is_empty() else targets[-1]
	session._note("%s · %s" % [said["title"], said["detail"]], "combat", focus, left.is_empty())
	orders.battle.mark(focus, said["label"])
