class_name FlowSettingsKit
extends RefCounted
## The Settings dialog's controls, drawn as the web draws them
## (client-hud/client-settings-controls-style.css, client-steampunk-theme-style.css
## `.sp-check`, client-steampunk-settings-style.css, style.css `.card`).

const NAV_FILL := Color(20 / 255.0, 16 / 255.0, 10 / 255.0, 0.6)
const NAV_HOVER := Color(60 / 255.0, 41 / 255.0, 25 / 255.0, 0.6)
const WELL := Color(12 / 255.0, 9 / 255.0, 6 / 255.0, 0.85)


## The pill switch (.settings-toggle): 42x24 track, 18px thumb.
class Switch extends Control:
	signal toggled(on: bool)
	var on := false
	var disabled := false
	var _at := 0.0

	func _init() -> void:
		custom_minimum_size = Vector2(42, 24)
		size_flags_vertical = Control.SIZE_SHRINK_CENTER
		mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND

	func _ready() -> void:
		_at = 1.0 if on else 0.0

	func _gui_input(event: InputEvent) -> void:
		if not disabled and event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			on = not on
			toggled.emit(on)
			accept_event()

	func _process(delta: float) -> void:
		var target := 1.0 if on else 0.0
		if _at != target:
			_at = move_toward(_at, target, delta / 0.15)
			queue_redraw()

	func _draw() -> void:
		var track := FlowGradientBox.make(Color("b8862f") if on else FlowSettingsKit.WELL, Color("8a611f") if on else FlowSettingsKit.WELL, FlowKit.BRASS_300 if on else FlowKit.BRASS_700, 12)
		draw_style_box(track, Rect2(Vector2.ZERO, Vector2(42, 24)))
		var centre := Vector2(12 + 18 * _at, 12)
		draw_circle(centre + Vector2(0, 1), 9.5, Color(0, 0, 0, 0.45))
		draw_circle(centre, 9, Color("f4dfa6") if on else Color("8a611f"))
		draw_circle(centre + Vector2(-2, -2.5), 5.5, Color("fff8e3") if on else Color("e6d6ae"))


