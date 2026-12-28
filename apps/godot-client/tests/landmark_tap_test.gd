extends RefCounted
## A tap on the ground under a landmark opens the landmark (client-afc-footprint-tap.flow.test.ts).


static func run(check: Callable) -> void:
	var session := LiveSession.new()
	session.world = WorldData.new()
	session.world.width = 20
	session.world.height = 20
	session.world.terrain.resize(400)
	session.world.terrain.fill(WorldData.TERRAIN_LAND)
	session.self_id = "me"
	var centre := 5 * 20 + 5
	var edge := 4 * 20 + 5
	session.tiles[centre] = {"naturalWonder": {"type": "WARPRESS"}}
	check.call(LandmarkTap.target(session, edge) == edge, "an unexplored edge keeps its own panel")
	session.explored[edge] = true
	check.call(LandmarkTap.target(session, edge) == centre, "a tap on the ruin's edge opens the relic")
	check.call(LandmarkTap.target(session, 3 * 20 + 5) == 3 * 20 + 5, "ground beside the ruin stays itself")
	session.tiles[centre]["ownerId"] = "rival"
	check.call(LandmarkTap.target(session, edge) == edge, "a rival's relic keeps the tapped tile, to attack it")
	session.tiles[centre] = {"afc": {"status": "active"}, "ownerId": "me"}
	check.call(LandmarkTap.target(session, edge) == centre, "a tap on your own AFC's arm opens the AFC")
	session.tiles[edge] = {"muster": {"amount": 60}, "ownerId": "me"}
	check.call(LandmarkTap.target(session, edge) == edge, "a flag on the arm keeps its own panel")
	session.free()
