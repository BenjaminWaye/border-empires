class_name MarchApprovalTest
extends RefCounted
## Expand To attacks only what the player approved, and the March sheet names
## the building a beaten-back fight could cost (fix check 2026-12-24).


static func run(check: Callable) -> void:
	var owners := {"11,10": "foe", "12,10": "me"}
	var owner_at := func(point: Dictionary) -> String: return String(owners.get("%d,%d" % [point["x"], point["y"]], ""))
	var steps := [
		{"action": "EXPAND", "target": {"x": 10, "y": 10}},
		{"action": "ATTACK", "target": {"x": 11, "y": 10}},
		{"action": "ATTACK", "target": {"x": 12, "y": 10}},
	]
	_guide_march(check)
	var approval := OrdersAttackApproval.from_steps(steps, "me", owner_at)
	check.call(approval == {"remaining": 1, "owners": ["foe"]}, "an attack already won is not approved again")
	check.call(OrdersAttackApproval.covers(approval, "ATTACK", "foe", false), "the approved attack goes")
	check.call(not OrdersAttackApproval.covers(approval, "ATTACK", "other", false), "another House needs a new yes")
	OrdersAttackApproval.spend(approval, "EXPAND")
	check.call(int(approval["remaining"]) == 1, "a claim spends no attack")
	OrdersAttackApproval.spend(approval, "ATTACK")
	check.call(not OrdersAttackApproval.covers(approval, "ATTACK", "foe", false), "a quote of one attack allows one")
	check.call(OrdersAttackApproval.covers(approval, "EXPAND", "", false), "claims always go")
	check.call(OrdersAttackApproval.covers({}, "ATTACK", "barbarian-1", true) and not OrdersAttackApproval.covers({}, "ATTACK", "foe", true), "a chase hits only Insurgents freely")

	check.call(OrdersAttackApproval.from_steps(steps, "me", owner_at, 2) == {"remaining": 0, "owners": []}, "an attack the server already fought is spent")
	var named := [{"action": "ATTACK", "ownerId": "foe", "target": {"x": 11, "y": 10}}]
	check.call(OrdersAttackApproval.from_steps(named, "me", func(_point: Dictionary) -> String: return "other") == {"remaining": 1, "owners": ["foe"]}, "the yes stays with the House it named")
	var two := [{"action": "EXPAND"}, {"action": "ATTACK", "ownerId": "foe"}, {"action": "ATTACK", "ownerId": "foe"}]
	var one := {"remaining": 1, "owners": ["foe"]}
	check.call(OrdersAttackApproval.covered_steps(two, one, false).size() == 2 and one["remaining"] == 1, "the server gets only the approved attacks")
	check.call(not OrdersAttackApproval.spend(one, "ATTACK", "barbarian-1", true) and OrdersAttackApproval.spend(one, "ATTACK", "foe", true), "a chase's fights with Insurgents spend nothing")
	var risk: String = MarchNotes.MARCH_LAUNCH_TILE_RISK
	check.call(MarchNotes.sheet_note("me", {}, 0.0, -1.0, 0.0, "", 1.0, "", "", true).contains(risk) and not MarchNotes.sheet_note("me", {}, 0.0, -1.0, 0.0, "", 1.0, "").contains(risk), "rival land on the way to an empty target is a risk too")

	_drive(check)
	_price(check)

	var depot := {"ownerId": "me", "economicStructure": {"type": "ANCILLARY_DEPOT", "ownerId": "me"}}
	var forted := depot.duplicate(true)
	forted["fort"] = {"ownerId": "me", "status": "active"}
	var building_at := func(tile: Dictionary) -> String: return "Ancillary Depot" if tile.has("economicStructure") else ""
	var stakes := func(tiles: Dictionary) -> String:
		return MarchStakes.line("me", [Vector2i(5, 5), Vector2i(6, 5)], Vector2i(20, 20), func(x: int, y: int) -> Dictionary: return tiles.get(Vector2i(x, y), {}), building_at, 0.0)
	check.call(stakes.call({Vector2i(4, 5): depot}) == "\nCould lose Ancillary Depot (4, 5)", "the building next to the fight is named")
	check.call(stakes.call({Vector2i(5, 4): depot, Vector2i(4, 6): {"ownerId": "me", "town": {"name": "Varn"}}}) == "\nCould lose Varn (4, 6) and 1 more", "a town comes first")
	check.call(stakes.call({Vector2i(4, 5): forted, Vector2i(1, 5): depot, Vector2i(4, 4): {"ownerId": "me"}}) == "", "forts, distance and bare land name nothing")


