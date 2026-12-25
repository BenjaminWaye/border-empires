class_name HudScreenMessages
extends HudScreenBase
## The thread with one House (the web client's client-house-thread-html.ts and
## client-house-thread-safety-html.ts): report and block controls, letters and
## offers oldest first, then the composer. Opening it sends HOUSE_THREAD_OPEN,
## which marks it read; a letter shows only once the server echoes it.

const REASONS := [["abuse", "Abusive"], ["spam", "Spam"], ["other", "Other"]]
const CONDUCT := "No abuse or harassment. Report or block a House that breaks this."
const MAX_LENGTH := 280
const WEEKDAYS := ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

var state: SocialState
var id := ""
var _edit: LineEdit
var _send_button: Button
var _composer: Control
var _count: Label
var _too_long: Label
var _blocked_note: Label
## -2 closed, -1 reporting the House, else the entry id being reported.
var _reporting := -2
var _last_id := -1


func title() -> String:
	return "Diplomacy"


func hint() -> String:
	return "Fealty and truces"


func listens() -> Array:
	return ["social"]


func interval() -> float:
	return 60.0


func named() -> String:
	if id.begins_with("deleted-"):
		return "a departed House"
	var text := player_name(id)
	return text if text != "" else "Empire"


func opened() -> void:
	state = SocialState.of(session)
	id = state.focus_id
	_reporting = -2
	_last_id = -1
	state.report_notice.erase(id)
	state.open_thread(id)
	if state.test_act.begins_with("say:"):
		state.get_tree().create_timer(4.0).timeout.connect(state.send_message.bind(id, state.test_act.trim_prefix("say:")))
		state.test_act = ""


func _stamp(at: float) -> String:
	var zone := float(Time.get_time_zone_from_system().get("bias", 0)) * 60.0
	var then := Time.get_datetime_dict_from_unix_time(int(at / 1000.0 + zone))
	var today := Time.get_datetime_dict_from_unix_time(int(session.now_ms() / 1000.0 + zone))
	var clock := "%02d:%02d" % [int(then["hour"]), int(then["minute"])]
	if then["year"] == today["year"] and then["month"] == today["month"] and then["day"] == today["day"]:
		return clock
	return "%s %s" % [WEEKDAYS[int(then["weekday"])], clock]


func build(body: VBoxContainer) -> void:
	var nav := SocialKit.flow()
	nav.add_child(SocialKit.link("◁ All empires", func() -> void:
		state.on_screen = ""
		host.open("Diplomacy")))
	var who := HudKit.label(named().to_upper(), HudKit.title_font, 18, HudKit.TEXT)
	who.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	nav.add_child(who)
	nav.add_child(SocialKit.link("◁ Deal", func() -> void:
		state.on_screen = ""
		host.open("Deal")))
	body.add_child(nav)
	var thread: Dictionary = state.threads.get(id, {})
	var mine_blocked := bool(thread.get("blockedByMe", false))
	if not id.begins_with("deleted-"):
		_safety(body, mine_blocked)
	if thread.is_empty():
		empty(body, "Loading…")
	var entries: Array = thread.get("entries", [])
	if not thread.is_empty() and entries.is_empty() and not mine_blocked:
		empty(body, "No messages with %s yet." % named())
	for entry: Variant in entries:
		if entry is Dictionary:
			body.add_child(_entry(entry))
	_awaiting(body, entries, mine_blocked)
	if String(state.report_notice.get(id, "")) != "":
		body.add_child(wrapped(String(state.report_notice[id]), HudKit.GOLD, 12))
	if String(state.refusal.get(id, "")) != "":
		body.add_child(wrapped(String(state.refusal[id]), HudKit.ALERT, 13))
		if _edit != null and _edit.text == "" and state.pending_text.has(id):
			_edit.text = String(state.pending_text[id])
			_sync_length()
			state.pending_text.erase(id)
	var can := bool(thread.get("canMessage", false))
	if _composer != null:
		_composer.visible = can
		_sync_length()
		var reason := String(thread.get("blockedReason", ""))
		_blocked_note.visible = not thread.is_empty() and not can and not (mine_blocked and reason == "You blocked this House.")
		_blocked_note.text = reason if reason != "" else "You can't message this House."
	var newest := int(entries[-1].get("id", -1)) if not entries.is_empty() and entries[-1] is Dictionary else -1
	if newest != _last_id:
		_last_id = newest
		_to_bottom.call_deferred()


