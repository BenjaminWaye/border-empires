class_name FlowSeasonEnd
extends Control
## The end of a Sector Contest: the web's "Sector Contest Concluded" plate
## (client-season-end-overlay.ts, client-season-end-overlay/,
## client-next-contest/; look from client-season-end-overlay.css with the
## steampunk theme's buttons). Shows the victor, final standings, victory
## paths, statistics and the score graph, and takes the player's commitment
## to the next contest (START_NEW_SEASON). The server counts the commitments
## and starts the next world.

const DEFAULT_THRESHOLD := 10
const COMPACT_ROWS := 5
const SLOW_BUILD_S := 90.0
const ERROR_CODES := ["FORCE_START_FORBIDDEN", "SEASON_NOT_READY", "SEASON_NOT_ENDED", "ACCOUNT_REQUIRED"]

var flow: FlowGame
var session: LiveSession
var dismissed := false
var vote_count := 0
var voted := false
var threshold := DEFAULT_THRESHOLD
var starting := false
var start_error := ""
var tab := "standings"
var _modal := FlowModal.new()
var _key := ""
var _progress: Label
var _starting_since := 0.0
var _ready_at := 0.0
## The Last Contest Recap and the House Charges reveal.
var recap := FlowRecap.new()


func setup(owner_flow: FlowGame) -> void:
	flow = owner_flow
	session = flow.session
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	var style := FlowKit.box(FlowKit.SE_PLATE_1.lerp(FlowKit.SE_PLATE_2, 0.5), Color("b58a45"), 18, 6, 0, 0)
	style.shadow_color = Color(0, 0, 0, 0.6)
	style.shadow_size = 40
	style.shadow_offset = Vector2(0, 20)
	_modal.max_width = 880.0
	_modal.margins = [20.0, 8.0]
	_modal.build(style, Color(8 / 255.0, 5 / 255.0, 2 / 255.0, 0.86), 0)
	_modal.visible = false
	add_child(_modal)
	flow.block(_modal.backdrop)
	recap.flow = flow
	add_child(recap)
	session.raw.connect(_on_raw)
	take_init()


func take_init() -> void:
	var init := session.init
	vote_count = maxi(int(init.get("seasonStartVoteCount", 0)), 0)
	voted = init.get("seasonStartVoted") == true
	threshold = int(init.get("seasonStartVoteThreshold", 0)) if int(init.get("seasonStartVoteThreshold", 0)) > 0 else DEFAULT_THRESHOLD
	_set_starting(init.get("seasonStartStarting") == true)
	start_error = ""


func _set_starting(value: bool) -> void:
	if value and not starting:
		_starting_since = Time.get_ticks_msec() / 1000.0
		_ready_at = 0.0
	starting = value
	flow.season_starting = value


func _on_raw(type: String, body: Dictionary) -> void:
	match type:
		"SEASON_WINNER_CROWNED":
			if body.get("winner") is Dictionary:
				session.season_winner = body["winner"]
				dismissed = false
				flow.toast("%s won the Sector Contest via %s." % [String(body["winner"].get("playerName", "")), String(body["winner"].get("objectiveName", ""))])
			if body.get("objectives") is Array:
				session.season_victory = body["objectives"]
			if body.get("leaderboard") is Dictionary:
				session.leaderboard = body["leaderboard"]
			session.standings_changed.emit()
		"SEASON_START_VOTE_UPDATE":
			if body.get("voteCount") is float:
				vote_count = maxi(int(body["voteCount"]), 0)
			if body.get("threshold") is float and int(body["threshold"]) > 0:
				threshold = int(body["threshold"])
			if body.get("votedBy") is Array:
				voted = session.self_id in body["votedBy"]
			if body.get("starting") is bool:
				_set_starting(body["starting"])
			if starting:
				start_error = ""
		"SEASON_ROLLOVER_READY":
			_ready_at = Time.get_ticks_msec() / 1000.0 + float(body.get("reconnectInMs", 0)) / 1000.0
		"ERROR":
			if session.season_winner != null and String(body.get("code", "")) in ERROR_CODES:
				_set_starting(false)
				start_error = String(body.get("message", ""))
				if start_error == "":
					start_error = "The next Sector Contest could not start."


func winner() -> Dictionary:
	if session.season_winner is Dictionary:
		return session.season_winner
	return recap.data.get("winner", {}) if viewing_recap() and recap.load_state == "ready" else {}


## The archived recap shows only while this contest has no winner of its own.
func viewing_recap() -> bool:
	return recap.open and not (session.season_winner is Dictionary)


