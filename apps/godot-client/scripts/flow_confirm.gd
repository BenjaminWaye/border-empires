class_name FlowConfirm
extends FlowDialog
## The browser's confirm box ("OK" / "Cancel"), which the web uses before a
## guest logs out (client-account-settings-controls.ts).

var _on_cancel := Callable()


func _frame() -> void:
	modal.max_width = 420.0
	modal.build(FlowKit.panel_box(6, 20, 20), Color(8 / 255.0, 6 / 255.0, 3 / 255.0, 0.66), 16)


func ask(message: String, on_ok: Callable, on_cancel := Callable()) -> void:
	_on_cancel = on_cancel
	FlowKit.clear(modal.body)
	modal.body.add_child(FlowKit.wrap(FlowKit.text(message, FlowKit.spectral, 15, FlowKit.PARCH_100)))
	var line := FlowKit.row(10)
	line.alignment = BoxContainer.ALIGNMENT_END
	line.add_child(FlowKit.panel_button("Cancel", close_dialog, 14, 40))
	line.add_child(FlowKit.panel_button("OK", func() -> void:
		_on_cancel = Callable()
		close_dialog()
		on_ok.call(), 14, 40))
	modal.body.add_child(line)
	_show()


func close_dialog() -> void:
	super.close_dialog()
	if _on_cancel.is_valid():
		var cancel := _on_cancel
		_on_cancel = Callable()
		cancel.call()
