class_name AmbientTestInject
extends Node
## --ambient-inject=<kind>@x,y[;<kind>@x,y...]: test flag for the ambient
## layers whose triggers the local world rarely has. Five seconds in, it feeds
## the session the server's own message shapes (TILE_DELTA overlays as
## "<name>Json" text, PLAYER_UPDATE, AETHER_SHIELDS, ACTION_ACCEPTED), as if
## they had arrived on the socket. Nothing is sent to the server.
## Kinds: tower (your Aether Tower on cooldown), siphon (a tower in siphon
## mode), enemy-tower (a rival's shield via AETHER_SHIELDS), dormant (a dormant
## FOOD structure), ferrous / refractive / blackwood (prospect clues), decay
## (an encircled frontier tile in its last 30 s), barb (Insurgents take a
## frontier tile), expand (your EXPAND from the tile west of x,y), hydro /
## skydock (your active structure).

var game: LiveGame
var _clock := 0.0
var _done := false
var _next_barb := 0.0


static func attach(live: LiveGame) -> void:
	if not live.host._args.has("ambient-inject"):
		return
	var node := AmbientTestInject.new()
	node.game = live
	node.name = "AmbientTestInject"
	live.add_child(node)


func _process(delta: float) -> void:
	_clock += delta
	if _clock < 5.0 or game.session.home < 0:
		return
	if not _done:
		_done = true
		_run_specs()
	# "barb" repeats: Insurgents lose and retake the tile every 4 s so the 1.5 s fade can be caught.
	for spec: String in String(game.host._args["ambient-inject"]).split(";"):
		if spec.begins_with("barb@") and _clock > _next_barb:
			_next_barb = _clock + 4.0
			var at := spec.split("@")[1].split(",")
			var x := int(at[0])
			var y := int(at[1])
			if int(_clock / 4.0) % 2 == 0:
				_delta(x, y, {"ownerId": "barbarian-1", "ownershipState": "FRONTIER"})
			else:
				_delta(x, y, {"ownerId": game.session.self_id, "ownershipState": "FRONTIER"})


func _run_specs() -> void:
	for spec: String in String(game.host._args["ambient-inject"]).split(";"):
		var parts := spec.split("@")
		var at := parts[1].split(",") if parts.size() > 1 else PackedStringArray(["0", "0"])
		_inject(parts[0], int(at[0]), int(at[1]))


func _delta(x: int, y: int, fields: Dictionary) -> void:
	var update := {"x": x, "y": y}
	update.merge(fields)
	game.session._on_message("TILE_DELTA", {"updates": [update]})


func _inject(kind: String, x: int, y: int) -> void:
	var session := game.session
	var me := session.self_id
	var now := session.now_ms()
	var at_index := game.world.index_of(x, y)
	print("ambient inject: %s at %d,%d terrain %d tile %s" % [kind, x, y, game.world.terrain[at_index], JSON.stringify(session.tile(at_index)).left(200)])
	match kind:
		"tower", "siphon":
			var tower := {"status": "active", "ownerId": me}
			if kind == "tower":
				tower["cooldownUntil"] = now + 120000.0
			else:
				tower["siphon"] = true
			_delta(x, y, {"ownerId": me, "ownershipState": "SETTLED", "observatoryJson": JSON.stringify(tower)})
		"enemy-tower":
			session._on_message("AETHER_SHIELDS", {"towers": [{"x": x, "y": y, "ownerId": String(session.tile(game.world.index_of(x, y)).get("ownerId", "ai-2"))}]})
		"dormant":
			session._on_message("PLAYER_UPDATE", {"dormantStructures": [{"key": "%d,%d:economicStructure" % [x, y], "resources": ["FOOD"]}]})
		"ferrous", "refractive", "blackwood":
			var signature: String = {"ferrous": "FERROUS_DUST", "refractive": "REFRACTIVE_GROUND", "blackwood": "BLACKWOOD_CANOPY"}[kind]
			_delta(x, y, {"prospectSignature": signature})
		"relic-hint":
			session._on_message("PLAYER_UPDATE", {"relicMapHints": [{"x": x, "y": y, "kind": "RESOURCE", "resource": "TITANIUM"}, {"x": x + 1, "y": y, "kind": "RESOURCE", "resource": "CRYSTAL"}, {"x": x + 2, "y": y, "kind": "RESOURCE", "resource": "UMBRITE"}]})
		"order-marks":  # draws the marks only; the target rules need a real flag with hostile neighbours
			AmbientOrderMarks._flag = game.world.index_of(x, y)
			AmbientOrderMarks._tiles = [game.world.index_of(x + 3, y + 1), game.world.index_of(x + 4, y), game.world.index_of(x + 4, y + 2)]
			AmbientOrderMarks._revision += 1
		"hydro-place":  # opens the Hydroworks placement bar on that tile
			game.orders.select.place.begin("HYDROWORKS", game.world.index_of(x, y))
		"decay":
			_delta(x, y, {"ownerId": me, "ownershipState": "FRONTIER", "frontierDecayKind": "ENCIRCLEMENT", "frontierDecayAt": now + 30000.0})
		"barb":
			_delta(x, y, {"ownerId": "barbarian-1", "ownershipState": "FRONTIER"})
		"expand":
			session._on_message("ACTION_ACCEPTED", {"commandId": "ambient-test-expand", "actionType": "EXPAND", "origin": {"x": x - 1, "y": y}, "target": {"x": x, "y": y}, "resolvesAt": now + 25000.0, "serverNow": now})
		"hydro", "skydock":
			var type := "HYDROWORKS" if kind == "hydro" else "SKY_DOCK"
			_delta(x, y, {"ownerId": me, "ownershipState": "SETTLED", "economicStructureJson": JSON.stringify({"type": type, "status": "active", "ownerId": me})})
