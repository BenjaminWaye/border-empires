class_name OrdersAttackGate
extends Node
## The muster attack gate: every attack the player launches is paid from a
## muster flag. A flag that already holds enough marches to the front and the
## ATTACK goes out when it arrives; otherwise the attack is parked on a flag
## (an existing one in range, or a new HOLD flag on the launch tile), the
## server is asked to tick that flag fast (WATCH_MUSTER) and the attack fires
## once the flag holds enough. UNWATCH_MUSTER when nothing waits any more.
## Ports client-muster-attack-gate.ts, client-queue-muster-dispatch.ts,
## processPendingMusterAttacks in client-queue-logic.ts and the attack-commit
## record of client-attack-commit.ts. Pending attacks live only here, as in
## the web client (they are not persisted server side).

## MUSTER_REMOTE_FUNDING_RADIUS_TILES: the server funds an ATTACK from any
## own flag this close to the firing tile (runtime-muster-source.ts).
const FUNDING_RADIUS := 10
## MUSTER_AUTO_FLAG_THRESHOLD_TILES.
const AUTO_FLAG_THRESHOLD := 20
## shared config MUSTER_TRANSIT_MS_PER_TILE.
const TRANSIT_MS_PER_TILE := 2000.0
## MUSTER_FLAG_REQUEST_TIMEOUT_MS.
const FLAG_REQUEST_TIMEOUT_MS := 30000.0
## A parked attack whose flag stops filling is dropped after this long.
const STALL_MS := 5.0 * 60.0 * 1000.0
## FRONTIER_ATTACK_MUSTER_COST.
const FRONTIER_ATTACK_COST := 15
## client-attack-requeue.ts.
const BUSY_MAX_MS := 60000.0
const MAX_REQUEUES := 3
const REQUEUE_WINDOW_MS := 5.0 * 60.0 * 1000.0
const ATTACK_COMMIT_TTL_MS := 10.0 * 60.0 * 1000.0

var orders: Orders
var session: LiveSession
var world: WorldData
## Parked attacks: {target, from, flag (tile index), queuedAt, requestedAt
## (ms, -1 when the flag already existed), lastAmount, lastProgressAt, fitFor}.
var pending: Array = []
## Companies marching to the front: {flag, from, target, commit, firesAt}.
var transits: Array = []
## target index -> {commit, setAt}: the effort the player chose above the floor.
var commits := {}
## Attacks held while their flag or launch tile is under siege
## (holdAttackForSiege): {target, until}; target -> resolvesAt last announced.
var held: Array = []
var _announced := {}
## commandId -> target of the attacks sent, and the last refusal: {code, target}.
var _sent := {}
var _refused := {}
## commandId -> launch tile of the attacks sent; target -> {count, at} of refusals put back in line.
var _sent_from := {}
var _requeues := {}
## client-flag-busy.ts: {flag: {needed, fights, at}}, what a refusal said is not free yet.
var _busy := {}
var _clock := 0.0


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	world = hub.world
	hub.add_child(self)
	session.raw.connect(_on_raw)


func _on_raw(type: String, body: Dictionary) -> void:
	var id := String(body.get("commandId", ""))
	if type == "ERROR":
		_expire_refused_flags(String(body.get("code", "")))
		_refused = {"code": String(body.get("code", "")), "target": int(_sent.get(id, -1)), "requeued": _requeue(String(body.get("code", "")), id)}
	if type in ["ERROR", "ACTION_ACCEPTED", "COMBAT_START"]:
		_sent.erase(id)
		_sent_from.erase(id)


## expireRefusedMusterFlags: MUSTER_LIMIT answers only a request for a new flag, so an attack still waiting on
## one waits no longer, and that flag stops counting as one being placed.
func _expire_refused_flags(code: String) -> void:
	if code != "MUSTER_LIMIT":
		return
	for entry: Dictionary in pending:
		if float(entry["requestedAt"]) >= 0.0 and not _ours(int(entry["flag"])):
			entry["requestedAt"] = 0.0


## requeueUnfundedAttack: a flag's own orders spent its manpower while the
## company walked to the front, so the attack waits on the flag again. After
## MAX_REQUEUES in a row the refusal is shown.
func _requeue(code: String, id: String) -> bool:
	if code != "INSUFFICIENT_MUSTER" or not _sent.has(id) or not _sent_from.has(id):
		return false
	var target := int(_sent[id])
	var from := int(_sent_from[id])
	if owned_near(from, target).is_empty():
		return false
	var now := session.now_ms()
	for key: int in _requeues.keys():
		if now - float(_requeues[key]["at"]) > REQUEUE_WINDOW_MS:
			_requeues.erase(key)
	var count := int(_requeues.get(target, {}).get("count", 0)) + 1
	if count > MAX_REQUEUES:
		_requeues.erase(target)
		return false
	_requeues[target] = {"count": count, "at": now}
	_note_busy(funded_near(from, required_for(target)), required_for(target), now)
	_park(from, target, {})
	return true


