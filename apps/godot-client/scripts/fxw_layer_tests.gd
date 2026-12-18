class_name FxwLayerTests
extends RefCounted
## --fxw-test=<name>: feeds FxwLayer the server's own message shapes for rows
## that have no trigger on demand on the local stack. Each test points the
## camera at the tile it uses. Test runs only; never reached otherwise.

static func run(layer: FxwLayer, name_: String) -> void:
	var game := layer.game
	var session := game.session
	var me := session.self_id
	if game.host._args.has("fxw-ages"):
		FxwHoloOpen.test_age = 0.0
		FxwSalvageDelivery.test_age = 0.0
	if game.host._args.has("fxw-hold"):  # reward card "up" for N ms, then released
		FxwHoloOpen.test_hold = true
		game.get_tree().create_timer(float(String(game.host._args["fxw-hold"])) / 1000.0).timeout.connect(func() -> void: FxwHoloOpen.test_hold = false)
	var at := _own_tile(game, "SETTLED")
	print("fxw-test: %d tiles known, %d own towns" % [session.tiles.size(), session.own_towns.size()])
	var town := _own_town(game)
	if name_ in ["town", "shock"] and town >= 0:
		at = town
	if at < 0:
		print("fxw-test: no own tile to test on")
		return
	var w := game.world.width
	var x := at % w
	var y := at / w
	game.host.rig.jump_to(Vector3(x + 0.5, 0.0, y + 0.5), float(game.host._args.get("fxw-zoom", 14.0)), game.host.rig.yaw)
	await game.get_tree().create_timer(0.5).timeout
	print("fxw-test %s at %d,%d" % [name_, x, y])
	match name_:
		"bombard":
			var tiles: Array = []
			for dy in range(-1, 2):
				for dx in range(-1, 2):
					tiles.append({"dx": dx, "dy": dy, "outcome": "missed" if (dx + dy) % 2 != 0 else "hit"})
			_send(session, "SKY_DOCK_BOMBARD_RESULT", {"x": x, "y": y, "targetableTiles": 9, "hitTiles": 5, "missedTiles": 4, "tiles": tiles})
		"siege", "tower", "dread":
			var variant: String = {"siege": "SIEGE_BATTERY", "tower": "SIEGE_TOWER", "dread": "DREAD_TOWER"}[name_]
			var bx := posmod(x + 2, w)
			var battery := {"ownerId": me, "status": "active", "variant": variant}
			_send(session, "TILE_DELTA_BATCH", {"tiles": [{"x": bx, "y": y, "ownerId": me, "siegeBatteryJson": JSON.stringify(battery)}]})
			var combat := {"attackerOwnerId": me, "defenderOwnerId": "ai-1", "attackerWon": true, "originX": bx, "originY": y}
			_send(session, "TILE_DELTA_BATCH", {"tiles": [{"x": x, "y": y, "combatJson": JSON.stringify(combat)}]})
		"unsettle":
			_send(session, "TILE_DELTA_BATCH", {"tiles": [{"x": x, "y": y, "ownerId": me, "ownershipState": "FRONTIER"}]})
		"flash":
			_send(session, "TILE_DELTA_BATCH", {"tiles": [{"x": x, "y": y, "ownerId": "ai-1", "ownershipState": "FRONTIER"}]})
		"muster":
			_send(session, "MUSTER_CAPTURED", {"x": x, "y": y, "amount": 1240, "gained": 1240})
			_send(session, "MUSTER_LOST", {"x": posmod(x + 2, w), "y": y, "amount": 300})
		"town", "shock":
			var data: Dictionary = (session.tile(at).get("town", {}) as Dictionary).duplicate(true)
			if name_ == "town":
				var order := ["SETTLEMENT", "TOWN", "CITY", "GREAT_CITY", "METROPOLIS"]
				var rank := order.find(FxwTownGrowth.tier_of(session.tile(at)))
				data["populationTier"] = order[clampi(rank + 1, 1, order.size() - 1)]
			else:
				data["captureShockUntil"] = session.now_ms() + 120000.0
				data["populationBeforeCapture"] = float(data.get("population", 1000)) + 4200.0
			_send(session, "TILE_DELTA_BATCH", {"tiles": [{"x": x, "y": y, "townJson": JSON.stringify(data)}]})
		"holo":
			var gx := posmod(x + 1, w)
			_send(session, "TILE_DELTA_BATCH", {"tiles": [{"x": gx, "y": y, "waystationJson": JSON.stringify({"activated": false})}]})
			await game.get_tree().create_timer(0.5).timeout
			var record := {"activated": true, "activatedByPlayerId": "ai-1", "activatedAt": session.now_ms()}
			_send(session, "TILE_DELTA_BATCH", {"tiles": [{"x": gx, "y": y, "waystationJson": JSON.stringify(record)}]})
		"salvage":
			var works := {"type": "RECLAMATION_WORKS", "status": "active", "salvageLoadsShipped": 0}
			_send(session, "TILE_DELTA_BATCH", {"tiles": [{"x": x, "y": y, "ownerId": me, "economicStructureJson": JSON.stringify(works)}]})
			await game.get_tree().create_timer(0.5).timeout
			works["salvageLoadsShipped"] = 1
			_send(session, "TILE_DELTA_BATCH", {"tiles": [{"x": x, "y": y, "ownerId": me, "economicStructureJson": JSON.stringify(works)}]})
		"scorch":
			var marks: Array = []
			for dx in range(-2, 3):
				marks.append({"x": posmod(x + dx, w), "y": y, "occurredAt": session.now_ms() - 1000.0 * (dx + 2), "source": "siege_engine" if dx == 0 else "bombard"})
			_send(session, "SCORCH_MARKS", {"marks": marks})
	await game.get_tree().create_timer(0.3).timeout
	shots(game)


