class_name HudTile
extends PanelContainer
## The selected tile's panel as the web HUD lays it out
## (client-hud-v2-action-bar.ts, client-hud-v2.css .hud-v2-tile): the title
## "GRASSLAND (365, 160)" with the ownership line under it and ✕; one row of
## big buttons (the gold main action, "Build ▸", "Aether ▸", "Details ▾");
## every other action as a small underlined text button, its blocked reason
## under it; then checkboxes. On a phone it is a bottom sheet in place of the
## tab bar (client-hud-v2-compact.css).

signal action(id: String)
signal closed
## Build ▸ / Aether ▸ pressed: "build", "aether", or "" to close the sidebar (HudTileSide).
signal side(mode: String, rows: Array)
## The owner's underlined name in the subtitle was pressed (data-player-name-id).
signal owner_pressed(owner_id: String)

var _title := HudKit.label("", HudKit.title_font, 15, HudKit.GOLD_HI)
var _sub := HudKit.label("", HudKit.body_font, 13, HudKit.MUTED)
var _close := HudKit.plain_button(HudKit.WELL, HudKit.LINE, HudKit.GILT, 0)
var _column := HudKit.column(10)
var _acts := HudKit.column(8)
var _row_a := HudKit.row(8)
var _row_b := HudKit.row(8)
var _open_list := HudKit.column(2)
var _minors := HFlowContainer.new()
var _checks := HudKit.column(4)
var _details := HudKit.label("", HudKit.body_regular_font, 13, HudKit.TAN)
var _compact := false
var _open := ""
var _last: Array = []
var _detail_lines := PackedStringArray()
## .hud-v2-tile-status: the header chip (TileActions.header()["status"]); with
## help text it is a button opening that explainer (.hud-v2-status-help).
var _head := HudKit.row(12)
var _status := HudKit.plain_button(Color(0, 0, 0, 0), HudKit.LINE, HudKit.LINE, 8)
var _status_row := HudKit.row(0)
var _status_help := HudKit.label("", HudKit.body_regular_font, 13, HudKit.TAN)
var _state := {}
## The subtitle line: stance tag, the owner's name as a link, then the rest;
## the fact strip under the head (TileFacts). Set by set_extras before show_tile.
var _sub_line := HudKit.row(0)
var _tag_slot := HudKit.row(0)
var _owner := LinkButton.new()
var _facts := HudKit.row(0)
var _extras := {}
var _owner_id := ""
## The ownership words' fold-out explainer (TileOwnershipHelp).
var _help_box := PanelContainer.new()


func _init() -> void:
	mouse_filter = Control.MOUSE_FILTER_STOP
	visible = false
	var head := _head
	var text := HudKit.column(1)
	text.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	HudKit.track(_title, 0.9)
	_title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_sub.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	text.add_child(_title)
	_tag_slot.add_theme_constant_override("separation", 0)
	_tag_slot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_sub_line.add_child(_tag_slot)
	_owner.underline = LinkButton.UNDERLINE_MODE_ALWAYS
	_owner.focus_mode = Control.FOCUS_NONE
	_owner.add_theme_font_override("font", HudKit.body_font)
	_owner.add_theme_font_size_override("font_size", 13)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		_owner.add_theme_color_override(key, HudKit.TEXT)
	_owner.pressed.connect(func() -> void: owner_pressed.emit(_owner_id))
	_sub_line.add_child(_owner)
	_sub.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_sub_line.add_child(_sub)
	text.add_child(_sub_line)
	text.add_child(_help_box)
	TileOwnershipHelp.attach(_sub, _help_box)
	head.add_child(text)
	_status.visible = false
	_status.add_theme_font_override("font", HudKit.mono_font)
	_status.add_theme_font_size_override("font_size", 11)
	_status.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_status.pressed.connect(func() -> void:
		_open = "" if _open == "status" else "status"
		_fill())
	head.add_child(_status)
	_close.text = "✕"
	_close.add_theme_color_override("font_color", HudKit.TAN)
	_close.add_theme_color_override("font_hover_color", HudKit.TEXT)
	_close.custom_minimum_size = Vector2(28, 28)
	_close.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	_close.pressed.connect(func() -> void: closed.emit())
	head.add_child(_close)
	_column.add_child(head)
	_status_row.visible = false
	_column.add_child(_status_row)
	_column.add_child(_facts)
	_acts.add_child(_row_a)
	_acts.add_child(_row_b)
	_open_list.visible = false
	_column.add_child(_open_list)
	_details.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_details.visible = false
	_column.add_child(_details)
	_status_help.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_status_help.visible = false
	_column.add_child(_status_help)
	_column.add_child(_acts)  # the web's pops (Details, the flag menu, status help) sit above the act row
	_minors.add_theme_constant_override("h_separation", 14)
	_minors.add_theme_constant_override("v_separation", 4)
	_column.add_child(_minors)
	_column.add_child(_checks)
	add_child(_column)
	_style()


