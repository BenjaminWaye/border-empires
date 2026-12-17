class_name HudScreenProfile
extends HudScreenBase
## Who we are and what the empire earns and spends, with the server's own
## breakdowns, and a strip to change the name and colour.

var _name_edit: LineEdit
var _color_pick: ColorPickerButton
var _save: Button


func listens() -> Array:
	return ["player"]


func _own_name() -> String:
	var styled := String(style_of(session.self_id).get("name", ""))
	return styled if styled != "" else String(session.player.get("name", session.self_id))


func _own_color() -> Color:
	var code := String(session.player.get("tileColor", ""))
	return Color.html(code) if code != "" and Color.html_is_valid(code) else color_of(session.self_id)


func build(body: VBoxContainer) -> void:
	var player := session.player
	var head := HudKit.row(10)
	head.add_child(HudKit.swatch(_own_color(), 22))
	var named := HudKit.label(_own_name(), HudKit.title_font, 18, HudKit.TEXT)
	named.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	named.clip_text = true
	head.add_child(named)
	body.add_child(head)

	var wide := not host.is_phone()
	var columns: Control = HudKit.row(24) if wide else HudKit.column(6)
	var left := HudKit.column(5)
	var right := HudKit.column(5)
	for side: VBoxContainer in [left, right]:
		side.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		side.size_flags_stretch_ratio = 1.0
		columns.add_child(side)
	body.add_child(columns)

	section(left, "Economy")
	pair(left, "Coin", num(float(player.get("gold", 0))), HudKit.GOLD)
	pair(left, "Coin per day", signed(per_day(player.get("incomePerMinute", 0))))
	var held := as_dict(player.get("strategicResources"))
	var made := as_dict(player.get("strategicProductionPerMinute"))
	for key: String in RESOURCES:
		if held.has(key) or made.has(key):
			pair(left, words(key), "%s · %s/day" % [num(float(held.get(key, 0))), signed(per_day(made.get(key, 0)))])
	section(left, "Manpower")
	pair(left, "Manpower", "%s / %s" % [num(float(player.get("manpower", 0))), num(float(player.get("manpowerCap", 0)))])
	if player.has("manpowerRegenPerMinute"):
		pair(left, "Regen per day", signed(per_day(player["manpowerRegenPerMinute"])))
	var manpower := as_dict(player.get("manpowerBreakdown"))
	_lines(left, "Cap", as_array(manpower.get("cap")), 1.0, false)
	_lines(left, "Regen per day", as_array(manpower.get("regen")), 1440.0, true)

	var upkeep: Variant = player.get("upkeepPerMinute")
	section(right, "Upkeep per day")
	if upkeep is Dictionary and not upkeep.is_empty():
		for key: String in upkeep:
			if upkeep[key] is float or upkeep[key] is int:
				pair(right, "Coin" if key.to_lower() == "gold" else words(key), num(per_day(upkeep[key])))
	elif upkeep is float or upkeep is int:
		pair(right, "Coin", num(per_day(upkeep)))
	else:
		empty(right, "None")
	var coin := as_dict(as_dict(player.get("economyBreakdown")).get("GOLD"))
	if not coin.is_empty():
		section(right, "Coin per day")
		var sources := as_array(coin.get("sources"))
		var sinks := as_array(coin.get("sinks"))
		if sources.is_empty() and sinks.is_empty():
			empty(right, "No income yet")
		_flows(right, sources, 1.0)
		_flows(right, sinks, -1.0)
	var mods := as_dict(player.get("modBreakdown"))
	for key: String in ["attack", "defense", "income", "vision"]:
		var parts := as_array(mods.get(key))
		if parts.is_empty():
			continue
		var total: Variant = as_dict(player.get("mods")).get(key)
		section(right, words(key), "×%.2f" % float(total) if (total is float or total is int) else "")
		for part: Variant in parts:
			if part is Dictionary:
				var mult: Variant = pick(part, ["mult", "multiplier", "amount"])
				pair(right, String(pick(part, ["label", "name"], "")), "×%.2f" % float(mult) if mult != null else "")


func _lines(body: Control, heading: String, lines: Array, scale: float, plus: bool) -> void:
	if lines.is_empty():
		return
	body.add_child(HudKit.mono(heading.to_upper(), HudKit.MUTED, 9))
	for line: Variant in lines:
		if line is Dictionary:
			var amount := float(pick(line, ["amount", "value"], 0.0)) * scale
			pair(body, "  " + String(pick(line, ["label", "name"], "")), signed(amount) if plus else num(amount))


func _flows(body: Control, entries: Array, direction: float) -> void:
	for entry: Variant in entries:
		if not (entry is Dictionary):
			continue
		var label := String(pick(entry, ["label", "name", "source", "id"], ""))
		if entry.has("count") and int(entry["count"]) > 1:
			label += " ×%d" % int(entry["count"])
		var amount: Variant = pick(entry, ["amountPerMinute", "perMinute", "goldPerMinute"])
		var value := per_day(amount) if amount != null else float(pick(entry, ["amount", "value"], 0.0))
		pair(body, label, signed(absf(value) * direction), GOOD if direction > 0.0 else HudKit.ALERT)


func build_footer(footer: VBoxContainer) -> void:
	footer.add_child(HudKit.heading("Rename"))
	var line := HudKit.row(8)
	_name_edit = LineEdit.new()
	_name_edit.text = _own_name()
	_name_edit.max_length = 24
	_name_edit.placeholder_text = "Display name"
	_name_edit.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_name_edit.custom_minimum_size = Vector2(80, 36)
	_name_edit.add_theme_font_override("font", HudKit.body_font)
	_name_edit.add_theme_font_size_override("font_size", 15)
	_name_edit.add_theme_color_override("font_color", HudKit.TEXT)
	_name_edit.add_theme_color_override("caret_color", HudKit.GOLD)
	_name_edit.add_theme_stylebox_override("normal", HudKit.box(Color(0.02, 0.02, 0.015), DIM_BORDER, 8))
	_name_edit.add_theme_stylebox_override("focus", HudKit.box(Color(0.02, 0.02, 0.015), HudKit.GOLD, 8))
	_name_edit.text_changed.connect(func(_text: String) -> void: _check())
	_name_edit.text_submitted.connect(func(_text: String) -> void: _send())
	line.add_child(_name_edit)
	_color_pick = ColorPickerButton.new()
	_color_pick.color = _own_color()
	_color_pick.edit_alpha = false
	_color_pick.custom_minimum_size = Vector2(44, 36)
	_color_pick.focus_mode = Control.FOCUS_NONE
	for state: String in ["normal", "hover", "pressed"]:
		_color_pick.add_theme_stylebox_override(state, HudKit.box(HudKit.PANEL, HudKit.GILT, 5))
	line.add_child(_color_pick)
	_save = small_button("Save", true, _send)
	line.add_child(_save)
	footer.add_child(line)
	_check()


func _check() -> void:
	var length := _name_edit.text.strip_edges().length()
	_save.disabled = length < 2 or length > 24


func _send() -> void:
	var text := _name_edit.text.strip_edges()
	if text.length() < 2 or text.length() > 24:
		return
	session.send("SET_PROFILE", {"displayName": text, "color": "#" + _color_pick.color.to_html(false)})
	_name_edit.release_focus()