## --fxw-shots=<prefix>: saves <prefix>-<ms>.png at each moment after the injection, then quits.
static func shots(game: LiveGame) -> void:
	var prefix := String(game.host._args.get("fxw-shots", ""))
	if prefix == "":
		return
	if String(game.host._args.get("fxw-bare", "")) == "floats":  # hide the HUD's panels and cards, keep the floating text
		for child: Node in game.host.hud.get_children():
			if not (child is FxwFloatingText):
				(child as CanvasItem).visible = false
	elif game.host._args.has("fxw-bare"):  # hide the HUD and its cards so the map shows
		for layer: Node in game.get_tree().root.find_children("*", "CanvasLayer", true, false):
			(layer as CanvasLayer).visible = false
	if game.host._args.has("fxw-ages"):  # pinned effect clocks, one picture each
		for text: String in String(game.host._args["fxw-ages"]).split(","):
			FxwHoloOpen.test_age = float(text)
			FxwSalvageDelivery.test_age = float(text)
			for i in 4:
				await game.get_tree().process_frame
			await RenderingServer.frame_post_draw
			game.get_viewport().get_texture().get_image().save_png("%s-a%d.png" % [prefix, int(float(text))])
		print("fxw shots saved")
		game.get_tree().quit()
		return
	var started := Time.get_ticks_msec()
	var times := String(game.host._args.get("fxw-shot-ms", "250,700,1300,2200,4000")).split(",")
	for text: String in times:
		var ms := int(text)
		while Time.get_ticks_msec() - started < ms:
			await game.get_tree().process_frame
		await RenderingServer.frame_post_draw
		game.get_viewport().get_texture().get_image().save_png("%s-%d.png" % [prefix, ms])
	print("fxw shots saved")
	game.get_tree().quit()


static func _send(session: LiveSession, type: String, body: Dictionary) -> void:
	body["type"] = type
	session.call("_on_message", type, body)


static func _own_tile(game: LiveGame, state: String) -> int:
	var me := game.session.self_id
	for index: int in game.session.tiles:
		var tile: Dictionary = game.session.tiles[index]
		if String(tile.get("ownerId", "")) == me and String(tile.get("ownershipState", "")) == state and not tile.has("town"):
			return index
	return -1


static func _own_town(game: LiveGame) -> int:
	for index: Variant in game.session.own_towns:
		return int(index)
	return -1
