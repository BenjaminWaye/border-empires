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
	place.overlay.free()
	session.free()