## "Last Contest Recap" (the standings screen's button): the live plate when
## this contest is already won, else the archived one.
func open_last_recap() -> void:
	if session.season_winner is Dictionary:
		dismissed = false
		return
	recap.open_recap()


## nextContestButtonLabel.
static func button_label(is_starting: bool, has_voted: bool, guest: bool, count: int, needed: int) -> String:
	if is_starting and has_voted:
		return "Starting the next Sector Contest…"
	if guest:
		return "Save your empire to join the next Sector Contest"
	if is_starting:
		return "Join now · the next Sector Contest is starting"
	if has_voted:
		return "You're in · %d/%d Houses committed" % [count, needed]
	return "Join the next Sector Contest (%d/%d)" % [count, needed]


## nextContestFineprint.
static func fineprint(needed: int, is_starting: bool, committed: bool) -> String:
	if is_starting:
		return "The next world is being built. You'll be disconnected briefly, then brought into the new Sector Contest automatically." if committed else "The next world is being built. Join now to start in it together with every committed House."
	return "The next Sector Contest starts once %d %s have committed, and every committed House starts together. Until then you can keep looking around this world." % [needed, "House" if needed == 1 else "Houses"]


## The line under the buttons while the next world is built.
static func progress_line(elapsed_s: float, joining_in_s: float) -> String:
	if joining_in_s > -1000.0:
		return "World ready · joining in %ds" % ceili(joining_in_s) if joining_in_s > 0.0 else "World ready · joining…"
	var clock := "%d:%02d" % [int(elapsed_s) / 60, int(elapsed_s) % 60]
	return "Still building the next world · %s · taking longer than usual" % clock if elapsed_s >= SLOW_BUILD_S else "Building the next world · %s" % clock


func _process(_delta: float) -> void:
	var archived := viewing_recap()
	var show := archived or (not winner().is_empty() and not dismissed and not flow.found.required)
	_modal.visible = show
	if not show:
		_key = ""
		return
	var phone := get_viewport_rect().size.x <= 560.0
	_modal.max_width = 420.0 if archived and recap.load_state != "ready" else 880.0
	if archived and recap.load_state != "ready":
		if _key != "recap-status:" + recap.load_state:
			_key = "recap-status:" + recap.load_state
			_render_recap_status(phone)
		return
	if not archived:
		recap.ensure_charges("%s:%s" % [winner().get("playerId"), winner().get("crownedAt")])
	var key := JSON.stringify([archived, recap.charges_key, recap.charges is String, winner().get("playerId"), winner().get("crownedAt"), starting, start_error, vote_count, voted, threshold, flow.lobby.needs_join, tab, phone, session.leaderboard.get("overall", []), session.season_victory.size()])
	if key != _key:
		_key = key
		_render(phone)
	if _progress != null and is_instance_valid(_progress):
		var now := Time.get_ticks_msec() / 1000.0
		_progress.text = progress_line(now - _starting_since, _ready_at - now if _ready_at > 0.0 else -INF)


static func tab_button(label: String, active: bool, on_press: Callable) -> Button:
	var button := Button.new()
	button.text = label.to_upper()
	button.focus_mode = Control.FOCUS_NONE
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	button.add_theme_font_override("font", FlowKit.spaced(FlowKit.spectral_700, 0.15, 12))
	button.add_theme_font_size_override("font_size", 12)
	var style := FlowKit.box(Color.TRANSPARENT, FlowKit.SE_BRASS if active else Color.TRANSPARENT, 0, 0, 8, 10)
	style.border_width_bottom = 2
	for state: String in ["normal", "hover", "pressed"]:
		button.add_theme_stylebox_override(state, style)
	button.add_theme_color_override("font_color", FlowKit.SE_BRASS_HI if active else Color(FlowKit.SE_PARCH, 0.5))
	button.add_theme_color_override("font_hover_color", FlowKit.SE_BRASS_HI if active else FlowKit.SE_PARCH)
	button.add_theme_color_override("font_pressed_color", FlowKit.SE_BRASS_HI)
	button.pressed.connect(on_press)
	return button


static func _gauge(value: String, label: String, phone: bool) -> Control:
	var column := FlowKit.column(0)
	column.custom_minimum_size.x = 46
	if phone:
		column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var number := FlowKit.text(value, FlowKit.spectral_700, 14 if phone else 16, FlowKit.SE_BRASS_HI)
	number.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var caption := FlowKit.text(label, FlowKit.spectral, 9, Color(FlowKit.SE_PARCH, 0.55), 0.12, true)
	caption.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(number)
	column.add_child(caption)
	return column


