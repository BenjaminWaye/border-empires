class_name OrdersWaypoints
extends RefCounted
## Drives the queued Expand To targets while we are online, as the web does
## (the server only replays them while we are away): plans the head with
## OrdersRoute, sends one leg at a time and keeps each row's status.

## MAX_CONSECUTIVE_WAYPOINT_RETRIES (client-waypoint-halt.ts).
const WAYPOINT_RETRIES := 4
const STALL_MS := 12000.0
## PARKED_TURN_MS (client-waypoint-halt.ts).
const PARKED_TURN_MS := 10000.0
## WAYPOINT_PRICE_SLACK_MANPOWER / _SHARE (client-waypoint-price-pause.ts).
const PRICE_SLACK := 100.0
const PRICE_SLACK_SHARE := 0.25
const WAYPOINT_BLOCKED := {
	"NO_PATH": "No way there yet · the others go first",
	"TARGET_ALLIED": "Waiting · that land is bound to you by fealty",
	"TARGET_TRUCED": "Waiting · truce with its owner",
	"NO_OWNED_TERRITORY": "Waiting · no land to claim from",
}

var state: OrdersState
var session: LiveSession
var route: OrdersRoute
## Per queued waypoint ("x,y"): what the web keeps on its ClientWaypoint
## (paused_mp, paused_attack, blocked, stalled, last leg sent, retries, plan).
var _wp := {}
## Waypoints moved to the back of the line, oldest first.
var _rotated: Array = []


func _init(owner: OrdersState) -> void:
	state = owner
	session = owner.session
	route = OrdersRoute.new(owner.session, owner.world)


## Walks the head waypoint one leg forward when nothing it sent is still
## landing (topUpFromWaypoint, client-queue-logic.ts): re-plans every time,
## cancels a reached or impassable target, moves one with no way there to the
## back, pauses for manpower or an attack nobody approved, and gives up on a
## leg that keeps failing.
func drive(now: float) -> void:
	var queue := state.waypoints()
	var keys: Array = []
	for entry: Variant in queue:
		keys.append(_wp_key(entry))
	for key: String in _wp.keys():
		if key not in keys:
			_wp.erase(key)
	for entry: Variant in queue:
		if entry is Dictionary and session.world != null:
			_sync(entry)
	_rotated = _rotated.filter(func(key: String) -> bool: return key in keys)
	var order := waypoint_order()
	var legs := PackedInt32Array()
	if not order.is_empty() and session.world != null:
		legs = _top_up(queue[order[0]], order.size(), now)
	var statuses: Array = []
	for i in queue.size():
		statuses.append(_wp_status(_wp.get(keys[i], {}), order.find(i)))
	if statuses != state.waypoint_status or legs != state.waypoint_route:
		state.waypoint_status = statuses
		state.waypoint_route = legs
		state.changed.emit("queues")


## The queue in the order the web runs it: waypoints moved to the back after a
## dead end come last. Indices into `state.waypoints()`.
func waypoint_order() -> Array:
	var queue := state.waypoints()
	var front: Array = []
	var back: Array = []
	for i in queue.size():
		if _wp_key(queue[i]) not in _rotated:
			front.append(i)
	for key: String in _rotated:
		for i in queue.size():
			if _wp_key(queue[i]) == key:
				back.append(i)
	return front + back


func _wp_key(entry: Variant) -> String:
	return "%d,%d" % [int(entry.get("x", 0)), int(entry.get("y", 0))] if entry is Dictionary else ""


## waypointQueueStatus (client-hud-v2-waypoint-status.ts): [text, waiting].
func _wp_status(flags: Dictionary, place: int) -> Array:
	if bool(flags.get("paused_mp", false)):
		return ["Paused · needs manpower", true]
	if bool(flags.get("paused_price", false)):
		return ["Waiting · approve the new route", true]
	if bool(flags.get("paused_attack", false)):
		return ["Waiting · approve the next attack", true]
	if flags.has("blocked"):
		return [WAYPOINT_BLOCKED.get(String(flags["blocked"]), "No way there yet"), true]
	if flags.has("stalled"):
		return ["Stuck · the next claim keeps failing", true]
	if place > 0:
		return ["Next in line · one claims at a time", false]
	return ["Claiming · spends manpower per tile", false]


