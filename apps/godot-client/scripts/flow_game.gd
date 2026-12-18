class_name FlowGame
extends Node
## Everything round the game itself once the map is up: joining the Sector
## Contest and founding the House, falling and redeploying, the end of the
## contest, the connection banner, sound, and the Settings gear. One per live
## game; main creates it with FlowGame.attach.

static var current: FlowGame

var host: Node
var session: LiveSession
var game: LiveGame
var hud: Hud
var auth := FlowAuth.new()
var link: FlowLink
var lobby: FlowLobby
var found: FlowFound
var fallen: FlowFallen
var season_end: FlowSeasonEnd
var audio: FlowAudio
var settings: FlowSettings
var photo: FlowPhoto
var afc: FlowAfc
var report: FlowReport
var rally: FlowRally
var deletion: FlowDeletion
var guest_save: FlowGuestSave
var confirm: FlowConfirm
## The next world is being built (seasonEndStarting on the web).
var season_starting := false


## True when the old test behaviour applies: `--live` joins the contest by
## itself. The sign-in flow, or `--flow`, shows the join card instead.
static func auto_join(args: Dictionary) -> bool:
	return FlowStore.entry.get("mode", "args") == "args" and not args.has("flow")


static func attach(main: Node) -> void:
	var flow := FlowGame.new()
	flow.host = main
	main.add_child(flow)


func _ready() -> void:
	current = self
	session = host.get("live")
	game = host.get("game")
	hud = host.get("hud")
	add_child(auth)
	if FlowStore.entry.get("mode", "") in ["account", "guest"]:
		auth.restore()
	audio = FlowAudio.new()
	add_child(audio)
	audio.setup(self)
	season_end = _overlay(FlowSeasonEnd.new())
	fallen = _overlay(FlowFallen.new())
	lobby = _overlay(FlowLobby.new())
	found = _overlay(FlowFound.new())
	link = _overlay(FlowLink.new())
	photo = FlowPhoto.new()
	add_child(photo)
	photo.setup(self)
	settings = _overlay(FlowSettings.new())
	afc = _overlay(FlowAfc.new())
	report = _overlay(FlowReport.new())
	report.auth = auth
	rally = _overlay(FlowRally.new())
	deletion = _overlay(FlowDeletion.new())
	guest_save = _overlay(FlowGuestSave.new())
	confirm = _overlay(FlowConfirm.new())
	# The pill and the badge sit on the map, under every card.
	afc.add_pill(hud)
	guest_save.add_badge(hud)
	for chip: Node in [afc.get("_pill"), afc.get("_inbound"), guest_save.get("_badge")]:
		hud.move_child(chip, season_end.get_index())
	session.raw.connect(func(type: String, body: Dictionary) -> void: FlowSettingsPages.take_raw(session, type, body))
	_wire_gear()
	if host.get("_args").has("flow-test"):
		_run_test(String(host.get("_args")["flow-test"]))


func _exit_tree() -> void:
	if current == self:
		current = null


func _overlay(node: Control) -> Control:
	hud.add_child(node)
	node.call("setup", self)
	return node


## The join and founding cards belong to the sign-in flow; `--live` test runs
## skip them unless `--flow` is passed.
func interactive() -> bool:
	return not auto_join(host.get("_args"))


func toast(text: String, title := "", kind := "") -> void:
	hud.toast(text, title, kind)


## After a reconnect's login message.
func on_init() -> void:
	lobby.take_init()
	found.take_init()
	fallen.take_init()
	season_end.take_init()


func block(control: Control) -> void:
	hud.blockers.append(control)


func color_of(player_id: String) -> Color:
	for entry: Variant in session.init.get("playerStyles", []):
		if entry is Dictionary and String(entry.get("id", "")) == player_id and Color.html_is_valid(String(entry.get("tileColor", ""))):
			return Color.html(String(entry["tileColor"]))
	if player_id == session.self_id and Color.html_is_valid(String(session.player.get("tileColor", ""))):
		return Color.html(String(session.player["tileColor"]))
	if session.territory != null and session.territory.ids.has(player_id):
		return session.territory.colors[int(session.territory.ids[player_id])]
	return Color("d8c79a")


