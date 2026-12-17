class_name FlowLobby
extends Control
## Joining the Sector Contest: the web's join-season overlay
## (client-join-season-overlay.ts with client-join-now-html.ts,
## client-join-season-late-join.ts, client-join-season-waiting/,
## client-season-lobby-panel.ts, client-sector-list/,
## client-join-season-account/, client-join-season-reopen/; look from
## client-season-lobby-style.css). States: sector open, joining, no landing
## site, waiting for the next contest, and the countdown before a contest
## starts. The server decides; JOIN_SEASON_ACK or an ERROR ends "joining".

const JOIN_WATCHDOG_S := 30.0
const BOARD_REFRESH_S := 60.0
const OPEN_LIST_MAX := 8

var flow: FlowGame
var session: LiveSession
var needs_join := false
var open := false
var join_pending := false
var waiting := false
var season_pending := false
var scheduled_start_ms := 0.0
var lobby_count := 0
var lobby_max := 0
var roster: Array = []
var season_started_ms := 0.0
var single_contest := false
var closed_message := ""
var rows: Array = []
var _modal := FlowModal.new()
var _reopen: Button
var _key := ""
var _join_started := 0.0
var _hint: Label
var _countdown: Label
var _tab := "sectors"
var _board_at := -1000.0
var _tick := 0.0
var _invite_label := "Bring a friend →"
var _invite_until := 0.0


func setup(owner_flow: FlowGame) -> void:
	flow = owner_flow
	session = flow.session
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	var phone := FlowKit.is_phone(self)
	var style := FlowKit.box(FlowKit.INK, FlowKit.EDGE, 0, 1, 18 if phone else 10, 18 if phone else 10)
	style.border_width_top = 2
	style.shadow_color = Color(0, 0, 0, 0.5)
	style.shadow_size = 14
	style.shadow_offset = Vector2(0, 10)
	_modal.build(style, Color(9 / 255.0, 8 / 255.0, 6 / 255.0, 0.9))
	_modal.visible = false
	add_child(_modal)
	flow.block(_modal.backdrop)
	_reopen = FlowKit.panel_button("Join this Sector Contest", func() -> void:
		waiting = false
		open = true)
	_reopen.visible = false
	add_child(_reopen)
	flow.block(_reopen)
	session.raw.connect(_on_raw)
	take_init()


func take_init() -> void:
	var init := session.init
	needs_join = bool(init.get("needsSeasonJoin", false)) and flow.interactive()
	open = needs_join
	join_pending = false
	waiting = false
	season_started_ms = float(init.get("seasonStartedAt", 0)) if init.get("seasonStartedAt") is float else 0.0
	single_contest = init.get("singleContest") == true
	closed_message = ""
	season_pending = bool(init.get("seasonPending", false))
	if season_pending:
		scheduled_start_ms = float(init.get("seasonPendingScheduledStartAt", session.now_ms()))
		lobby_count = int(init.get("seasonLobbyWaitingCount", lobby_count))
		lobby_max = int(init.get("seasonLobbyMaxPlayers", lobby_max))
		if init.get("seasonLobbyRoster") is Array:
			roster = init["seasonLobbyRoster"]


func _on_raw(type: String, body: Dictionary) -> void:
	match type:
		"JOIN_SEASON_ACK":
			join_pending = false
			if bool(body.get("spawned", false)):
				needs_join = false
				open = false
				var spawn: Variant = body.get("spawnTile")
				if spawn is Dictionary and spawn.has("x") and spawn.has("y") and session.world != null:
					session.home = session.world.index_of(int(spawn["x"]), int(spawn["y"]))
					flow.game.fly_to(session.home)
		"SEASON_LOBBY_UPDATE":
			lobby_count = int(body.get("waitingCount", lobby_count))
			lobby_max = int(body.get("maxPlayers", lobby_max))
			if body.get("roster") is Array:
				roster = body["roster"]
		"ERROR":
			if not flow.interactive():
				return
			var message := String(body.get("message", ""))
			match String(body.get("code", "")):
				"SEASON_PENDING":
					join_pending = false
					season_pending = true
					scheduled_start_ms = float(body.get("scheduledStartAt", session.now_ms()))
					needs_join = true
					open = true
				"SEASON_FULL":
					join_pending = false
				"NO_LANDING_SITE":
					_board_at = -1000.0
					join_pending = false
					open = true
					closed_message = message if message != "" else "There is no free landing site left on this map, so joining is closed."


