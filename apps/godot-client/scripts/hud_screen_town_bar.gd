class_name HudScreenTownBar
extends RefCounted
## #v2t-bar (client-hud-v2-town.ts barHtml): Garrison (the town's, else the
## selected support tile's), Raise flag (on the selected tile when it can take
## one), Overclock, the town's other actions as small links (marked "(town)"
## while a support tile is selected, plus that tile's own Remove / switch /
## muster links), then "◁ Map · Esc". Each button is a grid of its label and
## its cost line, so ◁ Map and · Esc sit on two lines as on the web.

const K := preload("res://scripts/hud_screen_town_kit.gd")
const GROW_IDS := ["grow_town"]
const FOCUS_OWNED := ["remove", "converter_on", "converter_off", "queue_cancel", "queue_front"]

var screen: HudScreenTown
var phone := false


func _init(owner: HudScreenTown, compact: bool) -> void:
	screen = owner
	phone = compact


func build() -> PanelContainer:
	var panel := K.panel(K.PANEL_FILL, HudKit.GILT, [1, 0, 0, 0] if phone else [1, 1, 1, 1], not phone)
	var line := HBoxContainer.new()
	line.add_theme_constant_override("separation", 8)
	var support := screen.focus != screen.town
	var town_rows: Array = screen._actions
	var focus_rows: Array = screen.focus_actions()
	var garrison := _find(town_rows, "settle")
	var garrison_on := screen.town
	if garrison.is_empty() and support:
		garrison = _find(focus_rows, "settle")
		garrison_on = screen.focus
	var shown := ["muster_hold", "city_overclock"] + GROW_IDS
	if not garrison.is_empty():
		shown.append("settle")
		var note := String(garrison.get("reason", "")) if garrison.get("disabled", false) else String(garrison.get("detail", ""))
		line.add_child(_act(String(garrison["label"]), note, garrison, garrison_on, "primary"))
	# availableResourceImprovement: the selected tile's first enabled resource build, placed at once.
	var improvement := {} if not garrison.is_empty() else _improvement()
	if not improvement.is_empty():
		var placing := _act(String(improvement.get("label", "")), String(improvement.get("detail", "")), {}, -1, "primary")
		placing.pressed.connect(screen.place.bind(improvement, ""))
		line.add_child(placing)
	# Garrison plots: one gold button garrisons every plot still to garrison.
	var plots := [] if not garrison.is_empty() or not improvement.is_empty() else HudScreenTownBarPlots.plots(screen)
	if not plots.is_empty():
		var why := HudScreenTownBarPlots.reason(screen.session)
		var button := _act("Garrison plots", why if why != "" else HudScreenTownBarPlots.cost(screen.session, plots.size()), {"disabled": why != ""}, -1, "primary")
		button.disabled = why != ""
		button.modulate.a = 0.5 if button.disabled else 1.0
		button.pressed.connect(HudScreenTownBarPlots.garrison.bind(screen, plots))
		line.add_child(button)
	var raise := _find(focus_rows, "muster_hold") if support else {}
	var raise_on := screen.focus
	if raise.is_empty():
		raise = _find(town_rows, "muster_hold")
		raise_on = screen.town
	if not raise.is_empty():
		var width := session_width()
		var label := "Raise flag" if not support else ("Raise flag on (%d, %d)" % [screen.focus % width, screen.focus / width] if raise_on == screen.focus else "Raise flag on town")
		line.add_child(_act(label, "", raise, raise_on))
	var overclock := _find(town_rows, "city_overclock")
	if not overclock.is_empty():
		line.add_child(_act("Overclock", "", overclock, screen.town))
	var back := _act("◁ Map", "" if phone else "· Esc", {}, -1, "back")
	back.pressed.connect(screen.host.close)
	if phone and line.get_child_count() == 0:
		back.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	line.add_child(back)
	var stack := VBoxContainer.new()
	stack.add_theme_constant_override("separation", 8)
	stack.add_child(line)
	# The "garrison these automatically" checkbox under the Garrison button (autoSettleOptionHtml).
	var option := {} if garrison.is_empty() else _auto(town_rows if garrison_on == screen.town else focus_rows)
	if not option.is_empty():
		option["label"] = short_label(String(option["id"]).trim_prefix("auto_settle:"))
		stack.add_child(OrdersSelectKit.checkbox(option, screen.run_action_on.bind(garrison_on, String(option["id"]))))
	var minor := _minor(town_rows, focus_rows, shown, support)
	if minor.get_child_count() > 0:
		stack.add_child(minor)
		if phone:
			stack.move_child(minor, 0)
	panel.add_child(K.pad(stack, [8, 8, 8, 8] if phone else [10, 10, 10, 10]))
	if not phone:
		panel.custom_minimum_size.x = maxf(minf(560.0, screen.host.get_viewport_rect().size.x - 880.0) + 22.0, 402.0)
	return panel


func session_width() -> int:
	return screen.session.world.width


