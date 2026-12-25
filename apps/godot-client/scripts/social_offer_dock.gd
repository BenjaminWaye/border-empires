class_name SocialOfferDock
extends Control
## Incoming truce and fealty offers, answered in place (the web client's
## client-diplomacy-offer-dock.ts and its css): a brass dock in the top-right
## corner (under the bars on a phone), three rows at most, each with the
## sender, what they offer, the time left, their note, the terms, and
## Accept / Counter / Decline; "✕" hides a row until Diplomacy. An offer that
## costs something, or would add a second liege, asks for a second tap
## ("Confirm"). The web row's line
## about the sender's recent attacks is not shown.

const MAX_ROWS := 3
const CONFIRM_MS := 10000.0
const PENDING_MS := 15000.0
const INK := Color("f4ead6")

var state: SocialState
var _box := HudKit.column(6)
var _hidden := {}
var _pending := {}
var _first_seen := {}
var _confirm_id := ""
var _confirm_until := 0.0
var _key := ""
var _clock := 0.0
var _timers := {}
var _accepts := {}


func setup(social: SocialState, blockers: Variant) -> void:
	state = social
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_box)
	if blockers is Array:
		blockers.append(_box)
	get_viewport().size_changed.connect(func() -> void: _key = "")


## The second-liege warning on a fealty demand, or "".
func _liege_note(entry: Dictionary) -> String:
	return state.second_liege_note(entry["request"]) if entry["kind"] == "alliance" else ""


func _accept_text(entry: Dictionary, now: float) -> String:
	var id := String(entry["request"].get("id", ""))
	if _pending.has(id):
		return "Sending…"
	var verb := "Confirm" if _confirm_id == id else "Accept"
	return SocialTruceOffers.accept_label(entry["request"], now, verb) if entry["kind"] == "truce" else verb


func _costs(request: Dictionary) -> bool:
	var terms: Variant = request.get("terms")
	return terms is Dictionary and not SocialTerms.goods_empty(terms.get("ask", {}))


func _remaining(kind: String, request: Dictionary, now: float) -> float:
	if kind == "truce":
		return SocialTruceOffers.remaining_ms(request, now)
	if not (request.get("expiresAt") is float or request.get("expiresAt") is int):
		return -1.0
	var id := String(request.get("id", ""))
	if not _first_seen.has(id):
		_first_seen[id] = now
	var life := float(request["expiresAt"]) - float(request.get("createdAt", 0))
	return maxf(0.0, minf(float(_first_seen[id]) + life - now, float(request["expiresAt"]) - now))


## A new truce's countdown is the truce itself, so it reads "3h 50m" as everywhere else.
static func countdown_for(entry: Dictionary, now: float) -> String:
	if entry["kind"] == "truce" and not bool(entry["request"].get("extendsTruce", false)):
		return SocialTruceOffers.left(entry["request"], now)
	return countdown(float(entry["left"]))


static func countdown(ms: float) -> String:
	var total := int(ceil(ms / 1000.0))
	var days := total / 86400
	var hours := (total % 86400) / 3600
	var minutes := (total % 3600) / 60
	if days > 0:
		return "%dd %dh" % [days, hours]
	if hours > 0:
		return "%dh %02dm" % [hours, minutes]
	return "%d:%02d" % [minutes, total % 60]


func entries() -> Array:
	var now := state.session.now_ms()
	var out: Array = []
	var social := state.session.social
	for pair: Array in [["truce", "truceRequests"], ["alliance", "allianceRequests"]]:
		for request: Variant in social.get(pair[1], []):
			if not (request is Dictionary) or _hidden.has(String(request.get("id", ""))):
				continue
			var left := _remaining(String(pair[0]), request, now)
			if left == 0.0:
				continue
			out.append({"kind": pair[0], "request": request, "left": left})
	out.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		return (float(a["left"]) if float(a["left"]) >= 0.0 else INF) < (float(b["left"]) if float(b["left"]) >= 0.0 else INF))
	return out


func _process(delta: float) -> void:
	if state.session.init.is_empty():
		visible = false
		return
	var now := state.session.now_ms()
	visible = not (state.screens != null and bool(state.screens.call("is_open"))) and state.envoy.current().is_empty()
	if _confirm_id != "" and now > _confirm_until:
		_confirm_id = ""
	for id: String in _pending.keys():
		if now > float(_pending[id]):
			_pending.erase(id)
	var list := entries()
	var parts := PackedStringArray([_confirm_id])
	for entry: Dictionary in list:
		parts.append("%s:%s:%s" % [entry["request"].get("id", ""), _pending.has(String(entry["request"].get("id", ""))), _liege_note(entry)])
	var key := "|".join(parts)
	if key != _key:
		_key = key
		_build(list)
		_place.call_deferred()
	_clock += delta
	if _clock >= 0.5:
		_clock = 0.0
		for entry: Dictionary in list:
			var label: Variant = _timers.get(String(entry["request"].get("id", "")))
			if label != null and is_instance_valid(label) and float(entry["left"]) >= 0.0:
				(label as Label).text = countdown_for(entry, now)
			var accept: Variant = _accepts.get(String(entry["request"].get("id", "")))
			if accept != null and is_instance_valid(accept):
				(accept as Button).text = _accept_text(entry, now)


func _button(text: String, primary: bool, on_press: Callable) -> Button:
	var button := HudKit.button(text, primary)
	button.add_theme_font_size_override("font_size", 12)
	button.custom_minimum_size = Vector2(0, 30)
	button.pressed.connect(on_press)
	return button