## The name on the standings, else what the map knows (currentPlayerName).
func name_of(player_id: String, fallback := "") -> String:
	for entry: Variant in session.leaderboard.get("overall", []):
		if entry is Dictionary and String(entry.get("id", "")) == player_id:
			return String(entry.get("name", fallback))
	if player_id.begins_with("barbarian"):
		return "the Insurgents"
	var known := session.name_of(player_id)
	return fallback if fallback != "" and known == player_id else known


func is_guest() -> bool:
	return FlowStore.entry.get("mode", "") == "guest"


## "Signed in as ..." (email, else the label).
func account_label() -> String:
	return auth.email if auth.email != "" else auth.label()


## Log Out: forget the saved session and start over at the title screen.
func sign_out() -> void:
	auth.sign_out()
	FlowStore.entry = {}
	get_tree().reload_current_scene()


func open_settings() -> void:
	settings.show_dialog()


## Esc opens Settings only when nothing else is up (client-hud-v2-escape.ts).
func can_open_with_escape() -> bool:
	if photo.active or lobby.visible_now() or found.required or not hud.visible:
		return false
	for dialog: FlowDialog in [afc, report, rally, deletion, guest_save, confirm]:
		if dialog.is_open:
			return false
	if game.screens != null and game.screens.get("_current") != null:
		return false
	var targeting: Variant = game.orders.get("targeting")
	return not (targeting is Object and targeting.has_method("active") and targeting.call("active"))


## The gear at the end of the resource bar opens Settings, as on the web.
func _wire_gear() -> void:
	var bar: Variant = hud.get("_resource_bar")
	if not (bar is Control) or bar.get_child_count() == 0:
		return
	var chip: Control = bar.get_child(bar.get_child_count() - 1)
	chip.mouse_filter = Control.MOUSE_FILTER_STOP
	chip.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	chip.tooltip_text = "Settings · Esc"
	chip.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			settings.toggle())


## Test runs (--flow-test=found|join|lost|unreachable|redeploy): does one thing a few
## seconds in and prints what the server says back.
func _run_test(what: String) -> void:
	session.raw.connect(func(type: String, body: Dictionary) -> void:
		if type in ["JOIN_SEASON_ACK", "ERROR", "INIT", "SEASON_LOBBY_UPDATE"] or (type == "PLAYER_UPDATE" and body.has("profileNeedsSetup")):
			print("flow-test server: %s %s" % [type, JSON.stringify(body).left(200) if type != "INIT" else "needsSeasonJoin=%s" % body.get("needsSeasonJoin")]))
	await get_tree().create_timer(float(host.get("_args").get("flow-test-after", "4"))).timeout
	print("flow-test: %s (link %s, needs join %s, found required %s)" % [what, link.state, lobby.needs_join, found.required])
	match what:
		"found":
			found.submit()
		"join":
			lobby.join()
		"redeploy":
			session.send("REDEPLOY_HOUSE")
		"unreachable":
			host.get("_args")["live"] = "ws://127.0.0.1:9/ws"
			(session.client.get("_socket") as WebSocketPeer).close()
		"lost":
			(session.client.get("_socket") as WebSocketPeer).close()
		"recap":
			season_end.open_last_recap()
		"report", "suggestion":
			report.open_dialog("bug" if what == "report" else "suggestion")
		"rally":
			rally.open_card()
		"delete":
			deletion.open_dialog()
		"guest-save":
			guest_save.open_panel("badge")
		"photo":
			photo.enter()
	if host.get("_args").has("flow-test-shot"):
		await get_tree().create_timer(float(host.get("_args").get("flow-test-shot-after", "1.2"))).timeout
		get_viewport().get_texture().get_image().save_png(String(host.get("_args")["flow-test-shot"]))
	await get_tree().create_timer(6.0).timeout
	print("flow-test after: link %s, needs join %s, found required %s, tiles %d" % [link.state, lobby.needs_join, found.required, session.tiles.size()])