static func _row(flow: FlowGame, entry: Dictionary, winner_id: String, detached: bool, phone: bool) -> Control:
	var id := String(entry.get("id", ""))
	var mine := id == flow.session.self_id
	var rank := int(entry.get("rank", 0))
	var border := Color(201 / 255.0, 162 / 255.0, 75 / 255.0, 0.16)
	if mine:
		border = Color(95 / 255.0, 174 / 255.0, 125 / 255.0, 0.55)
	if id == winner_id and winner_id != "":
		border = Color(1, 215 / 255.0, 110 / 255.0, 0.55)
	var card := FlowKit.panel(FlowKit.box(Color(41 / 255.0, 28 / 255.0, 12 / 255.0, 0.52), border, 10, 1, 10 if phone else 12, 8 if phone else 9))
	card.modulate.a = 0.92 if detached else 1.0
	var medals := {1: [Color("e3c164"), Color("3a2a08")], 2: [Color("c4ccd4"), Color("2a2f36")], 3: [Color("c58553"), Color("2e1808")]}
	var look: Array = medals.get(rank, [Color("544327"), Color("d8c79a")]) if not detached else [Color("544327"), Color("d8c79a")]
	var medal := FlowKit.panel(FlowKit.box(look[0], Color(0, 0, 0, 0.5), 17, 1))
	medal.custom_minimum_size = Vector2(30, 30) if phone else Vector2(34, 34)
	medal.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var digit := FlowKit.text(str(rank), FlowKit.spectral_700, 15, look[1])
	digit.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	digit.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	medal.add_child(digit)
	var name := FlowKit.row(0)
	name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if id == winner_id and winner_id != "":
		name.add_child(FlowKit.text("♔ ", FlowKit.spectral, 16, FlowKit.SE_BRASS_HI))
	name.add_child(FlowKit.badge("You" if mine else String(entry.get("name", "")), flow.color_of(id), 16, FlowKit.SE_PARCH))
	var gauges := FlowKit.row(6 if phone else 14)
	gauges.add_child(_gauge(FlowKit.number(float(entry.get("score", 0)), 1), "score", phone))
	gauges.add_child(_gauge(FlowKit.number(float(entry.get("tiles", 0))), "tiles", phone))
	gauges.add_child(_gauge(FlowKit.number(float(entry.get("incomePerMinute", 0)) * 1440.0, 1), "coin/day", phone))
	gauges.add_child(_gauge(FlowKit.number(float(entry.get("techs", 0))), "manifests", phone))
	var top := FlowKit.row(8 if phone else 12)
	top.add_child(medal)
	top.add_child(name)
	if phone:
		var stack := FlowKit.column(6)
		stack.add_child(top)
		stack.add_child(gauges)
		card.add_child(stack)
	else:
		top.add_child(gauges)
		card.add_child(top)
	return card


## The standings ledger (standingsLedger); also the lobby's "Current Standings".
static func ledger(flow: FlowGame, title: String, overall: Array, self_entry: Variant, winner_id: String, phone: bool) -> Control:
	var panel := FlowKit.column(12)
	panel.add_child(FlowSeasonEndTabs.panel_title(title))
	var list := FlowKit.column(7)
	var listed := false
	for entry: Variant in overall:
		if entry is Dictionary:
			listed = listed or String(entry.get("id", "")) == flow.session.self_id
			list.add_child(_row(flow, entry, winner_id, false, phone))
	if self_entry is Dictionary and not listed and int(self_entry.get("rank", 0)) != 1:
		list.add_child(_row(flow, self_entry, winner_id, true, phone))
	panel.add_child(list)
	return panel