func join() -> void:
	if join_pending:
		return
	session.send("JOIN_SEASON")
	join_pending = true
	waiting = false
	_join_started = Time.get_ticks_msec() / 1000.0


func visible_now() -> bool:
	return needs_join and open and not flow.found.required and session.season_winner == null


func _process(delta: float) -> void:
	var show := visible_now()
	_modal.visible = show
	_reopen.visible = needs_join and not open and not flow.found.required and session.season_winner == null
	if _reopen.visible:
		var view := get_viewport_rect().size
		_reopen.reset_size()
		_reopen.position = Vector2((view.x - _reopen.size.x) * 0.5, view.y - _reopen.size.y - (82.0 if FlowKit.is_phone(self) else 16.0)).floor()
	if not show:
		_key = ""
		return
	var now := Time.get_ticks_msec() / 1000.0
	if not season_pending and now - _board_at >= BOARD_REFRESH_S:
		_board_at = now
		_load_board()
	if join_pending and now - _join_started >= JOIN_WATCHDOG_S:
		join_pending = false
		flow.toast("Joining the Sector Contest is taking too long. Try again.")
	if _invite_until > 0.0 and now >= _invite_until:
		_invite_until = 0.0
		_invite_label = "Bring a friend →"
	var key := JSON.stringify([season_pending, scheduled_start_ms, join_pending, waiting, closed_message, lobby_count, lobby_max, roster, rows, season_started_ms, single_contest, _tab, _invite_label, FlowKit.is_phone(self), session.leaderboard.get("overall", []).size() if waiting else 0])
	if key != _key:
		_key = key
		_render()
	_tick += delta
	if _tick >= 0.25:
		_tick = 0.0
		if _hint != null and is_instance_valid(_hint):
			_hint.text = FlowLobbyWords.wait_hint(int(now - _join_started))
		if _countdown != null and is_instance_valid(_countdown):
			var left := scheduled_start_ms - session.now_ms()
			_countdown.text = FlowLobbyWords.countdown(left)
			if left <= -3000.0 and not join_pending:
				join()


func _leader_tiles() -> float:
	var best := -1.0
	for entry: Variant in session.leaderboard.get("overall", []):
		if entry is Dictionary:
			best = maxf(best, float(entry.get("tiles", 0)))
	return best


func _load_board() -> void:
	var http := HTTPRequest.new()
	http.timeout = 8.0
	add_child(http)
	var origin := FlowStore.http_origin(String(flow.host.get("_args").get("live", "")) if String(flow.host.get("_args").get("live", "")).contains("://") else "ws://127.0.0.1:3101/ws")
	if http.request(origin + "/sector/board") != OK:
		http.queue_free()
		return
	var result: Array = await http.request_completed
	http.queue_free()
	var text := (result[3] as PackedByteArray).get_string_from_utf8()
	var board: Variant = JSON.parse_string(text) if int(result[1]) == 200 and text.strip_edges().begins_with("{") else null
	if board is Dictionary and String(board.get("status", "")) == "active":
		rows = [FlowLobbyWords.board_row("public", "Imperial Sector", board, true, "land")]


# -- Cards ---------------------------------------------------------------------

func _kicker(text: String) -> Label:
	return FlowKit.text(text, FlowKit.mono, 12, FlowKit.PARCH_MUTED, 0.08, true)


func _title(text: String) -> Control:
	var view := get_viewport_rect().size
	var label := FlowKit.wrap(FlowKit.text(text, FlowKit.cinzel, int(clampf(view.x * 0.05, 20, 26)), FlowKit.GOLD, 0.08, true))
	var under := FlowKit.panel(FlowKit.box(Color.TRANSPARENT, FlowKit.EDGE, 0, 0))
	var style := under.get_theme_stylebox("panel") as StyleBoxFlat
	style.border_width_bottom = 1
	style.content_margin_bottom = 12
	style.content_margin_right = 36
	under.add_child(label)
	return under