## The 18px checkbox (.sp-check).
class Check extends Control:
	signal toggled(on: bool)
	var on := false

	func _init() -> void:
		custom_minimum_size = Vector2(18, 18)
		size_flags_vertical = Control.SIZE_SHRINK_CENTER
		mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND

	func _gui_input(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			on = not on
			toggled.emit(on)
			queue_redraw()
			accept_event()

	func _draw() -> void:
		var style := FlowGradientBox.make(FlowKit.BRASS_300 if on else Color("0b0805"), FlowKit.BRASS_500 if on else Color("2a2016"), FlowKit.BRASS_300 if on else FlowKit.BRASS_700, 3)
		draw_style_box(style, Rect2(Vector2.ZERO, Vector2(18, 18)))
		if on:
			var mark := PackedVector2Array()
			for point: Vector2 in [Vector2(0.14, 0.44), Vector2(0, 0.65), Vector2(0.5, 1), Vector2(1, 0.16), Vector2(0.8, 0), Vector2(0.43, 0.62)]:
				mark.append(Vector2(4, 4) + point * 10.0)
			draw_colored_polygon(mark, Color("241812"))


## `.card` with its column; returns the column to fill.
static func card(body: Control, gap := 8, border := FlowKit.BRASS_700) -> VBoxContainer:
	var frame := FlowKit.panel(FlowKit.card_box(border))
	var column := FlowKit.column(gap)
	frame.add_child(column)
	body.add_child(frame)
	return column


## `.card p`: muted 13px body text.
static func p(content: String, color := FlowKit.PARCH_MUTED, size := 13) -> Label:
	return FlowKit.wrap(FlowKit.text(content, FlowKit.spectral, size, color))


static func section_title(content: String) -> Label:
	return FlowKit.text(content, FlowKit.cinzel, 13, FlowKit.BRASS_100)


static func hint(content: String) -> Label:
	var label := p(content, FlowKit.PARCH_MUTED, 12)
	label.add_theme_constant_override("line_spacing", 0)
	return label


## Text with <kbd> keys: `[[Ctrl]]` marks a key.
static func hint_with_keys(content: String) -> RichTextLabel:
	var node := FlowKit.para("", 12, FlowKit.PARCH_MUTED, FlowKit.PARCH_100)
	node.add_theme_font_override("mono_font", FlowKit.mono)
	node.add_theme_font_size_override("mono_font_size", 11)
	node.text = content.replace("[[", "[bgcolor=#0c090699][color=#f2e8d3][code] ").replace("]]", " [/code][/color][/bgcolor]")
	return node


## A switch with its title and optional hint (.settings-toggle-row).
static func toggle_row(title: String, note: String, on: bool, on_change: Callable, disabled := false) -> Control:
	var line := FlowKit.row(12)
	var words := FlowKit.column(2)
	words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	words.add_child(FlowKit.wrap(FlowKit.text(title, FlowKit.spectral_600, 13, FlowKit.PARCH_100)))
	if note != "":
		words.add_child(hint(note))
	line.add_child(words)
	var toggle := Switch.new()
	toggle.on = on
	toggle.disabled = disabled
	toggle.toggled.connect(on_change)
	line.add_child(toggle)
	line.modulate.a = 0.55 if disabled else 1.0
	return FlowKit.pad(line, 0, 6, 0, 6)


static func _disc(inner: Color, outer: Color) -> GradientTexture2D:
	var ramp := Gradient.new()
	ramp.offsets = PackedFloat32Array([0.0, 0.82, 0.9, 0.97, 1.0])
	ramp.colors = PackedColorArray([inner, outer, FlowKit.BRASS_700, FlowKit.BRASS_700, Color(FlowKit.BRASS_700, 0.0)])
	var texture := GradientTexture2D.new()
	texture.gradient = ramp
	texture.fill = GradientTexture2D.FILL_RADIAL
	texture.fill_from = Vector2(0.5, 0.5)
	texture.fill_to = Vector2(1.0, 0.5)
	texture.width = 36
	texture.height = 36
	return texture


## The volume slider (.settings-slider): 6px track filled gold up to the thumb.
static func slider(value: float, disabled: bool, on_change: Callable) -> HSlider:
	var node := HSlider.new()
	node.min_value = 0
	node.max_value = 100
	node.step = 5
	node.value = value
	node.editable = not disabled
	node.modulate.a = 0.45 if disabled else 1.0
	node.focus_mode = Control.FOCUS_NONE
	node.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	node.custom_minimum_size.y = 22
	var track := FlowKit.box(WELL, FlowKit.BRASS_700, 3, 1)
	track.content_margin_top = 3
	track.content_margin_bottom = 3
	var fill := FlowKit.box(FlowKit.BRASS_300, FlowKit.BRASS_700, 3, 1)
	node.add_theme_stylebox_override("slider", track)
	node.add_theme_stylebox_override("grabber_area", fill)
	node.add_theme_stylebox_override("grabber_area_highlight", fill)
	var thumb := _disc(Color("fff8e3"), FlowKit.BRASS_300)
	for name: String in ["grabber", "grabber_highlight", "grabber_disabled"]:
		node.add_theme_icon_override(name, thumb)
	node.value_changed.connect(on_change)
	return node


## A checkbox with a title and a one-line description (email notifications).
static func check_row(title: String, note: String, on: bool, on_change: Callable) -> Control:
	var line := FlowKit.row(6)
	var box := Check.new()
	box.on = on
	box.toggled.connect(on_change)
	line.add_child(box)
	var words := FlowKit.column(4)
	words.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	words.add_child(p(title))
	words.add_child(p(note))
	line.add_child(words)
	return line


## A hub entry (.settings-nav-item): Cinzel title over a muted line.
static func nav_item(title: String, note: String, on_press: Callable) -> Control:
	# A PanelContainer, not a Button: it is as tall as its wrapped words at its
	# own width (a Button sized from its child's wrap kept the first, narrow
	# measurement and grew far too tall).
	var item := PanelContainer.new()
	item.mouse_filter = Control.MOUSE_FILTER_STOP
	item.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	var rest := FlowKit.box(NAV_FILL, FlowKit.BRASS_700, 12, 1, 14, 12)
	var hover := FlowKit.box(NAV_HOVER, FlowKit.BRASS_300, 12, 1, 14, 12)
	item.add_theme_stylebox_override("panel", rest)
	item.mouse_entered.connect(func() -> void: item.add_theme_stylebox_override("panel", hover))
	item.mouse_exited.connect(func() -> void: item.add_theme_stylebox_override("panel", rest))
	var words := FlowKit.column(2)
	words.mouse_filter = Control.MOUSE_FILTER_IGNORE
	for label: Label in [FlowKit.text(title, FlowKit.cinzel, 13, FlowKit.BRASS_100), FlowKit.wrap(FlowKit.text(note, FlowKit.spectral, 12, FlowKit.PARCH_MUTED))]:
		label.mouse_filter = Control.MOUSE_FILTER_IGNORE
		words.add_child(label)
	item.add_child(words)
	item.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and not event.pressed and event.button_index == MOUSE_BUTTON_LEFT and item.get_global_rect().has_point(event.global_position):
			on_press.call())
	return item


## "‹ Back" pill and the page title (.settings-page-header).
static func page_header(title: String, on_back: Callable, phone: bool) -> Control:
	var line := FlowKit.row(10)
	var back := Button.new()
	back.text = "‹ Back"
	back.focus_mode = Control.FOCUS_NONE
	back.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	back.add_theme_font_override("font", FlowKit.spectral)
	back.add_theme_font_size_override("font_size", 16)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		back.add_theme_color_override(key, FlowKit.PARCH_100)
	var pill := FlowKit.box(Color(60 / 255.0, 41 / 255.0, 25 / 255.0, 0.5), FlowKit.BRASS_700, 16, 1, 10, 4)
	for state: String in ["normal", "hover", "pressed"]:
		back.add_theme_stylebox_override(state, pill)
	back.custom_minimum_size.y = 40 if phone else 0
	back.pressed.connect(on_back)
	line.add_child(back)
	var label := FlowKit.text(title, FlowKit.cinzel, 16, FlowKit.BRASS_100)
	label.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	line.add_child(label)
	return FlowKit.pad(line, 0, 0, 0, 4)


## A `.panel-btn` as wide as the card (grid children stretch on the web).
static func wide_button(label: String, on_press: Callable, phone: bool) -> Button:
	var button := FlowKit.panel_button(label, on_press, 12, 40.0 if phone else 0.0)
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	return button
