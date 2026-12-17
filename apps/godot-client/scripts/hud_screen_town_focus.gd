class_name HudScreenTownFocus
extends RefCounted
## The Town screen's focus card (client-hud-v2-town-focus.ts / .css): closed,
## one line with the active focus; opened, four focus buttons, the strip of
## this town's Coin/day, MP/refill and time to its next tier under the focus
## being looked at, and Confirm (SET_TOWN_FOCUS) for a previewed focus.

const K := preload("res://scripts/hud_screen_town_kit.gd")
const T := preload("res://scripts/hud_screen_town_text.gd")
const I := preload("res://scripts/hud_screen_towns_icons.gd")
const STRIP_FILL := Color("0f0d0a")
const COST := Color("c98a7a")
const RULE := Color("b8a98a")

var screen: HudScreenTown
var session: LiveSession
var index := -1
var phone := false


func _init(owner: HudScreenTown, at: int, compact: bool) -> void:
	screen = owner
	session = owner.session
	index = at
	phone = compact


func build(base_regen: float) -> Control:
	var card := T.focus_card(session, index, base_regen)
	var picked := String(screen.focus_pick) if screen.focus_pick != String(card["active"]) else ""
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 0)
	box.add_child(_summary(card))
	if screen.focus_open:
		box.add_child(_clock(card))
		box.add_child(_options(card, picked))
		box.add_child(_strip(card, picked if picked != "" else String(card["active"])))
		if phone:
			box.add_child(K.pad(_phone_hint(card, picked), [0, 8, 7, 8]))
		else:
			box.add_child(_status(card, picked))
			box.add_child(K.pad(_empire(card, picked), [0, 8, 8, 8]))
	var frame := K.panel(HudKit.WELL, HudKit.LINE, [1, 1, 1, 1])
	frame.add_child(box)
	return K.pad(frame, [2, 12, 6, 12] if phone else [8, 18, 2, 18])


func _option(card: Dictionary, focus: String) -> Dictionary:
	for option: Dictionary in card["options"]:
		if option["focus"] == focus:
			return option
	return {}


func _summary(card: Dictionary) -> Control:
	var active := _option(card, String(card["active"]))
	var top := VBoxContainer.new()
	top.add_theme_constant_override("separation", 2)
	var line := HBoxContainer.new()
	line.add_theme_constant_override("separation", 8)
	var head := K.cinzel("TOWN FOCUS", 12, HudKit.GOLD, 1.44)
	line.add_child(head)
	var current := HBoxContainer.new()
	current.add_theme_constant_override("separation", 4)
	var glyph := I.icon(String(card["active"]), I.ACCENTS[card["active"]], 15)
	glyph.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	current.add_child(glyph)
	current.add_child(K.text(String(active.get("name", "")), load("res://fonts/spectral-latin-600-normal.woff2"), 13, HudKit.GOLD_HI))
	line.add_child(current)
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	spacer.mouse_filter = Control.MOUSE_FILTER_IGNORE
	line.add_child(spacer)
	if float(card["locked_ms"]) > 0.0:
		line.add_child(K.mono("Locked · %s" % T.until(card["locked_ms"]), 10, HudKit.MUTED))
	line.add_child(K.mono("▴" if screen.focus_open else "▾", 11, HudKit.GOLD))
	top.add_child(line)
	if not phone or not screen.focus_open:
		var rule := "Unfed: no Coin or growth" if card["unfed"] else String(active.get("rule", "No change"))
		var rule_label := K.mono(rule, 10, HudKit.RED_HI if card["unfed"] else HudKit.TAN)
		rule_label.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		rule_label.clip_text = true
		top.add_child(rule_label)
	var hit := K.button(Color.TRANSPARENT, Color.TRANSPARENT, Color.TRANSPARENT)
	hit.add_theme_stylebox_override("hover", HudKit.box(Color("1f1a12"), Color.TRANSPARENT, 0))
	var wrap := K.pad(top, [4, 8, 4, 8] if phone else [7, 10, 7, 10])
	hit.add_child(wrap)
	wrap.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	hit.custom_minimum_size = Vector2(0, 44 if phone else 36)
	wrap.minimum_size_changed.connect(func() -> void: hit.custom_minimum_size.y = maxf(44 if phone else 36, wrap.get_combined_minimum_size().y))
	hit.custom_minimum_size.y = maxf(44 if phone else 36, wrap.get_combined_minimum_size().y)
	hit.pressed.connect(screen.toggle_focus)
	if screen.focus_open:
		var under := VBoxContainer.new()
		under.add_theme_constant_override("separation", 0)
		under.add_child(hit)
		var rule_line := ColorRect.new()
		rule_line.color = HudKit.LINE
		rule_line.custom_minimum_size = Vector2(0, 1)
		under.add_child(rule_line)
		under.add_child(K.pad(Control.new(), [4, 0, 0, 0]))
		return under
	return hit