func _to_bottom() -> void:
	await host.get_tree().process_frame
	await host.get_tree().process_frame
	if host.is_open() and host._current == self:
		host._scroll.scroll_vertical = int(host._scroll.get_v_scroll_bar().max_value)


func _safety(body: Control, mine_blocked: bool) -> void:
	var line := SocialKit.flow()
	if _reporting > -2:
		var label := HudKit.mono("Report message:" if _reporting >= 0 else "Report House:", HudKit.MUTED, 11)
		label.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		line.add_child(label)
		for reason: Array in REASONS:
			line.add_child(small_button(reason[1], false, func() -> void:
				var fields := {"targetPlayerId": id, "reason": reason[0]}
				if _reporting >= 0:
					fields["entryId"] = _reporting
				session.send("HOUSE_REPORT", fields)
				_reporting = -2
				host.refresh()))
		line.add_child(small_button("Cancel", false, func() -> void:
			_reporting = -2
			host.refresh()))
	else:
		if mine_blocked:
			var blocked := HudKit.mono("BLOCKED", HudKit.ALERT, 11)
			blocked.size_flags_vertical = Control.SIZE_SHRINK_CENTER
			line.add_child(blocked)
		line.add_child(small_button("Report", false, func() -> void:
			_reporting = -1
			host.refresh()))
		line.add_child(small_button("Unblock" if mine_blocked else "Block", false, func() -> void:
			state.unread.erase(id)
			session.send("HOUSE_BLOCK", {"targetPlayerId": id, "blocked": not mine_blocked})))
	body.add_child(line)


func _entry(entry: Dictionary) -> Control:
	var mine := String(entry.get("fromPlayerId", "")) == session.self_id
	var who := "You" if mine else named()
	var kind := String(entry.get("kind", "message"))
	if kind != "message":
		var offer := String(entry.get("offer", "truce"))
		var what := {"truce": "a truce", "alliance": "an oath of fealty", "trade": "a resource trade"}.get(offer, "a truce") as String
		var answered := {"truce": "the truce", "alliance": "the oath of fealty", "trade": "the trade"}.get(offer, "the truce") as String
		var text := "%s offered %s" % [who, what] if kind == "offer" else "%s %s %s" % [who, kind, answered]
		if kind == "offer" and String(entry.get("text", "")) != "":
			text += " · “%s”" % String(entry["text"])
		var line := HudKit.row(8)
		line.alignment = BoxContainer.ALIGNMENT_CENTER
		var label := wrapped(text, HudKit.MUTED, 12)
		label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		line.add_child(label)
		line.add_child(figure(_stamp(float(entry.get("at", 0))), Color(HudKit.MUTED, 0.7), 10))
		return line
	var outer := HudKit.row(6)
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spacer.size_flags_stretch_ratio = 0.25
	var bubble := PanelContainer.new()
	bubble.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	bubble.add_theme_stylebox_override("panel", HudKit.box(Color(0.16, 0.13, 0.07, 0.96) if mine else HudKit.PANEL_RAISED, HudKit.GILT if mine else DIM_BORDER, 8, 6))
	var column := HudKit.column(2)
	column.add_child(wrapped(String(entry.get("text", "")), HudKit.TEXT, 14))
	var foot := HudKit.row(8)
	var time := figure(_stamp(float(entry.get("at", 0))), Color(HudKit.MUTED, 0.8), 10)
	time.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	foot.add_child(time)
	if not mine and not id.begins_with("deleted-"):
		var flag := SocialKit.link("⚑", func() -> void:
			_reporting = int(entry.get("id", 0))
			host.refresh())
		flag.tooltip_text = "Report message"
		flag.custom_minimum_size = Vector2(34, 24)
		foot.add_child(flag)
	column.add_child(foot)
	bubble.add_child(column)
	if mine:
		outer.add_child(spacer)
		outer.add_child(bubble)
	else:
		outer.add_child(bubble)
		outer.add_child(spacer)
	return outer