func set_compact(phone: bool) -> void:
	if phone == _compact:
		return
	_compact = phone
	_close.custom_minimum_size = Vector2(44, 44) if phone else Vector2(28, 28)
	_close.add_theme_font_size_override("font_size", 16 if phone else 13)
	_sub.text_overrun_behavior = TextServer.OVERRUN_NO_TRIMMING if phone else TextServer.OVERRUN_TRIM_ELLIPSIS
	_sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART if phone else TextServer.AUTOWRAP_OFF
	_style()
	_paint_status()
	if visible:
		_fill()


## The header chip: {text, tone ("neutral" | "warning"), help} or {}.
func set_status(status: Dictionary) -> void:
	if JSON.stringify(status) == JSON.stringify(_state):
		return
	_state = status.duplicate()
	if _open == "status" and String(_state.get("help", "")) == "":
		_open = ""
	_paint_status()


func _paint_status() -> void:
	var text := String(_state.get("text", ""))
	var help := String(_state.get("help", ""))
	var tint := HudKit.AMBER if String(_state.get("tone", "")) == "warning" else HudKit.TAN
	_status.visible = text != ""
	_status.text = text + (" ⓘ" if help != "" else "")
	_status.tooltip_text = "What does this mean?" if help != "" else ""
	_status.mouse_filter = Control.MOUSE_FILTER_STOP if help != "" else Control.MOUSE_FILTER_IGNORE
	for key: String in ["font_color", "font_hover_color", "font_pressed_color", "font_disabled_color"]:
		_status.add_theme_color_override(key, tint)
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		_status.add_theme_stylebox_override(state, HudKit.box(Color(0, 0, 0, 0), HudKit.AMBER if tint == HudKit.AMBER else HudKit.LINE, 8))
	_status_help.text = "%s: %s" % [text, help]
	# Compact: the chip gets its own line under the title (grid-row 2).
	var host := _status_row if _compact else _head
	if _status.get_parent() != host:
		_status.get_parent().remove_child(_status)
		host.add_child(_status)
		if host == _head:
			_head.move_child(_status, _head.get_child_count() - 2)
	_status_row.visible = _compact and _status.visible


## The web's button title: the reason when blocked, else the detail line.
static func _tip(row: Dictionary) -> String:
	if bool(row.get("disabled", false)) and String(row.get("reason", "")) != "":
		return String(row["reason"])
	var about := String(row.get("description", ""))
	return about if about != "" else String(row["label"])


func _style() -> void:
	var style := HudKit.box(HudKit.INK, HudKit.GILT, 0)
	if _compact:
		style.set_border_width_all(0)
		style.border_width_top = 1
		style.corner_radius_top_left = 14
		style.corner_radius_top_right = 14
		style.content_margin_left = 10
		style.content_margin_right = 10
		style.content_margin_top = 16
		style.content_margin_bottom = 10
	else:
		style.content_margin_left = 14
		style.content_margin_right = 14
		style.content_margin_top = 12
		style.content_margin_bottom = 12
	style.shadow_color = Color(0, 0, 0, 0.5)
	style.shadow_size = 14
	style.shadow_offset = Vector2(0, 10)
	add_theme_stylebox_override("panel", style)
	_column.add_theme_constant_override("separation", 8 if _compact else 10)


func _draw() -> void:
	if _compact:  # the sheet's grabber mark
		draw_rect(Rect2(size.x * 0.5 - 20.0, 6.0, 40.0, 4.0), HudKit.GILT)


