class_name FlowModal
extends Control
## A dimmed backdrop with one card on it, sized like the web's overlay cards:
## as wide as `max_width` allows, as tall as its content up to the screen,
## scrolling inside. The join-season cards, the founding card, the respawn
## notice and the season-end plate all sit in one.

signal backdrop_pressed

var max_width := 520.0
## Space kept round the card: [desktop, phone].
var margins := [20.0, 12.0]
var backdrop := ColorRect.new()
var frame := PanelContainer.new()
var scroll := ScrollContainer.new()
var body := VBoxContainer.new()
var footer := VBoxContainer.new()
var close_button: Button
## Phones pin the card to the bottom of the screen (the respawn notice).
var bottom_on_phone := false
var _column := VBoxContainer.new()


func build(style: StyleBox, backdrop_color: Color, gap := 18) -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	backdrop.color = backdrop_color
	backdrop.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	backdrop.mouse_filter = Control.MOUSE_FILTER_STOP
	backdrop.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
			backdrop_pressed.emit())
	add_child(backdrop)
	frame.add_theme_stylebox_override("panel", style)
	frame.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(frame)
	_column.add_theme_constant_override("separation", 0)
	frame.add_child(_column)
	scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	body.add_theme_constant_override("separation", gap)
	body.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(body)
	_column.add_child(scroll)
	footer.add_theme_constant_override("separation", 0)
	_column.add_child(footer)


## The square gilt × of the lobby cards (.guide-close-btn in the lobby style).
func add_close(on_press: Callable, round := false) -> void:
	close_button = Button.new()
	close_button.text = "×"
	close_button.focus_mode = Control.FOCUS_NONE
	close_button.add_theme_font_override("font", FlowKit.spectral)
	close_button.add_theme_font_size_override("font_size", 26 if round else 20)
	var ink := Color(214 / 255.0, 221 / 255.0, 214 / 255.0, 0.78) if round else FlowKit.GOLD
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		close_button.add_theme_color_override(key, ink)
	var rest := FlowKit.box(Color(1, 1, 1, 0.05), Color.TRANSPARENT, 20, 0) if round else FlowKit.box(FlowKit.WELL, FlowKit.EDGE_STRONG, 0, 1)
	var hover: StyleBoxFlat = rest.duplicate()
	if not round:
		hover.border_color = FlowKit.GOLD
	close_button.add_theme_stylebox_override("normal", rest)
	close_button.add_theme_stylebox_override("hover", hover)
	close_button.add_theme_stylebox_override("pressed", hover)
	close_button.custom_minimum_size = Vector2(40, 40) if round else Vector2(34, 34)
	close_button.size = close_button.custom_minimum_size
	close_button.pressed.connect(on_press)
	add_child(close_button)


func remove_close() -> void:
	if close_button != null:
		close_button.queue_free()
		close_button = null


func _process(_delta: float) -> void:
	if not is_visible_in_tree():
		return
	var view := get_viewport_rect().size
	var phone := view.x <= FlowKit.PHONE_WIDTH
	var margin: float = margins[1] if phone else margins[0]
	var style := frame.get_theme_stylebox("panel")
	var chrome := Vector2(style.get_margin(SIDE_LEFT) + style.get_margin(SIDE_RIGHT), style.get_margin(SIDE_TOP) + style.get_margin(SIDE_BOTTOM))
	var width := minf(max_width, view.x - margin * 2.0)
	body.custom_minimum_size.x = width - chrome.x
	var wanted := body.get_combined_minimum_size().y + footer.get_combined_minimum_size().y + chrome.y
	var height := minf(wanted, view.y - maxf(margin * 2.0, 40.0))
	frame.size = Vector2(width, height)
	var top := (view.y - height) * 0.5
	if phone and bottom_on_phone:
		top = view.y - height - margin
	frame.position = Vector2((view.x - width) * 0.5, top).floor()
	if close_button != null:
		close_button.position = frame.position + Vector2(width - close_button.size.x - 14, 14)
