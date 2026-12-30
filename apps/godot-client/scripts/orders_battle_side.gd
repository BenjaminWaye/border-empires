class_name OrdersBattleSide
extends RefCounted
## Pieces of the battle screen (S12): a side card (you / the defender) with
## its strength rows, the odds ring, and breakdownMatchingOdds, which adds
## the "Effort" (or "Enemy shield flag") row so each side's Effective
## strength explains the odds shown. Ports client-hud-v2-battle.ts sideHtml /
## ring and client-hud-v2-battle-odds.ts; look from
## client-hud-v2-town-battle.css `.v2b-side*` and the compact rules.

const YOU := Color("3fb0a6")
const THEM := Color("a066c8")
const THEM_TEXT := Color("b98ae0")
const RING_TRACK := Color("3a3125")
const RING_HOLE := Color("120f0b")
const WIN_EXPONENT := 2.0
const MATCH_EPSILON := 0.0005


## The odds ring (`.v2b-ring`): a conic fill of `pct` in `color` on the
## line colour, a dark hole with the figure inside.
class Ring:
	extends Control
	var pct := 0.0
	var color := Color.WHITE
	var inset := 10.0

	func _draw() -> void:
		var radius := minf(size.x, size.y) * 0.5
		var centre := size * 0.5
		draw_circle(centre, radius, RING_TRACK)
		if pct > 0.0:
			var points := PackedVector2Array([centre])
			var steps := maxi(2, int(64 * pct / 100.0))
			for i in steps + 1:
				var angle := -PI * 0.5 + TAU * (pct / 100.0) * float(i) / float(steps)
				points.append(centre + Vector2(cos(angle), sin(angle)) * radius)
			draw_colored_polygon(points, color)
		draw_circle(centre, radius - inset, RING_HOLE)


static func ring(pct: float, color: Color, big: String, small: String, phone: bool) -> Control:
	var node := Ring.new()
	node.pct = clampf(pct, 0.0, 100.0)
	node.color = color
	node.inset = 7.0 if phone else 10.0
	var side := 78.0 if phone else 116.0
	node.custom_minimum_size = Vector2(side, side)
	node.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var stack := HudKit.column(0)
	stack.alignment = BoxContainer.ALIGNMENT_CENTER
	stack.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	stack.mouse_filter = Control.MOUSE_FILTER_IGNORE
	if big != "":
		var figure := HudKit.label(big, HudKit.mono_font, 22 if phone else 32, HudKit.GOLD_HI)
		figure.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		stack.add_child(figure)
	var under := HudKit.label(small, HudKit.mono_font, 12, HudKit.MUTED)
	under.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	stack.add_child(under)
	node.add_child(stack)
	return node


static func _pct_of(mult: float) -> String:
	var delta := int(round((mult - 1.0) * 100.0))
	return "%s%d%%" % ["+" if delta >= 0 else "−", absi(delta)]


## In place of odds that will never come (web TARGET_OUT_OF_SIGHT).
const OUT_OF_SIGHT := "This tile is out of your sight now."


## side: {name, color, initial, role, sub, no_odds?}; breakdown: the preview's
## {base, infrastructure[{label, mult}], battle[...], effective} or {}.
static func card(side: Dictionary, breakdown: Dictionary, mine: bool, phone: bool, width: float) -> PanelContainer:
	var panel := PanelContainer.new()
	var look := HudKit.box(Color(0.059, 0.051, 0.039, 0.95), HudKit.EDGE, 0)
	panel.add_theme_stylebox_override("panel", look)
	panel.custom_minimum_size.x = width
	var accent := YOU if mine else THEM
	var column := HudKit.column(0)
	panel.add_child(column)
	var top := ColorRect.new()
	top.color = accent
	top.custom_minimum_size.y = 3
	column.add_child(top)
	var head := HudKit.row(6 if phone else 14)
	var head_box := MarginContainer.new()
	for edge: Array in [["left", 8 if phone else 18], ["right", 6 if phone else 18], ["top", 8 if phone else 16], ["bottom", 8 if phone else 16]]:
		head_box.add_theme_constant_override("margin_" + edge[0], edge[1])
	head_box.add_child(head)
	column.add_child(head_box)
	var crest := PanelContainer.new()
	var crest_side := 28.0 if phone else 48.0
	crest.custom_minimum_size = Vector2(crest_side, crest_side)
	crest.add_theme_stylebox_override("panel", _crest_box(side.get("color", HudKit.EDGE), 6 if phone else 10))
	crest.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var initial := HudKit.label(String(side.get("initial", "")), HudKit.title_font, 15 if phone else 24, Color("f6ecd4"))
	initial.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	initial.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	initial.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.6))
	crest.add_child(initial)
	head.add_child(crest)
	var names := HudKit.column(0)
	names.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var role := HudKit.label(String(side.get("role", "")), HudKit.mono_font, 9 if phone else 11, YOU if mine else THEM_TEXT)
	HudKit.track(role, 1.44 if phone else 1.76)
	var name_label := HudKit.label(String(side.get("name", "")), HudKit.title_font, 13 if phone else 20, HudKit.TEXT)
	HudKit.track(name_label, 0.26 if phone else 1.2)
	for clip: Label in [role, name_label]:
		clip.clip_text = true
		clip.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		names.add_child(clip)
	if String(side.get("sub", "")) != "":
		names.add_child(HudKit.label(String(side["sub"]), HudKit.body_font, 11 if phone else 13, HudKit.MUTED))
	head.add_child(names)
	column.add_child(_rule())
	if breakdown.is_empty():
		var empty := _pad(HudKit.label(String(side.get("no_odds", "Reading the odds…")), HudKit.body_font, 14, HudKit.MUTED), phone, 12)
		column.add_child(empty)
		return panel
	var infra: Array = breakdown.get("infrastructure", [])
	var battle: Array = breakdown.get("battle", [])
	if infra.size() + battle.size() > 0:
		column.add_child(_row("Base strength", str(int(round(float(breakdown.get("base", 0))))), HudKit.TEXT, phone, true))
	if not infra.is_empty():
		column.add_child(_h("INFRASTRUCTURE", phone))
		for entry: Dictionary in infra:
			column.add_child(_mult_row(entry, mine, phone))
	if not battle.is_empty():
		column.add_child(_h("THIS BATTLE", phone))
		for entry: Dictionary in battle:
			column.add_child(_mult_row(entry, mine, phone))
	var eff := PanelContainer.new()
	var eff_box := HudKit.box(HudKit.WELL, HudKit.LINE, 8 if phone else 14)
	eff_box.set_border_width_all(0)
	eff_box.border_width_top = 1
	eff_box.content_margin_left = 8 if phone else 18
	eff_box.content_margin_right = 8 if phone else 18
	eff.add_theme_stylebox_override("panel", eff_box)
	var eff_line := HudKit.row(8)
	var eff_label := HudKit.label("Effective", HudKit.title_font, 13, HudKit.TEXT)
	HudKit.track(eff_label, 1.3)
	eff_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	eff_label.size_flags_vertical = Control.SIZE_SHRINK_END
	eff_line.add_child(eff_label)
	eff_line.add_child(HudKit.label(str(int(round(float(breakdown.get("effective", 0))))), HudKit.mono_bold_font, 20 if phone else 26, YOU if mine else THEM_TEXT))
	eff.add_child(eff_line)
	var gap := Control.new()
	gap.custom_minimum_size.y = 6 if phone else 12
	column.add_child(gap)
	column.add_child(eff)
	return panel


