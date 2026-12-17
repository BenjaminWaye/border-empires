class_name FlowSeasonEndTabs
extends RefCounted
## The season-end plate's tab contents: Paths to Victory, Contest Miscellany
## and Score Over Time (client-season-end-overlay.ts victoryGauges,
## client-season-end-misc-panel.ts, client-season-end-score-graph.ts).

const FALLBACK_LINES := ["e0b04a", "6fb3d1", "c76b6b", "8fbf6f", "b98fd1", "d19a6f"]


## "Need 55979 tiles" -> "Need 55,979 tiles" (readableVictoryLabel): bare
## runs of four or more digits get commas; decimals and grouped numbers stay.
static func readable(label: Variant) -> String:
	var text := String(label) if label is String else ""
	var pattern := RegEx.create_from_string("(^|[^\\d.,])(\\d{4,})(?!\\d|,\\d)")
	var out := ""
	var at := 0
	for found in pattern.search_all(text):
		var digits := found.get_string(2)
		var grouped := ""
		while digits.length() > 3:
			grouped = "," + digits.substr(digits.length() - 3) + grouped
			digits = digits.substr(0, digits.length() - 3)
		out += text.substr(at, found.get_start(2) - at) + digits + grouped
		at = found.get_end(2)
	return out + text.substr(at)


static func panel_title(text: String) -> Control:
	var line := FlowKit.row(10)
	for i in 3:
		if i == 1:
			line.add_child(FlowKit.text(text, FlowKit.spectral, 13, FlowKit.SE_BRASS, 0.26, true))
		else:
			var rule := ColorRect.new()
			rule.color = Color(201 / 255.0, 162 / 255.0, 75 / 255.0, 0.3)
			rule.custom_minimum_size.y = 1
			rule.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			rule.size_flags_vertical = Control.SIZE_SHRINK_CENTER
			line.add_child(rule)
	return line


static func _soft(alpha: float) -> Color:
	return Color(FlowKit.SE_PARCH, alpha)


static func victory(flow: FlowGame, objectives: Array, winner: Dictionary, phone: bool, recap := false) -> Control:
	var panel := FlowKit.column(12)
	panel.add_child(panel_title("Paths to Victory"))
	var grid := GridContainer.new()
	grid.columns = 1 if phone else 3
	grid.add_theme_constant_override("h_separation", 12)
	grid.add_theme_constant_override("v_separation", 12)
	var me := flow.session.self_id
	for entry: Variant in objectives:
		if not (entry is Dictionary):
			continue
		var met := bool(entry.get("conditionMet", false))
		var card := FlowKit.panel(FlowKit.box(Color(38 / 255.0, 26 / 255.0, 11 / 255.0, 0.58), Color(95 / 255.0, 174 / 255.0, 125 / 255.0, 0.6) if met else Color(201 / 255.0, 162 / 255.0, 75 / 255.0, 0.2), 12, 1, 14, 12))
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var column := FlowKit.column(4)
		card.add_child(column)
		var head := FlowKit.row(8)
		var name := FlowKit.wrap(FlowKit.text(String(entry.get("name", "")), FlowKit.spectral_700, 14, FlowKit.SE_BRASS_HI))
		head.add_child(name)
		var leader_id := String(entry.get("leaderPlayerId", ""))
		var status := String(entry.get("statusLabel", ""))
		if String(entry.get("id", "")) == String(winner.get("objectiveId", "")):
			status = "Winner crowned: %s" % flow.name_of(String(winner.get("playerId", "")), String(winner.get("playerName", "")))
		var status_label := FlowKit.wrap(FlowKit.text(status, FlowKit.spectral, 10, FlowKit.SE_PATINA if met else FlowKit.SE_BRASS, 0.1, true))
		status_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		head.add_child(status_label)
		column.add_child(head)
		column.add_child(FlowKit.wrap(FlowKit.text(String(entry.get("description", "")), FlowKit.spectral, 11, _soft(0.6))))
		var leader := "You" if leader_id != "" and leader_id == me else flow.name_of(leader_id, String(entry.get("leaderName", "")))
		var line := FlowKit.row(6)
		if leader_id != "":
			var badge := FlowKit.badge_whole(leader, flow.color_of(leader_id), 12, FlowKit.SE_PARCH)
			line.add_child(badge)
		else:
			line.add_child(FlowKit.text(leader, FlowKit.spectral, 12, FlowKit.SE_PARCH))
		line.add_child(FlowKit.wrap(FlowKit.text("· " + readable(entry.get("progressLabel")), FlowKit.spectral, 12, FlowKit.SE_PARCH)))
		column.add_child(line)
		if entry.get("selfProgressLabel") is String and leader_id != me and not recap:
			column.add_child(FlowKit.wrap(FlowKit.text("You: " + readable(entry["selfProgressLabel"]), FlowKit.spectral, 11, FlowKit.SE_PATINA)))
		column.add_child(FlowKit.wrap(FlowKit.text(readable(entry.get("thresholdLabel")), FlowKit.spectral, 11, _soft(0.55))))
		grid.add_child(card)
	panel.add_child(grid)
	return panel


static func _stat(label: String, value: Control, phone: bool) -> Control:
	var card := FlowKit.panel(FlowKit.box(Color(0, 0, 0, 0.3), Color(201 / 255.0, 162 / 255.0, 75 / 255.0, 0.15), 6, 1, 14, 12))
	var line: BoxContainer = FlowKit.column(6) if phone else FlowKit.row(12)
	var name := FlowKit.text(label, FlowKit.spectral_700, 13, FlowKit.SE_BRASS_HI)
	name.size_flags_vertical = Control.SIZE_SHRINK_BEGIN
	line.add_child(name)
	value.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	line.add_child(value)
	card.add_child(line)
	return card


