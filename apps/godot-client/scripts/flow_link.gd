class_name FlowLink
extends Control
## The connection: what the player sees when it drops (the web's
## #map-loading-overlay banner, client-map-loading-view.ts) and getting it
## back without leaving the map (client-network-socket-lifecycle.ts,
## client-inplace-reconnect.ts). As on the web, attacks and claims in flight
## are forgotten when the socket drops; after the new login the server's
## `recovery` says which commands it still holds and where the command
## counter stands. Nothing is sent again.

const GRACE_S := 1.2
const DEPLOY_FLAG_S := 180.0
const SLOW_S := 8.0
const STALLED_S := 25.0
const RECOVERY_TIMEOUT_S := 60.0

var flow: FlowGame
var session: LiveSession
## "initialized", "disconnected", "connecting", "connected" (socket open, no INIT yet).
var state := "initialized"
var _since := 0.0
var _attempt := 0
var _retry_at := 0.0
var _attempt_at := 0.0
var _deploying_until := 0.0
var _detail := ""
var _season_key := ""
var _reloading := false
var _box: PanelContainer
var _title: Label
var _meta: Label
var _buttons: HBoxContainer
var _shown_key := ""
var _up_since := 0.0
var _auth_retrying := false


## The web's reconnect delay: 2, 4, 8, then 16 s, each times 0.5 to 1.5.
static func backoff_s(attempt: int) -> float:
	return minf(16.0, 2.0 * pow(2.0, mini(3, maxi(attempt, 1) - 1))) * (0.5 + randf())


## A hosted sector's entry ticket rides along in AUTH (`sectorTicket`).
static func add_sector_ticket(live: LiveSession, ticket: String) -> void:
	for client: LiveClient in [live.client, live.bulk]:
		if client != null:
			client.auth_extra["sectorTicket"] = ticket


## main's hook: true when the loss is dealt with here.
static func handle_lost(main: Node, reason: String) -> bool:
	if not bool(main.get("_built")):
		if FlowStart.active != null:
			FlowStart.active.on_lost(reason)
			return true
		return false
	var game_flow := FlowGame.current
	if game_flow == null or game_flow.link == null:
		return false
	game_flow.link.on_lost(reason)
	return true


func setup(owner_flow: FlowGame) -> void:
	flow = owner_flow
	session = flow.session
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_season_key = _key_of(session.season())
	session.raw.connect(_on_raw)
	_build()


func _key_of(season: Dictionary) -> String:
	return "%s:%s:%s:%s" % [season.get("seasonId", ""), season.get("worldSeed", ""), season.get("mapStyle", ""), season.get("worldgenVersion", "")]


func _now() -> float:
	return Time.get_ticks_msec() / 1000.0


func on_lost(reason: String) -> void:
	if _reloading:
		return
	# A new world needs a new map: start over (the entry choice is remembered).
	if reason.begins_with("The season ended"):
		_reload("A new Sector Contest has started. Loading it...")
		return
	if state == "initialized" or _since == 0.0:
		_since = _now()
	if state == "initialized":
		FlowSettingsPages.log_disconnect("close", reason, (_now() - _up_since) * 1000.0)
		flow.toast("Building the next Sector Contest. Reconnecting when it's ready..." if flow.season_starting else "Connection lost. Retrying...")
	state = "disconnected"
	_detail = ""
	# In-flight attacks and claims are dropped, as the web client drops them.
	var targets := PackedInt32Array()
	for id: String in session.actions:
		targets.append(int(session.actions[id].get("target", -1)))
	session.actions.clear()
	if not targets.is_empty():
		session.tiles_changed.emit(targets)
	_attempt = mini(4, _attempt + 1)
	_retry_at = _now() + backoff_s(_attempt)


func _reload(message: String) -> void:
	_reloading = true
	flow.toast(message)
	state = "connecting"
	_since = _now() - GRACE_S
	await get_tree().create_timer(2.5).timeout
	get_tree().reload_current_scene()


func retry_now() -> void:
	_retry_at = 0.0
	_reconnect()


