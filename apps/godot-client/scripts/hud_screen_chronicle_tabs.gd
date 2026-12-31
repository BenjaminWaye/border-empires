class_name HudScreenChronicleTabs
extends RefCounted
## The Chronicle's Ahead, World and Updates tabs
## (client-hud-v2-chronicle-ahead.ts, -tabs.ts, -updates.ts).

const RECENT_WHEN_ALL_READ := 10
const URGENT := ["manpower_full", "town_ungarrisoned", "town_unfed"]
const OPEN_LABEL := {"Towns": "Towns", "manpower": "Manpower", "Manifest": "Manifest", "AFC": "AFC", "Charges": "Charges"}
const HOVER := Color("1b170f")


# ---- Ahead ----

static func ahead(s: HudScreenChronicle, list: VBoxContainer, phone: bool) -> void:
	var rows := HudScreenTownsData.rows(s.session)
	var agenda := HudScreenChronicleAhead.agenda(s.session, rows)
	var forecast := HudScreenChronicleAhead.forecast(s.session, rows, s.game)
	list.add_child(s.day("WORTH DOING NOW"))
	if agenda.is_empty():
		list.add_child(s.pad(s.text("Nothing needs a decision right now.", HudKit.body_regular_font, 13, HudKit.TAN), [14, 8, 14, 10]))
	for item: Dictionary in agenda:
		list.add_child(_agenda_row(s, item, phone))
	_charges(s, list, phone)
	HudScreenChronicleFound.fill(s, list, phone)
	if float(forecast["return_in"]) >= 0.0:
		list.add_child(_return_card(s, forecast))
	var items: Array = forecast["items"]
	if items.is_empty():
		list.add_child(s.none("Nothing is underway. Queue a build or an expansion before you go, and it will be here."))
		return
	list.add_child(s.day("WHILE YOU ARE AWAY"))
	for item: Dictionary in items:
		show_row(s, list, String(item["text"]), int(item.get("focus", -1)), phone, String(item.get("open", "")))


## .v2c-ahead-row: a line with Show for its tile (`index` >= 0), or a button for the screen `open`.
static func show_row(s: HudScreenChronicle, list: VBoxContainer, said: String, index: int, phone: bool, open := "") -> void:
	var line := HudKit.row(8)
	var words := s.text(said, HudKit.body_regular_font, 14, HudKit.TEXT, true, 1.35)
	words.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	line.add_child(words)
	if index >= 0:
		var press := s.stop("ahead", "%d|%s" % [index, said], said, s.show_place.bind(index % s.session.world.width, index / s.session.world.width, "", said))
		line.add_child(s.show_button("Show", phone, press))
	elif open != "":
		line.add_child(s.show_button(open, phone, s.host.open.bind(open)))
	var row := s.pad(line, [10 if phone else 14, 6 if phone else 7, 10 if phone else 14, 6 if phone else 7])
	row.custom_minimum_size.y = 44 if phone else 40
	list.add_child(row)
	list.add_child(s.rule())


## "Your charges", between the decisions and the forecast.
static func _charges(s: HudScreenChronicle, list: VBoxContainer, phone: bool) -> void:
	var state := ChargeState.of(s.session)
	var rows := HudScreenChronicleCharges.rows(state)
	if rows.is_empty():
		return
	list.add_child(s.day("YOUR CHARGES"))
	for item: Dictionary in rows:
		list.add_child(_agenda_row(s, item, phone))
	var choice := HudScreenChronicleCharges.choice(state)
	if choice != "" and String(rows[0]["sub"]) != choice:
		list.add_child(s.pad(s.text(choice, HudKit.body_regular_font, 13, HudKit.TAN), [14, 8, 14, 10]))


static func _go(s: HudScreenChronicle, item: Dictionary) -> void:
	if item.has("focus"):
		var index := int(item["focus"])
		s.shown_kind = ""
		s.show_place(index % s.session.world.width, index / s.session.world.width, "", String(item.get("title", "On the map")))
	elif String(item.get("open", "")) == "manpower":
		s.host.close()
	elif item.has("open"):
		s.host.open(String(item["open"]))