func _summary(text: String) -> RichTextLabel:
	return FlowKit.para(text, 16, FlowKit.TEXT, FlowKit.GOLD_HI)


func _actions() -> HFlowContainer:
	var line := HFlowContainer.new()
	line.alignment = FlowContainer.ALIGNMENT_CENTER
	line.add_theme_constant_override("h_separation", 10)
	line.add_theme_constant_override("v_separation", 10)
	return line


func _here_row() -> Dictionary:
	for entry: Dictionary in rows:
		if entry["here"]:
			return entry
	return {}


func _render() -> void:
	var body := _modal.body
	FlowKit.clear(body)
	_modal.remove_close()
	_hint = null
	_countdown = null
	if season_pending:
		_render_pending(body)
	elif closed_message != "":
		_modal.add_close(_dismiss)
		body.add_child(_kicker("Sector Contest"))
		body.add_child(_title("No landing site left"))
		body.add_child(_summary(closed_message))
		_add_sector_list(body)
		_add_account_footer(body)
	elif waiting and not join_pending and not single_contest:
		_render_waiting(body)
	else:
		_render_join(body)


func _dismiss() -> void:
	if single_contest or closed_message != "":
		open = false
	else:
		waiting = true
		_tab = "sectors"


func _land_button(plain_label := "") -> Button:
	var here := _here_row()
	var land_disabled := bool(here.get("noLandingSite", false))
	var full_by_cap := bool(here.get("full", false)) and not land_disabled
	var wait_first := full_by_cap and not join_pending and not land_disabled
	var label := "This sector is full" if land_disabled else ("Land with a reserved place" if wait_first else ("Land now" if plain_label == "" else plain_label))
	var button := FlowKit.lobby_button(label, plain_label == "" and not wait_first, join)
	button.disabled = land_disabled
	return button


func _render_join(body: VBoxContainer) -> void:
	var here := _here_row()
	if not join_pending:
		_modal.add_close(_dismiss)
	body.add_child(_kicker(String(here.get("title", "Sector Contest"))))
	body.add_child(_title("Entering the Sector" if join_pending else "Sector open"))
	var actions := _actions()
	if join_pending:
		var joining := FlowKit.lobby_button("Joining... setting up your empire", true)
		joining.disabled = true
		var style := FlowKit.box(FlowKit.LINE, FlowKit.EDGE_STRONG, 0, 1, 18, 0)
		joining.add_theme_stylebox_override("disabled", style)
		joining.add_theme_color_override("font_disabled_color", FlowKit.GOLD)
		var spinner := FlowSpinner.new()
		spinner.ring = Color(217 / 255.0, 178 / 255.0, 92 / 255.0, 0.3)
		spinner.arc = FlowKit.GOLD_HI
		spinner.width = 2.0
		spinner.custom_minimum_size = Vector2(16, 16)
		spinner.size = Vector2(16, 16)
		spinner.position = Vector2(18, 16)
		joining.add_child(spinner)
		actions.add_child(joining)
		body.add_child(actions)
		_hint = FlowKit.text(FlowLobbyWords.wait_hint(0), FlowKit.mono, 12, FlowKit.MUTED)
		_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		body.add_child(_hint)
		return
	var texts := FlowKit.column(4)
	for line: String in FlowLobbyWords.warning_lines(session.now_ms(), season_started_ms, single_contest, _leader_tiles()):
		texts.add_child(_summary(line))
	var full_by_cap := bool(here.get("full", false)) and not bool(here.get("noLandingSite", false))
	if full_by_cap:
		texts.add_child(_summary("Every House place in this Sector Contest is taken. Wait for the next contest, or land if you hold a reserved place."))
	body.add_child(texts)
	var wait := FlowKit.lobby_button("Not now" if single_contest else "Wait for the next contest", full_by_cap, _dismiss)
	if full_by_cap:
		actions.add_child(wait)
		actions.add_child(_land_button())
	else:
		actions.add_child(_land_button())
		actions.add_child(wait)
	body.add_child(actions)
	_add_sector_list(body)
	_add_account_footer(body)


