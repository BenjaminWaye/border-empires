class_name HudScreenProfileParts
extends RefCounted
## The pieces of the profile screen, sized as the web's .v2p-* rules
## (client-hud-v2-profile.css): panels, label/value rows, the stat strip,
## lists, grids, achievement badges and charge cards.

const KIND_LABEL := {"CHARTER": "Charter of Passage", "SEAT": "Founding of a Seat", "SURVEY": "Survey Claim", "DESERT": "Garrison the Desert",
	"TUNDRA": "Garrison the Tundra", "RELIC": "Reawakening", "CORRECTION": "Writ of Correction", "METROPOLIS": "Founding of the Three Seats"}
const TROPHY_ICON := {"TOWN_CONTROL": "town-support", "ECONOMIC_HEGEMONY": "gold", "RESOURCE_MONOPOLY": "resource", "MARITIME_SUPREMACY": "dock", "DIPLOMATIC_DOMINANCE": "alliance"}


## Cinzel 13 gold capitals (.v2p-h, .v2p-panel h3), with an optional meta tail.
static func heading(text: String, meta := "") -> Control:
	var label := HudKit.label(text.to_upper(), HudKit.title_font, 13, HudKit.GOLD)
	HudKit.track(label, 1.82)
	if meta == "":
		return HudScreenRanksTight.of(label, 18)
	var line := HudKit.row(8)
	line.add_child(HudScreenRanksTight.of(label, 18))
	line.add_child(HudScreenRanksTight.of(HudKit.label(meta, HudKit.mono_bold_font, 12, HudKit.TAN), 18))
	return line


## A framed panel with its heading; returns [panel, column].
static func panel(title: String, meta := "") -> Array:
	var frame := PanelContainer.new()
	var edge := HudKit.box(HudKit.INK, HudKit.EDGE, 0)
	edge.content_margin_left = 17
	edge.content_margin_right = 17
	edge.content_margin_top = 15
	edge.content_margin_bottom = 15
	frame.add_theme_stylebox_override("panel", edge)
	frame.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	var column := HudKit.column(10)
	column.add_child(heading(title, meta))
	frame.add_child(column)
	return [frame, column]


## Muted Spectral 13 (.v2p-none).
static func none(text: String) -> Label:
	var label := HudKit.label(text, HudKit.body_regular_font, 13, HudKit.MUTED)
	label.autowrap_mode = TextServer.AUTOWRAP_WORD
	label.custom_minimum_size.x = 40
	label.add_theme_constant_override("line_spacing", 0)
	return label


## A panel that only says one thing.
static func note_panel(title: String, text: String) -> Control:
	var made := panel(title)
	if text != "":
		made[1].add_child(none(text))
	return made[0]


## Label / value lines with a rule between them (dl.v2p-rows). Each item is
## [label, value] or [label, value, value colour, bold].
static func rows(items: Array) -> Control:
	var column := HudKit.column(6)
	for i in items.size():
		var item: Array = items[i]
		var bold: bool = item.size() > 3 and item[3]
		var wrap := PanelContainer.new()
		var under := HudKit.box(Color.TRANSPARENT, HudKit.LINE, 0)
		under.set_border_width_all(0)
		if i < items.size() - 1:
			under.border_width_bottom = 1
			under.content_margin_bottom = 7
		wrap.add_theme_stylebox_override("panel", under)
		var line := HudKit.row(12)
		var key := HudKit.label(String(item[0]), HudKit.body_bold_font if bold else HudKit.body_regular_font, 13, HudKit.TEXT if bold else HudKit.TAN)
		key.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		key.clip_text = true
		key.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		key.custom_minimum_size.x = 20
		line.add_child(HudScreenRanksTight.of(key, 21))
		var tint: Color = item[2] if item.size() > 2 else HudKit.TEXT
		line.add_child(HudScreenRanksTight.of(HudKit.label(String(item[1]), HudKit.mono_bold_font if bold else HudKit.mono_font, 14, tint), 21))
		wrap.add_child(line)
		column.add_child(wrap)
	return column