func _build(list: Array) -> void:
	for child in _box.get_children():
		_box.remove_child(child)
		child.queue_free()
	_timers.clear()
	_accepts.clear()
	var now := state.session.now_ms()
	for entry: Dictionary in list.slice(0, MAX_ROWS):
		_box.add_child(_row(entry, now))
	var more := list.size() - MAX_ROWS
	if more > 0:
		var line := HudKit.label("+%d more offer%s in Diplomacy" % [more, "" if more == 1 else "s"], HudKit.body_font, 12, INK)
		line.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		_box.add_child(line)


func _row(entry: Dictionary, now: float) -> Control:
	var request: Dictionary = entry["request"]
	var kind := String(entry["kind"])
	var id := String(request.get("id", ""))
	var from := String(request.get("fromPlayerId", ""))
	var named := String(request.get("fromName", "")).strip_edges()
	if named == "":
		named = from.left(8)
	var panel := PanelContainer.new()
	var style := HudKit.box(Color(0.17, 0.12, 0.065, 0.94), Color(0.91, 0.72, 0.3, 0.55), 14, 12)
	style.content_margin_top = 9
	style.content_margin_bottom = 9
	style.shadow_color = Color(0, 0, 0, 0.4)
	style.shadow_size = 10
	panel.add_theme_stylebox_override("panel", style)
	var line := HudKit.row(10)
	var icon := HudKit.label("⚐" if kind == "truce" else "♥", HudKit.body_font, 18, HudKit.GOLD)
	icon.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	line.add_child(icon)
	var column := HudKit.column(4)
	column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var head := HudKit.row(6)
	var headline := "offers a truce"
	if kind == "truce" and bool(request.get("extendsTruce", false)):
		headline = "offers to extend your truce by %dh" % int(request.get("durationHours", 12))
	elif kind == "alliance":
		headline = SocialFealty.incoming_headline(SocialFealty.standing(request.get("fealty"), state.session.self_id, from))
	var text := HudKit.label("%s %s" % [named, headline], HudKit.body_font, 13, INK)
	text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(text)
	var runs_out := kind == "truce" and not bool(request.get("extendsTruce", false))
	var left := float(entry["left"])
	if left >= 0.0:
		var timer := HudKit.mono(countdown_for(entry, now), HudKit.GOLD, 11)
		timer.tooltip_text = "Truce time left" if runs_out else "Time left to answer"
		_timers[id] = timer
		head.add_child(timer)
	var hide := Button.new()
	hide.text = "✕"
	hide.flat = true
	hide.focus_mode = Control.FOCUS_NONE
	hide.tooltip_text = "Hide · answer later in Diplomacy"
	hide.add_theme_font_size_override("font_size", 12)
	hide.add_theme_color_override("font_color", Color("cdbd9c"))
	hide.pressed.connect(func() -> void:
		_hidden[id] = true
		_key = "")
	head.add_child(hide)
	column.add_child(head)
	var note := String(request.get("note", "")).strip_edges()
	if note != "":
		column.add_child(_line("“%s”" % note, INK))
	var liege_note := _liege_note(entry)
	if liege_note != "":
		column.add_child(_line(liege_note, HudKit.ALERT))
	var terms := SocialTerms.describe(request.get("terms"), named, true)
	if terms != "":
		column.add_child(_line(terms, Color("e6d3a8")))
	var pending := _pending.has(id)
	var confirming := _confirm_id == id
	var family := "TRUCE" if kind == "truce" else "ALLIANCE"
	var buttons := SocialKit.flow()  # "Accept 3h 48m truce" leaves no room for Decline on a phone
	var yes := _button(_accept_text(entry, now), true, func() -> void:
		if (_costs(request) or _liege_note(entry) != "") and _confirm_id != id:
			_confirm_id = id
			_confirm_until = state.session.now_ms() + CONFIRM_MS
			return
		_confirm_id = ""
		_pending[id] = state.session.now_ms() + PENDING_MS
		if kind == "alliance":
			state.fealty.accept_sent(id, state.session.now_ms())
		state.session.send(family + "_ACCEPT", {"requestId": id, "confirmedResourceSupply": true}))
	_accepts[id] = yes
	yes.disabled = pending
	if confirming:
		yes.tooltip_text = "Tap again to accept: %s" % " ".join([liege_note, terms]).strip_edges()
	buttons.add_child(yes)
	var counter := _button("Counter", false, func() -> void:
		state.focus_id = from
		state.draft = {"counters": {"kind": kind, "requestId": id}, "treaty": kind, "hours": int(request.get("durationHours", 12)),
			"terms": SocialTerms.swapped(request["terms"]) if request.get("terms") is Dictionary else SocialTerms.empty()}
		state.screens.call("open", "Deal"))
	counter.tooltip_text = "Change the terms and send them back"
	counter.disabled = pending
	buttons.add_child(counter)
	var no := _button("Decline", false, func() -> void:
		_pending[id] = state.session.now_ms() + PENDING_MS
		state.session.send(family + "_REJECT", {"requestId": id}))
	no.disabled = pending
	buttons.add_child(no)
	column.add_child(buttons)
	line.add_child(column)
	panel.add_child(line)
	return panel


func _line(text: String, color: Color) -> Label:
	var label := HudKit.label(text, HudKit.body_regular_font, 12, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	return label


func _place() -> void:
	var view := get_viewport_rect().size
	var phone := view.x < 900.0
	var width := (view.x - 24.0) if phone else minf(340.0, view.x - 24.0)
	_box.custom_minimum_size = Vector2(width, 0)
	_box.reset_size()
	_box.position = Vector2(view.x - 12.0 - width, 146.0 if phone else 72.0)
