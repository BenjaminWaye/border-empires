class_name HudScreenChronicleViewer
extends PanelContainer
## The phone Chronicle's Show bar (client-hud-v2-chronicle-viewer.ts,
## client-hud-v2-chronicle-show.ts, the .v2c-showing rules of
## client-hud-v2-compact-screens.css): while a place is shown the Chronicle
## steps aside for a one-line bar naming it. ‹ › step through the places of
## the same kind in the list as it stands, "List" goes back, ✕ stops looking
## and closes the Chronicle.

const TOUCH := 44.0
const EDGE_STRONG := Color("8a6f35")
const BUTTON_FILL := Color("221c13")

var screen: HudScreenChronicle
var _what: Label
var _pos: Label
var _prev: Button
var _next: Button


func _init(owner_screen: HudScreenChronicle) -> void:
	screen = owner_screen
	mouse_filter = Control.MOUSE_FILTER_STOP
	var style := HudKit.box(Color(15.0 / 255.0, 13.0 / 255.0, 10.0 / 255.0, 0.96), Color.TRANSPARENT, 0)
	style.set_border_width_all(0)
	style.border_width_top = 1
	style.border_color = EDGE_STRONG
	style.content_margin_left = 14
	style.content_margin_right = 10
	style.content_margin_top = 9
	style.content_margin_bottom = 8
	add_theme_stylebox_override("panel", style)
	var line := HudKit.row(10)
	add_child(line)
	_prev = _button("‹", 20, step.bind(-1))
	line.add_child(_prev)
	var label := HudKit.column(0)
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	label.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	label.custom_minimum_size.x = 0
	_what = screen.text("", HudKit.body_regular_font, 14, HudKit.TEXT, false)
	_what.text_overrun_behavior = TextServer.OVERRUN_TRIM_ELLIPSIS
	_what.clip_text = true
	_what.custom_minimum_size.x = 10
	label.add_child(_what)
	_pos = screen.text("", HudKit.body_regular_font, 11, HudKit.GOLD, false, 1.3, 0.44)
	label.add_child(_pos)
	line.add_child(label)
	_next = _button("›", 20, step.bind(1))
	line.add_child(_next)
	line.add_child(_button("List", 12, back))
	line.add_child(_button("✕", 20, stop))


func _button(words: String, size: int, on_press: Callable) -> Button:
	var button := Button.new()
	button.text = words
	button.focus_mode = Control.FOCUS_NONE
	button.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	button.add_theme_font_override("font", HudScreenChronicle.tight(HudKit.title_font, size, 1.3))
	button.add_theme_font_size_override("font_size", size)
	button.custom_minimum_size = Vector2(TOUCH if size > 12 else 0.0, TOUCH)
	button.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	for state: String in ["normal", "hover", "pressed", "focus", "disabled"]:
		var style := HudKit.box(BUTTON_FILL, HudKit.GOLD, 0)
		style.content_margin_left = 0 if size > 12 else 12
		style.content_margin_right = 0 if size > 12 else 12
		button.add_theme_stylebox_override(state, style)
	for state: String in ["font_color", "font_hover_color", "font_pressed_color", "font_disabled_color"]:
		button.add_theme_color_override(state, HudKit.GOLD_HI if state != "font_disabled_color" else Color(HudKit.GOLD_HI, 0.35))
	button.pressed.connect(on_press)
	return button


## Sits above the phone tab bar, full width.
func place() -> void:
	var view := get_viewport_rect().size
	var hud: Variant = screen.host.call("_hud")
	var bottom := 58.0
	if hud != null:
		bottom = float(hud.call("nav_inset"))
	var height := get_combined_minimum_size().y
	position = Vector2(0, view.y - bottom - height)
	size = Vector2(view.x, height)


## Writes the label, "2 of 7", and greys an arrow with nothing past it. A lone stop has no count and no arrows.
func sync(label: String) -> void:
	_what.text = label
	var stops: Array = screen.run_stops()
	var at := screen.shown_index()
	var many := stops.size() > 1 if at >= 0 else (screen.neighbour(-1) != null or screen.neighbour(1) != null)
	_prev.visible = many
	_next.visible = many
	_prev.disabled = screen.neighbour(-1) == null
	_next.disabled = screen.neighbour(1) == null
	_pos.text = "%d of %d" % [at + 1, stops.size()] if many and at >= 0 else ""
	_pos.visible = _pos.text != ""
	place.call_deferred()


func step(dir: int) -> void:
	var stop_entry: Variant = screen.neighbour(dir)
	if stop_entry is Dictionary:
		var run: Array = screen.only
		(stop_entry["press"] as Callable).call()
		if not run.is_empty():
			screen.only = run
			screen._shown_at = screen.shown_index()
			sync(_what.text)


func back() -> void:
	screen.back_to_list()


func stop() -> void:
	screen.back_to_list()
	screen.host.close()


func _process(_delta: float) -> void:
	# Another screen opened, or the Chronicle closed by other means: the bar goes.
	if screen.host.get("_current") != screen:
		screen.back_to_list(false)
