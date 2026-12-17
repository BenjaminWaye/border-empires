class_name FlowPhoto
extends CanvasLayer
## Photo mode (client-photo-mode/client-photo-mode.ts and its style): hides
## the whole HUD for a clean screenshot, leaving one
## "Exit Photo Mode" button that fades when the pointer rests. Ctrl+P
## toggles it; Esc or the button ends it. Nothing is sent to the server.

const IDLE_S := 2.5

var flow: FlowGame
var active := false
var _exit := Button.new()
var _stirred := 0.0
var _hidden: Array[CanvasItem] = []


func setup(owner_flow: FlowGame) -> void:
	flow = owner_flow
	layer = 90
	_exit.text = "Exit Photo Mode"
	_exit.focus_mode = Control.FOCUS_NONE
	_exit.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	_exit.add_theme_font_override("font", FlowKit.spaced(FlowKit.cinzel, 0.04, 13))
	_exit.add_theme_font_size_override("font_size", 13)
	for key: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		_exit.add_theme_color_override(key, Color.WHITE)
	for state: String in ["normal", "hover", "pressed"]:
		_exit.add_theme_stylebox_override(state, FlowKit.box(Color(0, 0, 0, 0.6), Color(1, 1, 1, 0.3), 6, 1, 14, 8))
	_exit.pressed.connect(leave)
	_exit.visible = false
	add_child(_exit)


func toggle() -> void:
	if active:
		leave()
	else:
		enter()


func enter() -> void:
	if active:
		return
	active = true
	flow.hud.visible = false
	# Town plates and other labels drawn in the world.
	for node in flow.host.get_children():
		if node is Label3D or (node is Node3D and String(node.name).to_lower().contains("label")):
			if (node as Node3D).visible:
				(node as Node3D).visible = false
				_hidden.append(node)
	_exit.visible = true
	_stirred = Time.get_ticks_msec() / 1000.0


func leave() -> void:
	if not active:
		return
	active = false
	flow.hud.visible = true
	for node in _hidden:
		if is_instance_valid(node):
			node.visible = true
	_hidden.clear()
	_exit.visible = false


func _input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.keycode == KEY_P and event.ctrl_pressed and not event.shift_pressed and not event.alt_pressed and not event.meta_pressed:
			toggle()
			get_viewport().set_input_as_handled()
			return
		if active and event.keycode == KEY_ESCAPE:
			leave()
			get_viewport().set_input_as_handled()
			return
		if event.keycode in [KEY_CTRL, KEY_SHIFT, KEY_ALT, KEY_META]:
			return
	if active and (event is InputEventMouse or event is InputEventKey or event is InputEventScreenTouch):
		_stirred = Time.get_ticks_msec() / 1000.0


func _process(_delta: float) -> void:
	if not active:
		return
	var view := _exit.get_viewport_rect().size
	_exit.position = Vector2(16, view.y - 16 - _exit.size.y)
	var idle := Time.get_ticks_msec() / 1000.0 - _stirred >= IDLE_S
	var touch := DisplayServer.is_touchscreen_available()
	var target := (0.25 if touch else 0.0) if idle else 1.0
	_exit.modulate.a = move_toward(_exit.modulate.a, target, _delta / 0.4)
	_exit.mouse_filter = Control.MOUSE_FILTER_IGNORE if idle and not touch else Control.MOUSE_FILTER_STOP