func _clock(card: Dictionary) -> Control:
	var row := HBoxContainer.new()
	row.alignment = BoxContainer.ALIGNMENT_END
	row.add_theme_constant_override("separation", 0)
	row.add_child(K.mono("Next refill ", 10, HudKit.TAN))
	row.add_child(K.mono(T.until(card["next_refill_ms"]), 10, HudKit.GOLD_HI, true))
	return K.pad(row, [0, 8, 6, 8] if phone else [2, 10, 8, 10])


func _options(card: Dictionary, picked: String) -> Control:
	var grid := GridContainer.new()
	grid.columns = 4
	grid.add_theme_constant_override("h_separation", 4)
	for option: Dictionary in card["options"]:
		grid.add_child(_option_button(card, option, picked))
	return K.pad(grid, [6, 8, 0, 8])


func _option_button(card: Dictionary, option: Dictionary, picked: String) -> Control:
	var focus := String(option["focus"])
	var accent: Color = I.ACCENTS[focus]
	var active: bool = option["state"] == "active"
	var is_picked := focus == picked
	var fill := I.ACTIVE_FILL if active else (Color("1c1a14").lerp(accent, 0.12) if is_picked else HudKit.CHIP)
	var edge := I.ACTIVE_EDGE if active else (accent if is_picked else HudKit.LINE)
	var node := K.button(fill, edge, accent if not active else edge)
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	node.custom_minimum_size = Vector2(0, 57 if phone else 96)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 2)
	column.alignment = BoxContainer.ALIGNMENT_CENTER
	column.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var glyph := I.icon(focus, accent, 18)
	glyph.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	if card["paused"] and focus == "GROWTH":
		glyph.modulate.a = 0.5
	column.add_child(glyph)
	var name := K.text(String(option["name"]), load("res://fonts/spectral-latin-600-normal.woff2"), 13, HudKit.GOLD_HI if active else HudKit.TEXT)
	name.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(name)
	var gain := K.mono(String(option["trade"]), 10, accent)
	gain.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(gain)
	var costs: String = option["cost_short"] if phone else String(option["cost"])
	for part: String in ([costs] if phone else costs.split(" · ", false)):
		if part == "":
			continue
		var cost := K.mono(part, 10 if phone else 9, HudKit.MUTED if focus == "BALANCED" else COST)
		cost.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		column.add_child(cost)
	var wrap := K.pad(column, [8, 2, 6, 2] if not phone else [4, 2, 4, 2])
	node.add_child(wrap)
	wrap.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	if active or is_picked:
		var tag := K.mono("ACTIVE" if active else "PREVIEW", 8, Color("15110a"), true)
		var chip := K.panel(HudKit.GOLD if active else accent.darkened(0.2), Color.TRANSPARENT, [0, 0, 0, 0])
		chip.add_child(K.pad(tag, [0, 5, 0, 5]))
		chip.mouse_filter = Control.MOUSE_FILTER_IGNORE
		node.add_child(chip)
		node.resized.connect(func() -> void: chip.position = Vector2((node.size.x - chip.size.x) * 0.5, -7).round())
	if float(card["locked_ms"]) > 0.0 and not active:
		node.modulate.a = 0.6
	node.pressed.connect(screen.pick_focus.bind(focus))
	return node


func _strip(card: Dictionary, focus: String) -> Control:
	var option := _option(card, focus)
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 3)
	if not phone:
		var head := HBoxContainer.new()
		head.add_theme_constant_override("separation", 8)
		head.add_child(K.cinzel(String(option["name"]), 12, I.ACCENTS[focus]))
		var rule := K.spectral(String(option["rule"]), 11, RULE)
		rule.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
		rule.clip_text = true
		rule.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		head.add_child(rule)
		box.add_child(head)
	var cells := GridContainer.new()
	cells.columns = 3
	cells.add_theme_constant_override("h_separation", 6)
	var growth := String(card["growth_label"]).trim_prefix("To ")
	cells.add_child(_cell("COIN", "/day", option["coin"]))
	cells.add_child(_cell("MP", "/refill", option["manpower"]))
	cells.add_child(_cell(growth.to_upper() if phone else ("%s IN" % growth.to_upper()), "", option["growth"]))
	box.add_child(cells)
	var frame := K.panel(STRIP_FILL, HudKit.LINE, [1, 1, 1, 1])
	frame.add_child(K.pad(box, [4, 6, 3, 6] if phone else [6, 8, 5, 8]))
	return K.pad(frame, [6, 8, 5 if phone else 0, 8])


