class_name OrdersReports
extends Node
## A muster flag's "Combat reports" in the right-hand sidebar (a full sheet
## on a phone), as the web client draws it: client-hud-v2-tile-views.ts,
## client-muster-combat-reports/ (-ui.ts, .ts, -style.css), the `.v2t-right`
## panel of client-hud-v2-town-battle.css and `.hud-v2-build-side`. A report
## is filed when one of our attacks resolves (COMBAT_RESULT), under the flag
## that paid for it, and kept on this device per player and season.

const STORE := "user://muster_combat_reports.json"
const MAX_REPORTS := 200
const MAX_PER_FLAG := 40
const MAX_PENDING := 64
const FUNDING_RADIUS := 10
const AUTO_PREFIXES := ["territory-auto:muster-advance:", "territory-auto:muster-march:"]
const MONTHS := ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const PANEL := Color(0.059, 0.051, 0.039, 0.95)
const PARCHMENT := Color("f2e8d3")
const PARCHMENT_300 := Color("e6d6ae")
const PARCHMENT_MUTED := Color("bda880")
const BRASS_100 := Color("f4dfa6")
const BRASS_300 := Color("d9ad52")
const BRASS_500 := Color("b8862f")
const BRASS_700 := Color("8a611f")
const IRON := Color("0c0906")
const EMBER := Color("e2793a")
const VERDIGRIS := Color("7fb8a4")
const CARD := Color(0.078, 0.063, 0.039, 0.5)

var orders: Orders
var session: LiveSession
var world: WorldData
## Newest first; each {id, flagKey, at (unix ms), title, detail, targetX,
## targetY, won, manpowerDelta, coins, read}.
var reports: Array = []
## commandId -> {flagKey, expiresAt} for a flag's own attacks under way.
var _pending := {}
var _scope := ""
var _panel := PanelContainer.new()
var _title := HudKit.label("Combat reports", HudKit.title_font, 18, HudKit.GOLD)
var _focus := HudKit.mono("", HudKit.GOLD_HI, 12)
var _close := HudKit.plain_button(HudKit.WELL, HudKit.GILT, HudKit.GILT, 0)
var _head := MarginContainer.new()
var _list := HudKit.column(10)
var _flag := -1
var _open := {}


func setup(hub: Orders) -> void:
	orders = hub
	session = hub.session
	world = hub.world
	_scope = "%s:%s" % [session.self_id, String(session.season().get("seasonId", ""))]
	_load()
	_build()
	session.raw.connect(_on_raw)
	hub.rig.tile_tapped.connect(func(tile: Vector2i) -> void:
		if _flag >= 0 and world.in_bounds(tile.x, tile.y) and world.index_of(tile.x, tile.y) != _flag:
			close())
	_panel.get_viewport().size_changed.connect(_place)


func _build() -> void:
	_panel.visible = false
	_panel.mouse_filter = Control.MOUSE_FILTER_STOP
	var column := HudKit.column(0)
	_panel.add_child(column)
	var row := HudKit.row(10)
	HudKit.track(_title, 1.44)
	_title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(_title)
	row.add_child(_focus)
	_close.text = "✕"
	_close.add_theme_font_override("font", HudKit.body_font)
	_close.add_theme_font_size_override("font_size", 14)
	_close.add_theme_color_override("font_color", HudKit.TAN)
	_close.add_theme_color_override("font_hover_color", HudKit.TEXT)
	_close.add_theme_color_override("font_pressed_color", HudKit.TEXT)
	_close.tooltip_text = "Close Combat reports"
	_close.pressed.connect(close)
	row.add_child(_close)
	_head.add_child(row)
	column.add_child(_head)
	var scroll := ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	HudKit.thin_scrollbar(scroll.get_v_scroll_bar())
	var pad := MarginContainer.new()
	pad.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	for side: String in ["left", "right"]:
		pad.add_theme_constant_override("margin_" + side, 2)
	pad.add_theme_constant_override("margin_top", 4)
	pad.add_theme_constant_override("margin_bottom", 8)
	_list.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	pad.add_child(_list)
	scroll.add_child(pad)
	column.add_child(scroll)
	orders.hud.add_child(_panel)
	orders.hud.blockers.append(_panel)


func _key(index: int) -> String:
	return "%d,%d" % [index % world.width, index / world.width]


## "Combat reports ▸" on our own flag's tile (flagMenuHtml).
func amend(index: int, rows: Array) -> Array:
	var muster: Variant = orders.state.flags.get(index)
	if muster is Dictionary and String(muster.get("ownerId", "")) == session.self_id:
		rows.append({"id": "reports", "label": "Combat reports ▸", "detail": "", "group": "muster", "disabled": false, "reason": ""})
	return rows