func _reconnect() -> void:
	state = "connecting"
	_attempt_at = _now()
	var entry := FlowStore.entry
	var token := String(flow.host.get("_args").get("token", "player-1"))
	if entry.get("mode", "args") in ["account", "guest"]:
		token = await flow.auth.token_for_server()
		if token == "":
			if not flow.auth.signed_in():
				# The saved session is gone: back to the sign-in screen.
				FlowStore.entry = {}
				get_tree().reload_current_scene()
				return
			state = "disconnected"
			_attempt = mini(4, _attempt + 1)
			_retry_at = _now() + backoff_s(_attempt)
			return
		entry["token"] = token
	var url := String(flow.host.get("_args").get("live", ""))
	url = url if url.contains("://") else "ws://127.0.0.1:3101/ws"
	for old: LiveClient in [session.client, session.bulk]:
		if old != null and is_instance_valid(old):
			old.queue_free()
	session.bulk = null
	session.client = LiveClient.new()
	session.start(url, token, url.begins_with("wss://") or flow.host.get("_args").has("hosted"))
	if String(entry.get("ticket", "")) != "":
		add_sector_ticket(session, String(entry["ticket"]))


func _on_raw(type: String, body: Dictionary) -> void:
	match type:
		"SERVER_DEPLOYING":
			_deploying_until = _now() + DEPLOY_FLAG_S
		"LOGIN_PHASE":
			if state != "initialized":
				state = "connected"
				_detail = String(body.get("detail", ""))
		"ERROR":
			if state == "initialized":
				return
			var code := String(body.get("code", ""))
			if code == "AUTH_FAIL" and FlowStore.entry.get("mode", "args") in ["account", "guest"]:
				flow.auth.expires_at = 0.0
			if code in ["AUTH_FAIL", "NO_AUTH", "AUTH_UNAVAILABLE", "SERVER_STARTING", "SERVER_BUSY"]:
				on_lost(code)
				_auth_retrying = code in ["AUTH_UNAVAILABLE", "SERVER_STARTING", "SERVER_BUSY"]
		"INIT":
			if state != "initialized":
				_recovered(body)


## Logged in again: same world -> carry on where we were.
func _recovered(init: Dictionary) -> void:
	if _key_of(session.season()) != _season_key:
		_reload("A new Sector Contest began. World and progression reset.")
		return
	state = "initialized"
	_auth_retrying = false
	_up_since = _now()
	_attempt = 0
	_since = 0.0
	_deploying_until = 0.0
	adopt_pending(session, init)
	# The login message carries our whole view again; ask for the map round
	# the camera afresh.
	session.set("_subscribed", Vector3i(-1, -1, -1))
	session.call("_apply", init.get("initialState", {}).get("tiles", []), true)
	session.player_changed.emit()
	session.standings_changed.emit()
	session.tech_changed.emit()
	session.social_changed.emit()
	flow.on_init()


## Commands the server still holds for us after a reconnect
## (apply-init-pending-action.ts): accepted claims and attacks are tracked
## again so their results are recognised; everything else is dropped.
static func adopt_pending(live: LiveSession, init: Dictionary) -> int:
	live.actions.clear()
	var adopted := 0
	var recovery: Variant = init.get("recovery")
	if not (recovery is Dictionary) or not (recovery.get("pendingCommands") is Array):
		return 0
	for entry: Variant in recovery["pendingCommands"]:
		if not (entry is Dictionary) or String(entry.get("status", "")) != "ACCEPTED":
			continue
		var type := String(entry.get("type", ""))
		var target: Variant = entry.get("payload")
		if type not in ["EXPAND", "ATTACK"] or not (target is Dictionary) or not target.has("toX") or not target.has("toY"):
			continue
		var index := live.world.index_of(int(target["toX"]), int(target["toY"])) if live.world != null else -1
		live.actions[String(entry.get("commandId", ""))] = {"target": index, "resolvesAt": 0.0, "type": type}
		adopted += 1
	return adopted


# -- The banner ----------------------------------------------------------------