func _rotate(key: String) -> void:
	_rotated.erase(key)
	_rotated.append(key)


func _top_up(entry: Dictionary, count: int, now: float) -> PackedInt32Array:
	var key := _wp_key(entry)
	var flags: Dictionary = _wp.get(key, {})
	_wp[key] = flags
	var target := state.index_of(entry)
	if target < 0:
		return PackedInt32Array()
	if String(session.tile(target).get("ownerId", "")) == session.self_id:
		_cancel_waypoint(entry, key)
		return PackedInt32Array()
	# A leg already sent is still landing.
	if flags.has("last") and _pending(int(flags["last"])):
		return _steps_of(flags.get("plan", {}))
	# An attack fills its flag for minutes: the others go meanwhile.
	if flags.has("attacking") and _parked_attack(int(flags["attacking"])):
		if _others_can_go(key, true):
			_rotate(key)
		return _steps_of(flags.get("plan", {}))
	if now < state._claim_hold_until:
		return _steps_of(flags.get("plan", {}))
	# A dead end searches the whole budget; it is tried again every 10 s
	# rather than every tick (the web re-plans each tick).
	if flags.has("blocked") and now < float(flags.get("replan_at", 0.0)):
		return PackedInt32Array()
	flags["replan_at"] = now + 10000.0
	var plan := route.plan(target)
	flags["plan"] = plan
	if not bool(plan["reachable"]):
		if plan.get("blockReason") == "TARGET_BARRIER":
			var water: bool = route._known_terrain(target) in ["SEA", "COASTAL_SEA"]
			session._note("Waypoint cancelled at %s — turned out to be impassable. Got as close as possible.%s" % [state.at(target), " Every island has a dock with a sea lane to another island." if water else ""], "info", target)
			_cancel_waypoint(entry, key)
			return PackedInt32Array()
		if not flags.has("blocked"):
			session._note(waiting_reason(session, target, state.at(target), String(plan.get("blockReason", "NO_PATH"))) + (" The others go first." if count > 1 else ""), "info", target)
		flags["blocked"] = String(plan.get("blockReason", "NO_PATH"))
		flags["paused_price"] = false  # no route left to approve
		if count > 1:
			flags.erase("last")
			flags["retries"] = 0
			_rotate(key)
		return PackedInt32Array()
	flags.erase("blocked")
	var steps: Array = plan["steps"]
	if steps.is_empty():
		return PackedInt32Array()
	var step: Dictionary = steps[0]
	var hop := int(step["target"])
	if not (int(flags.get("last", -1)) == hop and int(flags.get("retries", 0)) < WAYPOINT_RETRIES) and _price_jumped(entry, flags, plan):
		_let_others_pass(key, flags, count, now)
		return _steps_of(plan)
	# Attacks on the way need the player's yes, given when Expand To was
	# confirmed. The one just sent keeps its yes while its flag fills.
	var owner := String(session.tile(hop).get("ownerId", ""))
	var chasing := bool(entry.get("trackBarbarian", false))
	# The tile update can trail a win, so the leg just sent waits a few tries.
	var just_sent := int(flags.get("last", -1)) == hop and int(flags.get("retries", 0)) < WAYPOINT_RETRIES
	var parked := not just_sent and not OrdersAttackApproval.covers(flags["approval"], String(step["action"]), owner, chasing)
	if parked and not bool(flags.get("paused_attack", false)):
		var whose := "Insurgents" if owner.begins_with("barbarian-") else session.name_of(owner)
		session._note("Waypoint waiting at %s: it needs another attack on %s. Approve or cancel it on its tile." % [(_town_name(session.tile(hop)) + " " + state.at(hop)).strip_edges(), whose if whose != "" else "another empire"], "combat", hop)
	flags["paused_attack"] = parked
	if parked:
		_let_others_pass(key, flags, count, now)
		return _steps_of(plan)
	var needed := maxi(int(step["manpowerCost"]), route.expand_cost(hop, int(step["origin"])))
	flags["paused_mp"] = step["action"] == "EXPAND" and float(session.player.get("manpower", 0)) < needed
	if bool(flags["paused_mp"]):
		return _steps_of(plan)
	# Beaten back, with another attack still approved: it goes again. Not when
	# it was never sent (cancelled, or no flag free).
	var again: bool = int(flags.get("sent", -1)) == hop and step["action"] == "ATTACK" and not chasing and int(flags["approval"].get("remaining", 0)) > 0 and int(flags.get("retries", 0)) >= WAYPOINT_RETRIES
	if int(flags.get("last", -1)) == hop and not again:
		# Same leg again: ownership has not moved yet, or the server refuses it.
		# Counted once the tile has had STALL_MS to change hands, since a busy
		# client applies tile updates late.
		if now - float(flags.get("sent_at", 0.0)) < STALL_MS:
			return _steps_of(plan)
		flags["retries"] = int(flags.get("retries", 0)) + 1
		if int(flags["retries"]) > WAYPOINT_RETRIES:
			if int(flags.get("attacking", -1)) == hop and not chasing:
				# Ordered and never accepted (cancelled, refused, no flag free): a new yes, not another try.
				flags["approval"]["remaining"] = 0
				flags["retries"] = 0
				for stale: String in ["attacking", "last"]:
					flags.erase(stale)
				_resend(entry, flags)
				return _steps_of(plan)
			flags["stalled"] = hop
			if count > 1:
				flags.erase("last")
				flags["retries"] = 0
				_rotate(key)
		return _steps_of(plan)
	flags["retries"] = 0
	flags["last"] = hop
	flags["sent_at"] = now
	# A different leg than the one it halted on: the route moved on.
	if int(flags.get("stalled", hop)) != hop:
		flags.erase("stalled")
	state._claim_hold_until = now + 1500.0
	flags.erase("attacking")
	if step["action"] == "ATTACK":
		flags["attacking"] = hop
	_send_leg(step)
	return _steps_of(plan)


