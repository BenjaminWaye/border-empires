class_name MarchPathTest
extends RefCounted
## The route a march is priced along (client-march-claim-width.test.ts): one tile a step, round what is in the way.

const W := 64
const H := 48


static func run(check: Callable) -> void:
	var session := LiveSession.new()
	session.world = WorldData.new()
	session.world.width = W
	session.world.height = H
	session.world.terrain.resize(W * H)
	session.world.terrain.fill(WorldData.TERRAIN_LAND)
	var from := 20 * W + 20
	var to := 20 * W + 30
	var open := OrdersMarchRoute.path_to(session, session.world, [], from, to)
	check.call(open == range(from + 1, to + 1), "on open land a march walks the straight line, target included")
	# Fast playtest run 16 (pt-predator): the flag read "755 / 731 to strike" while its march walked on, with no time.
	session.self_id = "me"
	session.player = {"manpower": 500.0}
	session.tiles[to] = {"ownerId": "foe", "ownershipState": "SETTLED"}
	var eta := OrdersMarchEta.new(session, session.world)
	var muster := {"mode": "MARCH", "targetX": 30, "targetY": 20, "amount": 755.0, "commitManpower": 700.0, "ratePerMin": 100.0}
	check.call(eta.note(from, muster, []) == " Strikes in ~5m.", "a full march says when it strikes:%s" % eta.note(from, muster, []))
	check.call(OrdersMarchEta.fill_minutes(100.0, 50.0, 500.0) == 2.0 and OrdersMarchEta.fill_minutes(100.0, 50.0, 50.0) < 0.0, "no time while the pool can't fill the flag")
	check.call(eta.note(from, muster.merged({"mode": "HOLD"}, true), []) == "" and eta.note(from, muster.merged({"routeBlockedBy": {"x": 1}}), []) == "", "no time for a flag that holds or is blocked")
	session.tiles.erase(to)
	for y in range(5, 36):
		var ridge := y * W + 25
		session.world.terrain[ridge] = WorldData.TERRAIN_MOUNTAIN
		session.explored[ridge] = true
	var way := OrdersMarchRoute.path_to(session, session.world, [], from, to)
	check.call(way.size() == 32 and way.back() == to and not way.any(func(index: int) -> bool: return session.world.terrain[index] != WorldData.TERRAIN_LAND), "round a ridge it is priced for the way round: %d steps" % way.size())
	session.free()
