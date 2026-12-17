class_name FlowStartParts
extends RefCounted
## Pieces of the title and sign-in screens (client-auth-landing/,
## client-native-style.css): the legal line, "Play now", the provider
## buttons and the native text fields.

static func legal(width: float) -> Control:
	var line := HFlowContainer.new()
	line.alignment = FlowContainer.ALIGNMENT_CENTER
	line.add_theme_constant_override("h_separation", 5)
	var size := 14 if width <= 720.0 else 18
	line.add_child(FlowKit.text("By continuing, you agree to our", FlowKit.spectral, size, FlowKit.PARCH_MUTED))
	line.add_child(_legal_link("Terms of Service", FlowStore.TERMS_URL, size))
	line.add_child(FlowKit.text("and", FlowKit.spectral, size, FlowKit.PARCH_MUTED))
	line.add_child(_legal_link("Privacy Policy", FlowStore.PRIVACY_URL, size))
	return line


static func _legal_link(label: String, url: String, size: int) -> LinkButton:
	var link := FlowKit.link_button(label, FlowKit.BRASS_300, size, func() -> void: OS.shell_open(url))
	link.add_theme_font_override("font", FlowKit.spectral_700)
	return link


## "Play now": the gold primary on the title step, an outline on sign-in.
static func play_now(primary: bool, height: float, size: int, on_press: Callable) -> Button:
	var button := FlowKit.panel_button("Play now", on_press, size, height)
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var rest := FlowKit.box(Color("c9962f"), Color(1, 226 / 255.0, 168 / 255.0, 0.55), 4, 1, 10, 8) if primary else FlowKit.box(Color.TRANSPARENT, Color(226 / 255.0, 216 / 255.0, 196 / 255.0, 0.4), 4, 1, 10, 8)
	if primary:
		rest.shadow_color = Color(176 / 255.0, 122 / 255.0, 34 / 255.0, 0.35)
		rest.shadow_size = 10
		rest.shadow_offset = Vector2(0, 6)
	var hover: StyleBoxFlat = rest.duplicate()
	hover.bg_color = Color("e2b24f") if primary else Color(1, 1, 1, 0.05)
	for state: String in ["normal", "disabled"]:
		button.add_theme_stylebox_override(state, rest)
	for state: String in ["hover", "pressed"]:
		button.add_theme_stylebox_override(state, hover)
	var ink := Color("1d1408") if primary else Color(226 / 255.0, 216 / 255.0, 196 / 255.0, 0.92)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		button.add_theme_color_override(key, ink)
	return button


## A provider button (.auth-sso-btn); `on_press` runs the browser sign-in (FlowSso).
static func sso(label: String, fill: Color, ink: Color, width: float, on_press: Callable) -> Button:
	var button := FlowKit.panel_button(label, on_press, 17 if width > 480.0 else 16, 68 if width > 900.0 else 36)
	if not on_press.is_valid():
		# Phones: the browser hand-off pauses the app (FlowSso.available).
		button.disabled = true
		button.tooltip_text = "Not available in the phone app yet. Use email or play as a guest."
	var style := FlowKit.box(fill, Color(1, 1, 1, 0.24) if fill.a > 0.95 else FlowKit.BRASS_700, 4, 1, 10, 8)
	# :hover backgrounds from client-auth-sso-style.css; the others keep their fill.
	var hover_fill: Color = {"9146ff": Color("772ce8"), "5865f2": Color("4752c4")}.get(fill.to_html(false), fill)
	var hover := FlowKit.box(hover_fill, Color(1, 1, 1, 0.24) if fill.a > 0.95 else FlowKit.BRASS_700, 4, 1, 10, 8)
	button.add_theme_stylebox_override("normal", style)
	button.add_theme_stylebox_override("disabled", FlowKit.box(Color(fill, fill.a * 0.55), Color(1, 1, 1, 0.24) if fill.a > 0.95 else FlowKit.BRASS_700, 4, 1, 10, 8))
	for state: String in ["hover", "pressed"]:
		button.add_theme_stylebox_override(state, hover)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color", "font_focus_color"]:
		button.add_theme_color_override(key, ink)
	button.add_theme_color_override("font_disabled_color", Color(ink, 0.6))
	return button


