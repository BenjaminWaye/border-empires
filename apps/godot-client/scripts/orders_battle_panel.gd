class_name OrdersBattlePanel
extends RefCounted
## The battle screen's bottom panel (`.v2b-panel`) in its three states:
## preview (odds ring, Effort presets, cost or notes, Confirm attack / Back),
## live (seconds ring, Odds, Back to map / Cancel attack) and result (✓ or
## ⛨, headline, detail, −N MP, Show tile / Close). Ports battlePreviewHtml,
## battleLiveHtml, battleResultHtml and battleClick in
## client-hud-v2-battle.ts / -runtime.ts.

const RING_GOLD := Color("d9b25c")
const RING_RED := Color("d06a5a")
const NOTE_INK := Color("e0a845")


static func _frame(border: Color) -> PanelContainer:
	var panel := PanelContainer.new()
	var box := HudKit.box(Color(0.059, 0.051, 0.039, 0.96), border, 0)
	box.shadow_color = Color(0, 0, 0, 0.6)
	box.shadow_size = 14
	panel.add_theme_stylebox_override("panel", box)
	return panel


static func _top(phone: bool) -> HBoxContainer:
	return HudKit.row(12 if phone else 22)


static func _margin(node: Control, phone: bool, top: int, bottom: int) -> MarginContainer:
	var box := MarginContainer.new()
	box.add_theme_constant_override("margin_left", 12 if phone else 22)
	box.add_theme_constant_override("margin_right", 12 if phone else 22)
	box.add_theme_constant_override("margin_top", top)
	box.add_theme_constant_override("margin_bottom", bottom)
	box.add_child(node)
	return box


static func _title(text: String) -> Label:
	var label := HudKit.label(text, HudKit.title_font, 16, HudKit.TEXT)
	HudKit.track(label, 1.28)
	return label


## `.v2b-panel-actions`: the first button fills, the last is 190 px (38% on phone).
static func _actions(phone: bool, first: Button, last: Button) -> Control:
	var line := HudKit.row(8)
	for button: Button in [first, last]:
		button.custom_minimum_size.y = 50
		line.add_child(button)
	first.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	if phone:
		first.size_flags_stretch_ratio = 62.0
		last.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		last.size_flags_stretch_ratio = 38.0
	else:
		last.custom_minimum_size.x = 190
	var wrap := VBoxContainer.new()
	wrap.add_theme_constant_override("separation", 0)
	var rule := ColorRect.new()
	rule.color = HudKit.LINE
	rule.custom_minimum_size.y = 1
	wrap.add_child(rule)
	wrap.add_child(_margin(line, phone, 8 if phone else 12, 10 if phone else 18))
	return wrap


static func _danger(text: String) -> Button:
	var button := HudKit.button(text, false)
	for look: String in ["normal", "hover", "pressed"]:
		var box: StyleBoxFlat = button.get_theme_stylebox(look).duplicate()
		box.border_color = HudKit.RED
		button.add_theme_stylebox_override(look, box)
	for ink: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		button.add_theme_color_override(ink, HudKit.RED_HI)
	return button


static func preview(screen: OrdersBattleScreen, pct: int, efforts: Array, commit: int, notes: String, phone: bool) -> Control:
	var panel := _frame(HudKit.GILT)
	var column := HudKit.column(0)
	panel.add_child(column)
	var top := _top(phone)
	top.add_child(OrdersBattleSide.ring(maxf(0.0, pct), RING_GOLD, str(pct) if pct >= 0 else "", "%" if pct >= 0 else "—", phone))
	var main := HudKit.column(8)
	main.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	main.alignment = BoxContainer.ALIGNMENT_CENTER
	main.add_child(_title("Win chance"))
	if not efforts.is_empty():
		var line := HudKit.row(6)
		for effort: Dictionary in efforts:
			line.add_child(_effort(screen, effort, phone))
		main.add_child(line)
	if notes == "" and commit > 0:
		var cost := RichTextLabel.new()
		cost.bbcode_enabled = true
		cost.fit_content = true
		cost.scroll_active = false
		cost.add_theme_font_override("normal_font", HudKit.body_font)
		cost.add_theme_font_override("bold_font", HudKit.mono_font)
		cost.add_theme_font_size_override("normal_font_size", 14)
		cost.add_theme_font_size_override("bold_font_size", 14)
		cost.text = "Cost [b][color=#f0cf82]%d MP[/color][/b]" % commit
		main.add_child(cost)
	top.add_child(main)
	column.add_child(_margin(top, phone, 10 if phone else 18, 8 if phone else 14))
	if notes != "":
		var lines := HudKit.column(2)
		for text in notes.split("\n"):
			var note := HudKit.mono(text, NOTE_INK, 12)
			note.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
			lines.add_child(note)
		column.add_child(_margin(lines, phone, 0, 10))
	var go := HudKit.button("Confirm attack", true)
	go.pressed.connect(func() -> void: screen.orders.effort.confirm())
	var back := HudKit.button("Back" if phone else "Back · Esc", false)
	back.pressed.connect(func() -> void:
		screen.orders.effort.cancel()
		screen.close())
	column.add_child(_actions(phone, go, back))
	return panel