func _render_waiting(body: VBoxContainer) -> void:
	body.add_child(_kicker("Sector Contest"))
	body.add_child(_title("Waiting for the next contest"))
	var actions := _actions()
	if flow.is_guest():
		actions.add_child(FlowKit.lobby_button("Save your empire to get an email", false, func() -> void: flow.guest_save.open_panel("contest-email")))
	elif flow.auth.email == "":
		body.add_child(_summary("Your sign-in has no email address, so we can't email you."))
	elif bool(session.player.get("emailNotificationPrefs", {}).get("seasonStart", false)):
		body.add_child(_summary("We'll email **%s** when the next Sector Contest starts." % flow.auth.email))
	else:
		actions.add_child(FlowKit.lobby_button("Email me when the next contest starts", false, func() -> void:
			var prefs: Dictionary = (session.player.get("emailNotificationPrefs", {}) as Dictionary).duplicate()
			prefs["seasonStart"] = true
			session.send("SET_EMAIL_NOTIFICATION_PREFS", {"prefs": prefs})))
	actions.add_child(_land_button("Land now instead"))
	body.add_child(actions)
	var tabs := GridContainer.new()
	tabs.columns = 2
	tabs.add_theme_constant_override("h_separation", 4)
	for entry: Array in [["sectors", "Sectors"], ["standings", "Standings"]]:
		tabs.add_child(FlowSeasonEnd.tab_button(entry[1], _tab == entry[0], func() -> void: _tab = entry[0]))
	body.add_child(tabs)
	if _tab == "sectors":
		if rows.is_empty():
			body.add_child(_summary("No other Sector Contests are running."))
		else:
			_add_sector_list(body)
	elif session.leaderboard.get("overall", []).is_empty():
		body.add_child(_summary("No standings yet."))
	else:
		body.add_child(FlowSeasonEnd.ledger(flow, "Current Standings", session.leaderboard.get("overall", []), session.leaderboard.get("selfOverall"), "", FlowKit.is_phone(self)))
	_add_account_footer(body)


func _render_pending(body: VBoxContainer) -> void:
	body.add_child(_kicker("Beta Sector Contest"))
	body.add_child(_title("Sector Contest starts soon"))
	var local := Time.get_datetime_string_from_unix_time(int(scheduled_start_ms / 1000.0) + int(Time.get_time_zone_from_system().get("bias", 0)) * 60, true)
	body.add_child(_summary("Same starting line for everyone — the whole Sector Contest kicks off in one shot, no head starts. (Your timezone still decides how early you're up to seize it.) Gates open **%s** your local time." % local.substr(0, 16)))
	var view := get_viewport_rect().size
	var clock := FlowKit.panel(FlowKit.box(FlowKit.WELL, FlowKit.EDGE, 0, 1, 0, 14))
	_countdown = FlowKit.text(FlowLobbyWords.countdown(scheduled_start_ms - session.now_ms()), FlowKit.mono_bold, int(clampf(view.x * 0.07, 28, 40)), FlowKit.GOLD_HI, 0.04)
	_countdown.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	clock.add_child(_countdown)
	body.add_child(clock)
	var phone := view.x <= 480.0
	var panel := FlowKit.panel(FlowKit.box(FlowKit.WELL, FlowKit.LINE, 0, 1, 12 if phone else 16, 12 if phone else 14))
	var column := FlowKit.column(10)
	panel.add_child(column)
	column.add_child(FlowKit.text("%d / %d PLAYERS" % [lobby_count, lobby_max] if lobby_max > 0 else "%d PLAYERS WAITING" % lobby_count, FlowKit.cinzel, 13, FlowKit.GOLD, 0.12))
	column.add_child(FlowKit.wrap(FlowKit.text("You're in. Your empire will be placed when the world begins.", FlowKit.spectral, 14, FlowKit.GREEN)))
	if roster.is_empty():
		column.add_child(FlowKit.text("You're the first one here.", FlowKit.spectral, 13, FlowKit.MUTED))
	else:
		var names := FlowKit.column(0)
		for entry: Variant in roster:
			if entry is Dictionary:
				var line := FlowKit.panel(FlowKit.box(Color.TRANSPARENT, FlowKit.LINE, 0, 0, 4, 7))
				(line.get_theme_stylebox("panel") as StyleBoxFlat).border_width_bottom = 1
				var title := String(entry.get("title", ""))
				line.add_child(FlowKit.text(("%s " % title if title != "" else "") + String(entry.get("name", "")), FlowKit.spectral, 14, FlowKit.TEXT))
				names.add_child(line)
		var list := FlowKit.scroll(names)
		list.size_flags_vertical = Control.SIZE_FILL
		list.custom_minimum_size.y = clampf(names.get_child_count() * 38.0, 44.0, minf(180.0, view.y * 0.4))
		column.add_child(list)
	var buttons: BoxContainer = FlowKit.column(10) if phone else FlowKit.row(10)
	for entry: Array in [["Join the Discord", func() -> void: OS.shell_open(FlowStore.DISCORD_URL)], [_invite_label, _copy_invite]]:
		var button := FlowKit.lobby_button(entry[0], false, entry[1])
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		buttons.add_child(button)
	column.add_child(buttons)
	if _invite_until > 0.0:
		column.add_child(FlowKit.text("Invite link copied to clipboard.", FlowKit.spectral, 12, FlowKit.MUTED))
	body.add_child(panel)
	if not join_pending:
		_add_account_footer(body)