func run(index: int, id: String) -> bool:
	if id != "reports":
		return false
	open(index)
	return true


func open(flag: int) -> void:
	_flag = flag
	_open.clear()
	_focus.text = orders.state.at(flag)
	_panel.visible = true
	orders.hud.move_child(_panel, -1)
	_place()
	_paint()


func close() -> void:
	_panel.visible = false
	_flag = -1


func for_flag(flag_key: String) -> Array:
	return reports.filter(func(report: Dictionary) -> bool: return String(report["flagKey"]) == flag_key)


func _unhandled_input(event: InputEvent) -> void:
	if _panel.visible and event.is_action_pressed("ui_cancel"):
		close()
		get_viewport().set_input_as_handled()


func _place() -> void:
	if not _panel.visible:
		return
	var view := _panel.get_viewport_rect().size
	var phone := view.x < 640.0
	var style := HudKit.box(PANEL, HudKit.EDGE, 0, 0)
	var side := 12 if phone else 18
	_head.add_theme_constant_override("margin_left", side)
	_head.add_theme_constant_override("margin_right", side)
	_head.add_theme_constant_override("margin_top", 8 if phone else 14)
	_head.add_theme_constant_override("margin_bottom", 6 if phone else 10)
	_close.custom_minimum_size = Vector2(44, 44) if phone else Vector2(32, 32)
	if phone:
		# body.hud-v2-compact .hud-v2-build-side: a sheet under the top bar.
		style.border_width_left = 0
		style.border_width_right = 0
		style.corner_radius_top_left = 14
		style.corner_radius_top_right = 14
		style.anti_aliasing = true
		var top := orders.hud.safe_top() + 56.0
		_panel.position = Vector2(0, top)
		_panel.size = Vector2(view.x, view.y - top)
	else:
		# .v2t-right with .hud-v2-build-side's top: 420 wide, 128 down, 212 up.
		_panel.position = Vector2(view.x - 16.0 - 420.0, 128.0)
		_panel.size = Vector2(420.0, maxf(view.y - 128.0 - 212.0, 160.0))
	_panel.add_theme_stylebox_override("panel", style)


func _text(text: String, font: Font, size: int, color: Color) -> Label:
	var label := HudKit.label(text, font, size, color)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return label


static func _amount(value: float) -> String:
	var rounded := roundf(absf(value) * 10.0) / 10.0
	var whole := int(floor(rounded))
	var digits := str(whole)
	var out := ""
	while digits.length() > 3:
		out = "," + digits.right(3) + out
		digits = digits.left(digits.length() - 3)
	out = digits + out
	var tenth := int(round((rounded - whole) * 10.0))
	return out if tenth == 0 else "%s.%d" % [out, tenth]


## toLocaleString(month short, day, 2-digit hour and minute), en-US.
static func _when(unix_ms: float) -> String:
	var bias := int(Time.get_time_zone_from_system().get("bias", 0)) * 60
	var date := Time.get_datetime_dict_from_unix_time(int(unix_ms / 1000.0) + bias)
	var hour := int(date["hour"])
	return "%s %d, %02d:%02d %s" % [MONTHS[int(date["month"]) - 1], int(date["day"]), 12 if hour % 12 == 0 else hour % 12, int(date["minute"]), "AM" if hour < 12 else "PM"]


func _paint() -> void:
	for child in _list.get_children():
		_list.remove_child(child)
		child.queue_free()
	var mine := for_flag(_key(_flag))
	if mine.is_empty():
		var empty := _text("No combat reports yet. This flag’s battles will appear here when they resolve.", HudKit.body_font, 12, PARCHMENT_300)
		_list.add_child(empty)
		return
	var section := HudKit.column(8)
	var head := HudKit.row(8)
	var count := HudKit.label("Latest %d battles" % mine.size(), HudKit.body_font, 12, PARCHMENT_MUTED)
	count.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	head.add_child(count)
	if mine.any(func(report: Dictionary) -> bool: return not bool(report["read"])):
		head.add_child(_read_button(mine))
	section.add_child(head)
	for report: Dictionary in mine:
		section.add_child(_card(report))
	section.add_child(_text("Up to 40 reports per flag, saved in this browser for this Sector Contest.", HudKit.body_font, 12, PARCHMENT_MUTED))
	_list.add_child(section)