## True when the last refusal put its attack back in line: nothing failed, so no card.
func requeued_last() -> bool:
	return bool(_refused.get("requeued", false))


## The server's refusal in the web's words (explainActionFailureFromServer):
## an attack its flag can't pay says when the flag will have enough.
func explain(message: String) -> String:
	if String(_refused.get("code", "")) == "MUSTER_UNDER_SIEGE":
		return "Your muster is under attack, so its troops can't move until that battle ends."
	if String(_refused.get("code", "")) != "INSUFFICIENT_MUSTER":
		return message
	var target := int(_refused["target"])
	var needed := MusterFill.needed_in(message)
	var near := owned_near(target, target) if target >= 0 and needed > 0 else {}
	if near.is_empty():
		return MusterFill.blocked_text(needed, "")
	var flag := int(near["flag"])
	if _busy_limit(flag, session.tile(flag).get("muster", {})) < needed:
		return MusterFill.blocked_text(needed, "Flag waits for its own fight to end")
	return MusterFill.blocked_text(needed, MusterFill.blocked_note(session.tile(flag).get("muster", {}), available_at(flag), needed, orders.state.own_flags().size(), float(session.player.get("manpower", 0)), MarchNotes.base_rate(float(session.player.get("manpowerCap", 0)), float(session.player.get("manpower", 0)))))


## attackFloorForPlayer: a frontier tile costs FRONTIER_ATTACK_MUSTER_COST,
## anything else the fort's muster requirement (requiredMusterForTarget).
func floor_for(target: int) -> int:
	if String(session.tile(target).get("ownershipState", "")) == "FRONTIER":
		return FRONTIER_ATTACK_COST
	return orders.state.route.muster_for(target)


## isCommitOddsEligibleTarget, minus barbarians (isAttackEffortEligibleTarget):
## garrisoned ground, or frontier still under a capture hold.
func effort_eligible(target: int) -> bool:
	var tile := session.tile(target)
	var owner := String(tile.get("ownerId", ""))
	if owner == "" or owner == "barbarian-1" or owner == session.self_id:
		return false
	var held := String(tile.get("ownershipState", "")) == "FRONTIER" and float(tile.get("captureHoldUntil", 0)) > session.now_ms()
	return String(tile.get("ownershipState", "")) == "SETTLED" or held


func set_commit(target: int, amount: int) -> void:
	if amount > floor_for(target):
		commits[target] = {"commit": amount, "setAt": session.now_ms()}
	else:
		commits.erase(target)


func commit_for(target: int) -> int:
	var entry: Variant = commits.get(target)
	if not entry is Dictionary:
		return 0
	if session.now_ms() - float(entry["setAt"]) > ATTACK_COMMIT_TTL_MS or not effort_eligible(target):
		commits.erase(target)
		return 0
	return int(entry["commit"])


## requiredMusterWithCommit.
func required_for(target: int) -> int:
	return maxi(floor_for(target), commit_for(target))


## musterAvailableAt: the flag's staged amount less what marching companies
## already took from it.
func available_at(flag: int) -> int:
	var muster: Variant = session.tile(flag).get("muster")
	if not muster is Dictionary:
		return 0
	var reserved := 0
	for transit: Dictionary in transits:
		if int(transit["flag"]) == flag:
			reserved += int(transit["commit"])
	return mini(_busy_limit(flag, muster), maxi(0, int(float(muster.get("amount", 0))) - reserved))


## noteFlagBusy: the strikes of a flag's own march hold part of its manpower, and only the server knows how much.
func _note_busy(funded: Dictionary, needed: int, now: float) -> void:
	if funded.is_empty():
		return
	var flag := int(funded["flag"])
	var fights := int(session.tile(flag).get("muster", {}).get("inFlightCount", 0))
	if fights > 0 and needed > 0:
		_busy[flag] = {"needed": needed, "fights": fights, "at": now}