static func _agenda_row(s: HudScreenChronicle, item: Dictionary, phone: bool) -> Control:
	var line := HudKit.row(10)
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var words := HudKit.column(2)
	words.mouse_filter = Control.MOUSE_FILTER_IGNORE
	words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	words.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	words.add_child(s.text(String(item["title"]), HudScreenChronicle.semibold, 14, HudKit.TEXT))
	if String(item["sub"]) != "":
		words.add_child(s.text(String(item["sub"]), HudKit.body_regular_font, 12, HudKit.TAN))
	line.add_child(words)
	var go := "Show" if item.has("focus") else String(OPEN_LABEL.get(String(item.get("open", "")), "Open"))
	var arrow := s.text("%s ›" % go, HudKit.mono_font, 11, HudKit.GOLD_HI, false)
	arrow.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	line.add_child(arrow)
	var side := 10 if phone else 14
	var urgent: bool = item["kind"] in URGENT
	var panel := PanelContainer.new()
	var fills := {}
	for lit: bool in [false, true]:
		var style := HudKit.box(HudScreenChronicle.ROW_LIT if lit else HudKit.CHIP, HudKit.LINE, 0)
		style.set_border_width_all(0)
		style.border_width_bottom = 1
		style.content_margin_left = side
		style.content_margin_right = side
		style.content_margin_top = 8
		style.content_margin_bottom = 9
		fills[lit] = style
	panel.add_theme_stylebox_override("panel", fills[false])
	panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	panel.custom_minimum_size.y = 49
	panel.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	panel.add_child(line)
	panel.mouse_entered.connect(func() -> void: panel.add_theme_stylebox_override("panel", fills[true]))
	panel.mouse_exited.connect(func() -> void: panel.add_theme_stylebox_override("panel", fills[false]))
	panel.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and not event.pressed:
			_go(s, item))
	var bar := ColorRect.new()
	bar.color = HudKit.RED_HI if urgent else (HudKit.GREEN_HI if item.get("held") == true else HudKit.GOLD)
	bar.custom_minimum_size.x = 3
	bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var both := HudKit.row(0)
	both.add_child(bar)
	both.add_child(panel)
	return both


## .v2c-return: "Good moment to come back".
static func _return_card(s: HudScreenChronicle, forecast: Dictionary) -> Control:
	var column := HudKit.column(4)
	var head := s.text("Good moment to come back", HudKit.title_font, 13, HudKit.TEXT, false, 1.3, 0.78)
	column.add_child(head)
	var line := RichTextLabel.new()
	line.bbcode_enabled = true
	line.fit_content = true
	line.scroll_active = false
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	line.add_theme_font_override("normal_font", HudKit.body_regular_font)
	line.add_theme_font_override("mono_font", HudKit.mono_bold_font)
	line.add_theme_font_size_override("normal_font_size", 14)
	line.add_theme_font_size_override("mono_font_size", 14)
	line.add_theme_color_override("default_color", HudKit.TEXT)
	line.text = "In about [code][color=#%s]%s[/color][/code], when %s." % [HudKit.GOLD_HI.to_html(false), HudScreenChronicleAhead.format_ahead(float(forecast["return_in"])), forecast["reason"]]
	column.add_child(line)
	var card := s.pad(column, [12, 10, 12, 10], HudKit.CHIP, HudKit.EDGE, HudKit.GOLD)
	return s.pad(card, [14, 10, 14, 4])


# ---- World ----