## The numbers strip (.v2p-stats): equal cells with dividers. Each cell is
## {label, value, color?, parts?: [lines], tip?}.
static func stats(cells: Array, columns: int, width: float) -> Control:
	var frame := PanelContainer.new()
	frame.add_theme_stylebox_override("panel", HudKit.box(HudKit.INK, HudKit.EDGE, 1))
	var grid := GridContainer.new()
	grid.columns = columns
	grid.add_theme_constant_override("h_separation", 0)
	grid.add_theme_constant_override("v_separation", 0)
	var each := floorf((width - 2.0) / columns)
	for i in cells.size():
		var cell: Dictionary = cells[i]
		var box := PanelContainer.new()
		var side := HudKit.box(Color.TRANSPARENT, HudKit.LINE, 0)
		side.set_border_width_all(0)
		side.border_width_left = 1 if i > 0 else 0
		side.content_margin_left = 17 if i > 0 else 16
		side.content_margin_right = 16
		side.content_margin_top = 14
		side.content_margin_bottom = 14
		box.add_theme_stylebox_override("panel", side)
		box.custom_minimum_size.x = each
		box.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		box.tooltip_text = String(cell.get("tip", ""))
		var column := HudKit.column(6)
		var parts: Array = cell.get("parts", [])
		var key := HudScreenRanksTight.mono_label(String(cell["label"]).to_upper(), HudKit.MUTED, 10)
		HudKit.track(key, 1.2)
		var name_box: Control = key
		var room := each - 33.0
		if HudScreenRanksTight.mono().get_string_size(key.text, HORIZONTAL_ALIGNMENT_LEFT, -1, 10).x + key.text.length() * 1.2 <= room:
			name_box = HudScreenRanksTight.of(key, 15)
		else:
			key.autowrap_mode = TextServer.AUTOWRAP_WORD
			key.custom_minimum_size.x = 30
			# The web tracks these 1.2px a letter and Godot a whole 1px: take
			# the difference off the line so it breaks where the web's does.
			var narrow := MarginContainer.new()
			narrow.add_theme_constant_override("margin_right", int(ceil(key.text.length() * 0.2)))
			narrow.add_child(key)
			name_box = narrow
		var value := HudKit.label(String(cell["value"]), HudKit.mono_bold_font, 26, cell.get("color", HudKit.TEXT))
		key.add_theme_constant_override("line_spacing", -1)
		var tall := HudScreenRanksTight.of(value, 38)
		if parts.is_empty():
			# Two grid rows that share the cell's spare height (align-content: stretch).
			var over := HudKit.column(0)
			over.add_child(name_box)
			var under := HudKit.column(0)
			under.add_child(tall)
			for half: VBoxContainer in [over, under]:
				half.size_flags_vertical = Control.SIZE_EXPAND_FILL
				column.add_child(half)
		else:
			column.add_child(name_box)
			column.add_child(tall)
		for text: String in parts:
			var small := HudKit.label(text, HudKit.body_regular_font, 10, HudKit.MUTED)
			var lower := MarginContainer.new()
			lower.add_theme_constant_override("margin_top", 2)
			if HudKit.body_regular_font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, 10).x <= room:
				lower.add_child(HudScreenRanksTight.of(small, 13))
			else:
				small.autowrap_mode = TextServer.AUTOWRAP_WORD
				small.custom_minimum_size.x = 30
				small.add_theme_constant_override("line_spacing", -3)
				lower.add_child(small)
			column.add_child(lower)
		box.add_child(column)
		grid.add_child(box)
	frame.add_child(grid)
	return frame


## .v2p-grid: auto-fit columns at least 280 wide, 10 apart, tops aligned.
static func grid(items: Array, width: float) -> Control:
	var columns := clampi(int(floor((width + 10.0) / 290.0)), 1, maxi(1, items.size()))
	var each := floorf((width - 10.0 * (columns - 1)) / columns)
	var column := HudKit.column(10)
	var line: HBoxContainer = null
	for i in items.size():
		if i % columns == 0:
			line = HudKit.row(10)
			column.add_child(line)
		var item: Control = items[i]
		item.custom_minimum_size.x = each
		item.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		line.add_child(item)
	return column


