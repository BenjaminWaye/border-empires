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
	for y in range(5, 36):
		var ridge := y * W + 25
		session.world.terrain[ridge] = WorldData.TERRAIN_MOUNTAIN
		session.explored[ridge] = true
	var way := OrdersMarchRoute.path_to(session, session.world, [], from, to)
	check.call(way.size() == 32 and way.back() == to and not way.any(func(index: int) -> bool: return session.world.terrain[index] != WorldData.TERRAIN_LAND), "round a ridge it is priced for the way round: %d steps" % way.size())
	session.free()