static func world(s: HudScreenChronicle, column: VBoxContainer, list: VBoxContainer) -> void:
	if not (s.pulse is Dictionary):
		list.add_child(s.none(s.pulse_error if s.pulse_error != "" else ("Loading…" if s.pulse_loading else "No world news yet")))
		return
	var pulse: Dictionary = s.pulse
	var standings: Array = HudScreenBase.as_array(s.session.leaderboard.get("overall"))
	var my_rank := -1
	var powers: Array = []
	for entry: Variant in standings:
		if not (entry is Dictionary):
			continue
		if String(entry.get("id", "")) == s.session.self_id and entry.get("rank") != null:
			my_rank = int(entry["rank"])
		if powers.size() < 5:
			powers.append({"rank": int(entry.get("rank", powers.size() + 1)), "name": String(entry.get("name", "")), "score": float(entry.get("score", 0))})
	if standings.is_empty():
		for power: Variant in HudScreenBase.as_array(pulse.get("leadingPowers")):
			if power is Dictionary:
				powers.append(power)
	if my_rank < 0 and pulse.get("rank") != null:
		my_rank = int(pulse["rank"])
	var rank := HudKit.row(0)
	var label := s.text(String(pulse.get("seasonLabel", "This Sector Contest")), HudKit.mono_font, 11, HudKit.MUTED, false)
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	rank.add_child(label)
	rank.add_child(s.text("You #%d" % my_rank if my_rank > 0 else "Unranked", HudKit.title_font, 18, HudKit.GOLD_HI, false))
	if pulse.get("rank") != null and my_rank > 0:
		var change := int(pulse["rank"]) + int(pulse.get("rankChange", 0)) - my_rank
		if change != 0:
			var moved := s.text("%s%d" % ["▲" if change > 0 else "▼", absi(change)], HudKit.mono_font, 12, Color("b9dca0") if change > 0 else Color("f0b48a"), false)
			moved.size_flags_vertical = Control.SIZE_SHRINK_END
			rank.add_child(s.pad(moved, [6, 0, 0, 2]))
	column.add_child(s.pad(rank, [14, 12, 14, 4]))
	if not powers.is_empty():
		var flow := HFlowContainer.new()
		flow.add_theme_constant_override("h_separation", 6)
		flow.add_theme_constant_override("v_separation", 6)
		for power: Dictionary in powers:
			var chip := HudKit.row(3)
			chip.add_child(s.text("#%d" % int(power.get("rank", 0)), HudKit.body_bold_font, 12, HudKit.TEXT, false, 1.42))
			chip.add_child(s.text(String(power.get("name", "")), HudKit.body_regular_font, 12, HudKit.TEXT, false, 1.42))
			chip.add_child(s.text(str(roundi(float(power.get("score", 0)))), HudKit.mono_font, 12, HudKit.MUTED, false, 1.42))
			flow.add_child(s.pad(chip, [8, 3, 8, 3], HudKit.WELL, HudKit.LINE))
		column.add_child(s.pad(flow, [14, 6, 14, 10]))
	var stories: Array = HudScreenBase.as_array(pulse.get("stories"))
	if stories.is_empty():
		list.add_child(s.none("The realm is quiet in the last day"))
	for story: Variant in stories:
		if not (story is Dictionary):
			continue
		var block := HudKit.column(4)
		var head := s.text(String(story.get("headline", "")), HudKit.title_font, 14, HudKit.TEXT, true, 1.3, 0.14)
		block.add_child(head)
		block.add_child(s.text(String(story.get("text", "")), HudKit.body_regular_font, 13, HudKit.TAN, true, 1.45))
		list.add_child(s.pad(block, [14, 10, 14, 10]))
		list.add_child(s.rule())


# ---- Updates ----

static func _key(entry: Dictionary) -> String:
	return "%d|%s" % [int(entry.get("createdAt", 0)), entry.get("title", "")]


## Marks every release note read, as opening the web tab does; the list keeps
## the baseline it opened with so the unread ones stay marked until it closes.
static func _mark_seen() -> void:
	var newest := 0.0
	for entry: Variant in HudScreenChangelog.entries():
		if entry is Dictionary:
			newest = maxf(newest, float(entry.get("createdAt", 0)))
	if newest <= HudScreenChronicle.updates_seen_at():
		return
	var file := FileAccess.open(HudScreenChangelog.SEEN_PATH, FileAccess.WRITE)
	if file != null:
		file.store_string("%d" % int(newest))


static func updates(s: HudScreenChronicle, list: VBoxContainer, phone: bool, now: float) -> void:
	var unseen := HudScreenChronicle.unseen_updates(s.updates_baseline)
	_mark_seen()
	var entries: Array = unseen if not unseen.is_empty() else HudScreenChronicle.sorted_updates().slice(0, RECENT_WHEN_ALL_READ)
	if entries.is_empty():
		list.add_child(s.none("No release notes yet"))
		return
	var newest := _key(unseen[0]) if not unseen.is_empty() else ""
	var open_id := newest if s.open_update == "?" else s.open_update
	var heading := ""
	for entry: Dictionary in entries:
		var next := HudScreenChronicleText.day_heading(float(entry.get("createdAt", 0)), now)
		if next != heading:
			heading = next
			list.add_child(s.day(heading))
		var key := _key(entry)
		var open := key == open_id and key != ""
		list.add_child(_update_row(s, entry, unseen.has(entry), open, phone, func() -> void:
			s.open_update = "" if open else key
			s.host.refresh()))
		if open:
			list.add_child(_changes(s, entry))