## busyFlagLimit: until one of the flag's fights ends, it can't give what was just refused.
func _busy_limit(flag: int, muster: Dictionary) -> int:
	if not _busy.has(flag):
		return 1 << 30
	var busy: Dictionary = _busy[flag]
	if int(muster.get("inFlightCount", 0)) >= int(busy["fights"]) and session.now_ms() - float(busy["at"]) < BUSY_MAX_MS:
		return int(busy["needed"]) - 1
	_busy.erase(flag)
	return 1 << 30


func distance(a: int, b: int) -> int:
	return orders.state.march_distance(a, b)


## The nearer flag pays, but one saving for its own march only when no other can (flagPaysBefore).
func _pays_before(flag: int, gap: int, best: Dictionary) -> bool:
	if best.is_empty():
		return true
	var saves := _saves(flag)
	return gap < int(best["dist"]) if saves == _saves(int(best["flag"])) else not saves


## flagSavesForStrike: marching with manpower set aside for its target.
func _saves(flag: int) -> bool:
	var muster: Variant = session.tile(flag).get("muster")
	return muster is Dictionary and String(muster.get("mode", "")) == "MARCH" and float(muster.get("commitManpower", 0)) > 0.0


## findClosestMuster: the own flag nearest the target that already holds the
## requirement, any distance.
func closest_funded(target: int, required: int) -> Dictionary:
	var best := {}
	for flag: int in orders.state.own_flags():
		if available_at(flag) < required:
			continue
		var gap := distance(flag, target)
		if _pays_before(flag, gap, best):
			best = {"flag": flag, "dist": gap}
	return best


## findFundedMusterWithinRange: a full flag within funding range of `from`.
func funded_near(from: int, required: int) -> Dictionary:
	var best := {}
	for flag: int in orders.state.own_flags():
		if available_at(flag) < required:
			continue
		var gap := distance(flag, from)
		if gap <= FUNDING_RADIUS and _pays_before(flag, gap, best):
			best = {"flag": flag, "dist": gap}
	return best


## findClosestOwnedMusterTile: an own flag that touches the target or can
## fund the launch tile, filled or not.
func owned_near(from: int, target: int) -> Dictionary:
	var best := {}
	for flag: int in orders.state.own_flags():
		if distance(flag, target) > 1 and distance(flag, from) > FUNDING_RADIUS:
			continue
		var gap := distance(flag, target)
		if _pays_before(flag, gap, best):
			best = {"flag": flag, "dist": gap}
	return best


## Launch Attack's dispatch for one target (dispatchMusterAttack).
func launch(from: int, target: int) -> void:
	if from < 0:
		_feed("Attack failed · No bordering origin tile or linked dock", target, true)
		return
	var required := required_for(target)
	var closest := closest_funded(target, required)
	var adjacent: bool = not closest.is_empty() and distance(int(closest["flag"]), target) <= 1
	if closest.is_empty() or int(closest["dist"]) >= AUTO_FLAG_THRESHOLD or not adjacent:
		var funded := funded_near(from, required)
		if not funded.is_empty():
			if _held_for_siege(target, [int(funded["flag"]), from]):
				return
			_march(int(funded["flag"]), from, target, required, maxi(1, int(funded["dist"])))
			var gap := int(funded["dist"])
			_feed("Company marching from a flag %d tile%s away — attack will fire on arrival" % [gap, "" if gap == 1 else "s"], target)
			return
		_park(from, target, closest)
		return
	var flag := int(closest["flag"])
	if _held_for_siege(target, [flag]):
		return
	_march(flag, flag, target, required, maxi(1, int(closest["dist"])))
	var dist := int(closest["dist"])
	_feed("Company marching from flag %d tile%s away — attack will fire on arrival" % [dist, "" if dist == 1 else "s"], target)


## ownTileSiegeAt: an enemy fight on this tile of ours, which locks it and its flag.
func under_siege(index: int) -> bool:
	var hit: Variant = orders.state.incoming.get(index)
	return hit is Dictionary and float(hit["resolvesAt"]) > session.now_ms() and String(session.tile(index).get("ownerId", "")) == session.self_id