class Live extends LiveSession:
	var out: Array = []

	func send(type: String, fields := {}) -> void:
		out.append([type, fields])

	func advance(type: String, _from: int, _to: int, _extra := {}) -> String:
		out.append([type, {}])
		return ""

	func enqueued() -> Dictionary:
		for i in range(out.size() - 1, -1, -1):
			if out[i][0] == "WAYPOINT_ENQUEUE":
				return out[i][1]
		return {}


static func _land(owner := "") -> Dictionary:
	return {"terrain": "LAND"} if owner == "" else {"terrain": "LAND", "ownerId": owner, "ownershipState": "SETTLED"}


## client-waypoint-price-pause.test.ts: the short way turns out to be sea, and the long way costs far more.
static func _price(check: Callable) -> void:
	var world := WorldData.new()
	world.width = 48
	world.height = 48
	for layer: PackedByteArray in [world.terrain, world.biome, world.region, world.shade, world.hills, world.resource]:
		layer.resize(48 * 48)
	var live := Live.new()
	live.world = world
	live.self_id = "me"
	live.player = {"manpower": 10000.0}
	for index in 48 * 48:
		live.tiles[index] = {"terrain": "SEA"}
	for x in range(20, 27):
		live.tiles[20 * 48 + x] = _land()
		live.tiles[39 * 48 + x] = _land()
	for y in range(21, 39):
		live.tiles[y * 48 + 20] = _land()
		live.tiles[y * 48 + 26] = _land()
	live.tiles[20 * 48 + 20] = _land("me")
	var target := 20 * 48 + 26
	var state := OrdersState.new()
	state.setup(live, world)
	var claims := func() -> int: return live.out.filter(func(sent: Array) -> bool: return sent[0] == "EXPAND").size()
	var order: Dictionary = state.route.enqueue_fields(target, state.route.plan(target))
	live.player["waypointQueue"] = [order]
	state.expansions.drive(0.0)
	check.call(claims.call() == 1 and not state.expansions.needs_route_approval(target), "Expand To walks the route it was approved for")
	live.tiles[20 * 48 + 21] = _land("me")
	live.tiles[20 * 48 + 23] = {"terrain": "SEA"}
	for i in 3:
		state.expansions.drive(100000.0 * (i + 1))
	check.call(claims.call() == 1 and state.expansions.needs_route_approval(target) and state.expansions.route_approval_price(target) > 100, "a far dearer route waits for a new yes")
	var restarted := OrdersState.new()
	restarted.setup(live, world)
	restarted.expansions.drive(450000.0)
	check.call(claims.call() == 1 and restarted.expansions.needs_route_approval(target), "after a restart it still waits: the price agreed is on the order")
	restarted.free()
	live.player["waypointQueue"] = [state.route.enqueue_fields(target, state.route.plan(target), order)]
	state.expansions.drive(500000.0)
	check.call(claims.call() == 2 and not state.expansions.needs_route_approval(target), "approved, it goes the long way")
	state.free()
	live.free()