func _copy_invite() -> void:
	DisplayServer.clipboard_set(FlowStore.SHARE_URL)
	_invite_label = "Copied!"
	_invite_until = Time.get_ticks_msec() / 1000.0 + 2.5


## "Sector Contests now" (sectorListHtml).
func _add_sector_list(body: VBoxContainer) -> void:
	if rows.is_empty():
		return
	var section := FlowKit.column(10)
	section.add_child(FlowKit.text("Sector Contests now", FlowKit.cinzel, 15, Color(201 / 255.0, 220 / 255.0, 194 / 255.0, 0.86), 0.08, true))
	var list := FlowKit.column(8)
	var shown := 0
	for entry: Dictionary in rows:
		if not entry["here"] and shown >= OPEN_LIST_MAX:
			continue
		shown += 0 if entry["here"] else 1
		var card := FlowKit.panel(FlowKit.box(Color("1b140d"), FlowKit.BRASS_700, 6, 1, 12, 10))
		card.modulate.a = 0.5 if entry["full"] else 1.0
		var line := FlowKit.row(12)
		var words := FlowKit.column(0)
		words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var head := HFlowContainer.new()
		head.add_theme_constant_override("h_separation", 6)
		head.add_child(FlowKit.text(entry["title"], FlowKit.spectral_700, 13, FlowKit.PARCH_100))
		if entry["here"]:
			head.add_child(FlowKit.text("You are here", FlowKit.spectral, 13, FlowKit.VERDIGRIS))
		words.add_child(head)
		words.add_child(FlowKit.wrap(FlowKit.text("%s · %s" % [entry["detail"], entry["fullReason"]] if entry["full"] else entry["detail"], FlowKit.spectral, 13, FlowKit.PARCH_MUTED)))
		line.add_child(words)
		if not entry["here"]:
			var button := FlowKit.panel_button("Full" if entry["full"] else "Enter")
			button.disabled = true
			line.add_child(button)
		card.add_child(line)
		list.add_child(card)
	section.add_child(list)
	body.add_child(section)


## "Signed in as ..." and the account switch (appendJoinAccountFooter).
func _add_account_footer(body: VBoxContainer) -> void:
	if FlowStore.entry.get("mode", "args") in ["args", "dev"]:
		return
	var wrap := FlowKit.panel(FlowKit.box(Color.TRANSPARENT, FlowKit.EDGE, 0, 0))
	var style := wrap.get_theme_stylebox("panel") as StyleBoxFlat
	style.border_width_top = 1
	style.content_margin_top = 12
	var line := FlowKit.row(10)
	line.modulate.a = 0.85
	var who := flow.account_label()
	var label := FlowKit.para("Playing as a guest" if flow.is_guest() else ("Signed in as **%s**" % who if who != "" else "Signed in"), 14, FlowKit.TEXT, FlowKit.TEXT)
	line.add_child(label)
	var switch := FlowKit.link_button("Log out" if flow.is_guest() else "Switch account", FlowKit.GOLD_HI, 14, flow.sign_out)
	switch.custom_minimum_size.y = 44
	line.add_child(switch)
	wrap.add_child(line)
	body.add_child(wrap)