static func _update_row(s: HudScreenChronicle, entry: Dictionary, unread: bool, open: bool, phone: bool, on_press: Callable) -> Control:
	var line := HudKit.row(10)
	line.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var dot := ColorRect.new()
	dot.color = HudKit.GOLD_HI if unread else Color.TRANSPARENT
	dot.custom_minimum_size = Vector2(6, 6)
	dot.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	dot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var slot := MarginContainer.new()
	slot.add_theme_constant_override("margin_right", 2)
	slot.mouse_filter = Control.MOUSE_FILTER_IGNORE
	slot.add_child(dot)
	line.add_child(slot)
	var rest := HudKit.TEXT if open else HudKit.TAN
	var title := s.text(String(entry.get("title", "")), HudKit.title_font, 13, HudKit.GOLD_HI if unread else rest, true, 1.3, 0.39)
	title.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	line.add_child(title)
	var caret := s.text("▾" if open else "▸", HudKit.body_regular_font, 7, HudKit.MUTED, false)
	caret.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	caret.custom_minimum_size.x = 12
	caret.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	line.add_child(caret)
	var panel := PanelContainer.new()
	var fills := {}
	for lit: bool in [false, true]:
		var style := HudKit.box(HudScreenChronicle.ROW_LIT if open else (HOVER if lit else Color.TRANSPARENT), Color.TRANSPARENT, 0)
		style.set_border_width_all(0)
		style.content_margin_left = 14
		style.content_margin_right = 14
		style.content_margin_top = 8
		style.content_margin_bottom = 8
		fills[lit] = style
	panel.add_theme_stylebox_override("panel", fills[false])
	panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	panel.custom_minimum_size.y = 44 if phone else 0
	panel.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	panel.add_child(line)
	panel.mouse_entered.connect(func() -> void:
		panel.add_theme_stylebox_override("panel", fills[true])
		if not unread:
			title.add_theme_color_override("font_color", HudKit.TEXT))
	panel.mouse_exited.connect(func() -> void:
		panel.add_theme_stylebox_override("panel", fills[false])
		if not unread:
			title.add_theme_color_override("font_color", rest))
	panel.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.button_index == MOUSE_BUTTON_LEFT and not event.pressed:
			on_press.call())
	return _barred(panel, HudKit.GOLD if open else Color.TRANSPARENT)


static func _barred(panel: Control, color: Color) -> Control:
	var bar := ColorRect.new()
	bar.color = color
	bar.custom_minimum_size.x = 3
	bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var both := HudKit.row(0)
	both.add_child(bar)
	both.add_child(panel)
	return both


## .v2u-changes: the opened note's bullet list.
static func _changes(s: HudScreenChronicle, entry: Dictionary) -> Control:
	var column := HudKit.column(6)
	for change: Variant in HudScreenBase.as_array(entry.get("changes")):
		var line := HudKit.row(8)
		var bullet := ColorRect.new()
		bullet.color = HudKit.GOLD
		bullet.custom_minimum_size = Vector2(4, 4)
		bullet.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		var slot := MarginContainer.new()
		slot.add_theme_constant_override("margin_top", 7)
		slot.add_child(bullet)
		line.add_child(slot)
		line.add_child(s.text(String(change), HudKit.body_regular_font, 13, HudKit.TAN, true, 1.4))
		column.add_child(line)
	var style := HudKit.box(HudScreenChronicle.ROW_LIT, Color.TRANSPARENT, 0)
	style.set_border_width_all(0)
	style.content_margin_left = 23
	style.content_margin_right = 14
	style.content_margin_top = 2
	style.content_margin_bottom = 12
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", style)
	panel.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	panel.add_child(column)
	return _barred(panel, HudKit.GOLD)
