class_name BldxTest
extends RefCounted
## --bld-test=mods|build|pod: the local world has no AFC modules or buildings
## under construction, so this feeds the server's own TILE_DELTA_BATCH shape
## (afcJson / economicStructureJson) for a patch of land near home, then looks
## at it. Client-side only.
##   mods   an AFC with the six animated modules and two still ones (M58)
##   build  the same AFC with structures going up in each phase band (M34);
##          build1..3 look at the other rows (mines; removal and Trade Nexus)
##   pod    a structure about to enter its next phase: the AFC's pod flies (M34)
##   hydro  a Hydrogarden in each band (the web's piece gate)
##   other  another player's AFC and Manufactory about to change phase, and our fort
## --bld-focus=x,y,distance[,yaw] overrides the camera (offsets from the patch origin).

const LOOKS := ["mods", "build", "build1", "build2", "build3", "pod", "hydro", "other"]


static func inject(game: LiveGame) -> void:
	var session := game.session
	var world := game.world
	if session.home < 0 or session.init.is_empty():
		game.get_tree().create_timer(1.0).timeout.connect(inject.bind(game))
		return
	var me := session.self_id
	var now := int(session.now_ms())
	var look := String(game.host._args.get("bld-test", ""))
	var hx := session.home % world.width
	var hy := session.home / world.width
	var origin := Vector2i(-1, -1)
	for r in range(4, 40):
		for dy in range(-r, r + 1):
			for dx in range(-r, r + 1):
				if origin.x < 0 and BldTest._all_land(func(x: int, y: int) -> bool: return world.terrain[world.index_of(posmod(x, world.width), posmod(y, world.height))] == WorldData.TERRAIN_LAND, hx + dx, hy + dy, 9, 6):
					origin = Vector2i(hx + dx, hy + dy)
		if origin.x >= 0:
			break
	if origin.x < 0:
		print("bldx test: no land patch near home")
		return
	var tiles: Array = []
	var tile := func(dx: int, dy: int, fields: Dictionary) -> void:
		var entry := {"x": posmod(origin.x + dx, world.width), "y": posmod(origin.y + dy, world.height), "terrain": "LAND", "ownerId": me, "ownershipState": "SETTLED"}
		for key: String in fields:
			entry[key] = JSON.stringify(fields[key]) if fields[key] is Dictionary else fields[key]
		tiles.append(entry)
	var afc := {"ownerId": me, "status": "active", "activatedAt": now - 3600000}
	var focus := Vector3(2.5, 1.0, 3.0)
	if look == "mods":
		afc["modules"] = ["trade", "masonry", "siegecraft", "muster-discipline", "muster-command", "advanced-synthetication", "radar", "alchemy"]
		tile.call(1, 1, {"afcJson": afc})
		focus = Vector3(1.5, 1.5, 5.0)
	else:
		afc["modules"] = []
		tile.call(1, 1, {"afcJson": afc})
	if look in ["hydro", "other"]:
		BldxTest.extras(tile, look, now, me)
		focus = Vector3(5.5, 0.3, 5.0) if look == "hydro" else Vector3(4.0, 0.8, 8.0)
	if look.begins_with("build") or look == "pod":
		BldxTest.structures(tile, look, now, me)
		focus = Vector3(6.5, 0.6 + 2.0 * float(look.trim_prefix("build").to_int()), 5.0) if look.begins_with("build") else Vector3(3.2, 1.6, 8.0)
		if look == "build3":
			focus = Vector3(5.5, 0.3, 5.0)
	var yaw: float = 0.0 if look != "mods" else game.host.rig.yaw
	if game.host._args.has("bld-focus"):
		var f: PackedStringArray = String(game.host._args["bld-focus"]).split(",")
		focus = Vector3(float(f[0]), float(f[1]), float(f[2]))
		yaw = float(f[3]) if f.size() > 3 else yaw
	print("bldx test: %s at %d,%d" % [look, origin.x, origin.y])
	session.call("_on_message", "TILE_DELTA_BATCH", {"type": "TILE_DELTA_BATCH", "tiles": tiles})
	BldTest._close_recovery(game)
	for seconds in range(1, 40):  # the recovery popup (a real gate) returns while the local player has no AFC on record
		game.get_tree().create_timer(seconds * 1.0).timeout.connect(BldTest._close_recovery.bind(game))
	game.host.rig.jump_to(Vector3(origin.x + focus.x, 0.0, origin.y + focus.y), focus.z, yaw)
	if look in ["pod", "other"] and game.host._args.has("pod-shots"):
		_watch_pod(game, String(game.host._args["pod-shots"]))
	elif look == "mods" and game.host._args.has("pod-shots"):
		_shots(game, String(game.host._args["pod-shots"]), [4000, 4600, 5200, 5800])


