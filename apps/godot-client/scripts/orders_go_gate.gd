class_name OrdersGoGate
extends VBoxContainer
## Holds a sheet's Go when the order can't work as quoted
## (client-effort-go-gate-section.ts): the reason in red, and an override
## ("Send anyway") that must be pressed before Go works. A new reason needs a
## new press.

const RED := Color("e8705a")

var _go: Button
var _gate := {}
var _overridden := false
var _reason := HudKit.mono("", RED, 11)
var _override := Button.new()


func _init(go: Button) -> void:
	_go = go
	add_theme_constant_override("separation", 6)
	_reason.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_reason.custom_minimum_size.x = 200
	add_child(_reason)
	_override.focus_mode = Control.FOCUS_NONE
	_override.size_flags_horizontal = Control.SIZE_SHRINK_BEGIN
	_override.custom_minimum_size.y = 44
	_override.add_theme_font_override("font", HudKit.body_font)
	_override.add_theme_font_size_override("font_size", 13)
	_override.pressed.connect(func() -> void:
		_overridden = not _overridden
		_paint())
	add_child(_override)
	_paint()


## `gate`: {} (Go is free) or {reason, override}; override "" can't be passed.
func update(gate: Dictionary) -> void:
	if String(gate.get("reason", "")) != String(_gate.get("reason", "")):
		_overridden = false
	_gate = gate
	_paint()


func allows_go() -> bool:
	return _gate.is_empty() or (String(_gate.get("override", "")) != "" and _overridden)


func _paint() -> void:
	visible = not _gate.is_empty()
	_reason.text = String(_gate.get("reason", ""))
	_override.text = String(_gate.get("override", ""))
	_override.visible = _override.text != ""
	for look: String in ["normal", "hover", "pressed"]:
		_override.add_theme_stylebox_override(look, HudKit.box(HudKit.WELL, RED if _overridden else HudKit.LINE, 8, 4))
	for ink: String in ["font_color", "font_hover_color", "font_pressed_color"]:
		_override.add_theme_color_override(ink, RED if _overridden else HudKit.TAN)
	_go.disabled = not allows_go()