## `.v2b-effort`: name and MP, gold when chosen.
static func _effort(screen: OrdersBattleScreen, effort: Dictionary, phone: bool) -> Button:
	var on := bool(effort["active"])
	var button := Button.new()
	button.focus_mode = Control.FOCUS_NONE
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	button.custom_minimum_size.y = 44 if phone else 46
	for look: String in ["normal", "hover", "pressed"]:
		button.add_theme_stylebox_override(look, HudKit.box(Color("2a2216") if on else HudKit.WELL, HudKit.GOLD if on else HudKit.LINE, 4))
	var stack := HudKit.column(2)
	stack.alignment = BoxContainer.ALIGNMENT_CENTER
	stack.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	stack.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var name := HudKit.label(String(effort["label"]), HudKit.title_font, 13, HudKit.GOLD_HI if on else HudKit.TAN)
	HudKit.track(name, 0.78)
	var amount := HudKit.label("%d MP" % int(effort["amount"]), HudKit.mono_font, 11, HudKit.GOLD_HI if on else HudKit.TAN)
	for label: Label in [name, amount]:
		label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		label.mouse_filter = Control.MOUSE_FILTER_IGNORE
		stack.add_child(label)
	button.add_child(stack)
	var key := String(effort["key"])
	button.pressed.connect(func() -> void:
		screen.orders.effort.pick(key)
		screen.render())
	return button


static func live(screen: OrdersBattleScreen, pct: int, left: int, total: int, phone: bool) -> Control:
	var panel := _frame(HudKit.RED)
	var column := HudKit.column(0)
	panel.add_child(column)
	var top := _top(phone)
	var share := float(left) / float(total) * 100.0 if total > 0 else 0.0
	top.add_child(OrdersBattleSide.ring(share, RING_RED, "%ds" % left, "of %d" % total, phone))
	var main := HudKit.column(8)
	main.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	main.alignment = BoxContainer.ALIGNMENT_CENTER
	main.add_child(_title("Battle in progress"))
	if pct >= 0:
		var facts := RichTextLabel.new()
		facts.bbcode_enabled = true
		facts.fit_content = true
		facts.scroll_active = false
		facts.add_theme_font_override("normal_font", HudKit.mono_font)
		facts.add_theme_font_size_override("normal_font_size", 12 if phone else 13)
		facts.add_theme_color_override("default_color", HudKit.MUTED)
		facts.text = "Odds [color=#f0cf82]%d%%[/color]" % pct
		main.add_child(facts)
	top.add_child(main)
	column.add_child(_margin(top, phone, 10 if phone else 18, 8 if phone else 14))
	var back := HudKit.button("Back to map", false)
	back.pressed.connect(func() -> void: screen.close())
	var abort := _danger("Cancel attack")
	abort.pressed.connect(func() -> void:
		screen.orders.region.stop()
		screen.session.send("CANCEL_CAPTURE")
		screen.close())
	column.add_child(_actions(phone, back, abort))
	return panel


static func result(screen: OrdersBattleScreen, battle: Dictionary, phone: bool) -> Control:
	var won := bool(battle.get("won", false))
	var tone := HudKit.GREEN if won else HudKit.AMBER
	var panel := _frame(tone)
	var column := HudKit.column(0)
	panel.add_child(column)
	var top := _top(phone)
	var icon := PanelContainer.new()
	var side := 78.0 if phone else 116.0
	icon.custom_minimum_size = Vector2(side, side)
	var ring := HudKit.box(Color("122016") if won else Color("221a0c"), tone, 0, int(side / 2.0))
	ring.set_border_width_all(3)
	icon.add_theme_stylebox_override("panel", ring)
	icon.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	var glyph := HudKit.label("✓" if won else "⛨", HudKit.body_font, 32 if phone else 48, HudKit.GREEN_HI if won else HudKit.AMBER)
	glyph.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	glyph.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	icon.add_child(glyph)
	top.add_child(icon)
	var main := HudKit.column(8)
	main.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	main.alignment = BoxContainer.ALIGNMENT_CENTER
	var headline := HudKit.label(String(battle.get("headline", "")), HudKit.title_font, 17 if phone else 22, HudKit.GREEN_HI if won else Color("f0c46e"))
	HudKit.track(headline, 1.76)
	headline.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	main.add_child(headline)
	var body := HudKit.label(String(battle.get("detail", "")), HudKit.body_font, 14, HudKit.TAN)
	body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	main.add_child(body)
	if float(battle.get("loss", 0)) > 0.0:
		main.add_child(HudKit.label("−%d MP" % int(round(float(battle["loss"]))), HudKit.body_font, 14, HudKit.TEXT))
	top.add_child(main)
	column.add_child(_margin(top, phone, 10 if phone else 18, 8 if phone else 14))
	var show := HudKit.button("Show tile", true)
	var target := int(battle.get("target", -1))
	show.pressed.connect(func() -> void:
		screen.close(true)
		screen.orders.fly_to(target))
	var close := HudKit.button("Close" if phone else "Close · Esc", false)
	close.pressed.connect(func() -> void: screen.close())
	column.add_child(_actions(phone, show, close))
	return panel