## "No reply yet · sent 3h ago" once our newest letter is an hour old.
func _awaiting(body: Control, entries: Array, mine_blocked: bool) -> void:
	if mine_blocked or entries.is_empty():
		return
	var letters := 0
	var newest := 0.0
	for index: int in range(entries.size() - 1, -1, -1):
		var entry: Dictionary = entries[index]
		if String(entry.get("fromPlayerId", "")) != session.self_id:
			break
		if String(entry.get("kind", "")) == "message":
			letters += 1
			newest = maxf(newest, float(entry.get("at", 0)))
	var age_hours := int((session.now_ms() - newest) / 3600000.0)
	if letters == 0 or age_hours < 1:
		return
	var age := "%dd" % (age_hours / 24) if age_hours >= 48 else "%dh" % age_hours
	var text := "No reply yet · sent %s ago" % age if letters == 1 else "No reply to your last %d letters · %s" % [letters, age]
	var label := HudKit.mono(text, HudKit.MUTED, 10)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	body.add_child(label)


func build_footer(footer: VBoxContainer) -> void:
	_composer = HudKit.row(8)
	_edit = SocialKit.line_edit("Message", 0)  # nothing is cut: Send waits until it fits
	_edit.text_submitted.connect(func(_text: String) -> void: _send())
	_edit.text_changed.connect(func(_text: String) -> void: _sync_length())
	_composer.add_child(_edit)
	_count = HudKit.mono("", HudKit.MUTED, 10)
	_count.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_composer.add_child(_count)
	_send_button = small_button("Send", true, _send)
	_composer.add_child(_send_button)
	_composer.visible = false
	footer.add_child(_composer)
	_too_long = wrapped("", HudKit.ALERT, 12)
	footer.add_child(_too_long)
	_sync_length()
	_blocked_note = wrapped("", HudKit.MUTED, 13)
	_blocked_note.visible = false
	footer.add_child(_blocked_note)
	var conduct := SocialKit.flow()
	conduct.add_child(HudKit.label(CONDUCT, HudKit.body_regular_font, 11, Color(HudKit.MUTED, 0.85)))
	conduct.add_child(SocialKit.link("Terms", func() -> void: OS.shell_open(FlowStore.TERMS_URL)))
	footer.add_child(conduct)


## A message's length as the server counts it (UTF-16 units, as the web does).
static func length_of(text: String) -> int:
	return text.to_utf16_buffer().size() / 2


## "Too long to send: cut 12.", or "" when it fits.
static func too_long(length: int) -> String:
	return "Too long to send: cut %d." % (length - MAX_LENGTH) if length > MAX_LENGTH else ""


func _sync_length() -> void:
	var length := length_of(_edit.text)
	_count.text = "%d/%d" % [length, MAX_LENGTH]
	_count.add_theme_color_override("font_color", HudKit.ALERT if length >= MAX_LENGTH else HudKit.MUTED)
	_too_long.text = too_long(length)
	_too_long.visible = _too_long.text != "" and _composer.visible
	_send_button.disabled = _too_long.text != ""


func _send() -> void:
	if too_long(length_of(_edit.text)) != "":
		return
	var text := " ".join(_edit.text.strip_edges().split(" ", false))
	if text == "":
		state.refusal[id] = "Write a message first."
		host.refresh()
		return
	state.send_message(id, text)
	_edit.text = ""
	_sync_length()
	host.refresh()
