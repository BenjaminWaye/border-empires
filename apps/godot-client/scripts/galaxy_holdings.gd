class_name GalaxyHoldings
extends Control
## The ✧ "Your galaxy" overlay, after the web's client-galaxy-view.ts and
## galaxy-view-html.ts (.gx-*). The launcher appears only when GET
## /hq/galaxy/me lists a Planet, Outpost or Stipend, and is hidden again for
## Planet holders (Space View's ✦ takes its place), exactly as on the web.

const K = preload("res://scripts/galaxy_kit.gd")
const F = preload("res://scripts/galaxy_format.gd")
const SLATE := Color("94a3b8")
const SKY := Color("38bdf8")
const PALE := Color("cbd5e1")
const WHITE := Color("f8fafc")

var api: GalaxyApi
var launcher := Button.new()
var planets: Array = []
var outposts: Array = []
var stipends: Array = []
var economy: Variant = null
var focused := ""
var error := ""
var _panel := PanelContainer.new()
var _body := VBoxContainer.new()


static func attach(galaxy_api: GalaxyApi, hud: Node) -> void:
	var view := GalaxyHoldings.new()
	view.api = galaxy_api
	hud.add_child(view.launcher)
	hud.add_child(view)
	if hud.get("blockers") is Array:
		hud.blockers.append(view)
		hud.blockers.append(view.launcher)


func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_STOP
	visible = false
	var backdrop := ColorRect.new()
	backdrop.color = Color(0.008, 0.024, 0.09, 0.82)
	backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	backdrop.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed:
			visible = false)
	add_child(backdrop)
	_panel.add_theme_stylebox_override("panel", K.box(Color(0.031, 0.047, 0.094, 0.96), Color(1, 1, 1, 0.14), 12, 24, 24))
	var scroll := ScrollContainer.new()
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	_body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_body.add_theme_constant_override("separation", 0)
	scroll.add_child(_body)
	_panel.add_child(scroll)
	add_child(_panel)
	var close := Button.new()
	close.text = "×"
	close.flat = true
	close.focus_mode = Control.FOCUS_NONE
	close.add_theme_font_size_override("font_size", 22)
	close.add_theme_color_override("font_color", SLATE)
	close.pressed.connect(func() -> void: visible = false)
	close.name = "Close"
	add_child(close)
	launcher.text = "✧"
	launcher.tooltip_text = "Open your galaxy"
	launcher.focus_mode = Control.FOCUS_NONE
	launcher.visible = false
	launcher.add_theme_font_size_override("font_size", 28)
	K.skin(launcher, K.box(Color(0.012, 0.027, 0.055, 0.85), Color(1, 1, 1, 0.18), 22, 0, 0), SLATE)
	launcher.add_theme_color_override("font_hover_color", Color("f1f5f9"))
	launcher.pressed.connect(func() -> void:
		visible = true
		_render())
	api.changed.connect(_on_reply)
	get_viewport().size_changed.connect(_layout)
	_layout.call_deferred()
	api.need("me", "/hq/galaxy/me", 0.0)


static func _list(value: Variant) -> Array:
	return (value as Array).filter(func(item: Variant) -> bool: return item is Dictionary) if value is Array else []


func _on_reply(key: String) -> void:
	if key != "me" or api.code("me") != 200:
		return
	var me := api.body("me")
	var fetched := _list(me.get("planets"))
	var fetched_outposts := _list(me.get("outposts"))
	var fetched_stipends := _list(me.get("stipends"))
	if fetched.is_empty() and fetched_outposts.is_empty() and fetched_stipends.is_empty():
		return
	planets = fetched
	outposts = fetched_outposts
	stipends = fetched_stipends
	economy = me.get("economy")
	if not planets.is_empty() and focused == "":
		focused = String(planets[0].get("seasonId", ""))
	launcher.visible = fetched.is_empty()
	_render()


func _centered(node: Control) -> Control:
	node.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	return node


func _kicker(value: String) -> Label:
	var label := K.text(value.to_upper(), 12, SLATE)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	return label


