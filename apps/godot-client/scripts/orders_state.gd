class_name OrdersState
extends Node
## Everything the server says about orders in flight: muster flags, the
## development and waypoint queues, garrisons going up, claims and attacks on
## their way, incoming attacks, Aether walls and bridges, the scout drone.
## Kept from `session.raw` and tile changes; nothing is assumed before the
## server confirms. While the player is online the server leaves both queues
## to the client (apps/simulation runtime-dev-queue / runtime-waypoint-drain),
## so `drive()` sends the head of each when it can go, as the web client does.

signal changed(what: String)

const ATTACK_COST := 60.0
const FLAG_CAP_SHARE := 0.1
const FLAG_CAP_FLOOR := 150.0
const MARCH_MAX_TILES := 30
const FORT_TIERS := ["FORT", "TITANIUM_BASTION", "THUNDER_BASTION"]
const SIEGE_TIERS := ["SIEGE_BATTERY", "SIEGE_TOWER", "DREAD_TOWER"]
const BUILD_KEYS := ["fort", "observatory", "siegeBattery", "economicStructure"]

var session: LiveSession
var world: WorldData
## Tile index -> muster overlay, for every flag in view (ours carry amounts).
var flags := {}
## Tile index -> [overlay key, overlay] for our builds going up or coming down.
var builds := {}
## Same shape for every visible site, whoever owns it (the web draws crew, crates and pods for all of them).
var sites := {}
## Tile index -> true for our working Aether Towers.
var towers := {}
## commandId -> {origin, target (tile indices), startAt, resolvesAt, type}.
var captures := {}
## Target tile index -> {attackerName, from, resolvesAt}.
var incoming := {}
var walls: Array = []
var bridges: Array = []
## Waypoint index -> [status text, waiting] (client-hud-v2-waypoint-status.ts).
var waypoint_status: Array = []
## Tiles of the route the head waypoint is following.
var waypoint_route := PackedInt32Array()
var _drive_clock := 0.0
var _dev_hold_until := 0.0
var _claim_hold_until := 0.0
## The Expand To planner (OrdersRoute) and driver (OrdersWaypoints).
var route: OrdersRoute
var march_eta: OrdersMarchEta
var expansions: OrdersWaypoints


func setup(live: LiveSession, world_data: WorldData) -> void:
	session = live
	world = world_data
	expansions = OrdersWaypoints.new(self)
	route = expansions.route
	march_eta = OrdersMarchEta.new(session, world)
	walls = session.init.get("activeAetherWalls", []) if session.init.get("activeAetherWalls") is Array else []
	bridges = session.init.get("activeAetherBridges", []) if session.init.get("activeAetherBridges") is Array else []
	session.raw.connect(_on_raw)
	session.tiles_changed.connect(_on_tiles)
	session.player_changed.connect(func() -> void: changed.emit("queues"))
	_on_tiles(PackedInt32Array(session.tiles.keys()))


func dev_queue() -> Array:
	var queue: Variant = session.player.get("devQueue")
	return queue if queue is Array else []


func waypoints() -> Array:
	var queue: Variant = session.player.get("waypointQueue")
	return queue if queue is Array else []


func settles() -> Array:
	var pending: Variant = session.player.get("pendingSettlements")
	return pending if pending is Array else []


func slots_busy() -> int:
	return int(session.player.get("activeDevelopmentProcessCount", 0))


func slots_limit() -> int:
	return int(session.player.get("developmentProcessLimit", 3))


func index_of(record: Variant, x_key := "x", y_key := "y") -> int:
	if record is Dictionary and record.has(x_key) and record.has(y_key) and world.in_bounds(int(record[x_key]), int(record[y_key])):
		return world.index_of(int(record[x_key]), int(record[y_key]))
	return -1


func at(index: int) -> String:
	return "(%d, %d)" % [index % world.width, index / world.width]