## --pod-shots=<prefix>: saves what the app shows at fixed times after the first
## pod is spawned (the map runs at an arbitrary frame rate, so --snap-frames
## cannot catch a flight): <prefix>_<ms>.png, then quits.
static func _watch_pod(game: LiveGame, prefix: String) -> void:
	var pods := BldxPods.current
	if pods == null or pods._entries.is_empty():
		game.get_tree().create_timer(0.05).timeout.connect(_watch_pod.bind(game, prefix))
		return
	print("bldx test: pod spawned")
	_shots(game, prefix, [300, 900, 1500, 2300, 3000, 3700, 4400, 5200])


## Saves a frame at each of `times` (ms from now), then quits.
static func _shots(game: LiveGame, prefix: String, times: Array) -> void:
	var last := 0
	for ms: int in times:
		last = ms
		game.get_tree().create_timer(ms / 1000.0).timeout.connect(func() -> void:
			game.get_viewport().get_texture().get_image().save_png("%s_%d.png" % [prefix, ms])
			print("bldx test: shot %d" % ms))
	game.get_tree().create_timer(last / 1000.0 + 1.0).timeout.connect(func() -> void: game.get_tree().quit())


## Structures in the phase bands, as the server sends them under construction.
static func structures(tile: Callable, look: String, now: int, me: String) -> void:
	if look == "pod":
		# Twenty-second build, a quarter (5 s) per phase: the next phase starts 3 s after this loads.
		tile.call(5, 1, {"economicStructureJson": {"ownerId": me, "type": "MANUFACTORY", "status": "under_construction", "startedAt": now - 2000, "completesAt": now + 18000}})
		return
	if look == "build3":
		# On the beach: one being taken down (bands leave top-down), a Trade Nexus under construction (whole), and a Manufactory half built for scale.
		var down3 := now - int(0.3 * 2400000)
		tile.call(4, 0, {"economicStructureJson": {"ownerId": me, "type": "MANUFACTORY", "status": "removing", "startedAt": down3, "completesAt": down3 + 2400000}})
		tile.call(5, 0, {"economicStructureJson": {"ownerId": me, "type": "TRADE_NEXUS", "status": "under_construction", "startedAt": down3, "completesAt": down3 + 2400000}})
		tile.call(6, 0, {"economicStructureJson": {"ownerId": me, "type": "MANUFACTORY", "status": "under_construction", "startedAt": down3, "completesAt": down3 + 2400000}})
		return
	# Each kind in each band (a 40-minute build, so bands are 10 minutes apart and stay put while we look).
	var span := 2400000
	var kinds := ["MANUFACTORY", "TITANIUM_WORKS", "MINE"]
	for row in kinds.size():
		for band in 4:
			var begun := now - int((band + 0.5) / 4.0 * span)
			var fields := {"economicStructureJson": {"ownerId": me, "type": kinds[row], "status": "under_construction", "startedAt": begun, "completesAt": begun + span}}
			if kinds[row] == "MINE":
				fields["resource"] = "TITANIUM"
			tile.call(4 + band, row * 2, fields)
	# One being taken down (bands leave top-down), one whole (a Trade Nexus under construction).
	var down := now - int(0.3 * span)
	tile.call(4, 6, {"economicStructureJson": {"ownerId": me, "type": "MANUFACTORY", "status": "removing", "startedAt": down, "completesAt": down + span}})
	tile.call(5, 6, {"economicStructureJson": {"ownerId": me, "type": "TRADE_NEXUS", "status": "under_construction", "startedAt": now - int(0.3 * span), "completesAt": now + int(0.7 * span)}})


## Hydrogarden bands, and other players' sites.
static func extras(tile: Callable, look: String, now: int, me: String) -> void:
	var span := 2400000
	if look == "hydro":
		for band in 4:
			var begun := now - int((band + 0.5) / 4.0 * span)
			tile.call(4 + band, 0, {"economicStructureJson": {"ownerId": me, "type": "HYDROGARDEN", "status": "under_construction", "startedAt": begun, "completesAt": begun + span}})
		return
	# Someone else's AFC and Manufactory (20 s build: its next phase starts about 3 s after this loads), and our own fort.
	tile.call(7, 4, {"ownerId": "ai-1", "afcJson": {"ownerId": "ai-1", "status": "active", "activatedAt": now - 3600000, "modules": []}})
	tile.call(5, 1, {"ownerId": "ai-1", "economicStructureJson": {"ownerId": "ai-1", "type": "MANUFACTORY", "status": "under_construction", "startedAt": now - 2000, "completesAt": now + 18000}})
	tile.call(3, 1, {"fortJson": {"ownerId": me, "variant": "FORT", "status": "under_construction", "startedAt": now - 2000, "completesAt": now + 18000}})