func _specialization(parent: Control, record: Dictionary) -> void:
	var kind := String(record.get("specialization", "")) if record.get("specialization") != null else ""
	if kind != "":
		parent.add_child(_centered(K.pill(("%s World" % String(F.SPECIALIZATION.get(kind, kind))).to_upper(), Color("7dd3fc"), Color.TRANSPARENT, Color(0.49, 0.827, 0.988, 0.4))))


func _stability(parent: Control, record: Dictionary) -> void:
	if record.get("stability") == null:
		return
	var value := clampf(float(record["stability"]), 0.0, 100.0)
	var column := VBoxContainer.new()
	column.custom_minimum_size.x = 200
	column.add_theme_constant_override("separation", 4)
	var label := K.text(("Stability %s" % F.n(value)).to_upper(), 11, SLATE)
	label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(label)
	column.add_child(K.bar(value / 100.0, SKY, 6.0))
	parent.add_child(_centered(column))


func _render() -> void:
	for child in _body.get_children():
		_body.remove_child(child)
		child.queue_free()
	var planet := {}
	for candidate: Dictionary in planets:
		if planet.is_empty() or String(candidate.get("seasonId", "")) == focused:
			planet = candidate
	if not planet.is_empty():
		var field := PanelContainer.new()
		field.add_theme_stylebox_override("panel", K.box(Color("0b1224"), Color.TRANSPARENT, 10, 16, 32))
		var column := VBoxContainer.new()
		column.add_theme_constant_override("separation", 8)
		var named := bool(planet.get("named", false))
		column.add_child(_kicker("Your World" if named else "Unnamed World"))
		var orb := GalaxyHoldingsOrb.new()
		orb.custom_minimum_size = Vector2(224, 150)
		column.add_child(_centered(orb))
		if named:
			var name := K.text(String(planet.get("planetName", "")), 24, WHITE, true)
			name.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
			column.add_child(name)
			_specialization(column, planet)
			var meta := K.text("Crowned via %s · %s" % [String(planet.get("objectiveName", "")), F.date(float(planet.get("crownedAt", 0)))], 13, SLATE)
			meta.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
			column.add_child(meta)
			_stability(column, planet)
		else:
			_specialization(column, planet)
			_christen(column, planet)
		if planets.size() > 1:
			var switcher := K.row()
			switcher.alignment = FlowContainer.ALIGNMENT_CENTER
			for other: Dictionary in planets:
				var on: bool = other.get("seasonId") == planet.get("seasonId")
				var pick := Button.new()
				pick.text = String(other["planetName"]) if other.get("planetName") != null else F.sector_or_season(other)
				pick.focus_mode = Control.FOCUS_NONE
				pick.add_theme_font_size_override("font_size", 12)
				K.skin(pick, K.box(SKY if on else Color.TRANSPARENT, SKY if on else Color(1, 1, 1, 0.18), 16, 12, 6), Color("082f49") if on else PALE)
				pick.pressed.connect(func() -> void:
					focused = String(other.get("seasonId", ""))
					error = ""
					_render())
				switcher.add_child(pick)
			column.add_child(switcher)
		field.add_child(column)
		_body.add_child(field)
	if economy is Dictionary:
		var chips := HBoxContainer.new()
		chips.alignment = BoxContainer.ALIGNMENT_CENTER
		chips.add_theme_constant_override("separation", 12)
		for chip: String in ["%s Inf" % F.n(economy.get("influence", 0)), "%s Prod" % F.n(economy.get("production", 0))]:
			chips.add_child(K.pill(chip, WHITE, Color(1, 1, 1, 0.06), Color.TRANSPARENT, 13))
		var margin := MarginContainer.new()
		margin.add_theme_constant_override("margin_top", 16)
		margin.add_child(chips)
		_body.add_child(margin)
	if not outposts.is_empty() or not stipends.is_empty():
		var margin := MarginContainer.new()
		margin.add_theme_constant_override("margin_top", 20)
		var holdings := VBoxContainer.new()
		holdings.add_theme_constant_override("separation", 8)
		var rule := ColorRect.new()
		rule.color = Color(1, 1, 1, 0.14)
		rule.custom_minimum_size = Vector2(0, 1)
		holdings.add_child(rule)
		var gap := Control.new()
		gap.custom_minimum_size.y = 11
		holdings.add_child(gap)
		holdings.add_child(_kicker("Other Holdings"))
		for outpost: Dictionary in outposts:
			var row := K.row()
			row.alignment = FlowContainer.ALIGNMENT_CENTER
			row.add_child(K.text("%s Outpost" % F.sector_or_season(outpost), 13, PALE, false, false))
			_specialization(row, outpost)
			_stability(row, outpost)
			holdings.add_child(row)
		for stipend: Dictionary in stipends:
			var line := K.text("%s: a stipend of %s Influence" % [F.sector_or_season(stipend), F.n(stipend.get("influence", 0))], 13, PALE)
			line.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
			holdings.add_child(line)
		margin.add_child(holdings)
		_body.add_child(margin)
	_layout()