## Only the head re-checks its route, so when all wait they take turns (letOthersPassParkedWaypoint).
func _let_others_pass(key: String, flags: Dictionary, count: int, now: float) -> void:
	if not flags.has("parked_at"):
		flags["parked_at"] = now
	if count > 1 and (_others_can_go(key) or now - float(flags["parked_at"]) >= PARKED_TURN_MS):
		flags.erase("parked_at")
		flags.erase("last")
		_rotate(key)


## The fresh route costs clearly more than what is left of the price agreed
## (pauseWaypointForHigherPrice, client-waypoint-price-pause.ts): it waits for a new yes.
func _price_jumped(entry: Dictionary, flags: Dictionary, plan: Dictionary) -> bool:
	if bool(entry.get("trackBarbarian", false)):
		return false
	var needed := int(plan["totalManpower"])
	var quoted := int(flags.get("quoted", needed))
	if needed > quoted + maxf(PRICE_SLACK, quoted * PRICE_SLACK_SHARE):
		if not bool(flags.get("paused_price", false)):
			var why := OrdersRouteChange.reason(session, route._known_terrain, flags.get("agreed_steps", []))
			session._note("Expansion to %s is waiting%s. The rest of the way is now %d tiles and costs %d manpower, not %d. Approve or cancel it on its tile." % [state.at(state.index_of(entry)), ": " + why if why != "" else "", plan["steps"].size(), needed, quoted], "info", state.index_of(entry))
		flags["paused_price"] = true
		flags["new_price"] = needed
		flags["paused_mp"] = false  # a full pool would not move it: it waits for a yes
		return true
	flags["paused_price"] = false
	# The route the agreed price is for: a dearer one let through as a small detour is not it.
	if not flags.has("agreed_steps") or not flags.has("quoted") or needed <= quoted:
		flags["agreed_steps"] = plan["steps"]
	# Before the first PLAYER_UPDATE every tile looks base-priced: no reason to lower what was agreed.
	var anchors: Variant = session.player.get("expandPriceAnchors")
	if anchors is Array and not anchors.is_empty():
		flags["quoted"] = mini(quoted, needed)
	return false