## One .v2p-list line: [tag, tag colour]?, icon?, text, right-hand text.
static func list_row(text: String, right := "", tag := "", tag_color := HudKit.MUTED, icon := "", right_gold := false, text_color := HudKit.TEXT) -> Control:
	var line := HudKit.row(8)
	if tag != "":
		var chip := PanelContainer.new()
		var edge := HudKit.box(Color.TRANSPARENT, tag_color, 0)
		edge.content_margin_left = 7
		edge.content_margin_right = 7
		edge.content_margin_top = 2
		edge.content_margin_bottom = 2
		chip.add_theme_stylebox_override("panel", edge)
		chip.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		chip.add_child(HudKit.mono(tag.to_upper(), tag_color, 10))
		line.add_child(chip)
	if icon != "":
		line.add_child(HudKit.icon("simple/%s.svg" % icon, 16))
	var label := HudKit.label(text, HudKit.body_regular_font, 14, text_color)
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.clip_text = true
	label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	label.custom_minimum_size.x = 20
	line.add_child(label)
	if right != "":
		line.add_child(HudKit.label(right, HudKit.mono_font, 13 if right_gold else 11, HudKit.GOLD_HI if right_gold else HudKit.MUTED))
	return line


static func list(lines: Array) -> Control:
	var column := HudKit.column(6)
	for line: Control in lines:
		column.add_child(line)
	return column


## A hero badge (.v2p-badge): Spectral 12 in a thin frame.
static func badge(text: String, border: Color, color: Color) -> Control:
	var chip := PanelContainer.new()
	var edge := HudKit.box(HudKit.WELL, border, 0)
	edge.content_margin_left = 9
	edge.content_margin_right = 9
	edge.content_margin_top = 4
	edge.content_margin_bottom = 4
	chip.add_theme_stylebox_override("panel", edge)
	chip.add_child(HudKit.label(text, HudKit.body_regular_font, 12, color))
	return chip


## Achievement badges (client-achievements-html.ts, .ach-*): one per
## achievement, lit once earned, with progress until then.
static func achievements(catalog: Array, view: Dictionary, width: float) -> Control:
	var earned: Dictionary = view.get("earned") if view.get("earned") is Dictionary else {}
	var progress: Dictionary = view.get("progress") if view.get("progress") is Dictionary else {}
	var count := 0
	for entry: Dictionary in catalog:
		count += 1 if earned.has(String(entry["id"])) else 0
	var made := panel("Achievements", "%d / %d" % [count, catalog.size()])
	var inner := width - 34.0
	var grid_box := GridContainer.new()
	grid_box.columns = maxi(1, int(floor((inner + 8.0) / 158.0)))
	grid_box.add_theme_constant_override("h_separation", 8)
	grid_box.add_theme_constant_override("v_separation", 8)
	var each := floorf((inner - 8.0 * (grid_box.columns - 1)) / grid_box.columns)
	for entry: Dictionary in catalog:
		var id := String(entry["id"])
		var done := earned.has(id)
		var value := float(progress.get(id, 0))
		var target := maxf(1.0, float(entry.get("target", 1)))
		var box := PanelContainer.new()
		var edge := HudKit.box(Color(0.84, 0.667, 0.314, 0.08) if done else Color.TRANSPARENT, HudKit.GOLD if done else HudKit.EDGE, 11)
		box.add_theme_stylebox_override("panel", edge)
		box.custom_minimum_size.x = each
		box.modulate.a = 1.0 if done else 0.72
		box.tooltip_text = String(entry.get("goal", ""))
		var column := HudKit.column(3)
		column.add_child(HudKit.label("★" if done else "☆", HudKit.body_regular_font, 22, HudKit.GOLD))
		var named := HudKit.label(String(entry.get("name", "")), HudKit.body_bold_font, 14, HudKit.TEXT)
		named.autowrap_mode = TextServer.AUTOWRAP_WORD
		named.custom_minimum_size.x = 30
		column.add_child(named)
		var goal := HudKit.label(String(entry.get("goal", "")), HudKit.body_regular_font, 12, Color(HudKit.TEXT, 0.85))
		goal.autowrap_mode = TextServer.AUTOWRAP_WORD
		goal.custom_minimum_size.x = 30
		goal.add_theme_constant_override("line_spacing", 0)
		column.add_child(goal)
		if not done:
			var bar := ColorRect.new()
			bar.color = Color(1, 1, 1, 0.12)
			bar.custom_minimum_size.y = 4
			var fill := ColorRect.new()
			fill.color = HudKit.GOLD
			fill.size = Vector2(roundf((each - 22.0) * clampf(value / target, 0.0, 1.0)), 4)
			bar.add_child(fill)
			column.add_child(bar)
		var status := "Earned"
		if not done:
			if value == 0.0 and entry.get("gate") != null:
				status = String(entry["gate"])
			elif entry.get("progressSuffix") != null:
				status = HudScreenBase.num(value) + String(entry["progressSuffix"])
			else:
				status = "%s / %s" % [HudScreenBase.num(value), HudScreenBase.num(target)]
		column.add_child(HudKit.label(status, HudKit.body_regular_font, 12, Color(HudKit.TEXT, 0.85)))
		box.add_child(column)
		grid_box.add_child(box)
	made[1].add_child(grid_box)
	return made[0]


