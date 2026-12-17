class_name BldTest
extends RefCounted
## --bld-test: the local world has no AFC modules, forts, siege batteries,
## Aether Towers or Umbrite refineries yet, so this feeds the server's own
## TILE_DELTA_BATCH shape (the *Json tile fields the gateway sends) for a row
## of them on land near our home, then looks at them. Client-side only.
## --bld-test=fort|afc|tower|urig picks what the camera looks at.


static func inject(game: LiveGame) -> void:
	var session := game.session
	var world := game.world
	var home := session.home
	if home < 0 or session.init.is_empty():
		game.get_tree().create_timer(1.0).timeout.connect(inject.bind(game))
		return
	var me := session.self_id
	var now := int(session.now_ms())
	var hx := home % world.width
	var hy := home / world.width
	var land := func(x: int, y: int) -> bool: return world.terrain[world.index_of(posmod(x, world.width), posmod(y, world.height))] == WorldData.TERRAIN_LAND
	# A 9x5 patch of land a few tiles from home, so the 3x3 AFC and the fort block fit.
	var origin := Vector2i(-1, -1)
	for r in range(4, 40):
		for dy in range(-r, r + 1):
			for dx in range(-r, r + 1):
				if origin.x < 0 and _all_land(land, hx + dx, hy + dy, 9, 6):
					origin = Vector2i(hx + dx, hy + dy)
		if origin.x >= 0:
			break
	if origin.x < 0:
		print("bld test: no land patch near home")
		return
	var tiles: Array = []
	if String(game.host._args.get("bld-test", "")) == "hill":
		_hill(game, hx, hy, me, now)
		return
	var tile := func(dx: int, dy: int, fields: Dictionary) -> void:
		var entry := {"x": posmod(origin.x + dx, world.width), "y": posmod(origin.y + dy, world.height), "terrain": "LAND", "ownerId": me, "ownershipState": "SETTLED"}
		for key: String in fields:
			entry[key] = JSON.stringify(fields[key]) if fields[key] is Dictionary else fields[key]
		tiles.append(entry)
	var fort := func(variant: String, extra := {}) -> Dictionary:
		var out := {"ownerId": me, "status": "active", "variant": variant}
		out.merge(extra)
		return out
	# AFC with eight modules (seven bespoke, one tech with no family: the generic cartridge).
	tile.call(1, 1, {"afcJson": {"ownerId": me, "status": "active", "activatedAt": now - 3600000, "modules": ["trade", "masonry", "siegecraft", "radar", "alchemy", "muster-command", "aeronautics", "cryptography"]}})
	# A 2x2 block of forts (inner walls open), a Titanium Bastion beside it, one going up (2 of 4 bands),
	# one breached while held, and a Relay Beacon stacked in a fort.
	tile.call(4, 0, {"fortJson": fort.call("FORT")})
	tile.call(5, 0, {"fortJson": fort.call("FORT")})
	tile.call(4, 1, {"fortJson": fort.call("FORT")})
	tile.call(5, 1, {"fortJson": fort.call("FORT")})
	tile.call(6, 0, {"fortJson": fort.call("TITANIUM_BASTION")})
	tile.call(7, 0, {"fortJson": fort.call("FORT", {"status": "under_construction", "startedAt": now - 1500000, "completesAt": now + 1500000})})
	tile.call(8, 0, {"fortJson": fort.call("FORT"), "ownershipState": "FRONTIER", "captureHoldUntil": now + 120000})
	tile.call(6, 1, {"fortJson": fort.call("PALISADE"), "economicStructureJson": {"ownerId": me, "type": "RELAY_BEACON", "status": "active"}})
	# Aether Towers: lit and switched off; a Siege Battery (faces the nearest rival tile).
	tile.call(7, 1, {"observatoryJson": {"ownerId": me, "status": "active"}})
	tile.call(8, 1, {"observatoryJson": {"ownerId": me, "status": "inactive"}})
	tile.call(5, 2, {"observatoryJson": {"ownerId": me, "status": "active"}})
	tile.call(6, 2, {"observatoryJson": {"ownerId": me, "status": "active"}})
	tile.call(7, 2, {"siegeBatteryJson": {"ownerId": me, "status": "active", "variant": "SIEGE_BATTERY"}})
	tile.call(8, 3, {"ownerId": "ai-1"})
	tile.call(3, 3, {"resource": "TITANIUM", "economicStructureJson": {"ownerId": me, "type": "MINE", "status": "active"}})
	tile.call(3, 4, {"resource": "GEMS", "economicStructureJson": {"ownerId": me, "type": "MINE", "status": "active"}})
	tile.call(5, 4, {"economicStructureJson": {"ownerId": me, "type": "RELAY_BEACON", "status": "under_construction", "startedAt": now - 1000000, "completesAt": now + 1000000}})
	# An Umbrite refinery processing a three-tile Umbrite field (one tile not garrisoned: no rig there).
	tile.call(4, 4, {"economicStructureJson": {"ownerId": me, "type": "UMBRITE_REFINERY", "status": "active", "refinery": {"linked": true, "fieldX": posmod(origin.x + 6, world.width), "fieldY": posmod(origin.y + 4, world.height)}}})
	tile.call(6, 4, {"resource": "UMBRITE"})
	tile.call(7, 4, {"resource": "UMBRITE"})
	tile.call(8, 4, {"resource": "UMBRITE", "ownershipState": "FRONTIER"})
	print("bld test: injected %d tiles at %d,%d" % [tiles.size(), origin.x, origin.y])
	session.call("_on_message", "TILE_DELTA_BATCH", {"type": "TILE_DELTA_BATCH", "tiles": tiles})
	# player-1 has lost its AFC: the recovery popup (a real gate) is closed by hand, as a player would.
	_close_recovery(game)
	game.get_tree().create_timer(1.5).timeout.connect(_close_recovery.bind(game))
	var look := String(game.host._args.get("bld-test", ""))
	var focus := {"afc": Vector3(1.5, 1.5, 6), "fort": Vector3(6, 0.8, 9), "breach": Vector3(8, 0.5, 5), "tower": Vector3(7.5, 2, 6), "urig": Vector3(6, 4.5, 6), "beacon": Vector3(5.5, 4.5, 4), "mine": Vector3(3.5, 4, 3)}
	var at: Vector3 = focus.get(look, Vector3(4.5, 2.5, 14))
	game.host.rig.jump_to(Vector3(origin.x + at.x, 0.0, origin.y + at.y), at.z, game.host.rig.yaw)