## {tag, tag_words, owner_id, owner_name, facts} for the next show_tile:
## the stance tag (TileFacts.stance), the linked name and the fact strip.
func set_extras(extras: Dictionary) -> void:
	_extras = extras


func _paint_sub(sub: String) -> void:
	for child in _tag_slot.get_children() + _facts.get_children():
		child.get_parent().remove_child(child)
		child.queue_free()
	var kind := String(_extras.get("tag", ""))
	if kind != "":
		_tag_slot.add_child(TileFacts.tag(kind, String(_extras.get("tag_words", ""))))
		var gap := Control.new()  # .hud-v2-stance-tag margin-right: 6px
		gap.custom_minimum_size.x = 6
		_tag_slot.add_child(gap)
	_tag_slot.visible = kind != ""
	var name := String(_extras.get("owner_name", ""))
	var linked := name != "" and sub.begins_with(name)
	_owner.visible = linked
	_owner.text = name if linked else ""
	_sub.text = sub.substr(name.length()) if linked else sub
	var facts: Array = _extras.get("facts", [])
	if not facts.is_empty():
		var strip := TileFacts.strip(facts)
		strip.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		_facts.add_child(strip)
	_facts.visible = not facts.is_empty()
	_owner_id = String(_extras.get("owner_id", ""))
	TileOwnershipHelp.paint(_sub, _help_box, [] if linked else _extras.get("help", []))
	_extras = {}  # one show_tile's worth: other callers (a selection box) get none


## MOVED_BUTTON_GRACE_MS: a tap this soon after the buttons changed was aimed
## at what stood there before.
const MOVED_GRACE_MS := 800
var buttons_moved_at := -MOVED_GRACE_MS


static func action_ids(actions: Array) -> PackedStringArray:
	var out := PackedStringArray()
	for action: Variant in actions:
		out.append(String(action.get("id", "")) if action is Dictionary else str(action))
	return out


func just_moved() -> bool:
	return Time.get_ticks_msec() - buttons_moved_at < MOVED_GRACE_MS


## `detail` is " · "-joined lines from LiveGame.select: "(x,y)" first.
func show_tile(title: String, detail: String, owner_name: String, actions: Array) -> void:
	var lines := detail.split(" · ", false)
	var coords := ""
	if not lines.is_empty() and lines[0].begins_with("(") and lines[0].contains(","):
		coords = lines[0].replace(",", ", ")
		lines.remove_at(0)
	var sub := owner_name
	if title == "Unexplored":
		_title.text = "Unexplored"
		sub = coords
	else:
		_title.text = (title.to_upper() + (" " + coords if coords != "" else "")).strip_edges()
		if owner_name == "Yours":
			sub = "Your garrisoned land" if lines.has("Garrisoned") else "Your frontier"
		elif owner_name == "" and coords == "":
			sub = detail
			lines = PackedStringArray()
		elif owner_name == "" or owner_name == "Unclaimed":
			sub = "Open sea" if title.to_upper() == "SEA" else "Unclaimed"
	_paint_sub(sub)
	_detail_lines = lines
	_details.text = "\n".join(lines)
	if JSON.stringify(actions) != JSON.stringify(_last):
		var moved := _last.is_empty() or title != String(get_meta("title", ""))
		if moved and _open in ["build", "aether"]:
			side.emit("", [])
		_open = "" if moved else _open
	set_meta("title", title)
	if action_ids(actions) != action_ids(_last):
		buttons_moved_at = Time.get_ticks_msec()
	_last = actions.duplicate(true)
	_fill()
	visible = true