func own_flags() -> Array:
	var out: Array = []
	for index: int in flags:
		if String(flags[index].get("ownerId", "")) == session.self_id:
			out.append(index)
	out.sort()
	return out


func flag_limit() -> int:
	return int(session.player.get("musterFlagLimit", 2))


## packages/shared/src/muster-config.ts musterFlagCap.
func flag_cap(cap_level: int) -> int:
	var cap := float(session.player.get("manpowerCap", 0))
	var share := cap * FLAG_CAP_SHARE
	return int(floor(minf(maxf(FLAG_CAP_FLOOR, share) + cap_level * share, cap)))


func preset_amount(multiplier: float) -> int:
	return int(ceil(ATTACK_COST * multiplier))


## client-muster-order-name.ts.
static func order_name(muster: Dictionary) -> String:
	var mode := String(muster.get("mode", "HOLD"))
	var focus := String(muster.get("focus", ""))
	if mode == "MARCH":
		return "March"
	if mode == "HOLD":
		return "Hold border" if focus == "BORDER" else "Stay"
	return "Take towns" if focus == "TOWNS" else ("Inflict losses" if focus == "LOSSES" else "Advance")


func _held_by_orders(muster: Dictionary) -> bool:
	return String(muster.get("mode", "")) != "MARCH" and float(muster.get("spendCap", 0)) > 0.0


## The flag's status line (client-side-panel-html.ts musterStatusText).
## `timed`: with the time of a march's strike, as the tracker and the Manpower panel show it.
func flag_status(index: int, timed := false) -> String:
	var muster: Dictionary = flags.get(index, {})
	var status := _base_status(index, muster) + (march_eta.note(index, muster, bridges) if timed else "")
	var skipped: Variant = muster.get("unfundableTarget")
	if not (skipped is Dictionary):
		return status
	var why := "more than this flag may hold for its orders" if _held_by_orders(muster) else "more than this flag can hold — use Grow Flag"
	return "%s Skipping (%d, %d): needs %d manpower, %s." % [status, int(skipped.get("x", 0)), int(skipped.get("y", 0)), int(ceil(float(skipped.get("required", 0)))), why]


