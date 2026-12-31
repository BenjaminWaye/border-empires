class_name BeaconSiteTest
extends RefCounted
## Regression (fast playtest run 11, pt-explorer): only the first 400 tiles in map order were looked at, so in a
## big empire "Relay Beacon toward here" went to the same tile in the west for every place in the east.

const W := 260
const H := 60


static func run(check: Callable) -> void:
	var session := LiveSession.new()
	session.world = WorldData.new()
	session.world.width = W
	session.world.height = H
	for layer: String in ["terrain", "biome", "region", "shade", "hills", "resource"]:
		var bytes := PackedByteArray()
		bytes.resize(W * H)
		if layer == "terrain":
			bytes.fill(WorldData.TERRAIN_LAND)
		session.world.set(layer, bytes)
	session.self_id = "me"
	for x in range(20, 220):
		for y in range(20, 23):
			session.tiles[y * W + x] = {"ownerId": "me", "ownershipState": "SETTLED", "terrain": "LAND"}
			session.explored[y * W + x] = true
	var place := BeaconPlace.new()
	place.session = session
	place.world = session.world
	var east := place.start_tile(21 * W + 235)
	check.call(east % W == 219, "beacon: toward the east it starts on the eastern edge (%d)" % (east % W))
	var west := place.start_tile(21 * W + 5)
	check.call(west % W == 20, "beacon: and toward the west on the western one (%d)" % (west % W))
	_road_gap(check, session)
	check.call(OrdersPlace.bar_text("Placing", {"label": "No land", "disabled": true}, true) == "No land" and OrdersPlace.bar_text("Placing", {"label": "Go"}, true) == "Placing", "placement: a phone's bar says why a tile can't take it")
	place.overlay.free()
	session.free()


## client-house-charges-road-gap.test.ts: a Charter's card counts the tiles its road lacks.
static func _road_gap(check: Callable, session: LiveSession) -> void:
	var charge := {"kind": "CHARTER", "kept": true, "held": false, "targets": [{"key": "town:30,21", "x": 30, "y": 21}, {"key": "town:40,21", "x": 40, "y": 21}]}
	for x: int in [30, 40]:
		session.tiles[21 * W + x]["town"] = {"populationTier": "TOWN"}
	check.call(ChargeRoadGap.gap(charge, session, session.world) == 0, "road gap: none on a finished road")
	for y in range(20, 23):
		session.tiles[y * W + 35]["ownershipState"] = "FRONTIER"
	check.call(ChargeRoadGap.gap(charge, session, session.world) == 1, "road gap: one tile only claimed")
	session.init["mapMeta"] = {"dockPairs": [{"ax": 34, "ay": 21, "bx": 36, "by": 21}]}
	check.call(ChargeRoadGap.gap(charge, session, session.world) == 0, "road gap: a dock's sea lane carries the road")
	session.init.erase("mapMeta")
	session.tiles[21 * W + 40]["town"] = {"populationTier": "SETTLEMENT"}
	check.call(ChargeRoadGap.gap(charge, session, session.world) == 0, "road gap: no count while a town is too small")
