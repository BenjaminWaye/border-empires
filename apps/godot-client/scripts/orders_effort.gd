class_name OrdersEffort
extends PanelContainer
## T10 attack effort sheet: the 300 px ink card at the bottom right that
## Launch Attack opens before an attack on garrisoned ground (Normal / Extra
## / Double effort, the win chance line, the cost notes, Cancel / Attack).
## Ports client-effort-confirm-sheet.ts and its -style.css. While the battle
## screen (S12) is up it sits invisible under it, as the web's
## `body.hud-v2-screen-battle .effort-confirm-overlay { opacity: 0 }`, and
## the screen forwards its buttons here.

signal opened
signal closed(confirmed: bool)

const PRESETS := [["normal", "Normal", 1.0], ["extra", "Extra", 1.5], ["double", "Double", 2.0]]
const REFRESH_S := 0.4
const FILL_INK := Color("f0a447")

var orders: Orders
var _options := {}
var _commit := 0
var _preset := "normal"
var _amounts := {}
var _buttons := {}
var _info: Label
var _fill: Label
var _slider: HSlider
var _readout: Label
var _clock := 0.0
var _covered := false


func setup(hub: Orders) -> void:
	orders = hub
	visible = false
	mouse_filter = Control.MOUSE_FILTER_STOP
	add_theme_stylebox_override("panel", HudKit.box(HudKit.INK, HudKit.GILT, 14))
	hub.hud.add_child(self)
	hub.hud.get_viewport().size_changed.connect(_place)


func is_open() -> bool:
	return visible


## options: title, subtitle?, floor, cap, mode ("slider": presets
## and any amount up to the cap | "presets" | "none"),
## confirm_label, describe(commit, preset) -> String, note(commit, preset)
## -> String, on_confirm(commit, preset), on_cancel().
func open(options: Dictionary) -> void:
	if visible:
		_teardown(false)
	_options = options
	var floor_mp := maxi(1, int(options.get("floor", 1)))
	var cap := maxi(floor_mp, int(options.get("cap", floor_mp)))
	_commit = floor_mp
	_preset = "normal"
	_amounts.clear()
	for preset: Array in PRESETS:
		_amounts[preset[0]] = mini(cap, int(ceil(floor_mp * float(preset[2]))))
	_build()
	visible = true
	_place()
	refresh()
	opened.emit()


func efforts() -> Array:
	if String(_options.get("mode", "presets")) == "none":
		return []
	return PRESETS.map(func(preset: Array) -> Dictionary: return {"key": preset[0], "label": preset[1], "amount": _amounts[preset[0]], "active": preset[0] == _preset})


func pick(key: String) -> void:
	if not _amounts.has(key):
		return
	_preset = key
	_commit = int(_amounts[key])
	refresh()


## The slider moved: any amount, lighting a preset only when it lands on one.
func set_commit(amount: int) -> void:
	_commit = amount
	_preset = ""
	for preset: Array in PRESETS:
		if _preset == "" and int(_amounts[preset[0]]) == amount:
			_preset = preset[0]
	refresh()


func commit() -> int:
	return _commit


func info_text() -> String:
	return _info.text if _info != null else ""


func note_text() -> String:
	return _fill.text if _fill != null and _fill.visible else ""


## The battle screen covers the sheet; it stays live underneath.
func cover(on: bool) -> void:
	_covered = on
	modulate.a = 0.0 if on else 1.0
	mouse_filter = Control.MOUSE_FILTER_IGNORE if on else Control.MOUSE_FILTER_STOP
	for button: Button in find_children("*", "Button", true, false):
		button.mouse_filter = Control.MOUSE_FILTER_IGNORE if on else Control.MOUSE_FILTER_STOP
	if _slider != null:
		_slider.mouse_filter = Control.MOUSE_FILTER_IGNORE if on else Control.MOUSE_FILTER_STOP


func confirm() -> void:
	if not visible:
		return
	var chosen := _commit
	var preset := _preset
	_teardown(true)
	if _options.get("on_confirm") is Callable:
		(_options["on_confirm"] as Callable).call(chosen, preset)


func cancel() -> void:
	if not visible:
		return
	_teardown(false)
	if _options.get("on_cancel") is Callable:
		(_options["on_cancel"] as Callable).call()


func refresh() -> void:
	for key: String in _buttons:
		_style_preset(_buttons[key], key == _preset)
	if _slider != null:
		_slider.set_value_no_signal(_commit)
		_readout.text = "%d MP" % _commit
	if _options.get("describe") is Callable:
		_info.text = String((_options["describe"] as Callable).call(_commit, _preset))
	_info.visible = _info.text != ""
	if _options.get("note") is Callable:
		_fill.text = String((_options["note"] as Callable).call(_commit, _preset))
	_fill.visible = _fill.text != ""


func _teardown(confirmed: bool) -> void:
	visible = false
	cover(false)
	closed.emit(confirmed)


func _process(delta: float) -> void:
	if not visible:
		return
	_clock += delta
	if _clock >= REFRESH_S:
		_clock = 0.0
		refresh()


func _unhandled_input(event: InputEvent) -> void:
	if not visible or not event is InputEventKey or not event.pressed:
		return
	if event.is_action_pressed("ui_cancel"):
		cancel()
		get_viewport().set_input_as_handled()
	elif (event as InputEventKey).keycode in [KEY_ENTER, KEY_KP_ENTER]:
		confirm()
		get_viewport().set_input_as_handled()