## holdAttackForSiege: an enemy fight on the flag or launch tile would get
## the ATTACK refused LOCKED, so hold it and retry once that fight resolves.
func _held_for_siege(target: int, tiles: Array) -> bool:
	var now := session.now_ms()
	for index: int in tiles:
		if not under_siege(index):
			continue
		var hit: Dictionary = orders.state.incoming[index]
		var until := float(hit["resolvesAt"])
		held = held.filter(func(entry: Dictionary) -> bool: return int(entry["target"]) != target)
		held.append({"target": target, "until": until + 250.0})
		if float(_announced.get(target, -1.0)) != until:
			_announced[target] = until
			var left := maxi(1, ceili((until - now) / 1000.0))
			var wait := "%ds" % left if left < 60 else "%dm %02ds" % [left / 60, left % 60]
			_feed("Muster at %s is under siege by %s — attack on %s will launch when it's free in %s." % [orders.state.at(index), String(hit["attackerName"]), orders.state.at(target), wait], target, true)
		return true
	_announced.erase(target)
	return false


## parkOrReuseMusterFlagForAttack.
func _park(from: int, target: int, closest: Dictionary) -> void:
	for entry: Dictionary in pending:
		if int(entry["target"]) == target:
			return
	var nearby := owned_near(from, target)
	var now := session.now_ms()
	var placing := {}
	for entry: Dictionary in pending:
		if float(entry["requestedAt"]) >= 0.0 and now - float(entry["requestedAt"]) <= FLAG_REQUEST_TIMEOUT_MS and not _ours(int(entry["flag"])):
			placing[int(entry["flag"])] = float(entry["requestedAt"])
	var place := from
	if nearby.is_empty():
		for spot: int in placing:
			if distance(spot, from) <= FUNDING_RADIUS:
				place = spot
				break
	var flag := int(nearby["flag"]) if not nearby.is_empty() else place
	var needs_new: bool = nearby.is_empty() and not _ours(place) and not placing.has(place)
	var in_use := orders.state.own_flags().size() + placing.size()
	var spot_text := orders.state.at(target)
	if needs_new and in_use >= orders.state.flag_limit():
		var still := ", %d still being placed" % placing.size() if placing.size() > 0 else ""
		_feed("Muster flags full (%d/%d%s) · no flag near %s to reuse. Attack on %s cancelled." % [in_use, orders.state.flag_limit(), still, spot_text, spot_text], target, true)
		return
	if needs_new:
		session.tile_command("SET_MUSTER", place, {"mode": "HOLD"})
	elif not nearby.is_empty() and MusterFill.paused(session.tile(flag).get("muster", {})):
		# A flag that stopped short or finished its orders draws nothing: the attack is its new order, so Stay resumes the fill.
		session.tile_command("SET_MUSTER", flag, {"mode": "HOLD", "focus": "NONE"})
	var requested := now if needs_new else (-1.0 if not nearby.is_empty() else float(placing.get(place, -1.0)))
	pending.append({"target": target, "from": from, "flag": flag, "queuedAt": now, "requestedAt": requested, "lastAmount": available_at(flag), "lastProgressAt": now, "fitFor": 0})
	session.send("WATCH_MUSTER", {"x": flag % world.width, "y": flag / world.width})
	var text := ""
	if not nearby.is_empty():
		var gap := int(nearby["dist"])
		text = "Reusing flag %d tile%s from target · attack queued" % [gap, "" if gap == 1 else "s"]
	elif placing.has(place) or not needs_new:
		text = "Waiting for the flag at %s · attack queued" % orders.state.at(place)
	elif not closest.is_empty() and orders.state.own_flags().size() > 0:
		text = "Closest flag is %d tiles away · staging a flag closer to the front" % int(closest["dist"])
	else:
		text = "Staging a flag near %s · attack queued" % spot_text
	_feed(text, target)


## Parked attacks on a flag (the flag's "Cancel Attack on …" row).
func parked_on(flag: int) -> Array:
	return pending.filter(func(entry: Dictionary) -> bool: return int(entry["flag"]) == flag)


## muster_cancel_queued_attack.
func cancel_parked(flag: int) -> void:
	var before := pending.size()
	orders.region.stop()
	for entry: Dictionary in parked_on(flag):
		commits.erase(int(entry["target"]))
	pending = pending.filter(func(entry: Dictionary) -> bool: return int(entry["flag"]) != flag)
	if before > 0 and pending.is_empty():
		session.send("UNWATCH_MUSTER")
	_feed("Queued attack from %s cancelled" % orders.state.at(flag), flag)


func _ours(index: int) -> bool:
	var muster: Variant = session.tile(index).get("muster")
	return muster is Dictionary and String(muster.get("ownerId", "")) == session.self_id


## armMusterTransit: the company walks to the front; the ATTACK leaves when
## it arrives (fireDueMusterTransits).
func _march(flag: int, from: int, target: int, commit: int, tiles: int) -> void:
	transits.append({"flag": flag, "from": from, "target": target, "commit": commit, "firesAt": session.now_ms() + tiles * TRANSIT_MS_PER_TILE})