func _base_status(index: int, muster: Dictionary) -> String:
	var mode := String(muster.get("mode", "HOLD"))
	var focus := String(muster.get("focus", ""))
	var amount := int(floor(float(muster.get("amount", 0))))
	var stopped: Variant = muster.get("marchStopped")
	if mode == "HOLD" and stopped is Dictionary:
		return "Holding %d manpower. No route to (%d, %d)." % [amount, int(stopped.get("x", 0)), int(stopped.get("y", 0))]
	if mode == "HOLD" and muster.get("awaitingOrders") is Dictionary:
		return "Awaiting orders. Holding %d manpower." % amount
	if mode == "HOLD" and focus != "BORDER":
		return "Holding %d manpower at %s." % [amount, at(index)]
	if bool(muster.get("inFlight", false)):
		var count := int(muster.get("inFlightCount", 1))
		var suffix := " (%d actions active)" % count if count > 1 else ""
		if not muster.has("fightX") and mode == "MARCH" and muster.has("targetX"):
			return "Marching toward (%d, %d)%s." % [int(muster["targetX"]), int(muster["targetY"]), suffix]
		if not muster.has("fightX"):
			return "Fighting nearby%s." % suffix
		var fight := index_of(muster, "fightX", "fightY")
		var owner := String(session.tile(fight).get("ownerId", "")) if fight >= 0 else "?"
		var claim := (owner == "" and session.explored.has(fight)) or owner == session.self_id
		var status := "%s (%d, %d)%s." % ["Claiming" if claim else "Fighting at", int(muster["fightX"]), int(muster["fightY"]), suffix]
		# marchTilesToGo (client-side-panel-html.ts).
		var left := march_distance(fight, index_of(muster, "targetX", "targetY")) if mode == "MARCH" and fight >= 0 and muster.has("targetX") else 0
		return status if left <= 0 else "%s %d %s to go." % [status, left, "tile" if left == 1 else "tiles"]
	if focus == "BORDER" and not bool(muster.get("insufficientManpower", false)):
		return "Holding the border with %d manpower." % amount
	var next := float(muster.get("nextActionAt", 0))
	if next > session.now_ms():
		var left := maxi(1, int(ceil((next - session.now_ms()) / 1000.0)))
		var blocked: Variant = muster.get("routeBlockedBy")
		if blocked is Dictionary:
			return "Blocked by another House at (%d, %d). Pick a new target." % [int(blocked.get("x", 0)), int(blocked.get("y", 0))]
		var fight: Variant = muster.get("blockedByFight")
		if fight is Dictionary:
			return "Waiting for the fight at (%d, %d) — %ds." % [int(fight.get("x", 0)), int(fight.get("y", 0)), left]
		if bool(muster.get("insufficientManpower", false)):
			return "Not enough manpower for the nearest target — retrying in %ds." % left
		if bool(muster.get("noTargetInRange", false)) and mode == "MARCH" and muster.has("targetX"):
			return "Planning the march to (%d, %d) — %ds." % [int(muster["targetX"]), int(muster["targetY"]), left]
		if bool(muster.get("noTargetInRange", false)) and focus == "TOWNS":
			return "No enemy town in range — retrying in %ds." % left
		if bool(muster.get("noTargetInRange", false)):
			return "No target within range — retrying in %ds." % left
		return "Planning next move — %ds." % left
	if mode == "MARCH" and muster.has("targetX"):
		return "Marching toward (%d, %d)." % [int(muster["targetX"]), int(muster["targetY"])]
	if focus == "TOWNS":
		return "Pushing toward enemy towns with %d manpower." % amount
	if focus == "LOSSES":
		return "Hunting its target House with %d manpower." % amount
	if bool(muster.get("clearing", false)):
		return "Clearing the area — %d manpower staged." % amount
	return "Advancing %d manpower — scouting for a target." % amount


## Toroidal Chebyshev distance, as the march limit counts it.
func march_distance(a: int, b: int) -> int:
	var dx := absi(a % world.width - b % world.width)
	var dy := absi(a / world.width - b / world.width)
	return maxi(mini(dx, world.width - dx), mini(dy, world.height - dy))


func _on_tiles(indices: PackedInt32Array) -> void:
	var touched := false
	for index in indices:
		if index < 0:
			continue
		var state := session.tile(index)
		var muster: Variant = state.get("muster")
		if muster is Dictionary:
			# SET_MUSTER also broadcasts a stripped copy (no setAt, amount 0);
			# our own flag keeps the full one.
			var ours: bool = String(muster.get("ownerId", "")) == session.self_id
			if not (ours and not muster.has("setAt") and flags.has(index) and flags[index].has("setAt")):
				flags[index] = muster
				touched = true
		elif flags.has(index):
			flags.erase(index)
			touched = true
		var building: Array = []
		var tower: Variant = state.get("observatory")
		if tower is Dictionary and String(state.get("ownerId", "")) == session.self_id and String(tower.get("status", "")) == "active":
			towers[index] = true
		else:
			towers.erase(index)
		var seen: Array = []
		for key: String in BUILD_KEYS:
			var overlay: Variant = state.get(key)
			if overlay is Dictionary and String(overlay.get("status", "")) in ["under_construction", "removing"]:
				seen = [key, overlay]
		if seen.is_empty():
			sites.erase(index)
		else:
			sites[index] = seen
		if String(state.get("ownerId", "")) == session.self_id:
			building = seen
		if building.is_empty():
			if builds.erase(index):
				touched = true
		else:
			builds[index] = building
			touched = true
	if touched:
		changed.emit("tiles")


