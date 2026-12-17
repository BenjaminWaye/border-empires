class_name BldyTest
extends RefCounted
## --bldy-test: the local world has no town refineries or districts yet, so
## this feeds the server's own TILE_DELTA_BATCH shape (the *Json tile fields)
## for a City with district buildings, a Titanium refinery with a linked
## three-tile field (one tile not garrisoned) and an Umbrite refinery, on land
## near home. The Titanium refinery carries a stale wire status ("not
## linked") to show the local evaluation overriding it. Client side only.
## --bldy-test=titanium|district|umbrite picks what the camera looks at.

const COLUMNS := 14
const ROWS := 8


static func inject(game: LiveGame) -> void:
	var session := game.session
	var world := game.world
	var home := session.home
	if home < 0 or session.init.is_empty():
		game.get_tree().create_timer(1.0).timeout.connect(inject.bind(game))
		return
	var me := session.self_id
	var hx := home % world.width
	var hy := home / world.width
	var land := func(x: int, y: int) -> bool: return world.terrain[world.index_of(posmod(x, world.width), posmod(y, world.height))] == WorldData.TERRAIN_LAND
	var origin := Vector2i(-1, -1)
	for r in range(4, 60):
		for dy in range(-r, r + 1):
			for dx in range(-r, r + 1):
				if origin.x < 0 and BldTest._all_land(land, hx + dx, hy + dy, COLUMNS, ROWS):
					origin = Vector2i(hx + dx, hy + dy)
		if origin.x >= 0:
			break
	if origin.x < 0:
		print("bldy test: no land patch near home")
		return
	var at := func(dx: int, dy: int) -> Dictionary: return {"x": posmod(origin.x + dx, world.width), "y": posmod(origin.y + dy, world.height)}
	var town: Dictionary = at.call(2, 3)
	var tiles := {}
	for dy in ROWS:
		for dx in COLUMNS:
			var spot: Dictionary = at.call(dx, dy)
			tiles["%d,%d" % [dx, dy]] = {"x": spot["x"], "y": spot["y"], "terrain": "LAND", "ownerId": me, "ownershipState": "SETTLED"}
	var put := func(dx: int, dy: int, fields: Dictionary) -> void:
		var entry: Dictionary = tiles["%d,%d" % [dx, dy]]
		for key: String in fields:
			entry[key] = JSON.stringify(fields[key]) if fields[key] is Dictionary else fields[key]
	var works := func(type: String, extra := {}) -> Dictionary:
		var out := {"ownerId": me, "type": type, "status": "active", "supportAnchor": town}
		out.merge(extra)
		return out
	put.call(2, 3, {"townJson": {"type": "FARMING", "name": "Teston", "populationTier": "CITY", "isFed": true}})
	# District buildings on the City's two rings: one with a free corridor, one blocked by a fort (its line goes underground).
	put.call(1, 2, {"economicStructureJson": works.call("MANUFACTORY")})
	put.call(0, 3, {"economicStructureJson": works.call("CLEARING_HOUSE")})
	put.call(2, 5, {"economicStructureJson": works.call("TRADE_NEXUS", {"status": "inactive"})})
	put.call(4, 1, {"economicStructureJson": works.call("ANCILLARY_DEPOT"), "fortJson": {"ownerId": me, "status": "active", "variant": "FORT"}})
	# A Titanium refinery on the ring: field (8,3) (9,3) settled, (9,4) frontier. The wire says "unlinked" (stale).
	put.call(3, 2, {"economicStructureJson": works.call("TITANIUM_REFINERY", {"refineryField": {"x": (at.call(8, 3) as Dictionary)["x"], "y": (at.call(8, 3) as Dictionary)["y"], "assignedAt": 1}, "refinery": {"linked": false, "fieldX": (at.call(8, 3) as Dictionary)["x"], "fieldY": (at.call(8, 3) as Dictionary)["y"], "processedTiles": 0}})})
	put.call(8, 3, {"resource": "TITANIUM"})
	put.call(9, 3, {"resource": "TITANIUM"})
	put.call(9, 4, {"resource": "TITANIUM", "ownershipState": "FRONTIER"})
	put.call(3, 3, {"economicStructureJson": works.call("TITANIUM_SMELTER")})
	# An Umbrite refinery with a two-tile field to the south-east.
	put.call(3, 4, {"economicStructureJson": works.call("UMBRITE_REFINERY", {"refineryField": {"x": (at.call(7, 6) as Dictionary)["x"], "y": (at.call(7, 6) as Dictionary)["y"], "assignedAt": 2}})})
	put.call(7, 6, {"resource": "UMBRITE"})
	put.call(8, 6, {"resource": "UMBRITE"})
	print("bldy test: injected %d tiles at %d,%d" % [tiles.size(), origin.x, origin.y])
	session.call("_on_message", "TILE_DELTA_BATCH", {"type": "TILE_DELTA_BATCH", "tiles": tiles.values()})
	BldTest._close_recovery(game)
	for wait in [1.5, 3.0, 5.0, 8.0]:
		game.get_tree().create_timer(wait).timeout.connect(BldTest._close_recovery.bind(game))
	game.get_tree().create_timer(9.0).timeout.connect(func() -> void:
		var links := game.find_child("BldyLinks", false, false) as BldyLinks
		var buried := 0
		var live := 0
		for edge: Dictionary in links._edges:
			buried += 1 if edge["buried"] else 0
			live += 1 if edge["traceable"] else 0
		print("bldy test: %d edges, %d buried, %d traceable, %d refinery statuses, goods %d, selected town \"%s\", pipes %d rails %d lights %d" % [links._edges.size(), buried, live, links.refinery.statuses.size(), links.goods.multimesh.instance_count, links._selected_town, links._body.multimesh.instance_count, links._rail.multimesh.instance_count, links._light.multimesh.instance_count]))
	for wait in [0.5, 3.0, 6.0]:  # a clearing, so the forest (which streams in over a few seconds) does not hide the test row
		game.get_tree().create_timer(wait).timeout.connect(_clear.bind(game, origin))
	var focus := {"titanium": Vector3(5.5, 2.8, 8), "titanium-phone": Vector3(4.0, 2.6, 7.0), "district": Vector3(1.0, 3.0, 4.5), "umbrite": Vector3(5.5, 5.2, 7), "select": Vector3(3.2, 0.9, 4.5)}
	var look := String(game.host._args.get("bldy-test", ""))
	var view: Vector3 = focus.get(look, Vector3(6, 3.5, 11))
	game.host.rig.jump_to(Vector3(origin.x + view.x, 0.0, origin.y + view.y), view.z, game.host.rig.yaw)
	if look == "select":
		game.get_tree().create_timer(2.0).timeout.connect(func() -> void:
			var picked := world.index_of(posmod(origin.x + 4, world.width), posmod(origin.y + 1, world.height))
			game.host.selected = picked  # as a tap on the map does (main.gd)
			game.select(picked))


static func _clear(game: LiveGame, origin: Vector2i) -> void:
	if game.host.trees == null:
		return
	for dy in range(0, ROWS, 2):
		for dx in range(0, COLUMNS, 2):
			game.host.trees.clear_pad(game.world.index_of(posmod(origin.x + dx, game.world.width), posmod(origin.y + dy, game.world.height)))