func _build() -> void:
	_box = FlowKit.panel(FlowKit.box(Color(6 / 255.0, 12 / 255.0, 22 / 255.0, 0.93), Color(190 / 255.0, 216 / 255.0, 1, 0.36), 12, 1, 12, 10))
	_box.visible = false
	add_child(_box)
	var column := FlowKit.column(4)
	_box.add_child(column)
	var line := FlowKit.row(10)
	var spinner := FlowSpinner.new()
	spinner.ring = Color(190 / 255.0, 216 / 255.0, 1, 0.24)
	spinner.arc = Color("95d4ee")
	spinner.width = 2.0
	spinner.custom_minimum_size = Vector2(18, 18)
	spinner.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	line.add_child(spinner)
	var words := FlowKit.column(2)
	words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_title = FlowKit.wrap(FlowKit.text("", FlowKit.spectral_700, 14, Color("f4fbff")))
	_meta = FlowKit.wrap(FlowKit.text("", FlowKit.spectral, 12, Color(216 / 255.0, 234 / 255.0, 1, 0.78)))
	words.add_child(_title)
	words.add_child(_meta)
	line.add_child(words)
	column.add_child(line)
	column.add_child(FlowLore.figure(Color(190 / 255.0, 216 / 255.0, 1, 0.16), Color(232 / 255.0, 242 / 255.0, 1, 0.9), Color(216 / 255.0, 234 / 255.0, 1, 0.55), 8))
	_buttons = FlowKit.row(8)
	_buttons.alignment = BoxContainer.ALIGNMENT_END
	for entry: Array in [["Retry now", retry_now], ["Reload", func() -> void: get_tree().reload_current_scene()], ["Report bug", func() -> void: flow.report.open_dialog("bug")]]:
		var button := FlowKit.panel_button(entry[0], entry[1], 12, 34)
		button.add_theme_font_override("font", FlowKit.spectral_700)
		if entry[0] != "Retry now":
			# .map-loading-btn-secondary
			button.add_theme_stylebox_override("normal", FlowKit.box(Color(1, 1, 1, 0.08), Color(190 / 255.0, 216 / 255.0, 1, 0.2), 4, 1, 12, 0))
		_buttons.add_child(button)
	column.add_child(_buttons)


## [title, meta, warn] for the state, in the web's words.
func words() -> Array:
	var deploying := _now() < _deploying_until
	var waited := _now() - _since
	match state:
		"disconnected":
			if deploying:
				return ["Server update in progress", "Reconnecting automatically — updates usually complete in 1–2 minutes.", false, ""]
			if _auth_retrying:
				var wait_s := ceili(_retry_at - _now())
				return ["Realtime simulation unavailable", "Waiting for the realtime server to become available. Attempt %d %s" % [_attempt + 1, "starts in %ds." % wait_s if wait_s > 0 else "is starting now."], true, "RLB"]
			return ["Disconnected from server", "Retrying connection...", false, ""]
		"connecting":
			if deploying:
				return ["Reconnecting after update...", "Waiting for the updated server to come back online.", false, ""]
			return ["Connecting to server...", "Retrying connection...", false, ""]
		"connected":
			if waited >= STALLED_S:
				return ["Securing session", "The server hasn't acknowledged sign-in in %.1fs. It may be restarting (~90s) — try again or report a bug." % waited, true, "RLB"]
			if waited >= SLOW_S:
				return ["Securing session", "Login is taking longer than usual (%.1fs). Hang on…" % waited, false, "B"]
			return ["Syncing empire...", _detail if _detail != "" else "Connected to %s" % String(flow.host.get("_args").get("live", "")), false, ""]
	return ["", "", false, ""]


func _process(_delta: float) -> void:
	if state == "initialized":
		if _box.visible:
			_box.visible = false
		return
	if state == "disconnected" and _retry_at > 0.0 and _now() >= _retry_at:
		_retry_at = 0.0
		_reconnect()
	if state != "disconnected" and session.client != null and session.client.is_open() and state == "connecting":
		state = "connected"
	if state != "disconnected" and not _reloading and _now() - _attempt_at >= RECOVERY_TIMEOUT_S:
		# No progress for a minute: treat the attempt as stalled and go again.
		flow.toast("Connection stalled. Retrying...")
		on_lost("stalled")
	var show := _now() - _since >= GRACE_S
	_box.visible = show
	if not show:
		return
	var line := words()
	var key := "%s|%s|%s|%s" % line
	if key != _shown_key:
		_shown_key = key
		_title.text = line[0]
		_meta.text = line[1]
		_buttons.visible = line[3] != ""
		for index in 3:
			(_buttons.get_child(index) as Control).visible = "RLB"[index] in String(line[3])
		var style := _box.get_theme_stylebox("panel") as StyleBoxFlat
		style.bg_color = Color(29 / 255.0, 16 / 255.0, 7 / 255.0, 0.95) if line[2] else Color(6 / 255.0, 12 / 255.0, 22 / 255.0, 0.93)
		style.border_color = Color(1, 198 / 255.0, 140 / 255.0, 0.5) if line[2] else Color(190 / 255.0, 216 / 255.0, 1, 0.36)
	var view := get_viewport_rect().size
	var width := minf(360.0, view.x - 24.0)
	_box.custom_minimum_size.x = width
	_box.size = Vector2(width, 0)
	_box.position = Vector2((view.x - width) * 0.5, 86.0)