static func _value(text: String, phone: bool) -> RichTextLabel:
	var node := FlowKit.para(text, 14, FlowKit.SE_PARCH, FlowKit.SE_COPPER)
	if not phone:
		node.text = "[right]%s[/right]" % node.text
	return node


static func misc(flow: FlowGame, stats: Variant, phone: bool) -> Control:
	var panel := FlowKit.column(10)
	panel.add_child(panel_title("Contest Miscellany"))
	var record: Dictionary = stats if stats is Dictionary else {}
	var deadly: Variant = record.get("mostDeadlyTile")
	var deadly_text := "No combat record available."
	if deadly is Dictionary:
		deadly_text = "**%s** manpower lost on tile (%d, %d)" % [FlowKit.number(float(deadly.get("manpowerLost", 0))), int(deadly.get("x", 0)), int(deadly.get("y", 0))]
		var most: Variant = deadly.get("mostLossesPlayer")
		if most is Dictionary:
			deadly_text += "\nMost losses: %s · **%s** manpower" % [flow.name_of(String(most.get("playerId", "")), String(most.get("playerName", ""))), FlowKit.number(float(most.get("manpowerLost", 0)))]
		else:
			deadly_text += "\nPlayer loss history unavailable."
	panel.add_child(_stat("Most Deadly Tile", _value(deadly_text, phone), phone))
	var road: Variant = record.get("longestRoad")
	var road_text := "No connected road recorded."
	if road is Dictionary:
		var owner := String(road.get("playerId", ""))
		var from: Variant = road.get("fromCity")
		var to: Variant = road.get("toCity")
		var length := "**%s** tiles long" % FlowKit.number(float(road.get("tileCount", 0)))
		road_text = "%s · %s" % [flow.name_of(owner, String(road.get("playerName", owner))), length] if owner != "" else length
		if from is Dictionary and to is Dictionary:
			road_text += "\n%s (%d, %d) ↔ %s (%d, %d)" % [from.get("name", ""), int(from.get("x", 0)), int(from.get("y", 0)), to.get("name", ""), int(to.get("x", 0)), int(to.get("y", 0))]
		if owner == "" and not (from is Dictionary and to is Dictionary):
			road_text += "\nRoad owner and city details unavailable."
		elif owner == "":
			road_text += "\nRoad owner unavailable."
		elif not (from is Dictionary and to is Dictionary):
			road_text += "\nCity details unavailable."
	panel.add_child(_stat("Longest Road", _value(road_text, phone), phone))
	return panel


## Series with at least one point, names brought up to date.
static func graph(flow: FlowGame, history: Variant, winner_id: String) -> Control:
	var panel := FlowKit.column(10)
	panel.add_child(panel_title("Score Over Time"))
	var series: Array = []
	var most := 0
	for entry: Variant in (history if history is Array else []):
		if entry is Dictionary and entry.get("points") is Array and not (entry["points"] as Array).is_empty():
			series.append(entry)
			most = maxi(most, (entry["points"] as Array).size())
	if series.is_empty():
		panel.add_child(FlowKit.wrap(FlowKit.text("No score timeline was saved for this Sector Contest.", FlowKit.spectral, 13, FlowKit.SE_PARCH)))
		return panel
	if most < 2:
		panel.add_child(FlowKit.wrap(FlowKit.text("Only one score sample per empire was saved. A trend needs at least two.", FlowKit.spectral, 13, FlowKit.SE_PARCH)))
		panel.add_child(FlowKit.text("Saved scores", FlowKit.spectral_700, 13, FlowKit.SE_BRASS_HI))
		for entry: Dictionary in series:
			var id := String(entry.get("playerId", ""))
			var line := FlowKit.row(8)
			line.add_child(FlowKit.badge(flow.name_of(id, String(entry.get("playerName", ""))), flow.color_of(id), 14, FlowKit.SE_PARCH))
			line.add_child(FlowKit.text(FlowKit.number(float(entry["points"][0].get("score", 0)), 1), FlowKit.spectral, 14, FlowKit.SE_PARCH))
			panel.add_child(line)
		return panel
	var chart := FlowScoreChart.new()
	chart.series = series
	chart.winner_id = winner_id
	chart.self_id = flow.session.self_id
	chart.colors = series.map(func(entry: Dictionary) -> Color: return _line_color(flow, entry, series))
	chart.custom_minimum_size.y = 260
	panel.add_child(chart)
	var legend := HFlowContainer.new()
	legend.add_theme_constant_override("h_separation", 16)
	legend.add_theme_constant_override("v_separation", 10)
	for i in series.size():
		var id := String(series[i].get("playerId", ""))
		var badge := FlowKit.badge_whole(flow.name_of(id, String(series[i].get("playerName", ""))), chart.colors[i], 12, FlowKit.SE_PARCH)
		legend.add_child(badge)
	panel.add_child(legend)
	return panel


static func _line_color(flow: FlowGame, entry: Dictionary, series: Array) -> Color:
	var id := String(entry.get("playerId", ""))
	var known := flow.color_of(id)
	return known if known != Color("d8c79a") else Color(FALLBACK_LINES[series.find(entry) % FALLBACK_LINES.size()])
