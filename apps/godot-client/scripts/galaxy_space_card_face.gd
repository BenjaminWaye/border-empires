class_name GalaxySpaceCardFace
extends RefCounted
## One action card (.sc-card in the web's space-cards-style.ts and cardHtml in
## space-cards-html.ts): icon, badge, title, gain and cost chips, the play
## button and, for an offer or a Writ, the second answer.

const H = preload("res://scripts/hud_kit.gd")
const M = preload("res://scripts/galaxy_space_cards_model.gd")
const CREAM := Color("f6ecd4")


static func _chip(sign: String, text: String, fill: Color, color: Color) -> PanelContainer:
	var chip := PanelContainer.new()
	chip.add_theme_stylebox_override("panel", GalaxyKit.box(fill, Color.TRANSPARENT, 6, 8, 5))
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 6)
	if sign != "":
		row.add_child(H.label(sign, H.mono_bold_font, 12, color))
	var words := H.label(text, H.mono_font, 12, color)
	words.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(words)
	chip.add_child(row)
	return chip


static func _button(text: String, fill: Color, border: Color, size: int, color: Color, bold: bool) -> Button:
	var button := Button.new()
	button.text = text
	button.focus_mode = Control.FOCUS_NONE
	button.custom_minimum_size.y = 44
	button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	button.add_theme_font_override("font", H.body_bold_font if bold else H.body_font)
	button.add_theme_font_size_override("font_size", size)
	for state: String in ["normal", "pressed", "disabled"]:
		button.add_theme_stylebox_override(state, GalaxyKit.box(fill, border, 6, 6, 4))
	button.add_theme_stylebox_override("hover", GalaxyKit.box(H.LINE if fill.a > 0.0 else fill, border, 6, 6, 4))
	for state: String in ["font_color", "font_hover_color", "font_pressed_color", "font_disabled_color"]:
		button.add_theme_color_override(state, color)
	return button


static func build(cards: GalaxySpaceCards, card: Dictionary) -> Control:
	var narrow := cards.get_viewport_rect().size.x <= 600.0
	var urgent: bool = card["urgent"]
	var off: bool = card["disabledReason"] != null
	var dim := 0.55 if off else 1.0
	var panel := PanelContainer.new()
	panel.custom_minimum_size = Vector2(150, 212) if narrow else Vector2(188, 232)
	# .sc-card: gradient, 2px edge (dashed on a free card, .sc-free), 0 10px 30px shadow.
	GalaxyPaint.box(panel, {"top": Color("221d16"), "bottom": Color("14110d"), "radius": 10.0, "border": 2.0, "border_color": H.RED_HI if urgent else H.EDGE, "dash": 6.0 if bool(card.get("free", false)) else 0.0, "shadow_blur": 30.0, "shadow_drop": 10.0, "shadow_color": Color(0, 0, 0, 0.55), "pad_x": 12, "pad_y": 12})
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 9)
	var top := HBoxContainer.new()
	top.modulate.a = dim
	var disc := PanelContainer.new()
	disc.custom_minimum_size = Vector2(42, 42)
	disc.add_theme_stylebox_override("panel", GalaxyKit.box(Color("4a1f1a") if urgent else Color("2a241b"), Color.TRANSPARENT, 21, 0, 0))
	var glyph := TextureRect.new()
	glyph.texture = cards._icon(String(card["icon"]), Color("ffb3a3") if urgent else H.GOLD)
	glyph.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	glyph.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
	glyph.custom_minimum_size = Vector2(24, 24)
	glyph.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	glyph.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	disc.add_child(glyph)
	top.add_child(disc)
	var spacer := Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	top.add_child(spacer)
	if card["badge"] != null:
		var badge := PanelContainer.new()
		badge.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		badge.add_theme_stylebox_override("panel", GalaxyKit.box(Color("c0503f") if urgent else H.EDGE, Color.TRANSPARENT, 10, 8, 3))
		badge.tooltip_text = String(card["badgeTitle"]) if card["badgeTitle"] != null else ""
		badge.add_child(H.label(String(card["badge"]), H.mono_bold_font, 12, Color("fff4ea")))
		top.add_child(badge)
	column.add_child(top)
	var title := H.label(String(card["title"]), H.title_font, 16, CREAM)
	title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	title.custom_minimum_size.y = 37
	title.modulate.a = dim
	column.add_child(title)
	var filler := Control.new()
	filler.size_flags_vertical = Control.SIZE_EXPAND_FILL
	column.add_child(filler)
	var chips := VBoxContainer.new()
	chips.add_theme_constant_override("separation", 5)
	chips.modulate.a = dim
	chips.add_child(_chip("+", String(card["gain"]), Color(0.435, 0.749, 0.451, 0.14), H.GREEN_HI))
	var cost := String(card["cost"])
	if M.is_spend(cost):
		chips.add_child(_chip("−", cost, Color(0.851, 0.698, 0.361, 0.10), H.GOLD))
	else:
		chips.add_child(_chip("", cost, Color(0.659, 0.6, 0.486, 0.08), H.MUTED))
	column.add_child(chips)
	var play: Button
	if off:
		play = _button(String(card["disabledReason"]), Color("2a241b"), H.LINE, 12, H.MUTED, true)
		play.disabled = true
		play.tooltip_text = String(card["disabledReason"])
	else:
		play = _button(String(card["verb"]), Color("5a2a20") if urgent else Color("2a241b"), H.GOLD, 15, CREAM, true)
		play.pressed.connect(cards.play.bind(card["action"]))
	column.add_child(play)
	if card["alt"] != null:
		var alt := _button(String(card["alt"]["verb"]), Color.TRANSPARENT, H.LINE, 13, H.TAN, false)
		alt.pressed.connect(cards.play.bind(card["alt"]["action"]))
		column.add_child(alt)
	panel.add_child(column)
	# .sc-urgent rises 10px above its neighbours.
	var lift := MarginContainer.new()
	lift.add_theme_constant_override("margin_bottom" if urgent else "margin_top", 10)
	lift.add_child(panel)
	return lift