func _read_button(mine: Array) -> Button:
	var button := Button.new()
	button.text = "Mark as read"
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.add_theme_font_override("font", HudKit.body_bold_font)
	button.add_theme_font_size_override("font_size", 12)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		button.add_theme_color_override(state, BRASS_100)
	for state: String in ["normal", "hover", "pressed", "focus"]:
		var hot := state in ["hover", "pressed"]
		var style := HudKit.box(Color(0.851, 0.678, 0.322, 0.2) if hot else Color(0.078, 0.063, 0.039, 0.55), BRASS_300 if hot else BRASS_700, 4, 999)
		style.content_margin_left = 10
		style.content_margin_right = 10
		button.add_theme_stylebox_override(state, style)
	button.pressed.connect(func() -> void:
		for report: Dictionary in mine:
			report["read"] = true
		_save()
		_paint())
	return button


func _card(report: Dictionary) -> PanelContainer:
	var unread := not bool(report["read"])
	var card := PanelContainer.new()
	var style := HudKit.box(CARD, BRASS_300 if unread else BRASS_700, 8, 10)
	style.content_margin_left = 10
	style.content_margin_right = 10
	card.add_theme_stylebox_override("panel", style)
	var body := HudKit.column(0)
	card.add_child(body)
	var heading := HudKit.row(8)
	heading.add_child(_text(String(report["title"]), HudKit.title_font, 13, PARCHMENT))
	if unread:
		var badge := PanelContainer.new()
		var pill := HudKit.box(BRASS_500, BRASS_500, 1, 999)
		pill.content_margin_left = 6
		pill.content_margin_right = 6
		badge.add_theme_stylebox_override("panel", pill)
		badge.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		badge.add_child(HudKit.label("New", HudKit.body_bold_font, 10, IRON))
		heading.add_child(badge)
	body.add_child(heading)
	body.add_child(_gap(2))
	body.add_child(HudKit.mono("(%d, %d) · %s" % [int(report["targetX"]), int(report["targetY"]), _when(float(report["at"]))], PARCHMENT_MUTED, 11))
	body.add_child(_gap(6))
	var values := HFlowContainer.new()
	values.add_theme_constant_override("h_separation", 12)
	values.add_theme_constant_override("v_separation", 2)
	var delta := float(report["manpowerDelta"])
	if delta < 0.0:
		values.add_child(HudKit.label("−%s manpower lost" % _amount(delta), HudKit.body_font, 13, EMBER))
	elif delta > 0.0:
		values.add_child(HudKit.label("+%s manpower gained" % _amount(delta), HudKit.body_font, 13, VERDIGRIS))
	else:
		values.add_child(HudKit.label("No manpower lost", HudKit.body_font, 13, PARCHMENT_300))
	if float(report["coins"]) > 0.0:
		values.add_child(HudKit.label("+%s coins plundered" % _amount(float(report["coins"])), HudKit.body_font, 13, VERDIGRIS))
	body.add_child(values)
	body.add_child(_gap(6))
	var id := String(report["id"])
	var summary := Button.new()
	summary.flat = true
	summary.focus_mode = Control.FOCUS_NONE
	summary.alignment = HORIZONTAL_ALIGNMENT_LEFT
	summary.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	summary.text = ("▼ " if _open.has(id) else "▶ ") + "Battle details"
	summary.add_theme_font_override("font", HudKit.body_font)
	summary.add_theme_font_size_override("font_size", 12)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		summary.add_theme_color_override(state, PARCHMENT_MUTED)
	for state: String in ["normal", "hover", "pressed", "focus"]:
		summary.add_theme_stylebox_override(state, StyleBoxEmpty.new())
	summary.pressed.connect(func() -> void:
		if not _open.erase(id):
			_open[id] = true
		_paint())
	body.add_child(summary)
	if _open.has(id):
		body.add_child(_gap(6))
		body.add_child(_detail(String(report["detail"])))
	return card


func _gap(pixels: int) -> Control:
	var gap := Control.new()
	gap.custom_minimum_size.y = pixels
	return gap


## The detail with its plunder in green and its loss in ember
## (reportDetailHtml).
func _detail(detail: String) -> RichTextLabel:
	var text := detail.replace("[", "[lb]")
	var loss := RegEx.create_from_string("Lost [\\d,.]+ manpower\\.")
	var plunder := RegEx.create_from_string("Plundered[\\s\\S]*?(?= Lost |$)")
	text = plunder.sub(text, "[color=#7fb8a4]$0[/color]", true)
	text = loss.sub(text, "[color=#e2793a]$0[/color]", true)
	var label := RichTextLabel.new()
	label.bbcode_enabled = true
	label.fit_content = true
	label.scroll_active = false
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.add_theme_font_override("normal_font", HudKit.body_font)
	label.add_theme_font_size_override("normal_font_size", 12)
	label.add_theme_color_override("default_color", PARCHMENT_300)
	label.add_theme_constant_override("line_separation", 5)
	label.text = text
	return label


func _auto(command_id: String) -> bool:
	return command_id.begins_with(AUTO_PREFIXES[0]) or command_id.begins_with(AUTO_PREFIXES[1])