func _christen(column: VBoxContainer, planet: Dictionary) -> void:
	var copy := K.text("You won this Sector Contest's crown. Name your planet — this cannot be changed later.", 14, PALE)
	copy.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(copy)
	var form := K.row()
	form.alignment = FlowContainer.ALIGNMENT_CENTER
	var input := LineEdit.new()
	input.placeholder_text = "Name your planet"
	input.max_length = 24
	input.custom_minimum_size = Vector2(180, 40)
	input.add_theme_color_override("font_color", WHITE)
	for state: String in ["normal", "focus"]:
		input.add_theme_stylebox_override(state, K.box(Color("020617"), Color(1, 1, 1, 0.18), 6, 10, 10))
	form.add_child(input)
	var submit := Button.new()
	submit.text = "Christen Planet"
	submit.focus_mode = Control.FOCUS_NONE
	submit.custom_minimum_size.y = 40
	submit.add_theme_font_override("font", K.font(true))
	K.skin(submit, K.box(SKY, Color.TRANSPARENT, 6, 14, 0), Color("082f49"))
	form.add_child(submit)
	column.add_child(form)
	if error != "":
		var problem := K.text(error, 13, Color("fca5a5"))
		problem.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		column.add_child(problem)
	var send := func() -> void:
		var planet_name := input.text.strip_edges()
		if planet_name.length() < 2:
			return
		api.post("/hq/galaxy/planets/%s/name" % String(planet.get("seasonId", "")).uri_encode(), {"planetName": planet_name}, func(code: int, reply: Variant) -> void:
			var ok: bool = code >= 200 and code < 300 and reply is Dictionary and reply.get("ok") == true
			if code == 0:
				error = "Could not name your planet. Try again."
			elif not ok:
				error = String(reply["error"]) if reply is Dictionary and reply.get("error") != null else "Could not name your planet."
			else:
				error = ""
				planet["named"] = true
				planet["planetName"] = String(reply["planet"]["planetName"]) if reply.get("planet") is Dictionary and reply["planet"].get("planetName") != null else planet_name
			_render())
	submit.pressed.connect(send)
	input.text_submitted.connect(func(_text: String) -> void: send.call())


func _layout() -> void:
	var view := get_viewport_rect().size
	var phone := view.x <= 900.0
	var side := 40.0 if phone else 44.0
	launcher.size = Vector2(side, side)
	launcher.position = Vector2(view.x - side - (8.0 if phone else 16.0), view.y - side - ((68.0 + 8.0 + 8.0) if phone else 320.0))
	if not visible:
		return
	var width := minf(480.0, view.x - 32.0)
	var height := minf(_body.get_combined_minimum_size().y + 50.0, view.y - 64.0)
	_panel.size = Vector2(width, height)
	_panel.position = ((view - _panel.size) * 0.5).floor()
	var close := get_node("Close") as Button
	close.size = Vector2(32, 32)
	close.position = _panel.position + Vector2(width - 12.0 - 32.0, 6)


func _input(event: InputEvent) -> void:
	if visible and event.is_action_pressed("ui_cancel"):
		visible = false
		get_viewport().set_input_as_handled()