func _fill() -> void:
	for box: Container in [_row_a, _row_b, _open_list, _minors, _checks]:
		for child in box.get_children():
			box.remove_child(child)
			child.queue_free()
	var primary: Dictionary = {}
	var seconds: Array = []
	var flag_rows: Array = []
	var builds: Array = []
	var aether: Array = []
	var minors: Array = []
	var checks: Array = []
	# TileBarRoles' "role" says where each row goes; rows without one fall back on their group.
	for row: Dictionary in _last:
		var role := String(row.get("role", ""))
		if row.has("checkbox") or role == "option":
			checks.append(row)
		elif role == "primary" or (role == "" and row.get("group", "") == "act" and primary.is_empty()):
			primary = row
		elif role == "secondary":
			seconds.append(row)
		elif role == "flag":
			flag_rows.append(row)
		elif role == "build" or (role == "" and row.get("group", "") == "build"):
			builds.append(row)
		elif role == "ability" or (role == "" and row.get("group", "") == "ability"):
			aether.append(row)
		else:
			minors.append(row)
	var others := _row_b if _compact else _row_a
	# client-hud-v2.css:320: primary + Aether + Details wraps, the primary taking the whole first line.
	var wrap := not _compact and not primary.is_empty() and not aether.is_empty() and not _detail_lines.is_empty()
	if wrap:
		others = _row_b
	if not primary.is_empty():
		_row_a.add_child(_act(String(primary["label"]), String(primary.get("detail", "")) if not bool(primary.get("disabled", false)) else String(primary.get("reason", "")), true, bool(primary.get("disabled", false)), func() -> void: action.emit(String(primary["id"]))))
		(_row_a.get_child(-1) as Control).tooltip_text = _tip(primary)
	for row: Dictionary in seconds:
		var off := bool(row.get("disabled", false))
		var id := String(row["id"])
		var line := others if wrap else _row_a
		line.add_child(_act(String(row["label"]), String(row.get("reason", "")) if off else String(row.get("detail", "")), false, off, func() -> void: action.emit(id), "second"))
		(line.get_child(-1) as Control).tooltip_text = _tip(row)
	if not builds.is_empty():
		others.add_child(_toggle("Build", "build", builds))
	if not aether.is_empty():
		others.add_child(_toggle("Aether", "aether", aether))
	if not _detail_lines.is_empty():
		others.add_child(_act("Details ▴" if _open == "details" else "Details ▾", "", false, false, func() -> void:
			_open = "" if _open == "details" else "details"
			_fill(), "details"))
	_row_a.visible = _row_a.get_child_count() > 0
	_row_b.visible = _row_b.get_child_count() > 0
	_acts.visible = _row_a.visible or _row_b.visible
	_details.visible = _open == "details"
	_status_help.visible = _open == "status" and String(_state.get("help", "")) != ""
	# The open Flag menu's rows (.hud-v2-flag-menu); Build and Aether open the sidebar.
	for row: Dictionary in flag_rows:
		_open_list.add_child(_list_row(row))
	_open_list.visible = not flag_rows.is_empty()
	if _open in ["build", "aether"]:
		side.emit(_open, aether if _open == "aether" else builds)
	for row: Dictionary in minors:
		_minors.add_child(_minor(row))
	_minors.visible = not minors.is_empty()
	for row: Dictionary in checks:
		_checks.add_child(OrdersSelectKit.checkbox(row, func() -> void: action.emit(String(row["id"]))))
	_checks.visible = not checks.is_empty()
	queue_redraw()


## Opens "build" or "aether" for the tile shown.
func open_side(key: String) -> void:
	_open = key
	_fill()


func _toggle(word: String, key: String, _rows: Array) -> Control:
	var open := _open == key
	var button := _act(word + " ▸", "", false, false, func() -> void:
		_open = "" if _open == key else key
		if _open == "":
			side.emit("", [])
		_fill(), key)
	if open:
		var style := HudKit.box(Color("2a2216"), HudKit.GOLD, 0)
		for state: String in ["normal", "hover", "pressed"]:
			button.add_theme_stylebox_override(state, style)
	return button


## .hud-v2-act: Cinzel label over a mono cost line; the primary is gold.
func _act(word: String, cost: String, primary: bool, off: bool, run: Callable, kind := "") -> Button:
	var fill := HudKit.GOLD if primary else HudKit.WELL
	var edge := HudKit.GOLD if primary else (Color(0.498, 0.769, 0.839, 0.55) if kind == "aether" else HudKit.GILT)
	var button := HudKit.plain_button(fill, edge, HudKit.GOLD_HI if primary else HudKit.GOLD, 12)
	if primary:
		button.add_theme_stylebox_override("hover", HudKit.box(HudKit.GOLD_HI, HudKit.GOLD_HI, 0))
	button.disabled = off
	button.modulate.a = 0.5 if off else 1.0
	var column := HudKit.column(2)
	column.alignment = BoxContainer.ALIGNMENT_CENTER
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var tint := Color("120f0b") if primary else (Color("7fc4d6") if kind == "aether" else HudKit.TEXT)
	var label := HudKit.label(word, HudKit.title_font, 13, tint)
	HudKit.track(label, 0.78)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	column.add_child(label)
	if cost != "":
		var line := HudKit.mono(cost, Color("120f0b", 0.72) if primary else HudKit.TAN, 10)
		line.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		line.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		column.add_child(line)
	button.add_child(column)
	var wide := primary or _compact or kind == "second"
	button.custom_minimum_size = Vector2(0.0 if wide else (104.0 if kind == "details" else 112.0), 50.0 if _compact else 52.0)
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL if wide else Control.SIZE_FILL
	button.pressed.connect(run)
	return button


