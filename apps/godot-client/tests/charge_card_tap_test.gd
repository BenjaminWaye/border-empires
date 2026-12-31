class_name ChargeCardTapTest
extends RefCounted
## Regression (fast playtest run 12, pt-oldphone): tapping a charge card did nothing; only its button kept it, and that
## was below a small phone's screen.


static func run(check: Callable) -> void:
	var picks := []
	var case := Control.new()
	ChargeCard._tap_keeps(case, func() -> void: picks.append(1))
	var send := func(down: bool, at: Vector2) -> void:
		var press := InputEventMouseButton.new()
		press.button_index = MOUSE_BUTTON_LEFT
		press.pressed = down
		press.global_position = at
		case.gui_input.emit(press)
	send.call(true, Vector2(10, 10))
	send.call(false, Vector2(12, 12))
	check.call(picks.size() == 1, "charge card: a tap on the card keeps it")
	send.call(true, Vector2(10, 10))
	send.call(false, Vector2(10, 90))
	check.call(picks.size() == 1, "charge card: a drag only scrolls")
	case.free()