func _own_flag(index: int) -> bool:
	var muster: Variant = orders.state.flags.get(index)
	return muster is Dictionary and String(muster.get("ownerId", "")) == session.self_id


## The nearest of our flags within the server's remote-funding radius of
## the launch tile (fundingFlagKey).
func _funding_flag(origin: int) -> int:
	var best := -1
	var best_distance := FUNDING_RADIUS + 1
	for flag: int in orders.state.own_flags():
		var distance := orders.state.march_distance(flag, origin)
		if distance < best_distance:
			best = flag
			best_distance = distance
	return best


func _on_raw(type: String, body: Dictionary) -> void:
	var id: Variant = body.get("commandId")
	if not (id is String) or String(id) == "":
		return
	var now := Time.get_unix_time_from_system() * 1000.0
	if type == "COMBAT_START" and _auto(id):
		var origin := orders.state.index_of(body.get("musterOrigin"))
		if origin < 0:
			origin = orders.state.index_of(body.get("origin"))
		if origin < 0:
			return
		for key: String in _pending.keys():
			if now > float(_pending[key]["expiresAt"]):
				_pending.erase(key)
		_pending[id] = {"flagKey": _key(origin), "expiresAt": now + 180000.0}
		while _pending.size() > MAX_PENDING:
			_pending.erase(_pending.keys()[0])
	elif type == "COMBAT_RESULT":
		_record(String(id), body, now)


func _record(id: String, body: Dictionary, now: float) -> void:
	var flag_key := ""
	if _pending.has(id):
		flag_key = String(_pending[id]["flagKey"])
	elif not _auto(id):
		if String(body.get("attackType", "")) == "ATTACK":
			var origin := orders.state.index_of(body.get("origin"))
			var flag := _funding_flag(origin) if origin >= 0 else -1
			flag_key = _key(flag) if flag >= 0 else ""
	else:
		var origin := orders.state.index_of(body.get("musterOrigin"))
		if origin < 0:
			origin = orders.state.index_of(body.get("origin"))
		flag_key = _key(origin) if origin >= 0 and _own_flag(origin) else ""
	_pending.erase(id)
	var target: Variant = body.get("target")
	if flag_key == "" or not (target is Dictionary) or reports.any(func(report: Dictionary) -> bool: return String(report["id"]) == id):
		return
	var line := OrdersBattle.result_line(session, body)
	var cut := line.find(" · ")
	var delta: Variant = body.get("manpowerDelta")
	var gold: Variant = body.get("pillagedGold")
	reports.push_front({
		"id": id, "flagKey": flag_key, "at": now,
		"title": (line.left(cut) if cut >= 0 else line).left(200), "detail": (line.substr(cut + 3) if cut >= 0 else "").left(3000),
		"targetX": int(target.get("x", 0)), "targetY": int(target.get("y", 0)), "won": body.get("attackerWon") == true,
		"manpowerDelta": float(delta) if delta is float or delta is int else 0.0,
		"coins": maxf(0.0, float(gold)) if gold is float or gold is int else 0.0, "read": false,
	})
	reports = _bounded(reports)
	_save()
	if _panel.visible:
		_paint()


func _bounded(list: Array) -> Array:
	var counts := {}
	var out: Array = []
	for report: Dictionary in list:
		var key := String(report["flagKey"])
		if int(counts.get(key, 0)) >= MAX_PER_FLAG or out.size() >= MAX_REPORTS:
			continue
		counts[key] = int(counts.get(key, 0)) + 1
		out.append(report)
	return out


func _load() -> void:
	if not FileAccess.file_exists(STORE):
		return
	# Several Godot runs share user://; skip a file caught empty or mid-write.
	var text := FileAccess.get_file_as_string(STORE).strip_edges()
	if text == "":
		return
	var json := JSON.new()
	if json.parse(text) != OK:
		return
	var saved: Variant = json.data
	if not (saved is Dictionary) or String(saved.get("scope", "")) != _scope or not (saved.get("reports") is Array):
		return
	var kept: Array = []
	for report: Variant in saved["reports"]:
		if report is Dictionary and report.has_all(["id", "flagKey", "at", "title", "detail", "targetX", "targetY", "won", "manpowerDelta", "coins", "read"]):
			kept.append(report)
	reports = _bounded(kept)


func _save() -> void:
	# Written to a temporary name, then renamed over the store, so a reader
	# never sees a half-written file.
	var temp := STORE + ".tmp%d" % OS.get_process_id()
	var file := FileAccess.open(temp, FileAccess.WRITE)
	if file == null:
		return
	file.store_string(JSON.stringify({"scope": _scope, "reports": reports}))
	file.close()
	DirAccess.rename_absolute(temp, STORE)
