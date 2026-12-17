class_name AfcJoinDrop
extends Node
## The join-time AFC drop (client-afc-join-drop/: -timeline.ts, -state.ts and
## client-afc-join-drop.ts tickAfcJoinDrop). Arms when our own AFC is freshly
## activated (afc.activatedAt within 30 min, not captured) and not yet shown,
## hiding the real AFC; starts once the map has been unobstructed for the
## dwell with the AFC comfortably on screen, plays the rocket sound and the
## AfcDropFx; hands the AFC back to the map when the sequence ends; remembers
## the drop as played. Reads only our own AFC tiles (session.own_afcs), never
## the whole map.
##
## Test flag: --afc-drop-test feeds the server's TILE_DELTA_BATCH shape for a
## freshly landed AFC on our home tile (afcJson with activatedAt = now).

## Pinned to the 9 s rocket clip (afc-drop-rocket): full-burn roar, wind-down,
## a lull when the engines cut, impact at 7.15 s, then the ground rumble.
const DWELL_MS := 1200.0
const FULL_BURN_MS := 1700.0
const ENGINE_CUT_MS := 6350.0
const DESCENT_MS := 7150.0
const AFTERGLOW_MS := 2850.0
const TOTAL_MS := DESCENT_MS + AFTERGLOW_MS
const ENGINE_CUT_FALLEN := 0.95
const STREAK_FADE_IN_MS := 500.0
const STREAK_FADE_OUT_MS := 1500.0
const MAX_AGE_MS := 30.0 * 60000.0
const FALLBACK_REVEAL_MS := 5.0 * 60000.0
const ON_SCREEN_MARGIN := 0.8
const SEEN_SECTION := "afc_join_drop"

static var current: AfcJoinDrop

var game: LiveGame
## idle | waiting | playing | done (AfcJoinDropPhase).
var phase := "idle"
var decided_for := ""
var index := -1
var tip_id := ""
var waiting_since := 0.0
var gate_open_since := 0.0
var started_at := 0.0
var _fx: AfcDropFx
var _dirty := true


static func attach(live: LiveGame) -> void:
	var drop := AfcJoinDrop.new()
	drop.game = live
	current = drop
	live.add_child(drop)
	live.session.tiles_changed.connect(func(_indices: PackedInt32Array) -> void: drop._dirty = true)
	if live.host._args.has("afc-drop-test"):
		live.get_tree().create_timer(3.0).timeout.connect(drop._inject_test)


## True while the drop owns the AFC at `at` (isAfcModelHiddenForJoinDrop): the map must not draw it.
static func hides(at: int) -> bool:
	return current != null and current.index == at and (current.phase == "waiting" or current.phase == "playing")


func _exit_tree() -> void:
	if current == self:
		current = null


static func fallen_fraction(age: float) -> float:
	if age <= 0.0:
		return 0.0
	if age >= DESCENT_MS:
		return 1.0
	if age < ENGINE_CUT_MS:
		var s := age / ENGINE_CUT_MS
		return ENGINE_CUT_FALLEN * (1.0 - (1.0 - s) * (1.0 - s))
	var u := (age - ENGINE_CUT_MS) / (DESCENT_MS - ENGINE_CUT_MS)
	return ENGINE_CUT_FALLEN + (1.0 - ENGINE_CUT_FALLEN) * u * u


static func brake_intensity(age: float) -> float:
	if age < 0.0 or age >= ENGINE_CUT_MS:
		return 0.0
	var ignite := minf(1.0, age / 200.0)
	if age < FULL_BURN_MS:
		return ignite
	var wind_down := (age - FULL_BURN_MS) / (ENGINE_CUT_MS - FULL_BURN_MS)
	var cutoff := minf(1.0, (ENGINE_CUT_MS - age) / 120.0)
	return (1.0 - 0.65 * wind_down) * cutoff


static func streak_alpha(age: float) -> float:
	var fade_in := clampf(age / STREAK_FADE_IN_MS, 0.0, 1.0)
	var fade_out := clampf((age - FULL_BURN_MS) / STREAK_FADE_OUT_MS, 0.0, 1.0)
	return fade_in * (1.0 - fade_out)


func _identity(at: int) -> String:
	var afc: Variant = game.session.tile(at).get("afc")
	if not (afc is Dictionary) or String(afc.get("ownerId", "")) != game.session.self_id or afc.get("activatedAt") == null:
		return ""
	return "%d:%d" % [at, int(afc["activatedAt"])]


## Our newest AFC activated within MAX_AGE_MS; a captured one never dropped from orbit.
func _fresh() -> Array:
	var best := []
	for at: int in game.session.own_afcs:
		var afc: Variant = game.session.tile(at).get("afc")
		if not (afc is Dictionary) or afc.get("activatedAt") == null or afc.get("capturedAt") != null:
			continue
		var activated := float(afc["activatedAt"])
		if game.session.now_ms() - activated > MAX_AGE_MS:
			continue
		if best.is_empty() or activated > float(best[1]):
			best = [at, activated]
	return best