## --bld-test=hill: an AFC on the nearest hill tile, to see the pad cut (M59).
static func _hill(game: LiveGame, hx: int, hy: int, me: String, now: int) -> void:
	var world := game.world
	var best := -1
	var best_d := 1.0e9
	for index in world.width * world.height:
		if world.hills[index] == 1 and world.terrain[index] == WorldData.TERRAIN_LAND and world.hill_flags[index] & 2 != 0 and world.hill_flags[index] & 4 != 0:
			var d := Vector2(index % world.width - hx, index / world.width - hy).length()
			if d < best_d and d > 3.0:
				best_d = d
				best = index
	if best < 0:
		print("bld test: no hill")
		return
	var x := best % world.width
	var y := best / world.width
	print("bld test: hill at %d,%d (%.0f from home)" % [x, y, best_d])
	var tiles: Array = []
	for dy in range(-2, 3):
		for dx in range(-2, 3):
			var entry := {"x": posmod(x + dx, world.width), "y": posmod(y + dy, world.height), "terrain": "LAND", "ownerId": me, "ownershipState": "SETTLED"}
			if dx == 0 and dy == 0:
				entry["afcJson"] = JSON.stringify({"ownerId": me, "status": "active", "activatedAt": now - 3600000, "modules": ["trade", "radar"]})
			if dx == 2 and dy == 1:
				entry["economicStructureJson"] = JSON.stringify({"ownerId": me, "type": "RELAY_BEACON", "status": "under_construction", "startedAt": now - 600000, "completesAt": now + 1400000})
			if dx == 2 and dy == -1:
				entry["economicStructureJson"] = JSON.stringify({"ownerId": me, "type": "RELAY_BEACON", "status": "under_construction", "startedAt": now - 100000, "completesAt": now + 1900000})
			if dx == -2 and dy == 1:
				entry["resource"] = "TITANIUM"
				entry["economicStructureJson"] = JSON.stringify({"ownerId": me, "type": "MINE", "status": "active"})
			if dx == -2 and dy == -1:
				entry["resource"] = "GEMS"
				entry["economicStructureJson"] = JSON.stringify({"ownerId": me, "type": "MINE", "status": "active"})
			tiles.append(entry)
	game.session.call("_on_message", "TILE_DELTA_BATCH", {"type": "TILE_DELTA_BATCH", "tiles": tiles})
	game.host.rig.jump_to(Vector3(x + 0.5, 0.0, y + 1.5), 7.5, game.host.rig.yaw)
	_close_recovery(game)
	game.get_tree().create_timer(1.5).timeout.connect(_close_recovery.bind(game))


static func _close_recovery(game: LiveGame) -> void:
	if FlowGame.current != null and FlowGame.current.afc != null and FlowGame.current.afc.is_open:
		FlowGame.current.afc.close_dialog()


static func _all_land(land: Callable, x: int, y: int, w: int, h: int) -> bool:
	for dy in h:
		for dx in w:
			if not land.call(x + dx, y + dy):
				return false
	return true