## autoSettleShortLabel: the narrow bar's wording, naming what it garrisons.
static func short_label(category: String) -> String:
	return "Garrison %s automatically" % ("towns and docks" if category == "towns" else "%s tiles" % String(OrdersSelectRows.CATEGORY_LABELS.get(category, category)).to_lower())


func _auto(rows: Array) -> Dictionary:
	for row: Dictionary in rows:
		if String(row.get("id", "")).begins_with("auto_settle:"):
			return row.duplicate()
	return {}


func _improvement() -> Dictionary:
	for row: Dictionary in BuildCatalog.rows_for_tile(screen.session, screen.focus):
		if row.get("category") == "resource" and not row.get("disabled", true):
			return row
	return {}


func _find(rows: Array, id: String) -> Dictionary:
	for row: Dictionary in rows:
		if row.get("id") == id:
			return row
	return {}


## .v2t-minor: everything else the town offers, and the selected tile's own links.
func _minor(town_rows: Array, focus_rows: Array, shown: Array, support: bool) -> HFlowContainer:
	var flow := HFlowContainer.new()
	flow.add_theme_constant_override("h_separation", 14)
	flow.add_theme_constant_override("v_separation", 4)
	for row: Dictionary in town_rows:
		var id := String(row.get("id", ""))
		if row.get("group", "") != "act" or id in shown or id.begins_with("build"):
			continue
		flow.add_child(_link(String(row.get("label", id)) + (" (town)" if support else ""), row, screen.town))
	if support:
		for row: Dictionary in focus_rows:
			var id := String(row.get("id", ""))
			if id in shown or not id in FOCUS_OWNED:
				continue
			flow.add_child(_link(String(row.get("label", id)), row, screen.focus))
	return flow


func _link(words: String, row: Dictionary, on: int) -> Button:
	var link := K.label_button(words, HudKit.body_regular_font, 13, HudKit.TAN, Color.TRANSPARENT, Color.TRANSPARENT, Color.TRANSPARENT)
	for state: String in ["normal", "hover", "pressed", "disabled"]:
		var rule := K.style(Color.TRANSPARENT, HudKit.GOLD if state in ["hover", "pressed"] else HudKit.LINE, [0, 0, 1, 0])
		rule.content_margin_top = 2
		rule.content_margin_bottom = 2
		link.add_theme_stylebox_override(state, rule)
	link.add_theme_color_override("font_hover_color", HudKit.GOLD_HI)
	link.disabled = bool(row.get("disabled", false))
	if link.disabled:
		link.modulate.a = 0.5
	link.tooltip_text = String(row.get("reason", "")) if link.disabled else String(row.get("detail", ""))
	link.custom_minimum_size.y = 36 if phone else 0
	link.pressed.connect(screen.run_action_on.bind(on, String(row.get("id", ""))))
	return link


## .v2t-act: the label over its small line (cost, reason, or the key hint).
func _act(words: String, small: String, row: Dictionary, on: int, kind := "") -> Button:
	var fill := HudKit.GOLD if kind == "primary" else HudKit.WELL
	var edge := HudKit.GOLD if kind == "primary" else (HudKit.LINE if kind == "back" else HudKit.GILT)
	var node := K.label_button("", HudKit.title_font, 13, HudKit.TEXT, fill, edge, HudKit.GOLD_HI if kind == "primary" else HudKit.GOLD)
	var ink := Color("120f0b") if kind == "primary" else (HudKit.TAN if kind == "back" else HudKit.TEXT)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 2)
	column.alignment = BoxContainer.ALIGNMENT_CENTER
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var title := K.cinzel(words, 12 if kind == "back" else 13, ink, 0.72 if kind == "back" else 0.78)
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(title)
	if small != "":
		var note := K.mono(small, 10, Color(0.07, 0.06, 0.04, 0.72) if kind == "primary" else HudKit.TAN)
		note.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		note.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		note.clip_text = kind == "primary"
		column.add_child(note)
	var pad := K.pad(column, [6, 14, 6, 14] if kind != "" else [6, 12, 6, 12])
	pad.mouse_filter = Control.MOUSE_FILTER_IGNORE
	node.add_child(pad)
	pad.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var fit := func() -> void:
		var least := pad.get_combined_minimum_size()
		node.custom_minimum_size = Vector2(least.x if kind == "back" else 0.0, maxf(48 if phone else 46, least.y))
	pad.minimum_size_changed.connect(fit)
	node.ready.connect(fit)
	fit.call()
	if kind != "back":
		node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		node.size_flags_stretch_ratio = 1.6 if kind == "primary" else 1.0
		node.disabled = bool(row.get("disabled", false))
		if node.disabled:
			node.modulate.a = 0.5
		node.tooltip_text = String(row.get("reason", "")) if node.disabled else String(row.get("detail", ""))
		if on >= 0:
			node.pressed.connect(screen.run_action_on.bind(on, String(row.get("id", ""))))
	return node