func _process(_delta: float) -> void:
	var now := float(Time.get_ticks_msec())
	if phase == "waiting" or phase == "playing":
		if _identity(index) != decided_for:
			_finish(false)  # the AFC went away or was replaced: stand down
			return
	if phase == "idle" or phase == "done":
		if not _dirty:
			return
		_dirty = false
		var fresh := _fresh()
		if fresh.is_empty():
			return
		var identity := "%d:%d" % [int(fresh[0]), int(fresh[1])]
		if identity == decided_for:
			return
		decided_for = identity
		tip_id = "AFC_JOIN_DROP_%d" % int(fresh[1])
		if bool(FlowStore.read(SEEN_SECTION, tip_id, false)):
			phase = "done"
			return
		phase = "waiting"
		if game.host._args.has("afc-drop-test"):
			print("afc join drop: waiting at ", int(fresh[0]))
		index = int(fresh[0])
		waiting_since = now
		gate_open_since = 0.0
		_redraw()
		return
	if phase == "waiting":
		if _gate_open():
			if gate_open_since == 0.0:
				gate_open_since = now
			if now - gate_open_since >= DWELL_MS:
				_start(now)
		else:
			gate_open_since = 0.0
			if now - waiting_since >= FALLBACK_REVEAL_MS:
				_finish(true)
		return
	if _fx != null and not _fx.step(now, _pad_y()):
		_finish(true)
	elif _fx != null and game.host._args.has("afc-drop-shots"):
		_test_shot(now - started_at)


var _shots_taken := 0


## --afc-drop-shots=<dir>: saves the drop at fixed ages, for review without a device.
func _test_shot(age: float) -> void:
	var ages := [800.0, 3500.0, 6600.0, 7300.0, 8000.0, 9200.0]
	if _shots_taken >= ages.size() or age < ages[_shots_taken]:
		return
	var path := "%s/afc-drop-%d.png" % [String(game.host._args["afc-drop-shots"]), int(ages[_shots_taken])]
	_shots_taken += 1
	game.get_viewport().get_texture().get_image().save_png(path)
	print("afc drop shot ", path, " at ", int(age))


func _start(now: float) -> void:
	phase = "playing"
	if game.host._args.has("afc-drop-test"):
		print("afc join drop: playing")
	started_at = now
	var x := index % game.world.width + 0.5
	var z := index / game.world.width + 0.5
	_fx = AfcDropFx.new(WorldWrap.near(Vector3(x, _pad_y(), z)), now)
	game.sites.add_child(_fx)
	_fx.step(now, _pad_y())
	if FlowGame.current != null and FlowGame.current.audio != null:
		FlowGame.current.audio.play_afc_drop()


func _finish(played: bool) -> void:
	if played and tip_id != "":
		FlowStore.write(SEEN_SECTION, tip_id, true)
	var was := index
	phase = "done"
	gate_open_since = 0.0
	if _fx != null:
		_fx.queue_free()
		_fx = null
	index = -1
	if was >= 0:
		game._draw_site(was)
		game.sites.flush()
	_dirty = true


func _redraw() -> void:
	game._draw_site(index)
	game.sites.flush()


func _pad_y() -> float:
	var x := index % game.world.width + 0.5
	var z := index / game.world.width + 0.5
	return maxf(game.world.height_at(x, z), 0.0)


var _why := ""


## isMapUnobstructed + isOnScreen: no sheet or flow card over the map, and the
## AFC well inside the view. --afc-drop-test logs what holds it closed.
func _gate_open() -> bool:
	var why := _closed_by()
	if why != _why and game.host._args.has("afc-drop-test"):
		print("afc join drop gate: ", why if why != "" else "open")
	_why = why
	return why == ""


## Why the gate is closed; empty when it is open.
func _closed_by() -> String:
	if game.session.init.is_empty():
		return "no init"
	if game.screens != null and bool(game.screens.call("is_open")):
		return "screen open"
	var flow := FlowGame.current
	if flow != null:
		# Join lobby, founding, respawn notice and season end are full-screen
		# hosts whose modal shows inside; the AFC recovery popup is a dialog.
		var shown: Array = [flow.afc]
		for card: Variant in [flow.lobby, flow.found, flow.fallen, flow.season_end]:
			shown.append(card.get("_modal") if card is Object else null)
		for card: Variant in shown:
			if card is CanvasItem and (card as CanvasItem).is_visible_in_tree():
				return "flow card " + String((card as Node).get_parent().get_script().resource_path)
	var camera: Camera3D = game.host.rig.camera
	var at := Vector3(index % game.world.width + 0.5, _pad_y(), index / game.world.width + 0.5)
	at = WorldWrap.near(at)
	if not camera.is_position_in_frustum(at):
		return "off screen"
	var size := camera.get_viewport().get_visible_rect().size
	var screen := camera.unproject_position(at)
	var half := size / 2.0
	return "" if absf(screen.x - half.x) <= half.x * ON_SCREEN_MARGIN and absf(screen.y - half.y) <= half.y * ON_SCREEN_MARGIN else "near edge"


## --afc-drop-test: the server's own shape for a freshly landed AFC (runtime-respawn-helpers.ts).
func _inject_test() -> void:
	var session := game.session
	var at := session.home
	if at < 0 or session.init.is_empty():
		get_tree().create_timer(1.0).timeout.connect(_inject_test)  # not logged in yet
		return
	print("afc drop test: fresh AFC on home tile ", at)
	var now := int(session.now_ms())
	var afc := {"ownerId": session.self_id, "status": "active", "activatedAt": now, "landedAt": now, "modules": ["trade", "radar", "masonry"]}
	FlowStore.write(SEEN_SECTION, "AFC_JOIN_DROP_%d" % now, false)
	session.call("_on_message", "TILE_DELTA_BATCH", {"type": "TILE_DELTA_BATCH", "tiles": [{"x": at % game.world.width, "y": at / game.world.width, "afcJson": JSON.stringify(afc)}]})
	game.host.rig.jump_to(Vector3(at % game.world.width + 0.5, 0.0, at / game.world.width + 0.5), 22.0, game.host.rig.yaw)
	# player-1 has lost its AFC: the recovery popup (a real gate) is closed by hand, as a player would.
	if FlowGame.current != null and FlowGame.current.afc != null and FlowGame.current.afc.is_open:
		FlowGame.current.afc.close_dialog()