func _send_leg(step: Dictionary) -> void:
	var origin := int(step["origin"])
	var hop := int(step["target"])
	if step["action"] == "EXPAND":
		session.advance("EXPAND", origin, hop)
		return
	# The web sends a waypoint's attack through its muster gate
	# (processActionQueue); the gate raises or reuses a flag first.
	var gate: Variant = state.get_parent().get("gate") if state.get_parent() != null else null
	if gate is Object and (gate as Object).has_method("launch"):
		(gate as Object).call("launch", origin, hop)
	else:
		session.advance("ATTACK", origin, hop)


## The queued waypoint on `index`, or {}.
func entry_on(index: int) -> Dictionary:
	for entry: Variant in state.waypoints():
		if state.index_of(entry) == index:
			return entry
	return {}


## Whether the waypoint on `index` waits for the player to approve an attack.
func needs_approval(index: int) -> bool:
	return bool(_wp.get(_wp_key(entry_on(index)), {}).get("paused_attack", false))


## Whether it waits for a yes to a dearer route.
func needs_route_approval(index: int) -> bool:
	return bool(_wp.get(_wp_key(entry_on(index)), {}).get("paused_price", false))


## Manpower the route waiting for an approval costs now.
func route_approval_price(index: int) -> int:
	return int(_wp.get(_wp_key(entry_on(index)), {}).get("new_price", 0))


## Another waypoint that isn't itself waiting for an approval or a way there.
## `sending`: nor one whose own attack is still under way.
func _others_can_go(key: String, sending := false) -> bool:
	for entry: Variant in state.waypoints():
		var other: Dictionary = _wp.get(_wp_key(entry), {})
		if _wp_key(entry) != key and not bool(other.get("paused_attack", false)) and not bool(other.get("paused_price", false)) and not other.has("blocked") and not (sending and other.has("attacking")):
			return true
	return false


## Every entry, not only the head. A new or re-approved route: its attacks are
## what the player said yes to. An attack the server took: it uses up one of
## them, and the server's copy loses it at once (noteWaypointAttackSent), or it
## would fight it again if we left mid-fight.
func _sync(entry: Dictionary) -> void:
	var key := _wp_key(entry)
	var flags: Dictionary = _wp.get(key, {})
	_wp[key] = flags
	# So does a step the server walked while we were away: same plan, cursor on.
	var planned := float(entry.get("plannedAt", 0))
	var cursor := int(entry.get("cursor", 0))
	var replayed: bool = planned == float(flags.get("planned_at", 0)) and cursor > int(flags.get("cursor", 0))
	if not flags.has("approval") or planned > float(flags.get("planned_at", 0)) or replayed:
		flags["cursor"] = cursor
		flags["planned_at"] = float(entry.get("plannedAt", 0))
		flags["approval"] = OrdersAttackApproval.from_steps(entry.get("steps"), session.self_id, func(point: Dictionary) -> String: return String(session.tile(state.index_of(point)).get("ownerId", "")), cursor)
		flags["paused_attack"] = false
		flags["paused_price"] = false
		if not replayed:  # the price agreed travels with the order; one without starts at the first route seen
			flags.erase("quoted")
			flags.erase("agreed_steps")
			var ordered: Array = OrdersRouteChange.from_wire(entry.get("steps"), state.index_of)
			if not ordered.is_empty():
				flags["agreed_steps"] = ordered
			if float(entry.get("quotedManpower", 0)) > 0:
				flags["quoted"] = int(entry["quotedManpower"])
		flags["retries"] = 0
		for stale: String in (["last", "sent", "parked_at"] if replayed else ["last", "attacking", "sent", "parked_at"]):
			flags.erase(stale)
	var hop := int(flags.get("attacking", -1))
	if hop >= 0 and _parked_attack(hop):
		var holder := String(session.tile(hop).get("ownerId", ""))
		if holder not in ["", session.self_id] and not OrdersAttackApproval.covers(flags["approval"], "ATTACK", holder, bool(entry.get("trackBarbarian", false))):
			# Fought by the server meanwhile, or the land changed hands.
			_drop_order(hop)
			flags.erase("attacking")
			flags.erase("last")
			return
	if hop < 0 or not session.actions.values().any(func(action: Dictionary) -> bool: return int(action["target"]) == hop and String(action.get("type", "ATTACK")) != "EXPAND"):
		return
	flags.erase("attacking")
	flags["sent"] = hop
	var chasing := bool(entry.get("trackBarbarian", false))
	if not OrdersAttackApproval.spend(flags["approval"], "ATTACK", String(session.tile(hop).get("ownerId", "")), chasing):
		return
	_resend(entry, flags, hop)


