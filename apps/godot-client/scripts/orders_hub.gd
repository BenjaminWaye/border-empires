class_name Orders
extends Node
## Military orders, queues and timed actions in live play: owns their state
## (OrdersState), the map markers (OrdersMap), two-step targeting
## (OrdersTargeting), battle presentation (OrdersBattle), the tracker under
## the crest (OrdersTracker) and the orders sheet (OrdersSheet). LiveGame
## makes one and TileActions asks `more` for the extra tile actions.

var game: LiveGame
var hud: Hud
var rig: StrategyCamera
var session: LiveSession
var world: WorldData
var state := OrdersState.new()
var targeting := OrdersTargeting.new()
var map := OrdersMap.new()
var battle := OrdersBattle.new()
var tracker := OrdersTracker.new()
var sheet := OrdersSheet.new()
var more := TileActionsMore.new()
var reports := OrdersReports.new()
var alerts := OrdersBattleAlerts.new()
var select := OrdersSelect.new()
var gate := OrdersAttackGate.new()
var region := OrdersRegionAttack.new()
var effort := OrdersEffort.new()
var launch := OrdersLaunch.new()
var battle_screen := OrdersBattleScreen.new()
var results := OrdersMarchResults.new()


func setup(live_game: LiveGame) -> void:
	game = live_game
	hud = game.host.hud
	rig = game.host.rig
	session = game.session
	world = game.world
	for part: Node in [state, targeting, map, tracker, sheet]:
		add_child(part)
	state.setup(session, world)
	targeting.setup(self)
	map.setup(self)
	battle.setup(self)
	tracker.setup(self)
	sheet.setup(self)
	add_child(reports)
	reports.setup(self)
	alerts.setup(self)
	more.setup(self, game.actions)
	game.actions.more = more
	add_child(select)
	select.setup(self)
	for part: Object in [gate, region, effort, launch, battle_screen]:
		part.setup(self)
	add_child(results)
	results.setup(session, state, battle.mark, func(text: String, title: String, tone: String) -> void:
		hud.toast(text if text != "" else title, title if text != "" else "", tone))
	# Connected after main.gd's own handler, so the tile is selected first.
	rig.tile_tapped.connect(_on_tap)


func _on_tap(tile: Vector2i) -> void:
	if select.tap(tile): return
	if targeting.active() and world.in_bounds(tile.x, tile.y):
		targeting.tap(world.index_of(tile.x, tile.y))


func open_orders(flag: int) -> void:
	sheet.open_orders(flag)


func open_march(flag: int, target: int) -> void:
	sheet.open_march(flag, target)


func fly_to(index: int) -> void:
	if index >= 0:
		game.fly_to(index)


## Test flag `--orders-do=<step>;<step>...`, run one step every 1.5 s from
## six seconds in. A step is `<action id>@x,y` (a tile action), `tap@x,y`
## (a map tap while targeting), `go` (confirm the open sheet) or `fold`
## (unfold the Dev slots chip).
var _script: PackedStringArray
var _script_clock := -6.0


func _process(delta: float) -> void:
	if not game.host._args.has("orders-do"):
		set_process(false)
		return
	if _script.is_empty() and _script_clock == -6.0:
		_script = String(game.host._args["orders-do"]).split(";")
		session.raw.connect(func(type: String, body: Dictionary) -> void:
			if type in ["ERROR", "ACTION_ACCEPTED", "COMBAT_START", "COMBAT_RESULT", "FRONTIER_RESULT", "AETHER_WALL_UPDATE", "COMMAND_REJECTED"]:
				print("orders-do: server ", JSON.stringify(body).left(300)))
	_script_clock += delta
	if _script_clock < 1.5 or _script.is_empty():
		return
	_script_clock = 0.0
	var step := _script[0]
	_script.remove_at(0)
	var parts := step.split("@")
	var index := -1
	if parts.size() > 1:
		var at := parts[1].split(",")
		index = world.index_of(int(at[0]), int(at[1]))
	print("orders-do: ", step)
	match parts[0]:
		"tap":
			game.host._select_tile(Vector2i(index % world.width, index / world.width))
			_on_tap(Vector2i(index % world.width, index / world.width))
		"go":
			sheet.confirm()
		"attack_go":
			effort.confirm()
		var name when name.begins_with("effort_"):
			effort.pick(name.trim_prefix("effort_"))
			battle_screen.render()
		"battle_live":
			battle_screen.open_live(index)
		var name when name.begins_with("snap:"):
			# A mid-run screenshot: snap:<absolute png path>.
			get_viewport().get_texture().get_image().save_png(step.trim_prefix("snap:"))
		"wait":
			pass
		var name when name.begins_with("sel_"):
			select.test_step(name, index)
		"fold":
			tracker._open = true
			tracker._dirty = true
		_:
			game.host._select_tile(Vector2i(index % world.width, index / world.width))
			print("orders-do: offered ", game.actions.list(index).map(func(row: Dictionary) -> String: return String(row["id"]) + ("(off: %s)" % row["reason"] if row["disabled"] else "")))
			game.actions.run(index, parts[0])


## Esc drops an armed ability, else calls off the claim or attack in flight
## (client-selected-actions.ts sends CANCEL_CAPTURE on Esc).
func _unhandled_input(event: InputEvent) -> void:
	if not event.is_action_pressed("ui_cancel"):
		return
	if targeting.active():
		targeting.clear()
	elif not state.captures.is_empty():
		region.stop()
		session.send("CANCEL_CAPTURE")