static func native_field(placeholder: String, value: String, secret: bool, on_change: Callable) -> LineEdit:
	var input := FlowKit.field(placeholder, secret)
	input.text = value
	input.add_theme_font_override("font", FlowKit.spectral)
	input.add_theme_color_override("font_color", FlowKit.PARCH_300)
	input.add_theme_color_override("font_placeholder_color", Color(189 / 255.0, 168 / 255.0, 128 / 255.0, 0.72))
	input.add_theme_stylebox_override("normal", FlowKit.box(Color(14 / 255.0, 10 / 255.0, 6 / 255.0, 0.72), Color(138 / 255.0, 97 / 255.0, 31 / 255.0, 0.7), 4, 1, 12, 8))
	input.text_changed.connect(on_change)
	return input


## A word between two hairlines (.auth-divider).
static func divider(word: String, narrow: bool) -> Control:
	var line := FlowKit.row(12 if narrow else 16)
	for i in 3:
		if i == 1:
			line.add_child(FlowKit.text(word, FlowKit.spectral_600, 12 if narrow else 14, Color("6e7788"), 0.08, true))
		else:
			var rule := ColorRect.new()
			rule.color = Color("374151")
			rule.custom_minimum_size.y = 1
			rule.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			rule.size_flags_vertical = Control.SIZE_SHRINK_CENTER
			line.add_child(rule)
	return line


## `.auth-panel` / `.auth-busy-card` in the steampunk theme: the leather
## gradient, a brass edge, a deep shadow, an inner bevel line and four rivets.
static func auth_panel(pad_x: int, pad_y: int) -> PanelContainer:
	var style := FlowKit.panel_box(6, pad_x, pad_y)
	style.shadow = Color(0, 0, 0, 0.55)
	style.shadow_size = 40
	style.shadow_offset = Vector2(0, 32)
	var frame := FlowKit.panel(style)
	frame.draw.connect(func() -> void:
		var edge := Rect2(Vector2(8, 8), frame.size - Vector2(16, 16))
		frame.draw_rect(edge, Color(217 / 255.0, 173 / 255.0, 82 / 255.0, 0.22), false, 1.0)
		for corner: Vector2 in [Vector2(13, 13), Vector2(frame.size.x - 13, 13), Vector2(13, frame.size.y - 13), frame.size - Vector2(13, 13)]:
			frame.draw_circle(corner, 2.0, Color(217 / 255.0, 173 / 255.0, 82 / 255.0, 0.55)))
	return frame


## The title art behind the sign-in and founding screens (#auth-overlay over
## /landing/title-map.webp), dimmed top to bottom.
static func backdrop(art_path: String) -> Control:
	var root := Control.new()
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_STOP
	var base := ColorRect.new()
	base.color = Color(10 / 255.0, 7 / 255.0, 5 / 255.0)
	base.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	base.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(base)
	if ResourceLoader.exists(art_path):
		var art := TextureRect.new()
		art.texture = load(art_path)
		art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
		art.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
		art.modulate = Color(0.92, 0.92, 0.92, 0.55)
		art.mouse_filter = Control.MOUSE_FILTER_IGNORE
		root.add_child(art)
	root.add_child(FlowKit.gradient(Color(8 / 255.0, 6 / 255.0, 4 / 255.0, 0.3), Color(8 / 255.0, 6 / 255.0, 4 / 255.0, 0.8)))
	return root


## The rally invite banner above the sign-in panel's heading (.rally-invite-banner).
static func rally_banner(text: String) -> Control:
	var frame := FlowKit.panel(FlowKit.box(Color(76 / 255.0, 141 / 255.0, 118 / 255.0, 0.14), Color("4c8d76"), 10, 1, 14, 10))
	var label := FlowKit.wrap(FlowKit.text(text, FlowKit.spectral, 14, FlowKit.PARCH_100))
	label.add_theme_constant_override("line_spacing", 2)
	frame.add_child(label)
	return frame