## The server's copy, cut to what is still approved. `hop`: the attack in
## flight is left out; once won, the server goes on from there.
func _resend(entry: Dictionary, flags: Dictionary, hop := -1) -> void:
	var chasing := bool(entry.get("trackBarbarian", false))
	var plan: Dictionary = flags.get("plan", {})
	var left := plan.duplicate()
	left["steps"] = [] if bool(flags.get("paused_price", false)) else OrdersAttackApproval.covered_steps(plan.get("steps", []).filter(func(step: Dictionary) -> bool: return int(step["target"]) != hop), flags["approval"], chasing)
	var fields := route.enqueue_fields(state.index_of(entry), left, entry)
	if flags.has("quoted"):
		fields["quotedManpower"] = int(flags["quoted"])
	flags["planned_at"] = float(fields["plannedAt"])
	flags["cursor"] = 0
	session.send("WAYPOINT_ENQUEUE", fields)


func _drop_order(index: int) -> void:
	var gate: Variant = state.get_parent().get("gate") if state.get_parent() != null else null
	if gate is OrdersAttackGate:
		for orders: Array in [gate.pending, gate.transits, gate.held]:
			for order: Dictionary in orders.duplicate():
				if int(order.get("target", -1)) == index:
					orders.erase(order)


## The attack on `index` is still held at the muster gate, filling its flag or
## waiting out a fight.
func _parked_attack(index: int) -> bool:
	var gate: Variant = state.get_parent().get("gate") if state.get_parent() != null else null
	if not gate is OrdersAttackGate:
		return false
	for held: Dictionary in gate.pending + gate.transits + gate.held:
		if int(held.get("target", -1)) == index:
			return true
	return false


func _pending(index: int) -> bool:
	for id: String in session.actions:
		if int(session.actions[id]["target"]) == index:
			return true
	for id: String in state.captures:
		if int(state.captures[id]["target"]) == index:
			return true
	return false


func _cancel_waypoint(entry: Dictionary, key: String) -> void:
	_wp.erase(key)
	_rotated.erase(key)
	session.send("WAYPOINT_CANCEL", {"x": int(entry.get("x", 0)), "y": int(entry.get("y", 0))})


func _steps_of(plan: Variant) -> PackedInt32Array:
	var out := PackedInt32Array()
	if plan is Dictionary:
		for step: Dictionary in plan.get("steps", []):
			out.append(int(step["target"]))
	return out


## The planned legs to `target`, nearest first (empty when there is no way).
## `_me` is unused; kept for callers written against the earlier land walk.
func route_to(target: int) -> PackedInt32Array:
	return _steps_of(route.plan(target))


static func _town_name(tile: Dictionary) -> String:
	var town: Variant = tile.get("town")
	return String(town.get("name", "")) if town is Dictionary else ""


## waitingReason: names who holds the target, when known (Insurgents took a
## town mid-march, and "no way there" read as a broken route).
static func waiting_reason(live: LiveSession, target: int, spot: String, block := "NO_PATH") -> String:
	var tile: Dictionary = live.tiles.get(target, {})
	var holder := String(tile.get("ownerId", ""))
	if holder == "" or holder == live.self_id:
		return "Expansion to %s is waiting: no way there yet." % spot
	var place := _town_name(tile)
	var insurgents := holder.begins_with("barbarian-")
	return "Expansion to %s is waiting: %s it%s." % [(place + " " + spot).strip_edges(), "Insurgents hold" if insurgents else live.name_of(holder) + " holds", ", no way there yet" if block == "NO_PATH" else ""]
