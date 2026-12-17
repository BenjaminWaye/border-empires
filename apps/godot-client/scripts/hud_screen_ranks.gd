class_name HudScreenRanks
extends HudScreenBase
## The leaderboard under four tabs, our own row lit, then the victory race.

const TABS := [["Overall", "overall", "selfOverall"], ["Land", "byTiles", "selfByTiles"], ["Income", "byIncome", "selfByIncome"], ["Techs", "byTechs", "selfByTechs"]]

var _tab := 0


func listens() -> Array:
	return ["standings"]


func note() -> String:
	var own := as_dict(session.leaderboard.get("selfOverall"))
	return "Rank %d" % int(own["rank"]) if own.has("rank") else ""


func build(body: VBoxContainer) -> void:
	var tabs := HudKit.row(6)
	for i in TABS.size():
		var button := small_button(String(TABS[i][0]), i == _tab, func() -> void:
			_tab = i
			host.refresh())
		button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		tabs.add_child(button)
	body.add_child(tabs)
	var rows := as_array(session.leaderboard.get(TABS[_tab][1])).duplicate()
	var own := as_dict(session.leaderboard.get(TABS[_tab][2]))
	var listed := false
	for row: Variant in rows:
		if row is Dictionary and String(row.get("id", "")) == session.self_id:
			listed = true
	if not listed and not own.is_empty():
		rows.append(own)
	if rows.is_empty():
		empty(body, "No standings yet")
	else:
		body.add_child(_header())
		for row: Variant in rows:
			if row is Dictionary:
				body.add_child(_row(row))
	section(body, "Victory race")
	if session.season_victory.is_empty():
		empty(body, "No victory conditions")
	for entry: Variant in session.season_victory:
		if entry is Dictionary:
			body.add_child(_race(entry))


## Column titles and widths for the open tab: [title, width].
func _columns() -> Array:
	var wide := not host.is_phone()
	match _tab:
		0:
			return [["Land", 52.0], ["Coin/day", 76.0], ["Techs", 48.0], ["Score", 60.0]] if wide else [["Land", 44.0], ["Score", 52.0]]
		1:
			return [["Land", 80.0]]
		2:
			return [["Coin/day", 80.0]]
	return [["Techs", 80.0]]


func _cells(row: Dictionary) -> Array:
	match _tab:
		0:
			var score := "%.1f" % float(row.get("score", 0))
			if host.is_phone():
				return [num(float(row.get("tiles", 0))), score]
			return [num(float(row.get("tiles", 0))), num(per_day(row.get("incomePerMinute", 0))), num(float(row.get("techs", 0))), score]
		2:
			return [num(per_day(row.get("value", 0)))]
	return [num(float(row.get("value", 0)))]


func _header() -> Control:
	var wrap := MarginContainer.new()
	wrap.add_theme_constant_override("margin_left", 11)
	wrap.add_theme_constant_override("margin_right", 11)
	wrap.add_theme_constant_override("margin_top", 4)
	var line := HudKit.row(8)
	line.add_child(figure("#", HudKit.MUTED, 10, 26.0))
	var spacer := Control.new()
	spacer.custom_minimum_size.x = 12
	line.add_child(spacer)
	var named := figure("EMPIRE", HudKit.MUTED, 10)
	named.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	line.add_child(named)
	for column: Array in _columns():
		line.add_child(figure(String(column[0]).to_upper(), HudKit.MUTED, 10, column[1]))
	wrap.add_child(line)
	return wrap


func _row(row: Dictionary) -> Control:
	var id := String(row.get("id", ""))
	var mine := id == session.self_id
	var panel := card(Callable(), mine)
	var style: StyleBoxFlat = panel.get_theme_stylebox("panel")
	style.content_margin_top = 5
	style.content_margin_bottom = 5
	var line := HudKit.row(8)
	line.add_child(figure(str(int(row.get("rank", 0))), HudKit.GOLD if mine else HudKit.MUTED, 11, 26.0))
	line.add_child(HudKit.swatch(color_of(id), 12))
	line.add_child(name_label(String(row.get("name", player_name(id))), HudKit.GOLD if mine else HudKit.TEXT, 14))
	var cells := _cells(row)
	var columns := _columns()
	for i in cells.size():
		line.add_child(figure(String(cells[i]), HudKit.TEXT, 11, columns[i][1]))
	panel.add_child(line)
	return panel


func _race(entry: Dictionary) -> Control:
	var panel := card()
	var column := HudKit.column(4)
	var line := HudKit.row(10)
	line.add_child(name_label(String(entry.get("name", "")), HudKit.GOLD, 14))
	var status := String(entry.get("statusLabel", ""))
	if status != "":
		line.add_child(figure(status, GOOD if bool(entry.get("conditionMet", false)) else HudKit.MUTED, 10))
	column.add_child(line)
	var bar := ProgressBar.new()
	bar.min_value = 0.0
	bar.max_value = 1.0
	bar.value = clampf(float(entry.get("progress", 0)), 0.0, 1.0)
	bar.show_percentage = false
	bar.custom_minimum_size = Vector2(0, 4)
	bar.add_theme_stylebox_override("background", HudKit.box(Color(0, 0, 0, 0.5), Color.TRANSPARENT, 0))
	var fill := HudKit.box(HudKit.GOLD, HudKit.GOLD, 0)
	fill.set_border_width_all(0)
	bar.add_theme_stylebox_override("fill", fill)
	column.add_child(bar)
	var facts := PackedStringArray()
	if String(entry.get("leaderName", "")) != "":
		facts.append(String(entry["leaderName"]))
	if String(entry.get("progressLabel", "")) != "":
		facts.append(String(entry["progressLabel"]))
	if not facts.is_empty():
		var lead := figure(" · ".join(facts), HudKit.TEXT, 10)
		lead.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		lead.custom_minimum_size.x = 40
		column.add_child(lead)
	if String(entry.get("thresholdLabel", "")) != "":
		var need := figure(String(entry["thresholdLabel"]), HudKit.MUTED, 10)
		need.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		need.custom_minimum_size.x = 40
		column.add_child(need)
	panel.add_child(column)
	return panel