func _on_raw(type: String, body: Dictionary) -> void:
	match type:
		"ACTION_ACCEPTED", "COMBAT_START":
			var id := String(body.get("commandId", ""))
			var start := float(body.get("serverNow", session.now_ms()))
			if captures.has(id):
				start = float(captures[id]["startAt"])
			captures[id] = {
				"origin": index_of(body.get("origin")), "target": index_of(body.get("target")), "startAt": start,
				"resolvesAt": float(body.get("resolvesAt", 0)), "type": String(body.get("actionType", "ATTACK")),
			}
			changed.emit("captures")
		"FRONTIER_RESULT", "COMBAT_RESULT", "ERROR":
			# The tile's new owner arrives a moment after the result.
			_claim_hold_until = session.now_ms() + 2000.0
			if captures.erase(String(body.get("commandId", ""))):
				changed.emit("captures")
		"COMBAT_CANCELLED":
			for id: String in captures.keys():
				if captures[id]["type"] != "EXPAND":
					captures.erase(id)
			changed.emit("captures")
		"ATTACK_ALERT":
			var target := index_of(body)
			if target >= 0:
				incoming[target] = {"attackerName": String(body.get("attackerName", "")), "from": index_of(body, "fromX", "fromY"), "resolvesAt": float(body.get("resolvesAt", 0))}
				changed.emit("incoming")
		"AETHER_WALL_UPDATE":
			walls = body.get("walls", []) if body.get("walls") is Array else []
			changed.emit("walls")
		"AETHER_BRIDGE_UPDATE":
			bridges = body.get("bridges", []) if body.get("bridges") is Array else []
			changed.emit("walls")


func _process(delta: float) -> void:
	_drive_clock += delta
	if _drive_clock < 1.0:
		return
	_drive_clock = 0.0
	var now := session.now_ms()
	var stale := false
	for target: int in incoming.keys():
		if float(incoming[target]["resolvesAt"]) < now - 1500.0:
			incoming.erase(target)
			stale = true
	for id: String in captures.keys():
		if float(captures[id]["resolvesAt"]) < now - 20000.0:
			captures.erase(id)
			stale = true
	if stale:
		changed.emit("captures")
	drive()


## Sends the head of the development queue when a slot is free, and the next
## claim of the first queued expansion when no claim is in flight.
func drive() -> void:
	if session.self_id.begins_with("ai-") or session.world == null:
		return
	var now := session.now_ms()
	var queue := dev_queue()
	if not queue.is_empty() and slots_busy() < slots_limit() and now > _dev_hold_until:
		var head: Dictionary = queue[0]
		if not bool(head.get("awaitingManpower", false)):
			_dev_hold_until = now + 4000.0
			var index := index_of(head)
			if index >= 0:
				send_development(index, String(head.get("kind", "")), String(head.get("structureType", "")), String(head.get("tier", "")))
			session.send("DEV_QUEUE_CANCEL", {"tileKey": String(head.get("tileKey", ""))})
	expansions.drive(now)


## SETTLE, or the build message a structure type goes out as.
func send_development(index: int, kind: String, type: String, tier := "") -> void:
	if kind == "SETTLE":
		session.tile_command("SETTLE", index)
	elif type == "REMOVE_STRUCTURE":
		session.tile_command("REMOVE_STRUCTURE", index)
	elif type in FORT_TIERS:
		session.tile_command("BUILD_FORT", index, {"tier": tier if tier != "" else type})
	elif type in SIEGE_TIERS:
		session.tile_command("BUILD_SIEGE_BATTERY", index, {"tier": tier if tier != "" else type})
	elif type == "OBSERVATORY":
		session.tile_command("BUILD_OBSERVATORY", index)
	else:
		session.tile_command("BUILD_ECONOMIC_STRUCTURE", index, {"structureType": type})


## The queue in the order it runs (waypoint_order): indices into waypoints().
func waypoint_order() -> Array:
	return expansions.waypoint_order()


## The planned legs to `target`, nearest first (empty when there is no way).
## `_me` is unused; kept for callers written against the earlier land walk.
func _route_to(target: int, _me: int) -> PackedInt32Array:
	return expansions.route_to(target)