static func _crest_box(fill: Color, radius: int) -> StyleBoxFlat:
	var box := HudKit.box(fill, HudKit.TEXT, 0, radius)
	box.set_border_width_all(2)
	return box


static func _rule() -> ColorRect:
	var line := ColorRect.new()
	line.color = HudKit.LINE
	line.custom_minimum_size.y = 1
	return line


static func _pad(node: Control, phone: bool, top: int) -> MarginContainer:
	var box := MarginContainer.new()
	box.add_theme_constant_override("margin_left", 8 if phone else 18)
	box.add_theme_constant_override("margin_right", 8 if phone else 18)
	box.add_theme_constant_override("margin_top", top)
	box.add_theme_constant_override("margin_bottom", 3 if phone else 4)
	box.add_child(node)
	return box


static func _h(text: String, phone: bool) -> Control:
	var label := HudKit.label(text, HudKit.title_font, 11, HudKit.GOLD)
	HudKit.track(label, 1.32)
	return _pad(label, phone, 8 if phone else 10)


static func _row(label: String, value: String, ink: Color, phone: bool, first := false) -> Control:
	var line := HudKit.row(6 if phone else 12)
	var left := HudKit.label(label, HudKit.body_font, 12 if phone else 14, HudKit.TEXT)
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	left.clip_text = true
	line.add_child(left)
	line.add_child(HudKit.label(value, HudKit.mono_font, 12 if phone else 14, ink))
	return _pad(line, phone, 12 if first and not phone else (3 if phone else 4))


static func _mult_row(entry: Dictionary, mine: bool, phone: bool) -> Control:
	var mult := float(entry.get("mult", 1.0))
	var good := mult >= 1.0 if mine else mult < 1.0
	return _row(String(entry.get("label", "")), _pct_of(mult), HudKit.GREEN if good else HudKit.RED_HI, phone)


static func win_chance(atk: float, def: float) -> float:
	if atk <= 0.0:
		return 0.0
	if def <= 0.0:
		return 1.0
	return pow(atk, WIN_EXPONENT) / (pow(atk, WIN_EXPONENT) + pow(def, WIN_EXPONENT))


## breakdownMatchingOdds: scale the attacker so its Effective gives `chance`.
static func matching_odds(breakdown: Dictionary, chance: float, label := "") -> Dictionary:
	if breakdown.is_empty() or chance < 0.0:
		return breakdown
	var attacker: Dictionary = breakdown.get("attacker", {})
	var defender: Dictionary = breakdown.get("defender", {})
	var atk := float(attacker.get("effective", 0))
	var def := float(defender.get("effective", 0))
	if not (atk > 0.0) or not (def > 0.0) or not (chance > 0.0) or not (chance < 1.0):
		return breakdown
	var out := breakdown.duplicate(true)
	out["winChance"] = chance
	if absf(win_chance(atk, def) - chance) < MATCH_EPSILON:
		return out
	var target := def * pow(chance / (1.0 - chance), 1.0 / WIN_EXPONENT)
	var mult := target / atk
	var side: Dictionary = out["attacker"]
	var battle: Array = side.get("battle", []).duplicate()
	battle.append({"label": label if label != "" else ("Effort" if mult >= 1.0 else "Enemy shield flag"), "mult": mult})
	side["battle"] = battle
	side["effective"] = target
	return out
