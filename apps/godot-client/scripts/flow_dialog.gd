class_name FlowDialog
extends Control
## A card over a dimmed game that opens and closes: the base of the report,
## rally-link, account-deletion, guest-save, confirm and update dialogs.

var flow: FlowGame
var session: LiveSession
var modal := FlowModal.new()
var is_open := false
## Esc and a click on the dim close it (off while a request is running).
var dismissable := true


func setup(owner_flow: FlowGame) -> void:
	flow = owner_flow
	session = flow.session if flow != null else null
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	visible = false
	add_child(modal)
	_frame()
	modal.backdrop_pressed.connect(func() -> void:
		if dismissable:
			close_dialog())
	if flow != null:
		flow.block(modal.backdrop)
		flow.block(modal.frame)


## Subclasses call modal.build here.
func _frame() -> void:
	modal.build(FlowKit.panel_box(6, 24, 24), Color(1 / 255.0, 6 / 255.0, 12 / 255.0, 0.72), 14)


func _show() -> void:
	is_open = true
	visible = true
	move_to_front()


func close_dialog() -> void:
	is_open = false
	visible = false


func _unhandled_key_input(event: InputEvent) -> void:
	if is_open and dismissable and event is InputEventKey and event.pressed and not event.echo and event.keycode == KEY_ESCAPE:
		close_dialog()
		get_viewport().set_input_as_handled()