## Build ▸ / Aether ▸ open their rows under the main row: name, cost or reason.
func _list_row(row: Dictionary) -> Control:
	var off := bool(row.get("disabled", false))
	var button := HudKit.plain_button(HudKit.WELL, HudKit.LINE, HudKit.GOLD, 10)
	button.disabled = off
	button.custom_minimum_size.y = 40.0 if _compact else 34.0
	var line := HudKit.row(10)
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	line.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	line.offset_left = 10
	line.offset_right = -10
	var name := HudKit.label(String(row["label"]), HudKit.body_font, 13, HudKit.TEXT if not off else HudKit.MUTED)
	name.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	name.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	line.add_child(name)
	var note := HudKit.mono(String(row.get("reason", "")) if off else String(row.get("detail", "")), HudKit.AMBER if off else HudKit.TAN, 10)
	note.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	line.add_child(note)
	for node: Control in [name, note]:
		node.mouse_filter = Control.MOUSE_FILTER_IGNORE
		node.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	button.add_child(line)
	button.tooltip_text = _tip(row)
	var id := String(row["id"])
	button.pressed.connect(func() -> void: action.emit(id))
	return button


## .hud-v2-minor: underlined Spectral text; a blocked one shows why under it.
func _minor(row: Dictionary) -> Control:
	var off := bool(row.get("disabled", false))
	var column := HudKit.column(0)
	column.mouse_filter = Control.MOUSE_FILTER_STOP
	column.mouse_default_cursor_shape = Control.CURSOR_ARROW if off else Control.CURSOR_POINTING_HAND
	column.modulate.a = (0.8 if String(row.get("reason", "")) != "" else 0.5) if off else 1.0
	var word := String(row["label"])
	var label := HudKit.label(word, HudKit.body_regular_font, 14 if _compact else 13, HudKit.TAN)
	label.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_child(label)
	var rule := ColorRect.new()
	rule.color = HudKit.LINE
	rule.custom_minimum_size = Vector2(0, 1)
	rule.mouse_filter = Control.MOUSE_FILTER_IGNORE
	column.add_child(rule)
	if off and String(row.get("reason", "")) != "":
		var why := HudKit.label(String(row["reason"]), HudKit.body_regular_font, 11, HudKit.AMBER)
		why.mouse_filter = Control.MOUSE_FILTER_IGNORE
		column.add_child(why)
	column.custom_minimum_size.y = 40.0 if _compact else 0.0
	column.alignment = BoxContainer.ALIGNMENT_CENTER
	# minorActionButtonHtml's title: [cost, detail] joined.
	column.tooltip_text = " · ".join(PackedStringArray([String(row.get("detail", "")), String(row.get("description", ""))].filter(func(part: String) -> bool: return part != "")))
	var id := String(row["id"])
	column.mouse_entered.connect(func() -> void:
		if not off:
			label.add_theme_color_override("font_color", HudKit.GOLD_HI)
			rule.color = HudKit.GOLD)
	column.mouse_exited.connect(func() -> void:
		label.add_theme_color_override("font_color", HudKit.TAN)
		rule.color = HudKit.LINE)
	column.gui_input.connect(func(event: InputEvent) -> void:
		if not off and ((event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed)):
			column.accept_event()
			action.emit(id))
	return column


## The sidebar was closed from its own ✕: the toggle goes dark again.
func side_closed() -> void:
	if _open in ["build", "aether"]:
		_open = ""
		if visible:
			_fill()
