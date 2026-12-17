class_name FxCastsTest
extends Node
## --fx-test=<names|all>: plays FxCasts' effects one after another at the
## camera's tile, through the same paths as live play: casts are fed to the
## session's `sent` signal with the real command fields (nothing reaches the
## server), survey pings and the strike announcement go to FxCasts' message
## handler in the server's shape, and a module delivery is a real-shaped
## TILE_DELTA_BATCH for our own AFC. --fx-shots=<dir> saves a picture of each
## effect at fixed ages. --fx-zoom=<distance> sets the camera distance.

const NAMES := ["aether", "survey", "pings", "siphon", "retort", "reveal", "stats", "strike", "levy", "astral", "aegis", "shake", "module"]
const GAP_MS := 6000.0
const SHOT_AGES := [250.0, 750.0, 1300.0, 2000.0]
const AEGIS_SHOT_AGES := [600.0, 1600.0, 2600.0, 3600.0, 4600.0]

var casts: FxCasts
var _queue: Array = []
var _current := ""
var _started := -1.0
var _shot := 0
var _focus := -1
var _waits := 0


static func attach(owner: FxCasts) -> void:
	var test := FxCastsTest.new()
	test.casts = owner
	owner.add_child(test)
	var wanted := String(owner.game.host._args["fx-test"])
	test._queue = NAMES.duplicate() if wanted == "all" or wanted == "" else Array(wanted.split(","))
	owner.get_tree().create_timer(5.0).timeout.connect(test._next)


func _next() -> void:
	if _queue.is_empty():
		_current = ""
		print("fx test: done")
		return
	_current = String(_queue.pop_front())
	if _current == "module" and _test_afcs().is_empty() and _waits < 2:
		_waits += 1  # the snapshot may not have placed our AFC yet
		_queue.push_front("module")
		get_tree().create_timer(2.0).timeout.connect(_next)
		return
	_shot = 0
	var rig: StrategyCamera = casts.game.host.rig
	var world := casts.game.world
	var focus := Vector2i(posmod(int(floor(rig.focus.x)), world.width), posmod(int(floor(rig.focus.z)), world.height))
	if _current == "module":
		for at: int in _test_afcs():
			focus = Vector2i(at % world.width, at / world.width)
			break
	_focus = focus.y * world.width + focus.x
	var distance := float(casts.game.host._args.get("fx-zoom", "14"))
	if _current == "aegis":
		distance = 90.0
	rig.jump_to(Vector3(focus.x + 0.5, 0.0, focus.y + 0.5), distance, rig.yaw)
	_fire(focus)
	_started = float(Time.get_ticks_msec())
	print("fx test: ", _current, " at ", focus)
	get_tree().create_timer(GAP_MS / 1000.0).timeout.connect(_next)


func _fire(at: Vector2i) -> void:
	var session := casts.game.session
	match _current:
		"aether":
			session.sent.emit("AETHER_LANCE", {"x": at.x, "y": at.y})
		"survey":
			session.sent.emit("SURVEY_SWEEP", {"x": at.x, "y": at.y})
		"pings":
			var pings := []
			for d: Vector2i in [Vector2i(2, 1), Vector2i(-3, 2), Vector2i(1, -3), Vector2i(-2, -2), Vector2i(4, 0)]:
				pings.append({"x": at.x + d.x, "y": at.y + d.y, "kind": "town" if d.x == 4 else "resource"})
			casts._on_raw("SURVEY_SWEEP_RESULT", {"type": "SURVEY_SWEEP_RESULT", "pings": pings})
		"siphon":
			session.sent.emit("SIPHON_TILE", {"x": at.x, "y": at.y})
		"retort":
			session.sent.emit("RETORT_RECAST", {"x": at.x, "y": at.y, "targetResource": String(casts.game.host._args.get("fx-retort", "GEMS"))})
		"reveal":
			casts.cast("REVEAL_EMPIRE", _focus, {"targetPlayerId": "ai-1"})
		"stats":
			casts.cast("REVEAL_EMPIRE_STATS", _focus, {"targetPlayerId": "ai-1"})
		"strike":
			session.sent.emit("SOVEREIGN_SIEGE_ENGINE_STRIKE", {"fromX": at.x - 5, "fromY": at.y, "toX": at.x, "toY": at.y})
		"levy":
			session.sent.emit("IMPERIAL_EXCHANGE_LEVY", {"fromX": at.x, "fromY": at.y, "toX": at.x + 4, "toY": at.y})
		"astral":
			session.sent.emit("ASTRAL_DOCK_LAUNCH", {"fromX": at.x, "fromY": at.y})
		"aegis":
			session.sent.emit("AEGIS_LOCK", {"fromX": at.x, "fromY": at.y})
		"shake":
			casts._on_raw("SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT", {"type": "SOVEREIGN_SIEGE_ENGINE_STRIKE_ANNOUNCEMENT", "strikeId": "fx-test-%d" % Time.get_ticks_msec(), "occurredAt": session.now_ms(), "casterName": "Test", "targetX": at.x, "targetY": at.y, "townName": "Test", "populationTier": "TOWN", "populationLost": 100, "targetOwnerName": "Test"})
		"module":
			_inject_module()


## A module docking on our first AFC, in the server's TILE_DELTA_BATCH shape.
## Our own AFC; none exists on the local stack, so the test lands one on our
## first town tile with a real-shaped TILE_DELTA_BATCH (local only, nothing is sent).
func _test_afcs() -> Array:
	var session := casts.game.session
	if session.own_afcs.is_empty() and not session.own_towns.is_empty():
		var at: int = session.own_towns.keys()[0]
		var world := casts.game.world
		var afc := {"ownerId": session.self_id, "modules": [], "status": "active"}
		session.call("_on_message", "TILE_DELTA_BATCH", {"type": "TILE_DELTA_BATCH", "tiles": [{"x": at % world.width, "y": at / world.width, "afcJson": JSON.stringify(afc)}]})
	return session.own_afcs.keys()


func _inject_module() -> void:
	var session := casts.game.session
	for at: int in _test_afcs():
		var afc: Variant = session.tile(at).get("afc")
		if not (afc is Dictionary):
			continue
		var next: Dictionary = (afc as Dictionary).duplicate(true)
		var modules: Array = next.get("modules", []) if next.get("modules") is Array else []
		modules.append("fx-test-module-%d" % Time.get_ticks_msec())
		next["modules"] = modules
		var world := casts.game.world
		casts.game.host.rig.jump_to(Vector3(at % world.width + 0.5, 0.0, at / world.width + 0.5), 14.0, casts.game.host.rig.yaw)
		session.call("_on_message", "TILE_DELTA_BATCH", {"type": "TILE_DELTA_BATCH", "tiles": [{"x": at % world.width, "y": at / world.width, "afcJson": JSON.stringify(next)}]})
		return
	print("fx test: no AFC of ours for the module delivery")


func _process(_delta: float) -> void:
	if _current == "" or _started < 0.0 or not casts.game.host._args.has("fx-shots"):
		return
	var ages: Array = AEGIS_SHOT_AGES if _current == "aegis" else SHOT_AGES
	var age := float(Time.get_ticks_msec()) - _started
	if _shot >= ages.size() or age < float(ages[_shot]):
		return
	var path := "%s/fx-%s-%d.png" % [String(casts.game.host._args["fx-shots"]), _current, int(ages[_shot])]
	_shot += 1
	get_viewport().get_texture().get_image().save_png(path)
	print("fx shot ", path, " at ", int(age), " quality ", FxQuality.shared().quality())