func _render(phone: bool) -> void:
	var view := get_viewport_rect().size
	var side := 14 if phone else int(clampf(view.x * 0.04, 16, 40))
	var body := _modal.body
	FlowKit.clear(body)
	FlowKit.clear(_modal.footer)
	_progress = null
	var won := winner()
	var winner_id := String(won.get("playerId", ""))
	var archived := viewing_recap()
	var overall: Array = recap.standings() if archived else session.leaderboard.get("overall", [])
	var objectives: Array = recap.objectives() if archived else session.season_victory
	var content := FlowKit.column(0)
	body.add_child(FlowKit.pad(content, side, 20 if phone else 26, side, 12))
	# Header.
	var header := FlowKit.column(4)
	for entry: Array in [["Last Sector Contest" if archived else "The Great Works Have Settled", 11, 0.32, Color(FlowKit.SE_BRASS, 0.85), FlowKit.spectral, true], ["Sector Contest Concluded", int(clampf(view.x * 0.08, 24, 34)) if phone else int(clampf(view.x * 0.06, 28, 46)), 0.14, FlowKit.SE_BRASS_HI, FlowKit.spectral_700, true], ["%d %s vied for the crown" % [overall.size(), "empire" if overall.size() == 1 else "empires"], 13, 0.08, Color(FlowKit.SE_PARCH, 0.72), FlowKit.spectral, false]]:
		header.add_child(FlowKit.wrap(FlowKit.text(entry[0], entry[4], entry[1], entry[3], entry[2], entry[5]), true))
	var rule := FlowKit.panel(FlowKit.box(Color.TRANSPARENT, Color(201 / 255.0, 162 / 255.0, 75 / 255.0, 0.28), 0, 0))
	(rule.get_theme_stylebox("panel") as StyleBoxFlat).border_width_bottom = 1
	(rule.get_theme_stylebox("panel") as StyleBoxFlat).content_margin_bottom = 14
	rule.add_child(header)
	content.add_child(rule)
	# Victor medallion.
	var medal := FlowKit.panel(FlowKit.box(Color(45 / 255.0, 31 / 255.0, 12 / 255.0, 0.91), Color(201 / 255.0, 162 / 255.0, 75 / 255.0, 0.55), 16, 1, 18 if phone else 34, 16 if phone else 22))
	(medal.get_theme_stylebox("panel") as StyleBoxFlat).shadow_color = Color(201 / 255.0, 162 / 255.0, 75 / 255.0, 0.25)
	(medal.get_theme_stylebox("panel") as StyleBoxFlat).shadow_size = 14
	medal.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	var inside := FlowKit.column(4)
	medal.add_child(inside)
	var winner_name := "You" if winner_id == session.self_id else flow.name_of(winner_id, String(won.get("playerName", "")))
	var stamp := FlowDates.local_stamp(float(won.get("crownedAt", 0)))
	for entry: Array in [["♛", 38, FlowKit.SE_BRASS_HI, FlowKit.spectral, 0.0, false], ["Contest Victor", 11, FlowKit.SE_BRASS, FlowKit.spectral, 0.28, true]]:
		var label := FlowKit.text(entry[0], entry[3], entry[1], entry[2], entry[4], entry[5])
		label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		inside.add_child(label)
	var victor := FlowKit.badge_whole(winner_name, flow.color_of(winner_id), 21 if phone else 26, FlowKit.SE_BRASS_HI)
	victor.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	inside.add_child(victor)
	for entry: Array in [[String(won.get("objectiveName", "")), 14, FlowKit.SE_PATINA, FlowKit.spectral_700, 0.04], ["Crowned " + stamp, 11, Color(FlowKit.SE_PARCH, 0.55), FlowKit.spectral, 0.0]]:
		var label := FlowKit.text(entry[0], entry[3], entry[1], entry[2], entry[4])
		label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		inside.add_child(label)
	content.add_child(FlowKit.pad(medal, 0, 22, 0, 14))
	var compact := flow.lobby.needs_join and not archived
	if compact:
		content.add_child(FlowKit.wrap(FlowKit.text("You arrived after the crown was claimed. " + ("Save your empire to join the next Sector Contest." if flow.is_guest() else "Join the next Sector Contest to found your empire."), FlowKit.spectral, 13, Color(FlowKit.SE_PARCH, 0.82))))
		content.add_child(FlowKit.pad(ledger(flow, "Final Standings", overall.slice(0, COMPACT_ROWS), null, winner_id, phone), 0, 22, 0, 0))
	else:
		var tabs := [["standings", "Final Standings"]]
		if not objectives.is_empty():
			tabs.append(["victory", "Victory Paths"])
		tabs.append(["misc", "Statistics"])
		tabs.append(["score-graph", "Score Graph"])
		if not archived:
			tabs.append(["charges", "House Charges"])
		var bar := GridContainer.new()
		bar.columns = 2
		bar.add_theme_constant_override("h_separation", 4)
		bar.add_theme_constant_override("v_separation", 4)
		for entry: Array in tabs:
			bar.add_child(tab_button(entry[1], tab == entry[0], func() -> void: tab = entry[0]))
		var under := FlowKit.panel(FlowKit.box(Color.TRANSPARENT, Color(201 / 255.0, 162 / 255.0, 75 / 255.0, 0.25), 0, 0))
		(under.get_theme_stylebox("panel") as StyleBoxFlat).border_width_bottom = 1
		under.add_child(bar)
		content.add_child(FlowKit.pad(under, 0, 22, 0, 0))
		var panel: Control
		match tab:
			"victory":
				panel = FlowSeasonEndTabs.victory(flow, objectives, won, phone, archived)
			"misc":
				panel = FlowSeasonEndTabs.misc(flow, recap.data.get("seasonStats") if archived else won.get("seasonStats"), phone)
			"score-graph":
				panel = FlowSeasonEndTabs.graph(flow, [] if archived else won.get("scoreHistory"), winner_id)
			"charges":
				panel = recap.charges_panel(phone)
			_:
				panel = ledger(flow, "Final Standings", overall, null if archived else session.leaderboard.get("selfOverall"), winner_id, phone)
		content.add_child(FlowKit.pad(panel, 0, 22, 0, 0))
	# Footer: commit to the next contest, or look around.
	var foot := FlowKit.column(0)
	_modal.footer.add_child(FlowKit.pad(foot, side, 16, side, 18 if phone else 22))
	var buttons := HFlowContainer.new()
	buttons.alignment = FlowContainer.ALIGNMENT_CENTER
	buttons.add_theme_constant_override("h_separation", 10 if phone else 14)
	buttons.add_theme_constant_override("v_separation", 10)
	if archived:
		buttons.add_child(_plate_button("Close", recap.close_recap, phone))
		foot.add_child(buttons)
		return
	var next := _plate_button(button_label(starting, voted, flow.is_guest(), vote_count, threshold), _commit, phone)
	next.disabled = voted
	buttons.add_child(next)
	buttons.add_child(_plate_button("Look Around", func() -> void: dismissed = true, phone))
	foot.add_child(buttons)
	if start_error != "" and not starting:
		foot.add_child(FlowKit.pad(FlowKit.wrap(FlowKit.text(start_error, FlowKit.spectral_700, 12, Color("ffb4a2")), true), 0, 10, 0, 0))
	if starting and voted:
		_progress = FlowKit.text("", FlowKit.spectral, 13, Color(FlowKit.SE_PARCH, 0.85), 0.04)
		_progress.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		foot.add_child(FlowKit.pad(_progress, 0, 12, 0, 0))
	foot.add_child(FlowKit.pad(FlowKit.wrap(FlowKit.text(fineprint(threshold, starting, voted), FlowKit.spectral, 11, Color(FlowKit.SE_PARCH, 0.5)), true), 0, 12, 0, 2))


