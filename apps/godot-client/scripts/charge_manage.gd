class_name ChargeManage
extends RefCounted
## The profile's "Manage charges" button (client-house-charges-profile.ts): a
## full-width panel button that opens the Charges screen and glows for a few
## seconds after the Charges panel asked for it (MANAGE_CHARGES_CALLOUT_MS).


static func button(session: LiveSession, _game: LiveGame, host: HudScreens) -> Button:
	var lit := ChargeState.of(session).callout_active()
	var made := Button.new()
	made.text = "Manage charges"
	made.focus_mode = Control.FOCUS_NONE
	made.custom_minimum_size = Vector2(0, 40)
	made.add_theme_font_override("font", HudKit.body_bold_font)
	made.add_theme_font_size_override("font_size", 13)
	for state in ["font_color", "font_hover_color", "font_pressed_color"]:
		made.add_theme_color_override(state, HudKit.TEXT)
	for state in ["normal", "hover", "pressed", "focus"]:
		var box := FlowGradientBox.make(Color("2b2013"), Color("17110a"), HudKit.GOLD_HI if lit or state == "hover" else HudKit.GILT, 4.0, 12.0, 6.0)
		if lit:
			box.shadow = Color(0.93, 0.74, 0.33, 0.6)
			box.shadow_size = 8.0
		made.add_theme_stylebox_override(state, box)
	made.pressed.connect(func() -> void: host.open("Charges"))
	return made