func _process(delta: float) -> void:
	_clock += delta
	if _clock < 0.5:
		return
	_clock = 0.0
	var now := session.now_ms()
	for transit: Dictionary in transits.duplicate():
		if now < float(transit["firesAt"]):
			continue
		transits.erase(transit)
		_fire(int(transit["from"]), int(transit["target"]))
	for entry: Dictionary in held.duplicate():
		if now >= float(entry["until"]):
			held.erase(entry)
			launch(orders.game.actions._own_neighbor(int(entry["target"])), int(entry["target"]))
	if not pending.is_empty():
		_check_pending(now)


## attackWireMessage: the floor is implied; a chosen effort rides along.
func _fire(from: int, target: int) -> void:
	var owner := String(session.tile(target).get("ownerId", ""))
	if owner == "" or owner == session.self_id:
		return
	var extra := {}
	var commit := commit_for(target)
	if commit > 0:
		extra["commitManpower"] = commit
	var id: String = session.advance("ATTACK", from, target, extra)
	_sent[id] = target
	_sent_from[id] = from


## processPendingMusterAttacks.
func _check_pending(now: float) -> void:
	var remaining: Array = []
	for entry: Dictionary in pending:
		var target := int(entry["target"])
		var owner := String(session.tile(target).get("ownerId", ""))
		if owner == "" or owner == session.self_id:
			continue
		var flag := int(entry["flag"])
		var amount := available_at(flag)
		if amount > int(entry["lastAmount"]):
			entry["lastAmount"] = amount
			entry["lastProgressAt"] = now
		if now - float(entry["lastProgressAt"]) > STALL_MS:
			commits.erase(target)
			_feed("Attack on %s stopped staging manpower — cancelled after 5 minutes without progress. Try again." % orders.state.at(target), target, true)
			continue
		var required := required_for(target)
		var closest := closest_funded(target, required)
		var adjacent: bool = not closest.is_empty() and distance(int(closest["flag"]), target) <= 1
		var from := int(entry["from"])
		var from_funded: bool = distance(from, target) <= 1 and not funded_near(from, required).is_empty()
		if not adjacent and not from_funded:
			if not _hold_unfunded(entry, required, now):
				remaining.append(entry)
			continue
		_feed("Muster ready — launching attack on %s" % orders.state.at(target), target)
		launch(from, target)
	if remaining.is_empty() and not pending.is_empty():
		session.send("UNWATCH_MUSTER")
	pending = remaining


## holdUnfundedPendingMusterAttack: grow the flag to hold the commitment
## (fitPendingMusterFlagCapacity), then give up on a flag that never showed.
func _hold_unfunded(entry: Dictionary, required: int, now: float) -> bool:
	var flag := int(entry["flag"])
	var muster: Variant = session.tile(flag).get("muster")
	if int(entry["fitFor"]) != required and _ours(flag) and muster is Dictionary:
		if orders.state.flag_cap(int(muster.get("capLevel", 0))) < required:
			session.tile_command("UPGRADE_MUSTER_CAP", flag, {"fitManpower": required})
			entry["fitFor"] = required
	var requested := float(entry["requestedAt"])
	if requested < 0.0 or _ours(flag) or now - requested <= FLAG_REQUEST_TIMEOUT_MS:
		return false
	var target := int(entry["target"])
	var fallback := owned_near(int(entry["from"]), target)
	if not fallback.is_empty():
		entry["flag"] = int(fallback["flag"])
		entry["requestedAt"] = -1.0
		session.send("WATCH_MUSTER", {"x": int(fallback["flag"]) % world.width, "y": int(fallback["flag"]) / world.width})
		_feed("Muster flags full — attack on %s will use the flag at %s instead" % [orders.state.at(target), orders.state.at(int(fallback["flag"]))], target, true)
		return false
	_feed("Couldn't stage a flag near %s — attack cancelled. Check your muster flags (max %d)." % [orders.state.at(target), orders.state.flag_limit()], target, true)
	return true


## pushFeed(…, "combat"): warn/error entries also show the alert card
## (client-feed-alert-surface.ts); info ones stay feed-only, no toast.
func _feed(text: String, index: int, loud := false) -> void:
	if loud:
		session._note(text, "combat", index)
		return
	session.chronicle.push_front({"text": text, "kind": "combat", "at": session.now_ms(), "tile": index})
	if session.chronicle.size() > 200:
		session.chronicle.resize(200)