func _plate_button(label: String, on_press: Callable, phone: bool) -> Button:
	var button := FlowKit.panel_button(label.to_upper(), on_press, 15)
	button.add_theme_font_override("font", FlowKit.spaced(FlowKit.spectral_600, 0.08, 15))
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		var style := button.get_theme_stylebox(state).duplicate() as StyleBox
		style.content_margin_left = 18 if phone else 26
		style.content_margin_right = 18 if phone else 26
		style.content_margin_top = 12 if phone else 13
		style.content_margin_bottom = 12 if phone else 13
		button.add_theme_stylebox_override(state, style)
	if phone:
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return button


func _commit() -> void:
	if voted:
		return
	if flow.is_guest():
		flow.guest_save.open_panel("next-contest")
		return
	start_error = ""
	session.send("START_NEW_SEASON")


## The loading / empty / error card of the reopened recap (.se-recap-status).
func _render_recap_status(phone: bool) -> void:
	FlowKit.clear(_modal.body)
	FlowKit.clear(_modal.footer)
	var content := FlowKit.column(14)
	_modal.body.add_child(FlowKit.pad(content, 20, 24, 20, 12))
	content.add_child(FlowSeasonEndTabs.panel_title("Last Contest Recap"))
	content.add_child(FlowKit.wrap(FlowKit.text(FlowRecap.status_text(recap.load_state), FlowKit.spectral, 14, Color(FlowKit.SE_PARCH, 0.85)), true))
	var buttons := HFlowContainer.new()
	buttons.alignment = FlowContainer.ALIGNMENT_CENTER
	buttons.add_theme_constant_override("h_separation", 10)
	if recap.load_state == "error":
		buttons.add_child(_plate_button("Try Again", recap.open_recap, phone))
	buttons.add_child(_plate_button("Close", recap.close_recap, phone))
	_modal.footer.add_child(FlowKit.pad(buttons, 20, 12, 20, 20))