## What the House achieved, in one line (houseChargeCardRule).
static func card_rule(card: Dictionary) -> String:
	var places: Array = card.get("places") if card.get("places") is Array else []
	var first := String(places[0]) if places.size() > 0 else "the target"
	var second := String(places[1]) if places.size() > 1 else "the second town"
	match String(card.get("kind", "")):
		"CHARTER":
			return "Connected %s and %s with an unbroken road and held it to the end of the contest." % [first, second]
		"SEAT":
			return "Raised %s to a City and held it to the end of the contest." % first
		"SURVEY":
			return "Kept the House's name in the Court's charts for %s to the end of the contest." % first
		"DESERT", "TUNDRA":
			return "Garrisoned %s and held it to the end of the contest." % first
		"CORRECTION":
			return "Pressed a grievance against %s, took an AFC it founded and held it to the end of the contest." % (first if first.to_lower().begins_with("house ") else "House " + first)
		"METROPOLIS":
			return "Raised three towns on %s to Monumental Cities and held them to the end of the contest." % first
	return ""


## A player's charge cards (.hc-collection), as plain framed cards.
static func cards(list_of: Array, width: float) -> Control:
	var grid_box := GridContainer.new()
	grid_box.columns = maxi(1, int(floor((width + 16.0) / 196.0)))
	grid_box.add_theme_constant_override("h_separation", 16)
	grid_box.add_theme_constant_override("v_separation", 16)
	var each := minf(260.0, floorf((width - 16.0 * (grid_box.columns - 1)) / grid_box.columns))
	for entry: Variant in list_of:
		if not (entry is Dictionary) or not KIND_LABEL.has(String(entry.get("kind", ""))):
			continue
		var card: Dictionary = entry
		var box := PanelContainer.new()
		box.add_theme_stylebox_override("panel", HudKit.box(HudKit.INK_SOLID, HudKit.GOLD if card.get("foil") == true else HudKit.GILT, 9, 12))
		box.custom_minimum_size.x = each
		box.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
		var column := HudKit.column(6)
		if card.get("foil") == true:
			column.add_child(HudKit.mono("FOIL · SEASON WINNER", HudKit.GOLD_HI, 9))
		var top := HudKit.row(6)
		var named := HudKit.label(String(card.get("title", "")), HudKit.body_bold_font, 14, HudKit.TEXT)
		named.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		named.autowrap_mode = TextServer.AUTOWRAP_WORD
		named.custom_minimum_size.x = 30
		top.add_child(named)
		top.add_child(HudKit.label("◆".repeat(clampi(int(card.get("renown", 1)), 1, 4)), HudKit.body_regular_font, 11, HudKit.GOLD))
		column.add_child(top)
		var kind := HudKit.row(6)
		var kind_label := HudKit.label(String(KIND_LABEL[card["kind"]]), HudKit.body_regular_font, 12, HudKit.TAN)
		kind_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		kind.add_child(kind_label)
		kind.add_child(HudKit.mono("✦ %d" % int(card.get("seasonSequence", 0)), HudKit.MUTED, 11))
		column.add_child(kind)
		var rule := card_rule(card)
		if rule != "":
			column.add_child(none(rule))
		column.add_child(HudKit.mono("%d/%d · %s" % [int(card.get("collectorNumber", 0)), int(card.get("collectorTotal", 0)), String(card.get("playerName", card.get("playerId", "")))], HudKit.MUTED, 10))
		var size_text := "I" if String(card["kind"]) == "RELIC" else str(int(card.get("size", 0)))
		var held := HudKit.mono("%s / %d" % [size_text, int(card.get("hoursHeld", 0))], HudKit.TEXT, 11)
		held.tooltip_text = "Size / hours held"
		held.mouse_filter = Control.MOUSE_FILTER_PASS
		held.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		column.add_child(held)
		box.add_child(column)
		grid_box.add_child(box)
	return grid_box