func _cell(key: String, unit: String, stat: Dictionary) -> Control:
	var cell := VBoxContainer.new()
	cell.add_theme_constant_override("separation", 0 if not phone else 2)
	cell.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var k := K.mono(key, 9 if not phone else 8, HudKit.MUTED)
	HudKit.track(k, 0.7)
	cell.add_child(k)
	var value := HBoxContainer.new()
	value.add_theme_constant_override("separation", 0)
	var v := K.mono(String(stat["value"]), 14, HudKit.TEXT, true)
	value.add_child(v)
	if unit != "" and not phone:
		var small := K.mono(unit, 9, HudKit.MUTED)
		small.size_flags_vertical = Control.SIZE_SHRINK_END
		value.add_child(small)
	cell.add_child(value)
	var tone: Color = {"up": HudKit.GREEN_HI, "down": HudKit.RED_HI}.get(String(stat["tone"]), HudKit.MUTED)
	cell.add_child(K.mono(String(stat["delta"]) + (unit if String(stat["delta"]) != "" else ""), 10, tone))
	return cell


func _confirm(card: Dictionary, picked: String) -> Control:
	if float(card["locked_ms"]) > 0.0:
		var lock := HBoxContainer.new()
		lock.add_child(K.spectral("Locked until next refill · ", 11, HudKit.MUTED))
		lock.add_child(K.mono(T.until(card["locked_ms"]), 11, HudKit.GOLD_HI, true))
		return lock
	if picked == "":
		return Control.new()
	var accent: Color = I.ACCENTS[picked]
	var node := K.label_button("Confirm %s · locks %s" % [HudScreenTownsData.FOCUS_NAMES[picked], T.until(card["next_refill_ms"])], HudKit.body_bold_font, 12, Color("0b0a07"), accent, accent, accent.lightened(0.12))
	node.custom_minimum_size = Vector2(0, 44 if phone else 32)
	node.pressed.connect(screen.confirm_focus.bind(picked))
	return node


func _status(card: Dictionary, picked: String) -> Control:
	var text := "Tap a focus to preview it\nConfirm locks it until your next refill"
	if card["unfed"]:
		text = "This town is unfed: it earns no Coin and does not grow until it is fed."
	elif card["paused"]:
		text = "Growth is paused here; Coin and MP still change."
	elif float(card["locked_ms"]) > 0.0:
		text = "Focus set for this refill" + ("\nPreview only" if picked != "" else "")
	elif picked != "":
		text = "Confirm switches within a minute\nand locks it until your next refill"
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 8)
	row.add_child(K.spectral(text, 11, HudKit.TAN, true))
	var confirm := _confirm(card, picked)
	confirm.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	row.add_child(confirm)
	return K.pad(row, [6, 10, 8, 10])


## "All towns vs Balanced ±0 MP/refill · ±0 Coin/day", with the switch's result while previewing.
func _empire(card: Dictionary, picked: String) -> Control:
	var totals := T.empire(session)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 0)
	var mp_after: Variant = null
	var coin_after: Variant = null
	if picked != "":
		var target := _option(card, picked)
		var active := _option(card, String(card["active"]))
		mp_after = float(totals[0]) + float(target["manpower"]["change"]) - float(active["manpower"]["change"])
		coin_after = float(totals[1]) + float(target["coin"]["change"]) - float(active["coin"]["change"])
	row.add_child(K.spectral("Preview vs Balanced " if picked != "" else "All towns vs Balanced ", 10, HudKit.TAN))
	_figure(row, float(totals[0]), mp_after)
	row.add_child(K.spectral(" MP/refill · ", 10, HudKit.TAN))
	_figure(row, float(totals[1]), coin_after)
	row.add_child(K.spectral(" Coin/day", 10, HudKit.TAN))
	return row


func _figure(row: HBoxContainer, now: float, after: Variant) -> void:
	row.add_child(_signed(now))
	if after != null and int(round(float(after))) != int(round(now)):
		row.add_child(K.spectral(" → ", 10, HudKit.TAN))
		row.add_child(_signed(float(after)))


func _signed(value: float) -> Label:
	var whole := int(round(value))
	if whole == 0:
		return K.mono("±0", 10, HudKit.MUTED, true)
	return K.mono("%s%d" % ["+" if whole > 0 else "−", absi(whole)], 10, HudKit.GREEN_HI if whole > 0 else HudKit.RED_HI, true)


func _phone_hint(card: Dictionary, picked: String) -> Control:
	if float(card["locked_ms"]) > 0.0 or picked != "":
		return _confirm(card, picked)
	return K.spectral("Tap to preview · Confirm locks until next refill", 11, HudKit.TAN, true)