## .effort-confirm-overlay: right 16 bottom 16; at 480 px and under the card
## runs from 12 px to 12 px.
func _place() -> void:
	var view := get_viewport_rect().size
	var phone := view.x <= 480.0
	var width := view.x - 24.0 if phone else 300.0
	var margin := 12.0 if phone else 16.0
	custom_minimum_size.x = width
	size = Vector2(width, 0)
	reset_size()
	position = Vector2(view.x - width - margin, view.y - size.y - margin)


func _build() -> void:
	for child in get_children():
		remove_child(child)
		child.queue_free()
	_buttons.clear()
	_slider = null
	_readout = null
	var column := HudKit.column(12)
	add_child(column)
	var title := HudKit.label(String(_options.get("title", "")), HudKit.title_font, 15, HudKit.GOLD_HI)
	HudKit.track(title, 0.9)
	title.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	column.add_child(title)
	if String(_options.get("subtitle", "")) != "":
		var sub := HudKit.label(String(_options["subtitle"]), HudKit.body_font, 13, HudKit.MUTED)
		sub.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
		column.add_child(sub)
	if String(_options.get("mode", "presets")) != "none":
		var section := HudKit.column(6)
		var head := HudKit.label("EFFORT", HudKit.title_font, 10, HudKit.GOLD)
		HudKit.track(head, 1.5)
		var slides := String(_options.get("mode", "presets")) == "slider"
		if slides:
			var line_head := HudKit.row(8)
			head.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			line_head.add_child(head)
			_readout = HudKit.mono("", HudKit.TAN, 11)
			line_head.add_child(_readout)
			section.add_child(line_head)
		else:
			section.add_child(head)
		var seg := PanelContainer.new()
		seg.add_theme_stylebox_override("panel", HudKit.box(HudKit.WELL, HudKit.LINE, 3))
		var line := HudKit.row(3)
		seg.add_child(line)
		for preset: Array in PRESETS:
			var button := _preset_button(String(preset[1]), int(_amounts[preset[0]]))
			var key := String(preset[0])
			button.pressed.connect(func() -> void: pick(key))
			_buttons[key] = button
			line.add_child(button)
		section.add_child(seg)
		if slides:
			_slider = _make_slider()
			section.add_child(_slider)
		column.add_child(section)
	_info = HudKit.mono("", HudKit.TEXT, 12)
	_info.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	column.add_child(_info)
	_fill = HudKit.mono("", FILL_INK, 11)
	_fill.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	column.add_child(_fill)
	var actions := HudKit.row(8)
	var cancel_button := HudKit.plain_button(HudKit.WELL, HudKit.LINE, HudKit.GILT, 18)
	cancel_button.text = "Cancel"
	cancel_button.custom_minimum_size.y = 44
	cancel_button.add_theme_font_override("font", HudKit.title_font)
	cancel_button.add_theme_font_size_override("font_size", 13)
	cancel_button.add_theme_color_override("font_color", HudKit.TAN)
	cancel_button.pressed.connect(cancel)
	actions.add_child(cancel_button)
	var go := HudKit.button(String(_options.get("confirm_label", "Go")), true)
	go.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	go.pressed.connect(confirm)
	actions.add_child(go)
	column.add_child(actions)


func _make_slider() -> HSlider:
	var slider := HSlider.new()
	slider.min_value = maxi(1, int(_options.get("floor", 1)))
	slider.max_value = maxf(slider.min_value, int(_options.get("cap", 1)))
	slider.step = 1.0
	slider.set_value_no_signal(_commit)
	slider.custom_minimum_size.y = 28
	slider.focus_mode = Control.FOCUS_NONE
	slider.tooltip_text = "Manpower to commit"
	slider.value_changed.connect(func(value: float) -> void: set_commit(int(value)))
	return slider


## .effort-seg-item: name in Cinzel 12, the amount in Space Mono 10.
func _preset_button(name: String, amount: int) -> Button:
	var button := Button.new()
	button.focus_mode = Control.FOCUS_NONE
	button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	button.custom_minimum_size.y = 44
	var stack := HudKit.column(2)
	stack.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	stack.alignment = BoxContainer.ALIGNMENT_CENTER
	stack.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var top := HudKit.label(name, HudKit.title_font, 12, HudKit.TAN)
	HudKit.track(top, 0.72)
	top.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	top.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top.name = "Name"
	var under := HudKit.mono("%d MP" % amount, HudKit.MUTED, 10)
	under.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	under.mouse_filter = Control.MOUSE_FILTER_IGNORE
	under.name = "Amount"
	stack.add_child(top)
	stack.add_child(under)
	button.add_child(stack)
	return button


## .effort-seg-item.is-active: dark gold fill, gold edge, gold-hi name.
func _style_preset(button: Button, on: bool) -> void:
	var fill := Color("2f2617") if on else Color.TRANSPARENT
	var edge := HudKit.GOLD if on else Color.TRANSPARENT
	for look: String in ["normal", "hover", "pressed"]:
		button.add_theme_stylebox_override(look, HudKit.box(fill, edge, 4))
	var name_label: Label = button.find_child("Name", true, false)
	var amount_label: Label = button.find_child("Amount", true, false)
	name_label.add_theme_color_override("font_color", HudKit.GOLD_HI if on else HudKit.TAN)
	amount_label.add_theme_color_override("font_color", HudKit.TAN if on else HudKit.MUTED)