## A one-tile corridor in the sea: ours at 1, a rival at 2, the empty target at 4.
static func _drive(check: Callable) -> void:
	var world := WorldData.new()
	world.width = 8
	world.height = 8
	for layer: PackedByteArray in [world.terrain, world.biome, world.region, world.shade, world.hills, world.resource]:
		layer.resize(64)
	var live := Live.new()
	live.world = world
	live.self_id = "me"
	live.player = {"manpower": 10000.0}
	for index in 64:
		live.tiles[index] = {"terrain": "SEA"}
	var row := 4 * 8
	for x in [2, 3, 4]:
		live.tiles[row + x] = _land("foe" if x == 2 else "")
	live.tiles[row + 1] = _land("me")
	var state := OrdersState.new()
	state.setup(live, world)
	var route: Dictionary = state.route.plan(row + 4)
	var order: Dictionary = state.route.enqueue_fields(row + 4, route)
	check.call(order["steps"].size() == 3 and order["steps"][0].get("ownerId") == "foe", "the order names the House it may attack")
	live.player["waypointQueue"] = [order]
	state.expansions.drive(0.0)
	var attacks := func() -> int: return live.out.filter(func(sent: Array) -> bool: return sent[0] == "ATTACK").size()
	check.call(attacks.call() == 1, "the approved attack goes")
	check.call(live.enqueued().is_empty(), "nothing is spent before the server takes the attack")
	live.actions["a"] = {"target": row + 2, "resolvesAt": 0.0, "type": "ATTACK"}
	state.expansions.drive(1.0)
	var resent := live.enqueued()
	check.call(resent.get("steps", []).map(func(step: Dictionary) -> String: return step["action"]) == ["EXPAND", "EXPAND"] and float(resent.get("plannedAt", 0)) > float(order["plannedAt"]), "an attack under way leaves the server's copy, the claims behind it stay")
	live.actions.clear()
	for i in 12:
		state.expansions.drive(20000.0 * (i + 1))
	check.call(attacks.call() == 1 and state.expansions.needs_approval(row + 4), "beaten back on the same tile, it asks instead of attacking again")
	live.player["waypointQueue"] = [resent, {"x": 0, "y": 4, "plannedAt": 1.0}]
	live.tiles[row] = _land()
	for i in 3:
		state.expansions.drive(400000.0 + 20000.0 * i)
	check.call(live.out.any(func(sent: Array) -> bool: return sent[0] == "EXPAND"), "the waypoint behind a waiting march goes first")
	check.call(state.expansions.needs_approval(row + 4), "second in line, it still offers Approve attack")
	var again: Dictionary = state.route.enqueue_fields(row + 4, state.route.plan(row + 4), resent)
	live.player["waypointQueue"] = [again, live.player["waypointQueue"][1]]
	state.expansions.drive(500000.0)
	check.call(not state.expansions.needs_approval(row + 4), "approving it there counts at once")
	# Away: the server walked the approved attack, and it was beaten back.
	var fought := again.duplicate(true)
	fought["cursor"] = 1
	var before: int = attacks.call()
	live.player["waypointQueue"] = [fought]
	for i in 6:
		state.expansions.drive(600000.0 + 20000.0 * i)
	check.call(attacks.call() == before and state.expansions.needs_approval(row + 4), "an attack the server fought is not fought again")
	# Ordered, but never accepted (cancelled, or no flag free).
	var third: Dictionary = state.route.enqueue_fields(row + 4, state.route.plan(row + 4), again)
	live.player["waypointQueue"] = [third]
	for i in 12:
		state.expansions.drive(900000.0 + 20000.0 * i)
	check.call(attacks.call() == before + 1 and state.expansions.needs_approval(row + 4), "an order that never went asks again instead of repeating")
	check.call(live.enqueued().get("steps", [0]).is_empty(), "and leaves the server's copy")
	state.free()
	live.client.free()
	live.free()


## The guide's attack step ticks off by itself once a flag marches or an attack is under way; it asked for the march
## again while the troops were on their way (fast playtest run 5, pt-oldphone).
static func _guide_march(check: Callable) -> void:
	var state := SocialState.new()
	state.session = LiveSession.new()
	state.session.self_id = "me"
	var guide := SocialGuide.new()
	guide.state = state
	state.session.tiles = {1: {"ownerId": "me", "muster": {"mode": "HOLD"}}, 2: {"ownerId": "foe", "muster": {"mode": "MARCH"}}}
	check.call(not guide._observed("contest-attack"), "a waiting flag or a rival's march is no attack of ours")
	state.session.world = WorldData.new()
	state.session.world.width = 20
	state.session.world.height = 20
	state.session.tiles[1]["muster"] = {"mode": "MARCH", "targetX": 4, "targetY": 0}
	check.call(not guide._observed("contest-attack"), "a march across neutral land is not the attack on the camp")
	state.session.tiles[4] = {"ownerId": "barbarian-1"}
	check.call(guide._observed("contest-attack") and guide.attack_ordered() == "march", "a march of ours on the camp ticks the guide's attack step")
	state.session.actions = {"a": {"target": 5, "type": "ATTACK"}}
	check.call(guide.attack_ordered() == "fight", "a fight under way is told apart from a march")
	guide.free()
	state.session.free()
	state.free()
